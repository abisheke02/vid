"""
ReelNex TTS — Batch Text-to-Speech Processor

Processes multiple text segments (scenes) sequentially through F5-TTS,
with phonetic pre-processing, voice preset support, and progress reporting.

Usage:
  python batch_tts.py --config scenes.json --output-dir ./out/
  python batch_tts.py --config scenes.json --output-dir ./out/ --preset tamil_male_confident
  python batch_tts.py --test

Config JSON format (scenes.json):
  {
    "scenes": [
      {
        "text": "வணக்கம்! இது முதல் காட்சி.",
        "lang": "ta",
        "output_path": "scene_001.wav",
        "voice_preset": "tamil_male_confident"
      },
      {
        "text": "Welcome to the second scene.",
        "lang": "en",
        "output_path": "scene_002.wav",
        "voice_preset": "english_narrator"
      }
    ]
  }

Progress output:
  [PROGRESS:0] Starting batch TTS...
  [PROGRESS:33] Scene 1/3 complete
  [PROGRESS:66] Scene 2/3 complete
  [PROGRESS:100] All scenes complete

Exit codes:
  0 — All scenes generated successfully
  1 — Partial failure (some scenes failed)
  2 — Fatal error (config invalid, model failed to load)
"""

import argparse
import json
import os
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

sys.stdout.reconfigure(encoding="utf-8")


# ═══════════════════════════════════════════════════════════════════════════════
# DATA MODELS
# ═══════════════════════════════════════════════════════════════════════════════

@dataclass
class SceneConfig:
    """Configuration for a single TTS scene/segment."""
    text: str
    lang: str = "auto"
    output_path: str = ""
    voice_preset: Optional[str] = None
    voice_file: Optional[str] = None
    speed: Optional[float] = None  # Override preset speed if provided


@dataclass
class BatchResult:
    """Result of batch TTS processing."""
    total_scenes: int = 0
    completed: int = 0
    failed: int = 0
    output_files: list[str] = field(default_factory=list)
    errors: list[dict] = field(default_factory=list)
    total_time: float = 0.0


# ═══════════════════════════════════════════════════════════════════════════════
# PRESET LOADER
# ═══════════════════════════════════════════════════════════════════════════════

def load_presets(preset_file: Optional[str] = None) -> dict:
    """
    Load voice presets from JSON configuration.

    Args:
        preset_file: Path to presets JSON. If None, uses the default
                     voice_presets.json in the same directory as this script.

    Returns:
        Dictionary of preset configurations.
    """
    if preset_file is None:
        preset_file = os.path.join(
            os.path.dirname(os.path.abspath(__file__)),
            "voice_presets.json"
        )

    if not os.path.exists(preset_file):
        print(f"  [WARN] Presets file not found: {preset_file}")
        print(f"  [WARN] Using default speed=1.0 for all scenes")
        return {}

    try:
        with open(preset_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data.get("presets", {})
    except (json.JSONDecodeError, IOError) as e:
        print(f"  [WARN] Failed to load presets: {e}")
        return {}


def get_preset_speed(presets: dict, preset_name: Optional[str]) -> float:
    """Get speed value from a preset, defaulting to 1.0."""
    if not preset_name or not presets:
        return 1.0
    preset = presets.get(preset_name, {})
    return preset.get("speed", 1.0)


def get_preset_sample_file(presets: dict, preset_name: Optional[str]) -> Optional[str]:
    """Get sample voice file path from a preset."""
    if not preset_name or not presets:
        return None
    preset = presets.get(preset_name, {})
    return preset.get("sample_file")


# ═══════════════════════════════════════════════════════════════════════════════
# CONFIG PARSER
# ═══════════════════════════════════════════════════════════════════════════════

def parse_config(config_path: str) -> list[SceneConfig]:
    """
    Parse batch configuration JSON file.

    Args:
        config_path: Path to the scenes configuration JSON.

    Returns:
        List of SceneConfig objects.

    Raises:
        FileNotFoundError: If config file doesn't exist.
        ValueError: If config format is invalid.
    """
    if not os.path.exists(config_path):
        raise FileNotFoundError(f"Config file not found: {config_path}")

    with open(config_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    # Support both {"scenes": [...]} and direct [...] format
    if isinstance(data, list):
        scenes_data = data
    elif isinstance(data, dict) and "scenes" in data:
        scenes_data = data["scenes"]
    else:
        raise ValueError(
            "Config must be a JSON array or object with 'scenes' key. "
            "Example: {\"scenes\": [{\"text\": \"...\", \"lang\": \"ta\"}]}"
        )

    if not scenes_data:
        raise ValueError("Config contains no scenes to process.")

    scenes = []
    for i, item in enumerate(scenes_data):
        if not isinstance(item, dict):
            raise ValueError(f"Scene {i+1} must be a JSON object, got {type(item).__name__}")

        text = item.get("text", "").strip()
        if not text:
            raise ValueError(f"Scene {i+1} has empty or missing 'text' field.")

        scene = SceneConfig(
            text=text,
            lang=item.get("lang", "auto"),
            output_path=item.get("output_path", f"scene_{i+1:03d}.wav"),
            voice_preset=item.get("voice_preset"),
            voice_file=item.get("voice_file"),
            speed=item.get("speed"),
        )
        scenes.append(scene)

    return scenes


# ═══════════════════════════════════════════════════════════════════════════════
# PROGRESS REPORTING
# ═══════════════════════════════════════════════════════════════════════════════

def report_progress(current: int, total: int, message: str = "") -> None:
    """
    Print progress in pipeline-trackable format.

    Format: [PROGRESS:XX] message
    Where XX is 0-100 percentage.
    """
    if total <= 0:
        pct = 0
    else:
        pct = int((current / total) * 100)
    pct = min(pct, 100)
    print(f"[PROGRESS:{pct}] {message}")


# ═══════════════════════════════════════════════════════════════════════════════
# BATCH PROCESSOR
# ═══════════════════════════════════════════════════════════════════════════════

def process_batch(
    scenes: list[SceneConfig],
    output_dir: str,
    presets: dict,
    voice_override: Optional[str] = None,
    preset_override: Optional[str] = None,
    skip_preprocessing: bool = False,
) -> BatchResult:
    """
    Process a batch of TTS scenes through F5-TTS.

    Args:
        scenes: List of SceneConfig objects to process.
        output_dir: Directory to write output WAV files.
        presets: Loaded preset configurations dict.
        voice_override: If set, use this voice file for all scenes.
        preset_override: If set, use this preset for all scenes.
        skip_preprocessing: If True, skip phonetic preprocessing.

    Returns:
        BatchResult with completion statistics.
    """
    result = BatchResult(total_scenes=len(scenes))
    start_time = time.time()

    # Ensure output directory exists
    os.makedirs(output_dir, exist_ok=True)

    report_progress(0, len(scenes), f"Starting batch TTS ({len(scenes)} scenes)...")

    # ─── Load F5-TTS Model ────────────────────────────────────────────────────
    print("\n[1/2] Loading F5-TTS model...")
    model_start = time.time()

    try:
        from f5_tts.api import F5TTS
        model = F5TTS()
        print(f"  Model loaded in {time.time() - model_start:.1f}s")
    except ImportError:
        print("FATAL: F5-TTS not installed!")
        print("Run: pip install f5-tts torch torchaudio")
        result.errors.append({"scene": 0, "error": "F5-TTS not installed"})
        result.total_time = time.time() - start_time
        return result
    except Exception as e:
        print(f"FATAL: Failed to load F5-TTS model: {e}")
        result.errors.append({"scene": 0, "error": str(e)})
        result.total_time = time.time() - start_time
        return result

    # ─── Import Phonetic Helper ───────────────────────────────────────────────
    preprocess_fn = None
    if not skip_preprocessing:
        try:
            from phonetic_helper import preprocess_text
            preprocess_fn = preprocess_text
            print("  Phonetic helper loaded ✓")
        except ImportError:
            print("  [WARN] phonetic_helper.py not found — skipping preprocessing")

    # ─── Resolve Default Reference Voice ──────────────────────────────────────
    import f5_tts.api
    default_ref_file = os.path.join(
        os.path.dirname(f5_tts.api.__file__),
        "infer", "examples", "basic", "basic_ref_en.wav"
    )
    default_ref_text = "Some call me nature, others call me mother nature."

    # ─── Process Each Scene ───────────────────────────────────────────────────
    print(f"\n[2/2] Processing {len(scenes)} scenes...\n")

    for i, scene in enumerate(scenes):
        scene_num = i + 1
        scene_start = time.time()

        # Determine output path
        output_path = os.path.join(output_dir, scene.output_path)
        out_subdir = os.path.dirname(output_path)
        if out_subdir:
            os.makedirs(out_subdir, exist_ok=True)

        # Determine voice preset and speed
        active_preset = preset_override or scene.voice_preset
        speed = scene.speed or get_preset_speed(presets, active_preset)

        # Determine voice reference file
        voice_file = voice_override or scene.voice_file
        if not voice_file:
            preset_sample = get_preset_sample_file(presets, active_preset)
            if preset_sample and os.path.exists(preset_sample):
                voice_file = preset_sample

        # Pre-process text
        processed_text = scene.text
        if preprocess_fn and scene.lang in ("ta", "tanglish", "auto"):
            processed_text = preprocess_fn(scene.text, lang=scene.lang)

        print(f"  Scene {scene_num}/{len(scenes)}: "
              f"[{scene.lang}] {scene.text[:50]}{'...' if len(scene.text) > 50 else ''}")

        if processed_text != scene.text:
            print(f"    → Preprocessed: {processed_text[:60]}{'...' if len(processed_text) > 60 else ''}")

        # Generate TTS
        try:
            if voice_file and os.path.exists(voice_file):
                model.infer(
                    ref_file=voice_file,
                    ref_text="",
                    gen_text=processed_text,
                    file_wave=output_path,
                    speed=speed,
                )
            else:
                model.infer(
                    ref_file=default_ref_file,
                    ref_text=default_ref_text,
                    gen_text=processed_text,
                    file_wave=output_path,
                    speed=speed,
                )

            # Verify output
            if os.path.exists(output_path):
                size_kb = os.path.getsize(output_path) / 1024
                elapsed = time.time() - scene_start
                print(f"    ✓ Generated: {output_path} ({size_kb:.1f} KB, {elapsed:.1f}s)")
                result.completed += 1
                result.output_files.append(output_path)
            else:
                raise RuntimeError("Output file was not created")

        except Exception as e:
            elapsed = time.time() - scene_start
            error_msg = str(e)
            print(f"    ✗ FAILED ({elapsed:.1f}s): {error_msg}")
            result.failed += 1
            result.errors.append({
                "scene": scene_num,
                "text": scene.text[:100],
                "error": error_msg,
            })

        # Report progress
        report_progress(scene_num, len(scenes),
                        f"Scene {scene_num}/{len(scenes)} complete")

    result.total_time = time.time() - start_time
    return result


# ═══════════════════════════════════════════════════════════════════════════════
# TEST MODE
# ═══════════════════════════════════════════════════════════════════════════════

def generate_test_config(output_path: str) -> str:
    """Generate a sample scenes.json for testing."""
    test_config = {
        "scenes": [
            {
                "text": "வணக்கம்! GTRC Academy-க்கு வரவேற்கிறோம்.",
                "lang": "ta",
                "output_path": "scene_001_intro.wav",
                "voice_preset": "tamil_male_confident"
            },
            {
                "text": "இந்த Video-வில் நாம் AI Technology பற்றி பார்க்கலாம்.",
                "lang": "ta",
                "output_path": "scene_002_topic.wav",
                "voice_preset": "tamil_male_confident"
            },
            {
                "text": "Let's dive into the technical details of this project.",
                "lang": "en",
                "output_path": "scene_003_english.wav",
                "voice_preset": "english_narrator"
            },
            {
                "text": "Subscribe பண்ணுங்க, Like போடுங்க, Share பண்ணுங்க!",
                "lang": "tanglish",
                "output_path": "scene_004_cta.wav",
                "voice_preset": "tamil_male_energetic"
            },
        ]
    }

    config_file = os.path.join(output_path, "test_scenes.json")
    os.makedirs(output_path, exist_ok=True)
    with open(config_file, "w", encoding="utf-8") as f:
        json.dump(test_config, f, ensure_ascii=False, indent=2)

    print(f"  Test config written: {config_file}")
    return config_file


# ═══════════════════════════════════════════════════════════════════════════════
# CLI ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def main():
    """Main CLI entry point for batch TTS processing."""
    parser = argparse.ArgumentParser(
        description="ReelNex Batch TTS — Process multiple scenes through F5-TTS",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python batch_tts.py --config scenes.json --output-dir ./out/
  python batch_tts.py --config scenes.json --output-dir ./out/ --preset tamil_male_confident
  python batch_tts.py --test --output-dir ./test_out/
  python batch_tts.py --generate-config ./my_project/
        """
    )
    parser.add_argument(
        "--config", "-c",
        help="Path to scenes configuration JSON file"
    )
    parser.add_argument(
        "--output-dir", "-o", default="./tts_output/",
        help="Output directory for generated WAV files (default: ./tts_output/)"
    )
    parser.add_argument(
        "--preset", "-p",
        help="Override voice preset for all scenes"
    )
    parser.add_argument(
        "--voice", "-v",
        help="Override voice reference WAV file for all scenes"
    )
    parser.add_argument(
        "--presets-file",
        help="Path to voice_presets.json (default: auto-detect)"
    )
    parser.add_argument(
        "--skip-preprocessing", action="store_true",
        help="Skip phonetic preprocessing (use raw text)"
    )
    parser.add_argument(
        "--test", action="store_true",
        help="Run with a built-in test configuration"
    )
    parser.add_argument(
        "--generate-config", metavar="DIR",
        help="Generate a sample scenes.json in the given directory and exit"
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="Parse config and show what would be processed without generating audio"
    )

    args = parser.parse_args()

    # ─── Header ───────────────────────────────────────────────────────────────
    print(f"{'═'*60}")
    print(f"  ReelNex Batch TTS — F5-TTS Scene Processor")
    print(f"{'═'*60}")
    print()

    # ─── Generate Config Mode ─────────────────────────────────────────────────
    if args.generate_config:
        config_path = generate_test_config(args.generate_config)
        print(f"\n  Sample config generated at: {config_path}")
        print(f"  Edit it, then run: python batch_tts.py --config {config_path} --output-dir ./out/")
        sys.exit(0)

    # ─── Test Mode ────────────────────────────────────────────────────────────
    if args.test:
        print("  Mode: TEST (built-in sample scenes)")
        config_path = generate_test_config(args.output_dir)
        args.config = config_path

    # ─── Validate Args ────────────────────────────────────────────────────────
    if not args.config:
        parser.error("--config is required (or use --test / --generate-config)")

    # ─── Parse Config ─────────────────────────────────────────────────────────
    try:
        scenes = parse_config(args.config)
        print(f"  Config: {args.config}")
        print(f"  Scenes: {len(scenes)}")
        print(f"  Output: {os.path.abspath(args.output_dir)}")
        if args.preset:
            print(f"  Preset override: {args.preset}")
        if args.voice:
            print(f"  Voice override: {args.voice}")
        print()
    except (FileNotFoundError, ValueError, json.JSONDecodeError) as e:
        print(f"  ERROR: {e}")
        sys.exit(2)

    # ─── Load Presets ─────────────────────────────────────────────────────────
    presets = load_presets(args.presets_file)
    if presets:
        print(f"  Loaded {len(presets)} voice presets")
    print()

    # ─── Dry Run ──────────────────────────────────────────────────────────────
    if args.dry_run:
        print("  DRY RUN — No audio will be generated:\n")
        for i, scene in enumerate(scenes):
            preset = args.preset or scene.voice_preset or "(default)"
            speed = scene.speed or get_preset_speed(presets, args.preset or scene.voice_preset)
            print(f"  [{i+1}] {scene.lang:>8} | speed={speed:.2f} | preset={preset}")
            print(f"       Text: {scene.text[:70]}{'...' if len(scene.text) > 70 else ''}")
            print(f"       Out:  {os.path.join(args.output_dir, scene.output_path)}")
            print()
        print(f"  Total: {len(scenes)} scenes")
        sys.exit(0)

    # ─── Process Batch ────────────────────────────────────────────────────────
    result = process_batch(
        scenes=scenes,
        output_dir=args.output_dir,
        presets=presets,
        voice_override=args.voice,
        preset_override=args.preset,
        skip_preprocessing=args.skip_preprocessing,
    )

    # ─── Summary ──────────────────────────────────────────────────────────────
    print(f"\n{'═'*60}")
    print(f"  BATCH TTS COMPLETE")
    print(f"{'═'*60}")
    print(f"  Total scenes:  {result.total_scenes}")
    print(f"  Completed:     {result.completed} ✓")
    print(f"  Failed:        {result.failed} ✗")
    print(f"  Total time:    {result.total_time:.1f}s")
    if result.output_files:
        avg_time = result.total_time / len(result.output_files)
        print(f"  Avg per scene: {avg_time:.1f}s")
    print(f"  Output dir:    {os.path.abspath(args.output_dir)}")

    if result.errors:
        print(f"\n  Errors:")
        for err in result.errors:
            print(f"    Scene {err['scene']}: {err['error']}")

    if result.output_files:
        print(f"\n  Generated files:")
        for f in result.output_files:
            print(f"    {f}")

    print(f"{'═'*60}")

    # Exit code: 0 = all ok, 1 = partial failure, 2 = total failure
    if result.failed == 0 and result.completed > 0:
        sys.exit(0)
    elif result.completed > 0:
        sys.exit(1)
    else:
        sys.exit(2)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
ReelNex — SFX Generator Main Entry Point

Primary: NumPy DSP synthesizer (instant, no dependencies beyond numpy)
Secondary: AudioCraft/Stable Audio if available (AI-generated, text prompts)

Usage:
    python generate_sfx.py --type "whoosh" --output sfx.wav
    python generate_sfx.py --type "impact" --duration 2.0 --output boom.wav
    python generate_sfx.py --prompt "laser beam zap" --duration 2 --output laser.wav
    python generate_sfx.py --list-types
    python generate_sfx.py --list-presets
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Optional

# ═══════════════════════════════════════════════════════════════════
# Configuration
# ═══════════════════════════════════════════════════════════════════

SCRIPT_DIR = Path(__file__).parent.resolve()
SYNTHESIZER_PATH = SCRIPT_DIR / "synthesize_sfx.py"
LIBRARY_PATH = SCRIPT_DIR / "sfx_library.json"

# Synthesizer types (available without any AI model)
SYNTH_TYPES = ["whoosh", "click", "notification", "transition", "impact", "rise"]

# AI prompt presets (used when --prompt is specified or type not in synth types)
AI_PRESETS = {
    "whoosh": "fast whoosh transition sound effect, smooth swoosh, cinematic, clean",
    "click": "clean UI click sound, subtle button press, soft mechanical click",
    "notification": "clean digital notification chime, pleasant bell tone, short and crisp",
    "transition": "smooth cinematic transition sweep, film wipe sound effect",
    "impact": "deep cinematic impact hit, bass drop, powerful boom, single hit",
    "rise": "cinematic tension riser, building anticipation, ascending tone",
    "nature": "gentle nature ambience, birds chirping, soft wind through leaves",
    "glitch": "digital glitch sound effect, electronic distortion, data corruption",
    "typing": "mechanical keyboard typing sounds, multiple key presses",
    "rain": "rain falling on a window, gentle rainfall, ambient",
    "explosion": "distant explosion boom, war sound effect, rumble",
    "footsteps": "footsteps on concrete, walking pace, realistic",
}

# Duration constraints
MIN_DURATION = 0.05
MAX_DURATION = 30.0


# ═══════════════════════════════════════════════════════════════════
# Helpers
# ═══════════════════════════════════════════════════════════════════


def print_progress(message: str, level: str = "INFO"):
    """Print formatted progress message."""
    timestamp = time.strftime("%H:%M:%S")
    prefix = {
        "INFO": "ℹ️ ",
        "SUCCESS": "✅",
        "ERROR": "❌",
        "WARN": "⚠️ ",
        "PROGRESS": "🔊",
    }.get(level, "  ")
    print(f"[{timestamp}] {prefix} {message}", flush=True)


def check_audiocraft_available() -> bool:
    """Check if AudioCraft (Meta) is available."""
    try:
        import audiocraft  # noqa: F401
        return True
    except ImportError:
        return False


def check_stable_audio_available() -> bool:
    """Check if Stable Audio Tools is available."""
    try:
        import stable_audio_tools  # noqa: F401
        return True
    except ImportError:
        return False


def get_ai_backend() -> Optional[str]:
    """Detect available AI backend. Returns 'audiocraft', 'stable_audio', or None."""
    if check_audiocraft_available():
        return "audiocraft"
    if check_stable_audio_available():
        return "stable_audio"
    return None


# ═══════════════════════════════════════════════════════════════════
# Synthesis Engine (Primary — NumPy DSP)
# ═══════════════════════════════════════════════════════════════════


def generate_with_synthesizer(sfx_type: str, duration: Optional[float],
                               intensity: float, output_path: str,
                               sample_rate: int = 44100, seed: Optional[int] = None) -> dict:
    """
    Generate SFX using the NumPy DSP synthesizer.

    Returns:
        dict with generation metadata
    """
    # Import synthesizer
    sys.path.insert(0, str(SCRIPT_DIR))
    from synthesize_sfx import synthesize, write_wav, SFX_TYPES

    if sfx_type not in SFX_TYPES:
        raise ValueError(
            f"Synthesizer does not support type '{sfx_type}'. "
            f"Available: {', '.join(SFX_TYPES.keys())}. "
            f"Use --prompt for AI-generated sounds."
        )

    # Set seed
    if seed is not None:
        import numpy as np
        np.random.seed(seed)

    start_time = time.time()

    # Synthesize
    import numpy as np
    audio = synthesize(
        sfx_type=sfx_type,
        duration=duration,
        intensity=intensity,
        sample_rate=sample_rate
    )

    # Write output
    output_file = write_wav(output_path, audio, sample_rate)
    elapsed = time.time() - start_time

    # Stats
    actual_duration = len(audio) / sample_rate
    file_size = Path(output_file).stat().st_size
    peak_db = 20 * np.log10(np.abs(audio).max() + 1e-10)

    return {
        "success": True,
        "engine": "numpy_dsp",
        "file": output_file,
        "type": sfx_type,
        "duration_seconds": round(actual_duration, 3),
        "sample_rate": sample_rate,
        "file_size_kb": round(file_size / 1024, 2),
        "peak_db": round(peak_db, 1),
        "generation_time_ms": round(elapsed * 1000, 1),
    }


# ═══════════════════════════════════════════════════════════════════
# AI Engine (Secondary — AudioCraft)
# ═══════════════════════════════════════════════════════════════════


def generate_with_audiocraft(prompt: str, duration: float,
                              output_path: str) -> dict:
    """
    Generate SFX using Meta's AudioCraft (AudioGen/MusicGen).

    Requires: pip install audiocraft torch torchaudio
    """
    import torch
    import torchaudio
    from audiocraft.models import AudioGen

    print_progress("Loading AudioCraft AudioGen model...", "PROGRESS")
    start_time = time.time()

    # Load model
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = AudioGen.get_pretrained("facebook/audiogen-medium")
    model.set_generation_params(duration=duration)

    print_progress(f"Model loaded on {device}", "INFO")
    print_progress(f"Generating: \"{prompt}\"", "PROGRESS")

    # Generate
    gen_start = time.time()
    wav = model.generate([prompt])
    gen_elapsed = time.time() - gen_start

    # Save
    output_path = Path(output_path)
    if output_path.suffix.lower() != ".wav":
        output_path = output_path.with_suffix(".wav")
    output_path.parent.mkdir(parents=True, exist_ok=True)

    audio = wav[0].cpu()
    torchaudio.save(str(output_path), audio, model.sample_rate)

    file_size = output_path.stat().st_size
    total_elapsed = time.time() - start_time

    return {
        "success": True,
        "engine": "audiocraft",
        "model": "facebook/audiogen-medium",
        "file": str(output_path.resolve()),
        "prompt": prompt,
        "duration_seconds": duration,
        "sample_rate": model.sample_rate,
        "file_size_kb": round(file_size / 1024, 2),
        "generation_time_ms": round(gen_elapsed * 1000, 1),
        "total_time_ms": round(total_elapsed * 1000, 1),
    }


def generate_with_stable_audio(prompt: str, duration: float,
                                output_path: str) -> dict:
    """
    Generate SFX using Stability AI's Stable Audio Open.

    Requires: pip install stable-audio-tools torch torchaudio
    """
    import torch
    import torchaudio
    from stable_audio_tools import get_pretrained_model
    from stable_audio_tools.inference.generation import generate_diffusion_cond

    print_progress("Loading Stable Audio Open model...", "PROGRESS")
    start_time = time.time()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model, model_config = get_pretrained_model("stabilityai/stable-audio-open-1.0")
    model = model.to(device)
    sample_rate = model_config["sample_rate"]

    print_progress(f"Model loaded on {device}", "INFO")
    print_progress(f"Generating: \"{prompt}\"", "PROGRESS")

    gen_start = time.time()
    conditioning = [{
        "prompt": prompt,
        "seconds_start": 0,
        "seconds_total": duration
    }]

    with torch.no_grad():
        output = generate_diffusion_cond(
            model,
            steps=100,
            cfg_scale=7,
            conditioning=conditioning,
            sample_size=int(duration * sample_rate),
            sigma_min=0.3,
            sigma_max=500,
            sampler_type="dpmpp-3m-sde",
            device=device
        )

    gen_elapsed = time.time() - gen_start

    # Save
    output_path = Path(output_path)
    if output_path.suffix.lower() != ".wav":
        output_path = output_path.with_suffix(".wav")
    output_path.parent.mkdir(parents=True, exist_ok=True)

    audio = output.squeeze(0).cpu()
    audio = audio / audio.abs().max().clamp(min=1e-8)
    torchaudio.save(str(output_path), audio, sample_rate)

    file_size = output_path.stat().st_size
    total_elapsed = time.time() - start_time

    return {
        "success": True,
        "engine": "stable_audio",
        "model": "stabilityai/stable-audio-open-1.0",
        "file": str(output_path.resolve()),
        "prompt": prompt,
        "duration_seconds": duration,
        "sample_rate": sample_rate,
        "file_size_kb": round(file_size / 1024, 2),
        "generation_time_ms": round(gen_elapsed * 1000, 1),
        "total_time_ms": round(total_elapsed * 1000, 1),
    }


# ═══════════════════════════════════════════════════════════════════
# Main Generation Logic
# ═══════════════════════════════════════════════════════════════════


def generate_sfx(sfx_type: Optional[str] = None, prompt: Optional[str] = None,
                  duration: Optional[float] = None, intensity: float = 0.7,
                  output_path: str = "./output/generated_sfx.wav",
                  sample_rate: int = 44100, seed: Optional[int] = None,
                  force_ai: bool = False) -> dict:
    """
    Main SFX generation function.

    Strategy:
      1. If type is a known synth type and not force_ai → use NumPy synthesizer
      2. If prompt provided or type not in synth → try AI backend
      3. If AI not available → fall back to closest synth type or error

    Args:
        sfx_type: SFX type name (whoosh, click, notification, etc.)
        prompt: Text prompt for AI generation
        duration: Duration in seconds
        intensity: Synthesis intensity 0.0-1.0
        output_path: Output WAV file path
        sample_rate: Sample rate
        seed: Random seed
        force_ai: Force AI backend even for synth-supported types

    Returns:
        dict with generation result metadata
    """
    # Determine generation strategy
    use_synthesizer = False
    ai_prompt = None

    if prompt and not sfx_type:
        # Pure prompt mode → try AI
        ai_prompt = prompt
    elif sfx_type and sfx_type in SYNTH_TYPES and not force_ai:
        # Known synth type → use synthesizer
        use_synthesizer = True
    elif sfx_type and sfx_type in AI_PRESETS:
        # Known preset but not synth type (or force_ai) → try AI with preset prompt
        ai_prompt = AI_PRESETS[sfx_type]
    elif sfx_type:
        # Unknown type — try as prompt
        ai_prompt = f"{sfx_type} sound effect"
    else:
        raise ValueError("Please provide --type or --prompt")

    # Strategy 1: NumPy synthesizer
    if use_synthesizer:
        print_progress(f"Using NumPy DSP synthesizer for '{sfx_type}'", "INFO")
        return generate_with_synthesizer(
            sfx_type=sfx_type,
            duration=duration,
            intensity=intensity,
            output_path=output_path,
            sample_rate=sample_rate,
            seed=seed
        )

    # Strategy 2: AI backend
    ai_backend = get_ai_backend()

    if ai_backend == "audiocraft":
        print_progress("Using AudioCraft AI backend", "INFO")
        actual_duration = duration if duration else 3.0
        return generate_with_audiocraft(ai_prompt, actual_duration, output_path)

    elif ai_backend == "stable_audio":
        print_progress("Using Stable Audio Open AI backend", "INFO")
        actual_duration = duration if duration else 3.0
        return generate_with_stable_audio(ai_prompt, actual_duration, output_path)

    # Strategy 3: Fallback — map to closest synth type
    print_progress("No AI backend available — falling back to synthesizer", "WARN")

    # Try to map the requested type/prompt to a synth type
    fallback_map = {
        "nature": "whoosh",
        "glitch": "click",
        "typing": "click",
        "rain": "whoosh",
        "explosion": "impact",
        "footsteps": "click",
        "riser": "rise",
        "boom": "impact",
        "swoosh": "whoosh",
        "sweep": "transition",
        "chime": "notification",
        "alert": "notification",
        "bell": "notification",
        "hit": "impact",
        "punch": "impact",
        "buildup": "rise",
        "tension": "rise",
    }

    fallback_type = None
    search_term = (sfx_type or prompt or "").lower()

    # Direct match
    if search_term in SYNTH_TYPES:
        fallback_type = search_term
    else:
        # Search in fallback map
        for keyword, synth_type in fallback_map.items():
            if keyword in search_term:
                fallback_type = synth_type
                break

    if fallback_type:
        print_progress(f"Mapped to synthesizer type: '{fallback_type}'", "INFO")
        return generate_with_synthesizer(
            sfx_type=fallback_type,
            duration=duration,
            intensity=intensity,
            output_path=output_path,
            sample_rate=sample_rate,
            seed=seed
        )

    # Last resort: use whoosh as generic
    print_progress("Using 'whoosh' as generic fallback", "WARN")
    return generate_with_synthesizer(
        sfx_type="whoosh",
        duration=duration,
        intensity=intensity,
        output_path=output_path,
        sample_rate=sample_rate,
        seed=seed
    )


# ═══════════════════════════════════════════════════════════════════
# CLI
# ═══════════════════════════════════════════════════════════════════


def list_all():
    """Print all available SFX types and presets."""
    print("\n╔══════════════════════════════════════════════════════════════════╗")
    print("║           ReelNex SFX Generator — Available Sounds             ║")
    print("╠══════════════════════════════════════════════════════════════════╣")
    print("║  SYNTHESIZER (instant, no AI needed):                          ║")
    print("╠══════════════════════════════════════════════════════════════════╣")

    from synthesize_sfx import SFX_TYPES
    for name, info in SFX_TYPES.items():
        dur = info["default_duration"]
        desc = info["description"][:38]
        print(f"║  ⚡ {name:<12} │ {desc:<38} ({dur}s) ║")

    print("╠══════════════════════════════════════════════════════════════════╣")
    print("║  AI PRESETS (requires audiocraft or stable-audio-tools):       ║")
    print("╠══════════════════════════════════════════════════════════════════╣")

    ai_only = {k: v for k, v in AI_PRESETS.items() if k not in SYNTH_TYPES}
    for name, prompt in ai_only.items():
        desc = prompt[:42]
        print(f"║  🤖 {name:<12} │ {desc:<42} ║")

    # AI backend status
    ai = get_ai_backend()
    print("╠══════════════════════════════════════════════════════════════════╣")
    if ai:
        print(f"║  AI Backend: ✅ {ai:<48} ║")
    else:
        print("║  AI Backend: ❌ Not available (numpy synth will be used)     ║")
    print("╚══════════════════════════════════════════════════════════════════╝\n")


def main():
    parser = argparse.ArgumentParser(
        description="ReelNex SFX Generator — NumPy DSP + AI",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python generate_sfx.py --type "whoosh" --output sfx.wav
  python generate_sfx.py --type "impact" --duration 2.0 --output boom.wav
  python generate_sfx.py --type "notification" --intensity 0.5 --output chime.wav
  python generate_sfx.py --prompt "laser beam zap" --duration 2 --output laser.wav
  python generate_sfx.py --list-types
        """
    )

    parser.add_argument("--type", type=str,
                        help="SFX type (whoosh, click, notification, transition, impact, rise, etc.)")
    parser.add_argument("--prompt", type=str,
                        help="Text prompt for AI generation (requires AI backend)")
    parser.add_argument("--duration", type=float, default=None,
                        help="Duration in seconds (default varies by type)")
    parser.add_argument("--intensity", type=float, default=0.7,
                        help="Synthesis intensity 0.0-1.0 (default: 0.7)")
    parser.add_argument("--output", type=str, default="./output/generated_sfx.wav",
                        help="Output WAV file path")
    parser.add_argument("--sample-rate", type=int, default=44100,
                        help="Sample rate in Hz (default: 44100)")
    parser.add_argument("--seed", type=int, default=None,
                        help="Random seed for reproducible output")
    parser.add_argument("--force-ai", action="store_true",
                        help="Force AI backend even for synth-supported types")
    parser.add_argument("--list-types", action="store_true",
                        help="List all available SFX types")
    parser.add_argument("--list-presets", action="store_true",
                        help="Alias for --list-types")
    parser.add_argument("--json", action="store_true",
                        help="Output result as JSON")

    args = parser.parse_args()

    # List mode
    if args.list_types or args.list_presets:
        list_all()
        sys.exit(0)

    # Validate input
    if not args.type and not args.prompt:
        print_progress("Error: Please provide --type or --prompt", "ERROR")
        parser.print_help()
        sys.exit(1)

    # Validate duration
    if args.duration is not None:
        if args.duration < MIN_DURATION:
            print_progress(f"Error: Duration must be >= {MIN_DURATION}s", "ERROR")
            sys.exit(1)
        if args.duration > MAX_DURATION:
            print_progress(f"Error: Duration must be <= {MAX_DURATION}s", "ERROR")
            sys.exit(1)

    # Banner
    if not args.json:
        print("\n╔══════════════════════════════════════════════════════════════════╗")
        print("║              ReelNex SFX Generator v2.0                        ║")
        print("║         NumPy DSP Synthesizer + AI Fallback                    ║")
        print("╚══════════════════════════════════════════════════════════════════╝\n")

    # Generate
    try:
        result = generate_sfx(
            sfx_type=args.type,
            prompt=args.prompt,
            duration=args.duration,
            intensity=args.intensity,
            output_path=args.output,
            sample_rate=args.sample_rate,
            seed=args.seed,
            force_ai=args.force_ai
        )

        if args.json:
            print(json.dumps(result, indent=2))
        else:
            print_progress(f"Engine: {result['engine']}", "SUCCESS")
            print_progress(f"Output: {result['file']}", "SUCCESS")
            print_progress(f"Duration: {result['duration_seconds']}s", "INFO")
            print_progress(f"Size: {result['file_size_kb']} KB", "INFO")
            print_progress(f"Time: {result['generation_time_ms']}ms", "INFO")
            print(f"\n✅ Done! → {result['file']}\n")

    except KeyboardInterrupt:
        print_progress("Cancelled by user", "WARN")
        sys.exit(130)
    except Exception as e:
        if args.json:
            print(json.dumps({"success": False, "error": str(e)}))
        else:
            print_progress(f"Generation failed: {e}", "ERROR")
        sys.exit(1)


if __name__ == "__main__":
    main()

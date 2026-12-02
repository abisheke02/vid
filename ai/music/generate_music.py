#!/usr/bin/env python3
"""
ReelNex — Background Music Generation using MusicGen (Meta AudioCraft)

Production-quality music generator for the ReelNex AI Video Platform.
Supports text prompts, style presets (from music_presets.json), fade effects,
loudness normalization, and structured [PROGRESS:XX] reporting for the UI.

Models:
    - facebook/musicgen-small   (~300M params, fast, decent quality)
    - facebook/musicgen-medium  (~1.5B params, balanced)  [DEFAULT]
    - facebook/musicgen-large   (~3.3B params, best quality, slow)

Usage:
    python generate_music.py --prompt "uplifting corporate" --duration 30 --output music.wav
    python generate_music.py --preset corporate --duration 60 --output bg.wav
    python generate_music.py --preset epic --duration 45 --model large --output epic.wav
    python generate_music.py --list-presets
"""

import argparse
import os
import sys
import time
import json
import math
import struct
import wave
from pathlib import Path
from typing import Optional, Dict, Any, Tuple

# ═══════════════════════════════════════════════════════════════════
# Constants
# ═══════════════════════════════════════════════════════════════════

SCRIPT_DIR = Path(__file__).parent.resolve()
PRESETS_FILE = SCRIPT_DIR / "music_presets.json"
DEFAULT_OUTPUT_DIR = SCRIPT_DIR / "output"

MODEL_VARIANTS = {
    "small": "facebook/musicgen-small",
    "medium": "facebook/musicgen-medium",
    "large": "facebook/musicgen-large",
}

DEFAULT_MODEL = "medium"
MAX_DURATION = 300  # 5 minutes hard limit
RECOMMENDED_MAX = 120  # Quality degrades beyond this

# Fallback presets if JSON file is missing
BUILTIN_PRESETS = {
    "corporate": {
        "prompt": "upbeat corporate background music, professional, clean, motivational, synthesizer and light drums, modern business presentation",
        "description": "Professional, upbeat music for business presentations",
        "cfg_coef": 3.0,
        "temperature": 1.0,
        "top_k": 250
    },
    "epic": {
        "prompt": "epic cinematic orchestral music, powerful drums, soaring strings, heroic brass, building intensity, film trailer style",
        "description": "Dramatic orchestral music for impactful moments",
        "cfg_coef": 3.5,
        "temperature": 1.0,
        "top_k": 250
    },
    "chill": {
        "prompt": "relaxing lo-fi chill beats, soft piano, warm pads, gentle percussion, ambient atmosphere, calm and peaceful",
        "description": "Relaxing ambient music for calm scenes",
        "cfg_coef": 2.5,
        "temperature": 0.9,
        "top_k": 200
    },
    "dramatic": {
        "prompt": "dramatic tension music, suspenseful, dark strings, deep bass, building anticipation, cinematic thriller",
        "description": "Suspenseful music for dramatic sequences",
        "cfg_coef": 3.5,
        "temperature": 1.0,
        "top_k": 250
    }
}


# ═══════════════════════════════════════════════════════════════════
# Progress & Logging
# ═══════════════════════════════════════════════════════════════════

def emit_progress(percent: int, message: str = ""):
    """Emit a structured progress marker for the Node.js bridge / Electron UI."""
    percent = max(0, min(100, percent))
    msg = f" {message}" if message else ""
    print(f"[PROGRESS:{percent:02d}]{msg}", flush=True)


def log(message: str, level: str = "INFO"):
    """Print a timestamped log message."""
    timestamp = time.strftime("%H:%M:%S")
    prefixes = {
        "INFO": "ℹ️ ",
        "SUCCESS": "✅",
        "ERROR": "❌",
        "WARN": "⚠️ ",
        "MUSIC": "🎵",
    }
    prefix = prefixes.get(level, "  ")
    print(f"[{timestamp}] {prefix} {message}", flush=True)


# ═══════════════════════════════════════════════════════════════════
# Presets
# ═══════════════════════════════════════════════════════════════════

def load_presets() -> Dict[str, Any]:
    """Load presets from music_presets.json, falling back to built-in presets."""
    if PRESETS_FILE.exists():
        try:
            with open(PRESETS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            # Support both flat dict and nested {"presets": {...}} format
            if "presets" in data:
                return data["presets"]
            return data
        except (json.JSONDecodeError, IOError) as e:
            log(f"Warning: Could not load {PRESETS_FILE}: {e}", "WARN")

    return BUILTIN_PRESETS


def get_preset(name: str) -> Optional[Dict[str, Any]]:
    """Get a specific preset by name."""
    presets = load_presets()
    return presets.get(name)


def list_presets():
    """Display all available presets."""
    presets = load_presets()
    print("\n╔══════════════════════════════════════════════════════════════════╗")
    print("║          ReelNex Music Generator — Style Presets               ║")
    print("╠══════════════════════════════════════════════════════════════════╣")
    for name, preset in presets.items():
        desc = preset.get("description", "No description")[:48]
        print(f"║  {name:<14} │ {desc:<47} ║")
    print("╚══════════════════════════════════════════════════════════════════╝")
    print(f"\n  Source: {PRESETS_FILE if PRESETS_FILE.exists() else 'built-in defaults'}")
    print(f"  Total presets: {len(presets)}\n")


# ═══════════════════════════════════════════════════════════════════
# Audio Post-Processing
# ═══════════════════════════════════════════════════════════════════

def apply_fade(audio_tensor, sample_rate: int, fade_in_ms: int = 500, fade_out_ms: int = 1000):
    """Apply fade-in and fade-out to avoid clicks/pops at boundaries."""
    import torch

    num_samples = audio_tensor.shape[-1]
    fade_in_samples = int(sample_rate * fade_in_ms / 1000)
    fade_out_samples = int(sample_rate * fade_out_ms / 1000)

    # Clamp to available samples
    fade_in_samples = min(fade_in_samples, num_samples // 4)
    fade_out_samples = min(fade_out_samples, num_samples // 4)

    # Create fade curves (raised cosine for smooth transitions)
    if fade_in_samples > 0:
        fade_in_curve = torch.linspace(0.0, math.pi / 2, fade_in_samples, device=audio_tensor.device)
        fade_in_curve = torch.sin(fade_in_curve) ** 2
        audio_tensor[..., :fade_in_samples] *= fade_in_curve

    if fade_out_samples > 0:
        fade_out_curve = torch.linspace(math.pi / 2, 0.0, fade_out_samples, device=audio_tensor.device)
        fade_out_curve = torch.sin(fade_out_curve) ** 2
        audio_tensor[..., -fade_out_samples:] *= fade_out_curve

    return audio_tensor


def normalize_loudness(audio_tensor, target_lufs: float = -14.0):
    """Simple peak normalization toward a target loudness level."""
    import torch

    peak = audio_tensor.abs().max()
    if peak > 0:
        # Target peak based on desired LUFS (approximate)
        target_peak = 10 ** ((target_lufs + 3) / 20)
        gain = min(target_peak / peak.item(), 1.0)  # Never amplify above 0dBFS
        audio_tensor = audio_tensor * gain

    return audio_tensor


# ═══════════════════════════════════════════════════════════════════
# Model Loading & Generation
# ═══════════════════════════════════════════════════════════════════

def load_model(model_size: str = DEFAULT_MODEL) -> Tuple[Any, str, int]:
    """
    Load MusicGen model. Auto-downloads on first run.
    Returns: (model, device_name, sample_rate)
    """
    emit_progress(5, "Loading MusicGen model...")

    model_id = MODEL_VARIANTS.get(model_size, MODEL_VARIANTS[DEFAULT_MODEL])
    log(f"Loading model: {model_id}", "MUSIC")
    log("First run will download the model — please wait...", "INFO")

    try:
        from audiocraft.models import MusicGen
        import torch
    except ImportError as e:
        log(f"Missing dependency: {e}", "ERROR")
        log("Run setup_music.bat or: pip install audiocraft torch torchaudio", "ERROR")
        sys.exit(1)

    # Determine device
    if torch.cuda.is_available():
        device = "cuda"
        gpu_name = torch.cuda.get_device_name(0)
        vram = torch.cuda.get_device_properties(0).total_mem / (1024**3)
        log(f"Using GPU: {gpu_name} ({vram:.1f} GB VRAM)", "INFO")
    else:
        device = "cpu"
        log("Using CPU — generation will be significantly slower", "WARN")

    emit_progress(10, "Downloading/loading model weights...")

    start = time.time()
    try:
        model = MusicGen.get_pretrained(model_id)
    except Exception as e:
        log(f"Failed to load model '{model_id}': {e}", "ERROR")
        if model_size != "small":
            log("Trying fallback to musicgen-small...", "WARN")
            try:
                model = MusicGen.get_pretrained(MODEL_VARIANTS["small"])
                model_id = MODEL_VARIANTS["small"]
            except Exception as e2:
                log(f"Fallback also failed: {e2}", "ERROR")
                sys.exit(1)
        else:
            sys.exit(1)

    elapsed = time.time() - start
    log(f"Model loaded in {elapsed:.1f}s ({model_id})", "SUCCESS")
    emit_progress(25, "Model ready")

    return model, device, model.sample_rate


def generate_music(
    prompt: str,
    duration: float,
    output_path: str,
    model_size: str = DEFAULT_MODEL,
    cfg_coef: float = 3.0,
    temperature: float = 1.0,
    top_k: int = 250,
    fade_in_ms: int = 500,
    fade_out_ms: int = 1000,
    normalize: bool = True,
    seed: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Generate music from a text prompt using MusicGen.

    Args:
        prompt: Text description of desired music
        duration: Length in seconds
        output_path: Where to save the WAV file
        model_size: small/medium/large
        cfg_coef: Classifier-free guidance coefficient (higher = more prompt adherence)
        temperature: Sampling temperature (higher = more randomness)
        top_k: Top-k sampling parameter
        fade_in_ms: Fade-in duration in milliseconds
        fade_out_ms: Fade-out duration in milliseconds
        normalize: Whether to apply loudness normalization
        seed: Random seed for reproducibility (None = random)

    Returns:
        Dictionary with metadata about the generated file
    """
    import torch
    import torchaudio

    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Load model
    model, device, sample_rate = load_model(model_size)

    # Set seed for reproducibility
    actual_seed = seed if seed is not None else int(time.time() * 1000) % (2**32)
    torch.manual_seed(actual_seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed(actual_seed)

    # Configure generation parameters
    emit_progress(30, "Configuring generation parameters...")
    log(f"Prompt: \"{prompt}\"", "MUSIC")
    log(f"Duration: {duration}s | CFG: {cfg_coef} | Temp: {temperature} | Top-K: {top_k}", "INFO")

    model.set_generation_params(
        use_sampling=True,
        top_k=top_k,
        top_p=0.0,  # Disabled when top_k is set
        temperature=temperature,
        duration=duration,
        cfg_coef=cfg_coef,
    )

    # Generate audio
    emit_progress(35, "Generating audio (this may take a while)...")
    log(f"Generating {duration}s of music...", "MUSIC")

    gen_start = time.time()

    with torch.no_grad():
        wav = model.generate(
            descriptions=[prompt],
            progress=True,
        )

    gen_elapsed = time.time() - gen_start
    gen_speed = duration / gen_elapsed if gen_elapsed > 0 else 0
    log(f"Generation completed in {gen_elapsed:.1f}s ({gen_speed:.1f}x realtime)", "SUCCESS")
    emit_progress(75, "Generation complete, post-processing...")

    # Extract audio tensor: shape [batch, channels, samples]
    audio = wav[0].cpu()  # [channels, samples]

    # Post-processing
    emit_progress(80, "Applying fade effects...")
    if fade_in_ms > 0 or fade_out_ms > 0:
        audio = apply_fade(audio, sample_rate, fade_in_ms, fade_out_ms)

    emit_progress(85, "Normalizing loudness...")
    if normalize:
        audio = normalize_loudness(audio, target_lufs=-14.0)

    # Clamp to prevent clipping
    audio = torch.clamp(audio, -1.0, 1.0)

    # Save output
    emit_progress(90, "Saving audio file...")

    # Ensure .wav extension
    if output_path.suffix.lower() not in (".wav", ".mp3", ".flac"):
        output_path = output_path.with_suffix(".wav")

    if output_path.suffix.lower() == ".wav":
        torchaudio.save(str(output_path), audio, sample_rate)
    elif output_path.suffix.lower() == ".flac":
        torchaudio.save(str(output_path), audio, sample_rate, format="flac")
    else:
        # Default to WAV for unsupported formats
        output_path = output_path.with_suffix(".wav")
        torchaudio.save(str(output_path), audio, sample_rate)

    # Calculate file info
    file_size_bytes = output_path.stat().st_size
    file_size_mb = file_size_bytes / (1024 * 1024)
    actual_duration = audio.shape[-1] / sample_rate

    emit_progress(95, "Finalizing...")

    # Build metadata
    metadata = {
        "success": True,
        "file": str(output_path.resolve()),
        "filename": output_path.name,
        "prompt": prompt,
        "duration_requested": duration,
        "duration_actual": round(actual_duration, 2),
        "sample_rate": sample_rate,
        "channels": audio.shape[0],
        "model": MODEL_VARIANTS.get(model_size, model_size),
        "model_size": model_size,
        "file_size_bytes": file_size_bytes,
        "file_size_mb": round(file_size_mb, 2),
        "generation_time_seconds": round(gen_elapsed, 2),
        "realtime_factor": round(gen_speed, 2),
        "parameters": {
            "cfg_coef": cfg_coef,
            "temperature": temperature,
            "top_k": top_k,
            "seed": actual_seed,
            "fade_in_ms": fade_in_ms,
            "fade_out_ms": fade_out_ms,
            "normalized": normalize,
        },
        "device": device,
    }

    log(f"Saved: {output_path} ({file_size_mb:.1f} MB, {actual_duration:.1f}s)", "SUCCESS")
    emit_progress(100, "Done!")

    # Print JSON metadata for programmatic consumers
    print(f"\n[METADATA]{json.dumps(metadata)}", flush=True)

    return metadata


# ═══════════════════════════════════════════════════════════════════
# CLI Entry Point
# ═══════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Music Generator — MusicGen (Meta AudioCraft)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python generate_music.py --prompt "happy ukulele background" --duration 30 --output music.wav
  python generate_music.py --preset corporate --duration 60 --output corporate_bg.wav
  python generate_music.py --preset epic --duration 45 --model large --output epic.wav
  python generate_music.py --list-presets
  python generate_music.py --prompt "dark ambient" --duration 30 --cfg 4.0 --temp 0.8
        """
    )

    # Input options (mutually exclusive-ish: preset overrides prompt)
    parser.add_argument("--prompt", type=str, help="Text description of desired music")
    parser.add_argument("--preset", "--style", type=str,
                        help="Use a named preset from music_presets.json")
    parser.add_argument("--list-presets", "--list-styles", action="store_true",
                        help="List available style presets and exit")

    # Generation parameters
    parser.add_argument("--duration", type=float, default=30.0,
                        help="Duration in seconds (default: 30, max: 300)")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL,
                        choices=list(MODEL_VARIANTS.keys()),
                        help="Model size: small, medium, large (default: medium)")
    parser.add_argument("--cfg", type=float, default=None,
                        help="Classifier-free guidance coefficient (default: 3.0)")
    parser.add_argument("--temp", "--temperature", type=float, default=None,
                        help="Sampling temperature (default: 1.0)")
    parser.add_argument("--top-k", type=int, default=None,
                        help="Top-k sampling (default: 250)")
    parser.add_argument("--seed", type=int, default=None,
                        help="Random seed for reproducibility")

    # Output options
    parser.add_argument("--output", "-o", type=str, default=None,
                        help="Output file path (default: ./output/generated_music.wav)")
    parser.add_argument("--no-fade", action="store_true",
                        help="Disable fade-in/fade-out")
    parser.add_argument("--no-normalize", action="store_true",
                        help="Disable loudness normalization")
    parser.add_argument("--fade-in", type=int, default=500,
                        help="Fade-in duration in ms (default: 500)")
    parser.add_argument("--fade-out", type=int, default=1000,
                        help="Fade-out duration in ms (default: 1000)")

    # Utility
    parser.add_argument("--json", action="store_true",
                        help="Output only JSON metadata (for programmatic use)")

    args = parser.parse_args()

    # ─── List presets mode ────────────────────────────────────────
    if args.list_presets:
        list_presets()
        sys.exit(0)

    # ─── Determine prompt and parameters ──────────────────────────
    cfg_coef = args.cfg if args.cfg is not None else 3.0
    temperature = args.temp if args.temp is not None else 1.0
    top_k = args.top_k if args.top_k is not None else 250

    if args.preset:
        preset = get_preset(args.preset)
        if not preset:
            available = ", ".join(load_presets().keys())
            log(f"Unknown preset '{args.preset}'. Available: {available}", "ERROR")
            sys.exit(1)
        prompt = preset["prompt"]
        # Use preset's generation params as defaults (CLI overrides still win)
        if args.cfg is None:
            cfg_coef = preset.get("cfg_coef", 3.0)
        if args.temp is None:
            temperature = preset.get("temperature", 1.0)
        if args.top_k is None:
            top_k = preset.get("top_k", 250)
        log(f"Using preset: {args.preset}", "MUSIC")
    elif args.prompt:
        prompt = args.prompt
    else:
        log("Error: Provide --prompt or --preset (use --list-presets to see options)", "ERROR")
        parser.print_help()
        sys.exit(1)

    # ─── Validate duration ────────────────────────────────────────
    if args.duration <= 0:
        log("Error: Duration must be positive", "ERROR")
        sys.exit(1)
    if args.duration > MAX_DURATION:
        log(f"Error: Duration cannot exceed {MAX_DURATION}s", "ERROR")
        sys.exit(1)
    if args.duration > RECOMMENDED_MAX:
        log(f"Warning: Durations over {RECOMMENDED_MAX}s may produce lower quality", "WARN")

    # ─── Determine output path ────────────────────────────────────
    if args.output:
        output_path = args.output
    else:
        DEFAULT_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        timestamp = time.strftime("%Y%m%d_%H%M%S")
        output_path = str(DEFAULT_OUTPUT_DIR / f"music_{timestamp}.wav")

    # ─── Banner ───────────────────────────────────────────────────
    if not args.json:
        print("\n╔══════════════════════════════════════════════════════════════════╗")
        print("║            ReelNex Music Generator v2.0 (MusicGen)             ║")
        print("╚══════════════════════════════════════════════════════════════════╝\n")

    emit_progress(0, "Starting music generation...")

    # ─── Generate ─────────────────────────────────────────────────
    try:
        result = generate_music(
            prompt=prompt,
            duration=args.duration,
            output_path=output_path,
            model_size=args.model,
            cfg_coef=cfg_coef,
            temperature=temperature,
            top_k=top_k,
            fade_in_ms=0 if args.no_fade else args.fade_in,
            fade_out_ms=0 if args.no_fade else args.fade_out,
            normalize=not args.no_normalize,
            seed=args.seed,
        )

        if not args.json:
            print(f"\n✅ Done! Output: {result['file']}")
            print(f"   Duration: {result['duration_actual']}s | Size: {result['file_size_mb']} MB")
            print(f"   Generated in {result['generation_time_seconds']}s "
                  f"({result['realtime_factor']}x realtime)\n")

    except KeyboardInterrupt:
        log("\nGeneration cancelled by user", "WARN")
        emit_progress(0, "Cancelled")
        sys.exit(130)
    except Exception as e:
        log(f"Generation failed: {e}", "ERROR")
        import traceback
        traceback.print_exc()
        emit_progress(0, f"Error: {e}")
        # Output error as JSON for programmatic consumers
        error_meta = {"success": False, "error": str(e)}
        print(f"\n[METADATA]{json.dumps(error_meta)}", flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()

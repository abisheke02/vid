#!/usr/bin/env python3
"""
ReelNex — FFmpeg-Based Audio Mixer (Production)

Mixes voice, background music, and sound effects into a final audio track.
Features:
  - Per-track volume control (voice, music, SFX)
  - Configurable fade-in / fade-out
  - Sidechain ducking (music ducks under voice)
  - EBU R128 loudness normalization
  - SFX placement at arbitrary timestamps
  - Music auto-loop to match voice duration

Requires: ffmpeg + ffprobe installed and in PATH

Usage:
    python mix_audio.py --voice v.wav --music m.wav --sfx s.wav --output mix.wav
    python mix_audio.py --voice v.wav --music m.wav --sfx "whoosh.wav@2.5,boom.wav@10" \\
        --voice-vol 1.0 --music-vol 0.15 --ducking --fade-in 2 --fade-out 3 --output mix.wav
"""

import argparse
import json
import os
import subprocess
import shutil
import sys
import time
from pathlib import Path
from typing import List, Optional, Tuple


# ═══════════════════════════════════════════════════════════════════
# Defaults
# ═══════════════════════════════════════════════════════════════════

VOICE_VOLUME_DEFAULT = 1.0
MUSIC_VOLUME_DEFAULT = 0.15
SFX_VOLUME_DEFAULT = 0.85
MUSIC_DUCK_RATIO = 6          # sidechain compression ratio
DUCK_THRESHOLD = 0.02         # sidechain threshold
DUCK_ATTACK_MS = 200          # ms
DUCK_RELEASE_MS = 1000        # ms
FADE_IN_DEFAULT = 0.0         # seconds (0 = disabled)
FADE_OUT_DEFAULT = 0.0        # seconds (0 = disabled)
NORMALIZE_TARGET_LUFS = -16.0 # EBU R128 target
NORMALIZE_TRUE_PEAK = -1.5    # dBTP
SAMPLE_RATE = 44100
OUTPUT_CHANNELS = 2
FFMPEG_TIMEOUT = 180          # seconds


# ═══════════════════════════════════════════════════════════════════
# Logging
# ═══════════════════════════════════════════════════════════════════

def log(message: str, level: str = "INFO") -> None:
    """Print formatted progress message."""
    timestamp = time.strftime("%H:%M:%S")
    icons = {
        "INFO": "ℹ️ ",
        "SUCCESS": "✅",
        "ERROR": "❌",
        "WARN": "⚠️ ",
        "PROGRESS": "🎛️ ",
        "DEBUG": "🔍",
    }
    icon = icons.get(level, "  ")
    print(f"[{timestamp}] {icon} {message}", flush=True)


# ═══════════════════════════════════════════════════════════════════
# FFmpeg / FFprobe Helpers
# ═══════════════════════════════════════════════════════════════════

def check_ffmpeg() -> str:
    """Verify ffmpeg is available. Returns path or exits."""
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        log("FFmpeg not found in PATH!", "ERROR")
        log("Install FFmpeg: https://ffmpeg.org/download.html", "INFO")
        log("Or via chocolatey: choco install ffmpeg", "INFO")
        sys.exit(1)

    try:
        result = subprocess.run(
            ["ffmpeg", "-version"],
            capture_output=True, text=True, timeout=10
        )
        version_line = result.stdout.split("\n")[0]
        log(f"FFmpeg: {version_line}", "INFO")
    except Exception:
        log("FFmpeg found but version check failed", "WARN")

    return ffmpeg_path


def get_audio_duration(file_path: str) -> Optional[float]:
    """Get duration in seconds via ffprobe."""
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "quiet", "-print_format", "json",
             "-show_format", str(file_path)],
            capture_output=True, text=True, timeout=30
        )
        info = json.loads(result.stdout)
        return float(info["format"]["duration"])
    except Exception as e:
        log(f"Could not get duration for {file_path}: {e}", "WARN")
        return None


def get_loudness(file_path: str) -> Optional[dict]:
    """Measure loudness using loudnorm filter (EBU R128)."""
    try:
        result = subprocess.run(
            ["ffmpeg", "-i", str(file_path),
             "-af", "loudnorm=print_format=json",
             "-f", "null", "-"],
            capture_output=True, text=True, timeout=60
        )
        stderr = result.stderr
        json_start = stderr.rfind("{")
        json_end = stderr.rfind("}") + 1
        if json_start >= 0 and json_end > json_start:
            return json.loads(stderr[json_start:json_end])
    except Exception:
        pass
    return None


# ═══════════════════════════════════════════════════════════════════
# SFX Parsing
# ═══════════════════════════════════════════════════════════════════

def parse_sfx_list(sfx_string: Optional[str]) -> List[Tuple[str, float]]:
    """
    Parse SFX string: "file1.wav@ts1,file2.wav@ts2" or single file path.
    Returns list of (file_path, timestamp_seconds).
    """
    if not sfx_string:
        return []

    sfx_items = []
    for item in sfx_string.split(","):
        item = item.strip()
        if not item:
            continue

        if "@" in item:
            parts = item.rsplit("@", 1)
            file_path = parts[0].strip()
            try:
                timestamp = float(parts[1].strip())
            except ValueError:
                log(f"Invalid timestamp in SFX spec: '{item}'", "ERROR")
                sys.exit(1)
        else:
            file_path = item
            timestamp = 0.0

        if not Path(file_path).exists():
            log(f"SFX file not found: {file_path}", "ERROR")
            sys.exit(1)

        sfx_items.append((file_path, timestamp))

    return sfx_items


# ═══════════════════════════════════════════════════════════════════
# Filter Graph Builder
# ═══════════════════════════════════════════════════════════════════

def build_filter_complex(
    voice_path: str,
    music_path: Optional[str],
    sfx_list: List[Tuple[str, float]],
    voice_duration: float,
    voice_vol: float,
    music_vol: float,
    sfx_vol: float,
    ducking: bool,
    fade_in: float,
    fade_out: float,
    normalize: bool
) -> Tuple[List[str], str]:
    """
    Build the FFmpeg filter_complex graph.

    Returns:
        (input_files_list, filter_complex_string)
    """
    filters = []
    inputs = []
    input_idx = 0

    # ─── Input 0: Voice ───────────────────────────────────────────
    inputs.append(voice_path)
    voice_label = f"[{input_idx}:a]"
    voice_filter = (
        f"{voice_label}"
        f"aformat=sample_fmts=fltp:sample_rates={SAMPLE_RATE}:channel_layouts=stereo,"
        f"volume={voice_vol}"
    )
    voice_filter += "[voice]"
    filters.append(voice_filter)
    input_idx += 1

    mix_labels = ["[voice]"]
    mix_count = 1

    # ─── Input 1: Background Music (optional) ────────────────────
    if music_path:
        inputs.append(music_path)
        music_label = f"[{input_idx}:a]"
        input_idx += 1

        music_dur = get_audio_duration(music_path)

        # Build music processing chain
        music_chain = (
            f"{music_label}"
            f"aformat=sample_fmts=fltp:sample_rates={SAMPLE_RATE}:channel_layouts=stereo"
        )

        # Loop music if it's shorter than voice
        if music_dur and voice_duration and music_dur < voice_duration:
            loop_count = int(voice_duration / music_dur) + 1
            music_chain += f",aloop=loop={loop_count}:size=2e+09"

        # Trim music to match voice duration
        if voice_duration:
            music_chain += f",atrim=0:{voice_duration},asetpts=PTS-STARTPTS"

        # Apply music volume
        music_chain += f",volume={music_vol}"

        # Music fade-in (always 2s) and fade-out (always 2s)
        music_fade_out_start = max(0, voice_duration - 2.0) if voice_duration else 28.0
        music_chain += f",afade=t=in:st=0:d=2.0"
        music_chain += f",afade=t=out:st={music_fade_out_start}:d=2.0"
        music_chain += "[music_raw]"
        filters.append(music_chain)

        if ducking:
            # Sidechain compress: duck music when voice is present
            filters.append(
                f"[music_raw][voice]sidechaincompress="
                f"threshold={DUCK_THRESHOLD}:"
                f"ratio={MUSIC_DUCK_RATIO}:"
                f"attack={DUCK_ATTACK_MS}:"
                f"release={DUCK_RELEASE_MS}:"
                f"level_in=1:level_sc=1"
                f"[music]"
            )
            mix_labels.append("[music]")
        else:
            mix_labels.append("[music_raw]")

        mix_count += 1

    # ─── SFX Inputs ──────────────────────────────────────────────
    for i, (sfx_path, timestamp) in enumerate(sfx_list):
        inputs.append(sfx_path)
        sfx_label = f"[{input_idx}:a]"
        input_idx += 1

        delay_ms = int(timestamp * 1000)
        sfx_chain = (
            f"{sfx_label}"
            f"aformat=sample_fmts=fltp:sample_rates={SAMPLE_RATE}:channel_layouts=stereo,"
            f"volume={sfx_vol}"
        )

        if delay_ms > 0:
            sfx_chain += f",adelay={delay_ms}|{delay_ms}"

        # Pad and trim to voice duration
        if voice_duration:
            sfx_chain += f",apad=whole_dur={voice_duration}"
            sfx_chain += f",atrim=0:{voice_duration}"

        sfx_out_label = f"[sfx{i}]"
        sfx_chain += sfx_out_label
        filters.append(sfx_chain)
        mix_labels.append(sfx_out_label)
        mix_count += 1

    # ─── Final Mix ───────────────────────────────────────────────
    if mix_count == 1:
        # Voice only — copy through
        pre_output_label = "[voice]"
    else:
        all_labels = "".join(mix_labels)
        filters.append(
            f"{all_labels}amix=inputs={mix_count}:duration=first:normalize=0[mixed]"
        )
        pre_output_label = "[mixed]"

    # ─── Post-mix: Fade-in / Fade-out ────────────────────────────
    post_filters = []

    if fade_in > 0:
        post_filters.append(f"afade=t=in:st=0:d={fade_in}")

    if fade_out > 0 and voice_duration:
        fade_out_start = max(0, voice_duration - fade_out)
        post_filters.append(f"afade=t=out:st={fade_out_start}:d={fade_out}")

    # ─── Post-mix: Normalization (EBU R128 single-pass approx) ───
    if normalize:
        post_filters.append(
            f"loudnorm=I={NORMALIZE_TARGET_LUFS}:TP={NORMALIZE_TRUE_PEAK}:LRA=11"
        )

    # Chain post-processing or just output
    if post_filters:
        post_chain = f"{pre_output_label}" + ",".join(post_filters) + "[out]"
        filters.append(post_chain)
    else:
        # Rename label to [out]
        if pre_output_label == "[voice]":
            filters.append("[voice]acopy[out]")
        else:
            filters.append(f"{pre_output_label}acopy[out]")

    return inputs, ";".join(filters)


# ═══════════════════════════════════════════════════════════════════
# Main Mixer
# ═══════════════════════════════════════════════════════════════════

def mix_audio(
    voice_path: str,
    music_path: Optional[str] = None,
    sfx_list: Optional[List[Tuple[str, float]]] = None,
    output_path: str = "./output/mixed.wav",
    voice_vol: float = VOICE_VOLUME_DEFAULT,
    music_vol: float = MUSIC_VOLUME_DEFAULT,
    sfx_vol: float = SFX_VOLUME_DEFAULT,
    ducking: bool = True,
    fade_in: float = FADE_IN_DEFAULT,
    fade_out: float = FADE_OUT_DEFAULT,
    normalize: bool = False
) -> str:
    """
    Mix voice, music, and SFX into a single output file.

    Args:
        voice_path:  Path to voice/narration audio.
        music_path:  Path to background music (optional).
        sfx_list:    List of (sfx_path, timestamp_sec) tuples.
        output_path: Output file path.
        voice_vol:   Voice volume multiplier (0.0–2.0).
        music_vol:   Music volume multiplier (0.0–1.0).
        sfx_vol:     SFX volume multiplier (0.0–1.0).
        ducking:     Enable sidechain ducking of music under voice.
        fade_in:     Fade-in duration in seconds on final mix.
        fade_out:    Fade-out duration in seconds on final mix.
        normalize:   Apply EBU R128 loudness normalization to final mix.

    Returns:
        Path to the output file.
    """
    # Ensure output directory exists
    output_dir = Path(output_path).parent
    if not output_dir.exists():
        output_dir.mkdir(parents=True, exist_ok=True)
        log(f"Created output directory: {output_dir}")

    if sfx_list is None:
        sfx_list = []

    # Validate inputs
    if not Path(voice_path).exists():
        log(f"Voice file not found: {voice_path}", "ERROR")
        sys.exit(1)

    if music_path and not Path(music_path).exists():
        log(f"Music file not found: {music_path}", "ERROR")
        sys.exit(1)

    # Get voice duration (drives all timing)
    voice_duration = get_audio_duration(voice_path)
    if voice_duration:
        log(f"Voice duration: {voice_duration:.2f}s", "INFO")
    else:
        log("Could not determine voice duration — using defaults", "WARN")
        voice_duration = 30.0  # fallback

    # Build filter graph
    log("Building filter graph...", "PROGRESS")
    inputs, filter_complex = build_filter_complex(
        voice_path=voice_path,
        music_path=music_path,
        sfx_list=sfx_list,
        voice_duration=voice_duration,
        voice_vol=voice_vol,
        music_vol=music_vol,
        sfx_vol=sfx_vol,
        ducking=ducking,
        fade_in=fade_in,
        fade_out=fade_out,
        normalize=normalize
    )

    # Build FFmpeg command
    cmd = ["ffmpeg", "-y"]

    for input_file in inputs:
        cmd.extend(["-i", str(input_file)])

    cmd.extend([
        "-filter_complex", filter_complex,
        "-map", "[out]",
        "-ac", str(OUTPUT_CHANNELS),
        "-ar", str(SAMPLE_RATE),
        "-acodec", "pcm_s16le",
        str(output_path)
    ])

    # Log the command
    log(f"Filter: {filter_complex[:200]}{'...' if len(filter_complex) > 200 else ''}", "DEBUG")

    # Execute
    log("Running FFmpeg mix...", "PROGRESS")
    start_time = time.time()

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=FFMPEG_TIMEOUT
        )

        if result.returncode != 0:
            log("FFmpeg mixing failed!", "ERROR")
            # Show last part of stderr for debugging
            stderr_lines = result.stderr.strip().split("\n")
            for line in stderr_lines[-10:]:
                if line.strip():
                    log(f"  {line.strip()}", "ERROR")
            sys.exit(1)

    except subprocess.TimeoutExpired:
        log(f"FFmpeg timed out ({FFMPEG_TIMEOUT}s limit)", "ERROR")
        sys.exit(1)
    except FileNotFoundError:
        log("FFmpeg binary not found — is it installed?", "ERROR")
        sys.exit(1)

    elapsed = time.time() - start_time
    log(f"Mix completed in {elapsed:.1f}s", "SUCCESS")

    # Verify output
    out_path = Path(output_path)
    if out_path.exists():
        file_size = out_path.stat().st_size / (1024 * 1024)
        output_duration = get_audio_duration(str(out_path))

        metadata = {
            "file": str(out_path.resolve()),
            "duration_seconds": round(output_duration, 2) if output_duration else None,
            "file_size_mb": round(file_size, 2),
            "voice": str(Path(voice_path).name),
            "music": str(Path(music_path).name) if music_path else None,
            "sfx_count": len(sfx_list),
            "settings": {
                "voice_vol": voice_vol,
                "music_vol": music_vol,
                "sfx_vol": sfx_vol,
                "ducking": ducking,
                "fade_in": fade_in,
                "fade_out": fade_out,
                "normalize": normalize,
            }
        }

        log(f"Output: {out_path} ({file_size:.2f} MB, {output_duration:.2f}s)", "SUCCESS")

        # Write metadata JSON alongside output
        meta_path = out_path.with_suffix(".json")
        try:
            with open(meta_path, "w", encoding="utf-8") as f:
                json.dump(metadata, f, indent=2)
            log(f"Metadata: {meta_path}", "INFO")
        except Exception:
            pass  # non-critical

        return str(out_path)
    else:
        log("Output file was not created!", "ERROR")
        sys.exit(1)


# ═══════════════════════════════════════════════════════════════════
# CLI Entry Point
# ═══════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Audio Mixer — Combine voice + music + SFX (FFmpeg)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Basic: voice + music
  python mix_audio.py --voice v.wav --music m.wav --output mix.wav

  # Full options
  python mix_audio.py --voice v.wav --music m.wav --sfx s.wav \\
      --voice-vol 1.0 --music-vol 0.15 --ducking \\
      --fade-in 2 --fade-out 3 --normalize --output mix.wav

  # SFX at specific timestamps
  python mix_audio.py --voice v.wav --music m.wav \\
      --sfx "whoosh.wav@2.5,impact.wav@10.0,ding.wav@25.3" \\
      --output final.wav

  # Voice only with normalization
  python mix_audio.py --voice raw.wav --normalize --output clean.wav

SFX Format:
  --sfx "file.wav@timestamp,file2.wav@timestamp2"
  Single file (plays at t=0): --sfx effect.wav
        """
    )

    # Required
    parser.add_argument("--voice", type=str, required=True,
                        help="Path to voice/narration audio file")

    # Optional inputs
    parser.add_argument("--music", type=str, default=None,
                        help="Path to background music file")
    parser.add_argument("--sfx", type=str, default=None,
                        help='SFX with timestamps: "file.wav@2.5,file2.wav@10"')

    # Output
    parser.add_argument("--output", "-o", type=str, default="./output/mixed_audio.wav",
                        help="Output file path (default: ./output/mixed_audio.wav)")

    # Volume controls
    parser.add_argument("--voice-vol", type=float, default=VOICE_VOLUME_DEFAULT,
                        help=f"Voice volume 0.0-2.0 (default: {VOICE_VOLUME_DEFAULT})")
    parser.add_argument("--music-vol", type=float, default=MUSIC_VOLUME_DEFAULT,
                        help=f"Music volume 0.0-1.0 (default: {MUSIC_VOLUME_DEFAULT})")
    parser.add_argument("--sfx-vol", type=float, default=SFX_VOLUME_DEFAULT,
                        help=f"SFX volume 0.0-1.0 (default: {SFX_VOLUME_DEFAULT})")

    # Processing options
    parser.add_argument("--ducking", action="store_true", default=False,
                        help="Enable sidechain ducking (music lowers when voice plays)")
    parser.add_argument("--no-ducking", action="store_true", default=False,
                        help="Explicitly disable ducking")
    parser.add_argument("--fade-in", type=float, default=FADE_IN_DEFAULT,
                        help=f"Fade-in duration in seconds (default: {FADE_IN_DEFAULT})")
    parser.add_argument("--fade-out", type=float, default=FADE_OUT_DEFAULT,
                        help=f"Fade-out duration in seconds (default: {FADE_OUT_DEFAULT})")
    parser.add_argument("--normalize", action="store_true", default=False,
                        help="Apply EBU R128 loudness normalization to final mix")

    args = parser.parse_args()

    # Resolve ducking flag
    ducking_enabled = args.ducking and not args.no_ducking

    # Clamp volume values
    voice_vol = max(0.0, min(2.0, args.voice_vol))
    music_vol = max(0.0, min(1.0, args.music_vol))
    sfx_vol = max(0.0, min(1.0, args.sfx_vol))

    # Check FFmpeg
    check_ffmpeg()

    # Parse SFX
    sfx_list = parse_sfx_list(args.sfx)

    # Print header
    print("")
    print("╔══════════════════════════════════════════════════════════════╗")
    print("║            ReelNex Audio Mixer v2.0 (FFmpeg)                ║")
    print("╚══════════════════════════════════════════════════════════════╝")
    print("")

    log(f"Voice:     {args.voice} (vol: {voice_vol})", "INFO")
    log(f"Music:     {args.music or '(none)'} (vol: {music_vol})", "INFO")
    log(f"SFX:       {len(sfx_list)} effect(s) (vol: {sfx_vol})", "INFO")
    log(f"Ducking:   {'ON' if ducking_enabled else 'OFF'}", "INFO")
    log(f"Fade-in:   {args.fade_in}s", "INFO")
    log(f"Fade-out:  {args.fade_out}s", "INFO")
    log(f"Normalize: {'ON' if args.normalize else 'OFF'}", "INFO")
    log(f"Output:    {args.output}", "INFO")
    print("")

    # Mix
    try:
        result = mix_audio(
            voice_path=args.voice,
            music_path=args.music,
            sfx_list=sfx_list,
            output_path=args.output,
            voice_vol=voice_vol,
            music_vol=music_vol,
            sfx_vol=sfx_vol,
            ducking=ducking_enabled,
            fade_in=args.fade_in,
            fade_out=args.fade_out,
            normalize=args.normalize
        )
        print(f"\n✅ Done! Output: {result}")

    except KeyboardInterrupt:
        log("\nMixing cancelled by user", "WARN")
        sys.exit(130)
    except Exception as e:
        log(f"Mixing failed: {e}", "ERROR")
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()

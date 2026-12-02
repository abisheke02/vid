#!/usr/bin/env python3
"""
ReelNex — Audio Utility Functions (FFmpeg/FFprobe-based)

Production-quality helper functions for audio processing.
All operations use subprocess calls to ffmpeg/ffprobe — no Python audio libs required.

Functions:
    get_duration(file_path)     — Get audio duration in seconds
    get_loudness(file_path)     — Get integrated loudness (LUFS) and peak levels
    normalize_audio(...)        — Normalize audio to target loudness (EBU R128)
    trim_audio(...)             — Trim audio to start/end timestamps
    fade_audio(...)             — Apply fade-in and/or fade-out
    convert_format(...)         — Convert between audio formats
    get_sample_rate(file_path)  — Get sample rate in Hz
    get_channels(file_path)     — Get number of audio channels
    detect_silence(...)         — Detect silence regions in audio
    resample_audio(...)         — Resample audio to target sample rate
"""

import json
import os
import subprocess
import shutil
from pathlib import Path
from typing import Optional, Tuple, List, Dict, Any


# ═══════════════════════════════════════════════════════════════════
# Configuration
# ═══════════════════════════════════════════════════════════════════

DEFAULT_SAMPLE_RATE = 44100
DEFAULT_CHANNELS = 2
DEFAULT_LOUDNESS_TARGET = -16.0  # LUFS (YouTube/podcast standard)
DEFAULT_TRUE_PEAK = -1.5         # dBTP

FFMPEG_TIMEOUT = 120  # seconds
FFPROBE_TIMEOUT = 30  # seconds


# ═══════════════════════════════════════════════════════════════════
# Internal Helpers
# ═══════════════════════════════════════════════════════════════════

def _check_file_exists(file_path: str) -> Path:
    """Validate file exists and return Path object."""
    p = Path(file_path)
    if not p.exists():
        raise FileNotFoundError(f"Audio file not found: {file_path}")
    return p


def _ensure_output_dir(output_path: str) -> None:
    """Create output directory if it doesn't exist."""
    output_dir = Path(output_path).parent
    if not output_dir.exists():
        output_dir.mkdir(parents=True, exist_ok=True)


def _find_ffmpeg() -> str:
    """Find ffmpeg binary path."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise EnvironmentError(
            "FFmpeg not found in PATH. Install from https://ffmpeg.org/download.html"
        )
    return ffmpeg


def _find_ffprobe() -> str:
    """Find ffprobe binary path."""
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        raise EnvironmentError(
            "FFprobe not found in PATH. Install FFmpeg (includes ffprobe)."
        )
    return ffprobe


def _run_ffprobe(args: list, file_path: str, timeout: int = FFPROBE_TIMEOUT) -> dict:
    """Run ffprobe with JSON output and return parsed result."""
    _find_ffprobe()
    cmd = [
        "ffprobe", "-v", "quiet",
        "-print_format", "json",
        *args,
        str(file_path)
    ]
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout
        )
        if result.returncode != 0:
            raise RuntimeError(
                f"FFprobe failed (exit {result.returncode}): {result.stderr[:500]}"
            )
        return json.loads(result.stdout)
    except subprocess.TimeoutExpired:
        raise TimeoutError(f"FFprobe timed out after {timeout}s on: {file_path}")
    except json.JSONDecodeError as e:
        raise RuntimeError(f"FFprobe returned invalid JSON: {e}")


def _run_ffmpeg(args: list, timeout: int = FFMPEG_TIMEOUT) -> subprocess.CompletedProcess:
    """Run ffmpeg command and return result."""
    _find_ffmpeg()
    cmd = ["ffmpeg", "-y", *args]
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout
        )
        if result.returncode != 0:
            raise RuntimeError(
                f"FFmpeg failed (exit {result.returncode}): {result.stderr[-800:]}"
            )
        return result
    except subprocess.TimeoutExpired:
        raise TimeoutError(f"FFmpeg timed out after {timeout}s")


# ═══════════════════════════════════════════════════════════════════
# Public API — Probe Functions
# ═══════════════════════════════════════════════════════════════════

def get_duration(file_path: str) -> float:
    """
    Get the duration of an audio file in seconds.

    Args:
        file_path: Path to the audio file.

    Returns:
        Duration in seconds (float).

    Raises:
        FileNotFoundError: If file doesn't exist.
        RuntimeError: If ffprobe fails to read the file.
    """
    _check_file_exists(file_path)
    info = _run_ffprobe(["-show_format"], file_path)

    try:
        return float(info["format"]["duration"])
    except (KeyError, TypeError, ValueError):
        # Fallback: try stream-level duration
        info = _run_ffprobe(["-show_streams", "-select_streams", "a:0"], file_path)
        try:
            return float(info["streams"][0]["duration"])
        except (KeyError, IndexError, TypeError, ValueError):
            raise RuntimeError(f"Could not determine duration for: {file_path}")


def get_loudness(file_path: str) -> Dict[str, float]:
    """
    Measure integrated loudness using EBU R128 (loudnorm filter).

    Args:
        file_path: Path to the audio file.

    Returns:
        Dictionary with keys:
            - input_i: Integrated loudness (LUFS)
            - input_tp: True peak (dBTP)
            - input_lra: Loudness range (LU)
            - input_thresh: Loudness threshold (LUFS)

    Raises:
        FileNotFoundError: If file doesn't exist.
        RuntimeError: If measurement fails.
    """
    _check_file_exists(file_path)
    _find_ffmpeg()

    # Use loudnorm in measure-only mode (2-pass)
    cmd = [
        "ffmpeg", "-i", str(file_path),
        "-af", "loudnorm=print_format=json",
        "-f", "null", "-"
    ]

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=FFMPEG_TIMEOUT
        )
    except subprocess.TimeoutExpired:
        raise TimeoutError(f"Loudness measurement timed out on: {file_path}")

    # Parse loudnorm JSON from stderr (ffmpeg outputs filter data to stderr)
    stderr = result.stderr
    json_start = stderr.rfind("{")
    json_end = stderr.rfind("}") + 1

    if json_start == -1 or json_end <= json_start:
        raise RuntimeError(f"Could not parse loudness data from FFmpeg output")

    try:
        loudness_data = json.loads(stderr[json_start:json_end])
    except json.JSONDecodeError:
        raise RuntimeError("Failed to parse loudness JSON from FFmpeg")

    return {
        "input_i": float(loudness_data.get("input_i", -70.0)),
        "input_tp": float(loudness_data.get("input_tp", -70.0)),
        "input_lra": float(loudness_data.get("input_lra", 0.0)),
        "input_thresh": float(loudness_data.get("input_thresh", -70.0)),
    }


def get_sample_rate(file_path: str) -> int:
    """
    Get the sample rate of an audio file.

    Args:
        file_path: Path to the audio file.

    Returns:
        Sample rate in Hz (e.g., 44100, 48000).
    """
    _check_file_exists(file_path)
    info = _run_ffprobe(["-show_streams", "-select_streams", "a:0"], file_path)
    try:
        return int(info["streams"][0]["sample_rate"])
    except (KeyError, IndexError, TypeError, ValueError):
        raise RuntimeError(f"Could not determine sample rate for: {file_path}")


def get_channels(file_path: str) -> int:
    """
    Get the number of audio channels.

    Args:
        file_path: Path to the audio file.

    Returns:
        Number of channels (1=mono, 2=stereo, etc.)
    """
    _check_file_exists(file_path)
    info = _run_ffprobe(["-show_streams", "-select_streams", "a:0"], file_path)
    try:
        return int(info["streams"][0]["channels"])
    except (KeyError, IndexError, TypeError, ValueError):
        raise RuntimeError(f"Could not determine channel count for: {file_path}")


def get_audio_info(file_path: str) -> Dict[str, Any]:
    """
    Get comprehensive audio file information.

    Args:
        file_path: Path to the audio file.

    Returns:
        Dictionary with duration, sample_rate, channels, codec, bitrate, format.
    """
    _check_file_exists(file_path)
    info = _run_ffprobe(["-show_format", "-show_streams", "-select_streams", "a:0"], file_path)

    fmt = info.get("format", {})
    streams = info.get("streams", [{}])
    stream = streams[0] if streams else {}

    return {
        "duration": float(fmt.get("duration", 0)),
        "sample_rate": int(stream.get("sample_rate", 0)),
        "channels": int(stream.get("channels", 0)),
        "codec": stream.get("codec_name", "unknown"),
        "bitrate": int(fmt.get("bit_rate", 0)),
        "format": fmt.get("format_name", "unknown"),
        "file_size_bytes": int(fmt.get("size", 0)),
    }


# ═══════════════════════════════════════════════════════════════════
# Public API — Processing Functions
# ═══════════════════════════════════════════════════════════════════

def normalize_audio(
    input_path: str,
    output_path: str,
    target_loudness: float = DEFAULT_LOUDNESS_TARGET,
    true_peak: float = DEFAULT_TRUE_PEAK,
    sample_rate: Optional[int] = None
) -> str:
    """
    Normalize audio to target loudness using EBU R128 (2-pass loudnorm).

    Args:
        input_path:       Path to the input audio file.
        output_path:      Path for the normalized output file.
        target_loudness:  Target integrated loudness in LUFS (default: -16.0).
        true_peak:        Maximum true peak in dBTP (default: -1.5).
        sample_rate:      Output sample rate (default: preserve original).

    Returns:
        Path to the output file.
    """
    _check_file_exists(input_path)
    _ensure_output_dir(output_path)

    # Pass 1: Measure loudness
    loudness = get_loudness(input_path)

    # Pass 2: Apply correction with measured values
    loudnorm_filter = (
        f"loudnorm=I={target_loudness}:TP={true_peak}:LRA=11:"
        f"measured_I={loudness['input_i']}:"
        f"measured_TP={loudness['input_tp']}:"
        f"measured_LRA={loudness['input_lra']}:"
        f"measured_thresh={loudness['input_thresh']}:"
        f"linear=true:print_format=summary"
    )

    args = ["-i", str(input_path), "-af", loudnorm_filter]

    if sample_rate:
        args.extend(["-ar", str(sample_rate)])

    args.extend(["-acodec", "pcm_s16le", str(output_path)])

    _run_ffmpeg(args)
    return output_path


def trim_audio(
    input_path: str,
    output_path: str,
    start: float = 0.0,
    end: Optional[float] = None,
    duration: Optional[float] = None
) -> str:
    """
    Trim audio to specified time range.

    Args:
        input_path:   Path to the input audio file.
        output_path:  Path for the trimmed output file.
        start:        Start time in seconds (default: 0.0).
        end:          End time in seconds (mutually exclusive with duration).
        duration:     Duration in seconds (mutually exclusive with end).

    Returns:
        Path to the output file.
    """
    _check_file_exists(input_path)
    _ensure_output_dir(output_path)

    if end is not None and duration is not None:
        raise ValueError("Cannot specify both 'end' and 'duration'")

    args = ["-i", str(input_path), "-ss", str(start)]

    if end is not None:
        args.extend(["-to", str(end)])
    elif duration is not None:
        args.extend(["-t", str(duration)])

    args.extend(["-acodec", "pcm_s16le", "-ar", str(DEFAULT_SAMPLE_RATE), str(output_path)])

    _run_ffmpeg(args)
    return output_path


def fade_audio(
    input_path: str,
    output_path: str,
    fade_in: float = 0.0,
    fade_out: float = 0.0
) -> str:
    """
    Apply fade-in and/or fade-out to audio.

    Args:
        input_path:   Path to the input audio file.
        output_path:  Path for the output file.
        fade_in:      Fade-in duration in seconds (0 = no fade-in).
        fade_out:     Fade-out duration in seconds (0 = no fade-out).

    Returns:
        Path to the output file.
    """
    _check_file_exists(input_path)
    _ensure_output_dir(output_path)

    if fade_in <= 0 and fade_out <= 0:
        raise ValueError("At least one of fade_in or fade_out must be > 0")

    filters = []

    if fade_in > 0:
        filters.append(f"afade=t=in:st=0:d={fade_in}")

    if fade_out > 0:
        # Need total duration to calculate fade-out start
        total_duration = get_duration(input_path)
        fade_out_start = max(0, total_duration - fade_out)
        filters.append(f"afade=t=out:st={fade_out_start}:d={fade_out}")

    filter_chain = ",".join(filters)
    args = ["-i", str(input_path), "-af", filter_chain, "-acodec", "pcm_s16le", str(output_path)]

    _run_ffmpeg(args)
    return output_path


def convert_format(
    input_path: str,
    output_path: str,
    sample_rate: Optional[int] = None,
    channels: Optional[int] = None,
    codec: Optional[str] = None,
    bitrate: Optional[str] = None
) -> str:
    """
    Convert audio to a different format/codec/sample rate.

    Args:
        input_path:   Path to the input audio file.
        output_path:  Path for the output file (format inferred from extension).
        sample_rate:  Target sample rate (e.g., 44100, 48000).
        channels:     Number of channels (1=mono, 2=stereo).
        codec:        Audio codec (e.g., 'pcm_s16le', 'aac', 'libmp3lame').
        bitrate:      Audio bitrate (e.g., '192k', '320k').

    Returns:
        Path to the output file.
    """
    _check_file_exists(input_path)
    _ensure_output_dir(output_path)

    args = ["-i", str(input_path)]

    if sample_rate:
        args.extend(["-ar", str(sample_rate)])
    if channels:
        args.extend(["-ac", str(channels)])
    if codec:
        args.extend(["-acodec", codec])
    if bitrate:
        args.extend(["-b:a", bitrate])

    args.append(str(output_path))

    _run_ffmpeg(args)
    return output_path


def resample_audio(
    input_path: str,
    output_path: str,
    target_rate: int = DEFAULT_SAMPLE_RATE
) -> str:
    """
    Resample audio to a target sample rate.

    Args:
        input_path:   Path to the input audio file.
        output_path:  Path for the output file.
        target_rate:  Target sample rate in Hz (default: 44100).

    Returns:
        Path to the output file.
    """
    return convert_format(input_path, output_path, sample_rate=target_rate)


def detect_silence(
    file_path: str,
    threshold_db: float = -40.0,
    min_duration: float = 0.5
) -> List[Dict[str, float]]:
    """
    Detect silence regions in an audio file.

    Args:
        file_path:      Path to the audio file.
        threshold_db:   Silence threshold in dB (default: -40).
        min_duration:   Minimum silence duration in seconds (default: 0.5).

    Returns:
        List of dicts with 'start', 'end', 'duration' for each silence region.
    """
    _check_file_exists(file_path)
    _find_ffmpeg()

    cmd = [
        "ffmpeg", "-i", str(file_path),
        "-af", f"silencedetect=noise={threshold_db}dB:d={min_duration}",
        "-f", "null", "-"
    ]

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=FFMPEG_TIMEOUT
        )
    except subprocess.TimeoutExpired:
        raise TimeoutError(f"Silence detection timed out on: {file_path}")

    # Parse silence regions from stderr
    regions = []
    current_start = None

    for line in result.stderr.split("\n"):
        if "silence_start:" in line:
            try:
                current_start = float(line.split("silence_start:")[1].strip().split()[0])
            except (ValueError, IndexError):
                continue
        elif "silence_end:" in line and current_start is not None:
            try:
                parts = line.split("silence_end:")[1].strip().split()
                end = float(parts[0])
                # Duration might be on same line or we calculate it
                duration = end - current_start
                regions.append({
                    "start": round(current_start, 3),
                    "end": round(end, 3),
                    "duration": round(duration, 3)
                })
                current_start = None
            except (ValueError, IndexError):
                continue

    return regions


def apply_volume(
    input_path: str,
    output_path: str,
    volume: float = 1.0
) -> str:
    """
    Apply volume adjustment to audio.

    Args:
        input_path:   Path to the input audio file.
        output_path:  Path for the output file.
        volume:       Volume multiplier (1.0 = unchanged, 0.5 = half, 2.0 = double).

    Returns:
        Path to the output file.
    """
    _check_file_exists(input_path)
    _ensure_output_dir(output_path)

    args = [
        "-i", str(input_path),
        "-af", f"volume={volume}",
        "-acodec", "pcm_s16le",
        str(output_path)
    ]

    _run_ffmpeg(args)
    return output_path


def concatenate_audio(
    input_paths: List[str],
    output_path: str,
    crossfade: float = 0.0
) -> str:
    """
    Concatenate multiple audio files in sequence.

    Args:
        input_paths:  List of input file paths (in order).
        output_path:  Path for the concatenated output.
        crossfade:    Crossfade duration between clips in seconds (0 = no crossfade).

    Returns:
        Path to the output file.
    """
    if not input_paths:
        raise ValueError("At least one input file is required")

    for p in input_paths:
        _check_file_exists(p)

    _ensure_output_dir(output_path)

    if crossfade <= 0:
        # Simple concat using concat filter
        inputs = []
        filter_parts = []

        for i, path in enumerate(input_paths):
            inputs.extend(["-i", str(path)])
            filter_parts.append(f"[{i}:a]aformat=sample_fmts=fltp:sample_rates={DEFAULT_SAMPLE_RATE}:channel_layouts=stereo[a{i}]")

        concat_inputs = "".join(f"[a{i}]" for i in range(len(input_paths)))
        filter_parts.append(f"{concat_inputs}concat=n={len(input_paths)}:v=0:a=1[out]")

        filter_complex = ";".join(filter_parts)
        args = [*inputs, "-filter_complex", filter_complex, "-map", "[out]", str(output_path)]
    else:
        # Crossfade between each pair
        if len(input_paths) == 1:
            args = ["-i", str(input_paths[0]), "-acodec", "pcm_s16le", str(output_path)]
        else:
            inputs = []
            for path in input_paths:
                inputs.extend(["-i", str(path)])

            # Build crossfade chain
            filter_parts = []
            for i in range(len(input_paths)):
                filter_parts.append(
                    f"[{i}:a]aformat=sample_fmts=fltp:sample_rates={DEFAULT_SAMPLE_RATE}:channel_layouts=stereo[a{i}]"
                )

            # Chain crossfades: [a0][a1]acrossfade=d=X[cf0]; [cf0][a2]acrossfade=d=X[cf1]; ...
            prev_label = "[a0]"
            for i in range(1, len(input_paths)):
                out_label = f"[cf{i-1}]" if i < len(input_paths) - 1 else "[out]"
                filter_parts.append(
                    f"{prev_label}[a{i}]acrossfade=d={crossfade}:c1=tri:c2=tri{out_label}"
                )
                prev_label = f"[cf{i-1}]"

            filter_complex = ";".join(filter_parts)
            args = [*inputs, "-filter_complex", filter_complex, "-map", "[out]", str(output_path)]

    _run_ffmpeg(args)
    return output_path


# ═══════════════════════════════════════════════════════════════════
# CLI for standalone testing
# ═══════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="ReelNex Audio Utilities — FFmpeg-based audio helpers",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Get audio duration
  python audio_utils.py info --file audio.wav

  # Normalize audio to -16 LUFS
  python audio_utils.py normalize --input raw.wav --output normalized.wav

  # Trim audio
  python audio_utils.py trim --input audio.wav --output trimmed.wav --start 5.0 --end 30.0

  # Apply fade
  python audio_utils.py fade --input audio.wav --output faded.wav --fade-in 2 --fade-out 3

  # Detect silence
  python audio_utils.py silence --file audio.wav --threshold -35
        """
    )

    subparsers = parser.add_subparsers(dest="command")

    # Info command
    info_parser = subparsers.add_parser("info", help="Get audio file information")
    info_parser.add_argument("--file", required=True, help="Audio file path")

    # Loudness command
    loud_parser = subparsers.add_parser("loudness", help="Measure loudness (EBU R128)")
    loud_parser.add_argument("--file", required=True, help="Audio file path")

    # Normalize command
    norm_parser = subparsers.add_parser("normalize", help="Normalize audio loudness")
    norm_parser.add_argument("--input", required=True, help="Input file")
    norm_parser.add_argument("--output", required=True, help="Output file")
    norm_parser.add_argument("--target", type=float, default=DEFAULT_LOUDNESS_TARGET,
                             help=f"Target LUFS (default: {DEFAULT_LOUDNESS_TARGET})")
    norm_parser.add_argument("--peak", type=float, default=DEFAULT_TRUE_PEAK,
                             help=f"True peak dBTP (default: {DEFAULT_TRUE_PEAK})")

    # Trim command
    trim_parser = subparsers.add_parser("trim", help="Trim audio")
    trim_parser.add_argument("--input", required=True, help="Input file")
    trim_parser.add_argument("--output", required=True, help="Output file")
    trim_parser.add_argument("--start", type=float, default=0.0, help="Start time (s)")
    trim_parser.add_argument("--end", type=float, default=None, help="End time (s)")
    trim_parser.add_argument("--duration", type=float, default=None, help="Duration (s)")

    # Fade command
    fade_parser = subparsers.add_parser("fade", help="Apply fade in/out")
    fade_parser.add_argument("--input", required=True, help="Input file")
    fade_parser.add_argument("--output", required=True, help="Output file")
    fade_parser.add_argument("--fade-in", type=float, default=0.0, help="Fade-in seconds")
    fade_parser.add_argument("--fade-out", type=float, default=0.0, help="Fade-out seconds")

    # Silence detection
    sil_parser = subparsers.add_parser("silence", help="Detect silence regions")
    sil_parser.add_argument("--file", required=True, help="Audio file path")
    sil_parser.add_argument("--threshold", type=float, default=-40.0, help="Threshold dB")
    sil_parser.add_argument("--min-duration", type=float, default=0.5, help="Min silence (s)")

    args = parser.parse_args()

    if not args.command:
        parser.print_help()
        exit(1)

    try:
        if args.command == "info":
            info = get_audio_info(args.file)
            print(json.dumps(info, indent=2))

        elif args.command == "loudness":
            loudness = get_loudness(args.file)
            print(json.dumps(loudness, indent=2))

        elif args.command == "normalize":
            result = normalize_audio(args.input, args.output, args.target, args.peak)
            print(f"✅ Normalized: {result}")

        elif args.command == "trim":
            result = trim_audio(args.input, args.output, args.start, args.end, args.duration)
            print(f"✅ Trimmed: {result}")

        elif args.command == "fade":
            result = fade_audio(args.input, args.output, args.fade_in, args.fade_out)
            print(f"✅ Faded: {result}")

        elif args.command == "silence":
            regions = detect_silence(args.file, args.threshold, args.min_duration)
            print(json.dumps(regions, indent=2))
            print(f"\nFound {len(regions)} silence region(s)")

    except Exception as e:
        print(f"❌ Error: {e}")
        exit(1)

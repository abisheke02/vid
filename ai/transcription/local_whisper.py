"""
ReelNex — Local Whisper Transcription (Faster-Whisper)
======================================================
FREE offline transcription with word-level timestamps.
Replaces OpenAI/ElevenLabs API with local Faster-Whisper model.

Supported languages: Tamil, English, Hindi, Telugu, Kannada, auto-detect
Output formats: JSON (with timestamps), SRT, VTT, plain text

Model options:
  - tiny:     ~75 MB, fastest, lower accuracy
  - base:     ~150 MB, good balance
  - small:    ~500 MB, better accuracy
  - medium:   ~1.5 GB, high accuracy
  - large-v3: ~3 GB, best quality (recommended for production)

Usage:
  python local_whisper.py --input video.mp4
  python local_whisper.py --input audio.wav --lang ta --model large-v3
  python local_whisper.py --input video.mp4 --format srt --output subtitles.srt
  python local_whisper.py --input video.mp4 --format all --model medium
"""

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import List, Optional, Tuple


# ─── Configuration ─────────────────────────────────────────────────────────────

MODELS_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "ai_models", "whisper")

MODEL_SIZES = {
    "tiny": "tiny",
    "base": "base",
    "small": "small",
    "medium": "medium",
    "large-v3": "large-v3",
    "large": "large-v3",  # alias
}

LANGUAGE_MAP = {
    "ta": "Tamil",
    "en": "English",
    "hi": "Hindi",
    "te": "Telugu",
    "kn": "Kannada",
    "ml": "Malayalam",
    "auto": None,
}

SUPPORTED_AUDIO_EXT = {".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".wma"}
SUPPORTED_VIDEO_EXT = {".mp4", ".mkv", ".avi", ".mov", ".webm", ".flv", ".wmv"}


# ─── Audio Extraction ─────────────────────────────────────────────────────────

def find_ffmpeg() -> str:
    """Find FFmpeg binary."""
    local_paths = [
        os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "ffmpeg-static", "ffmpeg.exe"),
        os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "ffmpeg-static", "ffmpeg"),
        os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe"),
    ]
    for p in local_paths:
        if os.path.isfile(p):
            return os.path.abspath(p)

    try:
        subprocess.run(["ffmpeg", "-version"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
        return "ffmpeg"
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass

    print("[ERROR] FFmpeg not found. Install FFmpeg or run: npm install ffmpeg-static")
    sys.exit(1)


def extract_audio(input_path: str, output_path: str) -> str:
    """Extract audio from video file to WAV (16kHz mono)."""
    ffmpeg = find_ffmpeg()
    ext = Path(input_path).suffix.lower()

    if ext in SUPPORTED_AUDIO_EXT:
        # Already audio, just convert to proper format
        pass

    cmd = [
        ffmpeg, "-y", "-i", input_path,
        "-vn",  # No video
        "-ar", "16000",  # 16kHz sample rate (Whisper expects this)
        "-ac", "1",  # Mono
        "-c:a", "pcm_s16le",  # 16-bit PCM
        output_path
    ]

    try:
        subprocess.run(cmd, capture_output=True, check=True, timeout=300)
        return output_path
    except subprocess.CalledProcessError as e:
        print(f"[ERROR] Audio extraction failed: {e.stderr.decode()[-200:]}")
        sys.exit(1)


# ─── Transcription Engine ─────────────────────────────────────────────────────

def load_model(model_size: str, device: str = "auto", compute_type: str = "auto"):
    """Load Faster-Whisper model (auto-downloads on first run)."""
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("[ERROR] faster-whisper not installed.")
        print("  Run: pip install faster-whisper")
        print("  Or:  python -m pip install -r requirements_whisper.txt")
        sys.exit(1)

    model_name = MODEL_SIZES.get(model_size, model_size)
    os.makedirs(MODELS_DIR, exist_ok=True)

    # Auto-detect device
    if device == "auto":
        try:
            import torch
            device = "cuda" if torch.cuda.is_available() else "cpu"
        except ImportError:
            device = "cpu"

    # Auto-detect compute type
    if compute_type == "auto":
        if device == "cuda":
            compute_type = "float16"
        else:
            compute_type = "int8"

    print(f"[MODEL] Loading {model_name} on {device} ({compute_type})...")
    print(f"[MODEL] Cache: {MODELS_DIR}")

    start = time.time()
    model = WhisperModel(
        model_name,
        device=device,
        compute_type=compute_type,
        download_root=MODELS_DIR,
    )
    elapsed = time.time() - start
    print(f"[MODEL] Loaded in {elapsed:.1f}s")

    return model


def transcribe(
    model,
    audio_path: str,
    language: Optional[str] = None,
    word_timestamps: bool = True,
    initial_prompt: Optional[str] = None,
) -> dict:
    """Run transcription with word-level timestamps."""
    print(f"[TRANSCRIBE] Processing: {Path(audio_path).name}")
    print(f"[TRANSCRIBE] Language: {language or 'auto-detect'}")

    start = time.time()

    segments, info = model.transcribe(
        audio_path,
        language=language,
        word_timestamps=word_timestamps,
        beam_size=5,
        best_of=5,
        temperature=[0.0, 0.2, 0.4, 0.6, 0.8, 1.0],
        condition_on_previous_text=True,
        initial_prompt=initial_prompt,
        vad_filter=True,
        vad_parameters=dict(
            min_silence_duration_ms=500,
            speech_pad_ms=200,
        ),
    )

    # Process segments
    all_segments = []
    all_words = []
    full_text_parts = []

    for segment in segments:
        seg_data = {
            "id": segment.id,
            "start": round(segment.start, 3),
            "end": round(segment.end, 3),
            "text": segment.text.strip(),
            "avg_logprob": round(segment.avg_logprob, 4) if segment.avg_logprob else None,
            "no_speech_prob": round(segment.no_speech_prob, 4) if segment.no_speech_prob else None,
        }

        if word_timestamps and segment.words:
            seg_data["words"] = [
                {
                    "word": w.word.strip(),
                    "start": round(w.start, 3),
                    "end": round(w.end, 3),
                    "probability": round(w.probability, 4),
                }
                for w in segment.words
            ]
            all_words.extend(seg_data["words"])

        all_segments.append(seg_data)
        full_text_parts.append(segment.text.strip())

        # Progress indicator
        if segment.id % 10 == 0:
            print(f"  ... segment {segment.id} ({segment.end:.1f}s)")

    elapsed = time.time() - start
    detected_language = info.language if info else language

    result = {
        "language": detected_language,
        "language_probability": round(info.language_probability, 4) if info and info.language_probability else None,
        "duration": round(info.duration, 3) if info else 0,
        "text": " ".join(full_text_parts),
        "segments": all_segments,
        "words": all_words,
        "word_count": len(all_words),
        "segment_count": len(all_segments),
        "processing_time_seconds": round(elapsed, 2),
        "source": Path(audio_path).name,
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }

    print(f"[TRANSCRIBE] Done in {elapsed:.1f}s")
    print(f"[TRANSCRIBE] Detected: {detected_language} (confidence: {result['language_probability']})")
    print(f"[TRANSCRIBE] {result['word_count']} words | {result['segment_count']} segments | {result['duration']:.1f}s audio")

    return result


# ─── Output Formatters ─────────────────────────────────────────────────────────

def format_timestamp_srt(seconds: float) -> str:
    """Format seconds to SRT timestamp: HH:MM:SS,mmm"""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def format_timestamp_vtt(seconds: float) -> str:
    """Format seconds to VTT timestamp: HH:MM:SS.mmm"""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def to_srt(result: dict) -> str:
    """Convert transcription result to SRT format."""
    lines = []
    for i, seg in enumerate(result["segments"], 1):
        start = format_timestamp_srt(seg["start"])
        end = format_timestamp_srt(seg["end"])
        lines.append(f"{i}")
        lines.append(f"{start} --> {end}")
        lines.append(seg["text"])
        lines.append("")
    return "\n".join(lines)


def to_vtt(result: dict) -> str:
    """Convert transcription result to WebVTT format."""
    lines = ["WEBVTT", ""]
    for i, seg in enumerate(result["segments"], 1):
        start = format_timestamp_vtt(seg["start"])
        end = format_timestamp_vtt(seg["end"])
        lines.append(f"{i}")
        lines.append(f"{start} --> {end}")
        lines.append(seg["text"])
        lines.append("")
    return "\n".join(lines)


def to_plain_text(result: dict) -> str:
    """Convert transcription result to plain text."""
    return result["text"]


def to_json(result: dict) -> str:
    """Convert transcription result to formatted JSON."""
    return json.dumps(result, indent=2, ensure_ascii=False)


def save_output(result: dict, output_path: str, format: str):
    """Save transcription in specified format."""
    formatters = {
        "json": to_json,
        "srt": to_srt,
        "vtt": to_vtt,
        "txt": to_plain_text,
    }

    if format not in formatters:
        print(f"[ERROR] Unknown format: {format}")
        return

    content = formatters[format](result)

    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(content)

    print(f"[OUTPUT] {format.upper()} → {output_path}")


# ─── CLI ───────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Local Whisper Transcription (Faster-Whisper)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python local_whisper.py --input video.mp4
  python local_whisper.py --input audio.wav --lang ta --model large-v3
  python local_whisper.py --input video.mp4 --format srt --output subs.srt
  python local_whisper.py --input video.mp4 --format all --model medium
  python local_whisper.py --input podcast.mp3 --lang en --format json vtt

Languages: ta (Tamil), en (English), hi (Hindi), te (Telugu), kn (Kannada), auto
        """
    )

    parser.add_argument("--input", "-i", required=True, help="Input video/audio file")
    parser.add_argument(
        "--model", "-m", default="base",
        choices=["tiny", "base", "small", "medium", "large-v3", "large"],
        help="Model size (default: base)"
    )
    parser.add_argument(
        "--lang", "-l", default="auto",
        choices=list(LANGUAGE_MAP.keys()),
        help="Language code or 'auto' for detection (default: auto)"
    )
    parser.add_argument(
        "--format", "-f", nargs="+", default=["json"],
        choices=["json", "srt", "vtt", "txt", "all"],
        help="Output format(s) (default: json)"
    )
    parser.add_argument("--output", "-o", default=None, help="Output file path (auto-generated if not set)")
    parser.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda"], help="Compute device")
    parser.add_argument("--compute-type", default="auto", choices=["auto", "int8", "float16", "float32"], help="Compute precision")
    parser.add_argument("--no-word-timestamps", action="store_true", help="Disable word-level timestamps")
    parser.add_argument("--prompt", default=None, help="Initial prompt to guide transcription style")
    parser.add_argument("--list-models", action="store_true", help="List available models and exit")

    args = parser.parse_args()

    # List models mode
    if args.list_models:
        print("\nAvailable Whisper Models:")
        print(f"  {'Model':<12} {'Size':<10} {'Speed':<10} {'Quality'}")
        print(f"  {'─'*12} {'─'*10} {'─'*10} {'─'*10}")
        print(f"  {'tiny':<12} {'~75 MB':<10} {'fastest':<10} {'lower'}")
        print(f"  {'base':<12} {'~150 MB':<10} {'fast':<10} {'good'}")
        print(f"  {'small':<12} {'~500 MB':<10} {'medium':<10} {'better'}")
        print(f"  {'medium':<12} {'~1.5 GB':<10} {'slow':<10} {'high'}")
        print(f"  {'large-v3':<12} {'~3 GB':<10} {'slowest':<10} {'best'}")
        print(f"\nModels auto-download on first use to: {MODELS_DIR}")
        sys.exit(0)

    # Validate input
    if not os.path.isfile(args.input):
        print(f"[ERROR] Input file not found: {args.input}")
        sys.exit(1)

    ext = Path(args.input).suffix.lower()
    if ext not in SUPPORTED_AUDIO_EXT and ext not in SUPPORTED_VIDEO_EXT:
        print(f"[WARNING] Unrecognized file extension: {ext}. Will attempt to process anyway.")

    # Determine language
    language = LANGUAGE_MAP.get(args.lang)  # None = auto-detect

    # Extract audio if video
    input_name = Path(args.input).stem
    temp_audio = None

    if ext in SUPPORTED_VIDEO_EXT:
        temp_dir = os.path.join(os.path.dirname(args.input), ".whisper_temp")
        os.makedirs(temp_dir, exist_ok=True)
        temp_audio = os.path.join(temp_dir, f"{input_name}_audio.wav")

        print(f"\n[1/3] Extracting audio from video...")
        extract_audio(args.input, temp_audio)
        audio_path = temp_audio
        size_mb = os.path.getsize(audio_path) / (1024 * 1024)
        print(f"  Audio extracted: {size_mb:.1f} MB")
    else:
        audio_path = args.input
        print(f"\n[1/3] Using audio file directly: {Path(audio_path).name}")

    # Load model
    print(f"\n[2/3] Loading Whisper model...")
    model = load_model(args.model, device=args.device, compute_type=args.compute_type)

    # Transcribe
    print(f"\n[3/3] Transcribing...")
    result = transcribe(
        model=model,
        audio_path=audio_path,
        language=language,
        word_timestamps=not args.no_word_timestamps,
        initial_prompt=args.prompt,
    )

    # Determine output formats
    formats = args.format
    if "all" in formats:
        formats = ["json", "srt", "vtt", "txt"]

    # Save outputs
    output_dir = os.path.dirname(args.output) if args.output else os.path.join(
        os.path.dirname(args.input), "transcripts"
    )
    os.makedirs(output_dir, exist_ok=True)

    print(f"\n{'─'*50}")
    for fmt in formats:
        if args.output and len(formats) == 1:
            out_path = args.output
        else:
            out_path = os.path.join(output_dir, f"{input_name}.{fmt}")
        save_output(result, out_path, fmt)

    # Cleanup temp audio
    if temp_audio and os.path.exists(temp_audio):
        try:
            os.unlink(temp_audio)
            os.rmdir(os.path.dirname(temp_audio))
        except OSError:
            pass

    # Summary
    print(f"\n{'='*50}")
    print(f"  Transcription Complete!")
    print(f"  Language: {result['language']} (confidence: {result['language_probability']})")
    print(f"  Duration: {result['duration']:.1f}s")
    print(f"  Words:    {result['word_count']}")
    print(f"  Model:    {args.model}")
    print(f"  Time:     {result['processing_time_seconds']:.1f}s")
    print(f"{'='*50}")
    print(f"\n  Preview: \"{result['text'][:150]}...\"")

    sys.exit(0)


if __name__ == "__main__":
    main()

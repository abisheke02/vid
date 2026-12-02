"""
ReelNex — Local Whisper Transcription (faster-whisper)
======================================================
Production-quality offline transcription with word-level timestamps.
Uses CTranslate2-optimized Whisper models via faster-whisper.

Features:
  • Word-level timestamps with confidence scores
  • VAD filtering for clean segmentation
  • GPU (CUDA) / CPU with automatic detection
  • Progress output with ETA
  • Streaming segment processing (low memory)
  • Multi-language: Tamil, English, Hindi, Telugu, Kannada, auto-detect

CLI:
  python transcribe_local.py --input audio.wav --output transcript.json --model large-v3
  python transcribe_local.py --input video.mp4 --model medium --lang ta
  python transcribe_local.py --input podcast.mp3 --output out.json --model base --device cpu

Output JSON schema:
  {
    "metadata": { ... },
    "segments": [
      {
        "id": 0,
        "start": 0.0,
        "end": 2.5,
        "text": "Hello world",
        "words": [
          { "word": "Hello", "start": 0.0, "end": 0.8, "confidence": 0.97 },
          { "word": "world", "start": 0.9, "end": 2.5, "confidence": 0.95 }
        ],
        "confidence": 0.96,
        "no_speech_prob": 0.01
      }
    ],
    "text": "Hello world"
  }
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Optional


# ━━━ Configuration ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

SCRIPT_DIR = Path(__file__).parent.resolve()
PROJECT_ROOT = SCRIPT_DIR.parent.parent
MODELS_DIR = PROJECT_ROOT / "ai_models" / "whisper"

VALID_MODELS = ["tiny", "base", "small", "medium", "large-v3"]
MODEL_ALIASES = {"large": "large-v3", "v3": "large-v3"}

LANGUAGE_CODES = {
    "ta": "ta", "tamil": "ta",
    "en": "en", "english": "en",
    "hi": "hi", "hindi": "hi",
    "te": "te", "telugu": "te",
    "kn": "kn", "kannada": "kn",
    "ml": "ml", "malayalam": "ml",
    "auto": None,
}

AUDIO_EXTENSIONS = {".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".wma", ".opus"}
VIDEO_EXTENSIONS = {".mp4", ".mkv", ".avi", ".mov", ".webm", ".flv", ".wmv", ".ts", ".m4v"}


# ━━━ Progress Helpers ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

class ProgressTracker:
    """Track and display transcription progress."""

    def __init__(self, total_duration: float):
        self.total_duration = total_duration
        self.start_time = time.time()
        self.last_print = 0
        self.segments_processed = 0

    def update(self, current_time: float, segment_id: int):
        """Print progress if enough time has elapsed."""
        self.segments_processed = segment_id + 1
        now = time.time()

        # Print at most every 2 seconds
        if now - self.last_print < 2.0 and current_time < self.total_duration * 0.99:
            return

        self.last_print = now
        elapsed = now - self.start_time
        progress = min(current_time / self.total_duration, 1.0) if self.total_duration > 0 else 0

        # ETA calculation
        if progress > 0.01:
            eta = (elapsed / progress) - elapsed
            eta_str = f"{eta:.0f}s remaining"
        else:
            eta_str = "calculating..."

        pct = progress * 100
        bar_width = 30
        filled = int(bar_width * progress)
        bar = "█" * filled + "░" * (bar_width - filled)

        speed = current_time / elapsed if elapsed > 0 else 0

        sys.stdout.write(
            f"\r  [{bar}] {pct:5.1f}% │ "
            f"{current_time:.1f}s/{self.total_duration:.1f}s │ "
            f"{speed:.1f}x │ {eta_str}   "
        )
        sys.stdout.flush()

    def finish(self):
        """Print final progress line."""
        elapsed = time.time() - self.start_time
        speed = self.total_duration / elapsed if elapsed > 0 else 0
        sys.stdout.write(
            f"\r  [{'█' * 30}] 100.0% │ "
            f"{self.total_duration:.1f}s │ "
            f"{speed:.1f}x realtime │ done in {elapsed:.1f}s\n"
        )
        sys.stdout.flush()


def log(tag: str, msg: str):
    """Structured log output."""
    print(f"[{tag}] {msg}", flush=True)


def log_error(msg: str):
    """Error output."""
    print(f"[ERROR] {msg}", file=sys.stderr, flush=True)


# ━━━ FFmpeg Audio Extraction ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def find_ffmpeg() -> str:
    """Locate FFmpeg binary (project-local or system)."""
    candidates = [
        PROJECT_ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg.exe",
        PROJECT_ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg",
        PROJECT_ROOT / "node_modules" / "@remotion" / "compositor-win32-x64-msvc" / "ffmpeg.exe",
    ]

    for p in candidates:
        if p.is_file():
            return str(p)

    # System FFmpeg
    ffmpeg_path = shutil.which("ffmpeg")
    if ffmpeg_path:
        return ffmpeg_path

    log_error("FFmpeg not found. Install FFmpeg or run: npm install ffmpeg-static")
    sys.exit(1)


def get_audio_duration(input_path: str) -> float:
    """Get audio/video duration using ffprobe."""
    ffprobe_candidates = [
        PROJECT_ROOT / "node_modules" / "@remotion" / "compositor-win32-x64-msvc" / "ffprobe.exe",
    ]

    ffprobe = None
    for p in ffprobe_candidates:
        if p.is_file():
            ffprobe = str(p)
            break

    if not ffprobe:
        ffprobe = shutil.which("ffprobe") or "ffprobe"

    try:
        result = subprocess.run(
            [ffprobe, "-v", "quiet", "-print_format", "json", "-show_format", input_path],
            capture_output=True, text=True, timeout=30
        )
        if result.returncode == 0:
            info = json.loads(result.stdout)
            return float(info.get("format", {}).get("duration", 0))
    except (subprocess.TimeoutExpired, json.JSONDecodeError, FileNotFoundError):
        pass

    return 0.0


def extract_audio(input_path: str, output_path: str) -> None:
    """Extract audio to 16kHz mono WAV for Whisper."""
    ffmpeg = find_ffmpeg()

    cmd = [
        ffmpeg, "-y",
        "-i", input_path,
        "-vn",                # No video
        "-ar", "16000",       # 16kHz (Whisper's expected rate)
        "-ac", "1",           # Mono
        "-c:a", "pcm_s16le", # 16-bit PCM WAV
        "-loglevel", "error",
        output_path
    ]

    log("AUDIO", f"Extracting audio → 16kHz mono WAV")

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
        if result.returncode != 0:
            log_error(f"FFmpeg failed: {result.stderr.strip()[-300:]}")
            sys.exit(1)
    except subprocess.TimeoutExpired:
        log_error("Audio extraction timed out (>10 min)")
        sys.exit(1)

    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    log("AUDIO", f"Extracted: {size_mb:.1f} MB")


# ━━━ Model Loading ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def detect_device() -> tuple:
    """Auto-detect best device and compute type."""
    try:
        import torch
        if torch.cuda.is_available():
            gpu_name = torch.cuda.get_device_name(0)
            log("DEVICE", f"CUDA GPU detected: {gpu_name}")
            return "cuda", "float16"
    except ImportError:
        pass

    log("DEVICE", "Using CPU with INT8 quantization")
    return "cpu", "int8"


def load_model(model_size: str, device: str = "auto", compute_type: str = "auto"):
    """Load faster-whisper model with auto-download."""
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        log_error("faster-whisper is not installed.")
        log_error("Run: ai\\transcription\\setup_whisper.bat")
        log_error("  Or: pip install faster-whisper")
        sys.exit(1)

    # Resolve model name
    model_name = MODEL_ALIASES.get(model_size, model_size)

    # Resolve device
    if device == "auto":
        device, auto_compute = detect_device()
    else:
        auto_compute = "float16" if device == "cuda" else "int8"

    if compute_type == "auto":
        compute_type = auto_compute

    # Ensure cache directory
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    log("MODEL", f"Loading '{model_name}' on {device.upper()} ({compute_type})")
    log("MODEL", f"Cache directory: {MODELS_DIR}")

    t0 = time.time()
    model = WhisperModel(
        model_name,
        device=device,
        compute_type=compute_type,
        download_root=str(MODELS_DIR),
        num_workers=min(os.cpu_count() or 4, 4),
    )
    elapsed = time.time() - t0

    log("MODEL", f"Loaded in {elapsed:.1f}s")
    return model


# ━━━ Transcription Engine ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def transcribe(
    model,
    audio_path: str,
    language: Optional[str] = None,
    initial_prompt: Optional[str] = None,
    total_duration: float = 0.0,
) -> dict:
    """
    Run transcription with word-level timestamps.
    Returns structured result with segments and word timestamps.
    """
    log("TRANSCRIBE", f"Input: {Path(audio_path).name}")
    log("TRANSCRIBE", f"Language: {language or 'auto-detect'}")

    t0 = time.time()

    # Run faster-whisper transcription
    segments_iter, info = model.transcribe(
        audio_path,
        language=language,
        word_timestamps=True,
        beam_size=5,
        best_of=5,
        temperature=[0.0, 0.2, 0.4, 0.6, 0.8, 1.0],
        condition_on_previous_text=True,
        initial_prompt=initial_prompt,
        vad_filter=True,
        vad_parameters=dict(
            min_silence_duration_ms=500,
            speech_pad_ms=200,
            threshold=0.5,
        ),
    )

    # Use detected duration or provided
    audio_duration = info.duration if info and info.duration else total_duration

    # Initialize progress
    progress = ProgressTracker(audio_duration)
    log("TRANSCRIBE", f"Audio duration: {audio_duration:.1f}s")
    log("TRANSCRIBE", "Processing segments...")

    # Collect results
    all_segments = []
    all_text_parts = []

    for segment in segments_iter:
        # Build word list for this segment
        words = []
        if segment.words:
            for w in segment.words:
                words.append({
                    "word": w.word.strip(),
                    "start": round(w.start, 3),
                    "end": round(w.end, 3),
                    "confidence": round(w.probability, 4),
                })

        seg_data = {
            "id": segment.id,
            "start": round(segment.start, 3),
            "end": round(segment.end, 3),
            "text": segment.text.strip(),
            "words": words,
            "confidence": round(segment.avg_logprob, 4) if segment.avg_logprob else None,
            "no_speech_prob": round(segment.no_speech_prob, 4) if segment.no_speech_prob else None,
        }

        all_segments.append(seg_data)
        all_text_parts.append(segment.text.strip())

        # Update progress
        progress.update(segment.end, segment.id)

    progress.finish()

    elapsed = time.time() - t0

    # Build final result
    detected_lang = info.language if info else language
    lang_confidence = round(info.language_probability, 4) if info and info.language_probability else None

    total_words = sum(len(seg["words"]) for seg in all_segments)

    result = {
        "metadata": {
            "source": Path(audio_path).name,
            "language": detected_lang,
            "language_confidence": lang_confidence,
            "duration": round(audio_duration, 3),
            "word_count": total_words,
            "segment_count": len(all_segments),
            "processing_time": round(elapsed, 2),
            "realtime_factor": round(audio_duration / elapsed, 2) if elapsed > 0 else 0,
            "model": None,  # Filled by caller
            "device": None,  # Filled by caller
            "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        },
        "segments": all_segments,
        "text": " ".join(all_text_parts),
    }

    # Summary
    log("TRANSCRIBE", f"Language: {detected_lang} (confidence: {lang_confidence})")
    log("TRANSCRIBE", f"Result: {total_words} words, {len(all_segments)} segments")
    log("TRANSCRIBE", f"Speed: {result['metadata']['realtime_factor']}x realtime ({elapsed:.1f}s)")

    return result


# ━━━ CLI ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def parse_args():
    """Parse command-line arguments."""
    parser = argparse.ArgumentParser(
        prog="transcribe_local",
        description="ReelNex Local Whisper Transcription — faster-whisper with word-level timestamps",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python transcribe_local.py --input audio.wav --output transcript.json --model large-v3
  python transcribe_local.py --input video.mp4 --model medium --lang ta
  python transcribe_local.py --input podcast.mp3 --model base --device cpu

Models (auto-download on first use):
  tiny      ~75 MB   │ fastest    │ lower accuracy
  base      ~150 MB  │ fast       │ good balance
  small     ~500 MB  │ moderate   │ better accuracy
  medium    ~1.5 GB  │ slow       │ high accuracy
  large-v3  ~3 GB    │ slowest    │ best quality (production)

Languages:
  auto (default), ta (Tamil), en (English), hi (Hindi),
  te (Telugu), kn (Kannada), ml (Malayalam)
"""
    )

    parser.add_argument("--input", "-i", required=True,
                        help="Input audio or video file")
    parser.add_argument("--output", "-o", default=None,
                        help="Output JSON path (default: <input_dir>/transcripts/<name>.json)")
    parser.add_argument("--model", "-m", default="base",
                        help="Model size: tiny, base, small, medium, large-v3 (default: base)")
    parser.add_argument("--lang", "-l", default="auto",
                        help="Language code: auto, ta, en, hi, te, kn, ml (default: auto)")
    parser.add_argument("--device", "-d", default="auto",
                        choices=["auto", "cpu", "cuda"],
                        help="Compute device (default: auto)")
    parser.add_argument("--compute-type", default="auto",
                        choices=["auto", "int8", "float16", "float32"],
                        help="Compute precision (default: auto)")
    parser.add_argument("--prompt", default=None,
                        help="Initial prompt to guide transcription style/vocabulary")
    parser.add_argument("--quiet", "-q", action="store_true",
                        help="Suppress progress output (only print final JSON path)")

    return parser.parse_args()


def main():
    args = parse_args()

    # ─── Validate input ────────────────────────────────────────────────
    input_path = Path(args.input).resolve()
    if not input_path.is_file():
        log_error(f"Input file not found: {input_path}")
        sys.exit(1)

    ext = input_path.suffix.lower()
    if ext not in AUDIO_EXTENSIONS and ext not in VIDEO_EXTENSIONS:
        log("WARN", f"Unrecognized extension '{ext}' — will attempt processing anyway")

    # ─── Resolve model ─────────────────────────────────────────────────
    model_size = MODEL_ALIASES.get(args.model, args.model)
    if model_size not in VALID_MODELS:
        log_error(f"Invalid model: '{args.model}'. Choose from: {', '.join(VALID_MODELS)}")
        sys.exit(1)

    # ─── Resolve language ──────────────────────────────────────────────
    lang_input = args.lang.lower()
    if lang_input not in LANGUAGE_CODES:
        log_error(f"Invalid language: '{args.lang}'. Choose from: {', '.join(LANGUAGE_CODES.keys())}")
        sys.exit(1)
    language = LANGUAGE_CODES[lang_input]

    # ─── Resolve output path ───────────────────────────────────────────
    if args.output:
        output_path = Path(args.output).resolve()
    else:
        output_dir = input_path.parent / "transcripts"
        output_path = output_dir / f"{input_path.stem}.json"

    output_path.parent.mkdir(parents=True, exist_ok=True)

    # ─── Header ────────────────────────────────────────────────────────
    if not args.quiet:
        print("\n╔══════════════════════════════════════════════════╗")
        print("║  ReelNex — Local Whisper Transcription           ║")
        print("║  faster-whisper │ word-level timestamps           ║")
        print("╚══════════════════════════════════════════════════╝")
        print(f"  Input:  {input_path.name}")
        print(f"  Model:  {model_size}")
        print(f"  Lang:   {lang_input}")
        print(f"  Output: {output_path}")
        print()

    # ─── Step 1: Audio extraction ──────────────────────────────────────
    temp_dir = None
    audio_path = str(input_path)

    if ext in VIDEO_EXTENSIONS:
        if not args.quiet:
            log("STEP 1/3", "Extracting audio from video...")
        temp_dir = tempfile.mkdtemp(prefix="reelnex_whisper_")
        audio_path = os.path.join(temp_dir, f"{input_path.stem}.wav")
        extract_audio(str(input_path), audio_path)
    elif ext not in {".wav"}:
        # Convert non-WAV audio to proper format
        if not args.quiet:
            log("STEP 1/3", "Converting audio to 16kHz WAV...")
        temp_dir = tempfile.mkdtemp(prefix="reelnex_whisper_")
        audio_path = os.path.join(temp_dir, f"{input_path.stem}.wav")
        extract_audio(str(input_path), audio_path)
    else:
        if not args.quiet:
            log("STEP 1/3", "Using WAV file directly")

    # Get duration for progress tracking
    duration = get_audio_duration(str(input_path))

    # ─── Step 2: Load model ────────────────────────────────────────────
    if not args.quiet:
        log("STEP 2/3", "Loading Whisper model...")

    model = load_model(model_size, device=args.device, compute_type=args.compute_type)

    # ─── Step 3: Transcribe ────────────────────────────────────────────
    if not args.quiet:
        log("STEP 3/3", "Transcribing with word timestamps...")

    result = transcribe(
        model=model,
        audio_path=audio_path,
        language=language,
        initial_prompt=args.prompt,
        total_duration=duration,
    )

    # Fill metadata
    result["metadata"]["model"] = model_size
    result["metadata"]["device"] = args.device
    result["metadata"]["source"] = input_path.name

    # ─── Write output ──────────────────────────────────────────────────
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)

    if not args.quiet:
        size_kb = output_path.stat().st_size / 1024
        log("OUTPUT", f"{output_path} ({size_kb:.1f} KB)")

        print(f"\n{'═' * 52}")
        print(f"  ✓ Transcription Complete")
        print(f"    Language:  {result['metadata']['language']} "
              f"(confidence: {result['metadata']['language_confidence']})")
        print(f"    Duration:  {result['metadata']['duration']:.1f}s")
        print(f"    Words:     {result['metadata']['word_count']}")
        print(f"    Segments:  {result['metadata']['segment_count']}")
        print(f"    Speed:     {result['metadata']['realtime_factor']}x realtime")
        print(f"    Time:      {result['metadata']['processing_time']:.1f}s")
        print(f"{'═' * 52}")
        print(f"\n  Preview: \"{result['text'][:120]}...\"")
    else:
        # Quiet mode: just print the output path for piping
        print(str(output_path))

    # ─── Cleanup ───────────────────────────────────────────────────────
    if temp_dir and os.path.isdir(temp_dir):
        try:
            shutil.rmtree(temp_dir)
        except OSError:
            pass

    sys.exit(0)


if __name__ == "__main__":
    main()

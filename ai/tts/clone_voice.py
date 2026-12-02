"""
ReelNex Voice Cloner — Clone any voice from a 5-15 second sample.

Usage:
  python clone_voice.py --sample voices/founder.wav --text "வணக்கம்!" --output cloned.wav
  python clone_voice.py --sample voices/tamil_male.wav --text "GTRC Academy join pannunga" --output ad.wav

The sample should be:
  - 5-15 seconds of clear speech
  - Single speaker, no background noise
  - WAV or MP3 format
  - Any language (model adapts)
"""

import argparse
import os
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="ReelNex Voice Cloner")
    parser.add_argument("--sample", required=True, help="Path to voice sample (5-15 sec WAV/MP3)")
    parser.add_argument("--text", required=True, help="Text to speak in cloned voice")
    parser.add_argument("--output", default="cloned_output.wav", help="Output file path")
    parser.add_argument("--speed", type=float, default=1.0, help="Speed (0.5-2.0)")
    parser.add_argument("--list-voices", action="store_true", help="List saved voice samples")
    args = parser.parse_args()

    # List available voices
    if args.list_voices:
        voices_dir = os.path.join(os.path.dirname(__file__), "voices")
        if os.path.exists(voices_dir):
            voices = [f for f in os.listdir(voices_dir) if f.endswith(('.wav', '.mp3'))]
            print(f"\n  Available voices ({len(voices)}):")
            for v in voices:
                size = os.path.getsize(os.path.join(voices_dir, v)) / 1024
                print(f"    • {v} ({size:.0f} KB)")
        else:
            print("  No voices directory found. Add samples to: ai/tts/voices/")
        return

    # Validate sample
    if not os.path.exists(args.sample):
        print(f"ERROR: Voice sample not found: {args.sample}")
        print("  Provide a 5-15 second WAV file of the target voice.")
        sys.exit(1)

    sample_size = os.path.getsize(args.sample) / 1024
    print(f"{'='*60}")
    print(f"  ReelNex Voice Cloner")
    print(f"{'='*60}")
    print(f"  Sample: {args.sample} ({sample_size:.0f} KB)")
    print(f"  Text: {args.text[:60]}{'...' if len(args.text) > 60 else ''}")
    print(f"  Output: {args.output}")
    print(f"{'='*60}")
    print()

    # Load model
    print("[1/3] Loading F5-TTS model...")
    start = time.time()

    try:
        from f5_tts.api import F5TTS
    except ImportError:
        print("ERROR: F5-TTS not installed! Run setup_tts.bat first.")
        sys.exit(1)

    model = F5TTS()
    print(f"  Loaded in {time.time()-start:.1f}s")

    # Clone voice
    print("[2/3] Cloning voice and generating speech...")
    start = time.time()

    try:
        out_dir = os.path.dirname(args.output)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)

        model.infer(
            ref_file=args.sample,
            ref_text="",  # empty = auto-detect reference text
            gen_text=args.text,
            file_wave=args.output,
            speed=args.speed,
        )
        print(f"  Generated in {time.time()-start:.1f}s")

    except Exception as e:
        print(f"ERROR: Voice cloning failed: {e}")
        sys.exit(1)

    # Done
    print("[3/3] Verifying...")
    if os.path.exists(args.output):
        out_size = os.path.getsize(args.output) / 1024
        print(f"\n{'='*60}")
        print(f"  ✅ Voice cloned successfully!")
        print(f"  Output: {os.path.abspath(args.output)} ({out_size:.0f} KB)")
        print(f"{'='*60}")
    else:
        print("  ERROR: Output not created!")
        sys.exit(1)


if __name__ == "__main__":
    main()

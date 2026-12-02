"""
ReelNex TTS — Text-to-Speech with Voice Cloning (F5-TTS)
Supports Tamil, English, Hindi, and 17+ languages.

Usage:
  python generate_voice.py --text "வணக்கம்!" --lang ta --output output.wav
  python generate_voice.py --text "Hello world" --lang en --output output.wav
  python generate_voice.py --text "text" --voice voices/sample.wav --output output.wav

Arguments:
  --text      Text to convert to speech (required)
  --lang      Language code: ta (Tamil), en (English), hi (Hindi), auto (default: auto)
  --voice     Path to reference voice sample for cloning (optional)
  --output    Output file path (default: output.wav)
  --speed     Speech speed multiplier (default: 1.0)
"""

import argparse
import os
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")

def main():
    parser = argparse.ArgumentParser(description="ReelNex TTS - F5-TTS Voice Generator")
    parser.add_argument("--text", default=None, help="Text to speak (required unless --test)")
    parser.add_argument("--lang", default="auto", help="Language: ta, en, hi, auto")
    parser.add_argument("--voice", default=None, help="Reference voice WAV file for cloning")
    parser.add_argument("--output", default="output.wav", help="Output WAV file path")
    parser.add_argument("--speed", type=float, default=1.0, help="Speed multiplier (0.5-2.0)")
    parser.add_argument("--test", action="store_true", help="Run a quick test")
    args = parser.parse_args()

    if not args.test and not args.text:
        parser.error("--text is required unless --test is used")

    # Quick test mode
    if args.test:
        args.text = "Hello! This is ReelNex TTS speaking. The voice engine is working perfectly."
        args.output = "test_output.wav"
        print("Running quick test...")

    print(f"{'='*60}")
    print(f"  ReelNex TTS — F5-TTS Voice Generator")
    print(f"{'='*60}")
    print(f"  Text: {args.text[:80]}{'...' if len(args.text) > 80 else ''}")
    print(f"  Language: {args.lang}")
    print(f"  Voice ref: {args.voice or 'default'}")
    print(f"  Output: {args.output}")
    print(f"  Speed: {args.speed}x")
    print(f"{'='*60}")
    print()

    # Import F5-TTS (takes a moment on first load)
    print("[1/3] Loading F5-TTS model...")
    start = time.time()
    
    try:
        from f5_tts.api import F5TTS
    except ImportError:
        print("ERROR: F5-TTS not installed!")
        print("Run: pip install f5-tts torch torchaudio")
        print("Or run: setup_tts.bat")
        sys.exit(1)

    # Initialize model
    model = F5TTS()
    print(f"  Model loaded in {time.time()-start:.1f}s")

    # Generate speech
    print("[2/3] Generating speech...")
    start = time.time()

    try:
        # Ensure output directory exists
        out_dir = os.path.dirname(args.output)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)

        # Generate with or without voice reference
        if args.voice and os.path.exists(args.voice):
            print(f"  Using voice clone from: {args.voice}")
            model.infer(
                ref_file=args.voice,
                ref_text="",  # auto-detect from reference
                gen_text=args.text,
                file_wave=args.output,
                speed=args.speed,
            )
        else:
            # F5-TTS always needs a reference voice to condition on — fall back
            # to the package's bundled sample when the user gave none.
            import f5_tts.api
            default_ref_file = os.path.join(
                os.path.dirname(f5_tts.api.__file__), "infer", "examples", "basic", "basic_ref_en.wav"
            )
            default_ref_text = "Some call me nature, others call me mother nature."
            print(f"  No --voice given, using bundled default reference voice")
            model.infer(
                ref_file=default_ref_file,
                ref_text=default_ref_text,
                gen_text=args.text,
                file_wave=args.output,
                speed=args.speed,
            )

        gen_time = time.time() - start
        print(f"  Generated in {gen_time:.1f}s")

    except Exception as e:
        print(f"ERROR: Speech generation failed: {e}")
        sys.exit(1)

    # Verify output
    print("[3/3] Verifying output...")
    if os.path.exists(args.output):
        size_kb = os.path.getsize(args.output) / 1024
        print(f"  Output saved: {args.output} ({size_kb:.1f} KB)")
        print()
        print(f"{'='*60}")
        print(f"  ✅ SUCCESS! Audio generated.")
        print(f"  File: {os.path.abspath(args.output)}")
        print(f"{'='*60}")
    else:
        print("  ERROR: Output file was not created!")
        sys.exit(1)


if __name__ == "__main__":
    main()

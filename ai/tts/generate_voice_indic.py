"""
ReelNex TTS — AI4Bharat Indic-Parler-TTS
Local, free, Tamil-native (and 20 other Indian languages). Use this instead
of generate_voice.py (F5-TTS) for Tamil — F5-TTS's base checkpoint has no
Tamil tokens in its vocab and segfaults on Tamil text.

Usage:
  python generate_voice_indic.py --text "வணக்கம்!" --output output.wav
  python generate_voice_indic.py --text "Hello" --speaker "Rohit" --output output.wav

Arguments:
  --text        Text to convert to speech (required)
  --speaker     Named speaker voice (default: Jaya, a Tamil voice)
  --description Full voice-style description, overrides --speaker if given
  --output      Output WAV file path (default: output.wav)
"""

import argparse
import os
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="ReelNex TTS - Indic-Parler-TTS Voice Generator")
    parser.add_argument("--text", required=True, help="Text to speak")
    parser.add_argument("--speaker", default="Jaya", help="Named speaker (default: Jaya, Tamil voice)")
    parser.add_argument("--description", default=None, help="Full voice description (overrides --speaker)")
    parser.add_argument("--output", default="output.wav", help="Output WAV file path")
    args = parser.parse_args()

    description = args.description or (
        f"{args.speaker} speaks with clear, expressive delivery at a moderate pace. "
        f"High quality recording with minimal background noise."
    )

    print(f"{'='*60}")
    print(f"  ReelNex TTS — Indic-Parler-TTS Voice Generator")
    print(f"{'='*60}")
    print(f"  Text: {args.text[:80]}{'...' if len(args.text) > 80 else ''}")
    print(f"  Description: {description}")
    print(f"  Output: {args.output}")
    print(f"{'='*60}\n")

    print("[1/3] Loading Indic-Parler-TTS model (first run downloads ~2-3GB)...")
    start = time.time()
    try:
        import torch
        from parler_tts import ParlerTTSForConditionalGeneration
        from transformers import AutoTokenizer
        import soundfile as sf
    except ImportError as e:
        print(f"ERROR: missing dependency: {e}")
        print("Run: pip install git+https://github.com/huggingface/parler-tts.git soundfile")
        sys.exit(1)

    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    model = ParlerTTSForConditionalGeneration.from_pretrained("ai4bharat/indic-parler-tts").to(device)
    tokenizer = AutoTokenizer.from_pretrained("ai4bharat/indic-parler-tts")
    description_tokenizer = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    print(f"  Model loaded in {time.time()-start:.1f}s (device={device})")

    print("[2/3] Generating speech...")
    start = time.time()
    try:
        description_input_ids = description_tokenizer(description, return_tensors="pt").to(device)
        prompt_input_ids = tokenizer(args.text, return_tensors="pt").to(device)

        generation = model.generate(
            input_ids=description_input_ids.input_ids,
            attention_mask=description_input_ids.attention_mask,
            prompt_input_ids=prompt_input_ids.input_ids,
            prompt_attention_mask=prompt_input_ids.attention_mask,
        )
        audio_arr = generation.cpu().numpy().squeeze()

        out_dir = os.path.dirname(args.output)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
        sf.write(args.output, audio_arr, model.config.sampling_rate)

        print(f"  Generated in {time.time()-start:.1f}s")
    except Exception as e:
        print(f"ERROR: Speech generation failed: {e}")
        sys.exit(1)

    print("[3/3] Verifying output...")
    if os.path.exists(args.output):
        size_kb = os.path.getsize(args.output) / 1024
        print(f"  Output saved: {args.output} ({size_kb:.1f} KB)")
        print(f"\n{'='*60}")
        print(f"  SUCCESS! Audio generated.")
        print(f"  File: {os.path.abspath(args.output)}")
        print(f"{'='*60}")
    else:
        print("  ERROR: Output file was not created!")
        sys.exit(1)


if __name__ == "__main__":
    main()

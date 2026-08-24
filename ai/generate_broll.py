"""
generate_broll.py — Generate B-roll video clips from text prompts (CPU only)

Usage:
    python generate_broll.py --prompt "gym workout intensity" --output ../assets/broll_001.mp4
    python generate_broll.py --prompt "shooting sports focus" --output ../assets/broll_002.mp4
    python generate_broll.py --batch keywords.json          # generate multiple clips
    python generate_broll.py --test                         # quick test generation
"""

import os
import sys
import json
import time
import argparse
from pathlib import Path

ROOT       = Path(__file__).parent.parent
MODELS_DIR = ROOT / "ai_models"
ASSETS_DIR = ROOT / "assets"
MODEL_DIR  = MODELS_DIR / "wan2.1-1.3b"

# ─── Portrait reel dimensions (9:16) ──────────────────────────────────────────
WIDTH    = 480
HEIGHT   = 832
FPS      = 16
N_FRAMES = 33   # ~2 seconds — short B-roll clips

# ─── CPU inference settings ───────────────────────────────────────────────────
INFERENCE_STEPS = 10   # fewer steps = faster on CPU
GUIDANCE_SCALE  = 5.0

NEGATIVE_PROMPT = (
    "blurry, low quality, distorted, watermark, text overlay, "
    "dark, overexposed, shaky, pixelated, ugly"
)


def check_model():
    if not MODEL_DIR.exists() or not any(MODEL_DIR.rglob("*.safetensors")):
        print("❌ Model not found. Run first:")
        print("   python model_manager.py --download")
        sys.exit(1)


def load_pipeline():
    print("Loading Wan2.1-1.3B model (CPU)...")
    start = time.time()

    import torch
    from diffusers import WanPipeline

    pipe = WanPipeline.from_pretrained(
        str(MODEL_DIR),
        torch_dtype=torch.float32,   # CPU requires float32
        local_files_only=True,
    )

    # CPU memory optimizations
    pipe.vae.enable_slicing()
    pipe.vae.enable_tiling()

    elapsed = time.time() - start
    print(f"✅ Model loaded in {elapsed:.0f}s")
    return pipe


def generate_clip(pipe, prompt: str, output_path: str) -> str:
    import torch
    from diffusers.utils import export_to_video

    print(f"\n🎬 Generating: \"{prompt}\"")
    print(f"   Resolution: {WIDTH}x{HEIGHT} | Frames: {N_FRAMES} | Steps: {INFERENCE_STEPS}")
    print(f"   Output: {output_path}")
    print(f"   ⏳ This will take ~10-20 minutes on CPU...")

    start = time.time()

    with torch.no_grad():
        output = pipe(
            prompt=prompt,
            negative_prompt=NEGATIVE_PROMPT,
            height=HEIGHT,
            width=WIDTH,
            num_frames=N_FRAMES,
            guidance_scale=GUIDANCE_SCALE,
            num_inference_steps=INFERENCE_STEPS,
        )

    frames = output.frames[0]
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    export_to_video(frames, output_path, fps=FPS)

    elapsed = time.time() - start
    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    print(f"✅ Done in {elapsed/60:.1f} min → {output_path} ({size_mb:.1f} MB)")
    return output_path


def build_prompt(keyword: str, style: str = "cinematic") -> str:
    """Enhance a raw keyword into a good generation prompt."""
    base_styles = {
        "cinematic": "cinematic, professional, sharp focus, high quality, natural lighting",
        "sports":    "action shot, dynamic motion, sports photography, dramatic lighting",
        "fitness":   "gym workout, fitness, motivation, clean bright lighting",
        "nature":    "outdoor, natural light, peaceful, soft focus background",
        "corporate": "professional, clean, bright, modern office or studio",
    }
    style_suffix = base_styles.get(style, base_styles["cinematic"])
    return f"{keyword}, {style_suffix}, portrait video, 9:16 aspect ratio, smooth motion"


def batch_generate(keywords_file: str, style: str = "cinematic"):
    """Generate multiple clips from a JSON keywords file."""
    with open(keywords_file) as f:
        data = json.load(f)

    keywords = data if isinstance(data, list) else data.get("keywords", [])
    print(f"Batch generation: {len(keywords)} clips")

    check_model()
    pipe = load_pipeline()

    results = []
    for i, kw in enumerate(keywords):
        keyword = kw if isinstance(kw, str) else kw.get("keyword", str(kw))
        timestamp = kw.get("timestamp", i * 5) if isinstance(kw, dict) else i * 5

        out_path = str(ASSETS_DIR / f"broll_{i+1:03d}.mp4")
        prompt   = build_prompt(keyword, style)

        try:
            path = generate_clip(pipe, prompt, out_path)
            results.append({
                "keyword":   keyword,
                "timestamp": timestamp,
                "clip":      f"./assets/broll_{i+1:03d}.mp4",
                "path":      path,
                "status":    "ok",
            })
        except Exception as e:
            print(f"⚠ Failed: {keyword} — {e}")
            results.append({"keyword": keyword, "status": "failed", "error": str(e)})

    # Print results as JSON (read by Node bridge)
    print("\n__RESULTS__")
    print(json.dumps(results))
    return results


def single_generate(prompt: str, output: str, style: str = "cinematic"):
    check_model()
    pipe = load_pipeline()
    full_prompt = build_prompt(prompt, style)
    generate_clip(pipe, full_prompt, output)
    print("\n__RESULT__")
    print(json.dumps({"clip": output, "status": "ok"}))


def test_generate():
    """Quick test with a simple prompt to verify setup."""
    check_model()
    pipe = load_pipeline()
    out = str(ASSETS_DIR / "broll_test.mp4")
    generate_clip(pipe, "a person walking in a park, cinematic", out)
    print(f"\n✅ Test passed → {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="ReelNex B-roll Generator (CPU)")
    parser.add_argument("--prompt",  type=str, help="Text prompt for clip")
    parser.add_argument("--output",  type=str, help="Output MP4 path")
    parser.add_argument("--style",   type=str, default="cinematic", help="Style: cinematic/sports/fitness/nature/corporate")
    parser.add_argument("--batch",   type=str, help="JSON file with keywords list")
    parser.add_argument("--test",    action="store_true", help="Run test generation")
    args = parser.parse_args()

    if args.test:
        test_generate()
    elif args.batch:
        batch_generate(args.batch, args.style)
    elif args.prompt and args.output:
        single_generate(args.prompt, args.output, args.style)
    else:
        parser.print_help()
        sys.exit(1)

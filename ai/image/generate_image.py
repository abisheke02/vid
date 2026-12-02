"""
ReelNex — AI Image Generation (SDXL-Turbo)
============================================
Generate images from text prompts using Stability AI's SDXL-Turbo model
via the Hugging Face diffusers library. Fully local, no API keys.

Features:
  - SDXL-Turbo: 1-4 inference steps for real-time generation
  - Named presets for common video production use cases
  - Arbitrary WxH sizes (multiples of 8)
  - Automatic GPU/CPU detection with graceful fallback
  - Batch generation with manifest output
  - Seed-based reproducibility
  - JSON structured output for programmatic use

CLI:
  python generate_image.py --prompt "office background" --output bg.png --size 1080x1920
  python generate_image.py --preset avatar_background --prompt "soft gradient"
  python generate_image.py --preset youtube_thumbnail --prompt "tech review setup"
  python generate_image.py --batch prompts.json --output ./generated

Presets: avatar_background, youtube_thumbnail, broll_scene (see image_presets.json)

Model: stabilityai/sdxl-turbo (~7 GB, auto-downloads on first run)
"""

import argparse
import json
import os
import sys
import time
import logging
from pathlib import Path
from typing import List, Optional, Tuple, Dict, Any

# ─── Logging ────────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="[%(levelname)s] %(message)s",
)
logger = logging.getLogger("reelnex.image")


# ─── Configuration ──────────────────────────────────────────────────────────────

SCRIPT_DIR = Path(__file__).resolve().parent
MODELS_DIR = SCRIPT_DIR.parent.parent / "ai_models" / "image"
PRESETS_FILE = SCRIPT_DIR / "image_presets.json"
MODEL_ID = "stabilityai/sdxl-turbo"

DEFAULT_STEPS = 2          # SDXL-Turbo optimal: 1-4
DEFAULT_GUIDANCE = 0.0     # SDXL-Turbo works best with 0.0
DEFAULT_WIDTH = 512
DEFAULT_HEIGHT = 512
MAX_DIMENSION = 2048
MIN_DIMENSION = 256
STEP_ALIGNMENT = 8         # Dimensions must be multiples of 8

# CPU fallback constraints (avoid OOM on systems without GPU)
CPU_MAX_PIXELS = 512 * 512
CPU_MAX_STEPS = 4
CPU_WARN_THRESHOLD = 768 * 768


# ─── Presets ────────────────────────────────────────────────────────────────────

def load_presets() -> Dict[str, Any]:
    """Load image generation presets from JSON file."""
    if not PRESETS_FILE.exists():
        logger.warning(f"Presets file not found: {PRESETS_FILE}")
        return {}
    try:
        with open(PRESETS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data.get("presets", data)
    except (json.JSONDecodeError, IOError) as e:
        logger.warning(f"Failed to load presets: {e}")
        return {}


def get_preset(name: str) -> Optional[Dict[str, Any]]:
    """Get a named preset configuration."""
    presets = load_presets()
    return presets.get(name)


def list_presets() -> List[str]:
    """List available preset names."""
    return list(load_presets().keys())


# ─── Size Parsing ───────────────────────────────────────────────────────────────

def parse_size(size_str: str) -> Tuple[int, int]:
    """
    Parse size string into (width, height).

    Formats:
      "1080x1920"  -> (1080, 1920)
      "1024"       -> (1024, 1024)
      "768x768"    -> (768, 768)

    Dimensions are aligned to multiples of 8.
    """
    size_str = size_str.strip().lower()

    if "x" in size_str:
        parts = size_str.split("x")
        if len(parts) != 2:
            raise ValueError(f"Invalid size format: '{size_str}'. Use WxH (e.g., 1080x1920)")
        try:
            w, h = int(parts[0]), int(parts[1])
        except ValueError:
            raise ValueError(f"Invalid size values: '{size_str}'. Must be integers.")
    else:
        try:
            w = h = int(size_str)
        except ValueError:
            raise ValueError(f"Invalid size: '{size_str}'. Use WxH or a single integer.")

    # Align to multiples of 8
    w = max(MIN_DIMENSION, min(MAX_DIMENSION, (w // STEP_ALIGNMENT) * STEP_ALIGNMENT))
    h = max(MIN_DIMENSION, min(MAX_DIMENSION, (h // STEP_ALIGNMENT) * STEP_ALIGNMENT))

    return w, h


# ─── GPU Detection & Fallback ───────────────────────────────────────────────────

def detect_device(requested: str = "auto") -> Tuple[str, str]:
    """
    Detect compute device and dtype. Returns (device, torch_dtype_name).

    Fallback chain:
      1. CUDA GPU with float16
      2. CPU with float32 (with dimension/step warnings)
    """
    try:
        import torch
    except ImportError:
        logger.error("PyTorch not installed. Run: ai\\image\\setup_image.bat")
        sys.exit(1)

    if requested == "cuda":
        if not torch.cuda.is_available():
            logger.error("CUDA requested but not available. Use --device auto or --device cpu.")
            sys.exit(1)
        return "cuda", "float16"

    if requested == "cpu":
        return "cpu", "float32"

    # Auto-detect
    if torch.cuda.is_available():
        gpu_name = torch.cuda.get_device_name(0)
        vram_gb = torch.cuda.get_device_properties(0).total_mem / (1024**3)
        logger.info(f"GPU detected: {gpu_name} ({vram_gb:.1f} GB VRAM)")
        return "cuda", "float16"

    # CPU fallback — report available RAM if psutil is installed
    try:
        import psutil
        ram_gb = psutil.virtual_memory().total / (1024**3)
        logger.info(f"No GPU detected. Using CPU ({ram_gb:.1f} GB RAM)")
    except ImportError:
        logger.info("No GPU detected. Using CPU fallback.")

    logger.warning("CPU mode is significantly slower (30-120s per image vs 1-3s on GPU).")
    logger.warning("For production use, an NVIDIA GPU with 8+ GB VRAM is recommended.")

    return "cpu", "float32"


def apply_cpu_constraints(width: int, height: int, steps: int, device: str) -> Tuple[int, int, int]:
    """Apply safety constraints for CPU generation to avoid OOM."""
    if device != "cpu":
        return width, height, steps

    pixels = width * height

    if pixels > CPU_MAX_PIXELS:
        # Scale down proportionally
        scale = (CPU_MAX_PIXELS / pixels) ** 0.5
        new_w = max(MIN_DIMENSION, int(width * scale) // STEP_ALIGNMENT * STEP_ALIGNMENT)
        new_h = max(MIN_DIMENSION, int(height * scale) // STEP_ALIGNMENT * STEP_ALIGNMENT)
        logger.warning(
            f"CPU mode: Reducing size from {width}x{height} to {new_w}x{new_h} "
            f"to prevent OOM. Use a GPU for full resolution."
        )
        width, height = new_w, new_h

    if steps > CPU_MAX_STEPS:
        logger.warning(f"CPU mode: Capping steps from {steps} to {CPU_MAX_STEPS}.")
        steps = CPU_MAX_STEPS

    return width, height, steps


# ─── Pipeline Management ────────────────────────────────────────────────────────

_pipeline = None
_pipeline_device = None


def load_pipeline(device: str = "auto", dtype: str = "auto"):
    """
    Load SDXL-Turbo pipeline with caching.
    Auto-downloads ~7 GB model on first run.
    """
    global _pipeline, _pipeline_device

    resolved_device, resolved_dtype = detect_device(device)

    if _pipeline is not None and _pipeline_device == resolved_device:
        return _pipeline, resolved_device

    try:
        import torch
        from diffusers import AutoPipelineForText2Image
    except ImportError as e:
        logger.error(f"Required package missing: {e}")
        logger.error("Run: pip install -r requirements_image.txt")
        logger.error("Or:  ai\\image\\setup_image.bat")
        sys.exit(1)

    dtype_map = {
        "float16": torch.float16,
        "float32": torch.float32,
        "bfloat16": torch.bfloat16,
    }
    torch_dtype = dtype_map.get(resolved_dtype, torch.float32)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    logger.info(f"Loading {MODEL_ID}...")
    logger.info(f"  Cache:  {MODELS_DIR}")
    logger.info(f"  Device: {resolved_device} | Dtype: {resolved_dtype}")
    if not any(MODELS_DIR.iterdir()):
        logger.info("  First run — downloading ~7 GB model. Please wait...")

    start = time.time()

    try:
        _pipeline = AutoPipelineForText2Image.from_pretrained(
            MODEL_ID,
            torch_dtype=torch_dtype,
            variant="fp16" if torch_dtype == torch.float16 else None,
            cache_dir=str(MODELS_DIR),
        )
    except Exception as e:
        logger.error(f"Failed to load model: {e}")
        if "out of memory" in str(e).lower():
            logger.error("Insufficient memory. Try --device cpu or reduce --size.")
        sys.exit(1)

    _pipeline = _pipeline.to(resolved_device)
    _pipeline_device = resolved_device

    # Optimizations for GPU
    if resolved_device == "cuda":
        try:
            _pipeline.enable_xformers_memory_efficient_attention()
            logger.info("  xformers memory-efficient attention enabled")
        except Exception:
            pass
        try:
            import torch
            if hasattr(torch, "compile"):
                # torch.compile for PyTorch 2.x
                pass  # Skip by default — adds startup time
        except Exception:
            pass

    # Optimization for CPU
    if resolved_device == "cpu":
        try:
            import torch
            torch.set_num_threads(max(1, os.cpu_count() - 1))
            logger.info(f"  CPU threads: {torch.get_num_threads()}")
        except Exception:
            pass

    elapsed = time.time() - start
    logger.info(f"  Model loaded in {elapsed:.1f}s")

    return _pipeline, resolved_device


# ─── Image Generation ───────────────────────────────────────────────────────────

def generate_single(
    prompt: str,
    width: int = DEFAULT_WIDTH,
    height: int = DEFAULT_HEIGHT,
    steps: int = DEFAULT_STEPS,
    guidance_scale: float = DEFAULT_GUIDANCE,
    seed: Optional[int] = None,
    negative_prompt: Optional[str] = None,
    device: str = "auto",
    dtype: str = "auto",
) -> "PIL.Image.Image":
    """
    Generate a single image from a text prompt.

    Args:
        prompt: Text description of the desired image.
        width: Output width in pixels (aligned to 8).
        height: Output height in pixels (aligned to 8).
        steps: Number of inference steps (1-4 for SDXL-Turbo).
        guidance_scale: Classifier-free guidance (0.0 recommended).
        seed: Random seed for reproducibility.
        negative_prompt: What to avoid in the image.
        device: "auto", "cuda", or "cpu".
        dtype: "auto", "float16", "float32", "bfloat16".

    Returns:
        PIL.Image.Image — the generated image.
    """
    import torch

    pipe, resolved_device = load_pipeline(device=device, dtype=dtype)

    # Apply CPU safety constraints
    width, height, steps = apply_cpu_constraints(width, height, steps, resolved_device)

    # Seed for reproducibility
    generator = None
    if seed is not None:
        generator = torch.Generator(device=resolved_device).manual_seed(seed)

    logger.info(f"Generating: {width}x{height}, {steps} steps, seed={seed}")

    start = time.time()

    try:
        result = pipe(
            prompt=prompt,
            negative_prompt=negative_prompt,
            num_inference_steps=steps,
            guidance_scale=guidance_scale,
            width=width,
            height=height,
            generator=generator,
        )
    except RuntimeError as e:
        if "out of memory" in str(e).lower():
            logger.error(f"GPU OOM at {width}x{height}. Retrying at 512x512...")
            # Emergency fallback
            import torch
            torch.cuda.empty_cache()
            result = pipe(
                prompt=prompt,
                negative_prompt=negative_prompt,
                num_inference_steps=min(steps, 2),
                guidance_scale=guidance_scale,
                width=512,
                height=512,
                generator=generator,
            )
        else:
            raise

    elapsed = time.time() - start
    logger.info(f"  Generated in {elapsed:.2f}s")

    return result.images[0]


def generate_batch(
    prompts: List[Dict[str, Any]],
    output_dir: str,
    device: str = "auto",
    dtype: str = "auto",
) -> List[Dict[str, Any]]:
    """
    Generate multiple images from a list of prompt configurations.

    Each item in prompts can be:
      - A string (uses defaults)
      - A dict with keys: prompt, width, height, size, steps, guidance_scale,
        seed, negative_prompt, filename, preset

    Returns list of result dicts with success/error info.
    """
    os.makedirs(output_dir, exist_ok=True)
    results = []

    print(f"\n{'═'*60}")
    print(f"  ReelNex AI Image Generator (SDXL-Turbo)")
    print(f"{'═'*60}")
    print(f"  Model:   {MODEL_ID}")
    print(f"  Prompts: {len(prompts)}")
    print(f"  Output:  {output_dir}")
    print(f"{'═'*60}\n")

    total_start = time.time()

    for i, item in enumerate(prompts, 1):
        # Normalize item
        if isinstance(item, str):
            item = {"prompt": item}

        # Apply preset if specified
        preset_name = item.get("preset")
        if preset_name:
            preset = get_preset(preset_name)
            if preset:
                # Preset is base, item overrides
                merged = {**preset, **{k: v for k, v in item.items() if v is not None}}
                item = merged
            else:
                logger.warning(f"Unknown preset '{preset_name}'. Using defaults.")

        prompt = item.get("prompt", "")
        if not prompt:
            logger.warning(f"[{i}] Skipping — empty prompt.")
            results.append({"success": False, "error": "Empty prompt", "index": i})
            continue

        # Resolve dimensions
        if "size" in item:
            width, height = parse_size(str(item["size"]))
        else:
            width = item.get("width", DEFAULT_WIDTH)
            height = item.get("height", DEFAULT_HEIGHT)

        steps = item.get("steps", DEFAULT_STEPS)
        guidance = item.get("guidance_scale", DEFAULT_GUIDANCE)
        seed = item.get("seed")
        negative = item.get("negative_prompt")
        filename = item.get("filename", f"image_{i:03d}.png")

        # Prefix from preset
        prompt_prefix = item.get("prompt_prefix", "")
        prompt_suffix = item.get("prompt_suffix", "")
        full_prompt = f"{prompt_prefix} {prompt} {prompt_suffix}".strip()

        print(f"\n[{i}/{len(prompts)}] \"{full_prompt[:70]}{'…' if len(full_prompt) > 70 else ''}\"")
        print(f"  Size: {width}x{height} | Steps: {steps} | Guidance: {guidance}")

        start = time.time()

        try:
            image = generate_single(
                prompt=full_prompt,
                width=width,
                height=height,
                steps=steps,
                guidance_scale=guidance,
                seed=seed,
                negative_prompt=negative,
                device=device,
                dtype=dtype,
            )

            output_path = os.path.join(output_dir, filename)
            image.save(output_path, quality=95)

            elapsed = time.time() - start
            file_size_kb = os.path.getsize(output_path) / 1024

            print(f"  ✓ {elapsed:.2f}s | {file_size_kb:.0f} KB → {output_path}")

            results.append({
                "success": True,
                "prompt": full_prompt,
                "output": output_path,
                "width": width,
                "height": height,
                "steps": steps,
                "seed": seed,
                "elapsed_seconds": round(elapsed, 2),
                "file_size_kb": round(file_size_kb, 1),
            })

        except Exception as e:
            elapsed = time.time() - start
            logger.error(f"  ✗ Failed: {e}")
            results.append({
                "success": False,
                "prompt": full_prompt,
                "error": str(e),
                "elapsed_seconds": round(elapsed, 2),
            })

    total_elapsed = time.time() - total_start
    successful = sum(1 for r in results if r.get("success"))

    print(f"\n{'═'*60}")
    print(f"  COMPLETE: {successful}/{len(results)} images generated")
    print(f"  Total: {total_elapsed:.1f}s | Avg: {total_elapsed / max(len(prompts), 1):.2f}s/image")
    print(f"{'═'*60}\n")

    # Save manifest
    manifest = {
        "model": MODEL_ID,
        "device": _pipeline_device,
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "total_elapsed_seconds": round(total_elapsed, 2),
        "successful": successful,
        "total": len(results),
        "images": results,
    }
    manifest_path = os.path.join(output_dir, "generation_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    logger.info(f"Manifest: {manifest_path}")

    return results


# ─── CLI ────────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex AI Image Generator — SDXL-Turbo via diffusers",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python generate_image.py --prompt "office background" --output bg.png --size 1080x1920
  python generate_image.py --preset avatar_background --prompt "soft blue gradient"
  python generate_image.py --preset youtube_thumbnail --prompt "tech gadget review"
  python generate_image.py --preset broll_scene --prompt "city traffic at night"
  python generate_image.py --prompt "product on marble" --size 1024x1024 --steps 4 --seed 42
  python generate_image.py --batch prompts.json --output ./generated
  python generate_image.py --list-presets

Presets (defined in image_presets.json):
  avatar_background    1080x1920 portrait — avatar/talking-head backgrounds
  youtube_thumbnail    1280x720 landscape — YouTube thumbnails
  broll_scene          1920x1080 cinematic — B-roll stills for video

Size format:
  --size 1080x1920     Width x Height (portrait)
  --size 1920x1080     Width x Height (landscape)
  --size 1024          Square (1024x1024)

Tips:
  - SDXL-Turbo: 1-4 steps (default 2). More steps = marginal quality gain.
  - guidance_scale=0.0 is optimal for this model.
  - CPU mode auto-caps at 512x512 to prevent OOM.
  - Use --seed for reproducible results.
  - First run downloads ~7 GB (cached at ai_models/image/).
        """
    )

    parser.add_argument("--prompt", "-p", default=None,
                        help="Text prompt for image generation")
    parser.add_argument("--negative-prompt", "-n", default=None,
                        help="Negative prompt (what to avoid)")
    parser.add_argument("--size", "-s", default=None,
                        help="Image size as WxH (e.g., 1080x1920) or single int for square")
    parser.add_argument("--preset", default=None,
                        help="Named preset (avatar_background, youtube_thumbnail, broll_scene)")
    parser.add_argument("--steps", type=int, default=None,
                        help=f"Inference steps 1-4 (default: {DEFAULT_STEPS})")
    parser.add_argument("--guidance-scale", "-g", type=float, default=None,
                        help=f"Guidance scale (default: {DEFAULT_GUIDANCE})")
    parser.add_argument("--seed", type=int, default=None,
                        help="Random seed for reproducibility")
    parser.add_argument("--count", "-c", type=int, default=1,
                        help="Number of images to generate (default: 1)")
    parser.add_argument("--output", "-o", default=None,
                        help="Output path (file for single, directory for multiple)")
    parser.add_argument("--batch", "-b", default=None,
                        help="Path to JSON file with batch prompts")
    parser.add_argument("--device", default="auto",
                        choices=["auto", "cpu", "cuda"],
                        help="Compute device (default: auto)")
    parser.add_argument("--dtype", default="auto",
                        choices=["auto", "float16", "float32", "bfloat16"],
                        help="Model precision (default: auto)")
    parser.add_argument("--filename", default=None,
                        help="Output filename (single generation)")
    parser.add_argument("--list-presets", action="store_true",
                        help="List available presets and exit")
    parser.add_argument("--json", action="store_true",
                        help="Output results as JSON (for programmatic use)")

    args = parser.parse_args()

    # ─── List presets ───
    if args.list_presets:
        presets = load_presets()
        if not presets:
            print("No presets found. Ensure image_presets.json exists.")
            sys.exit(0)
        print("\nAvailable presets:")
        print(f"{'─'*60}")
        for name, config in presets.items():
            desc = config.get("description", "")
            size = config.get("size", f"{config.get('width', '?')}x{config.get('height', '?')}")
            print(f"  {name:<22} {size:<12} {desc}")
        print(f"{'─'*60}")
        sys.exit(0)

    # ─── Batch mode ───
    if args.batch:
        batch_path = Path(args.batch)
        if not batch_path.is_file():
            logger.error(f"Batch file not found: {args.batch}")
            sys.exit(1)

        with open(batch_path, "r", encoding="utf-8") as f:
            prompts = json.load(f)

        if not isinstance(prompts, list):
            prompts = [prompts]

        output_dir = args.output or str(batch_path.parent / "generated")
        results = generate_batch(prompts, output_dir, device=args.device, dtype=args.dtype)

        if args.json:
            print(json.dumps(results, indent=2))

        successful = sum(1 for r in results if r.get("success"))
        sys.exit(0 if successful > 0 else 1)

    # ─── Single/multiple generation ───
    if not args.prompt and not args.preset:
        parser.print_help()
        print("\n[ERROR] --prompt, --preset, or --batch is required.")
        sys.exit(1)

    # Resolve preset
    base_config = {}
    if args.preset:
        preset = get_preset(args.preset)
        if not preset:
            available = ", ".join(list_presets())
            logger.error(f"Unknown preset '{args.preset}'. Available: {available}")
            sys.exit(1)
        base_config = preset.copy()
        logger.info(f"Using preset: {args.preset}")

    # CLI args override preset
    prompt = args.prompt or base_config.get("prompt", "")
    if not prompt:
        logger.error("--prompt is required (preset may define a default, but explicit is preferred).")
        sys.exit(1)

    # Resolve size
    if args.size:
        width, height = parse_size(args.size)
    elif "size" in base_config:
        width, height = parse_size(str(base_config["size"]))
    elif "width" in base_config and "height" in base_config:
        width, height = base_config["width"], base_config["height"]
    else:
        width, height = DEFAULT_WIDTH, DEFAULT_HEIGHT

    steps = args.steps if args.steps is not None else base_config.get("steps", DEFAULT_STEPS)
    guidance = args.guidance_scale if args.guidance_scale is not None else base_config.get("guidance_scale", DEFAULT_GUIDANCE)
    negative = args.negative_prompt or base_config.get("negative_prompt")
    prompt_prefix = base_config.get("prompt_prefix", "")
    prompt_suffix = base_config.get("prompt_suffix", "")

    # Build prompts list
    prompts = []
    for i in range(args.count):
        item = {
            "prompt": prompt,
            "prompt_prefix": prompt_prefix,
            "prompt_suffix": prompt_suffix,
            "negative_prompt": negative,
            "width": width,
            "height": height,
            "steps": steps,
            "guidance_scale": guidance,
            "seed": (args.seed + i) if args.seed is not None else None,
        }

        if args.filename and args.count == 1:
            item["filename"] = args.filename
        elif args.count == 1:
            item["filename"] = "generated.png"
        else:
            item["filename"] = f"generated_{i + 1:03d}.png"

        prompts.append(item)

    # Resolve output directory
    if args.output:
        output_path = Path(args.output)
        if args.count == 1 and output_path.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
            # Single file output
            output_dir = str(output_path.parent) or "."
            prompts[0]["filename"] = output_path.name
        else:
            output_dir = str(output_path)
    else:
        output_dir = str(SCRIPT_DIR.parent.parent / "assets" / "generated")

    results = generate_batch(prompts, output_dir, device=args.device, dtype=args.dtype)

    if args.json:
        print(json.dumps(results, indent=2))

    successful = sum(1 for r in results if r.get("success"))
    sys.exit(0 if successful == len(results) else (0 if successful > 0 else 1))


if __name__ == "__main__":
    main()

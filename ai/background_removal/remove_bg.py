#!/usr/bin/env python3
"""
remove_bg.py — ReelNex Background Removal Engine

Remove backgrounds from images and video frames using the rembg library.
Supports single image, batch processing, and video frame-by-frame extraction.

Usage:
  python remove_bg.py --input photo.png --output out.png
  python remove_bg.py --input photo.png --output out.png --bg-color "#1B3A5C"
  python remove_bg.py --input photo.png --output out.png --bg-image bg.jpg
  python remove_bg.py --input ./frames/ --output ./nobg/ --batch
  python remove_bg.py --input video.mp4 --output ./frames_nobg/ --video
  python remove_bg.py --input video.mp4 --output composited.mp4 --video --bg-color "#000000"
"""

import argparse
import os
import sys
import glob
import time
import numpy as np
from pathlib import Path

try:
    from rembg import remove, new_session
    from PIL import Image
    import cv2
except ImportError as e:
    print(f"ERROR: Missing dependency: {e}")
    print("Run: pip install -r requirements_bg.txt")
    sys.exit(1)


# ═══════════════════════════════════════════════════════════════════════════════
# CONSTANTS
# ═══════════════════════════════════════════════════════════════════════════════

SUPPORTED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".tif"}
SUPPORTED_VIDEO_EXTS = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".flv"}
DEFAULT_MODEL = "u2net"  # Options: u2net, u2netp, u2net_human_seg, silueta, isnet-general-use


# ═══════════════════════════════════════════════════════════════════════════════
# UTILITY FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════

def ensure_dir(path):
    """Create output directory if it doesn't exist."""
    dir_path = os.path.dirname(path) if os.path.splitext(path)[1] else path
    if dir_path:
        os.makedirs(dir_path, exist_ok=True)


def parse_color(color_str):
    """Parse hex color string to RGB tuple."""
    color_str = color_str.strip().lstrip("#")
    if len(color_str) == 6:
        return tuple(int(color_str[i:i+2], 16) for i in (0, 2, 4))
    elif len(color_str) == 3:
        return tuple(int(c*2, 16) for c in color_str)
    else:
        raise ValueError(f"Invalid color format: #{color_str}")


def composite_on_color(rgba_image, color_rgb):
    """Composite RGBA image onto solid color background."""
    bg = Image.new("RGBA", rgba_image.size, (*color_rgb, 255))
    bg.paste(rgba_image, mask=rgba_image.split()[3])
    return bg.convert("RGB")


def composite_on_image(rgba_image, bg_image_path):
    """Composite RGBA image onto background image (resized to match)."""
    bg = Image.open(bg_image_path).convert("RGBA")
    bg = bg.resize(rgba_image.size, Image.LANCZOS)
    bg.paste(rgba_image, mask=rgba_image.split()[3])
    return bg.convert("RGB")


def progress_bar(current, total, prefix="Progress", bar_length=40):
    """Print a progress bar."""
    fraction = current / total
    filled = int(bar_length * fraction)
    bar = "█" * filled + "░" * (bar_length - filled)
    percent = fraction * 100
    sys.stdout.write(f"\r{prefix} |{bar}| {percent:.1f}% ({current}/{total})")
    sys.stdout.flush()
    if current == total:
        print()


# ═══════════════════════════════════════════════════════════════════════════════
# SINGLE IMAGE PROCESSING
# ═══════════════════════════════════════════════════════════════════════════════

def remove_background_single(input_path, output_path, session, bg_color=None, bg_image=None, alpha_matting=False):
    """Remove background from a single image."""
    if not os.path.exists(input_path):
        print(f"ERROR: Input file not found: {input_path}")
        return False

    try:
        img = Image.open(input_path).convert("RGBA")
        
        # Remove background
        result = remove(
            img,
            session=session,
            alpha_matting=alpha_matting,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=10,
            alpha_matting_erode_size=10,
        )

        # Apply background compositing
        if bg_image:
            final = composite_on_image(result, bg_image)
            final.save(output_path, quality=95)
        elif bg_color:
            color_rgb = parse_color(bg_color)
            final = composite_on_color(result, color_rgb)
            final.save(output_path, quality=95)
        else:
            # Save as transparent PNG
            if not output_path.lower().endswith(".png"):
                output_path = os.path.splitext(output_path)[0] + ".png"
            result.save(output_path)

        return True

    except Exception as e:
        print(f"ERROR processing {input_path}: {e}")
        return False


# ═══════════════════════════════════════════════════════════════════════════════
# BATCH IMAGE PROCESSING
# ═══════════════════════════════════════════════════════════════════════════════

def remove_background_batch(input_dir, output_dir, session, bg_color=None, bg_image=None, alpha_matting=False):
    """Remove background from all images in a directory."""
    ensure_dir(output_dir)

    # Gather all image files
    image_files = []
    for ext in SUPPORTED_IMAGE_EXTS:
        image_files.extend(glob.glob(os.path.join(input_dir, f"*{ext}")))
        image_files.extend(glob.glob(os.path.join(input_dir, f"*{ext.upper()}")))
    
    image_files = sorted(set(image_files))

    if not image_files:
        print(f"ERROR: No images found in {input_dir}")
        return 0

    print(f"Found {len(image_files)} images to process")
    print(f"Output directory: {output_dir}")
    print()

    success_count = 0
    start_time = time.time()

    for i, img_path in enumerate(image_files):
        filename = os.path.basename(img_path)
        name, _ = os.path.splitext(filename)
        
        if bg_color or bg_image:
            out_ext = ".jpg"
        else:
            out_ext = ".png"
        
        out_path = os.path.join(output_dir, f"{name}_nobg{out_ext}")

        if remove_background_single(img_path, out_path, session, bg_color, bg_image, alpha_matting):
            success_count += 1

        progress_bar(i + 1, len(image_files), prefix="Batch")

    elapsed = time.time() - start_time
    print(f"\nCompleted: {success_count}/{len(image_files)} images in {elapsed:.1f}s")
    return success_count


# ═══════════════════════════════════════════════════════════════════════════════
# VIDEO PROCESSING
# ═══════════════════════════════════════════════════════════════════════════════

def remove_background_video(input_path, output_path, session, bg_color=None, bg_image=None, alpha_matting=False):
    """Remove background from video frame-by-frame."""
    if not os.path.exists(input_path):
        print(f"ERROR: Video file not found: {input_path}")
        return False

    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        print(f"ERROR: Cannot open video: {input_path}")
        return False

    fps = cap.get(cv2.CAP_PROP_FPS)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    print(f"Video: {width}x{height} @ {fps:.1f}fps, {total_frames} frames")
    print(f"Estimated time: ~{total_frames * 0.5:.0f}s (GPU) / ~{total_frames * 2:.0f}s (CPU)")
    print()

    # Determine output mode
    output_is_video = os.path.splitext(output_path)[1].lower() in SUPPORTED_VIDEO_EXTS
    output_is_dir = not output_is_video

    if output_is_dir:
        # Save individual frames
        ensure_dir(output_path)
        frame_dir = output_path
    else:
        # Write output video
        ensure_dir(output_path)
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(output_path, fourcc, fps, (width, height))
        if not writer.isOpened():
            print(f"ERROR: Cannot create output video: {output_path}")
            cap.release()
            return False

    # Load background image once if specified
    bg_img_pil = None
    if bg_image:
        bg_img_pil = Image.open(bg_image).convert("RGBA").resize((width, height), Image.LANCZOS)

    start_time = time.time()
    frame_idx = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        # Convert BGR to RGB PIL Image
        frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        pil_frame = Image.fromarray(frame_rgb).convert("RGBA")

        # Remove background
        result = remove(
            pil_frame,
            session=session,
            alpha_matting=alpha_matting,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=10,
        )

        # Composite
        if bg_img_pil:
            composite = bg_img_pil.copy()
            composite.paste(result, mask=result.split()[3])
            final = composite.convert("RGB")
        elif bg_color:
            color_rgb = parse_color(bg_color)
            final = composite_on_color(result, color_rgb)
        else:
            final = result

        if output_is_dir:
            # Save as PNG frame
            frame_path = os.path.join(frame_dir, f"frame_{frame_idx:06d}.png")
            final.save(frame_path)
        else:
            # Write to video
            if final.mode == "RGBA":
                # If no BG specified, composite on black for video
                final = composite_on_color(final, (0, 0, 0))
            frame_bgr = cv2.cvtColor(np.array(final), cv2.COLOR_RGB2BGR)
            writer.write(frame_bgr)

        frame_idx += 1
        progress_bar(frame_idx, total_frames, prefix="Video BG Removal")

    cap.release()
    if output_is_video and not output_is_dir:
        writer.release()

    elapsed = time.time() - start_time
    fps_actual = frame_idx / elapsed if elapsed > 0 else 0
    print(f"\nProcessed {frame_idx} frames in {elapsed:.1f}s ({fps_actual:.1f} fps)")

    if output_is_video:
        size_mb = os.path.getsize(output_path) / (1024 * 1024)
        print(f"Output: {output_path} ({size_mb:.1f} MB)")

    return True


# ═══════════════════════════════════════════════════════════════════════════════
# CLI ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Background Removal — Remove backgrounds from images/videos",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Single image → transparent PNG
  python remove_bg.py --input avatar.jpg --output avatar_nobg.png

  # Single image → composited on color
  python remove_bg.py --input avatar.jpg --output avatar_blue.png --bg-color "#1B3A5C"

  # Single image → composited on custom background
  python remove_bg.py --input avatar.jpg --output avatar_scene.jpg --bg-image office.jpg

  # Batch process folder
  python remove_bg.py --input ./photos/ --output ./nobg/ --batch

  # Video → frames without background
  python remove_bg.py --input talking.mp4 --output ./frames/ --video

  # Video → re-composited video on green
  python remove_bg.py --input talking.mp4 --output output.mp4 --video --bg-color "#00FF00"
        """
    )

    parser.add_argument("--input", "-i", required=True, help="Input image/video path or directory (for batch)")
    parser.add_argument("--output", "-o", required=True, help="Output path (file or directory)")
    parser.add_argument("--batch", action="store_true", help="Batch process all images in input directory")
    parser.add_argument("--video", action="store_true", help="Process video frame-by-frame")
    parser.add_argument("--bg-color", default=None, help="Background color hex (e.g., '#1B3A5C')")
    parser.add_argument("--bg-image", default=None, help="Background image path for compositing")
    parser.add_argument("--model", default=DEFAULT_MODEL,
                        choices=["u2net", "u2netp", "u2net_human_seg", "silueta", "isnet-general-use"],
                        help="Segmentation model (default: u2net)")
    parser.add_argument("--alpha-matting", action="store_true", help="Enable alpha matting for cleaner edges")
    parser.add_argument("--gpu", action="store_true", help="Force GPU inference (requires onnxruntime-gpu)")

    args = parser.parse_args()

    # ─── Header ───
    print()
    print("═" * 60)
    print("  ReelNex Background Removal Engine")
    print("═" * 60)
    print(f"  Model: {args.model}")
    print(f"  Input: {args.input}")
    print(f"  Output: {args.output}")
    if args.bg_color:
        print(f"  Background: {args.bg_color}")
    elif args.bg_image:
        print(f"  Background: {args.bg_image}")
    else:
        print(f"  Background: Transparent")
    print(f"  Mode: {'Video' if args.video else 'Batch' if args.batch else 'Single'}")
    print(f"  Alpha Matting: {'Yes' if args.alpha_matting else 'No'}")
    print("═" * 60)
    print()

    # ─── Initialize rembg session ───
    print("[1/2] Loading segmentation model...")
    try:
        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"] if args.gpu else ["CPUExecutionProvider"]
        session = new_session(args.model, providers=providers)
        print(f"  Model loaded: {args.model}")
        if args.gpu:
            print("  GPU acceleration: enabled")
    except Exception as e:
        print(f"ERROR: Failed to load model: {e}")
        sys.exit(1)

    # ─── Ensure output directory ───
    ensure_dir(args.output)

    # ─── Process ───
    print("[2/2] Processing...")
    print()

    start = time.time()

    if args.video:
        success = remove_background_video(
            args.input, args.output, session,
            bg_color=args.bg_color, bg_image=args.bg_image,
            alpha_matting=args.alpha_matting
        )
    elif args.batch:
        count = remove_background_batch(
            args.input, args.output, session,
            bg_color=args.bg_color, bg_image=args.bg_image,
            alpha_matting=args.alpha_matting
        )
        success = count > 0
    else:
        success = remove_background_single(
            args.input, args.output, session,
            bg_color=args.bg_color, bg_image=args.bg_image,
            alpha_matting=args.alpha_matting
        )

    elapsed = time.time() - start

    # ─── Summary ───
    print()
    print("═" * 60)
    if success:
        print(f"  ✅ Background removal complete!")
        print(f"  Time: {elapsed:.1f}s")
        if os.path.isfile(args.output):
            size_mb = os.path.getsize(args.output) / (1024 * 1024)
            print(f"  Output: {args.output} ({size_mb:.2f} MB)")
        else:
            print(f"  Output: {args.output}")
    else:
        print(f"  ❌ Processing failed")
    print("═" * 60)
    print()

    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()

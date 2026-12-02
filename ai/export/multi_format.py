"""
ReelNex — Multi-Format Video Exporter
======================================
Export any video to platform-optimized formats using FFmpeg.

Supported output formats:
  - 9:16  (1080x1920) — Instagram Reels, YouTube Shorts, TikTok
  - 16:9  (1920x1080) — YouTube, Vimeo
  - 1:1   (1080x1080) — Instagram Feed, Facebook

Crop strategies:
  - center-crop: crops from center (default for reels)
  - pad-blur: adds blurred padded background (default for square)

Quality presets:
  - fast:     720p, CRF 28, ultrafast
  - standard: 1080p, CRF 23, medium
  - high:     4K (2160p), CRF 18, slow

Usage:
  python multi_format.py --input video.mp4 --format reels
  python multi_format.py --input video.mp4 --format all --quality high
  python multi_format.py --input video.mp4 --format youtube --watermark logo.png
  python multi_format.py --input video.mp4 --format all --batch --output ./exports
"""

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from dataclasses import dataclass, field
from typing import List, Optional, Tuple


# ─── Configuration ─────────────────────────────────────────────────────────────

@dataclass
class FormatSpec:
    """Specification for an output format."""
    name: str
    aspect: str
    width: int
    height: int
    crop_strategy: str  # "center-crop" or "pad-blur"
    suffix: str

    @property
    def ratio(self) -> float:
        return self.width / self.height


FORMATS = {
    "reels": FormatSpec("Reels/Shorts (9:16)", "9:16", 1080, 1920, "center-crop", "_reels"),
    "youtube": FormatSpec("YouTube (16:9)", "16:9", 1920, 1080, "center-crop", "_youtube"),
    "square": FormatSpec("Instagram Feed (1:1)", "1:1", 1080, 1080, "pad-blur", "_square"),
}

QUALITY_PRESETS = {
    "fast": {"scale_factor": 0.667, "crf": 28, "preset": "ultrafast", "label": "720p"},
    "standard": {"scale_factor": 1.0, "crf": 23, "preset": "medium", "label": "1080p"},
    "high": {"scale_factor": 2.0, "crf": 18, "preset": "slow", "label": "4K"},
}


# ─── FFmpeg Helpers ────────────────────────────────────────────────────────────

def find_ffmpeg() -> str:
    """Find FFmpeg binary."""
    # Check local node_modules (Remotion-bundled)
    local_paths = [
        os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "ffmpeg-static", "ffmpeg.exe"),
        os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "ffmpeg-static", "ffmpeg"),
        os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe"),
    ]
    for p in local_paths:
        if os.path.isfile(p):
            return os.path.abspath(p)

    # Check system PATH
    try:
        subprocess.run(["ffmpeg", "-version"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
        return "ffmpeg"
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass

    print("[ERROR] FFmpeg not found. Install FFmpeg or run: npm install ffmpeg-static")
    sys.exit(1)


def find_ffprobe() -> str:
    """Find FFprobe binary."""
    local_paths = [
        os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffprobe.exe"),
    ]
    for p in local_paths:
        if os.path.isfile(p):
            return os.path.abspath(p)
    return "ffprobe"


def get_video_info(input_path: str) -> dict:
    """Get video dimensions, duration, and codec info using FFprobe."""
    ffprobe = find_ffprobe()
    cmd = [
        ffprobe, "-v", "quiet",
        "-print_format", "json",
        "-show_format", "-show_streams",
        input_path
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, check=True)
        data = json.loads(result.stdout)
    except (subprocess.CalledProcessError, json.JSONDecodeError, FileNotFoundError):
        # Fallback: use FFmpeg to get info
        return {"width": 1920, "height": 1080, "duration": 0, "fps": 30}

    video_stream = None
    for stream in data.get("streams", []):
        if stream.get("codec_type") == "video":
            video_stream = stream
            break

    if not video_stream:
        return {"width": 1920, "height": 1080, "duration": 0, "fps": 30}

    fps_str = video_stream.get("r_frame_rate", "30/1")
    try:
        num, den = fps_str.split("/")
        fps = float(num) / float(den)
    except (ValueError, ZeroDivisionError):
        fps = 30.0

    return {
        "width": int(video_stream.get("width", 1920)),
        "height": int(video_stream.get("height", 1080)),
        "duration": float(data.get("format", {}).get("duration", 0)),
        "fps": fps,
        "codec": video_stream.get("codec_name", "unknown"),
    }


# ─── Export Engine ─────────────────────────────────────────────────────────────

def build_center_crop_filter(
    src_w: int, src_h: int,
    dst_w: int, dst_h: int
) -> str:
    """Build FFmpeg filter for center-crop to target aspect ratio."""
    src_ratio = src_w / src_h
    dst_ratio = dst_w / dst_h

    if src_ratio > dst_ratio:
        # Source is wider → crop width
        crop_h = src_h
        crop_w = int(src_h * dst_ratio)
    else:
        # Source is taller → crop height
        crop_w = src_w
        crop_h = int(src_w / dst_ratio)

    filter_str = (
        f"crop={crop_w}:{crop_h}:(iw-{crop_w})/2:(ih-{crop_h})/2,"
        f"scale={dst_w}:{dst_h}:flags=lanczos"
    )
    return filter_str


def build_pad_blur_filter(
    src_w: int, src_h: int,
    dst_w: int, dst_h: int
) -> str:
    """Build FFmpeg filter for blurred background + centered video (letterbox-style)."""
    # Background: scale source to fill, then blur heavily
    # Foreground: scale source to fit within frame
    src_ratio = src_w / src_h
    dst_ratio = dst_w / dst_h

    if src_ratio > dst_ratio:
        # Fit by width
        fit_w = dst_w
        fit_h = int(dst_w / src_ratio)
    else:
        # Fit by height
        fit_h = dst_h
        fit_w = int(dst_h * src_ratio)

    # Make dimensions even
    fit_w = fit_w - (fit_w % 2)
    fit_h = fit_h - (fit_h % 2)

    # Complex filter: background (blurred, scaled to fill) + foreground (fit, centered)
    filter_str = (
        f"split[bg][fg];"
        f"[bg]scale={dst_w}:{dst_h}:force_original_aspect_ratio=increase,"
        f"crop={dst_w}:{dst_h},boxblur=25:10[bgout];"
        f"[fg]scale={fit_w}:{fit_h}:flags=lanczos[fgout];"
        f"[bgout][fgout]overlay=(W-w)/2:(H-h)/2"
    )
    return filter_str


def build_watermark_filter(
    watermark_path: str,
    position: str = "bottom-right",
    opacity: float = 0.6,
    size_percent: float = 0.12
) -> str:
    """Build FFmpeg overlay filter for watermark/logo."""
    # Scale watermark to percentage of output width
    wm_scale = f"scale=iw*{size_percent}:-1"

    # Position mapping
    positions = {
        "top-left": "x=20:y=20",
        "top-right": "x=W-w-20:y=20",
        "bottom-left": "x=20:y=H-h-20",
        "bottom-right": "x=W-w-20:y=H-h-20",
        "center": "x=(W-w)/2:y=(H-h)/2",
    }
    pos = positions.get(position, positions["bottom-right"])

    # Apply opacity via colorchannelmixer
    filter_str = (
        f"[wm]format=rgba,{wm_scale},"
        f"colorchannelmixer=aa={opacity}[wm_ready];"
        f"[base][wm_ready]overlay={pos}"
    )
    return filter_str


def export_single_format(
    input_path: str,
    output_path: str,
    fmt: FormatSpec,
    quality: str = "standard",
    watermark_path: Optional[str] = None,
    watermark_position: str = "bottom-right",
    watermark_opacity: float = 0.6,
    crop_strategy: Optional[str] = None,
) -> dict:
    """Export video to a single format."""
    ffmpeg = find_ffmpeg()
    q = QUALITY_PRESETS[quality]
    info = get_video_info(input_path)

    src_w, src_h = info["width"], info["height"]

    # Apply quality scale factor
    dst_w = int(fmt.width * q["scale_factor"])
    dst_h = int(fmt.height * q["scale_factor"])
    # Ensure even dimensions
    dst_w = dst_w - (dst_w % 2)
    dst_h = dst_h - (dst_h % 2)

    strategy = crop_strategy or fmt.crop_strategy

    # Build video filter
    if strategy == "pad-blur":
        vf = build_pad_blur_filter(src_w, src_h, dst_w, dst_h)
        use_complex = True
    else:
        vf = build_center_crop_filter(src_w, src_h, dst_w, dst_h)
        use_complex = False

    # Build FFmpeg command
    cmd = [ffmpeg, "-y", "-i", input_path]

    if watermark_path and os.path.isfile(watermark_path):
        cmd.extend(["-i", watermark_path])

        if use_complex:
            # pad-blur already uses split, need to chain watermark
            wm_filter = build_watermark_filter(watermark_path, watermark_position, watermark_opacity)
            # Rebuild: input[0] → pad-blur → [base]; input[1] → wm processing → overlay
            full_filter = (
                f"[0:v]{vf}[base];"
                f"[1:v]format=rgba,scale=iw*0.12:-1,"
                f"colorchannelmixer=aa={watermark_opacity}[wm_ready];"
                f"[base][wm_ready]overlay="
                f"{'W-w-20:H-h-20' if watermark_position == 'bottom-right' else '20:20'}"
            )
        else:
            # center-crop: simple filter + watermark overlay
            positions_xy = {
                "top-left": "20:20",
                "top-right": "W-w-20:20",
                "bottom-left": "20:H-h-20",
                "bottom-right": "W-w-20:H-h-20",
                "center": "(W-w)/2:(H-h)/2",
            }
            pos_xy = positions_xy.get(watermark_position, "W-w-20:H-h-20")
            full_filter = (
                f"[0:v]{vf}[base];"
                f"[1:v]format=rgba,scale=iw*0.12:-1,"
                f"colorchannelmixer=aa={watermark_opacity}[wm_ready];"
                f"[base][wm_ready]overlay={pos_xy}"
            )

        cmd.extend(["-filter_complex", full_filter])
    else:
        if use_complex:
            cmd.extend(["-filter_complex", f"[0:v]{vf}"])
        else:
            cmd.extend(["-vf", vf])

    # Output encoding settings
    cmd.extend([
        "-c:v", "libx264",
        "-crf", str(q["crf"]),
        "-preset", q["preset"],
        "-profile:v", "high",
        "-level", "4.2",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "192k",
        "-ar", "48000",
        "-movflags", "+faststart",
        output_path
    ])

    start_time = time.time()
    print(f"  [ENCODE] {fmt.name} @ {dst_w}x{dst_h} ({q['label']}, CRF {q['crf']})")
    print(f"  [STRATEGY] {strategy}")

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=3600  # 1 hour max
        )
        elapsed = time.time() - start_time

        if result.returncode != 0:
            error_msg = result.stderr[-500:] if result.stderr else "Unknown error"
            print(f"  [FAILED] {error_msg}")
            return {
                "success": False,
                "format": fmt.name,
                "error": error_msg,
                "elapsed": elapsed
            }

        file_size = os.path.getsize(output_path) if os.path.exists(output_path) else 0
        print(f"  [DONE] {elapsed:.1f}s | {file_size / (1024*1024):.1f} MB → {output_path}")

        return {
            "success": True,
            "format": fmt.name,
            "output": output_path,
            "dimensions": f"{dst_w}x{dst_h}",
            "file_size_mb": round(file_size / (1024*1024), 2),
            "elapsed_seconds": round(elapsed, 2),
        }

    except subprocess.TimeoutExpired:
        print(f"  [TIMEOUT] Export took too long (>1h)")
        return {"success": False, "format": fmt.name, "error": "Timeout"}
    except Exception as e:
        print(f"  [ERROR] {str(e)}")
        return {"success": False, "format": fmt.name, "error": str(e)}


def batch_export(
    input_path: str,
    output_dir: str,
    formats: List[str],
    quality: str = "standard",
    watermark_path: Optional[str] = None,
    watermark_position: str = "bottom-right",
    watermark_opacity: float = 0.6,
    crop_strategy: Optional[str] = None,
) -> List[dict]:
    """Export video to multiple formats in one batch."""
    os.makedirs(output_dir, exist_ok=True)

    input_name = Path(input_path).stem
    results = []

    print(f"\n{'='*60}")
    print(f"  ReelNex Multi-Format Exporter")
    print(f"{'='*60}")
    print(f"  Input:   {input_path}")
    print(f"  Output:  {output_dir}")
    print(f"  Quality: {quality} ({QUALITY_PRESETS[quality]['label']})")
    print(f"  Formats: {', '.join(formats)}")
    if watermark_path:
        print(f"  Watermark: {watermark_path} ({watermark_position}, {int(watermark_opacity*100)}%)")
    print(f"{'='*60}\n")

    total_start = time.time()

    for i, fmt_key in enumerate(formats, 1):
        if fmt_key not in FORMATS:
            print(f"[{i}/{len(formats)}] Skipping unknown format: {fmt_key}")
            results.append({"success": False, "format": fmt_key, "error": "Unknown format"})
            continue

        fmt = FORMATS[fmt_key]
        output_path = os.path.join(output_dir, f"{input_name}{fmt.suffix}.mp4")

        print(f"\n[{i}/{len(formats)}] Exporting: {fmt.name}")
        print(f"  {'─'*50}")

        result = export_single_format(
            input_path=input_path,
            output_path=output_path,
            fmt=fmt,
            quality=quality,
            watermark_path=watermark_path,
            watermark_position=watermark_position,
            watermark_opacity=watermark_opacity,
            crop_strategy=crop_strategy,
        )
        results.append(result)

    total_elapsed = time.time() - total_start
    successful = sum(1 for r in results if r.get("success"))

    print(f"\n{'='*60}")
    print(f"  BATCH COMPLETE")
    print(f"  {successful}/{len(results)} exports successful")
    print(f"  Total time: {total_elapsed:.1f}s")
    print(f"{'='*60}\n")

    # Save manifest
    manifest = {
        "input": input_path,
        "quality": quality,
        "exports": results,
        "total_elapsed_seconds": round(total_elapsed, 2),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    manifest_path = os.path.join(output_dir, f"{input_name}_export_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"  Manifest: {manifest_path}")

    return results


# ─── CLI ───────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Multi-Format Video Exporter",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python multi_format.py --input video.mp4 --format reels
  python multi_format.py --input video.mp4 --format youtube --quality high
  python multi_format.py --input video.mp4 --format all --watermark logo.png
  python multi_format.py --input video.mp4 --format reels square --crop pad-blur
  python multi_format.py --input video.mp4 --format all --batch --output ./exports
        """
    )

    parser.add_argument("--input", "-i", required=True, help="Input video file path")
    parser.add_argument(
        "--format", "-f", nargs="+", default=["all"],
        choices=["reels", "youtube", "square", "all"],
        help="Output format(s). Use 'all' for batch export (default: all)"
    )
    parser.add_argument(
        "--quality", "-q", default="standard",
        choices=["fast", "standard", "high"],
        help="Quality preset (default: standard)"
    )
    parser.add_argument("--output", "-o", default=None, help="Output directory (default: ./exports)")
    parser.add_argument("--watermark", "-w", default=None, help="Path to watermark/logo image (PNG with transparency)")
    parser.add_argument(
        "--watermark-position", default="bottom-right",
        choices=["top-left", "top-right", "bottom-left", "bottom-right", "center"],
        help="Watermark position (default: bottom-right)"
    )
    parser.add_argument("--watermark-opacity", type=float, default=0.6, help="Watermark opacity 0.0-1.0 (default: 0.6)")
    parser.add_argument(
        "--crop", default=None,
        choices=["center-crop", "pad-blur"],
        help="Override crop strategy for all formats"
    )
    parser.add_argument("--batch", action="store_true", help="Export all formats in one run (same as --format all)")
    parser.add_argument("--info", action="store_true", help="Show input video info and exit")

    args = parser.parse_args()

    # Validate input
    if not os.path.isfile(args.input):
        print(f"[ERROR] Input file not found: {args.input}")
        sys.exit(1)

    # Info mode
    if args.info:
        info = get_video_info(args.input)
        print(f"\nVideo Info: {args.input}")
        print(f"  Resolution: {info['width']}x{info['height']}")
        print(f"  Duration:   {info['duration']:.2f}s")
        print(f"  FPS:        {info['fps']:.2f}")
        print(f"  Codec:      {info.get('codec', 'unknown')}")
        sys.exit(0)

    # Determine output directory
    output_dir = args.output or os.path.join(os.path.dirname(args.input), "exports")
    os.makedirs(output_dir, exist_ok=True)

    # Determine formats
    formats = args.format
    if "all" in formats or args.batch:
        formats = ["reels", "youtube", "square"]

    # Run export
    results = batch_export(
        input_path=args.input,
        output_dir=output_dir,
        formats=formats,
        quality=args.quality,
        watermark_path=args.watermark,
        watermark_position=args.watermark_position,
        watermark_opacity=args.watermark_opacity,
        crop_strategy=args.crop,
    )

    # Exit code based on success
    if all(r.get("success") for r in results):
        sys.exit(0)
    elif any(r.get("success") for r in results):
        sys.exit(0)  # Partial success is still OK
    else:
        sys.exit(1)


if __name__ == "__main__":
    main()

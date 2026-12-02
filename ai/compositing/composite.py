#!/usr/bin/env python3
"""
composite.py — ReelNex Video Compositing Engine

Composites multiple video/image layers using FFmpeg filters:
overlay, drawtext, pad, hstack, picture-in-picture.

Usage:
  python composite.py overlay --fg avatar_nobg.mp4 --bg background.mp4 --output final.mp4
  python composite.py lower-third --input video.mp4 --name "John Doe" --title "CEO" --output final.mp4
  python composite.py text --input video.mp4 --text "Subscribe!" --position top-right --output final.mp4
  python composite.py pip --main main.mp4 --pip avatar.mp4 --corner bottom-right --output final.mp4
  python composite.py split --left video1.mp4 --right video2.mp4 --output split.mp4
"""

import argparse
import os
import sys
import subprocess
import shutil
import time
import json
from pathlib import Path

try:
    import cv2
    import numpy as np
except ImportError as e:
    print(f"ERROR: Missing dependency: {e}")
    sys.exit(1)


# ═══════════════════════════════════════════════════════════════════════════════
# CONSTANTS
# ═══════════════════════════════════════════════════════════════════════════════

FFMPEG_BIN = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE_BIN = shutil.which("ffprobe") or "ffprobe"

# Default styling
DEFAULT_FONT = "Arial"
DEFAULT_FONT_SIZE = 48
DEFAULT_FONT_COLOR = "white"
DEFAULT_BG_COLOR = "#1B3A5C"
DEFAULT_LOWER_THIRD_HEIGHT = 120
DEFAULT_PIP_SIZE = 0.25  # 25% of main video

# Output defaults
DEFAULT_WIDTH = 1080
DEFAULT_HEIGHT = 1920
DEFAULT_FPS = 30


# ═══════════════════════════════════════════════════════════════════════════════
# UTILITY FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════

def ensure_dir(path):
    """Create output directory if it doesn't exist."""
    dir_path = os.path.dirname(path)
    if dir_path:
        os.makedirs(dir_path, exist_ok=True)


def run_cmd(cmd, desc=""):
    """Run a subprocess command with error handling."""
    if desc:
        print(f"  → {desc}")

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=3600,
        )
        if result.returncode != 0:
            print(f"  ERROR: Command failed (exit code {result.returncode})")
            if result.stderr:
                lines = result.stderr.strip().split("\n")
                for line in lines[-8:]:
                    print(f"    {line}")
            return False
        return True
    except subprocess.TimeoutExpired:
        print("  ERROR: Command timed out (1 hour)")
        return False
    except FileNotFoundError:
        print(f"  ERROR: Command not found: {cmd[0]}")
        return False


def get_video_info(input_path):
    """Get video metadata using ffprobe."""
    cmd = [
        FFPROBE_BIN, "-v", "quiet",
        "-print_format", "json",
        "-show_format", "-show_streams",
        input_path
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode != 0:
            return None
        data = json.loads(result.stdout)

        video_stream = None
        for stream in data.get("streams", []):
            if stream.get("codec_type") == "video":
                video_stream = stream
                break

        if not video_stream:
            return None

        fps_parts = video_stream.get("r_frame_rate", "30/1").split("/")
        fps = float(fps_parts[0]) / float(fps_parts[1]) if len(fps_parts) == 2 else 30.0

        return {
            "width": int(video_stream.get("width", 1920)),
            "height": int(video_stream.get("height", 1080)),
            "fps": fps,
            "duration": float(data.get("format", {}).get("duration", 0)),
            "codec": video_stream.get("codec_name", "unknown"),
        }
    except Exception:
        return None


def escape_ffmpeg_text(text):
    """Escape special characters for FFmpeg drawtext filter."""
    # FFmpeg drawtext requires escaping: ' : \ and certain others
    text = text.replace("\\", "\\\\\\\\")
    text = text.replace(":", "\\:")
    text = text.replace("'", "\\'")
    text = text.replace("%", "%%")
    return text


# ═══════════════════════════════════════════════════════════════════════════════
# OVERLAY: Layer foreground (no BG) on custom background
# ═══════════════════════════════════════════════════════════════════════════════

def composite_overlay(fg_path, bg_path, output_path,
                      fg_scale=1.0, position="center",
                      output_width=DEFAULT_WIDTH, output_height=DEFAULT_HEIGHT):
    """
    Overlay a foreground video/image (with transparency or chroma key)
    on a background video/image/color.
    """
    if not os.path.exists(fg_path):
        print(f"ERROR: Foreground not found: {fg_path}")
        return False

    # Determine if background is a color or file
    bg_is_color = bg_path.startswith("#") or bg_path.startswith("0x")

    if not bg_is_color and not os.path.exists(bg_path):
        print(f"ERROR: Background not found: {bg_path}")
        return False

    # Calculate position
    if position == "center":
        overlay_x = "(W-w)/2"
        overlay_y = "(H-h)/2"
    elif position == "bottom-center":
        overlay_x = "(W-w)/2"
        overlay_y = "H-h-50"
    elif position == "top-center":
        overlay_x = "(W-w)/2"
        overlay_y = "50"
    else:
        overlay_x = "(W-w)/2"
        overlay_y = "(H-h)/2"

    if bg_is_color:
        # Use color as background
        color = bg_path.lstrip("#")
        filter_complex = (
            f"color=c=0x{color}:s={output_width}x{output_height}:d=999[bg];"
            f"[0:v]scale={int(output_width * fg_scale)}:-1[fg];"
            f"[bg][fg]overlay={overlay_x}:{overlay_y}:shortest=1"
        )
        cmd = [
            FFMPEG_BIN, "-y",
            "-i", fg_path,
            "-filter_complex", filter_complex,
            "-c:v", "libx264", "-preset", "fast", "-crf", "18",
            "-map", "0:a?",
            "-c:a", "aac", "-b:a", "128k",
            "-movflags", "+faststart",
            "-shortest",
            output_path
        ]
    else:
        # Use video/image as background
        filter_complex = (
            f"[1:v]scale={output_width}:{output_height}:force_original_aspect_ratio=increase,"
            f"crop={output_width}:{output_height}[bg];"
            f"[0:v]scale={int(output_width * fg_scale)}:-1[fg];"
            f"[bg][fg]overlay={overlay_x}:{overlay_y}:shortest=1"
        )
        cmd = [
            FFMPEG_BIN, "-y",
            "-i", fg_path,
            "-i", bg_path,
            "-filter_complex", filter_complex,
            "-c:v", "libx264", "-preset", "fast", "-crf", "18",
            "-map", "0:a?",
            "-c:a", "aac", "-b:a", "128k",
            "-movflags", "+faststart",
            "-shortest",
            output_path
        ]

    return run_cmd(cmd, f"Overlay composite ({position})")


# ═══════════════════════════════════════════════════════════════════════════════
# LOWER THIRD: Name bar overlay
# ═══════════════════════════════════════════════════════════════════════════════

def composite_lower_third(input_path, output_path, name, title="",
                          bar_color="0x1B3A5CCC", text_color="white",
                          font=DEFAULT_FONT, font_size=DEFAULT_FONT_SIZE,
                          bar_height=DEFAULT_LOWER_THIRD_HEIGHT,
                          start_time=0, end_time=None, animate=True):
    """
    Add a lower-third name bar to video.
    Supports fade-in/out animation.
    """
    if not os.path.exists(input_path):
        print(f"ERROR: Input not found: {input_path}")
        return False

    info = get_video_info(input_path)
    if not info:
        print("ERROR: Cannot read video info")
        return False

    w = info["width"]
    h = info["height"]
    duration = info["duration"]

    if end_time is None:
        end_time = min(start_time + 5, duration)

    # Build filter
    name_escaped = escape_ffmpeg_text(name)
    title_escaped = escape_ffmpeg_text(title) if title else ""

    # Semi-transparent bar
    bar_y = h - bar_height - 80

    # Animation: enable between start_time and end_time with fade
    enable_expr = f"between(t,{start_time},{end_time})"

    if animate:
        # Fade in over 0.5s, fade out over 0.5s
        fade_in = f"if(lt(t-{start_time},0.5),(t-{start_time})/0.5,1)"
        fade_out = f"if(gt(t,{end_time}-0.5),({end_time}-t)/0.5,1)"
        alpha_expr = f"min({fade_in},{fade_out})"
    else:
        alpha_expr = "1"

    # Draw semi-transparent background box + text
    filters = []

    # Background bar (drawbox)
    filters.append(
        f"drawbox=x=40:y={bar_y}:w={w-80}:h={bar_height}:"
        f"color={bar_color}:t=fill:"
        f"enable='{enable_expr}'"
    )

    # Name text
    filters.append(
        f"drawtext=text='{name_escaped}':"
        f"fontfile='':"
        f"fontsize={font_size}:"
        f"fontcolor={text_color}:"
        f"x=70:y={bar_y + 15}:"
        f"enable='{enable_expr}'"
    )

    # Title text (smaller, below name)
    if title:
        filters.append(
            f"drawtext=text='{title_escaped}':"
            f"fontfile='':"
            f"fontsize={int(font_size * 0.7)}:"
            f"fontcolor={text_color}@0.8:"
            f"x=70:y={bar_y + 15 + font_size + 5}:"
            f"enable='{enable_expr}'"
        )

    filter_str = ",".join(filters)

    cmd = [
        FFMPEG_BIN, "-y",
        "-i", input_path,
        "-filter:v", filter_str,
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-c:a", "copy",
        "-movflags", "+faststart",
        output_path
    ]

    return run_cmd(cmd, f"Lower third: \"{name}\" ({start_time}s—{end_time}s)")


# ═══════════════════════════════════════════════════════════════════════════════
# TEXT OVERLAY: At specified positions
# ═══════════════════════════════════════════════════════════════════════════════

def composite_text(input_path, output_path, text,
                   position="bottom-center", font_size=DEFAULT_FONT_SIZE,
                   font_color="white", bg_opacity=0.5,
                   start_time=0, end_time=None):
    """Add text overlay at specified position."""
    if not os.path.exists(input_path):
        print(f"ERROR: Input not found: {input_path}")
        return False

    info = get_video_info(input_path)
    if not info:
        print("ERROR: Cannot read video info")
        return False

    if end_time is None:
        end_time = info["duration"]

    text_escaped = escape_ffmpeg_text(text)

    # Position mappings
    positions = {
        "top-left": ("50", "50"),
        "top-center": ("(w-text_w)/2", "50"),
        "top-right": ("w-text_w-50", "50"),
        "center": ("(w-text_w)/2", "(h-text_h)/2"),
        "bottom-left": ("50", "h-text_h-80"),
        "bottom-center": ("(w-text_w)/2", "h-text_h-80"),
        "bottom-right": ("w-text_w-50", "h-text_h-80"),
    }

    x_expr, y_expr = positions.get(position, positions["bottom-center"])
    enable_expr = f"between(t,{start_time},{end_time})"

    filter_str = (
        f"drawtext=text='{text_escaped}':"
        f"fontsize={font_size}:"
        f"fontcolor={font_color}:"
        f"x={x_expr}:y={y_expr}:"
        f"box=1:boxcolor=black@{bg_opacity}:boxborderw=15:"
        f"enable='{enable_expr}'"
    )

    cmd = [
        FFMPEG_BIN, "-y",
        "-i", input_path,
        "-filter:v", filter_str,
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-c:a", "copy",
        "-movflags", "+faststart",
        output_path
    ]

    return run_cmd(cmd, f"Text overlay: \"{text}\" at {position}")


# ═══════════════════════════════════════════════════════════════════════════════
# PICTURE-IN-PICTURE: Small avatar corner
# ═══════════════════════════════════════════════════════════════════════════════

def composite_pip(main_path, pip_path, output_path,
                  corner="bottom-right", pip_scale=DEFAULT_PIP_SIZE,
                  margin=30, border_width=3, border_color="white",
                  shape="rect"):
    """
    Picture-in-picture: overlay small video in corner of main video.
    """
    if not os.path.exists(main_path):
        print(f"ERROR: Main video not found: {main_path}")
        return False
    if not os.path.exists(pip_path):
        print(f"ERROR: PiP video not found: {pip_path}")
        return False

    info = get_video_info(main_path)
    if not info:
        print("ERROR: Cannot read main video info")
        return False

    w = info["width"]
    h = info["height"]
    pip_w = int(w * pip_scale)
    pip_h = int(h * pip_scale)

    # Corner positions
    corners = {
        "top-left": (f"{margin}", f"{margin}"),
        "top-right": (f"W-w-{margin}", f"{margin}"),
        "bottom-left": (f"{margin}", f"H-h-{margin}"),
        "bottom-right": (f"W-w-{margin}", f"H-h-{margin}"),
    }
    x_expr, y_expr = corners.get(corner, corners["bottom-right"])

    # Build filter: scale PiP, add border, overlay
    if shape == "circle":
        # Circular PiP with mask
        filter_complex = (
            f"[1:v]scale={pip_w}:{pip_h}:force_original_aspect_ratio=decrease,"
            f"pad={pip_w}:{pip_h}:(ow-iw)/2:(oh-ih)/2:color=black@0,"
            f"format=yuva420p,"
            f"geq=lum='lum(X,Y)':a='if(gt(pow(X-{pip_w//2},2)+pow(Y-{pip_h//2},2),pow({pip_w//2}-{border_width},2)),0,255)'"
            f"[pip];"
            f"[0:v][pip]overlay={x_expr}:{y_expr}:shortest=1"
        )
    else:
        # Rectangle PiP with border
        filter_complex = (
            f"[1:v]scale={pip_w}:{pip_h}:force_original_aspect_ratio=decrease,"
            f"pad={pip_w}:{pip_h}:(ow-iw)/2:(oh-ih)/2:color=black,"
            f"drawbox=x=0:y=0:w={pip_w}:h={pip_h}:color={border_color}:t={border_width}"
            f"[pip];"
            f"[0:v][pip]overlay={x_expr}:{y_expr}:shortest=1"
        )

    cmd = [
        FFMPEG_BIN, "-y",
        "-i", main_path,
        "-i", pip_path,
        "-filter_complex", filter_complex,
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-map", "0:a?",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        "-shortest",
        output_path
    ]

    return run_cmd(cmd, f"Picture-in-Picture ({corner}, {int(pip_scale*100)}%)")


# ═══════════════════════════════════════════════════════════════════════════════
# SPLIT SCREEN: Two videos side by side
# ═══════════════════════════════════════════════════════════════════════════════

def composite_split(left_path, right_path, output_path,
                    orientation="horizontal",
                    output_width=DEFAULT_WIDTH, output_height=DEFAULT_HEIGHT,
                    gap=4, gap_color="black"):
    """
    Split screen: two videos side by side (horizontal) or stacked (vertical).
    """
    if not os.path.exists(left_path):
        print(f"ERROR: Left/top video not found: {left_path}")
        return False
    if not os.path.exists(right_path):
        print(f"ERROR: Right/bottom video not found: {right_path}")
        return False

    if orientation == "horizontal":
        # Side by side
        half_w = (output_width - gap) // 2
        filter_complex = (
            f"[0:v]scale={half_w}:{output_height}:force_original_aspect_ratio=decrease,"
            f"pad={half_w}:{output_height}:(ow-iw)/2:(oh-ih)/2:color=black[left];"
            f"[1:v]scale={half_w}:{output_height}:force_original_aspect_ratio=decrease,"
            f"pad={half_w}:{output_height}:(ow-iw)/2:(oh-ih)/2:color=black[right];"
            f"[left][right]hstack=inputs=2"
        )
        # Adjust output width to account for hstack
        effective_width = half_w * 2
    else:
        # Stacked (vertical)
        half_h = (output_height - gap) // 2
        filter_complex = (
            f"[0:v]scale={output_width}:{half_h}:force_original_aspect_ratio=decrease,"
            f"pad={output_width}:{half_h}:(ow-iw)/2:(oh-ih)/2:color=black[top];"
            f"[1:v]scale={output_width}:{half_h}:force_original_aspect_ratio=decrease,"
            f"pad={output_width}:{half_h}:(ow-iw)/2:(oh-ih)/2:color=black[bottom];"
            f"[top][bottom]vstack=inputs=2"
        )

    cmd = [
        FFMPEG_BIN, "-y",
        "-i", left_path,
        "-i", right_path,
        "-filter_complex", filter_complex,
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-map", "0:a?",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        "-shortest",
        output_path
    ]

    return run_cmd(cmd, f"Split screen ({orientation})")


# ═══════════════════════════════════════════════════════════════════════════════
# CLI ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Video Compositing Engine",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Commands:
  overlay      Layer foreground (no BG) on custom background
  lower-third  Add animated name bar
  text         Add text overlay at position
  pip          Picture-in-picture (small in corner)
  split        Split screen (2 videos side by side)

Examples:
  python composite.py overlay --fg avatar_nobg.mp4 --bg "#1B3A5C" --output final.mp4
  python composite.py overlay --fg avatar_nobg.mp4 --bg office_bg.mp4 --output final.mp4
  python composite.py lower-third --input video.mp4 --name "Bala" --title "Founder" --output final.mp4
  python composite.py text --input video.mp4 --text "Subscribe!" --position top-right --output final.mp4
  python composite.py pip --main gameplay.mp4 --pip facecam.mp4 --corner bottom-right --output final.mp4
  python composite.py split --left cam1.mp4 --right cam2.mp4 --output split.mp4
        """
    )

    subparsers = parser.add_subparsers(dest="command", help="Compositing command")

    # ─── Overlay subcommand ───
    overlay_parser = subparsers.add_parser("overlay", help="Layer foreground on background")
    overlay_parser.add_argument("--fg", required=True, help="Foreground video/image (transparent/no BG)")
    overlay_parser.add_argument("--bg", required=True, help="Background: video/image path or hex color (#1B3A5C)")
    overlay_parser.add_argument("--output", "-o", required=True, help="Output video path")
    overlay_parser.add_argument("--fg-scale", type=float, default=1.0, help="Foreground scale (0.5-2.0)")
    overlay_parser.add_argument("--position", default="center",
                                choices=["center", "bottom-center", "top-center"],
                                help="Foreground position")
    overlay_parser.add_argument("--width", type=int, default=DEFAULT_WIDTH)
    overlay_parser.add_argument("--height", type=int, default=DEFAULT_HEIGHT)

    # ─── Lower-third subcommand ───
    lt_parser = subparsers.add_parser("lower-third", help="Add name bar overlay")
    lt_parser.add_argument("--input", "-i", required=True, help="Input video")
    lt_parser.add_argument("--output", "-o", required=True, help="Output video")
    lt_parser.add_argument("--name", required=True, help="Name to display")
    lt_parser.add_argument("--title", default="", help="Title/subtitle below name")
    lt_parser.add_argument("--bar-color", default="0x1B3A5CCC", help="Bar background color (with alpha)")
    lt_parser.add_argument("--text-color", default="white", help="Text color")
    lt_parser.add_argument("--font-size", type=int, default=DEFAULT_FONT_SIZE)
    lt_parser.add_argument("--start", type=float, default=0, help="Start time (seconds)")
    lt_parser.add_argument("--end", type=float, default=None, help="End time (seconds)")
    lt_parser.add_argument("--no-animate", action="store_true", help="Disable fade animation")

    # ─── Text subcommand ───
    text_parser = subparsers.add_parser("text", help="Add text overlay")
    text_parser.add_argument("--input", "-i", required=True, help="Input video")
    text_parser.add_argument("--output", "-o", required=True, help="Output video")
    text_parser.add_argument("--text", required=True, help="Text to overlay")
    text_parser.add_argument("--position", default="bottom-center",
                             choices=["top-left", "top-center", "top-right",
                                      "center", "bottom-left", "bottom-center", "bottom-right"])
    text_parser.add_argument("--font-size", type=int, default=DEFAULT_FONT_SIZE)
    text_parser.add_argument("--font-color", default="white")
    text_parser.add_argument("--bg-opacity", type=float, default=0.5, help="Text box background opacity")
    text_parser.add_argument("--start", type=float, default=0)
    text_parser.add_argument("--end", type=float, default=None)

    # ─── PiP subcommand ───
    pip_parser = subparsers.add_parser("pip", help="Picture-in-picture")
    pip_parser.add_argument("--main", required=True, help="Main/background video")
    pip_parser.add_argument("--pip", required=True, help="PiP overlay video")
    pip_parser.add_argument("--output", "-o", required=True, help="Output video")
    pip_parser.add_argument("--corner", default="bottom-right",
                            choices=["top-left", "top-right", "bottom-left", "bottom-right"])
    pip_parser.add_argument("--pip-scale", type=float, default=DEFAULT_PIP_SIZE,
                            help="PiP size as fraction of main (0.1-0.5)")
    pip_parser.add_argument("--margin", type=int, default=30, help="Margin from edge (pixels)")
    pip_parser.add_argument("--border", type=int, default=3, help="Border width (pixels)")
    pip_parser.add_argument("--border-color", default="white")
    pip_parser.add_argument("--shape", default="rect", choices=["rect", "circle"])

    # ─── Split subcommand ───
    split_parser = subparsers.add_parser("split", help="Split screen")
    split_parser.add_argument("--left", required=True, help="Left/top video")
    split_parser.add_argument("--right", required=True, help="Right/bottom video")
    split_parser.add_argument("--output", "-o", required=True, help="Output video")
    split_parser.add_argument("--orientation", default="horizontal",
                              choices=["horizontal", "vertical"])
    split_parser.add_argument("--width", type=int, default=DEFAULT_WIDTH)
    split_parser.add_argument("--height", type=int, default=DEFAULT_HEIGHT)
    split_parser.add_argument("--gap", type=int, default=4, help="Gap between videos (pixels)")

    args = parser.parse_args()

    if not args.command:
        parser.print_help()
        sys.exit(1)

    # ─── Header ───
    print()
    print("═" * 60)
    print("  ReelNex Video Compositing Engine")
    print("═" * 60)
    print(f"  Command: {args.command}")
    print(f"  Output: {args.output}")
    print("═" * 60)
    print()

    # ─── Check FFmpeg ───
    if not shutil.which("ffmpeg"):
        print("ERROR: FFmpeg not found in PATH. Install FFmpeg first.")
        sys.exit(1)

    # ─── Ensure output dir ───
    ensure_dir(args.output)

    # ─── Execute command ───
    start = time.time()

    if args.command == "overlay":
        success = composite_overlay(
            args.fg, args.bg, args.output,
            fg_scale=args.fg_scale,
            position=args.position,
            output_width=args.width,
            output_height=args.height
        )
    elif args.command == "lower-third":
        success = composite_lower_third(
            args.input, args.output,
            name=args.name, title=args.title,
            bar_color=args.bar_color, text_color=args.text_color,
            font_size=args.font_size,
            start_time=args.start, end_time=args.end,
            animate=not args.no_animate
        )
    elif args.command == "text":
        success = composite_text(
            args.input, args.output,
            text=args.text, position=args.position,
            font_size=args.font_size, font_color=args.font_color,
            bg_opacity=args.bg_opacity,
            start_time=args.start, end_time=args.end
        )
    elif args.command == "pip":
        success = composite_pip(
            args.main, getattr(args, 'pip'), args.output,
            corner=args.corner, pip_scale=args.pip_scale,
            margin=args.margin, border_width=args.border,
            border_color=args.border_color, shape=args.shape
        )
    elif args.command == "split":
        success = composite_split(
            args.left, args.right, args.output,
            orientation=args.orientation,
            output_width=args.width, output_height=args.height,
            gap=args.gap
        )
    else:
        print(f"ERROR: Unknown command: {args.command}")
        parser.print_help()
        sys.exit(1)

    elapsed = time.time() - start

    # ─── Summary ───
    print()
    print("═" * 60)
    if success and os.path.exists(args.output):
        size_mb = os.path.getsize(args.output) / (1024 * 1024)
        info = get_video_info(args.output)
        dur = info["duration"] if info else 0
        print(f"  ✅ Compositing complete!")
        print(f"  Time: {elapsed:.1f}s")
        print(f"  Output: {args.output} ({size_mb:.1f} MB, {dur:.1f}s)")
    else:
        print(f"  ❌ Compositing failed")
    print("═" * 60)
    print()

    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()

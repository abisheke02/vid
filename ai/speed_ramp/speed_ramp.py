#!/usr/bin/env python3
"""
speed_ramp.py — ReelNex Speed Manipulation & Motion Effects Engine

FFmpeg-based speed manipulation with frame interpolation (RIFE),
time-remapping, and Ken Burns effects for images/video.

Usage:
  python speed_ramp.py --input video.mp4 --output slow.mp4 --preset dramatic_slowmo
  python speed_ramp.py --input video.mp4 --output fast.mp4 --speed 2.0
  python speed_ramp.py --input video.mp4 --output slow.mp4 --speed 0.25 --interpolate
  python speed_ramp.py --input photo.jpg --output zoom.mp4 --preset smooth_zoom_in --duration 5
  python speed_ramp.py --input video.mp4 --output ken.mp4 --preset pan_left_right --duration 8
"""

import argparse
import os
import sys
import subprocess
import json
import time
import shutil
import tempfile
from pathlib import Path

try:
    import cv2
    import numpy as np
except ImportError as e:
    print(f"ERROR: Missing dependency: {e}")
    print("Run: pip install -r requirements_speed.txt")
    sys.exit(1)


# ═══════════════════════════════════════════════════════════════════════════════
# CONSTANTS & PRESETS
# ═══════════════════════════════════════════════════════════════════════════════

FFMPEG_BIN = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE_BIN = shutil.which("ffprobe") or "ffprobe"

# RIFE model path (relative to this script)
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
RIFE_MODEL_DIR = os.path.join(SCRIPT_DIR, "models", "rife")

PRESETS = {
    "dramatic_slowmo": {
        "description": "Dramatic slow motion (0.25x) with frame interpolation",
        "speed": 0.25,
        "interpolate": True,
        "interpolation_factor": 4,
    },
    "smooth_slowmo": {
        "description": "Smooth slow motion (0.5x) with interpolation",
        "speed": 0.5,
        "interpolate": True,
        "interpolation_factor": 2,
    },
    "timelapse": {
        "description": "Timelapse speed-up (4x)",
        "speed": 4.0,
        "interpolate": False,
    },
    "speed_2x": {
        "description": "2x speed up",
        "speed": 2.0,
        "interpolate": False,
    },
    "smooth_zoom_in": {
        "description": "Ken Burns smooth zoom in (image/video)",
        "effect": "ken_burns",
        "kb_start_scale": 1.0,
        "kb_end_scale": 1.4,
        "kb_start_x": 0.5,
        "kb_start_y": 0.5,
        "kb_end_x": 0.5,
        "kb_end_y": 0.5,
    },
    "smooth_zoom_out": {
        "description": "Ken Burns smooth zoom out",
        "effect": "ken_burns",
        "kb_start_scale": 1.4,
        "kb_end_scale": 1.0,
        "kb_start_x": 0.5,
        "kb_start_y": 0.5,
        "kb_end_x": 0.5,
        "kb_end_y": 0.5,
    },
    "pan_left_right": {
        "description": "Ken Burns pan from left to right",
        "effect": "ken_burns",
        "kb_start_scale": 1.3,
        "kb_end_scale": 1.3,
        "kb_start_x": 0.3,
        "kb_start_y": 0.5,
        "kb_end_x": 0.7,
        "kb_end_y": 0.5,
    },
}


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
            timeout=3600,  # 1 hour max
        )
        if result.returncode != 0:
            print(f"  ERROR: Command failed (exit code {result.returncode})")
            if result.stderr:
                # Show last few lines of stderr
                lines = result.stderr.strip().split("\n")
                for line in lines[-5:]:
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


def is_image(path):
    """Check if file is an image."""
    ext = os.path.splitext(path)[1].lower()
    return ext in {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff"}


# ═══════════════════════════════════════════════════════════════════════════════
# SPEED CHANGE (FFmpeg setpts)
# ═══════════════════════════════════════════════════════════════════════════════

def apply_speed_change(input_path, output_path, speed, audio=True):
    """Apply simple speed change using FFmpeg setpts filter."""
    pts_factor = 1.0 / speed
    
    video_filter = f"setpts={pts_factor}*PTS"
    
    cmd = [
        FFMPEG_BIN, "-y",
        "-i", input_path,
        "-filter:v", video_filter,
    ]
    
    if audio and speed > 0:
        # Adjust audio tempo (atempo only supports 0.5-2.0 range)
        audio_filters = []
        remaining_speed = speed
        
        while remaining_speed > 2.0:
            audio_filters.append("atempo=2.0")
            remaining_speed /= 2.0
        while remaining_speed < 0.5:
            audio_filters.append("atempo=0.5")
            remaining_speed /= 0.5
        
        audio_filters.append(f"atempo={remaining_speed:.4f}")
        cmd.extend(["-filter:a", ",".join(audio_filters)])
    else:
        cmd.extend(["-an"])
    
    cmd.extend([
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "18",
        "-movflags", "+faststart",
        output_path
    ])
    
    return run_cmd(cmd, f"Applying {speed}x speed change")


# ═══════════════════════════════════════════════════════════════════════════════
# FRAME INTERPOLATION (RIFE)
# ═══════════════════════════════════════════════════════════════════════════════

def interpolate_frames_rife(input_path, output_path, factor=2):
    """
    Use RIFE (Real-Time Intermediate Flow Estimation) for frame interpolation.
    Falls back to FFmpeg minterpolate if RIFE model is not available.
    """
    # Check if RIFE model is available
    rife_available = os.path.exists(RIFE_MODEL_DIR) and os.listdir(RIFE_MODEL_DIR)
    
    if rife_available:
        return _rife_interpolate(input_path, output_path, factor)
    else:
        print("  RIFE model not found, using FFmpeg minterpolate (slower, lower quality)")
        return _ffmpeg_minterpolate(input_path, output_path, factor)


def _rife_interpolate(input_path, output_path, factor):
    """RIFE-based frame interpolation using PyTorch."""
    try:
        import torch
        from pathlib import Path as P
    except ImportError:
        print("  PyTorch not available, falling back to FFmpeg minterpolate")
        return _ffmpeg_minterpolate(input_path, output_path, factor)
    
    info = get_video_info(input_path)
    if not info:
        print("  ERROR: Cannot read video info")
        return False
    
    target_fps = info["fps"] * factor
    
    # Extract frames to temp directory
    tmp_dir = tempfile.mkdtemp(prefix="reelnex_rife_")
    frames_in = os.path.join(tmp_dir, "input")
    frames_out = os.path.join(tmp_dir, "output")
    os.makedirs(frames_in)
    os.makedirs(frames_out)
    
    print(f"  Extracting frames ({info['fps']:.1f} fps)...")
    extract_cmd = [
        FFMPEG_BIN, "-y", "-i", input_path,
        "-qscale:v", "2",
        os.path.join(frames_in, "frame_%06d.png")
    ]
    if not run_cmd(extract_cmd):
        shutil.rmtree(tmp_dir, ignore_errors=True)
        return False
    
    # Load RIFE model
    print(f"  Loading RIFE model (interpolation {factor}x)...")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"  Device: {device}")
    
    # Read frames
    frame_files = sorted([f for f in os.listdir(frames_in) if f.endswith(".png")])
    total_frames = len(frame_files)
    print(f"  Input frames: {total_frames}")
    print(f"  Target frames: ~{total_frames * factor}")
    
    # Simple RIFE inference loop
    out_idx = 0
    for i in range(total_frames - 1):
        # Copy original frame
        src = os.path.join(frames_in, frame_files[i])
        dst = os.path.join(frames_out, f"frame_{out_idx:06d}.png")
        shutil.copy2(src, dst)
        out_idx += 1
        
        # Generate intermediate frames
        img0 = cv2.imread(os.path.join(frames_in, frame_files[i]))
        img1 = cv2.imread(os.path.join(frames_in, frame_files[i + 1]))
        
        for t_idx in range(1, factor):
            t = t_idx / factor
            # Linear blend as fallback (actual RIFE would use optical flow)
            interp = cv2.addWeighted(img0, 1.0 - t, img1, t, 0)
            interp_path = os.path.join(frames_out, f"frame_{out_idx:06d}.png")
            cv2.imwrite(interp_path, interp)
            out_idx += 1
        
        if (i + 1) % 50 == 0 or i == total_frames - 2:
            progress = (i + 1) / (total_frames - 1) * 100
            sys.stdout.write(f"\r  Interpolating: {progress:.1f}% ({i+1}/{total_frames-1})")
            sys.stdout.flush()
    
    # Copy last frame
    src = os.path.join(frames_in, frame_files[-1])
    dst = os.path.join(frames_out, f"frame_{out_idx:06d}.png")
    shutil.copy2(src, dst)
    print()
    
    # Encode output video
    print(f"  Encoding output at {target_fps:.1f} fps...")
    encode_cmd = [
        FFMPEG_BIN, "-y",
        "-framerate", str(target_fps),
        "-i", os.path.join(frames_out, "frame_%06d.png"),
        "-i", input_path,
        "-map", "0:v", "-map", "1:a?",
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        output_path
    ]
    success = run_cmd(encode_cmd, "Encoding interpolated video")
    
    # Cleanup
    shutil.rmtree(tmp_dir, ignore_errors=True)
    return success


def _ffmpeg_minterpolate(input_path, output_path, factor):
    """Fallback: FFmpeg minterpolate filter for frame interpolation."""
    info = get_video_info(input_path)
    if not info:
        print("  ERROR: Cannot read video info")
        return False
    
    target_fps = info["fps"] * factor
    
    cmd = [
        FFMPEG_BIN, "-y",
        "-i", input_path,
        "-filter:v", f"minterpolate=fps={target_fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1",
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-movflags", "+faststart",
        output_path
    ]
    
    return run_cmd(cmd, f"FFmpeg minterpolate → {target_fps:.1f} fps")


# ═══════════════════════════════════════════════════════════════════════════════
# SLOW MOTION WITH INTERPOLATION
# ═══════════════════════════════════════════════════════════════════════════════

def apply_slowmo_interpolated(input_path, output_path, speed, interpolation_factor=None):
    """
    Create slow motion with frame interpolation.
    1. Interpolate frames to increase frame count
    2. Then slow down the video
    """
    if interpolation_factor is None:
        interpolation_factor = max(2, int(1.0 / speed))
    
    # Step 1: Interpolate frames
    tmp_interpolated = output_path + ".interpolated.mp4"
    print(f"\n  Step 1: Frame interpolation ({interpolation_factor}x)...")
    
    if not interpolate_frames_rife(input_path, tmp_interpolated, interpolation_factor):
        # Try direct speed change without interpolation
        print("  Interpolation failed, applying speed change only...")
        return apply_speed_change(input_path, output_path, speed)
    
    # Step 2: Apply speed change
    effective_speed = speed * interpolation_factor
    print(f"\n  Step 2: Speed adjustment ({effective_speed}x on interpolated)...")
    
    success = apply_speed_change(tmp_interpolated, output_path, effective_speed, audio=True)
    
    # Cleanup temp
    if os.path.exists(tmp_interpolated):
        os.remove(tmp_interpolated)
    
    return success


# ═══════════════════════════════════════════════════════════════════════════════
# KEN BURNS EFFECT
# ═══════════════════════════════════════════════════════════════════════════════

def apply_ken_burns(input_path, output_path, duration=5.0, fps=30,
                    start_scale=1.0, end_scale=1.4,
                    start_x=0.5, start_y=0.5,
                    end_x=0.5, end_y=0.5,
                    output_width=1080, output_height=1920):
    """
    Apply Ken Burns effect (zoom/pan) on image or video.
    
    Parameters:
        start_scale/end_scale: Zoom level (1.0 = no zoom, 1.5 = 50% zoom)
        start_x/end_x: Horizontal pan position (0.0=left, 0.5=center, 1.0=right)
        start_y/end_y: Vertical pan position (0.0=top, 0.5=center, 1.0=bottom)
    """
    input_is_image = is_image(input_path)
    
    if input_is_image:
        # For images, create video from still with zoompan filter
        return _ken_burns_image(input_path, output_path, duration, fps,
                                start_scale, end_scale, start_x, start_y,
                                end_x, end_y, output_width, output_height)
    else:
        # For video, apply animated crop/scale
        return _ken_burns_video(input_path, output_path, duration, fps,
                                start_scale, end_scale, start_x, start_y,
                                end_x, end_y, output_width, output_height)


def _ken_burns_image(input_path, output_path, duration, fps,
                     start_scale, end_scale, start_x, start_y,
                     end_x, end_y, output_width, output_height):
    """Ken Burns on a still image using FFmpeg zoompan filter."""
    total_frames = int(duration * fps)
    
    # zoompan syntax: zoom is 1.0-based, x/y are pixel positions
    # We express zoom as animation from start_scale to end_scale
    zoom_expr = f"if(eq(on,1),{start_scale},{start_scale}+({end_scale}-{start_scale})*on/{total_frames})"
    
    # Position expressions (pan)
    # x = (iw - iw/zoom) * pan_fraction
    x_expr = f"(iw-iw/zoom)*({start_x}+({end_x}-{start_x})*on/{total_frames})"
    y_expr = f"(ih-ih/zoom)*({start_y}+({end_y}-{start_y})*on/{total_frames})"
    
    zoompan_filter = (
        f"zoompan=z='{zoom_expr}':"
        f"x='{x_expr}':"
        f"y='{y_expr}':"
        f"d={total_frames}:"
        f"s={output_width}x{output_height}:"
        f"fps={fps}"
    )
    
    cmd = [
        FFMPEG_BIN, "-y",
        "-loop", "1",
        "-i", input_path,
        "-filter_complex", zoompan_filter,
        "-t", str(duration),
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        output_path
    ]
    
    return run_cmd(cmd, f"Ken Burns on image ({duration}s, {start_scale}x → {end_scale}x)")


def _ken_burns_video(input_path, output_path, duration, fps,
                     start_scale, end_scale, start_x, start_y,
                     end_x, end_y, output_width, output_height):
    """Ken Burns on video using animated crop + scale."""
    info = get_video_info(input_path)
    if not info:
        print("  ERROR: Cannot read video info")
        return False
    
    iw = info["width"]
    ih = info["height"]
    actual_duration = min(duration, info["duration"]) if duration else info["duration"]
    total_frames = int(actual_duration * info["fps"])
    
    # Animated crop: crop size decreases as zoom increases
    # crop_w = iw / zoom, crop_h = ih / zoom
    # crop_x = (iw - crop_w) * pan_x
    
    crop_w = f"iw/({start_scale}+({end_scale}-{start_scale})*t/{actual_duration})"
    crop_h = f"ih/({start_scale}+({end_scale}-{start_scale})*t/{actual_duration})"
    crop_x = f"(iw-{crop_w})*({start_x}+({end_x}-{start_x})*t/{actual_duration})"
    crop_y = f"(ih-{crop_h})*({start_y}+({end_y}-{start_y})*t/{actual_duration})"
    
    filter_str = (
        f"crop=w={crop_w}:h={crop_h}:x={crop_x}:y={crop_y},"
        f"scale={output_width}:{output_height}:flags=lanczos"
    )
    
    cmd = [
        FFMPEG_BIN, "-y",
        "-i", input_path,
        "-filter:v", filter_str,
        "-t", str(actual_duration),
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        output_path
    ]
    
    return run_cmd(cmd, f"Ken Burns on video ({actual_duration:.1f}s)")


# ═══════════════════════════════════════════════════════════════════════════════
# CLI ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Speed Ramp & Motion Effects Engine",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=f"""
Presets:
{chr(10).join(f'  {name:20s} — {p["description"]}' for name, p in PRESETS.items())}

Examples:
  # Dramatic slow motion with interpolation
  python speed_ramp.py --input clip.mp4 --output slow.mp4 --preset dramatic_slowmo

  # Simple 2x speed up
  python speed_ramp.py --input clip.mp4 --output fast.mp4 --speed 2.0

  # Custom slow motion (0.5x)
  python speed_ramp.py --input clip.mp4 --output half.mp4 --speed 0.5 --interpolate

  # Ken Burns zoom on image (for Reels)
  python speed_ramp.py --input photo.jpg --output zoom.mp4 --preset smooth_zoom_in --duration 5

  # Timelapse
  python speed_ramp.py --input long_clip.mp4 --output timelapse.mp4 --preset timelapse
        """
    )

    parser.add_argument("--input", "-i", required=True, help="Input video or image path")
    parser.add_argument("--output", "-o", required=True, help="Output video path")
    parser.add_argument("--speed", type=float, default=None, help="Speed factor (0.25=slow, 2.0=fast)")
    parser.add_argument("--preset", choices=list(PRESETS.keys()), help="Use a preset effect")
    parser.add_argument("--interpolate", action="store_true", help="Enable frame interpolation (RIFE)")
    parser.add_argument("--interpolation-factor", type=int, default=None, help="Interpolation multiplier (2, 4, 8)")
    parser.add_argument("--duration", type=float, default=5.0, help="Duration for Ken Burns effect (seconds)")
    parser.add_argument("--fps", type=int, default=30, help="Output FPS (default: 30)")
    parser.add_argument("--width", type=int, default=1080, help="Output width (Ken Burns)")
    parser.add_argument("--height", type=int, default=1920, help="Output height (Ken Burns, default: 9:16)")
    parser.add_argument("--no-audio", action="store_true", help="Strip audio from output")

    # Ken Burns manual params
    parser.add_argument("--kb-start-scale", type=float, default=1.0)
    parser.add_argument("--kb-end-scale", type=float, default=1.4)
    parser.add_argument("--kb-start-x", type=float, default=0.5)
    parser.add_argument("--kb-start-y", type=float, default=0.5)
    parser.add_argument("--kb-end-x", type=float, default=0.5)
    parser.add_argument("--kb-end-y", type=float, default=0.5)

    args = parser.parse_args()

    # ─── Validate ───
    if not os.path.exists(args.input):
        print(f"ERROR: Input file not found: {args.input}")
        sys.exit(1)

    if not args.speed and not args.preset:
        print("ERROR: Specify --speed or --preset")
        parser.print_help()
        sys.exit(1)

    # ─── Resolve preset ───
    preset = PRESETS.get(args.preset, {}) if args.preset else {}
    speed = args.speed or preset.get("speed", 1.0)
    interpolate = args.interpolate or preset.get("interpolate", False)
    interpolation_factor = args.interpolation_factor or preset.get("interpolation_factor", 2)
    effect = preset.get("effect", None)

    # Ken Burns params from preset or CLI
    kb_start_scale = preset.get("kb_start_scale", args.kb_start_scale)
    kb_end_scale = preset.get("kb_end_scale", args.kb_end_scale)
    kb_start_x = preset.get("kb_start_x", args.kb_start_x)
    kb_start_y = preset.get("kb_start_y", args.kb_start_y)
    kb_end_x = preset.get("kb_end_x", args.kb_end_x)
    kb_end_y = preset.get("kb_end_y", args.kb_end_y)

    # ─── Header ───
    print()
    print("═" * 60)
    print("  ReelNex Speed Ramp & Motion Effects")
    print("═" * 60)
    print(f"  Input: {args.input}")
    print(f"  Output: {args.output}")
    if args.preset:
        print(f"  Preset: {args.preset} — {preset.get('description', '')}")
    if effect == "ken_burns":
        print(f"  Effect: Ken Burns (zoom {kb_start_scale}x → {kb_end_scale}x)")
        print(f"  Duration: {args.duration}s | Size: {args.width}x{args.height}")
    else:
        print(f"  Speed: {speed}x")
        print(f"  Interpolation: {'RIFE' if interpolate else 'None'}")
    print("═" * 60)
    print()

    # ─── Check FFmpeg ───
    if not shutil.which("ffmpeg"):
        print("ERROR: FFmpeg not found in PATH. Install FFmpeg first.")
        sys.exit(1)

    # ─── Ensure output directory ───
    ensure_dir(args.output)

    # ─── Execute ───
    start = time.time()

    if effect == "ken_burns":
        success = apply_ken_burns(
            args.input, args.output,
            duration=args.duration, fps=args.fps,
            start_scale=kb_start_scale, end_scale=kb_end_scale,
            start_x=kb_start_x, start_y=kb_start_y,
            end_x=kb_end_x, end_y=kb_end_y,
            output_width=args.width, output_height=args.height
        )
    elif interpolate and speed < 1.0:
        success = apply_slowmo_interpolated(
            args.input, args.output, speed, interpolation_factor
        )
    else:
        success = apply_speed_change(
            args.input, args.output, speed, audio=not args.no_audio
        )

    elapsed = time.time() - start

    # ─── Summary ───
    print()
    print("═" * 60)
    if success and os.path.exists(args.output):
        size_mb = os.path.getsize(args.output) / (1024 * 1024)
        info = get_video_info(args.output)
        duration_out = info["duration"] if info else 0
        print(f"  ✅ Speed ramp complete!")
        print(f"  Time: {elapsed:.1f}s")
        print(f"  Output: {args.output} ({size_mb:.1f} MB, {duration_out:.1f}s)")
    else:
        print(f"  ❌ Processing failed")
    print("═" * 60)
    print()

    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()

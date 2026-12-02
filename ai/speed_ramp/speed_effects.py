#!/usr/bin/env python3
"""
speed_effects.py — ReelNex FFmpeg-Based Speed & Motion Effects

Pure FFmpeg implementation for speed ramp and Ken Burns effects.
No AI models — subprocess calls only.

Speed Effects (setpts filter):
  python speed_effects.py --input video.mp4 --effect slow_motion --output slow.mp4
  python speed_effects.py --input video.mp4 --effect speed_up --output fast.mp4 --factor 2.0
  python speed_effects.py --input video.mp4 --effect timelapse --output tl.mp4
  python speed_effects.py --input video.mp4 --effect speed_ramp --output ramp.mp4 --ramp-start 1.0 --ramp-end 0.25

Ken Burns (zoompan filter):
  python speed_effects.py --input photo.jpg --effect ken_burns --duration 10 --direction zoom_in
  python speed_effects.py --input photo.jpg --effect ken_burns --duration 8 --direction zoom_out
  python speed_effects.py --input photo.jpg --effect ken_burns --duration 6 --direction pan_left
  python speed_effects.py --input video.mp4 --effect ken_burns --duration 5 --direction zoom_in

Presets (from presets.json):
  python speed_effects.py --input video.mp4 --preset dramatic_slowmo --output slow.mp4
  python speed_effects.py --input photo.jpg --preset cinematic_zoom --output zoom.mp4
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path


# ═══════════════════════════════════════════════════════════════════════════════
# CONSTANTS
# ═══════════════════════════════════════════════════════════════════════════════

SCRIPT_DIR = Path(__file__).parent.resolve()
PRESETS_FILE = SCRIPT_DIR / "presets.json"

FFMPEG_BIN = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE_BIN = shutil.which("ffprobe") or "ffprobe"

SUPPORTED_VIDEO_EXTS = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v", ".flv", ".wmv"}
SUPPORTED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".tif"}

# Ken Burns direction presets (normalized 0-1 coordinates)
KB_DIRECTIONS = {
    "zoom_in": {
        "start_scale": 1.0, "end_scale": 1.5,
        "start_x": 0.5, "start_y": 0.5,
        "end_x": 0.5, "end_y": 0.5,
    },
    "zoom_out": {
        "start_scale": 1.5, "end_scale": 1.0,
        "start_x": 0.5, "start_y": 0.5,
        "end_x": 0.5, "end_y": 0.5,
    },
    "pan_left": {
        "start_scale": 1.3, "end_scale": 1.3,
        "start_x": 0.7, "start_y": 0.5,
        "end_x": 0.3, "end_y": 0.5,
    },
    "pan_right": {
        "start_scale": 1.3, "end_scale": 1.3,
        "start_x": 0.3, "start_y": 0.5,
        "end_x": 0.7, "end_y": 0.5,
    },
    "pan_up": {
        "start_scale": 1.3, "end_scale": 1.3,
        "start_x": 0.5, "start_y": 0.7,
        "end_x": 0.5, "end_y": 0.3,
    },
    "pan_down": {
        "start_scale": 1.3, "end_scale": 1.3,
        "start_x": 0.5, "start_y": 0.3,
        "end_x": 0.5, "end_y": 0.7,
    },
    "zoom_in_top_left": {
        "start_scale": 1.0, "end_scale": 1.6,
        "start_x": 0.5, "start_y": 0.5,
        "end_x": 0.25, "end_y": 0.25,
    },
    "zoom_in_top_right": {
        "start_scale": 1.0, "end_scale": 1.6,
        "start_x": 0.5, "start_y": 0.5,
        "end_x": 0.75, "end_y": 0.25,
    },
    "zoom_in_bottom_left": {
        "start_scale": 1.0, "end_scale": 1.6,
        "start_x": 0.5, "start_y": 0.5,
        "end_x": 0.25, "end_y": 0.75,
    },
    "zoom_in_bottom_right": {
        "start_scale": 1.0, "end_scale": 1.6,
        "start_x": 0.5, "start_y": 0.5,
        "end_x": 0.75, "end_y": 0.75,
    },
    "drift_zoom": {
        "start_scale": 1.0, "end_scale": 1.3,
        "start_x": 0.3, "start_y": 0.4,
        "end_x": 0.7, "end_y": 0.6,
    },
}


# ═══════════════════════════════════════════════════════════════════════════════
# UTILITY FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════

def log(msg, level="info"):
    """Print formatted log message."""
    prefix = {"info": "  →", "ok": "  ✓", "err": "  ✗", "warn": "  ⚠"}
    print(f"{prefix.get(level, '  →')} {msg}")


def run_ffmpeg(cmd, desc=""):
    """Execute an FFmpeg command with error handling. Returns True on success."""
    if desc:
        log(desc)

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=3600,
        )
        if result.returncode != 0:
            log(f"FFmpeg failed (exit {result.returncode})", "err")
            if result.stderr:
                for line in result.stderr.strip().split("\n")[-5:]:
                    print(f"      {line}")
            return False
        return True
    except subprocess.TimeoutExpired:
        log("FFmpeg timed out (1 hour limit)", "err")
        return False
    except FileNotFoundError:
        log(f"FFmpeg not found: {cmd[0]}", "err")
        return False


def probe_media(filepath):
    """Get media info via ffprobe. Returns dict or None."""
    cmd = [
        FFPROBE_BIN, "-v", "quiet",
        "-print_format", "json",
        "-show_format", "-show_streams",
        str(filepath),
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode != 0:
            return None
        data = json.loads(result.stdout)

        video_stream = next(
            (s for s in data.get("streams", []) if s.get("codec_type") == "video"),
            None
        )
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
            "has_audio": any(
                s.get("codec_type") == "audio" for s in data.get("streams", [])
            ),
        }
    except Exception:
        return None


def is_image(filepath):
    """Check if file is a supported image."""
    return Path(filepath).suffix.lower() in SUPPORTED_IMAGE_EXTS


def is_video(filepath):
    """Check if file is a supported video."""
    return Path(filepath).suffix.lower() in SUPPORTED_VIDEO_EXTS


def ensure_output_dir(filepath):
    """Create output directory if it doesn't exist."""
    Path(filepath).parent.mkdir(parents=True, exist_ok=True)


def load_presets():
    """Load presets from presets.json."""
    if PRESETS_FILE.exists():
        try:
            with open(PRESETS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, IOError) as e:
            log(f"Warning: Could not load presets.json: {e}", "warn")
    return {}


# ═══════════════════════════════════════════════════════════════════════════════
# SPEED EFFECTS (setpts filter)
# ═══════════════════════════════════════════════════════════════════════════════

def effect_speed_change(input_path, output_path, factor=1.0, keep_audio=True):
    """
    Apply constant speed change using FFmpeg setpts filter.

    factor < 1.0 → slow motion (e.g., 0.5 = half speed)
    factor > 1.0 → speed up (e.g., 2.0 = double speed)
    """
    if factor <= 0:
        log("Speed factor must be > 0", "err")
        return False

    pts_multiplier = 1.0 / factor
    video_filter = f"setpts={pts_multiplier:.6f}*PTS"

    cmd = [FFMPEG_BIN, "-y", "-i", str(input_path), "-filter:v", video_filter]

    if keep_audio and factor > 0:
        # atempo supports 0.5–2.0 range, chain for extremes
        audio_filters = _build_atempo_chain(factor)
        cmd.extend(["-filter:a", ",".join(audio_filters)])
    else:
        cmd.append("-an")

    cmd.extend([
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ])

    return run_ffmpeg(cmd, f"Speed change: {factor}x")


def effect_slow_motion(input_path, output_path, factor=0.5, keep_audio=True):
    """
    Slow motion effect. Factor is the playback speed (0.5 = half speed).
    Uses minterpolate for smoother frame generation when factor < 0.5.
    """
    if factor >= 1.0:
        log("Slow motion factor must be < 1.0", "warn")

    info = probe_media(input_path)
    if not info:
        log("Cannot read input media info", "err")
        return False

    # For moderate slowdown (>= 0.5), use setpts only
    if factor >= 0.5:
        return effect_speed_change(input_path, output_path, factor, keep_audio)

    # For extreme slowdown (< 0.5), use minterpolate for smoother result
    target_fps = info["fps"]  # Keep original FPS, stretch time
    pts_multiplier = 1.0 / factor

    # minterpolate generates smooth intermediate frames
    vfilter = (
        f"setpts={pts_multiplier:.6f}*PTS,"
        f"minterpolate=fps={target_fps:.0f}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1"
    )

    cmd = [FFMPEG_BIN, "-y", "-i", str(input_path), "-filter:v", vfilter]

    if keep_audio:
        audio_filters = _build_atempo_chain(factor)
        cmd.extend(["-filter:a", ",".join(audio_filters)])
    else:
        cmd.append("-an")

    cmd.extend([
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ])

    return run_ffmpeg(cmd, f"Slow motion: {factor}x (minterpolate)")


def effect_speed_up(input_path, output_path, factor=2.0, keep_audio=True):
    """Speed up effect. Factor > 1.0."""
    if factor <= 1.0:
        log("Speed up factor must be > 1.0", "warn")
    return effect_speed_change(input_path, output_path, factor, keep_audio)


def effect_timelapse(input_path, output_path, factor=4.0, target_fps=30):
    """
    Timelapse effect — speed up and drop frames for smooth result.
    Audio is always removed for timelapse.
    """
    if factor < 2.0:
        factor = 2.0

    pts_multiplier = 1.0 / factor
    # Use fps filter to regulate output framerate after speed change
    vfilter = f"setpts={pts_multiplier:.6f}*PTS,fps={target_fps}"

    cmd = [
        FFMPEG_BIN, "-y",
        "-i", str(input_path),
        "-filter:v", vfilter,
        "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ]

    return run_ffmpeg(cmd, f"Timelapse: {factor}x @ {target_fps}fps")


def effect_speed_ramp(input_path, output_path, ramp_start=1.0, ramp_end=0.25,
                      keep_audio=True):
    """
    Speed ramp — gradual speed change from ramp_start to ramp_end.
    Uses a sendcmd/setpts approach to vary speed over time.

    For smooth ramps, we generate a variable PTS expression that
    accelerates/decelerates linearly over the clip duration.
    """
    info = probe_media(input_path)
    if not info:
        log("Cannot read input media info", "err")
        return False

    duration = info["duration"]
    if duration <= 0:
        log("Input has zero duration", "err")
        return False

    # For a linear speed ramp from speed_start to speed_end:
    # Instantaneous speed at time t: speed(t) = start + (end - start) * (t / duration)
    # PTS factor at time t: 1/speed(t)
    # New PTS = integral of 1/speed(t) dt from 0 to current_PTS
    #
    # Approximation using setpts with frame-number-based expression:
    # frame_progress = N / (total_frames)
    # instant_speed = ramp_start + (ramp_end - ramp_start) * frame_progress
    # pts_factor = 1 / instant_speed
    #
    # For FFmpeg setpts, we use a cumulative approach via N (frame number):
    total_frames = int(duration * info["fps"])

    # Linear ramp PTS expression:
    # Each frame's PTS contribution is 1/speed at that frame
    # setpts uses N (frame count starting at 0) and TB (timebase)
    # We approximate: PTS'(N) = sum_{k=0}^{N} (1 / speed(k)) * (1/fps)
    # Simplified continuous: PTS'(t) = integral from 0 to t of (1/speed(u)) du
    # With linear speed: integral of 1/(a + b*u) du = ln(a+b*u)/b
    # where a = ramp_start, b = (ramp_end - ramp_start)/duration

    a = ramp_start
    b = (ramp_end - ramp_start) / duration

    if abs(b) < 0.0001:
        # Effectively constant speed
        return effect_speed_change(input_path, output_path, ramp_start, keep_audio)

    # Expression for setpts: PTS * interpolated_factor
    # We use a per-frame approach: PTS_new = (1/fps) * sum of (1/speed_i) for i=0..N
    # Approximated in FFmpeg expression language:
    # speed_at_frame = ramp_start + (ramp_end - ramp_start) * (N / total_frames)
    # Instantaneous pts_factor = 1 / speed_at_frame
    #
    # For truly smooth ramp, use the expression directly:
    speed_expr = f"({a}+({b})*T)"
    pts_expr = f"(1/{speed_expr})*PTS"

    # Simpler approach: frame-based expression
    # Factor at frame N: 1 / (start + (end-start) * N/total)
    frame_speed = f"({ramp_start}+({ramp_end}-{ramp_start})*(N/{total_frames}))"
    frame_pts = f"PTS * (1/{frame_speed})"

    # Use the T-based expression for smooth result
    video_filter = f"setpts={pts_expr}"

    cmd = [FFMPEG_BIN, "-y", "-i", str(input_path), "-filter:v", video_filter]

    if keep_audio:
        # Audio ramp is approximated with average speed
        avg_speed = (ramp_start + ramp_end) / 2.0
        audio_filters = _build_atempo_chain(avg_speed)
        cmd.extend(["-filter:a", ",".join(audio_filters)])
    else:
        cmd.append("-an")

    cmd.extend([
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ])

    return run_ffmpeg(cmd, f"Speed ramp: {ramp_start}x → {ramp_end}x over {duration:.1f}s")


def effect_reverse(input_path, output_path, keep_audio=True):
    """Reverse video playback."""
    cmd = [FFMPEG_BIN, "-y", "-i", str(input_path), "-filter:v", "reverse"]

    if keep_audio:
        cmd.extend(["-filter:a", "areverse"])
    else:
        cmd.append("-an")

    cmd.extend([
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ])

    return run_ffmpeg(cmd, "Reverse playback")


def effect_freeze_frame(input_path, output_path, timestamp=0.0, freeze_duration=3.0):
    """
    Freeze a single frame from video for specified duration.
    Useful for dramatic pauses.
    """
    cmd = [
        FFMPEG_BIN, "-y",
        "-ss", str(timestamp),
        "-i", str(input_path),
        "-frames:v", "1",
        "-f", "image2pipe",
        "-vcodec", "png",
        "-",
    ]

    # Two-step: extract frame, then loop it
    # Actually use a simpler approach: grab frame and loop
    cmd = [
        FFMPEG_BIN, "-y",
        "-ss", str(timestamp),
        "-i", str(input_path),
        "-vf", f"trim=start=0:end={1.0/30.0},setpts=N/({30}*TB),loop={int(freeze_duration*30)}:{int(freeze_duration*30)}:0",
        "-t", str(freeze_duration),
        "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ]

    # Simpler approach: single frame → loop
    cmd = [
        FFMPEG_BIN, "-y",
        "-loop", "1",
        "-ss", str(timestamp),
        "-i", str(input_path),
        "-t", str(freeze_duration),
        "-vf", f"select='eq(n,0)',setpts=N/FRAME_RATE/TB",
        "-r", "30",
        "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ]

    # Most reliable approach: screenshot + image loop
    import tempfile
    tmp_frame = Path(tempfile.mktemp(suffix=".png"))

    # Extract frame
    extract_cmd = [
        FFMPEG_BIN, "-y",
        "-ss", str(timestamp),
        "-i", str(input_path),
        "-frames:v", "1",
        "-q:v", "2",
        str(tmp_frame),
    ]
    if not run_ffmpeg(extract_cmd, f"Extracting frame at {timestamp}s"):
        return False

    # Loop frame into video
    loop_cmd = [
        FFMPEG_BIN, "-y",
        "-loop", "1",
        "-i", str(tmp_frame),
        "-t", str(freeze_duration),
        "-r", "30",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ]
    success = run_ffmpeg(loop_cmd, f"Freeze frame: {freeze_duration}s")

    tmp_frame.unlink(missing_ok=True)
    return success


# ═══════════════════════════════════════════════════════════════════════════════
# KEN BURNS EFFECT (zoompan filter)
# ═══════════════════════════════════════════════════════════════════════════════

def effect_ken_burns(input_path, output_path, duration=5.0, direction="zoom_in",
                     fps=30, output_width=1920, output_height=1080,
                     start_scale=None, end_scale=None,
                     start_x=None, start_y=None,
                     end_x=None, end_y=None,
                     easing="linear"):
    """
    Apply Ken Burns zoom/pan effect on image or video.

    Args:
        input_path: Source image or video
        output_path: Output video path
        duration: Effect duration in seconds
        direction: One of KB_DIRECTIONS keys (zoom_in, zoom_out, pan_left, etc.)
        fps: Output framerate
        output_width/height: Output dimensions
        start_scale..end_y: Override direction preset values
        easing: "linear" or "ease_in_out" for smooth acceleration
    """
    # Resolve direction to parameters
    dir_params = KB_DIRECTIONS.get(direction, KB_DIRECTIONS["zoom_in"])

    # Allow overrides
    s_scale = start_scale if start_scale is not None else dir_params["start_scale"]
    e_scale = end_scale if end_scale is not None else dir_params["end_scale"]
    s_x = start_x if start_x is not None else dir_params["start_x"]
    s_y = start_y if start_y is not None else dir_params["start_y"]
    e_x = end_x if end_x is not None else dir_params["end_x"]
    e_y = end_y if end_y is not None else dir_params["end_y"]

    if is_image(input_path):
        return _ken_burns_on_image(
            input_path, output_path, duration, fps,
            s_scale, e_scale, s_x, s_y, e_x, e_y,
            output_width, output_height, easing,
        )
    else:
        return _ken_burns_on_video(
            input_path, output_path, duration, fps,
            s_scale, e_scale, s_x, s_y, e_x, e_y,
            output_width, output_height, easing,
        )


def _ken_burns_on_image(input_path, output_path, duration, fps,
                        start_scale, end_scale, start_x, start_y,
                        end_x, end_y, out_w, out_h, easing):
    """Ken Burns on a still image using FFmpeg zoompan filter."""
    total_frames = int(duration * fps)

    # Build easing expression for progress
    if easing == "ease_in_out":
        # Smooth step: 3t² - 2t³ (applied to on/d ratio)
        progress = f"(3*((on-1)/{total_frames})*((on-1)/{total_frames})-2*((on-1)/{total_frames})*((on-1)/{total_frames})*((on-1)/{total_frames}))"
    else:
        # Linear
        progress = f"((on-1)/{total_frames})"

    # Zoom expression: interpolate from start_scale to end_scale
    zoom_expr = f"{start_scale}+({end_scale}-{start_scale})*{progress}"

    # Pan expressions: x/y position as fraction of movable area
    # x = (iw - iw/zoom) * pan_fraction_x
    x_frac = f"({start_x}+({end_x}-{start_x})*{progress})"
    y_frac = f"({start_y}+({end_y}-{start_y})*{progress})"
    x_expr = f"(iw-iw/zoom)*{x_frac}"
    y_expr = f"(ih-ih/zoom)*{y_frac}"

    zoompan_filter = (
        f"zoompan="
        f"z='{zoom_expr}':"
        f"x='{x_expr}':"
        f"y='{y_expr}':"
        f"d={total_frames}:"
        f"s={out_w}x{out_h}:"
        f"fps={fps}"
    )

    cmd = [
        FFMPEG_BIN, "-y",
        "-loop", "1",
        "-i", str(input_path),
        "-filter_complex", zoompan_filter,
        "-t", str(duration),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_path),
    ]

    desc = (
        f"Ken Burns on image: {direction_desc(start_scale, end_scale, start_x, start_y, end_x, end_y)} "
        f"({duration}s, {out_w}x{out_h})"
    )
    return run_ffmpeg(cmd, desc)


def _ken_burns_on_video(input_path, output_path, duration, fps,
                        start_scale, end_scale, start_x, start_y,
                        end_x, end_y, out_w, out_h, easing):
    """Ken Burns on video using animated crop + scale."""
    info = probe_media(input_path)
    if not info:
        log("Cannot probe input video", "err")
        return False

    actual_duration = min(duration, info["duration"]) if duration else info["duration"]

    # Build easing expression
    if easing == "ease_in_out":
        progress = f"(3*(t/{actual_duration})*(t/{actual_duration})-2*(t/{actual_duration})*(t/{actual_duration})*(t/{actual_duration}))"
    else:
        progress = f"(t/{actual_duration})"

    # Animated crop: crop_size = input_size / zoom
    zoom_expr = f"({start_scale}+({end_scale}-{start_scale})*{progress})"
    crop_w = f"iw/{zoom_expr}"
    crop_h = f"ih/{zoom_expr}"

    # Position: (input_dim - crop_dim) * fraction
    x_frac = f"({start_x}+({end_x}-{start_x})*{progress})"
    y_frac = f"({start_y}+({end_y}-{start_y})*{progress})"
    crop_x = f"(iw-({crop_w}))*{x_frac}"
    crop_y = f"(ih-({crop_h}))*{y_frac}"

    video_filter = (
        f"crop=w={crop_w}:h={crop_h}:x={crop_x}:y={crop_y},"
        f"scale={out_w}:{out_h}:flags=lanczos"
    )

    cmd = [
        FFMPEG_BIN, "-y",
        "-i", str(input_path),
        "-filter:v", video_filter,
        "-t", str(actual_duration),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p",
    ]

    # Keep audio if available
    if info.get("has_audio"):
        cmd.extend(["-c:a", "aac", "-b:a", "128k"])
    else:
        cmd.append("-an")

    cmd.extend(["-movflags", "+faststart", str(output_path)])

    desc = (
        f"Ken Burns on video: {direction_desc(start_scale, end_scale, start_x, start_y, end_x, end_y)} "
        f"({actual_duration:.1f}s)"
    )
    return run_ffmpeg(cmd, desc)


def direction_desc(s_scale, e_scale, s_x, s_y, e_x, e_y):
    """Human-readable description of Ken Burns movement."""
    parts = []
    if abs(e_scale - s_scale) > 0.05:
        if e_scale > s_scale:
            parts.append(f"zoom {s_scale:.1f}x→{e_scale:.1f}x")
        else:
            parts.append(f"zoom out {s_scale:.1f}x→{e_scale:.1f}x")
    if abs(e_x - s_x) > 0.05 or abs(e_y - s_y) > 0.05:
        parts.append(f"pan ({s_x:.1f},{s_y:.1f})→({e_x:.1f},{e_y:.1f})")
    return " + ".join(parts) if parts else "static"


# ═══════════════════════════════════════════════════════════════════════════════
# HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _build_atempo_chain(speed):
    """
    Build atempo filter chain. FFmpeg atempo supports 0.5–100.0 range
    per instance but quality degrades outside 0.5–2.0, so we chain.
    """
    filters = []
    remaining = speed

    while remaining > 2.0:
        filters.append("atempo=2.0")
        remaining /= 2.0

    while remaining < 0.5:
        filters.append("atempo=0.5")
        remaining *= 2.0

    filters.append(f"atempo={remaining:.6f}")
    return filters


# ═══════════════════════════════════════════════════════════════════════════════
# PRESET SYSTEM
# ═══════════════════════════════════════════════════════════════════════════════

def apply_preset(input_path, output_path, preset_name):
    """Apply a named preset from presets.json."""
    presets = load_presets()

    if preset_name not in presets:
        log(f"Unknown preset: {preset_name}", "err")
        available = list(presets.keys())
        if available:
            log(f"Available: {', '.join(available)}", "info")
        return False

    preset = presets[preset_name]
    effect = preset.get("effect", "speed_change")
    log(f"Applying preset: {preset_name} — {preset.get('description', '')}")

    if effect == "ken_burns":
        return effect_ken_burns(
            input_path, output_path,
            duration=preset.get("duration", 5.0),
            direction=preset.get("direction", "zoom_in"),
            fps=preset.get("fps", 30),
            output_width=preset.get("output_width", 1920),
            output_height=preset.get("output_height", 1080),
            start_scale=preset.get("start_scale"),
            end_scale=preset.get("end_scale"),
            start_x=preset.get("start_x"),
            start_y=preset.get("start_y"),
            end_x=preset.get("end_x"),
            end_y=preset.get("end_y"),
            easing=preset.get("easing", "linear"),
        )
    elif effect == "slow_motion":
        return effect_slow_motion(
            input_path, output_path,
            factor=preset.get("factor", 0.5),
            keep_audio=preset.get("keep_audio", True),
        )
    elif effect == "speed_up":
        return effect_speed_up(
            input_path, output_path,
            factor=preset.get("factor", 2.0),
            keep_audio=preset.get("keep_audio", True),
        )
    elif effect == "timelapse":
        return effect_timelapse(
            input_path, output_path,
            factor=preset.get("factor", 4.0),
            target_fps=preset.get("fps", 30),
        )
    elif effect == "speed_ramp":
        return effect_speed_ramp(
            input_path, output_path,
            ramp_start=preset.get("ramp_start", 1.0),
            ramp_end=preset.get("ramp_end", 0.25),
            keep_audio=preset.get("keep_audio", True),
        )
    elif effect == "reverse":
        return effect_reverse(
            input_path, output_path,
            keep_audio=preset.get("keep_audio", True),
        )
    elif effect == "freeze_frame":
        return effect_freeze_frame(
            input_path, output_path,
            timestamp=preset.get("timestamp", 0.0),
            freeze_duration=preset.get("freeze_duration", 3.0),
        )
    else:
        return effect_speed_change(
            input_path, output_path,
            factor=preset.get("factor", 1.0),
            keep_audio=preset.get("keep_audio", True),
        )


# ═══════════════════════════════════════════════════════════════════════════════
# CLI ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Speed & Motion Effects — FFmpeg Only",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Effects:
  slow_motion    Slow down (factor < 1.0, uses minterpolate for < 0.5x)
  speed_up       Speed up (factor > 1.0)
  timelapse      Fast timelapse (drops frames, no audio)
  speed_ramp     Gradual speed change over clip duration
  reverse        Reverse playback
  freeze_frame   Hold a single frame
  ken_burns      Zoom/pan on image or video (zoompan filter)

Ken Burns Directions:
  zoom_in, zoom_out, pan_left, pan_right, pan_up, pan_down,
  zoom_in_top_left, zoom_in_top_right, zoom_in_bottom_left,
  zoom_in_bottom_right, drift_zoom

Examples:
  python speed_effects.py --input video.mp4 --effect slow_motion --output slow.mp4
  python speed_effects.py --input video.mp4 --effect speed_up --factor 3.0 --output fast.mp4
  python speed_effects.py --input video.mp4 --effect speed_ramp --ramp-start 1.0 --ramp-end 0.25 --output ramp.mp4
  python speed_effects.py --input photo.jpg --effect ken_burns --duration 10 --direction zoom_in --output zoom.mp4
  python speed_effects.py --input video.mp4 --preset dramatic_slowmo --output slow.mp4
        """
    )

    parser.add_argument("--input", "-i", required=True, help="Input video or image path")
    parser.add_argument("--output", "-o", required=True, help="Output video path")
    parser.add_argument("--effect", "-e",
                        choices=["slow_motion", "speed_up", "timelapse", "speed_ramp",
                                 "reverse", "freeze_frame", "ken_burns", "speed_change"],
                        help="Effect to apply")
    parser.add_argument("--preset", "-p", help="Use a named preset from presets.json")

    # Speed parameters
    parser.add_argument("--factor", "-f", type=float, default=None,
                        help="Speed factor (0.25=very slow, 2.0=double speed)")
    parser.add_argument("--ramp-start", type=float, default=1.0,
                        help="Speed ramp start factor (default: 1.0)")
    parser.add_argument("--ramp-end", type=float, default=0.25,
                        help="Speed ramp end factor (default: 0.25)")

    # Ken Burns parameters
    parser.add_argument("--duration", "-d", type=float, default=5.0,
                        help="Duration in seconds (Ken Burns / freeze frame)")
    parser.add_argument("--direction", type=str, default="zoom_in",
                        choices=list(KB_DIRECTIONS.keys()),
                        help="Ken Burns direction (default: zoom_in)")
    parser.add_argument("--easing", type=str, default="linear",
                        choices=["linear", "ease_in_out"],
                        help="Motion easing curve (default: linear)")

    # Output parameters
    parser.add_argument("--fps", type=int, default=30, help="Output FPS (default: 30)")
    parser.add_argument("--width", "-W", type=int, default=1920, help="Output width")
    parser.add_argument("--height", "-H", type=int, default=1080, help="Output height")

    # Flags
    parser.add_argument("--no-audio", action="store_true", help="Strip audio")
    parser.add_argument("--timestamp", type=float, default=0.0,
                        help="Timestamp for freeze_frame (seconds)")

    # Ken Burns overrides
    parser.add_argument("--start-scale", type=float, default=None)
    parser.add_argument("--end-scale", type=float, default=None)
    parser.add_argument("--start-x", type=float, default=None)
    parser.add_argument("--start-y", type=float, default=None)
    parser.add_argument("--end-x", type=float, default=None)
    parser.add_argument("--end-y", type=float, default=None)

    args = parser.parse_args()

    # ─── Validate ───
    if not os.path.exists(args.input):
        log(f"Input file not found: {args.input}", "err")
        sys.exit(1)

    if not args.effect and not args.preset:
        log("Specify --effect or --preset", "err")
        parser.print_help()
        sys.exit(1)

    if not shutil.which("ffmpeg"):
        log("FFmpeg not found in PATH. Install FFmpeg first.", "err")
        sys.exit(1)

    # ─── Header ───
    print()
    print("═" * 64)
    print("  ReelNex Speed & Motion Effects (FFmpeg)")
    print("═" * 64)
    print(f"  Input:  {args.input}")
    print(f"  Output: {args.output}")
    if args.preset:
        print(f"  Preset: {args.preset}")
    elif args.effect:
        print(f"  Effect: {args.effect}")
        if args.effect == "ken_burns":
            print(f"  Direction: {args.direction} | Duration: {args.duration}s")
            print(f"  Output size: {args.width}x{args.height} @ {args.fps}fps")
        elif args.effect in ("slow_motion", "speed_up", "speed_change"):
            factor = args.factor or (0.5 if args.effect == "slow_motion" else 2.0)
            print(f"  Factor: {factor}x")
        elif args.effect == "speed_ramp":
            print(f"  Ramp: {args.ramp_start}x → {args.ramp_end}x")
        elif args.effect == "timelapse":
            print(f"  Factor: {args.factor or 4.0}x")
    print("═" * 64)
    print()

    # ─── Ensure output dir ───
    ensure_output_dir(args.output)

    # ─── Execute ───
    start_time = time.time()
    keep_audio = not args.no_audio

    if args.preset:
        success = apply_preset(args.input, args.output, args.preset)
    elif args.effect == "slow_motion":
        factor = args.factor or 0.5
        success = effect_slow_motion(args.input, args.output, factor, keep_audio)
    elif args.effect == "speed_up":
        factor = args.factor or 2.0
        success = effect_speed_up(args.input, args.output, factor, keep_audio)
    elif args.effect == "timelapse":
        factor = args.factor or 4.0
        success = effect_timelapse(args.input, args.output, factor, args.fps)
    elif args.effect == "speed_ramp":
        success = effect_speed_ramp(
            args.input, args.output, args.ramp_start, args.ramp_end, keep_audio
        )
    elif args.effect == "reverse":
        success = effect_reverse(args.input, args.output, keep_audio)
    elif args.effect == "freeze_frame":
        success = effect_freeze_frame(
            args.input, args.output, args.timestamp, args.duration
        )
    elif args.effect == "ken_burns":
        success = effect_ken_burns(
            args.input, args.output,
            duration=args.duration,
            direction=args.direction,
            fps=args.fps,
            output_width=args.width,
            output_height=args.height,
            start_scale=args.start_scale,
            end_scale=args.end_scale,
            start_x=args.start_x,
            start_y=args.start_y,
            end_x=args.end_x,
            end_y=args.end_y,
            easing=args.easing,
        )
    elif args.effect == "speed_change":
        factor = args.factor or 1.0
        success = effect_speed_change(args.input, args.output, factor, keep_audio)
    else:
        log(f"Unknown effect: {args.effect}", "err")
        success = False

    elapsed = time.time() - start_time

    # ─── Summary ───
    print()
    print("═" * 64)
    if success and os.path.exists(args.output):
        size_mb = os.path.getsize(args.output) / (1024 * 1024)
        out_info = probe_media(args.output)
        dur_str = f", {out_info['duration']:.1f}s" if out_info else ""
        log(f"Done! ({elapsed:.1f}s)", "ok")
        log(f"Output: {args.output} ({size_mb:.1f} MB{dur_str})", "ok")
    else:
        log(f"Processing failed ({elapsed:.1f}s)", "err")
    print("═" * 64)
    print()

    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()

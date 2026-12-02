#!/usr/bin/env python3
"""
ReelNex — Multi-Format Video Export Engine (v2)
================================================
Export a single source video to multiple aspect ratios simultaneously.
Supports smart crop, pad-blur, stretch, and watermark overlay.

FFmpeg-based. Production quality. JSON-driven format configs.

Usage:
  python export_formats.py --input video.mp4 --formats 9:16,16:9,1:1 --output-dir exports/
  python export_formats.py --input video.mp4 --formats 9:16 --quality high --watermark logo.png
  python export_formats.py --input video.mp4 --formats 16:9,1:1 --strategy pad-blur
  python export_formats.py --input video.mp4 --info
  python export_formats.py --list-formats

Author: ReelNex AI Team
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

# ─── Constants ─────────────────────────────────────────────────────────────────

SCRIPT_DIR = Path(__file__).parent.resolve()
PROJECT_ROOT = SCRIPT_DIR.parent.parent
CONFIG_PATH = SCRIPT_DIR / "format_configs.json"

LOG_FORMAT = "[%(levelname)s] %(message)s"
logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)
logger = logging.getLogger("reelnex.export")


# ─── Configuration ─────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class Resolution:
    width: int
    height: int

    def __str__(self):
        return f"{self.width}x{self.height}"

    @property
    def even(self) -> "Resolution":
        """Return resolution with even dimensions (required by H.264)."""
        return Resolution(
            width=self.width - (self.width % 2),
            height=self.height - (self.height % 2),
        )


@dataclass
class FormatConfig:
    """Parsed format configuration from JSON."""
    id: str
    name: str
    aspect_ratio: str
    aspect_decimal: float
    resolutions: Dict[str, Resolution]
    default_resolution: str
    crop_strategy: str
    suffix: str
    platforms: List[str]

    @property
    def default_res(self) -> Resolution:
        return self.resolutions[self.default_resolution]


@dataclass
class QualityPreset:
    """Parsed quality preset."""
    label: str
    scale_key: str
    scale_factor: float
    crf: int
    preset: str
    audio_bitrate: str


def load_config() -> dict:
    """Load format_configs.json."""
    if not CONFIG_PATH.exists():
        logger.error(f"Config file not found: {CONFIG_PATH}")
        sys.exit(1)

    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def parse_format_config(key: str, data: dict) -> FormatConfig:
    """Parse a single format entry from config JSON."""
    resolutions = {}
    for res_key, res_data in data["resolutions"].items():
        resolutions[res_key] = Resolution(res_data["width"], res_data["height"])

    return FormatConfig(
        id=data["id"],
        name=data["name"],
        aspect_ratio=data["aspect_ratio"],
        aspect_decimal=data["aspect_decimal"],
        resolutions=resolutions,
        default_resolution=data["default_resolution"],
        crop_strategy=data["crop_strategy"],
        suffix=data["suffix"],
        platforms=data.get("platforms", []),
    )


def parse_quality_preset(data: dict) -> QualityPreset:
    """Parse a quality preset from config JSON."""
    return QualityPreset(
        label=data["label"],
        scale_key=data["scale_key"],
        scale_factor=data["scale_factor"],
        crf=data["crf"],
        preset=data["preset"],
        audio_bitrate=data["audio_bitrate"],
    )


# ─── FFmpeg Discovery ──────────────────────────────────────────────────────────

def find_ffmpeg() -> str:
    """Locate FFmpeg binary — check project bundled, then system PATH."""
    bundled_paths = [
        PROJECT_ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg.exe",
        PROJECT_ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg",
        PROJECT_ROOT / "node_modules" / "@remotion" / "compositor-win32-x64-msvc" / "ffmpeg.exe",
    ]
    for p in bundled_paths:
        if p.is_file():
            return str(p)

    # System PATH
    ffmpeg_path = shutil.which("ffmpeg")
    if ffmpeg_path:
        return ffmpeg_path

    logger.error("FFmpeg not found. Install FFmpeg or run: npm install ffmpeg-static")
    sys.exit(1)


def find_ffprobe() -> str:
    """Locate FFprobe binary."""
    bundled_paths = [
        PROJECT_ROOT / "node_modules" / "@remotion" / "compositor-win32-x64-msvc" / "ffprobe.exe",
        PROJECT_ROOT / "node_modules" / "ffprobe-static" / "bin" / "win32" / "x64" / "ffprobe.exe",
    ]
    for p in bundled_paths:
        if p.is_file():
            return str(p)

    ffprobe_path = shutil.which("ffprobe")
    if ffprobe_path:
        return ffprobe_path

    return "ffprobe"


# ─── Video Analysis ────────────────────────────────────────────────────────────

@dataclass
class VideoInfo:
    width: int
    height: int
    duration: float
    fps: float
    codec: str
    bitrate: int  # kbps
    has_audio: bool

    @property
    def aspect_ratio(self) -> float:
        return self.width / self.height if self.height > 0 else 1.0

    @property
    def resolution_label(self) -> str:
        if self.height >= 2160:
            return "4K"
        elif self.height >= 1080:
            return "1080p"
        elif self.height >= 720:
            return "720p"
        else:
            return f"{self.height}p"


def probe_video(input_path: str) -> VideoInfo:
    """Probe video file for metadata using FFprobe."""
    ffprobe = find_ffprobe()
    cmd = [
        ffprobe, "-v", "quiet",
        "-print_format", "json",
        "-show_format", "-show_streams",
        input_path,
    ]

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=30)
        data = json.loads(result.stdout)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired,
            json.JSONDecodeError, FileNotFoundError) as e:
        logger.warning(f"FFprobe failed ({e}), using defaults")
        return VideoInfo(1920, 1080, 0.0, 30.0, "unknown", 5000, True)

    # Find video stream
    video_stream = None
    has_audio = False
    for stream in data.get("streams", []):
        if stream.get("codec_type") == "video" and video_stream is None:
            video_stream = stream
        if stream.get("codec_type") == "audio":
            has_audio = True

    if not video_stream:
        return VideoInfo(1920, 1080, 0.0, 30.0, "unknown", 5000, has_audio)

    # Parse FPS
    fps_str = video_stream.get("r_frame_rate", "30/1")
    try:
        num, den = fps_str.split("/")
        fps = float(num) / float(den)
    except (ValueError, ZeroDivisionError):
        fps = 30.0

    # Parse bitrate
    fmt = data.get("format", {})
    bitrate = int(fmt.get("bit_rate", 5000000)) // 1000

    return VideoInfo(
        width=int(video_stream.get("width", 1920)),
        height=int(video_stream.get("height", 1080)),
        duration=float(fmt.get("duration", 0)),
        fps=round(fps, 3),
        codec=video_stream.get("codec_name", "unknown"),
        bitrate=bitrate,
        has_audio=has_audio,
    )


# ─── Filter Graph Builder ─────────────────────────────────────────────────────

class FilterGraphBuilder:
    """Builds FFmpeg filtergraph strings for various crop/pad strategies."""

    @staticmethod
    def center_crop(src: VideoInfo, dst: Resolution) -> str:
        """
        Center-crop: crop source to target aspect, then scale.
        Best for talking heads / subject-centered content.
        """
        src_ratio = src.width / src.height
        dst_ratio = dst.width / dst.height

        if src_ratio > dst_ratio:
            # Source wider -> crop width
            crop_h = src.height
            crop_w = int(round(src.height * dst_ratio))
        else:
            # Source taller -> crop height
            crop_w = src.width
            crop_h = int(round(src.width / dst_ratio))

        # Ensure even
        crop_w = crop_w - (crop_w % 2)
        crop_h = crop_h - (crop_h % 2)

        return (
            f"crop={crop_w}:{crop_h}:(iw-{crop_w})/2:(ih-{crop_h})/2,"
            f"scale={dst.width}:{dst.height}:flags=lanczos"
        )

    @staticmethod
    def pad_blur(src: VideoInfo, dst: Resolution) -> str:
        """
        Pad-blur: fit video within frame, fill borders with blurred copy.
        Best for preserving all content without black bars.
        """
        src_ratio = src.width / src.height
        dst_ratio = dst.width / dst.height

        if src_ratio > dst_ratio:
            fit_w = dst.width
            fit_h = int(round(dst.width / src_ratio))
        else:
            fit_h = dst.height
            fit_w = int(round(dst.height * src_ratio))

        # Ensure even
        fit_w = fit_w - (fit_w % 2)
        fit_h = fit_h - (fit_h % 2)

        return (
            f"split[bg][fg];"
            f"[bg]scale={dst.width}:{dst.height}:force_original_aspect_ratio=increase,"
            f"crop={dst.width}:{dst.height},"
            f"gblur=sigma=30[bgout];"
            f"[fg]scale={fit_w}:{fit_h}:flags=lanczos[fgout];"
            f"[bgout][fgout]overlay=(W-w)/2:(H-h)/2"
        )

    @staticmethod
    def stretch(src: VideoInfo, dst: Resolution) -> str:
        """
        Stretch: force-scale to target dimensions.
        Fast but distorts. Only for graphics/animations.
        """
        return f"scale={dst.width}:{dst.height}:flags=lanczos"

    @staticmethod
    def smart_crop(src: VideoInfo, dst: Resolution) -> str:
        """
        Smart-crop: center-crop baseline with hooks for AI subject tracking.
        In production, integrate with face/object detection pipeline for
        dynamic ROI selection per-frame.
        """
        # Baseline: center-crop (can be extended with:
        #   - face detection -> shift crop window to keep faces visible
        #   - object tracking -> follow subject across frames
        #   - scene analysis -> select optimal crop region per shot)
        return FilterGraphBuilder.center_crop(src, dst)

    @classmethod
    def build(cls, strategy: str, src: VideoInfo, dst: Resolution) -> Tuple[str, bool]:
        """
        Build filter string for the given strategy.
        Returns (filter_string, is_complex_filter).
        """
        builders = {
            "center-crop": cls.center_crop,
            "pad-blur": cls.pad_blur,
            "stretch": cls.stretch,
            "smart-crop": cls.smart_crop,
        }

        builder = builders.get(strategy)
        if not builder:
            logger.warning(f"Unknown strategy '{strategy}', falling back to center-crop")
            builder = cls.center_crop

        filter_str = builder(src, dst)
        is_complex = strategy == "pad-blur"
        return filter_str, is_complex


class WatermarkBuilder:
    """Builds watermark overlay filter components."""

    POSITIONS = {
        "top-left": "x={m}:y={m}",
        "top-right": "x=W-w-{m}:y={m}",
        "bottom-left": "x={m}:y=H-h-{m}",
        "bottom-right": "x=W-w-{m}:y=H-h-{m}",
        "center": "x=(W-w)/2:y=(H-h)/2",
    }

    @classmethod
    def build_overlay(
        cls,
        position: str = "bottom-right",
        opacity: float = 0.6,
        size_percent: float = 0.12,
        margin: int = 24,
    ) -> str:
        """
        Build watermark filter fragment.
        Assumes: [base] is the processed video stream, input[1] is the watermark.
        Output: unnamed stream (auto-selected as output).
        """
        pos_template = cls.POSITIONS.get(position, cls.POSITIONS["bottom-right"])
        pos = pos_template.format(m=margin)

        return (
            f"[1:v]format=rgba,"
            f"scale=iw*{size_percent}:-1:flags=lanczos,"
            f"colorchannelmixer=aa={opacity}[wm_ready];"
            f"[base][wm_ready]overlay={pos}"
        )


# ─── Export Engine ─────────────────────────────────────────────────────────────

@dataclass
class ExportResult:
    """Result of a single format export."""
    success: bool
    format_id: str
    aspect_ratio: str
    output_path: Optional[str] = None
    dimensions: Optional[str] = None
    file_size_mb: float = 0.0
    elapsed_seconds: float = 0.0
    error: Optional[str] = None

    def to_dict(self) -> dict:
        d = {
            "success": self.success,
            "format": self.format_id,
            "aspect_ratio": self.aspect_ratio,
        }
        if self.success:
            d.update({
                "output": self.output_path,
                "dimensions": self.dimensions,
                "file_size_mb": self.file_size_mb,
                "elapsed_seconds": self.elapsed_seconds,
            })
        else:
            d["error"] = self.error
        return d


def export_single(
    input_path: str,
    output_path: str,
    fmt_config: FormatConfig,
    quality: QualityPreset,
    video_info: VideoInfo,
    strategy_override: Optional[str] = None,
    watermark_path: Optional[str] = None,
    watermark_position: str = "bottom-right",
    watermark_opacity: float = 0.6,
    watermark_size: float = 0.12,
    watermark_margin: int = 24,
) -> ExportResult:
    """Export video to a single format/aspect ratio."""
    ffmpeg = find_ffmpeg()

    # Determine target resolution from quality preset
    res_key = quality.scale_key
    if res_key in fmt_config.resolutions:
        target_res = fmt_config.resolutions[res_key].even
    else:
        # Fallback: scale from default
        base = fmt_config.default_res
        target_res = Resolution(
            width=int(base.width * quality.scale_factor),
            height=int(base.height * quality.scale_factor),
        ).even

    # Determine crop strategy
    strategy = strategy_override or fmt_config.crop_strategy

    # Build video filter
    vf_str, is_complex = FilterGraphBuilder.build(strategy, video_info, target_res)

    # Determine if watermark is needed
    has_watermark = watermark_path and os.path.isfile(watermark_path)

    # ─── Build FFmpeg command ───────────────────────────────────────────
    cmd = [ffmpeg, "-y", "-hide_banner", "-loglevel", "warning"]
    cmd.extend(["-i", input_path])

    if has_watermark:
        cmd.extend(["-i", watermark_path])

        # Construct combined filter_complex: video processing -> [base] -> watermark overlay
        wm_overlay = WatermarkBuilder.build_overlay(
            position=watermark_position,
            opacity=watermark_opacity,
            size_percent=watermark_size,
            margin=watermark_margin,
        )

        if is_complex:
            # pad-blur already uses split/overlay -> produces unnamed output
            # Label its output as [base] for watermark chaining
            vf_labeled = f"[0:v]{vf_str}[base]"
            full_filter = f"{vf_labeled};{wm_overlay}"
        else:
            # Simple filter (center-crop, stretch) -> wrap into complex graph
            full_filter = f"[0:v]{vf_str}[base];{wm_overlay}"

        cmd.extend(["-filter_complex", full_filter])

        # Must explicitly map audio since we use filter_complex
        if video_info.has_audio:
            cmd.extend(["-map", "0:a"])

    else:
        if is_complex:
            cmd.extend(["-filter_complex", f"[0:v]{vf_str}"])
            if video_info.has_audio:
                cmd.extend(["-map", "0:a"])
        else:
            cmd.extend(["-vf", vf_str])

    # ─── Encoding parameters ───────────────────────────────────────────
    cmd.extend([
        "-c:v", "libx264",
        "-crf", str(quality.crf),
        "-preset", quality.preset,
        "-profile:v", "high",
        "-level:v", "4.2",
        "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709",
        "-color_trc", "bt709",
        "-colorspace", "bt709",
    ])

    # Audio encoding
    if video_info.has_audio:
        cmd.extend([
            "-c:a", "aac",
            "-b:a", quality.audio_bitrate,
            "-ar", "48000",
            "-ac", "2",
        ])
    else:
        cmd.extend(["-an"])

    # Container settings
    cmd.extend([
        "-movflags", "+faststart",
        "-brand", "mp42",
        output_path,
    ])

    # ─── Execute ───────────────────────────────────────────────────────
    start = time.time()
    logger.info(
        f"  |- {fmt_config.name} -> {target_res} | "
        f"strategy={strategy} | crf={quality.crf} | preset={quality.preset}"
    )

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=7200,  # 2 hour max per export
        )
        elapsed = time.time() - start

        if result.returncode != 0:
            stderr_tail = result.stderr[-800:] if result.stderr else "Unknown error"
            logger.error(f"  |  FAILED: {stderr_tail[:200]}")
            return ExportResult(
                success=False,
                format_id=fmt_config.id,
                aspect_ratio=fmt_config.aspect_ratio,
                elapsed_seconds=round(elapsed, 2),
                error=stderr_tail,
            )

        file_size = os.path.getsize(output_path) if os.path.exists(output_path) else 0
        file_size_mb = round(file_size / (1024 * 1024), 2)
        logger.info(f"  |  OK {elapsed:.1f}s | {file_size_mb} MB -> {Path(output_path).name}")

        return ExportResult(
            success=True,
            format_id=fmt_config.id,
            aspect_ratio=fmt_config.aspect_ratio,
            output_path=output_path,
            dimensions=str(target_res),
            file_size_mb=file_size_mb,
            elapsed_seconds=round(elapsed, 2),
        )

    except subprocess.TimeoutExpired:
        logger.error("  |  TIMEOUT: Export exceeded 2 hour limit")
        return ExportResult(
            success=False,
            format_id=fmt_config.id,
            aspect_ratio=fmt_config.aspect_ratio,
            error="Export timeout (>2h)",
        )
    except Exception as e:
        logger.error(f"  |  ERROR: {e}")
        return ExportResult(
            success=False,
            format_id=fmt_config.id,
            aspect_ratio=fmt_config.aspect_ratio,
            error=str(e),
        )


def multi_format_export(
    input_path: str,
    formats: List[str],
    output_dir: str,
    quality_name: str = "standard",
    strategy_override: Optional[str] = None,
    watermark_path: Optional[str] = None,
    watermark_position: str = "bottom-right",
    watermark_opacity: float = 0.6,
    watermark_size: float = 0.12,
) -> List[ExportResult]:
    """
    Export a single video to multiple aspect ratio formats.

    Args:
        input_path: Path to source video
        formats: List of aspect ratios e.g. ["9:16", "16:9", "1:1"]
        output_dir: Directory for output files
        quality_name: Quality preset name
        strategy_override: Override crop strategy for all formats
        watermark_path: Path to watermark PNG (optional)
        watermark_position: Position of watermark
        watermark_opacity: Watermark opacity (0.0 - 1.0)
        watermark_size: Watermark size as fraction of output width

    Returns:
        List of ExportResult objects
    """
    # Load configuration
    config = load_config()
    available_formats = config["formats"]
    quality_presets = config["quality_presets"]

    # Validate quality
    if quality_name not in quality_presets:
        logger.error(f"Unknown quality '{quality_name}'. Available: {list(quality_presets.keys())}")
        sys.exit(1)
    quality = parse_quality_preset(quality_presets[quality_name])

    # Validate formats
    valid_formats: List[Tuple[str, FormatConfig]] = []
    for fmt_key in formats:
        if fmt_key in available_formats:
            valid_formats.append((fmt_key, parse_format_config(fmt_key, available_formats[fmt_key])))
        else:
            logger.warning(f"Unknown format '{fmt_key}'. Available: {list(available_formats.keys())}")

    if not valid_formats:
        logger.error("No valid formats specified.")
        sys.exit(1)

    # Create output directory
    os.makedirs(output_dir, exist_ok=True)

    # Probe input video
    logger.info(f"Probing source: {input_path}")
    video_info = probe_video(input_path)
    input_stem = Path(input_path).stem

    # Print header
    separator = "=" * 64
    print("\n" + separator)
    print("  ReelNex Multi-Format Export Engine v2.0")
    print(separator)
    print(f"  Source:     {Path(input_path).name}")
    print(f"  Resolution: {video_info.width}x{video_info.height} ({video_info.resolution_label})")
    print(f"  Duration:   {video_info.duration:.1f}s | FPS: {video_info.fps}")
    print(f"  Codec:      {video_info.codec} | Bitrate: {video_info.bitrate} kbps")
    print(f"  Quality:    {quality.label} (CRF {quality.crf}, {quality.preset})")
    print(f"  Output:     {output_dir}")
    fmt_list_str = ", ".join(f[0] for f in valid_formats)
    print(f"  Formats:    {fmt_list_str}")
    if watermark_path:
        wm_pct = int(watermark_opacity * 100)
        print(f"  Watermark:  {Path(watermark_path).name} ({watermark_position}, {wm_pct}%)")
    if strategy_override:
        print(f"  Strategy:   {strategy_override} (override)")
    print("~" * 64)

    # Export each format
    results: List[ExportResult] = []
    total_start = time.time()

    for i, (fmt_key, fmt_config) in enumerate(valid_formats, 1):
        print(f"\n  [{i}/{len(valid_formats)}] {fmt_config.name}")
        output_filename = f"{input_stem}{fmt_config.suffix}.mp4"
        output_path = os.path.join(output_dir, output_filename)

        result = export_single(
            input_path=input_path,
            output_path=output_path,
            fmt_config=fmt_config,
            quality=quality,
            video_info=video_info,
            strategy_override=strategy_override,
            watermark_path=watermark_path,
            watermark_position=watermark_position,
            watermark_opacity=watermark_opacity,
            watermark_size=watermark_size,
        )
        results.append(result)

    total_elapsed = time.time() - total_start
    successful = sum(1 for r in results if r.success)

    # Print summary
    print("\n" + separator)
    print("  EXPORT COMPLETE")
    print(f"  {successful}/{len(results)} formats exported successfully")
    total_size = sum(r.file_size_mb for r in results if r.success)
    print(f"  Total size: {total_size:.1f} MB | Time: {total_elapsed:.1f}s")
    print(separator + "\n")

    # Write manifest
    manifest = {
        "version": "2.0",
        "input": {
            "path": input_path,
            "width": video_info.width,
            "height": video_info.height,
            "duration": video_info.duration,
            "fps": video_info.fps,
            "codec": video_info.codec,
        },
        "settings": {
            "quality": quality_name,
            "strategy_override": strategy_override,
            "watermark": watermark_path,
        },
        "exports": [r.to_dict() for r in results],
        "summary": {
            "total_formats": len(results),
            "successful": successful,
            "failed": len(results) - successful,
            "total_size_mb": round(total_size, 2),
            "total_elapsed_seconds": round(total_elapsed, 2),
        },
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    manifest_path = os.path.join(output_dir, f"{input_stem}_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    logger.info(f"Manifest saved: {manifest_path}")

    return results


# ─── CLI ───────────────────────────────────────────────────────────────────────

def cli():
    """Command-line interface."""
    parser = argparse.ArgumentParser(
        prog="export_formats",
        description="ReelNex Multi-Format Video Export — export one video to multiple aspect ratios",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python export_formats.py --input video.mp4 --formats 9:16,16:9,1:1 --output-dir exports/
  python export_formats.py --input video.mp4 --formats 9:16 --quality high
  python export_formats.py --input video.mp4 --formats 16:9,1:1 --strategy pad-blur
  python export_formats.py --input video.mp4 --formats 9:16 --watermark logo.png --wm-position bottom-right
  python export_formats.py --input video.mp4 --info
  python export_formats.py --list-formats
        """,
    )

    # Required
    parser.add_argument(
        "--input", "-i",
        help="Input video file path",
    )

    # Formats
    parser.add_argument(
        "--formats", "-f",
        default="9:16,16:9,1:1",
        help="Comma-separated aspect ratios to export (default: 9:16,16:9,1:1)",
    )

    # Quality
    parser.add_argument(
        "--quality", "-q",
        default="standard",
        choices=["draft", "standard", "high", "ultra"],
        help="Quality preset (default: standard)",
    )

    # Output
    parser.add_argument(
        "--output-dir", "-o",
        default=None,
        help="Output directory (default: ./exports/ next to input)",
    )

    # Strategy override
    parser.add_argument(
        "--strategy", "-s",
        default=None,
        choices=["center-crop", "pad-blur", "smart-crop", "stretch"],
        help="Override crop/resize strategy for all formats",
    )

    # Watermark
    parser.add_argument(
        "--watermark", "-w",
        default=None,
        help="Watermark/logo image (PNG with alpha channel recommended)",
    )
    parser.add_argument(
        "--wm-position",
        default="bottom-right",
        choices=["top-left", "top-right", "bottom-left", "bottom-right", "center"],
        help="Watermark position (default: bottom-right)",
    )
    parser.add_argument(
        "--wm-opacity",
        type=float,
        default=0.6,
        help="Watermark opacity 0.0-1.0 (default: 0.6)",
    )
    parser.add_argument(
        "--wm-size",
        type=float,
        default=0.12,
        help="Watermark size as fraction of output width (default: 0.12)",
    )

    # Utility flags
    parser.add_argument("--info", action="store_true", help="Show input video info and exit")
    parser.add_argument("--list-formats", action="store_true", help="List available export formats and exit")
    parser.add_argument("--verbose", "-v", action="store_true", help="Enable verbose/debug logging")
    parser.add_argument("--json", action="store_true", help="Output results as JSON to stdout")

    args = parser.parse_args()

    # Verbose mode
    if args.verbose:
        logging.getLogger().setLevel(logging.DEBUG)

    # ─── List formats mode ─────────────────────────────────────────────
    if args.list_formats:
        config = load_config()
        print("\nAvailable Export Formats:")
        line = "-" * 60
        print(line)
        for key, data in config["formats"].items():
            res = data["resolutions"]["hd"]
            platforms = ", ".join(data.get("platforms", [])[:3])
            print(f"  {key:8s} | {data['name']:30s} | {res['width']}x{res['height']} | {platforms}")
        print(line)
        print("\nQuality Presets:")
        print(line)
        for key, data in config["quality_presets"].items():
            print(f"  {key:10s} | {data['label']:20s} | CRF {data['crf']}, {data['preset']}")
        print(line)
        print("\nCrop Strategies:")
        print(line)
        for key, data in config["crop_strategies"].items():
            print(f"  {key:12s} | {data['description']}")
        print(line)
        print()
        sys.exit(0)

    # Require input for other modes
    if not args.input:
        parser.error("--input is required (unless using --list-formats)")

    input_path = os.path.abspath(args.input)
    if not os.path.isfile(input_path):
        logger.error(f"Input file not found: {input_path}")
        sys.exit(1)

    # ─── Info mode ─────────────────────────────────────────────────────
    if args.info:
        info = probe_video(input_path)
        line = "-" * 50
        print("\n" + line)
        print(f"  Video Info: {Path(input_path).name}")
        print(line)
        print(f"  Resolution:  {info.width}x{info.height} ({info.resolution_label})")
        print(f"  Duration:    {info.duration:.2f}s ({info.duration/60:.1f} min)")
        print(f"  FPS:         {info.fps}")
        print(f"  Codec:       {info.codec}")
        print(f"  Bitrate:     {info.bitrate} kbps")
        audio_str = "Yes" if info.has_audio else "No"
        print(f"  Audio:       {audio_str}")
        print(f"  Aspect:      {info.aspect_ratio:.4f} ({info.width}:{info.height})")
        print(line + "\n")
        sys.exit(0)

    # ─── Parse formats ─────────────────────────────────────────────────
    format_list = [f.strip() for f in args.formats.split(",") if f.strip()]

    # Determine output directory
    output_dir = args.output_dir or os.path.join(os.path.dirname(input_path), "exports")

    # Validate watermark
    if args.watermark and not os.path.isfile(os.path.abspath(args.watermark)):
        logger.error(f"Watermark file not found: {args.watermark}")
        sys.exit(1)

    watermark_abs = os.path.abspath(args.watermark) if args.watermark else None

    # ─── Run export ────────────────────────────────────────────────────
    results = multi_format_export(
        input_path=input_path,
        formats=format_list,
        output_dir=output_dir,
        quality_name=args.quality,
        strategy_override=args.strategy,
        watermark_path=watermark_abs,
        watermark_position=args.wm_position,
        watermark_opacity=args.wm_opacity,
        watermark_size=args.wm_size,
    )

    # JSON output mode
    if args.json:
        output = {
            "results": [r.to_dict() for r in results],
            "all_success": all(r.success for r in results),
        }
        print(json.dumps(output, indent=2))

    # Exit code
    if all(r.success for r in results):
        sys.exit(0)
    elif any(r.success for r in results):
        sys.exit(0)  # Partial success is acceptable
    else:
        sys.exit(1)


if __name__ == "__main__":
    cli()

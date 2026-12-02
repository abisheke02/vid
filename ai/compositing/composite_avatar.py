#!/usr/bin/env python3
"""
composite_avatar.py — ReelNex Avatar Compositing Engine (Pillow)

Place a transparent-background avatar image onto solid colors, gradient
backgrounds, or custom background images. Designed for social media
avatars, thumbnails, and video frame compositing.

Usage:
  python composite_avatar.py --avatar nobg.png --background "#1B3A5C" --size 1080x1920
  python composite_avatar.py --avatar nobg.png --background gradient:top:#0A1628,bottom:#1B3A5C --size 1080x1920
  python composite_avatar.py --avatar nobg.png --background office.jpg --size 1080x1920
  python composite_avatar.py --avatar nobg.png --background preset:midnight-navy --size 1080x1920
  python composite_avatar.py --avatar nobg.png --background "#1B3A5C" --size 1080x1920 --position bottom-center --scale 0.85
  python composite_avatar.py --list-backgrounds

Dependencies:
  pip install Pillow numpy
"""

import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
    import numpy as np
except ImportError as e:
    print(f"ERROR: Missing dependency: {e}")
    print("Run: pip install Pillow numpy")
    sys.exit(1)


# ═══════════════════════════════════════════════════════════════════════════════
# CONSTANTS
# ═══════════════════════════════════════════════════════════════════════════════

SCRIPT_DIR = Path(__file__).parent
BACKGROUNDS_JSON = SCRIPT_DIR / "backgrounds.json"

DEFAULT_SIZE = (1080, 1920)  # 9:16 portrait
DEFAULT_POSITION = "bottom-center"
DEFAULT_SCALE = 0.9
DEFAULT_QUALITY = 95

POSITIONS = {
    "center":        (0.5, 0.5),
    "top-center":    (0.5, 0.25),
    "bottom-center": (0.5, 0.75),
    "top-left":      (0.25, 0.25),
    "top-right":     (0.75, 0.25),
    "bottom-left":   (0.25, 0.75),
    "bottom-right":  (0.75, 0.75),
}


# ═══════════════════════════════════════════════════════════════════════════════
# COLOR UTILITIES
# ═══════════════════════════════════════════════════════════════════════════════

def parse_color(color_str: str) -> tuple:
    """Parse hex color string to RGBA tuple."""
    color_str = color_str.strip().lstrip("#")
    if len(color_str) == 8:
        # RGBA
        return tuple(int(color_str[i:i+2], 16) for i in (0, 2, 4, 6))
    elif len(color_str) == 6:
        return (*tuple(int(color_str[i:i+2], 16) for i in (0, 2, 4)), 255)
    elif len(color_str) == 3:
        return (*tuple(int(c * 2, 16) for c in color_str), 255)
    else:
        raise ValueError(f"Invalid color format: #{color_str}")


def interpolate_color(c1: tuple, c2: tuple, t: float) -> tuple:
    """Linear interpolation between two RGBA colors."""
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(len(c1)))


# ═══════════════════════════════════════════════════════════════════════════════
# BACKGROUND GENERATORS
# ═══════════════════════════════════════════════════════════════════════════════

def create_solid_background(size: tuple, color: str) -> Image.Image:
    """Create a solid color background."""
    rgba = parse_color(color)
    return Image.new("RGBA", size, rgba)


def create_gradient_background(size: tuple, spec: str) -> Image.Image:
    """
    Create a gradient background from spec string.

    Formats:
      gradient:top:#COLOR1,bottom:#COLOR2             (vertical)
      gradient:left:#COLOR1,right:#COLOR2             (horizontal)
      gradient:radial:#COLOR1,#COLOR2                 (radial)
      gradient:diagonal:#COLOR1,#COLOR2               (diagonal TL→BR)
    """
    parts = spec.split(":")
    if len(parts) < 3:
        raise ValueError(f"Invalid gradient spec: {spec}")

    gradient_type = parts[1].lower()
    color_spec = ":".join(parts[2:])  # Rejoin in case colors have colons

    # Parse colors from spec
    colors_raw = color_spec.split(",")

    if gradient_type in ("top", "vertical"):
        # top:#AAA,bottom:#BBB
        c1_str = colors_raw[0].split("#")[-1]
        c2_str = colors_raw[1].split("#")[-1]
        c1 = parse_color(c1_str)
        c2 = parse_color(c2_str)
        return _render_linear_gradient(size, c1, c2, direction="vertical")

    elif gradient_type in ("left", "horizontal"):
        c1_str = colors_raw[0].split("#")[-1]
        c2_str = colors_raw[1].split("#")[-1]
        c1 = parse_color(c1_str)
        c2 = parse_color(c2_str)
        return _render_linear_gradient(size, c1, c2, direction="horizontal")

    elif gradient_type == "radial":
        c1_str = colors_raw[0].lstrip("#")
        c2_str = colors_raw[1].lstrip("#")
        c1 = parse_color(c1_str)
        c2 = parse_color(c2_str)
        return _render_radial_gradient(size, c1, c2)

    elif gradient_type == "diagonal":
        c1_str = colors_raw[0].lstrip("#")
        c2_str = colors_raw[1].lstrip("#")
        c1 = parse_color(c1_str)
        c2 = parse_color(c2_str)
        return _render_linear_gradient(size, c1, c2, direction="diagonal")

    else:
        raise ValueError(f"Unknown gradient type: {gradient_type}")


def _render_linear_gradient(size: tuple, c1: tuple, c2: tuple, direction: str) -> Image.Image:
    """Render a linear gradient image."""
    w, h = size
    arr = np.zeros((h, w, 4), dtype=np.uint8)

    if direction == "vertical":
        for y in range(h):
            t = y / max(h - 1, 1)
            color = interpolate_color(c1, c2, t)
            arr[y, :] = color
    elif direction == "horizontal":
        for x in range(w):
            t = x / max(w - 1, 1)
            color = interpolate_color(c1, c2, t)
            arr[:, x] = color
    elif direction == "diagonal":
        for y in range(h):
            for x in range(w):
                t = (x / max(w - 1, 1) + y / max(h - 1, 1)) / 2.0
                color = interpolate_color(c1, c2, t)
                arr[y, x] = color

    return Image.fromarray(arr, "RGBA")


def _render_radial_gradient(size: tuple, c1: tuple, c2: tuple) -> Image.Image:
    """Render a radial gradient image (center → edge)."""
    w, h = size
    cx, cy = w / 2, h / 2
    max_dist = math.sqrt(cx * cx + cy * cy)

    # Use numpy for performance
    y_coords, x_coords = np.mgrid[0:h, 0:w]
    dist = np.sqrt((x_coords - cx) ** 2 + (y_coords - cy) ** 2)
    t = np.clip(dist / max_dist, 0, 1)

    arr = np.zeros((h, w, 4), dtype=np.uint8)
    for i in range(4):
        arr[:, :, i] = (c1[i] + (c2[i] - c1[i]) * t).astype(np.uint8)

    return Image.fromarray(arr, "RGBA")


def load_image_background(path: str, size: tuple) -> Image.Image:
    """Load and resize/crop background image to target size."""
    img = Image.open(path).convert("RGBA")

    # Calculate cover crop (fill target size without black bars)
    target_w, target_h = size
    img_w, img_h = img.size
    scale = max(target_w / img_w, target_h / img_h)
    new_w = int(img_w * scale)
    new_h = int(img_h * scale)
    img = img.resize((new_w, new_h), Image.LANCZOS)

    # Center crop
    left = (new_w - target_w) // 2
    top = (new_h - target_h) // 2
    img = img.crop((left, top, left + target_w, top + target_h))

    return img


def load_preset_background(preset_name: str, size: tuple) -> Image.Image:
    """Load a named background preset from backgrounds.json."""
    if not BACKGROUNDS_JSON.exists():
        raise FileNotFoundError(f"Backgrounds config not found: {BACKGROUNDS_JSON}")

    with open(BACKGROUNDS_JSON, "r", encoding="utf-8") as f:
        presets = json.load(f)

    # Find matching preset
    preset = None
    for p in presets.get("backgrounds", presets if isinstance(presets, list) else []):
        if p.get("id") == preset_name or p.get("name", "").lower() == preset_name.lower():
            preset = p
            break

    if not preset:
        available = [p.get("id", p.get("name", "?")) for p in
                     (presets.get("backgrounds", presets) if isinstance(presets, dict) else presets)]
        raise ValueError(
            f"Preset '{preset_name}' not found. Available: {', '.join(available)}"
        )

    bg_type = preset.get("type", "solid")

    if bg_type == "solid":
        return create_solid_background(size, preset["color"])
    elif bg_type == "gradient":
        c1 = parse_color(preset["colors"][0])
        c2 = parse_color(preset["colors"][1])
        direction = preset.get("direction", "vertical")
        return _render_linear_gradient(size, c1, c2, direction)
    elif bg_type == "radial":
        c1 = parse_color(preset["colors"][0])
        c2 = parse_color(preset["colors"][1])
        return _render_radial_gradient(size, c1, c2)
    elif bg_type == "image":
        img_path = preset.get("path", "")
        if not os.path.isabs(img_path):
            img_path = str(SCRIPT_DIR / img_path)
        return load_image_background(img_path, size)
    else:
        raise ValueError(f"Unknown preset type: {bg_type}")


# ═══════════════════════════════════════════════════════════════════════════════
# COMPOSITING ENGINE
# ═══════════════════════════════════════════════════════════════════════════════

def composite_avatar(
    avatar_path: str,
    background_spec: str,
    output_path: str,
    size: tuple = DEFAULT_SIZE,
    position: str = DEFAULT_POSITION,
    scale: float = DEFAULT_SCALE,
    offset_x: int = 0,
    offset_y: int = 0,
    shadow: bool = False,
    shadow_opacity: float = 0.4,
    shadow_blur: int = 20,
    shadow_offset: tuple = (0, 15),
    border_radius: int = 0,
    quality: int = DEFAULT_QUALITY,
) -> bool:
    """
    Composite an avatar onto a background.

    Args:
        avatar_path: Path to transparent-background avatar image
        background_spec: Color hex, gradient spec, image path, or preset name
        output_path: Where to save the result
        size: Output canvas size (width, height)
        position: Named position on canvas
        scale: Avatar scale relative to canvas width (0.1-2.0)
        offset_x: Horizontal pixel offset from position
        offset_y: Vertical pixel offset from position
        shadow: Whether to add a drop shadow behind avatar
        shadow_opacity: Shadow opacity (0-1)
        shadow_blur: Shadow blur radius
        shadow_offset: Shadow (x, y) offset
        border_radius: Round avatar corners (0 = no rounding)
        quality: JPEG quality (1-100)

    Returns:
        True on success, False on failure
    """
    # ─── Load avatar ───
    if not os.path.exists(avatar_path):
        print(f"ERROR: Avatar not found: {avatar_path}")
        return False

    try:
        avatar = Image.open(avatar_path).convert("RGBA")
    except Exception as e:
        print(f"ERROR: Cannot open avatar: {e}")
        return False

    # ─── Generate background ───
    try:
        bg = _resolve_background(background_spec, size)
    except Exception as e:
        print(f"ERROR: Cannot create background: {e}")
        return False

    # ─── Scale avatar ───
    target_w = int(size[0] * scale)
    aspect = avatar.width / avatar.height
    target_h = int(target_w / aspect)

    # Clamp to canvas bounds
    if target_h > size[1]:
        target_h = size[1]
        target_w = int(target_h * aspect)

    avatar_resized = avatar.resize((target_w, target_h), Image.LANCZOS)

    # ─── Apply border radius ───
    if border_radius > 0:
        avatar_resized = _apply_border_radius(avatar_resized, border_radius)

    # ─── Calculate position ───
    anchor = POSITIONS.get(position, POSITIONS["bottom-center"])
    paste_x = int(anchor[0] * size[0] - target_w / 2) + offset_x
    paste_y = int(anchor[1] * size[1] - target_h / 2) + offset_y

    # ─── Drop shadow ───
    if shadow:
        shadow_layer = _create_shadow(
            avatar_resized, shadow_opacity, shadow_blur, shadow_offset
        )
        sx = paste_x + shadow_offset[0]
        sy = paste_y + shadow_offset[1]
        bg.paste(shadow_layer, (sx, sy), shadow_layer)

    # ─── Composite avatar onto background ───
    bg.paste(avatar_resized, (paste_x, paste_y), avatar_resized)

    # ─── Save ───
    try:
        os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
        ext = os.path.splitext(output_path)[1].lower()

        if ext in (".jpg", ".jpeg"):
            bg.convert("RGB").save(output_path, "JPEG", quality=quality, optimize=True)
        elif ext == ".webp":
            bg.save(output_path, "WEBP", quality=quality)
        else:
            bg.save(output_path, "PNG", optimize=True)

        return True
    except Exception as e:
        print(f"ERROR: Cannot save output: {e}")
        return False


def _resolve_background(spec: str, size: tuple) -> Image.Image:
    """Resolve background spec to a Pillow image."""
    spec = spec.strip()

    # Hex color
    if spec.startswith("#") or (len(spec) in (3, 6, 8) and all(c in "0123456789abcdefABCDEF" for c in spec)):
        return create_solid_background(size, spec)

    # Gradient
    if spec.startswith("gradient:"):
        return create_gradient_background(size, spec)

    # Preset
    if spec.startswith("preset:"):
        preset_name = spec[len("preset:"):]
        return load_preset_background(preset_name, size)

    # File path
    if os.path.exists(spec):
        return load_image_background(spec, size)

    # Try as preset name directly
    if BACKGROUNDS_JSON.exists():
        try:
            return load_preset_background(spec, size)
        except ValueError:
            pass

    raise ValueError(
        f"Cannot resolve background: '{spec}'. "
        f"Use a hex color (#RRGGBB), gradient:..., preset:<name>, or file path."
    )


def _create_shadow(image: Image.Image, opacity: float, blur: int, offset: tuple) -> Image.Image:
    """Create a drop shadow for the given image."""
    # Create shadow from alpha channel
    shadow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    alpha = image.split()[3]
    shadow_alpha = alpha.point(lambda x: int(x * opacity))
    shadow.putalpha(shadow_alpha)

    # Apply blur
    if blur > 0:
        shadow = shadow.filter(ImageFilter.GaussianBlur(radius=blur))

    return shadow


def _apply_border_radius(image: Image.Image, radius: int) -> Image.Image:
    """Apply rounded corners to an image."""
    mask = Image.new("L", image.size, 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle(
        [(0, 0), (image.width - 1, image.height - 1)],
        radius=radius,
        fill=255,
    )
    result = image.copy()
    result.putalpha(mask)
    return result


# ═══════════════════════════════════════════════════════════════════════════════
# BATCH PROCESSING
# ═══════════════════════════════════════════════════════════════════════════════

def batch_composite(
    avatar_path: str,
    backgrounds: list,
    output_dir: str,
    size: tuple = DEFAULT_SIZE,
    position: str = DEFAULT_POSITION,
    scale: float = DEFAULT_SCALE,
    **kwargs,
) -> int:
    """
    Composite one avatar onto multiple backgrounds.

    Returns:
        Number of successful composites.
    """
    os.makedirs(output_dir, exist_ok=True)
    success_count = 0
    total = len(backgrounds)

    for i, bg_spec in enumerate(backgrounds):
        name = bg_spec.get("id", bg_spec.get("name", f"bg_{i:03d}"))
        # Determine output format
        ext = ".png"
        if bg_spec.get("type") in ("solid", "gradient", "radial"):
            ext = ".png"

        out_path = os.path.join(output_dir, f"{name}{ext}")

        # Determine spec string
        bg_type = bg_spec.get("type", "solid")
        if bg_type == "solid":
            spec = bg_spec.get("color", "#000000")
        elif bg_type in ("gradient", "radial"):
            colors = bg_spec.get("colors", ["#000000", "#333333"])
            direction = bg_spec.get("direction", "vertical")
            if bg_type == "radial":
                spec = f"gradient:radial:{colors[0]},{colors[1]}"
            else:
                spec = f"gradient:{direction}:{colors[0]},{colors[1]}"
        else:
            spec = bg_spec.get("path", bg_spec.get("color", "#000000"))

        ok = composite_avatar(
            avatar_path, spec, out_path,
            size=size, position=position, scale=scale,
            **kwargs,
        )

        if ok:
            success_count += 1

        # Progress
        pct = (i + 1) / total * 100
        status = "✓" if ok else "✗"
        sys.stdout.write(f"\r  [{status}] {i+1}/{total} ({pct:.0f}%) — {name}")
        sys.stdout.flush()

    print()
    return success_count


# ═══════════════════════════════════════════════════════════════════════════════
# LIST BACKGROUNDS
# ═══════════════════════════════════════════════════════════════════════════════

def list_backgrounds():
    """Print available background presets."""
    if not BACKGROUNDS_JSON.exists():
        print(f"No backgrounds.json found at: {BACKGROUNDS_JSON}")
        return

    with open(BACKGROUNDS_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)

    backgrounds = data.get("backgrounds", data) if isinstance(data, dict) else data

    print()
    print("═" * 60)
    print("  Available Background Presets")
    print("═" * 60)
    print()
    print(f"  {'ID':<25} {'Type':<10} {'Description'}")
    print(f"  {'─'*25} {'─'*10} {'─'*30}")

    for bg in backgrounds:
        bg_id = bg.get("id", "?")
        bg_type = bg.get("type", "solid")
        desc = bg.get("description", bg.get("name", ""))
        colors = bg.get("colors", [bg.get("color", "")])
        color_str = ", ".join(colors[:2]) if colors else ""
        print(f"  {bg_id:<25} {bg_type:<10} {desc}  [{color_str}]")

    print()
    print(f"  Total: {len(backgrounds)} presets")
    print()
    print("  Usage:")
    print("    python composite_avatar.py --avatar nobg.png --background preset:midnight-navy")
    print("    python composite_avatar.py --avatar nobg.png --background-all --output ./variants/")
    print()


# ═══════════════════════════════════════════════════════════════════════════════
# CLI ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def parse_size(size_str: str) -> tuple:
    """Parse 'WxH' string to (width, height) tuple."""
    parts = size_str.lower().split("x")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError(f"Invalid size format: {size_str}. Use WxH (e.g., 1080x1920)")
    return (int(parts[0]), int(parts[1]))


def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Avatar Compositing — Place avatars on backgrounds",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Avatar on solid color (portrait 9:16)
  python composite_avatar.py --avatar nobg.png --background "#1B3A5C" --size 1080x1920

  # Avatar on vertical gradient
  python composite_avatar.py --avatar nobg.png --background "gradient:top:#0A1628,bottom:#1B3A5C"

  # Avatar on background image
  python composite_avatar.py --avatar nobg.png --background office.jpg --size 1920x1080

  # Avatar with named preset
  python composite_avatar.py --avatar nobg.png --background preset:midnight-navy

  # Custom positioning and scale
  python composite_avatar.py --avatar nobg.png --background "#1B3A5C" --position center --scale 0.7

  # All presets batch render
  python composite_avatar.py --avatar nobg.png --background-all --output ./variants/ --size 1080x1920

  # With drop shadow
  python composite_avatar.py --avatar nobg.png --background "#FFFFFF" --shadow

  # List available presets
  python composite_avatar.py --list-backgrounds
        """,
    )

    parser.add_argument("--avatar", "-a", help="Input avatar image (transparent background)")
    parser.add_argument("--background", "--bg", "-b", help=(
        "Background: hex color (#RRGGBB), gradient spec, preset name, or image file path"
    ))
    parser.add_argument("--background-all", action="store_true",
                        help="Render avatar on ALL presets from backgrounds.json")
    parser.add_argument("--output", "-o", default=None,
                        help="Output file path (or directory for --background-all)")
    parser.add_argument("--size", "-s", type=parse_size, default=DEFAULT_SIZE,
                        help="Output size WxH (default: 1080x1920)")
    parser.add_argument("--position", "-p", default=DEFAULT_POSITION,
                        choices=list(POSITIONS.keys()),
                        help="Avatar position on canvas (default: bottom-center)")
    parser.add_argument("--scale", type=float, default=DEFAULT_SCALE,
                        help="Avatar scale relative to canvas width (default: 0.9)")
    parser.add_argument("--offset-x", type=int, default=0, help="Horizontal pixel offset")
    parser.add_argument("--offset-y", type=int, default=0, help="Vertical pixel offset")
    parser.add_argument("--shadow", action="store_true", help="Add drop shadow behind avatar")
    parser.add_argument("--shadow-opacity", type=float, default=0.4)
    parser.add_argument("--shadow-blur", type=int, default=20)
    parser.add_argument("--border-radius", type=int, default=0, help="Round avatar corners (px)")
    parser.add_argument("--quality", type=int, default=DEFAULT_QUALITY, help="JPEG quality (1-100)")
    parser.add_argument("--list-backgrounds", action="store_true", help="List available background presets")

    args = parser.parse_args()

    # ─── List backgrounds mode ───
    if args.list_backgrounds:
        list_backgrounds()
        sys.exit(0)

    # ─── Validate required args ───
    if not args.avatar:
        parser.error("--avatar is required (unless using --list-backgrounds)")

    if not args.background and not args.background_all:
        parser.error("--background or --background-all is required")

    # ─── Header ───
    print()
    print("═" * 60)
    print("  ReelNex Avatar Compositing Engine")
    print("═" * 60)
    print(f"  Avatar: {args.avatar}")
    print(f"  Size: {args.size[0]}x{args.size[1]}")
    print(f"  Position: {args.position}")
    print(f"  Scale: {args.scale}")
    if args.background_all:
        print(f"  Mode: Batch (all presets)")
        print(f"  Output: {args.output or './composited/'}")
    else:
        print(f"  Background: {args.background}")
        print(f"  Output: {args.output or 'auto'}")
    if args.shadow:
        print(f"  Shadow: opacity={args.shadow_opacity}, blur={args.shadow_blur}")
    print("═" * 60)
    print()

    start = time.time()

    # ─── Batch mode ───
    if args.background_all:
        if not BACKGROUNDS_JSON.exists():
            print(f"ERROR: backgrounds.json not found: {BACKGROUNDS_JSON}")
            sys.exit(1)

        with open(BACKGROUNDS_JSON, "r", encoding="utf-8") as f:
            data = json.load(f)
        backgrounds = data.get("backgrounds", data) if isinstance(data, dict) else data

        output_dir = args.output or "./composited/"
        count = batch_composite(
            args.avatar, backgrounds, output_dir,
            size=args.size, position=args.position, scale=args.scale,
            offset_x=args.offset_x, offset_y=args.offset_y,
            shadow=args.shadow, shadow_opacity=args.shadow_opacity,
            shadow_blur=args.shadow_blur, border_radius=args.border_radius,
            quality=args.quality,
        )

        elapsed = time.time() - start
        print()
        print("═" * 60)
        print(f"  ✅ Batch complete: {count}/{len(backgrounds)} composites")
        print(f"  Time: {elapsed:.1f}s")
        print(f"  Output: {os.path.abspath(output_dir)}")
        print("═" * 60)
        print()
        sys.exit(0 if count > 0 else 1)

    # ─── Single mode ───
    # Auto-generate output path if not specified
    if not args.output:
        avatar_name = Path(args.avatar).stem
        args.output = f"{avatar_name}_composited.png"

    success = composite_avatar(
        avatar_path=args.avatar,
        background_spec=args.background,
        output_path=args.output,
        size=args.size,
        position=args.position,
        scale=args.scale,
        offset_x=args.offset_x,
        offset_y=args.offset_y,
        shadow=args.shadow,
        shadow_opacity=args.shadow_opacity,
        shadow_blur=args.shadow_blur,
        shadow_offset=(0, 15),
        border_radius=args.border_radius,
        quality=args.quality,
    )

    elapsed = time.time() - start

    print()
    print("═" * 60)
    if success:
        size_kb = os.path.getsize(args.output) / 1024
        print(f"  ✅ Compositing complete!")
        print(f"  Time: {elapsed:.1f}s")
        print(f"  Output: {os.path.abspath(args.output)} ({size_kb:.0f} KB)")
    else:
        print(f"  ❌ Compositing failed")
    print("═" * 60)
    print()

    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()

"""
ReelNex — Subtitle Generator with Word-Level Highlighting
===========================================================
Converts transcribe_local.py JSON output to SRT/VTT with styled word highlighting.

Styles:
  • word_by_word  — Each word appears individually with precise timing
  • sentence      — Full sentence display with segment-level timing
  • karaoke       — Progressive word highlighting (current word bold/colored)

CLI:
  python generate_subtitles.py --input transcript.json --format srt --style word_by_word
  python generate_subtitles.py --input transcript.json --format vtt --style karaoke
  python generate_subtitles.py --input transcript.json --format all --style sentence
  python generate_subtitles.py --input transcript.json --format vtt --style karaoke --highlight-color yellow

Output:
  SRT  — Standard SubRip (compatible with all players)
  VTT  — WebVTT with cue styling (for web/HTML5 players)
  ASS  — Advanced SubStation Alpha (for ffmpeg burn-in with karaoke fx)
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import List, Optional


# ━━━ Constants ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

VALID_FORMATS = ["srt", "vtt", "ass", "all"]
VALID_STYLES = ["word_by_word", "sentence", "karaoke"]

# VTT highlight colors (CSS)
VTT_COLORS = {
    "yellow": "#FFE500",
    "cyan": "#00FFFF",
    "green": "#00FF88",
    "red": "#FF4444",
    "white": "#FFFFFF",
    "orange": "#FF8800",
}

# ASS colors (BGR format with alpha: &HAABBGGRR)
ASS_COLORS = {
    "yellow": "&H0000E5FF",
    "cyan": "&H00FFFF00",
    "green": "&H0088FF00",
    "red": "&H004444FF",
    "white": "&H00FFFFFF",
    "orange": "&H000088FF",
}


# ━━━ Timestamp Formatters ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def fmt_srt(seconds: float) -> str:
    """Format seconds → SRT timestamp: HH:MM:SS,mmm"""
    if seconds < 0:
        seconds = 0
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int(round((seconds % 1) * 1000))
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def fmt_vtt(seconds: float) -> str:
    """Format seconds → VTT timestamp: HH:MM:SS.mmm"""
    if seconds < 0:
        seconds = 0
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int(round((seconds % 1) * 1000))
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def fmt_ass(seconds: float) -> str:
    """Format seconds → ASS timestamp: H:MM:SS.cc"""
    if seconds < 0:
        seconds = 0
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    cs = int(round((seconds % 1) * 100))
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


# ━━━ Style: word_by_word ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def generate_word_by_word_srt(segments: List[dict], max_words: int = 3) -> str:
    """
    Generate SRT with word-level timing.
    Groups of max_words shown at a time with precise start/end.
    """
    lines = []
    cue_index = 1

    for seg in segments:
        words = seg.get("words", [])
        if not words:
            # Fallback to segment-level
            lines.append(str(cue_index))
            lines.append(f"{fmt_srt(seg['start'])} --> {fmt_srt(seg['end'])}")
            lines.append(seg["text"])
            lines.append("")
            cue_index += 1
            continue

        # Group words into chunks
        for i in range(0, len(words), max_words):
            chunk = words[i:i + max_words]
            start = chunk[0]["start"]
            end = chunk[-1]["end"]
            text = " ".join(w["word"] for w in chunk)

            lines.append(str(cue_index))
            lines.append(f"{fmt_srt(start)} --> {fmt_srt(end)}")
            lines.append(text)
            lines.append("")
            cue_index += 1

    return "\n".join(lines)


def generate_word_by_word_vtt(segments: List[dict], max_words: int = 3) -> str:
    """Generate VTT with word-level timing and position."""
    lines = ["WEBVTT", "Kind: captions", ""]
    cue_index = 1

    for seg in segments:
        words = seg.get("words", [])
        if not words:
            lines.append(str(cue_index))
            lines.append(f"{fmt_vtt(seg['start'])} --> {fmt_vtt(seg['end'])} align:center")
            lines.append(seg["text"])
            lines.append("")
            cue_index += 1
            continue

        for i in range(0, len(words), max_words):
            chunk = words[i:i + max_words]
            start = chunk[0]["start"]
            end = chunk[-1]["end"]
            text = " ".join(w["word"] for w in chunk)

            lines.append(str(cue_index))
            lines.append(f"{fmt_vtt(start)} --> {fmt_vtt(end)} align:center position:50%")
            lines.append(text)
            lines.append("")
            cue_index += 1

    return "\n".join(lines)


# ━━━ Style: sentence ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def generate_sentence_srt(segments: List[dict]) -> str:
    """Generate standard SRT with one segment per cue."""
    lines = []

    for i, seg in enumerate(segments, 1):
        lines.append(str(i))
        lines.append(f"{fmt_srt(seg['start'])} --> {fmt_srt(seg['end'])}")
        lines.append(seg["text"])
        lines.append("")

    return "\n".join(lines)


def generate_sentence_vtt(segments: List[dict]) -> str:
    """Generate standard VTT with segment-level cues."""
    lines = ["WEBVTT", "Kind: captions", ""]

    for i, seg in enumerate(segments, 1):
        lines.append(str(i))
        lines.append(f"{fmt_vtt(seg['start'])} --> {fmt_vtt(seg['end'])} align:center")
        lines.append(seg["text"])
        lines.append("")

    return "\n".join(lines)


# ━━━ Style: karaoke ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def generate_karaoke_srt(segments: List[dict], highlight_tag: str = "b") -> str:
    """
    Generate SRT with karaoke-style highlighting.
    Each cue shows the full sentence with the current word(s) bolded.
    Uses <b> or <i> tags (supported by some players).
    """
    lines = []
    cue_index = 1

    for seg in segments:
        words = seg.get("words", [])
        if not words:
            lines.append(str(cue_index))
            lines.append(f"{fmt_srt(seg['start'])} --> {fmt_srt(seg['end'])}")
            lines.append(seg["text"])
            lines.append("")
            cue_index += 1
            continue

        # Generate a cue per word showing full sentence with current word highlighted
        for w_idx, word in enumerate(words):
            start = word["start"]
            end = word["end"]

            # Build text with highlight on current word
            parts = []
            for j, w in enumerate(words):
                if j == w_idx:
                    parts.append(f"<{highlight_tag}>{w['word']}</{highlight_tag}>")
                else:
                    parts.append(w["word"])

            text = " ".join(parts)

            lines.append(str(cue_index))
            lines.append(f"{fmt_srt(start)} --> {fmt_srt(end)}")
            lines.append(text)
            lines.append("")
            cue_index += 1

    return "\n".join(lines)


def generate_karaoke_vtt(segments: List[dict], color: str = "yellow") -> str:
    """
    Generate VTT with karaoke word highlighting using CSS classes.
    Current word gets a highlight color, rest stay default.
    """
    hex_color = VTT_COLORS.get(color, VTT_COLORS["yellow"])

    lines = [
        "WEBVTT",
        "Kind: captions",
        "",
        "STYLE",
        f"::cue(.highlight) {{ color: {hex_color}; font-weight: bold; }}",
        "::cue(.dim) { opacity: 0.6; }",
        "",
    ]

    cue_index = 1

    for seg in segments:
        words = seg.get("words", [])
        if not words:
            lines.append(str(cue_index))
            lines.append(f"{fmt_vtt(seg['start'])} --> {fmt_vtt(seg['end'])} align:center")
            lines.append(seg["text"])
            lines.append("")
            cue_index += 1
            continue

        for w_idx, word in enumerate(words):
            start = word["start"]
            end = word["end"]

            # Full sentence with current word highlighted via <c.highlight>
            parts = []
            for j, w in enumerate(words):
                if j == w_idx:
                    parts.append(f"<c.highlight>{w['word']}</c>")
                elif j < w_idx:
                    parts.append(f"<c.dim>{w['word']}</c>")
                else:
                    parts.append(w["word"])

            text = " ".join(parts)

            lines.append(str(cue_index))
            lines.append(f"{fmt_vtt(start)} --> {fmt_vtt(end)} align:center position:50%")
            lines.append(text)
            lines.append("")
            cue_index += 1

    return "\n".join(lines)


def generate_karaoke_ass(segments: List[dict], color: str = "yellow") -> str:
    """
    Generate ASS with karaoke timing for ffmpeg burn-in.
    Uses \\kf (smooth fill) karaoke effect.
    """
    ass_color = ASS_COLORS.get(color, ASS_COLORS["yellow"])

    header = f"""[Script Info]
Title: ReelNex Karaoke Subtitles
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,72,&H00FFFFFF,{ass_color},&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,20,20,80,1
Style: Karaoke,Arial,72,&H00FFFFFF,{ass_color},&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,20,20,80,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events = []

    for seg in segments:
        words = seg.get("words", [])
        if not words:
            start = fmt_ass(seg["start"])
            end = fmt_ass(seg["end"])
            events.append(f"Dialogue: 0,{start},{end},Default,,0,0,0,,{seg['text']}")
            continue

        # Build karaoke line with \kf timing
        seg_start = fmt_ass(seg["start"])
        seg_end = fmt_ass(seg["end"])

        karaoke_parts = []
        prev_end = seg["start"]

        for w in words:
            # Duration of this word in centiseconds
            word_duration_cs = int(round((w["end"] - w["start"]) * 100))
            # Gap before word
            gap_cs = int(round((w["start"] - prev_end) * 100))

            if gap_cs > 0:
                karaoke_parts.append(f"{{\\kf{gap_cs}}}")

            karaoke_parts.append(f"{{\\kf{word_duration_cs}}}{w['word']} ")
            prev_end = w["end"]

        text = "".join(karaoke_parts).rstrip()
        events.append(f"Dialogue: 0,{seg_start},{seg_end},Karaoke,,0,0,0,,{text}")

    return header + "\n".join(events) + "\n"


# ━━━ Main Generator ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def generate(
    segments: List[dict],
    fmt: str,
    style: str,
    color: str = "yellow",
    max_words: int = 3,
) -> str:
    """Route to correct generator based on format + style."""

    if style == "word_by_word":
        if fmt == "srt":
            return generate_word_by_word_srt(segments, max_words)
        elif fmt == "vtt":
            return generate_word_by_word_vtt(segments, max_words)
        elif fmt == "ass":
            # word_by_word as ASS just uses sentence-per-segment timing
            return generate_karaoke_ass(segments, color)

    elif style == "sentence":
        if fmt == "srt":
            return generate_sentence_srt(segments)
        elif fmt == "vtt":
            return generate_sentence_vtt(segments)
        elif fmt == "ass":
            return generate_karaoke_ass(segments, color)  # ASS always gets karaoke

    elif style == "karaoke":
        if fmt == "srt":
            return generate_karaoke_srt(segments)
        elif fmt == "vtt":
            return generate_karaoke_vtt(segments, color)
        elif fmt == "ass":
            return generate_karaoke_ass(segments, color)

    raise ValueError(f"Unsupported combination: format={fmt}, style={style}")


# ━━━ CLI ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def log(tag: str, msg: str):
    print(f"[{tag}] {msg}", flush=True)


def parse_args():
    parser = argparse.ArgumentParser(
        prog="generate_subtitles",
        description="ReelNex — Convert transcript JSON to SRT/VTT/ASS with word-level highlighting",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Styles:
  word_by_word  — Words appear in small groups with precise timing
  sentence      — Full sentence per cue (traditional subtitles)
  karaoke       — Full sentence visible, current word highlighted

Examples:
  python generate_subtitles.py --input transcript.json --format srt --style word_by_word
  python generate_subtitles.py --input transcript.json --format vtt --style karaoke --highlight-color cyan
  python generate_subtitles.py --input transcript.json --format all --style karaoke
  python generate_subtitles.py --input transcript.json --format ass --style karaoke --output subs.ass
"""
    )

    parser.add_argument("--input", "-i", required=True,
                        help="Input transcript JSON (from transcribe_local.py)")
    parser.add_argument("--output", "-o", default=None,
                        help="Output file path (auto-generated if not set)")
    parser.add_argument("--format", "-f", default="srt",
                        choices=VALID_FORMATS,
                        help="Output format: srt, vtt, ass, all (default: srt)")
    parser.add_argument("--style", "-s", default="word_by_word",
                        choices=VALID_STYLES,
                        help="Subtitle style (default: word_by_word)")
    parser.add_argument("--highlight-color", default="yellow",
                        choices=list(VTT_COLORS.keys()),
                        help="Highlight color for karaoke style (default: yellow)")
    parser.add_argument("--max-words", type=int, default=3,
                        help="Max words per cue in word_by_word style (default: 3)")
    parser.add_argument("--quiet", "-q", action="store_true",
                        help="Suppress output except file paths")

    return parser.parse_args()


def main():
    args = parse_args()

    # ─── Load transcript ───────────────────────────────────────────────
    input_path = Path(args.input).resolve()
    if not input_path.is_file():
        print(f"[ERROR] Transcript not found: {input_path}", file=sys.stderr)
        sys.exit(1)

    try:
        with open(input_path, "r", encoding="utf-8") as f:
            transcript = json.load(f)
    except json.JSONDecodeError as e:
        print(f"[ERROR] Invalid JSON: {e}", file=sys.stderr)
        sys.exit(1)

    segments = transcript.get("segments", [])
    if not segments:
        print("[ERROR] No segments found in transcript", file=sys.stderr)
        sys.exit(1)

    # Validate segments have words for word-level styles
    has_words = any(seg.get("words") for seg in segments)
    if not has_words and args.style in ("word_by_word", "karaoke"):
        if not args.quiet:
            log("WARN", "No word timestamps found. Falling back to 'sentence' style.")
        args.style = "sentence"

    # ─── Header ────────────────────────────────────────────────────────
    if not args.quiet:
        metadata = transcript.get("metadata", {})
        print("\n╔══════════════════════════════════════════════════╗")
        print("║  ReelNex — Subtitle Generator                    ║")
        print("╚══════════════════════════════════════════════════╝")
        print(f"  Input:    {input_path.name}")
        print(f"  Style:    {args.style}")
        print(f"  Format:   {args.format}")
        print(f"  Segments: {len(segments)}")
        print(f"  Words:    {metadata.get('word_count', 'N/A')}")
        print(f"  Duration: {metadata.get('duration', 'N/A')}s")
        print()

    # ─── Determine output formats ─────────────────────────────────────
    formats = ["srt", "vtt", "ass"] if args.format == "all" else [args.format]

    # ─── Generate subtitles ────────────────────────────────────────────
    output_files = []

    for fmt in formats:
        content = generate(
            segments=segments,
            fmt=fmt,
            style=args.style,
            color=args.highlight_color,
            max_words=args.max_words,
        )

        # Resolve output path
        if args.output and len(formats) == 1:
            out_path = Path(args.output).resolve()
        else:
            out_dir = input_path.parent
            style_suffix = f".{args.style}" if args.style != "sentence" else ""
            out_path = out_dir / f"{input_path.stem}{style_suffix}.{fmt}"

        out_path.parent.mkdir(parents=True, exist_ok=True)

        with open(out_path, "w", encoding="utf-8") as f:
            f.write(content)

        output_files.append(out_path)

        size_kb = out_path.stat().st_size / 1024
        if not args.quiet:
            log("OUTPUT", f"{fmt.upper()} → {out_path} ({size_kb:.1f} KB)")

    # ─── Summary ───────────────────────────────────────────────────────
    if not args.quiet:
        cue_count = content.count("\n\n")  # Approximate
        print(f"\n{'═' * 52}")
        print(f"  ✓ Subtitles generated ({args.style})")
        print(f"    Files: {len(output_files)}")
        for f in output_files:
            print(f"      • {f.name}")
        print(f"{'═' * 52}")
    else:
        for f in output_files:
            print(str(f))

    sys.exit(0)


if __name__ == "__main__":
    main()

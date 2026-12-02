"""
ReelNex Avatar Pipeline — Full Script-to-Video Generation
Orchestrates: Script → TTS (F5) → Lip-Sync (MuseTalk) → Assembly (FFmpeg)

Usage:
  python pipeline.py --script "Your text here" --lang ta --avatar ../lipsync/avatars/male.png
  python pipeline.py --script-file script.txt --lang ta --avatar avatar.png --output final.mp4
  python pipeline.py --config job.json   (load full config from JSON)

Config JSON format:
  {
    "scenes": [
      {"text": "Scene 1 text", "duration": 10},
      {"text": "Scene 2 text", "duration": 15}
    ],
    "language": "ta",
    "avatar": "../lipsync/avatars/male_pro.png",
    "voice_sample": "../tts/voices/tamil_male.wav",
    "background": "#1B3A5C",
    "aspect_ratio": "9:16",
    "output": "../../out/avatar_video.mp4"
  }
"""

import argparse
import json
import os
import re
import sys
import time
import subprocess
import shutil

# Paths
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
AI_DIR = os.path.dirname(SCRIPT_DIR)
TTS_DIR = os.path.join(AI_DIR, "tts")
LIPSYNC_DIR = os.path.join(AI_DIR, "lipsync")
PROJECT_ROOT = os.path.dirname(AI_DIR)
OUT_DIR = os.path.join(PROJECT_ROOT, "out")
TEMP_DIR = os.path.join(OUT_DIR, "temp_pipeline")


def ensure_dirs():
    """Create temporary working directories"""
    os.makedirs(TEMP_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)


def step_banner(n, total, title):
    print(f"\n{'─'*60}")
    print(f"  Step {n}/{total}: {title}")
    print(f"{'─'*60}")


def progress(pct):
    """Machine-readable marker the Manager UI parses to advance its step indicator."""
    print(f"[PROGRESS:{int(pct)}]", flush=True)


def tts_provider(lang):
    """'gemini' (cloud) or 'f5' (local). TTS_PROVIDER overrides. F5-TTS has no Tamil vocab, so
    Tamil defaults to Gemini when a key is available."""
    forced = os.environ.get("TTS_PROVIDER", "").lower()
    if forced in ("gemini", "f5"):
        return forced
    return "gemini" if lang == "ta" and os.environ.get("GEMINI_API_KEY") else "f5"


def generate_voice(text, lang, voice_sample, output_path, speed=1.0):
    """Generate speech with Gemini TTS (cloud) or F5-TTS (local), see tts_provider()"""

    provider = tts_provider(lang)
    tts_script = os.path.join(TTS_DIR, "generate_voice_gemini.py" if provider == "gemini" else "generate_voice.py")
    venv_python = os.path.join(TTS_DIR, "venv_tts", "Scripts", "python.exe")
    python_exec = venv_python if os.path.exists(venv_python) else sys.executable
    print(f"    TTS provider: {provider}")

    cmd = [
        python_exec, tts_script,
        "--text", text,
        "--lang", lang,
        "--output", output_path,
        "--speed", str(speed),
    ]
    if voice_sample and os.path.exists(voice_sample):
        cmd.extend(["--voice", voice_sample])

    print(f"    Generating {lang} speech...")
    # Local F5-TTS on CPU needs ~12 min for 7 s of audio, so 5 min was far too short; cloud TTS is seconds.
    result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                            timeout=3600 if provider == "f5" else 300)

    if result.returncode != 0 or not os.path.exists(output_path):
        print(f"    ERROR: TTS failed - {result.stderr[-300:]}")
        return None
    
    size_kb = os.path.getsize(output_path) / 1024
    print(f"    ✅ Audio: {output_path} ({size_kb:.0f} KB)")
    return output_path


def generate_lipsync(photo, audio, output_path):
    """Generate lip-synced video using MuseTalk"""
    
    sync_script = os.path.join(LIPSYNC_DIR, "sync_video.py")
    musetalk_venv = os.path.join(LIPSYNC_DIR, "MuseTalk", "venv_lipsync", "Scripts", "python.exe")
    python_exec = musetalk_venv if os.path.exists(musetalk_venv) else sys.executable

    cmd = [
        python_exec, sync_script,
        "--photo", photo,
        "--audio", audio,
        "--output", output_path,
    ]

    print(f"    Generating lip-sync video...")
    # 600 s was far too short: MuseTalk on CPU needs hours. sync_video.py refuses over-long audio on CPU up front.
    timeout = int(os.environ.get("LIPSYNC_TIMEOUT_SECS", 4 * 3600))
    result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)

    if result.returncode != 0 or not os.path.exists(output_path):
        # sync_video.py prints its reason on stdout for the CPU-length guard, stderr for crashes
        print(f"    ERROR: Lip-sync failed - {(result.stdout[-300:] + result.stderr[-300:]).strip()}")
        return None
    
    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    print(f"    ✅ Video: {output_path} ({size_mb:.1f} MB)")
    return output_path


def concatenate_scenes(scene_videos, output_path):
    """Join all scene videos into one using FFmpeg"""
    
    concat_file = os.path.join(TEMP_DIR, "concat.txt")
    with open(concat_file, 'w') as f:
        for v in scene_videos:
            # FFmpeg concat requires forward slashes or escaped backslashes
            safe_path = os.path.abspath(v).replace('\\', '/')
            f.write(f"file '{safe_path}'\n")

    cmd = [
        "ffmpeg", "-y",
        "-f", "concat", "-safe", "0",
        "-i", concat_file,
        "-c", "copy",
        output_path
    ]

    print(f"    Joining {len(scene_videos)} scenes...")
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    
    if result.returncode != 0:
        # Try re-encoding if concat copy fails
        cmd = [
            "ffmpeg", "-y",
            "-f", "concat", "-safe", "0",
            "-i", concat_file,
            "-c:v", "libx264", "-crf", "18",
            "-c:a", "aac", "-b:a", "192k",
            output_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=300)

    if os.path.exists(output_path):
        size_mb = os.path.getsize(output_path) / (1024 * 1024)
        print(f"    ✅ Joined: {output_path} ({size_mb:.1f} MB)")
        return output_path
    
    print(f"    ERROR: Concat failed")
    return None


def add_background(video_path, bg_color, aspect_ratio, output_path):
    """Add colored background + resize to target aspect ratio"""
    
    # Parse aspect ratio
    if aspect_ratio == "9:16":
        w, h = 1080, 1920
    elif aspect_ratio == "16:9":
        w, h = 1920, 1080
    elif aspect_ratio == "1:1":
        w, h = 1080, 1080
    else:
        w, h = 1080, 1920  # default vertical

    # FFmpeg: scale video and pad with background color
    color = bg_color.replace("#", "")
    cmd = [
        "ffmpeg", "-y",
        "-i", video_path,
        "-vf", f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=0x{color}",
        "-c:v", "libx264", "-crf", "18",
        "-c:a", "copy",
        output_path
    ]

    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    
    if os.path.exists(output_path):
        print(f"    ✅ Background added: {aspect_ratio} ({w}x{h})")
        return output_path
    return video_path  # fallback to original


def run_pipeline(config):
    """Execute full avatar pipeline"""

    global TEMP_DIR
    total_start = time.time()
    
    scenes = config.get("scenes", [])
    if not scenes:
        # Single text mode
        scenes = [{"text": config.get("script", ""), "duration": None}]

    lang = config.get("language", "ta")
    avatar = config.get("avatar")
    voice_sample = config.get("voice_sample")
    bg_color = config.get("background", "#1B3A5C")
    aspect = config.get("aspect_ratio", "9:16")
    output = config.get("output", os.path.join(OUT_DIR, "avatar_final.mp4"))

    # Each job gets its own temp folder -- a shared one made concurrent jobs overwrite scene_00_audio.wav.
    job_key = re.sub(r"\W+", "_", os.path.splitext(os.path.basename(output))[0])
    TEMP_DIR = os.path.join(TEMP_DIR, job_key)
    ensure_dirs()

    total_steps = len(scenes) * 2 + 2  # (TTS + lipsync per scene) + concat + background
    current_step = 0

    print(f"\n{'═'*60}")
    print(f"  ReelNex Avatar Pipeline")
    print(f"{'═'*60}")
    print(f"  Scenes: {len(scenes)}")
    print(f"  Language: {lang}")
    print(f"  Avatar: {avatar}")
    print(f"  Voice: {voice_sample or 'default'}")
    print(f"  Background: {bg_color}")
    print(f"  Aspect: {aspect}")
    print(f"  Output: {output}")
    print(f"{'═'*60}\n")

    scene_videos = []
    n_scenes = max(1, len([sc for sc in scenes if sc.get("text", "").strip()]))
    progress(8)

    for i, scene in enumerate(scenes):
        text = scene.get("text", "")
        if not text.strip():
            continue

        # --- TTS ---
        current_step += 1
        step_banner(current_step, total_steps, f"Scene {i+1} — Generate Voice")
        
        audio_path = os.path.join(TEMP_DIR, f"scene_{i:02d}_audio.wav")
        result = generate_voice(text, lang, voice_sample, audio_path)
        if not result:
            print(f"    ⚠️  Skipping scene {i+1} (TTS failed)")
            continue

        # --- Lip-sync ---
        progress(25 + 24 * i / n_scenes)   # UI step 2 (Lip Sync) spans 25-49
        current_step += 1
        step_banner(current_step, total_steps, f"Scene {i+1} — Lip-Sync")
        
        video_path = os.path.join(TEMP_DIR, f"scene_{i:02d}_video.mp4")
        result = generate_lipsync(avatar, audio_path, video_path)
        if not result:
            print(f"    ⚠️  Skipping scene {i+1} (lip-sync failed)")
            continue

        scene_videos.append(video_path)
        progress(25 + 24 * (i + 1) / n_scenes)

    if not scene_videos:
        print("\nERROR: No scenes generated successfully!")
        sys.exit(1)

    # --- Concatenate ---
    progress(55)   # UI step 3 (Render) spans 50-74
    current_step += 1
    step_banner(current_step, total_steps, "Joining Scenes")
    
    joined_path = os.path.join(TEMP_DIR, "joined.mp4")
    if len(scene_videos) == 1:
        joined_path = scene_videos[0]
    else:
        concatenate_scenes(scene_videos, joined_path)

    # --- Add background ---
    progress(65)
    current_step += 1
    step_banner(current_step, total_steps, "Adding Background + Aspect Ratio")
    
    os.makedirs(os.path.dirname(os.path.abspath(output)), exist_ok=True)
    add_background(joined_path, bg_color, aspect, output)

    # --- Done ---
    total_time = time.time() - total_start
    print(f"\n{'═'*60}")
    print(f"  ✅ PIPELINE COMPLETE!")
    print(f"{'═'*60}")
    print(f"  Output: {os.path.abspath(output)}")
    if os.path.exists(output):
        size_mb = os.path.getsize(output) / (1024 * 1024)
        print(f"  Size: {size_mb:.1f} MB")
    print(f"  Time: {total_time:.0f}s ({total_time/60:.1f} min)")
    print(f"  Scenes: {len(scene_videos)}/{len(scenes)} successful")
    print(f"{'═'*60}")

    # Cleanup temp
    # shutil.rmtree(TEMP_DIR, ignore_errors=True)

    return output


def main():
    parser = argparse.ArgumentParser(description="ReelNex Avatar Pipeline")
    parser.add_argument("--script", help="Text to speak (single scene)")
    parser.add_argument("--script-file", help="Text file with script")
    parser.add_argument("--config", help="JSON config file (full job)")
    parser.add_argument("--lang", default="ta", help="Language: ta, en, hi")
    parser.add_argument("--avatar", help="Avatar photo path")
    parser.add_argument("--voice", help="Voice sample for cloning")
    parser.add_argument("--background", default="#1B3A5C", help="BG color hex")
    parser.add_argument("--aspect", default="9:16", help="Aspect ratio: 9:16, 16:9, 1:1")
    parser.add_argument("--output", default=None, help="Output path")
    args = parser.parse_args()

    # Load config
    if args.config:
        with open(args.config, 'r', encoding='utf-8') as f:
            config = json.load(f)
    elif args.script:
        config = {
            "scenes": [{"text": args.script}],
            "language": args.lang,
            "avatar": args.avatar,
            "voice_sample": args.voice,
            "background": args.background,
            "aspect_ratio": args.aspect,
            "output": args.output or os.path.join(OUT_DIR, "avatar_output.mp4"),
        }
    elif args.script_file:
        with open(args.script_file, 'r', encoding='utf-8') as f:
            text = f.read().strip()
        # Split by double newlines into scenes
        scene_texts = [s.strip() for s in text.split("\n\n") if s.strip()]
        config = {
            "scenes": [{"text": t} for t in scene_texts],
            "language": args.lang,
            "avatar": args.avatar,
            "voice_sample": args.voice,
            "background": args.background,
            "aspect_ratio": args.aspect,
            "output": args.output or os.path.join(OUT_DIR, "avatar_output.mp4"),
        }
    else:
        parser.error("Provide --script, --script-file, or --config")

    # Validate avatar
    if not config.get("avatar"):
        print("ERROR: --avatar (photo path) is required!")
        print("  Add a clear frontal face photo to: ai/lipsync/avatars/")
        sys.exit(1)

    run_pipeline(config)


if __name__ == "__main__":
    main()

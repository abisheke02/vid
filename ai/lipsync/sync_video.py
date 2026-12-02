"""
ReelNex Lip-Sync — Generate talking head video from photo + audio.

Uses MuseTalk to animate a still photo's mouth to match audio.

Usage:
  python sync_video.py --photo avatars/male_pro.png --audio ../tts/output.wav --output result.mp4
  python sync_video.py --test    (uses built-in test assets)

Requirements:
  - MuseTalk installed (run setup_lipsync.bat)
  - Model weights downloaded
  - Photo: clear frontal face, 512x512+ resolution
  - Audio: WAV or MP3 file
"""

import argparse
import glob
import os
import shutil
import sys
import tempfile
import time
import subprocess

import yaml


def audio_seconds(path):
    """Duration in seconds (wav via stdlib, anything else via ffprobe)."""
    try:
        import wave
        with wave.open(path, "rb") as w:
            return w.getnframes() / float(w.getframerate())
    except Exception:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
            capture_output=True, text=True)
        return float(out.stdout.strip())


def guard_cpu_length(audio_path):
    """MuseTalk on CPU runs ~7-13 s per frame (roughly 3-5 minutes per second of speech), so refuse long
    audio up front with a clear message instead of failing hours later. Override: MAX_CPU_AUDIO_SECS."""
    try:
        import torch
        if torch.cuda.is_available():
            return
    except Exception:
        pass
    limit = float(os.environ.get("MAX_CPU_AUDIO_SECS", 15))
    secs = audio_seconds(audio_path)
    if secs > limit:
        raise RuntimeError(
            f"Audio is {secs:.0f}s but this machine has no GPU. CPU lip-sync takes roughly "
            f"{secs * 25 * 10 / 3600:.1f}+ hours for that length and would time out. "
            f"Use a script under ~{limit:.0f}s of speech (a sentence or two), or run on a GPU."
        )


LOCK_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".lipsync.lock")


def _pid_alive(pid):
    """True if a process with this PID is running (Windows-safe: os.kill(pid, 0) would terminate it there)."""
    if os.name != "nt":
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    import ctypes
    k32 = ctypes.windll.kernel32
    handle = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return False
    code = ctypes.c_ulong()
    ok = k32.GetExitCodeProcess(handle, ctypes.byref(code))
    k32.CloseHandle(handle)
    return bool(ok) and code.value == 259  # STILL_ACTIVE


def acquire_lipsync_lock(max_wait=6 * 3600):
    """Only ONE MuseTalk at a time. Each instance loads ~4-5 GB of models; a second one on a 16 GB
    machine crashed natively (exit 3221225477 / 0xC0000005) while loading. Later jobs queue here."""
    start, last_msg = time.time(), 0
    while True:
        try:
            fd = os.open(LOCK_PATH, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, str(os.getpid()).encode())
            os.close(fd)
            return
        except FileExistsError:
            try:
                owner = int(open(LOCK_PATH).read().strip() or 0)
            except Exception:
                owner = 0
            if not owner or not _pid_alive(owner):  # stale lock from a crashed/killed run
                try:
                    os.remove(LOCK_PATH)
                except OSError:
                    pass
                continue
            if time.time() - start > max_wait:
                raise RuntimeError("Timed out waiting for another lip-sync job to finish")
            if time.time() - last_msg > 30:
                print(f"  Waiting for another lip-sync job to finish (queued {int(time.time() - start)}s)...", flush=True)
                last_msg = time.time()
            time.sleep(5)


def release_lipsync_lock():
    try:
        if int(open(LOCK_PATH).read().strip() or 0) == os.getpid():
            os.remove(LOCK_PATH)
    except Exception:
        pass


def _memory_gb():
    """(available physical GB, available commit GB) on Windows; (None, None) elsewhere."""
    if os.name != "nt":
        return None, None
    import ctypes

    class MEMSTATUS(ctypes.Structure):
        _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
    m = MEMSTATUS()
    m.dwLength = ctypes.sizeof(MEMSTATUS)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    return m.ullAvailPhys / 1024 ** 3, m.ullAvailPageFile / 1024 ** 3


def wait_for_memory(need_commit_gb=None, max_wait=1800):
    """MuseTalk peaks at ~5-6.5 GB. With too little free memory it dies with a native crash
    (exit 3221225477) after minutes of work -- so wait for headroom (e.g. while browser tabs are closed)
    and fail with a clear message instead of crashing."""
    need = need_commit_gb or float(os.environ.get("MUSETALK_MIN_FREE_GB", 7))
    start, last = time.time(), 0
    while True:
        phys, commit = _memory_gb()
        if commit is None or commit >= need:
            return
        if time.time() - start > max_wait:
            raise RuntimeError(f"Not enough free memory for lip-sync ({commit:.1f} GB available, ~{need:.0f} GB needed). "
                               f"Close other programs (browser tabs especially) and try again.")
        if time.time() - last > 30:
            print(f"  Waiting for free memory: {commit:.1f} GB available, ~{need:.0f} GB needed "
                  f"(close browser tabs / other programs)...", flush=True)
            last = time.time()
        time.sleep(10)


def find_musetalk_dir():
    """Find MuseTalk installation directory"""
    possible = [
        os.path.join(os.path.dirname(__file__), "MuseTalk"),
        os.path.join(os.path.dirname(__file__), "musetalk"),
        "D:/reelnex/ai/lipsync/MuseTalk",
    ]
    for p in possible:
        if os.path.exists(p):
            return p
    return None


def run_inference(photo_path, audio_path, output_path, version="v15"):
    """Run MuseTalk inference.

    MuseTalk's entry point (scripts/inference.py) does not take
    --source_image/--driven_audio/--output directly. It reads a YAML config
    mapping task names to {video_path, audio_path, result_name} and writes
    results under --result_dir/<version>/<result_name>.
    """

    guard_cpu_length(audio_path)
    acquire_lipsync_lock()
    try:
        return _run_inference_locked(photo_path, audio_path, output_path, version)
    finally:
        release_lipsync_lock()


VIDEO_EXTS = (".mp4", ".mov", ".m4v", ".webm")


def _work_root():
    """Stable parent folder for run folders. Its path must contain no spaces (see _run_inference_locked).
    MuseTalk stores per-input face positions (<name>.pkl) in the PARENT of a run folder, so a stable parent
    is what lets a video avatar's expensive face detection be reused by later runs."""
    base = os.path.join(tempfile.gettempdir(), "reelnex_musetalk")
    if " " in base:
        base = os.path.join(os.environ.get("SystemDrive", "C:") + os.sep, "reelnex_tmp", "musetalk")
    os.makedirs(base, exist_ok=True)
    return base


def _spaceless_tempdir():
    """A fresh working folder whose path contains no spaces (see _run_inference_locked)."""
    return tempfile.mkdtemp(prefix="run_", dir=_work_root())


def prepare_video_avatar(src, dest_dir):
    """Normalise a reference video so CPU lip-sync stays workable: first N seconds, 25 fps, capped height,
    no audio. Returns (prepared_path, cache_key, seconds). The key covers the source bytes + settings, so a
    changed file or changed settings gets fresh face detection instead of stale cached positions."""
    import hashlib
    max_secs = float(os.environ.get("AVATAR_VIDEO_MAX_SECS", 4))
    max_h = int(os.environ.get("AVATAR_VIDEO_MAX_HEIGHT", 1280))
    h = hashlib.sha1()
    with open(src, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    h.update(f"|{max_secs}|{max_h}|25".encode())
    key = h.hexdigest()[:12]
    out = os.path.join(dest_dir, f"avatar_{key}.mp4")
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", src, "-t", str(max_secs), "-an", "-r", "25",
           "-vf", f"scale=-2:'min({max_h},ih)'", "-c:v", "libx264", "-crf", "16", "-preset", "fast",
           "-pix_fmt", "yuv420p", out]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0 or not os.path.exists(out):
        raise RuntimeError(f"Could not prepare the reference video: {(r.stderr or '')[-300:].strip()}")
    return out, key, max_secs


def _run_inference_locked(photo_path, audio_path, output_path, version):
    musetalk_dir = find_musetalk_dir()
    if not musetalk_dir:
        print("ERROR: MuseTalk not found! Run setup_lipsync.bat first.")
        print("  Expected at: D:/reelnex/ai/lipsync/MuseTalk/")
        sys.exit(1)

    print(f"  MuseTalk dir: {musetalk_dir}")

    if not os.path.exists(os.path.join(musetalk_dir, "scripts", "inference.py")):
        print(f"ERROR: scripts/inference.py not found in {musetalk_dir}")
        sys.exit(1)

    # Determine Python executable (prefer venv if available)
    venv_python = os.path.join(musetalk_dir, "venv_lipsync", "Scripts", "python.exe")
    python_exec = venv_python if os.path.exists(venv_python) else sys.executable

    result_name = os.path.basename(output_path)
    result_dir = _spaceless_tempdir()
    config_path = os.path.join(result_dir, "task.yaml")

    # MuseTalk builds its final ffmpeg command as an UNQUOTED string run through the shell
    # (`ffmpeg -i {audio_path} -i {temp_vid} {out}`). With a space in any path it fails to attach the audio,
    # then deletes all generated frames and still prints "Results saved" -- hours lost silently on this project
    # (its folder is "D:\OneDrive - Inspace ..."). So run on copies that live in a space-free folder.
    staged_audio = os.path.join(result_dir, "audio" + os.path.splitext(audio_path)[1].lower())
    shutil.copyfile(audio_path, staged_audio)
    is_video = os.path.splitext(photo_path)[1].lower() in VIDEO_EXTS
    if is_video:
        staged_photo, key, secs = prepare_video_avatar(photo_path, result_dir)
        cached = os.path.exists(os.path.join(_work_root(), f"avatar_{key}.pkl"))
        print(f"  Video avatar: using the first {secs:g}s at 25 fps (~{int(secs * 25)} frames)")
        print("  Face positions cached from an earlier run -> skipping face detection" if cached else
              "  First use of this avatar video: locating the face in every frame (about 12 s per frame on CPU,"
              " one-time -- saved for later runs)", flush=True)
    else:
        staged_photo = os.path.join(result_dir, "photo" + os.path.splitext(photo_path)[1].lower())
        shutil.copyfile(photo_path, staged_photo)

    task_config = {
        "task_0": {
            "video_path": staged_photo,
            "audio_path": staged_audio,
            "result_name": result_name,
        }
    }
    with open(config_path, "w") as f:
        yaml.safe_dump(task_config, f)

    cmd = [
        python_exec, "-m", "scripts.inference",
        "--inference_config", config_path,
        "--result_dir", result_dir,
        "--version", version,
    ]
    if is_video:
        cmd += ["--saved_coord", "--use_saved_coord"]   # keep/reuse face positions (saved in the run folder's parent)
    if version == "v15":
        # Only musetalkV15 weights are installed (v1 weights were skipped to save disk space)
        cmd += ["--unet_config", os.path.join(musetalk_dir, "models", "musetalkV15", "musetalk.json")]

    # Smaller batches keep peak memory down (same total work); override with MUSETALK_BATCH_SIZE.
    cmd += ["--batch_size", os.environ.get("MUSETALK_BATCH_SIZE", "4")]

    wait_for_memory()
    print(f"  Running: {' '.join(cmd)}")

    env = dict(os.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    # Avoids a native crash (Windows STATUS_ACCESS_VIOLATION) from duplicate
    # OpenMP runtimes pulled in separately by torch/numpy/opencv on this stack.
    env["KMP_DUPLICATE_LIB_OK"] = "TRUE"
    env.setdefault("OMP_NUM_THREADS", "1")

    result = subprocess.run(
        cmd,
        cwd=musetalk_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",       # the child prints UTF-8; the default cp1252 crashed on bytes like 0x8D and returned None
        errors="replace",
        timeout=int(os.environ.get("LIPSYNC_TIMEOUT_SECS", 4 * 3600)),  # CPU inference is very slow
        env=env,
    )

    # Always keep MuseTalk's own output: a 17-minute CPU run that "succeeded" (exit 0) but wrote no
    # video used to leave no trace at all, because the log was dropped and the folder deleted.
    log_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "last_musetalk.log")
    try:
        with open(log_path, "w", encoding="utf-8") as f:
            f.write("exit code: %s\ncmd: %s\n\n--- STDOUT ---\n%s\n\n--- STDERR ---\n%s\n"
                    % (result.returncode, " ".join(cmd), result.stdout, result.stderr))
    except OSError:
        pass

    def why():
        # MuseTalk catches per-task exceptions and prints them ("Error occurred during processing: ...") while
        # still exiting 0, so surface those lines plus the tail of the output.
        errs = [l.strip() for l in (result.stdout + "\n" + result.stderr).splitlines()
                if "Error occurred" in l or "Traceback" in l or l.strip().startswith(("ERROR", "RuntimeError", "ValueError", "OSError", "FileNotFoundError"))]
        return (" | ".join(errs[-4:]) or result.stdout[-400:].strip() or "no output captured") + f"  [full log: {log_path}]"

    if result.returncode != 0:
        print(f"  STDOUT: {result.stdout[-1000:]}")
        print(f"  STDERR: {result.stderr[-1000:]}")
        shutil.rmtree(result_dir, ignore_errors=True)
        raise RuntimeError(f"MuseTalk failed with exit code {result.returncode}: {why()}")

    produced = glob.glob(os.path.join(result_dir, version, result_name))
    if not produced:
        produced = glob.glob(os.path.join(result_dir, "**", result_name), recursive=True)
    if not produced:
        # Keep result_dir (generated frames may still be there) so the run can be salvaged/inspected.
        raise RuntimeError(f"MuseTalk exited 0 but produced no '{result_name}'. Kept {result_dir}. Reason: {why()}")

    os.makedirs(os.path.dirname(os.path.abspath(output_path)) or ".", exist_ok=True)
    shutil.move(produced[0], output_path)
    shutil.rmtree(result_dir, ignore_errors=True)

    return output_path


def main():
    parser = argparse.ArgumentParser(description="ReelNex Lip-Sync (MuseTalk)")
    parser.add_argument("--photo", help="Avatar photo (clear frontal face)")
    parser.add_argument("--audio", help="Audio file (WAV/MP3)")
    parser.add_argument("--output", default="lipsync_output.mp4", help="Output video path")
    parser.add_argument("--version", default="v15", choices=["v1", "v15"], help="MuseTalk version")
    parser.add_argument("--test", action="store_true", help="Run test with sample data")
    args = parser.parse_args()

    # Test mode
    if args.test:
        print("TEST MODE: Checking MuseTalk installation...")
        musetalk_dir = find_musetalk_dir()
        if musetalk_dir:
            print(f"  ✅ MuseTalk found: {musetalk_dir}")
            # Check for model weights
            models_dir = os.path.join(musetalk_dir, "models")
            if os.path.exists(models_dir):
                print(f"  ✅ Models directory exists")
            else:
                print(f"  ⚠️  Models directory not found — download weights!")
        else:
            print("  ❌ MuseTalk NOT installed. Run setup_lipsync.bat")
        return

    # Validate inputs
    if not args.photo or not args.audio:
        parser.error("--photo and --audio are required (or use --test)")

    if not os.path.exists(args.photo):
        print(f"ERROR: Photo not found: {args.photo}")
        sys.exit(1)
    if not os.path.exists(args.audio):
        print(f"ERROR: Audio not found: {args.audio}")
        sys.exit(1)

    print(f"{'='*60}")
    print(f"  ReelNex Lip-Sync (MuseTalk)")
    print(f"{'='*60}")
    print(f"  Photo: {args.photo}")
    print(f"  Audio: {args.audio}")
    print(f"  Output: {args.output}")
    print(f"{'='*60}")
    print()

    # Run lip-sync
    print("[1/2] Running MuseTalk inference...")
    start = time.time()

    try:
        out_dir = os.path.dirname(args.output)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)

        run_inference(args.photo, args.audio, args.output, args.version)
        elapsed = time.time() - start
        print(f"  Completed in {elapsed:.1f}s")

    except Exception as e:
        print(f"ERROR: Lip-sync failed: {e}")
        sys.exit(1)

    # Verify
    print("[2/2] Verifying output...")
    if os.path.exists(args.output):
        size_mb = os.path.getsize(args.output) / (1024 * 1024)
        print(f"\n{'='*60}")
        print(f"  ✅ Lip-sync video generated!")
        print(f"  Output: {os.path.abspath(args.output)} ({size_mb:.1f} MB)")
        print(f"  Time: {elapsed:.1f}s")
        print(f"{'='*60}")
    else:
        print("  ERROR: Output video not created!")
        sys.exit(1)


if __name__ == "__main__":
    main()

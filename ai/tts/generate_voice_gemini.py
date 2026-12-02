"""
ReelNex TTS -- Gemini text-to-speech (cloud). Same CLI as generate_voice.py so it can be swapped in.

Why it exists: F5-TTS has no Tamil support and takes ~12 min per 7 s of audio on CPU.
Gemini TTS handles Tamil/Hindi/English and answers in seconds. The script text is sent to Google.

Free tier reality: each model allows only ~10 requests PER DAY (per model). So this script
  * tries several Gemini TTS models in turn and skips one as soon as its daily quota is exhausted,
  * caches finished audio by (voice + text), so re-running the same script costs no quota.

Usage:
  python generate_voice_gemini.py --text "வணக்கம்!" --lang ta --output out.wav

Env: GEMINI_API_KEY (required), GEMINI_TTS_VOICE (default Kore),
     GEMINI_TTS_MODELS (comma list, tried in order; default below)
Stdlib only -- no extra packages.
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
import wave

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

API = "https://generativelanguage.googleapis.com/v1beta"
MAX_CHARS = 700  # split long scripts so each request stays small
DEFAULT_MODELS = [
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "gemini-3.1-flash-tts-preview",
    "gemini-2.5-flash-preview-tts",
]
CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")


class Skip(Exception):
    """This model can't serve the request (daily quota used up / retired) -- try the next one."""


def _post(model, key, body):
    req = urllib.request.Request(
        f"{API}/models/{model}:generateContent", data=json.dumps(body).encode("utf-8"), method="POST",
        headers={"x-goog-api-key": key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _chunks(text):
    """Split on sentence ends, packing sentences up to MAX_CHARS."""
    parts = re.split(r"(?<=[.!?।])\s+|\n+", text.strip())
    out, cur = [], ""
    for p in parts:
        p = p.strip()
        if not p:
            continue
        if cur and len(cur) + len(p) + 1 > MAX_CHARS:
            out.append(cur)
            cur = p
        else:
            cur = f"{cur} {p}".strip()
    if cur:
        out.append(cur)
    return out or [text]


def _synth_one(chunk, key, model, voice):
    """Returns (audio_bytes, mime) or raises Skip / RuntimeError."""
    body = {
        "contents": [{"parts": [{"text": chunk}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        },
    }
    for attempt in range(3):
        try:
            data = _post(model, key, body)
            for part in data.get("candidates", [{}])[0].get("content", {}).get("parts", []):
                if "inlineData" in part:
                    return base64.b64decode(part["inlineData"]["data"]), part["inlineData"].get("mimeType", "")
            # Some preview models occasionally answer with no audio (finishReason OTHER): retry, then move on.
            time.sleep(2)
            continue
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "ignore")
            if e.code == 404:
                raise Skip(f"{model}: not available")
            if e.code == 429:
                # "PerDay" quota won't recover in seconds -- move on to the next model instead of waiting.
                if "PerDay" in detail or "per_day" in detail.lower():
                    raise Skip(f"{model}: daily free quota used up")
                time.sleep(3 * (attempt + 1))
                continue
            if e.code == 503:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"Gemini TTS HTTP {e.code}: {detail[:200]}")
    raise Skip(f"{model}: no usable response after retries")


def _decode(audio, mime):
    """Some models return a WAV container, others raw 16-bit PCM (audio/L16;rate=24000). -> (params, frames)."""
    if audio[:4] == b"RIFF":
        with wave.open(io.BytesIO(audio), "rb") as w:
            return w.getparams(), w.readframes(w.getnframes())
    m = re.search(r"rate=(\d+)", mime or "")
    rate = int(m.group(1)) if m else 24000
    params = wave._wave_params(1, 2, rate, len(audio) // 2, "NONE", "not compressed")
    return params, audio


def main():
    ap = argparse.ArgumentParser(description="ReelNex TTS - Gemini")
    ap.add_argument("--text", required=True)
    ap.add_argument("--lang", default="auto")      # accepted for CLI parity; Gemini detects language
    ap.add_argument("--voice", default=None)       # voice-cloning sample is not supported here
    ap.add_argument("--output", default="output.wav")
    ap.add_argument("--speed", type=float, default=1.0)  # accepted for parity; not applied
    ap.add_argument("--test", action="store_true")
    args = ap.parse_args()

    text = args.text if not args.test else "Hello from ReelNex."
    voice = os.environ.get("GEMINI_TTS_VOICE", "Kore")
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)

    # Cache: the same script + voice never spends quota twice (e.g. retrying a failed job).
    cache_path = os.path.join(CACHE_DIR, hashlib.sha1(f"{voice}|{text}".encode("utf-8")).hexdigest()[:16] + ".wav")
    if os.path.exists(cache_path):
        shutil.copyfile(cache_path, args.output)
        print(f"  Gemini TTS: reused cached audio (no quota used) -> {args.output}")
        return

    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("ERROR: GEMINI_API_KEY is not set", file=sys.stderr)
        sys.exit(1)
    if args.voice:
        print("  note: voice cloning is not supported by Gemini TTS; using the preset voice")

    models = [m.strip() for m in os.environ.get("GEMINI_TTS_MODELS", ",".join(DEFAULT_MODELS)).split(",") if m.strip()]
    t0 = time.time()
    frames, params, used, skipped = [], None, None, []
    for i, chunk in enumerate(_chunks(text), 1):
        audio = None
        # Stay on the model that already worked for earlier chunks so the voice stays consistent.
        for model in ([used] if used else []) + [m for m in models if m != used and m not in skipped]:
            try:
                audio, mime = _synth_one(chunk, key, model, voice)
                used = model
                break
            except Skip as why:
                skipped.append(model)
                print(f"  skipping: {why}")
                used = None
        if audio is None:
            print("ERROR: every Gemini TTS model is out of free quota or unavailable. The free tier allows about "
                  "10 requests per day per model and resets daily (around 12:30 PM IST). Try again then, or set "
                  "TTS_PROVIDER to another voice service.", file=sys.stderr)
            sys.exit(1)
        p, f = _decode(audio, mime)
        params = params or p
        frames.append(f)
        print(f"  chunk {i}: {len(chunk)} chars ({used})")

    os.makedirs(CACHE_DIR, exist_ok=True)
    with wave.open(cache_path, "wb") as w:
        w.setparams(params)
        w.writeframes(b"".join(frames))
    shutil.copyfile(cache_path, args.output)

    secs = sum(len(f) for f in frames) / (params.framerate * params.sampwidth * params.nchannels)
    print(f"  Gemini TTS ({used}, voice {voice}): {secs:.1f}s audio in {time.time() - t0:.1f}s -> {args.output}")


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # keep the failure readable for the pipeline's stderr capture
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)

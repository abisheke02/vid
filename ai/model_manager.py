"""
model_manager.py — Download and manage HuggingFace models for ReelNex

Usage:
    python model_manager.py --download          # download default model
    python model_manager.py --list              # list downloaded models
    python model_manager.py --check             # verify model files
"""

import os
import sys
import json
import shutil
import argparse
import io
from pathlib import Path

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")

ROOT       = Path(__file__).parent.parent
MODELS_DIR = ROOT / "ai_models"
MODELS_DIR.mkdir(exist_ok=True)

# ─── Available models ──────────────────────────────────────────────────────────
MODELS = {
    "wan2.1-1.3b": {
        "repo_id":     "Wan-AI/Wan2.1-T2V-1.3B",
        "local_dir":   str(MODELS_DIR / "wan2.1-1.3b"),
        "size_gb":     2.5,
        "description": "Wan2.1 Text-to-Video 1.3B — CPU friendly, good quality",
        "use_case":    "B-roll generation, short clips (2-5 seconds)",
        "ram_needed":  "8 GB",
        "time_per_clip": "10-20 min on CPU",
    },
    "ltx-video": {
        "repo_id":     "Lightricks/LTX-Video",
        "local_dir":   str(MODELS_DIR / "ltx-video"),
        "size_gb":     12.0,
        "description": "LTX-Video — Fast generation, good for longer clips",
        "use_case":    "B-roll generation, style clips",
        "ram_needed":  "20 GB",
        "time_per_clip": "20-40 min on CPU",
    },
}

DEFAULT_MODEL = "wan2.1-1.3b"


def download_model(model_key: str):
    if model_key not in MODELS:
        print(f"Unknown model: {model_key}. Available: {list(MODELS.keys())}")
        sys.exit(1)

    info = MODELS[model_key]
    print(f"\n{'='*60}")
    print(f"Downloading: {info['description']}")
    print(f"Source:      {info['repo_id']}")
    print(f"Destination: {info['local_dir']}")
    print(f"Size:        ~{info['size_gb']} GB")
    print(f"{'='*60}\n")

    try:
        from huggingface_hub import snapshot_download
    except ImportError:
        print("ERROR: huggingface_hub not installed. Run: pip install huggingface_hub")
        sys.exit(1)

    os.makedirs(info["local_dir"], exist_ok=True)

    print(f"Downloading from HuggingFace (this may take a while)...")
    snapshot_download(
        repo_id=info["repo_id"],
        local_dir=info["local_dir"],
        repo_type="model",
        ignore_patterns=["*.gguf", "*.bin", "flax_*", "tf_*"],  # skip non-pytorch files
    )

    # Save metadata
    meta = {**info, "downloaded": True, "model_key": model_key}
    with open(os.path.join(info["local_dir"], "reelnex_meta.json"), "w") as f:
        json.dump(meta, f, indent=2)

    print(f"\n✅ Downloaded: {model_key} → {info['local_dir']}")


def list_models():
    print(f"\n{'='*60}")
    print("AVAILABLE MODELS")
    print(f"{'='*60}")
    for key, info in MODELS.items():
        local = Path(info["local_dir"])
        downloaded = local.exists() and any(local.iterdir())
        status = "✅ DOWNLOADED" if downloaded else "⬇  Not downloaded"
        print(f"\n  {key}")
        print(f"    {info['description']}")
        print(f"    Size:         ~{info['size_gb']} GB")
        print(f"    RAM needed:   {info['ram_needed']}")
        print(f"    Speed (CPU):  {info['time_per_clip']}")
        print(f"    Status:       {status}")
    print()


def check_model(model_key: str):
    info = MODELS[model_key]
    local = Path(info["local_dir"])
    if not local.exists():
        print(f"❌ Not downloaded: {model_key}")
        return False
    files = list(local.rglob("*.safetensors")) + list(local.rglob("*.json"))
    if not files:
        print(f"❌ Empty folder: {info['local_dir']}")
        return False
    total_size = sum(f.stat().st_size for f in local.rglob("*") if f.is_file())
    print(f"✅ {model_key} — {total_size / 1e9:.1f} GB, {len(files)} files")
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="ReelNex Model Manager")
    parser.add_argument("--download", action="store_true", help="Download default model")
    parser.add_argument("--model",    type=str, default=DEFAULT_MODEL, help="Model to download")
    parser.add_argument("--list",     action="store_true", help="List all models")
    parser.add_argument("--check",    action="store_true", help="Check downloaded models")
    args = parser.parse_args()

    if args.list:
        list_models()
    elif args.check:
        for key in MODELS:
            check_model(key)
    elif args.download:
        download_model(args.model)
    else:
        list_models()
        print("Run: python model_manager.py --download")

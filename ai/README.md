# ReelNex AI Layer — CPU Setup Guide

## One-time setup (do this once)

### Step 1 — Install Python deps
```
cd d:\reelnex\ai
setup.bat
```

### Step 2 — Download the model (~2.5 GB)
```
cd d:\reelnex\ai
python model_manager.py --download
```
Wait for download to finish (depends on internet speed).

### Step 3 — Test it works
```
cd d:\reelnex
node scripts/ai-broll-bridge.js --test
```
This generates one test clip. Takes ~15 minutes on CPU.
Output saved to: assets/broll_test.mp4

---

## Daily usage

### Generate B-roll from keywords
```
node scripts/ai-broll-bridge.js --keywords "shooting sports,focus,calm mind" --timestamps "10,30,60"
```

### Generate from pipeline output
```
node scripts/ai-broll-bridge.js --from-pipeline out/pipeline_xxx/broll_suggestions.json
```

### Generate single clip
```
cd ai
python generate_broll.py --prompt "gym workout intensity" --output ../assets/broll_gym.mp4
```

---

## Folder structure

```
ai/
  setup.bat          ← Run once to install Python deps
  requirements.txt   ← Python packages list
  model_manager.py   ← Download/check models
  generate_broll.py  ← Main generation script

ai_models/
  wan2.1-1.3b/      ← Model files (~2.5 GB)
```

---

## Expected speed on CPU (100GB RAM)

| Clip length | Steps | Time      |
|-------------|-------|-----------|
| 2 seconds   | 10    | ~10 min   |
| 2 seconds   | 15    | ~15 min   |
| 4 seconds   | 10    | ~20 min   |

Run overnight for multiple clips.

# 🚀 Week 1 Quick Start — Voice + Lip-Sync Engine

## ✅ Already Complete (Day 1)

- [x] F5-TTS v1.1.22 installed in `ai/tts/venv_tts/`
- [x] Python 3.12.10 virtual environment ready
- [ ] `generate_voice.py` script created
- [x] `clone_voice.py` script created
- [x] `tts-bridge.js` Node.js bridge created
- [x] `lipsync-bridge.js` Node.js bridge created
- [x] `test_output.wav` basic test passed
- [x] Avatar pipeline (`pipeline.py`) orchestration ready
- [x] Manager API routes (`routes_avatar.js`) ready

---

## 📋 Today's Commands (Day 1-2: Test TTS)

Open a terminal in `D:\reelnex` and run these in order:

### Step 1: Test English TTS

```powershell
npm run tts-test

```

### Step 2: Test Tamil TTS

```powershell
npm run tts-test-tamil

```

### Step 3: Run Full Week 1 Test Suite

```powershell
npm run test-week1

```

### Step 4: (Optional) Test voice cloning

First add a 5-15 second voice sample to `ai/tts/voices/`:

```powershell
# Copy any WAV file of clear speech into:
# D:\reelnex\ai\tts\voices\your_sample.wav

# Then test:
node scripts/tts-bridge.js --text "வணக்கம்!" --voice ai/tts/voices/your_sample.wav --output out/cloned.wav

```

---

## 📋 Day 4: Setup MuseTalk (Lip-Sync)

```powershell
# Setup MuseTalk (clones repo, creates venv, installs deps)
npm run lipsync-setup

# Check installation
node scripts/lipsync-bridge.js --test

```

### Add Avatar Photos

Place clear frontal face photos (512x512+ resolution) in:

```
D:\reelnex\ai\lipsync\avatars\

```

Name them descriptively: `male_professional.png`, `female_casual.jpg`, etc.

---

## 📋 Day 5-7: Full Pipeline Test

Once MuseTalk is installed + avatar photos added:

```powershell
# Full end-to-end: text → voice → lip-sync → video
npm run avatar -- --script "வணக்கம்! GTRC Academy" --lang ta --avatar ai/lipsync/avatars/male_professional.png

# Or with a config file:
npm run avatar -- --config out/jobs/shooting_sports_demo.json

```

---

## 🔑 Key npm Scripts

| Command | What it does |
| --- | --- |
| `npm run tts -- --text "Hello" --lang en` | Generate speech |
| `npm run tts -- --test` | Test all languages |
| `npm run tts -- --list-voices` | Show voice samples |
| `npm run lipsync -- --test` | Check MuseTalk status |
| `npm run lipsync -- --list-avatars` | Show avatar photos |
| `npm run avatar -- --script "text" --lang ta` | Full pipeline |
| `npm run test-week1` | Run all Week 1 tests |
| `npm run tts-setup` | Re-install F5-TTS |
| `npm run lipsync-setup` | Install MuseTalk |

---

## 📂 Output Locations

- Test outputs: `out/tests/`
- Avatar videos: `out/`
- Job configs: `out/jobs/`
- Temp files: `out/temp_pipeline/` (auto-cleaned)

---

## ⚠️ Known Issues / Notes

1. **GPU vs CPU**: Currently installed with CPU PyTorch. For faster generation:- Edit `setup_tts.bat` → change `--index-url` to `cu118` or `cu121`

- Reinstall: `npm run tts-setup`

1. **First run is slow**: F5-TTS downloads the model (~2 GB) on first inference
2. **Tamil quality**: F5-TTS handles Tamil well but brand names (English words in Tamil text) may need phonetic hints
3. **MuseTalk**: Requires ~3 GB model weights download after cloning


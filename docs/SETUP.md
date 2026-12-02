# ReelNex — Setup Guide

Complete setup guide for new developers. Follow these steps to get ReelNex running locally.

---

## Prerequisites

| Tool       | Version | Required | Purpose                          |
|------------|---------|----------|----------------------------------|
| Node.js    | 18+     | ✅       | Server, scripts, Remotion        |
| Python     | 3.10+   | ✅       | AI models (TTS, lipsync, music)  |
| FFmpeg     | 6.0+    | ✅       | Video/audio processing           |
| CUDA       | 11.8+   | ❌       | GPU acceleration (optional)      |
| Git        | 2.30+   | ✅       | Version control                  |

### Install Prerequisites (Windows)

```powershell
# Node.js — download from https://nodejs.org/ (LTS)
# Or via winget:
winget install OpenJS.NodeJS.LTS

# Python 3.10+
winget install Python.Python.3.10

# FFmpeg
winget install Gyan.FFmpeg
# Or: choco install ffmpeg

# Git
winget install Git.Git

# CUDA (optional, for GPU acceleration)
# Download from https://developer.nvidia.com/cuda-toolkit
```

### Verify Installation

```powershell
node --version    # v18.x.x or higher
python --version  # Python 3.10.x or higher
ffmpeg -version   # ffmpeg version 6.x
git --version     # git version 2.x
```

---

## Step-by-Step Installation

### 1. Clone the Repository

```powershell
git clone https://github.com/your-org/reelnex.git D:\reelnex
cd D:\reelnex
```

### 2. Install Node.js Dependencies

```powershell
npm install
```

This installs: Express, Remotion, Multer, CORS, dotenv, OpenAI SDK, Anthropic SDK, etc.

### 3. Run Full Setup (One Command)

```powershell
scripts\setup-all.bat
```

This automated script will:
- Install Node dependencies
- Set up Python virtual environments for each AI module
- Download required models
- Create `.env` template
- Verify the installation

### 4. Manual Module Setup (Alternative)

If you prefer to set up modules individually:

```powershell
# TTS (Text-to-Speech)
cd ai\tts && setup_tts.bat

# Lipsync (Lip synchronization)
cd ai\lipsync && setup_lipsync.bat

# Music Generation
cd ai\music && setup_music.bat

# Sound Effects
cd ai\sfx && setup_sfx.bat

# Background Removal
cd ai\background_removal && setup_bg.bat

# Whisper (Transcription)
cd ai\transcription && setup_whisper.bat
```

---

## Model Downloads

AI models are large files. Here's what to expect:

| Model              | Size    | Download Time (50Mbps) | Module         |
|--------------------|---------|------------------------|----------------|
| XTTS v2            | ~1.8 GB | ~5 min                 | TTS            |
| Wav2Lip            | ~150 MB | ~30 sec                | Lipsync        |
| SadTalker          | ~500 MB | ~1.5 min               | Lipsync        |
| MusicGen Small     | ~500 MB | ~1.5 min               | Music          |
| AudioCraft SFX     | ~400 MB | ~1 min                 | SFX            |
| Whisper Medium     | ~1.5 GB | ~4 min                 | Transcription  |
| Stable Diffusion   | ~4 GB   | ~10 min                | Image Gen      |
| **Total**          | ~9 GB   | ~25 min                |                |

**Download all models at once:**
```powershell
cd ai && python model_manager.py --download
```

**Download specific model:**
```powershell
cd ai && python model_manager.py --download --module tts
```

---

## Environment Variables

### 5. Create .env File

Copy the template and fill in your API keys:

```powershell
copy .env.template .env
```

### .env Template

```ini
# ═══════════════════════════════════════════
# ReelNex Environment Configuration
# ═══════════════════════════════════════════

# ─── AI API Keys ──────────────────────────
# OpenAI (script generation, GPT-4)
OPENAI_API_KEY=sk-...

# Anthropic (Claude — script generation, cut planning)
ANTHROPIC_API_KEY=sk-ant-...

# ElevenLabs (cloud TTS, transcription)
ELEVENLABS_API_KEY=...

# Pexels (stock B-roll footage)
PEXELS_API_KEY=...

# ─── Payment (Razorpay) ──────────────────
RAZORPAY_KEY_ID=rzp_live_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...

# ─── Server Configuration ─────────────────
PORT=3001                    # Manager server port
CLIENT_API_PORT=3003         # Client API port
NODE_ENV=development

# ─── AI Configuration ─────────────────────
TTS_ENGINE=local             # local | elevenlabs
TTS_MODEL=xtts_v2            # xtts_v2 | bark
WHISPER_MODEL=medium         # tiny | base | small | medium | large
IMAGE_MODEL=stable_diffusion # stable_diffusion | dall-e

# ─── Paths (usually auto-detected) ───────
# FFMPEG_PATH=C:\ffmpeg\bin\ffmpeg.exe
# PYTHON_PATH=python

# ─── Admin ────────────────────────────────
ADMIN_SECRET=change_this_in_production
```

### Required Keys (Minimum)

For basic functionality, you need at least:
- `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` — for script generation
- Other keys are optional (local models work without API keys)

---

## Running the Project

### Development Mode (All Services)

```powershell
npm run dev
```

This starts:
- **Manager Server** — http://localhost:3001 (Upload UI, Pipeline API)
- **Remotion Studio** — http://localhost:3002 (Video preview/render)

### Individual Services

```powershell
# Manager only
npm run manager

# Remotion Studio only
npm run studio

# Client API (separate process)
node scripts/client-api.js
```

### Running a Full Pipeline

```powershell
# Upload a video via the web UI at http://localhost:3001
# Or use CLI:
npm run pipeline -- assets/my-video.mp4 --lang ta

# Avatar video generation:
npm run avatar -- --script "வணக்கம்!" --lang ta --avatar ai/lipsync/avatars/male.png

# Just TTS:
npm run tts-test
```

---

## Project Structure

```
D:\reelnex\
├── ai/                    # AI modules (Python)
│   ├── tts/              # Text-to-Speech (XTTS, Bark)
│   ├── lipsync/          # Lip sync (Wav2Lip, SadTalker)
│   ├── music/            # Background music generation
│   ├── sfx/              # Sound effects
│   ├── avatar_pipeline/  # Full avatar video pipeline
│   └── model_manager.py  # Download/manage all models
├── manager/              # Express server + web UI
│   ├── server.js         # Main server
│   ├── routes_avatar.js  # Avatar/video generation routes
│   └── public/           # Web UI (dashboard, avatar studio)
├── scripts/              # Node.js scripts & utilities
│   ├── avatar-pipeline.js
│   ├── client-api.js     # Client-facing REST API
│   ├── billing.js        # Razorpay integration
│   └── ...
├── studio/               # Remotion video templates
├── templates/            # Video style templates
├── assets/               # Uploaded media files
├── out/                  # Generated output videos
└── docs/                 # Documentation
```

---

## Troubleshooting

### Common Issues

#### 1. `ENOENT: python not found`
```
Solution: Add Python to PATH or set PYTHON_PATH in .env
Set-Variable -Name "Path" -Value "$env:Path;C:\Python310"
```

#### 2. `FFmpeg not found`
```
Solution: Install FFmpeg and add to PATH
winget install Gyan.FFmpeg
# Restart terminal after install
```

#### 3. `CUDA out of memory`
```
Solution: Reduce model size or use CPU mode
# In .env:
TTS_MODEL=bark          # lighter than xtts_v2
WHISPER_MODEL=small     # lighter than medium
```

#### 4. `Port 3001 already in use`
```
Solution: Kill the process or change port
netstat -ano | findstr :3001
taskkill /PID <pid> /F
# Or set PORT=3005 in .env
```

#### 5. `npm install fails with node-gyp errors`
```
Solution: Install build tools
npm install -g node-gyp
npm install --global windows-build-tools
```

#### 6. `XTTS model download hangs`
```
Solution: Use direct download link
cd ai\tts
python -c "from TTS.api import TTS; TTS('tts_models/multilingual/multi-dataset/xtts_v2')"
```

#### 7. `Remotion: Cannot find module 'react'`
```
Solution: Ensure dependencies are installed
npm install react react-dom remotion @remotion/cli
```

#### 8. `ElevenLabs API: 401 Unauthorized`
```
Solution: Check your API key
# Verify at https://elevenlabs.io/settings/api-keys
# Update ELEVENLABS_API_KEY in .env
```

### Reset Everything

```powershell
# Nuclear option: clean reinstall
rmdir /s /q node_modules
rmdir /s /q ai\tts\venv_tts
rmdir /s /q ai\lipsync\venv_lipsync
del package-lock.json
npm install
scripts\setup-all.bat
```

### Getting Help

1. Run the test suite: `node scripts/test-all.js`
2. Check logs: `out/jobs.json` for job history
3. Verify modules: `node scripts/test-all.js --module tts`

---

## Next Steps

After setup is complete:

1. **Open the Dashboard** — http://localhost:3001
2. **Upload a test video** — Try the auto-cut feature
3. **Generate an avatar** — http://localhost:3001/avatar.html
4. **Read the API docs** — `docs/API.md`
5. **Run tests** — `node scripts/test-all.js`

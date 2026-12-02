# 🎬 ReelNex

**AI-Powered Video Production Platform for Content Creators**

ReelNex is a full-stack AI video editor that transforms raw footage or text prompts into polished, subtitle-burned, color-graded videos — optimized for Tamil, English, and Hindi content creators.

[![Node.js](https://img.shields.io/badge/Node.js-18+-green)](https://nodejs.org)
[![Python](https://img.shields.io/badge/Python-3.10+-blue)](https://python.org)
[![License](https://img.shields.io/badge/License-Proprietary-red)]()

---

## ✨ Features

### 🎭 Avatar Video Generation
- **Text-to-Video** — Type a script, get a talking-head video
- **Prompt-to-Video** — Describe a topic, AI writes + generates the video
- **Voice Cloning** — Clone any voice from a 5-15 second sample
- **Multi-language** — Tamil, English, Hindi, Telugu, Kannada, Malayalam

### ✂️ Smart Video Editing
- **Auto-Cut** — Automatically remove silences and dead air
- **AI Cut Planning** — Claude-powered intelligent editing decisions
- **Reference Style Transfer** — Match the editing style of any reference video
- **Color Grading** — 15+ cinematic presets + AI-driven custom grading

### 🎨 AI Production Pipeline
- **TTS (Text-to-Speech)** — Local XTTS v2, ElevenLabs cloud
- **Lip Sync** — Wav2Lip / SadTalker for realistic mouth movements
- **Background Music** — AI-generated royalty-free music
- **Sound Effects** — Context-aware SFX generation
- **B-Roll** — Auto-fetch relevant stock footage
- **Subtitles** — Word-level animated captions

### 📊 Translation & Variants
- **One-Click Translation** — Translate videos to any supported language
- **A/B Variant Generation** — Create 2-5 content variants for testing
- **Batch Processing** — Queue up to 20 jobs simultaneously

### 💼 Business Features
- **Client REST API** — White-label API with key authentication
- **Razorpay Billing** — Subscription plans (₹1,999 / ₹3,999 / ₹9,999)
- **Usage Tracking** — Per-client analytics and rate limiting
- **Web Dashboard** — Full management UI with real-time progress

---

## 🚀 Quick Start

```powershell
# 1. Install dependencies
npm install

# 2. Run setup (downloads AI models, creates venvs)
scripts\setup-all.bat

# 3. Start the platform
npm run dev
```

Then open: **http://localhost:3001** (Dashboard) | **http://localhost:3001/avatar.html** (Avatar Studio)

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                          CLIENT LAYER                                │
├──────────────┬──────────────┬──────────────┬───────────────────────┤
│  Web UI      │ Avatar       │  Client API  │  Remotion Studio      │
│  :3001       │ Studio       │  :3003       │  :3002                │
│  (Dashboard) │ (avatar.html)│  (REST)      │  (Preview/Render)     │
└──────┬───────┴──────┬───────┴──────┬───────┴───────────┬───────────┘
       │              │              │                   │
┌──────┴──────────────┴──────────────┴───────────────────┴───────────┐
│                      MANAGER SERVER (Express)                        │
│  server.js + routes_avatar.js                                       │
│  ┌─────────┬──────────┬───────────┬──────────┬──────────────────┐  │
│  │ Upload  │ Pipeline │  Avatar   │  Jobs    │  Billing         │  │
│  │ API     │ Control  │  Routes   │  Queue   │  (Razorpay)      │  │
│  └─────────┴──────────┴───────────┴──────────┴──────────────────┘  │
└────────────────────────────────┬────────────────────────────────────┘
                                 │
┌────────────────────────────────┴────────────────────────────────────┐
│                        AI MODULES (Python)                           │
│  ┌────────┐ ┌─────────┐ ┌───────┐ ┌─────┐ ┌───────┐ ┌─────────┐  │
│  │  TTS   │ │ Lipsync │ │ Music │ │ SFX │ │ Image │ │ Whisper │  │
│  │ XTTS   │ │ Wav2Lip │ │ Gen   │ │ Gen │ │  Gen  │ │ STT     │  │
│  │ Bark   │ │SadTalker│ │       │ │     │ │ SD/DE │ │         │  │
│  └────────┘ └─────────┘ └───────┘ └─────┘ └───────┘ └─────────┘  │
└─────────────────────────────────────────────────────────────────────┘
                                 │
┌────────────────────────────────┴────────────────────────────────────┐
│                      PROCESSING LAYER                                │
│  FFmpeg · Auto-Cut · Color Grade · Subtitle Burn · Export           │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 🛠️ Tech Stack

| Layer      | Technology                                    |
|------------|-----------------------------------------------|
| Frontend   | Vanilla HTML/CSS/JS, Dark theme UI            |
| Backend    | Node.js, Express 5, Multer, CORS              |
| AI/ML      | Python 3.10, PyTorch, Transformers            |
| TTS        | Coqui XTTS v2, ElevenLabs API                 |
| Lipsync    | Wav2Lip, SadTalker                            |
| Music      | Meta MusicGen                                 |
| Video      | FFmpeg, Remotion                              |
| LLM        | OpenAI GPT-4, Anthropic Claude                |
| Payments   | Razorpay (INR subscriptions)                  |
| Hosting    | Windows/Linux, CUDA optional                  |

---

## 📡 API Overview

### Manager API (Internal — Port 3001)

| Endpoint                | Method | Description                  |
|------------------------|--------|------------------------------|
| `/api/avatar`          | POST   | Generate avatar video        |
| `/api/create-video`    | POST   | Prompt-to-video              |
| `/api/translate`       | POST   | Translate existing video     |
| `/api/batch`           | POST   | Batch job processing         |
| `/api/variants`        | POST   | A/B variant generation       |
| `/api/jobs`            | GET    | List all jobs                |
| `/api/jobs/:id`        | GET    | Job status                   |
| `/api/progress/:id`    | GET    | SSE real-time progress       |
| `/api/pipeline`        | POST   | Full AI pipeline             |
| `/api/reel-pipeline`   | POST   | Complete reel pipeline (SSE) |
| `/api/transcribe`      | POST   | Transcribe audio/video       |
| `/api/subtitle`        | POST   | Burn subtitles               |
| `/api/grade`           | POST   | Apply color grade            |
| `/api/autocut`         | POST   | Remove silences              |

### Client API (External — Port 3003)

| Endpoint          | Method | Description         |
|-------------------|--------|---------------------|
| `/v1/videos`      | POST   | Create video        |
| `/v1/videos`      | GET    | List videos         |
| `/v1/videos/:id`  | GET    | Get video status    |
| `/v1/videos/:id`  | DELETE | Delete video        |
| `/v1/usage`       | GET    | Usage statistics    |
| `/v1/health`      | GET    | Health check        |

📖 Full API docs: [`docs/API.md`](docs/API.md)

---

## 📁 Project Structure

```
D:\reelnex\
├── ai/                    # AI modules (Python virtual environments)
│   ├── tts/              # Text-to-Speech engine
│   ├── lipsync/          # Lip synchronization
│   ├── music/            # Background music AI
│   ├── sfx/              # Sound effects AI
│   ├── avatar_pipeline/  # Avatar video orchestration
│   └── model_manager.py  # Model download manager
├── manager/              # Express web server
│   ├── server.js         # Main server + existing routes
│   ├── routes_avatar.js  # Avatar/video generation endpoints
│   └── public/           # Web UI files
├── scripts/              # CLI tools & utilities
│   ├── avatar-pipeline.js
│   ├── client-api.js     # Client REST API server
│   ├── billing.js        # Payment integration
│   ├── test-all.js       # Integration tests
│   └── setup-all.bat     # One-click setup
├── studio/               # Remotion video compositions
├── templates/            # Video style templates (JSON)
├── assets/               # Uploaded media
├── out/                  # Generated videos
├── docs/                 # Documentation
│   ├── API.md           # Client API reference
│   └── SETUP.md         # Developer setup guide
└── package.json          # Node.js project config
```

---

## 🧪 Testing

```powershell
# Run all tests
node scripts/test-all.js

# Test specific module
node scripts/test-all.js --module tts
node scripts/test-all.js --module lipsync
node scripts/test-all.js --module pipeline

# Test videos are saved to out/tests/
```

---

## 💰 Pricing Plans

| Plan       | Price/mo | Videos | Features                              |
|------------|----------|--------|---------------------------------------|
| Starter    | ₹1,999   | 10     | Tamil/Hindi subtitles, 720p, 3 grades |
| Agency     | ₹3,999   | 40     | 1080p, priority, WhatsApp support     |
| Enterprise | ₹9,999   | ∞      | API access, white-label, custom       |

---

## 📖 Documentation

- **[Setup Guide](docs/SETUP.md)** — Installation & configuration
- **[API Reference](docs/API.md)** — Client API documentation
- **[AI Module README](ai/README.md)** — AI pipeline details

---

## 🗺️ Roadmap

- [x] Week 1: Core pipeline (TTS, lipsync, auto-cut, subtitles)
- [x] Week 2: Color grading, reference analysis, B-roll
- [x] Week 3: AI modules (music, SFX, image gen, avatar pipeline)
- [x] Week 4: Production API, Avatar Studio UI, batch processing
- [ ] Week 5: Multi-user auth, cloud deployment, CDN
- [ ] Week 6: Mobile app, social media scheduling

---

## 📜 License

Proprietary — © 2026 ReelNex. All rights reserved.

---

<div align="center">

**Built with ❤️ for Indian Content Creators**

[Dashboard](http://localhost:3001) · [Avatar Studio](http://localhost:3001/avatar.html) · [API Docs](docs/API.md)

</div>

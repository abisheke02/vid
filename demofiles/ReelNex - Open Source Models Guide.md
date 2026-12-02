# 🧠 ReelNex — Top Free Open-Source AI Models for Every Feature
## Hugging Face + GitHub — Most Popular & Used by Community (2026)

**Date:** August 28, 2026  
**Purpose:** Map every video feature to the BEST free/open-source model available

---

## 📊 COMPLETE FEATURE → MODEL MAPPING

---

## 1. 🎥 VISUAL GENERATION

### 1.1 Text-to-Video (B-Roll Generation)

| Model | HuggingFace Link | Size | Stars/Downloads | VRAM | Quality | Speed |
|-------|-----------------|------|-----------------|------|---------|-------|
| **Wan2.1-14B** ⭐ | `Wan-AI/Wan2.1-T2V-14B` | 14B params (~28 GB) | 🔥 Most popular 2026 | 24+ GB | ⭐⭐⭐⭐⭐ | 30s/clip (GPU) |
| **Wan2.1-1.3B** (yours!) | `Wan-AI/Wan2.1-T2V-1.3B` | 1.3B (~2.5 GB) | High | 4-8 GB | ⭐⭐⭐⭐ | 10-20 min (CPU) |
| **Wan2.2-TI2V-5B** (NEW) | `SriCarlo/Wan2.2-TI2V-5B` | 5B (~10 GB) | Growing | 12+ GB | ⭐⭐⭐⭐⭐ | Medium |
| **HunyuanVideo** | `tencent/HunyuanVideo` | 13B | Very High | 24+ GB | ⭐⭐⭐⭐⭐ | Medium |
| **CogVideoX-5B** | `THUDM/CogVideoX-5b` | 5B (~10 GB) | Very High | 12+ GB | ⭐⭐⭐⭐ | Medium |
| **AnimateDiff** | `guoyww/animatediff` | ~1.5 GB | Very High | 8 GB | ⭐⭐⭐⭐ | Fast |
| **Mochi 1** | `genmo/mochi-1-preview` | 10B | High | 20+ GB | ⭐⭐⭐⭐ | Medium |

**🏆 Best for ReelNex:** You already have Wan2.1-1.3B. Upgrade to **Wan2.1-14B** when you get GPU.

---

### 1.2 Lip-Sync (Photo/Video + Audio → Talking Head)

| Model | HuggingFace/GitHub | Stars | VRAM | Quality | Speed | License |
|-------|-------------------|-------|------|---------|-------|---------|
| **MuseTalk** ⭐ | `TMElyralab/MuseTalk` | 15K+ GitHub | 4 GB | ⭐⭐⭐⭐½ | Real-time (GPU) | MIT |
| **LatentSync** | `bytedance/LatentSync` | 8K+ | 8 GB | ⭐⭐⭐⭐⭐ | Slower | Open |
| **Wav2Lip** | `Rudrabha/Wav2Lip` | 10K+ GitHub | 4 GB | ⭐⭐⭐½ | Fast | Open |
| **SadTalker** | `OpenTalker/SadTalker` | 14K+ GitHub | 4-6 GB | ⭐⭐⭐⭐ | Medium | MIT |
| **Wav2Lip Studio** | `numz/wav2lip_studio` | Growing | 6 GB | ⭐⭐⭐⭐ | Medium | Open |
| **daVinci-MagiHuman** | `GAIR-NLP/daVinci-MagiHuman` | NEW 2026 | 80 GB (H100) | ⭐⭐⭐⭐⭐ | 2s/5s clip | Apache 2.0 |

**🏆 Best for ReelNex:** **MuseTalk** (4 GB, MIT license, real-time, best balance)

---

### 1.3 Full Avatar / Talking Head (Photo → Speaking Person)

| Model | What It Does | VRAM | Best For |
|-------|-------------|------|----------|
| **MuseTalk** ⭐ | Animates mouth only (best quality per VRAM) | 4 GB | Production |
| **SadTalker** | Animates full head (pose + expression + mouth) | 4-6 GB | More natural motion |
| **LatentSync** | Highest fidelity lip-sync | 8 GB | Premium quality |
| **Wav2Lip + GFPGAN** | Lip-sync + face enhancement | 6 GB | Budget quality boost |
| **daVinci-MagiHuman** | Full generation from TEXT (no photo needed!) | 80 GB | Future (cloud GPU) |

---

### 1.4 Image Generation (Thumbnails, Graphics, Product Shots)

| Model | HuggingFace | Size | VRAM | Quality | Speed |
|-------|-------------|------|------|---------|-------|
| **FLUX.1-dev** ⭐ | `black-forest-labs/FLUX.1-dev` | ~12 GB | 12+ GB | ⭐⭐⭐⭐⭐ | 5-15s |
| **FLUX.1-schnell** | `black-forest-labs/FLUX.1-schnell` | ~12 GB | 12+ GB | ⭐⭐⭐⭐½ | 1-4s |
| **Stable Diffusion XL** | `stabilityai/stable-diffusion-xl-base-1.0` | ~7 GB | 8 GB | ⭐⭐⭐⭐ | 5-10s |
| **SD 1.5** (lightweight) | `runwayml/stable-diffusion-v1-5` | ~4 GB | 4 GB | ⭐⭐⭐½ | 3-8s |
| **Kolors** | `Kwai-Kolors/Kolors` | ~7 GB | 8 GB | ⭐⭐⭐⭐ | Medium |
| **SDXL-Turbo** | `stabilityai/sdxl-turbo` | ~7 GB | 8 GB | ⭐⭐⭐⭐ | 1-2s! |

**🏆 Best for ReelNex:** **FLUX.1-schnell** (fastest, great quality) or **SDXL-Turbo** (ultra-fast)

---

### 1.5 Background Removal

| Model | Source | Speed | Quality |
|-------|--------|-------|---------|
| **rembg (U2Net)** ⭐ | `pip install rembg` | Instant | ⭐⭐⭐⭐ |
| **SAM 2 (Meta)** | `facebookresearch/sam2` | 1-2s | ⭐⭐⭐⭐⭐ |
| **BRIA RMBG 2.0** | `briaai/RMBG-2.0` | Fast | ⭐⭐⭐⭐⭐ |
| **backgroundremover** | `nadermx/backgroundremover` (GitHub) | Medium | ⭐⭐⭐⭐ |

**🏆 Best for ReelNex:** **rembg** (pip install, instant, zero setup)

---

## 2. 🎙️ VOICE / AUDIO

### 2.1 Text-to-Speech (TTS)

| Model | HuggingFace | Languages | Clone? | VRAM | Quality | Speed |
|-------|-------------|-----------|--------|------|---------|-------|
| **F5-TTS** ⭐ | `SWivid/F5-TTS` | Multi (Tamil ✅) | Yes (5s sample) | 4-6 GB | ⭐⭐⭐⭐⭐ | Fast |
| **XTTS-v2 (Coqui)** | `coqui/XTTS-v2` | 17 langs (Tamil ✅) | Yes (6s sample) | 4-6 GB | ⭐⭐⭐⭐½ | Fast |
| **Chatterbox V3** | `ResembleAI/chatterbox` | Multi | Yes | 4 GB | ⭐⭐⭐⭐⭐ | Fast |
| **Qwen3-TTS** (NEW) | `Qwen/Qwen3-TTS` | Multi | Yes (3s!) | 8 GB | ⭐⭐⭐⭐⭐ | Fast |
| **Kokoro-82M** | `hexgrad/Kokoro-82M` | English | No | 2-3 GB | ⭐⭐⭐⭐ | Very fast |
| **Bark** | `suno/bark` | Multi | Partial | 8 GB | ⭐⭐⭐½ | Slow |
| **OmniVoice** | `Bgeorge/OmniVoice` | 600+ langs! | Yes | 8 GB | ⭐⭐⭐⭐ | Medium |
| **Dramabox** | `ResembleAI/Dramabox` | Multi | Yes (10s) | 6 GB | ⭐⭐⭐⭐⭐ | Medium |
| **Piper** (lightweight) | `rhasspy/piper` | 30+ | No | CPU only! | ⭐⭐⭐ | Instant |

**🏆 Best for ReelNex:**
- **Tamil + Voice Clone:** F5-TTS or XTTS-v2
- **Ultra-fast English:** Kokoro-82M (runs on CPU!)
- **Best overall (2026):** Chatterbox V3 or Qwen3-TTS

---

### 2.2 Voice Cloning

| Model | Sample Needed | Languages | Quality |
|-------|--------------|-----------|---------|
| **Qwen3-TTS** ⭐ | 3 seconds! | Multi | ⭐⭐⭐⭐⭐ |
| **F5-TTS** | 5-15 seconds | Multi (Tamil) | ⭐⭐⭐⭐⭐ |
| **XTTS-v2** | 6 seconds | 17 languages | ⭐⭐⭐⭐½ |
| **Chatterbox V3** | 5 seconds | Multi | ⭐⭐⭐⭐⭐ |
| **OpenVoice V2** | 10 seconds | Multi | ⭐⭐⭐⭐ |

**🏆 Best for ReelNex:** **F5-TTS** (Tamil support + 5s clone + Apache 2.0)

---

### 2.3 Background Music Generation

| Model | HuggingFace | What It Does | Quality | Duration |
|-------|-------------|-------------|---------|----------|
| **ACE-Step v1 (3.5B)** ⭐ | `ACE-Step/ACE-Step-v1-3.5B` | Full song from text prompt | ⭐⭐⭐⭐⭐ | 30s-5min |
| **MusicGen (Meta)** | `facebook/musicgen-medium` | Instrumental music from text | ⭐⭐⭐⭐ | 30s |
| **MusicGen-Large** | `facebook/musicgen-large` | Better quality | ⭐⭐⭐⭐½ | 30s |
| **Stable Audio Open** | `stabilityai/stable-audio-open-1.0` | Music + SFX from text | ⭐⭐⭐⭐ | 47s max |
| **Riffusion** | `riffusion/riffusion-model-v1` | Music via spectrogram | ⭐⭐⭐ | Short clips |

**🏆 Best for ReelNex:** **ACE-Step v1** (newest, best quality, full songs) or **MusicGen** (proven, Meta)

---

### 2.4 Sound Effects (SFX)

| Model | Source | What It Does |
|-------|--------|-------------|
| **Stable Audio Open** ⭐ | `stabilityai/stable-audio-open-1.0` | Text → sound effect |
| **AudioGen** | `facebook/audiogen-medium` | Text → ambient/SFX |
| **Freesound API** | freesound.org | Free SFX library (Creative Commons) |

**🏆 Best for ReelNex:** **Stable Audio Open** (generates any SFX from text prompt)

---

### 2.5 Transcription (Speech → Text)

| Model | Source | Languages | Speed | Quality |
|-------|--------|-----------|-------|---------|
| **Whisper Large V3** ⭐ | `openai/whisper-large-v3` | 100+ (Tamil ✅) | Medium | ⭐⭐⭐⭐⭐ |
| **Faster-Whisper** | `SYSTRAN/faster-whisper` | 100+ | 4x faster! | ⭐⭐⭐⭐⭐ |
| **Whisper.cpp** | GitHub (CPU optimized) | 100+ | Fast on CPU | ⭐⭐⭐⭐ |
| **Distil-Whisper** | `distil-whisper/distil-large-v3` | English | Very fast | ⭐⭐⭐⭐½ |

**🏆 Best for ReelNex:** **Faster-Whisper** (4x faster than original, same quality, runs local)
*You currently use OpenAI Whisper API — switch to local Faster-Whisper = free + faster*

---

## 3. 📝 SUBTITLES / TEXT

### 3.1 Subtitle Generation

| Tool | Source | Features |
|------|--------|----------|
| **Faster-Whisper + FFmpeg** ⭐ | Local | Transcribe + burn subtitles |
| **AutoSubs** | GitHub `hebuildapps/AutoSubs` | Full auto subtitle pipeline |
| **BasedSubtitles** | GitHub `deifos/basedsubtitles` | Browser-based, no upload |
| **WhisperX** | GitHub `m-bain/whisperX` | Word-level alignment! |

**🏆 Best for ReelNex:** You already have `subtitle.js` — enhance with **WhisperX** for word-level timing

---

### 3.2 Multi-Language Fonts

| Font | Languages | Source |
|------|-----------|--------|
| **Noto Sans Tamil** ⭐ | Tamil | Google Fonts (you have it!) |
| **Noto Sans** family | ALL languages | Google Fonts |
| **Noto Serif** | Formal look | Google Fonts |
| **Inter** | English (modern) | Google Fonts |

**🏆 Already built:** `download-fonts.js --lang all` ✅

---

## 4. ✨ EFFECTS / ANIMATION

### 4.1 Color Grading

| Tool | Source | Notes |
|------|--------|-------|
| **FFmpeg eq/curves** ⭐ | Built-in | You already have 8+ presets! ✅ |
| **3D LUT files** | Free LUTs online | Cinema-quality grades |
| **AI Grading (Claude)** | Your ai-grade.js | Prompt → grade ✅ |

**🏆 Already built** ✅

---

### 4.2 Transitions & Animation

| Tool | Source | What It Does |
|------|--------|-------------|
| **Remotion** ⭐ | npm `remotion` | React-based video animation (YOU HAVE IT) |
| **Lottie** | lottiefiles.com | Pre-built animations (JSON) |
| **Motion Canvas** | GitHub `motion-canvas` | Programmatic animations |

**🏆 Already built** (Remotion) — add Lottie for pre-built effects

---

### 4.3 Speed Ramp (Slow-Motion)

| Tool | Command | Notes |
|------|---------|-------|
| **FFmpeg setpts** ⭐ | `setpts=2.0*PTS` (slow) / `setpts=0.5*PTS` (fast) | Simple, reliable |
| **RIFE (AI interpolation)** | `hzwer/RIFE` on GitHub | AI frame interpolation for smooth slow-mo |
| **FILM (Google)** | `google-research/frame-interpolation` | Best quality slow-mo |

**🏆 Best for ReelNex:** FFmpeg setpts (quick) + **RIFE** (AI smooth slow-mo)

---

### 4.4 Ken Burns (Pan/Zoom on Images)

| Tool | How |
|------|-----|
| **Remotion** ⭐ | `interpolate()` on scale + translateX/Y | Already available! |
| **FFmpeg zoompan** | `zoompan=z='min(zoom+0.001,1.5)'` | Simple filter |

**🏆 Build with Remotion** (already in your stack)

---

### 4.5 Logo Animation / Intro

| Tool | Source | Notes |
|------|--------|-------|
| **Remotion** ⭐ | Your existing stack | Code animated intros |
| **Lottie** | lottiefiles.com | 1000s of free animated logos |
| **Rive** | rive.app | Interactive animations |

**🏆 Use Lottie** (free animated templates) + Remotion for custom

---

## 5. 📦 DELIVERY / OUTPUT

### 5.1 Multi-Format Export

| Tool | Command |
|------|---------|
| **FFmpeg** ⭐ | Scale to 9:16, 16:9, 1:1 with auto-crop/pad |

```bash
# 9:16 (Reels)
ffmpeg -i input.mp4 -vf "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2" output_9x16.mp4

# 16:9 (YouTube)
ffmpeg -i input.mp4 -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2" output_16x9.mp4

# 1:1 (LinkedIn/Feed)
ffmpeg -i input.mp4 -vf "scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2" output_1x1.mp4
```

---

### 5.2 Video Watermark

```bash
ffmpeg -i input.mp4 -i logo.png -filter_complex "overlay=W-w-20:20:format=auto,format=yuv420p" output.mp4
```

---

## 6. 🏪 COMPLETE MODEL DOWNLOAD LIST

### Everything You Need to Download (One-Time Setup):

| # | Model | Size | HuggingFace ID | Purpose |
|---|-------|------|----------------|---------|
| 1 | **F5-TTS** | ~2 GB | `SWivid/F5-TTS` | Voice + Clone (Tamil) |
| 2 | **MuseTalk** | ~3 GB | `TMElyralab/MuseTalk` | Lip-sync avatar |
| 3 | **Faster-Whisper Large V3** | ~3 GB | `Systran/faster-whisper-large-v3` | Transcription (free, local) |
| 4 | **ACE-Step v1** | ~7 GB | `ACE-Step/ACE-Step-v1-3.5B` | Music generation |
| 5 | **Stable Audio Open** | ~2 GB | `stabilityai/stable-audio-open-1.0` | Sound effects |
| 6 | **rembg (U2Net)** | ~170 MB | `pip install rembg` | Background removal |
| 7 | **Wan2.1-1.3B** | ~2.5 GB | Already have! ✅ | B-Roll |
| 8 | **SDXL-Turbo** (optional) | ~7 GB | `stabilityai/sdxl-turbo` | Image generation |
| 9 | **RIFE** (optional) | ~100 MB | `hzwer/ECCV2022-RIFE` | Smooth slow-motion |

### Total Download: ~20-27 GB (one-time)
### Total VRAM needed: 4-8 GB minimum (your current setup works!)

---

## 📊 FINAL MATRIX: Feature → Model → Status

| # | Feature | Best Free Model | HuggingFace | In ReelNex? | Priority |
|---|---------|----------------|-------------|-------------|----------|
| 1 | Text-to-Video | Wan2.1-1.3B | ✅ Have it | ✅ DONE | — |
| 2 | Lip-sync | MuseTalk | TMElyralab/MuseTalk | ❌ BUILD | 🔴 P0 |
| 3 | TTS (Tamil) | F5-TTS | SWivid/F5-TTS | ❌ BUILD | 🔴 P0 |
| 4 | Voice Clone | F5-TTS | (same model) | ❌ BUILD | 🔴 P0 |
| 5 | Music Gen | ACE-Step v1 | ACE-Step/ACE-Step-v1-3.5B | ❌ BUILD | 🔴 P0 |
| 6 | Sound Effects | Stable Audio Open | stabilityai/stable-audio-open | ❌ BUILD | 🟡 P1 |
| 7 | Transcription | Faster-Whisper | Systran/faster-whisper-large-v3 | ⚡ UPGRADE | 🟡 P1 |
| 8 | Subtitles | WhisperX | m-bain/whisperX | ⚡ UPGRADE | 🟡 P1 |
| 9 | BG Removal | rembg | pip install | ❌ BUILD | 🟡 P1 |
| 10 | Image Gen | SDXL-Turbo | stabilityai/sdxl-turbo | ❌ BUILD | 🟢 P2 |
| 11 | Speed Ramp | FFmpeg + RIFE | hzwer/RIFE | ❌ BUILD | 🟡 P1 |
| 12 | Color Grade | FFmpeg presets | Built-in | ✅ DONE | — |
| 13 | Transitions | Remotion | Built-in | ✅ DONE | — |
| 14 | Text Animation | Remotion | Built-in | ✅ DONE | — |
| 15 | Logo/Watermark | FFmpeg | Built-in | ⚡ ADD | 🟡 P1 |
| 16 | Multi-format | FFmpeg | Built-in | ❌ BUILD | 🟡 P1 |
| 17 | Tamil Fonts | Noto Sans Tamil | Google | ✅ DONE | — |
| 18 | AI Script | Claude API | Cloud API | ✅ DONE | — |
| 19 | AI Analysis | Claude API | Cloud API | ✅ DONE | — |
| 20 | Billing | Razorpay | Built-in | ✅ DONE | — |

---

## 🎯 BUILD ORDER (Fastest to Complete Platform)

```
Week 1: F5-TTS + MuseTalk + rembg
        → Unlocks: Avatar videos, voice narration, voice cloning

Week 2: ACE-Step + Stable Audio + Speed Ramp + Multi-format
        → Unlocks: Music, SFX, professional effects, all platforms

Week 3: SDXL-Turbo + Faster-Whisper (local) + Logo animation
        → Unlocks: Thumbnails, free transcription, branded intros

Week 4: Testing + Polish + Client pipeline
        → Unlocks: Production-ready for paying clients
```

### After 4 Weeks:
- **0 monthly API costs** (everything runs local)
- **Unlimited videos** (no credits, no tokens)
- **ALL 8 video types** supported
- **Tamil + English** (and expandable to any language)
- **Full HeyGen + CapCut + InVideo replacement** 🔥

---

**Total investment:** ~20-27 GB storage + 4 weeks of development time  
**Monthly running cost after build:** ₹0 (self-hosted) or ₹500 (cloud GPU for faster renders)

---

**Document prepared by:** ITPL Tech Team  
**Date:** August 28, 2026

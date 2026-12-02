# 🛠️ ReelNex — Development Plan
## Build Your Own AI Video Platform (HeyGen Alternative)

**Start Date:** Friday, August 28, 2026  
**End Date:** Friday, September 25, 2026 (4 weeks)  
**Developer:** ITPL Tech Team  
**Location:** D:\reelnex (existing project)

---

## 📌 Current State: 53% Complete (8/15 core features built)

✅ Already working: Script gen, B-Roll (Wan2.1), Transcription, Subtitles, Color Grade, Transitions, Text Animation, Billing/Dashboard

❌ Need to build: TTS, Voice Clone, Lip-sync, Music Gen, SFX, Speed Ramp, BG Removal, Multi-format, Logo animation

---

## 🗓️ 4-WEEK SPRINT PLAN

---

## WEEK 1: Voice + Lip-Sync Engine (Core Avatar)
**Aug 28 (Fri) → Sep 4 (Fri)**  
**Goal:** Generate Tamil speech + make a photo talk

---

### Day 1 — Friday Aug 28: Setup F5-TTS

| Time | Task | Details |
|------|------|---------|
| Morning | Create `ai/tts/` folder structure | New folder in D:\reelnex\ai\ |
| Morning | Install Python environment | `python -m venv venv_tts` |
| Afternoon | Install F5-TTS | `pip install f5-tts torch torchaudio` |
| Afternoon | Download model (~2 GB) | Auto-downloads on first run |
| Evening | Test basic English generation | "Hello world" → audio.wav |

**Deliverable:** F5-TTS installed and generating English speech ✅

---

### Day 2 — Saturday Aug 29: Tamil Voice Generation

| Time | Task | Details |
|------|------|---------|
| Morning | Test Tamil text input | "வணக்கம்! GTRC Academy" → Tamil speech |
| Morning | Test quality (speed, tone, clarity) | Adjust parameters |
| Afternoon | Create `generate_voice.py` | Full script: text + lang → audio file |
| Afternoon | Test with shooting sports script | Scene 1 text → Tamil audio |
| Evening | Fix pronunciation issues | Phonetic tweaks for brand names |

**Deliverable:** Tamil speech generation working ✅

---

### Day 3 — Sunday Aug 30: Voice Cloning

| Time | Task | Details |
|------|------|---------|
| Morning | Record 15-sec voice sample | Clear Tamil speaker audio |
| Morning | Create `clone_voice.py` | Sample + text → cloned voice output |
| Afternoon | Test clone quality | Compare original vs cloned |
| Afternoon | Create voice library folder | `ai/tts/voices/` with 3-4 samples |
| Evening | Build Node.js bridge script | `scripts/tts-bridge.js` — calls Python from Node |

**Deliverable:** Voice cloning working, Node.js bridge ready ✅

---

### Day 4 — Monday Sep 1: Setup MuseTalk (Lip-Sync)

| Time | Task | Details |
|------|------|---------|
| Morning | Create `ai/lipsync/` folder | New folder structure |
| Morning | Clone MuseTalk repo | `git clone TMElyralab/MuseTalk` |
| Afternoon | Install dependencies | conda env + PyTorch + requirements |
| Afternoon | Download model weights (~3 GB) | `sh download_weights.sh` |
| Evening | Run first test | Sample photo + audio → talking video |

**Deliverable:** MuseTalk installed and generating basic lip-sync ✅

---

### Day 5 — Tuesday Sep 2: MuseTalk Integration

| Time | Task | Details |
|------|------|---------|
| Morning | Test with different photos | Male, female, different angles |
| Morning | Test with Tamil audio from F5-TTS | Full chain: text → voice → lip-sync |
| Afternoon | Create `sync_video.py` | photo + audio → output.mp4 |
| Afternoon | Handle resolution/aspect ratio | 9:16 and 16:9 output |
| Evening | Create Node.js bridge | `scripts/lipsync-bridge.js` |

**Deliverable:** Full lip-sync pipeline: Photo + Audio → Talking video ✅

---

### Day 6 — Wednesday Sep 3: Avatar Pipeline Integration

| Time | Task | Details |
|------|------|---------|
| Morning | Create `ai/avatar_pipeline/pipeline.py` | Orchestrate: script → voice → lipsync → video |
| Morning | Handle multi-scene (split script into scenes) | Each scene rendered separately |
| Afternoon | Create `scripts/avatar-pipeline.js` | Node.js entry point for avatar generation |
| Afternoon | Connect scenes with FFmpeg | Concatenate all scene videos |
| Evening | Test full pipeline end-to-end | Input: script text → Output: talking video |

**Deliverable:** Complete avatar pipeline working (text → final video) ✅

---

### Day 7 — Thursday Sep 4: Quality Polish + Manager API

| Time | Task | Details |
|------|------|---------|
| Morning | Fix audio-video sync issues | Adjust timing/padding |
| Morning | Add background (solid color/image) behind avatar | FFmpeg composite |
| Afternoon | Add API endpoint to manager: `POST /api/avatar` | Web UI can trigger |
| Afternoon | Add avatar photo upload to dashboard | `POST /api/upload-avatar` |
| Evening | Test full flow from dashboard | Upload photo → enter script → get video |

**Deliverable:** Avatar generation accessible from web dashboard ✅

---

### 📋 Week 1 Checklist:
- [ ] F5-TTS installed + Tamil working
- [ ] Voice cloning working (15-sec sample)
- [ ] MuseTalk installed + lip-sync working
- [ ] Full pipeline: text → voice → lip-sync → video
- [ ] Node.js bridges for both (TTS + lipsync)
- [ ] Manager API endpoint added
- [ ] End-to-end test with shooting sports script

---

---

## WEEK 2: Music, Effects & Professional Polish
**Sep 5 (Fri) → Sep 11 (Thu)**  
**Goal:** Add music, sound effects, speed ramp, backgrounds

---

### Day 8 — Friday Sep 5: Background Music (ACE-Step / MusicGen)

| Time | Task | Details |
|------|------|---------|
| Morning | Install MusicGen (simpler, more stable) | `pip install audiocraft` |
| Morning | Download model (~3.3 GB) | `facebook/musicgen-medium` |
| Afternoon | Create `ai/music/generate_music.py` | Prompt → instrumental audio |
| Afternoon | Test: "corporate, uplifting, no vocals, 60 seconds" | Generate BG music |
| Evening | Create Node.js bridge: `scripts/music-bridge.js` | |

**Deliverable:** Text prompt → background music generation ✅

---

### Day 9 — Saturday Sep 6: Sound Effects + Audio Mixing

| Time | Task | Details |
|------|------|---------|
| Morning | Install Stable Audio Open | `pip install stable-audio-tools` |
| Morning | Test SFX generation: "whoosh", "notification sound" | |
| Afternoon | Create `ai/sfx/generate_sfx.py` | Prompt → sound effect |
| Afternoon | Build audio mixer in FFmpeg | Voice (100%) + Music (15%) + SFX |
| Evening | Create `scripts/audio-mixer.js` | Combine all audio layers |

**Deliverable:** SFX generation + professional audio mixing ✅

---

### Day 10 — Sunday Sep 7: Background Removal + Compositing

| Time | Task | Details |
|------|------|---------|
| Morning | Install rembg | `pip install rembg[gpu]` |
| Morning | Test: avatar photo → transparent background | |
| Afternoon | Create avatar compositing pipeline | Avatar (no BG) + custom background |
| Afternoon | Add background library | 10-15 professional backgrounds |
| Evening | Integrate into avatar pipeline | Option: solid color / image / video BG |

**Deliverable:** Clean avatar compositing on any background ✅

---

### Day 11 — Monday Sep 8: Speed Ramp + Ken Burns

| Time | Task | Details |
|------|------|---------|
| Morning | Implement FFmpeg speed ramp | `setpts` filter for slow-mo/fast |
| Morning | Create presets: slow-mo, timelapse, dramatic | Config options |
| Afternoon | Implement Ken Burns (zoom/pan) | FFmpeg `zoompan` filter |
| Afternoon | Install RIFE for AI smooth slow-mo | `pip install rife-ncnn` |
| Evening | Add to pipeline options | Speed control in scene config |

**Deliverable:** Speed ramp + Ken Burns effects ✅

---

### Day 12 — Tuesday Sep 9: Multi-Format Export

| Time | Task | Details |
|------|------|---------|
| Morning | Create format export module | Input: video → Output: 3 sizes |
| Morning | 9:16 (Reels), 16:9 (YouTube), 1:1 (Feed) | Auto-crop/pad |
| Afternoon | Add watermark/logo overlay | Semi-transparent corner logo |
| Afternoon | Add to pipeline (auto-export all formats) | One render → 3 files |
| Evening | Create `scripts/export-formats.js` | |

**Deliverable:** One video → auto-export to all 3 platform formats ✅

---

### Day 13 — Wednesday Sep 10: Logo Animation + Lower Thirds

| Time | Task | Details |
|------|------|---------|
| Morning | Create Remotion component: `LogoIntro.jsx` | Animated brand intro (3-5 sec) |
| Morning | Create Remotion component: `LowerThird.jsx` | Name/title bar |
| Afternoon | Add Lottie support to Remotion | Import free animated templates |
| Afternoon | Create 3-4 intro/outro templates | Different styles |
| Evening | Integrate into main video pipeline | Auto-add intro/outro |

**Deliverable:** Animated intros, outros, and lower thirds ✅

---

### Day 14 — Thursday Sep 11: Upgrade Transcription (Local)

| Time | Task | Details |
|------|------|---------|
| Morning | Install Faster-Whisper (local) | `pip install faster-whisper` |
| Morning | Download model (~3 GB) | `large-v3` |
| Afternoon | Replace OpenAI API calls with local Whisper | Free transcription! |
| Afternoon | Test Tamil + English transcription quality | Compare with API |
| Evening | Add word-level timestamps (WhisperX style) | Better subtitle sync |

**Deliverable:** Free local transcription (no more API costs) ✅

---

### 📋 Week 2 Checklist:
- [ ] Background music generation working
- [ ] Sound effects generation working
- [ ] Audio mixing (voice + music + SFX)
- [ ] Background removal + compositing
- [ ] Speed ramp + Ken Burns effects
- [ ] Multi-format export (3 sizes)
- [ ] Logo animation + Lower thirds
- [ ] Local transcription (free, no API)

---

---

## WEEK 3: Full Pipeline + Image Generation
**Sep 12 (Fri) → Sep 18 (Thu)**  
**Goal:** Complete end-to-end pipeline, add image generation, all video types

---

### Day 15 — Friday Sep 12: Image Generation (SDXL-Turbo)

| Time | Task | Details |
|------|------|---------|
| Morning | Install Diffusers + SDXL-Turbo | `pip install diffusers transformers accelerate` |
| Morning | Download model (~7 GB) | `stabilityai/sdxl-turbo` |
| Afternoon | Create `ai/image/generate_image.py` | Prompt → image (1-2 sec!) |
| Afternoon | Test: thumbnails, backgrounds, product shots | |
| Evening | Create Node.js bridge | `scripts/image-bridge.js` |

**Deliverable:** Text → image generation (thumbnails, custom backgrounds) ✅

---

### Day 16 — Saturday Sep 13: Video Type Templates

| Time | Task | Details |
|------|------|---------|
| Morning | Create template: `content_reel.json` | 9:16, 30-60s, fast cuts |
| Morning | Create template: `professional.json` | 16:9, 2-5min, clean |
| Afternoon | Create template: `motivation.json` | 9:16, bold text, epic |
| Afternoon | Create template: `ad_campaign.json` | 15-30s, urgency, CTA |
| Evening | Create template: `podcast_clip.json` | 1:1, lower thirds |

**Deliverable:** 5 video type templates ready ✅

---

### Day 17 — Sunday Sep 14: "Prompt to Video" (Full Auto)

| Time | Task | Details |
|------|------|---------|
| Morning | Create master orchestrator: `scripts/create-video.js` | One command → full video |
| Morning | Input: `{ topic, type, language, duration }` → Output: video.mp4 | |
| Afternoon | Pipeline: Claude script → TTS → Lipsync → B-roll → Music → Assembly | |
| Afternoon | Test with shooting sports content | Full auto from topic |
| Evening | Add progress reporting (SSE to dashboard) | Real-time status |

**Deliverable:** Single prompt → complete professional video ✅

---

### Day 18 — Monday Sep 15: Video Translation

| Time | Task | Details |
|------|------|---------|
| Morning | Create `scripts/translate-video.js` | Tamil video → English |
| Morning | Pipeline: Transcribe → Translate text → TTS new language → Re-lipsync |
| Afternoon | Test Tamil → English translation | Full pipeline |
| Afternoon | Test English → Tamil | Reverse direction |
| Evening | Add to dashboard: "Translate" button per video | |

**Deliverable:** One-click video translation (like HeyGen!) ✅

---

### Day 19 — Tuesday Sep 16: Batch Processing

| Time | Task | Details |
|------|------|---------|
| Morning | Create job queue system | Process multiple videos in sequence |
| Morning | Add `scripts/batch-create.js` | CSV/JSON input → multiple videos |
| Afternoon | Test: Generate all 5 shooting sports videos in one batch | |
| Afternoon | Add batch status to dashboard | Progress per video |
| Evening | Error handling + retry logic | Auto-retry failed renders |

**Deliverable:** Batch video generation (5-10 videos from one command) ✅

---

### Day 20 — Wednesday Sep 17: Dashboard UI Updates

| Time | Task | Details |
|------|------|---------|
| Morning | Add "Create Avatar Video" tab to dashboard | New page |
| Morning | Form: script input, avatar select, voice select, background | |
| Afternoon | Add "Video Gallery" — view all generated videos | Thumbnails + download |
| Afternoon | Add "Translate" button on each video | One-click translate |
| Evening | Add "Batch Create" page | Upload CSV → generate many |

**Deliverable:** Full web UI for all avatar features ✅

---

### Day 21 — Thursday Sep 18: A/B Testing + Variants

| Time | Task | Details |
|------|------|---------|
| Morning | Create variant generator | Same script → 2-3 different hooks |
| Morning | Claude generates alternative openings | For ad testing |
| Afternoon | Auto-render all variants | Same content, different hooks |
| Afternoon | Add "Variants" tab in dashboard | View/compare/download all |
| Evening | Test with shooting sports ad variants | |

**Deliverable:** Automatic A/B video variant generation ✅

---

### 📋 Week 3 Checklist:
- [ ] Image generation (SDXL-Turbo)
- [ ] 5 video type templates
- [ ] "Prompt to video" (full auto)
- [ ] Video translation (Tamil↔English)
- [ ] Batch processing
- [ ] Dashboard UI (avatar tab, gallery, translate)
- [ ] A/B variant generation

---

---

## WEEK 4: Testing, Polish & Production Launch
**Sep 19 (Fri) → Sep 25 (Thu)**  
**Goal:** Production-ready, client videos, documentation

---

### Day 22 — Friday Sep 19: Quality Testing (All Video Types)

| Time | Task | Details |
|------|------|---------|
| All day | Generate 1 sample of EACH video type | Content Reel, Professional, Motivation, Ad, Podcast clip |
| All day | Review quality vs HeyGen reference | Note gaps, fix issues |
| Evening | Document quality issues + fixes needed | Priority list |

---

### Day 23 — Saturday Sep 20: Bug Fixes + Quality Improvements

| Time | Task | Details |
|------|------|---------|
| All day | Fix top 5 quality issues from Day 22 | Audio sync, visual glitches, text |
| Evening | Re-test all video types | Confirm fixes |

---

### Day 24 — Sunday Sep 21: Performance Optimization

| Time | Task | Details |
|------|------|---------|
| Morning | Profile bottlenecks (which step is slowest?) | TTS? Lipsync? Assembly? |
| Afternoon | Optimize: reduce model precision, batch processing | FP16, parallel |
| Evening | Test: time per video on your hardware | Document specs |

---

### Day 25 — Monday Sep 22: Client Workflow

| Time | Task | Details |
|------|------|---------|
| Morning | Create client-facing API | Simple: `POST /api/create { topic, type }` |
| Morning | Add authentication (API key per client) | Secure access |
| Afternoon | Create client pricing tiers | Free trial, Basic, Pro |
| Afternoon | Integrate with Razorpay (already have billing.js!) | Auto-charge per video |
| Evening | Test full client flow | Sign up → pay → create video → download |

---

### Day 26 — Tuesday Sep 23: Documentation

| Time | Task | Details |
|------|------|---------|
| Morning | Write README.md (updated) | Full project docs |
| Morning | Write API documentation | Endpoints, params, examples |
| Afternoon | Write setup guide (for team members) | Step-by-step install |
| Afternoon | Create video demo of the platform | Show dashboard in action |
| Evening | Write client onboarding guide | How clients use it |

---

### Day 27 — Wednesday Sep 24: Production Deploy

| Time | Task | Details |
|------|------|---------|
| Morning | Setup production environment | Clean install, .env config |
| Morning | Test all features on fresh install | Confirm nothing breaks |
| Afternoon | Create backup/restore scripts | Safety |
| Afternoon | Setup monitoring (error alerts) | Know when things fail |
| Evening | Deploy + run smoke tests | Everything green? |

---

### Day 28 — Thursday Sep 25: LAUNCH! 🚀

| Time | Task | Details |
|------|------|---------|
| Morning | Generate ALL 5 shooting sports videos (production quality) | First real client output |
| Morning | Generate English translated versions | 5 more |
| Afternoon | Share with founder for review | Get approval |
| Afternoon | Publish first videos on social media | Go live! |
| Evening | **CELEBRATE** 🎉 | Platform complete! |

---

### 📋 Week 4 Checklist:
- [ ] All video types tested and working
- [ ] Bug fixes + quality improvements
- [ ] Performance optimized
- [ ] Client workflow + billing active
- [ ] Documentation complete
- [ ] Production deployed
- [ ] First real client videos delivered
- [ ] **LAUNCHED** 🚀

---

---

## 📊 PROGRESS TRACKING

### Weekly Milestones:

| Week | End Date | Milestone | Status |
|------|----------|-----------|--------|
| Week 1 | Sep 4 (Thu) | Avatar speaks Tamil (voice + lip-sync) | ⬜ |
| Week 2 | Sep 11 (Thu) | Music, effects, multi-format, professional polish | ⬜ |
| Week 3 | Sep 18 (Thu) | Full auto pipeline, all video types, translate | ⬜ |
| Week 4 | Sep 25 (Thu) | Production-ready, client videos, LAUNCH | ⬜ |

---

## 💰 COST TO BUILD

| Item | Cost | When |
|------|------|------|
| Developer time (4 weeks) | Your own time | — |
| Storage (models ~27 GB) | Already have disk space | — |
| Claude API (script gen during testing) | ~$5-10 (~₹400-850) | Week 1-3 |
| Internet (model downloads) | Existing connection | — |
| **GPU (optional but recommended)** | ₹25,000 (RTX 3060) OR ₹0 (use CPU slower) | Week 1 |
| **TOTAL** | **₹400-850** (without GPU) or **₹25,400-25,850** (with GPU) | |

---

## 🎯 AFTER LAUNCH — Revenue Model

| Plan | Price/Video | Target Clients |
|------|------------|---------------|
| Free trial | 1 free video | Lead gen |
| Basic | ₹500/video | Small businesses |
| Pro | ₹300/video (bulk 10+) | Regular clients |
| Unlimited | ₹5,000/month | Agencies |

**Break-even (if GPU purchased): 50 videos at ₹500 = ₹25,000** → Recovered in month 1!

---

## ⚡ QUICK REFERENCE — Daily Commands

```bash
# Start development (daily)
cd D:\reelnex
npm run manager          # Start dashboard (port 3001)
npm run studio           # Start Remotion (port 3002)

# Test TTS
cd ai/tts
python generate_voice.py --text "வணக்கம்" --lang ta --output test.wav

# Test Lip-sync
cd ai/lipsync
python sync_video.py --photo avatar.png --audio test.wav --output result.mp4

# Full avatar pipeline
node scripts/avatar-pipeline.js --script "Your script here" --lang ta --avatar male_pro.png

# Generate full video (auto everything)
node scripts/create-video.js --topic "Shooting Sports" --type reel --lang ta --duration 60

# Batch generate
node scripts/batch-create.js --input scripts_batch.json

# Export all formats
node scripts/export-formats.js out/video.mp4
```

---

**Start today (Aug 28): Install F5-TTS → First Tamil voice by tonight!**

---

**Document prepared by:** ITPL Tech Team  
**Sprint Start:** Friday, August 28, 2026  
**Sprint End:** Thursday, September 25, 2026  
**Total Duration:** 28 days (4 weeks)

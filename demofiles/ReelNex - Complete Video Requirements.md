# 🎬 AI Video Generation — Complete Requirements by Video Type
## What's Compulsory for EVERY Type of Video

**Project:** ReelNex — Full AI Video Platform  
**Date:** August 28, 2026

---

## 📊 MASTER REQUIREMENT MATRIX

### All Video Types vs Requirements:

| Requirement | Content Reel | Animation | Product Shoot | Podcast | Professional | Speech | Motivation | Casting/Ad |
|-------------|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **VISUAL** | | | | | | | | |
| Avatar / Presenter | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| B-Roll footage | ✅ | ❌ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Animation/Motion graphics | ⚡ | ✅ | ⚡ | ❌ | ✅ | ⚡ | ✅ | ✅ |
| Image generation | ⚡ | ✅ | ✅ | ❌ | ⚡ | ❌ | ✅ | ✅ |
| Screen recording | ❌ | ❌ | ✅ | ❌ | ⚡ | ❌ | ❌ | ❌ |
| Background removal | ⚡ | ❌ | ✅ | ✅ | ✅ | ✅ | ⚡ | ✅ |
| Green screen / BG replace | ⚡ | ❌ | ⚡ | ✅ | ✅ | ✅ | ⚡ | ✅ |
| **AUDIO** | | | | | | | | |
| Text-to-Speech (TTS) | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Voice cloning | ✅ | ⚡ | ⚡ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Background music | ✅ | ✅ | ✅ | ✅ | ✅ | ⚡ | ✅ | ✅ |
| Sound effects | ✅ | ✅ | ✅ | ⚡ | ✅ | ❌ | ✅ | ✅ |
| Audio mixing/mastering | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Lip-sync | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **TEXT / TYPOGRAPHY** | | | | | | | | |
| Subtitles/Captions | ✅ | ⚡ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Text overlays | ✅ | ✅ | ✅ | ⚡ | ✅ | ✅ | ✅ | ✅ |
| Multi-language fonts | ✅ | ⚡ | ✅ | ⚡ | ✅ | ✅ | ✅ | ✅ |
| Lower thirds (name bars) | ⚡ | ❌ | ❌ | ✅ | ✅ | ✅ | ⚡ | ✅ |
| **EFFECTS** | | | | | | | | |
| Transitions | ✅ | ✅ | ✅ | ⚡ | ✅ | ⚡ | ✅ | ✅ |
| Color grading | ✅ | ⚡ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Speed ramp (slow-mo) | ✅ | ⚡ | ✅ | ❌ | ⚡ | ❌ | ✅ | ✅ |
| Zoom/Ken Burns | ✅ | ❌ | ✅ | ❌ | ⚡ | ✅ | ✅ | ⚡ |
| Vignette/Film grain | ⚡ | ❌ | ⚡ | ⚡ | ✅ | ⚡ | ✅ | ⚡ |
| **STRUCTURE** | | | | | | | | |
| Hook (first 3 sec) | ✅ | ✅ | ✅ | ⚡ | ✅ | ✅ | ✅ | ✅ |
| Intro/Branding | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| CTA (Call-to-Action) | ✅ | ⚡ | ✅ | ⚡ | ✅ | ⚡ | ✅ | ✅ |
| Outro/End card | ⚡ | ⚡ | ✅ | ✅ | ✅ | ⚡ | ✅ | ✅ |
| Logo watermark | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

**Legend:** ✅ = Compulsory | ⚡ = Optional/Nice-to-have | ❌ = Not needed

---

---

## 📋 DETAILED BREAKDOWN BY VIDEO TYPE

---

## 1. 📱 CONTENT REEL (Instagram / YouTube Shorts)

**Duration:** 15–60 seconds  
**Aspect:** 9:16 (vertical)  
**Platform:** Instagram Reels, YouTube Shorts, WhatsApp Status

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Hook** (0-3 sec) | Bold text/statement that stops scrolling | Remotion + Text animation |
| 2 | **Avatar/Presenter** | AI person speaks main message | MuseTalk + F5-TTS |
| 3 | **B-Roll** | Supporting visuals between speaker scenes | Wan2.1 / Veo 3 / Pexels |
| 4 | **TTS Voice** | Tamil/English narration | F5-TTS |
| 5 | **Background Music** | Upbeat, no vocals, 15-20% volume | Suno AI / MusicGen |
| 6 | **Text Overlays** | Key points, numbers, stats on screen | Remotion text component |
| 7 | **Subtitles** | Auto-captions (essential for no-sound viewers) | Whisper + subtitle.js |
| 8 | **Transitions** | White flash / quick cuts (every 3-5 sec) | Remotion |
| 9 | **Color Grade** | Vibrant, high contrast | style-presets.json |
| 10 | **CTA** (last 5 sec) | "Follow / Call / Visit" with contact | Text overlay + logo |
| 11 | **Logo Watermark** | Corner placement throughout | FFmpeg overlay |
| 12 | **Speed Ramp** | Slow-mo on key moments | FFmpeg setpts |

### Structure:
```
[0-3s]  HOOK — Bold text + shocking statement
[3-15s] CONTENT — Avatar speaks + B-roll
[15-50s] VALUE — Key points with text overlays
[50-60s] CTA — "Call now / Follow us"
```

---

## 2. 🎨 ANIMATION / MOTION GRAPHICS

**Duration:** 30–120 seconds  
**Aspect:** 9:16 or 16:9  
**Platform:** Instagram, YouTube, Website

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Motion graphics** | Animated shapes, icons, charts | Remotion + Lottie |
| 2 | **Text animation** | Kinetic typography, word reveal | Remotion spring/interpolate |
| 3 | **TTS Narration** | Voice explaining the animation | F5-TTS |
| 4 | **Background Music** | Matches animation energy/tempo | Suno AI |
| 5 | **Sound Effects** | Whoosh, pop, click on each transition | SFX library |
| 6 | **Color Scheme** | Brand-consistent palette | Template config |
| 7 | **Image Assets** | Icons, illustrations, characters | Stable Diffusion / stock |
| 8 | **Transitions** | Smooth, creative (wipe, slide, morph) | Remotion animation |
| 9 | **Timing/Rhythm** | Animations sync to music beat | Manual/AI sync |
| 10 | **Intro/Outro** | Branded open and close | Logo animation |

### Structure:
```
[0-3s]   BRAND INTRO — Logo animation
[3-10s]  HOOK — Problem statement (animated text)
[10-90s] MAIN — Animated infographics/explainer
[90-110s] SUMMARY — Key takeaways
[110-120s] CTA — Contact info + logo
```

---

## 3. 📸 PRODUCT SHOOT / DEMO

**Duration:** 60–180 seconds  
**Aspect:** 16:9 (YouTube) or 9:16 (Reels)  
**Platform:** YouTube, Website, Instagram

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Product visuals** | AI-generated product shots / screen recording | Veo 3 / SD / Screen capture |
| 2 | **TTS Narration** | Professional voice explaining features | F5-TTS (cloned voice) |
| 3 | **Screen recording** | If software product | FFmpeg screen cap |
| 4 | **Text overlays** | Feature names, prices, specs | Remotion |
| 5 | **Background Music** | Corporate, subtle | Suno AI |
| 6 | **Zoom/Pan** | Ken Burns on product images | Remotion/FFmpeg |
| 7 | **Subtitles** | Accessibility | Whisper + subtitle.js |
| 8 | **Color Grade** | Clean, bright, product-focused | Custom preset |
| 9 | **Transitions** | Smooth dissolve | Remotion |
| 10 | **Branding** | Logo + brand colors throughout | Template |
| 11 | **CTA** | "Buy now / Book demo / Visit site" | End card |
| 12 | **Background removal** | Product on clean background | rembg |

### Structure:
```
[0-5s]   HOOK — Problem / "Introducing..."
[5-30s]  OVERVIEW — What it is, who it's for
[30-120s] FEATURES — Demo each feature (3-5 features × 20s each)
[120-150s] PROOF — Testimonials, stats, results
[150-180s] CTA — Price + "Buy now / Book demo"
```

---

## 4. 🎙️ PODCAST / TALKING HEAD

**Duration:** 5–60 minutes  
**Aspect:** 16:9 (landscape) or 1:1 (clips)  
**Platform:** YouTube, Spotify (video), LinkedIn

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Avatar/Presenter** | AI talking head (or real footage) | MuseTalk / real camera |
| 2 | **Lip-sync** | Perfect audio-to-mouth sync | MuseTalk |
| 3 | **Background** | Clean studio / gradient / virtual set | Background image/video |
| 4 | **Lower thirds** | Name, title, topic bar | Remotion component |
| 5 | **Background Music** | Very subtle (5-10% volume) intro/outro only | Suno AI |
| 6 | **Subtitles** | Full word-by-word captions | Whisper + subtitle.js |
| 7 | **Chapter markers** | Topic timestamps | AI analysis |
| 8 | **Audio quality** | Noise reduction, normalization | FFmpeg loudnorm |
| 9 | **Intro/Outro** | Branded 5-10 sec open/close | Remotion template |
| 10 | **Color Grade** | Warm, comfortable, studio feel | Custom preset |

### Structure:
```
[0-10s]    INTRO — Logo + "Welcome to [show]"
[10-30s]   HOOK — Today's topic teaser
[30s-Xmin] CONTENT — Main discussion
[Last 60s]  OUTRO — Summary + "Subscribe/Follow"
```

### Clip extraction (for Reels):
```
Full podcast (30 min) → AI identifies best 5-6 clips (30-60 sec each)
Each clip → Auto-caption + 9:16 crop → Publish as Reels
```

---

## 5. 💼 PROFESSIONAL / CORPORATE

**Duration:** 60–300 seconds  
**Aspect:** 16:9 (landscape)  
**Platform:** YouTube, Website, LinkedIn, Presentations

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Avatar/Presenter** | Professional AI spokesperson | MuseTalk (formal avatar) |
| 2 | **Voice** | Confident, clear, professional tone | F5-TTS (cloned CEO voice) |
| 3 | **Lip-sync** | Perfect sync (corporate = zero tolerance for errors) | MuseTalk |
| 4 | **Background** | Office / branded virtual set | Custom image |
| 5 | **B-Roll** | Corporate footage (office, team, product) | Veo 3 / stock |
| 6 | **Motion Graphics** | Data charts, infographics | Remotion |
| 7 | **Lower Thirds** | Speaker name, designation | Remotion component |
| 8 | **Subtitles** | Mandatory for accessibility | Whisper + burn |
| 9 | **Background Music** | Corporate, inspiring, subtle | Suno AI |
| 10 | **Transitions** | Clean dissolve (no flashy) | Remotion |
| 11 | **Color Grade** | Clean, neutral, professional | Corporate preset |
| 12 | **Intro/Outro** | Company branding (5-8 sec each) | Logo animation |
| 13 | **Logo Watermark** | Throughout (semi-transparent) | FFmpeg |
| 14 | **Multi-language** | Translate to 2-3 languages | Voice swap + lip-sync |

### Structure:
```
[0-8s]    BRAND INTRO — Logo animation
[8-20s]   HOOK — Problem/opportunity statement
[20-60s]  WHO WE ARE — Company/product overview
[60-180s] VALUE — Features/benefits (with data)
[180-240s] PROOF — Results, testimonials, clients
[240-270s] CTA — "Contact us / Book demo"
[270-300s] OUTRO — Logo + contact details
```

---

## 6. 🎤 SPEECH / PRESENTATION

**Duration:** 2–10 minutes  
**Aspect:** 16:9 (landscape)  
**Platform:** YouTube, Website, Internal/training

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Avatar/Speaker** | AI person delivering the speech | MuseTalk |
| 2 | **Voice** | Natural, authoritative, expressive | F5-TTS (clone) |
| 3 | **Lip-sync** | Perfect (long-form requires consistency) | MuseTalk |
| 4 | **Background** | Podium / conference / clean backdrop | Custom image |
| 5 | **Key point overlays** | Text appears for important stats | Remotion |
| 6 | **B-Roll inserts** | Supporting visuals between speech | Veo 3 / stock |
| 7 | **Subtitles** | Full captions | Whisper |
| 8 | **Zoom/Ken Burns** | On supporting images | Remotion |
| 9 | **Background Music** | Very minimal (intro/outro only) | Suno AI |
| 10 | **Chapter markers** | For YouTube timestamps | AI analysis |

### Structure:
```
[0-15s]    INTRO — Speaker introduction + topic
[15-30s]   HOOK — Why this matters / shocking stat
[30s-8min] BODY — Main speech (3-5 key points × 90s each)
[8-9min]   SUMMARY — Recap key takeaways
[9-10min]  CTA — "Take action / Join / Follow"
```

---

## 7. 🔥 MOTIVATION / INSPIRATION

**Duration:** 30–90 seconds  
**Aspect:** 9:16 (vertical) — Reels/Shorts  
**Platform:** Instagram, YouTube Shorts, WhatsApp

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Avatar/Speaker** | Confident, energetic presenter | MuseTalk |
| 2 | **Voice** | Powerful, emotional, inspiring tone | F5-TTS (dramatic) |
| 3 | **B-Roll** | Epic visuals (nature, sports, success) | Veo 3 / stock |
| 4 | **Text Overlays** | Bold motivational quotes | Remotion (Impact font) |
| 5 | **Background Music** | Emotional build-up (orchestral/epic) | Suno AI |
| 6 | **Sound Effects** | Bass drops, whoosh, impact | SFX library |
| 7 | **Speed Ramp** | Slow-mo on dramatic moments | FFmpeg |
| 8 | **Color Grade** | Cinematic, dark, contrasty | Cinematic preset |
| 9 | **Transitions** | Quick cuts + flash | Remotion |
| 10 | **Text Animation** | Word-by-word punch-in | AccentText component |
| 11 | **Vignette** | Dark edges for drama | FFmpeg |
| 12 | **Zoom Effect** | Progressive zoom on speaker | Remotion |

### Structure:
```
[0-3s]   HOOK — "What if I told you..." (text + dramatic B-roll)
[3-20s]  BUILD — Emotional story/context (speaker + visuals)
[20-60s] MESSAGE — Core motivation (text overlays + B-roll)
[60-75s] CLIMAX — Most powerful line + epic music peak
[75-90s] CTA — "Start today / Never give up" + branding
```

---

## 8. 📢 CASTING / AD CAMPAIGN

**Duration:** 15–60 seconds  
**Aspect:** 9:16 (Reels) + 16:9 (YouTube pre-roll) + 1:1 (Feed)  
**Platform:** Instagram Ads, YouTube Ads, Facebook Ads

### Compulsory Requirements:

| # | Component | What's Needed | Tool |
|---|-----------|---------------|------|
| 1 | **Avatar/Spokesperson** | Attractive, trustworthy presenter | MuseTalk |
| 2 | **Voice** | Persuasive, clear, regional accent | F5-TTS |
| 3 | **Hook** (CRITICAL) | Must hook in 1-2 seconds | Bold text + sound |
| 4 | **Product/Service visual** | What you're selling | Veo 3 / product photo |
| 5 | **Text Overlays** | Offer, price, deadline, urgency | Remotion (bold) |
| 6 | **Background Music** | Energetic, upbeat | Suno AI |
| 7 | **Sound Effects** | Notification sound, cash register, urgency | SFX |
| 8 | **CTA** (STRONG) | "Buy Now / Limited Offer / Call Today" | End screen |
| 9 | **Urgency elements** | Timer, "Only X left", deadline | Remotion animation |
| 10 | **Social proof** | "10,000+ customers" / "5-star rated" | Text overlay |
| 11 | **Multi-format** | Export in ALL 3 aspect ratios | Batch render |
| 12 | **A/B variants** | 2-3 different hooks for testing | Script variants |
| 13 | **Logo + Branding** | Prominent throughout | Overlay |
| 14 | **Color Grade** | Bright, attention-grabbing | High saturation |

### Structure:
```
[0-2s]   HOOK — Problem OR shocking stat (MUST stop scroll)
[2-10s]  PROBLEM — "Are you struggling with...?"
[10-30s] SOLUTION — "Here's how [Product] helps..."
[30-45s] PROOF — Results, numbers, testimonials
[45-55s] OFFER — Price, discount, limited time
[55-60s] CTA — "Click / Call / Buy NOW" (urgency)
```

---

---

## ⏱️ DURATION GUIDE BY VIDEO TYPE

| Video Type | Short | Standard | Long | Platform |
|-----------|-------|----------|------|----------|
| **Content Reel** | 15s | 30-45s | 60s | Instagram, YouTube Shorts |
| **Animation** | 30s | 60s | 120s | Instagram, YouTube |
| **Product Demo** | 30s | 90s | 180s | YouTube, Website |
| **Podcast** | — | 15-30 min | 60 min | YouTube, Spotify |
| **Podcast Clip** | 30s | 60s | 90s | Instagram, LinkedIn |
| **Professional** | 60s | 180s | 300s | YouTube, LinkedIn |
| **Speech** | 60s | 3-5 min | 10 min | YouTube, Website |
| **Motivation** | 15s | 45s | 90s | Instagram, YouTube Shorts |
| **Ad Campaign** | 15s | 30s | 60s | All platforms |

---

## 🧱 UNIVERSAL REQUIREMENTS (Needed in EVERY video type)

These are **compulsory across ALL video types:**

| # | Requirement | Why | Tool in ReelNex |
|---|-------------|-----|-----------------|
| 1 | **Script/Content** | Foundation of everything | Claude API ✅ |
| 2 | **Audio (voice/music)** | Videos without audio = skip | F5-TTS + Suno ❌ |
| 3 | **Text/Subtitles** | 80% watch without sound | subtitle.js ✅ |
| 4 | **Color Grading** | Professional look | style-presets ✅ |
| 5 | **Transitions** | Smooth flow between scenes | Remotion ✅ |
| 6 | **Logo/Branding** | Brand recognition | FFmpeg overlay ⚡ |
| 7 | **Hook (first 3s)** | Retention or they scroll | Remotion text ✅ |
| 8 | **Export quality** | 1080p minimum | FFmpeg CRF 18 ✅ |
| 9 | **Correct aspect ratio** | Platform-specific | Template config ✅ |
| 10 | **Audio mixing** | Voice > Music balance | FFmpeg ✅ |

---

## 🔴 WHAT REELNEX STILL NEEDS (Priority Build Order)

| Priority | Feature | Required For | Build Time |
|----------|---------|-------------|-----------|
| 🔴 **P0** | Text-to-Speech (F5-TTS) | ALL videos with narration | 1 week |
| 🔴 **P0** | Lip-sync (MuseTalk) | ALL avatar/presenter videos | 1 week |
| 🔴 **P0** | Background music gen | ALL videos | 2 days |
| 🟡 **P1** | Sound effects library | Content, Animation, Motivation, Ads | 2 days |
| 🟡 **P1** | Lower thirds component | Podcast, Professional, Speech | 1 day |
| 🟡 **P1** | Multi-format export (3 sizes) | Ads (mandatory) | 1 day |
| 🟡 **P1** | Ken Burns / zoom | Product, Motivation | 2 days |
| 🟡 **P1** | Speed ramp | Content, Product, Motivation | 1 day |
| 🟡 **P1** | Logo animation | ALL (professional touch) | 2 days |
| 🟢 **P2** | Background removal (rembg) | Product, Professional | 1 day |
| 🟢 **P2** | Image generation (SD) | Animation, Product, Ads | 3 days |
| 🟢 **P2** | More transitions (slide, wipe) | Animation, Ads | 2 days |
| 🟢 **P2** | Kinetic typography | Animation, Motivation | 3 days |
| 🟢 **P2** | A/B variant generation | Ads | 2 days |
| 🟢 **P2** | Auto-publish (social APIs) | All | 3 days |

---

## 💡 SUMMARY: Minimum Viable Video Platform

To produce ALL 8 video types, ReelNex needs **these 15 core capabilities:**

```
┌─────────────────────────────────────────────────────────┐
│           REELNEX — COMPLETE VIDEO ENGINE                 │
├─────────────────────────────────────────────────────────┤
│                                                           │
│  GENERATION:                                              │
│  ├── 1. Script writing (Claude)            ✅ DONE       │
│  ├── 2. Text-to-Speech (F5-TTS)           ❌ BUILD      │
│  ├── 3. Voice cloning                     ❌ BUILD      │
│  ├── 4. Lip-sync avatar (MuseTalk)        ❌ BUILD      │
│  ├── 5. B-Roll generation (Wan2.1)        ✅ DONE       │
│  └── 6. Background music (Suno/MusicGen) ❌ BUILD      │
│                                                           │
│  POST-PRODUCTION:                                         │
│  ├── 7. Color grading                     ✅ DONE       │
│  ├── 8. Transitions                       ✅ DONE       │
│  ├── 9. Text animations                   ✅ DONE       │
│  ├── 10. Subtitles                        ✅ DONE       │
│  ├── 11. Audio mixing                     ✅ DONE       │
│  ├── 12. Speed ramp                       ❌ BUILD      │
│  └── 13. Lower thirds + Logo             ❌ BUILD      │
│                                                           │
│  DELIVERY:                                                │
│  ├── 14. Multi-format export              ❌ BUILD      │
│  └── 15. Client dashboard + billing       ✅ DONE       │
│                                                           │
│  SCORE: 8/15 DONE = 53%                                  │
│  REMAINING: 7 features × ~2 days each = 14 days          │
│                                                           │
└─────────────────────────────────────────────────────────┘
```

---

**Build the 7 missing pieces → ReelNex becomes a complete AI video platform that replaces HeyGen, CapCut, and InVideo combined — all self-hosted, unlimited, free forever.**

---

**Document prepared by:** ITPL Tech Team  
**Date:** August 28, 2026

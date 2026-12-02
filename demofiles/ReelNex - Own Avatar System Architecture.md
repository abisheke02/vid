# 🤖 ReelNex — Build Your Own Avatar System (Open-Source HeyGen Alternative)
## Architecture Document

**Project:** ReelNex Avatar Pipeline  
**Location:** D:\reelnex (extend existing project)  
**Date:** August 27, 2026  
**Goal:** Replace HeyGen dependency with self-hosted open-source stack

---

## 📌 What We're Building

A **self-hosted avatar video generator** inside ReelNex that:
1. Takes a text script (Tamil/English)
2. Generates voice from text (or clones a voice)
3. Lip-syncs an avatar/photo to speak
4. Outputs a professional talking-head video

**End result:** Same as HeyGen — but FREE, unlimited, runs on your machine.

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                 REELNEX AVATAR PIPELINE (Self-Hosted)                 │
├─────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐       │
│  │  STEP 1  │    │  STEP 2  │    │  STEP 3  │    │  STEP 4  │       │
│  │  SCRIPT  │───▶│  VOICE   │───▶│ LIP-SYNC │───▶│ ASSEMBLE │       │
│  │          │    │          │    │          │    │          │       │
│  │ Claude   │    │ F5-TTS / │    │MuseTalk /│    │ FFmpeg + │       │
│  │ API      │    │ XTTS-v2  │    │SadTalker │    │ Remotion │       │
│  └──────────┘    └──────────┘    └──────────┘    └──────────┘       │
│                                                                       │
│  EXISTING REELNEX FEATURES (already built):                          │
│  ├── B-Roll Generation (Wan2.1)                                      │
│  ├── Transcription (Whisper)                                         │
│  ├── Auto-Cut + Color Grading                                        │
│  ├── Subtitles (multi-language)                                      │
│  └── Manager Dashboard + Billing                                     │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 🔧 Open-Source Models — Best Options (2026)

### For VOICE (Text-to-Speech + Voice Cloning):

| Model | Quality | Tamil Support | Clone From | VRAM | Speed | License |
|-------|---------|--------------|-----------|------|-------|---------|
| **F5-TTS** ⭐ | 5/5 | ✅ Multi-lang | 5-15 sec audio | 4-6 GB | Fast | Apache 2.0 |
| **XTTS-v2 (Coqui)** | 4.5/5 | ✅ 17 languages | 6 sec audio | 4-6 GB | Fast | MPL-2.0 |
| **Qwen3-TTS** (NEW) | 5/5 | ✅ Multi-lang | 3 sec audio! | 8 GB | Fast | Apache 2.0 |
| **Kokoro-82M** | 4/5 | English mainly | No cloning | 2-3 GB | Very fast | Apache 2.0 |
| **Bark** | 3.5/5 | Limited | Short samples | 8 GB | Slow | MIT |

**🏆 Recommended: F5-TTS** (best quality voice cloning, Apache 2.0, works with Tamil)
**Backup: XTTS-v2** (proven, stable, 17 languages including Tamil)

---

### For LIP-SYNC (Make Photo/Video Speak):

| Model | Quality | Speed | VRAM | Input Type | License |
|-------|---------|-------|------|-----------|---------|
| **MuseTalk** ⭐ | 4.5/5 | 30fps real-time | 4 GB min | Photo/Video + Audio | MIT |
| **LatentSync** | 5/5 | Slower | 8 GB | Video + Audio | Open |
| **SadTalker** | 4/5 | Medium | 4-6 GB | Single Photo + Audio | MIT |
| **Wav2Lip** | 3.5/5 | Fast | 4 GB | Video + Audio | Open |
| **daVinci-MagiHuman** | 5/5 | 2 sec/5sec clip | 80 GB (H100!) | Text → Full video | Apache 2.0 |
| **Duix-Avatar** | 4/5 | Offline | 8 GB | Full toolkit | Open |

**🏆 Recommended: MuseTalk** (MIT license, runs on 4GB VRAM, real-time, proven quality)  
**Future upgrade: daVinci-MagiHuman** (when you get H100 GPU — generates everything from text)

---

### For FULL PIPELINE (Generate Person from Scratch):

| Model | What It Does | Hardware | When to Use |
|-------|-------------|----------|-------------|
| **daVinci-MagiHuman (15B)** | Text → full talking head video (no photo needed!) | H100 (80GB) | Future / cloud GPU |
| **MuseTalk + F5-TTS** | Photo + script → talking video | RTX 3060+ (8GB) | NOW ✅ |
| **SadTalker + XTTS** | Photo + script → talking video | RTX 3050+ (4GB) | Budget option |

---

## ✅ Recommended Stack for ReelNex (Your Hardware)

Based on your system (100GB RAM, likely no dedicated GPU or mid-range GPU):

| Component | Model | Why |
|-----------|-------|-----|
| **Voice/TTS** | F5-TTS | Best quality, Tamil support, 5-sec clone |
| **Lip-Sync** | MuseTalk | MIT license, 4GB VRAM, real-time quality |
| **Script** | Claude API (already in ReelNex) | Best for Tamil script generation |
| **B-Roll** | Wan2.1 (already in ReelNex) | Already working! |
| **Assembly** | FFmpeg + Remotion (already in ReelNex) | Already working! |

---

## 📁 New Folder Structure (Added to ReelNex)

```
D:\reelnex/
├── 📁 ai/                          ← EXISTS
│   ├── generate_broll.py           ← EXISTS (Wan2.1)
│   ├── model_manager.py            ← EXISTS
│   ├── 📁 tts/                     ← NEW: Voice synthesis
│   │   ├── setup_tts.bat           ← One-time setup
│   │   ├── requirements_tts.txt
│   │   ├── generate_voice.py       ← Text → Speech (F5-TTS)
│   │   ├── clone_voice.py          ← Clone from sample audio
│   │   └── 📁 voices/             ← Stored voice samples
│   │       ├── tamil_male_01.wav
│   │       ├── tamil_female_01.wav
│   │       └── custom_founder.wav
│   ├── 📁 lipsync/                 ← NEW: Lip-sync engine
│   │   ├── setup_lipsync.bat       ← One-time setup
│   │   ├── requirements_lipsync.txt
│   │   ├── sync_video.py           ← Photo + Audio → Talking video
│   │   └── 📁 avatars/            ← Avatar photos
│   │       ├── male_professional.png
│   │       ├── female_presenter.png
│   │       └── custom_client.png
│   └── 📁 avatar_pipeline/         ← NEW: Full pipeline orchestrator
│       ├── pipeline.py             ← Script → Voice → LipSync → Video
│       └── config.yaml             ← Pipeline settings
├── 📁 ai_models/                   ← EXISTS
│   ├── 📁 wan2.1-1.3b/            ← EXISTS (B-roll)
│   ├── 📁 f5-tts/                 ← NEW: Voice model (~2 GB)
│   └── 📁 musetalk/               ← NEW: Lip-sync model (~3 GB)
├── 📁 scripts/                     ← EXISTS
│   ├── ... (existing 17 scripts)
│   ├── avatar-pipeline.js          ← NEW: Node.js bridge to Python
│   └── avatar-translate.js         ← NEW: Translate avatar video
├── 📁 manager/
│   ├── server.js                   ← UPDATE: Add avatar API endpoints
│   └── 📁 public/                 ← UPDATE: Add avatar UI
└── package.json                    ← UPDATE: Add avatar commands
```

---

## 🔄 Avatar Pipeline Flow (How It Works)

### Input:
```json
{
  "script": "உங்களுக்கு தெரியுமா? Shooting Sports மூலம் Government Job கிடைக்கும்!",
  "language": "Tamil",
  "avatar": "male_professional.png",
  "voice": "tamil_male_01.wav",
  "duration": "60 seconds",
  "background": "#1B3A5C",
  "output_format": "9:16"
}
```

### Processing:
```
Step 1: Script → Claude breaks into scenes (already working in ReelNex)
          ↓
Step 2: Each scene text → F5-TTS generates Tamil speech audio
          ↓
Step 3: Audio + Avatar photo → MuseTalk generates lip-synced video
          ↓
Step 4: FFmpeg combines all scene videos + adds background + logo + text
          ↓
Step 5: Remotion adds text overlays, transitions, subtitles
          ↓
OUTPUT: final_avatar_video.mp4
```

---

## ⏱️ Expected Performance (On Your Machine)

### Without GPU (CPU only):
| Step | Time for 1-min video |
|------|---------------------|
| Script generation (Claude API) | 5 seconds |
| Voice generation (F5-TTS CPU) | 3-5 minutes |
| Lip-sync (MuseTalk CPU) | 15-30 minutes |
| Assembly (FFmpeg) | 30 seconds |
| **TOTAL** | **20-35 minutes** |

### With GPU (RTX 3060 / 8GB VRAM):
| Step | Time for 1-min video |
|------|---------------------|
| Script generation (Claude API) | 5 seconds |
| Voice generation (F5-TTS GPU) | 15-30 seconds |
| Lip-sync (MuseTalk GPU) | 1-2 minutes |
| Assembly (FFmpeg) | 30 seconds |
| **TOTAL** | **2-3 minutes** ⚡ |

### With Cloud GPU (RunPod / Vast.ai):
| Step | Time for 1-min video | Cost |
|------|---------------------|------|
| Full pipeline on A100/H100 | 30-60 seconds | ~₹5-15 per video |

---

## 💰 Cost Comparison

| | HeyGen ($24/mo) | ReelNex Avatar (Self-hosted) |
|--|--|--|
| Monthly cost | $24-60/month | ₹0 (own hardware) or ₹500-1000/month (cloud GPU) |
| Cost per video | ₹20-130 | ₹0-15 |
| Videos/month limit | 37-150 (credit-based) | **UNLIMITED** |
| Voice cloning | Limited (1 clone on Creator) | **UNLIMITED** clones |
| Languages | 175+ | Tamil, English + expandable |
| Avatar options | Stock library | Any photo you upload |
| Customization | Limited | **FULL CONTROL** |
| Offline capable | ❌ No | ✅ Yes |
| Data privacy | ❌ Cloud (their servers) | ✅ 100% local |

---

## 🚀 Implementation Plan

### Phase 1: Voice Engine (Week 1)
| Day | Task | Time |
|-----|------|------|
| Day 1 | Install F5-TTS + download model | 2 hours |
| Day 2 | Create `generate_voice.py` — text → Tamil/English speech | 3 hours |
| Day 3 | Create `clone_voice.py` — clone from sample | 2 hours |
| Day 4 | Test with shooting sports scripts | 2 hours |
| Day 5 | Integrate with ReelNex pipeline (Node.js bridge) | 3 hours |

### Phase 2: Lip-Sync Engine (Week 2)
| Day | Task | Time |
|-----|------|------|
| Day 1 | Install MuseTalk + download model | 2 hours |
| Day 2 | Create `sync_video.py` — photo + audio → talking video | 3 hours |
| Day 3 | Test with different avatar photos | 2 hours |
| Day 4 | Optimize quality (resolution, smoothness) | 3 hours |
| Day 5 | Create avatar photo library (5-10 presenters) | 2 hours |

### Phase 3: Full Pipeline (Week 3)
| Day | Task | Time |
|-----|------|------|
| Day 1 | Create `pipeline.py` — orchestrate all steps | 4 hours |
| Day 2 | Add to ReelNex manager (new API endpoints) | 3 hours |
| Day 3 | Add avatar UI to dashboard | 3 hours |
| Day 4 | Scene-by-scene assembly with backgrounds | 3 hours |
| Day 5 | Text overlays + subtitles integration | 2 hours |

### Phase 4: Polish & Production (Week 4)
| Day | Task | Time |
|-----|------|------|
| Day 1 | Multi-language translate (voice swap) | 3 hours |
| Day 2 | Batch processing (multiple videos at once) | 3 hours |
| Day 3 | Quality testing + bug fixes | 4 hours |
| Day 4 | Client-facing API + documentation | 3 hours |
| Day 5 | First production video for shooting sports | 2 hours |

---

## 🛠️ Setup Commands

### Step 1: Install F5-TTS
```bash
cd D:\reelnex\ai
mkdir tts && cd tts

# Create environment
python -m venv venv_tts
venv_tts\Scripts\activate

# Install
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu118
pip install f5-tts

# Download model (~2 GB)
python -c "from f5_tts.api import F5TTS; model = F5TTS(); print('F5-TTS ready!')"
```

### Step 2: Install MuseTalk
```bash
cd D:\reelnex\ai
mkdir lipsync && cd lipsync

# Clone MuseTalk
git clone https://github.com/TMElyralab/MuseTalk.git
cd MuseTalk

# Create environment
conda create -n musetalk python=3.10
conda activate musetalk
pip install torch==2.0.1 torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
pip install -r requirements.txt

# Download weights
sh download_weights.sh
```

### Step 3: Test
```bash
# Test voice
cd D:\reelnex\ai\tts
python generate_voice.py --text "வணக்கம்! GTRC Shooting Academy-க்கு வரவேற்கிறோம்" --lang ta --output test_voice.wav

# Test lip-sync
cd D:\reelnex\ai\lipsync
python sync_video.py --photo avatars/male_pro.png --audio ../tts/test_voice.wav --output test_avatar.mp4
```

---

## 📝 Key Code: Avatar Pipeline (pipeline.py)

```python
"""
ReelNex Avatar Pipeline — Self-hosted HeyGen Alternative
Script → Voice (F5-TTS) → Lip-Sync (MuseTalk) → Final Video
"""

import os
import json
import subprocess
from pathlib import Path

class AvatarPipeline:
    def __init__(self, config_path="config.yaml"):
        self.config = self.load_config(config_path)
        self.tts_model = None
        self.lipsync_model = None
    
    def generate_video(self, request: dict) -> str:
        """
        Full pipeline: script → avatar video
        
        request = {
            "script": "Tamil text here...",
            "language": "ta",  # ta=Tamil, en=English
            "avatar": "male_professional.png",
            "voice_sample": "tamil_male_01.wav",  # for cloning
            "background": "#1B3A5C",
            "aspect_ratio": "9:16",
            "add_subtitles": True,
            "output_path": "out/final_video.mp4"
        }
        """
        
        scenes = self.split_into_scenes(request['script'])
        scene_videos = []
        
        for i, scene in enumerate(scenes):
            print(f"Processing scene {i+1}/{len(scenes)}...")
            
            # Step 1: Generate voice
            audio_path = self.generate_voice(
                text=scene['text'],
                language=request['language'],
                voice_sample=request.get('voice_sample'),
                output=f"temp/scene_{i}_audio.wav"
            )
            
            # Step 2: Generate lip-synced video
            video_path = self.generate_lipsync(
                avatar=request['avatar'],
                audio=audio_path,
                output=f"temp/scene_{i}_video.mp4"
            )
            
            scene_videos.append(video_path)
        
        # Step 3: Assemble all scenes
        final = self.assemble_video(
            scene_videos=scene_videos,
            background=request.get('background'),
            aspect_ratio=request.get('aspect_ratio', '9:16'),
            subtitles=request.get('add_subtitles', True),
            output=request['output_path']
        )
        
        return final
    
    def generate_voice(self, text, language, voice_sample, output):
        """F5-TTS: text → speech audio"""
        from f5_tts.api import F5TTS
        
        if self.tts_model is None:
            self.tts_model = F5TTS()
        
        self.tts_model.infer(
            ref_file=voice_sample,  # 5-15 sec sample for voice cloning
            ref_text="",            # auto-detect from sample
            gen_text=text,
            file_wave=output
        )
        return output
    
    def generate_lipsync(self, avatar, audio, output):
        """MuseTalk: photo + audio → talking video"""
        # Call MuseTalk inference
        cmd = [
            "python", "inference.py",
            "--source_image", avatar,
            "--driven_audio", audio,
            "--output", output,
            "--version", "v1.5"
        ]
        subprocess.run(cmd, cwd="D:/reelnex/ai/lipsync/MuseTalk")
        return output
    
    def assemble_video(self, scene_videos, background, aspect_ratio, subtitles, output):
        """FFmpeg: combine all scenes + add background + text"""
        # Create concat file
        concat_file = "temp/concat.txt"
        with open(concat_file, 'w') as f:
            for v in scene_videos:
                f.write(f"file '{v}'\n")
        
        # Concatenate
        subprocess.run([
            "ffmpeg", "-y", "-f", "concat", "-safe", "0",
            "-i", concat_file, "-c", "copy", output
        ])
        
        return output
```

---

## 🎯 What This Gives You vs HeyGen:

| Feature | HeyGen | Your ReelNex (after build) |
|---------|--------|---------------------------|
| Avatar from photo | ✅ | ✅ (MuseTalk) |
| Voice cloning | ✅ (1 clone) | ✅ **UNLIMITED** clones |
| Tamil voice | ✅ | ✅ (F5-TTS) |
| English voice | ✅ | ✅ |
| Lip-sync quality | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ (close!) |
| B-roll generation | ❌ (external) | ✅ (Wan2.1 built-in!) |
| Auto-cut + edit | ❌ | ✅ (already built!) |
| Subtitles | ✅ Basic | ✅ (already built!) |
| Color grading | ❌ | ✅ (already built!) |
| Cost per video | ₹20-130 | **₹0-15** |
| Monthly limit | 37-150 videos | **UNLIMITED** |
| Data privacy | ❌ Cloud | ✅ **100% local** |
| Offline | ❌ | ✅ |

---

## ⚠️ Limitations (Be Honest with Founder):

| Limitation | Workaround |
|-----------|-----------|
| GPU needed for fast generation | Use cloud GPU (₹5-15/video) or run overnight on CPU |
| Lip-sync not as perfect as HeyGen (yet) | MuseTalk is 90% there; daVinci-MagiHuman is 100% (needs H100) |
| Tamil voice quality depends on sample | Get 30-sec clean recording for best clone |
| No 175+ languages (like HeyGen) | Tamil + English + Hindi covered; add more later |
| Setup takes time | One-time 4-week build; then unlimited forever |
| No stock avatar library | Create your own (10-20 professional photos) |

---

## 🔮 Future Upgrade Path:

| Timeline | Upgrade | Impact |
|----------|---------|--------|
| **Now** | MuseTalk + F5-TTS | Good quality, runs on your machine |
| **3 months** | Add LatentSync | Better quality lip-sync |
| **6 months** | Cloud GPU (A100) + daVinci-MagiHuman | HeyGen-level quality, generates person from text |
| **12 months** | Fine-tune model on your avatar data | Perfect custom avatars |

---

**Ready to start building? First step: Install F5-TTS and test Tamil voice generation.**

---

**Document prepared by:** ITPL Tech Team  
**Date:** August 27, 2026

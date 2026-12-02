/**
 * create-video.js — ReelNex MASTER ORCHESTRATOR
 * ==============================================
 * Full "prompt to video" pipeline. Takes a topic and produces a complete video.
 *
 * Pipeline Steps (9 total):
 *   1. Generate script with Claude API
 *   2. Generate voice with TTS (Python)
 *   3. Generate lip-sync avatar video (Python)
 *   4. Generate B-roll clips (Python Wan2.1)
 *   5. Generate background music (Python MusicGen)
 *   6. Generate SFX (Python Stable Audio)
 *   7. Mix all audio layers (Python mixer)
 *   8. Composite final video (FFmpeg: avatar + b-roll + text + music)
 *   9. Export all formats (Python export)
 *
 * Usage:
 *   node scripts/create-video.js --topic "Shooting sports benefits" --type content_reel --lang ta --avatar ai/lipsync/avatars/male.png
 *   node scripts/create-video.js --topic "GTRC Academy intro" --type professional --lang en
 *   node scripts/create-video.js --config jobs/my_video.json
 *   node scripts/create-video.js --template motivation --topic "Never give up"
 *
 * Options:
 *   --topic <text>        Video topic/prompt (required unless --config)
 *   --type <template_id>  Template type: content_reel, professional, motivation, ad_campaign, podcast_clip
 *   --lang <code>         Language: ta (Tamil), en (English), hi (Hindi), te (Telugu)
 *   --duration <sec>      Target duration in seconds (overrides template default)
 *   --avatar <path>       Avatar image for lip-sync (frontal face photo)
 *   --voice <path>        Voice sample for cloning (5-15s WAV)
 *   --template <id>       Alias for --type
 *   --config <file>       Full job config JSON (overrides all flags)
 *   --output <path>       Output video path (default: out/video_<timestamp>.mp4)
 *   --no-avatar           Skip avatar generation (B-roll only)
 *   --no-broll            Skip B-roll generation
 *   --no-music            Skip music generation
 *   --dry-run             Generate script only, don't render
 *   --help                Show this help
 */

"use strict";
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const Anthropic = require("@anthropic-ai/sdk");

// ─── Constants ─────────────────────────────────────────────────────────────────
const ROOT = path.join(__dirname, "..");
const TEMPLATES_DIR = path.join(ROOT, "templates");
const OUT_DIR = path.join(ROOT, "out");
const AI_DIR = path.join(ROOT, "ai");
const TTS_VENV = path.join(AI_DIR, "tts", "venv_tts", "Scripts", "python.exe");
const LIPSYNC_VENV = path.join(AI_DIR, "lipsync", "venv_lipsync", "Scripts", "python.exe");
const BROLL_VENV = path.join(AI_DIR, "broll", "venv_broll", "Scripts", "python.exe");
const MUSIC_VENV = path.join(AI_DIR, "music", "venv_music", "Scripts", "python.exe");
const DEFAULT_PYTHON = process.platform === "win32" ? "python" : "python3";

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

// ─── CLI Argument Parsing ──────────────────────────────────────────────────────
const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h") || args.length === 0) {
  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║          ReelNex — MASTER VIDEO CREATION ORCHESTRATOR                ║
╚═══════════════════════════════════════════════════════════════════════╝

  Full "prompt to video" pipeline. Give it a topic, get a complete video.

USAGE:
  node scripts/create-video.js --topic "Topic" --type content_reel --lang ta

REQUIRED:
  --topic <text>        Video topic/prompt (or use --config)

OPTIONS:
  --type <template_id>  Template: content_reel, professional, motivation,
                        ad_campaign, podcast_clip (default: content_reel)
  --lang <code>         Language: ta, en, hi, te (default: ta)
  --duration <sec>      Target duration in seconds
  --avatar <path>       Avatar photo for lip-sync
  --voice <path>        Voice sample for TTS cloning (5-15s WAV)
  --template <id>       Alias for --type
  --config <file>       Full job JSON config (overrides all CLI flags)
  --output <path>       Output path (default: out/video_<timestamp>.mp4)
  --no-avatar           Skip avatar/lip-sync step
  --no-broll            Skip B-roll generation
  --no-music            Skip music generation
  --dry-run             Script generation only
  --help                Show this help

EXAMPLES:
  node scripts/create-video.js --topic "Shooting sports benefits" --type content_reel --lang ta --avatar ai/lipsync/avatars/male.png
  node scripts/create-video.js --topic "GTRC Academy" --type professional --lang en --duration 120
  node scripts/create-video.js --config jobs/shooting_sports.json
  node scripts/create-video.js --topic "Never give up" --template motivation --lang ta

TEMPLATES:
  content_reel    Instagram/YouTube Shorts (9:16, 15-60s, fast cuts)
  professional    Corporate video (16:9, 2-5min, lower thirds)
  motivation      Motivational (9:16, bold text, epic music, slowmo)
  ad_campaign     Advertisement (9:16/16:9, 15-30s, urgency + CTA)
  podcast_clip    Podcast highlight (1:1, waveform, minimal)
`);
  process.exit(0);
}

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
}

function hasFlag(flag) {
  return args.includes(flag);
}

// ─── Load Config ───────────────────────────────────────────────────────────────
let config = {};
const configFile = getArg("--config", null);

if (configFile) {
  const configPath = path.resolve(configFile);
  if (!fs.existsSync(configPath)) {
    console.error(`ERROR: Config file not found: ${configPath}`);
    process.exit(1);
  }
  config = JSON.parse(fs.readFileSync(configPath, "utf8"));
}

// CLI args override config
const jobConfig = {
  topic: getArg("--topic", config.topic || null),
  type: getArg("--type", getArg("--template", config.type || "content_reel")),
  language: getArg("--lang", config.language || "ta"),
  duration: parseInt(getArg("--duration", config.duration || "0"), 10),
  avatar: getArg("--avatar", config.avatar || null),
  voice: getArg("--voice", config.voice || null),
  output: getArg("--output", config.output || path.join(OUT_DIR, `video_${Date.now()}.mp4`)),
  noAvatar: hasFlag("--no-avatar") || config.noAvatar || false,
  noBroll: hasFlag("--no-broll") || config.noBroll || false,
  noMusic: hasFlag("--no-music") || config.noMusic || false,
  dryRun: hasFlag("--dry-run") || config.dryRun || false,
};

if (!jobConfig.topic) {
  console.error("ERROR: --topic is required (or provide --config with topic field)");
  process.exit(1);
}

// ─── Load Template ─────────────────────────────────────────────────────────────
function loadTemplate(templateId) {
  const templatePath = path.join(TEMPLATES_DIR, `${templateId}.json`);
  if (!fs.existsSync(templatePath)) {
    console.error(`ERROR: Template not found: ${templateId}`);
    console.error(`Available templates: ${fs.readdirSync(TEMPLATES_DIR).filter(f => f.endsWith(".json")).map(f => f.replace(".json", "")).join(", ")}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(templatePath, "utf8"));
}

const template = loadTemplate(jobConfig.type);

// Apply template duration if not overridden
if (!jobConfig.duration) {
  jobConfig.duration = template.duration.recommended;
}

// ─── Utility Functions ─────────────────────────────────────────────────────────
function findPython(venvPath) {
  if (venvPath && fs.existsSync(venvPath)) return venvPath;
  if (fs.existsSync(TTS_VENV)) return TTS_VENV;
  const test = spawnSync(DEFAULT_PYTHON, ["--version"], { encoding: "utf8" });
  if (test.status === 0) return DEFAULT_PYTHON;
  console.error("ERROR: Python not found! Install Python 3.10+");
  process.exit(1);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function runPython(pythonPath, scriptPath, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(pythonPath, [scriptPath, ...args], {
      cwd: options.cwd || ROOT,
      env: { ...process.env, ...options.env },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data) => {
      stdout += data.toString();
      if (options.verbose) process.stdout.write(data);
    });

    proc.stderr.on("data", (data) => {
      stderr += data.toString();
      if (options.verbose) process.stderr.write(data);
    });

    proc.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      } else {
        reject(new Error(`Python script failed (exit ${code}): ${stderr || stdout}`));
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn Python: ${err.message}`));
    });
  });
}

async function retryStep(stepName, fn, maxRetries = MAX_RETRIES) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      console.error(`  ⚠ ${stepName} attempt ${attempt}/${maxRetries} failed: ${err.message}`);
      if (attempt === maxRetries) {
        throw new Error(`${stepName} failed after ${maxRetries} attempts: ${err.message}`);
      }
      await sleep(RETRY_DELAY_MS * attempt);
    }
  }
}

function logStep(step, total, message) {
  const pct = Math.round((step / total) * 100);
  console.log(`\n[${"█".repeat(Math.floor(pct / 5))}${"░".repeat(20 - Math.floor(pct / 5))}] Step ${step}/${total} (${pct}%)`);
  console.log(`  → ${message}`);
}

// ─── Pipeline Steps ────────────────────────────────────────────────────────────
const TOTAL_STEPS = 9;

/**
 * Step 1: Generate Script with Claude
 */
async function stepGenerateScript() {
  logStep(1, TOTAL_STEPS, "Generating script with Claude AI...");

  const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });

  const langName = { ta: "Tamil", en: "English", hi: "Hindi", te: "Telugu" }[jobConfig.language] || "Tamil";
  const structureStr = template.structure.join(" → ");

  const prompt = `You are a professional video scriptwriter. Write a ${langName} video script for the following:

Topic: ${jobConfig.topic}
Video Type: ${template.name}
Duration: ${jobConfig.duration} seconds
Structure: ${structureStr}
Style: ${template.style.cuts} cuts, ${template.style.textStyle} text style
Aspect Ratio: ${template.aspect}

Requirements:
- Write the script in ${langName} (use native script for Tamil/Hindi/Telugu)
- Include timing markers [0:00] for each section
- Include text overlay suggestions in [TEXT: ...] markers
- Include B-roll suggestions in [BROLL: ...] markers
- Include SFX cues in [SFX: ...] markers
- Match the ${template.style.pacing || template.style.cuts} pacing
- Total spoken content should fit in ${jobConfig.duration} seconds
- Hook must grab attention in first 2-3 seconds

Output as JSON with this structure:
{
  "title": "Video title",
  "sections": [
    {
      "id": "hook",
      "startTime": 0,
      "endTime": 3,
      "voiceover": "Spoken text here",
      "textOverlay": "Bold text on screen",
      "brollSuggestion": "Description of b-roll clip",
      "sfx": "sound effect cue",
      "transition": "transition type"
    }
  ],
  "metadata": {
    "totalDuration": ${jobConfig.duration},
    "wordCount": 0,
    "language": "${jobConfig.language}",
    "mood": "energetic"
  }
}`;

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  });

  const content = response.content[0].text;

  // Extract JSON from response
  let script;
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      script = JSON.parse(jsonMatch[0]);
    } else {
      throw new Error("No JSON found in Claude response");
    }
  } catch (parseErr) {
    // Save raw response for debugging
    const rawPath = path.join(workDir, "script_raw.txt");
    fs.writeFileSync(rawPath, content);
    throw new Error(`Failed to parse script JSON: ${parseErr.message}. Raw saved to ${rawPath}`);
  }

  const scriptPath = path.join(workDir, "script.json");
  fs.writeFileSync(scriptPath, JSON.stringify(script, null, 2));
  console.log(`  ✓ Script generated: ${script.sections.length} sections, ~${jobConfig.duration}s`);
  console.log(`  ✓ Saved: ${scriptPath}`);

  return script;
}

/**
 * Step 2: Generate Voice with TTS
 */
async function stepGenerateVoice(script) {
  logStep(2, TOTAL_STEPS, "Generating voiceover with TTS...");

  const python = findPython(TTS_VENV);
  const ttsScript = path.join(AI_DIR, "tts", "generate_voice.py");

  // Combine all voiceover text
  const fullText = script.sections.map((s) => s.voiceover).join(" ");
  const textFile = path.join(workDir, "voiceover_text.txt");
  fs.writeFileSync(textFile, fullText);

  const voicePath = path.join(workDir, "voiceover.wav");

  const ttsArgs = [
    "--text-file", textFile,
    "--output", voicePath,
    "--lang", jobConfig.language,
  ];

  if (jobConfig.voice) {
    ttsArgs.push("--voice-sample", path.resolve(jobConfig.voice));
  }

  await retryStep("TTS Generation", async () => {
    await runPython(python, ttsScript, ttsArgs);
  });

  if (!fs.existsSync(voicePath)) {
    throw new Error("TTS output file not created");
  }

  console.log(`  ✓ Voiceover generated: ${voicePath}`);
  return voicePath;
}

/**
 * Step 3: Generate Lip-Sync Avatar Video
 */
async function stepGenerateAvatar(script, voicePath) {
  if (jobConfig.noAvatar) {
    logStep(3, TOTAL_STEPS, "Skipping avatar (--no-avatar flag)");
    return null;
  }

  logStep(3, TOTAL_STEPS, "Generating lip-sync avatar video...");

  if (!jobConfig.avatar) {
    console.log("  ⚠ No avatar specified, skipping lip-sync");
    return null;
  }

  const python = findPython(LIPSYNC_VENV);
  const lipsyncScript = path.join(AI_DIR, "lipsync", "generate_lipsync.py");
  const avatarPath = path.resolve(jobConfig.avatar);
  const outputPath = path.join(workDir, "avatar_video.mp4");

  if (!fs.existsSync(avatarPath)) {
    console.error(`  ⚠ Avatar file not found: ${avatarPath}, skipping`);
    return null;
  }

  const lipsyncArgs = [
    "--avatar", avatarPath,
    "--audio", voicePath,
    "--output", outputPath,
    "--aspect", template.aspect,
  ];

  await retryStep("Lip-Sync Generation", async () => {
    await runPython(python, lipsyncScript, lipsyncArgs);
  });

  if (!fs.existsSync(outputPath)) {
    throw new Error("Lip-sync output file not created");
  }

  console.log(`  ✓ Avatar video generated: ${outputPath}`);
  return outputPath;
}

/**
 * Step 4: Generate B-Roll Clips
 */
async function stepGenerateBroll(script) {
  if (jobConfig.noBroll) {
    logStep(4, TOTAL_STEPS, "Skipping B-roll (--no-broll flag)");
    return [];
  }

  logStep(4, TOTAL_STEPS, "Generating B-roll clips with Wan2.1...");

  const python = findPython(BROLL_VENV);
  const brollScript = path.join(AI_DIR, "broll", "generate_broll.py");
  const brollDir = path.join(workDir, "broll");
  ensureDir(brollDir);

  const brollClips = [];

  for (let i = 0; i < script.sections.length; i++) {
    const section = script.sections[i];
    if (!section.brollSuggestion) continue;

    const clipPath = path.join(brollDir, `broll_${i.toString().padStart(2, "0")}.mp4`);
    const clipDuration = (section.endTime || 0) - (section.startTime || 0);

    const brollArgs = [
      "--prompt", section.brollSuggestion,
      "--output", clipPath,
      "--duration", String(Math.max(clipDuration, 3)),
      "--aspect", template.aspect,
    ];

    try {
      await retryStep(`B-roll clip ${i + 1}`, async () => {
        await runPython(python, brollScript, brollArgs);
      });

      if (fs.existsSync(clipPath)) {
        brollClips.push({ path: clipPath, section: i, duration: clipDuration });
        console.log(`    ✓ B-roll ${i + 1}/${script.sections.length}: ${section.brollSuggestion.substring(0, 40)}...`);
      }
    } catch (err) {
      console.error(`    ⚠ B-roll ${i + 1} failed, continuing: ${err.message}`);
    }
  }

  console.log(`  ✓ Generated ${brollClips.length} B-roll clips`);
  return brollClips;
}

/**
 * Step 5: Generate Background Music
 */
async function stepGenerateMusic(script) {
  if (jobConfig.noMusic) {
    logStep(5, TOTAL_STEPS, "Skipping music (--no-music flag)");
    return null;
  }

  logStep(5, TOTAL_STEPS, "Generating background music with MusicGen...");

  const python = findPython(MUSIC_VENV);
  const musicScript = path.join(AI_DIR, "music", "generate_music.py");
  const musicPath = path.join(workDir, "background_music.wav");

  const musicGenre = template.audio ? template.audio.musicGenre : "ambient";
  const musicEnergy = template.audio ? template.audio.musicEnergy : "medium";

  const musicArgs = [
    "--prompt", `${musicGenre} ${musicEnergy} energy background music for ${template.name}`,
    "--duration", String(jobConfig.duration),
    "--output", musicPath,
  ];

  await retryStep("Music Generation", async () => {
    await runPython(python, musicScript, musicArgs);
  });

  if (!fs.existsSync(musicPath)) {
    throw new Error("Music output file not created");
  }

  console.log(`  ✓ Background music generated: ${musicPath}`);
  return musicPath;
}

/**
 * Step 6: Generate Sound Effects
 */
async function stepGenerateSFX(script) {
  logStep(6, TOTAL_STEPS, "Generating sound effects with Stable Audio...");

  const python = findPython(MUSIC_VENV);
  const sfxScript = path.join(AI_DIR, "music", "generate_sfx.py");
  const sfxDir = path.join(workDir, "sfx");
  ensureDir(sfxDir);

  const sfxFiles = [];

  for (let i = 0; i < script.sections.length; i++) {
    const section = script.sections[i];
    if (!section.sfx) continue;

    const sfxPath = path.join(sfxDir, `sfx_${i.toString().padStart(2, "0")}.wav`);

    const sfxArgs = [
      "--prompt", section.sfx,
      "--duration", "3",
      "--output", sfxPath,
    ];

    try {
      await retryStep(`SFX ${i + 1}`, async () => {
        await runPython(python, sfxScript, sfxArgs);
      });

      if (fs.existsSync(sfxPath)) {
        sfxFiles.push({ path: sfxPath, section: i, startTime: section.startTime || 0 });
        console.log(`    ✓ SFX ${i + 1}: ${section.sfx}`);
      }
    } catch (err) {
      console.error(`    ⚠ SFX ${i + 1} failed, continuing: ${err.message}`);
    }
  }

  console.log(`  ✓ Generated ${sfxFiles.length} sound effects`);
  return sfxFiles;
}

/**
 * Step 7: Mix All Audio Layers
 */
async function stepMixAudio(voicePath, musicPath, sfxFiles) {
  logStep(7, TOTAL_STEPS, "Mixing audio layers...");

  const python = findPython(TTS_VENV);
  const mixerScript = path.join(AI_DIR, "audio", "mix_audio.py");
  const mixedPath = path.join(workDir, "mixed_audio.wav");

  const mixConfig = {
    voiceover: { path: voicePath, volume: 1.0 },
    music: musicPath ? { path: musicPath, volume: template.style.musicVolume || 0.2 } : null,
    sfx: sfxFiles.map((s) => ({ path: s.path, startTime: s.startTime, volume: 0.6 })),
    output: mixedPath,
    duration: jobConfig.duration,
  };

  const mixConfigPath = path.join(workDir, "mix_config.json");
  fs.writeFileSync(mixConfigPath, JSON.stringify(mixConfig, null, 2));

  const mixArgs = ["--config", mixConfigPath];

  await retryStep("Audio Mixing", async () => {
    await runPython(python, mixerScript, mixArgs);
  });

  if (!fs.existsSync(mixedPath)) {
    throw new Error("Mixed audio output file not created");
  }

  console.log(`  ✓ Audio mixed: ${mixedPath}`);
  return mixedPath;
}

/**
 * Step 8: Composite Final Video with FFmpeg
 */
async function stepCompositeVideo(script, avatarPath, brollClips, mixedAudioPath) {
  logStep(8, TOTAL_STEPS, "Compositing final video with FFmpeg...");

  const ffmpeg = require("ffmpeg-static");
  const compositePath = path.join(workDir, "composite.mp4");

  // Determine resolution from template
  const resolution = template.aspect === "9:16" ? "1080:1920"
    : template.aspect === "16:9" ? "1920:1080"
    : "1080:1080";
  const [width, height] = resolution.split(":").map(Number);

  // Build FFmpeg filter complex
  let inputs = [];
  let filterParts = [];
  let inputIdx = 0;

  // Avatar video as base (or black background)
  if (avatarPath && fs.existsSync(avatarPath)) {
    inputs.push("-i", avatarPath);
    filterParts.push(`[${inputIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2[base]`);
    inputIdx++;
  } else {
    // Create a black background
    inputs.push("-f", "lavfi", "-i", `color=c=black:s=${width}x${height}:d=${jobConfig.duration}:r=30`);
    filterParts.push(`[${inputIdx}:v]copy[base]`);
    inputIdx++;
  }

  // Add B-roll overlays
  for (let i = 0; i < Math.min(brollClips.length, 5); i++) {
    const clip = brollClips[i];
    if (fs.existsSync(clip.path)) {
      inputs.push("-i", clip.path);
      filterParts.push(`[${inputIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setpts=PTS-STARTPTS[broll${i}]`);
      inputIdx++;
    }
  }

  // Add mixed audio
  inputs.push("-i", mixedAudioPath);
  const audioIdx = inputIdx;
  inputIdx++;

  // Build text overlay drawtext filters for each section
  const textFilters = [];
  for (const section of script.sections) {
    if (section.textOverlay) {
      const startT = section.startTime || 0;
      const endT = section.endTime || startT + 3;
      const fontSize = template.style.fontSize ? template.style.fontSize.title || 48 : 48;
      const escapedText = section.textOverlay.replace(/'/g, "'\\''").replace(/:/g, "\\:");

      textFilters.push(
        `drawtext=text='${escapedText}':fontsize=${fontSize}:fontcolor=white:borderw=3:bordercolor=black:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t,${startT},${endT})'`
      );
    }
  }

  // Assemble final filter
  let finalFilter = filterParts.join(";");
  if (textFilters.length > 0) {
    finalFilter += `;[base]${textFilters.join(",")}[textout]`;
  } else {
    finalFilter += `;[base]copy[textout]`;
  }

  const ffmpegArgs = [
    ...inputs,
    "-filter_complex", finalFilter,
    "-map", "[textout]",
    "-map", `${audioIdx}:a`,
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "18",
    "-c:a", "aac",
    "-b:a", "192k",
    "-t", String(jobConfig.duration),
    "-y",
    compositePath,
  ];

  const result = spawnSync(ffmpeg, ffmpegArgs, {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 600000, // 10 min timeout
  });

  if (result.status !== 0) {
    throw new Error(`FFmpeg compositing failed: ${result.stderr}`);
  }

  if (!fs.existsSync(compositePath)) {
    throw new Error("Composite video not created");
  }

  console.log(`  ✓ Video composited: ${compositePath}`);
  return compositePath;
}

/**
 * Step 9: Export All Formats
 */
async function stepExport(compositePath) {
  logStep(9, TOTAL_STEPS, "Exporting final video in all formats...");

  const python = findPython(TTS_VENV);
  const exportScript = path.join(AI_DIR, "export", "export_video.py");
  const outputPath = jobConfig.output;

  ensureDir(path.dirname(outputPath));

  // Define export variants based on template
  const variants = template.export && template.export.variants
    ? template.export.variants
    : [{ name: "main", aspect: template.aspect, resolution: template.export ? template.export.resolution : "1080x1920" }];

  const exportConfig = {
    input: compositePath,
    output: outputPath,
    variants: variants,
    fps: template.export ? template.export.fps || 30 : 30,
    bitrate: template.export ? template.export.bitrate || "10M" : "10M",
    format: "mp4",
  };

  const exportConfigPath = path.join(workDir, "export_config.json");
  fs.writeFileSync(exportConfigPath, JSON.stringify(exportConfig, null, 2));

  const exportArgs = ["--config", exportConfigPath];

  await retryStep("Video Export", async () => {
    await runPython(python, exportScript, exportArgs);
  });

  // Fallback: just copy composite to output if Python export isn't available
  if (!fs.existsSync(outputPath)) {
    fs.copyFileSync(compositePath, outputPath);
  }

  console.log(`  ✓ Final video exported: ${outputPath}`);

  // Generate thumbnail
  const thumbnailPath = outputPath.replace(/\.mp4$/, "_thumb.jpg");
  const ffmpeg = require("ffmpeg-static");
  spawnSync(ffmpeg, [
    "-i", outputPath,
    "-ss", "1",
    "-vframes", "1",
    "-q:v", "2",
    "-y", thumbnailPath,
  ]);

  if (fs.existsSync(thumbnailPath)) {
    console.log(`  ✓ Thumbnail: ${thumbnailPath}`);
  }

  return outputPath;
}

// ─── Main Orchestrator ─────────────────────────────────────────────────────────
let workDir;

async function main() {
  const startTime = Date.now();

  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║               ReelNex — Video Creation Pipeline                      ║
╚═══════════════════════════════════════════════════════════════════════╝
`);
  console.log(`  Topic:     ${jobConfig.topic}`);
  console.log(`  Template:  ${template.name} (${template.id})`);
  console.log(`  Language:  ${jobConfig.language}`);
  console.log(`  Duration:  ${jobConfig.duration}s`);
  console.log(`  Aspect:    ${template.aspect}`);
  console.log(`  Avatar:    ${jobConfig.avatar || "(none)"}`);
  console.log(`  Output:    ${jobConfig.output}`);
  console.log(`  Dry Run:   ${jobConfig.dryRun}`);
  console.log("");

  // Estimate total time
  const estimatedMinutes = Math.ceil(jobConfig.duration * 0.5 + 2);
  console.log(`  ⏱  Estimated total time: ${estimatedMinutes}-${estimatedMinutes + 3} minutes`);
  console.log(`  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

  // Create working directory
  workDir = path.join(OUT_DIR, `job_${Date.now()}`);
  ensureDir(workDir);

  // Save job config
  fs.writeFileSync(path.join(workDir, "job_config.json"), JSON.stringify({ ...jobConfig, template }, null, 2));

  try {
    // Step 1: Script
    const script = await retryStep("Script Generation", stepGenerateScript);

    if (jobConfig.dryRun) {
      console.log("\n  🏁 Dry run complete. Script saved to:", path.join(workDir, "script.json"));
      return;
    }

    // Step 2: Voice
    const voicePath = await retryStep("Voice Generation", () => stepGenerateVoice(script));

    // Step 3: Avatar
    const avatarVideoPath = await stepGenerateAvatar(script, voicePath);

    // Step 4: B-Roll
    const brollClips = await stepGenerateBroll(script);

    // Step 5: Music
    const musicPath = await stepGenerateMusic(script);

    // Step 6: SFX
    const sfxFiles = await stepGenerateSFX(script);

    // Step 7: Audio Mix
    const mixedAudioPath = await retryStep("Audio Mixing", () =>
      stepMixAudio(voicePath, musicPath, sfxFiles)
    );

    // Step 8: Composite
    const compositePath = await retryStep("Video Compositing", () =>
      stepCompositeVideo(script, avatarVideoPath, brollClips, mixedAudioPath)
    );

    // Step 9: Export
    const finalPath = await stepExport(compositePath);

    // Done!
    const elapsed = (Date.now() - startTime) / 1000;
    console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ✅ VIDEO CREATION COMPLETE!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Output:    ${finalPath}
  Duration:  ${jobConfig.duration}s
  Time:      ${formatTime(elapsed)}
  Work Dir:  ${workDir}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

    // Save completion report
    const report = {
      status: "success",
      output: finalPath,
      duration: jobConfig.duration,
      elapsedSeconds: elapsed,
      template: template.id,
      topic: jobConfig.topic,
      language: jobConfig.language,
      workDir,
      timestamp: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(workDir, "report.json"), JSON.stringify(report, null, 2));

  } catch (err) {
    const elapsed = (Date.now() - startTime) / 1000;
    console.error(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ❌ PIPELINE FAILED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Error:     ${err.message}
  Time:      ${formatTime(elapsed)}
  Work Dir:  ${workDir}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

    // Save error report
    const errorReport = {
      status: "failed",
      error: err.message,
      stack: err.stack,
      elapsedSeconds: elapsed,
      config: jobConfig,
      timestamp: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(workDir, "error_report.json"), JSON.stringify(errorReport, null, 2));
    process.exit(1);
  }
}

// ─── Run ───────────────────────────────────────────────────────────────────────
main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

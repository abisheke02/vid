/**
 * translate-video.js — ReelNex Video Translation Pipeline
 * ========================================================
 * Translates an existing video to a new language while preserving visuals.
 *
 * Pipeline:
 *   1. Transcribe original audio (Whisper via Python)
 *   2. Translate text to target language (Claude/OpenAI)
 *   3. Generate TTS in target language
 *   4. Re-lipsync avatar to new audio (optional)
 *   5. Replace audio / assemble final translated video
 *
 * Usage:
 *   node scripts/translate-video.js --input video.mp4 --from en --to ta --output translated.mp4
 *   node scripts/translate-video.js --input out/video.mp4 --from en --to ta --avatar ai/lipsync/avatars/male.png
 *   node scripts/translate-video.js --input out/video.mp4 --from ta --to hi --voice ai/tts/voices/hindi_male.wav
 *
 * Options:
 *   --input <path>       Input video file (required)
 *   --from <lang>        Source language code (required)
 *   --to <lang>          Target language code (required)
 *   --output <path>      Output path (default: out/translated_<lang>_<timestamp>.mp4)
 *   --avatar <path>      Avatar for re-lipsyncing (optional)
 *   --voice <path>       Voice sample for TTS cloning
 *   --provider <name>    LLM provider: claude | openai (default: claude)
 *   --model <name>       Override model name
 *   --keep-music         Preserve original background music (extract & remix)
 *   --subtitle-only      Only add translated subtitles, keep original audio
 *   --segment-tts        Generate TTS per-segment for timing accuracy
 *   --help               Show this help
 */

"use strict";
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

// ─── Constants ─────────────────────────────────────────────────────────────────
const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out");
const AI_DIR = path.join(ROOT, "ai");
const TTS_VENV = path.join(AI_DIR, "tts", "venv_tts", "Scripts", "python.exe");
const LIPSYNC_VENV = path.join(AI_DIR, "lipsync", "venv_lipsync", "Scripts", "python.exe");
const DEFAULT_PYTHON = process.platform === "win32" ? "python" : "python3";

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

const LANG_NAMES = {
  ta: "Tamil", en: "English", hi: "Hindi", te: "Telugu",
  ml: "Malayalam", kn: "Kannada", bn: "Bengali", mr: "Marathi",
  fr: "French", es: "Spanish", de: "German", ja: "Japanese",
  ko: "Korean", zh: "Chinese", ar: "Arabic", pt: "Portuguese",
  ru: "Russian", it: "Italian", nl: "Dutch", tr: "Turkish",
};

// ─── CLI Parsing ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h") || args.length === 0) {
  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║            ReelNex — Video Translation Pipeline                      ║
╚═══════════════════════════════════════════════════════════════════════╝

  Translate any video to another language with optional lip-sync.

USAGE:
  node scripts/translate-video.js --input video.mp4 --from en --to ta --output translated.mp4

REQUIRED:
  --input <path>       Source video file
  --from <lang>        Source language (ta, en, hi, te, ml, etc.)
  --to <lang>          Target language

OPTIONS:
  --output <path>      Output path (default: auto-generated)
  --avatar <path>      Avatar photo for re-lipsyncing
  --voice <path>       Voice sample for TTS cloning (5-15s WAV)
  --provider <name>    LLM: claude | openai (default: claude)
  --model <name>       Override model (e.g. gpt-4o, claude-sonnet-4-20250514)
  --keep-music         Preserve original background music
  --subtitle-only      Just add subtitles, no voice replacement
  --segment-tts        Per-segment TTS for better timing alignment
  --help               Show this help

SUPPORTED LANGUAGES:
  ${Object.entries(LANG_NAMES).map(([k, v]) => `${k} = ${v}`).join(", ")}

PIPELINE:
  1. Extract audio → transcribe with Whisper (timestamped segments)
  2. Translate segments via Claude/OpenAI (preserving timing info)
  3. Generate TTS voiceover in target language
  4. Re-lipsync avatar video (if --avatar provided)
  5. Assemble: replace audio track / burn subtitles / mix music

EXAMPLES:
  node scripts/translate-video.js --input video.mp4 --from en --to ta --output translated.mp4
  node scripts/translate-video.js --input out/video.mp4 --from ta --to hi --keep-music
  node scripts/translate-video.js --input out/video.mp4 --from en --to ta --avatar ai/lipsync/avatars/male.png
  node scripts/translate-video.js --input out/video.mp4 --from ta --to en --subtitle-only
  node scripts/translate-video.js --input out/video.mp4 --from en --to fr --provider openai --model gpt-4o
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

// ─── Config ────────────────────────────────────────────────────────────────────
const inputVideo = getArg("--input", null);
const fromLang = getArg("--from", null);
const toLang = getArg("--to", null);
const avatarPath = getArg("--avatar", null);
const voiceSample = getArg("--voice", null);
const provider = getArg("--provider", "claude");
const modelOverride = getArg("--model", null);
const keepMusic = hasFlag("--keep-music");
const subtitleOnly = hasFlag("--subtitle-only");
const segmentTts = hasFlag("--segment-tts");

// Validation
if (!inputVideo) { console.error("ERROR: --input is required"); process.exit(1); }
if (!fromLang) { console.error("ERROR: --from is required"); process.exit(1); }
if (!toLang) { console.error("ERROR: --to is required"); process.exit(1); }

const inputPath = path.resolve(inputVideo);
if (!fs.existsSync(inputPath)) {
  console.error(`ERROR: Input video not found: ${inputPath}`);
  process.exit(1);
}

const outputPath = getArg("--output", path.join(OUT_DIR, `translated_${toLang}_${Date.now()}.mp4`));

// ─── Utilities ─────────────────────────────────────────────────────────────────
function findPython(venvPath) {
  if (venvPath && fs.existsSync(venvPath)) return venvPath;
  if (fs.existsSync(TTS_VENV)) return TTS_VENV;
  const test = spawnSync(DEFAULT_PYTHON, ["--version"], { encoding: "utf8" });
  if (test.status === 0) return DEFAULT_PYTHON;
  console.error("ERROR: Python not found!");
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
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function runProcess(cmd, cmdArgs, opts = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, cmdArgs, {
      cwd: opts.cwd || ROOT,
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (d) => { stdout += d.toString(); });
    proc.stderr.on("data", (d) => { stderr += d.toString(); });

    proc.on("close", (code) => {
      if (code === 0) resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      else reject(new Error(`Exit ${code}: ${stderr || stdout}`));
    });

    proc.on("error", (err) => reject(err));
  });
}

async function retry(name, fn) {
  for (let i = 1; i <= MAX_RETRIES; i++) {
    try { return await fn(); }
    catch (err) {
      console.error(`  ⚠ ${name} attempt ${i}/${MAX_RETRIES}: ${err.message}`);
      if (i === MAX_RETRIES) throw err;
      await sleep(RETRY_DELAY_MS * i);
    }
  }
}

function formatSrtTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.round((seconds % 1) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

// ─── Progress Tracker ──────────────────────────────────────────────────────────
const TOTAL_STEPS = 5;
const progress = {
  currentStep: 0,
  steps: [
    { name: "Transcribe", status: "pending", elapsed: 0 },
    { name: "Translate", status: "pending", elapsed: 0 },
    { name: "TTS", status: "pending", elapsed: 0 },
    { name: "Lip-sync", status: "pending", elapsed: 0 },
    { name: "Assemble", status: "pending", elapsed: 0 },
  ],
};

function logStep(step, msg) {
  progress.currentStep = step;
  progress.steps[step - 1].status = "running";
  const pct = Math.round((step / TOTAL_STEPS) * 100);
  const bar = "█".repeat(Math.floor(pct / 5)) + "░".repeat(20 - Math.floor(pct / 5));
  console.log(`\n[${bar}] Step ${step}/${TOTAL_STEPS} (${pct}%)`);
  console.log(`  → ${msg}`);
}

function markStepDone(step, elapsed) {
  progress.steps[step - 1].status = "done";
  progress.steps[step - 1].elapsed = elapsed;
}

function markStepSkipped(step) {
  progress.steps[step - 1].status = "skipped";
}

// ─── LLM Translation (Claude / OpenAI) ────────────────────────────────────────
async function translateWithLLM(segments) {
  const fromName = LANG_NAMES[fromLang] || fromLang;
  const toName = LANG_NAMES[toLang] || toLang;

  const prompt = `Translate the following ${fromName} text segments to ${toName}.

Requirements:
- Maintain the same meaning, tone, and register
- Keep proper nouns and brand names unchanged
- Match the approximate length of each segment (critical for lip-sync timing)
- Preserve sentence structure where natural in the target language
- Output ONLY valid JSON — no explanation

Input segments (${segments.length} total):
${segments.map((s, i) => `[${i}] "${s.text}"`).join("\n")}

Output format:
{
  "segments": [
    { "index": 0, "original": "...", "translated": "...", "startTime": ${segments[0]?.start || 0}, "endTime": ${segments[0]?.end || 3} }
  ]
}`;

  if (provider === "openai") {
    return await translateOpenAI(prompt, segments);
  }
  return await translateClaude(prompt, segments);
}

async function translateClaude(prompt, segments) {
  const Anthropic = require("@anthropic-ai/sdk");
  const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
  const model = modelOverride || "claude-sonnet-4-20250514";

  const response = await anthropic.messages.create({
    model,
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  });

  return parseLLMResponse(response.content[0].text, segments);
}

async function translateOpenAI(prompt, segments) {
  const OpenAI = require("openai");
  const openai = new OpenAI.default({ apiKey: process.env.OPENAI_API_KEY });
  const model = modelOverride || "gpt-4o";

  const response = await openai.chat.completions.create({
    model,
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
    response_format: { type: "json_object" },
  });

  return parseLLMResponse(response.choices[0].message.content, segments);
}

function parseLLMResponse(content, segments) {
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
  } catch (err) {
    // fallthrough
  }

  // Fallback: treat lines as translations
  const lines = content.split("\n").filter((l) => l.trim());
  return {
    segments: segments.map((s, i) => ({
      index: i,
      original: s.text,
      translated: lines[i] || content,
      startTime: s.start || 0,
      endTime: s.end || 3,
    })),
  };
}

// ─── Pipeline Steps ────────────────────────────────────────────────────────────
let workDir;

/**
 * Step 1: Transcribe original audio using Whisper
 */
async function stepTranscribe() {
  const stepStart = Date.now();
  logStep(1, `Transcribing audio (${LANG_NAMES[fromLang] || fromLang})...`);

  const python = findPython(TTS_VENV);
  const transcribeScript = path.join(AI_DIR, "transcribe", "transcribe.py");
  const ffmpegBin = require("ffmpeg-static");

  // Extract audio from video
  const audioPath = path.join(workDir, "original_audio.wav");
  console.log("  → Extracting audio track...");

  const extractResult = spawnSync(ffmpegBin, [
    "-i", inputPath,
    "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1",
    "-y", audioPath,
  ], { encoding: "utf8", timeout: 120000 });

  if (extractResult.status !== 0) {
    throw new Error(`Audio extraction failed: ${extractResult.stderr}`);
  }

  if (!fs.existsSync(audioPath)) {
    throw new Error("Audio extraction produced no output");
  }

  const audioSize = fs.statSync(audioPath).size;
  console.log(`  ✓ Audio extracted: ${(audioSize / 1024 / 1024).toFixed(1)} MB`);

  // Transcribe with Whisper
  const transcriptPath = path.join(workDir, "transcript.json");
  console.log("  → Running Whisper transcription...");

  await retry("Whisper", async () => {
    await runProcess(python, [transcribeScript,
      "--audio", audioPath,
      "--lang", fromLang,
      "--output", transcriptPath,
      "--format", "json",
      "--timestamps",
    ]);
  });

  if (!fs.existsSync(transcriptPath)) {
    throw new Error("Transcription output not found");
  }

  const transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8"));
  const segCount = transcript.segments ? transcript.segments.length : 0;
  console.log(`  ✓ Transcribed: ${segCount} segments`);

  // Extract background music if requested
  if (keepMusic) {
    console.log("  → Separating background music (vocal isolation)...");
    const musicPath = path.join(workDir, "original_music.wav");
    const separateScript = path.join(AI_DIR, "audio", "separate_vocals.py");

    try {
      await runProcess(python, [separateScript,
        "--input", audioPath,
        "--output-music", musicPath,
      ]);
      if (fs.existsSync(musicPath)) {
        console.log("  ✓ Background music extracted");
      }
    } catch (err) {
      console.log("  ⚠ Music separation failed, continuing without music preservation");
    }
  }

  markStepDone(1, (Date.now() - stepStart) / 1000);
  return transcript;
}

/**
 * Step 2: Translate text via Claude/OpenAI
 */
async function stepTranslate(transcript) {
  const stepStart = Date.now();
  logStep(2, `Translating ${LANG_NAMES[fromLang] || fromLang} → ${LANG_NAMES[toLang] || toLang} (${provider})...`);

  const segments = transcript.segments || [{ text: transcript.text || "", start: 0, end: 3 }];

  // For long transcripts, batch into chunks of 20 segments
  const BATCH_SIZE = 20;
  let allTranslated = [];

  if (segments.length <= BATCH_SIZE) {
    const result = await retry("Translation", () => translateWithLLM(segments));
    allTranslated = result.segments;
  } else {
    console.log(`  → Large transcript (${segments.length} segments), batching...`);
    for (let i = 0; i < segments.length; i += BATCH_SIZE) {
      const batch = segments.slice(i, i + BATCH_SIZE);
      const batchNum = Math.floor(i / BATCH_SIZE) + 1;
      const totalBatches = Math.ceil(segments.length / BATCH_SIZE);
      console.log(`  → Batch ${batchNum}/${totalBatches} (${batch.length} segments)...`);

      const result = await retry(`Translation batch ${batchNum}`, () => translateWithLLM(batch));
      allTranslated.push(...result.segments.map((s, idx) => ({
        ...s,
        index: i + idx,
        startTime: s.startTime || batch[idx]?.start || 0,
        endTime: s.endTime || batch[idx]?.end || 3,
      })));

      // Rate limit between batches
      if (i + BATCH_SIZE < segments.length) await sleep(1000);
    }
  }

  const translation = { segments: allTranslated };
  const translationPath = path.join(workDir, "translation.json");
  fs.writeFileSync(translationPath, JSON.stringify(translation, null, 2));

  console.log(`  ✓ Translated ${translation.segments.length} segments`);
  console.log(`  ✓ Saved: ${translationPath}`);

  markStepDone(2, (Date.now() - stepStart) / 1000);
  return translation;
}

/**
 * Step 3: Generate TTS in target language
 */
async function stepTTS(translation) {
  const stepStart = Date.now();
  logStep(3, `Generating ${LANG_NAMES[toLang] || toLang} voiceover...`);

  if (subtitleOnly) {
    console.log("  → Subtitle-only mode, skipping TTS");
    markStepSkipped(3);
    return null;
  }

  const python = findPython(TTS_VENV);
  const ttsScript = path.join(AI_DIR, "tts", "generate_voice.py");

  if (segmentTts && translation.segments.length > 1) {
    // Per-segment TTS for timing accuracy
    console.log(`  → Per-segment TTS mode (${translation.segments.length} segments)...`);
    const segmentPaths = [];

    for (let i = 0; i < translation.segments.length; i++) {
      const seg = translation.segments[i];
      const segPath = path.join(workDir, `tts_segment_${String(i).padStart(3, "0")}.wav`);
      const segTextFile = path.join(workDir, `seg_text_${i}.txt`);
      fs.writeFileSync(segTextFile, seg.translated);

      const ttsArgs = [
        "--text-file", segTextFile,
        "--output", segPath,
        "--lang", toLang,
      ];
      if (voiceSample) ttsArgs.push("--voice-sample", path.resolve(voiceSample));

      await retry(`TTS segment ${i + 1}`, async () => {
        await runProcess(python, [ttsScript, ...ttsArgs]);
      });

      if (fs.existsSync(segPath)) {
        segmentPaths.push(segPath);
      } else {
        console.log(`  ⚠ Segment ${i + 1} TTS failed, using silence`);
        // Generate silence for the segment duration
        const duration = (seg.endTime || 3) - (seg.startTime || 0);
        const ffmpegBin = require("ffmpeg-static");
        spawnSync(ffmpegBin, [
          "-f", "lavfi", "-i", `anullsrc=r=16000:cl=mono`,
          "-t", String(duration), "-y", segPath,
        ], { encoding: "utf8" });
        segmentPaths.push(segPath);
      }
    }

    // Concatenate segments
    const concatList = path.join(workDir, "concat_list.txt");
    fs.writeFileSync(concatList, segmentPaths.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));

    const voicePath = path.join(workDir, "translated_voice.wav");
    const ffmpegBin = require("ffmpeg-static");
    spawnSync(ffmpegBin, [
      "-f", "concat", "-safe", "0", "-i", concatList,
      "-c", "copy", "-y", voicePath,
    ], { encoding: "utf8" });

    if (!fs.existsSync(voicePath)) {
      throw new Error("Segment concatenation failed");
    }

    console.log(`  ✓ Per-segment voiceover: ${segmentPaths.length} segments concatenated`);
    markStepDone(3, (Date.now() - stepStart) / 1000);
    return voicePath;
  }

  // Single-pass TTS
  const fullText = translation.segments.map((s) => s.translated).join(". ");
  const textFile = path.join(workDir, "translated_text.txt");
  fs.writeFileSync(textFile, fullText);

  const voicePath = path.join(workDir, "translated_voice.wav");
  const ttsArgs = [
    "--text-file", textFile,
    "--output", voicePath,
    "--lang", toLang,
  ];
  if (voiceSample) ttsArgs.push("--voice-sample", path.resolve(voiceSample));

  await retry("TTS", async () => {
    await runProcess(python, [ttsScript, ...ttsArgs]);
  });

  if (!fs.existsSync(voicePath)) {
    throw new Error("TTS output not created");
  }

  const voiceSize = fs.statSync(voicePath).size;
  console.log(`  ✓ Voiceover generated: ${(voiceSize / 1024 / 1024).toFixed(1)} MB`);
  markStepDone(3, (Date.now() - stepStart) / 1000);
  return voicePath;
}

/**
 * Step 4: Re-lipsync avatar (optional)
 */
async function stepRelipsync(voicePath) {
  const stepStart = Date.now();
  logStep(4, "Re-lipsyncing avatar video...");

  if (subtitleOnly) {
    console.log("  → Subtitle-only mode, skipping lip-sync");
    markStepSkipped(4);
    return null;
  }

  if (!voicePath) {
    console.log("  → No voice generated, skipping lip-sync");
    markStepSkipped(4);
    return null;
  }

  if (!avatarPath) {
    console.log("  → No avatar specified, skipping lip-sync (audio-only replace)");
    markStepSkipped(4);
    return null;
  }

  const resolvedAvatar = path.resolve(avatarPath);
  if (!fs.existsSync(resolvedAvatar)) {
    console.log(`  ⚠ Avatar not found: ${resolvedAvatar}, skipping lip-sync`);
    markStepSkipped(4);
    return null;
  }

  const python = findPython(LIPSYNC_VENV);
  const lipsyncScript = path.join(AI_DIR, "lipsync", "generate_lipsync.py");
  const lipsyncPath = path.join(workDir, "lipsync_video.mp4");

  await retry("Lip-sync", async () => {
    await runProcess(python, [lipsyncScript,
      "--avatar", resolvedAvatar,
      "--audio", voicePath,
      "--output", lipsyncPath,
    ]);
  });

  if (!fs.existsSync(lipsyncPath)) {
    console.log("  ⚠ Lip-sync output not created, falling back to audio swap");
    markStepSkipped(4);
    return null;
  }

  console.log(`  ✓ Lip-sync video generated`);
  markStepDone(4, (Date.now() - stepStart) / 1000);
  return lipsyncPath;
}

/**
 * Step 5: Assembly — combine video + new audio / subtitles
 */
async function stepAssemble(voicePath, lipsyncPath) {
  const stepStart = Date.now();
  logStep(5, "Assembling translated video...");

  const ffmpegBin = require("ffmpeg-static");
  ensureDir(path.dirname(outputPath));

  let ffmpegArgs;

  if (lipsyncPath && fs.existsSync(lipsyncPath)) {
    // Use lip-synced avatar video with translated audio
    if (keepMusic) {
      const musicPath = path.join(workDir, "original_music.wav");
      if (fs.existsSync(musicPath)) {
        ffmpegArgs = [
          "-i", lipsyncPath,
          "-i", voicePath,
          "-i", musicPath,
          "-filter_complex", "[1:a][2:a]amix=inputs=2:duration=shortest:weights=1 0.2[aout]",
          "-map", "0:v",
          "-map", "[aout]",
          "-c:v", "libx264", "-preset", "medium", "-crf", "18",
          "-c:a", "aac", "-b:a", "192k",
          "-shortest", "-y", outputPath,
        ];
      } else {
        ffmpegArgs = [
          "-i", lipsyncPath, "-i", voicePath,
          "-map", "0:v", "-map", "1:a",
          "-c:v", "libx264", "-preset", "medium", "-crf", "18",
          "-c:a", "aac", "-b:a", "192k",
          "-shortest", "-y", outputPath,
        ];
      }
    } else {
      ffmpegArgs = [
        "-i", lipsyncPath, "-i", voicePath,
        "-map", "0:v", "-map", "1:a",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-c:a", "aac", "-b:a", "192k",
        "-shortest", "-y", outputPath,
      ];
    }
  } else if (subtitleOnly) {
    // Keep original video, burn translated subtitles
    const translation = JSON.parse(fs.readFileSync(path.join(workDir, "translation.json"), "utf8"));
    const srtPath = path.join(workDir, "subtitles.srt");

    let srt = "";
    translation.segments.forEach((seg, i) => {
      const start = formatSrtTime(seg.startTime || i * 3);
      const end = formatSrtTime(seg.endTime || (i + 1) * 3);
      srt += `${i + 1}\n${start} --> ${end}\n${seg.translated}\n\n`;
    });
    fs.writeFileSync(srtPath, srt);
    console.log(`  → Generated SRT: ${translation.segments.length} subtitles`);

    ffmpegArgs = [
      "-i", inputPath,
      "-vf", `subtitles='${srtPath.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`,
      "-c:v", "libx264", "-preset", "medium", "-crf", "18",
      "-c:a", "copy",
      "-y", outputPath,
    ];
  } else {
    // Replace audio in original video
    if (keepMusic) {
      const musicPath = path.join(workDir, "original_music.wav");
      if (fs.existsSync(musicPath)) {
        ffmpegArgs = [
          "-i", inputPath,
          "-i", voicePath,
          "-i", musicPath,
          "-filter_complex", "[1:a][2:a]amix=inputs=2:duration=shortest:weights=1 0.2[aout]",
          "-map", "0:v",
          "-map", "[aout]",
          "-c:v", "copy",
          "-c:a", "aac", "-b:a", "192k",
          "-shortest", "-y", outputPath,
        ];
      } else {
        ffmpegArgs = [
          "-i", inputPath, "-i", voicePath,
          "-map", "0:v", "-map", "1:a",
          "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
          "-shortest", "-y", outputPath,
        ];
      }
    } else {
      ffmpegArgs = [
        "-i", inputPath, "-i", voicePath,
        "-map", "0:v", "-map", "1:a",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
        "-shortest", "-y", outputPath,
      ];
    }
  }

  console.log(`  → Running FFmpeg assembly...`);
  const result = spawnSync(ffmpegBin, ffmpegArgs, {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 600000,
  });

  if (result.status !== 0) {
    throw new Error(`FFmpeg assembly failed: ${result.stderr}`);
  }

  if (!fs.existsSync(outputPath)) {
    throw new Error("Output video not created");
  }

  const outSize = fs.statSync(outputPath).size;
  console.log(`  ✓ Translated video: ${outputPath} (${(outSize / 1024 / 1024).toFixed(1)} MB)`);
  markStepDone(5, (Date.now() - stepStart) / 1000);
  return outputPath;
}

// ─── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  const startTime = Date.now();

  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║            ReelNex — Video Translation Pipeline                      ║
╚═══════════════════════════════════════════════════════════════════════╝
`);
  console.log(`  Input:      ${inputPath}`);
  console.log(`  From:       ${LANG_NAMES[fromLang] || fromLang} (${fromLang})`);
  console.log(`  To:         ${LANG_NAMES[toLang] || toLang} (${toLang})`);
  console.log(`  Provider:   ${provider}${modelOverride ? ` (${modelOverride})` : ""}`);
  console.log(`  Avatar:     ${avatarPath || "(none — audio swap only)"}`);
  console.log(`  Voice:      ${voiceSample || "(default TTS voice)"}`);
  console.log(`  Mode:       ${subtitleOnly ? "Subtitle only" : keepMusic ? "Full + keep music" : "Full translation"}`);
  console.log(`  Segment:    ${segmentTts ? "Per-segment TTS" : "Single-pass TTS"}`);
  console.log(`  Output:     ${outputPath}`);
  console.log("");

  workDir = path.join(OUT_DIR, `translate_${fromLang}_${toLang}_${Date.now()}`);
  ensureDir(workDir);
  console.log(`  Work dir:   ${workDir}`);

  try {
    // Step 1: Transcribe
    const transcript = await stepTranscribe();

    // Step 2: Translate
    const translation = await stepTranslate(transcript);

    // Step 3: TTS
    const voicePath = await stepTTS(translation);

    // Step 4: Lip-sync
    const lipsyncPath = await stepRelipsync(voicePath);

    // Step 5: Assemble
    await stepAssemble(voicePath, lipsyncPath);

    // Save pipeline metadata
    const elapsed = (Date.now() - startTime) / 1000;
    const metadata = {
      input: inputPath,
      output: outputPath,
      fromLang,
      toLang,
      provider,
      model: modelOverride || (provider === "openai" ? "gpt-4o" : "claude-sonnet-4-20250514"),
      options: { keepMusic, subtitleOnly, segmentTts, avatarPath, voiceSample },
      pipeline: progress.steps.map((s) => ({ name: s.name, status: s.status, elapsed: s.elapsed })),
      totalElapsed: elapsed,
      timestamp: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(workDir, "pipeline_metadata.json"), JSON.stringify(metadata, null, 2));

    console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ✅ TRANSLATION COMPLETE!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Output:     ${outputPath}
  Languages:  ${LANG_NAMES[fromLang]} → ${LANG_NAMES[toLang]}
  Provider:   ${provider}
  Time:       ${formatTime(elapsed)}

  Pipeline Breakdown:
${progress.steps.map((s, i) => `    ${i + 1}. ${s.name.padEnd(12)} ${s.status === "done" ? "✓" : s.status === "skipped" ? "○" : "✗"} ${s.status === "done" ? formatTime(s.elapsed) : s.status}`).join("\n")}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

  } catch (err) {
    const elapsed = (Date.now() - startTime) / 1000;
    console.error(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ❌ TRANSLATION FAILED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Error:  ${err.message}
  Step:   ${progress.steps[progress.currentStep - 1]?.name || "Unknown"}
  Time:   ${formatTime(elapsed)}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

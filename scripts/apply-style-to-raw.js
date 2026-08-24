/**
 * apply-style-to-raw.js — Apply reference style to a raw video
 *
 * Steps:
 *   1. Auto-cut raw video (remove silence, frozen frames, dead content)
 *   2. Transcribe raw video via Whisper (to understand content)
 *   3. Use Claude to intelligently map reference text overlays to raw content segments
 *   4. Generate video.config.js with:
 *      - Color grade from reference
 *      - Text overlays matched to raw video moments
 *      - Transitions from reference
 *      - Effects from reference
 *
 * Usage:
 *   node scripts/apply-style-to-raw.js assets/raw_video.mp4 --style templates/reference_style.json
 *   node scripts/apply-style-to-raw.js assets/raw_video.mp4 --style templates/reference_style.json --lang ta
 *   node scripts/apply-style-to-raw.js assets/raw_video.mp4 --style templates/reference_style.json --skip-cut
 */

"use strict";
require("dotenv").config();

const fs   = require("fs");
const path = require("path");
const os   = require("os");
const { spawnSync } = require("child_process");
const ffmpegBin = require("ffmpeg-static");
const OpenAI    = require("openai");
const Anthropic = require("@anthropic-ai/sdk");

const openai    = new OpenAI.default({ apiKey: process.env.OPENAI_API_KEY });
// Anthropic used when credits available; falls back to GPT-4o
let anthropic = null;
try { anthropic = new (require("@anthropic-ai/sdk").default)({ apiKey: process.env.ANTHROPIC_API_KEY }); } catch {}
const ROOT      = path.join(__dirname, "..");

// ─── Args ─────────────────────────────────────────────────────────────────────
const args     = process.argv.slice(2);
const inputArg = args.find(a => !a.startsWith("--"));

if (!inputArg) {
  console.error(
    "Usage: node scripts/apply-style-to-raw.js <raw_video> --style <style.json>\n" +
    "  --style <file>    Reference style JSON from analyze-reference.js (required)\n" +
    "  --lang <code>     Language: ta, hi, en, auto (default: auto)\n" +
    "  --skip-cut        Skip auto-cut, use full raw video\n"
  );
  process.exit(1);
}

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const inputPath  = path.resolve(inputArg);
const stylePath  = getArg("--style", path.join(ROOT, "templates", "reference_style.json"));
const lang       = getArg("--lang", "auto");
const skipCut    = args.includes("--skip-cut");

if (!fs.existsSync(stylePath)) {
  console.error(`❌ Style file not found: ${stylePath}`);
  console.error("   Run: node scripts/analyze-reference.js <edited_video> first");
  process.exit(1);
}

const style      = JSON.parse(fs.readFileSync(stylePath, "utf8"));
const baseName   = path.basename(inputPath, path.extname(inputPath));
const outDir     = path.join(ROOT, "out", `styled_${baseName}_${Date.now()}`);
const tempDir    = path.join(os.tmpdir(), `reelnex_style_${Date.now()}`);

fs.mkdirSync(outDir,  { recursive: true });
fs.mkdirSync(tempDir, { recursive: true });

let step = 0;
function stepLog(n, title) { step = n; console.log(`\n[${n}/6] ${title}`); }
function log(msg) { console.log(`  ${msg}`); }
function fmt(s) { const m = Math.floor(s / 60); return `${m}:${(s % 60).toFixed(1).padStart(4, "0")}`; }

// ─── ffmpeg helper ─────────────────────────────────────────────────────────────
function ff(argArr) { return spawnSync(ffmpegBin, argArr, { encoding: "utf8" }); }

function getDuration(filePath) {
  const r = ff(["-i", filePath, "-f", "null", "-"]);
  const m = r.stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  if (!m) return null;
  return parseInt(m[1]) * 3600 + parseInt(m[2]) * 60 + parseFloat(m[3]);
}

// ─── STEP 1: Auto-cut ──────────────────────────────────────────────────────────
function autoCut() {
  stepLog(1, "Auto-cutting raw video (silence + frozen frames)...");

  if (skipCut) {
    log("Skipped — using full raw video");
    return inputPath;
  }

  const outFile = path.join(outDir, `${baseName}_cut.mp4`);
  const autoCutScript = path.join(ROOT, "scripts", "auto-cut.js");

  const r = spawnSync("node", [autoCutScript, inputPath, "--output", outFile, "--faststart"], {
    encoding: "utf8",
    cwd: ROOT,
    timeout: 600000,
  });

  if (r.status === 0 && fs.existsSync(outFile)) {
    const origDur = getDuration(inputPath);
    const newDur  = getDuration(outFile);
    const removed = origDur - newDur;
    log(`✓ Original: ${fmt(origDur)}  →  Edited: ${fmt(newDur)}  (removed ${removed.toFixed(1)}s)`);
    return outFile;
  } else {
    log("⚠ Auto-cut failed — using original video");
    log(r.stderr?.slice(-200) || "");
    return inputPath;
  }
}

// ─── STEP 2: Extract audio ─────────────────────────────────────────────────────
function extractAudio(videoPath) {
  stepLog(2, "Extracting audio for transcription...");
  const audioOut = path.join(tempDir, "audio.mp3");
  ff([
    "-i", videoPath,
    "-ar", "16000", "-ac", "1", "-b:a", "64k",
    "-y", audioOut,
  ]);
  log(`✓ Audio → ${path.basename(audioOut)}`);
  return audioOut;
}

// ─── STEP 3: Transcribe ────────────────────────────────────────────────────────
async function transcribe(audioPath) {
  stepLog(3, `Transcribing speech (lang: ${lang})...`);

  const audioStream = fs.createReadStream(audioPath);
  const params = {
    file: audioStream,
    model: "whisper-1",
    response_format: "verbose_json",
    timestamp_granularities: ["segment"],
  };
  if (lang !== "auto") params.language = lang;

  const result = await openai.audio.transcriptions.create(params);

  const segments = (result.segments || []).map(s => ({
    start: s.start,
    end:   s.end,
    text:  s.text.trim(),
  }));

  log(`✓ Detected language: ${result.language}`);
  log(`✓ Segments: ${segments.length}`);
  log(`  Full text preview: "${result.text?.slice(0, 120)}..."`);

  return { fullText: result.text, language: result.language, segments };
}

// ─── STEP 4: AI text mapping (Claude) ─────────────────────────────────────────
async function mapTextToTimeline(transcript, videoDuration, refStyle) {
  stepLog(4, "Mapping reference text overlays to raw video timeline...");

  const refTexts = refStyle.textSegments.map((s, i) =>
    `[${i+1}] "${s.text}" (was at ${s.timestamp_start}s–${s.timestamp_end}s in edited video)`
  ).join("\n");

  const transcriptPreview = transcript.segments.slice(0, 30).map(s =>
    `${fmt(s.start)}–${fmt(s.end)}: "${s.text}"`
  ).join("\n");

  const prompt = `You are a video editor AI. You have:

1. A raw video (duration: ${fmt(videoDuration)}) with this transcript:
${transcriptPreview}

2. A reference edited video had these text overlays:
${refTexts}

3. Reference color grade: ${refStyle.colorGrade.warmth} / ${refStyle.colorGrade.brightness} / ${refStyle.colorGrade.saturation}

Your job: Create a VIDEO SCENE PLAN for the raw video with:
- Identify 6–12 key moments in the transcript where text overlays should appear
- For each scene: assign one of the reference text overlays (or a variation of it suited to the raw content)
- Place non-text scenes between text scenes
- Choose text position: "center", "upper-third", or "lower-third"
- Choose text style: "${refStyle.textStyle.dominant}" (the dominant style from reference)

Return ONLY valid JSON:
{
  "scenes": [
    {
      "start": <seconds>,
      "end": <seconds>,
      "text": "LINE1\\nLINE2" or null,
      "textPosition": "center" | "upper-third" | "lower-third" | null,
      "textStyle": "${refStyle.textStyle.dominant}" | null,
      "sceneNote": "brief note about what happens here"
    }
  ],
  "colorGrade": {
    "cssFilter": "${refStyle.colorGrade.cssFilter}",
    "preset": "${refStyle.colorGrade.preset}"
  }
}

Rules:
- Total scenes should cover the full video (${fmt(videoDuration)})
- Text appears only on segments where speaker says something important/deliverable
- Non-text scenes fill gaps (action, b-roll)
- Text content should match what is being SAID in that transcript segment
- Keep text SHORT (1–4 words per line, max 2 lines)
- Use \\n to separate lines in multi-line text`;

  let raw;
  try {
    if (!anthropic) throw new Error("Anthropic SDK not available");
    const msg = await anthropic.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 3000,
      messages: [{ role: "user", content: prompt }],
    });
    raw = msg.content[0].text;
    log("(using Claude)");
  } catch (claudeErr) {
    log(`Claude unavailable (${claudeErr.message.slice(0, 60)}) — using GPT-4o...`);
    const resp = await openai.chat.completions.create({
      model: "gpt-4o",
      max_tokens: 3000,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
    });
    raw = resp.choices[0].message.content;
    log("(using GPT-4o fallback)");
  }

  // Extract JSON from response
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("Claude did not return valid JSON");

  const plan = JSON.parse(jsonMatch[0]);
  log(`✓ Scene plan: ${plan.scenes.length} scenes`);
  plan.scenes.forEach((s, i) => {
    if (s.text) log(`  [${i+1}] ${fmt(s.start)}–${fmt(s.end)}: "${s.text}" (${s.textPosition})`);
  });

  return plan;
}

// ─── STEP 5: Generate video.config.js ─────────────────────────────────────────
function generateConfig(cutVideoPath, scenePlan, refStyle) {
  stepLog(5, "Generating video.config.js...");

  const clipRelPath = path.relative(ROOT, cutVideoPath).replace(/\\/g, "/");
  const assetPath   = `./${clipRelPath}`;

  // Use reference color grade
  const colorGrade = {
    preset:        refStyle.colorGrade.preset,
    cssFilter:     scenePlan.colorGrade?.cssFilter || refStyle.colorGrade.cssFilter,
    ffmpegFilters: refStyle.colorGrade.ffmpegFilters,
    warmth:        refStyle.colorGrade.warmth,
    brightness:    refStyle.colorGrade.brightness,
    saturation:    refStyle.colorGrade.saturation,
    contrast:      refStyle.colorGrade.contrast,
  };

  const FPS = 30;
  const scenes = scenePlan.scenes.map(s => ({
    start:     Math.round(s.start * 10) / 10,
    end:       Math.round(s.end   * 10) / 10,
    startFrom: Math.round(s.start * FPS),   // frame offset in the source clip
    clip:      assetPath,
    text:      s.text || null,
    textPosition: s.text ? (s.textPosition || refStyle.textStyle.defaultPosition) : null,
    textStyle:    s.text ? (s.textStyle    || refStyle.textStyle.dominant) : null,
  }));

  const configContent = `// ============================================
// VIDEO CONFIG — Reference Style Applied
// Source:    ${path.basename(inputPath)}
// Reference: ${path.basename(stylePath)}
// Generated: ${new Date().toISOString().slice(0, 19).replace("T", " ")}
// ============================================

export const VIDEO_CONFIG = {
  title: "ReelNex — Style Transfer",
  fps: 30,
  width: 1080,
  height: 1920,

  colorGrade: ${JSON.stringify(colorGrade, null, 2).replace(/\n/g, "\n  ")},

  audio: {
    backgroundMusic: { enabled: false, volume: 0.4, file: null },
    voiceover:       { enabled: false, volume: 1.0,  file: null },
    sourceAudio:     { enabled: true,  volume: 0.85 },
  },

  voiceover: null,
  backgroundMusic: null,

  scenes: [
${scenes.map(s => `    {
      start: ${s.start}, end: ${s.end},
      startFrom: ${s.startFrom},
      clip: "${s.clip}",
      text: ${s.text ? JSON.stringify(s.text) : "null"},${s.textPosition ? `
      textPosition: "${s.textPosition}",
      textStyle: "${s.textStyle}",` : ""}
    }`).join(",\n")}
  ],
};
`;

  const configDest = path.join(ROOT, "studio", "src", "video.config.js");
  fs.writeFileSync(configDest, configContent, "utf8");
  log(`✓ Config saved → studio/src/video.config.js`);

  // Also save a copy to outDir
  const configCopy = path.join(outDir, "video.config.js");
  fs.writeFileSync(configCopy, configContent, "utf8");

  return configDest;
}

// ─── STEP 6: Print report ──────────────────────────────────────────────────────
function printReport(cutVideoPath, scenePlan, refStyle) {
  const line = "═".repeat(60);
  const textScenes = scenePlan.scenes.filter(s => s.text);

  console.log(`\n${line}`);
  console.log("✅ STYLE TRANSFER COMPLETE");
  console.log(line);
  console.log(`\n🎨 Color Grade Applied: ${refStyle.colorGrade.preset}`);
  console.log(`   ${refStyle.colorGrade.cssFilter}`);
  console.log(`\n✍️  Text Overlays: ${textScenes.length} scenes`);
  textScenes.forEach((s, i) => {
    console.log(`   [${i+1}] ${fmt(s.start)}–${fmt(s.end)} : "${s.text}" [${s.textPosition}]`);
  });
  console.log(`\n📁 Output folder: ${outDir}`);
  console.log(`   - ${path.basename(cutVideoPath)}  (auto-cut video)`);
  console.log(`   - video.config.js  (Remotion config copy)`);
  console.log(`\n🎬 Remotion Studio: http://localhost:3002`);
  console.log(`   (auto-reloaded — refresh your browser)`);
  console.log(`\n🚀 To render final video:`);
  console.log(`   npm run render`);
  console.log(line + "\n");
}

// ─── MAIN ──────────────────────────────────────────────────────────────────────
(async function main() {
  console.log("\n🚀 ReelNex Style Transfer");
  console.log(`   Raw video: ${path.basename(inputPath)}`);
  console.log(`   Style:     ${path.basename(stylePath)}`);
  console.log(`   Language:  ${lang}`);

  const missing = [];
  if (!process.env.OPENAI_API_KEY)    missing.push("OPENAI_API_KEY");
  if (!process.env.ANTHROPIC_API_KEY) missing.push("ANTHROPIC_API_KEY");
  if (missing.length) {
    console.error(`\n❌ Missing API keys: ${missing.join(", ")}`);
    process.exit(1);
  }

  // Step 1: Auto-cut
  const cutVideoPath = autoCut();
  const videoDuration = getDuration(cutVideoPath);
  if (!videoDuration) { console.error("❌ Cannot read video duration"); process.exit(1); }
  log(`Video duration: ${fmt(videoDuration)}`);

  // Step 2: Extract audio
  const audioPath = extractAudio(cutVideoPath);

  // Step 3: Transcribe
  const transcript = await transcribe(audioPath);

  // Step 4: Map text to timeline
  const scenePlan = await mapTextToTimeline(transcript, videoDuration, style);

  // Step 5: Generate config
  generateConfig(cutVideoPath, scenePlan, style);

  // Step 6: Report
  printReport(cutVideoPath, scenePlan, style);

  // Save transcript + plan to outDir
  fs.writeFileSync(path.join(outDir, "transcript.json"), JSON.stringify(transcript, null, 2), "utf8");
  fs.writeFileSync(path.join(outDir, "scene_plan.json"), JSON.stringify(scenePlan, null, 2), "utf8");

  // Cleanup
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
})().catch(e => {
  console.error("\n❌ Error:", e.message);
  console.error(e.stack?.slice(0, 500));
  process.exit(1);
});

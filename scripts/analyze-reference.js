/**
 * analyze-reference.js — Extract complete style profile from an edited reference video
 *
 * Uses GPT-4 Vision to detect:
 *   - Color grade (warmth, contrast, saturation → CSS + ffmpeg filters)
 *   - Text overlays (content, font, color, position, timing)
 *   - Transitions (flash, fade, cut)
 *   - Visual effects (vignette, grain, overlays)
 *   - Animation style (spring, fade-in, slide)
 *
 * Usage:
 *   node scripts/analyze-reference.js assets/edited_video.mp4
 *   node scripts/analyze-reference.js assets/edited_video.mp4 --output templates/my_style.json
 */

"use strict";
require("dotenv").config();

const fs   = require("fs");
const path = require("path");
const os   = require("os");
const { spawnSync } = require("child_process");
const ffmpegBin = require("ffmpeg-static");
const OpenAI = require("openai");

const openai = new OpenAI.default({ apiKey: process.env.OPENAI_API_KEY });
const ROOT   = path.join(__dirname, "..");

// ─── Args ─────────────────────────────────────────────────────────────────────
const args     = process.argv.slice(2);
const inputArg = args.find(a => !a.startsWith("--"));

if (!inputArg) {
  console.error(
    "Usage: node scripts/analyze-reference.js <edited_video>\n" +
    "  --output <file>   Style JSON output path (default: templates/reference_style.json)\n"
  );
  process.exit(1);
}

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const inputPath  = path.resolve(inputArg);
const outputPath = getArg("--output", path.join(ROOT, "templates", "reference_style.json"));
const tempDir    = path.join(os.tmpdir(), `reelnex_ref_${Date.now()}`);
fs.mkdirSync(tempDir, { recursive: true });

// ─── ffmpeg helper ─────────────────────────────────────────────────────────────
function ff(argArr) {
  return spawnSync(ffmpegBin, argArr, { encoding: "utf8" });
}

function log(msg) { console.log(msg); }

// ─── STEP 1: Get duration ──────────────────────────────────────────────────────
function getDuration() {
  const r  = ff(["-i", inputPath, "-f", "null", "-"]);
  const m  = r.stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  if (!m) return null;
  return parseInt(m[1]) * 3600 + parseInt(m[2]) * 60 + parseFloat(m[3]);
}

function fmt(s) {
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}

// ─── STEP 2: Extract frames ────────────────────────────────────────────────────
function extractFrames(duration) {
  const frameDir = path.join(tempDir, "frames");
  fs.mkdirSync(frameDir, { recursive: true });

  // 1 frame per 2s, max 50 frames total (keep API costs low)
  const interval = Math.max(2, Math.ceil(duration / 50));
  log(`  Interval: 1 frame every ${interval}s`);

  ff([
    "-i", inputPath,
    "-vf", `fps=1/${interval},scale=480:-1`,
    "-q:v", "5",
    "-f", "image2",
    path.join(frameDir, "frame_%04d.jpg"),
  ]);

  const files = fs.readdirSync(frameDir)
    .filter(f => f.endsWith(".jpg"))
    .sort();

  const frames = files.map((f, i) => ({
    file: path.join(frameDir, f),
    timestamp: Math.round(i * interval * 10) / 10,
  }));

  log(`  Captured: ${frames.length} frames`);
  return frames;
}

// ─── STEP 3: Batch Vision analysis ────────────────────────────────────────────
async function analyzeFrameBatch(frames, batchIdx, total) {
  log(`  Batch ${batchIdx + 1}/${total} (${frames.length} frames)...`);

  const content = [];

  for (const frame of frames) {
    const b64 = fs.readFileSync(frame.file).toString("base64");
    content.push({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${b64}`, detail: "low" },
    });
  }

  const timestamps = frames.map(f => `${f.timestamp}s`).join(", ");

  content.push({
    type: "text",
    text: `These are video frames at timestamps: ${timestamps}.

Analyze each frame IN ORDER and return JSON. For each frame identify:

1. TEXT OVERLAY: If text is visible, extract exact text, position, style.
   - position: "top" | "upper-third" | "center" | "lower-third" | "bottom"
   - fontStyle: "bold-italic-sans" | "bold-sans" | "script-cursive" | "serif" | "normal-sans"
   - primaryColor: hex color of main text (e.g. "#FFE500")
   - secondaryColor: hex or null
   - hasBackground: true if text has a semi-transparent box behind it
   - hasStroke: true if text has an outline/stroke

2. COLOR GRADE: Overall look of the video frame.
   - warmth: "warm" | "cool" | "neutral"
   - brightness: "bright" | "normal" | "dark"
   - saturation: "vivid" | "normal" | "muted"
   - contrast: "high" | "normal" | "low"

3. EFFECTS visible: vignette (dark edges), grain/noise, light leaks.

4. TRANSITION at start of frame: "white-flash" | "black-fade" | "cut" | "none"

Return ONLY valid JSON:
{
  "frames": [
    {
      "timestamp": <number>,
      "text": null or {
        "content": "exact text",
        "position": "...",
        "fontStyle": "...",
        "primaryColor": "#hex",
        "secondaryColor": "#hex or null",
        "hasBackground": bool,
        "hasStroke": bool
      },
      "colorGrade": {
        "warmth": "...",
        "brightness": "...",
        "saturation": "...",
        "contrast": "..."
      },
      "effects": { "vignette": bool, "grain": bool, "lightLeak": bool },
      "transition": "..."
    }
  ]
}`,
  });

  try {
    const resp = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [{ role: "user", content }],
      max_tokens: 3000,
      response_format: { type: "json_object" },
    });
    return JSON.parse(resp.choices[0].message.content);
  } catch (e) {
    log(`  ⚠ Batch ${batchIdx + 1} failed: ${e.message}`);
    return {
      frames: frames.map(f => ({
        timestamp: f.timestamp, text: null,
        colorGrade: { warmth: "neutral", brightness: "normal", saturation: "normal", contrast: "normal" },
        effects: { vignette: false, grain: false, lightLeak: false },
        transition: "none",
      })),
    };
  }
}

// ─── STEP 4: Aggregate style from all frame results ────────────────────────────
function aggregateStyle(allBatchResults, duration) {
  const frames = allBatchResults.flatMap(r => r.frames || []);

  // ── Color grade (majority vote) ──────────────────────────────────────────────
  const vote = (key) => {
    const counts = {};
    frames.forEach(f => {
      const v = f.colorGrade?.[key];
      if (v) counts[v] = (counts[v] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "normal";
  };

  const warmth     = vote("warmth");
  const brightness = vote("brightness");
  const saturation = vote("saturation");
  const contrast   = vote("contrast");

  const brightVal  = brightness === "bright" ? 1.08 : brightness === "dark" ? 0.92 : 1.0;
  const contVal    = contrast   === "high"   ? 1.15 : contrast   === "low"  ? 0.9  : 1.0;
  const satVal     = saturation === "vivid"  ? 1.4  : saturation === "muted"? 0.75 : 1.1;
  const sepiaVal   = warmth     === "warm"   ? 0.07 : 0;
  const hueVal     = warmth     === "cool"   ? -10  : 0;

  let cssFilter = `brightness(${brightVal}) contrast(${contVal}) saturate(${satVal})`;
  if (sepiaVal) cssFilter += ` sepia(${sepiaVal})`;
  if (hueVal)   cssFilter += ` hue-rotate(${hueVal}deg)`;

  const ffBright = (brightVal - 1.0).toFixed(2);
  const ffmpegFilters = `eq=contrast=${contVal}:brightness=${ffBright}:saturation=${satVal},unsharp=5:5:0.8:5:5:0`;

  // ── Text segments (group consecutive frames with same text) ──────────────────
  const rawSegments = [];
  let prev = null;
  let segStart = 0;
  let segStyle = null;

  frames.forEach((f, i) => {
    const textNow = f.text?.content?.trim() || null;
    if (textNow !== prev) {
      if (prev !== null) {
        rawSegments.push({ timestamp_start: segStart, timestamp_end: f.timestamp, text: prev, style: segStyle });
      }
      prev     = textNow;
      segStart = f.timestamp;
      segStyle = f.text || null;
    }
    if (i === frames.length - 1 && prev) {
      rawSegments.push({ timestamp_start: segStart, timestamp_end: duration, text: prev, style: segStyle });
    }
  });

  const textSegments = rawSegments.filter(s => s.text && s.text.length > 1);

  // ── Dominant text style ──────────────────────────────────────────────────────
  const styles    = textSegments.map(s => s.style).filter(Boolean);
  const isAccent  = styles.some(s => s.hasStroke && s.fontStyle?.includes("bold"));
  const isScript  = styles.some(s => s.fontStyle?.includes("script") || s.fontStyle?.includes("cursive"));
  const dominantStyle  = isScript ? "cursive" : isAccent ? "accent" : "info";
  const primaryColor   = styles.find(s => s.primaryColor)?.primaryColor   || "#FFE500";
  const secondaryColor = styles.find(s => s.secondaryColor)?.secondaryColor || "#FFFFFF";
  const hasStroke      = styles.some(s => s.hasStroke);
  const hasBackground  = styles.some(s => s.hasBackground);
  const fontStyle      = styles.find(s => s.fontStyle)?.fontStyle || "bold-italic-sans";
  const positions      = styles.map(s => s.position).filter(Boolean);
  const dominantPos    = positions.reduce((acc, p) => {
    acc[p] = (acc[p] || 0) + 1; return acc;
  }, {});
  const defaultPosition = Object.entries(dominantPos).sort((a,b) => b[1]-a[1])[0]?.[0] || "center";

  // ── Transitions ──────────────────────────────────────────────────────────────
  const flashCount = frames.filter(f => f.transition === "white-flash").length;
  const fadeCount  = frames.filter(f => f.transition === "black-fade").length;
  const transStyle = flashCount >= fadeCount && flashCount > 0 ? "white-flash"
    : fadeCount > 0 ? "black-fade" : "cut";

  // ── Effects ──────────────────────────────────────────────────────────────────
  const threshold = frames.length * 0.25;
  const hasVignette = frames.filter(f => f.effects?.vignette).length > threshold;
  const hasGrain    = frames.filter(f => f.effects?.grain).length > threshold;

  // ── Recommended preset ───────────────────────────────────────────────────────
  let preset = "dance-vibrant";
  if (warmth === "warm" && saturation === "vivid")  preset = "gym";
  else if (warmth === "warm")                       preset = "food";
  else if (warmth === "cool" && contrast === "high") preset = "corporate";
  else if (brightness === "dark")                   preset = "night";

  return {
    version: "1.0",
    source_video: path.basename(inputPath),
    duration,
    analyzed_at: new Date().toISOString(),

    colorGrade: {
      warmth, brightness, saturation, contrast,
      preset,
      cssFilter,
      ffmpegFilters,
    },

    textStyle: {
      dominant: dominantStyle,
      primaryColor,
      secondaryColor,
      fontStyle,
      defaultPosition,
      hasStroke,
      hasBackground,
      animation: "spring-scale",
    },

    textSegments,

    transitions: {
      style: transStyle,
      durationFrames: 6,
      color: transStyle === "white-flash" ? "#FFFFFF" : "#000000",
    },

    effects: {
      vignette: hasVignette,
      grain: hasGrain,
    },
  };
}

// ─── MAIN ──────────────────────────────────────────────────────────────────────
(async function main() {
  console.log("\n🎬 ReelNex Reference Analyzer");
  console.log(`   Source: ${path.basename(inputPath)}`);
  console.log(`   Output: ${outputPath}`);

  if (!process.env.OPENAI_API_KEY) {
    console.error("❌ OPENAI_API_KEY missing — add to .env file");
    process.exit(1);
  }

  const duration = getDuration();
  if (!duration) { console.error("❌ Cannot read video"); process.exit(1); }
  log(`   Duration: ${fmt(duration)}`);

  // Extract frames
  log("\n📸 Step 1: Extracting frames...");
  const frames = extractFrames(duration);

  // Analyze in batches of 4 frames
  const BATCH = 4;
  const batches = [];
  for (let i = 0; i < frames.length; i += BATCH) batches.push(frames.slice(i, i + BATCH));

  log(`\n🔍 Step 2: Analyzing via GPT-4o Vision (${frames.length} frames, ${batches.length} batches)...`);

  const allResults = [];
  for (let i = 0; i < batches.length; i++) {
    const result = await analyzeFrameBatch(batches[i], i, batches.length);
    allResults.push(result);
  }

  // Aggregate
  log("\n🧠 Step 3: Building style profile...");
  const style = aggregateStyle(allResults, duration);

  // Save
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(style, null, 2), "utf8");

  // ── Final report ─────────────────────────────────────────────────────────────
  const line = "═".repeat(60);
  console.log(`\n${line}`);
  console.log("🎨 REFERENCE STYLE EXTRACTED");
  console.log(line);
  console.log(`\n🎨 COLOR GRADE:`);
  console.log(`   ${style.colorGrade.warmth} | ${style.colorGrade.brightness} | ${style.colorGrade.saturation} | contrast:${style.colorGrade.contrast}`);
  console.log(`   CSS: ${style.colorGrade.cssFilter}`);
  console.log(`   Preset: ${style.colorGrade.preset}`);

  console.log(`\n✍️  TEXT STYLE:`);
  console.log(`   Type: ${style.textStyle.dominant}`);
  console.log(`   Font: ${style.textStyle.fontStyle}`);
  console.log(`   Color: ${style.textStyle.primaryColor} / ${style.textStyle.secondaryColor}`);
  console.log(`   Stroke: ${style.textStyle.hasStroke ? "yes" : "no"} | Background: ${style.textStyle.hasBackground ? "yes" : "no"}`);
  console.log(`   Default position: ${style.textStyle.defaultPosition}`);

  console.log(`\n🎬 TRANSITIONS: ${style.transitions.style}`);
  console.log(`🌟 EFFECTS: ${[style.effects.vignette && "vignette", style.effects.grain && "grain"].filter(Boolean).join(", ") || "none"}`);

  if (style.textSegments.length > 0) {
    console.log(`\n📝 TEXT SEGMENTS (${style.textSegments.length} found):`);
    style.textSegments.forEach((seg, i) => {
      const dur = (seg.timestamp_end - seg.timestamp_start).toFixed(1);
      console.log(`   [${i+1}] ${seg.timestamp_start}s → ${seg.timestamp_end}s (${dur}s) : "${seg.text}"`);
    });
  }

  console.log(`\n✅ Saved: ${outputPath}`);
  console.log(`\n🚀 NEXT STEP:`);
  console.log(`   node scripts/apply-style-to-raw.js assets/raw_video.mp4 --style ${outputPath}`);
  console.log(line + "\n");

  // Cleanup
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
})().catch(e => {
  console.error("❌ Error:", e.message);
  process.exit(1);
});

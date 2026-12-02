/**
 * ReelNex Manager Server
 * Upload UI + Asset API — part of d:\reelnex project
 * Runs on port 3001 alongside Remotion Studio (port 3002)
 *
 * Start from project root: npm run manager
 */

const express = require("express");
const multer = require("multer");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");

const ROOT = path.join(__dirname, "..");          // d:\reelnex\
// Load .env before reading PORT so the port can be set there.
require("dotenv").config({ path: path.join(ROOT, ".env") });

const app = express();
const PORT = process.env.PORT || 3001;
const ASSETS_DIR = path.join(ROOT, "assets");
const TEMPLATES_DIR = path.join(ROOT, "templates");
const SCRIPTS_DIR = path.join(ROOT, "scripts");
const OUT_DIR = path.join(ROOT, "out");

// Ensure dirs exist
[ASSETS_DIR, OUT_DIR].forEach((d) => fs.mkdirSync(d, { recursive: true }));

// ─── Job history log ─────────────────────────────────────────────────────────
const JOBS_FILE = path.join(OUT_DIR, "jobs.json");
let jobLog = [];
try { jobLog = JSON.parse(fs.readFileSync(JOBS_FILE, "utf8")); } catch {}

function saveJobs() {
  try { fs.writeFileSync(JOBS_FILE, JSON.stringify(jobLog.slice(-200), null, 2)); } catch {}
}

function createJob(filename, opts) {
  const job = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    filename, ...opts, status: "running",
    startedAt: new Date().toISOString(), finishedAt: null,
    outputUrl: null, sizeMB: null, error: null,
  };
  jobLog.unshift(job);
  saveJobs();
  return job;
}

function updateJob(job, patch) {
  Object.assign(job, patch);
  saveJobs();
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// no-store: avoids Chrome's ERR_CACHE_OPERATION_NOT_SUPPORTED when a video
// is fetched both as a full resource and via Range requests (Remotion preview + mediabunny)
const noCacheStatic = (dir) =>
  express.static(dir, {
    etag: false,
    lastModified: false,
    cacheControl: false,
    setHeaders: (res) => res.setHeader("Cache-Control", "no-store"),
  });

app.use("/assets", noCacheStatic(ASSETS_DIR));
app.use("/out", noCacheStatic(OUT_DIR));
app.use("/fonts", noCacheStatic(path.join(ROOT, "studio", "public", "fonts")));

// ─── Multer: save uploaded files directly to assets/ ────────────────────────
const storage = multer.diskStorage({
  destination: ASSETS_DIR,
  filename: (req, file, cb) => {
    // Keep original filename, sanitize spaces
    const safe = file.originalname.replace(/\s+/g, "_");
    cb(null, safe);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB max per file
});

// ─── Helper: get file type category ─────────────────────────────────────────
function fileCategory(name) {
  const ext = path.extname(name).toLowerCase();
  if ([".mp4", ".mov", ".avi", ".webm", ".mkv"].includes(ext)) return "video";
  if ([".mp3", ".wav", ".aac", ".m4a", ".ogg"].includes(ext)) return "audio";
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)) return "image";
  if ([".json"].includes(ext)) return "json";
  return "other";
}

// ─── API: List assets ────────────────────────────────────────────────────────
app.get("/api/assets", (req, res) => {
  const files = fs
    .readdirSync(ASSETS_DIR)
    .filter((f) => !f.startsWith("."))
    .map((f) => {
      const stat = fs.statSync(path.join(ASSETS_DIR, f));
      return {
        name: f,
        size: stat.size,
        sizeMB: (stat.size / (1024 * 1024)).toFixed(1),
        category: fileCategory(f),
        modified: stat.mtime,
      };
    })
    .sort((a, b) => new Date(b.modified) - new Date(a.modified));
  res.json(files);
});

// ─── API: Upload files ───────────────────────────────────────────────────────
app.post("/api/upload", upload.array("files", 50), (req, res) => {
  const uploaded = req.files.map((f) => ({
    name: f.filename,
    size: f.size,
    sizeMB: (f.size / (1024 * 1024)).toFixed(1),
    category: fileCategory(f.filename),
  }));
  console.log(
    `Uploaded: ${uploaded.map((f) => f.name).join(", ")}`
  );
  res.json({ success: true, uploaded });
});

// ─── API: Delete asset ───────────────────────────────────────────────────────
app.delete("/api/assets/:name", (req, res) => {
  const name = decodeURIComponent(req.params.name);
  const filePath = path.join(ASSETS_DIR, name);
  if (!filePath.startsWith(ASSETS_DIR)) {
    return res.status(403).json({ error: "Invalid path" });
  }
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    console.log(`Deleted: ${name}`);
    res.json({ success: true, deleted: name });
  } else {
    res.status(404).json({ error: "File not found" });
  }
});

// ─── API: List templates ─────────────────────────────────────────────────────
app.get("/api/templates", (req, res) => {
  const files = fs
    .readdirSync(TEMPLATES_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const data = JSON.parse(
        fs.readFileSync(path.join(TEMPLATES_DIR, f), "utf8")
      );
      return {
        id: data.id,
        name: data.name,
        description: data.description,
        colorGrade: data.colorGrade?.preset || "none",
        file: f,
      };
    });
  res.json(files);
});

// ─── API: Get current video.config.js (as JSON) ──────────────────────────────
app.get("/api/config", (req, res) => {
  const configPath = path.join(ROOT, "studio", "src", "video.config.js");
  const raw = fs.readFileSync(configPath, "utf8");
  // Strip ES module syntax for JSON extraction
  const match = raw.match(/export const VIDEO_CONFIG\s*=\s*(\{[\s\S]*?\}\s*;)/);
  if (match) {
    try {
      // Use eval-style extraction (safe — it's our own file)
      const config = Function('"use strict"; return (' + match[1].replace(/;$/, "") + ")")();
      res.json(config);
    } catch {
      res.json({ raw });
    }
  } else {
    res.json({ raw });
  }
});

// ─── API: Save video.config.js (from manual Editor) ───────────────────────────
app.post("/api/video-config", (req, res) => {
  const cfg = req.body;
  if (!cfg || typeof cfg !== "object") return res.status(400).json({ error: "config object required" });

  try {
    const scenesJs = (cfg.scenes || []).map(s => `    ${JSON.stringify(s)}`).join(",\n");
    const overlaysJs = (cfg.overlays || []).map(o => `    ${JSON.stringify(o)}`).join(",\n");

    const configContent = `// ReelNex video config — last saved from the manual Editor
// Saved: ${new Date().toISOString().slice(0, 19).replace("T", " ")}

export const VIDEO_CONFIG = {
  title: ${JSON.stringify(cfg.title || "ReelNex Edit")},
  fps: ${cfg.fps || 30},
  width: ${cfg.width || 1080},
  height: ${cfg.height || 1920},

  colorGrade: ${JSON.stringify(cfg.colorGrade || null)},

  duration: ${cfg.duration || 0},
  sourceAudio: ${JSON.stringify(cfg.sourceAudio || null)},
  voiceover: ${JSON.stringify(cfg.voiceover || null)},
  backgroundMusic: ${JSON.stringify(cfg.backgroundMusic || null)},

  scenes: [
${scenesJs}
  ],

  overlays: [
${overlaysJs}
  ],
};
`;
    const configPath = path.join(ROOT, "studio", "src", "video.config.js");
    fs.writeFileSync(configPath, configContent, "utf8");
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── API: Render final video from current video.config.js ─────────────────────
app.post("/api/render-final", (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (status, message, progress) =>
    res.write(`data: ${JSON.stringify({ status, message, progress })}\n\n`);

  const remotion = path.join(ROOT, "node_modules", ".bin", process.platform === "win32" ? "remotion.cmd" : "remotion");
  const outputName = `edit_${Date.now()}.mp4`;
  const outputPath = path.join(OUT_DIR, outputName);

  send("running", "Rendering final video from your edits...", 10);
  const { spawn } = require("child_process");
  const proc = spawn(remotion, ["render", "studio/src/index.jsx", "DanceVideoTemplate", outputPath], { cwd: ROOT });

  proc.stderr.on("data", (d) => {
    const line = d.toString();
    const m = line.match(/(\d+)%/);
    if (m) send("running", "Rendering...", Math.min(95, parseInt(m[1], 10)));
  });

  proc.on("close", (code) => {
    if (code === 0 && fs.existsSync(outputPath)) {
      const sizeMB = (fs.statSync(outputPath).size / 1e6).toFixed(1);
      send("done", "Render complete!", 100);
      res.write(`data: ${JSON.stringify({ status: "done", outputUrl: `/out/${outputName}`, sizeMB })}\n\n`);
    } else {
      send("error", `Render failed (exit code ${code})`, null);
    }
    res.end();
  });
});

// ─── API: Apply AI grade ──────────────────────────────────────────────────────
app.post("/api/ai-grade", (req, res) => {
  const { prompt, templateId } = req.body;
  if (!prompt) return res.status(400).json({ error: "prompt required" });

  try {
    const cmd = `node "${path.join(SCRIPTS_DIR, "ai-grade.js")}" "${prompt}" --save-to-template ${templateId || "template1"}`;
    const output = execSync(cmd, { cwd: __dirname, encoding: "utf8" });
    res.json({ success: true, output });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── API: Get AI presets list ─────────────────────────────────────────────────
app.get("/api/presets", (req, res) => {
  const presets = JSON.parse(
    fs.readFileSync(path.join(SCRIPTS_DIR, "style-presets.json"), "utf8")
  );
  const result = Object.entries(presets)
    .filter(([k]) => !k.startsWith("_"))
    .map(([key, p]) => ({
      key,
      description: p.description,
      aliases: p.aliases,
      cssFilter: p.cssFilter,
      colorTemperature: p.colorTemperature,
    }));
  res.json(result);
});

// ─── API: Analyze uploaded video ──────────────────────────────────────────────
app.post("/api/analyze", (req, res) => {
  const { filename, saveToTemplate } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });

  const filePath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found in assets/" });
  }

  try {
    let cmd = `node "${path.join(SCRIPTS_DIR, "analyze-video.js")}" "${filePath}"`;
    if (saveToTemplate) cmd += ` --save-to-template ${saveToTemplate}`;
    const output = execSync(cmd, { cwd: __dirname, encoding: "utf8" });
    res.json({ success: true, output });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── API: Auto-cut video ──────────────────────────────────────────────────────
app.post("/api/autocut", (req, res) => {
  const { filename, silenceMargin, minSilence, padding, minKeep } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });

  const filePath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found in assets/" });
  }

  const outName = path.basename(filename, path.extname(filename)) + "_autocut.mp4";
  const outputFile = path.join(OUT_DIR, outName);

  const flags = [
    `--output "${outputFile}"`,
    silenceMargin ? `--silence-margin ${silenceMargin}` : "",
    minSilence ? `--min-silence ${minSilence}` : "",
    padding ? `--padding ${padding}` : "",
    minKeep ? `--min-keep ${minKeep}` : "",
  ].filter(Boolean).join(" ");

  try {
    const cmd = `node "${path.join(SCRIPTS_DIR, "auto-cut.js")}" "${filePath}" ${flags}`;
    const output = execSync(cmd, { cwd: __dirname, encoding: "utf8", timeout: 600000 });
    res.json({
      success: true,
      output,
      outputFile: outName,
      outputPath: outputFile,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, output: err.stdout });
  }
});

// ─── API: Dry-run auto-cut (analysis only, no export) ────────────────────────
app.post("/api/autocut/preview", (req, res) => {
  const { filename, silenceMargin, minSilence, padding, minKeep } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });

  const filePath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found" });
  }

  const flags = [
    "--dry-run",
    silenceMargin ? `--silence-margin ${silenceMargin}` : "",
    minSilence ? `--min-silence ${minSilence}` : "",
    padding ? `--padding ${padding}` : "",
    minKeep ? `--min-keep ${minKeep}` : "",
  ].filter(Boolean).join(" ");

  try {
    const cmd = `node "${path.join(SCRIPTS_DIR, "auto-cut.js")}" "${filePath}" ${flags}`;
    const output = execSync(cmd, { cwd: __dirname, encoding: "utf8", timeout: 120000 });
    res.json({ success: true, output });
  } catch (err) {
    res.status(500).json({ error: err.message, output: err.stdout });
  }
});

// ─── API: Analyze reference (edited) video ───────────────────────────────────
app.post("/api/analyze-reference", (req, res) => {
  const { filename } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });

  const filePath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "File not found" });

  const styleOut = path.join(ROOT, "templates", "reference_style.json");

  try {
    const cmd = `node "${path.join(SCRIPTS_DIR, "analyze-reference.js")}" "${filePath}" --output "${styleOut}"`;
    const output = execSync(cmd, { cwd: ROOT, encoding: "utf8", timeout: 600000 });
    const style  = JSON.parse(fs.readFileSync(styleOut, "utf8"));
    res.json({ success: true, output, style });
  } catch (err) {
    res.status(500).json({ error: err.message, output: err.stdout || "" });
  }
});

// ─── API: Apply reference style to raw video ─────────────────────────────────
app.post("/api/apply-style", (req, res) => {
  const { rawFilename, lang, skipCut } = req.body;
  if (!rawFilename) return res.status(400).json({ error: "rawFilename required" });

  const filePath  = path.join(ASSETS_DIR, rawFilename);
  const stylePath = path.join(ROOT, "templates", "reference_style.json");

  if (!fs.existsSync(filePath))  return res.status(404).json({ error: "Raw video not found in assets/" });
  if (!fs.existsSync(stylePath)) return res.status(404).json({ error: "No reference style found — analyze reference video first" });

  const flags = [
    `--style "${stylePath}"`,
    lang    ? `--lang ${lang}`  : "",
    skipCut ? "--skip-cut"      : "",
  ].filter(Boolean).join(" ");

  try {
    const cmd = `node "${path.join(SCRIPTS_DIR, "apply-style-to-raw.js")}" "${filePath}" ${flags}`;
    const output = execSync(cmd, { cwd: ROOT, encoding: "utf8", timeout: 600000 });
    res.json({ success: true, output });
  } catch (err) {
    res.status(500).json({ error: err.message, output: err.stdout || "" });
  }
});

// ─── API: Full AI Pipeline ───────────────────────────────────────────────────
app.post("/api/pipeline", (req, res) => {
  const { filename, lang, templateId, skipCut } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });

  const filePath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "File not found" });

  const flags = [
    lang ? `--lang ${lang}` : "",
    templateId ? `--template ${templateId}` : "",
    skipCut ? "--skip-cut" : "",
  ].filter(Boolean).join(" ");

  try {
    const cmd = `node "${path.join(SCRIPTS_DIR, "ai-pipeline.js")}" "${filePath}" ${flags}`;
    const output = execSync(cmd, { cwd: ROOT, encoding: "utf8", timeout: 600000 });

    // Find the output folder from the output text
    const outMatch = output.match(/Output:\s*(.*pipeline_[^\n]+)/);
    const outFolder = outMatch ? outMatch[1].trim() : null;

    res.json({ success: true, output, outFolder });
  } catch (err) {
    res.status(500).json({ error: err.message, output: err.stdout || "" });
  }
});

// ─── API: Check .env keys ────────────────────────────────────────────────────
app.get("/api/env-check", (req, res) => {
  require("dotenv").config({ path: path.join(ROOT, ".env") });
  res.json({
    openai:       !!process.env.OPENAI_API_KEY,
    anthropic:    !!process.env.ANTHROPIC_API_KEY,
    elevenlabs:   !!process.env.ELEVENLABS_API_KEY,
    pexels:       !!process.env.PEXELS_API_KEY,
    razorpay:     !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  });
});

// ─── API: Transcribe video with ElevenLabs Scribe ────────────────────────────
// POST /api/transcribe  { filename, lang }
app.post("/api/transcribe", async (req, res) => {
  const { filename, lang = "ta" } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });

  const videoPath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(videoPath)) return res.status(404).json({ error: "File not found" });

  require("dotenv").config({ path: path.join(ROOT, ".env") });
  if (!process.env.ELEVENLABS_API_KEY) {
    return res.status(400).json({ error: "ELEVENLABS_API_KEY not set in .env" });
  }

  try {
    const { transcribe } = require(path.join(SCRIPTS_DIR, "transcribe.js"));
    const transcript = await transcribe(videoPath, lang);
    res.json({ success: true, transcript });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── API: Generate cut plan with Claude ──────────────────────────────────────
// POST /api/cut-plan  { transcriptFile, maxDuration, silence, lang }
app.post("/api/cut-plan", async (req, res) => {
  const { transcriptFile, maxDuration = 60, silence = 0.4, lang = "ta" } = req.body;
  if (!transcriptFile) return res.status(400).json({ error: "transcriptFile required" });

  const transcriptPath = path.join(ASSETS_DIR, transcriptFile);
  if (!fs.existsSync(transcriptPath)) return res.status(404).json({ error: "Transcript not found" });

  require("dotenv").config({ path: path.join(ROOT, ".env") });
  try {
    const { buildCutPlan } = require(path.join(SCRIPTS_DIR, "cut-planner.js"));
    const cutPlan = await buildCutPlan(transcriptPath, { maxDuration, silenceThreshold: silence, lang });
    res.json({ success: true, cutPlan });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── API: Burn subtitles into video ──────────────────────────────────────────
// POST /api/subtitle  { filename, transcriptFile, lang, style, preset }
app.post("/api/subtitle", async (req, res) => {
  const { filename, transcriptFile, lang = "ta", style = "word", preset = "bold" } = req.body;
  if (!filename || !transcriptFile) return res.status(400).json({ error: "filename and transcriptFile required" });

  const videoPath      = path.join(ASSETS_DIR, filename);
  const transcriptPath = path.join(ASSETS_DIR, transcriptFile);

  if (!fs.existsSync(videoPath))      return res.status(404).json({ error: "Video not found" });
  if (!fs.existsSync(transcriptPath)) return res.status(404).json({ error: "Transcript not found" });

  const outName = path.basename(filename, path.extname(filename)) + `_subtitled_${lang}.mp4`;
  const outPath = path.join(OUT_DIR, outName);

  try {
    const { renderSubtitles } = require(path.join(SCRIPTS_DIR, "subtitle.js"));
    await renderSubtitles(videoPath, transcriptPath, { lang, style, preset, out: outPath });
    res.json({ success: true, outputFile: outName, outputPath: outPath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── API: List colour grade presets ──────────────────────────────────────────
app.get("/api/grades", (req, res) => {
  const { listPresets } = require(path.join(SCRIPTS_DIR, "color-grade.js"));
  res.json(listPresets());
});

// ─── API: Apply colour grade to a video ──────────────────────────────────────
// POST /api/grade  { filename, preset }
app.post("/api/grade", (req, res) => {
  const { filename, preset = "warm" } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });
  const inputPath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(inputPath)) return res.status(404).json({ error: "File not found" });

  const outName = path.basename(filename, path.extname(filename)) + `_${preset}.mp4`;
  const outPath = path.join(OUT_DIR, outName);
  try {
    const { gradeVideo } = require(path.join(SCRIPTS_DIR, "color-grade.js"));
    gradeVideo(inputPath, outPath, preset);
    res.json({ success: true, outputFile: outName, outputUrl: `/out/${outName}` });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── API: Full ReelNex Pipeline (SSE streaming progress) ─────────────────────
// POST /api/reel-pipeline  { filename, lang, style, preset, grade, maxDuration }
// Streams Server-Sent Events: data: { step, status, message, progress }
app.post("/api/reel-pipeline", async (req, res) => {
  const { filename, lang = "ta", style = "word", preset = "bold", grade = "cinematic", maxDuration = 60 } = req.body;
  if (!filename) return res.status(400).json({ error: "filename required" });

  const videoPath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(videoPath)) return res.status(404).json({ error: "File not found" });

  require("dotenv").config({ path: path.join(ROOT, ".env") });

  // SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const send = (step, status, message, progress = null, data = {}) => {
    res.write(`data: ${JSON.stringify({ step, status, message, progress, ...data })}\n\n`);
  };

  const name = path.basename(filename, path.extname(filename));
  const job  = createJob(filename, { lang, style, preset, grade, maxDuration });

  try {
    // Step 1: Transcribe (skip if valid transcript already exists)
    const transcriptFile = `${name}.transcript.json`;
    const transcriptPath = path.join(ASSETS_DIR, transcriptFile);
    let transcript;
    const existingTranscript = fs.existsSync(transcriptPath) && fs.statSync(transcriptPath).size > 100
      ? (() => { try { return JSON.parse(fs.readFileSync(transcriptPath, "utf8")); } catch { return null; } })()
      : null;

    if (existingTranscript && existingTranscript.words?.length > 0) {
      transcript = existingTranscript;
      send("transcribe", "done", `Using cached transcript — ${transcript.words.length} words`, 30, { transcriptFile });
    } else {
      send("transcribe", "running", "Transcribing audio with ElevenLabs Scribe...", 10);
      const { transcribe } = require(path.join(SCRIPTS_DIR, "transcribe.js"));
      transcript = await transcribe(videoPath, lang);
      send("transcribe", "done", `Transcription complete — ${transcript.words.length} words`, 30, { transcriptFile });
    }

    // Step 2: Cut plan
    send("cut-plan", "running", "Analysing with AI — removing fillers & silences...", 40);
    const { buildCutPlan, applyCuts } = require(path.join(SCRIPTS_DIR, "cut-planner.js"));
    const cutPlan = await buildCutPlan(transcriptPath, { maxDuration, lang });
    send("cut-plan", "done", `Cut plan ready — ${cutPlan.fillerCount || 0} fillers removed`, 55, { cutPlan });

    // Step 3: Apply cuts
    send("cut", "running", "Cutting video with ffmpeg...", 60);
    const cutOutput = path.join(OUT_DIR, `${name}_cut.mp4`);
    applyCuts(videoPath, cutPlan, cutOutput);
    send("cut", "done", `Video cut to ${cutPlan.totalOutputDuration?.toFixed(1) || "?"}s`, 70);

    // Remap transcript timestamps to the cut video timeline
    // After cuts, timestamps shift — we must adjust word times so subtitles sync correctly
    const remappedTranscriptPath = path.join(OUT_DIR, `${name}_cut.transcript.json`);
    const keepSegments = cutPlan.keep || [];
    if (keepSegments.length > 0) {
      const remappedWords = [];
      let cumulative = 0;
      for (const seg of keepSegments) {
        const segDur = seg.end - seg.start;
        for (const w of transcript.words) {
          if (w.type === "spacing" || !w.word?.trim()) continue;
          if (w.start >= seg.start && w.end <= seg.end + 0.1) {
            remappedWords.push({
              ...w,
              start: parseFloat((cumulative + (w.start - seg.start)).toFixed(3)),
              end:   parseFloat((cumulative + (w.end   - seg.start)).toFixed(3)),
            });
          }
        }
        cumulative += segDur;
      }
      const remappedTranscript = { ...transcript, words: remappedWords, duration: cumulative };
      fs.writeFileSync(remappedTranscriptPath, JSON.stringify(remappedTranscript, null, 2));
    } else {
      fs.copyFileSync(transcriptPath, remappedTranscriptPath);
    }

    // Step 3.5: B-roll cutaways (best-effort — never fails the whole pipeline)
    send("broll", "running", "Finding B-roll cutaways...", 72);
    let brollCount = 0;
    let brollFailed = false;
    let subtitleInput = cutOutput;
    const brollDir = path.join(OUT_DIR, "broll_temp", job.id);
    try {
      const { buildBrollPlan } = require(path.join(SCRIPTS_DIR, "broll-planner.js"));
      const brollPlan = await buildBrollPlan(remappedTranscriptPath, { lang });

      if (brollPlan.length && process.env.PEXELS_API_KEY) {
        const { fetchBroll } = require(path.join(SCRIPTS_DIR, "ai-broll-bridge.js"));
        const fetched = [];
        for (let i = 0; i < brollPlan.length; i++) {
          const b = brollPlan[i];
          const r = await fetchBroll(b.keyword, b.timestamp, i, {
            destDir: brollDir, namePrefix: name, clipLength: b.duration,
          });
          if (r.status === "ok") fetched.push({ path: r.path, timestamp: b.timestamp, duration: b.duration });
        }
        if (fetched.length) {
          const { insertBrollCutaways } = require(path.join(SCRIPTS_DIR, "broll-composite.js"));
          const brollOutput = path.join(OUT_DIR, `${name}_broll.mp4`);
          insertBrollCutaways(cutOutput, fetched, brollOutput);
          subtitleInput = brollOutput;
          brollCount = fetched.length;
        }
      }
    } catch (brollErr) {
      brollFailed = true;
      console.error("B-roll step failed, continuing without cutaways:", String(brollErr.message).slice(0, 400));
    } finally {
      try { fs.rmSync(brollDir, { recursive: true, force: true }); } catch {}
    }
    send("broll", "done",
      brollCount ? `Inserted ${brollCount} B-roll cutaway(s)`
      : brollFailed ? "B-roll skipped (error — see server log)"
      : "No B-roll cutaways added", 74);

    // Step 4: Burn subtitles (using remapped timestamps)
    send("subtitle", "running", `Burning ${lang.toUpperCase()} subtitles (${style} style)...`, 75);
    const { renderSubtitles } = require(path.join(SCRIPTS_DIR, "subtitle.js"));
    const subtitleOutput = path.join(OUT_DIR, `${name}_subtitled.mp4`);
    await renderSubtitles(subtitleInput, remappedTranscriptPath, { lang, style, preset, out: subtitleOutput });
    send("subtitle", "done", `Subtitles burned`, 88);

    // Step 5: Colour grade
    send("grade", "running", `Applying ${grade} colour grade...`, 92);
    const { gradeVideo } = require(path.join(SCRIPTS_DIR, "color-grade.js"));
    const finalOutput = path.join(OUT_DIR, `${name}_reel.mp4`);
    gradeVideo(subtitleOutput, finalOutput, grade);
    const sizeMB = (fs.statSync(finalOutput).size / 1e6).toFixed(1);
    send("grade", "done", `Grade applied — ${sizeMB} MB`, 98);

    // Done
    const outputUrl = `/out/${name}_reel.mp4`;
    updateJob(job, { status: "done", finishedAt: new Date().toISOString(), outputUrl, sizeMB });
    send("done", "done", "Reel ready!", 100, {
      outputFile: `${name}_reel.mp4`,
      outputUrl,
      sizeMB,
    });
  } catch (err) {
    updateJob(job, { status: "error", finishedAt: new Date().toISOString(), error: err.message });
    send("error", "error", err.message, null);
  } finally {
    res.end();
  }
});

// ─── API: Job history ─────────────────────────────────────────────────────────
app.get("/api/jobs", (req, res) => {
  res.json(jobLog.slice(0, 100));
});

// ─── API: Reference Style Pipeline (SSE) ─────────────────────────────────────
// POST /api/reference-pipeline { referenceFilename, rawFilename, lang }
// Streams: analyze → transcribe → map → config → done
app.post("/api/reference-pipeline", async (req, res) => {
  const { referenceFilename, rawFilename, lang = "ta" } = req.body;
  if (!referenceFilename || !rawFilename) {
    return res.status(400).json({ error: "referenceFilename and rawFilename required" });
  }

  const refPath = path.join(ASSETS_DIR, referenceFilename);
  const rawPath = path.join(ASSETS_DIR, rawFilename);

  if (!fs.existsSync(refPath)) return res.status(404).json({ error: "Reference video not found" });
  if (!fs.existsSync(rawPath)) return res.status(404).json({ error: "Raw video not found" });

  require("dotenv").config({ path: path.join(ROOT, ".env") });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const send = (step, status, message, progress = null, data = {}) =>
    res.write(`data: ${JSON.stringify({ step, status, message, progress, ...data })}\n\n`);

  try {
    // Step 1: Analyze reference video with GPT-4o Vision
    send("analyze", "running", "Extracting style from reference video (GPT-4o Vision)...", 10);
    const styleOut = path.join(ROOT, "templates", `ref_${Date.now()}.json`);
    fs.mkdirSync(path.dirname(styleOut), { recursive: true });
    const { execSync: exec } = require("child_process");
    exec(
      `node "${path.join(SCRIPTS_DIR, "analyze-reference.js")}" "${refPath}" --output "${styleOut}"`,
      { cwd: ROOT, encoding: "utf8", timeout: 300000 }
    );
    const style = JSON.parse(fs.readFileSync(styleOut, "utf8"));
    send("analyze", "done",
      `Style extracted — ${style.colorGrade.preset} grade, ${style.textSegments.length} text patterns`, 28);

    // Step 2: Transcribe raw video with ElevenLabs Scribe
    send("transcribe", "running", "Transcribing raw video with ElevenLabs Scribe...", 35);
    if (!process.env.ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY not set in .env");
    const { transcribe } = require(path.join(SCRIPTS_DIR, "transcribe.js"));
    const transcript = await transcribe(rawPath, lang);
    const transcriptPath = path.join(ASSETS_DIR, `${path.basename(rawPath, path.extname(rawPath))}.transcript.json`);
    send("transcribe", "done", `Transcribed — ${transcript.words.length} words`, 50, { transcriptFile: path.basename(transcriptPath) });

    // Step 3: Claude scene mapping
    send("map", "running", "Claude is mapping reference style to your content...", 58);
    const Anthropic = require("@anthropic-ai/sdk");
    const ant = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });

    // Get raw video duration
    const ffp = require(path.join(ROOT, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffprobe.exe"));
    let rawDuration = 60; // fallback
    try {
      const probeOut = exec(`"${ffp}" -v quiet -print_format json -show_format "${rawPath}"`, { encoding: "utf8" });
      rawDuration = parseFloat(JSON.parse(probeOut).format.duration);
    } catch {}

    const refTexts = style.textSegments.map((s, i) =>
      `[${i+1}] "${s.text}" (${s.timestamp_start}s–${s.timestamp_end}s, style: ${s.style?.fontStyle || "bold"})`
    ).join("\n") || "(no text overlays detected in reference)";

    const transcriptPreview = transcript.words.slice(0, 80).map(w => `${w.word}(${w.start.toFixed(1)}s)`).join(" ");

    const prompt = `You are a video editor AI. A creator wants their raw video to match the style of a reference video.

REFERENCE VIDEO STYLE:
- Color: ${style.colorGrade.warmth} / ${style.colorGrade.brightness} / ${style.colorGrade.saturation}
- Text patterns found:
${refTexts}

RAW VIDEO:
- Duration: ${rawDuration.toFixed(1)}s
- Language: ${lang}
- Transcript (word-level): ${transcriptPreview}

TASK: Create a scene plan (6–10 scenes) for the raw video, matching the reference style.
- Place text overlays at emotionally important moments in the transcript
- Keep text short: 1–4 words per line, max 2 lines
- Match the reference text style (same type of motivational/informational overlay)
- Cover the full ${rawDuration.toFixed(1)}s video

Return ONLY valid JSON:
{
  "scenes": [
    { "start": 0.0, "end": 3.0, "text": null },
    { "start": 3.0, "end": 6.5, "text": "KEY POINT\\nHERE", "textPosition": "center", "textStyle": "accent" }
  ]
}

textPosition options: "center", "upper-third", "lower-third"
textStyle options: "accent", "info", "label", "calm"`;

    const msg = await ant.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 2000,
      messages: [{ role: "user", content: prompt }],
    });

    const jsonMatch = msg.content[0].text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Claude did not return valid JSON scene plan");
    const scenePlan = JSON.parse(jsonMatch[0]);
    const textScenes = scenePlan.scenes.filter(s => s.text);
    send("map", "done", `Scene plan ready — ${textScenes.length} text overlays mapped`, 78);

    // Step 4: Write video.config.js
    send("config", "running", "Writing Remotion studio config...", 85);
    const assetRelPath = path.relative(ROOT, rawPath).replace(/\\/g, "/");

    const configContent = `// Reference Style Transfer — generated by ReelNex
// Reference: ${referenceFilename}
// Raw: ${rawFilename}
// Generated: ${new Date().toISOString().slice(0,19).replace("T"," ")}

export const VIDEO_CONFIG = {
  title: "ReelNex — Reference Style Transfer",
  fps: 30,
  width: 1080,
  height: 1920,
  duration: ${rawDuration.toFixed(1)},
  sourceAudio: "./${assetRelPath}",
  voiceover: null,
  backgroundMusic: null,

  colorGrade: {
    preset: "${style.colorGrade.preset}",
    cssFilter: "${style.colorGrade.cssFilter}",
    ffmpegFilters: "${style.colorGrade.ffmpegFilters}",
  },

  scenes: [
${scenePlan.scenes.map(s => `    { start: ${s.start}, end: ${s.end}, clip: "./${assetRelPath}", text: ${s.text ? JSON.stringify(s.text) : "null"}${s.textPosition ? `, textPosition: "${s.textPosition}", textStyle: "${s.textStyle || "accent"}"` : ""} }`).join(",\n")}
  ],

  overlays: [],
};
`;

    const configPath = path.join(ROOT, "studio", "src", "video.config.js");
    fs.writeFileSync(configPath, configContent, "utf8");

    // Save style + scene plan for reference
    const saveDir = path.join(OUT_DIR, `ref_style_${Date.now()}`);
    fs.mkdirSync(saveDir, { recursive: true });
    fs.writeFileSync(path.join(saveDir, "reference_style.json"), JSON.stringify(style, null, 2));
    fs.writeFileSync(path.join(saveDir, "scene_plan.json"), JSON.stringify(scenePlan, null, 2));
    fs.writeFileSync(path.join(saveDir, "video.config.js"), configContent);
    fs.unlinkSync(styleOut); // cleanup temp style file

    send("config", "done", "Studio config written — Remotion auto-reloads", 95);
    send("done", "done", "Reference style applied! Open Studio to preview.", 100, {
      studioUrl: "http://localhost:3002",
      savedTo: saveDir,
    });

  } catch (err) {
    send("error", "error", err.message, null);
  } finally {
    res.end();
  }
});

// ─── Pricing page ────────────────────────────────────────────────────────────
app.get("/pricing", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "pricing.html"));
});

// ─── History page ─────────────────────────────────────────────────────────────
app.get("/history", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "history.html"));
});

// ─── Billing (Razorpay) ───────────────────────────────────────────────────────
const { mountBillingRoutes } = require(path.join(SCRIPTS_DIR, "billing.js"));
mountBillingRoutes(app);

// ─── Avatar Studio / Prompt-to-Video routes ───────────────────────────────────
// Mounted after the routes above so this app's own /api/jobs (line ~587) keeps
// priority over routes_avatar.js's duplicate — everything else here is unique.
app.use("/api", require("./routes_avatar"));

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🎬 ReelNex Manager → http://localhost:${PORT}`);
  console.log(`   Assets folder: ${ASSETS_DIR}`);
  console.log(`   Remotion Studio: http://localhost:3002\n`);
});

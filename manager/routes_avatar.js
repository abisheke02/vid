/**
 * ReelNex — Avatar & Video Generation Routes
 * Mount in server.js as: app.use('/api', require('./routes_avatar'));
 *
 * Provides endpoints for avatar video generation, prompt-to-video,
 * translation, batch processing, variants, and asset management.
 */

"use strict";

const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const crypto = require("crypto");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

// ─── Paths ───────────────────────────────────────────────────────────────────
const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out");
const SCRIPTS_DIR = path.join(ROOT, "scripts");
const AVATARS_DIR = path.join(ROOT, "ai", "lipsync", "avatars");
const VOICES_DIR = path.join(ROOT, "ai", "tts", "voices");
const JOBS_FILE = path.join(OUT_DIR, "avatar_jobs.json");

// Ensure directories exist
[OUT_DIR, AVATARS_DIR, VOICES_DIR].forEach((d) =>
  fs.mkdirSync(d, { recursive: true })
);

// ─── Video Type Templates ────────────────────────────────────────────────────
const VIDEO_TYPES = [
  { id: "explainer", name: "Explainer", description: "Educational explanation with avatar", defaultDuration: 60 },
  { id: "promo", name: "Promotional", description: "Product/service promotion", defaultDuration: 30 },
  { id: "tutorial", name: "Tutorial", description: "Step-by-step walkthrough", defaultDuration: 90 },
  { id: "testimonial", name: "Testimonial", description: "Customer testimonial style", defaultDuration: 45 },
  { id: "news", name: "News Update", description: "News anchor style delivery", defaultDuration: 60 },
  { id: "story", name: "Story/Narrative", description: "Storytelling format", defaultDuration: 120 },
  { id: "ad", name: "Advertisement", description: "Short-form ad (15-30s)", defaultDuration: 15 },
  { id: "reel", name: "Social Reel", description: "Instagram/YouTube short", defaultDuration: 30 },
  { id: "podcast", name: "Podcast Clip", description: "Podcast highlight clip", defaultDuration: 60 },
  { id: "course", name: "Course Lesson", description: "E-learning module", defaultDuration: 180 },
];

// ─── Job Management ──────────────────────────────────────────────────────────
let avatarJobs = [];
try {
  avatarJobs = JSON.parse(fs.readFileSync(JOBS_FILE, "utf8"));
} catch {}

function saveJobs() {
  try {
    fs.writeFileSync(JOBS_FILE, JSON.stringify(avatarJobs.slice(-500), null, 2));
  } catch (err) {
    console.error("Failed to save jobs:", err.message);
  }
}

function createJob(type, params) {
  const job = {
    id: crypto.randomBytes(8).toString("hex"),
    type,
    params,
    status: "queued",
    progress: 0,
    progressMessage: "Initializing...",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    outputFile: null,
    outputUrl: null,
    error: null,
    logs: [],
  };
  avatarJobs.unshift(job);
  saveJobs();
  return job;
}

function updateJob(jobId, patch) {
  const job = avatarJobs.find((j) => j.id === jobId);
  if (job) {
    Object.assign(job, patch);
    if (patch.status === "completed" || patch.status === "failed") {
      job.finishedAt = new Date().toISOString();
    }
    saveJobs();
  }
  return job;
}

function getJob(jobId) {
  return avatarJobs.find((j) => j.id === jobId) || null;
}

// ─── SSE Progress Tracking ───────────────────────────────────────────────────
const progressListeners = new Map(); // jobId -> Set of response objects

function notifyProgress(jobId, data) {
  const listeners = progressListeners.get(jobId);
  if (listeners) {
    const msg = `data: ${JSON.stringify(data)}\n\n`;
    listeners.forEach((res) => {
      try {
        res.write(msg);
      } catch {}
    });
  }
}

// The UI sends bare filenames (e.g. "demo_man.png"). The pipeline resolves --avatar/--voice
// against the project root, so map a bare name to its real file in the library folder.
function resolveLibraryFile(name, dir) {
  if (!name) return name;
  if (path.isAbsolute(name) || fs.existsSync(path.join(ROOT, name))) return name;
  const inLibrary = path.join(dir, path.basename(name));
  return fs.existsSync(inLibrary) ? inLibrary : name;
}

// ─── Spawn Helper ────────────────────────────────────────────────────────────
function spawnJob(jobId, command, args, options = {}) {
  const job = getJob(jobId);
  if (!job) return;

  updateJob(jobId, { status: "running", progress: 5, progressMessage: "Starting process..." });
  notifyProgress(jobId, { status: "running", progress: 5, message: "Starting process..." });

  const proc = spawn(command, args, {
    cwd: options.cwd || ROOT,
    env: { ...process.env, ...options.env },
    // NOTE: no shell:true -- with shell:true, spawn() concatenates command+args
    // into one string for cmd.exe without quoting them individually, so any
    // path containing a space (this project's own root dir has several) gets
    // split apart mid-argument. Plain spawn() passes args as a real argv array,
    // which Windows handles correctly without manual quoting.
  });

  let stdout = "";
  let stderr = "";

  proc.stdout.on("data", (data) => {
    const line = data.toString().trim();
    stdout += line + "\n";
    job.logs.push(line);

    // Parse progress from output (convention: [PROGRESS:XX] or [XX%])
    const progressMatch = line.match(/\[PROGRESS:(\d+)\]|\[(\d+)%\]/);
    if (progressMatch) {
      const pct = parseInt(progressMatch[1] || progressMatch[2]);
      updateJob(jobId, { progress: pct, progressMessage: line });
      notifyProgress(jobId, { status: "running", progress: pct, message: line });
    } else if (line.length > 0) {
      notifyProgress(jobId, { status: "running", progress: job.progress, message: line });
    }
  });

  proc.stderr.on("data", (data) => {
    const line = data.toString().trim();
    stderr += line + "\n";
    job.logs.push(`[stderr] ${line}`);
  });

  proc.on("close", (code) => {
    if (code === 0) {
      // Try to find output file from stdout
      const outMatch = stdout.match(/OUTPUT_FILE:\s*(.+)/);
      let outputFile = outMatch ? outMatch[1].trim() : null;
      // The pipeline never prints "OUTPUT_FILE:", so every job used to finish with no video link (no Play
      // button). Fall back to the --output path this job was launched with, if that file really exists.
      if (!outputFile) {
        const i = args.indexOf("--output");
        if (i !== -1 && args[i + 1] && fs.existsSync(args[i + 1])) outputFile = args[i + 1];
      }
      const outputUrl = outputFile
        ? `/out/${path.basename(outputFile)}`
        : null;

      updateJob(jobId, {
        status: "completed",
        progress: 100,
        progressMessage: "Done!",
        outputFile,
        outputUrl,
      });
      notifyProgress(jobId, {
        status: "completed",
        progress: 100,
        message: "Done!",
        outputUrl,
      });
    } else {
      updateJob(jobId, {
        status: "failed",
        progress: job.progress,
        progressMessage: `Process exited with code ${code}`,
        error: stderr || `Exit code: ${code}`,
      });
      notifyProgress(jobId, {
        status: "failed",
        progress: job.progress,
        message: `Failed: ${stderr.slice(0, 200)}`,
      });
    }
  });

  proc.on("error", (err) => {
    updateJob(jobId, {
      status: "failed",
      error: err.message,
      progressMessage: `Spawn error: ${err.message}`,
    });
    notifyProgress(jobId, {
      status: "failed",
      progress: 0,
      message: `Error: ${err.message}`,
    });
  });

  return proc;
}

// ─── Multer: Avatar Photos ───────────────────────────────────────────────────
const avatarStorage = multer.diskStorage({
  destination: AVATARS_DIR,
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_.\-]/g, "");
    const unique = `${Date.now()}_${safe}`;
    cb(null, unique);
  },
});
const AVATAR_IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp"];
const AVATAR_VIDEO_EXTS = [".mp4", ".mov", ".m4v", ".webm"];   // short reference clip: real head/body motion
const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [...AVATAR_IMAGE_EXTS, ...AVATAR_VIDEO_EXTS];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) cb(null, true);
    else cb(new Error(`Invalid file type: ${ext}. Allowed: ${allowed.join(", ")}`));
  },
});

// ─── Multer: Voice Samples ───────────────────────────────────────────────────
const voiceStorage = multer.diskStorage({
  destination: VOICES_DIR,
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_.\-]/g, "");
    const unique = `${Date.now()}_${safe}`;
    cb(null, unique);
  },
});
const uploadVoice = multer({
  storage: voiceStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [".wav", ".mp3", ".m4a", ".ogg", ".flac"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) cb(null, true);
    else cb(new Error(`Invalid file type: ${ext}. Allowed: ${allowed.join(", ")}`));
  },
});

// ═══════════════════════════════════════════════════════════════════════════════
// ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════════════

// ─── POST /api/avatar — Generate avatar video ────────────────────────────────
router.post("/avatar", (req, res) => {
  const { script, lang, avatar, voice, background, aspect } = req.body;

  // Validate
  if (!script || !script.trim()) {
    return res.status(400).json({ error: "script is required" });
  }
  if (!lang) {
    return res.status(400).json({ error: "lang is required (ta, en, hi)" });
  }

  const job = createJob("avatar", { script, lang, avatar, voice, background, aspect });

  // Build command args
  const args = [
    path.join(SCRIPTS_DIR, "avatar-pipeline.js"),
    "--script", script,
    "--lang", lang || "ta",
  ];
  if (avatar) args.push("--avatar", resolveLibraryFile(avatar, AVATARS_DIR));
  if (voice) args.push("--voice", resolveLibraryFile(voice, VOICES_DIR));
  if (background) args.push("--background", background);
  if (aspect) args.push("--aspect", aspect);
  args.push("--output", path.join(OUT_DIR, `avatar_${job.id}.mp4`));

  spawnJob(job.id, "node", args);

  res.status(202).json({
    success: true,
    jobId: job.id,
    message: "Avatar generation started",
    statusUrl: `/api/jobs/${job.id}`,
    progressUrl: `/api/progress/${job.id}`,
  });
});

// ─── POST /api/create-video — Full prompt-to-video ───────────────────────────
router.post("/create-video", (req, res) => {
  const { topic, type, lang, duration, avatar, voice, background, aspect } = req.body;

  if (!topic || !topic.trim()) {
    return res.status(400).json({ error: "topic is required" });
  }

  const videoType = type || "explainer";
  const validTypes = VIDEO_TYPES.map((t) => t.id);
  if (!validTypes.includes(videoType)) {
    return res.status(400).json({
      error: `Invalid type. Valid types: ${validTypes.join(", ")}`,
    });
  }

  const job = createJob("create-video", { topic, type: videoType, lang, duration, avatar, voice, background, aspect });

  // Build pipeline command
  const args = [
    path.join(SCRIPTS_DIR, "avatar-pipeline.js"),
    "--script", `[GENERATE_FROM_TOPIC:${topic}]`,
    "--lang", lang || "ta",
    "--type", videoType,
  ];
  if (duration) args.push("--duration", String(duration));
  if (avatar) args.push("--avatar", resolveLibraryFile(avatar, AVATARS_DIR));
  if (voice) args.push("--voice", resolveLibraryFile(voice, VOICES_DIR));
  if (background) args.push("--background", background || "#1B3A5C");
  if (aspect) args.push("--aspect", aspect || "9:16");
  args.push("--output", path.join(OUT_DIR, `video_${job.id}.mp4`));

  spawnJob(job.id, "node", args);

  res.status(202).json({
    success: true,
    jobId: job.id,
    message: "Video creation started",
    statusUrl: `/api/jobs/${job.id}`,
    progressUrl: `/api/progress/${job.id}`,
  });
});

// ─── POST /api/translate — Translate existing video ──────────────────────────
router.post("/translate", (req, res) => {
  const { inputVideo, fromLang, toLang } = req.body;

  if (!inputVideo) {
    return res.status(400).json({ error: "inputVideo is required" });
  }
  if (!fromLang || !toLang) {
    return res.status(400).json({ error: "fromLang and toLang are required" });
  }
  if (fromLang === toLang) {
    return res.status(400).json({ error: "fromLang and toLang must be different" });
  }

  // Resolve input path
  const inputPath = path.isAbsolute(inputVideo)
    ? inputVideo
    : path.join(OUT_DIR, inputVideo);

  if (!fs.existsSync(inputPath)) {
    return res.status(404).json({ error: "Input video not found" });
  }

  const job = createJob("translate", { inputVideo, fromLang, toLang });

  const args = [
    path.join(SCRIPTS_DIR, "avatar-pipeline.js"),
    "--translate",
    "--input", inputPath,
    "--from-lang", fromLang,
    "--to-lang", toLang,
    "--output", path.join(OUT_DIR, `translated_${job.id}_${toLang}.mp4`),
  ];

  spawnJob(job.id, "node", args);

  res.status(202).json({
    success: true,
    jobId: job.id,
    message: `Translation ${fromLang} → ${toLang} started`,
    statusUrl: `/api/jobs/${job.id}`,
    progressUrl: `/api/progress/${job.id}`,
  });
});

// ─── POST /api/batch — Start batch job ───────────────────────────────────────
router.post("/batch", (req, res) => {
  const { jobs } = req.body;

  if (!jobs || !Array.isArray(jobs) || jobs.length === 0) {
    return res.status(400).json({ error: "jobs array is required and must not be empty" });
  }

  if (jobs.length > 20) {
    return res.status(400).json({ error: "Maximum 20 jobs per batch" });
  }

  const batchId = crypto.randomBytes(6).toString("hex");
  const batchJobs = [];

  for (const jobSpec of jobs) {
    const { type, params } = jobSpec;
    if (!type || !params) {
      continue; // skip invalid entries
    }

    const job = createJob(`batch_${type}`, { ...params, batchId });

    // Determine command based on type
    const args = [path.join(SCRIPTS_DIR, "avatar-pipeline.js")];

    switch (type) {
      case "avatar":
        args.push("--script", params.script || "", "--lang", params.lang || "ta");
        if (params.avatar) args.push("--avatar", resolveLibraryFile(params.avatar, AVATARS_DIR));
        if (params.voice) args.push("--voice", resolveLibraryFile(params.voice, VOICES_DIR));
        break;
      case "create-video":
        args.push("--script", `[GENERATE_FROM_TOPIC:${params.topic || ""}]`);
        args.push("--lang", params.lang || "ta", "--type", params.type || "explainer");
        break;
      case "translate":
        args.push("--translate", "--input", params.inputVideo || "");
        args.push("--from-lang", params.fromLang || "ta", "--to-lang", params.toLang || "en");
        break;
      default:
        args.push("--script", params.script || params.topic || "", "--lang", params.lang || "ta");
    }

    args.push("--output", path.join(OUT_DIR, `batch_${batchId}_${job.id}.mp4`));

    // Spawn with slight stagger to avoid resource contention
    setTimeout(() => {
      spawnJob(job.id, "node", args);
    }, batchJobs.length * 2000);

    batchJobs.push({
      jobId: job.id,
      type,
      statusUrl: `/api/jobs/${job.id}`,
      progressUrl: `/api/progress/${job.id}`,
    });
  }

  res.status(202).json({
    success: true,
    batchId,
    totalJobs: batchJobs.length,
    jobs: batchJobs,
    message: `Batch started with ${batchJobs.length} jobs`,
  });
});

// ─── POST /api/variants — Generate A/B variants ─────────────────────────────
router.post("/variants", (req, res) => {
  const { topic, count, type, lang } = req.body;

  if (!topic || !topic.trim()) {
    return res.status(400).json({ error: "topic is required" });
  }

  const variantCount = Math.max(2, Math.min(5, parseInt(count) || 3));
  const videoType = type || "reel";
  const language = lang || "ta";

  const batchId = crypto.randomBytes(6).toString("hex");
  const variantJobs = [];

  for (let i = 0; i < variantCount; i++) {
    const job = createJob("variant", { topic, variantIndex: i + 1, totalVariants: variantCount, type: videoType, lang: language, batchId });

    const args = [
      path.join(SCRIPTS_DIR, "avatar-pipeline.js"),
      "--script", `[GENERATE_VARIANT:${i + 1}:${topic}]`,
      "--lang", language,
      "--type", videoType,
      "--variant", String(i + 1),
      "--output", path.join(OUT_DIR, `variant_${batchId}_v${i + 1}.mp4`),
    ];

    setTimeout(() => {
      spawnJob(job.id, "node", args);
    }, i * 3000);

    variantJobs.push({
      jobId: job.id,
      variant: i + 1,
      statusUrl: `/api/jobs/${job.id}`,
      progressUrl: `/api/progress/${job.id}`,
    });
  }

  res.status(202).json({
    success: true,
    batchId,
    topic,
    variantCount,
    variants: variantJobs,
    message: `${variantCount} variants being generated`,
  });
});

// ─── GET /api/avatar-jobs — List avatar/create-video jobs ────────────────────
// NOTE: server.js registers its own GET /api/jobs (reel-pipeline history) BEFORE this router,
// so "/jobs" below never receives requests. The UI uses /api/avatar-jobs to reach this one.
router.get(["/jobs", "/avatar-jobs"], (req, res) => {
  const { status, type, limit } = req.query;
  let filtered = [...avatarJobs].sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));

  if (status) {
    filtered = filtered.filter((j) => j.status === status);
  }
  if (type) {
    filtered = filtered.filter((j) => j.type === type || j.type.includes(type));
  }

  const max = Math.min(parseInt(limit) || 50, 200);
  res.json({
    total: filtered.length,
    jobs: filtered.slice(0, max).map((j) => ({
      id: j.id,
      type: j.type,
      status: j.status,
      progress: j.progress,
      progressMessage: j.progressMessage,
      startedAt: j.startedAt,
      finishedAt: j.finishedAt,
      outputUrl: j.outputUrl,
      error: j.error,
      label: String((j.params && (j.params.script || j.params.topic)) || "").replace(/\s+/g, " ").slice(0, 80),
    })),
  });
});

// ─── GET /api/avatar-jobs/:id — Get specific job ─────────────────────────────
router.get(["/jobs/:id", "/avatar-jobs/:id"], (req, res) => {
  const job = getJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: "Job not found" });
  }
  res.json(job);
});

// ─── POST /api/upload-avatar — Upload avatar photo ───────────────────────────
router.post("/upload-avatar", uploadAvatar.single("avatar"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const filePath = req.file.path;
  const relativePath = path.relative(ROOT, filePath).replace(/\\/g, "/");

  res.json({
    success: true,
    filename: req.file.filename,
    path: relativePath,
    size: req.file.size,
    message: "Avatar photo uploaded successfully",
  });
});

// ─── GET /api/avatars — List available avatar photos ─────────────────────────
router.get("/avatars", (req, res) => {
  try {
    const files = fs
      .readdirSync(AVATARS_DIR)
      .filter((f) => {
        const ext = path.extname(f).toLowerCase();
        return AVATAR_IMAGE_EXTS.includes(ext) || AVATAR_VIDEO_EXTS.includes(ext);
      })
      .map((f) => {
        const stat = fs.statSync(path.join(AVATARS_DIR, f));
        return {
          filename: f,
          kind: AVATAR_VIDEO_EXTS.includes(path.extname(f).toLowerCase()) ? "video" : "image",
          path: `ai/lipsync/avatars/${f}`,
          url: `/avatars/${f}`,
          size: stat.size,
          modified: stat.mtime,
        };
      })
      .sort((a, b) => new Date(b.modified) - new Date(a.modified));

    res.json({ avatars: files, total: files.length });
  } catch (err) {
    res.json({ avatars: [], total: 0 });
  }
});

// ─── GET /api/voices — List available voice samples ──────────────────────────
router.get("/voices", (req, res) => {
  try {
    const files = fs
      .readdirSync(VOICES_DIR)
      .filter((f) => {
        const ext = path.extname(f).toLowerCase();
        return [".wav", ".mp3", ".m4a", ".ogg", ".flac"].includes(ext);
      })
      .map((f) => {
        const stat = fs.statSync(path.join(VOICES_DIR, f));
        return {
          filename: f,
          path: `ai/tts/voices/${f}`,
          url: `/voices/${f}`,
          size: stat.size,
          modified: stat.mtime,
        };
      })
      .sort((a, b) => new Date(b.modified) - new Date(a.modified));

    res.json({ voices: files, total: files.length });
  } catch (err) {
    res.json({ voices: [], total: 0 });
  }
});

// ─── POST /api/upload-voice — Upload voice sample ────────────────────────────
router.post("/upload-voice", uploadVoice.single("voice"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const filePath = req.file.path;
  const relativePath = path.relative(ROOT, filePath).replace(/\\/g, "/");

  res.json({
    success: true,
    filename: req.file.filename,
    path: relativePath,
    size: req.file.size,
    message: "Voice sample uploaded successfully",
  });
});

// ─── GET /api/video-types — List available video type templates ──────────────
router.get("/video-types", (req, res) => {
  res.json({ types: VIDEO_TYPES });
});

// ─── GET /api/progress/:jobId — SSE endpoint for real-time progress ──────────
router.get("/progress/:jobId", (req, res) => {
  const { jobId } = req.params;
  const job = getJob(jobId);

  if (!job) {
    return res.status(404).json({ error: "Job not found" });
  }

  // SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  // Send current state immediately
  res.write(`data: ${JSON.stringify({
    status: job.status,
    progress: job.progress,
    message: job.progressMessage,
    outputUrl: job.outputUrl,
  })}\n\n`);

  // If job is already done, close
  if (job.status === "completed" || job.status === "failed") {
    res.write(`data: ${JSON.stringify({ status: job.status, progress: job.progress, message: "Job finished", outputUrl: job.outputUrl, error: job.error })}\n\n`);
    return res.end();
  }

  // Register listener
  if (!progressListeners.has(jobId)) {
    progressListeners.set(jobId, new Set());
  }
  progressListeners.get(jobId).add(res);

  // Cleanup on disconnect
  req.on("close", () => {
    const listeners = progressListeners.get(jobId);
    if (listeners) {
      listeners.delete(res);
      if (listeners.size === 0) {
        progressListeners.delete(jobId);
      }
    }
  });

  // Heartbeat to keep connection alive
  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);

  req.on("close", () => clearInterval(heartbeat));
});

// ─── Serve avatar/voice static files ─────────────────────────────────────────
router.use("/avatars-static", express.static(AVATARS_DIR));
router.use("/voices-static", express.static(VOICES_DIR));

module.exports = router;

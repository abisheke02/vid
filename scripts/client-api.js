/**
 * ReelNex Client-Facing REST API Server v2.0
 * Runs on port 3003 — separate from manager (3001) and studio (3002)
 *
 * Provides authenticated API access for external clients.
 * Endpoints: /v1/avatar/generate, /v1/video/create, /v1/tts/generate,
 *            /v1/transcribe, /v1/jobs/:id, /v1/usage
 *
 * Start: node scripts/client-api.js
 */

"use strict";

require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const https = require("https");
const { spawn } = require("child_process");

const apiKeys = require("./api-keys");
const { mountBillingRoutes } = require("./billing");

const app = express();
const PORT = process.env.CLIENT_API_PORT || 3003;
const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out");
const DATA_DIR = path.join(ROOT, "data");
const USAGE_FILE = path.join(DATA_DIR, "usage.json");
const JOBS_FILE = path.join(DATA_DIR, "jobs.json");

// Ensure directories
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

// ─── Load Plan Definitions ───────────────────────────────────────────────────
let plans = {};
try {
  plans = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "plans.json"), "utf8"));
} catch {
  plans = { starter: { rateLimit: 30 }, pro: { rateLimit: 100 }, enterprise: { rateLimit: 500 } };
}

// ─── Usage Tracking ──────────────────────────────────────────────────────────
let usage = {};
try {
  usage = JSON.parse(fs.readFileSync(USAGE_FILE, "utf8"));
} catch {
  usage = {};
}

function saveUsage() {
  try { fs.writeFileSync(USAGE_FILE, JSON.stringify(usage, null, 2)); } catch {}
}

function getClientUsage(clientId) {
  if (!usage[clientId]) {
    usage[clientId] = {
      totalRequests: 0,
      monthlyRequests: 0,
      totalVideos: 0,
      totalAvatars: 0,
      totalTTS: 0,
      totalTranscriptions: 0,
      lastReset: new Date().toISOString(),
      history: [],
    };
  }
  const u = usage[clientId];

  // Monthly reset check
  const lastReset = new Date(u.lastReset);
  const now = new Date();
  if (now.getMonth() !== lastReset.getMonth() || now.getFullYear() !== lastReset.getFullYear()) {
    u.monthlyRequests = 0;
    u.lastReset = now.toISOString();
  }
  return u;
}

function trackUsage(clientId, action, meta = {}) {
  const u = getClientUsage(clientId);
  u.totalRequests++;
  u.monthlyRequests++;

  switch (action) {
    case "video_create": u.totalVideos++; break;
    case "avatar_generate": u.totalAvatars++; break;
    case "tts_generate": u.totalTTS++; break;
    case "transcribe": u.totalTranscriptions++; break;
  }

  u.history.push({ action, meta, timestamp: new Date().toISOString() });
  if (u.history.length > 2000) u.history = u.history.slice(-1000);
  saveUsage();
}

// ─── Rate Limiting (Plan-aware) ──────────────────────────────────────────────
const rateLimits = new Map(); // key -> { count, resetTime }
const RATE_WINDOW = 60 * 1000; // 1 minute

function getPlanRateLimit(planKey) {
  const plan = plans[planKey];
  if (plan && plan.rateLimit) return plan.rateLimit;
  // Defaults per plan tier
  switch (planKey) {
    case "enterprise": return 500;
    case "pro": return 100;
    default: return 30;
  }
}

function checkRateLimit(apiKey, planKey) {
  const limit = getPlanRateLimit(planKey);
  const now = Date.now();
  let entry = rateLimits.get(apiKey);

  if (!entry || now > entry.resetTime) {
    entry = { count: 0, resetTime: now + RATE_WINDOW };
    rateLimits.set(apiKey, entry);
  }

  entry.count++;

  if (entry.count > limit) {
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetIn: Math.ceil((entry.resetTime - now) / 1000),
    };
  }

  return {
    allowed: true,
    limit,
    remaining: limit - entry.count,
    resetIn: Math.ceil((entry.resetTime - now) / 1000),
  };
}

// Periodic cleanup of stale rate-limit entries
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimits) {
    if (now > entry.resetTime + 60000) rateLimits.delete(key);
  }
}, 300000);

// ─── Job Queue ───────────────────────────────────────────────────────────────
let jobs = [];
try { jobs = JSON.parse(fs.readFileSync(JOBS_FILE, "utf8")); } catch { jobs = []; }

function saveJobs() {
  try { fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs.slice(-2000), null, 2)); } catch {}
}

function createJob(clientId, type, params) {
  const job = {
    id: `job_${crypto.randomBytes(12).toString("hex")}`,
    clientId,
    type,         // "video", "avatar", "tts", "transcribe"
    status: "queued",
    progress: 0,
    params,
    result: null,
    error: null,
    webhookUrl: params.webhookUrl || null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
  };
  jobs.unshift(job);
  saveJobs();
  return job;
}

function updateJob(jobId, patch) {
  const job = jobs.find((j) => j.id === jobId);
  if (!job) return null;
  Object.assign(job, patch);
  if (patch.status === "processing" && !job.startedAt) {
    job.startedAt = new Date().toISOString();
  }
  if (patch.status === "completed" || patch.status === "failed") {
    job.completedAt = new Date().toISOString();
    // Fire webhook if configured
    if (job.webhookUrl) {
      fireWebhook(job.webhookUrl, {
        event: `job.${patch.status}`,
        job: sanitizeJob(job),
      });
    }
  }
  saveJobs();
  return job;
}

function getJob(jobId) {
  return jobs.find((j) => j.id === jobId) || null;
}

function sanitizeJob(job) {
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    progress: job.progress,
    result: job.result,
    error: job.error,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
  };
}

// ─── Webhook Delivery ────────────────────────────────────────────────────────
function fireWebhook(url, payload) {
  try {
    const body = JSON.stringify(payload);
    const signature = crypto
      .createHmac("sha256", process.env.WEBHOOK_SECRET || "reelnex_wh_secret")
      .update(body)
      .digest("hex");

    const parsed = new URL(url);
    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        "X-ReelNex-Signature": signature,
        "X-ReelNex-Event": payload.event,
      },
    };

    const transport = parsed.protocol === "https:" ? https : require("http");
    const req = transport.request(options, (res) => {
      console.log(`[Webhook] Delivered ${payload.event} to ${url} → ${res.statusCode}`);
    });
    req.on("error", (err) => {
      console.error(`[Webhook] Failed delivery to ${url}: ${err.message}`);
    });
    req.write(body);
    req.end();
  } catch (err) {
    console.error(`[Webhook] Error: ${err.message}`);
  }
}

// ─── Processing Pipelines ────────────────────────────────────────────────────

function processAvatarGeneration(jobId, params) {
  updateJob(jobId, { status: "processing" });
  const outputFile = path.join(OUT_DIR, `avatar_${jobId}.mp4`);

  const args = [
    path.join(ROOT, "scripts", "avatar-pipeline.js"),
    "--script", params.script || "",
    "--lang", params.lang || "en",
    "--avatar", params.avatar || "default",
  ];
  if (params.voice) args.push("--voice", params.voice);
  if (params.duration) args.push("--duration", String(params.duration));
  if (params.resolution) args.push("--resolution", params.resolution);
  if (params.background) args.push("--background", params.background);
  args.push("--output", outputFile);

  runPipeline(jobId, args, outputFile, "avatar");
}

function processVideoCreate(jobId, params) {
  updateJob(jobId, { status: "processing" });
  const outputFile = path.join(OUT_DIR, `video_${jobId}.mp4`);

  const args = [
    path.join(ROOT, "scripts", "avatar-pipeline.js"),
    "--script", params.topic ? `[GENERATE_FROM_TOPIC:${params.topic}]` : params.script || "",
    "--lang", params.lang || "ta",
    "--type", params.type || "reel",
  ];
  if (params.duration) args.push("--duration", String(params.duration));
  if (params.avatar) args.push("--avatar", params.avatar);
  if (params.voice) args.push("--voice", params.voice);
  if (params.music) args.push("--music", params.music);
  if (params.subtitles !== false) args.push("--subtitles");
  args.push("--output", outputFile);

  runPipeline(jobId, args, outputFile, "video");
}

function processTTSGeneration(jobId, params) {
  updateJob(jobId, { status: "processing" });
  const outputFile = path.join(OUT_DIR, `tts_${jobId}.mp3`);

  const args = [
    path.join(ROOT, "scripts", "tts-engine.js"),
    "--text", params.text,
    "--lang", params.lang || "en",
    "--voice", params.voice || "default",
  ];
  if (params.speed) args.push("--speed", String(params.speed));
  if (params.pitch) args.push("--pitch", String(params.pitch));
  if (params.format) args.push("--format", params.format);
  args.push("--output", outputFile);

  runPipeline(jobId, args, outputFile, "tts");
}

function processTranscription(jobId, params) {
  updateJob(jobId, { status: "processing" });
  const outputFile = path.join(OUT_DIR, `transcript_${jobId}.json`);

  const args = [
    path.join(ROOT, "scripts", "transcribe-engine.js"),
    "--input", params.audioUrl || params.filePath,
    "--lang", params.lang || "auto",
  ];
  if (params.timestamps) args.push("--timestamps");
  if (params.speakerLabels) args.push("--speaker-labels");
  args.push("--output", outputFile);

  runPipeline(jobId, args, outputFile, "transcription");
}

function runPipeline(jobId, args, outputFile, type) {
  const proc = spawn("node", args, { cwd: ROOT, shell: true });
  let stdout = "";
  let stderr = "";

  proc.stdout.on("data", (data) => {
    stdout += data.toString();
    const match = data.toString().match(/\[PROGRESS:(\d+)\]|\[(\d+)%\]/);
    if (match) {
      const pct = parseInt(match[1] || match[2]);
      updateJob(jobId, { progress: pct });
    }
  });

  proc.stderr.on("data", (data) => {
    stderr += data.toString();
  });

  proc.on("close", (code) => {
    if (code === 0 && fs.existsSync(outputFile)) {
      const filename = path.basename(outputFile);
      const result = {
        file: filename,
        downloadUrl: `/v1/downloads/${filename}`,
        size: fs.statSync(outputFile).size,
      };

      // For transcription, include parsed content
      if (type === "transcription") {
        try {
          result.transcript = JSON.parse(fs.readFileSync(outputFile, "utf8"));
        } catch {}
      }

      updateJob(jobId, {
        status: "completed",
        progress: 100,
        result,
      });
    } else {
      updateJob(jobId, {
        status: "failed",
        error: stderr || `Processing failed with exit code ${code}`,
      });
    }
  });

  proc.on("error", (err) => {
    updateJob(jobId, { status: "failed", error: err.message });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// MIDDLEWARE
// ═══════════════════════════════════════════════════════════════════════════════

app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-API-Key", "Authorization"],
}));

// Parse JSON for all routes except raw webhook
app.use((req, res, next) => {
  if (req.path === "/v1/webhooks/razorpay") return next();
  express.json({ limit: "50mb" })(req, res, next);
});

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (req.path !== "/v1/health") {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} → ${res.statusCode} (${duration}ms)`);
    }
  });
  next();
});

// Serve output files with auth
app.use("/v1/downloads", express.static(OUT_DIR, { maxAge: "1h" }));

// ─── Authentication Middleware ───────────────────────────────────────────────
function authenticate(req, res, next) {
  const key = req.headers["x-api-key"] || req.query.api_key;

  if (!key) {
    return res.status(401).json({
      error: "unauthorized",
      message: "Missing API key. Provide X-API-Key header or api_key query parameter.",
      docs: "https://docs.reelnex.com/auth",
    });
  }

  const keyData = apiKeys.validate(key);
  if (!keyData) {
    return res.status(403).json({
      error: "forbidden",
      message: "Invalid or revoked API key.",
    });
  }

  // Plan-aware rate limiting
  const rateResult = checkRateLimit(key, keyData.plan);
  res.setHeader("X-RateLimit-Limit", rateResult.limit);
  res.setHeader("X-RateLimit-Remaining", rateResult.remaining);
  res.setHeader("X-RateLimit-Reset", rateResult.resetIn);

  if (!rateResult.allowed) {
    return res.status(429).json({
      error: "rate_limit_exceeded",
      message: `Rate limit exceeded (${rateResult.limit}/min for ${keyData.plan} plan). Retry in ${rateResult.resetIn}s.`,
      retryAfter: rateResult.resetIn,
      limit: rateResult.limit,
    });
  }

  // Check monthly quota
  const u = getClientUsage(keyData.clientId);
  const planDef = plans[keyData.plan] || {};
  if (planDef.monthlyRequestLimit && planDef.monthlyRequestLimit > 0) {
    if (u.monthlyRequests >= planDef.monthlyRequestLimit) {
      return res.status(429).json({
        error: "quota_exceeded",
        message: `Monthly quota exhausted (${planDef.monthlyRequestLimit} requests). Upgrade your plan.`,
        currentUsage: u.monthlyRequests,
        limit: planDef.monthlyRequestLimit,
      });
    }
  }

  req.client = keyData;
  req.apiKey = key;
  next();
}

// Admin auth middleware
function adminAuth(req, res, next) {
  const adminSecret = process.env.ADMIN_SECRET || "reelnex_admin_2024";
  const authHeader = req.headers.authorization;

  if (!authHeader || authHeader !== `Bearer ${adminSecret}`) {
    return res.status(403).json({ error: "forbidden", message: "Invalid admin credentials." });
  }
  next();
}

// ═══════════════════════════════════════════════════════════════════════════════
// PUBLIC ROUTES (no auth)
// ═══════════════════════════════════════════════════════════════════════════════

// Health check
app.get("/v1/health", (req, res) => {
  res.json({
    status: "ok",
    version: "2.0.0",
    service: "ReelNex Client API",
    timestamp: new Date().toISOString(),
    endpoints: [
      "POST /v1/avatar/generate",
      "POST /v1/video/create",
      "POST /v1/tts/generate",
      "POST /v1/transcribe",
      "GET  /v1/jobs/:id",
      "GET  /v1/usage",
    ],
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// AUTHENTICATED API ROUTES
// ═══════════════════════════════════════════════════════════════════════════════

// ─── POST /v1/avatar/generate ────────────────────────────────────────────────
// Generate AI avatar video from script
app.post("/v1/avatar/generate", authenticate, (req, res) => {
  const { script, avatar, voice, lang, duration, resolution, background, webhookUrl } = req.body;

  if (!script || typeof script !== "string" || script.trim().length === 0) {
    return res.status(400).json({
      error: "validation_error",
      message: "'script' is required and must be a non-empty string.",
      field: "script",
    });
  }

  if (script.length > 10000) {
    return res.status(400).json({
      error: "validation_error",
      message: "Script exceeds maximum length of 10,000 characters.",
      field: "script",
    });
  }

  if (duration && (duration < 5 || duration > 600)) {
    return res.status(400).json({
      error: "validation_error",
      message: "Duration must be between 5 and 600 seconds.",
      field: "duration",
    });
  }

  const validResolutions = ["720p", "1080p", "4k"];
  if (resolution && !validResolutions.includes(resolution)) {
    return res.status(400).json({
      error: "validation_error",
      message: `Invalid resolution. Valid: ${validResolutions.join(", ")}`,
      field: "resolution",
    });
  }

  const job = createJob(req.client.clientId, "avatar", {
    script, avatar, voice, lang, duration, resolution, background, webhookUrl,
  });
  trackUsage(req.client.clientId, "avatar_generate", { jobId: job.id });

  // Start async processing
  setImmediate(() => processAvatarGeneration(job.id, job.params));

  res.status(202).json({
    success: true,
    jobId: job.id,
    status: "queued",
    message: "Avatar generation queued. Poll GET /v1/jobs/:id for status.",
    estimatedTime: duration ? `${Math.ceil(duration * 1.5)}s` : "60-120s",
  });
});

// ─── POST /v1/video/create ───────────────────────────────────────────────────
// Create full video (topic-based or script-based)
app.post("/v1/video/create", authenticate, (req, res) => {
  const { topic, script, type, lang, duration, avatar, voice, music, subtitles, webhookUrl } = req.body;

  if (!topic && !script) {
    return res.status(400).json({
      error: "validation_error",
      message: "Either 'topic' or 'script' is required.",
    });
  }

  const validTypes = [
    "explainer", "promo", "tutorial", "testimonial",
    "news", "story", "ad", "reel", "podcast", "course",
  ];
  if (type && !validTypes.includes(type)) {
    return res.status(400).json({
      error: "validation_error",
      message: `Invalid type. Valid: ${validTypes.join(", ")}`,
      field: "type",
    });
  }

  if (duration && (duration < 5 || duration > 600)) {
    return res.status(400).json({
      error: "validation_error",
      message: "Duration must be between 5 and 600 seconds.",
      field: "duration",
    });
  }

  const validLangs = ["en", "ta", "hi", "te", "ml", "kn", "bn", "mr", "gu", "pa", "auto"];
  if (lang && !validLangs.includes(lang)) {
    return res.status(400).json({
      error: "validation_error",
      message: `Invalid language. Valid: ${validLangs.join(", ")}`,
      field: "lang",
    });
  }

  const job = createJob(req.client.clientId, "video", {
    topic, script, type, lang, duration, avatar, voice, music, subtitles, webhookUrl,
  });
  trackUsage(req.client.clientId, "video_create", { jobId: job.id });

  setImmediate(() => processVideoCreate(job.id, job.params));

  res.status(202).json({
    success: true,
    jobId: job.id,
    status: "queued",
    message: "Video creation queued. Poll GET /v1/jobs/:id for status.",
    estimatedTime: duration ? `${Math.ceil(duration * 2)}s` : "120-300s",
  });
});

// ─── POST /v1/tts/generate ───────────────────────────────────────────────────
// Text-to-speech generation
app.post("/v1/tts/generate", authenticate, (req, res) => {
  const { text, voice, lang, speed, pitch, format, webhookUrl } = req.body;

  if (!text || typeof text !== "string" || text.trim().length === 0) {
    return res.status(400).json({
      error: "validation_error",
      message: "'text' is required and must be a non-empty string.",
      field: "text",
    });
  }

  if (text.length > 5000) {
    return res.status(400).json({
      error: "validation_error",
      message: "Text exceeds maximum length of 5,000 characters.",
      field: "text",
    });
  }

  if (speed && (speed < 0.5 || speed > 3.0)) {
    return res.status(400).json({
      error: "validation_error",
      message: "Speed must be between 0.5 and 3.0.",
      field: "speed",
    });
  }

  if (pitch && (pitch < 0.5 || pitch > 2.0)) {
    return res.status(400).json({
      error: "validation_error",
      message: "Pitch must be between 0.5 and 2.0.",
      field: "pitch",
    });
  }

  const validFormats = ["mp3", "wav", "ogg", "flac"];
  if (format && !validFormats.includes(format)) {
    return res.status(400).json({
      error: "validation_error",
      message: `Invalid format. Valid: ${validFormats.join(", ")}`,
      field: "format",
    });
  }

  const job = createJob(req.client.clientId, "tts", {
    text, voice, lang, speed, pitch, format, webhookUrl,
  });
  trackUsage(req.client.clientId, "tts_generate", { jobId: job.id });

  setImmediate(() => processTTSGeneration(job.id, job.params));

  res.status(202).json({
    success: true,
    jobId: job.id,
    status: "queued",
    message: "TTS generation queued. Poll GET /v1/jobs/:id for status.",
    estimatedTime: "10-30s",
  });
});

// ─── POST /v1/transcribe ─────────────────────────────────────────────────────
// Audio/video transcription
app.post("/v1/transcribe", authenticate, (req, res) => {
  const { audioUrl, filePath, lang, timestamps, speakerLabels, webhookUrl } = req.body;

  if (!audioUrl && !filePath) {
    return res.status(400).json({
      error: "validation_error",
      message: "Either 'audioUrl' or 'filePath' is required.",
    });
  }

  if (audioUrl && !audioUrl.match(/^https?:\/\/.+/)) {
    return res.status(400).json({
      error: "validation_error",
      message: "'audioUrl' must be a valid HTTP(S) URL.",
      field: "audioUrl",
    });
  }

  const job = createJob(req.client.clientId, "transcribe", {
    audioUrl, filePath, lang, timestamps, speakerLabels, webhookUrl,
  });
  trackUsage(req.client.clientId, "transcribe", { jobId: job.id });

  setImmediate(() => processTranscription(job.id, job.params));

  res.status(202).json({
    success: true,
    jobId: job.id,
    status: "queued",
    message: "Transcription queued. Poll GET /v1/jobs/:id for status.",
    estimatedTime: "30-120s",
  });
});

// ─── GET /v1/jobs/:id ────────────────────────────────────────────────────────
// Get job status by ID
app.get("/v1/jobs/:id", authenticate, (req, res) => {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({
      error: "not_found",
      message: `Job '${req.params.id}' not found.`,
    });
  }

  // Ensure client can only see their own jobs
  if (job.clientId !== req.client.clientId) {
    return res.status(404).json({
      error: "not_found",
      message: `Job '${req.params.id}' not found.`,
    });
  }

  const response = {
    id: job.id,
    type: job.type,
    status: job.status,
    progress: job.progress,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
  };

  if (job.status === "completed" && job.result) {
    response.result = { ...job.result };
    if (response.result.downloadUrl) {
      response.result.downloadUrl = `${req.protocol}://${req.get("host")}${response.result.downloadUrl}`;
    }
  }

  if (job.status === "failed") {
    response.error = job.error;
  }

  res.json(response);
});

// ─── GET /v1/jobs ────────────────────────────────────────────────────────────
// List all jobs for authenticated client
app.get("/v1/jobs", authenticate, (req, res) => {
  const { status, type, limit, offset } = req.query;
  let filtered = jobs.filter((j) => j.clientId === req.client.clientId);

  if (status) filtered = filtered.filter((j) => j.status === status);
  if (type) filtered = filtered.filter((j) => j.type === type);

  const max = Math.min(parseInt(limit) || 20, 100);
  const skip = parseInt(offset) || 0;
  const page = filtered.slice(skip, skip + max);

  res.json({
    total: filtered.length,
    limit: max,
    offset: skip,
    jobs: page.map((j) => ({
      id: j.id,
      type: j.type,
      status: j.status,
      progress: j.progress,
      createdAt: j.createdAt,
      completedAt: j.completedAt,
      result: j.status === "completed" ? j.result : undefined,
      error: j.status === "failed" ? j.error : undefined,
    })),
  });
});

// ─── GET /v1/usage ───────────────────────────────────────────────────────────
// Get usage statistics for authenticated client
app.get("/v1/usage", authenticate, (req, res) => {
  const u = getClientUsage(req.client.clientId);
  const planDef = plans[req.client.plan] || {};

  res.json({
    clientId: req.client.clientId,
    plan: req.client.plan,
    billing: {
      monthlyPrice: planDef.price ? `₹${planDef.price}` : null,
      currentPeriodStart: u.lastReset,
    },
    usage: {
      totalRequests: u.totalRequests,
      monthlyRequests: u.monthlyRequests,
      monthlyLimit: planDef.monthlyRequestLimit || null,
      totalVideos: u.totalVideos,
      totalAvatars: u.totalAvatars,
      totalTTS: u.totalTTS,
      totalTranscriptions: u.totalTranscriptions,
    },
    limits: {
      rateLimit: `${getPlanRateLimit(req.client.plan)}/min`,
      videoLimit: planDef.videoLimit || null,
      maxDuration: planDef.maxDuration || 300,
      maxResolution: planDef.maxResolution || "1080p",
    },
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN ROUTES
// ═══════════════════════════════════════════════════════════════════════════════

// Generate new API key
app.post("/v1/admin/keys", adminAuth, (req, res) => {
  const { clientId, name, email, plan } = req.body;

  if (!clientId || !name || !email) {
    return res.status(400).json({
      error: "validation_error",
      message: "Fields 'clientId', 'name', and 'email' are required.",
    });
  }

  const validPlans = Object.keys(plans);
  if (plan && !validPlans.includes(plan)) {
    return res.status(400).json({
      error: "validation_error",
      message: `Invalid plan. Valid: ${validPlans.join(", ")}`,
    });
  }

  const result = apiKeys.generate(clientId, { name, email, plan: plan || "starter" });
  res.status(201).json(result);
});

// List all API keys
app.get("/v1/admin/keys", adminAuth, (req, res) => {
  const allKeys = apiKeys.listAll();
  res.json({ total: allKeys.length, keys: allKeys });
});

// Revoke API key
app.delete("/v1/admin/keys/:key", adminAuth, (req, res) => {
  const success = apiKeys.revoke(req.params.key);
  if (!success) {
    return res.status(404).json({ error: "not_found", message: "API key not found." });
  }
  res.json({ revoked: true, key: req.params.key });
});

// Get client usage (admin)
app.get("/v1/admin/usage/:clientId", adminAuth, (req, res) => {
  const u = usage[req.params.clientId];
  if (!u) {
    return res.status(404).json({ error: "not_found", message: "Client not found." });
  }
  res.json({ clientId: req.params.clientId, ...u });
});

// ═══════════════════════════════════════════════════════════════════════════════
// RAZORPAY WEBHOOK
// ═══════════════════════════════════════════════════════════════════════════════

app.post("/v1/webhooks/razorpay", express.raw({ type: "application/json" }), (req, res) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[Webhook] RAZORPAY_WEBHOOK_SECRET not configured");
    return res.status(500).json({ error: "Webhook secret not configured" });
  }

  // Verify signature
  const signature = req.headers["x-razorpay-signature"];
  if (!signature) {
    return res.status(400).json({ error: "Missing signature header" });
  }

  const body = typeof req.body === "string" ? req.body : req.body.toString("utf8");
  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(body)
    .digest("hex");

  if (signature !== expectedSignature) {
    console.error("[Webhook] Signature mismatch");
    return res.status(400).json({ error: "Invalid signature" });
  }

  const event = JSON.parse(body);
  const eventType = event.event;
  console.log(`[Webhook] Received: ${eventType}`);

  switch (eventType) {
    case "payment.captured": {
      const payment = event.payload.payment.entity;
      console.log(`[Webhook] Payment captured: ${payment.id} — ₹${payment.amount / 100}`);
      const clientId = payment.notes?.clientId;
      const plan = payment.notes?.plan;
      if (clientId && plan) {
        apiKeys.updatePlan(clientId, plan);
        console.log(`[Webhook] Upgraded ${clientId} to ${plan}`);
      }
      break;
    }
    case "subscription.activated": {
      const sub = event.payload.subscription.entity;
      const clientId = sub.notes?.clientId;
      const plan = sub.notes?.plan;
      console.log(`[Webhook] Subscription activated: ${sub.id} for ${clientId}`);
      if (clientId && plan) {
        apiKeys.updatePlan(clientId, plan);
      }
      break;
    }
    case "subscription.halted":
    case "subscription.cancelled": {
      const sub = event.payload.subscription.entity;
      const clientId = sub.notes?.clientId;
      console.log(`[Webhook] Subscription ${eventType.split(".")[1]}: ${sub.id}`);
      if (clientId) {
        apiKeys.updatePlan(clientId, "starter");
      }
      break;
    }
    case "payment.failed": {
      const payment = event.payload.payment.entity;
      console.log(`[Webhook] Payment failed: ${payment.id} — ${payment.error_description}`);
      break;
    }
    default:
      console.log(`[Webhook] Unhandled event: ${eventType}`);
  }

  res.json({ status: "ok", event: eventType });
});

// ═══════════════════════════════════════════════════════════════════════════════
// BILLING ROUTES (mount from billing module)
// ═══════════════════════════════════════════════════════════════════════════════
mountBillingRoutes(app);

// ═══════════════════════════════════════════════════════════════════════════════
// ERROR HANDLING
// ═══════════════════════════════════════════════════════════════════════════════

// Global error handler
app.use((err, req, res, next) => {
  console.error(`[API Error] ${req.method} ${req.path}:`, err.message);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    error: "internal_error",
    message: process.env.NODE_ENV === "production"
      ? "An internal error occurred. Please try again."
      : err.message,
    ...(process.env.NODE_ENV !== "production" && { stack: err.stack }),
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: "not_found",
    message: `Endpoint ${req.method} ${req.path} not found.`,
    hint: "See GET /v1/health for available endpoints.",
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// START SERVER
// ═══════════════════════════════════════════════════════════════════════════════

const server = app.listen(PORT, () => {
  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`  ReelNex Client API — v2.0.0`);
  console.log(`  Listening on http://localhost:${PORT}`);
  console.log(`  ─────────────────────────────────────────────────────`);
  console.log(`  Endpoints:`);
  console.log(`    POST /v1/avatar/generate  — AI avatar video`);
  console.log(`    POST /v1/video/create     — Full video production`);
  console.log(`    POST /v1/tts/generate     — Text-to-speech`);
  console.log(`    POST /v1/transcribe       — Audio transcription`);
  console.log(`    GET  /v1/jobs/:id         — Job status`);
  console.log(`    GET  /v1/jobs             — List jobs`);
  console.log(`    GET  /v1/usage            — Usage statistics`);
  console.log(`  ─────────────────────────────────────────────────────`);
  console.log(`  API Keys: ${apiKeys.count()} registered`);
  console.log(`  Plans: ${Object.keys(plans).join(", ")}`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`);
});

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("[API] SIGTERM received, shutting down...");
  server.close(() => {
    saveJobs();
    saveUsage();
    process.exit(0);
  });
});

process.on("SIGINT", () => {
  console.log("[API] SIGINT received, shutting down...");
  server.close(() => {
    saveJobs();
    saveUsage();
    process.exit(0);
  });
});

module.exports = app;

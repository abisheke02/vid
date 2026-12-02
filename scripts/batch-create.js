/**
 * batch-create.js — ReelNex Batch Video Generator
 * =================================================
 * Queue up to 20 video creation jobs with concurrency control.
 * Reads a JSON config file and processes jobs with bounded parallelism,
 * progress tracking, retry logic, and comprehensive reporting.
 *
 * Usage:
 *   node scripts/batch-create.js --config batch.json --concurrency 3
 *   node scripts/batch-create.js --config jobs/campaign.json --concurrency 5
 *   node scripts/batch-create.js --config batch.json --concurrency 1 --dry-run
 *
 * Options:
 *   --config <file>      JSON config with job definitions (required)
 *   --concurrency <n>    Max parallel jobs (default: 3, max: 5)
 *   --output-dir <dir>   Override output directory for all jobs
 *   --retry <n>          Retry failed jobs N times (default: 2)
 *   --dry-run            Validate config without running
 *   --continue-on-error  Don't abort batch on job failure (default: true)
 *   --priority           Process jobs by priority field (high → low)
 *   --help               Show this help
 *
 * Config File Format (batch.json):
 * {
 *   "name": "Campaign Batch",
 *   "description": "Weekly content batch",
 *   "defaults": { "lang": "ta", "type": "content_reel", "avatar": "..." },
 *   "jobs": [
 *     { "topic": "...", "type": "...", "lang": "...", "priority": "high" },
 *     { "topic": "...", "duration": 30 },
 *     ...
 *   ]
 * }
 */

"use strict";
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { EventEmitter } = require("events");

// ─── Constants ─────────────────────────────────────────────────────────────────
const ROOT = path.join(__dirname, "..");
const CREATE_VIDEO_SCRIPT = path.join(__dirname, "create-video.js");
const OUT_DIR = path.join(ROOT, "out");

const MAX_JOBS = 20;
const MAX_CONCURRENCY = 5;
const DEFAULT_CONCURRENCY = 3;
const DEFAULT_RETRIES = 2;

const JOB_STATUS = {
  PENDING: "pending",
  QUEUED: "queued",
  RUNNING: "running",
  SUCCESS: "success",
  FAILED: "failed",
  RETRYING: "retrying",
  SKIPPED: "skipped",
};

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };

// ─── CLI Parsing ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h") || args.length === 0) {
  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║            ReelNex — Batch Video Generator                           ║
╚═══════════════════════════════════════════════════════════════════════╝

  Queue up to ${MAX_JOBS} video creation jobs with concurrency control.
  Smart job queue with retry, priority ordering, and live progress.

USAGE:
  node scripts/batch-create.js --config batch.json --concurrency 3

REQUIRED:
  --config <file>        JSON config file with job specifications

OPTIONS:
  --concurrency <n>      Max concurrent jobs (default: ${DEFAULT_CONCURRENCY}, max: ${MAX_CONCURRENCY})
  --output-dir <dir>     Override output directory
  --retry <n>            Max retries per failed job (default: ${DEFAULT_RETRIES})
  --dry-run              Validate config only, don't execute
  --continue-on-error    Skip failed jobs (default behavior)
  --priority             Sort jobs by priority field before execution
  --help                 Show this help

CONFIG FILE FORMAT (batch.json):
  {
    "name": "My Video Batch",
    "description": "Optional description",
    "defaults": {
      "type": "content_reel",
      "lang": "ta",
      "duration": 30,
      "avatar": "ai/lipsync/avatars/male.png"
    },
    "jobs": [
      {
        "topic": "Shooting sports benefits",
        "type": "content_reel",
        "lang": "ta",
        "priority": "high"
      },
      {
        "topic": "GTRC Academy introduction",
        "type": "professional",
        "lang": "en",
        "duration": 120,
        "priority": "medium"
      },
      {
        "topic": "Summer sale announcement",
        "type": "ad_campaign",
        "priority": "low"
      }
    ]
  }

JOB FIELDS:
  topic         (required) Video topic/subject
  type          Template: content_reel, professional, motivation, ad_campaign, podcast_clip
  lang          Language code: ta, en, hi, te, ml, etc.
  duration      Target duration in seconds
  avatar        Avatar image path
  voice         Voice sample path
  output        Custom output filename
  priority      Execution priority: high, medium, low

EXAMPLES:
  node scripts/batch-create.js --config batch.json --concurrency 3
  node scripts/batch-create.js --config jobs/week1.json --concurrency 5 --retry 3
  node scripts/batch-create.js --config batch.json --dry-run
  node scripts/batch-create.js --config batch.json --concurrency 2 --priority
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
const configFile = getArg("--config", null);
const concurrency = Math.min(Math.max(parseInt(getArg("--concurrency", String(DEFAULT_CONCURRENCY)), 10), 1), MAX_CONCURRENCY);
const outputDir = getArg("--output-dir", null);
const maxRetries = parseInt(getArg("--retry", String(DEFAULT_RETRIES)), 10);
const dryRun = hasFlag("--dry-run");
const sortByPriority = hasFlag("--priority");

if (!configFile) {
  console.error("ERROR: --config <file> is required");
  process.exit(1);
}

// ─── Load & Validate Config ────────────────────────────────────────────────────
const configPath = path.resolve(configFile);
if (!fs.existsSync(configPath)) {
  console.error(`ERROR: Config file not found: ${configPath}`);
  process.exit(1);
}

let batchConfig;
try {
  batchConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
} catch (err) {
  console.error(`ERROR: Invalid JSON in config file: ${err.message}`);
  process.exit(1);
}

if (!batchConfig.jobs || !Array.isArray(batchConfig.jobs) || batchConfig.jobs.length === 0) {
  console.error("ERROR: Config must contain a non-empty 'jobs' array");
  process.exit(1);
}

if (batchConfig.jobs.length > MAX_JOBS) {
  console.error(`ERROR: Maximum ${MAX_JOBS} jobs allowed, got ${batchConfig.jobs.length}`);
  process.exit(1);
}

const defaults = batchConfig.defaults || {};

// ─── Utilities ─────────────────────────────────────────────────────────────────
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Job Queue ─────────────────────────────────────────────────────────────────
class JobQueue extends EventEmitter {
  constructor(maxConcurrency, maxRetries) {
    super();
    this.maxConcurrency = maxConcurrency;
    this.maxRetries = maxRetries;
    this.running = 0;
    this.queue = [];
    this.results = [];
    this.completedCount = 0;
    this.totalJobs = 0;
    this.startTime = null;
  }

  addJob(job) {
    job.status = JOB_STATUS.QUEUED;
    job.attempts = 0;
    job.errors = [];
    this.queue.push(job);
    this.totalJobs++;
  }

  async start() {
    this.startTime = Date.now();
    this.results = new Array(this.totalJobs).fill(null);

    // Sort by priority if configured
    if (sortByPriority) {
      this.queue.sort((a, b) => {
        const pa = PRIORITY_ORDER[a.priority] ?? 1;
        const pb = PRIORITY_ORDER[b.priority] ?? 1;
        return pa - pb;
      });
    }

    return new Promise((resolve) => {
      this._resolve = resolve;
      this._processQueue();
    });
  }

  _processQueue() {
    while (this.running < this.maxConcurrency && this.queue.length > 0) {
      const job = this.queue.shift();
      this.running++;
      this._executeJob(job);
    }

    // Check if all done
    if (this.running === 0 && this.queue.length === 0) {
      this._resolve(this.results);
    }
  }

  async _executeJob(job) {
    job.status = JOB_STATUS.RUNNING;
    job.attempts++;
    job.startedAt = Date.now();

    this.emit("jobStart", job);

    try {
      const result = await this._runCreateVideo(job);
      job.status = JOB_STATUS.SUCCESS;
      job.elapsed = (Date.now() - job.startedAt) / 1000;
      job.output = result.output;
      this.results[job.index] = { ...job, result };
      this.completedCount++;
      this.emit("jobComplete", job);
    } catch (err) {
      job.errors.push(err.message || String(err));

      if (job.attempts < this.maxRetries) {
        job.status = JOB_STATUS.RETRYING;
        this.emit("jobRetry", job);
        // Exponential backoff
        await sleep(2000 * job.attempts);
        this.queue.unshift(job); // Re-add to front of queue
      } else {
        job.status = JOB_STATUS.FAILED;
        job.elapsed = (Date.now() - job.startedAt) / 1000;
        this.results[job.index] = { ...job, error: job.errors.join("; ") };
        this.completedCount++;
        this.emit("jobFailed", job);
      }
    }

    this.running--;
    this._processQueue();
  }

  _runCreateVideo(job) {
    return new Promise((resolve, reject) => {
      const jobArgs = [
        CREATE_VIDEO_SCRIPT,
        "--topic", job.topic,
        "--type", job.type,
        "--lang", job.lang,
      ];

      if (job.duration) jobArgs.push("--duration", String(job.duration));
      if (job.avatar) jobArgs.push("--avatar", job.avatar);
      if (job.voice) jobArgs.push("--voice", job.voice);
      jobArgs.push("--output", job.outputPath);

      const proc = spawn("node", jobArgs, {
        cwd: ROOT,
        env: process.env,
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";

      proc.stdout.on("data", (data) => {
        stdout += data.toString();
        // Forward key progress lines
        const lines = data.toString().split("\n");
        for (const line of lines) {
          if (line.includes("Step") || line.includes("✓") || line.includes("✅")) {
            this.emit("jobProgress", job, line.trim());
          }
        }
      });

      proc.stderr.on("data", (data) => {
        stderr += data.toString();
      });

      proc.on("close", (code) => {
        if (code === 0) {
          resolve({ output: job.outputPath, stdout });
        } else {
          reject(new Error(stderr.trim() || stdout.trim() || `Exit code: ${code}`));
        }
      });

      proc.on("error", (err) => reject(err));
    });
  }

  getProgress() {
    const elapsed = this.startTime ? (Date.now() - this.startTime) / 1000 : 0;
    const completed = this.completedCount;
    const pct = this.totalJobs > 0 ? Math.round((completed / this.totalJobs) * 100) : 0;
    const avgPerJob = completed > 0 ? elapsed / completed : 0;
    const remaining = (this.totalJobs - completed) * avgPerJob;

    return { elapsed, completed, total: this.totalJobs, pct, running: this.running, queued: this.queue.length, eta: remaining };
  }
}

// ─── Progress Display ──────────────────────────────────────────────────────────
function renderProgressBar(pct, width = 30) {
  const filled = Math.floor(pct / (100 / width));
  return "█".repeat(filled) + "░".repeat(width - filled);
}

function printProgress(queue) {
  const p = queue.getProgress();
  const bar = renderProgressBar(p.pct);
  process.stdout.write(`\r  [${bar}] ${p.pct}% | ${p.completed}/${p.total} done | ${p.running} running | ETA: ${formatTime(p.eta)}   `);
}

// ─── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  const startTime = Date.now();

  // Determine output directory
  const batchOutputDir = outputDir
    ? path.resolve(outputDir)
    : path.join(OUT_DIR, `batch_${batchConfig.name ? batchConfig.name.replace(/\s+/g, "_").toLowerCase() : Date.now()}`);
  ensureDir(batchOutputDir);

  // Build job list with merged defaults
  const jobs = batchConfig.jobs.map((job, i) => ({
    index: i,
    topic: job.topic,
    type: job.type || defaults.type || "content_reel",
    lang: job.lang || defaults.lang || "ta",
    duration: job.duration || defaults.duration || null,
    avatar: job.avatar || defaults.avatar || null,
    voice: job.voice || defaults.voice || null,
    priority: job.priority || "medium",
    outputPath: job.output
      ? path.resolve(job.output)
      : path.join(batchOutputDir, `${String(i + 1).padStart(2, "0")}_${(job.topic || "video").replace(/[^a-zA-Z0-9]/g, "_").substring(0, 30)}.mp4`),
  }));

  // Validate
  const validTemplates = ["content_reel", "professional", "motivation", "ad_campaign", "podcast_clip"];
  let hasErrors = false;

  for (const job of jobs) {
    if (!job.topic) {
      console.error(`  ❌ Job ${job.index + 1}: missing 'topic'`);
      hasErrors = true;
    }
    if (!validTemplates.includes(job.type)) {
      console.warn(`  ⚠ Job ${job.index + 1}: unknown type '${job.type}' (valid: ${validTemplates.join(", ")})`);
    }
  }

  if (hasErrors) {
    console.error("\n  Cannot proceed with invalid jobs. Fix errors above.");
    process.exit(1);
  }

  // Display batch info
  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║            ReelNex — Batch Video Generator                           ║
╚═══════════════════════════════════════════════════════════════════════╝
`);
  console.log(`  Batch:        ${batchConfig.name || "Unnamed"}`);
  console.log(`  Description:  ${batchConfig.description || "(none)"}`);
  console.log(`  Jobs:         ${jobs.length} videos (max ${MAX_JOBS})`);
  console.log(`  Concurrency:  ${concurrency} parallel`);
  console.log(`  Retries:      ${maxRetries} per job`);
  console.log(`  Priority:     ${sortByPriority ? "Enabled (high → low)" : "Disabled (FIFO)"}`);
  console.log(`  Output Dir:   ${batchOutputDir}`);
  console.log(`  Dry Run:      ${dryRun}`);
  console.log("");

  // Job summary table
  console.log("  ┌────┬──────────────────────────────────────┬────────────────┬──────┬──────────┐");
  console.log("  │ #  │ Topic                                │ Type           │ Lang │ Priority │");
  console.log("  ├────┼──────────────────────────────────────┼────────────────┼──────┼──────────┤");
  for (const job of jobs) {
    const num = String(job.index + 1).padStart(2);
    const topic = (job.topic || "").substring(0, 36).padEnd(36);
    const type = job.type.padEnd(14);
    const lang = job.lang.padEnd(4);
    const prio = (job.priority || "med").padEnd(8);
    console.log(`  │ ${num} │ ${topic} │ ${type} │ ${lang} │ ${prio} │`);
  }
  console.log("  └────┴──────────────────────────────────────┴────────────────┴──────┴──────────┘");
  console.log("");

  if (dryRun) {
    console.log("  ✓ DRY RUN — All jobs validated successfully.");
    console.log(`    ${jobs.length} jobs would be processed with concurrency ${concurrency}.`);
    console.log("    Remove --dry-run to execute.\n");
    return;
  }

  // ─── Execute with Job Queue ──────────────────────────────────────────────
  console.log(`  ━━━ Executing ${jobs.length} jobs (concurrency: ${concurrency}) ━━━━━━━━━━━━━━━━\n`);

  const queue = new JobQueue(concurrency, maxRetries);

  // Add all jobs to queue
  for (const job of jobs) {
    queue.addJob(job);
  }

  // Event handlers
  queue.on("jobStart", (job) => {
    console.log(`\n  🚀 [Job ${job.index + 1}/${jobs.length}] Starting: "${job.topic}" (${job.type}, ${job.lang})`);
  });

  queue.on("jobProgress", (job, line) => {
    console.log(`     [${job.index + 1}] ${line}`);
  });

  queue.on("jobComplete", (job) => {
    console.log(`  ✅ [Job ${job.index + 1}] Complete: "${job.topic}" (${formatTime(job.elapsed)})`);
    printProgress(queue);
  });

  queue.on("jobRetry", (job) => {
    console.log(`  🔄 [Job ${job.index + 1}] Retrying (attempt ${job.attempts + 1}/${maxRetries}): "${job.topic}"`);
    console.log(`     Error was: ${job.errors[job.errors.length - 1]}`);
  });

  queue.on("jobFailed", (job) => {
    console.log(`  ❌ [Job ${job.index + 1}] Failed after ${job.attempts} attempts: "${job.topic}"`);
    console.log(`     Errors: ${job.errors.join(" | ")}`);
    printProgress(queue);
  });

  // Progress ticker
  const progressInterval = setInterval(() => printProgress(queue), 5000);

  // Run the queue
  const results = await queue.start();
  clearInterval(progressInterval);

  // ─── Results & Report ────────────────────────────────────────────────────
  const elapsed = (Date.now() - startTime) / 1000;
  const successes = results.filter((r) => r && r.status === JOB_STATUS.SUCCESS);
  const failures = results.filter((r) => r && r.status === JOB_STATUS.FAILED);

  console.log(`\n
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  BATCH COMPLETE — SUMMARY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Batch:        ${batchConfig.name || "Unnamed"}
  Total Jobs:   ${jobs.length}
  Succeeded:    ${successes.length} ✅
  Failed:       ${failures.length} ❌
  Concurrency:  ${concurrency}
  Total Time:   ${formatTime(elapsed)}
  Avg/Job:      ${formatTime(elapsed / Math.max(successes.length, 1))}
  Throughput:   ${(successes.length / (elapsed / 60)).toFixed(1)} videos/min
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

  if (successes.length > 0) {
    console.log("  Completed Videos:");
    for (const r of successes) {
      console.log(`    ✅ [${r.index + 1}] "${r.topic}" → ${r.outputPath} (${formatTime(r.elapsed)})`);
    }
  }

  if (failures.length > 0) {
    console.log("\n  Failed Videos:");
    for (const r of failures) {
      console.log(`    ❌ [${r.index + 1}] "${r.topic}" — ${r.error || r.errors?.join("; ") || "Unknown error"}`);
    }
  }

  // Save detailed report
  const report = {
    batch: batchConfig.name || "Unnamed",
    description: batchConfig.description || "",
    config: configPath,
    concurrency,
    maxRetries,
    sortedByPriority: sortByPriority,
    timestamp: new Date().toISOString(),
    totalJobs: jobs.length,
    succeeded: successes.length,
    failed: failures.length,
    elapsedSeconds: elapsed,
    averageJobSeconds: elapsed / Math.max(successes.length, 1),
    throughputPerMinute: successes.length / (elapsed / 60),
    jobs: results.map((r) => ({
      index: r?.index,
      topic: r?.topic,
      type: r?.type,
      lang: r?.lang,
      priority: r?.priority,
      status: r?.status,
      outputPath: r?.outputPath,
      elapsed: r?.elapsed || 0,
      attempts: r?.attempts || 0,
      errors: r?.errors || [],
    })),
  };

  const reportPath = path.join(batchOutputDir, "batch_report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n  Report: ${reportPath}`);

  // Also save a quick manifest of completed videos
  if (successes.length > 0) {
    const manifestPath = path.join(batchOutputDir, "manifest.json");
    const manifest = {
      batch: batchConfig.name,
      created: new Date().toISOString(),
      videos: successes.map((r) => ({
        file: path.basename(r.outputPath),
        topic: r.topic,
        type: r.type,
        lang: r.lang,
      })),
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`  Manifest: ${manifestPath}`);
  }

  console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

  if (failures.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

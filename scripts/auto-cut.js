/**
 * auto-cut.js
 * Automatically detect and remove silent, frozen, and low-activity sections.
 *
 * How it works:
 *  1. Measures the video's average audio level (adaptive threshold)
 *  2. Detects silence / very quiet sections
 *  3. Detects frozen / static video frames
 *  4. Merges all "bad" intervals, inverts to get "keep" segments
 *  5. Exports only the good parts and joins them
 *
 * Usage:
 *   node scripts/auto-cut.js assets/myvideo.mp4
 *   node scripts/auto-cut.js assets/myvideo.mp4 --output out/trimmed.mp4
 *   node scripts/auto-cut.js assets/myvideo.mp4 --silence-margin 12 --min-silence 0.4
 *   node scripts/auto-cut.js assets/myvideo.mp4 --padding 0.2 --min-keep 1.5
 */

"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execSync, spawnSync } = require("child_process");

const ffmpegBin = require("ffmpeg-static");

// ─── Arg parsing ──────────────────────────────────────────────────────────────
const args = process.argv.slice(2);

const inputArg = args.find((a) => !a.startsWith("--"));
if (!inputArg) {
  console.error(
    "Usage: node scripts/auto-cut.js <video_file> [options]\n" +
    "  --output <path>       Output file (default: out/<name>_autocut.mp4)\n" +
    "  --silence-margin <N>  dB below mean to treat as silence (default: 12)\n" +
    "  --min-silence <s>     Min silence duration to cut (default: 0.4s)\n" +
    "  --padding <s>         Buffer to keep before/after cut (default: 0.15s)\n" +
    "  --min-keep <s>        Min segment length to keep (default: 1.0s)\n" +
    "  --no-freeze           Skip freeze detection\n" +
    "  --dry-run             Show what would be cut, do not export\n"
  );
  process.exit(1);
}

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const inputPath = path.resolve(inputArg);
const silenceMargin = parseFloat(getArg("--silence-margin", "12"));
const minSilence = parseFloat(getArg("--min-silence", "0.4"));
const padding = parseFloat(getArg("--padding", "0.15"));
const minKeep = parseFloat(getArg("--min-keep", "1.0"));
const skipFreeze = args.includes("--no-freeze");
const dryRun = args.includes("--dry-run");

const outName =
  path.basename(inputPath, path.extname(inputPath)) + "_autocut.mp4";
const defaultOut = path.join(path.dirname(inputPath), "..", "out", outName);
const outputPath = path.resolve(getArg("--output", defaultOut));

if (!fs.existsSync(inputPath)) {
  console.error("File not found:", inputPath);
  process.exit(1);
}
fs.mkdirSync(path.dirname(outputPath), { recursive: true });

// ─── Run ffmpeg with proper arg array (handles spaces in paths) ───────────────
function ffRun(argsArray, timeout = 180000) {
  const result = spawnSync(ffmpegBin, argsArray, {
    encoding: "utf8",
    timeout,
    maxBuffer: 20 * 1024 * 1024,
  });
  return (result.stdout || "") + (result.stderr || "");
}

// ─── Get video duration ───────────────────────────────────────────────────────
function getDuration() {
  const out = ffRun(["-i", inputPath]);
  const m = out.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  if (!m) throw new Error("Cannot read duration");
  return parseInt(m[1]) * 3600 + parseInt(m[2]) * 60 + parseFloat(m[3]);
}

// ─── Check if video has usable audio ─────────────────────────────────────────
function getAudioInfo() {
  const probe = ffRun(["-i", inputPath]);
  const hasAudio = /Stream.*Audio/.test(probe);
  if (!hasAudio) return { hasAudio: false, mean: -999, max: -999 };

  console.log("  Measuring audio levels...");
  const out = ffRun(["-i", inputPath, "-af", "volumedetect", "-vn", "-f", "null", "-"]);
  const meanMatch = out.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = out.match(/max_volume:\s*([-\d.]+)\s*dB/);
  const mean = meanMatch ? parseFloat(meanMatch[1]) : -999;
  const max = maxMatch ? parseFloat(maxMatch[1]) : -999;
  // If mean < -60 dBFS, audio is essentially muted — skip audio detection
  const usable = mean > -60;
  console.log(`  Mean: ${mean} dBFS | Max: ${max} dBFS | Usable: ${usable ? "yes" : "NO — muted/silent"}`);
  return { hasAudio, mean, max, usable };
}

// ─── Silence detection ────────────────────────────────────────────────────────
function detectSilence(threshold) {
  console.log(`  Silence threshold: ${threshold} dBFS, min duration: ${minSilence}s`);
  const out = ffRun([
    "-i", inputPath,
    "-af", `silencedetect=noise=${threshold}dB:d=${minSilence}`,
    "-f", "null", "-",
  ]);

  const intervals = [];
  let start = null;

  for (const line of out.split("\n")) {
    const sMatch = line.match(/silence_start:\s*([\d.]+)/);
    const eMatch = line.match(/silence_end:\s*([\d.]+)/);
    if (sMatch) start = parseFloat(sMatch[1]);
    if (eMatch && start !== null) {
      intervals.push({ start, end: parseFloat(eMatch[1]), type: "silence" });
      start = null;
    }
  }
  // Handle video ending inside silence
  if (start !== null) intervals.push({ start, end: Infinity, type: "silence" });

  console.log(`  Found ${intervals.length} silent section(s)`);
  return intervals;
}

// ─── Freeze detection ─────────────────────────────────────────────────────────
function detectFreeze() {
  console.log("  Detecting frozen/static frames...");
  const out = ffRun([
    "-i", inputPath,
    "-vf", "freezedetect=n=-60dB:d=0.5",
    "-an", "-f", "null", "-",
  ]);

  const intervals = [];
  const starts = [...out.matchAll(/freeze_start:\s*([\d.]+)/g)];
  const ends = [...out.matchAll(/freeze_end:\s*([\d.]+)/g)];

  starts.forEach((m, i) => {
    if (ends[i]) {
      intervals.push({
        start: parseFloat(m[1]),
        end: parseFloat(ends[i][1]),
        type: "freeze",
      });
    }
  });

  console.log(`  Found ${intervals.length} frozen section(s)`);
  return intervals;
}

// ─── Merge overlapping intervals ──────────────────────────────────────────────
function mergeIntervals(list) {
  if (!list.length) return [];
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = out[out.length - 1];
    if (sorted[i].start <= last.end + 0.05) {
      last.end = Math.max(last.end, sorted[i].end);
      last.type = "merged";
    } else {
      out.push({ ...sorted[i] });
    }
  }
  return out;
}

// ─── Invert bad intervals → keep segments ────────────────────────────────────
function getKeepSegments(badIntervals, duration) {
  const segments = [];
  let cursor = 0;

  for (const bad of badIntervals) {
    const ks = cursor + padding;
    const ke = bad.start - padding;
    if (ke - ks >= minKeep) {
      segments.push({ start: Math.max(0, ks), end: Math.min(duration, ke) });
    }
    cursor = Math.min(bad.end === Infinity ? duration : bad.end, duration);
  }

  // Final segment after last bad interval
  const ls = cursor + padding;
  if (duration - ls >= minKeep) {
    segments.push({ start: Math.max(0, ls), end: duration });
  }

  return segments;
}

// ─── Extract one segment ──────────────────────────────────────────────────────
function extractSegment(start, end, outFile) {
  const result = spawnSync(
    ffmpegBin,
    [
      "-y",
      "-ss", start.toFixed(4),
      "-to", end.toFixed(4),
      "-i", inputPath,
      "-c:v", "libx264",
      "-crf", "18",
      "-preset", "fast",
      "-c:a", "aac",
      "-b:a", "192k",
      "-movflags", "+faststart",
      outFile,
    ],
    { encoding: "utf8", timeout: 300000 }
  );
  if (result.status !== 0) {
    throw new Error(`Segment extract failed: ${result.stderr?.slice(-500)}`);
  }
}

// ─── Concatenate via concat demuxer ──────────────────────────────────────────
function concat(segFiles, outFile) {
  const listPath = path.join(os.tmpdir(), `rnx_concat_${Date.now()}.txt`);
  fs.writeFileSync(
    listPath,
    segFiles.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"),
    "utf8"
  );
  const result = spawnSync(
    ffmpegBin,
    [
      "-y", "-f", "concat", "-safe", "0",
      "-i", listPath,
      "-c", "copy",
      "-movflags", "+faststart",
      outFile,
    ],
    { encoding: "utf8", timeout: 300000 }
  );
  fs.unlinkSync(listPath);
  if (result.status !== 0) {
    throw new Error(`Concat failed: ${result.stderr?.slice(-500)}`);
  }
}

// ─── Format time ──────────────────────────────────────────────────────────────
function fmt(s) {
  const m = Math.floor(s / 60);
  const sec = (s % 60).toFixed(2).padStart(5, "0");
  return `${String(m).padStart(2, "0")}:${sec}`;
}

// ─── Low-motion detection (for muted/music videos) ───────────────────────────
// Samples one frame per second, compares brightness change between frames.
// Seconds with change < threshold are flagged as "static/low-activity".
function detectLowMotion(duration) {
  console.log("  Detecting low-motion sections (sampling 1fps)...");

  // Use ffmpeg to output mean brightness for 1 frame per second
  const out = ffRun([
    "-i", inputPath,
    "-vf", "fps=1,scale=160:-1,showinfo",
    "-an", "-f", "null", "-",
  ], 120000);

  // Extract mean values from showinfo output: "mean:[R G B]"
  const means = [];
  for (const line of out.split("\n")) {
    const m = line.match(/mean:\[(\d+)\s+(\d+)\s+(\d+)\]/);
    if (m) {
      means.push((parseInt(m[1]) + parseInt(m[2]) + parseInt(m[3])) / 3);
    }
  }

  if (means.length < 2) {
    console.log("  Could not sample frames for motion analysis");
    return [];
  }

  // Compute per-second absolute brightness change
  const diffs = means.map((v, i) => i === 0 ? 999 : Math.abs(v - means[i - 1]));

  // A section is "low motion" if its brightness change is very small (< 2 units out of 255)
  const MOTION_THRESHOLD = 1.5;
  const intervals = [];
  let badStart = null;

  diffs.forEach((d, i) => {
    const t = i; // seconds
    if (d < MOTION_THRESHOLD) {
      if (badStart === null) badStart = t;
    } else {
      if (badStart !== null && (t - badStart) >= minKeep) {
        intervals.push({ start: badStart, end: t, type: "low-motion" });
      }
      badStart = null;
    }
  });
  if (badStart !== null && (duration - badStart) >= minKeep) {
    intervals.push({ start: badStart, end: duration, type: "low-motion" });
  }

  console.log(`  Found ${intervals.length} low-motion section(s)`);
  return intervals;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
(function main() {
  console.log("\n✂️  Auto-Cut — ReelNex");
  console.log(`   Input:  ${inputPath}`);
  if (!dryRun) console.log(`   Output: ${outputPath}`);

  let duration;
  try {
    duration = getDuration();
  } catch (e) {
    console.error("❌ Cannot read video:", e.message);
    process.exit(1);
  }
  console.log(`   Duration: ${fmt(duration)} (${duration.toFixed(2)}s)\n`);

  // Step 1: Check audio
  console.log("📊 Analyzing audio...");
  const audioInfo = getAudioInfo();

  // Step 2: Silence detection (only if audio is usable)
  let silences = [];
  if (audioInfo.usable) {
    const silenceThreshold = Math.round(audioInfo.mean - silenceMargin);
    console.log(`   Silence threshold set to: ${silenceThreshold} dBFS\n`);
    console.log("🔇 Detecting silence...");
    silences = detectSilence(silenceThreshold);
  } else {
    console.log("   ⚠️  Audio is muted/silent — skipping audio detection, using video analysis only.\n");
  }

  // Step 3: Detect freeze
  let freezes = [];
  if (!skipFreeze) {
    console.log("\n🧊 Detecting frozen frames...");
    freezes = detectFreeze();
  }

  // Step 4: If audio is muted AND not many freezes, use motion analysis
  let lowMotion = [];
  if (!audioInfo.usable && freezes.length < 3) {
    console.log("\n🎞️  Running motion analysis (video-only mode)...");
    lowMotion = detectLowMotion(duration);
  }

  // Step 5: Merge all bad intervals
  const allBad = mergeIntervals([...silences, ...freezes, ...lowMotion]);
  // Clamp Infinity ends to duration
  allBad.forEach((b) => { if (b.end === Infinity) b.end = duration; });

  // Step 5: Get keep segments
  const segments = getKeepSegments(allBad, duration);

  const removedDuration = allBad.reduce(
    (sum, b) => sum + Math.min(b.end, duration) - b.start,
    0
  );
  const keptDuration = segments.reduce((sum, s) => sum + s.end - s.start, 0);

  // ── Print report ──────────────────────────────────────────────────────────
  console.log("\n" + "─".repeat(60));
  console.log("📋 ANALYSIS REPORT");
  console.log("─".repeat(60));

  if (allBad.length === 0) {
    console.log("  No bad sections found — video looks clean!");
  } else {
    console.log(`\n  ❌ REMOVING (${allBad.length} section${allBad.length > 1 ? "s" : ""}):`);
    allBad.forEach((b, i) => {
      const dur = (Math.min(b.end, duration) - b.start).toFixed(2);
      console.log(
        `     [${i + 1}] ${fmt(b.start)} → ${fmt(Math.min(b.end, duration))}  (${dur}s)  ${b.type}`
      );
    });
  }

  if (segments.length === 0) {
    console.error(
      "\n❌ Nothing to keep after cuts. Try increasing --silence-margin or --min-keep.\n"
    );
    process.exit(1);
  }

  console.log(`\n  ✅ KEEPING (${segments.length} segment${segments.length > 1 ? "s" : ""}):`);
  segments.forEach((s, i) => {
    const dur = (s.end - s.start).toFixed(2);
    console.log(`     [${i + 1}] ${fmt(s.start)} → ${fmt(s.end)}  (${dur}s)`);
  });

  console.log("\n" + "─".repeat(60));
  console.log(
    `  Original: ${fmt(duration)}   →   After cut: ${fmt(keptDuration)}`
  );
  console.log(
    `  Removed ${removedDuration.toFixed(1)}s (${Math.round((removedDuration / duration) * 100)}% of total)`
  );
  console.log("─".repeat(60));

  if (dryRun) {
    console.log("\n  [Dry run] No files written.\n");
    return;
  }

  // ── Export ─────────────────────────────────────────────────────────────────
  const tmpDir = path.join(os.tmpdir(), `rnx_cut_${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const segFiles = [];

  console.log("\n⏳ Extracting segments...");
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const segFile = path.join(tmpDir, `seg_${String(i).padStart(4, "0")}.mp4`);
    process.stdout.write(
      `   [${i + 1}/${segments.length}] ${fmt(seg.start)} → ${fmt(seg.end)} ... `
    );
    extractSegment(seg.start, seg.end, segFile);
    segFiles.push(segFile);
    process.stdout.write("✓\n");
  }

  if (segments.length === 1) {
    fs.copyFileSync(segFiles[0], outputPath);
  } else {
    console.log("\n🔗 Joining segments...");
    concat(segFiles, outputPath);
  }

  // Cleanup
  segFiles.forEach((f) => { try { fs.unlinkSync(f); } catch {} });
  try { fs.rmdirSync(tmpDir); } catch {}

  const outMB = (fs.statSync(outputPath).size / 1024 / 1024).toFixed(1);
  console.log(`\n✅ Done!`);
  console.log(`   Output: ${outputPath} (${outMB} MB)`);
  console.log(`   ${fmt(duration)} → ${fmt(keptDuration)}, removed ${removedDuration.toFixed(1)}s\n`);
})();

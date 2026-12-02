/**
 * avatar-pipeline.js — ReelNex Avatar Video Generation (Node.js Bridge)
 *
 * Calls the Python avatar pipeline to generate talking-head videos.
 * Integrates with the existing ReelNex manager/dashboard.
 *
 * Usage:
 *   node scripts/avatar-pipeline.js --script "Tamil text here" --lang ta --avatar ai/lipsync/avatars/male.png
 *   node scripts/avatar-pipeline.js --config job.json
 *   node scripts/avatar-pipeline.js --text "வணக்கம்!" --lang ta --avatar ai/lipsync/avatars/male.png --voice ai/tts/voices/tamil_male.wav
 */

"use strict";
require("dotenv").config();

const { spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const ROOT = path.join(__dirname, "..");
const PIPELINE_SCRIPT = path.join(ROOT, "ai", "avatar_pipeline", "pipeline.py");
const TTS_VENV = path.join(ROOT, "ai", "tts", "venv_tts", "Scripts", "python.exe");
const DEFAULT_PYTHON = process.platform === "win32" ? "python" : "python3";

// ─── Args ────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

let script = getArg("--script", getArg("--text", null));
const configFile = getArg("--config", null);
const lang = getArg("--lang", "ta");
const videoType = getArg("--type", "explainer");
const durationSec = Number(getArg("--duration", 30)) || 30;
const avatar = getArg("--avatar", null);
const voice = getArg("--voice", null);
const background = getArg("--background", "#1B3A5C");
const aspect = getArg("--aspect", "9:16");
const output = getArg("--output", path.join(ROOT, "out", `avatar_${Date.now()}.mp4`));

// ─── Validation ──────────────────────────────────────────────────────────────
if (!script && !configFile) {
  console.error(`
ReelNex Avatar Pipeline — Node.js Bridge
==========================================

Usage:
  node scripts/avatar-pipeline.js --script "Text" --lang ta --avatar path/photo.png

Options:
  --script <text>       Text for avatar to speak
  --config <file>       JSON config file with full job spec
  --lang <code>         Language: ta (Tamil), en (English), hi (Hindi)
  --avatar <path>       Avatar photo (clear frontal face)
  --voice <path>        Voice sample for cloning (5-15 sec WAV)
  --background <hex>    Background color (default: #1B3A5C)
  --aspect <ratio>      Aspect ratio: 9:16, 16:9, 1:1
  --output <path>       Output video path

Examples:
  node scripts/avatar-pipeline.js --script "வணக்கம்! GTRC Academy" --lang ta --avatar ai/lipsync/avatars/male.png
  node scripts/avatar-pipeline.js --config jobs/shooting_sports.json
`);
  process.exit(1);
}

// ─── Find Python ─────────────────────────────────────────────────────────────
function findPython() {
  // Try TTS venv first (has all deps)
  if (fs.existsSync(TTS_VENV)) return TTS_VENV;
  
  // Try system Python
  const test = spawnSync(DEFAULT_PYTHON, ["--version"], { encoding: "utf8" });
  if (test.status === 0) return DEFAULT_PYTHON;
  
  console.error("ERROR: Python not found! Install Python 3.10+");
  process.exit(1);
}

// ─── Run Pipeline ────────────────────────────────────────────────────────────
function runPipeline() {
  const python = findPython();
  
  console.log(`\n${"═".repeat(60)}`);
  console.log("  ReelNex Avatar Pipeline (Node.js Bridge)");
  console.log(`${"═".repeat(60)}`);
  console.log(`  Python: ${python}`);
  console.log(`  Script: ${PIPELINE_SCRIPT}`);
  console.log(`  Language: ${lang}`);
  console.log(`  Avatar: ${avatar || "(not set)"}`);
  console.log(`  Output: ${output}`);
  console.log(`${"═".repeat(60)}\n`);

  // Build Python command
  const cmd = [PIPELINE_SCRIPT];

  if (configFile) {
    cmd.push("--config", path.resolve(configFile));
  } else {
    cmd.push("--script", script);
    cmd.push("--lang", lang);
    if (avatar) cmd.push("--avatar", path.resolve(avatar));
    if (voice) cmd.push("--voice", path.resolve(voice));
    cmd.push("--background", background);
    cmd.push("--aspect", aspect);
    cmd.push("--output", path.resolve(output));
  }

  // Execute
  const startTime = Date.now();
  const result = spawnSync(python, cmd, {
    encoding: "utf8",
    cwd: ROOT,
    stdio: "inherit",  // Stream output to terminal in real-time
    // Python on Windows defaults to cp1252 when piped and crashes printing box characters / Tamil.
    // KMP_DUPLICATE_LIB_OK avoids a native crash from duplicate OpenMP runtimes (torch + numpy + opencv).
    env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1", PYTHONUNBUFFERED: "1", KMP_DUPLICATE_LIB_OK: "TRUE" },
    timeout: 5 * 60 * 60 * 1000,  // 5 h -- must exceed the 4 h lip-sync limit in pipeline.py
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  if (result.status === 0) {
    console.log(`\n${"═".repeat(60)}`);
    console.log(`  ✅ Avatar video generated!`);
    console.log(`  Time: ${elapsed}s`);
    if (fs.existsSync(output)) {
      const sizeMB = (fs.statSync(output).size / (1024 * 1024)).toFixed(1);
      console.log(`  Output: ${output} (${sizeMB} MB)`);
    }
    console.log(`${"═".repeat(60)}`);
  } else {
    console.error(`\n  ❌ Pipeline failed (exit code: ${result.status})`);
    console.error(`  Time: ${elapsed}s`);
    process.exit(1);
  }
}

// ─── Execute ─────────────────────────────────────────────────────────────────
// The Manager's Prompt->Video sends "[GENERATE_FROM_TOPIC:<topic>]" instead of a script.
// Nothing used to expand that marker, so the marker text and the whole topic were read aloud.
async function main() {
  const m = script && script.match(/^\[GENERATE_FROM_TOPIC:([\s\S]*)\]$/);
  if (m) {
    console.log("[PROGRESS:2]");
    console.log("  Writing the script from your topic...");
    const { generateScript } = require("./topic-script");
    const r = await generateScript({ topic: m[1], lang, type: videoType, durationSec });
    script = r.script;
    console.log(`  Script ready (${r.words} words, ~${r.targetSeconds}s, via ${r.provider})`);
    if (r.capped) console.log(`  Note: no GPU detected, so the script is limited to ~${r.targetSeconds}s (asked for ${durationSec}s).`);
    console.log(`  "${script}"`);
    console.log("[PROGRESS:6]");
  } else if (script && !configFile) {
    // A literal script that is far too long for CPU lip-sync would burn TTS quota and then be refused
    // (or run for hours). Say so now, before any work is done.
    const { hasGpu } = require("./topic-script");
    const wps = { ta: 1.6, te: 1.6, kn: 1.6, ml: 1.5, hi: 2.4, en: 2.5 }[lang] || 2.2;
    const words = script.trim().split(/\s+/).length;
    const estSecs = words / wps;
    const cap = Number(process.env.MAX_CPU_AUDIO_SECS || 15);
    if (!hasGpu() && estSecs > cap * 1.4) {
      console.error(`
  ❌ This script is about ${Math.round(estSecs)}s of speech (${words} words). This computer has no GPU, so lip-sync is limited to about ${cap}s (roughly ${Math.round(cap * wps)} words).`);
      console.error("     Shorten the script, or use Prompt->Video, which writes a short script from your topic.");
      process.exit(1);
    }
  }
  runPipeline();
}

main().catch((err) => {
  console.error(`
  ❌ Script generation failed: ${err.message}`);
  process.exit(1);
});

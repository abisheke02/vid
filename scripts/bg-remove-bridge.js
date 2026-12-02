/**
 * bg-remove-bridge.js — ReelNex Background Removal (Node.js Bridge)
 *
 * Calls the Python background removal engine to strip backgrounds from
 * images and video frames. Integrates with the ReelNex pipeline.
 *
 * Usage:
 *   node scripts/bg-remove-bridge.js --input photo.jpg --output nobg.png
 *   node scripts/bg-remove-bridge.js --input photo.jpg --output blue.png --bg-color "#1B3A5C"
 *   node scripts/bg-remove-bridge.js --input photo.jpg --output scene.jpg --bg-image office.jpg
 *   node scripts/bg-remove-bridge.js --input ./photos/ --output ./nobg/ --batch
 *   node scripts/bg-remove-bridge.js --input video.mp4 --output ./frames/ --video
 *   node scripts/bg-remove-bridge.js --input video.mp4 --output clean.mp4 --video --bg-color "#000000"
 */

"use strict";

const { spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const ROOT = path.join(__dirname, "..");
const SCRIPT_PATH = path.join(ROOT, "ai", "background_removal", "remove_bg.py");
const VENV_PYTHON = path.join(ROOT, "ai", "venv", "Scripts", "python.exe");
const DEFAULT_PYTHON = process.platform === "win32" ? "python" : "python3";

// ─── Args ────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const input    = getArg("--input", getArg("-i", null));
const output   = getArg("--output", getArg("-o", null));
const bgColor  = getArg("--bg-color", null);
const bgImage  = getArg("--bg-image", null);
const model    = getArg("--model", "u2net");
const isBatch  = args.includes("--batch");
const isVideo  = args.includes("--video");
const useGpu   = args.includes("--gpu");
const alphaMat = args.includes("--alpha-matting");

// ─── Validation ──────────────────────────────────────────────────────────────
if (!input || !output) {
  console.error(`
ReelNex Background Removal — Node.js Bridge
=============================================

Usage:
  node scripts/bg-remove-bridge.js --input <path> --output <path> [options]

Options:
  --input, -i <path>    Input image/video/directory
  --output, -o <path>   Output file/directory
  --bg-color <hex>      Background color (e.g., "#1B3A5C")
  --bg-image <path>     Background image for compositing
  --model <name>        Model: u2net, u2netp, u2net_human_seg, silueta, isnet-general-use
  --batch               Batch process all images in input directory
  --video               Process video frame-by-frame
  --gpu                 Use GPU acceleration
  --alpha-matting       Enable alpha matting for cleaner edges

Examples:
  node scripts/bg-remove-bridge.js --input avatar.jpg --output avatar_nobg.png
  node scripts/bg-remove-bridge.js --input avatar.jpg --output avatar_blue.png --bg-color "#1B3A5C"
  node scripts/bg-remove-bridge.js --input ./photos/ --output ./nobg/ --batch
  node scripts/bg-remove-bridge.js --input talking.mp4 --output clean.mp4 --video --bg-color "#000000"
`);
  process.exit(1);
}

// ─── Find Python ─────────────────────────────────────────────────────────────
function findPython() {
  // Try project venv first
  if (fs.existsSync(VENV_PYTHON)) return VENV_PYTHON;

  // Try TTS venv (shared deps)
  const ttsVenv = path.join(ROOT, "ai", "tts", "venv_tts", "Scripts", "python.exe");
  if (fs.existsSync(ttsVenv)) return ttsVenv;

  // Try system Python
  const test = spawnSync(DEFAULT_PYTHON, ["--version"], { encoding: "utf8" });
  if (test.status === 0) return DEFAULT_PYTHON;

  console.error("ERROR: Python not found!");
  console.error("Install Python 3.10+ or run: ai\\background_removal\\setup_bg.bat");
  process.exit(1);
}

// ─── Run Background Removal ──────────────────────────────────────────────────
function runBgRemoval() {
  const python = findPython();

  console.log(`\n${"═".repeat(60)}`);
  console.log("  ReelNex Background Removal (Node.js Bridge)");
  console.log(`${"═".repeat(60)}`);
  console.log(`  Python: ${python}`);
  console.log(`  Input: ${input}`);
  console.log(`  Output: ${output}`);
  console.log(`  Mode: ${isVideo ? "Video" : isBatch ? "Batch" : "Single"}`);
  console.log(`  Model: ${model}`);
  if (bgColor) console.log(`  Background: ${bgColor}`);
  if (bgImage) console.log(`  Background: ${bgImage}`);
  console.log(`${"═".repeat(60)}\n`);

  // Verify script exists
  if (!fs.existsSync(SCRIPT_PATH)) {
    console.error(`ERROR: Python script not found: ${SCRIPT_PATH}`);
    console.error("Ensure the ai/background_removal/ module is set up.");
    process.exit(1);
  }

  // Build command
  const cmd = [SCRIPT_PATH, "--input", path.resolve(input), "--output", path.resolve(output)];

  if (isBatch) cmd.push("--batch");
  if (isVideo) cmd.push("--video");
  if (bgColor) cmd.push("--bg-color", bgColor);
  if (bgImage) cmd.push("--bg-image", path.resolve(bgImage));
  if (model) cmd.push("--model", model);
  if (useGpu) cmd.push("--gpu");
  if (alphaMat) cmd.push("--alpha-matting");

  // Execute
  const startTime = Date.now();
  const result = spawnSync(python, cmd, {
    encoding: "utf8",
    cwd: ROOT,
    stdio: "inherit",
    timeout: 1800000,  // 30 min timeout
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  if (result.status === 0) {
    console.log(`\n${"═".repeat(60)}`);
    console.log(`  ✅ Background removal complete!`);
    console.log(`  Total time: ${elapsed}s`);

    const resolvedOutput = path.resolve(output);
    if (fs.existsSync(resolvedOutput) && fs.statSync(resolvedOutput).isFile()) {
      const sizeMB = (fs.statSync(resolvedOutput).size / (1024 * 1024)).toFixed(2);
      console.log(`  Output: ${resolvedOutput} (${sizeMB} MB)`);
    } else {
      console.log(`  Output: ${resolvedOutput}`);
    }
    console.log(`${"═".repeat(60)}`);
  } else {
    console.error(`\n  ❌ Background removal failed (exit code: ${result.status})`);
    console.error(`  Time: ${elapsed}s`);
    if (result.error) console.error(`  Error: ${result.error.message}`);
    process.exit(result.status || 1);
  }
}

// ─── Execute ─────────────────────────────────────────────────────────────────
runBgRemoval();

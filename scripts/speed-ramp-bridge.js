#!/usr/bin/env node
/**
 * speed-ramp-bridge.js — ReelNex Speed & Motion Effects (Node.js → Python Bridge)
 *
 * Calls the Python FFmpeg-based speed_effects.py engine for:
 *   - Slow motion, speed up, timelapse
 *   - Speed ramps (gradual acceleration/deceleration)
 *   - Ken Burns zoom/pan effects on images and video
 *   - Reverse playback, freeze frames
 *
 * No AI models — pure FFmpeg subprocess.
 *
 * Usage:
 *   node scripts/speed-ramp-bridge.js --input clip.mp4 --effect slow_motion --output slow.mp4
 *   node scripts/speed-ramp-bridge.js --input clip.mp4 --effect speed_up --factor 3.0 --output fast.mp4
 *   node scripts/speed-ramp-bridge.js --input photo.jpg --effect ken_burns --duration 10 --direction zoom_in --output zoom.mp4
 *   node scripts/speed-ramp-bridge.js --input clip.mp4 --preset dramatic_slowmo --output slow.mp4
 *   node scripts/speed-ramp-bridge.js --input clip.mp4 --effect speed_ramp --ramp-start 1.0 --ramp-end 0.25 --output ramp.mp4
 */

"use strict";

const { spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");

try {
  require("dotenv").config({ path: path.join(__dirname, "../.env") });
} catch (e) {
  // dotenv optional
}

// ═══════════════════════════════════════════════════════════════════════════════
// Configuration
// ═══════════════════════════════════════════════════════════════════════════════

const ROOT = path.join(__dirname, "..");
const AI_DIR = path.join(ROOT, "ai", "speed_ramp");
const SCRIPT_PATH = path.join(AI_DIR, "speed_effects.py");
const PRESETS_FILE = path.join(AI_DIR, "presets.json");

const VENV_PYTHON = path.join(ROOT, "ai", "venv", "Scripts", "python.exe");
const DEFAULT_PYTHON = process.platform === "win32" ? "python" : "python3";

// Available effects
const EFFECTS = [
  "slow_motion",
  "speed_up",
  "timelapse",
  "speed_ramp",
  "reverse",
  "freeze_frame",
  "ken_burns",
  "speed_change",
];

// Ken Burns directions
const KB_DIRECTIONS = [
  "zoom_in", "zoom_out",
  "pan_left", "pan_right", "pan_up", "pan_down",
  "zoom_in_top_left", "zoom_in_top_right",
  "zoom_in_bottom_left", "zoom_in_bottom_right",
  "drift_zoom",
];

// ═══════════════════════════════════════════════════════════════════════════════
// Argument Parsing
// ═══════════════════════════════════════════════════════════════════════════════

const args = process.argv.slice(2);

function getArg(flag, def = null) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

function hasFlag(flag) {
  return args.includes(flag);
}

const input     = getArg("--input") || getArg("-i");
const output    = getArg("--output") || getArg("-o");
const effect    = getArg("--effect") || getArg("-e");
const preset    = getArg("--preset") || getArg("-p");
const factor    = getArg("--factor") || getArg("-f");
const duration  = getArg("--duration") || getArg("-d");
const direction = getArg("--direction");
const easing    = getArg("--easing");
const fps       = getArg("--fps");
const width     = getArg("--width") || getArg("-W");
const height    = getArg("--height") || getArg("-H");
const rampStart = getArg("--ramp-start");
const rampEnd   = getArg("--ramp-end");
const timestamp = getArg("--timestamp");
const noAudio   = hasFlag("--no-audio");

// Ken Burns overrides
const startScale = getArg("--start-scale");
const endScale   = getArg("--end-scale");
const startX     = getArg("--start-x");
const startY     = getArg("--start-y");
const endX       = getArg("--end-x");
const endY       = getArg("--end-y");

// ═══════════════════════════════════════════════════════════════════════════════
// Validation
// ═══════════════════════════════════════════════════════════════════════════════

if (!input || !output) {
  console.error(`
ReelNex Speed & Motion Effects — Node.js Bridge
══════════════════════════════════════════════════

Usage:
  node speed-ramp-bridge.js --input <path> --output <path> --effect <name> [options]
  node speed-ramp-bridge.js --input <path> --output <path> --preset <name>

Effects:
  slow_motion    Slow down video (default factor: 0.5)
  speed_up       Speed up video (default factor: 2.0)
  timelapse      Fast timelapse, no audio (default factor: 4.0)
  speed_ramp     Gradual speed change (--ramp-start / --ramp-end)
  reverse        Reverse playback
  freeze_frame   Hold a single frame (--timestamp, --duration)
  ken_burns      Zoom/pan on image or video (--direction, --duration)
  speed_change   Generic constant speed change

Ken Burns Directions:
  zoom_in, zoom_out, pan_left, pan_right, pan_up, pan_down,
  zoom_in_top_left, zoom_in_top_right, zoom_in_bottom_left,
  zoom_in_bottom_right, drift_zoom

Options:
  --input, -i <path>        Input video or image
  --output, -o <path>       Output video path
  --effect, -e <name>       Effect to apply
  --preset, -p <name>       Use preset from presets.json
  --factor, -f <num>        Speed factor (0.25=slow, 4.0=fast)
  --duration, -d <sec>      Duration (Ken Burns / freeze frame)
  --direction <name>        Ken Burns direction
  --easing <type>           "linear" or "ease_in_out"
  --fps <num>               Output FPS (default: 30)
  --width, -W <px>          Output width
  --height, -H <px>         Output height
  --ramp-start <num>        Speed ramp start factor
  --ramp-end <num>          Speed ramp end factor
  --timestamp <sec>         Freeze frame timestamp
  --no-audio                Strip audio from output
  --start-scale <num>       Ken Burns start zoom
  --end-scale <num>         Ken Burns end zoom
  --start-x <num>           Ken Burns start pan X (0-1)
  --start-y <num>           Ken Burns start pan Y (0-1)
  --end-x <num>             Ken Burns end pan X (0-1)
  --end-y <num>             Ken Burns end pan Y (0-1)

Examples:
  node speed-ramp-bridge.js -i clip.mp4 -e slow_motion -o slow.mp4
  node speed-ramp-bridge.js -i clip.mp4 -e speed_up -f 3 -o fast.mp4
  node speed-ramp-bridge.js -i clip.mp4 -e speed_ramp --ramp-start 1.0 --ramp-end 0.25 -o ramp.mp4
  node speed-ramp-bridge.js -i photo.jpg -e ken_burns -d 10 --direction zoom_in -o zoom.mp4
  node speed-ramp-bridge.js -i clip.mp4 --preset dramatic_slowmo -o slow.mp4
`);
  process.exit(1);
}

if (!effect && !preset) {
  console.error("ERROR: Specify --effect <name> or --preset <name>");
  process.exit(1);
}

if (effect && !EFFECTS.includes(effect)) {
  console.error(`ERROR: Unknown effect "${effect}"`);
  console.error(`Available: ${EFFECTS.join(", ")}`);
  process.exit(1);
}

if (direction && !KB_DIRECTIONS.includes(direction)) {
  console.error(`ERROR: Unknown Ken Burns direction "${direction}"`);
  console.error(`Available: ${KB_DIRECTIONS.join(", ")}`);
  process.exit(1);
}

// ═══════════════════════════════════════════════════════════════════════════════
// Find Python
// ═══════════════════════════════════════════════════════════════════════════════

function findPython() {
  // Project venv
  if (fs.existsSync(VENV_PYTHON)) return VENV_PYTHON;

  // Linux/macOS venv
  const unixVenv = path.join(ROOT, "ai", "venv", "bin", "python");
  if (fs.existsSync(unixVenv)) return unixVenv;

  // System Python
  const test = spawnSync(DEFAULT_PYTHON, ["--version"], { encoding: "utf8" });
  if (test.status === 0) return DEFAULT_PYTHON;

  // Fallback
  const py3 = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (py3.status === 0) return "python3";

  console.error("ERROR: Python not found!");
  console.error("Install Python 3.10+ or ensure it's in your PATH.");
  process.exit(1);
}

// ═══════════════════════════════════════════════════════════════════════════════
// Load presets (for display)
// ═══════════════════════════════════════════════════════════════════════════════

function loadPresets() {
  try {
    if (fs.existsSync(PRESETS_FILE)) {
      const data = JSON.parse(fs.readFileSync(PRESETS_FILE, "utf8"));
      // Filter out _meta key
      const presets = {};
      for (const [k, v] of Object.entries(data)) {
        if (!k.startsWith("_")) presets[k] = v;
      }
      return presets;
    }
  } catch (e) {
    // Ignore
  }
  return {};
}

// ═══════════════════════════════════════════════════════════════════════════════
// Execute
// ═══════════════════════════════════════════════════════════════════════════════

function run() {
  const python = findPython();

  // Verify Python script exists
  if (!fs.existsSync(SCRIPT_PATH)) {
    console.error(`ERROR: Python script not found: ${SCRIPT_PATH}`);
    console.error("Ensure ai/speed_ramp/speed_effects.py exists.");
    process.exit(1);
  }

  // Build description
  let desc;
  if (preset) {
    const presets = loadPresets();
    const p = presets[preset];
    desc = p ? `Preset: ${preset} — ${p.description}` : `Preset: ${preset}`;
  } else {
    desc = `Effect: ${effect}`;
    if (factor) desc += ` (${factor}x)`;
    if (direction) desc += ` [${direction}]`;
  }

  // Banner
  console.log(`\n${"═".repeat(64)}`);
  console.log("  ReelNex Speed & Motion Effects (Node.js Bridge)");
  console.log(`${"═".repeat(64)}`);
  console.log(`  Python:  ${python}`);
  console.log(`  Script:  ${SCRIPT_PATH}`);
  console.log(`  Input:   ${input}`);
  console.log(`  Output:  ${output}`);
  console.log(`  ${desc}`);
  if (duration && effect === "ken_burns") console.log(`  Duration: ${duration}s`);
  console.log(`${"═".repeat(64)}\n`);

  // Build Python command
  const cmd = [
    SCRIPT_PATH,
    "--input", path.resolve(input),
    "--output", path.resolve(output),
  ];

  if (preset) {
    cmd.push("--preset", preset);
  } else {
    cmd.push("--effect", effect);
  }

  // Append optional parameters
  if (factor)     cmd.push("--factor", factor);
  if (duration)   cmd.push("--duration", duration);
  if (direction)  cmd.push("--direction", direction);
  if (easing)     cmd.push("--easing", easing);
  if (fps)        cmd.push("--fps", fps);
  if (width)      cmd.push("--width", width);
  if (height)     cmd.push("--height", height);
  if (rampStart)  cmd.push("--ramp-start", rampStart);
  if (rampEnd)    cmd.push("--ramp-end", rampEnd);
  if (timestamp)  cmd.push("--timestamp", timestamp);
  if (noAudio)    cmd.push("--no-audio");

  // Ken Burns overrides
  if (startScale) cmd.push("--start-scale", startScale);
  if (endScale)   cmd.push("--end-scale", endScale);
  if (startX)     cmd.push("--start-x", startX);
  if (startY)     cmd.push("--start-y", startY);
  if (endX)       cmd.push("--end-x", endX);
  if (endY)       cmd.push("--end-y", endY);

  // Execute Python
  const startTime = Date.now();
  const result = spawnSync(python, cmd, {
    encoding: "utf8",
    cwd: ROOT,
    stdio: "inherit",
    timeout: 3600000, // 1 hour
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  if (result.status === 0) {
    console.log(`\n${"═".repeat(64)}`);
    console.log(`  ✅ Speed effect complete!`);
    console.log(`  Total time: ${elapsed}s`);

    const resolvedOutput = path.resolve(output);
    if (fs.existsSync(resolvedOutput)) {
      const sizeMB = (fs.statSync(resolvedOutput).size / (1024 * 1024)).toFixed(1);
      console.log(`  Output: ${resolvedOutput} (${sizeMB} MB)`);
    }
    console.log(`${"═".repeat(64)}\n`);
  } else {
    console.error(`\n  ❌ Speed effect failed (exit code: ${result.status})`);
    console.error(`  Time: ${elapsed}s`);
    if (result.error) console.error(`  Error: ${result.error.message}`);
    process.exit(result.status || 1);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Programmatic API (for require() from other Node.js modules)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Apply a speed/motion effect programmatically.
 *
 * @param {Object} options
 * @param {string} options.input - Input file path
 * @param {string} options.output - Output file path
 * @param {string} [options.effect] - Effect name
 * @param {string} [options.preset] - Preset name (alternative to effect)
 * @param {number} [options.factor] - Speed factor
 * @param {number} [options.duration] - Duration in seconds
 * @param {string} [options.direction] - Ken Burns direction
 * @param {string} [options.easing] - Easing type
 * @param {number} [options.fps] - Output FPS
 * @param {number} [options.width] - Output width
 * @param {number} [options.height] - Output height
 * @param {number} [options.rampStart] - Speed ramp start
 * @param {number} [options.rampEnd] - Speed ramp end
 * @param {boolean} [options.noAudio] - Strip audio
 * @returns {{ success: boolean, output: string, elapsed: number }}
 */
function applyEffect(options) {
  const python = findPython();

  if (!fs.existsSync(SCRIPT_PATH)) {
    return { success: false, error: "speed_effects.py not found" };
  }

  const cmd = [
    SCRIPT_PATH,
    "--input", path.resolve(options.input),
    "--output", path.resolve(options.output),
  ];

  if (options.preset) {
    cmd.push("--preset", options.preset);
  } else if (options.effect) {
    cmd.push("--effect", options.effect);
  } else {
    return { success: false, error: "No effect or preset specified" };
  }

  if (options.factor)    cmd.push("--factor", String(options.factor));
  if (options.duration)  cmd.push("--duration", String(options.duration));
  if (options.direction) cmd.push("--direction", options.direction);
  if (options.easing)    cmd.push("--easing", options.easing);
  if (options.fps)       cmd.push("--fps", String(options.fps));
  if (options.width)     cmd.push("--width", String(options.width));
  if (options.height)    cmd.push("--height", String(options.height));
  if (options.rampStart) cmd.push("--ramp-start", String(options.rampStart));
  if (options.rampEnd)   cmd.push("--ramp-end", String(options.rampEnd));
  if (options.noAudio)   cmd.push("--no-audio");

  const startTime = Date.now();
  const result = spawnSync(python, cmd, {
    encoding: "utf8",
    cwd: ROOT,
    timeout: 3600000,
  });

  const elapsed = (Date.now() - startTime) / 1000;
  const resolvedOutput = path.resolve(options.output);

  if (result.status === 0 && fs.existsSync(resolvedOutput)) {
    return {
      success: true,
      output: resolvedOutput,
      elapsed,
      size: fs.statSync(resolvedOutput).size,
    };
  }

  return {
    success: false,
    error: result.stderr || `Exit code: ${result.status}`,
    elapsed,
  };
}

/**
 * List available presets from presets.json.
 * @returns {Object} Map of preset name → { description, effect, ... }
 */
function listPresets() {
  return loadPresets();
}

/**
 * List available Ken Burns directions.
 * @returns {string[]}
 */
function listDirections() {
  return [...KB_DIRECTIONS];
}

// ═══════════════════════════════════════════════════════════════════════════════
// Entry Point / Export
// ═══════════════════════════════════════════════════════════════════════════════

if (require.main === module) {
  run();
} else {
  module.exports = { applyEffect, listPresets, listDirections, EFFECTS, KB_DIRECTIONS };
}

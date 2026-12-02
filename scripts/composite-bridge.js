/**
 * composite-bridge.js — ReelNex Compositing Bridge (Node.js)
 *
 * Unified bridge for both:
 *   1. Avatar compositing (Pillow-based) — still images on backgrounds
 *   2. Video compositing (FFmpeg-based) — overlays, PiP, lower-thirds, split
 *
 * Avatar Compositing:
 *   node scripts/composite-bridge.js avatar --avatar nobg.png --background "#1B3A5C" --size 1080x1920
 *   node scripts/composite-bridge.js avatar --avatar nobg.png --background preset:midnight-navy
 *   node scripts/composite-bridge.js avatar --avatar nobg.png --background gradient:top:#0A1628,bottom:#1B3A5C
 *   node scripts/composite-bridge.js avatar --avatar nobg.png --background office.jpg --shadow
 *   node scripts/composite-bridge.js avatar --avatar nobg.png --background-all --output ./variants/
 *   node scripts/composite-bridge.js list-backgrounds
 *
 * Video Compositing:
 *   node scripts/composite-bridge.js overlay --fg avatar_nobg.mp4 --bg "#1B3A5C" --output final.mp4
 *   node scripts/composite-bridge.js lower-third --input video.mp4 --name "Bala" --title "Founder" --output final.mp4
 *   node scripts/composite-bridge.js text --input video.mp4 --text "Subscribe!" --position top-right --output final.mp4
 *   node scripts/composite-bridge.js pip --main gameplay.mp4 --pip facecam.mp4 --corner bottom-right --output final.mp4
 *   node scripts/composite-bridge.js split --left cam1.mp4 --right cam2.mp4 --output split.mp4
 */

"use strict";

const { spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const ROOT = path.join(__dirname, "..");
const AVATAR_SCRIPT = path.join(ROOT, "ai", "compositing", "composite_avatar.py");
const VIDEO_SCRIPT = path.join(ROOT, "ai", "compositing", "composite.py");
const VENV_PYTHON = path.join(ROOT, "ai", "venv", "Scripts", "python.exe");
const DEFAULT_PYTHON = process.platform === "win32" ? "python" : "python3";

// Commands routing
const AVATAR_COMMANDS = new Set(["avatar", "list-backgrounds"]);
const VIDEO_COMMANDS = new Set(["overlay", "lower-third", "text", "pip", "split"]);
const ALL_COMMANDS = [...AVATAR_COMMANDS, ...VIDEO_COMMANDS];

// ─── Args ────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);

// First positional arg is the command
const command = args[0] && !args[0].startsWith("--") ? args[0] : null;
const cmdArgs = command ? args.slice(1) : args;

function getArg(flag, def) {
  const i = cmdArgs.indexOf(flag);
  return i !== -1 && cmdArgs[i + 1] ? cmdArgs[i + 1] : def;
}

function hasFlag(flag) {
  return cmdArgs.includes(flag);
}

// ─── Validation ──────────────────────────────────────────────────────────────
if (!command || !ALL_COMMANDS.includes(command)) {
  console.error(`
ReelNex Compositing Bridge — Node.js
══════════════════════════════════════════════════════════════

Usage:
  node scripts/composite-bridge.js <command> [options]

Avatar Compositing (still images):
  avatar          Composite transparent avatar onto background
  list-backgrounds  Show available background presets

Video Compositing (FFmpeg):
  overlay         Layer foreground (no BG) on background
  lower-third     Add animated name bar
  text            Add text overlay at position
  pip             Picture-in-picture (small in corner)
  split           Split screen (2 videos side by side)

─────────────────────────────────────────────────────────────
avatar:
  --avatar, -a <path>       Input avatar (transparent PNG)
  --background, --bg <spec> Background: hex color, gradient, preset, or image
  --background-all          Render on ALL presets from backgrounds.json
  --output, -o <path>       Output file/directory
  --size, -s <WxH>          Canvas size (default: 1080x1920)
  --position <pos>          center, top-center, bottom-center, top-left, etc.
  --scale <n>               Avatar scale 0.1-2.0 (default: 0.9)
  --offset-x <px>           Horizontal offset
  --offset-y <px>           Vertical offset
  --shadow                  Add drop shadow
  --shadow-opacity <n>      Shadow opacity 0-1
  --shadow-blur <n>         Shadow blur radius
  --border-radius <px>      Round avatar corners
  --quality <n>             JPEG quality 1-100

overlay:
  --fg <path>               Foreground video/image (transparent)
  --bg <path|color>         Background file or hex color
  --output, -o <path>       Output file
  --fg-scale <n>            Foreground scale (0.5-2.0)
  --position <pos>          center, bottom-center, top-center
  --width <px>              Output width
  --height <px>             Output height

lower-third:
  --input, -i <path>        Input video
  --name <text>             Name to display
  --title <text>            Title/subtitle
  --output, -o <path>       Output file
  --bar-color <hex>         Bar color with alpha
  --text-color <color>      Text color
  --font-size <n>           Font size
  --start <sec>             Start time
  --end <sec>               End time
  --no-animate              Disable animation

text:
  --input, -i <path>        Input video
  --text <string>           Text to overlay
  --output, -o <path>       Output file
  --position <pos>          Position (e.g., top-right)
  --font-size <n>           Font size
  --font-color <color>      Font color
  --bg-opacity <n>          Box opacity (0-1)
  --start <sec>             Start time
  --end <sec>               End time

pip:
  --main <path>             Main/background video
  --pip <path>              PiP overlay video
  --output, -o <path>       Output file
  --corner <pos>            Corner position
  --pip-scale <n>           PiP size fraction (0.1-0.5)
  --margin <px>             Margin from edge
  --border <px>             Border width
  --border-color <col>      Border color
  --shape <type>            rect or circle

split:
  --left <path>             Left/top video
  --right <path>            Right/bottom video
  --output, -o <path>       Output file
  --orientation <dir>       horizontal or vertical
  --width <px>              Output width
  --height <px>             Output height
  --gap <px>                Gap between videos

Examples:
  node scripts/composite-bridge.js avatar --avatar nobg.png --bg "#1B3A5C" -o avatar_final.png
  node scripts/composite-bridge.js avatar --avatar nobg.png --bg preset:ocean-depth --shadow -o hero.png
  node scripts/composite-bridge.js avatar --avatar nobg.png --background-all -o ./variants/
  node scripts/composite-bridge.js list-backgrounds
  node scripts/composite-bridge.js overlay --fg avatar.mp4 --bg "#1B3A5C" -o final.mp4
  node scripts/composite-bridge.js pip --main main.mp4 --pip cam.mp4 --corner bottom-right -o out.mp4
`);
  process.exit(1);
}

// ─── Find Python ─────────────────────────────────────────────────────────────
function findPython() {
  // Project venv
  if (fs.existsSync(VENV_PYTHON)) return VENV_PYTHON;

  // TTS venv (shared deps)
  const ttsVenv = path.join(ROOT, "ai", "tts", "venv_tts", "Scripts", "python.exe");
  if (fs.existsSync(ttsVenv)) return ttsVenv;

  // System Python
  const test = spawnSync(DEFAULT_PYTHON, ["--version"], { encoding: "utf8" });
  if (test.status === 0) return DEFAULT_PYTHON;

  console.error("ERROR: Python not found!");
  console.error("Install Python 3.10+ or run: ai\\setup.bat");
  process.exit(1);
}

// ═══════════════════════════════════════════════════════════════════════════════
// AVATAR COMPOSITING
// ═══════════════════════════════════════════════════════════════════════════════

function buildAvatarCommand() {
  const cmd = [AVATAR_SCRIPT];

  if (command === "list-backgrounds") {
    cmd.push("--list-backgrounds");
    return cmd;
  }

  // Required: --avatar
  const avatar = getArg("--avatar", getArg("-a", null));
  if (!avatar) {
    console.error("ERROR: avatar command requires --avatar <path>");
    process.exit(1);
  }
  cmd.push("--avatar", path.resolve(avatar));

  // Background
  const bgAll = hasFlag("--background-all");
  const background = getArg("--background", getArg("--bg", getArg("-b", null)));

  if (bgAll) {
    cmd.push("--background-all");
  } else if (background) {
    // Don't resolve paths for colors, gradients, presets
    if (background.startsWith("#") || background.startsWith("gradient:") || background.startsWith("preset:")) {
      cmd.push("--background", background);
    } else {
      cmd.push("--background", path.resolve(background));
    }
  } else {
    console.error("ERROR: avatar command requires --background or --background-all");
    process.exit(1);
  }

  // Output
  const output = getArg("--output", getArg("-o", null));
  if (output) {
    cmd.push("--output", path.resolve(output));
  }

  // Optional flags
  const size = getArg("--size", getArg("-s", null));
  const position = getArg("--position", null);
  const scale = getArg("--scale", null);
  const offsetX = getArg("--offset-x", null);
  const offsetY = getArg("--offset-y", null);
  const shadowOpacity = getArg("--shadow-opacity", null);
  const shadowBlur = getArg("--shadow-blur", null);
  const borderRadius = getArg("--border-radius", null);
  const quality = getArg("--quality", null);

  if (size) cmd.push("--size", size);
  if (position) cmd.push("--position", position);
  if (scale) cmd.push("--scale", scale);
  if (offsetX) cmd.push("--offset-x", offsetX);
  if (offsetY) cmd.push("--offset-y", offsetY);
  if (hasFlag("--shadow")) cmd.push("--shadow");
  if (shadowOpacity) cmd.push("--shadow-opacity", shadowOpacity);
  if (shadowBlur) cmd.push("--shadow-blur", shadowBlur);
  if (borderRadius) cmd.push("--border-radius", borderRadius);
  if (quality) cmd.push("--quality", quality);

  return cmd;
}

// ═══════════════════════════════════════════════════════════════════════════════
// VIDEO COMPOSITING
// ═══════════════════════════════════════════════════════════════════════════════

function buildVideoCommand() {
  const output = getArg("--output", getArg("-o", null));
  if (!output) {
    console.error(`ERROR: ${command} requires --output`);
    process.exit(1);
  }

  const cmd = [VIDEO_SCRIPT, command];

  switch (command) {
    case "overlay": {
      const fg = getArg("--fg", null);
      const bg = getArg("--bg", null);
      if (!fg || !bg) {
        console.error("ERROR: overlay requires --fg and --bg");
        process.exit(1);
      }
      cmd.push("--fg", path.resolve(fg));
      if (bg.startsWith("#") || bg.startsWith("0x")) {
        cmd.push("--bg", bg);
      } else {
        cmd.push("--bg", path.resolve(bg));
      }
      cmd.push("--output", path.resolve(output));

      const fgScale = getArg("--fg-scale", null);
      const position = getArg("--position", null);
      const width = getArg("--width", null);
      const height = getArg("--height", null);
      if (fgScale) cmd.push("--fg-scale", fgScale);
      if (position) cmd.push("--position", position);
      if (width) cmd.push("--width", width);
      if (height) cmd.push("--height", height);
      break;
    }

    case "lower-third": {
      const input = getArg("--input", getArg("-i", null));
      const name = getArg("--name", null);
      if (!input || !name) {
        console.error("ERROR: lower-third requires --input and --name");
        process.exit(1);
      }
      cmd.push("--input", path.resolve(input));
      cmd.push("--output", path.resolve(output));
      cmd.push("--name", name);

      const title = getArg("--title", null);
      const barColor = getArg("--bar-color", null);
      const textColor = getArg("--text-color", null);
      const fontSize = getArg("--font-size", null);
      const start = getArg("--start", null);
      const end = getArg("--end", null);
      if (title) cmd.push("--title", title);
      if (barColor) cmd.push("--bar-color", barColor);
      if (textColor) cmd.push("--text-color", textColor);
      if (fontSize) cmd.push("--font-size", fontSize);
      if (start) cmd.push("--start", start);
      if (end) cmd.push("--end", end);
      if (hasFlag("--no-animate")) cmd.push("--no-animate");
      break;
    }

    case "text": {
      const input = getArg("--input", getArg("-i", null));
      const text = getArg("--text", null);
      if (!input || !text) {
        console.error("ERROR: text requires --input and --text");
        process.exit(1);
      }
      cmd.push("--input", path.resolve(input));
      cmd.push("--output", path.resolve(output));
      cmd.push("--text", text);

      const position = getArg("--position", null);
      const fontSize = getArg("--font-size", null);
      const fontColor = getArg("--font-color", null);
      const bgOpacity = getArg("--bg-opacity", null);
      const start = getArg("--start", null);
      const end = getArg("--end", null);
      if (position) cmd.push("--position", position);
      if (fontSize) cmd.push("--font-size", fontSize);
      if (fontColor) cmd.push("--font-color", fontColor);
      if (bgOpacity) cmd.push("--bg-opacity", bgOpacity);
      if (start) cmd.push("--start", start);
      if (end) cmd.push("--end", end);
      break;
    }

    case "pip": {
      const main = getArg("--main", null);
      const pip = getArg("--pip", null);
      if (!main || !pip) {
        console.error("ERROR: pip requires --main and --pip");
        process.exit(1);
      }
      cmd.push("--main", path.resolve(main));
      cmd.push("--pip", path.resolve(pip));
      cmd.push("--output", path.resolve(output));

      const corner = getArg("--corner", null);
      const pipScale = getArg("--pip-scale", null);
      const margin = getArg("--margin", null);
      const border = getArg("--border", null);
      const borderColor = getArg("--border-color", null);
      const shape = getArg("--shape", null);
      if (corner) cmd.push("--corner", corner);
      if (pipScale) cmd.push("--pip-scale", pipScale);
      if (margin) cmd.push("--margin", margin);
      if (border) cmd.push("--border", border);
      if (borderColor) cmd.push("--border-color", borderColor);
      if (shape) cmd.push("--shape", shape);
      break;
    }

    case "split": {
      const left = getArg("--left", null);
      const right = getArg("--right", null);
      if (!left || !right) {
        console.error("ERROR: split requires --left and --right");
        process.exit(1);
      }
      cmd.push("--left", path.resolve(left));
      cmd.push("--right", path.resolve(right));
      cmd.push("--output", path.resolve(output));

      const orientation = getArg("--orientation", null);
      const width = getArg("--width", null);
      const height = getArg("--height", null);
      const gap = getArg("--gap", null);
      if (orientation) cmd.push("--orientation", orientation);
      if (width) cmd.push("--width", width);
      if (height) cmd.push("--height", height);
      if (gap) cmd.push("--gap", gap);
      break;
    }
  }

  return cmd;
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXECUTE
// ═══════════════════════════════════════════════════════════════════════════════

function run() {
  const python = findPython();
  const isAvatar = AVATAR_COMMANDS.has(command);
  const scriptPath = isAvatar ? AVATAR_SCRIPT : VIDEO_SCRIPT;
  const cmd = isAvatar ? buildAvatarCommand() : buildVideoCommand();

  // Verify script exists
  if (!fs.existsSync(scriptPath)) {
    console.error(`ERROR: Python script not found: ${scriptPath}`);
    console.error(`Ensure the ai/compositing/ module is set up.`);
    process.exit(1);
  }

  console.log(`\n${"═".repeat(60)}`);
  console.log(`  ReelNex Compositing Bridge`);
  console.log(`${"═".repeat(60)}`);
  console.log(`  Python: ${python}`);
  console.log(`  Mode: ${isAvatar ? "Avatar (Pillow)" : "Video (FFmpeg)"}`);
  console.log(`  Command: ${command}`);
  console.log(`${"═".repeat(60)}\n`);

  // Execute
  const startTime = Date.now();
  const result = spawnSync(python, cmd, {
    encoding: "utf8",
    cwd: ROOT,
    stdio: "inherit",
    timeout: 1800000, // 30 min
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  if (result.status === 0) {
    console.log(`\n${"═".repeat(60)}`);
    console.log(`  ✅ Compositing complete! (${elapsed}s)`);
    console.log(`${"═".repeat(60)}`);
  } else {
    console.error(`\n  ❌ Compositing failed (exit code: ${result.status})`);
    console.error(`  Time: ${elapsed}s`);
    if (result.error) console.error(`  Error: ${result.error.message}`);
    process.exit(result.status || 1);
  }
}

// ─── Execute ─────────────────────────────────────────────────────────────────
run();

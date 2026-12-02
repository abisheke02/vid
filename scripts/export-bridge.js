/**
 * export-bridge.js — Node.js bridge for ReelNex Multi-Format Video Export
 *
 * Bridges the Electron/Node.js app layer to ai/export/export_formats.py.
 * Supports both CLI usage and programmatic (IPC) invocation.
 *
 * CLI Usage:
 *   node scripts/export-bridge.js --input video.mp4 --formats 9:16,16:9,1:1 --output-dir exports/
 *   node scripts/export-bridge.js --input video.mp4 --formats 9:16 --quality high --watermark logo.png
 *   node scripts/export-bridge.js --input video.mp4 --info
 *   node scripts/export-bridge.js --list-formats
 *
 * Programmatic Usage:
 *   const { exportFormats } = require('./scripts/export-bridge');
 *   const result = await exportFormats({ input: 'video.mp4', formats: ['9:16', '1:1'] });
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

// ─── Paths ────────────────────────────────────────────────────────────────────

const ROOT = path.join(__dirname, "..");
const AI_DIR = path.join(ROOT, "ai");
const EXPORT_SCRIPT = path.join(AI_DIR, "export", "export_formats.py");
const FORMAT_CONFIGS = path.join(AI_DIR, "export", "format_configs.json");

// ─── Python Discovery ─────────────────────────────────────────────────────────

function findPython() {
  const candidates = [
    path.join(AI_DIR, "venv", "Scripts", "python.exe"),   // Windows venv
    path.join(AI_DIR, "venv", "bin", "python3"),          // Linux/Mac venv
    path.join(AI_DIR, "venv", "bin", "python"),           // Linux/Mac alt
    path.join(AI_DIR, ".venv", "Scripts", "python.exe"),  // .venv Windows
    path.join(AI_DIR, ".venv", "bin", "python3"),         // .venv Linux
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  // Fallback: system Python
  const systemPython = process.platform === "win32" ? "python" : "python3";
  try {
    const check = spawnSync(systemPython, ["--version"], { stdio: "pipe" });
    if (check.status === 0) return systemPython;
  } catch (_) { /* ignore */ }

  console.error("[ERROR] Python not found. Run ai/setup.bat to create the venv.");
  process.exit(1);
}

// ─── Validation ───────────────────────────────────────────────────────────────

function validateSetup() {
  if (!fs.existsSync(EXPORT_SCRIPT)) {
    console.error(`[ERROR] Export script not found: ${EXPORT_SCRIPT}`);
    console.error("  Ensure ai/export/export_formats.py exists.");
    process.exit(1);
  }
  if (!fs.existsSync(FORMAT_CONFIGS)) {
    console.error(`[ERROR] Format config not found: ${FORMAT_CONFIGS}`);
    console.error("  Ensure ai/export/format_configs.json exists.");
    process.exit(1);
  }
}

// ─── CLI Argument Parser ──────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = argv || process.argv.slice(2);
  const parsed = {
    input: null,
    formats: "9:16,16:9,1:1",
    quality: "standard",
    outputDir: null,
    strategy: null,
    watermark: null,
    wmPosition: "bottom-right",
    wmOpacity: 0.6,
    wmSize: 0.12,
    info: false,
    listFormats: false,
    verbose: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--input":
      case "-i":
        parsed.input = args[++i];
        break;
      case "--formats":
      case "-f":
        parsed.formats = args[++i];
        break;
      case "--quality":
      case "-q":
        parsed.quality = args[++i];
        break;
      case "--output-dir":
      case "-o":
        parsed.outputDir = args[++i];
        break;
      case "--strategy":
      case "-s":
        parsed.strategy = args[++i];
        break;
      case "--watermark":
      case "-w":
        parsed.watermark = args[++i];
        break;
      case "--wm-position":
        parsed.wmPosition = args[++i];
        break;
      case "--wm-opacity":
        parsed.wmOpacity = parseFloat(args[++i]);
        break;
      case "--wm-size":
        parsed.wmSize = parseFloat(args[++i]);
        break;
      case "--info":
        parsed.info = true;
        break;
      case "--list-formats":
        parsed.listFormats = true;
        break;
      case "--verbose":
      case "-v":
        parsed.verbose = true;
        break;
      case "--json":
        parsed.json = true;
        break;
      case "--help":
      case "-h":
        parsed.help = true;
        break;
    }
  }

  return parsed;
}

// ─── Build Python Args ────────────────────────────────────────────────────────

function buildPythonArgs(parsed) {
  const pyArgs = [EXPORT_SCRIPT];

  if (parsed.listFormats) {
    pyArgs.push("--list-formats");
    return pyArgs;
  }

  if (!parsed.input) {
    console.error("[ERROR] --input is required. Use --help for usage.");
    process.exit(1);
  }

  const inputPath = path.resolve(parsed.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`[ERROR] Input file not found: ${inputPath}`);
    process.exit(1);
  }

  pyArgs.push("--input", inputPath);

  if (parsed.info) {
    pyArgs.push("--info");
    return pyArgs;
  }

  pyArgs.push("--formats", parsed.formats);
  pyArgs.push("--quality", parsed.quality);

  if (parsed.outputDir) {
    pyArgs.push("--output-dir", path.resolve(parsed.outputDir));
  }

  if (parsed.strategy) {
    pyArgs.push("--strategy", parsed.strategy);
  }

  if (parsed.watermark) {
    const wmPath = path.resolve(parsed.watermark);
    if (!fs.existsSync(wmPath)) {
      console.error(`[ERROR] Watermark file not found: ${wmPath}`);
      process.exit(1);
    }
    pyArgs.push("--watermark", wmPath);
    pyArgs.push("--wm-position", parsed.wmPosition);
    pyArgs.push("--wm-opacity", String(parsed.wmOpacity));
    pyArgs.push("--wm-size", String(parsed.wmSize));
  }

  if (parsed.verbose) {
    pyArgs.push("--verbose");
  }

  if (parsed.json) {
    pyArgs.push("--json");
  }

  return pyArgs;
}

// ─── Programmatic API (async) ─────────────────────────────────────────────────

/**
 * Export video to multiple formats programmatically.
 *
 * @param {Object} options
 * @param {string} options.input - Input video file path
 * @param {string[]} [options.formats] - Aspect ratios (default: ['9:16', '16:9', '1:1'])
 * @param {string} [options.quality] - Quality preset (draft|standard|high|ultra)
 * @param {string} [options.outputDir] - Output directory
 * @param {string} [options.strategy] - Crop strategy override
 * @param {string} [options.watermark] - Watermark image path
 * @param {string} [options.wmPosition] - Watermark position
 * @param {number} [options.wmOpacity] - Watermark opacity
 * @param {number} [options.wmSize] - Watermark size fraction
 * @param {function} [options.onProgress] - Progress callback (line) => {}
 * @returns {Promise<{success: boolean, results: Array, manifest?: string}>}
 */
async function exportFormats(options = {}) {
  validateSetup();
  const python = findPython();

  const formats = (options.formats || ["9:16", "16:9", "1:1"]).join(",");

  const args = buildPythonArgs({
    input: options.input,
    formats: formats,
    quality: options.quality || "standard",
    outputDir: options.outputDir || null,
    strategy: options.strategy || null,
    watermark: options.watermark || null,
    wmPosition: options.wmPosition || "bottom-right",
    wmOpacity: options.wmOpacity || 0.6,
    wmSize: options.wmSize || 0.12,
    verbose: options.verbose || false,
    json: true,  // Always get JSON for programmatic use
    info: false,
    listFormats: false,
    help: false,
  });

  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";

    const proc = spawn(python, args, {
      cwd: AI_DIR,
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
    });

    proc.stdout.on("data", (data) => {
      const text = data.toString();
      stdout += text;
      if (options.onProgress) {
        text.split("\n").filter(Boolean).forEach(options.onProgress);
      }
    });

    proc.stderr.on("data", (data) => {
      stderr += data.toString();
      if (options.onProgress) {
        data.toString().split("\n").filter(Boolean).forEach(options.onProgress);
      }
    });

    proc.on("close", (code) => {
      // Try to parse JSON from stdout (may contain non-JSON progress lines before it)
      let result = null;
      try {
        // Find JSON block in output (starts with { and ends with })
        const jsonMatch = stdout.match(/\{[\s\S]*"results"[\s\S]*\}$/m);
        if (jsonMatch) {
          result = JSON.parse(jsonMatch[0]);
        }
      } catch (_) { /* ignore parse errors */ }

      if (code === 0 || result) {
        resolve({
          success: code === 0,
          exitCode: code,
          results: result ? result.results : [],
          allSuccess: result ? result.all_success : code === 0,
          stdout: stdout,
          stderr: stderr,
        });
      } else {
        reject(new Error(
          `Export failed (exit code ${code}):\n${stderr || stdout}`
        ));
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn Python: ${err.message}`));
    });
  });
}

/**
 * Get video info programmatically.
 * @param {string} inputPath - Path to video file
 * @returns {Object} Video info
 */
function getVideoInfo(inputPath) {
  validateSetup();
  const python = findPython();
  const absPath = path.resolve(inputPath);

  const result = spawnSync(python, [EXPORT_SCRIPT, "--input", absPath, "--info"], {
    cwd: AI_DIR,
    encoding: "utf-8",
    timeout: 30000,
  });

  return {
    success: result.status === 0,
    output: result.stdout || "",
    error: result.stderr || "",
  };
}

/**
 * List available formats.
 * @returns {Object} Format listing
 */
function listFormats() {
  // Read directly from JSON config for speed
  if (fs.existsSync(FORMAT_CONFIGS)) {
    const config = JSON.parse(fs.readFileSync(FORMAT_CONFIGS, "utf-8"));
    return {
      formats: Object.keys(config.formats).map((key) => ({
        id: key,
        name: config.formats[key].name,
        resolution: config.formats[key].resolutions.hd,
        platforms: config.formats[key].platforms,
        defaultStrategy: config.formats[key].crop_strategy,
      })),
      qualities: Object.keys(config.quality_presets).map((key) => ({
        id: key,
        label: config.quality_presets[key].label,
        crf: config.quality_presets[key].crf,
      })),
      strategies: Object.keys(config.crop_strategies),
    };
  }
  return { formats: [], qualities: [], strategies: [] };
}

// ─── CLI Entry Point ──────────────────────────────────────────────────────────

function showHelp() {
  console.log(`
╔══════════════════════════════════════════════════════════════╗
║  ReelNex Multi-Format Export Bridge                         ║
╚══════════════════════════════════════════════════════════════╝

Usage:
  node scripts/export-bridge.js --input <video> --formats <ratios> [options]

Options:
  --input, -i          Input video file (required)
  --formats, -f        Comma-separated aspect ratios (default: 9:16,16:9,1:1)
  --quality, -q        Quality: draft, standard, high, ultra (default: standard)
  --output-dir, -o     Output directory (default: exports/ next to input)
  --strategy, -s       Crop strategy: center-crop, pad-blur, smart-crop, stretch
  --watermark, -w      Watermark/logo image (PNG with alpha)
  --wm-position        Watermark position (default: bottom-right)
  --wm-opacity         Watermark opacity 0.0-1.0 (default: 0.6)
  --wm-size            Watermark size as width fraction (default: 0.12)
  --info               Show video info and exit
  --list-formats       Show available formats and exit
  --verbose, -v        Verbose logging
  --json               Output results as JSON
  --help, -h           Show this help

Examples:
  node scripts/export-bridge.js --input video.mp4 --formats 9:16,16:9,1:1 --output-dir exports/
  node scripts/export-bridge.js --input video.mp4 --formats 9:16 --quality high
  node scripts/export-bridge.js --input video.mp4 --formats 16:9,1:1 --watermark logo.png
  node scripts/export-bridge.js --input video.mp4 --info
  node scripts/export-bridge.js --list-formats
`);
}

function main() {
  const parsed = parseArgs();

  if (parsed.help) {
    showHelp();
    process.exit(0);
  }

  validateSetup();
  const python = findPython();
  const pyArgs = buildPythonArgs(parsed);

  // Header
  if (!parsed.json && !parsed.info && !parsed.listFormats) {
    console.log("\n\u2554" + "\u2550".repeat(62) + "\u2557");
    console.log("\u2551  ReelNex Multi-Format Export Bridge" + " ".repeat(26) + "\u2551");
    console.log("\u255a" + "\u2550".repeat(62) + "\u255d\n");
    console.log(`  Input:   ${parsed.input ? path.basename(parsed.input) : "(none)"}`);
    console.log(`  Formats: ${parsed.formats}`);
    console.log(`  Quality: ${parsed.quality}`);
    console.log(`  Python:  ${python}`);
    console.log("");
  }

  // Execute synchronously for CLI
  const result = spawnSync(python, pyArgs, {
    cwd: AI_DIR,
    stdio: "inherit",
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
    timeout: 7200000, // 2 hours
  });

  if (result.error) {
    console.error(`\n[ERROR] Failed to execute Python: ${result.error.message}`);
    if (result.error.code === "ENOENT") {
      console.error("  Python not found. Run ai/setup.bat first.");
    }
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`\n[ERROR] Export failed with exit code: ${result.status}`);
    process.exit(result.status || 1);
  }

  if (!parsed.json && !parsed.info && !parsed.listFormats) {
    console.log("\n[\u2713] Export complete!");
  }
  process.exit(0);
}

// ─── Module Exports ───────────────────────────────────────────────────────────

module.exports = {
  exportFormats,
  getVideoInfo,
  listFormats,
  findPython,
  parseArgs,
};

// Run CLI if executed directly
if (require.main === module) {
  main();
}

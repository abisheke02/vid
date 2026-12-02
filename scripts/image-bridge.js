/**
 * image-bridge.js — Node.js bridge for ReelNex AI Image Generation
 * =================================================================
 * Spawns the Python SDXL-Turbo pipeline to generate images from text prompts.
 * Fully local — no API keys, no cloud costs.
 *
 * Features:
 *   - Named presets (avatar_background, youtube_thumbnail, broll_scene, etc.)
 *   - Arbitrary WxH sizes (e.g., 1080x1920, 1920x1080)
 *   - Batch generation from JSON
 *   - Structured JSON output for programmatic consumption
 *   - Graceful GPU/CPU fallback (handled by Python layer)
 *
 * Usage:
 *   node scripts/image-bridge.js --prompt "office background" --output bg.png --size 1080x1920
 *   node scripts/image-bridge.js --preset avatar_background --prompt "soft gradient"
 *   node scripts/image-bridge.js --preset youtube_thumbnail --prompt "tech review setup"
 *   node scripts/image-bridge.js --preset broll_scene --prompt "city traffic at night"
 *   node scripts/image-bridge.js --batch prompts.json --output ./thumbnails
 *   node scripts/image-bridge.js --list-presets
 *
 * Programmatic:
 *   const { generateImage } = require("./scripts/image-bridge");
 *   const result = await generateImage({ prompt: "sunset", size: "1920x1080" });
 */

"use strict";

const fs   = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

try { require("dotenv").config({ path: path.join(__dirname, "../.env") }); } catch (_) {}

// ─── Paths ──────────────────────────────────────────────────────────────────────

const ROOT         = path.join(__dirname, "..");
const AI_DIR       = path.join(ROOT, "ai");
const SCRIPT       = path.join(AI_DIR, "image", "generate_image.py");
const PRESETS_FILE = path.join(AI_DIR, "image", "image_presets.json");
const DEFAULT_OUT  = path.join(ROOT, "assets", "generated");

// ─── Find Python ────────────────────────────────────────────────────────────────

function findPython() {
  const candidates = [
    path.join(AI_DIR, "venv", "Scripts", "python.exe"),  // Windows
    path.join(AI_DIR, "venv", "bin", "python"),          // Linux/Mac
    path.join(AI_DIR, "venv", "bin", "python3"),         // Linux/Mac alt
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  // Fallback to system Python
  const systemPython = process.platform === "win32" ? "python" : "python3";
  console.warn(`[WARN] Venv not found at ${path.join(AI_DIR, "venv")}`);
  console.warn(`  Using system Python: ${systemPython}`);
  console.warn(`  For best results, run: ai\\image\\setup_image.bat`);
  return systemPython;
}

// ─── Load Presets ───────────────────────────────────────────────────────────────

function loadPresets() {
  try {
    if (!fs.existsSync(PRESETS_FILE)) return {};
    const data = JSON.parse(fs.readFileSync(PRESETS_FILE, "utf-8"));
    return data.presets || data;
  } catch (e) {
    console.warn(`[WARN] Could not load presets: ${e.message}`);
    return {};
  }
}

function listPresets() {
  const presets = loadPresets();
  const names = Object.keys(presets);
  if (names.length === 0) {
    console.log("No presets found.");
    return;
  }
  console.log("\nAvailable image presets:");
  console.log("─".repeat(60));
  for (const [name, config] of Object.entries(presets)) {
    const desc = config.description || "";
    const size = config.size || `${config.width || "?"}x${config.height || "?"}`;
    console.log(`  ${name.padEnd(22)} ${size.padEnd(12)} ${desc}`);
  }
  console.log("─".repeat(60));
  console.log("\nUsage: node scripts/image-bridge.js --preset <name> --prompt <text>");
}

// ─── CLI Argument Parsing ───────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = argv || process.argv.slice(2);
  const parsed = {
    prompt: null,
    negativePrompt: null,
    size: null,
    preset: null,
    steps: null,
    guidanceScale: null,
    seed: null,
    count: 1,
    output: null,
    batch: null,
    device: "auto",
    dtype: "auto",
    filename: null,
    json: false,
    listPresets: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case "--prompt": case "-p":
        parsed.prompt = args[++i]; break;
      case "--negative-prompt": case "-n":
        parsed.negativePrompt = args[++i]; break;
      case "--size": case "-s":
        parsed.size = args[++i]; break;
      case "--preset":
        parsed.preset = args[++i]; break;
      case "--steps":
        parsed.steps = parseInt(args[++i], 10); break;
      case "--guidance-scale": case "-g":
        parsed.guidanceScale = parseFloat(args[++i]); break;
      case "--seed":
        parsed.seed = parseInt(args[++i], 10); break;
      case "--count": case "-c":
        parsed.count = parseInt(args[++i], 10); break;
      case "--output": case "-o":
        parsed.output = args[++i]; break;
      case "--batch": case "-b":
        parsed.batch = args[++i]; break;
      case "--device":
        parsed.device = args[++i]; break;
      case "--dtype":
        parsed.dtype = args[++i]; break;
      case "--filename":
        parsed.filename = args[++i]; break;
      case "--json":
        parsed.json = true; break;
      case "--list-presets":
        parsed.listPresets = true; break;
      case "--help": case "-h":
        parsed.help = true; break;
    }
  }

  return parsed;
}

// ─── Programmatic API ───────────────────────────────────────────────────────────

/**
 * Generate an image programmatically.
 *
 * @param {Object} options
 * @param {string} options.prompt - Text prompt (required)
 * @param {string} [options.size] - WxH size string (e.g., "1080x1920")
 * @param {string} [options.preset] - Named preset
 * @param {number} [options.steps] - Inference steps (1-4)
 * @param {number} [options.seed] - Random seed
 * @param {string} [options.negativePrompt] - Negative prompt
 * @param {string} [options.output] - Output file path
 * @param {string} [options.device] - "auto", "cpu", "cuda"
 * @returns {Promise<{success: boolean, output?: string, error?: string, elapsed?: number}>}
 */
function generateImage(options = {}) {
  return new Promise((resolve, reject) => {
    if (!options.prompt && !options.preset) {
      return reject(new Error("prompt or preset is required"));
    }

    if (!fs.existsSync(SCRIPT)) {
      return reject(new Error(
        `Python script not found: ${SCRIPT}\nRun: ai\\image\\setup_image.bat`
      ));
    }

    const python = findPython();
    const pyArgs = [SCRIPT, "--json"];

    if (options.prompt) pyArgs.push("--prompt", options.prompt);
    if (options.preset) pyArgs.push("--preset", options.preset);
    if (options.size) pyArgs.push("--size", String(options.size));
    if (options.steps) pyArgs.push("--steps", String(options.steps));
    if (options.guidanceScale != null) pyArgs.push("--guidance-scale", String(options.guidanceScale));
    if (options.seed != null) pyArgs.push("--seed", String(options.seed));
    if (options.negativePrompt) pyArgs.push("--negative-prompt", options.negativePrompt);
    if (options.output) pyArgs.push("--output", path.resolve(options.output));
    if (options.device) pyArgs.push("--device", options.device);
    if (options.dtype) pyArgs.push("--dtype", options.dtype);
    if (options.count) pyArgs.push("--count", String(options.count));

    const startTime = Date.now();
    let stdout = "";
    let stderr = "";

    const proc = spawn(python, pyArgs, {
      cwd: AI_DIR,
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
      timeout: 600000, // 10 minutes
    });

    proc.stdout.on("data", (data) => { stdout += data.toString(); });
    proc.stderr.on("data", (data) => { stderr += data.toString(); });

    proc.on("close", (code) => {
      const elapsed = (Date.now() - startTime) / 1000;

      if (code === 0) {
        // Try to parse JSON from stdout
        let result = null;
        try {
          // Find JSON array in output
          const jsonMatch = stdout.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            result = JSON.parse(jsonMatch[0]);
          }
        } catch (_) {}

        resolve({
          success: true,
          elapsed,
          result,
          stdout: stdout.trim(),
          stderr: stderr.trim(),
        });
      } else {
        resolve({
          success: false,
          exitCode: code,
          elapsed,
          error: stderr.trim() || stdout.trim() || `Process exited with code ${code}`,
          stdout: stdout.trim(),
          stderr: stderr.trim(),
        });
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn Python: ${err.message}`));
    });
  });
}

/**
 * Generate image synchronously (blocking). Use for CLI.
 */
function generateImageSync(options = {}) {
  if (!fs.existsSync(SCRIPT)) {
    return { success: false, error: `Python script not found: ${SCRIPT}` };
  }

  const python = findPython();
  const pyArgs = [SCRIPT];

  if (options.prompt) pyArgs.push("--prompt", options.prompt);
  if (options.preset) pyArgs.push("--preset", options.preset);
  if (options.size) pyArgs.push("--size", String(options.size));
  if (options.steps) pyArgs.push("--steps", String(options.steps));
  if (options.guidanceScale != null) pyArgs.push("--guidance-scale", String(options.guidanceScale));
  if (options.seed != null) pyArgs.push("--seed", String(options.seed));
  if (options.negativePrompt) pyArgs.push("--negative-prompt", options.negativePrompt);
  if (options.count) pyArgs.push("--count", String(options.count));
  if (options.output) pyArgs.push("--output", path.resolve(options.output));
  if (options.batch) pyArgs.push("--batch", path.resolve(options.batch));
  if (options.device) pyArgs.push("--device", options.device);
  if (options.dtype) pyArgs.push("--dtype", options.dtype);
  if (options.filename) pyArgs.push("--filename", options.filename);
  if (options.json) pyArgs.push("--json");

  const startTime = Date.now();

  const result = spawnSync(python, pyArgs, {
    cwd: AI_DIR,
    stdio: options.inherit ? "inherit" : "pipe",
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
    timeout: 1800000, // 30 minutes for batch
  });

  const elapsed = (Date.now() - startTime) / 1000;

  if (result.error) {
    return {
      success: false,
      error: result.error.message,
      elapsed,
    };
  }

  return {
    success: result.status === 0,
    exitCode: result.status,
    elapsed,
    stdout: result.stdout ? result.stdout.toString().trim() : "",
    stderr: result.stderr ? result.stderr.toString().trim() : "",
  };
}

// ─── CLI Execution ──────────────────────────────────────────────────────────────

function showHelp() {
  console.log(`
ReelNex AI Image Generator — Node.js Bridge
═══════════════════════════════════════════════════════
Generate images from text using SDXL-Turbo (local, free!)

Usage:
  node scripts/image-bridge.js --prompt <text> [options]
  node scripts/image-bridge.js --preset <name> --prompt <text>
  node scripts/image-bridge.js --batch <file.json> --output <dir>

Options:
  --prompt, -p          Text prompt (required unless --batch or --list-presets)
  --preset              Named preset: avatar_background, youtube_thumbnail, broll_scene
  --negative-prompt, -n What to avoid in the image
  --size, -s            WxH (e.g., 1080x1920, 1920x1080) or single int for square
  --steps               Inference steps 1-4 (default: 2)
  --guidance-scale, -g  Guidance scale (default: 0.0)
  --seed                Random seed for reproducibility
  --count, -c           Number of images (default: 1)
  --output, -o          Output file or directory
  --batch, -b           JSON file with batch prompts
  --device              auto, cpu, cuda (default: auto)
  --dtype               auto, float16, float32 (default: auto)
  --filename            Output filename (single generation)
  --json                Output structured JSON results
  --list-presets        Show available presets
  --help, -h            Show this help

Examples:
  node scripts/image-bridge.js --prompt "office background" --output bg.png --size 1080x1920
  node scripts/image-bridge.js --preset avatar_background --prompt "gradient blue purple"
  node scripts/image-bridge.js --preset youtube_thumbnail --prompt "tech gadget review"
  node scripts/image-bridge.js --preset broll_scene --prompt "coffee shop morning light"
  node scripts/image-bridge.js --prompt "product on marble" --size 1024 --steps 4 --seed 42
  node scripts/image-bridge.js --batch prompts.json --output ./thumbnails

Presets:
  avatar_background    1080x1920   Portrait background for talking-head videos
  youtube_thumbnail    1280x720    Eye-catching YouTube thumbnails
  broll_scene          1920x1080   Cinematic B-roll stills
  social_square        1080x1080   Instagram/social media posts
  story_vertical       1080x1920   Stories/Reels vertical format
  product_shot         1024x1024   Clean product photography

Performance:
  GPU (NVIDIA 8+ GB VRAM): ~1-3 seconds per image
  CPU fallback:            ~30-120 seconds per image (auto-capped at 512x512)
`);
}

function main() {
  const args = parseArgs();

  // ─── Help ───
  if (args.help) {
    showHelp();
    process.exit(0);
  }

  // ─── List presets ───
  if (args.listPresets) {
    listPresets();
    process.exit(0);
  }

  // ─── Validate ───
  if (!args.prompt && !args.batch && !args.preset) {
    console.error("[ERROR] --prompt, --preset, or --batch is required.");
    console.error("  Use --help for usage or --list-presets to see presets.");
    process.exit(1);
  }

  // Verify Python script exists
  if (!fs.existsSync(SCRIPT)) {
    console.error(`[ERROR] Python script not found: ${SCRIPT}`);
    console.error("  Run setup: ai\\image\\setup_image.bat");
    process.exit(1);
  }

  // ─── Display header ───
  console.log("");
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  ReelNex AI Image Generator (SDXL-Turbo)        ║");
  console.log("║  Local & Free — No API keys needed              ║");
  console.log("╚══════════════════════════════════════════════════╝");
  console.log("");

  if (args.batch) {
    const batchPath = path.resolve(args.batch);
    if (!fs.existsSync(batchPath)) {
      console.error(`[ERROR] Batch file not found: ${batchPath}`);
      process.exit(1);
    }
    console.log(`  Mode:   Batch (${args.batch})`);
  } else {
    if (args.preset) console.log(`  Preset: ${args.preset}`);
    if (args.prompt) console.log(`  Prompt: "${args.prompt}"`);
    if (args.size) console.log(`  Size:   ${args.size}`);
    console.log(`  Steps:  ${args.steps || "default (2)"}`);
    console.log(`  Count:  ${args.count}`);
  }
  console.log(`  Device: ${args.device}`);
  console.log("");

  // ─── Execute ───
  const result = generateImageSync({
    prompt: args.prompt,
    preset: args.preset,
    negativePrompt: args.negativePrompt,
    size: args.size,
    steps: args.steps,
    guidanceScale: args.guidanceScale,
    seed: args.seed,
    count: args.count,
    output: args.output,
    batch: args.batch,
    device: args.device,
    dtype: args.dtype,
    filename: args.filename,
    json: args.json,
    inherit: !args.json,  // Show live output unless JSON mode
  });

  if (args.json && result.stdout) {
    console.log(result.stdout);
  }

  if (!result.success) {
    if (result.stderr) {
      console.error(result.stderr);
    }
    console.error(`\n[ERROR] Image generation failed (exit code: ${result.exitCode})`);
    console.error("  Troubleshooting:");
    console.error("  1. Run setup: ai\\image\\setup_image.bat");
    console.error("  2. Check GPU memory (try --device cpu for fallback)");
    console.error("  3. Reduce --size or --steps");
    process.exit(result.exitCode || 1);
  }

  console.log(`\n[✓] Image generation complete! (${result.elapsed.toFixed(1)}s)`);
  process.exit(0);
}

// ─── Exports & Entry ────────────────────────────────────────────────────────────

module.exports = {
  generateImage,
  generateImageSync,
  loadPresets,
  findPython,
  SCRIPT,
  PRESETS_FILE,
  DEFAULT_OUT,
};

// Run CLI if executed directly
if (require.main === module) {
  main();
}

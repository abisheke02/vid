/**
 * whisper-bridge.js — Node.js ↔ Python bridge for ReelNex Local Whisper
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Bridges the Electron/Node.js app to the Python faster-whisper engine.
 * Provides both CLI usage and programmatic API (require/import).
 *
 * Features:
 *   • Spawns transcribe_local.py with streaming progress
 *   • Spawns generate_subtitles.py for SRT/VTT/ASS generation
 *   • Auto-detects Python venv
 *   • Copies output to assets/ for pipeline compatibility
 *   • Timeout handling (30 min max for long files)
 *
 * CLI:
 *   node scripts/whisper-bridge.js --input video.mp4 --model large-v3
 *   node scripts/whisper-bridge.js --input video.mp4 --lang ta --format srt --style karaoke
 *   node scripts/whisper-bridge.js --input video.mp4 --subtitles --style word_by_word
 *   node scripts/whisper-bridge.js --list-models
 *
 * Programmatic:
 *   const { transcribe, generateSubtitles } = require("./scripts/whisper-bridge");
 *   const result = await transcribe({ input: "video.mp4", model: "large-v3" });
 *   const srtPath = await generateSubtitles({ input: result.outputPath, style: "karaoke" });
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

// ━━━ Paths ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const ROOT = path.join(__dirname, "..");
const AI_DIR = path.join(ROOT, "ai");
const TRANSCRIBE_SCRIPT = path.join(AI_DIR, "transcription", "transcribe_local.py");
const SUBTITLE_SCRIPT = path.join(AI_DIR, "transcription", "generate_subtitles.py");
const ASSETS_DIR = path.join(ROOT, "assets");

const TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

// ━━━ Python Resolution ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function findPython() {
  const candidates = [
    path.join(AI_DIR, "venv", "Scripts", "python.exe"), // Windows
    path.join(AI_DIR, "venv", "bin", "python3"),        // Linux/Mac
    path.join(AI_DIR, "venv", "bin", "python"),         // Linux/Mac alt
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  // Fallback: system Python
  const systemPython = process.platform === "win32" ? "python" : "python3";
  console.warn(`[whisper-bridge] WARN: venv not found, using system '${systemPython}'`);
  console.warn(`  Run: ai\\transcription\\setup_whisper.bat`);
  return systemPython;
}

function verifySetup() {
  if (!fs.existsSync(TRANSCRIBE_SCRIPT)) {
    console.error(`[whisper-bridge] ERROR: transcribe_local.py not found`);
    console.error(`  Expected: ${TRANSCRIBE_SCRIPT}`);
    console.error(`  Run: ai\\transcription\\setup_whisper.bat`);
    return false;
  }
  return true;
}

// ━━━ Programmatic API ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Transcribe audio/video file using local Whisper.
 *
 * @param {Object} opts
 * @param {string} opts.input       - Input audio/video file path
 * @param {string} [opts.output]    - Output JSON path (auto-generated if omitted)
 * @param {string} [opts.model]     - Model: tiny|base|small|medium|large-v3 (default: base)
 * @param {string} [opts.lang]      - Language: auto|ta|en|hi|te|kn|ml (default: auto)
 * @param {string} [opts.device]    - Device: auto|cpu|cuda (default: auto)
 * @param {string} [opts.prompt]    - Initial transcription prompt
 * @param {function} [opts.onProgress] - Progress callback (receives stdout lines)
 * @returns {Promise<{outputPath: string, transcript: object}>}
 */
async function transcribe(opts) {
  if (!verifySetup()) {
    throw new Error("Whisper setup incomplete. Run setup_whisper.bat");
  }

  const python = findPython();
  const inputPath = path.resolve(opts.input);

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Input file not found: ${inputPath}`);
  }

  // Build args
  const args = [TRANSCRIBE_SCRIPT, "--input", inputPath];

  if (opts.output) args.push("--output", path.resolve(opts.output));
  if (opts.model) args.push("--model", opts.model);
  if (opts.lang) args.push("--lang", opts.lang);
  if (opts.device) args.push("--device", opts.device);
  if (opts.prompt) args.push("--prompt", opts.prompt);

  return new Promise((resolve, reject) => {
    const proc = spawn(python, args, {
      cwd: AI_DIR,
      env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" },
      timeout: TIMEOUT_MS,
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      if (opts.onProgress) opts.onProgress(text);
    });

    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    proc.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(
          `Transcription failed (exit ${code}):\n${stderr || stdout}`
        ));
        return;
      }

      // Determine output path
      const inputName = path.basename(inputPath, path.extname(inputPath));
      const outputPath = opts.output
        ? path.resolve(opts.output)
        : path.join(path.dirname(inputPath), "transcripts", `${inputName}.json`);

      // Read and parse result
      let transcript = null;
      if (fs.existsSync(outputPath)) {
        try {
          transcript = JSON.parse(fs.readFileSync(outputPath, "utf8"));
        } catch (e) {
          // Non-critical parse failure
        }

        // Copy to assets for pipeline compatibility
        try {
          fs.mkdirSync(ASSETS_DIR, { recursive: true });
          const assetsOut = path.join(ASSETS_DIR, `${inputName}.transcript.json`);
          fs.copyFileSync(outputPath, assetsOut);
        } catch (e) {
          // Non-critical
        }
      }

      resolve({ outputPath, transcript });
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn Python: ${err.message}`));
    });
  });
}

/**
 * Generate subtitles from a transcript JSON.
 *
 * @param {Object} opts
 * @param {string} opts.input       - Transcript JSON path
 * @param {string} [opts.output]    - Output subtitle path
 * @param {string} [opts.format]    - Format: srt|vtt|ass|all (default: srt)
 * @param {string} [opts.style]     - Style: word_by_word|sentence|karaoke (default: word_by_word)
 * @param {string} [opts.color]     - Highlight color (default: yellow)
 * @param {number} [opts.maxWords]  - Max words per cue for word_by_word (default: 3)
 * @returns {Promise<{outputPaths: string[]}>}
 */
async function generateSubtitles(opts) {
  if (!fs.existsSync(SUBTITLE_SCRIPT)) {
    throw new Error(`generate_subtitles.py not found: ${SUBTITLE_SCRIPT}`);
  }

  const python = findPython();
  const inputPath = path.resolve(opts.input);

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Transcript not found: ${inputPath}`);
  }

  const args = [SUBTITLE_SCRIPT, "--input", inputPath, "--quiet"];

  if (opts.output) args.push("--output", path.resolve(opts.output));
  if (opts.format) args.push("--format", opts.format);
  if (opts.style) args.push("--style", opts.style);
  if (opts.color) args.push("--highlight-color", opts.color);
  if (opts.maxWords) args.push("--max-words", String(opts.maxWords));

  return new Promise((resolve, reject) => {
    const proc = spawn(python, args, {
      cwd: AI_DIR,
      env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" },
      timeout: 60000, // 1 minute (subtitle gen is fast)
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    proc.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

    proc.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Subtitle generation failed (exit ${code}):\n${stderr || stdout}`));
        return;
      }

      // Parse output paths (quiet mode prints one path per line)
      const outputPaths = stdout.trim().split("\n").filter(Boolean).map(p => p.trim());
      resolve({ outputPaths });
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn Python: ${err.message}`));
    });
  });
}

// ━━━ CLI Mode ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = {
    input: null,
    output: null,
    model: "base",
    lang: "auto",
    device: "auto",
    computeType: "auto",
    prompt: null,
    // Subtitle options
    subtitles: false,
    format: "srt",
    style: "word_by_word",
    highlightColor: "yellow",
    maxWords: 3,
    // Flags
    listModels: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--input": case "-i":
        parsed.input = args[++i]; break;
      case "--output": case "-o":
        parsed.output = args[++i]; break;
      case "--model": case "-m":
        parsed.model = args[++i]; break;
      case "--lang": case "-l":
        parsed.lang = args[++i]; break;
      case "--device": case "-d":
        parsed.device = args[++i]; break;
      case "--compute-type":
        parsed.computeType = args[++i]; break;
      case "--prompt":
        parsed.prompt = args[++i]; break;
      case "--subtitles": case "--subs":
        parsed.subtitles = true; break;
      case "--format": case "-f":
        parsed.format = args[++i]; break;
      case "--style": case "-s":
        parsed.style = args[++i]; break;
      case "--highlight-color": case "--color":
        parsed.highlightColor = args[++i]; break;
      case "--max-words":
        parsed.maxWords = parseInt(args[++i], 10); break;
      case "--list-models":
        parsed.listModels = true; break;
      case "--help": case "-h":
        parsed.help = true; break;
    }
  }

  return parsed;
}

function printHelp() {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║  ReelNex — Local Whisper Bridge (Node.js → Python)       ║
║  FREE offline transcription + subtitle generation        ║
╚══════════════════════════════════════════════════════════╝

Usage:
  node scripts/whisper-bridge.js --input <file> [options]

Transcription Options:
  --input, -i        Input video/audio file (required)
  --output, -o       Output path (default: <dir>/transcripts/<name>.json)
  --model, -m        Model: tiny|base|small|medium|large-v3 (default: base)
  --lang, -l         Language: auto|ta|en|hi|te|kn|ml (default: auto)
  --device, -d       Device: auto|cpu|cuda (default: auto)
  --compute-type     Precision: auto|int8|float16|float32
  --prompt           Initial prompt for style guidance

Subtitle Options:
  --subtitles        Also generate subtitles after transcription
  --format, -f       Subtitle format: srt|vtt|ass|all (default: srt)
  --style, -s        Style: word_by_word|sentence|karaoke (default: word_by_word)
  --highlight-color  Karaoke color: yellow|cyan|green|red|white|orange
  --max-words        Words per cue in word_by_word mode (default: 3)

Other:
  --list-models      Show available models and exit
  --help, -h         Show this help

Examples:
  node scripts/whisper-bridge.js --input video.mp4
  node scripts/whisper-bridge.js --input video.mp4 --model large-v3 --lang ta
  node scripts/whisper-bridge.js --input video.mp4 --subtitles --style karaoke --format vtt
  node scripts/whisper-bridge.js --input podcast.mp3 --model medium --subtitles --format all

Models (auto-download on first use):
  tiny      ~75 MB    fastest     lower accuracy
  base      ~150 MB   fast        good balance (default)
  small     ~500 MB   moderate    better accuracy
  medium    ~1.5 GB   slow        high accuracy
  large-v3  ~3 GB     slowest     best quality (production)
`);
}

function printModels() {
  console.log(`
Available Whisper Models:
  ${"Model".padEnd(12)} ${"Size".padEnd(10)} ${"Speed".padEnd(12)} Quality
  ${"─".repeat(12)} ${"─".repeat(10)} ${"─".repeat(12)} ${"─".repeat(12)}
  ${"tiny".padEnd(12)} ${"~75 MB".padEnd(10)} ${"fastest".padEnd(12)} lower accuracy
  ${"base".padEnd(12)} ${"~150 MB".padEnd(10)} ${"fast".padEnd(12)} good balance
  ${"small".padEnd(12)} ${"~500 MB".padEnd(10)} ${"moderate".padEnd(12)} better accuracy
  ${"medium".padEnd(12)} ${"~1.5 GB".padEnd(10)} ${"slow".padEnd(12)} high accuracy
  ${"large-v3".padEnd(12)} ${"~3 GB".padEnd(10)} ${"slowest".padEnd(12)} best quality

Models auto-download to: ai_models/whisper/
Tip: Use 'large-v3' for production, 'base' for testing.
`);
}

async function runCLI() {
  const args = parseArgs();

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (args.listModels) {
    printModels();
    process.exit(0);
  }

  if (!verifySetup()) {
    process.exit(1);
  }

  if (!args.input) {
    console.error("[whisper-bridge] ERROR: --input is required. Use --help for usage.");
    process.exit(1);
  }

  const inputPath = path.resolve(args.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`[whisper-bridge] ERROR: File not found: ${inputPath}`);
    process.exit(1);
  }

  // ─── Banner ───────────────────────────────────────────────────────
  console.log("\n╔══════════════════════════════════════════════════╗");
  console.log("║  ReelNex — Local Whisper Transcription            ║");
  console.log("║  FREE • Offline • Word Timestamps                 ║");
  console.log("╚══════════════════════════════════════════════════╝\n");
  console.log(`  Input:    ${path.basename(inputPath)}`);
  console.log(`  Model:    ${args.model}`);
  console.log(`  Language: ${args.lang}`);
  console.log(`  Device:   ${args.device}`);
  if (args.subtitles) {
    console.log(`  Subs:     ${args.style} → ${args.format}`);
  }
  console.log("");

  const startTime = Date.now();

  try {
    // ─── Step 1: Transcribe ───────────────────────────────────────────
    console.log("─── Transcription ────────────────────────────────────\n");

    const result = await transcribe({
      input: inputPath,
      output: args.output,
      model: args.model,
      lang: args.lang,
      device: args.device,
      prompt: args.prompt,
      onProgress: (text) => process.stdout.write(text),
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

    console.log(`\n  ✓ Transcript: ${result.outputPath}`);
    if (result.transcript) {
      const meta = result.transcript.metadata || {};
      console.log(`    Words: ${meta.word_count || "N/A"} │ `
        + `Lang: ${meta.language || "N/A"} │ `
        + `Speed: ${meta.realtime_factor || "N/A"}x`);
    }

    // Copy to assets
    const inputName = path.basename(inputPath, path.extname(inputPath));
    const assetsOut = path.join(ASSETS_DIR, `${inputName}.transcript.json`);
    if (fs.existsSync(result.outputPath)) {
      fs.mkdirSync(ASSETS_DIR, { recursive: true });
      fs.copyFileSync(result.outputPath, assetsOut);
      console.log(`    Assets: ${assetsOut}`);
    }

    // ─── Step 2: Subtitles (optional) ─────────────────────────────────
    if (args.subtitles) {
      console.log("\n─── Subtitle Generation ──────────────────────────────\n");

      const subsResult = await generateSubtitles({
        input: result.outputPath,
        format: args.format,
        style: args.style,
        color: args.highlightColor,
        maxWords: args.maxWords,
      });

      for (const p of subsResult.outputPaths) {
        console.log(`  ✓ ${path.basename(p)}`);
      }
    }

    // ─── Done ─────────────────────────────────────────────────────────
    const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n══════════════════════════════════════════════════════`);
    console.log(`  Done in ${totalElapsed}s`);
    console.log(`══════════════════════════════════════════════════════\n`);

    process.exit(0);

  } catch (err) {
    console.error(`\n[whisper-bridge] ERROR: ${err.message}`);
    console.error("\nTroubleshooting:");
    console.error("  1. Run: ai\\transcription\\setup_whisper.bat");
    console.error("  2. Check Python venv: ai\\venv\\Scripts\\python.exe");
    console.error("  3. Verify: pip list | findstr faster-whisper");
    process.exit(1);
  }
}

// ━━━ Module Exports + CLI Entry ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

module.exports = { transcribe, generateSubtitles, findPython, verifySetup };

// Run CLI if invoked directly
if (require.main === module) {
  runCLI();
}

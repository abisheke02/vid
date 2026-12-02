/**
 * tts-bridge.js — ReelNex TTS Bridge (Node.js → Python F5-TTS)
 *
 * Generates speech from text using F5-TTS (supports Tamil, English, Hindi).
 * Optionally clones a voice from a reference sample.
 *
 * Usage:
 *   node scripts/tts-bridge.js --text "Hello world" --lang en --output out/speech.wav
 *   node scripts/tts-bridge.js --text "வணக்கம்!" --lang ta --output out/tamil.wav
 *   node scripts/tts-bridge.js --text "Text" --voice ai/tts/voices/sample.wav --output out/cloned.wav
 *   node scripts/tts-bridge.js --test
 *
 * From code (require):
 *   const { generateSpeech, cloneVoice, testTTS } = require('./tts-bridge');
 *   const result = await generateSpeech({ text: "Hello", lang: "en", output: "out/speech.wav" });
 */

"use strict";
require("dotenv").config();

const { spawn, spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const ROOT = path.join(__dirname, "..");
const TTS_DIR = path.join(ROOT, "ai", "tts");
const VENV_PYTHON = path.join(TTS_DIR, "venv_tts", "Scripts", "python.exe");
const GENERATE_SCRIPT = path.join(TTS_DIR, "generate_voice.py");
const GEMINI_SCRIPT = path.join(TTS_DIR, "generate_voice_gemini.py");

// F5-TTS (local) has no Tamil vocab, so Tamil goes to Gemini (cloud) when a key exists.
// TTS_PROVIDER=gemini|f5 overrides. Keep in sync with tts_provider() in ai/avatar_pipeline/pipeline.py.
function pickScript(lang) {
  const forced = (process.env.TTS_PROVIDER || "").toLowerCase();
  const provider = forced === "gemini" || forced === "f5"
    ? forced
    : (lang === "ta" && process.env.GEMINI_API_KEY ? "gemini" : "f5");
  return { provider, script: provider === "gemini" ? GEMINI_SCRIPT : GENERATE_SCRIPT };
}
const CLONE_SCRIPT = path.join(TTS_DIR, "clone_voice.py");
const VOICES_DIR = path.join(TTS_DIR, "voices");
const OUT_DIR = path.join(ROOT, "out");

// Ensure dirs
[OUT_DIR, VOICES_DIR].forEach((d) => fs.mkdirSync(d, { recursive: true }));

// ─── Find Python ─────────────────────────────────────────────────────────────
function findPython() {
  if (fs.existsSync(VENV_PYTHON)) return VENV_PYTHON;
  const test = spawnSync("python", ["--version"], { encoding: "utf8" });
  if (test.status === 0) return "python";
  throw new Error("Python not found! Run: npm run tts-setup");
}

// ─── Generate Speech (async) ─────────────────────────────────────────────────
function generateSpeech({ text, lang = "auto", voice = null, output = null, speed = 1.0 }) {
  return new Promise((resolve, reject) => {
    const python = findPython();
    const outputPath = output || path.join(OUT_DIR, `tts_${Date.now()}.wav`);

    const { provider, script } = pickScript(lang);
    const args = [
      script,
      "--text", text,
      "--lang", lang,
      "--output", path.resolve(outputPath),
      "--speed", String(speed),
    ];

    if (voice && fs.existsSync(voice)) {
      args.push("--voice", path.resolve(voice));
    }

    console.log(`[TTS] Generating speech...`);
    console.log(`  Text: ${text.substring(0, 80)}${text.length > 80 ? "..." : ""}`);
    console.log(`  Language: ${lang}  (provider: ${provider})`);
    console.log(`  Voice ref: ${voice || "default"}`);
    console.log(`  Output: ${outputPath}`);

    const startTime = Date.now();
    const proc = spawn(python, args, {
      cwd: TTS_DIR,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data) => {
      const line = data.toString();
      stdout += line;
      process.stdout.write(line);
    });

    proc.stderr.on("data", (data) => {
      const line = data.toString();
      stderr += line;
      // Only show important errors (skip deprecation warnings)
      if (line.includes("ERROR") || line.includes("Error")) {
        process.stderr.write(line);
      }
    });

    proc.on("close", (code) => {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

      if (code === 0 && fs.existsSync(outputPath)) {
        const sizeMB = (fs.statSync(outputPath).size / (1024 * 1024)).toFixed(2);
        console.log(`[TTS] ✅ Complete in ${elapsed}s (${sizeMB} MB)`);
        resolve({
          success: true,
          output: outputPath,
          sizeMB: parseFloat(sizeMB),
          elapsed: parseFloat(elapsed),
          text,
          lang,
        });
      } else {
        const error = stderr || `Process exited with code ${code}`;
        console.error(`[TTS] ❌ Failed: ${error.substring(0, 200)}`);
        reject(new Error(error));
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn Python: ${err.message}`));
    });
  });
}

// ─── Clone Voice (async) ─────────────────────────────────────────────────────
function cloneVoice({ sample, text, output = null, speed = 1.0 }) {
  return new Promise((resolve, reject) => {
    const python = findPython();
    const outputPath = output || path.join(OUT_DIR, `cloned_${Date.now()}.wav`);

    if (!fs.existsSync(sample)) {
      return reject(new Error(`Voice sample not found: ${sample}`));
    }

    const args = [
      CLONE_SCRIPT,
      "--sample", path.resolve(sample),
      "--text", text,
      "--output", path.resolve(outputPath),
      "--speed", String(speed),
    ];

    console.log(`[TTS] Cloning voice...`);
    console.log(`  Sample: ${sample}`);
    console.log(`  Text: ${text.substring(0, 80)}${text.length > 80 ? "..." : ""}`);

    const startTime = Date.now();
    const proc = spawn(python, args, {
      cwd: TTS_DIR,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data) => {
      stdout += data.toString();
      process.stdout.write(data);
    });
    proc.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("close", (code) => {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

      if (code === 0 && fs.existsSync(outputPath)) {
        const sizeMB = (fs.statSync(outputPath).size / (1024 * 1024)).toFixed(2);
        console.log(`[TTS] ✅ Voice cloned in ${elapsed}s (${sizeMB} MB)`);
        resolve({
          success: true,
          output: outputPath,
          sizeMB: parseFloat(sizeMB),
          elapsed: parseFloat(elapsed),
        });
      } else {
        reject(new Error(stderr || `Exit code: ${code}`));
      }
    });

    proc.on("error", (err) => reject(err));
  });
}

// ─── List Available Voices ───────────────────────────────────────────────────
function listVoices() {
  if (!fs.existsSync(VOICES_DIR)) return [];
  return fs
    .readdirSync(VOICES_DIR)
    .filter((f) => f.match(/\.(wav|mp3|flac|ogg)$/i))
    .map((f) => ({
      name: f,
      path: path.join(VOICES_DIR, f),
      sizeKB: (fs.statSync(path.join(VOICES_DIR, f)).size / 1024).toFixed(0),
    }));
}

// ─── Test Function ───────────────────────────────────────────────────────────
async function testTTS() {
  console.log("\n" + "═".repeat(60));
  console.log("  ReelNex TTS Bridge — Test Suite");
  console.log("═".repeat(60));

  const tests = [
    { name: "English Basic", text: "Hello! This is ReelNex speaking.", lang: "en" },
    { name: "Tamil Basic", text: "வணக்கம்! இது ReelNex.", lang: "ta" },
    { name: "Tamil Long", text: "GTRC Academy-ல சேர்ந்து shooting sports-ல உங்கள் career-ஐ தொடங்குங்கள்.", lang: "ta" },
  ];

  const results = [];

  for (const test of tests) {
    console.log(`\n--- Test: ${test.name} ---`);
    try {
      const output = path.join(OUT_DIR, `test_${test.lang}_${Date.now()}.wav`);
      const result = await generateSpeech({
        text: test.text,
        lang: test.lang,
        output,
      });
      results.push({ ...test, success: true, elapsed: result.elapsed });
      console.log(`  ✅ Passed (${result.elapsed}s)`);
    } catch (err) {
      results.push({ ...test, success: false, error: err.message });
      console.log(`  ❌ Failed: ${err.message.substring(0, 100)}`);
    }
  }

  // Summary
  console.log("\n" + "═".repeat(60));
  console.log("  Results:");
  results.forEach((r) => {
    console.log(`    ${r.success ? "✅" : "❌"} ${r.name}: ${r.success ? `${r.elapsed}s` : r.error?.substring(0, 50)}`);
  });
  const passed = results.filter((r) => r.success).length;
  console.log(`\n  ${passed}/${results.length} tests passed`);
  console.log("═".repeat(60));

  return results;
}

// ─── CLI ─────────────────────────────────────────────────────────────────────
if (require.main === module) {
  const args = process.argv.slice(2);

  function getArg(flag, def) {
    const i = args.indexOf(flag);
    return i !== -1 && args[i + 1] ? args[i + 1] : def;
  }

  if (args.includes("--test")) {
    testTTS().catch(console.error);
  } else if (args.includes("--list-voices")) {
    const voices = listVoices();
    console.log(`\nAvailable voices (${voices.length}):`);
    voices.forEach((v) => console.log(`  • ${v.name} (${v.sizeKB} KB)`));
    if (voices.length === 0) {
      console.log("  No voice samples found.");
      console.log("  Add WAV files (5-15 sec) to: ai/tts/voices/");
    }
  } else {
    const text = getArg("--text", null);
    const voice = getArg("--voice", null);

    if (!text) {
      console.log(`
ReelNex TTS Bridge
==================

Usage:
  node scripts/tts-bridge.js --text "Your text" --lang ta --output out/speech.wav
  node scripts/tts-bridge.js --text "Text" --voice ai/tts/voices/sample.wav
  node scripts/tts-bridge.js --test
  node scripts/tts-bridge.js --list-voices

Options:
  --text <text>       Text to speak (required)
  --lang <code>       Language: ta (Tamil), en (English), hi (Hindi), auto
  --voice <path>      Voice sample for cloning (5-15 sec WAV)
  --output <path>     Output file (default: out/tts_<timestamp>.wav)
  --speed <number>    Speed multiplier (0.5-2.0, default: 1.0)
  --test              Run all language tests
  --list-voices       Show saved voice samples
`);
      process.exit(1);
    }

    const lang = getArg("--lang", "auto");
    const output = getArg("--output", null);
    const speed = parseFloat(getArg("--speed", "1.0"));

    if (voice) {
      cloneVoice({ sample: voice, text, output, speed })
        .then(() => process.exit(0))
        .catch((err) => { console.error(err.message); process.exit(1); });
    } else {
      generateSpeech({ text, lang, output, speed })
        .then(() => process.exit(0))
        .catch((err) => { console.error(err.message); process.exit(1); });
    }
  }
}

// ─── Module Exports ──────────────────────────────────────────────────────────
module.exports = { generateSpeech, cloneVoice, listVoices, testTTS };

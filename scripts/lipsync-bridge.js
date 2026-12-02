/**
 * lipsync-bridge.js — ReelNex Lip-Sync Bridge (Node.js → Python MuseTalk)
 *
 * Generates talking-head video from a photo + audio file.
 * Uses MuseTalk to animate mouth movements synchronized to speech.
 *
 * Usage:
 *   node scripts/lipsync-bridge.js --photo ai/lipsync/avatars/male.png --audio out/speech.wav --output out/talking.mp4
 *   node scripts/lipsync-bridge.js --test
 *
 * From code (require):
 *   const { generateLipsync, checkInstallation } = require('./lipsync-bridge');
 *   const result = await generateLipsync({ photo: "avatar.png", audio: "speech.wav", output: "video.mp4" });
 */

"use strict";
require("dotenv").config();

const { spawn, spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const ROOT = path.join(__dirname, "..");
const LIPSYNC_DIR = path.join(ROOT, "ai", "lipsync");
const MUSETALK_DIR = path.join(LIPSYNC_DIR, "MuseTalk");
const SYNC_SCRIPT = path.join(LIPSYNC_DIR, "sync_video.py");
const AVATARS_DIR = path.join(LIPSYNC_DIR, "avatars");
const OUT_DIR = path.join(ROOT, "out");

// Possible venv locations for MuseTalk
const VENV_PATHS = [
  path.join(MUSETALK_DIR, "venv_lipsync", "Scripts", "python.exe"),
  path.join(LIPSYNC_DIR, "venv_lipsync", "Scripts", "python.exe"),
  path.join(ROOT, "ai", "tts", "venv_tts", "Scripts", "python.exe"), // fallback
];

// Ensure dirs
[OUT_DIR, AVATARS_DIR].forEach((d) => fs.mkdirSync(d, { recursive: true }));

// ─── Find Python ─────────────────────────────────────────────────────────────
function findPython() {
  for (const p of VENV_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  const test = spawnSync("python", ["--version"], { encoding: "utf8" });
  if (test.status === 0) return "python";
  throw new Error("Python not found! Install Python 3.10+");
}

// ─── Check Installation ──────────────────────────────────────────────────────
function checkInstallation() {
  const checks = {
    syncScript: fs.existsSync(SYNC_SCRIPT),
    museTalkDir: fs.existsSync(MUSETALK_DIR),
    avatarsDir: fs.existsSync(AVATARS_DIR),
    avatars: fs.existsSync(AVATARS_DIR)
      ? fs.readdirSync(AVATARS_DIR).filter((f) => f.match(/\.(png|jpg|jpeg|webp)$/i))
      : [],
    modelsDir: fs.existsSync(path.join(MUSETALK_DIR, "models")),
    python: (() => {
      try { findPython(); return true; } catch { return false; }
    })(),
  };

  checks.ready = checks.syncScript && checks.museTalkDir && checks.python && checks.modelsDir;
  return checks;
}

// ─── Generate Lip-Sync Video (async) ─────────────────────────────────────────
function generateLipsync({ photo, audio, output = null, version = "v15" }) {
  return new Promise((resolve, reject) => {
    const python = findPython();
    const outputPath = output || path.join(OUT_DIR, `lipsync_${Date.now()}.mp4`);

    // Validate inputs
    if (!fs.existsSync(photo)) {
      return reject(new Error(`Avatar photo not found: ${photo}`));
    }
    if (!fs.existsSync(audio)) {
      return reject(new Error(`Audio file not found: ${audio}`));
    }

    const args = [
      SYNC_SCRIPT,
      "--photo", path.resolve(photo),
      "--audio", path.resolve(audio),
      "--output", path.resolve(outputPath),
      "--version", version,
    ];

    console.log(`[LIPSYNC] Generating talking video...`);
    console.log(`  Photo: ${photo}`);
    console.log(`  Audio: ${audio}`);
    console.log(`  Output: ${outputPath}`);

    // Ensure output directory exists
    const outDir = path.dirname(outputPath);
    fs.mkdirSync(outDir, { recursive: true });

    const startTime = Date.now();
    const proc = spawn(python, args, {
      cwd: LIPSYNC_DIR,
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
      if (line.includes("ERROR") || line.includes("Error")) {
        process.stderr.write(line);
      }
    });

    proc.on("close", (code) => {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

      if (code === 0 && fs.existsSync(outputPath)) {
        const sizeMB = (fs.statSync(outputPath).size / (1024 * 1024)).toFixed(2);
        console.log(`[LIPSYNC] ✅ Complete in ${elapsed}s (${sizeMB} MB)`);
        resolve({
          success: true,
          output: outputPath,
          sizeMB: parseFloat(sizeMB),
          elapsed: parseFloat(elapsed),
        });
      } else {
        const error = stderr || `Process exited with code ${code}`;
        console.error(`[LIPSYNC] ❌ Failed: ${error.substring(0, 200)}`);
        reject(new Error(error));
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn Python: ${err.message}`));
    });
  });
}

// ─── List Available Avatars ──────────────────────────────────────────────────
function listAvatars() {
  if (!fs.existsSync(AVATARS_DIR)) return [];
  return fs
    .readdirSync(AVATARS_DIR)
    .filter((f) => f.match(/\.(png|jpg|jpeg|webp)$/i))
    .map((f) => ({
      name: f,
      path: path.join(AVATARS_DIR, f),
      sizeKB: (fs.statSync(path.join(AVATARS_DIR, f)).size / 1024).toFixed(0),
    }));
}

// ─── CLI ─────────────────────────────────────────────────────────────────────
if (require.main === module) {
  const args = process.argv.slice(2);

  function getArg(flag, def) {
    const i = args.indexOf(flag);
    return i !== -1 && args[i + 1] ? args[i + 1] : def;
  }

  if (args.includes("--test")) {
    console.log("\n" + "═".repeat(60));
    console.log("  ReelNex Lip-Sync Bridge — Installation Check");
    console.log("═".repeat(60));
    const status = checkInstallation();
    console.log(`  sync_video.py:  ${status.syncScript ? "✅" : "❌"}`);
    console.log(`  MuseTalk dir:   ${status.museTalkDir ? "✅" : "❌ (run: npm run lipsync-setup)"}`);
    console.log(`  Models:         ${status.modelsDir ? "✅" : "❌ (download weights)"}`);
    console.log(`  Python:         ${status.python ? "✅" : "❌"}`);
    console.log(`  Avatars:        ${status.avatars.length} found`);
    status.avatars.forEach((a) => console.log(`    • ${a}`));
    console.log(`\n  Ready: ${status.ready ? "✅ YES" : "❌ NO — setup needed"}`);
    console.log("═".repeat(60));
    if (!status.ready) {
      console.log("\n  To setup MuseTalk:");
      console.log("    1. npm run lipsync-setup");
      console.log("    2. Add avatar photos to: ai/lipsync/avatars/");
      console.log("    3. Run: node scripts/lipsync-bridge.js --test");
    }
  } else if (args.includes("--list-avatars")) {
    const avatars = listAvatars();
    console.log(`\nAvailable avatars (${avatars.length}):`);
    avatars.forEach((a) => console.log(`  • ${a.name} (${a.sizeKB} KB)`));
    if (avatars.length === 0) {
      console.log("  No avatars found.");
      console.log("  Add clear frontal face photos to: ai/lipsync/avatars/");
    }
  } else {
    const photo = getArg("--photo", null);
    const audio = getArg("--audio", null);
    const output = getArg("--output", null);
    const version = getArg("--version", "v15");

    if (!photo || !audio) {
      console.log(`
ReelNex Lip-Sync Bridge
========================

Usage:
  node scripts/lipsync-bridge.js --photo <avatar.png> --audio <speech.wav> --output <video.mp4>
  node scripts/lipsync-bridge.js --test
  node scripts/lipsync-bridge.js --list-avatars

Options:
  --photo <path>      Avatar photo (clear frontal face, 512x512+ recommended)
  --audio <path>      Audio/speech file (WAV/MP3)
  --output <path>     Output video path (default: out/lipsync_<timestamp>.mp4)
  --version <ver>     MuseTalk version (default: v1.5)
  --test              Check installation status
  --list-avatars      Show saved avatar photos
`);
      process.exit(1);
    }

    generateLipsync({ photo, audio, output, version })
      .then(() => process.exit(0))
      .catch((err) => { console.error(err.message); process.exit(1); });
  }
}

// ─── Module Exports ──────────────────────────────────────────────────────────
module.exports = { generateLipsync, listAvatars, checkInstallation };

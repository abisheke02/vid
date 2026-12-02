/**
 * test-week1.js — ReelNex Week 1 Integration Test
 *
 * Tests the full avatar pipeline chain:
 *   1. TTS (F5-TTS) — text → speech
 *   2. Voice Cloning — sample + text → cloned speech
 *   3. Lip-Sync (MuseTalk) — photo + audio → talking video
 *   4. Full Pipeline — text → avatar video (end-to-end)
 *
 * Run: node scripts/test-week1.js
 */

"use strict";
require("dotenv").config();

const path = require("path");
const fs = require("fs");

const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out", "tests");

// Ensure test output directory
fs.mkdirSync(OUT_DIR, { recursive: true });

// ─── Test Runner ─────────────────────────────────────────────────────────────
const results = [];
let testNum = 0;

function log(msg) {
  console.log(msg);
}

async function runTest(name, fn) {
  testNum++;
  log(`\n${"─".repeat(60)}`);
  log(`  TEST ${testNum}: ${name}`);
  log(`${"─".repeat(60)}`);

  const start = Date.now();
  try {
    const result = await fn();
    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    results.push({ name, success: true, elapsed, result });
    log(`  ✅ PASSED (${elapsed}s)`);
    return result;
  } catch (err) {
    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    results.push({ name, success: false, elapsed, error: err.message });
    log(`  ❌ FAILED (${elapsed}s): ${err.message}`);
    return null;
  }
}

// ─── Tests ───────────────────────────────────────────────────────────────────
async function main() {
  log("\n" + "═".repeat(60));
  log("  ReelNex — Week 1 Integration Tests");
  log("  Voice + Lip-Sync Engine (Core Avatar)");
  log("═".repeat(60));
  log(`  Date: ${new Date().toLocaleString()}`);
  log(`  Output: ${OUT_DIR}`);
  log("═".repeat(60));

  // ─── Test 1: TTS English ───
  const englishAudio = await runTest("TTS — English Speech Generation", async () => {
    const { generateSpeech } = require("./tts-bridge");
    const output = path.join(OUT_DIR, "test_english.wav");
    const result = await generateSpeech({
      text: "Hello! Welcome to ReelNex, the AI video platform. This is a test of the text to speech engine.",
      lang: "en",
      output,
    });
    if (!fs.existsSync(output)) throw new Error("Output file not created");
    if (fs.statSync(output).size < 1000) throw new Error("Output file too small");
    return result;
  });

  // ─── Test 2: TTS Tamil ───
  const tamilAudio = await runTest("TTS — Tamil Speech Generation", async () => {
    const { generateSpeech } = require("./tts-bridge");
    const output = path.join(OUT_DIR, "test_tamil.wav");
    const result = await generateSpeech({
      text: "வணக்கம்! GTRC Academy-ல சேர்ந்து shooting sports-ல உங்கள் career-ஐ தொடங்குங்கள்.",
      lang: "ta",
      output,
    });
    if (!fs.existsSync(output)) throw new Error("Output file not created");
    if (fs.statSync(output).size < 1000) throw new Error("Output file too small");
    return result;
  });

  // ─── Test 3: TTS Hindi ───
  await runTest("TTS — Hindi Speech Generation", async () => {
    const { generateSpeech } = require("./tts-bridge");
    const output = path.join(OUT_DIR, "test_hindi.wav");
    const result = await generateSpeech({
      text: "नमस्ते! ReelNex में आपका स्वागत है। यह एक AI वीडियो प्लेटफॉर्म है।",
      lang: "hi",
      output,
    });
    if (!fs.existsSync(output)) throw new Error("Output file not created");
    return result;
  });

  // ─── Test 4: Voice Cloning ───
  await runTest("TTS — Voice Cloning (if sample exists)", async () => {
    const { cloneVoice, listVoices } = require("./tts-bridge");
    const voices = listVoices();

    if (voices.length === 0) {
      log("    ⚠️  No voice samples in ai/tts/voices/ — skipping clone test");
      log("    Add a 5-15 sec WAV file to test voice cloning.");
      return { skipped: true, reason: "No voice samples available" };
    }

    const sample = voices[0].path;
    const output = path.join(OUT_DIR, "test_cloned.wav");
    return await cloneVoice({
      sample,
      text: "This is a cloned voice speaking. The quality should match the sample.",
      output,
    });
  });

  // ─── Test 5: Lip-Sync Check ───
  await runTest("Lip-Sync — Installation Status", async () => {
    const { checkInstallation } = require("./lipsync-bridge");
    const status = checkInstallation();
    log(`    sync_video.py: ${status.syncScript ? "✅" : "❌"}`);
    log(`    MuseTalk:      ${status.museTalkDir ? "✅" : "❌"}`);
    log(`    Models:        ${status.modelsDir ? "✅" : "❌"}`);
    log(`    Avatars:       ${status.avatars.length} photos`);
    log(`    Ready:         ${status.ready ? "✅" : "❌"}`);

    if (!status.ready) {
      log("\n    ⚠️  MuseTalk not fully set up yet.");
      log("    Run: npm run lipsync-setup");
    }
    return status;
  });

  // ─── Test 6: Full Pipeline (if lip-sync is ready) ───
  await runTest("Full Pipeline — Text → Avatar Video (end-to-end)", async () => {
    const { checkInstallation, listAvatars } = require("./lipsync-bridge");
    const status = checkInstallation();

    if (!status.ready) {
      log("    ⚠️  Skipping — MuseTalk not installed yet.");
      log("    Full pipeline requires: TTS ✅ + MuseTalk ❌");
      return { skipped: true, reason: "MuseTalk not installed" };
    }

    const avatars = listAvatars();
    if (avatars.length === 0) {
      log("    ⚠️  No avatar photos — add to ai/lipsync/avatars/");
      return { skipped: true, reason: "No avatars" };
    }

    // Use first available avatar + Tamil audio from earlier test
    const audio = path.join(OUT_DIR, "test_tamil.wav");
    if (!fs.existsSync(audio)) {
      log("    ⚠️  Tamil audio not generated — TTS test must pass first");
      return { skipped: true, reason: "TTS output missing" };
    }

    const { generateLipsync } = require("./lipsync-bridge");
    const output = path.join(OUT_DIR, "test_avatar_full.mp4");
    return await generateLipsync({
      photo: avatars[0].path,
      audio,
      output,
    });
  });

  // ─── Summary ───
  log("\n\n" + "═".repeat(60));
  log("  TEST RESULTS SUMMARY");
  log("═".repeat(60));

  results.forEach((r, i) => {
    const status = r.success ? "✅" : "❌";
    const detail = r.success
      ? (r.result?.skipped ? `⚠️  SKIPPED: ${r.result.reason}` : `${r.elapsed}s`)
      : r.error?.substring(0, 60);
    log(`  ${status} Test ${i + 1}: ${r.name}`);
    log(`     ${detail}`);
  });

  const passed = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;
  const skipped = results.filter((r) => r.success && r.result?.skipped).length;

  log(`\n  Total: ${results.length} | Passed: ${passed} | Failed: ${failed} | Skipped: ${skipped}`);
  log("═".repeat(60));

  // ─── Next Steps ───
  if (failed > 0) {
    log("\n  🔧 Fix failures before proceeding:");
    results.filter((r) => !r.success).forEach((r) => {
      log(`    • ${r.name}: ${r.error}`);
    });
  }

  const lipsyncStatus = results.find((r) => r.name.includes("Installation"));
  if (lipsyncStatus?.result && !lipsyncStatus.result.ready) {
    log("\n  📋 Next Steps (Day 4):");
    log("    1. Run: npm run lipsync-setup");
    log("    2. Download MuseTalk model weights");
    log("    3. Add avatar photo to: ai/lipsync/avatars/");
    log("    4. Re-run: node scripts/test-week1.js");
  }

  // Save results
  const reportPath = path.join(OUT_DIR, "week1_test_report.json");
  fs.writeFileSync(reportPath, JSON.stringify({
    date: new Date().toISOString(),
    results,
    summary: { total: results.length, passed, failed, skipped },
  }, null, 2));
  log(`\n  Report saved: ${reportPath}`);

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

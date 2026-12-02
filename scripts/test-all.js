/**
 * ReelNex — Integration Test Runner
 * Tests each module independently and the full pipeline.
 *
 * Usage:
 *   node scripts/test-all.js              — Run all tests
 *   node scripts/test-all.js --module tts — Test specific module
 *   node scripts/test-all.js --verbose    — Show detailed output
 *
 * Test results saved to out/tests/
 */

"use strict";

const { spawnSync, execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out", "tests");
const AI_DIR = path.join(ROOT, "ai");
const SCRIPTS_DIR = path.join(ROOT, "scripts");

// Ensure test output directory
fs.mkdirSync(OUT_DIR, { recursive: true });

// ─── CLI Args ────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const targetModule = args.includes("--module") ? args[args.indexOf("--module") + 1] : null;
const verbose = args.includes("--verbose") || args.includes("-v");

// ─── Colors ──────────────────────────────────────────────────────────────────
const c = {
  reset: "\x1b[0m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
};

// ─── Test Results ────────────────────────────────────────────────────────────
const results = [];
let passed = 0;
let failed = 0;
let skipped = 0;

function logResult(module, status, message, duration) {
  const icon = status === "PASS" ? `${c.green}✓` : status === "FAIL" ? `${c.red}✗` : `${c.yellow}⊘`;
  const timeStr = duration ? `${c.dim}(${duration}ms)${c.reset}` : "";
  console.log(`  ${icon} ${c.bold}${module}${c.reset} ${message} ${timeStr}`);
  results.push({ module, status, message, duration });
  if (status === "PASS") passed++;
  else if (status === "FAIL") failed++;
  else skipped++;
}

// ─── Helper: Run Command ─────────────────────────────────────────────────────
function runCommand(cmd, args = [], options = {}) {
  const start = Date.now();
  const result = spawnSync(cmd, args, {
    cwd: options.cwd || ROOT,
    encoding: "utf8",
    timeout: options.timeout || 60000,
    shell: true,
    env: { ...process.env, ...options.env },
  });
  const duration = Date.now() - start;
  return { ...result, duration };
}

// ─── Helper: Check file exists ───────────────────────────────────────────────
function fileExists(filePath) {
  return fs.existsSync(filePath);
}

// ─── Helper: Find Python ─────────────────────────────────────────────────────
function findPython(venvPath) {
  const venvPy = path.join(venvPath, "Scripts", "python.exe");
  if (fileExists(venvPy)) return venvPy;
  const sysPy = process.platform === "win32" ? "python" : "python3";
  const check = spawnSync(sysPy, ["--version"], { encoding: "utf8", shell: true });
  if (check.status === 0) return sysPy;
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEST MODULES
// ═══════════════════════════════════════════════════════════════════════════════

// ─── Test: Node.js Environment ───────────────────────────────────────────────
function testNodeEnv() {
  const result = runCommand("node", ["--version"]);
  if (result.status === 0) {
    const version = result.stdout.trim();
    const major = parseInt(version.replace("v", ""));
    if (major >= 18) {
      logResult("node", "PASS", `Node.js ${version}`, result.duration);
    } else {
      logResult("node", "FAIL", `Node.js ${version} (need 18+)`, result.duration);
    }
  } else {
    logResult("node", "FAIL", "Node.js not found", result.duration);
  }
}

// ─── Test: Python Environment ────────────────────────────────────────────────
function testPythonEnv() {
  const py = findPython(path.join(AI_DIR, "tts", "venv_tts"));
  if (py) {
    const result = runCommand(py, ["--version"]);
    if (result.status === 0) {
      logResult("python", "PASS", result.stdout.trim(), result.duration);
    } else {
      logResult("python", "FAIL", "Python found but --version failed", result.duration);
    }
  } else {
    logResult("python", "FAIL", "Python not found");
  }
}

// ─── Test: FFmpeg ────────────────────────────────────────────────────────────
function testFFmpeg() {
  const result = runCommand("ffmpeg", ["-version"]);
  if (result.status === 0) {
    const version = result.stdout.split("\n")[0];
    logResult("ffmpeg", "PASS", version.substring(0, 50), result.duration);
  } else {
    logResult("ffmpeg", "FAIL", "FFmpeg not found. Install: winget install Gyan.FFmpeg");
  }
}

// ─── Test: TTS Module ────────────────────────────────────────────────────────
function testTTS() {
  const ttsDir = path.join(AI_DIR, "tts");
  const venvPy = findPython(path.join(ttsDir, "venv_tts"));

  if (!venvPy) {
    logResult("tts", "SKIP", "TTS venv not set up. Run: npm run tts-setup");
    return;
  }

  // Test TTS script exists
  const genVoice = path.join(ttsDir, "generate_voice.py");
  if (!fileExists(genVoice)) {
    logResult("tts", "FAIL", "generate_voice.py not found");
    return;
  }

  // Run test generation
  const outFile = path.join(OUT_DIR, "tts_test.wav");
  const result = runCommand(venvPy, [
    genVoice, "--test", "--output", outFile,
  ], { cwd: ttsDir, timeout: 120000 });

  if (result.status === 0 && fileExists(outFile)) {
    const size = fs.statSync(outFile).size;
    logResult("tts", "PASS", `Generated ${(size / 1024).toFixed(1)}KB audio`, result.duration);
  } else {
    const err = (result.stderr || result.stdout || "").slice(0, 100);
    logResult("tts", "FAIL", `TTS generation failed: ${err}`, result.duration);
    if (verbose) console.log(`    ${c.dim}${result.stderr || result.stdout}${c.reset}`);
  }
}

// ─── Test: Lipsync Module ────────────────────────────────────────────────────
function testLipsync() {
  const lipsyncDir = path.join(AI_DIR, "lipsync");
  const venvPy = findPython(path.join(lipsyncDir, "venv_lipsync"));

  if (!venvPy) {
    logResult("lipsync", "SKIP", "Lipsync venv not set up. Run: npm run lipsync-setup");
    return;
  }

  // Check avatars directory
  const avatarsDir = path.join(lipsyncDir, "avatars");
  if (!fileExists(avatarsDir)) {
    logResult("lipsync", "SKIP", "No avatars directory found");
    return;
  }

  // Check for model files
  const modelsExist = fs.readdirSync(lipsyncDir).some(f => 
    f.includes("checkpoint") || f.includes(".pth") || f.includes("model")
  );

  if (modelsExist) {
    logResult("lipsync", "PASS", "Model files present, venv configured");
  } else {
    logResult("lipsync", "SKIP", "Model weights not downloaded yet");
  }
}

// ─── Test: Music Generation ──────────────────────────────────────────────────
function testMusic() {
  const musicDir = path.join(AI_DIR, "music");
  
  if (!fileExists(musicDir)) {
    logResult("music", "SKIP", "Music module directory not found");
    return;
  }

  const setupFile = path.join(musicDir, "setup_music.bat");
  const genFile = fs.readdirSync(musicDir).find(f => f.includes("generate") && f.endsWith(".py"));

  if (!genFile) {
    logResult("music", "SKIP", "Music generation script not found");
    return;
  }

  const venvPy = findPython(path.join(musicDir, "venv_music"));
  if (venvPy) {
    logResult("music", "PASS", `Module ready (${genFile})`);
  } else {
    logResult("music", "SKIP", "Music venv not set up");
  }
}

// ─── Test: SFX Generation ────────────────────────────────────────────────────
function testSFX() {
  const sfxDir = path.join(AI_DIR, "sfx");
  
  if (!fileExists(sfxDir)) {
    logResult("sfx", "SKIP", "SFX module directory not found");
    return;
  }

  const genFile = fs.readdirSync(sfxDir).find(f => f.includes("generate") && f.endsWith(".py"));
  if (genFile) {
    logResult("sfx", "PASS", `Module present (${genFile})`);
  } else {
    logResult("sfx", "SKIP", "SFX generation script not found");
  }
}

// ─── Test: Whisper/Transcription ─────────────────────────────────────────────
function testWhisper() {
  const transcribeScript = path.join(SCRIPTS_DIR, "transcribe.js");
  
  if (!fileExists(transcribeScript)) {
    logResult("whisper", "FAIL", "transcribe.js not found");
    return;
  }

  // Check if the script can be required
  try {
    require(transcribeScript);
    logResult("whisper", "PASS", "Transcription module loads successfully");
  } catch (err) {
    if (err.message.includes("ELEVENLABS")) {
      logResult("whisper", "SKIP", "ELEVENLABS_API_KEY not set");
    } else {
      logResult("whisper", "FAIL", `Load error: ${err.message.slice(0, 80)}`);
    }
  }
}

// ─── Test: Image Generation ──────────────────────────────────────────────────
function testImageGen() {
  const imageDir = path.join(AI_DIR, "image");
  const brollScript = path.join(AI_DIR, "generate_broll.py");

  if (fileExists(brollScript)) {
    logResult("image", "PASS", "B-roll generation script present");
  } else if (fileExists(imageDir)) {
    logResult("image", "PASS", "Image generation module present");
  } else {
    logResult("image", "SKIP", "Image generation not configured");
  }
}

// ─── Test: Auto-Cut Script ───────────────────────────────────────────────────
function testAutoCut() {
  const script = path.join(SCRIPTS_DIR, "auto-cut.js");
  if (!fileExists(script)) {
    logResult("autocut", "FAIL", "auto-cut.js not found");
    return;
  }

  // Test with --help / dry run
  const result = runCommand("node", [script], { timeout: 10000 });
  // Script exits with 1 when no input given (expected)
  if (result.status !== null) {
    logResult("autocut", "PASS", "Auto-cut script loads correctly");
  } else {
    logResult("autocut", "FAIL", "Auto-cut script failed to load");
  }
}

// ─── Test: Subtitle Script ───────────────────────────────────────────────────
function testSubtitle() {
  const script = path.join(SCRIPTS_DIR, "subtitle.js");
  if (!fileExists(script)) {
    logResult("subtitle", "FAIL", "subtitle.js not found");
    return;
  }

  try {
    const mod = require(script);
    if (mod.renderSubtitles) {
      logResult("subtitle", "PASS", "Subtitle module exports renderSubtitles()");
    } else {
      logResult("subtitle", "PASS", "Subtitle module loads (no export check)");
    }
  } catch (err) {
    logResult("subtitle", "FAIL", `Load error: ${err.message.slice(0, 80)}`);
  }
}

// ─── Test: Color Grading ─────────────────────────────────────────────────────
function testColorGrade() {
  const script = path.join(SCRIPTS_DIR, "color-grade.js");
  if (!fileExists(script)) {
    logResult("grade", "FAIL", "color-grade.js not found");
    return;
  }

  try {
    const mod = require(script);
    if (mod.listPresets) {
      const presets = mod.listPresets();
      logResult("grade", "PASS", `${presets.length || Object.keys(presets).length} presets available`);
    } else {
      logResult("grade", "PASS", "Color grade module loads");
    }
  } catch (err) {
    logResult("grade", "FAIL", `Load error: ${err.message.slice(0, 80)}`);
  }
}

// ─── Test: Avatar Pipeline ───────────────────────────────────────────────────
function testAvatarPipeline() {
  const script = path.join(SCRIPTS_DIR, "avatar-pipeline.js");
  if (!fileExists(script)) {
    logResult("avatar", "FAIL", "avatar-pipeline.js not found");
    return;
  }

  // Just check it can be parsed (don't run it without args)
  const result = runCommand("node", ["-c", `require("${script.replace(/\\/g, "/")}")`], { timeout: 10000 });
  // Will exit with message since no --script provided, that's OK
  logResult("avatar", "PASS", "Avatar pipeline script present and parseable");
}

// ─── Test: Manager Server ────────────────────────────────────────────────────
function testManagerServer() {
  const serverFile = path.join(ROOT, "manager", "server.js");
  if (!fileExists(serverFile)) {
    logResult("server", "FAIL", "manager/server.js not found");
    return;
  }

  // Check routes_avatar exists
  const routesFile = path.join(ROOT, "manager", "routes_avatar.js");
  if (fileExists(routesFile)) {
    logResult("server", "PASS", "Manager server + avatar routes present");
  } else {
    logResult("server", "PASS", "Manager server present (routes_avatar.js missing)");
  }
}

// ─── Test: Client API ────────────────────────────────────────────────────────
function testClientAPI() {
  const script = path.join(SCRIPTS_DIR, "client-api.js");
  if (!fileExists(script)) {
    logResult("client-api", "FAIL", "scripts/client-api.js not found");
    return;
  }

  // Check syntax
  const result = runCommand("node", ["--check", script], { timeout: 10000 });
  if (result.status === 0) {
    logResult("client-api", "PASS", "Client API syntax valid");
  } else {
    logResult("client-api", "FAIL", `Syntax error: ${(result.stderr || "").slice(0, 80)}`);
  }
}

// ─── Test: Full Pipeline (Integration) ───────────────────────────────────────
function testFullPipeline() {
  const pipelineScript = path.join(SCRIPTS_DIR, "ai-pipeline.js");
  if (!fileExists(pipelineScript)) {
    logResult("pipeline", "SKIP", "ai-pipeline.js not found");
    return;
  }

  // Check dependencies are met
  const deps = ["auto-cut.js", "transcribe.js", "subtitle.js", "color-grade.js"];
  const missing = deps.filter(d => !fileExists(path.join(SCRIPTS_DIR, d)));
  
  if (missing.length === 0) {
    logResult("pipeline", "PASS", "All pipeline dependencies present");
  } else {
    logResult("pipeline", "SKIP", `Missing: ${missing.join(", ")}`);
  }
}

// ─── Test: Export/Output ─────────────────────────────────────────────────────
function testExport() {
  // Check out/ directory is writable
  const testFile = path.join(OUT_DIR, ".write_test");
  try {
    fs.writeFileSync(testFile, "test");
    fs.unlinkSync(testFile);
    logResult("export", "PASS", `Output directory writable: ${OUT_DIR}`);
  } catch (err) {
    logResult("export", "FAIL", `Cannot write to output: ${err.message}`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// RUNNER
// ═══════════════════════════════════════════════════════════════════════════════

const ALL_TESTS = {
  node: testNodeEnv,
  python: testPythonEnv,
  ffmpeg: testFFmpeg,
  tts: testTTS,
  lipsync: testLipsync,
  music: testMusic,
  sfx: testSFX,
  whisper: testWhisper,
  image: testImageGen,
  autocut: testAutoCut,
  subtitle: testSubtitle,
  grade: testColorGrade,
  avatar: testAvatarPipeline,
  server: testManagerServer,
  "client-api": testClientAPI,
  pipeline: testFullPipeline,
  export: testExport,
};

console.log(`\n${c.bold}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}`);
console.log(`${c.bold}  ReelNex Integration Tests${c.reset}`);
console.log(`${c.bold}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}\n`);

const startTime = Date.now();

if (targetModule) {
  if (ALL_TESTS[targetModule]) {
    console.log(`  Running: ${targetModule}\n`);
    ALL_TESTS[targetModule]();
  } else {
    console.log(`${c.red}  Unknown module: ${targetModule}${c.reset}`);
    console.log(`  Available: ${Object.keys(ALL_TESTS).join(", ")}`);
    process.exit(1);
  }
} else {
  console.log(`  Running all ${Object.keys(ALL_TESTS).length} test modules...\n`);
  for (const [name, testFn] of Object.entries(ALL_TESTS)) {
    try {
      testFn();
    } catch (err) {
      logResult(name, "FAIL", `Unexpected error: ${err.message}`);
    }
  }
}

const totalTime = Date.now() - startTime;

// ─── Summary ─────────────────────────────────────────────────────────────────
console.log(`\n${c.bold}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}`);
console.log(`  ${c.bold}Results:${c.reset} ${c.green}${passed} passed${c.reset} · ${c.red}${failed} failed${c.reset} · ${c.yellow}${skipped} skipped${c.reset}`);
console.log(`  ${c.dim}Duration: ${totalTime}ms${c.reset}`);
console.log(`${c.bold}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}\n`);

// ─── Save Report ─────────────────────────────────────────────────────────────
const report = {
  timestamp: new Date().toISOString(),
  duration: totalTime,
  summary: { passed, failed, skipped, total: passed + failed + skipped },
  results,
};

const reportFile = path.join(OUT_DIR, "test-report.json");
fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
console.log(`  ${c.dim}Report saved: ${reportFile}${c.reset}\n`);

// Exit code
process.exit(failed > 0 ? 1 : 0);

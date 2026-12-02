/**
 * ai-broll-bridge.js — Fetch B-roll clips from Pexels API by keyword
 *
 * Uses Pexels video search to find professional stock footage matching keywords,
 * downloads clips to assets/, and inserts them into video.config.js.
 *
 * Usage:
 *   node scripts/ai-broll-bridge.js --keywords "shooting,focus,sports" --timestamps "10,30,60"
 *   node scripts/ai-broll-bridge.js --from-pipeline out/pipeline_xxx/broll_suggestions.json
 *   node scripts/ai-broll-bridge.js --test
 */

"use strict";

const fs      = require("fs");
const path    = require("path");
const https   = require("https");
const http    = require("http");
const { execSync } = require("child_process");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const ROOT       = path.join(__dirname, "..");
const ASSETS_DIR = path.join(ROOT, "assets");
const CONFIG     = path.join(ROOT, "studio", "src", "video.config.js");

const PEXELS_KEY = process.env.PEXELS_API_KEY;

// ─── Args ─────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const keywordsArg   = getArg("--keywords", "");
const timestampsArg = getArg("--timestamps", "");
const fromPipeline  = getArg("--from-pipeline", "");
const orientation   = getArg("--orientation", "portrait"); // portrait for reels
const isTest        = args.includes("--test");

// ─── Pexels search ────────────────────────────────────────────────────────────
function pexelsSearch(query) {
  return new Promise((resolve, reject) => {
    if (!PEXELS_KEY) {
      reject(new Error("PEXELS_API_KEY not set in .env"));
      return;
    }

    const params = new URLSearchParams({
      query,
      orientation,
      size: "medium",
      per_page: 5,
    });

    const options = {
      hostname: "api.pexels.com",
      path: `/videos/search?${params}`,
      headers: { Authorization: PEXELS_KEY },
    };

    https.get(options, (res) => {
      let data = "";
      res.on("data", (d) => (data += d));
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          resolve(json);
        } catch (e) {
          reject(new Error(`Pexels parse error: ${e.message}`));
        }
      });
    }).on("error", reject);
  });
}

// ─── Pick best video file (~2-5 seconds, SD quality) ──────────────────────────
function pickVideoFile(video) {
  const files = video.video_files || [];
  // Prefer portrait HD (720p or 1080p)
  const sorted = files
    .filter(f => f.link && f.width && f.height)
    .sort((a, b) => {
      const aPortrait = a.height > a.width ? 1 : 0;
      const bPortrait = b.height > b.width ? 1 : 0;
      if (aPortrait !== bPortrait) return bPortrait - aPortrait;
      return b.height - a.height;
    });
  return sorted[0] || files[0];
}

// ─── Download a URL to a file path ─────────────────────────────────────────────
function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith("https") ? https : http;
    const file  = fs.createWriteStream(destPath);

    proto.get(url, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        file.close();
        fs.unlinkSync(destPath);
        return downloadFile(res.headers.location, destPath).then(resolve).catch(reject);
      }
      res.pipe(file);
      file.on("finish", () => { file.close(); resolve(destPath); });
    }).on("error", (err) => {
      file.close();
      fs.unlinkSync(destPath);
      reject(err);
    });
  });
}

// ─── Trim clip to target duration using ffmpeg ────────────────────────────────
function trimClip(inputPath, outputPath, durationSec = 3) {
  try {
    const ffmpeg = require("ffmpeg-static");
    execSync(
      `"${ffmpeg}" -y -i "${inputPath}" -t ${durationSec} -c:v libx264 -profile:v baseline -level 3.1 -crf 22 -preset fast -an -movflags +faststart "${outputPath}"`,
      { stdio: "pipe" }
    );
    fs.unlinkSync(inputPath);
    return outputPath;
  } catch (e) {
    fs.renameSync(inputPath, outputPath);
    return outputPath;
  }
}

// ─── Fetch one B-roll clip for a keyword ─────────────────────────────────────
// destDir/namePrefix let callers (e.g. the manager pipeline) namespace clips
// per-job instead of colliding on the shared assets/broll_N.mp4 CLI default.
async function fetchBroll(keyword, timestamp, index, opts = {}) {
  const { destDir = ASSETS_DIR, namePrefix = "broll", clipLength = 3 } = opts;
  console.log(`\n[${index + 1}] Searching Pexels: "${keyword}"...`);

  const result = await pexelsSearch(keyword);
  const videos = result.videos || [];

  if (!videos.length) {
    console.log(`  No results for "${keyword}"`);
    return { keyword, timestamp, status: "not_found" };
  }

  const video   = videos[0];
  const fileObj = pickVideoFile(video);

  if (!fileObj || !fileObj.link) {
    console.log(`  No downloadable file for "${keyword}"`);
    return { keyword, timestamp, status: "no_file" };
  }

  fs.mkdirSync(destDir, { recursive: true });
  const ext      = fileObj.link.includes(".mp4") ? "mp4" : "mp4";
  const rawPath  = path.join(destDir, `${namePrefix}_${index + 1}_raw.${ext}`);
  const finalPath = path.join(destDir, `${namePrefix}_${index + 1}.mp4`);

  console.log(`  Found: "${video.user.name}" — ${video.duration}s | ${fileObj.width}x${fileObj.height}`);
  console.log(`  Downloading...`);

  await downloadFile(fileObj.link, rawPath);
  const sizeMB = (fs.statSync(rawPath).size / 1024 / 1024).toFixed(1);
  console.log(`  Downloaded: ${sizeMB} MB`);

  console.log(`  Trimming to ${clipLength}s...`);
  trimClip(rawPath, finalPath, clipLength);
  console.log(`  Done → ${finalPath}`);

  return {
    keyword,
    timestamp,
    clip: destDir === ASSETS_DIR ? `./assets/${path.basename(finalPath)}` : finalPath,
    path: finalPath, // absolute path, always populated regardless of destDir
    source: `Pexels — ${video.user.name}`,
    pexels_url: video.url,
    status: "ok",
  };
}

// ─── Insert B-rolls into video.config.js ──────────────────────────────────────
function insertBrollsIntoConfig(results) {
  if (!fs.existsSync(CONFIG)) {
    console.error("video.config.js not found. Run the pipeline first.");
    return;
  }

  const raw = fs.readFileSync(CONFIG, "utf8");
  let config;
  try {
    const fn = new Function(raw.replace(/^export const/, "const") + "\nreturn VIDEO_CONFIG;");
    config = fn();
  } catch (e) {
    console.error("Cannot parse video.config.js:", e.message);
    return;
  }

  const scenes = [...config.scenes];
  const FPS    = config.fps || 30;

  for (const result of results) {
    if (result.status !== "ok" || !result.clip) continue;

    const ts  = result.timestamp;
    const dur = 3.0;
    const bScene = {
      start:     ts,
      end:       ts + dur,
      startFrom: 0,
      clip:      result.clip,
      text:      null,
    };

    const overlapping = scenes.findIndex(s => s.start < ts && s.end > ts);
    if (overlapping !== -1) {
      const orig   = scenes[overlapping];
      const before = { ...orig, end: ts };
      const after  = { ...orig, start: ts + dur, end: orig.end, startFrom: (orig.startFrom || 0) + Math.round(dur * FPS) };
      scenes.splice(overlapping, 1, before, bScene, after);
    } else {
      const insertIdx = scenes.findIndex(s => s.start >= ts);
      scenes.splice(insertIdx === -1 ? scenes.length : insertIdx, 0, bScene);
    }
  }

  const scenesStr = scenes.map(s => `    {
      start: ${s.start}, end: ${s.end},${s.startFrom !== undefined ? `\n      startFrom: ${s.startFrom},` : ""}
      clip: "${s.clip}",
      text: ${s.text ? JSON.stringify(s.text) : "null"},${s.textPosition ? `\n      textPosition: "${s.textPosition}",\n      textStyle: "${s.textStyle}",` : ""}
    }`).join(",\n");

  const newConfig = raw.replace(/scenes:\s*\[[\s\S]*?\],/, `scenes: [\n${scenesStr}\n  ],`);
  fs.writeFileSync(CONFIG, newConfig, "utf8");

  const ok = results.filter(r => r.status === "ok").length;
  console.log(`\nUpdated video.config.js with ${ok} B-roll clips`);
  console.log("Refresh localhost:3002 to see changes");
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log("\nReelNex B-roll (Pexels)\n");

  if (!PEXELS_KEY) {
    console.error("Set PEXELS_API_KEY in .env");
    process.exit(1);
  }
  console.log("Pexels API key found");
  fs.mkdirSync(ASSETS_DIR, { recursive: true });

  if (isTest) {
    console.log("Test: searching for 'shooting range focus'...");
    const r = await fetchBroll("shooting range focus", 0, 0);
    console.log("Result:", r);
    return;
  }

  let keywords   = [];
  let timestamps = [];

  if (fromPipeline) {
    if (!fs.existsSync(fromPipeline)) {
      console.error("File not found:", fromPipeline);
      process.exit(1);
    }
    const data = JSON.parse(fs.readFileSync(fromPipeline, "utf8"));
    const items = data.keywords || data;
    keywords   = items.map(k => k.keyword || k);
    timestamps = items.map(k => k.timestamp || 0);
  } else if (keywordsArg) {
    keywords   = keywordsArg.split(",").map(k => k.trim());
    timestamps = timestampsArg ? timestampsArg.split(",").map(Number) : keywords.map((_, i) => i * 10);
  } else {
    console.log("Usage:");
    console.log('  node scripts/ai-broll-bridge.js --keywords "shooting,focus,sports" --timestamps "10,30,60"');
    console.log('  node scripts/ai-broll-bridge.js --from-pipeline out/pipeline_xxx/broll_suggestions.json');
    console.log('  node scripts/ai-broll-bridge.js --test');
    return;
  }

  const results = [];
  for (let i = 0; i < keywords.length; i++) {
    const r = await fetchBroll(keywords[i], timestamps[i], i);
    results.push(r);
  }

  console.log("\nSummary:");
  results.forEach(r => console.log(`  [${r.status}] ${r.keyword} at ${r.timestamp}s`));

  insertBrollsIntoConfig(results);
}

if (require.main === module) {
  main().catch(e => { console.error("Error:", e.message); process.exit(1); });
}

module.exports = { fetchBroll, pexelsSearch, pickVideoFile };

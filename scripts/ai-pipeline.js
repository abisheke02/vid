/**
 * ai-pipeline.js — ReelNex Full AI Production Pipeline
 *
 * Stages:
 *  1. Extract audio from video (ffmpeg)
 *  2. Transcribe speech — Tamil/English/any language (OpenAI Whisper)
 *  3. Analyze content — topics, switches, deliverables (Claude)
 *  4. Plan smart cuts — keep/remove map with timestamps
 *  5. Execute cuts — export trimmed video
 *  6. Generate content script — ready for Remotion template
 *  7. Fetch B-roll suggestions (Pexels API)
 *  8. Map sound effects — per scene type
 *  9. Output full report + all files
 *
 * Usage:
 *   node scripts/ai-pipeline.js assets/myvideo.mp4
 *   node scripts/ai-pipeline.js assets/myvideo.mp4 --lang ta   (force Tamil)
 *   node scripts/ai-pipeline.js assets/myvideo.mp4 --skip-cut  (analyze only)
 *   node scripts/ai-pipeline.js assets/myvideo.mp4 --template template1
 */

"use strict";
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");
const ffmpegBin = require("ffmpeg-static");

// ─── API clients ──────────────────────────────────────────────────────────────
const OpenAI = require("openai");
const Anthropic = require("@anthropic-ai/sdk");

const openai = new OpenAI.default({ apiKey: process.env.OPENAI_API_KEY });
const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });

const ROOT = path.join(__dirname, "..");

// ─── Args ─────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const inputArg = args.find((a) => !a.startsWith("--"));

if (!inputArg) {
  console.error(
    "Usage: node scripts/ai-pipeline.js <video_file> [options]\n" +
    "  --lang ta          Language code (ta=Tamil, hi=Hindi, en=English, auto=detect)\n" +
    "  --template <id>    Template to use (default: template1)\n" +
    "  --skip-cut         Skip video cutting, analysis only\n" +
    "  --skip-broll       Skip B-roll search\n"
  );
  process.exit(1);
}

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const inputPath = path.resolve(inputArg);
const lang = getArg("--lang", "auto");        // "auto" = Whisper detects
const templateId = getArg("--template", "template1");
const skipCut = args.includes("--skip-cut");
const skipBroll = args.includes("--skip-broll");

if (!fs.existsSync(inputPath)) {
  console.error("File not found:", inputPath);
  process.exit(1);
}

const baseName = path.basename(inputPath, path.extname(inputPath));
const outDir = path.join(ROOT, "out", `pipeline_${baseName}_${Date.now()}`);
fs.mkdirSync(outDir, { recursive: true });

// ─── Helpers ──────────────────────────────────────────────────────────────────
function log(msg) { console.log(msg); }
function step(n, title) { console.log(`\n${"─".repeat(60)}\nStep ${n}: ${title}\n${"─".repeat(60)}`); }
function fmt(s) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

// ─── STEP 1: Get video duration ────────────────────────────────────────────────
function getDuration() {
  const r = spawnSync(ffmpegBin, ["-i", inputPath], { encoding: "utf8" });
  const m = ((r.stdout || "") + (r.stderr || "")).match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  if (!m) return null;
  return parseInt(m[1]) * 3600 + parseInt(m[2]) * 60 + parseFloat(m[3]);
}

// ─── STEP 2: Extract audio ────────────────────────────────────────────────────
function extractAudio() {
  const audioPath = path.join(outDir, "audio.mp3");
  log("  Extracting audio track...");
  const r = spawnSync(ffmpegBin, [
    "-y", "-i", inputPath,
    "-ar", "16000", "-ac", "1",
    "-c:a", "libmp3lame", "-b:a", "128k",
    audioPath,
  ], { encoding: "utf8", timeout: 120000 });

  if (!fs.existsSync(audioPath)) {
    throw new Error("Audio extraction failed: " + r.stderr?.slice(-300));
  }
  const sizeMB = (fs.statSync(audioPath).size / 1024 / 1024).toFixed(1);
  log(`  Audio extracted: ${sizeMB} MB → ${audioPath}`);
  return audioPath;
}

// ─── STEP 3: Transcribe (Whisper) ─────────────────────────────────────────────
async function transcribe(audioPath) {
  log("  Sending to OpenAI Whisper...");
  log(`  Language: ${lang === "auto" ? "auto-detect" : lang}`);

  const params = {
    file: fs.createReadStream(audioPath),
    model: "whisper-1",
    response_format: "verbose_json",
    timestamp_granularities: ["segment"],
  };
  if (lang !== "auto") params.language = lang;

  const result = await openai.audio.transcriptions.create(params);

  const transcriptPath = path.join(outDir, "transcript.json");
  fs.writeFileSync(transcriptPath, JSON.stringify(result, null, 2), "utf8");

  log(`  Language detected: ${result.language}`);
  log(`  Segments: ${result.segments?.length || 0}`);
  log(`  Transcript saved: transcript.json`);

  return result;
}

// ─── STEP 4: Analyze content (Claude) ────────────────────────────────────────
async function analyzeContent(transcript, duration) {
  log("  Building transcript text for analysis...");

  // Format segments with timestamps for Claude
  const segments = transcript.segments || [];
  const formattedTranscript = segments
    .map((s) => `[${fmt(s.start)} → ${fmt(s.end)}] ${s.text.trim()}`)
    .join("\n");

  const fullText = transcript.text || formattedTranscript;

  log(`  Sending to Claude for analysis...`);
  log(`  Transcript length: ${fullText.length} characters`);

  const prompt = `You are a video content editor and script analyzer.

I have a video transcript (approximately ${Math.round(duration / 60)} minutes long) with timestamped segments. The speaker may be speaking in Tamil, English, or a mix (Tamil + English code-switching is common in Indian content).

TRANSCRIPT WITH TIMESTAMPS:
${formattedTranscript}

Please analyze this and provide a detailed JSON response with exactly this structure:

{
  "detected_language": "Tamil/English/Tamil+English mix",
  "summary": "2-3 sentence summary of the entire video content in English",

  "main_topics": [
    {
      "topic_id": 1,
      "title": "Topic name in English",
      "description": "What this section is about",
      "start_time": 0.0,
      "end_time": 45.0,
      "key_message": "The single most important point from this section",
      "content_type": "intro|teaching|demo|story|cta|filler|off_topic"
    }
  ],

  "topic_switches": [
    {
      "at_time": 45.0,
      "from_topic": "Topic 1 name",
      "to_topic": "Topic 2 name",
      "is_abrupt": true,
      "note": "Speaker abruptly switched without completing previous point"
    }
  ],

  "content_quality_map": [
    {
      "start_time": 0.0,
      "end_time": 30.0,
      "keep": true,
      "reason": "Strong hook, key message delivered clearly"
    },
    {
      "start_time": 30.0,
      "end_time": 45.0,
      "keep": false,
      "reason": "Filler content, repeated point, or went off-topic"
    }
  ],

  "deliverable_content": {
    "hook": { "text": "Best opening line/phrase for a reel", "timestamp": 0.0 },
    "main_points": [
      { "point": "Key point 1", "timestamp": 10.0 },
      { "point": "Key point 2", "timestamp": 25.0 }
    ],
    "cta": { "text": "Call to action or closing message", "timestamp": 100.0 }
  },

  "reel_script": [
    {
      "start": 0.0,
      "end": 5.0,
      "scene_type": "hook",
      "text_overlay": "Bold text to show on screen",
      "note": "Opening scene"
    }
  ],

  "broll_keywords": [
    "search term 1 for stock footage",
    "search term 2",
    "search term 3",
    "search term 4",
    "search term 5"
  ],

  "sound_effects": {
    "intro": "upbeat cinematic rise",
    "transitions": "whoosh",
    "background_mood": "motivational/energetic/calm/dramatic",
    "outro": "success chime"
  },

  "total_removable_seconds": 0,
  "content_score": 8,
  "editing_notes": "Any important notes for the editor"
}

Be specific with timestamps matching the transcript. For Tamil content, translate key phrases to English for text overlays. Mark filler words, repeated content, off-topic digressions, and long pauses as keep:false.`;

  const response = await anthropic.messages.create({
    model: "claude-opus-4-8",
    max_tokens: 6000,
    messages: [{ role: "user", content: prompt }],
  });

  const responseText = response.content[0].text;

  // Extract JSON from response
  const jsonMatch = responseText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("Claude did not return valid JSON");

  const analysis = JSON.parse(jsonMatch[0]);

  const analysisPath = path.join(outDir, "analysis.json");
  fs.writeFileSync(analysisPath, JSON.stringify(analysis, null, 2), "utf8");
  log(`  Analysis saved: analysis.json`);

  return analysis;
}

// ─── STEP 5: Plan cuts from analysis ──────────────────────────────────────────
function planCuts(analysis, duration) {
  const qualityMap = analysis.content_quality_map || [];

  // Get all "remove" intervals
  const removeIntervals = qualityMap
    .filter((seg) => !seg.keep)
    .map((seg) => ({ start: seg.start_time, end: seg.end_time, reason: seg.reason }));

  // Merge overlapping
  if (!removeIntervals.length) return { keepSegments: [{ start: 0, end: duration }], removeIntervals: [] };

  const sorted = [...removeIntervals].sort((a, b) => a.start - b.start);
  const merged = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    if (sorted[i].start <= last.end + 0.5) {
      last.end = Math.max(last.end, sorted[i].end);
    } else {
      merged.push({ ...sorted[i] });
    }
  }

  // Build keep segments
  const PADDING = 0.15;
  const keepSegments = [];
  let cursor = 0;

  for (const rem of merged) {
    const ks = cursor + PADDING;
    const ke = rem.start - PADDING;
    if (ke - ks > 0.5) keepSegments.push({ start: Math.max(0, ks), end: Math.min(duration, ke) });
    cursor = Math.min(rem.end, duration);
  }
  if (duration - cursor > 0.5) keepSegments.push({ start: cursor + PADDING, end: duration });

  return { keepSegments, removeIntervals: merged };
}

// ─── STEP 6: Execute video cuts ────────────────────────────────────────────────
function executeCuts(keepSegments) {
  const tmpDir = path.join(os.tmpdir(), `rnx_pipe_${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const segFiles = [];

  log(`  Cutting ${keepSegments.length} segments...`);

  for (let i = 0; i < keepSegments.length; i++) {
    const seg = keepSegments[i];
    const segFile = path.join(tmpDir, `seg_${String(i).padStart(4, "0")}.mp4`);
    process.stdout.write(`  [${i + 1}/${keepSegments.length}] ${fmt(seg.start)} → ${fmt(seg.end)} ... `);

    const r = spawnSync(ffmpegBin, [
      "-y", "-ss", seg.start.toFixed(4), "-to", seg.end.toFixed(4),
      "-i", inputPath,
      "-c:v", "libx264", "-crf", "18", "-preset", "fast",
      "-c:a", "aac", "-b:a", "192k",
      "-movflags", "+faststart", segFile,
    ], { encoding: "utf8", timeout: 300000 });

    if (!fs.existsSync(segFile)) {
      console.log(`FAILED — ${r.stderr?.slice(-200)}`);
    } else {
      segFiles.push(segFile);
      console.log("✓");
    }
  }

  // Concat
  const outputFile = path.join(outDir, `${baseName}_edited.mp4`);
  if (segFiles.length === 1) {
    fs.copyFileSync(segFiles[0], outputFile);
  } else {
    const listPath = path.join(os.tmpdir(), `rnx_list_${Date.now()}.txt`);
    fs.writeFileSync(listPath, segFiles.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"));
    spawnSync(ffmpegBin, [
      "-y", "-f", "concat", "-safe", "0", "-i", listPath,
      "-c", "copy", "-movflags", "+faststart", outputFile,
    ], { encoding: "utf8", timeout: 300000 });
    fs.unlinkSync(listPath);
  }

  segFiles.forEach((f) => { try { fs.unlinkSync(f); } catch {} });
  try { fs.rmdirSync(tmpDir); } catch {}

  return outputFile;
}

// ─── STEP 7: Generate content script for template ─────────────────────────────
function generateContentScript(analysis, keepSegments) {
  const template = JSON.parse(
    fs.readFileSync(path.join(ROOT, "templates", `${templateId}.json`), "utf8")
  );

  const reelScript = analysis.reel_script || [];
  const lines = [
    `# Auto-generated content script — ReelNex AI Pipeline`,
    `# Source: ${path.basename(inputPath)}`,
    `# Generated: ${new Date().toISOString().slice(0, 10)}`,
    `# Language: ${analysis.detected_language}`,
    `# Format: START-END | CLIP_FILE | SCENE_TYPE | TEXT`,
    ``,
  ];

  // Map reel_script segments to keep segments (rebuild timing)
  let cursor = 0;
  reelScript.forEach((scene, i) => {
    const clipDuration = (scene.end || (scene.start + 5)) - scene.start;
    const start = parseFloat(cursor.toFixed(2));
    const end = parseFloat((cursor + clipDuration).toFixed(2));
    const clipFile = `clip${String(i + 1).padStart(2, "0")}.mp4`;
    const text = scene.text_overlay ? scene.text_overlay.replace(/\n/g, "\\n") : "";
    const sceneType = scene.scene_type || "clean";

    if (text) {
      lines.push(`${start}-${end} | ${clipFile} | ${sceneType} | ${text}`);
    } else {
      lines.push(`${start}-${end} | ${clipFile} | clean`);
    }
    cursor = end;
  });

  // If reel_script is empty, build from keep segments
  if (!reelScript.length) {
    const types = ["hook", "feature", "soft", "clean", "location", "cta"];
    keepSegments.forEach((seg, i) => {
      const sceneType = types[Math.min(i, types.length - 1)];
      const text = analysis.deliverable_content?.main_points?.[i]?.point || "";
      const clipFile = `clip${String(i + 1).padStart(2, "0")}.mp4`;
      if (text) {
        lines.push(`${seg.start.toFixed(1)}-${seg.end.toFixed(1)} | ${clipFile} | ${sceneType} | ${text}`);
      } else {
        lines.push(`${seg.start.toFixed(1)}-${seg.end.toFixed(1)} | ${clipFile} | clean`);
      }
    });
  }

  const scriptPath = path.join(outDir, "content_script.txt");
  fs.writeFileSync(scriptPath, lines.join("\n"), "utf8");
  log(`  Content script saved: content_script.txt`);
  return scriptPath;
}

// ─── STEP 8: Fetch B-rolls (Pexels) ──────────────────────────────────────────
async function fetchBrolls(keywords) {
  if (!process.env.PEXELS_API_KEY) {
    log("  ⚠️  No PEXELS_API_KEY — B-roll search skipped");
    return keywords.map((kw) => ({ keyword: kw, url: null, note: "Add PEXELS_API_KEY to .env" }));
  }

  const results = [];
  for (const keyword of keywords.slice(0, 5)) {
    try {
      const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(keyword)}&per_page=3&orientation=portrait`;
      const resp = await fetch(url, {
        headers: { Authorization: process.env.PEXELS_API_KEY },
      });
      const data = await resp.json();
      const videos = (data.videos || []).map((v) => ({
        keyword,
        id: v.id,
        duration: v.duration,
        preview: v.image,
        download: v.video_files?.find((f) => f.quality === "hd")?.link || v.video_files?.[0]?.link,
        credit: `${v.user?.name} on Pexels`,
      }));
      results.push(...videos);
      log(`  "${keyword}" → ${videos.length} clips found`);
    } catch (e) {
      log(`  "${keyword}" → search failed: ${e.message}`);
    }
  }

  const brollPath = path.join(outDir, "broll_suggestions.json");
  fs.writeFileSync(brollPath, JSON.stringify(results, null, 2), "utf8");
  log(`  B-roll suggestions saved: broll_suggestions.json`);
  return results;
}

// ─── STEP 9: Print final report ────────────────────────────────────────────────
function printReport(analysis, cutPlan, brolls, outputFile, duration) {
  const keptDuration = cutPlan.keepSegments.reduce((s, seg) => s + seg.end - seg.start, 0);
  const removed = duration - keptDuration;

  console.log(`\n${"═".repeat(60)}`);
  console.log("📋 REELNEX AI PIPELINE — FINAL REPORT");
  console.log(`${"═".repeat(60)}`);

  console.log(`\n🌐 Language: ${analysis.detected_language}`);
  console.log(`📝 Summary:\n   ${analysis.summary}`);

  console.log(`\n📌 TOPICS FOUND (${analysis.main_topics?.length || 0}):`);
  (analysis.main_topics || []).forEach((t, i) => {
    console.log(`   [${i + 1}] ${fmt(t.start_time)} → ${fmt(t.end_time)}  "${t.title}"`);
    console.log(`        ${t.content_type.toUpperCase()} — ${t.key_message}`);
  });

  if (analysis.topic_switches?.length) {
    console.log(`\n🔀 TOPIC SWITCHES (${analysis.topic_switches.length}):`);
    analysis.topic_switches.forEach((sw) => {
      console.log(`   ${fmt(sw.at_time)}  ${sw.from_topic} → ${sw.to_topic}${sw.is_abrupt ? " ⚠️ abrupt" : ""}`);
    });
  }

  console.log(`\n✂️  CUT PLAN:`);
  console.log(`   Original: ${fmt(duration)}  →  Edited: ${fmt(keptDuration)}`);
  console.log(`   Removed: ${removed.toFixed(1)}s across ${cutPlan.removeIntervals.length} sections`);
  cutPlan.removeIntervals.forEach((r, i) => {
    console.log(`   [${i + 1}] Remove ${fmt(r.start)} → ${fmt(r.end)} — ${r.reason}`);
  });

  console.log(`\n🎬 DELIVERABLE CONTENT:`);
  const d = analysis.deliverable_content || {};
  if (d.hook) console.log(`   Hook:  "${d.hook.text}" (${fmt(d.hook.timestamp)})`);
  (d.main_points || []).forEach((p, i) => {
    console.log(`   Point ${i + 1}: "${p.point}" (${fmt(p.timestamp)})`);
  });
  if (d.cta) console.log(`   CTA:   "${d.cta.text}" (${fmt(d.cta.timestamp)})`);

  console.log(`\n🎥 B-ROLL KEYWORDS: ${analysis.broll_keywords?.join(", ")}`);
  console.log(`🎵 SOUND: ${analysis.sound_effects?.background_mood} — ${analysis.sound_effects?.background_mood}`);

  console.log(`\n📁 OUTPUT FILES:`);
  console.log(`   ${outDir}/`);
  console.log(`   ├── transcript.json      (full timestamped transcript)`);
  console.log(`   ├── analysis.json        (content analysis + topic map)`);
  console.log(`   ├── content_script.txt   (ready for npm run generate)`);
  console.log(`   ├── broll_suggestions.json`);
  if (outputFile) console.log(`   └── ${path.basename(outputFile)}  (edited video)`);

  console.log(`\n🚀 NEXT STEPS:`);
  console.log(`   1. Review content_script.txt — edit text overlays if needed`);
  console.log(`   2. Add backup clips to assets/`);
  console.log(`   3. npm run generate ${outDir}/content_script.txt ${templateId}`);
  console.log(`   4. npm run studio  (preview at localhost:3002)`);
  console.log(`   5. npm run render  (export final video)`);
  console.log(`${"═".repeat(60)}\n`);
}

// ─── MAIN ──────────────────────────────────────────────────────────────────────
(async function main() {
  console.log("\n🚀 ReelNex AI Pipeline");
  console.log(`   Input:  ${inputPath}`);
  console.log(`   Output: ${outDir}`);

  // Check API keys
  const missingKeys = [];
  if (!process.env.OPENAI_API_KEY) missingKeys.push("OPENAI_API_KEY");
  if (!process.env.ANTHROPIC_API_KEY) missingKeys.push("ANTHROPIC_API_KEY");
  if (missingKeys.length) {
    console.error(`\n❌ Missing API keys in .env: ${missingKeys.join(", ")}`);
    console.error("   Copy .env.example to .env and add your keys.");
    process.exit(1);
  }

  const duration = getDuration();
  if (!duration) { console.error("❌ Cannot read video"); process.exit(1); }
  console.log(`   Duration: ${fmt(duration)}\n`);

  try {
    // Step 1 & 2: Extract + Transcribe
    step(1, "Extract Audio");
    const audioPath = extractAudio();

    step(2, "Transcribe Speech (Whisper)");
    const transcript = await transcribe(audioPath);

    // Step 3: Analyze
    step(3, "Analyze Content (Claude)");
    const analysis = await analyzeContent(transcript, duration);

    // Print topic summary immediately
    log(`\n  ✅ Detected: ${analysis.detected_language}`);
    log(`  📌 Topics found: ${analysis.main_topics?.length}`);
    log(`  🔀 Topic switches: ${analysis.topic_switches?.length}`);
    log(`  ✂️  Removable sections: ${analysis.content_quality_map?.filter((s) => !s.keep).length}`);

    // Step 4: Plan cuts
    step(4, "Plan Smart Cuts");
    const cutPlan = planCuts(analysis, duration);
    log(`  Keep segments: ${cutPlan.keepSegments.length}`);
    log(`  Remove sections: ${cutPlan.removeIntervals.length}`);
    cutPlan.removeIntervals.forEach((r) => {
      log(`  ❌ ${fmt(r.start)} → ${fmt(r.end)}  (${r.reason})`);
    });

    // Step 5: Execute cuts
    let outputFile = null;
    if (!skipCut && cutPlan.keepSegments.length > 0) {
      step(5, "Execute Cuts");
      outputFile = executeCuts(cutPlan.keepSegments);
      const sizeMB = (fs.statSync(outputFile).size / 1024 / 1024).toFixed(1);
      log(`  ✅ Edited video: ${path.basename(outputFile)} (${sizeMB} MB)`);
    } else {
      log("\n  (--skip-cut: video cutting skipped)");
    }

    // Step 6: Generate content script
    step(6, "Generate Content Script");
    const scriptPath = generateContentScript(analysis, cutPlan.keepSegments);

    // Step 7: B-roll search
    if (!skipBroll && analysis.broll_keywords?.length) {
      step(7, "Fetch B-Roll Suggestions (Pexels)");
      await fetchBrolls(analysis.broll_keywords);
    }

    // Step 8: Save sound effects
    const sfxPath = path.join(outDir, "sound_effects.json");
    fs.writeFileSync(sfxPath, JSON.stringify(analysis.sound_effects || {}, null, 2));

    // Final report
    printReport(analysis, cutPlan, [], outputFile, duration);

  } catch (err) {
    console.error("\n❌ Pipeline error:", err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
  }
})();

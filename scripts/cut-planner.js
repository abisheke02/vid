"use strict";
/**
 * ReelNex — AI Cut Planner (Claude primary, GPT-4o fallback)
 * Analyses a transcript and returns a cut plan:
 *   - Removes filler words (um, uh, "ஆ", "இல்ல" etc.)
 *   - Removes silence gaps > threshold
 *   - Identifies the best 60s reel clip from a long video
 *   - Returns ffmpeg-ready cut list
 *
 * Usage: node scripts/cut-planner.js <transcript.json> [--max-duration 60] [--silence 0.4]
 */
const fs   = require("fs");
const path = require("path");
const { completeJSON } = require("./llm");

const ROOT = path.join(__dirname, "..");

// Tamil + Hindi filler words the model knows about, but we also detect from transcript
const KNOWN_FILLERS = [
  // English
  "um","uh","hmm","ah","er","like","basically","literally","actually","you know","i mean","right","okay so",
  // Tamil
  "ஆ","ஆமா","ஆகா","இல்ல","இல்லன்னா","சரி","அது","இது","ஏதோ","என்னன்னா",
  // Hindi
  "हाँ","हम","आं","तो","बस","मतलब","अच्छा",
];

async function buildCutPlan(transcriptPath, opts = {}) {
  const { maxDuration = 60, silenceThreshold = 0.4, lang = "ta" } = opts;
  const transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8"));

  // Build a compact word list for the LLM (start, end, word)
  const wordList = transcript.words
    .filter(w => w.type !== "spacing")
    .map(w => `${w.start.toFixed(2)}-${w.end.toFixed(2)}: ${w.word}`)
    .join("\n");

  const systemPrompt = `You are a professional video editor specialising in Indian language short-form reels.
Your job is to analyse a transcript with word-level timestamps and return a precise cut plan.

Rules:
1. Remove all filler words, false starts, and repetitions.
2. Remove silence gaps longer than ${silenceThreshold}s between words.
3. If the video is longer than ${maxDuration}s, find the BEST ${maxDuration}s highlight segment (most energetic, content-dense portion).
4. Return a JSON cut plan — nothing else.

Output format:
{
  "keep": [
    { "start": 0.00, "end": 4.32, "reason": "intro" },
    ...
  ],
  "remove": [
    { "start": 4.32, "end": 5.10, "reason": "filler: um" },
    ...
  ],
  "highlight": { "start": 12.0, "end": 72.0 },
  "totalOutputDuration": 58.4,
  "fillerCount": 12,
  "silenceRemoved": 6.2
}`;

  const userContent = `Language: ${lang}\nTotal duration: ${transcript.duration?.toFixed(1) || "unknown"}s\n\nWord timestamps:\n${wordList}`;

  console.log(`[1/2] Sending ${transcript.words.length} words to the LLM for cut analysis...`);
  const { text: raw, provider } = await completeJSON({ system: systemPrompt, user: userContent, maxTokens: 4096 });
  console.log(`      (${provider})`);

  // Extract JSON even if model wraps it in markdown
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("AI did not return valid JSON cut plan");

  const cutPlan = JSON.parse(jsonMatch[0]);

  // Never trust the AI's self-reported totalOutputDuration or assume it honored
  // maxDuration — LLMs sometimes miscompute the sum of their own segments, and
  // don't always respect the stated cap. Verify and enforce both server-side.
  const actualDuration = (cutPlan.keep || []).reduce((sum, s) => sum + (s.end - s.start), 0);
  if (Math.abs(actualDuration - (cutPlan.totalOutputDuration || 0)) > 1) {
    console.log(`      Warning: AI reported totalOutputDuration=${cutPlan.totalOutputDuration}s but keep segments actually sum to ${actualDuration.toFixed(1)}s`);
  }
  if (actualDuration > maxDuration) {
    console.log(`      Warning: cut plan (${actualDuration.toFixed(1)}s) exceeds maxDuration (${maxDuration}s) — trimming to fit`);
    let running = 0;
    const trimmedKeep = [];
    for (const seg of cutPlan.keep) {
      const segDur = seg.end - seg.start;
      if (running + segDur <= maxDuration) {
        trimmedKeep.push(seg);
        running += segDur;
      } else {
        const remaining = maxDuration - running;
        if (remaining > 0.5) trimmedKeep.push({ ...seg, end: seg.start + remaining, reason: (seg.reason || "") + " (trimmed to fit maxDuration)" });
        break;
      }
    }
    cutPlan.keep = trimmedKeep;
    cutPlan.totalOutputDuration = trimmedKeep.reduce((sum, s) => sum + (s.end - s.start), 0);
  } else {
    cutPlan.totalOutputDuration = actualDuration;
  }

  // Save cut plan
  const name     = path.basename(transcriptPath, ".transcript.json");
  const outPath  = path.join(ROOT, "assets", `${name}.cutplan.json`);
  fs.writeFileSync(outPath, JSON.stringify({ ...cutPlan, source: transcriptPath, createdAt: new Date().toISOString() }, null, 2));

  console.log(`[2/2] Cut plan saved → ${path.basename(outPath)}`);
  console.log(`      Keep: ${cutPlan.keep?.length || 0} segments | Remove: ${cutPlan.remove?.length || 0} | Fillers cut: ${cutPlan.fillerCount || 0}`);
  if (cutPlan.highlight) {
    console.log(`      Best highlight: ${cutPlan.highlight.start}s – ${cutPlan.highlight.end}s`);
  }

  return cutPlan;
}

// ── ffmpeg cut executor ───────────────────────────────────────────────────────

function applyCuts(videoPath, cutPlan, outputPath) {
  const { execSync } = require("child_process");
  const os = require("os");
  let ffmpeg;
  try { ffmpeg = require("ffmpeg-static"); } catch { ffmpeg = "ffmpeg"; }

  const keep = cutPlan.keep || [];
  if (!keep.length) throw new Error("No keep segments in cut plan");

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const tmpDir  = path.join(os.tmpdir(), `reelnex_cut_${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  // Cut each segment to a temp file, then concat via list file
  // This avoids Windows CLI length limits and handles many segments reliably
  const segFiles = [];
  for (let i = 0; i < keep.length; i++) {
    const seg  = keep[i];
    const segPath = path.join(tmpDir, `seg_${String(i).padStart(4,"0")}.mp4`);
    execSync(
      `"${ffmpeg}" -y -ss ${seg.start} -to ${seg.end} -i "${videoPath}" -c:v libx264 -crf 18 -preset fast -c:a aac -avoid_negative_ts make_zero "${segPath}"`,
      { stdio: "pipe" }
    );
    segFiles.push(segPath);
  }

  // Write concat list
  const listPath = path.join(tmpDir, "concat.txt");
  fs.writeFileSync(listPath, segFiles.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));

  // Concat
  console.log(`Applying ${keep.length} cuts → ${path.basename(outputPath)}`);
  execSync(
    `"${ffmpeg}" -y -f concat -safe 0 -i "${listPath}" -c copy "${outputPath}"`,
    { stdio: "pipe" }
  );

  // Cleanup
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}

  console.log(`Done: ${outputPath}`);
  return outputPath;
}

// CLI
if (require.main === module) {
  const args = process.argv.slice(2);
  if (!args[0]) {
    console.log("Usage: node scripts/cut-planner.js <transcript.json> [--max-duration 60] [--silence 0.4] [--lang ta]");
    process.exit(1);
  }
  const get = (flag, def) => { const i = args.indexOf(flag); return i !== -1 ? args[i+1] : def; };
  buildCutPlan(path.resolve(args[0]), {
    maxDuration:      parseFloat(get("--max-duration", 60)),
    silenceThreshold: parseFloat(get("--silence", 0.4)),
    lang:             get("--lang", "ta"),
  }).then(() => process.exit(0))
    .catch(e => { console.error("Error:", e.message); process.exit(1); });
}

module.exports = { buildCutPlan, applyCuts };

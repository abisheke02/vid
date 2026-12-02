"use strict";
/**
 * ReelNex — AI B-roll Planner (Claude primary, GPT-4o fallback)
 * Analyses a (post-cut) transcript and returns a list of cutaway moments:
 *   [{ keyword, timestamp, duration }, ...]
 * `timestamp` is on the CUT video's timeline (seconds from 0), so the plan
 * must be built from the remapped/post-cut transcript, not the raw one.
 *
 * Usage: node scripts/broll-planner.js <cut.transcript.json> [--duration 60] [--clip-length 3]
 */
const fs   = require("fs");
const path = require("path");
const { completeJSON } = require("./llm");

const ROOT = path.join(__dirname, "..");

async function buildBrollPlan(transcriptPath, opts = {}) {
  const { clipLength = 3, lang = "ta" } = opts;
  const transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8"));
  const totalDuration = transcript.duration || Math.max(...(transcript.words || []).map(w => w.end || 0), 0);

  const wordList = (transcript.words || [])
    .filter(w => w.type !== "spacing" && w.word?.trim())
    .map(w => `${w.start.toFixed(2)}-${w.end.toFixed(2)}: ${w.word}`)
    .join("\n");

  // Roughly one cutaway per ~15-20s of content, capped so clips never overlap
  const maxSuggestions = Math.max(1, Math.min(4, Math.floor(totalDuration / 15)));

  const systemPrompt = `You are a video editor choosing B-roll cutaway moments for a short-form reel.
The transcript below is already cut down to the final ${totalDuration.toFixed(1)}s timeline — timestamps are
relative to this final video, not the original raw footage.

Rules:
1. Suggest at most ${maxSuggestions} cutaway moments where a short stock-footage clip would visually
   support what's being said (e.g. talk of "training" -> a training/sports clip, "coach" -> a coach/mentor clip).
2. Each keyword must be a short, generic, ENGLISH visual search term for a stock-footage site (Pexels) --
   translate/describe the concept in English even if the transcript is in another language.
3. Never place a cutaway in the first 2s or the last ${clipLength + 1}s of the video.
4. Space cutaways at least ${clipLength + 5}s apart so they never overlap (each cutaway lasts ${clipLength}s).
5. If nothing in the transcript has a clear visual concept worth cutting away to, return fewer suggestions
   (or an empty list) rather than forcing irrelevant ones.
6. Return JSON only -- nothing else.

Output format:
{
  "broll": [
    { "keyword": "sports coach training athletes", "timestamp": 8.5, "reason": "coach appreciation moment" },
    ...
  ]
}`;

  const userContent = `Language: ${lang}\nFinal video duration: ${totalDuration.toFixed(1)}s\n\nWord timestamps:\n${wordList}`;

  console.log(`[1/2] Sending transcript to the LLM for B-roll suggestions...`);
  const { text: raw, provider } = await completeJSON({ system: systemPrompt, user: userContent, maxTokens: 1024 });
  console.log(`      (${provider})`);

  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("AI did not return valid JSON b-roll plan");

  const parsed = JSON.parse(jsonMatch[0]);
  let broll = Array.isArray(parsed.broll) ? parsed.broll : [];

  // Enforce the spacing/edge rules server-side too -- never trust the model alone
  const minGap = clipLength + 5;
  const safeStart = 2;
  const safeEnd = Math.max(safeStart, totalDuration - clipLength - 1);

  broll = broll
    .filter(b => typeof b.timestamp === "number" && b.keyword)
    .filter(b => b.timestamp >= safeStart && b.timestamp <= safeEnd)
    .sort((a, b) => a.timestamp - b.timestamp);

  const spaced = [];
  for (const b of broll) {
    if (spaced.length && b.timestamp - spaced[spaced.length - 1].timestamp < minGap) continue;
    spaced.push({ keyword: b.keyword, timestamp: parseFloat(b.timestamp.toFixed(2)), duration: clipLength, reason: b.reason || "" });
    if (spaced.length >= maxSuggestions) break;
  }

  const name = path.basename(transcriptPath, ".transcript.json");
  const outPath = path.join(ROOT, "assets", `${name}.brollplan.json`);
  fs.writeFileSync(outPath, JSON.stringify({ broll: spaced, source: transcriptPath, createdAt: new Date().toISOString() }, null, 2));

  console.log(`[2/2] B-roll plan saved -> ${path.basename(outPath)}`);
  console.log(`      ${spaced.length} cutaway(s): ${spaced.map(b => `"${b.keyword}"@${b.timestamp}s`).join(", ") || "none"}`);

  return spaced;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (!args[0]) {
    console.log("Usage: node scripts/broll-planner.js <cut.transcript.json> [--clip-length 3] [--lang ta]");
    process.exit(1);
  }
  const get = (flag, def) => { const i = args.indexOf(flag); return i !== -1 ? args[i + 1] : def; };
  buildBrollPlan(path.resolve(args[0]), {
    clipLength: parseFloat(get("--clip-length", 3)),
    lang: get("--lang", "ta"),
  }).then(() => process.exit(0))
    .catch(e => { console.error("Error:", e.message); process.exit(1); });
}

module.exports = { buildBrollPlan };

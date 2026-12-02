"use strict";
/**
 * ReelNex — topic -> spoken script for talking-head avatar videos.
 * Used by avatar-pipeline.js when the Manager sends "[GENERATE_FROM_TOPIC:...]".
 * Uses the shared LLM helper (Gemini, then OpenAI, then Anthropic).
 *
 * With no NVIDIA GPU, lip-sync is ~10 s per frame, so the script is capped to a few seconds
 * of speech (MAX_CPU_AUDIO_SECS, default 15, minus headroom) -- otherwise the run is refused later.
 */
const { spawnSync } = require("child_process");
const { completeJSON } = require("./llm");

const LANG_NAMES = { ta: "Tamil", hi: "Hindi", en: "English", te: "Telugu", kn: "Kannada", ml: "Malayalam" };
// Rough spoken words per second (Tamil words are longer, so fewer per second).
const WORDS_PER_SEC = { ta: 1.6, te: 1.6, kn: 1.6, ml: 1.5, hi: 2.4, en: 2.5 };

function hasGpu() {
  try { return spawnSync("nvidia-smi", ["-L"], { stdio: "ignore" }).status === 0; } catch { return false; }
}

function cleanScript(text) {
  return String(text)
    .replace(/\[[^\]]*\]|\([^)]*stage[^)]*\)/gi, " ")            // [brackets] / (stage directions)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}⃣]/gu, "") // emoji
    .replace(/[#*_`>]+/g, " ")                                      // markdown / hashtags
    .replace(/\s+/g, " ")
    .trim();
}

async function generateScript({ topic, lang = "ta", type = "explainer", durationSec = 30 }) {
  const cpuCap = Math.max(3, Number(process.env.MAX_CPU_AUDIO_SECS || 15) - 2);
  const capped = !hasGpu() && durationSec > cpuCap;
  const target = capped ? cpuCap : durationSec;
  const words = Math.max(6, Math.round(target * (WORDS_PER_SEC[lang] || 2.2)));
  const language = LANG_NAMES[lang] || lang;

  const system = `You write short spoken scripts for talking-head avatar videos.
Return JSON only: {"script": "<the spoken text>"}.
Rules:
- Write in ${language}. Keep brand and product names in their original Latin spelling.
- About ${words} words (never more than ${Math.round(words * 1.2)}) -- it will be read aloud in roughly ${target} seconds.
- Plain spoken sentences only: no emojis, hashtags, headings, numbering, brackets or stage directions.
- Conversational, direct, hook first. If the topic contains a list or long copy, distil the single most important message.
- Video style: ${type}.`;

  const { text, provider } = await completeJSON({ system, user: `Topic:\n${String(topic).slice(0, 3000)}`, maxTokens: 800 });
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("The AI did not return a JSON script");
  let script = cleanScript(JSON.parse(match[0]).script || "");
  if (!script) throw new Error("The AI returned an empty script");

  // Hard limit in case the model overshoots: cut at the last sentence end within budget.
  const budget = Math.round(words * 1.3);
  const parts = script.split(/\s+/);
  if (parts.length > budget) {
    const cut = parts.slice(0, budget).join(" ");
    const end = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("!"), cut.lastIndexOf("?"), cut.lastIndexOf("।"));
    script = end > cut.length * 0.5 ? cut.slice(0, end + 1) : cut;
  }
  return { script, provider, targetSeconds: target, capped, words: script.split(/\s+/).length };
}

module.exports = { generateScript, hasGpu };

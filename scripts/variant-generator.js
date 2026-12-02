/**
 * variant-generator.js — ReelNex A/B Test Variant Creator
 * ========================================================
 * Rewrite a video script in different tones via Claude/OpenAI to generate
 * A/B testing variants. Each variant has a unique tone, hook style, and
 * emotional angle while preserving the core message.
 *
 * Usage:
 *   node scripts/variant-generator.js --script "Your video script text" --variants 3
 *   node scripts/variant-generator.js --script "text" --variants 5 --tones professional,casual,urgent
 *   node scripts/variant-generator.js --file scripts/my_script.txt --variants 4 --provider openai
 *   node scripts/variant-generator.js --script "text" --variants 3 --render --lang ta
 *
 * Options:
 *   --script <text>      Input script text (required unless --file)
 *   --file <path>        Read script from file (alternative to --script)
 *   --variants <n>       Number of variants to generate (default: 3, max: 10)
 *   --tones <list>       Comma-separated tone list (overrides auto-selection)
 *   --provider <name>    LLM: claude | openai (default: claude)
 *   --model <name>       Override model name
 *   --lang <code>        Language for output (default: en)
 *   --render             Also render video variants (requires create-video.js)
 *   --output-dir <dir>   Custom output directory
 *   --help               Show this help
 *
 * Available Tones:
 *   professional, casual, urgent, humorous, inspirational, educational,
 *   dramatic, conversational, authoritative, empathetic, provocative,
 *   storytelling, minimalist, luxury, youthful
 */

"use strict";
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

// ─── Constants ─────────────────────────────────────────────────────────────────
const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out");
const CREATE_VIDEO_SCRIPT = path.join(__dirname, "create-video.js");

const AVAILABLE_TONES = [
  { id: "professional", name: "Professional", desc: "Corporate, polished, data-driven" },
  { id: "casual", name: "Casual", desc: "Friendly, relatable, conversational" },
  { id: "urgent", name: "Urgent", desc: "Time-pressure, FOMO, action-oriented" },
  { id: "humorous", name: "Humorous", desc: "Witty, self-aware, entertaining" },
  { id: "inspirational", name: "Inspirational", desc: "Motivating, uplifting, empowering" },
  { id: "educational", name: "Educational", desc: "Informative, structured, teacher-like" },
  { id: "dramatic", name: "Dramatic", desc: "High-stakes, cinematic, emotional tension" },
  { id: "conversational", name: "Conversational", desc: "Like talking to a friend, natural flow" },
  { id: "authoritative", name: "Authoritative", desc: "Expert voice, commanding, trustworthy" },
  { id: "empathetic", name: "Empathetic", desc: "Understanding, warm, pain-point focused" },
  { id: "provocative", name: "Provocative", desc: "Challenging beliefs, contrarian, bold" },
  { id: "storytelling", name: "Storytelling", desc: "Narrative arc, characters, journey" },
  { id: "minimalist", name: "Minimalist", desc: "Short, punchy, every word counts" },
  { id: "luxury", name: "Luxury", desc: "Premium, exclusive, aspirational" },
  { id: "youthful", name: "Youthful", desc: "Gen-Z energy, slang-aware, fast-paced" },
];

const LANG_NAMES = {
  ta: "Tamil", en: "English", hi: "Hindi", te: "Telugu",
  ml: "Malayalam", kn: "Kannada", fr: "French", es: "Spanish",
  de: "German", ja: "Japanese", ko: "Korean", zh: "Chinese",
};

// ─── CLI Parsing ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h") || args.length === 0) {
  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║       ReelNex — A/B Test Script Variant Generator                    ║
╚═══════════════════════════════════════════════════════════════════════╝

  Rewrite a video script in multiple tones for A/B testing.
  Uses Claude/OpenAI to generate semantically equivalent scripts
  with completely different emotional angles and delivery styles.

USAGE:
  node scripts/variant-generator.js --script "Your script text here" --variants 3

REQUIRED (one of):
  --script <text>       Input script text
  --file <path>         Read script from a text file

OPTIONS:
  --variants <n>        Number of variants (default: 3, max: 10)
  --tones <list>        Comma-separated tones to use (auto if omitted)
  --provider <name>     LLM: claude | openai (default: claude)
  --model <name>        Override model
  --lang <code>         Output language (default: en)
  --render              Render each variant as a video
  --output-dir <dir>    Custom output directory
  --help                Show this help

AVAILABLE TONES:
${AVAILABLE_TONES.map((t) => `  ${t.id.padEnd(16)} ${t.desc}`).join("\n")}

EXAMPLES:
  node scripts/variant-generator.js --script "GTRC Academy teaches shooting sports" --variants 3
  node scripts/variant-generator.js --script "Our product saves 50% time" --variants 5 --tones urgent,casual,humorous,luxury,professional
  node scripts/variant-generator.js --file scripts/launch_script.txt --variants 4 --provider openai
  node scripts/variant-generator.js --script "Join today" --variants 3 --lang ta --render
`);
  process.exit(0);
}

function getArg(flag, def) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
}

function hasFlag(flag) {
  return args.includes(flag);
}

// ─── Config ────────────────────────────────────────────────────────────────────
const scriptText = getArg("--script", null);
const scriptFile = getArg("--file", null);
const variantCount = Math.min(Math.max(parseInt(getArg("--variants", "3"), 10), 1), 10);
const tonesArg = getArg("--tones", null);
const provider = getArg("--provider", "claude");
const modelOverride = getArg("--model", null);
const lang = getArg("--lang", "en");
const shouldRender = hasFlag("--render");
const customOutputDir = getArg("--output-dir", null);

// Resolve input script
let inputScript;
if (scriptText) {
  inputScript = scriptText;
} else if (scriptFile) {
  const filePath = path.resolve(scriptFile);
  if (!fs.existsSync(filePath)) {
    console.error(`ERROR: Script file not found: ${filePath}`);
    process.exit(1);
  }
  inputScript = fs.readFileSync(filePath, "utf8").trim();
} else {
  console.error("ERROR: --script <text> or --file <path> is required");
  process.exit(1);
}

if (!inputScript || inputScript.length < 5) {
  console.error("ERROR: Script text is too short (minimum 5 characters)");
  process.exit(1);
}

// Resolve tones
let selectedTones;
if (tonesArg) {
  selectedTones = tonesArg.split(",").map((t) => t.trim().toLowerCase());
  const invalidTones = selectedTones.filter((t) => !AVAILABLE_TONES.find((at) => at.id === t));
  if (invalidTones.length > 0) {
    console.error(`ERROR: Unknown tones: ${invalidTones.join(", ")}`);
    console.error(`Available: ${AVAILABLE_TONES.map((t) => t.id).join(", ")}`);
    process.exit(1);
  }
} else {
  // Auto-select diverse tones
  const shuffled = [...AVAILABLE_TONES].sort(() => Math.random() - 0.5);
  selectedTones = shuffled.slice(0, variantCount).map((t) => t.id);
}

// Ensure we have enough tones
while (selectedTones.length < variantCount) {
  const remaining = AVAILABLE_TONES.filter((t) => !selectedTones.includes(t.id));
  if (remaining.length === 0) break;
  selectedTones.push(remaining[Math.floor(Math.random() * remaining.length)].id);
}

// ─── Utilities ─────────────────────────────────────────────────────────────────
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── LLM Variant Generation ───────────────────────────────────────────────────
async function generateVariantsWithLLM() {
  const langName = LANG_NAMES[lang] || lang;
  const tonesDetail = selectedTones.map((tId) => {
    const tone = AVAILABLE_TONES.find((t) => t.id === tId);
    return tone ? `- ${tone.name}: ${tone.desc}` : `- ${tId}`;
  }).join("\n");

  const prompt = `You are an expert video scriptwriter and copywriter specializing in A/B testing.

TASK: Rewrite the following script in ${variantCount} completely different TONES for A/B testing.
Each variant must deliver the SAME core message but with a radically different emotional angle,
vocabulary, pacing, and hook strategy.

ORIGINAL SCRIPT:
"""
${inputScript}
"""

OUTPUT LANGUAGE: ${langName}

TONES TO USE (one per variant):
${tonesDetail}

For EACH variant, provide:
1. The tone name and strategy
2. A rewritten hook (first 1-2 sentences — most critical for retention)
3. The full rewritten script
4. Why this tone would work for certain audiences
5. Predicted best platform (Instagram, YouTube, LinkedIn, TikTok, etc.)

Output as valid JSON:
{
  "originalScript": "${inputScript.substring(0, 50)}...",
  "language": "${langName}",
  "variants": [
    {
      "id": 1,
      "tone": "tone_id",
      "toneName": "Tone Display Name",
      "strategy": "Brief description of the approach taken",
      "hook": "The attention-grabbing opening line(s)",
      "script": "Full rewritten script in ${langName}",
      "whyItWorks": "Why this tone works for A/B testing",
      "targetAudience": "Who responds best to this tone",
      "bestPlatform": "Instagram Reels | YouTube Shorts | LinkedIn | TikTok",
      "estimatedRetention": "high | medium | low",
      "wordCount": 42
    }
  ],
  "testingRecommendation": "How to run the A/B test effectively"
}

Requirements:
- Each variant MUST feel genuinely different — not just synonym swaps
- The hook/opening MUST be completely unique per variant
- Maintain the core message and key information
- Write naturally in ${langName} (use native script for non-Latin languages)
- Match approximate length of original (±20%)`;

  if (provider === "openai") {
    return await callOpenAI(prompt);
  }
  return await callClaude(prompt);
}

async function callClaude(prompt) {
  const Anthropic = require("@anthropic-ai/sdk");
  const anthropic = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
  const model = modelOverride || "claude-sonnet-4-20250514";

  console.log(`  → Calling Claude (${model})...`);

  const response = await anthropic.messages.create({
    model,
    max_tokens: 8192,
    messages: [{ role: "user", content: prompt }],
  });

  return parseResponse(response.content[0].text);
}

async function callOpenAI(prompt) {
  const OpenAI = require("openai");
  const openai = new OpenAI.default({ apiKey: process.env.OPENAI_API_KEY });
  const model = modelOverride || "gpt-4o";

  console.log(`  → Calling OpenAI (${model})...`);

  const response = await openai.chat.completions.create({
    model,
    max_tokens: 8192,
    messages: [{ role: "user", content: prompt }],
    response_format: { type: "json_object" },
  });

  return parseResponse(response.choices[0].message.content);
}

function parseResponse(content) {
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
  } catch (err) {
    // Save raw response for debugging
    const debugPath = path.join(variantDir, "raw_response.txt");
    fs.writeFileSync(debugPath, content);
    throw new Error(`Failed to parse LLM response as JSON: ${err.message}. Raw saved to ${debugPath}`);
  }
  throw new Error("No JSON found in LLM response");
}

// ─── Video Rendering (optional) ───────────────────────────────────────────────
function renderVariantVideo(variant, outputPath) {
  return new Promise((resolve, reject) => {
    const createArgs = [
      CREATE_VIDEO_SCRIPT,
      "--topic", `${variant.toneName}: ${inputScript.substring(0, 40)}`,
      "--lang", lang,
      "--output", outputPath,
    ];

    const startTime = Date.now();
    const proc = spawn("node", createArgs, {
      cwd: ROOT,
      env: { ...process.env, REELNEX_SCRIPT_OVERRIDE: variant.script },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (d) => {
      stdout += d.toString();
      const lines = d.toString().split("\n");
      for (const line of lines) {
        if (line.includes("Step") || line.includes("✓")) {
          console.log(`      [V${variant.id}] ${line.trim()}`);
        }
      }
    });
    proc.stderr.on("data", (d) => { stderr += d.toString(); });

    proc.on("close", (code) => {
      const elapsed = (Date.now() - startTime) / 1000;
      if (code === 0) resolve({ variantId: variant.id, status: "success", output: outputPath, elapsed });
      else reject({ variantId: variant.id, status: "failed", error: stderr || stdout, elapsed });
    });

    proc.on("error", (err) => {
      reject({ variantId: variant.id, status: "failed", error: err.message, elapsed: 0 });
    });
  });
}

// ─── Progress Display ──────────────────────────────────────────────────────────
function printVariantSummary(variant, index) {
  const maxLen = 80;
  const hookPreview = (variant.hook || variant.script.substring(0, 60))
    .replace(/\n/g, " ")
    .substring(0, maxLen);

  console.log(`
  ┌─ Variant ${index + 1}: ${variant.toneName} [${ variant.tone}] ─────────────────────`);
  console.log(`  │ Hook:     "${hookPreview}${hookPreview.length >= maxLen ? "..." : ""}"`);
  console.log(`  │ Platform: ${variant.bestPlatform || "Any"}`);
  console.log(`  │ Audience: ${variant.targetAudience || "General"}`);
  console.log(`  │ Retention: ${variant.estimatedRetention || "N/A"}`);
  console.log(`  │ Words:    ${variant.wordCount || variant.script.split(/\s+/).length}`);
  console.log(`  └${"─".repeat(60)}`);
}

// ─── Main ──────────────────────────────────────────────────────────────────────
let variantDir;

async function main() {
  const startTime = Date.now();

  console.log(`
╔═══════════════════════════════════════════════════════════════════════╗
║       ReelNex — A/B Test Script Variant Generator                    ║
╚═══════════════════════════════════════════════════════════════════════╝
`);
  console.log(`  Script:     "${inputScript.substring(0, 60)}${inputScript.length > 60 ? "..." : ""}"`);
  console.log(`  Variants:   ${variantCount}`);
  console.log(`  Tones:      ${selectedTones.join(", ")}`);
  console.log(`  Provider:   ${provider}${modelOverride ? ` (${modelOverride})` : ""}`);
  console.log(`  Language:   ${LANG_NAMES[lang] || lang}`);
  console.log(`  Render:     ${shouldRender ? "Yes (video output)" : "No (scripts only)"}`);
  console.log("");

  // Create output directory
  variantDir = customOutputDir
    ? path.resolve(customOutputDir)
    : path.join(OUT_DIR, `variants_${Date.now()}`);
  ensureDir(variantDir);

  try {
    // ─── Step 1: Generate Variants ─────────────────────────────────────────
    console.log("  ━━━ Step 1: Generating Script Variants ━━━━━━━━━━━━━━━━━━━━━━\n");

    const variantsData = await generateVariantsWithLLM();

    if (!variantsData.variants || variantsData.variants.length === 0) {
      throw new Error("No variants generated by LLM");
    }

    console.log(`\n  ✓ Generated ${variantsData.variants.length} variants\n`);

    // Display each variant
    variantsData.variants.forEach((v, i) => printVariantSummary(v, i));

    // Save scripts
    const scriptsPath = path.join(variantDir, "variants.json");
    fs.writeFileSync(scriptsPath, JSON.stringify(variantsData, null, 2));
    console.log(`\n  ✓ Scripts saved: ${scriptsPath}`);

    // Save individual variant scripts as text files
    variantsData.variants.forEach((v) => {
      const txtPath = path.join(variantDir, `variant_${v.id}_${v.tone}.txt`);
      fs.writeFileSync(txtPath, `# Variant ${v.id}: ${v.toneName}\n# Tone: ${v.tone}\n# Strategy: ${v.strategy}\n\n${v.script}`);
    });
    console.log(`  ✓ Individual scripts saved as .txt files`);

    // ─── Step 2: Render Videos (optional) ──────────────────────────────────
    if (shouldRender) {
      console.log("\n  ━━━ Step 2: Rendering Video Variants ━━━━━━━━━━━━━━━━━━━━━━━\n");

      const renderResults = [];

      for (let i = 0; i < variantsData.variants.length; i++) {
        const variant = variantsData.variants[i];
        const videoPath = path.join(variantDir, `variant_${variant.id}_${variant.tone}.mp4`);

        console.log(`\n  → Rendering variant ${i + 1}/${variantsData.variants.length}: ${variant.toneName}...`);

        try {
          const result = await renderVariantVideo(variant, videoPath);
          renderResults.push(result);
          console.log(`  ✅ Variant ${variant.id} rendered (${formatTime(result.elapsed)})`);
        } catch (err) {
          renderResults.push(err);
          console.error(`  ❌ Variant ${variant.id} failed: ${err.error || err.message}`);
        }
      }

      const successes = renderResults.filter((r) => r.status === "success");
      const failures = renderResults.filter((r) => r.status === "failed");
      console.log(`\n  Render results: ${successes.length} ✅ / ${failures.length} ❌`);
    }

    // ─── Generate Report ───────────────────────────────────────────────────
    const elapsed = (Date.now() - startTime) / 1000;

    const report = {
      originalScript: inputScript,
      language: lang,
      provider,
      model: modelOverride || (provider === "openai" ? "gpt-4o" : "claude-sonnet-4-20250514"),
      variantCount: variantsData.variants.length,
      tones: selectedTones,
      rendered: shouldRender,
      totalTimeSeconds: elapsed,
      timestamp: new Date().toISOString(),
      variants: variantsData.variants.map((v) => ({
        id: v.id,
        tone: v.tone,
        toneName: v.toneName,
        hook: v.hook,
        scriptPreview: v.script.substring(0, 100),
        wordCount: v.wordCount || v.script.split(/\s+/).length,
        bestPlatform: v.bestPlatform,
        targetAudience: v.targetAudience,
        estimatedRetention: v.estimatedRetention,
      })),
      testingRecommendation: variantsData.testingRecommendation || "Upload all variants and track 3-second retention, completion rate, and engagement for 48-72 hours.",
    };

    const reportPath = path.join(variantDir, "variant_report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

    console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ✅ VARIANT GENERATION COMPLETE!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Variants:    ${variantsData.variants.length} scripts generated
  Tones:       ${selectedTones.join(", ")}
  Output Dir:  ${variantDir}
  Report:      ${reportPath}
  Total Time:  ${formatTime(elapsed)}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  A/B TESTING PLAYBOOK:
  • Upload each variant to the same platform at similar times
  • Primary metric: 3-second retention rate (hook effectiveness)
  • Secondary: completion rate, shares, comments
  • Let each run 48-72 hours with equal distribution
  • The winning tone → use for all future content on that topic

  Variant Summary:
${variantsData.variants.map((v, i) => `    ${i + 1}. [${v.toneName}] → ${v.bestPlatform || "Any"} (${v.estimatedRetention || "?"} retention)`).join("\n")}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

  } catch (err) {
    const elapsed = (Date.now() - startTime) / 1000;
    console.error(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ❌ VARIANT GENERATION FAILED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Error:  ${err.message || err}
  Time:   ${formatTime(elapsed)}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

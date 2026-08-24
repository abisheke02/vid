/**
 * ai-grade.js
 * Match a natural language style description to a color grade preset
 * and apply it to out/video.mp4 using ffmpeg.
 *
 * Usage:
 *   node scripts/ai-grade.js "gym video reel"
 *   node scripts/ai-grade.js "dance studio 4K"
 *   node scripts/ai-grade.js --list
 *   node scripts/ai-grade.js --save-to-template template1 "gym"
 */

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ffmpegBin = require("ffmpeg-static");
const presetsPath = path.join(__dirname, "style-presets.json");
const presets = JSON.parse(fs.readFileSync(presetsPath, "utf8"));

// Remove comment keys
const presetKeys = Object.keys(presets).filter((k) => !k.startsWith("_"));

// ─── CLI arg parsing ────────────────────────────────────────────────────────
const args = process.argv.slice(2);

if (args.includes("--list") || args.length === 0) {
  console.log("\n📋 Available style presets:\n");
  presetKeys.forEach((key) => {
    const p = presets[key];
    console.log(`  ${key.padEnd(14)} → ${p.description}`);
    console.log(`               aliases: ${p.aliases.join(", ")}`);
  });
  console.log(
    '\nUsage: node scripts/ai-grade.js "gym video reel" [--input path] [--save-to-template id]'
  );
  process.exit(0);
}

// Parse flags
let prompt = "";
let inputFile = null;
let saveToTemplate = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--input" && args[i + 1]) {
    inputFile = args[++i];
  } else if (args[i] === "--save-to-template" && args[i + 1]) {
    saveToTemplate = args[++i];
  } else if (!args[i].startsWith("--")) {
    prompt = args[i];
  }
}

// ─── Preset matching ─────────────────────────────────────────────────────────
function matchPreset(userPrompt) {
  const lower = userPrompt.toLowerCase();

  // Score each preset
  const scores = presetKeys.map((key) => {
    const p = presets[key];
    let score = 0;

    // Check key itself
    if (lower.includes(key)) score += 10;

    // Check aliases
    for (const alias of p.aliases) {
      if (lower.includes(alias.toLowerCase())) {
        score += alias.length > 4 ? 8 : 5; // longer alias = stronger match
      }
    }

    return { key, score, preset: p };
  });

  scores.sort((a, b) => b.score - a.score);

  if (scores[0].score === 0) return null;
  return scores[0];
}

// ─── Apply grade via ffmpeg ───────────────────────────────────────────────────
function applyGrade(preset, inFile, outFile) {
  const filterChain = preset.ffmpegFilters;
  const cmd = `"${ffmpegBin}" -y -i "${inFile}" -vf "${filterChain}" -c:v libx264 -crf 18 -preset slow -c:a copy -pix_fmt yuv420p "${outFile}"`;

  console.log(`\n🎨 Applying grade: ${preset.preset}`);
  console.log(`   ${preset.description}`);
  console.log(`\n   Filter chain: ${filterChain}`);
  console.log(`\n   Input:  ${inFile}`);
  console.log(`   Output: ${outFile}`);
  console.log("\n⏳ Processing...\n");

  try {
    execSync(cmd, { stdio: "inherit" });
    console.log(`\n✅ Done! Graded video saved to: ${outFile}`);
  } catch (err) {
    console.error("\n❌ ffmpeg error:", err.message);
    process.exit(1);
  }
}

// ─── Save grade to template ───────────────────────────────────────────────────
function saveGradeToTemplate(templateId, preset) {
  const templatePath = path.join(
    __dirname,
    "..",
    "templates",
    `${templateId}.json`
  );
  if (!fs.existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    process.exit(1);
  }

  const template = JSON.parse(fs.readFileSync(templatePath, "utf8"));
  template.colorGrade = {
    preset: preset.preset,
    description: preset.description,
    brightness: preset.brightness,
    contrast: preset.contrast,
    saturation: preset.saturation,
    shadows: preset.shadows,
    highlights: preset.highlights,
    sharpness: preset.sharpness,
    gamma: preset.gamma,
    colorTemperature: preset.colorTemperature,
    cssFilter: preset.cssFilter,
    ffmpegFilters: preset.ffmpegFilters,
  };

  if (preset.imageEnhancement) {
    template.imageEnhancement = {
      ...template.imageEnhancement,
      denoise: { ...template.imageEnhancement.denoise, enabled: preset.imageEnhancement.denoise },
      upscale4K: { ...template.imageEnhancement.upscale4K, enabled: preset.imageEnhancement.upscale4K },
      sharpen: { ...template.imageEnhancement.sharpen, enabled: preset.imageEnhancement.sharpen },
      dustCleaning: { ...template.imageEnhancement.dustCleaning, enabled: preset.imageEnhancement.dustCleaning },
    };
  }

  fs.writeFileSync(templatePath, JSON.stringify(template, null, 2), "utf8");
  console.log(`\n💾 Grade "${preset.preset}" saved to template "${templateId}"`);
  console.log(
    "   Remotion preview will now show the CSS filter automatically."
  );
  console.log(
    "   Run 'npm run grade' to apply full ffmpeg grade to rendered video."
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const match = matchPreset(prompt);

if (!match) {
  console.log(`\n❌ No matching preset found for: "${prompt}"`);
  console.log("   Available keywords:\n");
  presetKeys.forEach((key) => {
    console.log(`   ${key}: ${presets[key].aliases.slice(0, 4).join(", ")}`);
  });
  process.exit(1);
}

const { key, preset } = match;
console.log(`\n🎯 Matched preset: "${key}" — ${preset.description}`);
console.log(`   CSS Preview: ${preset.cssFilter}`);

// If saving to template only
if (saveToTemplate) {
  saveGradeToTemplate(saveToTemplate, preset);
  process.exit(0);
}

// Apply to video
const projectRoot = path.join(__dirname, "..");
const defaultInput = inputFile || path.join(projectRoot, "out", "video.mp4");
const outBase = path.basename(defaultInput, ".mp4");
const outDir = path.dirname(defaultInput);
const outputFile = path.join(outDir, `${outBase}_${key}.mp4`);

if (!fs.existsSync(defaultInput)) {
  console.error(`\n❌ Input file not found: ${defaultInput}`);
  console.error("   Render first with: npm run render");
  process.exit(1);
}

applyGrade(preset, defaultInput, outputFile);

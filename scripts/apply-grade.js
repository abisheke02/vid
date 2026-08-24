/**
 * apply-grade.js
 * Applies color grade + image enhancement from a template to out/video.mp4
 * Runs full ffmpeg post-processing pipeline.
 *
 * Usage:
 *   node scripts/apply-grade.js                          (uses template1)
 *   node scripts/apply-grade.js template1                (explicit template)
 *   node scripts/apply-grade.js template1 --input path/to/video.mp4
 *   node scripts/apply-grade.js template1 --4k           (force upscale to 4K)
 *   node scripts/apply-grade.js template1 --denoise      (force denoise)
 *   node scripts/apply-grade.js template1 --sharpen      (force sharpen)
 *   node scripts/apply-grade.js template1 --dust         (force dust cleaning)
 */

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ffmpegBin = require("ffmpeg-static");
const projectRoot = path.join(__dirname, "..");

// ─── Arg parsing ─────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
let templateId = "template1";
let inputFile = null;
const flags = {
  force4k: args.includes("--4k"),
  forceDenoise: args.includes("--denoise"),
  forceSharpen: args.includes("--sharpen"),
  forceDust: args.includes("--dust"),
};

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--input" && args[i + 1]) {
    inputFile = args[++i];
  } else if (!args[i].startsWith("--") && i === 0) {
    templateId = args[i];
  }
}

// ─── Load template ────────────────────────────────────────────────────────────
const templatePath = path.join(projectRoot, "templates", `${templateId}.json`);
if (!fs.existsSync(templatePath)) {
  console.error(`Template not found: ${templatePath}`);
  process.exit(1);
}
const template = JSON.parse(fs.readFileSync(templatePath, "utf8"));
const grade = template.colorGrade || {};
const enhance = template.imageEnhancement || {};
const renderQ = template.renderQuality || {};

// ─── Build filter chain ───────────────────────────────────────────────────────
function buildFilterChain() {
  const filters = [];

  // 1. Denoise (runs first — cleaner input for everything after)
  const doDenoise = flags.forceDenoise || enhance.denoise?.enabled;
  if (doDenoise && enhance.denoise?.ffmpegFilter) {
    filters.push(enhance.denoise.ffmpegFilter);
    console.log("  ✓ Denoise:", enhance.denoise.ffmpegFilter);
  }

  // 2. Dust cleaning (heavier denoise variant)
  const doDust = flags.forceDust || enhance.dustCleaning?.enabled;
  if (doDust && enhance.dustCleaning?.ffmpegFilter) {
    filters.push(enhance.dustCleaning.ffmpegFilter);
    console.log("  ✓ Dust clean:", enhance.dustCleaning.ffmpegFilter);
  }

  // 3. Color grade (eq filter)
  if (grade.ffmpegFilters) {
    // Split the grade chain at commas that are NOT inside parentheses
    // to preserve complex filters like curves='...'
    const gradeFilters = splitFilterChain(grade.ffmpegFilters);
    gradeFilters.forEach((f) => {
      filters.push(f);
    });
    console.log("  ✓ Color grade:", grade.preset || "custom");
  }

  // 4. Extra sharpen (if separate from grade)
  const doSharpen = flags.forceSharpen || enhance.sharpen?.enabled;
  if (doSharpen && enhance.sharpen?.ffmpegFilter) {
    // Only add if not already sharpened in grade chain
    if (!grade.ffmpegFilters?.includes("unsharp")) {
      filters.push(enhance.sharpen.ffmpegFilter);
      console.log("  ✓ Sharpen:", enhance.sharpen.ffmpegFilter);
    }
  }

  // 5. Upscale to 4K (always last — scale after all processing)
  const do4K = flags.force4k || enhance.upscale4K?.enabled;
  if (do4K && enhance.upscale4K?.ffmpegFilter) {
    filters.push(enhance.upscale4K.ffmpegFilter);
    console.log("  ✓ 4K upscale:", enhance.upscale4K.ffmpegFilter);
  }

  return filters.join(",");
}

// Split a filter chain string on top-level commas only (not inside quotes or parens)
function splitFilterChain(chain) {
  const parts = [];
  let depth = 0;
  let current = "";
  let inQuote = false;
  let quoteChar = "";

  for (let i = 0; i < chain.length; i++) {
    const ch = chain[i];
    if (inQuote) {
      current += ch;
      if (ch === quoteChar) inQuote = false;
    } else if (ch === "'" || ch === '"') {
      inQuote = true;
      quoteChar = ch;
      current += ch;
    } else if (ch === "(") {
      depth++;
      current += ch;
    } else if (ch === ")") {
      depth--;
      current += ch;
    } else if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const defaultInput = inputFile || path.join(projectRoot, "out", "video.mp4");
if (!fs.existsSync(defaultInput)) {
  console.error(`\n❌ Input video not found: ${defaultInput}`);
  console.error("   Render first: npm run render");
  process.exit(1);
}

const outBase = path.basename(defaultInput, ".mp4");
const outDir = path.dirname(defaultInput);
const suffix = [
  grade.preset ? `_${grade.preset}` : "",
  flags.force4k || enhance.upscale4K?.enabled ? "_4k" : "",
  flags.forceDenoise || enhance.denoise?.enabled ? "_denoised" : "",
].join("");
const outputFile = path.join(outDir, `${outBase}${suffix}_graded.mp4`);

console.log(`\n🎨 apply-grade — template: "${template.name}"`);
console.log(`\n📊 Grade: ${grade.description || "custom"}`);
console.log("\n🔧 Building filter chain:");
const filterChain = buildFilterChain();

if (!filterChain) {
  console.log("  (no filters — template has no colorGrade or enhancement enabled)");
  console.log(
    "\n  Tip: Set colorGrade.ffmpegFilters in the template, or use flags like --denoise --sharpen --4k"
  );
  process.exit(0);
}

console.log(`\n   Final chain: ${filterChain}`);
console.log(`\n   Input:  ${defaultInput}`);
console.log(`   Output: ${outputFile}`);

const crf = renderQ.crf || 18;
const preset = renderQ.preset || "slow";

const cmd = `"${ffmpegBin}" -y -i "${defaultInput}" -vf "${filterChain}" -c:v libx264 -crf ${crf} -preset ${preset} -c:a copy -pix_fmt yuv420p "${outputFile}"`;

console.log("\n⏳ Processing (this may take a while for long videos)...\n");

try {
  execSync(cmd, { stdio: "inherit" });
  console.log(`\n✅ Graded video saved: ${outputFile}`);
  console.log(
    `   Grade applied: ${grade.preset || "custom"} | CRF ${crf} | ${preset}`
  );
} catch (err) {
  console.error("\n❌ ffmpeg failed:", err.message);
  process.exit(1);
}

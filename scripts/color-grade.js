"use strict";
/**
 * ReelNex — Colour Grade Module
 * Applies warm / neutral / vibrant / cinematic presets via ffmpeg
 *
 * Usage: node scripts/color-grade.js <input.mp4> [--preset warm] [--out output.mp4]
 * Or require and call gradeVideo() from pipeline.
 */
const fs   = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

const PRESETS = {
  // Golden warm — great for gym, sports, motivational
  warm: {
    label:       "Warm Golden",
    description: "Golden tones, lifted shadows, high energy",
    vf: [
      "eq=brightness=0.04:contrast=1.10:saturation=1.18:gamma_r=1.06:gamma_b=0.94",
      "curves=r='0/0 0.4/0.45 1/1':g='0/0 0.5/0.52 1/1':b='0/0 0.5/0.47 1/1'",
    ].join(","),
  },

  // Neutral clean — interview, corporate, coaching
  neutral: {
    label:       "Neutral Clean",
    description: "Balanced, professional, no colour shift",
    vf: [
      "eq=brightness=0.02:contrast=1.06:saturation=1.05",
      "unsharp=luma_msize_x=3:luma_msize_y=3:luma_amount=0.4",
    ].join(","),
  },

  // Vibrant punch — social media, reels, high energy
  vibrant: {
    label:       "Vibrant Punch",
    description: "Saturated, high contrast, pops on mobile screens",
    vf: [
      "eq=brightness=0.03:contrast=1.14:saturation=1.35",
      "curves=r='0/0 0.5/0.53 1/1':b='0/0 0.5/0.47 1/0.96'",
      "unsharp=luma_msize_x=5:luma_msize_y=5:luma_amount=0.5",
    ].join(","),
  },

  // Cinematic sports — used in current Remotion template
  cinematic: {
    label:       "Cinematic Sports",
    description: "Punchy, slightly cool, lifted contrast — matches Remotion grade",
    vf: [
      "eq=brightness=0.03:contrast=1.08:saturation=1.12",
      "hue=h=-3",
      "curves=r='0/0 0.5/0.50 1/0.98':b='0/0 0.5/0.51 1/1.02'",
    ].join(","),
  },

  // None — pass through
  none: {
    label:       "No Grade",
    description: "No colour adjustment",
    vf: null,
  },
};

function getFfmpeg() {
  try { return require("ffmpeg-static"); } catch {}
  const p = path.join(ROOT, "node_modules/ffmpeg-static/ffmpeg.exe");
  if (fs.existsSync(p)) return p;
  return "ffmpeg";
}

function gradeVideo(inputPath, outputPath, preset = "warm") {
  if (!fs.existsSync(inputPath)) throw new Error(`File not found: ${inputPath}`);

  const p = PRESETS[preset] || PRESETS.neutral;
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  if (!p.vf) {
    // No grade — just copy
    fs.copyFileSync(inputPath, outputPath);
    return outputPath;
  }

  const ff  = getFfmpeg();
  const cmd = `"${ff}" -y -i "${inputPath}" -vf "${p.vf}" -c:v libx264 -crf 17 -preset fast -c:a copy "${outputPath}"`;
  execSync(cmd, { stdio: "pipe" });
  return outputPath;
}

// List presets (for API)
function listPresets() {
  return Object.entries(PRESETS).map(([key, p]) => ({
    key, label: p.label, description: p.description,
  }));
}

// CLI
if (require.main === module) {
  const args    = process.argv.slice(2);
  const input   = args[0];
  const get     = (f, d) => { const i = args.indexOf(f); return i !== -1 ? args[i+1] : d; };
  const preset  = get("--preset", "warm");
  const outArg  = get("--out", null);

  if (!input) {
    console.log("Usage: node scripts/color-grade.js <input.mp4> [--preset warm|neutral|vibrant|cinematic|none] [--out output.mp4]");
    console.log("\nAvailable presets:");
    listPresets().forEach(p => console.log(`  ${p.key.padEnd(12)} — ${p.description}`));
    process.exit(1);
  }

  const inputPath  = path.resolve(input);
  const name       = path.basename(inputPath, path.extname(inputPath));
  const outputPath = outArg ? path.resolve(outArg) : path.join(ROOT, "out", `${name}_${preset}.mp4`);

  console.log(`Applying "${PRESETS[preset]?.label || preset}" grade...`);
  gradeVideo(inputPath, outputPath, preset);
  const mb = (fs.statSync(outputPath).size / 1e6).toFixed(1);
  console.log(`Done → ${outputPath} (${mb} MB)`);
}

module.exports = { gradeVideo, listPresets, PRESETS };

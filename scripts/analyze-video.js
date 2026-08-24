/**
 * analyze-video.js
 * Analyzes a reference video and extracts color grade settings.
 * Saves results as a new colorGrade block that can be copied into a template.
 *
 * Usage:
 *   node scripts/analyze-video.js assets/AF6\ -M6.mp4
 *   node scripts/analyze-video.js assets/source.mp4 --save-to-template template1
 */

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ffmpegBin = require("ffmpeg-static");
const ffprobeBin = ffmpegBin.replace("ffmpeg.exe", "ffprobe.exe");

const args = process.argv.slice(2);
let videoFile = args.find((a) => !a.startsWith("--"));
let saveToTemplate = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--save-to-template" && args[i + 1]) {
    saveToTemplate = args[++i];
  }
}

if (!videoFile) {
  console.error('Usage: node scripts/analyze-video.js <video_file> [--save-to-template id]');
  process.exit(1);
}

const videoPath = path.resolve(videoFile);
if (!fs.existsSync(videoPath)) {
  console.error(`File not found: ${videoPath}`);
  process.exit(1);
}

console.log(`\n🎥 Analyzing: ${videoPath}`);
console.log("\n⏳ Sampling frames for color stats...\n");

// Sample frames at 3s, 10s, 20s, 30s (handles short and long videos)
const sampleTimes = [3, 10, 20, 30];
const allStats = [];

for (const t of sampleTimes) {
  try {
    const result = execSync(
      `"${ffmpegBin}" -ss ${t} -i "${videoPath}" -frames:v 1 -vf "scale=320:-1,signalstats=stat=brng+vrep+tout,metadata=mode=print:file=-" -an -f null - 2>&1`,
      { encoding: "utf8", timeout: 15000 }
    );

    const get = (key) => {
      const m = result.match(new RegExp(`lavfi\\.signalstats\\.${key}=([\\d.]+)`));
      return m ? parseFloat(m[1]) : null;
    };

    const frame = {
      time: t,
      YAVG: get("YAVG"),
      YMIN: get("YMIN"),
      YMAX: get("YMAX"),
      SATAVG: get("SATAVG"),
      UAVG: get("UAVG"),
      VAVG: get("VAVG"),
      HUEAVG: get("HUEAVG"),
    };

    if (frame.YAVG !== null) {
      allStats.push(frame);
      console.log(
        `  t=${t}s → YAVG=${frame.YAVG?.toFixed(1)} YMIN=${frame.YMIN} YMAX=${frame.YMAX} SAT=${frame.SATAVG?.toFixed(2)} HUE=${frame.HUEAVG?.toFixed(1)}`
      );
    }
  } catch (e) {
    // Frame beyond video duration — skip silently
  }
}

if (allStats.length === 0) {
  console.error("❌ Could not extract any frames from the video.");
  process.exit(1);
}

// Average across all sampled frames
const avg = (key) =>
  allStats.reduce((s, f) => s + (f[key] || 0), 0) / allStats.length;

const YAVG = avg("YAVG");
const YMIN = avg("YMIN");
const YMAX = avg("YMAX");
const SATAVG = avg("SATAVG");
const UAVG = avg("UAVG");
const VAVG = avg("VAVG");
const HUEAVG = avg("HUEAVG");

// ─── Convert raw stats to grade parameters ────────────────────────────────────
// YAVG: 0-255 scale. 128 = perfectly neutral.
// Brightness offset: (YAVG - 128) / 128 → normalized to [-1, 1]
const brightnessRaw = YAVG / 128; // 1.0 = perfect neutral
const brightness = Math.round(Math.min(Math.max(brightnessRaw * 0.1, -0.15), 0.15) * 100) / 100;
// Note: eq brightness is in range [-1,1] where 0 = no change

// Contrast: derived from dynamic range. Full range = 0-255.
// Actual range = YMAX - YMIN. Higher range = more contrast.
const dynamicRange = YMAX - YMIN;
const contrast = Math.round(Math.min(Math.max(1.0 + (dynamicRange - 200) / 400, 0.8), 1.5) * 100) / 100;

// Saturation: SATAVG is in 0-128 scale (YUV chroma). Low SATAVG = desaturated.
// Map to eq saturation: 5 = neutral for this filter
const saturation = Math.round(Math.min(Math.max(0.9 + (SATAVG - 6) / 30, 0.6), 1.5) * 100) / 100;

// Shadows (gamma correction for dark areas)
const shadows = YMIN < 20 ? -0.1 : YMIN > 40 ? 0.05 : 0;

// Color temperature from UAVG/VAVG (128 = neutral)
// V channel: red-green axis. V > 128 = warm (reddish), V < 128 = cool
// U channel: blue-yellow axis. U < 128 = warm (yellow), U > 128 = cool (blue)
const colorTemp =
  VAVG > 130 && UAVG < 127
    ? "warm"
    : VAVG < 126 && UAVG > 129
    ? "cool"
    : UAVG < 126
    ? "slightly-warm"
    : "neutral";

// Sharpness: can't derive from signalstats, default to 1.0
const sharpness = 1.0;

// Build CSS filter
const cssFilter = [
  brightness !== 1.0 ? `brightness(${(1 + brightness).toFixed(2)})` : "",
  contrast !== 1.0 ? `contrast(${contrast.toFixed(2)})` : "",
  saturation !== 1.0 ? `saturate(${saturation.toFixed(2)})` : "",
]
  .filter(Boolean)
  .join(" ");

// Build ffmpeg eq filter
const ffmpegEq = `eq=contrast=${contrast.toFixed(2)}:brightness=${brightness.toFixed(2)}:saturation=${saturation.toFixed(2)}`;
const ffmpegFilters = sharpness > 1.0
  ? `${ffmpegEq},unsharp=5:5:${sharpness.toFixed(1)}:5:5:0`
  : ffmpegEq;

// ─── Output ───────────────────────────────────────────────────────────────────
const videoName = path.basename(videoFile, path.extname(videoFile)).replace(/\s+/g, "-").toLowerCase();
const presetId = `analyzed-${videoName}`;

const colorGrade = {
  preset: presetId,
  description: `Auto-analyzed from ${path.basename(videoFile)}. ${colorTemp} tone, contrast ${contrast}, saturation ${saturation}.`,
  brightness: 1 + brightness,
  contrast,
  saturation,
  shadows,
  highlights: 0.0,
  sharpness,
  gamma: 1.0,
  colorTemperature: colorTemp,
  cssFilter: cssFilter || "none",
  ffmpegFilters,
  _analysis: {
    sampleFrames: allStats.length,
    YAVG: Math.round(YAVG * 10) / 10,
    YMIN: Math.round(YMIN),
    YMAX: Math.round(YMAX),
    SATAVG: Math.round(SATAVG * 100) / 100,
    dynamicRange,
    UAVG: Math.round(UAVG * 10) / 10,
    VAVG: Math.round(VAVG * 10) / 10,
  },
};

console.log("\n📊 Analysis Results:");
console.log(`  Brightness: ${colorGrade.brightness} | Contrast: ${contrast} | Saturation: ${saturation}`);
console.log(`  Shadows: ${shadows} | Color temp: ${colorTemp}`);
console.log(`  Dynamic range: ${dynamicRange} | Y-avg: ${Math.round(YAVG)}`);
console.log("\n📋 colorGrade block (copy into your template):\n");
console.log(JSON.stringify(colorGrade, null, 2));

// Save to template if requested
if (saveToTemplate) {
  const templatePath = path.join(
    __dirname, "..", "templates", `${saveToTemplate}.json`
  );
  if (!fs.existsSync(templatePath)) {
    console.error(`\nTemplate not found: ${templatePath}`);
    process.exit(1);
  }
  const template = JSON.parse(fs.readFileSync(templatePath, "utf8"));
  template.colorGrade = colorGrade;
  fs.writeFileSync(templatePath, JSON.stringify(template, null, 2), "utf8");
  console.log(`\n✅ Saved colorGrade to template "${saveToTemplate}"`);
  console.log("   Preview will update in Remotion Studio automatically.");
  console.log("   Run 'npm run grade' to apply grade to rendered video.");
} else {
  // Save standalone result
  const outPath = path.join(
    __dirname, "..", "out", `${presetId}-grade.json`
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(colorGrade, null, 2), "utf8");
  console.log(`\n💾 Saved to: ${outPath}`);
  console.log("   To apply: node scripts/apply-grade.js --input <video> (after adding to template)");
}

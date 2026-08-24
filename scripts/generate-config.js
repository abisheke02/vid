/**
 * generate-config.js
 * Reads a content script file and a template, outputs src/video.config.js
 *
 * Usage:
 *   node scripts/generate-config.js scripts/my_script.txt template1
 *
 * Content script format (one scene per line):
 *   START-END | CLIP_FILE | SCENE_TYPE | TEXT (optional)
 *
 * Scene types: hook, feature, soft, location, cta, clean
 *
 * Examples:
 *   0-2   | clip1.mp4  | clean
 *   2-5   | clip2.mp4  | hook     | 1 Month\nFree Trial
 *   5-8   | clip3.mp4  | soft     | Dance basics
 *   8-12  | clip4.mp4  | clean
 *   12-15 | clip5.mp4  | feature  | Build\nConfidence
 *   15-20 | clip6.mp4  | location | OPM Dance Studio\nYumi Sport Center
 *   20-30 | clip7.mp4  | cta      | Comment\n"Details"
 */

const fs = require("fs");
const path = require("path");

const scriptFile = process.argv[2];
const templateId = process.argv[3] || "template1";

if (!scriptFile) {
  console.error("Usage: node scripts/generate-config.js <script_file> [template_id]");
  process.exit(1);
}

// Load template
const templatePath = path.join(__dirname, "..", "templates", `${templateId}.json`);
if (!fs.existsSync(templatePath)) {
  console.error(`Template not found: ${templatePath}`);
  process.exit(1);
}
const template = JSON.parse(fs.readFileSync(templatePath, "utf8"));

// Parse content script
const scriptPath = path.join(__dirname, "..", scriptFile);
if (!fs.existsSync(scriptPath)) {
  console.error(`Script file not found: ${scriptPath}`);
  process.exit(1);
}

const lines = fs.readFileSync(scriptPath, "utf8")
  .split("\n")
  .map(l => l.trim())
  .filter(l => l && !l.startsWith("#"));

const scenes = lines.map((line, i) => {
  const parts = line.split("|").map(p => p.trim());
  if (parts.length < 3) {
    console.warn(`Line ${i + 1} skipped (invalid format): ${line}`);
    return null;
  }

  const [timeRange, clipFile, sceneType, ...textParts] = parts;
  const [start, end] = timeRange.split("-").map(Number);
  const text = textParts.join("|").trim() || null;
  const typeConfig = template.sceneTypes[sceneType] || template.sceneTypes["clean"];

  return {
    start,
    end,
    clip: `./assets/${clipFile}`,
    text: text ? text.replace(/\\n/g, "\n") : null,
    textPosition: text ? typeConfig.textPosition : null,
    textStyle: text ? typeConfig.textStyle : null,
  };
}).filter(Boolean);

// Build colorGrade block if template has it
const gradeBlock = template.colorGrade
  ? `\n  colorGrade: ${JSON.stringify(template.colorGrade, null, 2).replace(/\n/g, "\n  ")},`
  : "";

// Build audio block from template
const audioBlock = template.audio
  ? `\n  audio: ${JSON.stringify(template.audio, null, 2).replace(/\n/g, "\n  ")},`
  : "";

// Generate config file
const configContent = `// ============================================
// VIDEO CONFIG — Auto-generated
// Template: ${template.name}
// Script: ${scriptFile}
// Generated: ${new Date().toISOString().slice(0, 10)}
// ============================================

export const VIDEO_CONFIG = {
  title: "OPM Dance Studio",
  fps: ${template.fps},
  width: ${template.width},
  height: ${template.height},
${gradeBlock}${audioBlock}

  voiceover: null,
  backgroundMusic: null,

  scenes: [
${scenes.map(s => `    {
      start: ${s.start}, end: ${s.end},
      clip: "${s.clip}",
      text: ${s.text ? JSON.stringify(s.text) : "null"},${s.textPosition ? `
      textPosition: "${s.textPosition}",
      textStyle: "${s.textStyle}",` : ""}
    }`).join(",\n")}
  ],
};
`;

const outputPath = path.join(__dirname, "..", "studio", "src", "video.config.js");
fs.writeFileSync(outputPath, configContent, "utf8");
console.log(`✅ Config generated from template "${template.name}"`);
console.log(`   Scenes: ${scenes.length}`);
console.log(`   Duration: ${Math.max(...scenes.map(s => s.end))}s`);
console.log(`   Output: studio/src/video.config.js`);
console.log(`\nNext steps:`);
console.log(`   npm run studio   (preview)`);
console.log(`   npm run render   (export)`);

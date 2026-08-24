"use strict";
/**
 * ReelNex — Tamil/Hindi/Multi-language Subtitle Renderer
 * Converts a transcript JSON → burned-in subtitles via ffmpeg + Noto fonts
 *
 * Usage:
 *   node scripts/subtitle.js <video.mp4> <transcript.json> [options]
 *
 * Options:
 *   --style   karaoke | word | line | caption  (default: word)
 *   --lang    ta | hi | te | kn | en           (default: ta)
 *   --preset  bold | minimal | clean           (default: bold)
 *   --out     output/path/video.mp4
 */
const fs    = require("fs");
const path  = require("path");
const os    = require("os");
const { execSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const FONTS_DIR = path.join(ROOT, "studio", "public", "fonts");

// ── Font map per language ─────────────────────────────────────────────────────
const FONT_MAP = {
  ta: { name: "Noto Sans Tamil",       file: "NotoSansTamil-Bold.ttf" },
  hi: { name: "Noto Sans Devanagari",  file: "NotoSansDevanagari-Bold.ttf" },
  te: { name: "Noto Sans Telugu",      file: "NotoSansTelugu-Bold.ttf" },
  kn: { name: "Noto Sans Kannada",     file: "NotoSansKannada-Bold.ttf" },
  en: { name: "Impact",                file: null },
};

// ── Style presets ─────────────────────────────────────────────────────────────
const PRESETS = {
  bold: {
    fontSize:    72,
    primaryColor: "&H00FFFFFF",   // white text
    outlineColor: "&H00000000",   // black outline
    backColor:    "&H80000000",   // semi-transparent box
    outline:      3,
    shadow:       1,
    bold:         1,
    alignment:    2,              // bottom-center
    marginV:      80,
  },
  minimal: {
    fontSize:    60,
    primaryColor: "&H00FFFFFF",
    outlineColor: "&H00000000",
    backColor:    "&H00000000",
    outline:      2,
    shadow:       0,
    bold:         0,
    alignment:    2,
    marginV:      60,
  },
  clean: {
    fontSize:    64,
    primaryColor: "&H00FFE500",   // yellow (brand)
    outlineColor: "&H00000000",
    backColor:    "&H99000000",
    outline:      2,
    shadow:       1,
    bold:         1,
    alignment:    2,
    marginV:      100,
  },
};

// ── ASS file builder ──────────────────────────────────────────────────────────

function toAssTime(sec) {
  const h  = Math.floor(sec / 3600);
  const m  = Math.floor((sec % 3600) / 60);
  const s  = Math.floor(sec % 60);
  const cs = Math.round((sec % 1) * 100);
  return `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}.${String(cs).padStart(2,"0")}`;
}

function buildAssHeader(preset, fontName, videoWidth = 1080, videoHeight = 1920) {
  const p = PRESETS[preset] || PRESETS.bold;
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${videoWidth}
PlayResY: ${videoHeight}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${p.fontSize},${p.primaryColor},&H00FFFFFF,${p.outlineColor},${p.backColor},${p.bold ? -1 : 0},0,0,0,100,100,0,0,1,${p.outline},${p.shadow},${p.alignment},30,30,${p.marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
}

function wordsToLines(words, maxCharsPerLine = 28, maxDuration = 2.5) {
  const lines = [];
  let currentWords = [];
  let lineStart = null;

  for (const w of words) {
    if (w.type === "spacing" || !w.word?.trim()) continue;

    if (lineStart === null) lineStart = w.start;

    currentWords.push(w);
    const text = currentWords.map(x => x.word).join(" ");
    const duration = w.end - lineStart;

    if (text.length >= maxCharsPerLine || duration >= maxDuration) {
      lines.push({ text, start: lineStart, end: w.end, words: [...currentWords] });
      currentWords = [];
      lineStart = null;
    }
  }

  if (currentWords.length) {
    const text = currentWords.map(x => x.word).join(" ");
    lines.push({ text, start: lineStart, end: currentWords[currentWords.length - 1].end, words: currentWords });
  }

  return lines;
}

function buildAssDialogue(words, style) {
  let dialogue = "";

  if (style === "word") {
    // One subtitle entry per WORD — snappy, karaoke-adjacent
    for (const w of words) {
      if (w.type === "spacing" || !w.word?.trim()) continue;
      dialogue += `Dialogue: 0,${toAssTime(w.start)},${toAssTime(w.end)},Default,,0,0,0,,${w.word}\n`;
    }
  } else if (style === "karaoke") {
    // Full line with each word highlighted as it's spoken
    const lines = wordsToLines(words);
    for (const line of lines) {
      const karaokeText = line.words.map(w => {
        const durCs = Math.round((w.end - w.start) * 100);
        return `{\\k${durCs}}${w.word} `;
      }).join("").trim();
      dialogue += `Dialogue: 0,${toAssTime(line.start)},${toAssTime(line.end)},Default,,0,0,0,,${karaokeText}\n`;
    }
  } else {
    // line / caption: whole line appears at once
    const lines = wordsToLines(words, style === "caption" ? 40 : 28, style === "caption" ? 4 : 2.5);
    for (const line of lines) {
      dialogue += `Dialogue: 0,${toAssTime(line.start)},${toAssTime(line.end)},Default,,0,0,0,,${line.text}\n`;
    }
  }

  return dialogue;
}

function buildAss(transcript, opts) {
  const { lang = "ta", style = "word", preset = "bold", videoWidth = 1080, videoHeight = 1920 } = opts;
  const fontInfo = FONT_MAP[lang] || FONT_MAP.en;
  const header   = buildAssHeader(preset, fontInfo.name, videoWidth, videoHeight);
  const dialogue = buildAssDialogue(transcript.words, style);
  return header + dialogue;
}

// ── Font installation check ───────────────────────────────────────────────────

function ensureFont(lang) {
  const fontInfo = FONT_MAP[lang];
  if (!fontInfo || !fontInfo.file) return null; // system font (Impact etc.)

  // Check if we have a TTF version in fonts dir
  const ttfName = fontInfo.file.replace(".woff2", ".ttf");
  const ttfPath  = path.join(FONTS_DIR, ttfName);
  if (fs.existsSync(ttfPath)) return ttfPath;

  // Check Windows fonts
  const winFonts = "C:\\Windows\\Fonts";
  const candidates = [
    path.join(winFonts, ttfName),
    path.join(winFonts, fontInfo.file),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }

  console.warn(`  Warning: font ${ttfName} not found in ${FONTS_DIR} or Windows Fonts.`);
  console.warn(`  Download: node scripts/download-fonts.js --lang ${lang}`);
  return null;
}

// ── ffmpeg burn-in ────────────────────────────────────────────────────────────

function burnSubtitles(videoPath, assPath, outputPath, fontPath) {
  const ff = getFfmpeg();

  // Build subtitle filter
  let subtitleFilter;
  if (fontPath) {
    const escapedAss  = assPath.replace(/\\/g, "/").replace(/:/g, "\\:");
    const escapedFont = path.dirname(fontPath).replace(/\\/g, "/").replace(/:/g, "\\:");
    subtitleFilter = `subtitles='${escapedAss}':fontsdir='${escapedFont}'`;
  } else {
    const escapedAss = assPath.replace(/\\/g, "/").replace(/:/g, "\\:");
    subtitleFilter = `subtitles='${escapedAss}'`;
  }

  const cmd = [
    `"${ff}"`,
    `-y`,
    `-i "${videoPath}"`,
    `-vf "${subtitleFilter}"`,
    `-c:v libx264 -crf 18 -preset fast`,
    `-c:a aac -b:a 192k`,
    `-movflags +faststart`,
    `"${outputPath}"`,
  ].join(" ");

  console.log("  Running ffmpeg subtitle burn...");
  execSync(cmd, { stdio: "pipe" });
}

function getFfmpeg() {
  try { return require("ffmpeg-static"); } catch {}
  const local = path.join(ROOT, "node_modules/ffmpeg-static/ffmpeg.exe");
  if (fs.existsSync(local)) return local;
  return "ffmpeg";
}

// ── main ─────────────────────────────────────────────────────────────────────

async function renderSubtitles(videoPath, transcriptPath, opts = {}) {
  const { lang = "ta", style = "word", preset = "bold", out } = opts;

  if (!fs.existsSync(videoPath))     throw new Error(`Video not found: ${videoPath}`);
  if (!fs.existsSync(transcriptPath)) throw new Error(`Transcript not found: ${transcriptPath}`);

  const transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8"));
  const name       = path.basename(videoPath, path.extname(videoPath));
  const assPath    = path.join(os.tmpdir(), `${name}_subtitles.ass`);
  const outputPath = out || path.join(ROOT, "out", `${name}_subtitled.mp4`);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  console.log(`[1/3] Building ASS subtitle file (lang=${lang}, style=${style}, preset=${preset})...`);
  const assContent = buildAss(transcript, { lang, style, preset });
  fs.writeFileSync(assPath, assContent, "utf8");
  const lineCount = assContent.split("\n").filter(l => l.startsWith("Dialogue")).length;
  console.log(`      ${lineCount} subtitle entries written`);

  console.log(`[2/3] Locating ${FONT_MAP[lang]?.name || "system"} font...`);
  const fontPath = ensureFont(lang);
  if (fontPath) console.log(`      Font found: ${path.basename(fontPath)}`);

  console.log(`[3/3] Burning subtitles into video...`);
  burnSubtitles(videoPath, assPath, outputPath, fontPath);

  const outMb = (fs.statSync(outputPath).size / 1e6).toFixed(1);
  console.log(`\nDone → ${outputPath} (${outMb} MB)`);
  console.log(`Preview: ffplay "${outputPath}"`);

  try { fs.unlinkSync(assPath); } catch {}
  return outputPath;
}

// CLI
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.log("Usage: node scripts/subtitle.js <video.mp4> <transcript.json> [options]");
    console.log("Options:");
    console.log("  --lang    ta|hi|te|kn|en  (default: ta)");
    console.log("  --style   word|line|caption|karaoke  (default: word)");
    console.log("  --preset  bold|minimal|clean  (default: bold)");
    console.log("  --out     output.mp4");
    process.exit(1);
  }

  const videoPath      = path.resolve(args[0]);
  const transcriptPath = path.resolve(args[1]);
  const get = (flag, def) => { const i = args.indexOf(flag); return i !== -1 ? args[i+1] : def; };

  renderSubtitles(videoPath, transcriptPath, {
    lang:   get("--lang", "ta"),
    style:  get("--style", "word"),
    preset: get("--preset", "bold"),
    out:    get("--out", null),
  }).then(() => process.exit(0))
    .catch(e => { console.error("Error:", e.message); process.exit(1); });
}

module.exports = { renderSubtitles, buildAss };

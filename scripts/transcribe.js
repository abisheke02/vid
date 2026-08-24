"use strict";
/**
 * ReelNex — ElevenLabs Scribe Transcription Module
 * Usage: node scripts/transcribe.js <video.mp4> [--lang ta|hi|en]
 * Output: assets/<name>.transcript.json  (word-level timestamps + full text)
 */
const fs    = require("fs");
const path  = require("path");
const https = require("https");
const http  = require("http");
const { execSync } = require("child_process");

const ELEVENLABS_KEY = process.env.ELEVENLABS_API_KEY || "";
const ROOT = path.join(__dirname, "..");

// ── helpers ──────────────────────────────────────────────────────────────────

function getFfmpeg() {
  try { return require("ffmpeg-static"); } catch {}
  return "ffmpeg";
}

function getFfprobe() {
  const p = path.join(ROOT, "node_modules/@remotion/compositor-win32-x64-msvc/ffprobe.exe");
  return fs.existsSync(p) ? p : "ffprobe";
}

function extractAudio(videoPath, audioPath) {
  const ff = getFfmpeg();
  execSync(`"${ff}" -y -i "${videoPath}" -vn -ar 16000 -ac 1 -c:a pcm_s16le "${audioPath}"`, { stdio: "pipe" });
}

function multipartPost(apiKey, audioPath, language) {
  return new Promise((resolve, reject) => {
    const boundary = `----ReelNexBoundary${Date.now()}`;
    const fileData = fs.readFileSync(audioPath);
    const fileName = path.basename(audioPath);

    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="model_id"\r\n\r\nscribe_v1\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="language_code"\r\n\r\n${language}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="timestamps_granularity"\r\n\r\nword\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="diarize"\r\n\r\nfalse\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: audio/wav\r\n\r\n`),
      fileData,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const req = https.request({
      hostname: "api.elevenlabs.io",
      path:     "/v1/speech-to-text",
      method:   "POST",
      headers: {
        "xi-api-key":    apiKey,
        "Content-Type":  `multipart/form-data; boundary=${boundary}`,
        "Content-Length": body.length,
      },
    }, (res) => {
      let d = "";
      res.on("data", x => d += x);
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(new Error(`ElevenLabs API error ${res.statusCode}: ${d}`));
        try { resolve(JSON.parse(d)); } catch(e) { reject(e); }
      });
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

// ── main ─────────────────────────────────────────────────────────────────────

async function transcribe(videoPath, lang = "ta") {
  if (!ELEVENLABS_KEY) throw new Error("ELEVENLABS_API_KEY not set in environment");
  if (!fs.existsSync(videoPath)) throw new Error(`File not found: ${videoPath}`);

  const name     = path.basename(videoPath, path.extname(videoPath));
  const audioPath = path.join(ROOT, "assets", `${name}_audio.wav`);
  const outPath   = path.join(ROOT, "assets", `${name}.transcript.json`);

  console.log(`[1/3] Extracting audio from ${path.basename(videoPath)}...`);
  extractAudio(videoPath, audioPath);
  const sizeMb = (fs.statSync(audioPath).size / 1e6).toFixed(1);
  console.log(`      Audio extracted: ${sizeMb} MB`);

  console.log(`[2/3] Sending to ElevenLabs Scribe (lang=${lang})...`);
  const result = await multipartPost(ELEVENLABS_KEY, audioPath, lang);

  // Normalise word timestamps
  const words = (result.words || []).map(w => ({
    word:  w.text || w.word,
    start: w.start,
    end:   w.end,
    type:  w.type || "word",
  }));

  const transcript = {
    language: lang,
    text:     result.text || result.transcript || "",
    words,
    duration: words.length ? words[words.length - 1].end : 0,
    source:   path.basename(videoPath),
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(outPath, JSON.stringify(transcript, null, 2));
  console.log(`[3/3] Transcript saved → ${path.basename(outPath)}`);
  console.log(`      ${words.length} words | ${transcript.duration.toFixed(1)}s`);
  console.log(`\nPreview: "${transcript.text.slice(0, 120)}..."`);

  // Cleanup temp audio
  try { fs.unlinkSync(audioPath); } catch {}

  return transcript;
}

// CLI entry
if (require.main === module) {
  const args = process.argv.slice(2);
  if (!args[0]) {
    console.log("Usage: node scripts/transcribe.js <video.mp4> [--lang ta|hi|en|te|kn]");
    process.exit(1);
  }
  const videoPath = path.resolve(args[0]);
  const langIdx   = args.indexOf("--lang");
  const lang      = langIdx !== -1 ? args[langIdx + 1] : "ta";

  transcribe(videoPath, lang)
    .then(() => process.exit(0))
    .catch(e => { console.error("Error:", e.message); process.exit(1); });
}

module.exports = { transcribe };

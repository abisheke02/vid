"use strict";
/**
 * ReelNex — ElevenLabs Text-to-Speech
 * Usage: node scripts/tts.js --text "..." [--lang ta|hi|en] [--voice <voice_id>] [--output out.mp3]
 * Output: assets/<name>.mp3 (or --output path)
 *
 * Replaces the local F5-TTS path for Tamil: F5-TTS's base checkpoint has
 * zero Tamil tokens in its vocab and segfaults on Tamil text. ElevenLabs'
 * eleven_multilingual_v2 model supports Tamil natively.
 */
const fs    = require("fs");
const path  = require("path");
const https = require("https");

const ELEVENLABS_KEY = process.env.ELEVENLABS_API_KEY || "";
const ROOT = path.join(__dirname, "..");

// A couple of ElevenLabs' pre-made multilingual voices, as defaults.
const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"; // "Rachel"

function ttsRequest(apiKey, voiceId, text, opts = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      text,
      model_id: opts.modelId || "eleven_multilingual_v2",
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    });

    const req = https.request({
      hostname: "api.elevenlabs.io",
      path:     `/v1/text-to-speech/${voiceId}`,
      method:   "POST",
      headers: {
        "xi-api-key":    apiKey,
        "Content-Type":  "application/json",
        "Accept":        "audio/mpeg",
        "Content-Length": Buffer.byteLength(body),
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        if (res.statusCode !== 200) {
          return reject(new Error(`ElevenLabs TTS API error ${res.statusCode}: ${buf.toString("utf8")}`));
        }
        resolve(buf);
      });
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function generate(text, opts = {}) {
  if (!ELEVENLABS_KEY) throw new Error("ELEVENLABS_API_KEY not set in environment");
  if (!text) throw new Error("--text is required");

  const voiceId = opts.voiceId || DEFAULT_VOICE_ID;
  const outPath = opts.output || path.join(ROOT, "assets", `tts_${Date.now()}.mp3`);

  console.log(`[1/2] Generating speech via ElevenLabs (voice=${voiceId})...`);
  console.log(`      Text: "${text.slice(0, 80)}${text.length > 80 ? "..." : ""}"`);
  const audio = await ttsRequest(ELEVENLABS_KEY, voiceId, text, opts);

  console.log(`[2/2] Saving output...`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, audio);
  const sizeKb = (audio.length / 1024).toFixed(1);
  console.log(`\nDone -> ${outPath} (${sizeKb} KB)`);

  return outPath;
}

// CLI entry
if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (flag, def) => { const i = args.indexOf(flag); return i !== -1 ? args[i + 1] : def; };

  const text = get("--text", null);
  if (!text) {
    console.log("Usage: node scripts/tts.js --text \"...\" [--lang ta|hi|en] [--voice <voice_id>] [--output out.mp3]");
    process.exit(1);
  }

  generate(text, {
    voiceId: get("--voice", null),
    output:  get("--output", null),
  }).then(() => process.exit(0))
    .catch((e) => { console.error("Error:", e.message); process.exit(1); });
}

module.exports = { generate };

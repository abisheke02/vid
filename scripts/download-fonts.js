"use strict";
/**
 * ReelNex — Font Downloader
 * Downloads Noto TTF fonts for ffmpeg subtitle rendering.
 * ffmpeg's subtitles filter requires TTF/OTF — woff2 won't work.
 *
 * Usage: node scripts/download-fonts.js [--lang ta|hi|te|kn|all]
 */
const https = require("https");
const fs    = require("fs");
const path  = require("path");

const FONTS_DIR = path.join(__dirname, "../studio/public/fonts");

// Google's official noto-fonts repo (hinted TTFs, stable URLs)
const GH = "https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf";

const FONT_URLS = {
  ta: [
    { file: "NotoSansTamil-Regular.ttf", url: `${GH}/NotoSansTamil/NotoSansTamil-Regular.ttf` },
    { file: "NotoSansTamil-Bold.ttf",    url: `${GH}/NotoSansTamil/NotoSansTamil-Bold.ttf`    },
  ],
  hi: [
    { file: "NotoSansDevanagari-Regular.ttf", url: `${GH}/NotoSansDevanagari/NotoSansDevanagari-Regular.ttf` },
    { file: "NotoSansDevanagari-Bold.ttf",    url: `${GH}/NotoSansDevanagari/NotoSansDevanagari-Bold.ttf`    },
  ],
  te: [
    { file: "NotoSansTelugu-Regular.ttf", url: `${GH}/NotoSansTelugu/NotoSansTelugu-Regular.ttf` },
    { file: "NotoSansTelugu-Bold.ttf",    url: `${GH}/NotoSansTelugu/NotoSansTelugu-Bold.ttf`    },
  ],
  kn: [
    { file: "NotoSansKannada-Regular.ttf", url: `${GH}/NotoSansKannada/NotoSansKannada-Regular.ttf` },
    { file: "NotoSansKannada-Bold.ttf",    url: `${GH}/NotoSansKannada/NotoSansKannada-Bold.ttf`    },
  ],
};

function download(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    if (redirects === 0) return reject(new Error("Too many redirects"));
    const out = fs.createWriteStream(dest);
    https.get(url, { headers: { "User-Agent": "ReelNex/1.0" } }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        out.destroy(); fs.unlinkSync(dest);
        return download(res.headers.location, dest, redirects - 1).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        out.destroy(); try { fs.unlinkSync(dest); } catch {}
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      res.pipe(out);
      out.on("finish", () => { out.close(); resolve(); });
      out.on("error", reject);
    }).on("error", e => { out.destroy(); try { fs.unlinkSync(dest); } catch {}; reject(e); });
  });
}

async function downloadFonts(langs = ["ta"]) {
  fs.mkdirSync(FONTS_DIR, { recursive: true });
  const all = langs.includes("all") ? Object.keys(FONT_URLS) : langs;

  for (const lang of all) {
    const fonts = FONT_URLS[lang];
    if (!fonts) { console.log(`No fonts defined for: ${lang}`); continue; }
    for (const { file, url } of fonts) {
      const dest = path.join(FONTS_DIR, file);
      if (fs.existsSync(dest)) {
        console.log(`  ✓ ${file} (already exists)`);
        continue;
      }
      process.stdout.write(`  Downloading ${file}...`);
      try {
        await download(url, dest);
        const kb = Math.round(fs.statSync(dest).size / 1024);
        console.log(` ${kb} KB`);
      } catch(e) {
        console.log(` FAILED: ${e.message}`);
      }
    }
  }
  console.log(`\nFonts saved to: ${FONTS_DIR}`);
}

if (require.main === module) {
  const args   = process.argv.slice(2);
  const lIdx   = args.indexOf("--lang");
  const langArg = lIdx !== -1 ? args[lIdx + 1] : "ta";
  const langs  = langArg === "all" ? ["all"] : langArg.split(",");
  downloadFonts(langs).catch(e => { console.error(e.message); process.exit(1); });
}

module.exports = { downloadFonts };

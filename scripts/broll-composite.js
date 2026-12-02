"use strict";
/**
 * ReelNex — B-roll cutaway compositor
 * Splices B-roll clips into a video as full-screen cutaways: the main video's
 * picture is replaced for a few seconds while its audio keeps playing
 * underneath uninterrupted, then it cuts back to the main footage.
 *
 * Usage (library): insertBrollCutaways(inputVideoPath, brollPlan, outputPath)
 *   brollPlan: [{ path: "<abs clip path>", timestamp: 8.5, duration: 3 }, ...]
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

function getFfmpeg() {
  try { return require("ffmpeg-static"); } catch { return "ffmpeg"; }
}
function getFfprobe() {
  const ffmpegBin = getFfmpeg();
  const guess = ffmpegBin.replace(/ffmpeg(\.exe)?$/, "ffprobe$1");
  return fs.existsSync(guess) ? guess : "ffprobe";
}

function getVideoDimensions(videoPath) {
  const ffprobe = getFfprobe();
  const out = execFileSync(
    ffprobe,
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", videoPath],
    { encoding: "utf8" }
  ).trim();
  const [width, height] = out.split(",").map(Number);
  if (!width || !height) throw new Error(`Could not read dimensions for ${videoPath}`);
  return { width, height };
}

/**
 * Splices cutaway clips into inputVideoPath at the given timestamps.
 * Clips that fail to fetch (missing path/file) are silently skipped.
 * If no valid cutaways remain, the input is copied through unchanged.
 */
function insertBrollCutaways(inputVideoPath, brollPlan, outputPath) {
  const ffmpeg = getFfmpeg();
  const clips = (brollPlan || []).filter(b => b.path && fs.existsSync(b.path));

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  if (!clips.length) {
    fs.copyFileSync(inputVideoPath, outputPath);
    return outputPath;
  }

  const { width, height } = getVideoDimensions(inputVideoPath);

  const inputs = ["-i", inputVideoPath];
  const filters = [];
  clips.forEach((c, i) => {
    inputs.push("-i", c.path);
    filters.push(
      `[${i + 1}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height},setpts=PTS-STARTPTS+${c.timestamp}/TB[b${i}]`
    );
  });

  let lastLabel = "0:v";
  clips.forEach((c, i) => {
    const outLabel = `v${i}`;
    const end = c.timestamp + (c.duration || 3);
    filters.push(`[${lastLabel}][b${i}]overlay=enable='between(t,${c.timestamp},${end})'[${outLabel}]`);
    lastLabel = outLabel;
  });

  // Args are passed as an array (no shell): joining filter chains with a newline and
  // quoting paths for cmd.exe broke this before -- the shell cut the command at the newline.
  const args = [
    "-y", ...inputs,
    "-filter_complex", filters.join(";"),
    "-map", `[${lastLabel}]`, "-map", "0:a",
    "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-c:a", "copy",
    outputPath,
  ];

  console.log(`Compositing ${clips.length} B-roll cutaway(s) -> ${path.basename(outputPath)}`);
  execFileSync(ffmpeg, args, { stdio: "pipe" });
  console.log(`Done: ${outputPath}`);
  return outputPath;
}

module.exports = { insertBrollCutaways, getVideoDimensions };

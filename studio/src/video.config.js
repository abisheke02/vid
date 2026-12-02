// ReelNex video config — last saved from the manual Editor
// Saved: 2026-08-30 07:22:22

export const VIDEO_CONFIG = {
  title: "ReelNex — Shooting Sports Edit",
  fps: 30,
  width: 1080,
  height: 1920,

  colorGrade: {"preset":"cinematic-sports","cssFilter":"brightness(1.03) contrast(1.08) saturate(1.12) hue-rotate(-3deg)","ffmpegFilters":"eq=contrast=1.08:brightness=0.03:saturation=1.12"},

  duration: 131.5,
  sourceAudio: "./out/IMG_6503_edited_subtitled_ta.mp4",
  voiceover: null,
  backgroundMusic: null,

  scenes: [

  ],

  // B-roll picked from the actual transcript of out/IMG_6503_edited_subtitled_ta.mp4
  // (GPT-4o via broll-planner.js) and fetched live from Pexels — real clips matching
  // what's actually being said at each timestamp, not placeholders.
  overlays: [
    {"start":3.3,"end":6.3,"clip":"./assets/imgedit_broll_1.mp4","position":"card-center"},   // "cricket" mention
    {"start":11.32,"end":14.32,"clip":"./assets/imgedit_broll_2.mp4","position":"card-center"}, // "shooting sports" discussion
    {"start":76.72,"end":79.72,"clip":"./assets/imgedit_broll_3.mp4","position":"card-center"}  // "breathing control" emphasis
  ],
};

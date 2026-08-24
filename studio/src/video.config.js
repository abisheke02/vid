export const VIDEO_CONFIG = {
  title: "ReelNex — Shooting Sports Edit",
  fps: 30,
  width: 1080,
  height: 1920,

  colorGrade: {
    preset: "cinematic-sports",
    cssFilter: "brightness(1.03) contrast(1.08) saturate(1.12) hue-rotate(-3deg)",
    ffmpegFilters: "eq=contrast=1.08:brightness=0.03:saturation=1.12",
  },

  duration: 131.5,
  sourceAudio: "./assets/IMG_6503_edited.mp4",
  voiceover: null,
  backgroundMusic: null,

  // ── Text overlay scenes ────────────────────────────────────────────────────
  scenes: [
    // Opening 0–3.3s
    { start: 0,    end: 2.2,  text: "shooting spots\nசொல்ல விடுகிறேன்",    textPosition: "upper-third", textStyle: "bilingual" },
    { start: 2.2,  end: 3.3,  text: "WITHOUT ID",                           textPosition: "lower-third",  textStyle: "label"    },
    // Emotional peak at fist-raise
    { start: 9.5,  end: 11,   text: "MY LORD\nMY GOD",                      textPosition: "upper-third",  textStyle: "accent"   },
    // Mental section — hands clasped, calm
    { start: 12.8, end: 14.2, text: "Mind calmness",                        textPosition: "center",       textStyle: "calm"     },
    // International Sports — text sits ON TOP of broll_3 card (z-fixed)
    { start: 16.9, end: 18.2, text: "International\nSports",                textPosition: "upper-third",  textStyle: "label"    },
    // Long motivational hook
    { start: 20.8, end: 52.3, text: "Ready to\ntake your best shot?",       textPosition: "center",       textStyle: "accent"   },

    // ── Long-tail callouts (speaker talks technique after 52s) ──────────────
    // ~55s: speaker holds up a pellet — "Every Pellet Counts"
    { start: 57,   end: 59.5, text: "Every Pellet\nCounts",                 textPosition: "upper-third",  textStyle: "accent"   },
    // ~62s: open-hand gesture explaining process
    { start: 63,   end: 65,   text: "Process\nover Result",                 textPosition: "upper-third",  textStyle: "calm"     },
    // ~73s: pellet held again — sport identification label
    { start: 73,   end: 75.5, text: "10m Air Pistol",                       textPosition: "lower-third",  textStyle: "label"    },
    // ~85s: calm explanation moment
    { start: 85,   end: 87,   text: "Mental\nControl",                      textPosition: "center",       textStyle: "calm"     },
    // ~100s: Olympic ambition
    { start: 100,  end: 102.5,text: "Olympic\nAmbition",                    textPosition: "upper-third",  textStyle: "label"    },
    // ~120s: closing punch
    { start: 120,  end: 123,  text: "SHOOT\nYOUR BEST",                     textPosition: "upper-third",  textStyle: "accent"   },
  ],

  // ── B-roll overlay cards ───────────────────────────────────────────────────
  // Text (zIndex 35–45) is now ABOVE broll (zIndex 12–22) — overlapping is intentional.
  // card-center : full-width band across the mid-frame
  // card-lower  : bottom strip only — face always visible
  // pip-br/tr   : corner PIP — never blocks the speaker's face
  overlays: [

    // [5.0–8.0s] Clean gap after "WITHOUT ID". Speaker doing fist-pump → energy match.
    { start: 5.0,  end: 8.0,  clip: "./assets/broll_1.mp4", position: "card-center" },

    // [14.2–16.9s] After "Mind calmness", speaker calm/hands-clasped → focus shot.
    { start: 14.2, end: 16.9, clip: "./assets/broll_2.mp4", position: "card-center" },

    // [16.9–20.8s] Target card + "International Sports" label floats above it.
    { start: 16.9, end: 20.8, clip: "./assets/broll_3.mp4", position: "card-center" },

    // [38–41s] During "Ready to shoot" text. card-lower keeps center text visible.
    { start: 38,   end: 41,   clip: "./assets/broll_4.mp4", position: "card-lower"  },

    // [53–56s] Just after long text ends. Speaker holds pellet — big card moment.
    { start: 53,   end: 56,   clip: "./assets/broll_5.mp4", position: "card-center" },

    // [68–71s] Between callouts. PIP corner reinforces sport without blocking speaker.
    { start: 68,   end: 71,   clip: "./assets/broll_6.mp4", position: "pip-br"      },

    // [78–81s] PIP during calm explanation section.
    { start: 78,   end: 81,   clip: "./assets/broll_1.mp4", position: "pip-br"      },

    // [91–94s] Top-right PIP — speaker doing open-hand gesture below it.
    { start: 91,   end: 94,   clip: "./assets/broll_2.mp4", position: "pip-tr"      },

    // [107–110s] Full card for impact near "Olympic Ambition" text zone.
    { start: 107,  end: 110,  clip: "./assets/broll_4.mp4", position: "card-center" },

    // [125–128s] Closing visual punch; "SHOOT YOUR BEST" text rides above.
    { start: 125,  end: 128,  clip: "./assets/broll_3.mp4", position: "card-center" },
  ],
};

import React from "react";
import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
  Video,
  Audio,
  Sequence,
  spring,
  Easing,
} from "remotion";
import { VIDEO_CONFIG } from "./video.config.js";

// Manager server origin (assets/fonts). Change here if the Manager port changes.
import { MANAGER_ORIGIN } from "./manager-origin.js";

// ─── FONT INJECTION ───────────────────────────────────────────────────────────
const FontFaces = () => (
  <style>{`
    @font-face {
      font-family: 'Noto Sans Tamil';
      src: url('${MANAGER_ORIGIN}/fonts/NotoSansTamil-400.woff2') format('woff2');
      font-weight: 400; font-style: normal;
    }
    @font-face {
      font-family: 'Noto Sans Tamil';
      src: url('${MANAGER_ORIGIN}/fonts/NotoSansTamil-700.woff2') format('woff2');
      font-weight: 700; font-style: normal;
    }
  `}</style>
);

// ─── STYLES ───────────────────────────────────────────────────────────────────
const STYLES = {
  accent:    { fontFamily: "'Impact','Arial Black',sans-serif",         fontWeight: 900, fontSize: 108, lineHeight: 1.0,  textAlign: "center", letterSpacing: 3 },
  bilingual: { fontFamily: "'Noto Sans Tamil','Arial',sans-serif",      fontWeight: 700, fontSize: 68,  lineHeight: 1.35, textAlign: "center" },
  label:     { fontFamily: "'Noto Sans Tamil','Arial',sans-serif",      fontWeight: 700, fontSize: 52,  lineHeight: 1.2,  textAlign: "center", color: "#FFF", letterSpacing: 1 },
  calm:      { fontFamily: "'Georgia',serif",                           fontWeight: 400, fontSize: 80,  lineHeight: 1.3,  textAlign: "center", color: "#FFF", letterSpacing: 5, fontStyle: "italic" },
  info:      { fontFamily: "'Noto Sans Tamil','Arial',sans-serif",      fontWeight: 700, fontSize: 56,  lineHeight: 1.3,  textAlign: "center", color: "#FFF" },
  location:  { fontFamily: "'Noto Sans Tamil','Arial',sans-serif",      fontWeight: 700, fontSize: 46,  lineHeight: 1.2,  textAlign: "center", color: "#FFF", fontStyle: "italic" },
};

// ─── URL HELPER ───────────────────────────────────────────────────────────────
const toUrl = (src) => {
  if (!src || src.startsWith("http")) return src;
  return `${MANAGER_ORIGIN}/${src.replace(/^\.\//, "")}`;
};

// ─────────────────────────────────────────────────────────────────────────────
// TEXT ANIMATIONS
// ─────────────────────────────────────────────────────────────────────────────

// ACCENT ── word-by-word spring punch-in with yellow/white + stroke
const AccentText = ({ lines, frame, fps }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: "0 60px" }}>
    {lines.map((line, lineIdx) => (
      <div key={lineIdx} style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
        {line.split(" ").map((word, wi) => {
          const delay = lineIdx * 6 + wi * 4;
          const wf  = Math.max(0, frame - delay);
          const sc  = spring({ frame: wf, fps, from: 1.45, to: 1.0, config: { damping: 120, stiffness: 550, mass: 0.5 } });
          const op  = interpolate(wf, [0, 5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          const ty  = interpolate(wf, [0, 8], [24, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return (
            <span key={wi} style={{
              ...STYLES.accent,
              display: "inline-block",
              opacity: op,
              transform: `scale(${sc}) translateY(${ty}px)`,
              color: lineIdx === 0 ? "#FFE500" : "#FFFFFF",
              WebkitTextStroke: "2.5px #000",
              paintOrder: "stroke fill",
              textShadow: "0 6px 30px rgba(0,0,0,0.85)",
            }}>
              {word}
            </span>
          );
        })}
      </div>
    ))}
  </div>
);

// BILINGUAL ── line-by-line slide-up, line 1 = yellow, line 2 = white (Tamil)
const BilingualText = ({ lines, frame, fps }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "0 64px" }}>
    {lines.map((line, i) => {
      const lf = Math.max(0, frame - i * 10);
      const sc = spring({ frame: lf, fps, from: 0.82, to: 1.0, config: { damping: 200, stiffness: 450, mass: 0.6 } });
      const op = interpolate(lf, [0, 7], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      const ty = interpolate(lf, [0, 14], [26, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      return (
        <span key={i} style={{
          ...STYLES.bilingual,
          display: "block",
          opacity: op,
          transform: `scale(${sc}) translateY(${ty}px)`,
          color: i === 0 ? "#FFE500" : "#FFFFFF",
          WebkitTextStroke: "2px #000",
          paintOrder: "stroke fill",
          textShadow: "0 4px 20px rgba(0,0,0,0.8)",
        }}>
          {line}
        </span>
      );
    })}
  </div>
);

// LABEL ── pill slides in from left with border flash
const LabelText = ({ lines, frame, fps }) => {
  const tx  = interpolate(frame, [0, 18], [-140, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const op  = interpolate(frame, [0, 8],  [0, 1],    { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const bop = interpolate(frame, [0, 8, 20], [0, 1, 0.75], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{
      opacity: op,
      transform: `translateX(${tx}px)`,
      backgroundColor: "rgba(0,0,0,0.8)",
      borderRadius: 20,
      padding: "20px 56px",
      backdropFilter: "blur(8px)",
      WebkitBackdropFilter: "blur(8px)",
      display: "inline-flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 4,
      borderLeft: `5px solid rgba(255,229,0,${bop})`,
      borderTop: "1px solid rgba(255,255,255,0.12)",
    }}>
      {lines.map((line, i) => (
        <span key={i} style={{ ...STYLES.label }}>{line}</span>
      ))}
    </div>
  );
};

// CALM ── typewriter character reveal + blinking cursor
const CalmText = ({ text, frame }) => {
  const visible = Math.min(text.length, Math.floor(frame * 1.8));
  const showCursor = visible < text.length || Math.floor(frame / 7) % 2 === 0;
  const op = interpolate(frame, [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ opacity: op, padding: "0 80px" }}>
      <span style={{ ...STYLES.calm, textShadow: "0 0 50px rgba(255,255,255,0.25), 0 2px 20px rgba(0,0,0,0.9)" }}>
        {text.slice(0, visible)}
        {showCursor && <span style={{ opacity: 0.85, color: "#FFE500" }}>|</span>}
      </span>
    </div>
  );
};

// DISPATCHER
const AnimatedText = ({ text, variant, frame, fps }) => {
  const lines = text.split("\n");
  if (variant === "accent")    return <AccentText    lines={lines} frame={frame} fps={fps} />;
  if (variant === "bilingual") return <BilingualText lines={lines} frame={frame} fps={fps} />;
  if (variant === "label")     return <LabelText     lines={lines} frame={frame} fps={fps} />;
  if (variant === "calm")      return <CalmText      text={text}   frame={frame} fps={fps} />;
  // fallback: slide-up fade
  const op = interpolate(frame, [0, 8],  [0, 1],  { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ty = interpolate(frame, [0, 14], [18, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ opacity: op, transform: `translateY(${ty}px)`, padding: "0 72px",
      display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      {lines.map((l, i) => (
        <span key={i} style={{ ...STYLES[variant] || STYLES.info, textShadow: "0 2px 12px rgba(0,0,0,0.9)" }}>{l}</span>
      ))}
    </div>
  );
};

// ─── TEXT POSITION WRAPPER ────────────────────────────────────────────────────
const POS_STYLES = {
  center:        { top: "50%", transform: "translateY(-50%)", width: "100%", display: "flex", justifyContent: "center" },
  "lower-third": { bottom: "22%", width: "100%", display: "flex", justifyContent: "center" },
  "upper-third": { top: "28%",    width: "100%", display: "flex", justifyContent: "center" },
};
const SCRIM_STYLES = {
  center:        "radial-gradient(ellipse 90% 55% at 50% 50%, rgba(0,0,0,0.5) 0%, transparent 100%)",
  "lower-third": "linear-gradient(to top, rgba(0,0,0,0.65) 0%, transparent 52%)",
  "upper-third": "linear-gradient(to bottom, rgba(0,0,0,0.65) 0%, transparent 52%)",
};

// TextScene: used as the child component INSIDE a Sequence (hooks work here)
const TextScene = ({ text, position, variant }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <>
      {SCRIM_STYLES[position] && (
        <div style={{ position: "absolute", inset: 0, background: SCRIM_STYLES[position], zIndex: 35, pointerEvents: "none" }} />
      )}
      <div style={{ position: "absolute", zIndex: 45, ...POS_STYLES[position] }}>
        <AnimatedText text={text} variant={variant || "accent"} frame={frame} fps={fps} />
      </div>
    </>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// B-ROLL OVERLAY CARD
// zIndex kept BELOW TextScene (text z45 wins) so text always readable over broll.
// Positions: card-center | card-lower | card-upper | pip-br | pip-bl | pip-tr
// ─────────────────────────────────────────────────────────────────────────────
const CARD_POS = {
  // Full-width cards (cover a band of the frame)
  "card-center": { top: "26%",   left: "5%",  width: "90%", height: "46%" },
  "card-lower":  { top: "70%",   left: "5%",  width: "90%", height: "26%" },
  "card-upper":  { top: "4%",    left: "5%",  width: "90%", height: "34%" },
  // Picture-in-picture — sits in a corner, never blocks face
  "pip-br": { top: "auto", bottom: "5%", right: "3%", left: "auto",  width: "47%", height: "27%" },
  "pip-bl": { top: "auto", bottom: "5%", left: "3%",  right: "auto", width: "47%", height: "27%" },
  "pip-tr": { top: "4%",   right: "3%", left: "auto", bottom: "auto", width: "47%", height: "27%" },
};

const BrollScene = ({ src, position, durationFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [failed, setFailed] = React.useState(false);

  const isPip = position && position.startsWith("pip-");

  // PIP cards slide in from the side; full cards slide up
  const slideY = isPip ? 0 : spring({ frame, fps, from: 80, to: 0, config: { damping: 22, stiffness: 240, mass: 0.8 } });
  const slideX = isPip
    ? spring({ frame, fps, from: position === "pip-bl" ? -60 : 60, to: 0, config: { damping: 22, stiffness: 260, mass: 0.7 } })
    : 0;
  const sc     = spring({ frame, fps, from: isPip ? 0.85 : 0.92, to: 1.0, config: { damping: 180, stiffness: 500 } });

  const exitAt = durationFrames ? Math.max(0, durationFrames - 10) : Infinity;
  const op     = interpolate(frame,
    durationFrames ? [0, 10, exitAt, durationFrames] : [0, 10],
    durationFrames ? [0, 1,  1,     0]               : [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  // Full cards dim the background; PIP cards don't (additive overlay)
  const dimOp  = isPip
    ? 0
    : interpolate(frame, [0, 14], [0, 0.35], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const cardPos = CARD_POS[position] || CARD_POS["card-center"];

  return (
    <>
      {/* Subtle background dim — zIndex 12, below text (z35+) */}
      {dimOp > 0 && (
        <div style={{ position: "absolute", inset: 0, zIndex: 12, backgroundColor: `rgba(0,0,0,${dimOp})`, pointerEvents: "none" }} />
      )}

      {/* B-roll card — zIndex 22, below TextScene scrim (z35) and text (z45) */}
      <div style={{
        position: "absolute", zIndex: 22,
        ...cardPos,
        opacity: op,
        transform: `translateY(${slideY}px) translateX(${slideX}px) scale(${sc})`,
        borderRadius: isPip ? 18 : 28,
        overflow: "hidden",
        border: isPip
          ? "2.5px solid rgba(255,229,0,0.85)"
          : "3px solid rgba(255,229,0,0.9)",
        boxShadow: isPip
          ? "0 12px 40px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.08)"
          : "0 28px 90px rgba(0,0,0,0.9), 0 0 0 1px rgba(255,255,255,0.07)",
      }}>
        {!failed ? (
          <Video
            src={toUrl(src)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            volume={0}
            onError={() => setFailed(true)}
          />
        ) : (
          <div style={{ width: "100%", height: "100%", backgroundColor: "#0d1b2a",
            display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ color: "rgba(255,255,255,0.3)", fontFamily: "Arial", fontSize: 18 }}>
              {src.split("/").pop()}
            </span>
          </div>
        )}
      </div>
    </>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// MAIN COMPOSITION
// ─────────────────────────────────────────────────────────────────────────────
export const DanceVideoTemplate = () => {
  const { fps } = useVideoConfig();
  const { scenes = [], overlays = [], sourceAudio, voiceover, backgroundMusic, colorGrade } = VIDEO_CONFIG;

  const gradeFilter = colorGrade?.cssFilter || "none";

  return (
    <AbsoluteFill style={{ backgroundColor: "#000", filter: gradeFilter }}>
      <FontFaces />

      {/* ── Layer 0: Continuous main video (audio + video from same file) ──── */}
      {sourceAudio && (
        <Video
          src={toUrl(sourceAudio)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          volume={0.9}
        />
      )}

      {/* ── Optional: background music ─────────────────────────────────────── */}
      {backgroundMusic && (
        <Audio src={toUrl(backgroundMusic)} volume={0.3} onError={() => {}} />
      )}

      {/* ── Optional: voiceover ───────────────────────────────────────────── */}
      {voiceover && (
        <Audio src={toUrl(voiceover)} volume={1.0} onError={() => {}} />
      )}

      {/* ── Layer 1: Text overlays (only where scenes have text) ───────────── */}
      {scenes.map((scene, i) => {
        if (!scene.text || !scene.textPosition) return null;
        const from = Math.round(scene.start * fps);
        const dur  = Math.max(1, Math.round((scene.end - scene.start) * fps));
        return (
          <Sequence key={`txt-${i}`} from={from} durationInFrames={dur}>
            <TextScene
              text={scene.text}
              position={scene.textPosition}
              variant={scene.textStyle || "accent"}
            />
          </Sequence>
        );
      })}

      {/* ── Layer 2: B-roll overlay cards ─────────────────────────────────── */}
      {overlays.map((ov, i) => {
        const from = Math.round(ov.start * fps);
        const dur  = Math.max(1, Math.round((ov.end - ov.start) * fps));
        return (
          <Sequence key={`broll-${i}`} from={from} durationInFrames={dur}>
            <BrollScene
              src={ov.clip}
              position={ov.position || "card-center"}
              durationFrames={dur}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

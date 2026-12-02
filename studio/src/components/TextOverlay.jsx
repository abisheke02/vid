/**
 * TextOverlay.jsx — Animated text overlay with multiple animation styles
 *
 * Features:
 * - 5 animation modes: pop, typewriter, word_by_word, slide_up, fade
 * - Configurable position, color, font, outline
 * - Tamil font support
 * - Exit fade animation
 * - Integrates with brand-tokens
 *
 * @component
 * @param {Object} props
 * @param {string} props.text - Text content (supports emoji)
 * @param {string} [props.position] - "center" | "top" | "bottom" | "upper-third" | "lower-third"
 * @param {number} [props.fontSize] - Font size in px (default: 72)
 * @param {string} [props.color] - Text color (default: "#FFFFFF")
 * @param {string} [props.backgroundColor] - Background behind text (default: none)
 * @param {string} [props.animation] - "pop" | "typewriter" | "word_by_word" | "slide_up" | "fade"
 * @param {number} [props.enterFrame] - Frame offset to start animation
 * @param {number} [props.duration] - Duration in frames
 * @param {string} [props.fontFamily] - Custom font family
 * @param {boolean} [props.useTamilFont] - Use Noto Sans Tamil font
 * @param {string} [props.outlineColor] - Text stroke color for readability
 * @param {number} [props.outlineWidth] - Text stroke width (default: 2)
 */
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
} from "remotion";
import { COLORS, FONTS, TYPOGRAPHY, SPRING_CONFIGS, SHADOWS } from "../styles/brand-tokens.js";

// ─── FONT FACE (Tamil) ──────────────────────────────────────────────────────────
import { MANAGER_ORIGIN } from "../manager-origin.js";
const TamilFontFace = () => (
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

// ─── POSITION STYLES ────────────────────────────────────────────────────────────
const POS_MAP = {
  center: { top: "50%", left: "50%", transform: "translate(-50%, -50%)" },
  top: { top: "8%", left: "50%", transform: "translateX(-50%)" },
  bottom: { bottom: "10%", left: "50%", transform: "translateX(-50%)" },
  "upper-third": { top: "28%", left: "50%", transform: "translateX(-50%)" },
  "lower-third": { bottom: "22%", left: "50%", transform: "translateX(-50%)" },
};

// ═══════════════════════════════════════════════════════════════════════════════
//  POP ANIMATION — Scale from 0.2 to 1.0 with bounce
// ═══════════════════════════════════════════════════════════════════════════════
const PopAnimation = ({ text, baseStyle, frame, fps }) => {
  const scale = spring({
    frame,
    fps,
    from: 0.2,
    to: 1.0,
    config: SPRING_CONFIGS.bouncy,
  });
  const opacity = interpolate(frame, [0, 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rotation = spring({
    frame,
    fps,
    from: -5,
    to: 0,
    config: SPRING_CONFIGS.smooth,
  });

  return (
    <span style={{ ...baseStyle, opacity, transform: `scale(${scale}) rotate(${rotation}deg)`, display: "inline-block" }}>
      {text}
    </span>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  TYPEWRITER ANIMATION — Character-by-character reveal with cursor
// ═══════════════════════════════════════════════════════════════════════════════
const TypewriterAnimation = ({ text, baseStyle, frame, fps }) => {
  // 2.5 chars per frame at 30fps, adjusted for 60fps
  const charsPerFrame = fps >= 60 ? 1.5 : 2.5;
  const visibleChars = Math.min(text.length, Math.floor(frame * charsPerFrame));
  const showCursor = visibleChars < text.length || Math.floor(frame / 8) % 2 === 0;

  const opacity = interpolate(frame, [0, 4], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <span style={{ ...baseStyle, opacity }}>
      {text.slice(0, visibleChars)}
      {showCursor && (
        <span style={{ color: COLORS.primary, opacity: 0.8, fontWeight: 300 }}>|</span>
      )}
    </span>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  WORD BY WORD ANIMATION — Each word pops in with stagger
// ═══════════════════════════════════════════════════════════════════════════════
const WordByWordAnimation = ({ text, baseStyle, frame, fps }) => {
  const words = text.split(" ");
  const framesPerWord = fps >= 60 ? 8 : 5;

  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "center", gap: "0 12px" }}>
      {words.map((word, i) => {
        const wordFrame = Math.max(0, frame - i * framesPerWord);
        const wordScale = spring({
          frame: wordFrame,
          fps,
          from: 1.5,
          to: 1.0,
          config: SPRING_CONFIGS.snappy,
        });
        const wordOpacity = interpolate(wordFrame, [0, 4], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const wordY = spring({
          frame: wordFrame,
          fps,
          from: 20,
          to: 0,
          config: SPRING_CONFIGS.snappy,
        });

        return (
          <span
            key={i}
            style={{
              ...baseStyle,
              display: "inline-block",
              opacity: wordOpacity,
              transform: `scale(${wordScale}) translateY(${wordY}px)`,
            }}
          >
            {word}
          </span>
        );
      })}
    </span>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  SLIDE UP ANIMATION — Element slides from below with spring
// ═══════════════════════════════════════════════════════════════════════════════
const SlideUpAnimation = ({ text, baseStyle, frame, fps }) => {
  const slideY = spring({
    frame,
    fps,
    from: 60,
    to: 0,
    config: SPRING_CONFIGS.slide,
  });
  const opacity = interpolate(frame, [0, 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <span style={{ ...baseStyle, opacity, transform: `translateY(${slideY}px)`, display: "inline-block" }}>
      {text}
    </span>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  FADE ANIMATION — Simple opacity fade with optional scale
// ═══════════════════════════════════════════════════════════════════════════════
const FadeAnimation = ({ text, baseStyle, frame, fps }) => {
  const opacity = interpolate(frame, [0, 15], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const scale = spring({
    frame,
    fps,
    from: 0.95,
    to: 1.0,
    config: SPRING_CONFIGS.gentle,
  });

  return (
    <span style={{ ...baseStyle, opacity, transform: `scale(${scale})`, display: "inline-block" }}>
      {text}
    </span>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═══════════════════════════════════════════════════════════════════════════════
export const TextOverlay = ({
  text = "Hello World",
  position = "center",
  fontSize = 72,
  color = COLORS.white,
  backgroundColor,
  animation = "pop",
  enterFrame = 0,
  duration,
  fontFamily,
  useTamilFont = false,
  outlineColor = COLORS.black,
  outlineWidth = 2,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const localFrame = Math.max(0, frame - enterFrame);
  const totalDuration = duration || durationInFrames;

  // Exit fade
  const exitStart = totalDuration - 10;
  const exitOpacity = interpolate(localFrame, [exitStart, totalDuration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Determine font
  const resolvedFont = useTamilFont
    ? FONTS.tamil
    : fontFamily || FONTS.heading;

  const baseStyle = {
    fontFamily: resolvedFont,
    fontSize,
    fontWeight: 800,
    color,
    textAlign: "center",
    WebkitTextStroke: `${outlineWidth}px ${outlineColor}`,
    paintOrder: "stroke fill",
    textShadow: SHADOWS.text,
    lineHeight: 1.2,
    maxWidth: "90%",
    wordBreak: "break-word",
  };

  const posStyle = POS_MAP[position] || POS_MAP.center;

  // Don't render before enterFrame
  if (frame < enterFrame) return null;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {useTamilFont && <TamilFontFace />}
      <div
        style={{
          position: "absolute",
          ...posStyle,
          zIndex: 60,
          opacity: exitOpacity,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          padding: backgroundColor ? "12px 28px" : 0,
          backgroundColor: backgroundColor || "transparent",
          borderRadius: backgroundColor ? 16 : 0,
        }}
      >
        {animation === "pop" && (
          <PopAnimation text={text} baseStyle={baseStyle} frame={localFrame} fps={fps} />
        )}
        {animation === "typewriter" && (
          <TypewriterAnimation text={text} baseStyle={baseStyle} frame={localFrame} fps={fps} />
        )}
        {animation === "word_by_word" && (
          <WordByWordAnimation text={text} baseStyle={baseStyle} frame={localFrame} fps={fps} />
        )}
        {animation === "slide_up" && (
          <SlideUpAnimation text={text} baseStyle={baseStyle} frame={localFrame} fps={fps} />
        )}
        {animation === "fade" && (
          <FadeAnimation text={text} baseStyle={baseStyle} frame={localFrame} fps={fps} />
        )}
      </div>
    </AbsoluteFill>
  );
};

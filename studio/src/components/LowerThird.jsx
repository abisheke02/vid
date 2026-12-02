/**
 * LowerThird.jsx — Name/title bar overlay component
 *
 * Features:
 * - 3 styles: modern (pill + accent bar), minimal (line + text), news (full-width bar)
 * - Configurable position (bottom-left, bottom-right, bottom-center)
 * - Spring-based entrance/exit animations
 * - Glass morphism backgrounds
 * - Integrates with brand-tokens for theming
 *
 * @component
 * @param {Object} props
 * @param {string} props.name - Person's name or primary text
 * @param {string} [props.title] - Secondary text (job title, role, etc.)
 * @param {string} [props.position] - "bottom-left" | "bottom-right" | "bottom-center"
 * @param {string} [props.style] - "modern" | "minimal" | "news"
 * @param {number} [props.enterFrame] - Frame at which animation starts
 * @param {number} [props.duration] - Duration in frames
 * @param {string} [props.accentColor] - Accent/brand color (default: "#FFE500")
 * @param {string} [props.textColor] - Text color (default: "#FFFFFF")
 */
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
} from "remotion";
import { COLORS, TYPOGRAPHY, SPRING_CONFIGS, SHADOWS, BORDERS } from "../styles/brand-tokens.js";

// ─── POSITION MAPPINGS ──────────────────────────────────────────────────────────
const POSITIONS = {
  "bottom-left": { bottom: 80, left: 40, right: "auto", alignItems: "flex-start" },
  "bottom-right": { bottom: 80, right: 40, left: "auto", alignItems: "flex-end" },
  "bottom-center": { bottom: 80, left: "50%", transform: "translateX(-50%)", alignItems: "center" },
};

// ═══════════════════════════════════════════════════════════════════════════════
//  MODERN STYLE — Pill with accent bar and glassmorphism
// ═══════════════════════════════════════════════════════════════════════════════
const ModernLowerThird = ({ name, title, accentColor, textColor, frame, fps, exitFrame }) => {
  // Slide in from left with spring
  const slideX = spring({
    frame,
    fps,
    from: -200,
    to: 0,
    config: SPRING_CONFIGS.slide,
  });
  const opacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Accent bar height animates
  const barHeight = spring({
    frame,
    fps,
    from: 0,
    to: 60,
    config: SPRING_CONFIGS.snappy,
  });

  // Exit: slide out
  const exitSlideX = exitFrame !== null
    ? spring({
        frame: Math.max(0, frame - exitFrame),
        fps,
        from: 0,
        to: -250,
        config: { damping: 20, stiffness: 200, mass: 0.6 },
      })
    : 0;
  const exitOpacity = exitFrame !== null
    ? interpolate(frame, [exitFrame, exitFrame + 12], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 1;

  return (
    <div
      style={{
        transform: `translateX(${slideX + exitSlideX}px)`,
        opacity: opacity * exitOpacity,
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: 0,
      }}
    >
      {/* Accent bar */}
      <div
        style={{
          width: 5,
          height: barHeight,
          backgroundColor: accentColor,
          borderRadius: 3,
          marginRight: 14,
          boxShadow: `0 0 12px ${accentColor}55`,
        }}
      />
      {/* Pill container */}
      <div
        style={{
          backgroundColor: COLORS.glassDark,
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          borderRadius: 40,
          padding: "14px 32px",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          border: BORDERS.subtle,
        }}
      >
        <span
          style={{
            ...TYPOGRAPHY.h3,
            fontSize: 28,
            color: textColor,
            letterSpacing: 0.5,
          }}
        >
          {name}
        </span>
        {title && (
          <span
            style={{
              ...TYPOGRAPHY.bodyMD,
              fontSize: 18,
              fontWeight: 400,
              color: accentColor,
              letterSpacing: 0.3,
            }}
          >
            {title}
          </span>
        )}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  MINIMAL STYLE — Expanding line with clean text
// ═══════════════════════════════════════════════════════════════════════════════
const MinimalLowerThird = ({ name, title, accentColor, textColor, frame, fps, exitFrame }) => {
  // Line expands from left
  const lineWidth = spring({
    frame,
    fps,
    from: 0,
    to: 60,
    config: SPRING_CONFIGS.smooth,
  });
  const textOpacity = interpolate(frame, [6, 16], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const textY = spring({
    frame: Math.max(0, frame - 4),
    fps,
    from: 14,
    to: 0,
    config: SPRING_CONFIGS.smooth,
  });

  // Exit
  const exitOpacity = exitFrame !== null
    ? interpolate(frame, [exitFrame, exitFrame + 10], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 1;
  const exitLineWidth = exitFrame !== null
    ? spring({
        frame: Math.max(0, frame - exitFrame),
        fps,
        from: 60,
        to: 0,
        config: SPRING_CONFIGS.snappy,
      })
    : 60;

  const resolvedLineWidth = exitFrame !== null && frame > exitFrame ? exitLineWidth : lineWidth;

  return (
    <div style={{ opacity: exitOpacity, display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Line */}
      <div
        style={{
          width: resolvedLineWidth,
          height: 3,
          backgroundColor: accentColor,
          borderRadius: 2,
          boxShadow: `0 0 8px ${accentColor}44`,
        }}
      />
      {/* Text */}
      <div style={{ opacity: textOpacity, transform: `translateY(${textY}px)` }}>
        <span
          style={{
            ...TYPOGRAPHY.h3,
            fontSize: 26,
            color: textColor,
            display: "block",
          }}
        >
          {name}
        </span>
        {title && (
          <span
            style={{
              ...TYPOGRAPHY.bodyMD,
              fontSize: 16,
              fontWeight: 400,
              color: "rgba(255,255,255,0.7)",
              display: "block",
              marginTop: 2,
            }}
          >
            {title}
          </span>
        )}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  NEWS STYLE — Full-width bottom bar with accent top line
// ═══════════════════════════════════════════════════════════════════════════════
const NewsLowerThird = ({ name, title, accentColor, textColor, frame, fps, exitFrame }) => {
  // Full-width bar slides up from bottom
  const slideY = spring({
    frame,
    fps,
    from: 80,
    to: 0,
    config: SPRING_CONFIGS.slide,
  });
  const opacity = interpolate(frame, [0, 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Accent line width animates across top
  const lineProgress = interpolate(frame, [0, 20], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Exit
  const exitSlideY = exitFrame !== null
    ? spring({
        frame: Math.max(0, frame - exitFrame),
        fps,
        from: 0,
        to: 80,
        config: { damping: 20, stiffness: 200, mass: 0.6 },
      })
    : 0;
  const exitOpacity = exitFrame !== null
    ? interpolate(frame, [exitFrame, exitFrame + 10], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 1;

  return (
    <div
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        transform: `translateY(${slideY + exitSlideY}px)`,
        opacity: opacity * exitOpacity,
      }}
    >
      {/* Accent top line (animated width) */}
      <div style={{ height: 4, backgroundColor: "transparent", position: "relative", overflow: "hidden" }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            height: "100%",
            width: `${lineProgress}%`,
            backgroundColor: accentColor,
            boxShadow: `0 0 10px ${accentColor}`,
          }}
        />
      </div>
      {/* Bar */}
      <div
        style={{
          backgroundColor: "rgba(0, 0, 0, 0.92)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          padding: "16px 40px",
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 20,
        }}
      >
        <span
          style={{
            ...TYPOGRAPHY.h3,
            fontSize: 30,
            color: textColor,
          }}
        >
          {name}
        </span>
        {title && (
          <>
            <div style={{ width: 2, height: 28, backgroundColor: accentColor, borderRadius: 1 }} />
            <span
              style={{
                ...TYPOGRAPHY.bodyMD,
                fontSize: 20,
                fontWeight: 400,
                color: "rgba(255,255,255,0.85)",
              }}
            >
              {title}
            </span>
          </>
        )}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═══════════════════════════════════════════════════════════════════════════════
export const LowerThird = ({
  name = "Name",
  title,
  position = "bottom-left",
  style = "modern",
  enterFrame = 0,
  duration,
  accentColor = COLORS.primary,
  textColor = COLORS.white,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Compute local frame relative to enter
  const localFrame = Math.max(0, frame - enterFrame);
  const totalDuration = duration || durationInFrames;

  // Exit starts 15 frames before end
  const exitFrame = totalDuration > 20 ? totalDuration - 15 : null;

  const posStyles = POSITIONS[position] || POSITIONS["bottom-left"];
  const isNews = style === "news";

  const commonProps = { name, title, accentColor, textColor, frame: localFrame, fps, exitFrame };

  // For news style, use AbsoluteFill since it's full-width at bottom
  if (isNews) {
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <NewsLowerThird {...commonProps} />
      </AbsoluteFill>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        ...posStyles,
        zIndex: 50,
        pointerEvents: "none",
      }}
    >
      {style === "modern" && <ModernLowerThird {...commonProps} />}
      {style === "minimal" && <MinimalLowerThird {...commonProps} />}
    </div>
  );
};

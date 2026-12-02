/**
 * SplitScreen.jsx — Side-by-side layout for comparison, before/after, reaction videos
 *
 * @component
 * @param {Object} props
 * @param {React.ReactNode} props.leftContent - Left panel content (Video, Img, or JSX)
 * @param {React.ReactNode} props.rightContent - Right panel content
 * @param {string} [props.ratio] - Layout ratio: "50/50" | "60/40" | "40/60" | "70/30" | "30/70"
 * @param {string} [props.dividerStyle] - "line" | "gradient" | "none" (default: "line")
 * @param {string} [props.dividerColor] - Divider color (default: "#FFFFFF")
 * @param {number} [props.dividerWidth] - Divider width in px (default: 3)
 * @param {number} [props.gap] - Gap between panels in px (default: 0)
 * @param {string} [props.direction] - "horizontal" | "vertical" (default: "horizontal")
 * @param {boolean} [props.animated] - Animate the entrance (default: true)
 */
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
} from "remotion";

// ─── RATIO PARSER ─────────────────────────────────────────────────────────────
const parseRatio = (ratio) => {
  const parts = (ratio || "50/50").split("/").map(Number);
  const left = parts[0] || 50;
  const right = parts[1] || 50;
  const total = left + right;
  return { leftPercent: (left / total) * 100, rightPercent: (right / total) * 100 };
};

// ─── DIVIDER COMPONENT ────────────────────────────────────────────────────────
const Divider = ({ dividerStyle, dividerColor, dividerWidth, isHorizontal, frame, fps }) => {
  if (dividerStyle === "none") return null;

  const scaleVal = spring({
    frame,
    fps,
    from: 0,
    to: 1,
    config: { damping: 18, stiffness: 200, mass: 0.5 },
  });

  const baseStyle = isHorizontal
    ? { width: dividerWidth, height: "100%", transformOrigin: "center top", transform: `scaleY(${scaleVal})` }
    : { height: dividerWidth, width: "100%", transformOrigin: "left center", transform: `scaleX(${scaleVal})` };

  if (dividerStyle === "gradient") {
    const gradDir = isHorizontal ? "to bottom" : "to right";
    return (
      <div
        style={{
          ...baseStyle,
          background: `linear-gradient(${gradDir}, transparent, ${dividerColor}, transparent)`,
          flexShrink: 0,
        }}
      />
    );
  }

  // Default: solid line
  return (
    <div
      style={{
        ...baseStyle,
        backgroundColor: dividerColor,
        flexShrink: 0,
        boxShadow: `0 0 12px ${dividerColor}44`,
      }}
    />
  );
};

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────
export const SplitScreen = ({
  leftContent,
  rightContent,
  ratio = "50/50",
  dividerStyle = "line",
  dividerColor = "#FFFFFF",
  dividerWidth = 3,
  gap = 0,
  direction = "horizontal",
  animated = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const { leftPercent, rightPercent } = parseRatio(ratio);
  const isHorizontal = direction === "horizontal";

  // Entrance animation
  const leftSlide = animated
    ? spring({
        frame,
        fps,
        from: isHorizontal ? -40 : -30,
        to: 0,
        config: { damping: 18, stiffness: 180, mass: 0.7 },
      })
    : 0;
  const rightSlide = animated
    ? spring({
        frame,
        fps,
        from: isHorizontal ? 40 : 30,
        to: 0,
        config: { damping: 18, stiffness: 180, mass: 0.7 },
      })
    : 0;
  const opacity = animated
    ? interpolate(frame, [0, 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 1;

  return (
    <AbsoluteFill
      style={{
        display: "flex",
        flexDirection: isHorizontal ? "row" : "column",
        gap,
        overflow: "hidden",
        opacity,
      }}
    >
      {/* Left/Top Panel */}
      <div
        style={{
          [isHorizontal ? "width" : "height"]: `${leftPercent}%`,
          overflow: "hidden",
          position: "relative",
          transform: isHorizontal
            ? `translateX(${leftSlide}px)`
            : `translateY(${leftSlide}px)`,
        }}
      >
        {leftContent}
      </div>

      {/* Divider */}
      <Divider
        dividerStyle={dividerStyle}
        dividerColor={dividerColor}
        dividerWidth={dividerWidth}
        isHorizontal={isHorizontal}
        frame={frame}
        fps={fps}
      />

      {/* Right/Bottom Panel */}
      <div
        style={{
          [isHorizontal ? "width" : "height"]: `${rightPercent}%`,
          overflow: "hidden",
          position: "relative",
          transform: isHorizontal
            ? `translateX(${rightSlide}px)`
            : `translateY(${rightSlide}px)`,
        }}
      >
        {rightContent}
      </div>
    </AbsoluteFill>
  );
};

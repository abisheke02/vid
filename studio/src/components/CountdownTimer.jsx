/**
 * CountdownTimer.jsx — Countdown timer for ads with urgency animations
 *
 * @component
 * @param {Object} props
 * @param {number} props.seconds - Total countdown seconds
 * @param {string} [props.style] - "circle" | "flip" | "simple" (default: "circle")
 * @param {string} [props.position] - "top-right" | "top-left" | "bottom-right" | "bottom-left" | "center"
 * @param {string} [props.color] - Primary color (default: "#FFE500")
 * @param {string} [props.textColor] - Number color (default: "#FFFFFF")
 * @param {number} [props.size] - Size in px (default: 80)
 * @param {number} [props.urgencyThreshold] - Seconds at which urgency pulse starts (default: 5)
 */
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
} from "remotion";

// ─── POSITION STYLES ──────────────────────────────────────────────────────────
const POS_MAP = {
  "top-right": { top: 24, right: 24 },
  "top-left": { top: 24, left: 24 },
  "bottom-right": { bottom: 24, right: 24 },
  "bottom-left": { bottom: 24, left: 24 },
  center: { top: "50%", left: "50%", transform: "translate(-50%, -50%)" },
};

// ─── CIRCLE STYLE ─────────────────────────────────────────────────────────────
const CircleCountdown = ({ secondsLeft, progress, size, color, textColor, isUrgent, frame, fps }) => {
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  // Urgency pulse
  const pulseScale = isUrgent
    ? interpolate(Math.sin((frame / fps) * Math.PI * 4), [-1, 1], [1.0, 1.12])
    : 1.0;

  // Color transitions to red when urgent
  const displayColor = isUrgent ? "#FF4444" : color;

  return (
    <div
      style={{
        width: size,
        height: size,
        position: "relative",
        transform: `scale(${pulseScale})`,
      }}
    >
      {/* Background circle */}
      <svg
        width={size}
        height={size}
        style={{ position: "absolute", top: 0, left: 0, transform: "rotate(-90deg)" }}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.15)"
          strokeWidth={4}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={displayColor}
          strokeWidth={4}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          style={{
            filter: isUrgent ? `drop-shadow(0 0 8px ${displayColor})` : "none",
          }}
        />
      </svg>
      {/* Number */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          fontFamily: "'Inter', 'Arial', sans-serif",
          fontSize: size * 0.4,
          fontWeight: 800,
          color: isUrgent ? displayColor : textColor,
          textShadow: isUrgent ? `0 0 12px ${displayColor}` : "none",
        }}
      >
        {secondsLeft}
      </div>
    </div>
  );
};

// ─── FLIP STYLE ───────────────────────────────────────────────────────────────
const FlipCountdown = ({ secondsLeft, size, color, textColor, isUrgent, frame, fps }) => {
  const cardWidth = size * 0.8;
  const cardHeight = size;

  // Pulse when urgent
  const pulseScale = isUrgent
    ? interpolate(Math.sin((frame / fps) * Math.PI * 4), [-1, 1], [1.0, 1.08])
    : 1.0;

  const displayColor = isUrgent ? "#FF4444" : color;

  return (
    <div
      style={{
        width: cardWidth,
        height: cardHeight,
        position: "relative",
        transform: `scale(${pulseScale})`,
        perspective: 300,
      }}
    >
      {/* Card background */}
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "rgba(0,0,0,0.85)",
          borderRadius: 12,
          border: `2px solid ${displayColor}`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          boxShadow: isUrgent
            ? `0 0 20px ${displayColor}55, inset 0 0 20px rgba(0,0,0,0.5)`
            : "0 8px 30px rgba(0,0,0,0.6), inset 0 0 20px rgba(0,0,0,0.3)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Center divider line */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "10%",
            right: "10%",
            height: 1,
            backgroundColor: "rgba(255,255,255,0.1)",
          }}
        />
        {/* Number */}
        <span
          style={{
            fontFamily: "'Inter', 'Courier New', monospace",
            fontSize: cardHeight * 0.55,
            fontWeight: 900,
            color: isUrgent ? displayColor : textColor,
            letterSpacing: -2,
            textShadow: isUrgent ? `0 0 10px ${displayColor}` : "none",
          }}
        >
          {String(secondsLeft).padStart(2, "0")}
        </span>
      </div>
    </div>
  );
};

// ─── SIMPLE STYLE ─────────────────────────────────────────────────────────────
const SimpleCountdown = ({ secondsLeft, size, color, textColor, isUrgent, frame, fps }) => {
  const pulseScale = isUrgent
    ? interpolate(Math.sin((frame / fps) * Math.PI * 4), [-1, 1], [1.0, 1.15])
    : 1.0;

  const displayColor = isUrgent ? "#FF4444" : textColor;

  return (
    <div
      style={{
        transform: `scale(${pulseScale})`,
        fontFamily: "'Inter', 'Arial', sans-serif",
        fontSize: size * 0.6,
        fontWeight: 900,
        color: displayColor,
        textShadow: isUrgent
          ? `0 0 20px ${displayColor}, 0 4px 12px rgba(0,0,0,0.8)`
          : "0 4px 12px rgba(0,0,0,0.8)",
        letterSpacing: -1,
      }}
    >
      {secondsLeft}
    </div>
  );
};

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────
export const CountdownTimer = ({
  seconds = 10,
  style = "circle",
  position = "top-right",
  color = "#FFE500",
  textColor = "#FFFFFF",
  size = 80,
  urgencyThreshold = 5,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const totalFrames = seconds * fps;
  const secondsLeft = Math.max(0, Math.ceil((totalFrames - frame) / fps));
  const progress = Math.min(1, frame / totalFrames);
  const isUrgent = secondsLeft <= urgencyThreshold && secondsLeft > 0;

  // Entrance animation
  const entranceScale = spring({
    frame,
    fps,
    from: 0,
    to: 1,
    config: { damping: 14, stiffness: 200, mass: 0.5 },
  });

  const posStyle = POS_MAP[position] || POS_MAP["top-right"];

  const commonProps = { secondsLeft, progress, size, color, textColor, isUrgent, frame, fps };

  return (
    <div
      style={{
        position: "absolute",
        ...posStyle,
        zIndex: 90,
        transform: `${posStyle.transform || ""} scale(${entranceScale})`.trim(),
      }}
    >
      {style === "circle" && <CircleCountdown {...commonProps} />}
      {style === "flip" && <FlipCountdown {...commonProps} />}
      {style === "simple" && <SimpleCountdown {...commonProps} />}
    </div>
  );
};

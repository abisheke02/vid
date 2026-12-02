/**
 * ProgressBar.jsx — Video progress indicator that fills as video plays
 *
 * @component
 * @param {Object} props
 * @param {string} [props.position] - "top" | "bottom" (default: "top")
 * @param {string} [props.color] - Bar fill color (default: "#FFE500")
 * @param {string} [props.backgroundColor] - Track background (default: "rgba(255,255,255,0.15)")
 * @param {number} [props.height] - Bar height in px (default: 4)
 * @param {number} [props.startFrame] - Frame to start filling from (default: 0)
 * @param {number} [props.endFrame] - Frame when bar should be full (default: total duration)
 * @param {boolean} [props.rounded] - Round the ends (default: true)
 * @param {number} [props.padding] - Horizontal padding (default: 0)
 */
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
} from "remotion";

export const ProgressBar = ({
  position = "top",
  color = "#FFE500",
  backgroundColor = "rgba(255,255,255,0.15)",
  height = 4,
  startFrame = 0,
  endFrame,
  rounded = true,
  padding = 0,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const effectiveEnd = endFrame || durationInFrames;
  const progress = interpolate(frame, [startFrame, effectiveEnd], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const containerStyle = {
    position: "absolute",
    left: padding,
    right: padding,
    height,
    zIndex: 100,
    ...(position === "top" ? { top: 0 } : { bottom: 0 }),
  };

  return (
    <div style={containerStyle}>
      {/* Track */}
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor,
          borderRadius: rounded ? height / 2 : 0,
          overflow: "hidden",
        }}
      >
        {/* Fill */}
        <div
          style={{
            width: `${progress}%`,
            height: "100%",
            backgroundColor: color,
            borderRadius: rounded ? height / 2 : 0,
            transition: "none",
            boxShadow: `0 0 8px ${color}66`,
          }}
        />
      </div>
    </div>
  );
};

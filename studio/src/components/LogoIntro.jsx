/**
 * LogoIntro.jsx — Animated brand intro component (3-5 seconds)
 *
 * Features:
 * - 3 animation styles: scale_fade, slide_glitch, particles
 * - Configurable brand name, tagline, logo
 * - Smooth spring-based entrance with exit fade
 * - Integrates with brand-tokens for consistent theming
 *
 * @component
 * @param {Object} props
 * @param {string} [props.logoUrl] - URL or path to the logo image
 * @param {string} props.brandName - Brand name text
 * @param {string} [props.tagline] - Optional tagline below brand name
 * @param {number} [props.duration] - Duration in frames (default: fps * 4)
 * @param {string} [props.style] - Animation style: "scale_fade" | "slide_glitch" | "particles"
 * @param {string} [props.backgroundColor] - Solid background color
 * @param {string} [props.backgroundGradient] - CSS gradient string
 * @param {string} [props.accentColor] - Accent color for effects (default: "#FFE500")
 */
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
  Img,
} from "remotion";
import { COLORS, GRADIENTS, TYPOGRAPHY, SPRING_CONFIGS, SHADOWS } from "../styles/brand-tokens.js";

// ═══════════════════════════════════════════════════════════════════════════════
//  SCALE FADE — Logo scales from small with spring, text slides up
// ═══════════════════════════════════════════════════════════════════════════════
const ScaleFadeIntro = ({ logoUrl, brandName, tagline, accentColor, frame, fps, totalDuration }) => {
  // Logo: scales from 0.3 to 1.0 with spring, fades in
  const logoScale = spring({
    frame,
    fps,
    from: 0.3,
    to: 1.0,
    config: SPRING_CONFIGS.gentle,
  });
  const logoOpacity = interpolate(frame, [0, 15], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Glow ring around logo
  const glowOpacity = interpolate(frame, [10, 25, 50, 70], [0, 0.6, 0.6, 0.3], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const glowScale = spring({
    frame,
    fps,
    from: 0.5,
    to: 1.2,
    config: { damping: 20, stiffness: 100, mass: 1.0 },
  });

  // Brand name: appears after logo settles
  const nameDelay = Math.round(fps * 0.5);
  const nameFrame = Math.max(0, frame - nameDelay);
  const nameOpacity = interpolate(nameFrame, [0, 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const nameY = spring({
    frame: nameFrame,
    fps,
    from: 30,
    to: 0,
    config: SPRING_CONFIGS.smooth,
  });

  // Tagline: appears after name
  const tagDelay = Math.round(fps * 1.0);
  const tagFrame = Math.max(0, frame - tagDelay);
  const tagOpacity = interpolate(tagFrame, [0, 15], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const tagY = spring({
    frame: tagFrame,
    fps,
    from: 15,
    to: 0,
    config: SPRING_CONFIGS.smooth,
  });

  // Exit: fade out near end
  const exitStart = totalDuration - Math.round(fps * 0.6);
  const exitOpacity = interpolate(frame, [exitStart, totalDuration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        opacity: exitOpacity,
      }}
    >
      {/* Subtle glow behind logo */}
      <div
        style={{
          position: "absolute",
          width: 260,
          height: 260,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${accentColor}33 0%, transparent 70%)`,
          opacity: glowOpacity,
          transform: `scale(${glowScale})`,
        }}
      />

      {logoUrl && (
        <Img
          src={logoUrl}
          style={{
            width: 180,
            height: 180,
            objectFit: "contain",
            opacity: logoOpacity,
            transform: `scale(${logoScale})`,
            marginBottom: 24,
            position: "relative",
            zIndex: 2,
          }}
        />
      )}
      <div
        style={{
          ...TYPOGRAPHY.displayMD,
          opacity: nameOpacity,
          transform: `translateY(${nameY}px)`,
          color: COLORS.white,
          textAlign: "center",
          position: "relative",
          zIndex: 2,
        }}
      >
        {brandName}
      </div>
      {tagline && (
        <div
          style={{
            ...TYPOGRAPHY.bodyLG,
            opacity: tagOpacity,
            transform: `translateY(${tagY}px)`,
            color: accentColor,
            marginTop: 12,
            textAlign: "center",
            letterSpacing: 1,
            position: "relative",
            zIndex: 2,
          }}
        >
          {tagline}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  SLIDE GLITCH — Logo slides with RGB split glitch effect
// ═══════════════════════════════════════════════════════════════════════════════
const SlideGlitchIntro = ({ logoUrl, brandName, tagline, accentColor, frame, fps, totalDuration }) => {
  // Logo slides in from left with glitch offset
  const slideX = spring({
    frame,
    fps,
    from: -400,
    to: 0,
    config: SPRING_CONFIGS.slide,
  });

  // Glitch effect: random offset in first 12 frames
  const glitchActive = frame < 12;
  const glitchX = glitchActive
    ? Math.sin(frame * 7.3) * interpolate(frame, [0, 12], [20, 0], { extrapolateRight: "clamp" })
    : 0;
  const glitchY = glitchActive
    ? Math.cos(frame * 5.1) * interpolate(frame, [0, 12], [8, 0], { extrapolateRight: "clamp" })
    : 0;

  // RGB split for glitch
  const rgbOffset = glitchActive
    ? interpolate(frame, [0, 12], [6, 0], { extrapolateRight: "clamp" })
    : 0;

  const opacity = interpolate(frame, [0, 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Brand name slides from right
  const nameSlideX = spring({
    frame: Math.max(0, frame - 8),
    fps,
    from: 300,
    to: 0,
    config: SPRING_CONFIGS.smooth,
  });
  const nameOpacity = interpolate(frame, [8, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Scan line effect
  const scanY = interpolate(frame, [0, 20], [-10, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Exit
  const exitStart = totalDuration - Math.round(fps * 0.5);
  const exitOpacity = interpolate(frame, [exitStart, totalDuration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        opacity: exitOpacity,
      }}
    >
      {/* Scan line */}
      {frame < 25 && (
        <div
          style={{
            position: "absolute",
            top: `${scanY}%`,
            left: 0,
            right: 0,
            height: 2,
            backgroundColor: `${accentColor}66`,
            boxShadow: `0 0 20px ${accentColor}`,
            zIndex: 10,
          }}
        />
      )}

      {logoUrl && (
        <div style={{ position: "relative", marginBottom: 24 }}>
          {/* RGB split layers */}
          {rgbOffset > 0.5 && (
            <>
              <Img
                src={logoUrl}
                style={{
                  width: 160,
                  height: 160,
                  objectFit: "contain",
                  position: "absolute",
                  top: 0,
                  left: rgbOffset,
                  opacity: 0.6,
                  filter: "hue-rotate(120deg)",
                  mixBlendMode: "screen",
                  transform: `translateX(${slideX + glitchX}px) translateY(${glitchY}px)`,
                }}
              />
              <Img
                src={logoUrl}
                style={{
                  width: 160,
                  height: 160,
                  objectFit: "contain",
                  position: "absolute",
                  top: 0,
                  left: -rgbOffset,
                  opacity: 0.6,
                  filter: "hue-rotate(-120deg)",
                  mixBlendMode: "screen",
                  transform: `translateX(${slideX + glitchX}px) translateY(${glitchY}px)`,
                }}
              />
            </>
          )}
          <Img
            src={logoUrl}
            style={{
              width: 160,
              height: 160,
              objectFit: "contain",
              opacity,
              transform: `translateX(${slideX + glitchX}px) translateY(${glitchY}px)`,
              position: "relative",
            }}
          />
        </div>
      )}
      <div
        style={{
          opacity: nameOpacity,
          transform: `translateX(${nameSlideX}px)`,
          ...TYPOGRAPHY.displayMD,
          fontSize: 58,
          color: COLORS.white,
          letterSpacing: 3,
          textTransform: "uppercase",
        }}
      >
        {brandName}
      </div>
      {tagline && (
        <div
          style={{
            opacity: interpolate(frame, [18, 30], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            ...TYPOGRAPHY.bodyLG,
            fontSize: 24,
            color: accentColor,
            marginTop: 10,
            letterSpacing: 4,
            textTransform: "uppercase",
          }}
        >
          {tagline}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  PARTICLES — Dots converge into logo position
// ═══════════════════════════════════════════════════════════════════════════════
const ParticlesIntro = ({ logoUrl, brandName, tagline, accentColor, frame, fps, totalDuration }) => {
  // Simulate particles converging into logo position
  const convergence = interpolate(frame, [0, Math.round(fps * 1.5)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Logo appears after particles converge
  const logoOpacity = interpolate(frame, [Math.round(fps * 1.2), Math.round(fps * 1.8)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const logoScale = spring({
    frame: Math.max(0, frame - Math.round(fps * 1.2)),
    fps,
    from: 1.3,
    to: 1.0,
    config: SPRING_CONFIGS.snappy,
  });

  // Particles (decorative dots)
  const particleCount = 28;
  const particles = Array.from({ length: particleCount }, (_, i) => {
    const angle = (i / particleCount) * Math.PI * 2;
    const radius = interpolate(convergence, [0, 1], [280, 0]);
    const spin = frame * 0.02;
    const x = Math.cos(angle + i * 0.3 + spin) * radius;
    const y = Math.sin(angle + i * 0.3 + spin) * radius;
    const size = 3 + (i % 4) * 2;
    const particleOpacity = interpolate(convergence, [0, 0.8, 1], [0.9, 0.6, 0]);
    return { x, y, size, opacity: particleOpacity };
  });

  // Name
  const nameDelay = Math.round(fps * 2.0);
  const nameFrame = Math.max(0, frame - nameDelay);
  const nameOpacity = interpolate(nameFrame, [0, 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const nameScale = spring({
    frame: nameFrame,
    fps,
    from: 0.85,
    to: 1.0,
    config: SPRING_CONFIGS.smooth,
  });

  // Exit
  const exitStart = totalDuration - Math.round(fps * 0.6);
  const exitOpacity = interpolate(frame, [exitStart, totalDuration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        opacity: exitOpacity,
      }}
    >
      {/* Particles */}
      <div style={{ position: "absolute", width: 300, height: 300, top: "50%", left: "50%", marginTop: -150, marginLeft: -150 }}>
        {particles.map((p, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              width: p.size,
              height: p.size,
              borderRadius: "50%",
              backgroundColor: i % 3 === 0 ? accentColor : i % 3 === 1 ? COLORS.white : COLORS.secondary,
              opacity: p.opacity,
              left: "50%",
              top: "50%",
              transform: `translate(${p.x}px, ${p.y}px)`,
              boxShadow: `0 0 8px ${accentColor}`,
            }}
          />
        ))}
      </div>

      {/* Logo */}
      {logoUrl && (
        <Img
          src={logoUrl}
          style={{
            width: 160,
            height: 160,
            objectFit: "contain",
            opacity: logoOpacity,
            transform: `scale(${logoScale})`,
            marginBottom: 20,
            position: "relative",
            zIndex: 2,
          }}
        />
      )}
      <div
        style={{
          opacity: nameOpacity,
          transform: `scale(${nameScale})`,
          ...TYPOGRAPHY.displayMD,
          fontSize: 58,
          color: COLORS.white,
          letterSpacing: 2,
          position: "relative",
          zIndex: 2,
        }}
      >
        {brandName}
      </div>
      {tagline && (
        <div
          style={{
            opacity: interpolate(frame, [nameDelay + 10, nameDelay + 22], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            ...TYPOGRAPHY.bodyLG,
            fontSize: 24,
            color: accentColor,
            marginTop: 10,
            position: "relative",
            zIndex: 2,
          }}
        >
          {tagline}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═══════════════════════════════════════════════════════════════════════════════
export const LogoIntro = ({
  logoUrl,
  brandName = "Brand",
  tagline,
  duration,
  style = "scale_fade",
  backgroundColor,
  backgroundGradient,
  accentColor = COLORS.primary,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const totalDuration = duration || durationInFrames;

  const bgStyle = backgroundGradient
    ? { background: backgroundGradient }
    : { backgroundColor: backgroundColor || COLORS.black };

  const commonProps = { logoUrl, brandName, tagline, accentColor, frame, fps, totalDuration };

  return (
    <AbsoluteFill style={{ ...bgStyle }}>
      {style === "scale_fade" && <ScaleFadeIntro {...commonProps} />}
      {style === "slide_glitch" && <SlideGlitchIntro {...commonProps} />}
      {style === "particles" && <ParticlesIntro {...commonProps} />}
    </AbsoluteFill>
  );
};

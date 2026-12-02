/**
 * Outro.jsx — End card component with CTA, social handles, and brand wrap-up
 *
 * A distinct composition-ready end card (separate from OutroCard.jsx which is
 * embedded within AvatarVideoComposition). This Outro is designed to be used
 * standalone in the BrandedVideo composition or as a reusable end sequence.
 *
 * Features:
 * - Animated brand name with glow reveal
 * - Pulsing CTA button with bell icon
 * - Staggered social handle entrance
 * - Animated ring/circle decoration
 * - Smooth exit fade
 *
 * @component
 * @param {Object} props
 * @param {string} props.brandName - Brand name to display
 * @param {string} [props.tagline] - Brand tagline
 * @param {string} [props.ctaText] - CTA button text (default: "Subscribe")
 * @param {string} [props.ctaUrl] - CTA URL (informational, for QR code)
 * @param {Array<{platform: string, handle: string}>} [props.socialHandles] - Social accounts
 * @param {string} [props.logoUrl] - Logo image URL
 * @param {string} [props.accentColor] - Accent color
 * @param {string} [props.backgroundGradient] - Custom background gradient
 * @param {number} [props.duration] - Duration override in frames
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

// ─── SOCIAL ICONS (inline SVG paths) ────────────────────────────────────────────
const SOCIAL_PATHS = {
  instagram: "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z",
  youtube: "M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
  twitter: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
  tiktok: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
  linkedin: "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z",
};

const SocialIcon = ({ platform, size = 22, color }) => {
  const path = SOCIAL_PATHS[platform.toLowerCase()];
  if (!path) return <span style={{ fontSize: size * 0.8, color }}>@</span>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <path d={path} />
    </svg>
  );
};

// ─── DECORATIVE RING ────────────────────────────────────────────────────────────
const AnimatedRing = ({ frame, fps, accentColor }) => {
  const rotation = frame * 0.5;
  const scale = spring({
    frame,
    fps,
    from: 0,
    to: 1,
    config: SPRING_CONFIGS.gentle,
  });
  const ringOpacity = interpolate(frame, [0, 20, 80, 100], [0, 0.3, 0.3, 0.15], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        width: 320,
        height: 320,
        border: `2px dashed ${accentColor}`,
        borderRadius: "50%",
        opacity: ringOpacity,
        transform: `scale(${scale}) rotate(${rotation}deg)`,
      }}
    />
  );
};

// ─── CTA BUTTON ─────────────────────────────────────────────────────────────────
const CTAButton = ({ text, accentColor, frame, fps, delay = 30 }) => {
  const localFrame = Math.max(0, frame - delay);

  // Entrance
  const buttonScale = spring({
    frame: localFrame,
    fps,
    from: 0,
    to: 1,
    config: SPRING_CONFIGS.bouncy,
  });

  // Pulse
  const pulseScale = interpolate(
    Math.sin((frame / fps) * Math.PI * 2.5),
    [-1, 1],
    [1.0, 1.05]
  );

  // Glow intensity
  const glowIntensity = interpolate(
    Math.sin((frame / fps) * Math.PI * 2),
    [-1, 1],
    [0.3, 0.7]
  );

  return (
    <div
      style={{
        transform: `scale(${buttonScale * pulseScale})`,
        backgroundColor: accentColor,
        borderRadius: 30,
        padding: "18px 44px",
        display: "inline-flex",
        alignItems: "center",
        gap: 12,
        boxShadow: `0 4px 24px rgba(255,229,0,${glowIntensity}), 0 0 60px rgba(255,229,0,${glowIntensity * 0.4})`,
      }}
    >
      {/* Bell icon */}
      <svg width={22} height={22} viewBox="0 0 24 24" fill="#000">
        <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
      </svg>
      <span
        style={{
          ...TYPOGRAPHY.h3,
          fontSize: 24,
          fontWeight: 700,
          color: "#000000",
          letterSpacing: 0.5,
        }}
      >
        {text}
      </span>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═══════════════════════════════════════════════════════════════════════════════
export const Outro = ({
  brandName = "ReelNex",
  tagline,
  ctaText = "Subscribe",
  socialHandles = [],
  logoUrl,
  accentColor = COLORS.primary,
  backgroundGradient,
  duration,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const totalDuration = duration || durationInFrames;

  // ─── ENTRANCE ANIMATIONS ──────────────────────────────────────────────────
  // Logo/brand name entrance
  const brandOpacity = interpolate(frame, [0, 15], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const brandScale = spring({
    frame,
    fps,
    from: 0.6,
    to: 1.0,
    config: SPRING_CONFIGS.gentle,
  });

  // Tagline entrance (staggered)
  const tagDelay = 12;
  const tagFrame = Math.max(0, frame - tagDelay);
  const tagOpacity = interpolate(tagFrame, [0, 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const tagY = spring({
    frame: tagFrame,
    fps,
    from: 20,
    to: 0,
    config: SPRING_CONFIGS.smooth,
  });

  // Social handles (staggered entrance)
  const socialDelay = 45;
  const socialOpacity = interpolate(frame, [socialDelay, socialDelay + 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // "Follow" text
  const followDelay = 60;
  const followFrame = Math.max(0, frame - followDelay);
  const followOpacity = interpolate(followFrame, [0, 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const followY = spring({
    frame: followFrame,
    fps,
    from: 15,
    to: 0,
    config: SPRING_CONFIGS.bouncy,
  });

  // ─── EXIT FADE ────────────────────────────────────────────────────────────
  const exitStart = totalDuration - Math.round(fps * 0.5);
  const exitOpacity = interpolate(frame, [exitStart, totalDuration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const bgGradient = backgroundGradient || GRADIENTS.darkVignette;

  return (
    <AbsoluteFill
      style={{
        background: bgGradient,
        justifyContent: "center",
        alignItems: "center",
        padding: 40,
        opacity: exitOpacity,
      }}
    >
      {/* Decorative ring */}
      <AnimatedRing frame={frame} fps={fps} accentColor={accentColor} />

      {/* Subtle glow behind brand */}
      <div
        style={{
          position: "absolute",
          width: 400,
          height: 400,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${accentColor}15 0%, transparent 70%)`,
          opacity: interpolate(frame, [0, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
        }}
      />

      {/* Logo */}
      {logoUrl && (
        <Img
          src={logoUrl}
          style={{
            width: 100,
            height: 100,
            objectFit: "contain",
            marginBottom: 20,
            opacity: brandOpacity,
            transform: `scale(${brandScale})`,
            position: "relative",
            zIndex: 2,
          }}
        />
      )}

      {/* Brand Name */}
      <div
        style={{
          opacity: brandOpacity,
          transform: `scale(${brandScale})`,
          ...TYPOGRAPHY.displayMD,
          color: COLORS.white,
          textAlign: "center",
          marginBottom: 8,
          position: "relative",
          zIndex: 2,
        }}
      >
        {brandName}
      </div>

      {/* Tagline */}
      {tagline && (
        <div
          style={{
            opacity: tagOpacity,
            transform: `translateY(${tagY}px)`,
            ...TYPOGRAPHY.bodyLG,
            color: "rgba(255,255,255,0.75)",
            textAlign: "center",
            marginBottom: 30,
            position: "relative",
            zIndex: 2,
          }}
        >
          {tagline}
        </div>
      )}

      {/* CTA Button */}
      <div style={{ marginBottom: 32, position: "relative", zIndex: 2 }}>
        <CTAButton text={ctaText} accentColor={accentColor} frame={frame} fps={fps} />
      </div>

      {/* Social Handles */}
      {socialHandles.length > 0 && (
        <div
          style={{
            opacity: socialOpacity,
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: 28,
            marginBottom: 24,
            position: "relative",
            zIndex: 2,
          }}
        >
          {socialHandles.map((social, i) => {
            const itemDelay = socialDelay + i * 6;
            const itemFrame = Math.max(0, frame - itemDelay);
            const itemScale = spring({
              frame: itemFrame,
              fps,
              from: 0,
              to: 1,
              config: SPRING_CONFIGS.snappy,
            });
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  transform: `scale(${itemScale})`,
                }}
              >
                <SocialIcon platform={social.platform} size={22} color={accentColor} />
                <span
                  style={{
                    ...TYPOGRAPHY.bodyMD,
                    fontSize: 18,
                    color: "rgba(255,255,255,0.85)",
                    fontWeight: 500,
                  }}
                >
                  {social.handle}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Follow for more */}
      <div
        style={{
          opacity: followOpacity,
          transform: `translateY(${followY}px)`,
          ...TYPOGRAPHY.label,
          fontSize: 18,
          color: accentColor,
          letterSpacing: 3,
          position: "relative",
          zIndex: 2,
        }}
      >
        FOLLOW FOR MORE ✨
      </div>
    </AbsoluteFill>
  );
};

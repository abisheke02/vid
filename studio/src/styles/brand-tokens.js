/**
 * brand-tokens.js — Design tokens for ReelNex branded video components
 *
 * Single source of truth for colors, typography, spacing, and animation configs.
 * Import into any component for consistent branding across all compositions.
 */

// ═══════════════════════════════════════════════════════════════════════════════
//  COLORS
// ═══════════════════════════════════════════════════════════════════════════════
export const COLORS = {
  // Primary brand palette
  primary: "#FFE500", // Electric yellow — main accent
  primaryDark: "#CCA800",
  primaryLight: "#FFF06A",

  // Secondary
  secondary: "#00FF88", // Neon green — alt accent
  secondaryDark: "#00CC6A",

  // Neutrals
  black: "#0A0A0A",
  darkGray: "#1A1A2E",
  midGray: "#2D2D44",
  lightGray: "#8B8BA3",
  white: "#FFFFFF",
  offWhite: "#F5F5F7",

  // Semantic
  danger: "#FF4444",
  success: "#00FF88",
  info: "#4A9EFF",
  warning: "#FF9500",

  // Overlay / Glass
  glassDark: "rgba(0, 0, 0, 0.82)",
  glassMedium: "rgba(0, 0, 0, 0.55)",
  glassLight: "rgba(255, 255, 255, 0.08)",
  glassAccent: "rgba(255, 229, 0, 0.15)",
};

// ═══════════════════════════════════════════════════════════════════════════════
//  GRADIENTS
// ═══════════════════════════════════════════════════════════════════════════════
export const GRADIENTS = {
  // Backgrounds
  darkVignette: "linear-gradient(180deg, #0a0a0a 0%, #1a1a2e 50%, #0a0a0a 100%)",
  radialDark: "radial-gradient(circle at 50% 50%, #1a1a2e 0%, #0a0a0a 100%)",
  diagonalBrand: "linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%)",
  heroGlow: "radial-gradient(ellipse 80% 60% at 50% 40%, rgba(255,229,0,0.08) 0%, transparent 70%)",

  // Scrims
  bottomScrim: "linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 55%)",
  topScrim: "linear-gradient(to bottom, rgba(0,0,0,0.65) 0%, transparent 52%)",
  centerScrim: "radial-gradient(ellipse 90% 55% at 50% 50%, rgba(0,0,0,0.5) 0%, transparent 100%)",

  // Accent
  accentGlow: "radial-gradient(circle, rgba(255,229,0,0.3) 0%, transparent 70%)",
};

// ═══════════════════════════════════════════════════════════════════════════════
//  TYPOGRAPHY
// ═══════════════════════════════════════════════════════════════════════════════
export const FONTS = {
  // Font stacks
  heading: "'Inter', 'SF Pro Display', 'Arial', sans-serif",
  body: "'Inter', 'SF Pro Text', 'Arial', sans-serif",
  display: "'Impact', 'Arial Black', sans-serif",
  tamil: "'Noto Sans Tamil', 'Arial', sans-serif",
  mono: "'JetBrains Mono', 'Fira Code', monospace",
};

export const TYPOGRAPHY = {
  // Display (logo, hero text)
  displayXL: {
    fontFamily: FONTS.heading,
    fontSize: 96,
    fontWeight: 900,
    lineHeight: 1.0,
    letterSpacing: 2,
  },
  displayLG: {
    fontFamily: FONTS.heading,
    fontSize: 72,
    fontWeight: 800,
    lineHeight: 1.1,
    letterSpacing: 1,
  },
  displayMD: {
    fontFamily: FONTS.heading,
    fontSize: 56,
    fontWeight: 800,
    lineHeight: 1.15,
    letterSpacing: 1,
  },

  // Headings
  h1: {
    fontFamily: FONTS.heading,
    fontSize: 48,
    fontWeight: 700,
    lineHeight: 1.2,
  },
  h2: {
    fontFamily: FONTS.heading,
    fontSize: 36,
    fontWeight: 700,
    lineHeight: 1.25,
  },
  h3: {
    fontFamily: FONTS.heading,
    fontSize: 28,
    fontWeight: 600,
    lineHeight: 1.3,
  },

  // Body
  bodyLG: {
    fontFamily: FONTS.body,
    fontSize: 24,
    fontWeight: 400,
    lineHeight: 1.4,
  },
  bodyMD: {
    fontFamily: FONTS.body,
    fontSize: 20,
    fontWeight: 400,
    lineHeight: 1.5,
  },
  bodySM: {
    fontFamily: FONTS.body,
    fontSize: 16,
    fontWeight: 400,
    lineHeight: 1.5,
  },

  // Labels
  label: {
    fontFamily: FONTS.body,
    fontSize: 14,
    fontWeight: 600,
    lineHeight: 1.2,
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  caption: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: 500,
    lineHeight: 1.3,
    letterSpacing: 0.5,
  },
};

// ═══════════════════════════════════════════════════════════════════════════════
//  SPACING
// ═══════════════════════════════════════════════════════════════════════════════
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 64,
  safeArea: 40, // Safe padding from edge (for text readability)
};

// ═══════════════════════════════════════════════════════════════════════════════
//  ANIMATION CONFIGS (for Remotion spring())
// ═══════════════════════════════════════════════════════════════════════════════
export const SPRING_CONFIGS = {
  // Snappy — buttons, small elements popping in
  snappy: { damping: 12, stiffness: 220, mass: 0.5 },

  // Smooth — text appearing, sections fading
  smooth: { damping: 18, stiffness: 180, mass: 0.6 },

  // Bouncy — playful elements, subscribe buttons
  bouncy: { damping: 10, stiffness: 150, mass: 0.6 },

  // Gentle — large elements, backgrounds
  gentle: { damping: 22, stiffness: 120, mass: 0.8 },

  // Punchy — word-by-word text, impact moments
  punchy: { damping: 120, stiffness: 550, mass: 0.5 },

  // Slide — elements sliding in from offscreen
  slide: { damping: 16, stiffness: 180, mass: 0.7 },

  // Heavy — large cards, overlays
  heavy: { damping: 22, stiffness: 240, mass: 0.8 },
};

// ═══════════════════════════════════════════════════════════════════════════════
//  TIMING (in frames at 30fps)
// ═══════════════════════════════════════════════════════════════════════════════
export const TIMING = {
  fadeIn: 10, // Standard fade-in duration
  fadeOut: 12, // Standard fade-out
  stagger: 4, // Stagger delay between items
  wordDelay: 5, // Word-by-word delay
  sceneTransition: 6, // White flash duration
  introDuration: 120, // Default intro (4s)
  outroDuration: 150, // Default outro (5s)
  lowerThirdDuration: 90, // Default lower third (3s)
  textOverlayDuration: 90, // Default text overlay (3s)
};

// ═══════════════════════════════════════════════════════════════════════════════
//  SHADOWS & EFFECTS
// ═══════════════════════════════════════════════════════════════════════════════
export const SHADOWS = {
  text: "0 4px 20px rgba(0,0,0,0.8), 0 2px 8px rgba(0,0,0,0.6)",
  textHeavy: "0 6px 30px rgba(0,0,0,0.85)",
  card: "0 12px 40px rgba(0,0,0,0.7)",
  cardHeavy: "0 28px 90px rgba(0,0,0,0.9), 0 0 0 1px rgba(255,255,255,0.07)",
  glow: (color = COLORS.primary) => `0 4px 20px ${color}55, 0 0 40px ${color}33`,
  neon: (color = COLORS.primary) => `0 0 10px ${color}, 0 0 20px ${color}88, 0 0 40px ${color}44`,
};

export const BORDERS = {
  subtle: `1px solid rgba(255,255,255,0.08)`,
  accent: `2px solid rgba(255,229,0,0.7)`,
  accentStrong: `3px solid rgba(255,229,0,0.9)`,
  glass: `1px solid rgba(255,255,255,0.12)`,
};

// ═══════════════════════════════════════════════════════════════════════════════
//  LAYOUT PRESETS
// ═══════════════════════════════════════════════════════════════════════════════
export const LAYOUTS = {
  // Standard aspect ratios
  portrait: { width: 1080, height: 1920 },
  landscape: { width: 1920, height: 1080 },
  square: { width: 1080, height: 1080 },

  // Text positions
  textPositions: {
    center: { top: "50%", left: "50%", transform: "translate(-50%, -50%)" },
    top: { top: "8%", left: "50%", transform: "translateX(-50%)" },
    bottom: { bottom: "10%", left: "50%", transform: "translateX(-50%)" },
    "upper-third": { top: "28%", left: "50%", transform: "translateX(-50%)" },
    "lower-third": { bottom: "22%", left: "50%", transform: "translateX(-50%)" },
  },
};

// ═══════════════════════════════════════════════════════════════════════════════
//  HELPER: Build text style with stroke
// ═══════════════════════════════════════════════════════════════════════════════
export const buildTextStyle = ({
  typography = TYPOGRAPHY.displayMD,
  color = COLORS.white,
  strokeColor = COLORS.black,
  strokeWidth = 2,
  shadow = SHADOWS.text,
} = {}) => ({
  ...typography,
  color,
  WebkitTextStroke: `${strokeWidth}px ${strokeColor}`,
  paintOrder: "stroke fill",
  textShadow: shadow,
  textAlign: "center",
});

// ═══════════════════════════════════════════════════════════════════════════════
//  EXPORT DEFAULT THEME
// ═══════════════════════════════════════════════════════════════════════════════
const BRAND_TOKENS = {
  COLORS,
  GRADIENTS,
  FONTS,
  TYPOGRAPHY,
  SPACING,
  SPRING_CONFIGS,
  TIMING,
  SHADOWS,
  BORDERS,
  LAYOUTS,
  buildTextStyle,
};

export default BRAND_TOKENS;

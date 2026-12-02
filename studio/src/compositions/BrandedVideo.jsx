/**
 * BrandedVideo.jsx — Full branded video composition combining all components
 *
 * Combines: LogoIntro → Content Scenes (with TextOverlay + LowerThird) → Outro
 *
 * This composition creates a complete branded video with:
 * - Animated logo intro (3-5s)
 * - Multiple content scenes with text overlays and lower thirds
 * - Scene transitions (flash, fade, or cut)
 * - Optional progress bar
 * - Animated outro with CTA
 *
 * @component
 * @param {Object} props
 * @param {Object} props.config - Full video configuration
 * @param {Object} props.config.brand - Brand settings
 * @param {string} props.config.brand.name - Brand name
 * @param {string} [props.config.brand.tagline] - Brand tagline
 * @param {string} [props.config.brand.logoUrl] - Logo URL
 * @param {string} [props.config.brand.accentColor] - Accent color
 * @param {Object} props.config.intro - Intro configuration
 * @param {string} [props.config.intro.style] - "scale_fade" | "slide_glitch" | "particles"
 * @param {number} [props.config.intro.duration] - Duration in frames
 * @param {Array} props.config.scenes - Content scenes
 * @param {Object} props.config.outro - Outro configuration
 * @param {Object} [props.config.audio] - Audio tracks
 * @param {Object} [props.config.options] - Global options
 */
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
  Sequence,
  Video,
  Audio,
} from "remotion";

import { LogoIntro } from "../components/LogoIntro.jsx";
import { LowerThird } from "../components/LowerThird.jsx";
import { TextOverlay } from "../components/TextOverlay.jsx";
import { Outro } from "../components/Outro.jsx";
import { ProgressBar } from "../components/ProgressBar.jsx";
import { COLORS, GRADIENTS, SPRING_CONFIGS, TIMING } from "../styles/brand-tokens.js";

// ─── URL HELPER ─────────────────────────────────────────────────────────────────
import { MANAGER_ORIGIN } from "../manager-origin.js";
const toUrl = (src) => {
  if (!src || src.startsWith("http")) return src;
  return `${MANAGER_ORIGIN}/${src.replace(/^\.\//, "")}`;
};

// ═══════════════════════════════════════════════════════════════════════════════
//  TRANSITION COMPONENTS
// ═══════════════════════════════════════════════════════════════════════════════

// White flash transition
const FlashTransition = ({ durationFrames = 6 }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, durationFrames], [0.9, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#FFFFFF",
        opacity,
        zIndex: 200,
        pointerEvents: "none",
      }}
    />
  );
};

// Fade-through-black transition
const FadeTransition = ({ durationFrames = 12 }) => {
  const frame = useCurrentFrame();
  const mid = durationFrames / 2;
  const opacity = interpolate(frame, [0, mid, durationFrames], [0, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.black,
        opacity,
        zIndex: 200,
        pointerEvents: "none",
      }}
    />
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  SCENE RENDERER — Renders a single content scene
// ═══════════════════════════════════════════════════════════════════════════════
const ContentScene = ({ scene, accentColor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [videoError, setVideoError] = React.useState(false);

  const {
    videoSrc,
    imageSrc,
    backgroundColor,
    backgroundGradient,
    textOverlays = [],
    lowerThirds = [],
    durationFrames,
  } = scene;

  // Background setup
  const bgStyle = backgroundGradient
    ? { background: backgroundGradient }
    : { backgroundColor: backgroundColor || COLORS.black };

  return (
    <AbsoluteFill style={bgStyle}>
      {/* Video background */}
      {videoSrc && !videoError && (
        <Video
          src={toUrl(videoSrc)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          volume={0}
          onError={() => setVideoError(true)}
        />
      )}

      {/* Image background (fallback or primary) */}
      {imageSrc && (!videoSrc || videoError) && (
        <img
          src={toUrl(imageSrc)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          alt=""
        />
      )}

      {/* Text overlays within scene */}
      {textOverlays.map((overlay, i) => (
        <Sequence
          key={`text-${i}`}
          from={overlay.enterFrame || 0}
          durationInFrames={overlay.duration || durationFrames}
        >
          <TextOverlay
            text={overlay.text}
            position={overlay.position || "center"}
            fontSize={overlay.fontSize}
            color={overlay.color}
            backgroundColor={overlay.backgroundColor}
            animation={overlay.animation || "word_by_word"}
            useTamilFont={overlay.useTamilFont}
            outlineColor={overlay.outlineColor}
            outlineWidth={overlay.outlineWidth}
          />
        </Sequence>
      ))}

      {/* Lower thirds within scene */}
      {lowerThirds.map((lt, i) => (
        <Sequence
          key={`lt-${i}`}
          from={lt.enterFrame || 0}
          durationInFrames={lt.duration || TIMING.lowerThirdDuration}
        >
          <LowerThird
            name={lt.name}
            title={lt.title}
            position={lt.position}
            style={lt.style}
            accentColor={lt.accentColor || accentColor}
          />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN EXPORT — BrandedVideo Composition
// ═══════════════════════════════════════════════════════════════════════════════
export const BrandedVideo = ({ config }) => {
  const { fps, durationInFrames } = useVideoConfig();

  const {
    brand = {},
    intro = {},
    scenes = [],
    outro = {},
    audio = {},
    options = {},
  } = config || {};

  // ─── EXTRACT CONFIGURATION ────────────────────────────────────────────────
  const accentColor = brand.accentColor || COLORS.primary;
  const brandName = brand.name || "ReelNex";
  const brandTagline = brand.tagline || "";
  const logoUrl = brand.logoUrl ? toUrl(brand.logoUrl) : undefined;

  // Transition style
  const transitionStyle = options.transition || "flash"; // "flash" | "fade" | "none"
  const showProgressBar = options.showProgressBar !== false;

  // ─── COMPUTE TIMELINE ─────────────────────────────────────────────────────
  const introDuration = intro.duration || TIMING.introDuration;

  // Build scene timeline
  let currentFrame = introDuration;
  const scenesWithFrames = scenes.map((scene) => {
    const startFrame = currentFrame;
    const dur = scene.durationFrames || Math.round(fps * 5);
    currentFrame += dur;
    return { ...scene, _startFrame: startFrame, _duration: dur };
  });

  const outroDuration = outro.duration || TIMING.outroDuration;
  const outroStart = currentFrame;

  // Transition config
  const transitionDuration = transitionStyle === "fade" ? 12 : transitionStyle === "flash" ? 6 : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.black }}>
      {/* ═══ AUDIO TRACKS ═══════════════════════════════════════════════════════ */}
      {audio.music && audio.music.src && (
        <Audio src={toUrl(audio.music.src)} volume={audio.music.volume || 0.2} />
      )}
      {audio.voiceover && audio.voiceover.src && (
        <Audio src={toUrl(audio.voiceover.src)} volume={audio.voiceover.volume || 1.0} />
      )}

      {/* ═══ LOGO INTRO ═══════════════════════════════════════════════════════════ */}
      <Sequence from={0} durationInFrames={introDuration}>
        <LogoIntro
          logoUrl={logoUrl}
          brandName={brandName}
          tagline={intro.tagline || brandTagline}
          style={intro.style || "scale_fade"}
          backgroundColor={intro.backgroundColor}
          backgroundGradient={intro.backgroundGradient || GRADIENTS.diagonalBrand}
          accentColor={accentColor}
          duration={introDuration}
        />
      </Sequence>

      {/* ═══ CONTENT SCENES ═══════════════════════════════════════════════════════ */}
      {scenesWithFrames.map((scene, i) => (
        <React.Fragment key={`scene-${i}`}>
          <Sequence from={scene._startFrame} durationInFrames={scene._duration}>
            <ContentScene scene={scene} accentColor={accentColor} />
          </Sequence>

          {/* Transitions between scenes */}
          {transitionStyle !== "none" && i < scenesWithFrames.length - 1 && (
            <Sequence
              from={scene._startFrame + scene._duration - Math.ceil(transitionDuration / 2)}
              durationInFrames={transitionDuration}
            >
              {transitionStyle === "flash" && <FlashTransition durationFrames={transitionDuration} />}
              {transitionStyle === "fade" && <FadeTransition durationFrames={transitionDuration} />}
            </Sequence>
          )}
        </React.Fragment>
      ))}

      {/* ═══ TRANSITION INTO OUTRO ════════════════════════════════════════════════ */}
      {transitionStyle !== "none" && scenes.length > 0 && (
        <Sequence
          from={outroStart - Math.ceil(transitionDuration / 2)}
          durationInFrames={transitionDuration}
        >
          {transitionStyle === "flash" && <FlashTransition durationFrames={transitionDuration} />}
          {transitionStyle === "fade" && <FadeTransition durationFrames={transitionDuration} />}
        </Sequence>
      )}

      {/* ═══ OUTRO ════════════════════════════════════════════════════════════════ */}
      <Sequence from={outroStart} durationInFrames={outroDuration}>
        <Outro
          brandName={outro.brandName || brandName}
          tagline={outro.tagline || brandTagline}
          ctaText={outro.ctaText || "Subscribe"}
          socialHandles={outro.socialHandles || []}
          logoUrl={logoUrl}
          accentColor={accentColor}
          backgroundGradient={outro.backgroundGradient || GRADIENTS.darkVignette}
          duration={outroDuration}
        />
      </Sequence>

      {/* ═══ PROGRESS BAR (global, across content) ════════════════════════════════ */}
      {showProgressBar && (
        <ProgressBar
          position="top"
          color={accentColor}
          height={4}
          startFrame={introDuration}
          endFrame={outroStart}
        />
      )}
    </AbsoluteFill>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
//  DEFAULT PROPS (for Remotion Studio preview)
// ═══════════════════════════════════════════════════════════════════════════════
export const DEFAULT_BRANDED_VIDEO_CONFIG = {
  brand: {
    name: "ReelNex",
    tagline: "AI-Powered Video Creation",
    accentColor: "#FFE500",
    logoUrl: null,
  },
  intro: {
    style: "scale_fade",
    tagline: "Create. Automate. Dominate.",
    duration: 120,
    backgroundGradient: "linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%)",
  },
  scenes: [
    {
      durationFrames: 150,
      backgroundGradient: "linear-gradient(180deg, #0a0a0a 0%, #1a1a2e 100%)",
      textOverlays: [
        {
          text: "Create Stunning Videos",
          position: "center",
          animation: "word_by_word",
          fontSize: 68,
        },
      ],
      lowerThirds: [
        {
          name: "Bala Kumar",
          title: "Founder & CEO",
          style: "modern",
          enterFrame: 30,
          duration: 90,
        },
      ],
    },
    {
      durationFrames: 120,
      backgroundGradient: "radial-gradient(circle at 50% 50%, #1a1a2e 0%, #0a0a0a 100%)",
      textOverlays: [
        {
          text: "With AI Power 🚀",
          position: "center",
          animation: "pop",
          fontSize: 80,
        },
      ],
      lowerThirds: [],
    },
    {
      durationFrames: 120,
      backgroundGradient: "linear-gradient(135deg, #1a1a2e 0%, #0a0a0a 100%)",
      textOverlays: [
        {
          text: "Automate Everything",
          position: "center",
          animation: "typewriter",
          fontSize: 56,
        },
      ],
      lowerThirds: [],
    },
  ],
  outro: {
    ctaText: "Subscribe Now",
    tagline: "Next-Gen Content Creation",
    duration: 150,
    socialHandles: [
      { platform: "instagram", handle: "@reelnex" },
      { platform: "youtube", handle: "ReelNex" },
      { platform: "twitter", handle: "@reelnex_ai" },
    ],
  },
  audio: {
    music: { src: null, volume: 0.2 },
    voiceover: { src: null, volume: 1.0 },
  },
  options: {
    transition: "flash",
    showProgressBar: true,
  },
};

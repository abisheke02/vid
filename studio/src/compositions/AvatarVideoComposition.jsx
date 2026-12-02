/**
 * AvatarVideoComposition.jsx — Main Remotion composition for avatar-based videos
 *
 * Integrates: LogoIntro → Main content (avatar + b-roll) → OutroCard
 *
 * @component
 * @param {Object} props
 * @param {Object} props.config - Full video configuration object
 * @param {Object} props.config.intro - { logoUrl, brandName, tagline, style, duration, backgroundColor, backgroundGradient }
 * @param {Array} props.config.scenes - [{ avatarSrc, brollSrc, brollPosition, textOverlays[], lowerThirds[], startFrame, durationFrames }]
 * @param {Object} props.config.outro - { brandName, tagline, socialHandles, ctaText, qrCodeUrl, duration }
 * @param {Object} [props.config.music] - { src, volume }
 * @param {Object} [props.config.voiceover] - { src, volume }
 * @param {string} [props.config.aspectRatio] - "9:16" | "16:9" | "1:1"
 * @param {string} [props.config.accentColor] - Global accent color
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
  Img,
} from "remotion";

import { LogoIntro } from "../components/LogoIntro.jsx";
import { OutroCard } from "../components/OutroCard.jsx";
import { TextOverlay } from "../components/TextOverlay.jsx";
import { LowerThird } from "../components/LowerThird.jsx";
import { ProgressBar } from "../components/ProgressBar.jsx";

// ─── URL HELPER ───────────────────────────────────────────────────────────────
import { MANAGER_ORIGIN } from "../manager-origin.js";
const toUrl = (src) => {
  if (!src || src.startsWith("http")) return src;
  return `${MANAGER_ORIGIN}/${src.replace(/^\.\//, "")}`;
};

// ─── SCENE RENDERER ───────────────────────────────────────────────────────────
const AvatarScene = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const {
    avatarSrc,
    brollSrc,
    brollPosition = "pip-br",
    textOverlays = [],
    lowerThirds = [],
    durationFrames,
  } = scene;

  // B-roll entrance
  const brollDelay = 10;
  const brollFrame = Math.max(0, frame - brollDelay);
  const brollScale = spring({
    frame: brollFrame,
    fps,
    from: 0.8,
    to: 1.0,
    config: { damping: 16, stiffness: 180, mass: 0.6 },
  });
  const brollOpacity = interpolate(brollFrame, [0, 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // B-roll positions
  const BROLL_POS = {
    "pip-br": { bottom: "5%", right: "3%", width: "45%", height: "30%" },
    "pip-bl": { bottom: "5%", left: "3%", width: "45%", height: "30%" },
    "pip-tr": { top: "5%", right: "3%", width: "45%", height: "30%" },
    "card-center": { top: "25%", left: "5%", width: "90%", height: "45%" },
    "card-lower": { bottom: "10%", left: "5%", width: "90%", height: "28%" },
  };

  return (
    <AbsoluteFill>
      {/* Avatar video (full frame background) */}
      {avatarSrc && (
        <Video
          src={toUrl(avatarSrc)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          volume={0}
        />
      )}

      {/* B-roll overlay */}
      {brollSrc && (
        <div
          style={{
            position: "absolute",
            ...BROLL_POS[brollPosition],
            opacity: brollOpacity,
            transform: `scale(${brollScale})`,
            borderRadius: 16,
            overflow: "hidden",
            border: "2px solid rgba(255,229,0,0.7)",
            boxShadow: "0 12px 40px rgba(0,0,0,0.7)",
            zIndex: 20,
          }}
        >
          <Video
            src={toUrl(brollSrc)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            volume={0}
          />
        </div>
      )}

      {/* Text overlays within this scene */}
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
          />
        </Sequence>
      ))}

      {/* Lower thirds within this scene */}
      {lowerThirds.map((lt, i) => (
        <Sequence
          key={`lt-${i}`}
          from={lt.enterFrame || 0}
          durationInFrames={lt.duration || 90}
        >
          <LowerThird
            name={lt.name}
            title={lt.title}
            position={lt.position}
            style={lt.style}
          />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

// ─── WHITE FLASH TRANSITION ───────────────────────────────────────────────────
const WhiteFlash = ({ durationFrames = 6 }) => {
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

// ─── MAIN COMPOSITION ─────────────────────────────────────────────────────────
export const AvatarVideoComposition = ({ config }) => {
  const { fps, durationInFrames } = useVideoConfig();

  const {
    intro = {},
    scenes = [],
    outro = {},
    music,
    voiceover,
    accentColor = "#FFE500",
    showProgressBar = false,
    transitions = true,
  } = config || {};

  // Calculate frame offsets
  const introDuration = intro.duration || Math.round(fps * 4);

  // Compute scene start frames
  let currentFrame = introDuration;
  const scenesWithFrames = scenes.map((scene) => {
    const startFrame = currentFrame;
    const dur = scene.durationFrames || Math.round(fps * 5);
    currentFrame += dur;
    return { ...scene, _startFrame: startFrame, _duration: dur };
  });

  const outroDuration = outro.duration || Math.round(fps * 5);
  const outroStart = currentFrame;

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {/* ── Audio tracks ────────────────────────────────────────────────── */}
      {music && music.src && (
        <Audio src={toUrl(music.src)} volume={music.volume || 0.25} />
      )}
      {voiceover && voiceover.src && (
        <Audio src={toUrl(voiceover.src)} volume={voiceover.volume || 1.0} />
      )}

      {/* ── Logo Intro ──────────────────────────────────────────────────── */}
      <Sequence from={0} durationInFrames={introDuration}>
        <LogoIntro
          logoUrl={intro.logoUrl ? toUrl(intro.logoUrl) : undefined}
          brandName={intro.brandName || "ReelNex"}
          tagline={intro.tagline}
          style={intro.style || "scale_fade"}
          backgroundColor={intro.backgroundColor}
          backgroundGradient={intro.backgroundGradient || "linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%)"}
          accentColor={accentColor}
          duration={introDuration}
        />
      </Sequence>

      {/* ── Main Scenes ─────────────────────────────────────────────────── */}
      {scenesWithFrames.map((scene, i) => (
        <React.Fragment key={`scene-${i}`}>
          <Sequence from={scene._startFrame} durationInFrames={scene._duration}>
            <AvatarScene scene={scene} />
          </Sequence>
          {/* Transition flash between scenes */}
          {transitions && i < scenesWithFrames.length - 1 && (
            <Sequence from={scene._startFrame + scene._duration - 3} durationInFrames={6}>
              <WhiteFlash />
            </Sequence>
          )}
        </React.Fragment>
      ))}

      {/* ── Outro Card ──────────────────────────────────────────────────── */}
      <Sequence from={outroStart} durationInFrames={outroDuration}>
        <OutroCard
          brandName={outro.brandName || intro.brandName || "ReelNex"}
          tagline={outro.tagline}
          socialHandles={outro.socialHandles}
          ctaText={outro.ctaText}
          qrCodeUrl={outro.qrCodeUrl ? toUrl(outro.qrCodeUrl) : undefined}
          logoUrl={intro.logoUrl ? toUrl(intro.logoUrl) : undefined}
          accentColor={accentColor}
          duration={outroDuration}
        />
      </Sequence>

      {/* ── Progress Bar (optional) ─────────────────────────────────────── */}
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

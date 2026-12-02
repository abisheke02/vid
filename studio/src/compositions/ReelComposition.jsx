/**
 * ReelComposition.jsx — Short-form Reel composition (15-60s vertical content)
 *
 * Optimized for fast-paced vertical video with:
 * - Hook → Content → CTA structure
 * - Fast transitions (white flash)
 * - Bold word-by-word text overlays
 * - Progress bar at top
 * - Background music with auto-duck during speech
 *
 * @component
 * @param {Object} props
 * @param {Object} props.config - Reel configuration
 * @param {Object} props.config.hook - { text, videoSrc, duration, animation }
 * @param {Array} props.config.contentClips - [{ videoSrc, text, textPosition, textAnimation, duration }]
 * @param {Object} props.config.cta - { text, videoSrc, duration, animation, brandName }
 * @param {Object} [props.config.music] - { src, volume, duckVolume }
 * @param {Object} [props.config.voiceover] - { src, volume }
 * @param {string} [props.config.accentColor] - Accent color
 * @param {boolean} [props.config.showProgressBar] - Show progress bar (default: true)
 * @param {string} [props.config.transitionStyle] - "flash" | "cut" | "crossfade"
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

import { TextOverlay } from "../components/TextOverlay.jsx";
import { ProgressBar } from "../components/ProgressBar.jsx";
import { OutroCard } from "../components/OutroCard.jsx";

// ─── URL HELPER ───────────────────────────────────────────────────────────────
import { MANAGER_ORIGIN } from "../manager-origin.js";
const toUrl = (src) => {
  if (!src || src.startsWith("http")) return src;
  return `${MANAGER_ORIGIN}/${src.replace(/^\.\//, "")}`;
};

// ─── WHITE FLASH TRANSITION ───────────────────────────────────────────────────
const WhiteFlash = ({ durationFrames = 4 }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, durationFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{ backgroundColor: "#FFFFFF", opacity, zIndex: 200, pointerEvents: "none" }}
    />
  );
};

// ─── CROSSFADE TRANSITION ─────────────────────────────────────────────────────
const CrossFade = ({ durationFrames = 8 }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, durationFrames / 2, durationFrames], [0, 0.6, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{ backgroundColor: "#000000", opacity, zIndex: 200, pointerEvents: "none" }}
    />
  );
};

// ─── HOOK SECTION ─────────────────────────────────────────────────────────────
const HookSection = ({ hook, fps }) => {
  const frame = useCurrentFrame();
  const { text, videoSrc, animation = "word_by_word" } = hook;

  return (
    <AbsoluteFill>
      {videoSrc && (
        <Video
          src={toUrl(videoSrc)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          volume={0}
        />
      )}
      {/* Dark overlay for text readability */}
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse at center, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.6) 100%)",
        }}
      />
      {text && (
        <TextOverlay
          text={text}
          position="center"
          fontSize={82}
          animation={animation}
          outlineWidth={3}
          color="#FFFFFF"
        />
      )}
    </AbsoluteFill>
  );
};

// ─── CONTENT CLIP SECTION ─────────────────────────────────────────────────────
const ContentClipSection = ({ clip }) => {
  const { videoSrc, text, textPosition = "lower-third", textAnimation = "word_by_word" } = clip;

  return (
    <AbsoluteFill>
      {videoSrc && (
        <Video
          src={toUrl(videoSrc)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          volume={0}
        />
      )}
      {text && (
        <>
          {/* Text scrim */}
          <AbsoluteFill
            style={{
              background:
                textPosition === "lower-third" || textPosition === "bottom"
                  ? "linear-gradient(to top, rgba(0,0,0,0.7) 0%, transparent 50%)"
                  : textPosition === "upper-third" || textPosition === "top"
                  ? "linear-gradient(to bottom, rgba(0,0,0,0.7) 0%, transparent 50%)"
                  : "radial-gradient(ellipse at center, rgba(0,0,0,0.4) 0%, transparent 70%)",
              pointerEvents: "none",
            }}
          />
          <TextOverlay
            text={text}
            position={textPosition}
            fontSize={64}
            animation={textAnimation}
            outlineWidth={2.5}
            color="#FFFFFF"
          />
        </>
      )}
    </AbsoluteFill>
  );
};

// ─── CTA SECTION ──────────────────────────────────────────────────────────────
const CTASection = ({ cta, accentColor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { text, videoSrc, brandName, animation = "pop" } = cta;

  // Pulsing CTA text
  const pulse = interpolate(Math.sin((frame / fps) * Math.PI * 2), [-1, 1], [1.0, 1.05]);

  return (
    <AbsoluteFill>
      {videoSrc ? (
        <>
          <Video
            src={toUrl(videoSrc)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            volume={0}
          />
          <AbsoluteFill
            style={{
              background: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.3) 50%, transparent 100%)",
            }}
          />
        </>
      ) : (
        <AbsoluteFill
          style={{
            background: "linear-gradient(180deg, #0a0a0a 0%, #1a1a2e 50%, #0a0a0a 100%)",
          }}
        />
      )}
      {/* CTA text */}
      {text && (
        <div
          style={{
            position: "absolute",
            bottom: "20%",
            left: "50%",
            transform: `translateX(-50%) scale(${pulse})`,
            zIndex: 60,
          }}
        >
          <TextOverlay
            text={text}
            position="center"
            fontSize={56}
            animation={animation}
            color={accentColor}
            outlineWidth={2}
          />
        </div>
      )}
      {/* Brand watermark */}
      {brandName && (
        <div
          style={{
            position: "absolute",
            bottom: "8%",
            left: "50%",
            transform: "translateX(-50%)",
            fontFamily: "'Inter', 'Arial', sans-serif",
            fontSize: 20,
            fontWeight: 600,
            color: "rgba(255,255,255,0.5)",
            letterSpacing: 3,
            textTransform: "uppercase",
            opacity: interpolate(frame, [10, 22], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          {brandName}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ─── AUDIO DUCK ENVELOPE ──────────────────────────────────────────────────────
// Auto-ducks background music when voiceover is playing
const DuckedAudio = ({ src, volume = 0.4, duckVolume = 0.12, voiceoverActive }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Simple duck: if voiceover exists, reduce music volume
  const effectiveVolume = voiceoverActive ? duckVolume : volume;

  return <Audio src={toUrl(src)} volume={effectiveVolume} />;
};

// ─── MAIN COMPOSITION ─────────────────────────────────────────────────────────
export const ReelComposition = ({ config }) => {
  const { fps, durationInFrames } = useVideoConfig();

  const {
    hook = {},
    contentClips = [],
    cta = {},
    music,
    voiceover,
    accentColor = "#FFE500",
    showProgressBar = true,
    transitionStyle = "flash",
  } = config || {};

  // Calculate frame offsets
  const hookDuration = hook.duration || Math.round(fps * 3);

  let currentFrame = hookDuration;
  const clipsWithFrames = contentClips.map((clip) => {
    const startFrame = currentFrame;
    const dur = clip.duration || Math.round(fps * 4);
    currentFrame += dur;
    return { ...clip, _startFrame: startFrame, _duration: dur };
  });

  const ctaDuration = cta.duration || Math.round(fps * 4);
  const ctaStart = currentFrame;

  // Transition duration
  const transDur = transitionStyle === "flash" ? 4 : transitionStyle === "crossfade" ? 8 : 0;

  // Check if voiceover exists for ducking
  const hasVoiceover = !!(voiceover && voiceover.src);

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {/* ── Audio ────────────────────────────────────────────────────────── */}
      {music && music.src && (
        <DuckedAudio
          src={music.src}
          volume={music.volume || 0.4}
          duckVolume={music.duckVolume || 0.12}
          voiceoverActive={hasVoiceover}
        />
      )}
      {voiceover && voiceover.src && (
        <Audio src={toUrl(voiceover.src)} volume={voiceover.volume || 1.0} />
      )}

      {/* ── Hook ─────────────────────────────────────────────────────────── */}
      <Sequence from={0} durationInFrames={hookDuration}>
        <HookSection hook={hook} fps={fps} />
      </Sequence>

      {/* ── Content Clips ────────────────────────────────────────────────── */}
      {clipsWithFrames.map((clip, i) => (
        <React.Fragment key={`clip-${i}`}>
          <Sequence from={clip._startFrame} durationInFrames={clip._duration}>
            <ContentClipSection clip={clip} />
          </Sequence>
          {/* Transition */}
          {transDur > 0 && i < clipsWithFrames.length - 1 && (
            <Sequence from={clip._startFrame + clip._duration - Math.floor(transDur / 2)} durationInFrames={transDur}>
              {transitionStyle === "flash" ? <WhiteFlash durationFrames={transDur} /> : <CrossFade durationFrames={transDur} />}
            </Sequence>
          )}
        </React.Fragment>
      ))}

      {/* ── Transition before CTA ────────────────────────────────────────── */}
      {transDur > 0 && (
        <Sequence from={ctaStart - Math.floor(transDur / 2)} durationInFrames={transDur}>
          {transitionStyle === "flash" ? <WhiteFlash durationFrames={transDur} /> : <CrossFade durationFrames={transDur} />}
        </Sequence>
      )}

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <Sequence from={ctaStart} durationInFrames={ctaDuration}>
        <CTASection cta={cta} accentColor={accentColor} />
      </Sequence>

      {/* ── Progress Bar ─────────────────────────────────────────────────── */}
      {showProgressBar && (
        <ProgressBar
          position="top"
          color={accentColor}
          height={3}
          startFrame={0}
          endFrame={durationInFrames}
        />
      )}
    </AbsoluteFill>
  );
};

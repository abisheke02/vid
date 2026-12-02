import React from "react";
import { AbsoluteFill, Composition, registerRoot } from "remotion";
import { DanceVideoTemplate } from "./DanceVideoTemplate.jsx";
import { AvatarVideoComposition } from "./compositions/AvatarVideoComposition.jsx";
import { ReelComposition } from "./compositions/ReelComposition.jsx";
import { LogoIntro } from "./components/LogoIntro.jsx";
import { LowerThird } from "./components/LowerThird.jsx";
import { TextOverlay } from "./components/TextOverlay.jsx";
import { OutroCard } from "./components/OutroCard.jsx";
import { ProgressBar } from "./components/ProgressBar.jsx";
import { SplitScreen } from "./components/SplitScreen.jsx";
import { CountdownTimer } from "./components/CountdownTimer.jsx";
import { VIDEO_CONFIG } from "./video.config.js";

// ─── HELPER WRAPPER (for standalone component previews) ───────────────────────
const AbsoluteFillWrapper = ({ children }) => (
  <AbsoluteFill style={{ backgroundColor: "#0a0a0a", justifyContent: "center", alignItems: "center" }}>
    {children}
  </AbsoluteFill>
);

// ─── DEFAULT CONFIGS FOR PREVIEW ──────────────────────────────────────────────
const DEFAULT_AVATAR_CONFIG = {
  intro: {
    brandName: "ReelNex",
    tagline: "Create. Automate. Dominate.",
    style: "scale_fade",
    duration: 120,
    backgroundGradient: "linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%)",
  },
  scenes: [
    {
      avatarSrc: null,
      durationFrames: 150,
      textOverlays: [{ text: "Your Avatar Scene", position: "center", animation: "word_by_word" }],
      lowerThirds: [{ name: "Speaker Name", title: "Title", style: "modern" }],
    },
  ],
  outro: {
    brandName: "ReelNex",
    tagline: "AI-Powered Video Creation",
    socialHandles: [
      { platform: "instagram", handle: "@reelnex" },
      { platform: "youtube", handle: "ReelNex" },
    ],
    ctaText: "Subscribe",
    duration: 150,
  },
  accentColor: "#FFE500",
  showProgressBar: true,
};

const DEFAULT_REEL_CONFIG = {
  hook: {
    text: "🔥 Watch This!",
    duration: 90,
    animation: "word_by_word",
  },
  contentClips: [
    { text: "Point 1: Something Amazing", duration: 90, textAnimation: "word_by_word" },
    { text: "Point 2: Mind Blowing", duration: 90, textAnimation: "pop" },
    { text: "Point 3: Game Changer", duration: 90, textAnimation: "slide_up" },
  ],
  cta: {
    text: "Follow for more! 🙌",
    brandName: "ReelNex",
    duration: 90,
    animation: "pop",
  },
  accentColor: "#FFE500",
  showProgressBar: true,
  transitionStyle: "flash",
};

// ─── ROOT COMPONENT ───────────────────────────────────────────────────────────
export const RemotionRoot = () => {
  // Original DanceVideoTemplate duration calculation
  const totalDuration = Math.max(
    VIDEO_CONFIG.duration || 0,
    VIDEO_CONFIG.scenes.reduce((max, s) => Math.max(max, s.end), 0),
    (VIDEO_CONFIG.overlays || []).reduce((max, o) => Math.max(max, o.end), 0),
  );

  // Avatar composition duration
  const avatarIntroDur = DEFAULT_AVATAR_CONFIG.intro.duration;
  const avatarScenesDur = DEFAULT_AVATAR_CONFIG.scenes.reduce((sum, s) => sum + (s.durationFrames || 150), 0);
  const avatarOutroDur = DEFAULT_AVATAR_CONFIG.outro.duration;
  const avatarTotalDur = avatarIntroDur + avatarScenesDur + avatarOutroDur;

  // Reel composition duration
  const reelHookDur = DEFAULT_REEL_CONFIG.hook.duration;
  const reelClipsDur = DEFAULT_REEL_CONFIG.contentClips.reduce((sum, c) => sum + (c.duration || 120), 0);
  const reelCtaDur = DEFAULT_REEL_CONFIG.cta.duration;
  const reelTotalDur = reelHookDur + reelClipsDur + reelCtaDur;

  return (
    <>
      {/* ══════════════════════════════════════════════════════════════════════
          ORIGINAL COMPOSITION
      ══════════════════════════════════════════════════════════════════════ */}
      <Composition
        id="DanceVideoTemplate"
        component={DanceVideoTemplate}
        durationInFrames={Math.round(totalDuration * VIDEO_CONFIG.fps)}
        fps={VIDEO_CONFIG.fps}
        width={VIDEO_CONFIG.width}
        height={VIDEO_CONFIG.height}
      />

      {/* ══════════════════════════════════════════════════════════════════════
          AVATAR VIDEO COMPOSITIONS (multiple aspect ratios)
      ══════════════════════════════════════════════════════════════════════ */}
      <Composition
        id="AvatarVideo"
        component={AvatarVideoComposition}
        durationInFrames={avatarTotalDur}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{ config: DEFAULT_AVATAR_CONFIG }}
      />

      <Composition
        id="AvatarVideo-Landscape"
        component={AvatarVideoComposition}
        durationInFrames={avatarTotalDur}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ config: DEFAULT_AVATAR_CONFIG }}
      />

      <Composition
        id="AvatarVideo-Square"
        component={AvatarVideoComposition}
        durationInFrames={avatarTotalDur}
        fps={30}
        width={1080}
        height={1080}
        defaultProps={{ config: DEFAULT_AVATAR_CONFIG }}
      />

      {/* ══════════════════════════════════════════════════════════════════════
          REEL COMPOSITION (Short-form vertical)
      ══════════════════════════════════════════════════════════════════════ */}
      <Composition
        id="Reel"
        component={ReelComposition}
        durationInFrames={reelTotalDur}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{ config: DEFAULT_REEL_CONFIG }}
      />

      <Composition
        id="Reel-60fps"
        component={ReelComposition}
        durationInFrames={reelTotalDur * 2}
        fps={60}
        width={1080}
        height={1920}
        defaultProps={{ config: DEFAULT_REEL_CONFIG }}
      />

      {/* ══════════════════════════════════════════════════════════════════════
          STANDALONE COMPONENT PREVIEWS
      ══════════════════════════════════════════════════════════════════════ */}

      {/* ── Logo Intro Variants ──────────────────────────────────────────── */}
      <Composition
        id="LogoIntro-ScaleFade"
        component={LogoIntro}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          brandName: "ReelNex",
          tagline: "Create. Automate. Dominate.",
          style: "scale_fade",
          backgroundGradient: "linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%)",
          accentColor: "#FFE500",
        }}
      />

      <Composition
        id="LogoIntro-SlideGlitch"
        component={LogoIntro}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          brandName: "ReelNex",
          tagline: "AI Video Studio",
          style: "slide_glitch",
          backgroundColor: "#0a0a0a",
          accentColor: "#00FF88",
        }}
      />

      <Composition
        id="LogoIntro-Particles"
        component={LogoIntro}
        durationInFrames={150}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          brandName: "ReelNex",
          tagline: "Next-Gen Content",
          style: "particles",
          backgroundGradient: "radial-gradient(circle at 50% 50%, #1a1a2e 0%, #0a0a0a 100%)",
          accentColor: "#FFE500",
        }}
      />

      {/* ── Lower Third Variants ─────────────────────────────────────────── */}
      <Composition
        id="LowerThird-Modern"
        component={LowerThird}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          name: "Bala Kumar",
          title: "Founder & CEO",
          style: "modern",
          position: "bottom-left",
          accentColor: "#FFE500",
        }}
      />

      <Composition
        id="LowerThird-Minimal"
        component={LowerThird}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          name: "Speaker Name",
          title: "Creative Director",
          style: "minimal",
          position: "bottom-left",
        }}
      />

      <Composition
        id="LowerThird-News"
        component={LowerThird}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          name: "BREAKING",
          title: "New AI video tool launches today",
          style: "news",
          accentColor: "#FF4444",
        }}
      />

      {/* ── Text Overlay Variants ────────────────────────────────────────── */}
      <Composition
        id="TextOverlay-Pop"
        component={TextOverlay}
        durationInFrames={90}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          text: "🔥 WOW!",
          animation: "pop",
          fontSize: 96,
          position: "center",
        }}
      />

      <Composition
        id="TextOverlay-WordByWord"
        component={TextOverlay}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          text: "This is word by word animation",
          animation: "word_by_word",
          fontSize: 68,
          position: "center",
        }}
      />

      <Composition
        id="TextOverlay-Typewriter"
        component={TextOverlay}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          text: "Typewriter effect demo...",
          animation: "typewriter",
          fontSize: 56,
          position: "center",
        }}
      />

      <Composition
        id="TextOverlay-Tamil"
        component={TextOverlay}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          text: "வணக்கம் உலகம்!",
          animation: "slide_up",
          fontSize: 72,
          position: "center",
          useTamilFont: true,
        }}
      />

      {/* ── Outro Card ───────────────────────────────────────────────────── */}
      <Composition
        id="OutroCard-Preview"
        component={OutroCard}
        durationInFrames={150}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          brandName: "ReelNex",
          tagline: "AI-Powered Video Creation",
          socialHandles: [
            { platform: "instagram", handle: "@reelnex" },
            { platform: "youtube", handle: "ReelNex" },
            { platform: "twitter", handle: "@reelnex_ai" },
          ],
          ctaText: "Subscribe Now",
          accentColor: "#FFE500",
        }}
      />

      {/* ── Countdown Timer Variants ─────────────────────────────────────── */}
      <Composition
        id="CountdownTimer-Circle"
        component={() => (
          <AbsoluteFillWrapper>
            <CountdownTimer seconds={10} style="circle" position="center" size={160} />
          </AbsoluteFillWrapper>
        )}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
      />

      <Composition
        id="CountdownTimer-Flip"
        component={() => (
          <AbsoluteFillWrapper>
            <CountdownTimer seconds={10} style="flip" position="center" size={160} />
          </AbsoluteFillWrapper>
        )}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
      />

      <Composition
        id="CountdownTimer-Simple"
        component={() => (
          <AbsoluteFillWrapper>
            <CountdownTimer seconds={10} style="simple" position="center" size={160} />
          </AbsoluteFillWrapper>
        )}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
      />

      {/* ── Split Screen Preview ─────────────────────────────────────────── */}
      <Composition
        id="SplitScreen-Preview"
        component={() => (
          <SplitScreen
            leftContent={
              <div style={{ width: "100%", height: "100%", backgroundColor: "#1a1a2e", display: "flex", justifyContent: "center", alignItems: "center" }}>
                <span style={{ color: "#FFF", fontSize: 36, fontFamily: "Arial" }}>BEFORE</span>
              </div>
            }
            rightContent={
              <div style={{ width: "100%", height: "100%", backgroundColor: "#2e1a1a", display: "flex", justifyContent: "center", alignItems: "center" }}>
                <span style={{ color: "#FFF", fontSize: 36, fontFamily: "Arial" }}>AFTER</span>
              </div>
            }
            ratio="50/50"
            dividerStyle="gradient"
            dividerColor="#FFE500"
          />
        )}
        durationInFrames={90}
        fps={30}
        width={1080}
        height={1920}
      />

      {/* ── Progress Bar Preview ─────────────────────────────────────────── */}
      <Composition
        id="ProgressBar-Preview"
        component={() => (
          <AbsoluteFill style={{ backgroundColor: "#1a1a2e" }}>
            <ProgressBar position="top" color="#FFE500" height={6} rounded={true} />
            <ProgressBar position="bottom" color="#FF4444" height={4} rounded={true} />
          </AbsoluteFill>
        )}
        durationInFrames={150}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};

// ─── REGISTER & HMR ──────────────────────────────────────────────────────────
// HMR fix: Remotion stores the registered root on window.__remotion_registered.
// When webpack hot-reloads this file, dispose() clears that flag so registerRoot
// succeeds again without throwing "called more than once".
if (module.hot) {
  module.hot.dispose(() => {
    delete window.__remotion_registered;
  });
}

registerRoot(RemotionRoot);

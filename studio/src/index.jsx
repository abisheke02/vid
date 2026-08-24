import { Composition, registerRoot } from "remotion";
import { DanceVideoTemplate } from "./DanceVideoTemplate.jsx";
import { VIDEO_CONFIG } from "./video.config.js";

export const RemotionRoot = () => {
  // Computed inside the component so HMR config changes update duration live
  const totalDuration = Math.max(
    VIDEO_CONFIG.duration || 0,
    VIDEO_CONFIG.scenes.reduce((max, s) => Math.max(max, s.end), 0),
    (VIDEO_CONFIG.overlays || []).reduce((max, o) => Math.max(max, o.end), 0),
  );

  return (
    <Composition
      id="DanceVideoTemplate"
      component={DanceVideoTemplate}
      durationInFrames={Math.round(totalDuration * VIDEO_CONFIG.fps)}
      fps={VIDEO_CONFIG.fps}
      width={VIDEO_CONFIG.width}
      height={VIDEO_CONFIG.height}
    />
  );
};

// HMR fix: Remotion stores the registered root on window.__remotion_registered.
// When webpack hot-reloads this file, dispose() clears that flag so registerRoot
// succeeds again without throwing "called more than once".
if (module.hot) {
  module.hot.dispose(() => {
    delete window.__remotion_registered;
  });
}

registerRoot(RemotionRoot);

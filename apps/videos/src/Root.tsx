import "./index.css";
import { Composition, Folder } from "remotion";
import { DURATION, FPS } from "./launch/timeline";
import { LaunchFilm, calculateLaunchFilmMetadata } from "./film/LaunchFilm";
import filmModes from "./film/modes.json";
import film from "./film/shots.json";
import {
  OG_DURATION,
  OG_FPS,
  OG_HEIGHT,
  OG_WIDTH,
  OgVideo,
} from "./og/OgVideo";

/**
 * Every MotionVideo film, one folder per video in Studio. A new video (a
 * product update, a feature film) lives in its own `src/<video>/` directory
 * and registers its composition here.
 */
export const RemotionRoot = () => (
  <>
    <Folder name="film">
      <Composition
        id="LaunchFilmPreview"
        component={LaunchFilm}
        durationInFrames={film.duration * filmModes.preview.fps}
        fps={filmModes.preview.fps}
        width={filmModes.preview.width}
        height={filmModes.preview.height}
        defaultProps={{ mode: "preview" as const, samples: filmModes.preview.samples, capture: null }}
        calculateMetadata={calculateLaunchFilmMetadata}
      />
      <Composition
        id="LaunchFilm"
        component={LaunchFilm}
        durationInFrames={film.duration * filmModes.final.fps}
        fps={filmModes.final.fps}
        width={filmModes.final.width}
        height={filmModes.final.height}
        defaultProps={{ mode: "final" as const, samples: filmModes.final.samples, capture: null }}
        calculateMetadata={calculateLaunchFilmMetadata}
      />
    </Folder>
    {/* The original film loads remote fonts; don't load them for other compositions. */}
    <Folder name="launch">
      <Composition
        id="MotionVideoLaunch"
        lazyComponent={async () => {
          const { MotionVideoLaunch } = await import("./launch/MotionVideoLaunch");
          return { default: MotionVideoLaunch };
        }}
        durationInFrames={DURATION}
        fps={FPS}
        width={1280}
        height={720}
      />
    </Folder>
    <Folder name="og">
      <Composition
        id="OgVideo"
        component={OgVideo}
        durationInFrames={OG_DURATION}
        fps={OG_FPS}
        width={OG_WIDTH}
        height={OG_HEIGHT}
      />
    </Folder>
  </>
);

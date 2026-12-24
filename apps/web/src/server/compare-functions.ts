import { createServerFn } from "@tanstack/react-start";

import { LAUNCH_VIDEOS_LIVE } from "@/constants/launch-videos";
import catalog from "@/data/motion-catalog.json";
import type { MotionVideoFacts } from "@/lib/compare";
import { LAUNCH_FILMS } from "@/lib/launch-catalog";
import { MOVE_FAMILIES } from "@/lib/move-families";
import { MOVES } from "@/lib/moves";
import { PROMPT_TEMPLATES } from "@/lib/prompt-templates";

// Server-only: MotionVideo's side of the comparison pages, counted from the
// site's own data so the browser never loads the catalog or Moves to get it.
export const getMotionVideoFacts = createServerFn({ method: "GET" }).handler(
  (): MotionVideoFacts => ({
    videos: catalog.videos.length,
    promptedVideos: catalog.videos.filter((video) => video.prompt).length,
    moves: MOVES.length,
    moveFamilies: MOVE_FAMILIES.length,
    templates: PROMPT_TEMPLATES.length,
    launchFilms: LAUNCH_VIDEOS_LIVE ? LAUNCH_FILMS.length : null,
  })
);

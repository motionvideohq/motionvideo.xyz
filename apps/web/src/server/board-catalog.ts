import { launchFilmPath, videoPath } from "@/constants/routes";
import catalog from "@/data/motion-catalog.json";
import type { BoardItemKind, BoardItemView } from "@/lib/board-items";
import { findBookmarkItem } from "@/lib/bookmark-catalog";
import type { DirectoryKind } from "@/lib/directories";
import { findLaunchFilm, findLaunchScene } from "@/lib/launch-catalog";
import type { MotionVideo } from "@/lib/motion-catalog";
import { findMove, movePath } from "@/lib/moves";
import { findPromptTemplate, templatePath } from "@/lib/prompt-templates";

// Server-only: resolves board items against every static catalog (the
// gallery catalog alone is ~1 MB), so board pages receive display-ready rows
// instead of shipping the catalogs to the browser.

const VIDEOS = new Map<string, MotionVideo>(
  catalog.videos.map((video): [string, MotionVideo] => [video.slug, video])
);

/** The first of `slugs` still in the gallery: a move's or template's cover. */
const firstVideo = (slugs: readonly string[]) => {
  for (const slug of slugs) {
    const video = VIDEOS.get(slug);
    if (video) {
      return video;
    }
  }
  return null;
};

type ItemDisplay = Omit<BoardItemView, "kind" | "id" | "note">;

const directoryEntry = (
  kind: DirectoryKind,
  id: string
): ItemDisplay | null => {
  const item = findBookmarkItem(kind, id);
  if (!item || item.kind === "video") {
    return null;
  }
  return {
    title: item.entry.name,
    subtitle: item.entry.category,
    href: item.entry.url,
    external: true,
    poster: item.entry.cover,
    preview: null,
  };
};

// How each kind of item is shown; `null` once its catalog dropped it.
const DISPLAY: Record<BoardItemKind, (id: string) => ItemDisplay | null> = {
  video: (id) => {
    const video = VIDEOS.get(id);
    return video
      ? {
          title: video.title,
          subtitle: `@${video.handle}`,
          href: videoPath(video.slug),
          external: false,
          poster: video.poster,
          preview: video.preview,
        }
      : null;
  },
  tool: (id) => directoryEntry("tool", id),
  studio: (id) => directoryEntry("studio", id),
  skill: (id) => directoryEntry("skill", id),
  extra: (id) => directoryEntry("extra", id),
  move: (id) => {
    const move = findMove(id);
    if (!move) {
      return null;
    }
    const video = firstVideo(move.examples);
    return {
      title: move.name,
      subtitle: move.summary,
      href: movePath(move),
      external: false,
      poster: video?.poster ?? null,
      preview: video?.preview ?? null,
    };
  },
  template: (id) => {
    const template = findPromptTemplate(id);
    if (!template) {
      return null;
    }
    const video = firstVideo(template.examples);
    return {
      title: template.name,
      subtitle: template.summary,
      href: templatePath(template),
      external: false,
      poster: video?.poster ?? null,
      preview: video?.preview ?? null,
    };
  },
  "launch-film": (id) => {
    const film = findLaunchFilm(id);
    return film
      ? {
          title: film.title,
          subtitle: film.brand,
          href: launchFilmPath(film.slug),
          external: false,
          poster: film.poster,
          preview: film.preview,
        }
      : null;
  },
  "launch-scene": (id) => {
    const scene = findLaunchScene(id);
    const film = scene && findLaunchFilm(scene.filmSlug);
    return scene && film
      ? {
          title: scene.title,
          subtitle: film.title,
          href: launchFilmPath(film.slug, scene.slug),
          external: false,
          poster: scene.poster,
          preview: null,
        }
      : null;
  },
};

/** Whether a catalog still has this item. */
export const isBoardItem = (kind: BoardItemKind, id: string) =>
  DISPLAY[kind](id) !== null;

/** A board item ready to show; `null` once its catalog dropped it. */
export const resolveBoardItem = (
  kind: BoardItemKind,
  id: string,
  note: string | null
): BoardItemView | null => {
  const shown = DISPLAY[kind](id);
  return shown && { kind, id, note, ...shown };
};

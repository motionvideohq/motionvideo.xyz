import catalog from "@/data/motion-catalog.json";
import { DIRECTORY_ENTRIES } from "@/lib/directories";
import type { DirectoryEntry, DirectoryKind } from "@/lib/directories";
import type { MotionVideo } from "@/lib/motion-catalog";

// Gallery videos and directory entries by id, for featured submissions and
// board items (src/server/board-catalog.ts covers the other board kinds).
// Kept apart from board-items.ts so the bookmark store and buttons, which
// load on every page, don't pull the gallery catalog into the shared bundle.

export type BookmarkItem =
  | { kind: "video"; video: MotionVideo }
  | { kind: DirectoryKind; entry: DirectoryEntry };

const videos = new Map<string, MotionVideo>(
  catalog.videos.map((video) => [video.slug, video])
);

const byId = (list: DirectoryEntry[]) =>
  new Map(list.map((entry) => [entry.id, entry]));

const entries: Record<DirectoryKind, Map<string, DirectoryEntry>> = {
  tool: byId(DIRECTORY_ENTRIES.tool),
  studio: byId(DIRECTORY_ENTRIES.studio),
  skill: byId(DIRECTORY_ENTRIES.skill),
  extra: byId(DIRECTORY_ENTRIES.extra),
};

/** Gallery videos and directory entries: the kinds `findBookmarkItem` looks up. */
export const isBookmarkItemKind = (
  kind: string
): kind is BookmarkItem["kind"] => kind === "video" || kind in entries;

/** The catalog item a bookmark points at; `undefined` once it is removed. */
export const findBookmarkItem = (
  kind: BookmarkItem["kind"],
  id: string
): BookmarkItem | undefined => {
  if (kind === "video") {
    const video = videos.get(id);
    return video && { kind, video };
  }
  const entry = entries[kind].get(id);
  return entry && { kind, entry };
};

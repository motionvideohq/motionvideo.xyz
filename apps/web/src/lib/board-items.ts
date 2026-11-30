import type { DirectoryKind } from "@/lib/directories";

// What a board can hold: anything from the static catalogs. Gallery videos
// (src/data/motion-catalog.json), directory entries (src/lib/directories.ts),
// moves (src/data/moves.json), prompt templates (src/lib/prompt-templates.ts)
// and launch films and scenes (src/data/launch-videos.json). Matches the
// `kind` column in src/server/db/board-schema.ts.
export const BOARD_ITEM_KINDS = [
  "video",
  "tool",
  "studio",
  "skill",
  "extra",
  "move",
  "template",
  "launch-film",
  "launch-scene",
] as const satisfies readonly (
  | "video"
  | DirectoryKind
  | "move"
  | "template"
  | "launch-film"
  | "launch-scene"
)[];

export type BoardItemKind = (typeof BOARD_ITEM_KINDS)[number];

/** What a board is collecting references for; optional. */
export const RELEASE_TYPES = [
  "launch",
  "feature",
  "changelog",
  "teaser",
  "funding",
  "hiring",
  "event",
] as const;

export type ReleaseType = (typeof RELEASE_TYPES)[number];

/**
 * The default board's stored name. Shown translated until its owner renames
 * it (see `boardName` in src/components/board-picker.tsx).
 */
export const DEFAULT_BOARD_NAME = "Saved";

export const BOARD_NAME_MAX = 80;
export const BOARD_DESCRIPTION_MAX = 500;
export const BOARD_NOTE_MAX = 500;
/** Items per board; keeps reorder writes and board pages bounded. */
export const BOARD_ITEMS_MAX = 500;
export const BOARDS_MAX = 100;

/** A saved item: a catalog id within its kind. */
export interface BoardItemRef {
  kind: BoardItemKind;
  /** Video slug, directory entry id, move slug, template id, film slug or scene id. */
  id: string;
}

// Ids are only unique within a kind, so keys carry both.
export const boardItemKey = (kind: BoardItemKind, id: string) =>
  `${kind}:${id}`;

/** A board as the bookmark picker lists it. */
export interface BoardOption {
  id: string;
  name: string;
  /** The "Saved" board the bookmark button saves to. */
  isDefault: boolean;
}

/** One item as a board page shows it, resolved from the catalogs on the server. */
export interface BoardItemView extends BoardItemRef {
  title: string;
  /** Creator, brand, family or category: one short line. */
  subtitle: string;
  /** App path (add the locale) or, for directory entries, an external URL. */
  href: string;
  external: boolean;
  poster: string | null;
  /** Silent loop, when the item has one. */
  preview: string | null;
  note: string | null;
}

export interface BoardSummary extends BoardOption {
  releaseType: ReleaseType | null;
  description: string | null;
  isShared: boolean;
  itemCount: number;
  /** Posters of the first items, for the cover mosaic. */
  covers: string[];
  updatedAt: number;
}

export interface BoardDetail extends Omit<
  BoardSummary,
  "covers" | "itemCount"
> {
  items: BoardItemView[];
  /** The signed-in viewer owns the board (else they read a shared link). */
  owner: boolean;
}

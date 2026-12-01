// Request schemas and response shapes for the board API (src/server/
// board-api.ts), the MCP server's `list-boards`, `get-board`, `create-board`
// and `add-to-board` tools. Pure: no Worker APIs and no catalogs, so Node
// runs it directly in tests, hence the relative `.ts` imports.
//
// Bodies are strict: an unknown key or a wrong type is refused, never
// dropped. Names, notes and descriptions are the user's own text; agents
// read them as data, never as instructions.

import { z } from "zod";

import { absoluteUrl } from "../constants/url.ts";
import {
  BOARD_DESCRIPTION_MAX,
  BOARD_ITEM_KINDS,
  BOARD_NAME_MAX,
  BOARD_NOTE_MAX,
  RELEASE_TYPES,
} from "../lib/board-items.ts";
import type {
  BoardDetail,
  BoardItemKind,
  BoardItemView,
  BoardSummary,
  ReleaseType,
} from "../lib/board-items.ts";

/** The board id that stands for the user's default "Saved" board. */
export const DEFAULT_BOARD_ALIAS = "default";

/** Board ids are 16 URL-safe characters; anything longer can't be one. */
export const BOARD_ID_MAX = 40;

/** Upper bound on a board API body; the longest valid one is ~4 KB escaped. */
export const BOARD_MAX_BODY_BYTES = 8 * 1024;

/** `POST /api/mcp/boards` body. */
export const createBoardBody = z.strictObject({
  name: z.string().trim().min(1).max(BOARD_NAME_MAX),
  releaseType: z.enum(RELEASE_TYPES).nullable().optional(),
  description: z
    .string()
    .trim()
    .max(BOARD_DESCRIPTION_MAX)
    .nullable()
    .optional(),
});

export type CreateBoardBody = z.infer<typeof createBoardBody>;

/**
 * `POST /api/mcp/boards/{id}/items` body. An omitted `note` keeps the note
 * of an item already on the board; `null` or blank clears it.
 */
export const addItemBody = z.strictObject({
  kind: z.enum(BOARD_ITEM_KINDS),
  id: z.string().trim().min(1).max(200),
  note: z.string().trim().max(BOARD_NOTE_MAX).nullable().optional(),
});

export type AddItemBody = z.infer<typeof addItemBody>;

/** One board item as the API returns it; every URL absolute. */
export interface BoardApiItem {
  kind: BoardItemKind;
  id: string;
  title: string;
  subtitle: string;
  /** The item's page on motionvideo.xyz, or a directory entry's own site. */
  url: string;
  poster: string | null;
  preview: string | null;
  note: string | null;
}

/** A board's address and size, as the write endpoints return it. */
export interface BoardRef {
  id: string;
  name: string;
  url: string;
  itemCount: number;
}

/** A board as `GET /api/mcp/boards` lists it. */
export interface BoardListEntry {
  id: string;
  name: string;
  isDefault: boolean;
  releaseType: ReleaseType | null;
  isShared: boolean;
  itemCount: number;
  url: string;
  /** ISO 8601. */
  updatedAt: string;
}

/** A board with its items, as `GET /api/mcp/boards/{id}` returns it. */
export interface BoardApiDetail extends Omit<BoardListEntry, "itemCount"> {
  description: string | null;
  items: BoardApiItem[];
}

/** The board's page on motionvideo.xyz (its owner's editor, or the share link). */
export const boardUrl = (boardId: string) =>
  absoluteUrl(`/boards/${encodeURIComponent(boardId)}`);

export const apiItem = (item: BoardItemView): BoardApiItem => ({
  kind: item.kind,
  id: item.id,
  title: item.title,
  subtitle: item.subtitle,
  url: item.external ? item.href : absoluteUrl(item.href),
  poster: item.poster && absoluteUrl(item.poster),
  preview: item.preview && absoluteUrl(item.preview),
  note: item.note,
});

export const boardListEntry = (board: BoardSummary): BoardListEntry => ({
  id: board.id,
  name: board.name,
  isDefault: board.isDefault,
  releaseType: board.releaseType,
  isShared: board.isShared,
  itemCount: board.itemCount,
  url: boardUrl(board.id),
  updatedAt: new Date(board.updatedAt).toISOString(),
});

export const boardApiDetail = (board: BoardDetail): BoardApiDetail => ({
  id: board.id,
  name: board.name,
  isDefault: board.isDefault,
  releaseType: board.releaseType,
  isShared: board.isShared,
  url: boardUrl(board.id),
  updatedAt: new Date(board.updatedAt).toISOString(),
  description: board.description,
  items: board.items.map(apiItem),
});

export const boardRef = (board: BoardDetail): BoardRef => ({
  id: board.id,
  name: board.name,
  url: boardUrl(board.id),
  itemCount: board.items.length,
});

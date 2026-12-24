import { env } from "cloudflare:workers";
import { and, asc, count, eq, max, min, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import {
  BOARDS_MAX,
  BOARD_ITEMS_MAX,
  DEFAULT_BOARD_NAME,
  boardItemKey,
} from "@/lib/board-items";
import type {
  BoardDetail,
  BoardItemRef,
  BoardOption,
  BoardSummary,
  ReleaseType,
} from "@/lib/board-items";

import { isBoardItem, resolveBoardItem } from "./board-catalog";
import { boardItems, boards } from "./db/board-schema";

// Server-only board storage shared by the board server functions, the MCP
// bookmarks route and other features that file items into boards (the taste
// session). Ownership is checked here; callers pass the signed-in user's id.

const database = () => drizzle(env.DB);

/** Covers per board on the boards page. */
const COVERS = 4;
// D1 binds at most 100 parameters per statement; an item row binds 6.
const INSERT_CHUNK = 16;

/** 16 URL-safe characters (96 random bits): a board id doubles as its share link. */
const newBoardId = () =>
  btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(12))))
    .replaceAll("+", "-")
    .replaceAll("/", "_");

export type BoardRow = typeof boards.$inferSelect;

/** One of `userId`'s boards; `undefined` if it is missing or someone else's. */
export const ownedBoard = (userId: string, boardId: string) =>
  database()
    .select()
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.userId, userId)))
    .get();

/** `ownedBoard`, throwing for a board the user cannot write to. */
export const requireOwnedBoard = async (userId: string, boardId: string) => {
  const board = await ownedBoard(userId, boardId);
  if (!board) {
    throw new Error("Board not found");
  }
  return board;
};

export const touchBoard = (boardId: string) =>
  database()
    .update(boards)
    .set({ updatedAt: new Date() })
    .where(eq(boards.id, boardId));

const defaultBoardId = async (userId: string) => {
  const row = await database()
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.userId, userId), eq(boards.isDefault, true)))
    .get();
  return row?.id;
};

/**
 * The id of `userId`'s default "Saved" board, creating it (first in order)
 * if they have none yet. Safe to race: a unique index allows one per user.
 */
export const ensureDefaultBoard = async (userId: string): Promise<string> => {
  const existing = await defaultBoardId(userId);
  if (existing) {
    return existing;
  }
  const db = database();
  const first = await db
    .select({ position: min(boards.position) })
    .from(boards)
    .where(eq(boards.userId, userId))
    .get();
  const now = new Date();
  await db
    .insert(boards)
    .values({
      id: newBoardId(),
      userId,
      name: DEFAULT_BOARD_NAME,
      isDefault: true,
      position: (first?.position ?? 1) - 1,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .run();
  const created = await defaultBoardId(userId);
  if (!created) {
    throw new Error("Could not create the default board");
  }
  return created;
};

export interface NewBoard {
  name: string;
  releaseType?: ReleaseType | null;
  description?: string | null;
}

/** Thrown by `createBoardRow` when the user already has `BOARDS_MAX` boards. */
export class BoardLimitError extends Error {
  constructor() {
    super("Too many boards");
    this.name = "BoardLimitError";
  }
}

/**
 * Creates a board at the end of `userId`'s boards; returns its id. Throws
 * `BoardLimitError` at the per-user board limit.
 */
export const createBoardRow = async (
  userId: string,
  board: NewBoard
): Promise<string> => {
  const db = database();
  const stats = await db
    .select({ boards: count(), last: max(boards.position) })
    .from(boards)
    .where(eq(boards.userId, userId))
    .get();
  if ((stats?.boards ?? 0) >= BOARDS_MAX) {
    throw new BoardLimitError();
  }
  const id = newBoardId();
  const now = new Date();
  await db
    .insert(boards)
    .values({
      id,
      userId,
      name: board.name.trim(),
      releaseType: board.releaseType ?? null,
      description: board.description?.trim() || null,
      position: (stats?.last ?? -1) + 1,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
};

export interface BoardItemInput extends BoardItemRef {
  note?: string | null;
}

/**
 * One of the user's boards by id (`{ boardId }`), or by name (`{ name,
 * releaseType?, description? }`), created when they have no board with that
 * name.
 */
export type BoardTarget = { boardId: string } | NewBoard;

/**
 * Files catalog items into one of `userId`'s boards, ahead of its current
 * items and in the given order. A `{ boardId }` target must be theirs.
 * Items a catalog no longer has, duplicates, items already on the board,
 * and items over the board's limit are skipped. Returns the board's id and
 * how many items were added.
 */
export const addItemsToBoard = async (
  userId: string,
  target: BoardTarget,
  items: readonly BoardItemInput[]
): Promise<{ boardId: string; added: number }> => {
  const db = database();
  let boardId: string;
  if ("boardId" in target) {
    const board = await requireOwnedBoard(userId, target.boardId);
    boardId = board.id;
  } else {
    const name = target.name.trim();
    const existing = await db
      .select({ id: boards.id })
      .from(boards)
      .where(and(eq(boards.userId, userId), eq(boards.name, name)))
      .orderBy(asc(boards.position))
      .get();
    boardId =
      existing?.id ?? (await createBoardRow(userId, { ...target, name }));
  }

  const current = await db
    .select({ kind: boardItems.kind, id: boardItems.itemId })
    .from(boardItems)
    .where(eq(boardItems.boardId, boardId))
    .all();
  const seen = new Set(current.map(({ kind, id }) => boardItemKey(kind, id)));
  const fresh = items
    .filter((item) => {
      const key = boardItemKey(item.kind, item.id);
      if (seen.has(key) || !isBoardItem(item.kind, item.id)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, Math.max(0, BOARD_ITEMS_MAX - current.length));
  if (fresh.length === 0) {
    return { boardId, added: 0 };
  }

  const first = await db
    .select({ position: min(boardItems.position) })
    .from(boardItems)
    .where(eq(boardItems.boardId, boardId))
    .get();
  const start = (first?.position ?? fresh.length) - fresh.length;
  const now = new Date();
  const rows = fresh.map((item, index) => ({
    boardId,
    kind: item.kind,
    itemId: item.id,
    note: item.note?.trim() || null,
    position: start + index,
    createdAt: now,
  }));
  const inserts = [];
  for (let index = 0; index < rows.length; index += INSERT_CHUNK) {
    inserts.push(
      db
        .insert(boardItems)
        .values(rows.slice(index, index + INSERT_CHUNK))
        .onConflictDoNothing()
    );
  }
  await db.batch([touchBoard(boardId), ...inserts]);
  return { boardId, added: fresh.length };
};

/** The position ahead of a board's first item, for an item moved or saved to its top. */
export const topPosition = async (boardId: string) => {
  const first = await database()
    .select({ position: min(boardItems.position) })
    .from(boardItems)
    .where(eq(boardItems.boardId, boardId))
    .get();
  return (first?.position ?? 1) - 1;
};

/**
 * Sets or clears (`null` or blank) the note on one of a board's items and
 * touches the board. The caller checks the board is the user's.
 */
export const setItemNote = async (
  boardId: string,
  item: BoardItemRef,
  note: string | null
) => {
  const db = database();
  await db.batch([
    db
      .update(boardItems)
      .set({ note: note?.trim() || null })
      .where(
        and(
          eq(boardItems.boardId, boardId),
          eq(boardItems.kind, item.kind),
          eq(boardItems.itemId, item.id)
        )
      ),
    touchBoard(boardId),
  ]);
};

const userBoards = (userId: string) =>
  database()
    .select()
    .from(boards)
    .where(eq(boards.userId, userId))
    .orderBy(asc(boards.position), asc(boards.createdAt))
    .all();

// Every item on the user's boards, in board order; one query for all boards.
const userItems = (userId: string) =>
  database()
    .select({
      boardId: boardItems.boardId,
      kind: boardItems.kind,
      id: boardItems.itemId,
    })
    .from(boardItems)
    .innerJoin(boards, eq(boards.id, boardItems.boardId))
    .where(eq(boards.userId, userId))
    .orderBy(asc(boardItems.position), asc(boardItems.createdAt))
    .all();

const toOption = (board: BoardRow): BoardOption => ({
  id: board.id,
  name: board.name,
  isDefault: board.isDefault,
});

/** `userId`'s boards with counts and cover posters, default board included. */
export const listBoardSummaries = async (
  userId: string
): Promise<BoardSummary[]> => {
  await ensureDefaultBoard(userId);
  const [rows, items] = await Promise.all([
    userBoards(userId),
    userItems(userId),
  ]);
  const stats = new Map<string, { count: number; covers: string[] }>();
  for (const item of items) {
    const shown = resolveBoardItem(item.kind, item.id, null);
    if (!shown) {
      continue;
    }
    const entry = stats.get(item.boardId) ?? { count: 0, covers: [] };
    entry.count += 1;
    if (shown.poster && entry.covers.length < COVERS) {
      entry.covers.push(shown.poster);
    }
    stats.set(item.boardId, entry);
  }
  return rows.map((board) => ({
    ...toOption(board),
    releaseType: board.releaseType,
    description: board.description,
    isShared: board.isShared,
    itemCount: stats.get(board.id)?.count ?? 0,
    covers: stats.get(board.id)?.covers ?? [],
    updatedAt: board.updatedAt.getTime(),
  }));
};

export interface SavedState {
  boards: BoardOption[];
  /** Every saved item and the boards it is on. */
  items: (BoardItemRef & { boardIds: string[] })[];
}

/** What the bookmark buttons need: the boards and which items are on them. */
export const loadSavedState = async (userId: string): Promise<SavedState> => {
  await ensureDefaultBoard(userId);
  const [rows, items] = await Promise.all([
    userBoards(userId),
    userItems(userId),
  ]);
  const byKey = new Map<string, BoardItemRef & { boardIds: string[] }>();
  for (const { boardId, kind, id } of items) {
    const key = boardItemKey(kind, id);
    const entry = byKey.get(key) ?? { kind, id, boardIds: [] };
    entry.boardIds.push(boardId);
    byKey.set(key, entry);
  }
  return { boards: rows.map(toOption), items: [...byKey.values()] };
};

/** The items on `userId`'s default board, in board order, for the MCP API. */
export const defaultBoardItems = async (userId: string) => {
  const boardId = await defaultBoardId(userId);
  if (!boardId) {
    return [];
  }
  return database()
    .select({ kind: boardItems.kind, id: boardItems.itemId })
    .from(boardItems)
    .where(eq(boardItems.boardId, boardId))
    .orderBy(asc(boardItems.position), asc(boardItems.createdAt))
    .all();
};

/**
 * A board for its owner, or for anyone while it is shared; `null` otherwise,
 * so private boards and missing ones look the same.
 */
export const loadBoardDetail = async (
  boardId: string,
  viewerId: string | null
): Promise<BoardDetail | null> => {
  const db = database();
  const board = await db
    .select()
    .from(boards)
    .where(eq(boards.id, boardId))
    .get();
  const owner = board !== undefined && board.userId === viewerId;
  if (!board || (!owner && !board.isShared)) {
    return null;
  }
  const rows = await db
    .select({
      kind: boardItems.kind,
      id: boardItems.itemId,
      note: boardItems.note,
    })
    .from(boardItems)
    .where(eq(boardItems.boardId, boardId))
    .orderBy(asc(boardItems.position), asc(boardItems.createdAt))
    .all();
  return {
    ...toOption(board),
    releaseType: board.releaseType,
    description: board.description,
    isShared: board.isShared,
    updatedAt: board.updatedAt.getTime(),
    owner,
    items: rows.flatMap(({ kind, id, note }) => {
      const item = resolveBoardItem(kind, id, note);
      return item ? [item] : [];
    }),
  };
};

/**
 * Sets each listed item's position to its index in `keys` (`boardItemKey`s)
 * in one statement; unlisted items keep theirs.
 */
export const reorderItemsSql = (boardId: string, keys: readonly string[]) =>
  database().run(
    sql`UPDATE board_items SET position = j.key FROM json_each(${JSON.stringify(keys)}) AS j WHERE board_items.board_id = ${boardId} AND j.value = board_items.kind || ':' || board_items.item_id`
  );

/** Sets each listed board's position to its index in `ids`, for `userId` only. */
export const reorderBoardsSql = (userId: string, ids: readonly string[]) =>
  database().run(
    sql`UPDATE boards SET position = j.key FROM json_each(${JSON.stringify(ids)}) AS j WHERE boards.user_id = ${userId} AND boards.id = j.value`
  );

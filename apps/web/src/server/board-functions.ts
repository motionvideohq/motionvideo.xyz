import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";

import {
  BOARDS_MAX,
  BOARD_DESCRIPTION_MAX,
  BOARD_ITEMS_MAX,
  BOARD_ITEM_KINDS,
  BOARD_NAME_MAX,
  BOARD_NOTE_MAX,
  RELEASE_TYPES,
} from "@/lib/board-items";
import type { BoardDetail, BoardOption, BoardSummary } from "@/lib/board-items";

import { getCurrentSession } from "./auth";
import { isBoardItem } from "./board-catalog";
import {
  addItemsToBoard,
  createBoardRow,
  ensureDefaultBoard,
  listBoardSummaries,
  loadBoardDetail,
  loadSavedState,
  reorderBoardsSql,
  reorderItemsSql,
  requireOwnedBoard,
  topPosition,
  touchBoard,
} from "./boards";
import type { SavedState } from "./boards";
import { boardItems, boards } from "./db/board-schema";

const boardId = z.string().min(1).max(40);
const itemRef = {
  kind: z.enum(BOARD_ITEM_KINDS),
  id: z.string().min(1).max(200),
};
const name = z.string().trim().min(1).max(BOARD_NAME_MAX);
const description = z.string().trim().max(BOARD_DESCRIPTION_MAX).nullable();
const releaseType = z.enum(RELEASE_TYPES).nullable();

const requireUserId = async () => {
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return session.user.id;
};

/** The signed-in user's boards, default "Saved" first; `null` when signed out. */
export const getBoards = createServerFn({ method: "GET" }).handler(
  async (): Promise<BoardSummary[] | null> => {
    const session = await getCurrentSession();
    return session ? listBoardSummaries(session.user.id) : null;
  }
);

/**
 * One board with its items, for its owner or, while it is shared, for
 * anyone (signed out included); `null` for private and missing boards.
 */
export const getBoard = createServerFn({ method: "GET" })
  .validator(z.object({ id: boardId }))
  .handler(async ({ data }): Promise<BoardDetail | null> => {
    const session = await getCurrentSession();
    return loadBoardDetail(data.id, session?.user.id ?? null);
  });

/** The bookmark buttons' state: boards and which items are on them. */
export const getSavedState = createServerFn({ method: "GET" }).handler(
  async (): Promise<SavedState | null> => {
    const session = await getCurrentSession();
    return session ? loadSavedState(session.user.id) : null;
  }
);

/** Creates a board, optionally with first items (the picker's "New board"). */
export const createBoard = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name,
      releaseType: releaseType.optional(),
      description: description.optional(),
      items: z.array(z.object(itemRef)).max(BOARD_ITEMS_MAX).optional(),
    })
  )
  .handler(async ({ data }): Promise<BoardOption> => {
    const userId = await requireUserId();
    // The default board exists first, so it keeps its place ahead of this one.
    await ensureDefaultBoard(userId);
    const id = await createBoardRow(userId, data);
    if (data.items?.length) {
      await addItemsToBoard(userId, { boardId: id }, data.items);
    }
    return { id, name: data.name, isDefault: false };
  });

/** Renames a board or changes its release type or description. */
export const updateBoard = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: boardId,
      name: name.optional(),
      releaseType: releaseType.optional(),
      description: description.optional(),
    })
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    await requireOwnedBoard(userId, data.id);
    await drizzle(env.DB)
      .update(boards)
      .set({
        name: data.name,
        releaseType: data.releaseType,
        description:
          data.description === undefined ? undefined : data.description || null,
        updatedAt: new Date(),
      })
      .where(eq(boards.id, data.id))
      .run();
    return { ok: true };
  });

/** Deletes a board and its items. The default board stays. */
export const deleteBoard = createServerFn({ method: "POST" })
  .validator(z.object({ id: boardId }))
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    const board = await requireOwnedBoard(userId, data.id);
    if (board.isDefault) {
      throw new Error("The default board cannot be deleted");
    }
    await drizzle(env.DB).delete(boards).where(eq(boards.id, data.id)).run();
    return { ok: true };
  });

/** Turns a board's share link on or off. */
export const setBoardShared = createServerFn({ method: "POST" })
  .validator(z.object({ id: boardId, shared: z.boolean() }))
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    await requireOwnedBoard(userId, data.id);
    await drizzle(env.DB)
      .update(boards)
      .set({ isShared: data.shared, updatedAt: new Date() })
      .where(eq(boards.id, data.id))
      .run();
    return { shared: data.shared };
  });

/** Orders the signed-in user's boards as listed. */
export const reorderBoards = createServerFn({ method: "POST" })
  .validator(z.object({ ids: z.array(boardId).max(BOARDS_MAX) }))
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    await reorderBoardsSql(userId, data.ids);
    return { ok: true };
  });

/**
 * Saves or removes one item on a board: the default "Saved" board (created
 * if needed) unless `boardId` picks another. Idempotent, so retries are safe.
 * Saved items go to the top of the board.
 */
export const setBoardItem = createServerFn({ method: "POST" })
  .validator(
    z.object({ ...itemRef, boardId: boardId.optional(), saved: z.boolean() })
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    let target: string;
    if (data.boardId) {
      const board = await requireOwnedBoard(userId, data.boardId);
      target = board.id;
    } else {
      target = await ensureDefaultBoard(userId);
    }
    if (data.saved) {
      if (!isBoardItem(data.kind, data.id)) {
        throw new Error("Unknown item");
      }
      await addItemsToBoard(userId, { boardId: target }, [
        { kind: data.kind, id: data.id },
      ]);
    } else {
      const db = drizzle(env.DB);
      await db.batch([
        db
          .delete(boardItems)
          .where(
            and(
              eq(boardItems.boardId, target),
              eq(boardItems.kind, data.kind),
              eq(boardItems.itemId, data.id)
            )
          ),
        touchBoard(target),
      ]);
    }
    return { boardId: target, saved: data.saved };
  });

/** Orders a board's items as listed (`boardItemKey`s). */
export const reorderBoardItems = createServerFn({ method: "POST" })
  .validator(
    z.object({
      boardId,
      keys: z.array(z.string().max(220)).max(BOARD_ITEMS_MAX),
    })
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    await requireOwnedBoard(userId, data.boardId);
    await reorderItemsSql(data.boardId, data.keys);
    await touchBoard(data.boardId).run();
    return { ok: true };
  });

/** Moves an item, with its note, to the top of another of the user's boards. */
export const moveBoardItem = createServerFn({ method: "POST" })
  .validator(z.object({ ...itemRef, fromBoardId: boardId, toBoardId: boardId }))
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    if (data.fromBoardId === data.toBoardId) {
      return { ok: true };
    }
    await Promise.all([
      requireOwnedBoard(userId, data.fromBoardId),
      requireOwnedBoard(userId, data.toBoardId),
    ]);
    const db = drizzle(env.DB);
    const where = and(
      eq(boardItems.boardId, data.fromBoardId),
      eq(boardItems.kind, data.kind),
      eq(boardItems.itemId, data.id)
    );
    const row = await db.select().from(boardItems).where(where).get();
    if (!row) {
      return { ok: true };
    }
    await db.batch([
      // Already on the target board: it just leaves the source.
      db
        .insert(boardItems)
        .values({
          ...row,
          boardId: data.toBoardId,
          position: await topPosition(data.toBoardId),
          createdAt: new Date(),
        })
        .onConflictDoNothing(),
      db.delete(boardItems).where(where),
      touchBoard(data.fromBoardId),
      touchBoard(data.toBoardId),
    ]);
    return { ok: true };
  });

/** Sets or clears the note on one of a board's items. */
export const setBoardItemNote = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ...itemRef,
      boardId,
      note: z.string().trim().max(BOARD_NOTE_MAX).nullable(),
    })
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId();
    await requireOwnedBoard(userId, data.boardId);
    const db = drizzle(env.DB);
    await db.batch([
      db
        .update(boardItems)
        .set({ note: data.note || null })
        .where(
          and(
            eq(boardItems.boardId, data.boardId),
            eq(boardItems.kind, data.kind),
            eq(boardItems.itemId, data.id)
          )
        ),
      touchBoard(data.boardId),
    ]);
    return { note: data.note || null };
  });

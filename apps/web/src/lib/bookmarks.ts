import { useSyncExternalStore } from "react";

import { boardItemKey } from "@/lib/board-items";
import type { BoardItemKind, BoardOption } from "@/lib/board-items";
import {
  createBoard,
  getSavedState,
  setBoardItem,
} from "@/server/board-functions";

// One shared store for every bookmark button on the page: the signed-in
// user's boards and which items are on them, updated optimistically and
// reconciled with the server. The button saves to the default "Saved" board;
// its picker files the item on any board.

/** Stands for the default board until the list (and its id) arrives. */
const DEFAULT_BOARD = "";

type Saved = ReadonlyMap<string, ReadonlySet<string>>;

interface BookmarkState {
  /** Whose boards these are; `null` while signed out. */
  userId: string | null;
  /** The user's boards in their order, default first. */
  boards: readonly BoardOption[];
  /** Board ids holding each saved item, by `boardItemKey`. */
  saved: Saved;
  /** The server state has arrived for `userId`. */
  loaded: boolean;
}

const SIGNED_OUT: BookmarkState = {
  userId: null,
  boards: [],
  saved: new Map(),
  loaded: false,
};

interface Write {
  key: string;
  boardId: string;
  saved: boolean;
}

let state = SIGNED_OUT;
const listeners = new Set<() => void>();
// Writes the server has not confirmed yet, laid over state that loads late.
const unconfirmed = new Map<string, Write>();
// Writes for one item on one board are sent in order, so the last click wins.
const queues = new Map<string, Promise<unknown>>();

const update = (next: BookmarkState) => {
  state = next;
  for (const listener of listeners) {
    listener();
  }
};

const defaultBoardOf = (boards: readonly BoardOption[]) =>
  boards.find((board) => board.isDefault)?.id ?? DEFAULT_BOARD;

const withSaved = (saved: Saved, { key, boardId, saved: on }: Write) => {
  const next = new Map(saved);
  const ids = new Set(saved.get(key));
  if (on) {
    ids.add(boardId);
  } else {
    ids.delete(boardId);
  }
  if (ids.size > 0) {
    next.set(key, ids);
  } else {
    next.delete(key);
  }
  return next;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useBookmarks = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => SIGNED_OUT
  );

/** Whether an item is on any of the user's boards. */
export const isSaved = (
  { saved }: BookmarkState,
  kind: BoardItemKind,
  id: string
) => (saved.get(boardItemKey(kind, id))?.size ?? 0) > 0;

/** Whether an item is on one board (the default board for `undefined`). */
export const isOnBoard = (
  current: BookmarkState,
  kind: BoardItemKind,
  id: string,
  boardId: string | undefined
) =>
  current.saved
    .get(boardItemKey(kind, id))
    ?.has(boardId ?? defaultBoardOf(current.boards)) ?? false;

const load = async (userId: string) => {
  const list = await getSavedState();
  if (state.userId !== userId || !list) {
    return;
  }
  const fallback = defaultBoardOf(list.boards);
  let saved: Saved = new Map(
    list.items.map(({ kind, id, boardIds }) => [
      boardItemKey(kind, id),
      new Set(boardIds),
    ])
  );
  for (const write of unconfirmed.values()) {
    saved = withSaved(saved, {
      ...write,
      boardId: write.boardId === DEFAULT_BOARD ? fallback : write.boardId,
    });
  }
  update({ userId, boards: list.boards, saved, loaded: true });
};

/** Points the store at the current session's user, loading their boards. */
export const syncBookmarks = async (userId: string | null) => {
  if (state.userId === userId) {
    return;
  }
  unconfirmed.clear();
  if (!userId) {
    update(SIGNED_OUT);
    return;
  }
  update({ userId, boards: [], saved: new Map(), loaded: false });
  try {
    await load(userId);
  } catch {
    // Buttons stay usable (showing only this visit's saves); the state loads
    // again on the next sign-in.
  }
};

/** Reloads the boards after a board page changed them. */
export const reloadBookmarks = async () => {
  if (state.userId) {
    await load(state.userId);
  }
};

/**
 * Puts an item on a board or takes it off (the default board when `boardId`
 * is omitted), rolling back if the write fails.
 */
export const setBookmark = async (
  kind: BoardItemKind,
  id: string,
  saved: boolean,
  boardId?: string
) => {
  const { userId } = state;
  if (!userId) {
    return;
  }
  const board = boardId ?? defaultBoardOf(state.boards);
  const write: Write = { key: boardItemKey(kind, id), boardId: board, saved };
  const writeKey = `${board}|${write.key}`;
  unconfirmed.set(writeKey, write);
  update({ ...state, saved: withSaved(state.saved, write) });

  const previous = queues.get(writeKey);
  const request = (async () => {
    try {
      await previous;
    } catch {
      // That click rolls itself back; this one still goes out.
    }
    await setBoardItem({
      data: { kind, id, saved, boardId: board || undefined },
    });
  })();
  queues.set(writeKey, request);
  try {
    await request;
  } catch {
    // Only undo if no newer click for this item has replaced this one.
    if (state.userId === userId && unconfirmed.get(writeKey) === write) {
      update({
        ...state,
        saved: withSaved(state.saved, {
          ...write,
          boardId: board || defaultBoardOf(state.boards),
          saved: !saved,
        }),
      });
    }
  } finally {
    if (unconfirmed.get(writeKey) === write) {
      unconfirmed.delete(writeKey);
    }
    if (queues.get(writeKey) === request) {
      queues.delete(writeKey);
    }
  }
};

/** Flips an item on a board (the default board when `boardId` is omitted). */
export const toggleBookmark = (
  kind: BoardItemKind,
  id: string,
  boardId?: string
) => setBookmark(kind, id, !isOnBoard(state, kind, id, boardId), boardId);

/** Creates a board holding one item; resolves once it is saved. */
export const createBoardWithItem = async (
  name: string,
  kind: BoardItemKind,
  id: string
) => {
  const { userId } = state;
  if (!userId) {
    return;
  }
  const board = await createBoard({ data: { name, items: [{ kind, id }] } });
  if (state.userId !== userId) {
    return;
  }
  update({
    ...state,
    boards: [...state.boards, board],
    saved: withSaved(state.saved, {
      key: boardItemKey(kind, id),
      boardId: board.id,
      saved: true,
    }),
  });
};

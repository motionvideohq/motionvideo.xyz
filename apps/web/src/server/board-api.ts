import { requireMcpAuth } from "@better-auth/mcp";
import { env } from "cloudflare:workers";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { MCP_RESOURCE, MCP_SCOPE } from "@/constants/oauth";
import { BOARDS_MAX, BOARD_ITEMS_MAX } from "@/lib/board-items";
import type { BoardDetail } from "@/lib/board-items";

import { getAuth } from "./auth";
import { resolveBoardItem } from "./board-catalog";
import {
  BOARD_ID_MAX,
  BOARD_MAX_BODY_BYTES,
  DEFAULT_BOARD_ALIAS,
  addItemBody,
  apiItem,
  boardApiDetail,
  boardListEntry,
  boardRef,
  boardUrl,
  createBoardBody,
} from "./board-requests";
import type {
  BoardApiDetail,
  BoardApiItem,
  BoardListEntry,
  BoardRef,
} from "./board-requests";
import {
  BoardLimitError,
  addItemsToBoard,
  createBoardRow,
  ensureDefaultBoard,
  listBoardSummaries,
  loadBoardDetail,
  setItemNote,
} from "./boards";
import { invalidRequest, readBody } from "./launch-requests";
import type { InvalidRequest } from "./launch-requests";

// Server-only: the board API behind the MotionVideo MCP server's
// `list-boards`, `get-board`, `create-board` and `add-to-board` tools. It
// reads and writes the signed-in user's own boards with the access token
// Better Auth issued for the MCP server (`sub` is the user id), like
// /api/mcp/bookmarks: a free sign-in, no plan needed.
//
//   GET  /api/mcp/boards               the user's boards, default first
//   POST /api/mcp/boards               a new board
//   GET  /api/mcp/boards/{id}          one board with its items
//   POST /api/mcp/boards/{id}/items    an item filed at the top of a board
//
// `{id}` may be `default` for the "Saved" board. Items resolve through the
// board pages' catalog lookup (src/server/board-catalog.ts), so titles,
// URLs and posters match the site. Names, notes and descriptions are the
// user's text, returned as data.

interface BoardApiError {
  error: "missing_subject" | "not_found" | "rate_limited";
}

const json = (
  body:
    | { boards: BoardListEntry[]; limits: { boards: number; items: number } }
    | { board: BoardApiDetail }
    | { board: BoardRef; item?: BoardApiItem }
    | BoardApiError
    | InvalidRequest,
  status = 200,
  headers: Record<string, string> = {}
) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": CACHE_CONTROL.PRIVATE, ...headers },
  });

const NOT_FOUND = { error: "not_found" } as const;

type BoardHandler = (request: Request, userId: string) => Promise<Response>;

/**
 * Runs `handle` for the MCP token's account; a missing or invalid token gets
 * `requireMcpAuth`'s 401 challenge.
 */
const signedIn = (request: Request, handle: BoardHandler) =>
  requireMcpAuth(
    getAuth(),
    (authorized, claims) => {
      if (!claims.sub) {
        return json({ error: "missing_subject" }, 401);
      }
      return handle(authorized, claims.sub);
    },
    { requiredScopes: [MCP_SCOPE], resource: MCP_RESOURCE }
  )(request);

const RATE_LIMIT_RETRY_SECONDS = 60;

/**
 * Writes share the upload limiter's budget (10 a minute) under their own
 * key; a 429 when it is spent, `null` otherwise.
 */
const writeLimited = async (userId: string): Promise<Response | null> => {
  const limit = await env.UPLOAD_LIMITER?.limit({
    key: `board-write:${userId}`,
  });
  return limit && !limit.success
    ? json({ error: "rate_limited" }, 429, {
        "Retry-After": String(RATE_LIMIT_RETRY_SECONDS),
      })
    : null;
};

/**
 * One of the user's boards with its items, `default` for their "Saved"
 * board (created if needed); `null` for missing boards and other users'
 * (shared ones included).
 */
const ownedBoardDetail = async (
  userId: string,
  boardId: string
): Promise<BoardDetail | null> => {
  if (boardId.length > BOARD_ID_MAX) {
    return null;
  }
  const id =
    boardId === DEFAULT_BOARD_ALIAS
      ? await ensureDefaultBoard(userId)
      : boardId;
  const board = await loadBoardDetail(id, userId);
  return board?.owner ? board : null;
};

const listBoards: BoardHandler = async (_request, userId) => {
  const boards = await listBoardSummaries(userId);
  return json({
    boards: boards.map(boardListEntry),
    limits: { boards: BOARDS_MAX, items: BOARD_ITEMS_MAX },
  });
};

const createBoard: BoardHandler = async (request, userId) => {
  const limited = await writeLimited(userId);
  if (limited) {
    return limited;
  }
  const parsed = await readBody(request, createBoardBody, BOARD_MAX_BODY_BYTES);
  if (!parsed.ok) {
    return json(parsed.error, 422);
  }
  // The default board exists first, so it keeps its place ahead of this one.
  await ensureDefaultBoard(userId);
  let id: string;
  try {
    id = await createBoardRow(userId, parsed.value);
  } catch (error) {
    if (error instanceof BoardLimitError) {
      return json(
        invalidRequest(`You already have ${BOARDS_MAX} boards, the limit.`),
        422
      );
    }
    throw error;
  }
  return json(
    {
      board: {
        id,
        name: parsed.value.name,
        url: boardUrl(id),
        itemCount: 0,
      },
    },
    201
  );
};

const getBoard =
  (boardId: string): BoardHandler =>
  async (_request, userId) => {
    const board = await ownedBoardDetail(userId, boardId);
    return board
      ? json({ board: boardApiDetail(board) })
      : json(NOT_FOUND, 404);
  };

const addItem =
  (boardId: string): BoardHandler =>
  async (request, userId) => {
    const limited = await writeLimited(userId);
    if (limited) {
      return limited;
    }
    const parsed = await readBody(request, addItemBody, BOARD_MAX_BODY_BYTES);
    if (!parsed.ok) {
      return json(parsed.error, 422);
    }
    const { kind, id, note } = parsed.value;
    const board = await ownedBoardDetail(userId, boardId);
    if (!board) {
      return json(NOT_FOUND, 404);
    }
    if (!resolveBoardItem(kind, id, null)) {
      return json(
        invalidRequest("Unknown item.", [
          { path: "id", message: `No ${kind} has this id.` },
        ]),
        422
      );
    }
    const onBoard = board.items.some(
      (item) => item.kind === kind && item.id === id
    );
    if (onBoard) {
      if (note !== undefined) {
        await setItemNote(board.id, { kind, id }, note);
      }
    } else {
      await addItemsToBoard(userId, { boardId: board.id }, [
        { kind, id, note },
      ]);
    }
    const saved = await loadBoardDetail(board.id, userId);
    const item = saved?.items.find(
      (entry) => entry.kind === kind && entry.id === id
    );
    if (!saved || !item) {
      return json(
        invalidRequest(
          `The board is full: it holds at most ${BOARD_ITEMS_MAX} items.`
        ),
        422
      );
    }
    return json({ board: boardRef(saved), item: apiItem(item) });
  };

/** `GET /api/mcp/boards`: the account's boards, default "Saved" first. */
export const boardListResponse = (request: Request) =>
  signedIn(request, listBoards);

/** `POST /api/mcp/boards`: a new, empty board at the end of the list. */
export const createBoardResponse = (request: Request) =>
  signedIn(request, createBoard);

/** `GET /api/mcp/boards/{id}`: one of the account's boards with its items. */
export const boardResponse = (request: Request, boardId: string) =>
  signedIn(request, getBoard(boardId));

/**
 * `POST /api/mcp/boards/{id}/items`: files a catalog item at the top of a
 * board, or updates the note of one already on it.
 */
export const addBoardItemResponse = (request: Request, boardId: string) =>
  signedIn(request, addItem(boardId));

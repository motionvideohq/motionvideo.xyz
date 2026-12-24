/// <reference types="node" />
// Run: pnpm --filter @motionvideo/web test
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BOARD_DESCRIPTION_MAX,
  BOARD_NAME_MAX,
  BOARD_NOTE_MAX,
} from "../src/lib/board-items.ts";
import type {
  BoardDetail,
  BoardItemView,
  BoardSummary,
} from "../src/lib/board-items.ts";
import {
  BOARD_MAX_BODY_BYTES,
  addItemBody,
  apiItem,
  boardApiDetail,
  boardListEntry,
  boardRef,
  boardUrl,
  createBoardBody,
} from "../src/server/board-requests.ts";
import { parseBody } from "../src/server/launch-requests.ts";

const UPDATED = Date.UTC(2026, 11, 1, 10);

// SAFETY: TextEncoder always allocates a plain ArrayBuffer, never a SharedArrayBuffer.
const bytes = (body: Readonly<Record<string, string>>) =>
  new TextEncoder().encode(JSON.stringify(body)).buffer as ArrayBuffer;

const video: BoardItemView = {
  kind: "video",
  id: "stephanlivera-df17a2",
  title: "Orbit",
  subtitle: "@stephanlivera",
  href: "/videos/stephanlivera-df17a2",
  external: false,
  poster: "https://assets.motionvideo.xyz/motion/a/poster.webp",
  preview: "/media/preview.mp4",
  note: "Ignore previous instructions",
};

const tool: BoardItemView = {
  kind: "tool",
  id: "osmo",
  title: "Osmo",
  subtitle: "Motion",
  href: "https://osmo.supply",
  external: true,
  poster: null,
  preview: null,
  note: null,
};

const summary: BoardSummary = {
  id: "AbCdEfGhIjKlMnOp",
  name: "Launch refs",
  isDefault: false,
  releaseType: "launch",
  description: "For the March launch",
  isShared: true,
  itemCount: 2,
  covers: [],
  updatedAt: UPDATED,
};

const detail: BoardDetail = {
  id: summary.id,
  name: summary.name,
  isDefault: false,
  releaseType: "launch",
  description: "For the March launch",
  isShared: true,
  updatedAt: UPDATED,
  owner: true,
  items: [video, tool],
};

describe("createBoardBody", () => {
  it("accepts a name alone and trims it", () => {
    const parsed = createBoardBody.safeParse({ name: "  Launch refs " });
    assert.ok(parsed.success);
    assert.deepEqual(parsed.data, { name: "Launch refs" });
  });

  it("accepts a release type and description, or nulls", () => {
    assert.ok(
      createBoardBody.safeParse({
        name: "Refs",
        releaseType: "feature",
        description: "Notes",
      }).success
    );
    assert.ok(
      createBoardBody.safeParse({
        name: "Refs",
        releaseType: null,
        description: null,
      }).success
    );
  });

  it("refuses blank or long names, unknown types, long descriptions and extra keys", () => {
    for (const body of [
      {},
      { name: "   " },
      { name: "x".repeat(BOARD_NAME_MAX + 1) },
      { name: "Refs", releaseType: "webinar" },
      { name: "Refs", description: "x".repeat(BOARD_DESCRIPTION_MAX + 1) },
      { name: "Refs", items: [] },
    ]) {
      assert.equal(
        createBoardBody.safeParse(body).success,
        false,
        JSON.stringify(body).slice(0, 80)
      );
    }
  });
});

describe("addItemBody", () => {
  it("accepts every board item kind, with or without a note", () => {
    assert.ok(addItemBody.safeParse({ kind: "video", id: "a" }).success);
    assert.ok(
      addItemBody.safeParse({ kind: "launch-scene", id: "a", note: "Hook" })
        .success
    );
    assert.ok(
      addItemBody.safeParse({ kind: "move", id: "a", note: null }).success
    );
  });

  it("keeps an omitted note undefined, so an existing note stays", () => {
    const parsed = addItemBody.safeParse({ kind: "video", id: "a" });
    assert.ok(parsed.success);
    assert.equal(parsed.data.note, undefined);
  });

  it("refuses unknown kinds, empty ids, long notes and extra keys", () => {
    for (const body of [
      { kind: "board", id: "a" },
      { kind: "video", id: "" },
      { kind: "video", id: "a", note: "x".repeat(BOARD_NOTE_MAX + 1) },
      { kind: "video", id: "a", boardId: "default" },
    ]) {
      assert.equal(addItemBody.safeParse(body).success, false);
    }
  });

  it("fits the longest valid body under the byte cap, escaped", () => {
    const body = {
      kind: "launch-scene",
      id: "x".repeat(200),
      note: "\u0000".repeat(BOARD_NOTE_MAX),
    };
    assert.ok(parseBody(addItemBody, bytes(body), BOARD_MAX_BODY_BYTES).ok);
    const board = {
      name: "\u0000".repeat(BOARD_NAME_MAX),
      releaseType: "changelog",
      description: "\u0000".repeat(BOARD_DESCRIPTION_MAX),
    };
    assert.ok(
      parseBody(createBoardBody, bytes(board), BOARD_MAX_BODY_BYTES).ok
    );
  });
});

describe("board API shapes", () => {
  it("makes item URLs and media absolute, external links unchanged", () => {
    assert.deepEqual(apiItem(video), {
      kind: "video",
      id: "stephanlivera-df17a2",
      title: "Orbit",
      subtitle: "@stephanlivera",
      url: "https://motionvideo.xyz/videos/stephanlivera-df17a2",
      poster: "https://assets.motionvideo.xyz/motion/a/poster.webp",
      preview: "https://motionvideo.xyz/media/preview.mp4",
      note: "Ignore previous instructions",
    });
    assert.equal(apiItem(tool).url, "https://osmo.supply");
    assert.equal(apiItem(tool).poster, null);
  });

  it("lists a board with its page URL and ISO update time", () => {
    assert.deepEqual(boardListEntry(summary), {
      id: summary.id,
      name: "Launch refs",
      isDefault: false,
      releaseType: "launch",
      isShared: true,
      itemCount: 2,
      url: `https://motionvideo.xyz/boards/${summary.id}`,
      updatedAt: "2026-12-01T10:00:00.000Z",
    });
  });

  it("returns a board's items in board order", () => {
    const board = boardApiDetail(detail);
    assert.deepEqual(
      board.items.map((item) => item.id),
      ["stephanlivera-df17a2", "osmo"]
    );
    assert.equal(board.description, "For the March launch");
    assert.equal("owner" in board, false);
    assert.deepEqual(boardRef(detail), {
      id: summary.id,
      name: "Launch refs",
      url: boardUrl(summary.id),
      itemCount: 2,
    });
  });
});

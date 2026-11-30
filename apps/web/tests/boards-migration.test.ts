/// <reference types="node" />
// Run: pnpm --filter @motionvideo/web test
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";

type Row = Record<string, string | number | null>;
interface Statement {
  run: (...values: (string | number)[]) => void;
  all: () => Row[];
}
interface Database {
  exec: (sql: string) => void;
  prepare: (sql: string) => Statement;
}
// SAFETY: node:sqlite ships with the Node 22 the tests run on (they rely on
// its type stripping); @types/node 20 does not declare it.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as {
  DatabaseSync: new (path: string) => Database;
};

// Applies the real migrations to an in-memory SQLite database, the way
// `cf d1 migrations apply` runs them, to check that 0010 moves every
// bookmark into its owner's default "Saved" board.

const DIR = new URL("../drizzle/", import.meta.url);
const MIGRATIONS = readdirSync(DIR)
  .filter((file) => file.endsWith(".sql"))
  .toSorted();

const apply = (db: Database, file: string) => {
  for (const statement of readFileSync(new URL(file, DIR), "utf-8").split(
    "--> statement-breakpoint"
  )) {
    db.exec(statement);
  }
};

const migratedUpTo = (last: string) => {
  const db = new DatabaseSync(":memory:");
  for (const file of MIGRATIONS) {
    if (file > last) {
      break;
    }
    apply(db, file);
  }
  return db;
};

describe("0010_boards migration", () => {
  const boardsMigration = MIGRATIONS.find((file) => file.startsWith("0010_"));
  const previous = MIGRATIONS[MIGRATIONS.indexOf(boardsMigration ?? "") - 1];

  it("moves bookmarks into one default board per user, newest first", () => {
    assert.ok(boardsMigration && previous);
    const db = migratedUpTo(previous);
    const addUser = db.prepare(
      "INSERT INTO user (id, name, email) VALUES (?, ?, ?)"
    );
    addUser.run("ada", "Ada", "ada@example.com");
    addUser.run("bob", "Bob", "bob@example.com");
    addUser.run("cy", "Cy", "cy@example.com");
    const bookmark = db.prepare(
      "INSERT INTO bookmarks (user_id, kind, item_id, created_at) VALUES (?, ?, ?, ?)"
    );
    bookmark.run("ada", "video", "old-video", 1000);
    bookmark.run("ada", "tool", "remotion", 3000);
    bookmark.run("ada", "video", "new-video", 5000);
    bookmark.run("bob", "skill", "some-skill", 2000);

    apply(db, boardsMigration);

    const boards = db
      .prepare(
        "SELECT user_id, name, is_default, is_shared, created_at, updated_at FROM boards ORDER BY user_id"
      )
      .all();
    assert.deepEqual(
      boards.map((row) => ({ ...row })),
      [
        {
          user_id: "ada",
          name: "Saved",
          is_default: 1,
          is_shared: 0,
          created_at: 1000,
          updated_at: 5000,
        },
        {
          user_id: "bob",
          name: "Saved",
          is_default: 1,
          is_shared: 0,
          created_at: 2000,
          updated_at: 2000,
        },
      ]
    );

    const items = db
      .prepare(
        "SELECT boards.user_id, kind, item_id, board_items.position FROM board_items JOIN boards ON boards.id = board_items.board_id ORDER BY boards.user_id, board_items.position"
      )
      .all();
    assert.deepEqual(
      items.map((row) => ({ ...row })),
      [
        { user_id: "ada", kind: "video", item_id: "new-video", position: 0 },
        { user_id: "ada", kind: "tool", item_id: "remotion", position: 1 },
        { user_id: "ada", kind: "video", item_id: "old-video", position: 2 },
        { user_id: "bob", kind: "skill", item_id: "some-skill", position: 0 },
      ]
    );

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name);
    assert.ok(!tables.includes("bookmarks"));
  });

  it("allows only one default board per user", () => {
    assert.ok(boardsMigration);
    const db = migratedUpTo(boardsMigration);
    db.prepare("INSERT INTO user (id, name, email) VALUES (?, ?, ?)").run(
      "ada",
      "Ada",
      "ada@example.com"
    );
    const board = db.prepare(
      "INSERT INTO boards (id, user_id, name, is_default, created_at, updated_at) VALUES (?, 'ada', ?, ?, 0, 0)"
    );
    board.run("a", "Saved", 1);
    board.run("b", "Launch", 0);
    board.run("c", "Teaser", 0);
    assert.throws(() => board.run("d", "Saved again", 1), /UNIQUE/u);
  });
});

import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Relative, not `@/`: drizzle-kit loads this file without the app's aliases.
import { BOARD_ITEM_KINDS, RELEASE_TYPES } from "../../lib/board-items";
import { user } from "./schema";

// Mood boards: named, ordered collections of catalog items. Every user who
// saves anything has one default board ("Saved"), which the bookmark button
// writes to; migration 0010 moved the old `bookmarks` rows into it.
export const boards = sqliteTable(
  "boards",
  {
    // Random and unguessable: it is also the share link's id, readable by
    // anyone once `isShared` is on.
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    releaseType: text("release_type", { enum: RELEASE_TYPES }),
    description: text("description"),
    isDefault: integer("is_default", { mode: "boolean" })
      .notNull()
      .default(false),
    isShared: integer("is_shared", { mode: "boolean" })
      .notNull()
      .default(false),
    // Ascending order on the boards page.
    position: integer("position").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("boards_user_idx").on(table.userId, table.position),
    // At most one default board per user.
    uniqueIndex("boards_user_default_idx")
      .on(table.userId)
      .where(sql`${table.isDefault} = 1`),
  ]
);

// Items come from the static catalogs, so there is no items table to
// reference; items removed from a catalog keep their rows but are not shown.
export const boardItems = sqliteTable(
  "board_items",
  {
    boardId: text("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: BOARD_ITEM_KINDS }).notNull(),
    itemId: text("item_id").notNull(),
    note: text("note"),
    // Ascending order on the board page.
    position: integer("position").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.boardId, table.kind, table.itemId] }),
    index("board_items_board_idx").on(table.boardId, table.position),
  ]
);

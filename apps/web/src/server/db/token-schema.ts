import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { user } from "./schema";

// Personal access tokens: a static, revocable credential an account with skill
// access uses outside the browser, for the hosted Claude Code marketplace and
// for `curl` downloads of the skill packs (src/server/skills-access.ts). Only
// the token's SHA-256 is stored; the token itself is shown once, at creation.
// Revoking deletes the row.
export const personalTokens = sqliteTable(
  "personal_token",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The label the owner gave it, such as "Laptop". */
    name: text("name").notNull(),
    /** Hex SHA-256 of the token. */
    tokenHash: text("token_hash").notNull().unique(),
    /** The token's last four characters, to tell tokens apart. */
    lastFour: text("last_four").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("personal_token_user_id_idx").on(table.userId)]
);

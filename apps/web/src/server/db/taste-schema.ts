import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

import type { TasteProfile } from "@/lib/taste";

import { user } from "./schema";

// One row per taste session (/taste). Guests' sessions have no user until
// they sign in and claim them with the token their browser kept; the row
// stores only its hash. The id is the public share link (/taste/$id).
export const tasteSessions = sqliteTable(
  "taste_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    // SHA-256 (hex) of the guest's claim token; null once claimed.
    claimTokenHash: text("claim_token_hash"),
    // Seeds the session's card pool (tastePool in src/lib/taste.ts).
    seed: integer("seed").notNull(),
    swipeCount: integer("swipe_count").notNull(),
    // computeTasteProfile over the session's swipes, as of the last save.
    profile: text("profile", { mode: "json" }).$type<TasteProfile>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("taste_sessions_user_idx").on(table.userId, table.updatedAt),
  ]
);

// Gallery videos come from `src/data/motion-catalog.json`, so `slug` has no
// table to reference.
export const tasteSwipes = sqliteTable(
  "taste_swipes",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => tasteSessions.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    // Matches TASTE_VERDICTS in src/lib/taste.ts.
    verdict: text("verdict", { enum: ["reject", "want", "love"] }).notNull(),
    // 0-based order within the session, across its rounds.
    position: integer("position").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.position] })]
);

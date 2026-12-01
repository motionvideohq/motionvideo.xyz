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
import { BRIEF_SOURCES } from "../../lib/brief-usage";
import type { KitReleaseSetting, KitSnapshot } from "../../lib/motion-kit";
import { brands } from "./brand-schema";
import { user } from "./schema";
import { tasteSessions } from "./taste-schema";

// Motion Kits (/kit): a brand, a taste session, per-release-type settings and
// the rules an agent follows, read by the MCP (`get-motion-kit`). Each account
// has at most one default kit; the plan sets how many kits it may keep.
export const motionKits = sqliteTable(
  "motion_kits",
  {
    // `k_` and 16 random URL-safe characters.
    id: text("id").primaryKey(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isDefault: integer("is_default", { mode: "boolean" })
      .notNull()
      .default(false),
    brandId: text("brand_id").references(() => brands.id, {
      onDelete: "set null",
    }),
    tasteSessionId: text("taste_session_id").references(
      () => tasteSessions.id,
      { onDelete: "set null" }
    ),
    // Enabled release types; board ids are checked against the owner on read.
    releaseTypes: text("release_types", { mode: "json" })
      .$type<KitReleaseSetting[]>()
      .notNull(),
    rules: text("rules", { mode: "json" }).$type<string[]>().notNull(),
    avoid: text("avoid", { mode: "json" }).$type<string[]>().notNull(),
    // Starts at 1; every save or restore adds one and writes a snapshot.
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("motion_kits_owner_idx").on(table.ownerUserId, table.updatedAt),
    // At most one default kit per user.
    uniqueIndex("motion_kits_owner_default_idx")
      .on(table.ownerUserId)
      .where(sql`${table.isDefault} = 1`),
  ]
);

// A kit's editable fields as of each version, for the version list and
// restore. Only the newest KIT_VERSIONS_KEPT are kept.
export const motionKitVersions = sqliteTable(
  "motion_kit_versions",
  {
    kitId: text("kit_id")
      .notNull()
      .references(() => motionKits.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    snapshot: text("snapshot", { mode: "json" }).$type<KitSnapshot>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.kitId, table.version] })]
);

// Release briefs per account, month (`YYYY-MM`, UTC) and front door, shown on
// /kit and /dashboard/skill. Display only: no quota reads it. Each successful
// brief adds one (src/server/brief-usage.ts).
export const briefUsage = sqliteTable(
  "brief_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    source: text("source", { enum: BRIEF_SOURCES }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.month, table.source] }),
  ]
);

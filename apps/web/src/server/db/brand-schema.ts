import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import type {
  BrandExtraction,
  BrandFonts,
  BrandPalette,
} from "@/lib/brand-extract";

import { user } from "./schema";

// Brands saved on /kit/brand: what a scan of the domain found, as edited by
// the owner. One per domain per account; the plan sets how many.
export const brands = sqliteTable(
  "brands",
  {
    id: text("id").primaryKey(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // Bare domain, e.g. `linear.app`.
    domain: text("domain").notNull(),
    name: text("name").notNull(),
    promise: text("promise").notNull().default(""),
    // http(s) or an image data URL (inline SVG from the scan).
    logoUrl: text("logo_url"),
    // `#rrggbb` per role: background, foreground, primary, accent, muted, border.
    palette: text("palette", { mode: "json" }).$type<BrandPalette>().notNull(),
    // Family per role: heading, body, mono.
    fonts: text("fonts", { mode: "json" }).$type<BrandFonts>().notNull(),
    voiceNotes: text("voice_notes").notNull().default(""),
    // The scan the brand was last saved from, sources and confidence included.
    extraction: text("extraction", {
      mode: "json",
    }).$type<BrandExtraction>(),
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("brands_owner_idx").on(table.ownerUserId, table.updatedAt),
    uniqueIndex("brands_owner_domain_idx").on(table.ownerUserId, table.domain),
  ]
);

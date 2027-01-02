import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { enumCheck } from "./enum-check";

export const newsletterSubscribers = sqliteTable("newsletter_subscriber", {
  email: text("email").primaryKey(),
  newsletterConsentAt: integer("newsletter_consent_at", {
    mode: "timestamp_ms",
  }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const communitySubmissions = sqliteTable(
  "community_submission",
  {
    id: text("id").primaryKey(),
    // Matches SUBMISSION_KINDS in src/lib/community.ts.
    kind: text("kind", {
      enum: ["video", "tool", "studio", "skill", "extra"],
    }).notNull(),
    // Gallery or directory category slug, checked against the kind on submit.
    category: text("category"),
    name: text("name").notNull(),
    email: text("email").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    description: text("description").notNull(),
    prompt: text("prompt"),
    attributionConsentAt: integer("attribution_consent_at", {
      mode: "timestamp_ms",
    }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    // "featured": accepted into the catalog as `featuredItemId` (a video slug
    // or directory entry id of the same kind). Set from /admin.
    status: text("status", { enum: ["pending", "featured", "declined"] })
      .notNull()
      .default("pending"),
    featuredItemId: text("featured_item_id"),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("community_submission_email_idx").on(table.email, table.createdAt),
    // The admin list: one status, newest first, paged by (created_at, id).
    index("community_submission_status_idx").on(
      table.status,
      table.createdAt,
      table.id
    ),
    enumCheck("community_submission_kind_check", table.kind),
    enumCheck("community_submission_status_check", table.status),
  ]
);

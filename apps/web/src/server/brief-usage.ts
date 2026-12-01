import { env } from "cloudflare:workers";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { briefUsageFrom, usageMonth } from "@/lib/brief-usage";
import type { BriefSource, BriefUsage } from "@/lib/brief-usage";

import { briefUsage } from "./db/kit-schema";

// Server-only: the release brief limiter and usage meter shared by the brief
// endpoints (src/server/kit-api.ts) and the kit editor's "Try a brief"
// (src/server/kit-functions.ts).

/** Seconds a rate-limited caller waits: the limiter's window. */
export const BRIEF_RETRY_SECONDS = 60;

/**
 * Whether `userId` may ask for another brief: BRIEF_LIMITER (30 a minute)
 * under one key per account, shared by every front door.
 */
export const briefAllowed = async (userId: string) => {
  const limit = await env.BRIEF_LIMITER.limit({ key: `kit-brief:${userId}` });
  return limit.success;
};

/**
 * Adds one brief to `userId`'s count for this month and `source`. Display
 * only, so a failed write is logged and the brief still goes out.
 */
export const recordBrief = async (userId: string, source: BriefSource) => {
  try {
    await drizzle(env.DB)
      .insert(briefUsage)
      .values({ userId, month: usageMonth(new Date()), source, count: 1 })
      .onConflictDoUpdate({
        target: [briefUsage.userId, briefUsage.month, briefUsage.source],
        set: { count: sql`${briefUsage.count} + 1` },
      })
      .run();
  } catch (error) {
    console.error("Brief usage write failed", error);
  }
};

/** `userId`'s briefs this month (UTC), per source. */
export const briefUsageFor = async (userId: string): Promise<BriefUsage> => {
  const month = usageMonth(new Date());
  const rows = await drizzle(env.DB)
    .select({ source: briefUsage.source, count: briefUsage.count })
    .from(briefUsage)
    .where(and(eq(briefUsage.userId, userId), eq(briefUsage.month, month)))
    .all();
  return briefUsageFrom(month, rows);
};

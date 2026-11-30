import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, count, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";

import type { Plan } from "@/constants/plans";
import { normalizeBrandInput } from "@/lib/brand-extract";
import type { BrandExtraction } from "@/lib/brand-extract";
import { BRAND_LIMITS, brandInputSchema } from "@/lib/brands";
import type { BrandKit, BrandRecord, BrandResult } from "@/lib/brands";

import { getCurrentSession } from "./auth";
import { BrandScanError, scanBrand } from "./brand-scan";
import { brands } from "./db/brand-schema";
import { liveOwnedRow, liveSeatRow } from "./plans";

const requireSession = async () => {
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return session;
};

/** The account's plan for limits: its own, else a Business seat. D1 only. */
const planOf = async (user: {
  id: string;
  email: string;
}): Promise<Plan | null> => {
  const owned = await liveOwnedRow(user);
  if (owned) {
    return owned.plan;
  }
  return (await liveSeatRow(user)) ? "business" : null;
};

const toRecord = (row: typeof brands.$inferSelect): BrandRecord => ({
  id: row.id,
  domain: row.domain,
  name: row.name,
  promise: row.promise,
  logoUrl: row.logoUrl,
  palette: row.palette,
  fonts: row.fonts,
  voiceNotes: row.voiceNotes,
  extraction: row.extraction ?? null,
  version: row.version,
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

/** The signed-in account's brands, newest first, and its limit; `null` signed out. */
export const getBrandKit = createServerFn({ method: "GET" }).handler(
  async (): Promise<BrandKit | null> => {
    const session = await getCurrentSession();
    if (!session) {
      return null;
    }
    const [rows, plan] = await Promise.all([
      drizzle(env.DB)
        .select()
        .from(brands)
        .where(eq(brands.ownerUserId, session.user.id))
        .orderBy(desc(brands.updatedAt))
        .all(),
      planOf(session.user),
    ]);
    return {
      brands: rows.map(toRecord),
      limit: BRAND_LIMITS[plan ?? "free"],
      plan,
    };
  }
);

/**
 * Reads a domain's homepage and stylesheets into a brand extraction; nothing
 * is saved. Signed-in only, and rate limited per account since every scan
 * fetches another site.
 */
export const scanBrandDomain = createServerFn({ method: "POST" })
  .validator(z.object({ domain: z.string().max(500) }))
  .handler(async ({ data }): Promise<BrandResult<BrandExtraction>> => {
    const session = await requireSession();
    const url = normalizeBrandInput(data.domain);
    if (!url) {
      return { ok: false, error: "invalid-domain" };
    }
    // The upload limiter's budget (10 a minute), under its own key.
    const limit = await env.UPLOAD_LIMITER?.limit({
      key: `brand-scan:${session.user.id}`,
    });
    if (limit && !limit.success) {
      return { ok: false, error: "rate-limit" };
    }
    try {
      return { ok: true, value: await scanBrand(url) };
    } catch (error) {
      if (error instanceof BrandScanError) {
        return { ok: false, error: error.code };
      }
      console.error("Brand scan failed", url.hostname, error);
      return { ok: false, error: "unreachable" };
    }
  });

/**
 * Saves a brand. With `id`, updates that brand; without, updates the
 * account's brand for the same domain or creates one within the plan's
 * limit. Every save bumps `version`.
 */
export const saveBrand = createServerFn({ method: "POST" })
  .validator(brandInputSchema)
  .handler(async ({ data }): Promise<BrandResult<BrandRecord>> => {
    const session = await requireSession();
    const userId = session.user.id;
    const db = drizzle(env.DB);
    const existing = await db
      .select({ id: brands.id, version: brands.version })
      .from(brands)
      .where(
        and(
          eq(brands.ownerUserId, userId),
          data.id ? eq(brands.id, data.id) : eq(brands.domain, data.domain)
        )
      )
      .get();
    if (data.id && !existing) {
      return { ok: false, error: "not-found-brand" };
    }
    const now = new Date();
    const fields = {
      domain: data.domain,
      name: data.name,
      promise: data.promise,
      logoUrl: data.logoUrl,
      palette: data.palette,
      fonts: data.fonts,
      voiceNotes: data.voiceNotes,
      extraction: data.extraction,
      updatedAt: now,
    };
    if (existing) {
      const [row] = await db
        .update(brands)
        .set({ ...fields, version: existing.version + 1 })
        .where(and(eq(brands.id, existing.id), eq(brands.ownerUserId, userId)))
        .returning();
      return { ok: true, value: toRecord(row) };
    }
    const [owned, plan] = await Promise.all([
      db
        .select({ total: count() })
        .from(brands)
        .where(eq(brands.ownerUserId, userId))
        .get(),
      planOf(session.user),
    ]);
    if ((owned?.total ?? 0) >= BRAND_LIMITS[plan ?? "free"]) {
      return { ok: false, error: "limit-reached" };
    }
    const [row] = await db
      .insert(brands)
      .values({
        id: crypto.randomUUID(),
        ownerUserId: userId,
        version: 1,
        createdAt: now,
        ...fields,
      })
      .returning();
    return { ok: true, value: toRecord(row) };
  });

/** Deletes one of the account's brands. Idempotent. */
export const deleteBrand = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    const session = await requireSession();
    await drizzle(env.DB)
      .delete(brands)
      .where(
        and(eq(brands.id, data.id), eq(brands.ownerUserId, session.user.id))
      )
      .run();
    return { id: data.id };
  });

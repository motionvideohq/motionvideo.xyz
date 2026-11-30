import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";

import catalog from "@/data/motion-catalog.json";
import type { MotionVideo } from "@/lib/motion-catalog";
import {
  TASTE_MAX_SWIPES,
  TASTE_VERDICTS,
  computeTasteProfile,
  publicTasteProfile,
  tastePool,
  toTasteCard,
  toTasteVideo,
} from "@/lib/taste";
import type {
  PublicTasteProfile,
  TasteCard,
  TasteProfile,
  TasteSwipe,
  TasteVideo,
} from "@/lib/taste";

import { getCurrentSession } from "./auth";
import { addItemsToBoard } from "./boards";
import { tasteSessions, tasteSwipes } from "./db/taste-schema";

// SAFETY: scripts/check-* keep the catalog to the MotionVideo shape; JSON
// imports widen its optional fields.
const VIDEOS = catalog.videos as MotionVideo[];
const videosBySlug = new Map(VIDEOS.map((video) => [video.slug, video]));

let cards: Map<string, TasteCard> | undefined;
// Features for the whole catalog, computed once per isolate.
const tasteCards = () => {
  cards ??= new Map(VIDEOS.map((video) => [video.slug, toTasteCard(video)]));
  return cards;
};
const featuresOf = (slug: string) => tasteCards().get(slug)?.features;

/** A session's public view: its profile and the videos it liked. */
export interface TasteResult {
  sessionId: string;
  profile: PublicTasteProfile;
  /** Loved first, then wanted, each in swipe order. */
  liked: TasteVideo[];
}

// Enough for the result grid and a board; the profile keeps every slug.
const MAX_LIKED_VIDEOS = 24;

const toResult = (sessionId: string, profile: TasteProfile): TasteResult => ({
  liked: [...profile.loved, ...profile.liked]
    .map((slug) => videosBySlug.get(slug))
    .filter((video) => video !== undefined)
    .slice(0, MAX_LIKED_VIDEOS)
    .map(toTasteVideo),
  profile: publicTasteProfile(profile),
  sessionId,
});

const randomToken = (bytes: number) =>
  btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const sha256 = async (text: string) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
    ),
  ]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

const sessionIdSchema = z.string().regex(/^[\w-]{8,64}$/u);
const claimTokenSchema = z.string().max(128);

export interface TasteDeck {
  cards: TasteCard[];
}

/** The session's card pool (tastePool), with features for deck selection. */
export const getTasteDeck = createServerFn({ method: "GET" })
  .validator(z.object({ seed: z.number().int().nonnegative() }))
  .handler(({ data }): TasteDeck => ({
    cards: tastePool([...tasteCards().values()], data.seed),
  }));

const saveInput = z
  .object({
    sessionId: sessionIdSchema.optional(),
    claimToken: claimTokenSchema.optional(),
    seed: z.number().int().nonnegative(),
    swipes: z
      .array(
        z.object({ slug: z.string().max(200), verdict: z.enum(TASTE_VERDICTS) })
      )
      .min(1)
      .max(TASTE_MAX_SWIPES),
  })
  .refine(
    ({ swipes }) =>
      new Set(swipes.map((swipe) => swipe.slug)).size === swipes.length &&
      swipes.every((swipe) => videosBySlug.has(swipe.slug)),
    "Unknown or repeated video"
  );

// D1 binds at most 100 parameters per statement; a swipe row has five.
const SWIPE_ROWS_PER_INSERT = 20;

export interface SaveTasteResult {
  result: TasteResult;
  /** Set for a new guest session: keep it to claim the session on sign-in. */
  claimToken?: string;
}

/**
 * Saves a session's swipes (all of them, replacing the stored ones, so undo
 * needs no endpoint) and its recomputed profile. Updates `sessionId` when
 * the caller owns it (its account, or the guest's claim token); otherwise,
 * including when it is gone, starts a new session. A signed-in caller with
 * a guest session's token claims it.
 */
export const saveTasteSession = createServerFn({ method: "POST" })
  .validator(saveInput)
  .handler(async ({ data }): Promise<SaveTasteResult> => {
    const session = await getCurrentSession();
    const userId = session?.user.id ?? null;
    if (!userId) {
      // Guests write to the database without an account: same budget as
      // anonymous uploads.
      const ip = getRequest().headers.get("cf-connecting-ip") ?? "unknown";
      const limit = await env.UPLOAD_LIMITER?.limit({ key: ip });
      if (limit && !limit.success) {
        throw new Error("Too many requests");
      }
    }
    const db = drizzle(env.DB);
    const now = new Date();
    const profile = computeTasteProfile(data.swipes, featuresOf);

    const existing = data.sessionId
      ? await db
          .select({
            claimTokenHash: tasteSessions.claimTokenHash,
            id: tasteSessions.id,
            userId: tasteSessions.userId,
          })
          .from(tasteSessions)
          .where(eq(tasteSessions.id, data.sessionId))
          .get()
      : undefined;
    let owned = false;
    if (existing) {
      owned = existing.userId
        ? existing.userId === userId
        : data.claimToken !== undefined &&
          existing.claimTokenHash === (await sha256(data.claimToken));
    }

    let sessionId: string;
    let claimToken: string | undefined;
    if (existing && owned) {
      sessionId = existing.id;
      const changes: Partial<typeof tasteSessions.$inferInsert> = {
        profile,
        swipeCount: data.swipes.length,
        updatedAt: now,
      };
      // A signed-in owner of a guest session claims it.
      if (userId && !existing.userId) {
        changes.claimTokenHash = null;
        changes.userId = userId;
      }
      await db
        .update(tasteSessions)
        .set(changes)
        .where(eq(tasteSessions.id, sessionId))
        .run();
    } else {
      sessionId = randomToken(12);
      claimToken = userId ? undefined : randomToken(32);
      await db
        .insert(tasteSessions)
        .values({
          claimTokenHash: claimToken ? await sha256(claimToken) : null,
          createdAt: now,
          id: sessionId,
          profile,
          seed: data.seed,
          swipeCount: data.swipes.length,
          updatedAt: now,
          userId,
        })
        .run();
    }

    const rows = data.swipes.map((swipe, position) => ({
      createdAt: now,
      position,
      sessionId,
      slug: swipe.slug,
      verdict: swipe.verdict,
    }));
    const inserts = [];
    for (let start = 0; start < rows.length; start += SWIPE_ROWS_PER_INSERT) {
      inserts.push(
        db
          .insert(tasteSwipes)
          .values(rows.slice(start, start + SWIPE_ROWS_PER_INSERT))
      );
    }
    await db.batch([
      db.delete(tasteSwipes).where(eq(tasteSwipes.sessionId, sessionId)),
      ...inserts,
    ]);
    return { claimToken, result: toResult(sessionId, profile) };
  });

/**
 * Gives the signed-in account the guest sessions whose claim tokens this
 * browser kept. Returns the ids it now owns; wrong tokens are skipped.
 */
export const claimTasteSessions = createServerFn({ method: "POST" })
  .validator(
    z.object({
      sessions: z
        .array(
          z.object({ sessionId: sessionIdSchema, claimToken: claimTokenSchema })
        )
        .max(20),
    })
  )
  .handler(async ({ data }): Promise<{ claimed: string[] }> => {
    const session = await getCurrentSession();
    if (!session) {
      throw new Error("Unauthorized");
    }
    if (data.sessions.length === 0) {
      return { claimed: [] };
    }
    const hashes = await Promise.all(
      data.sessions.map(({ claimToken }) => sha256(claimToken))
    );
    // At most 20 pairs: 41 bound parameters, under D1's 100.
    const rows = await drizzle(env.DB)
      .update(tasteSessions)
      .set({ claimTokenHash: null, userId: session.user.id })
      .where(
        and(
          isNull(tasteSessions.userId),
          or(
            ...data.sessions.map(({ sessionId }, index) =>
              and(
                eq(tasteSessions.id, sessionId),
                eq(tasteSessions.claimTokenHash, hashes[index])
              )
            )
          )
        )
      )
      .returning({ id: tasteSessions.id })
      .all();
    const claimed = rows.map((row) => row.id);
    return { claimed };
  });

/** A session's shared result, for anyone with the link; null when gone. */
export const getTasteResult = createServerFn({ method: "GET" })
  // Any URL segment: one that is not a session id finds nothing (a 404).
  .validator(z.object({ sessionId: z.string().max(200) }))
  .handler(async ({ data }): Promise<TasteResult | null> => {
    const row = await drizzle(env.DB)
      .select({ id: tasteSessions.id, profile: tasteSessions.profile })
      .from(tasteSessions)
      .where(eq(tasteSessions.id, data.sessionId))
      .get();
    return row ? toResult(row.id, row.profile) : null;
  });

export interface StoredTasteSession {
  seed: number;
  swipes: TasteSwipe[];
  result: TasteResult;
}

/**
 * The signed-in account's most recent session, to pick up on another
 * device; null when signed out or without one.
 */
export const getMyLatestTasteSession = createServerFn({
  method: "GET",
}).handler(async (): Promise<StoredTasteSession | null> => {
  const session = await getCurrentSession();
  if (!session) {
    return null;
  }
  const db = drizzle(env.DB);
  const row = await db
    .select({
      id: tasteSessions.id,
      profile: tasteSessions.profile,
      seed: tasteSessions.seed,
    })
    .from(tasteSessions)
    .where(eq(tasteSessions.userId, session.user.id))
    .orderBy(desc(tasteSessions.updatedAt))
    .limit(1)
    .get();
  if (!row) {
    return null;
  }
  const swipes = await db
    .select({ slug: tasteSwipes.slug, verdict: tasteSwipes.verdict })
    .from(tasteSwipes)
    .where(eq(tasteSwipes.sessionId, row.id))
    .orderBy(asc(tasteSwipes.position))
    .all();
  return { result: toResult(row.id, row.profile), seed: row.seed, swipes };
});

export type SaveTasteToBoardResult =
  | { ok: true; boardId: string }
  | { ok: false; error: "unauthorized" | "not-found" };

/** The board every taste session of a user files its liked videos into. */
const TASTE_BOARD_NAME = "Motion taste";

/**
 * Saves a session's loved, then wanted, videos to the user's "Motion taste"
 * board, creating it on first use. Videos already on it are skipped.
 */
export const saveTasteToBoard = createServerFn({ method: "POST" })
  .validator(z.object({ sessionId: sessionIdSchema }))
  .handler(async ({ data }): Promise<SaveTasteToBoardResult> => {
    const session = await getCurrentSession();
    if (!session) {
      return { error: "unauthorized", ok: false };
    }
    const row = await drizzle(env.DB)
      .select({ profile: tasteSessions.profile })
      .from(tasteSessions)
      .where(
        and(
          eq(tasteSessions.id, data.sessionId),
          eq(tasteSessions.userId, session.user.id)
        )
      )
      .get();
    if (!row) {
      return { error: "not-found", ok: false };
    }
    const { boardId } = await addItemsToBoard(
      session.user.id,
      { name: TASTE_BOARD_NAME },
      [...row.profile.loved, ...row.profile.liked].map((id) => ({
        id,
        kind: "video" as const,
      }))
    );
    return { boardId, ok: true };
  });

/** A saved session as the Motion Kit's taste picker lists it. */
export interface TasteSessionOption {
  id: string;
  swipes: number;
  updatedAt: number;
  profile: PublicTasteProfile;
}

// Enough for a picker; older sessions keep their share links.
const MAX_LISTED_SESSIONS = 50;

/** The signed-in account's sessions, newest first; empty when signed out. */
export const listMyTasteSessions = createServerFn({ method: "GET" }).handler(
  async (): Promise<TasteSessionOption[]> => {
    const session = await getCurrentSession();
    if (!session) {
      return [];
    }
    const rows = await drizzle(env.DB)
      .select({
        id: tasteSessions.id,
        swipes: tasteSessions.swipeCount,
        updatedAt: tasteSessions.updatedAt,
        profile: tasteSessions.profile,
      })
      .from(tasteSessions)
      .where(eq(tasteSessions.userId, session.user.id))
      .orderBy(desc(tasteSessions.updatedAt))
      .limit(MAX_LISTED_SESSIONS)
      .all();
    return rows.map((row) => ({
      id: row.id,
      swipes: row.swipes,
      updatedAt: row.updatedAt.getTime(),
      profile: publicTasteProfile(row.profile),
    }));
  }
);

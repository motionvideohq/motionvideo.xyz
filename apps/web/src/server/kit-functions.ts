import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, count, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";

import type { Plan } from "@/constants/plans";
import { RELEASE_TYPES } from "@/lib/board-items";
import type { BriefUsage } from "@/lib/brief-usage";
import {
  KIT_DEFAULT_NAME,
  KIT_LIMITS,
  defaultReleaseTypes,
  kitIdSchema,
  kitSnapshotSchema,
  seedKitRules,
} from "@/lib/motion-kit";
import type {
  CompiledMotionKit,
  KitResult,
  MotionKitRecord,
  MotionKitSummary,
} from "@/lib/motion-kit";
import {
  compileReleaseBrief,
  releaseBriefRequestSchema,
} from "@/lib/release-brief";
import type {
  CompiledReleaseBrief,
  ReleaseBriefError,
} from "@/lib/release-brief";

import { getCurrentSession } from "./auth";
import { briefAllowed, briefUsageFor, recordBrief } from "./brief-usage";
import { brands } from "./db/brand-schema";
import { motionKitVersions, motionKits } from "./db/kit-schema";
import {
  compileKitFor,
  deleteKitRow,
  findKitRow,
  listKitSummaries,
  newKitId,
  ownSnapshot,
  ownedTasteProfile,
  pinnedBoards,
  snapshotOf,
  toKitRecord,
  writeKitVersion,
} from "./motion-kits";
import { limitPlanOf } from "./plans";

// The /kit pages' server functions: signed-in only, every kit checked
// against its owner. Storage and compilation live in src/server/motion-kits.ts.

const requireSession = async () => {
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return session;
};

export interface KitIndex {
  kits: MotionKitSummary[];
  /** How many kits this account may keep. */
  limit: number;
  plan: Plan | null;
  /** Release briefs this month, per source. */
  usage: BriefUsage;
}

/** The signed-in account's kits and its limit; `null` signed out. */
export const getKits = createServerFn({ method: "GET" }).handler(
  async (): Promise<KitIndex | null> => {
    const session = await getCurrentSession();
    if (!session) {
      return null;
    }
    const [kits, plan, usage] = await Promise.all([
      listKitSummaries(session.user.id),
      limitPlanOf(session.user),
      briefUsageFor(session.user.id),
    ]);
    return { kits, limit: KIT_LIMITS[plan ?? "free"], plan, usage };
  }
);

export interface KitView {
  kit: MotionKitRecord;
  /** What the MCP returns for the kit without a release type. */
  compiled: CompiledMotionKit;
}

export type KitViewResult =
  | { status: "ok"; view: KitView }
  | { status: "signed-out" }
  | { status: "not-found" };

const kitInput = z.object({ id: kitIdSchema });

/** One kit, raw and compiled, for its owner. */
export const getKit = createServerFn({ method: "GET" })
  .validator(kitInput)
  .handler(async ({ data }): Promise<KitViewResult> => {
    const session = await getCurrentSession();
    if (!session) {
      return { status: "signed-out" };
    }
    const row = await findKitRow(session.user.id, data.id);
    if (!row) {
      return { status: "not-found" };
    }
    const kit = toKitRecord(row);
    return {
      status: "ok",
      view: { kit, compiled: await compileKitFor(session.user.id, kit) },
    };
  });

export interface KitVersionSummary {
  version: number;
  name: string;
  ruleCount: number;
  avoidCount: number;
  releaseTypeCount: number;
  createdAt: number;
}

/** A kit's stored versions, newest first; empty for someone else's kit. */
export const getKitVersions = createServerFn({ method: "GET" })
  .validator(kitInput)
  .handler(async ({ data }): Promise<KitVersionSummary[]> => {
    const session = await requireSession();
    const rows = await drizzle(env.DB)
      .select({
        version: motionKitVersions.version,
        snapshot: motionKitVersions.snapshot,
        createdAt: motionKitVersions.createdAt,
      })
      .from(motionKitVersions)
      .innerJoin(motionKits, eq(motionKits.id, motionKitVersions.kitId))
      .where(
        and(
          eq(motionKitVersions.kitId, data.id),
          eq(motionKits.ownerUserId, session.user.id)
        )
      )
      .orderBy(desc(motionKitVersions.version))
      .all();
    return rows.map(({ version, snapshot, createdAt }) => ({
      version,
      name: snapshot.name,
      ruleCount: snapshot.rules.length,
      avoidCount: snapshot.avoid.length,
      releaseTypeCount: snapshot.releaseTypes.length,
      createdAt: createdAt.getTime(),
    }));
  });

/**
 * Creates a kit within the plan's limit from an optional brand and taste
 * session: named after the brand, rules seeded from the session's profile,
 * every release type on its preset with the account's board pinned to it.
 * The account's first kit becomes its default.
 */
export const createKit = createServerFn({ method: "POST" })
  .validator(
    z.object({
      brandId: z.string().min(1).max(64).nullable(),
      tasteSessionId: z.string().min(1).max(64).nullable(),
    })
  )
  .handler(async ({ data }): Promise<KitResult<{ id: string }>> => {
    const session = await requireSession();
    const userId = session.user.id;
    const db = drizzle(env.DB);
    const [owned, plan, brand, profile, pinned] = await Promise.all([
      db
        .select({ total: count() })
        .from(motionKits)
        .where(eq(motionKits.ownerUserId, userId))
        .get(),
      limitPlanOf(session.user),
      data.brandId
        ? db
            .select({ id: brands.id, name: brands.name })
            .from(brands)
            .where(
              and(eq(brands.id, data.brandId), eq(brands.ownerUserId, userId))
            )
            .get()
        : undefined,
      data.tasteSessionId
        ? ownedTasteProfile(userId, data.tasteSessionId)
        : null,
      pinnedBoards(userId),
    ]);
    const total = owned?.total ?? 0;
    if (total >= KIT_LIMITS[plan ?? "free"]) {
      return { ok: false, error: "limit-reached" };
    }
    if ((data.brandId && !brand) || (data.tasteSessionId && !profile)) {
      return { ok: false, error: "invalid" };
    }
    const snapshot = {
      name: brand?.name ?? KIT_DEFAULT_NAME,
      brandId: brand?.id ?? null,
      tasteSessionId: profile ? data.tasteSessionId : null,
      releaseTypes: defaultReleaseTypes((type) => pinned.get(type) ?? null),
      ...seedKitRules(profile),
    };
    const id = newKitId();
    const now = new Date();
    await db.batch([
      db.insert(motionKits).values({
        id,
        ownerUserId: userId,
        isDefault: total === 0,
        version: 1,
        createdAt: now,
        updatedAt: now,
        ...snapshot,
      }),
      db
        .insert(motionKitVersions)
        .values({ kitId: id, version: 1, snapshot, createdAt: now }),
    ]);
    return { ok: true, value: { id } };
  });

/**
 * Saves a kit's editable fields as a new version. `version` is the one the
 * editor loaded: a kit saved elsewhere since is a `conflict`. Brand, taste
 * session and boards must be the owner's.
 */
export const updateKit = createServerFn({ method: "POST" })
  .validator(
    kitSnapshotSchema.extend({
      id: kitIdSchema,
      version: z.number().int().positive(),
    })
  )
  .handler(async ({ data }): Promise<KitResult<MotionKitRecord>> => {
    const session = await requireSession();
    const userId = session.user.id;
    const { id, version, ...fields } = data;
    const row = await findKitRow(userId, id);
    if (!row) {
      return { ok: false, error: "not-found" };
    }
    if (row.version !== version) {
      return { ok: false, error: "conflict" };
    }
    const snapshot = await ownSnapshot(userId, snapshotOf(fields), true);
    if (!snapshot) {
      return { ok: false, error: "invalid" };
    }
    const updated = await writeKitVersion(userId, id, version, snapshot);
    return updated
      ? { ok: true, value: toKitRecord(updated) }
      : { ok: false, error: "conflict" };
  });

/**
 * The editor's live agent preview: the unsaved draft compiled by the code
 * behind `GET /api/mcp/kits/{id}?releaseType=`, so it reads as agents will
 * once it is saved (the version and date stay the saved kit's). A brand,
 * taste session or board that isn't the owner's is left out. `null` when
 * the kit is gone.
 */
export const previewKitDraft = createServerFn({ method: "POST" })
  .validator(
    kitSnapshotSchema.extend({
      id: kitIdSchema,
      releaseType: z.enum(RELEASE_TYPES).nullable(),
    })
  )
  .handler(async ({ data }): Promise<CompiledMotionKit | null> => {
    const session = await requireSession();
    const userId = session.user.id;
    const { id, releaseType, ...fields } = data;
    const row = await findKitRow(userId, id);
    if (!row) {
      return null;
    }
    const snapshot = await ownSnapshot(userId, snapshotOf(fields), false);
    if (!snapshot) {
      return null;
    }
    return compileKitFor(
      userId,
      { ...toKitRecord(row), ...snapshot },
      releaseType
    );
  });

/**
 * Makes a stored version current again, as a new version. Its brand, taste
 * session or boards that are gone are dropped.
 */
export const restoreKitVersion = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: kitIdSchema,
      version: z.number().int().positive(),
      /** The kit's current version, as the editor loaded it. */
      current: z.number().int().positive(),
    })
  )
  .handler(async ({ data }): Promise<KitResult<MotionKitRecord>> => {
    const session = await requireSession();
    const userId = session.user.id;
    const row = await findKitRow(userId, data.id);
    if (!row) {
      return { ok: false, error: "not-found" };
    }
    if (row.version !== data.current) {
      return { ok: false, error: "conflict" };
    }
    const stored = await drizzle(env.DB)
      .select({ snapshot: motionKitVersions.snapshot })
      .from(motionKitVersions)
      .where(
        and(
          eq(motionKitVersions.kitId, row.id),
          eq(motionKitVersions.version, data.version)
        )
      )
      .get();
    if (!stored) {
      return { ok: false, error: "not-found" };
    }
    const snapshot = await ownSnapshot(
      userId,
      snapshotOf(stored.snapshot),
      false
    );
    const updated =
      snapshot &&
      (await writeKitVersion(userId, row.id, row.version, snapshot));
    return updated
      ? { ok: true, value: toKitRecord(updated) }
      : { ok: false, error: "conflict" };
  });

/** Makes one of the account's kits its default (what agents get first). */
export const setDefaultKit = createServerFn({ method: "POST" })
  .validator(kitInput)
  .handler(async ({ data }): Promise<KitResult<{ id: string }>> => {
    const session = await requireSession();
    const userId = session.user.id;
    const row = await findKitRow(userId, data.id);
    if (!row) {
      return { ok: false, error: "not-found" };
    }
    const db = drizzle(env.DB);
    // Unset first: a unique index allows one default per account.
    await db.batch([
      db
        .update(motionKits)
        .set({ isDefault: false })
        .where(
          and(
            eq(motionKits.ownerUserId, userId),
            eq(motionKits.isDefault, true)
          )
        ),
      db
        .update(motionKits)
        .set({ isDefault: true })
        .where(
          and(eq(motionKits.id, row.id), eq(motionKits.ownerUserId, userId))
        ),
    ]);
    return { ok: true, value: { id: row.id } };
  });

/** Deletes one of the account's kits. Idempotent. */
export const deleteKit = createServerFn({ method: "POST" })
  .validator(kitInput)
  .handler(async ({ data }) => {
    const session = await requireSession();
    await deleteKitRow(session.user.id, data.id);
    return { id: data.id };
  });

export type KitBriefResult =
  | { ok: true; value: CompiledReleaseBrief }
  | {
      ok: false;
      error: "not-found" | "rate-limited" | ReleaseBriefError["code"];
    };

/**
 * The editor's "Try a brief": a release brief from the saved kit, exactly
 * as `POST /api/pro/kits/{id}/brief` answers it, under the same per-account
 * limit and counted as an editor brief.
 */
export const previewKitBrief = createServerFn({ method: "POST" })
  .validator(z.object({ id: kitIdSchema, request: releaseBriefRequestSchema }))
  .handler(async ({ data }): Promise<KitBriefResult> => {
    const session = await requireSession();
    const userId = session.user.id;
    if (!(await briefAllowed(userId))) {
      return { ok: false, error: "rate-limited" };
    }
    const row = await findKitRow(userId, data.id);
    if (!row) {
      return { ok: false, error: "not-found" };
    }
    const compiled = await compileKitFor(
      userId,
      toKitRecord(row),
      data.request.releaseType
    );
    const result = compileReleaseBrief(compiled.kit, data.request);
    if (!result.ok) {
      return { ok: false, error: result.error.code };
    }
    await recordBrief(userId, "editor");
    return result;
  });

import { env } from "cloudflare:workers";
import { and, asc, desc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { ROUTES } from "@/constants/routes";
import { absoluteUrl } from "@/constants/url";
import catalog from "@/data/motion-catalog.json";
import type { ReleaseType } from "@/lib/board-items";
import type { MotionVideo } from "@/lib/motion-catalog";
import {
  KIT_TASTE_REFERENCES,
  KIT_VERSIONS_KEPT,
  compileMotionKit,
  normalizeReleaseTypes,
} from "@/lib/motion-kit";
import type {
  CompiledMotionKit,
  KitBoard,
  KitSnapshot,
  KitSources,
  KitTasteReference,
  MotionKitRecord,
  MotionKitSummary,
} from "@/lib/motion-kit";

import { loadBoardDetail } from "./boards";
import { boards } from "./db/board-schema";
import { brands } from "./db/brand-schema";
import { motionKitVersions, motionKits } from "./db/kit-schema";
import { tasteSessions } from "./db/taste-schema";

// Server-only Motion Kit storage shared by the /kit server functions and the
// MCP's `/api/mcp/kits` endpoints (src/server/kit-api.ts). Every query is
// scoped to the owner; callers pass the signed-in (or token's) user id.

const database = () => drizzle(env.DB);

// SAFETY: scripts/check-* keep the catalog to the MotionVideo shape; JSON
// imports widen its optional fields.
const VIDEOS = catalog.videos as MotionVideo[];
const videosBySlug = new Map(VIDEOS.map((video) => [video.slug, video]));

export type KitRow = typeof motionKits.$inferSelect;

/** `k_` and 16 URL-safe characters (96 random bits). */
export const newKitId = () =>
  `k_${btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(12))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")}`;

export const toKitRecord = (row: KitRow): MotionKitRecord => ({
  id: row.id,
  name: row.name,
  isDefault: row.isDefault,
  brandId: row.brandId,
  tasteSessionId: row.tasteSessionId,
  releaseTypes: normalizeReleaseTypes(row.releaseTypes),
  rules: row.rules,
  avoid: row.avoid,
  version: row.version,
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

/** One of `userId`'s kits; `"default"` is their default kit. */
export const findKitRow = (userId: string, kitId: string) =>
  database()
    .select()
    .from(motionKits)
    .where(
      and(
        eq(motionKits.ownerUserId, userId),
        kitId === "default"
          ? eq(motionKits.isDefault, true)
          : eq(motionKits.id, kitId)
      )
    )
    .get();

/** `userId`'s kits, default first, then most recently updated. */
export const listKitSummaries = async (
  userId: string
): Promise<MotionKitSummary[]> => {
  const rows = await database()
    .select({ kit: motionKits, brandName: brands.name })
    .from(motionKits)
    .leftJoin(
      brands,
      and(
        eq(brands.id, motionKits.brandId),
        eq(brands.ownerUserId, motionKits.ownerUserId)
      )
    )
    .where(eq(motionKits.ownerUserId, userId))
    .orderBy(desc(motionKits.isDefault), desc(motionKits.updatedAt))
    .all();
  return rows.map(({ kit, brandName }) => ({
    id: kit.id,
    name: kit.name,
    isDefault: kit.isDefault,
    brandName,
    hasTaste: kit.tasteSessionId !== null,
    releaseTypeCount: kit.releaseTypes.length,
    version: kit.version,
    updatedAt: kit.updatedAt.getTime(),
  }));
};

/** The owner's id for each of `ids` that is theirs (brand, session, board). */
const ownedIds = async (
  userId: string,
  ids: {
    brandId: string | null;
    tasteSessionId: string | null;
    boardIds: string[];
  }
) => {
  const db = database();
  const [brand, taste, boardRows] = await Promise.all([
    ids.brandId
      ? db
          .select({ id: brands.id })
          .from(brands)
          .where(
            and(eq(brands.id, ids.brandId), eq(brands.ownerUserId, userId))
          )
          .get()
      : undefined,
    ids.tasteSessionId
      ? db
          .select({ id: tasteSessions.id })
          .from(tasteSessions)
          .where(
            and(
              eq(tasteSessions.id, ids.tasteSessionId),
              eq(tasteSessions.userId, userId)
            )
          )
          .get()
      : undefined,
    ids.boardIds.length > 0
      ? db
          .select({ id: boards.id })
          .from(boards)
          .where(
            and(eq(boards.userId, userId), inArray(boards.id, ids.boardIds))
          )
          .all()
      : [],
  ]);
  return {
    brandId: brand?.id ?? null,
    tasteSessionId: taste?.id ?? null,
    boardIds: new Set(boardRows.map((row) => row.id)),
  };
};

/**
 * Checks a snapshot's ids against the owner. `strict` refuses one that is
 * not theirs (a save); otherwise it is dropped (a restore of an old version
 * whose brand, session or board has since been deleted).
 */
export const ownSnapshot = async (
  userId: string,
  snapshot: KitSnapshot,
  strict: boolean
): Promise<KitSnapshot | null> => {
  const boardIds = [
    ...new Set(
      snapshot.releaseTypes.flatMap((setting) =>
        setting.boardId ? [setting.boardId] : []
      )
    ),
  ];
  const owned = await ownedIds(userId, {
    brandId: snapshot.brandId,
    tasteSessionId: snapshot.tasteSessionId,
    boardIds,
  });
  if (
    strict &&
    (owned.brandId !== snapshot.brandId ||
      owned.tasteSessionId !== snapshot.tasteSessionId ||
      owned.boardIds.size !== boardIds.length)
  ) {
    return null;
  }
  return {
    ...snapshot,
    brandId: owned.brandId,
    tasteSessionId: owned.tasteSessionId,
    releaseTypes: normalizeReleaseTypes(snapshot.releaseTypes).map(
      (setting) => ({
        ...setting,
        boardId:
          setting.boardId && owned.boardIds.has(setting.boardId)
            ? setting.boardId
            : null,
      })
    ),
  };
};

/** `userId`'s boards pinned to a release type, the first per type. */
export const pinnedBoards = async (
  userId: string
): Promise<Map<ReleaseType, string>> => {
  const rows = await database()
    .select({ id: boards.id, releaseType: boards.releaseType })
    .from(boards)
    .where(and(eq(boards.userId, userId), isNotNull(boards.releaseType)))
    .orderBy(asc(boards.position))
    .all();
  const pinned = new Map<ReleaseType, string>();
  for (const row of rows) {
    if (row.releaseType && !pinned.has(row.releaseType)) {
      pinned.set(row.releaseType, row.id);
    }
  }
  return pinned;
};

/** A taste session's profile, if it is `userId`'s. */
export const ownedTasteProfile = async (userId: string, sessionId: string) => {
  const row = await database()
    .select({ profile: tasteSessions.profile })
    .from(tasteSessions)
    .where(
      and(eq(tasteSessions.id, sessionId), eq(tasteSessions.userId, userId))
    )
    .get();
  return row?.profile ?? null;
};

const tasteReferences = (loved: string[], liked: string[]) =>
  [
    ...loved.map((slug) => ({ slug, verdict: "love" as const })),
    ...liked.map((slug) => ({ slug, verdict: "want" as const })),
  ]
    .flatMap(({ slug, verdict }): KitTasteReference[] => {
      const video = videosBySlug.get(slug);
      return video
        ? [
            {
              slug,
              title: video.title,
              url: absoluteUrl(ROUTES.VIDEO.replace("$slug", slug)),
              poster: video.poster,
              preview: video.preview,
              verdict,
            },
          ]
        : [];
    })
    .slice(0, KIT_TASTE_REFERENCES);

const loadBoard = async (
  userId: string,
  boardId: string
): Promise<KitBoard | null> => {
  const detail = await loadBoardDetail(boardId, userId);
  if (!detail?.owner) {
    return null;
  }
  return {
    id: detail.id,
    name: detail.name,
    references: detail.items.map((item) => ({
      kind: item.kind,
      id: item.id,
      title: item.title,
      url: item.external ? item.href : absoluteUrl(item.href),
      poster: item.poster,
      preview: item.preview,
      note: item.note,
    })),
  };
};

/** The brand, taste and boards a kit links, as far as they are still `userId`'s. */
export const resolveKitSources = async (
  userId: string,
  record: MotionKitRecord
): Promise<KitSources> => {
  const boardIds = [
    ...new Set(
      record.releaseTypes.flatMap((setting) =>
        setting.boardId ? [setting.boardId] : []
      )
    ),
  ];
  const [brand, profile, boardList] = await Promise.all([
    record.brandId
      ? database()
          .select()
          .from(brands)
          .where(
            and(eq(brands.id, record.brandId), eq(brands.ownerUserId, userId))
          )
          .get()
      : undefined,
    record.tasteSessionId
      ? ownedTasteProfile(userId, record.tasteSessionId)
      : null,
    Promise.all(boardIds.map((id) => loadBoard(userId, id))),
  ]);
  return {
    brand: brand
      ? {
          name: brand.name,
          domain: brand.domain,
          promise: brand.promise,
          logoUrl: brand.logoUrl,
          palette: brand.palette,
          fonts: brand.fonts,
          voiceNotes: brand.voiceNotes,
        }
      : null,
    taste: profile
      ? {
          profile,
          references: tasteReferences(profile.loved, profile.liked),
        }
      : null,
    boards: Object.fromEntries(
      boardList.flatMap((board) => (board ? [[board.id, board]] : []))
    ),
  };
};

/** A kit compiled for agents: the MCP's answer and the editor's preview. */
export const compileKitFor = async (
  userId: string,
  record: MotionKitRecord,
  releaseType?: ReleaseType | null
): Promise<CompiledMotionKit> =>
  compileMotionKit(
    record,
    await resolveKitSources(userId, record),
    releaseType
  );

export const snapshotOf = (record: KitSnapshot): KitSnapshot => ({
  name: record.name,
  brandId: record.brandId,
  tasteSessionId: record.tasteSessionId,
  releaseTypes: record.releaseTypes,
  rules: record.rules,
  avoid: record.avoid,
});

/**
 * Writes `snapshot` as version `expected + 1` of a kit and records it, in
 * one transaction. Returns the updated row, or null when the kit moved past
 * `expected` (another save got there first: the version's key is taken).
 */
export const writeKitVersion = async (
  userId: string,
  kitId: string,
  expected: number,
  snapshot: KitSnapshot
): Promise<KitRow | null> => {
  const db = database();
  const now = new Date();
  const version = expected + 1;
  try {
    const [updated] = await db.batch([
      db
        .update(motionKits)
        .set({ ...snapshot, version, updatedAt: now })
        .where(
          and(
            eq(motionKits.id, kitId),
            eq(motionKits.ownerUserId, userId),
            eq(motionKits.version, expected)
          )
        )
        .returning(),
      db
        .insert(motionKitVersions)
        .values({ kitId, version, snapshot, createdAt: now }),
      db
        .delete(motionKitVersions)
        .where(
          and(
            eq(motionKitVersions.kitId, kitId),
            lte(motionKitVersions.version, version - KIT_VERSIONS_KEPT)
          )
        ),
    ]);
    return updated[0] ?? null;
  } catch (error) {
    if (String(error).includes("UNIQUE constraint failed")) {
      return null;
    }
    throw error;
  }
};

/**
 * Deletes one of `userId`'s kits; if it was the default, their most
 * recently updated remaining kit becomes the default.
 */
export const deleteKitRow = async (userId: string, kitId: string) => {
  const db = database();
  await db.batch([
    db
      .delete(motionKits)
      .where(and(eq(motionKits.id, kitId), eq(motionKits.ownerUserId, userId))),
    db
      .update(motionKits)
      .set({ isDefault: true })
      .where(
        and(
          eq(
            motionKits.id,
            sql`(SELECT id FROM motion_kits WHERE owner_user_id = ${userId} ORDER BY updated_at DESC LIMIT 1)`
          ),
          sql`NOT EXISTS (SELECT 1 FROM motion_kits WHERE owner_user_id = ${userId} AND is_default = 1)`
        )
      ),
  ]);
};

import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, count, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";

import { SKILL } from "@/constants/skill";
import type { SkillPackId } from "@/constants/skill";
import type { BriefUsage } from "@/lib/brief-usage";

import { getCurrentSession } from "./auth";
import { briefUsageFor } from "./brief-usage";
import { personalTokens } from "./db/token-schema";
import { hashToken } from "./pro-access";
import { skillPacksFor } from "./skills-access";
import { skillPackDetails } from "./skills-api";

// The dashboard's Skills page: the packs the account can download and its
// personal access tokens. Downloads themselves go through /api/pro/skills
// (src/server/skills-api.ts) with the session cookie or a token.

/** A pack as the dashboard lists it. */
export interface SkillPackSummary {
  id: SkillPackId;
  name: string;
  version: string;
  sha256: string;
  size: number;
  skills: string[];
}

/** A token as the dashboard lists it; the token itself is never stored. */
export interface PersonalToken {
  id: string;
  name: string;
  lastFour: string;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface MySkills {
  packs: SkillPackSummary[];
  tokens: PersonalToken[];
  /** Release briefs this month, per source (MCP, tokens, the kit editor). */
  usage: BriefUsage;
  /** This deployment's origin, for the install commands. */
  origin: string;
}

const requireSession = async () => {
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return session;
};

const listTokens = async (userId: string): Promise<PersonalToken[]> => {
  const rows = await drizzle(env.DB)
    .select({
      id: personalTokens.id,
      name: personalTokens.name,
      lastFour: personalTokens.lastFour,
      createdAt: personalTokens.createdAt,
      lastUsedAt: personalTokens.lastUsedAt,
    })
    .from(personalTokens)
    .where(eq(personalTokens.userId, userId))
    .orderBy(desc(personalTokens.createdAt));
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.getTime(),
    lastUsedAt: row.lastUsedAt?.getTime() ?? null,
  }));
};

/** The signed-in account's packs and tokens; `null` when signed out. */
export const getMySkills = createServerFn({ method: "GET" }).handler(
  async (): Promise<MySkills | null> => {
    const session = await getCurrentSession();
    if (!session) {
      return null;
    }
    const [packs, tokens, usage] = await Promise.all([
      skillPacksFor(session.user),
      listTokens(session.user.id),
      briefUsageFor(session.user.id),
    ]);
    return {
      packs: skillPackDetails(packs).map(
        ({ id, name, version, sha256, size, skills }) => ({
          id,
          name,
          version,
          sha256,
          size,
          skills,
        })
      ),
      tokens,
      usage,
      origin: env.BETTER_AUTH_URL,
    };
  }
);

export type CreateTokenResult =
  | { ok: true; token: string; item: PersonalToken }
  | { ok: false; error: "no_access" | "limit" };

/**
 * Creates a personal access token for an account with skill access. The
 * token is returned once and only its SHA-256 is stored.
 */
export const createPersonalToken = createServerFn({ method: "POST" })
  .validator(z.object({ name: z.string().trim().min(1).max(60) }))
  .handler(async ({ data }): Promise<CreateTokenResult> => {
    const session = await requireSession();
    const packs = await skillPacksFor(session.user);
    if (packs.length === 0) {
      return { ok: false, error: "no_access" };
    }
    const db = drizzle(env.DB);
    const [held] = await db
      .select({ value: count() })
      .from(personalTokens)
      .where(eq(personalTokens.userId, session.user.id));
    if ((held?.value ?? 0) >= SKILL.MAX_TOKENS) {
      return { ok: false, error: "limit" };
    }
    // 32 random bytes, base64url: 256 bits, so a plain SHA-256 is safe to
    // store and look up.
    const secret = btoa(
      String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(32)))
    )
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/u, "");
    const token = `${SKILL.TOKEN_PREFIX}${secret}`;
    const item: PersonalToken = {
      id: crypto.randomUUID(),
      name: data.name,
      lastFour: token.slice(-4),
      createdAt: Date.now(),
      lastUsedAt: null,
    };
    await db
      .insert(personalTokens)
      .values({
        id: item.id,
        userId: session.user.id,
        name: item.name,
        tokenHash: await hashToken(token),
        lastFour: item.lastFour,
        createdAt: new Date(item.createdAt),
      })
      .run();
    return { ok: true, token, item };
  });

/** Revokes one of the signed-in account's tokens. Idempotent. */
export const revokePersonalToken = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1).max(100) }))
  .handler(async ({ data }) => {
    const session = await requireSession();
    await drizzle(env.DB)
      .delete(personalTokens)
      .where(
        and(
          eq(personalTokens.id, data.id),
          eq(personalTokens.userId, session.user.id)
        )
      )
      .run();
    return { ok: true };
  });

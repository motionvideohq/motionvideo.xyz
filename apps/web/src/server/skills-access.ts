import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { LEGACY_SKILL_PACK, SKILL, SKILL_PACKS } from "@/constants/skill";
import type { SkillPackId } from "@/constants/skill";

import { getAuth } from "./auth";
import { user } from "./db/schema";
import { personalTokens } from "./db/token-schema";
import { hasPurchased } from "./dodo";
import { hasLivePlan } from "./plans";

// Server-only: who may download the Pro skill packs. A request is the
// account's when it carries `Authorization: Bearer <personal token>` (the
// Claude Code marketplace, curl) or the session cookie (dashboard download
// buttons). A live Pro or Business plan, owned or a Business seat, unlocks
// every pack; a retired Skill Bundle purchase unlocks the pack it sold.

const LAST_USED_INTERVAL_MS = 60 * 60 * 1000;

/** Hex SHA-256 of a personal token: what `personal_token` stores. */
export const hashToken = async (token: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
};

/**
 * The packs an account may download: all with a live plan, the Skill
 * Bundle's pack for its buyers (a Dodo lookup, made only without a plan),
 * otherwise none.
 */
export const skillPacksFor = async (account: {
  id: string;
  email: string;
}): Promise<SkillPackId[]> => {
  if (await hasLivePlan(account)) {
    return SKILL_PACKS.map((pack) => pack.id);
  }
  const legacy = await hasPurchased(account.email).catch(() => false);
  return legacy ? [LEGACY_SKILL_PACK] : [];
};

interface Account {
  id: string;
  email: string;
}

/** The account a personal token belongs to; `null` for an unknown token. */
const tokenAccount = async (token: string): Promise<Account | null> => {
  if (!token.startsWith(SKILL.TOKEN_PREFIX)) {
    return null;
  }
  const db = drizzle(env.DB);
  const row = await db
    .select({
      tokenId: personalTokens.id,
      lastUsedAt: personalTokens.lastUsedAt,
      id: user.id,
      email: user.email,
    })
    .from(personalTokens)
    .innerJoin(user, eq(user.id, personalTokens.userId))
    .where(eq(personalTokens.tokenHash, await hashToken(token)))
    .get();
  if (!row) {
    return null;
  }
  // Shown in the dashboard; written at most hourly, not on every download.
  const now = new Date();
  if (
    !row.lastUsedAt ||
    now.getTime() - row.lastUsedAt.getTime() > LAST_USED_INTERVAL_MS
  ) {
    await db
      .update(personalTokens)
      .set({ lastUsedAt: now })
      .where(eq(personalTokens.id, row.tokenId))
      .run();
  }
  return { id: row.id, email: row.email };
};

const BEARER = /^Bearer\s+(?<token>\S+)\s*$/iu;

type SkillsError = "unauthorized" | "invalid_token" | "no_plan" | "unavailable";

/** A JSON error for the skills API; 401s carry a Bearer challenge. */
export const skillsError = (
  error: SkillsError | "not_found",
  status: number
) => {
  const headers = new Headers({ "Cache-Control": CACHE_CONTROL.PRIVATE });
  if (status === 401) {
    headers.set("WWW-Authenticate", `Bearer realm="${SKILL.MARKETPLACE}"`);
  }
  return Response.json({ error }, { status, headers });
};

export type SkillsAuth =
  | { ok: true; packs: SkillPackId[] }
  | { ok: false; response: Response };

/**
 * Checks a request for the skills API. A bearer token wins over the session;
 * a malformed or revoked token is 401 `invalid_token`, no credentials 401
 * `unauthorized`, no access (to `pack`, when given) 403 `no_plan`, and a
 * failed lookup 503 `unavailable`.
 */
export const authorizeSkills = async (
  request: Request,
  pack?: SkillPackId
): Promise<SkillsAuth> => {
  try {
    const header = request.headers.get("authorization");
    let account: Account | null;
    if (header) {
      const token = BEARER.exec(header)?.groups?.token;
      account = token ? await tokenAccount(token) : null;
      if (!account) {
        return { ok: false, response: skillsError("invalid_token", 401) };
      }
    } else {
      const session = await getAuth().api.getSession({
        headers: request.headers,
      });
      account = session?.user ?? null;
      if (!account) {
        return { ok: false, response: skillsError("unauthorized", 401) };
      }
    }
    const packs = await skillPacksFor(account);
    if (packs.length === 0 || (pack && !packs.includes(pack))) {
      return { ok: false, response: skillsError("no_plan", 403) };
    }
    return { ok: true, packs };
  } catch (error) {
    console.error("Skill access check failed", error);
    return { ok: false, response: skillsError("unavailable", 503) };
  }
};

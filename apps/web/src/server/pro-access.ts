import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { SKILL } from "@/constants/skill";

import { getAuth } from "./auth";
import { user } from "./db/schema";
import { personalTokens } from "./db/token-schema";

// Server-only: who is calling the `/api/pro/*` endpoints (skill packs,
// Motion Kits and release briefs). A request is the account's when it
// carries `Authorization: Bearer <personal token>` (the Claude Code
// marketplace, CI, curl) or the session cookie (dashboard buttons). What
// the account may then read is the caller's `grant`.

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

export interface ProAccount {
  id: string;
  email: string;
}

/** The account a personal token belongs to; `null` for an unknown token. */
const tokenAccount = async (token: string): Promise<ProAccount | null> => {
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
  // Shown in the dashboard; written at most hourly, not on every call.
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

export type ProError =
  | "unauthorized"
  | "invalid_token"
  | "no_plan"
  | "not_found"
  | "unavailable";

/** A JSON error for the `/api/pro` endpoints; 401s carry a Bearer challenge. */
export const proError = (error: ProError, status: number) => {
  const headers = new Headers({ "Cache-Control": CACHE_CONTROL.PRIVATE });
  if (status === 401) {
    headers.set("WWW-Authenticate", `Bearer realm="${SKILL.MARKETPLACE}"`);
  }
  return Response.json({ error }, { status, headers });
};

export type ProAuth<T> =
  | { ok: true; account: ProAccount; grant: T }
  | { ok: false; response: Response };

/**
 * Checks a request for the `/api/pro` endpoints. A bearer token wins over
 * the session; a malformed or revoked token is 401 `invalid_token`, no
 * credentials 401 `unauthorized`, a `grant` of null (no access) 403
 * `no_plan`, and a failed lookup 503 `unavailable`.
 */
export const authorizePro = async <T>(
  request: Request,
  grant: (account: ProAccount) => Promise<T | null>
): Promise<ProAuth<T>> => {
  try {
    const header = request.headers.get("authorization");
    let account: ProAccount | null;
    if (header) {
      const token = BEARER.exec(header)?.groups?.token;
      account = token ? await tokenAccount(token) : null;
      if (!account) {
        return { ok: false, response: proError("invalid_token", 401) };
      }
    } else {
      const session = await getAuth().api.getSession({
        headers: request.headers,
      });
      account = session?.user ?? null;
      if (!account) {
        return { ok: false, response: proError("unauthorized", 401) };
      }
    }
    const granted = await grant(account);
    if (granted === null) {
      return { ok: false, response: proError("no_plan", 403) };
    }
    return { ok: true, account, grant: granted };
  } catch (error) {
    console.error("Pro access check failed", error);
    return { ok: false, response: proError("unavailable", 503) };
  }
};

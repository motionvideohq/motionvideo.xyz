import { requireMcpAuth } from "@better-auth/mcp";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { MCP_RESOURCE, MCP_SCOPE } from "@/constants/oauth";
import { RELEASE_TYPES } from "@/lib/board-items";
import { isReleaseType } from "@/lib/motion-kit";
import type { CompiledMotionKit } from "@/lib/motion-kit";

import { getAuth } from "./auth";
import { user } from "./db/schema";
import { invalidRequest } from "./launch-requests";
import type { InvalidRequest } from "./launch-requests";
import {
  compileKitFor,
  findKitRow,
  listKitSummaries,
  toKitRecord,
} from "./motion-kits";
import { hasLivePlan } from "./plans";

// Server-only: the Motion Kit API (`/api/mcp/kits`) behind the MotionVideo
// MCP server's `list-motion-kits` and `get-motion-kit` tools. Auth and D1
// handling follow src/server/launch-api.ts and src/server/pro-api.ts (read
// its note on `jwksUrl`): the token's `sub` is the account whose kits are
// read, and every call needs a live Pro or Business plan, its own or a
// Business seat. Kits are never logged.

/** A kit as `GET /api/mcp/kits` lists it. */
export interface KitListEntry {
  id: string;
  name: string;
  isDefault: boolean;
  brandName: string | null;
  version: number;
  /** ISO 8601. */
  updatedAt: string;
}

interface KitApiError {
  error: "missing_subject" | "no_plan" | "not_found" | "unavailable";
}

const json = (
  body:
    | { kits: KitListEntry[] }
    | CompiledMotionKit
    | KitApiError
    | InvalidRequest,
  status = 200
) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": CACHE_CONTROL.PRIVATE },
  });

/** Whether a token's `sub` is an account with a live plan or seat. */
const subjectHasPlan = async (userId: string): Promise<boolean> => {
  const account = await drizzle(env.DB)
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .get();
  return account !== undefined && (await hasLivePlan(account));
};

/**
 * Runs `handle` for the token's account when it has a live plan. A missing
 * or invalid token gets `requireMcpAuth`'s 401 challenge; then 403
 * `no_plan` without a live plan, 503 `unavailable` when D1 can't be reached.
 */
const gated = (
  request: Request,
  handle: (request: Request, userId: string) => Promise<Response>
) =>
  requireMcpAuth(
    getAuth(),
    async (authorized, claims) => {
      if (!claims.sub) {
        return json({ error: "missing_subject" }, 401);
      }
      let allowed: boolean;
      try {
        allowed = await subjectHasPlan(claims.sub);
      } catch (error) {
        console.error("Plan lookup failed", error);
        return json({ error: "unavailable" }, 503);
      }
      if (!allowed) {
        return json({ error: "no_plan" }, 403);
      }
      return handle(authorized, claims.sub);
    },
    { requiredScopes: [MCP_SCOPE], resource: MCP_RESOURCE }
  )(request);

/** `GET /api/mcp/kits`: the account's kits, default first. */
export const kitListResponse = (request: Request) =>
  gated(request, async (_authorized, userId) => {
    const kits = await listKitSummaries(userId);
    return json({
      kits: kits.map((kit) => ({
        id: kit.id,
        name: kit.name,
        isDefault: kit.isDefault,
        brandName: kit.brandName,
        version: kit.version,
        updatedAt: new Date(kit.updatedAt).toISOString(),
      })),
    });
  });

/**
 * `GET /api/mcp/kits/{id}?releaseType=`: one kit (`default` for the
 * account's default) compiled for agents, as JSON and Markdown.
 */
export const kitResponse = (request: Request, kitId: string) =>
  gated(request, async (authorized, userId) => {
    const releaseType = new URL(authorized.url).searchParams.get("releaseType");
    if (releaseType !== null && !isReleaseType(releaseType)) {
      return json(
        invalidRequest("Unknown releaseType.", [
          {
            path: "releaseType",
            message: `Expected one of ${RELEASE_TYPES.join(", ")}.`,
          },
        ]),
        422
      );
    }
    const row = await findKitRow(userId, kitId);
    if (!row) {
      return json({ error: "not_found" }, 404);
    }
    return json(await compileKitFor(userId, toKitRecord(row), releaseType));
  });

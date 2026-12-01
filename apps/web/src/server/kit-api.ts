import { requireMcpAuth } from "@better-auth/mcp";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { MCP_RESOURCE, MCP_SCOPE } from "@/constants/oauth";
import { RELEASE_TYPES } from "@/lib/board-items";
import { isReleaseType } from "@/lib/motion-kit";
import type { CompiledMotionKit } from "@/lib/motion-kit";
import {
  BRIEF_MAX_BODY_BYTES,
  compileReleaseBrief,
  releaseBriefRequestSchema,
} from "@/lib/release-brief";
import type { CompiledReleaseBrief } from "@/lib/release-brief";

import { getAuth } from "./auth";
import { user } from "./db/schema";
import { invalidRequest, readBody } from "./launch-requests";
import type { InvalidRequest } from "./launch-requests";
import {
  compileKitFor,
  findKitRow,
  listKitSummaries,
  toKitRecord,
} from "./motion-kits";
import { hasLivePlan } from "./plans";
import { authorizePro } from "./pro-access";

// Server-only: the Motion Kit API. Two front doors, one set of answers:
//
//   /api/mcp/kits…  the MotionVideo MCP server's `list-motion-kits`,
//                   `get-motion-kit` and `brief-motion-video` tools (OAuth
//                   access token; see src/server/launch-api.ts and
//                   src/server/pro-api.ts on `jwksUrl`)
//   /api/pro/kits…  personal tokens (`mvt_…`, CI and curl) or the session,
//                   as /api/pro/skills (src/server/pro-access.ts)
//
//   GET  …/kits                  the account's kits
//   GET  …/kits/{id}             one kit compiled for agents
//   POST …/kits/{id}/brief       a release brief from the kit
//
// Every call needs a live Pro or Business plan, the account's own or a
// Business seat. Kits, notes and briefs are never logged.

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
  error:
    | "missing_subject"
    | "no_plan"
    | "not_found"
    | "rate_limited"
    | "unavailable";
}

const json = (
  body:
    | { kits: KitListEntry[] }
    | CompiledMotionKit
    | CompiledReleaseBrief
    | KitApiError
    | InvalidRequest,
  status = 200,
  headers: Record<string, string> = {}
) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": CACHE_CONTROL.PRIVATE, ...headers },
  });

type KitHandler = (request: Request, userId: string) => Promise<Response>;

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
 * Runs `handle` for the MCP token's account when it has a live plan. A
 * missing or invalid token gets `requireMcpAuth`'s 401 challenge; then 403
 * `no_plan` without a live plan, 503 `unavailable` when D1 can't be reached.
 */
const mcpGated = (request: Request, handle: KitHandler) =>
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

/**
 * Runs `handle` for the personal token's (or session's) account when it has
 * a live plan; the 401, 403 and 503 answers are `authorizePro`'s.
 */
const proGated = async (request: Request, handle: KitHandler) => {
  const auth = await authorizePro(request, async (account) =>
    (await hasLivePlan(account)) ? true : null
  );
  return auth.ok ? handle(request, auth.account.id) : auth.response;
};

const listKits: KitHandler = async (_request, userId) => {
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
};

const getKit =
  (kitId: string): KitHandler =>
  async (request, userId) => {
    const releaseType = new URL(request.url).searchParams.get("releaseType");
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
  };

const RATE_LIMIT_RETRY_SECONDS = 60;

const briefKit =
  (kitId: string): KitHandler =>
  async (request, userId) => {
    // The upload limiter's budget (10 a minute), under its own key: each
    // brief reads the kit's brand, taste and boards from D1.
    const limit = await env.UPLOAD_LIMITER?.limit({
      key: `kit-brief:${userId}`,
    });
    if (limit && !limit.success) {
      return json({ error: "rate_limited" }, 429, {
        "Retry-After": String(RATE_LIMIT_RETRY_SECONDS),
      });
    }
    const parsed = await readBody(
      request,
      releaseBriefRequestSchema,
      BRIEF_MAX_BODY_BYTES
    );
    if (!parsed.ok) {
      return json(parsed.error, 422);
    }
    const row = await findKitRow(userId, kitId);
    if (!row) {
      return json({ error: "not_found" }, 404);
    }
    const compiled = await compileKitFor(
      userId,
      toKitRecord(row),
      parsed.value.releaseType
    );
    const result = compileReleaseBrief(compiled.kit, parsed.value);
    if (!result.ok) {
      const { path, message } = result.error;
      return json(invalidRequest(message, [{ path, message }]), 422);
    }
    return json(result.value);
  };

/** `GET /api/mcp/kits`: the account's kits, default first. */
export const kitListResponse = (request: Request) =>
  mcpGated(request, listKits);

/**
 * `GET /api/mcp/kits/{id}?releaseType=`: one kit (`default` for the
 * account's default) compiled for agents, as JSON and Markdown.
 */
export const kitResponse = (request: Request, kitId: string) =>
  mcpGated(request, getKit(kitId));

/**
 * `POST /api/mcp/kits/{id}/brief`: a release brief (kit + notes → timed
 * beats) as JSON and Markdown; 422 when the kit doesn't make that type or
 * a value is outside its settings.
 */
export const kitBriefResponse = (request: Request, kitId: string) =>
  mcpGated(request, briefKit(kitId));

/** `GET /api/pro/kits`: as `kitListResponse`, for personal tokens. */
export const proKitListResponse = (request: Request) =>
  proGated(request, listKits);

/** `GET /api/pro/kits/{id}`: as `kitResponse`, for personal tokens. */
export const proKitResponse = (request: Request, kitId: string) =>
  proGated(request, getKit(kitId));

/** `POST /api/pro/kits/{id}/brief`: as `kitBriefResponse`, for personal tokens. */
export const proKitBriefResponse = (request: Request, kitId: string) =>
  proGated(request, briefKit(kitId));

import { LEGACY_SKILL_PACK, SKILL_PACKS } from "@/constants/skill";
import type { SkillPackId } from "@/constants/skill";

import { hasPurchased } from "./dodo";
import { hasLivePlan } from "./plans";
import { authorizePro } from "./pro-access";
import type { ProAccount } from "./pro-access";

// Server-only: who may download the Pro skill packs. Callers are identified
// by src/server/pro-access.ts (personal token or session). A live Pro or
// Business plan, owned or a Business seat, unlocks every pack; a retired
// Skill Bundle purchase unlocks the pack it sold.

/**
 * The packs an account may download: all with a live plan, the Skill
 * Bundle's pack for its buyers (a Dodo lookup, made only without a plan),
 * otherwise none.
 */
export const skillPacksFor = async (
  account: ProAccount
): Promise<SkillPackId[]> => {
  if (await hasLivePlan(account)) {
    return SKILL_PACKS.map((pack) => pack.id);
  }
  const legacy = await hasPurchased(account.email).catch(() => false);
  return legacy ? [LEGACY_SKILL_PACK] : [];
};

export type SkillsAuth =
  | { ok: true; packs: SkillPackId[] }
  | { ok: false; response: Response };

/**
 * Checks a request for the skills API (see `authorizePro` for the 401s and
 * 503); no access to any pack, or to `pack` when given, is 403 `no_plan`.
 */
export const authorizeSkills = async (
  request: Request,
  pack?: SkillPackId
): Promise<SkillsAuth> => {
  const auth = await authorizePro(request, async (account) => {
    const packs = await skillPacksFor(account);
    return packs.length === 0 || (pack && !packs.includes(pack)) ? null : packs;
  });
  return auth.ok ? { ok: true, packs: auth.grant } : auth;
};

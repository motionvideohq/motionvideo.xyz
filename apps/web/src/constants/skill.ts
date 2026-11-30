import { LINK } from "@/constants/links";

/**
 * The skill packs every Pro and Business plan (seats included) downloads from
 * the dashboard. `id` is the pack's folder in the private Pro repository's
 * `skills/`, zipped by `pnpm pro:pull`; `skills` lists its skills for the
 * marketing pages (the zips' manifest is the source of truth for downloads).
 */
export const SKILL_PACKS = [
  {
    id: "motion",
    name: "MotionVideo",
    description:
      "Agent skills that teach your coding agent motion design, rendered from code: showreels, intros, title sequences, launch films and feature updates with Remotion, HyperFrames, Editframe or fframes.",
    skills: [
      "motion-video",
      "motion-storyboard",
      "motion-craft",
      "motion-system",
      "motion-review",
      "motion-remotion",
      "motion-hyperframes",
      "motion-editframe",
      "motion-fframes",
    ],
  },
  {
    id: "gta",
    name: "GTA 6 Clip Pack",
    description:
      "GTA-style motion graphics for the gameplay clips you cut: wanted stars, mission cards, beat-synced captions, HUD callouts and impact effects, as an overlay spec your renderer skill builds.",
    skills: [
      "gta-clip",
      "gta-wanted",
      "gta-cards",
      "gta-captions",
      "gta-hud",
      "gta-impact",
    ],
  },
] as const;

export type SkillPackId = (typeof SKILL_PACKS)[number]["id"];

/** The pack a retired Skill Bundle purchase includes. */
export const LEGACY_SKILL_PACK: SkillPackId = "motion";

export const isSkillPackId = (value: string): value is SkillPackId =>
  SKILL_PACKS.some((pack) => pack.id === value);

/** Where Pro skills are delivered: dashboard, API routes and token format. */
export const SKILL = {
  /** The hosted Claude Code marketplace: `/plugin install motion@motionvideo`. */
  MARKETPLACE: "motionvideo",
  MARKETPLACE_PATH: "/api/pro/claude/marketplace.json",
  /** Every pack the caller can download, with versions and sha256. */
  MANIFEST_PATH: "/api/pro/skills",
  /** Personal access tokens start with this, so leaks are easy to spot. */
  TOKEN_PREFIX: "mvt_",
  /** The environment variable the install commands read the token from. */
  TOKEN_ENV: "MOTIONVIDEO_TOKEN",
  /** Tokens one account can hold at once. */
  MAX_TOKENS: 10,
  // The free setup skill (served at /skill.md), open source in the site's
  // repository.
  SETUP_SOURCE: `${LINK.GITHUB_REPO}/blob/main/apps/web/content/skill.md`,
} as const;

/** A pack's zip: `LICENSE.md` and `skills/<skill>/…` at its root. */
export const skillPackPath = (pack: SkillPackId) =>
  `${SKILL.MANIFEST_PATH}/${pack}.zip`;

/** One skill's zip (its folder at the root), for claude.ai uploads. */
export const skillZipPath = (pack: SkillPackId, skill: string) =>
  `${SKILL.MANIFEST_PATH}/${pack}/${skill}.zip`;

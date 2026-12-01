import { unzipSync, zipSync } from "fflate";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { LINK } from "@/constants/links";
import { ROUTES } from "@/constants/routes";
import {
  isSkillPackId,
  SKILL,
  SKILL_PACKS,
  skillPackPath,
  skillZipPath,
} from "@/constants/skill";
import type { SkillPackId } from "@/constants/skill";

import manifest from "./data/skills/manifest.json";
import { proError } from "./pro-access";
import { authorizeSkills } from "./skills-access";

// Server-only: the Pro skills API. `pnpm pro:pull` zips each pack of the
// private Pro repo into `data/skills/<pack>.bin` (imported as bytes, so the
// zips ship inside the Worker and never reach a browser bundle or git) and
// lists them in `data/skills/manifest.json`. Every response needs skill
// access (src/server/skills-access.ts) and is `private, no-store`.
//
//   GET /api/pro/skills                     the caller's packs (manifest)
//   GET /api/pro/skills/<pack>.zip          one pack
//   GET /api/pro/skills/<pack>/<skill>.zip  one skill, for claude.ai uploads
//   GET /api/pro/claude/marketplace.json    the hosted Claude Code marketplace

/** One pack as `pro:pull` recorded it. */
export interface SkillPackManifest {
  pack: string;
  /** The private repo's short commit sha (`sample` for the samples). */
  version: string;
  sha256: string;
  size: number;
  skills: string[];
  files: string[];
}

const PACKS = new Map<string, SkillPackManifest>(
  manifest.packs.map((entry): [string, SkillPackManifest] => [
    entry.pack,
    entry,
  ])
);

/**
 * `packs` with their manifest entries and names, skipping any `pro:pull`
 * didn't zip.
 */
export const skillPackDetails = (packs: readonly SkillPackId[]) =>
  packs.flatMap((id) => {
    const entry = PACKS.get(id);
    const info = SKILL_PACKS.find((pack) => pack.id === id);
    return entry && info
      ? [{ ...entry, id, name: info.name, description: info.description }]
      : [];
  });

// Loaded on first download, not at isolate start.
const ZIPS: Record<SkillPackId, () => Promise<{ default: ArrayBuffer }>> = {
  motion: () => import("./data/skills/motion.bin"),
  gta: () => import("./data/skills/gta.bin"),
};

/** Same fixed timestamp `pro:pull` uses, so a skill zip is reproducible. */
const ZIP_MTIME = new Date(1980, 0, 1);

const ZIP_FILE = /^(?<name>[a-z0-9][a-z0-9-]*)\.zip$/u;

const zipResponse = (
  body: Uint8Array<ArrayBuffer>,
  filename: string,
  etag?: string
) => {
  const headers = new Headers({
    "Cache-Control": CACHE_CONTROL.PRIVATE,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Content-Length": String(body.byteLength),
    "Content-Type": "application/zip",
    "X-Content-Type-Options": "nosniff",
  });
  if (etag) {
    headers.set("ETag", `"${etag}"`);
  }
  return new Response(body, { headers });
};

const PRIVATE = { headers: { "Cache-Control": CACHE_CONTROL.PRIVATE } };

/** The caller's packs with absolute download URLs. */
export const skillsManifestResponse = async (request: Request) => {
  const auth = await authorizeSkills(request);
  if (!auth.ok) {
    return auth.response;
  }
  const { origin } = new URL(request.url);
  return Response.json(
    {
      version: manifest.version,
      packs: skillPackDetails(auth.packs).map(({ id, ...pack }) => ({
        ...pack,
        url: `${origin}${skillPackPath(id)}`,
        skillUrls: Object.fromEntries(
          pack.skills.map((skill) => [
            skill,
            `${origin}${skillZipPath(id, skill)}`,
          ])
        ),
      })),
    },
    PRIVATE
  );
};

/** `file` is `<pack>.zip`. 404 for an unknown pack, before any auth. */
export const skillPackResponse = async (request: Request, file: string) => {
  const pack = ZIP_FILE.exec(file)?.groups?.name ?? "";
  const entry = PACKS.get(pack);
  if (!isSkillPackId(pack) || !entry) {
    return proError("not_found", 404);
  }
  const auth = await authorizeSkills(request, pack);
  if (!auth.ok) {
    return auth.response;
  }
  const { default: zip } = await ZIPS[pack]();
  return zipResponse(
    new Uint8Array(zip),
    `motionvideo-${pack}-${entry.version}.zip`,
    entry.sha256
  );
};

/**
 * One skill of a pack, zipped with its folder at the root as claude.ai's
 * skill upload expects, plus the pack's license inside that folder. `file`
 * is `<skill>.zip`.
 */
export const skillZipResponse = async (
  request: Request,
  pack: string,
  file: string
) => {
  const skill = ZIP_FILE.exec(file)?.groups?.name ?? "";
  const entry = PACKS.get(pack);
  if (!isSkillPackId(pack) || !entry?.skills.includes(skill)) {
    return proError("not_found", 404);
  }
  const auth = await authorizeSkills(request, pack);
  if (!auth.ok) {
    return auth.response;
  }
  const { default: zip } = await ZIPS[pack]();
  const prefix = `skills/${skill}/`;
  const files = unzipSync(new Uint8Array(zip), {
    filter: ({ name }) => name.startsWith(prefix) || name === "LICENSE.md",
  });
  const entries = Object.keys(files)
    .map((name): [string, Uint8Array] => [
      name === "LICENSE.md"
        ? `${skill}/LICENSE.md`
        : `${skill}/${name.slice(prefix.length)}`,
      files[name],
    ])
    .toSorted(([a], [b]) => (a < b ? -1 : 1));
  const body = zipSync(Object.fromEntries(entries), {
    level: 6,
    mtime: ZIP_MTIME,
  });
  // A copy on its own ArrayBuffer, the view a Response body takes.
  return zipResponse(new Uint8Array(body), `${skill}.zip`);
};

/**
 * The hosted Claude Code marketplace: one plugin per pack the caller can
 * download, each an `archive` source pinned by sha256. The zips have no
 * plugin.json, so each entry is its plugin's manifest and Claude Code loads
 * the skills from the zip's `skills/`. Archive downloads authenticate with
 * the `headers` the user set on this marketplace's `url` source (same origin;
 * see /docs/skill), so no token appears here.
 */
export const claudeMarketplaceResponse = async (request: Request) => {
  const auth = await authorizeSkills(request);
  if (!auth.ok) {
    return auth.response;
  }
  const { origin } = new URL(request.url);
  const owner = { name: "MotionVideo", email: LINK.EMAIL, url: origin };
  return Response.json(
    {
      name: SKILL.MARKETPLACE,
      owner,
      description:
        "MotionVideo Pro skill packs: motion design for your coding agent, rendered from code.",
      version: manifest.version,
      plugins: skillPackDetails(auth.packs).map((pack) => ({
        name: pack.id,
        displayName: pack.name,
        description: pack.description,
        version: pack.version,
        author: owner,
        homepage: `${origin}${ROUTES.DOCS_SKILL}`,
        category: "design",
        keywords: ["motion design", "video", "animation", ...pack.skills],
        source: {
          source: "archive",
          url: `${origin}${skillPackPath(pack.id)}`,
          sha256: pack.sha256,
        },
      })),
    },
    PRIVATE
  );
};

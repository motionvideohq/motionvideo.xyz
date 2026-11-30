// Pulls MotionVideo's Pro content into gitignored `src/server/data/`: every
// move prompt, every template prompt, every Launch Videos recipe and every
// skill pack. They are what Pro sells, so they live in the private
// motionvideohq/motionvideo-pro repository, never in this public one. The
// server imports them from `src/server/data/` (server-only, bundled into the
// Worker, never shipped to browsers).
//
// Skill packs: each `skills/<pack>/` folder of the private repo (tracked files
// only) is zipped into `src/server/data/skills/<pack>.bin` and listed in
// `skills/manifest.json` with its version (the private repo's short commit
// sha), sha256 and files. `.bin` makes the Worker import the zip as bytes (a
// Data module); src/server/skills-api.ts serves it to Pro accounts.
//
//   pnpm pro:pull                    pull the latest Pro content
//   PRO_CONTENT_DIR=../motionvideo-pro pnpm pro:pull
//                                    copy from a local checkout instead
//   pnpm pro:pull --require-real     fail unless the real content is in place
//                                    (deploy runs this)
//   pnpm pro:pull --write-samples    rewrite samples/ from the real files,
//                                    redacted (after adding moves, scenes,
//                                    skills or packs)
//
// Access: a local checkout, or `git` over HTTPS with your GitHub credentials
// or MOTIONVIDEO_PRO_GH_TOKEN (read from apps/web/.env locally; a build secret
// on Cloudflare Workers Builds).
// Without access, PRO_CONTENT_SAMPLES=1 installs the redacted samples in
// `src/server/data/samples/` so typecheck and build run (GitHub Actions sets
// it). It is an explicit opt-in, not `CI`: Workers Builds sets CI=true too,
// and a production build on samples would serve "Sample prompt" to Pro users.
// Workers Builds (WORKERS_CI=1) never uses samples; anywhere else a failed
// pull is an error.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { zipSync } from "fflate";

const run = promisify(execFile);
const DATA = path.join(import.meta.dirname, "..", "src", "server", "data");
const SAMPLES = path.join(DATA, "samples");
// Records what is in DATA: `real <commit>` or `sample`.
const MARKER = path.join(DATA, ".pro-content");
const REPO = "github.com/motionvideohq/motionvideo-pro";
const TOKEN = process.env.MOTIONVIDEO_PRO_GH_TOKEN ?? "";
/** Files in the private repo's `data/`, copied to DATA under the same name. */
const FILES = [
  "move-prompts.json",
  "template-prompts.json",
  "launch-recipes.json",
];
const SKILLS = path.join(DATA, "skills");
const SKILL_MANIFEST = path.join(SKILLS, "manifest.json");
/** Skill names per pack, for the sample packs (no skill content). */
const SKILL_SAMPLES = path.join(SAMPLES, "skills.json");
// One timestamp for every zip entry, so the same files always give the same
// bytes and sha256. Zip stores local time, so it is built from local-time
// fields: every timezone writes the same value.
const ZIP_MTIME = new Date(1980, 0, 1);

const args = new Set(process.argv.slice(2));
const log = (message) => console.log(`pro:pull: ${message}`);

const exists = async (file) => {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
};

const marker = async () => {
  if (!(await exists(MARKER))) {
    return "";
  }
  const text = await readFile(MARKER, "utf-8");
  return text.trim();
};

/** Copies every Pro file from `sourceDir` into DATA. */
const copyAll = (sourceDir) =>
  Promise.all(
    FILES.map((file) =>
      copyFile(path.join(sourceDir, file), path.join(DATA, file))
    )
  );

// ── Skill packs ─────────────────────────────────────────────────────────────

// Zip external attributes: a regular file's Unix mode in the high 16 bits.
// Modes 0o100644 and 0o100755.
const FILE_MODE = 0x81_a4 * 0x1_00_00;
const EXECUTABLE_MODE = 0x81_ed * 0x1_00_00;

/**
 * Zips one pack: entries sorted, fixed timestamps, Unix modes kept (scripts
 * stay executable). `files` maps zip paths to `{ data, executable }`.
 */
const zipPack = (files) => {
  const names = Object.keys(files).toSorted();
  const zip = zipSync(
    Object.fromEntries(
      names.map((name) => [
        name,
        [
          files[name].data,
          {
            level: 9,
            mtime: ZIP_MTIME,
            os: 3,
            attrs: files[name].executable ? EXECUTABLE_MODE : FILE_MODE,
          },
        ],
      ])
    )
  );
  return { names, zip };
};

/** Writes every pack's zip and the manifest the server reads. */
const writePacks = async (packs, version) => {
  await rm(SKILLS, { recursive: true, force: true });
  await mkdir(SKILLS, { recursive: true });
  const entries = await Promise.all(
    Object.entries(packs)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(async ([pack, files]) => {
        const { names, zip } = zipPack(files);
        await writeFile(path.join(SKILLS, `${pack}.bin`), zip);
        return {
          pack,
          version,
          sha256: createHash("sha256").update(zip).digest("hex"),
          size: zip.byteLength,
          skills: [
            ...new Set(
              names
                .filter((name) => name.startsWith("skills/"))
                .map((name) => name.split("/")[1])
            ),
          ],
          files: names,
        };
      })
  );
  await writeFile(
    SKILL_MANIFEST,
    `${JSON.stringify({ version, packs: entries }, null, 2)}\n`
  );
  return entries;
};

/**
 * Reads every pack from a checkout of the private repo: the tracked files
 * under `skills/<pack>/`. A pack's top-level files (its `LICENSE.md`) go to
 * the zip root and its skill folders under `skills/`, so the zip holds
 * `LICENSE.md` and `skills/<skill>/…`: a Claude Code plugin as is, and a
 * `skills/` folder other agents unzip. Untracked files, such as a starter's
 * `node_modules`, never get in.
 */
const readPacks = async (root) => {
  const { stdout } = await run(
    "git",
    ["-C", root, "ls-files", "--stage", "-z", "--", "skills"],
    { maxBuffer: 64 * 1024 * 1024 }
  );
  const records = stdout
    .split("\0")
    .filter(Boolean)
    .map((record) => {
      const [meta, file] = record.split("\t");
      const [, pack, ...rest] = file.split("/");
      return { meta, file, pack, rest };
    })
    .filter(({ rest }) => rest.length > 0);
  const contents = await Promise.all(
    records.map(({ file }) => readFile(path.join(root, file)))
  );
  const packs = {};
  for (const [index, { meta, pack, rest }] of records.entries()) {
    packs[pack] ??= {};
    const name = rest.length === 1 ? rest[0] : `skills/${rest.join("/")}`;
    packs[pack][name] = {
      data: contents[index],
      executable: meta.startsWith("100755"),
    };
  }
  if (Object.keys(packs).length === 0) {
    throw new Error(`no skill packs in ${root}/skills`);
  }
  return packs;
};

const SAMPLE_NOTE = "The real skill is Pro content.";

const textFile = (value) => ({ data: new TextEncoder().encode(value) });

/** Sample packs: the real skill names, each with a placeholder SKILL.md. */
const samplePacks = async () => {
  const { packs } = JSON.parse(await readFile(SKILL_SAMPLES, "utf-8"));
  return Object.fromEntries(
    packs.map(({ pack, skills }) => [
      pack,
      {
        "LICENSE.md": textFile(
          `# Sample license\n\nSample pack. ${SAMPLE_NOTE}\n`
        ),
        ...Object.fromEntries(
          skills.map((skill) => [
            `skills/${skill}/SKILL.md`,
            textFile(
              `---\nname: ${skill}\ndescription: Sample skill. ${SAMPLE_NOTE}\n---\n\n# ${skill}\n\nSample skill. ${SAMPLE_NOTE}\n`
            ),
          ])
        ),
      },
    ])
  );
};

// ── Samples ─────────────────────────────────────────────────────────────────

/**
 * The real files, redacted to their shape: every id the code and checkers
 * look up survives, no prompt text or recipe timing does.
 */
const redact = {
  "move-prompts.json": (data) => ({
    prompts: data.prompts.map(({ slug }) => ({
      slug,
      prompt: `Sample prompt for the ${slug} move. The real prompt is Pro content.`,
      parameters: [],
    })),
  }),
  "template-prompts.json": (data) => ({
    prompts: data.prompts.map(({ id }) => ({
      id,
      prompt: `Sample prompt for the ${id} template. The real prompt is Pro content.`,
    })),
  }),
  "launch-recipes.json": (data) => ({
    scenes: data.scenes.map((recipe) => ({
      sceneId: recipe.sceneId,
      version: recipe.version,
      minFrames: recipe.minFrames,
      maxFrames: recipe.maxFrames,
      aspects: recipe.aspects.slice(0, 1),
      inputs: [],
      layers: [{ id: "sample", kind: "text", description: "Sample layer." }],
      events: [
        {
          start: 0,
          layer: "sample",
          action: "Sample beat. The real recipe is Pro content.",
        },
      ],
      entry: { kind: "cut", frames: 0, description: "Sample entry." },
      exit: { kind: "cut", frames: 0, description: "Sample exit." },
      assets: [],
      substitutions: [],
      qa: [],
    })),
    films: data.films.map((recipe) => ({
      filmSlug: recipe.filmSlug,
      version: recipe.version,
      brief: {
        type: "Sample.",
        palette: "Sample.",
        layout: "Sample.",
        audio: "Sample.",
      },
      brandSource: {},
      scenes: recipe.scenes,
    })),
  }),
};

if (args.has("--write-samples")) {
  const current = await marker();
  if (!current.startsWith("real")) {
    console.error(
      "pro:pull: --write-samples needs the real content; run `pnpm pro:pull` first."
    );
    process.exit(1);
  }
  await Promise.all(
    FILES.map(async (file) => {
      const data = JSON.parse(await readFile(path.join(DATA, file), "utf-8"));
      await writeFile(
        path.join(SAMPLES, file),
        `${JSON.stringify(redact[file](data), null, 2)}\n`
      );
      log(`wrote samples/${file}`);
    })
  );
  // Skill names only: no file of any skill is copied.
  const manifest = JSON.parse(await readFile(SKILL_MANIFEST, "utf-8"));
  await writeFile(
    SKILL_SAMPLES,
    `${JSON.stringify(
      { packs: manifest.packs.map(({ pack, skills }) => ({ pack, skills })) },
      null,
      2
    )}\n`
  );
  log("wrote samples/skills.json");
  process.exit(0);
}

// ── Pull ────────────────────────────────────────────────────────────────────

/** Installs the Pro content of a checkout of the private repo. */
const install = async (root, version, label) => {
  await copyAll(path.join(root, "data"));
  await writePacks(await readPacks(root), version);
  await writeFile(MARKER, `${label}\n`);
};

const shortSha = async (dir) => {
  const { stdout } = await run("git", [
    "-C",
    dir,
    "rev-parse",
    "--short",
    "HEAD",
  ]);
  return stdout.trim();
};

const fromGit = async () => {
  const url = TOKEN
    ? `https://x-access-token:${TOKEN}@${REPO}.git`
    : `https://${REPO}.git`;
  const dir = await mkdtemp(path.join(tmpdir(), "motionvideo-pro-"));
  try {
    // Never prompt for a password in scripts or CI.
    await run("git", ["clone", "--quiet", "--depth", "1", url, dir], {
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
    const sha = await shortSha(dir);
    await install(dir, sha, `real ${sha}`);
    return sha;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

const localDir = process.env.PRO_CONTENT_DIR;
try {
  if (localDir) {
    const root = path.resolve(localDir);
    await install(root, await shortSha(root), `real local ${localDir}`);
    log(`copied Pro content from ${localDir}`);
  } else {
    log(`pulled Pro content at ${await fromGit()}`);
  }
} catch (error) {
  // execFile's message repeats the command, clone URL and token included.
  const raw = String(error.stderr || error.message || error);
  const reason = (TOKEN ? raw.replaceAll(TOKEN, "***") : raw)
    .trim()
    .split("\n")
    .at(-1);
  const current = await marker();
  if (args.has("--require-real")) {
    if (current.startsWith("real")) {
      log(`couldn't refresh (${reason}); keeping ${current}`);
      process.exit(0);
    }
    console.error(
      `pro:pull: the real Pro content is required and couldn't be pulled (${reason}).`
    );
    process.exit(1);
  }
  if (current.startsWith("real")) {
    log(`couldn't refresh (${reason}); keeping ${current}`);
  } else if (
    process.env.PRO_CONTENT_SAMPLES === "1" &&
    !process.env.WORKERS_CI
  ) {
    await copyAll(SAMPLES);
    await writePacks(await samplePacks(), "sample");
    await writeFile(MARKER, "sample\n");
    log(
      `no access (${reason}); using the redacted samples (PRO_CONTENT_SAMPLES=1)`
    );
  } else {
    console.error(
      `pro:pull: couldn't pull ${REPO} (${reason}). Ask for access, set ` +
        "MOTIONVIDEO_PRO_GH_TOKEN in apps/web/.env, or point PRO_CONTENT_DIR at a local checkout."
    );
    process.exit(1);
  }
}

const finalMarker = await marker();
if (args.has("--require-real") && !finalMarker.startsWith("real")) {
  console.error(
    "pro:pull: the real Pro content is required; src/server/data holds samples."
  );
  process.exit(1);
}
// Content kept from a pull before skill packs existed has no manifest, and
// the server can't build without one.
if (!(await exists(SKILL_MANIFEST))) {
  console.error(
    "pro:pull: src/server/data/skills is missing; pull again with access to the private repo (or PRO_CONTENT_SAMPLES=1)."
  );
  process.exit(1);
}

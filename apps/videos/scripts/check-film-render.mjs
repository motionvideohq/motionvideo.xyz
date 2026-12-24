import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import modes from "../src/film/modes.json" with { type: "json" };
import film from "../src/film/shots.json" with { type: "json" };

const root = fileURLToPath(new URL("../", import.meta.url));
const webPublic = fileURLToPath(new URL("../../web/public/", import.meta.url));
const work = await mkdtemp(join(tmpdir(), "motionvideo-film-smoke-"));
const assets = join(work, "public");
const frames = join(assets, "film", "preview");
const fonts = join(assets, "fonts", "timeless");
const bundle = join(work, "bundle");
const frame = join(work, "frame.png");
const chrome = join(work, "offline-chrome");
const chromePath = process.env.BROWSER_EXECUTABLE ?? chromium.executablePath();

try {
  const firstTake = join(frames, `${film.shots[0].id}-context`);
  await mkdir(firstTake, { recursive: true });
  await mkdir(fonts, { recursive: true });
  await copyFile(join(webPublic, "og.jpg"), join(firstTake, "0000.jpg"));
  // An open font is enough for the frame-loading probe; no licensed inputs or live site required.
  await copyFile(join(webPublic, "fonts/paper-mono/PaperMono-VF-1.000.woff2"), join(fonts, "TimelessSansVF-1.094.woff2"));
  await writeFile(join(frames, "capture.json"), JSON.stringify({
    fps: modes.preview.fps,
    shots: film.shots.map(({ id }) => ({ id, frames: 1, focus: [{ at: 0, x: film.ui.width / 2, y: film.ui.height / 2 }], detail: null })),
  }));
  // Remotion disables proxies; block non-local name resolution in Chromium itself.
  await writeFile(chrome, '#!/bin/sh\nexec "$FILM_SMOKE_CHROME" "$@" --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE localhost"\n', { mode: 0o700 });
  const opts = { cwd: root, stdio: "inherit", env: { ...process.env, FILM_SMOKE_CHROME: chromePath } };
  execFileSync("pnpm", ["exec", "remotion", "bundle", "src/index.ts", "--disable-ask-ai", "--disable-git-source", "--bundle-cache=false", "--public-dir", assets, "--out-dir", bundle], opts);
  execFileSync("pnpm", ["exec", "remotion", "still", bundle, "LaunchFilmPreview", frame, "--frame=0", "--image-format=png", "--chrome-mode=chrome-for-testing", "--browser-executable", chrome, "--disable-ask-ai", "--timeout=12000"], opts);
  const png = await readFile(frame);
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16), modes.preview.width);
  assert.equal(png.readUInt32BE(20), modes.preview.height);
} finally {
  await rm(work, { recursive: true, force: true });
}

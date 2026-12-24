# Contributing to MotionVideo

Use the Node version range and pnpm version in [`package.json`](./package.json).

## Getting started

```bash
git clone https://github.com/motionvideohq/motionvideo.xyz.git
cd motionvideo.xyz
pnpm install
cp apps/web/.env.example apps/web/.env
pnpm --filter @motionvideo/web db:migrate:local
PRO_CONTENT_SAMPLES=1 pnpm dev
```

Open [localhost:3000](http://localhost:3000). The redacted samples let you work without access to the private Pro prompts; contributors with access can omit `PRO_CONTENT_SAMPLES=1`.

### Environment variables

Use [`.env.example`](./apps/web/.env.example) to configure optional integrations. Never commit credentials.

### Local database

When you change a Drizzle schema, generate a migration and apply it:

```bash
pnpm --filter @motionvideo/web db:generate
pnpm --filter @motionvideo/web db:migrate:local
```

### Cloudflare preview database

Branch previews share the `motionvideo-preview` D1 database. Workers Builds does not apply its migrations. Before testing a preview that needs a new schema, run:

```bash
pnpm --filter @motionvideo/web db:migrate:preview
```

This targets preview only. If the preview already hit a database error during Better Auth initialization, redeploy it after migrating: the Worker keeps its auth instance for the lifetime of the isolate.

## Development

The [web app](./apps/web/package.json) and [video project](./apps/videos/package.json) list their commands in their manifests.

`pnpm deploy` and `db:migrate:remote` touch production resources; leave them to maintainers.

### Changelog entries

Follow an existing [changelog entry](./apps/web/content/changelog/model-and-type-pages.mdx). Use Markdown headings for the table of contents and locale-free internal links so the renderer can localize them. Verify the body and direct navigation in the browser.

### Remotion videos

The videos in `apps/videos` render with Remotion. Open the project in Remotion Studio:

```bash
pnpm studio
```

If Studio fails because the licensed Timeless font is missing, pull the website font first:

```bash
pnpm --filter @motionvideo/web fonts:pull
```

The launch film (`src/film`) records the site's real components from the dev-only `/film` page. Start `pnpm dev` in `apps/web`, then, in `apps/videos`:

```bash
pnpm film:capture   # record the 30 fps, half-scale takes
pnpm film:foley     # render the sound effects (sets up Earshot on first run)
pnpm film:preview   # out/launch-film-preview.mp4, 960×540
pnpm film:render    # re-record at 60 fps, then out/launch-film.mp4, 1920×1080
```

The video commands are separate from the website build.

## Checks

The [CI workflow](./.github/workflows/ci.yml) runs lint, typecheck, and build. Report any manual verification or limits in your pull request.

## Generated files

Change their source instead of editing these by hand:

- Better Auth: regenerate `apps/web/src/server/db/schema.ts` with `pnpm --filter @motionvideo/web auth:schema`.
- Database: generate migrations with `pnpm --filter @motionvideo/web db:generate`. Apply them locally before testing.
- Router: change route files, not `routeTree.gen.ts`; the web app regenerates it.

## Fonts and media

Keep large media in the configured R2 bucket. If the licensed Timeless font cannot be pulled, set `FONT_SRC` to a licensed source URL or place the files in `apps/web/public/fonts/timeless/` locally.

## Pro prompts

Real prompts live in `motionvideohq/motionvideo-pro`. Use a local checkout via `PRO_CONTENT_DIR` or configure read-only access via `MOTIONVIDEO_PRO_GH_TOKEN` (a **build secret** in Workers Builds). Only the redacted samples are tracked here.

## Before opening a pull request

Link an issue and check for duplicate work. For non-trivial changes, agree on direction in the issue before coding. Keep the pull request focused on one concrete use case, explain the behavior change, and attach a screenshot or recording for visible UI changes.

## Developer Certificate of Origin (DCO)

Contributions use the [Developer Certificate of Origin](https://developercertificate.org/). Sign off each commit with `git commit -s`; the sign-off attests to your right to submit the contribution.

## Reporting bugs and requesting features

Use the [issue templates](https://github.com/motionvideohq/motionvideo.xyz/issues/new/choose). For security issues, **do not open a public issue** — follow [SECURITY.md](./SECURITY.md).

## Code of conduct

This project follows the [Code of Conduct](./CODE_OF_CONDUCT.md). By participating, you agree to uphold it.

## License

The website source is licensed under the [MIT License](./LICENSE). By contributing, you agree that your contributions will be licensed under the same license (inbound = outbound). The MotionVideo skill pack, brand name, and logomark are not covered by the MIT license.

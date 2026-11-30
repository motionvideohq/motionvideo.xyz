import { createFileRoute } from "@tanstack/react-router";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { JOB_TYPES } from "@/constants/jobs";
import { LAUNCH_VIDEOS_LIVE } from "@/constants/launch-videos";
import { DEFAULT_LOCALE, LOCALES, localizedPath } from "@/constants/locales";
import {
  categoryPath,
  colorPath,
  comparePath,
  creatorPath,
  launchFilmPath,
  modelPath,
  ROUTES,
  STATIC_PAGES,
  typePath,
  videoPath,
} from "@/constants/routes";
import { absoluteUrl } from "@/constants/url";
import catalog from "@/data/motion-catalog.json";
import { CHANGELOG_ENTRIES } from "@/lib/changelog";
import { COMPETITORS } from "@/lib/compare";
import { DESIGN_COMPONENT_PAGES, DESIGN_FOUNDATIONS } from "@/lib/design";
import { DIRECTORY_CATEGORIES } from "@/lib/directories";
import { LAUNCH_FILMS } from "@/lib/launch-catalog";
import {
  MOTION_CATEGORIES,
  MOTION_MODELS,
  MOTION_TYPES,
  motionModelSlug,
} from "@/lib/motion-catalog";
import { INDEXED_MOTION_CREATORS } from "@/lib/motion-creators";
import { COLOR_PAGES } from "@/lib/motion-video-route";
import { MOVE_FAMILIES } from "@/lib/move-families";
import { MOVES, movePath } from "@/lib/moves";
import { PROMPT_TEMPLATES, templatePath } from "@/lib/prompt-templates";
import { API_REFERENCE_PATHS } from "@/server/openapi";

// Public, canonical pages only: signed-in pages (/dashboard/…), redirects
// (/studios, /tools/skills), and utility pages (/checkout, /welcome) stay out.
// Videos carry their publish date as `lastmod`; the rest change with deploys.
const PAGES: { lastmod?: string; path: string }[] = [
  { path: ROUTES.HOME },
  ...MOTION_CATEGORIES.map((category) => ({
    path: categoryPath(category),
  })),
  // One page per model and per type, for those with videos.
  ...MOTION_MODELS.filter((model) =>
    catalog.videos.some((video) => video.model === model)
  ).map((model) => ({
    path: modelPath(motionModelSlug(model)),
  })),
  ...MOTION_TYPES.filter((type) =>
    catalog.videos.some((video) => video.tags.includes(type))
  ).map((type) => ({ path: typePath(type) })),
  // Colour pages already leave out colours too rare to have one.
  ...COLOR_PAGES.map((color) => ({
    path: colorPath(color.slug),
  })),
  { path: ROUTES.CREATORS },
  ...INDEXED_MOTION_CREATORS.map((creator) => ({
    path: creatorPath(creator.handle),
  })),
  ...catalog.videos.map((video) => ({
    lastmod: video.date,
    path: videoPath(video.slug),
  })),
  // The customizer, and one page per video with a prompt.
  { path: ROUTES.CUSTOMIZE },
  ...catalog.videos
    .filter((video) => video.prompt)
    .map((video) => ({ path: `${ROUTES.CUSTOMIZE}/${video.slug}` })),
  { path: ROUTES.TOOLS },
  ...DIRECTORY_CATEGORIES.tool.map((category) => ({
    path: `${ROUTES.TOOLS}/${category.slug}`,
  })),
  { path: ROUTES.CREATIVES },
  ...DIRECTORY_CATEGORIES.studio.map((category) => ({
    path: `${ROUTES.CREATIVES}/${category.slug}`,
  })),
  { path: ROUTES.SKILLS },
  ...DIRECTORY_CATEGORIES.skill.map((category) => ({
    path: `${ROUTES.SKILLS}/${category.slug}`,
  })),
  { path: ROUTES.EXTRAS },
  ...DIRECTORY_CATEGORIES.extra.map((category) => ({
    path: `${ROUTES.EXTRAS}/${category.slug}`,
  })),
  { path: ROUTES.JOBS },
  ...JOB_TYPES.map((type) => ({ path: `${ROUTES.JOBS}/${type}` })),
  { path: ROUTES.SPONSOR },
  { path: ROUTES.PRO },
  { path: ROUTES.MOTIONVIDEO_SKILL },
  { path: ROUTES.MOTIONVIDEO_MCP },
  // Comparisons carry the date their sources were checked.
  { path: ROUTES.COMPARE },
  ...COMPETITORS.map((competitor) => ({
    lastmod: competitor.checkedOn,
    path: comparePath(competitor.slug),
  })),
  { path: ROUTES.MOVES },
  ...MOVE_FAMILIES.map((family) => ({
    path: `${ROUTES.MOVES}/${family}`,
  })),
  ...MOVES.map((move) => ({ path: movePath(move) })),
  // Launch Videos and each film, once the section is live. A scene is a
  // `?scene=` view of its film, not a page of its own; the composer is
  // personal and stays out.
  ...(LAUNCH_VIDEOS_LIVE
    ? [
        { path: ROUTES.LAUNCH_VIDEOS },
        ...LAUNCH_FILMS.map((film) => ({
          lastmod: film.publishedAt,
          path: launchFilmPath(film.slug),
        })),
      ]
    : []),
  { path: ROUTES.TEMPLATES },
  ...PROMPT_TEMPLATES.map((template) => ({ path: templatePath(template) })),
  // The taste session; each profile's share page (/taste/$id) is personal.
  { path: ROUTES.TASTE },
  // Docs pages (content/docs/*.mdx) and the API reference generated from
  // src/server/openapi.ts.
  ...[
    ROUTES.DOCS,
    ROUTES.DOCS_MCP,
    ROUTES.DOCS_SKILL,
    ROUTES.DOCS_MOVES,
    ROUTES.DOCS_TEMPLATES,
    ROUTES.DOCS_PLANS,
    ROUTES.DOCS_API,
    ...API_REFERENCE_PATHS,
  ].map((path) => ({ path })),
  ...STATIC_PAGES.map((page) => ({ path: page })),
  ...DESIGN_FOUNDATIONS.map((foundation) => ({
    path: foundation.url,
  })),
  // Registry component pages (content/design/components/*.mdx).
  ...DESIGN_COMPONENT_PAGES.map((page) => ({ path: page.url })),
  ...CHANGELOG_ENTRIES.map((entry) => ({
    lastmod: entry.data.date,
    path: entry.url,
  })),
];

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => {
        // Every page is listed once per locale, and each entry advertises all
        // its translations plus an x-default.
        const urls = LOCALES.flatMap((locale) =>
          PAGES.map(({ lastmod, path }) => {
            const localized = localizedPath(path, locale);
            const alternates = [
              ...LOCALES.map((alternate) => {
                const href = absoluteUrl(localizedPath(path, alternate));
                return `    <xhtml:link rel="alternate" hreflang="${alternate}" href="${href}" />`;
              }),
              `    <xhtml:link rel="alternate" hreflang="x-default" href="${absoluteUrl(localizedPath(path, DEFAULT_LOCALE))}" />`,
            ];
            return [
              "  <url>",
              `    <loc>${absoluteUrl(localized)}</loc>`,
              ...alternates,
              ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
              "  </url>",
            ].join("\n");
          })
        );
        const body = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
          ...urls,
          "</urlset>",
          "",
        ].join("\n");
        return new Response(body, {
          headers: {
            "Cache-Control": CACHE_CONTROL.PUBLIC_HOUR,
            "Content-Type": "application/xml; charset=utf-8",
          },
        });
      },
    },
  },
});

import { getIntlayer } from "intlayer";
import type { LocalesValues } from "intlayer";

import { JOB_TYPES } from "@/constants/jobs";
import { LAUNCH_VIDEOS_LIVE } from "@/constants/launch-videos";
import { DEFAULT_LOCALE, LOCALES, localizedPath } from "@/constants/locales";
import {
  categoryPath,
  colorPath,
  comparePath,
  creatorPath,
  examplePath,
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
import type { MotionVideo } from "@/lib/motion-catalog";
import { INDEXED_MOTION_CREATORS } from "@/lib/motion-creators";
import { COLOR_PAGES, fillTemplate } from "@/lib/motion-video-route";
import { MOVE_FAMILIES } from "@/lib/move-families";
import { MOVES, movePath } from "@/lib/moves";
import { PROMPT_TEMPLATES, templatePath } from "@/lib/prompt-templates";

import { EXAMPLE_PAGES } from "./example-functions";
import { API_REFERENCE_PATHS } from "./openapi";

// The sitemap: /sitemap.xml is an index of section sitemaps at
// /sitemap/<section>-<n>.xml. Every page is listed once per locale, and each
// entry advertises all its translations plus an x-default (ten links, so an
// entry runs 1–2 KB). Sitemaps allow 50,000 URLs and 50 MB each; 10,000
// entries per file keeps each one near 20 MB at most as the catalog grows.
const MAX_URLS_PER_SITEMAP = 10_000;

/** Handles with an indexed creator page, by lowercased handle. */
const INDEXED_CREATORS = new Map(
  INDEXED_MOTION_CREATORS.map((creator) => [
    creator.handle.toLowerCase(),
    creator.handle,
  ])
);

const videos: MotionVideo[] = catalog.videos;

interface SitemapPage {
  path: string;
  lastmod?: string;
  /** The gallery video the page plays, for its video sitemap entry. */
  video?: MotionVideo;
}

// Public, canonical pages only: signed-in pages (/dashboard/…), redirects
// (/studios, /tools/skills), and utility pages (/checkout, /welcome) stay out.
// Videos carry their publish date as `lastmod`; the rest change with deploys.
const PAGES: SitemapPage[] = [
  // The product landing first, then the gallery and its collection pages.
  { path: ROUTES.HOME },
  { path: ROUTES.GALLERY },
  ...MOTION_CATEGORIES.map((category) => ({
    path: categoryPath(category),
  })),
  // One page per model and per type, for those with videos.
  ...MOTION_MODELS.filter((model) =>
    videos.some((video) => video.model === model)
  ).map((model) => ({
    path: modelPath(motionModelSlug(model)),
  })),
  ...MOTION_TYPES.filter((type) =>
    videos.some((video) => video.tags.includes(type))
  ).map((type) => ({ path: typePath(type) })),
  // Colour pages already leave out colours too rare to have one.
  ...COLOR_PAGES.map((color) => ({
    path: colorPath(color.slug),
  })),
  { path: ROUTES.CREATORS },
  ...INDEXED_MOTION_CREATORS.map((creator) => ({
    path: creatorPath(creator.handle),
  })),
  // Collection pages from catalog facets, each above its minimum size, and
  // the catalog's figures.
  { path: ROUTES.EXAMPLES },
  ...EXAMPLE_PAGES.map(({ slug }) => ({ path: examplePath(slug) })),
  { path: ROUTES.BENCHMARKS },
  // The customizer, and one page per video with a prompt.
  { path: ROUTES.CUSTOMIZE },
  ...videos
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
    ROUTES.DOCS_MOTION_KIT,
    ROUTES.DOCS_RELEASE_VIDEOS,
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

// Each gallery video's page, with the video it plays.
const VIDEO_PAGES: SitemapPage[] = videos.map((video) => ({
  lastmod: video.date,
  path: videoPath(video.slug),
  video,
}));

/** Sitemap sections, each split into files of MAX_URLS_PER_SITEMAP URLs. */
const SECTIONS = { pages: PAGES, videos: VIDEO_PAGES };

interface SitemapEntry {
  page: SitemapPage;
  locale: LocalesValues;
}

const chunk = <Item>(items: Item[], size: number): Item[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size)
  );

// Every section's entries (each page once per locale), split into files.
const FILES = new Map<string, SitemapEntry[]>(
  Object.entries(SECTIONS).flatMap(([section, pages]) =>
    chunk(
      LOCALES.flatMap((locale) => pages.map((page) => ({ locale, page }))),
      MAX_URLS_PER_SITEMAP
    ).map((entries, index): [string, SitemapEntry[]] => [
      `${section}-${index + 1}.xml`,
      entries,
    ])
  )
);

// `&` first, so the other replacements' entities stay intact.
const escapeXml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

// Google allows 2,048 characters of description and 32 tags per video.
const MAX_VIDEO_DESCRIPTION = 2048;
const MAX_VIDEO_TAGS = 32;

/**
 * A gallery video's `<video:video>` block (Google's video sitemap tags), in
 * the page's language: the description is the page's own (as in its
 * VideoObject JSON-LD). The catalog has no durations, so none is given.
 */
const videoTags = (video: MotionVideo, locale: LocalesValues) => {
  const meta = getIntlayer("gallery-meta", locale).video;
  const description =
    video.description ??
    fillTemplate(video.prompt ? meta.descriptionWithPrompt : meta.description, {
      handle: video.handle,
      title: video.title,
    });
  // `info` must be on this site: the creator's page, when it is indexed.
  const creator = INDEXED_CREATORS.get(video.handle.toLowerCase());
  const uploaderInfo = creator
    ? ` info="${escapeXml(absoluteUrl(localizedPath(creatorPath(creator), locale)))}"`
    : "";
  return [
    "    <video:video>",
    `      <video:thumbnail_loc>${escapeXml(absoluteUrl(video.poster))}</video:thumbnail_loc>`,
    `      <video:title>${escapeXml(video.title)}</video:title>`,
    `      <video:description>${escapeXml(description.slice(0, MAX_VIDEO_DESCRIPTION))}</video:description>`,
    `      <video:content_loc>${escapeXml(absoluteUrl(video.video))}</video:content_loc>`,
    `      <video:publication_date>${video.date}</video:publication_date>`,
    ...video.contentTags
      .slice(0, MAX_VIDEO_TAGS)
      .map((tag) => `      <video:tag>${escapeXml(tag)}</video:tag>`),
    `      <video:uploader${uploaderInfo}>${escapeXml(video.creatorName ?? `@${video.handle}`)}</video:uploader>`,
    "    </video:video>",
  ];
};

const urlEntry = ({ page, locale }: SitemapEntry) => {
  const href = (target: LocalesValues) =>
    escapeXml(absoluteUrl(localizedPath(page.path, target)));
  return [
    "  <url>",
    `    <loc>${href(locale)}</loc>`,
    ...LOCALES.map(
      (alternate) =>
        `    <xhtml:link rel="alternate" hreflang="${alternate}" href="${href(alternate)}" />`
    ),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${href(DEFAULT_LOCALE)}" />`,
    ...(page.lastmod ? [`    <lastmod>${page.lastmod}</lastmod>`] : []),
    ...(page.video ? videoTags(page.video, locale) : []),
    "  </url>",
  ].join("\n");
};

/** One section file's XML, e.g. `videos-1.xml`; `null` when there is none. */
export const sitemapFile = (name: string): string | null => {
  const entries = FILES.get(name);
  if (!entries) {
    return null;
  }
  const hasVideos = entries.some(({ page }) => page.video);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"${
      hasVideos
        ? ' xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"'
        : ""
    }>`,
    ...entries.map(urlEntry),
    "</urlset>",
    "",
  ].join("\n");
};

/**
 * The sitemap index: every section file at `/sitemap/<name>`. A file's
 * `lastmod` is its newest entry's, given only when every entry has one (the
 * other pages change with deploys).
 */
export const sitemapIndex = (): string =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...[...FILES].map(([name, entries]) => {
      const dates = entries.map(({ page }) => page.lastmod);
      const lastmod = dates.every(Boolean)
        ? dates.toSorted().at(-1)
        : undefined;
      return [
        "  <sitemap>",
        `    <loc>${escapeXml(absoluteUrl(`/sitemap/${name}`))}</loc>`,
        ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
        "  </sitemap>",
      ].join("\n");
    }),
    "</sitemapindex>",
    "",
  ].join("\n");

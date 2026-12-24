import { createServerFn } from "@tanstack/react-start";

import type { MotionVideo } from "@/lib/motion-catalog";

// Server-only: the gallery videos the landing page (/) shows as proof, read
// from the catalog the MCP serves. The catalog is ~1 MB, so only the few
// cards' posters, previews and titles reach the browser.

export type PlatformVideo = Pick<
  MotionVideo,
  "slug" | "title" | "handle" | "poster" | "preview" | "width" | "height"
>;

export interface PlatformShowcase {
  /** Cards for the taste step's swipe stack, top card first. */
  taste: PlatformVideo[];
  /** The example kit's references. */
  references: PlatformVideo[];
  /** The library strip. */
  library: PlatformVideo[];
}

const TASTE_COUNT = 3;
const REFERENCE_COUNT = 2;
const LIBRARY_COUNT = 4;

// 16:9 within rounding (1923×1080 exists), so every card shares one shape.
const isWide = (video: MotionVideo) =>
  Math.abs(video.width / video.height - 16 / 9) < 0.01;

const toCard = ({
  slug,
  title,
  handle,
  poster,
  preview,
  width,
  height,
}: MotionVideo): PlatformVideo => ({
  slug,
  title,
  handle,
  poster,
  preview,
  width,
  height,
});

// Newest 16:9 entries with a shared prompt (a stable sort, so same-day
// entries keep catalog order): product UI for the taste and kit examples,
// the library from the rest of the gallery.
const buildShowcase = (videos: MotionVideo[]): PlatformShowcase => {
  const candidates = videos
    .filter((video) => isWide(video) && video.prompt)
    .toSorted((a, b) => b.date.localeCompare(a.date));
  const productUi = candidates.filter((video) =>
    video.contentTags.includes("product-ui")
  );
  const taste = productUi.slice(0, TASTE_COUNT);
  const references = productUi.slice(
    TASTE_COUNT,
    TASTE_COUNT + REFERENCE_COUNT
  );
  const used = new Set([...taste, ...references].map((video) => video.slug));
  const library = candidates
    .filter(
      (video) =>
        !used.has(video.slug) && !video.contentTags.includes("product-ui")
    )
    .slice(0, LIBRARY_COUNT);
  return {
    taste: taste.map(toCard),
    references: references.map(toCard),
    library: library.map(toCard),
  };
};

// Built once per worker, on first use. Imported dynamically, as in
// mcp-landing-functions.ts: the dev server-function compiler fails parsing
// a statically imported JSON module as code.
let showcase: Promise<PlatformShowcase> | undefined;
const loadShowcase = async () => {
  const { default: catalog } = await import("@/data/motion-catalog.json");
  return buildShowcase(catalog.videos);
};

/** Real catalog entries for the landing page's step and library visuals. */
export const getPlatformShowcase = createServerFn({ method: "GET" }).handler(
  () => {
    showcase ??= loadShowcase();
    return showcase;
  }
);

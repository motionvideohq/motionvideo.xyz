import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import catalog from "@/data/motion-catalog.json";
import {
  catalogBenchmarks,
  collectionVideos,
  exampleCollectionsWithPages,
  summarizeVideos,
} from "@/lib/example-collections";
import type {
  CatalogBenchmarks,
  CreatorCount,
  ExampleSlug,
  VideoSummary,
} from "@/lib/example-collections";
import type { MotionColor, MotionVideo } from "@/lib/motion-catalog";
import { INDEXED_MOTION_CREATORS } from "@/lib/motion-creators";
import { COLOR_PAGES } from "@/lib/motion-video-route";

// Server-only, like template-functions.ts: the /examples and /benchmarks
// pages get their slice and figures, not the ~1 MB catalog.

const videos: MotionVideo[] = catalog.videos;

/** The collections with a page, `/examples/$slug`, and their video counts. */
export const EXAMPLE_PAGES = exampleCollectionsWithPages(videos);

/** The day the catalog was last imported, which every figure is as of. */
const CATALOG_DATE = catalog.importedAt.slice(0, 10);

const INDEXED_CREATORS = new Set(
  INDEXED_MOTION_CREATORS.map((creator) => creator.handle.toLowerCase())
);

/** A top creator, and whether they have an indexed `/creators/$creator` page. */
export interface LinkedCreator extends CreatorCount {
  indexed: boolean;
}

const linkCreators = (creators: CreatorCount[]): LinkedCreator[] =>
  creators.map((creator) => ({
    ...creator,
    indexed: INDEXED_CREATORS.has(creator.handle.toLowerCase()),
  }));

export interface ExampleIndexEntry {
  slug: ExampleSlug;
  count: number;
  cover: Pick<MotionVideo, "poster" | "width" | "height">;
}

/** Every collection with a page and its cover, for the /examples index. */
export const getExampleIndex = createServerFn({ method: "GET" }).handler(
  (): ExampleIndexEntry[] =>
    EXAMPLE_PAGES.map(({ slug, count }) => {
      const [cover] = collectionVideos(slug, videos);
      return {
        count,
        cover: {
          height: cover.height,
          poster: cover.poster,
          width: cover.width,
        },
        slug,
      };
    })
);

export interface ExampleCollectionData {
  slug: ExampleSlug;
  /** ISO date the figures are as of. */
  catalogDate: string;
  summary: Omit<VideoSummary, "topCreators"> & { topCreators: LinkedCreator[] };
  /** Newest first. */
  videos: MotionVideo[];
  /** The other collections with a page. */
  related: { slug: ExampleSlug; count: number }[];
}

/**
 * One collection's videos and the facts its intro and FAQ are written from;
 * `null` for a slug without a page.
 */
export const getExampleCollection = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().min(1).max(100) }))
  .handler(({ data }): ExampleCollectionData | null => {
    const page = EXAMPLE_PAGES.find(({ slug }) => slug === data.slug);
    if (!page) {
      return null;
    }
    const list = collectionVideos(page.slug, videos);
    const summary = summarizeVideos(list);
    return {
      catalogDate: CATALOG_DATE,
      related: EXAMPLE_PAGES.filter(({ slug }) => slug !== page.slug),
      slug: page.slug,
      summary: { ...summary, topCreators: linkCreators(summary.topCreators) },
      videos: list,
    };
  });

export interface CatalogBenchmarksData extends CatalogBenchmarks {
  /** ISO date the figures are as of. */
  catalogDate: string;
  topCreators: LinkedCreator[];
  /** Pages the figures link to (every category with videos has one). */
  colorPages: MotionColor["slug"][];
  examplePages: { slug: ExampleSlug; count: number }[];
}

/** The /benchmarks figures over the whole catalog. */
export const getCatalogBenchmarks = createServerFn({ method: "GET" }).handler(
  (): CatalogBenchmarksData => {
    const benchmarks = catalogBenchmarks(videos);
    return {
      ...benchmarks,
      catalogDate: CATALOG_DATE,
      colorPages: COLOR_PAGES.map((color) => color.slug),
      examplePages: EXAMPLE_PAGES,
      topCreators: linkCreators(benchmarks.summary.topCreators),
    };
  }
);

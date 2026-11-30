/// <reference types="node" />
// Run: pnpm --filter @motionvideo/web test
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import catalog from "../src/data/motion-catalog.json" with { type: "json" };
import {
  EXAMPLE_COLLECTIONS,
  MIN_COLLECTION_VIDEOS,
  aspectRatioName,
  catalogBenchmarks,
  collectionVideos,
  exampleCollectionsWithPages,
  resolutionName,
  summarizeVideos,
  videoOrientation,
} from "../src/lib/example-collections.ts";
import {
  MOTION_CATEGORIES,
  MOTION_COLORS,
  MOTION_MODELS,
  MOTION_TYPES,
  filterMotionVideos,
  motionModelSlug,
} from "../src/lib/motion-catalog.ts";
import type { MotionVideo } from "../src/lib/motion-catalog.ts";

const VIDEOS: MotionVideo[] = catalog.videos;

// The gallery's own single-facet pages: a collection that mostly repeats
// one of them would be a duplicate page.
const EXISTING_PAGES: { path: string; slugs: Set<string> }[] = [
  ...MOTION_CATEGORIES.map((category) => ({
    path: `/category/${category}`,
    videos: filterMotionVideos(VIDEOS, { category }),
  })),
  ...MOTION_MODELS.map((model) => ({
    path: `/model/${motionModelSlug(model)}`,
    videos: filterMotionVideos(VIDEOS, { model: motionModelSlug(model) }),
  })),
  ...MOTION_TYPES.map((type) => ({
    path: `/type/${type}`,
    videos: filterMotionVideos(VIDEOS, { type }),
  })),
  ...MOTION_COLORS.map((color) => ({
    path: `/color/${color.slug}`,
    videos: filterMotionVideos(VIDEOS, { color: color.hex }),
  })),
  ...[...new Set(VIDEOS.map((video) => video.handle.toLowerCase()))].map(
    (handle) => ({
      path: `/creators/${handle}`,
      videos: filterMotionVideos(VIDEOS, { creator: handle }),
    })
  ),
].map(({ path, videos }) => ({
  path,
  slugs: new Set(videos.map((video) => video.slug)),
}));

const jaccard = (a: Set<string>, b: Set<string>) => {
  const shared = [...a].filter((slug) => b.has(slug)).length;
  return shared / (a.size + b.size - shared);
};

// Above this overlap, two pages show essentially the same videos.
const MAX_OVERLAP = 0.8;

describe("example collections", () => {
  const pages = exampleCollectionsWithPages(VIDEOS);

  it("has unique slugs", () => {
    const slugs = EXAMPLE_COLLECTIONS.map((collection) => collection.slug);
    assert.equal(new Set(slugs).size, slugs.length);
  });

  it("gives every collection a page with enough videos", () => {
    assert.deepEqual(
      pages.map(({ slug }) => slug),
      EXAMPLE_COLLECTIONS.map((collection) => collection.slug)
    );
    for (const { slug, count } of pages) {
      assert.ok(count >= MIN_COLLECTION_VIDEOS, `${slug}: ${count}`);
      assert.equal(collectionVideos(slug, VIDEOS).length, count);
    }
  });

  it("never duplicates a gallery page or another collection", () => {
    const sets = pages.map(({ slug }) => ({
      path: `/examples/${slug}`,
      slugs: new Set(collectionVideos(slug, VIDEOS).map((video) => video.slug)),
    }));
    for (const [index, collection] of sets.entries()) {
      for (const other of [...EXISTING_PAGES, ...sets.slice(index + 1)]) {
        const overlap = jaccard(collection.slugs, other.slugs);
        assert.ok(
          overlap < MAX_OVERLAP,
          `${collection.path} overlaps ${other.path} by ${overlap.toFixed(2)}`
        );
      }
    }
  });

  it("lists newest videos first", () => {
    const videos = collectionVideos("vertical-motion-graphics", VIDEOS);
    assert.ok(
      videos.every(
        (video, index) => index === 0 || videos[index - 1].date >= video.date
      )
    );
  });
});

describe("video shapes", () => {
  it("names orientations, aspect ratios and resolutions", () => {
    assert.equal(videoOrientation({ height: 1080, width: 1920 }), "landscape");
    assert.equal(videoOrientation({ height: 1920, width: 1080 }), "portrait");
    assert.equal(videoOrientation({ height: 1440, width: 1440 }), "square");
    assert.equal(aspectRatioName({ height: 1078, width: 1920 }), "16:9");
    assert.equal(aspectRatioName({ height: 1350, width: 1080 }), "4:5");
    assert.equal(aspectRatioName({ height: 900, width: 1200 }), "other");
    assert.equal(resolutionName({ height: 2160, width: 3840 }), "2160p");
    assert.equal(resolutionName({ height: 1280, width: 720 }), "720p");
    assert.equal(resolutionName({ height: 540, width: 960 }), "lower");
  });
});

describe("summaries", () => {
  it("counts the whole catalog consistently", () => {
    const summary = summarizeVideos(VIDEOS);
    assert.equal(summary.count, VIDEOS.length);
    const { landscape, portrait, square } = summary.orientations;
    assert.equal(landscape + portrait + square, VIDEOS.length);
    assert.ok(summary.first <= summary.latest);
    assert.ok(summary.topCreators.length <= 3);

    const benchmarks = catalogBenchmarks(VIDEOS);
    const ratios = Object.values(benchmarks.aspectRatios);
    assert.equal(
      ratios.reduce((sum, count) => sum + count, 0),
      VIDEOS.length
    );
    assert.ok(benchmarks.medianPromptWords > 0);
    assert.ok(benchmarks.withStack <= VIDEOS.length);
  });
});

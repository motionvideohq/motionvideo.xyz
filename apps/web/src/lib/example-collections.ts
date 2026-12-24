// Relative with its extension: tests/example-collections.test.ts imports this
// file in Node.
import {
  MOTION_CATEGORIES,
  MOTION_COLORS,
  MOTION_MODEL_FAMILY,
  MOTION_MODEL_NAMES,
  MOTION_MODELS,
  videoColorNames,
} from "./motion-catalog.ts";
import type {
  MotionCategory,
  MotionColor,
  MotionVideo,
} from "./motion-catalog.ts";

// Programmatic collection pages, `/examples/$slug`: catalog slices the
// gallery's own pages (category, model, type, colour, creator) don't
// already have. Each is a test over catalog fields; copy lives in
// examples.content.ts under the same slug.

export type VideoOrientation = "landscape" | "portrait" | "square";

/** The video's model as one of MOTION_MODELS, if its creator reported one. */
export const reportedModel = (video: Pick<MotionVideo, "model">) =>
  MOTION_MODELS.find((model) => model === video.model);

/** A reported model's full name ("Claude Opus 5.5"), or the name as given. */
export const motionModelName = (name: string) => {
  const model = MOTION_MODELS.find((known) => known === name);
  return model ? MOTION_MODEL_NAMES[model] : name;
};

/** Within 5% of square counts as square (1080×1080, 1440×1440). */
export const videoOrientation = (
  video: Pick<MotionVideo, "width" | "height">
): VideoOrientation => {
  const ratio = video.width / video.height;
  if (ratio < 0.95) {
    return "portrait";
  }
  return ratio <= 1.05 ? "square" : "landscape";
};

const hasTag = (video: MotionVideo, tag: MotionCategory) =>
  video.contentTags.includes(tag);
const titleMatches = (video: MotionVideo, pattern: RegExp) =>
  pattern.test(video.title);
const stackMatches = (video: MotionVideo, pattern: RegExp) =>
  pattern.test(video.stack ?? "");

export const EXAMPLE_COLLECTIONS = [
  {
    slug: "vertical-motion-graphics",
    test: (video: MotionVideo) => videoOrientation(video) === "portrait",
  },
  {
    slug: "square-motion-graphics",
    test: (video: MotionVideo) => videoOrientation(video) === "square",
  },
  {
    slug: "vertical-kinetic-typography",
    test: (video: MotionVideo) =>
      videoOrientation(video) === "portrait" && hasTag(video, "kinetic-type"),
  },
  {
    slug: "explainer-video-animation",
    test: (video: MotionVideo) => titleMatches(video, /\bexplainers?\b/iu),
  },
  {
    slug: "promo-video-animation",
    test: (video: MotionVideo) =>
      titleMatches(video, /\b(?:ads?|promos?|commercials?)\b/iu),
  },
  {
    slug: "intro-video-animation",
    test: (video: MotionVideo) => titleMatches(video, /\bintros?\b/iu),
  },
  {
    slug: "lyric-video-animation",
    test: (video: MotionVideo) => titleMatches(video, /\blyrics?\b/iu),
  },
  {
    // Titles ending in "loop(s)": "Loop transformers explainer" is not one.
    slug: "looping-animation",
    test: (video: MotionVideo) => titleMatches(video, /\bloops?$/iu),
  },
  {
    slug: "dashboard-animation",
    test: (video: MotionVideo) =>
      hasTag(video, "product-ui") && hasTag(video, "charts"),
  },
  {
    slug: "animated-infographics",
    test: (video: MotionVideo) =>
      hasTag(video, "charts") || hasTag(video, "diagrams"),
  },
  {
    slug: "remotion-video-examples",
    test: (video: MotionVideo) => stackMatches(video, /\bremotion\b/iu),
  },
  {
    slug: "hyperframes-video-examples",
    test: (video: MotionVideo) => stackMatches(video, /\bhyperframes\b/iu),
  },
  {
    slug: "threejs-animation",
    test: (video: MotionVideo) => stackMatches(video, /\bthree(?:\.?js)?\b/iu),
  },
  {
    slug: "gemini-motion-graphics",
    test: (video: MotionVideo) => {
      const model = reportedModel(video);
      return model !== undefined && MOTION_MODEL_FAMILY[model] === "Gemini";
    },
  },
  {
    slug: "one-shot-ai-animation",
    test: (video: MotionVideo) => video.iterations === "one-shot",
  },
] as const satisfies readonly {
  slug: string;
  test: (video: MotionVideo) => boolean;
}[];

export type ExampleSlug = (typeof EXAMPLE_COLLECTIONS)[number]["slug"];

/** Fewer matching videos than this and a collection gets no page. */
export const MIN_COLLECTION_VIDEOS = 8;

export const findExampleCollection = (slug: string | undefined) =>
  EXAMPLE_COLLECTIONS.find((collection) => collection.slug === slug);

/** A collection's videos, newest first. */
export const collectionVideos = (
  slug: ExampleSlug,
  videos: readonly MotionVideo[]
): MotionVideo[] => {
  const collection = findExampleCollection(slug);
  return collection
    ? videos
        .filter((video) => collection.test(video))
        .toSorted((a, b) => b.date.localeCompare(a.date))
    : [];
};

/** The collections with enough videos for a page, in definition order. */
export const exampleCollectionsWithPages = (
  videos: readonly MotionVideo[]
): { slug: ExampleSlug; count: number }[] =>
  EXAMPLE_COLLECTIONS.map((collection) => ({
    slug: collection.slug,
    count: videos.filter((video) => collection.test(video)).length,
  })).filter(({ count }) => count >= MIN_COLLECTION_VIDEOS);

// Counting helpers. Ties keep a stable alphabetical order so pages don't
// reshuffle between builds.
const countBy = <Key extends string>(
  values: readonly Key[]
): { key: Key; count: number }[] => {
  const counts = new Map<Key, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts]
    .map(([key, count]) => ({ count, key }))
    .toSorted((a, b) => b.count - a.count || a.key.localeCompare(b.key, "en"));
};

export interface CreatorCount {
  handle: string;
  name: string;
  count: number;
}

export interface VideoSummary {
  count: number;
  creators: number;
  topCreators: CreatorCount[];
  /** Every named colour present, most videos first. */
  colors: { key: MotionColor["slug"]; count: number }[];
  /** Every reported model, most videos first. */
  models: { key: string; count: number }[];
  /** Content tags, most videos first, leaving out tags every video has. */
  tags: { key: MotionCategory; count: number }[];
  orientations: Record<VideoOrientation, number>;
  /** Videos that share their prompt. */
  prompts: number;
  /** ISO dates of the oldest and newest video. */
  first: string;
  latest: string;
}

const TOP_CREATORS = 3;

export const summarizeVideos = (
  videos: readonly MotionVideo[]
): VideoSummary => {
  const creators = new Map<string, CreatorCount>();
  for (const video of videos) {
    const handle = video.handle.toLowerCase();
    const entry = creators.get(handle) ?? {
      count: 0,
      handle: video.handle,
      name: video.creatorName ?? `@${video.handle}`,
    };
    entry.count += 1;
    creators.set(handle, entry);
  }
  const orientations: Record<VideoOrientation, number> = {
    landscape: 0,
    portrait: 0,
    square: 0,
  };
  for (const video of videos) {
    orientations[videoOrientation(video)] += 1;
  }
  const dates = videos.map((video) => video.date).toSorted();
  return {
    colors: countBy(videos.flatMap(videoColorNames)),
    count: videos.length,
    creators: creators.size,
    first: dates[0] ?? "",
    latest: dates.at(-1) ?? "",
    models: countBy(videos.flatMap((video) => video.model ?? [])),
    orientations,
    prompts: videos.filter((video) => video.prompt).length,
    tags: countBy(
      videos.flatMap((video) =>
        MOTION_CATEGORIES.filter((category) =>
          video.contentTags.includes(category)
        )
      )
    ).filter(({ count }) => count < videos.length),
    topCreators: [...creators.values()]
      .toSorted(
        (a, b) => b.count - a.count || a.handle.localeCompare(b.handle, "en")
      )
      .slice(0, TOP_CREATORS),
  };
};

// The /benchmarks page: what the whole catalog has in common.

/** Common aspect ratios by name; anything else is `other`. */
export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:5", "other"] as const;
export type AspectRatioName = (typeof ASPECT_RATIOS)[number];

// Within 2% of a named ratio (1920×1078 is still 16:9).
const RATIO_TOLERANCE = 0.02;
const NAMED_RATIOS: [Exclude<AspectRatioName, "other">, number][] = [
  ["16:9", 16 / 9],
  ["9:16", 9 / 16],
  ["1:1", 1],
  ["4:5", 4 / 5],
];

export const aspectRatioName = (
  video: Pick<MotionVideo, "width" | "height">
): AspectRatioName => {
  const ratio = video.width / video.height;
  const named = NAMED_RATIOS.find(
    ([, value]) => Math.abs(ratio / value - 1) <= RATIO_TOLERANCE
  );
  return named ? named[0] : "other";
};

/** By the frame's shorter side, the way video resolutions are named. */
export const RESOLUTIONS = ["2160p", "1080p", "720p", "lower"] as const;
export type ResolutionName = (typeof RESOLUTIONS)[number];

export const resolutionName = (
  video: Pick<MotionVideo, "width" | "height">
): ResolutionName => {
  const side = Math.min(video.width, video.height);
  if (side >= 2160) {
    return "2160p";
  }
  if (side >= 1080) {
    return "1080p";
  }
  return side >= 720 ? "720p" : "lower";
};

const median = (values: readonly number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) {
    return 0;
  }
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

export interface CatalogBenchmarks {
  summary: VideoSummary;
  aspectRatios: Record<AspectRatioName, number>;
  resolutions: Record<ResolutionName, number>;
  /** Model families, among videos that report a model. */
  families: { key: string; count: number }[];
  withModel: number;
  /** Tools named in reported stacks, among videos that report one. */
  stackTools: { key: string; count: number }[];
  withStack: number;
  iterations: { key: string; count: number }[];
  withIterations: number;
  /** Median length of shared prompts, in words. */
  medianPromptWords: number;
  /** Median width and height in pixels. */
  medianWidth: number;
  medianHeight: number;
  /** Every named colour (MOTION_COLORS order) with its hex and video count. */
  colorCounts: { key: MotionColor["slug"]; hex: string; count: number }[];
  /** Every category with at least one video, most videos first. */
  categoryCounts: { key: MotionCategory; count: number }[];
}

export const catalogBenchmarks = (
  videos: readonly MotionVideo[]
): CatalogBenchmarks => {
  const aspectRatios: Record<AspectRatioName, number> = {
    "16:9": 0,
    "9:16": 0,
    "1:1": 0,
    "4:5": 0,
    other: 0,
  };
  const resolutions: Record<ResolutionName, number> = {
    "2160p": 0,
    "1080p": 0,
    "720p": 0,
    lower: 0,
  };
  for (const video of videos) {
    aspectRatios[aspectRatioName(video)] += 1;
    resolutions[resolutionName(video)] += 1;
  }
  const withModel = videos.filter((video) => video.model);
  const withStack = videos.filter((video) => video.stack);
  // Stacks are free text ("HTML + Playwright + ffmpeg"): split into tools,
  // matched case-insensitively (once per video), shown with their most
  // common spelling.
  const spellings = new Map<string, string[]>();
  for (const video of withStack) {
    const tools = new Map(
      (video.stack ?? "")
        .split("+")
        .map((tool) => tool.trim())
        .filter(Boolean)
        .map((tool) => [tool.toLowerCase(), tool])
    );
    for (const [key, tool] of tools) {
      spellings.set(key, [...(spellings.get(key) ?? []), tool]);
    }
  }
  const withIterations = videos.filter((video) => video.iterations);
  const summary = summarizeVideos(videos);
  const colorCount = new Map(
    summary.colors.map(({ key, count }) => [key, count])
  );
  return {
    aspectRatios,
    categoryCounts: MOTION_CATEGORIES.map((category) => ({
      count: videos.filter((video) => video.contentTags.includes(category))
        .length,
      key: category,
    }))
      .filter(({ count }) => count > 0)
      .toSorted((a, b) => b.count - a.count),
    colorCounts: MOTION_COLORS.map((color) => ({
      count: colorCount.get(color.slug) ?? 0,
      hex: color.hex,
      key: color.slug,
    })),
    families: countBy(
      withModel.map((video) => {
        const model = reportedModel(video);
        return model ? MOTION_MODEL_FAMILY[model] : "Other";
      })
    ),
    iterations: countBy(withIterations.map((video) => video.iterations ?? "")),
    medianHeight: median(videos.map((video) => video.height)),
    medianPromptWords: median(
      videos.flatMap((video) =>
        video.prompt
          ? video.prompt.trim().split(/\s+/u).filter(Boolean).length
          : []
      )
    ),
    medianWidth: median(videos.map((video) => video.width)),
    resolutions,
    stackTools: [...spellings.values()]
      .map((names) => ({
        count: names.length,
        key: countBy(names)[0].key,
      }))
      .toSorted(
        (a, b) => b.count - a.count || a.key.localeCompare(b.key, "en")
      ),
    summary,
    withIterations: withIterations.length,
    withModel: withModel.length,
    withStack: withStack.length,
  };
};

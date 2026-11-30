// The taste session's scoring: card features, which card to show next, and
// the Taste Profile computed from swipes. Pure and deterministic (no clock,
// no Math.random), so the server and the browser compute the same profile
// from the same swipes. Relative imports with extensions: the unit tests
// import this file in Node.
import { hexToRgb, rgbToOklab } from "./color.ts";
import { MOTION_CATEGORIES } from "./motion-catalog.ts";
import type { MotionCategory, MotionVideo } from "./motion-catalog.ts";

/** Left = not us, right = want, up = love. */
export const TASTE_VERDICTS = ["reject", "want", "love"] as const;
export type TasteVerdict = (typeof TASTE_VERDICTS)[number];
export const isTasteVerdict = (value: unknown): value is TasteVerdict =>
  TASTE_VERDICTS.some((verdict) => verdict === value);

export interface TasteSwipe {
  slug: string;
  verdict: TasteVerdict;
}

/** Cards per round; "Swipe again" adds another round to the same session. */
export const TASTE_ROUND_SIZE = 25;
/** Cards rendered (and preloaded) under the top one. */
export const TASTE_LOOKAHEAD = 2;
/** Swipes one session can hold, across all its rounds. */
export const TASTE_MAX_SWIPES = 200;
/** Cards a session draws from; more than TASTE_MAX_SWIPES + the stack. */
export const TASTE_POOL_SIZE = 240;

// Axes read from the palette and the frame, each with a few named values.
// Content tags (MOTION_CATEGORIES) are axes too, with the values yes / no.
export const STYLE_AXES = {
  brightness: ["dark", "mid", "light"],
  contrast: ["soft", "punchy"],
  temperature: ["cool", "neutral", "warm"],
  saturation: ["muted", "vivid"],
  aspect: ["landscape", "square", "portrait"],
} as const;
export type StyleAxis = keyof typeof STYLE_AXES;
export type StyleValue = (typeof STYLE_AXES)[StyleAxis][number];
export const STYLE_AXIS_NAMES = [
  "brightness",
  "contrast",
  "temperature",
  "saturation",
  "aspect",
] as const satisfies readonly StyleAxis[];

const TAG_VALUES = ["yes", "no"] as const;
type TagValue = (typeof TAG_VALUES)[number];

export type TasteAxis = StyleAxis | MotionCategory;
export const TASTE_AXES: readonly TasteAxis[] = [
  ...STYLE_AXIS_NAMES,
  ...MOTION_CATEGORIES,
];
export type TasteFeatures = Record<StyleAxis, StyleValue> &
  Record<MotionCategory, TagValue>;

export const isStyleAxis = (axis: TasteAxis): axis is StyleAxis =>
  Object.hasOwn(STYLE_AXES, axis);

const axisValues = (axis: TasteAxis): readonly string[] =>
  isStyleAxis(axis) ? STYLE_AXES[axis] : TAG_VALUES;

// Model is left out: three in four catalog videos share one, so it would
// mostly measure noise.
type FeatureSource = Pick<
  MotionVideo,
  "colors" | "contentTags" | "width" | "height"
>;

// Thresholds sit near the catalog's own terciles and medians, so each value
// gets a fair share of cards. OKLab lightness 0–1, chroma 0–~0.3.
const DARK_BELOW = 0.32;
const LIGHT_ABOVE = 0.6;
const PUNCHY_FROM = 0.48;
const VIVID_FROM = 0.07;
const WARMTH_FROM = 0.2;
// Below this much (weighted) chroma a palette has no temperature.
const MIN_TEMPERATURE_CHROMA = 0.02;
// OKLab hue (radians) at the warm pole, between red and yellow; its
// opposite is the cool pole (blue).
const WARM_HUE = Math.PI / 3;

const paletteFeatures = (colors: readonly string[]) => {
  if (colors.length === 0) {
    return {
      brightness: "mid",
      contrast: "soft",
      saturation: "muted",
      temperature: "neutral",
    } as const;
  }
  const labs = colors.map((hex) => rgbToOklab(hexToRgb(hex)));
  // Colours come most of the frame first: weigh them 1, 1/2, 1/3…
  const weights = labs.map((_, index) => 1 / (index + 1));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const lightness =
    labs.reduce((sum, [l], index) => sum + l * weights[index], 0) / totalWeight;
  const lightnesses = labs.map(([l]) => l);
  const contrast = Math.max(...lightnesses) - Math.min(...lightnesses);
  const chromas = labs.map(([, a, b]) => Math.hypot(a, b));
  let warmth = 0;
  let chromaWeight = 0;
  for (const [index, [, a, b]] of labs.entries()) {
    const weight = chromas[index] * weights[index];
    warmth += Math.cos(Math.atan2(b, a) - WARM_HUE) * weight;
    chromaWeight += weight;
  }
  const temperature =
    chromaWeight > MIN_TEMPERATURE_CHROMA ? warmth / chromaWeight : 0;
  let brightness: "dark" | "mid" | "light" = "mid";
  if (lightness < DARK_BELOW) {
    brightness = "dark";
  } else if (lightness > LIGHT_ABOVE) {
    brightness = "light";
  }
  let temperatureValue: "cool" | "neutral" | "warm" = "neutral";
  if (temperature >= WARMTH_FROM) {
    temperatureValue = "warm";
  } else if (temperature <= -WARMTH_FROM) {
    temperatureValue = "cool";
  }
  return {
    brightness,
    contrast: contrast >= PUNCHY_FROM ? "punchy" : "soft",
    saturation: Math.max(...chromas) >= VIVID_FROM ? "vivid" : "muted",
    temperature: temperatureValue,
  } as const;
};

const aspectOf = (width: number, height: number) => {
  const ratio = height > 0 ? width / height : 1;
  if (ratio > 1.2) {
    return "landscape";
  }
  return ratio < 0.85 ? "portrait" : "square";
};

/** A video's value on every axis. */
export const tasteFeatures = (video: FeatureSource): TasteFeatures => {
  // SAFETY: fromEntries over MOTION_CATEGORIES sets every category key.
  const tags = Object.fromEntries(
    MOTION_CATEGORIES.map((tag) => [
      tag,
      video.contentTags.includes(tag) ? "yes" : "no",
    ])
  ) as Record<MotionCategory, TagValue>;
  return {
    ...paletteFeatures(video.colors ?? []),
    aspect: aspectOf(video.width, video.height),
    ...tags,
  };
};

/** What a card, a shared result and the liked grid show of a video. */
export interface TasteVideo {
  slug: string;
  title: string;
  poster: string;
  preview: string;
  width: number;
  height: number;
  colors: string[];
}

export interface TasteCard extends TasteVideo {
  features: TasteFeatures;
}

export const toTasteVideo = (video: MotionVideo): TasteVideo => ({
  colors: video.colors ?? [],
  height: video.height,
  poster: video.poster,
  preview: video.preview,
  slug: video.slug,
  title: video.title,
  width: video.width,
});

export const toTasteCard = (video: MotionVideo): TasteCard => ({
  ...toTasteVideo(video),
  features: tasteFeatures(video),
});

// FNV-1a over `seed:text`, as a fraction in [0, 1). 32-bit integer hashing
// is what the bitwise operators are for.
/* oxlint-disable eslint/no-bitwise */
const hashUnit = (seed: number, text: string) => {
  let hash = 2_166_136_261 ^ seed;
  for (const char of `:${text}`) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0) / 4_294_967_296;
};
/* oxlint-enable eslint/no-bitwise */

/** The session's cards: a seeded shuffle of the catalog, cut to `size`. */
export const tastePool = <Card extends { slug: string }>(
  cards: readonly Card[],
  seed: number,
  size = TASTE_POOL_SIZE
): Card[] =>
  cards
    .map((card) => ({ card, key: hashUnit(seed, card.slug) }))
    .toSorted((a, b) => a.key - b.key || a.card.slug.localeCompare(b.card.slug))
    .slice(0, size)
    .map(({ card }) => card);

// How a verdict counts toward a value's preference: love outweighs want, and
// a rejection is as strong as a love.
const VERDICT_WEIGHT: Record<TasteVerdict, number> = {
  love: 1,
  reject: -1,
  want: 0.6,
};

interface ValueStats {
  seen: number;
  sum: number;
  sumSquares: number;
}

type AxisStats = Map<TasteAxis, Map<string, ValueStats>>;

const emptyStats = (): AxisStats =>
  new Map(
    TASTE_AXES.map((axis) => [
      axis,
      new Map(
        axisValues(axis).map((value) => [
          value,
          { seen: 0, sum: 0, sumSquares: 0 },
        ])
      ),
    ])
  );

// `weight` is the verdict's; without one (a card on the stack, not swiped
// yet) the card counts as seen only.
const addToStats = (
  stats: AxisStats,
  features: TasteFeatures,
  weight?: number
) => {
  for (const axis of TASTE_AXES) {
    const value = stats.get(axis)?.get(features[axis]);
    if (value) {
      value.seen += 1;
      if (weight !== undefined) {
        value.sum += weight;
        value.sumSquares += weight * weight;
      }
    }
  }
};

const statsFor = (
  swipes: readonly TasteSwipe[],
  featuresOf: (slug: string) => TasteFeatures | undefined
) => {
  const stats = emptyStats();
  for (const swipe of swipes) {
    const features = featuresOf(swipe.slug);
    if (features) {
      addToStats(stats, features, VERDICT_WEIGHT[swipe.verdict]);
    }
  }
  return stats;
};

// Palette and format are one axis each against eleven content tags; weigh
// them up so the deck doesn't only chase rare tags.
const styleAxisWeight = 1.5;
// Seeded jitter on top of the score: breaks ties (every card ties on the
// first pick) and keeps two sessions from seeing the same deck.
const JITTER = 0.05;

// How much one more card with this value would teach: unseen values most,
// then values whose verdicts disagree.
const uncertainty = ({ seen, sum, sumSquares }: ValueStats) => {
  if (seen === 0) {
    return 1;
  }
  const mean = sum / seen;
  const variance = Math.max(0, sumSquares / seen - mean * mean);
  return (1 + variance) / (1 + seen);
};

const cardScore = (stats: AxisStats, features: TasteFeatures) => {
  let score = 0;
  for (const axis of TASTE_AXES) {
    const value = stats.get(axis)?.get(features[axis]);
    if (value) {
      score += uncertainty(value) * (isStyleAxis(axis) ? styleAxisWeight : 1);
    }
  }
  return score;
};

export interface NextCardsOptions {
  seed: number;
  /** Cards already on the stack, in order: counted as seen, not picked. */
  pending?: readonly string[];
  count?: number;
}

/**
 * The next cards to show, greedily: each is the unswiped card whose axis
 * values are least known so far (unseen, or seen with mixed verdicts), and
 * each pick counts as seen before the next, so the stack doesn't repeat one
 * combination.
 */
export const nextTasteCards = (
  cards: readonly TasteCard[],
  swipes: readonly TasteSwipe[],
  { seed, pending = [], count = 1 }: NextCardsOptions
): string[] => {
  const bySlug = new Map(cards.map((card) => [card.slug, card]));
  const stats = statsFor(swipes, (slug) => bySlug.get(slug)?.features);
  const taken = new Set([...swipes.map((swipe) => swipe.slug), ...pending]);
  for (const slug of pending) {
    const card = bySlug.get(slug);
    if (card) {
      addToStats(stats, card.features);
    }
  }
  const picks: string[] = [];
  while (picks.length < count) {
    let best: TasteCard | undefined;
    let bestScore = -1;
    for (const card of cards) {
      if (taken.has(card.slug)) {
        continue;
      }
      const score =
        cardScore(stats, card.features) + JITTER * hashUnit(seed, card.slug);
      if (score > bestScore) {
        best = card;
        bestScore = score;
      }
    }
    if (!best) {
      break;
    }
    picks.push(best.slug);
    taken.add(best.slug);
    addToStats(stats, best.features);
  }
  return picks;
};

export interface TasteValuePreference {
  value: string;
  seen: number;
  /** Mean verdict for cards with this value, shrunk toward the overall mean. */
  score: number;
  /** `score` minus the overall mean: how much this value moves the verdict. */
  lift: number;
}

export interface TasteAxisPreference {
  axis: TasteAxis;
  values: TasteValuePreference[];
  /** The value that moves verdicts most, or null with too little signal. */
  lean: string | null;
  /** The lean's lift, -1–1: positive prefers it, negative avoids it. */
  strength: number;
  /** 0–1, from how many cards showed the lean. */
  confidence: number;
}

export interface TasteRule {
  axis: TasteAxis;
  value: string;
  stance: "prefers" | "avoids";
  strength: number;
  confidence: number;
  /** English, for agents; the UI words it per locale from the fields. */
  text: string;
}

export interface TasteProfile {
  version: 1;
  swipes: number;
  counts: Record<TasteVerdict, number>;
  axes: TasteAxisPreference[];
  rules: TasteRule[];
  /** The rules as one English sentence, for agents. */
  summary: string;
  /** Slugs in swipe order. */
  loved: string[];
  liked: string[];
  rejected: string[];
}

/** What a shared result link shows: the profile without rejected videos. */
export type PublicTasteProfile = Omit<TasteProfile, "rejected">;

export const publicTasteProfile = ({
  rejected: _rejected,
  ...profile
}: TasteProfile): PublicTasteProfile => profile;

// Prior strength (in cards) pulling each value's mean toward the overall one.
const PRIOR_CARDS = 1;
// Cards at which confidence reaches one half.
const CONFIDENCE_CARDS = 3;
const MIN_LEAN_SEEN = 2;
const MIN_RULE_LIFT = 0.25;
const MIN_RULE_CONFIDENCE = 0.4;
const MAX_RULES = 6;

const round = (value: number) => Math.round(value * 1000) / 1000;

const RULE_TEXT = {
  dark: "dark palettes",
  mid: "mid-tone palettes",
  light: "light palettes",
  soft: "soft contrast",
  punchy: "high contrast",
  cool: "cool colours",
  neutral: "neutral colours",
  warm: "warm colours",
  muted: "muted colour",
  vivid: "vivid colour",
  landscape: "landscape frames",
  square: "square frames",
  portrait: "portrait frames",
  "product-ui": "product UI",
  phone: "phone mockups",
  charts: "charts",
  diagrams: "diagrams",
  "kinetic-type": "kinetic type",
  // Source catalog category, not an implementation-structure name.
  // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names
  shapes: "abstract shapes",
  particles: "particles",
  characters: "characters",
  photos: "photos",
  music: "music-driven edits",
  code: "code on screen",
} as const satisfies Record<StyleValue | MotionCategory, string>;

/**
 * The key naming an axis value in RULE_TEXT and the taste dictionary: the
 * value on a style axis, the tag itself on a content axis.
 */
export const valueKey = (
  axis: TasteAxis,
  value: string
): StyleValue | MotionCategory =>
  // SAFETY: profiles hold only values from their axis's STYLE_AXES list.
  isStyleAxis(axis) ? (value as StyleValue) : axis;

/** The English phrase for a rule's value (a tag rule names the tag). */
export const ruleSubject = (axis: TasteAxis, value: string) =>
  RULE_TEXT[valueKey(axis, value)];

const listText = (items: readonly string[]) =>
  items.length > 1
    ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`
    : (items[0] ?? "");

const summarize = (rules: TasteRule[]) => {
  const subjects = (stance: TasteRule["stance"], style: boolean) =>
    rules
      .filter(
        (rule) => rule.stance === stance && isStyleAxis(rule.axis) === style
      )
      .map((rule) => ruleSubject(rule.axis, rule.value));
  const parts = [
    ["Prefers", subjects("prefers", true)],
    ["favors", subjects("prefers", false)],
    ["avoids", [...subjects("avoids", true), ...subjects("avoids", false)]],
  ] as const;
  const sentence = parts
    .filter(([, items]) => items.length > 0)
    .map(([verb, items]) => `${verb} ${listText(items)}`)
    .join("; ");
  return sentence
    ? `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`
    : "";
};

/**
 * The Taste Profile for a session's swipes. Each axis value's preference is
 * its mean verdict, shrunk toward the session's overall mean and compared
 * with it, so someone who likes most cards still gets rules about what they
 * like more. Swipes on cards `featuresOf` doesn't know still count in the
 * slug lists but not on the axes.
 */
export const computeTasteProfile = (
  swipes: readonly TasteSwipe[],
  featuresOf: (slug: string) => TasteFeatures | undefined
): TasteProfile => {
  const stats = statsFor(swipes, featuresOf);
  const known = swipes.filter((swipe) => featuresOf(swipe.slug));
  const overall =
    known.length > 0
      ? known.reduce((sum, swipe) => sum + VERDICT_WEIGHT[swipe.verdict], 0) /
        known.length
      : 0;

  const axes: TasteAxisPreference[] = TASTE_AXES.map((axis) => {
    const values = axisValues(axis).map((value): TasteValuePreference => {
      const { seen, sum } = stats.get(axis)?.get(value) ?? {
        seen: 0,
        sum: 0,
      };
      const score = (sum + PRIOR_CARDS * overall) / (seen + PRIOR_CARDS);
      return {
        lift: round(score - overall),
        score: round(score),
        seen,
        value,
      };
    });
    // A tag axis leans only on its tag ("yes"): "no" is most of the deck.
    const candidates = values.filter(
      (value) =>
        value.seen >= MIN_LEAN_SEEN &&
        (isStyleAxis(axis) || value.value === "yes")
    );
    let lean: TasteValuePreference | null = null;
    for (const value of candidates) {
      if (!lean || Math.abs(value.lift) > Math.abs(lean.lift)) {
        lean = value;
      }
    }
    return {
      axis,
      confidence: lean ? round(lean.seen / (lean.seen + CONFIDENCE_CARDS)) : 0,
      lean: lean && lean.lift !== 0 ? lean.value : null,
      strength: lean ? lean.lift : 0,
      values,
    };
  });

  const rules = axes
    .filter(
      (axis): axis is TasteAxisPreference & { lean: string } =>
        axis.lean !== null &&
        Math.abs(axis.strength) >= MIN_RULE_LIFT &&
        axis.confidence >= MIN_RULE_CONFIDENCE
    )
    .toSorted(
      (a, b) =>
        Math.abs(b.strength) * b.confidence -
          Math.abs(a.strength) * a.confidence ||
        TASTE_AXES.indexOf(a.axis) - TASTE_AXES.indexOf(b.axis)
    )
    .slice(0, MAX_RULES)
    .map((axis): TasteRule => {
      const stance = axis.strength > 0 ? "prefers" : "avoids";
      const subject = ruleSubject(axis.axis, axis.lean);
      return {
        axis: axis.axis,
        confidence: axis.confidence,
        stance,
        strength: axis.strength,
        text: `${stance === "prefers" ? "Prefers" : "Avoids"} ${subject}`,
        value: axis.lean,
      };
    });

  const slugs = (verdict: TasteVerdict) =>
    swipes
      .filter((swipe) => swipe.verdict === verdict)
      .map((swipe) => swipe.slug);
  const loved = slugs("love");
  const liked = slugs("want");
  const rejected = slugs("reject");
  return {
    axes,
    counts: { love: loved.length, reject: rejected.length, want: liked.length },
    liked,
    loved,
    rejected,
    rules,
    summary: summarize(rules),
    swipes: swipes.length,
    version: 1,
  };
};

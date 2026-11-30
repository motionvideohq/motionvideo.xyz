/// <reference types="node" />
// Run: pnpm --filter @motionvideo/web test
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import catalog from "../src/data/motion-catalog.json" with { type: "json" };
import type { MotionVideo } from "../src/lib/motion-catalog.ts";
import {
  TASTE_AXES,
  TASTE_ROUND_SIZE,
  computeTasteProfile,
  nextTasteCards,
  publicTasteProfile,
  tasteFeatures,
  tastePool,
  toTasteCard,
} from "../src/lib/taste.ts";
import type { TasteCard, TasteSwipe, TasteVerdict } from "../src/lib/taste.ts";

// SAFETY: scripts/check-* keep the catalog to the MotionVideo shape; JSON
// imports widen its optional fields.
const VIDEOS = catalog.videos as MotionVideo[];
const CARDS = VIDEOS.map(toTasteCard);
const BY_SLUG = new Map(CARDS.map((card) => [card.slug, card]));
const featuresOf = (slug: string) => BY_SLUG.get(slug)?.features;
// How many distinct axis values a list of cards shows.
const coveredValues = (slugs: string[]) =>
  new Set(
    slugs.flatMap((slug) =>
      TASTE_AXES.map((axis) => `${axis}:${BY_SLUG.get(slug)?.features[axis]}`)
    )
  ).size;

// Plays a full round with a fixed judge, the way the deck does: the top card
// is swiped, the stack refills from the remaining uncertainty.
const playRound = (
  cards: TasteCard[],
  seed: number,
  judge: (card: TasteCard) => TasteVerdict
) => {
  const swipes: TasteSwipe[] = [];
  let queue = nextTasteCards(cards, swipes, { count: 3, seed });
  while (swipes.length < TASTE_ROUND_SIZE) {
    const [slug, ...rest] = queue;
    const card = BY_SLUG.get(slug);
    assert.ok(card);
    swipes.push({ slug, verdict: judge(card) });
    queue = [
      ...rest,
      ...nextTasteCards(cards, swipes, { count: 1, pending: rest, seed }),
    ];
  }
  return swipes;
};

// Loves dark palettes, rejects light ones and anything with characters.
const darkJudge = (card: TasteCard): TasteVerdict => {
  if (
    card.features.characters === "yes" ||
    card.features.brightness === "light"
  ) {
    return "reject";
  }
  return card.features.brightness === "dark" ? "love" : "want";
};

describe("tasteFeatures", () => {
  it("reads palette, format and tags", () => {
    const features = tasteFeatures({
      colors: ["0d0d10", "202024", "ff5a1f"],
      contentTags: ["kinetic-type"],
      height: 1080,
      width: 1920,
    });
    assert.equal(features.brightness, "dark");
    assert.equal(features.contrast, "punchy");
    assert.equal(features.saturation, "vivid");
    assert.equal(features.temperature, "warm");
    assert.equal(features.aspect, "landscape");
    assert.equal(features["kinetic-type"], "yes");
    assert.equal(features.characters, "no");
  });

  it("gives every catalog video a value on every axis", () => {
    for (const card of CARDS) {
      for (const axis of TASTE_AXES) {
        assert.ok(card.features[axis], `${card.slug} ${axis}`);
      }
    }
  });
});

describe("tastePool", () => {
  it("is a seeded, repeatable shuffle", () => {
    const a = tastePool(CARDS, 7, 50).map((card) => card.slug);
    assert.deepEqual(
      a,
      tastePool(CARDS, 7, 50).map((card) => card.slug)
    );
    assert.notDeepEqual(
      a,
      tastePool(CARDS, 8, 50).map((card) => card.slug)
    );
    assert.equal(new Set(a).size, 50);
  });
});

describe("nextTasteCards", () => {
  it("never repeats a swiped or pending card", () => {
    const pool = tastePool(CARDS, 3);
    const swipes = playRound(pool, 3, darkJudge);
    const slugs = swipes.map((swipe) => swipe.slug);
    assert.equal(new Set(slugs).size, slugs.length);
    const [next] = nextTasteCards(pool, swipes, {
      pending: [pool[0].slug],
      seed: 3,
    });
    assert.ok(!slugs.includes(next));
    assert.notEqual(next, pool[0].slug);
  });

  it("covers more axis values than the pool's own order", () => {
    const pool = tastePool(CARDS, 11);
    const picked = nextTasteCards(pool, [], { count: 12, seed: 11 });
    const inOrder = pool.slice(0, 12).map((card) => card.slug);
    assert.ok(coveredValues(picked) >= coveredValues(inOrder));
  });
});

describe("computeTasteProfile", () => {
  it("is deterministic for the same swipes", () => {
    const pool = tastePool(CARDS, 42);
    const swipes = playRound(pool, 42, darkJudge);
    assert.deepEqual(
      computeTasteProfile(swipes, featuresOf),
      computeTasteProfile(structuredClone(swipes), featuresOf)
    );
    // The same seed and judge give the same deck, hence the same profile.
    assert.deepEqual(playRound(pool, 42, darkJudge), swipes);
  });

  it("turns consistent verdicts into rules", () => {
    const swipes = playRound(tastePool(CARDS, 5), 5, darkJudge);
    const profile = computeTasteProfile(swipes, featuresOf);
    assert.equal(profile.swipes, TASTE_ROUND_SIZE);
    assert.equal(
      profile.counts.love + profile.counts.want + profile.counts.reject,
      TASTE_ROUND_SIZE
    );
    const brightness = profile.axes.find((axis) => axis.axis === "brightness");
    assert.ok(brightness?.lean === "dark" || brightness?.lean === "light");
    assert.ok(
      profile.rules.some(
        (rule) =>
          (rule.axis === "brightness" &&
            ((rule.value === "dark" && rule.stance === "prefers") ||
              (rule.value === "light" && rule.stance === "avoids"))) ||
          (rule.axis === "characters" && rule.stance === "avoids")
      ),
      profile.summary
    );
    assert.match(profile.summary, /^[A-Z].*\.$/u);
  });

  it("lists slugs by verdict and hides rejections when shared", () => {
    const [a, b, c] = CARDS;
    const profile = computeTasteProfile(
      [
        { slug: a.slug, verdict: "love" },
        { slug: b.slug, verdict: "want" },
        { slug: c.slug, verdict: "reject" },
        { slug: "removed-video", verdict: "want" },
      ],
      featuresOf
    );
    assert.deepEqual(profile.loved, [a.slug]);
    assert.deepEqual(profile.liked, [b.slug, "removed-video"]);
    assert.deepEqual(profile.rejected, [c.slug]);
    assert.equal("rejected" in publicTasteProfile(profile), false);
  });

  it("has no rules without swipes", () => {
    const profile = computeTasteProfile([], featuresOf);
    assert.deepEqual(profile.rules, []);
    assert.equal(profile.summary, "");
  });
});

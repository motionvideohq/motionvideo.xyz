import assert from "node:assert/strict";
import { test } from "node:test";

import { checkFilmPlan } from "../scripts/check-film-plan.mjs";
import film from "../src/film/shots.json" with { type: "json" };

const planWith = (change) => {
  const plan = structuredClone(film);
  change(plan);
  return plan;
};

test("rejects a gap, overlap, or a cut between preview frames", () => {
  for (const offset of [-1 / 30, 1 / 30, 1 / 60]) {
    const plan = planWith(({ shots }) => {
      shots[1].start += offset;
    });
    assert.throws(() => checkFilmPlan(plan), /chip: shots must tile/);
  }
});

test("rejects a shot without an initial focus, at an unrendered endpoint, or with two targets", () => {
  for (const focus of [
    [{ at: 1, text: "Copy" }],
    [{ at: 0, text: "Copy" }, { at: film.shots[0].seconds, text: "Copied" }],
    [{ at: 0, text: "Copy", selector: "button" }],
  ]) {
    const plan = planWith(({ shots }) => {
      shots[0].focus = focus;
    });
    assert.throws(() => checkFilmPlan(plan), /gallery: focus/);
  }
});

test("rejects a missing capture take and an orphaned take", () => {
  const ids = film.shots.map(({ id }) => id);
  assert.throws(() => checkFilmPlan(film, ids.slice(1)), /gallery: duplicate shot or missing capture take/);
  assert.throws(() => checkFilmPlan(film, [...ids, "unused"]), /Capture takes absent.*unused/);
});

test("rejects copy cut during the last shot and a logo with no visible frames", () => {
  assert.throws(
    () => checkFilmPlan(planWith(({ outro }) => { outro.copyAt -= 1; })),
    /The last shot must end at the copy/
  );
  assert.throws(
    () => checkFilmPlan(planWith((plan) => { plan.outro.logoAt = plan.duration; })),
    /copy and logo on distinct frames/
  );
});

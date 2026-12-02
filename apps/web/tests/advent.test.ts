import assert from "node:assert/strict";
import test from "node:test";

import {
  ADVENT_CLOSES_AT,
  ADVENT_DOORS,
  DOOR_ORDER,
  WIDE_DOORS,
  doorOpensAt,
  isDoor,
  openDoorCount,
} from "../src/lib/advent.ts";

test("each door opens at midnight on its date in UTC+14", () => {
  // Dec 1 00:00 at UTC+14 is Nov 30 10:00 UTC.
  assert.equal(doorOpensAt(1), Date.UTC(2026, 10, 30, 10));
  assert.equal(doorOpensAt(24), Date.UTC(2026, 11, 23, 10));
});

test("doors open exactly at their boundary, never a millisecond early", () => {
  assert.equal(openDoorCount(doorOpensAt(1) - 1), 0);
  assert.equal(openDoorCount(doorOpensAt(1)), 1);
  assert.equal(openDoorCount(doorOpensAt(7) - 1), 6);
  assert.equal(openDoorCount(doorOpensAt(7)), 7);
  assert.equal(openDoorCount(doorOpensAt(24)), ADVENT_DOORS);
  assert.equal(openDoorCount(ADVENT_CLOSES_AT + 365 * 86_400_000), 24);
});

test("the calendar closes after New Year's Day ends everywhere (UTC−12)", () => {
  assert.equal(ADVENT_CLOSES_AT, Date.UTC(2027, 0, 2, 12));
  assert.ok(ADVENT_CLOSES_AT > doorOpensAt(24));
});

test("only whole numbers 1–24 are doors", () => {
  for (const value of [0, 25, 1.5, -1, Number.NaN]) {
    assert.equal(isDoor(value), false, String(value));
  }
  assert.ok(isDoor(1) && isDoor(24));
});

test("every door hangs exactly once, and the doors fill whole rows", () => {
  assert.deepEqual(
    [...DOOR_ORDER].toSorted((a, b) => a - b),
    Array.from({ length: ADVENT_DOORS }, (_, index) => index + 1)
  );
  // The intro and door 24 are 2×2, wide doors 2×1, the rest 1×1: the cells
  // must divide by every column count the grid uses (2, 3, 4, 6), or the
  // last row has a hole.
  const cells =
    4 + 4 + WIDE_DOORS.size * 2 + (ADVENT_DOORS - 1 - WIDE_DOORS.size);
  for (const columns of [2, 3, 4, 6]) {
    assert.equal(cells % columns, 0, `${cells} cells in ${columns} columns`);
  }
});

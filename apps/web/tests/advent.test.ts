import assert from "node:assert/strict";
import test from "node:test";

import {
  ADVENT_CLOSES_AT,
  ADVENT_DOORS,
  DOOR_ORDER,
  MODAL_WIDE_DOORS,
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

test("the modal's doors fill seven columns and five rows, in day order", () => {
  // CSS grid placement: door 24 is pinned to the bottom-right corner (rows
  // 4–5, columns 5–7); the rest auto-place row-major without dense packing,
  // each taking the first slot at or after the previous one's that it fits.
  const columns = 7;
  const taken = new Set<string>();
  const fits = (row: number, column: number, width: number, height: number) =>
    column + width <= columns &&
    Array.from({ length: height }).every((_, y) =>
      Array.from({ length: width }).every(
        (__, x) => !taken.has(`${row + y},${column + x}`)
      )
    );
  for (const row of [3, 4]) {
    for (const column of [4, 5, 6]) {
      taken.add(`${row},${column}`);
    }
  }
  const items = [
    [3, 1],
    ...Array.from({ length: ADVENT_DOORS - 1 }, (_, index) => [
      MODAL_WIDE_DOORS.has(index + 1) ? 2 : 1,
      1,
    ]),
  ];
  let cursor = 0;
  for (const [width, height] of items) {
    while (
      !fits(Math.floor(cursor / columns), cursor % columns, width, height)
    ) {
      cursor += 1;
    }
    const row = Math.floor(cursor / columns);
    const column = cursor % columns;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        taken.add(`${row + y},${column + x}`);
      }
    }
  }
  assert.equal(taken.size, columns * 5);
  for (let row = 0; row < 5; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      assert.ok(taken.has(`${row},${column}`), `hole at ${row},${column}`);
    }
  }
});

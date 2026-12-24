// The Advent calendar's clock: 24 doors, one a day from December 1, each
// behind it one move whose Pro prompt is free to everyone until the calendar
// closes. Only the schedule is public. Which move is behind which door lives
// in the private motionvideohq/motionvideo-pro repo (data/advent.json), and
// the server (src/server/advent-functions.ts) hands a door's contents out
// only once it has opened. Node runs this file in tests, so no `@/` imports.

export const ADVENT_YEAR = 2026;
export const ADVENT_DOORS = 24;

const HOUR_MS = 3_600_000;

/**
 * When door `day` opens: midnight on December `day` in the earliest time
 * zone (UTC+14), so nobody anywhere sees a door shut on its own date.
 */
export const doorOpensAt = (day: number) =>
  Date.UTC(ADVENT_YEAR, 11, day) - 14 * HOUR_MS;

/**
 * When the gifts go back into Pro: the end of New Year's Day in the latest
 * time zone (UTC−12). Opened doors stay on the page, their prompts locked.
 */
export const ADVENT_CLOSES_AT = Date.UTC(ADVENT_YEAR + 1, 0, 2, 12);

/** How many doors are open at `now` (ms): 0 before December, 24 after. */
export const openDoorCount = (now: number) => {
  let count = 0;
  while (count < ADVENT_DOORS && doorOpensAt(count + 1) <= now) {
    count += 1;
  }
  return count;
};

/** Whether `value` names a door: a whole number from 1 to 24. */
export const isDoor = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= ADVENT_DOORS;

/**
 * The order the doors hang in, read across the grid row by row: shuffled
 * like a real calendar's, with the last door big and the first near the top.
 * A permutation of 1–24.
 */
export const DOOR_ORDER = [
  7, 1, 15, 19, 10, 3, 22, 12, 5, 17, 24, 9, 14, 2, 20, 6, 11, 23, 16, 4, 13,
  18, 8, 21,
] as const;

/** Doors that span two columns (24 also spans two rows), to fill the grid. */
export const WIDE_DOORS: ReadonlySet<number> = new Set([1, 6, 12, 15, 18]);

/**
 * The calendar in the launcher's modal hangs its doors in day order on seven
 * columns, five rows: the countdown spans three columns, door 24 three by
 * two, and these doors two.
 */
export const MODAL_WIDE_DOORS: ReadonlySet<number> = new Set([2, 14, 17]);

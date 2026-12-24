import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { hasPro } from "@/constants/plans";
import catalog from "@/data/motion-catalog.json";
import {
  ADVENT_CLOSES_AT,
  ADVENT_DOORS,
  ADVENT_YEAR,
  doorOpensAt,
  isDoor,
  openDoorCount,
} from "@/lib/advent";
import type { MotionVideo } from "@/lib/motion-catalog";
import { findMove } from "@/lib/moves";
import type { Move, MovePrompt } from "@/lib/moves";

import { getCurrentSession } from "./auth";
import advent from "./data/advent.json";
import movePrompts from "./data/move-prompts.json";
import type { MoveCardMedia, MovePromptResult } from "./move-functions";
import { planAccessFor } from "./plans";

// Server-only: data/advent.json (private, see scripts/pull-pro-content.mjs)
// says which move is behind each door. A door's move, note and media leave
// the Worker only once the door has opened (src/lib/advent.ts); before that
// the browser gets its number and opening time, nothing else. Until the
// calendar closes, an open door's Pro prompt is free to everyone.

interface DoorData {
  day: number;
  move: string;
  note: string;
}

const DOORS = new Map<number, DoorData>(
  advent.doors.map((door): [number, DoorData] => [door.day, door])
);

const PROMPTS = new Map<string, MovePrompt>(
  movePrompts.prompts.map((prompt): [string, MovePrompt] => [
    prompt.slug,
    prompt,
  ])
);

const VIDEOS = new Map<string, MotionVideo>(
  catalog.videos.map((video): [string, MotionVideo] => [video.slug, video])
);

// Production previews use the real clock; `VITE_ADVENT_NOW` (an ISO date in
// apps/web/.env) moves it in `pnpm dev`, to check doors before they open.
const now = () => {
  const override = import.meta.env.DEV
    ? Date.parse(import.meta.env.VITE_ADVENT_NOW ?? "")
    : Number.NaN;
  return Number.isFinite(override) ? override : Date.now();
};

/** An open door's move, checked against the public moves and the prompts. */
const doorContents = (day: number) => {
  const door = DOORS.get(day);
  const move = door ? findMove(door.move) : undefined;
  if (advent.year !== ADVENT_YEAR || !door || !move) {
    // A gap is a data bug in data/advent.json; never show a blank door.
    throw new Error(`No Advent ${ADVENT_YEAR} move for door ${day}`);
  }
  const examples = move.examples.flatMap((slug) => {
    const video = VIDEOS.get(slug);
    return video ? [video] : [];
  });
  return { door, move, examples };
};

const LOCKED: MovePromptResult = { locked: true };

const openPrompt = (slug: string): MovePromptResult => {
  const prompt = PROMPTS.get(slug);
  if (!prompt) {
    throw new Error(`No prompt for move "${slug}"`);
  }
  return { locked: false, prompt };
};

const viewerHasPro = async () => {
  const session = await getCurrentSession();
  return session !== null && hasPro(await planAccessFor(session.user));
};

export type AdventDoor =
  | { day: number; open: false; opensAt: number }
  | {
      day: number;
      open: true;
      move: Pick<Move, "slug" | "name" | "family">;
      media: MoveCardMedia | null;
    };

export interface AdventCalendar {
  /** Doors open so far, 0–24. */
  openCount: number;
  /** The calendar has closed: open doors' prompts are Pro again. */
  closed: boolean;
  /** Every door, by day (1 first). */
  doors: AdventDoor[];
}

/** The calendar as it stands: open doors with their move, shut ones without. */
export const getAdventCalendar = createServerFn({ method: "GET" }).handler(
  (): AdventCalendar => {
    const time = now();
    const openCount = openDoorCount(time);
    const doors = Array.from({ length: ADVENT_DOORS }, (_, index) => {
      const day = index + 1;
      if (day > openCount) {
        return { day, open: false, opensAt: doorOpensAt(day) } as const;
      }
      const { move, examples } = doorContents(day);
      const [video] = examples;
      return {
        day,
        open: true,
        move: { slug: move.slug, name: move.name, family: move.family },
        media: video
          ? {
              poster: video.poster,
              preview: video.preview,
              width: video.width,
              height: video.height,
            }
          : null,
      } as const;
    });
    return { openCount, closed: time >= ADVENT_CLOSES_AT, doors };
  }
);

export type AdventGift =
  | { status: "shut"; opensAt: number }
  | {
      status: "open";
      day: number;
      note: string;
      move: Move;
      examples: MotionVideo[];
      prompt: MovePromptResult;
      /** The prompt is the calendar's gift (free), not the visitor's plan's. */
      free: boolean;
    };

/**
 * What's behind a door: shut before its day; once open, its move and the
 * move's prompt, free until the calendar closes and Pro-only after.
 */
export const getAdventGift = createServerFn({ method: "GET" })
  .validator(z.object({ day: z.number().int() }))
  .handler(async ({ data }): Promise<AdventGift> => {
    if (!isDoor(data.day)) {
      throw new Error(`No door ${data.day}`);
    }
    const time = now();
    if (time < doorOpensAt(data.day)) {
      return { status: "shut", opensAt: doorOpensAt(data.day) };
    }
    const { door, move, examples } = doorContents(data.day);
    const free = time < ADVENT_CLOSES_AT;
    return {
      status: "open",
      day: door.day,
      note: door.note,
      move,
      examples,
      prompt: free || (await viewerHasPro()) ? openPrompt(move.slug) : LOCKED,
      free,
    };
  });

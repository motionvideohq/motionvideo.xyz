import { z } from "zod";

import { TASTE_MAX_SWIPES, TASTE_VERDICTS } from "@/lib/taste";

// The taste session as this browser keeps it, so a reload resumes the deck
// and a guest can claim their saved sessions after signing in.

const sessionSchema = z
  .object({
    seed: z.number().int().nonnegative(),
    /** Set once the server has saved the session. */
    sessionId: z.string().max(64).optional(),
    /** How many of `swipes` the server has: the share link shows that many. */
    savedSwipes: z.number().int().nonnegative().optional(),
    swipes: z
      .array(
        z.object({ slug: z.string().max(200), verdict: z.enum(TASTE_VERDICTS) })
      )
      .max(TASTE_MAX_SWIPES),
    /** The top card and the ones under it, in order. */
    queue: z.array(z.string().max(200)).max(10),
    /** Swipe count when the current round began. */
    roundStart: z.number().int().nonnegative(),
  })
  .transform((session) => ({
    ...session,
    roundStart: Math.min(session.roundStart, session.swipes.length),
  }));
export type LocalTasteSession = z.infer<typeof sessionSchema>;

const claimSchema = z.object({
  sessionId: z.string().max(64),
  claimToken: z.string().max(128),
});
export type TasteClaim = z.infer<typeof claimSchema>;

export interface LocalTasteState {
  current: LocalTasteSession | null;
  /** Guest sessions saved from this browser, claimed on sign-in. */
  claims: TasteClaim[];
}

const STORAGE_KEY = "motionvideo:taste";
const EMPTY: LocalTasteState = { claims: [], current: null };

// Storage may hold anything (an older build, a hand edit): each part falls
// back to empty unless it parses.
export const readTasteState = (): LocalTasteState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return EMPTY;
    }
    const parts = z
      .object({ claims: z.unknown(), current: z.unknown() })
      .parse(JSON.parse(raw));
    return {
      claims: z.array(claimSchema).max(50).safeParse(parts.claims).data ?? [],
      current: sessionSchema.safeParse(parts.current).data ?? null,
    };
  } catch {
    // Storage blocked or not our JSON: start fresh.
    return EMPTY;
  }
};

export const writeTasteState = (state: LocalTasteState) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the session still works for this visit.
  }
};

/** A fresh session seed (unsigned 32-bit). */
export const newTasteSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

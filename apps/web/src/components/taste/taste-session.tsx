import { ClientOnly } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useIntlayer } from "react-intlayer";
import { Bookmark } from "reicon-react/icons/Bookmark";
import { Refresh } from "reicon-react/icons/Refresh";

import { useSignInDialog } from "@/components/sign-in-dialog";
import { useSession } from "@/lib/auth-client";
import {
  TASTE_LOOKAHEAD,
  TASTE_MAX_SWIPES,
  TASTE_ROUND_SIZE,
  computeTasteProfile,
  nextTasteCards,
  publicTasteProfile,
} from "@/lib/taste";
import type { TasteCard, TasteSwipe, TasteVerdict } from "@/lib/taste";
import { Button } from "@/registry/ui/button";
import {
  claimTasteSessions,
  getMyLatestTasteSession,
  getTasteDeck,
  saveTasteSession,
  saveTasteToBoard,
} from "@/server/taste-functions";

import { TasteDeck } from "./taste-deck";
import { TastePage, TasteResultView } from "./taste-result";
import type { TasteResultData } from "./taste-result";
import { newTasteSeed, readTasteState, writeTasteState } from "./taste-storage";
import type { LocalTasteSession, TasteClaim } from "./taste-storage";
import { fillText } from "./taste-text";

const STACK_SIZE = 1 + TASTE_LOOKAHEAD;
// claimTasteSessions takes at most this many at once.
const CLAIM_BATCH = 20;

const freshSession = (): LocalTasteSession => ({
  queue: [],
  roundStart: 0,
  seed: newTasteSeed(),
  swipes: [],
});

const roundEnd = (session: LocalTasteSession) =>
  Math.min(session.roundStart + TASTE_ROUND_SIZE, TASTE_MAX_SWIPES);

// Tops the stack back up to STACK_SIZE with the most informative cards,
// dropping any the pool no longer has. Returns `session` itself when full.
const refill = (
  session: LocalTasteSession,
  cards: readonly TasteCard[],
  bySlug: ReadonlyMap<string, TasteCard>
): LocalTasteSession => {
  if (session.swipes.length >= roundEnd(session)) {
    return session;
  }
  const swiped = new Set(session.swipes.map((swipe) => swipe.slug));
  const queue = session.queue.filter(
    (slug) => bySlug.has(slug) && !swiped.has(slug)
  );
  if (queue.length >= STACK_SIZE && queue.length === session.queue.length) {
    return session;
  }
  const filled = [
    ...queue,
    ...nextTasteCards(cards, session.swipes, {
      count: STACK_SIZE - queue.length,
      pending: queue,
      seed: session.seed,
    }),
  ];
  // An exhausted pool adds nothing: keep the same object, so a render-time
  // refill settles.
  return filled.length === session.queue.length &&
    filled.every((slug, index) => slug === session.queue[index])
    ? session
    : { ...session, queue: filled };
};

/** The cards for one seed, or the failure to load them. */
type DeckState =
  | { seed: number; cards: TasteCard[] }
  | { seed: number; failed: true };

const fetchDeck = async (seed: number): Promise<DeckState> => {
  try {
    const { cards } = await getTasteDeck({ data: { seed } });
    return { cards, seed };
  } catch {
    return { failed: true, seed };
  }
};

// Nothing in this browser: a signed-in account picks up its last session
// (its latest round on the result screen), anyone else starts a new one.
const fetchLatestSession = async (): Promise<LocalTasteSession> => {
  try {
    const latest = await getMyLatestTasteSession();
    if (latest) {
      return {
        queue: [],
        roundStart: Math.max(0, latest.swipes.length - TASTE_ROUND_SIZE),
        savedSwipes: latest.swipes.length,
        seed: latest.seed,
        sessionId: latest.result.sessionId,
        swipes: latest.swipes,
      };
    }
  } catch {
    // Offline or signed out: a new session works without the server.
  }
  return freshSession();
};

const Loading = () => {
  const content = useIntlayer("taste");
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-6">
      <div
        className="bg-muted h-[min(58svh,34rem)] w-[min(92vw,52rem)] animate-pulse rounded-3xl motion-reduce:animate-none"
        aria-hidden
      />
      <output className="text-muted-foreground text-sm">
        {content.loading}
      </output>
    </div>
  );
};

type BoardStatus = "idle" | "saving" | "saved" | "unavailable" | "failed";

interface ResultScreenProps {
  session: LocalTasteSession;
  bySlug: ReadonlyMap<string, TasteCard>;
  saving: boolean;
  signedIn: boolean;
  onSwipeAgain: () => void;
  onStartOver: () => void;
  onRetrySave: () => void;
}

const ResultScreen = ({
  session,
  bySlug,
  saving,
  signedIn,
  onSwipeAgain,
  onStartOver,
  onRetrySave,
}: ResultScreenProps) => {
  const content = useIntlayer("taste");
  const signInDialog = useSignInDialog();
  const [boardStatus, setBoardStatus] = useState<BoardStatus>("idle");

  const profile = computeTasteProfile(
    session.swipes,
    (slug) => bySlug.get(slug)?.features
  );
  // The share link, once the server has exactly these swipes.
  const sessionId =
    session.sessionId && session.savedSwipes === session.swipes.length
      ? session.sessionId
      : null;
  const result: TasteResultData = {
    liked: [...profile.loved, ...profile.liked]
      .map((slug) => bySlug.get(slug))
      .filter((card) => card !== undefined),
    profile: publicTasteProfile(profile),
    sessionId,
  };
  const full = session.swipes.length >= TASTE_MAX_SWIPES;
  const boardMessages: Partial<Record<BoardStatus, string>> = {
    failed: content.boardFailed.value,
    saved: content.boardSaved.value,
    unavailable: content.boardUnavailable.value,
  };

  const saveToBoard = async (id: string) => {
    if (!signedIn) {
      signInDialog.open(content.boardSignIn.value);
      return;
    }
    setBoardStatus("saving");
    try {
      const response = await saveTasteToBoard({ data: { sessionId: id } });
      if (response.ok) {
        setBoardStatus("saved");
      } else {
        setBoardStatus(
          response.error === "boards-unavailable" ? "unavailable" : "failed"
        );
      }
    } catch {
      setBoardStatus("failed");
    }
  };

  return (
    <TasteResultView
      result={result}
      title={content.resultTitle}
      actions={
        <>
          <Button size="lg" onClick={onSwipeAgain} disabled={full}>
            <Refresh aria-hidden />
            {content.swipeAgain}
          </Button>
          <Button
            variant="outline"
            size="lg"
            disabled={!sessionId || boardStatus === "saving"}
            onClick={() => sessionId && saveToBoard(sessionId)}
          >
            <Bookmark aria-hidden />
            {content.saveToBoard}
          </Button>
          {!signedIn && (
            <Button
              variant="outline"
              size="lg"
              onClick={() => signInDialog.open(content.keepProfileReason.value)}
            >
              {content.keepProfile}
            </Button>
          )}
          <Button variant="ghost" size="lg" onClick={onStartOver}>
            {content.startOver}
          </Button>
        </>
      }
      notice={
        <output className="flex flex-col gap-2 text-sm">
          {saving && (
            <span className="text-muted-foreground">{content.saving}</span>
          )}
          {!sessionId && !saving && (
            <span className="flex flex-wrap items-center gap-2">
              {content.saveFailed}
              <Button variant="link" size="sm" onClick={onRetrySave}>
                {content.retry}
              </Button>
            </span>
          )}
          {full && (
            <span className="text-muted-foreground">{content.sessionFull}</span>
          )}
          {boardMessages[boardStatus] && (
            <span className="text-muted-foreground">
              {boardMessages[boardStatus]}
            </span>
          )}
        </output>
      }
    />
  );
};

// Client only: the session starts from this browser's storage.
const TasteSessionBody = () => {
  const content = useIntlayer("taste");
  const signedIn = Boolean(useSession().data?.user);

  // Null while a signed-in account's last session loads.
  const [session, setSession] = useState<LocalTasteSession | null>(
    () => readTasteState().current
  );
  const [claims, setClaims] = useState<TasteClaim[]>(
    () => readTasteState().claims
  );
  const [deck, setDeck] = useState<DeckState | null>(null);
  const [saving, setSaving] = useState(false);
  const [restored, setRestored] = useState<TasteSwipe>();
  const [announcement, setAnnouncement] = useState("");

  const seed = session?.seed;
  const currentDeck = deck?.seed === seed ? deck : null;
  const cards =
    currentDeck && "cards" in currentDeck ? currentDeck.cards : null;
  const bySlug = useMemo(
    () => new Map((cards ?? []).map((card) => [card.slug, card])),
    [cards]
  );

  // A new or resumed session gets its stack once its cards are in.
  if (session && cards) {
    const filled = refill(session, cards, bySlug);
    if (filled !== session) {
      setSession(filled);
    }
  }

  const needsSession = session === null;
  useEffect(() => {
    if (!needsSession) {
      return;
    }
    let active = true;
    const run = async () => {
      const latest = await fetchLatestSession();
      if (active) {
        setSession(latest);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [needsSession]);

  useEffect(() => {
    if (session) {
      writeTasteState({ claims, current: session });
    }
  }, [session, claims]);

  useEffect(() => {
    if (seed === undefined) {
      return;
    }
    let active = true;
    const run = async () => {
      const next = await fetchDeck(seed);
      if (active) {
        setDeck(next);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [seed]);

  // Signed in with guest sessions saved from this browser: claim them. Wrong
  // or used tokens can never succeed, so every attempted one is dropped.
  useEffect(() => {
    if (!signedIn || claims.length === 0) {
      return;
    }
    const attempted = claims.slice(0, CLAIM_BATCH);
    const run = async () => {
      try {
        await claimTasteSessions({ data: { sessions: attempted } });
        setClaims((current) =>
          current.filter((claim) => !attempted.includes(claim))
        );
      } catch {
        // Offline: try again on the next visit.
      }
    };
    void run();
  }, [signedIn, claims]);

  const save = async (target: LocalTasteSession) => {
    setSaving(true);
    try {
      const { claimToken, result } = await saveTasteSession({
        data: {
          claimToken: claims.find(
            (claim) => claim.sessionId === target.sessionId
          )?.claimToken,
          seed: target.seed,
          sessionId: target.sessionId,
          swipes: target.swipes,
        },
      });
      const { sessionId } = result;
      setSession((current) =>
        current?.seed === target.seed
          ? { ...current, savedSwipes: target.swipes.length, sessionId }
          : current
      );
      if (claimToken) {
        setClaims((current) => [
          ...current.filter((claim) => claim.sessionId !== sessionId),
          { claimToken, sessionId },
        ]);
      }
    } catch {
      // The result screen offers a retry while the swipes are unsaved.
    }
    setSaving(false);
  };

  const handleSwipe = (slug: string, verdict: TasteVerdict) => {
    if (!session || !cards || session.queue[0] !== slug) {
      return;
    }
    const next = refill(
      {
        ...session,
        queue: session.queue.slice(1),
        swipes: [...session.swipes, { slug, verdict }],
      },
      cards,
      bySlug
    );
    setSession(next);
    setRestored(undefined);
    setAnnouncement(
      fillText(content.announceSwipe.value, {
        title: bySlug.get(slug)?.title ?? "",
        verdict: content.verdicts[verdict].value,
      })
    );
    if (next.swipes.length >= roundEnd(next)) {
      void save(next);
    }
  };

  const handleUndo = () => {
    const last = session?.swipes.at(-1);
    if (!session || !last || session.swipes.length <= session.roundStart) {
      return;
    }
    setSession({
      ...session,
      queue: [last.slug, ...session.queue].slice(0, STACK_SIZE),
      swipes: session.swipes.slice(0, -1),
    });
    setRestored(last);
    setAnnouncement(
      fillText(content.announceUndo.value, {
        title: bySlug.get(last.slug)?.title ?? "",
      })
    );
  };

  const retryDeck = async (forSeed: number) => {
    setDeck(null);
    setDeck(await fetchDeck(forSeed));
  };

  if (seed !== undefined && currentDeck && "failed" in currentDeck) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p>{content.loadError}</p>
        <Button variant="outline" onClick={() => retryDeck(seed)}>
          {content.retry}
        </Button>
      </div>
    );
  }
  if (!session || !cards) {
    return <Loading />;
  }

  const live = (
    <div className="sr-only" aria-live="polite" aria-atomic>
      {announcement}
    </div>
  );

  if (session.swipes.length >= roundEnd(session)) {
    return (
      <>
        <ResultScreen
          // A new round or session starts with a fresh board status.
          key={`${session.seed}-${session.swipes.length}`}
          session={session}
          bySlug={bySlug}
          saving={saving}
          signedIn={signedIn}
          onSwipeAgain={() => {
            setSession({ ...session, roundStart: session.swipes.length });
            setRestored(undefined);
          }}
          onStartOver={() => {
            setSession(freshSession());
            setRestored(undefined);
          }}
          onRetrySave={() => save(session)}
        />
        {live}
      </>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-6">
      <h1 className="text-lg font-semibold tracking-tight">{content.title}</h1>
      <TasteDeck
        stack={session.queue
          .map((slug) => bySlug.get(slug))
          .filter((card) => card !== undefined)}
        current={session.swipes.length - session.roundStart + 1}
        total={roundEnd(session) - session.roundStart}
        restored={restored}
        canUndo={session.swipes.length > session.roundStart}
        onSwipe={handleSwipe}
        onUndo={handleUndo}
      />
      <p className="text-muted-foreground max-w-md text-center text-sm text-balance">
        {content.controlsHint}
      </p>
      {live}
    </div>
  );
};

/**
 * The /taste session: a deck of 25 cards per round, then the Taste Profile.
 * State lives in localStorage (guests and signed-in alike) so a reload
 * resumes; each finished round is saved to the server, which gives the
 * share link. Guests keep a claim token and claim the session on sign-in.
 */
export const TasteSession = () => (
  <TastePage>
    <ClientOnly fallback={<Loading />}>
      <TasteSessionBody />
    </ClientOnly>
  </TastePage>
);

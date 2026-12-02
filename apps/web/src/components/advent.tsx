import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "@tanstack/react-router";
import confetti from "canvas-confetti";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { ChevronLeft } from "reicon-react/icons/ChevronLeft";
import { ChevronRight } from "reicon-react/icons/ChevronRight";
import { Gift } from "reicon-react/icons/Gift";

import { LocalizedLink as Link } from "@/components/localized-link";
import {
  DetailOverlay,
  MotionPreview,
  OverlayCloseButton,
  OverlayPlayer,
  StepButton,
  useArrowSteps,
} from "@/components/motion-video";
import {
  LockedPromptSection,
  MoveBody,
  MoveTitleCard,
  PromptSection,
} from "@/components/moves";
import type { LocalPrices } from "@/constants/plans";
import { ROUTES } from "@/constants/routes";
import { useLocalizedNavigate } from "@/hooks/use-localized-navigate";
import {
  ADVENT_DOORS,
  ADVENT_YEAR,
  DOOR_ORDER,
  WIDE_DOORS,
  doorOpensAt,
} from "@/lib/advent";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/registry/ui/button";
import type {
  AdventCalendar,
  AdventDoor,
  AdventGift,
} from "@/server/advent-functions";

// The Advent calendar (/advent): an intro tile and 24 doors on a grid of
// square cells, hung out of order like a paper calendar's. Shut doors show
// their date; open ones loop their move's clip. The newest open door stays
// shut until the visitor opens it (remembered in localStorage): its flap
// swings open, and its gift opens as an overlay route over the grid.

const HOUR_MS = 3_600_000;
const STORAGE_KEY = `motionvideo-advent-${ADVENT_YEAR}`;
// Flap swing (ms): the gift opens partway through, while it is still moving.
const SWING_MS = 700;
const NAVIGATE_AFTER_MS = 420;
// Brand yellows (--primary and the CTA gradient) and white, for the burst.
const BURST_COLORS = ["#ffd21f", "#ffe680", "#f5a524", "#ffffff"];

// ── The newest door the visitor has opened ─────────────────────────────────

const subscribeStorage = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};
const readOpened = () => {
  try {
    return Number(localStorage.getItem(STORAGE_KEY)) || 0;
  } catch {
    return 0;
  }
};
const rememberOpened = (day: number) => {
  try {
    if (readOpened() < day) {
      localStorage.setItem(STORAGE_KEY, String(day));
      // `storage` only fires in other tabs; tell this one too.
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    }
  } catch {
    // Private mode or storage off: the door just stays shut on the next visit.
  }
};
/** The newest door opened here; 0 on the server and while hydrating. */
const useOpenedUpTo = () =>
  useSyncExternalStore(subscribeStorage, readOpened, () => 0);

// ── Clock ──────────────────────────────────────────────────────────────────

const subscribeSecond = (tick: () => void) => {
  const id = window.setInterval(tick, 1000);
  return () => window.clearInterval(id);
};
const nowSecond = () => Math.floor(Date.now() / 1000) * 1000;
/** Now (ms, whole seconds), ticking; null on the server and while hydrating. */
const useNow = () =>
  useSyncExternalStore(subscribeSecond, nowSecond, () => null);

const pad = (value: number) => String(value).padStart(2, "0");
const clock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
};

/** "Dec 7", in the page's language. */
const useDoorDate = () => {
  const { locale } = useLocale();
  const format = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return (day: number) => format.format(Date.UTC(ADVENT_YEAR, 11, day));
};

/**
 * Under the intro: the countdown to the next door (in its last day), the
 * date of the first, or that they're all open. Reloads the calendar when a
 * door opens while the page is up.
 */
const NextDoor = ({ openCount }: { openCount: number }) => {
  const content = useIntlayer("advent");
  const router = useRouter();
  const now = useNow();
  const next = openCount < ADVENT_DOORS ? openCount + 1 : null;
  const opensAt = next ? doorOpensAt(next) : null;
  const reloadedFor = useRef<number | null>(null);
  useEffect(() => {
    // Once per door, so a clock ahead of the server's can't loop.
    if (
      now !== null &&
      next &&
      opensAt &&
      now >= opensAt &&
      reloadedFor.current !== next
    ) {
      reloadedFor.current = next;
      void router.invalidate();
    }
  }, [now, next, opensAt, router]);

  if (!opensAt) {
    return <p className="text-muted-foreground text-sm">{content.allOpen}</p>;
  }
  if (openCount === 0 && (now === null || opensAt - now > 24 * HOUR_MS)) {
    return <p className="text-muted-foreground text-sm">{content.firstDoor}</p>;
  }
  return (
    <p className="text-muted-foreground flex items-baseline gap-2 text-sm">
      {content.nextDoor}
      <span className="text-foreground font-mono text-base tabular-nums">
        {/* Same width before hydration, so nothing shifts. */}
        {now === null ? "--:--:--" : clock(opensAt - now)}
      </span>
    </p>
  );
};

/** The first tile: title, copy, what's next and the way into Pro. */
const AdventIntro = ({ calendar }: { calendar: AdventCalendar }) => {
  const content = useIntlayer("advent");
  return (
    <section
      aria-labelledby="advent-title"
      className="flex h-full flex-col justify-end gap-4 p-1"
    >
      <Gift aria-hidden="true" className="text-primary size-8" />
      <header>
        <h1
          id="advent-title"
          className="text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl"
        >
          {content.title}
        </h1>
        <p className="text-muted-foreground mt-2 max-w-md text-sm leading-snug text-pretty">
          {calendar.closed ? content.introClosed : content.intro}
        </p>
      </header>
      {!calendar.closed && <NextDoor openCount={calendar.openCount} />}
      <div className="flex flex-wrap gap-2">
        <Link
          to={ROUTES.PRO}
          data-track="advent_pro"
          className={buttonVariants({ variant: "gradient", size: "lg" })}
        >
          {content.getPro}
        </Link>
        <Link
          to={ROUTES.MOVES}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          {content.allMoves}
        </Link>
      </div>
    </section>
  );
};

const doorSpan = (day: number) => {
  if (day === ADVENT_DOORS) {
    return "col-span-2 row-span-2";
  }
  return WIDE_DOORS.has(day) ? "col-span-2" : "";
};

/** A door before its day: its number and date, behind a perforated edge. */
const ShutDoor = ({ day }: { day: number }) => {
  const content = useIntlayer("advent");
  const date = useDoorDate();
  return (
    <div className="bg-card shadow-outline relative flex size-full flex-col justify-between rounded-xl p-4">
      <span className="sr-only">
        {`${content.door.value} ${day}, ${content.opens.value} ${date(day)}`}
      </span>
      <span
        aria-hidden="true"
        className="border-border pointer-events-none absolute inset-2 rounded-lg border border-dashed"
      />
      <span
        aria-hidden="true"
        className="text-foreground/80 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl"
      >
        {day}
      </span>
      <span aria-hidden="true" className="text-muted-foreground text-xs">
        {date(day)}
      </span>
    </div>
  );
};

/** An open door: its move's clip (or name) and a caption, linking to the gift. */
const OpenDoor = ({
  door,
  paused,
  tabbable = true,
}: {
  door: Extract<AdventDoor, { open: true }>;
  paused: boolean;
  tabbable?: boolean;
}) => {
  const content = useIntlayer("advent");
  return (
    <Link
      to={ROUTES.ADVENT_DOOR}
      params={{ day: String(door.day) }}
      resetScroll={false}
      tabIndex={tabbable ? undefined : -1}
      aria-label={`${content.door.value} ${door.day}: ${door.move.name}`}
      className="group/door focus-visible:ring-ring relative block size-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
    >
      {door.media ? (
        <MotionPreview video={door.media} paused={paused} fill />
      ) : (
        <span className="bg-card shadow-outline flex size-full items-end rounded-xl p-4">
          <span className="text-lg leading-tight font-semibold tracking-tight text-balance">
            {door.move.name}
          </span>
        </span>
      )}
      <span className="absolute top-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium text-white tabular-nums backdrop-blur-sm">
        {door.day}
      </span>
      {door.media && (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-xl bg-linear-to-t from-black/70 to-transparent p-3 pt-10 text-sm font-medium tracking-tight text-white">
          <span className="block truncate">{door.move.name}</span>
        </span>
      )}
    </Link>
  );
};

/**
 * Today's door, until it's opened: a flap over the open door. Opening swings
 * it back on its left hinge (at once under reduced motion), with a burst of
 * confetti from the door, and opens the gift.
 */
const FlapDoor = ({
  door,
  paused,
}: {
  door: Extract<AdventDoor, { open: true }>;
  paused: boolean;
}) => {
  const content = useIntlayer("advent");
  const navigate = useLocalizedNavigate();
  const [swinging, setSwinging] = useState(false);
  const go = () => {
    rememberOpened(door.day);
    void navigate({
      to: ROUTES.ADVENT_DOOR,
      params: { day: String(door.day) },
      resetScroll: false,
    });
  };
  const open = (target: HTMLElement) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      go();
      return;
    }
    setSwinging(true);
    const rect = target.getBoundingClientRect();
    void confetti({
      particleCount: 70,
      spread: 75,
      startVelocity: 32,
      scalar: 0.8,
      ticks: 160,
      colors: BURST_COLORS,
      origin: {
        x: (rect.left + rect.width / 2) / innerWidth,
        y: (rect.top + rect.height / 2) / innerHeight,
      },
    });
    window.setTimeout(go, NAVIGATE_AFTER_MS);
  };
  return (
    <div className="relative size-full perspective-[1400px]">
      {/* Out of the tab order and hidden from screen readers until open. */}
      <div aria-hidden={!swinging} className="size-full">
        <OpenDoor door={door} paused={paused || !swinging} tabbable={false} />
      </div>
      <button
        type="button"
        onClick={(event) => open(event.currentTarget)}
        aria-label={`${content.openToday.value}: ${content.door.value} ${door.day}`}
        style={{ transitionDuration: `${SWING_MS}ms` }}
        className={cn(
          "from-cta-from to-cta-to text-cta-foreground shadow-cta focus-visible:ring-ring absolute inset-0 flex origin-left flex-col justify-between rounded-xl bg-linear-to-b p-4 text-left transition-[transform,opacity] ease-(--ease-out) outline-none backface-hidden focus-visible:ring-2 focus-visible:ring-offset-2",
          "hover:transform-[rotateY(-8deg)]",
          swinging &&
            "pointer-events-none transform-[rotateY(-105deg)]! opacity-0"
        )}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-lg border border-dashed border-current/30"
        />
        <span className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
          {door.day}
        </span>
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Gift aria-hidden="true" className="size-4" />
          {content.openToday}
        </span>
      </button>
    </div>
  );
};

/** The calendar: the intro tile, then the doors in their hanging order. */
export const AdventGrid = ({
  calendar,
  paused,
}: {
  calendar: AdventCalendar;
  /** A gift is open over the grid: hold the clips. */
  paused: boolean;
}) => {
  const openedUpTo = useOpenedUpTo();
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-[1800px] px-4 pt-6 pb-16 sm:px-6 lg:pt-3"
    >
      {/* Square cells: rows as tall as the columns are wide. */}
      <div className="@container">
        <div className="grid grid-flow-dense auto-rows-[calc((100cqw_-_(var(--cols)_-_1)_*_0.75rem)_/_var(--cols))] grid-cols-[repeat(var(--cols),minmax(0,1fr))] gap-3 [--cols:2] sm:[--cols:3] md:[--cols:4] lg:[--cols:6]">
          <div className="col-span-2 row-span-2">
            <AdventIntro calendar={calendar} />
          </div>
          {DOOR_ORDER.map((day) => {
            const door = calendar.doors[day - 1];
            let tile: ReactNode = <ShutDoor day={day} />;
            if (door.open) {
              const newest = day === calendar.openCount && !calendar.closed;
              tile =
                newest && openedUpTo < day ? (
                  <FlapDoor door={door} paused={paused} />
                ) : (
                  <OpenDoor door={door} paused={paused} />
                );
            }
            return (
              <div key={day} className={doorSpan(day)}>
                {tile}
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
};

/**
 * A door's gift, over the calendar: its move's example on the stage, and in
 * the sidebar the door's note, the move's prompt (free until the calendar
 * closes, then Pro) and the move's write-up.
 */
export const AdventGiftOverlay = ({
  gift,
  signedIn,
  prices,
  onClose,
  previous,
  next,
}: {
  gift: Extract<AdventGift, { status: "open" }>;
  signedIn: boolean;
  prices: Promise<LocalPrices | null>;
  onClose: () => void;
  previous?: () => void;
  next?: () => void;
}) => {
  const content = useIntlayer("advent");
  const moves = useIntlayer("moves");
  const gallery = useIntlayer("motion-gallery");
  const [failed, setFailed] = useState<string | null>(null);
  const { move } = gift;
  const [example] = gift.examples;
  useArrowSteps(previous, next);
  // Opening a door by its link (not the flap) counts as opening it too.
  useEffect(() => rememberOpened(gift.day), [gift.day]);

  return (
    <DetailOverlay
      onClose={onClose}
      glow={example?.poster}
      stage={
        example ? (
          <OverlayPlayer
            key={example.slug}
            video={example}
            onError={() => setFailed(example.slug)}
          />
        ) : (
          <MoveTitleCard move={move} />
        )
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <OverlayCloseButton label={content.closeGift.value} />
          <div className="flex shrink-0 gap-2">
            <StepButton
              onStep={previous}
              icon={ChevronLeft}
              label={content.previousDoor.value}
              endLabel={content.noPreviousDoor.value}
            />
            <StepButton
              onStep={next}
              icon={ChevronRight}
              label={content.nextDoorButton.value}
              endLabel={content.noNextDoor.value}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm tabular-nums">
            {content.door} {gift.day}
          </span>
          <Dialog.Title className="text-xl leading-tight font-semibold tracking-tight text-balance">
            {move.name}
          </Dialog.Title>
        </div>
        <Dialog.Description className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {gift.note}
        </Dialog.Description>
      </div>
      {example && failed === example.slug && (
        <p role="alert" className="text-destructive text-sm">
          {gallery.videoError}
        </p>
      )}
      {gift.prompt.locked ? (
        <LockedPromptSection signedIn={signedIn} move={move} prices={prices} />
      ) : (
        <div className="flex flex-col gap-2">
          <PromptSection prompt={gift.prompt.prompt} />
          {gift.free && (
            <p className="text-muted-foreground text-xs text-pretty">
              {content.freeNote}{" "}
              <Link
                to={ROUTES.PRO}
                data-track="advent_pro"
                data-track-door={String(gift.day)}
                className="text-foreground underline-offset-2 hover:underline"
              >
                {content.getPro}
              </Link>
            </p>
          )}
        </div>
      )}
      <Link
        to={ROUTES.MOVE}
        params={{ family: move.family, slug: move.slug }}
        className={cn(buttonVariants({ variant: "outline" }), "self-start")}
      >
        {content.openMove}
      </Link>
      <section aria-label={moves.about.value} className="flex flex-col gap-3">
        <h2 className="text-base font-medium">{moves.about}</h2>
        <MoveBody body={move.body} />
      </section>
    </DetailOverlay>
  );
};

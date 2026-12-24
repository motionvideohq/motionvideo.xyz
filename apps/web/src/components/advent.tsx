import { Dialog } from "@base-ui/react/dialog";
import { useRouter, useRouterState } from "@tanstack/react-router";
import confetti from "canvas-confetti";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { ArrowUpRight } from "reicon-react/icons/ArrowUpRight";
import { ChevronLeft } from "reicon-react/icons/ChevronLeft";
import { Gift } from "reicon-react/icons/Gift";
import { Lock } from "reicon-react/icons/Lock";
import { Settings } from "reicon-react/icons/Settings";
import { Share } from "reicon-react/icons/Share";

import { CopyIcon } from "@/components/copy-icon";
import { LocalizedLink as Link } from "@/components/localized-link";
import {
  MotionPreview,
  OverlayCloseButton,
  OverlayPlayer,
} from "@/components/motion-video";
import {
  LockedPromptSection,
  MoveBody,
  MoveTitleCard,
} from "@/components/moves";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import type { LocalPrices } from "@/constants/plans";
import { ROUTES } from "@/constants/routes";
import { useLocalizedNavigate } from "@/hooks/use-localized-navigate";
import { useTransientStatus } from "@/hooks/use-transient-status";
import {
  ADVENT_CLOSES_AT,
  ADVENT_DOORS,
  ADVENT_YEAR,
  DOOR_ORDER,
  MODAL_WIDE_DOORS,
  WIDE_DOORS,
  doorOpensAt,
  openDoorCount,
} from "@/lib/advent";
import type { MovePrompt } from "@/lib/moves";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/registry/ui/button";
import { getAdventCalendar } from "@/server/advent-functions";
import type {
  AdventCalendar,
  AdventDoor,
  AdventGift,
} from "@/server/advent-functions";

// The Advent calendar (/advent): an intro tile and 24 doors on a grid of
// square cells, hung out of order like a paper calendar's. Shut doors show
// their date; open ones loop their move's clip. The newest open door stays
// shut until the visitor opens it (remembered in localStorage): its flap
// swings open onto the door's page (/advent/<day>). While the calendar runs,
// a gift in the bottom-right corner of every other page opens it in a modal
// (AdventLauncher).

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

// ── The opening animation, which a visitor can turn off ─────────────────────

const ANIMATION_KEY = "motionvideo-advent-animation";
const readAnimation = () => {
  try {
    return localStorage.getItem(ANIMATION_KEY) !== "off";
  } catch {
    return true;
  }
};
const setAnimation = (on: boolean) => {
  try {
    localStorage.setItem(ANIMATION_KEY, on ? "on" : "off");
    window.dispatchEvent(new StorageEvent("storage", { key: ANIMATION_KEY }));
  } catch {
    // Storage off: the setting lasts until the page reloads, at most.
  }
};
/** Whether today's door swings open with a burst (on unless turned off). */
const useOpeningAnimation = () =>
  useSyncExternalStore(subscribeStorage, readAnimation, () => true);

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

/** A door's date ("Dec 7"), weekday ("Mon") and full date ("Tuesday,
 * December 1"), in the page's language. */
const useDoorDate = () => {
  const { locale } = useLocale();
  const date = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  });
  const long = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  return {
    date: (day: number) => date.format(Date.UTC(ADVENT_YEAR, 11, day)),
    weekday: (day: number) => weekday.format(Date.UTC(ADVENT_YEAR, 11, day)),
    long: (day: number) => long.format(Date.UTC(ADVENT_YEAR, 11, day)),
  };
};

// Twinkling dots around the gift and door 24: left, top (%), delay (s).
const SPARKLES = [
  [8, 30, 0],
  [88, 22, 0.6],
  [18, 78, 1.2],
  [82, 70, 0.3],
  [50, 8, 1.6],
  [62, 90, 0.9],
] as const;

const Sparkles = () => (
  <span aria-hidden="true" className="pointer-events-none absolute inset-0">
    {SPARKLES.map(([left, top, delay]) => (
      <span
        key={`${left}-${top}`}
        style={{
          left: `${left}%`,
          top: `${top}%`,
          animationDelay: `${delay}s`,
        }}
        className="bg-primary motion-safe:animate-advent-twinkle absolute size-1 rounded-full opacity-0"
      />
    ))}
  </span>
);

// React Bits' Gift Box (three.js), from the private Pro repo (see
// scripts/pull-pro-content.mjs: its licence lets us use it on the site, not
// publish its source here). Loaded on demand, so three.js stays out of the
// pages' main bundle.
const GiftBox = lazy(() => import("@/components/gift-box/GiftBox"));

const subscribeDark = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");

/**
 * The 3D gift in the brand colours (the CTA yellow box, a white ribbon),
 * lit for the current theme. It idles with a little hop; with `onOpen` it
 * unwraps on click and springs out its contents.
 */
const Gift3D = ({
  size,
  grow,
  label,
  onOpen,
  onReveal,
  children,
}: {
  size: number;
  grow?: number;
  /** The unwrap button's name; without `onOpen` there's no button. */
  label?: string;
  onOpen?: () => void;
  onReveal?: () => void;
  children?: ReactNode;
}) => {
  const dark = useSyncExternalStore(subscribeDark, isDark, () => false);
  return (
    <Suspense fallback={null}>
      <GiftBox
        theme={dark ? "dark" : "light"}
        size={size}
        grow={grow}
        boxColor="#ffbe25"
        ribbonColor="#ffffff"
        openOnClick={Boolean(onOpen)}
        label={label}
        onOpen={onOpen}
        onReveal={onReveal}
      >
        {children}
      </GiftBox>
    </Suspense>
  );
};

/**
 * The next door's opening time and the time now (null while hydrating).
 * `onOpen` runs once when the next door opens while the page is up, so the
 * calendar can reload; once per door, so a clock ahead of the server's
 * can't loop.
 */
const useNextDoor = (openCount: number, onOpen: () => void) => {
  const now = useNow();
  const next = openCount < ADVENT_DOORS ? openCount + 1 : null;
  const opensAt = next ? doorOpensAt(next) : null;
  const reloadedFor = useRef<number | null>(null);
  useEffect(() => {
    if (
      now !== null &&
      next &&
      opensAt &&
      now >= opensAt &&
      reloadedFor.current !== next
    ) {
      reloadedFor.current = next;
      onOpen();
    }
  }, [now, next, opensAt, onOpen]);
  return { now, opensAt };
};

/**
 * Under the intro: the countdown to the next door (in its last day), the
 * date of the first, or that they're all open.
 */
const NextDoor = ({ openCount }: { openCount: number }) => {
  const content = useIntlayer("advent");
  const router = useRouter();
  const reload = useCallback(() => {
    void router.invalidate();
  }, [router]);
  const { now, opensAt } = useNextDoor(openCount, reload);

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

/**
 * A door before its day: its number, date (or weekday, in the modal) and a
 * lock, behind a perforated edge. It lifts a little under the pointer and
 * shakes when clicked. Door 24 is the big one: centred, glowing, sparkling.
 * `onPeek` reports the door the pointer or focus is on (the modal's
 * countdown shows its time).
 */
const ShutDoor = ({
  day,
  weekday = false,
  onPeek,
}: {
  day: number;
  weekday?: boolean;
  onPeek?: (day: number | null) => void;
}) => {
  const content = useIntlayer("advent");
  const dates = useDoorDate();
  const [shaking, setShaking] = useState(false);
  const eve = day === ADVENT_DOORS;
  const caption = weekday ? dates.weekday(day) : dates.date(day);
  const numberClass =
    "text-muted-foreground leading-[1.1] font-semibold tracking-tight tabular-nums";
  return (
    // A size container: the number scales with the tile's shorter side
    // (cqmin), so the modal's small and wide doors match their neighbours.
    <button
      type="button"
      aria-disabled="true"
      onClick={() => setShaking(true)}
      onAnimationEnd={() => setShaking(false)}
      onPointerEnter={() => onPeek?.(day)}
      onPointerLeave={() => onPeek?.(null)}
      onFocus={() => onPeek?.(day)}
      onBlur={() => onPeek?.(null)}
      className={cn(
        "bg-card shadow-outline focus-visible:ring-ring [container-type:size] relative flex size-full cursor-default flex-col justify-between overflow-hidden rounded-xl p-3 text-left transition-[translate,rotate] duration-300 ease-(--ease-out) outline-none hover:-translate-y-0.5 hover:-rotate-1 focus-visible:ring-2 motion-reduce:transition-none",
        shaking && "motion-safe:animate-advent-wiggle"
      )}
    >
      <span className="sr-only">
        {`${content.door.value} ${day}, ${content.opens.value} ${dates.date(day)}`}
      </span>
      <span
        aria-hidden="true"
        className="border-border pointer-events-none absolute inset-2 rounded-lg border border-dashed"
      />
      {eve ? (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,color-mix(in_oklab,var(--primary)_22%,transparent),transparent_60%)]"
          />
          <Sparkles />
          <span
            aria-hidden="true"
            className="relative m-auto flex flex-col items-center gap-1"
          >
            <span
              className={cn(numberClass, "text-[clamp(3rem,38cqmin,6rem)]")}
            >
              {day}
            </span>
            <span className="text-muted-foreground text-sm">
              {content.christmasEve}
            </span>
          </span>
        </>
      ) : (
        <span
          aria-hidden="true"
          className={cn(numberClass, "text-[clamp(2.25rem,26cqmin,3rem)]")}
        >
          {day}
        </span>
      )}
      <span
        aria-hidden="true"
        className="text-muted-foreground relative flex items-center justify-between text-xs"
      >
        <span>{eve ? null : caption}</span>
        <Lock className="size-3.5" />
      </span>
    </button>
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
      tabIndex={tabbable ? undefined : -1}
      aria-label={`${content.door.value} ${door.day}: ${door.move.name}`}
      className="group/door focus-visible:ring-ring relative block size-full rounded-xl transition-[translate] duration-300 ease-(--ease-out) outline-none hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-offset-2 motion-reduce:transition-none"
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
      {/* The gift turns into the way in under the pointer. */}
      <span
        aria-hidden="true"
        className="absolute top-2.5 right-2.5 grid size-6 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm *:col-start-1 *:row-start-1 *:size-3.5 *:transition-[opacity,scale] *:duration-200"
      >
        <Gift className="group-hover/door:scale-50 group-hover/door:opacity-0 group-focus-visible/door:scale-50 group-focus-visible/door:opacity-0" />
        <ArrowUpRight className="scale-50 opacity-0 group-hover/door:scale-100 group-hover/door:opacity-100 group-focus-visible/door:scale-100 group-focus-visible/door:opacity-100" />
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
 * it back on its left hinge with a burst of confetti from the door (at once
 * under reduced motion, or with the opening animation off), and opens the
 * gift.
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
  const animate = useOpeningAnimation();
  const go = () => {
    // Not marked opened yet: the door's page unwraps the gift, then marks it.
    void navigate({
      to: ROUTES.ADVENT_DOOR,
      params: { day: String(door.day) },
    });
  };
  const open = (target: HTMLElement) => {
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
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
    <div className="[container-type:size] relative size-full perspective-[1400px]">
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
          "from-cta-from to-cta-to text-cta-foreground shadow-cta focus-visible:ring-ring absolute inset-0 flex origin-left flex-col justify-between rounded-xl bg-linear-to-b p-3 text-left transition-[transform,opacity] ease-(--ease-out) outline-none backface-hidden focus-visible:ring-2 focus-visible:ring-offset-2",
          "hover:transform-[rotateY(-8deg)]",
          swinging &&
            "pointer-events-none transform-[rotateY(-105deg)]! opacity-0"
        )}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-lg border border-dashed border-current/30"
        />
        <span className="text-[clamp(2.25rem,26cqmin,3rem)] leading-[1.1] font-semibold tracking-tight tabular-nums">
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

/** A door in its current state: shut, today's (until opened), or open. */
const DoorTile = ({
  door,
  calendar,
  openedUpTo,
  paused,
  weekday,
  onPeek,
}: {
  door: AdventDoor;
  calendar: AdventCalendar;
  openedUpTo: number;
  paused: boolean;
  weekday?: boolean;
  onPeek?: (day: number | null) => void;
}) => {
  if (!door.open) {
    return <ShutDoor day={door.day} weekday={weekday} onPeek={onPeek} />;
  }
  const newest = door.day === calendar.openCount && !calendar.closed;
  return newest && openedUpTo < door.day ? (
    <FlapDoor door={door} paused={paused} />
  ) : (
    <OpenDoor door={door} paused={paused} />
  );
};

/** The calendar: the intro tile, then the doors in their hanging order. */
export const AdventGrid = ({ calendar }: { calendar: AdventCalendar }) => {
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
          {DOOR_ORDER.map((day) => (
            <div key={day} className={doorSpan(day)}>
              <DoorTile
                door={calendar.doors[day - 1]}
                calendar={calendar}
                openedUpTo={openedUpTo}
                paused={false}
              />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
};

// ── Launcher ───────────────────────────────────────────────────────────────

/**
 * Shares a page: the share sheet on touch screens, else copies the link
 * (`shared` flashes after).
 */
const useShare = () => {
  const [status, flash] = useTransientStatus<"idle" | "copied">("idle");
  const share = async (path: string, title: string) => {
    const url = new URL(path, window.location.origin).href;
    if ("share" in navigator && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
      } catch {
        // Dismissed, or the share sheet failed: nothing to undo.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("copied");
    } catch {
      // Clipboard denied: the address bar still has the link.
    }
  };
  return { shared: status === "copied", share };
};

const subscribeNever = () => () => {
  /* Read once per page load; nothing to unsubscribe from. */
};
const isRunning = () => {
  const now = Date.now();
  return now >= doorOpensAt(1) && now < ADVENT_CLOSES_AT;
};
const openNow = () => openDoorCount(Date.now());
// The modal needs room for seven columns; narrower screens go to /advent.
const MODAL_QUERY = "(min-width: 64rem)";

const UNIT_MS = {
  day: 86_400_000,
  hour: 3_600_000,
  minute: 60_000,
  second: 1000,
} as const;
type TimeUnit = keyof typeof UNIT_MS;

/**
 * Time left as large numbers with small localized units ("12h 11m 56s");
 * days, hours and minutes once it's over a day. Dashes while hydrating.
 */
const TimeLeft = ({ ms }: { ms: number | null }) => {
  const { locale } = useLocale();
  const left = Math.max(0, ms ?? 0);
  const units: TimeUnit[] =
    left >= UNIT_MS.day
      ? ["day", "hour", "minute"]
      : ["hour", "minute", "second"];
  const values = units.map((unit, index) => {
    const larger =
      index === 0 ? Number.POSITIVE_INFINITY : UNIT_MS[units[index - 1]];
    return Math.floor((left % larger) / UNIT_MS[unit]);
  });
  return (
    <span className="flex items-baseline gap-2.5 text-3xl font-semibold tracking-tight tabular-nums">
      {units.map((unit, index) => (
        <span key={unit}>
          {new Intl.NumberFormat(locale, {
            style: "unit",
            unit,
            unitDisplay: "narrow",
          })
            .formatToParts(values[index])
            .map((part, position) =>
              part.type === "integer" ? (
                // oxlint-disable-next-line no-array-index-key
                <span key={position}>
                  {ms === null ? "--" : pad(values[index])}
                </span>
              ) : (
                // oxlint-disable-next-line no-array-index-key
                <span
                  key={position}
                  className="text-muted-foreground text-sm font-medium"
                >
                  {part.value}
                </span>
              )
            )}
        </span>
      ))}
    </span>
  );
};

/**
 * The modal's first tile: the countdown to the next door, or, while a shut
 * door is pointed at or focused (`peek`), to that one.
 */
const CountdownTile = ({
  openCount,
  peek,
  onDoorOpens,
}: {
  openCount: number;
  peek: number | null;
  onDoorOpens: () => void;
}) => {
  const content = useIntlayer("advent");
  const { now, opensAt } = useNextDoor(openCount, onDoorOpens);
  const target = peek ? doorOpensAt(peek) : opensAt;
  let label: ReactNode = content.allOpen;
  if (peek) {
    label = content.notOpenYet;
  } else if (target) {
    label = content.nextDoor;
  }
  return (
    <div className="bg-card shadow-outline flex size-full items-center justify-between gap-4 rounded-xl pr-2 pl-5">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-muted-foreground text-sm">{label}</span>
        {target && <TimeLeft ms={now === null ? null : target - now} />}
      </div>
      <div aria-hidden="true" className="size-24 shrink-0">
        <Gift3D size={96} />
      </div>
    </div>
  );
};

const modalSpan = (day: number) => {
  if (day === ADVENT_DOORS) {
    // Pinned to the bottom-right corner: in day order it would come after
    // 20–23 and push past the fifth row.
    return "col-span-3 col-start-5 row-span-2 row-start-4";
  }
  return MODAL_WIDE_DOORS.has(day) ? "col-span-2" : "";
};

// The modal's eyebrow: the calendar's dates, "December 1 – 24, 2026".
const FIRST_DATE = Date.UTC(ADVENT_YEAR, 11, 1);
const LAST_DATE = Date.UTC(ADVENT_YEAR, 11, ADVENT_DOORS);

/**
 * The calendar in a modal: the countdown, then the doors in day order. The
 * launcher loads its data each time it opens, so a door that opened since
 * shows; null while loading.
 */
const AdventModal = ({
  open,
  onOpenChange,
  calendar,
  onReload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  calendar: AdventCalendar | "failed" | null;
  onReload: () => void;
}) => {
  const content = useIntlayer("advent");
  const { locale } = useLocale();
  const openedUpTo = useOpenedUpTo();
  const { shared, share } = useShare();
  const animate = useOpeningAnimation();
  // The shut door under the pointer or focus, whose time the countdown shows.
  const [peek, setPeek] = useState<number | null>(null);

  const range = new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).formatRange(FIRST_DATE, LAST_DATE);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="bg-background/60 fixed inset-0 z-50 backdrop-blur-sm transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="bg-popover text-popover-foreground shadow-popover fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100svh-4rem)] w-[min(64rem,calc(100vw-4rem))] -translate-1/2 flex-col gap-5 overflow-y-auto rounded-3xl p-6 transition-[opacity,scale] duration-200 ease-(--ease-out) outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-sm">{range}</span>
              <Dialog.Title className="text-xl leading-tight font-semibold tracking-tight">
                <Link to={ROUTES.ADVENT} className="hover:underline">
                  {content.title}
                </Link>
              </Dialog.Title>
              <Dialog.Description className="text-muted-foreground text-sm">
                {content.tagline}
              </Dialog.Description>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="secondary"
                size="lg"
                className="rounded-full"
                onClick={() => share(ROUTES.ADVENT, content.title.value)}
                data-track="advent_share"
              >
                <Share aria-hidden="true" />
                {shared ? content.linkCopied : content.share}
              </Button>
              <Popover>
                <PopoverTrigger
                  aria-label={content.settings.value}
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "icon-lg" }),
                    "rounded-full"
                  )}
                >
                  <Settings aria-hidden="true" />
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="flex items-center gap-4 py-2.5 pr-2.5 pl-3.5"
                >
                  <label htmlFor="advent-animation" className="text-sm">
                    {content.openingAnimation}
                  </label>
                  <Switch
                    id="advent-animation"
                    checked={animate}
                    onCheckedChange={setAnimation}
                  />
                </PopoverContent>
              </Popover>
              <OverlayCloseButton label={content.close.value} />
            </div>
          </div>
          {calendar === "failed" ? (
            <p role="alert" className="text-destructive text-sm">
              {content.loadError}
            </p>
          ) : (
            // Rows three quarters as tall as the columns are wide: seven
            // columns and five rows fit a laptop screen.
            <div className="bg-muted/60 @container rounded-2xl p-2">
              <div className="grid auto-rows-[calc((100cqw_-_3rem)_/_7_*_0.75)] grid-cols-7 gap-2">
                <div className="col-span-3">
                  {calendar ? (
                    <CountdownTile
                      openCount={calendar.openCount}
                      peek={peek}
                      onDoorOpens={onReload}
                    />
                  ) : (
                    <div className="bg-card size-full animate-pulse rounded-xl" />
                  )}
                </div>
                {Array.from({ length: ADVENT_DOORS }, (_, index) => {
                  const day = index + 1;
                  return (
                    <div key={day} className={modalSpan(day)}>
                      {calendar ? (
                        <DoorTile
                          door={calendar.doors[index]}
                          calendar={calendar}
                          openedUpTo={openedUpTo}
                          paused={false}
                          weekday
                          onPeek={setPeek}
                        />
                      ) : (
                        <div className="bg-card size-full animate-pulse rounded-xl" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

/**
 * The calendar modal for a page: `show` opens it and loads the calendar
 * (each time, so a door that opened since shows); render `modal`. Going to
 * another page (a door, from the modal) closes it behind.
 */
const useAdventModal = () => {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const [open, setOpen] = useState(false);
  const [shownOn, setShownOn] = useState(pathname);
  if (shownOn !== pathname) {
    setShownOn(pathname);
    setOpen(false);
  }
  const [calendar, setCalendar] = useState<AdventCalendar | "failed" | null>(
    null
  );
  const load = useCallback(async () => {
    try {
      setCalendar(await getAdventCalendar());
    } catch {
      setCalendar("failed");
    }
  }, []);
  const show = useCallback(() => {
    setOpen(true);
    void load();
  }, [load]);
  return {
    pathname,
    show,
    modal: (
      <AdventModal
        open={open}
        onOpenChange={setOpen}
        calendar={calendar}
        onReload={load}
      />
    ),
  };
};

/**
 * A link to /advent that opens the calendar modal instead on screens wide
 * enough for it.
 */
const CalendarLink = ({
  onShow,
  ...props
}: Omit<ComponentPropsWithRef<"a">, "href"> & { onShow: () => void }) => (
  <Link
    to={ROUTES.ADVENT}
    onClick={(event) => {
      if (matchMedia(MODAL_QUERY).matches) {
        event.preventDefault();
        onShow();
      }
    }}
    {...props}
  />
);

/**
 * The gift in the bottom-right corner while the calendar runs, on every page
 * but /advent itself (which is the calendar). It opens the calendar in a
 * modal on wide screens and goes to /advent on narrow ones. A dot marks a
 * door the visitor hasn't opened yet. While it shows, `<html
 * data-advent-launcher>` moves the follow prompt out of its corner
 * (FollowPrompt), so the gift never moves under the pointer.
 */
export const AdventLauncher = () => {
  const content = useIntlayer("advent");
  const running = useSyncExternalStore(subscribeNever, isRunning, () => false);
  const openCount = useSyncExternalStore(subscribeNever, openNow, () => 0);
  const openedUpTo = useOpenedUpTo();
  const { pathname, show, modal } = useAdventModal();
  const visible = running && !/\/advent\/?$/u.test(pathname);

  useEffect(() => {
    if (!visible) {
      return;
    }
    const root = document.documentElement;
    root.dataset.adventLauncher = "";
    return () => {
      delete root.dataset.adventLauncher;
    };
  }, [visible]);

  if (!visible) {
    return null;
  }
  return (
    <>
      <CalendarLink
        onShow={show}
        aria-label={content.launcher.value}
        data-track="advent_launcher"
        // Above the bottom blur (z-35), under dialogs; out of the way of
        // overlays and print. The gift idles with its own hop.
        className="focus-visible:ring-ring fixed right-3 bottom-3 z-40 block size-24 rounded-3xl outline-none focus-visible:ring-2 in-data-overlay-open:hidden sm:right-5 sm:bottom-5 print:hidden"
      >
        <span aria-hidden="true" className="block size-full">
          <Gift3D size={96} />
        </span>
        {openedUpTo < openCount && (
          <span
            aria-hidden="true"
            className="bg-destructive ring-background absolute top-1 right-1 size-3 rounded-full ring-2"
          />
        )}
      </CalendarLink>
      {modal}
    </>
  );
};

// ── A door's page ──────────────────────────────────────────────────────────

/** A door's gift as React Bits shows it: tabs over a well, copy at the right. */
const PromptWell = ({ prompt }: { prompt: MovePrompt }) => {
  const moves = useIntlayer("moves");
  const [tab, setTab] = useState<"prompt" | "parameters">("prompt");
  const [status, flash] = useTransientStatus<"idle" | "copied" | "failed">(
    "idle"
  );
  const tabs =
    prompt.parameters.length > 0
      ? (["prompt", "parameters"] as const)
      : (["prompt"] as const);
  const text =
    tab === "prompt"
      ? prompt.prompt
      : prompt.parameters.map((parameter) => `- ${parameter}`).join("\n");
  return (
    <div className="bg-muted/70 overflow-hidden rounded-2xl shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
      <div className="flex items-center justify-between gap-3 p-1.5">
        <div
          role="tablist"
          aria-label={moves.prompt.value}
          className="flex gap-0.5"
        >
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              onClick={() => setTab(name)}
              className="text-muted-foreground hover:text-foreground aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-outline focus-visible:ring-ring h-8 rounded-[10px] px-3 font-mono text-[13px] font-medium transition-colors outline-none focus-visible:ring-2"
            >
              {name}.md
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={
            status === "copied" ? moves.copied.value : moves.copy.value
          }
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              flash("copied");
            } catch {
              flash("failed");
            }
          }}
          className="text-muted-foreground hover:bg-background hover:text-foreground focus-visible:ring-ring grid size-8 place-items-center rounded-[10px] transition-colors outline-none focus-visible:ring-2"
        >
          <CopyIcon copied={status === "copied"} />
        </button>
      </div>
      <div role="tabpanel" className="px-5 pt-2 pb-5">
        {tab === "prompt" ? (
          <p className="font-mono text-[13px] leading-relaxed whitespace-pre-wrap">
            {prompt.prompt}
          </p>
        ) : (
          <ul className="flex list-disc flex-col gap-1 pl-5 font-mono text-[13px] leading-relaxed">
            {prompt.parameters.map((parameter) => (
              <li key={parameter}>{parameter}</li>
            ))}
          </ul>
        )}
        <output className="text-destructive text-xs">
          {status === "failed" && moves.copyError}
        </output>
      </div>
    </div>
  );
};

/**
 * A door's page, laid out like React Bits' gift pages: back to the calendar
 * and Share, the day and date, the move's name and the door's note; its
 * example on a stage; then "Get it" (the prompt, free until the calendar
 * closes, then Pro) and the move's write-up.
 */
export const AdventGiftPage = ({
  gift,
  signedIn,
  prices,
}: {
  gift: Extract<AdventGift, { status: "open" }>;
  signedIn: boolean;
  prices: Promise<LocalPrices | null>;
}) => {
  const content = useIntlayer("advent");
  const moves = useIntlayer("moves");
  const gallery = useIntlayer("motion-gallery");
  const dates = useDoorDate();
  const { shared, share } = useShare();
  const { show, modal } = useAdventModal();
  const [failed, setFailed] = useState<string | null>(null);
  const { move } = gift;
  const [example] = gift.examples;
  const animate = useOpeningAnimation();
  const openedUpTo = useOpenedUpTo();
  // A door not opened here before comes wrapped: the gift unwraps on click
  // and the example springs out. Once unwrapping, it stays this gift (even
  // though the door now counts as opened), so the player isn't remounted.
  const [unwrapping, setUnwrapping] = useState(false);
  const wrapped = (animate && openedUpTo < gift.day) || unwrapping;
  // With the animation off there's nothing to unwrap: arriving opens it.
  useEffect(() => {
    if (!animate) {
      rememberOpened(gift.day);
    }
  }, [animate, gift.day]);

  const stage = example ? (
    <OverlayPlayer
      key={example.slug}
      video={example}
      onError={() => setFailed(example.slug)}
    />
  ) : (
    <MoveTitleCard move={move} />
  );

  const actionClass = cn(
    buttonVariants({ variant: "secondary" }),
    "h-9 gap-1.5 rounded-[11px] pr-3.5 pl-3 text-[13px]"
  );
  const sectionTitle = "mb-4.5 text-[22px] font-medium tracking-[-0.02em]";

  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-6xl px-4 pt-10 pb-24 sm:px-6"
    >
      <header className="mb-6 sm:mb-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <CalendarLink onShow={show} className={actionClass}>
            <ChevronLeft aria-hidden="true" className="size-4" />
            {content.calendar}
          </CalendarLink>
          <button
            type="button"
            className={actionClass}
            onClick={() => share(window.location.pathname, move.name)}
            data-track="advent_share"
            data-track-door={String(gift.day)}
          >
            <Share aria-hidden="true" className="size-4" />
            {shared ? content.linkCopied : content.share}
          </button>
        </div>
        <p className="text-muted-foreground mb-2 flex items-baseline gap-2 text-[13px] font-medium">
          <span className="text-amber-600 dark:text-amber-400">
            {content.day} {gift.day}
          </span>
          <span aria-hidden="true">·</span>
          {dates.long(gift.day)}
        </p>
        <h1 className="text-[clamp(2rem,4vw,2.75rem)] leading-[1.1] font-medium tracking-[-0.04em] text-balance">
          {move.name}
        </h1>
        <p className="text-muted-foreground mt-2.5 max-w-[64ch] text-[15px] leading-relaxed text-pretty">
          {gift.note}
        </p>
      </header>
      <div className="bg-card relative isolate h-[clamp(440px,64vh,680px)] overflow-hidden rounded-[20px] shadow-[inset_0_0_0_1px_var(--border)]">
        {wrapped ? (
          <Gift3D
            size={360}
            grow={1.6}
            label={`${content.openToday.value}: ${content.door.value} ${gift.day}`}
            onOpen={() => setUnwrapping(true)}
            onReveal={() => rememberOpened(gift.day)}
          >
            {/* Mounted as the lid pops, so the clip starts as it springs out. */}
            <div className="[container-type:size] flex size-full items-center justify-center p-5">
              {unwrapping && stage}
            </div>
          </Gift3D>
        ) : (
          <div className="[container-type:size] absolute inset-5 flex items-center justify-center">
            {stage}
          </div>
        )}
      </div>
      {example && failed === example.slug && (
        <p role="alert" className="text-destructive mt-3 text-sm">
          {gallery.videoError}
        </p>
      )}
      <section aria-labelledby="advent-get-it" className="mt-14">
        <h2 id="advent-get-it" className={sectionTitle}>
          {content.getIt}
        </h2>
        {gift.prompt.locked ? (
          <LockedPromptSection
            signedIn={signedIn}
            move={move}
            prices={prices}
          />
        ) : (
          <>
            <PromptWell prompt={gift.prompt.prompt} />
            {gift.free && (
              <p className="text-muted-foreground mt-3 text-sm text-pretty">
                {content.freeNote}{" "}
                <Link
                  to={ROUTES.PRO}
                  data-track="advent_pro"
                  data-track-door={String(gift.day)}
                  className="text-foreground font-medium underline-offset-2 hover:underline"
                >
                  {content.getPro}
                </Link>
              </p>
            )}
          </>
        )}
      </section>
      <section aria-labelledby="advent-about" className="mt-14 max-w-[68ch]">
        <h2 id="advent-about" className={sectionTitle}>
          {moves.about}
        </h2>
        <MoveBody body={move.body} />
        <Link
          to={ROUTES.MOVE}
          params={{ family: move.family, slug: move.slug }}
          className={cn(actionClass, "mt-6")}
        >
          {content.openMove}
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      </section>
      {modal}
    </main>
  );
};

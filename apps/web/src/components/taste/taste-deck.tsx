import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import type { PanInfo } from "motion/react";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Ref } from "react";
import { useIntlayer } from "react-intlayer";
import { Heart } from "reicon-react/icons/Heart";
import { Pause } from "reicon-react/icons/Pause";
import { Play } from "reicon-react/icons/Play";
import { ThumbsUp } from "reicon-react/icons/ThumbsUp";
import { Undo } from "reicon-react/icons/Undo";
import { Xmark } from "reicon-react/icons/Xmark";

import { Kbd } from "@/components/ui/kbd";
import { useHotkey } from "@/hooks/use-hotkey";
import type { TasteCard, TasteVerdict } from "@/lib/taste";
import { cn } from "@/lib/utils";
import { Button } from "@/registry/ui/button";

import { fillText } from "./taste-text";

// Past this drag distance (px) or flick speed (px/s) a release swipes.
const SWIPE_DISTANCE = 120;
const SWIPE_VELOCITY = 700;
const SPRING = { damping: 28, stiffness: 260, type: "spring" } as const;

interface CardHandle {
  fly: (verdict: TasteVerdict) => void;
}

interface DeckCardProps {
  card: TasteCard;
  /** 0 is the top card; the ones under it are scaled down and inert. */
  depth: number;
  /** A card brought back by undo slides in from where it left. */
  enterFrom?: TasteVerdict;
  playing: boolean;
  reduceMotion: boolean;
  onSwipe: (verdict: TasteVerdict) => void;
  ref?: Ref<CardHandle>;
}

const DeckCard = ({
  card,
  depth,
  enterFrom,
  playing,
  reduceMotion,
  onSwipe,
  ref,
}: DeckCardProps) => {
  const content = useIntlayer("taste");
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(
    x,
    [-400, 400],
    reduceMotion ? [0, 0] : [-12, 12]
  );
  const rejectOpacity = useTransform(x, [-SWIPE_DISTANCE, -24], [1, 0]);
  const wantOpacity = useTransform(x, [24, SWIPE_DISTANCE], [0, 1]);
  const loveOpacity = useTransform(y, [-SWIPE_DISTANCE, -24], [1, 0]);
  const video = useRef<HTMLVideoElement>(null);
  const flying = useRef(false);
  // The fly-out outlasts renders (an undo can land mid-flight): report the
  // swipe to the current handler, which ignores a card no longer on top.
  const onSwipeRef = useRef(onSwipe);
  useEffect(() => {
    onSwipeRef.current = onSwipe;
  });
  const top = depth === 0;

  // Pushed down by an undo (even mid-flight): back to the centre, swipeable
  // again once it is on top.
  useEffect(() => {
    if (!top) {
      flying.current = false;
      x.jump(0);
      y.jump(0);
    }
  }, [top, x, y]);

  const fly = async (
    verdict: TasteVerdict,
    velocity?: { x: number; y: number }
  ) => {
    if (flying.current) {
      return;
    }
    flying.current = true;
    if (!reduceMotion) {
      const off = Math.max(window.innerWidth, window.innerHeight) * 1.2;
      const target =
        verdict === "love"
          ? { x: x.get(), y: -off }
          : { x: verdict === "want" ? off : -off, y: y.get() };
      await Promise.all([
        animate(x, target.x, { ...SPRING, velocity: velocity?.x ?? 0 })
          .finished,
        animate(y, target.y, { ...SPRING, velocity: velocity?.y ?? 0 })
          .finished,
      ]);
    }
    onSwipeRef.current(verdict);
  };

  useImperativeHandle(ref, () => ({
    fly: (verdict) => {
      void fly(verdict);
    },
  }));

  // Undo: start off-screen on the side the card left from, then spring in.
  useEffect(() => {
    if (!enterFrom || reduceMotion) {
      return;
    }
    const off = Math.max(window.innerWidth, window.innerHeight);
    if (enterFrom === "love") {
      y.set(-off);
    } else {
      x.set(enterFrom === "want" ? off : -off);
    }
    animate(x, 0, SPRING);
    animate(y, 0, SPRING);
  }, [enterFrom, reduceMotion, x, y]);

  useEffect(() => {
    const element = video.current;
    if (!element) {
      return;
    }
    if (top && playing) {
      const play = async () => {
        try {
          await element.play();
        } catch {
          // Autoplay refused (low-power mode): the poster stays.
        }
      };
      void play();
    } else {
      element.pause();
    }
  }, [top, playing]);

  const handleDragEnd = (
    _event: PointerEvent | MouseEvent | TouchEvent,
    { offset, velocity }: PanInfo
  ) => {
    const upward =
      Math.abs(offset.y) > Math.abs(offset.x) &&
      (offset.y < -SWIPE_DISTANCE || velocity.y < -SWIPE_VELOCITY);
    if (upward) {
      void fly("love", velocity);
    } else if (offset.x > SWIPE_DISTANCE || velocity.x > SWIPE_VELOCITY) {
      void fly("want", velocity);
    } else if (offset.x < -SWIPE_DISTANCE || velocity.x < -SWIPE_VELOCITY) {
      void fly("reject", velocity);
    } else if (reduceMotion) {
      x.set(0);
      y.set(0);
    } else {
      animate(x, 0, SPRING);
      animate(y, 0, SPRING);
    }
  };

  const stamp =
    "pointer-events-none absolute top-5 rounded-lg border-2 px-3 py-1 text-lg font-semibold tracking-wide uppercase backdrop-blur-sm";

  return (
    <motion.div
      className="absolute inset-0"
      initial={false}
      animate={{ scale: 1 - depth * 0.05, y: depth * 18 }}
      transition={reduceMotion ? { duration: 0 } : SPRING}
      style={{ zIndex: 10 - depth }}
      aria-hidden={!top}
      inert={!top}
    >
      <motion.div
        className={cn(
          "bg-muted relative size-full touch-none overflow-hidden rounded-3xl shadow-2xl ring-1 ring-black/10 select-none dark:ring-white/10",
          top && "cursor-grab active:cursor-grabbing"
        )}
        style={{
          backgroundColor: card.colors[0] ? `#${card.colors[0]}` : undefined,
          rotate,
          x,
          y,
        }}
        drag={top}
        dragMomentum={false}
        onDragEnd={handleDragEnd}
      >
        <video
          ref={video}
          src={card.preview}
          poster={card.poster}
          className="pointer-events-none size-full object-contain"
          muted
          loop
          playsInline
          disablePictureInPicture
          preload="auto"
          width={card.width}
          height={card.height}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/70 to-transparent p-5 pt-16">
          <p className="line-clamp-2 text-base font-medium text-white sm:text-lg">
            {card.title}
          </p>
        </div>
        {top && (
          <>
            <motion.span
              className={cn(
                stamp,
                "right-5 rotate-12 border-red-400 text-red-300"
              )}
              style={{ opacity: rejectOpacity }}
            >
              {content.verdicts.reject}
            </motion.span>
            <motion.span
              className={cn(
                stamp,
                "left-5 -rotate-12 border-emerald-400 text-emerald-300"
              )}
              style={{ opacity: wantOpacity }}
            >
              {content.verdicts.want}
            </motion.span>
            <motion.span
              className={cn(
                stamp,
                "left-1/2 -translate-x-1/2 border-pink-400 text-pink-300"
              )}
              style={{ opacity: loveOpacity }}
            >
              {content.verdicts.love}
            </motion.span>
          </>
        )}
      </motion.div>
    </motion.div>
  );
};

interface TasteDeckProps {
  /** The top card first, then the ones under it. */
  stack: TasteCard[];
  current: number;
  total: number;
  /** The card undo just brought back, and the verdict it had. */
  restored?: { slug: string; verdict: TasteVerdict };
  canUndo: boolean;
  /** The swiped card's slug, so a late swipe on a replaced card is ignored. */
  onSwipe: (slug: string, verdict: TasteVerdict) => void;
  onUndo: () => void;
}

/**
 * The swipe deck: drag the top card (left, right or up), press ←, → or ↑,
 * or use the buttons; Z or the undo button brings the last card back.
 * Only the top card plays; the two under it are already loading.
 */
export const TasteDeck = ({
  stack,
  current,
  total,
  restored,
  canUndo,
  onSwipe,
  onUndo,
}: TasteDeckProps) => {
  const content = useIntlayer("taste");
  const reduceMotion = useReducedMotion() ?? false;
  // Reduced motion: previews wait for the play button.
  const [playing, setPlaying] = useState(!reduceMotion);
  const [prefersStill, setPrefersStill] = useState(reduceMotion);
  if (prefersStill !== reduceMotion) {
    setPrefersStill(reduceMotion);
    setPlaying(!reduceMotion);
  }
  const topCard = useRef<CardHandle>(null);
  const [top] = stack;

  const swipe = (verdict: TasteVerdict) => topCard.current?.fly(verdict);
  useHotkey("ArrowLeft", () => swipe("reject"), { enabled: Boolean(top) });
  useHotkey("ArrowRight", () => swipe("want"), { enabled: Boolean(top) });
  useHotkey("ArrowUp", () => swipe("love"), { enabled: Boolean(top) });
  useHotkey("z", onUndo, { enabled: canUndo });

  const verdictButtons = [
    { icon: Xmark, key: "←", shortcut: "ArrowLeft", verdict: "reject" },
    { icon: Heart, key: "↑", shortcut: "ArrowUp", verdict: "love" },
    { icon: ThumbsUp, key: "→", shortcut: "ArrowRight", verdict: "want" },
  ] as const;
  const progress = fillText(content.progress.value, {
    current: String(current),
    total: String(total),
  });

  return (
    <div className="flex w-full flex-col items-center gap-6">
      <div className="relative h-[min(58svh,34rem)] w-[min(92vw,52rem)]">
        {stack.toReversed().map((card) => {
          const depth = stack.indexOf(card);
          return (
            <DeckCard
              key={card.slug}
              ref={depth === 0 ? topCard : undefined}
              card={card}
              depth={depth}
              enterFrom={
                restored?.slug === card.slug ? restored.verdict : undefined
              }
              playing={playing}
              reduceMotion={reduceMotion}
              onSwipe={(verdict) => onSwipe(card.slug, verdict)}
            />
          );
        })}
        {top && (
          <Button
            variant="secondary"
            size="icon-lg"
            className="absolute top-4 right-4 z-20 rounded-full bg-black/50 text-white hover:bg-black/70"
            aria-label={(playing ? content.pause : content.play).value}
            aria-pressed={playing}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
        )}
      </div>

      <div className="flex w-[min(92vw,26rem)] flex-col gap-2">
        <progress
          className="bg-muted [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-foreground [&::-moz-progress-bar]:bg-foreground h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-value]:transition-[width] [&::-webkit-progress-value]:duration-300 motion-reduce:[&::-webkit-progress-value]:transition-none"
          max={total}
          value={current - 1}
          aria-label={content.progressLabel.value}
          aria-valuetext={progress}
        />
        <p
          className="text-muted-foreground text-center text-xs tabular-nums"
          aria-hidden
        >
          {progress}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="ghost"
          size="lg"
          disabled={!canUndo}
          onClick={onUndo}
          aria-keyshortcuts="Z"
        >
          <Undo aria-hidden />
          {content.undo}
          <Kbd>Z</Kbd>
        </Button>
        {verdictButtons.map(({ icon: Icon, key, shortcut, verdict }) => (
          <Button
            key={verdict}
            variant={verdict === "love" ? "default" : "outline"}
            size="xl"
            disabled={!top}
            onClick={() => swipe(verdict)}
            aria-keyshortcuts={shortcut}
          >
            <Icon aria-hidden />
            {content.verdicts[verdict]}
            <Kbd>{key}</Kbd>
          </Button>
        ))}
      </div>
    </div>
  );
};

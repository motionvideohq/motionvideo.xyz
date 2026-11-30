import type { VariantProps } from "class-variance-authority";
import { animate } from "motion";
import { useState } from "react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { useIntlayer } from "react-intlayer";
import { Bookmark } from "reicon-react/icons/Bookmark";

import { BoardPicker } from "@/components/board-picker";
import { useSignInDialog } from "@/components/sign-in-dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { TooltipHandle } from "@/components/ui/tooltip";
import { track } from "@/lib/analytics";
import { useSession } from "@/lib/auth-client";
import type { BoardItemKind } from "@/lib/board-items";
import { flyBookmarkToMenu } from "@/lib/bookmark-fly";
import { isSaved, toggleBookmark, useBookmarks } from "@/lib/bookmarks";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/registry/ui/button";

type ButtonVariants = VariantProps<typeof buttonVariants>;

/**
 * Saving squashes and stretches the icon as it fills, like a ribbon tugged
 * down (anchored at its bottom edge). Skipped under reduced motion.
 */
const popIcon = (icon: SVGSVGElement | null) => {
  if (!icon || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  icon.style.transformOrigin = "50% 100%";
  try {
    animate(
      icon,
      {
        scaleY: [1, 1.3, 0.9, 1.05, 1],
        scaleX: [1, 0.9, 1.1, 0.95, 1],
      },
      { duration: 0.6, ease: "easeOut" }
    );
  } catch {
    // WAAPI unavailable: the bookmark still toggled.
  }
};

/**
 * Saves an item to the signed-in user's default "Saved" board
 * (optimistically) and opens the board picker, where it can be filed on
 * other boards or taken off. Once saved anywhere, a click just opens the
 * picker. Signed out, it opens the sign-in dialog instead.
 */
export const BookmarkButton = ({
  kind,
  id,
  variant = "outline",
  size = "icon",
  className,
  style,
  tooltip,
  inDialog = false,
}: {
  kind: BoardItemKind;
  /** Catalog id within `kind`: video slug, directory entry id, move slug… */
  id: string;
  variant?: ButtonVariants["variant"];
  size?: ButtonVariants["size"];
  className?: string;
  style?: CSSProperties;
  /** A tooltip shared with neighbouring buttons; else it gets its own. */
  tooltip?: TooltipHandle<ReactNode>;
  /**
   * Inside a full-screen dialog (the video detail view): no tooltip, and
   * saving doesn't fly to the account menu, which the dialog covers.
   */
  inDialog?: boolean;
}) => {
  const content = useIntlayer("bookmark-button");
  const session = useSession();
  const signInDialog = useSignInDialog();
  const bookmarks = useBookmarks();
  const [open, setOpen] = useState(false);
  const signedIn = Boolean(session.data);
  const saved = signedIn && isSaved(bookmarks, kind, id);
  const label = saved ? content.edit.value : content.add.value;

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    // Cards wrap their actions in links and hover triggers.
    event.preventDefault();
    event.stopPropagation();
    if (session.isPending) {
      return;
    }
    if (!signedIn) {
      signInDialog.open(content.signInReason.value);
      return;
    }
    // The picker opens either way; only a first save flies somewhere.
    if (!saved) {
      if (!inDialog) {
        flyBookmarkToMenu(event.currentTarget);
      }
      popIcon(event.currentTarget.querySelector("svg"));
      track("bookmark_toggle", { kind, id, saved: true });
      void toggleBookmark(kind, id);
    }
  };

  const icon = (
    <Bookmark aria-hidden="true" weight={saved ? "Filled" : "Outline"} />
  );
  const buttonClass = cn(buttonVariants({ variant, size }), className);

  let trigger: ReactNode;
  if (inDialog) {
    // Signed in, the button is also the picker's trigger.
    trigger = signedIn ? (
      <PopoverTrigger
        aria-label={label}
        onClick={onClick}
        className={buttonClass}
        style={style}
      >
        {icon}
      </PopoverTrigger>
    ) : (
      <button
        type="button"
        aria-label={label}
        aria-pressed={false}
        onClick={onClick}
        className={buttonClass}
        style={style}
      >
        {icon}
      </button>
    );
  } else {
    trigger = (
      <TooltipTrigger
        delay={200}
        handle={tooltip}
        // Its label changes on click (Copied, Saved…): stay open, unless the
        // picker opens over it.
        closeOnClick={signedIn}
        payload={label}
        render={
          signedIn ? (
            <PopoverTrigger aria-label={label} />
          ) : (
            <button type="button" aria-label={label} aria-pressed={false} />
          )
        }
        onClick={onClick}
        className={buttonClass}
        style={style}
      >
        {icon}
      </TooltipTrigger>
    );
  }
  const withTooltip =
    inDialog || tooltip ? (
      trigger
    ) : (
      <Tooltip>
        {trigger}
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  if (!signedIn) {
    return withTooltip;
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {withTooltip}
      <PopoverContent align="end">
        <BoardPicker kind={kind} id={id} />
      </PopoverContent>
    </Popover>
  );
};

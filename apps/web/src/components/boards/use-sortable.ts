import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, PointerEvent } from "react";

const moved = (keys: readonly string[], key: string, to: number) => {
  const next = keys.filter((other) => other !== key);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, key);
  return next;
};

/** Where a reorder key sends the cell at `index`; `null` for other keys. */
const keyTarget = (key: string, index: number, last: number) => {
  switch (key) {
    case "ArrowLeft":
    case "ArrowUp": {
      return index - 1;
    }
    case "ArrowRight":
    case "ArrowDown": {
      return index + 1;
    }
    case "Home": {
      return 0;
    }
    case "End": {
      return last;
    }
    default: {
      return null;
    }
  }
};

/** Spread on a cell's drag handle (a button). */
export interface SortableHandleProps {
  "data-sortable-handle": string;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Drag-and-keyboard reordering for a grid of equally sized cells. Each cell
 * carries `data-sortable-key`; its handle spreads `handleProps(key)`.
 * Pointer: drag the handle over another cell to take its place; Escape
 * cancels. Keyboard: arrows move one step, Home and End to the ends.
 * `onChange` gets every intermediate order, `onCommit` the final one (once
 * per drop or key press) and `onAnnounce` the new 1-based position.
 */
export const useSortable = ({
  keys,
  onChange,
  onCommit,
  onAnnounce,
}: {
  keys: readonly string[];
  onChange: (keys: string[]) => void;
  onCommit: (keys: string[]) => void;
  onAnnounce: (position: number, total: number) => void;
}) => {
  const [dragging, setDragging] = useState<string | null>(null);
  // The order when the drag began, restored if it is cancelled.
  const start = useRef<readonly string[]>([]);
  // Moving a focused node in the DOM can drop its focus; restore it.
  const refocus = useRef<string | null>(null);

  useLayoutEffect(() => {
    const key = refocus.current;
    if (!key) {
      return;
    }
    refocus.current = null;
    const handle = document.querySelector<HTMLElement>(
      `[data-sortable-handle="${CSS.escape(key)}"]`
    );
    if (handle && document.activeElement !== handle) {
      handle.focus();
    }
  });

  const finish = (key: string, commit: boolean) => {
    setDragging(null);
    if (!commit) {
      onChange([...start.current]);
      return;
    }
    if (keys.join("\n") !== start.current.join("\n")) {
      onCommit([...keys]);
      onAnnounce(keys.indexOf(key) + 1, keys.length);
    }
  };

  // A pointer drag doesn't focus the handle, so Escape is heard on window.
  const onEscape = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (dragging && event.key === "Escape") {
      event.preventDefault();
      finish(dragging, false);
    }
  });
  useEffect(() => {
    if (!dragging) {
      return;
    }
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [dragging]);

  const handleProps = (key: string): SortableHandleProps => ({
    "data-sortable-handle": key,
    onPointerDown: (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = keys;
      setDragging(key);
    },
    onPointerMove: (event) => {
      if (dragging !== key) {
        return;
      }
      const over = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-sortable-key]")?.dataset.sortableKey;
      if (over && over !== key) {
        onChange(moved(keys, key, keys.indexOf(over)));
      }
    },
    onPointerUp: () => {
      if (dragging === key) {
        finish(key, true);
      }
    },
    onPointerCancel: () => {
      if (dragging === key) {
        finish(key, false);
      }
    },
    onKeyDown: (event) => {
      // Mid-drag, the window listener above handles Escape.
      if (dragging) {
        return;
      }
      const index = keys.indexOf(key);
      const to = keyTarget(event.key, index, keys.length - 1);
      if (to === null) {
        return;
      }
      event.preventDefault();
      if (to < 0 || to >= keys.length || to === index) {
        return;
      }
      const next = moved(keys, key, to);
      refocus.current = key;
      onChange(next);
      onCommit(next);
      onAnnounce(to + 1, next.length);
    },
  });

  return { dragging, handleProps };
};

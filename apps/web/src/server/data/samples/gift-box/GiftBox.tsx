// Stand-in for React Bits' Gift Box where the private repo can't be pulled
// (GitHub Actions; see scripts/pull-pro-content.mjs): the same props, no
// three.js. A plain button opens it, so pages built on it still work.
import { forwardRef, useState } from "react";
import type { ReactNode } from "react";

export interface GiftBoxHandle {
  open: () => void;
  reset: () => void;
}

export interface GiftBoxProps {
  children?: ReactNode;
  theme?: "dark" | "light";
  size?: number;
  grow?: number;
  boxColor?: string;
  ribbonColor?: string;
  openOnClick?: boolean;
  label?: string;
  onOpen?: () => void;
  onReveal?: () => void;
  className?: string;
}

const GiftBox = forwardRef<GiftBoxHandle, GiftBoxProps>(
  (
    {
      children,
      openOnClick = true,
      label = "Open the gift",
      onOpen,
      onReveal,
      className = "",
    },
    _ref
  ) => {
    const [open, setOpen] = useState(false);
    return (
      <div
        className={`relative grid h-full w-full place-items-center ${className}`.trim()}
      >
        {open && children}
        {!open && openOnClick && (
          <button
            type="button"
            onClick={() => {
              onOpen?.();
              setOpen(true);
              onReveal?.();
            }}
          >
            {label}
          </button>
        )}
      </div>
    );
  }
);

GiftBox.displayName = "GiftBox";

export default GiftBox;

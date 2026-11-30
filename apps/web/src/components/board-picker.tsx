import { useState } from "react";
import type { FormEvent } from "react";
import { useIntlayer } from "react-intlayer";
import { Check } from "reicon-react/icons/Check";
import { Plus } from "reicon-react/icons/Plus";

import { LocalizedLink as Link } from "@/components/localized-link";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/constants/routes";
import { BOARD_NAME_MAX, DEFAULT_BOARD_NAME } from "@/lib/board-items";
import type { BoardItemKind, BoardOption } from "@/lib/board-items";
import {
  createBoardWithItem,
  isOnBoard,
  toggleBookmark,
  useBookmarks,
} from "@/lib/bookmarks";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/registry/ui/button";

/**
 * A board's display name: the default board's stored "Saved" reads in the
 * visitor's language until its owner renames it.
 */
export const boardName = (
  board: Pick<BoardOption, "name" | "isDefault">,
  savedLabel: string
) =>
  board.isDefault && board.name === DEFAULT_BOARD_NAME
    ? savedLabel
    : board.name;

/**
 * The bookmark button's popover: every board with a check for the ones
 * holding this item, and a field to file it on a new board.
 */
export const BoardPicker = ({
  kind,
  id,
}: {
  kind: BoardItemKind;
  id: string;
}) => {
  const content = useIntlayer("bookmark-button");
  const state = useBookmarks();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || pending) {
      return;
    }
    setPending(true);
    setFailed(false);
    try {
      await createBoardWithItem(trimmed, kind, id);
      setName("");
    } catch {
      setFailed(true);
    }
    setPending(false);
  };

  return (
    // The popup is portalled, but React clicks still bubble to the card (a
    // link with its own handlers) the button sits in. Keys pass through, so
    // Escape still closes the popover.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only stops propagation
    <div
      className="flex w-64 flex-col gap-1 p-1.5"
      onClick={(event) => event.stopPropagation()}
    >
      <p className="text-muted-foreground px-2 pt-1 pb-0.5 text-xs font-medium">
        {content.pickerTitle}
      </p>
      {state.loaded ? (
        <ul className="flex max-h-60 flex-col overflow-y-auto">
          {state.boards.map((board) => {
            const on = isOnBoard(state, kind, id, board.id);
            return (
              <li key={board.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    void toggleBookmark(kind, id, board.id);
                  }}
                  className="hover:bg-muted focus-visible:bg-muted flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-[5px] border",
                      on
                        ? "bg-primary border-primary text-primary-foreground"
                        : "border-input"
                    )}
                  >
                    {on && <Check className="size-3" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {boardName(board, content.savedBoard.value)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <output className="text-muted-foreground block px-2 py-1.5 text-sm">
          {content.loading}
        </output>
      )}
      <form
        onSubmit={onCreate}
        className="border-border mt-1 flex items-center gap-1.5 border-t px-0.5 pt-2"
      >
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={BOARD_NAME_MAX}
          placeholder={content.newBoard.value}
          aria-label={content.boardName.value}
          aria-invalid={failed || undefined}
          className="h-8"
        />
        <button
          type="submit"
          aria-label={content.create.value}
          disabled={pending || !name.trim()}
          className={buttonVariants({ variant: "secondary", size: "icon" })}
        >
          <Plus aria-hidden="true" />
        </button>
      </form>
      {failed && (
        <p role="alert" className="text-destructive px-2 text-xs">
          {content.createFailed}
        </p>
      )}
      <Link
        to={ROUTES.BOARDS}
        className="text-muted-foreground hover:text-foreground px-2 pt-1 pb-0.5 text-xs underline-offset-4 hover:underline"
      >
        {content.allBoards}
      </Link>
    </div>
  );
};

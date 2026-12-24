import { createFileRoute, useRouter } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { ArrowLeft } from "reicon-react/icons/ArrowLeft";
import { MoreH } from "reicon-react/icons/MoreH";
import { Reorder } from "reicon-react/icons/Reorder";
import { Share } from "reicon-react/icons/Share";

import { boardName } from "@/components/board-picker";
import { BoardFormDialog } from "@/components/boards/board-form-dialog";
import type { BoardFields } from "@/components/boards/board-form-dialog";
import { useSortable } from "@/components/boards/use-sortable";
import type { SortableHandleProps } from "@/components/boards/use-sortable";
import { LocalizedLink as Link } from "@/components/localized-link";
import { PageMain } from "@/components/page";
import { SectionIcon } from "@/components/section-icon";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_LOCALE, isLocale, localizedPath } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { useLocalizedNavigate } from "@/hooks/use-localized-navigate";
import { useTransientStatus } from "@/hooks/use-transient-status";
import { BOARD_NOTE_MAX, boardItemKey } from "@/lib/board-items";
import type { BoardDetail, BoardItemView } from "@/lib/board-items";
import { reloadBookmarks, useBookmarks } from "@/lib/bookmarks";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import {
  deleteBoard,
  getBoard,
  moveBoardItem,
  reorderBoardItems,
  setBoardItem,
  setBoardItemNote,
  setBoardShared,
  updateBoard,
} from "@/server/board-functions";

const ShareControl = ({ board }: { board: BoardDetail }) => {
  const content = useIntlayer("boards");
  const { locale } = useLocale();
  const router = useRouter();
  const id = useId();
  const [shared, setShared] = useState(board.isShared);
  const [copied, flash] = useTransientStatus<"idle" | "copied">("idle");
  // The link is built on the client so previews and dev copy their own origin.
  const link =
    typeof window === "undefined"
      ? ""
      : new URL(
          localizedPath(`${ROUTES.BOARDS}/${board.id}`, locale),
          window.location.origin
        ).toString();

  const toggle = async (next: boolean) => {
    setShared(next);
    try {
      await setBoardShared({ data: { id: board.id, shared: next } });
      await router.invalidate();
    } catch {
      setShared(!next);
    }
  };

  return (
    <Popover>
      <PopoverTrigger className={buttonVariants({ variant: "outline" })}>
        <Share aria-hidden="true" data-icon="inline-start" />
        {content.share}
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={`${id}-switch`} className="text-sm font-medium">
            {content.shareLink}
          </label>
          <Switch
            id={`${id}-switch`}
            checked={shared}
            onCheckedChange={(next) => {
              void toggle(next);
            }}
          />
        </div>
        <p className="text-muted-foreground text-sm text-pretty">
          {content.shareDescription}
        </p>
        {shared && (
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={link}
              aria-label={content.shareLink.value}
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                flash("copied");
              }}
            >
              {copied === "copied" ? content.copied : content.copyLink}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

const NoteEditor = ({
  note,
  onSave,
  onCancel,
}: {
  note: string | null;
  onSave: (note: string | null) => Promise<void>;
  onCancel: () => void;
}) => {
  const content = useIntlayer("boards");
  const [value, setValue] = useState(note ?? "");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setFailed(false);
    try {
      await onSave(value.trim() || null);
    } catch {
      setFailed(true);
      setPending(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <Textarea
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onCancel();
          }
        }}
        maxLength={BOARD_NOTE_MAX}
        placeholder={content.notePlaceholder.value}
        aria-label={content.note.value}
        autoFocus
      />
      {failed && (
        <p role="alert" className="text-destructive text-xs">
          {content.failed}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {content.cancel}
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {content.save}
        </Button>
      </div>
    </form>
  );
};

const ItemCard = ({
  item,
  boardId,
  owner,
  dragging,
  handle,
  onNote,
  onGone,
}: {
  item: BoardItemView;
  boardId: string;
  owner: boolean;
  dragging: boolean;
  handle: SortableHandleProps;
  onNote: (note: string | null) => void;
  /** The item left this board (removed or moved). */
  onGone: () => void;
}) => {
  const content = useIntlayer("boards");
  const picker = useIntlayer("bookmark-button");
  const { locale } = useLocale();
  const { boards } = useBookmarks();
  const [editing, setEditing] = useState(false);
  const href = item.external ? item.href : localizedPath(item.href, locale);
  const otherBoards = boards.filter((board) => board.id !== boardId);
  const ref = { kind: item.kind, id: item.id };

  const remove = async () => {
    await setBoardItem({ data: { ...ref, boardId, saved: false } });
    onGone();
    void reloadBookmarks();
  };
  const moveTo = async (toBoardId: string) => {
    await moveBoardItem({ data: { ...ref, fromBoardId: boardId, toBoardId } });
    onGone();
    void reloadBookmarks();
  };

  return (
    <li
      data-sortable-key={boardItemKey(item.kind, item.id)}
      className={cn("flex flex-col gap-2.5", dragging && "z-10 opacity-70")}
    >
      <a
        href={href}
        {...(item.external && { target: "_blank", rel: "noopener noreferrer" })}
        className="bg-muted focus-visible:ring-ring block aspect-video overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        aria-label={item.title}
      >
        {item.poster ? (
          <img
            src={item.poster}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover"
          />
        ) : (
          <span className="text-muted-foreground flex size-full items-center justify-center p-4 text-center text-sm font-medium">
            {item.title}
          </span>
        )}
      </a>
      <div className="flex items-start gap-1">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-sm font-medium">{item.title}</p>
          <p className="text-muted-foreground truncate text-xs">
            {content.kinds[item.kind]}
            {item.subtitle && ` · ${item.subtitle}`}
          </p>
        </div>
        {owner && (
          <>
            <button
              type="button"
              aria-label={content.reorder({ name: item.title }).value}
              aria-describedby="board-reorder-hint"
              className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg outline-none focus-visible:ring-2 active:cursor-grabbing"
              {...handle}
            >
              <Reorder aria-hidden="true" className="size-4" />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={content.itemActions({ name: item.title }).value}
                className={buttonVariants({ variant: "ghost", size: "icon" })}
              >
                <MoreH aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto">
                <DropdownMenuItem onClick={() => setEditing(true)}>
                  {item.note ? content.editNote : content.addNote}
                </DropdownMenuItem>
                {otherBoards.length > 0 && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      {content.moveTo}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {otherBoards.map((board) => (
                        <DropdownMenuItem
                          key={board.id}
                          onClick={() => {
                            void moveTo(board.id);
                          }}
                        >
                          {boardName(board, picker.savedBoard.value)}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    void remove();
                  }}
                >
                  {content.remove}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
      {editing ? (
        <NoteEditor
          note={item.note}
          onCancel={() => setEditing(false)}
          onSave={async (note) => {
            await setBoardItemNote({ data: { ...ref, boardId, note } });
            onNote(note);
            setEditing(false);
          }}
        />
      ) : (
        item.note && (
          <p className="text-muted-foreground bg-muted/50 rounded-lg px-2.5 py-2 text-sm whitespace-pre-line">
            {item.note}
          </p>
        )
      )}
    </li>
  );
};

const NotFound = () => {
  const content = useIntlayer("boards");
  return (
    <PageMain layout="app" width="narrow">
      <Empty className="bg-muted/40 rounded-2xl">
        <EmptyHeader>
          <EmptyMedia>
            <SectionIcon
              section="bookmarks"
              className="text-muted-foreground size-7"
            />
          </EmptyMedia>
          <EmptyTitle>{content.notFoundTitle}</EmptyTitle>
          <EmptyDescription>{content.notFoundDescription}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link to={ROUTES.BOARDS} className={buttonVariants()}>
            {content.makeYourOwn}
          </Link>
        </EmptyContent>
      </Empty>
    </PageMain>
  );
};

const BoardPage = ({ board }: { board: BoardDetail }) => {
  const content = useIntlayer("boards");
  const picker = useIntlayer("bookmark-button");
  const router = useRouter();
  const navigate = useLocalizedNavigate();
  const [source, setSource] = useState(board);
  const [items, setItems] = useState(board.items);
  // A fresh load (after a write or a navigation) replaces local edits.
  if (source !== board) {
    setSource(board);
    setItems(board.items);
  }
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // Reorders are written in order, so the last one wins.
  const writes = useRef<Promise<void>>(Promise.resolve());
  const name = boardName(board, picker.savedBoard.value);

  const byKey = new Map(
    items.map((item) => [boardItemKey(item.kind, item.id), item])
  );
  const sortable = useSortable({
    keys: [...byKey.keys()],
    onChange: (keys) => setItems(keys.flatMap((key) => byKey.get(key) ?? [])),
    onCommit: (keys) => {
      const previous = writes.current;
      writes.current = (async () => {
        await previous;
        try {
          await reorderBoardItems({ data: { boardId: board.id, keys } });
        } catch {
          // Show the order the server kept.
          await router.invalidate();
        }
      })();
    },
    onAnnounce: (position, total) =>
      setAnnouncement(
        content.moved({ position: String(position), total: String(total) })
          .value
      ),
  });

  const save = async (fields: BoardFields) => {
    await updateBoard({ data: { id: board.id, ...fields } });
    setEditing(false);
    void reloadBookmarks();
    await router.invalidate();
  };

  const remove = async () => {
    setDeleteFailed(false);
    try {
      await deleteBoard({ data: { id: board.id } });
    } catch {
      setDeleteFailed(true);
      return;
    }
    setDeleting(false);
    void reloadBookmarks();
    await navigate({ to: ROUTES.BOARDS });
  };

  return (
    <PageMain layout="app" width="full">
      <header className="flex flex-col gap-4">
        {board.owner && (
          <Link
            to={ROUTES.BOARDS}
            className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {content.allBoards}
          </Link>
        )}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
              {board.releaseType && (
                <Badge variant="secondary">
                  {content.releaseTypes[board.releaseType]}
                </Badge>
              )}
            </div>
            {board.description && (
              <p className="text-muted-foreground max-w-2xl text-sm text-pretty whitespace-pre-line">
                {board.description}
              </p>
            )}
            {!board.owner && (
              <p className="text-muted-foreground text-sm">
                {content.readOnly}
              </p>
            )}
          </div>
          {board.owner ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setEditing(true)}>
                {content.edit}
              </Button>
              <ShareControl board={board} />
              {!board.isDefault && (
                <Button variant="destructive" onClick={() => setDeleting(true)}>
                  {content.deleteBoard}
                </Button>
              )}
            </div>
          ) : (
            <Link to={ROUTES.BOARDS} className={buttonVariants()}>
              {content.makeYourOwn}
            </Link>
          )}
        </div>
      </header>
      <p id="board-reorder-hint" className="sr-only">
        {content.reorderHint}
      </p>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {items.length > 0 ? (
        <ul className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {items.map((item) => {
            const key = boardItemKey(item.kind, item.id);
            return (
              <ItemCard
                key={key}
                item={item}
                boardId={board.id}
                owner={board.owner}
                dragging={sortable.dragging === key}
                handle={sortable.handleProps(key)}
                onNote={(note) =>
                  setItems((current) =>
                    current.map((other) =>
                      other === item ? { ...other, note } : other
                    )
                  )
                }
                onGone={() =>
                  setItems((current) =>
                    current.filter((other) => other !== item)
                  )
                }
              />
            );
          })}
        </ul>
      ) : (
        <Empty className="bg-muted/40 rounded-2xl">
          <EmptyHeader>
            <EmptyMedia>
              <SectionIcon
                section="bookmarks"
                className="text-muted-foreground size-7"
              />
            </EmptyMedia>
            <EmptyTitle>{content.emptyTitle}</EmptyTitle>
            <EmptyDescription>{content.emptyDescription}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link to={ROUTES.GALLERY} className={buttonVariants()}>
              {content.discover}
            </Link>
          </EmptyContent>
        </Empty>
      )}
      {board.owner && (
        <>
          <BoardFormDialog
            open={editing}
            onOpenChange={setEditing}
            title={content.editBoard.value}
            submitLabel={content.save.value}
            initial={{
              name,
              releaseType: board.releaseType,
              description: board.description,
            }}
            onSubmit={save}
          />
          <Dialog open={deleting} onOpenChange={setDeleting}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{content.deleteBoard}</DialogTitle>
                <DialogDescription>
                  {content.deleteDescription}
                </DialogDescription>
              </DialogHeader>
              {deleteFailed && (
                <p role="alert" className="text-destructive text-sm">
                  {content.failed}
                </p>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleting(false)}>
                  {content.cancel}
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    void remove();
                  }}
                >
                  {content.delete}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </PageMain>
  );
};

const Board = () => {
  const { board } = Route.useLoaderData();
  return board ? <BoardPage board={board} /> : <NotFound />;
};

export const Route = createFileRoute("/{-$locale}/boards/$boardId")({
  component: Board,
  // `null` for private and missing boards, so both read as not found.
  loader: async ({ params }) => ({
    board: await getBoard({ data: { id: params.boardId } }),
  }),
  head: ({ loaderData, params }) =>
    createMetadata({
      title:
        loaderData?.board?.name ??
        getIntlayer(
          "boards",
          isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
        ).notFoundTitle,
    }),
});

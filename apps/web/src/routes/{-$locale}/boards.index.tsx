import { createFileRoute, useRouter } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useRef, useState } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { Plus } from "reicon-react/icons/Plus";
import { Reorder } from "reicon-react/icons/Reorder";

import { boardName } from "@/components/board-picker";
import { itemCountLabel } from "@/components/boards/board-copy";
import { BoardFormDialog } from "@/components/boards/board-form-dialog";
import { useSortable } from "@/components/boards/use-sortable";
import type { SortableHandleProps } from "@/components/boards/use-sortable";
import { LocalizedLink as Link } from "@/components/localized-link";
import { AccountPageHeader, PageMain } from "@/components/page";
import { SectionIcon } from "@/components/section-icon";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_LOCALE,
  isLocale,
  localeParam,
  localizedPath,
} from "@/constants/locales";
import type { LocaleHeadContext } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { useLocalizedNavigate } from "@/hooks/use-localized-navigate";
import type { BoardSummary } from "@/lib/board-items";
import { reloadBookmarks } from "@/lib/bookmarks";
import { localizedRedirect } from "@/lib/localized-redirect";
import { cn } from "@/lib/utils";
import { Button } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import {
  createBoard,
  getBoards,
  reorderBoards,
} from "@/server/board-functions";

/** Up to four posters: one fills the cover, four tile it. */
const BoardCover = ({ covers }: { covers: string[] }) => {
  if (covers.length === 0) {
    return (
      <div className="bg-muted text-muted-foreground flex size-full items-center justify-center">
        <SectionIcon section="bookmarks" className="size-7" />
      </div>
    );
  }
  const tiles = covers.length >= 4 ? covers.slice(0, 4) : covers.slice(0, 1);
  return (
    <div
      className={cn(
        "bg-muted grid size-full gap-0.5",
        tiles.length === 4 && "grid-cols-2 grid-rows-2"
      )}
    >
      {tiles.map((src) => (
        <img
          key={src}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ))}
    </div>
  );
};

const BoardCard = ({
  board,
  dragging,
  handle,
}: {
  board: BoardSummary;
  dragging: boolean;
  handle: SortableHandleProps;
}) => {
  const content = useIntlayer("boards");
  const picker = useIntlayer("bookmark-button");
  const { locale } = useLocale();
  const name = boardName(board, picker.savedBoard.value);
  return (
    <li
      data-sortable-key={board.id}
      className={cn(
        "group/board relative flex flex-col gap-2.5",
        dragging && "z-10 opacity-70"
      )}
    >
      <Link
        to={ROUTES.BOARD}
        params={{ boardId: board.id }}
        className="focus-visible:ring-ring block aspect-[4/3] overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        aria-label={name}
      >
        <BoardCover covers={board.covers} />
      </Link>
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
            <span>
              {itemCountLabel(content.items, board.itemCount, locale)}
            </span>
            {board.releaseType && (
              <Badge variant="secondary">
                {content.releaseTypes[board.releaseType]}
              </Badge>
            )}
            {board.isShared && (
              <Badge variant="outline">{content.shared}</Badge>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label={content.reorder({ name }).value}
          aria-describedby="boards-reorder-hint"
          className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg outline-none focus-visible:ring-2 active:cursor-grabbing"
          {...handle}
        >
          <Reorder aria-hidden="true" className="size-4" />
        </button>
      </div>
    </li>
  );
};

const Boards = () => {
  const content = useIntlayer("boards");
  const loaded = Route.useLoaderData();
  const router = useRouter();
  const navigate = useLocalizedNavigate();
  const [source, setSource] = useState(loaded);
  const [boards, setBoards] = useState(loaded);
  // A fresh load (after a write or a navigation) replaces local edits.
  if (source !== loaded) {
    setSource(loaded);
    setBoards(loaded);
  }
  const [creating, setCreating] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // Reorders are written in order, so the last one wins.
  const writes = useRef<Promise<void>>(Promise.resolve());

  const byId = new Map(boards.map((board) => [board.id, board]));
  const sortable = useSortable({
    keys: boards.map((board) => board.id),
    onChange: (ids) => setBoards(ids.flatMap((id) => byId.get(id) ?? [])),
    onCommit: (ids) => {
      const previous = writes.current;
      writes.current = (async () => {
        await previous;
        try {
          await reorderBoards({ data: { ids } });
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

  return (
    <PageMain layout="app" width="full">
      <AccountPageHeader
        title={content.title}
        intro={content.intro}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" data-icon="inline-start" />
            {content.newBoard}
          </Button>
        }
      />
      <p id="boards-reorder-hint" className="sr-only">
        {content.reorderHint}
      </p>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
        {boards.map((board) => (
          <BoardCard
            key={board.id}
            board={board}
            dragging={sortable.dragging === board.id}
            handle={sortable.handleProps(board.id)}
          />
        ))}
      </ul>
      <BoardFormDialog
        open={creating}
        onOpenChange={setCreating}
        title={content.newBoard.value}
        submitLabel={content.create.value}
        initial={{ name: "", releaseType: null, description: null }}
        onSubmit={async (fields) => {
          const board = await createBoard({ data: fields });
          setCreating(false);
          void reloadBookmarks();
          await navigate({ to: ROUTES.BOARD, params: { boardId: board.id } });
        }}
      />
    </PageMain>
  );
};

export const Route = createFileRoute("/{-$locale}/boards/")({
  component: Boards,
  head: ({ params }: LocaleHeadContext) =>
    createMetadata({
      title: getIntlayer(
        "boards",
        isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
      ).title,
    }),
  loader: async ({ params }) => {
    const boards = await getBoards();
    if (!boards) {
      throw localizedRedirect(ROUTES.SIGN_IN, params.locale, {
        search: {
          redirect: localizedPath(ROUTES.BOARDS, localeParam(params.locale)),
        },
      });
    }
    return boards;
  },
});

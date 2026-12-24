import {
  createFileRoute,
  notFound,
  useBlocker,
  useRouter,
} from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { Plus } from "reicon-react/icons/Plus";
import { Reorder } from "reicon-react/icons/Reorder";

import { boardName } from "@/components/board-picker";
import { useSortable } from "@/components/boards/use-sortable";
import { CopyIcon } from "@/components/copy-icon";
import { KitSelect, kitDate } from "@/components/kit/kit-select";
import { LocalizedLink as Link } from "@/components/localized-link";
import { AccountPageHeader, PageMain } from "@/components/page";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { fillText } from "@/components/taste/taste-text";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_LOCALE,
  isLocale,
  localeParam,
  localizedPath,
} from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { useTransientStatus } from "@/hooks/use-transient-status";
import { RELEASE_TYPES } from "@/lib/board-items";
import type { BoardSummary, ReleaseType } from "@/lib/board-items";
import { FONT_ROLES, PALETTE_ROLES } from "@/lib/brand-extract";
import { isSafeLogoUrl } from "@/lib/brands";
import type { BrandRecord } from "@/lib/brands";
import { localizedRedirect } from "@/lib/localized-redirect";
import {
  KIT_ASPECTS,
  KIT_NAME_MAX,
  KIT_NOTES_MAX,
  KIT_RULES_MAX,
  KIT_RULE_MAX,
  KIT_SECONDS_MAX,
  kitIdSchema,
  presetSetting,
  seedKitRules,
} from "@/lib/motion-kit";
import type {
  CompiledMotionKit,
  KitAspect,
  KitError,
  KitSnapshot,
  MotionKitRecord,
} from "@/lib/motion-kit";
import { BRIEF_NOTES_MAX, BRIEF_TITLE_MAX } from "@/lib/release-brief";
import type {
  BriefRole,
  CompiledReleaseBrief,
  ReleaseBriefRequest,
} from "@/lib/release-brief";
import { isStyleAxis, valueKey } from "@/lib/taste";
import type { TasteAxis } from "@/lib/taste";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import { getBoards } from "@/server/board-functions";
import { getBrandKit } from "@/server/brand-functions";
import {
  getKit,
  getKitVersions,
  previewKitBrief,
  previewKitDraft,
  restoreKitVersion,
  updateKit,
} from "@/server/kit-functions";
import type { KitBriefResult, KitVersionSummary } from "@/server/kit-functions";
import { listMyTasteSessions } from "@/server/taste-functions";
import type { TasteSessionOption } from "@/server/taste-functions";

const helpClass = "text-muted-foreground text-xs leading-relaxed";

/** A rules or avoid entry; `key` keeps rows stable while they move. */
interface ListItem {
  key: string;
  text: string;
}

/** One release type's row: every type has one, `enabled` or not. */
interface ReleaseRow {
  releaseType: ReleaseType;
  enabled: boolean;
  boardId: string | null;
  // Text while editing; checked on save.
  minSeconds: string;
  maxSeconds: string;
  aspects: KitAspect[];
  notes: string;
}

interface Draft {
  name: string;
  brandId: string | null;
  tasteSessionId: string | null;
  releaseTypes: ReleaseRow[];
  rules: ListItem[];
  avoid: ListItem[];
}

const listItems = (prefix: string, texts: readonly string[]): ListItem[] =>
  texts.map((text, index) => ({ key: `${prefix}${index}`, text }));

const draftFrom = (kit: MotionKitRecord): Draft => ({
  name: kit.name,
  brandId: kit.brandId,
  tasteSessionId: kit.tasteSessionId,
  releaseTypes: RELEASE_TYPES.map((type) => {
    const setting =
      kit.releaseTypes.find((entry) => entry.releaseType === type) ??
      presetSetting(type);
    return {
      releaseType: type,
      enabled: kit.releaseTypes.some((entry) => entry.releaseType === type),
      boardId: setting.boardId,
      minSeconds: String(setting.minSeconds),
      maxSeconds: String(setting.maxSeconds),
      aspects: setting.aspects,
      notes: setting.notes,
    };
  }),
  rules: listItems("r", kit.rules),
  avoid: listItems("a", kit.avoid),
});

const SECONDS = /^\d{1,3}$/u;

/** Why a row can't be saved, or null. */
const rowProblem = (row: ReleaseRow): "seconds" | "aspects" | null => {
  if (!row.enabled) {
    return null;
  }
  if (row.aspects.length === 0) {
    return "aspects";
  }
  const min = Number(row.minSeconds);
  const max = Number(row.maxSeconds);
  return SECONDS.test(row.minSeconds) &&
    SECONDS.test(row.maxSeconds) &&
    min >= 1 &&
    max <= KIT_SECONDS_MAX &&
    min <= max
    ? null
    : "seconds";
};

const listTexts = (items: readonly ListItem[]) =>
  items.map((item) => item.text.trim()).filter((text) => text !== "");

const snapshotFrom = (draft: Draft): KitSnapshot => ({
  name: draft.name.trim(),
  brandId: draft.brandId,
  tasteSessionId: draft.tasteSessionId,
  releaseTypes: draft.releaseTypes
    .filter((row) => row.enabled)
    .map((row) => ({
      releaseType: row.releaseType,
      boardId: row.boardId,
      minSeconds: Number(row.minSeconds),
      maxSeconds: Number(row.maxSeconds),
      aspects: KIT_ASPECTS.filter((aspect) => row.aspects.includes(aspect)),
      notes: row.notes.trim(),
    })),
  rules: listTexts(draft.rules),
  avoid: listTexts(draft.avoid),
});

type PageError = KitError | "generic";

/** A section of the editor: heading, one muted line, then its controls. */
const EditorSection = ({
  id,
  title,
  intro,
  actions,
  children,
}: {
  id: string;
  title: ReactNode;
  intro: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <section
    aria-labelledby={id}
    className="ring-foreground/10 flex flex-col gap-4 rounded-xl p-4 ring-1 sm:p-5"
  >
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <p className="text-muted-foreground text-sm">{intro}</p>
      </div>
      {actions}
    </div>
    {children}
  </section>
);

/** An editable, reorderable list of short texts (rules, avoid). */
const ListEditor = ({
  id,
  items,
  onChange,
  placeholder,
}: {
  id: string;
  items: ListItem[];
  onChange: (items: ListItem[]) => void;
  placeholder: string;
}) => {
  const content = useIntlayer("kit-editor-page");
  const [adding, setAdding] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const byKey = new Map(items.map((item) => [item.key, item]));
  const sortable = useSortable({
    keys: items.map((item) => item.key),
    onChange: (keys) => onChange(keys.flatMap((key) => byKey.get(key) ?? [])),
    onCommit: () => {
      // Saved with the rest of the kit.
    },
    onAnnounce: (position, total) =>
      setAnnouncement(
        content.moved({ position: String(position), total: String(total) })
          .value
      ),
  });
  const full = items.length >= KIT_RULES_MAX;
  const add = () => {
    const text = adding.trim();
    if (!text || full) {
      return;
    }
    onChange([...items, { key: crypto.randomUUID(), text }]);
    setAdding("");
  };

  return (
    <div className="flex flex-col gap-2">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {items.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {items.map((item, index) => {
            const position = String(index + 1);
            return (
              <li
                key={item.key}
                data-sortable-key={item.key}
                className={cn(
                  "bg-background flex items-center gap-2",
                  sortable.dragging === item.key && "z-10 opacity-70"
                )}
              >
                <button
                  type="button"
                  aria-label={content.reorderItem({ position }).value}
                  aria-describedby={`${id}-hint`}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg outline-none focus-visible:ring-2 active:cursor-grabbing"
                  {...sortable.handleProps(item.key)}
                >
                  <Reorder aria-hidden="true" className="size-4" />
                </button>
                <Input
                  value={item.text}
                  maxLength={KIT_RULE_MAX}
                  aria-label={content.itemLabel({ position }).value}
                  onChange={(event) =>
                    onChange(
                      items.map((other) =>
                        other.key === item.key
                          ? { ...other, text: event.target.value }
                          : other
                      )
                    )
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={content.removeItem({ position }).value}
                  onClick={() =>
                    onChange(items.filter((other) => other.key !== item.key))
                  }
                >
                  ×
                </Button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={helpClass}>{content.emptyList}</p>
      )}
      <p id={`${id}-hint`} className="sr-only">
        {content.reorderHint}
      </p>
      <div className="flex gap-2">
        <Input
          value={adding}
          maxLength={KIT_RULE_MAX}
          placeholder={placeholder}
          aria-label={placeholder}
          disabled={full}
          onChange={(event) => setAdding(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={full || adding.trim() === ""}
          onClick={add}
        >
          <Plus aria-hidden="true" data-icon="inline-start" />
          {content.addItem}
        </Button>
      </div>
    </div>
  );
};

const CopyMarkdownButton = ({ markdown }: { markdown: string }) => {
  const content = useIntlayer("kit-editor-page");
  const [status, flash] = useTransientStatus<"idle" | "copied">("idle");
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(markdown);
          flash("copied");
        } catch {
          // Clipboard failures are rare (permissions); the text stays selectable.
        }
      }}
    >
      <CopyIcon copied={status === "copied"} />
      {status === "copied" ? content.copied : content.copy}
    </Button>
  );
};

const BrandSection = ({
  id,
  brands,
  brandId,
  onChange,
}: {
  id: string;
  brands: BrandRecord[];
  brandId: string | null;
  onChange: (brandId: string | null) => void;
}) => {
  const content = useIntlayer("kit-editor-page");
  const common = useIntlayer("kit-index-page");
  const brand = brands.find((entry) => entry.id === brandId);
  return (
    <EditorSection
      id={id}
      title={content.brandTitle}
      intro={content.brandIntro}
      actions={
        <Link
          to={ROUTES.KIT_BRAND}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {content.manageBrands}
        </Link>
      }
    >
      {brands.length > 0 ? (
        <KitSelect
          id={`${id}-select`}
          value={brandId}
          onChange={onChange}
          noneLabel={common.noBrand}
          options={brands.map((entry) => ({
            value: entry.id,
            label: `${entry.name} · ${entry.domain}`,
          }))}
        />
      ) : (
        <p className={helpClass}>{content.brandEmpty}</p>
      )}
      {brand && (
        <div className="flex flex-wrap items-center gap-3">
          {brand.logoUrl && isSafeLogoUrl(brand.logoUrl) && (
            <img
              src={brand.logoUrl}
              alt=""
              className="bg-muted size-10 rounded-lg object-contain p-1"
            />
          )}
          <ul className="flex gap-1" aria-hidden>
            {PALETTE_ROLES.map((role) => (
              <li
                key={role}
                className="ring-foreground/10 size-6 rounded-full ring-1"
                style={{ backgroundColor: brand.palette[role] }}
              />
            ))}
          </ul>
          <p className={helpClass}>
            {FONT_ROLES.map((role) => brand.fonts[role])
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      )}
    </EditorSection>
  );
};

const TasteSection = ({
  id,
  sessions,
  sessionId,
  onChange,
}: {
  id: string;
  sessions: TasteSessionOption[];
  sessionId: string | null;
  onChange: (sessionId: string | null) => void;
}) => {
  const content = useIntlayer("kit-editor-page");
  const common = useIntlayer("kit-index-page");
  const tasteText = useIntlayer("taste");
  const { locale } = useLocale();
  const session = sessions.find((entry) => entry.id === sessionId);
  const leaning = session?.profile.axes.filter((axis) => axis.lean !== null);
  const stanceText = (
    stance: "prefers" | "avoids",
    axis: TasteAxis,
    value: string
  ) =>
    fillText(tasteText.stances[stance].value, {
      value: tasteText.values[valueKey(axis, value)].value,
    });
  return (
    <EditorSection
      id={id}
      title={content.tasteTitle}
      intro={content.tasteIntro}
      actions={
        <Link
          to={ROUTES.TASTE}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {content.swipeAgain}
        </Link>
      }
    >
      {sessions.length > 0 ? (
        <KitSelect
          id={`${id}-select`}
          value={sessionId}
          onChange={onChange}
          noneLabel={common.noTaste}
          options={sessions.map((entry) => ({
            value: entry.id,
            label: common.session({
              date: kitDate(entry.updatedAt, locale),
              count: String(entry.swipes),
            }).value,
          }))}
        />
      ) : (
        <p className={helpClass}>{content.tasteEmpty}</p>
      )}
      {session && (
        <div className="flex flex-col gap-3">
          {session.profile.rules.length > 0 ? (
            <ul className="flex flex-col gap-1 text-sm font-medium">
              {session.profile.rules.map((rule) => (
                <li key={rule.axis}>
                  {stanceText(rule.stance, rule.axis, rule.value)}
                </li>
              ))}
            </ul>
          ) : (
            <p className={helpClass}>{tasteText.noRules}</p>
          )}
          {leaning && leaning.length > 0 && (
            <dl className="grid gap-2 sm:grid-cols-2">
              {leaning.map((axis) => (
                <div key={axis.axis} className="flex flex-col gap-0.5">
                  <dt className={helpClass}>
                    {isStyleAxis(axis.axis)
                      ? tasteText.axes[axis.axis]
                      : tasteText.axes.content}
                  </dt>
                  <dd className="text-sm">
                    {stanceText(
                      axis.strength >= 0 ? "prefers" : "avoids",
                      axis.axis,
                      axis.lean ?? ""
                    )}{" "}
                    <span className="text-muted-foreground text-xs">
                      {fillText(tasteText.confidence.value, {
                        percent: String(Math.round(axis.confidence * 100)),
                      })}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </EditorSection>
  );
};

/** One release type: on or off, then its board, length, aspects and notes. */
const ReleaseRowEditor = ({
  id,
  row,
  boards,
  onChange,
}: {
  id: string;
  row: ReleaseRow;
  boards: BoardSummary[];
  onChange: (changes: Partial<ReleaseRow>) => void;
}) => {
  const content = useIntlayer("kit-editor-page");
  const boardText = useIntlayer("boards");
  const picker = useIntlayer("bookmark-button");
  const label = boardText.releaseTypes[row.releaseType].value;
  const problem = rowProblem(row);
  const secondsField = (field: "minSeconds" | "maxSeconds") => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-${field}`}>{content[field]}</Label>
      <Input
        id={`${id}-${field}`}
        type="number"
        inputMode="numeric"
        min={1}
        max={KIT_SECONDS_MAX}
        value={row[field]}
        aria-invalid={problem === "seconds"}
        aria-describedby={`${id}-problem`}
        onChange={(event) => onChange({ [field]: event.target.value })}
      />
    </div>
  );
  return (
    <li className="flex flex-col gap-3 py-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox
          checked={row.enabled}
          aria-label={content.enableType({ type: label }).value}
          onCheckedChange={(enabled) => onChange({ enabled })}
        />
        {label}
      </label>
      {row.enabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-board`}>{content.boardLabel}</Label>
            <KitSelect
              id={`${id}-board`}
              value={row.boardId}
              onChange={(boardId) => onChange({ boardId })}
              noneLabel={content.noBoard}
              options={boards.map((board) => ({
                value: board.id,
                label: boardName(board, picker.savedBoard.value),
              }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {secondsField("minSeconds")}
            {secondsField("maxSeconds")}
          </div>
          <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">
              {content.aspectsLabel}
            </legend>
            <div className="flex flex-wrap gap-4">
              {KIT_ASPECTS.map((aspect) => (
                <label key={aspect} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={row.aspects.includes(aspect)}
                    onCheckedChange={(checked) =>
                      onChange({
                        aspects: checked
                          ? [...row.aspects, aspect]
                          : row.aspects.filter((other) => other !== aspect),
                      })
                    }
                  />
                  {aspect}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor={`${id}-notes`}>{content.notesLabel}</Label>
            <Textarea
              id={`${id}-notes`}
              value={row.notes}
              maxLength={KIT_NOTES_MAX}
              placeholder={content.notesPlaceholder.value}
              onChange={(event) => onChange({ notes: event.target.value })}
            />
          </div>
          <p
            id={`${id}-problem`}
            role={problem ? "alert" : undefined}
            className="text-destructive text-sm empty:hidden sm:col-span-2"
          >
            {problem === "seconds" && content.secondsError}
            {problem === "aspects" && content.aspectsError}
          </p>
        </div>
      )}
    </li>
  );
};

const VersionsSection = ({
  id,
  versions,
  current,
  dirty,
  pending,
  onRestore,
}: {
  id: string;
  versions: KitVersionSummary[];
  current: number;
  dirty: boolean;
  pending: boolean;
  onRestore: (version: number) => void;
}) => {
  const content = useIntlayer("kit-editor-page");
  const { locale } = useLocale();
  return (
    <EditorSection
      id={id}
      title={content.versionsTitle}
      intro={content.versionsIntro}
    >
      {dirty && <p className={helpClass}>{content.restoreDirty}</p>}
      <ol className="flex flex-col divide-y">
        {versions.map((entry) => (
          <li
            key={entry.version}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">
                {content.version({ version: String(entry.version) })}
                {" · "}
                {entry.name}
              </span>
              <span className={helpClass}>
                {
                  content.versionMeta({
                    date: kitDate(entry.createdAt, locale),
                    rules: String(entry.ruleCount),
                    avoid: String(entry.avoidCount),
                    types: String(entry.releaseTypeCount),
                  }).value
                }
              </span>
            </div>
            {entry.version === current ? (
              <Badge variant="secondary">{content.current}</Badge>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={dirty || pending}
                onClick={() => onRestore(entry.version)}
              >
                {content.restore}
              </Button>
            )}
          </li>
        ))}
      </ol>
    </EditorSection>
  );
};

/** Asks before leaving with unsaved changes (in-app navigation). */
const LeaveDialog = ({ dirty }: { dirty: boolean }) => {
  const content = useIntlayer("kit-editor-page");
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  return (
    <Dialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open) {
          blocker.reset?.();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{content.leaveConfirm}</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => blocker.reset?.()}>
            {content.stay}
          </Button>
          <Button variant="destructive" onClick={() => blocker.proceed?.()}>
            {content.leave}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** A required pick from a short list (release type, aspect). */
const ChoiceSelect = <T extends string>({
  id,
  value,
  options,
  onChange,
}: {
  id: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) => (
  <Select
    value={value}
    onValueChange={(next) => {
      const option = options.find((entry) => entry.value === next);
      if (option) {
        onChange(option.value);
      }
    }}
  >
    <SelectTrigger id={id} className="w-full">
      <SelectValue>
        {options.find((option) => option.value === value)?.label}
      </SelectValue>
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectGroup>
    </SelectContent>
  </Select>
);

const ROLE_TONES: Record<BriefRole, string> = {
  hook: "bg-primary",
  problem: "bg-muted-foreground/40",
  reveal: "bg-primary/80",
  feature: "bg-primary/45",
  demo: "bg-primary/30",
  proof: "bg-primary/45",
  cta: "bg-primary/80",
  outro: "bg-muted-foreground/40",
};

/** The brief's beats as one bar, each segment as long as its beat. */
const BeatTimeline = ({ brief }: { brief: CompiledReleaseBrief["brief"] }) => {
  const content = useIntlayer("kit-editor-page");
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">
        {content.briefTimeline}
      </figcaption>
      <ol className="flex h-12 w-full gap-px overflow-hidden rounded-lg">
        {brief.beats.map((beat) => {
          const label = content.briefBeat({
            role: content.briefRoles[beat.role].value,
            start: String(beat.startSeconds),
            end: String(beat.endSeconds),
          }).value;
          return (
            <li
              key={beat.index}
              title={label}
              aria-label={label}
              className={cn(
                "text-primary-foreground flex min-w-0 items-end overflow-hidden px-1.5 pb-1 text-[0.65rem] leading-tight",
                ROLE_TONES[beat.role]
              )}
              style={{
                flexGrow: beat.endSeconds - beat.startSeconds,
                flexBasis: 0,
              }}
            >
              <span className="truncate">
                {beat.itemIndex === null
                  ? content.briefRoles[beat.role]
                  : `${content.briefRoles[beat.role].value} ${beat.itemIndex + 1}`}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
        <span>0 s</span>
        <span>
          {brief.seconds} s · {brief.aspect} · {brief.fps} fps
        </span>
      </div>
    </figure>
  );
};

const SECONDS_INPUT = /^\d{1,3}(?:\.\d)?$/u;

type BriefState = KitBriefResult | "generic" | null;

/** Why the last brief didn't compile, per locale; nothing otherwise. */
const BriefFailure = ({ result }: { result: BriefState }) => {
  const content = useIntlayer("kit-editor-page");
  const common = useIntlayer("kit-index-page");
  if (result === null || (result !== "generic" && result.ok)) {
    return null;
  }
  let message: ReactNode = common.errors.generic;
  if (result !== "generic") {
    if (result.error === "not-found") {
      message = common.errors["not-found"];
    } else if (result.error === "rate-limited") {
      message = content.briefRateLimited;
    } else {
      message = content.briefErrors[result.error];
    }
  }
  return (
    <p role="alert" className="text-destructive text-sm">
      {message}
    </p>
  );
};

/**
 * "Try a brief": release notes in, the brief agents get out, compiled on
 * the server from the saved kit by the same code as the brief endpoints.
 */
const BriefSection = ({
  id,
  kit,
  dirty,
}: {
  id: string;
  kit: MotionKitRecord;
  dirty: boolean;
}) => {
  const content = useIntlayer("kit-editor-page");
  const boardText = useIntlayer("boards");
  const types = kit.releaseTypes;
  const [releaseType, setReleaseType] = useState(types[0]?.releaseType);
  const setting =
    types.find((entry) => entry.releaseType === releaseType) ?? types[0];
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [seconds, setSeconds] = useState("");
  const [aspect, setAspect] = useState<KitAspect | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<BriefState>(null);
  if (!setting) {
    return (
      <EditorSection
        id={id}
        title={content.briefTitle}
        intro={content.briefIntro}
      >
        <p className={helpClass}>{content.briefNoTypes}</p>
      </EditorSection>
    );
  }
  const chosenAspect =
    aspect && setting.aspects.includes(aspect) ? aspect : setting.aspects[0];
  const middle = (setting.minSeconds + setting.maxSeconds) / 2;
  const secondsValue = Number(seconds);
  const secondsValid =
    seconds === "" ||
    (SECONDS_INPUT.test(seconds) &&
      secondsValue >= setting.minSeconds &&
      secondsValue <= setting.maxSeconds);
  const compiled = result !== null && result !== "generic" && result.ok;
  const compile = async () => {
    const request: ReleaseBriefRequest = {
      releaseType: setting.releaseType,
      aspect: chosenAspect,
      title: title.trim() || undefined,
      notes: notes.trim() ? notes : undefined,
      targetSeconds: seconds === "" ? undefined : secondsValue,
    };
    setPending(true);
    try {
      setResult(await previewKitBrief({ data: { id: kit.id, request } }));
    } catch {
      setResult("generic");
    }
    setPending(false);
  };

  return (
    <EditorSection
      id={id}
      title={content.briefTitle}
      intro={content.briefIntro}
      actions={
        compiled ? (
          <CopyMarkdownButton markdown={result.value.markdown} />
        ) : undefined
      }
    >
      {dirty && <p className={helpClass}>{content.briefStale}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-type`}>{content.briefType}</Label>
          <ChoiceSelect
            id={`${id}-type`}
            value={setting.releaseType}
            onChange={(next) => {
              setReleaseType(next);
              setSeconds("");
              setAspect(null);
            }}
            options={types.map((entry) => ({
              value: entry.releaseType,
              label: boardText.releaseTypes[entry.releaseType],
            }))}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-seconds`}>{content.briefSeconds}</Label>
          <Input
            id={`${id}-seconds`}
            type="number"
            inputMode="decimal"
            step={0.1}
            min={setting.minSeconds}
            max={setting.maxSeconds}
            value={seconds}
            placeholder={String(middle)}
            aria-invalid={!secondsValid}
            aria-describedby={`${id}-seconds-hint`}
            onChange={(event) => setSeconds(event.target.value)}
          />
          <p id={`${id}-seconds-hint`} className={helpClass}>
            {
              content.briefSecondsHint({
                min: String(setting.minSeconds),
                max: String(setting.maxSeconds),
                middle: String(middle),
              }).value
            }
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-aspect`}>{content.briefAspect}</Label>
          <ChoiceSelect
            id={`${id}-aspect`}
            value={chosenAspect}
            onChange={setAspect}
            options={setting.aspects.map((entry) => ({
              value: entry,
              label: entry,
            }))}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-3">
          <Label htmlFor={`${id}-title`}>{content.briefTitleLabel}</Label>
          <Input
            id={`${id}-title`}
            value={title}
            maxLength={BRIEF_TITLE_MAX}
            placeholder="v2.3"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-3">
          <Label htmlFor={`${id}-notes`}>{content.briefNotes}</Label>
          <Textarea
            id={`${id}-notes`}
            value={notes}
            maxLength={BRIEF_NOTES_MAX}
            rows={6}
            placeholder={content.briefNotesPlaceholder.value}
            aria-describedby={`${id}-notes-hint`}
            onChange={(event) => setNotes(event.target.value)}
          />
          <p id={`${id}-notes-hint`} className={helpClass}>
            {content.briefNotesHint}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={pending || !secondsValid}
          onClick={() => {
            void compile();
          }}
        >
          {pending ? content.briefCompiling : content.briefCompile}
        </Button>
        <BriefFailure result={result} />
      </div>
      {compiled && (
        <>
          <BeatTimeline brief={result.value.brief} />
          <pre className="bg-muted max-h-[32rem] overflow-auto rounded-lg p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {result.value.markdown}
          </pre>
        </>
      )}
    </EditorSection>
  );
};

const PREVIEW_DELAY_MS = 400;

/** The last draft preview the server answered, keyed by what was asked. */
interface DraftPreview {
  key: string;
  compiled: CompiledMotionKit | null;
  failed: boolean;
}

/**
 * The agent preview: the draft compiled on the server by the code behind
 * the MCP's get-motion-kit, a moment after each edit, for no release type
 * or one (the MCP's `selected`). The saved kit needs no round trip.
 */
const PreviewSection = ({
  id,
  kit,
  saved,
  snapshot,
  enabled,
  dirty,
  valid,
}: {
  id: string;
  kit: MotionKitRecord;
  /** The saved kit compiled without a release type. */
  saved: CompiledMotionKit;
  snapshot: KitSnapshot;
  /** The draft's enabled release types. */
  enabled: readonly ReleaseType[];
  dirty: boolean;
  valid: boolean;
}) => {
  const content = useIntlayer("kit-editor-page");
  const boardText = useIntlayer("boards");
  const [releaseType, setReleaseType] = useState<ReleaseType | null>(null);
  const [preview, setPreview] = useState<DraftPreview>({
    key: "",
    compiled: null,
    failed: false,
  });
  const onSaved = !dirty && releaseType === null;
  const key = JSON.stringify({ id: kit.id, snapshot, releaseType });

  useEffect(() => {
    if (onSaved || !valid) {
      return;
    }
    let live = true;
    const refresh = async () => {
      // SAFETY: `key` is this effect's request, serialized above.
      const request = JSON.parse(key) as {
        id: string;
        snapshot: KitSnapshot;
        releaseType: ReleaseType | null;
      };
      let compiled: CompiledMotionKit | null = null;
      try {
        compiled = await previewKitDraft({
          data: {
            ...request.snapshot,
            id: request.id,
            releaseType: request.releaseType,
          },
        });
      } catch {
        // Shown as `failed`; the last preview stays.
      }
      if (live) {
        setPreview((last) => ({
          key,
          compiled: compiled ?? last.compiled,
          failed: compiled === null,
        }));
      }
    };
    const timer = setTimeout(() => {
      void refresh();
    }, PREVIEW_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, onSaved, valid]);

  const current = preview.key === key;
  const shown = onSaved ? saved : (preview.compiled ?? saved);
  const updating = !onSaved && valid && !current;
  let status: ReactNode = null;
  if (!onSaved && !valid) {
    status = content.previewInvalid;
  } else if (updating) {
    status = content.previewUpdating;
  } else if (!onSaved && preview.failed) {
    status = content.previewFailed;
  }

  return (
    <EditorSection
      id={id}
      title={content.previewTitle}
      intro={content.previewIntro}
      actions={<CopyMarkdownButton markdown={shown.markdown} />}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-56 flex-col gap-1.5">
          <Label htmlFor={`${id}-type`}>{content.previewType}</Label>
          <ChoiceSelect
            id={`${id}-type`}
            value={releaseType ?? "any"}
            onChange={(next) => setReleaseType(next === "any" ? null : next)}
            options={[
              { value: "any" as const, label: content.previewAllTypes },
              ...RELEASE_TYPES.map((type) => ({
                value: type,
                label: enabled.includes(type) ? (
                  boardText.releaseTypes[type]
                ) : (
                  <>
                    {boardText.releaseTypes[type]}
                    <span className="text-muted-foreground">
                      {" · "}
                      {content.previewOff}
                    </span>
                  </>
                ),
              })),
            ]}
          />
        </div>
        <output aria-live="polite" className={cn(helpClass, "pb-2")}>
          {status}
        </output>
      </div>
      {dirty && (
        <p className={helpClass}>
          {content.previewDirty({ version: String(kit.version) }).value}
        </p>
      )}
      <pre
        aria-busy={updating}
        className="bg-muted max-h-[32rem] overflow-auto rounded-lg p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap"
      >
        {shown.markdown}
      </pre>
      {releaseType !== null && (
        <details className="text-xs">
          <summary className="text-muted-foreground cursor-pointer">
            {content.previewSelected}
          </summary>
          <pre className="bg-muted mt-2 max-h-80 overflow-auto rounded-lg p-4 font-mono leading-relaxed">
            {JSON.stringify(shown.kit.selected, null, 2)}
          </pre>
        </details>
      )}
    </EditorSection>
  );
};

const listFrom = (texts: readonly string[]): ListItem[] =>
  texts.map((text) => ({ key: crypto.randomUUID(), text }));

const KitEditorPage = () => {
  const content = useIntlayer("kit-editor-page");
  const common = useIntlayer("kit-index-page");
  const { view, brands, sessions, boards, versions } = Route.useLoaderData();
  const { kit, compiled } = view;
  const router = useRouter();
  const id = useId();
  const [source, setSource] = useState(kit);
  const [draft, setDraft] = useState(() => draftFrom(kit));
  // A fresh load (after a save, a restore or a navigation) replaces edits.
  if (source !== kit) {
    setSource(kit);
    setDraft(draftFrom(kit));
  }
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<PageError | null>(null);
  const [notice, setNotice] = useState("");

  const snapshot = snapshotFrom(draft);
  const dirty =
    JSON.stringify(snapshot) !== JSON.stringify(snapshotFrom(draftFrom(kit)));
  const valid =
    snapshot.name !== "" &&
    draft.releaseTypes.every((row) => rowProblem(row) === null);
  const session = sessions.find((entry) => entry.id === draft.tasteSessionId);

  const update = (changes: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  /** Runs a write that returns the saved kit, then reloads the page data. */
  const write = async (
    call: () => Promise<
      { ok: true; value: MotionKitRecord } | { ok: false; error: KitError }
    >,
    message: (saved: MotionKitRecord) => string
  ) => {
    setPending(true);
    setError(null);
    setNotice("");
    let failure: PageError | null = null;
    try {
      const result = await call();
      if (result.ok) {
        setNotice(message(result.value));
        await router.invalidate();
      } else {
        failure = result.error;
      }
    } catch {
      failure = "generic";
    }
    setError(failure);
    setPending(false);
  };

  return (
    <>
      <SiteHeader />
      <PageMain layout="app" width="narrow">
        <Link
          to={ROUTES.KIT}
          className={cn(
            buttonVariants({ variant: "link" }),
            "h-auto self-start p-0 text-sm"
          )}
        >
          ← {content.back}
        </Link>
        <AccountPageHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              {kit.name}
              {kit.isDefault && <Badge>{common.defaultBadge}</Badge>}
            </span>
          }
          intro={content.version({ version: String(kit.version) })}
        />

        <div className="bg-background/95 sticky top-0 z-20 flex flex-wrap items-center gap-2 py-2 backdrop-blur">
          <Button
            disabled={!dirty || !valid || pending}
            onClick={() => {
              void write(
                () =>
                  updateKit({
                    data: { ...snapshot, id: kit.id, version: kit.version },
                  }),
                (saved) =>
                  content.saved({ version: String(saved.version) }).value
              );
            }}
          >
            {pending ? content.saving : content.save}
          </Button>
          <Button
            variant="ghost"
            disabled={!dirty || pending}
            onClick={() => setDraft(draftFrom(kit))}
          >
            {content.discard}
          </Button>
          {dirty && <span className={helpClass}>{content.unsaved}</span>}
          <output aria-live="polite" className="text-sm">
            {notice}
          </output>
          {error && (
            <p role="alert" className="text-destructive w-full text-sm">
              {common.errors[error]}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{content.nameLabel}</Label>
          <Input
            id={`${id}-name`}
            value={draft.name}
            maxLength={KIT_NAME_MAX}
            aria-invalid={draft.name.trim() === ""}
            onChange={(event) => update({ name: event.target.value })}
          />
        </div>

        <BrandSection
          id={`${id}-brand`}
          brands={brands}
          brandId={draft.brandId}
          onChange={(brandId) => update({ brandId })}
        />
        <TasteSection
          id={`${id}-taste`}
          sessions={sessions}
          sessionId={draft.tasteSessionId}
          onChange={(tasteSessionId) => update({ tasteSessionId })}
        />

        <EditorSection
          id={`${id}-release`}
          title={content.releaseTitle}
          intro={content.releaseIntro}
          actions={
            <Link
              to={ROUTES.BOARDS}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {content.manageBoards}
            </Link>
          }
        >
          <ul className="flex flex-col divide-y">
            {draft.releaseTypes.map((row) => (
              <ReleaseRowEditor
                key={row.releaseType}
                id={`${id}-${row.releaseType}`}
                row={row}
                boards={boards}
                onChange={(changes) =>
                  setDraft((current) => ({
                    ...current,
                    releaseTypes: current.releaseTypes.map((other) =>
                      other.releaseType === row.releaseType
                        ? { ...other, ...changes }
                        : other
                    ),
                  }))
                }
              />
            ))}
          </ul>
        </EditorSection>

        <EditorSection
          id={`${id}-rules`}
          title={content.rulesTitle}
          intro={content.rulesIntro}
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!session}
              title={content.resetHint.value}
              onClick={() => {
                const seeded = seedKitRules(session?.profile ?? null);
                update({
                  rules: listFrom(seeded.rules),
                  avoid: listFrom(seeded.avoid),
                });
              }}
            >
              {content.resetRules}
            </Button>
          }
        >
          <ListEditor
            id={`${id}-rules-list`}
            items={draft.rules}
            onChange={(rules) => update({ rules })}
            placeholder={content.rulePlaceholder.value}
          />
        </EditorSection>

        <EditorSection
          id={`${id}-avoid`}
          title={content.avoidTitle}
          intro={content.avoidIntro}
        >
          <ListEditor
            id={`${id}-avoid-list`}
            items={draft.avoid}
            onChange={(avoid) => update({ avoid })}
            placeholder={content.avoidPlaceholder.value}
          />
        </EditorSection>

        <PreviewSection
          id={`${id}-preview`}
          kit={kit}
          saved={compiled}
          snapshot={snapshot}
          enabled={draft.releaseTypes
            .filter((row) => row.enabled)
            .map((row) => row.releaseType)}
          dirty={dirty}
          valid={valid}
        />

        <BriefSection id={`${id}-brief`} kit={kit} dirty={dirty} />

        <VersionsSection
          id={`${id}-versions`}
          versions={versions}
          current={kit.version}
          dirty={dirty}
          pending={pending}
          onRestore={(version) => {
            void write(
              () =>
                restoreKitVersion({
                  data: { id: kit.id, version, current: kit.version },
                }),
              (saved) =>
                content.restored({
                  from: String(version),
                  version: String(saved.version),
                }).value
            );
          }}
        />
      </PageMain>
      <SiteFooter />
      <LeaveDialog dirty={dirty} />
    </>
  );
};

export const Route = createFileRoute("/{-$locale}/kit/$kitId")({
  component: KitEditorPage,
  staticData: { noIndex: true },
  loader: async ({ params }) => {
    if (!kitIdSchema.safeParse(params.kitId).success) {
      throw notFound();
    }
    const result = await getKit({ data: { id: params.kitId } });
    if (result.status === "signed-out") {
      throw localizedRedirect(ROUTES.SIGN_IN, params.locale, {
        search: {
          redirect: localizedPath(
            ROUTES.KIT_EDITOR.replace("$kitId", params.kitId),
            localeParam(params.locale)
          ),
        },
      });
    }
    if (result.status === "not-found") {
      throw notFound();
    }
    const [brandKit, sessions, boards, versions] = await Promise.all([
      getBrandKit(),
      listMyTasteSessions(),
      getBoards(),
      getKitVersions({ data: { id: params.kitId } }),
    ]);
    return {
      view: result.view,
      brands: brandKit?.brands ?? [],
      sessions,
      boards: boards ?? [],
      versions,
    };
  },
  head: ({ loaderData, params }) =>
    createMetadata({
      title:
        loaderData?.view.kit.name ??
        getIntlayer(
          "kit-index-page",
          isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
        ).title,
    }),
});

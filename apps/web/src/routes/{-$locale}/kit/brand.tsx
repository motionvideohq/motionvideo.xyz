import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useIntlayer, useLocale } from "react-intlayer";

import { LocalizedLink as Link } from "@/components/localized-link";
import { AccountPageHeader, PageMain } from "@/components/page";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_LOCALE,
  isLocale,
  localeParam,
  localizedPath,
} from "@/constants/locales";
import type { LocaleHeadContext } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { FONT_ROLES, PALETTE_ROLES } from "@/lib/brand-extract";
import type {
  BrandExtraction,
  BrandFonts,
  BrandPalette,
  FieldGuess,
} from "@/lib/brand-extract";
import {
  BRAND_FONT_MAX,
  BRAND_NAME_MAX,
  BRAND_PROMISE_MAX,
  BRAND_VOICE_MAX,
  isSafeLogoUrl,
} from "@/lib/brands";
import type { BrandError, BrandRecord, BrandResult } from "@/lib/brands";
import { localizedRedirect } from "@/lib/localized-redirect";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import {
  deleteBrand,
  getBrandKit,
  saveBrand,
  scanBrandDomain,
} from "@/server/brand-functions";

const routeApi = getRouteApi("/{-$locale}/kit/brand");

const helpClass = "text-muted-foreground text-xs leading-relaxed";
const HEX = /^#[\da-f]{6}$/iu;

/** The brand being edited: a fresh scan, a saved brand, or both (re-scan). */
interface Draft {
  id?: string;
  domain: string;
  name: string;
  promise: string;
  logoUrl: string | null;
  palette: BrandPalette;
  fonts: BrandFonts;
  voiceNotes: string;
  extraction: BrandExtraction | null;
}

/** A draft from a scan; re-scanning a saved brand keeps its id and voice. */
const draftFromScan = (
  extraction: BrandExtraction,
  saved: BrandRecord | undefined
): Draft => {
  const { palette, fonts } = extraction;
  return {
    id: saved?.id,
    domain: extraction.domain,
    name: extraction.name.value,
    promise: extraction.promise.value,
    logoUrl: extraction.logo.value || null,
    palette: {
      background: palette.background.value,
      foreground: palette.foreground.value,
      primary: palette.primary.value,
      accent: palette.accent.value,
      muted: palette.muted.value,
      border: palette.border.value,
    },
    fonts: {
      heading: fonts.heading.value,
      body: fonts.body.value,
      mono: fonts.mono.value,
    },
    voiceNotes: saved?.voiceNotes ?? "",
    extraction,
  };
};

const draftFromRecord = (brand: BrandRecord): Draft => ({
  id: brand.id,
  domain: brand.domain,
  name: brand.name,
  promise: brand.promise,
  logoUrl: brand.logoUrl,
  palette: brand.palette,
  fonts: brand.fonts,
  voiceNotes: brand.voiceNotes,
  extraction: brand.extraction,
});

/** A failure the page explains; "generic" when the request itself failed. */
type PageError = BrandError | "generic";

/** A server call's result, with network and server failures as "generic". */
const settle = async <T,>(
  call: Promise<BrandResult<T>>
): Promise<{ ok: true; value: T } | { ok: false; error: PageError }> => {
  try {
    return await call;
  } catch {
    return { ok: false, error: "generic" };
  }
};

/** Where a scanned value came from and how sure the scan is. */
const SourceNote = ({
  guess,
  id,
}: {
  guess: FieldGuess | undefined;
  id?: string;
}) => {
  const content = useIntlayer("brand-kit-page");
  if (!guess) {
    return null;
  }
  if (guess.confidence <= 0.1) {
    return (
      <p id={id} className={helpClass}>
        {content.notFound}
      </p>
    );
  }
  let level: "high" | "medium" | "low" = "low";
  if (guess.confidence >= 0.75) {
    level = "high";
  } else if (guess.confidence >= 0.45) {
    level = "medium";
  }
  return (
    <p id={id} className={helpClass}>
      {content.foundIn({ source: guess.source }).value} ·{" "}
      {content.confidence[level]}
    </p>
  );
};

/** One labelled field with its source note underneath. */
const Field = ({
  label,
  htmlFor,
  note,
  children,
}: {
  label: ReactNode;
  htmlFor: string;
  note?: ReactNode;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <Label htmlFor={htmlFor}>{label}</Label>
    {children}
    {note}
  </div>
);

/** A palette role: colour picker plus hex text, kept in sync. */
const ColorField = ({
  label,
  value,
  guess,
  swatchesId,
  onChange,
}: {
  label: string;
  value: string;
  guess: FieldGuess | undefined;
  swatchesId: string;
  onChange: (value: string) => void;
}) => {
  const content = useIntlayer("brand-kit-page");
  const id = useId();
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  // A new scan or picker change replaces what was typed.
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const invalid = !HEX.test(text);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-hex`}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          list={swatchesId}
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
          className="border-input focus-visible:ring-ring/50 h-9 w-12 shrink-0 cursor-pointer rounded-lg border bg-transparent p-1 outline-none focus-visible:ring-3"
        />
        <Input
          id={`${id}-hex`}
          value={text}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-label={content.hexLabel({ role: label }).value}
          aria-invalid={invalid}
          aria-describedby={`${id}-note`}
          onChange={(event) => {
            const next = event.target.value.trim();
            setText(next);
            if (HEX.test(next)) {
              onChange(next.toLowerCase());
            }
          }}
          className="font-mono"
        />
      </div>
      {invalid ? (
        <p id={`${id}-note`} role="alert" className="text-destructive text-xs">
          {content.invalidHex}
        </p>
      ) : (
        <SourceNote guess={guess} id={`${id}-note`} />
      )}
    </div>
  );
};

/** Logo candidates as radio tiles, plus "none" and a pasted link. */
const LogoPicker = ({
  draft,
  onChange,
}: {
  draft: Draft;
  onChange: (logoUrl: string | null) => void;
}) => {
  const content = useIntlayer("brand-kit-page");
  const id = useId();
  const candidates = (draft.extraction?.logos ?? []).filter((logo) =>
    isSafeLogoUrl(logo.url)
  );
  const custom =
    draft.logoUrl && !candidates.some((logo) => logo.url === draft.logoUrl)
      ? draft.logoUrl
      : "";
  const [link, setLink] = useState(custom);
  const linkInvalid = link !== "" && !isSafeLogoUrl(link);
  const tile =
    "has-[:checked]:border-primary has-[:focus-visible]:ring-ring/50 relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border p-2 has-[:checked]:ring-2 has-[:focus-visible]:ring-3";
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1.5 text-sm font-medium">{content.logo}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {candidates.map((logo, index) => (
          <label key={logo.url} className={tile}>
            <input
              type="radio"
              name={`${id}-logo`}
              className="sr-only"
              aria-label={content.logoKinds[logo.kind].value}
              checked={draft.logoUrl === logo.url}
              onChange={() => onChange(logo.url)}
            />
            <span className="bg-muted/60 flex h-16 w-full items-center justify-center rounded-lg p-2">
              <img
                src={logo.url}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain"
              />
            </span>
            <span className="text-muted-foreground text-center text-xs">
              {content.logoKinds[logo.kind]}
              <span className="sr-only">
                {` ${index + 1}/${candidates.length}`}
              </span>
            </span>
          </label>
        ))}
        <label className={tile}>
          <input
            type="radio"
            name={`${id}-logo`}
            className="sr-only"
            aria-label={content.logoNone.value}
            checked={draft.logoUrl === null}
            onChange={() => onChange(null)}
          />
          <span className="bg-muted/60 text-muted-foreground flex h-16 w-full items-center justify-center rounded-lg text-xs">
            —
          </span>
          <span className="text-muted-foreground text-xs">
            {content.logoNone}
          </span>
        </label>
      </div>
      <Field
        label={content.logoCustom}
        htmlFor={`${id}-link`}
        note={
          linkInvalid ? (
            <p role="alert" className="text-destructive text-xs">
              {content.invalidLogo}
            </p>
          ) : undefined
        }
      >
        <Input
          id={`${id}-link`}
          type="url"
          inputMode="url"
          placeholder="https://"
          value={link}
          aria-invalid={linkInvalid}
          onChange={(event) => {
            const next = event.target.value.trim();
            setLink(next);
            if (next === "") {
              onChange(candidates[0]?.url ?? null);
            } else if (isSafeLogoUrl(next)) {
              onChange(next);
            }
          }}
        />
      </Field>
    </fieldset>
  );
};

/** Every field of a draft, editable, with Save and Cancel. */
const BrandEditor = ({
  draft,
  setDraft,
  onSaved,
  onCancel,
  atLimit,
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
  onSaved: (brand: BrandRecord) => void;
  onCancel: () => void;
  atLimit: boolean;
}) => {
  const content = useIntlayer("brand-kit-page");
  const id = useId();
  const [status, setStatus] = useState<"idle" | "saving">("idle");
  const [error, setError] = useState<PageError | null>(null);
  const { extraction } = draft;
  const valid =
    draft.name.trim() !== "" &&
    PALETTE_ROLES.every((role) => HEX.test(draft.palette[role]));

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid) {
      return;
    }
    setStatus("saving");
    setError(null);
    const result = await settle(saveBrand({ data: draft }));
    setStatus("idle");
    if (result.ok) {
      onSaved(result.value);
    } else {
      setError(result.error);
    }
  };

  return (
    <Card size="lg">
      <CardHeader>
        <CardTitle>
          <h2>{content.reviewTitle}</h2>
        </CardTitle>
        <CardDescription>
          {draft.domain} · {content.reviewIntro}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={content.name}
              htmlFor={`${id}-name`}
              note={<SourceNote guess={extraction?.name} />}
            >
              <Input
                id={`${id}-name`}
                value={draft.name}
                required
                maxLength={BRAND_NAME_MAX}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </Field>
            <Field
              label={content.promise}
              htmlFor={`${id}-promise`}
              note={<SourceNote guess={extraction?.promise} />}
            >
              <Textarea
                id={`${id}-promise`}
                value={draft.promise}
                maxLength={BRAND_PROMISE_MAX}
                rows={2}
                onChange={(event) =>
                  setDraft({ ...draft, promise: event.target.value })
                }
              />
            </Field>
          </div>

          <LogoPicker
            draft={draft}
            onChange={(logoUrl) => setDraft({ ...draft, logoUrl })}
          />

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1.5 text-sm font-medium">
              {content.palette}
            </legend>
            <datalist id={`${id}-swatches`}>
              {(extraction?.swatches ?? []).map((hex) => (
                <option key={hex} value={hex}>
                  {hex}
                </option>
              ))}
            </datalist>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {PALETTE_ROLES.map((role) => (
                <ColorField
                  key={role}
                  label={content.paletteRoles[role].value}
                  value={draft.palette[role]}
                  guess={extraction?.palette[role]}
                  swatchesId={`${id}-swatches`}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      palette: { ...draft.palette, [role]: value },
                    })
                  }
                />
              ))}
            </div>
            {extraction && extraction.swatches.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className={helpClass}>{content.swatches}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {extraction.swatches.map((hex) => (
                    <li
                      key={hex}
                      title={hex}
                      className="shadow-outline size-6 rounded-md"
                      style={{ backgroundColor: hex }}
                    >
                      <span className="sr-only">{hex}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1.5 text-sm font-medium">
              {content.fonts}
            </legend>
            <datalist id={`${id}-fonts`}>
              {(extraction?.fontCandidates ?? []).map((family) => (
                <option key={family} value={family}>
                  {family}
                </option>
              ))}
            </datalist>
            <div className="grid gap-4 sm:grid-cols-3">
              {FONT_ROLES.map((role) => (
                <Field
                  key={role}
                  label={content.fontRoles[role]}
                  htmlFor={`${id}-font-${role}`}
                  note={<SourceNote guess={extraction?.fonts[role]} />}
                >
                  <Input
                    id={`${id}-font-${role}`}
                    value={draft.fonts[role]}
                    list={`${id}-fonts`}
                    maxLength={BRAND_FONT_MAX}
                    placeholder={content.fontPlaceholder.value}
                    autoComplete="off"
                    style={
                      draft.fonts[role]
                        ? {
                            fontFamily: `"${draft.fonts[role].replaceAll('"', "")}", ${role === "mono" ? "monospace" : "system-ui"}`,
                          }
                        : undefined
                    }
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        fonts: { ...draft.fonts, [role]: event.target.value },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
          </fieldset>

          <Field
            label={content.voice}
            htmlFor={`${id}-voice`}
            note={<p className={helpClass}>{content.voiceHelp}</p>}
          >
            <Textarea
              id={`${id}-voice`}
              value={draft.voiceNotes}
              maxLength={BRAND_VOICE_MAX}
              rows={3}
              onChange={(event) =>
                setDraft({ ...draft, voiceNotes: event.target.value })
              }
            />
          </Field>

          {error && (
            <p role="alert" className="text-destructive text-sm">
              {content.errors[error]}{" "}
              {error === "limit-reached" && (
                <Link to={ROUTES.PRO} className="underline underline-offset-4">
                  {content.upgrade}
                </Link>
              )}
            </p>
          )}
          {atLimit && !draft.id && !error && (
            <p className={helpClass}>{content.errors["limit-reached"]}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={!valid || status === "saving"}
            >
              {status === "saving" ? content.saving : content.save}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
              {content.cancel}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
};

/** One saved brand: logo, name, palette and fonts, with its actions. */
const BrandRow = ({
  brand,
  busy,
  onEdit,
  onRescan,
  onDelete,
}: {
  brand: BrandRecord;
  busy: boolean;
  onEdit: () => void;
  onRescan: () => void;
  onDelete: () => void;
}) => {
  const content = useIntlayer("brand-kit-page");
  const { locale } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const fonts = FONT_ROLES.map((role) => brand.fonts[role]).filter(Boolean);
  return (
    <li className="shadow-outline flex flex-col gap-4 rounded-xl p-4 sm:flex-row sm:items-center">
      <div className="bg-muted/60 flex size-14 shrink-0 items-center justify-center rounded-lg p-2">
        {brand.logoUrl && isSafeLogoUrl(brand.logoUrl) ? (
          <img
            src={brand.logoUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span aria-hidden="true" className="text-lg font-semibold">
            {brand.name.charAt(0)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="truncate font-medium">
          {brand.name}{" "}
          <span className="text-muted-foreground font-normal">
            {brand.domain}
          </span>
        </p>
        {brand.promise && (
          <p className="text-muted-foreground line-clamp-2 text-sm">
            {brand.promise}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <ul className="flex gap-1" aria-label={content.palette.value}>
            {PALETTE_ROLES.map((role) => (
              <li
                key={role}
                title={`${content.paletteRoles[role].value}: ${brand.palette[role]}`}
                className="shadow-outline size-4 rounded-sm"
                style={{ backgroundColor: brand.palette[role] }}
              >
                <span className="sr-only">
                  {content.paletteRoles[role]}: {brand.palette[role]}
                </span>
              </li>
            ))}
          </ul>
          {fonts.length > 0 && (
            <span className="text-muted-foreground truncate text-xs">
              {[...new Set(fonts)].join(" · ")}
            </span>
          )}
        </div>
        <p className={helpClass}>
          {
            content.version({
              version: String(brand.version),
              date: new Date(brand.updatedAt).toLocaleDateString(locale, {
                dateStyle: "medium",
              }),
            }).value
          }
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onEdit}
        >
          {content.edit}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onRescan}
        >
          {content.rescan}
        </Button>
        {confirming ? (
          <>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={onDelete}
            >
              {content.confirmDelete}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirming(false)}
            >
              {content.cancel}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            {content.delete}
          </Button>
        )}
      </div>
    </li>
  );
};

const BrandKitPage = () => {
  const content = useIntlayer("brand-kit-page");
  const kitText = useIntlayer("kit-index-page");
  const kit = routeApi.useLoaderData();
  const id = useId();
  const [brands, setBrands] = useState(kit.brands);
  const [domain, setDomain] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [scanning, setScanning] = useState<string | null>(null);
  const [scanError, setScanError] = useState<PageError | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const atLimit = brands.length >= kit.limit;

  const scan = async (input: string) => {
    setScanning(input);
    setScanError(null);
    setAnnouncement(content.scanning.value);
    const result = await settle(scanBrandDomain({ data: { domain: input } }));
    setScanning(null);
    if (!result.ok) {
      setScanError(result.error);
      setAnnouncement("");
      return;
    }
    const extraction = result.value;
    const saved = brands.find((brand) => brand.domain === extraction.domain);
    setDraft(draftFromScan(extraction, saved));
    setAnnouncement(content.scanned({ url: extraction.url }).value);
  };

  const onScan = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (domain.trim()) {
      void scan(domain.trim());
    }
  };

  const onSaved = (brand: BrandRecord) => {
    setBrands((current) => [
      brand,
      ...current.filter((item) => item.id !== brand.id),
    ]);
    setDraft(null);
    setAnnouncement(content.saved({ name: brand.name }).value);
  };

  const onDelete = async (brand: BrandRecord) => {
    try {
      await deleteBrand({ data: { id: brand.id } });
    } catch {
      setScanError("generic");
      return;
    }
    setBrands((current) => current.filter((item) => item.id !== brand.id));
    if (draft?.id === brand.id) {
      setDraft(null);
    }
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
          ← {kitText.title}
        </Link>
        <AccountPageHeader title={content.title} intro={content.intro} />

        <form onSubmit={onScan} className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-domain`}>{content.domainLabel}</Label>
          <div className="flex gap-2">
            <Input
              id={`${id}-domain`}
              value={domain}
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              maxLength={500}
              placeholder={content.domainPlaceholder.value}
              aria-invalid={scanError !== null}
              aria-describedby={`${id}-scan-status`}
              onChange={(event) => setDomain(event.target.value)}
              className="h-9"
            />
            <Button
              type="submit"
              size="lg"
              disabled={scanning !== null || domain.trim() === ""}
            >
              {scanning === domain.trim() ? content.scanning : content.scan}
            </Button>
          </div>
          <div id={`${id}-scan-status`}>
            {scanError && (
              <p role="alert" className="text-destructive text-sm">
                {content.errors[scanError]}
              </p>
            )}
          </div>
        </form>
        <output className="sr-only" aria-live="polite">
          {announcement}
        </output>

        {draft && (
          <BrandEditor
            key={`${draft.id ?? draft.domain}-${draft.extraction?.url ?? ""}`}
            draft={draft}
            setDraft={setDraft}
            onSaved={onSaved}
            onCancel={() => setDraft(null)}
            atLimit={atLimit}
          />
        )}

        <section
          className="flex flex-col gap-3"
          aria-labelledby={`${id}-saved`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id={`${id}-saved`} className="text-lg font-semibold">
              {content.savedTitle}
            </h2>
            <p className={helpClass}>
              {
                content.usage({
                  count: String(brands.length),
                  limit: String(kit.limit),
                }).value
              }
              {atLimit && kit.plan !== "business" && (
                <>
                  {" · "}
                  <Link
                    to={ROUTES.PRO}
                    className={cn(
                      buttonVariants({ variant: "link" }),
                      "h-auto p-0 text-xs"
                    )}
                  >
                    {content.upgrade}
                  </Link>
                </>
              )}
            </p>
          </div>
          {brands.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {brands.map((brand) => (
                <BrandRow
                  key={brand.id}
                  brand={brand}
                  busy={scanning !== null}
                  onEdit={() => setDraft(draftFromRecord(brand))}
                  onRescan={() => {
                    setDomain(brand.domain);
                    void scan(brand.domain);
                  }}
                  onDelete={() => {
                    void onDelete(brand);
                  }}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground bg-muted/40 rounded-xl p-6 text-center text-sm">
              {content.empty}
            </p>
          )}
        </section>
      </PageMain>
      <SiteFooter />
    </>
  );
};

export const Route = createFileRoute("/{-$locale}/kit/brand")({
  component: BrandKitPage,
  staticData: { noIndex: true },
  head: ({ params }: LocaleHeadContext) =>
    createMetadata({
      title: getIntlayer(
        "brand-kit-page",
        isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
      ).title,
    }),
  loader: async ({ params }) => {
    const kit = await getBrandKit();
    if (!kit) {
      throw localizedRedirect(ROUTES.SIGN_IN, params.locale, {
        search: {
          redirect: localizedPath(ROUTES.KIT_BRAND, localeParam(params.locale)),
        },
      });
    }
    return kit;
  },
});

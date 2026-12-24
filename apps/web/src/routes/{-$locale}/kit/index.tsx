import { createFileRoute, useRouter } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { Plus } from "reicon-react/icons/Plus";

import { BriefUsageLine } from "@/components/kit/brief-usage";
import { KitSelect, kitDate } from "@/components/kit/kit-select";
import { LocalizedLink as Link } from "@/components/localized-link";
import { AccountPageHeader, PageMain } from "@/components/page";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_LOCALE,
  isLocale,
  localeParam,
  localizedPath,
} from "@/constants/locales";
import type { LocaleHeadContext } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { useLocalizedNavigate } from "@/hooks/use-localized-navigate";
import { localizedRedirect } from "@/lib/localized-redirect";
import type { KitError, MotionKitSummary } from "@/lib/motion-kit";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import { getBrandKit } from "@/server/brand-functions";
import {
  createKit,
  deleteKit,
  getKits,
  setDefaultKit,
} from "@/server/kit-functions";
import { listMyTasteSessions } from "@/server/taste-functions";

const helpClass = "text-muted-foreground text-xs leading-relaxed";

const KitCard = ({
  kit,
  busy,
  onMakeDefault,
  onDelete,
}: {
  kit: MotionKitSummary;
  busy: boolean;
  onMakeDefault: () => void;
  onDelete: () => void;
}) => {
  const content = useIntlayer("kit-index-page");
  const { locale } = useLocale();
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="bg-card ring-foreground/10 flex flex-col gap-3 rounded-xl p-4 ring-1">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={ROUTES.KIT_EDITOR}
          params={{ kitId: kit.id }}
          className="min-w-0 truncate font-medium hover:underline"
        >
          {kit.name}
        </Link>
        {kit.isDefault && <Badge>{content.defaultBadge}</Badge>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge variant="outline">{kit.brandName ?? content.noBrand}</Badge>
        <Badge variant={kit.hasTaste ? "secondary" : "outline"}>
          {kit.hasTaste ? content.tasteLinked : content.noTaste}
        </Badge>
      </div>
      <p className={helpClass}>
        {
          content.summary({
            version: String(kit.version),
            count: String(kit.releaseTypeCount),
            date: kitDate(kit.updatedAt, locale),
          }).value
        }
      </p>
      <div className="mt-auto flex flex-wrap gap-2">
        <Link
          to={ROUTES.KIT_EDITOR}
          params={{ kitId: kit.id }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {content.edit}
        </Link>
        {!kit.isDefault && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={onMakeDefault}
          >
            {content.makeDefault}
          </Button>
        )}
        {confirming ? (
          <span className="ml-auto flex gap-2">
            <Button
              variant="destructive"
              size="sm"
              disabled={busy}
              onClick={onDelete}
            >
              {content.confirmDelete}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirming(false)}
            >
              {content.cancel}
            </Button>
          </span>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setConfirming(true)}
            className="text-destructive ml-auto"
          >
            {content.delete}
          </Button>
        )}
      </div>
    </li>
  );
};

type PageError = KitError | "generic";

const KitIndexPage = () => {
  const content = useIntlayer("kit-index-page");
  const { locale } = useLocale();
  const { index, brands, sessions } = Route.useLoaderData();
  const router = useRouter();
  const navigate = useLocalizedNavigate();
  const id = useId();
  const [creating, setCreating] = useState(false);
  const [brandId, setBrandId] = useState<string | null>(brands[0]?.id ?? null);
  const [tasteSessionId, setTasteSessionId] = useState<string | null>(
    sessions[0]?.id ?? null
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<PageError | null>(null);
  const atLimit = index.kits.length >= index.limit;

  /** Runs a write, then reloads the list; failures show as `error`. */
  const run = async (
    write: () => Promise<{ ok: boolean; error?: KitError }>
  ) => {
    setPending(true);
    setError(null);
    let failure: PageError | null = null;
    try {
      const result = await write();
      if (!result.ok) {
        failure = result.error ?? "generic";
      }
      await router.invalidate();
    } catch {
      failure = "generic";
    }
    setError(failure);
    setPending(false);
  };

  const onCreate = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await createKit({ data: { brandId, tasteSessionId } });
      if (result.ok) {
        await navigate({
          to: ROUTES.KIT_EDITOR,
          params: { kitId: result.value.id },
        });
        return;
      }
      setError(result.error);
    } catch {
      setError("generic");
    }
    setPending(false);
  };

  return (
    <>
      <SiteHeader />
      <PageMain layout="app" width="narrow">
        <AccountPageHeader
          title={content.title}
          intro={content.intro}
          actions={
            !creating && (
              <Button onClick={() => setCreating(true)} disabled={atLimit}>
                <Plus aria-hidden="true" data-icon="inline-start" />
                {content.newKit}
              </Button>
            )
          }
        />

        {error && (
          <p role="alert" className="text-destructive text-sm">
            {content.errors[error]}
          </p>
        )}

        {creating && (
          <Card>
            <CardHeader>
              <CardTitle>{content.createTitle}</CardTitle>
              <CardDescription>{content.createIntro}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onCreate} className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${id}-brand`}>{content.brandLabel}</Label>
                    <KitSelect
                      id={`${id}-brand`}
                      value={brandId}
                      onChange={setBrandId}
                      noneLabel={content.none}
                      options={brands.map((brand) => ({
                        value: brand.id,
                        label: `${brand.name} · ${brand.domain}`,
                      }))}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${id}-taste`}>{content.tasteLabel}</Label>
                    <KitSelect
                      id={`${id}-taste`}
                      value={tasteSessionId}
                      onChange={setTasteSessionId}
                      noneLabel={content.none}
                      options={sessions.map((session) => ({
                        value: session.id,
                        label: content.session({
                          date: kitDate(session.updatedAt, locale),
                          count: String(session.swipes),
                        }).value,
                      }))}
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" disabled={pending || atLimit}>
                    {pending ? content.creating : content.create}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setCreating(false)}
                  >
                    {content.cancel}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        <section className="flex flex-col gap-3" aria-labelledby={`${id}-kits`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id={`${id}-kits`} className="sr-only">
              {content.title}
            </h2>
            <p className={helpClass}>
              {
                content.usage({
                  count: String(index.kits.length),
                  limit: String(index.limit),
                }).value
              }
              {atLimit && index.plan !== "business" && (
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
          {index.kits.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {index.kits.map((kit) => (
                <KitCard
                  key={kit.id}
                  kit={kit}
                  busy={pending}
                  onMakeDefault={() => {
                    void run(() => setDefaultKit({ data: { id: kit.id } }));
                  }}
                  onDelete={() => {
                    void run(async () => {
                      await deleteKit({ data: { id: kit.id } });
                      return { ok: true };
                    });
                  }}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground bg-muted/40 rounded-xl p-6 text-center text-sm">
              {content.empty}
            </p>
          )}
          {(index.kits.length > 0 || index.usage.total > 0) && (
            <BriefUsageLine usage={index.usage} />
          )}
        </section>

        <section className="flex flex-col gap-3" aria-labelledby={`${id}-gaps`}>
          <h2 id={`${id}-gaps`} className="text-lg font-semibold">
            {content.gapsTitle}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            <li className="ring-foreground/10 flex flex-col gap-1 rounded-xl p-4 ring-1">
              <Link
                to={ROUTES.KIT_BRAND}
                className="font-medium hover:underline"
              >
                {content.addBrand}
              </Link>
              <p className={helpClass}>{content.addBrandHint}</p>
            </li>
            <li className="ring-foreground/10 flex flex-col gap-1 rounded-xl p-4 ring-1">
              <Link to={ROUTES.TASTE} className="font-medium hover:underline">
                {content.takeTaste}
              </Link>
              <p className={helpClass}>{content.takeTasteHint}</p>
            </li>
          </ul>
          <Link
            to={ROUTES.DOCS_PAGE}
            params={{ _splat: "motion-kit" }}
            className={cn(
              buttonVariants({ variant: "link" }),
              "h-auto self-start p-0"
            )}
          >
            {content.docs}
          </Link>
        </section>
      </PageMain>
      <SiteFooter />
    </>
  );
};

export const Route = createFileRoute("/{-$locale}/kit/")({
  component: KitIndexPage,
  staticData: { noIndex: true },
  head: ({ params }: LocaleHeadContext) =>
    createMetadata({
      title: getIntlayer(
        "kit-index-page",
        isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
      ).title,
    }),
  loader: async ({ params }) => {
    const [index, brandKit, sessions] = await Promise.all([
      getKits(),
      getBrandKit(),
      listMyTasteSessions(),
    ]);
    if (!index) {
      throw localizedRedirect(ROUTES.SIGN_IN, params.locale, {
        search: {
          redirect: localizedPath(ROUTES.KIT, localeParam(params.locale)),
        },
      });
    }
    return { index, brands: brandKit?.brands ?? [], sessions };
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useIntlayer, useLocale } from "react-intlayer";

import { LocalizedLink as Link } from "@/components/localized-link";
import { PageHeader } from "@/components/page";
import { DEFAULT_LOCALE, isLocale } from "@/constants/locales";
import { comparePath, ROUTES } from "@/constants/routes";
import { COMPETITORS, formatCheckedOn } from "@/lib/compare";
import { fillTemplate } from "@/lib/motion-video-route";
import { buttonVariants } from "@/registry/ui/button";
import { breadcrumbJsonLd, itemListJsonLd, webPageJsonLd } from "@/seo/json-ld";
import { createMetadata } from "@/seo/metadata";

// Every comparison, in the order of COMPETITORS.
const CompareIndex = () => {
  const content = useIntlayer("compare");
  const { locale } = useLocale();

  return (
    <>
      <PageHeader
        title={content.indexTitle.value}
        intro={content.indexIntro.value}
      />
      {locale !== DEFAULT_LOCALE && (
        <p className="text-muted-foreground text-sm">{content.englishNote}</p>
      )}
      <ul className="divide-border flex flex-col divide-y">
        {COMPETITORS.map((competitor) => (
          <li
            key={competitor.slug}
            className="flex flex-col gap-2 py-6 first:pt-0"
          >
            <h2 className="text-xl font-semibold tracking-tight">
              <Link
                to={ROUTES.COMPARE_PAGE}
                params={{ slug: competitor.slug }}
                className="underline-offset-4 hover:underline"
              >
                {fillTemplate(content.heading.value, {
                  name: competitor.name,
                })}
              </Link>
            </h2>
            <time
              dateTime={competitor.checkedOn}
              className="text-muted-foreground text-sm"
            >
              {fillTemplate(content.checked.value, {
                date: formatCheckedOn(competitor.checkedOn, locale),
              })}
            </time>
            <p className="text-muted-foreground leading-7">
              {competitor.summary}
            </p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Link
          to={ROUTES.GALLERY}
          className={buttonVariants({ size: "lg", variant: "gradient" })}
        >
          {content.ctaGallery}
        </Link>
        <Link
          to={ROUTES.MOTIONVIDEO_MCP}
          className={buttonVariants({ size: "lg", variant: "outline" })}
        >
          {content.ctaMcp}
        </Link>
      </div>
    </>
  );
};

export const Route = createFileRoute("/{-$locale}/_pages/compare/")({
  component: CompareIndex,
  head: ({ params }) => {
    const locale = isLocale(params.locale) ? params.locale : DEFAULT_LOCALE;
    const meta = getIntlayer("compare", locale);
    const names = new Intl.ListFormat(locale, { type: "conjunction" }).format(
      COMPETITORS.map((competitor) => competitor.name)
    );
    const title = meta.indexMetaTitle;
    const description = fillTemplate(meta.indexMetaDescription, { names });
    return {
      ...createMetadata({ description, title }),
      scripts: [
        webPageJsonLd(
          { description, name: title, path: ROUTES.COMPARE },
          locale
        ),
        itemListJsonLd(
          COMPETITORS.map((competitor) => ({
            name: fillTemplate(meta.heading, { name: competitor.name }),
            path: comparePath(competitor.slug),
          })),
          locale
        ),
        breadcrumbJsonLd({ name: meta.label, path: ROUTES.COMPARE }, locale),
      ],
    };
  },
});

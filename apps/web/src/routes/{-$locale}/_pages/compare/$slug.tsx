import { createFileRoute, notFound } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useIntlayer, useLocale } from "react-intlayer";

import { LocalizedLink as Link } from "@/components/localized-link";
import {
  PageHeader,
  PageList,
  PageSection,
  SupportEmail,
} from "@/components/page";
import { DEFAULT_LOCALE, isLocale } from "@/constants/locales";
import { comparePath, ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";
import {
  COMPETITORS,
  competitorSources,
  findCompetitor,
  formatCheckedOn,
  motionVideoCells,
} from "@/lib/compare";
import { fillTemplate } from "@/lib/motion-video-route";
import { buttonVariants } from "@/registry/ui/button";
import { breadcrumbJsonLd, webPageJsonLd } from "@/seo/json-ld";
import { createMetadata } from "@/seo/metadata";
import { getMotionVideoFacts } from "@/server/compare-functions";

const inlineLink = "text-foreground underline underline-offset-4";
const cellClass = "border-border border-b px-3 py-3 align-top first:pl-0";

// MotionVideo next to one other product: a dated, sourced table, when to
// pick which, and who to tell when a figure is wrong.
const ComparePage = () => {
  const content = useIntlayer("compare");
  const { locale } = useLocale();
  const { competitor, facts } = Route.useLoaderData();
  const cells = motionVideoCells(facts);
  const sources = competitorSources(competitor);
  const values = {
    date: formatCheckedOn(competitor.checkedOn, locale),
    name: competitor.name,
  };
  const heading = fillTemplate(content.heading.value, values);

  return (
    <>
      <PageHeader
        title={heading}
        intro={
          <time dateTime={competitor.checkedOn}>
            {fillTemplate(content.checked.value, values)}
          </time>
        }
      />
      <div className="text-muted-foreground flex flex-col gap-4 leading-7">
        <p>{competitor.summary}</p>
        {locale !== DEFAULT_LOCALE && (
          <p className="text-sm">{content.englishNote}</p>
        )}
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
      </div>

      <PageSection title={content.sideBySide.value}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <caption className="sr-only">{heading}</caption>
            <thead>
              <tr className="text-foreground">
                <th scope="col" className={`${cellClass} font-semibold`}>
                  {content.feature}
                </th>
                <th scope="col" className={`${cellClass} font-semibold`}>
                  {competitor.name}
                </th>
                <th scope="col" className={`${cellClass} font-semibold`}>
                  {SITE.NAME}
                </th>
              </tr>
            </thead>
            <tbody>
              {competitor.rows.map((row) => (
                <tr key={row.feature}>
                  <th
                    scope="row"
                    className={`${cellClass} text-foreground font-medium`}
                  >
                    {row.feature}
                  </th>
                  <td className={cellClass}>
                    {row.them}
                    {row.sources.map((source) => {
                      const number = String(sources.indexOf(source) + 1);
                      return (
                        <a
                          key={source}
                          href={`#source-${number}`}
                          aria-label={fillTemplate(content.source.value, {
                            number,
                          })}
                          className="text-foreground ml-1 align-super text-xs underline-offset-4 hover:underline"
                        >
                          [{number}]
                        </a>
                      );
                    })}
                  </td>
                  <td className={cellClass}>{cells[row.us]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PageSection>

      <PageSection title={content.whichOne.value}>
        <div className="grid gap-8 sm:grid-cols-2">
          <div className="flex flex-col gap-3">
            <h3 className="text-foreground font-semibold">
              {fillTemplate(content.pickThem.value, values)}
            </h3>
            <PageList>
              {competitor.pickThemIf.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </PageList>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-foreground font-semibold">{content.pickUs}</h3>
            <PageList>
              {competitor.pickUsIf.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </PageList>
          </div>
        </div>
      </PageSection>

      <PageSection title={content.sources.value}>
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          {sources.map((source, index) => (
            <li
              key={source}
              id={`source-${index + 1}`}
              className="scroll-mt-24 break-all"
            >
              <a
                href={source}
                target="_blank"
                rel="noopener noreferrer"
                className={inlineLink}
              >
                {source}
              </a>
            </li>
          ))}
        </ol>
        <p>
          {fillTemplate(content.disclaimer.value, values)}{" "}
          {fillTemplate(content.notAffiliated.value, values)}
        </p>
        <p>
          {content.correction} <SupportEmail /> ·{" "}
          <Link to={ROUTES.CONTACT} className={inlineLink}>
            {content.contactForm}
          </Link>
        </p>
      </PageSection>

      <PageSection title={content.otherComparisons.value}>
        <PageList>
          {COMPETITORS.filter((other) => other.slug !== competitor.slug).map(
            (other) => (
              <li key={other.slug}>
                <Link
                  to={ROUTES.COMPARE_PAGE}
                  params={{ slug: other.slug }}
                  className={inlineLink}
                >
                  {fillTemplate(content.heading.value, { name: other.name })}
                </Link>
              </li>
            )
          )}
        </PageList>
      </PageSection>
    </>
  );
};

export const Route = createFileRoute("/{-$locale}/_pages/compare/$slug")({
  component: ComparePage,
  loader: async ({ params }) => {
    const competitor = findCompetitor(params.slug);
    if (!competitor) {
      throw notFound();
    }
    return { competitor, facts: await getMotionVideoFacts() };
  },
  head: ({ loaderData, params }) => {
    const competitor = loaderData?.competitor;
    if (!competitor) {
      return createMetadata({});
    }
    const locale = isLocale(params.locale) ? params.locale : DEFAULT_LOCALE;
    const meta = getIntlayer("compare", locale);
    const values = {
      date: formatCheckedOn(competitor.checkedOn, locale),
      name: competitor.name,
    };
    const title = fillTemplate(meta.pageTitle, values);
    const description = fillTemplate(meta.pageDescription, values);
    const path = comparePath(competitor.slug);
    return {
      ...createMetadata({ description, title }),
      scripts: [
        webPageJsonLd(
          {
            description,
            lastReviewed: competitor.checkedOn,
            name: title,
            path,
          },
          locale
        ),
        breadcrumbJsonLd(
          [
            { name: meta.label, path: ROUTES.COMPARE },
            { name: fillTemplate(meta.heading, values), path },
          ],
          locale
        ),
      ],
    };
  },
});

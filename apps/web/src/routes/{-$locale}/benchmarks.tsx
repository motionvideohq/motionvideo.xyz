import { createFileRoute } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useId, useMemo } from "react";
import type { ReactNode } from "react";
import { useIntlayer, useLocale } from "react-intlayer";

import { LocalizedLink as Link } from "@/components/localized-link";
import { PageHeader, PageMain } from "@/components/page";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { localeParam } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { absoluteUrl } from "@/constants/url";
import {
  ASPECT_RATIOS,
  RESOLUTIONS,
  motionModelName,
} from "@/lib/example-collections";
import { findIterations } from "@/lib/motion-catalog";
import { fillTemplate } from "@/lib/motion-video-route";
import { benchmarksDatasetJsonLd, breadcrumbJsonLd } from "@/seo/json-ld";
import { createMetadata } from "@/seo/metadata";
import { getCatalogBenchmarks } from "@/server/example-functions";
import { getLandingData } from "@/server/functions";

const sectionTitle = "text-foreground text-xl font-semibold tracking-tight";
const link = "text-foreground underline underline-offset-4";
// The stack table lists this many of the most named tools.
const MAX_STACK_TOOLS = 10;

interface ShareRow {
  key: string;
  label: ReactNode;
  count: number;
}

/**
 * One figure as a table: label, video count, and share of `total`, with a
 * decorative bar. Static (no animation), so reduced motion needs nothing.
 */
const ShareTable = ({
  title,
  note,
  label,
  rows,
  total,
}: {
  title: ReactNode;
  note?: ReactNode;
  label: ReactNode;
  rows: ShareRow[];
  total: number;
}) => {
  const content = useIntlayer("benchmarks-page");
  const { locale } = useLocale();
  const titleId = useId();
  const formats = useMemo(
    () => ({
      number: new Intl.NumberFormat(locale),
      percent: new Intl.NumberFormat(locale, {
        maximumFractionDigits: 1,
        style: "percent",
      }),
    }),
    [locale]
  );
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className={sectionTitle}>
          {title}
        </h2>
        {note && <p className="text-muted-foreground text-sm">{note}</p>}
      </div>
      <table aria-labelledby={titleId} className="w-full text-sm">
        <thead className="text-muted-foreground text-left">
          <tr className="border-b">
            <th scope="col" className="py-2 font-medium">
              {label}
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              {content.columns.videos}
            </th>
            <th scope="col" className="w-2/5 py-2 pl-4 text-right font-medium">
              {content.columns.share}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const share = total > 0 ? row.count / total : 0;
            return (
              <tr key={row.key} className="border-b last:border-0">
                <th scope="row" className="py-2 text-left font-normal">
                  {row.label}
                </th>
                <td className="py-2 text-right tabular-nums">
                  {formats.number.format(row.count)}
                </td>
                <td className="py-2 pl-4 text-right whitespace-nowrap tabular-nums">
                  <span
                    aria-hidden="true"
                    className="bg-muted mr-3 hidden h-1.5 w-[calc(100%-4.5rem)] overflow-hidden rounded-full align-middle sm:inline-block"
                  >
                    <span
                      className="bg-primary block h-full rounded-full"
                      style={{ width: `${Math.min(share, 1) * 100}%` }}
                    />
                  </span>
                  {formats.percent.format(share)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
};

const Benchmarks = () => {
  const content = useIntlayer("benchmarks-page");
  const examples = useIntlayer("example-pages");
  const gallery = useIntlayer("motion-gallery");
  const { locale } = useLocale();
  const data = Route.useLoaderData();
  const glanceId = useId();
  const collectionsId = useId();
  const methodId = useId();
  const { summary } = data;
  const formats = useMemo(
    () => ({
      date: new Intl.DateTimeFormat(locale, {
        dateStyle: "long",
        timeZone: "UTC",
      }),
      list: new Intl.ListFormat(locale, { type: "conjunction" }),
      number: new Intl.NumberFormat(locale),
      percent: new Intl.NumberFormat(locale, {
        maximumFractionDigits: 0,
        style: "percent",
      }),
    }),
    [locale]
  );
  const count = formats.number.format(summary.count);
  const date = formats.date.format(new Date(`${data.catalogDate}T00:00:00Z`));
  const colorPages = new Set<string>(data.colorPages);

  const glance = [
    { label: content.glance.videos, value: count },
    {
      label: content.glance.creators,
      value: formats.number.format(summary.creators),
    },
    {
      label: content.glance.models,
      value: formats.number.format(summary.models.length),
    },
    {
      label: content.glance.prompts,
      value: formats.percent.format(summary.prompts / summary.count),
    },
    {
      label: content.glance.promptWords,
      value: fillTemplate(content.glance.promptWordsValue.value, {
        count: formats.number.format(data.medianPromptWords),
      }),
    },
    {
      label: content.glance.frame,
      value: `${formats.number.format(data.medianWidth)}×${formats.number.format(data.medianHeight)}`,
    },
  ];

  return (
    <>
      <SiteHeader />
      <PageMain layout="document" width="narrow">
        <PageHeader
          title={fillTemplate(content.title.value, { count })}
          intro={
            <>
              {fillTemplate(content.asOf.value, { date })}{" "}
              {/* The catalog API: JSON, not a page route. */}
              <a href="/api/catalog/" className={link}>
                {content.download}
              </a>
            </>
          }
        />

        <section aria-labelledby={glanceId} className="flex flex-col gap-4">
          <h2 id={glanceId} className={sectionTitle}>
            {content.glance.heading}
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {glance.map(({ label, value }) => (
              <div
                key={label.value}
                className="bg-muted/40 flex flex-col-reverse gap-1 rounded-xl p-4"
              >
                <dt className="text-muted-foreground text-sm">{label}</dt>
                <dd className="text-2xl font-semibold tracking-tight tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <ShareTable
          title={content.aspect.heading}
          note={content.aspect.note}
          label={content.aspect.label}
          total={summary.count}
          rows={ASPECT_RATIOS.map((ratio) => ({
            count: data.aspectRatios[ratio],
            key: ratio,
            label: ratio === "other" ? content.aspect.other : ratio,
          }))}
        />

        <ShareTable
          title={content.resolution.heading}
          note={content.resolution.note}
          label={content.resolution.heading}
          total={summary.count}
          rows={RESOLUTIONS.map((resolution) => {
            let label: ReactNode = resolution;
            if (resolution === "2160p") {
              label = content.resolution.uhd;
            } else if (resolution === "lower") {
              label = content.resolution.lower;
            }
            return {
              count: data.resolutions[resolution],
              key: resolution,
              label,
            };
          })}
        />

        <ShareTable
          title={content.categories.heading}
          note={content.categories.note}
          label={content.categories.label}
          total={summary.count}
          rows={data.categoryCounts.map(({ key, count: videos }) => ({
            count: videos,
            key,
            label: (
              <Link
                to={ROUTES.CATEGORY}
                params={{ category: key }}
                className={link}
              >
                {gallery.categories[key]}
              </Link>
            ),
          }))}
        />

        <ShareTable
          title={content.colors.heading}
          note={content.colors.note}
          label={content.colors.label}
          total={summary.count}
          rows={data.colorCounts
            .filter(({ count: videos }) => videos > 0)
            .toSorted((a, b) => b.count - a.count)
            .map(({ key, hex, count: videos }) => ({
              count: videos,
              key,
              label: (
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="shadow-outline size-3 rounded-full"
                    style={{ backgroundColor: `#${hex}` }}
                  />
                  {colorPages.has(key) ? (
                    <Link
                      to={ROUTES.COLOR}
                      params={{ color: key }}
                      className={link}
                    >
                      {examples.colorNames[key]}
                    </Link>
                  ) : (
                    examples.colorNames[key]
                  )}
                </span>
              ),
            }))}
        />

        <section className="flex flex-col gap-3">
          <ShareTable
            title={content.models.heading}
            note={fillTemplate(content.models.note.value, {
              count: formats.number.format(data.withModel),
            })}
            label={content.models.label}
            total={data.withModel}
            rows={summary.models.map(({ key, count: videos }) => ({
              count: videos,
              key,
              label: motionModelName(key),
            }))}
          />
          <p className="text-muted-foreground text-sm">
            {fillTemplate(content.models.families.value, {
              list: formats.list.format(
                data.families.map(
                  ({ key, count: videos }) =>
                    `${key} ${formats.number.format(videos)}`
                )
              ),
            })}
          </p>
        </section>

        <ShareTable
          title={content.stacks.heading}
          note={fillTemplate(content.stacks.note.value, {
            count: formats.number.format(data.withStack),
          })}
          label={content.stacks.label}
          total={data.withStack}
          rows={data.stackTools.slice(0, MAX_STACK_TOOLS).map((tool) => ({
            count: tool.count,
            key: tool.key,
            label: tool.key,
          }))}
        />

        <ShareTable
          title={content.iterations.heading}
          note={fillTemplate(content.iterations.note.value, {
            count: formats.number.format(data.withIterations),
          })}
          label={gallery.iterations}
          total={data.withIterations}
          rows={data.iterations.map(({ key, count: videos }) => {
            const iterations = findIterations(key);
            return {
              count: videos,
              key,
              label: iterations ? gallery.iterationCounts[iterations] : key,
            };
          })}
        />

        <ShareTable
          title={content.creators.heading}
          label={content.creators.label}
          total={summary.count}
          rows={data.topCreators.map((creator) => ({
            count: creator.count,
            key: creator.handle,
            label: creator.indexed ? (
              <Link
                to={ROUTES.CREATOR}
                params={{ creator: creator.handle }}
                className={link}
              >
                {creator.name}
              </Link>
            ) : (
              creator.name
            ),
          }))}
        />

        <nav aria-labelledby={collectionsId} className="flex flex-col gap-3">
          <h2 id={collectionsId} className={sectionTitle}>
            {content.collections.heading}
          </h2>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {data.examplePages.map(({ slug, count: videos }) => (
              <li key={slug}>
                <Link
                  to={ROUTES.EXAMPLE}
                  params={{ slug }}
                  className="hover:text-foreground focus-visible:ring-ring text-muted-foreground flex justify-between gap-3 rounded-sm outline-none focus-visible:ring-2"
                >
                  <span>{examples.collections[slug].title}</span>
                  <span className="tabular-nums">
                    {formats.number.format(videos)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section
          aria-labelledby={methodId}
          className="text-muted-foreground flex flex-col gap-4 leading-7"
        >
          <h2 id={methodId} className={sectionTitle}>
            {content.method.heading}
          </h2>
          <p>{fillTemplate(content.method.data.value, { count, date })}</p>
          <p>{content.method.dimensions}</p>
          <p>{content.method.reported}</p>
          <p>{content.method.duration}</p>
        </section>
      </PageMain>
      <SiteFooter />
    </>
  );
};

export const Route = createFileRoute("/{-$locale}/benchmarks")({
  component: Benchmarks,
  loader: async () => {
    const [landing, benchmarks] = await Promise.all([
      getLandingData(),
      getCatalogBenchmarks(),
    ]);
    return { ...landing, ...benchmarks };
  },
  head: ({ loaderData, params }) => {
    const locale = localeParam(params.locale);
    const copy = getIntlayer("benchmarks-page", locale);
    const count = new Intl.NumberFormat(locale).format(
      loaderData?.summary.count ?? 0
    );
    const title = fillTemplate(copy.title, { count });
    const description = fillTemplate(copy.description, { count });
    return {
      ...createMetadata({ title, description }),
      scripts: loaderData
        ? [
            benchmarksDatasetJsonLd(
              {
                catalogUrl: absoluteUrl("/api/catalog/"),
                dateModified: loaderData.catalogDate,
                description,
                name: title,
                path: ROUTES.BENCHMARKS,
              },
              locale
            ),
            breadcrumbJsonLd(
              { name: copy.breadcrumb, path: ROUTES.BENCHMARKS },
              locale
            ),
          ]
        : [],
    };
  },
});

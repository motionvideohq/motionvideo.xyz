import { createFileRoute } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useMemo } from "react";
import { useIntlayer, useLocale } from "react-intlayer";

import { CollectionIntro } from "@/components/collection-intro";
import { EntryCard } from "@/components/entry-card";
import { ListingGrid } from "@/components/listing-grid";
import { LocalizedLink as Link } from "@/components/localized-link";
import { localeParam } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { fillTemplate } from "@/lib/motion-video-route";
import { buttonVariants } from "@/registry/ui/button";
import { breadcrumbJsonLd } from "@/seo/json-ld";
import { createMetadata } from "@/seo/metadata";
import { getExampleIndex } from "@/server/example-functions";

// Every collection with a page, laid out like /templates: the intro tile,
// then one card per collection (cover, video count, title, description).
const Examples = () => {
  const content = useIntlayer("example-pages");
  const { locale } = useLocale();
  const entries = Route.useLoaderData();
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  return (
    <ListingGrid
      intro={
        <CollectionIntro
          titleId="examples-intro-title"
          title={content.index.title}
          description={content.index.description}
          actions={
            <Link
              to={ROUTES.BENCHMARKS}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              {content.benchmarksLink}
            </Link>
          }
        />
      }
    >
      {entries.map(({ slug, count, cover }) => (
        <li key={slug} className="h-full">
          <EntryCard
            to={ROUTES.EXAMPLE}
            params={{ slug }}
            cover={cover}
            title={content.collections[slug].title.value}
            description={content.collections[slug].description}
            meta={
              <span>
                {fillTemplate(content.index.videoCount.value, {
                  count: number.format(count),
                })}
              </span>
            }
          />
        </li>
      ))}
    </ListingGrid>
  );
};

export const Route = createFileRoute("/{-$locale}/examples/")({
  component: Examples,
  loader: () => getExampleIndex(),
  head: ({ params }) => {
    const copy = getIntlayer("example-pages", localeParam(params.locale));
    return {
      ...createMetadata({
        title: copy.index.metaTitle,
        description: copy.index.description,
      }),
      scripts: [
        breadcrumbJsonLd(
          { name: copy.index.title, path: ROUTES.EXAMPLES },
          params.locale
        ),
      ],
    };
  },
});

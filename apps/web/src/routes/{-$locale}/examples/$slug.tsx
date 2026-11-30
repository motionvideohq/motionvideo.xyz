import { createFileRoute, notFound } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import type { LocalesValues } from "intlayer";
import { useId, useMemo } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { ArrowLeft } from "reicon-react/icons/ArrowLeft";

import { LocalizedLink as Link } from "@/components/localized-link";
import { MotionVideoCard } from "@/components/motion-video";
import { PAGE_TOP, pageContainerClass } from "@/components/page";
import { localeParam } from "@/constants/locales";
import { ROUTES, examplePath } from "@/constants/routes";
import { motionModelName } from "@/lib/example-collections";
import { fillTemplate } from "@/lib/motion-video-route";
import { cn } from "@/lib/utils";
import { VirtualMasonry } from "@/registry/components/virtual-masonry";
import { buttonVariants } from "@/registry/ui/button";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  faqPageJsonLd,
} from "@/seo/json-ld";
import { createMetadata } from "@/seo/metadata";
import { getExampleCollection } from "@/server/example-functions";
import type { ExampleCollectionData } from "@/server/example-functions";

const sectionTitle = "text-xl font-semibold tracking-tight";

// How many models, colours and categories the intro names.
const INTRO_LIST_LENGTH = 3;

/**
 * A collection's copy in `locale`, written from its figures: the intro
 * sentences and the FAQ. Shared by the page and its head, so the FAQPage
 * markup is exactly the visible text.
 */
const collectionCopy = (data: ExampleCollectionData, locale: LocalesValues) => {
  const copy = getIntlayer("example-pages", locale);
  const { categories } = getIntlayer("motion-gallery", locale);
  const page = copy.collections[data.slug];
  const number = new Intl.NumberFormat(locale);
  const dates = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  });
  const lists = new Intl.ListFormat(locale, { type: "conjunction" });
  const day = (iso: string) => dates.format(new Date(`${iso}T00:00:00Z`));
  const counted = (items: { name: string; count: number }[]) =>
    lists.format(
      items.map(({ name, count }) => `${name} (${number.format(count)})`)
    );
  const { summary } = data;
  const count = number.format(summary.count);
  const prompts = number.format(summary.prompts);
  const models = summary.models.map(({ key, count: videos }) => ({
    count: videos,
    name: motionModelName(key),
  }));
  const fill = (template: string, values: Record<string, string> = {}) =>
    fillTemplate(template, { name: page.name, title: page.title, ...values });

  // Each sentence only when the collection has something to say in it.
  const intro = [
    fill(copy.intro.count, {
      count,
      creators: number.format(summary.creators),
      first: day(summary.first),
      latest: day(summary.latest),
    }),
    ...(summary.creators > 1
      ? [fill(copy.intro.creators, { list: counted(summary.topCreators) })]
      : []),
    ...(models.length > 0
      ? [
          fill(copy.intro.models, {
            list: counted(models.slice(0, INTRO_LIST_LENGTH)),
          }),
        ]
      : []),
    ...(summary.colors.length > 0
      ? [
          fill(copy.intro.colors, {
            list: lists.format(
              summary.colors
                .slice(0, INTRO_LIST_LENGTH)
                .map(({ key }) => copy.colorNames[key])
            ),
          }),
        ]
      : []),
    ...(summary.tags.length > 0
      ? [
          fill(copy.intro.tags, {
            list: lists.format(
              summary.tags
                .slice(0, INTRO_LIST_LENGTH)
                .map(({ key }) => categories[key])
            ),
          }),
        ]
      : []),
    ...(summary.prompts > 0
      ? [fill(copy.intro.prompts, { count, prompts })]
      : []),
  ];

  const faqs = [
    {
      answer: fill(copy.faq.countAnswer, {
        count,
        creators: number.format(summary.creators),
        date: day(data.catalogDate),
        latest: day(summary.latest),
      }),
      question: fill(copy.faq.countQuestion),
    },
    {
      answer:
        models.length > 0
          ? fill(copy.faq.modelsAnswer, { list: counted(models) })
          : fill(copy.faq.modelsUnknown),
      question: fill(copy.faq.modelsQuestion),
    },
    {
      answer: fill(copy.faq.formatsAnswer, {
        landscape: number.format(summary.orientations.landscape),
        portrait: number.format(summary.orientations.portrait),
        square: number.format(summary.orientations.square),
      }),
      question: fill(copy.faq.formatsQuestion),
    },
    {
      answer:
        summary.prompts > 0
          ? fill(copy.faq.promptsAnswer, { count, prompts })
          : fill(copy.faq.promptsNone),
      question: fill(copy.faq.promptsQuestion),
    },
  ];

  return {
    description: page.description,
    faqs,
    intro: intro.join(" "),
    title: page.title,
  };
};

const ExampleCollection = () => {
  const content = useIntlayer("example-pages");
  const { locale } = useLocale();
  const data = Route.useLoaderData();
  const copy = useMemo(() => collectionCopy(data, locale), [data, locale]);
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const videosId = useId();
  const faqId = useId();
  const moreId = useId();

  return (
    <main
      id="main-content"
      className={cn("flex flex-1 flex-col gap-14 pb-16", PAGE_TOP.document)}
    >
      <div className={cn(pageContainerClass("narrow"), "flex flex-col gap-8")}>
        <Link
          to={ROUTES.EXAMPLES}
          className={buttonVariants({ variant: "ghost", className: "w-fit" })}
        >
          <ArrowLeft data-icon="inline-start" />
          {content.allCollections}
        </Link>
        <header className="flex flex-col gap-3">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">
            {copy.title}
          </h1>
          <p className="text-muted-foreground text-lg text-pretty">
            {copy.description}
          </p>
        </header>
        <p className="leading-7 text-pretty">{copy.intro}</p>
      </div>

      <section
        aria-labelledby={videosId}
        className={cn(pageContainerClass("full"), "flex flex-col gap-4")}
      >
        <h2
          id={videosId}
          className={cn(sectionTitle, "flex items-baseline gap-2")}
        >
          {content.videos}
          <span className="text-muted-foreground text-base font-normal tabular-nums">
            {number.format(data.videos.length)}
          </span>
        </h2>
        <VirtualMasonry
          items={data.videos.map((video) => ({
            aspectRatio: video.width / video.height,
            key: video.slug,
            node: (
              <MotionVideoCard
                video={video}
                paused={false}
                open={false}
                scope={undefined}
                search={{}}
              />
            ),
          }))}
        />
      </section>

      <div className={cn(pageContainerClass("narrow"), "flex flex-col gap-14")}>
        <section aria-labelledby={faqId} className="flex flex-col gap-4">
          <h2 id={faqId} className={sectionTitle}>
            {content.faq.heading}
          </h2>
          <dl className="flex flex-col gap-5">
            {copy.faqs.map((faq) => (
              <div key={faq.question} className="flex flex-col gap-1">
                <dt className="font-medium text-pretty">{faq.question}</dt>
                <dd className="text-muted-foreground leading-7 text-pretty">
                  {faq.answer}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <nav aria-labelledby={moreId} className="flex flex-col gap-4">
          <h2 id={moreId} className={sectionTitle}>
            {content.moreCollections}
          </h2>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {data.related.map(({ slug, count }) => (
              <li key={slug}>
                <Link
                  to={ROUTES.EXAMPLE}
                  params={{ slug }}
                  className="hover:text-foreground focus-visible:ring-ring text-muted-foreground flex justify-between gap-3 rounded-sm outline-none focus-visible:ring-2"
                >
                  <span>{content.collections[slug].title}</span>
                  <span className="tabular-nums">{number.format(count)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            to={ROUTES.BENCHMARKS}
            className="text-foreground w-fit underline underline-offset-4"
          >
            {content.benchmarksLink}
          </Link>
        </nav>
      </div>
    </main>
  );
};

// A collection page: data-written intro, its videos newest first, an FAQ
// answered from the same figures, and links to the other collections.
export const Route = createFileRoute("/{-$locale}/examples/$slug")({
  component: ExampleCollection,
  loader: async ({ params }) => {
    const data = await getExampleCollection({ data: { slug: params.slug } });
    if (!data) {
      throw notFound();
    }
    return data;
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) {
      return {};
    }
    const locale = localeParam(params.locale);
    const copy = collectionCopy(loaderData, locale);
    const path = examplePath(loaderData.slug);
    return {
      ...createMetadata({ title: copy.title, description: copy.description }),
      scripts: [
        collectionPageJsonLd(
          {
            description: copy.description,
            name: copy.title,
            path,
            videos: loaderData.videos,
          },
          locale
        ),
        faqPageJsonLd(copy.faqs, locale),
        breadcrumbJsonLd(
          [
            {
              name: getIntlayer("example-pages", locale).index.title,
              path: ROUTES.EXAMPLES,
            },
            { name: copy.title, path },
          ],
          locale
        ),
      ],
    };
  },
});

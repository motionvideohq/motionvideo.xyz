import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { ArrowRight } from "reicon-react/icons/ArrowRight";

import {
  ClaudeCodeIcon,
  ClaudeIcon,
  CodexIcon,
  CursorIcon,
} from "@/components/docs/brand-icons";
import { CodeBlock } from "@/components/docs/code-block";
import {
  LaunchPreview,
  useCardActive,
} from "@/components/launch-videos/launch-cards";
import { LocalizedLink as Link } from "@/components/localized-link";
import { PageMain, SectionHeader } from "@/components/page";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_LOCALE, isLocale } from "@/constants/locales";
import { ROUTES, videoPath } from "@/constants/routes";
import { SITE } from "@/constants/site";
import { absoluteUrl } from "@/constants/url";
import { RELEASE_TYPES } from "@/lib/board-items";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import { getMotionVideoFacts } from "@/server/compare-functions";
import { getLandingData } from "@/server/functions";
import { getPlatformShowcase } from "@/server/platform-functions";
import type { PlatformVideo } from "@/server/platform-functions";

// The motion-layer product page. Off the sitemap and noindexed until it
// replaces the home page with a route swap; nothing links to it yet.

const routeApi = getRouteApi("/{-$locale}/platform");

// The example kit: a made-up brand, labelled as an example wherever it shows.
// Palette roles and values follow the kit contract's `brand.palette`.
const EXAMPLE_BRAND = {
  name: "Acme",
  domain: "acme.com",
  version: 3,
  palette: [
    ["background", "#0a0a0a"],
    ["foreground", "#fafafa"],
    ["primary", "#5e6ad2"],
    ["accent", "#7170ff"],
    ["muted", "#a1a1aa"],
    ["border", "#27272a"],
  ],
  fonts: { heading: "Inter", body: "Inter", mono: "Berkeley Mono" },
} as const;

/** What `get-motion-kit` returns as Markdown, for the example kit. */
const exampleMarkdown = (references: PlatformVideo[]) => {
  const { name, domain, version, palette, fonts } = EXAMPLE_BRAND;
  return [
    `# Motion Kit: ${name} (v${version})`,
    "",
    "Release type: changelog · 15–20 s · 16:9, 9:16",
    "",
    "## Rules",
    "- Hard cuts on the beat",
    "- Prefer dark frames with punchy contrast",
    "- Accent colour only on the call to action",
    "",
    "## Avoid",
    "- 3D",
    "- Warm, muted palettes",
    "",
    "## Brand",
    "```brand-data",
    `name: ${name}`,
    `domain: ${domain}`,
    ...palette.map(([role, hex]) => `${role}: ${hex}`),
    `fonts: ${fonts.heading} / ${fonts.body} / ${fonts.mono}`,
    "```",
    "",
    "## References (board: Weekly ship)",
    ...references.map(
      (video) => `- ${video.title}: ${absoluteUrl(videoPath(video.slug))}`
    ),
  ].join("\n");
};

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const AGENTS: readonly { name: string; icon: Icon }[] = [
  { name: "Claude Code", icon: ClaudeCodeIcon },
  { name: "Codex", icon: CodexIcon },
  { name: "Cursor", icon: CursorIcon },
  { name: "Claude", icon: ClaudeIcon },
];

const STEP_KEYS = ["taste", "brand", "kit", "connect"] as const;

const STEP_LINKS = {
  taste: ROUTES.TASTE,
  brand: ROUTES.KIT_BRAND,
  kit: ROUTES.KIT,
  connect: ROUTES.MOTIONVIDEO_MCP,
} as const satisfies Record<(typeof STEP_KEYS)[number], string>;

const TEXT_LINK =
  "text-foreground focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-3";

/** A frame for a step's illustration: same height for all four. */
const StepVisual = ({
  example,
  children,
}: {
  example?: ReactNode;
  children: ReactNode;
}) => (
  <div
    aria-hidden="true"
    className="bg-muted/50 relative flex h-44 items-center justify-center overflow-hidden rounded-xl p-4"
  >
    {example && (
      <span className="text-muted-foreground absolute top-2 right-2 font-mono text-[0.6875rem]">
        {example}
      </span>
    )}
    {children}
  </div>
);

/**
 * Three gallery posters fanned like the /taste deck. Hovering or focusing
 * the step swipes the top card right (never with reduced motion).
 */
const SwipeStack = ({ videos }: { videos: PlatformVideo[] }) => {
  const content = useIntlayer("platform");
  const [top, ...rest] = videos;
  if (!top) {
    return null;
  }
  return (
    <div className="relative h-28 w-44">
      {rest.toReversed().map((video, index) => (
        <img
          key={video.slug}
          src={video.poster}
          alt=""
          width={video.width}
          height={video.height}
          decoding="async"
          className={cn(
            "bg-muted shadow-outline absolute inset-0 aspect-video w-full rounded-lg object-cover",
            index === 0 ? "-rotate-6" : "rotate-3"
          )}
        />
      ))}
      <div className="absolute inset-0 motion-safe:transition-transform motion-safe:duration-(--tabs-duration) motion-safe:ease-(--ease-out) motion-safe:group-focus-within/step:translate-x-6 motion-safe:group-focus-within/step:rotate-6 motion-safe:group-hover/step:translate-x-6 motion-safe:group-hover/step:rotate-6">
        <img
          src={top.poster}
          alt=""
          width={top.width}
          height={top.height}
          fetchPriority="high"
          decoding="async"
          className="bg-muted shadow-outline aspect-video w-full rounded-lg object-cover"
        />
        <span className="bg-background text-foreground absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap shadow-sm">
          {content.verdicts.love}
        </span>
      </div>
    </div>
  );
};

const BrandSwatches = () => (
  <div className="flex w-full max-w-52 flex-col gap-3">
    <p className="flex items-baseline justify-between gap-2">
      <span className="text-base font-semibold tracking-tight">
        {EXAMPLE_BRAND.name}
      </span>
      <span className="text-muted-foreground font-mono text-xs">
        {EXAMPLE_BRAND.domain}
      </span>
    </p>
    <ul className="grid grid-cols-6 gap-1.5">
      {EXAMPLE_BRAND.palette.map(([role, hex]) => (
        <li
          key={role}
          title={`${role} ${hex}`}
          className="shadow-outline aspect-square rounded-md"
          style={{ backgroundColor: hex }}
        />
      ))}
    </ul>
    <p className="text-muted-foreground font-mono text-xs">
      {EXAMPLE_BRAND.fonts.heading} · {EXAMPLE_BRAND.fonts.mono}
    </p>
  </div>
);

const KitCard = () => {
  const content = useIntlayer("platform");
  const boards = useIntlayer("boards");
  return (
    <div className="bg-background shadow-outline flex w-full max-w-56 flex-col gap-3 rounded-lg p-3">
      <p className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">
          {EXAMPLE_BRAND.name}{" "}
          <span className="text-muted-foreground font-mono text-xs font-normal">
            v{EXAMPLE_BRAND.version}
          </span>
        </span>
        <Badge variant="secondary">{content.defaultKit}</Badge>
      </p>
      <ul className="flex flex-wrap gap-1">
        {RELEASE_TYPES.slice(0, 3).map((type) => (
          <li key={type}>
            <Badge variant="outline">{boards.releaseTypes[type]}</Badge>
          </li>
        ))}
      </ul>
      <ul className="flex gap-1">
        {EXAMPLE_BRAND.palette.slice(2, 5).map(([role, hex]) => (
          <li
            key={role}
            className="shadow-outline size-4 rounded-full"
            style={{ backgroundColor: hex }}
          />
        ))}
      </ul>
    </div>
  );
};

/** The MCP call as an agent client shows it, as on /motionvideo-mcp. */
const KitCall = () => (
  <div className="flex w-full max-w-60 flex-col gap-2 font-mono text-xs">
    <span className="bg-background text-foreground w-fit max-w-full truncate rounded-md border px-2 py-1 shadow-xs">
      <span className="text-muted-foreground">motionvideo · </span>
      get-motion-kit
    </span>
    <span className="text-muted-foreground truncate">
      {JSON.stringify({ releaseType: "changelog" })}
    </span>
    <ul className="text-muted-foreground flex flex-col gap-0.5">
      {["rules", "brand", "releaseTypes", "markdown"].map((field) => (
        <li key={field}>
          <span className="text-primary">✓</span> {field}
        </li>
      ))}
    </ul>
  </div>
);

/** A gallery video: poster first, its preview on hover or keyboard focus. */
const ProofCard = ({ video }: { video: PlatformVideo }) => {
  const content = useIntlayer("platform");
  const { active, handlers } = useCardActive();
  return (
    <Link
      to={ROUTES.VIDEO}
      params={{ slug: video.slug }}
      aria-label={`${content.watch.value}: ${video.title}, @${video.handle}`}
      className="focus-visible:ring-ring/50 flex flex-col gap-2 rounded-xl outline-none focus-visible:ring-3"
      {...handlers}
    >
      <LaunchPreview
        poster={video.poster}
        src={video.preview}
        width={video.width}
        height={video.height}
        active={active}
      />
      <span className="flex min-w-0 flex-col gap-0.5 px-0.5">
        <span className="truncate text-sm font-medium">{video.title}</span>
        <span className="text-muted-foreground truncate text-xs">
          @{video.handle}
        </span>
      </span>
    </Link>
  );
};

const Platform = () => {
  const { showcase, facts } = routeApi.useLoaderData();
  const content = useIntlayer("platform");
  const boards = useIntlayer("boards");
  const { locale } = useLocale();
  const number = new Intl.NumberFormat(locale);

  const visuals: Record<(typeof STEP_KEYS)[number], ReactNode> = {
    taste: (
      <StepVisual>
        <SwipeStack videos={showcase.taste} />
      </StepVisual>
    ),
    brand: (
      <StepVisual example={content.example}>
        <BrandSwatches />
      </StepVisual>
    ),
    kit: (
      <StepVisual example={content.example}>
        <KitCard />
      </StepVisual>
    ),
    connect: (
      <StepVisual>
        <KitCall />
      </StepVisual>
    ),
  };

  const stats = [
    [facts.videos, content.stats.videos],
    [facts.promptedVideos, content.stats.prompts],
    [facts.moves, content.stats.moves],
  ] as const;

  return (
    <>
      <SiteHeader />
      <PageMain layout="landing" width="full">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-20">
          {/* Equal halves, as on the MCP and Skill pages. */}
          <section className="grid gap-8 lg:grid-cols-2 lg:gap-12">
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              {content.heroTitle}
            </h1>
            <div className="flex flex-col justify-between gap-6">
              <p className="text-muted-foreground text-lg text-pretty">
                {content.intro}
              </p>
              <div className="flex flex-col gap-3">
                {/* One gradient CTA; the rest are plain. */}
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={ROUTES.TASTE}
                    className={buttonVariants({
                      size: "xl",
                      variant: "gradient",
                    })}
                  >
                    {content.setTaste}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                  <Link
                    to={ROUTES.MOTIONVIDEO_MCP}
                    className={buttonVariants({
                      size: "xl",
                      variant: "outline",
                    })}
                  >
                    {content.connectAgent}
                  </Link>
                </div>
                <p className="text-muted-foreground text-sm">
                  {content.heroNote}
                </p>
              </div>
            </div>
          </section>

          <section
            aria-labelledby="how-it-works"
            className="flex flex-col gap-8"
          >
            <SectionHeader
              id="how-it-works"
              title={content.howTitle}
              description={content.howIntro}
            />
            <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEP_KEYS.map((key, index) => (
                <li
                  key={key}
                  className="group/step bg-card shadow-outline flex flex-col gap-4 rounded-2xl p-4"
                >
                  {visuals[key]}
                  <div className="flex flex-1 flex-col items-start gap-2 px-1 pb-1">
                    <span className="text-muted-foreground font-mono text-xs">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h3 className="text-lg font-semibold tracking-tight">
                      {content.steps[key].title}
                    </h3>
                    <p className="text-muted-foreground text-sm text-pretty">
                      {content.steps[key].body}
                    </p>
                    <Link
                      to={STEP_LINKS[key]}
                      className={cn(TEXT_LINK, "mt-auto pt-2")}
                    >
                      {content.steps[key].cta}
                      <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <section
          aria-labelledby="agent-gets"
          className="mx-auto grid w-full max-w-5xl gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-12"
        >
          <div className="flex flex-col gap-6">
            <SectionHeader
              id="agent-gets"
              align="start"
              title={content.getTitle}
              description={content.getIntro}
            />
            <dl className="flex flex-col gap-4">
              {(["rules", "tokens", "references"] as const).map((key) => (
                <div key={key} className="flex flex-col gap-1">
                  <dt className="font-medium">{content.gets[key].title}</dt>
                  <dd className="text-muted-foreground text-sm text-pretty">
                    {content.gets[key].body}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <figure className="flex min-w-0 flex-col gap-2">
            <CodeBlock title={content.sampleTitle.value}>
              <code>{exampleMarkdown(showcase.references)}</code>
            </CodeBlock>
            <figcaption className="text-muted-foreground text-xs text-pretty">
              {content.sampleNote}
            </figcaption>
          </figure>
        </section>

        <section
          aria-labelledby="release-types"
          className="mx-auto flex w-full max-w-5xl flex-col gap-8"
        >
          <SectionHeader
            id="release-types"
            title={content.releaseTitle}
            description={content.releaseIntro}
          />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {RELEASE_TYPES.map((type) => (
              <li
                key={type}
                className="bg-card shadow-outline flex flex-col gap-1 rounded-xl p-4"
              >
                <span className="font-medium">{boards.releaseTypes[type]}</span>
                <span className="text-muted-foreground text-sm text-pretty">
                  {content.releaseNotes[type]}
                </span>
                <code className="text-muted-foreground mt-2 font-mono text-xs">
                  releaseType: &quot;{type}&quot;
                </code>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="works-with"
          className="mx-auto flex w-full max-w-5xl flex-col gap-8"
        >
          <SectionHeader
            id="works-with"
            title={content.worksTitle}
            description={content.worksIntro}
          />
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {AGENTS.map(({ name, icon: AgentIcon }) => (
              <li
                key={name}
                className="bg-card shadow-outline flex items-center justify-center gap-2.5 rounded-xl px-4 py-5 font-medium"
              >
                <AgentIcon className="size-5" />
                {name}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            <Link to={ROUTES.MOTIONVIDEO_MCP} className={TEXT_LINK}>
              {SITE.NAME} MCP
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
            {/* ROUTES.DOCS_MCP, through the docs' catch-all route. */}
            <Link
              to={ROUTES.DOCS_PAGE}
              params={{ _splat: "mcp" }}
              className={TEXT_LINK}
            >
              {content.setupGuide}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
        </section>

        <section
          aria-labelledby="library"
          className="mx-auto flex w-full max-w-5xl flex-col gap-8"
        >
          <SectionHeader
            id="library"
            title={content.libraryTitle}
            description={content.libraryIntro}
          />
          <dl className="grid gap-3 sm:grid-cols-3">
            {stats.map(([value, label]) => (
              <div
                key={label.value}
                className="bg-card shadow-outline flex flex-col gap-1 rounded-xl p-4"
              >
                <dt className="text-muted-foreground order-2 text-sm">
                  {label}
                </dt>
                <dd className="order-1 font-mono text-2xl font-medium tabular-nums">
                  {number.format(value)}
                </dd>
              </div>
            ))}
          </dl>
          <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {showcase.library.map((video) => (
              <li key={video.slug} className="min-w-0">
                <ProofCard video={video} />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            <Link to={ROUTES.HOME} className={TEXT_LINK}>
              {content.browseGallery}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
            <Link to={ROUTES.MOVES} className={TEXT_LINK}>
              {content.exploreMoves}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
            <Link to={ROUTES.COMPARE} className={TEXT_LINK}>
              {content.compare}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
        </section>

        <section
          aria-labelledby="design-partners"
          className="bg-card shadow-outline mx-auto flex w-full max-w-5xl flex-col items-start gap-6 rounded-2xl p-6 sm:p-8 md:flex-row md:items-center md:justify-between"
        >
          <div className="flex max-w-xl flex-col gap-2">
            <h2
              id="design-partners"
              className="text-2xl font-semibold tracking-tight text-balance"
            >
              {content.teamsTitle}
            </h2>
            <p className="text-muted-foreground text-pretty">
              {content.teamsBody}
            </p>
          </div>
          {/* The contact form takes no subject preset (only `inquiry=removal`). */}
          <Link
            to={ROUTES.CONTACT}
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            {content.talkToUs}
            <ArrowRight aria-hidden="true" />
          </Link>
        </section>

        <section
          aria-labelledby="faq"
          className="mx-auto flex w-full max-w-3xl flex-col gap-6"
        >
          <SectionHeader id="faq" title={content.faq} />
          <Accordion>
            {content.faqs.map((faq) => (
              <AccordionItem
                key={faq.question.value}
                value={faq.question.value}
              >
                {/* Roomier rows here only; the shared trigger keeps its default padding. */}
                {/* oxlint-disable-next-line shadcn/no-restyle */}
                <AccordionTrigger icon="plus" className="py-4">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent>
                  <p className="text-muted-foreground">{faq.answer}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </PageMain>
      <SiteFooter />
    </>
  );
};

export const Route = createFileRoute("/{-$locale}/platform")({
  component: Platform,
  // Out of search until it replaces the home page.
  staticData: { noIndex: true },
  loader: async () => {
    const [landing, showcase, facts] = await Promise.all([
      getLandingData(),
      getPlatformShowcase(),
      getMotionVideoFacts(),
    ]);
    return { ...landing, showcase, facts };
  },
  head: ({ params }) => {
    const content = getIntlayer(
      "platform",
      isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
    );
    return createMetadata({
      title: content.metaTitle,
      description: content.metaDescription,
    });
  },
});

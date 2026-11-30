import { BUSINESS_SEATS, PLAN_PRICE_CENTS } from "@/constants/plans";
import { formatUsd } from "@/constants/pricing";

// Comparison pages (/compare, /compare/$slug): MotionVideo next to other
// motion and launch video references. Every claim about another product is
// something we read on its public pages on `checkedOn`, with the page in the
// row's `sources`; re-check them before changing a figure, and move
// `checkedOn` with it. Like blog posts and changelog entries, this data is
// written in English on every locale; the page chrome is translated.
//
// MotionVideo's side is never typed here: each row names a feature, and the
// text comes from the site's own data (catalog, Moves, templates, plans) at
// request time, so it can't drift from what the site ships.

/** What a MotionVideo cell says, filled from `MotionVideoFacts`. */
export type MotionVideoFeature =
  | "focus"
  | "library"
  | "hosting"
  | "techniques"
  | "prompts"
  | "mcp"
  | "skill"
  | "price"
  | "notOffered";

export interface ComparisonRow {
  feature: string;
  /** What the other product offers, as its public pages put it. */
  them: string;
  us: MotionVideoFeature;
  /** The pages `them` comes from. */
  sources: string[];
}

export interface Competitor {
  slug: string;
  name: string;
  url: string;
  /** ISO date (YYYY-MM-DD) the sources were read. */
  checkedOn: string;
  summary: string;
  rows: ComparisonRow[];
  pickThemIf: string[];
  pickUsIf: string[];
}

/** Counts read from the site's data on the server (compare-functions.ts). */
export interface MotionVideoFacts {
  videos: number;
  promptedVideos: number;
  moves: number;
  moveFamilies: number;
  templates: number;
  /** Launch films, or null while the section is behind its release flag. */
  launchFilms: number | null;
}

const proPrice = PLAN_PRICE_CENTS.pro;
const businessPrice = PLAN_PRICE_CENTS.business;
const usd = (cents: number | undefined) => formatUsd(cents ?? 0);

/** MotionVideo's cell for each feature, from the site's own data. */
export const motionVideoCells = (
  facts: MotionVideoFacts
): Record<MotionVideoFeature, string> => {
  const launch = facts.launchFilms !== null;
  return {
    focus:
      "Motion only: a gallery of motion videos made with AI models, tagged by category, colour, model and the prompt or skill behind them",
    library: `${facts.videos} AI-made motion videos, each credited to its creator; ${facts.promptedVideos} with the original prompt that made them`,
    hosting:
      "Each video plays on its own page, credited and linked to its creator",
    techniques: `${facts.moves} named Moves, motion design techniques in ${facts.moveFamilies} families, from easing to kinetic type and camera moves`,
    prompts: launch
      ? `Gallery prompts are free. Pro adds every Move's copy-ready prompt, ${facts.templates} prompt templates with a customizer, and scene and full-film prompts for ${facts.launchFilms} launch films`
      : `Gallery prompts are free. Pro adds every Move's copy-ready prompt and ${facts.templates} prompt templates with a customizer`,
    mcp: launch
      ? "Open-source MCP server (MIT): the catalog tools work without signing in; Pro adds Moves search, Move prompts and launch scene prompts"
      : "Open-source MCP server (MIT): the catalog tools work without signing in; Pro adds Moves search and Move prompts",
    skill:
      "Pro agent skill: teaches your coding agent motion design, then renders with Remotion, HyperFrames, Editframe or fframes",
    price: `Gallery, gallery prompts and the catalog MCP are free. Pro is ${usd(proPrice.monthly)} a month, ${usd(proPrice.annual)} a year or ${usd(proPrice.lifetime)} once; Business is ${usd(businessPrice.monthly)} a month or ${usd(businessPrice.annual)} a year for ${BUSINESS_SEATS} seats`,
    notOffered: "Not offered",
  };
};

const CHECKED_ON = "2026-11-29";

const LAUNCHSCENE = {
  home: "https://launchscene.app/",
  mcp: "https://launchscene.app/mcp",
  pricing: "https://launchscene.app/pricing",
};

const REFS = {
  home: "https://refs.video/",
  mcp: "https://refs.video/connect",
  pricing: "https://refs.video/pricing",
};

const SERENA = {
  home: "https://serenatan.org/launchvideo/",
  agent: "https://serenatan.org/launchvideo/agent/SKILL.md",
};

const POSTS = {
  about: "https://posts.design/about",
  agents: "https://posts.design/llms.txt",
  home: "https://posts.design/",
  mcp: "https://posts.design/mcp",
  pricing: "https://posts.design/pricing",
};

const FLOWJAM = {
  home: "https://www.flowjam.com/",
  library: "https://www.flowjam.com/launch-videos",
};

const RECENT = {
  home: "https://recent.design/",
  info: "https://recent.design/info",
  launchVideos: "https://recent.design/launch-videos",
};

const VIBRANT = {
  agents: "https://vibrant.design/llms.txt",
  home: "https://vibrant.design/",
  launchVideos: "https://vibrant.design/launch-videos",
  pricing: "https://vibrant.design/pricing",
};

// STEALSHOT (stealshot.com) is left out: its pages answered every check on
// 2026-11-29 with a bot challenge, so nothing about it could be verified.
export const COMPETITORS: readonly Competitor[] = [
  {
    slug: "launchscene",
    name: "Launchscene",
    url: LAUNCHSCENE.home,
    checkedOn: CHECKED_ON,
    summary:
      "Launchscene breaks real tech launch videos into annotated scenes and serves them to agents over an MCP. MotionVideo collects AI-made motion videos with the prompts behind them, plus a library of named motion techniques.",
    rows: [
      {
        feature: "Focus",
        them: "Product launch videos from tech brands, broken down scene by scene",
        us: "focus",
        sources: [LAUNCHSCENE.home],
      },
      {
        feature: "Library",
        them: "7,602 launches from 2,911 brands, cut into 232,420 annotated scenes",
        us: "library",
        sources: [LAUNCHSCENE.home],
      },
      {
        feature: "Techniques",
        them: "Scenes tagged with ten techniques, from kinetic type and 3D mockup to light sweep, plus role, tone and intent",
        us: "techniques",
        sources: [LAUNCHSCENE.home],
      },
      {
        feature: "Prompts and code",
        them: "Copy a breakdown as JSON; Pro adds starter code for Remotion or HyperFrames from any scene, through the MCP",
        us: "prompts",
        sources: [LAUNCHSCENE.home, LAUNCHSCENE.pricing],
      },
      {
        feature: "MCP for agents",
        them: "48 tools and 6 guided prompts; free with an account while in beta, part of Pro after",
        us: "mcp",
        sources: [LAUNCHSCENE.mcp, LAUNCHSCENE.pricing],
      },
      {
        feature: "Agent skills",
        them: "Three free Claude Code skills (references, reference brief, timing check) that call the MCP",
        us: "skill",
        sources: [LAUNCHSCENE.mcp],
      },
      {
        feature: "Price",
        them: "Free to read. Pro opens soon at €19 a month; Founder is €79 a year for the first 200 subscribers. Prices include VAT",
        us: "price",
        sources: [LAUNCHSCENE.pricing],
      },
    ],
    pickThemIf: [
      "you want to study real launch films from tech brands, scene by scene",
      "you want sound broken down too: tempo, beats, voice-over and sound effects",
      "you want your agent to plan a launch film from measured scene references",
    ],
    pickUsIf: [
      "you want motion videos made with AI, each with the prompt that made it",
      "you want named motion techniques with prompts your agent can apply",
      "you want catalog search in your agent without signing in",
      "you want a skill that has your coding agent build and render the motion itself",
    ],
  },
  {
    slug: "refs",
    name: "Refs",
    url: REFS.home,
    checkedOn: CHECKED_ON,
    summary:
      "Refs measures launch films shot by shot into blueprints and recipes, and its MCP plans and checks films from them. MotionVideo collects AI-made motion videos with their prompts, plus named motion techniques and a free catalog MCP.",
    rows: [
      {
        feature: "Focus",
        them: "Launch videos and demos, taken apart shot by shot",
        us: "focus",
        sources: [REFS.home],
      },
      {
        feature: "Library",
        them: "6,173 launch films and 124,422 measured shots on its MCP page; the homepage says 4,000+",
        us: "library",
        sources: [REFS.mcp, REFS.home],
      },
      {
        feature: "Video hosting",
        them: "Does not host videos: every film plays from its original post",
        us: "hosting",
        sources: [REFS.home],
      },
      {
        feature: "Breakdowns and prompts",
        them: "A 15-plate blueprint per film (hook, beats, shots, type, colour, sound, script) and a prompt recipe; all plates and recipes on Pro",
        us: "prompts",
        sources: [REFS.home],
      },
      {
        feature: "MCP for agents",
        them: "16 tools; search is free with an account (200 a day); blueprints, film plans and render checks spend Pro credits, 3,000 a month",
        us: "mcp",
        sources: [REFS.mcp],
      },
      {
        feature: "House style from a brand",
        them: "Brandprint on Pro: give it a brand's X handle and it writes a brand kit of rules; 3 brands a month",
        us: "notOffered",
        sources: [REFS.home, REFS.mcp],
      },
      {
        feature: "Price",
        them: "Free account for 100 hand-picked films. Library $6 a month or $48 a year; Pro $16 a month or $120 a year",
        us: "price",
        sources: [REFS.pricing],
      },
    ],
    pickThemIf: [
      "you want a large archive of real launch films measured shot by shot",
      "you want a house style built from a brand's own launch films",
      "you want your agent to plan films and check renders against references",
    ],
    pickUsIf: [
      "you want motion videos made with AI, each with the prompt that made it",
      "you want named motion techniques with prompts your agent can apply",
      "you want catalog search in your agent without signing in",
      "you want a skill that has your coding agent build and render the motion itself",
    ],
  },
  {
    slug: "serena-launch",
    name: "Serena Launch",
    url: SERENA.home,
    checkedOn: CHECKED_ON,
    summary:
      "Serena Launch is a hand-curated set of launch videos and ads with their impressions and likes, served to agents over an MCP. MotionVideo collects AI-made motion videos with their prompts, plus named motion techniques.",
    rows: [
      {
        feature: "Focus",
        them: "Launch-video references and ads, curated by Serena Tan and updated daily",
        us: "focus",
        sources: [SERENA.home],
      },
      {
        feature: "Library",
        them: "101 videos, with impressions, likes and launch date on each",
        us: "library",
        sources: [SERENA.home],
      },
      {
        feature: "Made with it",
        them: "Shows a remake made with its references: one prompt, 1 hr 14 mins, Opus 5.5",
        us: "prompts",
        sources: [SERENA.home],
      },
      {
        feature: "MCP for agents",
        them: "MCP server with browser sign-in; its setup guide asks agents to use the live MCP rather than a downloadable skill",
        us: "mcp",
        sources: [SERENA.home, SERENA.agent],
      },
      {
        feature: "Techniques",
        them: "No technique library listed on the pages checked",
        us: "techniques",
        sources: [SERENA.home],
      },
      {
        feature: "Price",
        them: "No plans or prices listed on the pages checked",
        us: "price",
        sources: [SERENA.home],
      },
    ],
    pickThemIf: [
      "you want real launch videos and ads ranked by impressions",
      "you want a small set, curated by hand and updated daily",
    ],
    pickUsIf: [
      "you want motion design, made with AI, with the prompt behind each video",
      "you want named motion techniques with prompts your agent can apply",
      "you want a skill that has your coding agent build and render the motion itself",
    ],
  },
  {
    slug: "posts-design",
    name: "posts.design",
    url: POSTS.home,
    checkedOn: CHECKED_ON,
    summary:
      "posts.design is a hand-picked gallery of real social posts from brands, from launch videos to carousels, OG images and X headers, with an MCP for members. MotionVideo is motion only: AI-made motion videos with their prompts and named motion techniques.",
    rows: [
      {
        feature: "Focus",
        them: "Real social posts from brands: launches, feature updates, carousels, OG images and X headers, as video or stills",
        us: "focus",
        sources: [POSTS.home, POSTS.about],
      },
      {
        feature: "Library",
        them: "4,900+ posts from 1,200+ brands, plus 1,000+ OG images and 800+ X headers, updated daily; each names its brand and creator",
        us: "library",
        sources: [POSTS.about],
      },
      {
        feature: "Breakdowns and prompts",
        them: "Pro adds video breakdowns, scenes, frames and launch playbooks for your agent; 12 open-source agent skills on every plan",
        us: "prompts",
        sources: [POSTS.pricing, POSTS.agents],
      },
      {
        feature: "MCP for agents",
        them: "OAuth sign-in with a free account: 100 credits a month; Pro 1,000",
        us: "mcp",
        sources: [POSTS.mcp],
      },
      {
        feature: "Price",
        them: "Free plan. Pro $12 a month billed quarterly or $99 a year; Team from $10.33 a seat a month, billed yearly",
        us: "price",
        sources: [POSTS.pricing],
      },
    ],
    pickThemIf: [
      "you design social posts, carousels, OG images or X headers",
      "you want what brands actually posted, ranked by recorded views",
      "you want shared collections for a team",
    ],
    pickUsIf: [
      "you want motion only, with the prompt behind each video",
      "you want named motion techniques with prompts your agent can apply",
      "you want catalog search in your agent without signing in",
    ],
  },
  {
    slug: "flowjam",
    name: "Flowjam",
    url: FLOWJAM.home,
    checkedOn: CHECKED_ON,
    summary:
      "Flowjam is a London studio that makes launch videos for AI startups, with a free library of launch videos. MotionVideo gives you and your AI agent the references, prompts and skills to make motion yourself.",
    rows: [
      {
        feature: "What it is",
        them: "A London studio making launch videos for AI startups",
        us: "focus",
        sources: [FLOWJAM.home],
      },
      {
        feature: "Library",
        them: "A free library of 42 launch videos, 12 made by Flowjam, with nothing to sign up for",
        us: "library",
        sources: [FLOWJAM.library],
      },
      {
        feature: "Agent access",
        them: "No MCP or agent tools listed on the pages checked",
        us: "mcp",
        sources: [FLOWJAM.home, FLOWJAM.library],
      },
      {
        feature: "Distribution",
        them: "Optional launch distribution, paid to the creators who post your launch",
        us: "notOffered",
        sources: [FLOWJAM.home],
      },
      {
        feature: "Price",
        them: "A founder-led launch video is $15,000 without distribution, 4 slots a month; faster delivery and YC plans on request",
        us: "price",
        sources: [FLOWJAM.home],
      },
    ],
    pickThemIf: [
      "you want a studio to write and produce your launch film for you",
      "you want your launch posted by creators as part of the package",
    ],
    pickUsIf: [
      "you want to make motion yourself, or have your AI agent make it",
      "you want prompts and techniques you can reuse on every release",
      "you want a monthly or one-time price instead of a project fee",
    ],
  },
  {
    slug: "recent-design",
    name: "Recent",
    url: RECENT.home,
    checkedOn: CHECKED_ON,
    summary:
      "Recent is a curated feed of design, websites and digital products, with a launch video section. MotionVideo is motion only, with the prompt behind each video, named motion techniques and agent tools.",
    rows: [
      {
        feature: "Focus",
        them: "A curated feed of design, websites and digital products; it takes the place of the Godly website gallery",
        us: "focus",
        sources: [RECENT.info],
      },
      {
        feature: "Sections",
        them: "Launch videos (product launches, trailers and announcement films), websites, app icons, App Store screenshots, OG images, tools and skills",
        us: "techniques",
        sources: [RECENT.home, RECENT.launchVideos],
      },
      {
        feature: "Sources",
        them: "Started in 2023 with design posted on X; since 2026 also Instagram, websites and tools",
        us: "library",
        sources: [RECENT.info],
      },
      {
        feature: "Agent access",
        them: "No MCP or agent tools listed on the pages checked",
        us: "mcp",
        sources: [RECENT.home, RECENT.info],
      },
      {
        feature: "Price",
        them: "No plans listed on the pages checked; the feed carries sponsored placements",
        us: "price",
        sources: [RECENT.home],
      },
    ],
    pickThemIf: [
      "you want broad design inspiration, not only motion",
      "you want websites, app icons and screenshots next to launch videos",
    ],
    pickUsIf: [
      "you want motion only, with the prompt behind each video",
      "you want named motion techniques with prompts your agent can apply",
      "you want your agent to search the catalog over MCP",
    ],
  },
  {
    slug: "vibrant-design",
    name: "Vibrant Design",
    url: VIBRANT.home,
    checkedOn: CHECKED_ON,
    summary:
      "Vibrant Design curates website, section, launch video and UI inspiration, and turns moodboards into build notes and DESIGN.md files for coding agents. MotionVideo is motion only: AI-made motion videos with their prompts, named motion techniques and a motion skill.",
    rows: [
      {
        feature: "Focus",
        them: "Curated websites, page sections, launch videos and UI shots",
        us: "focus",
        sources: [VIBRANT.home, VIBRANT.agents],
      },
      {
        feature: "Launch videos",
        them: "Product launch and announcement videos from X",
        us: "library",
        sources: [VIBRANT.launchVideos],
      },
      {
        feature: "For your agent",
        them: "AI reads each design on a moodboard (colours, fonts, spacing, layout) and writes build notes and a DESIGN.md",
        us: "skill",
        sources: [VIBRANT.agents, VIBRANT.pricing],
      },
      {
        feature: "MCP for agents",
        them: "Reads your moodboards, build notes and DESIGN.md from Claude Code, Codex, Cursor or any MCP client; on every paid plan",
        us: "mcp",
        sources: [VIBRANT.agents, VIBRANT.pricing],
      },
      {
        feature: "Price",
        them: "Browsing and saving are free. Starter $9, Pro $20, Studio $79 a month, billed yearly, with AI credits",
        us: "price",
        sources: [VIBRANT.pricing],
      },
    ],
    pickThemIf: [
      "you build websites and UI and want moodboards turned into DESIGN.md",
      "you want section-level inspiration: heroes, pricing, footers and more",
    ],
    pickUsIf: [
      "you make motion videos and want the prompt behind each example",
      "you want named motion techniques with prompts your agent can apply",
      "you want a skill that has your coding agent build and render the motion itself",
    ],
  },
];

export const findCompetitor = (slug: string | undefined) =>
  COMPETITORS.find((competitor) => competitor.slug === slug);

/** A competitor's sources, each once, in the order the rows cite them. */
export const competitorSources = (competitor: Competitor): string[] => [
  ...new Set(competitor.rows.flatMap((row) => row.sources)),
];

/** A `checkedOn` date as the page's locale writes it, in UTC. */
export const formatCheckedOn = (date: string, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

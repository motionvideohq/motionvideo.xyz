// Brand ingest: reads a product's name, promise, logo, palette and fonts out
// of its homepage HTML and stylesheets. Pure string parsing, no I/O: the
// server (src/server/brand-scan.ts) fetches, this file reads, and the tests
// (tests/brand-extract.test.ts) import it directly, so it must not use `@/`
// aliases. Everything parsed here is untrusted: values are trimmed, capped,
// and URLs resolved and limited to http(s) before they leave this file.

import { z } from "zod";

import { hexDistance, oklabToRgb, rgbToHex, rgbToOklab } from "./color.ts";
import type { Rgb } from "./color.ts";

export const PALETTE_ROLES = [
  "background",
  "foreground",
  "primary",
  "accent",
  "muted",
  "border",
] as const;
export type PaletteRole = (typeof PALETTE_ROLES)[number];
/** Each role as `#rrggbb`. */
export type BrandPalette = Record<PaletteRole, string>;

export const FONT_ROLES = ["heading", "body", "mono"] as const;
export type FontRole = (typeof FONT_ROLES)[number];
/** Each role as a font family name; empty when none was found. */
export type BrandFonts = Record<FontRole, string>;

/** One extracted value, where it came from, and how sure we are (0–1). */
export interface FieldGuess {
  value: string;
  source: string;
  confidence: number;
}

export const LOGO_KINDS = [
  "inline-svg",
  "header-img",
  "json-ld",
  "apple-touch-icon",
  "icon",
  "mask-icon",
  "og-image",
  "favicon",
] as const;
export type LogoKind = (typeof LOGO_KINDS)[number];

export interface LogoCandidate {
  /** An http(s) URL, or a `data:image/svg+xml` URL for inline SVG. */
  url: string;
  kind: LogoKind;
  /** 0–100; the highest is the default logo. */
  score: number;
}

export interface BrandExtraction {
  /** The page that was read, after redirects. */
  url: string;
  domain: string;
  name: FieldGuess;
  promise: FieldGuess;
  /** The best logo candidate's URL; empty when none was found. */
  logo: FieldGuess;
  logos: LogoCandidate[];
  palette: Record<PaletteRole, FieldGuess>;
  /** The palette, then the other colours in the page's CSS by use. */
  swatches: string[];
  fonts: Record<FontRole, FieldGuess>;
  /** Every non-system font family seen, most used first. */
  fontCandidates: string[];
  /** Stylesheets that were read (linked, same site). */
  stylesheets: string[];
}

// Caps on what any one field may carry out of a page.
const NAME_MAX = 80;
const PROMISE_MAX = 240;
const FONT_MAX = 80;
const URL_MAX = 2048;
const INLINE_SVG_MAX = 20_000;
const LOGO_CANDIDATES_MAX = 12;
const LOGO_IMAGES_MAX = 4;
const INLINE_SVGS_MAX = 4;
const SWATCHES_MAX = 12;
const FONT_CANDIDATES_MAX = 12;
const STYLESHEETS_MAX = 3;
const JSON_LD_NODES_MAX = 20;

const NONE: FieldGuess = { value: "", source: "none", confidence: 0 };

/** A guess, when there is a value to make one from. */
const guessOf = (
  value: string | undefined,
  source: string,
  confidence: number
): FieldGuess | undefined =>
  value ? { value, source, confidence } : undefined;

// ---------------------------------------------------------------------------
// Text helpers

const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
  ["mdash", "—"],
  ["ndash", "–"],
  ["middot", "·"],
  ["hellip", "…"],
  ["rsquo", "’"],
  ["lsquo", "‘"],
  ["rdquo", "”"],
  ["ldquo", "“"],
]);

const decodeEntities = (text: string) =>
  text.replaceAll(
    /&(?<entity>#x[\da-f]+|#\d+|[a-z]+);/giu,
    (match, entity: string) => {
      if (entity.startsWith("#")) {
        const code = /^#x/iu.test(entity)
          ? Number.parseInt(entity.slice(2), 16)
          : Number(entity.slice(1));
        return code > 0 && code < 0x11_00_00 ? String.fromCodePoint(code) : "";
      }
      return ENTITIES.get(entity.toLowerCase()) ?? match;
    }
  );

/** Collapses whitespace, drops control characters, and caps the length. */
export const cleanText = (text: string, max: number) => {
  const clean = decodeEntities(text)
    // oxlint-disable-next-line no-control-regex -- stripping them is the point
    .replaceAll(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E]/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();
  if (clean.length <= max) {
    return clean;
  }
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

/** An absolute http(s) URL, or undefined for anything else. */
export const resolveUrl = (value: string, base: string): string | undefined => {
  const raw = decodeEntities(value).trim();
  if (!raw || raw.length > URL_MAX || !URL.canParse(raw, base)) {
    return;
  }
  const url = new URL(raw, base);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return;
  }
  url.hash = "";
  return url.href;
};

// ---------------------------------------------------------------------------
// Input and host checks (pure; the server also resolves DNS)

const parseIpv4 = (host: string): number[] | undefined => {
  const parts = host.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/u.test(part))) {
    return;
  }
  const bytes = parts.map(Number);
  return bytes.every((byte) => byte <= 255) ? bytes : undefined;
};

const isPrivateIpv4 = ([a, b]: number[]) =>
  a === 0 ||
  a === 10 ||
  a === 127 ||
  (a === 100 && b >= 64 && b <= 127) ||
  (a === 169 && b === 254) ||
  (a === 172 && b >= 16 && b <= 31) ||
  (a === 192 && b === 168) ||
  (a === 192 && b === 0) ||
  (a === 198 && (b === 18 || b === 19)) ||
  a >= 224;

/** IPv4 inside IPv6 (`::ffff:10.0.0.1`, `::ffff:a00:1`); undefined if not. */
const embeddedIpv4 = (ip: string) => {
  const dotted = /^::(?:ffff:)?(?:0:)?(?<v4>\d+\.\d+\.\d+\.\d+)$/u.exec(ip)
    ?.groups?.v4;
  if (dotted) {
    return parseIpv4(dotted) ?? [0];
  }
  const hex = /^::ffff:(?<high>[\da-f]{1,4}):(?<low>[\da-f]{1,4})$/u.exec(
    ip
  )?.groups;
  if (!hex?.high || !hex.low) {
    return;
  }
  const high = Number.parseInt(hex.high, 16);
  const low = Number.parseInt(hex.low, 16);
  return [Math.floor(high / 256), high % 256, Math.floor(low / 256), low % 256];
};

/**
 * Whether an IP address (v4 or v6, brackets optional) is loopback, private,
 * link-local, carrier-grade NAT, multicast, reserved, or otherwise not a
 * public internet address. Unparseable input counts as private.
 */
export const isPrivateIp = (address: string): boolean => {
  const ip = address.replaceAll(/^\[|\]$/gu, "").toLowerCase();
  const v4 = parseIpv4(ip);
  if (v4) {
    return isPrivateIpv4(v4);
  }
  if (!ip.includes(":")) {
    return true;
  }
  const embedded = embeddedIpv4(ip);
  if (embedded) {
    return isPrivateIpv4(embedded);
  }
  const first = Number.parseInt(ip.split(":")[0] || "0", 16);
  return (
    // Only global unicast (2000::/3) is public: this rules out ::, ::1, ULA
    // fc00::/7, link-local fe80::/10, multicast ff00::/8 and the rest.
    first < 0x20_00 ||
    first > 0x3f_ff ||
    // Documentation 2001:db8::/32 and the Teredo / 6to4 relays.
    ip.startsWith("2001:db8:") ||
    ip.startsWith("2001:0:") ||
    ip.startsWith("2002:")
  );
};

const BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".intranet",
  ".lan",
  ".home",
  ".corp",
  ".arpa",
  ".test",
  ".invalid",
  ".example",
];

/**
 * Hostnames never read: IP literals in private ranges, single-label names
 * (`localhost`, `intranet`), numeric shorthands, and reserved or internal
 * suffixes. Public IP literals are allowed; the server still resolves names.
 */
export const isBlockedHostname = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  if (host.startsWith("[") || parseIpv4(host)) {
    return isPrivateIp(host);
  }
  // Numeric last labels (2130706433, 0x7f.1) are IP shorthands.
  if (/(?:^|\.)(?:0x[\da-f]*|\d+)$/iu.test(host) || !host.includes(".")) {
    return true;
  }
  return BLOCKED_SUFFIXES.some(
    (suffix) => host.endsWith(suffix) || host === suffix.slice(1)
  );
};

/**
 * What the user typed (`linear.app`, `https://vercel.com/home`) as the URL to
 * read; undefined when it's not a public http(s) address on a default port.
 */
export const normalizeBrandInput = (input: string): URL | undefined => {
  const raw = input.trim();
  if (!raw || raw.length > 500 || /\s/u.test(raw)) {
    return;
  }
  const withScheme = /^[a-z][\d+.a-z-]*:/iu.test(raw) ? raw : `https://${raw}`;
  if (!URL.canParse(withScheme)) {
    return;
  }
  const url = new URL(withScheme);
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    (url.port !== "" && url.port !== "80" && url.port !== "443") ||
    isBlockedHostname(url.hostname)
  ) {
    return;
  }
  url.hash = "";
  return url;
};

/** `www.linear.app` → `linear.app`. */
export const brandDomain = (url: URL) =>
  url.hostname.toLowerCase().replace(/^www\./u, "");

// Second-level labels under two-letter country domains (`co.uk`, `com.au`).
const SECOND_LEVEL = new Set([
  "ac",
  "co",
  "com",
  "edu",
  "go",
  "gov",
  "ne",
  "net",
  "or",
  "org",
]);

/**
 * The registrable part of a hostname, roughly: the last two labels, or three
 * under suffixes such as `co.uk`. Same-site CSS includes asset subdomains
 * (`static.linear.app`); other sites' stylesheets are never fetched.
 */
export const siteOf = (hostname: string) => {
  const labels = hostname.toLowerCase().replace(/\.$/u, "").split(".");
  const [second = "", top = ""] = labels.slice(-2);
  const keep =
    labels.length > 2 && top.length === 2 && SECOND_LEVEL.has(second) ? 3 : 2;
  return labels.slice(-keep).join(".");
};

// ---------------------------------------------------------------------------
// Colours

const NAMED_COLORS = new Map([
  ["black", "#000000"],
  ["white", "#ffffff"],
  ["red", "#ff0000"],
  ["green", "#008000"],
  ["blue", "#0000ff"],
  ["yellow", "#ffff00"],
  ["orange", "#ffa500"],
  ["purple", "#800080"],
  ["gray", "#808080"],
  ["grey", "#808080"],
  ["silver", "#c0c0c0"],
  ["navy", "#000080"],
  ["teal", "#008080"],
  ["maroon", "#800000"],
  ["fuchsia", "#ff00ff"],
  ["aqua", "#00ffff"],
  ["lime", "#00ff00"],
  ["olive", "#808000"],
  ["whitesmoke", "#f5f5f5"],
  ["gainsboro", "#dcdcdc"],
  ["rebeccapurple", "#663399"],
]);

const toHex = (rgb: Rgb) => `#${rgbToHex(rgb)}`;

/** A CSS number with its unit dropped (`50%`, `120deg`); NaN for keywords. */
const numberOf = (value: string) =>
  Number(value.trim().replace(/(?:%|deg|turn|rad)$/u, ""));

/** A channel; percentages are scaled to `scale`. */
const channel = (value: string, scale: number) =>
  value.trim().endsWith("%")
    ? (numberOf(value) / 100) * scale
    : numberOf(value);

const splitArgs = (inner: string) => {
  const [main, alpha] = inner.split("/");
  const parts = main.replaceAll(",", " ").trim().split(/\s+/u).filter(Boolean);
  if (alpha === undefined && parts.length === 4) {
    return { parts: parts.slice(0, 3), alpha: parts[3] };
  }
  return { parts, alpha };
};

const hueOf = (value: string) => {
  const number = numberOf(value);
  if (value.endsWith("turn")) {
    return number * 360;
  }
  if (value.endsWith("rad")) {
    return (number * 180) / Math.PI;
  }
  return number;
};

const hslToRgb = (h: number, s: number, l: number): Rgb => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
};

/** Whether an alpha this low reads as no colour at all. */
const FAINT = 0.35;

const parseHexColor = (hex: string): string | undefined => {
  if (!/^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/u.test(hex)) {
    return;
  }
  const full =
    hex.length <= 4 ? [...hex].map((digit) => digit + digit).join("") : hex;
  if (full.length === 8 && Number.parseInt(full.slice(6), 16) / 255 < FAINT) {
    return;
  }
  return `#${full.slice(0, 6)}`;
};

const colorFunction = (
  name: string,
  [first, second, third]: string[]
): string | undefined => {
  switch (name) {
    case "rgb":
    case "rgba": {
      return toHex([
        channel(first, 255),
        channel(second, 255),
        channel(third, 255),
      ]);
    }
    case "hsl":
    case "hsla": {
      return toHex(
        hslToRgb(hueOf(first), numberOf(second) / 100, numberOf(third) / 100)
      );
    }
    case "oklch": {
      const c = channel(second, 0.4);
      const h = (hueOf(third) * Math.PI) / 180;
      return toHex(
        oklabToRgb([channel(first, 1), c * Math.cos(h), c * Math.sin(h)])
      );
    }
    case "oklab": {
      return toHex(
        oklabToRgb([
          channel(first, 1),
          channel(second, 0.4),
          channel(third, 0.4),
        ])
      );
    }
    default: {
      break;
    }
  }
};

/**
 * A CSS colour as `#rrggbb`; undefined for anything that isn't a solid
 * colour (keywords, gradients, `var()`, mostly transparent colours).
 */
export const parseColor = (input: string): string | undefined => {
  const value = input.trim().toLowerCase();
  if (value.startsWith("#")) {
    return parseHexColor(value.slice(1));
  }
  const named = NAMED_COLORS.get(value);
  if (named) {
    return named;
  }
  const fn = /^(?<name>[a-z]+)\((?<args>[^()]*)\)$/u.exec(value)?.groups;
  if (!fn?.name || fn.args === undefined) {
    return;
  }
  const { parts, alpha } = splitArgs(fn.args);
  if (
    parts.length !== 3 ||
    (alpha !== undefined && alpha.trim() !== "" && channel(alpha, 1) < FAINT) ||
    parts.some((part) => Number.isNaN(numberOf(part)))
  ) {
    return;
  }
  return colorFunction(fn.name, parts);
};

/** Bare HSL channels, as shadcn-style themes store them: `222.2 47.4% 11.2%`. */
const parseHslChannels = (value: string) => {
  const hsl = /^(?<h>-?[\d.]+)(?:deg)?\s+(?<s>[\d.]+)%\s+(?<l>[\d.]+)%$/u.exec(
    value.trim()
  )?.groups;
  return hsl?.h && hsl.s && hsl.l
    ? toHex(hslToRgb(Number(hsl.h), Number(hsl.s) / 100, Number(hsl.l) / 100))
    : undefined;
};

const COLOR_TOKEN =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\([^()]*\)|\b(?:black|white)\b/giu;

/** Every solid colour written in a CSS value, in order. */
const colorsIn = (value: string) =>
  [...value.matchAll(COLOR_TOKEN)].flatMap((match) => {
    const color = parseColor(match[0]);
    return color ? [color] : [];
  });

const oklabOf = (hex: string) =>
  rgbToOklab([
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ]);

/** Whether a colour reads as a hue rather than a grey. */
const isChromatic = (hex: string) => {
  const [l, a, b] = oklabOf(hex);
  return Math.hypot(a, b) > 0.05 && l > 0.25 && l < 0.97;
};

const relativeLuminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio, 1–21. */
export const contrastRatio = (x: string, y: string) => {
  const [hi, lo] = [relativeLuminance(x), relativeLuminance(y)].toSorted(
    (a, b) => b - a
  );
  return (hi + 0.05) / (lo + 0.05);
};

const mix = (x: string, y: string, amount: number) => {
  const a = oklabOf(x);
  const b = oklabOf(y);
  return toHex(
    oklabToRgb([
      a[0] + (b[0] - a[0]) * amount,
      a[1] + (b[1] - a[1]) * amount,
      a[2] + (b[2] - a[2]) * amount,
    ])
  );
};

/** Near-identical colours (one shade apart) count as one. */
const SAME_COLOR = 0.03;

const isSameColor = (x: string, y: string) =>
  hexDistance(x.slice(1), y.slice(1)) < SAME_COLOR;

/** Whether `hex` is clearly a different colour from every one of `others`. */
const isDistinct = (hex: string, ...others: string[]) =>
  others.every(
    (other) => hexDistance(hex.slice(1), other.slice(1)) >= SAME_COLOR * 2
  );

// ---------------------------------------------------------------------------
// CSS

interface Declaration {
  property: string;
  value: string;
}

/** What one or more stylesheets say about the brand. */
export interface CssFacts {
  /** Custom properties, first declaration wins (`:root` before others). */
  vars: Map<string, string>;
  /** Custom properties whose value came from a plain `:root`/`html`/`body`. */
  rootVars: Set<string>;
  /** Colour and font declarations on `html`, `body` and `:root`. */
  root: Declaration[];
  /** `font-family` on headings (`h1`–`h3`, `.title`, `.heading`, …). */
  headingFonts: string[];
  /** Colour use, per role of the property that used it. */
  backgroundColors: Map<string, number>;
  textColors: Map<string, number>;
  borderColors: Map<string, number>;
  /** Colours on buttons, links and other calls to action. */
  actionColors: Map<string, number>;
  /** First family of every `font-family` stack, with use counts. */
  families: Map<string, number>;
  fontFaces: string[];
  /** `@import` URLs as written (resolve them against the stylesheet). */
  imports: string[];
}

const emptyCssFacts = (): CssFacts => ({
  vars: new Map(),
  rootVars: new Set(),
  root: [],
  headingFonts: [],
  backgroundColors: new Map(),
  textColors: new Map(),
  borderColors: new Map(),
  actionColors: new Map(),
  families: new Map(),
  fontFaces: [],
  imports: [],
});

const bump = (map: Map<string, number>, key: string, by = 1) => {
  map.set(key, (map.get(key) ?? 0) + by);
};

/** Splits on `separator` outside parentheses and quotes. */
const splitTopLevel = (text: string, separator: string) => {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === quote && text[index - 1] !== "\\") {
        quote = "";
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth = Math.max(0, depth - 1);
    } else if (char === separator && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
};

/** The index of the `}` closing the block opened just before `from`. */
const blockEnd = (css: string, from: number) => {
  let depth = 1;
  let quote = "";
  for (let index = from; index < css.length; index += 1) {
    const char = css[index];
    if (quote) {
      if (char === quote && css[index - 1] !== "\\") {
        quote = "";
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return css.length;
};

const parseDeclarations = (block: string): Declaration[] =>
  splitTopLevel(block, ";").flatMap((part) => {
    const colon = part.indexOf(":");
    if (colon <= 0) {
      return [];
    }
    const name = part.slice(0, colon).trim();
    const value = part
      .slice(colon + 1)
      .replace(/!important\s*$/iu, "")
      .trim();
    if (!name || !value) {
      return [];
    }
    // Custom property names are case-sensitive; the others are not.
    return [
      { property: name.startsWith("--") ? name : name.toLowerCase(), value },
    ];
  });

const ROOT_SELECTOR = /^(?::root|html|body|:host)(?:\[[^\]]*\]|\.[\w-]+)?$/iu;
const PLAIN_ROOT_SELECTOR = /^(?::root|html|body|:host)$/iu;
const ROOT_PROPERTY = /^(?:background(?:-color)?|color|font-family|font)$/u;
const HEADING_SELECTOR =
  /(?:^|[\s>+~,])h[1-3]\b|[.#-](?:heading|headline|title|display)\b/iu;
const ACTION_SELECTOR =
  /\b(?:button|btn|cta|primary|link)\b|(?:^|\s)a(?::|$)/iu;

const unquote = (value: string) =>
  value
    .trim()
    .replace(/^(?<quote>["'])(?<inner>.*)\k<quote>$/u, "$<inner>")
    .trim();

const firstFamily = (value: string) =>
  unquote(splitTopLevel(value, ",")[0] ?? "");

const recordVar = (facts: CssFacts, decl: Declaration, plainRoot: boolean) => {
  // Plain `:root` wins over themed variants (`:root.dark`), which in turn
  // win over component-scoped values.
  if (
    !facts.vars.has(decl.property) ||
    (plainRoot && !facts.rootVars.has(decl.property))
  ) {
    facts.vars.set(decl.property, decl.value);
    if (plainRoot) {
      facts.rootVars.add(decl.property);
    }
  }
};

/** The colour-use map a property feeds, if it says anything about colour. */
const colorUseOf = (
  facts: CssFacts,
  property: string
): Map<string, number> | undefined => {
  if (property === "background" || property === "background-color") {
    return facts.backgroundColors;
  }
  if (property === "color" || property === "fill") {
    return facts.textColors;
  }
  if (property.startsWith("border") || property === "outline-color") {
    return facts.borderColors;
  }
};

const recordColors = (facts: CssFacts, decl: Declaration, action: boolean) => {
  const use = colorUseOf(facts, decl.property);
  if (!use) {
    return;
  }
  for (const color of colorsIn(decl.value)) {
    bump(use, color);
    if (action && use !== facts.borderColors) {
      bump(facts.actionColors, color);
    }
  }
};

const recordRule = (
  facts: CssFacts,
  selector: string,
  decls: Declaration[]
) => {
  const selectors = splitTopLevel(selector, ",").map((part) => part.trim());
  const root = selectors.some((part) => ROOT_SELECTOR.test(part));
  const plainRoot = selectors.some((part) => PLAIN_ROOT_SELECTOR.test(part));
  const heading = HEADING_SELECTOR.test(selector);
  const action = ACTION_SELECTOR.test(selector);
  for (const decl of decls) {
    if (decl.property.startsWith("--")) {
      recordVar(facts, decl, plainRoot);
    } else if (decl.property === "font-family") {
      if (root) {
        facts.root.push(decl);
      }
      if (heading) {
        facts.headingFonts.push(decl.value);
      }
      const family = firstFamily(decl.value);
      if (family) {
        bump(facts.families, family);
      }
    } else {
      if (root && ROOT_PROPERTY.test(decl.property)) {
        facts.root.push(decl);
      }
      recordColors(facts, decl, action);
    }
  }
};

const GROUPING_AT_RULES =
  /^@(?:media|supports|layer|container|document|scope)\b/iu;
const IMPORT_RULE = /^@import\s+(?:url\(\s*)?["']?(?<url>[^"')\s]+)/iu;

const walkCss = (facts: CssFacts, css: string) => {
  let index = 0;
  while (index < css.length) {
    const open = css.indexOf("{", index);
    const semi = css.indexOf(";", index);
    if (semi !== -1 && (open === -1 || semi < open)) {
      // A statement at-rule, e.g. `@import url(x.css);`, or stray text.
      const imported = IMPORT_RULE.exec(css.slice(index, semi).trim())?.groups
        ?.url;
      if (imported) {
        facts.imports.push(imported);
      }
      index = semi + 1;
    } else if (open === -1) {
      return;
    } else {
      const prelude = css.slice(index, open).trim();
      const close = blockEnd(css, open + 1);
      const body = css.slice(open + 1, close);
      if (GROUPING_AT_RULES.test(prelude)) {
        walkCss(facts, body);
      } else if (/^@font-face$/iu.test(prelude)) {
        const family = parseDeclarations(body).find(
          (decl) => decl.property === "font-family"
        );
        if (family) {
          facts.fontFaces.push(unquote(family.value));
        }
      } else if (!prelude.startsWith("@")) {
        // Nested rules (CSS nesting) are dropped; their parent's stay.
        recordRule(
          facts,
          prelude,
          parseDeclarations(body.replaceAll(/\{[^{}]*\}/gu, ";"))
        );
      }
      index = close + 1;
    }
  }
};

/** Reads stylesheets (in document order) into one set of facts. */
export const parseCss = (sheets: string[]): CssFacts => {
  const facts = emptyCssFacts();
  for (const sheet of sheets) {
    walkCss(facts, sheet.replaceAll(/\/\*[\s\S]*?\*\//gu, ""));
  }
  return facts;
};

/** Substitutes `var(--x, fallback)` from the collected custom properties. */
export const resolveVars = (
  value: string,
  vars: Map<string, string>,
  depth = 0
): string => {
  if (depth > 6 || !value.includes("var(")) {
    return value;
  }
  const resolved = value.replaceAll(
    /var\(\s*(?<name>--[\w-]+)\s*(?:,\s*(?<fallback>[^()]*(?:\([^()]*\)[^()]*)*))?\)/gu,
    (_match, name: string, fallback: string | undefined) =>
      vars.get(name) ?? fallback ?? ""
  );
  return resolveVars(resolved, vars, depth + 1);
};

// ---------------------------------------------------------------------------
// HTML

interface Attrs {
  [name: string]: string | undefined;
}

interface InlineSvg {
  markup: string;
  inHomeLink: boolean;
  inHeader: boolean;
  logoHint: boolean;
}

interface LogoImage {
  src: string;
  inHeader: boolean;
  inHomeLink: boolean;
  logoHint: boolean;
}

/** What a homepage's markup says about the brand. */
export interface HtmlFacts {
  title: string;
  meta: Map<string, string>;
  h1: string;
  icons: { rel: string; href: string; sizes: string; type: string }[];
  /** Linked stylesheets with their bundle (`data-precedence`) and media. */
  stylesheets: { url: string; group: string; media: string }[];
  googleFonts: string[];
  inlineCss: string[];
  logoImages: LogoImage[];
  inlineSvgs: InlineSvg[];
  jsonLd: { name?: string; logo?: string };
  /** The light (or only) `theme-color`. */
  themeColor: string;
}

/** Parse state while walking the tags of one page. */
interface HtmlWalk {
  facts: HtmlFacts;
  html: string;
  /** `html` lowercased once, for finding closing tags. */
  lower: string;
  base: string;
  headerDepth: number;
  /** One entry per open `<a>`: whether it links home or reads as a logo. */
  anchors: boolean[];
  themeColors: { content: string; media: string }[];
}

interface OpenTag {
  name: string;
  attrs: Attrs;
  start: number;
  end: number;
  selfClosing: boolean;
}

const ATTR =
  /(?<name>[^\s"'/=>]+)(?:\s*=\s*(?:"(?<double>[^"]*)"|'(?<single>[^']*)'|(?<bare>[^\s"'>]+)))?/gu;

const parseAttrs = (text: string): Attrs => {
  const attrs: Attrs = {};
  for (const match of text.matchAll(ATTR)) {
    const { groups } = match;
    const name = groups?.name?.toLowerCase();
    if (name && !Object.hasOwn(attrs, name)) {
      attrs[name] = decodeEntities(
        groups?.double ?? groups?.single ?? groups?.bare ?? ""
      );
    }
  }
  return attrs;
};

const RAW_TEXT = new Set(["script", "style", "title", "textarea", "noscript"]);

const stripTags = (html: string) => html.replaceAll(/<[^>]*>/gu, " ");

const isHomeHref = (href: string, base: string) => {
  if (!URL.canParse(href, base)) {
    return false;
  }
  const url = new URL(href, base);
  const page = new URL(base);
  return (
    brandDomain(url) === brandDomain(page) &&
    (url.pathname === "/" || url.pathname === "")
  );
};

const hasLogoHint = (attrs: Attrs) =>
  /logo|brand|wordmark/iu.test(
    [
      attrs.class,
      attrs.id,
      attrs["aria-label"],
      attrs.alt,
      attrs.title,
      attrs.src,
      attrs["data-testid"],
    ]
      .filter(Boolean)
      .join(" ")
  );

// JSON-LD nodes; fields are read one by one so one odd field (a logo given
// as an ImageObject, a list of types) doesn't throw the others away.
const jsonLdNode = z.object({
  "@type": z.unknown().optional(),
  name: z.unknown().optional(),
  logo: z.unknown().optional(),
  "@graph": z.unknown().optional(),
});
const jsonLdList = z.array(z.unknown());
const jsonLdTypes = z.union([z.string(), z.array(z.string())]);
const jsonLdLogo = z.union([
  z.string(),
  z.object({ url: z.string() }).transform(({ url }) => url),
]);

/** The organization's name and logo from a JSON-LD block, if it has them. */
const readJsonLd = (facts: HtmlFacts, text: string) => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Malformed JSON-LD is common; skip it.
    return;
  }
  const roots = jsonLdList.safeParse(parsed).data ?? [parsed];
  const nodes = roots.flatMap((root) => {
    const node = jsonLdNode.safeParse(root).data;
    if (!node) {
      return [];
    }
    const graph = jsonLdList.safeParse(node["@graph"]).data ?? [];
    return [
      node,
      ...graph.flatMap((child) => jsonLdNode.safeParse(child).data ?? []),
    ];
  });
  for (const node of nodes.slice(0, JSON_LD_NODES_MAX)) {
    const types = [jsonLdTypes.safeParse(node["@type"]).data ?? []]
      .flat()
      .join(" ");
    if (
      /Organization|Corporation|Brand|WebSite|SoftwareApplication/u.test(types)
    ) {
      facts.jsonLd.name ??= z.string().safeParse(node.name).data;
      facts.jsonLd.logo ??= jsonLdLogo.safeParse(node.logo).data;
    }
  }
};

const googleFontFamilies = (href: string) => {
  const url = new URL(href);
  if (url.hostname !== "fonts.googleapis.com") {
    return [];
  }
  return url.searchParams
    .getAll("family")
    .flatMap((value) => value.split("|"))
    .map((family) => family.split(":")[0].replaceAll("+", " ").trim())
    .filter(Boolean);
};

/** Reads `<title>`, `<style>` and JSON-LD; returns where parsing resumes. */
const readRawText = (walk: HtmlWalk, tag: OpenTag) => {
  const close = walk.lower.indexOf(`</${tag.name}`, tag.end);
  const end = close === -1 ? walk.html.length : close;
  const text = walk.html.slice(tag.end, end);
  if (tag.name === "title" && !walk.facts.title) {
    walk.facts.title = text;
  } else if (tag.name === "style") {
    walk.facts.inlineCss.push(text);
  } else if (tag.name === "script" && /ld\+json/iu.test(tag.attrs.type ?? "")) {
    readJsonLd(walk.facts, text);
  }
  return end;
};

const readMeta = (walk: HtmlWalk, attrs: Attrs) => {
  const key = (
    attrs.property ??
    attrs.name ??
    attrs.itemprop ??
    ""
  ).toLowerCase();
  if (key === "theme-color") {
    walk.themeColors.push({
      content: attrs.content ?? "",
      media: attrs.media ?? "",
    });
  } else if (key && attrs.content !== undefined && !walk.facts.meta.has(key)) {
    walk.facts.meta.set(key, attrs.content);
  }
};

const readLink = (walk: HtmlWalk, attrs: Attrs) => {
  const rel = (attrs.rel ?? "").toLowerCase();
  const href = attrs.href ?? "";
  if (!href) {
    return;
  }
  if (
    /\bstylesheet\b/u.test(rel) ||
    (rel === "preload" && attrs.as === "style")
  ) {
    const url = resolveUrl(href, walk.base);
    if (!url) {
      return;
    }
    const families = googleFontFamilies(url);
    if (families.length > 0) {
      walk.facts.googleFonts.push(...families);
    } else if (!walk.facts.stylesheets.some((sheet) => sheet.url === url)) {
      walk.facts.stylesheets.push({
        url,
        group: attrs["data-precedence"] ?? "",
        media: attrs.media ?? "",
      });
    }
  } else if (
    /\b(?:icon|apple-touch-icon(?:-precomposed)?|mask-icon)\b/u.test(rel)
  ) {
    walk.facts.icons.push({
      rel,
      href,
      sizes: attrs.sizes ?? "",
      type: attrs.type ?? "",
    });
  }
};

const readImg = (walk: HtmlWalk, attrs: Attrs) => {
  const src = attrs.src ?? attrs["data-src"] ?? "";
  const logoHint = hasLogoHint(attrs);
  const inHomeLink = walk.anchors.includes(true);
  const inHeader = walk.headerDepth > 0;
  if (src && (logoHint || (inHeader && inHomeLink))) {
    walk.facts.logoImages.push({ src, inHeader, inHomeLink, logoHint });
  }
};

/** The index just past the `</svg>` closing the one opened before `from`. */
const svgEnd = (html: string, from: number) => {
  const tags = /<(?<closing>\/?)svg\b[^>]*>/giu;
  tags.lastIndex = from;
  let depth = 1;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    if (!match[0].endsWith("/>")) {
      depth += match.groups?.closing ? -1 : 1;
    }
    if (depth === 0) {
      return tags.lastIndex;
    }
  }
  return html.length;
};

/** Keeps an inline `<svg>` that reads as the logo; returns where to resume. */
const readSvg = (walk: HtmlWalk, tag: OpenTag) => {
  const end = tag.selfClosing ? tag.end : svgEnd(walk.html, tag.end);
  const inHomeLink = walk.anchors.includes(true);
  const logoHint = hasLogoHint(tag.attrs);
  if (
    (inHomeLink || logoHint) &&
    walk.facts.inlineSvgs.length < INLINE_SVGS_MAX
  ) {
    walk.facts.inlineSvgs.push({
      markup: walk.html.slice(tag.start, end),
      inHomeLink,
      inHeader: walk.headerDepth > 0,
      logoHint,
    });
  }
  return end;
};

/** Handles an opening tag; returns where parsing resumes. */
const openTag = (walk: HtmlWalk, tag: OpenTag) => {
  if (RAW_TEXT.has(tag.name)) {
    return readRawText(walk, tag);
  }
  switch (tag.name) {
    case "base": {
      walk.base = resolveUrl(tag.attrs.href ?? "", walk.base) ?? walk.base;
      break;
    }
    case "meta": {
      readMeta(walk, tag.attrs);
      break;
    }
    case "link": {
      readLink(walk, tag.attrs);
      break;
    }
    case "header":
    case "nav": {
      walk.headerDepth += 1;
      break;
    }
    case "a": {
      if (!tag.selfClosing) {
        walk.anchors.push(
          isHomeHref(tag.attrs.href ?? "", walk.base) || hasLogoHint(tag.attrs)
        );
      }
      break;
    }
    case "h1": {
      const close = walk.lower.indexOf("</h1", tag.end);
      if (!walk.facts.h1 && close !== -1) {
        walk.facts.h1 = stripTags(walk.html.slice(tag.end, close));
      }
      break;
    }
    case "img": {
      readImg(walk, tag.attrs);
      break;
    }
    case "svg": {
      return readSvg(walk, tag);
    }
    default: {
      break;
    }
  }
  return tag.end;
};

const closeTag = (walk: HtmlWalk, name: string) => {
  if (name === "header" || name === "nav") {
    walk.headerDepth = Math.max(0, walk.headerDepth - 1);
  } else if (name === "a") {
    walk.anchors.pop();
  }
};

/** Reads the tags that matter out of a homepage. */
export const parseHtml = (html: string, pageUrl: string): HtmlFacts => {
  const walk: HtmlWalk = {
    facts: {
      title: "",
      meta: new Map(),
      h1: "",
      icons: [],
      stylesheets: [],
      googleFonts: [],
      inlineCss: [],
      logoImages: [],
      inlineSvgs: [],
      jsonLd: {},
      themeColor: "",
    },
    html,
    lower: html.toLowerCase(),
    base: pageUrl,
    headerDepth: 0,
    anchors: [],
    themeColors: [],
  };
  const tags =
    /<!--[\s\S]*?-->|<(?<closing>\/?)(?<name>[a-z][\w:-]*)(?<attrs>(?:[^>"']|"[^"]*"|'[^']*')*)>/giu;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    const name = match.groups?.name?.toLowerCase();
    if (name && match.groups?.closing) {
      closeTag(walk, name);
    } else if (name) {
      tags.lastIndex = openTag(walk, {
        name,
        attrs: parseAttrs(match.groups?.attrs ?? ""),
        start: match.index,
        end: tags.lastIndex,
        selfClosing: match[0].endsWith("/>"),
      });
    }
  }
  // Pages list a dark `theme-color` next to the light one.
  const [firstTheme] = walk.themeColors;
  walk.facts.themeColor =
    (walk.themeColors.find(({ media }) => !/dark/iu.test(media)) ?? firstTheme)
      ?.content ?? "";
  return walk.facts;
};

// ---------------------------------------------------------------------------
// Logo

/**
 * Inline SVG markup as a data URL, with scripts, event handlers, external
 * references and foreign content removed. Undefined when it's too large.
 */
export const svgToDataUrl = (markup: string): string | undefined => {
  let svg = markup
    .replaceAll(
      /<(?<tag>script|foreignObject|style)\b[\s\S]*?<\/\k<tag>\s*>/giu,
      ""
    )
    .replaceAll(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu, "")
    .replaceAll(/\s+(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/giu, "")
    .replaceAll(/\s+/gu, " ")
    .trim();
  if (!/^<svg\b/iu.test(svg)) {
    return;
  }
  if (!/\sxmlns=/iu.test(svg.slice(0, svg.indexOf(">")))) {
    svg = svg.replace(/^<svg\b/iu, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (svg.length > INLINE_SVG_MAX) {
    return;
  }
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

const candidate = (
  url: string | undefined,
  kind: LogoKind,
  score: number
): LogoCandidate[] =>
  url ? [{ url, kind, score: Math.round(Math.min(100, score)) }] : [];

/** Logos drawn in the page: inline SVG and images named or linked as one. */
const markupLogos = (html: HtmlFacts, base: string) => [
  ...html.inlineSvgs.flatMap((svg) =>
    candidate(
      svgToDataUrl(svg.markup),
      "inline-svg",
      55 +
        (svg.inHomeLink ? 15 : 0) +
        (svg.inHeader ? 10 : 0) +
        (svg.logoHint ? 10 : 0)
    )
  ),
  // Images named "logo" outside the home link are often partner or customer
  // logos, so they rank below the site's own icons.
  ...html.logoImages
    .slice(0, LOGO_IMAGES_MAX)
    .flatMap((image) =>
      candidate(
        resolveUrl(image.src, base),
        "header-img",
        40 +
          (image.logoHint ? 10 : 0) +
          (image.inHeader ? 5 : 0) +
          (image.inHomeLink ? 25 : 0)
      )
    ),
];

/** The largest of each icon kind: sites list many sizes of one image. */
const iconLogos = (html: HtmlFacts, base: string) => {
  const icons = html.icons
    .map((icon) => {
      const size = /(?<size>\d+)x\d+/u.exec(icon.sizes)?.groups?.size;
      // `sizes="any"` marks a scalable icon: as good as the largest.
      const scalable = /\bany\b/u.test(icon.sizes) ? 512 : 0;
      return {
        ...icon,
        url: resolveUrl(icon.href, base),
        size: size ? Number(size) : scalable,
      };
    })
    .toSorted((a, b) => b.size - a.size);
  const touch = icons.find((icon) => icon.rel.includes("apple-touch-icon"));
  const mask = icons.find((icon) => icon.rel.includes("mask-icon"));
  const plain = icons.filter(
    (icon) => !icon.rel.includes("apple") && !icon.rel.includes("mask")
  );
  const vector = plain.find(
    (icon) => icon.type.includes("svg") || /\.svg(?:$|\?)/u.test(icon.url ?? "")
  );
  const bitmap = plain.find((icon) => icon !== vector);
  return [
    ...candidate(touch?.url, "apple-touch-icon", 62),
    ...candidate(mask?.url, "mask-icon", 45),
    ...candidate(vector?.url, "icon", 58),
    ...candidate(
      bitmap?.url,
      "icon",
      30 + Math.min(20, (bitmap?.size ?? 0) / 10)
    ),
  ];
};

const logoCandidates = (html: HtmlFacts, base: string): LogoCandidate[] => {
  const icons = iconLogos(html, base);
  const found = [
    ...markupLogos(html, base),
    ...candidate(
      html.jsonLd.logo && resolveUrl(html.jsonLd.logo, base),
      "json-ld",
      70
    ),
    ...icons,
    ...candidate(
      resolveUrl(
        html.meta.get("og:image") ?? html.meta.get("twitter:image") ?? "",
        base
      ),
      "og-image",
      15
    ),
    ...(icons.some(({ kind }) => kind === "icon" || kind === "apple-touch-icon")
      ? []
      : candidate(resolveUrl("/favicon.ico", base), "favicon", 10)),
  ];
  return found
    .filter(
      (logo, index) => found.findIndex(({ url }) => url === logo.url) === index
    )
    .toSorted((a, b) => b.score - a.score)
    .slice(0, LOGO_CANDIDATES_MAX);
};

// ---------------------------------------------------------------------------
// Name and promise

const TITLE_SEPARATORS = /\s+[|–—·•:-]\s+|:\s+/u;

const titleParts = (title: string) =>
  cleanText(title, 200)
    .split(TITLE_SEPARATORS)
    .map((part) => part.trim())
    .filter(Boolean);

const textGuess = (
  value: string | undefined,
  source: string,
  confidence: number
) => guessOf(value && cleanText(value, NAME_MAX), source, confidence);

const alphanumeric = (text: string) =>
  text.toLowerCase().replaceAll(/[^\da-z]/gu, "");

/** The title segment that names the product. */
const nameFromTitle = (parts: string[], label: string) => {
  const matching = parts.find(
    (part) => alphanumeric(part) === alphanumeric(label)
  );
  if (matching || parts.length < 2) {
    return matching ?? parts[0];
  }
  // Sites put the name at either end; it's usually the shorter one.
  const [first] = parts;
  const last = parts.at(-1) ?? first;
  return first.length <= last.length ? first : last;
};

const guessName = (html: HtmlFacts, domain: string): FieldGuess => {
  const parts = titleParts(html.title);
  const label = domain.split(".")[0] ?? domain;
  return (
    textGuess(html.meta.get("og:site_name"), "og:site_name", 0.9) ??
    textGuess(html.jsonLd.name, "json-ld", 0.85) ??
    textGuess(html.meta.get("application-name"), "application-name", 0.8) ??
    textGuess(
      html.meta.get("apple-mobile-web-app-title"),
      "apple-mobile-web-app-title",
      0.75
    ) ??
    textGuess(
      nameFromTitle(parts, label),
      "title",
      parts.length > 1 ? 0.65 : 0.5
    ) ?? {
      value: label.charAt(0).toUpperCase() + label.slice(1),
      source: "domain",
      confidence: 0.3,
    }
  );
};

/** The first sentence when a description runs long. */
const oneLine = (text: string) => {
  const clean = cleanText(text, 1000);
  if (clean.length <= 100) {
    return clean;
  }
  const sentence = /^.{30,}?[.!?](?=\s|$)/u.exec(clean)?.[0];
  return cleanText(sentence ?? clean, PROMISE_MAX);
};

const guessPromise = (html: HtmlFacts, name: string): FieldGuess => {
  const candidates: [string | undefined, string, number][] = [
    [html.meta.get("description"), "meta description", 0.8],
    [html.meta.get("og:description"), "og:description", 0.75],
    [html.meta.get("twitter:description"), "twitter:description", 0.7],
    [html.h1, "h1", 0.55],
    [titleParts(html.title).find((part) => part !== name), "title", 0.4],
  ];
  for (const [value, source, confidence] of candidates) {
    const clean = value ? oneLine(value) : "";
    if (clean && clean !== name) {
      return { value: clean, source, confidence };
    }
  }
  return { ...NONE };
};

// ---------------------------------------------------------------------------
// Palette

/** A custom property name as lowercase tokens: `--colorBgPrimary` → color, bg, primary. */
const varTokens = (name: string) =>
  name
    .replace(/^--/u, "")
    .replaceAll(/(?<lower>[a-z])(?<upper>[A-Z])/gu, "$<lower>-$<upper>")
    .toLowerCase()
    .split(/[-_]+/u)
    .filter(Boolean);

interface RoleRule {
  /** At least one of these tokens names the role. */
  any: string[];
  /** Any of these rules the variable out. */
  none: string[];
  /** When set, at least one of these must also appear. */
  needs?: string[];
  bonus: string[];
}

// States, variants and component scopes: a variable carrying one of these is
// rarely the brand's base value for a role.
const SCORE_PENALTY = new Set([
  "hover",
  "active",
  "focus",
  "pressed",
  "disabled",
  "inverse",
  "inverted",
  "overlay",
  "translucent",
  "alpha",
  "tint",
  "dark",
  "error",
  "danger",
  "warning",
  "success",
  "info",
  "card",
  "tip",
  "tooltip",
  "button",
  "btn",
  "input",
  "header",
  "nav",
  "menu",
  "modal",
  "popover",
  "badge",
  "code",
  "table",
  "chart",
  "toast",
  "sidebar",
  "context",
  "selection",
  "scrollbar",
]);

const COLOR_ROLE_RULES: Record<PaletteRole, RoleRule> = {
  background: {
    any: ["bg", "background", "canvas", "surface"],
    none: [
      "foreground",
      "fg",
      "text",
      "border",
      "muted",
      "secondary",
      "tertiary",
      "quaternary",
      "accent",
      "brand",
    ],
    bonus: ["primary", "base", "default", "body", "page", "100", "app"],
  },
  foreground: {
    any: ["foreground", "fg", "text", "ink"],
    none: [
      "muted",
      "secondary",
      "tertiary",
      "quaternary",
      "placeholder",
      "accent",
      "brand",
      "link",
      "on",
      "border",
      "bg",
      "background",
    ],
    bonus: ["primary", "base", "default", "body", "1000", "900"],
  },
  primary: {
    any: ["primary", "brand"],
    none: ["foreground", "fg", "text", "border", "muted", "secondary"],
    bonus: ["brand", "color", "500", "600"],
  },
  accent: {
    any: ["accent", "highlight", "link"],
    none: ["foreground", "fg", "bg", "background", "border", "muted"],
    bonus: ["accent", "color", "500"],
  },
  muted: {
    any: ["muted", "secondary", "subtle", "tertiary", "dim"],
    none: ["bg", "background", "border", "surface", "accent", "brand"],
    needs: ["text", "foreground", "fg", "content"],
    bonus: ["secondary", "muted"],
  },
  border: {
    any: ["border", "divider", "separator", "stroke", "outline"],
    none: ["width", "radius", "style", "accent", "brand"],
    bonus: ["primary", "default", "base", "color"],
  },
};

/** How well a variable's name fits a role; 0 when it doesn't. */
const scoreVar = (tokens: string[], rule: RoleRule) => {
  if (
    !rule.any.some((token) => tokens.includes(token)) ||
    rule.none.some((token) => tokens.includes(token)) ||
    (rule.needs && !rule.needs.some((token) => tokens.includes(token)))
  ) {
    return 0;
  }
  let score = 10 - tokens.length;
  for (const token of tokens) {
    if (rule.bonus.includes(token)) {
      score += 3;
    }
    if (SCORE_PENALTY.has(token)) {
      score -= 8;
    }
  }
  return score;
};

/** The custom property that best names a role, as a colour guess. */
const varGuess = (css: CssFacts, role: PaletteRole): FieldGuess | undefined => {
  let best: { name: string; color: string; score: number } | undefined;
  for (const [name, value] of css.vars) {
    const tokens = varTokens(name);
    const score =
      tokens.includes("font") || tokens.includes("shadow")
        ? 0
        : scoreVar(tokens, COLOR_ROLE_RULES[role]);
    const resolved =
      score > 0 && (!best || score > best.score)
        ? resolveVars(value, css.vars).trim()
        : "";
    const color =
      resolved && (parseColor(resolved) ?? parseHslChannels(resolved));
    if (color) {
      best = { name, color, score };
    }
  }
  return (
    best && { value: best.color, source: `css ${best.name}`, confidence: 0.75 }
  );
};

/** Colours by use, most used first, with near-identical shades merged. */
const ranked = (
  map: Map<string, number>,
  keep: (hex: string) => boolean = () => true
) => {
  const merged: { color: string; count: number }[] = [];
  for (const [color, count] of [...map].toSorted((a, b) => b[1] - a[1])) {
    const near = keep(color)
      ? merged.find((entry) => isSameColor(entry.color, color))
      : undefined;
    if (near) {
      near.count += count;
    } else if (keep(color)) {
      merged.push({ color, count });
    }
  }
  return merged
    .toSorted((a, b) => b.count - a.count)
    .map((entry) => entry.color);
};

/** The colour the page's own `html`/`body` rules set for a property. */
const rootColor = (css: CssFacts, properties: RegExp) =>
  css.root
    .toReversed()
    .filter((decl) => properties.test(decl.property))
    .flatMap((decl) => colorsIn(resolveVars(decl.value, css.vars)))
    .at(0);

const fallback = (value: string): FieldGuess => ({
  value,
  source: "default",
  confidence: 0.1,
});

// Background: the page's own declaration, then a role variable, then a
// neutral theme colour, then the most used neutral background.
const guessBackground = (css: CssFacts, theme: string | undefined) =>
  guessOf(
    rootColor(css, /^background(?:-color)?$/u),
    "css body background",
    0.85
  ) ??
  varGuess(css, "background") ??
  guessOf(
    theme && !isChromatic(theme) ? theme : undefined,
    "theme-color",
    0.55
  ) ??
  guessOf(
    ranked(css.backgroundColors, (hex) => !isChromatic(hex)).at(0),
    "css frequency",
    0.35
  ) ??
  fallback("#ffffff");

const guessForeground = (css: CssFacts, background: string) => {
  const readable = (hex: string | undefined) =>
    hex && contrastRatio(hex, background) >= 3 ? hex : undefined;
  const fromVar = varGuess(css, "foreground");
  return (
    guessOf(readable(rootColor(css, /^color$/u)), "css body color", 0.85) ??
    (fromVar && readable(fromVar.value) ? fromVar : undefined) ??
    guessOf(
      ranked(
        css.textColors,
        (hex) => !isChromatic(hex) && Boolean(readable(hex))
      ).at(0),
      "css frequency",
      0.4
    ) ??
    fallback(
      contrastRatio("#000000", background) >=
        contrastRatio("#ffffff", background)
        ? "#000000"
        : "#ffffff"
    )
  );
};

const distinctFrom = (guess: FieldGuess | undefined, ...others: string[]) =>
  guess && isDistinct(guess.value, ...others) ? guess : undefined;

const guessPrimary = (
  css: CssFacts,
  theme: string | undefined,
  background: string,
  foreground: string
) =>
  distinctFrom(varGuess(css, "primary"), background) ??
  guessOf(
    theme && isChromatic(theme) ? theme : undefined,
    "theme-color",
    0.65
  ) ??
  // Hues on buttons and links say "brand" more than hues anywhere else.
  guessOf(
    ranked(css.actionColors, isChromatic).at(0),
    "css buttons and links",
    0.45
  ) ??
    // No brand hue: a monochrome brand leads with its text colour.
    { value: foreground, source: "foreground", confidence: 0.3 };

const guessAccent = (
  css: CssFacts,
  hues: string[],
  primary: string,
  background: string
) =>
  distinctFrom(varGuess(css, "accent"), background) ??
  guessOf(
    hues.find((hex) => isDistinct(hex, primary, background)),
    "css frequency",
    0.35
  ) ??
  fallback(primary);

const guessMuted = (css: CssFacts, foreground: string, background: string) =>
  distinctFrom(varGuess(css, "muted"), background) ??
  guessOf(
    ranked(
      css.textColors,
      (hex) =>
        !isChromatic(hex) &&
        isDistinct(hex, foreground, background) &&
        contrastRatio(hex, background) >= 2
    ).at(0),
    "css frequency",
    0.35
  ) ??
  fallback(mix(foreground, background, 0.45));

const guessBorder = (css: CssFacts, foreground: string, background: string) =>
  varGuess(css, "border") ??
  // Borders are quiet: a colour as loud as text is an accent, not a border.
  guessOf(
    ranked(css.borderColors, (hex) => {
      // Visible against the page, but not as loud as text.
      const contrast = contrastRatio(hex, background);
      return isDistinct(hex, background) && contrast >= 1.15 && contrast < 4.5;
    }).at(0),
    "css frequency",
    0.4
  ) ??
  fallback(mix(background, foreground, 0.15));

const guessPalette = (html: HtmlFacts, css: CssFacts) => {
  const theme = parseColor(html.themeColor);
  const allColors = new Map<string, number>();
  for (const counts of [
    css.backgroundColors,
    css.textColors,
    css.borderColors,
  ]) {
    for (const [color, count] of counts) {
      bump(allColors, color, count);
    }
  }
  const actionHues = ranked(css.actionColors, isChromatic);
  const hues = [
    ...actionHues,
    ...ranked(allColors, isChromatic).filter(
      (hex) => !actionHues.includes(hex)
    ),
  ];
  const background = guessBackground(css, theme);
  const foreground = guessForeground(css, background.value);
  const primary = guessPrimary(css, theme, background.value, foreground.value);
  const palette: Record<PaletteRole, FieldGuess> = {
    background,
    foreground,
    primary,
    accent: guessAccent(css, hues, primary.value, background.value),
    muted: guessMuted(css, foreground.value, background.value),
    border: guessBorder(css, foreground.value, background.value),
  };
  // The chosen roles first, then the rest of the page's colours by use.
  const swatches: string[] = [];
  for (const color of [
    ...PALETTE_ROLES.map((role) => palette[role].value),
    ...ranked(allColors),
  ]) {
    if (!swatches.some((hex) => isSameColor(hex, color))) {
      swatches.push(color);
    }
  }
  return { palette, swatches: swatches.slice(0, SWATCHES_MAX) };
};

// ---------------------------------------------------------------------------
// Fonts

// Families that ship with operating systems or are CSS keywords: never a
// brand's choice, so stacks that start with one are skipped.
const SYSTEM_FONTS = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "ui-rounded",
  "-apple-system",
  "blinkmacsystemfont",
  "segoe ui",
  "helvetica neue",
  "helvetica",
  "arial",
  "apple color emoji",
  "segoe ui emoji",
  "segoe ui symbol",
  "noto color emoji",
  "emoji",
  "math",
  "inherit",
  "initial",
  "unset",
  "revert",
  "sfmono-regular",
  "sf mono",
  "menlo",
  "monaco",
  "consolas",
  "liberation mono",
  "courier new",
  "courier",
  "times new roman",
  "times",
  "georgia",
  "verdana",
  "tahoma",
  "ubuntu",
  "cantarell",
  "fira sans",
  "droid sans",
  "oxygen",
  "noto sans",
  "icons",
]);

/**
 * A family name as people write it: quotes dropped, and build-tool names
 * (`__Inter_d65c78`, `__GeistSans_Fallback_3a0388`) back to the font.
 */
export const cleanFamily = (family: string) =>
  cleanText(
    unquote(family)
      .replace(/^__+/u, "")
      .replace(/_[\da-f]{5,8}$/iu, "")
      .replace(/[_ ]Fallback$/iu, "")
      .replaceAll("_", " ")
      .trim(),
    FONT_MAX
  );

const isUsableFamily = (family: string) =>
  Boolean(family) &&
  !family.includes("(") &&
  !/fallback|icon|awesome|emoji|symbol/iu.test(family) &&
  !SYSTEM_FONTS.has(family.toLowerCase());

/** The first brand family in a `font-family` value, or undefined. */
const brandFamilyOf = (value: string, vars: Map<string, string>) => {
  const family = cleanFamily(firstFamily(resolveVars(value, vars)));
  return isUsableFamily(family) ? family : undefined;
};

const isMonoFamily = (family: string) => /mono|code/iu.test(family);

const FONT_ROLE_TOKENS: Record<FontRole, string[]> = {
  heading: ["heading", "headings", "display", "title", "headline", "serif"],
  body: ["sans", "body", "text", "regular", "base", "primary", "default"],
  mono: ["mono", "code", "monospace"],
};
const FONT_TOKENS = new Set(["font", "family", "ff", "typeface"]);

/** The first custom property that names a font for a role, as a guess. */
const fontVarGuess = (
  css: CssFacts,
  role: FontRole,
  confidence: number
): FieldGuess | undefined => {
  for (const [name, value] of css.vars) {
    const tokens = varTokens(name);
    const fits =
      tokens.some((token) => FONT_TOKENS.has(token)) &&
      FONT_ROLE_TOKENS[role].some((token) => tokens.includes(token)) &&
      !(role === "body" && tokens.includes("mono"));
    const family = fits ? brandFamilyOf(value, css.vars) : undefined;
    if (family) {
      return { value: family, source: `css ${name}`, confidence };
    }
  }
};

/** Every brand family seen, most used first. */
const fontCandidates = (html: HtmlFacts, css: CssFacts) => {
  const counts = new Map<string, number>();
  for (const [family, count] of css.families) {
    const resolved = brandFamilyOf(
      family.startsWith("var(") ? family : `"${family}"`,
      css.vars
    );
    if (resolved) {
      bump(counts, resolved, count);
    }
  }
  for (const family of [...css.fontFaces, ...html.googleFonts]) {
    const clean = cleanFamily(family);
    if (isUsableFamily(clean)) {
      bump(counts, clean, 1);
    }
  }
  return [...counts]
    .toSorted((a, b) => b[1] - a[1])
    .map(([family]) => family)
    .slice(0, FONT_CANDIDATES_MAX);
};

const guessBodyFont = (html: HtmlFacts, css: CssFacts, candidates: string[]) =>
  guessOf(
    css.root
      .toReversed()
      .filter((decl) => decl.property === "font-family")
      .map((decl) => brandFamilyOf(decl.value, css.vars))
      .find(Boolean),
    "css body font-family",
    0.85
  ) ??
  fontVarGuess(css, "body", 0.7) ??
  guessOf(
    html.googleFonts.map(cleanFamily).find(isUsableFamily),
    "google fonts",
    0.6
  ) ??
  guessOf(
    candidates.find((family) => !isMonoFamily(family)),
    "css frequency",
    0.5
  ) ?? { ...NONE };

const guessHeadingFont = (css: CssFacts, body: string) =>
  guessOf(
    css.headingFonts
      .map((value) => brandFamilyOf(value, css.vars))
      .find(Boolean),
    "css heading font-family",
    0.8
  ) ??
  fontVarGuess(css, "heading", 0.65) ??
  guessOf(body, "same as body", 0.3) ?? { ...NONE };

const guessFonts = (html: HtmlFacts, css: CssFacts) => {
  const candidates = fontCandidates(html, css);
  const body = guessBodyFont(html, css, candidates);
  const fonts: Record<FontRole, FieldGuess> = {
    heading: guessHeadingFont(css, body.value),
    body,
    mono: fontVarGuess(css, "mono", 0.75) ??
      guessOf(candidates.find(isMonoFamily), "css frequency", 0.55) ?? {
        ...NONE,
      },
  };
  return { fonts, candidates };
};

// ---------------------------------------------------------------------------
// Assembly

const GLOBAL_SHEET_NAME =
  /(?:^|[._-])(?:globals?|main|app|theme|tokens|variables|vars|base|styles?|index|layout|common|site)(?:[._-]|$)/iu;

/**
 * Linked stylesheets worth reading, at most three, same site only. Pages
 * built from many component sheets keep their tokens in one global sheet,
 * which tends to be the first of its bundle (`data-precedence`) or named
 * like one (`globals.css`, `theme.css`); those come first, then the rest in
 * document order. Print-only sheets are skipped.
 */
export const pickStylesheets = (html: HtmlFacts, pageUrl: string) => {
  const site = siteOf(new URL(pageUrl).hostname);
  const sheets = html.stylesheets.filter(
    ({ url, media }) =>
      !/^\s*print\s*$/iu.test(media) && siteOf(new URL(url).hostname) === site
  );
  const named = sheets.filter(({ url }) =>
    GLOBAL_SHEET_NAME.test(new URL(url).pathname.split("/").at(-1) ?? "")
  );
  const firstOfGroup = sheets.filter(
    (sheet, index) =>
      sheets.findIndex(({ group }) => group === sheet.group) === index
  );
  const picked: string[] = [];
  for (const { url } of [...named, ...firstOfGroup, ...sheets]) {
    if (picked.length < STYLESHEETS_MAX && !picked.includes(url)) {
      picked.push(url);
    }
  }
  return picked;
};

/** Everything the page and its stylesheets say, as fields with sources. */
export const extractBrand = ({
  pageUrl,
  html,
  css = [],
  stylesheets = [],
}: {
  pageUrl: string;
  /** The homepage, from parseHtml. */
  html: HtmlFacts;
  /** Linked stylesheets' text, in document order. */
  css?: string[];
  /** The URLs those stylesheets came from. */
  stylesheets?: string[];
}): BrandExtraction => {
  const page = new URL(pageUrl);
  // Inline <style> is mostly critical CSS repeating the linked sheets' rules,
  // so linked sheets are read first.
  const cssFacts = parseCss([...css, ...html.inlineCss]);
  const name = guessName(html, brandDomain(page));
  const logos = logoCandidates(html, pageUrl);
  const [best] = logos;
  const { palette, swatches } = guessPalette(html, cssFacts);
  const { fonts, candidates } = guessFonts(html, cssFacts);
  return {
    url: page.href,
    domain: brandDomain(page),
    name,
    promise: guessPromise(html, name.value),
    logo: best
      ? { value: best.url, source: best.kind, confidence: best.score / 100 }
      : { ...NONE },
    logos,
    palette,
    swatches,
    fonts,
    fontCandidates: candidates,
    stylesheets,
  };
};

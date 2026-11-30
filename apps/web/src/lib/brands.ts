// Saved brands (/kit/brand): the shape shared by the page, its server
// functions and the `brands` table. Extraction itself is in brand-extract.ts.

import { z } from "zod";

import type { Plan } from "@/constants/plans";

import { LOGO_KINDS, brandDomain, normalizeBrandInput } from "./brand-extract";
import type {
  BrandExtraction,
  BrandFonts,
  BrandPalette,
} from "./brand-extract";

/** Brands an account may save: one on Free, more with a plan. */
export const BRAND_LIMITS: Record<Plan | "free", number> = {
  free: 1,
  pro: 5,
  business: 25,
};

export const BRAND_NAME_MAX = 80;
export const BRAND_PROMISE_MAX = 240;
export const BRAND_FONT_MAX = 80;
export const BRAND_VOICE_MAX = 2000;
// Inline SVG logos arrive as data URLs; brand-extract.ts caps them at 20 kB
// of markup, which percent-encoding can roughly double.
const LOGO_URL_MAX = 60_000;

/** Why a scan or save failed; the page shows each in the reader's language. */
export const BRAND_ERRORS = [
  "invalid-domain",
  "blocked",
  "not-found",
  "unreachable",
  "timeout",
  "not-html",
  "rate-limit",
  "limit-reached",
  "not-found-brand",
] as const;
export type BrandError = (typeof BRAND_ERRORS)[number];

/** A server function's answer: the value, or why there is none. */
export type BrandResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: BrandError };

export interface BrandRecord {
  id: string;
  domain: string;
  name: string;
  promise: string;
  logoUrl: string | null;
  palette: BrandPalette;
  fonts: BrandFonts;
  voiceNotes: string;
  /** The scan the brand was last saved from; null when never scanned. */
  extraction: BrandExtraction | null;
  /** Starts at 1; every save adds one. */
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface BrandKit {
  brands: BrandRecord[];
  /** How many brands this account may save. */
  limit: number;
  plan: Plan | null;
}

/**
 * Logo URLs safe to show in an `<img>`: http(s), or an image data URL (the
 * scan turns inline SVG into one).
 */
export const isSafeLogoUrl = (value: string) =>
  /^https?:\/\//iu.test(value)
    ? URL.canParse(value)
    : /^data:image\/(?:svg\+xml,|(?:png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,)/iu.test(
        value
      );

const hex = z
  .string()
  .regex(/^#[\da-f]{6}$/iu)
  .transform((value) => value.toLowerCase());

const paletteSchema = z.object({
  background: hex,
  foreground: hex,
  primary: hex,
  accent: hex,
  muted: hex,
  border: hex,
}) satisfies z.ZodType<BrandPalette>;

const fontName = z.string().trim().max(BRAND_FONT_MAX);
const fontsSchema = z.object({
  heading: fontName,
  body: fontName,
  mono: fontName,
}) satisfies z.ZodType<BrandFonts>;

const logoUrl = z.string().max(LOGO_URL_MAX).refine(isSafeLogoUrl);
const pageUrl = z.url({ protocol: /^https?$/u }).max(2048);

const guess = z.object({
  value: z.string().max(LOGO_URL_MAX),
  source: z.string().max(120),
  confidence: z.number().min(0).max(1),
});

/** A scan as the page sends it back to be stored with the brand. */
const extractionSchema = z.object({
  url: pageUrl,
  domain: z.string().max(253),
  name: guess,
  promise: guess,
  logo: guess,
  logos: z
    .array(
      z.object({
        url: logoUrl,
        kind: z.enum(LOGO_KINDS),
        score: z.number().min(0).max(100),
      })
    )
    .max(12),
  palette: z.object({
    background: guess,
    foreground: guess,
    primary: guess,
    accent: guess,
    muted: guess,
    border: guess,
  }),
  swatches: z.array(hex).max(12),
  fonts: z.object({ heading: guess, body: guess, mono: guess }),
  fontCandidates: z.array(fontName).max(12),
  stylesheets: z.array(pageUrl).max(3),
}) satisfies z.ZodType<BrandExtraction>;

/** A domain or URL, stored as its bare domain (`linear.app`). */
const brandDomainSchema = z
  .string()
  .max(500)
  .transform((value, context) => {
    const url = normalizeBrandInput(value);
    if (!url) {
      context.addIssue({ code: "custom", message: "invalid-domain" });
      return z.NEVER;
    }
    return brandDomain(url);
  });

/** What the page sends to save a brand; `id` updates an existing one. */
export const brandInputSchema = z.object({
  id: z.uuid().optional(),
  domain: brandDomainSchema,
  name: z.string().trim().min(1).max(BRAND_NAME_MAX),
  promise: z.string().trim().max(BRAND_PROMISE_MAX),
  logoUrl: logoUrl.nullable(),
  palette: paletteSchema,
  fonts: fontsSchema,
  voiceNotes: z.string().trim().max(BRAND_VOICE_MAX),
  extraction: extractionSchema.nullable(),
});
export type BrandInput = z.input<typeof brandInputSchema>;

import { ROUTES } from "../constants/routes.ts";
import { SITE } from "../constants/site.ts";
import { SITE_ORIGIN } from "../constants/url.ts";

// Building blocks for the emails, written in LMX, Loops' XML markup
// (https://loops.so/docs/creating-emails/lmx). `pnpm loops:setup` uploads them.
// Node runs these files directly in that script, hence the relative `.ts`
// imports.

const INK = "#111111";
const MUTED = "#6b6b6b";

export interface EmailTemplate {
  /** Name in Loops; the setup script finds the email by it. */
  name: string;
  subject: string;
  previewText: string;
  /** "plain" looks like a hand-written email: Loops applies no styles. */
  emailFormat: "plain" | "styled";
  lmx: string;
}

/** Escapes text and attribute values; `{data.*}` variables pass through. */
const escape = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// `content` below is LMX: plain text there must already be escaped.
export const paragraph = (content: string) =>
  `<Paragraph paddingBottom="16">${content}</Paragraph>`;

export const link = (href: string, content: string) =>
  `<Link href="${escape(href)}">${content}</Link>`;

export const list = (items: readonly string[]) =>
  `<UnorderedList>${items.map((item) => `<ListItem paddingBottom="8">${item}</ListItem>`).join("")}</UnorderedList>`;

/** The email's one call to action, as a dark button. */
export const button = (href: string, label: string) =>
  `<Button href="${escape(href)}" paddingTop="16" paddingBottom="32">${escape(label)}</Button>`;

/** A one-time sign-in code, shown large and easy to copy. */
export const codeBox = (variable: string) =>
  `<H2 align="center" blockColor="#f5f5f5" blockBorderRadius="16" paddingTop="20" paddingBottom="20">${variable}</H2>`;

/** Wordmark, heading, copy, and a last line on why the email was sent. */
export const layout = ({
  heading,
  reason,
  blocks,
}: {
  heading: string;
  /** Why the recipient got this email; the domain link is appended. */
  reason: string;
  blocks: readonly string[];
}) =>
  [
    `<Style backgroundColor="#ffffff" bodyColor="#ffffff" bodyXPadding="24" bodyYPadding="48" borderWidth="0" textBaseColor="${MUTED}" textBaseFontSize="17" textBaseLineHeight="160" textLinkColor="${INK}" heading1Color="${INK}" heading1FontSize="30" heading1LineHeight="120" heading2Color="${INK}" heading2FontSize="36" heading2LetterSpacing="10" heading3Color="${INK}" heading3FontSize="20" buttonBodyColor="${INK}" buttonTextColor="#ffffff" buttonTextFontSize="16" buttonTextFormat="1" buttonBodyXPadding="24" buttonBodyYPadding="14" buttonBorderRadius="8" dividerColor="#e5e5e5" dividerBorderWidth="1" />`,
    `<Paragraph fontSize="20" paddingBottom="40">${link(SITE_ORIGIN, `<Strong>${SITE.NAME}</Strong>`)}</Paragraph>`,
    `<H1 paddingBottom="16">${heading}</H1>`,
    ...blocks,
    `<Divider paddingTop="40" paddingBottom="24" />`,
    `<Paragraph fontSize="13">${reason} ${link(SITE_ORIGIN, new URL(SITE_ORIGIN).host)}.</Paragraph>`,
  ].join("\n");

export const siteLink = (route: keyof typeof ROUTES, label: string) =>
  link(`${SITE_ORIGIN}${ROUTES[route]}`, label);

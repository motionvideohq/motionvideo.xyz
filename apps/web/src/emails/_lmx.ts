import { ROUTES } from "../constants/routes.ts";
import { SITE } from "../constants/site.ts";
import { SITE_ORIGIN } from "../constants/url.ts";

// Building blocks for the emails, written in LMX, Loops' XML markup
// (https://loops.so/docs/creating-emails/lmx). `pnpm loops:setup` uploads them.
// Node runs these files directly in that script, hence the relative `.ts`
// imports.

const INK = "#111111";
const MUTED = "#6b6b6b";

// Loops only shows images it hosts. This is logo.png, uploaded through its
// uploads API; to change it, upload the new file and put its URL here.
const LOGO_URL =
  "https://images.vialoops.com/cmy1au17h08o60kx24hgas6qf/cmyehbswvily50kwx3hxl7ty6.png";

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
export const paragraph = (content: string, { spaceAfter = 16 } = {}) =>
  `<Paragraph paddingBottom="${spaceAfter}">${content}</Paragraph>`;

export const link = (href: string, label: string, color = INK) =>
  `<Underline textColor="${color}"><Link href="${escape(href)}">${label}</Link></Underline>`;

export const siteLink = (route: keyof typeof ROUTES, label: string) =>
  link(`${SITE_ORIGIN}${ROUTES[route]}`, label);

export const list = (items: readonly string[]) =>
  `<UnorderedList>${items.map((item, index) => `<ListItem paddingLeft="-12" paddingBottom="${index === items.length - 1 ? 16 : 8}">${item}</ListItem>`).join("")}</UnorderedList>`;

/** The email's one call to action, as a dark button. */
export const button = (href: string, label: string) =>
  `<Button href="${escape(href)}" paddingTop="16" paddingBottom="32">${escape(label)}</Button>`;

/**
 * The six digits of a sign-in code, large and spaced. Loops ignores letter
 * spacing on headings, so each digit is its own `<Code>`, which has side
 * padding; copying still gives the digits without gaps.
 */
export const CODE_BOX = `<H2 align="center" fontSize="36" lineHeight="100" blockColor="#f5f5f5" blockBorderRadius="16" paddingTop="14" paddingBottom="14">${[1, 2, 3, 4, 5, 6].map((digit) => `<Code textColor="${INK}"><Strong>{data.digit${digit}}</Strong></Code>`).join("")}</H2>`;

// Empty, and as low as Loops allows: on phones it sits above and below the text.
const SIDE = `<ColumnItem><Paragraph fontSize="12" lineHeight="100"></Paragraph></ColumnItem>`;

// The narrow side columns center the text at about 460px. They stack away on
// phones, where padding of that size would squeeze the text.
const column = (blocks: readonly string[]) =>
  `<Columns widths="10,80,10" gap="12" stackOnMobile="true">
${SIDE}
<ColumnItem>
${blocks.join("\n")}
</ColumnItem>
${SIDE}
</Columns>`;

/** Logo, heading, copy, and a last line on why the email was sent. */
export const layout = ({
  heading,
  reason,
  blocks,
  dividerSpace = 24,
  unsubscribe = false,
}: {
  heading: string;
  /** Why the recipient got this email; the domain link is appended. */
  reason: string;
  blocks: readonly string[];
  /** Space above the divider, on top of what the last block leaves. */
  dividerSpace?: number;
  /** Adds an unsubscribe link, which only works in campaigns. */
  unsubscribe?: boolean;
}) =>
  [
    // No font family and "sans-serif": the reader's system font.
    `<Style bodyFontFamily="" bodyFontCategory="sans-serif" backgroundColor="#ffffff" bodyColor="#ffffff" bodyXPadding="12" bodyYPadding="48" borderWidth="0" textBaseColor="${MUTED}" textBaseFontSize="17" textBaseLineHeight="160" textLinkColor="${INK}" heading1Color="${INK}" heading1FontSize="30" heading1LineHeight="120" heading2Color="${INK}" heading3Color="${INK}" heading3FontSize="20" heading3LineHeight="120" buttonBodyColor="${INK}" buttonTextColor="#ffffff" buttonTextFontSize="16" buttonTextFormat="1" buttonBodyXPadding="24" buttonBodyYPadding="15.5" buttonBorderRadius="8" dividerColor="#eaeaea" dividerBorderWidth="1" />`,
    column([
      `<Image src="${LOGO_URL}" alt="${SITE.NAME}" href="${SITE_ORIGIN}" width="160" paddingTop="0" paddingBottom="40" />`,
      `<H1 paddingTop="0" paddingBottom="16"><Strong>${heading}</Strong></H1>`,
      ...blocks,
      `<Divider paddingTop="${dividerSpace}" paddingBottom="24" />`,
      `<Paragraph fontSize="13">${reason} ${link(SITE_ORIGIN, new URL(SITE_ORIGIN).host, MUTED)}.${unsubscribe ? ` ${link("{system.unsubscribe_link}", "Unsubscribe", MUTED)}` : ""}</Paragraph>`,
    ]),
  ].join("\n");

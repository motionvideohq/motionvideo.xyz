import { PLAN_PRICE_CENTS } from "../constants/plans.ts";
import { formatUsd } from "../constants/pricing.ts";
import { ROUTES } from "../constants/routes.ts";
import { SITE } from "../constants/site.ts";
import { SITE_ORIGIN } from "../constants/url.ts";
import { upcomingOffers } from "../lib/offers.ts";
import { button, layout, list, paragraph, siteLink } from "./_lmx.ts";
import type { EmailTemplate } from "./_lmx.ts";

// Announcement emails. The app never sends them: `pnpm loops:setup
// --campaign=<key>` creates one as a draft campaign in Loops, to review and
// send from there. Loops fills in the first name ("there" when it has none) and
// adds a footer with the company address and another unsubscribe link.

const HI = paragraph("Hi {contact.firstName},");
const SIGNATURE = paragraph("— Aniket");

const campaign = ({
  blocks,
  heading,
  ...email
}: Pick<EmailTemplate, "name" | "previewText" | "subject"> & {
  blocks: readonly string[];
  heading: string;
}): EmailTemplate => ({
  ...email,
  emailFormat: "styled",
  lmx: layout({
    blocks: [HI, ...blocks, SIGNATURE],
    heading,
    reason: "You received this because you have an account on",
    unsubscribe: true,
  }),
});

// Black Friday, one email per send:
//   teaser     Wednesday before the sale: it's coming, when, not how much
//              (naming the discount early makes people wait for it)
//   launch     the sale's first day (Monday)
//   reminder   Black Friday itself; short, the launch email explained Pro
//   last-call  the morning of Cyber Monday, the last day
// Dates and prices come from src/lib/offers.ts: this year's run, or next year's
// once this year's is over.
const offer = upcomingOffers(Date.now()).find(
  (candidate) => candidate.rule === "black-friday"
);
if (!offer) {
  throw new Error("No Black Friday offer in src/lib/offers.ts");
}

const pacific = { timeZone: "America/Los_Angeles" } as const;

/** "Monday, November 23": the day the sale starts, Pacific time. */
const START_DAY = new Intl.DateTimeFormat("en-US", {
  ...pacific,
  day: "numeric",
  month: "long",
  weekday: "long",
}).format(offer.startsAt);
/** "November 30": Cyber Monday, the sale's last day (it ends at midnight after). */
const LAST_DAY = new Intl.DateTimeFormat("en-US", {
  ...pacific,
  day: "numeric",
  month: "long",
}).format(offer.endsAt - 1);

/** The plans page on annual, tagged with the email it came from. */
const plansUrl = (email: string) =>
  `${SITE_ORIGIN}${ROUTES.PRO}?billing=annual&utm_source=email&utm_medium=email&utm_campaign=black-friday-${email}`;

const salePrice = (cents: number) =>
  formatUsd(Math.round((cents * (100 - offer.percentOff)) / 100));

// "$55.30 instead of $79": reads right in the plain-text version too, where
// the strikethrough is lost.
const price = (cents: number) =>
  `<Strong>${salePrice(cents)}</Strong> instead of <Strike>${formatUsd(cents)}</Strike>`;

const SALE_PRICES = list([
  `Pro, annual: ${price(PLAN_PRICE_CENTS.pro.annual ?? 0)} for the first year`,
  `Pro, lifetime: ${price(PLAN_PRICE_CENTS.pro.lifetime ?? 0)}, paid once`,
  `Business, annual (3 seats): ${price(PLAN_PRICE_CENTS.business.annual ?? 0)} for the first year`,
]);

const PRO_INCLUDES = list([
  `Every move in the ${siteLink("MOVES", "Moves library")}, with its copy-ready prompt`,
  `Every ${siteLink("TEMPLATES", "prompt template")}, with its full prompt and the customizer`,
  "The Pro agent skill and Pro MCP tools for Claude Code, Cursor and other agents",
  "Every future update, free",
]);

const FINE_PRINT = paragraph(
  `The discount is applied for you at checkout, for new customers. Annual plans renew at the regular price after the first year. In countries where we already lower prices for purchasing power, that price applies instead, and it’s usually lower still. Already on ${SITE.NAME} Pro? Thank you; this one is for newcomers.`
);
const QUESTIONS = paragraph("Questions? Just reply, it comes straight to me.");

const GET_PRO = `Get Pro for ${salePrice(PLAN_PRICE_CENTS.pro.annual ?? 0)} a year`;

/** Keyed by the name passed to `--campaign`. */
export const CAMPAIGNS = {
  "black-friday-last-call": campaign({
    blocks: [
      paragraph(
        `Today is the last day of ${SITE.NAME}’s Black Friday sale. At midnight Pacific time tonight, prices go back to normal until next year.`
      ),
      SALE_PRICES,
      button(plansUrl("last-call"), GET_PRO),
      FINE_PRINT,
      QUESTIONS,
    ],
    heading: "Last day of the Black Friday sale",
    name: "MotionVideo Black Friday: last call",
    previewText: `${offer.percentOff}% off annual plans and Pro Lifetime ends at midnight, Pacific time.`,
    subject: `Last day: ${offer.percentOff}% off ${SITE.NAME} Pro ends tonight`,
  }),
  "black-friday-launch": campaign({
    blocks: [
      paragraph(
        `From today until the end of Cyber Monday, ${LAST_DAY} (Pacific time), annual plans and Pro Lifetime are ${offer.percentOff}% off:`
      ),
      SALE_PRICES,
      paragraph("Pro gives your agent:"),
      PRO_INCLUDES,
      button(plansUrl("launch"), GET_PRO),
      FINE_PRINT,
      QUESTIONS,
    ],
    heading: "The Black Friday sale is on",
    name: "MotionVideo Black Friday: launch",
    previewText: `Annual plans and Pro Lifetime are ${offer.percentOff}% off through Cyber Monday.`,
    subject: `${offer.percentOff}% off ${SITE.NAME} Pro, through Cyber Monday`,
  }),
  "black-friday-reminder": campaign({
    blocks: [
      paragraph(
        `A quick reminder: ${SITE.NAME}’s Black Friday prices run until the end of Cyber Monday, ${LAST_DAY} (Pacific time).`
      ),
      SALE_PRICES,
      button(plansUrl("reminder"), GET_PRO),
      FINE_PRINT,
      QUESTIONS,
    ],
    heading: `It’s Black Friday: ${offer.percentOff}% off Pro`,
    name: "MotionVideo Black Friday: reminder",
    previewText: `Annual plans and Pro Lifetime, until the end of Cyber Monday, ${LAST_DAY}.`,
    subject: `It’s Black Friday: ${offer.percentOff}% off ${SITE.NAME} Pro`,
  }),
  "black-friday-teaser": campaign({
    blocks: [
      paragraph(
        `On ${START_DAY}, ${SITE.NAME} starts Black Friday week: the one time this year Pro and Business go on sale. It runs through Cyber Monday, ${LAST_DAY}.`
      ),
      paragraph(
        "If you’ve been meaning to try Pro, that’s the week. Here’s what it unlocks:"
      ),
      PRO_INCLUDES,
      paragraph("I’ll email you the morning it opens."),
      button(plansUrl("teaser"), "See what’s in Pro"),
      QUESTIONS,
    ],
    heading: "Black Friday week is coming",
    name: "MotionVideo Black Friday: teaser",
    previewText: `The one time this year ${SITE.NAME} Pro and Business go on sale.`,
    subject: `Black Friday week at ${SITE.NAME} starts ${START_DAY}`,
  }),
  "pro-launch": campaign({
    blocks: [
      paragraph(
        `${SITE.NAME} Pro is live. It turns the gallery into something you can build with:`
      ),
      list([
        `Every move in the ${siteLink("MOVES", "Moves library")}, with its copy-ready prompt`,
        `Every ${siteLink("TEMPLATES", "prompt template")}, with its full prompt and the customizer`,
        `The Pro agent skill: ${SITE.NAME}’s motion-design knowledge for Claude Code, Cursor and other agents`,
        "Pro MCP tools: search moves and pull full prompts by signing in with your account",
        "Every future move, template, skill and MCP update, free",
      ]),
      paragraph(
        "Monthly, annual and lifetime plans, and a Business plan with seats for teams."
      ),
      button(`${SITE_ORIGIN}${ROUTES.PRO}`, `See ${SITE.NAME} Pro`),
      `<H3 paddingTop="0" paddingBottom="16"><Strong>Also new</Strong></H3>`,
      list([
        "A page for every model and for prompt or skill videos",
        "One filter control for the gallery, a drawer on phones",
        "Prompts translated into every supported language",
      ]),
      paragraph(
        `Everything else is in the ${siteLink("CHANGELOG", "changelog")}.`
      ),
      paragraph("Questions or ideas? Just reply, it comes straight to me."),
    ],
    heading: `${SITE.NAME} Pro is here`,
    name: "MotionVideo Pro launch",
    previewText:
      "The Moves library, every prompt template, the Pro agent skill and Pro MCP tools.",
    subject: `${SITE.NAME} Pro is here`,
  }),
};

import { SITE } from "../constants/site.ts";
import { CODE_BOX, layout, paragraph } from "./_lmx.ts";
import type { EmailTemplate } from "./_lmx.ts";

// Emails the app sends (src/server/email.ts). `{data.*}` variables are filled
// in per send and must match `TemplateVariables` there.

interface TransactionalTemplate extends EmailTemplate {
  /** The variable in cloudflare.config.ts holding the email's ID in Loops. */
  envKey: string;
  /** Left out: replies go to the support inbox. */
  replyTo?: string;
}

export const TRANSACTIONAL: readonly TransactionalTemplate[] = [
  {
    emailFormat: "styled",
    envKey: "LOOPS_SIGN_IN_ID",
    lmx: layout({
      blocks: [
        paragraph(
          `Enter this code on ${SITE.NAME} to sign in. It expires in 10 minutes.`
        ),
        paragraph("If you didn’t ask to sign in, you can ignore this email.", {
          spaceAfter: 24,
        }),
        CODE_BOX,
      ],
      dividerSpace: 64,
      heading: `Sign in to ${SITE.NAME}`,
      reason: "You received this because this address was used to sign in on",
    }),
    name: "MotionVideo sign-in code",
    previewText: "Your sign-in code expires in 10 minutes.",
    subject: `{data.code} is your ${SITE.NAME} sign-in code`,
  },
  // Sent instead of the plain sign-in email when the code is requested from
  // /welcome, right after checkout.
  {
    emailFormat: "styled",
    envKey: "LOOPS_WELCOME_ID",
    lmx: layout({
      blocks: [
        paragraph(`Thanks for buying ${SITE.NAME}. Your order is confirmed.`),
        paragraph(
          "Sign in, open the Dodo Payments customer portal from your dashboard, connect your GitHub account, and accept the private repository invite."
        ),
        paragraph(
          "Enter the code below on the page you just paid on; it expires in 10 minutes. Questions or ideas? Just reply, it comes straight to me."
        ),
        paragraph("— Aniket", { spaceAfter: 24 }),
        CODE_BOX,
      ],
      dividerSpace: 64,
      heading: "{data.greeting}!",
      reason: `You received this because you bought ${SITE.NAME} on`,
    }),
    name: "MotionVideo purchase welcome",
    previewText: "Your purchase is confirmed. Here’s your sign-in code.",
    subject: `{data.thanks} for buying ${SITE.NAME}`,
  },
  // Everything else: review results, seat invites, and the contact and feedback
  // messages we get ourselves. One line of text per `lines` item.
  {
    emailFormat: "plain",
    envKey: "LOOPS_NOTICE_ID",
    lmx: `<For variable="{data.lines}"><Paragraph>{data.lines[].text}</Paragraph></For>`,
    name: "MotionVideo notice",
    previewText: "",
    replyTo: "{data.replyTo}",
    subject: "{data.subject}",
  },
];

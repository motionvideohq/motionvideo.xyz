import { env } from "cloudflare:workers";

import { LINK } from "@/constants/links";

const API = "https://app.loops.so/api/v1";

// Loops accepts at most this many items in an array variable.
const MAX_LINES = 100;

/** Data variables per email; the emails are in src/emails/transactional.ts. */
interface TemplateVariables {
  notice: { lines: { text: string }[]; replyTo: string; subject: string };
  signIn: CodeVariables;
  welcome: CodeVariables & { greeting: string; thanks: string };
}

/** `code` is for the subject; `digit1` to `digit6` are the code box. */
type CodeVariables = Record<"code" | `digit${number}`, string>;

// Written by `pnpm loops:setup`.
const TEMPLATE_IDS: Record<keyof TemplateVariables, string> = {
  notice: env.LOOPS_NOTICE_ID,
  signIn: env.LOOPS_SIGN_IN_ID,
  welcome: env.LOOPS_WELCOME_ID,
};

const post = (path: string, body: string) =>
  fetch(`${API}${path}`, {
    body,
    headers: {
      Authorization: `Bearer ${env.LOOPS_API_KEY}`,
      "Content-Type": "application/json",
    },
    method: "POST",
  });

/**
 * Loops inserts variables into an email's body as raw HTML, so anything a
 * person typed must be escaped first. Not for the subject, which is plain text.
 */
export const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export const codeVariables = (code: string): CodeVariables => ({
  code,
  ...Object.fromEntries(
    Array.from(code, (digit, index) => [`digit${index + 1}`, digit])
  ),
});

/** Sends one of the emails set up in Loops. */
export const sendTemplate = async <T extends keyof TemplateVariables>(
  template: T,
  to: string,
  dataVariables: TemplateVariables[T]
): Promise<void> => {
  if (!env.LOOPS_API_KEY) {
    if (import.meta.env.DEV) {
      console.info(`\n[email] ${template} to=${to}`, dataVariables);
      return;
    }
    throw new Error("LOOPS_API_KEY is not configured");
  }
  const transactionalId = TEMPLATE_IDS[template];
  if (!transactionalId) {
    throw new Error(`No Loops ID for "${template}"; run pnpm loops:setup`);
  }
  const res = await post(
    "/transactional",
    JSON.stringify({ dataVariables, email: to, transactionalId })
  );
  if (!res.ok) {
    throw new Error(`Loops responded ${res.status}: ${await res.text()}`);
  }
};

// Loops collapses line breaks inside a variable, so each line is its own
// paragraph, and a blank one needs a space to keep its height. Lines past the
// array limit are joined into the last one.
const toLines = (text: string) => {
  const lines = text.split("\n").map((line) => line.trim());
  const kept = lines.slice(0, MAX_LINES - 1);
  const rest = lines.slice(MAX_LINES - 1).join(" ");
  return (rest ? [...kept, rest] : kept).map((line) => ({
    text: escapeHtml(line) || "&nbsp;",
  }));
};

/** Sends a plain-text email. Replies go to our inbox unless `replyTo` is set. */
export const sendEmail = (email: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}): Promise<void> =>
  sendTemplate("notice", email.to, {
    lines: toLines(email.text),
    replyTo: email.replyTo ?? LINK.EMAIL,
    subject: email.subject,
  });

/**
 * Removes an email from the Loops audience (campaigns, unsubscribe state).
 * A missing contact is fine: most accounts were never added.
 */
export const deleteContact = async (email: string): Promise<void> => {
  if (!env.LOOPS_API_KEY) {
    return;
  }
  const res = await post("/contacts/delete", JSON.stringify({ email }));
  if (!res.ok && res.status !== 404) {
    throw new Error(`Loops responded ${res.status}: ${await res.text()}`);
  }
};

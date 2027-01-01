import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";

import { SITE } from "@/constants/site";
import { contactSchema } from "@/lib/contact";

import { getCurrentSession } from "./auth";
import { completedCheckout } from "./dodo";
import { sendToInbox } from "./email";
import { planAccessFor } from "./plans";
import { liveSponsors } from "./sponsorships";

// Every page with sponsor placements loads this; `useSponsors` reads it. The
// signed-in flag is deliberately not part of it: the header reads the session
// on the client, so rendering a page (and its nav) never waits on auth. Pages
// that gate content ask for it with `getSessionFlag`.
export const getLandingData = createServerFn({ method: "GET" }).handler(
  async () => ({ sponsors: await liveSponsors() })
);

/** Only for pages that gate content on the session (moves, templates, plans). */
export const getSessionFlag = createServerFn({ method: "GET" }).handler(
  async () => (await getCurrentSession()) !== null
);

/**
 * The signed-in account for the dashboard hub; `null` when signed out.
 * `purchased`: can use the agent skill, through a plan (Pro, or a Business
 * seat) or the retired Skill Bundle.
 */
export const getAccount = createServerFn({ method: "GET" }).handler(
  async () => {
    const session = await getCurrentSession();
    if (!session) {
      return null;
    }
    const access = await planAccessFor(session.user);
    return {
      email: session.user.email,
      name: session.user.name || null,
      purchased: access.plan !== null || access.legacySkill,
      access,
    };
  }
);

// Dodo's return redirect lands on /welcome with the payment id; the email on
// that payment is where the buyer's sign-in code goes.
export const getCheckoutResult = createServerFn({ method: "GET" })
  .validator(z.object({ paymentId: z.string().min(1) }))
  .handler(({ data }) => completedCheckout(data.paymentId));

export type ContactResult = { ok: true } | { ok: false; error: string };

// Sends a contact-form message to the support inbox, with Reply-To set to
// the sender so answering from the inbox reaches them directly.
export const sendContactMessage = createServerFn({ method: "POST" })
  .validator(contactSchema)
  .handler(async ({ data }): Promise<ContactResult> => {
    const ip = getRequest().headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.CONTACT_LIMITER.limit({ key: ip });
    if (!success) {
      return { error: "Too many messages. Try again in a minute.", ok: false };
    }
    try {
      await sendToInbox({
        email: data.email,
        name: data.name,
        subject: `${SITE.NAME} [${data.inquiry}]: ${data.subject}`,
        text: `From: ${data.name} <${data.email}>\nInquiry: ${data.inquiry}\n\n${data.message}`,
      });
    } catch (error) {
      // Gmail's reply can name our account, so it stays in the logs.
      console.error("Contact message failed", error);
      return { error: "The message could not be sent.", ok: false };
    }
    return { ok: true };
  });

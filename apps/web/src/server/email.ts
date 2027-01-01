import { once } from "node:events";
import { connect } from "node:tls";

import { env } from "cloudflare:workers";
import { createTransport } from "nodemailer";

import { SITE } from "@/constants/site";

interface Email {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

// Single seam for email to users: swap providers by editing this function.
export const sendEmail = async (email: Email): Promise<void> => {
  if (!env.RESEND_API_KEY) {
    if (import.meta.env.DEV) {
      console.info(
        `\n[email] to=${email.to} subject="${email.subject}"\n${email.text}\n`
      );
      return;
    }
    throw new Error("RESEND_API_KEY is not configured");
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      html: email.html,
      reply_to: email.replyTo,
      subject: email.subject,
      text: email.text,
      to: [email.to],
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend responded ${res.status}: ${await res.text()}`);
  }
};

/**
 * Sends a contact form message to the inbox of our Gmail account over SMTP.
 * Gmail only sends as the signed-in account, so the visitor goes in Reply-To.
 */
export const sendToInbox = async (message: {
  name: string;
  email: string;
  subject: string;
  text: string;
}): Promise<void> => {
  const user = env.GMAIL_USER;
  const pass = env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    if (import.meta.env.DEV) {
      console.info(
        `\n[email] to=inbox subject="${message.subject}"\n${message.text}\n`
      );
      return;
    }
    throw new Error("GMAIL_USER or GMAIL_APP_PASSWORD is not configured");
  }

  // Nodemailer resolves the host itself and picks one address at random, which
  // fails in Workers when that address is unreachable. Connecting by name leaves
  // the choice to the runtime.
  const connection = connect({
    host: "smtp.gmail.com",
    port: 465,
    servername: "smtp.gmail.com",
  });
  const transport = createTransport({
    auth: { pass, user },
    connection,
    secure: true,
    secured: true,
    socketTimeout: 20_000,
  });
  await once(connection, "secureConnect", {
    signal: AbortSignal.timeout(10_000),
  });
  await transport.sendMail({
    from: { address: user, name: `${message.name} (${SITE.NAME} contact)` },
    replyTo: { address: message.email, name: message.name },
    subject: message.subject,
    text: message.text,
    to: user,
  });
};

/**
 * Removes an email from Resend Contacts (Broadcast lists, unsubscribe state).
 * A missing Contact is fine: most accounts were never added.
 */
export const deleteContact = async (email: string): Promise<void> => {
  if (!env.RESEND_API_KEY) {
    return;
  }
  const res = await fetch(
    `https://api.resend.com/contacts/${encodeURIComponent(email)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Resend responded ${res.status}: ${await res.text()}`);
  }
};

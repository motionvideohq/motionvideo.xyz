// Idempotent Loops setup for MotionVideo. Needs LOOPS_API_KEY in .env and a
// verified sending domain in Loops. Nothing is sent to anyone.
//
//   pnpm loops:setup                     creates or updates the emails the app
//                                        sends (src/emails/transactional.ts),
//                                        publishes them, and writes their IDs to
//                                        cloudflare.config.ts. Edits made in the
//                                        Loops editor are overwritten.
//   pnpm loops:setup --contacts          adds every account in the production D1
//                                        to the audience. Existing contacts (and
//                                        their unsubscribes) are left as they are.
//   pnpm loops:setup --campaign=<key>    creates a draft campaign from
//                                        src/emails/campaigns.ts, unless one with
//                                        its name exists. Review and send it from
//                                        Loops.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { CAMPAIGNS } from "../src/emails/campaigns.ts";
import { TRANSACTIONAL } from "../src/emails/transactional.ts";

const API = process.env.LOOPS_API_URL ?? "https://app.loops.so/api/v1";
const CONFIG_FILE = "cloudflare.config.ts";
// The address is this name at the sending domain set in Loops.
const SENDER = { fromEmail: "hello", fromName: "Aniket @ MotionVideo" };
const REPLY_TO = "hello@motionvideo.xyz";

const { values: options } = parseArgs({
  options: {
    campaign: { type: "string" },
    contacts: { default: false, type: "boolean" },
  },
});

const KEY = process.env.LOOPS_API_KEY;
if (!KEY) {
  throw new Error("LOOPS_API_KEY is not set (.env)");
}

// Loops allows 10 requests per second, and 60 per minute for email content.
// Spaced out, and retried after a full minute on 429.
const request = async (method, path, body) => {
  const init = {
    headers: {
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
    },
    method,
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  for (let attempt = 0; ; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop -- rate limit spacing
    await sleep(150);
    // oxlint-disable-next-line no-await-in-loop -- one request at a time
    const res = await fetch(`${API}${path}`, init);
    if (res.status === 429 && attempt === 0) {
      // oxlint-disable-next-line no-await-in-loop -- back off before the retry
      await sleep(60_000);
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- the loop only retries once
    const data = await res.json().catch(() => ({}));
    return { data, ok: res.ok, status: res.status };
  }
};

const must = async (method, path, body) => {
  const res = await request(method, path, body);
  if (!res.ok) {
    throw new Error(
      `${method} ${path}: ${res.status} ${JSON.stringify(res.data)}`
    );
  }
  return res.data;
};

const listAll = async (path) => {
  const items = [];
  let cursor = "";
  do {
    // oxlint-disable-next-line no-await-in-loop -- each page needs the last one's cursor
    const { data, pagination } = await must(
      "GET",
      `${path}?perPage=50${cursor && `&cursor=${encodeURIComponent(cursor)}`}`
    );
    items.push(...data);
    cursor = pagination.nextCursor ?? "";
  } while (cursor);
  return items;
};

const writeContent = async (messageId, revisionId, email, extra) => {
  const { warnings = [] } = await must("POST", `/email-messages/${messageId}`, {
    ...SENDER,
    emailFormat: email.emailFormat,
    expectedRevisionId: revisionId,
    lmx: email.lmx,
    previewText: email.previewText,
    replyToEmail: REPLY_TO,
    subject: email.subject,
    ...extra,
  });
  for (const warning of warnings) {
    console.error(`  ${email.name}: ${warning.message}`);
  }
};

const syncTransactional = async () => {
  const existing = await listAll("/transactional-emails");
  let config = readFileSync(CONFIG_FILE, "utf-8");
  for (const email of TRANSACTIONAL) {
    const found = existing.find((item) => item.name === email.name);
    // oxlint-disable-next-line no-await-in-loop -- rate limit: one email at a time
    const draft = await (found
      ? must("POST", `/transactional-emails/${found.id}/draft`)
      : must("POST", "/transactional-emails", { name: email.name }));
    // oxlint-disable-next-line no-await-in-loop -- publishing needs the content
    await writeContent(
      draft.draftEmailMessageId,
      draft.draftEmailMessageContentRevisionId,
      email,
      email.replyTo ? { replyToEmail: email.replyTo } : {}
    );
    // oxlint-disable-next-line no-await-in-loop -- rate limit: one email at a time
    await must("POST", `/transactional-emails/${draft.id}/publish`);

    // Production and previews use the same emails.
    const line = new RegExp(
      `(${email.envKey}: bindings\\.text\\()"[^"]*"`,
      "gu"
    );
    if (!line.test(config)) {
      throw new Error(`${email.envKey} not found in ${CONFIG_FILE}`);
    }
    config = config.replace(line, `$1"${draft.id}"`);
    // Saved per email, so a later failure keeps the IDs already published.
    writeFileSync(CONFIG_FILE, config);
    console.error(`${found ? "Updated" : "Created"} ${email.name}`);
  }
};

const users = () => {
  const out = execFileSync(
    "pnpm",
    [
      "-s",
      "exec",
      "cf",
      "d1",
      "query",
      // Production database; `cf d1 query` takes IDs, not binding names.
      "c44471e8-d7d2-4005-8f95-1e12f0ee0ae8",
      "--sql",
      "SELECT email, name FROM user ORDER BY created_at",
    ],
    { encoding: "utf-8" }
  );
  const [{ results }] = JSON.parse(out);
  return results;
};

const syncContacts = async () => {
  let added = 0;
  for (const { email, name } of users()) {
    const firstName = name?.trim().split(/\s+/u)[0] || undefined;
    // oxlint-disable-next-line no-await-in-loop -- rate limit: one contact at a time
    const created = await request("POST", "/contacts/create", {
      email,
      firstName,
      source: "MotionVideo account",
    });
    if (created.ok) {
      added += 1;
    } else if (created.status !== 409) {
      throw new Error(
        `Adding a contact: ${created.status} ${JSON.stringify(created.data)}`
      );
    }
  }
  console.error(`Contacts: ${added} new`);
};

const createCampaign = async (key) => {
  const email = CAMPAIGNS[key];
  if (!email) {
    throw new Error(
      `No campaign "${key}"; use one of ${Object.keys(CAMPAIGNS).join(", ")}`
    );
  }
  const campaigns = await listAll("/campaigns");
  if (campaigns.some((item) => item.name === email.name)) {
    console.error(`Campaign ${email.name} exists; left unchanged`);
    return;
  }
  const created = await must("POST", "/campaigns", { name: email.name });
  await writeContent(
    created.emailMessageId,
    created.emailMessageContentRevisionId,
    email,
    { contactPropertiesFallbacks: { firstName: "there" } }
  );
  console.error(`Created draft campaign ${email.name} (not sent)`);
};

const { teamName } = await must("GET", "/api-key");
console.error(`Loops team: ${teamName}`);
if (options.campaign) {
  await createCampaign(options.campaign);
} else if (options.contacts) {
  await syncContacts();
} else {
  await syncTransactional();
}

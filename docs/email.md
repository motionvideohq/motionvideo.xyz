# Email at MotionVideo

How MotionVideo sends email: what sends it, from which address, which emails are transactional and which are marketing, the automated sequences, and the rollout. Decisions made so far are marked **Decided**; open ones are listed at the end.

## Where we are

**Decided:** Loops sends everything, transactional and marketing. MotionVideo is in Loops' open-source program.

| Piece | Today |
| --- | --- |
| Provider | Loops, in a team of its own |
| Sender | `Aniket @ MotionVideo`, `hello@` the sending domain set in Loops. Replies go to `hello@motionvideo.xyz` |
| Code | `sendTemplate()` and `sendEmail()` in `apps/web/src/server/email.ts`; the emails, in LMX, in `apps/web/src/emails` |
| Inbound | `hello@motionvideo.xyz` (Cloudflare Email Routing to the personal inbox) |
| Contacts | Accounts are added to the Loops audience by `pnpm loops:setup --contacts`; rerun it to add new ones. Disclosed under "Product emails" on the privacy page |
| Settings toggle | "MotionVideo updates" on `/dashboard/settings` is a stub: `useEmailUpdates` keeps it in `localStorage` only |
| Scheduled work | Daily Cron Trigger (`0 3 * * *`, `apps/web/cloudflare.config.ts`) runs `scheduled()` in `src/server.ts`, which deletes expired sessions and sign-in codes (`src/server/cleanup.ts`) |
| Account deletion | Self-serve from Settings (`src/server/account-functions.ts`); also deletes the Loops contact |

## Setting up Loops

1. In Loops, add the sending domain (Settings → Domain) and its DNS records in Cloudflare, with the CNAME records set to DNS only. Done for `motionvideo.xyz` on 2027-01-02.
2. Add the company address (used in the campaign footer; still Loops' default), create an API key, and put it in `apps/web/.env` as `LOOPS_API_KEY`.
3. Run `pnpm --filter @motionvideo/web loops:setup`. It publishes the three emails the app sends and writes their IDs to `cloudflare.config.ts`. Commit the change.
4. Set `LOOPS_API_KEY` on the Worker, for production and previews.
5. Deploy, then test a sign-in code and the contact form.
6. Run `pnpm --filter @motionvideo/web loops:setup --contacts` once the updated privacy page is live.

The repo is the source of the transactional emails: `loops:setup` overwrites edits made in the Loops editor. Change `src/emails/transactional.ts` and run it again.

When a template gets a new variable, deploy the app that sends it before running `loops:setup`: Loops rejects sends that miss a variable, sign-in codes included.

Loops has no endpoint for raw HTML or text. Every email is a published template with variables, so the plain-text emails share one template, "MotionVideo notice". Variables go into the body as raw HTML: escape anything a person typed (`escapeHtml()`).

## Transactional emails

No unsubscribe link (they are not marketing), and they reach people who unsubscribed from campaigns.

| Email | Trigger | Code today |
| --- | --- | --- |
| Sign-in code | Email code requested | `src/server/auth.tsx` |
| Purchase welcome + code | Code requested from `/welcome` after a paid order | `src/server/auth.tsx` |
| Business seat invite | Owner invites an email | `src/server/plan-functions.ts` (`inviteSeat`) |
| Job post live / needs changes | Admin review | `src/server/job-functions.ts` (`reviewJobPost`) |
| Sponsorship live / needs changes | Admin review | `src/server/sponsorship-functions.ts` (`reviewSponsorship`) |
| Submission featured | Admin features a community submission | `src/server/submission-admin-functions.ts` |
| Feedback notification (to us) | Feedback dialog | `src/server/feedback-functions.ts`; becomes a [conversation](#conversations-replying-from-admin) |
| Contact form (to us) | Contact page | `src/server/functions.ts` (`sendContactMessage`); becomes a [conversation](#conversations-replying-from-admin) |
| **New:** Reply from MotionVideo | Admin replies to feedback, a contact message, or a submission review from `/admin` | See [Conversations](#conversations-replying-from-admin) |
| **New:** Payment failed | Plan or sponsorship subscription goes `on_hold` | Day 0 and day 3, link to the billing portal (`/dashboard/billing`) |
| **New:** Job post ending | Daily cron, 3 days before `job_post.expires_at` | Renew link |

## Marketing emails

Sent as Loops campaigns or workflows, which add the footer with the unsubscribe link. `pnpm loops:setup --campaign=<key>` turns an email in `src/emails/campaigns.ts` into a draft campaign; review and send it from Loops.

| Email | Audience | How it goes out |
| --- | --- | --- |
| Changelog | Mailing list _Product updates_ | Automatic (see [Changelog](#changelog-automation)) |
| Pro launch | Accounts without a plan | `--campaign=pro-launch` |
| Black Friday (4 emails) | Accounts without a plan | `--campaign=black-friday-teaser`, `-launch`, `-reminder`, `-last-call` |
| Promotion (1–2 a month) | Accounts without a plan, mailing list _Tips & offers_ | 3-email sequence (see [Promotions](#promotions)) |
| Newsletter | Mailing list _Tips & offers_ | Campaign, written in the Loops editor |
| Lifecycle sequences | Triggered per contact | Loops workflows (see [Sequences](#automated-sequences)) |

## Contacts, segments, mailing lists

- **Sync.** Planned: every new account becomes a contact (on `user.create`, a Better Auth database hook). Account deletion already removes the contact (`deleteContact()` in `src/server/email.ts`).
- **Segments.** Planned: a contact property for the plan, updated when a plan syncs from the Dodo webhook (`src/server/plans.ts`), so buyers never get Pro promos.
- **Mailing lists** (granular unsubscribe, in the Loops preference center):
  - _Product updates_ (changelog).
  - _Tips & offers_ (newsletter, promos, launches).
  - _Getting started_ (welcome and lifecycle sequences).
- **Settings toggle.** Replaced by the full [notification settings](#notification-settings); its switches read and write the contact's mailing lists in Loops instead of `localStorage`.
- **D1.** `newsletter_subscriber` is unused (account deletion only clears it). Loops contacts replace it; drop the table.

## Notification settings

**Decided:** every optional email type gets its own switch on `/dashboard/settings` (a _Notifications_ card, laid out like Peerlist's: grouped sections, one row per type with a one-line description, a switch on the right), and the emails that can't be turned off are listed underneath so nobody wonders why they still get them.

| Section | Row | Covers | Default | Stored in |
| --- | --- | --- | --- | --- |
| **From MotionVideo** | Product updates | Changelog emails | On | Loops mailing list _Product updates_ |
|  | Tips & offers | Newsletter, launches, promotions | New accounts: the sign-up checkbox (unchecked). Existing accounts: on, announced with an opt-out in the first send | Loops mailing list _Tips & offers_ |
|  | Getting started | Welcome, Pro onboarding, checkout reminder, win-back sequences | On | Loops mailing list _Getting started_ (set as the mailing list of each workflow) |
| **Your activity** | Submission updates | Your submission was featured or declined, with the reviewer's note | On | D1 |
|  | Renewal reminders | Your job post or sponsorship ends in 3 days | On | D1 |
| **Account emails** (always on, no switch) | — | Sign-in codes, purchase welcome, Business seat invites, job post and sponsorship review results, failed payments, replies to your feedback or messages, changes to the Terms or Privacy Policy | — | — |

How it works:

- **Two stores, one page.** Marketing preferences live in Loops mailing lists, because the unsubscribe link in every marketing email changes them there too; storing them in D1 as well would drift. Activity preferences live in a new D1 table `email_preference` (`user_id` → `user.id` on delete cascade, `key`, `enabled`, `updated_at`; no row means the default). The settings page reads both in one server function and writes each to its own store.
- **Checked at send time.** Every optional transactional email goes through one helper (`wantsEmail(userId, key)`) before `sendEmail()`; account emails skip it.
- **Every optional email links back.** The footer of activity emails gets "Manage email settings" (`/dashboard/settings#notifications`); campaigns keep the Loops unsubscribe link and add the same settings link.

## Conversations: replying from /admin

**Goal:** answer feedback, contact messages and submission decisions from `/admin`, and have the user receive it as an email from us that they can reply to, with the whole back-and-forth visible in `/admin` and in Aniket's inbox as one thread.

Today: feedback is stored in D1 and emailed to `hello@`; contact messages are only emailed; replies happen in the personal mail client, so `/admin` never sees them.

```mermaid
sequenceDiagram
  participant U as User
  participant W as Worker (motionvideo)
  participant DB as D1
  participant A as Aniket's inbox
  U->>W: Feedback / contact form
  W->>DB: conversation + first message
  W->>A: Notification (Reply-To: user)
  Note over W: Aniket replies in /admin
  W->>U: Email from hello@ (Reply-To: reply+id.sig@)
  W->>A: Bcc copy, same thread
  U->>W: Reply arrives at reply+id.sig@ (Email Routing → email handler)
  W->>DB: append message
  W->>A: Forward, same thread
```

- **Data.** New D1 tables:
  - `conversation`: `id`, `kind` (`feedback` | `contact` | `submission`), `user_id` (nullable, set null on delete), `email`, `subject`, `status` (`open` | `resolved`), `created_at`, `updated_at`.
  - `conversation_message`: `id`, `conversation_id` (cascade), `direction` (`in` | `out`), `body`, `message_id` (the RFC 5322 `Message-ID`), `created_at`.
  - Feedback rows link to their conversation; the contact form starts storing messages for the first time.
- **Replying from `/admin`.**
  - Each conversation gets a thread view and a reply box.
  - The reply goes out through Loops, like every other email. It's a direct reply to something the user sent, so it is transactional.
  - Open: Loops' API documents no way to set `In-Reply-To` and `References`, so threading relies on keeping the subject the same.
  - A Bcc to `hello@` keeps Aniket's inbox complete (Loops enables Bcc per team).
  - "Reply and resolve" sends and closes in one click.
  - Submissions: "Feature" and "Decline" take an optional note, sent as a reply in the submission's conversation. Today a decline sends nothing.
- **Replies coming back.**
  - Outgoing replies use `Reply-To: reply+<conversationId>.<signature>@motionvideo.xyz`.
  - A Cloudflare Email Routing rule sends `reply+*` to the Worker's `email()` handler, which:
    1. verifies the HMAC signature (keyed with a Worker secret), so nobody can inject messages into another conversation;
    2. parses the MIME (`postal-mime`) and strips the quoted history;
    3. appends the message and reopens the conversation;
    4. forwards the original to Aniket's inbox.
  - Unsigned or unknown addresses are forwarded untouched, never stored.
  - Email Routing is free and unlimited on every Workers plan.
- **Limitation.** A reply written in the personal mail client goes straight to the user and is not recorded in `/admin`. Replying from `/admin` (or adding the `reply+` address in Cc) keeps the record complete.

## Changelog automation

No extra builds, no CI job:

1. A new entry lands in `apps/web/content/changelog/*.mdx` and ships with the normal deploy.
2. The existing daily Cron Trigger checks the newest entry.
3. If Loops has no campaign named `Changelog: <slug>`, it builds the email from the entry (title, cover, body, link to `/changelog`) and creates that campaign for the mailing list _Product updates_.
4. It is scheduled 24 hours ahead (open question: or left as a draft), leaving time to cancel from the Loops dashboard.

The campaign name is the idempotency key, so reruns never send twice and no D1 table is needed.

## Automated sequences

The app sends **events** to Loops; the sequences (emails, delays, conditions) live in Loops workflows and are edited visually there.

| Event | Sent from |
| --- | --- |
| `user.created` | Better Auth `user.create` hook |
| `checkout.started` | `startPlanCheckout` (`src/server/plan-functions.ts`) |
| `plan.purchased` | Plan sync, first live state (`src/server/plans.ts`) |
| `plan.cancelled` | Plan sync, `cancelAtPeriodEnd` turns true or status becomes `cancelled` |

| Sequence | Trigger | Emails | Exit |
| --- | --- | --- | --- |
| Welcome (free) | `user.created` | D0 personal welcome, one first step; D2 best prompts and how to use them; D5 Moves library with a real example; D9 Pro offer | `plan.purchased` |
| Pro onboarding | `plan.purchased` | D0 install the skill and connect MCP; D3 one power tip; D14 "how's it going?" asking for a reply (feeds testimonials) | — |
| Checkout reminder | `checkout.started`, no `plan.purchased` within 24h | One plain email from Aniket: "anything blocking you?" | `plan.purchased` |
| Win-back | `plan.cancelled` | D0 one question, "what went wrong?"; D14 optional offer | `plan.purchased` |

Later: re-engagement for accounts inactive 60+ days (needs a last-active signal; `session.updated_at` is one), sent by the daily cron as a `user.inactive` event.

## Promotions

A reusable 3-email waterfall, run once or twice a month, to accounts without a plan, subscribed to _Tips & offers_:

1. **Day 0, announce:** what it is, why now, the deadline.
2. **Day 2–3, value and proof:** one concrete example or customer quote.
3. **Day 5–6, last chance:** the real deadline, skipped for anyone who bought in between (they now have a plan).

Discounts come from Dodo discount codes (`dodo:setup` already manages products).

## Writing principles

From the `coreyhaines31/marketingskills` `email-sequence` skill and standard deliverability practice:

- **One job, one CTA per email.**
- **Subject under ~50 characters, with deliberate preview text.**
- **Personal emails look nearly plain:** no hero images, a short signature with a photo.
- **Changelog** is the only branded, image-led email.
- **Value before ask.** In the welcome sequence, the offer is email 4, not email 1.
- **Real deadlines only.** No fake urgency.
- **Segment by plan.** Paying customers never get Pro promos.
- **List hygiene:**
  - Loops suppresses hard bounces automatically.
  - Stop mailing contacts with no opens in 90 days.
  - Warm the sending domain by sending the first campaigns to the most recently active accounts.
- **Cadence:** changelog when it ships, newsletter at most monthly, promos at most twice a month, never two marketing emails on the same day.

## Trust

- **Signature on Aniket's emails:** round photo, name, "Founder, MotionVideo", X handle. A shared block in `src/emails/_lmx.ts`.
- **Testimonials over review sites:**
  - The Pro onboarding D14 email asks for a reply.
  - Happy replies get asked for permission to quote.
  - Quotes go on `/pro` with their X name and avatar, plus a request to post on X.
- **Trustpilot and G2: not now.**
  - G2 is for B2B software buyers comparing vendors, not this audience.
  - A thin Trustpilot profile hurts more than none.
  - Both Trustpilot's guidelines and the FTC's 2024 rule forbid inviting only happy customers.
  - Dodo's reminders are about reviewing Dodo, not MotionVideo.
- **Trustpilot later:** past ~50 paying customers, an automated invite to **every** buyer at day 21, never filtered by sentiment.

## Consent and compliance

- **Existing users never opted into marketing.**
  - The first marketing email (the Pro launch) says what they'll get from now on and links to one-click opt-out.
  - Every marketing email carries the unsubscribe link.
- **New users:**
  - An unchecked opt-in for _Tips & offers_ at sign-up.
  - _Product updates_ on by default, with opt-out in Settings.
- **Privacy page** (`src/routes/{-$locale}/_pages/privacy.content.ts`):
  - Describe Loops mailing lists once they exist.
  - Remove the newsletter-table wording.
- **Account deletion** removes the Loops contact.

## Limits

On the Loops free plan: 1,000 subscribed contacts, 4,000 emails in any 30 days (all types combined), and Loops branding in every email. Paid plans lift the last two. Check what the open-source program includes. The API takes 10 requests per second.

## Rollout

Each phase ships on its own.

**Phase 0: done**

- [x] Daily cron cleanup of expired sessions and codes.
- [x] Self-serve account deletion (incl. Loops contact).

**Phase 1: move to Loops**

- [x] Code and emails.
- [ ] Everything in [Setting up Loops](#setting-up-loops).
- [ ] Remove `motionvideo.xyz`, its contacts and the `RESEND_API_KEY` secret from Resend and the Worker.

**Phase 2: contacts, consent, notification settings**

- [ ] Plan property on contacts, and a segment for accounts without a plan.
- [ ] Mailing lists _Product updates_, _Tips & offers_ and _Getting started_.
- [ ] Contact sync on sign-up and on plan changes.
- [ ] Settings toggle backed by Loops mailing lists.
- [ ] Opt-in checkbox at sign-up.
- [ ] Privacy page update; drop `newsletter_subscriber`.
- [ ] `email_preference` table, `wantsEmail()` checks, the Notifications card in Settings, "Manage email settings" footers.

**Phase 3: Pro launch**

- [ ] Create it with `loops:setup --campaign=pro-launch`.
- [ ] Send to accounts without a plan.

**Phase 4: changelog automation**

- [ ] Changelog email.
- [ ] Cron step that creates `Changelog: <slug>` campaigns.

**Phase 5: sequences**

- [ ] Events from the app.
- [ ] An email for every step.
- [ ] Workflows built in Loops.
- [ ] Payment-failed and job-ending transactional emails.

**Phase 5b: conversations**

- [ ] `conversation` and `conversation_message` tables; feedback and contact form write to them.
- [ ] Thread view and reply box in `/admin`, with "Reply and resolve"; notes on submission feature and decline.
- [ ] Outbound replies through Loops.
- [ ] Email Routing rule `reply+*` → Worker `email()` handler with signed addresses.

**Phase 6: promotions and trust**

- [ ] Reusable 3-email promo templates.
- [ ] Testimonials on `/pro`.
- [ ] Trustpilot invite automation once past ~50 paying customers.

## Open questions

1. Is there a real inbox for `aniket@motionvideo.xyz`, or do replies go to `hello@`?
2. A square photo (≥256×256) and the X handle for the signature.
3. Changelog emails: scheduled 24h ahead automatically, or created as drafts to send by hand?
4. Replies from `/admin`: send as `hello@` with Aniket's name (proposed), or from `aniket@` once that inbox exists?
5. Which plan and limits does the Loops open-source program give us?

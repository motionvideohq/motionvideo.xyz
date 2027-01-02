import { env } from "cloudflare:workers";
import {
  and,
  asc,
  count,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { SPONSOR_SLOTS } from "@/constants/sponsors";
import type { Sponsor, SponsorTier } from "@/constants/sponsors";

import { sponsorships } from "./db/sponsorship-schema";
import { getDodo, sponsorProductOf } from "./dodo";

// Server-only sponsorship logic shared by the webhook and the server
// functions. Kept out of sponsorship-functions.ts: a module the client imports
// may export only server functions, or its server imports leak into the
// client bundle.

/** How long a started checkout holds its tier's seat. */
const HOLD_MS = 30 * 60 * 1000;

/**
 * Paid runs that are not over, each taking one of its tier's SPONSOR_SLOTS
 * seats. Subscriptions on hold keep theirs while the payment is retried.
 */
const takesSeat = (now: Date) =>
  and(
    inArray(sponsorships.status, ["active", "on_hold"]),
    // One-off runs end at `endsAt`; monthly runs have none.
    or(isNull(sponsorships.endsAt), gt(sponsorships.endsAt, now))
  );

/**
 * Holds a seat of the draft's tier for HOLD_MS while its owner pays; false
 * when every seat is taken or held by someone else. An account holds one seat
 * at a time, so its other drafts let go of theirs.
 */
export const holdSponsorSeat = async (
  draft: { id: string; tier: SponsorTier },
  userId: string
): Promise<boolean> => {
  const db = drizzle(env.DB);
  const now = new Date();
  const heldUntil = new Date(now.getTime() + HOLD_MS);
  const unavailable = db.$count(
    sponsorships,
    and(
      eq(sponsorships.tier, draft.tier),
      or(
        takesSeat(now),
        and(
          eq(sponsorships.status, "unpaid"),
          gt(sponsorships.heldUntil, now),
          ne(sponsorships.userId, userId)
        )
      )
    )
  );
  const [held] = await db.batch([
    db
      .update(sponsorships)
      .set({ heldUntil })
      .where(
        and(
          eq(sponsorships.id, draft.id),
          eq(sponsorships.userId, userId),
          eq(sponsorships.tier, draft.tier),
          eq(sponsorships.status, "unpaid"),
          lt(unavailable, SPONSOR_SLOTS)
        )
      )
      .returning({ id: sponsorships.id }),
    db
      .update(sponsorships)
      .set({ heldUntil: null })
      .where(
        and(
          eq(sponsorships.userId, userId),
          eq(sponsorships.status, "unpaid"),
          ne(sponsorships.id, draft.id),
          // Only when the hold above succeeded.
          gt(
            db.$count(
              sponsorships,
              and(
                eq(sponsorships.id, draft.id),
                eq(sponsorships.heldUntil, heldUntil)
              )
            ),
            0
          )
        )
      ),
  ]);
  return held.length > 0;
};

// A checkout paid after its hold ran out can still oversell a tier; the money
// is taken by then, so a person has to refund or make room.
const reportOversold = async (tier: SponsorTier, id: string) => {
  const taken = await drizzle(env.DB).$count(
    sponsorships,
    and(eq(sponsorships.tier, tier), takesSeat(new Date()))
  );
  if (taken > SPONSOR_SLOTS) {
    console.error(
      `Sponsorship ${id} oversells ${tier}: ${taken} of ${SPONSOR_SLOTS} seats`
    );
  }
};

// A payment that found no draft to pay for: logged for a manual refund unless
// it is the one the sponsorship already runs on.
const reportUnmatched = async (id: string, paidWith: string) => {
  const [row] = await drizzle(env.DB)
    .select({
      subscriptionId: sponsorships.subscriptionId,
      paymentId: sponsorships.paymentId,
    })
    .from(sponsorships)
    .where(eq(sponsorships.id, id))
    .limit(1);
  if (row?.subscriptionId !== paidWith && row?.paymentId !== paidWith) {
    console.error(
      `${paidWith} has no unpaid sponsorship ${id} (paid by ${row?.subscriptionId ?? row?.paymentId ?? "none"})`
    );
  }
};

/**
 * Mirrors one Dodo subscription (a monthly sponsorship) onto the draft named
 * in its metadata. State comes from the API, not the webhook payload, so
 * duplicate or out-of-order deliveries converge on Dodo's current state.
 * Non-sponsor products (the webhook is business-wide) are ignored. A draft is
 * claimed only by an active subscription, so a failed attempt leaves it
 * payable. That first active state sends the creative to review; a tier change
 * sends an already submitted creative back to review.
 */
export const syncSponsorship = async (subscriptionId: string) => {
  const startedAt = new Date();
  const subscription = await getDodo().subscriptions.retrieve(subscriptionId);
  const product = sponsorProductOf(subscription.product_id);
  const id = subscription.metadata.sponsorship_id?.toString();
  if (product?.billing !== "monthly" || !id) {
    return;
  }
  const { tier, billing } = product;
  const active = subscription.status === "active";
  const synced = await drizzle(env.DB)
    .update(sponsorships)
    .set({
      subscriptionId,
      customerId: subscription.customer.customer_id,
      email: subscription.customer.email,
      // What was actually paid for, whatever the draft says by now.
      tier,
      billing,
      status: subscription.status,
      cancelAtPeriodEnd: subscription.cancel_at_next_billing_date,
      nextBillingAt: new Date(subscription.next_billing_date),
      // Only one-off runs end by date.
      endsAt: null,
      // Decided in the write, so a review made meanwhile isn't undone.
      review: sql`case when ${sponsorships.review} = 'draft' or ${sponsorships.tier} <> ${tier} then 'pending' else ${sponsorships.review} end`,
      heldUntil: null,
      syncedAt: startedAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(sponsorships.id, id),
        or(
          eq(sponsorships.subscriptionId, subscriptionId),
          active ? eq(sponsorships.status, "unpaid") : undefined
        ),
        or(isNull(sponsorships.syncedAt), lte(sponsorships.syncedAt, startedAt))
      )
    )
    .returning({ id: sponsorships.id });
  if (!active) {
    return;
  }
  await (synced.length > 0
    ? reportOversold(tier, id)
    : reportUnmatched(id, subscriptionId));
};

/**
 * Applies one Dodo payment for a one-off sponsorship to the draft named in
 * its metadata, the same way: a paid draft goes to review, a run whose own
 * payment is fully refunded is cancelled. Subscription payments and other
 * products are ignored.
 */
export const syncSponsorPayment = async (paymentId: string) => {
  const payment = await getDodo().payments.retrieve(paymentId);
  const product = payment.product_cart
    ?.map((item) => sponsorProductOf(item.product_id))
    .find((match) => match?.billing === "once");
  const id = payment.metadata.sponsorship_id?.toString();
  if (!product || !id) {
    return;
  }
  const db = drizzle(env.DB);
  const now = new Date();
  if (payment.refund_status === "full") {
    await db
      .update(sponsorships)
      .set({ status: "cancelled", updatedAt: now })
      .where(
        and(eq(sponsorships.id, id), eq(sponsorships.paymentId, paymentId))
      )
      .run();
    return;
  }
  if (payment.status === "succeeded") {
    const paid = await db
      .update(sponsorships)
      .set({
        paymentId,
        customerId: payment.customer.customer_id,
        email: payment.customer.email,
        // What was actually paid for, whatever the draft says by now.
        tier: product.tier,
        billing: product.billing,
        status: "active",
        review: "pending",
        heldUntil: null,
        updatedAt: now,
      })
      .where(and(eq(sponsorships.id, id), eq(sponsorships.status, "unpaid")))
      .returning({ id: sponsorships.id });
    await (paid.length > 0
      ? reportOversold(product.tier, id)
      : reportUnmatched(id, paymentId));
  }
};

/** Approved creatives of running sponsorships: every live placement. */
export const liveSponsors = async (): Promise<Sponsor[]> => {
  const rows = await drizzle(env.DB)
    .select()
    .from(sponsorships)
    .where(
      and(
        eq(sponsorships.status, "active"),
        eq(sponsorships.review, "approved"),
        // One-off runs end at `endsAt`; monthly runs have none.
        or(isNull(sponsorships.endsAt), gt(sponsorships.endsAt, new Date()))
      )
    )
    .orderBy(asc(sponsorships.createdAt));
  return rows.flatMap((row): Sponsor[] =>
    row.name && row.url && row.logo
      ? [
          {
            name: row.name,
            tier: row.tier,
            url: row.url,
            logo: row.logo,
            cover: row.cover,
            tagline: row.tagline ?? undefined,
            darkInvert: row.darkInvert,
          },
        ]
      : []
  );
};

/**
 * The tiers whose SPONSOR_SLOTS seats are all paid for. Seats held by someone
 * in checkout still show as free; starting a checkout checks those.
 */
export const soldOutTiers = async (): Promise<SponsorTier[]> => {
  const rows = await drizzle(env.DB)
    .select({ tier: sponsorships.tier, taken: count() })
    .from(sponsorships)
    .where(takesSeat(new Date()))
    .groupBy(sponsorships.tier);
  return rows.flatMap(({ tier, taken }) =>
    taken >= SPONSOR_SLOTS ? [tier] : []
  );
};

import { env } from "cloudflare:workers";
import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import {
  BUSINESS_SEATS,
  NO_ACCESS,
  PLAN_BILLINGS,
  PLANS,
} from "@/constants/plans";
import type { Plan, PlanAccess, PlanBilling } from "@/constants/plans";

import { planSeats, planSubscriptions } from "./db/plan-schema";
import { user as users } from "./db/schema";
import { getDodo, hasPurchased, planProductId } from "./dodo";

// Server-only plan logic shared by the webhook, /checkout and the server
// functions. Kept out of plan-functions.ts: a module the client imports may
// export only server functions, or its server imports leak into the bundle.

type PlanRow = typeof planSubscriptions.$inferSelect;

/** The plan a Dodo product sells; `undefined` for any other product. */
export const planProductOf = (
  productId: string
): { plan: Plan; billing: PlanBilling } | undefined => {
  for (const plan of PLANS) {
    for (const billing of PLAN_BILLINGS) {
      const id = planProductId(plan, billing);
      if (id && id === productId) {
        return { plan, billing };
      }
    }
  }
  return undefined;
};

/**
 * The account our checkout put in the metadata, or null once it is deleted:
 * Dodo keeps sending the old id, which the foreign key would reject.
 */
const existingUserId = (id: string | undefined) =>
  id
    ? sql<
        string | null
      >`(select ${users.id} from ${users} where ${users.id} = ${id})`
    : null;

/** Skips the write when the row already holds a later read from Dodo. */
const notStale = (startedAt: Date) =>
  or(
    isNull(planSubscriptions.syncedAt),
    lte(planSubscriptions.syncedAt, startedAt)
  );

/**
 * Mirrors one Dodo subscription (Pro or Business, monthly or annual) into
 * `plan_subscription`, keyed by subscription id. State is re-read from the
 * API, so duplicate or out-of-order deliveries converge on Dodo's current
 * state. Other products (the webhook is business-wide) are ignored.
 */
export const syncPlanSubscription = async (subscriptionId: string) => {
  const startedAt = new Date();
  const subscription = await getDodo().subscriptions.retrieve(subscriptionId);
  const product = planProductOf(subscription.product_id);
  if (!product || product.billing === "lifetime") {
    return;
  }
  const now = new Date();
  const fields = {
    userId: existingUserId(subscription.metadata.user_id?.toString()),
    email: subscription.customer.email.toLowerCase(),
    plan: product.plan,
    billing: product.billing,
    status: subscription.status,
    customerId: subscription.customer.customer_id,
    periodEnd: new Date(subscription.next_billing_date),
    cancelAtPeriodEnd: subscription.cancel_at_next_billing_date,
    syncedAt: startedAt,
    updatedAt: now,
  };
  await drizzle(env.DB)
    .insert(planSubscriptions)
    .values({
      id: crypto.randomUUID(),
      subscriptionId,
      createdAt: now,
      ...fields,
    })
    .onConflictDoUpdate({
      target: planSubscriptions.subscriptionId,
      set: fields,
      setWhere: notStale(startedAt),
    })
    .run();
};

/**
 * Records one Dodo payment for Pro lifetime: "paid" once it succeeds,
 * "refunded" after a full refund. Subscription payments and other products
 * are ignored (subscriptions sync through their own events).
 */
export const syncPlanPayment = async (paymentId: string) => {
  const startedAt = new Date();
  const payment = await getDodo().payments.retrieve(paymentId);
  const product = payment.product_cart
    ?.map((item) => planProductOf(item.product_id))
    .find((match) => match?.billing === "lifetime");
  if (!product) {
    return;
  }
  let status: "paid" | "refunded" | null = null;
  if (payment.refund_status === "full") {
    status = "refunded";
  } else if (payment.status === "succeeded") {
    status = "paid";
  }
  if (!status) {
    return;
  }
  const now = new Date();
  const fields = {
    userId: existingUserId(payment.metadata.user_id?.toString()),
    email: payment.customer.email.toLowerCase(),
    plan: product.plan,
    billing: product.billing,
    status,
    customerId: payment.customer.customer_id,
    periodEnd: null,
    cancelAtPeriodEnd: false,
    syncedAt: startedAt,
    updatedAt: now,
  };
  await drizzle(env.DB)
    .insert(planSubscriptions)
    .values({ id: crypto.randomUUID(), paymentId, createdAt: now, ...fields })
    .onConflictDoUpdate({
      target: planSubscriptions.paymentId,
      set: fields,
      setWhere: notStale(startedAt),
    })
    .run();
};

/**
 * Whether a row grants access now: a paid lifetime, or a subscription that
 * is active (or on hold while Dodo retries the payment) and not past the end
 * of the period it paid for.
 */
export const isLive = (row: PlanRow, now = Date.now()): boolean => {
  if (row.billing === "lifetime") {
    return row.status === "paid";
  }
  if (row.status !== "active" && row.status !== "on_hold") {
    return false;
  }
  return !row.periodEnd || row.periodEnd.getTime() > now;
};

/**
 * Whether Dodo can still charge for a row, with or without access: paused and
 * past-due subscriptions resume billing unless they are cancelled.
 */
export const isRenewing = (row: PlanRow): boolean =>
  row.billing !== "lifetime" &&
  !row.cancelAtPeriodEnd &&
  (row.status === "active" ||
    row.status === "on_hold" ||
    row.status === "past_due" ||
    row.status === "paused");

// Business beats Pro; among equals, lifetime beats a renewing plan.
const rank = (row: PlanRow) =>
  (row.plan === "business" ? 2 : 0) + (row.billing === "lifetime" ? 1 : 0);

const accessOf = (row: PlanRow, role: "owner" | "seat"): PlanAccess => ({
  plan: row.plan,
  billing: row.billing,
  role,
  status: row.status,
  periodEnd: row.periodEnd?.getTime() ?? null,
  cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  renewing: false,
  legacySkill: false,
});

/** Every plan row this account pays for: by account, or by its email. */
export const ownedPlanRows = (user: { id: string; email: string }) =>
  drizzle(env.DB)
    .select()
    .from(planSubscriptions)
    .where(
      or(
        eq(planSubscriptions.userId, user.id),
        and(
          isNull(planSubscriptions.userId),
          eq(planSubscriptions.email, user.email.toLowerCase())
        )
      )
    );

const bestLive = (owned: PlanRow[]) => {
  const rows = owned.filter((row) => isLive(row));
  return rows.toSorted((a, b) => rank(b) - rank(a))[0] ?? null;
};

/** The account's best live plan row as owner, if any. */
export const liveOwnedRow = async (user: { id: string; email: string }) =>
  bestLive(await ownedPlanRows(user));

/**
 * The row whose Dodo customer the billing portal opens for: one that can still
 * charge first (it may need cancelling), else the live plan.
 */
export const portalRow = async (user: { id: string; email: string }) => {
  const owned = await ownedPlanRows(user);
  return owned.find((row) => isRenewing(row)) ?? bestLive(owned);
};

/**
 * The live Business row an account holds a seat on, if any. Signing in with
 * an invited email accepts the invite.
 */
export const liveSeatRow = async (user: { id: string; email: string }) => {
  const db = drizzle(env.DB);
  const email = user.email.toLowerCase();
  const seats = await db
    .select({ seat: planSeats, row: planSubscriptions })
    .from(planSeats)
    .innerJoin(
      planSubscriptions,
      eq(planSeats.subscriptionRowId, planSubscriptions.id)
    )
    .where(or(eq(planSeats.userId, user.id), eq(planSeats.email, email)));
  const seat = seats.find(({ row }) => row.plan === "business" && isLive(row));
  if (!seat) {
    return null;
  }
  if (!seat.seat.userId) {
    await db
      .update(planSeats)
      .set({ userId: user.id, acceptedAt: new Date() })
      .where(eq(planSeats.id, seat.seat.id))
      .run();
  }
  return seat.row;
};

/**
 * What an account can use: its own live plan, else a seat on a live Business
 * plan, else nothing. `legacySkill` marks buyers of the retired Skill Bundle,
 * who keep the skill repository but not Pro.
 */
export const planAccessFor = async (user: {
  id: string;
  email: string;
}): Promise<PlanAccess> => {
  const legacySkill = await hasPurchased(user.email).catch(() => false);
  const rows = await ownedPlanRows(user);
  const renewing = rows.some((row) => isRenewing(row));
  const owned = bestLive(rows);
  if (owned) {
    return { ...accessOf(owned, "owner"), renewing, legacySkill };
  }
  const seat = await liveSeatRow(user);
  if (!seat) {
    return { ...NO_ACCESS, renewing, legacySkill };
  }
  return { ...accessOf(seat, "seat"), renewing, legacySkill };
};

/**
 * Whether an account can use Pro right now: its own live plan or a seat on a
 * live Business plan. D1 only (no Dodo call), for per-request checks such as
 * the MCP server's Pro tools.
 */
export const hasLivePlan = async (user: { id: string; email: string }) =>
  (await liveOwnedRow(user)) !== null || (await liveSeatRow(user)) !== null;

/** Seats on a Business row, oldest first. */
export const seatsOf = (rowId: string) =>
  drizzle(env.DB)
    .select()
    .from(planSeats)
    .where(eq(planSeats.subscriptionRowId, rowId))
    .orderBy(planSeats.invitedAt);

/**
 * Adds a seat unless the email has one or the plan is full (the owner counts
 * toward BUSINESS_SEATS). The batch is one transaction, so the seat is counted
 * after it is added and parallel invites can't exceed the limit.
 */
export const addSeat = async (
  rowId: string,
  email: string
): Promise<"added" | "duplicate" | "full"> => {
  const db = drizzle(env.DB);
  const id = crypto.randomUUID();
  const [added, removed] = await db.batch([
    db
      .insert(planSeats)
      .values({
        id,
        subscriptionRowId: rowId,
        email,
        invitedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: planSeats.id }),
    db
      .delete(planSeats)
      .where(
        and(
          eq(planSeats.id, id),
          gt(
            db.$count(planSeats, eq(planSeats.subscriptionRowId, rowId)),
            BUSINESS_SEATS - 1
          )
        )
      )
      .returning({ id: planSeats.id }),
  ]);
  if (added.length === 0) {
    return "duplicate";
  }
  return removed.length > 0 ? "full" : "added";
};

export const deleteSeat = async (rowId: string, seatId: string) => {
  await drizzle(env.DB)
    .delete(planSeats)
    .where(
      and(eq(planSeats.id, seatId), eq(planSeats.subscriptionRowId, rowId))
    )
    .run();
};

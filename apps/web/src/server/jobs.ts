import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { jobPosts } from "./db/job-schema";
import { getDodo, jobPlanOf } from "./dodo";

// Server-only job board logic shared by the webhook and the server functions
// (kept out of job-functions.ts so its server imports never reach the client).

/**
 * Applies one Dodo payment to the job post named in its metadata. State comes
 * from the API, not a webhook payload, so redeliveries and out-of-order events
 * converge. A paid draft moves to review; a post whose own payment is fully
 * refunded is pulled. A second payment for the same post is only logged.
 * Payments for other products (the webhook is business-wide) are ignored.
 */
export const syncJobPayment = async (paymentId: string) => {
  const payment = await getDodo().payments.retrieve(paymentId);
  const plan = payment.product_cart
    ?.map((item) => jobPlanOf(item.product_id))
    .find(Boolean);
  const jobId = payment.metadata.job_id?.toString();
  if (!plan || !jobId) {
    return;
  }
  const db = drizzle(env.DB);
  const now = new Date();
  if (payment.refund_status === "full") {
    await db
      .update(jobPosts)
      .set({ status: "refunded", updatedAt: now })
      .where(and(eq(jobPosts.id, jobId), eq(jobPosts.paymentId, paymentId)))
      .run();
    return;
  }
  if (payment.status === "succeeded") {
    const paid = await db
      .update(jobPosts)
      .set({
        // The plan actually paid for, whatever the draft said.
        plan,
        status: "pending",
        paymentId,
        paidAt: now,
        updatedAt: now,
      })
      .where(and(eq(jobPosts.id, jobId), eq(jobPosts.status, "draft")))
      .returning({ id: jobPosts.id });
    if (paid.length > 0) {
      return;
    }
    const [row] = await db
      .select({ paymentId: jobPosts.paymentId })
      .from(jobPosts)
      .where(eq(jobPosts.id, jobId))
      .limit(1);
    if (row?.paymentId !== paymentId) {
      // Paid twice, or the draft is gone; it needs a manual refund.
      console.error(
        `Payment ${paymentId} has no unpaid job post ${jobId} (paid by ${row?.paymentId ?? "none"})`
      );
    }
  }
};

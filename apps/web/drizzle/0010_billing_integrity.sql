-- Hand-edited: D1 ignores PRAGMA foreign_keys=OFF, so dropping a parent table
-- would cascade. Only plan_subscription is one; plan_seat is moved out first.
CREATE TABLE `__new_sponsorship` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`billing` text DEFAULT 'monthly' NOT NULL,
	`subscription_id` text,
	`payment_id` text,
	`customer_id` text,
	`email` text NOT NULL,
	`tier` text NOT NULL,
	`status` text NOT NULL,
	`cancel_at_period_end` integer DEFAULT false NOT NULL,
	`next_billing_at` integer,
	`ends_at` integer,
	`held_until` integer,
	`synced_at` integer,
	`name` text,
	`url` text,
	`tagline` text,
	`logo` text,
	`cover` text,
	`dark_invert` integer DEFAULT false NOT NULL,
	`category_kind` text,
	`category` text,
	`review` text DEFAULT 'draft' NOT NULL,
	`review_note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "sponsorship_billing_check" CHECK("__new_sponsorship"."billing" in ('monthly', 'once')),
	CONSTRAINT "sponsorship_tier_check" CHECK("__new_sponsorship"."tier" in ('diamond', 'gold', 'silver')),
	CONSTRAINT "sponsorship_status_check" CHECK("__new_sponsorship"."status" in ('unpaid', 'pending', 'active', 'on_hold', 'paused', 'cancelled', 'failed', 'expired', 'past_due')),
	CONSTRAINT "sponsorship_category_kind_check" CHECK("__new_sponsorship"."category_kind" in ('video', 'tool', 'studio', 'skill', 'extra')),
	CONSTRAINT "sponsorship_review_check" CHECK("__new_sponsorship"."review" in ('draft', 'pending', 'approved', 'rejected'))
);
--> statement-breakpoint
INSERT INTO `__new_sponsorship`("id", "user_id", "billing", "subscription_id", "payment_id", "customer_id", "email", "tier", "status", "cancel_at_period_end", "next_billing_at", "ends_at", "name", "url", "tagline", "logo", "cover", "dark_invert", "category_kind", "category", "review", "review_note", "created_at", "updated_at") SELECT "id", "user_id", "billing", "subscription_id", "payment_id", "customer_id", "email", "tier", "status", "cancel_at_period_end", "next_billing_at", "ends_at", "name", "url", "tagline", "logo", "cover", "dark_invert", "category_kind", "category", "review", "review_note", "created_at", "updated_at" FROM `sponsorship`;--> statement-breakpoint
DROP TABLE `sponsorship`;--> statement-breakpoint
ALTER TABLE `__new_sponsorship` RENAME TO `sponsorship`;--> statement-breakpoint
-- Drafts claimed by a subscription that never became active: payable again.
UPDATE `sponsorship` SET `status` = 'unpaid', `subscription_id` = NULL WHERE `review` = 'draft' AND `status` IN ('pending', 'failed');--> statement-breakpoint
-- Unpaid drafts of deleted accounts: nobody can reach or pay for them.
DELETE FROM `sponsorship` WHERE `user_id` IS NULL AND `status` = 'unpaid';--> statement-breakpoint
-- Billing as actually paid: only monthly runs have a subscription id, only
-- one-off runs a payment id. Monthly runs have no end date.
UPDATE `sponsorship` SET `billing` = 'monthly', `ends_at` = NULL WHERE `subscription_id` IS NOT NULL AND `billing` = 'once';--> statement-breakpoint
UPDATE `sponsorship` SET `billing` = 'once' WHERE `subscription_id` IS NULL AND `payment_id` IS NOT NULL AND `billing` = 'monthly';--> statement-breakpoint
CREATE INDEX `sponsorship_user_idx` ON `sponsorship` (`user_id`);--> statement-breakpoint
CREATE INDEX `sponsorship_email_idx` ON `sponsorship` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `sponsorship_subscription_idx` ON `sponsorship` (`subscription_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `sponsorship_payment_idx` ON `sponsorship` (`payment_id`);--> statement-breakpoint
CREATE INDEX `sponsorship_live_idx` ON `sponsorship` (`status`,`review`);--> statement-breakpoint
CREATE TABLE `__new_plan_subscription` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`email` text NOT NULL,
	`plan` text NOT NULL,
	`billing` text NOT NULL,
	`status` text NOT NULL,
	`subscription_id` text,
	`payment_id` text,
	`customer_id` text NOT NULL,
	`period_end` integer,
	`cancel_at_period_end` integer DEFAULT false NOT NULL,
	`synced_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "plan_subscription_plan_check" CHECK("__new_plan_subscription"."plan" in ('pro', 'business')),
	CONSTRAINT "plan_subscription_billing_check" CHECK("__new_plan_subscription"."billing" in ('monthly', 'annual', 'lifetime')),
	CONSTRAINT "plan_subscription_status_check" CHECK("__new_plan_subscription"."status" in ('pending', 'active', 'on_hold', 'paused', 'cancelled', 'failed', 'expired', 'past_due', 'paid', 'refunded'))
);
--> statement-breakpoint
INSERT INTO `__new_plan_subscription`("id", "user_id", "email", "plan", "billing", "status", "subscription_id", "payment_id", "customer_id", "period_end", "cancel_at_period_end", "created_at", "updated_at") SELECT "id", "user_id", "email", "plan", "billing", "status", "subscription_id", "payment_id", "customer_id", "period_end", "cancel_at_period_end", "created_at", "updated_at" FROM `plan_subscription`;--> statement-breakpoint
CREATE TABLE `__plan_seat_copy` AS SELECT * FROM `plan_seat`;--> statement-breakpoint
DROP TABLE `plan_seat`;--> statement-breakpoint
DROP TABLE `plan_subscription`;--> statement-breakpoint
ALTER TABLE `__new_plan_subscription` RENAME TO `plan_subscription`;--> statement-breakpoint
CREATE TABLE `plan_seat` (
	`id` text PRIMARY KEY NOT NULL,
	`subscription_row_id` text NOT NULL,
	`email` text NOT NULL,
	`user_id` text,
	`invited_at` integer NOT NULL,
	`accepted_at` integer,
	FOREIGN KEY (`subscription_row_id`) REFERENCES `plan_subscription`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `plan_seat`("id", "subscription_row_id", "email", "user_id", "invited_at", "accepted_at") SELECT "id", "subscription_row_id", "email", "user_id", "invited_at", "accepted_at" FROM `__plan_seat_copy`;--> statement-breakpoint
DROP TABLE `__plan_seat_copy`;--> statement-breakpoint
CREATE UNIQUE INDEX `plan_seat_subscription_email_idx` ON `plan_seat` (`subscription_row_id`,`email`);--> statement-breakpoint
CREATE INDEX `plan_seat_email_idx` ON `plan_seat` (`email`);--> statement-breakpoint
CREATE INDEX `plan_seat_user_idx` ON `plan_seat` (`user_id`);--> statement-breakpoint
CREATE INDEX `plan_subscription_user_idx` ON `plan_subscription` (`user_id`);--> statement-breakpoint
CREATE INDEX `plan_subscription_email_idx` ON `plan_subscription` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `plan_subscription_subscription_idx` ON `plan_subscription` (`subscription_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `plan_subscription_payment_idx` ON `plan_subscription` (`payment_id`);--> statement-breakpoint
CREATE TABLE `__new_community_submission` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`category` text,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`description` text NOT NULL,
	`prompt` text,
	`attribution_consent_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`featured_item_id` text,
	`reviewed_at` integer,
	CONSTRAINT "community_submission_kind_check" CHECK("__new_community_submission"."kind" in ('video', 'tool', 'studio', 'skill', 'extra')),
	CONSTRAINT "community_submission_status_check" CHECK("__new_community_submission"."status" in ('pending', 'featured', 'declined'))
);
--> statement-breakpoint
INSERT INTO `__new_community_submission`("id", "kind", "category", "name", "email", "title", "url", "description", "prompt", "attribution_consent_at", "created_at", "status", "featured_item_id", "reviewed_at") SELECT "id", "kind", "category", "name", "email", "title", "url", "description", "prompt", "attribution_consent_at", "created_at", "status", "featured_item_id", "reviewed_at" FROM `community_submission`;--> statement-breakpoint
DROP TABLE `community_submission`;--> statement-breakpoint
ALTER TABLE `__new_community_submission` RENAME TO `community_submission`;--> statement-breakpoint
CREATE INDEX `community_submission_email_idx` ON `community_submission` (`email`,`created_at`);--> statement-breakpoint
CREATE INDEX `community_submission_status_idx` ON `community_submission` (`status`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `__new_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`mood` text,
	`message` text NOT NULL,
	`page` text NOT NULL,
	`email` text,
	`user_id` text,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "feedback_mood_check" CHECK("__new_feedback"."mood" in ('love', 'okay', 'bad'))
);
--> statement-breakpoint
INSERT INTO `__new_feedback`("id", "mood", "message", "page", "email", "user_id", "created_at", "resolved_at") SELECT "id", "mood", "message", "page", lower("email"), "user_id", "created_at", "resolved_at" FROM `feedback`;--> statement-breakpoint
DROP TABLE `feedback`;--> statement-breakpoint
ALTER TABLE `__new_feedback` RENAME TO `feedback`;--> statement-breakpoint
CREATE INDEX `feedback_created_idx` ON `feedback` (`created_at`);--> statement-breakpoint
CREATE INDEX `feedback_user_idx` ON `feedback` (`user_id`);--> statement-breakpoint
CREATE TABLE `__new_bookmarks` (
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`item_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `kind`, `item_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "bookmarks_kind_check" CHECK("__new_bookmarks"."kind" in ('video', 'tool', 'studio', 'skill', 'extra'))
);
--> statement-breakpoint
INSERT INTO `__new_bookmarks`("user_id", "kind", "item_id", "created_at") SELECT "user_id", "kind", "item_id", "created_at" FROM `bookmarks`;--> statement-breakpoint
DROP TABLE `bookmarks`;--> statement-breakpoint
ALTER TABLE `__new_bookmarks` RENAME TO `bookmarks`;--> statement-breakpoint
CREATE TABLE `__new_job_post` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`plan` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`title` text NOT NULL,
	`company` text NOT NULL,
	`location` text NOT NULL,
	`remote` integer DEFAULT false NOT NULL,
	`type` text NOT NULL,
	`salary` text,
	`description` text NOT NULL,
	`apply_url` text NOT NULL,
	`logo` text,
	`payment_id` text,
	`paid_at` integer,
	`published_at` integer,
	`expires_at` integer,
	`review_note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "job_post_plan_check" CHECK("__new_job_post"."plan" in ('standard', 'featured')),
	CONSTRAINT "job_post_status_check" CHECK("__new_job_post"."status" in ('draft', 'pending', 'approved', 'rejected', 'refunded')),
	CONSTRAINT "job_post_type_check" CHECK("__new_job_post"."type" in ('full-time', 'part-time', 'contract', 'freelance'))
);
--> statement-breakpoint
INSERT INTO `__new_job_post`("id", "user_id", "plan", "status", "title", "company", "location", "remote", "type", "salary", "description", "apply_url", "logo", "payment_id", "paid_at", "published_at", "expires_at", "review_note", "created_at", "updated_at") SELECT "id", "user_id", "plan", "status", "title", "company", "location", "remote", "type", "salary", "description", "apply_url", "logo", "payment_id", "paid_at", "published_at", "expires_at", "review_note", "created_at", "updated_at" FROM `job_post`;--> statement-breakpoint
DROP TABLE `job_post`;--> statement-breakpoint
ALTER TABLE `__new_job_post` RENAME TO `job_post`;--> statement-breakpoint
CREATE INDEX `job_post_user_idx` ON `job_post` (`user_id`);--> statement-breakpoint
CREATE INDEX `job_post_live_idx` ON `job_post` (`status`,`expires_at`);
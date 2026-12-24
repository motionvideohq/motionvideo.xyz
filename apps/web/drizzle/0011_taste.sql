CREATE TABLE `taste_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`claim_token_hash` text,
	`seed` integer NOT NULL,
	`swipe_count` integer NOT NULL,
	`profile` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `taste_sessions_user_idx` ON `taste_sessions` (`user_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `taste_swipes` (
	`session_id` text NOT NULL,
	`slug` text NOT NULL,
	`verdict` text NOT NULL,
	`position` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`session_id`, `position`),
	FOREIGN KEY (`session_id`) REFERENCES `taste_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);

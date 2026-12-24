CREATE TABLE `brands` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_user_id` text NOT NULL,
	`domain` text NOT NULL,
	`name` text NOT NULL,
	`promise` text DEFAULT '' NOT NULL,
	`logo_url` text,
	`palette` text NOT NULL,
	`fonts` text NOT NULL,
	`voice_notes` text DEFAULT '' NOT NULL,
	`extraction` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `brands_owner_idx` ON `brands` (`owner_user_id`,`updated_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `brands_owner_domain_idx` ON `brands` (`owner_user_id`,`domain`);
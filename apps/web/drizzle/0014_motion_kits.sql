CREATE TABLE `motion_kit_versions` (
	`kit_id` text NOT NULL,
	`version` integer NOT NULL,
	`snapshot` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`kit_id`, `version`),
	FOREIGN KEY (`kit_id`) REFERENCES `motion_kits`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `motion_kits` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_user_id` text NOT NULL,
	`name` text NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`brand_id` text,
	`taste_session_id` text,
	`release_types` text NOT NULL,
	`rules` text NOT NULL,
	`avoid` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`taste_session_id`) REFERENCES `taste_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `motion_kits_owner_idx` ON `motion_kits` (`owner_user_id`,`updated_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `motion_kits_owner_default_idx` ON `motion_kits` (`owner_user_id`) WHERE "motion_kits"."is_default" = 1;
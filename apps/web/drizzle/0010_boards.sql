CREATE TABLE `board_items` (
	`board_id` text NOT NULL,
	`kind` text NOT NULL,
	`item_id` text NOT NULL,
	`note` text,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`board_id`, `kind`, `item_id`),
	FOREIGN KEY (`board_id`) REFERENCES `boards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `board_items_board_idx` ON `board_items` (`board_id`,`position`);--> statement-breakpoint
CREATE TABLE `boards` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`release_type` text,
	`description` text,
	`is_default` integer DEFAULT false NOT NULL,
	`is_shared` integer DEFAULT false NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `boards_user_idx` ON `boards` (`user_id`,`position`);--> statement-breakpoint
CREATE UNIQUE INDEX `boards_user_default_idx` ON `boards` (`user_id`) WHERE "boards"."is_default" = 1;--> statement-breakpoint
INSERT INTO `boards` (`id`, `user_id`, `name`, `is_default`, `is_shared`, `position`, `created_at`, `updated_at`) SELECT lower(hex(randomblob(12))), `user_id`, 'Saved', 1, 0, 0, min(`created_at`), max(`created_at`) FROM `bookmarks` GROUP BY `user_id`;--> statement-breakpoint
INSERT INTO `board_items` (`board_id`, `kind`, `item_id`, `position`, `created_at`) SELECT `boards`.`id`, `bookmarks`.`kind`, `bookmarks`.`item_id`, row_number() OVER (PARTITION BY `bookmarks`.`user_id` ORDER BY `bookmarks`.`created_at` DESC) - 1, `bookmarks`.`created_at` FROM `bookmarks` INNER JOIN `boards` ON `boards`.`user_id` = `bookmarks`.`user_id` AND `boards`.`is_default` = 1;--> statement-breakpoint
DROP TABLE `bookmarks`;
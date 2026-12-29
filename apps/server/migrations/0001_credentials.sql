CREATE TABLE `connections` (
	`id` text PRIMARY KEY NOT NULL,
	`connector` text NOT NULL,
	`name` text NOT NULL,
	`address` text NOT NULL,
	`fingerprint` text,
	`accounts` text NOT NULL,
	`settings` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`user_id` text,
	`field` text NOT NULL,
	`sealed` blob NOT NULL,
	`changed_at` text NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `credentials_own` ON `credentials` (`connection_id`,`field`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `credentials_shared` ON `credentials` (`connection_id`,`field`) WHERE "credentials"."user_id" is null;--> statement-breakpoint
CREATE INDEX `credentials_user` ON `credentials` (`user_id`);
CREATE TABLE `alert_mutes` (
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`until` text NOT NULL,
	PRIMARY KEY(`user_id`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`kind` text NOT NULL,
	`app` text,
	`thing` text NOT NULL,
	`user_id` text,
	`started_at` text NOT NULL,
	`ended_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alerts_open` ON `alerts` (`key`) WHERE "alerts"."ended_at" is null;--> statement-breakpoint
CREATE INDEX `alerts_ended` ON `alerts` (`ended_at`);--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`worked_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `task_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` text NOT NULL,
	`step` text NOT NULL,
	`at` text NOT NULL,
	`text` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `task_log_task` ON `task_log` (`task_id`,`id`);--> statement-breakpoint
CREATE TABLE `task_steps` (
	`task_id` text NOT NULL,
	`position` integer NOT NULL,
	`id` text NOT NULL,
	`state` text NOT NULL,
	`begun` integer NOT NULL,
	`result` text,
	`started_at` text,
	`ended_at` text,
	PRIMARY KEY(`task_id`, `position`),
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`input` text NOT NULL,
	`app` text,
	`thing` text NOT NULL,
	`user_id` text,
	`lock` text,
	`state` text NOT NULL,
	`problem` text,
	`created_at` text NOT NULL,
	`ended_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `tasks_state` ON `tasks` (`state`);
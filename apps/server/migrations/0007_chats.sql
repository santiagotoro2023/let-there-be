CREATE TABLE `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`chat_id` text NOT NULL,
	`place` integer NOT NULL,
	`role` text NOT NULL,
	`text` text NOT NULL,
	`thinking` text DEFAULT '' NOT NULL,
	`model` text,
	`at` text NOT NULL,
	`state` text NOT NULL,
	`problem` text,
	`facts` text,
	FOREIGN KEY (`chat_id`) REFERENCES `chats`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_messages_place` ON `chat_messages` (`chat_id`,`place`);--> statement-breakpoint
CREATE TABLE `chats` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`app` text NOT NULL,
	`title` text NOT NULL,
	`model` text NOT NULL,
	`settings` text NOT NULL,
	`created_at` text NOT NULL,
	`changed_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chats_user` ON `chats` (`user_id`,`app`,`changed_at`);
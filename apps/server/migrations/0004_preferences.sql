CREATE TABLE `preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`document` text NOT NULL,
	`previous` text,
	`version` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

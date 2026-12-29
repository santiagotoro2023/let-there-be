ALTER TABLE `connections` ADD `entry` text;--> statement-breakpoint
ALTER TABLE `connections` ADD `category` text DEFAULT 'other' NOT NULL;
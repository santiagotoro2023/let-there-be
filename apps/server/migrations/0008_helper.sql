ALTER TABLE `activity` ADD `proposed_by` text;--> statement-breakpoint
ALTER TABLE `chat_messages` ADD `steps` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `chats` ADD `kind` text DEFAULT 'chat' NOT NULL;
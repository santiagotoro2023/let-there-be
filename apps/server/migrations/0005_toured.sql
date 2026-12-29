ALTER TABLE `users` ADD `toured` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- Whoever is here already knows their way around.
UPDATE `users` SET `toured` = 1;

CREATE TABLE `execution_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`execution_id` text NOT NULL,
	`item_id` text NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`data` blob NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`execution_id`) REFERENCES `executions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `evidence_by_execution_item` ON `execution_evidence` (`execution_id`,`item_id`);
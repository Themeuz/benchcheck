PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_execution_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`execution_id` text NOT NULL,
	`item_id` text NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`data` blob,
	`storage_key` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`execution_id`) REFERENCES `executions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_execution_evidence`("id", "execution_id", "item_id", "file_name", "content_type", "size", "data", "storage_key", "created_at") SELECT "id", "execution_id", "item_id", "file_name", "content_type", "size", "data", NULL, "created_at" FROM `execution_evidence`;--> statement-breakpoint
DROP TABLE `execution_evidence`;--> statement-breakpoint
ALTER TABLE `__new_execution_evidence` RENAME TO `execution_evidence`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `evidence_by_execution_item` ON `execution_evidence` (`execution_id`,`item_id`);
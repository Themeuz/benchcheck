CREATE TABLE `checklist_categories` (
	`profile_id` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`icon` text,
	`position` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `checklist_items` (
	`profile_id` text NOT NULL,
	`id` text NOT NULL,
	`category_id` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`severity` text NOT NULL,
	`is_gate` integer DEFAULT false NOT NULL,
	`options_json` text DEFAULT '[]' NOT NULL,
	`input_json` text,
	`visible_when_json` text,
	`attachments_json` text DEFAULT '[]' NOT NULL,
	PRIMARY KEY(`profile_id`, `id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `items_by_category` ON `checklist_items` (`profile_id`,`category_id`);--> statement-breakpoint
CREATE TABLE `execution_events` (
	`execution_id` text NOT NULL,
	`seq` integer NOT NULL,
	`type` text NOT NULL,
	`item_id` text,
	`detail` text,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`execution_id`, `seq`),
	FOREIGN KEY (`execution_id`) REFERENCES `executions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `execution_item_states` (
	`execution_id` text NOT NULL,
	`item_id` text NOT NULL,
	`checked` integer DEFAULT false NOT NULL,
	`answer_option_id` text,
	`input_value` text,
	`not_applicable_reason` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`execution_id`, `item_id`),
	FOREIGN KEY (`execution_id`) REFERENCES `executions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `execution_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`execution_id` text NOT NULL,
	`item_id` text,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`execution_id`) REFERENCES `executions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notes_by_execution` ON `execution_notes` (`execution_id`);--> statement-breakpoint
CREATE TABLE `executions` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`profile_version` integer NOT NULL,
	`profile_name` text NOT NULL,
	`snapshot_json` text NOT NULL,
	`hostname` text NOT NULL,
	`asset_tag` text,
	`serial_number` text,
	`model` text,
	`technician` text NOT NULL,
	`status` text NOT NULL,
	`percent` integer DEFAULT 0 NOT NULL,
	`completed_with_pending` integer DEFAULT false NOT NULL,
	`closing_note` text DEFAULT '' NOT NULL,
	`abort_reason` text,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `executions_by_profile` ON `executions` (`profile_id`);--> statement-breakpoint
CREATE INDEX `executions_by_status` ON `executions` (`status`);--> statement-breakpoint
CREATE INDEX `executions_by_hostname` ON `executions` (`hostname`);--> statement-breakpoint
CREATE TABLE `profile_variables` (
	`profile_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`value` text NOT NULL,
	`is_secret` integer DEFAULT false NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `key`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profile_versions` (
	`profile_id` text NOT NULL,
	`version` integer NOT NULL,
	`snapshot_json` text NOT NULL,
	`published_at` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `version`),
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`has_unpublished_changes` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);

CREATE TABLE `agents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`success_rate` text DEFAULT '0' NOT NULL,
	`total_calls` integer DEFAULT 0 NOT NULL,
	`successful_calls` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_insights` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`branch_filter` text,
	`insights` text NOT NULL,
	`generated_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `call_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`time` integer NOT NULL,
	`borrower_name` text NOT NULL,
	`agent_name` text NOT NULL,
	`status` text NOT NULL,
	`duration` integer,
	`notes` text
);
--> statement-breakpoint
CREATE TABLE `cash_flow_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` integer NOT NULL,
	`type` text NOT NULL,
	`amount` real NOT NULL,
	`description` text NOT NULL,
	`category` text NOT NULL,
	`branch_name` text,
	`entity_unit` integer,
	`closing_balance` real,
	`meta` text
);
--> statement-breakpoint
CREATE INDEX `cash_flow_branch_name_date_idx` ON `cash_flow_entries` (`branch_name`,`date`);--> statement-breakpoint
CREATE TABLE `collections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity_unit` integer NOT NULL,
	`ro` text,
	`branch_name` text NOT NULL,
	`trans_amount` real NOT NULL,
	`trans_time` integer NOT NULL,
	`loan_id` integer,
	`date_stored` integer NOT NULL,
	`api_sync_id` text
);
--> statement-breakpoint
CREATE INDEX `collections_branch_name_time_idx` ON `collections` (`branch_name`,`trans_time`);--> statement-breakpoint
CREATE TABLE `daily_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`snapshot_date` text NOT NULL,
	`collections` real NOT NULL,
	`disbursements` real NOT NULL,
	`withdrawals` real NOT NULL,
	`net_cash_flow` real NOT NULL,
	`closing_balance` real NOT NULL,
	`branch_name` text NOT NULL,
	`entity_unit` integer NOT NULL,
	`created_at` integer NOT NULL,
	`status` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `snapshot_date_entity_unit_unique` ON `daily_snapshots` (`snapshot_date`,`entity_unit`);--> statement-breakpoint
CREATE TABLE `disbursements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity_unit` integer NOT NULL,
	`ro` text,
	`branch_name` text NOT NULL,
	`trans_amount` real NOT NULL,
	`trans_time` integer NOT NULL,
	`loan_id` integer,
	`disbursed_amount` real,
	`mpesa_charges` real,
	`disbursment_date` integer,
	`date_stored` integer NOT NULL,
	`api_sync_id` text
);
--> statement-breakpoint
CREATE INDEX `disbursements_branch_name_time_idx` ON `disbursements` (`branch_name`,`trans_time`);--> statement-breakpoint
CREATE TABLE `loans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`borrower_name` text NOT NULL,
	`loan_amount` real NOT NULL,
	`repaid_amount` real DEFAULT 0 NOT NULL,
	`interest_rate` real NOT NULL,
	`due_date` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`franchisee` text NOT NULL,
	`sector` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `opening_balances` (
	`id` text PRIMARY KEY NOT NULL,
	`branch_name` text NOT NULL,
	`entity_unit` integer NOT NULL,
	`amount` real NOT NULL,
	`effective_date` integer NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_tracker` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`data_type` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`synced_at` integer NOT NULL,
	`record_count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`username` text NOT NULL,
	`password` text NOT NULL,
	`email` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `withdrawals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity_unit` integer NOT NULL,
	`branch_name` text NOT NULL,
	`investor_id` integer NOT NULL,
	`amount` real NOT NULL,
	`mpesa_charges` real NOT NULL,
	`create_date` integer NOT NULL,
	`date_stored` integer NOT NULL,
	`api_sync_id` text
);

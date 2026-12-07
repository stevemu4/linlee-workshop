CREATE TABLE `account_records` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer
);
--> statement-breakpoint
CREATE INDEX `account_records_expiry` ON `account_records` (`expires_at`);
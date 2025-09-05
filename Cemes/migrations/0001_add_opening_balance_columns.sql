-- Migration: Add missing columns to daily_snapshots table
-- Date: 2025-01-17
-- Purpose: Fix Opening Balance system implementation

-- Add missing columns to daily_snapshots table
ALTER TABLE daily_snapshots 
ADD COLUMN opening_balance REAL DEFAULT 0;

ALTER TABLE daily_snapshots 
ADD COLUMN transaction_charges REAL DEFAULT 0;

-- Update existing records to have default values
UPDATE daily_snapshots 
SET opening_balance = 0, transaction_charges = 0 
WHERE opening_balance IS NULL OR transaction_charges IS NULL;

-- Add index for performance on opening balance queries
CREATE INDEX IF NOT EXISTS idx_daily_snapshots_opening_balance 
ON daily_snapshots(branch_name, snapshot_date, opening_balance);

-- Verify the migration
-- Expected result: Should show the new columns
-- SELECT * FROM pragma_table_info('daily_snapshots');



















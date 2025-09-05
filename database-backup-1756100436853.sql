-- Database Backup Created: 2025-08-25T05:40:36.854Z
-- Cleanup Configuration: {
  "startDate": "2025-08-18",
  "endDate": "2025-08-25",
  "branches": [],
  "createBackup": true,
  "validateData": true
}

-- Table: daily_snapshots (1000 records shown)
-- Sample: {
  "id": 1015,
  "snapshot_date": "2025-07-27",
  "collections": 5450,
  "disbursements": 0,
  "withdrawals": 1000000,
  "net_cash_flow": -994550,
  "closing_balance": -994550,
  "branch_name": "BISIL",
  "entity_unit": 5,
  "created_at": "2025-08-19 10:18:48.817969",
  "status": "completed",
  "opening_balance": 0,
  "transaction_charges": 0
}

-- Table: collections (1000 records shown)
-- Sample: {
  "id": 1784975,
  "entity_unit": 189,
  "ro": "WILLIAM AYILA",
  "branch_name": "BONDO",
  "trans_amount": 600,
  "trans_time": "2025-07-31 21:32:30.457",
  "loan_id": 0,
  "date_stored": "2025-08-18 12:06:31.871",
  "api_sync_id": "perfect_bondo_2025-07-31_c_122"
}

-- Table: disbursements (1000 records shown)
-- Sample: {
  "id": 217428,
  "entity_unit": 189,
  "ro": "Synthetic Customer",
  "branch_name": "BONDO",
  "trans_amount": 5988,
  "trans_time": "2025-08-18 14:00:00",
  "loan_id": 44382,
  "disbursed_amount": 5988,
  "mpesa_charges": null,
  "disbursment_date": "2025-08-18 14:00:00",
  "date_stored": "2025-08-22 08:47:47.274992",
  "api_sync_id": null
}

-- Table: withdrawals (1000 records shown)
-- Sample: {
  "id": 8063,
  "entity_unit": 49,
  "branch_name": "MARIGAT",
  "investor_id": 40,
  "amount": 15000,
  "mpesa_charges": 0,
  "create_date": "2025-08-05 14:23:34.283",
  "date_stored": "2025-08-05 14:32:12.09",
  "api_sync_id": "withdrawals_49_1754393532090_pq6dgx6jn"
}

-- Table: cash_flow_entries (0 records shown)


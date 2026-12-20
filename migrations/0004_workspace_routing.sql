-- Historical operations without a target belong to the legacy Personal ledger.
ALTER TABLE notification_ingest_events ADD COLUMN workspace_id TEXT;

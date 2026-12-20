-- Keep already shared household ledgers shared. New links only expose the dedicated shared ledger.
-- Personal remains at the JSON root to preserve all original IDs, balances and relationships.
UPDATE vaults
SET data_json = json_set(data_json, '$.sharedPersonal', json('true')),
    version = version + 1
WHERE json_valid(data_json) AND json_type(data_json, '$.sharedPersonal') IS NULL
  AND EXISTS (SELECT 1 FROM users WHERE users.shared_vault_id = vaults.id AND users.id <> vaults.owner_user_id);

ALTER TABLE auto_transaction_ops ADD COLUMN actor_id TEXT;
CREATE INDEX idx_auto_actor ON auto_transaction_ops(vault_id,actor_id,seq);

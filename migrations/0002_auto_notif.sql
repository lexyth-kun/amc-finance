-- Auto-Catat Notifikasi. Migrasi ini hanya menambah tabel; tidak ada data lama yang diubah.

-- HP yang boleh mengirim notifikasi. Setiap HP punya kunci HMAC sendiri.
CREATE TABLE IF NOT EXISTS notification_devices (
  device_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL,
  hmac_secret TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  last_heartbeat_at INTEGER,
  last_event_at INTEGER,
  battery_level INTEGER CHECK (battery_level IS NULL OR battery_level BETWEEN 0 AND 100),
  charging INTEGER,
  app_version TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_devices_user ON notification_devices (user_id);

-- Pengaturan per bank / e-wallet milik pengguna.
CREATE TABLE IF NOT EXISTS notification_rules (
  user_id TEXT NOT NULL,
  provider_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  package_names_json TEXT NOT NULL DEFAULT '[]',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  mode TEXT NOT NULL DEFAULT 'auto_post' CHECK (mode IN ('auto_post', 'review_first')),
  default_account_id TEXT,
  default_category_id TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, provider_key)
);

-- Setiap notifikasi yang lolos filter rahasia, termasuk yang diblokir sebagai duplikat (log audit).
CREATE TABLE IF NOT EXISTS notification_ingest_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  vault_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  provider_family TEXT NOT NULL,
  notif_key TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body_sanitized TEXT NOT NULL DEFAULT '',
  body_hash TEXT NOT NULL,
  posted_at INTEGER NOT NULL,          -- epoch ms, waktu notifikasi muncul di HP
  tz_offset_min INTEGER NOT NULL DEFAULT 420,
  received_at INTEGER NOT NULL,
  parsed_direction TEXT CHECK (parsed_direction IS NULL OR parsed_direction IN ('expense', 'income')),
  parsed_amount INTEGER CHECK (parsed_amount IS NULL OR parsed_amount > 0),
  parsed_fee INTEGER NOT NULL DEFAULT 0,
  parsed_counterparty TEXT,
  parsed_ref_id TEXT,
  parsed_kind TEXT NOT NULL DEFAULT 'other',
  mentions_json TEXT NOT NULL DEFAULT '[]',
  semantic_hash TEXT,
  confidence TEXT NOT NULL DEFAULT 'low',
  status TEXT NOT NULL CHECK (status IN (
    'received', 'auto_posted', 'needs_review', 'duplicate_suppressed',
    'transfer_matched', 'ignored_non_tx', 'rejected'
  )),
  reason TEXT NOT NULL DEFAULT '',
  account_id TEXT,
  category_id TEXT,
  linked_transaction_id TEXT,
  duplicate_of_event_id TEXT,
  transfer_group_id TEXT,
  transfer_peer_event_id TEXT,         -- pasangan transfer: sudah digabung atau sekadar ditawarkan
  no_transfer INTEGER NOT NULL DEFAULT 0,
  resolution TEXT,                     -- approved | dismissed | separate | merged | not_transfer
  resolved_at INTEGER,
  claim_token TEXT
);

-- Lapis 1 anti-ganda: kiriman ulang notifikasi yang persis sama ditolak oleh database.
CREATE UNIQUE INDEX IF NOT EXISTS uq_notif_event_exact
  ON notification_ingest_events (device_id, package_name, notif_key, posted_at, body_hash);
CREATE INDEX IF NOT EXISTS idx_notif_event_window ON notification_ingest_events (user_id, posted_at);
CREATE INDEX IF NOT EXISTS idx_notif_event_status ON notification_ingest_events (user_id, status, seq);
CREATE INDEX IF NOT EXISTS idx_notif_event_ref
  ON notification_ingest_events (user_id, provider_family, parsed_ref_id) WHERE parsed_ref_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_event_vault ON notification_ingest_events (vault_id, posted_at);

-- Aliran perubahan transaksi dari server ke aplikasi. Hanya ditambah, tidak pernah diubah,
-- jadi tidak bisa bertabrakan dengan vault yang ditulis utuh oleh aplikasi.
CREATE TABLE IF NOT EXISTS auto_transaction_ops (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  vault_id TEXT NOT NULL,
  op_key TEXT NOT NULL UNIQUE,
  op TEXT NOT NULL CHECK (op IN ('upsert', 'patch', 'delete')),
  transaction_id TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auto_ops_vault ON auto_transaction_ops (vault_id, seq);

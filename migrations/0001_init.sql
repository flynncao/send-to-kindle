CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  telegram_user_id INTEGER PRIMARY KEY,
  chat_id INTEGER NOT NULL,
  gmail_address TEXT,
  gmail_refresh_token_enc TEXT,
  kindle_address TEXT,
  cumulative_bytes INTEGER NOT NULL DEFAULT 0,
  cumulative_count INTEGER NOT NULL DEFAULT 0,
  remaining_baseline_bytes INTEGER,
  awaiting TEXT NOT NULL DEFAULT 'none',
  bot_token_enc TEXT,
  bot_username TEXT,
  bot_webhook_secret_enc TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sent_records (
  id TEXT PRIMARY KEY,
  telegram_user_id INTEGER NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sent_at TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS queue (
  id TEXT PRIMARY KEY,
  telegram_user_id INTEGER NOT NULL,
  chat_id INTEGER NOT NULL,
  telegram_file_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  mime_type TEXT,
  bot_role TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS processed_updates (
  bot_role TEXT NOT NULL,
  update_id INTEGER NOT NULL,
  processed_at TEXT NOT NULL,
  PRIMARY KEY (bot_role, update_id)
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  telegram_user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sent_user ON sent_records (telegram_user_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_queue_status ON queue (status, created_at);

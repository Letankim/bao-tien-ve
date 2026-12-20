CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  business_name TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'trial',
  trial_ends_at TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'active',
  status_reason TEXT,
  status_updated_at TEXT,
  last_login_at TEXT,
  created_at TEXT NOT NULL
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';
ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_updated_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TEXT;

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  ingest_api_key TEXT NOT NULL UNIQUE,
  sepay_api_key TEXT,
  casso_secret TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS zalo_bots (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_encrypted TEXT NOT NULL,
  webhook_secret TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS zalo_groups (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  bot_id TEXT NOT NULL REFERENCES zalo_bots(id) ON DELETE CASCADE,
  chat_id TEXT,
  name TEXT NOT NULL,
  link_code TEXT UNIQUE,
  link_code_expires_at TEXT,
  notify_in INTEGER NOT NULL DEFAULT 1,
  notify_out INTEGER NOT NULL DEFAULT 0,
  show_balance INTEGER NOT NULL DEFAULT 0,
  account_filter TEXT,
  va_filter TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS va_aliases (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  va_code TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(shop_id, va_code)
);

CREATE TABLE IF NOT EXISTS raw_logs (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  parse_status TEXT NOT NULL,
  error_message TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  dedup_hash TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT,
  va_code TEXT,
  va_label TEXT,
  direction TEXT NOT NULL,
  amount BIGINT NOT NULL,
  balance BIGINT,
  content TEXT,
  reference_code TEXT,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(shop_id, dedup_hash)
);

CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES zalo_groups(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  message_text TEXT NOT NULL,
  response_body TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  shop_id TEXT,
  action TEXT NOT NULL,
  target_id TEXT,
  ip TEXT,
  user_agent TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_shops_user_id ON shops(user_id);
CREATE INDEX IF NOT EXISTS idx_zalo_bots_shop_id ON zalo_bots(shop_id);
CREATE INDEX IF NOT EXISTS idx_zalo_groups_shop_id ON zalo_groups(shop_id);
CREATE INDEX IF NOT EXISTS idx_zalo_groups_bot_id ON zalo_groups(bot_id);
CREATE INDEX IF NOT EXISTS idx_transactions_shop_created ON transactions(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_raw_logs_shop_created ON raw_logs(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_deliveries_tx_id ON deliveries(transaction_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_shop_created ON audit_logs(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at);
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, status);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

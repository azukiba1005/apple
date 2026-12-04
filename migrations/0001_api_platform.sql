-- =============================================================================
-- Apple Price Atlas: Public REST API v1 & Developer Console Schema (Cloudflare D1)
-- Migration: 0001_api_platform.sql
--
-- 適用コマンド:
--   ローカル開発: npx wrangler d1 migrations apply apple-price-atlas-db --local
--   本番環境    : npx wrangler d1 migrations apply apple-price-atlas-db --remote
-- =============================================================================

-- 1. allowed_users: Cloudflare Access 許可メンバー＆3段階ロール管理
-- ※ 環境変数 OWNER_EMAIL のメールアドレスは初回アクセス時に自動で role='owner' として登録（ブートストラップ）
CREATE TABLE IF NOT EXISTS allowed_users (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'user')),
  display_name TEXT,
  note TEXT,
  added_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_allowed_users_role
  ON allowed_users(role);

-- 2. api_keys: APIキー管理（平文キーは発行時の1回のみ返却し、DBにはSHA-256ハッシュ値のみ保存）
-- link_mode:
--   'default' : 運営者のもしもアフィリエイトURL（https://af.moshimo.com/...）を返却
--   'direct'  : 独自アフィリエイト変換用／アフィリエイトなしの純粋な正規化済み直リンクを返却
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  link_mode TEXT NOT NULL DEFAULT 'default' CHECK (link_mode IN ('default', 'direct')),
  request_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user_email
  ON api_keys(user_email);

CREATE INDEX IF NOT EXISTS idx_api_keys_active
  ON api_keys(user_email, revoked_at);

-- 3. rate_limits: 分単位レート制限カウンター（owner は完全免除、admin: 300/min、user: 60/min）
CREATE TABLE IF NOT EXISTS rate_limits (
  key_id TEXT NOT NULL,
  window_minute INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key_id, window_minute)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window
  ON rate_limits(window_minute);

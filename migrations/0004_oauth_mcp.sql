-- =============================================================================
-- Apple Price Atlas: Remote MCP OAuth 2.1 / RFC 7591 Schema (Cloudflare D1)
-- Migration: 0004_oauth_mcp.sql
--
-- 適用コマンド:
--   ローカル開発: npx wrangler d1 migrations apply apple-price-atlas-db --local
--   本番環境    : npx wrangler d1 migrations apply apple-price-atlas-db --remote
--
-- セキュリティ方針:
--   client_secret / 認可コード / access_token / refresh_token の平文は一切保存せず、
--   すべて SHA-256 ハッシュ値（64文字16進数）のみを保存する。
-- =============================================================================

-- 1. oauth_clients: RFC 7591 動的クライアント登録情報
CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id TEXT PRIMARY KEY,
  client_secret_hash TEXT,
  client_name TEXT NOT NULL,
  redirect_uris_json TEXT NOT NULL,
  token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 2. oauth_auth_requests: 認可画面の一時セッション（有効期限10分 / expires_at は Unix ms）
CREATE TABLE IF NOT EXISTS oauth_auth_requests (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  state TEXT,
  scope TEXT,
  code_challenge TEXT NOT NULL,
  code_challenge_method TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_oauth_auth_requests_expires_at
  ON oauth_auth_requests(expires_at);

CREATE INDEX IF NOT EXISTS idx_oauth_auth_requests_client_id
  ON oauth_auth_requests(client_id);

-- 3. oauth_codes: 使い捨て認可コード（有効期限5分 / SHA-256 ハッシュ保存）
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  api_key_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  scope TEXT,
  code_challenge TEXT NOT NULL,
  code_challenge_method TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_oauth_codes_expires_at
  ON oauth_codes(expires_at);

CREATE INDEX IF NOT EXISTS idx_oauth_codes_api_key_id
  ON oauth_codes(api_key_id);

-- 4. oauth_tokens: OAuth トークン（access: 30日 / refresh: 180日 / SHA-256 ハッシュ保存）
CREATE TABLE IF NOT EXISTS oauth_tokens (
  id TEXT PRIMARY KEY,
  access_token_hash TEXT NOT NULL UNIQUE,
  refresh_token_hash TEXT UNIQUE,
  client_id TEXT NOT NULL,
  api_key_id TEXT NOT NULL,
  scope TEXT,
  access_expires_at INTEGER NOT NULL,
  refresh_expires_at INTEGER,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_oauth_tokens_api_key_id
  ON oauth_tokens(api_key_id);

CREATE INDEX IF NOT EXISTS idx_oauth_tokens_access_expires_at
  ON oauth_tokens(access_expires_at);

CREATE INDEX IF NOT EXISTS idx_oauth_tokens_client_id
  ON oauth_tokens(client_id);

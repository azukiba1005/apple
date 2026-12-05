-- =============================================================================
-- Apple Price Atlas: API Application & Review Workflow Schema (Cloudflare D1)
-- Migration: 0002_api_applications.sql
--
-- 適用コマンド:
--   ローカル開発: npx wrangler d1 migrations apply apple-price-atlas-db --local
--   本番環境    : npx wrangler d1 migrations apply apple-price-atlas-db --remote
-- =============================================================================

CREATE TABLE IF NOT EXISTS api_applications (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  applicant_name TEXT NOT NULL,
  website_or_sns TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  reject_reason TEXT,
  discord_message_id TEXT,
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_api_applications_status_created
  ON api_applications(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_api_applications_email
  ON api_applications(email);

CREATE INDEX IF NOT EXISTS idx_api_applications_ip_created
  ON api_applications(ip_hash, created_at);

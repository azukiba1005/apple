-- =============================================================================
-- Apple Price Atlas: Slack / Multi-Channel Application Notification References (Cloudflare D1)
-- Migration: 0003_slack_notifications.sql
--
-- 適用コマンド:
--   ローカル開発: npx wrangler d1 migrations apply apple-price-atlas-db --local
--   本番環境    : npx wrangler d1 migrations apply apple-price-atlas-db --remote
-- =============================================================================

-- Web管理画面・Slack・Discord 間で審査ステータスを双方向同期するための通知メッセージ参照テーブル
-- （Slack chat.update に必要な正規化済み channel_id と message ts を冪等に保持）
CREATE TABLE IF NOT EXISTS api_application_notifications (
  application_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('slack', 'discord')),
  channel_id TEXT,
  message_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (application_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_api_app_notifications_platform
  ON api_application_notifications(platform, updated_at DESC);

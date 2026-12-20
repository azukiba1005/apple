/**
 * Apple Price Atlas: Slack Web API (chat.postMessage / chat.update) & Incoming Webhook / Block Kit / Interactivity 共通モジュール
 *
 * - Cloudflare Pages Functions (Workers Runtime) および Node.js 20+ で外部依存ゼロ動作
 * - azarin.me と同一の Slack App (SLACK_BOT_TOKEN / SLACK_SIGNING_SECRET) を共有し、
 *   チャンネルID (SLACK_CHANNEL_ID または APPLE_SLACK_CHANNEL_ID) のみ分けて運用可能
 * - NOTIFICATION_PROVIDER ('auto' | 'slack' | 'discord' | 'both' | 'none') による通知先の切り替え・併用に対応
 * - Web Crypto API (HMAC-SHA256 + 定数時間比較) による Slack Interactivity 署名検証を実装
 */
import { isPlaceholderConfigValue, readEnv } from './api-platform.mjs';

export const SLACK_API_BASE = 'https://slack.com/api';
export const SLACK_SIGNATURE_VERSION = 'v0';
export const SLACK_MAX_TIMESTAMP_SKEW_SECONDS = 300;

export const SLACK_ACTION_APPROVE_APP = 'apa_approve_app';
export const SLACK_ACTION_REJECT_APP = 'apa_reject_app';
export const SLACK_ACTION_OPEN_PORTAL = 'apa_open_portal';
export const SLACK_REVIEW_BLOCK_ID = 'apa_application_review';

const VALID_NOTIFICATION_PROVIDERS = new Set(['auto', 'slack', 'discord', 'both', 'none']);

/* ============================================================================
 * 1. 環境変数・プレースホルダー判定 ＆ 通知プロバイダー解決
 * ============================================================================ */

export function isPlaceholderSlackValue(raw) {
  const s = String(raw ?? '').trim();
  if (isPlaceholderConfigValue(s)) return true;
  if (/^xox[abprs]-(?:your|0+|x+|placeholder|example)/i.test(s)) return true;
  if (/^[CGD]0{7,}$/i.test(s)) return true;
  if (/^https:\/\/hooks\.slack\.com\/services\/T0+\/B0+\/X+$/i.test(s)) return true;
  return false;
}

export function resolveSlackBotToken(env) {
  const token = readEnv(env, 'SLACK_BOT_TOKEN');
  return isPlaceholderSlackValue(token) ? '' : token;
}

/**
 * Slack 送信先チャンネルIDを解決する。
 * azarin.me と同一の Slack App（SLACK_BOT_TOKEN）を使い回す構成において、
 * Cloudflare Pages プロジェクト別の `SLACK_CHANNEL_ID`、または共通環境ファイルでの `APPLE_SLACK_CHANNEL_ID` の両方に対応。
 */
export function resolveSlackChannelId(env, explicitChannelId = '') {
  const explicit = String(explicitChannelId ?? '').trim();
  if (explicit && !isPlaceholderSlackValue(explicit)) return explicit;

  const projectSpecific = readEnv(env, 'APPLE_SLACK_CHANNEL_ID');
  if (!isPlaceholderSlackValue(projectSpecific)) return projectSpecific;

  const standard = readEnv(env, 'SLACK_CHANNEL_ID');
  if (!isPlaceholderSlackValue(standard)) return standard;

  return '';
}

export function resolveSlackSigningSecret(env) {
  const secret = readEnv(env, 'SLACK_SIGNING_SECRET');
  return isPlaceholderSlackValue(secret) ? '' : secret;
}

export function resolveSlackWebhookUrl(env) {
  const url = readEnv(env, 'SLACK_WEBHOOK_URL');
  if (isPlaceholderSlackValue(url)) return '';
  if (!/^https:\/\/hooks\.slack\.com\/services\//i.test(url)) return '';
  return url;
}

export function isSlackBotConfigured(env) {
  return Boolean(resolveSlackBotToken(env) && resolveSlackChannelId(env));
}

export function isSlackWebhookConfigured(env) {
  return Boolean(resolveSlackWebhookUrl(env));
}

export function isSlackConfigured(env) {
  return isSlackBotConfigured(env) || isSlackWebhookConfigured(env);
}

/**
 * 環境変数 NOTIFICATION_PROVIDER ('auto' | 'slack' | 'discord' | 'both' | 'none') に基づき、
 * 送信対象プロバイダーを決定する（未設定時は 'auto' ＝ 設定済みのチャネルへ自動送信・併用可）。
 */
export function resolveNotificationTargets(env, { discordConfigured = false } = {}) {
  const rawMode = readEnv(env, 'NOTIFICATION_PROVIDER').toLowerCase();
  const providerMode = VALID_NOTIFICATION_PROVIDERS.has(rawMode) ? rawMode : 'auto';
  const slackReady = isSlackConfigured(env);

  if (providerMode === 'none') {
    return { providerMode, slack: false, discord: false };
  }
  if (providerMode === 'slack') {
    return { providerMode, slack: slackReady, discord: false };
  }
  if (providerMode === 'discord') {
    return { providerMode, slack: false, discord: Boolean(discordConfigured) };
  }
  if (providerMode === 'both') {
    return { providerMode, slack: slackReady, discord: Boolean(discordConfigured) };
  }
  // 'auto': 設定されているプロバイダーすべてを有効化（Slack単独 / Discord単独 / 両方併用 いずれも自動対応）
  return {
    providerMode: 'auto',
    slack: slackReady,
    discord: Boolean(discordConfigured),
  };
}

/* ============================================================================
 * 2. Slack Block Kit ペイロード構築（mrkdwn エスケープ・インジェクション対策込み）
 * ============================================================================ */

export function escapeSlackMrkdwn(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function truncateText(str, maxLen = 900) {
  const s = String(str ?? '').trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function resolveSourceLabel(source) {
  if (source === 'slack') return 'Slack';
  if (source === 'discord') return 'Discord';
  return 'Web管理画面';
}

/**
 * API利用申請用の Slack Block Kit メッセージ（chat.postMessage / chat.update / response_url 共通）を構築する。
 * ※ Slack Block Kit の button 要素は disabled 属性を持たないため、承認・却下完了後はアクションボタンを取り除き、
 *   管理画面リンクボタンとステータス表示へ置き換えることで二重押下と invalid_blocks エラーを防止する。
 */
export function buildSlackApplicationPayload({
  application,
  source = 'web',
  accessSync = null,
  emailDelivery = null,
  portalUrl = 'https://apple.azarin.me/?view=developers&tab=applications',
  includeComponents = true,
}) {
  const status = application?.status || 'pending';
  const isPending = status === 'pending';
  const isApproved = status === 'approved';

  const headerText = isPending
    ? '📩 Apple Price Atlas API 新規利用申請'
    : isApproved
      ? '✅ Apple Price Atlas API 利用申請 — 承認済み'
      : '❌ Apple Price Atlas API 利用申請 — 却下済み';

  const safeName = escapeSlackMrkdwn(truncateText(application?.applicantName || '—', 180));
  const safeEmail = escapeSlackMrkdwn(truncateText(application?.email || '—', 200));
  const safeWebsite = escapeSlackMrkdwn(truncateText(application?.websiteOrSns || '—', 500));
  const safePurpose = escapeSlackMrkdwn(truncateText(application?.purpose || '—', 1400));
  const safeReviewer = escapeSlackMrkdwn(truncateText(application?.reviewedBy || 'admin', 120));

  let statusLines = ['⏳ *審査ステータス:* 審査待ち（下のボタンまたはWeb管理画面からワンクリックで処理できます）'];
  if (isApproved) {
    const viaLabel = resolveSourceLabel(source);
    statusLines = [`✅ *審査ステータス:* ${viaLabel}で承認済み（担当: \`${safeReviewer}\`）`];
    if (accessSync) {
      if (accessSync.synced) {
        statusLines.push(
          `🔐 Cloudflare Access ポリシー自動同期完了（許可メンバー数: *${Number(accessSync.memberCount ?? 0)}件*）`,
        );
      } else if (accessSync.skipped) {
        statusLines.push('ℹ️ D1 登録完了（`CF_API_TOKEN` 未設定のため Access 同期スキップ）');
      } else if (accessSync.error) {
        statusLines.push(
          `⚠️ D1 登録完了（Access API 同期警告: ${escapeSlackMrkdwn(truncateText(accessSync.error, 180))}）`,
        );
      }
    }
    if (emailDelivery) {
      if (emailDelivery.sent) {
        statusLines.push('📧 承認通知メール送信済み（Resend）');
      } else if (emailDelivery.skipped) {
        statusLines.push(
          `📭 ${escapeSlackMrkdwn(emailDelivery.reason || 'メール送信スキップ（APIキー未設定）')}`,
        );
      } else if (emailDelivery.error) {
        statusLines.push(
          `⚠️ 承認通知メール送信失敗（${escapeSlackMrkdwn(truncateText(emailDelivery.error, 140))}）`,
        );
      }
    }
  } else if (status === 'rejected') {
    const viaLabel = resolveSourceLabel(source);
    statusLines = [`❌ *審査ステータス:* ${viaLabel}で却下済み（担当: \`${safeReviewer}\`）`];
    if (application?.rejectReason) {
      statusLines.push(
        `📝 理由: ${escapeSlackMrkdwn(truncateText(application.rejectReason, 240))}`,
      );
    }
  }

  const fallbackText = `${headerText} | ${application?.applicantName || '—'} (${application?.email || '—'})`;
  const appIdStr = String(application?.id || '');
  const timestampIso =
    application?.reviewedAt || application?.createdAt || new Date().toISOString();

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: headerText,
        emoji: true,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*お名前 / ハンドルネーム*\n${safeName}`,
        },
        {
          type: 'mrkdwn',
          text: `*申請メールアドレス（Access用）*\n\`${safeEmail}\``,
        },
      ],
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*利用予定サイト / SNS*\n${safeWebsite}`,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*利用目的・実装予定の内容*\n${safePurpose}`,
      },
    },
    {
      type: 'divider',
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: statusLines.join('\n'),
      },
    },
  ];

  if (isPending && includeComponents && appIdStr) {
    blocks.push({
      type: 'actions',
      block_id: SLACK_REVIEW_BLOCK_ID,
      elements: [
        {
          type: 'button',
          style: 'primary',
          text: {
            type: 'plain_text',
            text: '承認してAccessに追加',
            emoji: true,
          },
          action_id: SLACK_ACTION_APPROVE_APP,
          value: appIdStr,
        },
        {
          type: 'button',
          style: 'danger',
          text: {
            type: 'plain_text',
            text: '却下する',
            emoji: true,
          },
          action_id: SLACK_ACTION_REJECT_APP,
          value: appIdStr,
        },
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: '管理画面を開く',
            emoji: true,
          },
          action_id: SLACK_ACTION_OPEN_PORTAL,
          url: portalUrl,
        },
      ],
    });
  } else {
    blocks.push({
      type: 'actions',
      block_id: `${SLACK_REVIEW_BLOCK_ID}_link`,
      elements: [
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: '管理画面を開く',
            emoji: true,
          },
          action_id: SLACK_ACTION_OPEN_PORTAL,
          url: portalUrl,
        },
      ],
    });
  }

  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `Application ID: \`${escapeSlackMrkdwn(appIdStr || '—')}\`  •  Timestamp: \`${escapeSlackMrkdwn(timestampIso)}\``,
      },
    ],
  });

  return {
    text: fallbackText,
    blocks,
  };
}

/* ============================================================================
 * 3. Slack Web API (chat.postMessage / chat.update) ＆ Incoming Webhook 送信クライアント
 * ============================================================================ */

/**
 * 汎用 Slack 通知送信ヘルパー（エラー通知・バッチ更新通知・カスタムBlock Kit送信にも利用可能）
 */
export async function sendSlackNotification({
  text,
  blocks,
  channelId: explicitChannelId = '',
  env,
}) {
  const botToken = resolveSlackBotToken(env);
  const channelId = resolveSlackChannelId(env, explicitChannelId);

  if (botToken && channelId) {
    const res = await fetch(`${SLACK_API_BASE}/chat.postMessage`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${botToken}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        channel: channelId,
        text: String(text ?? ''),
        ...(Array.isArray(blocks) && blocks.length > 0 ? { blocks } : {}),
        unfurl_links: false,
        unfurl_media: false,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      throw new Error(
        `Slack chat.postMessage 送信失敗: ${data?.error || `HTTP ${res.status}`}`.trim(),
      );
    }

    return {
      sent: true,
      skipped: false,
      mode: 'bot',
      channelId: String(data.channel || channelId),
      messageTs: data.ts ? String(data.ts) : null,
    };
  }

  const webhookUrl = resolveSlackWebhookUrl(env);
  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        text: String(text ?? ''),
        ...(Array.isArray(blocks) && blocks.length > 0 ? { blocks } : {}),
      }),
    });

    if (!res.ok) {
      const errBody = (await res.text().catch(() => '')).slice(0, 120);
      throw new Error(`Slack Incoming Webhook 送信失敗: HTTP ${res.status} ${errBody}`.trim());
    }

    return {
      sent: true,
      skipped: false,
      mode: 'webhook',
      channelId: null,
      messageTs: null,
    };
  }

  return {
    sent: false,
    skipped: true,
    mode: 'none',
    channelId: null,
    messageTs: null,
  };
}

/**
 * データ更新バッチ（build-products.mjs 等）向けの欠損・未登録検知 Slack Block Kit ペイロードを構築する。
 * 対象製品は最大15件まで一覧表示し、超過分は件数サマリーで表示する。
 */
export function buildDataHealthAlertSlackPayload({
  missingMasterProducts = [],
  incompleteCurrentProducts = [],
  source = 'scripts/build-products.mjs',
} = {}) {
  const missingList = Array.isArray(missingMasterProducts) ? missingMasterProducts : [];
  const incompleteList = Array.isArray(incompleteCurrentProducts) ? incompleteCurrentProducts : [];
  const MAX_DISPLAY_ITEMS = 15;

  const itemLines = [
    ...missingList.map((p) => {
      const safeId = escapeSlackMrkdwn(p?.id || 'unknown');
      const safeName = escapeSlackMrkdwn(truncateText(p?.name || p?.id || '—', 80));
      const safeCat = escapeSlackMrkdwn(p?.category || '—');
      const relLabel = p?.releaseDate ? ` / ${escapeSlackMrkdwn(p.releaseDate)}` : '';
      const statusLabel = p?.isDiscontinued ? '終売' : '現行';
      return `• \`[辞書未登録]\` *${safeName}* (\`${safeId}\` / ${safeCat}${relLabel} / ${statusLabel})`;
    }),
    ...incompleteList.map((p) => {
      const safeId = escapeSlackMrkdwn(p?.id || 'unknown');
      const safeName = escapeSlackMrkdwn(truncateText(p?.name || p?.id || '—', 80));
      const safeCat = escapeSlackMrkdwn(p?.category || '—');
      const fieldsLabel =
        Array.isArray(p?.missingFields) && p.missingFields.length > 0
          ? escapeSlackMrkdwn(p.missingFields.join(', '))
          : '直販価格または主要スペック欠損';
      return `• \`[現行データ欠損]\` *${safeName}* (\`${safeId}\` / ${safeCat}) — 欠損: \`${fieldsLabel}\``;
    }),
  ];

  const shownLines = itemLines.slice(0, MAX_DISPLAY_ITEMS);
  const overflowCount = Math.max(0, itemLines.length - MAX_DISPLAY_ITEMS);
  if (overflowCount > 0) {
    shownLines.push(`…他 *${overflowCount}件*（合計 *${itemLines.length}件*）`);
  }

  const headerText = '⚠️ Apple Price Atlas データ欠損・未登録検知';
  const fallbackText = `${headerText} | 辞書未登録: ${missingList.length}件 / 現行モデル欠損: ${incompleteList.length}件`;
  const safeSource = escapeSlackMrkdwn(truncateText(source || 'scripts/build-products.mjs', 120));
  const timestampIso = new Date().toISOString();

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: headerText,
        emoji: true,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*マスター辞書未登録*\n*${missingList.length}件*`,
        },
        {
          type: 'mrkdwn',
          text: `*現行モデルの価格/スペック欠損*\n*${incompleteList.length}件*`,
        },
      ],
    },
    {
      type: 'divider',
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: truncateText(
          `*検知対象モデル一覧（最大${MAX_DISPLAY_ITEMS}件表示）*\n${shownLines.join('\n') || 'なし'}`,
          2900,
        ),
      },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `Source: \`${safeSource}\`  •  Timestamp: \`${escapeSlackMrkdwn(timestampIso)}\``,
        },
      ],
    },
  ];

  return {
    text: fallbackText,
    blocks,
  };
}

/**
 * データ更新バッチでスペック辞書未登録や現行モデルの価格・主要スペック欠損を検知した際に Slack 通知を送信する。
 * Slack トークン／Webhook が未設定（または NOTIFICATION_PROVIDER で無効化）の場合は例外を投げず `{ sent: false, skipped: true }` を返す。
 */
export async function sendDataHealthAlertSlack(
  env = {},
  {
    missingMasterProducts = [],
    incompleteCurrentProducts = [],
    source = 'scripts/build-products.mjs',
  } = {},
) {
  const missingList = Array.isArray(missingMasterProducts) ? missingMasterProducts : [];
  const incompleteList = Array.isArray(incompleteCurrentProducts) ? incompleteCurrentProducts : [];

  if (missingList.length === 0 && incompleteList.length === 0) {
    return {
      sent: false,
      skipped: true,
      mode: 'none',
      channelId: null,
      messageTs: null,
    };
  }

  const botToken = resolveSlackBotToken(env);
  const channelId = resolveSlackChannelId(env);
  const webhookUrl = resolveSlackWebhookUrl(env);
  const targets = resolveNotificationTargets(env);

  if (!targets.slack || (!(botToken && channelId) && !webhookUrl)) {
    return {
      sent: false,
      skipped: true,
      mode: 'none',
      channelId: null,
      messageTs: null,
    };
  }

  const payload = buildDataHealthAlertSlackPayload({
    missingMasterProducts: missingList,
    incompleteCurrentProducts: incompleteList,
    source,
  });

  return sendSlackNotification({
    text: payload.text,
    blocks: payload.blocks,
    channelId,
    env,
  });
}

/**
 * 新規API利用申請の Slack Block Kit 通知を送信する
 * - パターンA: SLACK_BOT_TOKEN + SLACK_CHANNEL_ID → chat.postMessage でインタラクティブ承認・却下ボタン付き送信（channel + ts を返却）
 * - パターンB: SLACK_WEBHOOK_URL のみ → Incoming Webhook で送信（SLACK_SIGNING_SECRET 設定時はボタン付き、未設定時は管理画面リンクのみ）
 */
export async function sendSlackApplicationNotification({
  application,
  env,
  portalUrl,
}) {
  const hasBot = isSlackBotConfigured(env);
  const hasSigningSecret = Boolean(resolveSlackSigningSecret(env));
  const includeComponents = hasBot || hasSigningSecret;

  const payload = buildSlackApplicationPayload({
    application,
    portalUrl,
    includeComponents,
  });

  return sendSlackNotification({
    text: payload.text,
    blocks: payload.blocks,
    env,
  });
}

/**
 * Web管理画面・Discord・Slack から審査が完了した際、既存の Slack メッセージ（channel + ts）を chat.update で更新する
 */
export async function updateSlackMessageOnReview({
  slackChannelId,
  slackMessageTs,
  payload,
  env,
}) {
  const botToken = resolveSlackBotToken(env);
  const channel = String(slackChannelId ?? '').trim() || resolveSlackChannelId(env);
  const ts = String(slackMessageTs ?? '').trim();

  if (!botToken || !channel || !ts) {
    return { updated: false, skipped: true };
  }

  const res = await fetch(`${SLACK_API_BASE}/chat.update`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${botToken}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify({
      channel,
      ts,
      text: String(payload?.text ?? ''),
      ...(Array.isArray(payload?.blocks) ? { blocks: payload.blocks } : {}),
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    return {
      updated: false,
      skipped: false,
      error: String(data?.error || `HTTP ${res.status}`),
    };
  }

  return { updated: true, skipped: false };
}

/**
 * Slack Interactivity の response_url へ非同期フォローアップ（元メッセージ置換または Ephemeral エラー通知）を送信する
 * ※ SSRF 防止のため https://hooks.slack.com/ 配下の URL のみ許可
 */
export async function postSlackInteractionResponseUrl(responseUrl, body) {
  const raw = String(responseUrl ?? '').trim();
  if (!raw) return { ok: false, skipped: true };

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'Invalid response_url format' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== 'https:' ||
    (host !== 'hooks.slack.com' && !host.endsWith('.slack.com'))
  ) {
    return { ok: false, error: 'Untrusted response_url host' };
  }

  const res = await fetch(parsed.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    return { ok: false, error: `HTTP ${res.status}` };
  }
  return { ok: true };
}

/* ============================================================================
 * 4. Slack Interactivity HMAC-SHA256 署名検証（Web Crypto API + 定数時間比較）
 * ============================================================================ */

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function constantTimeEqualStrings(a, b) {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(String(a ?? ''))),
    crypto.subtle.digest('SHA-256', enc.encode(String(b ?? ''))),
  ]);

  if (typeof crypto.subtle.timingSafeEqual === 'function') {
    const lengthMatch = String(a ?? '').length === String(b ?? '').length;
    const digestMatch = crypto.subtle.timingSafeEqual(hashA, hashB);
    return digestMatch && lengthMatch;
  }

  const viewA = new Uint8Array(hashA);
  const viewB = new Uint8Array(hashB);
  let diff = String(a ?? '').length ^ String(b ?? '').length;
  for (let i = 0; i < viewA.length; i++) {
    diff |= viewA[i] ^ viewB[i];
  }
  return diff === 0;
}

/**
 * Slack の X-Slack-Signature (`v0=<hex>`) と X-Slack-Request-Timestamp を検証する
 * - リプレイ攻撃防止のため現在時刻から ±300秒（5分）を超えるタイムスタンプは拒否
 */
export async function verifySlackSignature({
  rawBody,
  signature,
  timestamp,
  signingSecret,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
  maxSkewSeconds = SLACK_MAX_TIMESTAMP_SKEW_SECONDS,
}) {
  const secret = String(signingSecret ?? '').trim();
  const sig = String(signature ?? '').trim();
  const tsStr = String(timestamp ?? '').trim();

  if (!secret || typeof rawBody !== 'string') return false;
  if (!/^\d+$/.test(tsStr)) return false;
  if (!/^v0=[0-9a-f]{64}$/i.test(sig)) return false;

  const tsNum = Number(tsStr);
  if (!Number.isFinite(tsNum)) return false;
  if (Math.abs(nowEpochSeconds - tsNum) > maxSkewSeconds) {
    return false;
  }

  try {
    const enc = new TextEncoder();
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const baseString = `${SLACK_SIGNATURE_VERSION}:${tsStr}:${rawBody}`;
    const macBuffer = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(baseString));
    const expectedSig = `${SLACK_SIGNATURE_VERSION}=${bytesToHex(new Uint8Array(macBuffer))}`;

    return await constantTimeEqualStrings(sig.toLowerCase(), expectedSig.toLowerCase());
  } catch {
    return false;
  }
}

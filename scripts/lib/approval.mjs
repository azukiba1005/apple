/**
 * Apple Price Atlas: API利用申請・共通審査ワークフロー ＆ Slack / Discord / Turnstile 連携モジュール
 *
 * - Web管理画面（/api/portal/applications/*）、Slack インタラクティブボタン（/api/slack/interactions）、
 *   および Discord インタラクティブボタン（/api/discord/interactions）のすべてから 100% 同一の
 *   承認・却下・D1登録・Cloudflare Accessポリシー同期・承認メール送信・チャットメッセージ双方向更新を実行する。
 * - NOTIFICATION_PROVIDER ('auto' | 'slack' | 'discord' | 'both' | 'none') により Slack 移行・切り替え・併用に対応。
 * - 外部ライブラリ不要の Web Crypto API による Slack HMAC-SHA256 / Discord Ed25519 署名検証を実装。
 */
import {
  bootstrapOwnerInDb,
  ensurePlatformSchema,
  isPlaceholderConfigValue,
  readEnv,
  syncCloudflareAccessPolicy,
} from './api-platform.mjs';
import {
  buildSlackApplicationPayload,
  isSlackConfigured,
  resolveNotificationTargets,
  sendSlackApplicationNotification,
  updateSlackMessageOnReview,
} from './slack.mjs';

export const DEFAULT_PORTAL_APPLICATIONS_URL =
  'https://apple.azarin.me/?view=developers&tab=applications';

export function mapApplicationRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    applicantName: row.applicant_name,
    websiteOrSns: row.website_or_sns,
    purpose: row.purpose,
    status: row.status,
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    rejectReason: row.reject_reason || null,
    discordMessageId: row.discord_message_id || null,
    slackChannelId: row.slack_channel_id || null,
    slackMessageTs: row.slack_message_ts || null,
    createdAt: row.created_at,
  };
}

function truncateText(str, maxLen = 900) {
  const s = String(str ?? '').trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isResendConfigured(env) {
  const key = readEnv(env, 'RESEND_API_KEY');
  if (isPlaceholderConfigValue(key)) return false;
  if (/^re_x+$/i.test(key)) return false;
  return true;
}

export function buildApprovalEmailContent({
  applicantName,
  email,
  developersUrl = 'https://apple.azarin.me/?view=developers',
  termsUrl = 'https://apple.azarin.me/?view=terms&section=api',
}) {
  const displayName = String(applicantName || '開発者').trim() || '開発者';
  const safeName = escapeHtml(displayName);
  const safeEmail = escapeHtml(email);
  const safeDevUrl = escapeHtml(developersUrl);
  const safeTermsUrl = escapeHtml(termsUrl);

  const subject = 'Apple Price Atlas API ご利用承認のお知らせ';

  const text = [
    'Apple Price Atlas',
    '',
    'API利用申請を承認いたしました',
    '',
    `${displayName} 様`,
    '',
    `Apple Price Atlas API のご利用申請を承認し、ご登録のメールアドレス（${email}）を Cloudflare Access の許可メンバーに登録いたしました。`,
    '',
    'ご利用開始の手順:',
    `1. 開発者コンソール（${developersUrl}）を開きます。`,
    `2. 「Cloudflare Access でログイン」を選択し、申請されたメールアドレス（${email}）で認証します。`,
    '3. コンソール画面からAPIキーを発行し、リンク出力設定を選択してご利用を開始いただけます。',
    '',
    `開発者コンソールを開く: ${developersUrl}`,
    '',
    '---',
    'apple.azarin.me',
    `利用規約: ${termsUrl}`,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:32px 16px;background-color:#ffffff;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;border:1px solid #e5e5e7;border-radius:8px;background-color:#ffffff;">
    <tr>
      <td style="padding:36px 32px;">
        <p style="margin:0 0 12px 0;font-size:12px;line-height:1.4;letter-spacing:0.04em;color:#6e6e73;">
          Apple Price Atlas
        </p>
        <h1 style="margin:0 0 24px 0;font-size:20px;line-height:1.4;font-weight:600;letter-spacing:-0.01em;color:#1d1d1f;">
          API利用申請を承認いたしました
        </h1>
        <p style="margin:0 0 12px 0;font-size:14px;line-height:1.7;color:#1d1d1f;">
          ${safeName} 様
        </p>
        <p style="margin:0 0 24px 0;font-size:14px;line-height:1.75;color:#1d1d1f;">
          Apple Price Atlas API のご利用申請を承認し、ご登録のメールアドレス（${safeEmail}）を Cloudflare Access の許可メンバーに登録いたしました。
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e5e5e7;border-bottom:1px solid #e5e5e7;margin:0 0 28px 0;">
          <tr>
            <td style="padding:18px 0;">
              <p style="margin:0 0 10px 0;font-size:13px;line-height:1.7;color:#1d1d1f;">
                1. 開発者コンソール（<a href="${safeDevUrl}" style="color:#1d1d1f;text-decoration:underline;">apple.azarin.me/?view=developers</a>）を開きます。
              </p>
              <p style="margin:0 0 10px 0;font-size:13px;line-height:1.7;color:#1d1d1f;">
                2. 「Cloudflare Access でログイン」を選択し、申請されたメールアドレス（${safeEmail}）で認証します。
              </p>
              <p style="margin:0;font-size:13px;line-height:1.7;color:#1d1d1f;">
                3. コンソール画面からAPIキーを発行し、リンク出力設定を選択してご利用を開始いただけます。
              </p>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 32px 0;">
          <a href="${safeDevUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#1d1d1f;color:#ffffff;font-size:14px;font-weight:500;line-height:1.2;padding:12px 22px;border-radius:6px;text-decoration:none;">
            開発者コンソールを開く
          </a>
        </p>
        <p style="margin:0;font-size:12px;line-height:1.6;color:#86868b;">
          <a href="https://apple.azarin.me" style="color:#86868b;text-decoration:underline;">apple.azarin.me</a>
          &nbsp;·&nbsp;
          <a href="${safeTermsUrl}" style="color:#86868b;text-decoration:underline;">利用規約</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

function resolveReplyToEmail(env) {
  const explicitReplyTo = readEnv(env, 'RESEND_REPLY_TO')
    .replace(/^['"]|['"]$/g, '')
    .trim();
  if (
    explicitReplyTo &&
    !isPlaceholderConfigValue(explicitReplyTo) &&
    explicitReplyTo.includes('@') &&
    !/example\.com$/i.test(explicitReplyTo)
  ) {
    return explicitReplyTo;
  }

  const ownerEmail = readEnv(env, 'OWNER_EMAIL')
    .replace(/^['"]|['"]$/g, '')
    .trim();
  if (
    ownerEmail &&
    !isPlaceholderConfigValue(ownerEmail) &&
    ownerEmail.includes('@') &&
    !/example\.com$/i.test(ownerEmail)
  ) {
    return ownerEmail;
  }

  return '';
}

/**
 * Resend REST API (POST https://api.resend.com/emails) による承認完了メール送信
 * ※ スパム踏み台対策のため、承認（approved）時のみ呼び出される（却下時は絶対に送信しない）。
 * ※ APIキー未設定時や送信失敗時も例外で承認処理をロールバックせず結果オブジェクトを返す。
 */
export async function sendApprovalEmailViaResend({
  email,
  applicantName,
  env,
  originUrl = 'https://apple.azarin.me',
}) {
  if (!isResendConfigured(env)) {
    return {
      sent: false,
      skipped: true,
      reason: 'メール送信スキップ（APIキー未設定）',
    };
  }

  const apiKey = readEnv(env, 'RESEND_API_KEY');
  const rawFrom = readEnv(env, 'RESEND_FROM_EMAIL').replace(/^['"]|['"]$/g, '').trim();
  const from = rawFrom
    ? rawFrom.includes('<')
      ? rawFrom
      : `Apple Price Atlas <${rawFrom}>`
    : 'Apple Price Atlas <noreply@azarin.me>';
  const replyTo = resolveReplyToEmail(env);

  const cleanOrigin =
    originUrl && !originUrl.includes('localhost') && !originUrl.includes('127.0.0.1')
      ? originUrl.replace(/\/+$/, '')
      : 'https://apple.azarin.me';

  const { subject, text, html } = buildApprovalEmailContent({
    applicantName,
    email,
    developersUrl: `${cleanOrigin}/?view=developers`,
    termsUrl: `${cleanOrigin}/?view=terms&section=api`,
  });

  const emailPayload = {
    from,
    to: [email],
    subject,
    html,
    text,
    ...(replyTo ? { reply_to: replyTo } : {}),
  };

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg =
        payload?.message || payload?.error?.message || `HTTP ${res.status}`;
      console.warn('[warn] Resend approval email failed:', errMsg);
      return {
        sent: false,
        skipped: false,
        error: String(errMsg),
      };
    }

    return {
      sent: true,
      skipped: false,
      emailId: payload?.id || null,
    };
  } catch (err) {
    const errMsg = String(err?.message ?? err);
    console.warn('[warn] Resend approval email network error:', errMsg);
    return {
      sent: false,
      skipped: false,
      error: errMsg,
    };
  }
}

/* ============================================================================
 * 1. Cloudflare Turnstile サーバーサイド検証 (siteverify)
 * ============================================================================ */

export async function verifyTurnstileToken({ token, remoteIp = '', env }) {
  const secret = readEnv(env, 'TURNSTILE_SECRET_KEY');
  if (isPlaceholderConfigValue(secret)) {
    return { verified: true, skipped: true };
  }

  const trimmedToken = String(token ?? '').trim();
  if (!trimmedToken || trimmedToken.length > 2048) {
    return {
      verified: false,
      skipped: false,
      errorCodes: ['missing-input-response'],
    };
  }

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', trimmedToken);
  if (remoteIp) form.set('remoteip', remoteIp);

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) {
      return { verified: false, skipped: false, errorCodes: [`http-${res.status}`] };
    }
    const payload = await res.json();
    return {
      verified: Boolean(payload?.success),
      skipped: false,
      hostname: payload?.hostname || '',
      action: payload?.action || '',
      errorCodes: Array.isArray(payload?.['error-codes']) ? payload['error-codes'] : [],
    };
  } catch (err) {
    return {
      verified: false,
      skipped: false,
      errorCodes: [String(err?.message ?? 'network-error')],
    };
  }
}

/* ============================================================================
 * 2. Discord Embed・インタラクティブボタン構築 ＆ 通知・双方向ステータス更新
 * ============================================================================ */

export function buildPortalApplicationsUrl(originUrl) {
  const base = String(originUrl ?? '').trim().replace(/\/+$/, '');
  if (!base || base.includes('localhost') || base.includes('127.0.0.1')) {
    return DEFAULT_PORTAL_APPLICATIONS_URL;
  }
  return `${base}/?view=developers&tab=applications`;
}

export function buildDiscordApplicationPayload({
  application,
  source = 'web',
  accessSync = null,
  emailDelivery = null,
  portalUrl = DEFAULT_PORTAL_APPLICATIONS_URL,
  includeComponents = true,
}) {
  const status = application.status;
  const isPending = status === 'pending';
  const isApproved = status === 'approved';

  const color = isPending ? 0x0071e3 : isApproved ? 0x34c759 : 0xff3b30;
  const title = isPending
    ? '📩 Apple Price Atlas API 新規利用申請'
    : isApproved
      ? '✅ Apple Price Atlas API 利用申請 — 承認済み'
      : '❌ Apple Price Atlas API 利用申請 — 却下済み';

  let statusText = '⏳ 審査待ち（下のボタンまたはWeb管理画面からワンクリックで処理できます）';
  const resolveViaLabel = (src) =>
    src === 'discord' ? 'Discord' : src === 'slack' ? 'Slack' : 'Web管理画面';
  if (isApproved) {
    const viaLabel = resolveViaLabel(source);
    const syncNote = accessSync
      ? accessSync.synced
        ? `\n🔐 Cloudflare Access ポリシー自動同期完了（許可メンバー数: ${accessSync.memberCount}件）`
        : accessSync.skipped
          ? '\nℹ️ D1 登録完了（CF_API_TOKEN 未設定のため Access 同期スキップ）'
          : accessSync.error
            ? `\n⚠️ D1 登録完了（Access API 同期警告: ${truncateText(accessSync.error, 180)}）`
            : ''
      : '';
    const emailNote = emailDelivery
      ? emailDelivery.sent
        ? '\n📧 承認通知メール送信済み'
        : emailDelivery.skipped
          ? `\n📭 ${emailDelivery.reason || 'メール送信スキップ（APIキー未設定）'}`
          : emailDelivery.error
            ? `\n⚠️ 承認通知メール送信失敗（${truncateText(emailDelivery.error, 140)}）`
            : ''
      : '';
    statusText = `✅ ${viaLabel}で承認済み（担当: ${application.reviewedBy || 'admin'}）${syncNote}${emailNote}`;
  } else if (status === 'rejected') {
    const viaLabel = resolveViaLabel(source);
    const reasonNote = application.rejectReason
      ? `\n理由: ${truncateText(application.rejectReason, 240)}`
      : '';
    statusText = `❌ ${viaLabel}で却下済み（担当: ${application.reviewedBy || 'admin'}）${reasonNote}`;
  }

  const embed = {
    title,
    color,
    fields: [
      {
        name: 'お名前 / ハンドルネーム',
        value: truncateText(application.applicantName || '—', 200),
        inline: true,
      },
      {
        name: '申請メールアドレス（Access用）',
        value: `\`${truncateText(application.email || '—', 200)}\``,
        inline: true,
      },
      {
        name: '利用予定サイト / SNS',
        value: truncateText(application.websiteOrSns || '—', 500),
        inline: false,
      },
      {
        name: '利用目的・実装予定の内容',
        value: truncateText(application.purpose || '—', 950),
        inline: false,
      },
      {
        name: '審査ステータス',
        value: statusText,
        inline: false,
      },
    ],
    footer: {
      text: `Application ID: ${application.id}`,
    },
    timestamp: application.reviewedAt || application.createdAt || new Date().toISOString(),
  };

  if (!includeComponents) {
    return {
      content: isPending ? `🔗 **管理画面で審査:** ${portalUrl}` : undefined,
      embeds: [embed],
    };
  }

  const components = [
    {
      type: 1, // ActionRow
      components: [
        {
          type: 2, // Button
          style: 3, // Success (Green)
          label: isApproved ? '承認済み (Access登録済)' : '承認してAccessに追加',
          custom_id: `approve_app:${application.id}`,
          disabled: !isPending,
        },
        {
          type: 2, // Button
          style: 4, // Danger (Red)
          label: status === 'rejected' ? '却下済み' : '却下する',
          custom_id: `reject_app:${application.id}`,
          disabled: !isPending,
        },
        {
          type: 2, // Button
          style: 5, // Link
          label: '管理画面を開く',
          url: portalUrl,
        },
      ],
    },
  ];

  return {
    embeds: [embed],
    components,
  };
}

export function isDiscordBotConfigured(env) {
  const botToken = readEnv(env, 'DISCORD_BOT_TOKEN');
  const channelId = readEnv(env, 'DISCORD_CHANNEL_ID');
  return !isPlaceholderConfigValue(botToken) && !isPlaceholderConfigValue(channelId);
}

export function isDiscordWebhookConfigured(env) {
  const webhookUrl = readEnv(env, 'DISCORD_WEBHOOK_URL');
  return (
    !isPlaceholderConfigValue(webhookUrl) &&
    /^https:\/\/(ptb\.|canary\.)?discord(app)?\.com\/api\/webhooks\//i.test(webhookUrl)
  );
}

export function isDiscordConfigured(env) {
  return isDiscordBotConfigured(env) || isDiscordWebhookConfigured(env);
}

/**
 * 新規申請保存直後に NOTIFICATION_PROVIDER 設定に従って Slack および/または Discord へ通知を一括配信し、
 * 後続の双方向ステータス更新用にメッセージ参照（Slack channel + ts / Discord message_id）を D1 へ記録する。
 */
export async function dispatchApplicationNotifications({
  db,
  application,
  env,
  originUrl,
}) {
  if (db) {
    await ensurePlatformSchema(db);
  }
  const portalUrl = buildPortalApplicationsUrl(originUrl);
  const targets = resolveNotificationTargets(env, {
    discordConfigured: isDiscordConfigured(env),
  });

  let slackResult = {
    sent: false,
    skipped: true,
    mode: 'none',
    channelId: null,
    messageTs: null,
  };
  let discordResult = {
    sent: false,
    skipped: true,
    mode: 'none',
    messageId: null,
  };

  const tasks = [];

  if (targets.slack) {
    tasks.push(
      (async () => {
        try {
          slackResult = await sendSlackApplicationNotification({
            application,
            env,
            portalUrl,
          });
          if (db && slackResult.sent && slackResult.messageTs) {
            const now = new Date().toISOString();
            await db
              .prepare(
                `INSERT INTO api_application_notifications (application_id, platform, channel_id, message_id, created_at, updated_at)
                 VALUES (?1, 'slack', ?2, ?3, ?4, ?4)
                 ON CONFLICT(application_id, platform) DO UPDATE SET
                   channel_id = excluded.channel_id,
                   message_id = excluded.message_id,
                   updated_at = excluded.updated_at`,
              )
              .bind(application.id, slackResult.channelId, slackResult.messageTs, now)
              .run();
          }
        } catch (err) {
          const errMsg = String(err?.message ?? err);
          console.warn(
            JSON.stringify({
              level: 'warn',
              event: 'slack_application_notification_failed',
              applicationId: application?.id || null,
              error: errMsg,
            }),
          );
          slackResult = {
            sent: false,
            skipped: false,
            mode: 'none',
            channelId: null,
            messageTs: null,
            error: errMsg,
          };
        }
      })(),
    );
  }

  if (targets.discord) {
    tasks.push(
      (async () => {
        try {
          discordResult = await sendDiscordApplicationNotification({
            application,
            env,
            originUrl,
          });
          if (db && discordResult.messageId) {
            const now = new Date().toISOString();
            const discordChannelId = readEnv(env, 'DISCORD_CHANNEL_ID') || null;
            await db.batch([
              db
                .prepare('UPDATE api_applications SET discord_message_id = ?1 WHERE id = ?2')
                .bind(discordResult.messageId, application.id),
              db
                .prepare(
                  `INSERT INTO api_application_notifications (application_id, platform, channel_id, message_id, created_at, updated_at)
                   VALUES (?1, 'discord', ?2, ?3, ?4, ?4)
                   ON CONFLICT(application_id, platform) DO UPDATE SET
                     channel_id = excluded.channel_id,
                     message_id = excluded.message_id,
                     updated_at = excluded.updated_at`,
                )
                .bind(application.id, discordChannelId, discordResult.messageId, now),
            ]);
          }
        } catch (err) {
          const errMsg = String(err?.message ?? err);
          console.warn(
            JSON.stringify({
              level: 'warn',
              event: 'discord_application_notification_failed',
              applicationId: application?.id || null,
              error: errMsg,
            }),
          );
          discordResult = {
            sent: false,
            skipped: false,
            mode: 'none',
            messageId: null,
            error: errMsg,
          };
        }
      })(),
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  return {
    providerMode: targets.providerMode,
    anySent: Boolean(slackResult.sent || discordResult.sent),
    slack: slackResult,
    discord: discordResult,
  };
}

/**
 * 新規申請保存直後に Discord へ通知を送信
 * - パターンA: DISCORD_BOT_TOKEN + DISCORD_CHANNEL_ID → インタラクティブ承認・却下ボタン付きメッセージを送信し message.id を返す
 * - パターンB: DISCORD_WEBHOOK_URL のみ → 通常 Webhook で Embed + 管理画面直リンクを送信
 */
export async function sendDiscordApplicationNotification({ application, env, originUrl }) {
  const portalUrl = buildPortalApplicationsUrl(originUrl);

  if (isDiscordBotConfigured(env)) {
    const botToken = readEnv(env, 'DISCORD_BOT_TOKEN');
    const channelId = readEnv(env, 'DISCORD_CHANNEL_ID');
    const payload = buildDiscordApplicationPayload({
      application,
      portalUrl,
      includeComponents: true,
    });

    const res = await fetch(
      `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) {
      throw new Error(
        `Discord Bot メッセージ送信失敗: HTTP ${res.status} ${data?.message || ''}`.trim(),
      );
    }

    return {
      sent: true,
      mode: 'bot',
      messageId: String(data.id),
    };
  }

  const webhookUrl = readEnv(env, 'DISCORD_WEBHOOK_URL');
  if (!isPlaceholderConfigValue(webhookUrl) && /^https:\/\/(ptb\.|canary\.)?discord(app)?\.com\/api\/webhooks\//i.test(webhookUrl)) {
    const payload = buildDiscordApplicationPayload({
      application,
      portalUrl,
      includeComponents: false,
    });

    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Discord Webhook 送信失敗: HTTP ${res.status}`);
    }

    return {
      sent: true,
      mode: 'webhook',
      messageId: null,
    };
  }

  return {
    sent: false,
    skipped: true,
    mode: 'none',
    messageId: null,
  };
}

/**
 * Web管理画面側から承認/却下された際、既存の Discord メッセージのボタンを disabled 化しステータスを更新する
 */
export async function updateDiscordMessageOnWebReview({ discordMessageId, payload, env }) {
  if (!discordMessageId || !isDiscordBotConfigured(env)) {
    return { updated: false, skipped: true };
  }

  const botToken = readEnv(env, 'DISCORD_BOT_TOKEN');
  const channelId = readEnv(env, 'DISCORD_CHANNEL_ID');

  const res = await fetch(
    `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(discordMessageId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    return {
      updated: false,
      skipped: false,
      error: `HTTP ${res.status} ${errJson?.message || ''}`.trim(),
    };
  }

  return { updated: true, skipped: false };
}

/* ============================================================================
 * 3. Web管理画面 ＆ Slack / Discord ボタン 100%共通の承認・却下審査ロジック
 * ============================================================================ */

export async function reviewApiApplication({
  db,
  env,
  applicationId,
  action, // 'approve' | 'reject'
  reviewerLabel,
  rejectReason = '',
  source = 'web', // 'web' | 'slack' | 'discord'
  originUrl = 'https://apple.azarin.me',
}) {
  await bootstrapOwnerInDb(db, env);

  const cleanId = String(applicationId ?? '').trim();
  if (!cleanId) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_APPLICATION_ID',
      error: '申請IDが指定されていません。',
    };
  }

  if (action !== 'approve' && action !== 'reject') {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_ACTION',
      error: "action は 'approve' または 'reject' を指定してください。",
    };
  }

  const row = await db
    .prepare(
      `SELECT a.id, a.email, a.applicant_name, a.website_or_sns, a.purpose, a.status,
              a.reviewed_by, a.reviewed_at, a.reject_reason, a.discord_message_id, a.created_at,
              sn.channel_id AS slack_channel_id, sn.message_id AS slack_message_ts
       FROM api_applications a
       LEFT JOIN api_application_notifications sn
         ON sn.application_id = a.id AND sn.platform = 'slack'
       WHERE a.id = ?1
       LIMIT 1`,
    )
    .bind(cleanId)
    .first();

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: 'APPLICATION_NOT_FOUND',
      error: '指定されたAPI利用申請が見つかりません。',
    };
  }

  const portalUrl = buildPortalApplicationsUrl(originUrl);

  // すでに処理済み（approved / rejected）の場合は二重更新せず現在のステータスをそのまま返す
  if (row.status !== 'pending') {
    const existingApp = mapApplicationRow(row);
    const slackPayload = buildSlackApplicationPayload({
      application: existingApp,
      source,
      portalUrl,
      includeComponents: false,
    });
    const discordPayload = buildDiscordApplicationPayload({
      application: existingApp,
      source,
      portalUrl,
      includeComponents: true,
    });
    return {
      ok: true,
      alreadyProcessed: true,
      application: existingApp,
      accessSync: null,
      emailDelivery: null,
      slackSync: { updated: false, skipped: true },
      discordSync: { updated: false, skipped: true },
      slackPayload,
      discordPayload,
    };
  }

  const now = new Date().toISOString();
  const reviewer = String(reviewerLabel || 'admin').trim().slice(0, 120);
  const cleanedReason = String(rejectReason ?? '').trim().slice(0, 300);

  let accessSync = null;
  let emailDelivery = null;

  if (action === 'approve') {
    const memberNote = `[${row.website_or_sns}] ${row.purpose}`
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 240);
    const displayName = String(row.applicant_name ?? '').trim().slice(0, 80);

    await db.batch([
      db
        .prepare(
          `UPDATE api_applications
           SET status = 'approved', reviewed_by = ?1, reviewed_at = ?2, reject_reason = NULL
           WHERE id = ?3 AND status = 'pending'`,
        )
        .bind(reviewer, now, cleanId),
      db
        .prepare(
          `INSERT INTO allowed_users (email, role, display_name, note, added_by, created_at, updated_at)
           VALUES (?1, 'user', ?2, ?3, ?4, ?5, ?5)
           ON CONFLICT(email) DO UPDATE SET
             display_name = COALESCE(allowed_users.display_name, excluded.display_name),
             note = COALESCE(allowed_users.note, excluded.note),
             updated_at = excluded.updated_at`,
        )
        .bind(row.email, displayName || null, memberNote || null, reviewer, now),
    ]);

    // Cloudflare Access ポリシー同期と Resend 承認通知メール送信を並列実行してレイテンシを最小化
    const [syncRes, mailRes] = await Promise.all([
      syncCloudflareAccessPolicy(db, env).catch((err) => ({
        synced: false,
        skipped: false,
        error: String(err?.message ?? err),
      })),
      sendApprovalEmailViaResend({
        email: row.email,
        applicantName: row.applicant_name,
        env,
        originUrl,
      }),
    ]);

    accessSync = syncRes;
    emailDelivery = mailRes;
  } else {
    // 却下時はスパム踏み台防止のためメールを一切送信しない
    await db
      .prepare(
        `UPDATE api_applications
         SET status = 'rejected', reviewed_by = ?1, reviewed_at = ?2, reject_reason = ?3
         WHERE id = ?4 AND status = 'pending'`,
      )
      .bind(reviewer, now, cleanedReason || null, cleanId)
      .run();
  }

  const updatedRow = await db
    .prepare(
      `SELECT a.id, a.email, a.applicant_name, a.website_or_sns, a.purpose, a.status,
              a.reviewed_by, a.reviewed_at, a.reject_reason, a.discord_message_id, a.created_at,
              sn.channel_id AS slack_channel_id, sn.message_id AS slack_message_ts
       FROM api_applications a
       LEFT JOIN api_application_notifications sn
         ON sn.application_id = a.id AND sn.platform = 'slack'
       WHERE a.id = ?1
       LIMIT 1`,
    )
    .bind(cleanId)
    .first();

  const updatedApp = mapApplicationRow(updatedRow);
  const slackPayload = buildSlackApplicationPayload({
    application: updatedApp,
    source,
    accessSync,
    emailDelivery,
    portalUrl,
    includeComponents: false,
  });
  const discordPayload = buildDiscordApplicationPayload({
    application: updatedApp,
    source,
    accessSync,
    emailDelivery,
    portalUrl,
    includeComponents: true,
  });

  // 審査元以外のプラットフォームにも通知メッセージが存在する場合は並列で双方向同期更新
  let slackSync = { updated: false, skipped: true };
  let discordSync = { updated: false, skipped: true };

  const syncTasks = [];

  if (source !== 'slack' && updatedApp?.slackMessageTs && isSlackConfigured(env)) {
    syncTasks.push(
      updateSlackMessageOnReview({
        slackChannelId: updatedApp.slackChannelId,
        slackMessageTs: updatedApp.slackMessageTs,
        payload: slackPayload,
        env,
      })
        .then((res) => {
          slackSync = res;
        })
        .catch((err) => {
          slackSync = {
            updated: false,
            skipped: false,
            error: String(err?.message ?? err),
          };
        }),
    );
  }

  if (source !== 'discord' && updatedApp?.discordMessageId) {
    syncTasks.push(
      updateDiscordMessageOnWebReview({
        discordMessageId: updatedApp.discordMessageId,
        payload: discordPayload,
        env,
      })
        .then((res) => {
          discordSync = res;
        })
        .catch((err) => {
          discordSync = {
            updated: false,
            skipped: false,
            error: String(err?.message ?? err),
          };
        }),
    );
  }

  if (syncTasks.length > 0) {
    await Promise.all(syncTasks);
  }

  return {
    ok: true,
    alreadyProcessed: false,
    application: updatedApp,
    accessSync,
    emailDelivery,
    slackSync,
    discordSync,
    slackPayload,
    discordPayload,
  };
}

/* ============================================================================
 * 4. Discord Interactions 用 Ed25519 署名検証（Web Crypto API・外部依存ゼロ）
 * ============================================================================ */

function hexToUint8Array(hex) {
  const clean = String(hex ?? '').trim();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return null;
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function verifyDiscordEd25519Signature({
  rawBody,
  signatureHex,
  timestamp,
  publicKeyHex,
}) {
  if (!timestamp || typeof rawBody !== 'string') return false;
  const pubKeyBytes = hexToUint8Array(publicKeyHex);
  const sigBytes = hexToUint8Array(signatureHex);
  if (!pubKeyBytes || pubKeyBytes.length !== 32) return false;
  if (!sigBytes || sigBytes.length !== 64) return false;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      pubKeyBytes,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const message = new TextEncoder().encode(`${timestamp}${rawBody}`);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, sigBytes, message);
  } catch {
    return false;
  }
}

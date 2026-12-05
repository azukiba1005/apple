/**
 * Apple Price Atlas: API利用申請・共通審査ワークフロー ＆ Discord / Turnstile 連携モジュール
 *
 * - Web管理画面（/api/portal/applications/*）と Discord インタラクティブボタン（/api/discord/interactions）の
 *   双方から 100% 同一の承認・却下・D1登録・Cloudflare Accessポリシー同期・Discordメッセージ更新を実行する。
 * - 外部ライブラリ不要の Web Crypto API による Discord Ed25519 署名検証を実装。
 */
import {
  bootstrapOwnerInDb,
  isPlaceholderConfigValue,
  readEnv,
  syncCloudflareAccessPolicy,
} from './api-platform.mjs';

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
  privacyUrl = 'https://apple.azarin.me/?view=privacy&section=api',
}) {
  const safeName = escapeHtml(applicantName || '開発者');
  const safeEmail = escapeHtml(email);
  const safeDevUrl = escapeHtml(developersUrl);
  const safeTermsUrl = escapeHtml(termsUrl);
  const safePrivacyUrl = escapeHtml(privacyUrl);

  const subject = '【Apple Price Atlas】API利用申請が承認されました';

  const text = [
    `${applicantName || '開発者'} 様`,
    '',
    'Apple Price Atlas 運営事務局です。',
    'このたびは Apple Price Atlas 公開REST API（/api/v1/*）の利用申請をいただき、誠にありがとうございます。',
    '',
    '審査の結果、APIのご利用が承認され、ご申請のメールアドレス（' + email + '）の Cloudflare Access 許可メンバー登録が完了いたしました。',
    '',
    '■ ご利用開始の3ステップ',
    '1. 開発者コンソールを開く',
    `   ${developersUrl}`,
    '2. 「Cloudflare Access でログイン」を押し、ご申請のメールアドレス（' + email + '）で認証する',
    '3. マイページからAPIキー（apa_live_...）を発行し、リンク出力モード（標準アフィリエイト／直リンク）を選択して利用を開始する',
    '',
    '■ API利用規約・アフィリエイト仕様',
    `${termsUrl}`,
    '',
    '■ プライバシーポリシー',
    `${privacyUrl}`,
    '',
    '---',
    'Apple Price Atlas (https://apple.azarin.me)',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f7;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f5f5f7;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e5e5ea;border-radius:24px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.03);">
          <tr>
            <td style="padding:36px 32px 28px 32px;">
              <div style="display:inline-block;background-color:#e8f2ff;color:#0071e3;font-size:12px;font-weight:600;padding:5px 12px;border-radius:9999px;letter-spacing:0.01em;">
                Apple Price Atlas · Developer Platform
              </div>
              <h1 style="margin:16px 0 12px 0;font-size:22px;line-height:1.35;font-weight:700;letter-spacing:-0.015em;color:#1d1d1f;">
                API利用申請が承認されました
              </h1>
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:#1d1d1f;font-weight:600;">
                ${safeName} 様
              </p>
              <p style="margin:0 0 20px 0;font-size:14px;line-height:1.75;color:#3a3a3c;">
                このたびは Apple Price Atlas 公開REST API（<code style="background:#f5f5f7;padding:2px 6px;border-radius:6px;font-size:12px;">/api/v1/*</code>）へお申し込みいただきありがとうございます。<br />
                審査が完了し、ご申請のメールアドレス（<strong style="color:#1d1d1f;">${safeEmail}</strong>）が Cloudflare Access の許可メンバーに登録されました。
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f5f5f7;border-radius:18px;margin:0 0 24px 0;">
                <tr>
                  <td style="padding:20px 22px;">
                    <div style="font-size:13px;font-weight:700;color:#1d1d1f;margin-bottom:12px;">
                      ご利用開始の3ステップ
                    </div>
                    <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.8;color:#3a3a3c;">
                      <li style="margin-bottom:6px;">下のボタンから<strong>開発者コンソール</strong>を開く</li>
                      <li style="margin-bottom:6px;"><strong>「Cloudflare Access でログイン」</strong>を押し、<code style="background:#ffffff;padding:1px 6px;border-radius:5px;font-size:12px;">${safeEmail}</code> で認証する</li>
                      <li>マイページから<strong>APIキーを発行</strong>し、リンクモード（標準アフィリエイト／直リンク）を選択して利用開始</li>
                    </ol>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px 0;">
                <tr>
                  <td align="center">
                    <a href="${safeDevUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0071e3;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:13px 28px;border-radius:9999px;">
                      開発者コンソールを開く
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:12px;line-height:1.7;color:#6e6e73;border-top:1px solid #e5e5ea;padding-top:18px;">
                ご利用にあたっては <a href="${safeTermsUrl}" style="color:#0071e3;text-decoration:underline;">API利用規約</a> および <a href="${safePrivacyUrl}" style="color:#0071e3;text-decoration:underline;">プライバシーポリシー</a> をご確認ください。<br />
                Apple Price Atlas (<a href="https://apple.azarin.me" style="color:#6e6e73;text-decoration:none;">apple.azarin.me</a>)
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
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
  const from = rawFrom || 'Apple Price Atlas <noreply@azarin.me>';

  const cleanOrigin =
    originUrl && !originUrl.includes('localhost') && !originUrl.includes('127.0.0.1')
      ? originUrl.replace(/\/+$/, '')
      : 'https://apple.azarin.me';

  const { subject, text, html } = buildApprovalEmailContent({
    applicantName,
    email,
    developersUrl: `${cleanOrigin}/?view=developers`,
    termsUrl: `${cleanOrigin}/?view=terms&section=api`,
    privacyUrl: `${cleanOrigin}/?view=privacy&section=api`,
  });

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject,
        html,
        text,
      }),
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
  if (isApproved) {
    const viaLabel = source === 'discord' ? 'Discord' : 'Web管理画面';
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
    const viaLabel = source === 'discord' ? 'Discord' : 'Web管理画面';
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
 * 3. Web管理画面 ＆ Discord ボタン 100%共通の承認・却下審査ロジック
 * ============================================================================ */

export async function reviewApiApplication({
  db,
  env,
  applicationId,
  action, // 'approve' | 'reject'
  reviewerLabel,
  rejectReason = '',
  source = 'web', // 'web' | 'discord'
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
      `SELECT id, email, applicant_name, website_or_sns, purpose, status,
              reviewed_by, reviewed_at, reject_reason, discord_message_id, created_at
       FROM api_applications
       WHERE id = ?1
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
      discordSync: { updated: false, skipped: true },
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
      `SELECT id, email, applicant_name, website_or_sns, purpose, status,
              reviewed_by, reviewed_at, reject_reason, discord_message_id, created_at
       FROM api_applications
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(cleanId)
    .first();

  const updatedApp = mapApplicationRow(updatedRow);
  const discordPayload = buildDiscordApplicationPayload({
    application: updatedApp,
    source,
    accessSync,
    emailDelivery,
    portalUrl,
    includeComponents: true,
  });

  let discordSync = { updated: false, skipped: true };
  if (source === 'web' && updatedApp?.discordMessageId) {
    try {
      discordSync = await updateDiscordMessageOnWebReview({
        discordMessageId: updatedApp.discordMessageId,
        payload: discordPayload,
        env,
      });
    } catch (err) {
      discordSync = {
        updated: false,
        skipped: false,
        error: String(err?.message ?? err),
      };
    }
  }

  return {
    ok: true,
    alreadyProcessed: false,
    application: updatedApp,
    accessSync,
    emailDelivery,
    discordSync,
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

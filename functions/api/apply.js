// Cloudflare Pages Function: POST /api/apply（※Cloudflare Access 保護外の公開パス）
// 新規API利用申請フォームを受け付け、Turnstile検証・IP連投制限・重複確認のうえ
// D1 (api_applications) に保存し、Discord（Botインタラクティブボタン または Webhook）へ即時通知する。
import {
  bootstrapOwnerInDb,
  isPlaceholderConfigValue,
  normalizeEmail,
  portalJsonResponse,
  readEnv,
  sha256Hex,
} from '../../scripts/lib/api-platform.mjs';
import {
  sendDiscordApplicationNotification,
  verifyTurnstileToken,
} from '../../scripts/lib/approval.mjs';

const MAX_APPLICATIONS_PER_HOUR_PER_IP = 3;

/**
 * Cloudflare Pages ダッシュボードの環境変数 (VITE_TURNSTILE_SITE_KEY / TURNSTILE_SITE_KEY) を
 * ローカル CLI デプロイ時でもフロントエンドへ確実に渡すための公開設定取得エンドポイント
 */
export async function onRequestGet(context) {
  const { env } = context;
  const rawSiteKey =
    readEnv(env, 'VITE_TURNSTILE_SITE_KEY') || readEnv(env, 'TURNSTILE_SITE_KEY');
  const turnstileSiteKey = !isPlaceholderConfigValue(rawSiteKey) ? rawSiteKey : null;
  const turnstileEnabled = !isPlaceholderConfigValue(readEnv(env, 'TURNSTILE_SECRET_KEY'));
  return portalJsonResponse({
    turnstileSiteKey,
    turnstileEnabled,
  });
}

function resolveClientIp(request) {
  const cfIp = (request.headers.get('CF-Connecting-IP') || '').trim();
  if (cfIp) return cfIp;
  const xff = (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim();
  if (xff) return xff;
  return 'local-dev';
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return portalJsonResponse(
      {
        error: '現在データベースが構成されていないため、申請を受け付けられません。',
        code: 'DB_NOT_CONFIGURED',
      },
      503,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return portalJsonResponse(
      { error: 'リクエストJSONの形式が不正です。', code: 'BAD_JSON' },
      400,
    );
  }

  const email = normalizeEmail(body?.email);
  const applicantName = String(body?.applicantName ?? '').trim();
  const websiteOrSns = String(body?.websiteOrSns ?? '').trim();
  const purpose = String(body?.purpose ?? '').trim();
  const agreedToTerms = body?.agreedToTerms === true;
  const turnstileToken = String(
    body?.turnstileToken ?? body?.['cf-turnstile-response'] ?? '',
  ).trim();

  if (!email || email.length > 254) {
    return portalJsonResponse(
      {
        error: '有効なメールアドレスを入力してください（承認後の Cloudflare Access ログインに使用されます）。',
        code: 'INVALID_EMAIL',
      },
      400,
    );
  }

  if (!applicantName || applicantName.length > 80) {
    return portalJsonResponse(
      { error: 'お名前 / ハンドルネームを1〜80文字で入力してください。', code: 'INVALID_NAME' },
      400,
    );
  }

  if (websiteOrSns.length < 2 || websiteOrSns.length > 250) {
    return portalJsonResponse(
      {
        error: '利用予定のWebサイトURLまたはSNSアカウント（@handle等）を入力してください。',
        code: 'INVALID_WEBSITE_OR_SNS',
      },
      400,
    );
  }

  if (purpose.length < 5 || purpose.length > 2000) {
    return portalJsonResponse(
      {
        error: '利用目的・実装予定の内容を5〜2000文字で具体的にご記入ください。',
        code: 'INVALID_PURPOSE',
      },
      400,
    );
  }

  if (!agreedToTerms) {
    return portalJsonResponse(
      {
        error: 'API利用規約およびプライバシーポリシーへの同意が必要です。',
        code: 'TERMS_NOT_ACCEPTED',
      },
      400,
    );
  }

  const clientIp = resolveClientIp(request);

  // 1) Cloudflare Turnstile サーバーサイド検証（TURNSTILE_SECRET_KEY 設定時）
  const turnstileCheck = await verifyTurnstileToken({
    token: turnstileToken,
    remoteIp: clientIp !== 'local-dev' ? clientIp : '',
    env,
  });

  if (!turnstileCheck.verified) {
    return portalJsonResponse(
      {
        error:
          'Cloudflare Turnstile（ボット防止チェック）の確認に失敗しました。ページを再読み込みするか、もう一度チェックを行ってから送信してください。',
        code: 'TURNSTILE_VERIFICATION_FAILED',
      },
      400,
    );
  }

  await bootstrapOwnerInDb(db, env);

  // 2) 同一IPハッシュからの過剰連投ブロック（1時間に3件超で429）
  const ipHash = await sha256Hex(`apa_apply_ip:${clientIp}`);
  const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recentCountRow = await db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM api_applications WHERE ip_hash = ?1 AND created_at >= ?2',
    )
    .bind(ipHash, oneHourAgoIso)
    .first();

  if (Number(recentCountRow?.cnt ?? 0) >= MAX_APPLICATIONS_PER_HOUR_PER_IP) {
    return portalJsonResponse(
      {
        error:
          '短時間に複数の申請が送信されました。スパム防止のため、1時間ほど時間をおいてから再度お試しください。',
        code: 'RATE_LIMITED',
      },
      429,
    );
  }

  // 3) 既存メンバー（承認済み）および審査中（pending）の重複チェック
  const existingMember = await db
    .prepare('SELECT email FROM allowed_users WHERE email = ?1 LIMIT 1')
    .bind(email)
    .first();

  if (existingMember) {
    return portalJsonResponse(
      {
        error: 'すでに承認済みです。ログインボタンからアクセスしてください。',
        code: 'ALREADY_APPROVED',
      },
      409,
    );
  }

  const existingPending = await db
    .prepare(
      "SELECT id, created_at FROM api_applications WHERE email = ?1 AND status = 'pending' LIMIT 1",
    )
    .bind(email)
    .first();

  if (existingPending) {
    return portalJsonResponse(
      {
        error: '現在審査中です。審査完了後、ご登録のメールアドレスでログイン可能になります。',
        code: 'ALREADY_PENDING',
      },
      409,
    );
  }

  // 4) D1 (api_applications) へ保存
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO api_applications (
         id, email, applicant_name, website_or_sns, purpose, status,
         reviewed_by, reviewed_at, reject_reason, discord_message_id, ip_hash, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, 'pending', NULL, NULL, NULL, NULL, ?6, ?7)`,
    )
    .bind(id, email, applicantName, websiteOrSns, purpose, ipHash, now)
    .run();

  const application = {
    id,
    email,
    applicantName,
    websiteOrSns,
    purpose,
    status: 'pending',
    reviewedBy: null,
    reviewedAt: null,
    rejectReason: null,
    discordMessageId: null,
    createdAt: now,
  };

  // 5) Discord 通知送信（Bot インタラクティブボタン優先 → Webhook フォールバック）
  let discordResult = { sent: false, mode: 'none', messageId: null };
  try {
    const reqOrigin = new URL(request.url).origin;
    discordResult = await sendDiscordApplicationNotification({
      application,
      env,
      originUrl: reqOrigin,
    });
    if (discordResult.messageId) {
      await db
        .prepare('UPDATE api_applications SET discord_message_id = ?1 WHERE id = ?2')
        .bind(discordResult.messageId, id)
        .run();
    }
  } catch (err) {
    console.warn('[warn] Discord notification failed on /api/apply:', err?.message ?? err);
  }

  return portalJsonResponse(
    {
      ok: true,
      applicationId: id,
      email,
      status: 'pending',
      discordNotified: Boolean(discordResult.sent),
      message:
        '申請を受け付けました。審査完了後、ご登録のメールアドレスで Cloudflare Access からログイン可能になります。',
    },
    201,
  );
}

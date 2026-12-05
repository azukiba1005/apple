// Cloudflare Pages Function: POST /api/application-status（※Cloudflare Access 保護外の公開パス）
// 未ログイン画面から { email } または { applicationId } で審査ステータスを安全に照会する。
//
// セキュリティ・プライバシー保護仕様:
// - 名前・サイトURL・利用目的・却下理由・担当者などの個人情報はレスポンスに一切含めない
// - 返却値は status ('approved' | 'pending' | 'rejected' | 'not_found')、appliedDate (YYYY-MM-DD のみ)、message のみ
// - allowed_users に既に登録済み（手動追加メンバー含む）の場合は status: 'approved' を返す
// - 同一IPハッシュからの照会を 15分間に最大15回までに制限（メールアドレス総当たり防止）
import {
  bootstrapOwnerInDb,
  normalizeEmail,
  portalJsonResponse,
  sha256Hex,
} from '../../scripts/lib/api-platform.mjs';

const MAX_STATUS_CHECKS_PER_15_MIN = 15;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_MESSAGES = Object.freeze({
  approved:
    '承認されています！上の「Cloudflare Access でログイン」ボタンから申請メールアドレスでログインし、APIキーを発行できます。',
  pending:
    '現在審査中です。承認されるとメールが届き、そのままログインできるようになります。',
  rejected: '誠に恐れ入りますが、今回の申請は見送りとなりました。',
  not_found:
    '該当するメールアドレスの申請が見つかりませんでした。下のフォームから新規申請を行えます。',
});

function resolveClientIp(request) {
  const cfIp = (request.headers.get('CF-Connecting-IP') || '').trim();
  if (cfIp) return cfIp;
  const xff = (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim();
  if (xff) return xff;
  return 'local-dev';
}

function toDateOnly(isoStr) {
  const s = String(isoStr ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return portalJsonResponse(
      {
        error: '現在データベースが構成されていません。',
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

  const rawAppId = String(body?.applicationId ?? '').trim();
  const hasValidAppId = UUID_RE.test(rawAppId);
  const email = normalizeEmail(body?.email);

  if (!hasValidAppId && !email) {
    return portalJsonResponse(
      {
        error: '確認するメールアドレスを正しく入力してください。',
        code: 'INVALID_INPUT',
      },
      400,
    );
  }

  await bootstrapOwnerInDb(db, env);

  // 1) 同一IPハッシュからの過剰照会レート制限（15分間に15回超で 429）
  const clientIp = resolveClientIp(request);
  const ipHash = await sha256Hex(`apa_status_check_ip:${clientIp}`);
  const rateKeyId = `status_ip:${ipHash}`;
  const windowBucket15m = Math.floor(Date.now() / (15 * 60 * 1000)) * 15;

  const rateBatch = await db.batch([
    db
      .prepare(
        `INSERT INTO rate_limits (key_id, window_minute, count)
         VALUES (?1, ?2, 1)
         ON CONFLICT(key_id, window_minute) DO UPDATE SET count = count + 1`,
      )
      .bind(rateKeyId, windowBucket15m),
    db
      .prepare('SELECT count FROM rate_limits WHERE key_id = ?1 AND window_minute = ?2')
      .bind(rateKeyId, windowBucket15m),
  ]);

  const currentCount = Number(rateBatch?.[1]?.results?.[0]?.count ?? 1);
  if (currentCount > MAX_STATUS_CHECKS_PER_15_MIN) {
    return portalJsonResponse(
      {
        error:
          '短時間に確認リクエストが集中しています。15分ほど時間をおいてから再度お試しください。',
        code: 'RATE_LIMITED',
      },
      429,
    );
  }

  // 2) ステータス照会（個人情報は一切取得・返却しない）
  let status = 'not_found';
  let appliedDate = null;

  if (hasValidAppId) {
    const appRow = await db
      .prepare('SELECT email, status, created_at FROM api_applications WHERE id = ?1 LIMIT 1')
      .bind(rawAppId)
      .first();

    if (appRow) {
      appliedDate = toDateOnly(appRow.created_at);
      const memberRow = await db
        .prepare('SELECT created_at FROM allowed_users WHERE email = ?1 LIMIT 1')
        .bind(appRow.email)
        .first();

      if (memberRow || appRow.status === 'approved') {
        status = 'approved';
      } else if (appRow.status === 'rejected') {
        status = 'rejected';
      } else {
        status = 'pending';
      }
    }
  } else {
    const [memberRow, appRow] = await Promise.all([
      db
        .prepare('SELECT created_at FROM allowed_users WHERE email = ?1 LIMIT 1')
        .bind(email)
        .first(),
      db
        .prepare(
          'SELECT status, created_at FROM api_applications WHERE email = ?1 ORDER BY created_at DESC LIMIT 1',
        )
        .bind(email)
        .first(),
    ]);

    if (memberRow) {
      status = 'approved';
      appliedDate = toDateOnly(appRow?.created_at || memberRow.created_at);
    } else if (appRow) {
      appliedDate = toDateOnly(appRow.created_at);
      if (appRow.status === 'approved') status = 'approved';
      else if (appRow.status === 'rejected') status = 'rejected';
      else status = 'pending';
    }
  }

  return portalJsonResponse({
    status,
    appliedDate,
    message: STATUS_MESSAGES[status] || STATUS_MESSAGES.not_found,
  });
}

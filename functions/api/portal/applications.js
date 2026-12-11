// Cloudflare Pages Function: /api/portal/applications
// GET  : API利用申請の一覧取得（?status=pending|approved|rejected|all、owner / admin 専用）
// POST : ワンクリック承認（D1 allowed_users 登録 ＋ Accessポリシー自動同期 ＋ Slack/Discordボタン更新）または却下
import {
  authenticatePortalRequest,
  portalJsonResponse,
} from '../../../scripts/lib/api-platform.mjs';
import {
  mapApplicationRow,
  reviewApiApplication,
} from '../../../scripts/lib/approval.mjs';

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  if (auth.user.role !== 'owner' && auth.user.role !== 'admin') {
    return portalJsonResponse(
      { error: '利用申請一覧の閲覧には管理者（admin）以上の権限が必要です。', code: 'FORBIDDEN' },
      403,
    );
  }

  const db = env.DB;
  const url = new URL(request.url);
  const statusFilter = String(url.searchParams.get('status') || 'all').trim().toLowerCase();

  const countsRow = await db
    .prepare(
      `SELECT
         COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_count,
         COUNT(CASE WHEN status = 'approved' THEN 1 END) AS approved_count,
         COUNT(CASE WHEN status = 'rejected' THEN 1 END) AS rejected_count,
         COUNT(*) AS total_count
       FROM api_applications`,
    )
    .first();

  const validStatus =
    statusFilter === 'pending' || statusFilter === 'approved' || statusFilter === 'rejected'
      ? statusFilter
      : null;

  const listQuery = validStatus
    ? db
        .prepare(
          `SELECT a.id, a.email, a.applicant_name, a.website_or_sns, a.purpose, a.status,
                  a.reviewed_by, a.reviewed_at, a.reject_reason, a.discord_message_id, a.created_at,
                  sn.channel_id AS slack_channel_id, sn.message_id AS slack_message_ts
           FROM api_applications a
           LEFT JOIN api_application_notifications sn
             ON sn.application_id = a.id AND sn.platform = 'slack'
           WHERE a.status = ?1
           ORDER BY a.created_at DESC
           LIMIT 200`,
        )
        .bind(validStatus)
    : db.prepare(
        `SELECT a.id, a.email, a.applicant_name, a.website_or_sns, a.purpose, a.status,
                a.reviewed_by, a.reviewed_at, a.reject_reason, a.discord_message_id, a.created_at,
                sn.channel_id AS slack_channel_id, sn.message_id AS slack_message_ts
         FROM api_applications a
         LEFT JOIN api_application_notifications sn
           ON sn.application_id = a.id AND sn.platform = 'slack'
         ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END, a.created_at DESC
         LIMIT 200`,
      );

  const { results } = await listQuery.all();

  return portalJsonResponse({
    counts: {
      pending: Number(countsRow?.pending_count ?? 0),
      approved: Number(countsRow?.approved_count ?? 0),
      rejected: Number(countsRow?.rejected_count ?? 0),
      total: Number(countsRow?.total_count ?? 0),
    },
    applications: (results || []).map(mapApplicationRow),
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  if (auth.user.role !== 'owner' && auth.user.role !== 'admin') {
    return portalJsonResponse(
      { error: '利用申請の審査には管理者（admin）以上の権限が必要です。', code: 'FORBIDDEN' },
      403,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return portalJsonResponse({ error: 'リクエストJSONの形式が不正です。', code: 'BAD_JSON' }, 400);
  }

  const applicationId = String(body?.id ?? body?.applicationId ?? '').trim();
  const rawAction = String(body?.action ?? '').trim().toLowerCase();
  const action =
    rawAction === 'approve' || rawAction === 'approved'
      ? 'approve'
      : rawAction === 'reject' || rawAction === 'rejected'
        ? 'reject'
        : '';
  const rejectReason = String(body?.rejectReason ?? '').trim();

  if (!applicationId || !action) {
    return portalJsonResponse(
      { error: "申請ID (id) と操作 (action: 'approve' | 'reject') を指定してください。", code: 'INVALID_PARAMS' },
      400,
    );
  }

  const originUrl = new URL(request.url).origin;
  const result = await reviewApiApplication({
    db: env.DB,
    env,
    applicationId,
    action,
    reviewerLabel: auth.user.email,
    rejectReason,
    source: 'web',
    originUrl,
  });

  if (!result.ok) {
    return portalJsonResponse({ error: result.error, code: result.code }, result.status || 400);
  }

  return portalJsonResponse({
    ok: true,
    alreadyProcessed: result.alreadyProcessed,
    application: result.application,
    accessSync: result.accessSync,
    emailDelivery: result.emailDelivery,
    slackSync: result.slackSync,
    discordSync: result.discordSync,
  });
}

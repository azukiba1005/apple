// Cloudflare Pages Function: /api/portal/users
// GET  : Access許可メンバー一覧取得（owner / admin のみ）
// POST : メンバー追加 ＋ Cloudflare Zero Trust Access ポリシー自動同期
import {
  authenticatePortalRequest,
  normalizeEmail,
  portalJsonResponse,
  syncCloudflareAccessPolicy,
  VALID_ROLES,
} from '../../../../scripts/lib/api-platform.mjs';

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }
  if (auth.user.role !== 'owner' && auth.user.role !== 'admin') {
    return portalJsonResponse(
      { error: 'メンバー一覧の閲覧には管理者（admin）以上の権限が必要です。', code: 'FORBIDDEN' },
      403,
    );
  }

  const { results } = await env.DB.prepare(
    `SELECT u.email, u.role, u.display_name, u.note, u.added_by, u.created_at, u.updated_at,
            COUNT(CASE WHEN k.revoked_at IS NULL THEN 1 END) AS active_key_count,
            COALESCE(SUM(k.request_count), 0) AS total_requests
     FROM allowed_users u
     LEFT JOIN api_keys k ON k.user_email = u.email
     GROUP BY u.email
     ORDER BY
       CASE u.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
       u.created_at ASC`,
  ).all();

  const members = (results || []).map((m) => ({
    email: m.email,
    role: auth.ownerEmail && m.email === auth.ownerEmail ? 'owner' : m.role,
    displayName: m.display_name || '',
    note: m.note || '',
    addedBy: m.added_by || '',
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    activeKeyCount: Number(m.active_key_count ?? 0),
    totalRequests: Number(m.total_requests ?? 0),
    isOwnerBootstrap: Boolean(auth.ownerEmail && m.email === auth.ownerEmail),
  }));

  return portalJsonResponse({ members });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  const caller = auth.user;
  if (caller.role !== 'owner' && caller.role !== 'admin') {
    return portalJsonResponse(
      { error: 'メンバーの追加には管理者（admin）以上の権限が必要です。', code: 'FORBIDDEN' },
      403,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return portalJsonResponse({ error: 'リクエストJSONの形式が不正です。', code: 'BAD_JSON' }, 400);
  }

  const email = normalizeEmail(body?.email);
  if (!email) {
    return portalJsonResponse(
      { error: '有効なメールアドレスを入力してください。', code: 'INVALID_EMAIL' },
      400,
    );
  }

  const requestedRole = String(body?.role ?? 'user').trim().toLowerCase();
  if (!VALID_ROLES.includes(requestedRole) || requestedRole === 'owner') {
    return portalJsonResponse(
      {
        error: "追加するメンバーのロールは 'user' または 'admin' を指定してください（owner は環境変数 OWNER_EMAIL で管理されます）。",
        code: 'INVALID_ROLE',
      },
      400,
    );
  }

  if (caller.role === 'admin' && requestedRole !== 'user') {
    return portalJsonResponse(
      {
        error: '管理者（admin）が追加できるのは一般ユーザー（user）のみです。admin の追加はオーナーのみ実行できます。',
        code: 'ADMIN_CANNOT_CREATE_PRIVILEGED',
      },
      403,
    );
  }

  const displayName = String(body?.displayName ?? '').trim().slice(0, 80);
  const note = String(body?.note ?? '').trim().slice(0, 240);
  const db = env.DB;

  const existing = await db
    .prepare('SELECT email, role FROM allowed_users WHERE email = ?1')
    .bind(email)
    .first();

  if (existing) {
    return portalJsonResponse(
      { error: `${email} は既にメンバー登録されています。`, code: 'ALREADY_EXISTS' },
      409,
    );
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO allowed_users (email, role, display_name, note, added_by, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
    )
    .bind(email, requestedRole, displayName || null, note || null, caller.email, now)
    .run();

  let accessSync;
  try {
    accessSync = await syncCloudflareAccessPolicy(db, env);
  } catch (err) {
    accessSync = {
      synced: false,
      skipped: false,
      error: String(err?.message ?? err),
    };
  }

  return portalJsonResponse(
    {
      member: {
        email,
        role: requestedRole,
        displayName,
        note,
        addedBy: caller.email,
        createdAt: now,
        updatedAt: now,
        activeKeyCount: 0,
        totalRequests: 0,
      },
      accessSync,
    },
    201,
  );
}

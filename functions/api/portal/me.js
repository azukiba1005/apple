// Cloudflare Pages Function: GET /api/portal/me
// Cloudflare Access ヘッダー（開発時は DEV_USER_EMAIL）を検証し、
// ログイン中メンバーの権限ロール・APIキー一覧・（admin/owner時はメンバー一覧も）返す。
import {
  authenticatePortalRequest,
  isAccessApiConfigured,
  portalJsonResponse,
  ROLE_MAX_ACTIVE_KEYS,
  ROLE_RATE_LIMITS,
} from '../../../scripts/lib/api-platform.mjs';

function mapKeyRow(row) {
  return {
    id: row.id,
    userEmail: row.user_email,
    name: row.name,
    keyPrefix: row.key_prefix,
    linkMode: row.link_mode,
    requestCount: Number(row.request_count ?? 0),
    lastUsedAt: row.last_used_at || null,
    revokedAt: row.revoked_at || null,
    createdAt: row.created_at,
    ownerRole: row.owner_role || null,
    ownerDisplayName: row.owner_display_name || null,
  };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse(
      {
        authenticated: false,
        code: auth.code,
        email: auth.email || null,
        error: auth.error,
      },
      auth.status,
    );
  }

  const db = env.DB;
  const { user, authSource, ownerEmail } = auth;

  const myKeysRes = await db
    .prepare(
      `SELECT id, user_email, name, key_prefix, link_mode, request_count, last_used_at, revoked_at, created_at
       FROM api_keys
       WHERE user_email = ?1
       ORDER BY CASE WHEN revoked_at IS NULL THEN 0 ELSE 1 END, created_at DESC`,
    )
    .bind(user.email)
    .all();

  const myKeys = (myKeysRes.results || []).map(mapKeyRow);
  const activeKeyCount = myKeys.filter((k) => !k.revokedAt).length;

  let members = null;
  let allKeys = null;

  if (user.role === 'owner' || user.role === 'admin') {
    const membersRes = await db
      .prepare(
        `SELECT u.email, u.role, u.display_name, u.note, u.added_by, u.created_at, u.updated_at,
                COUNT(CASE WHEN k.revoked_at IS NULL THEN 1 END) AS active_key_count,
                COALESCE(SUM(k.request_count), 0) AS total_requests
         FROM allowed_users u
         LEFT JOIN api_keys k ON k.user_email = u.email
         GROUP BY u.email
         ORDER BY
           CASE u.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
           u.created_at ASC`,
      )
      .all();

    members = (membersRes.results || []).map((m) => ({
      email: m.email,
      role: ownerEmail && m.email === ownerEmail ? 'owner' : m.role,
      displayName: m.display_name || '',
      note: m.note || '',
      addedBy: m.added_by || '',
      createdAt: m.created_at,
      updatedAt: m.updated_at,
      activeKeyCount: Number(m.active_key_count ?? 0),
      totalRequests: Number(m.total_requests ?? 0),
      isOwnerBootstrap: Boolean(ownerEmail && m.email === ownerEmail),
    }));

    const keysQuery =
      user.role === 'owner'
        ? db.prepare(
            `SELECT k.id, k.user_email, k.name, k.key_prefix, k.link_mode, k.request_count,
                    k.last_used_at, k.revoked_at, k.created_at,
                    u.role AS owner_role, u.display_name AS owner_display_name
             FROM api_keys k
             LEFT JOIN allowed_users u ON u.email = k.user_email
             ORDER BY CASE WHEN k.revoked_at IS NULL THEN 0 ELSE 1 END, k.created_at DESC`,
          )
        : db
            .prepare(
              `SELECT k.id, k.user_email, k.name, k.key_prefix, k.link_mode, k.request_count,
                      k.last_used_at, k.revoked_at, k.created_at,
                      u.role AS owner_role, u.display_name AS owner_display_name
               FROM api_keys k
               LEFT JOIN allowed_users u ON u.email = k.user_email
               WHERE u.role = 'user' OR u.role IS NULL OR k.user_email = ?1
               ORDER BY CASE WHEN k.revoked_at IS NULL THEN 0 ELSE 1 END, k.created_at DESC`,
            )
            .bind(user.email);

    const allKeysRes = await keysQuery.all();
    allKeys = (allKeysRes.results || []).map(mapKeyRow);
  }

  return portalJsonResponse({
    authenticated: true,
    authSource,
    accessApiConfigured: isAccessApiConfigured(env),
    user,
    limits: {
      rateLimitPerMin: user.role in ROLE_RATE_LIMITS ? ROLE_RATE_LIMITS[user.role] : 60,
      maxActiveKeys: user.role in ROLE_MAX_ACTIVE_KEYS ? ROLE_MAX_ACTIVE_KEYS[user.role] : 5,
      activeKeyCount,
    },
    myKeys,
    ...(members ? { members } : {}),
    ...(allKeys ? { allKeys } : {}),
  });
}

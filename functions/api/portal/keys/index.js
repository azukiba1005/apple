// Cloudflare Pages Function: /api/portal/keys
// GET  : 自身のAPIキー一覧（owner/admin は ?scope=all で管理対象キー一覧も取得可）
// POST : 新規APIキー発行（Web Crypto SHA-256 ハッシュ保存・平文はレスポンスの1回のみ返却）
import {
  authenticatePortalRequest,
  generateApiKeyRecord,
  portalJsonResponse,
  ROLE_MAX_ACTIVE_KEYS,
  VALID_LINK_MODES,
} from '../../../../scripts/lib/api-platform.mjs';

function formatKey(row) {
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
    ...(row.owner_role ? { ownerRole: row.owner_role } : {}),
  };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  const db = env.DB;
  const { user } = auth;
  const url = new URL(request.url);
  const scope = url.searchParams.get('scope') || 'mine';

  if (scope === 'all' && (user.role === 'owner' || user.role === 'admin')) {
    const stmt =
      user.role === 'owner'
        ? db.prepare(
            `SELECT k.id, k.user_email, k.name, k.key_prefix, k.link_mode, k.request_count,
                    k.last_used_at, k.revoked_at, k.created_at, u.role AS owner_role
             FROM api_keys k
             LEFT JOIN allowed_users u ON u.email = k.user_email
             ORDER BY CASE WHEN k.revoked_at IS NULL THEN 0 ELSE 1 END, k.created_at DESC`,
          )
        : db
            .prepare(
              `SELECT k.id, k.user_email, k.name, k.key_prefix, k.link_mode, k.request_count,
                      k.last_used_at, k.revoked_at, k.created_at, u.role AS owner_role
               FROM api_keys k
               LEFT JOIN allowed_users u ON u.email = k.user_email
               WHERE u.role = 'user' OR u.role IS NULL OR k.user_email = ?1
               ORDER BY CASE WHEN k.revoked_at IS NULL THEN 0 ELSE 1 END, k.created_at DESC`,
            )
            .bind(user.email);

    const { results } = await stmt.all();
    return portalJsonResponse({ keys: (results || []).map(formatKey) });
  }

  const { results } = await db
    .prepare(
      `SELECT id, user_email, name, key_prefix, link_mode, request_count, last_used_at, revoked_at, created_at
       FROM api_keys
       WHERE user_email = ?1
       ORDER BY CASE WHEN revoked_at IS NULL THEN 0 ELSE 1 END, created_at DESC`,
    )
    .bind(user.email)
    .all();

  return portalJsonResponse({ keys: (results || []).map(formatKey) });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return portalJsonResponse({ error: 'リクエストJSONの形式が不正です。', code: 'BAD_JSON' }, 400);
  }

  const name = String(body?.name ?? '').trim();
  if (!name || name.length > 80) {
    return portalJsonResponse(
      { error: 'キーの識別名（name）を1〜80文字で入力してください。', code: 'INVALID_NAME' },
      400,
    );
  }

  const rawLinkMode = String(body?.linkMode ?? 'default').trim().toLowerCase();
  const linkMode = rawLinkMode === 'raw' ? 'direct' : rawLinkMode;
  if (!VALID_LINK_MODES.includes(linkMode)) {
    return portalJsonResponse(
      { error: "linkMode は 'default' または 'direct' を指定してください。", code: 'INVALID_LINK_MODE' },
      400,
    );
  }

  const db = env.DB;
  const { user } = auth;
  const maxKeys = ROLE_MAX_ACTIVE_KEYS[user.role];

  if (maxKeys != null) {
    const cntRow = await db
      .prepare('SELECT COUNT(*) AS cnt FROM api_keys WHERE user_email = ?1 AND revoked_at IS NULL')
      .bind(user.email)
      .first();
    const activeCount = Number(cntRow?.cnt ?? 0);
    if (activeCount >= maxKeys) {
      return portalJsonResponse(
        {
          error: `有効なAPIキーの発行上限（最大${maxKeys}個）に達しています。不要なキーを失効させてから新しく発行してください。`,
          code: 'KEY_LIMIT_REACHED',
          maxActiveKeys: maxKeys,
        },
        400,
      );
    }
  }

  const { id, rawKey, keyPrefix, keyHash } = await generateApiKeyRecord();
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO api_keys (id, user_email, name, key_prefix, key_hash, link_mode, request_count, last_used_at, revoked_at, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, NULL, NULL, ?7)`,
    )
    .bind(id, user.email, name, keyPrefix, keyHash, linkMode, now)
    .run();

  return portalJsonResponse(
    {
      key: {
        id,
        userEmail: user.email,
        name,
        keyPrefix,
        linkMode,
        requestCount: 0,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: now,
      },
      rawKey,
      notice:
        'このAPIキー平文（apa_live_...）は今回限り表示されます。サーバーにはSHA-256ハッシュ値のみ保存されるため、必ず安全な場所に控えてください。',
    },
    201,
  );
}

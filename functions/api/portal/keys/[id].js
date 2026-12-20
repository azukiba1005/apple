// Cloudflare Pages Function: /api/portal/keys/:id
// PATCH  : 自身のAPIキーの link_mode（'default' | 'direct'）または識別名を変更
// POST   : ?action=reissue（または { action: 'reissue' }）でキーを再発行（旧キー失効＋新キー平文返却）
// DELETE : APIキーの失効・削除（自身のキー、または owner は全キー、admin は一般ユーザーキーを強制失効可）
import {
  authenticatePortalRequest,
  generateApiKeyRecord,
  portalJsonResponse,
  VALID_LINK_MODES,
} from '../../../../scripts/lib/api-platform.mjs';

async function loadTargetKey(db, keyId) {
  return await db
    .prepare(
      `SELECT k.id, k.user_email, k.name, k.key_prefix, k.link_mode, k.request_count,
              k.last_used_at, k.revoked_at, k.created_at, u.role AS owner_role
       FROM api_keys k
       LEFT JOIN allowed_users u ON u.email = k.user_email
       WHERE k.id = ?1
       LIMIT 1`,
    )
    .bind(keyId)
    .first();
}

export async function onRequestPatch(context) {
  const { request, env, params } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  const keyId = String(params?.id ?? '').trim();
  if (!keyId) {
    return portalJsonResponse({ error: 'キーIDが必要です。', code: 'MISSING_ID' }, 400);
  }

  const db = env.DB;
  const target = await loadTargetKey(db, keyId);
  if (!target) {
    return portalJsonResponse({ error: '指定されたAPIキーが見つかりません。', code: 'NOT_FOUND' }, 404);
  }

  if (target.user_email !== auth.user.email && auth.user.role !== 'owner') {
    return portalJsonResponse(
      { error: '他のメンバーのAPIキー設定は変更できません。', code: 'FORBIDDEN' },
      403,
    );
  }

  if (target.revoked_at) {
    return portalJsonResponse(
      { error: '失効済みのAPIキーは変更できません。', code: 'ALREADY_REVOKED' },
      400,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return portalJsonResponse({ error: 'リクエストJSONの形式が不正です。', code: 'BAD_JSON' }, 400);
  }

  let nextName = target.name;
  if (body?.name !== undefined) {
    const trimmed = String(body.name).trim();
    if (!trimmed || trimmed.length > 80) {
      return portalJsonResponse(
        { error: 'キー識別名は1〜80文字で指定してください。', code: 'INVALID_NAME' },
        400,
      );
    }
    nextName = trimmed;
  }

  let nextLinkMode = target.link_mode;
  if (body?.linkMode !== undefined) {
    const raw = String(body.linkMode).trim().toLowerCase();
    const normalized = raw === 'raw' ? 'direct' : raw;
    if (!VALID_LINK_MODES.includes(normalized)) {
      return portalJsonResponse(
        { error: "linkMode は 'default' または 'direct' を指定してください。", code: 'INVALID_LINK_MODE' },
        400,
      );
    }
    nextLinkMode = normalized;
  }

  await db
    .prepare('UPDATE api_keys SET name = ?1, link_mode = ?2 WHERE id = ?3')
    .bind(nextName, nextLinkMode, keyId)
    .run();

  return portalJsonResponse({
    key: {
      id: target.id,
      userEmail: target.user_email,
      name: nextName,
      keyPrefix: target.key_prefix,
      linkMode: nextLinkMode,
      requestCount: Number(target.request_count ?? 0),
      lastUsedAt: target.last_used_at || null,
      revokedAt: null,
      createdAt: target.created_at,
    },
  });
}

export async function onRequestPost(context) {
  const { request, env, params } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  const keyId = String(params?.id ?? '').trim();
  const db = env.DB;
  const target = await loadTargetKey(db, keyId);
  if (!target) {
    return portalJsonResponse({ error: '指定されたAPIキーが見つかりません。', code: 'NOT_FOUND' }, 404);
  }

  const url = new URL(request.url);
  let body = {};
  try {
    body = await request.json();
  } catch {
    /* empty body ok */
  }
  const action = String(body?.action || url.searchParams.get('action') || 'reissue').toLowerCase();

  if (action !== 'reissue') {
    return portalJsonResponse({ error: '未対応のアクションです。', code: 'INVALID_ACTION' }, 400);
  }

  if (target.user_email !== auth.user.email) {
    return portalJsonResponse(
      { error: 'APIキーの再発行はキー所有者本人のみ実行できます。', code: 'FORBIDDEN' },
      403,
    );
  }

  if (String(target.key_prefix ?? '').startsWith('oauth_')) {
    return portalJsonResponse(
      {
        error:
          'OAuth連携キーは平文APIキーの再発行対象外です。トークンを再取得する場合は接続先のAIクライアントから再認可を行ってください。',
        code: 'CANNOT_REISSUE_OAUTH_KEY',
      },
      400,
    );
  }

  const { id: newId, rawKey, keyPrefix, keyHash } = await generateApiKeyRecord();
  const now = new Date().toISOString();

  await db.batch([
    db
      .prepare('UPDATE api_keys SET revoked_at = COALESCE(revoked_at, ?1) WHERE id = ?2')
      .bind(now, target.id),
    db
      .prepare('UPDATE oauth_tokens SET revoked_at = COALESCE(revoked_at, ?1) WHERE api_key_id = ?2')
      .bind(now, target.id),
    db
      .prepare(
        `INSERT INTO api_keys (id, user_email, name, key_prefix, key_hash, link_mode, request_count, last_used_at, revoked_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, NULL, NULL, ?7)`,
      )
      .bind(newId, auth.user.email, target.name, keyPrefix, keyHash, target.link_mode, now),
  ]);

  return portalJsonResponse(
    {
      revokedKeyId: target.id,
      key: {
        id: newId,
        userEmail: auth.user.email,
        name: target.name,
        keyPrefix,
        linkMode: target.link_mode,
        requestCount: 0,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: now,
      },
      rawKey,
      notice:
        '旧APIキーを失効させ、新しいAPIキーを発行しました。平文キーは今回限り表示されます。',
    },
    201,
  );
}

export async function onRequestDelete(context) {
  const { request, env, params } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  const keyId = String(params?.id ?? '').trim();
  const db = env.DB;
  const target = await loadTargetKey(db, keyId);
  if (!target) {
    return portalJsonResponse({ error: '指定されたAPIキーが見つかりません。', code: 'NOT_FOUND' }, 404);
  }

  const caller = auth.user;
  const isSelf = target.user_email === caller.email;
  const targetEffectiveRole =
    auth.ownerEmail && target.user_email === auth.ownerEmail ? 'owner' : target.owner_role;

  if (!isSelf) {
    if (caller.role === 'user') {
      return portalJsonResponse(
        { error: '他のユーザーのAPIキーを失効させる権限がありません。', code: 'FORBIDDEN' },
        403,
      );
    }
    if (caller.role === 'admin' && (targetEffectiveRole === 'owner' || targetEffectiveRole === 'admin')) {
      return portalJsonResponse(
        {
          error: '管理者（admin）はオーナーまたは他の管理者のAPIキーを失効させることはできません。',
          code: 'ADMIN_CANNOT_REVOKE_PRIVILEGED_KEY',
        },
        403,
      );
    }
  }

  const url = new URL(request.url);
  const hardDelete = url.searchParams.get('hard') === '1' && (isSelf || caller.role === 'owner');
  const now = new Date().toISOString();

  if (hardDelete && target.revoked_at) {
    await db.batch([
      db.prepare('DELETE FROM oauth_tokens WHERE api_key_id = ?1').bind(keyId),
      db.prepare('DELETE FROM api_keys WHERE id = ?1').bind(keyId),
    ]);
    return portalJsonResponse({ deleted: true, id: keyId });
  }

  await db.batch([
    db
      .prepare('UPDATE api_keys SET revoked_at = COALESCE(revoked_at, ?1) WHERE id = ?2')
      .bind(now, keyId),
    db
      .prepare('UPDATE oauth_tokens SET revoked_at = COALESCE(revoked_at, ?1) WHERE api_key_id = ?2')
      .bind(now, keyId),
  ]);

  return portalJsonResponse({
    revoked: true,
    id: keyId,
    revokedAt: target.revoked_at || now,
  });
}

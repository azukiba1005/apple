// Cloudflare Pages Function: /api/portal/users/:email
// PATCH  : メンバーのロール変更（admin 昇格・降格は owner 専用。owner 自身の降格は不可）およびメモ・表示名更新
// DELETE : メンバー削除 ＋ APIキー一括失効 ＋ Cloudflare Zero Trust Access ポリシー自動同期
import {
  authenticatePortalRequest,
  normalizeEmail,
  portalJsonResponse,
  syncCloudflareAccessPolicy,
} from '../../../../scripts/lib/api-platform.mjs';

export async function onRequestPatch(context) {
  const { request, env, params } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  const caller = auth.user;
  if (caller.role !== 'owner' && caller.role !== 'admin') {
    return portalJsonResponse(
      { error: 'メンバー情報の編集権限がありません。', code: 'FORBIDDEN' },
      403,
    );
  }

  const targetEmail = normalizeEmail(decodeURIComponent(String(params?.email ?? '')));
  if (!targetEmail) {
    return portalJsonResponse({ error: '対象メールアドレスが不正です。', code: 'INVALID_EMAIL' }, 400);
  }

  const db = env.DB;
  const target = await db
    .prepare('SELECT email, role, display_name, note, added_by, created_at, updated_at FROM allowed_users WHERE email = ?1')
    .bind(targetEmail)
    .first();

  if (!target) {
    return portalJsonResponse({ error: '対象メンバーが見つかりません。', code: 'NOT_FOUND' }, 404);
  }

  const isTargetOwner =
    target.role === 'owner' || Boolean(auth.ownerEmail && target.email === auth.ownerEmail);

  let body;
  try {
    body = await request.json();
  } catch {
    return portalJsonResponse({ error: 'リクエストJSONの形式が不正です。', code: 'BAD_JSON' }, 400);
  }

  // admin は owner や他の admin の編集不可、またロール変更も不可
  if (caller.role === 'admin') {
    if (isTargetOwner || target.role === 'admin') {
      return portalJsonResponse(
        { error: '管理者（admin）はオーナーや他の管理者を編集できません。', code: 'FORBIDDEN' },
        403,
      );
    }
    if (body?.role !== undefined && String(body.role).trim().toLowerCase() !== 'user') {
      return portalJsonResponse(
        { error: 'ロールの変更（adminへの昇格・降格）はオーナー（owner）のみ実行できます。', code: 'FORBIDDEN' },
        403,
      );
    }
  }

  let nextRole = isTargetOwner ? 'owner' : target.role;
  if (body?.role !== undefined) {
    const requestedRole = String(body.role).trim().toLowerCase();
    if (isTargetOwner && requestedRole !== 'owner') {
      return portalJsonResponse(
        { error: 'オーナー自身のロールを降格させることはできません。', code: 'CANNOT_DEMOTE_OWNER' },
        400,
      );
    }
    if (!isTargetOwner) {
      if (requestedRole !== 'admin' && requestedRole !== 'user') {
        return portalJsonResponse(
          { error: "変更後のロールは 'admin' または 'user' を指定してください。", code: 'INVALID_ROLE' },
          400,
        );
      }
      nextRole = requestedRole;
    }
  }

  const nextDisplayName =
    body?.displayName !== undefined
      ? String(body.displayName).trim().slice(0, 80)
      : target.display_name || '';
  const nextNote =
    body?.note !== undefined ? String(body.note).trim().slice(0, 240) : target.note || '';
  const now = new Date().toISOString();

  await db
    .prepare(
      'UPDATE allowed_users SET role = ?1, display_name = ?2, note = ?3, updated_at = ?4 WHERE email = ?5',
    )
    .bind(nextRole, nextDisplayName || null, nextNote || null, now, targetEmail)
    .run();

  return portalJsonResponse({
    member: {
      email: targetEmail,
      role: nextRole,
      displayName: nextDisplayName,
      note: nextNote,
      addedBy: target.added_by || '',
      createdAt: target.created_at,
      updatedAt: now,
      isOwnerBootstrap: Boolean(auth.ownerEmail && targetEmail === auth.ownerEmail),
    },
  });
}

export async function onRequestDelete(context) {
  const { request, env, params } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  const caller = auth.user;
  if (caller.role !== 'owner' && caller.role !== 'admin') {
    return portalJsonResponse(
      { error: 'メンバー削除には管理者（admin）以上の権限が必要です。', code: 'FORBIDDEN' },
      403,
    );
  }

  const targetEmail = normalizeEmail(decodeURIComponent(String(params?.email ?? '')));
  if (!targetEmail) {
    return portalJsonResponse({ error: '対象メールアドレスが不正です。', code: 'INVALID_EMAIL' }, 400);
  }

  const db = env.DB;
  const target = await db
    .prepare('SELECT email, role FROM allowed_users WHERE email = ?1')
    .bind(targetEmail)
    .first();

  if (!target) {
    return portalJsonResponse({ error: '対象メンバーが見つかりません。', code: 'NOT_FOUND' }, 404);
  }

  const isTargetOwner =
    target.role === 'owner' || Boolean(auth.ownerEmail && target.email === auth.ownerEmail);

  if (isTargetOwner) {
    return portalJsonResponse(
      { error: 'オーナー（owner）を削除することはできません。', code: 'CANNOT_DELETE_OWNER' },
      400,
    );
  }

  if (caller.role === 'admin' && target.role !== 'user') {
    return portalJsonResponse(
      {
        error: '管理者（admin）が削除できるのは一般ユーザー（user）のみです。他の管理者の削除はオーナーのみ実行できます。',
        code: 'ADMIN_CANNOT_DELETE_PRIVILEGED',
      },
      403,
    );
  }

  const now = new Date().toISOString();
  await db.batch([
    db.prepare('DELETE FROM allowed_users WHERE email = ?1').bind(targetEmail),
    db
      .prepare(
        `UPDATE oauth_tokens
         SET revoked_at = COALESCE(revoked_at, ?1)
         WHERE api_key_id IN (SELECT id FROM api_keys WHERE user_email = ?2)`,
      )
      .bind(now, targetEmail),
    db
      .prepare('UPDATE api_keys SET revoked_at = COALESCE(revoked_at, ?1) WHERE user_email = ?2')
      .bind(now, targetEmail),
  ]);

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

  return portalJsonResponse({
    deleted: true,
    email: targetEmail,
    accessSync,
  });
}

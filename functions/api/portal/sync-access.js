// Cloudflare Pages Function: /api/portal/sync-access
// POST : D1 の allowed_users と Cloudflare Zero Trust Access ポリシーを手動で完全再同期（owner 専用）
import {
  authenticatePortalRequest,
  portalJsonResponse,
  syncCloudflareAccessPolicy,
} from '../../../scripts/lib/api-platform.mjs';

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    return portalJsonResponse({ error: auth.error, code: auth.code }, auth.status);
  }

  if (auth.user.role !== 'owner') {
    return portalJsonResponse(
      {
        error: 'Cloudflare Access ポリシーの手動再同期はオーナー（owner）のみ実行できます。',
        code: 'FORBIDDEN_OWNER_ONLY',
      },
      403,
    );
  }

  try {
    const accessSync = await syncCloudflareAccessPolicy(env.DB, env);
    return portalJsonResponse({ ok: true, accessSync });
  } catch (err) {
    return portalJsonResponse(
      {
        ok: false,
        error: String(err?.message ?? err),
        code: 'ACCESS_SYNC_FAILED',
      },
      502,
    );
  }
}

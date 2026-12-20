// Cloudflare Pages Function: GET /api/portal/oauth-approve
// Cloudflare Access 保護下（/api/portal/*）のワンクリック OAuth 承認エンドポイント
import { handlePortalOAuthApproveGet } from '../../../scripts/lib/oauth.mjs';

export async function onRequestGet(context) {
  return handlePortalOAuthApproveGet(context);
}

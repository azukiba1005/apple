// Cloudflare Pages Function: POST /api/oauth/revoke
// RFC 7009 OAuth 2.0 Token Revocation エンドポイント
import {
  handleOAuthRevoke,
  oauthOptionsResponse,
} from '../../../scripts/lib/oauth.mjs';

export function onRequestOptions() {
  return oauthOptionsResponse();
}

export async function onRequestPost(context) {
  return handleOAuthRevoke(context);
}

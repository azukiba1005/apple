// Cloudflare Pages Function: POST /api/oauth/register
// RFC 7591 OAuth 2.0 Dynamic Client Registration エンドポイント
import {
  handleOAuthRegister,
  oauthOptionsResponse,
} from '../../../scripts/lib/oauth.mjs';

export function onRequestOptions() {
  return oauthOptionsResponse();
}

export async function onRequestPost(context) {
  return handleOAuthRegister(context);
}

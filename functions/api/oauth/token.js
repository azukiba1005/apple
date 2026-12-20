// Cloudflare Pages Function: POST /api/oauth/token
// OAuth 2.1 トークン発行・PKCE S256検証・リフレッシュトークンローテーション
import {
  handleOAuthToken,
  oauthOptionsResponse,
} from '../../../scripts/lib/oauth.mjs';

export function onRequestOptions() {
  return oauthOptionsResponse();
}

export async function onRequestPost(context) {
  return handleOAuthToken(context);
}

// Cloudflare Pages Function: GET & POST /api/oauth/authorize
// OAuth 2.1 Authorization Code + PKCE (S256) 認可画面表示 ＆ APIキー認可処理
import {
  handleOAuthAuthorizeGet,
  handleOAuthAuthorizePost,
  oauthOptionsResponse,
} from '../../../scripts/lib/oauth.mjs';

export function onRequestOptions() {
  return oauthOptionsResponse();
}

export async function onRequestGet(context) {
  return handleOAuthAuthorizeGet(context);
}

export async function onRequestPost(context) {
  return handleOAuthAuthorizePost(context);
}

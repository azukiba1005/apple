// Cloudflare Pages Function: GET /api/portal/login
// Cloudflare Access で `/api/portal/*` を保護している際、ブラウザのトップレベル遷移でこのURLを開かせることで
// Access の認証画面（ワンタイムPIN / Google / GitHub 等）を通過させて Cookie を確立し、
// 認証完了後に開発者コンソール（/?view=developers）へスムーズにリダイレクトする。
import { authenticatePortalRequest } from '../../../scripts/lib/api-platform.mjs';

export async function onRequestGet(context) {
  const { request, env } = context;
  // 初回ログイン時に OWNER_EMAIL のブートストラップも確実に走らせる
  await authenticatePortalRequest(request, env).catch(() => {});
  const dest = new URL('/?view=developers', request.url);
  return Response.redirect(dest.toString(), 302);
}

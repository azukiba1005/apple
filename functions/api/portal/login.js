// Cloudflare Pages Function: GET /api/portal/login
// Cloudflare Access で `/api/portal/*` を保護している際、ブラウザのトップレベル遷移でこのURLを開かせることで
// Access の認証画面（ワンタイムPIN / Google / GitHub 等）を通過させて Cookie を確立し、
// 認証完了後に開発者コンソール（/developers/ または /developers/?tab=applications）へリダイレクトする。
import { authenticatePortalRequest } from '../../../scripts/lib/api-platform.mjs';

export async function onRequestGet(context) {
  const { request, env } = context;
  await authenticatePortalRequest(request, env).catch(() => {});
  const reqUrl = new URL(request.url);
  const nextTab = reqUrl.searchParams.get('next') || reqUrl.searchParams.get('tab') || '';
  const dest = new URL('/developers/', request.url);
  if (nextTab === 'applications') {
    dest.searchParams.set('tab', 'applications');
  }
  return Response.redirect(dest.toString(), 302);
}

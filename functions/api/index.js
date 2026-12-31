// Cloudflare Pages Function: /api (ルート直下アクセス時の JSON 404 ハンドラ)
import { createApiNotFoundResponse } from '../../scripts/lib/routes.mjs';

export function onRequest(context) {
  return createApiNotFoundResponse(context.request);
}

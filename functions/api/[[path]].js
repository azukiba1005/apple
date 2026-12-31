// Cloudflare Pages Function: /api/* (未定義 API エンドポイント用キャッチオール JSON 404 ハンドラ)
// 既存の静的ルートおよび動的ルート ([id].js 等) より低い優先度で評価され、
// 未定義の /api/... リクエストに対して HTML ではなく JSON 404 (ENDPOINT_NOT_FOUND) を返す。
import { createApiNotFoundResponse } from '../../scripts/lib/routes.mjs';

export function onRequest(context) {
  return createApiNotFoundResponse(context.request);
}

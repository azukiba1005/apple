// Cloudflare Pages Function: /api/v1/refurbished
// Apple認定整備済品のリアルタイム在庫・定価割引率リスト取得（?category=, ?q=, ?affiliate=default|raw 対応）
import {
  authenticateV1Request,
  injectMoshimoEnv,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../scripts/lib/api-platform.mjs';
import { queryRefurbishedStock } from '../../../scripts/lib/v1-data.mjs';

export function onRequestOptions() {
  return v1OptionsResponse();
}

export async function onRequestGet(context) {
  const auth = await authenticateV1Request(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const moshimoCfg = injectMoshimoEnv(env);
  const url = new URL(request.url);

  const result = await queryRefurbishedStock(context, {
    category: url.searchParams.get('category'),
    q: url.searchParams.get('q'),
    affiliateMode: auth.affiliateMode,
    moshimoCfg,
  });

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: result.schemaVersion,
        endpoint: '/api/v1/refurbished',
        affiliateMode: auth.affiliateMode,
        category: result.categoryFilter || 'all',
        query: result.qRaw || null,
        totalCount: result.items.length,
        updatedAt: result.updatedAt || null,
        cache: result.cacheStatus,
        cacheTtlSeconds: result.cacheTtlSeconds,
      },
      sources: result.sources || {},
      items: result.items,
    },
    200,
    {
      ...auth.rateHeaders,
      'X-Cache': result.cacheStatus,
    },
  );
}

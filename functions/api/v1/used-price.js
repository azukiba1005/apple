// Cloudflare Pages Function: /api/v1/used-price
// リアルタイム中古・未使用品ショップ横断在庫＆最安ランキング取得
// (?id=製品ID&storage=128GB または ?q=検索キーワード、Cloudflareエッジキャッシュ＆アフィリエイト出し分け対応)
import {
  authenticateV1Request,
  injectMoshimoEnv,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../scripts/lib/api-platform.mjs';
import { queryUsedPrices } from '../../../scripts/lib/v1-data.mjs';

export function onRequestOptions() {
  return v1OptionsResponse();
}

export async function onRequestGet(context) {
  const auth = await authenticateV1Request(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const moshimoCfg = injectMoshimoEnv(env);
  const url = new URL(request.url);

  const result = await queryUsedPrices(context, {
    id: url.searchParams.get('id'),
    productId: url.searchParams.get('productId'),
    skuId: url.searchParams.get('skuId'),
    q: url.searchParams.get('q'),
    productName: url.searchParams.get('productName'),
    storage: url.searchParams.get('storage'),
    sku: url.searchParams.get('sku'),
    connectivity: url.searchParams.get('connectivity'),
    caseMaterial: url.searchParams.get('caseMaterial'),
    material: url.searchParams.get('material'),
    category: url.searchParams.get('category'),
    launchPrice: url.searchParams.get('launchPrice'),
    currentPrice: url.searchParams.get('currentPrice'),
    releaseDate: url.searchParams.get('releaseDate'),
    limit: url.searchParams.get('limit') || 15,
    affiliateMode: auth.affiliateMode,
    moshimoCfg,
  });

  if (!result.ok) {
    return v1JsonResponse(
      {
        error: {
          code: result.code,
          message: result.message,
        },
      },
      result.status || 400,
      auth.rateHeaders,
    );
  }

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: 1,
        endpoint: '/api/v1/used-price',
        affiliateMode: auth.affiliateMode,
        cache: result.cacheStatus,
        cacheTtlSeconds: result.cacheTtlSeconds,
        offerCount: result.transformed.offers?.length ?? 0,
      },
      ...result.transformed,
    },
    200,
    {
      ...auth.rateHeaders,
      'X-Cache': result.cacheStatus,
    },
  );
}

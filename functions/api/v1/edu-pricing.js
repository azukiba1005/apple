// Cloudflare Pages Function: /api/v1/edu-pricing
// Apple 学生・教職員向けストア（学割）現行全31モデルの日米価格・割引率・認定整備済品/中古比較エンドポイント
// - ?category=mac|ipad|watch|accessories|all
// - ?currency=JPY|USD (または ?lang=ja|en)
// - ?sort=discount_rate|savings|edu_price
// - ?recentlyAdded=true (新規学割対象に追加された Apple Watch 等のみ抽出)
import {
  authenticateV1Request,
  injectMoshimoEnv,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../scripts/lib/api-platform.mjs';
import { queryEduPricing } from '../../../scripts/lib/v1-data.mjs';

export function onRequestOptions() {
  return v1OptionsResponse();
}

export async function onRequestGet(context) {
  const auth = await authenticateV1Request(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const moshimoCfg = injectMoshimoEnv(env);
  const url = new URL(request.url);

  const result = await queryEduPricing(context, {
    category: url.searchParams.get('category'),
    currency: url.searchParams.get('currency'),
    lang: url.searchParams.get('lang') || url.searchParams.get('locale'),
    sortBy: url.searchParams.get('sort') || url.searchParams.get('sortBy'),
    recentlyAddedOnly:
      url.searchParams.get('recentlyAdded') || url.searchParams.get('recentlyAddedOnly'),
    affiliateMode: auth.affiliateMode,
    moshimoCfg,
  });

  const hasRefurbCache =
    result.currency === 'JPY' &&
    result.refurbishedCacheStatus &&
    result.refurbishedCacheStatus !== 'NOT_APPLICABLE';

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: result.schemaVersion,
        endpoint: '/api/v1/edu-pricing',
        affiliateMode: auth.affiliateMode,
        currency: result.currency,
        locale: result.locale,
        category: result.categoryFilter || 'all',
        sortBy: result.sortBy,
        ...(result.recentlyAddedOnly ? { recentlyAddedOnly: true } : {}),
        totalCount: result.items.length,
        eligibleCategories: result.eligibleCategories,
        ...(result.currency === 'JPY'
          ? {
              refurbishedUpdatedAt: result.refurbishedUpdatedAt,
              refurbishedCache: result.refurbishedCacheStatus,
            }
          : {}),
        latestUsdJpy: result.latestUsdJpy,
        datasetGeneratedAt: result.datasetGeneratedAt,
      },
      eligibilityNote: result.eligibilityNote,
      items: result.items,
    },
    200,
    {
      ...auth.rateHeaders,
      ...(hasRefurbCache ? { 'X-Cache': result.refurbishedCacheStatus } : {}),
    },
  );
}

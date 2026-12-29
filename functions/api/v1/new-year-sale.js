// Cloudflare Pages Function: /api/v1/new-year-sale
// Appleの初売り2027（2027/1/2〜1/5）対象全33モデルの直販実質 vs 認定整備済品 vs 中古最安 損得比較エンドポイント
// ※ 期間終了後（phase === 'ended'）もアーカイブ状態として比較データを返却
import {
  authenticateV1Request,
  injectMoshimoEnv,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../scripts/lib/api-platform.mjs';
import { queryNewYearSaleComparison } from '../../../scripts/lib/v1-data.mjs';

export function onRequestOptions() {
  return v1OptionsResponse();
}

export async function onRequestGet(context) {
  const auth = await authenticateV1Request(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const moshimoCfg = injectMoshimoEnv(env);
  const url = new URL(request.url);

  const result = await queryNewYearSaleComparison(context, {
    category: url.searchParams.get('category'),
    sortBy: url.searchParams.get('sort') || url.searchParams.get('sortBy'),
    affiliateMode: auth.affiliateMode,
    moshimoCfg,
  });

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: result.schemaVersion,
        endpoint: '/api/v1/new-year-sale',
        affiliateMode: auth.affiliateMode,
        phase: result.phase,
        isArchived: result.phase === 'ended',
        category: result.categoryFilter || 'all',
        sortBy: result.sortBy,
        totalCount: result.items.length,
        uncatalogedCount: result.uncatalogedItems.length,
        notableExclusionCount: result.notableExclusions.length,
        refurbishedUpdatedAt: result.refurbishedUpdatedAt,
        refurbishedCache: result.refurbishedCacheStatus,
        datasetGeneratedAt: result.datasetGeneratedAt,
      },
      campaign: result.campaign,
      items: result.items,
      uncatalogedItems: result.uncatalogedItems,
      notableExclusions: result.notableExclusions,
    },
    200,
    {
      ...auth.rateHeaders,
      'X-Cache': result.refurbishedCacheStatus,
    },
  );
}

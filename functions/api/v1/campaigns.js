// Cloudflare Pages Function: /api/v1/campaigns
// Apple セール・学割キャンペーン統合エンドポイント（初売り2027 / 新学期学割2026 / 初売り2026）
// - ?id 未指定（または ?id=list）: 全収録キャンペーンのサマリー一覧を返却
// - ?id=hatsuuri-2027 | shingakki-2026 | hatsuuri-2026（エイリアス対応）: 対象モデル一覧・還元額・実質額詳細を返却
import {
  authenticateV1Request,
  injectMoshimoEnv,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../scripts/lib/api-platform.mjs';
import { querySaleCampaign } from '../../../scripts/lib/v1-data.mjs';

export function onRequestOptions() {
  return v1OptionsResponse();
}

export async function onRequestGet(context) {
  const auth = await authenticateV1Request(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const moshimoCfg = injectMoshimoEnv(env);
  const url = new URL(request.url);

  const rawId =
    url.searchParams.get('id') ??
    url.searchParams.get('campaignId') ??
    url.searchParams.get('campaign') ??
    '';

  const result = await querySaleCampaign(context, {
    id: rawId,
    category: url.searchParams.get('category'),
    sortBy: url.searchParams.get('sort') || url.searchParams.get('sortBy'),
    period: url.searchParams.get('period'),
    affiliateMode: auth.affiliateMode,
    moshimoCfg,
  });

  if (!result.ok) {
    return v1JsonResponse(
      {
        error: {
          code: result.code || 'CAMPAIGN_NOT_FOUND',
          message: result.message,
          ...(result.availableCampaignIds
            ? { availableCampaignIds: result.availableCampaignIds }
            : {}),
        },
      },
      result.status || 404,
      auth.rateHeaders,
    );
  }

  if (result.mode === 'list') {
    return v1JsonResponse(
      {
        affiliateMode: auth.affiliateMode,
        meta: {
          schemaVersion: result.schemaVersion,
          endpoint: '/api/v1/campaigns',
          affiliateMode: auth.affiliateMode,
          mode: 'list',
          totalCount: result.campaigns.length,
          availableCampaignIds: result.availableCampaignIds,
          hasActiveEvent: Boolean(result.activeEvent),
          datasetGeneratedAt: result.datasetGeneratedAt,
        },
        activeEvent: result.activeEvent ?? null,
        campaigns: result.campaigns,
      },
      200,
      auth.rateHeaders,
    );
  }

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: result.schemaVersion,
        endpoint: '/api/v1/campaigns',
        affiliateMode: auth.affiliateMode,
        mode: 'detail',
        campaignId: result.campaignId,
        phase: result.phase,
        isArchived: result.isArchived,
        isHistoricalArchive: result.isHistoricalArchive,
        comparisonMode: result.comparisonMode,
        category: result.categoryFilter || 'all',
        ...(result.campaign?.type === 'back_to_school'
          ? { period: result.periodFilter || 'all' }
          : {}),
        sortBy: result.sortBy,
        totalCount: result.items.length,
        uncatalogedCount: result.uncatalogedItems.length,
        notableExclusionCount: result.notableExclusions.length,
        ...(result.comparisonMode === 'live_market'
          ? {
              refurbishedUpdatedAt: result.refurbishedUpdatedAt,
              refurbishedCache: result.refurbishedCacheStatus,
            }
          : {}),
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
      ...(result.comparisonMode === 'live_market' && result.refurbishedCacheStatus
        ? { 'X-Cache': result.refurbishedCacheStatus }
        : {}),
    },
  );
}

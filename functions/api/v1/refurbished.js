// Cloudflare Pages Function: /api/v1/refurbished
// Apple認定整備済品のリアルタイム在庫・定価割引率リスト取得（?category=, ?q=, ?affiliate=default|raw 対応）
import {
  APPLE_REFURBISHED_PAGES,
  matchAndEnrichRefurbishedItem,
  parseAppleRefurbishedHtml,
  parseRefurbTrackerRssXml,
  REFURB_TRACKER_FEEDS,
} from '../../../scripts/fetch-refurbished.mjs';
import {
  authenticateV1Request,
  injectMoshimoEnv,
  loadProductsDataset,
  loadStaticRefurbishedDataset,
  normalizeCategoryQuery,
  transformPayloadAffiliateUrls,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../scripts/lib/api-platform.mjs';

const CACHE_TTL_SECONDS = 900;
const FETCH_TIMEOUT_MS = 8000;
const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/rss+xml,*/*;q=0.8',
  'Accept-Language': 'ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7',
};

async function fetchTextWithTimeout(targetUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(targetUrl, { signal: controller.signal, headers: BROWSER_HEADERS });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export function onRequestOptions() {
  return v1OptionsResponse();
}

export async function onRequestGet(context) {
  const auth = await authenticateV1Request(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const moshimoCfg = injectMoshimoEnv(env);
  const url = new URL(request.url);
  const categoryFilter = normalizeCategoryQuery(url.searchParams.get('category'));
  const qRaw = String(url.searchParams.get('q') ?? '').trim().normalize('NFKC').toLowerCase();

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request('https://cache.apple-price-atlas.internal/api/v1/refurbished/jp');

  let baseDataset = null;
  let cacheStatus = 'MISS';

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        baseDataset = await hit.json();
        cacheStatus = 'HIT';
      }
    } catch {
      /* ignore */
    }
  }

  if (!baseDataset) {
    const appleItems = [];
    const rssItems = [];
    let appleOk = false;
    let rssOk = false;

    await Promise.all(
      APPLE_REFURBISHED_PAGES.map(async ({ category, url: pageUrl }) => {
        try {
          const parsed = parseAppleRefurbishedHtml(await fetchTextWithTimeout(pageUrl), category);
          if (parsed.length) {
            appleOk = true;
            appleItems.push(...parsed);
          }
        } catch {
          /* fallback */
        }
      }),
    );

    const covered = new Set(appleItems.map((i) => i.category));
    await Promise.all(
      REFURB_TRACKER_FEEDS.filter((f) => !covered.has(f.category) || !appleOk).map(
        async ({ category, url: feedUrl }) => {
          try {
            const parsed = parseRefurbTrackerRssXml(await fetchTextWithTimeout(feedUrl), category);
            if (parsed.length) {
              rssOk = true;
              rssItems.push(...parsed);
            }
          } catch {
            /* ignore */
          }
        },
      ),
    );

    const rawItems = [...appleItems, ...rssItems];
    if (rawItems.length > 0) {
      const productsDataset = await loadProductsDataset(context);
      const products = productsDataset.products || [];
      const enrichedMap = new Map();

      for (const raw of rawItems) {
        const enriched = matchAndEnrichRefurbishedItem(
          { ...raw, isLiveStock: true, stockStatus: 'Live' },
          products,
        );
        if (!enriched) continue;
        const k = `${enriched.productId}:${enriched.skuId}`;
        const prev = enrichedMap.get(k);
        if (!prev || enriched.refurbishedPrice < prev.refurbishedPrice) {
          enrichedMap.set(k, enriched);
        }
      }

      const items = [...enrichedMap.values()].sort(
        (a, b) => a.refurbishedPrice - b.refurbishedPrice,
      );

      baseDataset = {
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        sources: {
          appleOfficialWeb: appleOk ? 'live' : 'fallback',
          refurbTrackerRss: rssOk ? 'live' : 'fallback',
          liveCount: items.length,
          referenceCount: 0,
          totalCount: items.length,
        },
        items,
      };

      if (cache) {
        const cacheRes = new Response(JSON.stringify(baseDataset), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, s-maxage=${CACHE_TTL_SECONDS}`,
          },
        });
        const putPromise = cache.put(cacheKey, cacheRes).catch(() => {});
        if (typeof context.waitUntil === 'function') context.waitUntil(putPromise);
        else await putPromise;
      }
    } else {
      // 外部ネットワーク不通時などは同梱の静的スナップショット (refurbished.json) に安全フォールバック
      cacheStatus = 'STATIC_FALLBACK';
      const staticRefurb = await loadStaticRefurbishedDataset(context);
      baseDataset = {
        schemaVersion: staticRefurb.schemaVersion ?? 1,
        updatedAt: staticRefurb.updatedAt || new Date().toISOString(),
        sources: {
          ...(staticRefurb.sources || {}),
          mode: 'static_snapshot',
        },
        items: Array.isArray(staticRefurb.items) ? staticRefurb.items : [],
      };
    }
  }

  let items = Array.isArray(baseDataset.items) ? baseDataset.items : [];
  if (categoryFilter) {
    items = items.filter(
      (it) => String(it.category ?? '').toLowerCase() === categoryFilter.toLowerCase(),
    );
  }
  if (qRaw) {
    const terms = qRaw.split(/\s+/).filter(Boolean);
    items = items.filter((it) => {
      const hay = [
        it.title,
        it.productName,
        it.productId,
        it.skuLabel,
        it.category,
        it.specs?.soc,
        it.specs?.cpu,
        it.specs?.gpu,
      ]
        .filter(Boolean)
        .join(' ')
        .normalize('NFKC')
        .toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }

  const transformedItems = transformPayloadAffiliateUrls(
    items,
    auth.affiliateMode,
    moshimoCfg,
  );

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: baseDataset.schemaVersion ?? 1,
        endpoint: '/api/v1/refurbished',
        affiliateMode: auth.affiliateMode,
        category: categoryFilter || 'all',
        query: qRaw || null,
        totalCount: transformedItems.length,
        updatedAt: baseDataset.updatedAt || null,
        cache: cacheStatus,
        cacheTtlSeconds: CACHE_TTL_SECONDS,
      },
      sources: baseDataset.sources || {},
      items: transformedItems,
    },
    200,
    {
      ...auth.rateHeaders,
      'X-Cache': cacheStatus,
    },
  );
}

/**
 * Apple Price Atlas: /api/v1/* および /api/mcp 共通データ取得・エッジキャッシュ基盤
 *
 * - queryUsedPrices: リアルタイム中古・未使用品横断検索 + Cloudflare エッジキャッシュ (600s) + 事前収集補完 + 安全フォールバック
 * - queryRefurbishedStock: Apple認定整備済品ライブ取得 + Cloudflare エッジキャッシュ (900s) + 静的スナップショットフォールバック
 */
import {
  buildMallFallbackLinks,
  lookupStaticUsedPriceEntry,
  resolveSkuSearchStorage,
  searchRakutenUsedPrice,
} from '../fetch-live-prices.mjs';
import {
  APPLE_REFURBISHED_PAGES,
  matchAndEnrichRefurbishedItem,
  parseAppleRefurbishedHtml,
  parseRefurbTrackerRssXml,
  REFURB_TRACKER_FEEDS,
} from '../fetch-refurbished.mjs';
import {
  findProductInCatalog,
  injectMoshimoEnv,
  loadProductsDataset,
  loadStaticRefurbishedDataset,
  loadUsedPricesDataset,
  normalizeCategoryQuery,
  readEnv,
  transformPayloadAffiliateUrls,
} from './api-platform.mjs';

export const USED_PRICE_CACHE_TTL_SECONDS = 600;
const RAKUTEN_GAP_MS = 600;

export const REFURBISHED_CACHE_TTL_SECONDS = 900;
const REFURB_FETCH_TIMEOUT_MS = 8000;
const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/rss+xml,*/*;q=0.8',
  'Accept-Language': 'ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7',
};

function normalizeCacheToken(v) {
  return String(v ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff\-_.]/g, '');
}

function inferStorageFromKeyword(q) {
  const m = String(q ?? '').normalize('NFKC').match(/\b(\d+\s*(?:GB|TB))\b/i);
  return m ? m[1].replace(/\s+/g, '').toUpperCase() : '';
}

function inferCategoryFromKeyword(q) {
  const s = String(q ?? '').toLowerCase();
  if (s.includes('vision pro')) return 'Vision';
  if (
    s.includes('airtag') ||
    s.includes('pencil') ||
    s.includes('studio display') ||
    s.includes('pro display')
  ) {
    return 'アクセサリ';
  }
  if (s.includes('homepod') || s.includes('apple tv') || s.includes('homeview')) {
    return 'TV & Home';
  }
  if (s.includes('ipad')) return 'iPad';
  if (
    s.includes('macbook') ||
    s.includes('imac') ||
    s.includes('mac mini') ||
    s.includes('mac studio')
  ) {
    return 'Mac';
  }
  if (s.includes('watch')) return 'Apple Watch';
  if (s.includes('airpods')) return 'AirPods';
  return 'iPhone';
}

export function normalizeMaterialQuery(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'aluminum' || s === 'aluminium' || s.includes('アルミ')) return 'アルミニウム';
  if (s === 'titanium' || s.includes('チタニウム') || s.includes('チタン')) return 'チタニウム';
  if (s === 'stainless' || s === 'stainless-steel' || s.includes('ステンレス')) return 'ステンレススチール';
  if (s === 'ceramic' || s.includes('セラミック')) return 'セラミック';
  if (s === 'gold' || s === '18k' || s.includes('18k')) return '18Kゴールド';
  return String(raw).trim();
}

async function fetchTextWithTimeout(targetUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REFURB_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(targetUrl, { signal: controller.signal, headers: BROWSER_HEADERS });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * /api/v1/used-price および MCP get_used_prices 共通の中古在庫・最安ランキング取得関数
 */
export async function queryUsedPrices(context, options = {}) {
  const { env } = context;
  const moshimoCfg = options.moshimoCfg || injectMoshimoEnv(env);
  const affiliateMode = options.affiliateMode === 'raw' ? 'raw' : 'default';

  const rawId = String(options.id || options.productId || '').trim();
  const rawSkuId = String(options.skuId || '').trim();
  const rawQuery = String(options.q || options.query || options.productName || '').trim();
  let storage = String(options.storage || options.sku || '').trim();
  const connectivityParam = String(options.connectivity || '').trim();
  const caseMaterialParam = normalizeMaterialQuery(
    options.caseMaterial || options.material || '',
  );
  let category = normalizeCategoryQuery(options.category) || '';
  const limitNum = Number(options.limit ?? 15);
  const offerLimit =
    Number.isFinite(limitNum) && limitNum > 0 ? Math.min(50, Math.floor(limitNum)) : 15;

  if (!rawId && !rawQuery) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_QUERY_PARAMS',
      message:
        '?id=iphone-16&storage=128GB または ?q=iPhone+16+128GB のいずれかを指定してください。',
    };
  }

  const dataset = await loadProductsDataset(context);
  const matchedProduct = findProductInCatalog(dataset.products || [], rawId || rawQuery);

  let productName = rawQuery || rawId;
  let resolvedProductId = null;
  let resolvedSkuId = rawSkuId || '';
  let resolvedSkuLabel = '';
  let launchPrice = Number(options.launchPrice || 0) || 98800;
  let currentPrice = Number(options.currentPrice || 0) || null;
  let releaseDate = String(options.releaseDate || '').trim() || '2023-09-22';
  let skuContext = null;

  if (matchedProduct) {
    resolvedProductId = matchedProduct.id;
    productName = matchedProduct.name;
    category = category || matchedProduct.category;
    releaseDate = matchedProduct.releaseDate || releaseDate;
    const skus = Array.isArray(matchedProduct.skus) ? matchedProduct.skus : [];
    let pool = caseMaterialParam
      ? skus.filter((k) => k.caseMaterial === caseMaterialParam)
      : skus;
    if (
      connectivityParam &&
      pool.some((k) => String(k.connectivity ?? '').toLowerCase() === connectivityParam.toLowerCase())
    ) {
      pool = pool.filter(
        (k) => String(k.connectivity ?? '').toLowerCase() === connectivityParam.toLowerCase(),
      );
    }
    const effectivePool = pool.length > 0 ? pool : skus;
    const lookupToken = rawSkuId || storage;
    const lookupLower = lookupToken.toLowerCase();
    const lookupCompact = lookupLower.replace(/\s+/g, '');
    const targetSku = lookupToken
      ? effectivePool.find(
          (k) =>
            String(k.id ?? '').toLowerCase() === lookupLower ||
            String(k.storage ?? '').toLowerCase() === lookupLower ||
            String(k.label ?? '').toLowerCase() === lookupLower ||
            `${lookupCompact}gb` === String(k.storage ?? '').toLowerCase().replace(/\s+/g, '') ||
            `${lookupCompact}gb` === String(k.label ?? '').toLowerCase().replace(/\s+/g, '') ||
            String(k.label ?? '').toLowerCase().includes(lookupLower) ||
            (Array.isArray(k.partNumbers) &&
              k.partNumbers.some((pn) => String(pn).toLowerCase() === lookupLower)),
        ) || effectivePool[0]
      : effectivePool[0];

    if (targetSku) {
      resolvedSkuId = targetSku.id || resolvedSkuId;
      resolvedSkuLabel = targetSku.label || '';
      storage = resolveSkuSearchStorage(targetSku, category);
      skuContext = {
        partNumbers: Array.isArray(targetSku.partNumbers) ? targetSku.partNumbers : [],
        siblingPartNumbers: skus
          .filter((k) => k.id !== targetSku.id)
          .flatMap((k) => (Array.isArray(k.partNumbers) ? k.partNumbers : [])),
        specOverrides:
          targetSku.specOverrides && typeof targetSku.specOverrides === 'object'
            ? targetSku.specOverrides
            : undefined,
      };
      const firstPrice = targetSku.priceHistory?.[0]?.appleStorePrice;
      const lastPrice = targetSku.priceHistory?.at(-1)?.appleStorePrice;
      if (typeof firstPrice === 'number' && firstPrice > 0) {
        launchPrice = firstPrice;
      }
      if (typeof lastPrice === 'number' && lastPrice > 0) {
        currentPrice = lastPrice;
      }
    }
  } else {
    if (!storage) storage = inferStorageFromKeyword(rawQuery);
    if (!category) category = inferCategoryFromKeyword(rawQuery);
    if (storage) {
      const escaped = storage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      productName =
        productName
          .replace(new RegExp(`\\b${escaped}\\b`, 'i'), '')
          .replace(/\s+/g, ' ')
          .trim() || rawQuery;
    }
  }

  const cacheIdentity = normalizeCacheToken(resolvedProductId || productName);
  const cacheVariant = normalizeCacheToken(
    [resolvedSkuId, storage, caseMaterialParam, connectivityParam].filter(Boolean).join('_') ||
      'default',
  );
  const cacheKey = new Request(
    `https://cache.apple-price-atlas.internal/api/v1/used-price/${encodeURIComponent(cacheIdentity)}/${encodeURIComponent(cacheVariant)}`,
  );
  const cache = typeof caches !== 'undefined' ? caches.default : null;

  let baseResult = null;
  let cacheStatus = 'MISS';

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        baseResult = await hit.json();
        cacheStatus = 'HIT';
      }
    } catch {
      /* ignore cache read error */
    }
  }

  if (!baseResult) {
    try {
      const live = await searchRakutenUsedPrice({
        productName,
        storage,
        category: category || 'iPhone',
        launchPrice,
        currentPrice,
        releaseDate,
        yahooAppId: readEnv(env, 'YAHOO_CLIENT_ID') || readEnv(env, 'YAHOO_APP_ID'),
        proxyUrl: readEnv(env, 'RAKUTEN_PROXY_URL'),
        rakutenGapMs: RAKUTEN_GAP_MS,
        skuContext,
      });

      let offers = Array.isArray(live.offers) ? live.offers : [];
      let usedPricing = live.usedPricing;
      let isEstimated = Boolean(live.isEstimated);
      let source = live.source;

      if ((offers.length === 0 || isEstimated) && resolvedProductId) {
        const staticUsed = await loadUsedPricesDataset(context);
        const pre = lookupStaticUsedPriceEntry(staticUsed, {
          productId: resolvedProductId,
          skuId: resolvedSkuId,
          storage,
          label: resolvedSkuLabel,
        });
        if (pre && !pre.isEstimated && pre.usedPricing && pre.usedPricing.lowestPrice > 0) {
          offers = Array.isArray(pre.offers) ? pre.offers : (pre.usedPricing.offers ?? []);
          usedPricing = pre.usedPricing || usedPricing;
          isEstimated = Boolean(pre.isEstimated);
          source = 'cached_catalog';
        }
      }

      const sortedOffers = offers
        .filter((o) => o && Number(o.price) > 0)
        .sort((a, b) => a.price - b.price);

      baseResult = {
        ...live,
        productId: resolvedProductId,
        productName,
        storage: storage || null,
        category: category || 'iPhone',
        source,
        isEstimated,
        offers: sortedOffers,
        usedPricing: usedPricing ? { ...usedPricing, offers: sortedOffers } : null,
        cachedAt: new Date().toISOString(),
      };

      if (cache) {
        const cacheRes = new Response(JSON.stringify(baseResult), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, s-maxage=${USED_PRICE_CACHE_TTL_SECONDS}`,
          },
        });
        const putPromise = cache.put(cacheKey, cacheRes).catch(() => {});
        if (typeof context.waitUntil === 'function') context.waitUntil(putPromise);
        else await putPromise;
      }
    } catch (err) {
      cacheStatus = 'BYPASS';
      const mallLinks = buildMallFallbackLinks({
        productName,
        storage,
        category: category || 'iPhone',
        launchPrice,
      });
      baseResult = {
        productId: resolvedProductId,
        productName,
        storage: storage || null,
        category: category || 'iPhone',
        source: 'fallback',
        isEstimated: true,
        offers: [],
        usedPricing: null,
        mallLinks,
        fallbackLinks: mallLinks ? [mallLinks.rakuten, mallLinks.amazon] : [],
        warning: String(err?.message ?? err),
        cachedAt: new Date().toISOString(),
      };
    }
  }

  const totalOffers = Array.isArray(baseResult.offers) ? baseResult.offers.length : 0;
  const slicedOffers = (Array.isArray(baseResult.offers) ? baseResult.offers : []).slice(
    0,
    offerLimit,
  );
  const payloadWithSlice = {
    ...baseResult,
    offers: slicedOffers,
    ...(baseResult.usedPricing
      ? { usedPricing: { ...baseResult.usedPricing, offers: slicedOffers } }
      : {}),
  };

  const transformed = transformPayloadAffiliateUrls(
    payloadWithSlice,
    affiliateMode,
    moshimoCfg,
  );

  return {
    ok: true,
    cacheStatus,
    cacheTtlSeconds: USED_PRICE_CACHE_TTL_SECONDS,
    totalOffers,
    offerLimit,
    transformed,
  };
}

/**
 * /api/v1/refurbished および MCP get_refurbished_stock 共通の認定整備済品在庫取得関数
 */
export async function queryRefurbishedStock(context, options = {}) {
  const { env } = context;
  const moshimoCfg = options.moshimoCfg || injectMoshimoEnv(env);
  const affiliateMode = options.affiliateMode === 'raw' ? 'raw' : 'default';
  const categoryFilter = normalizeCategoryQuery(options.category);
  const qRaw = String(options.q ?? options.query ?? '')
    .trim()
    .normalize('NFKC')
    .toLowerCase();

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
            'Cache-Control': `public, s-maxage=${REFURBISHED_CACHE_TTL_SECONDS}`,
          },
        });
        const putPromise = cache.put(cacheKey, cacheRes).catch(() => {});
        if (typeof context.waitUntil === 'function') context.waitUntil(putPromise);
        else await putPromise;
      }
    } else {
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

  const totalMatched = items.length;
  const hasExplicitLimit =
    options.limit != null && Number.isFinite(Number(options.limit)) && Number(options.limit) > 0;
  const effectiveLimit = hasExplicitLimit ? Math.floor(Number(options.limit)) : totalMatched;
  const sliced = hasExplicitLimit ? items.slice(0, effectiveLimit) : items;

  const transformedItems = transformPayloadAffiliateUrls(
    sliced,
    affiliateMode,
    moshimoCfg,
  );

  return {
    schemaVersion: baseDataset.schemaVersion ?? 1,
    updatedAt: baseDataset.updatedAt || null,
    sources: baseDataset.sources || {},
    cacheStatus,
    cacheTtlSeconds: REFURBISHED_CACHE_TTL_SECONDS,
    categoryFilter,
    qRaw,
    totalMatched,
    limit: effectiveLimit,
    items: transformedItems,
  };
}

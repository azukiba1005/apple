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
import {
  appleStoreUrlForCategory,
  isProductDiscontinued,
} from './performance-score.mjs';
import {
  buildNewYearSaleCampaignMeta,
  buildSkuNewYearSaleInfo,
  evaluateNewYearSaleBestOption,
  extractSkuCurrentApplePrice,
  NEW_YEAR_SALE_ITEMS,
  NOTABLE_SALE_EXCLUSIONS,
  resolveNewYearSalePhase,
  UNCATALOGED_NEW_YEAR_SALE_ITEMS,
} from './new-year-sale.mjs';
import {
  buildHistoricalCampaignDetail,
  buildSaleCampaignSummary,
  getSaleCampaignById,
  listSaleCampaignSummaries,
  normalizeCampaignPeriodFilter,
  normalizeCampaignSortKey,
  resolveActiveEventCampaign,
  SALE_CAMPAIGN_IDS,
} from './sale-campaigns.mjs';
import {
  buildProductEduPricingSummary,
  EDU_ELIGIBILITY_NOTE_EN,
  EDU_ELIGIBILITY_NOTE_JA,
  EDU_PRICING_ITEMS,
  EDU_STORE_CATEGORIES,
  eduAppleStoreUrlForCategory,
  resolveSkuEduPricing,
} from './edu-pricing.mjs';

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

const APPLE_REFURB_CATEGORY_URLS = Object.freeze({
  Mac: 'https://www.apple.com/jp/shop/refurbished/mac',
  iPad: 'https://www.apple.com/jp/shop/refurbished/ipad',
  iPhone: 'https://www.apple.com/jp/shop/refurbished/iphone',
  'Apple Watch': 'https://www.apple.com/jp/shop/refurbished/watch',
  Vision: 'https://www.apple.com/jp/shop/refurbished',
  AirPods: 'https://www.apple.com/jp/shop/refurbished/airpods',
  'TV & Home': 'https://www.apple.com/jp/shop/refurbished/appletv',
  'アクセサリ': 'https://www.apple.com/jp/shop/refurbished/accessories',
});

function hashCode32(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getSkuLaunchApplePrice(sku) {
  const fromCarrier = sku?.carriers?.apple?.launchPrice;
  if (typeof fromCarrier === 'number' && fromCarrier > 0) return fromCarrier;
  const firstPt =
    Array.isArray(sku?.priceHistory) && sku.priceHistory.length > 0 ? sku.priceHistory[0] : null;
  if (typeof firstPt?.appleStorePrice === 'number' && firstPt.appleStorePrice > 0) {
    return firstPt.appleStorePrice;
  }
  return null;
}

/**
 * 事前収集済み中古相場（sku.usedPricing + used-prices.json）または減価償却推計値から最安スナップショットを取得
 */
export function resolveCatalogSkuUsedSnapshot(product, sku, usedItemsMap = {}) {
  const precollected =
    usedItemsMap[`${product.id}:${sku.id}`] ||
    usedItemsMap[`${product.id}:${sku.storage}`] ||
    usedItemsMap[`${product.id}:${sku.label}`] ||
    null;

  const mergedUp = sku?.usedPricing
    ? {
        ...sku.usedPricing,
        offers:
          Array.isArray(sku.usedPricing.offers) && sku.usedPricing.offers.length > 0
            ? sku.usedPricing.offers
            : precollected?.offers || [],
      }
    : precollected?.usedPricing || null;

  const launchPrice = getSkuLaunchApplePrice(sku);
  const latestPrice = extractSkuCurrentApplePrice(sku);
  const storageLabel = resolveSkuSearchStorage(sku, product.category);
  const fallbackLinks = buildMallFallbackLinks({
    productName: product.name,
    storage: storageLabel,
    category: product.category,
    launchPrice: launchPrice || latestPrice || 98800,
  });

  if (mergedUp && typeof mergedUp.lowestPrice === 'number' && mergedUp.lowestPrice > 0) {
    const rSource = mergedUp.rakuten?.source;
    const ySource = mergedUp.yahoo?.source;
    const hasRealApi =
      !mergedUp.isEstimated &&
      (rSource === 'api' || ySource === 'api' || (mergedUp.offers?.length ?? 0) > 0);
    const isYahooLowest = mergedUp.lowestPlatform === 'yahoo';
    const bestOffer = isYahooLowest
      ? (mergedUp.yahoo ?? mergedUp.rakuten)
      : (mergedUp.rakuten ?? mergedUp.yahoo);
    const bestUrl =
      bestOffer?.url ||
      (isYahooLowest ? fallbackLinks?.yahoo?.url : fallbackLinks?.rakuten?.url) ||
      appleStoreUrlForCategory(product.category);
    const offers = Array.isArray(mergedUp.offers) ? mergedUp.offers : [];
    const unusedOffer = hasRealApi
      ? offers.find((o) => o && o.conditionRank === 'unused' && o.price > 0) || null
      : null;

    return {
      priceJpy: mergedUp.lowestPrice,
      platform: isYahooLowest ? 'yahoo' : 'rakuten',
      shopName: hasRealApi ? bestOffer?.shopName || null : null,
      isEstimated: !hasRealApi,
      resaleValuePercent: mergedUp.resaleValuePercent ?? null,
      unusedPriceJpy: unusedOffer ? unusedOffer.price : null,
      url: bestUrl,
    };
  }

  const basePrice = launchPrice ?? latestPrice;
  if (!basePrice || basePrice <= 0) return null;

  const relMs = Date.parse(`${product.releaseDate || '2023-09-22'}T00:00:00Z`);
  const nowMs = Date.now();
  const ageYears = Math.max(
    0,
    (nowMs - (Number.isFinite(relMs) ? relMs : nowMs)) / (365.25 * 864e5),
  );
  const catFactor =
    product.category === 'iPhone'
      ? 0.84
      : product.category === 'iPad'
        ? 0.78
        : product.category === 'Mac'
          ? 0.75
          : 0.68;
  const seed = hashCode32(`${product.id}:${sku.id}`);
  const decay = Math.pow(0.86, ageYears);
  const jitter = ((seed % 7) - 3) * 0.008;
  const rawRatio = Math.min(0.9, Math.max(0.18, catFactor * decay + jitter));
  const estimatedLowest = Math.max(3000, Math.round((basePrice * rawRatio) / 1000) * 1000 - 200);
  const isYahooLowest = seed % 2 === 0;

  return {
    priceJpy: isYahooLowest ? Math.max(3000, estimatedLowest - 1000) : estimatedLowest,
    platform: isYahooLowest ? 'yahoo' : 'rakuten',
    shopName: null,
    isEstimated: true,
    resaleValuePercent: launchPrice ? Math.round((estimatedLowest / launchPrice) * 100) : null,
    unusedPriceJpy: null,
    url:
      (isYahooLowest ? fallbackLinks?.yahoo?.url : fallbackLinks?.rakuten?.url) ||
      appleStoreUrlForCategory(product.category),
  };
}

/**
 * /api/v1/new-year-sale および MCP get_new_year_sale 共通の「Appleの初売り2027 損得比較」データ構築関数
 */
export async function queryNewYearSaleComparison(context, options = {}) {
  const { env } = context;
  const moshimoCfg = options.moshimoCfg || injectMoshimoEnv(env);
  const affiliateMode = options.affiliateMode === 'raw' ? 'raw' : 'default';
  const categoryFilter = normalizeCategoryQuery(options.category);
  const rawSort = String(options.sortBy || options.sort || 'return_rate')
    .trim()
    .toLowerCase();
  const sortBy =
    rawSort === 'gift_card' || rawSort === 'gift-card'
      ? 'gift_card'
      : rawSort === 'effective_price' || rawSort === 'effective-price'
        ? 'effective_price'
        : rawSort === 'advantage'
          ? 'advantage'
          : 'return_rate';

  const phase = resolveNewYearSalePhase({
    nowMs: options.nowMs ?? context?.nowMs,
    overridePhase: options.overridePhase ?? null,
  });

  const [productsDataset, usedDataset, refurbResult] = await Promise.all([
    loadProductsDataset(context),
    loadUsedPricesDataset(context),
    queryRefurbishedStock(context, { affiliateMode: 'raw', moshimoCfg }),
  ]);

  const products = Array.isArray(productsDataset.products) ? productsDataset.products : [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const usedItemsMap = usedDataset?.items ?? {};
  const liveRefurbItems = (Array.isArray(refurbResult.items) ? refurbResult.items : []).filter(
    (it) => it && it.isLiveStock !== false && it.stockStatus !== 'Reference',
  );

  const items = [];
  for (const entry of NEW_YEAR_SALE_ITEMS) {
    const product = productMap.get(entry.productId);
    if (!product) continue;
    if (
      categoryFilter &&
      String(product.category ?? '').toLowerCase() !== categoryFilter.toLowerCase()
    ) {
      continue;
    }

    const activeSkus = (Array.isArray(product.skus) ? product.skus : [])
      .filter((s) => !isProductDiscontinued(product, s) && extractSkuCurrentApplePrice(s) != null)
      .sort(
        (a, b) =>
          (extractSkuCurrentApplePrice(a) ?? Number.POSITIVE_INFINITY) -
          (extractSkuCurrentApplePrice(b) ?? Number.POSITIVE_INFINITY),
      );
    if (activeSkus.length === 0) continue;

    const baseSku = activeSkus[0];
    const baseSale = buildSkuNewYearSaleInfo(product, baseSku, phase, false);
    if (!baseSale) continue;

    const matchingRefurbs = liveRefurbItems
      .filter((it) => it.productId === product.id)
      .sort((a, b) => a.refurbishedPrice - b.refurbishedPrice);
    const exactSkuRefurbs = matchingRefurbs.filter(
      (it) => !it.skuId || it.skuId === baseSku.id,
    );
    const bestRefurb = exactSkuRefurbs[0] ?? matchingRefurbs[0] ?? null;

    const usedSnap = resolveCatalogSkuUsedSnapshot(product, baseSku, usedItemsMap);

    const bestOption = evaluateNewYearSaleBestOption({
      effectivePriceJpy: baseSale.effectivePriceJpy,
      refurbishedPriceJpy: bestRefurb?.refurbishedPrice ?? null,
      refurbishedInStock: Boolean(bestRefurb),
      usedPriceJpy: usedSnap?.priceJpy ?? null,
      usedIsEstimated: Boolean(usedSnap?.isEstimated),
    });

    const skuBreakdown = activeSkus
      .map((s) => {
        const si = buildSkuNewYearSaleInfo(product, s, phase, false);
        if (!si) return null;
        return {
          id: s.id,
          label: s.label,
          storage: s.storage || null,
          connectivity: s.connectivity && s.connectivity !== '-' ? s.connectivity : null,
          appleStorePriceJpy: si.appleStorePriceJpy,
          giftCardJpy: si.giftCardJpy,
          effectivePriceJpy: si.effectivePriceJpy,
          returnRatePct: si.returnRatePct,
          isCashDiscount: false,
        };
      })
      .filter(Boolean);

    items.push({
      productId: product.id,
      name: product.name,
      category: product.category,
      releaseDate: product.releaseDate || null,
      soc: product.specs?.soc || product.specs?.cpu || null,
      representativeSku: {
        id: baseSku.id,
        label: baseSku.label,
        storage: baseSku.storage || null,
      },
      appleStorePriceJpy: baseSale.appleStorePriceJpy,
      giftCardJpy: baseSale.giftCardJpy,
      effectivePriceJpy: baseSale.effectivePriceJpy,
      returnRatePct: baseSale.returnRatePct,
      isCashDiscount: false,
      specialAirTag: Boolean(entry.specialAirTag),
      note: entry.note || null,
      appleStoreUrl: appleStoreUrlForCategory(product.category),
      refurbishedLowest: bestRefurb
        ? {
            inStock: true,
            priceJpy: bestRefurb.refurbishedPrice,
            skuId: bestRefurb.skuId || null,
            skuLabel: bestRefurb.skuLabel || null,
            originalNewPriceJpy: bestRefurb.originalNewPrice ?? null,
            discountAmountJpy: bestRefurb.discountAmount ?? null,
            discountPercent: bestRefurb.discountPercent ?? null,
            inStockCount: matchingRefurbs.length,
            url: bestRefurb.url,
          }
        : {
            inStock: false,
            priceJpy: null,
            skuId: null,
            skuLabel: null,
            originalNewPriceJpy: null,
            discountAmountJpy: null,
            discountPercent: null,
            inStockCount: 0,
            url:
              APPLE_REFURB_CATEGORY_URLS[product.category] ||
              'https://www.apple.com/jp/shop/refurbished',
          },
      usedLowest: usedSnap
        ? {
            priceJpy: usedSnap.priceJpy,
            platform: usedSnap.platform,
            shopName: usedSnap.shopName,
            isEstimated: usedSnap.isEstimated,
            unusedPriceJpy: usedSnap.unusedPriceJpy,
            url: usedSnap.url,
          }
        : null,
      bestOption,
      skus: skuBreakdown,
    });
  }

  items.sort((a, b) => {
    if (sortBy === 'gift_card') {
      return (
        b.giftCardJpy - a.giftCardJpy ||
        b.returnRatePct - a.returnRatePct ||
        a.effectivePriceJpy - b.effectivePriceJpy
      );
    }
    if (sortBy === 'effective_price') {
      return a.effectivePriceJpy - b.effectivePriceJpy || b.returnRatePct - a.returnRatePct;
    }
    if (sortBy === 'advantage') {
      return (
        b.bestOption.advantageVsAlternativeJpy - a.bestOption.advantageVsAlternativeJpy ||
        b.returnRatePct - a.returnRatePct
      );
    }
    return (
      b.returnRatePct - a.returnRatePct ||
      b.giftCardJpy - a.giftCardJpy ||
      a.effectivePriceJpy - b.effectivePriceJpy
    );
  });

  const notableExclusions = NOTABLE_SALE_EXCLUSIONS.filter((ex) => {
    if (!categoryFilter) return true;
    const p = productMap.get(ex.productId);
    return p && String(p.category ?? '').toLowerCase() === categoryFilter.toLowerCase();
  }).map((ex) => {
    const p = productMap.get(ex.productId);
    if (!p) {
      return {
        productId: ex.productId,
        name: ex.productId,
        category: null,
        appleStoreLowestPriceJpy: null,
        usedLowestPriceJpy: null,
        reason: ex.reason,
        compareUrl: `https://apple.azarin.me/?compare=${encodeURIComponent(ex.productId)}`,
      };
    }
    const priced = (Array.isArray(p.skus) ? p.skus : [])
      .filter((s) => extractSkuCurrentApplePrice(s) != null)
      .sort(
        (a, b) =>
          (extractSkuCurrentApplePrice(a) ?? Number.POSITIVE_INFINITY) -
          (extractSkuCurrentApplePrice(b) ?? Number.POSITIVE_INFINITY),
      );
    const baseSku = priced[0] ?? p.skus?.[0];
    const appleLowest = baseSku ? extractSkuCurrentApplePrice(baseSku) : null;
    const usedSnap = baseSku ? resolveCatalogSkuUsedSnapshot(p, baseSku, usedItemsMap) : null;

    return {
      productId: p.id,
      name: p.name,
      category: p.category,
      appleStoreLowestPriceJpy: appleLowest,
      usedLowestPriceJpy: usedSnap?.priceJpy ?? null,
      usedIsEstimated: usedSnap ? usedSnap.isEstimated : null,
      usedUrl: usedSnap?.url ?? null,
      reason: ex.reason,
      compareUrl: `https://apple.azarin.me/?compare=${encodeURIComponent(p.id)}`,
      refurbishedUrl:
        APPLE_REFURB_CATEGORY_URLS[p.category] || 'https://www.apple.com/jp/shop/refurbished',
    };
  });

  const transformedItems = transformPayloadAffiliateUrls(items, affiliateMode, moshimoCfg);
  const transformedExclusions = transformPayloadAffiliateUrls(
    notableExclusions,
    affiliateMode,
    moshimoCfg,
  );

  return {
    schemaVersion: productsDataset.schemaVersion ?? 1,
    phase,
    categoryFilter,
    sortBy,
    refurbishedCacheStatus: refurbResult.cacheStatus,
    refurbishedUpdatedAt: refurbResult.updatedAt || null,
    datasetGeneratedAt: productsDataset.meta?.generatedAt || null,
    campaign: buildNewYearSaleCampaignMeta(phase),
    items: transformedItems,
    uncatalogedItems: UNCATALOGED_NEW_YEAR_SALE_ITEMS,
    notableExclusions: transformedExclusions,
  };
}

/**
 * /api/v1/campaigns および MCP get_sale_campaign 共通の統合キャンペーン一覧・詳細取得関数
 * - campaignId 未指定 / 'list' / 'all' 時: 全キャンペーンのメタ情報サマリー一覧を返す
 * - campaignId === 'hatsuuri-2027' (エイリアス含む): リアルタイム整備済品・中古比較付きデータを返す
 * - campaignId === 'shingakki-2026' | 'hatsuuri-2026': 開催当時の定価・学割価格・還元額アーカイブのみを返す（現在相場は混ぜない）
 */
export async function querySaleCampaign(context, options = {}) {
  const { env } = context;
  const moshimoCfg = options.moshimoCfg || injectMoshimoEnv(env);
  const affiliateMode = options.affiliateMode === 'raw' ? 'raw' : 'default';
  const rawId = String(options.id ?? options.campaignId ?? '').trim();

  const phaseOpts = {
    nowMs: options.nowMs ?? context?.nowMs,
    overridePhase: options.overridePhase ?? null,
  };

  if (!rawId || rawId.toLowerCase() === 'list' || rawId.toLowerCase() === 'all') {
    const productsDataset = await loadProductsDataset(context);
    const campaigns = listSaleCampaignSummaries(phaseOpts);
    const activeEvent = resolveActiveEventCampaign(phaseOpts);
    return {
      ok: true,
      mode: 'list',
      schemaVersion: productsDataset.schemaVersion ?? 1,
      datasetGeneratedAt: productsDataset.meta?.generatedAt || null,
      availableCampaignIds: [...SALE_CAMPAIGN_IDS],
      activeEvent,
      campaigns,
    };
  }

  const campaignDef = getSaleCampaignById(rawId);
  if (!campaignDef) {
    return {
      ok: false,
      status: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: `指定されたキャンペーン '${rawId}' は見つかりません。利用可能なキャンペーンID: ${SALE_CAMPAIGN_IDS.join(', ')}`,
      availableCampaignIds: [...SALE_CAMPAIGN_IDS],
    };
  }

  const categoryFilter = normalizeCategoryQuery(options.category);

  // hatsuuri-2027（ライブ比較対応キャンペーン）は queryNewYearSaleComparison を共用
  if (!campaignDef.isHistoricalArchive && campaignDef.id === 'hatsuuri-2027') {
    const sortBy = normalizeCampaignSortKey(options.sortBy || options.sort, campaignDef.type);
    const liveRes = await queryNewYearSaleComparison(context, {
      category: categoryFilter,
      sortBy: sortBy === 'total_savings' ? 'gift_card' : sortBy,
      affiliateMode,
      moshimoCfg,
      ...phaseOpts,
    });

    return {
      ok: true,
      mode: 'detail',
      schemaVersion: liveRes.schemaVersion,
      campaignId: campaignDef.id,
      phase: liveRes.phase,
      isArchived: liveRes.phase === 'ended',
      isHistoricalArchive: false,
      comparisonMode: campaignDef.comparisonMode,
      categoryFilter: liveRes.categoryFilter || '',
      periodFilter: 'all',
      sortBy: liveRes.sortBy,
      refurbishedCacheStatus: liveRes.refurbishedCacheStatus,
      refurbishedUpdatedAt: liveRes.refurbishedUpdatedAt,
      datasetGeneratedAt: liveRes.datasetGeneratedAt,
      campaign: buildSaleCampaignSummary(campaignDef, {
        ...phaseOpts,
        overridePhase: liveRes.phase,
      }),
      items: liveRes.items,
      uncatalogedItems: liveRes.uncatalogedItems,
      notableExclusions: liveRes.notableExclusions,
    };
  }

  // 2026年の過去実績アーカイブ（現在の中古相場・整備済品在庫・現行価格は一切混ぜない）
  const productsDataset = await loadProductsDataset(context);
  const products = Array.isArray(productsDataset.products) ? productsDataset.products : [];
  const periodFilter = normalizeCampaignPeriodFilter(options.period);
  const sortBy = normalizeCampaignSortKey(options.sortBy || options.sort, campaignDef.type);

  const archiveDetail = buildHistoricalCampaignDetail(campaignDef, products, {
    categoryFilter,
    period: periodFilter,
    sortBy,
    ...phaseOpts,
  });

  return {
    ok: true,
    mode: 'detail',
    schemaVersion: productsDataset.schemaVersion ?? 1,
    campaignId: campaignDef.id,
    phase: 'ended',
    isArchived: true,
    isHistoricalArchive: true,
    comparisonMode: campaignDef.comparisonMode,
    categoryFilter: categoryFilter || '',
    periodFilter: archiveDetail.periodFilter,
    sortBy: archiveDetail.sortBy,
    refurbishedCacheStatus: 'NOT_APPLICABLE',
    refurbishedUpdatedAt: null,
    datasetGeneratedAt: productsDataset.meta?.generatedAt || null,
    campaign: archiveDetail.campaign,
    items: archiveDetail.items,
    uncatalogedItems: archiveDetail.uncatalogedItems,
    notableExclusions: archiveDetail.notableExclusions,
  };
}

function evaluateEduVsMarketBestOption({
  eduPriceJpy,
  refurbishedPriceJpy,
  refurbishedInStock,
  usedPriceJpy,
  usedIsEstimated,
}) {
  const candidates = [{ route: 'edu', priceJpy: eduPriceJpy }];
  if (refurbishedInStock && typeof refurbishedPriceJpy === 'number' && refurbishedPriceJpy > 0) {
    candidates.push({ route: 'refurbished', priceJpy: refurbishedPriceJpy });
  }
  if (!usedIsEstimated && typeof usedPriceJpy === 'number' && usedPriceJpy > 0) {
    candidates.push({ route: 'used', priceJpy: usedPriceJpy });
  }
  candidates.sort((a, b) => a.priceJpy - b.priceJpy);
  const best = candidates[0];
  const alternatives = candidates.filter((c) => c.route !== 'edu');
  const bestAlt = alternatives[0] || null;
  return {
    recommendedRoute: best.route,
    cheapestPriceJpy: best.priceJpy,
    isEduCheapestNewOrOfficial:
      !refurbishedInStock ||
      refurbishedPriceJpy == null ||
      eduPriceJpy <= refurbishedPriceJpy,
    advantageVsBestAlternativeJpy: bestAlt ? bestAlt.priceJpy - eduPriceJpy : null,
  };
}

/**
 * /api/v1/edu-pricing および MCP get_edu_pricing 共通の「学生・教職員向けストア（学割）日米価格＆比較」データ構築関数
 */
export async function queryEduPricing(context, options = {}) {
  const { env } = context;
  const moshimoCfg = options.moshimoCfg || injectMoshimoEnv(env);
  const affiliateMode = options.affiliateMode === 'raw' ? 'raw' : 'default';
  const categoryFilter = normalizeCategoryQuery(options.category);

  const rawCurrency = String(options.currency ?? '').trim().toUpperCase();
  const rawLang = String(options.lang ?? options.locale ?? '').trim().toLowerCase();
  const isUsd = rawCurrency === 'USD' || (!rawCurrency && rawLang === 'en');
  const currency = isUsd ? 'USD' : 'JPY';
  const locale = rawLang === 'en' || isUsd ? 'en' : 'ja';

  const recentlyAddedOnly =
    options.recentlyAddedOnly === true ||
    String(options.recentlyAddedOnly ?? options.recentlyAdded ?? '').toLowerCase() === 'true' ||
    String(options.recentlyAddedOnly ?? options.recentlyAdded ?? '') === '1';

  const rawSort = String(options.sortBy || options.sort || 'discount_rate')
    .trim()
    .toLowerCase();
  const sortBy =
    rawSort === 'savings' || rawSort === 'discount_amount'
      ? 'savings'
      : rawSort === 'edu_price' || rawSort === 'edu-price' || rawSort === 'price'
        ? 'edu_price'
        : 'discount_rate';

  const [productsDataset, usedDataset, refurbResult] = await Promise.all([
    loadProductsDataset(context),
    isUsd ? Promise.resolve(null) : loadUsedPricesDataset(context),
    isUsd
      ? Promise.resolve({ cacheStatus: 'NOT_APPLICABLE', updatedAt: null, items: [] })
      : queryRefurbishedStock(context, { affiliateMode: 'raw', moshimoCfg }),
  ]);

  const products = Array.isArray(productsDataset.products) ? productsDataset.products : [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const usedItemsMap = usedDataset?.items ?? {};
  const liveRefurbItems = (Array.isArray(refurbResult?.items) ? refurbResult.items : []).filter(
    (it) => it && it.isLiveStock !== false && it.stockStatus !== 'Reference',
  );

  const items = [];
  for (const entry of EDU_PRICING_ITEMS) {
    if (recentlyAddedOnly && !entry.recentlyAddedToEdu) continue;
    const product = productMap.get(entry.productId);
    if (!product || Boolean(product.isDiscontinued)) continue;
    if (
      categoryFilter &&
      String(product.category ?? '').toLowerCase() !== categoryFilter.toLowerCase()
    ) {
      continue;
    }

    const evaluatedSkus = (Array.isArray(product.skus) ? product.skus : [])
      .filter((s) => !isProductDiscontinued(product, s))
      .map((s) => {
        const edu = resolveSkuEduPricing(product, s);
        if (!edu) return null;
        const activeEduPrice = isUsd ? edu.eduUsd : edu.eduJpy;
        const activeRegularPrice = isUsd ? edu.regularUsd : edu.regularJpy;
        const activeSavings = isUsd ? edu.savingsUsd : edu.savingsJpy;
        const activeDiscountPct = isUsd ? edu.discountPctUsd : edu.discountPctJpy;
        if (activeEduPrice == null || activeRegularPrice == null) return null;
        return { sku: s, edu, activeEduPrice, activeRegularPrice, activeSavings, activeDiscountPct };
      })
      .filter(Boolean)
      .sort((a, b) => a.activeEduPrice - b.activeEduPrice);

    if (evaluatedSkus.length === 0) continue;

    const base = evaluatedSkus[0];
    const summary = buildProductEduPricingSummary(product);

    let refurbishedLowest = null;
    let usedLowest = null;
    let bestOption = null;

    if (!isUsd) {
      const matchingRefurbs = liveRefurbItems
        .filter((it) => it.productId === product.id)
        .sort((a, b) => a.refurbishedPrice - b.refurbishedPrice);
      const exactSkuRefurbs = matchingRefurbs.filter(
        (it) => !it.skuId || it.skuId === base.sku.id,
      );
      const bestRefurb = exactSkuRefurbs[0] ?? matchingRefurbs[0] ?? null;

      refurbishedLowest = bestRefurb
        ? {
            inStock: true,
            priceJpy: bestRefurb.refurbishedPrice,
            skuId: bestRefurb.skuId || null,
            skuLabel: bestRefurb.skuLabel || null,
            discountPercent: bestRefurb.discountPercent ?? null,
            inStockCount: matchingRefurbs.length,
            url: bestRefurb.url,
          }
        : {
            inStock: false,
            priceJpy: null,
            skuId: null,
            skuLabel: null,
            discountPercent: null,
            inStockCount: 0,
            url:
              APPLE_REFURB_CATEGORY_URLS[product.category] ||
              'https://www.apple.com/jp/shop/refurbished',
          };

      const usedSnap = resolveCatalogSkuUsedSnapshot(product, base.sku, usedItemsMap);
      usedLowest = usedSnap
        ? {
            priceJpy: usedSnap.priceJpy,
            platform: usedSnap.platform,
            shopName: usedSnap.shopName,
            isEstimated: usedSnap.isEstimated,
            unusedPriceJpy: usedSnap.unusedPriceJpy,
            url: usedSnap.url,
          }
        : null;

      bestOption = evaluateEduVsMarketBestOption({
        eduPriceJpy: base.edu.eduJpy,
        refurbishedPriceJpy: bestRefurb?.refurbishedPrice ?? null,
        refurbishedInStock: Boolean(bestRefurb),
        usedPriceJpy: usedSnap?.priceJpy ?? null,
        usedIsEstimated: Boolean(usedSnap?.isEstimated),
      });
    }

    items.push({
      productId: product.id,
      name: product.name,
      category: product.category,
      releaseDate: product.releaseDate || null,
      soc: product.specs?.soc || product.specs?.cpu || null,
      currency,
      representativeSku: {
        id: base.sku.id,
        label: base.sku.label,
        storage: base.sku.storage || null,
      },
      regularPrice: base.activeRegularPrice,
      eduPrice: base.activeEduPrice,
      savings: base.activeSavings,
      discountPct: base.activeDiscountPct,
      maxSavings: isUsd ? summary?.maxSavingsUsd ?? base.activeSavings : summary?.maxSavingsJpy ?? base.activeSavings,
      maxDiscountPct: isUsd
        ? summary?.maxDiscountPctUsd ?? base.activeDiscountPct
        : summary?.maxDiscountPctJpy ?? base.activeDiscountPct,
      regularPriceJpy: base.edu.regularJpy,
      eduPriceJpy: base.edu.eduJpy,
      savingsJpy: base.edu.savingsJpy,
      discountPctJpy: base.edu.discountPctJpy,
      regularPriceUsd: base.edu.regularUsd,
      eduPriceUsd: base.edu.eduUsd,
      savingsUsd: base.edu.savingsUsd,
      discountPctUsd: base.edu.discountPctUsd,
      annualLimit: entry.annualLimit,
      recentlyAddedToEdu: entry.recentlyAddedToEdu,
      note: locale === 'en' ? entry.noteEn : entry.noteJa,
      eduStoreUrl: eduAppleStoreUrlForCategory(product.category, locale),
      eduStoreUrlJp: eduAppleStoreUrlForCategory(product.category, 'ja'),
      eduStoreUrlUs: eduAppleStoreUrlForCategory(product.category, 'en'),
      ...(!isUsd
        ? {
            refurbishedLowest,
            usedLowest,
            bestOption,
          }
        : {}),
      skus: evaluatedSkus.map(({ sku: s, edu, activeRegularPrice, activeEduPrice, activeSavings, activeDiscountPct }) => ({
        id: s.id,
        label: s.label,
        storage: s.storage || null,
        connectivity: s.connectivity && s.connectivity !== '-' ? s.connectivity : null,
        ...(s.caseMaterial ? { caseMaterial: s.caseMaterial } : {}),
        regularPrice: activeRegularPrice,
        eduPrice: activeEduPrice,
        savings: activeSavings,
        discountPct: activeDiscountPct,
        regularPriceJpy: edu.regularJpy,
        eduPriceJpy: edu.eduJpy,
        savingsJpy: edu.savingsJpy,
        discountPctJpy: edu.discountPctJpy,
        regularPriceUsd: edu.regularUsd,
        eduPriceUsd: edu.eduUsd,
        savingsUsd: edu.savingsUsd,
        discountPctUsd: edu.discountPctUsd,
      })),
    });
  }

  items.sort((a, b) => {
    if (sortBy === 'savings') {
      return (
        (b.maxSavings ?? b.savings) - (a.maxSavings ?? a.savings) ||
        b.discountPct - a.discountPct ||
        a.eduPrice - b.eduPrice
      );
    }
    if (sortBy === 'edu_price') {
      return a.eduPrice - b.eduPrice || b.discountPct - a.discountPct;
    }
    return (
      b.discountPct - a.discountPct ||
      (b.maxSavings ?? b.savings) - (a.maxSavings ?? a.savings) ||
      a.eduPrice - b.eduPrice
    );
  });

  const transformedItems = transformPayloadAffiliateUrls(items, affiliateMode, moshimoCfg);

  return {
    schemaVersion: productsDataset.schemaVersion ?? 1,
    currency,
    locale,
    eligibilityNote: locale === 'en' ? EDU_ELIGIBILITY_NOTE_EN : EDU_ELIGIBILITY_NOTE_JA,
    eligibleCategories: [...EDU_STORE_CATEGORIES],
    categoryFilter: categoryFilter || '',
    sortBy,
    recentlyAddedOnly,
    refurbishedCacheStatus: refurbResult?.cacheStatus || 'NOT_APPLICABLE',
    refurbishedUpdatedAt: refurbResult?.updatedAt || null,
    datasetGeneratedAt: productsDataset.meta?.generatedAt || null,
    latestUsdJpy: productsDataset.meta?.latestUsdJpy || null,
    items: transformedItems,
  };
}

// Cloudflare Pages Function: /api/v1/used-price
// リアルタイム中古・未使用品ショップ横断在庫＆最安ランキング取得
// (?id=製品ID&storage=128GB または ?q=検索キーワード、Cloudflareエッジキャッシュ＆アフィリエイト出し分け対応)
import {
  buildMallFallbackLinks,
  searchRakutenUsedPrice,
} from '../../../scripts/fetch-live-prices.mjs';
import {
  authenticateV1Request,
  findProductInCatalog,
  injectMoshimoEnv,
  loadProductsDataset,
  loadUsedPricesDataset,
  normalizeCategoryQuery,
  readEnv,
  transformPayloadAffiliateUrls,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../scripts/lib/api-platform.mjs';

const CACHE_TTL_SECONDS = 600;
const RAKUTEN_GAP_MS = 600;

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
  if (s.includes('airtag') || s.includes('pencil') || s.includes('studio display') || s.includes('pro display')) {
    return 'アクセサリ';
  }
  if (s.includes('homepod') || s.includes('apple tv') || s.includes('homeview')) {
    return 'TV & Home';
  }
  if (s.includes('ipad')) return 'iPad';
  if (s.includes('macbook') || s.includes('imac') || s.includes('mac mini') || s.includes('mac studio')) return 'Mac';
  if (s.includes('watch')) return 'Apple Watch';
  if (s.includes('airpods')) return 'AirPods';
  return 'iPhone';
}

function normalizeMaterialQuery(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'aluminum' || s === 'aluminium' || s.includes('アルミ')) return 'アルミニウム';
  if (s === 'titanium' || s.includes('チタニウム') || s.includes('チタン')) return 'チタニウム';
  if (s === 'stainless' || s === 'stainless-steel' || s.includes('ステンレス')) return 'ステンレススチール';
  if (s === 'ceramic' || s.includes('セラミック')) return 'セラミック';
  if (s === 'gold' || s === '18k' || s.includes('18k')) return '18Kゴールド';
  return raw.trim();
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

  const rawId = (url.searchParams.get('id') || url.searchParams.get('productId') || '').trim();
  const rawQuery = (url.searchParams.get('q') || url.searchParams.get('productName') || '').trim();
  let storage = (url.searchParams.get('storage') || url.searchParams.get('sku') || '').trim();
  const caseMaterialParam = normalizeMaterialQuery(
    url.searchParams.get('caseMaterial') || url.searchParams.get('material') || '',
  );
  let category = normalizeCategoryQuery(url.searchParams.get('category')) || '';
  const limitParam = Number(url.searchParams.get('limit') || 15);
  const offerLimit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(50, Math.floor(limitParam)) : 15;

  if (!rawId && !rawQuery) {
    return v1JsonResponse(
      {
        error: {
          code: 'MISSING_QUERY_PARAMS',
          message:
            '?id=iphone-16&storage=128GB または ?q=iPhone+16+128GB のいずれかを指定してください。',
        },
      },
      400,
      auth.rateHeaders,
    );
  }

  const dataset = await loadProductsDataset(context);
  const matchedProduct = findProductInCatalog(dataset.products || [], rawId || rawQuery);

  let productName = rawQuery || rawId;
  let resolvedProductId = null;
  let launchPrice = Number(url.searchParams.get('launchPrice') || 0) || 98800;
  let releaseDate = url.searchParams.get('releaseDate') || '2023-09-22';

  if (matchedProduct) {
    resolvedProductId = matchedProduct.id;
    productName = matchedProduct.name;
    category = category || matchedProduct.category;
    releaseDate = matchedProduct.releaseDate || releaseDate;
    const skus = Array.isArray(matchedProduct.skus) ? matchedProduct.skus : [];
    const pool = caseMaterialParam
      ? skus.filter((k) => k.caseMaterial === caseMaterialParam)
      : skus;
    const effectivePool = pool.length > 0 ? pool : skus;
    const targetSku = storage
      ? effectivePool.find(
          (k) =>
            String(k.storage ?? '').toLowerCase() === storage.toLowerCase() ||
            String(k.id ?? '').toLowerCase() === storage.toLowerCase() ||
            String(k.label ?? '').toLowerCase() === storage.toLowerCase() ||
            String(k.label ?? '').toLowerCase().includes(storage.toLowerCase()),
        ) || effectivePool[0]
      : effectivePool[0];

    if (targetSku) {
      if (targetSku.caseMaterial) {
        storage = targetSku.label;
      } else if (targetSku.glassType) {
        storage = targetSku.glassType;
      } else if (typeof targetSku.packCount === 'number') {
        storage = targetSku.label;
      } else if (!storage && targetSku.storage && targetSku.storage !== '-') {
        storage = targetSku.storage;
      }
      const firstPrice = targetSku.priceHistory?.[0]?.appleStorePrice;
      if (typeof firstPrice === 'number' && firstPrice > 0) {
        launchPrice = firstPrice;
      }
    }
  } else {
    if (!storage) storage = inferStorageFromKeyword(rawQuery);
    if (!category) category = inferCategoryFromKeyword(rawQuery);
    if (storage) {
      // "iPhone 15 128GB" のように q に容量が含まれている場合の重複付与を防止
      const escaped = storage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      productName = productName.replace(new RegExp(`\\b${escaped}\\b`, 'i'), '').replace(/\s+/g, ' ').trim() || rawQuery;
    }
  }

  const cacheIdentity = normalizeCacheToken(resolvedProductId || productName);
  const cacheStorage = normalizeCacheToken(storage);
  const cacheKey = new Request(
    `https://cache.apple-price-atlas.internal/api/v1/used-price/${encodeURIComponent(cacheIdentity)}/${encodeURIComponent(cacheStorage)}`,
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
        releaseDate,
        yahooAppId: readEnv(env, 'YAHOO_CLIENT_ID') || readEnv(env, 'YAHOO_APP_ID'),
        proxyUrl: readEnv(env, 'RAKUTEN_PROXY_URL'),
        rakutenGapMs: RAKUTEN_GAP_MS,
      });

      // ライブ取得が推定フォールバックだった場合、事前収集済みの実在庫キャッシュ (used-prices.json) があれば補完
      let offers = Array.isArray(live.offers) ? live.offers : [];
      let usedPricing = live.usedPricing;
      let isEstimated = Boolean(live.isEstimated);
      let source = live.source;

      if ((offers.length === 0 || isEstimated) && resolvedProductId) {
        const staticUsed = await loadUsedPricesDataset(context);
        const pre = staticUsed?.items?.[`${resolvedProductId}:${storage}`];
        if (pre && Array.isArray(pre.offers) && pre.offers.length > 0) {
          offers = pre.offers;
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
            'Cache-Control': `public, s-maxage=${CACHE_TTL_SECONDS}`,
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

  const slicedOffers = (Array.isArray(baseResult.offers) ? baseResult.offers : []).slice(0, offerLimit);
  const payloadWithSlice = {
    ...baseResult,
    offers: slicedOffers,
    ...(baseResult.usedPricing
      ? { usedPricing: { ...baseResult.usedPricing, offers: slicedOffers } }
      : {}),
  };

  const transformed = transformPayloadAffiliateUrls(
    payloadWithSlice,
    auth.affiliateMode,
    moshimoCfg,
  );

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: 1,
        endpoint: '/api/v1/used-price',
        affiliateMode: auth.affiliateMode,
        cache: cacheStatus,
        cacheTtlSeconds: CACHE_TTL_SECONDS,
        offerCount: transformed.offers?.length ?? 0,
      },
      ...transformed,
    },
    200,
    {
      ...auth.rateHeaders,
      'X-Cache': cacheStatus,
    },
  );
}

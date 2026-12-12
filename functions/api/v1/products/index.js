// Cloudflare Pages Function: /api/v1/products
// 全製品カタログ取得（?category=iphone, ?q=検索語, ?limit=, ?offset=, ?affiliate=default|raw 対応）
import {
  authenticateV1Request,
  injectMoshimoEnv,
  loadProductsDataset,
  normalizeCategoryQuery,
  transformPayloadAffiliateUrls,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../../scripts/lib/api-platform.mjs';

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
  const discontinuedParam = url.searchParams.get('discontinued');
  const limitRaw = url.searchParams.get('limit');
  const offsetRaw = url.searchParams.get('offset');

  const dataset = await loadProductsDataset(context);
  let filtered = Array.isArray(dataset.products) ? dataset.products : [];

  if (categoryFilter) {
    filtered = filtered.filter(
      (p) => String(p.category ?? '').toLowerCase() === categoryFilter.toLowerCase(),
    );
  }

  if (discontinuedParam === 'true' || discontinuedParam === '1') {
    filtered = filtered.filter((p) => Boolean(p.isDiscontinued));
  } else if (discontinuedParam === 'false' || discontinuedParam === '0') {
    filtered = filtered.filter((p) => !p.isDiscontinued);
  }

  if (qRaw) {
    const terms = qRaw.split(/\s+/).filter(Boolean);
    filtered = filtered.filter((p) => {
      const haystack = [
        p.id,
        p.name,
        p.category,
        p.generation,
        p.releaseDate,
        p.specs?.soc,
        p.specs?.cpu,
        p.specs?.gpu,
        p.specs?.material,
        p.specs?.frontGlass,
        p.specs?.identifier,
        p.specs?.modelNumbers,
        p.specs?.partNumbers,
        p.specs?.colors,
        ...(Array.isArray(p.skus)
          ? p.skus.map((s) =>
              [
                s.label || '',
                s.caseMaterial || '',
                s.standType || '',
                Array.isArray(s.partNumbers) ? s.partNumbers.join(' ') : '',
                s.specOverrides && typeof s.specOverrides === 'object'
                  ? Object.values(s.specOverrides).flat().join(' ')
                  : '',
              ].join(' '),
            )
          : []),
      ]
        .filter(Boolean)
        .join(' ')
        .normalize('NFKC')
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }

  const total = filtered.length;
  const offset =
    offsetRaw !== null && Number.isFinite(Number(offsetRaw)) && Number(offsetRaw) >= 0
      ? Math.floor(Number(offsetRaw))
      : 0;
  const limit =
    limitRaw !== null && Number.isFinite(Number(limitRaw)) && Number(limitRaw) > 0
      ? Math.min(500, Math.floor(Number(limitRaw)))
      : total;

  const sliced = filtered.slice(offset, offset + limit);
  const transformedProducts = transformPayloadAffiliateUrls(
    sliced,
    auth.affiliateMode,
    moshimoCfg,
  );

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: dataset.schemaVersion ?? 1,
        endpoint: '/api/v1/products',
        affiliateMode: auth.affiliateMode,
        total,
        count: transformedProducts.length,
        limit,
        offset,
        category: categoryFilter || 'all',
        query: qRaw || null,
        datasetGeneratedAt: dataset.meta?.generatedAt || null,
        latestUsdJpy: dataset.meta?.latestUsdJpy || null,
        latestFxDate: dataset.meta?.latestFxDate || null,
      },
      products: transformedProducts,
    },
    200,
    auth.rateHeaders,
  );
}

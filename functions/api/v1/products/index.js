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
import {
  buildProductNewYearSaleInfo,
  isNewYearSaleProduct,
  resolveNewYearSalePhase,
} from '../../../../scripts/lib/new-year-sale.mjs';
import {
  buildProductEduPricingSummary,
  isEduEligibleProduct,
} from '../../../../scripts/lib/edu-pricing.mjs';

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
  const hatsuuriParam = String(url.searchParams.get('hatsuuri') ?? '').trim().toLowerCase();
  const eduParam = String(
    url.searchParams.get('edu') ?? url.searchParams.get('eduOnly') ?? '',
  )
    .trim()
    .toLowerCase();
  const storeParam = String(url.searchParams.get('store') ?? '').trim().toLowerCase();
  const eduFilterTrue = eduParam === 'true' || eduParam === '1' || storeParam === 'edu';
  const eduFilterFalse = eduParam === 'false' || eduParam === '0';
  const includeExpiredSaleParam = String(url.searchParams.get('includeExpiredSale') ?? '')
    .trim()
    .toLowerCase();
  const includeExpiredSale =
    includeExpiredSaleParam === '1' || includeExpiredSaleParam === 'true';
  const salePhase = resolveNewYearSalePhase({ nowMs: context?.nowMs });
  const shouldAttachNewYearSale = salePhase !== 'ended' || includeExpiredSale;
  const limitRaw = url.searchParams.get('limit');
  const offsetRaw = url.searchParams.get('offset');

  const dataset = await loadProductsDataset(context);
  let filtered = Array.isArray(dataset.products) ? dataset.products : [];

  if (hatsuuriParam === 'true' || hatsuuriParam === '1') {
    filtered = filtered.filter((p) => isNewYearSaleProduct(p.id));
  } else if (hatsuuriParam === 'false' || hatsuuriParam === '0') {
    filtered = filtered.filter((p) => !isNewYearSaleProduct(p.id));
  }

  if (eduFilterTrue) {
    filtered = filtered.filter((p) => !p.isDiscontinued && isEduEligibleProduct(p.id));
  } else if (eduFilterFalse) {
    filtered = filtered.filter((p) => p.isDiscontinued || !isEduEligibleProduct(p.id));
  }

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

  const sliced = filtered.slice(offset, offset + limit).map((p) => {
    const eduSummary = !p.isDiscontinued ? buildProductEduPricingSummary(p) : null;
    const saleInfo = shouldAttachNewYearSale ? buildProductNewYearSaleInfo(p, salePhase) : null;
    if (!saleInfo && !eduSummary) return p;
    return {
      ...p,
      ...(eduSummary ? { eduPricing: eduSummary } : {}),
      ...(saleInfo
        ? {
            newYearSale: {
              campaignId: saleInfo.campaignId,
              phase: saleInfo.phase,
              saleStartAt: saleInfo.saleStartAt,
              saleEndAt: saleInfo.saleEndAt,
              giftCardJpy: saleInfo.giftCardJpy,
              minEffectivePriceJpy: saleInfo.minEffectivePriceJpy,
              maxReturnRatePct: saleInfo.maxReturnRatePct,
              isCashDiscount: false,
              specialAirTag: saleInfo.specialAirTag,
              note: saleInfo.note,
            },
          }
        : {}),
    };
  });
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
        ...(hatsuuriParam === 'true' || hatsuuriParam === '1' ? { hatsuuriOnly: true } : {}),
        ...(eduFilterTrue ? { eduOnly: true } : {}),
        ...(shouldAttachNewYearSale ? { newYearSalePhase: salePhase } : {}),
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

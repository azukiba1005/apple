// Cloudflare Pages Function: /api/v1/products/:id
// 指定モデルの32項目詳細スペック・4キャリア価格（一括/2年返却/MNP）・価格改定履歴・発売時為替データの完全JSON取得
import {
  authenticateV1Request,
  buildCarrierComparisonSummary,
  buildDetailedSpecSheet,
  buildSkuEffectiveSpecs,
  findProductInCatalog,
  injectMoshimoEnv,
  loadProductsDataset,
  loadStaticRefurbishedDataset,
  loadUsedPricesDataset,
  transformPayloadAffiliateUrls,
  v1JsonResponse,
  v1OptionsResponse,
} from '../../../../scripts/lib/api-platform.mjs';
import { buildRawMallSearchUrls } from '../../../../scripts/lib/moshimo.mjs';
import { getSkuDiscontinuedInfo } from '../../../../scripts/lib/performance-score.mjs';
import {
  buildProductNewYearSaleInfo,
  buildSkuNewYearSaleInfo,
  resolveNewYearSalePhase,
} from '../../../../scripts/lib/new-year-sale.mjs';
import {
  buildProductEduPricingSummary,
  resolveSkuEduPricing,
} from '../../../../scripts/lib/edu-pricing.mjs';

export function onRequestOptions() {
  return v1OptionsResponse();
}

export async function onRequestGet(context) {
  const auth = await authenticateV1Request(context);
  if (!auth.ok) return auth.response;

  const { request, env, params } = context;
  const url = new URL(request.url);
  const includeExpiredSaleParam = String(url.searchParams.get('includeExpiredSale') ?? '')
    .trim()
    .toLowerCase();
  const includeExpiredSale =
    includeExpiredSaleParam === '1' || includeExpiredSaleParam === 'true';
  const salePhase = resolveNewYearSalePhase({ nowMs: context?.nowMs });
  const shouldAttachNewYearSale = salePhase !== 'ended' || includeExpiredSale;
  const rawId = decodeURIComponent(String(params?.id ?? '')).trim();
  if (!rawId) {
    return v1JsonResponse(
      { error: { code: 'MISSING_PRODUCT_ID', message: '製品IDを指定してください（例: /api/v1/products/iphone-16）。' } },
      400,
      auth.rateHeaders,
    );
  }

  const moshimoCfg = injectMoshimoEnv(env);
  const [dataset, usedDataset, refurbDataset] = await Promise.all([
    loadProductsDataset(context),
    loadUsedPricesDataset(context),
    loadStaticRefurbishedDataset(context),
  ]);

  const product = findProductInCatalog(dataset.products || [], rawId);
  if (!product) {
    return v1JsonResponse(
      {
        error: {
          code: 'PRODUCT_NOT_FOUND',
          message: `指定されたモデル '${rawId}' が見つかりませんでした。/api/v1/products で製品IDを確認してください。`,
        },
      },
      404,
      auth.rateHeaders,
    );
  }

  const specSheet = buildDetailedSpecSheet(product);
  const latestUsdJpy = dataset.meta?.latestUsdJpy ?? 152.8;
  const usedItemsMap = usedDataset?.items ?? {};

  const enrichedSkus = (product.skus || []).map((sku) => {
    const precollectedUsed =
      usedItemsMap[`${product.id}:${sku.id}`] ||
      usedItemsMap[`${product.id}:${sku.storage}`] ||
      usedItemsMap[`${product.id}:${sku.label}`] ||
      null;
    const mergedUsedPricing = sku.usedPricing
      ? {
          ...sku.usedPricing,
          offers:
            Array.isArray(sku.usedPricing.offers) && sku.usedPricing.offers.length > 0
              ? sku.usedPricing.offers
              : precollectedUsed?.offers || [],
        }
      : precollectedUsed?.usedPricing || null;

    const history = Array.isArray(sku.priceHistory) ? sku.priceHistory : [];
    const launchPoint = history[0] || null;
    const latestPoint = history.length > 0 ? history[history.length - 1] : null;
    const skuVariantSearchTerm = sku.caseMaterial
      ? sku.label
      : sku.glassType
        ? [sku.glassType, sku.standType || ''].filter(Boolean).join(' ')
        : sku.storage && sku.storage !== '-'
          ? sku.storage
          : sku.label && sku.label !== '標準' && sku.label !== '-'
            ? sku.label
            : '';
    const mallSearchKeyword = [product.name, skuVariantSearchTerm, '中古']
      .filter(Boolean)
      .join(' ');
    const mallLinks = buildRawMallSearchUrls(mallSearchKeyword);
    const unitPriceJpy =
      typeof sku.packCount === 'number' && sku.packCount > 1 && latestPoint?.appleStorePrice
        ? Math.round(latestPoint.appleStorePrice / sku.packCount)
        : null;
    const discInfo = getSkuDiscontinuedInfo(product, sku);
    const skuSaleInfo =
      shouldAttachNewYearSale && !discInfo.isDiscontinued
        ? buildSkuNewYearSaleInfo(product, sku, salePhase, false)
        : null;
    const skuEduInfo = !discInfo.isDiscontinued ? resolveSkuEduPricing(product, sku) : null;

    return {
      ...sku,
      partNumbers: Array.isArray(sku.partNumbers) ? sku.partNumbers : [],
      specOverrides: sku.specOverrides && typeof sku.specOverrides === 'object' ? sku.specOverrides : {},
      effectiveSpecs: buildSkuEffectiveSpecs(product, sku),
      ...(unitPriceJpy != null ? { unitPriceJpy } : {}),
      ...(skuEduInfo ? { eduPricing: skuEduInfo } : {}),
      ...(skuSaleInfo
        ? {
            newYearSale: {
              giftCardJpy: skuSaleInfo.giftCardJpy,
              effectivePriceJpy: skuSaleInfo.effectivePriceJpy,
              returnRatePct: skuSaleInfo.returnRatePct,
              isCashDiscount: false,
            },
          }
        : {}),
      carrierComparison: buildCarrierComparisonSummary(sku),
      fxAnalysis: {
        latestUsdJpy,
        launchDate: launchPoint?.date || product.releaseDate || null,
        launchJpyTaxIncluded: launchPoint?.appleStorePrice ?? null,
        launchUsdTaxExcluded: launchPoint?.usdPrice ?? null,
        launchMarketUsdJpy: sku.marketUsdJpy ?? launchPoint?.marketUsdJpy ?? null,
        launchImpliedAppleRate: sku.impliedAppleRate ?? launchPoint?.impliedAppleRate ?? null,
        launchRateDiff: sku.rateDiff ?? launchPoint?.rateDiff ?? null,
        currentJpyTaxIncluded: latestPoint?.appleStorePrice ?? null,
        currentUsdTaxExcluded: latestPoint?.usdPrice ?? null,
        currentFairJpyAtLatestFx: sku.currentFairJpy ?? latestPoint?.currentFairJpy ?? null,
      },
      usedPricing: mergedUsedPricing,
      mallSearchLinks: mallLinks,
    };
  });

  const matchingRefurbished = (refurbDataset?.items || []).filter(
    (item) => item.productId === product.id,
  );
  const productSaleInfo = shouldAttachNewYearSale
    ? buildProductNewYearSaleInfo(product, salePhase)
    : null;
  const productEduSummary = !product.isDiscontinued
    ? buildProductEduPricingSummary(product)
    : null;

  const enrichedProduct = transformPayloadAffiliateUrls(
    {
      ...product,
      ...(productEduSummary ? { eduPricing: productEduSummary } : {}),
      ...(productSaleInfo
        ? {
            newYearSale: {
              campaignId: productSaleInfo.campaignId,
              phase: productSaleInfo.phase,
              saleStartAt: productSaleInfo.saleStartAt,
              saleEndAt: productSaleInfo.saleEndAt,
              giftCardJpy: productSaleInfo.giftCardJpy,
              minEffectivePriceJpy: productSaleInfo.minEffectivePriceJpy,
              maxReturnRatePct: productSaleInfo.maxReturnRatePct,
              isCashDiscount: false,
              specialAirTag: productSaleInfo.specialAirTag,
              note: productSaleInfo.note,
            },
          }
        : {}),
      specSheet,
      skus: enrichedSkus,
      refurbishedStock: matchingRefurbished,
    },
    auth.affiliateMode,
    moshimoCfg,
  );

  return v1JsonResponse(
    {
      affiliateMode: auth.affiliateMode,
      meta: {
        schemaVersion: dataset.schemaVersion ?? 1,
        endpoint: `/api/v1/products/${product.id}`,
        affiliateMode: auth.affiliateMode,
        specFieldCount: specSheet.totalSpecFields,
        populatedSpecFieldCount: specSheet.populatedSpecFields,
        skuCount: enrichedSkus.length,
        refurbishedCount: matchingRefurbished.length,
        datasetGeneratedAt: dataset.meta?.generatedAt || null,
        latestUsdJpy,
        latestFxDate: dataset.meta?.latestFxDate || null,
      },
      product: enrichedProduct,
    },
    200,
    auth.rateHeaders,
  );
}

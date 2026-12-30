/**
 * Apple Price Atlas: 学生・教職員向けストア（Apple Education Pricing）日米マスターデータ ＆ 共通計算モジュール
 *
 * - cloudflare:workers / Node 固有モジュール（fs, path 等）非依存の純粋 ESM
 * - フロントエンド (/jp-edu/*, /en-edu/*)、Cloudflare Pages Functions (/api/v1/*)、
 *   リモート MCP (/api/mcp)、Vite dev/preview ミドルウェアから共通利用
 * - 現行販売中の Mac（17モデル）・iPad（6モデル）・新規学割対象に追加された Apple Watch（3モデル・年1台購入制限）・
 *   対象アクセサリ（Apple Pencil 3モデル・Studio Display 2モデル）の全31モデル・全SKUについて、
 *   日本（JPY・税込）および米国（USD・税抜）の学生・教職員価格・割引額を一元管理する
 */

function round1(n) {
  return Math.round(n * 10) / 10;
}

/** 学割ストア（/jp-edu/, /en-edu/）で表示対象とする公式4カテゴリ */
export const EDU_STORE_CATEGORIES = Object.freeze([
  'Mac',
  'iPad',
  'Apple Watch',
  'アクセサリ',
]);

export const EDU_ELIGIBILITY_NOTE_JA =
  '大学・高等専門学校・専門学校の学生、春からの進学決定者（新入生）、大学受験予備校生、小・中・高・大学・専門学校の教職員およびPTA役員（UNiDAYS等の在籍認証が必要・保護者による代理購入可）が対象です。Apple Watch の学割購入は1人につき年間1台までとなります。';

export const EDU_ELIGIBILITY_NOTE_EN =
  'Available to current and newly accepted college/university students and their parents, as well as faculty, staff, and homeschool teachers of all grade levels (verification via UNiDAYS required). Apple Watch education savings are limited to one (1) per eligible purchaser per year.';

/**
 * カテゴリ別の Apple 学生・教職員向け公式ストア URL（JP: /jp-edu/shop / US: /us-edu/shop）
 */
export function eduAppleStoreUrlForCategory(category, locale = 'ja') {
  const isEn = locale === 'en';
  const base = isEn ? 'https://www.apple.com/us-edu/shop' : 'https://www.apple.com/jp-edu/shop';
  switch (category) {
    case 'Mac':
      return `${base}/buy-mac`;
    case 'iPad':
      return `${base}/buy-ipad`;
    case 'Apple Watch':
      return `${base}/buy-watch`;
    case 'アクセサリ':
    case 'Accessories':
      return `${base}/accessories/all`;
    default:
      return base;
  }
}

/**
 * 通常・学割 × 日本・米国の4モードに応じた Apple Store 公式リンクを返す
 */
export function localizedAppleStoreUrlForCategory(category, options = {}) {
  const locale = options?.locale === 'en' ? 'en' : 'ja';
  const isEdu = Boolean(options?.isEdu);
  if (isEdu) {
    return eduAppleStoreUrlForCategory(category, locale);
  }
  const base = locale === 'en' ? 'https://www.apple.com' : 'https://www.apple.com/jp';
  switch (category) {
    case 'iPhone':
      return `${base}/shop/buy-iphone`;
    case 'iPad':
      return `${base}/shop/buy-ipad`;
    case 'Mac':
      return `${base}/shop/buy-mac`;
    case 'Apple Watch':
      return `${base}/shop/buy-watch`;
    case 'Vision':
      return `${base}/shop/buy-vision`;
    case 'AirPods':
      return `${base}/airpods/`;
    case 'TV & Home':
      return `${base}/tv-home/`;
    case 'アクセサリ':
    case 'Accessories':
      return `${base}/shop/accessories/all`;
    default:
      return `${base}/store`;
  }
}

/**
 * 現行学割対象 全31モデル（public/products.json の id と 100% 一致）
 */
export const EDU_PRICING_ITEMS = Object.freeze([
  // =========================================================================
  // 1. Mac（現行 全17モデル）
  // =========================================================================
  Object.freeze({
    productId: 'macbook-neo',
    category: 'Mac',
    defaultSavingsJpy: 10000,
    defaultSavingsUsd: 50,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: '通年学割対象（春の新学期ギフトカード還元は対象外）',
    noteEn: 'Eligible for year-round education pricing (excluded from Back to School gift card promo)',
  }),
  Object.freeze({
    productId: 'macbook-air-13-inch-m5',
    category: 'Mac',
    defaultSavingsJpy: 18000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-air-15-inch-m5',
    category: 'Mac',
    defaultSavingsJpy: 18000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-m6',
    category: 'Mac',
    defaultSavingsJpy: 17000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-m5-pro',
    category: 'Mac',
    defaultSavingsJpy: 26000,
    defaultSavingsUsd: 150,
    skuSavingsOverrides: Object.freeze({
      '24gb-2tb': Object.freeze({ savingsJpy: 34000, savingsUsd: 200 }),
    }),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-m5-max',
    category: 'Mac',
    defaultSavingsJpy: 51000,
    defaultSavingsUsd: 300,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-m5-pro',
    category: 'Mac',
    defaultSavingsJpy: 35000,
    defaultSavingsUsd: 200,
    skuSavingsOverrides: Object.freeze({
      '48gb-1tb': Object.freeze({ savingsJpy: 42000, savingsUsd: 200 }),
    }),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-m5-max',
    category: 'Mac',
    defaultSavingsJpy: 51000,
    defaultSavingsUsd: 300,
    skuSavingsOverrides: Object.freeze({
      '48gb-2tb': Object.freeze({ savingsJpy: 68000, savingsUsd: 400 }),
    }),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-proled-xdr-m5-pro',
    category: 'Mac',
    defaultSavingsJpy: 26000,
    defaultSavingsUsd: 150,
    skuSavingsOverrides: Object.freeze({
      '24gb-2tb': Object.freeze({ savingsJpy: 34000, savingsUsd: 200 }),
    }),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-proled-xdr-m5-max',
    category: 'Mac',
    defaultSavingsJpy: 51000,
    defaultSavingsUsd: 300,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-proled-xdr-m5-pro',
    category: 'Mac',
    defaultSavingsJpy: 35000,
    defaultSavingsUsd: 200,
    skuSavingsOverrides: Object.freeze({
      '48gb-1tb': Object.freeze({ savingsJpy: 42000, savingsUsd: 200 }),
    }),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-proled-xdr-m5-max',
    category: 'Mac',
    defaultSavingsJpy: 51000,
    defaultSavingsUsd: 300,
    skuSavingsOverrides: Object.freeze({
      '48gb-2tb': Object.freeze({ savingsJpy: 68000, savingsUsd: 400 }),
    }),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'imac-24-inch-m6-2026',
    category: 'Mac',
    defaultSavingsJpy: 9000,
    defaultSavingsUsd: 50,
    skuSavingsOverrides: Object.freeze({
      '16gb-256gb-2': Object.freeze({ savingsJpy: 17000, savingsUsd: 100 }),
      '16gb-512gb': Object.freeze({ savingsJpy: 17000, savingsUsd: 100 }),
      '24gb-512gb': Object.freeze({ savingsJpy: 17000, savingsUsd: 100 }),
    }),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'mac-mini-m6',
    category: 'Mac',
    defaultSavingsJpy: 17000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: '通年学割対象（春の新学期ギフトカード還元は例年対象外）',
    noteEn: 'Eligible for year-round education pricing',
  }),
  Object.freeze({
    productId: 'mac-mini-m5-pro',
    category: 'Mac',
    defaultSavingsJpy: 18000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: '通年学割対象（春の新学期ギフトカード還元は例年対象外）',
    noteEn: 'Eligible for year-round education pricing',
  }),
  Object.freeze({
    productId: 'mac-studio-m5-max',
    category: 'Mac',
    defaultSavingsJpy: 34000,
    defaultSavingsUsd: 200,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'mac-studio-m5-ultra',
    category: 'Mac',
    defaultSavingsJpy: 69000,
    defaultSavingsUsd: 400,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),

  // =========================================================================
  // 2. iPad（現行 全6モデル）
  // =========================================================================
  Object.freeze({
    productId: 'ipad-pro-11-inch-m5',
    category: 'iPad',
    defaultSavingsJpy: 18000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'ipad-pro-13-inch-m5',
    category: 'iPad',
    defaultSavingsJpy: 18000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'ipad-air-11-inch-m4',
    category: 'iPad',
    defaultSavingsJpy: 9000,
    defaultSavingsUsd: 50,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'ipad-air-13-inch-m4',
    category: 'iPad',
    defaultSavingsJpy: 9000,
    defaultSavingsUsd: 50,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'ipad-mini-a20-pro',
    category: 'iPad',
    defaultSavingsJpy: 9000,
    defaultSavingsUsd: 50,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: '通年学割対象（春の新学期ギフトカード還元は例年対象外）',
    noteEn: 'Eligible for year-round education pricing',
  }),
  Object.freeze({
    productId: 'ipad-a16',
    category: 'iPad',
    defaultSavingsJpy: 4000,
    defaultSavingsUsd: 20,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: '通年学割対象（春の新学期ギフトカード還元は例年対象外）',
    noteEn: 'Eligible for year-round education pricing',
  }),

  // =========================================================================
  // 3. Apple Watch（現行 全3モデル・学生・教職員向けストア新規追加対象）
  // =========================================================================
  Object.freeze({
    productId: 'apple-watch-se-3',
    category: 'Apple Watch',
    defaultSavingsJpy: 3000,
    defaultSavingsUsd: 20,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: 1,
    recentlyAddedToEdu: true,
    noteJa: '学割対象に新規追加（購入制限：1人につき年間1台まで・UNiDAYS認証必須）',
    noteEn: 'Newly added to Apple Education Store (Limit: 1 per year with UNiDAYS verification)',
  }),
  Object.freeze({
    productId: 'apple-watch-series-12',
    category: 'Apple Watch',
    defaultSavingsJpy: 7000,
    defaultSavingsUsd: 40,
    skuSavingsOverrides: Object.freeze({
      '42mm-titanium--gps-cellular': Object.freeze({ savingsJpy: 12000, savingsUsd: 70 }),
      '46mm-titanium--gps-cellular': Object.freeze({ savingsJpy: 12000, savingsUsd: 70 }),
      '42mm-ceramic--gps-cellular': Object.freeze({ savingsJpy: 15000, savingsUsd: 100 }),
      '46mm-ceramic--gps-cellular': Object.freeze({ savingsJpy: 15000, savingsUsd: 100 }),
    }),
    annualLimit: 1,
    recentlyAddedToEdu: true,
    noteJa: '学割対象に新規追加（購入制限：1人につき年間1台まで・UNiDAYS認証必須）',
    noteEn: 'Newly added to Apple Education Store (Limit: 1 per year with UNiDAYS verification)',
  }),
  Object.freeze({
    productId: 'apple-watch-ultra-4',
    category: 'Apple Watch',
    defaultSavingsJpy: 14000,
    defaultSavingsUsd: 80,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: 1,
    recentlyAddedToEdu: true,
    noteJa: '学割対象に新規追加（購入制限：1人につき年間1台まで・UNiDAYS認証必須）',
    noteEn: 'Newly added to Apple Education Store (Limit: 1 per year with UNiDAYS verification)',
  }),

  // =========================================================================
  // 4. アクセサリ（現行対象 5モデル：Apple Pencil 3種 ＋ Studio Display 2種）
  // =========================================================================
  Object.freeze({
    productId: 'apple-pencil-pro',
    category: 'アクセサリ',
    defaultSavingsJpy: 2000,
    defaultSavingsUsd: 10,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'apple-pencil-usb-c',
    category: 'アクセサリ',
    defaultSavingsJpy: 2000,
    defaultSavingsUsd: 10,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'apple-pencil-1st-generation',
    category: 'アクセサリ',
    defaultSavingsJpy: 1600,
    defaultSavingsUsd: 10,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'studio-display-2026',
    category: 'アクセサリ',
    defaultSavingsJpy: 17000,
    defaultSavingsUsd: 100,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
  Object.freeze({
    productId: 'studio-display-xdr',
    category: 'アクセサリ',
    defaultSavingsJpy: 17000,
    defaultSavingsUsd: 500,
    skuSavingsOverrides: Object.freeze({}),
    annualLimit: null,
    recentlyAddedToEdu: false,
    noteJa: null,
    noteEn: null,
  }),
]);

export const EDU_PRICING_MAP = new Map(
  EDU_PRICING_ITEMS.map((item) => [item.productId, item]),
);

export function isEduEligibleProduct(productId) {
  if (!productId) return false;
  return EDU_PRICING_MAP.has(String(productId).trim());
}

export function getEduPricingMasterEntry(productId) {
  if (!productId) return null;
  return EDU_PRICING_MAP.get(String(productId).trim()) || null;
}

/**
 * SKUから現在の日本円定価（税込）と米国ドル定価（税抜）を取り出す
 */
export function extractSkuRegularPrices(sku) {
  if (!sku || typeof sku !== 'object') {
    return { regularJpy: null, regularUsd: null };
  }
  const hist = Array.isArray(sku.priceHistory) ? sku.priceHistory : [];
  const lastPt = hist.length > 0 ? hist[hist.length - 1] : null;
  const rawJpy =
    typeof sku?.carriers?.apple?.currentPrice === 'number'
      ? sku.carriers.apple.currentPrice
      : typeof lastPt?.appleStorePrice === 'number'
        ? lastPt.appleStorePrice
        : null;

  let rawUsd = typeof lastPt?.usdPrice === 'number' && lastPt.usdPrice > 0 ? lastPt.usdPrice : null;
  if (rawUsd == null) {
    for (let i = hist.length - 1; i >= 0; i--) {
      const u = hist[i]?.usdPrice;
      if (typeof u === 'number' && u > 0) {
        rawUsd = u;
        break;
      }
    }
  }
  return {
    regularJpy: rawJpy != null && rawJpy > 0 ? rawJpy : null,
    regularUsd: rawUsd != null && rawUsd > 0 ? rawUsd : null,
  };
}

/**
 * 単一 SKU の日米学割価格・割引額・割引率を計算する
 */
export function resolveSkuEduPricing(productOrId, sku) {
  const productId =
    typeof productOrId === 'string' ? productOrId : productOrId?.id;
  const entry = getEduPricingMasterEntry(productId);
  if (!entry || !sku) return null;

  const isDisc =
    Boolean(sku.isDiscontinued) ||
    (typeof productOrId === 'object' && Boolean(productOrId?.isDiscontinued));
  if (isDisc) return null;

  const { regularJpy, regularUsd } = extractSkuRegularPrices(sku);
  if (regularJpy == null && regularUsd == null) return null;

  const override = entry.skuSavingsOverrides?.[sku.id] || null;
  const savingsJpy =
    regularJpy != null
      ? Math.min(regularJpy, override?.savingsJpy ?? entry.defaultSavingsJpy)
      : null;
  const savingsUsd =
    regularUsd != null
      ? Math.min(regularUsd, override?.savingsUsd ?? entry.defaultSavingsUsd)
      : null;

  const eduJpy =
    regularJpy != null && savingsJpy != null ? Math.max(0, regularJpy - savingsJpy) : null;
  const eduUsd =
    regularUsd != null && savingsUsd != null ? Math.max(0, regularUsd - savingsUsd) : null;

  const discountPctJpy =
    regularJpy != null && regularJpy > 0 && savingsJpy != null
      ? round1((savingsJpy / regularJpy) * 100)
      : null;
  const discountPctUsd =
    regularUsd != null && regularUsd > 0 && savingsUsd != null
      ? round1((savingsUsd / regularUsd) * 100)
      : null;

  return {
    productId: entry.productId,
    skuId: sku.id,
    category: entry.category,
    regularJpy,
    eduJpy,
    savingsJpy,
    discountPctJpy,
    regularUsd,
    eduUsd,
    savingsUsd,
    discountPctUsd,
    annualLimit: entry.annualLimit,
    recentlyAddedToEdu: entry.recentlyAddedToEdu,
    noteJa: entry.noteJa,
    noteEn: entry.noteEn,
    eduStoreUrlJp: eduAppleStoreUrlForCategory(entry.category, 'ja'),
    eduStoreUrlUs: eduAppleStoreUrlForCategory(entry.category, 'en'),
  };
}

/**
 * 製品単位での日米学割サマリー（最小構成SKU基準＋最大割引額）を構築する
 */
export function buildProductEduPricingSummary(product) {
  if (!product || !product.id) return null;
  const entry = getEduPricingMasterEntry(product.id);
  if (!entry || Boolean(product.isDiscontinued)) return null;

  const skus = Array.isArray(product.skus) ? product.skus : [];
  const evaluated = skus
    .map((s) => resolveSkuEduPricing(product, s))
    .filter(Boolean);

  if (evaluated.length === 0) return null;

  const jpyRows = evaluated.filter((r) => r.eduJpy != null && r.regularJpy != null);
  const usdRows = evaluated.filter((r) => r.eduUsd != null && r.regularUsd != null);

  const minEduJpy = jpyRows.length > 0 ? Math.min(...jpyRows.map((r) => r.eduJpy)) : null;
  const minRegularJpy = jpyRows.length > 0 ? Math.min(...jpyRows.map((r) => r.regularJpy)) : null;
  const maxSavingsJpy = jpyRows.length > 0 ? Math.max(...jpyRows.map((r) => r.savingsJpy)) : null;
  const maxDiscountPctJpy =
    jpyRows.length > 0 ? Math.max(...jpyRows.map((r) => r.discountPctJpy || 0)) : null;

  const minEduUsd = usdRows.length > 0 ? Math.min(...usdRows.map((r) => r.eduUsd)) : null;
  const minRegularUsd = usdRows.length > 0 ? Math.min(...usdRows.map((r) => r.regularUsd)) : null;
  const maxSavingsUsd = usdRows.length > 0 ? Math.max(...usdRows.map((r) => r.savingsUsd)) : null;
  const maxDiscountPctUsd =
    usdRows.length > 0 ? Math.max(...usdRows.map((r) => r.discountPctUsd || 0)) : null;

  return {
    productId: product.id,
    category: entry.category,
    minRegularJpy,
    minEduJpy,
    baseSavingsJpy: jpyRows[0]?.savingsJpy ?? entry.defaultSavingsJpy,
    maxSavingsJpy,
    maxDiscountPctJpy,
    minRegularUsd,
    minEduUsd,
    baseSavingsUsd: usdRows[0]?.savingsUsd ?? entry.defaultSavingsUsd,
    maxSavingsUsd,
    maxDiscountPctUsd,
    annualLimit: entry.annualLimit,
    recentlyAddedToEdu: entry.recentlyAddedToEdu,
    noteJa: entry.noteJa,
    noteEn: entry.noteEn,
    eduStoreUrlJp: eduAppleStoreUrlForCategory(entry.category, 'ja'),
    eduStoreUrlUs: eduAppleStoreUrlForCategory(entry.category, 'en'),
  };
}

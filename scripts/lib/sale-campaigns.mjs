/**
 * Apple Price Atlas: セール・学割キャンペーン統合マスターデータ ＆ クエリ基盤
 *
 * - cloudflare:workers / Node 固有モジュール（fs, path 等）非依存の純粋 ESM
 * - フロントエンド (src/*)、Cloudflare Pages Functions (functions/api/*)、
 *   リモート MCP (scripts/lib/mcp-server.mjs)、Vite dev/preview ミドルウェア (vite.config.ts) から共通利用
 * - 既存の scripts/lib/new-year-sale.mjs の後方互換を 100% 維持したまま、
 *   「初売り 2027」「新学期を始めよう 2026（学割）」「初売り 2026」および将来の「新学期 2027」等を同一スキーマで扱う
 */

import {
  buildNewYearSaleCampaignMeta,
  MAX_GIFT_CARD_JPY as HATSUURI_2027_MAX_GIFT_CARD_JPY,
  NEW_YEAR_SALE_CAMPAIGN_ID,
  NEW_YEAR_SALE_IMPORTANT_NOTES,
  NEW_YEAR_SALE_ITEMS,
  NEW_YEAR_SALE_PATH,
  NEW_YEAR_SALE_TITLE,
  NOTABLE_SALE_EXCLUSIONS as HATSUURI_2027_EXCLUSIONS,
  parseSalePhaseOverride,
  REBATES_PRE_ENTRY_DEADLINE_AT,
  resolveNewYearSalePhase,
  SALE_END_AT as HATSUURI_2027_END_AT,
  SALE_START_AT as HATSUURI_2027_START_AT,
  SPECIAL_AIRTAG_LIMIT_COUNT as HATSUURI_2027_AIRTAG_LIMIT,
  UNCATALOGED_NEW_YEAR_SALE_ITEMS as HATSUURI_2027_UNCATALOGED,
} from './new-year-sale.mjs';

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * 初売り（過去アーカイブ）アイテムの計算フィールドを確定させて freeze するヘルパー
 */
function createHistoricalNewYearItem({
  productId,
  category,
  baseConfigLabel,
  historicalRegularPriceJpy,
  giftCardJpy,
  specialAirTag = false,
  note = null,
}) {
  const effectivePriceJpy = Math.max(0, historicalRegularPriceJpy - giftCardJpy);
  const returnRatePct =
    historicalRegularPriceJpy > 0 ? round1((giftCardJpy / historicalRegularPriceJpy) * 100) : 0;

  return Object.freeze({
    productId,
    category,
    baseConfigLabel,
    historicalRegularPriceJpy,
    historicalEduPriceJpy: null,
    eduDiscountJpy: null,
    giftCardJpy,
    effectivePriceJpy,
    totalSavingsFromRegularJpy: giftCardJpy,
    returnRatePct,
    effectiveDiscountRatePct: returnRatePct,
    isCashDiscount: false,
    specialAirTag: Boolean(specialAirTag),
    availabilityPeriod: 'full_term',
    availabilityNote: null,
    note: note || null,
  });
}

/**
 * 新学期を始めよう（学割キャンペーン・アーカイブ）アイテムの計算フィールドを確定させて freeze するヘルパー
 */
function createHistoricalBackToSchoolItem({
  productId,
  category,
  baseConfigLabel,
  historicalRegularPriceJpy,
  historicalEduPriceJpy,
  giftCardJpy,
  availabilityPeriod,
  availabilityNote,
  note = null,
}) {
  const eduDiscountJpy = Math.max(0, historicalRegularPriceJpy - historicalEduPriceJpy);
  const effectivePriceJpy = Math.max(0, historicalEduPriceJpy - giftCardJpy);
  const totalSavingsFromRegularJpy = Math.max(0, historicalRegularPriceJpy - effectivePriceJpy);
  const returnRatePct =
    historicalEduPriceJpy > 0 ? round1((giftCardJpy / historicalEduPriceJpy) * 100) : 0;
  const effectiveDiscountRatePct =
    historicalRegularPriceJpy > 0
      ? round1((totalSavingsFromRegularJpy / historicalRegularPriceJpy) * 100)
      : 0;

  return Object.freeze({
    productId,
    category,
    baseConfigLabel,
    historicalRegularPriceJpy,
    historicalEduPriceJpy,
    eduDiscountJpy,
    giftCardJpy,
    effectivePriceJpy,
    totalSavingsFromRegularJpy,
    returnRatePct,
    effectiveDiscountRatePct,
    isCashDiscount: false,
    specialAirTag: false,
    availabilityPeriod,
    availabilityNote,
    note: note || null,
  });
}

/* ============================================================================
 * A. hatsuuri-2026（Appleの初売り 2026：2026/1/2〜1/5 開催実績アーカイブ）
 * ============================================================================ */

export const HATSUURI_2026_ITEMS = Object.freeze([
  // iPhone（3モデル・すべて specialAirTag: true）
  createHistoricalNewYearItem({
    productId: 'iphone-16',
    category: 'iPhone',
    baseConfigLabel: '128GB',
    historicalRegularPriceJpy: 114800,
    giftCardJpy: 12000,
    specialAirTag: true,
  }),
  createHistoricalNewYearItem({
    productId: 'iphone-16-plus',
    category: 'iPhone',
    baseConfigLabel: '128GB',
    historicalRegularPriceJpy: 129800,
    giftCardJpy: 12000,
    specialAirTag: true,
  }),
  createHistoricalNewYearItem({
    productId: 'iphone-16e',
    category: 'iPhone',
    baseConfigLabel: '128GB',
    historicalRegularPriceJpy: 99800,
    giftCardJpy: 8000,
    specialAirTag: true,
  }),

  // Mac（11モデル）
  createHistoricalNewYearItem({
    productId: 'macbook-pro-14-inch-m4-pro-nov-2024',
    category: 'Mac',
    baseConfigLabel: '24GB/512GB',
    historicalRegularPriceJpy: 328800,
    giftCardJpy: 38000,
  }),
  createHistoricalNewYearItem({
    productId: 'macbook-pro-14-inch-m4-max-nov-2024',
    category: 'Mac',
    baseConfigLabel: '36GB/1TB',
    historicalRegularPriceJpy: 528800,
    giftCardJpy: 38000,
  }),
  createHistoricalNewYearItem({
    productId: 'macbook-pro-16-inch-m4-pro-nov-2024',
    category: 'Mac',
    baseConfigLabel: '24GB/512GB',
    historicalRegularPriceJpy: 398800,
    giftCardJpy: 38000,
  }),
  createHistoricalNewYearItem({
    productId: 'macbook-pro-16-inch-m4-max-nov-2024',
    category: 'Mac',
    baseConfigLabel: '36GB/1TB',
    historicalRegularPriceJpy: 554800,
    giftCardJpy: 38000,
  }),
  createHistoricalNewYearItem({
    productId: 'macbook-pro-14-inch-m5',
    category: 'Mac',
    baseConfigLabel: '16GB/512GB',
    historicalRegularPriceJpy: 248800,
    giftCardJpy: 30000,
  }),
  createHistoricalNewYearItem({
    productId: 'macbook-air-13-inch-m4-2025',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB',
    historicalRegularPriceJpy: 164800,
    giftCardJpy: 30000,
  }),
  createHistoricalNewYearItem({
    productId: 'macbook-air-15-inch-m4-2025',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB',
    historicalRegularPriceJpy: 198800,
    giftCardJpy: 30000,
  }),
  createHistoricalNewYearItem({
    productId: 'imac-24-inch-m4-2024-two-ports',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB 8C',
    historicalRegularPriceJpy: 198800,
    giftCardJpy: 24000,
  }),
  createHistoricalNewYearItem({
    productId: 'imac-24-inch-m4-2024-four-ports',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB 10C',
    historicalRegularPriceJpy: 234800,
    giftCardJpy: 24000,
  }),
  createHistoricalNewYearItem({
    productId: 'mac-mini-m4-2024',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB',
    historicalRegularPriceJpy: 94800,
    giftCardJpy: 15000,
  }),
  createHistoricalNewYearItem({
    productId: 'mac-mini-m4-pro-2024',
    category: 'Mac',
    baseConfigLabel: '24GB/512GB',
    historicalRegularPriceJpy: 218800,
    giftCardJpy: 15000,
  }),

  // iPad（6モデル）
  createHistoricalNewYearItem({
    productId: 'ipad-pro-11-inch-m5',
    category: 'iPad',
    baseConfigLabel: '256GB Wi-Fi',
    historicalRegularPriceJpy: 168800,
    giftCardJpy: 15000,
  }),
  createHistoricalNewYearItem({
    productId: 'ipad-pro-13-inch-m5',
    category: 'iPad',
    baseConfigLabel: '256GB Wi-Fi',
    historicalRegularPriceJpy: 218800,
    giftCardJpy: 15000,
  }),
  createHistoricalNewYearItem({
    productId: 'ipad-air-11-inch-m3',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 98800,
    giftCardJpy: 15000,
  }),
  createHistoricalNewYearItem({
    productId: 'ipad-air-13-inch-m3',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 128800,
    giftCardJpy: 15000,
  }),
  createHistoricalNewYearItem({
    productId: 'ipad-mini-a17-pro',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 78800,
    giftCardJpy: 8000,
  }),
  createHistoricalNewYearItem({
    productId: 'ipad-a16',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 58800,
    giftCardJpy: 8000,
  }),

  // Apple Watch（2モデル）
  createHistoricalNewYearItem({
    productId: 'apple-watch-series-11',
    category: 'Apple Watch',
    baseConfigLabel: '42mm GPS',
    historicalRegularPriceJpy: 64800,
    giftCardJpy: 8000,
    note: 'Hermèsモデル含む',
  }),
  createHistoricalNewYearItem({
    productId: 'apple-watch-se-3',
    category: 'Apple Watch',
    baseConfigLabel: '40mm GPS',
    historicalRegularPriceJpy: 37800,
    giftCardJpy: 8000,
  }),

  // AirPods（4モデル）
  createHistoricalNewYearItem({
    productId: 'airpods-max-with-usb-c',
    category: 'AirPods',
    baseConfigLabel: 'USB-C',
    historicalRegularPriceJpy: 84800,
    giftCardJpy: 12000,
  }),
  createHistoricalNewYearItem({
    productId: 'airpods-pro-3',
    category: 'AirPods',
    baseConfigLabel: 'MagSafe充電ケース (USB-C)',
    historicalRegularPriceJpy: 39800,
    giftCardJpy: 8000,
  }),
  createHistoricalNewYearItem({
    productId: 'airpods-4-with-active-noise-cancellation',
    category: 'AirPods',
    baseConfigLabel: 'ANC搭載モデル',
    historicalRegularPriceJpy: 29800,
    giftCardJpy: 4000,
  }),
  createHistoricalNewYearItem({
    productId: 'airpods-4',
    category: 'AirPods',
    baseConfigLabel: '標準モデル',
    historicalRegularPriceJpy: 21800,
    giftCardJpy: 4000,
  }),

  // TV & Home（2モデル）
  createHistoricalNewYearItem({
    productId: 'homepod-2nd-generation',
    category: 'TV & Home',
    baseConfigLabel: '第2世代',
    historicalRegularPriceJpy: 44800,
    giftCardJpy: 8000,
  }),
  createHistoricalNewYearItem({
    productId: 'apple-tv-4k-3rd-generation',
    category: 'TV & Home',
    baseConfigLabel: '64GB Wi-Fi',
    historicalRegularPriceJpy: 19800,
    giftCardJpy: 4000,
  }),

  // アクセサリ（1モデル）
  createHistoricalNewYearItem({
    productId: 'apple-pencil-pro',
    category: 'アクセサリ',
    baseConfigLabel: 'Proモデル',
    historicalRegularPriceJpy: 21800,
    giftCardJpy: 4000,
  }),
]);

export const UNCATALOGED_HATSUURI_2026_ITEMS = Object.freeze([
  Object.freeze({
    id: 'beats-studio-pro',
    name: 'Beats Studio Pro',
    category: 'Beats / オーディオ',
    giftCardJpy: 8000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/accessories/all/beats',
    note: 'Apple Gift Card 8,000円分還元',
  }),
  Object.freeze({
    id: 'beats-solo-4',
    name: 'Beats Solo 4',
    category: 'Beats / オーディオ',
    giftCardJpy: 8000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/accessories/all/beats',
    note: 'Apple Gift Card 8,000円分還元',
  }),
  Object.freeze({
    id: 'beats-studio-buds-plus',
    name: 'Beats Studio Buds +',
    category: 'Beats / オーディオ',
    giftCardJpy: 6000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/accessories/all/beats',
    note: 'Apple Gift Card 6,000円分還元',
  }),
  Object.freeze({
    id: 'beats-pill',
    name: 'Beats Pill',
    category: 'Beats / オーディオ',
    giftCardJpy: 4000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/accessories/all/beats',
    note: 'Apple Gift Card 4,000円分還元',
  }),
  Object.freeze({
    id: 'magic-keyboard-ipad-2026',
    name: 'iPad Pro / Air 用 Magic Keyboard・Magic Keyboard Folio',
    category: 'iPadアクセサリ',
    giftCardJpy: 4000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/ipad/accessories',
    note: 'Apple Gift Card 4,000円分還元',
  }),
]);

export const NOTABLE_HATSUURI_2026_EXCLUSIONS = Object.freeze([
  Object.freeze({
    id: 'iphone-17',
    productId: 'iphone-17',
    label: null,
    category: 'iPhone',
    reason: '当時の最新 iPhone 17 は2026年初売り対象外（翌年の2027年初売りから還元対象に追加）。',
  }),
  Object.freeze({
    id: 'iphone-air',
    productId: 'iphone-air',
    label: null,
    category: 'iPhone',
    reason: '当時の最新 iPhone Air は2026年初売り対象外（翌年の2027年初売りから還元対象に追加）。',
  }),
  Object.freeze({
    id: 'iphone-17-pro',
    productId: 'iphone-17-pro',
    label: null,
    category: 'iPhone',
    reason: '当時の最新 iPhone 17 Pro は初売り還元・限定AirTagともに対象外。',
  }),
  Object.freeze({
    id: 'iphone-17-pro-max',
    productId: 'iphone-17-pro-max',
    label: null,
    category: 'iPhone',
    reason: '当時の最新 iPhone 17 Pro Max は初売り対象外。',
  }),
  Object.freeze({
    id: 'apple-watch-ultra-3',
    productId: 'apple-watch-ultra-3',
    label: null,
    category: 'Apple Watch',
    reason: '2026年初売りでは Apple Watch Ultra 3 は還元対象外（Series 11・SE 3 のみ対象）。',
  }),
  Object.freeze({
    id: 'homepod-mini',
    productId: 'homepod-mini',
    label: null,
    category: 'TV & Home',
    reason: '第1世代 HomePod mini は対象外（HomePod 第2世代・Apple TV 4K 第3世代は対象）。',
  }),
  Object.freeze({
    id: 'mac-studio-m4-max-2025',
    productId: 'mac-studio-m4-max-2025',
    label: null,
    category: 'Mac',
    reason: 'Mac Studio（M4 Max）は初売り対象外。',
  }),
  Object.freeze({
    id: 'mac-studio-m3-ultra-2025',
    productId: 'mac-studio-m3-ultra-2025',
    label: null,
    category: 'Mac',
    reason: 'Mac Studio（M3 Ultra）は初売り対象外。',
  }),
  Object.freeze({
    id: 'studio-display',
    productId: 'studio-display',
    label: null,
    category: 'アクセサリ',
    reason: 'Studio Display 等の純正ディスプレイは初売り対象外。',
  }),
  Object.freeze({
    id: 'apple-vision-pro-m5',
    productId: 'apple-vision-pro-m5',
    label: null,
    category: 'Vision',
    reason: 'Apple Vision Pro は初売り対象外。',
  }),
]);

export const HATSUURI_2026_IMPORTANT_NOTES = Object.freeze([
  Object.freeze({
    id: 'historical_price_snapshot',
    title: '2026年夏・秋の価格改定前の当時定価アーカイブ',
    body: '本データは2026年1月2日〜5日開催当時の税込最小構成定価と Apple Gift Card 還元額の実績記録です。2026年6月・7月・9月の円安価格改定前の定価であり、現在の中古相場・認定整備済品在庫・現行直販価格とは混ぜずに掲載しています。',
  }),
  Object.freeze({
    id: 'gift_card_not_cash_discount',
    title: '決済時は当時通常定価・次回以降使える Apple Gift Card 還元',
    body: '購入時の支払額は当時のApple Store通常定価のままで、製品発送後に最大38,000円分の Apple Gift Card が付与される形式でした（当時実質目安額 ＝ 当時定価 − 還元額）。',
  }),
  Object.freeze({
    id: 'daruma_airtag_65000',
    title: '対象iPhone 3モデルは先着65,000名に Daruma 限定AirTag 進呈',
    body: 'iPhone 16 / iPhone 16 Plus / iPhone 16e をApple公式サイト（Webブラウザ）または直営店で購入した先着65,000名に Daruma（だるま）デザイン限定AirTag が進呈されました（Apple Storeアプリ経由の購入は対象外）。',
  }),
]);

/* ============================================================================
 * B. shingakki-2026（新学期を始めよう 2026 / 学割キャンペーン：2026/1/29〜4/8 実績）
 * ============================================================================ */

export const SHINGAKKI_2026_ELIGIBILITY_NOTE =
  '大学生・高専生・専門学生、春からの進学決定者（新入生）とその保護者、小・中・高・大学・専門学校の教職員・PTA役員が対象（UNiDAYS認証または店頭学生証提示）';

export const SHINGAKKI_2026_ITEMS = Object.freeze([
  // Mac（15モデル・すべて giftCardJpy: 24000）
  createHistoricalBackToSchoolItem({
    productId: 'macbook-air-13-inch-m4-2025',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB',
    historicalRegularPriceJpy: 164800,
    historicalEduPriceJpy: 149800,
    giftCardJpy: 24000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-air-15-inch-m4-2025',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB',
    historicalRegularPriceJpy: 198800,
    historicalEduPriceJpy: 183800,
    giftCardJpy: 24000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-air-13-inch-m5',
    category: 'Mac',
    baseConfigLabel: '16GB/512GB',
    historicalRegularPriceJpy: 184800,
    historicalEduPriceJpy: 167800,
    giftCardJpy: 24000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-air-15-inch-m5',
    category: 'Mac',
    baseConfigLabel: '16GB/512GB',
    historicalRegularPriceJpy: 219800,
    historicalEduPriceJpy: 202800,
    giftCardJpy: 24000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-14-inch-m5',
    category: 'Mac',
    baseConfigLabel: '16GB/512GB',
    historicalRegularPriceJpy: 248800,
    historicalEduPriceJpy: 233800,
    giftCardJpy: 24000,
    availabilityPeriod: 'full_term',
    availabilityNote: '通期対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-14-inch-m4-pro-nov-2024',
    category: 'Mac',
    baseConfigLabel: '24GB/512GB',
    historicalRegularPriceJpy: 328800,
    historicalEduPriceJpy: 305800,
    giftCardJpy: 24000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-14-inch-m4-max-nov-2024',
    category: 'Mac',
    baseConfigLabel: '36GB/1TB',
    historicalRegularPriceJpy: 528800,
    historicalEduPriceJpy: 483800,
    giftCardJpy: 24000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-16-inch-m4-pro-nov-2024',
    category: 'Mac',
    baseConfigLabel: '24GB/512GB',
    historicalRegularPriceJpy: 398800,
    historicalEduPriceJpy: 368800,
    giftCardJpy: 24000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-16-inch-m4-max-nov-2024',
    category: 'Mac',
    baseConfigLabel: '36GB/1TB',
    historicalRegularPriceJpy: 554800,
    historicalEduPriceJpy: 509800,
    giftCardJpy: 24000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-14-inch-m5-pro',
    category: 'Mac',
    baseConfigLabel: '24GB/1TB',
    historicalRegularPriceJpy: 369800,
    historicalEduPriceJpy: 344800,
    giftCardJpy: 24000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-14-inch-m5-max',
    category: 'Mac',
    baseConfigLabel: '36GB/2TB',
    historicalRegularPriceJpy: 599800,
    historicalEduPriceJpy: 549800,
    giftCardJpy: 24000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-16-inch-m5-pro',
    category: 'Mac',
    baseConfigLabel: '24GB/1TB',
    historicalRegularPriceJpy: 449800,
    historicalEduPriceJpy: 415800,
    giftCardJpy: 24000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'macbook-pro-16-inch-m5-max',
    category: 'Mac',
    baseConfigLabel: '36GB/2TB',
    historicalRegularPriceJpy: 649800,
    historicalEduPriceJpy: 599800,
    giftCardJpy: 24000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'imac-24-inch-m4-2024-two-ports',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB 8C',
    historicalRegularPriceJpy: 198800,
    historicalEduPriceJpy: 190800,
    giftCardJpy: 24000,
    availabilityPeriod: 'full_term',
    availabilityNote: '通期対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'imac-24-inch-m4-2024-four-ports',
    category: 'Mac',
    baseConfigLabel: '16GB/256GB 10C',
    historicalRegularPriceJpy: 234800,
    historicalEduPriceJpy: 219800,
    giftCardJpy: 24000,
    availabilityPeriod: 'full_term',
    availabilityNote: '通期対象',
  }),

  // iPad（6モデル・すべて giftCardJpy: 19000）
  createHistoricalBackToSchoolItem({
    productId: 'ipad-pro-11-inch-m5',
    category: 'iPad',
    baseConfigLabel: '256GB Wi-Fi',
    historicalRegularPriceJpy: 168800,
    historicalEduPriceJpy: 152800,
    giftCardJpy: 19000,
    availabilityPeriod: 'full_term',
    availabilityNote: '通期対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'ipad-pro-13-inch-m5',
    category: 'iPad',
    baseConfigLabel: '256GB Wi-Fi',
    historicalRegularPriceJpy: 218800,
    historicalEduPriceJpy: 199800,
    giftCardJpy: 19000,
    availabilityPeriod: 'full_term',
    availabilityNote: '通期対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'ipad-air-11-inch-m3',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 98800,
    historicalEduPriceJpy: 90800,
    giftCardJpy: 19000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'ipad-air-13-inch-m3',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 128800,
    historicalEduPriceJpy: 120800,
    giftCardJpy: 19000,
    availabilityPeriod: 'early_half',
    availabilityNote: '期間前半（1/29〜3/3）対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'ipad-air-11-inch-m4',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 98800,
    historicalEduPriceJpy: 90800,
    giftCardJpy: 19000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
  createHistoricalBackToSchoolItem({
    productId: 'ipad-air-13-inch-m4',
    category: 'iPad',
    baseConfigLabel: '128GB Wi-Fi',
    historicalRegularPriceJpy: 128800,
    historicalEduPriceJpy: 120800,
    giftCardJpy: 19000,
    availabilityPeriod: 'march_added',
    availabilityNote: '3月発売後〜4/8 追加対象',
  }),
]);

export const NOTABLE_SHINGAKKI_2026_EXCLUSIONS = Object.freeze([
  Object.freeze({
    id: 'macbook-neo',
    productId: 'macbook-neo',
    label: null,
    category: 'Mac',
    reason: '学生・教職員向けストア本体価格は適用可だが、新学期キャンペーンのギフトカード還元（24,000円分）は対象外。',
  }),
  Object.freeze({
    id: 'mac-mini-m4-2024',
    productId: 'mac-mini-m4-2024',
    label: null,
    category: 'Mac',
    reason: '学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外（年始の初売り2026では15,000円還元対象）。',
  }),
  Object.freeze({
    id: 'mac-mini-m4-pro-2024',
    productId: 'mac-mini-m4-pro-2024',
    label: null,
    category: 'Mac',
    reason: '学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外（年始の初売り2026では15,000円還元対象）。',
  }),
  Object.freeze({
    id: 'mac-studio-m4-max-2025',
    productId: 'mac-studio-m4-max-2025',
    label: null,
    category: 'Mac',
    reason: '学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外。',
  }),
  Object.freeze({
    id: 'ipad-a16',
    productId: 'ipad-a16',
    label: null,
    category: 'iPad',
    reason: '無印 iPad (A16) は学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外（iPad Air / Pro のみ対象）。',
  }),
  Object.freeze({
    id: 'ipad-mini-a17-pro',
    productId: 'ipad-mini-a17-pro',
    label: null,
    category: 'iPad',
    reason: 'iPad mini (A17 Pro) は学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外。',
  }),
  Object.freeze({
    id: 'iphone-watch-airpods-all',
    productId: null,
    label: 'iPhone・Apple Watch・AirPods 全モデル',
    category: 'iPhone / Watch / AirPods',
    reason: 'iPhone・Apple Watch・AirPods 全モデルは学生・教職員割引および新学期キャンペーンともに対象外です。',
  }),
]);

export const SHINGAKKI_2026_IMPORTANT_NOTES = Object.freeze([
  Object.freeze({
    id: 'historical_edu_snapshot',
    title: '2026年6月価格改定前の学割価格＋還元額アーカイブ',
    body: '本データは2026年1月29日〜4月8日開催当時の通常定価・学生・教職員価格・Apple Gift Card 還元額の実績記録です（税込最小構成SKUベース）。現在の中古相場や現行価格とは混ぜず当時の実績のみを掲載しています。',
  }),
  Object.freeze({
    id: 'double_discount_edu_and_gift_card',
    title: '学割本体値引き＋Apple Gift Card 還元の二重特典',
    body: '初売りとは異なり、購入時の決済額自体に「学生・教職員価格（学割値引き）」が適用されたうえで、さらに Mac は 24,000円分、iPad Pro / iPad Air は 19,000円分の Apple Gift Card が還元されました。',
  }),
  Object.freeze({
    id: 'mid_campaign_m5_m4_refresh',
    title: '3月初旬の新モデル発売に伴う対象世代の切り替え',
    body: '期間途中の2026年3月初旬に M5 MacBook Air・M5 Pro/Max MacBook Pro・M4 iPad Air が発売され、前半（1/29〜3/3）の旧世代から新世代モデルへ対象機種が引き継がれました。',
  }),
]);

/* ============================================================================
 * C. 全3キャンペーン統合レジストリ（将来の shingakki-2027 等も同形式で追加可能）
 * ============================================================================ */

export const SALE_CAMPAIGNS = Object.freeze([
  Object.freeze({
    id: 'hatsuuri-2027',
    legacyCampaignId: NEW_YEAR_SALE_CAMPAIGN_ID,
    slug: 'hatsuuri_2027',
    path: NEW_YEAR_SALE_PATH,
    type: 'new_year_sale',
    year: 2027,
    title: NEW_YEAR_SALE_TITLE,
    shortTitle: '初売り 2027',
    pillLabel: '初売り 2027',
    startAt: HATSUURI_2027_START_AT,
    endAt: HATSUURI_2027_END_AT,
    rebatesPreEntryDeadlineAt: REBATES_PRE_ENTRY_DEADLINE_AT,
    isHistoricalArchive: false,
    comparisonMode: 'live_market',
    maxGiftCardJpy: HATSUURI_2027_MAX_GIFT_CARD_JPY,
    eligibilityNote: null,
    archiveNotice: null,
    specialAirTag: Object.freeze({
      design: '「だるま」デザイン限定 AirTag',
      limitCount: HATSUURI_2027_AIRTAG_LIMIT,
      eligibleCategory: 'iPhone',
      eligibleProductIds: Object.freeze(['iphone-air', 'iphone-17', 'iphone-16', 'iphone-17e']),
      note: '先着115,000名限定（在庫がなくなり次第終了・Apple Storeアプリ経由購入は対象外となる条件に注意）',
    }),
    items: NEW_YEAR_SALE_ITEMS,
    uncatalogedItems: HATSUURI_2027_UNCATALOGED,
    notableExclusions: HATSUURI_2027_EXCLUSIONS.map((e) =>
      Object.freeze({
        id: e.productId,
        productId: e.productId,
        label: null,
        category: null,
        reason: e.reason,
      }),
    ),
    importantNotes: NEW_YEAR_SALE_IMPORTANT_NOTES,
  }),

  Object.freeze({
    id: 'shingakki-2026',
    legacyCampaignId: null,
    slug: 'shingakki_2026',
    path: '/shingakki_2026/',
    type: 'back_to_school',
    year: 2026,
    title: '新学期を始めよう 2026（学割キャンペーン）',
    shortTitle: '新学期学割 2026',
    pillLabel: '新学期学割 2026（アーカイブ）',
    startAt: '2026-01-29T00:00:00+09:00',
    endAt: '2026-04-08T23:59:59.999+09:00',
    rebatesPreEntryDeadlineAt: null,
    isHistoricalArchive: true,
    comparisonMode: 'historical_snapshot',
    maxGiftCardJpy: 24000,
    eligibilityNote: SHINGAKKI_2026_ELIGIBILITY_NOTE,
    archiveNotice:
      '2026年1月29日〜4月8日開催当時の学割キャンペーン実績アーカイブ（2026年6月価格改定前の最小構成価格ベース）',
    specialAirTag: null,
    items: SHINGAKKI_2026_ITEMS,
    uncatalogedItems: Object.freeze([]),
    notableExclusions: NOTABLE_SHINGAKKI_2026_EXCLUSIONS,
    importantNotes: SHINGAKKI_2026_IMPORTANT_NOTES,
  }),

  Object.freeze({
    id: 'hatsuuri-2026',
    legacyCampaignId: null,
    slug: 'hatsuuri_2026',
    path: '/hatsuuri_2026/',
    type: 'new_year_sale',
    year: 2026,
    title: 'Appleの初売り 2026',
    shortTitle: '初売り 2026',
    pillLabel: '初売り 2026（アーカイブ）',
    startAt: '2026-01-02T00:00:00+09:00',
    endAt: '2026-01-05T23:59:59.999+09:00',
    rebatesPreEntryDeadlineAt: null,
    isHistoricalArchive: true,
    comparisonMode: 'historical_snapshot',
    maxGiftCardJpy: 38000,
    eligibilityNote: null,
    archiveNotice:
      '2026年1月2日〜5日開催当時の実績アーカイブ（2026年夏・秋の価格改定前の税込最小構成定価ベース）',
    specialAirTag: Object.freeze({
      design: 'Daruma（だるま）デザイン限定AirTag',
      limitCount: 65000,
      eligibleCategory: 'iPhone',
      eligibleProductIds: Object.freeze(['iphone-16', 'iphone-16-plus', 'iphone-16e']),
      note: '対象iPhone 3モデル購入の先着65,000名限定（Apple Storeアプリ経由購入は対象外）',
    }),
    items: HATSUURI_2026_ITEMS,
    uncatalogedItems: UNCATALOGED_HATSUURI_2026_ITEMS,
    notableExclusions: NOTABLE_HATSUURI_2026_EXCLUSIONS,
    importantNotes: HATSUURI_2026_IMPORTANT_NOTES,
  }),
]);

export const SALE_CAMPAIGN_IDS = Object.freeze(SALE_CAMPAIGNS.map((c) => c.id));

const CAMPAIGN_BY_ID = new Map(SALE_CAMPAIGNS.map((c) => [c.id, c]));

const CAMPAIGN_ALIAS_MAP = new Map([
  // hatsuuri-2027
  ['hatsuuri-2027', 'hatsuuri-2027'],
  ['hatsuuri_2027', 'hatsuuri-2027'],
  ['hatsuuri2027', 'hatsuuri-2027'],
  ['hatsuuri', 'hatsuuri-2027'],
  ['apple-new-year-sale-2027', 'hatsuuri-2027'],
  ['new-year-sale-2027', 'hatsuuri-2027'],
  ['new_year_sale_2027', 'hatsuuri-2027'],
  ['new-year-2027', 'hatsuuri-2027'],

  // shingakki-2026
  ['shingakki-2026', 'shingakki-2026'],
  ['shingakki_2026', 'shingakki-2026'],
  ['shingakki2026', 'shingakki-2026'],
  ['gakusei-2026', 'shingakki-2026'],
  ['gakusei_2026', 'shingakki-2026'],
  ['gakusei2026', 'shingakki-2026'],
  ['gakuwari-2026', 'shingakki-2026'],
  ['gakuwari_2026', 'shingakki-2026'],
  ['back-to-school-2026', 'shingakki-2026'],
  ['back_to_school_2026', 'shingakki-2026'],
  ['apple-back-to-school-2026', 'shingakki-2026'],
  ['bts-2026', 'shingakki-2026'],
  ['edu-2026', 'shingakki-2026'],

  // hatsuuri-2026
  ['hatsuuri-2026', 'hatsuuri-2026'],
  ['hatsuuri_2026', 'hatsuuri-2026'],
  ['hatsuuri2026', 'hatsuuri-2026'],
  ['apple-new-year-sale-2026', 'hatsuuri-2026'],
  ['new-year-sale-2026', 'hatsuuri-2026'],
  ['new_year_sale_2026', 'hatsuuri-2026'],
  ['new-year-2026', 'hatsuuri-2026'],
]);

/**
 * キャンペーン識別子（アンダースコア/ハイフン揺れ・各種エイリアス含む）を正規 ID へ解決する。
 * 解決不能時は null を返す。
 */
export function normalizeSaleCampaignId(rawId) {
  if (rawId === undefined || rawId === null) return null;
  const cleaned = String(rawId)
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();
  if (!cleaned) return null;
  if (CAMPAIGN_ALIAS_MAP.has(cleaned)) {
    return CAMPAIGN_ALIAS_MAP.get(cleaned) || null;
  }
  const hyphenated = cleaned.replace(/_/g, '-');
  if (CAMPAIGN_ALIAS_MAP.has(hyphenated)) {
    return CAMPAIGN_ALIAS_MAP.get(hyphenated) || null;
  }
  if (CAMPAIGN_BY_ID.has(hyphenated)) {
    return hyphenated;
  }
  return null;
}

export function getSaleCampaignById(rawId) {
  const canonical = normalizeSaleCampaignId(rawId);
  if (!canonical) return null;
  return CAMPAIGN_BY_ID.get(canonical) || null;
}

/**
 * 任意のキャンペーンのフェーズ ('preview' | 'active' | 'ended') を解決する。
 * - isHistoricalArchive === true の過去実績アーカイブは常時 'ended' を返す
 * - 現行・今後のキャンペーンは startAt / endAt（および一時確認用 overridePhase）から判定する
 */
export function resolveSaleCampaignPhase(campaignOrId, options = {}) {
  const campaign =
    typeof campaignOrId === 'string' ? getSaleCampaignById(campaignOrId) : campaignOrId;
  if (!campaign) return 'ended';
  if (campaign.isHistoricalArchive) return 'ended';

  if (campaign.isHistoricalArchive) {
    return 'ended';
  }

  if (campaign.id === 'hatsuuri-2027') {
    return resolveNewYearSalePhase(options);
  }

  const override = parseSalePhaseOverride(options?.overridePhase ?? '');
  if (override) return override;

  const rawNow = options?.nowMs;
  const nowMs =
    typeof rawNow === 'number' && Number.isFinite(rawNow)
      ? rawNow
      : typeof rawNow === 'string' && rawNow.trim() !== '' && !Number.isNaN(Date.parse(rawNow))
        ? Date.parse(rawNow)
        : Date.now();

  const startMs = Date.parse(campaign.startAt);
  const endMs = Date.parse(campaign.endAt);
  if (Number.isFinite(startMs) && nowMs < startMs) return 'preview';
  if (Number.isFinite(endMs) && nowMs <= endMs) return 'active';
  return 'ended';
}

/**
 * 単一キャンペーンのサマリーメタ情報を構築する（GET /api/v1/campaigns 一覧・詳細 ＆ MCP 共通）
 */
export function buildSaleCampaignSummary(campaignOrId, options = {}) {
  const campaign =
    typeof campaignOrId === 'string' ? getSaleCampaignById(campaignOrId) : campaignOrId;
  if (!campaign) return null;

  const phase = resolveSaleCampaignPhase(campaign, options);

  if (campaign.id === 'hatsuuri-2027') {
    const legacyMeta = buildNewYearSaleCampaignMeta(phase);
    return {
      id: campaign.id,
      legacyCampaignId: campaign.legacyCampaignId,
      slug: campaign.slug,
      path: campaign.path,
      type: campaign.type,
      year: campaign.year,
      title: campaign.title,
      shortTitle: campaign.shortTitle,
      phase,
      isArchived: phase === 'ended',
      isHistoricalArchive: false,
      comparisonMode: campaign.comparisonMode,
      startAt: campaign.startAt,
      endAt: campaign.endAt,
      rebatesPreEntryDeadlineAt: campaign.rebatesPreEntryDeadlineAt,
      maxGiftCardJpy: campaign.maxGiftCardJpy,
      eligibleCatalogModelCount: campaign.items.length,
      uncatalogedEligibleCount: campaign.uncatalogedItems.length,
      notableExclusionCount: campaign.notableExclusions.length,
      categories: [...new Set(campaign.items.map((it) => it.category))],
      rewardType: 'apple_gift_card',
      hasEducationPricing: false,
      isCashDiscount: false,
      eligibilityNote: null,
      archiveNotice: null,
      specialAirTag: legacyMeta.specialAirTag,
      statusMessage: legacyMeta.statusMessage,
      importantNotes: campaign.importantNotes,
    };
  }

  const isBackToSchool = campaign.type === 'back_to_school';
  const statusMessage =
    campaign.id === 'shingakki-2026'
      ? '2026年1月29日〜4月8日に開催された「新学期を始めよう 2026（学生・教職員向けキャンペーン）」の開催当時価格・学割価格・ギフトカード還元実績アーカイブです（2026年6月価格改定前の最小構成価格ベース）。'
      : '2026年1月2日〜1月5日に開催された「Appleの初売り 2026」の開催当時定価・ギフトカード還元実績アーカイブです（2026年夏・秋の価格改定前の最小構成価格ベース）。';

  return {
    id: campaign.id,
    legacyCampaignId: campaign.legacyCampaignId,
    slug: campaign.slug,
    path: campaign.path,
    type: campaign.type,
    year: campaign.year,
    title: campaign.title,
    shortTitle: campaign.shortTitle,
    phase,
    isArchived: phase === 'ended',
    isHistoricalArchive: Boolean(campaign.isHistoricalArchive),
    comparisonMode: campaign.comparisonMode,
    startAt: campaign.startAt,
    endAt: campaign.endAt,
    rebatesPreEntryDeadlineAt: campaign.rebatesPreEntryDeadlineAt,
    maxGiftCardJpy: campaign.maxGiftCardJpy,
    eligibleCatalogModelCount: campaign.items.length,
    uncatalogedEligibleCount: campaign.uncatalogedItems.length,
    notableExclusionCount: campaign.notableExclusions.length,
    categories: [...new Set(campaign.items.map((it) => it.category))],
    rewardType: isBackToSchool ? 'education_discount_plus_apple_gift_card' : 'apple_gift_card',
    hasEducationPricing: isBackToSchool,
    isCashDiscount: false,
    eligibilityNote: campaign.eligibilityNote || null,
    archiveNotice: campaign.archiveNotice || null,
    specialAirTag: campaign.specialAirTag
      ? {
          design: campaign.specialAirTag.design,
          limitCount: campaign.specialAirTag.limitCount,
          eligibleCategory: campaign.specialAirTag.eligibleCategory,
          eligibleProductIds: [...campaign.specialAirTag.eligibleProductIds],
          note: campaign.specialAirTag.note,
        }
      : null,
    statusMessage,
    importantNotes: campaign.importantNotes,
  };
}

/**
 * 全収録キャンペーンのサマリー一覧を返す
 */
export function listSaleCampaignSummaries(options = {}) {
  return SALE_CAMPAIGNS.map((c) => buildSaleCampaignSummary(c, options)).filter(Boolean);
}

/**
 * /event/ ルート用: 現在開催中（active）または開催予告期間（preview）のイベントキャンペーンを返す。
 * 開催中・予告中のイベントが1件もない場合は null を返す。
 */
export function resolveActiveEventCampaign(options = {}) {
  const summaries = listSaleCampaignSummaries(options);
  const active = summaries.find((s) => !s.isHistoricalArchive && s.phase === 'active');
  if (active) return active;
  const preview = summaries.find((s) => !s.isHistoricalArchive && s.phase === 'preview');
  if (preview) return preview;
  return null;
}

/**
 * 期間区分クエリパラメータを正規化する（shingakki-2026 等で利用）
 * - 'all' (すべて)
 * - 'latest' (通期 + 3月追加の最新世代)
 * - 'early' (前半 1/29〜3/3 旧世代)
 * - 'full_term' (通期のみ)
 * - 'march_added' (3月追加のみ)
 */
export function normalizeCampaignPeriodFilter(rawPeriod) {
  const s = String(rawPeriod ?? '')
    .trim()
    .toLowerCase();
  if (!s || s === 'all') return 'all';
  if (s === 'latest' || s === 'current_gen' || s === 'full_or_added' || s === 'march') {
    return 'latest';
  }
  if (s === 'early' || s === 'early_half' || s === 'first_half' || s === 'old_gen') {
    return 'early';
  }
  if (s === 'full_term' || s === 'full-term' || s === 'full') {
    return 'full_term';
  }
  if (s === 'march_added' || s === 'march-added' || s === 'added') {
    return 'march_added';
  }
  return 'all';
}

export function normalizeCampaignSortKey(rawSort, campaignType = 'new_year_sale') {
  const s = String(rawSort ?? '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '_');
  if (s === 'gift_card' || s === 'gift') return 'gift_card';
  if (s === 'effective_price' || s === 'effective' || s === 'price') return 'effective_price';
  if (s === 'total_savings' || s === 'savings') return 'total_savings';
  if (s === 'advantage' && campaignType === 'new_year_sale') return 'advantage';
  if (s === 'return_rate' || s === 'discount_rate' || s === 'rate') return 'return_rate';
  return 'return_rate';
}

/**
 * 過去実績アーカイブキャンペーン（shingakki-2026 / hatsuuri-2026）の対象一覧を
 * カタログの基本メタ情報（製品名・発売日・SoC・現在終売フラグのみ、現行価格は混ぜない）と結合して返す
 */
export function buildHistoricalCampaignDetail(campaignOrId, products = [], options = {}) {
  const campaign =
    typeof campaignOrId === 'string' ? getSaleCampaignById(campaignOrId) : campaignOrId;
  if (!campaign || !campaign.isHistoricalArchive) return null;

  const productMap = new Map(
    (Array.isArray(products) ? products : []).map((p) => [p.id, p]),
  );

  const categoryFilter = String(options.categoryFilter || '')
    .trim()
    .toLowerCase();
  const periodFilter = normalizeCampaignPeriodFilter(options.period);
  const sortBy = normalizeCampaignSortKey(options.sortBy, campaign.type);

  const matchedItems = [];
  for (const entry of campaign.items) {
    if (categoryFilter && entry.category.toLowerCase() !== categoryFilter) {
      continue;
    }
    if (periodFilter === 'latest') {
      if (
        entry.availabilityPeriod !== 'full_term' &&
        entry.availabilityPeriod !== 'march_added'
      ) {
        continue;
      }
    } else if (periodFilter === 'early') {
      if (entry.availabilityPeriod !== 'early_half') continue;
    } else if (periodFilter === 'full_term') {
      if (entry.availabilityPeriod !== 'full_term') continue;
    } else if (periodFilter === 'march_added') {
      if (entry.availabilityPeriod !== 'march_added') continue;
    }

    const product = productMap.get(entry.productId) || null;
    const baseSku = Array.isArray(product?.skus) && product.skus.length > 0 ? product.skus[0] : null;
    const isCurrentlyDiscontinued = product ? Boolean(product.isDiscontinued) : null;

    matchedItems.push({
      productId: entry.productId,
      name: product?.name || entry.productId,
      category: entry.category,
      releaseDate: product?.releaseDate || null,
      soc: product?.specs?.soc || product?.specs?.cpu || null,
      isCurrentlyDiscontinued,
      baseConfigLabel: entry.baseConfigLabel,
      representativeSkuId: baseSku?.id || null,
      historicalRegularPriceJpy: entry.historicalRegularPriceJpy,
      ...(campaign.type === 'back_to_school'
        ? {
            historicalEduPriceJpy: entry.historicalEduPriceJpy,
            eduDiscountJpy: entry.eduDiscountJpy,
          }
        : {}),
      giftCardJpy: entry.giftCardJpy,
      effectivePriceJpy: entry.effectivePriceJpy,
      ...(campaign.type === 'back_to_school'
        ? {
            totalSavingsFromRegularJpy: entry.totalSavingsFromRegularJpy,
            effectiveDiscountRatePct: entry.effectiveDiscountRatePct,
            giftReturnRateVsEduPct: entry.returnRatePct,
            availabilityPeriod: entry.availabilityPeriod,
            availabilityNote: entry.availabilityNote,
          }
        : {
            returnRatePct: entry.returnRatePct,
            specialAirTag: entry.specialAirTag,
          }),
      isCashDiscount: false,
      note: entry.note,
      compareUrl: `https://apple.azarin.me/?compare=${encodeURIComponent(entry.productId)}`,
    });
  }

  matchedItems.sort((a, b) => {
    const rateA =
      campaign.type === 'back_to_school' ? a.effectiveDiscountRatePct : a.returnRatePct;
    const rateB =
      campaign.type === 'back_to_school' ? b.effectiveDiscountRatePct : b.returnRatePct;
    const savingsA =
      campaign.type === 'back_to_school' ? a.totalSavingsFromRegularJpy : a.giftCardJpy;
    const savingsB =
      campaign.type === 'back_to_school' ? b.totalSavingsFromRegularJpy : b.giftCardJpy;

    if (sortBy === 'gift_card') {
      return (
        b.giftCardJpy - a.giftCardJpy ||
        savingsB - savingsA ||
        rateB - rateA ||
        a.effectivePriceJpy - b.effectivePriceJpy
      );
    }
    if (sortBy === 'total_savings') {
      return (
        savingsB - savingsA ||
        rateB - rateA ||
        a.effectivePriceJpy - b.effectivePriceJpy
      );
    }
    if (sortBy === 'effective_price') {
      return a.effectivePriceJpy - b.effectivePriceJpy || rateB - rateA;
    }
    // default: return_rate (for back_to_school: effectiveDiscountRatePct vs regular price)
    return (
      rateB - rateA ||
      savingsB - savingsA ||
      a.effectivePriceJpy - b.effectivePriceJpy
    );
  });

  const notableExclusions = campaign.notableExclusions
    .filter((ex) => {
      if (!categoryFilter) return true;
      if (!ex.productId) {
        return String(ex.category || '')
          .toLowerCase()
          .includes(categoryFilter);
      }
      const p = productMap.get(ex.productId);
      const cat = p?.category || ex.category || '';
      return String(cat).toLowerCase() === categoryFilter;
    })
    .map((ex) => {
      const p = ex.productId ? productMap.get(ex.productId) : null;
      return {
        id: ex.id,
        productId: ex.productId,
        name: p?.name || ex.label || ex.id,
        category: p?.category || ex.category || null,
        isCurrentlyDiscontinued: p ? Boolean(p.isDiscontinued) : null,
        reason: ex.reason,
        compareUrl: ex.productId
          ? `https://apple.azarin.me/?compare=${encodeURIComponent(ex.productId)}`
          : null,
      };
    });

  return {
    campaign: buildSaleCampaignSummary(campaign, options),
    phase: 'ended',
    categoryFilter: options.categoryFilter || '',
    periodFilter,
    sortBy,
    items: matchedItems,
    uncatalogedItems: campaign.uncatalogedItems,
    notableExclusions,
  };
}

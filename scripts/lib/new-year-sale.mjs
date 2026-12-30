/**
 * Apple Price Atlas: Appleの初売り 2027 マスターデータ ＆ 期間フェーズ判定共通モジュール
 *
 * - cloudflare:workers / Node 固有モジュール非依存の純粋 ESM
 * - フロントエンド (src/*)、Cloudflare Pages Functions (functions/api/*)、
 *   リモート MCP (scripts/lib/mcp-server.mjs)、Vite dev/preview ミドルウェア (vite.config.ts) から共通利用
 */

export const NEW_YEAR_SALE_CAMPAIGN_ID = 'apple-new-year-sale-2027';
export const NEW_YEAR_SALE_TITLE = 'Appleの初売り 2027';
export const NEW_YEAR_SALE_PATH = '/hatsuuri_2027/';

/** 日本時間（JST: +09:00）での開催開始・終了時刻 */
export const SALE_START_AT = '2027-01-02T00:00:00+09:00';
export const SALE_END_AT = '2027-01-05T23:59:59.999+09:00';
export const REBATES_PRE_ENTRY_DEADLINE_AT = '2027-01-01T23:59:59+09:00';

export const SALE_START_MS = Date.parse(SALE_START_AT);
export const SALE_END_MS = Date.parse(SALE_END_AT);

export const SPECIAL_AIRTAG_LIMIT_COUNT = 115000;
export const MAX_GIFT_CARD_JPY = 48000;

const VALID_SALE_PHASES = new Set(['preview', 'active', 'ended']);

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * URL クエリ文字列等から一時確認用のフェーズオーバーライド（?salePhase=preview|active|ended）を抽出する。
 * 無効値または未指定時は null を返す。
 */
export function parseSalePhaseOverride(searchOrValue) {
  if (!searchOrValue || typeof searchOrValue !== 'string') return null;
  const trimmed = searchOrValue.trim();
  if (!trimmed) return null;

  if (VALID_SALE_PHASES.has(trimmed.toLowerCase())) {
    return /** @type {'preview' | 'active' | 'ended'} */ (trimmed.toLowerCase());
  }

  try {
    const qStr = trimmed.startsWith('?') ? trimmed : `?${trimmed}`;
    const params = new URLSearchParams(qStr);
    const raw = (params.get('salePhase') || '').trim().toLowerCase();
    if (VALID_SALE_PHASES.has(raw)) {
      return /** @type {'preview' | 'active' | 'ended'} */ (raw);
    }
  } catch {
    /* ignore malformed query */
  }
  return null;
}

/**
 * 現在時刻（またはテスト用 nowMs / overridePhase）から日本時間基準の3段階フェーズを判定する。
 * - 'preview' : now < 2027-01-02T00:00:00+09:00
 * - 'active'  : 2027-01-02T00:00:00+09:00 <= now <= 2027-01-05T23:59:59.999+09:00
 * - 'ended'   : now > 2027-01-05T23:59:59.999+09:00
 */
export function resolveNewYearSalePhase(options = {}) {
  const override = parseSalePhaseOverride(options?.overridePhase ?? '');
  if (override) return override;

  const rawNow = options?.nowMs;
  const nowMs =
    typeof rawNow === 'number' && Number.isFinite(rawNow)
      ? rawNow
      : typeof rawNow === 'string' && rawNow.trim() !== '' && !Number.isNaN(Date.parse(rawNow))
        ? Date.parse(rawNow)
        : Date.now();

  if (nowMs < SALE_START_MS) return 'preview';
  if (nowMs <= SALE_END_MS) return 'active';
  return 'ended';
}

/**
 * 対象全33モデルのマスターデータ（public/products.json の id と完全一致）
 */
export const NEW_YEAR_SALE_ITEMS = Object.freeze([
  // iPhone（4モデル・全モデル specialAirTag: true ＝ 先着115,000名「だるま」デザイン限定AirTag進呈対象）
  Object.freeze({
    productId: 'iphone-air',
    category: 'iPhone',
    giftCardJpy: 16000,
    specialAirTag: true,
    note: null,
  }),
  Object.freeze({
    productId: 'iphone-17',
    category: 'iPhone',
    giftCardJpy: 12000,
    specialAirTag: true,
    note: null,
  }),
  Object.freeze({
    productId: 'iphone-16',
    category: 'iPhone',
    giftCardJpy: 12000,
    specialAirTag: true,
    note: null,
  }),
  Object.freeze({
    productId: 'iphone-17e',
    category: 'iPhone',
    giftCardJpy: 8000,
    specialAirTag: true,
    note: null,
  }),

  // Mac（14モデル）
  Object.freeze({
    productId: 'macbook-pro-14-inch-proled-xdr-m5-pro',
    category: 'Mac',
    giftCardJpy: 48000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-proled-xdr-m5-max',
    category: 'Mac',
    giftCardJpy: 48000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-proled-xdr-m5-pro',
    category: 'Mac',
    giftCardJpy: 48000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-proled-xdr-m5-max',
    category: 'Mac',
    giftCardJpy: 48000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-m5-pro',
    category: 'Mac',
    giftCardJpy: 48000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-16-inch-m5-max',
    category: 'Mac',
    giftCardJpy: 48000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-m5-pro',
    category: 'Mac',
    giftCardJpy: 40000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-m5-max',
    category: 'Mac',
    giftCardJpy: 40000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-pro-14-inch-m6',
    category: 'Mac',
    giftCardJpy: 32000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-air-13-inch-m5',
    category: 'Mac',
    giftCardJpy: 32000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'macbook-air-15-inch-m5',
    category: 'Mac',
    giftCardJpy: 32000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'imac-24-inch-m6-2026',
    category: 'Mac',
    giftCardJpy: 28000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'mac-mini-m6',
    category: 'Mac',
    giftCardJpy: 16000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'mac-mini-m5-pro',
    category: 'Mac',
    giftCardJpy: 16000,
    specialAirTag: false,
    note: null,
  }),

  // iPad（5モデル）
  Object.freeze({
    productId: 'ipad-pro-11-inch-m5',
    category: 'iPad',
    giftCardJpy: 20000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'ipad-pro-13-inch-m5',
    category: 'iPad',
    giftCardJpy: 20000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'ipad-air-11-inch-m4',
    category: 'iPad',
    giftCardJpy: 16000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'ipad-air-13-inch-m4',
    category: 'iPad',
    giftCardJpy: 16000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'ipad-mini-a20-pro',
    category: 'iPad',
    giftCardJpy: 12000,
    specialAirTag: false,
    note: null,
  }),

  // Apple Watch（3モデル）
  Object.freeze({
    productId: 'apple-watch-ultra-4',
    category: 'Apple Watch',
    giftCardJpy: 16000,
    specialAirTag: false,
    note: 'Hermèsモデル含む',
  }),
  Object.freeze({
    productId: 'apple-watch-series-12',
    category: 'Apple Watch',
    giftCardJpy: 8000,
    specialAirTag: false,
    note: 'Hermèsモデル含む',
  }),
  Object.freeze({
    productId: 'apple-watch-se-3',
    category: 'Apple Watch',
    giftCardJpy: 8000,
    specialAirTag: false,
    note: null,
  }),

  // AirPods（4モデル）
  Object.freeze({
    productId: 'airpods-max-2',
    category: 'AirPods',
    giftCardJpy: 12000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'airpods-pro-3',
    category: 'AirPods',
    giftCardJpy: 8000,
    specialAirTag: false,
    note: '一部限定エディション除く',
  }),
  Object.freeze({
    productId: 'airpods-5',
    category: 'AirPods',
    giftCardJpy: 4000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'airpods-5-with-wireless-charging-case',
    category: 'AirPods',
    giftCardJpy: 4000,
    specialAirTag: false,
    note: null,
  }),

  // TV & Home（2モデル）
  Object.freeze({
    productId: 'homepod-2nd-generation',
    category: 'TV & Home',
    giftCardJpy: 8000,
    specialAirTag: false,
    note: null,
  }),
  Object.freeze({
    productId: 'homepod-mini-2',
    category: 'TV & Home',
    giftCardJpy: 4000,
    specialAirTag: false,
    note: null,
  }),

  // アクセサリ（1モデル）
  Object.freeze({
    productId: 'apple-pencil-pro',
    category: 'アクセサリ',
    giftCardJpy: 4000,
    specialAirTag: false,
    note: null,
  }),
]);

export const NEW_YEAR_SALE_MAP = new Map(
  NEW_YEAR_SALE_ITEMS.map((item) => [item.productId, item]),
);

/**
 * カタログ外対象4品目（当サイト比較DBに単独製品IDを持たない初売り対象製品）
 */
export const UNCATALOGED_NEW_YEAR_SALE_ITEMS = Object.freeze([
  Object.freeze({
    id: 'beats-360',
    name: 'Beats 360',
    category: 'Beats / オーディオ',
    giftCardJpy: 12000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/accessories/all/beats',
    note: '次回以降使える Apple Gift Card 12,000円分還元',
  }),
  Object.freeze({
    id: 'powerbeats-pro-2',
    name: 'Powerbeats Pro 2',
    category: 'Beats / オーディオ',
    giftCardJpy: 8000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/accessories/all/beats',
    note: '次回以降使える Apple Gift Card 8,000円分還元',
  }),
  Object.freeze({
    id: 'beats-pill',
    name: 'Beats Pill',
    category: 'Beats / オーディオ',
    giftCardJpy: 4000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/accessories/all/beats',
    note: '次回以降使える Apple Gift Card 4,000円分還元',
  }),
  Object.freeze({
    id: 'magic-keyboard-ipad',
    name: 'iPad Pro / iPad Air 用 Magic Keyboard',
    category: 'iPadアクセサリ',
    giftCardJpy: 4000,
    appleStoreUrl: 'https://www.apple.com/jp/shop/ipad/accessories',
    note: '次回以降使える Apple Gift Card 4,000円分還元',
  }),
]);

/**
 * 間違えやすい主な初売り対象外モデル（13機種）
 */
export const NOTABLE_SALE_EXCLUSIONS = Object.freeze([
  Object.freeze({
    productId: 'iphone-18-pro',
    reason: '最新Proシリーズは初売り還元・だるまAirTagともに対象外。キャリア2年返却やEC未使用品との比較がおすすめ。',
  }),
  Object.freeze({
    productId: 'iphone-18-pro-max',
    reason: '最新Pro Maxは初売り対象外。キャリア返却プログラム・下取り追い金比較がおすすめ。',
  }),
  Object.freeze({
    productId: 'iphone-duo',
    reason: '最新フラッグシップ（iPhone Duo）は初売り対象外。',
  }),
  Object.freeze({
    productId: 'macbook-neo',
    reason: 'MacBook Neoは初売り対象外（MacBook Air M5 / MacBook Pro M6・M5系は対象）。',
  }),
  Object.freeze({
    productId: 'mac-studio-m5-max',
    reason: 'Mac Studio（M5 Max）は初売り対象外。認定整備済品の在庫状況もあわせて確認がおすすめ。',
  }),
  Object.freeze({
    productId: 'mac-studio-m5-ultra',
    reason: 'Mac Studio（M5 Ultra）は初売り対象外。',
  }),
  Object.freeze({
    productId: 'studio-display-2026',
    reason: '純正ディスプレイ製品は初売り対象外。認定整備済品・中古相場との比較がおすすめ。',
  }),
  Object.freeze({
    productId: 'studio-display-xdr',
    reason: 'Studio Display XDRは初売り対象外。',
  }),
  Object.freeze({
    productId: 'ipad-a16',
    reason: '無印 iPad (A16) は初売り対象外（iPad Air M4 / iPad mini A20 Pro / iPad Pro M5 は対象）。',
  }),
  Object.freeze({
    productId: 'apple-vision-pro-m5',
    reason: 'Apple Vision Pro は初売り対象外。',
  }),
  Object.freeze({
    productId: 'apple-tv-4k-4th-generation',
    reason: 'Apple TV 4K は初売り対象外（HomePod 第2世代・HomePod mini 2 は対象）。',
  }),
  Object.freeze({
    productId: 'apple-homeview',
    reason: 'Apple HomeView は初売り対象外。',
  }),
  Object.freeze({
    productId: 'airtag-2nd-generation',
    reason: 'AirTag単体購入は初売り還元対象外（対象iPhone 4モデル購入時の先着特典AirTagのみ）。',
  }),
]);

export const NOTABLE_SALE_EXCLUSION_IDS = Object.freeze(
  NOTABLE_SALE_EXCLUSIONS.map((e) => e.productId),
);

export const NEW_YEAR_SALE_IMPORTANT_NOTES = Object.freeze([
  Object.freeze({
    id: 'gift_card_not_cash_discount',
    title: 'その場の値引きではなく次回以降使えるギフトカード還元',
    body: '購入時の決済額はApple Store現行定価のままとなり、製品発送後に次回以降のApple製品・アクセサリ・App Store等で使える Apple Gift Card が還元されます（実質目安額 ＝ 直販定価 − 還元額）。',
  }),
  Object.freeze({
    id: 'no_edu_or_refurbished_combo',
    title: '学割ストア・Apple認定整備済品とは併用不可',
    body: '学生・教職員向けストア割引や Apple認定整備済製品には初売りギフトカード還元は適用されません。整備済品に在庫がある機種は直接価格差を比較するのがおすすめです。',
  }),
  Object.freeze({
    id: 'rakuten_rebates_pre_entry',
    title: '楽天リーベイツ併用は 1/1 23:59 までの事前エントリー＆Webブラウザ購入が必須',
    body: '楽天リーベイツ経由のポイント還元を上乗せする場合は、2027年1月1日（金）23:59までの事前エントリーが必須です。また Apple Storeアプリで決済するとポイント対象外になるため、必ずWebブラウザから購入してください。',
  }),
]);

export function isNewYearSaleProduct(productId) {
  return NEW_YEAR_SALE_MAP.has(String(productId ?? '').trim());
}

export function getNewYearSaleEntry(productId) {
  return NEW_YEAR_SALE_MAP.get(String(productId ?? '').trim()) || null;
}

export function extractSkuCurrentApplePrice(sku) {
  const carrierPrice = sku?.carriers?.apple?.currentPrice;
  if (typeof carrierPrice === 'number' && carrierPrice > 0) return carrierPrice;
  const history = Array.isArray(sku?.priceHistory) ? sku.priceHistory : [];
  const last = history.length > 0 ? history[history.length - 1] : null;
  if (typeof last?.appleStorePrice === 'number' && last.appleStorePrice > 0) {
    return last.appleStorePrice;
  }
  return null;
}

function isSkuDiscontinuedFallback(product, sku) {
  if (Boolean(product?.isDiscontinued) || Boolean(sku?.isDiscontinued)) return true;
  if (Boolean(sku?.carriers?.apple?.isDiscontinued)) return true;
  const specDisc = product?.specs?.discontinued;
  if (typeof specDisc === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(specDisc)) return true;
  const history = Array.isArray(sku?.priceHistory) ? sku.priceHistory : [];
  const last = history.length > 0 ? history[history.length - 1] : null;
  if (last && /販売終了|終売|\bdiscontinued\b/i.test(String(last.event ?? ''))) return true;
  return false;
}

/**
 * 単一現行SKUの初売り還元・実質目安オブジェクトを構築する
 */
export function buildSkuNewYearSaleInfo(productIdOrProduct, sku, phase = 'active', isDiscontinuedOverride = null) {
  const pid =
    typeof productIdOrProduct === 'string'
      ? productIdOrProduct
      : String(productIdOrProduct?.id ?? '');
  const entry = getNewYearSaleEntry(pid);
  if (!entry || !sku) return null;

  const isDisc =
    typeof isDiscontinuedOverride === 'boolean'
      ? isDiscontinuedOverride
      : typeof productIdOrProduct === 'object' && productIdOrProduct !== null
        ? isSkuDiscontinuedFallback(productIdOrProduct, sku)
        : Boolean(sku.isDiscontinued);
  if (isDisc) return null;

  const applePrice = extractSkuCurrentApplePrice(sku);
  if (applePrice == null || applePrice <= 0) return null;

  const effectivePriceJpy = Math.max(0, applePrice - entry.giftCardJpy);
  const returnRatePct = round1((entry.giftCardJpy / applePrice) * 100);

  return {
    campaignId: NEW_YEAR_SALE_CAMPAIGN_ID,
    phase,
    appleStorePriceJpy: applePrice,
    giftCardJpy: entry.giftCardJpy,
    effectivePriceJpy,
    returnRatePct,
    isCashDiscount: false,
    specialAirTag: Boolean(entry.specialAirTag),
    note: entry.note || null,
  };
}

/**
 * 製品単位の初売りサマリオブジェクト（/api/v1/products, /api/v1/products/:id, MCP 共通）を構築する
 */
export function buildProductNewYearSaleInfo(product, phase = 'active') {
  if (!product || typeof product !== 'object') return null;
  const entry = getNewYearSaleEntry(product.id);
  if (!entry) return null;

  const skus = Array.isArray(product.skus) ? product.skus : [];
  let minApplePriceJpy = null;
  for (const sku of skus) {
    if (isSkuDiscontinuedFallback(product, sku)) continue;
    const p = extractSkuCurrentApplePrice(sku);
    if (p != null && (minApplePriceJpy == null || p < minApplePriceJpy)) {
      minApplePriceJpy = p;
    }
  }
  if (minApplePriceJpy == null) {
    for (const sku of skus) {
      const p = extractSkuCurrentApplePrice(sku);
      if (p != null && (minApplePriceJpy == null || p < minApplePriceJpy)) {
        minApplePriceJpy = p;
      }
    }
  }
  if (minApplePriceJpy == null || minApplePriceJpy <= 0) return null;

  const minEffectivePriceJpy = Math.max(0, minApplePriceJpy - entry.giftCardJpy);
  const maxReturnRatePct = round1((entry.giftCardJpy / minApplePriceJpy) * 100);

  return {
    campaignId: NEW_YEAR_SALE_CAMPAIGN_ID,
    phase,
    saleStartAt: SALE_START_AT,
    saleEndAt: SALE_END_AT,
    giftCardJpy: entry.giftCardJpy,
    minAppleStorePriceJpy: minApplePriceJpy,
    minEffectivePriceJpy,
    maxReturnRatePct,
    isCashDiscount: false,
    specialAirTag: Boolean(entry.specialAirTag),
    note: entry.note || null,
  };
}

/**
 * 初売り実質目安額 vs 認定整備済品最安（実在庫） vs 中古最安 の最安ルート判定を生成する
 */
export function evaluateNewYearSaleBestOption({
  effectivePriceJpy,
  refurbishedPriceJpy = null,
  refurbishedInStock = false,
  usedPriceJpy = null,
  usedIsEstimated = false,
}) {
  const validRefurb =
    refurbishedInStock && typeof refurbishedPriceJpy === 'number' && refurbishedPriceJpy > 0
      ? refurbishedPriceJpy
      : null;
  const validUsed =
    typeof usedPriceJpy === 'number' && usedPriceJpy > 0 ? usedPriceJpy : null;

  const diffVsRefurbishedJpy =
    validRefurb != null ? effectivePriceJpy - validRefurb : null;
  const diffVsUsedJpy =
    validUsed != null ? effectivePriceJpy - validUsed : null;

  const candidates = [
    {
      route: 'new_year_sale',
      priceJpy: effectivePriceJpy,
      label: 'Appleの初売り実質目安',
    },
  ];
  if (validRefurb != null) {
    candidates.push({
      route: 'refurbished',
      priceJpy: validRefurb,
      label: 'Apple認定整備済品（在庫あり）',
    });
  }
  if (validUsed != null) {
    candidates.push({
      route: 'used',
      priceJpy: validUsed,
      label: usedIsEstimated ? '中古参考相場' : '中古・未使用品最安',
    });
  }

  candidates.sort((a, b) => a.priceJpy - b.priceJpy);
  const best = candidates[0];
  const second = candidates[1] || null;

  const fmt = (n) => `¥${Math.abs(Math.round(n)).toLocaleString('ja-JP')}`;

  let verdictBadge = '初売り実質が最安';
  if (best.route === 'new_year_sale') {
    if (second) {
      const gap = second.priceJpy - effectivePriceJpy;
      verdictBadge =
        gap > 0 ? `初売り実質が最安（他ルートより ${fmt(gap)} お得）` : '初売り実質が最安';
    } else {
      verdictBadge = '初売り実質が最安';
    }
  } else if (best.route === 'refurbished' && diffVsRefurbishedJpy != null) {
    verdictBadge = `整備済品の方が ${fmt(diffVsRefurbishedJpy)} 安い`;
  } else if (best.route === 'used' && diffVsUsedJpy != null) {
    if (validRefurb != null && diffVsRefurbishedJpy != null && diffVsRefurbishedJpy > 0) {
      verdictBadge = `整備済品の方が ${fmt(diffVsRefurbishedJpy)} 安い / 中古と ${fmt(diffVsUsedJpy)} 差`;
    } else if (diffVsUsedJpy <= 12000) {
      verdictBadge = `中古最安と ${fmt(diffVsUsedJpy)} 差（新品重視なら初売り有利）`;
    } else {
      verdictBadge = `中古最安と ${fmt(diffVsUsedJpy)} 差（中古の方が安い）`;
    }
  }

  // 初売りが代替ルート（整備済品実在庫・中古最安）に対してどれだけ有利か（正の値ほど初売りが安い）
  const bestAltPrice =
    validRefurb != null && validUsed != null
      ? Math.min(validRefurb, validUsed)
      : validRefurb ?? validUsed ?? null;
  const advantageVsAlternativeJpy =
    bestAltPrice != null ? bestAltPrice - effectivePriceJpy : 0;

  return {
    route: /** @type {'new_year_sale' | 'refurbished' | 'used'} */ (best.route),
    label: best.label,
    priceJpy: best.priceJpy,
    verdictBadge,
    diffVsRefurbishedJpy,
    diffVsUsedJpy,
    advantageVsAlternativeJpy,
  };
}

/**
 * キャンペーン共通メタ情報を返す
 */
export function buildNewYearSaleCampaignMeta(phase = 'active') {
  const statusMessage =
    phase === 'preview'
      ? '2027年1月2日（土）〜1月5日（火）開催予定。楽天リーベイツ併用は 2027年1月1日 23:59 までの事前エントリー＆Webブラウザ購入が必須です。'
      : phase === 'active'
        ? '2027年1月5日（火）23:59まで開催中。対象製品購入で最大48,000円分の Apple Gift Card 還元（iPhone対象4機種は先着115,000名にだるまAirTag進呈）。'
        : '2027年のAppleの初売り（1月2日〜1月5日）は終了しました。以下は開催時の還元内容アーカイブと、現在購入できる認定整備済品・中古最安値の比較データです。';

  return {
    id: NEW_YEAR_SALE_CAMPAIGN_ID,
    title: NEW_YEAR_SALE_TITLE,
    path: NEW_YEAR_SALE_PATH,
    phase,
    isArchived: phase === 'ended',
    saleStartAt: SALE_START_AT,
    saleEndAt: SALE_END_AT,
    rebatesPreEntryDeadlineAt: REBATES_PRE_ENTRY_DEADLINE_AT,
    maxGiftCardJpy: MAX_GIFT_CARD_JPY,
    eligibleCatalogModelCount: NEW_YEAR_SALE_ITEMS.length,
    uncatalogedEligibleCount: UNCATALOGED_NEW_YEAR_SALE_ITEMS.length,
    rewardType: 'apple_gift_card',
    isCashDiscount: false,
    specialAirTag: {
      eligibleCategory: 'iPhone',
      eligibleProductIds: ['iphone-air', 'iphone-17', 'iphone-16', 'iphone-17e'],
      limitCount: SPECIAL_AIRTAG_LIMIT_COUNT,
      design: '「だるま」デザイン限定 AirTag',
      note: '先着115,000名限定（在庫がなくなり次第終了・Apple Storeアプリ経由購入は対象外となる条件に注意）',
    },
    statusMessage,
    importantNotes: NEW_YEAR_SALE_IMPORTANT_NOTES,
  };
}

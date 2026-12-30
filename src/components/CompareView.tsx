import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Apple, Check, ChevronDown, ChevronUp, Coins, Copy, Download, ExternalLink, FileSpreadsheet,
  Gift, GraduationCap, Headphones, Info, Laptop, Link2, Minus, Scale, Search, ShoppingBag, Smartphone, Sparkles,
  Tablet, TrendingDown, TrendingUp, Trophy, Watch, X,
} from 'lucide-react';
import { toBlob, toPng } from 'html-to-image';
import {
  ApplePrice,
  appleStoreUrlForCategory,
  btnCls,
  buildCompareExcelSheets,
  buildCompareTable,
  buildShareSearchString,
  card,
  glassCls,
  primaryBtnCls,
  Toggle,
  CarrierBadge,
  carrierColor,
  carrierLabelOf,
  CARRIER_ORDER,
  CARRIER_STORE_URLS,
  carrierValue,
  CatIcon,
  CATEGORY_ORDER,
  CompactCardFxLine,
  compareProducts,
  compareSkus,
  computePerformanceScore,
  copyText,
  CurrentFxFairnessBadge,
  DEFAULT_LATEST_USD_JPY,
  DEFAULT_SHOW_FLAGS,
  DeltaBadge,
  SPEC_GROUPS,
  downloadBlob,
  downloadFile,
  downloadXlsx,
  EmptyNote,
  evaluateCurrentFxFairness,
  evaluateSpecRows,
  excelBtnCls,
  findProductByQueryToken,
  findSiblingCellularSku,
  findSiblingSkuByCaseMaterial,
  findSiblingSkuByConnectivity,
  findSiblingSkuByDisplayGlass,
  findSiblingSkuByDisplayStand,
  findSiblingSkuByWatchSize,
  findSkuByQueryToken,
  formatFxComparisonText,
  FxRatePairChip,
  getCarrierUnavailableInfo,
  getCleanCurrentShareUrl,
  getColSpecDisplayValue,
  getDisplayGlassNames,
  getDisplayGlassOptions,
  getDisplayStandNames,
  getPackOptions,
  getProductConnectivityOptions,
  getSkuDiscontinuedInfo,
  getWatchCaseMaterialOptions,
  getWatchSizeOptions,
  hasDetail,
  hasPrice,
  impliedRate,
  isProductDiscontinued,
  lastOf,
  marketRate,
  normalizeSpecForCompare,
  pricedSkus,
  ResaleBadge,
  resolveEffectiveSkuSpec,
  round1,
  secondaryActionBtnCls,
  SectionTitle,
  Segmented,
  selectCls,
  signedPct,
  signedRate,
  signedYen,
  skuPriced,
  skuStorRank,
  sortCategories,
  SPEC_ROWS,
  specText,
  taxRateAt,
  toCSV,
  toMarkdown,
  TrustedShopBadge,
  ts,
  useDark,
  yen,
  type BudgetCategoryFilter,
  type CarrierId,
  type CarrierPrice,
  type CarrierUnavailableInfo,
  type Category,
  type CompareShowFlags,
  type CompareShowKey,
  type ConnectivityType,
  type EvaluatedSpecRow,
  type Mode,
  type PerformanceScoreBreakdown,
  type PricePoint,
  type Product,
  type ReturnProgram,
  type Sel,
  type SellMode,
  type Sku,
  type SpecRowDef,
  type Specs,
  type Tab,
} from '../App';
import {
  estimateUsedMarketData,
  fetchUsedMarketPrice,
  type UsedConditionRank,
  type UsedMarketData,
  type UsedPlatformId,
  type UsedPricing,
  type UsedShopOffer,
} from '../usedPrice';
import { UsedShopOffersModal } from './UsedOffersModal';
import { toMoshimoUrl } from '../utils/moshimo';
import {
  buildSkuNewYearSaleInfo,
  isNewYearSaleProduct,
  NEW_YEAR_SALE_ITEMS,
  type NewYearSalePhase,
} from '../../scripts/lib/new-year-sale.mjs';
import {
  EDU_STORE_CATEGORIES,
  formatStoreMoney,
  localizedAppleStoreUrlForCategory,
  translateMaterialOptionText,
  translateSkuLabelText,
  translateSpecGroupTitle,
  translateSpecRowLabel,
  useStore,
  type StoreCurrency,
  type StoreLocale,
} from '../utils/storeContext';

/* ---------- 🔄 買い替え追い金（実質差額）＆スペック進化シミュレーター ---------- */
export interface TradeInEstimate {
  myProduct: Product;
  mySku: Sku;
  baseUsedPrice: number;
  isFallbackDepreciation: boolean;
  fleaYen: number;
  shopYen: number;
  tradeinYen: number;
  activeYen: number;
  sellMode: SellMode;
  sellModeLabel: string;
}

export function normalizeCustomTradeInAmount(rawCustom: number, currency: StoreCurrency): number {
  if (!Number.isFinite(rawCustom) || rawCustom < 0) return 0;
  if (currency === 'USD' && rawCustom > 10000) {
    return Math.round(rawCustom / 150 / 10) * 10 || 300;
  }
  return Math.round(rawCustom);
}

function estimateSkuUsedPriceForCurrency(
  product: Product,
  sku: Sku,
  usedData: UsedMarketData | undefined,
  currency: StoreCurrency,
): { price: number; isFallback: boolean } {
  const releaseYear = parseInt(String(product.releaseDate ?? '').slice(0, 4), 10) || 2021;
  const currentYear = Math.max(2026, new Date().getFullYear());
  const elapsedYears = Math.max(1, currentYear - releaseYear);

  if (currency === 'USD') {
    const baseUsd =
      sku.carriers.apple?.launchPrice ||
      sku.regularApplePrice ||
      sku.carriers.apple?.currentPrice ||
      sku.priceHistory[0]?.usdPrice ||
      sku.priceHistory[0]?.appleStorePrice ||
      599;

    const skuPct = sku.usedPricing?.resaleValuePercent;
    const jpyRatio =
      sku.jpyLaunchPrice &&
      sku.jpyLaunchPrice >= 5000 &&
      sku.usedPricing?.lowestPrice &&
      sku.usedPricing.lowestPrice > 0
        ? sku.usedPricing.lowestPrice / sku.jpyLaunchPrice
        : null;
    const usedDataPct = usedData?.usedPricing?.resaleValuePercent;

    let ratio = 0;
    let isFallback = false;

    if (typeof skuPct === 'number' && skuPct >= 10 && skuPct <= 95) {
      ratio = skuPct / 100;
      isFallback = Boolean(sku.usedPricing?.isEstimated);
    } else if (jpyRatio != null && jpyRatio >= 0.1 && jpyRatio <= 0.95) {
      ratio = jpyRatio;
      isFallback = Boolean(sku.usedPricing?.isEstimated);
    } else if (
      typeof usedDataPct === 'number' &&
      usedDataPct >= 10 &&
      usedDataPct <= 95 &&
      !usedData?.isEstimated
    ) {
      ratio = usedDataPct / 100;
      isFallback = false;
    } else {
      isFallback = true;
      const catFactor =
        product.category === 'iPhone'
          ? 0.84
          : product.category === 'iPad'
            ? 0.78
            : product.category === 'Mac'
              ? 0.75
              : 0.68;
      ratio = Math.min(0.88, Math.max(0.18, catFactor * Math.pow(0.84, elapsedYears)));
    }

    const estMarketUsd = Math.max(40, Math.round((baseUsd * ratio) / 10) * 10);
    return { price: estMarketUsd, isFallback };
  }

  const fromUsedData = usedData?.usedPricing?.lowestPrice;
  const fromSku = sku.usedPricing?.lowestPrice;
  if (typeof fromUsedData === 'number' && fromUsedData > 0) {
    return { price: fromUsedData, isFallback: false };
  }
  if (typeof fromSku === 'number' && fromSku > 0) {
    return { price: fromSku, isFallback: false };
  }
  const launchPrice =
    sku.carriers.apple?.launchPrice ??
    (sku.priceHistory.length ? sku.priceHistory[0].appleStorePrice : 98800);
  const fallbackJpy = Math.max(
    5000,
    Math.round((launchPrice * Math.pow(0.82, elapsedYears)) / 100) * 100,
  );
  return { price: fallbackJpy, isFallback: true };
}

function computeTradeInEstimate(
  myProduct: Product,
  mySku: Sku,
  usedData: UsedMarketData | undefined,
  sellMode: SellMode,
  customYen: number,
  locale: StoreLocale = 'ja',
  currency: StoreCurrency = 'JPY',
): TradeInEstimate {
  const isEn = locale === 'en';
  const isUsd = currency === 'USD';
  const { price: baseUsedPrice, isFallback: isFallbackDepreciation } =
    estimateSkuUsedPriceForCurrency(myProduct, mySku, usedData, currency);

  const fleaYen = isUsd
    ? Math.max(20, Math.round((baseUsedPrice * 0.82) / 5) * 5)
    : Math.round((baseUsedPrice * 0.82) / 100) * 100;
  const shopYen = isUsd
    ? Math.max(15, Math.round((baseUsedPrice * 0.68) / 5) * 5)
    : Math.round((baseUsedPrice * 0.68) / 100) * 100;
  const tradeinYen = isUsd
    ? Math.max(10, Math.round((baseUsedPrice * 0.60) / 5) * 5)
    : Math.round((baseUsedPrice * 0.60) / 100) * 100;

  const normalizedCustom = normalizeCustomTradeInAmount(customYen, currency);

  const activeYen =
    sellMode === 'flea'
      ? fleaYen
      : sellMode === 'shop'
        ? shopYen
        : sellMode === 'tradein'
          ? tradeinYen
          : normalizedCustom;

  const sellModeLabel =
    sellMode === 'flea'
      ? isEn
        ? 'Peer-to-Peer Sale (×0.82 est. net)'
        : 'フリマ出品（×0.82 手取り目安）'
      : sellMode === 'shop'
        ? isEn
          ? 'Buyback Shop (×0.68 est.)'
          : '中古ショップ買取（×0.68 目安）'
        : sellMode === 'tradein'
          ? isEn
            ? 'Apple Trade In (×0.60 est.)'
            : 'Apple Trade In（×0.60 目安）'
          : isEn
            ? 'Custom Trade-In Value'
            : '手入力査定額';

  return {
    myProduct,
    mySku,
    baseUsedPrice,
    isFallbackDepreciation,
    fleaYen,
    shopYen,
    tradeinYen,
    activeYen,
    sellMode,
    sellModeLabel,
  };
}

export interface UpgradeDiffBadgeItem {
  key: string;
  label: string;
  tone: 'emerald' | 'sky' | 'violet' | 'amber' | 'zinc';
}

/**
 * 「今の機種から何が進化する？」アップグレード差分ハイライト抽出（日英両対応）
 */
export function buildUpgradeHighlights(
  fromP: Product,
  fromSku: Sku,
  toP: Product,
  toSku: Sku,
  locale: StoreLocale = 'ja',
): UpgradeDiffBadgeItem[] {
  const isEn = locale === 'en';
  if (fromP.id === toP.id && fromSku.id === toSku.id) {
    return [
      {
        key: 'same',
        label: isEn
          ? 'Same device & capacity as your current model'
          : '現在お使いの機種・容量と同一です',
        tone: 'zinc',
      },
    ];
  }

  const badges: UpgradeDiffBadgeItem[] = [];
  const fromEffSoc = resolveEffectiveSkuSpec(fromP, fromSku, 'soc');
  const fromEffCpu = resolveEffectiveSkuSpec(fromP, fromSku, 'cpu');
  const toEffSoc = resolveEffectiveSkuSpec(toP, toSku, 'soc');
  const toEffCpu = resolveEffectiveSkuSpec(toP, toSku, 'cpu');
  const fromSocRaw = String(fromEffSoc ?? fromEffCpu ?? '').normalize('NFKC');
  const toSocRaw = String(toEffSoc ?? toEffCpu ?? '').normalize('NFKC');
  const fromSocShort = fromSocRaw.split(/\s*[/／]/)[0].split(' (')[0].trim();
  const toSocShort = toSocRaw.split(/\s*[/／]/)[0].split(' (')[0].trim();
  const fromIsDiscrete = Boolean(fromEffCpu && !fromEffSoc);
  const toIsDiscrete = Boolean(toEffCpu && !toEffSoc);

  // 1. チップ / プロセッサ世代の進化
  if (fromSocShort && toSocShort && fromSocShort !== toSocShort) {
    const aFrom = !fromIsDiscrete ? fromSocShort.match(/\bA(\d+)\b/i) : null;
    const aTo = !toIsDiscrete ? toSocShort.match(/\bA(\d+)\b/i) : null;
    const mFrom = !fromIsDiscrete ? fromSocShort.match(/\bM(\d+)\b/) : null;
    const mTo = !toIsDiscrete ? toSocShort.match(/\bM(\d+)\b/) : null;
    const sFrom = !fromIsDiscrete ? fromSocShort.match(/\bS(\d+)\b/i) : null;
    const sTo = !toIsDiscrete ? toSocShort.match(/\bS(\d+)\b/i) : null;

    if (aFrom && aTo) {
      const diff = parseInt(aTo[1], 10) - parseInt(aFrom[1], 10);
      if (diff > 0) {
        badges.push({
          key: 'soc',
          label: isEn
            ? `${fromSocShort} → ${toSocShort} (+${diff} gen leap)`
            : `${fromSocShort} → ${toSocShort}（${diff}世代進化）`,
          tone: 'sky',
        });
      } else if (diff === 0 && /Pro/i.test(toSocShort) && !/Pro/i.test(fromSocShort)) {
        badges.push({
          key: 'soc',
          label: isEn
            ? `${fromSocShort} → ${toSocShort} (Pro chip upgrade)`
            : `${fromSocShort} → ${toSocShort}（Proチップ化）`,
          tone: 'sky',
        });
      }
    } else if (mFrom && mTo) {
      const diff = parseInt(mTo[1], 10) - parseInt(mFrom[1], 10);
      if (diff > 0) {
        badges.push({
          key: 'soc',
          label: isEn
            ? `${fromSocShort} → ${toSocShort} (+${diff} gen leap)`
            : `${fromSocShort} → ${toSocShort}（${diff}世代進化）`,
          tone: 'sky',
        });
      } else if (diff === 0) {
        badges.push({
          key: 'soc',
          label:
            isEn && /Pro/i.test(toSocShort) && !/Pro|Max|Ultra/i.test(fromSocShort)
              ? `${fromSocShort} → ${toSocShort} (Pro chip upgrade)`
              : `${fromSocShort} → ${toSocShort}`,
          tone: 'sky',
        });
      }
    } else if (sFrom && sTo) {
      const diff = parseInt(sTo[1], 10) - parseInt(sFrom[1], 10);
      if (diff > 0) {
        badges.push({
          key: 'soc',
          label: isEn
            ? `${fromSocShort} → ${toSocShort} (+${diff} gen leap)`
            : `${fromSocShort} → ${toSocShort}（${diff}世代進化）`,
          tone: 'sky',
        });
      }
    } else if (fromIsDiscrete && !toIsDiscrete) {
      badges.push({
        key: 'soc',
        label: isEn
          ? `${fromSocShort} → ${toSocShort} (Apple Silicon transition)`
          : `${fromSocShort} → ${toSocShort}（Apple Silicon化）`,
        tone: 'sky',
      });
    } else if (fromIsDiscrete && toIsDiscrete) {
      badges.push({
        key: 'cpu',
        label: `CPU: ${fromSocShort} → ${toSocShort}`,
        tone: 'sky',
      });
    } else {
      badges.push({
        key: 'soc',
        label: isEn
          ? `Chip: ${fromSocShort} → ${toSocShort}`
          : `チップ: ${fromSocShort} → ${toSocShort}`,
        tone: 'sky',
      });
    }
  }

  // 2. メモリ（RAM）増量
  const fromScore = computePerformanceScore(fromP, fromSku);
  const toScore = computePerformanceScore(toP, toSku);
  if (fromScore.ramGb > 0 && toScore.ramGb > fromScore.ramGb) {
    const diffRam = toScore.ramGb - fromScore.ramGb;
    const isDouble = toScore.ramGb >= fromScore.ramGb * 2;
    badges.push({
      key: 'ram',
      label: isEn
        ? `RAM ${fromScore.ramGb}GB → ${toScore.ramGb}GB (+${diffRam}GB${isDouble ? ', doubled' : ''})`
        : `RAM ${fromScore.ramGb}GB → ${toScore.ramGb}GB（+${diffRam}GB${isDouble ? '・倍増' : '増量'}）`,
      tone: 'violet',
    });
  }

  // 3. 端子の変更 (Lightning → USB-C 等)
  const fromPorts = String(resolveEffectiveSkuSpec(fromP, fromSku, 'portSpeed', ['ports']) ?? '').normalize('NFKC');
  const toPorts = String(resolveEffectiveSkuSpec(toP, toSku, 'portSpeed', ['ports']) ?? '').normalize('NFKC');
  if (/Lightning/i.test(fromPorts) && /USB-C|Type-C|Thunderbolt/i.test(toPorts)) {
    badges.push({
      key: 'ports',
      label: isEn ? 'Lightning → USB-C' : 'Lightning → USB-C 対応',
      tone: 'emerald',
    });
  } else if (/Thunderbolt\s*3/i.test(fromPorts) && /Thunderbolt\s*[45]/i.test(toPorts)) {
    badges.push({
      key: 'ports',
      label: isEn ? `Port upgrade: ${toPorts}` : `端子進化: ${toPorts}`,
      tone: 'emerald',
    });
  }

  // 4. 画面リフレッシュレート (60Hz → 120Hz ProMotion) / ディスプレイ進化
  const fromDisp = [
    resolveEffectiveSkuSpec(fromP, fromSku, 'displaySize', ['display']),
    resolveEffectiveSkuSpec(fromP, fromSku, 'refreshRate'),
  ]
    .filter(Boolean)
    .join(' ')
    .normalize('NFKC');
  const toDisp = [
    resolveEffectiveSkuSpec(toP, toSku, 'displaySize', ['display']),
    resolveEffectiveSkuSpec(toP, toSku, 'refreshRate'),
  ]
    .filter(Boolean)
    .join(' ')
    .normalize('NFKC');
  const from120 = /120Hz|ProMotion/i.test(fromDisp);
  const to120 = /120Hz|ProMotion/i.test(toDisp);
  if (!from120 && to120) {
    badges.push({
      key: 'display',
      label: isEn ? '60Hz → 120Hz ProMotion' : '60Hz → 120Hz ProMotion対応',
      tone: 'amber',
    });
  } else if (
    /液晶|LCD|Liquid Retina HD/i.test(fromDisp) &&
    /OLED|Super Retina XDR|タンデムOLED|Tandem/i.test(toDisp)
  ) {
    badges.push({
      key: 'display',
      label: isEn ? 'LCD → OLED (XDR) display' : '液晶 → 有機EL (XDR) ディスプレイ',
      tone: 'amber',
    });
  }

  // 5. 重量の変化
  const parseGrams = (w: string | string[] | undefined): number | null => {
    const m = String(w ?? '').normalize('NFKC').match(/(\d+(?:\.\d+)?)\s*g\b/i);
    return m ? parseFloat(m[1]) : null;
  };
  const fromG = parseGrams(resolveEffectiveSkuSpec(fromP, fromSku, 'weight'));
  const toG = parseGrams(resolveEffectiveSkuSpec(toP, toSku, 'weight'));
  if (fromG != null && toG != null) {
    const diffG = Math.round(toG - fromG);
    if (diffG < 0) {
      badges.push({
        key: 'weight',
        label: isEn
          ? `${Math.round(fromG)}g → ${Math.round(toG)}g (${Math.abs(diffG)}g lighter)`
          : `${Math.round(fromG)}g → ${Math.round(toG)}g（${diffG}g 軽量化）`,
        tone: 'emerald',
      });
    } else if (diffG > 0) {
      badges.push({
        key: 'weight',
        label: isEn
          ? `${Math.round(fromG)}g → ${Math.round(toG)}g (+${diffG}g)`
          : `${Math.round(fromG)}g → ${Math.round(toG)}g（+${diffG}g）`,
        tone: 'zinc',
      });
    }
  }

  // 6. カメラ / バッテリー / 容量の進化（バッジが3個以下の場合に補完）
  if (badges.length < 4) {
    const fromCam = String(resolveEffectiveSkuSpec(fromP, fromSku, 'rearCamera', ['camera']) ?? '').normalize('NFKC');
    const toCam = String(resolveEffectiveSkuSpec(toP, toSku, 'rearCamera', ['camera']) ?? '').normalize('NFKC');
    if (!/48MP/i.test(fromCam) && /48MP/i.test(toCam)) {
      badges.push({
        key: 'camera',
        label: isEn ? '12MP → 48MP high-res camera' : '12MP → 48MP高解像度カメラ対応',
        tone: 'violet',
      });
    }
  }
  if (badges.length < 4) {
    const parseHours = (p: Product, sku: Sku): number | null => {
      const combined = [
        resolveEffectiveSkuSpec(p, sku, 'batteryLife'),
        resolveEffectiveSkuSpec(p, sku, 'battery'),
      ]
        .filter(Boolean)
        .join(' ')
        .normalize('NFKC');
      const m = combined.match(
        /最大\s*(\d+(?:\.\d+)?)\s*時間|up to\s*(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i,
      );
      const raw = m ? (m[1] ?? m[2]) : null;
      return raw ? parseFloat(raw) : null;
    };
    const fH = parseHours(fromP, fromSku);
    const tH = parseHours(toP, toSku);
    if (fH != null && tH != null && tH > fH) {
      const deltaH = round1(tH - fH);
      badges.push({
        key: 'battery',
        label: isEn
          ? `Battery: up to ${fH}h → ${tH}h (+${deltaH}h)`
          : `駆動時間 最大${fH}h → 最大${tH}h（+${deltaH}時間延長）`,
        tone: 'emerald',
      });
    }
  }
  if (badges.length < 4) {
    const fStor = skuStorRank(fromSku.label, fromSku.storage);
    const tStor = skuStorRank(toSku.label, toSku.storage);
    if (fStor > 0 && tStor > fStor) {
      badges.push({
        key: 'storage',
        label: isEn
          ? `Storage: ${fromSku.label} → ${toSku.label}`
          : `容量アップ: ${fromSku.label} → ${toSku.label}`,
        tone: 'sky',
      });
    }
  }

  return badges.slice(0, 4);
}

const computeUpgradeDiffBadges = buildUpgradeHighlights;

const TRADEIN_PRESETS = [
  { id: 'iphone-13', skuHint: '128GB', labelJa: 'iPhone 13 (128GB)', labelEn: 'iPhone 13 (128GB)' },
  { id: 'iphone-12', skuHint: '128GB', labelJa: 'iPhone 12 (128GB)', labelEn: 'iPhone 12 (128GB)' },
  { id: 'iphone-14', skuHint: '128GB', labelJa: 'iPhone 14 (128GB)', labelEn: 'iPhone 14 (128GB)' },
  { id: 'iphone-se-3rd-generation', skuHint: '128GB', labelJa: 'iPhone SE 第3世代', labelEn: 'iPhone SE (3rd gen)' },
  { id: 'iphone-15', skuHint: '128GB', labelJa: 'iPhone 15 (128GB)', labelEn: 'iPhone 15 (128GB)' },
  { id: 'macbook-air-13-inch-m2', skuHint: '256GB', labelJa: 'MacBook Air (M2)', labelEn: 'MacBook Air (M2)' },
  { id: 'mba-13-m2', skuHint: '256GB', labelJa: 'MacBook Air (M2)', labelEn: 'MacBook Air (M2)' },
  { id: 'ipad-10th-generation', skuHint: '64GB', labelJa: 'iPad (第10世代)', labelEn: 'iPad (10th gen)' },
  { id: 'ipad-10', skuHint: '64GB', labelJa: 'iPad (第10世代)', labelEn: 'iPad (10th gen)' },
  { id: 'ipad-air-11-inch-m2', skuHint: '128GB', labelJa: 'iPad Air (M2)', labelEn: 'iPad Air (M2)' },
] as const;

function TradeInSimulatorCard({
  allProducts,
  mySel,
  setMySel,
  sellMode,
  setSellMode,
  sellCustom,
  setSellCustom,
  tradeInEst,
}: {
  allProducts: Product[];
  mySel: Sel | null;
  setMySel: (s: Sel | null) => void;
  sellMode: SellMode;
  setSellMode: (m: SellMode) => void;
  sellCustom: number;
  setSellCustom: (n: number) => void;
  tradeInEst: TradeInEstimate | null;
}) {
  const { locale, currency, t, catLabel } = useStore();
  const isEn = locale === 'en';
  const isUsd = currency === 'USD';
  const [expanded, setExpanded] = useState(true);
  const sortedAll = useMemo(() => [...allProducts].sort(compareProducts), [allProducts]);
  const cats = useMemo(
    () => sortCategories(Array.from(new Set(sortedAll.map((x) => x.category)))),
    [sortedAll],
  );
  const myProduct = mySel ? sortedAll.find((p) => p.id === mySel.pid) ?? null : null;
  const mySkus = useMemo(
    () => (myProduct ? [...(pricedSkus(myProduct).length ? pricedSkus(myProduct) : myProduct.skus)].sort(compareSkus) : []),
    [myProduct],
  );

  const visiblePresets = useMemo(() => {
    const out: { id: string; skuHint: string; label: string; productId: string }[] = [];
    const seen = new Set<string>();
    for (const pr of TRADEIN_PRESETS) {
      const matchedP = findProductByQueryToken(sortedAll, pr.id);
      if (!matchedP || seen.has(matchedP.id)) continue;
      seen.add(matchedP.id);
      out.push({
        id: pr.id,
        skuHint: pr.skuHint,
        label: isEn ? pr.labelEn : pr.labelJa,
        productId: matchedP.id,
      });
      if (out.length >= 5) break;
    }
    return out;
  }, [sortedAll, isEn]);

  const applyPreset = (id: string, skuHint: string) => {
    const p = findProductByQueryToken(sortedAll, id);
    if (!p) return;
    const sku = findSkuByQueryToken(p, skuHint);
    setMySel({ pid: p.id, sid: sku.id });
  };

  const displayCustomVal = normalizeCustomTradeInAmount(sellCustom, currency);

  return (
    <div className={`${card} px-5 py-3.5 sm:px-6 sm:py-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f5f5f7] text-[#1d1d1f]">
            <Scale className="h-3.5 w-3.5" strokeWidth={1.5} />
          </span>
          <h3 className="text-xs sm:text-sm font-bold text-zinc-900">
            {t('下取り・買い替え追い金シミュレーター', 'Trade-In & Upgrade Net Cost Simulator')}
          </h3>
          {tradeInEst ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-semibold tabular-nums text-zinc-800">
              <span className="h-1.5 w-1.5 rounded-full bg-[#649274]" />
              {tradeInEst.myProduct.name} ({tradeInEst.mySku.label}){' '}
              {t('売却推計:', 'Est. Payout:')}{' '}
              <strong className="font-bold text-zinc-900">−{yen(tradeInEst.activeYen)}</strong>
            </span>
          ) : (
            <span className="hidden text-xs text-zinc-500 sm:inline">
              {t(
                '現在の機種を選ぶと実質追い金・進化点を算出',
                'Select your current device to calculate net upgrade cost & spec leaps',
              )}
            </span>
          )}
          {!expanded && visiblePresets.length > 0 && (
            <div className="hidden items-center gap-1.5 lg:inline-flex">
              {visiblePresets.slice(0, 4).map((pr) => {
                const isSelected = mySel?.pid === pr.productId;
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => applyPreset(pr.id, pr.skuHint)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      isSelected
                        ? 'bg-[#1d1d1f] text-white'
                        : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
                    }`}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {mySel && (
            <button
              type="button"
              onClick={() => setMySel(null)}
              className={secondaryActionBtnCls}
            >
              <X className="h-3.5 w-3.5" />
              <span>{t('クリア', 'Clear')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className={secondaryActionBtnCls}
          >
            <span>
              {expanded
                ? t('閉じる ▴', 'Collapse ▴')
                : mySel
                  ? t('条件を変更 ▾', 'Edit Trade-In ▾')
                  : t('機種・条件を選択 ▾', 'Select Device ▾')}
            </span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3.5 rounded-3xl bg-[#f5f5f7] p-4">
          {/* クイック選択プリセットボタン */}
          {visiblePresets.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-500">
                {t('定番の乗り換え元:', 'Popular Devices:')}
              </span>
              {visiblePresets.map((pr) => {
                const isSelected = mySel?.pid === pr.productId;
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => applyPreset(pr.id, pr.skuHint)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      isSelected
                        ? 'bg-[#1d1d1f] text-white'
                        : 'bg-white text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:bg-[#fafafa]'
                    }`}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* 機種・容量・売却ルート選択コントロール */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
            <div className="sm:col-span-7">
              <label className="mb-1 block text-xs font-medium text-zinc-500">
                {t('1. 現在使っている機種・容量', '1. Your Current Device')}
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
                <select
                  className={`${selectCls} w-full sm:col-span-5`}
                  value={mySel?.pid ?? ''}
                  aria-label={t('現在使っている機種を選択', 'Select your current device')}
                  onChange={(e) => {
                    const pid = e.target.value;
                    if (!pid) {
                      setMySel(null);
                      return;
                    }
                    const np = sortedAll.find((x) => x.id === pid);
                    if (np) {
                      const nextSkus = [...(pricedSkus(np).length ? pricedSkus(np) : np.skus)].sort(compareSkus);
                      const defaultSku = findSkuByQueryToken(np, '128GB') ?? nextSkus[0];
                      setMySel({ pid: np.id, sid: defaultSku.id });
                    }
                  }}
                >
                  <option value="">
                    {t('― 機種を選択してください（未選択） ―', '— Select your current device —')}
                  </option>
                  {cats.map((c) => (
                    <optgroup key={c} label={catLabel(c)}>
                      {sortedAll
                        .filter((x) => x.category === c)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name} ({x.releaseDate.slice(0, 4)})
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>

                <select
                  className={`${selectCls} w-full sm:col-span-2`}
                  disabled={!myProduct}
                  value={mySel?.sid ?? ''}
                  aria-label={t('現在使っている機種の容量を選択', 'Select current device capacity')}
                  onChange={(e) => {
                    if (myProduct) setMySel({ pid: myProduct.id, sid: e.target.value });
                  }}
                >
                  {!myProduct ? (
                    <option value="">—</option>
                  ) : (
                    mySkus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="sm:col-span-5">
              <label className="mb-1 block text-xs font-medium text-zinc-500">
                {t('2. 売却ルート（状態・方法）', '2. Selling Route')}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className={`${selectCls} min-w-0 flex-1`}
                  disabled={!myProduct}
                  value={sellMode}
                  aria-label={t('売却ルートを選択', 'Select selling route')}
                  onChange={(e) => {
                    const nextMode = e.target.value as SellMode;
                    setSellMode(nextMode);
                    if (nextMode === 'custom' && isUsd && sellCustom > 10000) {
                      setSellCustom(normalizeCustomTradeInAmount(sellCustom, 'USD'));
                    }
                  }}
                >
                  <option value="flea">
                    {t(
                      'フリマ出品（メルカリ等・手取り目安: 中古最安×0.82）',
                      'Peer-to-Peer Sale (×0.82 est. net)',
                    )}
                  </option>
                  <option value="shop">
                    {t(
                      '中古ショップ買取（イオシス・じゃんぱら等 A/Bランク: ×0.68）',
                      'Buyback Shop (×0.68 est.)',
                    )}
                  </option>
                  <option value="tradein">
                    {t(
                      'Apple Trade In（公式下取り目安: ×0.60）',
                      'Apple Trade In (×0.60 est.)',
                    )}
                  </option>
                  <option value="custom">
                    {t('手入力で査定額を指定', 'Custom Trade-In Value')}
                  </option>
                </select>
                {sellMode === 'custom' && (
                  <div className="inline-flex items-center gap-1">
                    <span className="text-xs font-bold text-zinc-600">{isUsd ? '$' : '¥'}</span>
                    <input
                      type="number"
                      min={0}
                      max={isUsd ? 5000 : 500000}
                      step={isUsd ? 10 : 1000}
                      placeholder={isUsd ? '300' : '42000'}
                      value={displayCustomVal}
                      onChange={(e) => setSellCustom(Math.max(0, Number(e.target.value) || 0))}
                      className={`${selectCls} w-28 tabular-nums`}
                      aria-label={t('手入力査定額', 'Custom trade-in value')}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 売却ルート別の推定金額サマリー */}
          {tradeInEst && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
                <span className="text-zinc-600">
                  {tradeInEst.myProduct.name} ({tradeInEst.mySku.label}){' '}
                  {t('中古販売相場:', 'Est. Resale Market:')}{' '}
                  <strong className="font-semibold tabular-nums text-zinc-900">
                    {yen(tradeInEst.baseUsedPrice)}
                  </strong>
                  {tradeInEst.isFallbackDepreciation && (
                    <span className="ml-1 text-xs text-zinc-400">
                      {t('(年式推計)', '(age est.)')}
                    </span>
                  )}
                </span>
                <Segmented<SellMode>
                  size="sm"
                  value={sellMode === 'custom' ? 'flea' : sellMode}
                  onChange={setSellMode}
                  ariaLabel={t('売却ルート', 'Selling route')}
                  options={[
                    {
                      value: 'flea',
                      label: (
                        <span className="tabular-nums">
                          {t('フリマ', 'Peer-to-Peer')} {yen(tradeInEst.fleaYen)}
                        </span>
                      ),
                    },
                    {
                      value: 'shop',
                      label: (
                        <span className="tabular-nums">
                          {t('ショップ', 'Buyback')} {yen(tradeInEst.shopYen)}
                        </span>
                      ),
                    },
                    {
                      value: 'tradein',
                      label: (
                        <span className="tabular-nums">
                          {t('Apple下取り', 'Apple Trade In')} {yen(tradeInEst.tradeinYen)}
                        </span>
                      ),
                    },
                  ]}
                />
              </div>
              <div className="text-xs font-bold tabular-nums text-zinc-900">
                {t('3. 適用中の下取り差引:', '3. Estimated Payout:')} −{yen(tradeInEst.activeYen)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const TradeInSimulatorBar = TradeInSimulatorCard;

/**
 * 各機種の「買い替え実質追い金」＋「スペック進化ポイント」表示（フラット・モノトーン）
 */
function TradeInCardOverlay({
  tradeInEst,
  targetProduct,
  targetSku,
  appleNewPrice,
  lowestUsedPrice,
  bestReturnCost,
  compact,
  inTable,
}: {
  tradeInEst: TradeInEstimate;
  targetProduct: Product;
  targetSku: Sku;
  appleNewPrice: number | null;
  lowestUsedPrice: number;
  bestReturnCost?: number | null;
  compact?: boolean;
  inTable?: boolean;
}) {
  const { locale, t } = useStore();
  const isEn = locale === 'en';
  const sellYen = tradeInEst.activeYen;
  const netNew = appleNewPrice != null ? appleNewPrice - sellYen : null;
  const netUsed = lowestUsedPrice - sellYen;
  const netReturn = !isEn && bestReturnCost != null ? bestReturnCost - sellYen : null;
  const diffBadges = useMemo(
    () =>
      computeUpgradeDiffBadges(
        tradeInEst.myProduct,
        tradeInEst.mySku,
        targetProduct,
        targetSku,
        locale,
      ),
    [tradeInEst.myProduct, tradeInEst.mySku, targetProduct, targetSku, locale],
  );

  return (
    <div
      className={
        inTable
          ? `rounded-2xl bg-[#f5f5f7] ${compact ? 'p-2.5' : 'p-3.5'}`
          : 'rounded-2xl bg-[#f5f5f7] p-3.5'
      }
    >
      <div className="flex items-center justify-between gap-1.5 text-xs font-semibold text-zinc-500">
        <span>
          {isEn
            ? `Net Upgrade Cost w/ ${tradeInEst.myProduct.name} (−${yen(sellYen)})`
            : `${tradeInEst.myProduct.name} (−${yen(sellYen)}) 下取り時の実質追い金`}
        </span>
      </div>

      <div className="mt-2 space-y-1 text-xs tabular-nums">
        {netNew != null && appleNewPrice != null && (
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="text-xs text-zinc-500">
              {t(`新品（${yen(appleNewPrice)}）へ:`, `To New (${yen(appleNewPrice)}):`)}
            </span>
            {netNew <= 0 ? (
              <span className="font-bold text-[#3d6b4e]">
                {isEn
                  ? `${yen(0)} net (+${yen(Math.abs(netNew))} credit)`
                  : `追い金 0円（+${yen(Math.abs(netNew))} プラス）`}
              </span>
            ) : (
              <span className="font-bold text-zinc-900">
                {t(`実質追い金 ${yen(netNew)}`, `Net Upgrade ${yen(netNew)}`)}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className="text-xs text-zinc-500">
            {t(`中古最安（${yen(lowestUsedPrice)}）へ:`, `To Est. Used (${yen(lowestUsedPrice)}):`)}
          </span>
          {netUsed <= 0 ? (
            <span className="font-bold text-[#3d6b4e]">
              {isEn
                ? `${yen(0)} net (+${yen(Math.abs(netUsed))} credit)`
                : `追い金 0円（+${yen(Math.abs(netUsed))} プラス）`}
            </span>
          ) : (
            <span className="font-bold text-zinc-900">
              {t(`実質追い金 ${yen(netUsed)}`, `Net Upgrade ${yen(netUsed)}`)}
            </span>
          )}
        </div>

        {netReturn != null && bestReturnCost != null && (
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
            <span className="text-zinc-500">
              {t(`2年返却（実質${yen(bestReturnCost)}）:`, `2-Yr Return (${yen(bestReturnCost)}):`)}
            </span>
            {netReturn <= 0 ? (
              <span className="font-semibold text-[#3d6b4e]">
                {isEn
                  ? `${yen(0)} net (+${yen(Math.abs(netReturn))})`
                  : `追い金 0円（+${yen(Math.abs(netReturn))}）`}
              </span>
            ) : (
              <span className="font-semibold text-zinc-700">
                {t(`実質追い金 ${yen(netReturn)}`, `Net Upgrade ${yen(netReturn)}`)}
              </span>
            )}
          </div>
        )}
      </div>

      {diffBadges.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5 pt-1">
          {diffBadges.map((b) => (
            <span
              key={b.key}
              className="inline-flex items-center rounded-md bg-white px-2 py-0.5 text-xs font-medium text-zinc-700"
            >
              {b.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- キャリア価格セルの補足行（トグル連動・「2年返却」に表記統一） ---------- */
function carrierSubParts(cp: CarrierPrice, mode: Mode, mnp: boolean, isEn = false): string[] {
  const parts: string[] = [];
  if (mode === 'bulk') {
    if (!mnp && cp.mnpPrice != null) parts.push(`MNP ${yen(cp.mnpPrice)}`);
    else if (mnp && cp.mnpPrice != null && cp.currentPrice !== cp.mnpPrice)
      parts.push(`${isEn ? 'Reg.' : '通常'} ${yen(cp.currentPrice)}`);
    if (cp.returnProgram)
      parts.push(`${isEn ? '2-Yr Return' : '2年返却'} ${yen(cp.returnProgram.effectiveCost)}`);
  } else {
    parts.push(`${isEn ? 'Outright' : '一括'} ${yen(cp.currentPrice)}`);
    if (cp.mnpPrice != null) parts.push(`MNP ${yen(cp.mnpPrice)}`);
  }
  return parts;
}

/* ---------- 中古最安値の1行表示（ショップ名・バッジ等は出さず、詳細はモーダルへ集約） ---------- */
function UsedOneLine({ u, loading, onOpen }: { u: UsedMarketData; loading?: boolean; onOpen: () => void }) {
  const { t } = useStore();
  const up = u.usedPricing;
  const isEstimated = Boolean(u.isEstimated || u.source === 'mock' || up.isEstimated);
  const linkCls = 'inline-flex items-center gap-0.5 text-sm font-medium text-[#0071e3] hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-[#0071e3]';
  if (isEstimated) {
    return (
      <div data-export-ignore="true" className="flex flex-wrap items-center gap-x-3 text-sm text-zinc-500">
        <span className="text-xs text-zinc-500">{t('在庫を探す:', 'Find stock:')}</span>
        <a href={toMoshimoUrl(u.rakutenSearchUrl, 'rakuten')} target="_blank" rel="noopener noreferrer sponsored" className={linkCls}>
          {t('楽天市場', 'Rakuten')} <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <a href={toMoshimoUrl(u.yahooSearchUrl, 'yahoo')} target="_blank" rel="noopener noreferrer sponsored" className={linkCls}>
          Yahoo! <ExternalLink className="h-3.5 w-3.5" />
        </a>
        {u.amazonSearchUrl && (
          <a href={toMoshimoUrl(u.amazonSearchUrl, 'amazon')} target="_blank" rel="noopener noreferrer sponsored" className={linkCls}>
            Amazon <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        <button type="button" onClick={onOpen} className={linkCls}>
          {loading ? t('取得中…', 'Loading…') : t('ショップ一覧', 'View Listings')} <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm text-zinc-600">
      <span className="tabular-nums">
        {t('中古最安', 'Lowest Used')}{' '}
        <strong className="font-semibold text-zinc-900">{formatStoreMoney(up.lowestPrice, 'JPY')}</strong>
      </span>
      <button type="button" data-export-ignore="true" onClick={onOpen} className={linkCls}>
        {t('ショップ一覧', 'View Listings')} <ExternalLink className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}


/* =====================================================================================
 * 5. タブ1: スペック＆キャリア価格 横並び比較
 * ===================================================================================== */

export type ImageExportScope = 'all' | 'cards' | 'table';

const IMAGE_EXPORT_SCOPE_LABELS: Record<ImageExportScope, string> = {
  all: 'カード＋テーブル全体',
  cards: 'サマリーカードのみ',
  table: '比較テーブルのみ',
};

/**
 * 比較中の機種名スラッグから分かりやすいPNG保存ファイル名を生成
 * 例: apple-compare-iphone-14-vs-15-vs-16.png
 */
function buildCompareImageFilename(
  cols: { p: Product; sku: Sku }[],
  scope: ImageExportScope,
): string {
  if (!cols.length) return 'apple-compare.png';
  const rawSlugs = cols.map((c) =>
    c.p.id
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, ''),
  );
  const commonPrefixes = ['iphone-', 'ipad-', 'macbook-', 'apple-watch-', 'mac-'];
  const matchedPrefix = commonPrefixes.find(
    (pref) => rawSlugs.length > 1 && rawSlugs.every((s) => s.startsWith(pref) && s.length > pref.length),
  );
  const compactSlugs = rawSlugs.map((s, idx) =>
    idx > 0 && matchedPrefix ? s.slice(matchedPrefix.length) : s,
  );
  const joined = compactSlugs.slice(0, 5).join('-vs-');
  const suffix = scope === 'cards' ? '-cards' : scope === 'table' ? '-table' : '';
  return `apple-compare-${joined}${suffix}.png`;
}

const STORE_CATEGORY_TABS: { value: string; label: string }[] = [
  { value: '', label: 'すべて' },
  { value: 'iPhone', label: 'iPhone' },
  { value: 'iPad', label: 'iPad' },
  { value: 'Mac', label: 'Mac' },
  { value: 'Apple Watch', label: 'Watch' },
  { value: 'Vision', label: 'Vision' },
  { value: 'AirPods', label: 'AirPods' },
  { value: 'TV & Home', label: 'TV & Home' },
  { value: 'アクセサリ', label: 'アクセサリ' },
];

type SubCategoryId = 'all' | 'homepod' | 'apple-tv' | 'airtag' | 'apple-pencil' | 'display';

const SUBCATEGORY_CHIPS: Record<string, { id: SubCategoryId; label: string }[]> = {
  'TV & Home': [
    { id: 'all', label: 'すべて' },
    { id: 'homepod', label: 'HomePod / スマートホーム' },
    { id: 'apple-tv', label: 'Apple TV' },
  ],
  'アクセサリ': [
    { id: 'all', label: 'すべて' },
    { id: 'airtag', label: 'AirTag' },
    { id: 'apple-pencil', label: 'Apple Pencil' },
    { id: 'display', label: '純正ディスプレイ' },
  ],
};

function matchesSubCategory(p: Product, sub: SubCategoryId): boolean {
  if (sub === 'all') return true;
  const n = p.name;
  switch (sub) {
    case 'homepod':
      return /HomePod|HomeView/i.test(n);
    case 'apple-tv':
      return /Apple\s*TV/i.test(n);
    case 'airtag':
      return /AirTag/i.test(n);
    case 'apple-pencil':
      return /Pencil/i.test(n);
    case 'display':
      return /Display/i.test(n);
    default:
      return true;
  }
}

const CATEGORY_PRESET_IDS: Record<string, string[]> = {
  iPhone: ['iphone-17', 'iphone-air', 'iphone-18-pro'],
  iPad: ['ipad-a16', 'ipad-air-11-inch-m4', 'ipad-pro-11-inch-m5'],
  Mac: ['macbook-neo', 'macbook-air-13-inch-m5', 'macbook-pro-14-inch-m6'],
  'Apple Watch': ['apple-watch-se-3', 'apple-watch-series-12', 'apple-watch-ultra-4'],
  Vision: ['apple-vision-pro', 'apple-vision-pro-m5'],
  AirPods: ['airpods-5', 'airpods-pro-3', 'airpods-max-2'],
  'TV & Home': ['homepod-mini-2', 'homepod-2nd-generation', 'apple-tv-4k-4th-generation'],
  'TV & Home:homepod': ['homepod-mini', 'homepod-mini-2', 'homepod-2nd-generation'],
  'TV & Home:apple-tv': ['apple-tv-4k-2nd-generation', 'apple-tv-4k-3rd-generation', 'apple-tv-4k-4th-generation'],
  'アクセサリ': ['apple-pencil-usb-c', 'apple-pencil-pro', 'studio-display-2026'],
  'アクセサリ:airtag': ['airtag-1st-generation', 'airtag-2nd-generation'],
  'アクセサリ:apple-pencil': ['apple-pencil-1st-generation', 'apple-pencil-usb-c', 'apple-pencil-pro'],
  'アクセサリ:display': ['studio-display-2026', 'studio-display-xdr'],
};

function shortWatchMaterialLabel(mat: string, compact = false, isEn = false): string {
  if (isEn) {
    switch (mat) {
      case 'アルミニウム':
        return compact ? 'Alum.' : 'Aluminum';
      case 'ステンレススチール':
        return compact ? 'Steel' : 'Stainless Steel';
      case 'チタニウム':
        return 'Titanium';
      case 'セラミック':
        return 'Ceramic';
      case '18Kゴールド':
        return compact ? '18K' : '18K Gold';
      default:
        return mat;
    }
  }
  if (!compact) {
    if (mat === 'ステンレススチール') return 'ステンレス';
    return mat;
  }
  switch (mat) {
    case 'アルミニウム':
      return 'アルミ';
    case 'ステンレススチール':
      return 'ステンレス';
    case 'チタニウム':
      return 'チタニウム';
    case 'セラミック':
      return 'セラミック';
    case '18Kゴールド':
      return '18K';
    default:
      return mat;
  }
}

function SkuVariantSelector({
  p,
  sku,
  onSelectSku,
  compact = false,
}: {
  p: Product;
  sku: Sku;
  onSelectSku: (sid: string) => void;
  compact?: boolean;
}) {
  const { locale, t } = useStore();
  const isEn = locale === 'en';
  const matOpts = getWatchCaseMaterialOptions(p);
  const packOpts = getPackOptions(p);
  const glassOpts = getDisplayGlassOptions(p);
  const connOpts = getProductConnectivityOptions(p, sku);

  const pillCls = (active: boolean) =>
    `rounded-full px-2.5 py-1 text-xs font-medium transition whitespace-nowrap ${
      active ? 'bg-[#1d1d1f] text-white shadow-sm' : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
    }`;

  // 1. Apple Watch: ケース素材 + サイズ + 通信方式セレクター
  if (p.category === 'Apple Watch' && matOpts.length >= 1) {
    const sizeOpts = getWatchSizeOptions(p, sku.caseMaterial);
    const curMm = sku.label.match(/(\d+mm)/i)?.[1] ?? '';
    const isSapphire = /サファイア|sapphire/i.test(sku.frontGlass ?? '');
    const crystalShort = isSapphire
      ? translateMaterialOptionText('サファイアクリスタル', locale)
      : translateMaterialOptionText('Ion-Xガラス', locale);
    return (
      <div data-export-ignore="true" className="space-y-1.5">
        {matOpts.length >= 2 ? (
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t(`${p.name} のケース素材`, `${p.name} case material`)}>
            {matOpts.map((mat) => {
              const active = sku.caseMaterial === mat;
              const matLabel = compact
                ? shortWatchMaterialLabel(mat, true, isEn)
                : isEn
                  ? translateMaterialOptionText(mat, locale)
                  : shortWatchMaterialLabel(mat, false, false);
              return (
                <button
                  key={mat}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    const next = findSiblingSkuByCaseMaterial(p, sku, mat);
                    if (next) onSelectSku(next.id);
                  }}
                  className={pillCls(active)}
                >
                  {matLabel}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="inline-flex items-center rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-medium text-[#424245]">
            {isEn
              ? `Standard ${translateMaterialOptionText(sku.caseMaterial ?? '', locale)} case`
              : `${sku.caseMaterial}ケース標準`}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {sizeOpts.length >= 2 && (
            <div className="inline-flex rounded-full bg-[#f5f5f7] p-0.5" role="radiogroup" aria-label={t(`${p.name} のサイズ`, `${p.name} case size`)}>
              {sizeOpts.map((sz) => {
                const active = curMm === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      const next = findSiblingSkuByWatchSize(p, sku, sz);
                      if (next) onSelectSku(next.id);
                    }}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums transition ${
                      active ? 'bg-white text-[#1d1d1f] shadow-sm' : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          )}
          {connOpts.length >= 2 ? (
            <div className="inline-flex rounded-full bg-[#f5f5f7] p-0.5" role="radiogroup" aria-label={t(`${p.name} の通信方式`, `${p.name} connectivity`)}>
              {connOpts.map((conn) => {
                const active = sku.connectivity === conn;
                return (
                  <button
                    key={conn}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      const next = findSiblingSkuByConnectivity(p, sku, conn);
                      if (next) onSelectSku(next.id);
                    }}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                      active ? 'bg-white text-[#1d1d1f] shadow-sm' : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {conn === 'GPS + Cellular' && compact ? 'Cellular' : conn}
                  </button>
                );
              })}
            </div>
          ) : sku.connectivity && sku.connectivity !== '-' ? (
            <span className="rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-medium text-[#6e6e73]">
              {sku.connectivity}
            </span>
          ) : null}
        </div>
        <div className="text-[11px] text-[#6e6e73]">
          {crystalShort}
          {sku.weight ? (isEn ? ` · Case weight ${sku.weight}` : ` ・ ケース重量 ${sku.weight}`) : ''}
        </div>
      </div>
    );
  }

  // 2. AirTag 等: パック数セレクター（1個入り / 4個入り）
  if (packOpts.length >= 2) {
    return (
      <div data-export-ignore="true" className="inline-flex flex-wrap gap-1" role="radiogroup" aria-label={t(`${p.name} の入り数`, `${p.name} pack quantity`)}>
        {packOpts.map((k) => (
          <button
            key={k.id}
            type="button"
            role="radio"
            aria-checked={k.id === sku.id}
            onClick={() => onSelectSku(k.id)}
            className={pillCls(k.id === sku.id)}
          >
            {translateSkuLabelText(k.label, locale)}
          </button>
        ))}
      </div>
    );
  }

  // 3. 純正ディスプレイ: 標準ガラス / Nano-textureガラス（＋スタンド・VESAマウント仕様）
  if (glassOpts.length >= 2) {
    const glassNames = getDisplayGlassNames(p);
    const standNames = getDisplayStandNames(p, sku.glassType);
    if (standNames.length >= 2) {
      const shortStand = (st: string) => {
        if (isEn) {
          if (/高さ|height/i.test(st)) return compact ? 'Tilt & Height' : translateMaterialOptionText(st, locale);
          if (/VESA/i.test(st)) return compact ? 'VESA' : translateMaterialOptionText(st, locale);
          if (/傾き|tilt/i.test(st)) return compact ? 'Tilt' : translateMaterialOptionText(st, locale);
          return translateMaterialOptionText(st, locale);
        }
        if (/高さ/.test(st)) return compact ? '高さ調整' : '傾き・高さ調整';
        if (/VESA/i.test(st)) return 'VESA';
        if (/傾き/.test(st)) return compact ? '傾き調整' : '傾き調整スタンド';
        return st;
      };
      const effWeight = resolveEffectiveSkuSpec(p, sku, 'weight');
      return (
        <div data-export-ignore="true" className="space-y-1.5">
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t(`${p.name} のガラス仕様`, `${p.name} glass option`)}>
            {glassNames.map((g) => {
              const active = sku.glassType === g;
              const translatedGlass = translateMaterialOptionText(g, locale);
              return (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    const next = findSiblingSkuByDisplayGlass(p, sku, g);
                    if (next) onSelectSku(next.id);
                  }}
                  className={pillCls(active)}
                >
                  {compact && /Nano-texture/i.test(g) ? 'Nano-texture' : translatedGlass}
                </button>
              );
            })}
          </div>
          <div className="inline-flex flex-wrap rounded-full bg-[#f5f5f7] p-0.5" role="radiogroup" aria-label={t(`${p.name} のスタンド仕様`, `${p.name} stand / mount option`)}>
            {standNames.map((st) => {
              const active = sku.standType === st;
              return (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    const next = findSiblingSkuByDisplayStand(p, sku, st);
                    if (next) onSelectSku(next.id);
                  }}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                    active ? 'bg-white text-[#1d1d1f] shadow-sm' : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {shortStand(st)}
                </button>
              );
            })}
          </div>
          {effWeight && (
            <div className="text-[11px] text-[#6e6e73]">
              {t(`本体重量 ${String(effWeight)}`, `Weight ${String(effWeight)}`)}
            </div>
          )}
        </div>
      );
    }
    return (
      <div data-export-ignore="true" className="inline-flex flex-wrap gap-1" role="radiogroup" aria-label={t(`${p.name} のガラス仕様`, `${p.name} glass option`)}>
        {glassOpts.map((k) => {
          const gLabel = k.glassType
            ? translateMaterialOptionText(k.glassType, locale)
            : translateSkuLabelText(k.label, locale);
          return (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={k.id === sku.id}
              onClick={() => onSelectSku(k.id)}
              className={pillCls(k.id === sku.id)}
            >
              {compact && /Nano-texture/i.test(gLabel) ? 'Nano-texture' : gLabel}
            </button>
          );
        })}
      </div>
    );
  }

  // 4. Apple TV 4K (第3世代/第4世代): Wi-Fiモデル / Wi-Fi + Ethernetモデル
  if (p.category === 'TV & Home' && connOpts.length >= 2) {
    const skusSorted = [...p.skus].sort(compareSkus);
    return (
      <div data-export-ignore="true" className="inline-flex flex-wrap gap-1" role="radiogroup" aria-label={t(`${p.name} の通信・容量モデル`, `${p.name} connectivity & storage`)}>
        {skusSorted.map((k) => {
          const shortLabel = compact
            ? (k.connectivity === 'Wi-Fi + Ethernet' ? `Ethernet (${k.storage})` : `Wi-Fi (${k.storage})`)
            : translateSkuLabelText(k.label, locale);
          return (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={k.id === sku.id}
              onClick={() => onSelectSku(k.id)}
              className={pillCls(k.id === sku.id)}
            >
              {shortLabel}
            </button>
          );
        })}
      </div>
    );
  }

  // 5. 単一SKU機種（Apple Pencil / HomePod 等）
  if (p.skus.length <= 1) {
    return (
      <span className="inline-flex items-center rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-medium text-[#6e6e73]">
        {translateSkuLabelText(sku.label, locale)}
      </span>
    );
  }

  // 6. iPhone / iPad / Mac / Vision 等: 標準プルダウン
  return (
    <select
      data-export-ignore="true"
      className={`${selectCls} shrink-0 !rounded-full !px-3 !py-1.5 !text-xs`}
      value={sku.id}
      aria-label={t(`${p.name} の容量・通信方式`, `${p.name} storage & connectivity`)}
      onChange={(e) => onSelectSku(e.target.value)}
    >
      {[...p.skus].sort(compareSkus).map((k) => (
        <option key={k.id} value={k.id}>
          {translateSkuLabelText(k.label, locale)}
        </option>
      ))}
    </select>
  );
}

function formatCurrentYearMonthLabel(locale: StoreLocale = 'ja'): string {
  const now = new Date();
  if (locale === 'en') {
    return now.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
  return `${now.getFullYear()}年${now.getMonth() + 1}月時点`;
}

export const CompareView = React.memo(function CompareView({
  products,
  all,
  sels,
  setSels,
  mode,
  setMode,
  mnp,
  setMnp,
  mySel,
  setMySel,
  sellMode,
  setSellMode,
  sellCustom,
  setSellCustom,
  showFlags,
  setShowFlags,
  diffOnly,
  setDiffOnly,
  specExpanded,
  setSpecExpanded,
  toast,
  onOpenBudgetTab,
  salePhase,
  onOpenNewYearSale,
}: {
  products: Product[];
  all: Product[];
  sels: Sel[];
  setSels: (s: Sel[]) => void;
  mode: Mode;
  setMode: (m: Mode) => void;
  mnp: boolean;
  setMnp: (b: boolean) => void;
  mySel: Sel | null;
  setMySel: (s: Sel | null) => void;
  sellMode: SellMode;
  setSellMode: (m: SellMode) => void;
  sellCustom: number;
  setSellCustom: (n: number) => void;
  showFlags: CompareShowFlags;
  setShowFlags: React.Dispatch<React.SetStateAction<CompareShowFlags>>;
  diffOnly: boolean;
  setDiffOnly: React.Dispatch<React.SetStateAction<boolean>>;
  specExpanded: boolean;
  setSpecExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  toast: (m: string) => void;
  onOpenBudgetTab?: () => void;
  salePhase?: NewYearSalePhase;
  onOpenNewYearSale?: () => void;
}) {
  const dark = useDark();
  const { locale, currency, isEdu, setIsEdu, t, catLabel } = useStore();
  const isEn = locale === 'en';
  const activeCarrierOrder = useMemo<CarrierId[]>(
    () => (isEn ? ['apple'] : CARRIER_ORDER),
    [isEn],
  );
  const visibleCategoryTabs = useMemo(() => {
    const base = isEdu
      ? STORE_CATEGORY_TABS.filter(
          (tabItem) => !tabItem.value || (EDU_STORE_CATEGORIES as readonly string[]).includes(tabItem.value),
        )
      : STORE_CATEGORY_TABS;
    return base.map((item) => ({
      value: item.value,
      label: !item.value
        ? t('すべて', 'All')
        : item.value === 'Apple Watch'
          ? 'Watch'
          : catLabel(item.value),
    }));
  }, [isEdu, t, catLabel]);

  const showSaleUI = !isEdu && !isEn && salePhase != null && salePhase !== 'ended';
  const [hatsuuriOnly, setHatsuuriOnly] = useState(false);
  const hatsuuriFilterActive = showSaleUI && hatsuuriOnly;
  const cols = sels.filter((s) => all.some((x) => x.id === s.pid)).map((s) => { const p = all.find((x) => x.id === s.pid)!; return { sel: s, p, sku: p.skus.find((k) => k.id === s.sid) ?? p.skus[0] }; });
  const myProduct = useMemo(() => (mySel ? all.find((x) => x.id === mySel.pid) ?? null : null), [all, mySel]);
  const mySku = useMemo(
    () => (myProduct ? myProduct.skus.find((k) => k.id === mySel?.sid) ?? myProduct.skus[0] ?? null : null),
    [myProduct, mySel],
  );
  const [adding, setAdding] = useState('');
  const [q, setQ] = useState('');
  const [catF, setCatF] = useState('');
  const [subCatF, setSubCatF] = useState<SubCategoryId>('all');
  const [usedMap, setUsedMap] = useState<Record<string, UsedMarketData>>({});
  const [activeShopModal, setActiveShopModal] = useState<{ p: Product; sku: Sku } | null>(null);
  const [loadingModalKey, setLoadingModalKey] = useState<string | null>(null);
  const liveFetchedModalKeysRef = useRef<Set<string>>(new Set());
  const [urlCopied, setUrlCopied] = useState(false);
  const urlCopyTimer = useRef<number>();
  const [imageScope, setImageScope] = useState<ImageExportScope>('all');
  const [exportingKind, setExportingKind] = useState<'download' | 'copy' | null>(null);
  const [activeExportScope, setActiveExportScope] = useState<ImageExportScope | null>(null);
  const [imageCopied, setImageCopied] = useState(false);
  const imageCopyTimer = useRef<number>();
  const captureRootRef = useRef<HTMLDivElement>(null);
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const tableElRef = useRef<HTMLTableElement>(null);
  const isExporting = activeExportScope !== null;

  const triggerLiveOffersFetch = (p: Product, sku: Sku, force = false) => {
    const key = `${p.id}__${sku.id}`;
    if (!force && liveFetchedModalKeysRef.current.has(key)) return;
    liveFetchedModalKeysRef.current.add(key);
    setLoadingModalKey(key);
    fetchUsedMarketPrice(p, sku, { forceRefresh: true })
      .then((data) => {
        setUsedMap((prev) => ({ ...prev, [key]: data }));
      })
      .finally(() => {
        setLoadingModalKey((prev) => (prev === key ? null : prev));
      });
  };

  const openShopComparisonModal = (p: Product, sku: Sku) => {
    setActiveShopModal({ p, sku });
    // モーダルを開くたびに /api/used-price（エッジキャッシュ10分）からリアルタイム出品リストを取得
    triggerLiveOffersFetch(p, sku, true);
  };

  // 学割モードへ切り替わった際、学割対象外のカテゴリやAirTagサブカテゴリが選択中ならリセット
  useEffect(() => {
    if (isEdu && catF && !(EDU_STORE_CATEGORIES as readonly string[]).includes(catF)) {
      setCatF('');
      setSubCatF('all');
    } else if (isEdu && subCatF === 'airtag') {
      setSubCatF('all');
    }
  }, [isEdu, catF, subCatF]);

  // 全カテゴリ・全項目を最初から展開表示。全機種で値が無い行は自動非表示、差分ONの時は差分行のみ残し、空のカテゴリ見出しも非表示
  const allSpecSections = useMemo(
    () =>
      SPEC_GROUPS.map((g) => ({
        id: g.id,
        title: translateSpecGroupTitle(g.id, g.title, locale),
        rows: evaluateSpecRows(cols, g.rows)
          .filter((r) => !r.allEmpty)
          .map((r) => ({
            ...r,
            values: r.values.map((v) => translateMaterialOptionText(v, locale)),
            row: { ...r.row, label: translateSpecRowLabel(r.row.key, r.row.label, locale) },
          })),
      })),
    [cols, locale],
  );
  const specSections = useMemo(
    () =>
      allSpecSections
        .map((sec) => ({ ...sec, rows: diffOnly ? sec.rows.filter((r) => r.hasDiff) : sec.rows }))
        .filter((sec) => sec.rows.length > 0),
    [allSpecSections, diffOnly],
  );
  const totalDiffSpecCount = useMemo(
    () => allSpecSections.reduce((n, sec) => n + sec.rows.filter((r) => r.hasDiff).length, 0),
    [allSpecSections],
  );

  const isSimpleView =
    !showFlags.tradein && !diffOnly;
  const isFullDetailView =
    showFlags.tradein;
  const toggleShowFlag = (key: CompareShowKey) => {
    setShowFlags((prev) => ({ ...prev, [key]: !prev[key] }));
  };
  const applySimpleView = () => {
    setDiffOnly(false);
    setSpecExpanded(false);
    setShowFlags({ ...DEFAULT_SHOW_FLAGS });
  };
  const applyFullDetailView = () => {
    setSpecExpanded(true);
    setShowFlags({ tradein: true });
  };
  const available = useMemo(
    () => products.filter((p) => !sels.some((s) => s.pid === p.id)).sort(compareProducts),
    [products, sels],
  );
  const allCats = useMemo(() => sortCategories(Array.from(new Set(products.map((x) => x.category)))), [products]);
  const matched = useMemo(
    () =>
      available
        .filter(
          (p) =>
            (!hatsuuriFilterActive || isNewYearSaleProduct(p.id)) &&
            (!catF || p.category === catF) &&
            matchesSubCategory(p, subCatF) &&
            (!q.trim() ||
              p.name.toLowerCase().includes(q.trim().toLowerCase()) ||
              String(p.specs.identifier ?? '')
                .toLowerCase()
                .includes(q.trim().toLowerCase()) ||
              String(p.specs.partNumbers ?? '')
                .toLowerCase()
                .includes(q.trim().toLowerCase()) ||
              p.skus.some((s) =>
                (s.partNumbers ?? []).some((pn) => pn.toLowerCase().includes(q.trim().toLowerCase())),
              )),
        )
        .sort(compareProducts),
    [available, hatsuuriFilterActive, catF, subCatF, q],
  );

  // 選択中の各機種・容量（＋下取り対象機種）に対して楽天市場API（未設定時は推定フォールバック）から中古・未使用品最安値を取得（英語USDモード時は日本中古通信をスキップ）
  const myKey = myProduct && mySku ? `${myProduct.id}__${mySku.id}` : '';
  const colsKey = `${cols.map((c) => `${c.p.id}__${c.sku.id}`).join('|')}||${myKey}`;
  useEffect(() => {
    if (isEn) return;
    let cancelled = false;
    const targets: { p: Product; sku: Sku }[] = cols.map((c) => ({ p: c.p, sku: c.sku }));
    if (myProduct && mySku) {
      targets.push({ p: myProduct, sku: mySku });
    }
    targets.forEach((t) => {
      const k = `${t.p.id}__${t.sku.id}`;
      fetchUsedMarketPrice(t.p, t.sku).then((data) => {
        if (!cancelled) {
          setUsedMap((prev) => (prev[k] === data ? prev : { ...prev, [k]: data }));
        }
      });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colsKey]);

  const getUsedData = (c: (typeof cols)[number]): UsedMarketData =>
    usedMap[`${c.p.id}__${c.sku.id}`] ?? estimateUsedMarketData(c.p, c.sku);

  const tradeInEst = useMemo<TradeInEstimate | null>(() => {
    if (!myProduct || !mySku) return null;
    const k = `${myProduct.id}__${mySku.id}`;
    const uData = usedMap[k] ?? estimateUsedMarketData(myProduct, mySku);
    return computeTradeInEstimate(myProduct, mySku, uData, sellMode, sellCustom, locale, currency);
  }, [myProduct, mySku, usedMap, sellMode, sellCustom, locale, currency]);

  const getCardTradeInProps = (c: (typeof cols)[number], usedInfo?: UsedMarketData) => {
    const rawApplePrice =
      c.sku.carriers.apple?.currentPrice ??
      (c.sku.priceHistory.length ? lastOf(c.sku.priceHistory).appleStorePrice : null);
    const appleNewPrice = !isProductDiscontinued(c.p, c.sku) ? rawApplePrice : null;
    const bestReturnCost = isEn
      ? null
      : (['docomo', 'au', 'softbank', 'rakuten'] as CarrierId[])
          .map((cid) => {
            const cp = c.sku.carriers[cid];
            if (!cp?.returnProgram) return null;
            return carrierValue(cp, 'return', mnp) ?? cp.returnProgram.effectiveCost;
          })
          .filter((v): v is number => v != null)
          .sort((a, b) => a - b)[0] ?? null;
    const u = usedInfo ?? getUsedData(c);
    const targetUsedPrice =
      currency === 'USD'
        ? estimateSkuUsedPriceForCurrency(c.p, c.sku, u, 'USD').price
        : u.usedPricing.lowestPrice;
    return { appleNewPrice, bestReturnCost, targetUsedPrice };
  };

  const doCopy = async (kind: 'md' | 'csv') => {
    if (!cols.length) return;
    const rows = buildCompareTable(all, cols.map((c) => c.sel), mode, mnp, usedMap);
    const ok = await copyText(kind === 'md' ? toMarkdown(rows) : toCSV(rows));
    toast(
      ok
        ? t(
            `${kind === 'md' ? 'Markdown' : 'CSV'} をコピーしました`,
            `Copied ${kind === 'md' ? 'Markdown' : 'CSV'} to clipboard`,
          )
        : t('コピーに失敗しました', 'Failed to copy'),
    );
  };

  const doExportExcel = () => {
    if (!cols.length) return;
    const today = new Date().toISOString().slice(0, 10);
    downloadXlsx(`apple-compare-${today}.xlsx`, buildCompareExcelSheets(all, cols.map((c) => c.sel), mode, mnp));
    toast(
      t(
        `選択中の${cols.length}機種をExcelでダウンロードしました`,
        `Downloaded Excel comparison (${cols.length} models)`,
      ),
    );
  };

  const doCopyShareUrl = async () => {
    const shareUrl = getCleanCurrentShareUrl();
    const ok = await copyText(shareUrl);
    if (ok) {
      setUrlCopied(true);
      window.clearTimeout(urlCopyTimer.current);
      urlCopyTimer.current = window.setTimeout(() => setUrlCopied(false), 2000);
      toast(t('比較URLをクリップボードにコピーしました', 'Copied share URL to clipboard'));
    } else {
      toast(t('URLのコピーに失敗しました', 'Failed to copy share URL'));
    }
  };

  /**
   * 比較カード＆テーブルを高解像度PNG (pixelRatio: 2) でレンダリングする共通関数
   * - data-export-ignore="true" 要素の除外
   * - 横スクロール切れ防止のためテーブル全体幅に一時拡張
   * - ダーク時 #09090b / ライト時 #ffffff で背景塗りつぶし
   */
  const renderComparisonToImage = async (
    scope: ImageExportScope,
    outputType: 'png' | 'blob',
  ): Promise<{ dataUrl?: string; blob?: Blob }> => {
    setActiveExportScope(scope);
    // Reactの状態反映とDOMレイアウト確定を待つ
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const rootEl = captureRootRef.current;
    if (!rootEl) {
      setActiveExportScope(null);
      throw new Error(t('キャプチャ対象要素が見つかりません', 'Capture target element not found'));
    }
    const bgColor = dark ? '#16171a' : '#f5f5f7';
    const prevWidth = rootEl.style.width;
    const prevMaxWidth = rootEl.style.maxWidth;
    const prevOverflow = rootEl.style.overflow;
    const prevBg = rootEl.style.backgroundColor;

    try {
      if (tableWrapRef.current) {
        tableWrapRef.current.scrollLeft = 0;
      }
      const tableScrollW =
        scope !== 'cards' && tableElRef.current ? tableElRef.current.scrollWidth + 56 : 0;
      const minSlideW =
        scope === 'cards'
          ? Math.max(880, Math.min(1440, cols.length * 300 + 64))
          : Math.max(920, Math.min(1680, cols.length * 260 + 220));
      const targetWidth = Math.ceil(Math.max(rootEl.scrollWidth, tableScrollW, minSlideW));

      rootEl.style.width = `${targetWidth}px`;
      rootEl.style.maxWidth = 'none';
      rootEl.style.overflow = 'visible';
      rootEl.style.backgroundColor = bgColor;

      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      const targetHeight = Math.ceil(
        Math.max(rootEl.getBoundingClientRect().height, rootEl.scrollHeight),
      );

      const exportOptions = {
        pixelRatio: 2,
        backgroundColor: bgColor,
        skipFonts: true,
        fontEmbedCSS: '',
        cacheBust: true,
        width: targetWidth,
        height: targetHeight,
        style: {
          width: `${targetWidth}px`,
          height: `${targetHeight}px`,
          maxWidth: 'none',
          overflow: 'visible',
          backgroundColor: bgColor,
        },
        filter: (domNode: HTMLElement) => {
          if (domNode instanceof HTMLElement && domNode.dataset?.exportIgnore === 'true') {
            return false;
          }
          return true;
        },
      };

      if (outputType === 'png') {
        const dataUrl = await toPng(rootEl, exportOptions);
        return { dataUrl };
      } else {
        const blob = await toBlob(rootEl, exportOptions);
        if (!blob) throw new Error(t('PNG Blob の生成に失敗しました', 'Failed to generate PNG blob'));
        return { blob };
      }
    } finally {
      rootEl.style.width = prevWidth;
      rootEl.style.maxWidth = prevMaxWidth;
      rootEl.style.overflow = prevOverflow;
      rootEl.style.backgroundColor = prevBg;
      setActiveExportScope(null);
    }
  };

  const doDownloadImage = async (overrideScope?: ImageExportScope) => {
    if (!cols.length || exportingKind) return;
    const scope = overrideScope ?? imageScope;
    setExportingKind('download');
    try {
      const { dataUrl } = await renderComparisonToImage(scope, 'png');
      if (!dataUrl) throw new Error(t('画像データの生成に失敗しました', 'Failed to generate image data'));
      const filename = buildCompareImageFilename(cols, scope);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast(t(`PNG画像を保存しました (${filename})`, `Saved PNG image (${filename})`));
    } catch {
      toast(t('画像の保存に失敗しました', 'Failed to save PNG image'));
    } finally {
      setExportingKind(null);
    }
  };

  const doCopyImage = async () => {
    if (!cols.length || exportingKind) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard?.write ||
      typeof ClipboardItem === 'undefined'
    ) {
      toast(
        t(
          'お使いのブラウザは画像のクリップボードコピーに対応していません。「画像を保存」をご利用ください',
          'Clipboard image copy is not supported in this browser. Please use "Save PNG" instead.',
        ),
      );
      return;
    }
    setExportingKind('copy');
    try {
      const { blob } = await renderComparisonToImage(imageScope, 'blob');
      if (!blob) throw new Error('Failed to generate PNG blob');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setImageCopied(true);
      window.clearTimeout(imageCopyTimer.current);
      imageCopyTimer.current = window.setTimeout(() => setImageCopied(false), 2000);
      toast(
        t(
          '比較画像をクリップボードにコピーしました（Xやスライドへそのままペースト可能）',
          'Copied comparison image to clipboard (ready to paste into X or slides)',
        ),
      );
    } catch {
      toast(
        t(
          '画像のコピーに失敗しました。「画像を保存」をお試しください',
          'Failed to copy image. Please try "Save PNG" instead.',
        ),
      );
    } finally {
      setExportingKind(null);
    }
  };

  const shareTweetText = useMemo(() => {
    if (isEn) {
      const names = cols.length ? cols.map((c) => c.p.name).join(' vs ') : 'Apple Devices';
      if (showFlags.tradein && tradeInEst) {
        return `Upgrading from ${tradeInEst.myProduct.name} (${tradeInEst.mySku.label}) to ${names} — Net Upgrade Cost & Specs | Apple Price Atlas`;
      }
      return `${names} — Specs & U.S. Price Comparison | Apple Price Atlas`;
    }
    const names = cols.length ? cols.map((c) => c.p.name).join(' / ') : 'Apple製品';
    if (showFlags.tradein && tradeInEst) {
      return `${tradeInEst.myProduct.name} (${tradeInEst.mySku.label}) から ${names} への買い替え追い金・スペック比較 | Apple Price Atlas`;
    }
    return `${names} の価格・スペック比較 | Apple Price Atlas`;
  }, [cols, showFlags.tradein, tradeInEst, isEn]);

  const xPostIntentUrl = useMemo(() => {
    const base =
      typeof window !== 'undefined'
        ? `${window.location.origin}/`
        : '';
    const search = buildShareSearchString(
      all,
      sels,
      mode,
      mnp,
      'compare',
      80000,
      'all',
      mySel,
      sellMode,
      sellCustom,
      showFlags,
      diffOnly,
      specExpanded,
    );
    const url = `${base}${search}`;
    return `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareTweetText)}&url=${encodeURIComponent(url)}`;
  }, [all, sels, mode, mnp, mySel, sellMode, sellCustom, showFlags, diffOnly, specExpanded, shareTweetText]);

  const cheapest = (c: (typeof cols)[number]) => {
    const vals = activeCarrierOrder.map((id) => ({ id, v: carrierValue(c.sku.carriers[id], mode, mnp) })).filter((x): x is { id: CarrierId; v: number } => x.v != null);
    if (!vals.length) return { min: null as number | null, ids: [] as CarrierId[] };
    const min = Math.min(...vals.map((x) => x.v));
    return { min, ids: vals.filter((x) => x.v === min).map((x) => x.id) };
  };

  /* ---------------- スマホ: 2列ピタッと比較（表示する2機種のスロット） ---------------- */
  const [mobilePair, setMobilePair] = useState<[number, number]>([0, 1]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const pairIdx = useMemo<number[]>(() => {
    const n = cols.length;
    if (n === 0) return [];
    if (n === 1) return [0];
    const a = Math.min(mobilePair[0], n - 1);
    let b = Math.min(mobilePair[1], n - 1);
    if (a === b) b = a === 0 ? 1 : 0;
    return [a, b];
  }, [cols.length, mobilePair]);
  const mCols = pairIdx.map((i) => cols[i]);

  const mobileSpecSections = useMemo(
    () =>
      SPEC_GROUPS.map((g) => {
        const rows = evaluateSpecRows(mCols, g.rows)
          .filter((r) => !r.allEmpty)
          .map((r) => ({
            ...r,
            values: r.values.map((v) => translateMaterialOptionText(v, locale)),
            row: { ...r.row, label: translateSpecRowLabel(r.row.key, r.row.label, locale) },
          }));
        return {
          id: g.id,
          title: translateSpecGroupTitle(g.id, g.title, locale),
          rows: diffOnly ? rows.filter((r) => r.hasDiff) : rows,
        };
      }).filter((sec) => sec.rows.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mCols.map((c) => `${c.p.id}__${c.sku.id}`).join('|'), diffOnly, locale],
  );
  const mobileDiffCount = useMemo(
    () =>
      SPEC_GROUPS.reduce(
        (n, g) => n + evaluateSpecRows(mCols, g.rows).filter((r) => !r.allEmpty && r.hasDiff).length,
        0,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mCols.map((c) => `${c.p.id}__${c.sku.id}`).join('|')],
  );

  const sortedAllProducts = useMemo(() => [...all].sort(compareProducts), [all]);
  const allProductCats = useMemo(
    () => sortCategories(Array.from(new Set(sortedAllProducts.map((x) => x.category)))),
    [sortedAllProducts],
  );
  const defaultSkuIdOf = (p: Product) => [...(pricedSkus(p).length ? pricedSkus(p) : p.skus)].sort(compareSkus)[0].id;

  /** スマホ列の機種変更: 比較リスト内の機種ならその列に表示、それ以外は該当スロットの機種を置き換え */
  const changeMobileSlotProduct = (slot: number, pid: string) => {
    const existing = cols.findIndex((c) => c.p.id === pid);
    const curIdx = pairIdx[slot];
    if (existing >= 0) {
      const next: [number, number] = [pairIdx[0] ?? 0, pairIdx[1] ?? 1];
      if (next[1 - slot] === existing) next[1 - slot] = curIdx;
      next[slot] = existing;
      setMobilePair(next);
      return;
    }
    const p = all.find((x) => x.id === pid);
    if (!p) return;
    if (curIdx == null) {
      setSels([...sels, { pid: p.id, sid: defaultSkuIdOf(p) }]);
      setMobilePair([pairIdx[0] ?? 0, cols.length]);
      return;
    }
    setSels(sels.map((s, i) => (i === curIdx ? { pid: p.id, sid: defaultSkuIdOf(p) } : s)));
  };
  const setSkuFor = (pid: string, sid: string) =>
    setSels(sels.map((s) => (s.pid === pid ? { ...s, sid } : s)));

  const applyCategoryNavigation = (nextCat: string, nextSub: SubCategoryId = 'all') => {
    setCatF(nextCat);
    setSubCatF(nextSub);
    if (!nextCat) return;
    const presetKey = nextSub !== 'all' ? `${nextCat}:${nextSub}` : nextCat;
    const presetIds = CATEGORY_PRESET_IDS[presetKey] ?? CATEGORY_PRESET_IDS[nextCat] ?? [];
    const presetProducts = presetIds
      .map((id) => all.find((x) => x.id === id))
      .filter((x): x is Product => Boolean(x));
    const fallbackProducts = sortedAllProducts
      .filter((x) => x.category === nextCat && matchesSubCategory(x, nextSub))
      .slice(-3);
    const chosen = presetProducts.length >= 2 ? presetProducts : fallbackProducts;
    if (chosen.length > 0) {
      setSels(chosen.map((p) => ({ pid: p.id, sid: defaultSkuIdOf(p) })));
      setMobilePair([0, 1]);
    }
  };

  const categoryQuickModels = useMemo(() => {
    if (!catF && !hatsuuriFilterActive) return [];
    const filtered = sortedAllProducts.filter(
      (x) =>
        (!catF || x.category === catF) &&
        matchesSubCategory(x, subCatF) &&
        (!hatsuuriFilterActive || isNewYearSaleProduct(x.id)),
    );
    return hatsuuriFilterActive ? filtered : filtered.slice(-12);
  }, [sortedAllProducts, catF, subCatF, hatsuuriFilterActive]);

  const toggleProductInCompare = (p: Product) => {
    const exists = sels.some((s) => s.pid === p.id);
    if (exists) {
      if (sels.length <= 1) return;
      setSels(sels.filter((s) => s.pid !== p.id));
    } else {
      setSels([...sels, { pid: p.id, sid: defaultSkuIdOf(p) }]);
    }
  };

  /* ---------------- スクロール追従（Sticky）Liquid Glass 機種バー ---------------- */
  const stickySentinelRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = stickySentinelRef.current;
      if (!el) return;
      const next = el.getBoundingClientRect().top < 8;
      setShowStickyBar((prev) => (prev === next ? prev : next));
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [cols.length]);

  const mainPriceOf = (c: (typeof cols)[number]) => {
    const ch = cheapest(c);
    return ch.min ?? c.sku.carriers.apple?.currentPrice ?? null;
  };

  /** キャリア価格セルの中身（PCテーブル・スマホ2列で共通） */
  const renderCarrierCell = (c: (typeof cols)[number], id: CarrierId) => {
    const cp = c.sku.carriers[id];
    const v = carrierValue(cp, mode, mnp);
    const ch = cheapest(c);
    const isMin = v != null && ch.ids.includes(id);
    const discInfo = getSkuDiscontinuedInfo(c.p, c.sku);
    const isDisc = Boolean(cp?.isDiscontinued ?? discInfo.isDiscontinued);
    const subParts: string[] = cp && v != null ? carrierSubParts(cp, mode, mnp, isEn) : [];
    if (v == null) {
      const unavail = getCarrierUnavailableInfo(c.p, c.sku, id, mode, mnp);
      return (
        <div className="space-y-1.5">
          <span className="inline-flex items-center rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-xs text-[#6e6e73]">
            {unavail.badge}
          </span>
          {unavail.refPrice != null && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#6e6e73]">
              <span className="inline-flex flex-wrap items-center gap-1">
                <span>{unavail.refLabel}:</span>
                <strong className="font-semibold tabular-nums text-[#1d1d1f]">{yen(unavail.refPrice)}</strong>
              </span>
              {!isExporting && unavail.cellularSku && (
                <button
                  type="button"
                  data-export-ignore="true"
                  onClick={() => setSkuFor(c.sel.pid, unavail.cellularSku!.id)}
                  className="text-xs font-medium text-[#0071e3] hover:underline"
                >
                  {t('Cellular版へ切替', 'Switch to Cellular')}
                </button>
              )}
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <ApplePrice
            value={v}
            className={`whitespace-nowrap text-[15px] font-semibold sm:text-base ${
              isDisc ? 'text-[#424245]' : 'text-[#1d1d1f]'
            }`}
          />
          {mode === 'return' && cp?.returnProgram && (
            <span className="whitespace-nowrap text-xs tabular-nums text-[#6e6e73]">
              {t(
                `月々約${yen(Math.round(v / (cp.returnProgram.months || 24)))}`,
                `~${yen(Math.round(v / (cp.returnProgram.months || 24)))}/mo`,
              )}
            </span>
          )}
          {isMin && !isEn ? (
            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#e8f8ec] px-2 py-0.5 text-[11px] font-semibold text-[#1f7a3a]">
              {isDisc ? '終売最安' : '最安'}
            </span>
          ) : !isEn && ch.min != null ? (
            <span className="whitespace-nowrap text-xs tabular-nums text-[#86868b]">({signedYen(v - ch.min)})</span>
          ) : null}
        </div>
        {id === 'apple' && isEdu && c.sku.regularApplePrice != null && c.sku.eduSavingsAmount != null && c.sku.eduSavingsAmount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#6D28D9]/10 px-2 py-0.5 text-[11px] font-semibold text-[#6D28D9]">
              <GraduationCap className="h-3 w-3 shrink-0" />
              {isEn
                ? `Save ${yen(c.sku.eduSavingsAmount)} off ${yen(c.sku.regularApplePrice)}`
                : `通常 ${yen(c.sku.regularApplePrice)} から −${yen(c.sku.eduSavingsAmount)} 学割`}
            </span>
            {c.sku.eduPricing?.recentlyAddedToEdu && (
              <span className="rounded-full bg-[#0071e3]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#0071e3]">
                {t('新規対応・年1台まで', 'New Edu · Limit 1/yr')}
              </span>
            )}
          </div>
        )}
        {c.sku.packCount && c.sku.packCount > 1 && (
          <div className="text-xs font-medium tabular-nums text-[#0071e3]">
            {isEn
              ? `${yen(Math.round(v / c.sku.packCount))} per unit (${c.sku.packCount}-pack)`
              : `1個あたり ${yen(Math.round(v / c.sku.packCount))}（${c.sku.packCount}個入り実質単価）`}
          </div>
        )}
        {!isEn && subParts.length > 0 && (
          <div className="break-words text-xs tabular-nums text-[#6e6e73]">{subParts.join(' ｜ ')}</div>
        )}
      </div>
    );
  };

  /** キャリア名ラベル（色ドット付き） */
  const carrierLabel = (id: CarrierId) => {
    const labelText =
      id === 'apple'
        ? isEn
          ? isEdu
            ? 'Apple Education Store (U.S.)'
            : 'Apple Store (U.S.)'
          : isEdu
            ? 'Apple Store（学生・教職員）'
            : 'Apple Store'
        : carrierLabelOf(id, locale);
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: isEdu && id === 'apple' ? '#6D28D9' : carrierColor(id, dark) }} />
        {labelText}
      </span>
    );
  };

  const modeLabel = isEn
    ? isEdu
      ? 'U.S. Education Pricing (USD · Tax excl.)'
      : 'U.S. Retail Price (USD · Tax excl.)'
    : isEdu
      ? '学生・教職員価格 vs キャリア価格'
      : `${mode === 'bulk' ? '一括' : '2年返却 実質負担額'}${mnp ? '（MNP/新規割引後）' : ''}`;
  const toggleChipCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
      active
        ? 'bg-[#1d1d1f] text-white'
        : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
    }`;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ===== Apple公式ストア準拠 カテゴリナビゲーション ＆ サブカテゴリ絞り込み ===== */}
      <div className={`${card} p-3 sm:p-4`} data-export-ignore="true">
        <div
          className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-0.5"
          role="tablist"
          aria-label={t('Apple製品カテゴリ切り替え', 'Apple product categories')}
        >
          {visibleCategoryTabs.map((tabItem) => {
            const active = catF === tabItem.value;
            return (
              <button
                key={tabItem.value || 'all'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => applyCategoryNavigation(tabItem.value, 'all')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold tracking-tight transition sm:px-4 sm:text-sm ${
                  active
                    ? 'bg-[#1d1d1f] text-white shadow-[0_2px_8px_rgba(0,0,0,0.12)]'
                    : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
                }`}
              >
                {tabItem.value ? (
                  <CatIcon
                    cat={tabItem.value}
                    className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : 'text-[#6e6e73]'}`}
                  />
                ) : (
                  <Scale className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : 'text-[#6e6e73]'}`} />
                )}
                <span>{tabItem.label}</span>
              </button>
            );
          })}
          {showSaleUI && (
            <button
              type="button"
              aria-pressed={hatsuuriOnly}
              onClick={() => setHatsuuriOnly((v) => !v)}
              className={`ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold tracking-tight transition sm:px-4 sm:text-sm ${
                hatsuuriOnly
                  ? 'bg-[#0071e3] text-white shadow-[0_2px_8px_rgba(0,113,227,0.22)]'
                  : 'border border-[#0071e3]/25 bg-[#0071e3]/[0.06] text-[#0071e3] hover:bg-[#0071e3]/[0.12]'
              }`}
            >
              <Gift className="h-3.5 w-3.5 shrink-0" />
              <span>初売り対象のみ ({NEW_YEAR_SALE_ITEMS.length})</span>
            </button>
          )}
        </div>

        {SUBCATEGORY_CHIPS[catF] && (
          <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto border-t border-[#e5e5ea] pt-2.5">
            <span className="shrink-0 pl-1 text-[11px] font-medium text-[#86868b]">
              {t('サブカテゴリ:', 'Subcategory:')}
            </span>
            {SUBCATEGORY_CHIPS[catF]
              .filter((chip) => !(isEdu && chip.id === 'airtag'))
              .map((chip) => {
                const active = subCatF === chip.id;
                const chipLabel = isEn
                  ? chip.id === 'all'
                    ? 'All'
                    : chip.id === 'homepod'
                      ? 'HomePod & Smart Home'
                      : chip.id === 'display'
                        ? 'Apple Displays'
                        : chip.label
                  : chip.label;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => applyCategoryNavigation(catF, chip.id)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-[#0071e3] text-white'
                        : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                    }`}
                  >
                    {chipLabel}
                  </button>
                );
              })}
          </div>
        )}

        {(catF || hatsuuriFilterActive) && categoryQuickModels.length > 0 && (
          <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto border-t border-[#e5e5ea] pt-2.5">
            <span className="shrink-0 pl-1 text-[11px] font-medium text-[#86868b]">
              {hatsuuriFilterActive ? '初売り対象:' : t('ラインナップ:', 'Lineup:')}
            </span>
            {categoryQuickModels.map((m) => {
              const selected = sels.some((s) => s.pid === m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleProductInCompare(m)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    selected
                      ? 'border border-[#1d1d1f] bg-white text-[#1d1d1f] shadow-sm'
                      : 'bg-[#f5f5f7] text-[#6e6e73] hover:bg-[#e8e8ed] hover:text-[#1d1d1f]'
                  }`}
                >
                  {selected && <Check className="h-3 w-3 text-[#0071e3]" />}
                  <span>{m.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ===== 条件バー（スマホは「条件・ツール ▾」に補助ツールを格納） ===== */}
      <div className={`${card} p-4 sm:p-6`}>
        <SectionTitle
          icon={isEdu ? <GraduationCap className="h-5 w-5 text-[#6D28D9]" /> : <Scale className="h-5 w-5" />}
          title={
            isEdu
              ? t('学生・教職員価格（学割）モデル比較', 'Apple Education Pricing Comparison')
              : t('モデル比較', 'Model Comparison')
          }
          desc={
            isEn
              ? isEdu
                ? 'Side-by-side U.S. Apple Education Store pricing (USD) & specs across Mac, iPad, newly eligible Apple Watch, and accessories.'
                : 'Choose storage & connectivity to compare U.S. Apple Store USD pricing and full hardware specifications side by side.'
              : isEdu
                ? 'Mac・iPad・新規追加の Apple Watch・対象アクセサリを学生・教職員価格（学割）と国内相場・スペックで横並び比較します。'
                : '容量・通信方式を選んで横並び比較。最安キャリアを自動ハイライトします。'
          }
        />
        {!isEn ? (
          <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-4">
            <div className="w-full md:w-auto">
              <Segmented<Mode>
                value={mode}
                onChange={setMode}
                fullWidth
                ariaLabel="価格表示モード"
                options={[
                  { value: 'bulk', label: '一括' },
                  { value: 'return', label: '2年返却（実質）' },
                ]}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <Toggle checked={mnp} onChange={setMnp} size="sm" label="MNP/新規割引" />
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
                aria-controls="compare-tools-panel"
                className={`${glassCls} inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-[#1d1d1f] transition active:scale-95 md:hidden`}
              >
                <Sparkles className="h-4 w-4" />
                条件・ツール
                <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${toolsOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end md:hidden">
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              aria-expanded={toolsOpen}
              aria-controls="compare-tools-panel"
              className={`${glassCls} inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-[#1d1d1f] transition active:scale-95`}
            >
              <Sparkles className="h-4 w-4" />
              Conditions &amp; Tools
              <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${toolsOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>
        )}

        {/* 補助ツール（スマホは折りたたみ・PCは常時表示） */}
        <div
          id="compare-tools-panel"
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] md:!grid-rows-[1fr] md:!opacity-100 ${
            toolsOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="min-h-0 overflow-hidden md:overflow-visible">
            {/* 表示カスタマイズ */}
            <div className="mt-4 flex flex-col gap-3 border-t border-[#e5e5ea] pt-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <Toggle
                  checked={showFlags.tradein}
                  onChange={() => toggleShowFlag('tradein')}
                  size="sm"
                  label={t('下取り・追い金計算', 'Trade-In & Upgrade Cost')}
                />
                <Toggle
                  checked={diffOnly}
                  onChange={setDiffOnly}
                  size="sm"
                  label={t('差分のみ表示', 'Show Differences Only')}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented<'simple' | 'full'>
                  size="sm"
                  value={isFullDetailView ? 'full' : 'simple'}
                  onChange={(v) => (v === 'full' ? applyFullDetailView() : applySimpleView())}
                  ariaLabel={t('表示の詳しさ', 'View detail level')}
                  options={[
                    { value: 'simple', label: t('シンプル', 'Simple') },
                    { value: 'full', label: t('フル詳細', 'Full Specs') },
                  ]}
                />
                {onOpenBudgetTab && (
                  <button type="button" onClick={onOpenBudgetTab} className={primaryBtnCls}>
                    <Coins className="h-4 w-4" />
                    {t('予算から逆算', 'Find by Budget')}
                  </button>
                )}
              </div>
            </div>

            {/* 比較中の機種チップ＋機種追加 */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {cols.map((c) => (
                <span
                  key={c.sel.pid}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#f5f5f7] py-1.5 pl-3.5 pr-1.5 text-xs font-medium text-[#1d1d1f] sm:text-sm"
                >
                  <CatIcon cat={c.p.category} className="h-3.5 w-3.5 shrink-0" />
                  {c.p.name}
                  <button
                    aria-label={t(`${c.p.name} を比較から外す`, `Remove ${c.p.name}`)}
                    onClick={() => setSels(sels.filter((s) => s.pid !== c.sel.pid))}
                    className="rounded-full p-1 transition hover:bg-black/[0.06]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
              {available.length > 0 && (
                <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:inline-flex sm:flex-wrap sm:items-center">
                  <select className={`${selectCls} w-full sm:w-auto`} value={catF} onChange={(e) => setCatF(e.target.value)} aria-label={t('カテゴリ絞り込み', 'Filter by category')}>
                    <option value="">{t('全カテゴリ', 'All Categories')}</option>
                    {allCats.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}
                  </select>
                  <span className="relative w-full sm:w-auto">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86868b]" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('機種名・識別子で検索', 'Search model or ID')} className={`${selectCls} w-full pl-9 sm:w-48`} />
                  </span>
                  <select
                    className={`${selectCls} col-span-2 w-full sm:col-span-1 sm:w-auto sm:max-w-[16rem]`}
                    value={adding}
                    onChange={(e) => {
                      const p = all.find((x) => x.id === e.target.value);
                      if (p) setSels([...sels, { pid: p.id, sid: defaultSkuIdOf(p) }]);
                      setAdding('');
                    }}
                  >
                    <option value="">{t(`＋ 機種を追加… (${matched.length}件)`, `+ Add Model… (${matched.length})`)}</option>
                    {sortCategories(Array.from(new Set(matched.map((x) => x.category)))).map((cat) => (
                      <optgroup key={cat} label={catLabel(cat)}>
                        {matched.filter((x) => x.category === cat).sort(compareProducts).map((x) => (
                          <option key={x.id} value={x.id}>{x.name} ({x.releaseDate.slice(0, 4)})</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 共有・書き出し */}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#e5e5ea] pt-4">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-black/10 bg-[#f5f5f7] p-1">
                <select
                  value={imageScope}
                  onChange={(e) => setImageScope(e.target.value as ImageExportScope)}
                  aria-label={t('画像キャプチャ範囲を選択', 'Select image export scope')}
                  className="rounded-full border-0 bg-transparent py-1.5 pl-3 pr-1.5 text-xs font-medium text-[#1d1d1f] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                >
                  <option value="all">{t('範囲: カード＋テーブル全体', 'Scope: Cards + Table')}</option>
                  <option value="cards">{t('範囲: サマリーカードのみ', 'Scope: Cards Only')}</option>
                  <option value="table">{t('範囲: 比較テーブルのみ', 'Scope: Table Only')}</option>
                </select>
                <button
                  type="button"
                  disabled={!cols.length || exportingKind !== null}
                  onClick={() => doDownloadImage()}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition hover:bg-[#fafafa] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{exportingKind === 'download' ? t('生成中…', 'Saving…') : t('画像を保存', 'Save PNG')}</span>
                </button>
                <button
                  type="button"
                  disabled={!cols.length || exportingKind !== null}
                  onClick={doCopyImage}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition hover:bg-[#fafafa] disabled:opacity-40"
                >
                  {imageCopied ? <Check className="h-3.5 w-3.5 text-[#34c759]" strokeWidth={1.5} /> : <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  <span>{imageCopied ? t('コピー済', 'Copied') : exportingKind === 'copy' ? t('コピー中…', 'Copying…') : t('画像をコピー', 'Copy PNG')}</span>
                </button>
              </div>
              <button type="button" onClick={doCopyShareUrl} disabled={!cols.length} className={btnCls}>
                {urlCopied ? <Check className="h-4 w-4 shrink-0 text-[#34c759]" /> : <Link2 className="h-4 w-4 shrink-0" />}
                <span>{urlCopied ? t('コピー済', 'Copied') : t('比較URLをコピー', 'Copy Share URL')}</span>
              </button>
              <a href={xPostIntentUrl} target="_blank" rel="noopener noreferrer" className={btnCls}>
                <span>{t('𝕏 ポスト', '𝕏 Post')}</span>
              </a>
              <button className={excelBtnCls} disabled={!cols.length} onClick={doExportExcel}><FileSpreadsheet className="h-4 w-4 shrink-0" />Excel</button>
              <button className={btnCls} disabled={!cols.length} onClick={() => doCopy('md')}><Copy className="h-4 w-4 shrink-0" />Markdown</button>
              <button className={btnCls} disabled={!cols.length} onClick={() => doCopy('csv')}><Copy className="h-4 w-4 shrink-0" />CSV</button>
            </div>
          </div>
        </div>
      </div>

      {showFlags.tradein && (
        <TradeInSimulatorBar
          allProducts={all}
          mySel={mySel}
          setMySel={setMySel}
          sellMode={sellMode}
          setSellMode={setSellMode}
          sellCustom={sellCustom}
          setSellCustom={setSellCustom}
          tradeInEst={tradeInEst}
        />
      )}

      {!cols.length ? (
        <div className={`${card} p-8 sm:p-10 text-center text-sm text-[#6e6e73]`}>
          {t('比較する機種を追加してください。', 'Add models above to start comparing.')}
        </div>
      ) : (
        <div
          ref={captureRootRef}
          className={
            isExporting
              ? 'space-y-5 rounded-3xl bg-[#f5f5f7] p-6 text-zinc-900'
              : 'space-y-4 sm:space-y-6'
          }
        >
          {/* 画像出力時のみ最上部に表示される図解スライド用タイトル＆条件ヘッダー */}
          {isExporting && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e5ea] pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#1d1d1f]">
                  <span>
                    {t(
                      `Apple製品 スペック＆価格比較（${formatCurrentYearMonthLabel(locale)}）`,
                      `Apple Specs & Price Comparison (${formatCurrentYearMonthLabel(locale)})`,
                    )}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-[#6e6e73]">
                  {cols.map((c) => `${c.p.name} (${c.sku.label})`).join('  vs  ')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                {isEn ? (
                  <span className="rounded-full bg-white px-3 py-1 text-[#1d1d1f]">
                    {isEdu ? 'U.S. Education Store (USD)' : 'U.S. Apple Store Retail (USD)'}
                  </span>
                ) : (
                  <>
                    <span className="rounded-full bg-white px-3 py-1 text-[#1d1d1f]">
                      {mode === 'bulk' ? '一括価格モード' : '2年返却（実質負担）モード'}
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-[#1d1d1f]">
                      {mnp ? 'MNP/新規割引 適用' : '割引なし（通常価格）'}
                    </span>
                  </>
                )}
                {showFlags.tradein && tradeInEst && (
                  <span className="rounded-full bg-white px-3 py-1 text-[#1d1d1f]">
                    {isEn
                      ? `Trade-In: ${tradeInEst.myProduct.name} (−${yen(tradeInEst.activeYen)})`
                      : `下取り: ${tradeInEst.myProduct.name} (−${yen(tradeInEst.activeYen)})`}
                  </span>
                )}
                {diffOnly && activeExportScope !== 'cards' && (
                  <span className="rounded-full bg-white px-3 py-1 text-[#1d1d1f]">
                    {t('差分スペックのみ抜粋', 'Differing Specs Only')}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* ===== PC: サマリーカード（画像出力時は全幅で表示） ===== */}
          <div
            data-export-ignore={activeExportScope === 'table' ? 'true' : undefined}
            className={activeExportScope === 'table' ? 'hidden' : isExporting ? 'block' : 'hidden md:block'}
          >
            <div
              className={
                isExporting
                  ? `grid gap-4 ${cols.length === 1 ? 'grid-cols-1' : cols.length === 2 ? 'grid-cols-2' : cols.length === 3 ? 'grid-cols-3' : 'grid-cols-4'}`
                  : 'grid gap-4 md:grid-cols-2 lg:grid-cols-3'
              }
            >
              {cols.map((c) => {
                const ch = cheapest(c);
                const apple = carrierValue(c.sku.carriers.apple, mode, mnp);
                const usedInfo = getUsedData(c);
                const { appleNewPrice, bestReturnCost, targetUsedPrice } = getCardTradeInProps(c, usedInfo);
                const discInfo = getSkuDiscontinuedInfo(c.p, c.sku);
                const isDisc = discInfo.isDiscontinued;
                return (
                  <div key={c.sel.pid} className={`${card} flex flex-col justify-between p-5 sm:p-6`}>
                    <div>
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex min-w-0 flex-col">
                          <div className="flex min-w-0 items-center gap-2">
                            <CatIcon cat={c.p.category} className="h-4 w-4 shrink-0 text-[#86868b]" />
                            <span className="truncate text-lg font-semibold tracking-tight text-[#1d1d1f]">{c.p.name}</span>
                          </div>
                          {(() => {
                            const effSoc = resolveEffectiveSkuSpec(c.p, c.sku, 'soc');
                            const effCpu = resolveEffectiveSkuSpec(c.p, c.sku, 'cpu');
                            if (c.p.category === 'アクセサリ' || (!effSoc && !effCpu)) return null;
                            return (
                              <span
                                className="mt-0.5 truncate pl-6 text-xs text-[#6e6e73]"
                                title={String(effSoc ?? effCpu ?? '')}
                              >
                                <span className="text-[#86868b]">{effSoc ? 'SoC:' : 'CPU:'}</span>{' '}
                                {effSoc
                                  ? String(effSoc)
                                  : String(effCpu).split(/\s*[/／]/)[0]}
                              </span>
                            );
                          })()}
                          {isDisc && (
                            <span
                              className="mt-0.5 pl-6 text-xs text-[#6e6e73]"
                              title={
                                discInfo.discontinuedDate
                                  ? t(`終売: ${discInfo.discontinuedDate}`, `Discontinued: ${discInfo.discontinuedDate}`)
                                  : t('Apple Store / キャリア販売終了', 'Discontinued at Apple Store')
                              }
                            >
                              {t('販売終了・最終価格', 'Discontinued · Final Price')}
                            </span>
                          )}
                        </div>
                        {isExporting && (
                          <span className="shrink-0 text-sm font-medium text-[#424245]">{c.sku.label}</span>
                        )}
                      </div>
                      {!isExporting && (
                        <div className="mt-3">
                          <SkuVariantSelector
                            p={c.p}
                            sku={c.sku}
                            onSelectSku={(sid) => setSkuFor(c.sel.pid, sid)}
                          />
                        </div>
                      )}

                      {ch.min == null ? (
                        (() => {
                          const cellSku = findSiblingCellularSku(c.p, c.sku);
                          const bulkPrice = c.sku.carriers.apple?.currentPrice;
                          return (
                            <div className="mt-4 text-sm text-[#6e6e73]">
                              {cellSku
                                ? t(
                                    'このモードでは対象外（Cellularモデルのみ取扱）',
                                    'Unavailable in this mode (Cellular model only)',
                                  )
                                : bulkPrice != null
                                  ? t(
                                      `対象外（一括購入のみ ${yen(bulkPrice)}）`,
                                      `N/A (Outright purchase only: ${yen(bulkPrice)})`,
                                    )
                                  : t(
                                      'このモードで購入可能な窓口がありません',
                                      'No retail pricing available for this configuration',
                                    )}
                              {!isExporting && cellSku && (
                                <button
                                  type="button"
                                  data-export-ignore="true"
                                  onClick={() => setSkuFor(c.sel.pid, cellSku.id)}
                                  className="ml-2 font-medium text-[#0071e3] hover:underline"
                                >
                                  {t(`${cellSku.connectivity} に切替`, `Switch to ${cellSku.connectivity}`)}
                                </button>
                              )}
                            </div>
                          );
                        })()
                      ) : (
                        <div className="mt-4">
                          <ApplePrice
                            value={ch.min}
                            className={`text-3xl font-semibold ${isDisc ? 'text-[#424245]' : 'text-[#1d1d1f]'}`}
                          />
                          {c.sku.packCount && c.sku.packCount > 1 && (
                            <div className="mt-1 text-sm font-medium tabular-nums text-[#0071e3]">
                              {isEn
                                ? `${yen(Math.round(ch.min / c.sku.packCount))} per unit (${c.sku.packCount}-pack)`
                                : `1個あたり ${yen(Math.round(ch.min / c.sku.packCount))}（${c.sku.packCount}個入り）`}
                            </div>
                          )}
                          {apple != null && !ch.ids.includes('apple') && !isEn && (
                            <div className="mt-1 text-sm tabular-nums text-[#1f7a3a]">
                              Apple Store比 {signedYen(ch.min - apple)}
                            </div>
                          )}
                          {isEdu && c.sku.regularApplePrice != null && c.sku.eduSavingsAmount != null && c.sku.eduSavingsAmount > 0 && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#6D28D9]/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#6D28D9]">
                                <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                                {isEn
                                  ? `Edu Savings: −${yen(c.sku.eduSavingsAmount)} (Reg. ${yen(c.sku.regularApplePrice)})`
                                  : `学割 −${yen(c.sku.eduSavingsAmount)}（通常 ${yen(c.sku.regularApplePrice)}）`}
                              </span>
                              {c.sku.eduPricing?.recentlyAddedToEdu && (
                                <span className="rounded-full bg-[#0071e3]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0071e3]">
                                  {t('学割新規対応・年1台まで', 'New Edu Eligible · Limit 1/yr')}
                                </span>
                              )}
                            </div>
                          )}
                          {!isEdu && !isDisc && c.sku.eduPricing && (
                            <div className="mt-2">
                              <button
                                type="button"
                                data-export-ignore="true"
                                onClick={() => setIsEdu(true)}
                                className="inline-flex items-center gap-1 rounded-full border border-[#6D28D9]/20 bg-[#6D28D9]/[0.06] px-2.5 py-1 text-xs font-medium tabular-nums text-[#6D28D9] transition hover:bg-[#6D28D9]/[0.12]"
                              >
                                <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {isEn
                                    ? `Edu Store: ${yen(c.sku.eduPricing.eduUsd)} (Save ${yen(c.sku.eduPricing.savingsUsd)})`
                                    : `学割なら ${yen(c.sku.eduPricing.eduJpy)}（−${yen(c.sku.eduPricing.savingsJpy)}）`}
                                </span>
                              </button>
                            </div>
                          )}
                          {showSaleUI && !isDisc && (() => {
                            const saleInfo = buildSkuNewYearSaleInfo(c.p, c.sku, salePhase, isDisc);
                            if (!saleInfo) return null;
                            return (
                              <div className="mt-2.5">
                                <button
                                  type="button"
                                  data-export-ignore={onOpenNewYearSale ? undefined : undefined}
                                  onClick={() => onOpenNewYearSale?.()}
                                  className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-black/[0.06] bg-[#f5f5f7] px-2.5 py-1.5 text-left text-xs font-medium leading-snug text-[#1d1d1f] transition hover:bg-[#ebebf0]"
                                >
                                  <Gift className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />
                                  <span className="tabular-nums">
                                    初売り2027: <strong className="font-semibold text-[#1d1d1f]">{yen(saleInfo.giftCardJpy)}分</strong>ギフトカード還元（実質目安 <strong className="font-semibold text-[#3d6b4e]">{yen(saleInfo.effectivePriceJpy)}</strong>）
                                    {saleInfo.specialAirTag ? '＋だるまAirTag' : ''}
                                  </span>
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                      )}

                      {showFlags.tradein && tradeInEst && (
                        <div className="mt-4">
                          <TradeInCardOverlay
                            tradeInEst={tradeInEst}
                            targetProduct={c.p}
                            targetSku={c.sku}
                            appleNewPrice={appleNewPrice}
                            lowestUsedPrice={targetUsedPrice}
                            bestReturnCost={bestReturnCost}
                          />
                        </div>
                      )}
                    </div>

                    {isEn ? (
                      <div className="mt-5 flex items-center justify-between border-t border-[#e5e5ea] pt-3 text-xs text-[#6e6e73]">
                        <span>
                          {isDisc
                            ? 'Discontinued'
                            : isEdu
                              ? 'U.S. Apple Education Store'
                              : 'U.S. Apple Store Retail'}
                        </span>
                        <a
                          href={localizedAppleStoreUrlForCategory(c.p.category, { locale, isEdu })}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-export-ignore="true"
                          className="inline-flex items-center gap-1 font-semibold text-[#0071e3] hover:underline"
                        >
                          <span>{isEdu ? 'Apple Edu Store' : 'Apple Store'}</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    ) : (
                      <div className="mt-5 border-t border-[#e5e5ea] pt-3">
                        <UsedOneLine
                          u={usedInfo}
                          loading={loadingModalKey === `${c.p.id}__${c.sku.id}`}
                          onOpen={() => openShopComparisonModal(c.p, c.sku)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ===== スマホ: Apple公式と同じ「2列固定」機種ヘッダー（機種変更プルダウン＋容量ピル） ===== */}
          {!isExporting && (
            <div data-export-ignore="true" className="space-y-3 md:hidden">
              {cols.length > 2 && (
                <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3">
                  {cols.map((c, i) => {
                    const slot = pairIdx.indexOf(i);
                    return (
                      <button
                        key={c.sel.pid}
                        type="button"
                        onClick={() => {
                          if (slot >= 0) return;
                          setMobilePair([pairIdx[0], i]);
                        }}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                          slot >= 0
                            ? 'bg-[#1d1d1f] text-white'
                            : 'bg-white text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
                        }`}
                      >
                        {slot >= 0 && (
                          <span className="text-[10px] opacity-70">
                            {slot === 0 ? t('左', 'Left') : t('右', 'Right')}
                          </span>
                        )}
                        {c.p.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                {[0, 1].map((slot) => {
                  const c = mCols[slot];
                  if (!c) {
                    return (
                      <div key={slot} className={`${card} flex flex-col items-center justify-center gap-2 p-3 text-center`}>
                        <span className="text-xs text-[#6e6e73]">
                          {t('比較する機種を追加', 'Add model to compare')}
                        </span>
                        <select
                          className={`${selectCls} w-full !rounded-full !py-1.5 !text-sm`}
                          value=""
                          onChange={(e) => e.target.value && changeMobileSlotProduct(slot, e.target.value)}
                          aria-label={t('機種を追加', 'Add model')}
                        >
                          <option value="">{t('＋ 機種を選択', '+ Select Model')}</option>
                          {allProductCats.map((cat) => {
                            const opts = sortedAllProducts.filter(
                              (x) =>
                                x.category === cat &&
                                (!hatsuuriFilterActive || isNewYearSaleProduct(x.id)) &&
                                !cols.some((cc) => cc.p.id === x.id),
                            );
                            if (!opts.length) return null;
                            return (
                              <optgroup key={cat} label={catLabel(cat)}>
                                {opts.map((x) => (
                                  <option key={x.id} value={x.id}>{x.name}</option>
                                ))}
                              </optgroup>
                            );
                          })}
                        </select>
                      </div>
                    );
                  }
                  const skus = [...(pricedSkus(c.p).length ? pricedSkus(c.p) : c.p.skus)].sort(compareSkus);
                  const connOpts = getProductConnectivityOptions(c.p, c.sku);
                  const skusForConn = connOpts.length >= 2 ? skus.filter((k) => k.connectivity === c.sku.connectivity) : skus;
                  const hasCustomVariantUI =
                    c.p.skus.length <= 1 ||
                    c.p.category === 'Apple Watch' ||
                    getPackOptions(c.p).length >= 2 ||
                    getDisplayGlassOptions(c.p).length >= 2 ||
                    (c.p.category === 'TV & Home' && connOpts.length >= 2);
                  const price = mainPriceOf(c);
                  const discInfo = getSkuDiscontinuedInfo(c.p, c.sku);
                  return (
                    <div key={slot} className={`${card} flex min-w-0 flex-col gap-2.5 p-3`}>
                      <div className="flex items-center justify-center gap-1 text-[#86868b]">
                        <CatIcon cat={c.p.category} className="h-5 w-5" />
                      </div>
                      <div className="relative">
                        <select
                          className="w-full appearance-none truncate rounded-full bg-[#f5f5f7] py-1.5 pl-3 pr-7 text-center text-sm font-semibold tracking-tight text-[#1d1d1f] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                          value={c.p.id}
                          aria-label={
                            isEn
                              ? `Change model (${slot === 0 ? 'Left' : 'Right'})`
                              : `${slot === 0 ? '左' : '右'}列の機種を変更`
                          }
                          onChange={(e) => changeMobileSlotProduct(slot, e.target.value)}
                        >
                          {cols.length > 1 && (
                            <optgroup label={t('比較リスト', 'Comparison List')}>
                              {cols.map((cc) => <option key={cc.p.id} value={cc.p.id}>{cc.p.name}</option>)}
                            </optgroup>
                          )}
                          {allProductCats.map((cat) => {
                            const opts = sortedAllProducts.filter(
                              (x) =>
                                x.category === cat &&
                                (!hatsuuriFilterActive || isNewYearSaleProduct(x.id)) &&
                                !cols.some((cc) => cc.p.id === x.id && cc.p.id !== c.p.id),
                            );
                            if (!opts.length) return null;
                            return (
                              <optgroup key={cat} label={catLabel(cat)}>
                                {opts.map((x) => (
                                  <option key={x.id} value={x.id}>{x.name}</option>
                                ))}
                              </optgroup>
                            );
                          })}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868b]" />
                      </div>
                      {(() => {
                        const effSoc = resolveEffectiveSkuSpec(c.p, c.sku, 'soc');
                        const effCpu = resolveEffectiveSkuSpec(c.p, c.sku, 'cpu');
                        if (c.p.category === 'アクセサリ' || (!effSoc && !effCpu)) return null;
                        return (
                          <div
                            className="truncate text-center text-[11px] text-[#6e6e73]"
                            title={String(effSoc ?? effCpu ?? '')}
                          >
                            <span className="text-[#86868b]">{effSoc ? 'SoC:' : 'CPU:'}</span>{' '}
                            {effSoc
                              ? String(effSoc).split(' (')[0]
                              : String(effCpu).split(/\s*[/／]/)[0].split(' (')[0]}
                          </div>
                        );
                      })()}

                      {hasCustomVariantUI ? (
                        <div className="flex justify-center">
                          <SkuVariantSelector
                            p={c.p}
                            sku={c.sku}
                            onSelectSku={(sid) => setSkuFor(c.sel.pid, sid)}
                            compact
                          />
                        </div>
                      ) : (
                        <>
                          {connOpts.length >= 2 && (
                            <Segmented<string>
                              size="sm"
                              fullWidth
                              value={c.sku.connectivity}
                              ariaLabel={t(`${c.p.name} の通信方式`, `${c.p.name} connectivity`)}
                              onChange={(conn) => {
                                const next = findSiblingSkuByConnectivity(c.p, c.sku, conn as ConnectivityType);
                                if (next) setSkuFor(c.sel.pid, next.id);
                              }}
                              options={connOpts.map((conn) => ({ value: conn, label: conn }))}
                            />
                          )}

                          {skusForConn.length > 6 ? (
                            <select
                              className={`${selectCls} w-full !rounded-full !py-1.5 !text-xs`}
                              value={c.sku.id}
                              aria-label={t(`${c.p.name} の容量`, `${c.p.name} storage`)}
                              onChange={(e) => setSkuFor(c.sel.pid, e.target.value)}
                            >
                              {skusForConn.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                            </select>
                          ) : (
                            <div className="flex flex-wrap justify-center gap-1.5" role="radiogroup" aria-label={t(`${c.p.name} の容量`, `${c.p.name} storage`)}>
                              {skusForConn.map((k) => {
                                const active = k.id === c.sku.id;
                                const short = connOpts.length >= 2 ? (k.storage || k.label) : k.label;
                                return (
                                  <button
                                    key={k.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    onClick={() => setSkuFor(c.sel.pid, k.id)}
                                    className={`rounded-full px-2.5 py-1 text-xs font-medium tabular-nums transition ${
                                      active
                                        ? 'bg-[#1d1d1f] text-white'
                                        : 'bg-[#f5f5f7] text-[#1d1d1f]'
                                    }`}
                                  >
                                    {short}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}

                      <div className="text-center">
                        <div className="text-xl font-semibold tracking-tight tabular-nums text-[#1d1d1f]">
                          {price != null ? yen(price) : '—'}
                        </div>
                        {price != null && c.sku.packCount && c.sku.packCount > 1 && (
                          <div className="mt-0.5 text-[11px] font-medium tabular-nums text-[#0071e3]">
                            {isEn
                              ? `${yen(Math.round(price / c.sku.packCount))} per unit (${c.sku.packCount}-pack)`
                              : `1個あたり ${yen(Math.round(price / c.sku.packCount))}`}
                          </div>
                        )}
                        <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                          {discInfo.isDiscontinued
                            ? t('販売終了・最終価格', 'Discontinued · Final Price')
                            : isEn
                              ? isEdu
                                ? 'U.S. Edu Price'
                                : 'U.S. Store Price'
                              : `${mode === 'bulk' ? '一括' : '実質'}最安`}
                        </div>
                        {showSaleUI && !discInfo.isDiscontinued && (() => {
                          const saleInfo = buildSkuNewYearSaleInfo(c.p, c.sku, salePhase, discInfo.isDiscontinued);
                          if (!saleInfo) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => onOpenNewYearSale?.()}
                              className="mt-1.5 inline-flex flex-wrap items-center justify-center gap-1 rounded-xl bg-[#f5f5f7] px-2 py-1 text-[10px] font-medium leading-tight tabular-nums text-[#1d1d1f] transition hover:bg-[#ebebf0]"
                            >
                              <Gift className="h-3 w-3 shrink-0 text-[#0071e3]" />
                              <span>
                                初売り2027: {yen(saleInfo.giftCardJpy)}分還元（実質目安 {yen(saleInfo.effectivePriceJpy)}）
                                {saleInfo.specialAirTag ? '＋だるまAirTag' : ''}
                              </span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 追従バー表示判定用のセンチネル */}
          <div ref={stickySentinelRef} aria-hidden="true" className="h-px" data-export-ignore="true" />

          <div className="relative space-y-4 sm:space-y-6">
            {/* ===== スクロール追従 Liquid Glass 機種バー（1本のみ・高さ44〜52px） ===== */}
            {!isExporting && (
              <div data-export-ignore="true" className="sticky top-0 z-40 h-0 pt-2">
                <div
                  className={`${glassCls} absolute inset-x-0 top-2 rounded-2xl transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    showStickyBar ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
                  }`}
                >
                  {/* スマホ: 2列 */}
                  <div className="grid grid-cols-2 gap-3 px-3 py-1.5 md:hidden">
                    {mCols.map((c) => (
                      <div key={c.sel.pid} className="min-w-0 text-center leading-tight">
                        <div className="truncate text-xs font-semibold tracking-tight text-[#1d1d1f]">{c.p.name}</div>
                        <div className="truncate text-[11px] tabular-nums text-[#6e6e73]">
                          {c.sku.label} {isEn ? '·' : '・'} <ApplePrice value={mainPriceOf(c)} className="text-xs font-semibold text-[#1d1d1f]" />
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* PC: テーブル列にそろえた横並び */}
                  <div
                    className="hidden md:grid"
                    style={{ gridTemplateColumns: `10rem repeat(${cols.length}, minmax(0, 1fr))` }}
                  >
                    <div className="flex items-center px-5 py-2.5 text-[11px] font-medium text-[#6e6e73]">
                      {isEn
                        ? isEdu
                          ? 'U.S. Edu Price'
                          : 'U.S. Store Price'
                        : `${mode === 'bulk' ? '一括' : '実質'}最安`}
                    </div>
                    {cols.map((c) => (
                      <div key={c.sel.pid} className="flex min-w-0 items-baseline gap-2 px-5 py-2.5">
                        <span className="truncate text-sm font-semibold tracking-tight text-[#1d1d1f]">{c.p.name}</span>
                        <ApplePrice value={mainPriceOf(c)} className="shrink-0 text-sm font-semibold text-[#1d1d1f]" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ===== スマホ本体: 項目名を上段・2機種の値を下段2列（横スクロールゼロ） ===== */}
            {!isExporting && (
              <div data-export-ignore="true" className="space-y-3 md:hidden">
                {showFlags.tradein && tradeInEst && (
                  <MobileSection
                    title={t('実質追い金・進化点', 'Net Upgrade Cost & Spec Leaps')}
                    subtitle={
                      isEn
                        ? `${tradeInEst.myProduct.name} (${tradeInEst.mySku.label}) Trade-In: −${yen(tradeInEst.activeYen)}`
                        : `${tradeInEst.myProduct.name} ${tradeInEst.mySku.label} 下取り −${yen(tradeInEst.activeYen)}`
                    }
                  >
                    <div className="grid grid-cols-2 gap-3 p-3">
                      {mCols.map((c) => {
                        const u = getUsedData(c);
                        const { appleNewPrice, bestReturnCost, targetUsedPrice } = getCardTradeInProps(c, u);
                        return (
                          <div key={c.sel.pid} className="min-w-0">
                            <TradeInCardOverlay
                              tradeInEst={tradeInEst}
                              targetProduct={c.p}
                              targetSku={c.sku}
                              appleNewPrice={appleNewPrice}
                              lowestUsedPrice={targetUsedPrice}
                              bestReturnCost={bestReturnCost}
                              compact
                              inTable
                            />
                          </div>
                        );
                      })}
                    </div>
                  </MobileSection>
                )}

                <MobileSection title={t('キャリア別価格', 'Apple Store Pricing')} subtitle={modeLabel}>
                  {activeCarrierOrder.map((id) => (
                    <MobileRow key={id} label={carrierLabel(id)} cells={mCols.map((c) => renderCarrierCell(c, id))} />
                  ))}
                </MobileSection>

                {!isEn && (
                  <MobileSection title={t('中古最安', 'Lowest Used')}>
                    <MobileRow
                      label={t('楽天市場・Yahoo!ショッピング横断', 'Rakuten & Yahoo! Shopping')}
                      cells={mCols.map((c) => (
                        <UsedOneLine
                          key={c.sel.pid}
                          u={getUsedData(c)}
                          loading={loadingModalKey === `${c.p.id}__${c.sku.id}`}
                          onOpen={() => openShopComparisonModal(c.p, c.sku)}
                        />
                      ))}
                    />
                  </MobileSection>
                )}

                <MobileSection
                  title={t('スペック比較', 'Spec Comparison')}
                  subtitle={t(`違いがある項目 ${mobileDiffCount}件`, `${mobileDiffCount} differing specs`)}
                  right={<Toggle checked={diffOnly} onChange={setDiffOnly} size="sm" label={t('差分のみ', 'Diff Only')} />}
                >
                  {mobileSpecSections.length === 0 ? (
                    <div className="p-5 text-center text-sm text-[#6e6e73]">
                      {mCols.length < 2
                        ? t(
                            '1機種のみ選択中のため、違いのあるスペック項目はありません',
                            'Only 1 model selected — no spec differences to display.',
                          )
                        : t(
                            '2機種間で異なるスペック項目はありません',
                            'No differing specs between these 2 models.',
                          )}{' '}
                      <button type="button" onClick={() => setDiffOnly(false)} className="font-medium text-[#0071e3] hover:underline">
                        {t('すべて表示', 'Show All')}
                      </button>
                    </div>
                  ) : (
                    mobileSpecSections.map((sec) => (
                      <div key={sec.id}>
                        <div className="bg-[#f5f5f7] px-3 pb-2 pt-5 text-sm font-semibold tracking-tight text-[#1d1d1f]">
                          {sec.title}
                        </div>
                        <div className="divide-y divide-[#e5e5ea]">
                          {sec.rows.map((er) => (
                            <MobileRow
                              key={er.row.key}
                              label={er.row.label}
                              emphasize={er.hasDiff}
                              cells={er.values.map((v, i) => (
                                <span
                                  key={i}
                                  className={er.hasDiff ? 'font-medium text-[#1d1d1f]' : 'text-[#424245]'}
                                >
                                  {v}
                                </span>
                              ))}
                            />
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </MobileSection>
              </div>
            )}

            {/* ===== PC: 左端に項目名列＋右側に各機種列のテーブル ===== */}
            <div
              ref={tableWrapRef}
              data-export-ignore={activeExportScope === 'cards' ? 'true' : undefined}
              className={
                activeExportScope === 'cards'
                  ? 'hidden'
                  : isExporting
                    ? `${card} block overflow-visible`
                    : `${card} hidden overflow-hidden md:block`
              }
            >
              <table ref={tableElRef} className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-40" />
                  {cols.map((c) => <col key={c.sel.pid} />)}
                </colgroup>
                <thead>
                  <tr className="border-b border-[#e5e5ea]">
                    <th className="px-5 py-4 text-left align-bottom text-xs font-medium text-[#6e6e73]">
                      {t('項目', 'Spec / Pricing')}
                    </th>
                    {cols.map((c) => {
                      const discInfo = getSkuDiscontinuedInfo(c.p, c.sku);
                      const connOpts = getProductConnectivityOptions(c.p, c.sku);
                      const hasCustomTableVariant =
                        c.p.skus.length <= 1 ||
                        c.p.category === 'Apple Watch' ||
                        getPackOptions(c.p).length >= 2 ||
                        getDisplayGlassOptions(c.p).length >= 2 ||
                        (c.p.category === 'TV & Home' && connOpts.length >= 2);
                      return (
                        <th key={c.sel.pid} className="px-5 py-4 text-left align-top">
                          <div className="flex items-center gap-1.5 text-base font-semibold tracking-tight text-[#1d1d1f]">
                            <CatIcon cat={c.p.category} className="h-4 w-4 shrink-0 text-[#86868b]" />
                            <span className="truncate">{c.p.name}</span>
                          </div>
                          <div className="mb-2.5 mt-1 flex flex-wrap items-center gap-1.5 text-xs font-normal text-[#6e6e73]">
                            <span>
                              {c.p.generation} {isEn ? '·' : '・'} {c.p.releaseDate}
                              {isEn ? '' : ' 発売'}
                            </span>
                            <span className="inline-flex items-center rounded-full bg-[#f5f5f7] px-2 py-0.5 text-[11px] font-medium text-[#424245]">
                              {discInfo.isDiscontinued
                                ? isEn
                                  ? `Discontinued · Final Price${discInfo.discontinuedDate ? ` (${discInfo.discontinuedDate})` : ''}`
                                  : `終売・最終価格${discInfo.discontinuedDate ? ` (${discInfo.discontinuedDate})` : ''}`
                                : t('現行販売中', 'Current Lineup')}
                            </span>
                          </div>
                          {isExporting ? (
                            <div className="inline-flex items-center rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-semibold text-[#1d1d1f]">
                              {t(`容量・仕様: ${c.sku.label}`, `Config: ${c.sku.label}`)}
                            </div>
                          ) : hasCustomTableVariant ? (
                            <SkuVariantSelector
                              p={c.p}
                              sku={c.sku}
                              onSelectSku={(sid) => setSkuFor(c.sel.pid, sid)}
                            />
                          ) : (
                            <div data-export-ignore="true" className="space-y-2">
                              <select
                                className={`${selectCls} w-full !py-1.5 !text-sm`}
                                value={c.sku.id}
                                aria-label={t(`${c.p.name} の容量・仕様`, `${c.p.name} configuration`)}
                                onChange={(e) => setSkuFor(c.sel.pid, e.target.value)}
                              >
                                {[...c.p.skus].sort(compareSkus).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                              </select>
                              {connOpts.length >= 2 && (
                                <Segmented<string>
                                  size="sm"
                                  fullWidth
                                  value={c.sku.connectivity}
                                  ariaLabel={t(`${c.p.name} の通信方式切り替え`, `Switch ${c.p.name} connectivity`)}
                                  onChange={(conn) => {
                                    const next = findSiblingSkuByConnectivity(c.p, c.sku, conn as ConnectivityType);
                                    if (next) setSkuFor(c.sel.pid, next.id);
                                  }}
                                  options={connOpts.map((conn) => ({ value: conn, label: conn }))}
                                />
                              )}
                            </div>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e5ea]">
                  {showFlags.tradein && tradeInEst && (
                    <>
                      <tr className="bg-[#f5f5f7]">
                        <td colSpan={cols.length + 1} className="px-5 py-2.5 text-xs font-semibold text-[#424245]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {isEn
                                ? `Trade-In & Upgrade Net Cost — ${tradeInEst.myProduct.name} (${tradeInEst.mySku.label}) Est. Payout: −${yen(tradeInEst.activeYen)}`
                                : `買い替え追い金（実質差額）＆スペック進化 — ${tradeInEst.myProduct.name} (${tradeInEst.mySku.label}) 下取り差引: −${yen(tradeInEst.activeYen)}`}
                            </span>
                            <span className="text-xs font-medium text-[#6e6e73]">{tradeInEst.sellModeLabel}</span>
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td className="px-5 py-4 align-top">
                          <div className="text-xs font-semibold text-[#424245]">
                            {t('実質追い金・進化点', 'Net Upgrade & Spec Leaps')}
                          </div>
                          <div className="mt-1 text-xs text-[#86868b]">
                            {t(`${tradeInEst.myProduct.name} から乗換`, `From ${tradeInEst.myProduct.name}`)}
                          </div>
                        </td>
                        {cols.map((c) => {
                          const u = getUsedData(c);
                          const { appleNewPrice, bestReturnCost, targetUsedPrice } = getCardTradeInProps(c, u);
                          return (
                            <td key={c.sel.pid} className="px-5 py-3.5 align-top">
                              <TradeInCardOverlay
                                tradeInEst={tradeInEst}
                                targetProduct={c.p}
                                targetSku={c.sku}
                                appleNewPrice={appleNewPrice}
                                lowestUsedPrice={targetUsedPrice}
                                bestReturnCost={bestReturnCost}
                                compact
                                inTable
                              />
                            </td>
                          );
                        })}
                      </tr>
                    </>
                  )}
                  <tr className="bg-[#f5f5f7]">
                    <td colSpan={cols.length + 1} className="px-5 pb-2.5 pt-5 text-sm font-semibold tracking-tight text-[#1d1d1f]">
                      {t('価格', 'Pricing')} <span className="ml-1 text-xs font-normal text-[#6e6e73]">{modeLabel}</span>
                    </td>
                  </tr>
                  {activeCarrierOrder.map((id) => (
                    <tr key={id}>
                      <td className="px-5 py-4 align-middle text-sm font-medium text-[#424245]">{carrierLabel(id)}</td>
                      {cols.map((c) => {
                        const v = carrierValue(c.sku.carriers[id], mode, mnp);
                        const isMin = !isEn && v != null && cheapest(c).ids.includes(id);
                        return (
                          <td
                            key={c.sel.pid}
                            className={`px-5 py-4 align-top transition-colors ${isMin ? 'bg-[#f5f5f7]/70' : ''}`}
                          >
                            {renderCarrierCell(c, id)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {!isEn && (
                    <tr>
                      <td className="px-5 py-4 align-middle text-sm font-medium text-[#424245]">中古最安</td>
                      {cols.map((c) => (
                        <td key={c.sel.pid} className="px-5 py-4 align-middle">
                          <UsedOneLine
                            u={getUsedData(c)}
                            loading={loadingModalKey === `${c.p.id}__${c.sku.id}`}
                            onOpen={() => openShopComparisonModal(c.p, c.sku)}
                          />
                        </td>
                      ))}
                    </tr>
                  )}
                  <tr>
                    <td colSpan={cols.length + 1} className="px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span className="text-lg font-semibold tracking-tight text-[#1d1d1f]">
                            {t('スペック比較', 'Spec Comparison')}
                          </span>
                          <span className="text-sm text-[#6e6e73]">
                            {isEn
                              ? `${specSections.reduce((n, sec) => n + sec.rows.length, 0)} specs / ${totalDiffSpecCount} differences`
                              : `${specSections.reduce((n, sec) => n + sec.rows.length, 0)}項目 ／ 違いがある項目 ${totalDiffSpecCount}件`}
                          </span>
                        </div>
                        {!isExporting && (
                          <div data-export-ignore="true">
                            <Toggle
                              checked={diffOnly}
                              onChange={setDiffOnly}
                              size="sm"
                              label={t('差分のみ表示（同じ項目を隠す）', 'Differences Only (Hide identical rows)')}
                            />
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                  {specSections.length === 0 ? (
                    <tr>
                      <td colSpan={cols.length + 1} className="p-6 text-center text-sm text-[#6e6e73]">
                        <span>
                          {cols.length < 2
                            ? t(
                                '1機種のみ選択中のため、違いのあるスペック項目はありません',
                                'Only 1 model selected — no spec differences to display.',
                              )
                            : t(
                                '選択中のモデル間で異なるスペック項目はありません',
                                'No differing specs across selected models.',
                              )}
                        </span>{' '}
                        <button type="button" onClick={() => setDiffOnly(false)} className="font-medium text-[#0071e3] hover:underline">
                          {t('（すべて表示に戻す）', '(Show All Specs)')}
                        </button>
                      </td>
                    </tr>
                  ) : (
                    specSections.map((sec) => (
                      <React.Fragment key={sec.id}>
                        <tr className="bg-[#f5f5f7]">
                          <td colSpan={cols.length + 1} className="px-5 pb-2.5 pt-6 text-sm font-semibold tracking-tight text-[#1d1d1f]">
                            {sec.title}
                          </td>
                        </tr>
                        {sec.rows.map((er) => (
                          <tr key={er.row.key}>
                            <td
                              className={`px-5 py-3.5 align-top text-sm ${
                                er.hasDiff ? 'font-semibold text-[#1d1d1f]' : 'font-normal text-[#6e6e73]'
                              }`}
                            >
                              {er.row.label}
                            </td>
                            {cols.map((c, idx) => (
                              <td
                                key={c.sel.pid}
                                className={`break-words px-5 py-3.5 align-top text-sm leading-relaxed ${
                                  er.hasDiff ? 'font-medium text-[#1d1d1f]' : 'text-[#6e6e73]'
                                }`}
                              >
                                {er.values[idx]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </React.Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 画像出力時のみ最下部に表示される出典クレジット＆免責フッター */}
          {isExporting ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e5ea] pt-3.5 text-xs">
              <span className="text-xs text-[#6e6e73]">
                {t(
                  '※価格は税込の目安（キャリア返却プログラム・MNP割引・中古最安値を含む）。条件・時期により実際の金額は異なります。',
                  '* U.S. Apple Store USD pricing shown before tax (Education Store savings require eligibility verification). Trade-in figures are estimates.',
                )}
              </span>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold tracking-tight text-[#1d1d1f]">
                <Apple className="h-3.5 w-3.5 shrink-0" />
                <span>Apple Price Atlas | apple.azarin.me</span>
              </div>
            </div>
          ) : (
            <p data-export-ignore="true" className="flex items-start gap-1.5 px-1 text-xs text-[#6e6e73]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {isEn
                ? isEdu
                  ? 'U.S. Apple Education Store prices are shown in USD before tax and require student/educator eligibility verification (Apple Watch limit: 1 per year). Trade-in and resale values are market estimates.'
                  : 'U.S. Apple Store prices are shown in USD before tax. Trade-in payouts and resale values are market estimates and vary by device condition.'
                : 'キャリア価格・返却時の実質負担額は目安のモデル値です。プログラム条件(回数・手数料・端末状態)により実際の金額は異なります。'}
            </p>
          )}
        </div>
      )}

      {activeShopModal && (
        <UsedShopOffersModal
          product={activeShopModal.p}
          sku={activeShopModal.sku}
          usedInfo={
            usedMap[`${activeShopModal.p.id}__${activeShopModal.sku.id}`] ??
            estimateUsedMarketData(activeShopModal.p, activeShopModal.sku)
          }
          isLoadingLive={loadingModalKey === `${activeShopModal.p.id}__${activeShopModal.sku.id}`}
          onRefreshLive={() => triggerLiveOffersFetch(activeShopModal.p, activeShopModal.sku, true)}
          onClose={() => setActiveShopModal(null)}
        />
      )}
    </div>
  );
});

/* ---------- スマホ2列比較のセクション＆行（項目名を上段・2機種の値を下段2列） ---------- */
function MobileSection({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={`${card} overflow-hidden`}>
      <div className="flex items-center justify-between gap-2 px-3 py-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-tight text-[#1d1d1f]">{title}</h3>
          {subtitle && <p className="truncate text-xs text-[#6e6e73]">{subtitle}</p>}
        </div>
        {right}
      </div>
      <div className="divide-y divide-[#e5e5ea] border-t border-[#e5e5ea]">{children}</div>
    </section>
  );
}

function MobileRow({
  label,
  cells,
  emphasize,
}: {
  label: React.ReactNode;
  cells: React.ReactNode[];
  emphasize?: boolean;
}) {
  return (
    <div className="px-3 py-3">
      <div className={`mb-1.5 text-xs font-medium ${emphasize ? 'text-[#1d1d1f]' : 'text-[#6e6e73]'}`}>{label}</div>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <div key={i} className="min-w-0 break-words text-sm leading-relaxed">
            {cells[i] ?? <span className="text-[#86868b]">—</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default CompareView;

import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CompareView } from './components/CompareView';
import { UsedOffersModal, UsedShopOffersModal } from './components/UsedOffersModal';
import { BudgetSearchModal, BudgetView } from './components/BudgetSearchModal';
import {
  RefurbishedView,
  type RefurbCategoryFilter,
  type RefurbishedDataset,
  type RefurbishedItem,
  type RefurbishedSpecs,
  type RefurbSortKey,
  type RefurbStockStatus,
} from './components/RefurbishedView';
import { TimelineView } from './components/TimelineView';
import CookieConsent, { openCookieSettings } from './components/CookieConsent';
import { FxView, LaunchFxView } from './components/LaunchFxView';
import { DevelopersView } from './components/DevelopersView';
import { PrivacyView, TermsView } from './components/LegalViews';
import { NewYearSaleView } from './components/NewYearSaleView';
import { EventHubView } from './components/EventHubView';
import { NotFoundView } from './components/NotFoundView';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ComposedChart, Bar,
} from 'recharts';
import {
  Smartphone, Tablet, Watch, Laptop, Sun, Moon, TrendingUp, TrendingDown, Minus, Copy, Download,
  Check, Scale, LineChart as LineIcon, Coins, X, Link2, FileSpreadsheet,
  Info, Trophy, Apple, Headphones, Search, ExternalLink, Sparkles, ChevronDown, ChevronUp, ChevronRight, Code2,
  Tv, Glasses, Cable, Gift, GraduationCap, Globe,
} from 'lucide-react';
import { toBlob, toPng } from 'html-to-image';
import {
  estimateUsedMarketData,
  fetchUsedMarketPrice,
  type UsedConditionRank,
  type UsedMarketData,
  type UsedPlatformId,
  type UsedPricing,
  type UsedShopOffer,
} from './usedPrice';
import {
  CARRIER_STORE_URLS as SHARED_CARRIER_STORE_URLS,
  computePerformanceScore as sharedComputePerformanceScore,
  getSkuDiscontinuedInfo as sharedGetSkuDiscontinuedInfo,
  isProductDiscontinued as sharedIsProductDiscontinued,
  normalizeSpecForCompare,
  resolveEffectiveSkuSpec as sharedResolveEffectiveSkuSpec,
  skuRamRank,
  skuStorRank,
  type PerformanceScoreBreakdown,
} from '../scripts/lib/performance-score.mjs';
import {
  parseSalePhaseOverride,
  resolveNewYearSalePhase,
  type NewYearSalePhase,
} from '../scripts/lib/new-year-sale.mjs';
import { resolveActiveEventCampaign } from '../scripts/lib/sale-campaigns.mjs';
import { isKnownWebRoutePathname } from '../scripts/lib/routes.mjs';
import type { SkuEduPricingInfo } from '../scripts/lib/edu-pricing.mjs';
import {
  StoreContext,
  useStore,
  setActiveStoreRuntime,
  getActiveStoreRuntime,
  extractStorePrefixFromPathname,
  buildStorePath,
  resolveStorePrefix,
  formatStoreMoney,
  formatSignedStoreMoney,
  formatStoreAxis,
  buildStorePriceAxis,
  normalizeBudgetForCurrency,
  translateCategoryLabel,
  translatePriceHistoryNoteText,
  translateSpecGroupTitle,
  translateSpecRowLabel,
  translateSpecValueText,
  projectCatalogForStore,
  EDU_ELIGIBILITY_NOTE_EN,
  EDU_ELIGIBILITY_NOTE_JA,
  localizedAppleStoreUrlForCategory,
  type StoreContextValue,
  type StoreLocale,
  type StorePrefix,
  type StoreCurrency,
} from './utils/storeContext';

const appleStoreUrlForCategory = (cat: string) =>
  localizedAppleStoreUrlForCategory(cat, getActiveStoreRuntime());

export type { PerformanceScoreBreakdown };
export { normalizeSpecForCompare };

/* =====================================================================================
 * 1. データスキーマ (TypeScript インターフェース)
 *    外部 JSON は `Dataset` もしくは `Product[]` の形式で読み込めます。
 * ===================================================================================== */

export type CarrierId = 'apple' | 'docomo' | 'au' | 'softbank' | 'rakuten';
export type Category = 'iPhone' | 'iPad' | 'Mac' | 'Apple Watch' | 'Vision' | 'AirPods' | 'TV & Home' | 'アクセサリ' | (string & {});
export type ConnectivityType = 'Wi-Fi' | 'Wi-Fi + Cellular' | 'Wi-Fi + Ethernet' | 'GPS' | 'GPS + Cellular' | 'Cellular' | '-' | (string & {});

/** 価格改定履歴の1点 (Apple Store 直販価格 / 税込円) */
export interface PricePoint {
  date: string;              // YYYY-MM-DD
  event: string;             // 例: "発売時" / "円安に伴う価格改定（値上げ）"
  appleStorePrice: number;   // 日本 Apple Store 税込価格 (JPY) ※英語USDモード時はUSD値
  jpyStorePrice?: number;    // 英語USDモード投影時に保持する元の日本円税込価格
  usdPrice?: number;         // 米国 Apple Store 税抜価格 (USD)
  exchangeRate?: number;     // その日付近の市場為替 (JPY/USD)
  taxRate?: number;          // 当時の消費税率 (省略時 日付から自動判定: 5%/8%/10%)
  marketUsdJpy?: number;     // Frankfurter APIから取得したその日の実際のドル円レート（例：110.4 円）
  impliedAppleRate?: number; // 税抜日本円 ÷ USD価格（例：112.4 円）
  rateDiff?: number;         // impliedAppleRate - marketUsdJpy（実勢為替比 1ドルあたりの上乗せ/割引）
  currentFairJpy?: number;   // 現在の最新ドル円レート(latest)でUSD価格を日本円換算(＋消費税10%)した理論価格
  approx?: boolean;          // 概算値フラグ (要検証)
  confidence?: 'high' | 'medium' | 'low';
  source?: string;           // 出典 URL
  note?: string;
}

/** 返却プログラム (2年返却) の条件 */
export interface ReturnProgram {
  name: string;          // 例: "いつでもカエドキプログラム"
  months: number;        // 利用期間 (月)
  effectiveCost: number; // 返却した場合の実質負担額 (円)
  residualValue?: number;// 免除される残価 (円)
}

/** キャリア別の価格 (1 SKU × 1 キャリア) */
export interface CarrierPrice {
  launchPrice: number;            // 発売時の一括価格
  currentPrice: number;           // 現在の一括価格（終売時は終売時最終価格）
  mnpPrice?: number | null;       // MNP/新規割引適用後の一括価格
  returnProgram?: ReturnProgram | null; // 2年返却プログラム適用時
  isDiscontinued?: boolean;       // 新品販売終了フラグ
  discontinuedDate?: string;      // 販売終了日 (YYYY-MM-DD)
  note?: string;
}

/** 容量・通信方式ごとの SKU */
export interface Sku {
  id: string;
  label: string;                  // 例: "128GB" / "256GB Wi-Fi + Cellular"
  storage: string;
  connectivity: ConnectivityType;
  caseMaterial?: string;          // Apple Watch ケース素材（アルミニウム / チタニウム / ステンレススチール / セラミック / 18Kゴールド）
  frontGlass?: string;            // 前面ガラス・クリスタル（Ion-X前面ガラス / サファイアクリスタル / 標準ガラス / Nano-textureガラス）
  weight?: string;                // 素材・サイズ別の本体重量
  packCount?: number;             // AirTag 等の入り数（1 / 4）
  glassType?: string;             // Studio Display / Pro Display XDR / iPad Pro ガラス仕様
  standType?: string;             // Studio Display スタンド・マウント仕様
  partNumbers?: string[];         // 日本国内向け Apple 純正部品番号（例: MC700J/A, MW123J/A）
  specOverrides?: Record<string, string | string[]>; // 選択中SKUで本体 specs を上書きする動的スペック辞書
  note?: string;
  priceHistory: PricePoint[];
  carriers: Partial<Record<CarrierId, CarrierPrice>>;
  usedPricing?: UsedPricing;      // 楽天市場・Yahoo!ショッピング横断中古最安値データ
  eduPricing?: SkuEduPricingInfo | null;
  regularApplePrice?: number | null;
  eduSavingsAmount?: number | null;
  jpyLaunchPrice?: number | null;
  jpyCurrentPrice?: number | null;
  isDiscontinued?: boolean;       // 新品販売終了フラグ
  discontinuedDate?: string;      // 販売終了日 (YYYY-MM-DD)
  marketUsdJpy?: number;
  impliedAppleRate?: number;
  rateDiff?: number;
  currentFairJpy?: number;
}

export interface Specs {
  soc?: string; cpu?: string; gpu?: string; ram?: string; display?: string; battery?: string; weight?: string;
  connectivity?: string[]; bands?: string; camera?: string; ports?: string; os?: string;
  [extra: string]: string | string[] | undefined;
}

export interface Product {
  id: string;
  category: Category;
  name: string;
  generation: string;
  releaseDate: string;
  specs: Specs;
  skus: Sku[];
  detail?: boolean;       // 詳細価格データ(改定履歴/キャリア価格)あり。省略時は自動判定
  priceResearched?: boolean; // 価格履歴リサーチ済み
  isDiscontinued?: boolean;       // 新品販売終了フラグ
  discontinuedDate?: string;      // 販売終了日 (YYYY-MM-DD)
  marketUsdJpy?: number;
  impliedAppleRate?: number;
  rateDiff?: number;
  currentFairJpy?: number;
}

export interface Dataset {
  schemaVersion: 1;
  meta?: { title?: string; generatedAt?: string; latestUsdJpy?: number; latestFxDate?: string; disclaimer?: string; [k: string]: unknown };
  products: Product[];
}

export const DEFAULT_LATEST_USD_JPY = 152.8;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 日付（YYYY-MM-DD）に応じて日本の消費税率を自動判定:
 * - 2019-10-01 以降：10% (jpy / 1.10)
 * - 2014-04-01 〜 2019-09-30：8% (jpy / 1.08)
 * - 1997-04-01 〜 2014-03-31：5% (jpy / 1.05)
 */
export function taxRateAt(date: string): number {
  if (date >= '2019-10-01') return 0.10;
  if (date >= '2014-04-01') return 0.08;
  if (date >= '1997-04-01') return 0.05;
  return 0.03;
}

export function enrichPricePointFx(pt: PricePoint, latestUsdJpy = DEFAULT_LATEST_USD_JPY): PricePoint {
  const taxRate = pt.taxRate ?? taxRateAt(pt.date);
  const marketUsdJpy = pt.marketUsdJpy ?? (pt.exchangeRate != null ? round1(pt.exchangeRate) : undefined);
  const usd = pt.usdPrice != null && pt.usdPrice > 0 ? pt.usdPrice : undefined;
  const impliedAppleRate =
    pt.impliedAppleRate ?? (usd != null ? round1(pt.appleStorePrice / (1 + taxRate) / usd) : undefined);
  const rateDiff =
    pt.rateDiff ?? (impliedAppleRate != null && marketUsdJpy != null ? round1(impliedAppleRate - marketUsdJpy) : undefined);
  const currentFairJpy =
    pt.currentFairJpy ?? (usd != null ? Math.round(usd * latestUsdJpy * 1.10) : undefined);
  return {
    ...pt,
    taxRate,
    ...(marketUsdJpy != null ? { exchangeRate: marketUsdJpy, marketUsdJpy } : {}),
    ...(impliedAppleRate != null ? { impliedAppleRate } : {}),
    ...(rateDiff != null ? { rateDiff } : {}),
    ...(currentFairJpy != null ? { currentFairJpy } : {}),
  };
}

/* =====================================================================================
 * 2. 初期搭載サンプルデータ
 *    ※ Apple Store 価格は公開情報ベースですが、一部は概算(approx)です。キャリア価格は
 *      キャリアごとの係数・割引額から作ったモデル値(目安)で、実際の価格とは異なります。
 * ===================================================================================== */

type H = [date: string, event: string, jpy: number, usd: number, fx: number, approx?: boolean];
const hist = (rows: H[]): PricePoint[] =>
  rows.map(([date, event, appleStorePrice, usdPrice, exchangeRate, approx]) =>
    enrichPricePointFx({
      date, event, appleStorePrice, usdPrice, exchangeRate, marketUsdJpy: exchangeRate, ...(approx ? { approx: true } : {}),
    }),
  );

type CarrierKey = Exclude<CarrierId, 'apple'>;
interface Profile { mult: number; mnp: number; residual: number; program: string; months: number }
const PROFILES: Record<'phone' | 'tablet' | 'watch', Partial<Record<CarrierKey, Profile>>> = {
  phone: {
    docomo: { mult: 1.19, mnp: 22000, residual: 0.42, program: 'いつでもカエドキプログラム', months: 23 },
    au: { mult: 1.17, mnp: 22000, residual: 0.5, program: 'スマホトクするプログラム', months: 24 },
    softbank: { mult: 1.18, mnp: 21600, residual: 0.5, program: '新トクするサポート', months: 24 },
    rakuten: { mult: 1.02, mnp: 20000, residual: 0.5, program: '楽天モバイル買い替え超トクプログラム', months: 24 },
  },
  tablet: {
    docomo: { mult: 1.15, mnp: 0, residual: 0.5, program: 'いつでもカエドキプログラム', months: 23 },
    au: { mult: 1.14, mnp: 0, residual: 0.52, program: 'スマホトクするプログラム', months: 24 },
    softbank: { mult: 1.15, mnp: 0, residual: 0.51, program: '新トクするサポート', months: 24 },
  },
  watch: {
    docomo: { mult: 1.13, mnp: 0, residual: 0.49, program: 'いつでもカエドキプログラム', months: 23 },
    au: { mult: 1.11, mnp: 0, residual: 0.5, program: 'スマホトクするプログラム', months: 24 },
    softbank: { mult: 1.12, mnp: 0, residual: 0.5, program: '新トクするサポート', months: 24 },
    rakuten: { mult: 1.03, mnp: 0, residual: 0.5, program: '楽天モバイル買い替え超トクプログラム', months: 24 },
  },
};
const r5 = (n: number) => Math.round(n / 5) * 5;

function mkCarriers(h: PricePoint[], kind: 'phone' | 'tablet' | 'watch'): Sku['carriers'] {
  const first = h[0].appleStorePrice, last = h[h.length - 1].appleStorePrice;
  const out: Sku['carriers'] = {};
  (Object.keys(PROFILES[kind]) as CarrierKey[]).forEach((c) => {
    const p = PROFILES[kind][c];
    if (!p) return;
    const current = r5(last * p.mult);
    out[c] = {
      launchPrice: r5(first * p.mult),
      currentPrice: current,
      mnpPrice: p.mnp > 0 ? Math.max(current - p.mnp, 0) : null,
      returnProgram: p.residual > 0
        ? { name: p.program, months: p.months, effectiveCost: r5(current * (1 - p.residual)), residualValue: r5(current * p.residual) }
        : null,
    };
  });
  return out;
}

const mkSku = (id: string, label: string, storage: string, connectivity: ConnectivityType, rows: H[],
  carrierKind: 'phone' | 'tablet' | 'watch' | null): Sku => {
  const priceHistory = hist(rows);
  return { id, label, storage, connectivity, priceHistory, carriers: carrierKind ? mkCarriers(priceHistory, carrierKind) : {} };
};

const L = '発売時';
const HIKE = '円安に伴う価格改定（値上げ）';
const NEXTGEN = '次世代発表に伴う価格改定（値下げ）';

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'iphone-13', category: 'iPhone', name: 'iPhone 13', generation: '第14世代 (2021)', releaseDate: '2021-09-24',
    specs: {
      soc: 'A15 Bionic (6コアCPU / 4コアGPU)', ram: '4GB', display: '6.1インチ Super Retina XDR OLED 2532×1170 (460ppi / 60Hz)',
      battery: '3,227mAh (ビデオ再生 最大19時間)', weight: '174g',
      connectivity: ['5G (Sub-6 / mmWave)', 'Wi-Fi 6', 'Bluetooth 5.0', 'nano-SIM + eSIM'],
      bands: '5G: n1/n3/n5/n28/n41/n77/n78/n79 ほか, mmWave n257/n258/n260/n261', camera: '12MP デュアル (広角+超広角)', ports: 'Lightning', os: 'iOS 15 〜',
    },
    skus: [
      mkSku('128', '128GB', '128GB', '-', [
        ['2021-09-24', L, 98800, 799, 110.5], ['2022-07-01', HIKE, 117800, 799, 136.0],
        ['2022-09-08', NEXTGEN, 107800, 699, 143.5],
      ], 'phone'),
      mkSku('256', '256GB', '256GB', '-', [
        ['2021-09-24', L, 110800, 899, 110.5], ['2022-07-01', HIKE, 129800, 899, 136.0],
        ['2022-09-08', NEXTGEN, 119800, 799, 143.5, true],
      ], 'phone'),
      mkSku('512', '512GB', '512GB', '-', [
        ['2021-09-24', L, 134800, 1099, 110.5], ['2022-07-01', HIKE, 153800, 1099, 136.0],
        ['2022-09-08', NEXTGEN, 143800, 999, 143.5, true],
      ], 'phone'),
    ],
  },
  {
    id: 'iphone-14', category: 'iPhone', name: 'iPhone 14', generation: '第15世代 (2022)', releaseDate: '2022-09-16',
    specs: {
      soc: 'A15 Bionic (6コアCPU / 5コアGPU)', ram: '6GB', display: '6.1インチ Super Retina XDR OLED 2532×1170 (460ppi / 60Hz)',
      battery: '3,279mAh (ビデオ再生 最大20時間)', weight: '172g',
      connectivity: ['5G (Sub-6 / mmWave)', 'Wi-Fi 6', 'Bluetooth 5.3', 'nano-SIM + eSIM', '衝突事故検出 / 衛星SOS'],
      bands: '5G: n1/n3/n5/n28/n41/n77/n78/n79 ほか, mmWave n257/n258/n260/n261', camera: '12MP デュアル (f/1.5 広角+超広角)', ports: 'Lightning', os: 'iOS 16 〜',
    },
    skus: [
      mkSku('128', '128GB', '128GB', '-', [
        ['2022-09-16', L, 119800, 799, 143.5], ['2023-09-13', NEXTGEN, 112800, 699, 147.5, true],
      ], 'phone'),
      mkSku('256', '256GB', '256GB', '-', [
        ['2022-09-16', L, 134800, 899, 143.5], ['2023-09-13', NEXTGEN, 127800, 799, 147.5, true],
      ], 'phone'),
      mkSku('512', '512GB', '512GB', '-', [
        ['2022-09-16', L, 164800, 1099, 143.5], ['2023-09-13', NEXTGEN, 157800, 999, 147.5, true],
      ], 'phone'),
    ],
  },
  {
    id: 'iphone-15', category: 'iPhone', name: 'iPhone 15', generation: '第16世代 (2023)', releaseDate: '2023-09-22',
    specs: {
      soc: 'A16 Bionic (6コアCPU / 5コアGPU)', ram: '6GB', display: '6.1インチ Super Retina XDR OLED 2556×1179 (460ppi / 60Hz) Dynamic Island',
      battery: '3,349mAh (ビデオ再生 最大20時間)', weight: '171g',
      connectivity: ['5G (Sub-6 / mmWave)', 'Wi-Fi 6', 'Bluetooth 5.3', 'UWB 第2世代', 'nano-SIM + eSIM'],
      bands: '5G: n1/n3/n5/n28/n41/n77/n78/n79 ほか, mmWave n257/n258/n260/n261', camera: '48MP メイン + 12MP 超広角', ports: 'USB-C (USB 2)', os: 'iOS 17 〜',
    },
    skus: [
      mkSku('128', '128GB', '128GB', '-', [
        ['2023-09-22', L, 124800, 799, 148.5], ['2024-09-10', NEXTGEN, 112800, 699, 142.5, true],
      ], 'phone'),
      mkSku('256', '256GB', '256GB', '-', [
        ['2023-09-22', L, 139800, 899, 148.5], ['2024-09-10', NEXTGEN, 127800, 799, 142.5, true],
      ], 'phone'),
      mkSku('512', '512GB', '512GB', '-', [
        ['2023-09-22', L, 169800, 1099, 148.5], ['2024-09-10', NEXTGEN, 157800, 999, 142.5, true],
      ], 'phone'),
    ],
  },
  {
    id: 'iphone-16', category: 'iPhone', name: 'iPhone 16', generation: '第17世代 (2024)', releaseDate: '2024-09-20',
    specs: {
      soc: 'A18 (6コアCPU / 5コアGPU)', ram: '8GB', display: '6.1インチ Super Retina XDR OLED 2556×1179 (460ppi / 60Hz)',
      battery: '3,561mAh (ビデオ再生 最大22時間)', weight: '170g',
      connectivity: ['5G (Sub-6 / mmWave)', 'Wi-Fi 7', 'Bluetooth 5.3', 'UWB 第2世代', 'nano-SIM + eSIM', 'Apple Intelligence'],
      bands: '5G: n1/n3/n5/n28/n41/n77/n78/n79 ほか, mmWave n257/n258/n260/n261', camera: '48MP Fusion + 12MP 超広角', ports: 'USB-C (USB 2)', os: 'iOS 18 〜',
    },
    skus: [
      mkSku('128', '128GB', '128GB', '-', [['2024-09-20', L, 124800, 799, 143.0]], 'phone'),
      mkSku('256', '256GB', '256GB', '-', [['2024-09-20', L, 139800, 899, 143.0]], 'phone'),
      mkSku('512', '512GB', '512GB', '-', [['2024-09-20', L, 169800, 1099, 143.0]], 'phone'),
    ],
  },
  {
    id: 'ipad-10', category: 'iPad', name: 'iPad (第10世代)', generation: '第10世代 (2022)', releaseDate: '2022-10-26',
    specs: {
      soc: 'A14 Bionic', ram: '4GB', display: '10.9インチ Liquid Retina 2360×1640 (264ppi)', battery: '28.6Wh (Wi-Fiで最大10時間)', weight: '477g (Wi-Fi) / 481g (Cellular)',
      connectivity: ['Wi-Fi 6', 'Bluetooth 5.2', '5G Sub-6 (Cellularモデル)', 'eSIM'], bands: '5G: n1/n2/n3/n5/n7/n8/n12/n20/n25/n28/n30/n38/n40/n41/n66/n77/n78/n79 (Cellular)',
      camera: '12MP 広角 / 12MP 横向き前面', ports: 'USB-C', os: 'iPadOS 16 〜',
    },
    skus: [
      mkSku('64-wifi', '64GB Wi-Fi', '64GB', 'Wi-Fi', [
        ['2022-10-26', L, 68800, 449, 148.0], ['2024-05-15', '新型iPad発表に伴う価格改定（値下げ）', 58800, 349, 156.0, true],
      ], null),
      mkSku('64-cell', '64GB Wi-Fi + Cellular', '64GB', 'Wi-Fi + Cellular', [
        ['2022-10-26', L, 92800, 599, 148.0], ['2024-05-15', '新型iPad発表に伴う価格改定（値下げ）', 82800, 499, 156.0, true],
      ], 'tablet'),
      mkSku('256-wifi', '256GB Wi-Fi', '256GB', 'Wi-Fi', [
        ['2022-10-26', L, 84800, 599, 148.0], ['2024-05-15', '新型iPad発表に伴う価格改定（値下げ）', 74800, 499, 156.0, true],
      ], null),
    ],
  },
  {
    id: 'ipad-air-11-m2', category: 'iPad', name: 'iPad Air 11インチ (M2)', generation: 'M2 (2024)', releaseDate: '2024-05-15',
    specs: {
      soc: 'Apple M2 (8コアCPU / 10コアGPU)', ram: '8GB', display: '11インチ Liquid Retina 2360×1640 (264ppi / P3)', battery: '28.93Wh (Wi-Fiで最大10時間)', weight: '462g (Wi-Fi) / 462g (Cellular)',
      connectivity: ['Wi-Fi 6E', 'Bluetooth 5.3', '5G Sub-6 (Cellularモデル)', 'eSIM'], bands: '5G: n1/n2/n3/n5/n7/n8/n12/n20/n25/n28/n30/n38/n40/n41/n66/n77/n78/n79 (Cellular)',
      camera: '12MP 広角 / 12MP 横向き前面', ports: 'USB-C (USB 3 / 10Gb/s)', os: 'iPadOS 17 〜',
    },
    skus: [
      mkSku('128-wifi', '128GB Wi-Fi', '128GB', 'Wi-Fi', [['2024-05-15', L, 98800, 599, 156.0]], null),
      mkSku('128-cell', '128GB Wi-Fi + Cellular', '128GB', 'Wi-Fi + Cellular', [['2024-05-15', L, 128800, 749, 156.0, true]], 'tablet'),
      mkSku('256-wifi', '256GB Wi-Fi', '256GB', 'Wi-Fi', [['2024-05-15', L, 118800, 699, 156.0]], null),
    ],
  },
  {
    id: 'watch-s10', category: 'Apple Watch', name: 'Apple Watch Series 10', generation: 'Series 10 (2024)', releaseDate: '2024-09-20',
    specs: {
      soc: 'S10 SiP (64bit デュアルコア)', ram: '非公開', display: '42mm: 374×446 / 46mm: 416×496 常時表示広視野角 LTPO3 OLED', battery: '通常使用 最大18時間 (急速充電 30分で約80%)', weight: '30g (42mm アルミ GPS)',
      connectivity: ['GPS (L1 + L5)', '4G LTE (Cellularモデル)', 'Wi-Fi 4', 'Bluetooth 5.3', 'UWB', 'eSIM'], bands: 'LTE: B1/B3/B5/B8/B18/B19/B26/B28 ほか',
      camera: '—', ports: '磁気急速充電', os: 'watchOS 11 〜',
    },
    skus: [
      mkSku('42-gps', '42mm GPS', '64GB', 'GPS', [['2024-09-20', L, 59800, 399, 143.0]], null),
      mkSku('42-cell', '42mm GPS + Cellular', '64GB', 'GPS + Cellular', [['2024-09-20', L, 74800, 499, 143.0]], 'watch'),
    ],
  },
  {
    id: 'mba-13-m2', category: 'Mac', name: 'MacBook Air 13インチ (M2)', generation: 'M2 (2022)', releaseDate: '2022-07-15',
    specs: {
      soc: 'Apple M2 (8コアCPU / 8コアGPU)', ram: '8GB', display: '13.6インチ Liquid Retina 2560×1664 (224ppi)', battery: '52.6Wh (ビデオ再生 最大18時間)', weight: '1.24kg',
      connectivity: ['Wi-Fi 6', 'Bluetooth 5.0'], bands: '—', camera: '1080p FaceTime HD', ports: 'MagSafe 3 / Thunderbolt 3 (USB 4) ×2 / 3.5mmジャック', os: 'macOS Monterey 〜',
    },
    skus: [
      mkSku('8-256', '8GB / 256GB SSD', '256GB', '-', [
        ['2022-07-15', L, 164800, 1199, 138.0], ['2024-03-08', 'M3搭載モデル発表に伴う価格改定（値下げ）', 148800, 999, 149.0],
      ], null),
      mkSku('8-512', '8GB / 512GB SSD', '512GB', '-', [
        ['2022-07-15', L, 198800, 1499, 138.0, true], ['2024-03-08', 'M3搭載モデル発表に伴う価格改定（値下げ）', 178800, 1199, 149.0, true],
      ], null),
    ],
  },
];

// AppleDB 連携用の機種ID (specs.identifier) と販売終了日の初期値
const APPLEDB_IDS: Record<string, string> = {
  'iphone-13': 'iPhone14,5', 'iphone-14': 'iPhone14,7', 'iphone-15': 'iPhone15,4', 'iphone-16': 'iPhone17,3',
  'ipad-10': 'iPad13,18', 'watch-s10': 'Watch7,8',
};
const SAMPLE_DISCONTINUED: Record<string, string> = {
  'iphone-13': '2024-09-10', 'iphone-14': '2025-09-10', 'iphone-15': '2026-09-10',
  'ipad-10': '2025-03-05', 'ipad-air-11-m2': '2025-03-05', 'watch-s10': '2025-09-10', 'mba-13-m2': '2025-03-06',
};
SAMPLE_PRODUCTS.forEach((p) => {
  if (APPLEDB_IDS[p.id]) p.specs.identifier = APPLEDB_IDS[p.id];
  if (SAMPLE_DISCONTINUED[p.id]) p.specs.discontinued = SAMPLE_DISCONTINUED[p.id];
});

const BUILTIN_DATASET: Dataset = {
  schemaVersion: 1,
  meta: {
    title: 'Apple Price Atlas サンプルデータ',
    generatedAt: '2026-10-31',
    disclaimer: 'Apple Store価格は公開情報ベース(概算はapprox=true)。キャリア価格はモデル算出の目安値です。必ず公式サイトで確認してください。',
  },
  products: SAMPLE_PRODUCTS,
};

/* =====================================================================================
 * 3. ユーティリティ
 * ===================================================================================== */

const TAX = 1.1;
const CARRIER_ORDER: CarrierId[] = ['apple', 'docomo', 'au', 'softbank', 'rakuten'];
const CARRIER_META: Record<CarrierId, { label: string; labelEn: string; light: string; dark: string }> = {
  apple: { label: 'Apple Store', labelEn: 'Apple Store', light: '#27272a', dark: '#d4d4d8' },
  docomo: { label: 'docomo', labelEn: 'docomo', light: '#99525e', dark: '#b87682' },
  au: { label: 'au', labelEn: 'au', light: '#a66b46', dark: '#c28c69' },
  softbank: { label: 'SoftBank', labelEn: 'SoftBank', light: '#5c738a', dark: '#8fa4b8' },
  rakuten: { label: '楽天モバイル', labelEn: 'Rakuten Mobile', light: '#8f567a', dark: '#b37da0' },
};
const carrierLabelOf = (id: CarrierId, locale: StoreLocale = getActiveStoreRuntime().locale) =>
  locale === 'en' ? CARRIER_META[id].labelEn : CARRIER_META[id].label;

const ThemeCtx = createContext(false);
const useDark = () => useContext(ThemeCtx);
const carrierColor = (id: CarrierId, dark: boolean) => (dark ? CARRIER_META[id].dark : CARRIER_META[id].light);

const yen = (n: number | null | undefined) => formatStoreMoney(n);
export function ApplePrice({
  value,
  yenClassName = 'text-[0.65em] font-medium mr-0.5',
  className = '',
}: {
  value: number | null | undefined;
  yenClassName?: string;
  className?: string;
}) {
  const { currency } = useStore();
  if (value == null || !Number.isFinite(value)) return <span className={`tabular-nums tracking-tight ${className}`}>—</span>;
  const neg = value < 0;
  const sym = currency === 'USD' ? '$' : '¥';
  const formatted = Math.abs(Math.round(value)).toLocaleString(currency === 'USD' ? 'en-US' : 'ja-JP');
  return (
    <span className={`inline-flex items-baseline tabular-nums tracking-tight ${className}`}>
      {neg && <span>−</span>}
      <span className={yenClassName}>{sym}</span>
      <span>{formatted}</span>
    </span>
  );
}
const signedYen = (n: number) => formatSignedStoreMoney(n);
const signedPct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toFixed(1)}%`;
const ts = (d: string) => Date.parse(d + 'T00:00:00Z');
const ym = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const ymJp = (t: number) => {
  const d = new Date(t);
  return getActiveStoreRuntime().locale === 'en'
    ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    : `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月`;
};
const lastOf = <T,>(a: T[]) => a[a.length - 1];
const rawJpyPriceOf = (p: PricePoint) => p.jpyStorePrice ?? p.appleStorePrice;
const impliedRate = (p: PricePoint) =>
  p.impliedAppleRate ?? (p.usdPrice ? round1(rawJpyPriceOf(p) / (1 + (p.taxRate ?? taxRateAt(p.date))) / p.usdPrice) : undefined);
const marketRate = (p: PricePoint) => p.marketUsdJpy ?? p.exchangeRate;
const rateDiffVal = (p: PricePoint) => {
  if (p.rateDiff != null) return p.rateDiff;
  const ar = impliedRate(p), mr = marketRate(p);
  return ar != null && mr != null ? round1(ar - mr) : undefined;
};
const fairJpyVal = (p: PricePoint, latestUsdJpy = DEFAULT_LATEST_USD_JPY) =>
  p.currentFairJpy ?? (p.usdPrice ? Math.round(p.usdPrice * latestUsdJpy * 1.10) : undefined);
const signedRate = (n: number) =>
  getActiveStoreRuntime().locale === 'en'
    ? `${n > 0 ? '+' : n < 0 ? '−' : '±'}¥${Math.abs(n).toFixed(1)}`
    : `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toFixed(1)}円`;

/** グラフ縦軸用の通貨フォーマット */
function yenAxis(v: number): string {
  return formatStoreAxis(v);
}

/** 価格配列から通貨に応じた縦軸 domain と ticks を算出する */
function buildYenAxis(values: number[]): { domain: [number, number]; ticks: number[] } {
  return buildStorePriceAxis(values);
}

interface DeviceTimelinePoint {
  t: number;
  date: string;
  price: number;
  event: string;
  diff: number;
  isStart?: boolean;
  isEnd?: boolean;
  isOngoing?: boolean;
  pt: PricePoint;
}

/**
 * 各デバイス・SKUの価格履歴から、左端=発売時、右端=販売終了日(現行機は現在)となるグラフ用データと横軸目盛りを生成する
 */
function buildDeviceTimeline(p: Product, sku: Sku) {
  const h = sku.priceHistory;
  const last = lastOf(h);
  const isEndEv = (ev: string, note?: string, idx?: number) =>
    /販売終了|終売|\bdiscontinued\b/i.test(ev) ||
    ((idx ?? 0) > 0 && (ev === '容量ラインナップ変更' || ev === 'Storage Lineup Change') && /終了|廃止|移行|discontinued/i.test(note ?? ''));
  const lastIsEnd = isEndEv(last.event, last.note, h.length - 1);
  const specDisc = typeof p.specs.discontinued === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.specs.discontinued) ? p.specs.discontinued : undefined;
  const siblingDisc = p.skus.flatMap((k) => k.priceHistory).find((x) => /販売終了|終売|\bdiscontinued\b/i.test(x.event))?.date;
  const endDate = lastIsEnd ? last.date : (specDisc && specDisc >= last.date ? specDisc : siblingDisc && siblingDisc >= last.date ? siblingDisc : undefined);
  const isDiscontinued = !!endDate;

  const points: DeviceTimelinePoint[] = h.map((x, idx) => ({
    t: ts(x.date),
    date: x.date,
    price: x.appleStorePrice,
    event: x.event,
    diff: idx > 0 ? x.appleStorePrice - h[idx - 1].appleStorePrice : 0,
    isStart: idx === 0,
    isEnd: idx === h.length - 1 && isDiscontinued && endDate === x.date,
    pt: x,
  }));

  if (isDiscontinued && endDate && endDate > last.date) {
    const discLabel = getActiveStoreRuntime().locale === 'en' ? 'Discontinued' : 'Apple Store販売終了';
    const endPt: PricePoint = { ...last, date: endDate, event: discLabel };
    points.push({
      t: ts(endDate),
      date: endDate,
      price: last.appleStorePrice,
      event: discLabel,
      diff: 0,
      isEnd: true,
      pt: endPt,
    });
  } else if (!isDiscontinued) {
    const endT = Math.max(Date.now(), ts(last.date));
    const endD = new Date(endT).toISOString().slice(0, 10);
    const curLabel = getActiveStoreRuntime().locale === 'en' ? 'Current (On Sale)' : '現在 (販売中)';
    if (endD > last.date || points.length === 1) {
      const nowPt: PricePoint = { ...last, date: endD, event: curLabel };
      points.push({
        t: endT,
        date: endD,
        price: last.appleStorePrice,
        event: curLabel,
        diff: 0,
        isOngoing: true,
        pt: nowPt,
      });
    } else {
      points[points.length - 1].isOngoing = true;
    }
  }

  const minT = points[0].t;
  const maxT = points[points.length - 1].t;
  const spanDays = (maxT - minT) / 864e5;
  const stepCount = spanDays <= 90 ? 1 : spanDays <= 240 ? 2 : spanDays <= 600 ? 3 : 4;
  const xTicks: number[] = [];
  if (maxT <= minT) {
    xTicks.push(minT);
  } else {
    for (let i = 0; i <= stepCount; i++) {
      xTicks.push(Math.round(minT + ((maxT - minT) * i) / stepCount));
    }
  }

  const formatXTick = (t: number) => {
    const isEn = getActiveStoreRuntime().locale === 'en';
    if (maxT > minT && Math.abs(t - maxT) < 1000) {
      return isDiscontinued
        ? `${ym(t)} (${isEn ? 'Disc.' : '販売終了'})`
        : `${ym(t)} (${isEn ? 'Now' : '現在'})`;
    }
    if (Math.abs(t - minT) < 1000) {
      return `${ym(t)} (${isEn ? 'Launch' : '発売'})`;
    }
    return ym(t);
  };

  return {
    points,
    minT,
    maxT,
    xTicks,
    formatXTick,
    isDiscontinued,
    startDate: points[0].date,
    endDate: points[points.length - 1].date,
  };
}
/** 価格データを持つSKU / 製品か */
const skuPriced = (s: Sku) => s.priceHistory.length > 0;
const pricedSkus = (p: Product) => p.skus.filter(skuPriced);
const hasPrice = (p: Product) => p.skus.some(skuPriced);
/** 詳細価格データ(複数回の改定 or キャリア価格)があるか */
const hasDetail = (p: Product) => hasPrice(p) && (!!p.detail || !!p.priceResearched) || p.skus.some((s) => new Set(s.priceHistory.map((h) => h.appleStorePrice)).size > 1 || Object.keys(s.carriers).some((k) => k !== 'apple'));

const CATEGORY_ORDER = ['iPhone', 'iPad', 'Mac', 'Apple Watch', 'Vision', 'AirPods', 'TV & Home', 'アクセサリ'] as const;
const catRank = (c: string): number => {
  const idx = (CATEGORY_ORDER as readonly string[]).indexOf(c);
  return idx >= 0 ? idx : CATEGORY_ORDER.length;
};
const sortCategories = (cats: string[]): string[] =>
  [...cats].sort((a, b) => catRank(a) - catRank(b) || a.localeCompare(b, 'ja'));

function skuMaterialRank(mat = ''): number {
  switch (mat) {
    case 'アルミニウム': return 1;
    case 'ステンレススチール': return 2;
    case 'チタニウム': return 3;
    case 'セラミック': return 4;
    case '18Kゴールド': return 5;
    default: return 0;
  }
}

function skuGlassRank(glass = '', storage = ''): number {
  const g = `${glass} ${storage}`;
  if (/Nano-texture/i.test(g)) return 2;
  if (/標準ガラス/.test(g)) return 1;
  return 0;
}

function skuStandRank(stand = '', label = ''): number {
  const s = `${stand} ${label}`;
  if (/高さ/.test(s)) return 3;
  if (/VESA/i.test(s)) return 2;
  if (/傾き/.test(s)) return 1;
  return 0;
}

function skuConnRank(conn = ''): number {
  const c = String(conn).toUpperCase();
  if (!c || c === '-') return 0;
  if (c === 'WI-FI' || c === 'GPS') return 1;
  if (c.includes('ETHERNET') || c.includes('CELLULAR')) return 2;
  return 3;
}

function skuMmRank(label = ''): number {
  const m = String(label).match(/(\d+)\s*mm/i);
  return m ? parseInt(m[1], 10) : 0;
}

function skuBasePriceRank(sku: Sku): number {
  return sku.priceHistory?.[0]?.appleStorePrice ?? sku.carriers?.apple?.launchPrice ?? 0;
}

function compareSkus(a: Sku, b: Sku): number {
  return (
    skuMaterialRank(a.caseMaterial) - skuMaterialRank(b.caseMaterial) ||
    skuMmRank(a.label) - skuMmRank(b.label) ||
    (a.packCount ?? 0) - (b.packCount ?? 0) ||
    skuConnRank(a.connectivity) - skuConnRank(b.connectivity) ||
    skuRamRank(a.label, a.storage, a.specOverrides) - skuRamRank(b.label, b.storage, b.specOverrides) ||
    skuStorRank(a.label, a.storage) - skuStorRank(b.label, b.storage) ||
    skuGlassRank(a.glassType, a.storage) - skuGlassRank(b.glassType, b.storage) ||
    skuStandRank(a.standType, a.label) - skuStandRank(b.standType, b.label) ||
    skuBasePriceRank(a) - skuBasePriceRank(b) ||
    String(a.label).localeCompare(String(b.label), 'ja', { numeric: true })
  );
}

function deviceSubfamilyRank(p: Product): number {
  const n = String(p.name ?? '').normalize('NFKC');
  switch (p.category) {
    case 'iPhone':
      if (/\bSE\b/i.test(n)) return 1;
      if (/^iPhone\s*\d+e\b/i.test(n)) return 2;
      if (/\bmini\b/i.test(n)) return 3;
      if (/\bPlus\b/i.test(n)) return 5;
      if (/\bAir\b/i.test(n)) return 6;
      if (/\bPro\s+Max\b/i.test(n)) return 8;
      if (/\bPro\b/i.test(n)) return 7;
      if (/\b(Ultra|Duo)\b/i.test(n)) return 9;
      return 4;
    case 'iPad':
      if (/\bmini\b/i.test(n)) return 2;
      if (/\bAir\b/i.test(n)) return 3;
      if (/\bPro\b/i.test(n)) return 4;
      return 1;
    case 'Apple Watch':
      if (/\bSE\b/i.test(n)) return 1;
      if (/\bUltra\b/i.test(n)) return 3;
      return 2;
    case 'Mac':
      if (/^(?:MacBook\s*(?:Neo|\(|$)|iBook)/i.test(n)) return 1;
      if (/^MacBook\s*Air/i.test(n)) return 2;
      if (/^(?:MacBook\s*Pro|PowerBook)/i.test(n)) return 3;
      if (/^iMac\s*Pro/i.test(n)) return 5;
      if (/^(?:iMac|eMac)/i.test(n)) return 4;
      if (/^Mac\s*mini/i.test(n)) return 6;
      if (/^Mac\s*Studio/i.test(n)) return 7;
      if (/^(?:Mac\s*Pro|Power\s*Mac)/i.test(n)) return 8;
      return 9;
    case 'AirPods':
      if (/\bMax\b/i.test(n)) return 4;
      if (/\bPro\b/i.test(n)) return 3;
      if (/Noise|Wireless/i.test(n)) return 2;
      return 1;
    case 'TV & Home':
      if (/HomePod\s*mini/i.test(n)) return 1;
      if (/HomePod/i.test(n)) return 2;
      if (/HomeView/i.test(n)) return 3;
      if (/Apple\s*TV\s*HD/i.test(n)) return 4;
      return 5;
    case 'アクセサリ':
      if (/AirTag/i.test(n)) return 1;
      if (/Pencil/i.test(n)) return 2;
      if (/Studio\s*Display/i.test(n)) return 3;
      if (/Pro\s*Display/i.test(n)) return 4;
      return 5;
    default:
      return 5;
  }
}

function screenSizeRank(name = ''): number {
  const m = String(name).normalize('NFKC').match(/(\d+(?:\.\d+)?)\s*(?:インチ|-inch|mm)\b/i);
  return m ? parseFloat(m[1]) : 0;
}

function chipTierRank(name = ''): number {
  const n = String(name).normalize('NFKC');
  if (/\bM\d+\s+Ultra\b/i.test(n)) return 4;
  if (/\bM\d+\s+Max\b/i.test(n)) return 3;
  if (/\bM\d+\s+Pro\b/i.test(n)) return 2;
  if (/\bM\d+\b/i.test(n)) return 1;
  return 0;
}

function portVariantRank(name = ''): number {
  const n = String(name);
  if (/Two\s+(Ports|Thunderbolt)/i.test(n)) return 1;
  if (/Four\s+(Ports|Thunderbolt)/i.test(n)) return 2;
  if (/\bRack\b/i.test(n)) return 2;
  return 0;
}

function compareProducts(a: Product, b: Product): number {
  return (
    catRank(a.category) - catRank(b.category) ||
    String(a.releaseDate ?? '').localeCompare(String(b.releaseDate ?? '')) ||
    deviceSubfamilyRank(a) - deviceSubfamilyRank(b) ||
    screenSizeRank(a.name) - screenSizeRank(b.name) ||
    chipTierRank(a.name) - chipTierRank(b.name) ||
    portVariantRank(a.name) - portVariantRank(b.name) ||
    String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ja', { numeric: true })
  );
}

const CATEGORY_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  iPhone: Smartphone,
  iPad: Tablet,
  'Apple Watch': Watch,
  Mac: Laptop,
  Vision: Glasses,
  AirPods: Headphones,
  'TV & Home': Tv,
  'アクセサリ': Cable,
};
const CatIcon = ({ cat, className }: { cat: string; className?: string }) => {
  const I = CATEGORY_ICON[cat] ?? Apple;
  return <I className={className} />;
};

/**
 * 製品・SKUが現在新品販売終了（終売）しているかを自動＆明示判定する
 * 1) priceHistory の最終イベントに「販売終了」「終売」が含まれる、または discontinued が設定されている場合
 * 2) Appleのラインナップ法則（Pro/Pro Maxは次世代発売＝約1年後で終売、無印/Plus/mini/iPad/Mac/Watchは旧世代終売）
 */
export function getSkuDiscontinuedInfo(
  p: Pick<Product, 'category' | 'name' | 'releaseDate' | 'specs' | 'isDiscontinued' | 'discontinuedDate'>,
  s?: Pick<Sku, 'priceHistory' | 'isDiscontinued' | 'discontinuedDate'>,
): { isDiscontinued: boolean; discontinuedDate?: string } {
  return sharedGetSkuDiscontinuedInfo(p, s);
}

/** 読み込み時の検証・正規化。Apple Store の carriers.apple は priceHistory から自動補完する */
function normalizeDataset(raw: unknown): { products: Product[]; errors: string[]; latestUsdJpy: number } {
  const errors: string[] = [];
  const rawMeta = (raw as Dataset)?.meta;
  const latestUsdJpy =
    typeof rawMeta?.latestUsdJpy === 'number' && rawMeta.latestUsdJpy > 0
      ? rawMeta.latestUsdJpy
      : DEFAULT_LATEST_USD_JPY;
  const arr: unknown[] = Array.isArray(raw) ? raw : Array.isArray((raw as Dataset)?.products) ? (raw as Dataset).products : [];
  if (!arr.length) errors.push('products 配列が見つかりません (Product[] または { products: Product[] })');
  const products: Product[] = [];
  arr.forEach((p0, i) => {
    const p = p0 as Partial<Product>;
    const tag = `products[${i}]${p?.name ? ` (${p.name})` : ''}`;
    if (!p || typeof p !== 'object') return errors.push(`${tag}: オブジェクトではありません`);
    if (!p.id || !p.name || !p.category) return errors.push(`${tag}: id / name / category は必須です`);
    if (!Array.isArray(p.skus) || !p.skus.length) return errors.push(`${tag}: skus が空です`);
    const relDate = p.releaseDate ?? p.skus[0]?.priceHistory?.[0]?.date ?? '';
    const baseProdInfo = {
      category: p.category,
      name: p.name,
      releaseDate: relDate,
      specs: p.specs ?? {},
      isDiscontinued: p.isDiscontinued,
      discontinuedDate: p.discontinuedDate,
    };
    const skus: Sku[] = [];
    p.skus.forEach((s0, j) => {
      const s = s0 as Partial<Sku>;
      if (!s?.id || !Array.isArray(s.priceHistory)) return errors.push(`${tag}.skus[${j}]: id と priceHistory(空配列可) が必要です`);
      const bad = s.priceHistory.find((h) => !h || typeof h.appleStorePrice !== 'number' || !/^\d{4}-\d{2}-\d{2}$/.test(h.date));
      if (bad) return errors.push(`${tag}.skus[${j}]: priceHistory の date(YYYY-MM-DD) / appleStorePrice(number) が不正です`);
      const priceHistory = [...s.priceHistory]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((pt) => enrichPricePointFx(pt, latestUsdJpy));
      const discInfo = getSkuDiscontinuedInfo(baseProdInfo, {
        priceHistory,
        isDiscontinued: s.isDiscontinued,
        discontinuedDate: s.discontinuedDate,
      });
      const rawCarriers = { ...((s as any).carrierPricing ?? {}), ...(s.carriers ?? {}) } as Record<string, any>;
      const carriers: Sku['carriers'] = {};
      (['docomo', 'au', 'softbank', 'rakuten', 'apple'] as CarrierId[]).forEach((cid) => {
        const rawCp = rawCarriers[cid];
        if (!rawCp || typeof rawCp !== 'object') return;
        if (p.category === 'iPad' && cid === 'rakuten') return;
        const currentPrice = rawCp.currentPrice ?? rawCp.launchPrice;
        if (typeof currentPrice !== 'number') return;
        const launchPrice = typeof rawCp.launchPrice === 'number' ? rawCp.launchPrice : currentPrice;
        let returnProgram = rawCp.returnProgram ?? null;
        if (!returnProgram && typeof rawCp.programEffective2Yr === 'number') {
          const progNames: Record<string, { name: string; months: number }> = {
            docomo: { name: 'いつでもカエドキプログラム', months: 23 },
            au: { name: 'スマホトクするプログラム', months: 24 },
            softbank: { name: '新トクするサポート', months: 24 },
            rakuten: { name: '楽天モバイル買い替え超トクプログラム', months: 24 },
          };
          const meta = progNames[cid] ?? { name: '2年返却プログラム', months: 24 };
          returnProgram = {
            name: meta.name,
            months: meta.months,
            effectiveCost: rawCp.programEffective2Yr,
            residualValue: Math.max(currentPrice - rawCp.programEffective2Yr, 0),
          };
        }
        carriers[cid] = {
          launchPrice,
          currentPrice,
          mnpPrice: typeof rawCp.mnpPrice === 'number' ? rawCp.mnpPrice : null,
          returnProgram,
          ...(rawCp.isDiscontinued != null ? { isDiscontinued: rawCp.isDiscontinued } : {}),
          ...(rawCp.discontinuedDate ? { discontinuedDate: rawCp.discontinuedDate } : {}),
        };
      });
      if (priceHistory.length) {
        carriers.apple = {
          launchPrice: priceHistory[0].appleStorePrice,
          currentPrice: lastOf(priceHistory).appleStorePrice,
          mnpPrice: null,
          returnProgram: null,
          ...(carriers.apple ?? {}),
        };
      }
      (Object.keys(carriers) as CarrierId[]).forEach((cid) => {
        const cp = carriers[cid];
        if (cp) {
          carriers[cid] = {
            ...cp,
            isDiscontinued: cp.isDiscontinued ?? discInfo.isDiscontinued,
            ...(discInfo.discontinuedDate ? { discontinuedDate: cp.discontinuedDate ?? discInfo.discontinuedDate } : {}),
          };
        }
      });
      const launchPt = priceHistory[0];
      const latestPt = priceHistory.length ? lastOf(priceHistory) : undefined;
      let cleanUsedPricing = s.usedPricing;
      if (cleanUsedPricing) {
        const rApi = cleanUsedPricing.rakuten?.source === 'api' || (cleanUsedPricing.rakuten as any)?.source === 'live';
        const yApi = cleanUsedPricing.yahoo?.source === 'api' || (cleanUsedPricing.yahoo as any)?.source === 'live';
        const anyReal = !cleanUsedPricing.isEstimated && (rApi || yApi);
        cleanUsedPricing = {
          ...cleanUsedPricing,
          isEstimated: !anyReal,
          rakuten: cleanUsedPricing.rakuten
            ? {
                ...cleanUsedPricing.rakuten,
                shopName: rApi ? cleanUsedPricing.rakuten.shopName : '',
                isTrustedShop: rApi ? Boolean(cleanUsedPricing.rakuten.isTrustedShop) : false,
                source: rApi ? 'api' : 'mock',
              }
            : null,
          yahoo: cleanUsedPricing.yahoo
            ? {
                ...cleanUsedPricing.yahoo,
                shopName: yApi ? cleanUsedPricing.yahoo.shopName : '',
                isTrustedShop: yApi ? Boolean(cleanUsedPricing.yahoo.isTrustedShop) : false,
                source: yApi ? 'api' : 'mock',
              }
            : null,
          offers: anyReal ? (cleanUsedPricing.offers ?? []) : [],
        };
      }
      const rawParts = s.partNumbers ?? ((s as any).partNumber ? [(s as any).partNumber] : []);
      const partNumbers = Array.from(
        new Set(
          (Array.isArray(rawParts) ? rawParts : [rawParts])
            .flatMap((v) => String(v ?? '').split(/\s*(?:,|;|、|・|\s+\/\s+)\s*/))
            .map((v) => v.trim().toUpperCase())
            .filter(Boolean),
        ),
      );
      const rawOverrides =
        s.specOverrides && typeof s.specOverrides === 'object' && !Array.isArray(s.specOverrides)
          ? Object.fromEntries(
              Object.entries(s.specOverrides).filter(
                ([, val]) => val != null && (Array.isArray(val) ? val.length > 0 : String(val).trim() !== ''),
              ),
            )
          : undefined;
      const specOverrides = rawOverrides && Object.keys(rawOverrides).length > 0 ? rawOverrides : undefined;
      skus.push({
        id: String(s.id),
        label: s.label ?? s.storage ?? String(s.id),
        storage: s.storage ?? '',
        connectivity: s.connectivity ?? '-',
        ...(s.caseMaterial ? { caseMaterial: s.caseMaterial } : {}),
        ...(s.frontGlass ? { frontGlass: s.frontGlass } : {}),
        ...(s.weight ? { weight: s.weight } : {}),
        ...(typeof s.packCount === 'number' ? { packCount: s.packCount } : {}),
        ...(s.glassType ? { glassType: s.glassType } : {}),
        ...(s.standType ? { standType: s.standType } : {}),
        ...(partNumbers.length > 0 ? { partNumbers } : {}),
        ...(specOverrides ? { specOverrides } : {}),
        ...(s.note ? { note: s.note } : {}),
        priceHistory,
        carriers,
        isDiscontinued: discInfo.isDiscontinued,
        ...(discInfo.discontinuedDate ? { discontinuedDate: discInfo.discontinuedDate } : {}),
        ...(cleanUsedPricing ? { usedPricing: cleanUsedPricing } : {}),
        ...(launchPt?.marketUsdJpy != null ? { marketUsdJpy: launchPt.marketUsdJpy } : {}),
        ...(launchPt?.impliedAppleRate != null ? { impliedAppleRate: launchPt.impliedAppleRate } : {}),
        ...(launchPt?.rateDiff != null ? { rateDiff: launchPt.rateDiff } : {}),
        ...(latestPt?.currentFairJpy != null ? { currentFairJpy: latestPt.currentFairJpy } : {}),
      });
    });
    if (!skus.length) return;
    skus.sort(compareSkus);
    const primarySku = skus.find((k) => k.priceHistory.length > 0) ?? skus[0];
    const priced = skus.filter((k) => k.priceHistory.length > 0);
    const targetSkus = priced.length > 0 ? priced : skus;
    const prodIsDisc = targetSkus.every((k) => Boolean(k.isDiscontinued));
    const skuDiscDates = targetSkus.map((k) => k.discontinuedDate).filter((d): d is string => Boolean(d)).sort();
    const prodDiscDate =
      p.discontinuedDate ??
      (typeof p.specs?.discontinued === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.specs.discontinued) ? p.specs.discontinued : undefined) ??
      (prodIsDisc && skuDiscDates.length ? lastOf(skuDiscDates) : undefined);
    products.push({
      id: String(p.id), category: p.category, name: p.name, generation: p.generation ?? '', releaseDate: relDate,
      specs: { ...(p.specs ?? {}), ...(prodDiscDate && !p.specs?.discontinued ? { discontinued: prodDiscDate } : {}) },
      skus,
      isDiscontinued: prodIsDisc,
      ...(prodDiscDate ? { discontinuedDate: prodDiscDate } : {}),
      ...(typeof p.detail === 'boolean' ? { detail: p.detail } : {}), ...(p.priceResearched ? { priceResearched: true } : {}),
      ...(primarySku.marketUsdJpy != null ? { marketUsdJpy: primarySku.marketUsdJpy } : {}),
      ...(primarySku.impliedAppleRate != null ? { impliedAppleRate: primarySku.impliedAppleRate } : {}),
      ...(primarySku.rateDiff != null ? { rateDiff: primarySku.rateDiff } : {}),
      ...(primarySku.currentFairJpy != null ? { currentFairJpy: primarySku.currentFairJpy } : {}),
    });
  });
  products.sort(compareProducts);
  return { products, errors, latestUsdJpy };
}

type Mode = 'bulk' | 'return';
function carrierValue(cp: CarrierPrice | undefined, mode: Mode, mnp: boolean): number | null {
  if (!cp) return null;
  const disc = mnp && cp.mnpPrice != null ? cp.currentPrice - cp.mnpPrice : 0;
  if (mode === 'bulk') return Math.max(cp.currentPrice - disc, 0);
  return cp.returnProgram ? Math.max(cp.returnProgram.effectiveCost - disc, 0) : null;
}

/**
 * Apple Watch のケース素材候補（その世代に実在する素材のみ・標準順）を返す
 */
function getWatchCaseMaterialOptions(p: Product): string[] {
  if (p.category !== 'Apple Watch') return [];
  const mats = Array.from(
    new Set(p.skus.map((s) => s.caseMaterial).filter((m): m is string => Boolean(m))),
  );
  return mats.sort((a, b) => skuMaterialRank(a) - skuMaterialRank(b));
}

/**
 * Apple Watch でケース素材を切り替えた際に、現在のケースサイズ・通信方式に最も近いSKUを返す
 */
function findSiblingSkuByCaseMaterial(p: Product, currentSku: Sku, targetMaterial: string): Sku | undefined {
  if (currentSku.caseMaterial === targetMaterial) return currentSku;
  const curMm = currentSku.label.match(/(\d+mm)/i)?.[1] ?? '';
  const candidates = p.skus.filter((s) => s.caseMaterial === targetMaterial);
  if (!candidates.length) return undefined;
  return (
    candidates.find((s) => curMm && s.label.includes(curMm) && s.connectivity === currentSku.connectivity) ??
    candidates.find((s) => curMm && s.label.includes(curMm)) ??
    candidates.find((s) => s.connectivity === currentSku.connectivity) ??
    candidates[0]
  );
}

/**
 * Apple Watch のケースサイズ候補（選択中の素材に存在するサイズ）を返す
 */
function getWatchSizeOptions(p: Product, caseMaterial?: string): string[] {
  if (p.category !== 'Apple Watch') return [];
  const pool = caseMaterial ? p.skus.filter((s) => s.caseMaterial === caseMaterial) : p.skus;
  const sizes = Array.from(
    new Set(
      pool
        .map((s) => s.label.match(/(\d+mm)/i)?.[1])
        .filter((v): v is string => Boolean(v)),
    ),
  );
  return sizes.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
}

function findSiblingSkuByWatchSize(p: Product, currentSku: Sku, targetSize: string): Sku | undefined {
  const pool = currentSku.caseMaterial
    ? p.skus.filter((s) => s.caseMaterial === currentSku.caseMaterial)
    : p.skus;
  return (
    pool.find((s) => s.label.includes(targetSize) && s.connectivity === currentSku.connectivity) ??
    pool.find((s) => s.label.includes(targetSize)) ??
    p.skus.find((s) => s.label.includes(targetSize))
  );
}

function getPackOptions(p: Product): Sku[] {
  if (!p.skus.some((s) => typeof s.packCount === 'number')) return [];
  const skus = [...p.skus].filter((s) => typeof s.packCount === 'number').sort(compareSkus);
  return skus.length >= 2 ? skus : [];
}

function getDisplayGlassOptions(p: Product): Sku[] {
  if (p.category !== 'アクセサリ') return [];
  if (!p.skus.some((s) => Boolean(s.glassType))) return [];
  const skus = [...p.skus].filter((s) => Boolean(s.glassType)).sort(compareSkus);
  return skus.length >= 2 ? skus : [];
}

function getDisplayGlassNames(p: Product): string[] {
  if (p.category !== 'アクセサリ') return [];
  const names = Array.from(new Set(p.skus.map((s) => s.glassType).filter((g): g is string => Boolean(g))));
  return names.sort((a, b) => skuGlassRank(a) - skuGlassRank(b));
}

function getDisplayStandNames(p: Product, glassType?: string): string[] {
  if (p.category !== 'アクセサリ') return [];
  const pool = glassType ? p.skus.filter((s) => s.glassType === glassType) : p.skus;
  const stands = Array.from(new Set(pool.map((s) => s.standType).filter((st): st is string => Boolean(st))));
  return stands.sort((a, b) => skuStandRank(a) - skuStandRank(b));
}

function findSiblingSkuByDisplayGlass(p: Product, currentSku: Sku, targetGlass: string): Sku | undefined {
  if (currentSku.glassType === targetGlass) return currentSku;
  const candidates = p.skus.filter((s) => s.glassType === targetGlass);
  return (
    candidates.find((s) => currentSku.standType && s.standType === currentSku.standType) ??
    candidates[0]
  );
}

function findSiblingSkuByDisplayStand(p: Product, currentSku: Sku, targetStand: string): Sku | undefined {
  if (currentSku.standType === targetStand) return currentSku;
  const candidates = p.skus.filter((s) => s.standType === targetStand);
  return (
    candidates.find((s) => currentSku.glassType && s.glassType === currentSku.glassType) ??
    candidates[0]
  );
}

/**
 * iPad (Wi-Fi / Wi-Fi + Cellular)、Apple Watch (GPS / GPS + Cellular)、Apple TV 4K (Wi-Fi / Wi-Fi + Ethernet) で
 * 1クリックで通信方式を切り替えられる候補リストを返す
 */
function getProductConnectivityOptions(p: Product, currentSku?: Sku): ConnectivityType[] {
  if (p.category === 'iPad') {
    const hasWifi = p.skus.some((s) => s.connectivity === 'Wi-Fi');
    const hasCell = p.skus.some((s) => s.connectivity === 'Wi-Fi + Cellular');
    return hasWifi && hasCell ? ['Wi-Fi', 'Wi-Fi + Cellular'] : [];
  }
  if (p.category === 'Apple Watch') {
    const pool = currentSku?.caseMaterial
      ? p.skus.filter((s) => s.caseMaterial === currentSku.caseMaterial)
      : p.skus;
    const hasGps = pool.some((s) => s.connectivity === 'GPS');
    const hasCell = pool.some((s) => s.connectivity === 'GPS + Cellular');
    return hasGps && hasCell ? ['GPS', 'GPS + Cellular'] : [];
  }
  if (p.category === 'TV & Home') {
    const hasWifi = p.skus.some((s) => s.connectivity === 'Wi-Fi');
    const hasEth = p.skus.some((s) => s.connectivity === 'Wi-Fi + Ethernet');
    return hasWifi && hasEth ? ['Wi-Fi', 'Wi-Fi + Ethernet'] : [];
  }
  return [];
}

/**
 * 同じ容量/ケースサイズ・ケース素材で指定した通信方式のペアSKUを検索する
 */
function findSiblingSkuByConnectivity(p: Product, currentSku: Sku, targetConn: ConnectivityType): Sku | undefined {
  if (currentSku.connectivity === targetConn) return currentSku;
  if (p.category === 'Apple Watch') {
    const curMm = currentSku.label.match(/(\d+mm)/i)?.[1] ?? '';
    const sameMat = currentSku.caseMaterial
      ? p.skus.filter((s) => s.caseMaterial === currentSku.caseMaterial && s.connectivity === targetConn)
      : p.skus.filter((s) => s.connectivity === targetConn);
    return (
      sameMat.find((s) => curMm && s.label.includes(curMm)) ??
      sameMat[0] ??
      p.skus.find((s) => curMm && s.label.includes(curMm) && s.connectivity === targetConn) ??
      p.skus.find((s) => s.connectivity === targetConn)
    );
  }
  return (
    p.skus.find(
      (s) =>
        s.connectivity === targetConn &&
        s.storage === currentSku.storage &&
        (s.glassType ?? '') === (currentSku.glassType ?? ''),
    ) ??
    p.skus.find((s) => s.connectivity === targetConn && s.storage === currentSku.storage) ??
    p.skus.find((s) => s.connectivity === targetConn)
  );
}

/**
 * Wi-Fi / GPS 単体モデルが選択されている場合、同じ容量/ケースサイズの Cellular 版SKUを返す
 */
function findSiblingCellularSku(p: Product, currentSku: Sku): Sku | undefined {
  if (p.category === 'iPad' && currentSku.connectivity === 'Wi-Fi') {
    return findSiblingSkuByConnectivity(p, currentSku, 'Wi-Fi + Cellular');
  }
  if (p.category === 'Apple Watch' && currentSku.connectivity === 'GPS') {
    return findSiblingSkuByConnectivity(p, currentSku, 'GPS + Cellular');
  }
  return undefined;
}

export interface CarrierUnavailableInfo {
  badge: string;
  refPrice?: number;
  refLabel?: string;
  cellularSku?: Sku;
}

/**
 * キャリア価格が null（未設定・対象外）のセルに対して、
 * カテゴリ別の販売ルールに応じたスマートな理由バッジと参考価格情報を返す
 */
function getCarrierUnavailableInfo(
  p: Product,
  sku: Sku,
  carrierId: CarrierId,
  mode: Mode,
  mnp: boolean,
): CarrierUnavailableInfo {
  const isEn = getActiveStoreRuntime().locale === 'en';
  const cp = sku.carriers[carrierId];

  // 1. Apple Store 直販
  if (carrierId === 'apple') {
    if (cp && mode === 'return') {
      return {
        badge: isEn
          ? `N/A (Outright purchase only: ${yen(cp.currentPrice)})`
          : `対象外（一括購入のみ：${yen(cp.currentPrice)}）`,
      };
    }
    return {
      badge: p.specs.launchPriceUsd
        ? isEn
          ? `Not released in Japan (US ${String(p.specs.launchPriceUsd)})`
          : `日本未発売 (米国 ${String(p.specs.launchPriceUsd)})`
        : isEn
          ? 'No pricing data'
          : '価格データなし',
    };
  }

  // 2. iPad × 楽天モバイル（端末取扱なし・SIMのみ対応）
  if (p.category === 'iPad' && carrierId === 'rakuten') {
    return { badge: isEn ? 'Not sold (SIM plan only)' : '取扱なし（SIMのみ対応）' };
  }

  // 3. AirPods × 2年返却モード（MNP割引・返却プログラム対象外、一括購入のみ）
  if (p.category === 'AirPods' && mode === 'return' && cp) {
    return {
      badge: isEn
        ? `N/A (Outright purchase only: ${yen(cp.currentPrice)})`
        : `対象外（一括購入のみ：${yen(cp.currentPrice)}）`,
    };
  }

  // 4. キャリア販売はあるが2年返却プログラム非対応（旧世代iPad・旧世代iPhoneなど）
  if (cp && mode === 'return' && !cp.returnProgram) {
    return {
      badge: isEn ? `Outright only (${yen(cp.currentPrice)})` : `一括販売のみ（${yen(cp.currentPrice)}）`,
    };
  }

  // 5. iPad (Wi-Fiモデル) / Apple Watch (GPSモデル) が選ばれている場合 → Cellular版のみ取扱 ＋ Cellular版参考価格
  if ((p.category === 'iPad' || p.category === 'Apple Watch') && !/Cellular/i.test(sku.connectivity)) {
    const cellSku = findSiblingCellularSku(p, sku);
    const cellCp = cellSku?.carriers[carrierId];
    if (cellCp) {
      const cellVal = carrierValue(cellCp, mode, mnp);
      if (cellVal != null) {
        return {
          badge: isEn ? '— (Cellular model only)' : 'ー（Cellularモデルのみ取扱）',
          refPrice: cellVal,
          refLabel: isEn
            ? mode === 'return'
              ? '*Cellular 2-yr return net'
              : '*Cellular model price'
            : mode === 'return'
              ? '※Cellular版の2年返却実質'
              : '※Cellular版の価格',
          cellularSku: cellSku,
        };
      }
      return {
        badge: isEn ? '— (Cellular model only)' : 'ー（Cellularモデルのみ取扱）',
        refPrice: cellCp.currentPrice,
        refLabel: isEn ? '*Cellular (Outright only)' : '※Cellular版（一括のみ）',
        cellularSku: cellSku,
      };
    }
    return {
      badge: isEn ? '— (Cellular model only)' : 'ー（Cellularモデルのみ取扱）',
      cellularSku: cellSku,
    };
  }

  // 6. Mac / Vision / TV & Home / アクセサリ シリーズ
  if (['Mac', 'Vision', 'TV & Home', 'アクセサリ'].includes(p.category)) {
    return { badge: isEn ? 'Not sold by carriers (Apple / retail only)' : '取扱なし（直販・量販店のみ）' };
  }

  // 7. Apple Watch セラミック / 18Kゴールド Edition
  if (p.category === 'Apple Watch' && (sku.caseMaterial === 'セラミック' || sku.caseMaterial === '18Kゴールド')) {
    return { badge: isEn ? 'Not sold (Apple Store Edition exclusive)' : '取扱なし（Apple直販Edition限定）' };
  }

  return { badge: isEn ? 'Not available' : '取扱なし' };
}

interface Sel { pid: string; sid: string }

export interface SpecRowDef {
  key: string;
  label: string;
  primary?: boolean;
  /** specs[key] が空のときに順に参照する旧キー（レガシー機種向けの後方互換） */
  fallback?: string[];
}

export interface SpecGroupDef {
  id: string;
  title: string;
  rows: SpecRowDef[];
}

/**
 * Apple公式風 全6カテゴリのスペック構成（scripts/spec-enrichment.mjs が products.json に出力するキーと対応）。
 * 比較中の全機種で値が無い行は表示時に自動非表示になる。
 */
const SPEC_GROUPS: SpecGroupDef[] = [
  {
    id: 'chip',
    title: 'チップ・AI・OS',
    rows: [
      { key: 'soc', label: 'SoC（チップ名・構成）' },
      { key: 'cpu', label: 'CPU（プロセッサ・型番）' },
      { key: 'gpu', label: 'GPU（グラフィックス）', fallback: ['gpuCores'] },
      { key: 'process', label: '製造プロセス' },
      { key: 'cpuCores', label: 'CPUコア数' },
      { key: 'neuralEngine', label: 'Neural Engine' },
      { key: 'ram', label: 'メモリ（RAM）' },
      { key: 'ramBandwidth', label: 'メモリ帯域幅' },
      { key: 'appleIntelligence', label: 'Apple Intelligence' },
      { key: 'osInitial', label: '初期搭載OS' },
      { key: 'osLatest', label: '最新対応OS', fallback: ['os'] },
    ],
  },
  {
    id: 'display',
    title: 'ディスプレイ・筐体デザイン',
    rows: [
      { key: 'displaySize', label: '画面サイズ・パネル', fallback: ['display'] },
      { key: 'resolution', label: '解像度・画素密度' },
      { key: 'refreshRate', label: 'リフレッシュレート' },
      { key: 'brightness', label: '最大輝度' },
      { key: 'alwaysOn', label: '常時表示ディスプレイ' },
      { key: 'frontBio', label: 'フロント仕様・生体認証' },
      { key: 'material', label: 'ケース / フレーム素材' },
      { key: 'frontGlass', label: '前面ガラス / カバー素材' },
      { key: 'pencil', label: 'Apple Pencil 対応' },
    ],
  },
  {
    id: 'camera',
    title: 'カメラ・映像・オーディオ・操作系',
    rows: [
      { key: 'rearCamera', label: 'リアカメラ構成', fallback: ['camera'] },
      { key: 'zoom', label: '光学ズームレンジ' },
      { key: 'video', label: '動画撮影' },
      { key: 'frontCamera', label: 'フロントカメラ' },
      { key: 'controls', label: '物理ボタン・操作系' },
      { key: 'audio', label: 'オーディオ・マイク' },
    ],
  },
  {
    id: 'tv_audio',
    title: 'TV & Home・スマートホーム・音響仕様',
    rows: [
      { key: 'speakerConfig', label: 'スピーカー構成（ウーファー・ツイーター）' },
      { key: 'spatialAudio', label: '空間オーディオ / Dolby Atmos' },
      { key: 'smartHomeHub', label: 'スマートホームハブ（Thread / Matter）' },
      { key: 'envSensor', label: '温湿度センサー' },
      { key: 'hdmiEthernet', label: 'HDMI規格・有線LAN' },
      { key: 'remoteSpec', label: '付属リモコン仕様' },
    ],
  },
  {
    id: 'accessory_spec',
    title: 'アクセサリ・ディスプレイ専用仕様',
    rows: [
      { key: 'uwbPrecision', label: '超広帯域（UWB）・精密探索範囲' },
      { key: 'speakerSpec', label: '内蔵スピーカー音量仕様' },
      { key: 'waterResistance', label: '防塵耐水等級' },
      { key: 'batteryType', label: 'バッテリー規格' },
      { key: 'pressureSensitivity', label: '筆圧検知' },
      { key: 'tiltSensitivity', label: '傾き検知' },
      { key: 'hoverSupport', label: 'Apple Pencil ホバー機能' },
      { key: 'pencilGestures', label: 'スクイーズ・バレルロール・触覚' },
      { key: 'chargingPairing', label: '充電・ペアリング方式' },
      { key: 'compatibleIpads', label: '対応iPadシリーズ' },
      { key: 'displayCameraAudio', label: '内蔵カメラ・スピーカー（センターフレーム）' },
      { key: 'thunderboltPower', label: 'Thunderboltポート出力（給電W数）' },
    ],
  },
  {
    id: 'connect',
    title: '端子・充電・通信・SIM',
    rows: [
      { key: 'portSpeed', label: 'コネクタ端子・転送速度', fallback: ['ports'] },
      { key: 'externalDisplay', label: '外部ディスプレイ出力' },
      { key: 'charging', label: '充電仕様' },
      { key: '__conn', label: '通信方式（選択中モデル）' },
      { key: 'simSpec', label: 'SIM仕様（日本国内版）' },
      { key: 'wireless', label: 'Wi-Fi / Bluetooth', fallback: ['connectivity'] },
      { key: 'extras', label: '無線チップ・付加機能' },
      { key: 'bands', label: '対応バンド' },
    ],
  },
  {
    id: 'size',
    title: 'サイズ・重量・バッテリー',
    rows: [
      { key: 'dimensions', label: '本体サイズ（高さ × 幅 × 厚さ）' },
      { key: 'weight', label: '重量' },
      { key: 'battery', label: 'バッテリー容量' },
      { key: 'batteryLife', label: 'バッテリー駆動時間' },
    ],
  },
  {
    id: 'tech',
    title: '技術仕様・発売情報',
    rows: [
      { key: 'identifier', label: '内部識別子（Identifier）' },
      { key: 'modelNumbers', label: 'モデル番号（A番号）' },
      { key: 'partNumbers', label: 'メーカー型番（J/A部品番号）' },
      { key: 'board', label: 'ボードID（Boardconfig）' },
      { key: 'arch', label: 'アーキテクチャ' },
      { key: '__release', label: '発売日（経過期間）' },
      { key: 'colors', label: 'カラー' },
      { key: 'launchPriceJpy', label: '発売時価格 (日本)' },
      { key: 'launchPriceUsd', label: '発売時価格 (米国)' },
      { key: 'discontinued', label: '販売終了日 (日本時間)' },
    ],
  },
];

/** エクスポート（CSV / Markdown / Excel）用のフラットなスペック行一覧 */
const SPEC_ROWS: SpecRowDef[] = SPEC_GROUPS.flatMap((g) => g.rows).filter((r) => r.key !== '__conn');

/** 発売日 + 経過年数・月数（例: 2024-09-20（発売から2年1ヶ月）） */
function releaseElapsedText(releaseDate: string | undefined, now: Date = new Date()): string | undefined {
  if (!releaseDate) return undefined;
  const isEn = getActiveStoreRuntime().locale === 'en';
  const d = new Date(`${releaseDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return releaseDate;
  let months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months -= 1;
  if (months < 0) return isEn ? `${releaseDate} (Upcoming)` : `${releaseDate}（発売予定）`;
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (isEn) {
    if (y === 0 && m === 0) return `${releaseDate} (< 1 mo ago)`;
    const parts = [y > 0 ? `${y} yr` : '', m > 0 ? `${m} mo` : ''].filter(Boolean).join(' ');
    return `${releaseDate} (${parts} ago)`;
  }
  const span = y > 0 ? `${y}年${m > 0 ? `${m}ヶ月` : ''}` : `${m}ヶ月`;
  return `${releaseDate}（発売から${m === 0 && y === 0 ? '1ヶ月未満' : span}）`;
}

/** 行定義に従って製品の生スペック値を解決（fallback キー・計算行に対応） */
function resolveSpecRaw(p: { specs: Specs; releaseDate?: string }, row: SpecRowDef): string | string[] | undefined {
  if (row.key === '__release') return releaseElapsedText(p.releaseDate);
  for (const k of [row.key, ...(row.fallback ?? [])]) {
    const v = p.specs[k];
    if (v != null && (Array.isArray(v) ? v.length > 0 : String(v).trim() !== '' && String(v).trim() !== '—')) return v;
  }
  return undefined;
}

/* ---------- AppleDB (https://api.appledb.dev/device/main.json) 連携 ---------- */
const APPLEDB_URL = 'https://api.appledb.dev/device/main.json';
interface AppleDbDevice { name: string; type?: string; identifier?: string[]; soc?: string; model?: string[]; discontinued?: string | string[]; info?: Record<string, any>[] }
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/**
 * AppleDB の機種データで Product.specs を補強し、販売終了日を価格履歴に反映する (冪等)。
 * 突き合わせ: specs.identifier (例 "iPhone14,5") → なければ name 完全一致。
 * 価格は AppleDB に無いため一切変更しない。解像度/ppi は AppleDB が不正確な機種があるため採用しない。
 */
function applyAppleDb(products: Product[], raw: unknown): { products: Product[]; report: string[] } {
  const devices = (Array.isArray(raw) ? (raw as AppleDbDevice[]) : []).filter((d) => d && d.identifier?.length);
  if (!devices.length) return { products, report: ['AppleDB 形式のデータ (identifier / info) が見つかりません'] };
  const today = new Date().toISOString().slice(0, 10);
  const report: string[] = [];
  const unmatched: string[] = [];
  const updatedLines: string[] = [];
  let same = 0;
  const out = products.map((p) => {
    const ids = String(p.specs.identifier ?? '').split(';').map((s) => s.trim()).filter(Boolean);
    const dev = devices.find((d) => ids.some((i) => d.identifier!.includes(i))) ?? devices.find((d) => d.name === p.name);
    if (!dev) { unmatched.push(p.name); return p; }
    const g = (t: string): Record<string, any> => (dev.info ?? []).find((i) => i.type === t) ?? {};
    const cores = g('Cores'), mem = g('Memory'), pow = g('Power'), con = g('Connectivity'), soc = g('SoC');
    const s: Specs = { ...p.specs };
    const changed: string[] = [];
    const set = (k: string, v: string | string[] | undefined) => { if (v && JSON.stringify(s[k]) !== JSON.stringify(v)) { s[k] = v; changed.push(k); } };

    const socBase = typeof s.soc === 'string' && dev.soc && s.soc.includes(dev.soc) ? s.soc.split(' (')[0] : dev.soc;
    if (socBase && !/Intel|Pentium|PowerPC/i.test(socBase) && cores.CPU_Core_Count) {
      set('soc', `${socBase} (${cores.CPU_Core_Count}コアCPU${cores.GPU_Core_Count ? ` / ${cores.GPU_Core_Count}コアGPU` : ''}${cores.Neural_Engine_Core_Count ? ` / Neural Engine ${cores.Neural_Engine_Core_Count}コア` : ''}${soc.Manufacturing_Process ? `, ${soc.Manufacturing_Process}` : ''})`);
    }
    if (mem.RAM) set('ram', String(mem.RAM).split(' ')[0]);
    if (pow.Battery_Capacity) set('battery', `${pow.Battery_Capacity}${pow.Battery_Life ? ` (${dev.type === 'iPhone' ? 'ビデオ再生 ' : ''}最大${parseInt(pow.Battery_Life)}時間)` : ''}`);
    if (con.Ports) set('ports', String(con.Ports).replace(/^1x /, ''));
    if (dev.type === 'iPhone') {
      set('connectivity', [...(con.Cellular ?? []).slice(0, 1), con['Wi-Fi'], con.Bluetooth ? `Bluetooth ${con.Bluetooth}` : null, con['Ultra-wideband'] ? 'UWB' : null, 'nano-SIM + eSIM'].filter(Boolean) as string[]);
    }
    set('modelNumbers', (dev.model ?? []).join(', '));
    if (!s.identifier) set('identifier', dev.identifier!.join(';'));
    set('appledb', `https://appledb.dev/device-selection/${encodeURIComponent(dev.name)}`);

    let skus = p.skus;
    const discDate = ([] as string[]).concat(dev.discontinued ?? []).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop();
    if (discDate) {
      const jp = addDays(discDate, 1); // AppleDB は米国日付 → 日本時間は +1日
      set('discontinued', jp);
      let added = 0;
      skus = p.skus.map((k) => {
        const last = lastOf(k.priceHistory);
        if (!last || /販売終了|終売/.test(last.event) || jp <= last.date || jp > today) return k;
        added++;
        return { ...k, priceHistory: [...k.priceHistory, { ...last, date: jp, event: '販売終了', approx: true, note: 'AppleDB の販売終了日 (米国日付+1日で日本時間に換算)。価格は終了時点' }] };
      });
      if (added) changed.push(`販売終了イベント×${added}`);
    }
    if (changed.length) updatedLines.push(`✓ ${p.name} ← ${dev.name}: ${changed.join(', ')}`); else same++;
    return { ...p, specs: s, skus };
  });
  report.unshift(`✓ ${out.length - unmatched.length}製品を突き合わせ (更新 ${updatedLines.length} / 変更なし ${same}) ／ 該当なし ${unmatched.length}${unmatched.length ? ` (例: ${unmatched.slice(0, 5).join(', ')})` : ''}`);
  report.push(...updatedLines.slice(0, 40));
  if (updatedLines.length > 40) report.push(`… ほか ${updatedLines.length - 40} 製品を更新`);
  out.sort(compareProducts);
  return { products: out, report };
}
const specText = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(' / ') : v || '—');

export function resolveEffectiveSkuSpec(
  p: { specs: Specs; skus?: Sku[] },
  sku: Sku | undefined,
  key: string,
  fallbacks: string[] = [],
): string | string[] | undefined {
  return sharedResolveEffectiveSkuSpec(p, sku, key, fallbacks);
}

/**
 * Intel / PowerPC 等のディスクリートCPU機と Apple Silicon 機を横並び比較する際、
 * Apple Silicon 側の「CPU（プロセッサ・型番）」行に表示する統合CPU構成文字列を生成する。
 */
function formatIntegratedSoCCpuText(p: { specs: Specs; skus?: Sku[] }, sku?: Sku): string | undefined {
  const isEn = getActiveStoreRuntime().locale === 'en';
  const effSoc = resolveEffectiveSkuSpec(p, sku, 'soc');
  if (!effSoc) return undefined;
  const effCores = resolveEffectiveSkuSpec(p, sku, 'cpuCores');
  const coresRaw = typeof effCores === 'string' ? effCores.trim() : '';
  if (coresRaw && coresRaw !== '—') {
    if (isEn) {
      const withCpuEn = coresRaw
        .replace(/(\d+-core)(?!\s*CPU)/gi, '$1 CPU')
        .replace(/^(Single-core|Dual-core)(?!\s*CPU)/i, '$1 CPU');
      return `${withCpuEn} (Integrated in SoC)`;
    }
    const withCpuWord = coresRaw
      .replace(/(\d+コア)(?!CPU)/g, '$1CPU')
      .replace(/^(シングルコア|デュアルコア)(?!CPU)/, '$1CPU');
    return `${withCpuWord} ※SoC統合`;
  }
  const chipShort = String(effSoc).split(' (')[0].trim();
  if (!chipShort) return undefined;
  return isEn ? `${chipShort} Integrated CPU (in SoC)` : `${chipShort} 内蔵CPU ※SoC統合`;
}

function resolveColDynamicSpecRaw(
  c: { p: Product; sku: Sku },
  row: SpecRowDef,
  hasDiscreteCpuInCompare = false,
): string | string[] | undefined {
  if (row.key === '__release') return releaseElapsedText(c.p.releaseDate);
  if (row.key === 'cpu') {
    if (!hasDiscreteCpuInCompare) return undefined;
    const effCpu = resolveEffectiveSkuSpec(c.p, c.sku, 'cpu');
    if (effCpu) return effCpu;
    return formatIntegratedSoCCpuText(c.p, c.sku);
  }
  if (row.key === 'cpuCores' && hasDiscreteCpuInCompare) {
    return undefined;
  }
  return resolveEffectiveSkuSpec(c.p, c.sku, row.key, row.fallback);
}

function getColSpecDisplayValue(
  c: { p: Product; sku: Sku },
  row: SpecRowDef,
  hasDiscreteCpuInCompare = false,
): string {
  const isEn = getActiveStoreRuntime().locale === 'en';
  if (row.key === '__conn') {
    const rawConn = c.sku.connectivity === '-' ? '共通 (本体仕様参照)' : c.sku.connectivity;
    return isEn ? translateSpecValueText(rawConn, 'en') : rawConn;
  }
  const rawTxt = specText(resolveColDynamicSpecRaw(c, row, hasDiscreteCpuInCompare));
  return isEn ? translateSpecValueText(rawTxt, 'en') : rawTxt;
}

export interface EvaluatedSpecRow {
  row: SpecRowDef;
  values: string[];
  normValues: string[];
  allEmpty: boolean;
  hasDiff: boolean;
}

function evaluateSpecRows(
  cols: { p: Product; sku: Sku }[],
  rows: SpecRowDef[],
): EvaluatedSpecRow[] {
  const hasDiscreteCpuInCompare = cols.some((c) => {
    const v = resolveEffectiveSkuSpec(c.p, c.sku, 'cpu');
    return v != null && String(v).trim() !== '' && String(v).trim() !== '—';
  });
  return rows.map((row) => {
    const values = cols.map((c) => getColSpecDisplayValue(c, row, hasDiscreteCpuInCompare));
    const normValues = cols.map((c) => {
      if (row.key === '__conn') {
        return c.sku.connectivity === '-' ? '' : normalizeSpecForCompare(c.sku.connectivity);
      }
      return normalizeSpecForCompare(resolveColDynamicSpecRaw(c, row, hasDiscreteCpuInCompare));
    });
    const allEmpty = normValues.every((v) => v === '');
    const uniqueCount = new Set(normValues).size;
    const hasDiff = cols.length >= 2 && !allEmpty && uniqueCount > 1;
    return {
      row,
      values,
      normValues,
      allEmpty,
      hasDiff,
    };
  });
}

function formatFxComparisonText(pt?: PricePoint): string {
  if (!pt) return '—';
  const isEn = getActiveStoreRuntime().locale === 'en';
  const mkt = marketRate(pt);
  const apl = impliedRate(pt);
  const diff = rateDiffVal(pt);
  if (mkt == null && apl == null) return '—';
  if (isEn) {
    const mktStr = mkt != null ? `Market ¥${mkt.toFixed(1)}/$` : 'Market —';
    const aplStr = apl != null ? `Apple implied ¥${apl.toFixed(1)}/$` : 'Apple implied —';
    const diffStr = diff != null ? ` (${signedRate(diff)}/$)` : '';
    return `${mktStr} vs ${aplStr}${diffStr}`;
  }
  const mktStr = mkt != null ? `当時の市場レート 1ドル ${mkt.toFixed(1)}円` : '市場レート —';
  const aplStr = apl != null ? `Apple適用レート 1ドル ${apl.toFixed(1)}円` : 'Apple適用レート —';
  const diffStr = diff != null ? ` (${signedRate(diff)}/ドル)` : '';
  return `${mktStr} vs ${aplStr}${diffStr}`;
}

function evaluateCurrentFxFairness(pt?: PricePoint, latestUsdJpy = DEFAULT_LATEST_USD_JPY): {
  status: 'bargain' | 'expensive' | 'fair' | 'none';
  label: string;
  shortLabel: string;
  fairJpy?: number;
  jpyDiff?: number;
  pctDiff?: number;
  appleRate?: number;
  latestUsdJpy: number;
  summaryText: string;
} {
  const isEn = getActiveStoreRuntime().locale === 'en';
  const jpyFmt = (n: number) => formatStoreMoney(n, 'JPY');
  const jpySignedFmt = (n: number) => formatSignedStoreMoney(n, 'JPY');
  if (!pt) {
    return {
      status: 'none',
      label: isEn ? 'No FX data' : '判定データなし',
      shortLabel: '—',
      latestUsdJpy,
      summaryText: '—',
    };
  }
  const fairJpy = fairJpyVal(pt, latestUsdJpy);
  const appleRate = impliedRate(pt);
  const actualJpy = rawJpyPriceOf(pt);
  if (fairJpy == null || fairJpy <= 0 || !actualJpy) {
    return {
      status: 'none',
      label: isEn ? 'No USD baseline' : 'USD価格なし',
      shortLabel: '—',
      latestUsdJpy,
      summaryText: '—',
    };
  }
  const jpyDiff = actualJpy - fairJpy;
  const pctDiff = ((actualJpy - fairJpy) / fairJpy) * 100;
  if (pctDiff <= -1.0) {
    return {
      status: 'bargain',
      label: isEn
        ? `JP store bargain vs current FX (${jpySignedFmt(jpyDiff)} / ${signedPct(pctDiff)})`
        : `今の為替から見て割安 (${jpySignedFmt(jpyDiff)} / ${signedPct(pctDiff)})`,
      shortLabel: isEn
        ? `JP FX: Bargain (${signedPct(pctDiff)})`
        : `今の為替比: 割安 (${signedPct(pctDiff)})`,
      fairJpy,
      jpyDiff,
      pctDiff,
      appleRate,
      latestUsdJpy,
      summaryText: isEn
        ? `Bargain (${jpySignedFmt(jpyDiff)} / Fair ${jpyFmt(fairJpy)})`
        : `割安 (${jpySignedFmt(jpyDiff)} / 理論価格 ${jpyFmt(fairJpy)})`,
    };
  }
  if (pctDiff >= 1.0) {
    return {
      status: 'expensive',
      label: isEn
        ? `JP store pricey vs current FX (${jpySignedFmt(jpyDiff)} / ${signedPct(pctDiff)})`
        : `今の為替から見て割高 (${jpySignedFmt(jpyDiff)} / ${signedPct(pctDiff)})`,
      shortLabel: isEn
        ? `JP FX: Pricey (${signedPct(pctDiff)})`
        : `今の為替比: 割高 (${signedPct(pctDiff)})`,
      fairJpy,
      jpyDiff,
      pctDiff,
      appleRate,
      latestUsdJpy,
      summaryText: isEn
        ? `Pricey (${jpySignedFmt(jpyDiff)} / Fair ${jpyFmt(fairJpy)})`
        : `割高 (${jpySignedFmt(jpyDiff)} / 理論価格 ${jpyFmt(fairJpy)})`,
    };
  }
  return {
    status: 'fair',
    label: isEn
      ? `JP store at parity vs current FX (${jpySignedFmt(jpyDiff)} / ${signedPct(pctDiff)})`
      : `今の為替から見て適正水準 (${jpySignedFmt(jpyDiff)} / ${signedPct(pctDiff)})`,
    shortLabel: isEn
      ? `JP FX: Fair (${signedPct(pctDiff)})`
      : `今の為替比: 適正 (${signedPct(pctDiff)})`,
    fairJpy,
    jpyDiff,
    pctDiff,
    appleRate,
    latestUsdJpy,
    summaryText: isEn
      ? `Fair parity (${jpySignedFmt(jpyDiff)} / Fair ${jpyFmt(fairJpy)})`
      : `適正水準 (${jpySignedFmt(jpyDiff)} / 理論価格 ${jpyFmt(fairJpy)})`,
  };
}

/** 比較表 (コピー用) のデータ行を組み立てる */
function buildCompareTable(
  products: Product[],
  sel: Sel[],
  mode: Mode,
  mnp: boolean,
  usedMap?: Record<string, UsedMarketData>,
): string[][] {
  const { locale, isEdu } = getActiveStoreRuntime();
  const isEn = locale === 'en';
  const cols = sel.map((s) => {
    const p = products.find((x) => x.id === s.pid)!; return { p, sku: p.skus.find((k) => k.id === s.sid) ?? p.skus[0] };
  });
  const getUsed = (p: Product, sku: Sku) => usedMap?.[`${p.id}__${sku.id}`] ?? estimateUsedMarketData(p, sku);
  const rows: string[][] = [[isEn ? 'Specification' : '項目', ...cols.map((c) => `${c.p.name} ${c.sku.label}`)]];
  rows.push([isEn ? 'Release Date' : '発売日', ...cols.map((c) => c.p.releaseDate)]);
  rows.push([isEn ? 'Connectivity' : '通信方式', ...cols.map((c) => c.sku.connectivity)]);
  if (!isEn) {
    rows.push(['発売時: 当時の市場レート vs Apple適用レート', ...cols.map((c) => formatFxComparisonText(c.sku.priceHistory[0]))]);
    rows.push(['現在/最終: 当時の市場レート vs Apple適用レート', ...cols.map((c) => formatFxComparisonText(c.sku.priceHistory.length ? lastOf(c.sku.priceHistory) : undefined))]);
    rows.push(['現在為替レートでの理論価格 (税込10%)', ...cols.map((c) => {
      const curPt = c.sku.priceHistory.length ? lastOf(c.sku.priceHistory) : undefined;
      const fair = curPt ? fairJpyVal(curPt) : undefined;
      return fair != null ? formatStoreMoney(fair, 'JPY') : '—';
    })]);
    rows.push(['今の為替レートから見た割安・割高判定', ...cols.map((c) => {
      const curPt = c.sku.priceHistory.length ? lastOf(c.sku.priceHistory) : undefined;
      return evaluateCurrentFxFairness(curPt).summaryText;
    })]);
  }
  evaluateSpecRows(cols, SPEC_ROWS)
    .filter((ev) => !ev.allEmpty)
    .forEach((ev) => rows.push([translateSpecRowLabel(ev.row.key, ev.row.label, locale), ...ev.values]));
  if (isEn) {
    rows.push([
      isEdu ? 'Apple Education Store (USD)' : 'Apple Store U.S. (USD)',
      ...cols.map((c) => {
        const v = carrierValue(c.sku.carriers.apple, 'bulk', false);
        return v != null ? yen(v) : getCarrierUnavailableInfo(c.p, c.sku, 'apple', 'bulk', false).badge;
      }),
    ]);
    return rows;
  }
  const modeLabel = mode === 'bulk' ? `一括${mnp ? '(MNP/新規割引後)' : ''}` : `2年返却 実質${mnp ? '(MNP/新規割引後)' : ''}`;
  const orderToExport: CarrierId[] = isEdu ? ['apple'] : CARRIER_ORDER;
  orderToExport.forEach((id) =>
    rows.push([
      `${carrierLabelOf(id, locale)} ${isEdu && id === 'apple' ? '学割価格' : modeLabel}`,
      ...cols.map((c) => {
        const v = carrierValue(c.sku.carriers[id], mode, mnp);
        if (v != null) return yen(v);
        const unavail = getCarrierUnavailableInfo(c.p, c.sku, id, mode, mnp);
        return unavail.refPrice != null ? `${unavail.badge} (${unavail.refLabel}: ${yen(unavail.refPrice)})` : unavail.badge;
      }),
    ]),
  );
  if (!isEdu) {
    rows.push(['最安キャリア', ...cols.map((c) => {
      const vals = CARRIER_ORDER.map((id) => ({ id, v: carrierValue(c.sku.carriers[id], mode, mnp) })).filter((x): x is { id: CarrierId; v: number } => x.v != null);
      if (!vals.length) return '—';
      const min = Math.min(...vals.map((x) => x.v));
      return vals.filter((x) => x.v === min).map((x) => carrierLabelOf(x.id, locale)).join(' / ');
    })]);
  }
  rows.push(['現在の中古最安値 (横断)', ...cols.map((c) => {
    const u = getUsed(c.p, c.sku);
    const up = u.usedPricing;
    if (u.isEstimated || u.source === 'mock' || up.isEstimated) {
      return `参考推定相場: 約${yen(up.lowestPrice)}（実在庫データ未取得）`;
    }
    const plat = up.lowestPlatform === 'yahoo' ? 'Yahoo!ショッピング' : '楽天市場';
    const best = up.lowestPlatform === 'yahoo' ? up.yahoo : up.rakuten;
    return `${yen(up.lowestPrice)} [${plat}${best?.shopName ? `: ${best.shopName}` : ''}]`;
  })]);
  rows.push(['楽天市場 中古最安値', ...cols.map((c) => {
    const u = getUsed(c.p, c.sku);
    const r = u.usedPricing.rakuten;
    if (!r) return '—';
    if (u.isEstimated || u.source === 'mock' || u.usedPricing.isEstimated || !r.shopName) {
      return `約${yen(r.price)} (参考推定)`;
    }
    return `${yen(r.price)} (${r.shopName})`;
  })]);
  rows.push(['Yahoo!ショッピング 中古最安値', ...cols.map((c) => {
    const u = getUsed(c.p, c.sku);
    const y = u.usedPricing.yahoo;
    if (!y) return '—';
    if (u.isEstimated || u.source === 'mock' || u.usedPricing.isEstimated || !y.shopName) {
      return `約${yen(y.price)} (参考推定)`;
    }
    return `${yen(y.price)} (${y.shopName})`;
  })]);
  rows.push(['未使用品最安値', ...cols.map((c) => { const u = getUsed(c.p, c.sku).unused; return u ? `${yen(u.price)}${u.shopName ? ` (${u.shopName})` : ''}` : '—'; })]);
  rows.push(['リセールバリュー (残価率)', ...cols.map((c) => { const r = getUsed(c.p, c.sku).usedPricing.resaleValuePercent; return r != null ? `リセール率 ${r}%` : '—'; })]);
  return rows;
}
const toMarkdown = (rows: string[][]) => {
  const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return [`| ${rows[0].map(esc).join(' | ')} |`, `| ${rows[0].map(() => '---').join(' | ')} |`, ...rows.slice(1).map((r) => `| ${r.map(esc).join(' | ')} |`)].join('\n');
};
const toCSV = (rows: string[][]) => rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); document.body.removeChild(ta); return ok;
  }
}
function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadFile(name: string, text: string, mime = 'application/json') {
  downloadBlob(name, new Blob([text], { type: mime }));
}

/* ---------- Excel (.xlsx / OpenXML SpreadsheetML) 生成ユーティリティ ---------- */
type XlsCellKind = 'header' | 'text' | 'yen' | 'yenBest' | 'int' | 'dec' | 'pct' | 'section' | 'yenDiff';
type XlsCell = string | number | null | undefined | { v: string | number | null | undefined; k?: XlsCellKind };
interface XlsSheet { name: string; rows: XlsCell[][]; freezeRows?: number; freezeCols?: number }

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zipStore(files: { path: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
  const yr = Math.max(1980, now.getFullYear()) - 1980;
  const dosDate = ((yr & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const name = enc.encode(f.path);
    const crc = crc32(f.data);
    const size = f.data.length;

    const lh = new Uint8Array(30 + name.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    lh.set(name, 30);
    locals.push(lh, f.data);

    const ch = new Uint8Array(46 + name.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    ch.set(name, 46);
    centrals.push(ch);

    offset += lh.length + size;
  }

  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const b of locals) { out.set(b, pos); pos += b.length; }
  for (const b of centrals) { out.set(b, pos); pos += b.length; }
  out.set(eocd, pos);
  return out;
}

const xmlEsc = (s: string) =>
  s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function xlsCol(c: number): string {
  let s = '', n = c + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

const XLS_STYLE: Record<XlsCellKind, number> = { header: 1, text: 2, yen: 3, yenBest: 4, int: 5, dec: 6, pct: 7, section: 8, yenDiff: 9 };

export function buildXlsx(inputSheets: XlsSheet[]): Uint8Array<ArrayBuffer> {
  const sheets = inputSheets.length ? inputSheets : [{ name: 'Sheet1', rows: [['']] }];
  const enc = new TextEncoder();
  const strings: string[] = [];
  const strMap = new Map<string, number>();
  let strCount = 0;
  const intern = (raw: string) => {
    const clean = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    strCount++;
    const hit = strMap.get(clean);
    if (hit !== undefined) return hit;
    const idx = strings.length;
    strings.push(clean);
    strMap.set(clean, idx);
    return idx;
  };

  const usedNames = new Set<string>();
  const safeName = (raw: string, idx: number) => {
    let base = raw.replace(/[:\\/?*[\]]/g, ' ').replace(/^'+|'+$/g, '').trim() || `Sheet${idx + 1}`;
    if (base.length > 31) base = base.slice(0, 31);
    let candidate = base, n = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      const suffix = ` (${n++})`;
      candidate = base.slice(0, 31 - suffix.length) + suffix;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };

  const dispWidth = (s: string) => {
    let max = 0;
    for (const line of s.split('\n')) {
      let w = 0;
      for (const ch of line) w += ch.charCodeAt(0) > 0x7f ? 2 : 1;
      if (w > max) max = w;
    }
    return max;
  };

  const sheetFiles: { path: string; data: Uint8Array }[] = [];
  const sheetNames: string[] = [];

  sheets.forEach((sh, si) => {
    sheetNames.push(safeName(sh.name, si));
    const colWidths: number[] = [];
    const rowsXml = sh.rows.map((row, ri) => {
      const cellsXml = row.map((cell, ci) => {
        const ref = `${xlsCol(ci)}${ri + 1}`;
        const isObj = cell !== null && typeof cell === 'object';
        const val = isObj ? cell.v : cell;
        const kind: XlsCellKind = isObj && cell.k ? cell.k : ri === 0 ? 'header' : 'text';
        const sIdx = XLS_STYLE[kind] ?? 2;

        if (typeof val === 'number' && Number.isFinite(val)) {
          const w = kind === 'yen' || kind === 'yenBest' || kind === 'yenDiff' ? 14 : 11;
          colWidths[ci] = Math.max(colWidths[ci] ?? 10, w);
          return `<c r="${ref}" s="${sIdx}"><v>${val}</v></c>`;
        }
        const text = val == null ? '' : String(val);
        colWidths[ci] = Math.max(colWidths[ci] ?? 10, dispWidth(text));
        return `<c r="${ref}" s="${sIdx}" t="s"><v>${intern(text)}</v></c>`;
      }).join('');
      return `<row r="${ri + 1}">${cellsXml}</row>`;
    }).join('');

    const fr = sh.rows.length > 1 ? (sh.freezeRows ?? 1) : 0;
    const fc = (sh.rows[0]?.length ?? 0) > 1 ? (sh.freezeCols ?? 0) : 0;
    let viewsXml = '';
    if (fr > 0 || fc > 0) {
      const topLeft = `${xlsCol(fc)}${fr + 1}`;
      const pane = fr > 0 && fc > 0 ? 'bottomRight' : fr > 0 ? 'bottomLeft' : 'topRight';
      const splits = `${fc > 0 ? ` xSplit="${fc}"` : ''}${fr > 0 ? ` ySplit="${fr}"` : ''}`;
      viewsXml = `<sheetViews><sheetView workbookViewId="0"><pane${splits} topLeftCell="${topLeft}" activePane="${pane}" state="frozen"/><selection pane="${pane}" activeCell="${topLeft}" sqref="${topLeft}"/></sheetView></sheetViews>`;
    }

    const colsXml = colWidths.length
      ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(48, Math.max(10, w + 3))}" customWidth="1"/>`).join('')}</cols>`
      : '';

    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${viewsXml}${colsXml}<sheetData>${rowsXml}</sheetData></worksheet>`;
    sheetFiles.push({ path: `xl/worksheets/sheet${si + 1}.xml`, data: enc.encode(xml) });
  });

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="4">` +
      `<numFmt numFmtId="164" formatCode="&quot;¥&quot;#,##0;-&quot;¥&quot;#,##0;&quot;¥&quot;0"/>` +
      `<numFmt numFmtId="165" formatCode="0.0"/>` +
      `<numFmt numFmtId="166" formatCode="+0.0%;-0.0%;0.0%"/>` +
      `<numFmt numFmtId="167" formatCode="+&quot;¥&quot;#,##0;-&quot;¥&quot;#,##0;&quot;±¥&quot;0"/>` +
    `</numFmts>` +
    `<fonts count="2"><font><sz val="11"/><name val="Yu Gothic"/></font><font><b/><sz val="11"/><name val="Yu Gothic"/></font></fonts>` +
    `<fills count="4">` +
      `<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFF4F4F5"/><bgColor indexed="64"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
      `<border><left/><right/><top/><bottom/><diagonal/></border>` +
      `<border><left style="thin"><color rgb="FFD4D4D8"/></left><right style="thin"><color rgb="FFD4D4D8"/></right><top style="thin"><color rgb="FFD4D4D8"/></top><bottom style="thin"><color rgb="FFD4D4D8"/></bottom><diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="10">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
      `<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
      `<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
      `<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
      `<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
      `<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
    `</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
    `</styleSheet>`;

  const sstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strCount}" uniqueCount="${strings.length}">` +
    strings.map((s) => `<si><t xml:space="preserve">${xmlEsc(s)}</t></si>`).join('') +
    `</sst>`;

  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>${sheetNames.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>` +
    `</workbook>`;

  const n = sheetFiles.length;
  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    sheetFiles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
    `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
    `</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>` +
    sheetFiles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
    `</Types>`;

  return zipStore([
    { path: '[Content_Types].xml', data: enc.encode(ctXml) },
    { path: '_rels/.rels', data: enc.encode(rootRelsXml) },
    { path: 'xl/workbook.xml', data: enc.encode(wbXml) },
    { path: 'xl/_rels/workbook.xml.rels', data: enc.encode(wbRelsXml) },
    { path: 'xl/styles.xml', data: enc.encode(stylesXml) },
    { path: 'xl/sharedStrings.xml', data: enc.encode(sstXml) },
    ...sheetFiles,
  ]);
}

function downloadXlsx(name: string, sheets: XlsSheet[]) {
  const bytes = buildXlsx(sheets);
  downloadBlob(
    name.endsWith('.xlsx') ? name : `${name}.xlsx`,
    new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  );
}

/** 選択機種の比較データから Excel ワークブック (比較表 / キャリア価格詳細 / 価格改定履歴) を組み立てる */
function buildCompareExcelSheets(products: Product[], sel: Sel[], mode: Mode, mnp: boolean): XlsSheet[] {
  const { locale, isEdu } = getActiveStoreRuntime();
  const isEn = locale === 'en';
  const cols = sel
    .filter((s) => products.some((x) => x.id === s.pid))
    .map((s) => {
      const p = products.find((x) => x.id === s.pid)!;
      return { p, sku: p.skus.find((k) => k.id === s.sid) ?? p.skus[0] };
    });

  const activeCarriers: CarrierId[] = isEn || isEdu ? ['apple'] : CARRIER_ORDER;

  const cheapestFor = (sku: Sku) => {
    const vals = activeCarriers.map((id) => ({ id, v: carrierValue(sku.carriers[id], mode, mnp) }))
      .filter((x): x is { id: CarrierId; v: number } => x.v != null);
    if (!vals.length) return { min: null as number | null, ids: [] as CarrierId[] };
    const min = Math.min(...vals.map((x) => x.v));
    return { min, ids: vals.filter((x) => x.v === min).map((x) => x.id) };
  };

  const modeLabel = isEn
    ? isEdu
      ? 'U.S. Education Pricing (USD)'
      : 'U.S. Retail Price (USD)'
    : `${isEdu ? '学割価格' : mode === 'bulk' ? '一括価格' : '2年返却 実質負担額'}${!isEdu && mnp ? ' (MNP/新規割引後)' : ''}`;
  const secRow = (title: string): XlsCell[] => [{ v: title, k: 'section' }, ...cols.map((): XlsCell => ({ v: '', k: 'section' }))];

  const compareRows: XlsCell[][] = [
    [isEn ? 'Item' : '項目', ...cols.map((c) => `${c.p.name} (${c.sku.label})`)],
    [isEn ? 'Category' : 'カテゴリ', ...cols.map((c) => translateCategoryLabel(c.p.category, locale))],
    [isEn ? 'Generation' : '世代', ...cols.map((c) => c.p.generation || '—')],
    [isEn ? 'Release Date' : '発売日', ...cols.map((c) => c.p.releaseDate || '—')],
    [isEn ? 'Storage' : '容量', ...cols.map((c) => c.sku.storage || '—')],
    [
      isEn ? 'Connectivity' : '通信方式',
      ...cols.map((c) =>
        c.sku.connectivity === '-'
          ? isEn
            ? 'Standard (See device specs)'
            : '共通 (本体仕様参照)'
          : c.sku.connectivity,
      ),
    ],
    secRow(`${isEn ? 'Pricing' : '価格'} — ${modeLabel}`),
  ];

  activeCarriers.forEach((id) => {
    compareRows.push([
      carrierLabelOf(id, locale),
      ...cols.map((c): XlsCell => {
        const cp = c.sku.carriers[id];
        const v = carrierValue(cp, mode, mnp);
        if (v == null) {
          const unavail = getCarrierUnavailableInfo(c.p, c.sku, id, mode, mnp);
          return unavail.refPrice != null ? `${unavail.badge} (${unavail.refLabel}: ${yen(unavail.refPrice)})` : unavail.badge;
        }
        const ch = cheapestFor(c.sku);
        return { v, k: ch.ids.includes(id) ? 'yenBest' : 'yen' };
      }),
    ]);
  });

  if (!isEn && !isEdu) {
    compareRows.push(['最安キャリア', ...cols.map((c) => {
      const ch = cheapestFor(c.sku);
      return ch.ids.length ? ch.ids.map((id) => carrierLabelOf(id, locale)).join(' / ') : '—';
    })]);
    compareRows.push(['最安価格', ...cols.map((c): XlsCell => {
      const ch = cheapestFor(c.sku);
      return ch.min != null ? { v: ch.min, k: 'yenBest' } : '—';
    })]);
  }

  if (!isEn) {
    const usedForCols = cols.map((c) => estimateUsedMarketData(c.p, c.sku));
    compareRows.push(secRow('中古相場・資産価値 (楽天市場 ＆ Yahoo!ショッピング 横断比較)'));
    compareRows.push(['現在の中古最安値 (横断)', ...usedForCols.map((u): XlsCell => ({ v: u.usedPricing.lowestPrice, k: 'yenBest' }))]);
    compareRows.push(['データ種別 / 最安モール', ...usedForCols.map((u): XlsCell => (u.isEstimated || u.source === 'mock' || u.usedPricing.isEstimated ? '参考推定相場（実在庫データ未取得）' : u.usedPricing.lowestPlatform === 'yahoo' ? 'Yahoo!ショッピング' : '楽天市場'))]);
    compareRows.push(['リセールバリュー (残価率)', ...usedForCols.map((u): XlsCell => (u.usedPricing.resaleValuePercent != null ? `リセール率 ${u.usedPricing.resaleValuePercent}%` : '—'))]);
    compareRows.push(['楽天市場 中古最安値', ...usedForCols.map((u): XlsCell => (!u.isEstimated && u.usedPricing.rakuten ? { v: u.usedPricing.rakuten.price, k: 'yen' } : '—'))]);
    compareRows.push(['楽天市場 ショップ名', ...usedForCols.map((u): XlsCell => (!u.isEstimated && u.usedPricing.rakuten?.shopName ? u.usedPricing.rakuten.shopName : '—'))]);
    compareRows.push(['Yahoo!ショッピング 中古最安値', ...usedForCols.map((u): XlsCell => (!u.isEstimated && u.usedPricing.yahoo ? { v: u.usedPricing.yahoo.price, k: 'yen' } : '—'))]);
    compareRows.push(['Yahoo!ショッピング ショップ名', ...usedForCols.map((u): XlsCell => (!u.isEstimated && u.usedPricing.yahoo?.shopName ? u.usedPricing.yahoo.shopName : '—'))]);
    compareRows.push(['未使用品最安値', ...usedForCols.map((u): XlsCell => (u.unused ? { v: u.unused.price, k: 'yen' } : '—'))]);

    compareRows.push(secRow('為替レート比較（当時の市場レート vs Apple適用レート・現在レート理論価格）'));
    compareRows.push(['発売時: 市場レート vs Apple適用レート', ...cols.map((c): XlsCell => formatFxComparisonText(c.sku.priceHistory[0]))]);
    compareRows.push(['現在/最終: 市場レート vs Apple適用レート', ...cols.map((c): XlsCell => formatFxComparisonText(c.sku.priceHistory.length ? lastOf(c.sku.priceHistory) : undefined))]);
    compareRows.push(['現在レート理論価格 (税込10%)', ...cols.map((c): XlsCell => {
      const curPt = c.sku.priceHistory.length ? lastOf(c.sku.priceHistory) : undefined;
      const fair = curPt ? fairJpyVal(curPt) : undefined;
      return fair != null ? { v: fair, k: 'yen' } : '—';
    })]);
    compareRows.push(['今の為替から見た割安・割高判定', ...cols.map((c): XlsCell => {
      const curPt = c.sku.priceHistory.length ? lastOf(c.sku.priceHistory) : undefined;
      return evaluateCurrentFxFairness(curPt).summaryText;
    })]);
  }

  compareRows.push(secRow(isEn ? 'Specifications' : 'スペック'));
  evaluateSpecRows(cols, SPEC_ROWS)
    .filter((ev) => !ev.allEmpty)
    .forEach((ev) => {
      compareRows.push([translateSpecRowLabel(ev.row.key, ev.row.label, locale), ...ev.values]);
    });

  const historyRows: XlsCell[][] = [[
    isEn ? 'Model' : '機種',
    isEn ? 'Category' : 'カテゴリ',
    'SKU',
    isEn ? 'Date' : '日付',
    isEn ? 'Event' : 'イベント',
    isEn ? 'Store Price (USD)' : '日本価格(税込)',
    isEn ? 'Delta' : '前回比差額(円)',
    isEn ? 'Change %' : '変動率',
    isEn ? 'US Price (USD)' : '米国価格(USD)',
    isEn ? 'Market FX (JPY/$)' : '市場為替(円/$)',
    isEn ? 'Apple Rate (JPY/$)' : '実質Appleレート(円/$)',
    isEn ? 'Confidence' : '精度',
    isEn ? 'Source' : '出典',
    isEn ? 'Note' : '備考',
  ]];
  cols.forEach((c) => {
    c.sku.priceHistory.forEach((pt, i) => {
      const prev = i > 0 ? c.sku.priceHistory[i - 1].appleStorePrice : null;
      const diff = prev != null ? pt.appleStorePrice - prev : null;
      const ar = impliedRate(pt);
      historyRows.push([
        c.p.name,
        translateCategoryLabel(c.p.category, locale),
        c.sku.label,
        pt.date,
        pt.event,
        { v: pt.appleStorePrice, k: 'yen' },
        diff != null && diff !== 0 ? { v: diff, k: 'yenDiff' } : '—',
        prev != null && prev > 0 && diff !== 0 ? { v: pt.appleStorePrice / prev - 1, k: 'pct' } : '—',
        pt.usdPrice != null ? { v: pt.usdPrice, k: 'int' } : '—',
        pt.exchangeRate != null ? { v: pt.exchangeRate, k: 'dec' } : '—',
        ar != null ? { v: ar, k: 'dec' } : '—',
        pt.approx
          ? pt.confidence === 'low'
            ? isEn ? 'Needs Verification' : '要検証'
            : isEn ? 'Estimate' : '概算'
          : pt.confidence === 'high'
            ? isEn ? 'Verified' : '出典確認済'
            : '',
        pt.source ? (isEn ? translatePriceHistoryNoteText(pt.source, 'en') : pt.source) : '',
        pt.note ? (isEn ? translatePriceHistoryNoteText(pt.note, 'en') : pt.note) : '',
      ]);
    });
  });

  if (isEn) {
    return [
      { name: 'Specs & Pricing', rows: compareRows, freezeRows: 1, freezeCols: 1 },
      { name: 'Price History', rows: historyRows, freezeRows: 1 },
    ];
  }

  const carrierRows: XlsCell[][] = [[
    '機種', 'カテゴリ', 'SKU', 'キャリア', '発売時一括(円)', '現在一括(円)', 'MNP/新規割引後(円)',
    '返却プログラム', '利用期間(月)', '2年返却実質(円)', 'MNP併用実質(円)', '免除残価(円)',
  ]];
  cols.forEach((c) => {
    activeCarriers.forEach((id) => {
      const cp = c.sku.carriers[id];
      if (!cp) return;
      const retMnp = carrierValue(cp, 'return', true);
      carrierRows.push([
        c.p.name,
        c.p.category,
        c.sku.label,
        carrierLabelOf(id, locale),
        { v: cp.launchPrice, k: 'yen' },
        { v: cp.currentPrice, k: 'yen' },
        cp.mnpPrice != null ? { v: cp.mnpPrice, k: 'yen' } : '—',
        cp.returnProgram?.name ?? '—',
        cp.returnProgram ? { v: cp.returnProgram.months, k: 'int' } : '—',
        cp.returnProgram ? { v: cp.returnProgram.effectiveCost, k: 'yen' } : '—',
        retMnp != null && cp.mnpPrice != null ? { v: retMnp, k: 'yen' } : '—',
        cp.returnProgram?.residualValue != null ? { v: cp.returnProgram.residualValue, k: 'yen' } : '—',
      ]);
    });
  });

  return [
    { name: 'スペック・価格比較', rows: compareRows, freezeRows: 1, freezeCols: 1 },
    { name: 'キャリア価格詳細', rows: carrierRows, freezeRows: 1 },
    { name: '価格改定履歴', rows: historyRows, freezeRows: 1 },
  ];
}

/* =====================================================================================
 * 4. 共通 UI パーツ
 * ===================================================================================== */

/* ---------- Apple HIG / Liquid Glass デザイントークン ---------- */
/** カード: 大きめ角丸＋極薄ヘアライン（#e5e5ea）＋柔らかいアンビエントシャドウ（index.html の .apple-card） */
const card = 'apple-card rounded-3xl';
/** Liquid Glass（すりガラス＋スペキュラーボーダー＋立体シャドウ）: ナビ・追従ヘッダー・モーダル・フローティングUI用 */
const glassCls = 'liquid-glass';
const selectCls = 'rounded-xl border border-black/10 bg-[#f5f5f7] px-3.5 py-2 text-base sm:text-sm font-medium text-[#1d1d1f] outline-none transition hover:bg-[#ebebf0] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/30';
/** セカンダリ: グレーのピル */
const btnCls = 'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white/80 backdrop-blur-md border border-black/[0.06] shadow-[0_2px_8px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.9)] px-4 py-2 text-xs sm:text-sm font-medium text-[#1d1d1f] transition hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';
/** プライマリ: Apple System Blue のピル */
const primaryBtnCls = 'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#0071e3] px-5 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#0077ed] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';
const excelBtnCls = btnCls;
const secondaryActionBtnCls = 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#f5f5f7] px-3.5 py-1.5 text-xs sm:text-sm font-medium text-[#1d1d1f] transition hover:bg-[#e8e8ed]';

function CarrierBadge({ id, small }: { id: CarrierId; small?: boolean }) {
  const { locale } = useStore();
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-zinc-100 font-medium text-zinc-700 ${small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1 text-xs sm:text-sm'}`}>
      {carrierLabelOf(id, locale)}
    </span>
  );
}

function DeltaBadge({ diff, base }: { diff: number; base: number }) {
  const pct = base ? (diff / base) * 100 : 0;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-zinc-700">
      {signedYen(diff)} ({signedPct(pct)})
    </span>
  );
}

/** リセールバリュー（残価率）バッジ: （現在の中古最安値 ÷ 発売時Apple直販価格）× 100 */
function ResaleBadge({ rate, launchPrice }: { rate: number | null; launchPrice?: number | null }) {
  const { t } = useStore();
  const launchJpy = launchPrice != null ? formatStoreMoney(launchPrice, 'JPY') : null;
  if (rate == null || !Number.isFinite(rate)) {
    return (
      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-500">
        {t('リセール率 —', 'Resale —')}
      </span>
    );
  }
  return (
    <span
      title={
        launchJpy
          ? t(
              `（現在の中古最安値 ÷ 発売時Apple直販価格 ${launchJpy}）× 100`,
              `(Current lowest used price ÷ Launch Apple Store price ${launchJpy}) × 100`,
            )
          : t(
              '（現在の中古最安値 ÷ 発売時Apple直販価格）× 100',
              '(Current lowest used price ÷ Launch Apple Store price) × 100',
            )
      }
      className="inline-flex items-center whitespace-nowrap rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-zinc-700"
    >
      {t(`リセール率 ${rate}%`, `Resale ${rate}%`)}
    </span>
  );
}

/** 大手中古ショップ認定バッジ（イオシス・じゃんぱら・ゲオ・ソフマップ等） */
function TrustedShopBadge({ isTrusted, compact }: { isTrusted?: boolean; compact?: boolean }) {
  const { t } = useStore();
  if (isTrusted !== false) {
    return (
      <span
        title={t(
          '大手ショップ認定（イオシス・じゃんぱら・ゲオ・ソフマップ・にこスマ等）',
          'Verified major used retailer (Iosys, Janpara, GEO, Sofmap, Nicosuma, etc.)',
        )}
        className="inline-flex items-center whitespace-nowrap rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600"
      >
        {compact ? t('大手認定', 'Verified') : t('大手ショップ認定', 'Verified Major Shop')}
      </span>
    );
  }
  return (
    <span
      title={t(
        '大手ショップ在庫0件のため、タイトル検証を通過した一般ショップの最安値を表示しています',
        'No major retailer stock found; showing lowest verified general marketplace shop',
      )}
      className="inline-flex items-center whitespace-nowrap rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-500"
    >
      {t('※一般ショップ', '*General Shop')}
    </span>
  );
}

/** カード内用の1行スリム為替表示: 為替評価: 割安 -4.8% （市場 ¥150.1 / Apple ¥145.4） */
function CompactCardFxLine({ pt, latestUsdJpy = DEFAULT_LATEST_USD_JPY }: { pt?: PricePoint; latestUsdJpy?: number }) {
  const { t } = useStore();
  if (!pt) return null;
  const res = evaluateCurrentFxFairness(pt, latestUsdJpy);
  const mkt = marketRate(pt);
  const apl = impliedRate(pt);
  if (mkt == null && apl == null && res.status === 'none') return null;

  const verdictWord =
    res.status === 'bargain'
      ? t('割安', 'Bargain')
      : res.status === 'expensive'
        ? t('割高', 'Pricey')
        : res.status === 'fair'
          ? t('適正', 'Fair')
          : null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm tabular-nums text-zinc-500">
      <span className="inline-flex items-center gap-1.5">
        <span>{t('為替評価:', 'JP FX Check:')}</span>
        {verdictWord && res.pctDiff != null ? (
          <strong className="font-semibold text-zinc-700">
            {verdictWord} {signedPct(res.pctDiff)}
          </strong>
        ) : (
          <strong className="font-semibold text-zinc-700">—</strong>
        )}
      </span>
      {(mkt != null || apl != null) && (
        <span className="text-xs text-zinc-500">
          {t(
            `（市場 ${mkt != null ? `¥${mkt.toFixed(1)}` : '—'} / Apple ${apl != null ? `¥${apl.toFixed(1)}` : '—'}）`,
            `(Market ${mkt != null ? `¥${mkt.toFixed(1)}` : '—'} / Apple ${apl != null ? `¥${apl.toFixed(1)}` : '—'})`,
          )}
        </span>
      )}
    </div>
  );
}

/** 当時の市場レート（例：1ドル 110.4円） vs Apple適用レート（例：1ドル 112.4円）を並べて表示するチップ */
function FxRatePairChip({ pt, compact }: { pt?: PricePoint; compact?: boolean }) {
  const { locale, t } = useStore();
  const isEn = locale === 'en';
  if (!pt) return <span className="text-xs text-zinc-400">—</span>;
  const mkt = marketRate(pt);
  const apl = impliedRate(pt);
  const diff = rateDiffVal(pt);
  const taxPct = Math.round((pt.taxRate ?? taxRateAt(pt.date)) * 100);
  if (mkt == null && apl == null) return <span className="text-xs text-zinc-400">{t('為替データなし', 'No FX data')}</span>;

  return (
    <span className="inline-flex flex-wrap items-center gap-2 tabular-nums text-xs sm:text-sm">
      <span className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-1 font-medium text-zinc-700">
        <span className="text-zinc-500">
          {compact ? t('市場', 'Market') : t('当時の市場レート', 'Market FX then')}:
        </span>
        <strong className="font-semibold text-zinc-800">
          {mkt != null ? (isEn ? `¥${mkt.toFixed(1)}/$` : `1ドル ${mkt.toFixed(1)}円`) : '—'}
        </strong>
        <span className="mx-0.5 text-zinc-400">/</span>
        <span className="text-zinc-500">
          {compact ? 'Apple' : t('Apple適用レート', 'Implied Apple rate')}:
        </span>
        <strong className="font-semibold text-zinc-800">
          {apl != null ? (isEn ? `¥${apl.toFixed(1)}/$` : `1ドル ${apl.toFixed(1)}円`) : '—'}
        </strong>
        {!compact && (
          <span className="text-xs text-zinc-400">
            {t(`(税抜・税${taxPct}%)`, `(ex-tax · ${taxPct}% JP tax)`)}
          </span>
        )}
      </span>
      {diff != null && (
        <span
          title={t(
            `当時の実勢為替 (${mkt?.toFixed(1)}円) と比べて1ドルあたり ${signedRate(diff)} (${diff > 0 ? '上乗せ' : diff < 0 ? '割引' : '同水準'})`,
            `${signedRate(diff)}/$ vs market rate (¥${mkt?.toFixed(1)}) (${diff > 0 ? 'premium' : diff < 0 ? 'discount' : 'parity'})`,
          )}
          className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600"
        >
          {isEn ? `${signedRate(diff)}/$` : `${signedRate(diff)}/ドル`}{' '}
          {diff > 0.5
            ? t('(上乗せ)', '(Premium)')
            : diff < -0.5
              ? t('(割引)', '(Discount)')
              : t('(実勢並み)', '(At parity)')}
        </span>
      )}
    </span>
  );
}

/** 現在のドル円レートと照らし合わせて「今の為替レートから見て、現在のApple Store価格は割安か割高か」を表示するバッジ */
function CurrentFxFairnessBadge({
  pt,
  latestUsdJpy = DEFAULT_LATEST_USD_JPY,
  compact,
  showFairPrice = true,
}: {
  pt?: PricePoint;
  latestUsdJpy?: number;
  compact?: boolean;
  showFairPrice?: boolean;
}) {
  const { t } = useStore();
  const res = evaluateCurrentFxFairness(pt, latestUsdJpy);
  if (res.status === 'none' || !pt || res.fairJpy == null || res.jpyDiff == null || res.pctDiff == null) {
    return null;
  }
  const verdictWord =
    res.status === 'bargain'
      ? t('割安', 'Bargain')
      : res.status === 'expensive'
        ? t('割高', 'Pricey')
        : t('適正水準', 'Fair Parity');
  const fairJpyStr = formatStoreMoney(res.fairJpy, 'JPY');
  const diffJpyStr = formatSignedStoreMoney(res.jpyDiff, 'JPY');

  return (
    <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
      <span
        title={t(
          `現在の為替レート (1ドル ${latestUsdJpy.toFixed(1)}円・税込10%) で US $${pt.usdPrice} を換算した理論価格 ${fairJpyStr} との比較`,
          `Compared against theoretical JP price ${fairJpyStr} (US $${pt.usdPrice} × ¥${latestUsdJpy.toFixed(1)}/$ + 10% tax)`,
        )}
        className="inline-flex items-center whitespace-nowrap rounded-full bg-zinc-100 px-3 py-1 text-xs sm:text-sm font-semibold text-zinc-700"
      >
        {compact
          ? `${t('為替評価', 'JP FX')}: ${verdictWord} (${signedPct(res.pctDiff)})`
          : `${t('今の為替比', 'vs Current FX')}: ${verdictWord} (${diffJpyStr} / ${signedPct(res.pctDiff)})`}
      </span>
      {showFairPrice && (
        <span className="text-xs sm:text-sm text-zinc-500">
          {t('理論価格:', 'Fair JP Price:')}{' '}
          <strong className="font-semibold text-zinc-700">{fairJpyStr}</strong>
        </span>
      )}
    </span>
  );
}

/**
 * iOS 標準のセグメンテッドコントロール
 * 丸みのあるグレーの溝（track）の中を、白いピル（thumb）が滑らかにスライドする
 */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  fullWidth = false,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  ariaLabel?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const activeIdx = Math.max(0, options.findIndex((o) => o.value === value));

  useLayoutEffect(() => {
    const measure = () => {
      const el = btnRefs.current[activeIdx];
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (trackRef.current) ro?.observe(trackRef.current);
    return () => ro?.disconnect();
  }, [activeIdx, options.length]);

  const pad = size === 'sm' ? 'px-3 py-1 text-xs' : 'px-3.5 py-1.5 text-xs sm:px-4 sm:text-sm';
  return (
    <div
      ref={trackRef}
      role="radiogroup"
      aria-label={ariaLabel}
      className={`no-scrollbar relative ${fullWidth ? 'flex w-full' : 'inline-flex max-w-full'} overflow-x-auto rounded-full bg-[#e8e8ed] p-0.5`}
    >
      {thumb && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 top-0.5 rounded-full bg-white shadow-sm transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{ left: thumb.left, width: thumb.width }}
        />
      )}
      {options.map((o, i) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            ref={(el) => { btnRefs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative z-[1] ${fullWidth ? 'flex-1' : ''} whitespace-nowrap rounded-full ${pad} font-semibold tracking-tight transition-colors ${active ? 'text-[#1d1d1f]' : 'text-[#6e6e73] hover:text-[#1d1d1f]'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** iOS トグルスイッチ（role="switch"） */
function Toggle({
  checked,
  onChange,
  label,
  description,
  size = 'md',
  className = '',
  disabled = false,
}: {
  disabled?: boolean;
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: React.ReactNode;
  description?: React.ReactNode;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const track = size === 'sm' ? 'h-6 w-10' : 'h-[31px] w-[51px]';
  const knob = size === 'sm' ? 'h-5 w-5' : 'h-[27px] w-[27px]';
  const shift = size === 'sm' ? 'translate-x-4' : 'translate-x-5';
  return (
    <label className={`inline-flex select-none items-center gap-2.5 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'} ${className}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex shrink-0 items-center rounded-full p-0.5 transition-colors duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/25 ${track} ${checked ? 'bg-[#0071e3]' : 'bg-[#e5e5ea]'}`}
      >
        <span
          aria-hidden="true"
          className={`${knob} rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_3px_1px_rgba(0,0,0,0.06)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${checked ? shift : 'translate-x-0'}`}
        />
      </button>
      {(label || description) && (
        <span className="flex min-w-0 flex-col">
          {label && <span className="text-sm font-medium text-[#1d1d1f]">{label}</span>}
          {description && <span className="text-xs text-[#6e6e73]">{description}</span>}
        </span>
      )}
    </label>
  );
}

function SectionTitle({ icon, title, desc }: { icon: React.ReactNode; title: string; desc?: string }) {
  return (
    <div className="mb-4 sm:mb-5 flex items-start gap-3 sm:gap-3.5">
      <div className="shrink-0 rounded-2xl bg-[#f5f5f7] p-2.5 text-[#1d1d1f]">{icon}</div>
      <div className="min-w-0"><h2 className="text-lg sm:text-2xl font-semibold leading-tight tracking-tight text-[#1d1d1f]">{title}</h2>{desc && <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[#6e6e73]">{desc}</p>}</div>
    </div>
  );
}

function ProductSkuPicker({ products, sel, onChange }: { products: Product[]; sel: Sel; onChange: (s: Sel) => void }) {
  const { catLabel } = useStore();
  const sortedProducts = useMemo(() => [...products].sort(compareProducts), [products]);
  const p = sortedProducts.find((x) => x.id === sel.pid) ?? sortedProducts[0];
  const cats = useMemo(() => sortCategories(Array.from(new Set(sortedProducts.map((x) => x.category)))), [sortedProducts]);
  const skus = useMemo(() => [...(pricedSkus(p).length ? pricedSkus(p) : p.skus)].sort(compareSkus), [p]);
  return (
    <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5">
      <select className={`${selectCls} min-w-0 flex-1 sm:flex-initial max-w-full`} value={p.id} onChange={(e) => { const np = sortedProducts.find((x) => x.id === e.target.value)!; const nextSkus = [...(pricedSkus(np).length ? pricedSkus(np) : np.skus)].sort(compareSkus); onChange({ pid: np.id, sid: nextSkus[0].id }); }}>
        {cats.map((c) => (<optgroup key={c} label={catLabel(c)}>{sortedProducts.filter((x) => x.category === c).map((x) => <option key={x.id} value={x.id}>{x.name}{x.releaseDate ? ` (${x.releaseDate.slice(0, 4)})` : ''}</option>)}</optgroup>))}
      </select>
      <select className={selectCls} value={sel.sid} onChange={(e) => onChange({ pid: p.id, sid: e.target.value })}>
        {skus.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
    </div>
  );
}

const EmptyNote = ({ text }: { text: string }) => <div className={`${card} p-12 text-center text-sm text-zinc-500`}>{text}</div>;

const useChartColors = () => { const d = useDark(); return { axis: d ? '#9ca0ab' : '#555863', grid: d ? '#262830' : '#e6e7ec', tipBg: d ? '#1c1d22' : '#ffffff', tipBorder: d ? '#2c2e36' : '#e6e7ec', text: d ? '#ececef' : '#1d1d1f' }; };

/* ---------- URLパス・クエリパラメータの双方向同期ユーティリティ ---------- */
export type Tab =
  | 'compare'
  | 'event'
  | 'hatsuuri_2027'
  | 'shingakki_2026'
  | 'hatsuuri_2026'
  | 'budget'
  | 'refurbished'
  | 'timeline'
  | 'fx';

export const TAB_PATH_MAP: Record<Tab, string> = {
  compare: '/',
  event: '/event/',
  hatsuuri_2027: '/hatsuuri_2027/',
  shingakki_2026: '/shingakki_2026/',
  hatsuuri_2026: '/hatsuuri_2026/',
  budget: '/budget/',
  refurbished: '/refurbished/',
  timeline: '/timeline/',
  fx: '/fx/',
};

const DEFAULT_COMPARE_IDS = ['iphone-14', 'iphone-15', 'iphone-16'] as const;
const DEFAULT_EDU_COMPARE_IDS = [
  'macbook-air-13-inch-m5',
  'ipad-air-11-inch-m4',
  'apple-watch-se-3',
] as const;

const CARRIER_STORE_URLS: Record<CarrierId, string> = SHARED_CARRIER_STORE_URLS;

function computePerformanceScore(p: Product, sku: Sku): PerformanceScoreBreakdown {
  return sharedComputePerformanceScore(p, sku);
}

function toSlug(s: string): string {
  return String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function encodeSkuToken(p: Product, sku: Sku): string {
  const stor = (sku.storage || '').trim();
  if (stor && stor !== '-') {
    const sameStorCount = p.skus.filter(
      (k) => (k.storage || '').trim().toUpperCase() === stor.toUpperCase(),
    ).length;
    if (sameStorCount === 1) return stor.replace(/\s+/g, '');
  }
  const lbl = (sku.label || '').trim();
  if (lbl && !/\s/.test(lbl)) return lbl;
  return sku.id;
}

function findProductByQueryToken(products: Product[], rawPid: string): Product | undefined {
  const q = rawPid.trim().normalize('NFKC');
  if (!q) return undefined;
  const qLower = q.toLowerCase();
  const qSlug = toSlug(q);
  return (
    products.find((p) => p.id === q) ??
    products.find((p) => p.id.toLowerCase() === qLower) ??
    products.find((p) => p.name.normalize('NFKC').toLowerCase() === qLower) ??
    products.find((p) => toSlug(p.id) === qSlug || toSlug(p.name) === qSlug) ??
    products.find((p) =>
      String(p.specs.identifier ?? '')
        .toLowerCase()
        .split(';')
        .map((x) => x.trim())
        .includes(qLower),
    ) ??
    products.find((p) =>
      p.skus.some((k) => (k.partNumbers ?? []).some((pn) => pn.toLowerCase() === qLower)),
    )
  );
}

function findSkuByQueryToken(p: Product, rawSku?: string): Sku {
  const defaultSkus = [...(pricedSkus(p).length ? pricedSkus(p) : p.skus)].sort(compareSkus);
  const fallback = defaultSkus[0] ?? p.skus[0];
  if (!rawSku || !rawSku.trim()) return fallback;
  const q = rawSku.trim().normalize('NFKC');
  const qLower = q.toLowerCase();
  const qCompact = qLower.replace(/\s+/g, '');
  const qSlug = toSlug(q);
  return (
    p.skus.find(
      (k) =>
        k.id.toLowerCase() === qLower ||
        k.storage.toLowerCase() === qLower ||
        k.label.toLowerCase() === qLower ||
        (k.partNumbers ?? []).some((pn) => pn.toLowerCase() === qLower),
    ) ??
    p.skus.find(
      (k) =>
        k.id.toLowerCase().replace(/\s+/g, '') === qCompact ||
        k.storage.toLowerCase().replace(/\s+/g, '') === qCompact ||
        k.label.toLowerCase().replace(/\s+/g, '') === qCompact ||
        `${qCompact}gb` === k.storage.toLowerCase().replace(/\s+/g, '') ||
        `${qCompact}gb` === k.label.toLowerCase().replace(/\s+/g, ''),
    ) ??
    p.skus.find(
      (k) => toSlug(k.id) === qSlug || toSlug(k.label) === qSlug || toSlug(k.storage) === qSlug,
    ) ??
    p.skus.find(
      (k) =>
        k.label.toLowerCase().replace(/\s+/g, '').startsWith(qCompact) ||
        k.storage.toLowerCase().replace(/\s+/g, '').startsWith(qCompact),
    ) ??
    fallback
  );
}

function parseCompareQuery(
  compareParam: string | null,
  catalog: Product[],
): { sels: Sel[]; matchedAll: boolean } {
  if (!compareParam || !compareParam.trim()) return { sels: [], matchedAll: true };
  const items = compareParam
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!items.length) return { sels: [], matchedAll: true };

  const out: Sel[] = [];
  const seen = new Set<string>();
  let matchedCount = 0;

  for (const item of items) {
    const colonIdx = item.indexOf(':');
    const rawPid = colonIdx >= 0 ? item.slice(0, colonIdx) : item;
    const rawSku = colonIdx >= 0 ? item.slice(colonIdx + 1) : undefined;
    const p = findProductByQueryToken(catalog, rawPid);
    if (!p) continue;
    matchedCount++;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const sku = findSkuByQueryToken(p, rawSku);
    if (sku) out.push({ pid: p.id, sid: sku.id });
  }

  return { sels: out, matchedAll: matchedCount === items.length };
}

function buildDefaultSels(catalog: Product[], isEdu = false): Sel[] {
  const targetIds = isEdu ? DEFAULT_EDU_COMPARE_IDS : DEFAULT_COMPARE_IDS;
  const matched = targetIds.map((id) => {
    const p = findProductByQueryToken(catalog, id);
    if (!p) return null;
    const sku = isEdu ? findSkuByQueryToken(p) : findSkuByQueryToken(p, '128GB');
    return { pid: p.id, sid: sku.id };
  }).filter((x): x is Sel => Boolean(x));
  if (matched.length) return matched;
  return catalog.slice(-3).map((p) => ({ pid: p.id, sid: p.skus[0]?.id ?? '128' }));
}

export type BudgetCategoryFilter =
  | 'all'
  | 'iPhone'
  | 'iPad'
  | 'Mac'
  | 'Apple Watch'
  | 'Vision'
  | 'AirPods'
  | 'TV & Home'
  | 'アクセサリ';

function parseBudgetCategoryParam(raw: string | null): BudgetCategoryFilter {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'iphone') return 'iPhone';
  if (v === 'ipad') return 'iPad';
  if (v === 'mac') return 'Mac';
  if (v === 'watch' || v === 'apple watch' || v === 'apple-watch') return 'Apple Watch';
  if (v === 'vision' || v === 'vision-pro') return 'Vision';
  if (v === 'airpods') return 'AirPods';
  if (v === 'tv-home' || v === 'tv' || v === 'homepod') return 'TV & Home';
  if (v === 'accessories' || v === 'accessory' || v === 'アクセサリ') return 'アクセサリ';
  return 'all';
}

function encodeBudgetCategoryParam(cat: BudgetCategoryFilter): string {
  switch (cat) {
    case 'iPhone':
      return 'iphone';
    case 'iPad':
      return 'ipad';
    case 'Mac':
      return 'mac';
    case 'Apple Watch':
      return 'watch';
    case 'Vision':
      return 'vision';
    case 'AirPods':
      return 'airpods';
    case 'TV & Home':
      return 'tv-home';
    case 'アクセサリ':
      return 'accessories';
    default:
      return 'all';
  }
}

export type SellMode = 'flea' | 'shop' | 'tradein' | 'custom';

function parseSellModeParam(raw: string | null): SellMode {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'shop') return 'shop';
  if (v === 'tradein' || v === 'apple') return 'tradein';
  if (v === 'custom') return 'custom';
  return 'flea';
}

function parseMyDeviceQuery(
  myParam: string | null,
  catalog: Product[],
): { sel: Sel | null; matched: boolean } {
  if (!myParam || !myParam.trim()) return { sel: null, matched: true };
  const item = myParam.trim();
  const colonIdx = item.indexOf(':');
  const rawPid = colonIdx >= 0 ? item.slice(0, colonIdx) : item;
  const rawSku = colonIdx >= 0 ? item.slice(colonIdx + 1) : undefined;
  const p = findProductByQueryToken(catalog, rawPid);
  if (!p) return { sel: null, matched: false };
  const sku = findSkuByQueryToken(p, rawSku);
  return { sel: { pid: p.id, sid: sku.id }, matched: true };
}

export type CompareShowKey = 'tradein';
export type CompareShowFlags = Record<CompareShowKey, boolean>;

const COMPARE_SHOW_KEYS: CompareShowKey[] = ['tradein'];

const DEFAULT_SHOW_FLAGS: CompareShowFlags = {
  tradein: false,
};

const LS_COMPARE_SHOW = 'apple-price-atlas:compare-show:v1';

function parseShowFlagsParam(raw: string | null): CompareShowFlags | null {
  if (raw === null) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'none' || trimmed === 'simple') {
    return { ...DEFAULT_SHOW_FLAGS };
  }
  if (trimmed === 'all' || trimmed === 'full') {
    return { tradein: true };
  }
  const tokens = new Set(
    trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  return {
    tradein: tokens.has('tradein'),
  };
}

function encodeShowFlagsParam(flags: CompareShowFlags): string | null {
  const active = COMPARE_SHOW_KEYS.filter((k) => flags[k]);
  if (active.length === 0) return null;
  return active.join(',');
}

function loadInitialShowFlags(
  initShowFlags: CompareShowFlags | null,
  hasMyParam: boolean,
): CompareShowFlags {
  if (initShowFlags !== null) {
    return initShowFlags;
  }
  try {
    const raw = localStorage.getItem(LS_COMPARE_SHOW);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          tradein: Boolean(parsed.tradein) || hasMyParam,
        };
      }
    }
  } catch {
    /* noop */
  }
  return {
    ...DEFAULT_SHOW_FLAGS,
    tradein: hasMyParam ? true : false,
  };
}

const LS_COMPARE_SPEC_PREFS = 'apple-price-atlas:compare-spec-prefs:v1';

function loadInitialSpecPrefs(
  initDiffOnly: boolean | null,
  initSpecExpanded: boolean | null,
): { diffOnly: boolean; specExpanded: boolean } {
  let savedDiffOnly = false;
  let savedSpecExpanded = false;
  try {
    const raw = localStorage.getItem(LS_COMPARE_SPEC_PREFS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        savedDiffOnly = Boolean(parsed.diffOnly);
        savedSpecExpanded = Boolean(parsed.specExpanded);
      }
    }
  } catch {
    /* noop */
  }
  return {
    diffOnly: initDiffOnly !== null ? initDiffOnly : savedDiffOnly,
    specExpanded: initSpecExpanded !== null ? initSpecExpanded : savedSpecExpanded,
  };
}

export type PageView = 'app' | 'developers' | 'terms' | 'privacy' | 'notfound';
export type StaticPageView = Exclude<PageView, 'app' | 'notfound'>;

export const VIEW_PATH_MAP: Record<StaticPageView, string> = {
  developers: '/developers/',
  terms: '/terms/',
  privacy: '/privacy/',
};

function parsePageViewParam(raw: string | null): Exclude<PageView, 'notfound'> {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'developers' || v === 'developer' || v === 'portal') return 'developers';
  if (v === 'terms') return 'terms';
  if (v === 'privacy') return 'privacy';
  return 'app';
}

export function buildViewPathAndQuery(
  view: StaticPageView,
  section?: string | null,
  prefix: StorePrefix = getActiveStoreRuntime().prefix,
): string {
  const basePath = buildStorePath(prefix, VIEW_PATH_MAP[view]);
  if (section && section.trim()) {
    const params = new URLSearchParams();
    params.set('section', section.trim().toLowerCase());
    return `${basePath}?${params.toString()}`;
  }
  return basePath;
}

export function buildViewQueryString(view: StaticPageView, section?: string | null): string {
  return buildViewPathAndQuery(view, section);
}

/**
 * 共有URL用: 一時確認用の salePhase や旧式の tab / view パラメータを完全除去したクリーンURLを返す
 */
export function getCleanCurrentShareUrl(): string {
  if (typeof window === 'undefined') return '';
  const u = new URL(window.location.href);
  u.searchParams.delete('salePhase');
  u.searchParams.delete('tab');
  u.searchParams.delete('view');
  return u.toString();
}

/**
 * pathname と search の両方から正規化された画面状態 (locale, currency, isEdu, prefix, view, tab, canonicalPath) を判定する。
 * /event/ アクセス時は、予告期間（preview）または開催中（active）のイベントがあればそのイベントパスへ自動リダイレクトし、
 * 非開催時（ended）は /event/ のオフシーズンイベントハブ画面を表示する。
 */
export function resolveLocationRoute(
  pathname: string,
  search: string,
): {
  locale: StoreLocale;
  currency: StoreCurrency;
  isEdu: boolean;
  prefix: StorePrefix;
  view: PageView;
  tab: Tab;
  canonicalPath: string;
  redirectedFromEvent?: boolean;
} {
  const storeInfo = extractStorePrefixFromPathname(pathname || '/');
  const { locale, currency, isEdu, prefix } = storeInfo;
  const cleanSubPath =
    (storeInfo.restPath || '/')
      .replace(/\/index\.html$/i, '/')
      .replace(/\/+$/, '')
      .toLowerCase() || '/';

  const withPref = (subCanonical: string) => buildStorePath(prefix, subCanonical);

  const resolveEventRoute = () => {
    const phaseOverride = parseSalePhaseOverride(search);
    const activeEvent = resolveActiveEventCampaign({ overridePhase: phaseOverride });
    if (activeEvent) {
      const targetTab = (activeEvent.slug as Tab) || 'hatsuuri_2027';
      return {
        locale,
        currency,
        isEdu,
        prefix,
        view: 'app' as PageView,
        tab: targetTab,
        canonicalPath: withPref(activeEvent.path || '/hatsuuri_2027/'),
        redirectedFromEvent: true,
      };
    }
    return {
      locale,
      currency,
      isEdu,
      prefix,
      view: 'app' as PageView,
      tab: 'event' as Tab,
      canonicalPath: withPref('/event/'),
      redirectedFromEvent: false,
    };
  };

  if (cleanSubPath === '/event' || cleanSubPath === '/events') {
    return resolveEventRoute();
  }
  if (cleanSubPath === '/hatsuuri_2027' || cleanSubPath === '/hatsuuri-2027' || cleanSubPath === '/hatsuuri') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'hatsuuri_2027', canonicalPath: withPref('/hatsuuri_2027/') };
  }
  if (
    cleanSubPath === '/shingakki_2026' ||
    cleanSubPath === '/shingakki-2026' ||
    cleanSubPath === '/gakusei_2026' ||
    cleanSubPath === '/gakusei-2026'
  ) {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'shingakki_2026', canonicalPath: withPref('/shingakki_2026/') };
  }
  if (cleanSubPath === '/hatsuuri_2026' || cleanSubPath === '/hatsuuri-2026') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'hatsuuri_2026', canonicalPath: withPref('/hatsuuri_2026/') };
  }
  if (cleanSubPath === '/budget') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'budget', canonicalPath: withPref('/budget/') };
  }
  if (cleanSubPath === '/refurbished' || cleanSubPath === '/refurb') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'refurbished', canonicalPath: withPref('/refurbished/') };
  }
  if (cleanSubPath === '/timeline') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'timeline', canonicalPath: withPref('/timeline/') };
  }
  if (cleanSubPath === '/fx') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'fx', canonicalPath: withPref('/fx/') };
  }
  if (cleanSubPath === '/developers' || cleanSubPath === '/developer' || cleanSubPath === '/portal') {
    return { locale, currency, isEdu, prefix, view: 'developers', tab: 'compare', canonicalPath: withPref('/developers/') };
  }
  if (cleanSubPath === '/terms') {
    return { locale, currency, isEdu, prefix, view: 'terms', tab: 'compare', canonicalPath: withPref('/terms/') };
  }
  if (cleanSubPath === '/privacy') {
    return { locale, currency, isEdu, prefix, view: 'privacy', tab: 'compare', canonicalPath: withPref('/privacy/') };
  }

  // 既知のどのルートにも一致しない未知サブパスは URL を '/' に潰さず 404 NotFoundView として保持
  if (cleanSubPath !== '/' || !isKnownWebRoutePathname(pathname || '/')) {
    return {
      locale,
      currency,
      isEdu,
      prefix,
      view: 'notfound',
      tab: 'compare',
      canonicalPath: buildStorePath(prefix, storeInfo.restPath || '/'),
    };
  }

  // ルート '/' アクセス時は後方互換の ?view= / ?tab= を解釈してパスベースへ昇格
  const params = new URLSearchParams(search);
  const rawView = (params.get('view') ?? '').trim().toLowerCase();
  if (rawView === 'event' || rawView === 'events') {
    return resolveEventRoute();
  }
  if (rawView === 'developers' || rawView === 'developer' || rawView === 'portal') {
    return { locale, currency, isEdu, prefix, view: 'developers', tab: 'compare', canonicalPath: withPref('/developers/') };
  }
  if (rawView === 'terms') {
    return { locale, currency, isEdu, prefix, view: 'terms', tab: 'compare', canonicalPath: withPref('/terms/') };
  }
  if (rawView === 'privacy') {
    return { locale, currency, isEdu, prefix, view: 'privacy', tab: 'compare', canonicalPath: withPref('/privacy/') };
  }
  if (rawView === 'hatsuuri' || rawView === 'hatsuuri_2027' || rawView === 'hatsuuri-2027') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'hatsuuri_2027', canonicalPath: withPref('/hatsuuri_2027/') };
  }
  if (
    rawView === 'shingakki_2026' ||
    rawView === 'shingakki-2026' ||
    rawView === 'gakusei_2026' ||
    rawView === 'gakusei-2026' ||
    rawView === 'back-to-school-2026'
  ) {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'shingakki_2026', canonicalPath: withPref('/shingakki_2026/') };
  }
  if (rawView === 'hatsuuri_2026' || rawView === 'hatsuuri-2026') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'hatsuuri_2026', canonicalPath: withPref('/hatsuuri_2026/') };
  }

  const rawTab = (params.get('tab') ?? '').trim().toLowerCase();
  if (rawTab === 'event' || rawTab === 'events') {
    return resolveEventRoute();
  }
  if (rawTab === 'hatsuuri' || rawTab === 'hatsuuri_2027' || rawTab === 'hatsuuri-2027') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'hatsuuri_2027', canonicalPath: withPref('/hatsuuri_2027/') };
  }
  if (
    rawTab === 'shingakki_2026' ||
    rawTab === 'shingakki-2026' ||
    rawTab === 'gakusei_2026' ||
    rawTab === 'gakusei-2026' ||
    rawTab === 'back-to-school-2026'
  ) {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'shingakki_2026', canonicalPath: withPref('/shingakki_2026/') };
  }
  if (rawTab === 'hatsuuri_2026' || rawTab === 'hatsuuri-2026') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'hatsuuri_2026', canonicalPath: withPref('/hatsuuri_2026/') };
  }
  if (rawTab === 'budget') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'budget', canonicalPath: withPref('/budget/') };
  }
  if (rawTab === 'refurbished' || rawTab === 'refurb') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'refurbished', canonicalPath: withPref('/refurbished/') };
  }
  if (rawTab === 'timeline') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'timeline', canonicalPath: withPref('/timeline/') };
  }
  if (rawTab === 'fx') {
    return { locale, currency, isEdu, prefix, view: 'app', tab: 'fx', canonicalPath: withPref('/fx/') };
  }

  return { locale, currency, isEdu, prefix, view: 'app', tab: 'compare', canonicalPath: withPref('/') };
}

function normalizeIncomingSearchForRoute(
  route: { view: PageView; tab: Tab },
  search: string,
): string {
  if (route.view === 'notfound') {
    if (!search || search === '?') return '';
    return search.startsWith('?') ? search : `?${search}`;
  }

  const incoming = new URLSearchParams(search);
  const out = new URLSearchParams();

  if (route.view === 'terms' || route.view === 'privacy') {
    const sec = (incoming.get('section') ?? '').trim().toLowerCase();
    if (sec) out.set('section', sec);
  } else if (route.view === 'developers') {
    const devTab = (incoming.get('tab') ?? '').trim().toLowerCase();
    if (['applications', 'members', 'docs', 'keys'].includes(devTab)) {
      out.set('tab', devTab);
    }
  } else if (route.tab === 'compare') {
    for (const k of [
      'compare',
      'my',
      'sellMode',
      'sellCustom',
      'mode',
      'mnp',
      'show',
      'diffOnly',
      'specs',
    ]) {
      const v = incoming.get(k);
      if (v !== null && v !== '') out.set(k, v);
    }
  } else if (route.tab === 'budget') {
    for (const k of ['maxPrice', 'cat', 'mnp']) {
      const v = incoming.get(k);
      if (v !== null && v !== '') out.set(k, v);
    }
  }

  const phaseOverride = parseSalePhaseOverride(search);
  if (phaseOverride) {
    out.set('salePhase', phaseOverride);
  }

  const str = out.toString();
  return str ? `?${str}` : '';
}

function withSalePhaseQuery(baseSearch: string, salePhaseOverride: NewYearSalePhase | null): string {
  if (!salePhaseOverride) return baseSearch;
  return baseSearch
    ? `${baseSearch}&salePhase=${salePhaseOverride}`
    : `?salePhase=${salePhaseOverride}`;
}

function parseUrlSearchParams(search: string, pathname = '/') {
  const params = new URLSearchParams(search);
  const route = resolveLocationRoute(pathname, search);
  const { locale, currency, isEdu, prefix, view, tab } = route;
  const salePhaseOverride = parseSalePhaseOverride(search);
  const sectionRaw = (params.get('section') ?? '').trim().toLowerCase();
  const section: string | null = sectionRaw || null;
  const compareRaw = params.get('compare');
  const modeRaw = (params.get('mode') ?? '').toLowerCase();
  const mode: Mode = modeRaw === 'program' || modeRaw === 'return' ? 'return' : 'bulk';
  const mnpRaw = (params.get('mnp') ?? '').toLowerCase();
  const mnp = mnpRaw === '1' || mnpRaw === 'true';
  const maxPriceNum = parseInt(params.get('maxPrice') ?? '', 10);
  const defaultBudget = currency === 'USD' ? 1000 : 80000;
  const maxPrice =
    currency === 'USD'
      ? Number.isFinite(maxPriceNum) && maxPriceNum >= 100 && maxPriceNum <= 5000
        ? Math.round(maxPriceNum / 50) * 50
        : defaultBudget
      : Number.isFinite(maxPriceNum) && maxPriceNum >= 10000 && maxPriceNum <= 300000
        ? Math.round(maxPriceNum / 5000) * 5000
        : defaultBudget;
  const budgetCat = parseBudgetCategoryParam(params.get('cat'));
  const myRaw = params.get('my');
  const sellMode = parseSellModeParam(params.get('sellMode'));
  const sellCustomNum = parseInt(params.get('sellCustom') ?? '', 10);
  const sellCustom =
    Number.isFinite(sellCustomNum) && sellCustomNum >= 0 && sellCustomNum <= 500000
      ? sellCustomNum
      : currency === 'USD'
        ? 300
        : 42000;
  const showFlags = parseShowFlagsParam(params.get('show'));
  const rawDiffOnly = params.get('diffOnly');
  const diffOnly: boolean | null =
    rawDiffOnly === null
      ? null
      : rawDiffOnly === '1' || rawDiffOnly.toLowerCase() === 'true';
  const rawSpecs = params.get('specs');
  const specExpanded: boolean | null =
    rawSpecs === null
      ? null
      : rawSpecs.toLowerCase() === 'all' || rawSpecs.toLowerCase() === 'full' || rawSpecs === '1';
  return {
    locale,
    currency,
    isEdu,
    prefix,
    view,
    section,
    compareRaw,
    mode,
    mnp,
    tab,
    maxPrice,
    budgetCat,
    myRaw,
    sellMode,
    sellCustom,
    showFlags,
    diffOnly,
    specExpanded,
    salePhaseOverride,
    canonicalPath: route.canonicalPath,
  };
}

function buildShareSearchString(
  products: Product[],
  sels: Sel[],
  mode: Mode,
  mnp: boolean,
  tab: Tab,
  budgetMaxPrice = 80000,
  budgetCat: BudgetCategoryFilter = 'all',
  mySel: Sel | null = null,
  sellMode: SellMode = 'flea',
  sellCustom = 42000,
  showFlags: CompareShowFlags = DEFAULT_SHOW_FLAGS,
  diffOnly = false,
  specExpanded = false,
): string {
  const defaultBudget = getActiveStoreRuntime().currency === 'USD' ? 1000 : 80000;
  // /budget/ では予算検索条件クエリのみを発行（不要な tab= や compare= は含めない）
  if (tab === 'budget') {
    const bParts: string[] = [];
    if (budgetMaxPrice !== defaultBudget || budgetCat !== 'all') {
      bParts.push(`maxPrice=${budgetMaxPrice}`);
      bParts.push(`cat=${encodeBudgetCategoryParam(budgetCat)}`);
    }
    if (mnp && getActiveStoreRuntime().locale === 'ja') {
      bParts.push('mnp=1');
    }
    return bParts.length ? `?${bParts.join('&')}` : '';
  }

  // /hatsuuri_2027/ ・ /refurbished/ ・ /timeline/ ・ /fx/ はパス自体で画面を表すためクリーンURL
  if (tab !== 'compare') {
    return '';
  }

  const parts: string[] = [];
  const compareTokens = sels
    .map((s) => {
      const p = products.find((x) => x.id === s.pid);
      if (!p) return null;
      const sku = p.skus.find((k) => k.id === s.sid) ?? p.skus[0];
      if (!sku) return encodeURIComponent(p.id);
      const skuToken = encodeSkuToken(p, sku);
      return `${encodeURIComponent(p.id)}:${encodeURIComponent(skuToken)}`;
    })
    .filter((x): x is string => Boolean(x));

  if (compareTokens.length > 0) {
    parts.push(`compare=${compareTokens.join(',')}`);
  }
  if (mySel) {
    const mp = products.find((x) => x.id === mySel.pid);
    if (mp) {
      const msku = mp.skus.find((k) => k.id === mySel.sid) ?? mp.skus[0];
      const mToken = msku ? `${encodeURIComponent(mp.id)}:${encodeURIComponent(encodeSkuToken(mp, msku))}` : encodeURIComponent(mp.id);
      parts.push(`my=${mToken}`);
      parts.push(`sellMode=${encodeURIComponent(sellMode)}`);
      if (sellMode === 'custom') {
        parts.push(`sellCustom=${Math.max(0, Math.round(sellCustom))}`);
      }
    }
  }
  parts.push(`mode=${mode === 'return' ? 'program' : 'full'}`);
  if (mnp) {
    parts.push('mnp=1');
  }
  const showParam = encodeShowFlagsParam(showFlags);
  if (showParam) {
    parts.push(`show=${showParam}`);
  }
  if (diffOnly) {
    parts.push('diffOnly=1');
  }
  if (specExpanded) {
    parts.push('specs=all');
  }
  return parts.length ? `?${parts.join('&')}` : '';
}


export function isProductDiscontinued(p: Product, sku: Sku): boolean {
  return sharedIsProductDiscontinued(p, sku);
}

export {
  CompareView,
  NewYearSaleView,
  UsedOffersModal,
  UsedShopOffersModal,
  BudgetSearchModal,
  BudgetView,
  RefurbishedView,
  TimelineView,
  LaunchFxView,
  FxView,
  round1,
  SAMPLE_PRODUCTS,
  APPLEDB_IDS,
  SAMPLE_DISCONTINUED,
  BUILTIN_DATASET,
  TAX,
  CARRIER_ORDER,
  CARRIER_META,
  carrierLabelOf,
  ThemeCtx,
  useDark,
  carrierColor,
  yen,
  signedYen,
  signedPct,
  ts,
  ym,
  ymJp,
  lastOf,
  impliedRate,
  marketRate,
  rateDiffVal,
  fairJpyVal,
  signedRate,
  yenAxis,
  buildYenAxis,
  buildDeviceTimeline,
  skuPriced,
  pricedSkus,
  CATEGORY_ORDER,
  catRank,
  sortCategories,
  skuConnRank,
  skuRamRank,
  skuStorRank,
  skuMmRank,
  compareSkus,
  deviceSubfamilyRank,
  screenSizeRank,
  chipTierRank,
  portVariantRank,
  compareProducts,
  CATEGORY_ICON,
  CatIcon,
  carrierValue,
  getProductConnectivityOptions,
  findSiblingSkuByConnectivity,
  findSiblingCellularSku,
  getCarrierUnavailableInfo,
  SPEC_GROUPS,
  resolveSpecRaw,
  releaseElapsedText,
  SPEC_ROWS,
  APPLEDB_URL,
  addDays,
  specText,
  getColSpecDisplayValue,
  evaluateSpecRows,
  formatFxComparisonText,
  evaluateCurrentFxFairness,
  buildCompareTable,
  toMarkdown,
  toCSV,
  copyText,
  downloadBlob,
  downloadFile,
  downloadXlsx,
  buildCompareExcelSheets,
  card,
  glassCls,
  selectCls,
  btnCls,
  primaryBtnCls,
  excelBtnCls,
  secondaryActionBtnCls,
  CarrierBadge,
  DeltaBadge,
  ResaleBadge,
  TrustedShopBadge,
  CompactCardFxLine,
  FxRatePairChip,
  CurrentFxFairnessBadge,
  Segmented,
  Toggle,
  SectionTitle,
  ProductSkuPicker,
  EmptyNote,
  useChartColors,
  DEFAULT_COMPARE_IDS,
  CARRIER_STORE_URLS,
  appleStoreUrlForCategory,
  computePerformanceScore,
  getWatchCaseMaterialOptions,
  findSiblingSkuByCaseMaterial,
  getWatchSizeOptions,
  findSiblingSkuByWatchSize,
  getPackOptions,
  getDisplayGlassOptions,
  getDisplayGlassNames,
  getDisplayStandNames,
  findSiblingSkuByDisplayGlass,
  findSiblingSkuByDisplayStand,
  toSlug,
  encodeSkuToken,
  findProductByQueryToken,
  findSkuByQueryToken,
  parseCompareQuery,
  buildDefaultSels,
  parseBudgetCategoryParam,
  encodeBudgetCategoryParam,
  parseSellModeParam,
  parseMyDeviceQuery,
  COMPARE_SHOW_KEYS,
  DEFAULT_SHOW_FLAGS,
  LS_COMPARE_SHOW,
  parseShowFlagsParam,
  encodeShowFlagsParam,
  loadInitialShowFlags,
  LS_COMPARE_SPEC_PREFS,
  loadInitialSpecPrefs,
  parseUrlSearchParams,
  buildShareSearchString,
};

export type {
  DeviceTimelinePoint,
  Mode,
  Sel,
  XlsCellKind,
  XlsCell,
  XlsSheet,
  RefurbCategoryFilter,
  RefurbishedDataset,
  RefurbishedItem,
  RefurbishedSpecs,
  RefurbSortKey,
  RefurbStockStatus,
};

/* =====================================================================================
 * 8. App
 * ===================================================================================== */

const LS_DATA = 'apple-price-atlas:data:v5';
const LS_EXT = 'apple-price-atlas:ext-version';
const LS_AUTODB = 'apple-price-atlas:appledb-auto';

export default function App() {
  const initialQueryRef = useRef(() =>
    typeof window !== 'undefined'
      ? parseUrlSearchParams(window.location.search, window.location.pathname)
      : {
          locale: 'ja' as StoreLocale,
          currency: 'JPY' as StoreCurrency,
          isEdu: false,
          prefix: '' as StorePrefix,
          view: 'app' as PageView,
          section: null as string | null,
          compareRaw: null as string | null,
          mode: 'bulk' as Mode,
          mnp: false,
          tab: 'compare' as Tab,
          maxPrice: 80000,
          budgetCat: 'all' as BudgetCategoryFilter,
          myRaw: null as string | null,
          sellMode: 'flea' as SellMode,
          sellCustom: 42000,
          showFlags: null as CompareShowFlags | null,
          diffOnly: null as boolean | null,
          specExpanded: null as boolean | null,
          salePhaseOverride: null as NewYearSalePhase | null,
          canonicalPath: '/',
        },
  );
  const initQuery = useMemo(() => initialQueryRef.current(), []);
  const pendingCompareRef = useRef<string | null>(initQuery.compareRaw);
  const pendingMyRef = useRef<string | null>(initQuery.myRaw);

  const dark = false;
  const [locale, setLocaleState] = useState<StoreLocale>(() => initQuery.locale);
  const [isEdu, setIsEduState] = useState<boolean>(() => initQuery.isEdu);

  // レンダー同期時点でグローバル通貨・プレフィックスを更新（非フック純関数の yen() 等も即時追従させる）
  const activeRuntime = setActiveStoreRuntime(locale, isEdu);
  const { currency, prefix } = activeRuntime;

  const [products, setProducts] = useState<Product[]>(() => {
    try { const raw = localStorage.getItem(LS_DATA); if (raw) { const r = normalizeDataset(JSON.parse(raw)); if (r.products.length) return r.products; } } catch { /* noop */ }
    return normalizeDataset(BUILTIN_DATASET).products;
  });
  const productsRef = useRef(products);
  productsRef.current = products;

  // 現在の { locale, isEdu } に合わせて投影した商品リスト（学割モード時は対象4カテゴリ現行31モデルに絞り込み＆学割価格適用、英語時はUSD価格適用）
  const storeProducts = useMemo(
    () => projectCatalogForStore(products, { locale, isEdu }),
    [products, locale, isEdu],
  );
  const storeProductsRef = useRef(storeProducts);
  storeProductsRef.current = storeProducts;

  const [pageView, setPageView] = useState<PageView>(() => initQuery.view);
  const [locationPathname, setLocationPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : initQuery.canonicalPath,
  );
  const [viewSection, setViewSection] = useState<string | null>(() => initQuery.section);
  const [tab, setTab] = useState<Tab>(() => initQuery.tab);
  const [salePhaseOverride, setSalePhaseOverride] = useState<NewYearSalePhase | null>(
    () => initQuery.salePhaseOverride,
  );
  const salePhase = useMemo<NewYearSalePhase>(
    () => resolveNewYearSalePhase({ overridePhase: salePhaseOverride }),
    [salePhaseOverride],
  );
  const showSalePromotion = salePhase !== 'ended';
  const [mode, setMode] = useState<Mode>(() => initQuery.mode);
  const [mnp, setMnp] = useState<boolean>(() => initQuery.mnp);
  const [budgetMaxPrice, setBudgetMaxPrice] = useState<number>(() => initQuery.maxPrice);
  const [budgetCat, setBudgetCat] = useState<BudgetCategoryFilter>(() => initQuery.budgetCat);
  const [sellMode, setSellMode] = useState<SellMode>(() => initQuery.sellMode);
  const [sellCustom, setSellCustom] = useState<number>(() => initQuery.sellCustom);
  const [showFlags, setShowFlags] = useState<CompareShowFlags>(() =>
    loadInitialShowFlags(initQuery.showFlags, Boolean(initQuery.myRaw)),
  );
  const [diffOnly, setDiffOnly] = useState<boolean>(
    () => loadInitialSpecPrefs(initQuery.diffOnly, initQuery.specExpanded).diffOnly,
  );
  const [specExpanded, setSpecExpanded] = useState<boolean>(
    () => loadInitialSpecPrefs(initQuery.diffOnly, initQuery.specExpanded).specExpanded,
  );
  const [mySel, setMySel] = useState<Sel | null>(() => {
    if (initQuery.myRaw) {
      const parsed = parseMyDeviceQuery(initQuery.myRaw, products);
      if (parsed.matched && parsed.sel) {
        pendingMyRef.current = null;
        return parsed.sel;
      }
    } else {
      pendingMyRef.current = null;
    }
    return null;
  });
  const [sels, setSels] = useState<Sel[]>(() => {
    const initialCatalog = projectCatalogForStore(products, {
      locale: initQuery.locale,
      isEdu: initQuery.isEdu,
    });
    if (initQuery.compareRaw) {
      const parsed = parseCompareQuery(initQuery.compareRaw, initialCatalog);
      if (parsed.matchedAll && parsed.sels.length > 0) {
        pendingCompareRef.current = null;
        return parsed.sels;
      }
      if (parsed.sels.length > 0) {
        return parsed.sels;
      }
    } else {
      pendingCompareRef.current = null;
    }
    return buildDefaultSels(initialCatalog.length ? initialCatalog : products, initQuery.isEdu);
  });
  const cleanSingleCompareRef = useRef<{
    pid: string;
    sid: string;
    mode: Mode;
    mnp: boolean;
  } | null>(null);
  const initialRobotsContentRef = useRef<{ captured: boolean; content: string | null }>({
    captured: false,
    content: null,
  });
  const [toastMsg, setToastMsg] = useState('');
  const [refurbDataset, setRefurbDataset] = useState<RefurbishedDataset | null>(null);
  const toastTimer = useRef<number>();

  const toast = useCallback((m: string) => { setToastMsg(m); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToastMsg(''), 2200); }, []);

  const t = useCallback((ja: string, en: string) => (locale === 'en' ? en : ja), [locale]);
  const catLabel = useCallback(
    (c: string) => translateCategoryLabel(c, locale),
    [locale],
  );
  const buildPath = useCallback(
    (subPath: string) => buildStorePath(prefix, subPath),
    [prefix],
  );

  // 言語（ja/en）や学割モード（isEdu）を画面上から切り替えるハンドラ（URLのプレフィックス・予算通貨スケールも連動）
  const applyStoreModeChange = useCallback(
    (nextLocale: StoreLocale, nextEdu: boolean) => {
      const nextCurrency: StoreCurrency = nextLocale === 'en' ? 'USD' : 'JPY';
      setActiveStoreRuntime(nextLocale, nextEdu);
      setLocaleState(nextLocale);
      setIsEduState(nextEdu);
      if (nextLocale === 'en') {
        setMode('bulk');
        setMnp(false);
      }
      setBudgetMaxPrice((prev) => normalizeBudgetForCurrency(prev, nextCurrency));
      if (
        nextEdu &&
        budgetCat !== 'all' &&
        budgetCat !== 'Mac' &&
        budgetCat !== 'iPad' &&
        budgetCat !== 'Apple Watch' &&
        budgetCat !== 'アクセサリ'
      ) {
        setBudgetCat('all');
      }
      if (typeof window !== 'undefined') {
        const nextPrefix = resolveStorePrefix(nextLocale, nextEdu);
        const subPath =
          pageView === 'notfound'
            ? extractStorePrefixFromPathname(window.location.pathname).restPath
            : pageView === 'app'
              ? TAB_PATH_MAP[tab]
              : VIEW_PATH_MAP[pageView];
        const nextPath = buildStorePath(nextPrefix, subPath);
        window.history.pushState(null, '', `${nextPath}${window.location.search}`);
        setLocationPathname(nextPath);
      }
    },
    [budgetCat, pageView, tab],
  );

  const setLocale = useCallback(
    (nextLocale: StoreLocale) => applyStoreModeChange(nextLocale, isEdu),
    [applyStoreModeChange, isEdu],
  );
  const setIsEdu = useCallback(
    (nextEdu: boolean) => applyStoreModeChange(locale, nextEdu),
    [applyStoreModeChange, locale],
  );

  const storeCtxValue = useMemo<StoreContextValue>(
    () => ({
      locale,
      currency,
      isEdu,
      prefix,
      t,
      catLabel,
      buildPath,
      setLocale,
      setIsEdu,
      setStoreMode: applyStoreModeChange,
      eduEligibilityNote: isEdu
        ? locale === 'en'
          ? EDU_ELIGIBILITY_NOTE_EN
          : EDU_ELIGIBILITY_NOTE_JA
        : locale === 'en'
          ? EDU_ELIGIBILITY_NOTE_EN
          : EDU_ELIGIBILITY_NOTE_JA,
    }),
    [locale, currency, isEdu, prefix, t, catLabel, buildPath, setLocale, setIsEdu, applyStoreModeChange],
  );

  // 旧URL（/?tab=..., /?view=...）、/event/ 開催中自動リダイレクト、およびプレフィックス正規化
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const route = resolveLocationRoute(window.location.pathname, window.location.search);
    const cleanSearch = normalizeIncomingSearchForRoute(route, window.location.search);
    if (route.tab !== tab) setTab(route.tab);
    if (route.view !== pageView) setPageView(route.view);
    if (route.locale !== locale) setLocaleState(route.locale);
    if (route.isEdu !== isEdu) setIsEduState(route.isEdu);
    if (window.location.pathname !== route.canonicalPath || window.location.search !== cleanSearch) {
      window.history.replaceState(
        null,
        '',
        `${route.canonicalPath}${cleanSearch}${window.location.hash}`,
      );
    }
    setLocationPathname(route.canonicalPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // html lang 属性と document.title / meta description / robots の自動設定（日本語/英語・通常/学割・404対応）
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = locale === 'en' ? 'en' : 'ja';

    // 初回実行時に元の <meta name="robots"> の状態を記録
    if (!initialRobotsContentRef.current.captured) {
      const existingRobots = document.querySelector('meta[name="robots"]');
      initialRobotsContentRef.current = {
        captured: true,
        content: existingRobots ? existingRobots.getAttribute('content') : null,
      };
    }

    // 404 表示中は noindex, nofollow を付与し、通常画面へ SPA 遷移した際は除去または初期状態へ復帰
    let robotsMeta = document.querySelector('meta[name="robots"]');
    if (pageView === 'notfound') {
      if (!robotsMeta) {
        robotsMeta = document.createElement('meta');
        robotsMeta.setAttribute('name', 'robots');
        document.head.appendChild(robotsMeta);
      }
      robotsMeta.setAttribute('content', 'noindex, nofollow');
    } else if (robotsMeta) {
      if (initialRobotsContentRef.current.content !== null) {
        robotsMeta.setAttribute('content', initialRobotsContentRef.current.content);
      } else {
        robotsMeta.remove();
      }
    }

    const defaultDesc =
      locale === 'en'
        ? isEdu
          ? 'Apple Price Atlas (Education Store Mode) | Compare U.S. Apple Education pricing (USD) and 61 hardware specs across eligible Mac, iPad, newly added Apple Watch, and accessories.'
          : 'Apple Price Atlas | Comprehensive comparison database & Public REST API / Remote MCP for Apple specs, U.S. Apple Store USD pricing, price revision timelines, and exchange rate analysis.'
        : isEdu
          ? 'Apple Price Atlas（学生・教職員向け学割モード）| 現行Mac・iPad・新規追加のApple Watch・対象アクセサリの学割価格と61項目詳細スペック・中古・整備済品を一括比較。'
          : 'Apple Price Atlas | 歴代Apple製品のスペック・キャリア価格・中古相場・整備済品の完全比較データベース。';
    const nextDesc =
      pageView === 'notfound'
        ? locale === 'en'
          ? 'The requested page could not be found on Apple Price Atlas. Search Apple device specs, U.S. Store USD pricing, Certified Refurbished stock, and price revision timelines.'
          : 'お探しのページは見つかりませんでした。Apple製品のスペック比較・価格改定履歴・認定整備済品・予算検索からお探しいただけます。'
        : defaultDesc;

    const ogLocale = document.querySelector('meta[property="og:locale"]');
    if (ogLocale) {
      ogLocale.setAttribute('content', locale === 'en' ? 'en_US' : 'ja_JP');
    }

    const eduTag = isEdu
      ? locale === 'en'
        ? ' [Apple Education Pricing]'
        : '【学生・教職員価格】'
      : '';

    let nextTitle: string;
    if (pageView === 'notfound') {
      nextTitle =
        locale === 'en'
          ? '404 Page Not Found | Apple Price Atlas'
          : '404 ページが見つかりません | Apple Price Atlas';
    } else if (pageView === 'developers') {
      nextTitle =
        locale === 'en'
          ? 'REST API & Remote MCP Developer Console | Apple Price Atlas'
          : 'API・開発者コンソール | Apple Price Atlas';
    } else if (pageView === 'terms') {
      nextTitle =
        locale === 'en'
          ? 'Terms of Use | Apple Price Atlas'
          : viewSection === 'api'
            ? 'API利用規約・利用規約 | Apple Price Atlas'
            : '利用規約 | Apple Price Atlas';
    } else if (pageView === 'privacy') {
      nextTitle =
        locale === 'en'
          ? 'Privacy Policy | Apple Price Atlas'
          : 'プライバシーポリシー | Apple Price Atlas';
    } else {
      switch (tab) {
        case 'event':
          nextTitle =
            locale === 'en'
              ? 'Apple Sale & Promotion Hub — Past Archives | Apple Price Atlas'
              : 'セール・イベント案内＆過去キャンペーンアーカイブ | Apple Price Atlas';
          break;
        case 'hatsuuri_2027':
          nextTitle =
            locale === 'en'
              ? 'Apple New Year Sale 2027 (Japan) Comparison & Net Prices | Apple Price Atlas'
              : 'Appleの初売り2027 損得比較・実質価格 vs 整備済品・中古早見表 | Apple Price Atlas';
          break;
        case 'shingakki_2026':
          nextTitle =
            locale === 'en'
              ? 'Apple Back to School 2026 (Education Promo) Historical Archive | Apple Price Atlas'
              : '新学期を始めよう 2026（Apple学割キャンペーン）学割価格・還元額・実質価格アーカイブ | Apple Price Atlas';
          break;
        case 'hatsuuri_2026':
          nextTitle =
            locale === 'en'
              ? 'Apple New Year Sale 2026 Historical Price & Gift Card Archive | Apple Price Atlas'
              : 'Appleの初売り 2026 開催当時定価・ギフトカード還元額・実質価格アーカイブ | Apple Price Atlas';
          break;
        case 'budget':
          nextTitle =
            locale === 'en'
              ? `Best Apple Devices by Budget (USD${isEdu ? ' Edu' : ''}) | Apple Price Atlas`
              : `予算から探す（最高スペック逆算検索）${eduTag} | Apple Price Atlas`;
          break;
        case 'refurbished':
          nextTitle =
            locale === 'en'
              ? 'Apple Certified Refurbished Stock & Discount Tracker | Apple Price Atlas'
              : `Apple認定整備済品 在庫・割引率・中古最安値比較${eduTag} | Apple Price Atlas`;
          break;
        case 'timeline':
          nextTitle =
            locale === 'en'
              ? `Apple Price History & Revision Timeline (${currency})${eduTag} | Apple Price Atlas`
              : `Apple製品 価格改定タイムライン${eduTag} | Apple Price Atlas`;
          break;
        case 'fx':
          nextTitle =
            locale === 'en'
              ? 'Apple US USD vs Japan JPY Launch Price & FX Rate Analysis | Apple Price Atlas'
              : '発売時価格×為替レート推移分析 | Apple Price Atlas';
          break;
        default:
          nextTitle =
            locale === 'en'
              ? isEdu
                ? 'Apple Education Store Pricing Comparison (Mac, iPad, Apple Watch & Accessories in USD) | Apple Price Atlas'
                : 'Apple Price Atlas | Complete Apple Specs, US Store USD Pricing & Price History Comparison'
              : isEdu
                ? 'Apple 学生・教職員価格（学割）比較データベース（Mac・iPad・Apple Watch・アクセサリ） | Apple Price Atlas'
                : 'Apple Price Atlas | 歴代Apple製品のスペック・キャリア価格・中古相場・整備済品の完全比較データベース';
          break;
      }
    }

    document.title = nextTitle;
    const setMetaContent = (selector: string, val: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', val);
    };
    setMetaContent('meta[name="description"]', nextDesc);
    setMetaContent('meta[property="og:title"]', nextTitle);
    setMetaContent('meta[property="og:description"]', nextDesc);
    setMetaContent('meta[name="twitter:title"]', nextTitle);
    setMetaContent('meta[name="twitter:description"]', nextDesc);
  }, [pageView, viewSection, tab, locale, isEdu, currency]);

  // 比較テーブルの機種名ヘッダー行を、グローバルヘッダーの直下に固定するため高さを CSS 変数へ反映
  const appHeaderRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = appHeaderRef.current;
    if (!el) return;
    const apply = () => document.documentElement.style.setProperty('--app-header-h', `${Math.round(el.getBoundingClientRect().height)}px`);
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    window.addEventListener('resize', apply);
    return () => { ro?.disconnect(); window.removeEventListener('resize', apply); };
  }, []);
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      localStorage.removeItem('apple-price-atlas:theme');
      localStorage.removeItem('apple-price-atlas:theme:v2');
    } catch { /* noop */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(LS_DATA, JSON.stringify({ schemaVersion: 1, products })); } catch { /* noop */ } }, [products]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_COMPARE_SHOW, JSON.stringify(showFlags));
    } catch {
      /* noop */
    }
  }, [showFlags]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_COMPARE_SPEC_PREFS, JSON.stringify({ diffOnly, specExpanded }));
    } catch {
      /* noop */
    }
  }, [diffOnly, specExpanded]);

  // 起動時の自動読み込み
  useEffect(() => {
    const autoDb = (() => { try { return localStorage.getItem(LS_AUTODB) !== 'off'; } catch { return true; } })();
    (async () => {
      let cur = productsRef.current; let dirty = false; const notes: string[] = [];
      try {
        const r = await fetch('/products.json');
        if (r.ok) {
          const j = await r.json(); const ver = String(j?.meta?.generatedAt ?? '');
          if (ver && (localStorage.getItem(LS_EXT) !== ver || cur.length <= SAMPLE_PRODUCTS.length)) {
            const { products: ps } = normalizeDataset(j);
            if (ps.length) { cur = mergeProducts(cur, ps); dirty = true; localStorage.setItem(LS_EXT, ver); notes.push(locale === 'en' ? `Catalog (${ps.length} models)` : `products.json ${ps.length}製品`); }
          }
        }
      } catch { /* noop */ }
      try {
        const rr = await fetch('/refurbished.json');
        if (rr.ok) {
          const rj = await rr.json();
          if (rj && Array.isArray(rj.items)) {
            setRefurbDataset(rj as RefurbishedDataset);
          }
        }
      } catch { /* noop */ }
      if (autoDb) {
        try {
          const r = await fetch(APPLEDB_URL);
          if (r.ok) { const res = applyAppleDb(cur, await r.json()); if (JSON.stringify(res.products) !== JSON.stringify(cur)) { cur = res.products; dirty = true; notes.push('AppleDB'); } }
        } catch { /* noop */ }
      }
      if (dirty) { setProducts(cur); toast(`${locale === 'en' ? 'Loaded: ' : '自動適用: '}${notes.join(' + ')}`); }
      const projected = projectCatalogForStore(cur, getActiveStoreRuntime());
      if (pendingCompareRef.current) {
        const raw = pendingCompareRef.current;
        pendingCompareRef.current = null;
        const parsed = parseCompareQuery(raw, projected);
        if (parsed.sels.length > 0) {
          setSels(parsed.sels);
        } else {
          setSels(buildDefaultSels(projected, getActiveStoreRuntime().isEdu));
        }
      }
      if (pendingMyRef.current) {
        const rawMy = pendingMyRef.current;
        pendingMyRef.current = null;
        const parsedMy = parseMyDeviceQuery(rawMy, cur);
        if (parsedMy.sel) {
          setMySel(parsedMy.sel);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // storeProducts（または学割モード切替）が変わったとき選択機種を整合させる
  useEffect(() => {
    if (pendingMyRef.current) {
      const parsedMy = parseMyDeviceQuery(pendingMyRef.current, products);
      if (parsedMy.matched && parsedMy.sel) {
        pendingMyRef.current = null;
        setMySel(parsedMy.sel);
      }
    }
    if (pendingCompareRef.current) {
      const parsed = parseCompareQuery(pendingCompareRef.current, storeProducts);
      if (parsed.matchedAll && parsed.sels.length > 0) {
        pendingCompareRef.current = null;
        setSels(parsed.sels);
        return;
      }
      if (parsed.sels.length > 0) {
        setSels(parsed.sels);
        return;
      }
      if (products.length > SAMPLE_PRODUCTS.length) {
        pendingCompareRef.current = null;
      } else {
        return;
      }
    }
    if (!storeProducts.length) return;
    setSels((cur) => {
      const valid = cur
        .filter((s) => storeProducts.some((p) => p.id === s.pid))
        .map((s) => {
          const p = storeProducts.find((x) => x.id === s.pid)!;
          return p.skus.some((k) => k.id === s.sid) ? s : { pid: p.id, sid: p.skus[0].id };
        });
      if (valid.length) {
        return valid.length === cur.length && valid.every((v, i) => v.pid === cur[i].pid && v.sid === cur[i].sid)
          ? cur
          : valid;
      }
      return buildDefaultSels(storeProducts, isEdu);
    });
  }, [storeProducts, products, isEdu]);

  // ブラウザの戻る・進む操作 (popstate) 時に pathname + search の両方から状態を復元
  useEffect(() => {
    const onPopState = () => {
      const q = parseUrlSearchParams(window.location.search, window.location.pathname);
      const route = resolveLocationRoute(window.location.pathname, window.location.search);
      const cleanSearch = normalizeIncomingSearchForRoute(route, window.location.search);
      if (window.location.pathname !== route.canonicalPath || window.location.search !== cleanSearch) {
        window.history.replaceState(
          null,
          '',
          `${route.canonicalPath}${cleanSearch}${window.location.hash}`,
        );
      }
      cleanSingleCompareRef.current = null;
      setLocationPathname(route.canonicalPath);
      setActiveStoreRuntime(q.locale, q.isEdu);
      setLocaleState(q.locale);
      setIsEduState(q.isEdu);
      setPageView(q.view);
      setViewSection(q.section);
      setSalePhaseOverride(q.salePhaseOverride);
      setMode(q.locale === 'en' ? 'bulk' : q.mode);
      setMnp(q.locale === 'en' ? false : q.mnp);
      setTab(q.tab);
      setBudgetMaxPrice(q.maxPrice);
      setBudgetCat(q.budgetCat);
      setSellMode(q.sellMode);
      setSellCustom(q.sellCustom);
      if (q.showFlags) {
        setShowFlags(q.showFlags);
      }
      if (q.diffOnly !== null) {
        setDiffOnly(q.diffOnly);
      }
      if (q.specExpanded !== null) {
        setSpecExpanded(q.specExpanded);
      }
      const projected = projectCatalogForStore(productsRef.current, {
        locale: q.locale,
        isEdu: q.isEdu,
      });
      setMySel(parseMyDeviceQuery(q.myRaw, productsRef.current).sel);
      if (q.compareRaw) {
        const parsed = parseCompareQuery(q.compareRaw, projected);
        if (parsed.sels.length > 0) setSels(parsed.sels);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // 選択状態 (pageView === 'app' のときのみ) を正規パス + 条件クエリへリアルタイム同期 (リロードなし)
  useEffect(() => {
    if (typeof window === 'undefined' || pageView !== 'app') return;
    if (tab === 'compare' && (pendingCompareRef.current || pendingMyRef.current)) return;

    // /event/ 表示中に開催中イベントがある場合は自動リダイレクト
    if (tab === 'event') {
      const activeEv = resolveActiveEventCampaign({ overridePhase: salePhaseOverride });
      if (activeEv) {
        const evTab = (activeEv.slug as Tab) || 'hatsuuri_2027';
        setTab(evTab);
        const redirectedPath = buildStorePath(prefix, TAB_PATH_MAP[evTab]);
        const evSearch = withSalePhaseQuery('', salePhaseOverride);
        window.history.replaceState(null, '', `${redirectedPath}${evSearch}${window.location.hash}`);
        return;
      }
    }

    const targetPath = buildStorePath(prefix, TAB_PATH_MAP[tab]);
    const cleanSingle = cleanSingleCompareRef.current;
    const isUnmodifiedCleanSingle =
      tab === 'compare' &&
      cleanSingle !== null &&
      sels.length === 1 &&
      sels[0].pid === cleanSingle.pid &&
      sels[0].sid === cleanSingle.sid &&
      mode === cleanSingle.mode &&
      mnp === cleanSingle.mnp &&
      mySel === null;

    if (!isUnmodifiedCleanSingle && cleanSingle !== null) {
      cleanSingleCompareRef.current = null;
    }

    const baseSearch = isUnmodifiedCleanSingle
      ? `?compare=${encodeURIComponent(cleanSingle.pid)}`
      : buildShareSearchString(
          storeProducts,
          sels,
          mode,
          mnp,
          tab,
          budgetMaxPrice,
          budgetCat,
          mySel,
          sellMode,
          sellCustom,
          showFlags,
          diffOnly,
          specExpanded,
        );
    const effectiveSearch = withSalePhaseQuery(baseSearch, salePhaseOverride);
    if (
      window.location.pathname !== targetPath ||
      window.location.search !== effectiveSearch
    ) {
      const nextUrl = `${targetPath}${effectiveSearch}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
      setLocationPathname(targetPath);
    }
  }, [
    prefix,
    pageView,
    storeProducts,
    sels,
    mode,
    mnp,
    tab,
    budgetMaxPrice,
    budgetCat,
    mySel,
    sellMode,
    sellCustom,
    showFlags,
    diffOnly,
    specExpanded,
    salePhaseOverride,
  ]);

  // アプリ内各タブ（/, /event/, /hatsuuri_2027/, /budget/, /refurbished/, /timeline/, /fx/）への遷移（pushState 連動）
  const selectTab = useCallback(
    (requestedTab: Tab) => {
      let tNext = requestedTab;
      if (requestedTab === 'event') {
        const activeEv = resolveActiveEventCampaign({ overridePhase: salePhaseOverride });
        if (activeEv) {
          tNext = (activeEv.slug as Tab) || 'hatsuuri_2027';
        }
      }
      cleanSingleCompareRef.current = null;
      setPageView('app');
      setViewSection(null);
      setTab(tNext);
      if (typeof window !== 'undefined') {
        const targetPath = buildStorePath(prefix, TAB_PATH_MAP[tNext]);
        const baseSearch = buildShareSearchString(
          storeProductsRef.current,
          sels,
          mode,
          mnp,
          tNext,
          budgetMaxPrice,
          budgetCat,
          mySel,
          sellMode,
          sellCustom,
          showFlags,
          diffOnly,
          specExpanded,
        );
        const effectiveSearch = withSalePhaseQuery(baseSearch, salePhaseOverride);
        if (
          window.location.pathname !== targetPath ||
          window.location.search !== effectiveSearch
        ) {
          window.history.pushState(null, '', `${targetPath}${effectiveSearch}`);
        }
        setLocationPathname(targetPath);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [
      prefix,
      sels,
      mode,
      mnp,
      budgetMaxPrice,
      budgetCat,
      mySel,
      sellMode,
      sellCustom,
      showFlags,
      diffOnly,
      specExpanded,
      salePhaseOverride,
    ],
  );

  const handleOpenBudgetTab = useCallback(() => selectTab('budget'), [selectTab]);
  const handleOpenNewYearSaleTab = useCallback(() => selectTab('hatsuuri_2027'), [selectTab]);

  // 404 画面等からの1機種単体比較遷移（他機種を横に自動追加せず ?compare=<id> で単体表示）
  const handleOpenSingleProductCompare = useCallback(
    (productId: string, options?: { exitEdu?: boolean }) => {
      const nextEdu = options?.exitEdu ? false : isEdu;
      const nextPrefix = resolveStorePrefix(locale, nextEdu);
      const nextMode: Mode = locale === 'en' ? 'bulk' : mode;
      const nextMnp: boolean = locale === 'en' ? false : mnp;
      if (nextEdu !== isEdu) {
        setActiveStoreRuntime(locale, nextEdu);
        setIsEduState(nextEdu);
      }
      const targetCatalog = projectCatalogForStore(productsRef.current, {
        locale,
        isEdu: nextEdu,
      });
      const targetProd =
        targetCatalog.find((p) => p.id === productId) ??
        productsRef.current.find((p) => p.id === productId);
      const defaultSku = targetProd ? findSkuByQueryToken(targetProd) : undefined;
      if (targetProd && defaultSku) {
        cleanSingleCompareRef.current = {
          pid: targetProd.id,
          sid: defaultSku.id,
          mode: nextMode,
          mnp: nextMnp,
        };
        setSels([{ pid: targetProd.id, sid: defaultSku.id }]);
      } else {
        cleanSingleCompareRef.current = null;
      }
      setMySel(null);
      pendingCompareRef.current = null;
      setPageView('app');
      setViewSection(null);
      setTab('compare');
      if (typeof window !== 'undefined') {
        const targetPath = buildStorePath(nextPrefix, '/');
        const baseSearch = `?compare=${encodeURIComponent(targetProd?.id ?? productId)}`;
        const effectiveSearch = withSalePhaseQuery(baseSearch, salePhaseOverride);
        window.history.pushState(null, '', `${targetPath}${effectiveSearch}`);
        setLocationPathname(targetPath);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [isEdu, locale, mode, mnp, salePhaseOverride],
  );

  // /developers/ ・ /terms/ ・ /privacy/ ・ / への画面遷移（pushState 履歴連動）
  const navigateToView = useCallback(
    (nextView: PageView, nextSection: string | null = null) => {
      if (nextView === 'app') {
        selectTab('compare');
        return;
      }
      if (nextView === 'notfound') {
        setPageView('notfound');
        setViewSection(null);
        return;
      }
      cleanSingleCompareRef.current = null;
      setPageView(nextView);
      setViewSection(nextSection);
      if (typeof window === 'undefined') return;

      const targetPath = buildStorePath(prefix, VIEW_PATH_MAP[nextView]);
      const baseSearch =
        nextSection && nextSection.trim()
          ? `?section=${encodeURIComponent(nextSection.trim().toLowerCase())}`
          : '';
      const effectiveSearch = withSalePhaseQuery(baseSearch, salePhaseOverride);
      if (
        window.location.pathname !== targetPath ||
        window.location.search !== effectiveSearch
      ) {
        window.history.pushState(null, '', `${targetPath}${effectiveSearch}`);
      }
      setLocationPathname(targetPath);
      if (!nextSection) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [prefix, selectTab, salePhaseOverride],
  );

  // メインナビゲーション（初売り期間中は5タブ、ended フェーズでは自動4タブ）
  const tabs = useMemo<
    { id: Tab; path: string; label: string; shortLabel: string; icon: React.ReactNode }[]
  >(() => {
    const iconCls = showSalePromotion ? 'h-4 w-4 sm:h-[18px] sm:w-[18px] shrink-0' : 'h-[18px] w-[18px] shrink-0';
    const base: { id: Tab; path: string; label: string; shortLabel: string; icon: React.ReactNode }[] = [
      {
        id: 'compare',
        path: buildStorePath(prefix, '/'),
        label: locale === 'en' ? 'Compare' : 'モデル比較',
        shortLabel: locale === 'en' ? 'Compare' : '比較',
        icon: <Scale className={iconCls} />,
      },
    ];
    if (showSalePromotion) {
      base.push({
        id: 'hatsuuri_2027',
        path: buildStorePath(prefix, '/hatsuuri_2027/'),
        label: locale === 'en' ? 'New Year 2027' : '初売り2027',
        shortLabel: locale === 'en' ? 'Sale' : '初売り',
        icon: <Gift className={iconCls} />,
      });
    }
    base.push(
      {
        id: 'refurbished',
        path: buildStorePath(prefix, '/refurbished/'),
        label: locale === 'en' ? 'Refurbished' : '認定整備済品',
        shortLabel: locale === 'en' ? 'Refurb' : '整備済品',
        icon: <Apple className={iconCls} />,
      },
      {
        id: 'timeline',
        path: buildStorePath(prefix, '/timeline/'),
        label: locale === 'en' ? 'Timeline' : '価格タイムライン',
        shortLabel: locale === 'en' ? 'Timeline' : '価格推移',
        icon: <LineIcon className={iconCls} />,
      },
      {
        id: 'fx',
        path: buildStorePath(prefix, '/fx/'),
        label: locale === 'en' ? 'Launch FX' : '発売時×為替',
        shortLabel: locale === 'en' ? 'FX' : '為替',
        icon: <Coins className={iconCls} />,
      },
    );
    return base;
  }, [showSalePromotion, prefix, locale]);

  const isCampaignTab =
    tab === 'hatsuuri_2027' || tab === 'shingakki_2026' || tab === 'hatsuuri_2026';

  const activeNavTab: Tab | null =
    pageView !== 'app'
      ? null
      : tab === 'budget'
        ? 'compare'
        : isCampaignTab
          ? showSalePromotion
            ? 'hatsuuri_2027'
            : null
          : tab === 'event'
            ? null
            : tab;

  const currentSubPath =
    pageView === 'notfound'
      ? extractStorePrefixFromPathname(locationPathname).restPath
      : pageView === 'app'
        ? TAB_PATH_MAP[tab]
        : VIEW_PATH_MAP[pageView];
  const currentSearchForToggle =
    pageView === 'notfound' && typeof window !== 'undefined' ? window.location.search : '';
  const eduToggleHref = `${buildStorePath(
    resolveStorePrefix(locale, !isEdu),
    currentSubPath,
  )}${currentSearchForToggle}`;
  const langToggleHref = `${buildStorePath(
    resolveStorePrefix(locale === 'ja' ? 'en' : 'ja', isEdu),
    currentSubPath,
  )}${currentSearchForToggle}`;

  const onTabLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, targetTab: Tab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    selectTab(targetTab);
  };

  const onSpaLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetView: PageView,
    targetSection: string | null = null,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigateToView(targetView, targetSection);
  };

  return (
    <StoreContext.Provider value={storeCtxValue}>
      <ThemeCtx.Provider value={dark}>
        <div className="min-h-screen flex flex-col bg-[#f5f5f7] text-[#1d1d1f]">
          {/* 浮遊カプセル型 Liquid Glass ナビゲーションバー（通常スクロール） */}
          <header ref={appHeaderRef} className="px-3 pt-3 pb-2 sm:px-6">
            <div className={`${glassCls} mx-auto flex max-w-7xl items-center gap-1.5 rounded-full py-1.5 pl-2 pr-2 sm:gap-2.5`}>
              <a
                href={buildStorePath(prefix, '/')}
                onClick={(e) => onSpaLinkClick(e, 'app')}
                className="group flex min-w-0 items-center gap-2 rounded-full py-0.5 pl-0.5 pr-1.5"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#1d1d1f] text-white transition group-hover:opacity-85">
                  <Apple className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 truncate text-sm font-semibold leading-tight tracking-tight text-[#1d1d1f]">
                    <span className="truncate">Apple Price Atlas</span>
                    {isEdu && (
                      <span className="shrink-0 rounded-full bg-[#6D28D9]/12 px-2 py-0.5 text-[10px] font-bold text-[#6D28D9]">
                        {locale === 'en' ? 'EDU' : '学割'}
                      </span>
                    )}
                  </span>
                  <span className="hidden truncate text-[11px] leading-tight text-[#6e6e73] xl:block">
                    {locale === 'en'
                      ? isEdu
                        ? 'U.S. Education Pricing (USD) & Spec Comparison'
                        : 'Specs, U.S. Store USD Pricing & Revision History'
                      : isEdu
                        ? '学生・教職員向けストア（学割価格）＆スペック比較'
                        : 'スペック・キャリア価格・価格改定の完全比較'}
                  </span>
                </span>
              </a>
              <nav aria-label={t('メインナビゲーション', 'Main navigation')} className="mx-auto hidden items-center gap-0.5 rounded-full bg-black/[0.04] p-1 md:flex">
                {tabs.map((tItem) => {
                  const active = activeNavTab === tItem.id;
                  return (
                    <a
                      key={tItem.id}
                      href={tItem.path}
                      onClick={(e) => onTabLinkClick(e, tItem.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 lg:px-3.5 py-1.5 text-sm font-medium tracking-tight transition-all duration-300 focus:outline-none ${
                        active
                          ? 'bg-white text-[#1d1d1f] shadow-sm'
                          : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                      }`}
                    >
                      {tItem.icon}
                      <span>{tItem.label}</span>
                    </a>
                  );
                })}
              </nav>
              <div className="ml-auto md:ml-0 flex shrink-0 items-center gap-1 sm:gap-1.5">
                {/* 学割（/jp-edu/ ・ /en-edu/）ワンクリック切替ピル */}
                <a
                  href={eduToggleHref}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    setIsEdu(!isEdu);
                  }}
                  title={t(
                    isEdu ? '通常のApple Store価格表示に戻す' : '学生・教職員向けストア（学割価格：/jp-edu/）に切り替える',
                    isEdu ? 'Switch back to standard U.S. Apple Store pricing' : 'Switch to Apple Education Store pricing (/en-edu/)',
                  )}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 sm:px-3 py-1.5 text-xs font-semibold tracking-tight transition ${
                    isEdu
                      ? 'bg-[#6D28D9] text-white shadow-sm'
                      : 'bg-black/[0.04] text-[#1d1d1f] hover:bg-black/[0.08]'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                  <span>{locale === 'en' ? 'Edu' : '学割'}</span>
                </a>

                {/* 言語＆通貨（JP ¥ ⇄ EN $）ワンクリック切替ピル */}
                <a
                  href={langToggleHref}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    setLocale(locale === 'ja' ? 'en' : 'ja');
                  }}
                  title={t(
                    '英語・米ドル（$ USD）表示に切り替える (Switch to EN)',
                    'Switch to Japanese & JPY (¥) Store',
                  )}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-black/[0.04] px-2.5 sm:px-3 py-1.5 text-xs font-semibold tracking-tight text-[#1d1d1f] transition hover:bg-black/[0.08]"
                >
                  <Globe className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" />
                  <span>{locale === 'en' ? 'EN ($)' : 'JP (¥)'}</span>
                </a>

                <a
                  href={buildStorePath(prefix, '/developers/')}
                  onClick={(e) => onSpaLinkClick(e, 'developers')}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 sm:px-3 py-1.5 text-xs font-semibold tracking-tight transition ${
                    pageView === 'developers'
                      ? 'bg-[#0071e3] text-white shadow-sm'
                      : 'bg-black/[0.04] text-[#1d1d1f] hover:bg-black/[0.08]'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">API</span>
                </a>
              </div>
            </div>
          </header>

          {/* 学割ストアモード（/jp-edu/ ・ /en-edu/）アクティブ時の案内バー */}
          {isEdu && pageView === 'app' && (
            <div className="px-3 pb-1 sm:px-6">
              <div className="mx-auto max-w-7xl">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#6D28D9]/20 bg-white/90 px-3.5 py-2 text-xs text-[#1d1d1f] shadow-sm backdrop-blur-md sm:rounded-full sm:px-4">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#6D28D9]/12 text-[#6D28D9]">
                      <GraduationCap className="h-3 w-3" />
                    </span>
                    <span className="font-medium">
                      {t(
                        '学生・教職員向けストア（/jp-edu/）：Mac・iPad・対象アクセサリ＋新規追加の Apple Watch（年1台まで）を学割価格で表示中',
                        'Apple Education Store (/en-edu/ · USD): Showing eligible Mac, iPad, accessories & newly added Apple Watch (limit 1/yr) at education savings',
                      )}
                    </span>
                  </span>
                  <a
                    href={eduToggleHref}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      setIsEdu(false);
                    }}
                    className="shrink-0 font-semibold text-[#6D28D9] hover:underline"
                  >
                    {t('通常ストアへ戻る', 'Exit Edu Store')}
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* 期間限定（preview / active 時のみ・セール特設画面以外のアプリ画面で表示）薄型 Liquid Glass 誘導バナー */}
          {showSalePromotion && !isEdu && pageView === 'app' && !isCampaignTab && tab !== 'event' && (
            <div className="px-3 pb-1 sm:px-6">
              <div className="mx-auto max-w-7xl">
                <a
                  href={buildStorePath(prefix, '/event/')}
                  onClick={(e) => onTabLinkClick(e, 'event')}
                  className={`${glassCls} group flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium text-[#1d1d1f] transition hover:bg-white/95 sm:rounded-full sm:px-4`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0071e3]/10 text-[#0071e3]">
                      <Gift className="h-3 w-3" />
                    </span>
                    <span className="truncate sm:whitespace-normal">
                      {locale === 'en'
                        ? salePhase === 'preview'
                          ? 'Jan 2–5 Apple New Year Sale 2027 (Japan) | Up to ¥48,000 Gift Card vs Refurbished & Used Comparison'
                          : 'Live through Jan 5 | Apple New Year Sale 2027 Net Price vs Refurbished & Used Comparison'
                        : salePhase === 'preview'
                          ? '1/2〜1/5 Appleの初売り2027｜最大48,000円還元 vs 整備済品・中古の損得早見表（リーベイツは1/1事前エントリー必須）'
                          : '1/5まで開催中｜Appleの初売り2027 実質額 vs 整備済品・中古 損得早見表'}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#0071e3] group-hover:underline">
                    <span className="hidden sm:inline">{t('早見表を見る', 'View Deals')}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </a>
              </div>
            </div>
          )}

          {/* スマホ: 画面下部中央に浮かぶ Liquid Glass ボトムドック */}
          <nav
            aria-label={t('メインナビゲーション（モバイル）', 'Mobile navigation')}
            className={`${glassCls} fixed left-1/2 z-50 flex w-[calc(100%-1.25rem)] max-w-md -translate-x-1/2 items-stretch rounded-full md:hidden ${
              showSalePromotion ? 'gap-0.5 p-1' : 'gap-1 p-1.5'
            }`}
            style={{ bottom: 'max(16px, calc(env(safe-area-inset-bottom) + 8px))' }}
          >
            {tabs.map((tItem) => {
              const active = activeNavTab === tItem.id;
              return (
                <a
                  key={tItem.id}
                  href={tItem.path}
                  onClick={(e) => onTabLinkClick(e, tItem.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 font-semibold tracking-tight transition-all duration-300 active:scale-95 ${
                    showSalePromotion ? 'px-0.5 text-[9.5px]' : 'px-1 text-[10px]'
                  } ${
                    active
                      ? 'bg-white text-[#0071e3] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                      : 'text-[#6e6e73]'
                  }`}
                >
                  {tItem.icon}
                  <span className="truncate leading-none">{tItem.shortLabel}</span>
                </a>
              );
            })}
          </nav>

          <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-28 pt-3 sm:px-6 sm:pt-5 md:pb-10">
            {pageView === 'notfound' && (
              <NotFoundView
                rawProducts={products}
                storeProducts={storeProducts}
                pathname={locationPathname}
                salePhase={salePhase}
                onSelectTab={selectTab}
                onNavigateView={navigateToView}
                onOpenSingleProductCompare={handleOpenSingleProductCompare}
              />
            )}
            {pageView === 'developers' && (
              <DevelopersView onNavigateView={navigateToView} toast={toast} />
            )}
            {pageView === 'terms' && (
              <TermsView section={viewSection} onNavigateView={navigateToView} />
            )}
            {pageView === 'privacy' && (
              <PrivacyView section={viewSection} onNavigateView={navigateToView} />
            )}
            {pageView === 'app' && (
              <>
                {tab === 'compare' && (
                  <CompareView
                    products={storeProducts}
                    all={storeProducts}
                    sels={sels}
                    setSels={setSels}
                    mode={locale === 'en' ? 'bulk' : mode}
                    setMode={setMode}
                    mnp={locale === 'en' ? false : mnp}
                    setMnp={setMnp}
                    mySel={mySel}
                    setMySel={setMySel}
                    sellMode={sellMode}
                    setSellMode={setSellMode}
                    sellCustom={sellCustom}
                    setSellCustom={setSellCustom}
                    showFlags={showFlags}
                    setShowFlags={setShowFlags}
                    diffOnly={diffOnly}
                    setDiffOnly={setDiffOnly}
                    specExpanded={specExpanded}
                    setSpecExpanded={setSpecExpanded}
                    toast={toast}
                    onOpenBudgetTab={handleOpenBudgetTab}
                    salePhase={salePhase}
                    onOpenNewYearSale={handleOpenNewYearSaleTab}
                  />
                )}
                {tab === 'event' && <EventHubView onSelectTab={selectTab} />}
                {isCampaignTab && (
                  <NewYearSaleView
                    activeCampaignTab={tab}
                    products={products}
                    refurbDataset={refurbDataset}
                    salePhase={salePhase}
                    sels={sels}
                    setSels={setSels}
                    setTab={selectTab}
                    toast={toast}
                  />
                )}
                {tab === 'budget' && (
                  <BudgetView
                    products={storeProducts}
                    sels={sels}
                    setSels={setSels}
                    setTab={selectTab}
                    maxPrice={budgetMaxPrice}
                    setMaxPrice={setBudgetMaxPrice}
                    catFilter={budgetCat}
                    setCatFilter={setBudgetCat}
                    mnp={locale === 'en' ? false : mnp}
                    toast={toast}
                  />
                )}
                {tab === 'refurbished' && (
                  <RefurbishedView
                    products={products}
                    refurbDataset={refurbDataset}
                    sels={sels}
                    setSels={setSels}
                    setTab={selectTab}
                    toast={toast}
                  />
                )}
                {tab === 'timeline' && <TimelineView products={storeProducts} toast={toast} />}
                {tab === 'fx' && <FxView products={storeProducts} toast={toast} />}
              </>
            )}
          </main>

          {/* Apple HIG 風 サイトフッター */}
          <footer className="mt-auto border-t border-black/[0.08] bg-[#f5f5f7] text-xs text-[#6e6e73]">
            <div className="mx-auto w-full max-w-7xl space-y-4 px-4 pb-32 pt-6 sm:px-6 md:pb-12">
              <div className="space-y-1.5 border-b border-black/[0.06] pb-4 text-[11px] leading-relaxed text-[#86868b]">
                {locale === 'en' ? (
                  <>
                    <p>
                      * In English (/en/ and /en-edu/) mode, prices reflect U.S. Apple Store & U.S. Apple Education Store baseline USD pricing (tax excluded). Education pricing requires eligibility verification (e.g. UNiDAYS), and Apple Watch education purchases are limited to 1 unit per year. Always verify final prices on apple.com before purchasing.
                    </p>
                    <p>
                      * Some Japanese marketplace links participate in affiliate programs (Rakuten, Yahoo! Shopping, Amazon.co.jp). Apple, iPhone, iPad, Mac, Apple Watch, and AirPods are trademarks of Apple Inc.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      ※ 価格は日本国内の税込表示（/jp-edu/ 学割モード時は学生・教職員価格、/en/・/en-edu/ 英語モード時は米国Apple Store基準の税抜USD表示）。学割購入にはUNiDAYS等の対象者確認が必要で、Apple Watchの学割購入は年間1台までとなります。ご購入や契約の前に必ずApple公式サイト・各通信キャリア・各販売ショップで最新情報をご確認ください。
                    </p>
                    <p>
                      ※ 当サイトはもしもアフィリエイト（楽天市場・Yahoo!ショッピング・Amazon.co.jp）に参加しており、一部ショップリンクに広告（PR）を含みます。Amazonのアソシエイトとして、当サイトは適格販売により収入を得ています。Apple、iPhone、iPad、Mac、Apple Watch、AirPodsは Apple Inc. の商標です。
                    </p>
                  </>
                )}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-[11px] font-medium text-[#86868b]">
                  Copyright &copy; {new Date().getFullYear()} Apple Price Atlas (apple.azarin.me)
                </div>

                <nav aria-label={t('フッターナビゲーション', 'Footer navigation')} className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#424245]">
                  <a
                    href={buildStorePath(prefix, '/event/')}
                    onClick={(e) => onTabLinkClick(e, 'event')}
                    className={`transition hover:text-[#0071e3] hover:underline ${
                      pageView === 'app' && (isCampaignTab || tab === 'event') ? 'font-semibold text-[#0071e3]' : ''
                    }`}
                  >
                    {showSalePromotion
                      ? t('開催中セール・過去アーカイブ', 'Active Sale & Archives')
                      : t('イベント・セールアーカイブ', 'Events & Sale Archives')}
                  </a>
                  <span className="hidden text-black/15 sm:inline">|</span>
                  <a
                    href={eduToggleHref}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      setIsEdu(!isEdu);
                    }}
                    className={`transition hover:text-[#6D28D9] hover:underline ${
                      isEdu ? 'font-semibold text-[#6D28D9]' : ''
                    }`}
                  >
                    {isEdu
                      ? t('通常ストア価格へ切替', 'Standard Store Pricing')
                      : t('学生・教職員ストア（学割）', 'Education Store Pricing')}
                  </a>
                  <span className="hidden text-black/15 sm:inline">|</span>
                  <a
                    href={buildStorePath(prefix, '/developers/')}
                    onClick={(e) => onSpaLinkClick(e, 'developers')}
                    className={`transition hover:text-[#0071e3] hover:underline ${
                      pageView === 'developers' ? 'font-semibold text-[#0071e3]' : ''
                    }`}
                  >
                    {t('API・開発者コンソール', 'API & Developers')}
                  </a>
                  <span className="hidden text-black/15 sm:inline">|</span>
                  <a
                    href={buildStorePath(prefix, '/terms/')}
                    onClick={(e) => onSpaLinkClick(e, 'terms')}
                    className={`transition hover:text-[#0071e3] hover:underline ${
                      pageView === 'terms' && !viewSection ? 'font-semibold text-[#0071e3]' : ''
                    }`}
                  >
                    {t('利用規約', 'Terms')}
                  </a>
                  <span className="hidden text-black/15 sm:inline">|</span>
                  <a
                    href={`${buildStorePath(prefix, '/terms/')}?section=api`}
                    onClick={(e) => onSpaLinkClick(e, 'terms', 'api')}
                    className={`transition hover:text-[#0071e3] hover:underline ${
                      pageView === 'terms' && viewSection === 'api' ? 'font-semibold text-[#0071e3]' : ''
                    }`}
                  >
                    {t('API規約', 'API Terms')}
                  </a>
                  <span className="hidden text-black/15 sm:inline">|</span>
                  <a
                    href={buildStorePath(prefix, '/privacy/')}
                    onClick={(e) => onSpaLinkClick(e, 'privacy')}
                    className={`transition hover:text-[#0071e3] hover:underline ${
                      pageView === 'privacy' ? 'font-semibold text-[#0071e3]' : ''
                    }`}
                  >
                    {t('プライバシーポリシー', 'Privacy')}
                  </a>
                  <span className="hidden text-black/15 sm:inline">|</span>
                  <button
                    type="button"
                    onClick={openCookieSettings}
                    className="transition hover:text-[#0071e3] hover:underline"
                  >
                    {t('Cookie 設定', 'Cookie Settings')}
                  </button>
                  <span className="hidden text-black/15 sm:inline">|</span>
                  <a
                    href="https://azarin.me/inquiry?category=personal&type=bug&message=Apple%20Price%20Atlas%E3%81%AB%E3%81%A4%E3%81%84%E3%81%A6"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition hover:text-[#0071e3] hover:underline"
                  >
                    {t('お問い合わせ', 'Contact')}
                  </a>
                </nav>
              </div>
            </div>
          </footer>

          {toastMsg && (
            <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 md:bottom-6">
              <div role="status" className={`${glassCls} animate-glass-in max-w-full rounded-full px-5 py-2.5 text-center text-xs sm:text-sm font-medium text-[#1d1d1f]`}>
                <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-[#34c759]" /><span>{toastMsg}</span></span>
              </div>
            </div>
          )}

          <CookieConsent />
        </div>
      </ThemeCtx.Provider>
    </StoreContext.Provider>
  );
}

function mergeProducts(cur: Product[], incoming: Product[]): Product[] {
  const map = new Map(cur.map((p) => [p.id, p]));
  incoming.forEach((p) => map.set(p.id, p));
  return Array.from(map.values()).sort(compareProducts);
}


export const SAMPLE_DATASET = BUILTIN_DATASET;
export { applyAppleDb, normalizeDataset };

export { hasDetail, hasPrice };

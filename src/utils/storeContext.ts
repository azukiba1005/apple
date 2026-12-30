import { createContext, useContext } from 'react';
import {
  EDU_ELIGIBILITY_NOTE_EN,
  EDU_ELIGIBILITY_NOTE_JA,
  EDU_STORE_CATEGORIES,
  isEduEligibleProduct,
  localizedAppleStoreUrlForCategory,
  resolveSkuEduPricing,
  type SkuEduPricingInfo,
} from '../../scripts/lib/edu-pricing.mjs';
import {
  getSkuDiscontinuedInfo as sharedGetSkuDiscontinuedInfo,
  isProductDiscontinued as sharedIsProductDiscontinued,
} from '../../scripts/lib/performance-score.mjs';

export type StoreLocale = 'ja' | 'en';
export type StoreCurrency = 'JPY' | 'USD';
export type StorePrefix = '' | '/en' | '/jp-edu' | '/en-edu';

export interface StoreRuntimeConfig {
  locale: StoreLocale;
  currency: StoreCurrency;
  isEdu: boolean;
  prefix: StorePrefix;
}

export interface StoreContextValue extends StoreRuntimeConfig {
  t: (ja: string, en: string) => string;
  catLabel: (cat: string) => string;
  buildPath: (subPath: string) => string;
  setLocale: (nextLocale: StoreLocale) => void;
  setIsEdu: (nextEdu: boolean) => void;
  setStoreMode: (nextLocale: StoreLocale, nextEdu: boolean) => void;
  eduEligibilityNote: string;
}

let activeStoreRuntime: StoreRuntimeConfig = {
  locale: 'ja',
  currency: 'JPY',
  isEdu: false,
  prefix: '',
};

export function resolveStorePrefix(locale: StoreLocale, isEdu: boolean): StorePrefix {
  if (locale === 'en') {
    return isEdu ? '/en-edu' : '/en';
  }
  return isEdu ? '/jp-edu' : '';
}

export function buildStoreRuntime(locale: StoreLocale, isEdu: boolean): StoreRuntimeConfig {
  return {
    locale,
    currency: locale === 'en' ? 'USD' : 'JPY',
    isEdu,
    prefix: resolveStorePrefix(locale, isEdu),
  };
}

export function setActiveStoreRuntime(locale: StoreLocale, isEdu: boolean): StoreRuntimeConfig {
  activeStoreRuntime = buildStoreRuntime(locale, isEdu);
  return activeStoreRuntime;
}

export function getActiveStoreRuntime(): StoreRuntimeConfig {
  return activeStoreRuntime;
}

/**
 * pathname から先頭のストアプレフィックス（/jp-edu, /en-edu, /en, /jp, /us, /us-edu 等）を抽出し、
 * 正規化されたストアコンテキストと残りのサブパス（先頭 '/' 付き）を返す
 */
export function extractStorePrefixFromPathname(pathname: string): {
  locale: StoreLocale;
  currency: StoreCurrency;
  isEdu: boolean;
  prefix: StorePrefix;
  restPath: string;
} {
  const cleaned = (pathname || '/').replace(/\/index\.html$/i, '/') || '/';
  const match = cleaned.match(/^\/(jp-edu|ja-edu|en-edu|us-edu|en|us|jp|ja)(?:\/(.*))?$/i);
  if (!match) {
    return {
      ...buildStoreRuntime('ja', false),
      restPath: cleaned.startsWith('/') ? cleaned : `/${cleaned}`,
    };
  }

  const token = match[1].toLowerCase();
  const tail = match[2] ? `/${match[2]}` : '/';

  if (token === 'jp-edu' || token === 'ja-edu') {
    return { ...buildStoreRuntime('ja', true), restPath: tail };
  }
  if (token === 'en-edu' || token === 'us-edu') {
    return { ...buildStoreRuntime('en', true), restPath: tail };
  }
  if (token === 'en' || token === 'us') {
    return { ...buildStoreRuntime('en', false), restPath: tail };
  }
  // /jp または /ja は日本語通常版（プレフィックスなし '/'）へ正規化
  return { ...buildStoreRuntime('ja', false), restPath: tail };
}

/**
 * ストアプレフィックスとサブパス（'/', '/budget/', '/event/' 等）を結合した正規パスを返す
 */
export function buildStorePath(prefix: StorePrefix, subPath: string): string {
  const normSub = !subPath || subPath === '/' ? '/' : subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (!prefix) return normSub;
  if (normSub === '/') return `${prefix}/`;
  return `${prefix}${normSub}`;
}

export const DEFAULT_STORE_CONTEXT: StoreContextValue = {
  ...activeStoreRuntime,
  t: (ja) => ja,
  catLabel: (c) => c,
  buildPath: (sub) => buildStorePath('', sub),
  setLocale: () => {},
  setIsEdu: () => {},
  setStoreMode: () => {},
  eduEligibilityNote: EDU_ELIGIBILITY_NOTE_JA,
};

export const StoreContext = createContext<StoreContextValue>(DEFAULT_STORE_CONTEXT);

export function useStore(): StoreContextValue {
  return useContext(StoreContext);
}

/* =====================================================================================
 * 通貨フォーマット（JPY / USD 両対応）
 * ===================================================================================== */

export function formatStoreMoney(
  n: number | null | undefined,
  currency: StoreCurrency = activeStoreRuntime.currency,
): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const rounded = Math.round(n);
  const neg = rounded < 0;
  const absStr = Math.abs(rounded).toLocaleString(currency === 'USD' ? 'en-US' : 'ja-JP');
  const sym = currency === 'USD' ? '$' : '¥';
  return `${neg ? '−' : ''}${sym}${absStr}`;
}

export function formatSignedStoreMoney(
  n: number,
  currency: StoreCurrency = activeStoreRuntime.currency,
): string {
  const sym = currency === 'USD' ? '$' : '¥';
  const absStr = Math.abs(Math.round(n)).toLocaleString(currency === 'USD' ? 'en-US' : 'ja-JP');
  const sign = n > 0 ? '+' : n < 0 ? '−' : '±';
  return `${sign}${sym}${absStr}`;
}

export function formatStoreAxis(
  v: number,
  currency: StoreCurrency = activeStoreRuntime.currency,
): string {
  if (currency === 'USD') {
    if (v === 0) return '$0';
    return `$${Math.round(v).toLocaleString('en-US')}`;
  }
  if (v === 0) return '0円';
  if (Math.abs(v) >= 10000) {
    const man = v / 10000;
    const s = Number.isInteger(man)
      ? String(man)
      : man
          .toFixed((man * 10) % 1 === 0 ? 1 : 2)
          .replace(/\.?0+$/, '');
    return `${s}万円`;
  }
  return `${Math.round(v).toLocaleString('ja-JP')}円`;
}

export function buildStorePriceAxis(
  values: number[],
  currency: StoreCurrency = activeStoreRuntime.currency,
): { domain: [number, number]; ticks: number[] } {
  const valid = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (currency === 'USD') {
    if (!valid.length) return { domain: [0, 1000], ticks: [0, 500, 1000] };
    const min = Math.min(...valid);
    const max = Math.max(...valid);
    if (min === max) {
      const step = min >= 1500 ? 250 : min >= 500 ? 100 : min >= 150 ? 50 : 20;
      const center = Math.round(min / step) * step;
      const low = Math.max(0, center - step * 2);
      const high = low + step * 4;
      const ticks: number[] = [];
      for (let v = low; v <= high; v += step) ticks.push(v);
      return { domain: [low, high], ticks };
    }
    const span = max - min;
    const pad = Math.max(span * 0.15, 40);
    const steps = max >= 1000 ? [100, 200, 250, 500, 1000, 2000] : [20, 50, 100, 200, 500];
    let chosen = steps[steps.length - 1];
    for (const s of steps) {
      const low = Math.max(0, Math.floor((min - pad) / s) * s);
      const high = Math.ceil((max + pad) / s) * s;
      if (Math.round((high - low) / s) <= 6) {
        chosen = s;
        break;
      }
    }
    let low = Math.max(0, Math.floor((min - pad) / chosen) * chosen);
    let high = Math.ceil((max + pad) / chosen) * chosen;
    while (Math.round((high - low) / chosen) < 3) {
      if (low >= chosen) low -= chosen;
      high += chosen;
    }
    const ticks: number[] = [];
    for (let v = low; v <= high; v += chosen) ticks.push(v);
    return { domain: [low, high], ticks };
  }

  if (!valid.length) return { domain: [0, 100000], ticks: [0, 50000, 100000] };
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  if (min === max) {
    const step = min >= 80000 ? 10000 : min >= 20000 ? 5000 : 2000;
    const center = Math.round(min / step) * step;
    const low = Math.max(0, center - step * 2);
    const high = low + step * 4;
    const ticks: number[] = [];
    for (let v = low; v <= high; v += step) ticks.push(v);
    return { domain: [low, high], ticks };
  }
  const span = max - min;
  const pad = Math.max(span * 0.15, 2000);
  const steps =
    max >= 40000
      ? [5000, 10000, 20000, 25000, 50000, 100000, 200000, 500000]
      : [2000, 5000, 10000, 20000, 50000];
  let chosen = steps[steps.length - 1];
  for (const s of steps) {
    const low = Math.max(0, Math.floor((min - pad) / s) * s);
    const high = Math.ceil((max + pad) / s) * s;
    const count = Math.round((high - low) / s);
    if (count <= 6) {
      chosen = s;
      break;
    }
  }
  let low = Math.max(0, Math.floor((min - pad) / chosen) * chosen);
  let high = Math.ceil((max + pad) / chosen) * chosen;
  while (Math.round((high - low) / chosen) < 3) {
    if (low >= chosen) low -= chosen;
    high += chosen;
  }
  const ticks: number[] = [];
  for (let v = low; v <= high; v += chosen) ticks.push(v);
  return { domain: [low, high], ticks };
}

export function normalizeBudgetForCurrency(rawBudget: number, targetCurrency: StoreCurrency): number {
  if (targetCurrency === 'USD') {
    if (rawBudget > 10000) {
      // JPY値（例: 80000）からUSDへ切り替わった場合は適切なUSDデフォルトへ変換
      const approx = Math.round(rawBudget / 150 / 50) * 50;
      return Math.min(5000, Math.max(100, approx || 1000));
    }
    return Math.min(5000, Math.max(100, Math.round(rawBudget / 50) * 50));
  }
  if (rawBudget <= 5000) {
    // USD値（例: 1000）からJPYへ切り替わった場合は適切なJPY値へ変換
    const approx = Math.round((rawBudget * 150) / 5000) * 5000;
    return Math.min(300000, Math.max(10000, approx || 80000));
  }
  return Math.min(300000, Math.max(10000, Math.round(rawBudget / 5000) * 5000));
}

/* =====================================================================================
 * 英語ローカライズ辞書（カテゴリ・スペック見出し・項目名・スペック値・価格イベント）
 * ===================================================================================== */

export function translateCategoryLabel(cat: string, locale: StoreLocale = activeStoreRuntime.locale): string {
  if (locale !== 'en') return cat;
  if (cat === 'アクセサリ') return 'Accessories';
  if (cat === 'すべて') return 'All';
  return cat;
}

const SPEC_GROUP_TITLE_EN: Record<string, string> = {
  chip: 'Chip, AI & OS',
  display: 'Display & Chassis Design',
  camera: 'Camera, Video, Audio & Controls',
  tv_audio: 'TV & Home, Smart Home & Acoustics',
  accessory_spec: 'Accessory & Display Specifications',
  connect: 'Ports, Charging, Connectivity & SIM',
  size: 'Dimensions, Weight & Battery',
  tech: 'Technical Identifiers & Launch Info',
};

const SPEC_ROW_LABEL_EN: Record<string, string> = {
  soc: 'SoC (Chip & Configuration)',
  cpu: 'CPU (Processor)',
  gpu: 'GPU (Graphics)',
  process: 'Process Node',
  cpuCores: 'CPU Cores',
  neuralEngine: 'Neural Engine',
  ram: 'Memory (RAM)',
  ramBandwidth: 'Memory Bandwidth',
  appleIntelligence: 'Apple Intelligence',
  osInitial: 'Initial OS',
  osLatest: 'Latest Supported OS',
  displaySize: 'Display Size & Panel',
  resolution: 'Resolution & Pixel Density',
  refreshRate: 'Refresh Rate',
  brightness: 'Peak Brightness',
  alwaysOn: 'Always-On Display',
  frontBio: 'Front Camera & Biometrics',
  material: 'Case / Frame Material',
  frontGlass: 'Front Glass / Cover',
  pencil: 'Apple Pencil Support',
  rearCamera: 'Rear Camera System',
  zoom: 'Optical Zoom Range',
  video: 'Video Recording',
  frontCamera: 'Front Camera',
  controls: 'Physical Buttons & Controls',
  audio: 'Audio & Microphones',
  speakerConfig: 'Speaker Configuration',
  spatialAudio: 'Spatial Audio / Dolby Atmos',
  smartHomeHub: 'Smart Home Hub (Thread / Matter)',
  envSensor: 'Temperature & Humidity Sensor',
  hdmiEthernet: 'HDMI & Ethernet',
  remoteSpec: 'Included Remote',
  uwbPrecision: 'Ultra Wideband (Precision Finding)',
  speakerSpec: 'Built-in Speaker',
  waterResistance: 'Dust & Water Resistance',
  batteryType: 'Battery Type',
  pressureSensitivity: 'Pressure Sensitivity',
  tiltSensitivity: 'Tilt Sensitivity',
  hoverSupport: 'Apple Pencil Hover',
  pencilGestures: 'Squeeze, Barrel Roll & Haptics',
  chargingPairing: 'Charging & Pairing',
  compatibleIpads: 'Compatible iPad Models',
  displayCameraAudio: 'Built-in Camera & Speakers (Center Stage)',
  thunderboltPower: 'Thunderbolt Host Charging Power',
  portSpeed: 'Ports & Transfer Speed',
  externalDisplay: 'External Display Support',
  charging: 'Charging',
  __conn: 'Connectivity (Selected SKU)',
  simSpec: 'SIM Specification',
  wireless: 'Wi-Fi / Bluetooth',
  extras: 'Wireless Chips & Extras',
  bands: 'Cellular Bands',
  dimensions: 'Dimensions (H × W × D)',
  weight: 'Weight',
  battery: 'Battery Capacity',
  batteryLife: 'Battery Life',
  identifier: 'Internal Identifier',
  modelNumbers: 'Model Numbers (A-Number)',
  partNumbers: 'Part Numbers',
  board: 'Board ID (Boardconfig)',
  arch: 'Architecture',
  __release: 'Release Date (Elapsed)',
  colors: 'Finishes / Colors',
  launchPriceJpy: 'Launch Price (Japan JPY)',
  launchPriceUsd: 'Launch Price (US USD)',
  discontinued: 'Discontinued Date',
};

export function translateSpecGroupTitle(id: string, fallbackJa: string, locale: StoreLocale = activeStoreRuntime.locale): string {
  if (locale !== 'en') return fallbackJa;
  return SPEC_GROUP_TITLE_EN[id] ?? fallbackJa;
}

export function translateSpecRowLabel(key: string, fallbackJa: string, locale: StoreLocale = activeStoreRuntime.locale): string {
  if (locale !== 'en') return fallbackJa;
  return SPEC_ROW_LABEL_EN[key] ?? fallbackJa;
}

export function translatePriceEventText(ev: string, locale: StoreLocale = activeStoreRuntime.locale): string {
  if (locale !== 'en' || !ev) return ev;
  let s = ev;
  if (s === '発売時') return 'Launch';
  if (s === '現在 (販売中)') return 'Current (On Sale)';
  if (s === 'Apple Store販売終了' || s === '販売終了') return 'Discontinued';
  if (s === '学生・教職員価格 (現在)') return 'Current Education Pricing';
  s = s
    .replace(/円安に伴う価格改定（値上げ）/g, 'FX Price Adjustment (JPY Hike)')
    .replace(/円高に伴う価格改定（値下げ）/g, 'FX Price Adjustment (JPY Cut)')
    .replace(/発表に伴う価格改定（値下げ）/g, ' Launch Price Cut')
    .replace(/発表に伴う価格改定（値上げ）/g, ' Launch Price Hike')
    .replace(/に伴う価格改定（値下げ）/g, ' Price Cut')
    .replace(/に伴う価格改定（値上げ）/g, ' Price Adjustment')
    .replace(/価格改定（値上げ）/g, 'Price Increase')
    .replace(/価格改定（値下げ）/g, 'Price Reduction')
    .replace(/容量ラインナップ変更/g, 'Storage Lineup Change')
    .replace(/販売終了/g, 'Discontinued')
    .replace(/発売時/g, 'Launch');
  return s;
}

export function translateSkuLabelText(label: string, locale: StoreLocale = activeStoreRuntime.locale): string {
  if (locale !== 'en' || !label) return label;
  return label
    .replace(/アルミニウム/g, 'Aluminum')
    .replace(/ステンレススチール/g, 'Stainless Steel')
    .replace(/チタニウム/g, 'Titanium')
    .replace(/セラミック/g, 'Ceramic')
    .replace(/18Kゴールド/g, '18K Gold')
    .replace(/標準ガラス/g, 'Standard glass')
    .replace(/Nano-textureガラス/g, 'Nano-texture glass')
    .replace(/傾き・高さ調整スタンド/g, 'Tilt- & height-adjustable')
    .replace(/傾き・高さ調整/g, 'Tilt- & height-adjustable')
    .replace(/高さ調整/g, 'Height-adjustable')
    .replace(/傾き調整スタンド/g, 'Tilt-adjustable')
    .replace(/傾き調整/g, 'Tilt-adjustable')
    .replace(/VESAマウントアダプタ/g, 'VESA mount adapter')
    .replace(/Touch ID非搭載/g, 'No Touch ID')
    .replace(/Touch ID搭載/g, 'With Touch ID')
    .replace(/USB-C充電ケース/g, 'USB-C Charging Case')
    .replace(/ワイヤレス充電ケース/g, 'Wireless Charging Case')
    .replace(/MagSafe充電ケース/g, 'MagSafe Charging Case')
    .replace(/スピーカー搭載/g, 'with speaker')
    .replace(/磁気ワイヤレス充電/g, 'Magnetic wireless charging')
    .replace(/USB-C充電モデル/g, 'USB-C charging')
    .replace(/USB-Cアダプタ同梱版/g, 'with USB-C Adapter')
    .replace(/Wi-Fiモデル/g, 'Wi-Fi')
    .replace(/標準/g, 'Standard')
    .replace(/(\d+)個入り/g, '$1-Pack')
    .replace(/(\d+)ポート/g, '$1-Port')
    .replace(/・/g, ' · ');
}

export function translateGenerationText(gen: string, locale: StoreLocale = activeStoreRuntime.locale): string {
  if (locale !== 'en' || !gen) return gen;
  return gen
    .replace(/第(\d+)世代/g, 'Gen $1')
    .replace(/(\d{4})年発売/g, '$1');
}

export function translateSpecValueText(val: string, locale: StoreLocale = activeStoreRuntime.locale): string {
  if (locale !== 'en' || !val || val === '—') return val;
  if (val === '共通 (本体仕様参照)') return 'Standard (See device specs)';
  if (val === '非対応') return 'Not supported';
  if (val === '対応') return 'Supported';
  if (val === '非公開') return 'Undisclosed';

  let out = val
    .replace(/（発売予定）/g, ' (Upcoming)')
    .replace(/（発売から1ヶ月未満）/g, ' (< 1 mo since launch)')
    .replace(/（発売から(\d+)年(\d+)ヶ月）/g, ' ($1 yr $2 mo since launch)')
    .replace(/（発売から(\d+)年）/g, ' ($1 yr since launch)')
    .replace(/（発売から(\d+)ヶ月）/g, ' ($1 mo since launch)')
    .replace(/税込・発売時最小構成/g, 'Tax incl. base config at launch')
    .replace(/※SoC統合/g, '(Integrated in SoC)')
    .replace(/内蔵CPU/g, 'Integrated CPU')
    .replace(/非対応/g, 'Not supported')
    .replace(/対応/g, 'Supported')
    .replace(/非公開/g, 'Undisclosed')
    .replace(/常時表示/g, 'Always-On ')
    .replace(/広視野角/g, 'Wide-angle ')
    .replace(/有機EL/g, 'OLED')
    .replace(/液晶/g, 'LCD')
    .replace(/(\d+(?:\.\d+)?)インチ/g, '$1-inch')
    .replace(/(\d+)コアCPU/g, '$1-core CPU')
    .replace(/(\d+)コアGPU/g, '$1-core GPU')
    .replace(/Neural Engine (\d+)コア/g, '$1-core Neural Engine')
    .replace(/(\d+)コア/g, '$1-core')
    .replace(/ビデオ再生\s*最大(\d+(?:\.\d+)?)時間/g, 'Up to $1 hrs video playback')
    .replace(/通常使用\s*最大(\d+(?:\.\d+)?)時間/g, 'Up to $1 hrs normal use')
    .replace(/Wi-Fiで最大(\d+(?:\.\d+)?)時間/g, 'Up to $1 hrs on Wi-Fi')
    .replace(/最大(\d+(?:\.\d+)?)時間/g, 'Up to $1 hrs')
    .replace(/アルミニウム/g, 'Aluminum')
    .replace(/ステンレススチール/g, 'Stainless Steel')
    .replace(/チタニウム/g, 'Titanium')
    .replace(/セラミック/g, 'Ceramic')
    .replace(/標準ガラス/g, 'Standard glass')
    .replace(/Nano-textureガラス/g, 'Nano-texture glass')
    .replace(/サファイアクリスタル/g, 'Sapphire crystal')
    .replace(/広角/g, 'Wide')
    .replace(/超広角/g, 'Ultra Wide')
    .replace(/望遠/g, 'Telephoto')
    .replace(/前面/g, 'Front')
    .replace(/背面/g, 'Rear')
    .replace(/デュアル/g, 'Dual');

  return out;
}

/* =====================================================================================
 * カタログのストアモード別プロジェクション（通常/学割 × JPY/USD）
 * ===================================================================================== */

export interface StoreProjectedSkuExtra {
  eduPricing?: SkuEduPricingInfo | null;
  regularApplePrice?: number | null;
  eduSavingsAmount?: number | null;
  jpyLaunchPrice?: number | null;
  jpyCurrentPrice?: number | null;
}

/**
 * ベースカタログ Product[] を現在の { locale, isEdu } に合わせて変換する。
 * - locale === 'ja' && !isEdu: 元の日本市場データ（変更なし・各SKUに該当すれば eduPricing 参考情報のみ付与可能）
 * - isEdu === true: 学割対象4カテゴリ（Mac / iPad / Apple Watch / 対象アクセサリ）の現行31モデルのみに絞り込み、
 *   Apple Store 直販価格を学生・教職員価格（JPはJPY、ENはUSD）に適用
 * - locale === 'en': 米国 Apple Store 基準の USD 価格へ切り替え、日本の4キャリアは除外（Apple Store US のみ）
 */
export function projectCatalogForStore<T extends Record<string, any>>(
  rawProducts: T[],
  config: { locale: StoreLocale; isEdu: boolean },
): T[] {
  const { locale, isEdu } = config;
  const isEn = locale === 'en';

  // 日本語・通常モードは既存オブジェクトに eduPricing メタのみ軽量付与して返す
  if (!isEn && !isEdu) {
    return rawProducts.map((p) => {
      if (!isEduEligibleProduct(p.id) || sharedIsProductDiscontinued(p as any, undefined as any)) {
        return p;
      }
      const nextSkus = (p.skus || []).map((s: any) => {
        const eduInfo = resolveSkuEduPricing(p as any, s);
        return eduInfo ? { ...s, eduPricing: eduInfo } : s;
      });
      return { ...p, skus: nextSkus };
    });
  }

  const out: T[] = [];

  for (const p of rawProducts) {
    if (isEdu) {
      if (!EDU_STORE_CATEGORIES.includes(p.category)) continue;
      if (!isEduEligibleProduct(p.id)) continue;
      if (sharedIsProductDiscontinued(p as any, undefined as any)) continue;
    }

    const projectedSkus: any[] = [];

    for (const s of p.skus || []) {
      const discInfo = sharedGetSkuDiscontinuedInfo(p as any, s);
      if (isEdu && discInfo.isDiscontinued) {
        continue;
      }

      const eduInfo = resolveSkuEduPricing(p as any, s);
      if (isEdu && !eduInfo) {
        continue;
      }

      const rawHist: any[] = Array.isArray(s.priceHistory) ? s.priceHistory : [];
      const firstPt = rawHist[0] || null;
      const lastPt = rawHist.length > 0 ? rawHist[rawHist.length - 1] : null;
      const jpyLaunch = s.carriers?.apple?.launchPrice ?? firstPt?.appleStorePrice ?? null;
      const jpyCurrent = s.carriers?.apple?.currentPrice ?? lastPt?.appleStorePrice ?? null;

      if (isEn) {
        // USD 履歴ポイントの抽出（元の日本円は jpyStorePrice に保持）
        const usdPoints = rawHist
          .filter((pt) => typeof pt?.usdPrice === 'number' && pt.usdPrice > 0)
          .map((pt) => ({
            ...pt,
            jpyStorePrice: pt.appleStorePrice,
            appleStorePrice: pt.usdPrice,
            event: translatePriceEventText(pt.event, 'en'),
          }));

        if (usdPoints.length === 0 && (!eduInfo || eduInfo.eduUsd == null)) {
          continue;
        }

        const launchUsd = usdPoints[0]?.appleStorePrice ?? eduInfo?.regularUsd ?? 0;
        const regularCurrentUsd =
          usdPoints.length > 0
            ? usdPoints[usdPoints.length - 1].appleStorePrice
            : eduInfo?.regularUsd ?? launchUsd;
        const activeCurrentUsd = isEdu && eduInfo?.eduUsd != null ? eduInfo.eduUsd : regularCurrentUsd;

        const nextCarriers: Record<string, any> = {
          apple: {
            launchPrice: launchUsd,
            currentPrice: activeCurrentUsd,
            mnpPrice: null,
            returnProgram: null,
            ...(discInfo.isDiscontinued ? { isDiscontinued: true } : {}),
            ...(discInfo.discontinuedDate ? { discontinuedDate: discInfo.discontinuedDate } : {}),
          },
        };

        projectedSkus.push({
          ...s,
          label: translateSkuLabelText(s.label, 'en'),
          priceHistory: usdPoints,
          carriers: nextCarriers,
          eduPricing: eduInfo,
          regularApplePrice: regularCurrentUsd,
          eduSavingsAmount: isEdu && eduInfo?.savingsUsd != null ? eduInfo.savingsUsd : null,
          jpyLaunchPrice: jpyLaunch,
          jpyCurrentPrice: jpyCurrent,
        });
      } else {
        // 日本語・学割モード (/jp-edu/)
        const regularJpy = eduInfo?.regularJpy ?? jpyCurrent ?? 0;
        const eduJpy = eduInfo?.eduJpy ?? regularJpy;
        const nextCarriers = {
          ...(s.carriers || {}),
          apple: {
            ...(s.carriers?.apple || {}),
            launchPrice: jpyLaunch ?? regularJpy,
            currentPrice: eduJpy,
            mnpPrice: null,
            returnProgram: null,
          },
        };

        projectedSkus.push({
          ...s,
          carriers: nextCarriers,
          eduPricing: eduInfo,
          regularApplePrice: regularJpy,
          eduSavingsAmount: eduInfo?.savingsJpy ?? null,
          jpyLaunchPrice: jpyLaunch,
          jpyCurrentPrice: jpyCurrent,
        });
      }
    }

    if (projectedSkus.length === 0) continue;

    out.push({
      ...p,
      generation: isEn ? translateGenerationText(p.generation, 'en') : p.generation,
      skus: projectedSkus,
    });
  }

  return out;
}

export {
  EDU_ELIGIBILITY_NOTE_EN,
  EDU_ELIGIBILITY_NOTE_JA,
  EDU_STORE_CATEGORIES,
  localizedAppleStoreUrlForCategory,
};

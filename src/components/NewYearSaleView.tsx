import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Apple,
  Archive,
  ArrowRight,
  Check,
  ExternalLink,
  Gift,
  GraduationCap,
  Info,
  Link2,
  Scale,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  appleStoreUrlForCategory,
  btnCls,
  card,
  carrierValue,
  CatIcon,
  compareSkus,
  copyText,
  getCleanCurrentShareUrl,
  glassCls,
  isProductDiscontinued,
  pricedSkus,
  secondaryActionBtnCls,
  selectCls,
  type CarrierId,
  type Product,
  type RefurbishedDataset,
  type RefurbishedItem,
  type Sel,
  type Sku,
  type Tab,
} from '../App';
import { APPLE_REFURB_CATEGORY_URLS, isItemLiveStock } from './RefurbishedView';
import { estimateUsedMarketData } from '../usedPrice';
import { toMoshimoUrl } from '../utils/moshimo';
import {
  formatStoreMoney,
  translateCampaignText,
  translateCategoryLabel,
  translateProductNameText,
  translateSkuLabelText,
  translateSpecValueText,
  useStore,
  type StoreLocale,
} from '../utils/storeContext';
import {
  buildSkuNewYearSaleInfo,
  evaluateNewYearSaleBestOption,
  NEW_YEAR_SALE_IMPORTANT_NOTES,
  NEW_YEAR_SALE_ITEMS,
  NOTABLE_SALE_EXCLUSIONS,
  UNCATALOGED_NEW_YEAR_SALE_ITEMS,
  type NewYearSaleMasterEntry,
  type NewYearSalePhase,
} from '../../scripts/lib/new-year-sale.mjs';
import {
  HATSUURI_2026_IMPORTANT_NOTES,
  HATSUURI_2026_ITEMS,
  NOTABLE_HATSUURI_2026_EXCLUSIONS,
  NOTABLE_SHINGAKKI_2026_EXCLUSIONS,
  SHINGAKKI_2026_ELIGIBILITY_NOTE,
  SHINGAKKI_2026_IMPORTANT_NOTES,
  SHINGAKKI_2026_ITEMS,
  UNCATALOGED_HATSUURI_2026_ITEMS,
  type CampaignNotableExclusion,
  type HistoricalSaleCampaignItem,
} from '../../scripts/lib/sale-campaigns.mjs';

// 日本の初売り・新学期学割キャンペーンはすべて日本円（JPY）データのため、英語モード（/en/）でも ¥ 表記に固定
const yen = (n: number | null | undefined) => formatStoreMoney(n, 'JPY');
const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff]/;

function JpyPrice({
  value,
  yenClassName = 'text-[0.65em] font-medium mr-0.5',
  className = '',
}: {
  value: number | null | undefined;
  yenClassName?: string;
  className?: string;
}) {
  if (value == null || !Number.isFinite(value)) return <span className={`tabular-nums tracking-tight ${className}`}>—</span>;
  const neg = value < 0;
  const formatted = Math.abs(Math.round(value)).toLocaleString('en-US');
  return (
    <span className={`inline-flex items-baseline tabular-nums tracking-tight ${className}`}>
      {neg && <span>−</span>}
      <span className={yenClassName}>¥</span>
      <span>{formatted}</span>
    </span>
  );
}

function translateSaleUsedShopLabel(
  raw: string | undefined,
  locale: StoreLocale,
  isYahoo: boolean,
): string {
  if (!raw) return locale === 'en' ? 'Est. Used Market' : '参考推定相場';
  if (locale !== 'en') return raw;
  const trimmed = raw.trim();
  const exact: Record<string, string> = {
    '参考推定相場': 'Est. Used Market',
    'Yahoo!最安': 'Yahoo! Low',
    '楽天最安': 'Rakuten Low',
    'Yahoo!ショッピング 最安相場': 'Yahoo! Shopping Est. Low',
    '楽天市場 最安相場': 'Rakuten Est. Low',
    '中古スマホとタブレットのイオシス': 'Iosys',
    'ソフマップ中古専門楽天市場店': 'Sofmap Used (Rakuten)',
    'ソフマップ中古専門ヤフー店': 'Sofmap Used (Yahoo!)',
    'じゃんぱら楽天市場店': 'Janpara (Rakuten)',
    '2nd STREET 楽天市場店': '2nd STREET (Rakuten)',
    'reMOVE 楽天市場店': 'reMOVE (Rakuten)',
    'パソコンショップドーム楽天市場店': 'PC Shop Dome (Rakuten)',
    'ゲオモバイル': 'GEO Mobile',
    'お宝市番館': 'Otakara Ichibankan',
    'エムティーエム': 'MTM',
    '海テク': 'KaiTech',
    'モバイル販売': 'Mobile Sales JP',
    'シーティーユーズ': 'CTU',
  };
  if (exact[trimmed]) return exact[trimmed];

  const out = trimmed
    .replace(/中古スマホとタブレットの/g, '')
    .replace(/イオシス/g, 'Iosys')
    .replace(/じゃんぱら/g, 'Janpara')
    .replace(/ソフマップ/g, 'Sofmap')
    .replace(/リコレ/g, 'ReCollection')
    .replace(/ゲオモバイル/g, 'GEO Mobile')
    .replace(/ゲオ/g, 'GEO')
    .replace(/にこスマ/g, 'Nicosuma')
    .replace(/ブックオフ/g, 'BOOKOFF')
    .replace(/ハードオフ/g, 'HARD OFF')
    .replace(/セカンドストリート/g, '2nd STREET')
    .replace(/カメラのキタムラ/g, 'Kitamura Camera')
    .replace(/ビックカメラ/g, 'Bic Camera')
    .replace(/ヤマダ/g, 'Yamada Denki')
    .replace(/ノジマ/g, 'Nojima')
    .replace(/エディオン/g, 'EDION')
    .replace(/ケーズ/g, "K's Denki")
    .replace(/エコたん/g, 'Eco-Tan')
    .replace(/PCコンフル/g, 'PC Conful')
    .replace(/ムスビー/g, 'Musbi')
    .replace(/アメモバ/g, 'Amemoba')
    .replace(/ワールドモバイル/g, 'World Mobile')
    .replace(/モバックス/g, 'Mobax')
    .replace(/大黒屋/g, 'Daikokuya')
    .replace(/コメ兵/g, 'KOMEHYO')
    .replace(/中古専門/g, ' Used')
    .replace(/楽天市場店/g, ' (Rakuten)')
    .replace(/ヤフー店|Yahoo!店/g, ' (Yahoo!)')
    .replace(/Yahoo!ショッピング/g, 'Yahoo! Shopping')
    .replace(/楽天市場/g, 'Rakuten')
    .replace(/最安相場/g, 'Est. Low')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (CJK_RE.test(out)) {
    return isYahoo ? 'Yahoo! Shopping JP' : 'Rakuten JP';
  }
  return out;
}

function formatSaleVerdictBadge(
  bestOption: ReturnType<typeof evaluateNewYearSaleBestOption>,
  hasRefurb: boolean,
  hasUsed: boolean,
  isEn: boolean,
): string {
  if (!isEn) return bestOption.verdictBadge;
  const fmt = (n: number) => formatStoreMoney(Math.abs(Math.round(n)), 'JPY');
  if (bestOption.route === 'new_year_sale') {
    if (!hasRefurb && !hasUsed) {
      return 'Sale Only Official Option';
    }
    const gap = bestOption.advantageVsAlternativeJpy;
    return gap > 0 ? `Sale Wins (Save ${fmt(gap)} vs alt)` : 'Sale Wins';
  }
  if (bestOption.route === 'refurbished' && bestOption.diffVsRefurbishedJpy != null) {
    return `Refurbished Cheaper (-${fmt(bestOption.diffVsRefurbishedJpy)})`;
  }
  if (bestOption.route === 'used' && bestOption.diffVsUsedJpy != null) {
    if (hasRefurb && bestOption.diffVsRefurbishedJpy != null && bestOption.diffVsRefurbishedJpy > 0) {
      return `Refurbished Cheaper (-${fmt(bestOption.diffVsRefurbishedJpy)}) · Used -${fmt(bestOption.diffVsUsedJpy)}`;
    }
    if (bestOption.diffVsUsedJpy <= 12000) {
      return `Used Cheaper (-${fmt(bestOption.diffVsUsedJpy)} · Sale close for new)`;
    }
    return `Used Cheaper (-${fmt(bestOption.diffVsUsedJpy)})`;
  }
  return 'Sale Wins';
}

export type CampaignTabId = 'hatsuuri_2027' | 'shingakki_2026' | 'hatsuuri_2026';

export type SaleCategoryFilter =
  | 'all'
  | 'iPhone'
  | 'Mac'
  | 'iPad'
  | 'Apple Watch'
  | 'AirPods'
  | 'TV & Home'
  | 'アクセサリ';

export type SaleSortKey =
  | 'return-rate-desc'
  | 'gift-card-desc'
  | 'effective-asc'
  | 'advantage-desc';

export type ArchiveSortKey = 'rate-desc' | 'amount-desc' | 'effective-asc';
export type ShingakkiPeriodFilter = 'all' | 'latest' | 'early';

const SALE_CATEGORY_IDS: SaleCategoryFilter[] = [
  'all',
  'iPhone',
  'Mac',
  'iPad',
  'Apple Watch',
  'AirPods',
  'TV & Home',
  'アクセサリ',
];

const SHINGAKKI_CATEGORY_IDS: SaleCategoryFilter[] = ['all', 'Mac', 'iPad'];

const SALE_SORT_OPTIONS: { id: SaleSortKey; labelJa: string; labelEn: string }[] = [
  { id: 'return-rate-desc', labelJa: '還元率が高い順', labelEn: 'Highest Gift Card %' },
  { id: 'gift-card-desc', labelJa: '還元額が大きい順', labelEn: 'Largest Gift Card' },
  { id: 'effective-asc', labelJa: '実質目安が安い順', labelEn: 'Lowest Effective Price' },
  { id: 'advantage-desc', labelJa: '初売りが整備済品・中古よりお得な順', labelEn: 'Best Advantage vs Refurb & Used' },
];

const HATSUURI_2026_SORT_OPTIONS: { id: ArchiveSortKey; labelJa: string; labelEn: string }[] = [
  { id: 'rate-desc', labelJa: '還元率が高い順', labelEn: 'Highest Gift Card %' },
  { id: 'amount-desc', labelJa: '還元額が大きい順', labelEn: 'Largest Gift Card' },
  { id: 'effective-asc', labelJa: '当時実質価格が安い順', labelEn: 'Lowest Effective Price' },
];

const SHINGAKKI_2026_SORT_OPTIONS: { id: ArchiveSortKey; labelJa: string; labelEn: string }[] = [
  { id: 'rate-desc', labelJa: '実質割引率が高い順', labelEn: 'Highest Total Discount %' },
  { id: 'amount-desc', labelJa: '総お得額が大きい順', labelEn: 'Largest Total Savings' },
  { id: 'effective-asc', labelJa: '当時実質価格が安い順', labelEn: 'Lowest Effective Price' },
];

const SHINGAKKI_PERIOD_OPTIONS: { id: ShingakkiPeriodFilter; labelJa: string; labelEn: string }[] = [
  { id: 'all', labelJa: 'すべて', labelEn: 'All' },
  { id: 'latest', labelJa: '通期・3月以降最新世代', labelEn: 'Full Term & Mar+ Latest Gen' },
  { id: 'early', labelJa: '前半旧世代（1/29〜3/3）', labelEn: 'Early Window (Jan 29–Mar 3)' },
];

const CAMPAIGN_SWITCHER_ITEMS: {
  tab: CampaignTabId;
  path: string;
  labelJa: string;
  labelEn: string;
  subLabel: string;
  isArchive: boolean;
}[] = [
  {
    tab: 'hatsuuri_2027',
    path: '/hatsuuri_2027/',
    labelJa: '初売り 2027',
    labelEn: 'New Year Sale 2027',
    subLabel: '2027/1/2〜1/5',
    isArchive: false,
  },
  {
    tab: 'shingakki_2026',
    path: '/shingakki_2026/',
    labelJa: '新学期学割 2026（アーカイブ）',
    labelEn: 'Back to School 2026 (Archive)',
    subLabel: '2026/1/29〜4/8',
    isArchive: true,
  },
  {
    tab: 'hatsuuri_2026',
    path: '/hatsuuri_2026/',
    labelJa: '初売り 2026（アーカイブ）',
    labelEn: 'New Year Sale 2026 (Archive)',
    subLabel: '2026/1/2〜1/5',
    isArchive: true,
  },
];

export interface NewYearSaleViewProps {
  activeCampaignTab?: CampaignTabId;
  products: Product[];
  refurbDataset: RefurbishedDataset | null;
  salePhase: NewYearSalePhase;
  sels: Sel[];
  setSels: (s: Sel[]) => void;
  setTab: (t: Tab) => void;
  toast: (m: string) => void;
}

interface EvaluatedSaleRow {
  entry: NewYearSaleMasterEntry;
  product: Product;
  activeSkus: Sku[];
  selectedSku: Sku;
  appleStorePriceJpy: number;
  giftCardJpy: number;
  effectivePriceJpy: number;
  returnRatePct: number;
  refurbLiveBest: RefurbishedItem | null;
  refurbLiveCount: number;
  usedLowestPriceJpy: number | null;
  usedIsEstimated: boolean;
  usedShopLabel: string;
  usedUrl: string;
  bestOption: ReturnType<typeof evaluateNewYearSaleBestOption>;
}

interface EnrichedArchiveRow {
  entry: HistoricalSaleCampaignItem;
  product: Product | null;
  productName: string;
  releaseDate: string | null;
  socLabel: string | null;
  isCurrentlyDiscontinued: boolean;
  compareSkuId: string | null;
}

interface EnrichedArchiveExclusion {
  id: string;
  productId: string | null;
  name: string;
  category: string;
  isCurrentlyDiscontinued: boolean;
  compareSkuId: string | null;
  reason: string;
}

function periodBadgeStyle(period: HistoricalSaleCampaignItem['availabilityPeriod']): string {
  if (period === 'march_added') {
    return 'bg-[#6D28D9]/10 text-[#6D28D9]';
  }
  if (period === 'full_term') {
    return 'bg-[#0071e3]/10 text-[#0071e3]';
  }
  return 'border border-black/[0.08] bg-[#f5f5f7] text-[#6e6e73]';
}

export const NewYearSaleView = React.memo(function NewYearSaleView({
  activeCampaignTab = 'hatsuuri_2027',
  products,
  refurbDataset,
  salePhase,
  sels,
  setSels,
  setTab,
  toast,
}: NewYearSaleViewProps) {
  const { locale, buildPath, t, catLabel } = useStore();
  const isEn = locale === 'en';
  const [catFilter, setCatFilter] = useState<SaleCategoryFilter>('all');
  const [sortKey, setSortKey] = useState<SaleSortKey>('return-rate-desc');
  const [archiveSortKey, setArchiveSortKey] = useState<ArchiveSortKey>('rate-desc');
  const [periodFilter, setPeriodFilter] = useState<ShingakkiPeriodFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyHatsuuriBest, setOnlyHatsuuriBest] = useState(false);
  const [selectedSkuMap, setSelectedSkuMap] = useState<Record<string, string>>({});
  const [urlCopied, setUrlCopied] = useState(false);
  const copyTimerRef = useRef<number>();

  const dispProdName = (name: string) => translateProductNameText(name, locale);
  const dispSkuLabel = (label: string) => translateSkuLabelText(label, locale);
  const dispCamp = (txt: string | null | undefined) => translateCampaignText(txt, locale);
  const dispCat = (cat: string) => {
    if (!isEn) return cat;
    if (cat === 'Apple製品') return 'Apple Products';
    const byCat = translateCategoryLabel(cat, 'en');
    return byCat !== cat ? byCat : translateCampaignText(cat, 'en');
  };

  // 新学期学割 2026 へ切り替えた際、Mac / iPad 以外のカテゴリが選択中なら 'all' にリセット（Mac / iPad は横断比較しやすいよう維持）
  useEffect(() => {
    if (
      activeCampaignTab === 'shingakki_2026' &&
      catFilter !== 'all' &&
      catFilter !== 'Mac' &&
      catFilter !== 'iPad'
    ) {
      setCatFilter('all');
    }
    setUrlCopied(false);
  }, [activeCampaignTab, catFilter]);

  // 初売り2027 選択時のみ Apple公式 認定整備済品のリアルタイム在庫を取得（2026年アーカイブには混ぜない）
  const [liveRefurbDataset, setLiveRefurbDataset] = useState<RefurbishedDataset | null>(null);
  useEffect(() => {
    if (activeCampaignTab !== 'hatsuuri_2027') return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/refurbished');
        if (!res.ok) return;
        const data = (await res.json()) as RefurbishedDataset;
        if (!cancelled && Array.isArray(data?.items) && data.items.length > 0) {
          setLiveRefurbDataset(data);
        }
      } catch {
        /* fallback to static refurbDataset */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeCampaignTab]);

  const liveRefurbItems = useMemo<RefurbishedItem[]>(() => {
    const items = (liveRefurbDataset ?? refurbDataset)?.items ?? [];
    return items.filter((it) => isItemLiveStock(it));
  }, [liveRefurbDataset, refurbDataset]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  /* ==========================================================================
   * 1) 初売り 2027 データ集計（既存のリアルタイム比較ロジックを完全維持）
   * ========================================================================== */
  const allRows2027 = useMemo<EvaluatedSaleRow[]>(() => {
    if (activeCampaignTab !== 'hatsuuri_2027') return [];
    const rows: EvaluatedSaleRow[] = [];

    for (const entry of NEW_YEAR_SALE_ITEMS) {
      const product = productMap.get(entry.productId);
      if (!product) continue;

      const candidateSkus = [...(pricedSkus(product).length ? pricedSkus(product) : product.skus)]
        .filter((s) => !isProductDiscontinued(product, s))
        .sort(compareSkus);
      const activeSkus =
        candidateSkus.length > 0 ? candidateSkus : [...product.skus].sort(compareSkus);
      if (activeSkus.length === 0) continue;

      const requestedSid = selectedSkuMap[product.id];
      const selectedSku =
        (requestedSid ? activeSkus.find((s) => s.id === requestedSid) : undefined) ??
        activeSkus[0];

      const saleInfo = buildSkuNewYearSaleInfo(product, selectedSku, salePhase, false);
      if (!saleInfo) continue;

      const productRefurbs = liveRefurbItems
        .filter((it) => it.productId === product.id)
        .sort((a, b) => a.refurbishedPrice - b.refurbishedPrice);
      const exactSkuRefurbs = productRefurbs.filter(
        (it) => !it.skuId || it.skuId === selectedSku.id,
      );
      const refurbLiveBest = exactSkuRefurbs[0] ?? productRefurbs[0] ?? null;

      const usedInfo = estimateUsedMarketData(product, selectedSku);
      const up = usedInfo.usedPricing;
      const usedLowestPriceJpy = up.lowestPrice > 0 ? up.lowestPrice : null;
      const isYahoo = up.lowestPlatform === 'yahoo';
      const bestUsedOffer = isYahoo ? (up.yahoo ?? up.rakuten) : (up.rakuten ?? up.yahoo);
      const usedIsEstimated = Boolean(
        usedInfo.isEstimated || usedInfo.source === 'mock' || up.isEstimated || !bestUsedOffer?.shopName,
      );
      const rawUsedShopLabel = usedIsEstimated
        ? '参考推定相場'
        : bestUsedOffer?.shopName?.trim() || (isYahoo ? 'Yahoo!最安' : '楽天最安');
      const usedShopLabel = translateSaleUsedShopLabel(rawUsedShopLabel, locale, isYahoo);
      const usedUrl =
        bestUsedOffer?.url ||
        (isYahoo ? usedInfo.yahooSearchUrl : usedInfo.rakutenSearchUrl);

      const bestOption = evaluateNewYearSaleBestOption({
        effectivePriceJpy: saleInfo.effectivePriceJpy,
        refurbishedPriceJpy: refurbLiveBest?.refurbishedPrice ?? null,
        refurbishedInStock: Boolean(refurbLiveBest),
        usedPriceJpy: usedLowestPriceJpy,
        usedIsEstimated,
      });

      rows.push({
        entry,
        product,
        activeSkus,
        selectedSku,
        appleStorePriceJpy: saleInfo.appleStorePriceJpy,
        giftCardJpy: saleInfo.giftCardJpy,
        effectivePriceJpy: saleInfo.effectivePriceJpy,
        returnRatePct: saleInfo.returnRatePct,
        refurbLiveBest,
        refurbLiveCount: productRefurbs.length,
        usedLowestPriceJpy,
        usedIsEstimated,
        usedShopLabel,
        usedUrl,
        bestOption,
      });
    }

    return rows;
  }, [activeCampaignTab, productMap, selectedSkuMap, salePhase, liveRefurbItems, locale]);

  const categoryCounts2027 = useMemo(() => {
    const counts: Record<SaleCategoryFilter, number> = {
      all: allRows2027.length,
      iPhone: 0,
      Mac: 0,
      iPad: 0,
      'Apple Watch': 0,
      AirPods: 0,
      'TV & Home': 0,
      'アクセサリ': 0,
    };
    for (const r of allRows2027) {
      const c = r.entry.category as SaleCategoryFilter;
      if (c in counts) counts[c]++;
    }
    return counts;
  }, [allRows2027]);

  const filteredRows2027 = useMemo(() => {
    const q = searchQuery.trim().normalize('NFKC').toLowerCase();
    const list = allRows2027.filter((r) => {
      if (catFilter !== 'all' && r.entry.category !== catFilter) return false;
      if (onlyHatsuuriBest && r.bestOption.route !== 'new_year_sale') return false;
      if (q) {
        const hay = [
          r.product.name,
          isEn ? translateProductNameText(r.product.name, 'en') : '',
          r.product.id,
          r.selectedSku.label,
          isEn ? translateSkuLabelText(r.selectedSku.label, 'en') : '',
          r.product.specs.soc,
          r.product.specs.cpu,
          r.entry.note,
          isEn && r.entry.note ? translateCampaignText(r.entry.note, 'en') : '',
        ]
          .filter(Boolean)
          .join(' ')
          .normalize('NFKC')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'return-rate-desc':
          return (
            b.returnRatePct - a.returnRatePct ||
            b.giftCardJpy - a.giftCardJpy ||
            a.effectivePriceJpy - b.effectivePriceJpy
          );
        case 'gift-card-desc':
          return (
            b.giftCardJpy - a.giftCardJpy ||
            b.returnRatePct - a.returnRatePct ||
            a.effectivePriceJpy - b.effectivePriceJpy
          );
        case 'effective-asc':
          return a.effectivePriceJpy - b.effectivePriceJpy || b.returnRatePct - a.returnRatePct;
        case 'advantage-desc':
          return (
            b.bestOption.advantageVsAlternativeJpy - a.bestOption.advantageVsAlternativeJpy ||
            b.returnRatePct - a.returnRatePct
          );
      }
    });
  }, [allRows2027, catFilter, onlyHatsuuriBest, searchQuery, sortKey, isEn]);

  const summaryStats2027 = useMemo(() => {
    const maxRate = allRows2027.reduce((m, r) => Math.max(m, r.returnRatePct), 0);
    const hatsuuriCheapestCount = allRows2027.filter(
      (r) => r.bestOption.route === 'new_year_sale',
    ).length;
    const refurbInStockModelCount = allRows2027.filter((r) => Boolean(r.refurbLiveBest)).length;
    return { maxRate, hatsuuriCheapestCount, refurbInStockModelCount };
  }, [allRows2027]);

  const notableExclusionCards2027 = useMemo(() => {
    if (activeCampaignTab !== 'hatsuuri_2027') return [];
    return NOTABLE_SALE_EXCLUSIONS.map((ex) => {
      const p = productMap.get(ex.productId);
      if (!p) return null;
      const skus = [...(pricedSkus(p).length ? pricedSkus(p) : p.skus)].sort(compareSkus);
      const baseSku = skus[0];
      if (!baseSku) return null;

      const applePrice =
        baseSku.carriers.apple?.currentPrice ??
        (baseSku.priceHistory.length
          ? baseSku.priceHistory[baseSku.priceHistory.length - 1].appleStorePrice
          : null);
      const usedInfo = estimateUsedMarketData(p, baseSku);
      const usedLowest =
        usedInfo.usedPricing.lowestPrice > 0 ? usedInfo.usedPricing.lowestPrice : null;

      const carrierReturnBest =
        (['docomo', 'au', 'softbank', 'rakuten'] as CarrierId[])
          .map((cid) => {
            const cp = baseSku.carriers[cid];
            if (!cp?.returnProgram) return null;
            return carrierValue(cp, 'return', true) ?? cp.returnProgram.effectiveCost;
          })
          .filter((v): v is number => v != null)
          .sort((a, b) => a - b)[0] ?? null;

      return {
        productId: p.id,
        name: p.name,
        category: p.category,
        baseSku,
        applePrice,
        usedLowest,
        carrierReturnBest,
        reason: ex.reason,
      };
    }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [activeCampaignTab, productMap]);

  /* ==========================================================================
   * 2) 2026年 過去実績アーカイブ2画面（新学期学割 2026 / 初売り 2026）データ集計
   *    ※ 現在の中古相場・認定整備済品在庫・現行直販価格は一切混ぜない
   * ========================================================================== */
  const activeArchiveMasterItems =
    activeCampaignTab === 'shingakki_2026'
      ? SHINGAKKI_2026_ITEMS
      : activeCampaignTab === 'hatsuuri_2026'
        ? HATSUURI_2026_ITEMS
        : [];

  const allArchiveRows = useMemo<EnrichedArchiveRow[]>(() => {
    if (activeCampaignTab === 'hatsuuri_2027') return [];
    return activeArchiveMasterItems.map((entry) => {
      const p = productMap.get(entry.productId) ?? null;
      const sortedSkus = p
        ? [...(pricedSkus(p).length ? pricedSkus(p) : p.skus)].sort(compareSkus)
        : [];
      const baseSku = sortedSkus[0] ?? p?.skus?.[0] ?? null;
      const isDisc = p
        ? Boolean(p.isDiscontinued) || (baseSku ? isProductDiscontinued(p, baseSku) : false)
        : false;
      const rawSoc = p?.specs.soc ?? p?.specs.cpu ?? null;

      return {
        entry,
        product: p,
        productName: p?.name ?? entry.productId,
        releaseDate: p?.releaseDate ?? null,
        socLabel: rawSoc ? String(rawSoc).split(' (')[0] : null,
        isCurrentlyDiscontinued: isDisc,
        compareSkuId: baseSku?.id ?? null,
      };
    });
  }, [activeCampaignTab, activeArchiveMasterItems, productMap]);

  const archiveCategoryCounts = useMemo(() => {
    const counts: Record<SaleCategoryFilter, number> = {
      all: 0,
      iPhone: 0,
      Mac: 0,
      iPad: 0,
      'Apple Watch': 0,
      AirPods: 0,
      'TV & Home': 0,
      'アクセサリ': 0,
    };
    for (const r of allArchiveRows) {
      if (activeCampaignTab === 'shingakki_2026') {
        if (
          periodFilter === 'latest' &&
          r.entry.availabilityPeriod !== 'full_term' &&
          r.entry.availabilityPeriod !== 'march_added'
        ) {
          continue;
        }
        if (periodFilter === 'early' && r.entry.availabilityPeriod !== 'early_half') {
          continue;
        }
      }
      counts.all++;
      const c = r.entry.category as SaleCategoryFilter;
      if (c in counts) counts[c]++;
    }
    return counts;
  }, [activeCampaignTab, allArchiveRows, periodFilter]);

  const filteredArchiveRows = useMemo(() => {
    const q = searchQuery.trim().normalize('NFKC').toLowerCase();
    const isShingakki = activeCampaignTab === 'shingakki_2026';

    const list = allArchiveRows.filter((r) => {
      if (catFilter !== 'all' && r.entry.category !== catFilter) return false;
      if (isShingakki) {
        if (
          periodFilter === 'latest' &&
          r.entry.availabilityPeriod !== 'full_term' &&
          r.entry.availabilityPeriod !== 'march_added'
        ) {
          return false;
        }
        if (periodFilter === 'early' && r.entry.availabilityPeriod !== 'early_half') {
          return false;
        }
      }
      if (q) {
        const hay = [
          r.productName,
          isEn ? translateProductNameText(r.productName, 'en') : '',
          r.entry.productId,
          r.entry.baseConfigLabel,
          isEn ? translateCampaignText(r.entry.baseConfigLabel, 'en') : '',
          r.socLabel,
          r.entry.availabilityNote,
          isEn && r.entry.availabilityNote ? translateCampaignText(r.entry.availabilityNote, 'en') : '',
          r.entry.note,
          isEn && r.entry.note ? translateCampaignText(r.entry.note, 'en') : '',
        ]
          .filter(Boolean)
          .join(' ')
          .normalize('NFKC')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const rateA = isShingakki ? a.entry.effectiveDiscountRatePct : a.entry.returnRatePct;
      const rateB = isShingakki ? b.entry.effectiveDiscountRatePct : b.entry.returnRatePct;
      const amountA = isShingakki ? a.entry.totalSavingsFromRegularJpy : a.entry.giftCardJpy;
      const amountB = isShingakki ? b.entry.totalSavingsFromRegularJpy : b.entry.giftCardJpy;

      switch (archiveSortKey) {
        case 'rate-desc':
          return (
            rateB - rateA ||
            amountB - amountA ||
            a.entry.effectivePriceJpy - b.entry.effectivePriceJpy
          );
        case 'amount-desc':
          return (
            amountB - amountA ||
            rateB - rateA ||
            a.entry.effectivePriceJpy - b.entry.effectivePriceJpy
          );
        case 'effective-asc':
          return a.entry.effectivePriceJpy - b.entry.effectivePriceJpy || rateB - rateA;
      }
    });
  }, [activeCampaignTab, allArchiveRows, archiveSortKey, catFilter, periodFilter, searchQuery, isEn]);

  const archiveSummaryStats = useMemo(() => {
    const isShingakki = activeCampaignTab === 'shingakki_2026';
    const maxRate = allArchiveRows.reduce(
      (m, r) =>
        Math.max(m, isShingakki ? r.entry.effectiveDiscountRatePct : r.entry.returnRatePct),
      0,
    );
    const maxTotalSavings = allArchiveRows.reduce(
      (m, r) => Math.max(m, r.entry.totalSavingsFromRegularJpy),
      0,
    );
    return { maxRate, maxTotalSavings };
  }, [activeCampaignTab, allArchiveRows]);

  const archiveExclusions = useMemo<EnrichedArchiveExclusion[]>(() => {
    if (activeCampaignTab === 'hatsuuri_2027') return [];
    const rawList: readonly CampaignNotableExclusion[] =
      activeCampaignTab === 'shingakki_2026'
        ? NOTABLE_SHINGAKKI_2026_EXCLUSIONS
        : NOTABLE_HATSUURI_2026_EXCLUSIONS;

    return rawList.map((ex) => {
      const p = ex.productId ? (productMap.get(ex.productId) ?? null) : null;
      const sortedSkus = p
        ? [...(pricedSkus(p).length ? pricedSkus(p) : p.skus)].sort(compareSkus)
        : [];
      const baseSku = sortedSkus[0] ?? p?.skus?.[0] ?? null;
      const isDisc = p
        ? Boolean(p.isDiscontinued) || (baseSku ? isProductDiscontinued(p, baseSku) : false)
        : false;

      return {
        id: ex.id,
        productId: ex.productId,
        name: p?.name ?? ex.label ?? ex.id,
        category: p?.category ?? ex.category ?? 'Apple製品',
        isCurrentlyDiscontinued: isDisc,
        compareSkuId: baseSku?.id ?? null,
        reason: ex.reason,
      };
    });
  }, [activeCampaignTab, productMap]);

  const handleOpenInCompare = (pid: string, sid: string | null, productName: string) => {
    const p = productMap.get(pid);
    const effectiveSid = sid ?? p?.skus?.[0]?.id;
    if (!effectiveSid) return;

    const existing = sels.some((s) => s.pid === pid);
    if (existing) {
      setSels(sels.map((s) => (s.pid === pid ? { pid, sid: effectiveSid } : s)));
    } else {
      const next = [{ pid, sid: effectiveSid }, ...sels.filter((s) => s.pid !== pid)].slice(0, 3);
      setSels(next);
    }
    setTab('compare');
    const dispName = dispProdName(productName);
    toast(t(`${productName} をモデル比較画面で開きました`, `Opened ${dispName} in Compare`));
  };

  const handleCopyPageUrl = async () => {
    const cleanUrl = getCleanCurrentShareUrl();
    const ok = await copyText(cleanUrl);
    if (ok) {
      setUrlCopied(true);
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setUrlCopied(false), 2000);
      const label =
        activeCampaignTab === 'shingakki_2026'
          ? t(
              '新学期を始めよう2026 アーカイブのURLをコピーしました',
              'Copied Back to School 2026 Archive URL',
            )
          : activeCampaignTab === 'hatsuuri_2026'
            ? t(
                'Appleの初売り2026 アーカイブのURLをコピーしました',
                'Copied New Year Sale 2026 Archive URL',
              )
            : t(
                '初売り2027 損得早見表のURLをコピーしました',
                'Copied New Year Sale 2027 Comparison URL',
              );
      toast(label);
    }
  };

  const handleCampaignPillClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetTab: CampaignTabId,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (targetTab !== activeCampaignTab) {
      setTab(targetTab);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ===== 上部共通：Liquid Glass キャンペーン切替ピルバー ===== */}
      <nav
        aria-label={t('Appleセール・学割キャンペーン切り替え', 'Switch Apple Sale & Promo Archives')}
        className={`${glassCls} flex flex-col gap-2 rounded-3xl p-2 sm:flex-row sm:items-center sm:justify-between sm:rounded-full sm:px-3 sm:py-1.5`}
      >
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
          {CAMPAIGN_SWITCHER_ITEMS.map((item) => {
            const active = activeCampaignTab === item.tab;
            const isShingakki = item.tab === 'shingakki_2026';
            const pillLabel = isEn ? item.labelEn : item.labelJa;
            return (
              <a
                key={item.tab}
                href={buildPath(item.path)}
                onClick={(e) => handleCampaignPillClick(e, item.tab)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold tracking-tight transition-all duration-200 ${
                  active
                    ? isShingakki
                      ? 'bg-[#6D28D9] text-white shadow-sm'
                      : 'bg-[#1d1d1f] text-white shadow-sm'
                    : 'text-[#424245] hover:bg-black/[0.05] hover:text-[#1d1d1f]'
                }`}
              >
                {item.tab === 'hatsuuri_2027' ? (
                  <Gift className="h-3.5 w-3.5 shrink-0" />
                ) : isShingakki ? (
                  <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Archive className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{pillLabel}</span>
                {item.tab === 'hatsuuri_2027' && salePhase === 'active' && (
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      active ? 'bg-[#34c759]' : 'bg-[#34c759]'
                    }`}
                    title={t('現在開催中', 'Active now')}
                  />
                )}
              </a>
            );
          })}
        </div>

        <div className="hidden pr-2 text-[11px] font-medium text-[#6e6e73] xl:block">
          {isEn
            ? 'Japan Apple Store Promotions & Archives (All values in JPY ¥)'
            : activeCampaignTab === 'hatsuuri_2027'
              ? '現行直販 × 初売り実質 × 整備済品 × 中古 横断比較'
              : '開催当時の税込最小構成価格・還元実績アーカイブ'}
        </div>
      </nav>

      {/* =====================================================================
       * VIEW A: Appleの初売り 2027（現行リアルタイム比較ビュー）
       * ===================================================================== */}
      {activeCampaignTab === 'hatsuuri_2027' && (
        <>
          {/* ===== 終了後アーカイブバナー（ended フェーズ時のみ表示） ===== */}
          {salePhase === 'ended' && (
            <div className="apple-card rounded-3xl border border-black/[0.08] bg-white p-5 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f5f5f7] text-[#1d1d1f]">
                    <Archive className="h-4 w-4" />
                  </span>
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-semibold text-[#6e6e73]">
                      {t('アーカイブ表示（期間終了）', 'Ended / Archive')}
                    </div>
                    <p className="text-sm sm:text-base font-semibold leading-relaxed text-[#1d1d1f]">
                      {t(
                        '2027年のAppleの初売り（1月2日〜1月5日）は終了しました。以下は開催時の還元内容アーカイブと、現在購入できる認定整備済品・中古最安値の比較です。',
                        'Apple Japan’s New Year Sale 2027 (Jan 2–5) has ended. Below is the historical Gift Card reward archive compared against current Certified Refurbished stock and lowest used market prices.',
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('refurbished')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0077ed]"
                  >
                    <Apple className="h-3.5 w-3.5" />
                    <span>{t('認定整備済品の現在庫を見る', 'View Live Refurbished Stock')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('compare')}
                    className={secondaryActionBtnCls}
                  >
                    <Scale className="h-3.5 w-3.5" />
                    <span>{t('モデル比較へ', 'Compare Models')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ===== ヒーロー ＆ 3つの重要注意点カード ===== */}
          <section className={`${card} p-5 sm:p-7`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {salePhase === 'preview' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {t(
                          '1月2日（土）〜1月5日（火）開催 ・ 事前チェック公開中',
                          'Preview · Runs Jan 2 (Sat) – Jan 5 (Tue), 2027 JST',
                        )}
                      </span>
                    </span>
                  )}
                  {salePhase === 'active' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf2ed] px-3 py-1 text-xs font-semibold text-[#3d6b4e]">
                      <span className="h-2 w-2 rounded-full bg-[#34c759]" />
                      <span>
                        {t('1月5日（火）23:59まで開催中', 'Live Now · Through Jan 5 (Tue) 23:59 JST')}
                      </span>
                    </span>
                  )}
                  {salePhase === 'ended' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-semibold text-[#6e6e73]">
                      <span>
                        {t('2027年1月2日〜1月5日 開催実績アーカイブ', 'Ended / Archive · Jan 2–5, 2027')}
                      </span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-medium text-[#424245]">
                    <Gift className="h-3.5 w-3.5 text-[#1d1d1f]" />
                    <span>
                      {t('対象33モデル＋カタログ外4品目', '33 Eligible Models + 4 Accessories/Beats')}
                    </span>
                  </span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f]">
                  {t(
                    'Appleの初売り 2027 実質価格 vs 認定整備済品・中古最安 損得早見表',
                    'Apple Japan New Year Sale 2027 — Net Price vs Refurbished & Used Comparison',
                  )}
                </h1>
                <p className="max-w-3xl text-xs sm:text-sm leading-relaxed text-[#6e6e73]">
                  {isEn ? (
                    <>
                      Earn up to <strong className="font-semibold text-[#1d1d1f]">¥48,000</strong>{' '}
                      in Apple Gift Cards on eligible purchases, plus a{' '}
                      <strong className="font-semibold text-[#1d1d1f]">
                        Limited-Edition Daruma AirTag for the first 115,000 buyers
                      </strong>{' '}
                      of 4 eligible iPhones (iPhone Air / 17 / 16 / 17e). Compare effective New Year
                      Sale prices side-by-side against live Apple Certified Refurbished stock and
                      domestic used market lows (all prices in JPY ¥).
                    </>
                  ) : (
                    <>
                      対象製品の購入で最大 <strong className="font-semibold text-[#1d1d1f]">¥48,000分</strong> の Apple Gift Card 還元、さらに iPhone 対象4モデル（iPhone Air / 17 / 16 / 17e）は先着 <strong className="font-semibold text-[#1d1d1f]">115,000名に「だるま」デザイン限定 AirTag</strong> を進呈。Apple認定整備済品の現在庫および楽天・Yahoo!中古最安値と横並びで「本当にお得な購入ルート」を判定します。
                    </>
                  )}
                </p>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleCopyPageUrl} className={btnCls}>
                  {urlCopied ? (
                    <Check className="h-4 w-4 shrink-0 text-[#34c759]" />
                  ) : (
                    <Link2 className="h-4 w-4 shrink-0" />
                  )}
                  <span>{urlCopied ? t('コピー済', 'Copied') : t('URLをコピー', 'Copy URL')}</span>
                </button>
                <a
                  href="https://www.apple.com/jp/store"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#323236]"
                >
                  <Apple className="h-3.5 w-3.5" />
                  <span>{t('Apple Store 公式', 'Apple Store JP')}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {salePhase === 'preview' && (
              <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-[#0071e3]/25 bg-[#0071e3]/[0.05] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed text-[#1d1d1f]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#0071e3]" />
                  {isEn ? (
                    <div>
                      <strong className="font-semibold text-[#0071e3]">
                        [Important Pre-Sale Check] Rakuten Rebates stacking requires pre-entry by Jan 1, 2027 23:59 JST.
                      </strong>
                      <span className="ml-1 text-[#3a3a3c]">
                        On purchase day, check out via a <strong>web browser</strong> through Rakuten Rebates — Apple Store app checkouts are ineligible.
                      </span>
                    </div>
                  ) : (
                    <div>
                      <strong className="font-semibold text-[#0071e3]">
                        【開催前の重要チェック】楽天リーベイツ併用は 2027年1月1日（金）23:59 までの事前エントリーが必須
                      </strong>
                      <span className="ml-1 text-[#3a3a3c]">
                        また購入当日は Apple Storeアプリではなく、必ずリーベイツ経由の <strong>Webブラウザ</strong> で決済してください。
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                <div className="text-xs font-medium text-[#6e6e73]">
                  {t('開催期間（日本時間）', 'Sale Dates (JST)')}
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                  {t('2027/1/2 〜 1/5', 'Jan 2 – Jan 5, 2027')}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                  {t('4日間限定（1/5 23:59終了）', '4 days only (ends Jan 5 23:59 JST)')}
                </div>
              </div>

              <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                <div className="text-xs font-medium text-[#6e6e73]">
                  {t('最大ギフトカード還元', 'Max Apple Gift Card')}
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                  {t('¥48,000分', '¥48,000')}{' '}
                  <span className="text-xs font-semibold text-[#3d6b4e]">
                    ({t(`最大${summaryStats2027.maxRate.toFixed(1)}%`, `Up to ${summaryStats2027.maxRate.toFixed(1)}%`)})
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                  {t('MacBook Pro M5 Pro/Max 等', 'MacBook Pro M5 Pro / Max, etc.')}
                </div>
              </div>

              <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                <div className="text-xs font-medium text-[#6e6e73]">
                  {t('iPhone購入特典', 'iPhone Bonus Gift')}
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold text-[#1d1d1f]">
                  {t('限定「だるま」AirTag', 'Limited Daruma AirTag')}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                  {t('対象4機種・先着115,000名', '4 eligible models · First 115,000')}
                </div>
              </div>

              <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                <div className="text-xs font-medium text-[#6e6e73]">
                  {t('初売り実質が最安のモデル', 'Models Where Sale Wins')}
                </div>
                <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#3d6b4e]">
                  {summaryStats2027.hatsuuriCheapestCount}{' '}
                  <span className="text-xs font-semibold text-[#6e6e73]">
                    / {t(`${allRows2027.length}機種`, `${allRows2027.length} models`)}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                  {t(
                    `整備済品在庫あり: ${summaryStats2027.refurbInStockModelCount}機種`,
                    `Live Refurbished stock: ${summaryStats2027.refurbInStockModelCount} models`,
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              {NEW_YEAR_SALE_IMPORTANT_NOTES.map((note, idx) => {
                const emphasizeRebates =
                  salePhase === 'preview' && note.id === 'rakuten_rebates_pre_entry';
                return (
                  <div
                    key={note.id}
                    className={`rounded-2xl p-4 ${
                      emphasizeRebates
                        ? 'border border-[#0071e3]/25 bg-[#0071e3]/[0.04]'
                        : 'bg-[#f5f5f7]/80'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1d1d1f]">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#1d1d1f] text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <span>{dispCamp(note.title)}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#424245]">
                      {dispCamp(note.body)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ===== フィルタ ＆ 並び替えバー ===== */}
          <section className={`${card} space-y-3.5 p-4 sm:p-5`}>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
                role="tablist"
                aria-label={t('初売り対象カテゴリ絞り込み', 'Filter New Year Sale categories')}
              >
                {SALE_CATEGORY_IDS.map((catId) => {
                  const active = catFilter === catId;
                  const count = categoryCounts2027[catId] ?? 0;
                  const label = catId === 'all' ? t('すべて', 'All') : catLabel(catId);
                  return (
                    <button
                      key={catId}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCatFilter(catId)}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                        active
                          ? 'bg-[#1d1d1f] text-white'
                          : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                      }`}
                    >
                      {catId !== 'all' && (
                        <CatIcon cat={catId} className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-black/[0.06] text-[#6e6e73]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-56 sm:flex-initial">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86868b]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('機種名・チップ(M5/M6/A20)...', 'Search model or chip (M5 / M6 / A20)...')}
                    className="w-full rounded-full bg-[#f5f5f7] py-2 pl-9 pr-8 text-xs sm:text-sm text-[#1d1d1f] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t('検索語をクリア', 'Clear search')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#86868b] hover:text-[#1d1d1f]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  aria-pressed={onlyHatsuuriBest}
                  onClick={() => setOnlyHatsuuriBest((v) => !v)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                    onlyHatsuuriBest
                      ? 'bg-[#1d1d1f] text-white'
                      : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('初売り実質が最安のみ', 'Sale Wins Only')}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5ea] pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-semibold text-[#6e6e73]">{t('並び替え:', 'Sort:')}</span>
                {SALE_SORT_OPTIONS.map((opt) => {
                  const active = sortKey === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortKey(opt.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#1d1d1f] text-white'
                          : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                      }`}
                    >
                      {isEn ? opt.labelEn : opt.labelJa}
                    </button>
                  );
                })}
              </div>
              <div className="text-xs tabular-nums text-[#6e6e73]">
                {isEn ? (
                  <>
                    Showing <strong className="font-bold text-[#1d1d1f]">{filteredRows2027.length}</strong> of{' '}
                    {allRows2027.length} models
                  </>
                ) : (
                  <>
                    該当: <strong className="font-bold text-[#1d1d1f]">{filteredRows2027.length}</strong> /{' '}
                    {allRows2027.length} モデル
                  </>
                )}
              </div>
            </div>
          </section>

          {/* ===== 対象全33モデルの損得比較カード一覧 ===== */}
          {filteredRows2027.length === 0 ? (
            <div className={`${card} p-10 text-center text-sm text-[#6e6e73]`}>
              {t(
                '条件に一致する初売り対象モデルが見つかりませんでした。フィルタ条件を変更してください。',
                'No eligible New Year Sale models match your filters. Try adjusting the filter criteria.',
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredRows2027.map((row) => {
                const {
                  entry,
                  product,
                  activeSkus,
                  selectedSku,
                  appleStorePriceJpy,
                  giftCardJpy,
                  effectivePriceJpy,
                  returnRatePct,
                  refurbLiveBest,
                  refurbLiveCount,
                  usedLowestPriceJpy,
                  usedShopLabel,
                  usedUrl,
                  bestOption,
                } = row;

                const isHatsuuriBest = bestOption.route === 'new_year_sale';
                const isRefurbBest = bestOption.route === 'refurbished';
                const prodTitle = dispProdName(product.name);
                const chipRaw = product.specs.soc ?? product.specs.cpu;
                const chipLabel = chipRaw
                  ? translateSpecValueText(String(chipRaw).split(' (')[0], locale)
                  : null;
                const verdictText = formatSaleVerdictBadge(
                  bestOption,
                  Boolean(refurbLiveBest),
                  usedLowestPriceJpy != null,
                  isEn,
                );

                return (
                  <article
                    key={product.id}
                    className={`${card} flex flex-col justify-between p-5 sm:p-6 transition`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-2.5 py-1 text-xs font-semibold text-white">
                            <CatIcon cat={product.category} className="h-3.5 w-3.5 shrink-0" />
                            <span>{dispCat(product.category)}</span>
                          </span>

                          {entry.specialAirTag && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#0071e3]/10 px-2.5 py-1 text-xs font-semibold text-[#0071e3]">
                              <Gift className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                {t('だるまAirTag対象（先着11.5万名）', 'Daruma AirTag (First 115k)')}
                              </span>
                            </span>
                          )}

                          {entry.note && (
                            <span className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[11px] font-medium text-[#6e6e73]">
                              {isEn ? dispCamp(entry.note) : `※${entry.note}`}
                            </span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                            isHatsuuriBest
                              ? 'bg-[#eaf2ed] text-[#3d6b4e]'
                              : isRefurbBest
                                ? 'bg-[#0071e3]/10 text-[#0071e3]'
                                : 'bg-[#f5f5f7] text-[#424245]'
                          }`}
                        >
                          {verdictText}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
                            {prodTitle}
                          </h2>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6e6e73]">
                            <span>
                              {isEn
                                ? `Released ${product.releaseDate.slice(0, 7)}`
                                : `${product.releaseDate.slice(0, 7).replace('-', '年')}月発売`}
                            </span>
                            {chipLabel && (
                              <span>
                                {isEn ? '· ' : '・ '}{chipLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        {activeSkus.length > 1 ? (
                          <select
                            value={selectedSku.id}
                            aria-label={t(
                              `${product.name} の構成・容量を切り替え`,
                              `Select configuration for ${prodTitle}`,
                            )}
                            onChange={(e) =>
                              setSelectedSkuMap((prev) => ({
                                ...prev,
                                [product.id]: e.target.value,
                              }))
                            }
                            className={`${selectCls} !rounded-full !px-3 !py-1.5 !text-xs font-medium`}
                          >
                            {activeSkus.map((k) => (
                              <option key={k.id} value={k.id}>
                                {dispSkuLabel(k.label)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-medium text-[#6e6e73]">
                            {dispSkuLabel(selectedSku.label)}
                          </span>
                        )}
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                        <div className="rounded-2xl bg-[#f5f5f7]/75 p-3">
                          <div className="text-[11px] font-medium text-[#6e6e73]">
                            {t('現行Apple直販', 'Apple JP Retail')}
                          </div>
                          <div className="mt-1 text-sm sm:text-base font-semibold tabular-nums text-[#424245]">
                            <JpyPrice value={appleStorePriceJpy} />
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#86868b]">
                            {t('決済時の支払額', 'Paid at checkout')}
                          </div>
                        </div>

                        <div className="rounded-2xl bg-[#f5f5f7]/75 p-3">
                          <div className="text-[11px] font-medium text-[#6e6e73]">
                            {t('ギフトカード還元', 'Apple Gift Card')}
                          </div>
                          <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                            +{yen(giftCardJpy)}{t('分', '')}
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold tabular-nums text-[#3d6b4e]">
                            {t(
                              `還元率 ${returnRatePct.toFixed(1)}%（次回用）`,
                              `${returnRatePct.toFixed(1)}% back (future use)`,
                            )}
                          </div>
                        </div>

                        <div
                          className={`col-span-2 sm:col-span-1 rounded-2xl p-3 ${
                            isHatsuuriBest
                              ? 'bg-[#eaf2ed]/85 ring-1 ring-[#649274]/30'
                              : 'bg-[#f5f5f7]'
                          }`}
                        >
                          <div className="text-[11px] font-bold text-[#1d1d1f]">
                            {t('初売り実質目安', 'Effective Net Price')}
                          </div>
                          <div className="mt-1 text-base sm:text-lg font-bold tabular-nums text-[#1d1d1f]">
                            <JpyPrice value={effectivePriceJpy} />
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#6e6e73]">
                            {salePhase === 'ended'
                              ? t('開催時実質目安', 'Archived net price')
                              : t('定価 − 還元額', 'Retail − Gift Card')}
                          </div>
                        </div>

                        <div
                          className={`rounded-2xl p-3 ${
                            isRefurbBest
                              ? 'bg-[#0071e3]/[0.08] ring-1 ring-[#0071e3]/30'
                              : 'bg-[#f5f5f7]/75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-medium text-[#6e6e73]">
                              {t('認定整備済品', 'Refurbished')}
                            </span>
                            {refurbLiveBest && (
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34c759]"
                                title={t('Apple公式 在庫あり', 'In Stock at Apple JP')}
                              />
                            )}
                          </div>
                          {refurbLiveBest ? (
                            <>
                              <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                                <JpyPrice value={refurbLiveBest.refurbishedPrice} />
                              </div>
                              <a
                                href={refurbLiveBest.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#0071e3] hover:underline"
                              >
                                <span>
                                  {t(`在庫あり(${refurbLiveCount})`, `In Stock (${refurbLiveCount})`)}
                                </span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </>
                          ) : (
                            <>
                              <div className="mt-1 text-sm font-semibold text-[#86868b]">
                                {t('在庫なし', 'Out of Stock')}
                              </div>
                              <a
                                href={
                                  APPLE_REFURB_CATEGORY_URLS[product.category] ??
                                  'https://www.apple.com/jp/shop/refurbished'
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-[#6e6e73] hover:underline"
                              >
                                <span>{t('公式確認', 'Check Store')}</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </>
                          )}
                        </div>

                        <div className="rounded-2xl bg-[#f5f5f7]/75 p-3">
                          <div className="text-[11px] font-medium text-[#6e6e73]">
                            {t('中古・未使用最安', 'Used / Unused Low')}
                          </div>
                          <div className="mt-1 text-sm sm:text-base font-semibold tabular-nums text-[#1d1d1f]">
                            {usedLowestPriceJpy != null ? (
                              <JpyPrice value={usedLowestPriceJpy} />
                            ) : (
                              '—'
                            )}
                          </div>
                          <a
                            href={toMoshimoUrl(usedUrl)}
                            target="_blank"
                            rel="noopener noreferrer sponsored"
                            className="mt-0.5 inline-flex max-w-full items-center gap-0.5 truncate text-[10px] font-medium text-[#0071e3] hover:underline"
                            title={usedShopLabel}
                          >
                            <span className="truncate">{usedShopLabel}</span>
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          </a>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5ea] pt-3.5">
                      <button
                        type="button"
                        onClick={() => handleOpenInCompare(product.id, selectedSku.id, product.name)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#323236] active:scale-[0.99]"
                      >
                        <Scale className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('モデル比較で詳しく見る', 'Compare Full Specs & Prices')}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                      </button>

                      <a
                        href={appleStoreUrlForCategory(product.category)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={secondaryActionBtnCls}
                      >
                        <Apple className="h-3.5 w-3.5 shrink-0" />
                        <span>Apple Store</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* ===== 下部セクション1: カタログ外の初売り対象製品（Beats 3機種・Magic Keyboard） ===== */}
          <section className={`${card} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
                  {t(
                    'カタログ外の初売り対象製品（Beats 3機種・Magic Keyboard）',
                    'Additional Eligible Items (3 Beats Models & Magic Keyboard)',
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-[#6e6e73]">
                  {t(
                    '当サイトのスペック比較カタログ外ですが、Appleの初売り2027でギフトカード還元の対象となる純正アクセサリ・Beats製品です。',
                    'Official Apple accessories and Beats audio products outside our main comparison catalog that also qualify for Apple Gift Cards in New Year Sale 2027.',
                  )}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {UNCATALOGED_NEW_YEAR_SALE_ITEMS.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl bg-[#f5f5f7] p-4"
                >
                  <div>
                    <div className="text-[11px] font-medium text-[#6e6e73]">
                      {dispCat(item.category)}
                    </div>
                    <div className="mt-1 text-sm font-bold text-[#1d1d1f]">
                      {dispCamp(item.name)}
                    </div>
                    <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#3d6b4e]">
                      {t(
                        `+${yen(item.giftCardJpy)}分 ギフトカード還元`,
                        `+${yen(item.giftCardJpy)} Apple Gift Card`,
                      )}
                    </div>
                  </div>
                  <a
                    href={item.appleStoreUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#0071e3] hover:underline"
                  >
                    <span>{t('Apple Storeで確認', 'View on Apple Store JP')}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          </section>

          {/* ===== 下部セクション2: 間違えやすい主な初売り対象外モデル（13機種） ===== */}
          <section className={`${card} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-semibold text-[#6e6e73]">
                  <Info className="h-3.5 w-3.5" />
                  <span>{t('購入前の間違い防止ガイド', 'Pre-Purchase Exclusion Guide')}</span>
                </div>
                <h2 className="mt-1.5 text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
                  {t(
                    '間違えやすい主な初売り対象外モデル（代替のお得な購入ルート比較）',
                    'Notable Excluded Models & Alternative Buying Routes',
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-[#6e6e73]">
                  {t(
                    '以下の最新フラッグシップ機・ディスプレイ・単体AirTag等は Appleの初売り2027 のギフトカード還元対象外です。キャリア2年返却プログラム・認定整備済品・EC未使用品/中古相場との比較をおすすめします。',
                    'These flagship models, displays, and standalone AirTags are excluded from New Year Sale 2027 Gift Cards. Compare 2-year carrier return programs, Apple Certified Refurbished stock, or used/unused market prices instead.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('refurbished')}
                className={secondaryActionBtnCls}
              >
                <Apple className="h-3.5 w-3.5" />
                <span>{t('認定整備済品の一覧を見る', 'Browse Certified Refurbished')}</span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {notableExclusionCards2027.map((ex) => (
                <div
                  key={ex.productId}
                  className="flex flex-col justify-between rounded-2xl border border-black/[0.05] bg-[#f5f5f7]/75 p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6e6e73]">
                        <CatIcon cat={ex.category} className="h-3.5 w-3.5" />
                        <span>{dispCat(ex.category)}</span>
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#6e6e73]">
                        {t('初売り対象外', 'Excluded')}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-[#1d1d1f]">
                      {dispProdName(ex.name)}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums text-[#424245]">
                      {ex.applePrice != null && (
                        <span>
                          {t(`直販 ${yen(ex.applePrice)}〜`, `Retail from ${yen(ex.applePrice)}`)}
                        </span>
                      )}
                      {ex.carrierReturnBest != null && (
                        <span className="font-semibold text-[#3d6b4e]">
                          {t(
                            `2年返却 実質${yen(ex.carrierReturnBest)}〜`,
                            `2-Yr Return from ${yen(ex.carrierReturnBest)}`,
                          )}
                        </span>
                      )}
                      {ex.usedLowest != null && (
                        <span>
                          {t(`中古相場 ${yen(ex.usedLowest)}〜`, `Used from ${yen(ex.usedLowest)}`)}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-[#6e6e73]">
                      {dispCamp(ex.reason)}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenInCompare(ex.productId, ex.baseSku.id, ex.name)}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#1d1d1f] shadow-sm transition hover:bg-[#fafafa]"
                    >
                      <Scale className="h-3 w-3 text-[#0071e3]" />
                      <span>{t('キャリア・中古を比較', 'Compare Prices')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('refurbished')}
                      className="inline-flex items-center gap-1 rounded-full bg-white/70 px-3 py-1.5 text-xs font-medium text-[#424245] transition hover:bg-white"
                    >
                      <span>{t('整備済品', 'Refurbished')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* =====================================================================
       * VIEW B & C: 2026年 過去実績アーカイブ（新学期学割 2026 / 初売り 2026）
       *   ※ 開催当時の定価・学割価格・還元額のみをシンプルに表示（現在相場は混ぜない）
       * ===================================================================== */}
      {activeCampaignTab !== 'hatsuuri_2027' && (
        <>
          {/* ===== アーカイブ注記バナー ===== */}
          <div className="apple-card rounded-3xl border border-black/[0.08] bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                    activeCampaignTab === 'shingakki_2026'
                      ? 'bg-[#6D28D9]/10 text-[#6D28D9]'
                      : 'bg-[#f5f5f7] text-[#1d1d1f]'
                  }`}
                >
                  <Archive className="h-4 w-4" />
                </span>
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-semibold text-[#6e6e73]">
                      {t('過去実績アーカイブ（終了済）', 'Ended / Historical Archive')}
                    </span>
                    <span className="text-[11px] text-[#86868b]">
                      {t(
                        '※ 現在の中古相場・認定整備済品在庫・現行直販価格とは分離して当時価格のみを記録',
                        '* Preserves historical launch/promo prices only — separated from current retail, refurbished, or used prices',
                      )}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold leading-relaxed text-[#1d1d1f]">
                    {dispCamp(
                      activeCampaignTab === 'shingakki_2026'
                        ? '2026年1月29日〜4月8日開催当時の学割キャンペーン実績アーカイブ（2026年6月価格改定前の最小構成価格ベース）'
                        : '2026年1月2日〜5日開催当時の実績アーカイブ（2026年夏・秋の価格改定前の税込最小構成定価ベース）',
                    )}
                  </p>
                </div>
              </div>

              <a
                href={buildPath('/hatsuuri_2027/')}
                onClick={(e) => handleCampaignPillClick(e, 'hatsuuri_2027')}
                className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-[#0071e3] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0077ed] sm:self-center"
              >
                <Gift className="h-3.5 w-3.5" />
                <span>{t('初売り 2027 と比較する', 'Compare with New Year Sale 2027')}</span>
                <ArrowRight className="h-3 w-3" />
              </a>
            </div>
          </div>

          {/* ===== アーカイブ ヒーロー ＆ 概要カード ===== */}
          <section className={`${card} p-5 sm:p-7`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                      activeCampaignTab === 'shingakki_2026'
                        ? 'bg-[#6D28D9]/10 text-[#6D28D9]'
                        : 'bg-[#f5f5f7] text-[#424245]'
                    }`}
                  >
                    {activeCampaignTab === 'shingakki_2026' ? (
                      <>
                        <GraduationCap className="h-3.5 w-3.5" />
                        <span>
                          {t('2026年1月29日〜4月8日 開催実績', 'Archived · Jan 29 – Apr 8, 2026')}
                        </span>
                      </>
                    ) : (
                      <>
                        <Gift className="h-3.5 w-3.5" />
                        <span>
                          {t('2026年1月2日〜1月5日 開催実績', 'Archived · Jan 2 – Jan 5, 2026')}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-medium text-[#424245]">
                    {activeCampaignTab === 'shingakki_2026'
                      ? t('対象全21モデル（Mac 15・iPad 6）', '21 Eligible Models (15 Mac · 6 iPad)')
                      : t('対象全29モデル＋カタログ外5品目', '29 Eligible Models + 5 Accessories/Beats')}
                  </span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f]">
                  {activeCampaignTab === 'shingakki_2026'
                    ? t(
                        'Apple 新学期を始めよう 2026（学割キャンペーン）実績アーカイブ',
                        'Apple Japan Back to School 2026 (Education Campaign) Archive',
                      )
                    : t(
                        'Appleの初売り 2026 還元額・当時実質価格アーカイブ',
                        'Apple Japan New Year Sale 2026 — Gift Card & Historical Price Archive',
                      )}
                </h1>

                <p className="max-w-3xl text-xs sm:text-sm leading-relaxed text-[#6e6e73]">
                  {activeCampaignTab === 'shingakki_2026' ? (
                    isEn ? (
                      <>
                        Historical pricing snapshot from Apple Japan’s Spring 2026 Back to School
                        promotion, which stacked a{' '}
                        <strong className="font-semibold text-[#1d1d1f]">¥24,000</strong> Apple Gift
                        Card on eligible Macs and{' '}
                        <strong className="font-semibold text-[#1d1d1f]">¥19,000</strong> on iPad
                        Pro / Air on top of Education Store discounts — including M5 MacBook Air, M5
                        Pro/Max MacBook Pro, and M4 iPad Air added mid-campaign in March 2026.
                      </>
                    ) : (
                      <>
                        学生・教職員向けストアの学割価格からさらに Mac 対象モデルで{' '}
                        <strong className="font-semibold text-[#1d1d1f]">¥24,000分</strong>、iPad Pro /
                        Air で <strong className="font-semibold text-[#1d1d1f]">¥19,000分</strong> の Apple
                        Gift Card が還元された2026年春キャンペーンの当時価格スナップショットです。期間途中の3月に発売された M5 MacBook Air・M5 Pro/Max MacBook Pro・M4 iPad Air の追加対象分も収録しています。
                      </>
                    )
                  ) : isEn ? (
                    <>
                      Historical record of Apple Japan’s 4-day New Year Sale 2026 (Jan 2–5, 2026),
                      featuring then-current retail prices, Apple Gift Cards up to{' '}
                      <strong className="font-semibold text-[#1d1d1f]">¥38,000</strong>, and a{' '}
                      <strong className="font-semibold text-[#1d1d1f]">
                        Limited-Edition Daruma AirTag for the first 65,000 eligible iPhone buyers
                      </strong>
                      .
                    </>
                  ) : (
                    <>
                      2026年1月2日〜5日の4日間開催された「Appleの初売り 2026」の開催当時定価・Apple Gift
                      Card 還元額（最大{' '}
                      <strong className="font-semibold text-[#1d1d1f]">¥38,000分</strong>
                      ）・先着 <strong className="font-semibold text-[#1d1d1f]">65,000名 Daruma デザイン限定AirTag</strong>{' '}
                      の実績一覧です。
                    </>
                  )}
                </p>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleCopyPageUrl} className={btnCls}>
                  {urlCopied ? (
                    <Check className="h-4 w-4 shrink-0 text-[#34c759]" />
                  ) : (
                    <Link2 className="h-4 w-4 shrink-0" />
                  )}
                  <span>{urlCopied ? t('コピー済', 'Copied') : t('URLをコピー', 'Copy URL')}</span>
                </button>
              </div>
            </div>

            {/* 新学期学割 2026 対象者条件コールアウト */}
            {activeCampaignTab === 'shingakki_2026' && (
              <div className="mt-4 rounded-2xl border border-[#6D28D9]/20 bg-[#6D28D9]/[0.04] px-4 py-3 text-xs sm:text-sm leading-relaxed text-[#1d1d1f]">
                <span className="font-bold text-[#6D28D9]">{t('対象者条件：', 'Eligibility: ')}</span>
                <span className="text-[#3a3a3c]">{dispCamp(SHINGAKKI_2026_ELIGIBILITY_NOTE)}</span>
              </div>
            )}

            {/* サマリー指標（4タイル） */}
            {activeCampaignTab === 'shingakki_2026' ? (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('開催期間（2026年）', 'Campaign Dates (2026)')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                    {t('2026/1/29 〜 4/8', 'Jan 29 – Apr 8, 2026')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                    {t('3月発売の新世代も途中追加', 'March 2026 launches added mid-term')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('Mac 還元額（15機種）', 'Mac Gift Card (15 Models)')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                    {t('+¥24,000分', '+¥24,000')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                    {t('MacBook Air / Pro・iMac', 'MacBook Air / Pro · iMac')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('iPad 還元額（6機種）', 'iPad Gift Card (6 Models)')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                    {t('+¥19,000分', '+¥19,000')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                    {t('iPad Pro M5・iPad Air M3/M4', 'iPad Pro M5 · iPad Air M3 / M4')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('定価比の最大お得幅', 'Max Total Savings vs Retail')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#6D28D9]">
                    {t('最大 ', 'Up to ')}{yen(archiveSummaryStats.maxTotalSavings)}{' '}
                    <span className="text-xs font-semibold">
                      ({archiveSummaryStats.maxRate.toFixed(1)}% OFF)
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                    {t('学割値引き＋還元額の合計', 'Edu discount + Gift Card combined')}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('開催期間（2026年）', 'Sale Dates (2026)')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                    {t('2026/1/2 〜 1/5', 'Jan 2 – Jan 5, 2026')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                    {t('4日間限定（終了済）', '4 days only (Ended)')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('最大ギフトカード還元', 'Max Apple Gift Card')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                    {t('¥38,000分', '¥38,000')}{' '}
                    <span className="text-xs font-semibold text-[#3d6b4e]">
                      ({t(`最大${archiveSummaryStats.maxRate.toFixed(1)}%`, `Up to ${archiveSummaryStats.maxRate.toFixed(1)}%`)})
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">MacBook Pro M4 Pro / Max</div>
                </div>
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('iPhone購入特典', 'iPhone Bonus Gift')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold text-[#1d1d1f]">
                    {t('Daruma 限定AirTag', 'Limited Daruma AirTag')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                    {t('iPhone 16 / 16 Plus / 16e 先着6.5万名', 'iPhone 16 / 16 Plus / 16e · First 65,000')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
                  <div className="text-xs font-medium text-[#6e6e73]">
                    {t('対象ラインナップ', 'Eligible Lineup')}
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                    {t('29モデル', '29 Models')}{' '}
                    <span className="text-xs font-semibold text-[#6e6e73]">
                      {t('+ カタログ外5品目', '+ 5 Accessories/Beats')}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6e73]">
                    {t('2026年夏・秋改定前の定価基準', 'Pre-summer/autumn 2026 JPY retail prices')}
                  </div>
                </div>
              </div>
            )}

            {/* 3つの補足・注意事項 */}
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              {(activeCampaignTab === 'shingakki_2026'
                ? SHINGAKKI_2026_IMPORTANT_NOTES
                : HATSUURI_2026_IMPORTANT_NOTES
              ).map((note, idx) => (
                <div key={note.id} className="rounded-2xl bg-[#f5f5f7]/80 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1d1d1f]">
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${
                        activeCampaignTab === 'shingakki_2026' ? 'bg-[#6D28D9]' : 'bg-[#1d1d1f]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span>{dispCamp(note.title)}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#424245]">
                    {dispCamp(note.body)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* ===== アーカイブ フィルタ ＆ 並び替えバー ===== */}
          <section className={`${card} space-y-3.5 p-4 sm:p-5`}>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
                role="tablist"
                aria-label={t('対象カテゴリ絞り込み', 'Filter eligible categories')}
              >
                {(activeCampaignTab === 'shingakki_2026'
                  ? SHINGAKKI_CATEGORY_IDS
                  : SALE_CATEGORY_IDS
                ).map((catId) => {
                  const active = catFilter === catId;
                  const count = archiveCategoryCounts[catId] ?? 0;
                  const label = catId === 'all' ? t('すべて', 'All') : catLabel(catId);
                  return (
                    <button
                      key={catId}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCatFilter(catId)}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                        active
                          ? activeCampaignTab === 'shingakki_2026'
                            ? 'bg-[#6D28D9] text-white'
                            : 'bg-[#1d1d1f] text-white'
                          : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                      }`}
                    >
                      {catId !== 'all' && (
                        <CatIcon cat={catId} className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-black/[0.06] text-[#6e6e73]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-60 sm:flex-initial">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86868b]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeCampaignTab === 'shingakki_2026'
                        ? t('機種名・チップ(M4/M5)...', 'Search model or chip (M4 / M5)...')
                        : t('機種名・チップ(M4/M5/A18)...', 'Search model or chip (M4 / M5 / A18)...')
                    }
                    className="w-full rounded-full bg-[#f5f5f7] py-2 pl-9 pr-8 text-xs sm:text-sm text-[#1d1d1f] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t('検索語をクリア', 'Clear search')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#86868b] hover:text-[#1d1d1f]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 新学期学割 2026 専用：期間区分フィルタ */}
            {activeCampaignTab === 'shingakki_2026' && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#e5e5ea] pt-3">
                <span className="mr-1 text-xs font-semibold text-[#6e6e73]">
                  {t('対象期間区分:', 'Eligibility Window:')}
                </span>
                {SHINGAKKI_PERIOD_OPTIONS.map((opt) => {
                  const active = periodFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPeriodFilter(opt.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#6D28D9] text-white'
                          : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                      }`}
                    >
                      {isEn ? opt.labelEn : opt.labelJa}
                    </button>
                  );
                })}
              </div>
            )}

            {/* 並び替えピル */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5ea] pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-semibold text-[#6e6e73]">{t('並び替え:', 'Sort:')}</span>
                {(activeCampaignTab === 'shingakki_2026'
                  ? SHINGAKKI_2026_SORT_OPTIONS
                  : HATSUURI_2026_SORT_OPTIONS
                ).map((opt) => {
                  const active = archiveSortKey === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setArchiveSortKey(opt.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#1d1d1f] text-white'
                          : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                      }`}
                    >
                      {isEn ? opt.labelEn : opt.labelJa}
                    </button>
                  );
                })}
              </div>
              <div className="text-xs tabular-nums text-[#6e6e73]">
                {isEn ? (
                  <>
                    Showing{' '}
                    <strong className="font-bold text-[#1d1d1f]">{filteredArchiveRows.length}</strong> of{' '}
                    {allArchiveRows.length} models
                  </>
                ) : (
                  <>
                    該当:{' '}
                    <strong className="font-bold text-[#1d1d1f]">{filteredArchiveRows.length}</strong> /{' '}
                    {allArchiveRows.length} モデル
                  </>
                )}
              </div>
            </div>
          </section>

          {/* ===== アーカイブ実績テーブル（PC: クリーン一覧表 / モバイル: シンプルカード） ===== */}
          {filteredArchiveRows.length === 0 ? (
            <div className={`${card} p-10 text-center text-sm text-[#6e6e73]`}>
              {t(
                '条件に一致する対象モデルが見つかりませんでした。フィルタ条件を変更してください。',
                'No eligible models match your filters. Try adjusting the filter criteria.',
              )}
            </div>
          ) : (
            <section className={`${card} overflow-hidden`}>
              {/* デスクトップ向けクリーン実績テーブル */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#e5e5ea] bg-[#f5f5f7]/85 text-xs font-semibold text-[#6e6e73]">
                      <th className="py-3.5 pl-6 pr-3">
                        {t('対象モデル（最小構成）', 'Eligible Model (Base Config)')}
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        {t('開催当時の通常定価', 'Historical Retail Price')}
                      </th>
                      {activeCampaignTab === 'shingakki_2026' && (
                        <th className="px-3 py-3.5 text-right">
                          {t('当時の学生・教職員価格', 'Historical Edu Price')}
                        </th>
                      )}
                      <th className="px-3 py-3.5 text-right">
                        {t('Apple Gift Card 還元', 'Apple Gift Card')}
                      </th>
                      <th className="px-3 py-3.5 text-right">
                        {activeCampaignTab === 'shingakki_2026'
                          ? t('当時の実質目安（定価比総お得額）', 'Historical Net Price (Total Savings)')
                          : t('当時の実質目安（還元率）', 'Historical Net Price (Return %)')}
                      </th>
                      <th className="py-3.5 pl-3 pr-6 text-right">{t('スペック確認', 'Specs')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5e5ea]">
                    {filteredArchiveRows.map((row) => {
                      const { entry } = row;
                      const isShingakki = activeCampaignTab === 'shingakki_2026';
                      const prodTitle = dispProdName(row.productName);
                      const socDisp = row.socLabel
                        ? translateSpecValueText(row.socLabel, locale)
                        : null;

                      return (
                        <tr
                          key={entry.productId}
                          className="transition hover:bg-[#f5f5f7]/55"
                        >
                          <td className="py-4 pl-6 pr-3 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-2 py-0.5 text-[11px] font-semibold text-[#424245]">
                                <CatIcon cat={entry.category} className="h-3 w-3 shrink-0" />
                                <span>{dispCat(entry.category)}</span>
                              </span>

                              <span className="rounded-full bg-[#f5f5f7] px-2 py-0.5 text-[11px] font-medium text-[#6e6e73]">
                                {dispCamp(entry.baseConfigLabel)}
                              </span>

                              {isShingakki && entry.availabilityNote && (
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${periodBadgeStyle(
                                    entry.availabilityPeriod,
                                  )}`}
                                >
                                  {dispCamp(entry.availabilityNote)}
                                </span>
                              )}

                              {!isShingakki && entry.specialAirTag && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#0071e3]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0071e3]">
                                  <Gift className="h-3 w-3 shrink-0" />
                                  <span>
                                    {t('先着65,000名 Daruma AirTag', 'Daruma AirTag (First 65k)')}
                                  </span>
                                </span>
                              )}

                              {row.isCurrentlyDiscontinued && (
                                <span className="rounded-full border border-black/[0.08] bg-white px-2 py-0.5 text-[10px] font-medium text-[#86868b]">
                                  {t('現在終売', 'Discontinued')}
                                </span>
                              )}

                              {entry.note && (
                                <span className="text-[11px] text-[#6e6e73]">
                                  {isEn ? dispCamp(entry.note) : `※${entry.note}`}
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex items-baseline gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenInCompare(
                                    entry.productId,
                                    row.compareSkuId,
                                    row.productName,
                                  )
                                }
                                className="text-left text-sm sm:text-base font-bold tracking-tight text-[#1d1d1f] transition hover:text-[#0071e3] hover:underline"
                              >
                                {prodTitle}
                              </button>
                              {socDisp && (
                                <span className="text-xs text-[#86868b]">{socDisp}</span>
                              )}
                            </div>
                          </td>

                          <td className="px-3 py-4 text-right align-middle tabular-nums">
                            <div className="text-sm font-semibold text-[#424245]">
                              <JpyPrice value={entry.historicalRegularPriceJpy} />
                            </div>
                            <div className="text-[11px] text-[#86868b]">
                              {t('当時税込定価', 'Tax-incl. retail then')}
                            </div>
                          </td>

                          {isShingakki && (
                            <td className="px-3 py-4 text-right align-middle tabular-nums">
                              <div className="text-sm font-bold text-[#1d1d1f]">
                                <JpyPrice value={entry.historicalEduPriceJpy} />
                              </div>
                              <div className="text-[11px] font-semibold text-[#6D28D9]">
                                {t(
                                  `学割 ▲${yen(entry.eduDiscountJpy)}`,
                                  `Edu −${yen(entry.eduDiscountJpy)}`,
                                )}
                              </div>
                            </td>
                          )}

                          <td className="px-3 py-4 text-right align-middle tabular-nums">
                            <div className="inline-flex items-center rounded-full bg-[#eaf2ed] px-2.5 py-1 text-xs font-bold text-[#3d6b4e]">
                              +{yen(entry.giftCardJpy)}{t('分', '')}
                            </div>
                            <div className="mt-0.5 text-[10px] text-[#86868b]">Apple Gift Card</div>
                          </td>

                          <td className="px-3 py-4 text-right align-middle tabular-nums">
                            <div className="text-base font-bold text-[#1d1d1f]">
                              <JpyPrice value={entry.effectivePriceJpy} />
                            </div>
                            {isShingakki ? (
                              <div className="mt-0.5 text-[11px] font-semibold text-[#6D28D9]">
                                {t(
                                  `総お得額 ▲${yen(entry.totalSavingsFromRegularJpy)}（実質${entry.effectiveDiscountRatePct.toFixed(1)}% OFF）`,
                                  `Total savings −${yen(entry.totalSavingsFromRegularJpy)} (${entry.effectiveDiscountRatePct.toFixed(1)}% OFF)`,
                                )}
                              </div>
                            ) : (
                              <div className="mt-0.5 text-[11px] font-semibold text-[#3d6b4e]">
                                {t(
                                  `還元率 ${entry.returnRatePct.toFixed(1)}%`,
                                  `${entry.returnRatePct.toFixed(1)}% back`,
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-4 pl-3 pr-6 text-right align-middle">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenInCompare(
                                  entry.productId,
                                  row.compareSkuId,
                                  row.productName,
                                )
                              }
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#f5f5f7] px-3 py-1.5 text-xs font-semibold text-[#1d1d1f] transition hover:bg-[#e8e8ed]"
                            >
                              <Scale className="h-3.5 w-3.5 text-[#0071e3]" />
                              <span>{t('スペック', 'Specs')}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* モバイル向けシンプルカードリスト（横スクロールゼロ） */}
              <div className="divide-y divide-[#e5e5ea] md:hidden">
                {filteredArchiveRows.map((row) => {
                  const { entry } = row;
                  const isShingakki = activeCampaignTab === 'shingakki_2026';
                  const prodTitle = dispProdName(row.productName);

                  return (
                    <article key={entry.productId} className="p-4 space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-2 py-0.5 text-[11px] font-semibold text-white">
                            <CatIcon cat={entry.category} className="h-3 w-3 shrink-0" />
                            <span>{dispCat(entry.category)}</span>
                          </span>
                          <span className="rounded-full bg-[#f5f5f7] px-2 py-0.5 text-[11px] font-medium text-[#6e6e73]">
                            {dispCamp(entry.baseConfigLabel)}
                          </span>
                          {isShingakki && entry.availabilityNote && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${periodBadgeStyle(
                                entry.availabilityPeriod,
                              )}`}
                            >
                              {dispCamp(entry.availabilityNote)}
                            </span>
                          )}
                          {!isShingakki && entry.specialAirTag && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#0071e3]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0071e3]">
                              <Gift className="h-3 w-3 shrink-0" />
                              <span>
                                {t('先着65,000名 Daruma AirTag', 'Daruma AirTag (First 65k)')}
                              </span>
                            </span>
                          )}
                          {row.isCurrentlyDiscontinued && (
                            <span className="rounded-full border border-black/[0.08] bg-white px-2 py-0.5 text-[10px] font-medium text-[#86868b]">
                              {t('現在終売', 'Discontinued')}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenInCompare(
                                entry.productId,
                                row.compareSkuId,
                                row.productName,
                              )
                            }
                            className="text-left text-sm font-bold tracking-tight text-[#1d1d1f] hover:text-[#0071e3]"
                          >
                            {prodTitle}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenInCompare(
                                entry.productId,
                                row.compareSkuId,
                                row.productName,
                              )
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[11px] font-semibold text-[#1d1d1f]"
                          >
                            <Scale className="h-3 w-3 text-[#0071e3]" />
                            <span>{t('スペック', 'Specs')}</span>
                          </button>
                        </div>

                        {entry.note && (
                          <div className="text-[11px] text-[#6e6e73]">
                            {isEn ? dispCamp(entry.note) : `※${entry.note}`}
                          </div>
                        )}
                      </div>

                      {isShingakki ? (
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-2xl bg-[#f5f5f7]/80 p-2.5">
                            <div className="text-[10px] font-medium text-[#6e6e73]">
                              {t('当時通常定価', 'Retail Then')}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold tabular-nums text-[#424245]">
                              <JpyPrice value={entry.historicalRegularPriceJpy} />
                            </div>
                          </div>
                          <div className="rounded-2xl bg-[#f5f5f7]/80 p-2.5">
                            <div className="text-[10px] font-medium text-[#6e6e73]">
                              {t(
                                `当時学割価格（▲${yen(entry.eduDiscountJpy)}）`,
                                `Edu Price (−${yen(entry.eduDiscountJpy)})`,
                              )}
                            </div>
                            <div className="mt-0.5 text-xs font-bold tabular-nums text-[#1d1d1f]">
                              <JpyPrice value={entry.historicalEduPriceJpy} />
                            </div>
                          </div>
                          <div className="rounded-2xl bg-[#f5f5f7]/80 p-2.5">
                            <div className="text-[10px] font-medium text-[#6e6e73]">
                              {t('Apple Gift Card 還元', 'Apple Gift Card')}
                            </div>
                            <div className="mt-0.5 text-xs font-bold tabular-nums text-[#3d6b4e]">
                              +{yen(entry.giftCardJpy)}{t('分', '')}
                            </div>
                          </div>
                          <div className="rounded-2xl bg-[#6D28D9]/[0.07] p-2.5 ring-1 ring-[#6D28D9]/20">
                            <div className="text-[10px] font-bold text-[#6D28D9]">
                              {t(
                                `当時実質目安（${entry.effectiveDiscountRatePct.toFixed(1)}% OFF）`,
                                `Net Price (${entry.effectiveDiscountRatePct.toFixed(1)}% OFF)`,
                              )}
                            </div>
                            <div className="mt-0.5 text-sm font-bold tabular-nums text-[#1d1d1f]">
                              <JpyPrice value={entry.effectivePriceJpy} />
                            </div>
                            <div className="text-[10px] font-medium tabular-nums text-[#6D28D9]">
                              {t(
                                `総お得額 ▲${yen(entry.totalSavingsFromRegularJpy)}`,
                                `Total savings −${yen(entry.totalSavingsFromRegularJpy)}`,
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded-2xl bg-[#f5f5f7]/80 p-2.5">
                            <div className="text-[10px] font-medium text-[#6e6e73]">
                              {t('当時通常定価', 'Retail Then')}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold tabular-nums text-[#424245]">
                              <JpyPrice value={entry.historicalRegularPriceJpy} />
                            </div>
                          </div>
                          <div className="rounded-2xl bg-[#f5f5f7]/80 p-2.5">
                            <div className="text-[10px] font-medium text-[#6e6e73]">
                              {t('還元額', 'Gift Card')}
                            </div>
                            <div className="mt-0.5 text-xs font-bold tabular-nums text-[#3d6b4e]">
                              +{yen(entry.giftCardJpy)}{t('分', '')}
                            </div>
                            <div className="text-[10px] font-semibold tabular-nums text-[#3d6b4e]">
                              {entry.returnRatePct.toFixed(1)}%
                            </div>
                          </div>
                          <div className="rounded-2xl bg-[#eaf2ed]/85 p-2.5 ring-1 ring-[#649274]/25">
                            <div className="text-[10px] font-bold text-[#1d1d1f]">
                              {t('当時実質目安', 'Net Price Then')}
                            </div>
                            <div className="mt-0.5 text-sm font-bold tabular-nums text-[#1d1d1f]">
                              <JpyPrice value={entry.effectivePriceJpy} />
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* ===== 初売り 2026 のみ：カタログ外対象5品目 ===== */}
          {activeCampaignTab === 'hatsuuri_2026' && (
            <section className={`${card} p-5 sm:p-6`}>
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
                  {t(
                    'カタログ外の初売り2026対象製品（Beats 4機種・Magic Keyboard）',
                    'Additional Eligible Items in 2026 (4 Beats Models & Magic Keyboard)',
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-[#6e6e73]">
                  {t(
                    '比較カタログ外で 2026年のAppleの初売りにて Apple Gift Card 還元の対象となった Beats 製品・iPad用キーボードの記録です。',
                    'Historical record of Beats audio products and iPad keyboards outside our main catalog that qualified for Apple Gift Cards in New Year Sale 2026.',
                  )}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {UNCATALOGED_HATSUURI_2026_ITEMS.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl bg-[#f5f5f7] p-4"
                  >
                    <div>
                      <div className="text-[11px] font-medium text-[#6e6e73]">
                        {dispCat(item.category)}
                      </div>
                      <div className="mt-1 text-sm font-bold text-[#1d1d1f]">
                        {dispCamp(item.name)}
                      </div>
                    </div>
                    <div className="mt-3">
                      <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#3d6b4e]">
                        {t(`+${yen(item.giftCardJpy)}分 還元`, `+${yen(item.giftCardJpy)} Gift Card`)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ===== 主な対象外モデル記録 ===== */}
          <section className={`${card} p-5 sm:p-6`}>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-semibold text-[#6e6e73]">
                <Info className="h-3.5 w-3.5" />
                <span>{t('開催当時の対象外ラインナップ記録', 'Historical Exclusion Record')}</span>
              </div>
              <h2 className="mt-1.5 text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
                {activeCampaignTab === 'shingakki_2026'
                  ? t(
                      '新学期を始めよう 2026 の主なギフトカード還元対象外モデル',
                      'Notable Models Excluded from Back to School 2026 Gift Cards',
                    )
                  : t(
                      'Appleの初売り 2026 の主な還元対象外モデル',
                      'Notable Models Excluded from New Year Sale 2026',
                    )}
              </h2>
              <p className="mt-0.5 text-xs text-[#6e6e73]">
                {activeCampaignTab === 'shingakki_2026'
                  ? t(
                      'Mac mini・Mac Studio・MacBook Neo・無印iPad・iPad mini は通年の学生・教職員価格（本体割引）は利用可能でしたが、新学期キャンペーンの Apple Gift Card 還元は対象外でした。',
                      'Mac mini, Mac Studio, MacBook Neo, standard iPad, and iPad mini qualified for year-round Education Store discounts, but were excluded from the Back to School Apple Gift Card.',
                    )
                  : t(
                      '2026年1月開催時点で発売直後だった iPhone 17 シリーズ・iPhone Air や Apple Watch Ultra 3 等は還元対象外でした。',
                      'Newly launched models as of January 2026 — including the iPhone 17 lineup, iPhone Air, and Apple Watch Ultra 3 — were excluded from Gift Card rewards.',
                    )}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {archiveExclusions.map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-col justify-between rounded-2xl border border-black/[0.05] bg-[#f5f5f7]/75 p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6e6e73]">
                        {ex.productId && <CatIcon cat={ex.category} className="h-3.5 w-3.5" />}
                        <span>{dispCat(ex.category)}</span>
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#6e6e73]">
                        {t('還元対象外', 'Excluded')}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-[#1d1d1f]">
                        {ex.productId ? dispProdName(ex.name) : dispCamp(ex.name)}
                      </span>
                      {ex.isCurrentlyDiscontinued && (
                        <span className="rounded-full border border-black/[0.08] bg-white px-1.5 py-0.5 text-[10px] text-[#86868b]">
                          {t('現在終売', 'Discontinued')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#6e6e73]">
                      {dispCamp(ex.reason)}
                    </p>
                  </div>

                  {ex.productId && (
                    <div className="mt-3 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenInCompare(ex.productId!, ex.compareSkuId, ex.name)
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#1d1d1f] shadow-sm transition hover:bg-[#fafafa]"
                      >
                        <Scale className="h-3 w-3 text-[#0071e3]" />
                        <span>{t('モデル比較でスペックを見る', 'View Specs in Compare')}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
});

export default NewYearSaleView;

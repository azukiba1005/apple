import React, { useEffect, useMemo, useState } from 'react';
import {
  Apple,
  ExternalLink,
  Scale,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  card,
  CatIcon,
  hasPrice,
  isProductDiscontinued,
  lastOf,
  pricedSkus,
  round1,
  secondaryActionBtnCls,
  SectionTitle,
  type Product,
  type Sel,
  type Sku,
  type Tab,
} from '../App';
import { estimateUsedMarketData } from '../usedPrice';
import { toMoshimoUrl } from '../utils/moshimo';
import {
  formatSignedStoreMoney,
  formatStoreMoney,
  translateProductNameText,
  translateRefurbTitleText,
  translateSkuLabelText,
  translateSpecValueText,
  useStore,
  type StoreLocale,
} from '../utils/storeContext';

// Apple公式認定整備済品データは日本ストア（JPY）在庫データのため、英語モード時も円表記を固定
const yen = (n: number | null | undefined) => formatStoreMoney(n, 'JPY');
const signedYen = (n: number) => formatSignedStoreMoney(n, 'JPY');
const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff]/;

function translateUsedShopName(
  raw: string | undefined,
  locale: StoreLocale,
  platform?: 'rakuten' | 'yahoo',
): string {
  if (!raw) return locale === 'en' ? 'Used Market Low' : '中古最安';
  if (locale !== 'en') return raw;
  const trimmed = raw.trim();
  const exact: Record<string, string> = {
    'Yahoo!ショッピング 最安相場': 'Yahoo! Shopping Est. Low',
    '楽天市場 最安相場': 'Rakuten Est. Low',
    'Yahoo!ショッピング（じゃんぱら・イオシス・ソフマップ等）最安相場': 'Yahoo! Shopping Est. Low',
    '楽天市場（イオシス・じゃんぱら・ゲオ等）最安相場': 'Rakuten Est. Low',
    '参考推定相場': 'Est. Used Market',
    'Yahoo!最安': 'Yahoo! Low',
    '楽天最安': 'Rakuten Low',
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

  let out = trimmed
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
    .replace(/お宝市番館/g, 'Otakara Ichibankan')
    .replace(/パソコンショップドーム/g, 'PC Shop Dome')
    .replace(/中古専門/g, ' Used')
    .replace(/楽天市場店/g, ' (Rakuten)')
    .replace(/ヤフー店|Yahoo!店/g, ' (Yahoo!)')
    .replace(/Yahoo!ショッピング/g, 'Yahoo! Shopping')
    .replace(/楽天市場/g, 'Rakuten')
    .replace(/最安相場/g, 'Est. Low')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (CJK_RE.test(out)) {
    return platform === 'yahoo' ? 'Yahoo! Shopping JP Seller' : 'Rakuten JP Seller';
  }
  return out;
}

export type RefurbStockStatus = 'Live' | 'Reference';
export type RefurbCategoryFilter =
  | 'all'
  | 'Mac'
  | 'iPad'
  | 'iPhone'
  | 'Apple Watch'
  | 'Vision'
  | 'AirPods'
  | 'TV & Home'
  | 'アクセサリ';
export type RefurbSortKey = 'price-asc' | 'discount-desc' | 'used-gap-asc';

export interface RefurbishedSpecs {
  soc?: string;
  cpu?: string;
  gpu?: string;
  ram?: string;
  weight?: string;
  releaseYear?: number;
  releaseDate?: string;
  display?: string;
  battery?: string;
  ports?: string;
  os?: string;
}

export interface RefurbishedItem {
  id: string;
  title: string;
  category: string;
  productId: string;
  productName: string;
  skuId: string;
  skuLabel: string;
  storage: string;
  connectivity: string;
  refurbishedPrice: number;
  originalNewPrice: number;
  isOriginalDiscontinued?: boolean;
  discountAmount: number;
  discountPercent: number;
  usedLowestPrice: number | null;
  usedShopName: string;
  usedUrl: string;
  usedPlatform?: 'rakuten' | 'yahoo';
  usedIsEstimated?: boolean;
  rakutenUsedPrice?: number | null;
  rakutenUsedUrl?: string;
  yahooUsedPrice?: number | null;
  yahooUsedUrl?: string;
  priceGapVsUsed: number | null;
  url: string;
  isLiveStock?: boolean;
  stockStatus: RefurbStockStatus;
  stockLabel: string;
  source?: string;
  publishedAt?: string;
  specs: RefurbishedSpecs;
}

export interface RefurbishedDataset {
  schemaVersion: 1;
  updatedAt: string;
  sources?: {
    refurbTrackerRss?: 'live' | 'fallback';
    appleOfficialWeb?: 'live' | 'fallback';
    liveCount?: number;
    referenceCount?: number;
    totalCount?: number;
  };
  items: RefurbishedItem[];
}

export const APPLE_REFURB_CATEGORY_URLS: Record<string, string> = {
  Mac: 'https://www.apple.com/jp/shop/refurbished/mac',
  iPad: 'https://www.apple.com/jp/shop/refurbished/ipad',
  iPhone: 'https://www.apple.com/jp/shop/refurbished/iphone',
  'Apple Watch': 'https://www.apple.com/jp/shop/refurbished/watch',
  Vision: 'https://www.apple.com/jp/shop/refurbished',
  AirPods: 'https://www.apple.com/jp/shop/refurbished/airpods',
  'TV & Home': 'https://www.apple.com/jp/shop/refurbished/appletv',
  'アクセサリ': 'https://www.apple.com/jp/shop/refurbished/accessories',
};

export function isItemLiveStock(item: RefurbishedItem): boolean {
  if (typeof item.isLiveStock === 'boolean') return item.isLiveStock;
  return item.stockStatus === 'Live';
}

function calcClientRefurbPrice(newPrice: number): number {
  if (!Number.isFinite(newPrice) || newPrice <= 0) return 0;
  const raw = newPrice * 0.85;
  if (newPrice >= 100000) {
    return Math.round(raw / 1000) * 1000 - 200;
  }
  return Math.round(raw / 100) * 100;
}

/**
 * 参考推定データ（isLiveStock: false）として適切かどうかを判定する。
 * 発売から6ヶ月未満の最新モデルや超高額BTO構成（Mac Studio Ultra/Max等）を除外し、
 * 実際に整備済品として流通実績がある定番モデルの標準構成のみに厳選する。
 */
function isEligibleClientReferenceSku(p: Product, sku: Sku): boolean {
  const relStr = String(p.releaseDate ?? '').trim();
  if (!relStr || relStr < '2022-01-01') return false;
  const relMs = Date.parse(relStr);
  if (!Number.isFinite(relMs)) return false;
  const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;
  if (Date.now() - relMs < SIX_MONTHS_MS) return false;

  const combinedText = `${p.name} ${p.id} ${p.specs.soc ?? ''} ${p.specs.cpu ?? ''}`.normalize('NFKC');
  if (
    /\b(M6|M5\s*(?:Pro|Max|Ultra)|A20|iPhone\s*(?:17|18|Duo|Air)|Series\s*(?:11|12)|SE\s*3|AirPods\s*(?:Pro\s*3|5|Max\s*2)|PROLED|MacBook\s*Neo)\b/i.test(
      combinedText,
    )
  ) {
    return false;
  }
  if (/Mac\s*Studio|Mac\s*Pro/i.test(p.name) || /\bM[1-6]\s*(?:Ultra|Max)\b/i.test(combinedText)) {
    return false;
  }

  const skuLabel = `${sku.label || ''} ${sku.storage || ''}`.normalize('NFKC');
  const macRamMatch = skuLabel.match(/\b(\d{1,3})\s*GB\s*[/／]/i);
  const specRamMatch = String(p.specs.ram || '').match(/(\d{1,3})\s*GB/i);
  const ramGb = macRamMatch
    ? parseInt(macRamMatch[1], 10)
    : specRamMatch
      ? parseInt(specRamMatch[1], 10)
      : 0;
  if (ramGb >= 36) return false;
  if (/\b([248])\s*TB\b/i.test(skuLabel)) return false;

  const dbNewPrice =
    sku.carriers.apple?.currentPrice ??
    (sku.priceHistory.length ? lastOf(sku.priceHistory).appleStorePrice : 0);
  if (!dbNewPrice || dbNewPrice <= 0 || dbNewPrice >= 900000) return false;
  if (p.category === 'Mac' && dbNewPrice >= 350000) return false;

  return true;
}

/**
 * `./refurbished.json` ロード前やオフライン時でも即座に表示できるよう、
 * 現在の `products` カタログの定番モデル（発売6ヶ月以上＆標準構成のみ）から名寄せ済みの整備済相場リストを自動構築する
 */
export function buildClientFallbackRefurbishedItems(
  products: Product[],
  locale: StoreLocale = 'ja',
): RefurbishedItem[] {
  const isEn = locale === 'en';
  const targetProducts = products.filter(
    (p) =>
      hasPrice(p) &&
      ['Mac', 'iPad', 'iPhone', 'Apple Watch', 'Vision', 'AirPods', 'TV & Home', 'アクセサリ'].includes(
        p.category,
      ),
  );

  const items: RefurbishedItem[] = [];
  for (const p of targetProducts) {
    const skus = pricedSkus(p)
      .filter((sku) => isEligibleClientReferenceSku(p, sku))
      .slice(0, 1);
    for (const sku of skus) {
      const dbNewPrice =
        sku.carriers.apple?.currentPrice ??
        (sku.priceHistory.length ? lastOf(sku.priceHistory).appleStorePrice : 0);
      if (!dbNewPrice || dbNewPrice <= 0) continue;

      const refurbishedPrice = calcClientRefurbPrice(dbNewPrice);
      const discountAmount = Math.max(0, dbNewPrice - refurbishedPrice);
      const discountPercent = round1((discountAmount / dbNewPrice) * 100);

      const usedInfo = estimateUsedMarketData(p, sku);
      const up = usedInfo.usedPricing;
      const usedLowestPrice = up.lowestPrice > 0 ? up.lowestPrice : null;
      const isYahoo = up.lowestPlatform === 'yahoo';
      const bestOffer = isYahoo ? (up.yahoo ?? up.rakuten) : (up.rakuten ?? up.yahoo);
      const usedIsEstimated = Boolean(usedInfo.isEstimated || up.isEstimated || !bestOffer?.shopName);
      const rawShopName =
        bestOffer?.shopName && bestOffer.shopName.trim()
          ? bestOffer.shopName.trim()
          : isYahoo
            ? 'Yahoo!ショッピング 最安相場'
            : '楽天市場 最安相場';
      const usedShopName = translateUsedShopName(rawShopName, locale, isYahoo ? 'yahoo' : 'rakuten');
      const usedUrl =
        bestOffer?.url ||
        (isYahoo ? usedInfo.yahooSearchUrl : usedInfo.rakutenSearchUrl);
      const priceGapVsUsed =
        usedLowestPrice != null ? refurbishedPrice - usedLowestPrice : null;
      const releaseYear = parseInt(String(p.releaseDate ?? '').slice(0, 4), 10) || 2024;
      const prodNameOut = translateProductNameText(p.name, locale);
      const skuLabelOut = translateSkuLabelText(sku.label, locale);

      items.push({
        id: `refurb-${p.id}-${sku.id}`,
        title: isEn
          ? `${prodNameOut} ${skuLabelOut} [Certified Refurbished]`
          : `${p.name} ${sku.label} [整備済製品]`,
        category: p.category,
        productId: p.id,
        productName: prodNameOut,
        skuId: sku.id,
        skuLabel: skuLabelOut,
        storage: translateSkuLabelText(sku.storage || sku.label, locale),
        connectivity: translateSpecValueText(sku.connectivity, locale),
        refurbishedPrice,
        originalNewPrice: dbNewPrice,
        isOriginalDiscontinued: isProductDiscontinued(p, sku),
        discountAmount,
        discountPercent,
        usedLowestPrice,
        usedShopName,
        usedUrl,
        usedPlatform: isYahoo ? 'yahoo' : 'rakuten',
        usedIsEstimated,
        rakutenUsedPrice: up.rakuten?.price ?? null,
        rakutenUsedUrl: up.rakuten?.url ?? usedInfo.rakutenSearchUrl,
        yahooUsedPrice: up.yahoo?.price ?? null,
        yahooUsedUrl: up.yahoo?.url ?? usedInfo.yahooSearchUrl,
        priceGapVsUsed,
        url: APPLE_REFURB_CATEGORY_URLS[p.category] ?? 'https://www.apple.com/jp/shop/refurbished',
        isLiveStock: false,
        stockStatus: 'Reference',
        stockLabel: isEn ? 'Reference Refurbished Price (Out of Stock)' : '参考整備済相場（在庫なし）',
        source: 'catalog_reference',
        specs: {
          soc: p.specs.soc ? translateSpecValueText(p.specs.soc, locale) : undefined,
          cpu: p.specs.cpu ? translateSpecValueText(p.specs.cpu, locale) : undefined,
          gpu: p.specs.gpu ? translateSpecValueText(p.specs.gpu, locale) : undefined,
          ram: p.specs.ram ? translateSpecValueText(p.specs.ram, locale) : undefined,
          weight: p.specs.weight ? translateSpecValueText(p.specs.weight, locale) : undefined,
          releaseYear,
          releaseDate: p.releaseDate,
          display: p.specs.display ? translateSpecValueText(p.specs.display, locale) : undefined,
          battery: p.specs.battery ? translateSpecValueText(p.specs.battery, locale) : undefined,
          ports: p.specs.ports ? translateSpecValueText(p.specs.ports, locale) : undefined,
          os: p.specs.os ? translateSpecValueText(p.specs.os, locale) : undefined,
        },
      });
    }
  }
  return items;
}

export interface RefurbishedViewProps {
  products: Product[];
  refurbDataset: RefurbishedDataset | null;
  sels: Sel[];
  setSels: (s: Sel[]) => void;
  setTab: (t: Tab) => void;
  toast: (m: string) => void;
}

export const RefurbishedView = React.memo(function RefurbishedView({
  products,
  refurbDataset,
  sels,
  setSels,
  setTab,
  toast,
}: RefurbishedViewProps) {
  const { locale, isEdu, t, catLabel } = useStore();
  const isEn = locale === 'en';
  const [catFilter, setCatFilter] = useState<RefurbCategoryFilter>('all');
  const [sortKey, setSortKey] = useState<RefurbSortKey>('price-asc');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyBargainVsUsed, setOnlyBargainVsUsed] = useState(false);
  // デフォルトは「現在Apple公式に実在庫がある商品（isLiveStock: true）のみ」を表示
  const [showReferenceItems, setShowReferenceItems] = useState(false);

  // タブを開いた時に /api/refurbished（Apple公式 REFURB_GRID_BOOTSTRAP → Refurb Tracker RSS、エッジキャッシュ15分）から
  // リアルタイムの実在庫を取得。失敗時のみビルド時生成の ./refurbished.json にフォールバックする
  const [liveDataset, setLiveDataset] = useState<RefurbishedDataset | null>(null);
  const [liveStatus, setLiveStatus] = useState<'loading' | 'live' | 'fallback'>('loading');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/refurbished');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as RefurbishedDataset;
        if (!Array.isArray(data?.items) || data.items.length === 0) throw new Error('empty');
        if (!cancelled) {
          setLiveDataset(data);
          setLiveStatus('live');
        }
      } catch {
        if (!cancelled) setLiveStatus('fallback');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // リアル在庫データを使用し、最新の products 情報（モデル・SKU）と名寄せ・同期補完する。
  // 推定データ（参考整備済相場）は「参考相場も表示」をONにした時のみ補完する
  const allItems = useMemo<RefurbishedItem[]>(() => {
    const dataset = liveDataset ?? refurbDataset;
    const baseItems =
      dataset?.items && dataset.items.length > 0
        ? dataset.items
        : showReferenceItems
          ? buildClientFallbackRefurbishedItems(products, locale)
          : [];

    return baseItems.map((it) => {
      const live = isItemLiveStock(it);
      const matchedProd = products.find((p) => p.id === it.productId);
      const matchedSku = matchedProd?.skus.find((s) => s.id === it.skuId) ?? matchedProd?.skus[0];
      if (!matchedProd || !matchedSku) {
        return {
          ...it,
          isLiveStock: live,
          stockStatus: live ? 'Live' : 'Reference',
        };
      }

      const usedInfo = estimateUsedMarketData(matchedProd, matchedSku);
      const up = usedInfo.usedPricing;
      const usedLowestPrice =
        it.usedLowestPrice != null && it.usedLowestPrice > 0
          ? it.usedLowestPrice
          : up.lowestPrice > 0
            ? up.lowestPrice
            : null;
      const priceGapVsUsed =
        usedLowestPrice != null ? it.refurbishedPrice - usedLowestPrice : it.priceGapVsUsed;

      return {
        ...it,
        isLiveStock: live,
        stockStatus: live ? 'Live' : 'Reference',
        isOriginalDiscontinued:
          it.isOriginalDiscontinued ?? isProductDiscontinued(matchedProd, matchedSku),
        usedLowestPrice,
        priceGapVsUsed,
        specs: {
          soc: it.specs?.soc ?? matchedProd.specs.soc,
          cpu: it.specs?.cpu ?? matchedProd.specs.cpu,
          gpu: it.specs?.gpu ?? matchedProd.specs.gpu,
          ram: it.specs?.ram ?? matchedProd.specs.ram,
          weight: it.specs?.weight ?? matchedProd.specs.weight,
          releaseYear:
            it.specs?.releaseYear ??
            (parseInt(String(matchedProd.releaseDate ?? '').slice(0, 4), 10) || undefined),
          releaseDate: it.specs?.releaseDate ?? matchedProd.releaseDate,
          display: it.specs?.display ?? matchedProd.specs.display,
          battery: it.specs?.battery ?? matchedProd.specs.battery,
          ports: it.specs?.ports ?? matchedProd.specs.ports,
          os: it.specs?.os ?? matchedProd.specs.os,
        },
      };
    });
  }, [liveDataset, refurbDataset, products, showReferenceItems, locale]);

  // 表示対象プール（デフォルトは isLiveStock === true の実在庫のみ、トグルON時のみ参考相場も合算）
  const activePool = useMemo(() => {
    return showReferenceItems ? allItems : allItems.filter((it) => isItemLiveStock(it));
  }, [allItems, showReferenceItems]);

  // カテゴリ別件数（現在のトグル状態に応じた件数）
  const categoryCounts = useMemo(() => {
    const counts: Record<RefurbCategoryFilter, number> = {
      all: activePool.length,
      Mac: 0,
      iPad: 0,
      iPhone: 0,
      'Apple Watch': 0,
      Vision: 0,
      AirPods: 0,
      'TV & Home': 0,
      'アクセサリ': 0,
    };
    for (const it of activePool) {
      if (it.category in counts) {
        counts[it.category as RefurbCategoryFilter]++;
      }
    }
    return counts;
  }, [activePool]);

  // 絞り込み＆ソート後のリスト
  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().normalize('NFKC').toLowerCase();
    const filtered = activePool.filter((it) => {
      if (catFilter !== 'all' && it.category !== catFilter) return false;
      if (onlyBargainVsUsed && (it.priceGapVsUsed == null || it.priceGapVsUsed > 15000)) {
        return false;
      }
      if (q) {
        const hay = [
          it.title,
          it.productName,
          it.skuLabel,
          it.specs.soc,
          it.specs.cpu,
          it.specs.gpu,
          it.specs.ram,
          isEn ? translateRefurbTitleText(it.title, 'en') : '',
          isEn ? translateProductNameText(it.productName, 'en') : '',
          isEn ? translateSkuLabelText(it.skuLabel, 'en') : '',
          isEn ? catLabel(it.category) : '',
        ]
          .filter(Boolean)
          .join(' ')
          .normalize('NFKC')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === 'price-asc') {
        return a.refurbishedPrice - b.refurbishedPrice || b.discountAmount - a.discountAmount;
      }
      if (sortKey === 'discount-desc') {
        return b.discountAmount - a.discountAmount || b.discountPercent - a.discountPercent;
      }
      // 'used-gap-asc': 中古相場との差額が小さい順
      const gapA = a.priceGapVsUsed ?? Number.POSITIVE_INFINITY;
      const gapB = b.priceGapVsUsed ?? Number.POSITIVE_INFINITY;
      return gapA - gapB || a.refurbishedPrice - b.refurbishedPrice;
    });
  }, [activePool, catFilter, onlyBargainVsUsed, searchQuery, sortKey, isEn, catLabel]);

  const stats = useMemo(() => {
    const liveCount = allItems.filter((i) => isItemLiveStock(i)).length;
    const refCount = allItems.length - liveCount;
    const under15kCount = activePool.filter(
      (i) => i.priceGapVsUsed != null && i.priceGapVsUsed <= 15000,
    ).length;
    const maxDiscount = activePool.reduce((m, i) => Math.max(m, i.discountAmount), 0);
    return { liveCount, refCount, under15kCount, maxDiscount };
  }, [allItems, activePool]);

  const handleAddToCompare = (item: RefurbishedItem) => {
    const dispItemProd = translateProductNameText(item.productName, locale);
    const dispItemSku = translateSkuLabelText(item.skuLabel, locale);
    const existsProd = products.find((p) => p.id === item.productId);
    if (!existsProd) {
      toast(
        t(
          `${item.productName} のマスターデータが見つかりません`,
          `Catalog entry not found for ${dispItemProd}`,
        ),
      );
      return;
    }
    const dispExistsName = translateProductNameText(existsProd.name, locale);
    const targetSid =
      existsProd.skus.find((s) => s.id === item.skuId)?.id ?? existsProd.skus[0]?.id ?? item.skuId;
    const alreadyInSels = sels.some((s) => s.pid === existsProd.id);
    if (alreadyInSels) {
      setSels(sels.map((s) => (s.pid === existsProd.id ? { pid: existsProd.id, sid: targetSid } : s)));
      toast(
        t(
          `${existsProd.name} (${item.skuLabel}) の比較SKUを更新しました`,
          `Updated comparison SKU to ${dispExistsName} (${dispItemSku})`,
        ),
      );
    } else {
      setSels([...sels, { pid: existsProd.id, sid: targetSid }]);
      toast(
        t(
          `${existsProd.name} (${item.skuLabel}) をメイン比較表に追加しました`,
          `Added ${dispExistsName} (${dispItemSku}) to Compare`,
        ),
      );
    }
  };

  const categoryTabs: { id: RefurbCategoryFilter; label: string }[] = (
    isEdu
      ? (['all', 'Mac', 'iPad', 'Apple Watch', 'アクセサリ'] as RefurbCategoryFilter[])
      : (['all', 'Mac', 'iPad', 'iPhone', 'Apple Watch', 'Vision', 'AirPods', 'TV & Home', 'アクセサリ'] as RefurbCategoryFilter[])
  ).map((id) => ({
    id,
    label: id === 'all' ? t('すべて', 'All') : id === 'Apple Watch' ? 'Watch' : catLabel(id),
  }));

  const sortOptions: { id: RefurbSortKey; label: string }[] = [
    { id: 'price-asc', label: t('価格が安い順', 'Lowest Price') },
    { id: 'discount-desc', label: t('新品からの割引額が大きい順', 'Biggest Discount') },
    { id: 'used-gap-asc', label: t('中古相場との差額が小さい順', 'Closest to Used Price') },
  ];

  const liveStatusTextEn =
    liveStatus === 'loading'
      ? 'Fetching live stock…'
      : liveStatus === 'live'
        ? 'Live feed'
        : 'Cached snapshot';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ヘッダー＆コントロールカード */}
      <div className={`${card} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionTitle
            icon={<Apple className="h-5 w-5" />}
            title={t(
              'Apple認定整備済品 × 新品定価 × 中古最安値 完全比較',
              'Apple Certified Refurbished Stock (Japan Store · JPY ¥)',
            )}
            desc={t(
              `Apple公式整備済ページの現在庫（window.REFURB_GRID_BOOTSTRAP）・Refurb TrackerのRSSフィードと、当サイトDB（新品定価・詳細スペック・楽天/Yahoo!中古最安値）を自動名寄せして横断比較します。${liveStatus === 'loading' ? '（最新在庫を取得中…）' : liveStatus === 'live' ? '（リアルタイム取得）' : '（定期更新データを表示中）'}`,
              `Live Apple Japan Certified Refurbished inventory matched against official retail prices and domestic used market lows (all values in Japanese Yen ¥ · ${liveStatusTextEn}).`,
            )}
          />
          <div className="flex flex-wrap items-center gap-2.5 ml-auto">
            <a
              href={
                catFilter !== 'all'
                  ? (APPLE_REFURB_CATEGORY_URLS[catFilter] ?? 'https://www.apple.com/jp/shop/refurbished')
                  : 'https://www.apple.com/jp/shop/refurbished'
              }
              target="_blank"
              rel="noopener noreferrer"
              className={secondaryActionBtnCls}
            >
              <Apple className="h-4 w-4 shrink-0" />
              <span>{t('Apple公式 認定整備済製品ストア', 'Apple Japan Certified Refurbished Store')}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>
          </div>
        </div>

        {/* サマリー統計バー */}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3.5">
            <div className="text-xs font-medium text-zinc-500">
              {t('現在Apple公式の実在庫数', 'Live Stock at Apple JP')}
            </div>
            <div className="mt-1 text-base sm:text-lg font-bold tabular-nums text-[#3d6b4e]">
              {stats.liveCount}{' '}
              <span className="text-xs font-semibold text-zinc-500">
                {t('構成', stats.liveCount === 1 ? 'config' : 'configs')}
              </span>
            </div>
            <div className="mt-0.5 text-xs text-zinc-500">
              {showReferenceItems
                ? t(
                    `参考整備済相場 (+${stats.refCount}件) も表示中`,
                    `Including +${stats.refCount} reference prices`,
                  )
                : t(
                    `定番モデルの参考相場: 別途 ${stats.refCount}件`,
                    `+${stats.refCount} out-of-stock reference configs`,
                  )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3.5">
            <div className="text-xs font-medium text-zinc-500">
              {t('新品定価からの最大割引額', 'Max Savings vs Retail')}
            </div>
            <div className="mt-1 text-base sm:text-lg font-bold tabular-nums text-zinc-900">
              −{yen(stats.maxDiscount)}{' '}
              <span className="text-xs font-semibold text-zinc-500">
                {t('(約15% OFF〜)', '(~15%+ OFF)')}
              </span>
            </div>
            <div className="mt-0.5 text-xs text-zinc-500">
              {t('Apple純正パーツ交換・徹底クリーニング済', 'Genuine Apple parts & full inspection')}
            </div>
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3.5">
            <div className="text-xs font-medium text-zinc-500">
              {t('整備済品が圧倒的にお得な機種', 'Best Value vs Used Market')}
            </div>
            <div className="mt-1 text-base sm:text-lg font-bold tabular-nums text-[#3d6b4e]">
              {stats.under15kCount}{' '}
              <span className="text-xs font-semibold">
                {t('モデル', stats.under15kCount === 1 ? 'model' : 'models')}
              </span>
            </div>
            <div className="mt-0.5 text-xs text-zinc-500">
              {t('中古最安との差額 ＋¥15,000 以内', 'Within +¥15,000 of lowest used price')}
            </div>
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3.5">
            <div className="text-xs font-medium text-zinc-500">
              {t('Apple認定整備済品の特典', 'Apple Certified Benefits')}
            </div>
            <div className="mt-1 text-sm font-bold text-zinc-900">
              {t('新品バッテリー・外装 ＆ 1年保証', 'New Battery, Shell & 1-Yr Warranty')}
            </div>
            <div className="mt-0.5 text-xs text-zinc-500">
              {t('AppleCare+ 加入可・全付属品同梱', 'AppleCare+ eligible · All accessories included')}
            </div>
          </div>
        </div>

        {/* 上部フィルタ：カテゴリ絞り込み */}
        <div className="mt-5 space-y-3.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {categoryTabs.map((c) => {
                const active = catFilter === c.id;
                const count = categoryCounts[c.id] ?? 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatFilter(c.id)}
                    className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                      active
                        ? 'bg-[#1d1d1f] text-white'
                        : 'bg-[#f5f5f7] text-zinc-700 hover:bg-zinc-200/70'
                    }`}
                  >
                    {c.id !== 'all' && <CatIcon cat={c.id} className="h-3.5 w-3.5 shrink-0" />}
                    <span>{c.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums ${
                        active
                          ? 'bg-white/20 text-zinc-100'
                          : 'bg-zinc-200/70 text-zinc-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* キーワード検索 ＆ 1.5万円以内フィルタ ＆ 在庫なしモデルの参考整備済相場トグル */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:w-56 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('モデル名・チップ(M3/M4/A18)で検索...', 'Search model or chip (M4 / M5 / A18)...')}
                  className="w-full rounded-2xl bg-[#f5f5f7] py-2 pl-9 pr-8 text-xs sm:text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-zinc-400/50"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('検索クリア', 'Clear search')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setOnlyBargainVsUsed((v) => !v)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                  onlyBargainVsUsed
                    ? 'bg-zinc-900 text-zinc-100'
                    : 'bg-[#f5f5f7] text-zinc-700 hover:bg-zinc-200/70'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>{t('中古差額1.5万円以内のみ', 'Within +¥15,000 of Used Low')}</span>
              </button>

              <button
                type="button"
                aria-pressed={showReferenceItems}
                onClick={() => setShowReferenceItems((v) => !v)}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                  showReferenceItems
                    ? 'bg-[#1d1d1f] text-white'
                    : 'bg-[#f5f5f7] text-zinc-700 hover:bg-zinc-200/70'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    showReferenceItems ? 'bg-[#649274]' : 'bg-zinc-400'
                  }`}
                />
                <span>
                  {t('在庫なしモデルの参考整備済相場も表示', 'Include Out-of-Stock Reference Prices')}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums ${
                    showReferenceItems
                      ? 'bg-white/20 text-zinc-100'
                      : 'bg-zinc-200/70 text-zinc-600'
                  }`}
                >
                  {showReferenceItems ? 'ON' : t(`OFF (+${stats.refCount}件)`, `OFF (+${stats.refCount} items)`)}
                </span>
              </button>
            </div>
          </div>

          {/* 並び替え */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-zinc-500 mr-1">{t('並び替え:', 'Sort:')}</span>
              {sortOptions.map((opt) => {
                const active = sortKey === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortKey(opt.id)}
                    className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-zinc-900 text-zinc-100'
                        : 'bg-[#f5f5f7] text-zinc-600 hover:bg-zinc-200/70'
                    }`}
                  >
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="text-xs sm:text-sm text-zinc-500 tabular-nums">
              {isEn ? (
                <>
                  Showing ({showReferenceItems ? 'Live + Reference' : 'Live Stock Only'}):{' '}
                  <strong className="font-bold text-zinc-900">{filteredAndSorted.length}</strong>{' '}
                  {filteredAndSorted.length === 1 ? 'item' : 'items'}
                </>
              ) : (
                <>
                  表示中 ({showReferenceItems ? '実在庫＋参考相場' : 'Apple公式 実在庫のみ'}):{' '}
                  <strong className="font-bold text-zinc-900">{filteredAndSorted.length}</strong> 件
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* アイテムカード一覧 */}
      {filteredAndSorted.length === 0 ? (
        <div className={`${card} p-8 sm:p-10 text-center space-y-3.5`}>
          <div className="text-sm sm:text-base font-semibold text-zinc-700">
            {!showReferenceItems
              ? t(
                  '現在この条件でApple公式ストアに実在庫がある認定整備済製品はありません。',
                  'No live Apple Japan Certified Refurbished items currently match your filters.',
                )
              : t(
                  '条件に一致するApple認定整備済製品が見つかりませんでした。',
                  'No Apple Certified Refurbished items match your filters.',
                )}
          </div>
          <p className="text-xs sm:text-sm text-zinc-500">
            {!showReferenceItems
              ? t(
                  '「在庫なしモデルの参考整備済相場も表示」をONにすると、定番モデルの参考整備済相場（約15%OFF）と中古最安値を比較できます。',
                  'Turn on "Include Out-of-Stock Reference Prices" to compare estimated Certified Refurbished pricing (~15% OFF) against lowest used market prices.',
                )
              : t(
                  'カテゴリや検索キーワードを変更してお試しください。',
                  'Try changing the category filter or search keywords.',
                )}
          </p>
          {!showReferenceItems && stats.refCount > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowReferenceItems(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0077ed] active:scale-[0.98]"
              >
                <span>
                  {t(
                    `在庫なしモデルの参考整備済相場も表示（+${stats.refCount}件）`,
                    `Include Out-of-Stock Reference Prices (+${stats.refCount} items)`,
                  )}
                </span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredAndSorted.map((item) => {
            const inCompare = sels.some((s) => s.pid === item.productId && s.sid === item.skuId);
            const inCompareProduct = sels.some((s) => s.pid === item.productId);
            const gap = item.priceGapVsUsed;
            const isRefurbBargainVsUsed = gap != null && gap <= 15000;
            const isUsedMuchCheaper = gap != null && gap >= 30000;
            const isLive = isItemLiveStock(item);

            const dispProductName = translateProductNameText(item.productName, locale);
            const dispSkuLabel = translateSkuLabelText(item.skuLabel, locale);
            const dispTitle =
              isEn && item.source === 'catalog_reference'
                ? `${dispProductName} ${dispSkuLabel} [Certified Refurbished]`
                : translateRefurbTitleText(item.title, locale);
            const rawStockLabel =
              item.stockLabel || (isLive ? 'Apple公式 在庫あり' : '参考整備済相場（在庫なし）');
            const dispStockLabel = translateSpecValueText(rawStockLabel, locale);
            const dispShopName = translateUsedShopName(
              item.usedShopName,
              locale,
              item.usedPlatform,
            );
            const dispSoc = item.specs.soc
              ? translateSpecValueText(item.specs.soc.split(' (')[0], locale)
              : undefined;
            const dispCpu = item.specs.cpu
              ? translateSpecValueText(item.specs.cpu.split(/\s*[/／]/)[0], locale)
              : undefined;
            const dispRam = item.specs.ram
              ? translateSpecValueText(item.specs.ram, locale)
              : undefined;
            const dispStorage = item.storage
              ? translateSkuLabelText(item.storage, locale)
              : undefined;
            const dispConn =
              item.connectivity && item.connectivity !== '-'
                ? translateSpecValueText(item.connectivity, locale)
                : undefined;
            const dispWeight = item.specs.weight
              ? translateSpecValueText(item.specs.weight.split(' / ')[0], locale)
              : undefined;

            return (
              <div
                key={item.id}
                className={`${card} flex flex-col justify-between p-5 sm:p-6 transition`}
              >
                <div>
                  {/* 上部ステータス＆カテゴリ＆スペックバッジ */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-2.5 py-1 text-xs font-bold text-zinc-100">
                        <CatIcon cat={item.category} className="h-3.5 w-3.5 shrink-0" />
                        <span>{catLabel(item.category)}</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          isLive
                            ? 'bg-[#eaf2ed] text-[#3d6b4e]'
                            : 'bg-zinc-100 text-zinc-600'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            isLive ? 'bg-[#649274]' : 'bg-zinc-400'
                          }`}
                        />
                        <span>{dispStockLabel}</span>
                      </span>
                      {item.specs.releaseYear && (
                        <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600">
                          {t(`${item.specs.releaseYear}年発売`, `Released ${item.specs.releaseYear}`)}
                        </span>
                      )}
                    </div>

                    {/* 割引率ピルバッジ */}
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-bold tabular-nums text-zinc-800">
                      {t(
                        `新品比 −${yen(item.discountAmount)} (${item.discountPercent.toFixed(1)}% OFF)`,
                        `−${yen(item.discountAmount)} vs New (${item.discountPercent.toFixed(1)}% OFF)`,
                      )}
                    </span>
                  </div>

                  {/* 製品名・SKU・正規化タイトル */}
                  <div className="mt-3">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <h3 className="text-base sm:text-lg font-bold leading-snug text-zinc-900">
                        {dispProductName}
                      </h3>
                      <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-800">
                        {dispSkuLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-zinc-500 line-clamp-1">
                      {dispTitle}
                    </p>
                  </div>

                  {/* 既存DB (products.json) から注入された詳細スペック */}
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-600">
                    {dispSoc ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-2.5 py-1">
                        <span className="text-zinc-400">SoC:</span>
                        <strong className="font-semibold">{dispSoc}</strong>
                      </span>
                    ) : dispCpu ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-2.5 py-1">
                        <span className="text-zinc-400">CPU:</span>
                        <strong className="font-semibold">{dispCpu}</strong>
                      </span>
                    ) : null}
                    {dispRam && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-2.5 py-1">
                        <span className="text-zinc-400">RAM:</span>
                        <strong className="font-semibold">{dispRam}</strong>
                      </span>
                    )}
                    {dispStorage && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-2.5 py-1">
                        <span className="text-zinc-400">{t('構成:', 'Config:')}</span>
                        <strong className="font-semibold">{dispStorage}</strong>
                      </span>
                    )}
                    {dispConn && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-2.5 py-1">
                        <span className="text-zinc-400">{t('通信:', 'Conn.:')}</span>
                        <strong className="font-semibold">{dispConn}</strong>
                      </span>
                    )}
                    {dispWeight && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-2.5 py-1">
                        <span className="text-zinc-400">{t('重量:', 'Weight:')}</span>
                        <strong className="font-semibold">{dispWeight}</strong>
                      </span>
                    )}
                  </div>

                  {/* ① Apple認定整備済品価格 / ② 参考：Apple新品定価 / ③ 当サイトの中古最安値 の3価格横並び表示 */}
                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {/* ① Apple認定整備済品価格（メイン表示） */}
                    <div className="rounded-2xl bg-[#f5f5f7] p-3.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-zinc-900">
                          {t('① Apple認定整備済品', '1. Apple Refurbished')}
                        </span>
                        <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-xs font-bold text-zinc-100">
                          {item.discountPercent.toFixed(0)}% OFF
                        </span>
                      </div>
                      <div className="mt-1.5 text-xl font-bold tabular-nums tracking-tight text-zinc-900">
                        {yen(item.refurbishedPrice)}
                      </div>
                      <div className="mt-1 text-xs font-semibold tabular-nums text-[#3d6b4e]">
                        {t(
                          `新品比 −${yen(item.discountAmount)} (${item.discountPercent.toFixed(1)}% OFF)`,
                          `−${yen(item.discountAmount)} vs New (${item.discountPercent.toFixed(1)}% OFF)`,
                        )}
                      </div>
                    </div>

                    {/* ② 参考：Apple新品定価（または終売時最終価格） */}
                    <div className="rounded-2xl bg-[#f5f5f7]/70 p-3.5">
                      <div className="text-xs font-semibold text-zinc-500">
                        {item.isOriginalDiscontinued
                          ? t('② 参考：終売時最終価格', '2. Final Retail Price')
                          : t('② 参考：Apple新品定価', '2. Apple New Retail')}
                      </div>
                      <div className="mt-1.5 text-base sm:text-lg font-bold tabular-nums text-zinc-600 line-through decoration-zinc-400">
                        {yen(item.originalNewPrice)}
                      </div>
                      <div className="mt-1 text-xs text-zinc-500">
                        {item.isOriginalDiscontinued
                          ? t('Apple Store新品は販売終了', 'Discontinued at Apple Store')
                          : t('Apple Store現行新品価格', 'Current Apple JP retail price')}
                      </div>
                    </div>

                    {/* ③ 当サイトの中古最安値 */}
                    <div className="rounded-2xl bg-[#f5f5f7]/70 p-3.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-zinc-500">
                          {t('③ 当サイト中古最安値', '3. Lowest Used Price')}
                        </span>
                        {item.usedUrl && (
                          <a
                            href={toMoshimoUrl(item.usedUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-xs font-semibold text-zinc-600 underline hover:text-zinc-900"
                          >
                            <span>{t('詳細', 'View')}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <div className="mt-1.5 text-base sm:text-lg font-bold tabular-nums text-zinc-800">
                        {item.usedLowestPrice != null ? yen(item.usedLowestPrice) : '—'}
                      </div>
                      <div className="mt-1 truncate text-xs text-zinc-500" title={dispShopName}>
                        {gap != null
                          ? t(
                              `整備済との差額: ${gap >= 0 ? `+${yen(gap)}` : signedYen(gap)}`,
                              `Gap vs Refurb: ${gap >= 0 ? `+${yen(gap)}` : signedYen(gap)}`,
                            )
                          : dispShopName}
                      </div>
                    </div>
                  </div>

                  {/* 差額に応じたおすすめ判定バッジ */}
                  {item.usedLowestPrice != null && gap != null && (
                    <div className="mt-3.5">
                      {isRefurbBargainVsUsed ? (
                        <div className="rounded-2xl bg-[#eaf2ed]/75 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-[#3d6b4e]">
                          <span className="mr-1.5 inline-block rounded-md bg-[#487558] px-2 py-0.5 text-xs font-bold text-zinc-100">
                            {t('おすすめ', 'Best Pick')}
                          </span>
                          {gap > 0
                            ? t(
                                `中古最安に＋${yen(gap)}足すだけでApple公式の新品バッテリー・外装・1年保証が付くため整備済品が圧倒的にお得！`,
                                `For just +${yen(gap)} over the lowest used listing, Apple Certified Refurbished includes a brand-new battery, outer shell, and 1-year Apple warranty!`,
                              )
                            : t(
                                `中古最安（${yen(item.usedLowestPrice)}）と同等以下の価格で、Apple公式の新品バッテリー・外装・1年保証が付くため整備済品が圧倒的にお得！`,
                                `Priced at or below the lowest used listing (${yen(item.usedLowestPrice)}) — with a new battery, outer shell, and 1-year Apple warranty included!`,
                              )}
                        </div>
                      ) : isUsedMuchCheaper ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#f5f5f7] px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-zinc-700">
                          <div>
                            <span className="mr-1.5 inline-block rounded-md bg-zinc-700 px-2 py-0.5 text-xs font-bold text-zinc-100">
                              {t('コスパ比較', 'Value Note')}
                            </span>
                            {t(
                              `コスパ重視なら中古ショップ（${yen(item.usedLowestPrice)}）の方が大幅に安上がり`,
                              `For lowest upfront cost, used market listings (${yen(item.usedLowestPrice)}) are significantly cheaper`,
                            )}
                            <span className="ml-1 text-xs font-normal text-zinc-500">
                              {t(
                                `（差額 −${yen(gap)} / ${dispShopName}）`,
                                `(Save ${yen(gap)} · ${dispShopName})`,
                              )}
                            </span>
                          </div>
                          {item.usedUrl && (
                            <a
                              href={toMoshimoUrl(item.usedUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-zinc-900 underline hover:opacity-80"
                            >
                              <span>{t('中古最安を見る', 'View Used Deal')}</span>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                            </a>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-2xl bg-[#f5f5f7] px-3.5 py-2.5 text-xs leading-relaxed text-zinc-600">
                          {isEn ? (
                            <>
                              Gap vs lowest used ({yen(item.usedLowestPrice)}) is{' '}
                              <strong className="font-bold text-zinc-800">+{yen(gap)}</strong>.
                              Choose used to minimize upfront spend, or Apple Certified Refurbished
                              for a new battery, outer shell, and 1-year official warranty.
                            </>
                          ) : (
                            <>
                              中古最安（{yen(item.usedLowestPrice)}）との差額は{' '}
                              <strong className="font-bold text-zinc-800">
                                ＋{yen(gap)}
                              </strong>
                              。初期費用を抑えるなら中古、新品バッテリー・外装＆Apple公式1年保証を重視するなら認定整備済品がおすすめです。
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 下部アクションボタン */}
                <div className="mt-4 flex flex-wrap items-center gap-2.5 pt-2">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#0071e3] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0077ed] active:scale-[0.98]"
                  >
                    <Apple className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isLive
                        ? t('Apple公式整備済ページへ', 'View at Apple JP Store')
                        : t('Apple公式で在庫を確認', 'Check Apple JP Stock')}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>

                  <button
                    type="button"
                    onClick={() => handleAddToCompare(item)}
                    className={`${secondaryActionBtnCls} flex-1 !py-2.5 ${
                      inCompare
                        ? '!bg-zinc-200/80'
                        : ''
                    }`}
                  >
                    <span>
                      {inCompare
                        ? t('メイン比較表に追加済', 'Added to Compare')
                        : inCompareProduct
                          ? t('この容量で比較表を更新', 'Update SKU in Compare')
                          : t('＋ この機種をメイン比較表に追加', '+ Add to Compare')}
                    </span>
                  </button>

                  {inCompareProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        setTab('compare');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`${secondaryActionBtnCls} !py-2.5`}
                      title={t('メイン比較表タブを開く', 'Open Compare tab')}
                    >
                      <Scale className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('比較表へ', 'Compare')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

export default RefurbishedView;

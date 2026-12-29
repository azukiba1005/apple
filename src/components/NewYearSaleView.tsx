import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Apple,
  ArrowRight,
  Archive,
  Check,
  ExternalLink,
  Gift,
  Info,
  Link2,
  Scale,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  appleStoreUrlForCategory,
  ApplePrice,
  btnCls,
  card,
  carrierValue,
  CatIcon,
  compareSkus,
  copyText,
  getCleanCurrentShareUrl,
  isProductDiscontinued,
  pricedSkus,
  secondaryActionBtnCls,
  selectCls,
  yen,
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
  buildSkuNewYearSaleInfo,
  evaluateNewYearSaleBestOption,
  NEW_YEAR_SALE_IMPORTANT_NOTES,
  NEW_YEAR_SALE_ITEMS,
  NOTABLE_SALE_EXCLUSIONS,
  UNCATALOGED_NEW_YEAR_SALE_ITEMS,
  type NewYearSaleMasterEntry,
  type NewYearSalePhase,
} from '../../scripts/lib/new-year-sale.mjs';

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

const SALE_CATEGORY_TABS: { id: SaleCategoryFilter; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'iPhone', label: 'iPhone' },
  { id: 'Mac', label: 'Mac' },
  { id: 'iPad', label: 'iPad' },
  { id: 'Apple Watch', label: 'Apple Watch' },
  { id: 'AirPods', label: 'AirPods' },
  { id: 'TV & Home', label: 'TV & Home' },
  { id: 'アクセサリ', label: 'アクセサリ' },
];

const SALE_SORT_OPTIONS: { id: SaleSortKey; label: string }[] = [
  { id: 'return-rate-desc', label: '還元率が高い順' },
  { id: 'gift-card-desc', label: '還元額が大きい順' },
  { id: 'effective-asc', label: '実質目安が安い順' },
  { id: 'advantage-desc', label: '初売りが整備済品・中古よりお得な順' },
];

export interface NewYearSaleViewProps {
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

export const NewYearSaleView = React.memo(function NewYearSaleView({
  products,
  refurbDataset,
  salePhase,
  sels,
  setSels,
  setTab,
  toast,
}: NewYearSaleViewProps) {
  const [catFilter, setCatFilter] = useState<SaleCategoryFilter>('all');
  const [sortKey, setSortKey] = useState<SaleSortKey>('return-rate-desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyHatsuuriBest, setOnlyHatsuuriBest] = useState(false);
  const [selectedSkuMap, setSelectedSkuMap] = useState<Record<string, string>>({});
  const [urlCopied, setUrlCopied] = useState(false);
  const copyTimerRef = useRef<number>();

  // Apple公式 認定整備済品のリアルタイム在庫取得（失敗時は refurbDataset にフォールバック）
  const [liveRefurbDataset, setLiveRefurbDataset] = useState<RefurbishedDataset | null>(null);
  useEffect(() => {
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
  }, []);

  const liveRefurbItems = useMemo<RefurbishedItem[]>(() => {
    const items = (liveRefurbDataset ?? refurbDataset)?.items ?? [];
    return items.filter((it) => isItemLiveStock(it));
  }, [liveRefurbDataset, refurbDataset]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const allRows = useMemo<EvaluatedSaleRow[]>(() => {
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

      // 認定整備済品の実在庫（同一SKU優先、なければ同一モデルの最安実在庫）
      const productRefurbs = liveRefurbItems
        .filter((it) => it.productId === product.id)
        .sort((a, b) => a.refurbishedPrice - b.refurbishedPrice);
      const exactSkuRefurbs = productRefurbs.filter(
        (it) => !it.skuId || it.skuId === selectedSku.id,
      );
      const refurbLiveBest = exactSkuRefurbs[0] ?? productRefurbs[0] ?? null;

      // 中古・未使用品最安
      const usedInfo = estimateUsedMarketData(product, selectedSku);
      const up = usedInfo.usedPricing;
      const usedLowestPriceJpy = up.lowestPrice > 0 ? up.lowestPrice : null;
      const isYahoo = up.lowestPlatform === 'yahoo';
      const bestUsedOffer = isYahoo ? (up.yahoo ?? up.rakuten) : (up.rakuten ?? up.yahoo);
      const usedIsEstimated = Boolean(
        usedInfo.isEstimated || usedInfo.source === 'mock' || up.isEstimated || !bestUsedOffer?.shopName,
      );
      const usedShopLabel = usedIsEstimated
        ? '参考推定相場'
        : bestUsedOffer?.shopName?.trim() || (isYahoo ? 'Yahoo!最安' : '楽天最安');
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
  }, [productMap, selectedSkuMap, salePhase, liveRefurbItems]);

  const categoryCounts = useMemo(() => {
    const counts: Record<SaleCategoryFilter, number> = {
      all: allRows.length,
      iPhone: 0,
      Mac: 0,
      iPad: 0,
      'Apple Watch': 0,
      AirPods: 0,
      'TV & Home': 0,
      'アクセサリ': 0,
    };
    for (const r of allRows) {
      const c = r.entry.category as SaleCategoryFilter;
      if (c in counts) counts[c]++;
    }
    return counts;
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().normalize('NFKC').toLowerCase();
    const list = allRows.filter((r) => {
      if (catFilter !== 'all' && r.entry.category !== catFilter) return false;
      if (onlyHatsuuriBest && r.bestOption.route !== 'new_year_sale') return false;
      if (q) {
        const hay = [
          r.product.name,
          r.product.id,
          r.selectedSku.label,
          r.product.specs.soc,
          r.product.specs.cpu,
          r.entry.note,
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
  }, [allRows, catFilter, onlyHatsuuriBest, searchQuery, sortKey]);

  const summaryStats = useMemo(() => {
    const maxRate = allRows.reduce((m, r) => Math.max(m, r.returnRatePct), 0);
    const hatsuuriCheapestCount = allRows.filter(
      (r) => r.bestOption.route === 'new_year_sale',
    ).length;
    const refurbInStockModelCount = allRows.filter((r) => Boolean(r.refurbLiveBest)).length;
    return { maxRate, hatsuuriCheapestCount, refurbInStockModelCount };
  }, [allRows]);

  const notableExclusionCards = useMemo(() => {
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
      const usedLowest = usedInfo.usedPricing.lowestPrice > 0 ? usedInfo.usedPricing.lowestPrice : null;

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
  }, [productMap]);

  const handleOpenInCompare = (pid: string, sid: string, productName: string) => {
    const existing = sels.some((s) => s.pid === pid);
    if (existing) {
      setSels(sels.map((s) => (s.pid === pid ? { pid, sid } : s)));
    } else {
      const next = [{ pid, sid }, ...sels.filter((s) => s.pid !== pid)].slice(0, 3);
      setSels(next);
    }
    setTab('compare');
    toast(`${productName} をモデル比較画面で開きました`);
  };

  const handleCopyPageUrl = async () => {
    const cleanUrl = getCleanCurrentShareUrl();
    const ok = await copyText(cleanUrl);
    if (ok) {
      setUrlCopied(true);
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setUrlCopied(false), 2000);
      toast('初売り2027 損得早見表のURLをコピーしました');
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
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
                  アーカイブ表示（期間終了）
                </div>
                <p className="text-sm sm:text-base font-semibold leading-relaxed text-[#1d1d1f]">
                  2027年のAppleの初売り（1月2日〜1月5日）は終了しました。以下は開催時の還元内容アーカイブと、現在購入できる認定整備済品・中古最安値の比較です。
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
                <span>認定整備済品の現在庫を見る</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('compare')}
                className={secondaryActionBtnCls}
              >
                <Scale className="h-3.5 w-3.5" />
                <span>モデル比較へ</span>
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
                  <span>1月2日（土）〜1月5日（火）開催 ・ 事前チェック公開中</span>
                </span>
              )}
              {salePhase === 'active' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf2ed] px-3 py-1 text-xs font-semibold text-[#3d6b4e]">
                  <span className="h-2 w-2 rounded-full bg-[#34c759]" />
                  <span>1月5日（火）23:59まで開催中</span>
                </span>
              )}
              {salePhase === 'ended' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-semibold text-[#6e6e73]">
                  <span>2027年1月2日〜1月5日 開催実績アーカイブ</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-medium text-[#424245]">
                <Gift className="h-3.5 w-3.5 text-[#1d1d1f]" />
                <span>対象33モデル＋カタログ外4品目</span>
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f]">
              Appleの初売り 2027 実質価格 vs 認定整備済品・中古最安 損得早見表
            </h1>
            <p className="max-w-3xl text-xs sm:text-sm leading-relaxed text-[#6e6e73]">
              対象製品の購入で最大 <strong className="font-semibold text-[#1d1d1f]">¥48,000分</strong> の Apple Gift Card 還元、さらに iPhone 対象4モデル（iPhone Air / 17 / 16 / 17e）は先着 <strong className="font-semibold text-[#1d1d1f]">115,000名に「だるま」デザイン限定 AirTag</strong> を進呈。Apple認定整備済品の現在庫および楽天・Yahoo!中古最安値と横並びで「本当にお得な購入ルート」を判定します。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button type="button" onClick={handleCopyPageUrl} className={btnCls}>
              {urlCopied ? (
                <Check className="h-4 w-4 shrink-0 text-[#34c759]" />
              ) : (
                <Link2 className="h-4 w-4 shrink-0" />
              )}
              <span>{urlCopied ? 'コピー済' : 'URLをコピー'}</span>
            </button>
            <a
              href="https://www.apple.com/jp/store"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#323236]"
            >
              <Apple className="h-3.5 w-3.5" />
              <span>Apple Store 公式</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* preview フェーズ時の楽天リーベイツ事前エントリー強調コールアウト */}
        {salePhase === 'preview' && (
          <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-[#0071e3]/25 bg-[#0071e3]/[0.05] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed text-[#1d1d1f]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#0071e3]" />
              <div>
                <strong className="font-semibold text-[#0071e3]">
                  【開催前の重要チェック】楽天リーベイツ併用は 2027年1月1日（金）23:59 までの事前エントリーが必須
                </strong>
                <span className="ml-1 text-[#3a3a3c]">
                  また購入当日は Apple Storeアプリではなく、必ずリーベイツ経由の <strong>Webブラウザ</strong> で決済してください。
                </span>
              </div>
            </div>
          </div>
        )}

        {/* サマリー指標 */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
            <div className="text-xs font-medium text-[#6e6e73]">開催期間（日本時間）</div>
            <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
              2027/1/2 〜 1/5
            </div>
            <div className="mt-0.5 text-[11px] text-[#6e6e73]">4日間限定（1/5 23:59終了）</div>
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
            <div className="text-xs font-medium text-[#6e6e73]">最大ギフトカード還元</div>
            <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
              ¥48,000分 <span className="text-xs font-semibold text-[#3d6b4e]">(最大{summaryStats.maxRate.toFixed(1)}%)</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#6e6e73]">MacBook Pro M5 Pro/Max 等</div>
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
            <div className="text-xs font-medium text-[#6e6e73]">iPhone購入特典</div>
            <div className="mt-1 text-sm sm:text-base font-bold text-[#1d1d1f]">
              限定「だるま」AirTag
            </div>
            <div className="mt-0.5 text-[11px] text-[#6e6e73]">対象4機種・先着115,000名</div>
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] px-4 py-3">
            <div className="text-xs font-medium text-[#6e6e73]">初売り実質が最安のモデル</div>
            <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#3d6b4e]">
              {summaryStats.hatsuuriCheapestCount} <span className="text-xs font-semibold text-[#6e6e73]">/ {allRows.length}機種</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#6e6e73]">
              整備済品在庫あり: {summaryStats.refurbInStockModelCount}機種
            </div>
          </div>
        </div>

        {/* 3つの重要な注意点 */}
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
                  <span>{note.title}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#424245]">{note.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ===== フィルタ ＆ 並び替えバー ===== */}
      <section className={`${card} p-4 sm:p-5 space-y-3.5`}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* カテゴリピル */}
          <div
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
            role="tablist"
            aria-label="初売り対象カテゴリ絞り込み"
          >
            {SALE_CATEGORY_TABS.map((tabItem) => {
              const active = catFilter === tabItem.id;
              const count = categoryCounts[tabItem.id] ?? 0;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCatFilter(tabItem.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                    active
                      ? 'bg-[#1d1d1f] text-white'
                      : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed]'
                  }`}
                >
                  {tabItem.id !== 'all' && <CatIcon cat={tabItem.id} className="h-3.5 w-3.5 shrink-0" />}
                  <span>{tabItem.label}</span>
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

          {/* キーワード検索 ＆ 初売り最安フィルタ */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86868b]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="機種名・チップ(M5/M6/A20)..."
                className="w-full rounded-full bg-[#f5f5f7] py-2 pl-9 pr-8 text-xs sm:text-sm text-[#1d1d1f] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="検索語をクリア"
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
              <span>初売り実質が最安のみ</span>
            </button>
          </div>
        </div>

        {/* 並び替えピル */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5ea] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-[#6e6e73]">並び替え:</span>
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
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="text-xs text-[#6e6e73] tabular-nums">
            該当: <strong className="font-bold text-[#1d1d1f]">{filteredRows.length}</strong> / {allRows.length} モデル
          </div>
        </div>
      </section>

      {/* ===== 対象全33モデルの損得比較カード一覧 ===== */}
      {filteredRows.length === 0 ? (
        <div className={`${card} p-10 text-center text-sm text-[#6e6e73]`}>
          条件に一致する初売り対象モデルが見つかりませんでした。フィルタ条件を変更してください。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredRows.map((row) => {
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
              usedIsEstimated,
              usedShopLabel,
              usedUrl,
              bestOption,
            } = row;

            const isHatsuuriBest = bestOption.route === 'new_year_sale';
            const isRefurbBest = bestOption.route === 'refurbished';

            return (
              <article
                key={product.id}
                className={`${card} flex flex-col justify-between p-5 sm:p-6 transition`}
              >
                <div>
                  {/* 上段バッジ列：カテゴリ・最安ルート判定バッジ・だるまAirTag対象 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-2.5 py-1 text-xs font-semibold text-white">
                        <CatIcon cat={product.category} className="h-3.5 w-3.5 shrink-0" />
                        <span>{product.category}</span>
                      </span>

                      {entry.specialAirTag && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#0071e3]/10 px-2.5 py-1 text-xs font-semibold text-[#0071e3]">
                          <Gift className="h-3.5 w-3.5 shrink-0" />
                          <span>だるまAirTag対象（先着11.5万名）</span>
                        </span>
                      )}

                      {entry.note && (
                        <span className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[11px] font-medium text-[#6e6e73]">
                          ※{entry.note}
                        </span>
                      )}
                    </div>

                    {/* 最安ルート判定バッジ */}
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                        isHatsuuriBest
                          ? 'bg-[#eaf2ed] text-[#3d6b4e]'
                          : isRefurbBest
                            ? 'bg-[#0071e3]/10 text-[#0071e3]'
                            : 'bg-[#f5f5f7] text-[#424245]'
                      }`}
                    >
                      {bestOption.verdictBadge}
                    </span>
                  </div>

                  {/* モデル名 ＆ 構成（SKU切替対応） */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
                        {product.name}
                      </h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6e6e73]">
                        <span>{product.releaseDate.slice(0, 7).replace('-', '年')}月発売</span>
                        {(product.specs.soc || product.specs.cpu) && (
                          <span>
                            ・ {String(product.specs.soc ?? product.specs.cpu).split(' (')[0]}
                          </span>
                        )}
                      </div>
                    </div>

                    {activeSkus.length > 1 ? (
                      <select
                        value={selectedSku.id}
                        aria-label={`${product.name} の構成・容量を切り替え`}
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
                            {k.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-medium text-[#6e6e73]">
                        {selectedSku.label}
                      </span>
                    )}
                  </div>

                  {/* 5指標 横並び価格比較グリッド */}
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {/* 1. 現行Apple直販価格 */}
                    <div className="rounded-2xl bg-[#f5f5f7]/75 p-3">
                      <div className="text-[11px] font-medium text-[#6e6e73]">現行Apple直販</div>
                      <div className="mt-1 text-sm sm:text-base font-semibold tabular-nums text-[#424245]">
                        <ApplePrice value={appleStorePriceJpy} />
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#86868b]">決済時の支払額</div>
                    </div>

                    {/* 2. ギフトカード還元額（還元率%） */}
                    <div className="rounded-2xl bg-[#f5f5f7]/75 p-3">
                      <div className="text-[11px] font-medium text-[#6e6e73]">ギフトカード還元</div>
                      <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                        +{yen(giftCardJpy)}分
                      </div>
                      <div className="mt-0.5 text-[10px] font-semibold tabular-nums text-[#3d6b4e]">
                        還元率 {returnRatePct.toFixed(1)}%（次回用）
                      </div>
                    </div>

                    {/* 3. 初売り実質目安額 */}
                    <div
                      className={`col-span-2 sm:col-span-1 rounded-2xl p-3 ${
                        isHatsuuriBest
                          ? 'bg-[#eaf2ed]/85 ring-1 ring-[#649274]/30'
                          : 'bg-[#f5f5f7]'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-[#1d1d1f]">初売り実質目安</div>
                      <div className="mt-1 text-base sm:text-lg font-bold tabular-nums text-[#1d1d1f]">
                        <ApplePrice value={effectivePriceJpy} />
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#6e6e73]">
                        {salePhase === 'ended' ? '開催時実質目安' : '定価 − 還元額'}
                      </div>
                    </div>

                    {/* 4. 認定整備済品 最安（在庫有無連動） */}
                    <div
                      className={`rounded-2xl p-3 ${
                        isRefurbBest
                          ? 'bg-[#0071e3]/[0.08] ring-1 ring-[#0071e3]/30'
                          : 'bg-[#f5f5f7]/75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-medium text-[#6e6e73]">認定整備済品</span>
                        {refurbLiveBest && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34c759]" title="Apple公式 在庫あり" />
                        )}
                      </div>
                      {refurbLiveBest ? (
                        <>
                          <div className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[#1d1d1f]">
                            <ApplePrice value={refurbLiveBest.refurbishedPrice} />
                          </div>
                          <a
                            href={refurbLiveBest.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#0071e3] hover:underline"
                          >
                            <span>在庫あり({refurbLiveCount})</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </>
                      ) : (
                        <>
                          <div className="mt-1 text-sm font-semibold text-[#86868b]">在庫なし</div>
                          <a
                            href={
                              APPLE_REFURB_CATEGORY_URLS[product.category] ??
                              'https://www.apple.com/jp/shop/refurbished'
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-[#6e6e73] hover:underline"
                          >
                            <span>公式確認</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </>
                      )}
                    </div>

                    {/* 5. 中古・未使用品 最安 */}
                    <div className="rounded-2xl bg-[#f5f5f7]/75 p-3">
                      <div className="text-[11px] font-medium text-[#6e6e73]">中古・未使用最安</div>
                      <div className="mt-1 text-sm sm:text-base font-semibold tabular-nums text-[#1d1d1f]">
                        {usedLowestPriceJpy != null ? <ApplePrice value={usedLowestPriceJpy} /> : '—'}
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

                {/* 下部アクションボタン */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5ea] pt-3.5">
                  <button
                    type="button"
                    onClick={() => handleOpenInCompare(product.id, selectedSku.id, product.name)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#323236] active:scale-[0.99]"
                  >
                    <Scale className="h-3.5 w-3.5 shrink-0" />
                    <span>モデル比較で詳しく見る</span>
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
              カタログ外の初売り対象製品（Beats 3機種・Magic Keyboard）
            </h2>
            <p className="mt-0.5 text-xs text-[#6e6e73]">
              当サイトのスペック比較カタログ外ですが、Appleの初売り2027でギフトカード還元の対象となる純正アクセサリ・Beats製品です。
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
                <div className="text-[11px] font-medium text-[#6e6e73]">{item.category}</div>
                <div className="mt-1 text-sm font-bold text-[#1d1d1f]">{item.name}</div>
                <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#3d6b4e]">
                  +{yen(item.giftCardJpy)}分 ギフトカード還元
                </div>
              </div>
              <a
                href={item.appleStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#0071e3] hover:underline"
              >
                <span>Apple Storeで確認</span>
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
              <span>購入前の間違い防止ガイド</span>
            </div>
            <h2 className="mt-1.5 text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
              間違えやすい主な初売り対象外モデル（代替のお得な購入ルート比較）
            </h2>
            <p className="mt-0.5 text-xs text-[#6e6e73]">
              以下の最新フラッグシップ機・ディスプレイ・単体AirTag等は Appleの初売り2027 のギフトカード還元対象外です。キャリア2年返却プログラム・認定整備済品・EC未使用品/中古相場との比較をおすすめします。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTab('refurbished')}
            className={secondaryActionBtnCls}
          >
            <Apple className="h-3.5 w-3.5" />
            <span>認定整備済品の一覧を見る</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {notableExclusionCards.map((ex) => (
            <div
              key={ex.productId}
              className="flex flex-col justify-between rounded-2xl border border-black/[0.05] bg-[#f5f5f7]/75 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6e6e73]">
                    <CatIcon cat={ex.category} className="h-3.5 w-3.5" />
                    <span>{ex.category}</span>
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#6e6e73]">
                    初売り対象外
                  </span>
                </div>
                <div className="mt-1 text-sm font-bold text-[#1d1d1f]">{ex.name}</div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums text-[#424245]">
                  {ex.applePrice != null && <span>直販 {yen(ex.applePrice)}〜</span>}
                  {ex.carrierReturnBest != null && (
                    <span className="font-semibold text-[#3d6b4e]">
                      2年返却 実質{yen(ex.carrierReturnBest)}〜
                    </span>
                  )}
                  {ex.usedLowest != null && <span>中古相場 {yen(ex.usedLowest)}〜</span>}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[#6e6e73]">{ex.reason}</p>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleOpenInCompare(ex.productId, ex.baseSku.id, ex.name)}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#1d1d1f] shadow-sm transition hover:bg-[#fafafa]"
                >
                  <Scale className="h-3 w-3 text-[#0071e3]" />
                  <span>キャリア・中古を比較</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('refurbished')}
                  className="inline-flex items-center gap-1 rounded-full bg-white/70 px-3 py-1.5 text-xs font-medium text-[#424245] transition hover:bg-white"
                >
                  <span>整備済品</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
});

export default NewYearSaleView;

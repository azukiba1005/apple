import React, { useMemo, useRef, useState } from 'react';
import {
  Check, ExternalLink, Link2, Scale, Sparkles,
} from 'lucide-react';
import {
  appleStoreUrlForCategory,
  btnCls,
  card,
  CarrierBadge,
  CARRIER_META,
  CARRIER_STORE_URLS,
  carrierValue,
  CatIcon,
  computePerformanceScore,
  copyText,
  getCleanCurrentShareUrl,
  hasPrice,
  isProductDiscontinued,
  lastOf,
  pricedSkus,
  secondaryActionBtnCls,
  SectionTitle,
  Segmented,
  Toggle,
  yen,
  type BudgetCategoryFilter,
  type CarrierId,
  type PerformanceScoreBreakdown,
  type Product,
  type Sel,
  type Sku,
  type Tab,
} from '../App';
import {
  estimateUsedMarketData,
  type UsedMarketData,
} from '../usedPrice';
import { toMoshimoUrl } from '../utils/moshimo';
import { EDU_STORE_CATEGORIES, useStore } from '../utils/storeContext';

/* =====================================================================================
 * 7.5 タブ4: 💰 予算から逆算！最高スペック検索 (BudgetView)
 * ===================================================================================== */

const QUICK_BUDGETS_JPY = [
  { value: 30000, label: '3万円以内' },
  { value: 50000, label: '5万円以内' },
  { value: 80000, label: '8万円以内' },
  { value: 100000, label: '10万円以内' },
  { value: 150000, label: '15万円以内' },
  { value: 200000, label: '20万円以内' },
] as const;

const QUICK_BUDGETS_USD = [
  { value: 300, label: 'Under $300' },
  { value: 500, label: 'Under $500' },
  { value: 800, label: 'Under $800' },
  { value: 1000, label: 'Under $1,000' },
  { value: 1500, label: 'Under $1,500' },
  { value: 2500, label: 'Under $2,500' },
] as const;

const BUDGET_CAT_OPTIONS: { value: BudgetCategoryFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'iPhone', label: 'iPhone' },
  { value: 'iPad', label: 'iPad' },
  { value: 'Mac', label: 'Mac' },
  { value: 'Apple Watch', label: 'Watch' },
  { value: 'Vision', label: 'Vision' },
  { value: 'AirPods', label: 'AirPods' },
  { value: 'TV & Home', label: 'TV & Home' },
  { value: 'アクセサリ', label: 'アクセサリ' },
];

interface BudgetCandidate {
  p: Product;
  sku: Sku;
  score: PerformanceScoreBreakdown;
  usedInfo: UsedMarketData;
  lowestUsedPrice: number;
  unusedPrice: number | null;
  appleNewPrice: number | null;
  isCurrentlySoldNew: boolean;
  bestCarrierReturn: { cid: CarrierId; effectiveCost: number; programName: string } | null;
  qualifyingPrice: number;
  qualifyingRoute: 'used' | 'unused' | 'new' | 'program';
  qualifyingRouteLabel: string;
  qualifyingShopName: string;
  qualifyingUrl: string;
}

export const BudgetSearchModal = React.memo(function BudgetSearchModal({
  products,
  sels,
  setSels,
  setTab,
  maxPrice,
  setMaxPrice,
  catFilter,
  setCatFilter,
  mnp,
  toast,
}: {
  products: Product[];
  sels: Sel[];
  setSels: (s: Sel[]) => void;
  setTab: (t: Tab) => void;
  maxPrice: number;
  setMaxPrice: (n: number) => void;
  catFilter: BudgetCategoryFilter;
  setCatFilter: (c: BudgetCategoryFilter) => void;
  mnp: boolean;
  toast: (m: string) => void;
}) {
  const { locale, currency, isEdu, t, catLabel } = useStore();
  const isEn = locale === 'en';
  const [includeUsed, setIncludeUsed] = useState(true);
  const [onlyNew, setOnlyNew] = useState(false);
  const [includeProgram, setIncludeProgram] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const urlCopyTimer = useRef<number>();

  const quickBudgets = currency === 'USD' ? QUICK_BUDGETS_USD : QUICK_BUDGETS_JPY;
  const visibleCatOptions = useMemo(() => {
    const base = isEdu
      ? BUDGET_CAT_OPTIONS.filter(
          (o) => o.value === 'all' || (EDU_STORE_CATEGORIES as readonly string[]).includes(o.value),
        )
      : BUDGET_CAT_OPTIONS;
    return base.map((o) => ({
      value: o.value,
      label:
        o.value === 'all'
          ? t('すべて', 'All')
          : o.value === 'Apple Watch'
            ? 'Watch'
            : catLabel(o.value),
    }));
  }, [isEdu, t, catLabel]);

  const effectiveIncludeUsed = !isEn && includeUsed && !onlyNew;
  const effectiveOnlyNew = isEn || onlyNew;
  const effectiveIncludeProgram = !isEn && includeProgram && !onlyNew;
  const appleStoreRouteLabel = isEn
    ? isEdu
      ? 'U.S. Edu Store (New)'
      : 'U.S. Apple Store (New)'
    : isEdu
      ? 'Apple 学割ストア新品'
      : 'Apple Store新品';

  // カテゴリでフィルタされた製品群
  const targetProducts = useMemo(() => {
    const priced = products.filter(hasPrice);
    if (catFilter === 'all') return priced;
    return priced.filter((p) => p.category === catFilter);
  }, [products, catFilter]);

  // 全SKUの評価データ構築
  const allSkuEvaluations = useMemo(() => {
    const list: {
      p: Product;
      sku: Sku;
      score: PerformanceScoreBreakdown;
      usedInfo: UsedMarketData;
      lowestUsedPrice: number;
      isYahooLowest: boolean;
      bestUsedOffer: UsedMarketData['usedPricing']['rakuten'];
      unusedOffer: UsedMarketData['unused'];
      appleNewPrice: number | null;
      isCurrentlySoldNew: boolean;
      bestCarrierReturn: { cid: CarrierId; effectiveCost: number; programName: string } | null;
    }[] = [];

    for (const p of targetProducts) {
      const skus = pricedSkus(p);
      for (const sku of skus) {
        const score = computePerformanceScore(p, sku);
        const usedInfo = estimateUsedMarketData(p, sku);
        const up = usedInfo.usedPricing;
        const lowestUsedPrice = up.lowestPrice;
        const isYahooLowest = up.lowestPlatform === 'yahoo';
        const bestUsedOffer = isYahooLowest ? up.yahoo ?? up.rakuten : up.rakuten ?? up.yahoo;
        const unusedOffer = usedInfo.unused;
        const isCurrentlySoldNew = !isProductDiscontinued(p, sku);
        const rawApplePrice =
          sku.carriers.apple?.currentPrice ??
          (sku.priceHistory.length ? lastOf(sku.priceHistory).appleStorePrice : null);
        const appleNewPrice = isCurrentlySoldNew ? rawApplePrice : null;

        const carrierReturns = (['docomo', 'au', 'softbank', 'rakuten'] as CarrierId[])
          .map((cid) => {
            const cp = sku.carriers[cid];
            if (!cp?.returnProgram) return null;
            const eff = carrierValue(cp, 'return', mnp) ?? cp.returnProgram.effectiveCost;
            return { cid, effectiveCost: eff, programName: cp.returnProgram.name };
          })
          .filter((x): x is { cid: CarrierId; effectiveCost: number; programName: string } => x !== null)
          .sort((a, b) => a.effectiveCost - b.effectiveCost);

        list.push({
          p,
          sku,
          score,
          usedInfo,
          lowestUsedPrice,
          isYahooLowest,
          bestUsedOffer,
          unusedOffer,
          appleNewPrice,
          isCurrentlySoldNew,
          bestCarrierReturn: carrierReturns[0] ?? null,
        });
      }
    }
    return list;
  }, [targetProducts, mnp]);

  // 1. 🏆 部門1: 予算内で買える「最高スペック王」（主に中古・未使用品・新品一括）
  const bestOverallUsedOrNew = useMemo(() => {
    const byProduct = new Map<string, BudgetCandidate>();
    for (const item of allSkuEvaluations) {
      const options: {
        price: number;
        route: 'used' | 'unused' | 'new';
        label: string;
        shop: string;
        url: string;
      }[] = [];
      if (item.appleNewPrice != null && item.appleNewPrice <= maxPrice) {
        options.push({
          price: item.appleNewPrice,
          route: 'new',
          label: appleStoreRouteLabel,
          shop: 'Apple Store',
          url: appleStoreUrlForCategory(item.p.category),
        });
      }
      if (!isEn && item.unusedOffer && item.unusedOffer.price <= maxPrice) {
        options.push({
          price: item.unusedOffer.price,
          route: 'unused',
          label: 'EC未使用品',
          shop: item.unusedOffer.shopName,
          url: item.unusedOffer.itemUrl,
        });
      }
      if (!isEn && item.lowestUsedPrice <= maxPrice && item.bestUsedOffer) {
        const isEst = Boolean(item.usedInfo.isEstimated || item.usedInfo.source === 'mock' || item.usedInfo.usedPricing.isEstimated);
        options.push({
          price: item.lowestUsedPrice,
          route: 'used',
          label: isEst ? '中古参考推定相場' : `${item.isYahooLowest ? 'Yahoo!中古' : '楽天中古'}`,
          shop: isEst ? '' : item.bestUsedOffer.shopName,
          url: item.bestUsedOffer.url,
        });
      }
      if (!options.length) continue;
      const chosen =
        options.find((o) => o.route === 'used') ??
        options.find((o) => o.route === 'unused') ??
        options[0];

      const cand: BudgetCandidate = {
        p: item.p,
        sku: item.sku,
        score: item.score,
        usedInfo: item.usedInfo,
        lowestUsedPrice: item.lowestUsedPrice,
        unusedPrice: item.unusedOffer?.price ?? null,
        appleNewPrice: item.appleNewPrice,
        isCurrentlySoldNew: item.isCurrentlySoldNew,
        bestCarrierReturn: item.bestCarrierReturn,
        qualifyingPrice: chosen.price,
        qualifyingRoute: chosen.route,
        qualifyingRouteLabel: chosen.label,
        qualifyingShopName: chosen.shop,
        qualifyingUrl: chosen.url,
      };

      const prev = byProduct.get(item.p.id);
      if (
        !prev ||
        cand.score.total > prev.score.total ||
        (cand.score.total === prev.score.total && cand.qualifyingPrice < prev.qualifyingPrice)
      ) {
        byProduct.set(item.p.id, cand);
      }
    }
    return Array.from(byProduct.values()).sort(
      (a, b) => b.score.total - a.score.total || a.qualifyingPrice - b.qualifyingPrice,
    );
  }, [allSkuEvaluations, maxPrice]);

  // 2. ✨ 部門2: 予算内で買える「新品（Apple Store直販）」最高モデル（＋あと少し出せば買えるガイド）
  const { bestNewWithinBudget, nearestNewAboveBudget } = useMemo(() => {
    const newItems = allSkuEvaluations.filter((x) => x.appleNewPrice != null && x.isCurrentlySoldNew);
    const withinByProduct = new Map<string, (typeof newItems)[number]>();
    for (const item of newItems) {
      if (item.appleNewPrice! <= maxPrice) {
        const prev = withinByProduct.get(item.p.id);
        if (
          !prev ||
          item.score.total > prev.score.total ||
          (item.score.total === prev.score.total && item.appleNewPrice! < prev.appleNewPrice!)
        ) {
          withinByProduct.set(item.p.id, item);
        }
      }
    }
    const sortedWithin = Array.from(withinByProduct.values()).sort(
      (a, b) => b.score.total - a.score.total || a.appleNewPrice! - b.appleNewPrice!,
    );
    const above = newItems
      .filter((x) => x.appleNewPrice! > maxPrice)
      .sort((a, b) => a.appleNewPrice! - b.appleNewPrice! || b.score.total - a.score.total);
    return {
      bestNewWithinBudget: sortedWithin[0] ?? null,
      nearestNewAboveBudget: above[0] ?? null,
    };
  }, [allSkuEvaluations, maxPrice]);

  // 3. 📱 部門3: キャリア2年返却なら手が届く「ワンランク上の最新機」
  const bestProgramWithinBudget = useMemo(() => {
    const progItems = allSkuEvaluations.filter(
      (x) => x.bestCarrierReturn != null && x.bestCarrierReturn.effectiveCost <= maxPrice,
    );
    const byProduct = new Map<string, (typeof progItems)[number]>();
    for (const item of progItems) {
      const prev = byProduct.get(item.p.id);
      if (
        !prev ||
        item.score.total > prev.score.total ||
        (item.score.total === prev.score.total &&
          item.bestCarrierReturn!.effectiveCost < prev.bestCarrierReturn!.effectiveCost)
      ) {
        byProduct.set(item.p.id, item);
      }
    }
    return (
      Array.from(byProduct.values()).sort(
        (a, b) =>
          b.score.total - a.score.total ||
          a.bestCarrierReturn!.effectiveCost - b.bestCarrierReturn!.effectiveCost,
      )[0] ?? null
    );
  }, [allSkuEvaluations, maxPrice]);

  // 購入方法フィルターを適用したメインランキング一覧 (製品ごとに最高スコアの予算内SKUを抽出)
  const filteredRanking = useMemo(() => {
    const byProduct = new Map<string, BudgetCandidate>();
    for (const item of allSkuEvaluations) {
      const routes: {
        price: number;
        route: 'used' | 'unused' | 'new' | 'program';
        label: string;
        shop: string;
        url: string;
      }[] = [];

      if (effectiveOnlyNew) {
        if (item.appleNewPrice != null && item.appleNewPrice <= maxPrice) {
          routes.push({
            price: item.appleNewPrice,
            route: 'new',
            label: appleStoreRouteLabel,
            shop: 'Apple Store',
            url: appleStoreUrlForCategory(item.p.category),
          });
        }
      } else {
        if (item.appleNewPrice != null && item.appleNewPrice <= maxPrice) {
          routes.push({
            price: item.appleNewPrice,
            route: 'new',
            label: appleStoreRouteLabel,
            shop: 'Apple Store',
            url: appleStoreUrlForCategory(item.p.category),
          });
        }
        if (effectiveIncludeUsed) {
          if (item.lowestUsedPrice <= maxPrice && item.bestUsedOffer) {
            const isEst = Boolean(item.usedInfo.isEstimated || item.usedInfo.source === 'mock' || item.usedInfo.usedPricing.isEstimated);
            routes.push({
              price: item.lowestUsedPrice,
              route: 'used',
              label: isEst ? '中古参考推定相場' : item.isYahooLowest ? 'Yahoo!中古' : '楽天中古',
              shop: isEst ? '' : item.bestUsedOffer.shopName,
              url: item.bestUsedOffer.url,
            });
          }
          if (item.unusedOffer && item.unusedOffer.price <= maxPrice) {
            routes.push({
              price: item.unusedOffer.price,
              route: 'unused',
              label: 'EC未使用品',
              shop: item.unusedOffer.shopName,
              url: item.unusedOffer.itemUrl,
            });
          }
        }
        if (
          effectiveIncludeProgram &&
          item.bestCarrierReturn &&
          item.bestCarrierReturn.effectiveCost <= maxPrice
        ) {
          routes.push({
            price: item.bestCarrierReturn.effectiveCost,
            route: 'program',
            label: `${CARRIER_META[item.bestCarrierReturn.cid].label} 2年返却`,
            shop: CARRIER_META[item.bestCarrierReturn.cid].label,
            url: CARRIER_STORE_URLS[item.bestCarrierReturn.cid],
          });
        }
      }

      if (!routes.length) continue;
      routes.sort((a, b) => a.price - b.price);
      const chosen = routes[0];

      const cand: BudgetCandidate = {
        p: item.p,
        sku: item.sku,
        score: item.score,
        usedInfo: item.usedInfo,
        lowestUsedPrice: item.lowestUsedPrice,
        unusedPrice: item.unusedOffer?.price ?? null,
        appleNewPrice: item.appleNewPrice,
        isCurrentlySoldNew: item.isCurrentlySoldNew,
        bestCarrierReturn: item.bestCarrierReturn,
        qualifyingPrice: chosen.price,
        qualifyingRoute: chosen.route,
        qualifyingRouteLabel: chosen.label,
        qualifyingShopName: chosen.shop,
        qualifyingUrl: chosen.url,
      };

      const prev = byProduct.get(item.p.id);
      if (
        !prev ||
        cand.score.total > prev.score.total ||
        (cand.score.total === prev.score.total && cand.qualifyingPrice < prev.qualifyingPrice)
      ) {
        byProduct.set(item.p.id, cand);
      }
    }

    return Array.from(byProduct.values())
      .sort((a, b) => b.score.total - a.score.total || a.qualifyingPrice - b.qualifyingPrice)
      .slice(0, 18);
  }, [allSkuEvaluations, maxPrice, includeUsed, onlyNew, includeProgram]);

  const addOneToCompare = (pid: string, sid: string, name: string, label: string) => {
    const exists = sels.some((s) => s.pid === pid);
    if (exists) {
      setSels(sels.map((s) => (s.pid === pid ? { pid, sid } : s)));
      toast(`${name} (${label}) の容量を更新しました`);
    } else {
      setSels([...sels, { pid, sid }]);
      toast(`${name} (${label}) を比較リストに追加しました`);
    }
  };

  const compareTopThree = () => {
    const top3 = filteredRanking.slice(0, 3);
    if (!top3.length) return;
    setSels(top3.map((c) => ({ pid: c.p.id, sid: c.sku.id })));
    setTab('compare');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(`予算${yen(maxPrice)}以内の最高スペック上位${top3.length}機種を比較テーブルに反映しました`);
  };

  const copyBudgetShareUrl = async () => {
    const ok = await copyText(getCleanCurrentShareUrl());
    if (ok) {
      setUrlCopied(true);
      window.clearTimeout(urlCopyTimer.current);
      urlCopyTimer.current = window.setTimeout(() => setUrlCopied(false), 2000);
      toast('予算検索ページのURLをコピーしました');
    }
  };

  const topUsed1 = bestOverallUsedOrNew[0] ?? null;
  const topUsed2 =
    bestOverallUsedOrNew[1] &&
    topUsed1 &&
    Math.abs(bestOverallUsedOrNew[1].score.total - topUsed1.score.total) <= 6
      ? bestOverallUsedOrNew[1]
      : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* 予算指定コントロールカード */}
      <div className={`${card} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionTitle
            icon={<Sparkles className="h-5 w-5" strokeWidth={1.5} />}
            title={
              isEdu
                ? t('予算から逆算！最高スペック検索（学割価格）', 'Best Apple Devices by Budget (Edu Pricing)')
                : t('予算から逆算！最高スペック検索', 'Best Apple Devices by Budget')
            }
            desc={t(
              '指定した予算上限の中で、SoC世代・RAM・ProMotion・サポート残年数から「最もスペックが高いApple製品」を自動ランキング抽出します。',
              'Automatically ranks the highest-performing Apple configurations within your budget based on chip generation, RAM, display, and remaining OS support.',
            )}
          />
          <div className="flex flex-wrap items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={copyBudgetShareUrl}
              className={`${btnCls} ${
                urlCopied
                  ? '!bg-zinc-200/80'
                  : ''
              }`}
            >
              {urlCopied ? (
                <>
                  <Check className="h-4 w-4 shrink-0 text-[#487558]" />
                  <span>{t('コピー済', 'Copied')}</span>
                </>
              ) : (
                <>
                  <Link2 className="h-4 w-4 shrink-0" />
                  <span>{t('この予算検索URLをコピー', 'Copy Budget URL')}</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!filteredRanking.length}
              onClick={compareTopThree}
              className={btnCls}
            >
              <Scale className="h-4 w-4 shrink-0" />
              <span>{t('上位3機種をまとめて横並び比較する', 'Compare Top 3 Side by Side')}</span>
            </button>
          </div>
        </div>

        {/* クイック予算選択ボタン + スライダー */}
        <div className="mt-4 rounded-2xl bg-[#f5f5f7] p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <span className="text-xs sm:text-sm font-medium text-zinc-500">{t('予算上限:', 'Max Budget:')}</span>
              <span className="text-2xl sm:text-3xl font-bold tabular-nums text-zinc-900">
                {yen(maxPrice)}
              </span>
              <span className="text-xs sm:text-sm text-zinc-500">
                {isEn ? '(USD · Tax excl.)' : '以内（税込）'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {quickBudgets.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setMaxPrice(b.value)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    maxPrice === b.value
                      ? 'bg-[#1d1d1f] text-white'
                      : 'bg-white text-zinc-700 hover:bg-zinc-200/70'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <input
              type="range"
              min={currency === 'USD' ? 100 : 10000}
              max={currency === 'USD' ? 5000 : 300000}
              step={currency === 'USD' ? 50 : 5000}
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              aria-label={t('予算上限スライダー', 'Max budget slider')}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-zinc-200 accent-zinc-900"
            />
            {currency === 'USD' ? (
              <div className="mt-1.5 flex justify-between text-xs tabular-nums text-zinc-500">
                <span>$100</span>
                <span>$1,000</span>
                <span>$2,000</span>
                <span>$3,000</span>
                <span>$4,000</span>
                <span>$5,000</span>
              </div>
            ) : (
              <div className="mt-1.5 flex justify-between text-xs tabular-nums text-zinc-500">
                <span>¥10,000</span>
                <span>¥50,000</span>
                <span>¥100,000</span>
                <span>¥150,000</span>
                <span>¥200,000</span>
                <span>¥250,000</span>
                <span>¥300,000</span>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3.5 pt-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-zinc-500">{t('カテゴリ:', 'Category:')}</span>
              <Segmented<BudgetCategoryFilter>
                value={catFilter}
                onChange={setCatFilter}
                options={visibleCatOptions}
              />
            </div>

            {!isEn && (
              <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
                <Toggle
                  size="sm"
                  checked={includeUsed && !onlyNew}
                  disabled={onlyNew}
                  onChange={setIncludeUsed}
                  label="中古・未使用品を含む"
                />
                <Toggle
                  size="sm"
                  checked={onlyNew}
                  onChange={(checked) => {
                    setOnlyNew(checked);
                    if (checked) setIncludeProgram(false);
                  }}
                  label={isEdu ? 'Apple学割（新品）のみ' : 'Apple直販（新品）のみ'}
                />
                <Toggle
                  size="sm"
                  checked={includeProgram && !onlyNew}
                  disabled={onlyNew}
                  onChange={setIncludeProgram}
                  label="キャリア2年返却（実質負担額）を含める"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 予算内ベスト3の部門別ハイライトカード（ソフトコントラスト・枠線レス統一） */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* 1. 予算内で買える「最高スペック王」（主に中古・未使用品） */}
        <div className={`${card} flex flex-col justify-between p-5 sm:p-6`}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-700">
                <span className="h-1.5 w-1.5 rounded-full bg-[#649274]" />
                予算内「最高スペック」
              </span>
              {topUsed1 && (
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-zinc-600">
                  性能スコア {topUsed1.score.total}点
                </span>
              )}
            </div>
            {topUsed1 ? (
              <>
                <div className="mt-3">
                  <div className="text-base sm:text-lg font-bold text-zinc-900">
                    {topUsed1.p.name} ({topUsed1.sku.label})
                    {topUsed2 ? ` / ${topUsed2.p.name} (${topUsed2.sku.label})` : ''}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                    <span className="text-xs font-medium text-zinc-500">
                      {topUsed1.qualifyingRouteLabel}
                    </span>
                    <span className="text-xl sm:text-2xl font-bold tabular-nums text-zinc-900">
                      {yen(topUsed1.qualifyingPrice)}
                    </span>
                    <span className="text-xs font-medium tabular-nums text-[#3d6b4e]">
                      （予算残り {yen(maxPrice - topUsed1.qualifyingPrice)}）
                    </span>
                  </div>
                </div>
                <p className="mt-3 text-xs sm:text-sm leading-relaxed text-zinc-600">
                  {topUsed1.p.specs.soc ? '搭載チップ' : 'プロセッサ'}「{topUsed1.score.socLabel}」{topUsed1.score.ramGb ? `・RAM ${topUsed1.score.ramGb}GB` : ''}
                  ・{topUsed1.score.releaseYear}年発売（想定サポート残約
                  {topUsed1.score.remainingSupportYears}年）。
                </p>
              </>
            ) : (
              <p className="mt-3 text-xs sm:text-sm text-zinc-500">
                現在の予算（{yen(maxPrice)}）内で購入できる該当カテゴリの製品が見つかりません。
              </p>
            )}
          </div>
          {topUsed1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() =>
                  addOneToCompare(topUsed1.p.id, topUsed1.sku.id, topUsed1.p.name, topUsed1.sku.label)
                }
                className={secondaryActionBtnCls}
              >
                <span>
                  {sels.some((s) => s.pid === topUsed1.p.id)
                    ? '比較リストに追加済'
                    : '＋ 比較リストに追加'}
                </span>
              </button>
              <a
                href={toMoshimoUrl(topUsed1.qualifyingUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className={secondaryActionBtnCls}
              >
                <span>
                  {topUsed1.qualifyingRoute === 'used' && topUsed1.usedInfo.isEstimated
                    ? '実際の在庫を検索'
                    : '最安ショップを見る'}
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            </div>
          )}
        </div>

        {/* 2. 予算内で買える「新品（Apple Store直販）」最高モデル */}
        <div className={`${card} flex flex-col justify-between p-5 sm:p-6`}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-700">
                <span className="h-1.5 w-1.5 rounded-full bg-[#649274]" />
                予算内「Apple直販新品」最高機
              </span>
              {bestNewWithinBudget && (
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-zinc-600">
                  性能スコア {bestNewWithinBudget.score.total}点
                </span>
              )}
            </div>
            {bestNewWithinBudget ? (
              <>
                <div className="mt-3">
                  <div className="text-base sm:text-lg font-bold text-zinc-900">
                    {bestNewWithinBudget.p.name} ({bestNewWithinBudget.sku.label})
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                    <span className="text-xs font-medium text-zinc-500">
                      Apple Store直販（新品）
                    </span>
                    <span className="text-xl sm:text-2xl font-bold tabular-nums text-zinc-900">
                      {yen(bestNewWithinBudget.appleNewPrice)}
                    </span>
                    <span className="text-xs font-medium tabular-nums text-[#3d6b4e]">
                      （予算残り {yen(maxPrice - (bestNewWithinBudget.appleNewPrice ?? 0))}）
                    </span>
                  </div>
                </div>
                <p className="mt-3 text-xs sm:text-sm leading-relaxed text-zinc-600">
                  新品・メーカー保証・バッテリー100%で選べる予算内最高性能（
                  {bestNewWithinBudget.score.socLabel}
                  {bestNewWithinBudget.score.ramGb ? ` / RAM ${bestNewWithinBudget.score.ramGb}GB` : ''}
                  ）。
                </p>
              </>
            ) : nearestNewAboveBudget ? (
              <div className="mt-3 text-xs sm:text-sm leading-relaxed text-zinc-600">
                <div className="font-semibold text-zinc-800">
                  予算 {yen(maxPrice)} 以内の現行Apple Store新品はありません
                </div>
                <p className="mt-1.5">
                  あと{' '}
                  <strong className="font-bold tabular-nums text-zinc-900">
                    ＋{yen((nearestNewAboveBudget.appleNewPrice ?? 0) - maxPrice)}
                  </strong>{' '}
                  で{' '}
                  <strong className="font-bold text-zinc-900">
                    {nearestNewAboveBudget.p.name} ({nearestNewAboveBudget.sku.label})
                  </strong>{' '}
                  新品（{yen(nearestNewAboveBudget.appleNewPrice)}）に届きます。
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs sm:text-sm text-zinc-500">
                該当カテゴリで現行販売中の新品モデルデータがありません。
              </p>
            )}
          </div>
          {(bestNewWithinBudget ?? nearestNewAboveBudget) && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2">
              {(() => {
                const target = (bestNewWithinBudget ?? nearestNewAboveBudget)!;
                return (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        addOneToCompare(target.p.id, target.sku.id, target.p.name, target.sku.label)
                      }
                      className={secondaryActionBtnCls}
                    >
                      <span>
                        {sels.some((s) => s.pid === target.p.id)
                          ? '比較リストに追加済'
                          : '＋ 比較リストに追加'}
                      </span>
                    </button>
                    <a
                      href={appleStoreUrlForCategory(target.p.category)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={secondaryActionBtnCls}
                    >
                      <span>Apple Storeで見る</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* 3. キャリア2年返却なら手が届く「ワンランク上の最新機」 */}
        <div className={`${card} flex flex-col justify-between p-5 sm:p-6`}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-700">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-500" />
                キャリア2年返却の最高機
              </span>
              {bestProgramWithinBudget && (
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-zinc-600">
                  性能スコア {bestProgramWithinBudget.score.total}点
                </span>
              )}
            </div>
            {bestProgramWithinBudget && bestProgramWithinBudget.bestCarrierReturn ? (
              <>
                <div className="mt-3">
                  <div className="text-base sm:text-lg font-bold text-zinc-900">
                    {bestProgramWithinBudget.p.name} ({bestProgramWithinBudget.sku.label})
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                    <CarrierBadge id={bestProgramWithinBudget.bestCarrierReturn.cid} small />
                    <span className="text-xl sm:text-2xl font-bold tabular-nums text-zinc-900">
                      実質 {yen(bestProgramWithinBudget.bestCarrierReturn.effectiveCost)}
                    </span>
                    <span className="text-xs text-zinc-500">
                      （月約{yen(Math.round(bestProgramWithinBudget.bestCarrierReturn.effectiveCost / 24))}）
                    </span>
                  </div>
                </div>
                <p className="mt-3 text-xs sm:text-sm leading-relaxed text-zinc-600">
                  一括だと新品 {yen(bestProgramWithinBudget.appleNewPrice)}・中古{' '}
                  {yen(bestProgramWithinBudget.lowestUsedPrice)} の上位機ですが、
                  {CARRIER_META[bestProgramWithinBudget.bestCarrierReturn.cid].label}「
                  {bestProgramWithinBudget.bestCarrierReturn.programName}」なら2年実質{' '}
                  {yen(bestProgramWithinBudget.bestCarrierReturn.effectiveCost)}。
                </p>
              </>
            ) : (
              <p className="mt-3 text-xs sm:text-sm text-zinc-500">
                選択中のカテゴリ・予算条件では、キャリア2年返却プログラムの対象モデルがありません。
              </p>
            )}
          </div>
          {bestProgramWithinBudget && bestProgramWithinBudget.bestCarrierReturn && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() =>
                  addOneToCompare(
                    bestProgramWithinBudget.p.id,
                    bestProgramWithinBudget.sku.id,
                    bestProgramWithinBudget.p.name,
                    bestProgramWithinBudget.sku.label,
                  )
                }
                className={secondaryActionBtnCls}
              >
                <span>
                  {sels.some((s) => s.pid === bestProgramWithinBudget.p.id)
                    ? '比較リストに追加済'
                    : '＋ 比較リストに追加'}
                </span>
              </button>
              <a
                href={CARRIER_STORE_URLS[bestProgramWithinBudget.bestCarrierReturn.cid]}
                target="_blank"
                rel="noopener noreferrer"
                className={secondaryActionBtnCls}
              >
                <span>
                  {CARRIER_META[bestProgramWithinBudget.bestCarrierReturn.cid].label}公式を見る
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            </div>
          )}
        </div>
      </div>

      {/* 予算内スペックランキング一覧 */}
      <div className={`${card} p-5 sm:p-6`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-zinc-900">
              {isEn
                ? `Top ${filteredRanking.length} Highest-Spec Models Under ${yen(maxPrice)}`
                : `予算 ${yen(maxPrice)} 以内のスペック性能ランキング（上位${filteredRanking.length}機種）`}
            </h3>
            <p className="mt-0.5 text-xs sm:text-sm text-zinc-500">
              {t(
                '同一機種で複数の容量が予算内に収まる場合、より大容量のSKUを自動選択してランキングしています。',
                'When multiple storage tiers of the same model fit within your budget, the highest-capacity configuration is selected automatically.',
              )}
            </p>
          </div>
          {filteredRanking.length > 0 && (
            <button
              type="button"
              onClick={compareTopThree}
              className={btnCls}
            >
              <Scale className="h-4 w-4 shrink-0" />
              <span>{t('上位3機種をまとめて横並び比較する', 'Compare Top 3 Side by Side')}</span>
            </button>
          )}
        </div>

        {!filteredRanking.length ? (
          <div className="rounded-2xl bg-[#f5f5f7] p-8 text-center text-sm text-zinc-500">
            {isEn
              ? `No eligible configurations found under ${yen(maxPrice)}. Try increasing your max budget.`
              : `指定した予算（${yen(maxPrice)}）・フィルター条件に一致する製品がありません。予算上限を上げるか、「中古・未使用品を含む」をONにしてください。`}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredRanking.map((item, idx) => {
              const inCompare = sels.some((s) => s.pid === item.p.id);
              return (
                <div
                  key={`${item.p.id}__${item.sku.id}`}
                  className="flex flex-col justify-between rounded-2xl bg-[#f5f5f7]/80 p-4 sm:p-5 transition hover:bg-[#ececef]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-6 min-w-[2rem] shrink-0 items-center justify-center rounded-full bg-white px-2 text-xs font-bold tabular-nums text-zinc-700">
                          #{idx + 1}
                        </span>
                        <CatIcon cat={item.p.category} className="h-4 w-4 shrink-0 text-zinc-400" />
                        <span className="truncate text-sm sm:text-base font-bold text-zinc-900">
                          {item.p.name}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-zinc-600">
                        {t(`スコア ${item.score.total}`, `Score ${item.score.total}`)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span className="rounded-md bg-white px-2 py-0.5 font-medium text-zinc-700">
                        {item.sku.label}
                      </span>
                      <span>{item.score.socLabel}</span>
                      {item.score.ramGb > 0 && <span>・RAM {item.score.ramGb}GB</span>}
                      <span>
                        {isEn
                          ? `· ${item.score.releaseYear} (~${item.score.remainingSupportYears}y support)`
                          : `・${item.score.releaseYear}年（残${item.score.remainingSupportYears}年）`}
                      </span>
                    </div>

                    <div className="mt-3.5 rounded-2xl bg-white p-3.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <span className="text-xs font-medium text-zinc-500">
                            {item.qualifyingRouteLabel}
                          </span>
                          <div className="text-lg sm:text-xl font-bold tabular-nums text-zinc-900">
                            {yen(item.qualifyingPrice)}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs text-zinc-400">{t('予算との差額', 'Under Budget')}</span>
                          <div className="text-xs font-semibold tabular-nums text-[#3d6b4e]">
                            {isEn ? `${yen(maxPrice - item.qualifyingPrice)} left` : `残り ${yen(maxPrice - item.qualifyingPrice)}`}
                          </div>
                        </div>
                      </div>
                      {!isEn ? (
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-zinc-500">
                          <span>中古最安: {yen(item.lowestUsedPrice)}</span>
                          {item.unusedPrice != null && <span>未使用: {yen(item.unusedPrice)}</span>}
                          {item.appleNewPrice != null && (
                            <span>{isEdu ? 'Apple学割' : 'Apple新品'}: {yen(item.appleNewPrice)}</span>
                          )}
                        </div>
                      ) : isEdu && item.sku.regularApplePrice != null && item.sku.eduSavingsAmount != null ? (
                        <div className="mt-2 text-xs font-medium tabular-nums text-[#6D28D9]">
                          Save {yen(item.sku.eduSavingsAmount)} off {yen(item.sku.regularApplePrice)} regular
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        addOneToCompare(item.p.id, item.sku.id, item.p.name, item.sku.label)
                      }
                      className={`${secondaryActionBtnCls} flex-1 ${
                        inCompare
                          ? '!bg-zinc-200/80'
                          : ''
                      }`}
                    >
                      <span>
                        {inCompare
                          ? t('比較リストに追加済', 'In Compare List')
                          : t('＋ 比較リストに追加', '+ Add to Compare')}
                      </span>
                    </button>
                    <a
                      href={isEn ? item.qualifyingUrl : toMoshimoUrl(item.qualifyingUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={secondaryActionBtnCls}
                    >
                      <span>{t('購入先', 'Store')}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});

export const BudgetView = BudgetSearchModal;
export default BudgetSearchModal;

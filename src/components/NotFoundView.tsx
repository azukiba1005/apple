import React, { useMemo, useState } from 'react';
import {
  Apple,
  ArrowRight,
  Cable,
  Calendar,
  Code2,
  Coins,
  Glasses,
  GraduationCap,
  Headphones,
  Laptop,
  LineChart,
  Radar,
  Scale,
  Search,
  Smartphone,
  Sparkles,
  Tablet,
  Tv,
  Wallet,
  Watch,
  X,
} from 'lucide-react';
import type { NewYearSalePhase } from '../../scripts/lib/new-year-sale.mjs';
import {
  buildStorePath,
  extractStorePrefixFromPathname,
  resolveStorePrefix,
  suggestClosestRoutes,
  type RouteSuggestion,
} from '../../scripts/lib/routes.mjs';
import type { PageView, Product, Sku, Tab } from '../App';
import {
  formatStoreMoney,
  projectCatalogForStore,
  translateCategoryLabel,
  translateGenerationText,
  translateProductNameText,
  useStore,
} from '../utils/storeContext';

export interface NotFoundViewProps {
  rawProducts: Product[];
  storeProducts: Product[];
  pathname: string;
  salePhase: NewYearSalePhase;
  onSelectTab: (tab: Tab) => void;
  onNavigateView: (
    view: Exclude<PageView, 'notfound'>,
    section?: string | null,
  ) => void;
  onOpenSingleProductCompare: (
    productId: string,
    options?: { exitEdu?: boolean },
  ) => void;
}

interface SearchableDeviceEntry {
  product: Product;
  displayName: string;
  displayGen: string;
  displayCategory: string;
  minPrice: number | null;
  isDiscontinued: boolean;
  isEduPrice: boolean;
  requiresStandardStore: boolean;
  idSlug: string;
  idCompact: string;
  enNameSlug: string;
  idTokens: string[];
  wordTokens: Set<string>;
  exactIdentifiers: Set<string>;
  searchHaystack: string;
  compactHaystack: string;
}

const CATEGORY_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  iPhone: Smartphone,
  iPad: Tablet,
  'Apple Watch': Watch,
  Mac: Laptop,
  Vision: Glasses,
  AirPods: Headphones,
  'TV & Home': Tv,
  'アクセサリ': Cable,
};

function DeviceCategoryIcon({ cat, className }: { cat: string; className?: string }) {
  const IconComp = CATEGORY_ICON_MAP[cat] ?? Apple;
  return <IconComp className={className} />;
}

function toCleanSlug(input: string): string {
  return String(input ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function compactAlphaNum(input: string): string {
  return String(input ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function computeProductMinPrice(p: Product): number | null {
  let min: number | null = null;
  for (const s of p.skus || []) {
    const applePrice = s.carriers?.apple?.currentPrice;
    const histLast =
      Array.isArray(s.priceHistory) && s.priceHistory.length > 0
        ? s.priceHistory[s.priceHistory.length - 1]?.appleStorePrice
        : null;
    const candidate =
      typeof applePrice === 'number' && applePrice > 0
        ? applePrice
        : typeof histLast === 'number' && histLast > 0
          ? histLast
          : null;
    if (candidate != null && (min === null || candidate < min)) {
      min = candidate;
    }
  }
  return min;
}

const URL_SLUG_STOPWORDS = new Set([
  'unknown',
  'notfound',
  'not',
  'found',
  'error',
  '404',
  'page',
  'html',
  'htm',
  'index',
  'test',
  'foo',
  'bar',
  'baz',
  'api',
  'v1',
  'v2',
  'docs',
  'doc',
  'terms',
  'privacy',
  'policy',
  'budget',
  'yosan',
  'timeline',
  'history',
  'fx',
  'usd',
  'jpy',
  'event',
  'events',
  'sale',
  'hatsuuri',
  'hatsuuri2027',
  'hatsuuri2026',
  'shingakki',
  'shingakki2026',
  'gakusei',
  'gakusei2026',
  'edu',
  'refurb',
  'refurbish',
  'refurbished',
  'seibi',
  'developers',
  'developer',
  'portal',
  'mcp',
]);

const PRODUCT_SIGNAL_TOKENS = new Set([
  'iphone',
  'ipad',
  'mac',
  'macbook',
  'imac',
  'macmini',
  'macstudio',
  'macpro',
  'powerbook',
  'ibook',
  'powermac',
  'emac',
  'watch',
  'applewatch',
  'airpods',
  'airtag',
  'homepod',
  'homeview',
  'appletv',
  'vision',
  'pencil',
  'studio',
  'display',
  'xdr',
  'm1',
  'm2',
  'm3',
  'm4',
  'm5',
  'm6',
  'a14',
  'a15',
  'a16',
  'a17',
  'a18',
  'a19',
  'a20',
]);

function matchDevicesFromSubPath(
  restPath: string,
  catalog: SearchableDeviceEntry[],
): SearchableDeviceEntry[] {
  let raw = String(restPath || '').trim();
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  raw = raw.replace(/^\/+|\/+$/g, '').replace(/\.html?$/i, '').trim();
  if (!raw) return [];

  const urlSlug = toCleanSlug(raw);
  const urlCompact = compactAlphaNum(raw);
  if (!urlSlug || URL_SLUG_STOPWORDS.has(urlSlug) || URL_SLUG_STOPWORDS.has(urlCompact)) {
    return [];
  }

  const rawTokens = urlSlug
    .split('-')
    .filter((tok) => tok && !URL_SLUG_STOPWORDS.has(tok) && (tok.length >= 2 || /^\d+$/.test(tok)));

  const hasProductSignal =
    rawTokens.some((tok) => PRODUCT_SIGNAL_TOKENS.has(tok) || /^(?:m\d|a\d{2}|s\d{1,2})$/i.test(tok)) ||
    /^(?:iphone|ipad|mac|watch|airpods|airtag|homepod|vision|pencil|studio)/i.test(urlCompact);

  const scored: { entry: SearchableDeviceEntry; score: number }[] = [];

  for (const entry of catalog) {
    let score = 0;

    // 1) ID または英名スラッグの完全一致（例: /iphone-16, /macbook-neo）
    if (
      entry.idSlug === urlSlug ||
      entry.enNameSlug === urlSlug ||
      (urlCompact.length >= 5 && entry.idCompact === urlCompact)
    ) {
      score = 1000;
    } else if (urlCompact.length >= 5 && entry.exactIdentifiers.has(urlCompact)) {
      // 2) 内部識別子 (iPhone17,3) や部品番号 (MC700J/A) 完全一致
      score = 960;
    } else if (
      urlSlug.length >= 5 &&
      (entry.idSlug.startsWith(`${urlSlug}-`) || entry.enNameSlug.startsWith(`${urlSlug}-`))
    ) {
      // 3) ID 前方一致（例: /iphone-16 -> iphone-16-pro, iphone-16-plus）
      score = 860 - Math.min(80, Math.max(0, entry.idSlug.length - urlSlug.length));
    } else if (rawTokens.length >= 2 && hasProductSignal) {
      // 4) 複数トークンすべて一致（例: /en/macbook-air-m5 -> macbook-air-13-inch-m5, macbook-air-15-inch-m5）
      const allMatched = rawTokens.every((tok) => entry.wordTokens.has(tok));
      if (allMatched) {
        const extraPenalty = Math.max(0, entry.idTokens.length - rawTokens.length) * 6;
        score = 780 + rawTokens.length * 20 - extraPenalty;
      }
    } else if (rawTokens.length === 1 && PRODUCT_SIGNAL_TOKENS.has(rawTokens[0])) {
      // 5) 単一製品ファミリー名（例: /iphone, /macbook, /airpods）
      if (entry.wordTokens.has(rawTokens[0]) || entry.idCompact.startsWith(rawTokens[0])) {
        score = 620;
      }
    }

    if (score >= 600) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.entry.requiresStandardStore !== b.entry.requiresStandardStore) {
      return a.entry.requiresStandardStore ? 1 : -1;
    }
    if (a.entry.isDiscontinued !== b.entry.isDiscontinued) {
      return a.entry.isDiscontinued ? 1 : -1;
    }
    return String(b.entry.product.releaseDate ?? '').localeCompare(
      String(a.entry.product.releaseDate ?? ''),
    );
  });

  return scored.slice(0, 4).map((x) => x.entry);
}

function searchDevicesByQuery(
  query: string,
  catalog: SearchableDeviceEntry[],
): SearchableDeviceEntry[] {
  const norm = String(query || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
  if (!norm) return [];

  const terms = norm.split(/[\s/+,]+/).filter(Boolean);
  if (terms.length === 0) return [];
  const querySlug = toCleanSlug(norm);
  const queryCompact = compactAlphaNum(norm);

  const scored: { entry: SearchableDeviceEntry; score: number }[] = [];

  for (const entry of catalog) {
    const matchesAll = terms.every((term) => {
      const termCompact = compactAlphaNum(term);
      return (
        entry.searchHaystack.includes(term) ||
        (termCompact.length >= 2 && entry.compactHaystack.includes(termCompact))
      );
    });
    if (!matchesAll) continue;

    let score = 500;
    if (entry.idSlug === querySlug || entry.enNameSlug === querySlug) {
      score = 1000;
    } else if (queryCompact.length >= 4 && entry.exactIdentifiers.has(queryCompact)) {
      score = 970;
    } else if (
      entry.displayName.toLowerCase() === norm ||
      entry.idCompact === queryCompact
    ) {
      score = 950;
    } else if (
      entry.displayName.toLowerCase().startsWith(norm) ||
      (querySlug.length >= 3 && entry.idSlug.startsWith(querySlug))
    ) {
      score = 860;
    } else if (terms.every((t) => entry.wordTokens.has(t))) {
      score = 780 - Math.min(60, entry.idTokens.length * 4);
    }

    if (!entry.isDiscontinued) score += 25;
    if (!entry.requiresStandardStore) score += 10;

    scored.push({ entry, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(b.entry.product.releaseDate ?? '').localeCompare(
      String(a.entry.product.releaseDate ?? ''),
    );
  });

  return scored.slice(0, 8).map((x) => x.entry);
}

export const NotFoundView = React.memo(function NotFoundView({
  rawProducts,
  storeProducts,
  pathname,
  salePhase,
  onSelectTab,
  onNavigateView,
  onOpenSingleProductCompare,
}: NotFoundViewProps) {
  const { locale, currency, isEdu, prefix, buildPath, t } = useStore();
  const [searchQuery, setSearchQuery] = useState('');

  const storeInfo = useMemo(
    () => extractStorePrefixFromPathname(pathname || '/'),
    [pathname],
  );

  // 英語モードではパーセントエンコード日本語が混入しないよう生の ASCII pathname を優先表示
  const displayPathname = useMemo(() => {
    const raw = pathname || '/';
    if (locale === 'en') return raw;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }, [pathname, locale]);

  // 類似 URL サジェスト（該当候補が 1 件以上あるときのみ表示）
  const routeSuggestions = useMemo<RouteSuggestion[]>(
    () =>
      suggestClosestRoutes(storeInfo.restPath, {
        prefix,
        locale,
        limit: 3,
      }),
    [storeInfo.restPath, prefix, locale],
  );

  // 学割モード時でも学割対象外モデル（iPhone等）を検索ヒットできるよう通常ストア投影カタログも保持
  const searchableCatalog = useMemo<SearchableDeviceEntry[]>(() => {
    const eduMap = new Map<string, Product>();
    for (const p of storeProducts) {
      eduMap.set(p.id, p);
    }

    const standardProjected = isEdu
      ? projectCatalogForStore(rawProducts, { locale, isEdu: false })
      : storeProducts;
    const rawMap = new Map<string, Product>();
    for (const p of rawProducts) {
      rawMap.set(p.id, p);
    }

    const seen = new Set<string>();
    const entries: SearchableDeviceEntry[] = [];

    const pushEntry = (projProd: Product, isEduEligibleInCurrentMode: boolean) => {
      if (seen.has(projProd.id)) return;
      seen.add(projProd.id);

      const rawP = rawMap.get(projProd.id) ?? projProd;
      const enName = translateProductNameText(rawP.name, 'en');
      const enGen = translateGenerationText(rawP.generation, 'en');
      const displayName =
        locale === 'en' ? enName : translateProductNameText(projProd.name, locale);
      const displayGen =
        locale === 'en' ? enGen : translateGenerationText(projProd.generation, locale);
      const displayCategory = translateCategoryLabel(projProd.category, locale);

      const exactIdentifiers = new Set<string>();
      const rawIdentifier = String(rawP.specs?.identifier ?? '');
      for (const idPart of rawIdentifier.split(/[;,/\s]+/)) {
        const c = compactAlphaNum(idPart);
        if (c) exactIdentifiers.add(c);
      }
      const rawModelNums = String(rawP.specs?.modelNumbers ?? '');
      for (const mPart of rawModelNums.split(/[;,/\s]+/)) {
        const c = compactAlphaNum(mPart);
        if (c) exactIdentifiers.add(c);
      }
      const partNumList: string[] = [];
      for (const sku of rawP.skus || []) {
        for (const pn of sku.partNumbers || []) {
          partNumList.push(pn);
          const c = compactAlphaNum(pn);
          if (c) exactIdentifiers.add(c);
        }
      }

      const idSlug = toCleanSlug(rawP.id);
      const enNameSlug = toCleanSlug(enName);
      const idTokens = idSlug.split('-').filter(Boolean);
      const socStr = String(rawP.specs?.soc ?? '');
      const cpuStr = String(rawP.specs?.cpu ?? '');

      const wordTokens = new Set<string>([
        ...idTokens,
        ...enNameSlug.split('-').filter(Boolean),
        ...toCleanSlug(enGen).split('-').filter(Boolean),
        ...toCleanSlug(socStr).split('-').filter(Boolean),
        ...Array.from(exactIdentifiers),
      ]);

      // "MacBook Air" -> "mba" 略称検索サポート
      if (/^macbook\s+air\b/i.test(enName)) wordTokens.add('mba');
      if (/^macbook\s+pro\b/i.test(enName)) wordTokens.add('mbp');

      const searchParts = [
        rawP.id,
        enName,
        enGen,
        translateCategoryLabel(rawP.category, 'en'),
        socStr,
        cpuStr,
        rawIdentifier,
        rawModelNums,
        partNumList.join(' '),
        ...(locale === 'ja' ? [rawP.name, rawP.generation, rawP.category] : []),
        /^macbook\s+air\b/i.test(enName) ? 'mba' : '',
        /^macbook\s+pro\b/i.test(enName) ? 'mbp' : '',
      ];
      const searchHaystack = searchParts.join(' ').normalize('NFKC').toLowerCase();
      const compactHaystack = compactAlphaNum(searchHaystack);

      entries.push({
        product: projProd,
        displayName,
        displayGen,
        displayCategory,
        minPrice: computeProductMinPrice(projProd),
        isDiscontinued: Boolean(projProd.isDiscontinued),
        isEduPrice: isEdu && isEduEligibleInCurrentMode,
        requiresStandardStore: isEdu && !isEduEligibleInCurrentMode,
        idSlug,
        idCompact: compactAlphaNum(rawP.id),
        enNameSlug,
        idTokens,
        wordTokens,
        exactIdentifiers,
        searchHaystack,
        compactHaystack,
      });
    };

    for (const p of storeProducts) {
      pushEntry(p, true);
    }
    if (isEdu) {
      for (const p of standardProjected) {
        if (!eduMap.has(p.id)) {
          pushEntry(p, false);
        }
      }
    }

    return entries;
  }, [rawProducts, storeProducts, isEdu, locale]);

  const urlMatchedDevices = useMemo(
    () => matchDevicesFromSubPath(storeInfo.restPath, searchableCatalog),
    [storeInfo.restPath, searchableCatalog],
  );

  const queryTrimmed = searchQuery.trim();
  const queryResults = useMemo(
    () => (queryTrimmed ? searchDevicesByQuery(queryTrimmed, searchableCatalog) : []),
    [queryTrimmed, searchableCatalog],
  );

  const handleRouteSuggestionClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    suggestion: RouteSuggestion,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (suggestion.view === 'app') {
      onSelectTab(suggestion.tab);
    } else {
      onNavigateView(suggestion.view);
    }
  };

  const handleDeviceClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    item: SearchableDeviceEntry,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onOpenSingleProductCompare(item.product.id, {
      exitEdu: item.requiresStandardStore,
    });
  };

  const buildSingleCompareHref = (item: SearchableDeviceEntry): string => {
    const targetPref = item.requiresStandardStore
      ? resolveStorePrefix(locale, false)
      : prefix;
    return `${buildStorePath(targetPref, '/')}?compare=${encodeURIComponent(item.product.id)}`;
  };

  const recoveryCards: {
    key: string;
    href: string;
    icon: React.ReactNode;
    title: string;
    desc: string;
    badge?: string;
    badgeTone?: 'blue' | 'purple';
    onActivate: () => void;
  }[] = [
    {
      key: 'compare',
      href: buildPath('/'),
      icon: <Scale className="h-5 w-5" />,
      title: t('モデル比較', 'Model Compare'),
      desc: t(
        '歴代モデルの61項目スペック・直販/キャリア実質額・中古相場を横並び比較',
        'Compare 61 hardware specs, retail prices, and market values side by side',
      ),
      onActivate: () => onSelectTab('compare'),
    },
    {
      key: 'budget',
      href: buildPath('/budget/'),
      icon: <Wallet className="h-5 w-5" />,
      title: t('予算から探す', 'Find by Budget'),
      desc: t(
        '上限予算から買える最も高性能なApple製品をスコア順に逆算検索',
        'Reverse-search the highest-spec Apple devices within your target budget',
      ),
      onActivate: () => onSelectTab('budget'),
    },
    {
      key: 'refurbished',
      href: buildPath('/refurbished/'),
      icon: <Apple className="h-5 w-5" />,
      title: t('認定整備済品', 'Certified Refurbished'),
      desc: t(
        'Apple公式の認定整備済品リアルタイム在庫・割引率と中古最安値を比較',
        'Track live Apple Certified Refurbished stock and savings rates',
      ),
      onActivate: () => onSelectTab('refurbished'),
    },
    {
      key: 'event',
      href: buildPath('/event/'),
      icon: <Calendar className="h-5 w-5" />,
      title: t(
        'セール・イベント案内＆過去アーカイブ',
        'Sale Events & Past Archives',
      ),
      desc: t(
        'Appleの初売り・新学期学割キャンペーンの損得早見表と歴代実績アーカイブ',
        'Apple New Year Sale & Back to School net price comparisons and archives',
      ),
      ...(salePhase === 'active'
        ? { badge: t('開催中', 'Live Now'), badgeTone: 'blue' as const }
        : salePhase === 'preview'
          ? { badge: t('開催予告', 'Upcoming'), badgeTone: 'blue' as const }
          : {}),
      onActivate: () => onSelectTab('event'),
    },
    {
      key: 'timeline',
      href: buildPath('/timeline/'),
      icon: <LineChart className="h-5 w-5" />,
      title: t('価格改定タイムライン', 'Price Revision Timeline'),
      desc: t(
        '発売時価格からの値上げ・値下げ履歴と価格推移チャートを時系列で確認',
        'Explore chronological price hikes, cuts, and historical price charts',
      ),
      onActivate: () => onSelectTab('timeline'),
    },
    {
      key: 'fx',
      href: buildPath('/fx/'),
      icon: <Coins className="h-5 w-5" />,
      title: t('発売時価格×為替分析', 'Launch Price & FX Analysis'),
      desc: t(
        '米国ドル価格と日本円定価から算出したApple独自為替レートと実勢レートの乖離分析',
        'Analyze implied Apple JPY/USD exchange rates against market FX history',
      ),
      onActivate: () => onSelectTab('fx'),
    },
    {
      key: 'developers',
      href: buildPath('/developers/'),
      icon: <Code2 className="h-5 w-5" />,
      title: t('API・開発者コンソール', 'API & Developer Console'),
      desc: t(
        '公開REST API v1・公式リモートMCPサーバーの仕様書とAPIキー発行管理',
        'Public REST API v1 & Remote MCP documentation and API key console',
      ),
      onActivate: () => onNavigateView('developers'),
    },
  ];

  const renderDeviceRow = (item: SearchableDeviceEntry) => {
    const minPriceStr =
      item.minPrice != null
        ? locale === 'en'
          ? `From ${formatStoreMoney(item.minPrice, currency)}`
          : `${formatStoreMoney(item.minPrice, currency)}〜`
        : null;

    return (
      <a
        key={item.product.id}
        href={buildSingleCompareHref(item)}
        onClick={(e) => handleDeviceClick(e, item)}
        className="group flex items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/75 px-3.5 py-3 transition hover:border-[#0071e3]/30 hover:bg-white hover:shadow-sm"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
              item.isEduPrice
                ? 'bg-[#6D28D9]/10 text-[#6D28D9]'
                : 'bg-white text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.05)] group-hover:text-[#0071e3]'
            }`}
          >
            <DeviceCategoryIcon cat={item.product.category} className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold tracking-tight text-[#1d1d1f] group-hover:text-[#0071e3]">
                {item.displayName}
              </span>
              {item.requiresStandardStore && (
                <span className="inline-flex shrink-0 items-center rounded-full bg-black/[0.06] px-2 py-0.5 text-[10px] font-semibold text-[#424245]">
                  {t('通常ストアで表示', 'Open in Standard Store')}
                </span>
              )}
              {item.isEduPrice && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#6D28D9]/10 px-2 py-0.5 text-[10px] font-semibold text-[#6D28D9]">
                  <GraduationCap className="h-2.5 w-2.5" />
                  <span>{t('学割対応', 'Edu Price')}</span>
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6e6e73]">
              <span>{item.displayCategory}</span>
              {item.displayGen && (
                <>
                  <span aria-hidden="true" className="text-black/20">
                    ·
                  </span>
                  <span className="truncate">{item.displayGen}</span>
                </>
              )}
              {item.isDiscontinued && (
                <>
                  <span aria-hidden="true" className="text-black/20">
                    ·
                  </span>
                  <span>{t('販売終了モデル', 'Discontinued')}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {minPriceStr && (
            <span className="text-xs font-semibold tabular-nums text-[#1d1d1f] sm:text-sm">
              {minPriceStr}
            </span>
          )}
          <ArrowRight className="h-4 w-4 text-[#86868b] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0071e3]" />
        </div>
      </a>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-2 sm:py-6">
      {/* 1. メイン Liquid Glass ヒーローカード */}
      <section className="liquid-glass relative overflow-hidden rounded-3xl p-6 text-center sm:p-10">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-24 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full blur-3xl ${
            isEdu ? 'bg-[#6D28D9]/[0.08]' : 'bg-[#0071e3]/[0.08]'
          }`}
        />

        <div className="relative flex flex-col items-center">
          <div
            className={`mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl ring-8 ${
              isEdu
                ? 'bg-[#6D28D9]/10 text-[#6D28D9] ring-[#6D28D9]/[0.04]'
                : 'bg-[#0071e3]/10 text-[#0071e3] ring-[#0071e3]/[0.04]'
            }`}
          >
            <Radar className="h-7 w-7" />
          </div>

          <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] bg-[#f5f5f7] px-3 py-1 text-xs font-semibold tracking-tight text-[#424245]">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isEdu ? 'bg-[#6D28D9]' : 'bg-[#0071e3]'
                }`}
              />
              <span>404 Not Found</span>
            </span>
            {isEdu && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#6D28D9]/10 px-2.5 py-1 text-xs font-semibold text-[#6D28D9]">
                <GraduationCap className="h-3.5 w-3.5" />
                <span>{t('学割ストアモード', 'Education Store')}</span>
              </span>
            )}
          </div>

          <h1 className="mt-3.5 text-xl font-semibold tracking-tight text-[#1d1d1f] sm:text-3xl">
            {t(
              'お探しのページは見つかりませんでした。',
              'The page you’re looking for can’t be found.',
            )}
          </h1>

          <p className="mx-auto mt-2.5 max-w-xl text-xs leading-relaxed text-[#6e6e73] sm:text-sm">
            {t(
              'AirTag の「探す」でも、このURLの場所は特定できませんでした。URLに打ち間違いがないかご確認いただくか、下の製品検索・主要ページからお探しください。',
              'Even Find My with AirTag couldn’t pinpoint a page at this URL. Check the address for typos, or search for an Apple device below.',
            )}
          </p>

          <div className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-black/[0.06] bg-[#f5f5f7]/90 px-3.5 py-1.5 text-xs text-[#6e6e73]">
            <span className="shrink-0 font-medium text-[#86868b]">URL</span>
            <code className="truncate font-mono text-[11.5px] font-medium text-[#1d1d1f]">
              {displayPathname}
            </code>
          </div>
        </div>
      </section>

      {/* 2. 類似URLサジェスト枠（該当候補が1件以上あるときのみ表示） */}
      {routeSuggestions.length > 0 && (
        <section className="apple-card rounded-3xl p-5 sm:p-6">
          <div className="mb-3.5 flex items-center gap-2">
            <Sparkles
              className={`h-4 w-4 shrink-0 ${
                isEdu ? 'text-[#6D28D9]' : 'text-[#0071e3]'
              }`}
            />
            <h2 className="text-sm font-semibold tracking-tight text-[#1d1d1f] sm:text-base">
              {t(
                'もしかしてこちらのページですか？',
                'Did you mean one of these pages?',
              )}
            </h2>
          </div>

          <div
            className={`grid gap-3 ${
              routeSuggestions.length === 1
                ? 'grid-cols-1'
                : routeSuggestions.length === 2
                  ? 'sm:grid-cols-2'
                  : 'sm:grid-cols-3'
            }`}
          >
            {routeSuggestions.map((item) => (
              <a
                key={item.id}
                href={item.path}
                onClick={(e) => handleRouteSuggestionClick(e, item)}
                className="group flex flex-col justify-between rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/75 p-4 transition hover:-translate-y-0.5 hover:border-[#0071e3]/35 hover:bg-white hover:shadow-sm"
              >
                <div>
                  <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#0071e3] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    {item.path}
                  </span>
                  <h3 className="mt-2 text-sm font-semibold leading-snug tracking-tight text-[#1d1d1f] group-hover:text-[#0071e3]">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6e6e73]">
                    {item.description}
                  </p>
                </div>

                <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#0071e3]">
                  <span>{t('このページを開く', 'Open Page')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* 3. 製品クイック検索 ＆ URLスラッグ自動一致候補 */}
      <section className="apple-card rounded-3xl p-5 sm:p-6">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-[#1d1d1f] sm:text-base">
              {t('製品をクイック検索して比較する', 'Quick Device Search')}
            </h2>
            <p className="mt-0.5 text-xs text-[#6e6e73]">
              {t(
                '機種を選択すると、その1機種のみの単体スペック・価格シートをすぐに開きます。',
                'Select any Apple model to open its standalone spec & pricing sheet.',
              )}
            </p>
          </div>
          <span className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[11px] font-medium tabular-nums text-[#6e6e73]">
            {t(
              `${searchableCatalog.length}モデル収録`,
              `${searchableCatalog.length} models indexed`,
            )}
          </span>
        </div>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86868b]"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(
              '製品名・チップ（M5 / A18）・型番（J/A・A番号）で検索...',
              'Search by device name, chip (M5 / A18), or model/part number...',
            )}
            aria-label={t('Apple製品を検索', 'Search Apple devices')}
            className="w-full rounded-2xl border border-black/[0.08] bg-[#f5f5f7] py-3 pl-10 pr-10 text-base sm:text-sm font-medium text-[#1d1d1f] placeholder:text-[#86868b] outline-none transition focus:border-[#0071e3] focus:bg-white focus:ring-4 focus:ring-[#0071e3]/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('検索語句をクリア', 'Clear search')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#86868b] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* 検索入力中: リアルタイム検索結果（最大8件） */}
        {queryTrimmed ? (
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between px-1 text-xs text-[#6e6e73]">
              <span className="font-medium">
                {t('検索結果', 'Search Results')}
              </span>
              {queryResults.length > 0 && (
                <span>
                  {t(
                    `上位 ${queryResults.length} 件を表示中`,
                    `Showing top ${queryResults.length}`,
                  )}
                </span>
              )}
            </div>
            {queryResults.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {queryResults.map(renderDeviceRow)}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#f5f5f7] px-4 py-6 text-center text-xs text-[#6e6e73]">
                {t(
                  '一致する製品が見つかりませんでした。別のキーワードやチップ名でお試しください。',
                  'No matching Apple devices found. Try another model name, chip, or part number.',
                )}
              </div>
            )}
          </div>
        ) : (
          /* 未入力時: URLからトークン一致した製品候補があれば最大4件を初期表示 */
          urlMatchedDevices.length > 0 && (
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center gap-1.5 px-1 text-xs font-semibold text-[#424245]">
                <Sparkles
                  className={`h-3.5 w-3.5 ${
                    isEdu ? 'text-[#6D28D9]' : 'text-[#0071e3]'
                  }`}
                />
                <span>
                  {t('URLに近い製品候補', 'Devices matching this URL')}
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {urlMatchedDevices.map(renderDeviceRow)}
              </div>
            </div>
          )
        )}
      </section>

      {/* 4. 主要ページへの復帰カードグリッド */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold tracking-tight text-[#1d1d1f] sm:text-base">
            {t('主要ページから探す', 'Explore Apple Price Atlas')}
          </h2>
          {prefix && (
            <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#6e6e73]">
              {prefix}/
            </span>
          )}
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {recoveryCards.map((item) => (
            <a
              key={item.key}
              href={item.href}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                item.onActivate();
              }}
              className="apple-card group flex flex-col justify-between rounded-3xl p-5 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl transition ${
                      isEdu
                        ? 'bg-[#f5f5f7] text-[#1d1d1f] group-hover:bg-[#6D28D9]/10 group-hover:text-[#6D28D9]'
                        : 'bg-[#f5f5f7] text-[#1d1d1f] group-hover:bg-[#0071e3]/10 group-hover:text-[#0071e3]'
                    }`}
                  >
                    {item.icon}
                  </span>
                  {item.badge && (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        item.badgeTone === 'purple'
                          ? 'bg-[#6D28D9]/10 text-[#6D28D9]'
                          : 'bg-[#0071e3]/10 text-[#0071e3]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>

                <h3 className="mt-3 text-base font-semibold leading-snug tracking-tight text-[#1d1d1f] group-hover:text-[#0071e3]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#6e6e73]">
                  {item.desc}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[11px] text-[#86868b]">
                  {item.href}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071e3]">
                  <span>{t('開く', 'Open')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
});

export default NotFoundView;

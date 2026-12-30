import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, LineChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import {
  Coins, FileSpreadsheet,
} from 'lucide-react';
import {
  buildDeviceTimeline,
  card,
  carrierColor,
  compareProducts,
  CurrentFxFairnessBadge,
  downloadXlsx,
  EmptyNote,
  excelBtnCls,
  fairJpyVal,
  FxRatePairChip,
  impliedRate,
  lastOf,
  marketRate,
  pricedSkus,
  ProductSkuPicker,
  rateDiffVal,
  SectionTitle,
  Segmented,
  signedPct,
  signedRate,
  sortCategories,
  useChartColors,
  useDark,
  ymJp,
  type PricePoint,
  type Product,
  type Sel,
  type XlsCell,
} from '../App';
import {
  formatSignedStoreMoney,
  formatStoreAxis,
  formatStoreMoney,
  translateCategoryLabel,
  translatePriceEventText,
  useStore,
} from '../utils/storeContext';

const jpyOf = (pt: PricePoint) => pt.jpyStorePrice ?? pt.appleStorePrice;
const jpyFixed = (n: number | null | undefined) => formatStoreMoney(n, 'JPY');
const jpySignedFixed = (n: number) => formatSignedStoreMoney(n, 'JPY');
const jpyAxisFixed = (v: number) => formatStoreAxis(v, 'JPY');
const usdFixed = (n: number | null | undefined) =>
  n != null && Number.isFinite(n) ? `$${Math.round(n).toLocaleString('en-US')}` : '—';

function JpyDeltaBadge({ diff, base }: { diff: number; base: number }) {
  const pct = base ? (diff / base) * 100 : 0;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-zinc-700">
      {jpySignedFixed(diff)} ({signedPct(pct)})
    </span>
  );
}

/* =====================================================================================
 * 7. タブ3: 発売時価格 vs 為替レート分析
 * ===================================================================================== */

function verdict(prev: PricePoint, cur: PricePoint, isEn = false): { text: string; tone: 'up' | 'down' | 'flat' } {
  if (prev.usdPrice == null || cur.usdPrice == null) return { text: isEn ? 'No USD price data' : 'USD価格データなし', tone: 'flat' };
  const du = cur.usdPrice - prev.usdPrice, dj = jpyOf(cur) - jpyOf(prev);
  if (du === 0 && dj > 0) return { text: isEn ? 'USD unchanged / JPY hiked (FX pass-through)' : 'USD据え置き／円建てのみ値上げ（為替の転嫁）', tone: 'up' };
  if (du > 0 && dj > 0) return { text: isEn ? 'Base USD price increased' : 'ドル建て価格自体が値上げ', tone: 'up' };
  if (du === 0 && dj < 0) return { text: isEn ? 'USD unchanged / JPY cut' : 'USD据え置き／円建てのみ値下げ', tone: 'down' };
  if (du < 0 && dj < 0) return { text: isEn ? 'Both USD & JPY reduced (older gen cut)' : 'ドル建て・円建てとも値下げ（型落ち等）', tone: 'down' };
  if (du < 0 && dj >= 0) return { text: isEn ? 'USD reduced, JPY held/hiked (weak yen absorbed)' : 'ドルは値下げだが円建ては据え置き以上（円安を吸収）', tone: 'up' };
  if (du > 0 && dj <= 0) return { text: isEn ? 'USD increased, JPY held/cut' : 'ドルは値上げだが円建ては据え置き以下（円高/調整）', tone: 'down' };
  return { text: isEn ? 'No change' : '変動なし', tone: 'flat' };
}

export const LaunchFxView = React.memo(function LaunchFxView({ products, toast }: { products: Product[]; toast: (m: string) => void }) {
  const { t } = useStore();
  const priced = products.filter((p) => pricedSkus(p).some((s) => s.priceHistory.some((h) => h.usdPrice)));
  return priced.length ? (
    <FxInner products={priced} toast={toast} />
  ) : (
    <EmptyNote text={t('USD価格つきの機種がありません', 'No models with USD pricing data')} />
  );
});
export const FxView = LaunchFxView;

function FxInner({ products, toast }: { products: Product[]; toast: (m: string) => void }) {
  const c = useChartColors();
  const dark = useDark();
  const { locale, t, catLabel } = useStore();
  const isEn = locale === 'en';
  const cats = useMemo(() => sortCategories(Array.from(new Set(products.map((x) => x.category)))), [products]);
  const [catSel, setCat] = useState<string>(cats[0]);
  const cat = cats.includes(catSel) ? catSel : cats[0];
  const [sel, setSel] = useState<Sel>({ pid: products[0].id, sid: pricedSkus(products[0])[0].id });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const toLaunchRow = (pr: Product) => {
    const ps = pricedSkus(pr)[0];
    const pt = ps.priceHistory[0];
    const curPt = lastOf(ps.priceHistory);
    const ar = impliedRate(pt);
    const mr = marketRate(pt);
    const diff = rateDiffVal(pt);
    const fair = fairJpyVal(curPt);
    return {
      id: pr.id, category: pr.category, name: pr.name, sku: ps.label, date: pt.date,
      jpy: jpyOf(pt), usd: pt.usdPrice, fx: mr, apple: ar, rateDiff: diff,
      currentFairJpy: fair, curPt, pt,
      premium: ar && mr ? (ar / mr - 1) * 100 : undefined,
      premiumRatio: ar && mr ? ar / mr - 1 : undefined,
    };
  };

  const launchRows = products.filter((x) => x.category === cat).sort(compareProducts).map(toLaunchRow);
  const pickedLaunch = useMemo(
    () => products.filter((x) => selectedIds.has(x.id)).sort(compareProducts).map(toLaunchRow),
    [products, selectedIds],
  );
  const targetLaunch = pickedLaunch.length > 0 ? pickedLaunch : launchRows;
  const allCatSelected = launchRows.length > 0 && launchRows.every((r) => selectedIds.has(r.id));

  const toggleLaunchOne = (id: string) => setSelectedIds((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleLaunchCat = () => setSelectedIds((cur) => {
    const next = new Set(cur);
    if (allCatSelected) launchRows.forEach((r) => next.delete(r.id));
    else launchRows.forEach((r) => next.add(r.id));
    return next;
  });

  const exportLaunchExcel = () => {
    if (!targetLaunch.length) return;
    const rows: XlsCell[][] = [
      isEn
        ? ['Category', 'Model', 'SKU', 'Launch Date', 'Japan Price (JPY, tax incl.)', 'U.S. Price (USD)', 'Market USD/JPY', 'Implied Apple Rate (JPY/$)', 'FX Premium']
        : ['カテゴリ', 'モデル', 'SKU', '発売日', '日本価格(税込)', 'USD価格', '市場為替(円/$)', 'Appleレート(円/$)', '為替比プレミアム'],
    ];
    targetLaunch.forEach((r) => {
      rows.push([
        translateCategoryLabel(r.category, locale), r.name, r.sku, r.date,
        { v: r.jpy, k: 'yen' },
        r.usd != null ? (isEn ? usdFixed(r.usd) : { v: r.usd, k: 'int' }) : '—',
        r.fx != null ? { v: r.fx, k: 'dec' } : '—',
        r.apple != null ? { v: r.apple, k: 'dec' } : '—',
        r.premiumRatio != null ? { v: r.premiumRatio, k: 'pct' } : '—',
      ]);
    });
    const today = new Date().toISOString().slice(0, 10);
    downloadXlsx(`apple-fx-launch-${today}.xlsx`, [{ name: t('発売時価格と為替', 'Launch Price & FX'), rows, freezeRows: 1 }]);
    toast(
      pickedLaunch.length
        ? t(
            `選択した${pickedLaunch.length}機種をExcelでダウンロードしました`,
            `Downloaded ${pickedLaunch.length} selected models (.xlsx)`,
          )
        : t(
            `${cat} (${targetLaunch.length}機種)をExcelでダウンロードしました`,
            `Downloaded ${catLabel(cat)} (${targetLaunch.length} models) (.xlsx)`,
          ),
    );
  };

  const p = products.find((x) => x.id === sel.pid) ?? products[0];
  const sku = pricedSkus(p).find((s) => s.id === sel.sid) ?? pricedSkus(p)[0];
  const h = sku.priceHistory;
  const tl = useMemo(() => buildDeviceTimeline(p, sku), [p, sku]);
  const b = h[0];
  const bJpy = jpyOf(b);
  const bAr = impliedRate(b);
  const idx = tl.points.map((item) => {
    const x = item.pt;
    return {
      t: item.t,
      jpyIdx: (jpyOf(x) / bJpy) * 100,
      usdIdx: x.usdPrice && b.usdPrice ? (x.usdPrice / b.usdPrice) * 100 : null,
      marketFxIdx: x.exchangeRate && b.exchangeRate ? (x.exchangeRate / b.exchangeRate) * 100 : null,
      appleRateIdx: bAr && impliedRate(x) ? (impliedRate(x)! / bAr) * 100 : null,
    };
  });
  const tip = { background: c.tipBg, border: 'none', borderRadius: 12, color: c.text, boxShadow: '0 4px 16px rgba(0,0,0,0.12)' };

  const exportBreakdownExcel = () => {
    const rows: XlsCell[][] = [
      isEn
        ? [
            'Date', 'Model', 'SKU', 'Event', 'Japan Price (JPY, tax incl.)', 'JPY Delta', 'JPY Index (Launch=100)',
            'U.S. Price (USD)', 'USD Index (Launch=100)', 'Market USD/JPY', 'Implied Apple Rate (JPY/$)', 'Revision Driver Verdict',
          ]
        : [
            '日付', '機種', 'SKU', 'イベント', '日本価格(税込)', '前回比差額(円)', '円価格指数(発売時=100)',
            'USD価格', 'USD指数(発売時=100)', '市場為替(円/$)', 'Appleレート(円/$)', '改定要因の判定',
          ],
    ];
    h.forEach((pt, i) => {
      const prev = i > 0 ? h[i - 1] : null;
      const curJpy = jpyOf(pt);
      const prevJpy = prev ? jpyOf(prev) : null;
      const ar = impliedRate(pt);
      rows.push([
        pt.date,
        p.name,
        sku.label,
        translatePriceEventText(pt.event, locale),
        { v: curJpy, k: 'yen' },
        prevJpy != null ? { v: curJpy - prevJpy, k: 'yenDiff' } : '—',
        { v: (curJpy / bJpy) * 100, k: 'dec' },
        pt.usdPrice != null ? (isEn ? usdFixed(pt.usdPrice) : { v: pt.usdPrice, k: 'int' }) : '—',
        pt.usdPrice && b.usdPrice ? { v: (pt.usdPrice / b.usdPrice) * 100, k: 'dec' } : '—',
        pt.exchangeRate != null ? { v: pt.exchangeRate, k: 'dec' } : '—',
        ar != null ? { v: ar, k: 'dec' } : '—',
        prev ? verdict(prev, pt, isEn).text : t('発売時', 'Launch'),
      ]);
    });
    downloadXlsx(`apple-fx-${p.id}-${sku.id}.xlsx`, [{ name: t('価格改定と為替内訳', 'FX Revision Breakdown'), rows, freezeRows: 1 }]);
    toast(
      t(
        `${p.name} (${sku.label}) の為替分析をExcelでダウンロードしました`,
        `Downloaded FX breakdown for ${p.name} (${sku.label}) (.xlsx)`,
      ),
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className={`${card} p-5 sm:p-6`}>
        <SectionTitle
          icon={<Coins className="h-5 w-5" />}
          title={t('歴代モデル 発売時価格 vs 為替レート', 'Launch Price (US USD vs Japan JPY) & Implied FX Rate')}
          desc={t(
            'Frankfurter API の実勢為替レート (marketUsdJpy) と、当時の消費税率 (5%/8%/10%) を除いた厳密な Apple独自レート (税抜円価格 ÷ USD価格) を比較します。',
            'Compares historical market USD/JPY exchange rates (Frankfurter API) against Apple’s implied JPY/USD pricing rate (tax-adjusted Japan launch price ÷ U.S. USD price).',
          )}
        />
        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <span className="hidden sm:inline text-sm text-zinc-500">{t('カテゴリ', 'Category')}</span>
          <Segmented
            ariaLabel={t('カテゴリ切替', 'Select category')}
            value={cat}
            onChange={setCat}
            options={cats.map((x) => ({ value: x, label: catLabel(x) }))}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            {pickedLaunch.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-200/80 px-3 py-1 text-xs font-semibold text-zinc-800">
                {t(`${pickedLaunch.length}機種選択中`, `${pickedLaunch.length} selected`)}
                <button onClick={() => setSelectedIds(new Set())} className="underline hover:no-underline">{t('解除', 'Clear')}</button>
              </span>
            )}
            <button className={excelBtnCls} disabled={!targetLaunch.length} onClick={exportLaunchExcel}>
              <FileSpreadsheet className="h-4 w-4" />Excel{pickedLaunch.length > 0 ? ` (${pickedLaunch.length})` : ' (.xlsx)'}
            </button>
          </div>
        </div>
        <div className="h-64 sm:h-76">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={launchRows} margin={{ top: 10, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke={c.axis} fontSize={12} interval="preserveStartEnd" />
              <YAxis yAxisId="l" stroke={c.axis} fontSize={12} tickFormatter={jpyAxisFixed} width={58} />
              <YAxis yAxisId="r" orientation="right" stroke={c.axis} fontSize={12} domain={['auto', 'auto']} tickFormatter={(v) => `¥${v}`} width={48} />
              <Tooltip
                contentStyle={tip}
                formatter={(v: any, n: any) =>
                  String(n).includes('JPY')
                    ? jpyFixed(v)
                    : typeof v === 'number'
                      ? isEn ? `¥${v.toFixed(1)}/$` : v.toFixed(1)
                      : v
                }
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="l" dataKey="jpy" name={t('発売時価格(JPY)', 'Launch Price (JPY)')} fill={carrierColor('apple', dark)} fillOpacity={0.22} radius={[6, 6, 0, 0]} />
              <Line yAxisId="r" type="monotone" dataKey="fx" name={t('市場為替 (円/$)', 'Market USD/JPY')} stroke={carrierColor('softbank', dark)} strokeWidth={2.5} dot />
              <Line yAxisId="r" type="monotone" dataKey="apple" name={t('実質Appleレート (円/$)', 'Implied Apple Rate (¥/$)')} stroke={carrierColor('docomo', dark)} strokeWidth={2.5} dot />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* スマホ向けカードリスト (md未満) */}
        <div className="mt-5 space-y-3 md:hidden">
          {launchRows.length > 0 && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl bg-[#f5f5f7] px-3.5 py-2.5 text-xs font-semibold text-zinc-600">
              <input type="checkbox" checked={allCatSelected} onChange={toggleLaunchCat} className="h-4 w-4 accent-zinc-900" />
              {t(`表示カテゴリの全モデルを選択 (${launchRows.length}機種)`, `Select all in category (${launchRows.length})`)}
            </label>
          )}
          {launchRows.map((r) => {
            const isSel = selectedIds.has(r.id);
            return (
              <div key={r.id} onClick={() => toggleLaunchOne(r.id)}
                className={`cursor-pointer rounded-2xl p-4 text-xs tabular-nums transition ${isSel ? 'bg-zinc-200/70' : 'bg-[#f5f5f7]'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <input type="checkbox" checked={isSel} onChange={() => {}} onClick={(e) => e.stopPropagation()} className="h-4 w-4 shrink-0 accent-zinc-900" />
                    <span className="truncate text-sm font-bold text-zinc-900">{r.name}</span>
                    <span className="shrink-0 text-xs text-zinc-500">({r.sku})</span>
                  </div>
                  <span className="shrink-0 text-xs text-zinc-500">{r.date}</span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2.5 rounded-2xl bg-white p-3">
                  <div>
                    <div className="text-xs text-zinc-500">{t('発売時価格', 'Launch Price')}</div>
                    <div className="mt-0.5 text-sm font-bold text-zinc-900">{jpyFixed(r.jpy)}</div>
                    <div className="text-xs text-zinc-500">{r.usd != null ? `US ${usdFixed(r.usd)}` : '—'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">{t('市場 vs Appleレート', 'Market vs Apple')}</div>
                    <div className="mt-0.5 font-semibold text-zinc-800">{r.fx != null ? `¥${r.fx.toFixed(1)}` : '—'} vs {r.apple != null ? `¥${r.apple.toFixed(1)}` : '—'}</div>
                    {r.rateDiff != null && <div className="text-xs text-zinc-500">{signedRate(r.rateDiff)}/$</div>}
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-zinc-500">{t('為替比プレミアム', 'FX Premium')}</div>
                    <div className="mt-0.5 text-sm font-bold">{r.premium != null ? <span className={r.premium > 0 ? 'text-zinc-700' : 'text-[#3d6b4e]'}>{signedPct(r.premium)}</span> : '—'}</div>
                  </div>
                </div>
                <div className="mt-2.5">
                  <CurrentFxFairnessBadge pt={r.curPt} compact showFairPrice={true} />
                </div>
              </div>
            );
          })}
        </div>

        {/* PC/タブレット向けテーブル (md以上) */}
        <div className="mt-5 hidden overflow-x-auto md:block">
          <table className="w-full min-w-[780px] text-sm">
            <thead>
              <tr className="text-left text-xs text-zinc-500">
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label={t('すべて選択', 'Select all')} checked={allCatSelected} onChange={toggleLaunchCat} className="h-4 w-4 accent-zinc-900" />
                </th>
                {(isEn
                  ? ['Model', 'Launch Date', 'Japan JPY', 'U.S. USD', 'Market vs Implied Apple Rate', 'FX Premium', 'Current JP FX Check']
                  : ['モデル', '発売日', '日本価格', 'USD価格', '当時の市場レート vs Apple適用レート', '為替比プレミアム', '今の為替から見た判定']
                ).map((x) => <th key={x} className="px-4 py-3 font-semibold">{x}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/40">
              {launchRows.map((r) => {
                const isSel = selectedIds.has(r.id);
                return (
                  <tr key={r.id} className={`tabular-nums text-zinc-800 transition ${isSel ? 'bg-zinc-200/50' : 'hover:bg-[#f5f5f7]/60'}`}>
                    <td className="px-4 py-3.5">
                      <input type="checkbox" aria-label={`${r.name}`} checked={isSel} onChange={() => toggleLaunchOne(r.id)} className="h-4 w-4 accent-zinc-900" />
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-zinc-900">{r.name} <span className="text-xs font-normal text-zinc-500">{r.sku}</span></td>
                    <td className="px-4 py-3.5 text-zinc-600">{r.date}</td>
                    <td className="px-4 py-3.5 font-semibold text-zinc-900">{jpyFixed(r.jpy)}</td>
                    <td className="px-4 py-3.5 text-zinc-600">{r.usd != null ? usdFixed(r.usd) : '—'}</td>
                    <td className="px-4 py-3.5">
                      <FxRatePairChip pt={r.pt} compact />
                    </td>
                    <td className="px-4 py-3.5">{r.premium != null ? <span className={r.premium > 0 ? 'font-semibold text-zinc-700' : 'font-semibold text-[#3d6b4e]'}>{signedPct(r.premium)}</span> : '—'}</td>
                    <td className="px-4 py-3.5"><CurrentFxFairnessBadge pt={r.curPt} compact showFairPrice={true} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className={`${card} p-5 sm:p-6`}>
        <h3 className="mb-3.5 text-base font-bold text-zinc-900">
          {t(
            '価格改定の内訳: ドル建て据え置き？ それともドル自体が値上がり？',
            'Price Revision Breakdown: Was USD Unchanged or Did USD Also Rise?',
          )}
        </h3>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProductSkuPicker products={products} sel={{ pid: p.id, sid: sku.id }} onChange={setSel} />
          <button className={`${excelBtnCls} w-full sm:w-auto`} onClick={exportBreakdownExcel}><FileSpreadsheet className="h-4 w-4" />Excel (.xlsx)</button>
        </div>
        <div className="mt-5 h-60 sm:h-68">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={idx} margin={{ top: 10, right: 20, left: 4, bottom: 4 }}>
              <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={[tl.minT, tl.maxT]}
                ticks={tl.xTicks}
                tickFormatter={tl.formatXTick}
                interval="preserveStartEnd"
                padding={{ left: 16, right: 24 }}
                stroke={c.axis}
                fontSize={12}
              />
              <YAxis stroke={c.axis} fontSize={12} domain={['auto', 'auto']} tickFormatter={(v) => `${Math.round(v)}`} width={40} />
              <Tooltip contentStyle={tip} labelFormatter={(tsVal: any) => `${new Date(tsVal).toISOString().slice(0, 10)} (${ymJp(Number(tsVal))})`} formatter={(v: any) => (typeof v === 'number' ? v.toFixed(1) : v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="stepAfter" dataKey="jpyIdx" name={t('円価格 (発売時=100)', 'JPY Price (Launch=100)')} stroke={carrierColor('apple', dark)} strokeWidth={3} dot />
              <Line type="stepAfter" dataKey="usdIdx" name={t('USD価格', 'USD Price (Launch=100)')} stroke={carrierColor('au', dark)} strokeWidth={2} dot connectNulls />
              <Line type="monotone" dataKey="marketFxIdx" name={t('市場為替', 'Market USD/JPY')} stroke={carrierColor('softbank', dark)} strokeWidth={2} strokeDasharray="5 4" dot connectNulls />
              <Line type="monotone" dataKey="appleRateIdx" name={t('実質Appleレート', 'Implied Apple Rate')} stroke={carrierColor('rakuten', dark)} strokeWidth={2} dot connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-5 space-y-3">
          {h.map((pt, i) => {
            if (!i) return null;
            const prev = h[i - 1];
            const v = verdict(prev, pt, isEn);
            const curJpy = jpyOf(pt);
            const prevJpy = jpyOf(prev);
            const ar = impliedRate(pt);
            const pr = impliedRate(prev);
            return (
              <div key={pt.date + i} className="rounded-2xl bg-[#f5f5f7] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold tabular-nums text-zinc-900">{pt.date}</span>
                  <span className="text-xs sm:text-sm text-zinc-600">{translatePriceEventText(pt.event, locale)}</span>
                  <JpyDeltaBadge diff={curJpy - prevJpy} base={prevJpy} />
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${v.tone === 'down' ? 'bg-[#eaf2ed] text-[#3d6b4e]' : 'bg-zinc-200/80 text-zinc-700'}`}>{v.text}</span>
                </div>
                <div className="mt-2 grid gap-x-6 gap-y-1 text-xs sm:text-sm tabular-nums text-zinc-600 sm:grid-cols-2 lg:grid-cols-4">
                  <div>{t('日本価格:', 'Japan JPY:')} {jpyFixed(prevJpy)} → {jpyFixed(curJpy)}</div>
                  <div>USD: {usdFixed(prev.usdPrice)} → {usdFixed(pt.usdPrice)}</div>
                  <div>{t('市場為替:', 'Market FX:')} {prev.exchangeRate != null ? `¥${prev.exchangeRate.toFixed(1)}` : '—'} → {pt.exchangeRate != null ? `¥${pt.exchangeRate.toFixed(1)}` : '—'}</div>
                  <div>{t('Appleレート:', 'Implied Apple Rate:')} {pr ? `¥${pr.toFixed(1)}` : '—'} → {ar ? `¥${ar.toFixed(1)}` : '—'}</div>
                </div>
              </div>
            );
          })}
          {h.length < 2 && (
            <div className="text-sm text-zinc-500">
              {t('このSKUには改定履歴がありません (発売時のみ)。', 'No price revisions recorded for this SKU (launch price only).')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default LaunchFxView;

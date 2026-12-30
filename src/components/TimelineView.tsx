import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import {
  Download, FileSpreadsheet, LineChart as LineIcon, Link2,
} from 'lucide-react';
import {
  btnCls,
  buildDeviceTimeline,
  buildYenAxis,
  card,
  carrierColor,
  CatIcon,
  CurrentFxFairnessBadge,
  DeltaBadge,
  downloadFile,
  downloadXlsx,
  EmptyNote,
  excelBtnCls,
  FxRatePairChip,
  hasPrice,
  impliedRate,
  lastOf,
  marketRate,
  pricedSkus,
  ProductSkuPicker,
  rateDiffVal,
  SectionTitle,
  selectCls,
  Segmented,
  Toggle,
  sortCategories,
  SPEC_ROWS,
  resolveSpecRaw,
  specText,
  toCSV,
  useChartColors,
  useDark,
  yen,
  yenAxis,
  ymJp,
  type PricePoint,
  type Product,
  type Sel,
  type Sku,
  type XlsCell,
} from '../App';
import {
  formatSignedStoreMoney,
  formatStoreMoney,
  translateCategoryLabel,
  translateGenerationText,
  translatePriceEventText,
  translateProductNameText,
  translateSpecRowLabel,
  translateSpecValueText,
  useStore,
  type StoreLocale,
} from '../utils/storeContext';

const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff]/;

function translateTimelineNoteText(note: string | undefined, locale: StoreLocale): string {
  if (!note) return '';
  if (locale !== 'en') return note;
  let s = translateProductNameText(note, 'en')
    .replace(/生成AI需要によるDRAM\/NAND価格高騰および円安に伴うMac\/iPad一斉値上げ/g, 'Across-the-board Mac & iPad price hike driven by AI DRAM/NAND cost surge and weak yen')
    .replace(/メモリ\/ストレージ部品価格高騰を理由とする一斉値上げ/g, 'Across-the-board price hike due to rising memory & storage component costs')
    .replace(/容量別・Cellular\s*の値はブログ等の検索要約に基づく/g, 'per-storage & Cellular figures based on archived press summaries')
    .replace(/円安およびメモリ等部材コスト高騰による改定と報道/g, 'Reported as driven by weak yen and rising memory/component costs')
    .replace(/新機種発表時に旧モデルが値下げではなく値上げされた異例の改定\s*[（(]円安・メモリ価格高騰[)）]/g, 'Unusual hike on prior-gen model at new-gen launch (weak yen & memory costs)')
    .replace(/Macの円安改定はWWDC22開催に合わせ2022-06-07に実施[（(]7\/1の一斉改定より先行[)）]/g, 'Mac FX price hike took effect 2022-06-07 at WWDC22 (ahead of the July 1 bulk revision)')
    .replace(/米国価格はこの時点では据え置き/g, 'U.S. USD price unchanged at this point')
    .replace(/米国価格は据え置き/g, 'U.S. USD price unchanged')
    .replace(/米国で既存\s*([A-Za-z0-9 ]+?)\s*一律\s*([+\-−]?\$[\d,]+)/g, 'existing $1 models $2 across the board in the U.S.')
    .replace(/Nano-textureディスプレイガラス構成/g, 'Nano-texture display glass config')
    .replace(/標準ガラス比/g, 'vs Standard glass')
    .replace(/標準ガラス/g, 'Standard glass')
    .replace(/AppleDB\s*の販売終了日\s*\(米国日付\+1日で日本時間に換算\)[。.]?\s*価格は終了時点/g, 'Discontinued date from AppleDB (US date +1d for JST); price at discontinuation')
    .replace(/AppleDB記載\s*([0-9-]+)\s*は発表日\s*([0-9-]+)\(米国\)\/([0-9-]+)\(日本\)\s*と整合しないため\s*([0-9-]+)\s*を採用/g, 'adopted $4 launch date over AppleDB $1 ($2 US / $3 JP)')
    .replace(/AppleDB記載\s*([0-9-]+)\s*→\s*発表日\s*([0-9-]+)\(日本\)\s*を採用/g, 'adopted $2 JP launch date over AppleDB $1')
    .replace(/AppleDB日付/g, 'AppleDB date')
    .replace(/販売期間中の価格改定なし/g, 'No price revisions during sales life')
    .replace(/発表に伴い\s*Apple Store\s*での販売終了/g, ' launch — discontinued at Apple Store')
    .replace(/発表に伴い販売終了/g, ' launch — discontinued')
    .replace(/発表に伴い終了/g, ' launch — discontinued')
    .replace(/発表により終了/g, ' launch — discontinued')
    .replace(/と同時の再改定/g, ' simultaneous price revision')
    .replace(/最小構成以外は\s*(.+?)\s*価格からの据え置き前提/g, 'non-base SKUs assume unchanged from $1 pricing')
    .replace(/モデルから価格据え置き/g, ' model price unchanged')
    .replace(/価格据え置き/g, 'price unchanged')
    .replace(/据え置き/g, 'unchanged')
    .replace(/モデルと同価格/g, ' model (same price)')
    .replace(/終了時価格は\s*([0-9-]+)\s*改定後価格/g, 'Final price reflects $1 post-revision price')
    .replace(/価格は終了時点/g, 'price at discontinuation')
    .replace(/税込価格\(2021-04\s*総額表示義務化後の発表\)/g, 'Tax-included price (post-Apr 2021 tax-inclusive display mandate)')
    .replace(/消費税率変更\(([0-9-]+)\)に伴う税込換算\s*\(税別価格据え置き\)/g, 'Tax-included conversion on $1 tax hike (ex-tax price unchanged)')
    .replace(/総額表示義務化/g, 'tax-inclusive pricing mandate')
    .replace(/税込表示/g, 'Tax-included display')
    .replace(/税別表示切替/g, 'Switched to ex-tax display')
    .replace(/税抜\s*([\d,]+)円/g, '¥$1 ex-tax')
    .replace(/税別\s*([\d,]+)円/g, '¥$1 ex-tax')
    .replace(/税込\s*([\d,]+)円/g, '¥$1 tax incl.')
    .replace(/税込(\d+%)/g, '$1 tax incl.')
    .replace(/([+\-−]?[\d,]+)円/g, '¥$1')
    .replace(/(\d+)ドル/g, '$$$1')
    .replace(/値下げなし/g, 'no price cut')
    .replace(/値上げ前/g, 'pre-hike')
    .replace(/一斉値上げ/g, 'bulk price hike')
    .replace(/再値上げ/g, 'additional price hike')
    .replace(/円高値下げ/g, 'strong-yen price cut')
    .replace(/円安に伴う/g, 'weak-yen ')
    .replace(/円安/g, 'weak yen')
    .replace(/円高/g, 'strong yen')
    .replace(/日本未発売/g, 'Not released in Japan')
    .replace(/上位容量の\s*USD\s*は未確認/g, 'upper-storage USD price unverified')
    .replace(/未確認/g, 'unverified')
    .replace(/2年契約前提の本体価格/g, '2-year contract subsidized price')
    .replace(/2年契約時の価格/g, '2-year contract price')
    .replace(/2年契約で/g, 'with 2-year contract: ')
    .replace(/2年契約/g, '2-year contract')
    .replace(/契約/g, 'contract')
    .replace(/ソフトバンク専売の現金販売価格/g, 'SoftBank-exclusive cash retail price')
    .replace(/ソフトバンク現金販売価格/g, 'SoftBank cash retail price')
    .replace(/ソフトバンク一括価格/g, 'SoftBank upfront price')
    .replace(/キャリア一括価格/g, 'Carrier upfront price')
    .replace(/ソフトバンク/g, 'SoftBank')
    .replace(/一括税込/g, 'upfront tax-incl. ')
    .replace(/一括/g, 'upfront ')
    .replace(/実質負担約/g, 'net cost ~')
    .replace(/キャンペーン実質/g, 'promo net ')
    .replace(/廉価容量/g, 'lower-capacity tier')
    .replace(/当時為替/g, 'then-FX ')
    .replace(/相当で参考換算/g, ' reference conversion')
    .replace(/への値下げを参考換算/g, ' price cut reference conversion')
    .replace(/を参考換算/g, ' reference conversion')
    .replace(/参考換算/g, 'reference conversion')
    .replace(/米国時間/g, 'US time')
    .replace(/日本時間/g, 'JST')
    .replace(/日本発売日/g, 'JP launch date')
    .replace(/米国/g, 'U.S. ')
    .replace(/旧モデル扱い/g, 'prior-gen lineup update')
    .replace(/旧モデル/g, 'prior-gen ')
    .replace(/既存モデル/g, 'existing models ')
    .replace(/新モデル/g, 'new model ')
    .replace(/初代/g, '1st-gen ')
    .replace(/再販/g, 're-released')
    .replace(/販売再開/g, 'sales resumed')
    .replace(/販売開始/g, 'launched')
    .replace(/販売終了/g, 'discontinued')
    .replace(/容量変更/g, 'storage update')
    .replace(/容量・価格改定/g, 'storage & price revision')
    .replace(/値下げ改定/g, 'price cut')
    .replace(/価格発表/g, 'pricing announced')
    .replace(/日本価格/g, 'JP price')
    .replace(/税別価格/g, 'ex-tax price')
    .replace(/現金販売価格/g, 'cash price')
    .replace(/一律/g, 'flat')
    .replace(/実施/g, 'effective')
    .replace(/＆/g, ' & ')
    .replace(/ケータイ\s*Watch/gi, 'Keitai Watch');

  s = translateSpecValueText(s, 'en');
  if (CJK_RE.test(s)) {
    // Strip remaining CJK parenthetical fragments cleanly so English UI remains pure English
    s = s
      .replace(/\([^)]*[\u3040-\u30ff\u3400-\u9fff][^)]*\)/g, '')
      .replace(/[\u3040-\u30ff\u3400-\u9fff]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.)/])/g, '$1')
      .replace(/^[\s·/:,-]+|[\s·/:,-]+$/g, '')
      .trim();
  }
  return s;
}

function translateTimelineSourceText(src: string | undefined, locale: StoreLocale): string {
  if (!src) return '';
  const trimmed = src.trim();
  if (locale !== 'en' || /^https?:\/\/\S+$/.test(trimmed)) return trimmed;
  const out = translateTimelineNoteText(trimmed, 'en');
  return out || 'Archived Press / Price Records';
}

/* =====================================================================================
 * 6. タブ2: 価格改定タイムライン＆推移グラフ
 * ===================================================================================== */

export const TimelineView = React.memo(function TimelineView({ products, toast }: { products: Product[]; toast: (m: string) => void }) {
  const { t } = useStore();
  const priced = products.filter(hasPrice);
  return priced.length ? <TimelineInner products={priced} toast={toast} /> : <EmptyNote text={t('価格データのある機種がありません', 'No models with price history available')} />;
});

function TimelineInner({ products, toast }: { products: Product[]; toast: (m: string) => void }) {
  const c = useChartColors();
  const dark = useDark();
  const { locale, currency, isEdu, t } = useStore();
  const isEn = locale === 'en';
  const [sel, setSel] = useState<Sel>({ pid: products[0].id, sid: pricedSkus(products[0])[0].id });
  const p = products.find((x) => x.id === sel.pid) ?? products[0];
  const sku = pricedSkus(p).find((s) => s.id === sel.sid) ?? pricedSkus(p)[0];
  const h = sku.priceHistory;

  const events = h.map((pt, i) => ({ pt, diff: i ? pt.appleStorePrice - h[i - 1].appleStorePrice : 0, prev: i ? h[i - 1].appleStorePrice : pt.appleStorePrice }));
  const total = lastOf(h).appleStorePrice - h[0].appleStorePrice;
  const hikes = events.filter((e) => e.diff > 0), cuts = events.filter((e) => e.diff < 0);
  const maxHike = hikes.sort((a, b) => b.diff - a.diff)[0];
  const maxCut = cuts.sort((a, b) => a.diff - b.diff)[0];
  const tl = useMemo(() => buildDeviceTimeline(p, sku), [p, sku]);
  const yAxis = useMemo(() => buildYenAxis(tl.points.map((x) => x.price)), [tl.points]);
  const timelineEvents = useMemo(() => {
    const base = h.map((pt, i) => ({ pt, diff: i ? pt.appleStorePrice - h[i - 1].appleStorePrice : 0, prev: i ? h[i - 1].appleStorePrice : pt.appleStorePrice, isEnd: i === h.length - 1 && tl.isDiscontinued && tl.endDate === pt.date }));
    const lastPt = lastOf(tl.points);
    if (tl.isDiscontinued && lastPt && lastPt.date > lastOf(h).date) {
      base.push({ pt: lastPt.pt, diff: 0, prev: lastOf(h).appleStorePrice, isEnd: true });
    }
    return base;
  }, [h, tl]);

  // 一斉改定日
  const dateCounts = new Map<string, number>();
  products.forEach((pr) => {
    const s = pricedSkus(pr)[0];
    s.priceHistory.forEach((x, i) => {
      if (i && x.appleStorePrice !== s.priceHistory[i - 1].appleStorePrice) {
        dateCounts.set(x.date, (dateCounts.get(x.date) ?? 0) + 1);
      }
    });
  });
  const dates = Array.from(dateCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([d]) => d);
  const [day, setDay] = useState(dates.includes('2022-07-01') ? '2022-07-01' : dates[0] ?? '');
  const activeDay = dates.includes(day) ? day : dates.includes('2022-07-01') ? '2022-07-01' : dates[0] ?? '';
  const dayRows = products.map((pr) => {
    const s = pricedSkus(pr)[0];
    const i = s.priceHistory.findIndex((x) => x.date === activeDay);
    if (i <= 0) return null;
    const diff = s.priceHistory[i].appleStorePrice - s.priceHistory[i - 1].appleStorePrice;
    if (diff === 0) return null;
    return {
      pr,
      s,
      diff,
      base: s.priceHistory[i - 1].appleStorePrice,
      ev: s.priceHistory[i].event,
    };
  }).filter(Boolean) as { pr: Product; s: Sku; diff: number; base: number; ev: string }[];

  const exportModelTimeline = () => {
    const rows: XlsCell[][] = [
      isEn
        ? [
            'Date', 'Model', 'SKU', 'Event', 'Price', 'Delta', 'Change %',
            'US Price (USD)', 'Market FX (JPY/$)', 'Implied Apple Rate (JPY/$)', 'Confidence', 'Source', 'Note',
          ]
        : [
            '日付', '機種', 'SKU', 'イベント', '日本価格(税込)', '前回比差額(円)', '変動率',
            '米国価格(USD)', '市場為替(円/$)', '実質Appleレート(円/$)', '精度', '出典', '備考',
          ],
    ];
    h.forEach((pt, i) => {
      const prev = i > 0 ? h[i - 1].appleStorePrice : null;
      const diff = prev != null ? pt.appleStorePrice - prev : null;
      const ar = impliedRate(pt);
      rows.push([
        pt.date,
        p.name,
        sku.label,
        translatePriceEventText(pt.event, locale),
        isEn ? formatStoreMoney(pt.appleStorePrice, currency) : { v: pt.appleStorePrice, k: 'yen' },
        diff != null && diff !== 0
          ? isEn
            ? formatSignedStoreMoney(diff, currency)
            : { v: diff, k: 'yenDiff' }
          : '—',
        prev != null && prev > 0 && diff !== 0 ? { v: pt.appleStorePrice / prev - 1, k: 'pct' } : '—',
        pt.usdPrice != null
          ? isEn
            ? `$${Math.round(pt.usdPrice).toLocaleString('en-US')}`
            : { v: pt.usdPrice, k: 'int' }
          : '—',
        pt.exchangeRate != null ? { v: pt.exchangeRate, k: 'dec' } : '—',
        ar != null ? { v: ar, k: 'dec' } : '—',
        pt.approx
          ? pt.confidence === 'low'
            ? t('要検証', 'Needs Verification')
            : t('概算', 'Estimate')
          : pt.confidence === 'high'
            ? t('出典確認済', 'Verified')
            : '',
        translateTimelineSourceText(pt.source, locale),
        translateTimelineNoteText(pt.note, locale),
      ]);
    });
    const specRows: XlsCell[][] = [
      [t('項目', 'Item'), `${p.name} (${sku.label})`],
      [t('カテゴリ', 'Category'), translateCategoryLabel(p.category, locale)],
      [t('世代', 'Generation'), translateGenerationText(p.generation || '—', locale)],
      [t('発売日', 'Release Date'), p.releaseDate || '—'],
      [
        t('通信方式', 'Connectivity'),
        sku.connectivity === '-'
          ? t('共通 (本体仕様参照)', 'Standard (See device specs)')
          : translateSpecValueText(sku.connectivity, locale),
      ],
      ...SPEC_ROWS.map((r): XlsCell[] => [
        translateSpecRowLabel(r.key, r.label, locale),
        translateSpecValueText(specText(resolveSpecRaw(p, r)), locale),
      ]),
    ];
    downloadXlsx(`apple-timeline-${p.id}-${sku.id}.xlsx`, [
      { name: t('価格改定タイムライン', 'Price Timeline'), rows, freezeRows: 1 },
      { name: t('スペック', 'Specifications'), rows: specRows, freezeRows: 1, freezeCols: 1 },
    ]);
    toast(
      t(
        `${p.name} (${sku.label}) の履歴をExcelでダウンロードしました`,
        `Downloaded Excel price history for ${p.name} (${sku.label})`,
      ),
    );
  };

  const exportDayRevision = () => {
    if (!dayRows.length) return;
    const rows: XlsCell[][] = [
      isEn
        ? ['Date', 'Category', 'Model', 'SKU', 'Event', `Before (${currency})`, `After (${currency})`, `Delta (${currency})`, 'Change %']
        : ['改定日', 'カテゴリ', '製品', 'SKU', 'イベント', '改定前(円)', '改定後(円)', '差額(円)', '変動率'],
    ];
    dayRows.forEach((r) => {
      rows.push([
        activeDay,
        translateCategoryLabel(r.pr.category, locale),
        r.pr.name,
        r.s.label,
        translatePriceEventText(r.ev, locale),
        isEn ? formatStoreMoney(r.base, currency) : { v: r.base, k: 'yen' },
        isEn ? formatStoreMoney(r.base + r.diff, currency) : { v: r.base + r.diff, k: 'yen' },
        isEn ? formatSignedStoreMoney(r.diff, currency) : { v: r.diff, k: 'yenDiff' },
        r.base > 0 ? { v: r.diff / r.base, k: 'pct' } : '—',
      ]);
    });
    downloadXlsx(`apple-revision-${activeDay}.xlsx`, [
      { name: t(`一斉改定_${activeDay}`, `Bulk_Revision_${activeDay}`), rows, freezeRows: 1 },
    ]);
    toast(
      t(
        `${activeDay} の改定データ(${dayRows.length}件)をExcelでダウンロードしました`,
        `Downloaded ${dayRows.length} price revisions on ${activeDay} (.xlsx)`,
      ),
    );
  };

  const latestPt = h.length > 0 ? lastOf(h) : undefined;
  const latestJpyPrice = latestPt ? (latestPt.jpyStorePrice ?? latestPt.appleStorePrice) : undefined;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className={`${card} p-5 sm:p-6`}>
        <SectionTitle
          icon={<LineIcon className="h-5 w-5" />}
          title={t('価格改定タイムライン＆推移グラフ', `Price Revision Timeline & Chart (${currency})`)}
          desc={
            isEn
              ? `Visualizes official U.S. Apple Store USD pricing history${isEdu ? ' (with current Education Store pricing)' : ''} from launch to present.`
              : 'Apple Store 直販価格 (税込) の変動を、改定ごとの差額・変動率つきで可視化します。'
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProductSkuPicker products={products} sel={{ pid: p.id, sid: sku.id }} onChange={setSel} />
          <button className={`${excelBtnCls} w-full sm:w-auto`} onClick={exportModelTimeline}><FileSpreadsheet className="h-4 w-4" />Excel (.xlsx)</button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            {
              label: tl.isDiscontinued ? t('発売時 → 販売終了時', 'Launch → Discontinued') : t('発売時 → 現在', 'Launch → Current'),
              node: <DeltaBadge diff={total} base={h[0].appleStorePrice} />,
              sub: `${yen(h[0].appleStorePrice)} → ${yen(lastOf(h).appleStorePrice)}`,
            },
            {
              label: t('最大の値上げ', 'Largest Price Hike'),
              node: maxHike ? <DeltaBadge diff={maxHike.diff} base={maxHike.prev} /> : <span className="text-sm text-zinc-400">{t('値上げなし', 'No hikes')}</span>,
              sub: maxHike ? maxHike.pt.date : '',
            },
            {
              label: t('最大の値下げ', 'Largest Price Cut'),
              node: maxCut ? <DeltaBadge diff={maxCut.diff} base={maxCut.prev} /> : <span className="text-sm text-zinc-400">{t('値下げなし', 'No cuts')}</span>,
              sub: maxCut ? maxCut.pt.date : '',
            },
          ].map((x) => (
            <div key={x.label} className="rounded-2xl bg-[#f5f5f7] p-4">
              <div className="mb-1.5 text-xs font-semibold text-zinc-500">{x.label}</div>{x.node}<div className="mt-1.5 text-xs tabular-nums text-zinc-500">{x.sub}</div>
            </div>
          ))}
        </div>
        {h.length > 0 && latestPt && (
          <div className="mt-3.5 rounded-2xl bg-[#f5f5f7] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-xs sm:text-sm font-bold text-zinc-800">
                {isEn
                  ? `Japan Store FX Parity Check (${p.name} ${sku.label}${latestPt.jpyStorePrice != null ? ` · JP ${formatStoreMoney(latestJpyPrice, 'JPY')}` : ''})`
                  : `現在のApple Store価格 × 今の為替レート判定 (${p.name} ${sku.label})`}
              </div>
              <CurrentFxFairnessBadge pt={latestPt} showFairPrice={true} />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-zinc-500">{t('発売時', 'Launch')} ({h[0].date}):</span>
                <FxRatePairChip pt={h[0]} />
              </div>
              {h.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-zinc-500">{t('最新/終売時', 'Latest / Final')} ({latestPt.date}):</span>
                  <FxRatePairChip pt={latestPt} />
                </div>
              )}
            </div>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#f5f5f7] px-4 py-2.5 text-xs text-zinc-600">
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className="font-semibold text-zinc-500">{t('表示期間:', 'Span:')}</span>
            <span className="font-bold text-zinc-800">{tl.startDate} ({t('発売', 'Launch')})</span>
            <span>{t('〜', '–')}</span>
            <span className={`font-bold ${tl.isDiscontinued ? 'text-zinc-600' : 'text-[#3d6b4e]'}`}>
              {tl.endDate} ({tl.isDiscontinued ? t('販売終了', 'Discontinued') : t('現在販売中', 'On Sale')})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3.5 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#68829e]" />{t('発売', 'Launch')}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#a66c75]" />{t('値上げ', 'Hike')}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#649274]" />{t('値下げ', 'Cut')}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-zinc-500" />{tl.isDiscontinued ? t('販売終了', 'Discontinued') : t('現在', 'Now')}</span>
          </div>
        </div>
        <div className="mt-4 h-64 sm:h-76">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={tl.points} margin={{ top: 12, right: 20, left: 4, bottom: 4 }}>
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
              <YAxis
                stroke={c.axis}
                fontSize={12}
                domain={yAxis.domain}
                ticks={yAxis.ticks}
                tickFormatter={yenAxis}
                width={58}
              />
              <Tooltip
                contentStyle={{ background: c.tipBg, border: 'none', borderRadius: 12, color: c.text, boxShadow: '0 4px 16px rgba(0,0,0,0.12)' }}
                labelFormatter={(tsVal: any) => `${new Date(tsVal).toISOString().slice(0, 10)} (${ymJp(Number(tsVal))})`}
                formatter={(v: any, _n: any, item: any) => [yen(v), translatePriceEventText(item?.payload?.event ?? '', locale)]}
              />
              <Line
                type="stepAfter"
                dataKey="price"
                name={isEn ? 'Apple Store (USD)' : 'Apple Store'}
                stroke={carrierColor('apple', dark)}
                strokeWidth={3}
                dot={(props: any) => {
                  const { cx, cy, payload, index } = props;
                  if (cx == null || cy == null) return <g key={index} />;
                  const fill = payload?.isStart
                    ? '#68829e'
                    : payload?.diff > 0
                      ? '#a66c75'
                      : payload?.diff < 0
                        ? '#649274'
                        : '#727682';
                  return <circle key={index} cx={cx} cy={cy} r={payload?.isEnd ? 5 : 4.5} fill={fill} stroke={c.tipBg} strokeWidth={2} />;
                }}
                activeDot={{ r: 6.5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className={`${card} p-5 sm:p-6`}>
        <h3 className="mb-4 text-base font-bold text-zinc-900">
          {t('改定タイムライン', 'Price Revision Timeline')} — {p.name} {sku.label}
        </h3>
        <ol className="relative ml-3 space-y-5 border-l-2 border-zinc-200/70">
          {timelineEvents.map(({ pt, diff, prev, isEnd }, i) => {
            const noteText = translateTimelineNoteText(pt.note, locale);
            return (
              <li key={pt.date + i} className="ml-5">
                <span className={`absolute -left-[9px] mt-1.5 h-4 w-4 rounded-full border-2 border-white ${i === 0 ? 'bg-[#68829e]' : diff > 0 ? 'bg-[#a66c75]' : diff < 0 ? 'bg-[#649274]' : isEnd ? 'bg-zinc-500' : 'bg-zinc-400'}`} />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold tabular-nums text-zinc-900">{pt.date}</span>
                  <span className="text-sm text-zinc-600">{translatePriceEventText(pt.event, locale)}</span>
                  {pt.approx && (
                    <span className="rounded-md bg-zinc-200/70 px-2 py-0.5 text-xs font-semibold text-zinc-700">
                      {pt.confidence === 'low' ? t('要検証', 'Needs Verification') : t('概算', 'Estimate')}
                    </span>
                  )}
                  {pt.confidence === 'high' && (
                    <span className="rounded-md bg-[#eaf2ed] px-2 py-0.5 text-xs font-semibold text-[#3d6b4e]">
                      {t('出典確認済', 'Verified')}
                    </span>
                  )}
                  {pt.source && <SourceLink src={pt.source} />}
                </div>
                {noteText && <div className="mt-1 text-xs sm:text-sm text-zinc-500">{noteText}</div>}
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <span className="text-lg sm:text-xl font-bold tabular-nums text-zinc-900">{yen(pt.appleStorePrice)}</span>
                  {i > 0 && diff !== 0 && <DeltaBadge diff={diff} base={prev} />}
                  {isEn ? (
                    pt.jpyStorePrice != null && (
                      <span className="text-xs sm:text-sm font-semibold tabular-nums text-zinc-500">
                        JP {formatStoreMoney(pt.jpyStorePrice, 'JPY')}
                      </span>
                    )
                  ) : (
                    pt.usdPrice != null && (
                      <span className="text-xs sm:text-sm font-semibold tabular-nums text-zinc-500">
                        US ${Math.round(pt.usdPrice).toLocaleString('en-US')}
                      </span>
                    )
                  )}
                  {i === timelineEvents.length - 1 && <CurrentFxFairnessBadge pt={pt} compact showFairPrice={true} />}
                </div>
                <div className="mt-2">
                  <FxRatePairChip pt={pt} />
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className={`${card} p-5 sm:p-6`}>
        <div className="mb-4 flex flex-wrap items-center gap-2.5 sm:gap-3.5">
          <h3 className="w-full sm:w-auto text-base font-bold text-zinc-900">
            {t('一斉改定ビュー: この日の各製品の価格差 (最小容量SKU)', 'Bulk Revision View: Price Changes on Selected Date (Base SKU)')}
          </h3>
          {dates.length > 0 && (
            <select
              aria-label={t('改定日を選択', 'Select revision date')}
              className={`${selectCls} min-w-0 flex-1 sm:flex-initial`}
              value={activeDay}
              onChange={(e) => setDay(e.target.value)}
            >
              {dates.map((d) => (
                <option key={d} value={d}>
                  {t(`${d} (${dateCounts.get(d)}製品)`, `${d} (${dateCounts.get(d)} models)`)}
                </option>
              ))}
            </select>
          )}
          <button className={`${excelBtnCls} sm:ml-auto`} disabled={!dayRows.length} onClick={exportDayRevision}><FileSpreadsheet className="h-4 w-4" />Excel (.xlsx)</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {dayRows.map((r) => (
            <div key={r.pr.id} className="flex items-center justify-between gap-3 rounded-2xl bg-[#f5f5f7] p-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 truncate text-sm font-semibold text-zinc-900">
                  <CatIcon cat={r.pr.category} className="h-4 w-4 shrink-0 text-zinc-500" />
                  <span className="truncate">{r.pr.name}</span>
                </div>
                <div className="mt-0.5 text-xs sm:text-sm tabular-nums text-zinc-500">{r.s.label}: {yen(r.base)} → {yen(r.base + r.diff)}</div>
              </div>
              <DeltaBadge diff={r.diff} base={r.base} />
            </div>
          ))}
          {!dayRows.length && <div className="text-sm text-zinc-500">{t('該当なし', 'No matching revisions')}</div>}
        </div>
      </div>

      <AllEventsTable products={products} toast={toast} />
    </div>
  );
}

function SourceLink({ src }: { src: string }) {
  const { locale, t } = useStore();
  const trimmed = src.trim();
  const isUrl = /^https?:\/\/\S+$/.test(trimmed);
  let host = trimmed;
  try { if (isUrl) host = new URL(trimmed).hostname.replace(/^www\./, ''); } catch { /* noop */ }
  return isUrl ? (
    <a href={trimmed} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-zinc-600 underline hover:text-zinc-900">
      <Link2 className="h-3 w-3" />{host}
    </a>
  ) : (
    <span className="text-xs text-zinc-500">
      {t('出典', 'Source')}: {translateTimelineSourceText(trimmed, locale)}
    </span>
  );
}

/** 1行インライン為替レート表示 (Apple適用レート + 市場レート + 割高/割安バッジ) */
function InlineFxRateCell({ pt, showMarket = true }: { pt?: PricePoint; showMarket?: boolean }) {
  const { t } = useStore();
  if (!pt) return <span className="text-xs text-zinc-400">—</span>;
  const apl = impliedRate(pt);
  const mkt = marketRate(pt);
  const diff = rateDiffVal(pt);
  if (apl == null && mkt == null) return <span className="text-xs text-zinc-400">—</span>;

  return (
    <div className="inline-flex items-center gap-2 whitespace-nowrap tabular-nums">
      {apl != null ? (
        <span className="text-xs font-semibold text-zinc-800">
          Apple ¥{apl.toFixed(1)}/$
        </span>
      ) : (
        <span className="text-xs text-zinc-400">Apple —</span>
      )}
      {showMarket && mkt != null && (
        <span className="text-xs text-zinc-500">
          {t(`（市場 ¥${mkt.toFixed(1)}）`, `(Market ¥${mkt.toFixed(1)})`)}
        </span>
      )}
      {diff != null && (
        diff > 0.5 ? (
          <span className="inline-flex items-center rounded-md bg-zinc-200/70 px-2 py-0.5 text-xs font-medium text-zinc-600">
            +¥{diff.toFixed(1)} {t('割高', 'Pricey')}
          </span>
        ) : diff < -0.5 ? (
          <span className="inline-flex items-center rounded-md bg-[#eaf2ed] px-2 py-0.5 text-xs font-semibold text-[#3d6b4e]">
            -¥{Math.abs(diff).toFixed(1)} {t('割安', 'Bargain')}
          </span>
        ) : (
          <span className="inline-flex items-center rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
            {diff >= 0 ? '+' : '-'}¥{Math.abs(diff).toFixed(1)} {t('適正', 'Fair')}
          </span>
        )
      )}
    </div>
  );
}

/** 出典・補足テキストをコンパクトなバッジ＋ホバー/クリックポップオーバーに収納 */
function SourcePopoverBadge({ pt }: { pt: PricePoint }) {
  const { locale, t } = useStore();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const sources = useMemo(() => {
    if (!pt.source) return [];
    const trimmed = pt.source.trim();
    if (/^https?:\/\/\S+$/.test(trimmed)) {
      return [trimmed];
    }
    return trimmed
      .split(/\s*;\s*|\s+\/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [pt.source]);

  const noteText = useMemo(() => translateTimelineNoteText(pt.note, locale), [pt.note, locale]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  if (!sources.length && !noteText) {
    return <span className="text-xs text-zinc-400">—</span>;
  }

  return (
    <div
      ref={wrapRef}
      className="relative inline-block"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600 transition hover:bg-zinc-200 hover:text-zinc-900"
      >
        <span>
          {sources.length > 0
            ? t(`出典 (${sources.length})`, `Sources (${sources.length})`)
            : t('ソース', 'Note')}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 bottom-full z-40 mb-2 w-72 sm:w-80 rounded-2xl bg-white p-4 text-left text-xs shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2 pb-1.5">
            <span className="font-bold text-zinc-800">
              {t(`出典・エビデンス (${sources.length}件)`, `Sources & Evidence (${sources.length})`)}
            </span>
            {pt.confidence === 'high' ? (
              <span className="rounded-md bg-[#eaf2ed] px-2 py-0.5 text-xs font-semibold text-[#3d6b4e]">
                {t('出典確認済', 'Verified')}
              </span>
            ) : pt.approx ? (
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                {t('概算・推定', 'Estimate')}
              </span>
            ) : null}
          </div>
          {sources.length > 0 && (
            <ul className="space-y-1.5 text-xs text-zinc-600">
              {sources.map((s, idx) => {
                const isUrl = /^https?:\/\/\S+$/.test(s);
                return (
                  <li key={idx} className="flex items-start gap-1.5 break-all">
                    <span className="mt-0.5 text-zinc-400">•</span>
                    {isUrl ? (
                      <a href={s} target="_blank" rel="noreferrer" className="text-zinc-700 underline hover:text-zinc-950">
                        {s}
                      </a>
                    ) : (
                      <span>{translateTimelineSourceText(s, locale)}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {noteText && (
            <div className="mt-2.5 rounded-xl bg-[#f5f5f7] p-2.5 text-xs leading-relaxed text-zinc-600">
              <span className="font-semibold text-zinc-700">{t('補足: ', 'Note: ')}</span>
              {noteText}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type EvKind = 'all' | 'launch' | 'up' | 'down' | 'end';
type EvViewMode = 'grouped' | 'flat';
interface EvRow { key: string; date: string; product: Product; sku: Sku; event: string; kind: Exclude<EvKind, 'all'>; price: number; prev?: number; usd?: number; approx?: boolean; source?: string; pt: PricePoint }

/** 同一日付のイベント配列から見出し用の代表的なイベント名を生成 */
function summarizeDateGroupEvent(groupRows: EvRow[], locale: StoreLocale): string {
  const isEn = locale === 'en';
  const uniqueEvents = Array.from(
    new Set(groupRows.map((r) => translatePriceEventText(r.event.trim(), locale)).filter(Boolean)),
  );
  if (uniqueEvents.length === 0) return isEn ? 'Price Revision Event' : '価格改定イベント';
  if (uniqueEvents.length === 1) {
    const ev = uniqueEvents[0];
    if (ev === '発売時' || ev === 'Launch') {
      const names = Array.from(new Set(groupRows.map((r) => r.product.name)));
      if (names.length === 1) return isEn ? `${names[0]} Launch` : `${names[0]} 発売`;
      if (names.length <= 3) return isEn ? `${names.join(' / ')} Launch` : `${names.join(' / ')} 発売`;
      return isEn
        ? `${names[0]} + ${names.length - 1} more models launched`
        : `${names[0]} ほか計${names.length}モデル 発売`;
    }
    return ev;
  }
  const isEndEv = (e: string) => /販売終了|終売|\bdiscontinued\b/i.test(e);
  const hasEnd = uniqueEvents.some(isEndEv);
  const nonEnd = uniqueEvents.filter((e) => !isEndEv(e));
  if (hasEnd && nonEnd.length === 1) {
    if (isEn) return `${nonEnd[0]} / Discontinued`;
    const base = nonEnd[0].replace(/（値下げ）|（値上げ）$/, '');
    return `${base}・販売終了`;
  }
  if (uniqueEvents.length <= 2) return uniqueEvents.join(isEn ? ' / ' : ' ／ ');
  return isEn
    ? `${uniqueEvents[0]} + ${uniqueEvents.length - 1} more`
    : `${uniqueEvents[0]} ほか (${uniqueEvents.length}種別)`;
}

/** 全機種の価格イベント (発売・値上げ・値下げ・販売終了) を一覧化 */
function AllEventsTable({ products, toast }: { products: Product[]; toast: (m: string) => void }) {
  const { locale, currency, isEdu, t, catLabel } = useStore();
  const isEn = locale === 'en';
  const [kind, setKind] = useState<EvKind>('all');
  const [viewMode, setViewMode] = useState<EvViewMode>('grouped');
  const [cat, setCat] = useState('');
  const [allSkus, setAllSkus] = useState(false);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(150);
  const [sortDesc, setSortDesc] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const cats = useMemo(() => sortCategories(Array.from(new Set(products.map((p) => p.category)))), [products]);
  const rows = useMemo(() => {
    const out: EvRow[] = [];
    products.forEach((p) => {
      const skus = allSkus ? pricedSkus(p) : pricedSkus(p).slice(0, 1);
      skus.forEach((s) => s.priceHistory.forEach((h, i) => {
        const prevPt = i ? s.priceHistory[i - 1] : undefined;
        const prev = prevPt?.appleStorePrice;
        const evText = translatePriceEventText(h.event, locale);
        let k: EvRow['kind'];
        if (i === 0) {
          k = 'launch';
        } else if (/販売終了|終売|\bdiscontinued\b/i.test(h.event)) {
          k = 'end';
        } else if (prev != null && h.appleStorePrice > prev) {
          k = 'up';
        } else if (prev != null && h.appleStorePrice < prev) {
          k = 'down';
        } else if (
          h.jpyStorePrice != null &&
          prevPt?.jpyStorePrice != null &&
          h.jpyStorePrice !== prevPt.jpyStorePrice
        ) {
          k = h.jpyStorePrice > prevPt.jpyStorePrice ? 'up' : 'down';
        } else if (/値上げ|\bhike\b|\bincrease\b/i.test(evText)) {
          k = 'up';
        } else if (/値下げ|\bcut\b|\breduction\b/i.test(evText)) {
          k = 'down';
        } else {
          k = 'end';
        }
        out.push({
          key: `${p.id}|${s.id}|${h.date}|${i}`,
          date: h.date,
          product: p,
          sku: s,
          event: evText,
          kind: k,
          price: h.appleStorePrice,
          prev,
          usd: h.usdPrice,
          approx: h.approx,
          source: h.source,
          pt: h,
        });
      }));
    });
    return out;
  }, [products, allSkus, locale]);

  const sortFn = (a: EvRow, b: EvRow) => (sortDesc ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.product.name.localeCompare(b.product.name);
  const ql = q.trim().toLowerCase();
  const filtered = rows
    .filter((r) => (kind === 'all' || r.kind === kind) && (!cat || r.product.category === cat) && (!ql || `${r.product.name} ${r.sku.label} ${r.event}`.toLowerCase().includes(ql)))
    .sort(sortFn);
  const picked = useMemo(() => rows.filter((r) => selected.has(r.key)).sort(sortFn), [rows, selected, sortDesc]);
  const targetRows = picked.length > 0 ? picked : filtered;
  const allFilteredSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.key));

  const visibleRows = useMemo(() => filtered.slice(0, limit), [filtered, limit]);

  const dateGroups = useMemo(() => {
    const map = new Map<string, EvRow[]>();
    visibleRows.forEach((r) => {
      const list = map.get(r.date);
      if (list) list.push(r);
      else map.set(r.date, [r]);
    });
    return Array.from(map.entries()).map(([date, items]) => {
      const modelCount = new Set(items.map((x) => x.product.id)).size;
      const mkt = items.map((x) => marketRate(x.pt)).find((v): v is number => v != null);
      const title = summarizeDateGroupEvent(items, locale);
      return { date, items, modelCount, marketUsdJpy: mkt, title };
    });
  }, [visibleRows, locale]);

  const toggleOne = (key: string) => setSelected((cur) => {
    const next = new Set(cur);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const toggleGroup = (items: EvRow[]) => setSelected((cur) => {
    const next = new Set(cur);
    const allIn = items.every((r) => next.has(r.key));
    if (allIn) items.forEach((r) => next.delete(r.key));
    else items.forEach((r) => next.add(r.key));
    return next;
  });
  const toggleFiltered = () => setSelected((cur) => {
    const next = new Set(cur);
    if (allFilteredSelected) filtered.forEach((r) => next.delete(r.key));
    else filtered.forEach((r) => next.add(r.key));
    return next;
  });

  const counts = { up: rows.filter((r) => r.kind === 'up').length, down: rows.filter((r) => r.kind === 'down').length, launch: rows.filter((r) => r.kind === 'launch').length, end: rows.filter((r) => r.kind === 'end').length };
  const kindBadge: Record<EvRow['kind'], string> = {
    launch: 'bg-zinc-200/80 text-zinc-700',
    up: 'bg-zinc-200/80 text-zinc-700',
    down: 'bg-[#eaf2ed] text-[#3d6b4e]',
    end: 'bg-zinc-100 text-zinc-500',
  };
  const kindLabel: Record<EvRow['kind'], string> = isEn
    ? { launch: 'Launch', up: 'Hike', down: 'Cut', end: 'Discontinued' }
    : { launch: '発売', up: '値上げ', down: '値下げ', end: '販売終了' };

  const quickFilterPills: { value: EvKind; label: string; count: number }[] = [
    { value: 'all', label: t('すべて', 'All'), count: rows.length },
    { value: 'up', label: t('値上げのみ', 'Hikes Only'), count: counts.up },
    { value: 'down', label: t('値下げのみ', 'Cuts Only'), count: counts.down },
    { value: 'end', label: t('販売終了のみ', 'Discontinued'), count: counts.end },
    { value: 'launch', label: t('発売時のみ', 'Launches Only'), count: counts.launch },
  ];

  const exportCsv = () => {
    if (!targetRows.length) return;
    const head = isEn
      ? ['Date', 'Category', 'Model', 'SKU', 'Type', 'Event', `Before (${currency})`, `After (${currency})`, `Delta (${currency})`, 'Change (%)', 'US Price (USD)', 'Confidence', 'Source']
      : ['日付', 'カテゴリ', '製品', 'SKU', '種別', 'イベント', '改定前(円)', '改定後(円)', '差額(円)', '変動率(%)', 'USD', '概算', '出典'];
    const lines = targetRows.map((r) => [
      r.date,
      translateCategoryLabel(r.product.category, locale),
      r.product.name,
      r.sku.label,
      kindLabel[r.kind],
      r.event,
      r.prev ?? '',
      r.price,
      r.prev != null ? r.price - r.prev : '',
      r.prev ? ((r.price / r.prev - 1) * 100).toFixed(1) : '',
      r.usd ?? '',
      r.approx ? t('概算', 'Estimate') : '',
      translateTimelineSourceText(r.source, locale),
    ]);
    downloadFile('apple-price-events.csv', '\uFEFF' + toCSV([head, ...lines.map((l) => l.map(String))]), 'text/csv');
    toast(
      picked.length
        ? t(`選択した${picked.length}件をCSVでダウンロードしました`, `Downloaded ${picked.length} selected events as CSV`)
        : t(`${targetRows.length}件をCSVでダウンロードしました`, `Downloaded ${targetRows.length} events as CSV`),
    );
  };

  const exportExcel = () => {
    if (!targetRows.length) return;
    const xlsRows: XlsCell[][] = [
      isEn
        ? ['Date', 'Category', 'Model', 'SKU', 'Type', 'Event', `Before (${currency})`, `After (${currency})`, `Delta (${currency})`, 'Change %', 'US Price (USD)', 'Confidence', 'Source']
        : ['日付', 'カテゴリ', '製品', 'SKU', '種別', 'イベント', '改定前(円)', '改定後(円)', '差額(円)', '変動率', 'USD', '概算', '出典'],
    ];
    targetRows.forEach((r) => {
      const diff = r.prev != null ? r.price - r.prev : null;
      xlsRows.push([
        r.date,
        translateCategoryLabel(r.product.category, locale),
        r.product.name,
        r.sku.label,
        kindLabel[r.kind],
        r.event,
        r.prev != null
          ? isEn
            ? formatStoreMoney(r.prev, currency)
            : { v: r.prev, k: 'yen' }
          : '—',
        isEn ? formatStoreMoney(r.price, currency) : { v: r.price, k: 'yen' },
        diff != null && diff !== 0
          ? isEn
            ? formatSignedStoreMoney(diff, currency)
            : { v: diff, k: 'yenDiff' }
          : '—',
        r.prev != null && r.prev > 0 && diff !== 0 ? { v: r.price / r.prev - 1, k: 'pct' } : '—',
        r.usd != null
          ? isEn
            ? `$${Math.round(r.usd).toLocaleString('en-US')}`
            : { v: r.usd, k: 'int' }
          : '—',
        r.approx ? t('概算', 'Estimate') : '',
        translateTimelineSourceText(r.source, locale),
      ]);
    });
    const today = new Date().toISOString().slice(0, 10);
    downloadXlsx(`apple-price-events-${today}.xlsx`, [{ name: t('価格イベント一覧', 'Price Events'), rows: xlsRows, freezeRows: 1 }]);
    toast(
      picked.length
        ? t(`選択した${picked.length}件をExcelでダウンロードしました`, `Downloaded ${picked.length} selected events (.xlsx)`)
        : t(`${targetRows.length}件をExcelでダウンロードしました`, `Downloaded ${targetRows.length} events (.xlsx)`),
    );
  };

  return (
    <div className={`${card} p-5 sm:p-6`}>
      {/* 上段: タイトル & 表示モード切替 & 出力ボタン */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base font-bold text-zinc-900">
            {t('全機種 価格イベント一覧', 'All Price Revision Events')}{' '}
            <span className="text-xs font-semibold text-zinc-500">
              ({t(`${filtered.length}件`, `${filtered.length}`)})
            </span>
          </h3>
          <Segmented<'grouped' | 'flat'>
            size="sm"
            value={viewMode}
            onChange={setViewMode}
            ariaLabel={t('表示モード', 'View mode')}
            options={[
              { value: 'grouped', label: t('日付・イベント別', 'Grouped by Date') },
              { value: 'flat', label: t('フラット一覧', 'Flat Table') },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {picked.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-200/80 px-3 py-1 text-xs font-semibold text-zinc-800">
              {t(`${picked.length}件選択中`, `${picked.length} selected`)}
              <button onClick={() => setSelected(new Set())} className="underline hover:no-underline">
                {t('解除', 'Clear')}
              </button>
            </span>
          )}
          <button className={excelBtnCls} disabled={!targetRows.length} onClick={exportExcel}>
            <FileSpreadsheet className="h-4 w-4" />Excel{picked.length > 0 ? ` (${t(`${picked.length}件`, `${picked.length}`)})` : ' (.xlsx)'}
          </button>
          <button className={btnCls} disabled={!targetRows.length} onClick={exportCsv}>
            <Download className="h-4 w-4" />CSV{picked.length > 0 ? ` (${t(`${picked.length}件`, `${picked.length}`)})` : ''}
          </button>
        </div>
      </div>

      {/* 中段: クイックフィルターピル (1クリック絞り込み) */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {quickFilterPills.map((pill) => {
          const active = kind === pill.value;
          return (
            <button
              key={pill.value}
              type="button"
              onClick={() => { setKind(pill.value); setLimit(150); }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-[#1d1d1f] text-white'
                  : 'bg-[#f5f5f7] text-zinc-600 hover:bg-zinc-200/70'
              }`}
            >
              <span>{pill.label}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${active ? 'bg-white/20 text-current' : 'bg-zinc-200/70 text-zinc-500'}`}>
                {pill.count}
              </span>
            </button>
          );
        })}

        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          <select
            aria-label={t('カテゴリ絞り込み', 'Filter by category')}
            className={`${selectCls} py-1.5 text-xs`}
            value={cat}
            onChange={(e) => { setCat(e.target.value); setLimit(150); }}
          >
            <option value="">{t('全カテゴリ', 'All Categories')}</option>
            {cats.map((catName) => <option key={catName} value={catName}>{catLabel(catName)}</option>)}
          </select>
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setLimit(150); }}
            placeholder={t('製品名・イベントで検索...', 'Search model or event...')}
            className={`${selectCls} w-44 sm:w-56 py-1.5 text-xs`}
          />
          <Toggle checked={allSkus} onChange={setAllSkus} size="sm" label={t('全容量SKU', 'All SKUs')} />
          <button className={`${btnCls} py-1.5 text-xs`} onClick={() => setSortDesc(!sortDesc)}>
            {sortDesc ? t('↓ 新しい順', '↓ Newest') : t('↑ 古い順', '↑ Oldest')}
          </button>
        </div>
      </div>

      {filtered.length === 0 && (
        <div className="rounded-2xl bg-[#f5f5f7] py-10 text-center text-sm text-zinc-500">
          {t('条件に一致する価格イベントがありません', 'No price events match your filters.')}
        </div>
      )}
      {/* ==================== モードA: 日付・イベント別グループ表示 (デフォルト) ==================== */}
      {viewMode === 'grouped' && filtered.length > 0 && (
        <div className="space-y-4">
          {dateGroups.map((grp) => {
            const allGrpSelected = grp.items.every((r) => selected.has(r.key));
            return (
              <div
                key={grp.date}
                className="overflow-hidden rounded-2xl bg-[#f5f5f7]/80"
              >
                {/* グループヘッダー（見出しバー） */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 bg-zinc-200/50 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={t(`${grp.date} のイベントをすべて選択`, `Select all events on ${grp.date}`)}
                      checked={allGrpSelected}
                      onChange={() => toggleGroup(grp.items)}
                      className="h-4 w-4 accent-zinc-900"
                    />
                    <span className="font-bold tabular-nums text-zinc-900">
                      {grp.date}
                    </span>
                    <span className="text-zinc-300">{isEn ? '|' : '｜'}</span>
                    <span className="font-semibold text-zinc-800">
                      {grp.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-500 tabular-nums">
                    {isEn ? (
                      <span>
                        (<strong className="font-semibold text-zinc-700">
                          {grp.modelCount} {grp.modelCount === 1 ? 'model' : 'models'}
                        </strong>
                        {grp.items.length > grp.modelCount ? ` · ${grp.items.length} SKUs` : ''}
                        {grp.marketUsdJpy != null && (
                          <>
                            {' / '}Market FX: <strong className="font-semibold text-zinc-700">$1 = ¥{grp.marketUsdJpy.toFixed(1)}</strong>
                          </>
                        )}
                        )
                      </span>
                    ) : (
                      <span>
                        （対象: <strong className="font-semibold text-zinc-700">{grp.modelCount}モデル</strong>
                        {grp.items.length > grp.modelCount ? `・${grp.items.length}SKU` : ''}
                        {grp.marketUsdJpy != null && (
                          <>
                            {' / '}当日市場レート: <strong className="font-semibold text-zinc-700">$1 = ¥{grp.marketUsdJpy.toFixed(1)}</strong>
                          </>
                        )}
                        ）
                      </span>
                    )}
                  </div>
                </div>

                {/* グループ内の各行 */}
                <div className="divide-y divide-zinc-200/40">
                  {grp.items.map((r) => {
                    const isSel = selected.has(r.key);
                    const hasDiff = r.prev != null && r.prev !== r.price;
                    return (
                      <div
                        key={r.key}
                        onClick={() => toggleOne(r.key)}
                        className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-xs sm:text-sm transition cursor-pointer sm:flex-nowrap ${
                          isSel
                            ? 'bg-zinc-200/60'
                            : 'hover:bg-white/60'
                        }`}
                      >
                        {/* 左側: チェック + 機種名・容量 + 種別バッジ */}
                        <div className="flex min-w-0 items-center gap-2.5 sm:w-[34%] sm:shrink-0">
                          <input
                            type="checkbox"
                            checked={isSel}
                            onChange={() => {}}
                            onClick={(e) => { e.stopPropagation(); toggleOne(r.key); }}
                            className="h-4 w-4 shrink-0 accent-zinc-900"
                          />
                          <span className={`shrink-0 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold ${kindBadge[r.kind]}`}>
                            {kindLabel[r.kind]}
                          </span>
                          <CatIcon cat={r.product.category} className="h-4 w-4 shrink-0 text-zinc-400" />
                          <span className="truncate font-bold text-zinc-900" title={r.product.name}>
                            {r.product.name}
                          </span>
                          <span className="shrink-0 text-xs font-medium text-zinc-500">
                            {r.sku.label}
                          </span>
                          {r.approx && (
                            <span className="shrink-0 rounded-md bg-zinc-200/70 px-1.5 py-0.5 text-xs font-medium text-zinc-600">
                              {t('概算', 'Est.')}
                            </span>
                          )}
                        </div>

                        {/* 中央左: 価格推移 */}
                        <div className="flex items-center gap-1.5 whitespace-nowrap tabular-nums sm:w-[24%] sm:shrink-0">
                          {hasDiff && (
                            <>
                              <span className="text-xs text-zinc-400 line-through">{yen(r.prev)}</span>
                              <span className="text-xs text-zinc-400">→</span>
                            </>
                          )}
                          <span className="text-sm font-bold text-zinc-900">{yen(r.price)}</span>
                          {isEn ? (
                            r.pt.jpyStorePrice != null && (
                              <span className="text-xs text-zinc-400">
                                (JP {formatStoreMoney(r.pt.jpyStorePrice, 'JPY')})
                              </span>
                            )
                          ) : (
                            r.usd != null && (
                              <span className="text-xs text-zinc-400">
                                (${Math.round(r.usd).toLocaleString('en-US')})
                              </span>
                            )
                          )}
                        </div>

                        {/* 中央右: 差額バッジ */}
                        <div className="flex items-center whitespace-nowrap sm:w-[16%] sm:shrink-0">
                          {hasDiff ? (
                            <DeltaBadge diff={r.price - r.prev!} base={r.prev!} />
                          ) : (
                            <span className="text-xs text-zinc-400">—</span>
                          )}
                        </div>

                        {/* 右側: Appleレート (市場レートはヘッダーにあるため省略) + 出典ポップオーバー */}
                        <div className="flex items-center justify-end gap-2.5 sm:ml-auto">
                          <InlineFxRateCell pt={r.pt} showMarket={false} />
                          <SourcePopoverBadge pt={r.pt} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== モードB: フラット一覧表 ==================== */}
      {viewMode === 'flat' && filtered.length > 0 && (
        <div className="overflow-x-auto rounded-2xl bg-[#f5f5f7]/60">
          <table className="w-full min-w-[920px] text-xs sm:text-sm">
            <thead>
              <tr className="bg-zinc-200/50 text-left text-xs text-zinc-500">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={t('表示中のすべてを選択', 'Select all visible events')}
                    checked={allFilteredSelected}
                    onChange={toggleFiltered}
                    className="h-4 w-4 accent-zinc-900"
                  />
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">{t('日付', 'Date')}</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">{t('製品 / SKU', 'Model / SKU')}</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">{t('種別', 'Type')}</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">{t('イベント', 'Event')}</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t('価格推移 (税込)', isEdu ? 'U.S. Edu Price (USD)' : 'Store Price (USD)')}
                </th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">{t('差額', 'Delta')}</th>
                <th className="whitespace-nowrap px-4 py-3 font-semibold">
                  {t('Appleレート（市場レート）', 'Implied JP Apple Rate (Market FX)')}
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">{t('出典', 'Source')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/40">
              {visibleRows.map((r) => {
                const isSel = selected.has(r.key);
                const hasDiff = r.prev != null && r.prev !== r.price;
                return (
                  <tr
                    key={r.key}
                    onClick={() => toggleOne(r.key)}
                    className={`cursor-pointer align-middle text-zinc-800 transition ${
                      isSel ? 'bg-zinc-200/60' : 'hover:bg-white/60'
                    }`}
                  >
                    <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={t(`${r.product.name} ${r.date} を選択`, `Select ${r.product.name} (${r.date})`)}
                        checked={isSel}
                        onChange={() => toggleOne(r.key)}
                        className="h-4 w-4 accent-zinc-900"
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-semibold tabular-nums text-zinc-700">{r.date}</td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <CatIcon cat={r.product.category} className="h-4 w-4 shrink-0 text-zinc-400" />
                        <span className="font-bold text-zinc-900">{r.product.name}</span>
                        <span className="text-xs text-zinc-500">({r.sku.label})</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span className={`whitespace-nowrap rounded-lg px-2.5 py-0.5 text-xs font-semibold ${kindBadge[r.kind]}`}>
                        {kindLabel[r.kind]}
                      </span>
                    </td>
                    <td className="max-w-[240px] truncate px-4 py-3.5 text-zinc-600" title={r.event}>
                      {r.event}
                      {r.approx && (
                        <span className="ml-1.5 rounded-md bg-zinc-200/70 px-1.5 py-0.5 text-xs font-medium text-zinc-600">
                          {t('概算', 'Est.')}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                      {hasDiff && <span className="text-xs text-zinc-400 line-through">{yen(r.prev)}</span>}
                      {hasDiff && <span className="mx-1 text-xs text-zinc-400">→</span>}
                      <span className="font-bold text-zinc-900">{yen(r.price)}</span>
                      {isEn ? (
                        r.pt.jpyStorePrice != null && (
                          <span className="ml-1.5 text-xs text-zinc-400">
                            (JP {formatStoreMoney(r.pt.jpyStorePrice, 'JPY')})
                          </span>
                        )
                      ) : (
                        r.usd != null && (
                          <span className="ml-1.5 text-xs text-zinc-400">
                            (${Math.round(r.usd).toLocaleString('en-US')})
                          </span>
                        )
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      {hasDiff ? <DeltaBadge diff={r.price - r.prev!} base={r.prev!} /> : <span className="text-zinc-400">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <InlineFxRateCell pt={r.pt} showMarket={true} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <SourcePopoverBadge pt={r.pt} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > limit && (
        <button className={`${btnCls} mt-4 w-full sm:w-auto`} onClick={() => setLimit(limit + 300)}>
          {t(`さらに表示 (${limit}/${filtered.length})`, `Show More (${limit} / ${filtered.length})`)}
        </button>
      )}
    </div>
  );
}

export default TimelineView;

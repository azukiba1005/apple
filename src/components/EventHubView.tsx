import React from 'react';
import { Archive, ArrowRight, Calendar, GraduationCap, Scale, Sparkles } from 'lucide-react';
import { useStore } from '../utils/storeContext';
import type { Tab } from '../App';

export interface EventHubViewProps {
  onSelectTab: (tab: Tab) => void;
}

export const EventHubView = React.memo(function EventHubView({
  onSelectTab,
}: EventHubViewProps) {
  const { locale, isEdu, buildPath, setIsEdu, t } = useStore();

  const archiveCards: {
    tab: Tab;
    path: string;
    badge: string;
    title: string;
    period: string;
    desc: string;
  }[] = [
    {
      tab: 'hatsuuri_2027',
      path: buildPath('/hatsuuri_2027/'),
      badge: t('直近アーカイブ', 'Latest Archive'),
      title: t('Appleの初売り 2027', 'Apple New Year Sale 2027 (Japan)'),
      period: '2027/01/02 – 2027/01/05',
      desc: t(
        '対象33モデル・最大48,000円分のApple Gift Card還元＋対象iPhone先着115,000名だるまAirTag。直販実質 vs 認定整備済品 vs 中古最安の損得早見表。',
        'Up to ¥48,000 Apple Gift Card across 33 eligible models + limited Daruma AirTag for eligible iPhones, compared against refurbished & used prices.',
      ),
    },
    {
      tab: 'shingakki_2026',
      path: buildPath('/shingakki_2026/'),
      badge: t('学割アーカイブ', 'Edu Promo Archive'),
      title: t('新学期を始めよう 2026（学割キャンペーン）', 'Back to School 2026 (Japan Education)'),
      period: '2026/01/29 – 2026/04/08',
      desc: t(
        '対象Mac（24,000円還元）・iPad（19,000円還元）全21モデルの開催当時定価・当時の学生・教職員価格・実質価格の実績記録（3月追加のM5 Air / M4 iPad Air含む）。',
        'Historical record of 21 eligible Mac (¥24,000 gift card) & iPad (¥19,000 gift card) models with pre-hike education pricing and effective net costs.',
      ),
    },
    {
      tab: 'hatsuuri_2026',
      path: buildPath('/hatsuuri_2026/'),
      badge: t('過去アーカイブ', '2026 Archive'),
      title: t('Appleの初売り 2026', 'Apple New Year Sale 2026 (Japan)'),
      period: '2026/01/02 – 2026/01/05',
      desc: t(
        '対象29モデル＋Beats等5品目・最大38,000円分のApple Gift Card還元＋対象iPhone先着65,000名Daruma AirTagの開催当時定価・実質価格アーカイブ。',
        'Historical record of 29 catalog models + 5 Beats/accessory items with up to ¥38,000 Apple Gift Card and limited Daruma AirTag.',
      ),
    },
  ];

  const handleCardClick = (e: React.MouseEvent<HTMLAnchorElement>, targetTab: Tab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onSelectTab(targetTab);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-2 sm:py-6">
      {/* メインステータスカード */}
      <section className="apple-card rounded-3xl p-6 text-center sm:p-10">
        <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f5f5f7] text-[#1d1d1f]">
          <Calendar className="h-6 w-6" />
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-semibold text-[#6e6e73]">
          {t('イベント・セール状況', 'Apple Event & Promotion Hub')}
        </span>
        <h1 className="mt-3 text-xl font-semibold tracking-tight text-[#1d1d1f] sm:text-3xl">
          {t('現在イベント開催中ではありません', 'No Active Apple Sale Event Right Now')}
        </h1>
        <p className="mx-auto mt-2.5 max-w-xl text-xs leading-relaxed text-[#6e6e73] sm:text-sm">
          {t(
            '次回の「新学期を始めよう（学割キャンペーン）」や「Appleの初売り」が発表・開催されると、この /event/ ページから開催中の特設比較画面へ自動でリダイレクトされます。',
            'When the next Apple Back to School or New Year Sale promotion is announced, visiting /en/event/ will automatically redirect you to the live comparison page.',
          )}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a
            href={buildPath('/hatsuuri_2027/')}
            onClick={(e) => handleCardClick(e, 'hatsuuri_2027')}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0071e3] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0077ed] active:scale-[0.98]"
          >
            <Archive className="h-4 w-4" />
            <span>{t('アーカイブを見る', 'View Sale Archives')}</span>
            <ArrowRight className="h-4 w-4" />
          </a>

          <a
            href={buildPath('/')}
            onClick={(e) => handleCardClick(e, 'compare')}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-black/[0.08] bg-white px-5 py-2.5 text-sm font-medium text-[#1d1d1f] transition hover:bg-[#f5f5f7] active:scale-[0.98]"
          >
            <Scale className="h-4 w-4" />
            <span>{t('通常のモデル比較へ', 'Go to Model Compare')}</span>
          </a>
        </div>
      </section>

      {/* 過去アーカイブ直接選択リンク一覧（2.B） */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold tracking-tight text-[#1d1d1f] sm:text-base">
            {t('過去のセール・学割キャンペーン アーカイブ', 'Past Apple Sale & Education Promo Archives')}
          </h2>
          <span className="text-xs text-[#86868b]">
            {t(`全${archiveCards.length}件`, `${archiveCards.length} archives`)}
          </span>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-3">
          {archiveCards.map((item) => (
            <a
              key={item.tab}
              href={item.path}
              onClick={(e) => handleCardClick(e, item.tab)}
              className="apple-card group flex flex-col justify-between rounded-3xl p-5 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-semibold text-[#424245]">
                    {item.badge}
                  </span>
                  <span className="text-[11px] tabular-nums text-[#86868b]">{item.period}</span>
                </div>
                <h3 className="mt-2.5 text-base font-semibold leading-snug tracking-tight text-[#1d1d1f] group-hover:text-[#0071e3]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#6e6e73]">{item.desc}</p>
              </div>

              <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#0071e3]">
                <span>{t('このアーカイブを開く', 'Open Archive')}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* 通年利用できる学生・教職員向けストア（/jp-edu/ ・ /en-edu/）への案内 */}
      <section className="apple-card flex flex-col items-start justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="shrink-0 rounded-2xl bg-[#6D28D9]/10 p-2.5 text-[#6D28D9]">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#1d1d1f] sm:text-base">
                {t(
                  '通年の学生・教職員価格（学割ストアモード）',
                  'Year-Round Apple Education Store Pricing',
                )}
              </h3>
              <span className="rounded-full bg-[#6D28D9]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#6D28D9]">
                {locale === 'en' ? '/en-edu/' : '/jp-edu/'}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#6e6e73]">
              {t(
                'Mac・iPad・対象アクセサリに加え、新しく学割対象に追加された Apple Watch（SE 3 / Series 12 / Ultra 4）の学生・教職員価格でスペック比較・予算逆算ができます。',
                'Compare Mac, iPad, displays/pencils, and newly eligible Apple Watch models (SE 3, Series 12, Ultra 4) at official U.S. Apple Education Store USD prices.',
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!isEdu) setIsEdu(true);
            onSelectTab('compare');
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>
            {isEdu
              ? t('学割モデルを比較する', 'Compare Edu Models')
              : t('学割モードへ切り替え', 'Switch to Edu Pricing')}
          </span>
        </button>
      </section>
    </div>
  );
});

export default EventHubView;

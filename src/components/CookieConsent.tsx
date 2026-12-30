import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import { useStore } from '../utils/storeContext';

/** Cookie 同意の保存キー（バージョンを上げると全ユーザーに再同意を求める） */
export const LS_COOKIE_CONSENT = 'apple-price-atlas:cookie-consent:v1';
/** フッター等から設定画面を再表示するためのイベント名 */
export const OPEN_COOKIE_SETTINGS_EVENT = 'apple-price-atlas:open-cookie-settings';
/** 同意内容が変わったときに発火するイベント名（detail: CookieConsentState） */
export const COOKIE_CONSENT_CHANGE_EVENT = 'apple-price-atlas:cookie-consent-change';

export type CookieConsentState = {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
};

export function getCookieConsent(): CookieConsentState | null {
  try {
    const raw = localStorage.getItem(LS_COOKIE_CONSENT);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object') return null;
    return { necessary: true, analytics: !!v.analytics, marketing: !!v.marketing, updatedAt: String(v.updatedAt ?? '') };
  } catch {
    return null;
  }
}

export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS_EVENT));
}

function saveConsent(analytics: boolean, marketing: boolean): CookieConsentState {
  const state: CookieConsentState = { necessary: true, analytics, marketing, updatedAt: new Date().toISOString() };
  try { localStorage.setItem(LS_COOKIE_CONSENT, JSON.stringify(state)); } catch { /* noop */ }
  window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_CHANGE_EVENT, { detail: state }));
  return state;
}

type Category = { key: 'necessary' | 'analytics' | 'marketing'; title: string; desc: string; locked?: boolean };

function Toggle({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange?: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/25 ${
        checked ? 'bg-[#0071e3]' : 'bg-[#e5e5ea]'
      } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
    >
      <span className={`inline-block h-[27px] w-[27px] transform rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15)] transition-transform duration-300 ${checked ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
    </button>
  );
}

export default function CookieConsent() {
  const { locale, t, buildPath } = useStore();
  const [bannerOpen, setBannerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  const categories = useMemo<Category[]>(
    () => [
      {
        key: 'necessary',
        title: t('必須', 'Strictly Necessary'),
        desc: t(
          'テーマ設定・比較表示設定・製品データのキャッシュなど、サイトの基本機能に必要なローカルストレージです。無効にすることはできません。',
          'Local storage required for core functionality such as comparison preferences and local product dataset caching. Always active.',
        ),
        locked: true,
      },
      {
        key: 'analytics',
        title: t('分析', 'Analytics'),
        desc: t(
          'アクセス状況を匿名で集計し、サイト改善に役立てるための計測（Cloudflare Web Analytics・Google Analytics）を許可します。',
          'Allows anonymous traffic measurement (Cloudflare Web Analytics & Google Analytics) to help us improve the site.',
        ),
      },
      {
        key: 'marketing',
        title: t('広告・アフィリエイト', 'Affiliate Attribution'),
        desc: t(
          '楽天市場・Yahoo!ショッピング等のアフィリエイトリンク経由で、遷移先事業者が成果計測用の Cookie を利用することを許可します。',
          'Allows partner merchants (Rakuten, Yahoo! Shopping, Amazon.co.jp, etc.) to use attribution cookies when you follow marketplace links.',
        ),
      },
    ],
    [t],
  );

  useEffect(() => {
    const cur = getCookieConsent();
    if (!cur) setBannerOpen(true);
    else { setAnalytics(cur.analytics); setMarketing(cur.marketing); }

    const open = () => {
      const c = getCookieConsent();
      setAnalytics(c?.analytics ?? false);
      setMarketing(c?.marketing ?? false);
      setSettingsOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSettingsOpen(false); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [settingsOpen]);

  const finish = useCallback((a: boolean, m: boolean) => {
    saveConsent(a, m);
    setAnalytics(a);
    setMarketing(m);
    setBannerOpen(false);
    setSettingsOpen(false);
  }, []);

  const values: Record<Category['key'], boolean> = { necessary: true, analytics, marketing };
  const setters: Partial<Record<Category['key'], (v: boolean) => void>> = { analytics: setAnalytics, marketing: setMarketing };
  const privacyHref = buildPath('/privacy/');

  return (
    <>
      {bannerOpen && !settingsOpen && (
        <div
          role="region"
          aria-label={t('Cookieの利用について', 'Cookie Preferences')}
          className="fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <div className="mx-auto flex max-w-5xl flex-col gap-4 liquid-glass rounded-3xl p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
            <div className="flex min-w-0 flex-1 gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <Cookie className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-bold text-zinc-900">
                  {t('Cookie の利用について', 'Cookie & Local Storage Preferences')}
                </p>
                {locale === 'en' ? (
                  <p className="text-xs leading-relaxed text-zinc-600">
                    We use cookies and local storage for essential site features, anonymous analytics, and marketplace affiliate attribution. Select &ldquo;Accept All&rdquo; to consent, or review our{' '}
                    <a
                      href={privacyHref}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        window.history.pushState(null, '', privacyHref);
                        window.dispatchEvent(new PopStateEvent('popstate'));
                      }}
                      className="font-medium text-[#0071e3] underline underline-offset-2 hover:text-[#0077ed]"
                    >
                      Privacy Policy
                    </a>
                    .
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-zinc-600">
                    当サイトでは、サイトの基本機能の提供、アクセス解析、アフィリエイトの成果計測のために Cookie およびローカルストレージを利用します。
                    「すべて同意」を選択すると、これらの利用に同意したものとみなされます。詳しくは
                    <a
                      href={privacyHref}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        window.history.pushState(null, '', privacyHref);
                        window.dispatchEvent(new PopStateEvent('popstate'));
                      }}
                      className="mx-0.5 font-medium text-[#0071e3] underline underline-offset-2 hover:text-[#0077ed]"
                    >
                      プライバシーポリシー
                    </a>
                    をご確認ください。
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rounded-full px-4 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              >
                {t('設定', 'Customize')}
              </button>
              <button
                type="button"
                onClick={() => finish(false, false)}
                className="rounded-full bg-[#767680]/[0.12] px-4 py-2 text-xs font-semibold text-[#1d1d1f] hover:bg-[#767680]/[0.18]"
              >
                {t('必須のみ', 'Essential Only')}
              </button>
              <button
                type="button"
                onClick={() => finish(true, true)}
                className="rounded-full bg-[#0071e3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0077ed]"
              >
                {t('すべて同意', 'Accept All')}
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setSettingsOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cookie-settings-title"
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass liquid-glass-strong animate-sheet-up flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4">
              <div className="flex items-center gap-2">
                <Cookie className="h-5 w-5 text-amber-600" />
                <h2 id="cookie-settings-title" className="text-base font-bold text-zinc-900">
                  {t('Cookie 設定', 'Cookie Preferences')}
                </h2>
              </div>
              <button
                type="button"
                aria-label={t('閉じる', 'Close')}
                onClick={() => setSettingsOpen(false)}
                className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              <p className="text-xs leading-relaxed text-zinc-600">
                {t(
                  '利用目的ごとに Cookie 等の利用可否を選択できます。設定はいつでもフッターの「Cookie 設定」から変更できます。',
                  'Choose which categories of cookies and local storage you allow. You can update your choices anytime via "Cookie Settings" in the footer.',
                )}
              </p>
              {categories.map((c) => (
                <div key={c.key} className="rounded-2xl bg-white/60 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900">{c.title}</span>
                      {c.locked && (
                        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500">
                          {t('常に有効', 'Always Active')}
                        </span>
                      )}
                    </div>
                    <Toggle label={c.title} checked={values[c.key]} disabled={c.locked} onChange={setters[c.key]} />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">{c.desc}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-black/[0.06] px-5 py-4 sm:flex-row sm:justify-end" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
              <button type="button" onClick={() => finish(false, false)} className="rounded-full bg-[#767680]/[0.12] px-4 py-2 text-xs font-semibold text-[#1d1d1f] hover:bg-[#767680]/[0.18]">
                {t('すべて拒否', 'Reject Optional')}
              </button>
              <button type="button" onClick={() => finish(analytics, marketing)} className="rounded-full bg-[#767680]/[0.12] px-4 py-2 text-xs font-semibold text-[#1d1d1f] hover:bg-[#767680]/[0.18]">
                {t('選択内容を保存', 'Save Preferences')}
              </button>
              <button type="button" onClick={() => finish(true, true)} className="rounded-full bg-[#0071e3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0077ed]">
                {t('すべて同意', 'Accept All')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  FileCheck2,
  Globe,
  Inbox,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          action?: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

export type PortalRole = 'owner' | 'admin' | 'user';
export type PortalLinkMode = 'default' | 'direct';
export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface PortalUser {
  email: string;
  role: PortalRole;
  displayName: string;
  note: string;
  addedBy: string;
  createdAt: string;
  updatedAt: string;
  isOwnerBootstrap?: boolean;
}

export interface PortalApiKey {
  id: string;
  userEmail: string;
  name: string;
  keyPrefix: string;
  linkMode: PortalLinkMode;
  requestCount: number;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  ownerRole?: PortalRole | null;
  ownerDisplayName?: string | null;
}

export interface PortalMember {
  email: string;
  role: PortalRole;
  displayName: string;
  note: string;
  addedBy: string;
  createdAt: string;
  updatedAt: string;
  activeKeyCount: number;
  totalRequests: number;
  isOwnerBootstrap?: boolean;
}

export interface PortalApplication {
  id: string;
  email: string;
  applicantName: string;
  websiteOrSns: string;
  purpose: string;
  status: ApplicationStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  discordMessageId: string | null;
  createdAt: string;
}

export interface PortalApplicationCounts {
  pending: number;
  approved: number;
  rejected: number;
  total: number;
}

interface PortalMePayload {
  authenticated: boolean;
  authSource?: string;
  accessApiConfigured?: boolean;
  code?: string;
  email?: string | null;
  error?: string;
  user?: PortalUser;
  limits?: {
    rateLimitPerMin: number | null;
    maxActiveKeys: number | null;
    activeKeyCount: number;
  };
  myKeys?: PortalApiKey[];
  members?: PortalMember[];
  allKeys?: PortalApiKey[];
  applications?: PortalApplication[];
  applicationCounts?: PortalApplicationCounts;
}

interface AccessSyncStatus {
  synced: boolean;
  skipped?: boolean;
  reason?: string;
  error?: string;
  memberCount?: number;
  policyName?: string;
  policyMode?: string;
  syncedAt?: string;
}

interface EmailDeliveryStatus {
  sent: boolean;
  skipped?: boolean;
  reason?: string;
  error?: string;
  emailId?: string | null;
}

type PublicCheckStatus = 'approved' | 'pending' | 'rejected' | 'not_found';

interface PublicApplicationStatusPayload {
  status: PublicCheckStatus;
  appliedDate: string | null;
  message: string;
}

interface SavedLocalApplication {
  applicationId: string;
  submittedAt: string;
}

const LS_SAVED_APPLICATION_KEY = 'apple-price-atlas:api-application:v1';

function readSavedApplicationFromStorage(): SavedLocalApplication | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LS_SAVED_APPLICATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.applicationId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        parsed.applicationId.trim(),
      )
    ) {
      return {
        applicationId: parsed.applicationId.trim(),
        submittedAt:
          typeof parsed.submittedAt === 'string' ? parsed.submittedAt : new Date().toISOString(),
      };
    }
  } catch {
    /* ignore storage errors */
  }
  return null;
}

function writeSavedApplicationToStorage(applicationId: string): SavedLocalApplication | null {
  const cleanId = String(applicationId ?? '').trim();
  if (!cleanId) return null;
  const record: SavedLocalApplication = {
    applicationId: cleanId,
    submittedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LS_SAVED_APPLICATION_KEY, JSON.stringify(record));
    } catch {
      /* ignore storage errors */
    }
  }
  return record;
}

function clearSavedApplicationFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LS_SAVED_APPLICATION_KEY);
  } catch {
    /* ignore storage errors */
  }
}

interface DevelopersViewProps {
  onNavigateView: (view: 'app' | 'developers' | 'terms' | 'privacy', section?: string | null) => void;
  toast: (msg: string) => void;
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';

function resolveBuildTimeTurnstileSiteKey(): string {
  const raw = String(
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_TURNSTILE_SITE_KEY ?? '',
  ).trim();
  if (!raw || /^your_/i.test(raw) || raw === TURNSTILE_TEST_SITE_KEY) {
    return '';
  }
  return raw;
}

async function resolveEffectiveTurnstileSiteKey(): Promise<string> {
  const buildKey = resolveBuildTimeTurnstileSiteKey();
  try {
    const res = await fetch('/api/apply', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      if (data?.turnstileSiteKey && typeof data.turnstileSiteKey === 'string') {
        return data.turnstileSiteKey.trim();
      }
    }
  } catch {
    /* ignore */
  }
  return buildKey || TURNSTILE_TEST_SITE_KEY;
}

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();

  const existing = document.querySelector<HTMLScriptElement>(
    'script[data-apa-turnstile="1"]',
  );
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Turnstile load error')), {
        once: true,
      });
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.apaTurnstile = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Turnstile script failed to load'));
    document.head.appendChild(script);
  });
}

function buildExternalSiteHref(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^@[a-zA-Z0-9_]{1,30}$/.test(s)) {
    return `https://x.com/${s.slice(1)}`;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) {
    return `https://${s}`;
  }
  return null;
}

const cardCls = 'apple-card rounded-3xl';
const inputCls =
  'w-full rounded-2xl border border-black/10 bg-[#f5f5f7] px-3.5 py-2.5 text-sm font-medium text-[#1d1d1f] outline-none transition placeholder:text-[#86868b] hover:bg-[#ebebf0] focus:border-[#0071e3] focus:bg-white focus:ring-2 focus:ring-[#0071e3]/20';
const primaryBtn =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#0071e3] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white transition hover:bg-[#0077ed] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';
const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#f5f5f7] px-3.5 py-2 text-xs font-semibold text-[#1d1d1f] transition hover:bg-[#e8e8ed] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '未使用';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function RoleBadge({ role }: { role: PortalRole }) {
  if (role === 'owner') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-2.5 py-0.5 text-xs font-semibold text-white">
        <Sparkles className="h-3 w-3 text-[#ffd60a]" />
        <span>Owner · 無制限</span>
      </span>
    );
  }
  if (role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#0071e3]/12 px-2.5 py-0.5 text-xs font-semibold text-[#0071e3]">
        <ShieldCheck className="h-3 w-3" />
        <span>Admin · 300 req/m</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-0.5 text-xs font-semibold text-[#3a3a3c]">
      <span>User · 60 req/m</span>
    </span>
  );
}

function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#34c759]/15 px-2.5 py-0.5 text-xs font-semibold text-[#248a3d]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>承認済み</span>
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#ff3b30]/12 px-2.5 py-0.5 text-xs font-semibold text-[#ff3b30]">
        <XCircle className="h-3.5 w-3.5" />
        <span>却下済み</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#ff9500]/15 px-2.5 py-0.5 text-xs font-semibold text-[#b26200]">
      <Clock className="h-3.5 w-3.5" />
      <span>未審査</span>
    </span>
  );
}

const API_ENDPOINTS_DOC = [
  {
    method: 'GET',
    path: '/api/v1/products',
    summary: '全製品カタログ取得（380機種超）',
    params: '?category=iphone|ipad|mac|watch|airpods &q=検索語 &limit=50 &offset=0 &affiliate=default|raw',
    desc: '歴代iPhone・iPad・Mac・Apple Watch・AirPodsの製品一覧、SKU構成、キャリア価格、価格改定履歴、中古相場を一括取得します。',
  },
  {
    method: 'GET',
    path: '/api/v1/products/:id',
    summary: '指定モデルの32項目詳細スペック・4キャリア価格・為替データ完全取得',
    params: '例: /api/v1/products/iphone-16?affiliate=raw',
    desc: '32項目以上の構造化スペック（specSheet）、docomo/au/SoftBank/楽天モバイルの一括・2年返却・MNP実質負担額、全価格改定履歴、発売時為替＆現在レート理論価格、認定整備済品在庫を単一JSONで返します。',
  },
  {
    method: 'GET',
    path: '/api/v1/used-price',
    summary: 'リアルタイム中古・未使用品ショップ横断在庫＆最安ランキング',
    params: '?id=iphone-16&storage=128GB または ?q=iPhone+15+128GB &affiliate=default|raw',
    desc: '楽天市場・Yahoo!ショッピングから状態ランク・SIMフリー判定・大手中古ショップ認定済みの最安出品リスト（最大50件）を取得します（Cloudflareエッジキャッシュ10分対応）。',
  },
  {
    method: 'GET',
    path: '/api/v1/refurbished',
    summary: 'Apple認定整備済品のリアルタイム在庫・新品定価割引率リスト',
    params: '?category=mac|ipad|iphone|watch|airpods &q=M3 &affiliate=default|raw',
    desc: 'Apple公式整備済製品ページの現在庫、新品定価からの割引額・割引率（%）、中古最安相場との価格差を取得します（エッジキャッシュ15分対応）。',
  },
];

type ConsoleSubTab = 'keys' | 'applications' | 'members' | 'docs';

function readInitialRequestedSubTab(): ConsoleSubTab | null {
  if (typeof window === 'undefined') return null;
  const p = new URLSearchParams(window.location.search);
  const t = (p.get('tab') || '').trim().toLowerCase();
  if (t === 'applications') return 'applications';
  if (t === 'members') return 'members';
  if (t === 'docs') return 'docs';
  if (t === 'keys') return 'keys';
  return null;
}

/* ============================================================================
 * 未ログイン訪問者向け：審査ステータスバッジカード ＆ ステータス確認セクション
 * ============================================================================ */

function PublicStatusResultCard({
  result,
  loginHref,
}: {
  result: PublicApplicationStatusPayload;
  loginHref: string;
}) {
  if (result.status === 'approved') {
    return (
      <div className="rounded-2xl border border-[#34c759]/30 bg-[#34c759]/[0.08] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#34c759]/20 px-2.5 py-0.5 text-xs font-bold text-[#248a3d]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>承認済み</span>
              </span>
              {result.appliedDate && (
                <span className="text-xs text-[#6e6e73] tabular-nums">
                  申請日: {result.appliedDate}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm font-medium leading-relaxed text-[#1d1d1f]">
              {result.message ||
                '承認されています！上の「Cloudflare Access でログイン」ボタンから申請メールアドレスでログインし、APIキーを発行できます。'}
            </p>
          </div>
          <a href={loginHref} className={`${primaryBtn} shrink-0`}>
            <Lock className="h-4 w-4" />
            <span>Cloudflare Access でログイン</span>
          </a>
        </div>
      </div>
    );
  }

  if (result.status === 'pending') {
    return (
      <div className="rounded-2xl border border-[#ff9500]/30 bg-[#ff9500]/[0.08] p-4 sm:p-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ff9500]/20 px-2.5 py-0.5 text-xs font-bold text-[#b26200]">
              <Clock className="h-3.5 w-3.5" />
              <span>審査中</span>
            </span>
            {result.appliedDate && (
              <span className="text-xs text-[#6e6e73] tabular-nums">
                申請日: {result.appliedDate}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm font-medium leading-relaxed text-[#1d1d1f]">
            {result.message ||
              '現在審査中です。承認されるとメールが届き、そのままログインできるようになります。'}
          </p>
        </div>
      </div>
    );
  }

  if (result.status === 'rejected') {
    return (
      <div className="rounded-2xl border border-black/10 bg-[#f5f5f7] p-4 sm:p-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.08] px-2.5 py-0.5 text-xs font-semibold text-[#6e6e73]">
              <span>審査結果</span>
            </span>
            {result.appliedDate && (
              <span className="text-xs text-[#6e6e73] tabular-nums">
                申請日: {result.appliedDate}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm font-medium leading-relaxed text-[#3a3a3c]">
            {result.message || '誠に恐れ入りますが、今回の申請は見送りとなりました。'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-black/10 bg-white/85 p-4 sm:p-5">
      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-0.5 text-xs font-semibold text-[#6e6e73]">
          <span>該当なし</span>
        </span>
        <p className="text-xs sm:text-sm font-medium leading-relaxed text-[#3a3a3c]">
          {result.message ||
            '該当するメールアドレスの申請が見つかりませんでした。下のフォームから新規申請を行えます。'}
        </p>
      </div>
    </div>
  );
}

function SavedApplicationAutoBanner({
  savedApp,
  loginHref,
  onClear,
}: {
  savedApp: SavedLocalApplication;
  loginHref: string;
  onClear: () => void;
}) {
  const [checking, setChecking] = useState(true);
  const [statusResult, setStatusResult] = useState<PublicApplicationStatusPayload | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const fetchSavedStatus = useCallback(async () => {
    setChecking(true);
    setCheckError(null);
    try {
      const res = await fetch('/api/application-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId: savedApp.applicationId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setCheckError(data?.error || '審査状況の取得に失敗しました。');
        return;
      }
      if (data?.status === 'not_found') {
        onClear();
        return;
      }
      setStatusResult({
        status: data.status,
        appliedDate: data.appliedDate ?? null,
        message: data.message || '',
      });
    } catch {
      setCheckError('通信エラーのため審査状況を取得できませんでした。');
    } finally {
      setChecking(false);
    }
  }, [savedApp.applicationId, onClear]);

  useEffect(() => {
    fetchSavedStatus();
  }, [fetchSavedStatus]);

  return (
    <div className="liquid-glass rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
          <Mail className="h-3.5 w-3.5" />
          <span>このブラウザからの申請ステータス</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={fetchSavedStatus}
            disabled={checking}
            className={secondaryBtn}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>最新の状態に更新</span>
          </button>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-3 py-2 text-xs font-semibold text-[#6e6e73] transition hover:bg-black/[0.1] hover:text-[#1d1d1f]"
            title="このブラウザに保存された申請IDの表示を解除します"
          >
            <X className="h-3.5 w-3.5" />
            <span>表示を解除</span>
          </button>
        </div>
      </div>

      {checking && !statusResult ? (
        <div className="flex items-center gap-2 rounded-2xl bg-white/75 px-4 py-3 text-xs sm:text-sm text-[#6e6e73]">
          <RefreshCw className="h-4 w-4 animate-spin text-[#0071e3]" />
          <span>最新の審査ステータスを確認しています...</span>
        </div>
      ) : checkError ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#ff3b30]/25 bg-[#ff3b30]/[0.06] px-4 py-3 text-xs sm:text-sm text-[#d70015]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{checkError}</span>
        </div>
      ) : (
        statusResult && <PublicStatusResultCard result={statusResult} loginHref={loginHref} />
      )}
    </div>
  );
}

function PublicApplicationStatusChecker({
  prefillEmail,
  loginHref,
}: {
  prefillEmail?: string | null;
  loginHref: string;
}) {
  const [queryEmail, setQueryEmail] = useState(prefillEmail || '');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<PublicApplicationStatusPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (prefillEmail && !queryEmail) {
      setQueryEmail(prefillEmail);
    }
  }, [prefillEmail, queryEmail]);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryEmail.trim().toLowerCase();
    if (!trimmed) return;

    setChecking(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/application-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setResult(null);
        setErrorMsg(data?.error || '審査状況の確認に失敗しました。時間をおいて再度お試しください。');
        return;
      }
      setResult({
        status: data.status,
        appliedDate: data.appliedDate ?? null,
        message: data.message || '',
      });
    } catch {
      setResult(null);
      setErrorMsg('通信エラーが発生しました。時間をおいて再度お試しください。');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="liquid-glass rounded-3xl p-5 sm:p-7">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] px-2.5 py-0.5 text-xs font-semibold text-[#3a3a3c]">
            <Search className="h-3.5 w-3.5 text-[#0071e3]" />
            <span>Application Status Check</span>
          </div>
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#1d1d1f]">
            審査状況を確認する
          </h2>
          <p className="text-xs leading-relaxed text-[#6e6e73]">
            申請済みのメールアドレスを入力すると、現在の審査ステータス（承認済み・審査中）をすぐに確認できます。
          </p>
        </div>

        <form
          onSubmit={handleCheck}
          className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:max-w-md"
        >
          <input
            type="email"
            required
            maxLength={254}
            value={queryEmail}
            onChange={(e) => setQueryEmail(e.target.value)}
            placeholder="申請したメールアドレスを入力"
            className={`bg-white/90 ${inputCls}`}
            disabled={checking}
          />
          <button
            type="submit"
            disabled={checking || !queryEmail.trim()}
            className={`${primaryBtn} shrink-0`}
          >
            <Search className="h-4 w-4" />
            <span>{checking ? '確認中...' : '確認する'}</span>
          </button>
        </form>
      </div>

      {errorMsg && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-[#ff3b30]/25 bg-[#ff3b30]/[0.06] px-4 py-3 text-xs sm:text-sm font-medium text-[#d70015]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {result && (
        <div className="mt-4">
          <PublicStatusResultCard result={result} loginHref={loginHref} />
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 未ログイン訪問者向け：新規API利用申請フォーム（Cloudflare Turnstile 保護付き）
 * ============================================================================ */

function PublicApiApplicationForm({
  prefillEmail,
  onNavigateView,
  onApplicationSubmitted,
  toast,
}: {
  prefillEmail?: string | null;
  onNavigateView: DevelopersViewProps['onNavigateView'];
  onApplicationSubmitted?: (applicationId: string) => void;
  toast: (msg: string) => void;
}) {
  const [email, setEmail] = useState(prefillEmail || '');
  const [applicantName, setApplicantName] = useState('');
  const [websiteOrSns, setWebsiteOrSns] = useState('');
  const [purpose, setPurpose] = useState('');
  const [agreed, setAgreed] = useState(false);

  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileUnavailable, setTurnstileUnavailable] = useState(false);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  useEffect(() => {
    if (prefillEmail && !email) {
      setEmail(prefillEmail);
    }
  }, [prefillEmail, email]);

  useEffect(() => {
    if (submittedEmail) return;
    let cancelled = false;

    Promise.all([resolveEffectiveTurnstileSiteKey(), loadTurnstileScript()])
      .then(([siteKey]) => {
        if (cancelled || !turnstileContainerRef.current || !window.turnstile) return;
        if (turnstileWidgetIdRef.current) {
          try {
            window.turnstile.remove(turnstileWidgetIdRef.current);
          } catch {
            /* ignore */
          }
          turnstileWidgetIdRef.current = null;
        }
        const widgetId = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          action: 'api_apply',
          callback: (token: string) => {
            if (!cancelled) {
              setTurnstileToken(token);
              setTurnstileReady(true);
            }
          },
          'expired-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
          'error-callback': () => {
            if (!cancelled) {
              setTurnstileToken('');
              setTurnstileUnavailable(true);
            }
          },
        });
        turnstileWidgetIdRef.current = widgetId;
        setTurnstileReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          // オフライン開発環境等でスクリプトが読めない場合もフォーム操作自体は阻害しない
          setTurnstileUnavailable(true);
        }
      });

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          /* ignore */
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [submittedEmail]);

  const resetTurnstile = () => {
    setTurnstileToken('');
    if (turnstileWidgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        /* ignore */
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!agreed) {
      setErrorMsg('利用規約およびプライバシーポリシーへの同意チェックが必要です。');
      return;
    }

    if (!turnstileUnavailable && turnstileReady && !turnstileToken) {
      setErrorMsg('Cloudflare Turnstile（ボット防止チェック）の完了をお待ちください。');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          applicantName: applicantName.trim(),
          websiteOrSns: websiteOrSns.trim(),
          purpose: purpose.trim(),
          agreedToTerms: agreed,
          turnstileToken,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setErrorMsg(data?.error || '申請の送信に失敗しました。入力内容をご確認ください。');
        resetTurnstile();
        return;
      }

      if (typeof data?.applicationId === 'string' && data.applicationId.trim()) {
        writeSavedApplicationToStorage(data.applicationId);
        onApplicationSubmitted?.(data.applicationId.trim());
      }
      setSubmittedEmail(email.trim().toLowerCase());
      toast('API利用申請を受け付けました');
    } catch {
      setErrorMsg('通信エラーが発生しました。時間をおいて再度お試しください。');
      resetTurnstile();
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedEmail) {
    return (
      <div className="liquid-glass rounded-3xl p-6 sm:p-8">
        <div className="mx-auto max-w-2xl space-y-4 text-center py-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#34c759]/15 text-[#248a3d]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f]">
            申請を受け付けました
          </h2>
          <p className="text-sm leading-relaxed text-[#3a3a3c]">
            申請を受け付けました。審査完了後、ご登録のメールアドレス（<strong className="font-semibold text-[#1d1d1f]">{submittedEmail}</strong>）宛に承認完了メールが届き、Cloudflare Access からそのままログイン可能になります。
          </p>
          <p className="text-xs leading-relaxed text-[#6e6e73]">
            このブラウザで再度このページを開くと上部に最新の審査ステータスが自動表示されるほか、「審査状況を確認する」欄からもいつでも確認できます。
          </p>
          <div className="pt-2">
            <a href="/api/portal/login" className={secondaryBtn}>
              <Lock className="h-3.5 w-3.5 text-[#0071e3]" />
              <span>承認済みの方はこちら（Cloudflare Access ログイン）</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="liquid-glass rounded-3xl p-6 sm:p-8">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
          <FileCheck2 className="h-3.5 w-3.5" />
          <span>API Access Application</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f]">
          新規API利用申請フォーム
        </h2>
        <p className="text-xs sm:text-sm leading-relaxed text-[#6e6e73]">
          ブログ・価格比較メディア・個人開発ツール等で Apple Price Atlas API（<code className="rounded bg-white/80 px-1.5 py-0.5 text-xs text-[#1d1d1f]">/api/v1/*</code>）をご利用になりたい方は、以下のフォームから申請してください。管理者の承認と同時に Cloudflare Access の許可リストへ自動登録されます。
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#1d1d1f]">
              1. メールアドレス <span className="text-[#ff3b30]">*</span>
            </label>
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={`mt-1.5 bg-white/90 ${inputCls}`}
              disabled={submitting}
            />
            <p className="mt-1 text-[11px] text-[#6e6e73]">
              ※ 承認後、このメールアドレスを Cloudflare Access のログイン（ワンタイムPIN等）に使用します。
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1d1d1f]">
              2. お名前 / ハンドルネーム <span className="text-[#ff3b30]">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              placeholder="例: あざりん / 山田 太郎"
              className={`mt-1.5 bg-white/90 ${inputCls}`}
              disabled={submitting}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#1d1d1f]">
            3. 利用予定のWebサイトURL または SNSアカウント <span className="text-[#ff3b30]">*</span>
          </label>
          <input
            type="text"
            required
            maxLength={250}
            value={websiteOrSns}
            onChange={(e) => setWebsiteOrSns(e.target.value)}
            placeholder="例: https://example.com または @your_handle"
            className={`mt-1.5 bg-white/90 ${inputCls}`}
            disabled={submitting}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#1d1d1f]">
            4. 利用目的・実装予定の内容 <span className="text-[#ff3b30]">*</span>
          </label>
          <textarea
            required
            rows={4}
            minLength={5}
            maxLength={2000}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="例: ガジェットレビュー記事内で iPhone 各世代のキャリア実質価格・中古最安値を自動表示する比較ウィジェットとして利用予定"
            className={`mt-1.5 resize-y bg-white/90 ${inputCls}`}
            disabled={submitting}
          />
        </div>

        {/* 5. 規約・プライバシー同意チェック */}
        <div className="rounded-2xl border border-black/[0.06] bg-white/75 p-4">
          <label className="flex cursor-pointer items-start gap-2.5 text-xs sm:text-sm text-[#1d1d1f]">
            <input
              type="checkbox"
              required
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-black/20 accent-[#0071e3]"
            />
            <span className="leading-relaxed">
              <a
                href="?view=terms&section=api"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) return;
                  e.preventDefault();
                  onNavigateView('terms', 'api');
                }}
                className="font-semibold text-[#0071e3] underline underline-offset-2 hover:text-[#0077ed]"
              >
                利用規約（API利用規約）
              </a>
              および
              <a
                href="?view=privacy&section=api"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) return;
                  e.preventDefault();
                  onNavigateView('privacy', 'api');
                }}
                className="mx-0.5 font-semibold text-[#0071e3] underline underline-offset-2 hover:text-[#0077ed]"
              >
                プライバシーポリシー
              </a>
              に同意する <span className="text-[#ff3b30]">*</span>
            </span>
          </label>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-2xl border border-[#ff3b30]/25 bg-[#ff3b30]/[0.06] px-4 py-3 text-xs sm:text-sm font-medium text-[#d70015]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Cloudflare Turnstile Widget + Submit Button */}
        <div className="flex flex-col gap-4 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-h-[65px]">
            <div ref={turnstileContainerRef} />
          </div>

          <button
            type="submit"
            disabled={
              submitting ||
              !email.trim() ||
              !applicantName.trim() ||
              !websiteOrSns.trim() ||
              !purpose.trim() ||
              !agreed
            }
            className={primaryBtn}
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? '送信中...' : 'API利用を申請する'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

/* ============================================================================
 * メインコンポーネント: DevelopersView
 * ============================================================================ */

export function DevelopersView({ onNavigateView, toast }: DevelopersViewProps) {
  const initialTabRef = useRef<ConsoleSubTab | null>(readInitialRequestedSubTab());
  const [loading, setLoading] = useState(true);
  const [portalState, setPortalState] = useState<PortalMePayload | null>(null);
  const [httpStatus, setHttpStatus] = useState<number>(200);
  const [activeSubTab, setActiveSubTab] = useState<ConsoleSubTab>(
    initialTabRef.current ?? 'keys',
  );

  // Issue Key Form
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyLinkMode, setNewKeyLinkMode] = useState<PortalLinkMode>('default');
  const [issuingKey, setIssuingKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{
    rawKey: string;
    name: string;
    linkMode: PortalLinkMode;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);
  const [showRevokedMine, setShowRevokedMine] = useState(false);

  // Application Review State (Owner / Admin)
  const [appFilter, setAppFilter] = useState<'pending' | 'all' | 'approved' | 'rejected'>(
    'pending',
  );
  const [busyAppId, setBusyAppId] = useState<string | null>(null);

  // Member Management Form (Owner / Admin)
  const [memberEmail, setMemberEmail] = useState('');
  const [memberDisplayName, setMemberDisplayName] = useState('');
  const [memberRole, setMemberRole] = useState<'user' | 'admin'>('user');
  const [memberNote, setMemberNote] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [busyMemberEmail, setBusyMemberEmail] = useState<string | null>(null);
  const [syncingAccess, setSyncingAccess] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<AccessSyncStatus | null>(null);
  const [lastEmailResult, setLastEmailResult] = useState<EmailDeliveryStatus | null>(null);
  const [savedLocalApp, setSavedLocalApp] = useState<SavedLocalApplication | null>(() =>
    readSavedApplicationFromStorage(),
  );

  // Interactive API Sandbox
  const [sandboxKey, setSandboxKey] = useState('');
  const [sandboxEndpoint, setSandboxEndpoint] = useState('/api/v1/products/iphone-16');
  const [sandboxAffiliate, setSandboxAffiliate] = useState<'' | 'default' | 'raw'>('');
  const [sandboxRunning, setSandboxRunning] = useState(false);
  const [sandboxResult, setSandboxResult] = useState<{
    status: number;
    headers: Record<string, string>;
    body: string;
    elapsedMs: number;
  } | null>(null);

  const fetchPortalMe = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/portal/me', {
        headers: { Accept: 'application/json' },
        redirect: 'manual',
      });
      if (
        res.type === 'opaqueredirect' ||
        res.status === 302 ||
        res.status === 301 ||
        res.status === 0
      ) {
        setHttpStatus(401);
        setPortalState({
          authenticated: false,
          code: 'ACCESS_LOGIN_REQUIRED',
          error: 'Cloudflare Access での認証が必要です。',
        });
        setActiveSubTab('docs');
        return;
      }
      setHttpStatus(res.status);
      const data = (await res.json().catch(() => null)) as PortalMePayload | null;
      setPortalState(data);
      if (!res.ok || !data?.authenticated) {
        setActiveSubTab('docs');
      } else {
        const isStaffNow = data.user?.role === 'owner' || data.user?.role === 'admin';
        const requested = initialTabRef.current;
        if (requested) {
          initialTabRef.current = null;
          if ((requested === 'applications' || requested === 'members') && !isStaffNow) {
            setActiveSubTab('keys');
          } else {
            setActiveSubTab(requested);
          }
        } else {
          setActiveSubTab((cur) =>
            cur === 'docs' && !isStaffNow ? 'keys' : cur === 'docs' ? 'keys' : cur,
          );
        }
        if ((data.applicationCounts?.pending ?? 0) === 0) {
          setAppFilter((cur) => (cur === 'pending' ? 'all' : cur));
        }
      }
    } catch (err: any) {
      setHttpStatus(503);
      setPortalState({
        authenticated: false,
        code: 'NETWORK_ERROR',
        error: err?.message ?? 'ポータルAPIへ接続できませんでした。',
      });
      setActiveSubTab('docs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPortalMe();
  }, [fetchPortalMe]);

  const user = portalState?.authenticated ? portalState.user ?? null : null;
  const isStaff = user?.role === 'owner' || user?.role === 'admin';
  const myKeys = portalState?.myKeys ?? [];
  const activeMyKeys = useMemo(() => myKeys.filter((k) => !k.revokedAt), [myKeys]);
  const revokedMyKeys = useMemo(() => myKeys.filter((k) => Boolean(k.revokedAt)), [myKeys]);
  const maxActiveKeys = portalState?.limits?.maxActiveKeys ?? null;
  const reachedKeyLimit = maxActiveKeys !== null && activeMyKeys.length >= maxActiveKeys;

  const applications = portalState?.applications ?? [];
  const appCounts: PortalApplicationCounts = portalState?.applicationCounts ?? {
    pending: 0,
    approved: 0,
    rejected: 0,
    total: 0,
  };

  const filteredApplications = useMemo(() => {
    if (appFilter === 'all') return applications;
    return applications.filter((a) => a.status === appFilter);
  }, [applications, appFilter]);

  const totalMyRequests = useMemo(
    () => myKeys.reduce((acc, k) => acc + (k.requestCount || 0), 0),
    [myKeys],
  );

  const selectConsoleSubTab = (nextTab: ConsoleSubTab) => {
    setActiveSubTab(nextTab);
    if (typeof window !== 'undefined') {
      const u = new URL(window.location.href);
      u.searchParams.set('view', 'developers');
      if (nextTab === 'applications') {
        u.searchParams.set('tab', 'applications');
      } else {
        u.searchParams.delete('tab');
      }
      window.history.replaceState(null, '', `${u.pathname}${u.search}`);
    }
  };

  const handleCopy = async (id: string, text: string, label = 'コピーしました') => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      toast(label);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    }
  };

  const handleIssueKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newKeyName.trim();
    if (!trimmed) {
      toast('キーの識別名を入力してください');
      return;
    }
    setIssuingKey(true);
    try {
      const res = await fetch('/api/portal/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, linkMode: newKeyLinkMode }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || 'APIキーの発行に失敗しました');
        return;
      }
      setNewKeyName('');
      if (data?.rawKey) {
        setRevealedKey({
          rawKey: data.rawKey,
          name: data.key?.name || trimmed,
          linkMode: data.key?.linkMode || newKeyLinkMode,
        });
        setSandboxKey(data.rawKey);
      }
      toast('新しいAPIキーを発行しました');
      await fetchPortalMe();
    } catch {
      toast('通信エラーが発生しました');
    } finally {
      setIssuingKey(false);
    }
  };

  const handleSwitchLinkMode = async (key: PortalApiKey, nextMode: PortalLinkMode) => {
    if (key.linkMode === nextMode) return;
    setBusyKeyId(key.id);
    try {
      const res = await fetch(`/api/portal/keys/${encodeURIComponent(key.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkMode: nextMode }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || 'リンクモードの変更に失敗しました');
        return;
      }
      toast(
        nextMode === 'direct'
          ? '直リンクモード（affiliate=raw）へ切り替えました'
          : '標準もしもアフィリエイトモードへ切り替えました',
      );
      await fetchPortalMe();
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleReissueKey = async (key: PortalApiKey) => {
    if (
      !window.confirm(
        `「${key.name}」を再発行しますか？\n現在のキー（${key.keyPrefix}）は即座に失効し、新しいAPIキーが1回限り表示されます。`,
      )
    ) {
      return;
    }
    setBusyKeyId(key.id);
    try {
      const res = await fetch(`/api/portal/keys/${encodeURIComponent(key.id)}?action=reissue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reissue' }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || '再発行に失敗しました');
        return;
      }
      if (data?.rawKey) {
        setRevealedKey({
          rawKey: data.rawKey,
          name: data.key?.name || key.name,
          linkMode: data.key?.linkMode || key.linkMode,
        });
        setSandboxKey(data.rawKey);
      }
      toast('APIキーを再発行しました');
      await fetchPortalMe();
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleRevokeKey = async (key: PortalApiKey, hard = false) => {
    const msg = hard
      ? `失効済みキー「${key.name}」の履歴を完全に削除しますか？`
      : `APIキー「${key.name}」（${key.keyPrefix}）を失効させますか？このキーを使用している外部サイトの連携は即座に停止します。`;
    if (!window.confirm(msg)) return;

    setBusyKeyId(key.id);
    try {
      const res = await fetch(
        `/api/portal/keys/${encodeURIComponent(key.id)}${hard ? '?hard=1' : ''}`,
        { method: 'DELETE' },
      );
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || 'キーの失効処理に失敗しました');
        return;
      }
      toast(hard ? '履歴を削除しました' : 'APIキーを失効させました');
      await fetchPortalMe();
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleReviewApplication = async (
    app: PortalApplication,
    action: 'approve' | 'reject',
  ) => {
    let rejectReason = '';
    if (action === 'approve') {
      if (
        !window.confirm(
          `${app.applicantName} 様（${app.email}）の利用申請を承認しますか？\nD1へのメンバー登録（role: user）と Cloudflare Access 許可メール同期が即座に実行されます。`,
        )
      ) {
        return;
      }
    } else {
      const reasonInput = window.prompt(
        `${app.applicantName} 様（${app.email}）の利用申請を却下します。\nメモ用の却下理由があれば入力してください（空欄のままOKでも却下できます）:`,
        '',
      );
      if (reasonInput === null) return;
      rejectReason = reasonInput.trim();
    }

    setBusyAppId(app.id);
    try {
      const res = await fetch('/api/portal/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: app.id,
          action,
          rejectReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || '審査処理に失敗しました');
        return;
      }
      if (data?.accessSync) {
        setLastSyncResult(data.accessSync);
      }
      if (action === 'approve') {
        const mailInfo = (data?.emailDelivery ?? null) as EmailDeliveryStatus | null;
        setLastEmailResult(mailInfo);
        const mailLabel = mailInfo?.sent
          ? '（📧 承認通知メール送信済み）'
          : mailInfo?.skipped
            ? `（${mailInfo.reason || 'メール送信スキップ（APIキー未設定）'}）`
            : mailInfo?.error
              ? '（⚠️ 承認通知メール送信失敗）'
              : '';
        toast(`${app.email} を承認し Cloudflare Access へ追加しました${mailLabel}`);
      } else {
        setLastEmailResult(null);
        toast(`${app.email} の申請を却下しました`);
      }
      await fetchPortalMe();
    } finally {
      setBusyAppId(null);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = memberEmail.trim().toLowerCase();
    if (!email) {
      toast('追加するメンバーのメールアドレスを入力してください');
      return;
    }
    setAddingMember(true);
    try {
      const effectiveRole = user?.role === 'owner' ? memberRole : 'user';
      const res = await fetch('/api/portal/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          role: effectiveRole,
          displayName: memberDisplayName.trim(),
          note: memberNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || 'メンバーの追加に失敗しました');
        return;
      }
      setMemberEmail('');
      setMemberDisplayName('');
      setMemberNote('');
      setMemberRole('user');
      if (data?.accessSync) {
        setLastSyncResult(data.accessSync);
      }
      toast(`${email} を許可メンバーに追加しました`);
      await fetchPortalMe();
    } finally {
      setAddingMember(false);
    }
  };

  const handleChangeMemberRole = async (member: PortalMember, nextRole: 'admin' | 'user') => {
    if (member.role === 'owner' || member.role === nextRole) return;
    setBusyMemberEmail(member.email);
    try {
      const res = await fetch(`/api/portal/users/${encodeURIComponent(member.email)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || 'ロール変更に失敗しました');
        return;
      }
      toast(`${member.email} のロールを ${nextRole} に変更しました`);
      await fetchPortalMe();
    } finally {
      setBusyMemberEmail(null);
    }
  };

  const handleDeleteMember = async (member: PortalMember) => {
    if (
      !window.confirm(
        `メンバー「${member.email}」を削除しますか？\nCloudflare Access のログイン許可から除外され、発行済みAPIキーもすべて即座に失効します。`,
      )
    ) {
      return;
    }
    setBusyMemberEmail(member.email);
    try {
      const res = await fetch(`/api/portal/users/${encodeURIComponent(member.email)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || 'メンバー削除に失敗しました');
        return;
      }
      if (data?.accessSync) {
        setLastSyncResult(data.accessSync);
      }
      toast(`${member.email} を削除しAccessポリシーを更新しました`);
      await fetchPortalMe();
    } finally {
      setBusyMemberEmail(null);
    }
  };

  const handleManualSyncAccess = async () => {
    setSyncingAccess(true);
    try {
      const res = await fetch('/api/portal/sync-access', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        toast(data?.error || 'Accessポリシーの手動同期に失敗しました');
        return;
      }
      if (data?.accessSync) {
        setLastSyncResult(data.accessSync);
      }
      toast(
        data?.accessSync?.synced
          ? 'Cloudflare Access ポリシーを再同期しました'
          : 'D1状態を確認しました（CF_API_TOKEN未設定のためAccess API同期スキップ）',
      );
    } finally {
      setSyncingAccess(false);
    }
  };

  const handleRunSandbox = async (e: React.FormEvent) => {
    e.preventDefault();
    const keyTrimmed = sandboxKey.trim();
    if (!keyTrimmed) {
      toast('テスト実行するAPIキー（apa_live_...）を入力してください');
      return;
    }
    setSandboxRunning(true);
    const t0 = performance.now();
    try {
      const base = sandboxEndpoint.startsWith('/') ? sandboxEndpoint : `/${sandboxEndpoint}`;
      const u = new URL(base, window.location.origin);
      if (sandboxAffiliate) {
        u.searchParams.set('affiliate', sandboxAffiliate);
      }
      const res = await fetch(u.pathname + u.search, {
        headers: {
          Authorization: `Bearer ${keyTrimmed}`,
        },
      });
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        /* keep text */
      }
      const hdrs: Record<string, string> = {};
      [
        'x-ratelimit-limit',
        'x-ratelimit-remaining',
        'x-ratelimit-role',
        'x-affiliate-mode',
        'x-cache',
        'access-control-allow-origin',
      ].forEach((h) => {
        const v = res.headers.get(h);
        if (v) hdrs[h] = v;
      });
      setSandboxResult({
        status: res.status,
        headers: hdrs,
        body: pretty.length > 14000 ? `${pretty.slice(0, 14000)}\n... (以降省略)` : pretty,
        elapsedMs: Math.round(performance.now() - t0),
      });
    } catch (err: any) {
      setSandboxResult({
        status: 0,
        headers: {},
        body: JSON.stringify({ error: err?.message ?? 'Request failed' }, null, 2),
        elapsedMs: Math.round(performance.now() - t0),
      });
    } finally {
      setSandboxRunning(false);
    }
  };

  const originExample =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://apple.azarin.me';

  const sampleKeyForDocs = revealedKey?.rawKey || sandboxKey.trim() || 'apa_live_your_api_key_here';

  const curlSnippet = `curl -sS "${originExample}/api/v1/products/iphone-16?affiliate=raw" \\
  -H "Authorization: Bearer ${sampleKeyForDocs}"`;

  const jsFetchSnippet = `// ブラウザJS (CORS完全開放) または Cloudflare Workers / Next.js / Node.js から呼び出し可能
const res = await fetch('${originExample}/api/v1/used-price?id=iphone-16&storage=128GB&affiliate=raw', {
  headers: {
    'Authorization': 'Bearer ${sampleKeyForDocs}',
  },
});

if (!res.ok) throw new Error(\`API Error: \${res.status}\`);
const data = await res.json();

// affiliateMode === 'raw' のとき、offers[].url はアフィリエイトラッパー除去済みの純粋な直リンク
console.log('Affiliate Mode:', data.affiliateMode); // "raw"
for (const offer of data.offers) {
  console.log(offer.platform, offer.price, offer.shopName, offer.url);
  // 例: https://store.shopping.yahoo.co.jp/u-sofmap/2133078667887.html
  // → ご自身のもしも / バリューコマース / 楽天アフィリエイト変換関数にそのまま渡せます
}`;

  const loginHref =
    initialTabRef.current === 'applications'
      ? '/api/portal/login?next=applications'
      : '/api/portal/login';

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Top Navigation Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigateView('app')}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-4 py-2 text-xs sm:text-sm font-medium text-[#1d1d1f] border border-black/[0.06] shadow-sm transition hover:bg-white active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>比較ツールへ戻る</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="?view=terms&section=api"
            onClick={(e) => {
              e.preventDefault();
              onNavigateView('terms', 'api');
            }}
            className={secondaryBtn}
          >
            <BookOpen className="h-3.5 w-3.5 text-[#0071e3]" />
            <span>API利用規約</span>
          </a>
          <a
            href="?view=terms&section=affiliate"
            onClick={(e) => {
              e.preventDefault();
              onNavigateView('terms', 'affiliate');
            }}
            className={secondaryBtn}
          >
            <Link2 className="h-3.5 w-3.5 text-[#0071e3]" />
            <span>アフィリエイト仕様</span>
          </a>
          <a
            href="?view=privacy&section=api"
            onClick={(e) => {
              e.preventDefault();
              onNavigateView('privacy', 'api');
            }}
            className={secondaryBtn}
          >
            <Shield className="h-3.5 w-3.5 text-[#6e6e73]" />
            <span>APIログ・プライバシー</span>
          </a>
        </div>
      </div>

      {/* =====================================================================
       * 未ログイン時:
       * (0) 保存済み申請IDの自動ステータスバナー（localStorage に記録がある場合）
       * (1) 承認済みログインカード
       * (2) 審査状況を確認する（コンパクト Liquid Glass カード）
       * (3) 新規API利用申請フォーム
       * ===================================================================== */}
      {!loading && !user && (
        <>
          {savedLocalApp && (
            <SavedApplicationAutoBanner
              savedApp={savedLocalApp}
              loginHref={loginHref}
              onClear={() => {
                clearSavedApplicationFromStorage();
                setSavedLocalApp(null);
              }}
            />
          )}

          {/* 1. すでに承認済みの方：Cloudflare Access でログイン カード */}
          <div className={`${cardCls} p-6 sm:p-8`}>
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Cloudflare Zero Trust Authentication</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f]">
                  すでに承認済みの方：Cloudflare Access でログイン
                </h1>
                <p className="max-w-2xl text-xs sm:text-sm leading-relaxed text-[#6e6e73]">
                  利用承認済みのメンバーおよび管理者の方は、ご登録のメールアドレスで Cloudflare Access 認証を通過すると、APIキーの発行・リンクモード切替・管理コンソールをご利用いただけます。
                </p>
                {httpStatus === 403 && portalState?.email && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-2xl bg-[#ff9500]/12 px-3.5 py-2 text-xs font-medium text-[#b26200]">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>
                      現在ログイン中の <strong>{portalState.email}</strong> は未承認です。下のフォームから利用申請を送信してください。
                    </span>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <a href={loginHref} className={primaryBtn}>
                  <Lock className="h-4 w-4" />
                  <span>Cloudflare Access でログイン</span>
                </a>
                <button type="button" onClick={fetchPortalMe} className={secondaryBtn}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>再確認</span>
                </button>
              </div>
            </div>
          </div>

          {/* 2. 審査状況を確認する（コンパクト Liquid Glass カード） */}
          <PublicApplicationStatusChecker
            prefillEmail={portalState?.email}
            loginHref={loginHref}
          />

          {/* 3. 新規API利用申請フォーム（Liquid Glass + Turnstile） */}
          <PublicApiApplicationForm
            prefillEmail={portalState?.email}
            onNavigateView={onNavigateView}
            onApplicationSubmitted={(appId) => {
              const saved = writeSavedApplicationToStorage(appId);
              if (saved) setSavedLocalApp(saved);
            }}
            toast={toast}
          />
        </>
      )}

      {/* =====================================================================
       * ログイン中（または認証確認中）: コンソールヘッダー＆タブバー
       * ===================================================================== */}
      {(loading || user) && (
        <div className={`${cardCls} p-6 sm:p-8`}>
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
                <Terminal className="h-3.5 w-3.5" />
                <span>Apple Price Atlas Developer Platform · REST API v1</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1d1d1f]">
                開発者・メンバー管理コンソール
              </h1>
              <p className="max-w-2xl text-xs sm:text-sm leading-relaxed text-[#6e6e73]">
                全製品カタログ・32項目詳細スペック・4キャリア実質価格・リアルタイム中古在庫・Apple認定整備済品データへ外部サイトからアクセスできる公開REST API（<code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs text-[#1d1d1f]">/api/v1/*</code>）の管理ポータルです。
              </p>
            </div>

            <div className="shrink-0 rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/80 p-4 lg:min-w-[320px]">
              {loading ? (
                <div className="flex items-center gap-2.5 text-sm text-[#6e6e73]">
                  <RefreshCw className="h-4 w-4 animate-spin text-[#0071e3]" />
                  <span>Cloudflare Access 認証状態を確認中...</span>
                </div>
              ) : (
                user && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34c759]">
                        <Lock className="h-3.5 w-3.5" />
                        <span>
                          {portalState?.authSource === 'cloudflare-access'
                            ? 'Cloudflare Zero Trust 認証済'
                            : '開発環境認証 (DEV_USER_EMAIL)'}
                        </span>
                      </span>
                      <RoleBadge role={user.role} />
                    </div>
                    <div className="truncate text-sm font-bold text-[#1d1d1f]">{user.email}</div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6e6e73] tabular-nums">
                      <span>
                        有効キー:{' '}
                        <strong className="text-[#1d1d1f]">
                          {activeMyKeys.length}
                          {maxActiveKeys != null ? ` / ${maxActiveKeys}` : '（無制限）'}
                        </strong>
                      </span>
                      <span>
                        累計リクエスト:{' '}
                        <strong className="text-[#1d1d1f]">
                          {totalMyRequests.toLocaleString()}
                        </strong>
                      </span>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>

          {/* Sub-navigation Segmented Tabs */}
          {user && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#f5f5f7] p-1">
                <button
                  type="button"
                  onClick={() => selectConsoleSubTab('keys')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition ${
                    activeSubTab === 'keys'
                      ? 'bg-white text-[#1d1d1f] shadow-sm'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  <KeyRound className="h-4 w-4" />
                  <span>APIキー管理 ({activeMyKeys.length})</span>
                </button>

                {isStaff && (
                  <button
                    type="button"
                    onClick={() => selectConsoleSubTab('applications')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition ${
                      activeSubTab === 'applications'
                        ? 'bg-white text-[#1d1d1f] shadow-sm'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <Inbox className="h-4 w-4" />
                    <span>利用申請</span>
                    {appCounts.pending > 0 ? (
                      <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[#ff3b30] px-1.5 py-0.5 text-[11px] font-bold leading-none text-white tabular-nums">
                        {appCounts.pending}
                      </span>
                    ) : (
                      <span className="text-xs text-[#86868b] tabular-nums">(0)</span>
                    )}
                  </button>
                )}

                {isStaff && (
                  <button
                    type="button"
                    onClick={() => selectConsoleSubTab('members')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition ${
                      activeSubTab === 'members'
                        ? 'bg-white text-[#1d1d1f] shadow-sm'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <Users className="h-4 w-4" />
                    <span>メンバー＆Access同期 ({portalState?.members?.length ?? 0})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => selectConsoleSubTab('docs')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition ${
                    activeSubTab === 'docs'
                      ? 'bg-white text-[#1d1d1f] shadow-sm'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  <Code2 className="h-4 w-4" />
                  <span>APIリファレンス＆テスト実行</span>
                </button>
              </div>

              <button
                type="button"
                onClick={fetchPortalMe}
                disabled={loading}
                className={secondaryBtn}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>最新の状態に更新</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* One-time Plaintext API Key Reveal Banner */}
      {revealedKey && (
        <div className="liquid-glass rounded-3xl border-2 border-[#0071e3]/35 p-5 sm:p-6 shadow-[0_12px_36px_rgba(0,113,227,0.12)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#34c759]/15 px-3 py-0.5 text-xs font-bold text-[#248a3d]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>APIキーを発行しました（今回限り平文表示）</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-[#1d1d1f]">
                {revealedKey.name}{' '}
                <span className="text-xs font-medium text-[#6e6e73]">
                  （初期出力モード:{' '}
                  {revealedKey.linkMode === 'direct'
                    ? '純粋な直リンク / raw'
                    : '標準もしもアフィリエイト / default'}
                  ）
                </span>
              </h2>
              <p className="text-xs text-[#6e6e73]">
                セキュリティ保護のため、データベースには Web Crypto API による SHA-256 ハッシュ値のみが保存されています。画面を閉じると二度と平文キーを確認できないため、今すぐ安全な環境変数へ保存してください。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRevealedKey(null)}
              className="rounded-full bg-black/[0.05] px-3 py-1 text-xs font-semibold text-[#6e6e73] hover:bg-black/[0.1] hover:text-[#1d1d1f]"
            >
              閉じる
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="flex-1 select-all overflow-x-auto rounded-2xl border border-black/10 bg-white px-4 py-3 font-mono text-xs sm:text-sm font-semibold text-[#1d1d1f]">
              {revealedKey.rawKey}
            </code>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('raw-key', revealedKey.rawKey, 'APIキーをコピーしました')}
                className={primaryBtn}
              >
                {copiedId === 'raw-key' ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>キーをコピー</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSandboxKey(revealedKey.rawKey);
                  selectConsoleSubTab('docs');
                  toast('テスト実行フォームにAPIキーをセットしました');
                }}
                className={secondaryBtn}
              >
                <Play className="h-3.5 w-3.5 text-[#0071e3]" />
                <span>今すぐ試す</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
       * SUB-TAB 1: APIキー管理
       * ===================================================================== */}
      {activeSubTab === 'keys' && user && (
        <div className="space-y-5">
          {/* Issue New Key Card */}
          <div className={`${cardCls} p-5 sm:p-7`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">新規APIキーの発行</h2>
                <p className="mt-0.5 text-xs text-[#6e6e73]">
                  利用先のサイト・用途ごとにキーを分けて発行し、アフィリエイト出力方式を個別に設定できます。
                </p>
              </div>
              {user.role === 'owner' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
                  <Zap className="h-3.5 w-3.5" />
                  <span>オーナー特権: レート制限完全免除（無制限）</span>
                </span>
              ) : (
                <span className="rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-semibold text-[#6e6e73] tabular-nums">
                  レート上限: {portalState?.limits?.rateLimitPerMin ?? 60} req/分
                </span>
              )}
            </div>

            <form onSubmit={handleIssueKey} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1d1d1f]">
                  キーの識別名 <span className="text-[#ff3b30]">*</span>
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder="例: azarin.me ブログ埋め込み用 / 価格比較バッチ用"
                  className={`mt-1.5 ${inputCls}`}
                  disabled={issuingKey || reachedKeyLimit}
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#1d1d1f]">
                    既定のアフィリエイトURL出力モード（発行後も1クリックで変更可能）
                  </label>
                  <a
                    href="?view=terms&section=affiliate"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateView('terms', 'affiliate');
                    }}
                    className="text-xs font-medium text-[#0071e3] hover:underline"
                  >
                    出力仕様の詳細規約を見る →
                  </a>
                </div>

                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setNewKeyLinkMode('default')}
                    className={`rounded-2xl border p-4 text-left transition ${
                      newKeyLinkMode === 'default'
                        ? 'border-[#0071e3] bg-[#0071e3]/[0.05] ring-1 ring-[#0071e3]'
                        : 'border-black/10 bg-[#f5f5f7]/60 hover:bg-[#f5f5f7]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#1d1d1f]">
                        標準モード（default）
                      </span>
                      <span className="rounded-full bg-[#0071e3]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0071e3]">
                        affiliate=default
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#6e6e73]">
                      運営者のもしもアフィリエイトURL（<code className="text-[11px]">af.moshimo.com</code>）に変換済みのリンクを返します。変換処理なしでそのまま設置したい場合に最適です。
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewKeyLinkMode('direct')}
                    className={`rounded-2xl border p-4 text-left transition ${
                      newKeyLinkMode === 'direct'
                        ? 'border-[#0071e3] bg-[#0071e3]/[0.05] ring-1 ring-[#0071e3]'
                        : 'border-black/10 bg-[#f5f5f7]/60 hover:bg-[#f5f5f7]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#1d1d1f]">
                        直リンクモード（direct / raw）
                      </span>
                      <span className="rounded-full bg-[#34c759]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#248a3d]">
                        affiliate=raw
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#6e6e73]">
                      自分のアフィリエイトを使う／付属しない場合。ラッパーを完全除去した純粋な正規化済み直リンク（楽天・Yahoo!・Amazon）を返します。
                    </p>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {reachedKeyLimit ? (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#ff3b30]">
                    <AlertCircle className="h-4 w-4" />
                    <span>
                      有効キーの上限（最大{maxActiveKeys}個）に達しています。既存キーを失効または再発行してください。
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-[#6e6e73]">
                    ※ リクエスト時に <code className="rounded bg-[#f5f5f7] px-1 py-0.5">?affiliate=default</code> または <code className="rounded bg-[#f5f5f7] px-1 py-0.5">?affiliate=raw</code> を付けると一時上書きも可能です。
                  </p>
                )}

                <button
                  type="submit"
                  disabled={issuingKey || reachedKeyLimit || !newKeyName.trim()}
                  className={primaryBtn}
                >
                  <Plus className="h-4 w-4" />
                  <span>{issuingKey ? '発行中...' : 'APIキーを発行する'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Active Keys List */}
          <div className={`${cardCls} p-5 sm:p-7`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#1d1d1f]">
                有効なAPIキー一覧 ({activeMyKeys.length})
              </h2>
            </div>

            {activeMyKeys.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-black/10 bg-[#f5f5f7]/60 p-8 text-center text-sm text-[#6e6e73]">
                有効なAPIキーはまだありません。上のフォームから最初のキーを発行してください。
              </div>
            ) : (
              <div className="mt-4 divide-y divide-black/[0.06]">
                {activeMyKeys.map((k) => {
                  const busy = busyKeyId === k.id;
                  return (
                    <div
                      key={k.id}
                      className="flex flex-col gap-4 py-4 first:pt-1 last:pb-1 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm sm:text-base font-bold text-[#1d1d1f]">
                            {k.name}
                          </span>
                          <code className="rounded-lg bg-[#f5f5f7] px-2 py-0.5 font-mono text-xs text-[#3a3a3c]">
                            {k.keyPrefix}
                          </code>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6e6e73] tabular-nums">
                          <span>
                            累計利用:{' '}
                            <strong className="text-[#1d1d1f]">
                              {k.requestCount.toLocaleString()}
                            </strong>{' '}
                            回
                          </span>
                          <span>最終アクセス: {formatDateTime(k.lastUsedAt)}</span>
                          <span>発行日: {formatDateTime(k.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          className="inline-flex rounded-full bg-[#f5f5f7] p-0.5 text-xs"
                          role="group"
                          aria-label="アフィリエイトリンクモード切替"
                        >
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSwitchLinkMode(k, 'default')}
                            className={`rounded-full px-3 py-1 font-semibold transition ${
                              k.linkMode === 'default'
                                ? 'bg-white text-[#0071e3] shadow-sm'
                                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                            }`}
                          >
                            標準アフィリエイト
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSwitchLinkMode(k, 'direct')}
                            className={`rounded-full px-3 py-1 font-semibold transition ${
                              k.linkMode === 'direct'
                                ? 'bg-white text-[#248a3d] shadow-sm'
                                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                            }`}
                          >
                            直リンク (raw)
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReissueKey(k)}
                          className={secondaryBtn}
                          title="古いキーを失効させて新しいキーを再発行します"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          <span>再発行</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRevokeKey(k, false)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#ff3b30]/10 px-3.5 py-2 text-xs font-semibold text-[#ff3b30] transition hover:bg-[#ff3b30]/18 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>失効</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {revokedMyKeys.length > 0 && (
              <div className="mt-5 border-t border-black/[0.06] pt-4">
                <button
                  type="button"
                  onClick={() => setShowRevokedMine((v) => !v)}
                  className="text-xs font-semibold text-[#6e6e73] hover:text-[#1d1d1f]"
                >
                  {showRevokedMine ? '▼' : '▶'} 失効済みのAPIキー履歴 ({revokedMyKeys.length})
                </button>
                {showRevokedMine && (
                  <div className="mt-3 space-y-2">
                    {revokedMyKeys.map((rk) => (
                      <div
                        key={rk.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#f5f5f7]/70 px-4 py-2.5 text-xs text-[#6e6e73]"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold line-through">{rk.name}</span>
                          <code className="font-mono">{rk.keyPrefix}</code>
                          <span>({rk.requestCount.toLocaleString()} reqs)</span>
                          <span>失効: {formatDateTime(rk.revokedAt)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeKey(rk, true)}
                          className="text-xs font-medium text-[#ff3b30] hover:underline"
                        >
                          履歴削除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
       * SUB-TAB 2: 利用申請の審査管理（Owner / Admin 専用）
       * ===================================================================== */}
      {activeSubTab === 'applications' && isStaff && user && (
        <div className="space-y-5">
          <div className={`${cardCls} p-5 sm:p-7`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">
                  API利用申請の審査・承認管理
                </h2>
                <p className="mt-0.5 text-xs text-[#6e6e73]">
                  ［承認（Accessへ追加）］を押すと、D1登録・Cloudflare Access 許可メール同期・承認通知メール自動送信・Discordメッセージ更新が一括で完了します。
                </p>
              </div>

              {/* Filter Segmented Control */}
              <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#f5f5f7] p-1 text-xs">
                {(
                  [
                    { id: 'pending', label: `未審査 (${appCounts.pending})` },
                    { id: 'all', label: `すべて (${appCounts.total})` },
                    { id: 'approved', label: `承認済 (${appCounts.approved})` },
                    { id: 'rejected', label: `却下済 (${appCounts.rejected})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAppFilter(f.id)}
                    className={`rounded-full px-3 py-1 font-semibold transition ${
                      appFilter === f.id
                        ? 'bg-white text-[#1d1d1f] shadow-sm'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {lastSyncResult && (
              <div
                className={`mt-4 rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
                  lastSyncResult.error
                    ? 'border-[#ff3b30]/30 bg-[#ff3b30]/5 text-[#ff3b30]'
                    : lastSyncResult.synced
                      ? 'border-[#34c759]/30 bg-[#34c759]/10 text-[#1d1d1f]'
                      : 'border-black/10 bg-[#f5f5f7] text-[#3a3a3c]'
                }`}
              >
                {lastSyncResult.error ? (
                  <span>Access API 同期警告: {lastSyncResult.error}</span>
                ) : lastSyncResult.synced ? (
                  <span>
                    Cloudflare Access ポリシー「<strong>{lastSyncResult.policyName}</strong>」同期完了（許可メール数:{' '}
                    <strong>{lastSyncResult.memberCount}件</strong>）
                  </span>
                ) : (
                  <span>{lastSyncResult.reason}</span>
                )}
              </div>
            )}

            {lastEmailResult && (
              <div
                className={`mt-2.5 rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
                  lastEmailResult.sent
                    ? 'border-[#34c759]/30 bg-[#34c759]/10 text-[#1d1d1f]'
                    : lastEmailResult.skipped
                      ? 'border-black/10 bg-[#f5f5f7] text-[#3a3a3c]'
                      : 'border-[#ff9500]/35 bg-[#ff9500]/10 text-[#b26200]'
                }`}
              >
                {lastEmailResult.sent ? (
                  <span>📧 承認通知メール送信済み（Resend API 経由で申請者へ案内メールを配信しました）</span>
                ) : lastEmailResult.skipped ? (
                  <span>📭 {lastEmailResult.reason || 'メール送信スキップ（APIキー未設定）'}</span>
                ) : (
                  <span>
                    ⚠️ 承認通知メール送信失敗（{lastEmailResult.error || '不明なエラー'}）※ D1登録および Access 同期は完了しています。
                  </span>
                )}
              </div>
            )}

            {filteredApplications.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-black/10 bg-[#f5f5f7]/60 p-10 text-center text-sm text-[#6e6e73]">
                該当するAPI利用申請はありません。
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {filteredApplications.map((app) => {
                  const externalHref = buildExternalSiteHref(app.websiteOrSns);
                  const isBusy = busyAppId === app.id;

                  return (
                    <div
                      key={app.id}
                      className={`rounded-2xl border p-4 sm:p-5 transition ${
                        app.status === 'pending'
                          ? 'border-[#0071e3]/25 bg-white shadow-sm'
                          : 'border-black/[0.06] bg-[#f5f5f7]/50'
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <ApplicationStatusBadge status={app.status} />
                            <span className="text-sm sm:text-base font-bold text-[#1d1d1f]">
                              {app.applicantName}
                            </span>
                            <code className="rounded-lg bg-[#f5f5f7] px-2 py-0.5 font-mono text-xs text-[#1d1d1f]">
                              {app.email}
                            </code>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6e6e73]">
                            <span>申請日時: {formatDateTime(app.createdAt)}</span>
                            <span>
                              サイト / SNS:{' '}
                              {externalHref ? (
                                <a
                                  href={externalHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#0071e3] hover:underline"
                                >
                                  <span>{app.websiteOrSns}</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : (
                                <strong className="text-[#1d1d1f]">{app.websiteOrSns}</strong>
                              )}
                            </span>
                          </div>
                        </div>

                        {app.status === 'pending' && (
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReviewApplication(app, 'approve')}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#34c759] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#2db84d] active:scale-[0.98] disabled:opacity-40"
                            >
                              <Check className="h-4 w-4" />
                              <span>{isBusy ? '処理中...' : '承認（Accessへ追加）'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReviewApplication(app, 'reject')}
                              className="inline-flex items-center gap-1 rounded-full bg-[#ff3b30]/12 px-4 py-2 text-xs font-semibold text-[#ff3b30] transition hover:bg-[#ff3b30]/20 active:scale-[0.98] disabled:opacity-40"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>却下</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 whitespace-pre-wrap rounded-xl border border-black/[0.05] bg-[#f5f5f7]/80 px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed text-[#3a3a3c]">
                        {app.purpose}
                      </div>

                      {app.status !== 'pending' && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6e6e73]">
                          <span>審査担当: {app.reviewedBy || '—'}</span>
                          <span>審査日時: {formatDateTime(app.reviewedAt)}</span>
                          {app.rejectReason && (
                            <span className="text-[#ff3b30]">却下理由: {app.rejectReason}</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
       * SUB-TAB 3: メンバー＆Cloudflare Access管理（Owner / Admin 専用）
       * ===================================================================== */}
      {activeSubTab === 'members' && isStaff && user && (
        <div className="space-y-5">
          {/* Cloudflare Zero Trust Sync Status Card */}
          <div className={`${cardCls} p-5 sm:p-7`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-[#1d1d1f]">
                    Cloudflare Zero Trust（Access）ポリシー自動同期
                  </h2>
                  {portalState?.accessApiConfigured ? (
                    <span className="rounded-full bg-[#34c759]/15 px-2.5 py-0.5 text-xs font-semibold text-[#248a3d]">
                      API連携 有効
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#ff9500]/15 px-2.5 py-0.5 text-xs font-semibold text-[#b26200]">
                      開発モード（D1のみ更新）
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-[#6e6e73]">
                  メンバーを追加・削除すると、D1 の <code className="rounded bg-[#f5f5f7] px-1 py-0.5">allowed_users</code> 更新と同時に Cloudflare Access API（App専用ポリシー・Reusable Policy 両対応）をリアルタイム更新します。
                </p>
              </div>

              {user.role === 'owner' && (
                <button
                  type="button"
                  disabled={syncingAccess}
                  onClick={handleManualSyncAccess}
                  className={primaryBtn}
                >
                  <RefreshCw className={`h-4 w-4 ${syncingAccess ? 'animate-spin' : ''}`} />
                  <span>{syncingAccess ? '同期中...' : 'Accessポリシーを手動再同期'}</span>
                </button>
              )}
            </div>

            {lastSyncResult && (
              <div
                className={`mt-4 rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
                  lastSyncResult.error
                    ? 'border-[#ff3b30]/30 bg-[#ff3b30]/5 text-[#ff3b30]'
                    : lastSyncResult.synced
                      ? 'border-[#34c759]/30 bg-[#34c759]/10 text-[#1d1d1f]'
                      : 'border-black/10 bg-[#f5f5f7] text-[#3a3a3c]'
                }`}
              >
                {lastSyncResult.error ? (
                  <span>Access API 同期エラー: {lastSyncResult.error}</span>
                ) : lastSyncResult.synced ? (
                  <span>
                    Cloudflare Access ポリシー「<strong>{lastSyncResult.policyName}</strong>」の同期完了（許可メール数:{' '}
                    <strong>{lastSyncResult.memberCount}件</strong> / {formatDateTime(lastSyncResult.syncedAt)}）
                  </span>
                ) : (
                  <span>
                    {lastSyncResult.reason}（現在のD1有効メンバー数: <strong>{lastSyncResult.memberCount}件</strong>）
                  </span>
                )}
              </div>
            )}

            {/* Add Member Form */}
            <form
              onSubmit={handleAddMember}
              className="mt-5 grid gap-3 rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/60 p-4 sm:grid-cols-12"
            >
              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-[#1d1d1f]">
                  許可するメールアドレス <span className="text-[#ff3b30]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="developer@example.com"
                  className={`mt-1 bg-white ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-[#1d1d1f]">表示名</label>
                <input
                  type="text"
                  maxLength={80}
                  value={memberDisplayName}
                  onChange={(e) => setMemberDisplayName(e.target.value)}
                  placeholder="例: 山田 太郎"
                  className={`mt-1 bg-white ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1d1d1f]">ロール</label>
                <select
                  value={user.role === 'owner' ? memberRole : 'user'}
                  disabled={user.role !== 'owner'}
                  onChange={(e) => setMemberRole(e.target.value as 'user' | 'admin')}
                  className={`mt-1 bg-white ${inputCls}`}
                >
                  <option value="user">user (60/m)</option>
                  {user.role === 'owner' && <option value="admin">admin (300/m)</option>}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-[#1d1d1f]">用途メモ</label>
                <input
                  type="text"
                  maxLength={120}
                  value={memberNote}
                  onChange={(e) => setMemberNote(e.target.value)}
                  placeholder="例: メディア提携・API利用"
                  className={`mt-1 bg-white ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-[#6e6e73]">
                  {user.role === 'admin'
                    ? '※ 管理者（admin）は一般ユーザー（user）のみ追加・削除できます。'
                    : '※ 追加と同時に Cloudflare Access の許可メールリストへ自動反映されます。'}
                </span>
                <button
                  type="submit"
                  disabled={addingMember || !memberEmail.trim()}
                  className={primaryBtn}
                >
                  <UserPlus className="h-4 w-4" />
                  <span>{addingMember ? '追加・同期中...' : 'メンバーを追加'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Members Table */}
          <div className={`${cardCls} p-5 sm:p-7`}>
            <h2 className="text-lg font-bold text-[#1d1d1f]">
              Access許可メンバー一覧 ({portalState?.members?.length ?? 0})
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[#6e6e73]">
                    <th className="py-2.5 pr-3 font-semibold">メールアドレス / 表示名</th>
                    <th className="px-3 py-2.5 font-semibold">ロール</th>
                    <th className="px-3 py-2.5 font-semibold">用途メモ</th>
                    <th className="px-3 py-2.5 font-semibold tabular-nums">有効キー / 累計Req</th>
                    <th className="pl-3 py-2.5 text-right font-semibold">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {(portalState?.members ?? []).map((m) => {
                    const isRowOwner = m.role === 'owner' || Boolean(m.isOwnerBootstrap);
                    const canDelete =
                      !isRowOwner &&
                      (user.role === 'owner' || (user.role === 'admin' && m.role === 'user'));
                    const canEditRole = user.role === 'owner' && !isRowOwner;
                    const rowBusy = busyMemberEmail === m.email;

                    return (
                      <tr key={m.email}>
                        <td className="py-3 pr-3">
                          <div className="font-bold text-[#1d1d1f]">{m.email}</div>
                          {m.displayName && (
                            <div className="text-xs text-[#6e6e73]">{m.displayName}</div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {canEditRole ? (
                            <select
                              disabled={rowBusy}
                              value={m.role}
                              onChange={(e) =>
                                handleChangeMemberRole(m, e.target.value as 'admin' | 'user')
                              }
                              className="rounded-full border border-black/10 bg-[#f5f5f7] px-3 py-1 text-xs font-semibold text-[#1d1d1f] outline-none focus:border-[#0071e3]"
                            >
                              <option value="user">User (60/m)</option>
                              <option value="admin">Admin (300/m)</option>
                            </select>
                          ) : (
                            <RoleBadge role={m.role} />
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-[#6e6e73]">{m.note || '—'}</td>
                        <td className="px-3 py-3 text-xs tabular-nums text-[#3a3a3c]">
                          <strong>{m.activeKeyCount}</strong> キー /{' '}
                          <strong>{m.totalRequests.toLocaleString()}</strong> req
                        </td>
                        <td className="pl-3 py-3 text-right">
                          {canDelete ? (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => handleDeleteMember(m)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#ff3b30]/10 px-3 py-1 text-xs font-semibold text-[#ff3b30] transition hover:bg-[#ff3b30]/20 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>削除</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-[#86868b]">
                              <Lock className="h-3 w-3" />
                              <span>保護</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* All Users API Keys Supervision */}
          <div className={`${cardCls} p-5 sm:p-7`}>
            <h2 className="text-lg font-bold text-[#1d1d1f]">
              {user.role === 'owner'
                ? '全メンバーのAPIキー監視・強制失効管理'
                : '一般ユーザーのAPIキー監視・失効管理'}
            </h2>
            <p className="mt-0.5 text-xs text-[#6e6e73]">
              過剰リクエストや不正利用が確認されたキーを即座に強制失効（Revoke）できます。
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[#6e6e73]">
                    <th className="py-2.5 pr-3 font-semibold">所有者 / キー識別名</th>
                    <th className="px-3 py-2.5 font-semibold">プレフィックス</th>
                    <th className="px-3 py-2.5 font-semibold">リンクモード</th>
                    <th className="px-3 py-2.5 font-semibold tabular-nums">累計Req / 最終利用</th>
                    <th className="pl-3 py-2.5 text-right font-semibold">状態・操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {(portalState?.allKeys ?? []).map((ak) => {
                    const isRevoked = Boolean(ak.revokedAt);
                    const canRevoke =
                      !isRevoked &&
                      (user.role === 'owner' ||
                        ak.userEmail === user.email ||
                        (user.role === 'admin' &&
                          ak.ownerRole !== 'owner' &&
                          ak.ownerRole !== 'admin'));
                    return (
                      <tr key={ak.id} className={isRevoked ? 'opacity-55' : ''}>
                        <td className="py-3 pr-3">
                          <div className="font-bold text-[#1d1d1f]">{ak.name}</div>
                          <div className="text-xs text-[#6e6e73]">{ak.userEmail}</div>
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[#3a3a3c]">
                          {ak.keyPrefix}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              ak.linkMode === 'direct'
                                ? 'bg-[#34c759]/15 text-[#248a3d]'
                                : 'bg-[#0071e3]/10 text-[#0071e3]'
                            }`}
                          >
                            {ak.linkMode === 'direct' ? 'direct (raw)' : 'default (もしも)'}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-xs tabular-nums text-[#3a3a3c]">
                          <div>
                            <strong>{ak.requestCount.toLocaleString()}</strong> 回
                          </div>
                          <div className="text-[#6e6e73]">{formatDateTime(ak.lastUsedAt)}</div>
                        </td>
                        <td className="pl-3 py-3 text-right">
                          {isRevoked ? (
                            <span className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-xs font-medium text-[#6e6e73]">
                              失効済
                            </span>
                          ) : canRevoke ? (
                            <button
                              type="button"
                              disabled={busyKeyId === ak.id}
                              onClick={() => handleRevokeKey(ak, false)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#ff3b30]/10 px-3 py-1 text-xs font-semibold text-[#ff3b30] hover:bg-[#ff3b30]/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>強制失効</span>
                            </button>
                          ) : (
                            <span className="text-xs text-[#86868b]">有効</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
       * SUB-TAB 4: REST API v1 リファレンス＆インタラクティブ試用
       * ===================================================================== */}
      {(activeSubTab === 'docs' || (!loading && !user)) && (
        <div className="space-y-5">
          {/* Interactive API Runner (ログイン中または既にキーを持っている場合) */}
          <div className={`${cardCls} p-5 sm:p-7`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#1d1d1f]">
                  ライブAPIテスター（ブラウザから即座に動作確認）
                </h2>
                <p className="mt-0.5 text-xs text-[#6e6e73]">
                  発行したAPIキーを使って実際の <code className="rounded bg-[#f5f5f7] px-1 py-0.5">/api/v1/*</code> レスポンス・レート制限ヘッダー・アフィリエイトURL変換結果を確認できます。
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#34c759]/12 px-3 py-1 text-xs font-semibold text-[#248a3d]">
                <Globe className="h-3.5 w-3.5" />
                <span>CORS 完全開放 (Access-Control-Allow-Origin: *)</span>
              </span>
            </div>

            <form onSubmit={handleRunSandbox} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-[#1d1d1f]">
                    APIキー（Authorization: Bearer）
                  </label>
                  <input
                    type="password"
                    value={sandboxKey}
                    onChange={(e) => setSandboxKey(e.target.value)}
                    placeholder="apa_live_..."
                    className={`mt-1 font-mono ${inputCls}`}
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-[#1d1d1f]">
                    リクエストパス・クエリ
                  </label>
                  <input
                    type="text"
                    value={sandboxEndpoint}
                    onChange={(e) => setSandboxEndpoint(e.target.value)}
                    className={`mt-1 font-mono ${inputCls}`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#1d1d1f]">
                    ?affiliate=
                  </label>
                  <select
                    value={sandboxAffiliate}
                    onChange={(e) =>
                      setSandboxAffiliate(e.target.value as '' | 'default' | 'raw')
                    }
                    className={`mt-1 ${inputCls}`}
                  >
                    <option value="">キー設定に従う</option>
                    <option value="default">default (もしも)</option>
                    <option value="raw">raw (直リンク)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-[#6e6e73]">プリセット:</span>
                  {[
                    { label: 'iPhone一覧', path: '/api/v1/products?category=iphone&limit=3' },
                    { label: 'iPhone 16 完全詳細', path: '/api/v1/products/iphone-16' },
                    {
                      label: '中古在庫ランキング',
                      path: '/api/v1/used-price?id=iphone-16&storage=128GB',
                    },
                    { label: 'Apple認定整備済品', path: '/api/v1/refurbished?category=mac' },
                  ].map((preset) => (
                    <button
                      key={preset.path}
                      type="button"
                      onClick={() => setSandboxEndpoint(preset.path)}
                      className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-xs font-medium text-[#1d1d1f] hover:bg-[#e8e8ed]"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <button type="submit" disabled={sandboxRunning} className={primaryBtn}>
                  <Play className="h-4 w-4" />
                  <span>{sandboxRunning ? '取得中...' : 'GET リクエスト実行'}</span>
                </button>
              </div>
            </form>

            {sandboxResult && (
              <div className="mt-4 space-y-2 rounded-2xl border border-black/[0.08] bg-[#1d1d1f] p-4 text-xs text-white">
                <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2.5 font-mono">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-bold ${
                      sandboxResult.status >= 200 && sandboxResult.status < 300
                        ? 'bg-[#34c759] text-black'
                        : 'bg-[#ff453a] text-white'
                    }`}
                  >
                    HTTP {sandboxResult.status || 'ERR'}
                  </span>
                  <span className="text-white/60">{sandboxResult.elapsedMs} ms</span>
                  {Object.entries(sandboxResult.headers).map(([hk, hv]) => (
                    <span
                      key={hk}
                      className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-white/90"
                    >
                      {hk}: {hv}
                    </span>
                  ))}
                </div>
                <pre className="max-h-96 overflow-auto font-mono text-[11px] leading-relaxed text-[#e5e5ea]">
                  {sandboxResult.body}
                </pre>
              </div>
            )}
          </div>

          {/* Endpoint Reference */}
          <div className={`${cardCls} p-5 sm:p-7 space-y-4`}>
            <h2 className="text-lg font-bold text-[#1d1d1f]">エンドポイント一覧（/api/v1/*）</h2>
            <p className="text-xs sm:text-sm text-[#6e6e73]">
              すべてのリクエストに <code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs text-[#1d1d1f]">Authorization: Bearer &lt;API_KEY&gt;</code> または <code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs text-[#1d1d1f]">X-API-Key: &lt;API_KEY&gt;</code> ヘッダーを付与してください。
            </p>

            <div className="grid gap-3">
              {API_ENDPOINTS_DOC.map((ep) => (
                <div
                  key={ep.path}
                  className="rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/60 p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#0071e3] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                      {ep.method}
                    </span>
                    <code className="font-mono text-sm font-bold text-[#1d1d1f]">{ep.path}</code>
                    <span className="text-xs font-semibold text-[#3a3a3c]">— {ep.summary}</span>
                  </div>
                  <div className="font-mono text-xs text-[#0071e3]">{ep.params}</div>
                  <p className="text-xs leading-relaxed text-[#6e6e73]">{ep.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Code Samples */}
          <div className={`${cardCls} p-5 sm:p-7 space-y-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#1d1d1f]">実装サンプルコード</h2>
              <a
                href="?view=terms&section=affiliate"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateView('terms', 'affiliate');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071e3] hover:underline"
              >
                <span>アフィリエイトリンク変換の規約を確認</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1d1d1f]">cURL での呼び出し例</span>
                <button
                  type="button"
                  onClick={() => handleCopy('curl', curlSnippet, 'cURLコマンドをコピーしました')}
                  className={secondaryBtn}
                >
                  {copiedId === 'curl' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>コピー</span>
                </button>
              </div>
              <pre className="overflow-x-auto rounded-2xl bg-[#1d1d1f] p-4 font-mono text-xs leading-relaxed text-[#f5f5f7]">
                {curlSnippet}
              </pre>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1d1d1f]">
                  JavaScript / TypeScript（fetch・直リンク取得＆独自アフィリエイト変換用）
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('js', jsFetchSnippet, 'サンプルコードをコピーしました')}
                  className={secondaryBtn}
                >
                  {copiedId === 'js' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>コピー</span>
                </button>
              </div>
              <pre className="overflow-x-auto rounded-2xl bg-[#1d1d1f] p-4 font-mono text-xs leading-relaxed text-[#f5f5f7]">
                {jsFetchSnippet}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

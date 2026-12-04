import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Link2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';

export type PortalRole = 'owner' | 'admin' | 'user';
export type PortalLinkMode = 'default' | 'direct';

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
}

interface AccessSyncStatus {
  synced: boolean;
  skipped?: boolean;
  reason?: string;
  error?: string;
  memberCount?: number;
  policyName?: string;
  syncedAt?: string;
}

interface DevelopersViewProps {
  onNavigateView: (view: 'app' | 'developers' | 'terms' | 'privacy', section?: string | null) => void;
  toast: (msg: string) => void;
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

export function DevelopersView({ onNavigateView, toast }: DevelopersViewProps) {
  const [loading, setLoading] = useState(true);
  const [portalState, setPortalState] = useState<PortalMePayload | null>(null);
  const [httpStatus, setHttpStatus] = useState<number>(200);
  const [activeSubTab, setActiveSubTab] = useState<'keys' | 'members' | 'docs'>('keys');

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

  // Member Management Form (Owner / Admin)
  const [memberEmail, setMemberEmail] = useState('');
  const [memberDisplayName, setMemberDisplayName] = useState('');
  const [memberRole, setMemberRole] = useState<'user' | 'admin'>('user');
  const [memberNote, setMemberNote] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [busyMemberEmail, setBusyMemberEmail] = useState<string | null>(null);
  const [syncingAccess, setSyncingAccess] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<AccessSyncStatus | null>(null);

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
      if (res.type === 'opaqueredirect' || res.status === 302 || res.status === 301 || res.status === 0) {
        setHttpStatus(401);
        setPortalState({
          authenticated: false,
          code: 'ACCESS_LOGIN_REQUIRED',
          error: 'Cloudflare Access での認証が必要です。下のボタンからログインしてください。',
        });
        setActiveSubTab('docs');
        return;
      }
      setHttpStatus(res.status);
      const data = (await res.json().catch(() => null)) as PortalMePayload | null;
      setPortalState(data);
      if (!res.ok || !data?.authenticated) {
        setActiveSubTab('docs');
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

  const totalMyRequests = useMemo(
    () => myKeys.reduce((acc, k) => acc + (k.requestCount || 0), 0),
    [myKeys],
  );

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

      {/* Hero & Zero Trust Identity Banner */}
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

          {/* Auth Status Pill Box */}
          <div className="shrink-0 rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/80 p-4 lg:min-w-[320px]">
            {loading ? (
              <div className="flex items-center gap-2.5 text-sm text-[#6e6e73]">
                <RefreshCw className="h-4 w-4 animate-spin text-[#0071e3]" />
                <span>Cloudflare Access 認証状態を確認中...</span>
              </div>
            ) : user ? (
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
                    <strong className="text-[#1d1d1f]">{totalMyRequests.toLocaleString()}</strong>
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ff9500]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>
                    {httpStatus === 403 ? 'メンバー未登録 (Access拒否)' : 'Cloudflare Access 未ログイン'}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#6e6e73]">
                  {portalState?.error ||
                    'APIキーの発行・管理には Cloudflare Access で許可されたメールアドレスでのログインが必要です。'}
                </p>
                {httpStatus === 401 && (
                  <a
                    href="/api/portal/login"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0077ed]"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Cloudflare Access でログイン</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sub-navigation Segmented Tabs */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#f5f5f7] p-1">
            {user && (
              <button
                type="button"
                onClick={() => setActiveSubTab('keys')}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition ${
                  activeSubTab === 'keys'
                    ? 'bg-white text-[#1d1d1f] shadow-sm'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <KeyRound className="h-4 w-4" />
                <span>APIキー管理 ({activeMyKeys.length})</span>
              </button>
            )}
            {isStaff && (
              <button
                type="button"
                onClick={() => setActiveSubTab('members')}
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
              onClick={() => setActiveSubTab('docs')}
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
      </div>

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
                  setActiveSubTab('docs');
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
                            累計利用: <strong className="text-[#1d1d1f]">{k.requestCount.toLocaleString()}</strong> 回
                          </span>
                          <span>最終アクセス: {formatDateTime(k.lastUsedAt)}</span>
                          <span>発行日: {formatDateTime(k.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Link Mode Segmented Switch */}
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

            {/* Revoked Keys History */}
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
       * SUB-TAB 2: メンバー＆Cloudflare Access管理（Owner / Admin 専用）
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
                  メンバーを追加・削除すると、D1 の <code className="rounded bg-[#f5f5f7] px-1 py-0.5">allowed_users</code> 更新と同時に Cloudflare Access API（<code className="rounded bg-[#f5f5f7] px-1 py-0.5">include</code> メールリスト）をリアルタイム更新します。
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
                        (user.role === 'admin' && ak.ownerRole !== 'owner' && ak.ownerRole !== 'admin'));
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
       * SUB-TAB 3: REST API v1 リファレンス＆インタラクティブ試用
       * ===================================================================== */}
      {activeSubTab === 'docs' && (
        <div className="space-y-5">
          {/* Interactive API Runner */}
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
                    onChange={(e) => setSandboxAffiliate(e.target.value as '' | 'default' | 'raw')}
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
                    { label: '中古在庫ランキング', path: '/api/v1/used-price?id=iphone-16&storage=128GB' },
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
                  {copiedId === 'curl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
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
                  {copiedId === 'js' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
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

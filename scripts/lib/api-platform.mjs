/**
 * Apple Price Atlas: Public REST API (/api/v1/*) & Zero Trust Portal (/api/portal/*) 共通基盤
 *
 * - Cloudflare Pages Functions (Workers Runtime) およびローカル開発サーバー (Node 22+) で共通動作
 * - Web Crypto API による SHA-256 ハッシュ化・高エントロピーAPIキー生成（平文キーはDB非保存）
 * - Cloudflare Zero Trust (Access) ヘッダー検証 ＆ Access Policy REST API リアルタイム同期
 * - 3段階ロール（owner: 無制限 / admin: 300 req/min / user: 60 req/min・最大5キー）
 * - アフィリエイトURL 3パターン出し分け（default: 運営者もしもURL / raw: 正規化済み純粋直リンク）
 */
import {
  configureRuntimeEnv,
  formatCommerceUrlByMode,
  isTransformableCommerceUrl,
  resolveMoshimoConfig,
} from './moshimo.mjs';

/* ============================================================================
 * 1. 定数・ロール仕様定義
 * ============================================================================ */

export const VALID_ROLES = Object.freeze(['owner', 'admin', 'user']);
export const VALID_LINK_MODES = Object.freeze(['default', 'direct']);

/** ロール別の1分あたりリクエスト上限（null = 完全無制限） */
export const ROLE_RATE_LIMITS = Object.freeze({
  owner: null,
  admin: 300,
  user: 60,
});

/** ロール別の有効APIキー同時保有上限（null = 無制限） */
export const ROLE_MAX_ACTIVE_KEYS = Object.freeze({
  owner: null,
  admin: 30,
  user: 5,
});

/** 公開API v1 共通 CORS ヘッダー（全ドメインのブラウザJS・サーバーから呼び出し可能） */
export const V1_CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
  'Access-Control-Expose-Headers':
    'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Role, X-Affiliate-Mode, X-Cache',
  'Access-Control-Max-Age': '86400',
});

/** 32項目以上の詳細スペック定義（src/App.tsx の SPEC_GROUPS と完全同期） */
export const PRODUCT_SPEC_GROUPS = Object.freeze([
  {
    id: 'chip',
    title: 'チップ・AI・OS',
    rows: [
      { key: 'soc', label: 'SoC（チップ名・構成）' },
      { key: 'cpu', label: 'CPU（プロセッサ・型番）' },
      { key: 'gpu', label: 'GPU（グラフィックス）', fallback: ['gpuCores'] },
      { key: 'process', label: '製造プロセス' },
      { key: 'cpuCores', label: 'CPUコア数' },
      { key: 'neuralEngine', label: 'Neural Engine' },
      { key: 'ram', label: 'メモリ（RAM）' },
      { key: 'ramBandwidth', label: 'メモリ帯域幅' },
      { key: 'appleIntelligence', label: 'Apple Intelligence' },
      { key: 'osInitial', label: '初期搭載OS' },
      { key: 'osLatest', label: '最新対応OS', fallback: ['os'] },
    ],
  },
  {
    id: 'display',
    title: 'ディスプレイ・筐体デザイン',
    rows: [
      { key: 'displaySize', label: '画面サイズ・パネル', fallback: ['display'] },
      { key: 'resolution', label: '解像度・画素密度' },
      { key: 'refreshRate', label: 'リフレッシュレート' },
      { key: 'brightness', label: '最大輝度' },
      { key: 'alwaysOn', label: '常時表示ディスプレイ' },
      { key: 'frontBio', label: 'フロント仕様・生体認証' },
      { key: 'material', label: 'ケース / フレーム素材' },
      { key: 'frontGlass', label: '前面ガラス / カバー素材' },
      { key: 'pencil', label: 'Apple Pencil 対応' },
    ],
  },
  {
    id: 'camera',
    title: 'カメラ・映像・オーディオ・操作系',
    rows: [
      { key: 'rearCamera', label: 'リアカメラ構成', fallback: ['camera'] },
      { key: 'zoom', label: '光学ズームレンジ' },
      { key: 'video', label: '動画撮影' },
      { key: 'frontCamera', label: 'フロントカメラ' },
      { key: 'controls', label: '物理ボタン・操作系' },
      { key: 'audio', label: 'オーディオ・マイク' },
    ],
  },
  {
    id: 'tv_audio',
    title: 'TV & Home・スマートホーム・音響仕様',
    rows: [
      { key: 'speakerConfig', label: 'スピーカー構成（ウーファー・ツイーター）' },
      { key: 'spatialAudio', label: '空間オーディオ / Dolby Atmos' },
      { key: 'smartHomeHub', label: 'スマートホームハブ（Thread / Matter）' },
      { key: 'envSensor', label: '温湿度センサー' },
      { key: 'hdmiEthernet', label: 'HDMI規格・有線LAN' },
      { key: 'remoteSpec', label: '付属リモコン仕様' },
    ],
  },
  {
    id: 'accessory_spec',
    title: 'アクセサリ・ディスプレイ専用仕様',
    rows: [
      { key: 'uwbPrecision', label: '超広帯域（UWB）・精密探索範囲' },
      { key: 'speakerSpec', label: '内蔵スピーカー音量仕様' },
      { key: 'waterResistance', label: '防塵耐水等級' },
      { key: 'batteryType', label: 'バッテリー規格' },
      { key: 'pressureSensitivity', label: '筆圧検知' },
      { key: 'tiltSensitivity', label: '傾き検知' },
      { key: 'hoverSupport', label: 'Apple Pencil ホバー機能' },
      { key: 'pencilGestures', label: 'スクイーズ・バレルロール・触覚' },
      { key: 'chargingPairing', label: '充電・ペアリング方式' },
      { key: 'compatibleIpads', label: '対応iPadシリーズ' },
      { key: 'displayCameraAudio', label: '内蔵カメラ・スピーカー（センターフレーム）' },
      { key: 'thunderboltPower', label: 'Thunderboltポート出力（給電W数）' },
    ],
  },
  {
    id: 'connect',
    title: '端子・充電・通信・SIM',
    rows: [
      { key: 'portSpeed', label: 'コネクタ端子・転送速度', fallback: ['ports'] },
      { key: 'externalDisplay', label: '外部ディスプレイ出力' },
      { key: 'charging', label: '充電仕様' },
      { key: 'simSpec', label: 'SIM仕様（日本国内版）' },
      { key: 'wireless', label: 'Wi-Fi / Bluetooth', fallback: ['connectivity'] },
      { key: 'extras', label: '無線チップ・付加機能' },
      { key: 'bands', label: '対応バンド' },
    ],
  },
  {
    id: 'size',
    title: 'サイズ・重量・バッテリー',
    rows: [
      { key: 'dimensions', label: '本体サイズ（高さ × 幅 × 厚さ）' },
      { key: 'weight', label: '重量' },
      { key: 'battery', label: 'バッテリー容量' },
      { key: 'batteryLife', label: 'バッテリー駆動時間' },
    ],
  },
  {
    id: 'tech',
    title: '技術仕様・発売情報',
    rows: [
      { key: 'identifier', label: '内部識別子（Identifier）' },
      { key: 'modelNumbers', label: 'モデル番号（A番号）' },
      { key: 'partNumbers', label: 'メーカー型番（J/A部品番号）' },
      { key: 'board', label: 'ボードID（Boardconfig）' },
      { key: 'arch', label: 'アーキテクチャ' },
      { key: 'colors', label: 'カラー' },
      { key: 'launchPriceJpy', label: '発売時価格 (日本)' },
      { key: 'launchPriceUsd', label: '発売時価格 (米国)' },
      { key: 'discontinued', label: '販売終了日 (日本時間)' },
    ],
  },
]);

/* ============================================================================
 * 2. 環境変数・文字列・暗号ユーティリティ
 * ============================================================================ */

export function readEnv(env, key) {
  if (env && env[key] != null && String(env[key]).trim() !== '') {
    return String(env[key]).trim();
  }
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key] != null) {
      return String(process.env[key]).trim();
    }
  } catch {
    /* ignore */
  }
  return '';
}

export function injectMoshimoEnv(env) {
  const keys = [
    'YAHOO_CLIENT_ID',
    'YAHOO_APP_ID',
    'RAKUTEN_PROXY_URL',
    'MOSHIMO_RAKUTEN_AID',
    'MOSHIMO_YAHOO_AID',
    'MOSHIMO_AMAZON_AID',
    'VITE_MOSHIMO_RAKUTEN_AID',
    'VITE_MOSHIMO_YAHOO_AID',
    'VITE_MOSHIMO_AMAZON_AID',
  ];
  const runtime = {};
  for (const k of keys) {
    const val = readEnv(env, k);
    if (val) runtime[k] = val;
  }
  configureRuntimeEnv(runtime);
  return resolveMoshimoConfig({
    rakutenAid: runtime.MOSHIMO_RAKUTEN_AID || runtime.VITE_MOSHIMO_RAKUTEN_AID,
    yahooAid: runtime.MOSHIMO_YAHOO_AID || runtime.VITE_MOSHIMO_YAHOO_AID,
    amazonAid: runtime.MOSHIMO_AMAZON_AID || runtime.VITE_MOSHIMO_AMAZON_AID,
  });
}

export function normalizeEmail(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return '';
  return s;
}

/** Web Crypto API による SHA-256 ハッシュ計算（64文字16進数） */
export async function sha256Hex(plainText) {
  const data = new TextEncoder().encode(String(plainText ?? ''));
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * 新規APIキーペアを生成（平文キーは発行レスポンスの1回限り表示し、DBには keyHash のみ保存）
 * 形式: apa_live_<48文字ランダム16進数> / keyPrefix: apa_live_ab12cd34...
 */
export async function generateApiKeyRecord() {
  const rand = new Uint8Array(24);
  crypto.getRandomValues(rand);
  let tokenBody = '';
  for (let i = 0; i < rand.length; i++) {
    tokenBody += rand[i].toString(16).padStart(2, '0');
  }
  const rawKey = `apa_live_${tokenBody}`;
  const keyPrefix = `${rawKey.slice(0, 17)}...`;
  const keyHash = await sha256Hex(rawKey);
  const id = crypto.randomUUID();
  return { id, rawKey, keyPrefix, keyHash };
}

/* ============================================================================
 * 3. D1 スキーマ初期化 ＆ OWNER_EMAIL ブートストラップ
 * ============================================================================ */

const initializedDbs = new WeakSet();

export async function ensurePlatformSchema(db) {
  if (!db) throw new Error('Cloudflare D1 binding "DB" is not configured.');
  if (initializedDbs.has(db)) return;

  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS allowed_users (
        email TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'user')),
        display_name TEXT,
        note TEXT,
        added_by TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_allowed_users_role ON allowed_users(role)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        name TEXT NOT NULL,
        key_prefix TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        link_mode TEXT NOT NULL DEFAULT 'default' CHECK (link_mode IN ('default', 'direct')),
        request_count INTEGER NOT NULL DEFAULT 0,
        last_used_at TEXT,
        revoked_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_api_keys_user_email ON api_keys(user_email)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_api_keys_active ON api_keys(user_email, revoked_at)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS rate_limits (
        key_id TEXT NOT NULL,
        window_minute INTEGER NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (key_id, window_minute)
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_minute)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS api_applications (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        applicant_name TEXT NOT NULL,
        website_or_sns TEXT NOT NULL,
        purpose TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        reviewed_by TEXT,
        reviewed_at TEXT,
        reject_reason TEXT,
        discord_message_id TEXT,
        ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_api_applications_status_created ON api_applications(status, created_at DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_api_applications_email ON api_applications(email)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_api_applications_ip_created ON api_applications(ip_hash, created_at)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS api_application_notifications (
        application_id TEXT NOT NULL,
        platform TEXT NOT NULL CHECK (platform IN ('slack', 'discord')),
        channel_id TEXT,
        message_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (application_id, platform)
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_api_app_notifications_platform ON api_application_notifications(platform, updated_at DESC)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS oauth_clients (
        client_id TEXT PRIMARY KEY,
        client_secret_hash TEXT,
        client_name TEXT NOT NULL,
        redirect_uris_json TEXT NOT NULL,
        token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none',
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS oauth_auth_requests (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        state TEXT,
        scope TEXT,
        code_challenge TEXT NOT NULL,
        code_challenge_method TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_auth_requests_expires_at ON oauth_auth_requests(expires_at)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_auth_requests_client_id ON oauth_auth_requests(client_id)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS oauth_codes (
        code_hash TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        api_key_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        scope TEXT,
        code_challenge TEXT NOT NULL,
        code_challenge_method TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_codes_expires_at ON oauth_codes(expires_at)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_codes_api_key_id ON oauth_codes(api_key_id)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        id TEXT PRIMARY KEY,
        access_token_hash TEXT NOT NULL UNIQUE,
        refresh_token_hash TEXT UNIQUE,
        client_id TEXT NOT NULL,
        api_key_id TEXT NOT NULL,
        scope TEXT,
        access_expires_at INTEGER NOT NULL,
        refresh_expires_at INTEGER,
        revoked_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_tokens_api_key_id ON oauth_tokens(api_key_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_tokens_access_expires_at ON oauth_tokens(access_expires_at)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_tokens_client_id ON oauth_tokens(client_id)`),
  ]);

  initializedDbs.add(db);
}

/**
 * 環境変数 OWNER_EMAIL が設定されている場合、常に allowed_users に role='owner' として
 * 自動ブートストラップ登録・維持し、オーナーのロックアウトを防止する。
 */
export async function bootstrapOwnerInDb(db, env) {
  await ensurePlatformSchema(db);
  const ownerEmail = normalizeEmail(readEnv(env, 'OWNER_EMAIL'));
  if (!ownerEmail) return '';

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO allowed_users (email, role, display_name, note, added_by, created_at, updated_at)
       VALUES (?1, 'owner', 'Owner', 'OWNER_EMAIL 自動ブートストラップ', 'system', ?2, ?2)
       ON CONFLICT(email) DO UPDATE SET
         role = 'owner',
         updated_at = CASE WHEN allowed_users.role != 'owner' THEN excluded.updated_at ELSE allowed_users.updated_at END`,
    )
    .bind(ownerEmail, now)
    .run();

  return ownerEmail;
}

/* ============================================================================
 * 4. Cloudflare Zero Trust (Access) 認証ヘッダー検証 ＆ ポリシー自動同期
 * ============================================================================ */

function decodeAccessJwtPayload(jwt) {
  try {
    const parts = String(jwt ?? '').trim().split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const jsonStr = new TextDecoder().decode(
      Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)),
    );
    return JSON.parse(jsonStr);
  } catch {
    return null;
  }
}

/**
 * /api/portal/* リクエストの Cloudflare Access 認証＆D1メンバー照合
 */
export async function authenticatePortalRequest(request, env) {
  const db = env?.DB;
  if (!db) {
    return {
      ok: false,
      status: 503,
      code: 'DB_NOT_CONFIGURED',
      error: 'Cloudflare D1 バインディング (DB) が設定されていません。wrangler.toml または Pages 設定を確認してください。',
    };
  }

  const ownerEmail = await bootstrapOwnerInDb(db, env);

  const headerEmailRaw = request.headers.get('Cf-Access-Authenticated-User-Email') || '';
  const jwtAssertion = request.headers.get('Cf-Access-Jwt-Assertion') || '';
  const headerEmail = normalizeEmail(headerEmailRaw);

  let jwtEmail = '';
  if (jwtAssertion) {
    const payload = decodeAccessJwtPayload(jwtAssertion);
    if (!payload) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_ACCESS_JWT',
        error: 'Cloudflare Access JWT トークンの形式が不正です。',
      };
    }
    if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now() - 30_000) {
      return {
        ok: false,
        status: 401,
        code: 'EXPIRED_ACCESS_JWT',
        error: 'Cloudflare Access セッションの有効期限が切れています。再ログインしてください。',
      };
    }
    jwtEmail = normalizeEmail(payload.email || '');
    if (headerEmail && jwtEmail && headerEmail !== jwtEmail) {
      return {
        ok: false,
        status: 401,
        code: 'ACCESS_IDENTITY_MISMATCH',
        error: 'Cloudflare Access ヘッダーと JWT のメールアドレスが一致しません。',
      };
    }
  }

  let resolvedEmail = headerEmail || jwtEmail;
  let authSource = resolvedEmail ? 'cloudflare-access' : '';

  if (!resolvedEmail) {
    const devFallback = normalizeEmail(readEnv(env, 'DEV_USER_EMAIL'));
    if (devFallback) {
      resolvedEmail = devFallback;
      authSource = 'dev-fallback';
    }
  }

  if (!resolvedEmail) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
      error: 'Cloudflare Access によるログインが必要です（Cf-Access-Authenticated-User-Email 未検出）。',
    };
  }

  // OWNER_EMAIL と一致する場合は常に owner としてブートストラップ保証
  if (ownerEmail && resolvedEmail === ownerEmail) {
    const row = await db
      .prepare('SELECT email, role, display_name, note, added_by, created_at, updated_at FROM allowed_users WHERE email = ?1')
      .bind(resolvedEmail)
      .first();
    return {
      ok: true,
      authSource,
      ownerEmail,
      user: {
        email: resolvedEmail,
        role: 'owner',
        displayName: row?.display_name || 'Owner',
        note: row?.note || '',
        addedBy: row?.added_by || 'system',
        createdAt: row?.created_at || new Date().toISOString(),
        updatedAt: row?.updated_at || new Date().toISOString(),
        isOwnerBootstrap: true,
      },
    };
  }

  const member = await db
    .prepare('SELECT email, role, display_name, note, added_by, created_at, updated_at FROM allowed_users WHERE email = ?1')
    .bind(resolvedEmail)
    .first();

  if (!member) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_NOT_MEMBER',
      email: resolvedEmail,
      error: `メールアドレス (${resolvedEmail}) は開発者コンソールの許可メンバーに登録されていません。オーナーまたは管理者へ追加を依頼してください。`,
    };
  }

  const effectiveRole = ownerEmail && member.email === ownerEmail ? 'owner' : member.role;
  return {
    ok: true,
    authSource,
    ownerEmail,
    user: {
      email: member.email,
      role: VALID_ROLES.includes(effectiveRole) ? effectiveRole : 'user',
      displayName: member.display_name || '',
      note: member.note || '',
      addedBy: member.added_by || '',
      createdAt: member.created_at,
      updatedAt: member.updated_at,
      isOwnerBootstrap: Boolean(ownerEmail && member.email === ownerEmail),
    },
  };
}

export function isPlaceholderConfigValue(v) {
  const s = String(v ?? '').trim();
  if (!s) return true;
  if (/^0{8,}(-0{4,}){0,4}$/.test(s)) return true;
  if (/^your_[a-z0-9_]+$/i.test(s)) return true;
  return false;
}

export function isAccessApiConfigured(env) {
  const accountId = readEnv(env, 'CF_ACCOUNT_ID');
  const policyId = readEnv(env, 'CF_ACCESS_POLICY_ID');
  const apiToken = readEnv(env, 'CF_API_TOKEN');
  return (
    !isPlaceholderConfigValue(accountId) &&
    !isPlaceholderConfigValue(policyId) &&
    !isPlaceholderConfigValue(apiToken)
  );
}

/**
 * D1 の allowed_users 全メンバー（OWNER_EMAIL を必ず含む）と
 * Cloudflare Zero Trust Access ポリシーの include メールルールを完全同期する。
 *
 * 新旧両方の Cloudflare Access ポリシー形式に対応:
 *   1) App専用ポリシー : /client/v4/accounts/{CF_ACCOUNT_ID}/access/apps/{CF_ACCESS_APP_ID}/policies/{CF_ACCESS_POLICY_ID}
 *   2) Reusable Policy : /client/v4/accounts/{CF_ACCOUNT_ID}/access/policies/{CF_ACCESS_POLICY_ID}
 */
export async function syncCloudflareAccessPolicy(db, env) {
  const ownerEmail = await bootstrapOwnerInDb(db, env);
  const { results } = await db
    .prepare('SELECT email FROM allowed_users ORDER BY email ASC')
    .all();

  const emailSet = new Set();
  if (ownerEmail) emailSet.add(ownerEmail);
  for (const row of results || []) {
    const em = normalizeEmail(row?.email);
    if (em) emailSet.add(em);
  }
  const emails = [...emailSet].sort();

  const accountId = readEnv(env, 'CF_ACCOUNT_ID');
  const appId = readEnv(env, 'CF_ACCESS_APP_ID');
  const policyId = readEnv(env, 'CF_ACCESS_POLICY_ID');
  const apiToken = readEnv(env, 'CF_API_TOKEN');

  if (!isAccessApiConfigured(env)) {
    return {
      synced: false,
      skipped: true,
      reason: 'CF_API_TOKEN / CF_ACCOUNT_ID / CF_ACCESS_POLICY_ID が未設定のため、D1 の更新のみ完了しました（Cloudflare Access API 同期はスキップ）。',
      memberCount: emails.length,
      emails,
    };
  }

  const hasAppId = !isPlaceholderConfigValue(appId);
  const appPolicyUrl = hasAppId
    ? `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/access/apps/${encodeURIComponent(appId)}/policies/${encodeURIComponent(policyId)}`
    : '';
  const reusablePolicyUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/access/policies/${encodeURIComponent(policyId)}`;

  const authHeaders = {
    Authorization: `Bearer ${apiToken}`,
    'Content-Type': 'application/json',
  };

  let useReusable = !hasAppId;
  let getRes = null;
  let getPayload = null;

  if (!useReusable && appPolicyUrl) {
    getRes = await fetch(appPolicyUrl, { method: 'GET', headers: authHeaders });
    getPayload = await getRes.json().catch(() => null);
    // 404等のエラー、またはポリシー自体が reusable: true の場合は Reusable Policy エンドポイントへ自動切替
    if (!getRes.ok || !getPayload?.success || !getPayload?.result || getPayload.result.reusable === true) {
      const retryRes = await fetch(reusablePolicyUrl, { method: 'GET', headers: authHeaders });
      const retryPayload = await retryRes.json().catch(() => null);
      if (retryRes.ok && retryPayload?.success && retryPayload?.result) {
        useReusable = true;
        getRes = retryRes;
        getPayload = retryPayload;
      }
    }
  } else {
    getRes = await fetch(reusablePolicyUrl, { method: 'GET', headers: authHeaders });
    getPayload = await getRes.json().catch(() => null);
  }

  if (!getRes?.ok || !getPayload?.success || !getPayload?.result) {
    const errDetail =
      getPayload?.errors?.map((e) => e.message).join('; ') || `HTTP ${getRes?.status ?? 0}`;
    throw new Error(`Cloudflare Access ポリシー取得に失敗しました: ${errDetail}`);
  }

  const existing = getPayload.result;
  // 既存 include 配列のうち、メール以外のルール（service_token, group 等）は保持し、メールルールを D1 全有効メンバーで置換
  const nonEmailIncludes = (Array.isArray(existing.include) ? existing.include : []).filter(
    (rule) => !rule || typeof rule !== 'object' || !('email' in rule),
  );
  const emailIncludes = emails.map((email) => ({ email: { email } }));
  const nextInclude = [...nonEmailIncludes, ...emailIncludes];

  const buildPutBody = (forReusable) => ({
    name: existing.name || 'Apple Price Atlas Portal Members',
    decision: existing.decision || 'allow',
    include: nextInclude,
    exclude: Array.isArray(existing.exclude) ? existing.exclude : [],
    require: Array.isArray(existing.require) ? existing.require : [],
    ...(!forReusable && existing.precedence != null ? { precedence: existing.precedence } : {}),
    ...(existing.session_duration ? { session_duration: existing.session_duration } : {}),
    ...(existing.purpose_justification_required != null
      ? { purpose_justification_required: existing.purpose_justification_required }
      : {}),
    ...(existing.purpose_justification_prompt
      ? { purpose_justification_prompt: existing.purpose_justification_prompt }
      : {}),
    ...(existing.approval_required != null ? { approval_required: existing.approval_required } : {}),
    ...(Array.isArray(existing.approval_groups) ? { approval_groups: existing.approval_groups } : {}),
    ...(existing.isolation_required != null ? { isolation_required: existing.isolation_required } : {}),
  });

  let targetUrl = useReusable ? reusablePolicyUrl : appPolicyUrl;
  let activePutBody = buildPutBody(useReusable);
  let putRes = await fetch(targetUrl, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify(activePutBody),
  });
  let putPayload = await putRes.json().catch(() => null);

  // App専用エンドポイントへの PUT が 404 / 400 / 405 等で失敗した場合も Reusable Policy エンドポイントへ自動フォールバック
  if ((!putRes.ok || !putPayload?.success) && !useReusable) {
    const fallbackBody = buildPutBody(true);
    const retryPut = await fetch(reusablePolicyUrl, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify(fallbackBody),
    });
    const retryPutPayload = await retryPut.json().catch(() => null);
    if (retryPut.ok && retryPutPayload?.success) {
      useReusable = true;
      targetUrl = reusablePolicyUrl;
      activePutBody = fallbackBody;
      putRes = retryPut;
      putPayload = retryPutPayload;
    }
  }

  if (!putRes.ok || !putPayload?.success) {
    const errDetail =
      putPayload?.errors?.map((e) => e.message).join('; ') || `HTTP ${putRes.status}`;
    throw new Error(`Cloudflare Access ポリシー更新に失敗しました: ${errDetail}`);
  }

  return {
    synced: true,
    skipped: false,
    policyMode: useReusable ? 'reusable' : 'app_scoped',
    policyId,
    policyName: putPayload.result?.name || activePutBody.name,
    decision: putPayload.result?.decision || activePutBody.decision,
    memberCount: emails.length,
    emails,
    syncedAt: new Date().toISOString(),
  };
}

export function portalJsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/* ============================================================================
 * 5. 外部公開 REST API (/api/v1/*) 認証・レート制限・レスポンスヘルパー
 * ============================================================================ */

export function v1OptionsResponse() {
  return new Response(null, {
    status: 204,
    headers: { ...V1_CORS_HEADERS },
  });
}

export function v1JsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 ? 'private, max-age=60' : 'no-store',
      Vary: 'Authorization, X-API-Key',
      ...V1_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export function extractApiKeyFromRequest(request) {
  const authHeader = request.headers.get('Authorization') || '';
  if (/^Bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (token) return token;
  }
  const xApiKey = (request.headers.get('X-API-Key') || '').trim();
  if (xApiKey) return xApiKey;
  return '';
}

/**
 * link_mode ('default' | 'direct') と ?affiliate= クエリから出力モード ('default' | 'raw') を決定
 */
export function resolveAffiliateMode(keyLinkMode, queryParam) {
  const q = String(queryParam ?? '').trim().toLowerCase();
  if (q === 'default') return 'default';
  if (q === 'raw' || q === 'none' || q === 'direct') return 'raw';
  return String(keyLinkMode ?? '').toLowerCase() === 'direct' ? 'raw' : 'default';
}

const COMMERCE_URL_FIELD_NAMES = new Set([
  'url',
  'itemUrl',
  'usedUrl',
  'rakutenUsedUrl',
  'yahooUsedUrl',
  'rakutenSearchUrl',
  'yahooSearchUrl',
  'amazonSearchUrl',
  'purchaseUrl',
  'qualifyingUrl',
  'shopUrl',
  'lowestUsedUrl',
  'unusedUrl',
  'rakuten',
  'yahoo',
  'amazon',
]);

/**
 * レスポンスオブジェクト内の全ECショップURL・モール検索URLを affiliateMode に応じて一括変換する。
 * Apple公式サイトURL（apple.com）や価格改定履歴の出典URL（source）は一切改変しない。
 */
export function transformPayloadAffiliateUrls(node, affiliateMode = 'default', moshimoOpts = {}) {
  if (node == null || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    return node.map((item) => transformPayloadAffiliateUrls(item, affiliateMode, moshimoOpts));
  }
  const out = {};
  for (const [key, val] of Object.entries(node)) {
    if (typeof val === 'string') {
      if (key !== 'source' && COMMERCE_URL_FIELD_NAMES.has(key) && isTransformableCommerceUrl(val)) {
        out[key] = formatCommerceUrlByMode(val, affiliateMode, moshimoOpts);
      } else {
        out[key] = val;
      }
    } else if (val && typeof val === 'object') {
      out[key] = transformPayloadAffiliateUrls(val, affiliateMode, moshimoOpts);
    } else {
      out[key] = val;
    }
  }
  return out;
}

/**
 * /api/v1/* および /api/mcp 共通の APIキー検証＋ロール別レート制限チェック
 * - options.consumeQuota === false の場合はキー有効性と affiliateMode のみ検証し、
 *   rate_limits および api_keys.request_count を一切消費しない（MCP の initialize / tools/list 等）
 * - owner ロールのキーはレート制限チェックを完全にバイパスして即時応答
 * - admin: 300 req/min / user: 60 req/min（X-RateLimit-* ヘッダー付与）
 */
export async function authenticateV1Request(context, options = {}) {
  const {
    consumeQuota = true,
    corsHeaders = V1_CORS_HEADERS,
    unauthorizedHeaders = {},
  } = options ?? {};
  const buildAuthErrorResponse = (body, status, extraHeaders = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        Vary: 'Authorization, X-API-Key',
        ...corsHeaders,
        ...(status === 401 ? unauthorizedHeaders : {}),
        ...extraHeaders,
      },
    });

  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return {
      ok: false,
      response: buildAuthErrorResponse(
        {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Database binding (DB) is not configured on this environment.',
          },
        },
        503,
      ),
    };
  }

  const rawKey = extractApiKeyFromRequest(request);
  if (!rawKey) {
    return {
      ok: false,
      response: buildAuthErrorResponse(
        {
          error: {
            code: 'MISSING_API_KEY',
            message:
              'APIキーが必要です。Authorization: Bearer <API_KEY> または X-API-Key: <API_KEY> ヘッダーを付与してください。',
          },
        },
        401,
      ),
    };
  }

  const ownerEmail = await bootstrapOwnerInDb(db, env);
  const keyHash = await sha256Hex(rawKey);
  let keyRow = null;

  if (rawKey.startsWith('apa_oat_')) {
    const oauthRow = await db
      .prepare(
        `SELECT t.id AS oauth_token_id,
                t.client_id AS oauth_client_id,
                t.scope AS oauth_scope,
                t.access_expires_at AS oauth_access_expires_at,
                t.revoked_at AS oauth_revoked_at,
                k.id, k.user_email, k.name, k.key_prefix, k.link_mode, k.request_count, k.revoked_at,
                u.role AS user_role
         FROM oauth_tokens t
         JOIN api_keys k ON k.id = t.api_key_id
         LEFT JOIN allowed_users u ON u.email = k.user_email
         WHERE t.access_token_hash = ?1
         LIMIT 1`,
      )
      .bind(keyHash)
      .first();

    if (!oauthRow) {
      return {
        ok: false,
        response: buildAuthErrorResponse(
          {
            error: {
              code: 'INVALID_OAUTH_TOKEN',
              message: '無効なOAuthアクセストークンです。接続元アプリから再認可を行ってください。',
            },
          },
          401,
        ),
      };
    }

    if (oauthRow.oauth_revoked_at) {
      return {
        ok: false,
        response: buildAuthErrorResponse(
          {
            error: {
              code: 'REVOKED_OAUTH_TOKEN',
              message: 'このOAuthアクセストークンは失効しています。再認可を行ってください。',
            },
          },
          401,
        ),
      };
    }

    if (Number(oauthRow.oauth_access_expires_at) <= Date.now()) {
      return {
        ok: false,
        response: buildAuthErrorResponse(
          {
            error: {
              code: 'EXPIRED_OAUTH_TOKEN',
              message: 'OAuthアクセストークンの有効期限が切れています。リフレッシュまたは再認可を行ってください。',
            },
          },
          401,
        ),
      };
    }

    if (oauthRow.revoked_at) {
      return {
        ok: false,
        response: buildAuthErrorResponse(
          {
            error: {
              code: 'REVOKED_API_KEY',
              message: 'このOAuth連携に紐づくAPIキーは失効（Revoke）されています。再認可を行ってください。',
            },
          },
          401,
        ),
      };
    }

    keyRow = oauthRow;
  } else {
    keyRow = await db
      .prepare(
        `SELECT k.id, k.user_email, k.name, k.key_prefix, k.link_mode, k.request_count, k.revoked_at,
                u.role AS user_role
         FROM api_keys k
         LEFT JOIN allowed_users u ON u.email = k.user_email
         WHERE k.key_hash = ?1
         LIMIT 1`,
      )
      .bind(keyHash)
      .first();

    if (!keyRow) {
      return {
        ok: false,
        response: buildAuthErrorResponse(
          {
            error: {
              code: 'INVALID_API_KEY',
              message: '無効なAPIキーです。開発者コンソール（?view=developers）で発行した有効なキーを指定してください。',
            },
          },
          401,
        ),
      };
    }

    if (keyRow.revoked_at) {
      return {
        ok: false,
        response: buildAuthErrorResponse(
          {
            error: {
              code: 'REVOKED_API_KEY',
              message: 'このAPIキーは失効（Revoke）されています。新しいAPIキーを発行してください。',
            },
          },
          401,
        ),
      };
    }
  }

  const isOwner = Boolean(ownerEmail && keyRow.user_email === ownerEmail) || keyRow.user_role === 'owner';
  const role = isOwner ? 'owner' : keyRow.user_role;
  if (!role || !VALID_ROLES.includes(role)) {
    return {
      ok: false,
      response: buildAuthErrorResponse(
        {
          error: {
            code: 'MEMBER_ACCESS_REVOKED',
            message: 'このAPIキーに紐づくメンバーアカウントのアクセス権が無効化されています。',
          },
        },
        403,
      ),
    };
  }

  const url = new URL(request.url);
  const affiliateMode = resolveAffiliateMode(keyRow.link_mode, url.searchParams.get('affiliate'));

  // 0) クォータ非消費モード（MCP の initialize / notifications/initialized / ping / tools/list）
  if (!consumeQuota) {
    if (role === 'owner') {
      return {
        ok: true,
        key: keyRow,
        role: 'owner',
        affiliateMode,
        quotaConsumed: false,
        rateHeaders: {
          'X-RateLimit-Limit': 'unlimited',
          'X-RateLimit-Remaining': 'unlimited',
          'X-RateLimit-Role': 'owner',
          'X-Affiliate-Mode': affiliateMode,
        },
      };
    }

    const limit = ROLE_RATE_LIMITS[role] ?? 60;
    const windowMinute = Math.floor(Date.now() / 60_000);
    const resetEpochSeconds = (windowMinute + 1) * 60;
    let currentCount = 0;
    try {
      const existingWindow = await db
        .prepare('SELECT count FROM rate_limits WHERE key_id = ?1 AND window_minute = ?2')
        .bind(keyRow.id, windowMinute)
        .first();
      currentCount = Number(existingWindow?.count ?? 0);
    } catch {
      currentCount = 0;
    }
    const remaining = Math.max(0, limit - currentCount);

    return {
      ok: true,
      key: keyRow,
      role,
      affiliateMode,
      quotaConsumed: false,
      rateHeaders: {
        'X-RateLimit-Limit': String(limit),
        'X-RateLimit-Remaining': String(remaining),
        'X-RateLimit-Reset': String(resetEpochSeconds),
        'X-RateLimit-Role': role,
        'X-Affiliate-Mode': affiliateMode,
      },
    };
  }

  const nowIso = new Date().toISOString();

  // 1) owner ロール: レート制限を完全免除して即時応答（利用回数カウントのみ非同期記録）
  if (role === 'owner') {
    const trackPromise = db
      .prepare('UPDATE api_keys SET request_count = request_count + 1, last_used_at = ?1 WHERE id = ?2')
      .bind(nowIso, keyRow.id)
      .run()
      .catch(() => {});
    if (typeof context.waitUntil === 'function') {
      context.waitUntil(trackPromise);
    } else {
      await trackPromise;
    }

    return {
      ok: true,
      key: keyRow,
      role: 'owner',
      affiliateMode,
      quotaConsumed: true,
      rateHeaders: {
        'X-RateLimit-Limit': 'unlimited',
        'X-RateLimit-Remaining': 'unlimited',
        'X-RateLimit-Role': 'owner',
        'X-Affiliate-Mode': affiliateMode,
      },
    };
  }

  // 2) admin (300 req/min) / user (60 req/min): 分単位ウィンドウでレート制限チェック
  const limit = ROLE_RATE_LIMITS[role] ?? 60;
  const windowMinute = Math.floor(Date.now() / 60_000);
  const resetEpochSeconds = (windowMinute + 1) * 60;

  const batchRes = await db.batch([
    db
      .prepare(
        `INSERT INTO rate_limits (key_id, window_minute, count)
         VALUES (?1, ?2, 1)
         ON CONFLICT(key_id, window_minute) DO UPDATE SET count = count + 1`,
      )
      .bind(keyRow.id, windowMinute),
    db
      .prepare('SELECT count FROM rate_limits WHERE key_id = ?1 AND window_minute = ?2')
      .bind(keyRow.id, windowMinute),
  ]);

  const currentCount = Number(batchRes?.[1]?.results?.[0]?.count ?? 1);
  const remaining = Math.max(0, limit - currentCount);
  const rateHeaders = {
    'X-RateLimit-Limit': String(limit),
    'X-RateLimit-Remaining': String(remaining),
    'X-RateLimit-Reset': String(resetEpochSeconds),
    'X-RateLimit-Role': role,
    'X-Affiliate-Mode': affiliateMode,
  };

  if (currentCount > limit) {
    const retryAfterSec = Math.max(1, resetEpochSeconds - Math.floor(Date.now() / 1000));
    return {
      ok: false,
      response: buildAuthErrorResponse(
        {
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: `1分あたりのリクエスト上限（${limit} req/min）を超過しました。${retryAfterSec}秒後に再試行してください。`,
            limit,
            resetAt: new Date(resetEpochSeconds * 1000).toISOString(),
          },
        },
        429,
        {
          ...rateHeaders,
          'Retry-After': String(retryAfterSec),
        },
      ),
    };
  }

  // リクエスト回数更新＆古いレート制限ウィンドウ掃除をバックグラウンド実行
  const bgWork = db
    .batch([
      db
        .prepare('UPDATE api_keys SET request_count = request_count + 1, last_used_at = ?1 WHERE id = ?2')
        .bind(nowIso, keyRow.id),
      db
        .prepare('DELETE FROM rate_limits WHERE window_minute < ?1')
        .bind(windowMinute - 25),
    ])
    .catch(() => {});

  if (typeof context.waitUntil === 'function') {
    context.waitUntil(bgWork);
  } else {
    await bgWork;
  }

  return {
    ok: true,
    key: keyRow,
    role,
    affiliateMode,
    quotaConsumed: true,
    rateHeaders,
  };
}

/* ============================================================================
 * 6. 静的データセット読込 ＆ 32項目スペック・4キャリア価格整形ユーティリティ
 * ============================================================================ */

let cachedProductsPayload = null;
let cachedProductsLoadedAt = 0;
let cachedUsedPricesPayload = null;
let cachedUsedPricesLoadedAt = 0;
let cachedRefurbPayload = null;
let cachedRefurbLoadedAt = 0;
const STATIC_MEM_TTL_MS = 60_000;

async function fetchStaticJsonAsset(context, pathname) {
  const target = new URL(pathname, context.request.url);
  if (context.env?.ASSETS && typeof context.env.ASSETS.fetch === 'function') {
    const res = await context.env.ASSETS.fetch(new Request(target));
    if (res.ok) return await res.json();
  }
  // ローカル開発・テスト環境向けファイルシステムフォールバック
  try {
    const fs = await import('node:fs');
    const relPath = `public${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
    if (fs.existsSync(relPath)) {
      return JSON.parse(fs.readFileSync(relPath, 'utf8'));
    }
  } catch {
    /* ignore in pure edge runtime */
  }
  const res = await fetch(target);
  if (!res.ok) throw new Error(`Failed to load ${pathname}: HTTP ${res.status}`);
  return await res.json();
}

export async function loadProductsDataset(context) {
  if (cachedProductsPayload && Date.now() - cachedProductsLoadedAt < STATIC_MEM_TTL_MS) {
    return cachedProductsPayload;
  }
  const raw = await fetchStaticJsonAsset(context, '/products.json');
  const dataset = Array.isArray(raw)
    ? { schemaVersion: 1, meta: {}, products: raw }
    : { schemaVersion: raw?.schemaVersion ?? 1, meta: raw?.meta ?? {}, products: raw?.products ?? [] };
  cachedProductsPayload = dataset;
  cachedProductsLoadedAt = Date.now();
  return dataset;
}

export async function loadUsedPricesDataset(context) {
  if (cachedUsedPricesPayload && Date.now() - cachedUsedPricesLoadedAt < STATIC_MEM_TTL_MS) {
    return cachedUsedPricesPayload;
  }
  try {
    const raw = await fetchStaticJsonAsset(context, '/used-prices.json');
    cachedUsedPricesPayload = raw && typeof raw === 'object' ? raw : { items: {} };
    cachedUsedPricesLoadedAt = Date.now();
    return cachedUsedPricesPayload;
  } catch {
    return { items: {} };
  }
}

export async function loadStaticRefurbishedDataset(context) {
  if (cachedRefurbPayload && Date.now() - cachedRefurbLoadedAt < STATIC_MEM_TTL_MS) {
    return cachedRefurbPayload;
  }
  try {
    const raw = await fetchStaticJsonAsset(context, '/refurbished.json');
    cachedRefurbPayload = raw && Array.isArray(raw.items) ? raw : { schemaVersion: 1, items: [] };
    cachedRefurbLoadedAt = Date.now();
    return cachedRefurbPayload;
  } catch {
    return { schemaVersion: 1, items: [] };
  }
}

export function normalizeCategoryQuery(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s || s === 'all') return '';
  if (s === 'iphone') return 'iPhone';
  if (s === 'ipad') return 'iPad';
  if (s === 'mac' || s === 'macbook') return 'Mac';
  if (s === 'watch' || s === 'apple watch' || s === 'apple-watch' || s === 'apple_watch') {
    return 'Apple Watch';
  }
  if (s === 'vision' || s === 'vision-pro' || s === 'vision_pro' || s === 'apple vision pro') {
    return 'Vision';
  }
  if (s === 'airpods') return 'AirPods';
  if (
    s === 'tv-home' ||
    s === 'tv_home' ||
    s === 'tv & home' ||
    s === 'tv&home' ||
    s === 'tv' ||
    s === 'homepod' ||
    s === 'apple-tv' ||
    s === 'appletv'
  ) {
    return 'TV & Home';
  }
  if (
    s === 'accessories' ||
    s === 'accessory' ||
    s === 'アクセサリ' ||
    s === 'airtag' ||
    s === 'pencil' ||
    s === 'apple-pencil' ||
    s === 'display'
  ) {
    return 'アクセサリ';
  }
  return raw.trim();
}

export function toSlug(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function findProductInCatalog(products, rawIdOrQuery) {
  const q = String(rawIdOrQuery ?? '').trim().normalize('NFKC');
  if (!q) return null;
  const qLower = q.toLowerCase();
  const qSlug = toSlug(q);
  const aliasId = qSlug === 'apple-watch-series-10' ? 'watch-s10' : '';
  return (
    products.find((p) => p.id === q || (aliasId && p.id === aliasId)) ||
    products.find((p) => p.id.toLowerCase() === qLower) ||
    products.find((p) => String(p.name ?? '').normalize('NFKC').toLowerCase() === qLower) ||
    products.find((p) => toSlug(p.id) === qSlug || toSlug(p.name) === qSlug) ||
    products.find((p) =>
      String(p.specs?.identifier ?? '')
        .toLowerCase()
        .split(';')
        .map((x) => x.trim())
        .includes(qLower),
    ) ||
    products.find((p) =>
      Array.isArray(p.skus) &&
      p.skus.some(
        (k) =>
          Array.isArray(k.partNumbers) &&
          k.partNumbers.some((pn) => String(pn).toLowerCase() === qLower),
      ),
    ) ||
    null
  );
}

function formatSpecVal(v) {
  if (v == null) return null;
  if (Array.isArray(v)) {
    const joined = v.filter(Boolean).join(' / ').trim();
    return joined || null;
  }
  const s = String(v).trim();
  return s && s !== '—' ? s : null;
}

/**
 * 指定モデルの32項目以上のスペックを、グループ構造＋フラット辞書の両方で整形する
 */
export function buildDetailedSpecSheet(product) {
  const specs = product?.specs ?? {};
  const flat = {};
  const groups = PRODUCT_SPEC_GROUPS.map((group) => {
    const items = group.rows.map((row) => {
      let val = formatSpecVal(specs[row.key]);
      if (!val && Array.isArray(row.fallback)) {
        for (const fb of row.fallback) {
          val = formatSpecVal(specs[fb]);
          if (val) break;
        }
      }
      if (row.key === 'discontinued' && !val && product?.discontinuedDate) {
        val = product.discontinuedDate;
      }
      flat[row.key] = val;
      return {
        key: row.key,
        label: row.label,
        value: val,
      };
    });
    return {
      id: group.id,
      title: group.title,
      items,
    };
  });

  return {
    totalSpecFields: Object.keys(flat).length,
     populatedSpecFields: Object.values(flat).filter((v) => v != null).length,
    flat,
    groups,
  };
}

/**
 * 選択した吊るしSKUの specOverrides / partNumbers / caseMaterial / frontGlass / weight を適用した解決済みスペック辞書を構築
 */
export function buildSkuEffectiveSpecs(product, sku) {
  const specs = product?.specs ?? {};
  const overrides = sku?.specOverrides && typeof sku.specOverrides === 'object' ? sku.specOverrides : {};
  const multiSku = Array.isArray(product?.skus) && product.skus.length > 1;
  const flat = {};

  for (const group of PRODUCT_SPEC_GROUPS) {
    for (const row of group.rows) {
      let val = null;
      if (row.key === 'partNumbers') {
        val =
          formatSpecVal(overrides.partNumbers) ||
          formatSpecVal(sku?.partNumbers) ||
          (!multiSku ? formatSpecVal(specs.partNumbers) : null);
      } else {
        for (const k of [row.key, ...(row.fallback ?? [])]) {
          val = formatSpecVal(overrides[k]);
          if (val) break;
        }
        if (!val) {
          if (row.key === 'material' && sku?.caseMaterial) val = formatSpecVal(sku.caseMaterial);
          else if (row.key === 'frontGlass' && sku?.frontGlass) val = formatSpecVal(sku.frontGlass);
          else if (row.key === 'weight' && sku?.weight) val = formatSpecVal(sku.weight);
        }
        if (!val) {
          for (const k of [row.key, ...(row.fallback ?? [])]) {
            val = formatSpecVal(specs[k]);
            if (val) break;
          }
        }
        if (row.key === 'discontinued' && !val && (sku?.discontinuedDate || product?.discontinuedDate)) {
          val = sku?.discontinuedDate || product?.discontinuedDate;
        }
      }
      flat[row.key] = val;
    }
  }

  return flat;
}

/**
 * SKU ごとの 4大キャリア＋Apple Store 価格サマリ（一括 / MNP一括 / 2年返却実質 / MNP併用2年返却）を構築
 */
export function buildCarrierComparisonSummary(sku) {
  const carriers = sku?.carriers ?? {};
  const order = ['apple', 'docomo', 'au', 'softbank', 'rakuten'];
  const summary = {};

  for (const cid of order) {
    const cp = carriers[cid];
    if (!cp || typeof cp.currentPrice !== 'number') {
      summary[cid] = null;
      continue;
    }
    const mnpDiscount =
      typeof cp.mnpPrice === 'number' ? Math.max(0, cp.currentPrice - cp.mnpPrice) : 0;
    const bulk = cp.currentPrice;
    const bulkMnp = typeof cp.mnpPrice === 'number' ? cp.mnpPrice : cp.currentPrice;
    const return2Yr = cp.returnProgram ? cp.returnProgram.effectiveCost : null;
    const return2YrMnp =
      cp.returnProgram != null ? Math.max(0, cp.returnProgram.effectiveCost - mnpDiscount) : null;

    summary[cid] = {
      launchPrice: cp.launchPrice,
      currentPrice: bulk,
      mnpPrice: cp.mnpPrice ?? null,
      mnpDiscountAmount: mnpDiscount,
      returnProgram: cp.returnProgram ?? null,
      effectivePrices: {
        bulk,
        bulkWithMnp: bulkMnp,
        return2Yr,
        return2YrWithMnp: return2YrMnp,
      },
      isDiscontinued: Boolean(cp.isDiscontinued ?? sku?.isDiscontinued),
      ...(cp.discontinuedDate || sku?.discontinuedDate
        ? { discontinuedDate: cp.discontinuedDate ?? sku?.discontinuedDate }
        : {}),
    };
  }

  return summary;
}

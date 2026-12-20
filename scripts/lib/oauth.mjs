/**
 * Apple Price Atlas: Remote MCP OAuth 2.1 Authorization Server 共通実装
 *
 * 対応仕様:
 * - OAuth 2.1 Authorization Code Flow + PKCE (S256 必須)
 * - RFC 7591 OAuth 2.0 Dynamic Client Registration (/api/oauth/register)
 * - RFC 8414 OAuth 2.0 Authorization Server Metadata / OIDC Discovery 互換
 * - RFC 9728 OAuth 2.0 Protected Resource Metadata
 * - RFC 7009 OAuth 2.0 Token Revocation (/api/oauth/revoke)
 *
 * 技術制約:
 * - Web Standard API (Request / Response / crypto.subtle) のみの純粋 ESM
 * - Cloudflare Pages Functions (Workers Runtime) および Node.js 22+ 両対応
 * - client_secret / 認可コード / access_token / refresh_token の平文は D1 非保存（SHA-256 ハッシュのみ保存）
 */
import {
  authenticatePortalRequest,
  bootstrapOwnerInDb,
  ensurePlatformSchema,
  ROLE_MAX_ACTIVE_KEYS,
  sha256Hex,
  VALID_LINK_MODES,
  VALID_ROLES,
} from './api-platform.mjs';

/* ============================================================================
 * 1. 定数・有効期限・CORS 設定
 * ============================================================================ */

export const OAUTH_AUTH_REQUEST_TTL_MS = 10 * 60 * 1000; // 10分
export const OAUTH_AUTH_CODE_TTL_MS = 5 * 60 * 1000; // 5分
export const OAUTH_ACCESS_TOKEN_TTL_SEC = 30 * 24 * 60 * 60; // 30日 (2,592,000秒)
export const OAUTH_ACCESS_TOKEN_TTL_MS = OAUTH_ACCESS_TOKEN_TTL_SEC * 1000;
export const OAUTH_REFRESH_TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180日

export const SUPPORTED_TOKEN_AUTH_METHODS = Object.freeze([
  'none',
  'client_secret_post',
  'client_secret_basic',
]);

export const OAUTH_CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
});

export const WELL_KNOWN_CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
});

const PROTECTED_RESOURCE_WELL_KNOWN_PATHS = new Set([
  '/.well-known/oauth-protected-resource',
  '/.well-known/oauth-protected-resource/api/mcp',
]);

const AUTH_SERVER_WELL_KNOWN_PATHS = new Set([
  '/.well-known/oauth-authorization-server',
  '/.well-known/openid-configuration',
  '/.well-known/oauth-authorization-server/api/mcp',
  '/.well-known/openid-configuration/api/mcp',
  '/api/mcp/.well-known/oauth-authorization-server',
  '/api/mcp/.well-known/openid-configuration',
]);

const PKCE_CODE_CHALLENGE_RE = /^[A-Za-z0-9_-]{43,128}$/;
const PKCE_CODE_VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;
const GOOGLE_OAUTH_REDIRECT_HOST_RE = /^oauth-redirect(?:-[a-z0-9-]+)?\.googleusercontent\.com$/i;

/* ============================================================================
 * 2. 暗号・文字列・レスポンス共通ユーティリティ
 * ============================================================================ */

function randomHex(byteLength = 24) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const bufA = enc.encode(String(a ?? ''));
  const bufB = enc.encode(String(b ?? ''));
  const len = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < len; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * PKCE S256: BASE64URL(SHA256(ASCII(code_verifier)))
 */
export async function computePkceS256Challenge(codeVerifier) {
  const data = new TextEncoder().encode(String(codeVerifier ?? ''));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  let binary = '';
  for (let i = 0; i < digest.length; i++) {
    binary += String.fromCharCode(digest[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function oauthOptionsResponse() {
  return new Response(null, {
    status: 204,
    headers: { ...OAUTH_CORS_HEADERS },
  });
}

export function oauthJsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
      ...OAUTH_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export function oauthHtmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'",
    },
  });
}

export function oauthRedirectResponse(targetUrl) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: String(targetUrl),
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
    },
  });
}

/**
 * application/x-www-form-urlencoded と application/json の両方をパースする
 */
export async function parseOAuthRequestBody(request) {
  const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
  const rawText = await request.text();
  const trimmed = rawText.trim();
  if (!trimmed) return {};

  if (contentType.includes('application/json') || ( !contentType.includes('urlencoded') && trimmed.startsWith('{') )) {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Request body must be a JSON object.');
    }
    return parsed;
  }

  const params = new URLSearchParams(rawText);
  const out = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

/* ============================================================================
 * 3. Well-Known メタデータディスカバリ（RFC 9728 / RFC 8414 / OIDC 互換）
 * ============================================================================ */

export function buildProtectedResourceMetadata(origin) {
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    scopes_supported: ['mcp'],
  };
}

export function buildAuthorizationServerMetadata(origin) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/api/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['mcp'],
  };
}

/**
 * リクエストが OAuth / OIDC Well-Known パスに一致する場合、即座に HTTP 200 JSON レスポンスを返す。
 * 非該当パスの場合は null を返す。
 */
export function tryHandleOAuthWellKnownRequest(request) {
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }

  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const isProtectedResource = PROTECTED_RESOURCE_WELL_KNOWN_PATHS.has(pathname);
  const isAuthServer = !isProtectedResource && AUTH_SERVER_WELL_KNOWN_PATHS.has(pathname);

  if (!isProtectedResource && !isAuthServer) {
    return null;
  }

  const method = String(request.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...WELL_KNOWN_CORS_HEADERS },
    });
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(
      JSON.stringify({ error: 'method_not_allowed', error_description: 'Use GET, HEAD, or OPTIONS.' }),
      {
        status: 405,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Allow: 'GET, HEAD, OPTIONS',
          ...WELL_KNOWN_CORS_HEADERS,
        },
      },
    );
  }

  const origin = url.origin;
  const payload = isProtectedResource
    ? buildProtectedResourceMetadata(origin)
    : buildAuthorizationServerMetadata(origin);

  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...WELL_KNOWN_CORS_HEADERS,
  };

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return new Response(JSON.stringify(payload), { status: 200, headers });
}

/* ============================================================================
 * 4. Redirect URI 検証（オープンリダイレクト防止 ＆ Google 公式ワイルドカード対応）
 * ============================================================================ */

function hasUnsafePathSegments(rawUri, parsedPathname) {
  if (rawUri.includes('\\') || /[\u0000-\u001F\u007F]/.test(rawUri)) return true;
  const segments = String(parsedPathname || '').split('/');
  for (const seg of segments) {
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return true;
    }
    if (decoded === '.' || decoded === '..' || decoded.includes('\\') || decoded.includes('/')) {
      return true;
    }
  }
  return false;
}

function isLoopbackHttpHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

/**
 * RFC 7591 クライアント登録時の redirect_uri 検証
 * - https:// またはローカル検証用 http://localhost / http://127.0.0.1 / http://[::1] のみ許可
 * - フラグメント (#) 禁止・認証情報埋め込み禁止・パストラバーサル禁止
 * - ワイルドカード (*) は Google 公式 https://oauth-redirect*.googleusercontent.com/ のパス末尾のみ許可
 */
export function validateRegistrableRedirectUri(rawUri, { allowGoogleTailWildcard = true } = {}) {
  if (typeof rawUri !== 'string') {
    return { ok: false, error: 'redirect_uri must be a string.' };
  }
  const trimmed = rawUri.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'redirect_uri must be 1 to 2048 characters.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: `Invalid URL syntax in redirect_uri: ${trimmed}` };
  }

  if (parsed.hash) {
    return { ok: false, error: 'redirect_uri must not include a fragment (#).' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'redirect_uri must not include userinfo credentials.' };
  }

  const isHttps = parsed.protocol === 'https:' && Boolean(parsed.hostname);
  const isLocalHttp = parsed.protocol === 'http:' && isLoopbackHttpHost(parsed.hostname);
  if (!isHttps && !isLocalHttp) {
    return {
      ok: false,
      error:
        'redirect_uri must use https:// (or http://localhost / http://127.0.0.1 for local verification).',
    };
  }

  if (hasUnsafePathSegments(trimmed, parsed.pathname)) {
    return { ok: false, error: 'redirect_uri contains unsafe path traversal characters.' };
  }

  if (trimmed.includes('*')) {
    if (!allowGoogleTailWildcard) {
      return { ok: false, error: 'redirect_uri must not contain wildcard characters.' };
    }
    const firstStar = trimmed.indexOf('*');
    const isGoogleHost = isHttps && GOOGLE_OAUTH_REDIRECT_HOST_RE.test(parsed.hostname);
    const isTrailingPathStarOnly =
      firstStar === trimmed.length - 1 &&
      parsed.pathname.endsWith('*') &&
      !parsed.search;
    if (!isGoogleHost || !isTrailingPathStarOnly) {
      return {
        ok: false,
        error:
          'Wildcard redirect_uri is only permitted at the trailing path of https://oauth-redirect*.googleusercontent.com/.',
      };
    }
  }

  return { ok: true, uri: trimmed };
}

/**
 * /api/oauth/authorize リクエスト時の redirect_uri 照合
 * - 登録済みリストとの完全一致を基本とし、
 * - Google 公式 https://oauth-redirect*.googleusercontent.com/ 系でパス末尾ワイルドカード登録がある場合のみ
 *   単一末尾セグメント（英数字・ハイフン・アンダースコア等）の動的変化を安全に許容する。
 */
export function isRedirectUriAllowedForClient(requestedUri, registeredUris) {
  if (!Array.isArray(registeredUris) || registeredUris.length === 0) return false;
  const check = validateRegistrableRedirectUri(requestedUri, { allowGoogleTailWildcard: false });
  if (!check.ok) return false;

  const cleanRequested = check.uri;
  if (registeredUris.includes(cleanRequested)) {
    return true;
  }

  let reqUrl;
  try {
    reqUrl = new URL(cleanRequested);
  } catch {
    return false;
  }

  if (
    reqUrl.protocol !== 'https:' ||
    !GOOGLE_OAUTH_REDIRECT_HOST_RE.test(reqUrl.hostname) ||
    reqUrl.search ||
    reqUrl.hash
  ) {
    return false;
  }

  for (const regRaw of registeredUris) {
    if (typeof regRaw !== 'string' || !regRaw.endsWith('*')) continue;
    let regUrl;
    try {
      regUrl = new URL(regRaw);
    } catch {
      continue;
    }
    if (
      regUrl.origin !== reqUrl.origin ||
      regUrl.search ||
      regUrl.hash ||
      !regUrl.pathname.endsWith('*')
    ) {
      continue;
    }
    const prefix = regUrl.pathname.slice(0, -1);
    if (!reqUrl.pathname.startsWith(prefix)) continue;
    const dynamicTail = reqUrl.pathname.slice(prefix.length);
    if (/^[A-Za-z0-9._~-]+$/.test(dynamicTail)) {
      return true;
    }
  }

  return false;
}

/* ============================================================================
 * 5. バックグラウンド期限切れレコード掃除
 * ============================================================================ */

export function scheduleOAuthCleanup(context, db) {
  if (!db) return;
  const nowMs = Date.now();
  const cleanupPromise = db
    .batch([
      db.prepare('DELETE FROM oauth_auth_requests WHERE expires_at < ?1').bind(nowMs),
      db.prepare('DELETE FROM oauth_codes WHERE expires_at < ?1').bind(nowMs - 60 * 60 * 1000),
      db
        .prepare(
          `DELETE FROM oauth_tokens
           WHERE (refresh_expires_at IS NOT NULL AND refresh_expires_at < ?1)
              OR (refresh_expires_at IS NULL AND access_expires_at < ?1)
              OR (revoked_at IS NOT NULL AND access_expires_at < ?1)`,
        )
        .bind(nowMs),
    ])
    .catch(() => {});

  if (typeof context?.waitUntil === 'function') {
    context.waitUntil(cleanupPromise);
  }
}

/* ============================================================================
 * 6. 認可画面 / エラー画面 HTML レンダラ（Apple Price Atlas ミニマルデザイン）
 * ============================================================================ */

function renderBaseOAuthLayout(title, innerBodyHtml) {
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)} | Apple Price Atlas</title>
  <style>
    :root {
      color-scheme: light;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
      background-color: #f5f5f7;
      color: #1d1d1f;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text",
        "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    body {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100dvh;
      padding: 24px 16px;
    }
    .card {
      width: 100%;
      max-width: 500px;
      background: #ffffff;
      border: 1px solid rgba(0, 0, 0, 0.08);
      border-radius: 20px;
      padding: 32px 28px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.02);
    }
    .brand-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 18px;
    }
    .brand-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 12px;
      border-radius: 9999px;
      background: #f5f5f7;
      border: 1px solid rgba(0, 0, 0, 0.08);
      font-size: 11.5px;
      font-weight: 600;
      color: #515154;
    }
    .brand-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #1d1d1f;
    }
    .protocol-badge {
      font-size: 11px;
      font-weight: 600;
      color: #6e6e73;
      letter-spacing: 0.02em;
    }
    h1 {
      margin: 0;
      font-size: 21px;
      line-height: 1.35;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: #1d1d1f;
    }
    .lead {
      margin: 10px 0 0;
      font-size: 13.5px;
      line-height: 1.65;
      color: #515154;
    }
    .client-box {
      margin-top: 16px;
      padding: 13px 15px;
      border-radius: 12px;
      background: #f5f5f7;
      border: 1px solid rgba(0, 0, 0, 0.06);
      font-size: 12.5px;
      line-height: 1.6;
      color: #3a3a3c;
    }
    .client-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 14px;
      margin-top: 4px;
      font-size: 11.5px;
      color: #6e6e73;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      word-break: break-all;
    }
    .alert-error {
      margin-top: 16px;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid rgba(201, 52, 43, 0.28);
      background: rgba(201, 52, 43, 0.05);
      color: #c9342b;
      font-size: 12.5px;
      line-height: 1.55;
    }
    .section {
      margin-top: 20px;
      padding-top: 20px;
      border-top: 1px solid rgba(0, 0, 0, 0.08);
    }
    .section-title {
      margin: 0 0 4px;
      font-size: 13.5px;
      font-weight: 600;
      color: #1d1d1f;
    }
    .section-desc {
      margin: 0 0 12px;
      font-size: 12px;
      line-height: 1.55;
      color: #6e6e73;
    }
    .mode-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .mode-option {
      position: relative;
      display: flex;
      cursor: pointer;
    }
    .mode-option input {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: 0;
      opacity: 0;
      pointer-events: none;
    }
    .mode-card {
      display: block;
      width: 100%;
      height: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid rgba(0, 0, 0, 0.1);
      background: #ffffff;
      transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
    }
    .mode-option input:focus-visible + .mode-card {
      outline: 2px solid #1d1d1f;
      outline-offset: 2px;
    }
    .mode-option input:checked + .mode-card {
      border-color: #1d1d1f;
      background: rgba(245, 245, 247, 0.75);
      box-shadow: 0 0 0 1px #1d1d1f;
    }
    .mode-name {
      display: block;
      font-size: 12.5px;
      font-weight: 600;
      color: #1d1d1f;
    }
    .mode-caption {
      display: block;
      margin-top: 3px;
      font-size: 11px;
      line-height: 1.45;
      color: #6e6e73;
    }
    .input {
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid rgba(0, 0, 0, 0.14);
      background: #ffffff;
      color: #1d1d1f;
      font-size: 13px;
      outline: none;
      margin-bottom: 10px;
    }
    .input:focus {
      border-color: #1d1d1f;
      box-shadow: 0 0 0 2px rgba(29, 29, 31, 0.12);
    }
    .btn {
      display: inline-flex;
      width: 100%;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 11px 16px;
      border-radius: 10px;
      font-size: 13.5px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid transparent;
      transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
    }
    .btn-primary {
      background: #1d1d1f;
      color: #ffffff;
    }
    .btn-primary:hover {
      background: #323236;
    }
    .btn-secondary {
      background: #ffffff;
      color: #1d1d1f;
      border-color: rgba(0, 0, 0, 0.14);
    }
    .btn-secondary:hover {
      background: #f5f5f7;
    }
    .btn-deny {
      margin-top: 14px;
      background: transparent;
      color: #6e6e73;
      font-size: 12.5px;
      font-weight: 500;
      padding: 8px 12px;
    }
    .btn-deny:hover {
      color: #c9342b;
      background: rgba(201, 52, 43, 0.05);
    }
    .divider {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 18px 0 0;
      color: #86868b;
      font-size: 11.5px;
    }
    .divider::before,
    .divider::after {
      content: "";
      flex: 1;
      height: 1px;
      background: rgba(0, 0, 0, 0.08);
    }
    .footer-note {
      margin-top: 16px;
      font-size: 11.5px;
      color: #86868b;
      text-align: center;
    }
    .footer-note a {
      color: #515154;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    @media (max-width: 480px) {
      .card {
        padding: 24px 18px;
        border-radius: 18px;
      }
      .mode-grid {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <main class="card" role="main">
    <div class="brand-row">
      <div class="brand-pill">
        <span class="brand-dot" aria-hidden="true"></span>
        <span>Apple Price Atlas</span>
      </div>
      <span class="protocol-badge">OAuth 2.1 · PKCE</span>
    </div>
    ${innerBodyHtml}
  </main>
  <footer class="footer-note">
    <a href="/?view=developers">開発者コンソール（キー管理・利用申請）</a> · apple.azarin.me
  </footer>
</body>
</html>`;
}

export function renderOAuthErrorHtml({ title = '認可リクエストエラー', message, detail = '', showConsoleLink = true }) {
  const body = `
    <h1>${escapeHtml(title)}</h1>
    <p class="lead">${escapeHtml(message)}</p>
    ${
      detail
        ? `<div class="client-box"><span class="mono">${escapeHtml(detail)}</span></div>`
        : ''
    }
    ${
      showConsoleLink
        ? `<div class="section">
             <a href="/?view=developers" class="btn btn-secondary">開発者コンソールを開く</a>
           </div>`
        : ''
    }
  `;
  return renderBaseOAuthLayout(title, body);
}

export function renderOAuthAuthorizeHtml({
  reqId,
  clientName,
  clientId,
  redirectUri,
  scope = 'mcp',
  errorMessage = '',
}) {
  let redirectHost = redirectUri;
  try {
    redirectHost = new URL(redirectUri).origin;
  } catch {
    /* keep raw */
  }

  const body = `
    <h1>MCP アクセス認可リクエスト</h1>
    <p class="lead">
      <strong>${escapeHtml(clientName)}</strong> が Apple Price Atlas リモート MCP サーバー（全6ツール）への接続許可を求めています。
    </p>

    <div class="client-box">
      <div><strong>クライアント:</strong> ${escapeHtml(clientName)}</div>
      <div class="client-meta">
        <span>ID: <span class="mono">${escapeHtml(clientId)}</span></span>
        <span>送信先: <span class="mono">${escapeHtml(redirectHost)}</span></span>
        <span>権限: <span class="mono">${escapeHtml(scope || 'mcp')}</span></span>
      </div>
    </div>

    ${errorMessage ? `<div class="alert-error" role="alert">${escapeHtml(errorMessage)}</div>` : ''}

    <section class="section" aria-labelledby="method-access">
      <h2 id="method-access" class="section-title">方法1：Cloudflare Access でワンクリック認可（推奨）</h2>
      <p class="section-desc">
        承認済みメンバーのメールアドレスで認証し、OAuth連携キーを自動設定します。連携後も開発者コンソールから出力切替・失効が可能です。
      </p>
      <form method="GET" action="/api/portal/oauth-approve">
        <input type="hidden" name="req_id" value="${escapeHtml(reqId)}" />
        <div class="mode-grid" role="radiogroup" aria-label="リンク出力モード選択">
          <label class="mode-option">
            <input type="radio" name="link_mode" value="default" checked />
            <span class="mode-card">
              <span class="mode-name">標準出力（default）</span>
              <span class="mode-caption">運営者計測リンク変換済みのEC URLを返却</span>
            </span>
          </label>
          <label class="mode-option">
            <input type="radio" name="link_mode" value="direct" />
            <span class="mode-card">
              <span class="mode-name">直リンク（direct）</span>
              <span class="mode-caption">ラッパー除去済みの正規化直リンクを返却</span>
            </span>
          </label>
        </div>
        <button type="submit" class="btn btn-primary">
          Cloudflare Access で認可する
        </button>
      </form>
    </section>

    <div class="divider">または</div>

    <section class="section" style="border-top: none; padding-top: 14px; margin-top: 0;" aria-labelledby="method-apikey">
      <h2 id="method-apikey" class="section-title">方法2：発行済み API キー（apa_live_...）で認可</h2>
      <p class="section-desc">
        すでに開発者コンソールで発行した API キーをお持ちの場合は、そのまま貼り付けて連携できます。
      </p>
      <form method="POST" action="/api/oauth/authorize">
        <input type="hidden" name="req_id" value="${escapeHtml(reqId)}" />
        <input type="hidden" name="action" value="approve" />
        <input
          type="password"
          name="api_key"
          required
          autocomplete="off"
          spellcheck="false"
          placeholder="apa_live_..."
          class="input mono"
          aria-label="発行済みAPIキー"
        />
        <button type="submit" class="btn btn-secondary">
          APIキーで認可する
        </button>
      </form>

      <form method="POST" action="/api/oauth/authorize">
        <input type="hidden" name="req_id" value="${escapeHtml(reqId)}" />
        <input type="hidden" name="action" value="deny" />
        <button type="submit" class="btn btn-deny">
          拒否してキャンセル
        </button>
      </form>
    </section>
  `;

  return renderBaseOAuthLayout('MCP アクセス認可', body);
}

/* ============================================================================
 * 7. クライアント認証 & 認可コード発行ヘルパー
 * ============================================================================ */

function parseBasicCredentials(request) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!/^Basic\s+/i.test(authHeader)) return null;
  const b64 = authHeader.replace(/^Basic\s+/i, '').trim();
  if (!b64) return null;
  try {
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
    );
    const colonIdx = decoded.indexOf(':');
    if (colonIdx < 0) return null;
    const rawId = decoded.slice(0, colonIdx);
    const rawSecret = decoded.slice(colonIdx + 1);
    const decodeFormComp = (s) => {
      try {
        return decodeURIComponent(s.replace(/\+/g, '%20'));
      } catch {
        return s;
      }
    };
    return {
      clientId: decodeFormComp(rawId),
      clientSecret: decodeFormComp(rawSecret),
    };
  } catch {
    return null;
  }
}

async function verifyOAuthClientCredentials(request, bodyParams, db, { requireClientId = true } = {}) {
  const basic = parseBasicCredentials(request);
  const bodyClientId = typeof bodyParams?.client_id === 'string' ? bodyParams.client_id.trim() : '';
  const bodyClientSecret =
    typeof bodyParams?.client_secret === 'string' ? bodyParams.client_secret : '';

  if (basic && bodyClientId && basic.clientId !== bodyClientId) {
    return {
      ok: false,
      status: 401,
      error: 'invalid_client',
      errorDescription: 'client_id in Authorization header does not match request body.',
    };
  }

  const clientId = basic?.clientId || bodyClientId;
  if (!clientId) {
    if (!requireClientId) {
      return { ok: true, client: null };
    }
    return {
      ok: false,
      status: 400,
      error: 'invalid_request',
      errorDescription: 'client_id is required.',
    };
  }

  const client = await db
    .prepare(
      `SELECT client_id, client_secret_hash, client_name, redirect_uris_json, token_endpoint_auth_method
       FROM oauth_clients
       WHERE client_id = ?1
       LIMIT 1`,
    )
    .bind(clientId)
    .first();

  if (!client) {
    return {
      ok: false,
      status: 401,
      error: 'invalid_client',
      errorDescription: 'Unknown client_id.',
    };
  }

  if (client.token_endpoint_auth_method !== 'none' || client.client_secret_hash) {
    const providedSecret = basic ? basic.clientSecret : bodyClientSecret;
    if (!providedSecret || !client.client_secret_hash) {
      return {
        ok: false,
        status: 401,
        error: 'invalid_client',
        errorDescription: 'Client secret authentication required.',
      };
    }
    const providedHash = await sha256Hex(providedSecret);
    if (!timingSafeEqualStr(providedHash, client.client_secret_hash)) {
      return {
        ok: false,
        status: 401,
        error: 'invalid_client',
        errorDescription: 'Invalid client_secret.',
      };
    }
  }

  return { ok: true, client };
}

async function issueAuthorizationCodeAndBuildRedirect(db, authReq, apiKeyId) {
  const rawCode = `apa_code_${randomHex(24)}`;
  const codeHash = await sha256Hex(rawCode);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = nowMs + OAUTH_AUTH_CODE_TTL_MS;

  await db
    .prepare(
      `INSERT INTO oauth_codes (
         code_hash, client_id, api_key_id, redirect_uri, scope,
         code_challenge, code_challenge_method, expires_at, used_at, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9)`,
    )
    .bind(
      codeHash,
      authReq.client_id,
      apiKeyId,
      authReq.redirect_uri,
      authReq.scope || 'mcp',
      authReq.code_challenge,
      authReq.code_challenge_method,
      expiresAt,
      nowIso,
    )
    .run();

  const target = new URL(authReq.redirect_uri);
  target.searchParams.set('code', rawCode);
  if (authReq.state !== null && authReq.state !== undefined) {
    target.searchParams.set('state', String(authReq.state));
  }
  return target.toString();
}

function buildErrorRedirectUrl(redirectUri, error, errorDescription, state) {
  const target = new URL(redirectUri);
  target.searchParams.set('error', error);
  if (errorDescription) {
    target.searchParams.set('error_description', errorDescription);
  }
  if (state !== null && state !== undefined) {
    target.searchParams.set('state', String(state));
  }
  return target.toString();
}

function normalizeScope(rawScope) {
  const trimmed = String(rawScope ?? '').trim();
  if (!trimmed) return { ok: true, scope: 'mcp' };
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const allowed = new Set(['mcp', 'openid', 'offline_access']);
  for (const tok of tokens) {
    if (!allowed.has(tok)) {
      return { ok: false, error: `Unsupported scope: ${tok}` };
    }
  }
  return { ok: true, scope: 'mcp' };
}

/* ============================================================================
 * 8. エンドポイントハンドラ本体
 * ============================================================================ */

/**
 * POST /api/oauth/register (RFC 7591 Dynamic Client Registration)
 */
export async function handleOAuthRegister(context) {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return oauthJsonResponse(
      { error: 'server_error', error_description: 'Database binding (DB) is not configured.' },
      503,
    );
  }
  await ensurePlatformSchema(db);

  let body;
  try {
    body = await request.json();
  } catch {
    return oauthJsonResponse(
      { error: 'invalid_client_metadata', error_description: 'Request body must be valid JSON.' },
      400,
    );
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return oauthJsonResponse(
      { error: 'invalid_client_metadata', error_description: 'Client metadata must be a JSON object.' },
      400,
    );
  }

  const rawRedirectUris = body.redirect_uris;
  if (!Array.isArray(rawRedirectUris) || rawRedirectUris.length === 0 || rawRedirectUris.length > 25) {
    return oauthJsonResponse(
      {
        error: 'invalid_redirect_uri',
        error_description: 'redirect_uris must be a non-empty array of valid redirect URLs.',
      },
      400,
    );
  }

  const validatedUris = [];
  for (const rawUri of rawRedirectUris) {
    const check = validateRegistrableRedirectUri(rawUri, { allowGoogleTailWildcard: true });
    if (!check.ok) {
      return oauthJsonResponse(
        { error: 'invalid_redirect_uri', error_description: check.error },
        400,
      );
    }
    if (!validatedUris.includes(check.uri)) {
      validatedUris.push(check.uri);
    }
  }

  const rawClientName = typeof body.client_name === 'string' ? body.client_name.trim() : '';
  const clientName = (rawClientName || 'MCP Client').slice(0, 120);

  const authMethod =
    typeof body.token_endpoint_auth_method === 'string' && body.token_endpoint_auth_method.trim()
      ? body.token_endpoint_auth_method.trim()
      : 'none';

  if (!SUPPORTED_TOKEN_AUTH_METHODS.includes(authMethod)) {
    return oauthJsonResponse(
      {
        error: 'invalid_client_metadata',
        error_description: `Unsupported token_endpoint_auth_method '${authMethod}'. Supported: none, client_secret_post, client_secret_basic.`,
      },
      400,
    );
  }

  if (body.grant_types !== undefined) {
    if (!Array.isArray(body.grant_types) || body.grant_types.length === 0) {
      return oauthJsonResponse(
        { error: 'invalid_client_metadata', error_description: 'grant_types must be a non-empty array.' },
        400,
      );
    }
    const supportedGrants = new Set(['authorization_code', 'refresh_token']);
    if (!body.grant_types.every((g) => typeof g === 'string' && supportedGrants.has(g))) {
      return oauthJsonResponse(
        {
          error: 'invalid_client_metadata',
          error_description: 'Unsupported grant_type requested. Supported: authorization_code, refresh_token.',
        },
        400,
      );
    }
  }

  if (body.response_types !== undefined) {
    if (
      !Array.isArray(body.response_types) ||
      !body.response_types.includes('code') ||
      body.response_types.some((r) => r !== 'code')
    ) {
      return oauthJsonResponse(
        {
          error: 'invalid_client_metadata',
          error_description: 'Only response_types ["code"] is supported.',
        },
        400,
      );
    }
  }

  const clientId = `apa_cid_${randomHex(16)}`;
  let clientSecret = null;
  let clientSecretHash = null;

  if (authMethod !== 'none') {
    clientSecret = `apa_csec_${randomHex(24)}`;
    clientSecretHash = await sha256Hex(clientSecret);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  await db
    .prepare(
      `INSERT INTO oauth_clients (
         client_id, client_secret_hash, client_name, redirect_uris_json,
         token_endpoint_auth_method, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
    .bind(
      clientId,
      clientSecretHash,
      clientName,
      JSON.stringify(validatedUris),
      authMethod,
      nowIso,
    )
    .run();

  scheduleOAuthCleanup(context, db);

  const responsePayload = {
    client_id: clientId,
    ...(clientSecret
      ? {
          client_secret: clientSecret,
          client_secret_expires_at: 0,
        }
      : {}),
    client_id_issued_at: Math.floor(nowMs / 1000),
    client_name: clientName,
    redirect_uris: validatedUris,
    token_endpoint_auth_method: authMethod,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    scope: 'mcp',
  };

  return oauthJsonResponse(responsePayload, 201);
}

/**
 * GET /api/oauth/authorize (認可画面表示)
 */
export async function handleOAuthAuthorizeGet(context) {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'サーバー設定エラー',
        message: 'Cloudflare D1 データベースバインディング（DB）が設定されていません。',
      }),
      503,
    );
  }
  await ensurePlatformSchema(db);

  const url = new URL(request.url);
  const clientId = (url.searchParams.get('client_id') || '').trim();
  const redirectUri = (url.searchParams.get('redirect_uri') || '').trim();
  const responseType = (url.searchParams.get('response_type') || '').trim();
  const codeChallenge = (url.searchParams.get('code_challenge') || '').trim();
  const codeChallengeMethod = (url.searchParams.get('code_challenge_method') || '').trim();
  const hasState = url.searchParams.has('state');
  const state = hasState ? String(url.searchParams.get('state') ?? '') : null;
  const rawScope = url.searchParams.get('scope') || '';

  if (!clientId) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'クライアントID未指定',
        message: '認可リクエストに client_id パラメータが含まれていません。',
      }),
      400,
    );
  }

  const client = await db
    .prepare(
      'SELECT client_id, client_name, redirect_uris_json FROM oauth_clients WHERE client_id = ?1 LIMIT 1',
    )
    .bind(clientId)
    .first();

  if (!client) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: '未登録のクライアント',
        message:
          '指定された client_id は登録されていません。クライアント側から動的クライアント登録（/api/oauth/register）を再実行してください。',
        detail: `client_id: ${clientId}`,
      }),
      400,
    );
  }

  let registeredUris = [];
  try {
    registeredUris = JSON.parse(client.redirect_uris_json || '[]');
  } catch {
    registeredUris = [];
  }

  // オープンリダイレクト防止: redirect_uri が未指定または登録リスト不一致の場合は絶対にリダイレクトせずエラーHTMLを表示
  if (!redirectUri || !isRedirectUriAllowedForClient(redirectUri, registeredUris)) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'リダイレクトURI不一致',
        message:
          '指定された redirect_uri がクライアント登録情報と一致しないため、セキュリティ保護により処理を中断しました（リダイレクトは行われません）。',
        detail: redirectUri ? `redirect_uri: ${redirectUri}` : 'redirect_uri: (missing)',
      }),
      400,
    );
  }

  if (responseType !== 'code') {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: '非対応の response_type',
        message: 'OAuth 2.1 Authorization Code フローでは response_type=code の指定が必須です。',
      }),
      400,
    );
  }

  if (codeChallengeMethod !== 'S256' || !PKCE_CODE_CHALLENGE_RE.test(codeChallenge)) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'PKCE (S256) パラメータ不正',
        message:
          'OAuth 2.1 セキュリティ要件により、有効な code_challenge および code_challenge_method=S256 の指定が必須です。',
      }),
      400,
    );
  }

  if (state !== null && state.length > 2048) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'state パラメータ不正',
        message: 'state パラメータが長すぎます（2048文字以内）。',
      }),
      400,
    );
  }

  const scopeCheck = normalizeScope(rawScope);
  if (!scopeCheck.ok) {
    return oauthRedirectResponse(
      buildErrorRedirectUrl(redirectUri, 'invalid_scope', scopeCheck.error, state),
    );
  }

  const reqId = `apa_req_${randomHex(16)}`;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = nowMs + OAUTH_AUTH_REQUEST_TTL_MS;

  await db
    .prepare(
      `INSERT INTO oauth_auth_requests (
         id, client_id, redirect_uri, state, scope,
         code_challenge, code_challenge_method, expires_at, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
    .bind(
      reqId,
      client.client_id,
      redirectUri,
      state,
      scopeCheck.scope,
      codeChallenge,
      'S256',
      expiresAt,
      nowIso,
    )
    .run();

  scheduleOAuthCleanup(context, db);

  return oauthHtmlResponse(
    renderOAuthAuthorizeHtml({
      reqId,
      clientName: client.client_name,
      clientId: client.client_id,
      redirectUri,
      scope: scopeCheck.scope,
    }),
    200,
  );
}

/**
 * POST /api/oauth/authorize (方法2: 既存 apa_live_... APIキーによる認可 または 拒否)
 */
export async function handleOAuthAuthorizePost(context) {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'サーバー設定エラー',
        message: 'Cloudflare D1 データベースバインディング（DB）が設定されていません。',
      }),
      503,
    );
  }
  await ensurePlatformSchema(db);

  let body;
  try {
    body = await parseOAuthRequestBody(request);
  } catch {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'リクエスト形式エラー',
        message: 'フォームデータの読み取りに失敗しました。',
      }),
      400,
    );
  }

  const reqId = String(body?.req_id ?? '').trim();
  const action = String(body?.action ?? 'approve').trim().toLowerCase();
  const rawApiKey = String(body?.api_key ?? '').trim();

  if (!reqId) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'セッションID未指定',
        message: '認可リクエストID（req_id）が見つかりません。クライアントから再度接続を開始してください。',
      }),
      400,
    );
  }

  const authReq = await db
    .prepare(
      `SELECT r.id, r.client_id, r.redirect_uri, r.state, r.scope,
              r.code_challenge, r.code_challenge_method, r.expires_at,
              c.client_name
       FROM oauth_auth_requests r
       JOIN oauth_clients c ON c.client_id = r.client_id
       WHERE r.id = ?1
       LIMIT 1`,
    )
    .bind(reqId)
    .first();

  if (!authReq || Number(authReq.expires_at) <= Date.now()) {
    if (authReq) {
      await db.prepare('DELETE FROM oauth_auth_requests WHERE id = ?1').bind(reqId).run();
    }
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: '認可セッション期限切れ',
        message:
          '認可画面の有効期限（10分）が切れているか、すでに処理済みです。接続元アプリからもう一度やり直してください。',
      }),
      400,
    );
  }

  if (action === 'deny') {
    await db.prepare('DELETE FROM oauth_auth_requests WHERE id = ?1').bind(reqId).run();
    return oauthRedirectResponse(
      buildErrorRedirectUrl(
        authReq.redirect_uri,
        'access_denied',
        'The resource owner denied the authorization request.',
        authReq.state,
      ),
    );
  }

  if (!rawApiKey.startsWith('apa_live_')) {
    return oauthHtmlResponse(
      renderOAuthAuthorizeHtml({
        reqId: authReq.id,
        clientName: authReq.client_name,
        clientId: authReq.client_id,
        redirectUri: authReq.redirect_uri,
        scope: authReq.scope || 'mcp',
        errorMessage: '有効な発行済みAPIキー（apa_live_... で始まる文字列）を入力してください。',
      }),
      400,
    );
  }

  const ownerEmail = await bootstrapOwnerInDb(db, env);
  const keyHash = await sha256Hex(rawApiKey);

  const keyRow = await db
    .prepare(
      `SELECT k.id, k.user_email, k.revoked_at, u.role AS user_role
       FROM api_keys k
       LEFT JOIN allowed_users u ON u.email = k.user_email
       WHERE k.key_hash = ?1
       LIMIT 1`,
    )
    .bind(keyHash)
    .first();

  const isOwner = Boolean(ownerEmail && keyRow?.user_email === ownerEmail) || keyRow?.user_role === 'owner';
  const effectiveRole = isOwner ? 'owner' : keyRow?.user_role;

  if (!keyRow || keyRow.revoked_at || !effectiveRole || !VALID_ROLES.includes(effectiveRole)) {
    return oauthHtmlResponse(
      renderOAuthAuthorizeHtml({
        reqId: authReq.id,
        clientName: authReq.client_name,
        clientId: authReq.client_id,
        redirectUri: authReq.redirect_uri,
        scope: authReq.scope || 'mcp',
        errorMessage:
          '入力されたAPIキーが無効・失効済み、またはメンバー権限が無効化されています。開発者コンソールで有効なキーを確認してください。',
      }),
      400,
    );
  }

  const delRes = await db
    .prepare('DELETE FROM oauth_auth_requests WHERE id = ?1')
    .bind(reqId)
    .run();

  if (Number(delRes?.meta?.changes ?? 0) === 0) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: '処理済みの認可リクエスト',
        message: 'この認可セッションはすでに使用されています。接続元アプリから再度お試しください。',
      }),
      400,
    );
  }

  const redirectLocation = await issueAuthorizationCodeAndBuildRedirect(db, authReq, keyRow.id);
  scheduleOAuthCleanup(context, db);
  return oauthRedirectResponse(redirectLocation);
}

/**
 * GET /api/portal/oauth-approve (方法1: Cloudflare Access 保護下のワンクリック承認)
 */
export async function handlePortalOAuthApproveGet(context) {
  const { request, env } = context;
  const auth = await authenticatePortalRequest(request, env);
  if (!auth.ok) {
    const title = auth.status === 403 ? 'APIメンバー未登録' : 'ログイン認証エラー';
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title,
        message: auth.error || 'Cloudflare Access によるメンバー認証に失敗しました。',
        detail: auth.email ? `ログイン中アカウント: ${auth.email}` : '',
      }),
      auth.status || 401,
    );
  }

  const db = env.DB;
  await ensurePlatformSchema(db);

  const url = new URL(request.url);
  const reqId = (url.searchParams.get('req_id') || '').trim();
  const rawLinkMode = (url.searchParams.get('link_mode') || 'default').trim().toLowerCase();
  const linkMode =
    rawLinkMode === 'raw' || rawLinkMode === 'direct'
      ? 'direct'
      : VALID_LINK_MODES.includes(rawLinkMode)
        ? rawLinkMode
        : 'default';

  if (!reqId) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: 'セッションID未指定',
        message: '認可リクエストID（req_id）が指定されていません。接続元アプリから再度開始してください。',
      }),
      400,
    );
  }

  const authReq = await db
    .prepare(
      `SELECT r.id, r.client_id, r.redirect_uri, r.state, r.scope,
              r.code_challenge, r.code_challenge_method, r.expires_at,
              c.client_name
       FROM oauth_auth_requests r
       JOIN oauth_clients c ON c.client_id = r.client_id
       WHERE r.id = ?1
       LIMIT 1`,
    )
    .bind(reqId)
    .first();

  if (!authReq || Number(authReq.expires_at) <= Date.now()) {
    if (authReq) {
      await db.prepare('DELETE FROM oauth_auth_requests WHERE id = ?1').bind(reqId).run();
    }
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: '認可セッション期限切れ',
        message:
          '認可リクエストが見つからないか、有効期限（10分）が切れています。接続元アプリからもう一度やり直してください。',
      }),
      400,
    );
  }

  const { user } = auth;
  const oauthKeyName = `OAuth: ${authReq.client_name}`.slice(0, 80);

  // 同一 user_email に name = 'OAuth: ' + client_name の有効な api_keys があれば再利用（link_mode を更新）
  const existingKey = await db
    .prepare(
      `SELECT id, link_mode
       FROM api_keys
       WHERE user_email = ?1 AND name = ?2 AND revoked_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .bind(user.email, oauthKeyName)
    .first();

  let targetApiKeyId = '';

  if (existingKey) {
    targetApiKeyId = existingKey.id;
    if (existingKey.link_mode !== linkMode) {
      await db
        .prepare('UPDATE api_keys SET link_mode = ?1 WHERE id = ?2')
        .bind(linkMode, targetApiKeyId)
        .run();
    }
  } else {
    const maxKeys = ROLE_MAX_ACTIVE_KEYS[user.role];
    if (maxKeys != null) {
      const cntRow = await db
        .prepare('SELECT COUNT(*) AS cnt FROM api_keys WHERE user_email = ?1 AND revoked_at IS NULL')
        .bind(user.email)
        .first();
      const activeCount = Number(cntRow?.cnt ?? 0);
      if (activeCount >= maxKeys) {
        return oauthHtmlResponse(
          renderOAuthErrorHtml({
            title: '有効APIキー数の上限に達しています',
            message: `現在有効なAPIキーが上限（最大${maxKeys}個）に達しているため、新規OAuth連携キーを作成できません。開発者コンソールで不要なキーを失効させるか、方法2（既存APIキー入力）をご利用ください。`,
            detail: `アカウント: ${user.email} (${activeCount} / ${maxKeys} keys)`,
          }),
          400,
        );
      }
    }
  }

  // セッションを使用済みにする（二重送信防止のため削除成功を確認してからキー作成・コード発行）
  const delRes = await db
    .prepare('DELETE FROM oauth_auth_requests WHERE id = ?1')
    .bind(reqId)
    .run();

  if (Number(delRes?.meta?.changes ?? 0) === 0) {
    return oauthHtmlResponse(
      renderOAuthErrorHtml({
        title: '処理済みの認可リクエスト',
        message: 'この認可セッションはすでに使用されています。接続元アプリから再度お試しください。',
      }),
      400,
    );
  }

  if (!targetApiKeyId) {
    const randHex = randomHex(24);
    const keyPrefix = `oauth_${randHex.slice(0, 8)}...`;
    const keyHash = await sha256Hex(`apa_oauth_internal_${randHex}`);
    const newKeyId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO api_keys (
           id, user_email, name, key_prefix, key_hash, link_mode,
           request_count, last_used_at, revoked_at, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, NULL, NULL, ?7)`,
      )
      .bind(newKeyId, user.email, oauthKeyName, keyPrefix, keyHash, linkMode, nowIso)
      .run();

    targetApiKeyId = newKeyId;
  }

  const redirectLocation = await issueAuthorizationCodeAndBuildRedirect(
    db,
    authReq,
    targetApiKeyId,
  );
  scheduleOAuthCleanup(context, db);
  return oauthRedirectResponse(redirectLocation);
}

/**
 * POST /api/oauth/token (トークン発行・PKCE S256検証・リフレッシュトークンローテーション)
 */
export async function handleOAuthToken(context) {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return oauthJsonResponse(
      { error: 'server_error', error_description: 'Database binding (DB) is not configured.' },
      503,
    );
  }
  await ensurePlatformSchema(db);

  let body;
  try {
    body = await parseOAuthRequestBody(request);
  } catch {
    return oauthJsonResponse(
      { error: 'invalid_request', error_description: 'Malformed token request body.' },
      400,
    );
  }

  const grantType = String(body?.grant_type ?? '').trim();

  if (grantType === 'authorization_code') {
    const clientAuth = await verifyOAuthClientCredentials(request, body, db, {
      requireClientId: true,
    });
    if (!clientAuth.ok) {
      return oauthJsonResponse(
        { error: clientAuth.error, error_description: clientAuth.errorDescription },
        clientAuth.status,
      );
    }
    const { client } = clientAuth;

    const rawCode = String(body?.code ?? '').trim();
    const codeVerifier = String(body?.code_verifier ?? '').trim();
    const redirectUri = String(body?.redirect_uri ?? '').trim();

    if (!rawCode || !codeVerifier) {
      return oauthJsonResponse(
        {
          error: 'invalid_request',
          error_description: 'code and code_verifier are required for authorization_code grant.',
        },
        400,
      );
    }

    if (!PKCE_CODE_VERIFIER_RE.test(codeVerifier)) {
      return oauthJsonResponse(
        {
          error: 'invalid_grant',
          error_description: 'Invalid PKCE code_verifier format.',
        },
        400,
      );
    }

    const codeHash = await sha256Hex(rawCode);
    const codeRow = await db
      .prepare(
        `SELECT code_hash, client_id, api_key_id, redirect_uri, scope,
                code_challenge, code_challenge_method, expires_at, used_at
         FROM oauth_codes
         WHERE code_hash = ?1
         LIMIT 1`,
      )
      .bind(codeHash)
      .first();

    if (!codeRow) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Invalid authorization code.' },
        400,
      );
    }

    if (codeRow.used_at) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Authorization code has already been used.' },
        400,
      );
    }

    if (Number(codeRow.expires_at) <= Date.now()) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Authorization code has expired.' },
        400,
      );
    }

    if (codeRow.client_id !== client.client_id) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Authorization code was not issued to this client.' },
        400,
      );
    }

    if (!redirectUri || redirectUri !== codeRow.redirect_uri) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'redirect_uri does not match the authorization request.' },
        400,
      );
    }

    if (codeRow.code_challenge_method !== 'S256') {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Unsupported PKCE code_challenge_method.' },
        400,
      );
    }

    const expectedChallenge = await computePkceS256Challenge(codeVerifier);
    if (!timingSafeEqualStr(expectedChallenge, codeRow.code_challenge)) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'PKCE code_verifier verification failed.' },
        400,
      );
    }

    // 1回使用した認可コードは即座かつアトミックに使用済みにする
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const markUsedRes = await db
      .prepare('UPDATE oauth_codes SET used_at = ?1 WHERE code_hash = ?2 AND used_at IS NULL')
      .bind(nowIso, codeHash)
      .run();

    if (Number(markUsedRes?.meta?.changes ?? 0) !== 1) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Authorization code has already been consumed.' },
        400,
      );
    }

    // 紐づく api_keys が未失効かつメンバーが有効であることを確認
    const ownerEmail = await bootstrapOwnerInDb(db, env);
    const keyRow = await db
      .prepare(
        `SELECT k.id, k.user_email, k.revoked_at, u.role AS user_role
         FROM api_keys k
         LEFT JOIN allowed_users u ON u.email = k.user_email
         WHERE k.id = ?1
         LIMIT 1`,
      )
      .bind(codeRow.api_key_id)
      .first();

    const isOwner =
      Boolean(ownerEmail && keyRow?.user_email === ownerEmail) || keyRow?.user_role === 'owner';
    const effectiveRole = isOwner ? 'owner' : keyRow?.user_role;

    if (!keyRow || keyRow.revoked_at || !effectiveRole || !VALID_ROLES.includes(effectiveRole)) {
      return oauthJsonResponse(
        {
          error: 'invalid_grant',
          error_description: 'The underlying API key or member account has been revoked.',
        },
        400,
      );
    }

    const accessToken = `apa_oat_${randomHex(24)}`;
    const refreshToken = `apa_ort_${randomHex(24)}`;
    const accessTokenHash = await sha256Hex(accessToken);
    const refreshTokenHash = await sha256Hex(refreshToken);
    const tokenId = crypto.randomUUID();
    const scope = codeRow.scope || 'mcp';

    await db
      .prepare(
        `INSERT INTO oauth_tokens (
           id, access_token_hash, refresh_token_hash, client_id, api_key_id,
           scope, access_expires_at, refresh_expires_at, revoked_at, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9)`,
      )
      .bind(
        tokenId,
        accessTokenHash,
        refreshTokenHash,
        client.client_id,
        keyRow.id,
        scope,
        nowMs + OAUTH_ACCESS_TOKEN_TTL_MS,
        nowMs + OAUTH_REFRESH_TOKEN_TTL_MS,
        nowIso,
      )
      .run();

    scheduleOAuthCleanup(context, db);

    return oauthJsonResponse({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: OAUTH_ACCESS_TOKEN_TTL_SEC,
      refresh_token: refreshToken,
      scope,
    });
  }

  if (grantType === 'refresh_token') {
    const clientAuth = await verifyOAuthClientCredentials(request, body, db, {
      requireClientId: false,
    });
    if (!clientAuth.ok) {
      return oauthJsonResponse(
        { error: clientAuth.error, error_description: clientAuth.errorDescription },
        clientAuth.status,
      );
    }

    const rawRefreshToken = String(body?.refresh_token ?? '').trim();
    if (!rawRefreshToken || !rawRefreshToken.startsWith('apa_ort_')) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Valid refresh_token is required.' },
        400,
      );
    }

    const refreshHash = await sha256Hex(rawRefreshToken);
    const tokenRow = await db
      .prepare(
        `SELECT t.id, t.client_id, t.api_key_id, t.scope, t.refresh_expires_at, t.revoked_at,
                c.client_secret_hash, c.token_endpoint_auth_method
         FROM oauth_tokens t
         LEFT JOIN oauth_clients c ON c.client_id = t.client_id
         WHERE t.refresh_token_hash = ?1
         LIMIT 1`,
      )
      .bind(refreshHash)
      .first();

    if (!tokenRow || tokenRow.revoked_at) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Refresh token is invalid or revoked.' },
        400,
      );
    }

    if (tokenRow.refresh_expires_at != null && Number(tokenRow.refresh_expires_at) <= Date.now()) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Refresh token has expired.' },
        400,
      );
    }

    if (clientAuth.client && clientAuth.client.client_id !== tokenRow.client_id) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Refresh token does not belong to this client.' },
        400,
      );
    }

    // 機密クライアント（client_secret 登録済み）の場合は client_secret 認証を必須とする
    if (
      (tokenRow.token_endpoint_auth_method && tokenRow.token_endpoint_auth_method !== 'none') ||
      tokenRow.client_secret_hash
    ) {
      if (!clientAuth.client) {
        return oauthJsonResponse(
          { error: 'invalid_client', error_description: 'Client authentication is required for this refresh token.' },
          401,
        );
      }
    }

    // 紐づく api_keys が未失効かつメンバーが有効であることを確認
    const ownerEmail = await bootstrapOwnerInDb(db, env);
    const keyRow = await db
      .prepare(
        `SELECT k.id, k.user_email, k.revoked_at, u.role AS user_role
         FROM api_keys k
         LEFT JOIN allowed_users u ON u.email = k.user_email
         WHERE k.id = ?1
         LIMIT 1`,
      )
      .bind(tokenRow.api_key_id)
      .first();

    const isOwner =
      Boolean(ownerEmail && keyRow?.user_email === ownerEmail) || keyRow?.user_role === 'owner';
    const effectiveRole = isOwner ? 'owner' : keyRow?.user_role;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (!keyRow || keyRow.revoked_at || !effectiveRole || !VALID_ROLES.includes(effectiveRole)) {
      await db
        .prepare('UPDATE oauth_tokens SET revoked_at = COALESCE(revoked_at, ?1) WHERE id = ?2')
        .bind(nowIso, tokenRow.id)
        .run();
      return oauthJsonResponse(
        {
          error: 'invalid_grant',
          error_description: 'The underlying API key or member account has been revoked.',
        },
        400,
      );
    }

    // 旧トークンをローテーション無効化（競合再利用防止）
    const rotateRes = await db
      .prepare('UPDATE oauth_tokens SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL')
      .bind(nowIso, tokenRow.id)
      .run();

    if (Number(rotateRes?.meta?.changes ?? 0) !== 1) {
      return oauthJsonResponse(
        { error: 'invalid_grant', error_description: 'Refresh token has already been rotated.' },
        400,
      );
    }

    const newAccessToken = `apa_oat_${randomHex(24)}`;
    const newRefreshToken = `apa_ort_${randomHex(24)}`;
    const newAccessHash = await sha256Hex(newAccessToken);
    const newRefreshHash = await sha256Hex(newRefreshToken);
    const newTokenId = crypto.randomUUID();
    const scope = tokenRow.scope || 'mcp';

    await db
      .prepare(
        `INSERT INTO oauth_tokens (
           id, access_token_hash, refresh_token_hash, client_id, api_key_id,
           scope, access_expires_at, refresh_expires_at, revoked_at, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9)`,
      )
      .bind(
        newTokenId,
        newAccessHash,
        newRefreshHash,
        tokenRow.client_id,
        keyRow.id,
        scope,
        nowMs + OAUTH_ACCESS_TOKEN_TTL_MS,
        nowMs + OAUTH_REFRESH_TOKEN_TTL_MS,
        nowIso,
      )
      .run();

    scheduleOAuthCleanup(context, db);

    return oauthJsonResponse({
      access_token: newAccessToken,
      token_type: 'Bearer',
      expires_in: OAUTH_ACCESS_TOKEN_TTL_SEC,
      refresh_token: newRefreshToken,
      scope,
    });
  }

  return oauthJsonResponse(
    {
      error: 'unsupported_grant_type',
      error_description: "Supported grant_types are 'authorization_code' and 'refresh_token'.",
    },
    400,
  );
}

/**
 * POST /api/oauth/revoke (RFC 7009 OAuth 2.0 Token Revocation)
 */
export async function handleOAuthRevoke(context) {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return oauthJsonResponse(
      { error: 'server_error', error_description: 'Database binding (DB) is not configured.' },
      503,
    );
  }
  await ensurePlatformSchema(db);

  let body;
  try {
    body = await parseOAuthRequestBody(request);
  } catch {
    return oauthJsonResponse(
      { error: 'invalid_request', error_description: 'Malformed revocation request body.' },
      400,
    );
  }

  const clientAuth = await verifyOAuthClientCredentials(request, body, db, {
    requireClientId: false,
  });
  if (!clientAuth.ok) {
    return oauthJsonResponse(
      { error: clientAuth.error, error_description: clientAuth.errorDescription },
      clientAuth.status,
    );
  }

  const rawToken = String(body?.token ?? '').trim();
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    const nowIso = new Date().toISOString();
    if (clientAuth.client) {
      await db
        .prepare(
          `UPDATE oauth_tokens
           SET revoked_at = COALESCE(revoked_at, ?1)
           WHERE (access_token_hash = ?2 OR refresh_token_hash = ?2)
             AND client_id = ?3`,
        )
        .bind(nowIso, tokenHash, clientAuth.client.client_id)
        .run();
    } else {
      await db
        .prepare(
          `UPDATE oauth_tokens
           SET revoked_at = COALESCE(revoked_at, ?1)
           WHERE access_token_hash = ?2 OR refresh_token_hash = ?2`,
        )
        .bind(nowIso, tokenHash)
        .run();
    }
  }

  scheduleOAuthCleanup(context, db);
  return oauthJsonResponse({ ok: true }, 200);
}

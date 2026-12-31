/**
 * Cloudflare Pages Global Middleware: functions/_middleware.js
 *
 * azarin.me 統合CMSの「全サイト一括メンテナンスモード」（https://azarin.me/api/site-status）と連動し、
 * globalMaintenance === true の間、HTMLページへのナビゲーションリクエストに対して
 * Apple ライクなモノトーンの 503 メンテナンス画面を返却する。
 *
 * 設計仕様:
 * 1. エッジキャッシュ＆フェイルオープン:
 *    - Isolate メモリキャッシュ + Cloudflare Cache API (caches.default) で 20秒間キャッシュ
 *    - 同一 Isolate 内の同時リクエストは inflightPromise で単一フェッチに集約
 *    - タイムアウト 1.5秒（1500ms）で中断し、通信エラー・非200・JSON不正時は通常通過（フェイルオープン）
 *    - autoEndAt が含まれ Date.now() >= Date.parse(autoEndAt) の場合は、キャッシュ残存中でも即座に解除扱い
 * 2. バイパス対象:
 *    - /api/*（公開REST API・管理ポータル・Webhook等のサーバー間/JSON通信）
 *    - 静的アセット（/assets/*, /cdn-cgi/*, *.js, *.css, *.png, *.json 等 ※ .html/.htm を除く）
 *    - GET / HEAD 以外、または Accept ヘッダーに text/html を含まないリクエスト
 * 3. 503 メンテナンス応答:
 *    - HTTP 503 Service Unavailable
 *    - Retry-After: 3600 / Cache-Control: no-store / X-Robots-Tag: noindex
 */

import { tryHandleOAuthWellKnownRequest } from '../scripts/lib/oauth.mjs';
import { isKnownWebRoutePathname, localizeNotFoundHtml } from '../scripts/lib/routes.mjs';

export const DEFAULT_SITE_STATUS_URL = 'https://azarin.me/api/site-status';
export const SITE_STATUS_CACHE_TTL_SECONDS = 20;
export const SITE_STATUS_FAIL_OPEN_TTL_MS = 10_000;
export const SITE_STATUS_FETCH_TIMEOUT_MS = 1_500;

const STATIC_ASSET_EXT_RE =
  /\.(?:js|mjs|cjs|css|map|json|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|txt|xml|webmanifest|pdf|mp4|webm|mp3|wav|zip)$/i;

const NON_DOCUMENT_DESTINATIONS = new Set([
  'script',
  'style',
  'image',
  'font',
  'manifest',
  'worker',
  'sharedworker',
  'serviceworker',
  'audio',
  'video',
  'track',
  'object',
  'embed',
  'empty',
]);

/** @type {{ url: string; data: any; expiresAt: number } | null} */
let memoryStatusCache = null;

/** @type {{ url: string; promise: Promise<any> } | null} */
let inflightStatusRequest = null;

/**
 * テスト用にメモリキャッシュをクリアするヘルパー
 */
export function __resetSiteStatusMemoryCacheForTests() {
  memoryStatusCache = null;
  inflightStatusRequest = null;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHttpUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
  } catch {
    /* ignore invalid URL */
  }
  return null;
}

/**
 * メンテナンス判定の対象（HTMLナビゲーションリクエスト）かどうかを判定する。
 * 静的アセットおよび /api/* はネットワーク処理を一切行わず即座にバイパスする。
 */
export function shouldCheckMaintenance(request) {
  const method = String(request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return false;
  }

  let pathname = '/';
  try {
    pathname = new URL(request.url).pathname || '/';
  } catch {
    return false;
  }

  // 1) /api/*, /assets/*, /cdn-cgi/* は無条件でバイパス
  if (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/assets' ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/cdn-cgi/')
  ) {
    return false;
  }

  // 2) 拡張子付きの静的ファイル（*.js, *.css, *.png, *.json 等）をバイパス（※ .html / .htm は対象に含める）
  if (STATIC_ASSET_EXT_RE.test(pathname)) {
    return false;
  }
  const lastSegment = pathname.split('/').pop() || '';
  if (lastSegment.includes('.') && !/\.html?$/i.test(lastSegment)) {
    return false;
  }

  // 3) サブリソース読み込み（Sec-Fetch-Dest が script/image/empty 等）をバイパス
  const secFetchDest = (request.headers.get('Sec-Fetch-Dest') || '').trim().toLowerCase();
  if (secFetchDest && NON_DOCUMENT_DESTINATIONS.has(secFetchDest)) {
    return false;
  }

  // 4) HTMLページへのナビゲーションリクエスト（Accept: text/html）のみ対象
  const accept = (request.headers.get('Accept') || '').toLowerCase();
  if (!accept.includes('text/html')) {
    return false;
  }

  return true;
}

/**
 * site-status ペイロードから現在グローバルメンテナンスが有効かを判定する。
 * autoEndAt が過去時刻（Date.now() >= Date.parse(autoEndAt)）ならキャッシュ残存中でも即解除とみなす。
 */
export function isGlobalMaintenanceActive(statusData, nowMs = Date.now()) {
  if (!statusData || typeof statusData !== 'object') {
    return false;
  }
  if (statusData.globalMaintenance !== true) {
    return false;
  }

  const rawAutoEnd = statusData.autoEndAt;
  if (typeof rawAutoEnd === 'string' && rawAutoEnd.trim() !== '') {
    const autoEndMs = Date.parse(rawAutoEnd.trim());
    if (!Number.isNaN(autoEndMs) && nowMs >= autoEndMs) {
      return false;
    }
  } else if (typeof rawAutoEnd === 'number' && Number.isFinite(rawAutoEnd)) {
    if (nowMs >= rawAutoEnd) {
      return false;
    }
  }

  return true;
}

function getEdgeCache() {
  try {
    if (typeof caches !== 'undefined' && caches && caches.default) {
      return caches.default;
    }
  } catch {
    /* ignore in unsupported runtimes */
  }
  return null;
}

function buildEdgeCacheKey(statusUrl) {
  return new Request(
    `https://cache.apple.azarin.me/__internal/site-status?src=${encodeURIComponent(statusUrl)}`,
    { method: 'GET' },
  );
}

/**
 * azarin.me/api/site-status を 2層キャッシュ（メモリ + Cloudflare Cache API）＆ 1.5秒タイムアウトで取得する。
 * 失敗時は null を返し、呼び出し側で通常通過（フェイルオープン）させる。
 */
export async function fetchSiteStatus(context) {
  const statusUrl =
    String(context?.env?.SITE_STATUS_URL || DEFAULT_SITE_STATUS_URL).trim() ||
    DEFAULT_SITE_STATUS_URL;
  const now = Date.now();

  // L1: Isolate メモリキャッシュ確認
  if (memoryStatusCache && memoryStatusCache.url === statusUrl && now < memoryStatusCache.expiresAt) {
    return memoryStatusCache.data;
  }

  // 同一 Isolate 内で進行中のリクエストがあれば相乗りする
  if (inflightStatusRequest && inflightStatusRequest.url === statusUrl) {
    return inflightStatusRequest.promise;
  }

  const taskPromise = (async () => {
    const edgeCache = getEdgeCache();
    const cacheKey = edgeCache ? buildEdgeCacheKey(statusUrl) : null;

    // L2: Cloudflare Cache API 確認
    if (edgeCache && cacheKey) {
      try {
        const cachedRes = await edgeCache.match(cacheKey);
        if (cachedRes && cachedRes.ok) {
          const wrapper = await cachedRes.json();
          const data = wrapper && typeof wrapper === 'object' && 'data' in wrapper ? wrapper.data : wrapper;
          const cachedAt = Number(wrapper?.cachedAt) || now;
          const remainingMs = Math.max(
            2_000,
            Math.min(
              SITE_STATUS_CACHE_TTL_SECONDS * 1_000,
              SITE_STATUS_CACHE_TTL_SECONDS * 1_000 - (Date.now() - cachedAt),
            ),
          );
          memoryStatusCache = {
            url: statusUrl,
            data,
            expiresAt: Date.now() + remainingMs,
          };
          return data;
        }
      } catch {
        /* Cache API 読み取り失敗時はそのままオリジンフェッチへフォールバック */
      }
    }

    // Origin Fetch（タイムアウト 1.5秒・フェイルオープン）
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), SITE_STATUS_FETCH_TIMEOUT_MS);

    try {
      const res = await fetch(statusUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ApplePriceAtlas-MaintenanceMiddleware/1.0 (+https://apple.azarin.me)',
        },
        cf: {
          cacheTtl: SITE_STATUS_CACHE_TTL_SECONDS,
          cacheEverything: true,
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        memoryStatusCache = {
          url: statusUrl,
          data: null,
          expiresAt: Date.now() + SITE_STATUS_FAIL_OPEN_TTL_MS,
        };
        return null;
      }

      const data = await res.json();
      if (!data || typeof data !== 'object') {
        memoryStatusCache = {
          url: statusUrl,
          data: null,
          expiresAt: Date.now() + SITE_STATUS_FAIL_OPEN_TTL_MS,
        };
        return null;
      }

      const storedAt = Date.now();
      memoryStatusCache = {
        url: statusUrl,
        data,
        expiresAt: storedAt + SITE_STATUS_CACHE_TTL_SECONDS * 1_000,
      };

      if (edgeCache && cacheKey) {
        const cacheResponse = new Response(
          JSON.stringify({ cachedAt: storedAt, data }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': `public, max-age=${SITE_STATUS_CACHE_TTL_SECONDS}, s-maxage=${SITE_STATUS_CACHE_TTL_SECONDS}`,
            },
          },
        );
        const putPromise = edgeCache.put(cacheKey, cacheResponse).catch(() => {});
        if (typeof context?.waitUntil === 'function') {
          context.waitUntil(putPromise);
        } else {
          await putPromise;
        }
      }

      return data;
    } catch {
      // タイムアウト（1.5秒超過）やネットワーク障害時はフェイルオープンで通常通過させる
      memoryStatusCache = {
        url: statusUrl,
        data: null,
        expiresAt: Date.now() + SITE_STATUS_FAIL_OPEN_TTL_MS,
      };
      return null;
    } finally {
      clearTimeout(timerId);
    }
  })();

  inflightStatusRequest = { url: statusUrl, promise: taskPromise };
  try {
    return await taskPromise;
  } finally {
    if (inflightStatusRequest?.promise === taskPromise) {
      inflightStatusRequest = null;
    }
  }
}

/**
 * 再開予定時刻の表示テキストを整形する
 * - scheduledDisplayEndAt が自由記述テキストならそのまま表示、ISO日時なら日本時間（JST）へ整形
 * - 無ければ scheduledEndAt -> estimatedEndAt -> autoEndAt の順でフォールバック
 */
export function formatScheduledEndText(statusData) {
  if (!statusData || typeof statusData !== 'object') return null;

  const candidates = [
    statusData.scheduledDisplayEndAt,
    statusData.scheduledEndAt,
    statusData.estimatedEndAt,
    statusData.resumeAt,
    statusData.autoEndAt,
  ];

  for (const raw of candidates) {
    if (raw === null || raw === undefined) continue;
    const str = String(raw).trim();
    if (!str) continue;

    // ISO 8601 形式の日時文字列であれば日本標準時（JST）の見やすい表記に変換
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) {
      const ms = Date.parse(str);
      if (!Number.isNaN(ms)) {
        try {
          const formatted = new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(new Date(ms));
          return `${formatted} 頃（JST）`;
        } catch {
          return str;
        }
      }
    }

    // すでに整形済みのテキスト（例: "12月5日 18:00頃"）はそのまま採用
    return str;
  }

  return null;
}

/**
 * Apple ライクなモノトーン 503 メンテナンス画面 HTML を生成する
 */
export function buildMaintenanceHtml(statusData = {}) {
  const titleJa =
    String(
      statusData?.titleJa ?? statusData?.title ?? statusData?.heading ?? '',
    ).trim() || '現在メンテナンス中です';

  const titleEn = String(statusData?.titleEn ?? '').trim() || "We'll be right back.";

  const messageJa =
    String(
      statusData?.messageJa ?? statusData?.message ?? statusData?.description ?? '',
    ).trim() ||
    'サイトのアップデートおよびシステム調整作業を行っています。完了までしばらくお待ちください。';

  const messageEn = String(statusData?.messageEn ?? '').trim();
  const scheduledEndText = formatScheduledEndText(statusData);

  const showSocial = statusData?.showSocialLinks !== false && statusData?.socialLinks;
  const xUrl = showSocial ? sanitizeHttpUrl(statusData.socialLinks?.xUrl) : null;
  const youtubeUrl = showSocial ? sanitizeHttpUrl(statusData.socialLinks?.youtubeUrl) : null;
  const emergencyContact = showSocial
    ? String(statusData.socialLinks?.emergencyContactText ?? '').trim()
    : '';

  const safeTitleJa = escapeHtml(titleJa);
  const safeTitleEn = escapeHtml(titleEn);
  const safeMessageJaHtml = escapeHtml(messageJa).replace(/\r?\n/g, '<br />');
  const safeMessageEnHtml = messageEn ? escapeHtml(messageEn).replace(/\r?\n/g, '<br />') : '';

  const footerItems = [];
  if (xUrl) {
    footerItems.push(
      `<a href="${escapeHtml(xUrl)}" target="_blank" rel="noopener noreferrer">X (Twitter)</a>`,
    );
  }
  if (youtubeUrl) {
    footerItems.push(
      `<a href="${escapeHtml(youtubeUrl)}" target="_blank" rel="noopener noreferrer">YouTube</a>`,
    );
  }
  if (emergencyContact) {
    footerItems.push(`<span>Contact: ${escapeHtml(emergencyContact)}</span>`);
  }

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${safeTitleJa} | Apple Price Atlas</title>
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
      padding: 28px 20px;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid #e5e5ea;
      border-radius: 28px;
      padding: 48px 36px 40px;
      text-align: center;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.045), 0 1px 2px rgba(0, 0, 0, 0.03);
    }
    .brand-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 14px;
      border-radius: 9999px;
      background: #f5f5f7;
      border: 1px solid #e5e5ea;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: #515154;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background-color: #1d1d1f;
      animation: pulse 2.2s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.32; transform: scale(0.88); }
    }
    .eyebrow-en {
      margin: 26px 0 8px;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: #86868b;
    }
    h1 {
      margin: 0;
      font-size: clamp(24px, 4.6vw, 32px);
      line-height: 1.28;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #1d1d1f;
    }
    .message-ja {
      margin: 18px auto 0;
      max-width: 440px;
      font-size: 15px;
      line-height: 1.8;
      color: #3a3a3c;
    }
    .message-en {
      margin: 12px auto 0;
      max-width: 440px;
      font-size: 12.5px;
      line-height: 1.65;
      color: #86868b;
    }
    .schedule-box {
      margin: 26px auto 0;
      padding: 14px 18px;
      border-radius: 18px;
      background-color: #f5f5f7;
      border: 1px solid #e5e5ea;
      display: inline-flex;
      flex-direction: column;
      gap: 4px;
      min-width: 240px;
      max-width: 100%;
    }
    .schedule-label {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #86868b;
    }
    .schedule-value {
      font-size: 14px;
      font-weight: 600;
      color: #1d1d1f;
      font-variant-numeric: tabular-nums;
    }
    .actions {
      margin-top: 30px;
    }
    .reload-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 11px 24px;
      border-radius: 9999px;
      background-color: #1d1d1f;
      color: #ffffff;
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.01em;
      transition: background-color 0.18s ease, transform 0.12s ease;
    }
    .reload-btn:hover {
      background-color: #333336;
    }
    .reload-btn:active {
      transform: scale(0.98);
    }
    .meta-footer {
      margin-top: 28px;
      padding-top: 20px;
      border-top: 1px solid #ececef;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 14px;
      font-size: 12px;
      color: #86868b;
    }
    .meta-footer a {
      color: #515154;
      text-decoration: none;
      font-weight: 500;
      border-bottom: 1px solid transparent;
      transition: color 0.15s ease, border-color 0.15s ease;
    }
    .meta-footer a:hover {
      color: #1d1d1f;
      border-bottom-color: #1d1d1f;
    }
    .copyright {
      margin-top: 20px;
      font-size: 11.5px;
      color: #86868b;
      letter-spacing: 0.01em;
    }
    @media (max-width: 480px) {
      .card {
        padding: 36px 22px 30px;
        border-radius: 24px;
      }
    }
  </style>
</head>
<body>
  <main class="card" role="main">
    <div class="brand-pill">
      <span class="dot" aria-hidden="true"></span>
      <span>Apple Price Atlas</span>
    </div>

    <p class="eyebrow-en">${safeTitleEn}</p>
    <h1>${safeTitleJa}</h1>

    <p class="message-ja">${safeMessageJaHtml}</p>
    ${safeMessageEnHtml ? `<p class="message-en">${safeMessageEnHtml}</p>` : ''}

    ${
      scheduledEndText
        ? `<div class="schedule-box">
      <span class="schedule-label">再開予定時刻 / Scheduled Recovery</span>
      <span class="schedule-value">${escapeHtml(scheduledEndText)}</span>
    </div>`
        : ''
    }

    <div class="actions">
      <a href="" class="reload-btn">ページを再読み込み</a>
    </div>

    ${
      footerItems.length > 0
        ? `<div class="meta-footer">${footerItems.join('<span aria-hidden="true">·</span>')}</div>`
        : ''
    }
  </main>

  <footer class="copyright">
    apple.azarin.me
  </footer>
</body>
</html>`;
}

export function createMaintenanceResponse(statusData, method = 'GET') {
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Retry-After': '3600',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
  });

  if (String(method || 'GET').toUpperCase() === 'HEAD') {
    return new Response(null, {
      status: 503,
      statusText: 'Service Unavailable',
      headers,
    });
  }

  return new Response(buildMaintenanceHtml(statusData), {
    status: 503,
    statusText: 'Service Unavailable',
    headers,
  });
}

/**
 * HTML ドキュメント（または curl / クローラー等の汎用 GET/HEAD）リクエストであり、
 * 未知 Web ルートの 404 ステータス制御対象になり得るかを判定する。
 */
function isWebDocumentNavigationCandidate(request) {
  const method = String(request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return false;
  }

  let pathname = '/';
  try {
    pathname = new URL(request.url).pathname || '/';
  } catch {
    return false;
  }

  if (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/assets' ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/cdn-cgi/') ||
    pathname === '/.well-known' ||
    pathname.startsWith('/.well-known/')
  ) {
    return false;
  }

  if (STATIC_ASSET_EXT_RE.test(pathname)) {
    return false;
  }
  const lastSegment = pathname.split('/').pop() || '';
  if (lastSegment.includes('.') && !/\.html?$/i.test(lastSegment)) {
    return false;
  }

  const secFetchDest = (request.headers.get('Sec-Fetch-Dest') || '').trim().toLowerCase();
  if (secFetchDest && NON_DOCUMENT_DESTINATIONS.has(secFetchDest)) {
    return false;
  }

  const accept = (request.headers.get('Accept') || '').trim().toLowerCase();
  if (accept && !accept.includes('text/html') && !accept.includes('*/*')) {
    return false;
  }

  return true;
}

/**
 * 未知の Web ルートに対して SPA シェル (/index.html) を HTTP 404 + noindex ヘッダー付きで返す
 */
async function createWebNotFoundSpaResponse(context, pathname) {
  const { request } = context;
  const methodUpper = String(request.method || 'GET').toUpperCase();

  let shellRes = await context.next();
  const ct = (shellRes?.headers?.get('Content-Type') || '').toLowerCase();
  let rawHtml = '';
  if (methodUpper !== 'HEAD' && shellRes && ct.includes('text/html') && shellRes.status < 300) {
    rawHtml = await shellRes.text();
  }

  const needsAssetFallback =
    !shellRes ||
    !ct.includes('text/html') ||
    shellRes.status >= 300 ||
    (methodUpper !== 'HEAD' && !rawHtml.trim());

  if (needsAssetFallback && typeof context?.env?.ASSETS?.fetch === 'function') {
    try {
      let assetRes = await context.env.ASSETS.fetch(new URL('/index.html', request.url));
      if (assetRes && assetRes.status >= 300 && assetRes.status < 400) {
        assetRes = await context.env.ASSETS.fetch(new URL('/', request.url));
      }
      if (assetRes && (assetRes.ok || (assetRes.headers.get('Content-Type') || '').toLowerCase().includes('text/html'))) {
        shellRes = assetRes;
        if (methodUpper !== 'HEAD') {
          rawHtml = await assetRes.text();
        }
      }
    } catch {
      /* ASSETS フォールバック失敗時は nextRes を利用 */
    }
  } else if (methodUpper !== 'HEAD' && !rawHtml && shellRes) {
    try {
      rawHtml = await shellRes.text();
    } catch {
      rawHtml = '';
    }
  }

  const localizedHtml = methodUpper === 'HEAD' ? null : localizeNotFoundHtml(rawHtml, pathname);

  const headers = new Headers(shellRes?.headers || {});
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.delete('Location');
  headers.delete('ETag');
  headers.delete('Content-Length');

  return new Response(localizedHtml, {
    status: 404,
    statusText: 'Not Found',
    headers,
  });
}

/**
 * Cloudflare Pages Functions エントリポイント
 */
export async function onRequest(context) {
  const { request } = context;

  // OAuth 2.1 / OIDC / Protected Resource Well-Known メタデータディスカバリを最優先インターセプト
  const wellKnownResponse = tryHandleOAuthWellKnownRequest(request);
  if (wellKnownResponse) {
    return wellKnownResponse;
  }

  const checkMaint = shouldCheckMaintenance(request);
  const checkWebDoc = checkMaint || isWebDocumentNavigationCandidate(request);

  // 静的アセット・API通信・非HTMLサブリソースは一切遅延させず即通過
  if (!checkWebDoc) {
    return context.next();
  }

  if (checkMaint) {
    const statusData = await fetchSiteStatus(context);
    if (isGlobalMaintenanceActive(statusData, Date.now())) {
      return createMaintenanceResponse(statusData, request.method);
    }
  }

  let pathname = '/';
  try {
    pathname = new URL(request.url).pathname || '/';
  } catch {
    pathname = '/';
  }

  if (!isKnownWebRoutePathname(pathname)) {
    return createWebNotFoundSpaResponse(context, pathname);
  }

  return context.next();
}

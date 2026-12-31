/**
 * Apple Price Atlas: 共通 Web ルート定義・類似URLサジェスト・未定義 API JSON 404 ヘルパー
 *
 * - cloudflare:workers / Node 固有モジュール（fs, path 等）非依存の純粋 ESM
 * - フロントエンド (src/*)、Cloudflare Pages Functions (functions/_middleware.js, functions/api/*)、
 *   Vite dev/preview ミドルウェア (vite.config.ts) の3箇所から共通利用し、ルート判定の二重管理を防ぐ
 */

const STORE_PREFIX_MATCH_RE = /^\/(jp-edu|ja-edu|en-edu|us-edu|en|us|jp|ja)(?:\/(.*))?$/i;

/**
 * 末尾スラッシュおよび /index.html を除去した小文字正規化済みの既知 Web サブパス一覧
 */
export const KNOWN_WEB_SUBPATHS = Object.freeze(
  new Set([
    '/',
    '/event',
    '/events',
    '/hatsuuri_2027',
    '/hatsuuri-2027',
    '/hatsuuri',
    '/shingakki_2026',
    '/shingakki-2026',
    '/gakusei_2026',
    '/gakusei-2026',
    '/hatsuuri_2026',
    '/hatsuuri-2026',
    '/budget',
    '/refurbished',
    '/refurb',
    '/timeline',
    '/fx',
    '/developers',
    '/developer',
    '/portal',
    '/terms',
    '/privacy',
  ]),
);

/**
 * 公開 API エンドポイント一覧（未定義 /api/* アクセス時の 404 JSON ガイダンス用）
 */
export const AVAILABLE_PUBLIC_API_ENDPOINTS = Object.freeze([
  'GET /api/v1/products',
  'GET /api/v1/products/:id',
  'GET /api/v1/used-price',
  'GET /api/v1/refurbished',
  'GET /api/v1/edu-pricing',
  'GET /api/v1/campaigns',
  'GET /api/v1/new-year-sale',
  'POST /api/mcp',
]);

/**
 * 未定義 API エンドポイント応答用 共通 CORS ヘッダー
 */
export const API_NOT_FOUND_CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, X-API-Key, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers':
    'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Role, X-Affiliate-Mode, X-Cache, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
});

/**
 * { locale, isEdu } から正規ストアプレフィックスを解決する
 * @param {'ja' | 'en'} locale
 * @param {boolean} isEdu
 * @returns {'' | '/en' | '/jp-edu' | '/en-edu'}
 */
export function resolveStorePrefix(locale, isEdu) {
  if (locale === 'en') {
    return isEdu ? '/en-edu' : '/en';
  }
  return isEdu ? '/jp-edu' : '';
}

/**
 * { locale, isEdu } からランタイムストア設定を生成する
 * @param {'ja' | 'en'} locale
 * @param {boolean} isEdu
 */
export function buildStoreRuntime(locale, isEdu) {
  const normLocale = locale === 'en' ? 'en' : 'ja';
  const normEdu = Boolean(isEdu);
  return {
    locale: normLocale,
    currency: normLocale === 'en' ? 'USD' : 'JPY',
    isEdu: normEdu,
    prefix: resolveStorePrefix(normLocale, normEdu),
  };
}

/**
 * pathname から先頭のストアプレフィックス（/jp-edu, /en-edu, /en, および旧エイリアス /jp, /ja, /us, /ja-edu, /us-edu）を抽出し、
 * 正規化されたストアコンテキストと残りのサブパス（先頭 '/' 付き）を返す
 * @param {string} pathname
 */
export function extractStorePrefixFromPathname(pathname) {
  const raw = String(pathname || '/');
  const cleaned = raw.replace(/\/index\.html$/i, '/') || '/';
  const match = cleaned.match(STORE_PREFIX_MATCH_RE);
  if (!match) {
    return {
      ...buildStoreRuntime('ja', false),
      restPath: cleaned.startsWith('/') ? cleaned : `/${cleaned}`,
    };
  }

  const token = match[1].toLowerCase();
  const tail = match[2] ? `/${match[2]}` : '/';

  if (token === 'jp-edu' || token === 'ja-edu') {
    return { ...buildStoreRuntime('ja', true), restPath: tail };
  }
  if (token === 'en-edu' || token === 'us-edu') {
    return { ...buildStoreRuntime('en', true), restPath: tail };
  }
  if (token === 'en' || token === 'us') {
    return { ...buildStoreRuntime('en', false), restPath: tail };
  }
  // /jp または /ja は日本語通常版（プレフィックスなし '/'）へ正規化
  return { ...buildStoreRuntime('ja', false), restPath: tail };
}

/**
 * ストアプレフィックスとサブパス（'/', '/budget/', '/event/' 等）を結合した正規パスを返す
 * @param {'' | '/en' | '/jp-edu' | '/en-edu'} prefix
 * @param {string} subPath
 */
export function buildStorePath(prefix, subPath) {
  const normSub =
    !subPath || subPath === '/' ? '/' : subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (!prefix) return normSub;
  if (normSub === '/') return `${prefix}/`;
  return `${prefix}${normSub}`;
}

/**
 * サブパスから末尾 /index.html と末尾スラッシュを除去して小文字化した判定キーを返す
 * @param {string} subPath
 */
export function normalizeWebSubPath(subPath) {
  const raw = String(subPath || '/');
  return (
    raw
      .replace(/\/index\.html$/i, '/')
      .replace(/\/+$/, '')
      .toLowerCase() || '/'
  );
}

/**
 * 与えられた URL pathname が既知の有効な Web ルートかどうかを判定する
 * （4ストアプレフィックス + 旧エイリアス対応）
 * @param {string} pathname
 * @returns {boolean}
 */
export function isKnownWebRoutePathname(pathname) {
  if (!pathname || typeof pathname !== 'string') return false;
  const { restPath } = extractStorePrefixFromPathname(pathname);
  const cleanSubPath = normalizeWebSubPath(restPath);
  return KNOWN_WEB_SUBPATHS.has(cleanSubPath);
}

/* ============================================================================
 * 類似 URL サジェスト（レーベンシュタイン編集距離 + 部分一致 + エイリアス辞書）
 * ============================================================================ */

const CANONICAL_ROUTE_CATALOG = Object.freeze([
  Object.freeze({
    id: 'hatsuuri_2027',
    canonicalSubPath: '/hatsuuri_2027/',
    view: 'app',
    tab: 'hatsuuri_2027',
    titleJa: 'Appleの初売り 2027 損得・実質価格比較',
    titleEn: 'Apple New Year Sale 2027 (Japan)',
    descJa: '対象33モデルのギフトカード還元実質額と整備済品・中古の損得早見表',
    descEn: 'Compare 2027 Japan New Year Sale Gift Card net prices vs refurbished & used',
    primarySlugs: Object.freeze(['hatsuuri2027', 'hatsuuri']),
    aliases: Object.freeze([
      'hatuuri2027',
      'hatuuri',
      'newyearsale',
      'newyearsale2027',
      'newyear2027',
      'newyear',
      'ny2027',
      'oshogatsu',
      'shogatsu',
      'daruma',
      'giftcard',
      'rebates',
    ]),
    jaKeywords: Object.freeze(['初売', '正月', 'お正月', 'だるま', 'ギフトカード']),
  }),
  Object.freeze({
    id: 'shingakki_2026',
    canonicalSubPath: '/shingakki_2026/',
    view: 'app',
    tab: 'shingakki_2026',
    titleJa: '新学期を始めよう 2026（学割キャンペーン）',
    titleEn: 'Back to School 2026 (Education Campaign)',
    descJa: '学割本体価格＋Apple Gift Card還元の開催当時実績アーカイブ',
    descEn: 'Historical archive of Spring 2026 Back to School education pricing & Gift Cards',
    primarySlugs: Object.freeze(['shingakki2026', 'gakusei2026']),
    aliases: Object.freeze([
      'shingakki',
      'singakki',
      'singakki2026',
      'gakusei',
      'gakuwari',
      'edu',
      'education',
      'student',
      'students',
      'backtoschool',
      'backtoschool2026',
      'bts2026',
      'unidays',
      'campus',
      'university',
    ]),
    jaKeywords: Object.freeze(['新学期', '学割', '学生', '教職員', '大学']),
  }),
  Object.freeze({
    id: 'hatsuuri_2026',
    canonicalSubPath: '/hatsuuri_2026/',
    view: 'app',
    tab: 'hatsuuri_2026',
    titleJa: 'Appleの初売り 2026（過去アーカイブ）',
    titleEn: 'Apple New Year Sale 2026 (Archive)',
    descJa: '2026年1月開催当時の定価・ギフトカード還元額の実績アーカイブ',
    descEn: 'Historical archive of January 2026 Japan New Year Sale prices & Gift Cards',
    primarySlugs: Object.freeze(['hatsuuri2026']),
    aliases: Object.freeze(['hatuuri2026', 'newyearsale2026', 'newyear2026', 'ny2026']),
    jaKeywords: Object.freeze(['初売り2026', '2026初売']),
  }),
  Object.freeze({
    id: 'event',
    canonicalSubPath: '/event/',
    view: 'app',
    tab: 'event',
    titleJa: 'セール・イベント案内＆過去アーカイブ',
    titleEn: 'Sale Events & Promotion Hub',
    descJa: '開催中のAppleセール特設ページ案内と歴代キャンペーンアーカイブ一覧',
    descEn: 'Active Apple sale promotions and past campaign archives',
    primarySlugs: Object.freeze(['event', 'events']),
    aliases: Object.freeze([
      'sale',
      'sales',
      'campaign',
      'campaigns',
      'promo',
      'promotions',
      'promotion',
      'deals',
      'deal',
      'archive',
      'archives',
      'blackfriday',
    ]),
    jaKeywords: Object.freeze(['イベント', 'セール', 'キャンペーン', 'アーカイブ', '特設']),
  }),
  Object.freeze({
    id: 'budget',
    canonicalSubPath: '/budget/',
    view: 'app',
    tab: 'budget',
    titleJa: '予算から探す（最高スペック逆算）',
    titleEn: 'Find by Budget',
    descJa: '上限予算内で購入できる最も高性能なApple製品を逆算検索',
    descEn: 'Find the highest-performing Apple devices within your target budget',
    primarySlugs: Object.freeze(['budget']),
    aliases: Object.freeze([
      'budgets',
      'yosan',
      'budgetsearch',
      'pricefinder',
      'finder',
      'recommend',
      'osusume',
      'ranking',
      'affordable',
      'under',
    ]),
    jaKeywords: Object.freeze(['予算', '逆算', 'おすすめ', 'ランキング']),
  }),
  Object.freeze({
    id: 'refurbished',
    canonicalSubPath: '/refurbished/',
    view: 'app',
    tab: 'refurbished',
    titleJa: 'Apple認定整備済品 在庫・割引比較',
    titleEn: 'Apple Certified Refurbished',
    descJa: 'Apple公式の認定整備済品在庫・割引率と中古最安値の一括比較',
    descEn: 'Track Apple Certified Refurbished stock, discounts, and market comparisons',
    primarySlugs: Object.freeze(['refurbished', 'refurb']),
    aliases: Object.freeze([
      'refurbish',
      'refurbs',
      'certified',
      'certifiedrefurbished',
      'seibi',
      'seibizumi',
      'seibihin',
      'outlet',
      'renewed',
      'restored',
    ]),
    jaKeywords: Object.freeze(['整備', '認定整備', 'アウトレット']),
  }),
  Object.freeze({
    id: 'timeline',
    canonicalSubPath: '/timeline/',
    view: 'app',
    tab: 'timeline',
    titleJa: '価格改定タイムライン',
    titleEn: 'Price Revision Timeline',
    descJa: '歴代Apple製品の発売時価格と値上げ・値下げイベントの時系列推移',
    descEn: 'Chronological timeline of Apple launch prices, hikes, and price cuts',
    primarySlugs: Object.freeze(['timeline']),
    aliases: Object.freeze([
      'timelines',
      'pricehistory',
      'history',
      'pricetimeline',
      'revision',
      'revisions',
      'pricerevision',
      'chronology',
      'chart',
      'charts',
      'graph',
      'kaitei',
      'neage',
      'nesage',
      'suii',
    ]),
    jaKeywords: Object.freeze(['タイムライン', '価格改定', '価格推移', '履歴', '値上げ', '値下げ']),
  }),
  Object.freeze({
    id: 'fx',
    canonicalSubPath: '/fx/',
    view: 'app',
    tab: 'fx',
    titleJa: '発売時価格×為替レート分析',
    titleEn: 'Launch Price & FX Rate Analysis',
    descJa: '米国USD価格と日本円定価から算出したApple独自レートと実勢ドル円の比較',
    descEn: 'Analyze implied Apple JPY/USD exchange rates versus market FX rates',
    primarySlugs: Object.freeze(['fx']),
    aliases: Object.freeze([
      'exchange',
      'exchangerate',
      'exchangerates',
      'currency',
      'usd',
      'usdjpy',
      'jpy',
      'dollar',
      'yen',
      'kawase',
      'rate',
      'rates',
      'launchfx',
      'appleyen',
      'parity',
    ]),
    jaKeywords: Object.freeze(['為替', 'ドル円', '円安', '円高', 'レート']),
  }),
  Object.freeze({
    id: 'developers',
    canonicalSubPath: '/developers/',
    view: 'developers',
    tab: 'compare',
    titleJa: 'API・開発者コンソール',
    titleEn: 'API & Developer Console',
    descJa: '公開REST API v1・公式リモートMCPサーバーの仕様書とAPIキー管理',
    descEn: 'Public REST API v1 & Remote MCP Server documentation and API key console',
    primarySlugs: Object.freeze(['developers', 'developer', 'portal']),
    aliases: Object.freeze([
      'dev',
      'devs',
      'api',
      'apis',
      'apidoc',
      'apidocs',
      'apireference',
      'docs',
      'doc',
      'documentation',
      'mcp',
      'mcpserver',
      'remotemcp',
      'console',
      'dashboard',
      'apikey',
      'apikeys',
      'keys',
      'oauth',
      'openapi',
      'swagger',
      'reference',
      'sdk',
      'v1',
      'rest',
      'restapi',
    ]),
    jaKeywords: Object.freeze(['開発', 'コンソール', 'ドキュメント', '仕様書', 'キー']),
  }),
  Object.freeze({
    id: 'terms',
    canonicalSubPath: '/terms/',
    view: 'terms',
    tab: 'compare',
    titleJa: '利用規約・API利用規約',
    titleEn: 'Terms of Use & API Terms',
    descJa: 'Apple Price Atlas および公開REST API・MCPサーバーの利用条件・免責事項',
    descEn: 'Terms of service, API usage guidelines, and legal disclaimers',
    primarySlugs: Object.freeze(['terms']),
    aliases: Object.freeze([
      'term',
      'tos',
      'termsofuse',
      'termsofservice',
      'apiterms',
      'legal',
      'disclaimer',
      'kiyaku',
      'rule',
      'rules',
      'license',
      'agreement',
    ]),
    jaKeywords: Object.freeze(['規約', '利用規約', '免責']),
  }),
  Object.freeze({
    id: 'privacy',
    canonicalSubPath: '/privacy/',
    view: 'privacy',
    tab: 'compare',
    titleJa: 'プライバシーポリシー',
    titleEn: 'Privacy Policy',
    descJa: '個人情報・Cookie・アクセス解析・Zero Trust認証情報の取り扱い方針',
    descEn: 'Privacy policy covering cookies, analytics, and Zero Trust authentication data',
    primarySlugs: Object.freeze(['privacy']),
    aliases: Object.freeze([
      'privacypolicy',
      'policy',
      'policies',
      'cookie',
      'cookies',
      'cookiepolicy',
      'gdpr',
      'dataprotection',
      'kojinjoho',
    ]),
    jaKeywords: Object.freeze(['プライバシー', '個人情報', 'ポリシー']),
  }),
  Object.freeze({
    id: 'compare',
    canonicalSubPath: '/',
    view: 'app',
    tab: 'compare',
    titleJa: 'モデル比較（スペック・キャリア・中古）',
    titleEn: 'Model Compare (Specs & Pricing)',
    descJa: '歴代Apple製品の61項目スペック・直販/キャリア価格・中古相場を横並び比較',
    descEn: 'Compare 61 hardware specs and pricing across Apple models side by side',
    primarySlugs: Object.freeze(['compare']),
    aliases: Object.freeze([
      'comparison',
      'hikaku',
      'specs',
      'spec',
      'carrier',
      'carriers',
      'mnp',
      'used',
      'usedprice',
      'tradein',
      'models',
      'catalog',
      'products',
      'home',
      'top',
    ]),
    jaKeywords: Object.freeze(['比較', 'スペック', 'キャリア', '中古', '下取り']),
  }),
]);

function safeDecodePath(raw) {
  const str = String(raw ?? '');
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

function compactRouteKey(str) {
  return String(str ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\.html?$/i, '')
    .replace(/[-_/\s.+]+/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function tokenizeRoutePath(str) {
  return String(str ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\.html?$/i, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * 2つの文字列のレーベンシュタイン編集距離を計算する
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function computeLevenshteinDistance(a, b) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = new Array(lb + 1);
  let curr = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function scoreStringSimilarity(inputCompact, tokens, candidate, isPrimary) {
  let best = 0;
  if (!inputCompact || !candidate) return 0;

  // 1) 完全一致（記号除去後）
  if (inputCompact === candidate) {
    return isPrimary ? 100 : 96;
  }

  // 2) URLセグメント/トークン単位での完全一致（例: /docs/api, /v1/mcp, /apple-edu）
  if (candidate.length >= 2 && tokens.includes(candidate)) {
    best = Math.max(best, isPrimary ? 91 : 88);
  }

  // 3) 前方一致・部分一致（3文字以上の意味ある語幹）
  const shorterLen = Math.min(inputCompact.length, candidate.length);
  const longerLen = Math.max(inputCompact.length, candidate.length);
  if (shorterLen >= 3 && (inputCompact.includes(candidate) || candidate.includes(inputCompact))) {
    const ratio = shorterLen / longerLen;
    if (ratio >= 0.45 || shorterLen >= 4) {
      const base = isPrimary ? 74 : 70;
      best = Math.max(best, Math.round(base + ratio * 20));
    }
  }

  // 4) レーベンシュタイン編集距離によるタイポ検出
  if (inputCompact.length >= 3 && candidate.length >= 3) {
    const lenDiff = Math.abs(inputCompact.length - candidate.length);
    if (lenDiff <= 3) {
      const dist = computeLevenshteinDistance(inputCompact, candidate);
      const maxLen = Math.max(inputCompact.length, candidate.length);
      const sim = 1 - dist / maxLen;
      const allowedDist = maxLen <= 4 ? 1 : maxLen <= 7 ? 2 : 3;
      const minSim = maxLen <= 5 ? 0.66 : 0.62;
      if (dist <= allowedDist && sim >= minSim) {
        const base = isPrimary ? 88 : 83;
        best = Math.max(best, Math.round(sim * base));
      }
    }
  }

  // 5) 個別トークンに対するタイポ検出（例: /apple/refurbish -> token 'refurbish'）
  for (const tok of tokens) {
    if (tok.length < 4 || candidate.length < 4) continue;
    if (Math.abs(tok.length - candidate.length) > 2) continue;
    const dist = computeLevenshteinDistance(tok, candidate);
    const maxLen = Math.max(tok.length, candidate.length);
    const sim = 1 - dist / maxLen;
    if (dist <= 2 && sim >= 0.68) {
      best = Math.max(best, Math.round(sim * (isPrimary ? 84 : 80)));
    }
  }

  return best;
}

/**
 * 打ち間違えたサブパス（またはフル pathname）に対して、関連度の高い正規ルート候補を最大3件返す
 *
 * @param {string} rawSubPath
 * @param {{
 *   prefix?: '' | '/en' | '/jp-edu' | '/en-edu';
 *   locale?: 'ja' | 'en';
 *   limit?: number;
 * }} [options]
 */
export function suggestClosestRoutes(rawSubPath, options = {}) {
  const extracted = extractStorePrefixFromPathname(rawSubPath || '/');
  const prefix = options.prefix !== undefined ? options.prefix : extracted.prefix;
  const locale = options.locale !== undefined ? options.locale : extracted.locale;
  const limit =
    typeof options.limit === 'number' && options.limit > 0
      ? Math.min(10, Math.floor(options.limit))
      : 3;

  const targetRaw =
    extracted.prefix && options.prefix === undefined ? extracted.restPath : String(rawSubPath || '');
  const decoded = safeDecodePath(targetRaw).trim();
  if (!decoded || decoded === '/') return [];

  const inputCompact = compactRouteKey(decoded);
  const tokens = tokenizeRoutePath(decoded);

  const scored = [];

  for (const entry of CANONICAL_ROUTE_CATALOG) {
    let bestScore = 0;

    for (const slug of entry.primarySlugs) {
      bestScore = Math.max(bestScore, scoreStringSimilarity(inputCompact, tokens, slug, true));
    }
    for (const alias of entry.aliases) {
      bestScore = Math.max(bestScore, scoreStringSimilarity(inputCompact, tokens, alias, false));
    }
    for (const jaKw of entry.jaKeywords) {
      if (decoded.includes(jaKw)) {
        bestScore = Math.max(bestScore, decoded.replace(/^\/+|\/+$/g, '') === jaKw ? 95 : 85);
      }
    }

    // policy -> privacy を最優先しつつ terms も次点候補に含める調整
    if (entry.id === 'terms' && (inputCompact === 'policy' || tokens.includes('policy'))) {
      bestScore = Math.max(bestScore, 72);
    }

    if (bestScore >= 56) {
      const isEn = locale === 'en';
      scored.push({
        id: entry.id,
        canonicalSubPath: entry.canonicalSubPath,
        path: buildStorePath(prefix, entry.canonicalSubPath),
        view: entry.view,
        tab: entry.tab,
        title: isEn ? entry.titleEn : entry.titleJa,
        titleJa: entry.titleJa,
        titleEn: entry.titleEn,
        description: isEn ? entry.descEn : entry.descJa,
        descJa: entry.descJa,
        descEn: entry.descEn,
        score: bestScore,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/* ============================================================================
 * 未定義 API エンドポイント用 JSON 404 レスポンス生成
 * ============================================================================ */

/**
 * 未定義の /api/* リクエストに対して CORS 対応の JSON 404（OPTIONS 時は 204）を返す
 * @param {Request} request
 * @returns {Response}
 */
export function createApiNotFoundResponse(request) {
  const method = String(request?.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      statusText: 'No Content',
      headers: {
        ...API_NOT_FOUND_CORS_HEADERS,
        'Cache-Control': 'no-store',
      },
    });
  }

  let pathname = '/api';
  try {
    pathname = new URL(request.url, 'https://apple.azarin.me').pathname || '/api';
  } catch {
    /* fallback to /api */
  }

  const payload = {
    error: {
      code: 'ENDPOINT_NOT_FOUND',
      status: 404,
      message: `The requested API endpoint '${pathname}' does not exist.`,
      path: pathname,
      method,
      docsUrl: 'https://apple.azarin.me/developers/',
      availableEndpoints: [...AVAILABLE_PUBLIC_API_ENDPOINTS],
    },
  };

  const bodyText = method === 'HEAD' ? null : JSON.stringify(payload, null, 2);

  return new Response(bodyText, {
    status: 404,
    statusText: 'Not Found',
    headers: {
      ...API_NOT_FOUND_CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

/* ============================================================================
 * Web 404 SPA HTML シェルのメタ情報ローカライズ（英語モードでの日本語混入ゼロ対応）
 * ============================================================================ */

const EN_NOT_FOUND_DESCRIPTION =
  'The requested page could not be found on Apple Price Atlas. Search Apple specs, U.S. Store USD pricing, Certified Refurbished stock, and price revision timelines.';
const JA_NOT_FOUND_DESCRIPTION =
  'お探しのページは見つかりませんでした。Apple製品のスペック比較・価格改定履歴・認定整備済品・予算検索からお探しいただけます。';

/**
 * SPA フォールバック用の /index.html 文字列に対し、404 タイトル・robots noindex・
 * 英語モード (/en/*, /en-edu/*) でのメタ情報英文化＆日本語コメント除去を適用する
 *
 * @param {string} rawHtml
 * @param {string} pathname
 * @returns {string}
 */
export function localizeNotFoundHtml(rawHtml, pathname) {
  const htmlStr = String(rawHtml ?? '');
  if (!htmlStr) return htmlStr;

  const { locale } = extractStorePrefixFromPathname(pathname || '/');
  const isEn = locale === 'en';
  const titleText = isEn
    ? '404 Page Not Found | Apple Price Atlas'
    : '404 ページが見つかりません | Apple Price Atlas';
  const descText = isEn ? EN_NOT_FOUND_DESCRIPTION : JA_NOT_FOUND_DESCRIPTION;

  let out = htmlStr;

  if (isEn) {
    out = out.replace(/<html\s+lang=["']ja["']/i, '<html lang="en"');
    out = out.replace(
      /<meta\s+property=["']og:locale["']\s+content=["'][^"']*["']\s*\/?>/i,
      '<meta property="og:locale" content="en_US" />',
    );
    // <style> 内の日本語コメントを除去して初期HTMLレスポンスにも日本語文字を一切残さない
    out = out.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (full, cssBody) => {
      const cleanedCss = String(cssBody).replace(/\/\*[\s\S]*?\*\//g, '');
      return full.replace(cssBody, cleanedCss);
    });
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  }

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${titleText}</title>`);
  out = out.replace(
    /<meta\s+name=["']description["'][\s\S]*?\/>/i,
    `<meta name="description" content="${descText}" />`,
  );
  out = out.replace(
    /<meta\s+property=["']og:title["'][\s\S]*?\/>/i,
    `<meta property="og:title" content="${titleText}" />`,
  );
  out = out.replace(
    /<meta\s+property=["']og:description["'][\s\S]*?\/>/i,
    `<meta property="og:description" content="${descText}" />`,
  );
  out = out.replace(
    /<meta\s+name=["']twitter:title["'][\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${titleText}" />`,
  );
  out = out.replace(
    /<meta\s+name=["']twitter:description["'][\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${descText}" />`,
  );

  if (!/<meta\s+name=["']robots["']/i.test(out)) {
    out = out.replace(
      /<title>/i,
      '<meta name="robots" content="noindex, nofollow" />\n    <title>',
    );
  }

  return out;
}

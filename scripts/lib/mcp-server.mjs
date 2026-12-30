/**
 * Apple Price Atlas: 公式リモート MCP (Model Context Protocol) サーバー実装 (/api/mcp)
 *
 * - Web Standard (Request / Response) ベースの純粋 ESM（Cloudflare Pages Functions / Workers & Node 22+ 両対応）
 * - ステートレス Streamable HTTP トランスポート（JSON-RPC 2.0 単一リクエスト ＆ バッチ配列対応）
 * - APIキー検証とクォータ消費の分離:
 *     initialize / notifications/* / ping / tools/list -> consumeQuota: false
 *     tools/call を1つ以上含むリクエスト -> consumeQuota: true（レート制限 & request_count 加算）
 * - 全9ツール実装 + APIキーの affiliateMode ('default' | 'raw') に従った全コマースURL一括変換
 */
import {
  authenticateV1Request,
  buildCarrierComparisonSummary,
  buildDetailedSpecSheet,
  buildSkuEffectiveSpecs,
  findProductInCatalog,
  injectMoshimoEnv,
  loadProductsDataset,
  loadStaticRefurbishedDataset,
  loadUsedPricesDataset,
  normalizeCategoryQuery,
  PRODUCT_SPEC_GROUPS,
  toSlug,
  transformPayloadAffiliateUrls,
} from './api-platform.mjs';
import { buildRawMallSearchUrls } from './moshimo.mjs';
import {
  appleStoreUrlForCategory,
  CARRIER_LABELS,
  CARRIER_STORE_URLS,
  computePerformanceScore,
  getSkuDiscontinuedInfo,
  isProductDiscontinued,
  normalizeSpecForCompare,
} from './performance-score.mjs';
import {
  queryEduPricing,
  queryNewYearSaleComparison,
  queryRefurbishedStock,
  querySaleCampaign,
  queryUsedPrices,
} from './v1-data.mjs';
import {
  buildProductNewYearSaleInfo,
  buildSkuNewYearSaleInfo,
  isNewYearSaleProduct,
  resolveNewYearSalePhase,
} from './new-year-sale.mjs';
import {
  buildProductEduPricingSummary,
  eduAppleStoreUrlForCategory,
  isEduEligibleProduct,
  resolveSkuEduPricing,
} from './edu-pricing.mjs';
import { buildMallFallbackLinks, resolveSkuSearchStorage } from '../fetch-live-prices.mjs';

/* ============================================================================
 * 1. プロトコル定数・CORS ヘッダー・ツール JSON Schema 定義
 * ============================================================================ */

export const MCP_SERVER_INFO = Object.freeze({
  name: 'apple-price-atlas',
  version: '1.0.0',
});

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = Object.freeze(['2025-06-18', '2025-03-26']);
export const DEFAULT_MCP_PROTOCOL_VERSION = '2025-03-26';

export const MCP_CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, X-API-Key, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers':
    'WWW-Authenticate, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Role, X-Affiliate-Mode, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
});

const KNOWN_CATALOG_CATEGORIES = new Set([
  'iPhone',
  'iPad',
  'Mac',
  'Apple Watch',
  'Vision',
  'AirPods',
  'TV & Home',
  'アクセサリ',
]);

export const MCP_TOOLS = Object.freeze([
  {
    name: 'search_products',
    description:
      'Apple 製品カタログ（全8カテゴリ・歴代〜現行モデル）をキーワード・カテゴリ・販売状況で検索し、製品ID・名称・発売日・主要SoC・現行直販最安価格の一覧を返す。',
    annotations: {
      title: 'Apple 製品カタログ検索',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description:
            'カテゴリ絞り込み（iphone, ipad, mac, watch, vision, airpods, tv-home, accessories, all）。省略時は全カテゴリ対象。',
        },
        query: {
          type: 'string',
          description:
            'スペース区切りAND検索キーワード（例: "iPhone 16", "M4", "ProMotion", "A3286", "MYDQ3J/A"）。',
        },
        discontinued: {
          type: 'boolean',
          description:
            'false で現行販売中モデルのみ、true で販売終了モデルのみを抽出。省略時は全モデル対象。',
        },
        hatsuuriOnly: {
          type: 'boolean',
          description:
            'true で「Appleの初売り2027」（2027/1/2〜1/5）ギフトカード還元対象モデル（全33機種）のみに絞り込む。省略時は全モデル対象。',
        },
        eduOnly: {
          type: 'boolean',
          description:
            'true で Apple 学生・教職員向けストア（通年学割）対象の現行モデル（Mac 17機種 / iPad 6機種 / 新規追加 Apple Watch 3機種 / 対象アクセサリ 5機種の全31機種）のみに絞り込む。省略時は全モデル対象。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 20,
          description: '返却する最大件数（既定 20、最大 100）。',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          default: 0,
          description: 'ページネーション開始位置（既定 0）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_product_detail',
    description:
      '単一製品（製品IDまたは製品名）の32項目以上の詳細スペック、SKU別直販価格・価格改定履歴、為替分析、4大キャリア実質負担額、中古・整備済品サマリを返す。',
    annotations: {
      title: 'Apple 製品詳細スペック・価格取得',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        productId: {
          type: 'string',
          description:
            '製品ID、製品名、または内部識別子（例: "iphone-16", "macbook-air-13-m4-2025", "watch-s10", "iPhone17,3"）。',
        },
        storage: {
          type: 'string',
          description:
            '特定の容量・SKUラベル・型番に絞る場合に指定（例: "128GB", "256GB", "42mm", "MYDQ3J/A"）。省略時は全SKUを返す。',
        },
      },
      required: ['productId'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_used_prices',
    description:
      '指定モデル・容量（または検索キーワード）のリアルタイム中古・未使用品ショップ横断在庫と最安ランキングを返す。',
    annotations: {
      title: 'リアルタイム中古・未使用品価格検索',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        productId: {
          type: 'string',
          description: '製品IDまたは製品名（例: "iphone-16", "ipad-pro-11-m4"）。',
        },
        storage: {
          type: 'string',
          description: '容量またはSKU指定（例: "128GB", "256GB", "42mm"）。',
        },
        query: {
          type: 'string',
          description:
            '自由検索キーワード（productId 未指定時は必須。例: "iPhone 15 Pro 256GB"）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 15,
          description: '返却するショップ出品件数の上限（既定 15、最大 50）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_refurbished_stock',
    description:
      'Apple 認定整備済品の最新在庫リスト・定価比割引額・割引率を返す。',
    annotations: {
      title: 'Apple 認定整備済品 最新在庫取得',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description:
            'カテゴリ絞り込み（mac, ipad, iphone, watch, airpods, tv-home, accessories, vision, all）。',
        },
        query: {
          type: 'string',
          description: 'スペース区切りAND検索キーワード（例: "M3", "MacBook Air 16GB"）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 20,
          description: '返却する最大件数（既定 20、最大 100）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'compare_products',
    description:
      '指定した2〜4機種のスペック差分および価格（Apple 直販最安・中古最安・認定整備済品最安・4キャリア2年返却/MNP最安）を横並びで比較する。',
    annotations: {
      title: '複数機種のスペック差分・最安価格比較',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        productIds: {
          type: 'array',
          items: { type: 'string' },
          minItems: 2,
          maxItems: 4,
          description:
            '比較する2〜4機種の製品IDまたは製品名の配列（例: ["iphone-15", "iphone-16", "iphone-16-pro"]。"iphone-16:256GB" のような容量指定も可）。',
        },
        onlyDifferences: {
          type: 'boolean',
          default: true,
          description:
            '既定 true: 値に差異があるスペック項目を differences、全機種共通項目を common に分けて整理する。false の場合は全有効スペックの横並び表も返す。',
        },
        mnp: {
          type: 'boolean',
          default: true,
          description:
            'キャリア価格（一括および2年返却実質負担額）に MNP 乗り換え割引を適用するか（既定 true）。',
        },
      },
      required: ['productIds'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_by_budget',
    description:
      '上限予算（円）と購入条件から、性能スコア順（同点時は価格の安い順）で上位候補と最安購入ルート・URL を返す。',
    annotations: {
      title: '予算上限から最高スペック機種を逆算検索',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        maxBudgetJpy: {
          type: 'number',
          minimum: 1,
          description: '予算上限（税込・日本円、例: 100000）。',
        },
        category: {
          type: 'string',
          default: 'all',
          description:
            'カテゴリ絞り込み（all, iphone, ipad, mac, watch, vision, airpods, tv-home, accessories）。既定 "all"。',
        },
        includeUsed: {
          type: 'boolean',
          default: true,
          description: '中古・EC未使用品を購入ルートに含めるか（既定 true）。',
        },
        onlyNew: {
          type: 'boolean',
          default: false,
          description:
            'Apple Store 直販の現行新品のみに限定するか（既定 false。true の場合、中古およびキャリア返却は除外）。',
        },
        includeEdu: {
          type: 'boolean',
          default: false,
          description:
            'Apple 学生・教職員向けストア（通年学割）の新品学割価格を購入ルート候補に含めるか（既定 false。学生・教職員・進学決定者・PTA役員等の対象者向けに検索する場合は true を指定）。',
        },
        includeCarrierProgram: {
          type: 'boolean',
          default: false,
          description:
            '4大キャリアの2年返却プログラム（実質負担額）を購入ルートに含めるか（既定 false）。',
        },
        mnp: {
          type: 'boolean',
          default: true,
          description:
            'キャリア2年返却プログラム計算時に MNP 割引を適用するか（既定 true）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 30,
          default: 12,
          description: '返却する候補機種数の上限（既定 12、最大 30）。',
        },
      },
      required: ['maxBudgetJpy'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_new_year_sale',
    description:
      '「Appleの初売り2027」（2027年1月2日〜1月5日開催）の対象全33モデルについて、現行Apple直販価格・Apple Gift Card 還元額・初売り実質目安額・認定整備済品在庫最安・中古最安・最安購入ルート判定（bestOption）、カタログ外対象4品目、および間違えやすい主な対象外13モデルを一括取得する（終了後もアーカイブ比較データとして返却）。',
    annotations: {
      title: 'Appleの初売り2027 損得比較データ取得',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description:
            'カテゴリ絞り込み（all, iphone, mac, ipad, watch, airpods, tv-home, accessories）。省略時は全対象モデル。',
        },
        sortBy: {
          type: 'string',
          enum: ['return_rate', 'gift_card', 'effective_price'],
          default: 'return_rate',
          description:
            '並び替え順（return_rate: 還元率が高い順 [既定] / gift_card: 還元額が大きい順 / effective_price: 実質目安額が安い順）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_sale_campaign',
    description:
      'Appleの主要セール・学割キャンペーン（"hatsuuri-2027": Appleの初売り2027 / "shingakki-2026": 新学期を始めよう2026 学割キャンペーン / "hatsuuri-2026": Appleの初売り2026）の一覧またはキャンペーン別の対象モデル・当時定価/学割価格・Apple Gift Card 還元額・実質価格を取得する。年をまたいだ初売りや新学期学割の還元額・実質価格の比較に最適。',
    annotations: {
      title: 'Apple セール・新学期学割キャンペーン実績・比較取得',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        campaignId: {
          type: 'string',
          default: 'list',
          description:
            '取得するキャンペーンID（"list": 全収録キャンペーン一覧と利用可能IDを返却 [既定] / "hatsuuri-2027": Appleの初売り2027 / "shingakki-2026": 新学期を始めよう2026 学割 / "hatsuuri-2026": Appleの初売り2026。アンダースコア表記や gakusei-2026 / back-to-school-2026 等のエイリアスも可）。',
        },
        category: {
          type: 'string',
          description:
            'カテゴリ絞り込み（all, iphone, mac, ipad, watch, airpods, tv-home, accessories）。省略時は全対象モデル。',
        },
        sortBy: {
          type: 'string',
          enum: ['return_rate', 'gift_card', 'effective_price', 'total_savings'],
          default: 'return_rate',
          description:
            '並び替え順（return_rate: 還元率・実質割引率が高い順 [既定] / gift_card: ギフトカード還元額が大きい順 / effective_price: 実質目安額が安い順 / total_savings: 通常定価からの総お得額が大きい順）。',
        },
        period: {
          type: 'string',
          enum: ['all', 'latest', 'early'],
          default: 'all',
          description:
            '新学期2026等の期間区分フィルタ（all: 全対象モデル [既定] / latest: 通期および3月発売後追加の最新世代 / early: 期間前半 1/29〜3/3 対象の旧世代）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_edu_pricing',
    description:
      'Apple 学生・教職員向けストア（通年学割: /jp-edu/ および /en-edu/）対象の現行全31モデル（Mac 17機種・iPad 6機種・新規追加された Apple Watch 3機種［年1台制限］・対象アクセサリ 5機種）について、日本（JPY・税込）または米国（USD・税抜）の通常定価・学割価格・割引額・割引率、および日本円指定時は認定整備済品在庫最安・中古最安との損得比較（bestOption）を一括取得する。',
    annotations: {
      title: 'Apple 学生・教職員向けストア（通年学割）日米価格・比較取得',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description:
            'カテゴリ絞り込み（all, mac, ipad, watch, accessories）。省略時は全学割対象カテゴリ。',
        },
        currency: {
          type: 'string',
          enum: ['JPY', 'USD'],
          default: 'JPY',
          description:
            '基準通貨・ストア（"JPY": 日本の学生・教職員向けストア税込円価格＋整備済品/中古比較 [既定] / "USD": 米国のApple Education Store税抜ドル価格）。',
        },
        sortBy: {
          type: 'string',
          enum: ['discount_rate', 'savings', 'edu_price'],
          default: 'discount_rate',
          description:
            '並び替え順（discount_rate: 割引率が高い順 [既定] / savings: 割引額が大きい順 / edu_price: 学割価格が安い順）。',
        },
        recentlyAddedOnly: {
          type: 'boolean',
          default: false,
          description:
            'true で最近新たに学割対象へ追加されたモデル（Apple Watch SE 3 / Series 12 / Ultra 4 等）のみを抽出する（既定 false）。',
        },
      },
      additionalProperties: false,
    },
  },
]);

/* ============================================================================
 * 2. HTTP レスポンス ＆ バリデーション補助関数
 * ============================================================================ */

export function mcpOptionsResponse() {
  return new Response(null, {
    status: 204,
    headers: { ...MCP_CORS_HEADERS },
  });
}

export function mcpMethodNotAllowedResponse(method = 'GET') {
  const upper = String(method || 'GET').toUpperCase();
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32000,
        message: `Method ${upper} Not Allowed: /api/mcp implements stateless Streamable HTTP transport. Send JSON-RPC 2.0 requests via HTTP POST.`,
      },
    }),
    {
      status: 405,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        Allow: 'POST, OPTIONS',
        ...MCP_CORS_HEADERS,
      },
    },
  );
}

function mcpJsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      Vary: 'Authorization, X-API-Key',
      ...MCP_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function mcpAcceptedResponse(extraHeaders = {}) {
  return new Response(null, {
    status: 202,
    headers: {
      'Cache-Control': 'no-store',
      Vary: 'Authorization, X-API-Key',
      ...MCP_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function toolSuccessResult(payload) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function toolErrorResult(message) {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: String(message),
      },
    ],
  };
}

function parseOptionalBoolean(val, defaultVal, paramName) {
  if (val === undefined || val === null) return { ok: true, value: defaultVal };
  if (typeof val === 'boolean') return { ok: true, value: val };
  if (val === 'true') return { ok: true, value: true };
  if (val === 'false') return { ok: true, value: false };
  return {
    ok: false,
    error: `引数 '${paramName}' には boolean（true または false）を指定してください。`,
  };
}

function parseBoundedInt(val, { defaultVal, min, max, paramName }) {
  if (val === undefined || val === null || val === '') {
    return { ok: true, value: defaultVal };
  }
  const n = Number(val);
  if (!Number.isFinite(n) || n < min) {
    return {
      ok: false,
      error: `引数 '${paramName}' には ${min} 以上の整数（上限 ${max}）を指定してください。`,
    };
  }
  return { ok: true, value: Math.min(max, Math.floor(n)) };
}

function validateCategoryOption(rawCategory) {
  if (rawCategory === undefined || rawCategory === null) {
    return { ok: true, categoryFilter: '' };
  }
  const trimmed = String(rawCategory).trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') {
    return { ok: true, categoryFilter: '' };
  }
  const normalized = normalizeCategoryQuery(trimmed);
  const matched = [...KNOWN_CATALOG_CATEGORIES].find(
    (c) => c.toLowerCase() === normalized.toLowerCase(),
  );
  if (!matched) {
    return {
      ok: false,
      error: `無効な category '${trimmed}' です。指定可能な値: all, iphone, ipad, mac, watch, vision, airpods, tv-home, accessories`,
    };
  }
  return { ok: true, categoryFilter: matched };
}

function suggestSimilarProducts(products, rawQuery, maxSuggestions = 5) {
  const q = String(rawQuery ?? '')
    .trim()
    .normalize('NFKC')
    .toLowerCase();
  if (!q) return [];
  const qSlug = toSlug(q);
  const tokens = q.split(/[\s\-_/]+/).filter((t) => t.length >= 2);
  const scored = [];

  for (const p of products) {
    const idLower = String(p.id ?? '').toLowerCase();
    const nameLower = String(p.name ?? '').normalize('NFKC').toLowerCase();
    let score = 0;
    if (idLower.includes(q) || nameLower.includes(q)) score += 10;
    if (qSlug && (toSlug(p.id).includes(qSlug) || toSlug(p.name).includes(qSlug))) score += 8;
    for (const t of tokens) {
      if (idLower.includes(t) || nameLower.includes(t)) score += 3;
    }
    if (score > 0) scored.push({ p, score });
  }

  scored.sort((a, b) => b.score - a.score || String(b.p.releaseDate ?? '').localeCompare(String(a.p.releaseDate ?? '')));
  return scored.slice(0, maxSuggestions).map(({ p }) => `${p.id} (${p.name})`);
}

function getSkuLaunchApplePrice(sku) {
  const fromCarrier = sku?.carriers?.apple?.launchPrice;
  if (typeof fromCarrier === 'number' && fromCarrier > 0) return fromCarrier;
  const firstPt = Array.isArray(sku?.priceHistory) && sku.priceHistory.length > 0 ? sku.priceHistory[0] : null;
  if (typeof firstPt?.appleStorePrice === 'number' && firstPt.appleStorePrice > 0) {
    return firstPt.appleStorePrice;
  }
  return null;
}

function getSkuLatestApplePrice(sku) {
  const fromCarrier = sku?.carriers?.apple?.currentPrice;
  if (typeof fromCarrier === 'number' && fromCarrier > 0) return fromCarrier;
  const history = Array.isArray(sku?.priceHistory) ? sku.priceHistory : [];
  const lastPt = history.length > 0 ? history[history.length - 1] : null;
  if (typeof lastPt?.appleStorePrice === 'number' && lastPt.appleStorePrice > 0) {
    return lastPt.appleStorePrice;
  }
  return null;
}

function isSkuPriced(sku) {
  if (Array.isArray(sku?.priceHistory) && sku.priceHistory.length > 0) return true;
  const carriers = sku?.carriers ?? {};
  return Object.values(carriers).some((cp) => cp && typeof cp.currentPrice === 'number' && cp.currentPrice > 0);
}

function matchSkusByToken(product, rawToken) {
  const skus = Array.isArray(product?.skus) ? product.skus : [];
  const q = String(rawToken ?? '').trim().normalize('NFKC');
  if (!q) return skus;
  const qLower = q.toLowerCase();
  const qCompact = qLower.replace(/\s+/g, '');
  const qSlug = toSlug(q);

  const exact = skus.filter(
    (k) =>
      String(k.id ?? '').toLowerCase() === qLower ||
      String(k.storage ?? '').toLowerCase() === qLower ||
      String(k.label ?? '').toLowerCase() === qLower ||
      `${qCompact}gb` === String(k.storage ?? '').toLowerCase().replace(/\s+/g, '') ||
      `${qCompact}gb` === String(k.label ?? '').toLowerCase().replace(/\s+/g, '') ||
      toSlug(k.id) === qSlug ||
      toSlug(k.label) === qSlug ||
      toSlug(k.storage) === qSlug ||
      (Array.isArray(k.partNumbers) &&
        k.partNumbers.some((pn) => String(pn).toLowerCase() === qLower)),
  );
  if (exact.length > 0) return exact;

  return skus.filter(
    (k) =>
      String(k.label ?? '').normalize('NFKC').toLowerCase().includes(qLower) ||
      String(k.storage ?? '').normalize('NFKC').toLowerCase().includes(qLower) ||
      String(k.caseMaterial ?? '').normalize('NFKC').toLowerCase().includes(qLower),
  );
}

function hashCode32(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * SKU の事前収集中古価格（sku.usedPricing + used-prices.json）を統合し、
 * 未収集SKUの場合はフロントエンド (src/usedPrice.ts) と同等の年式減価償却推定値と検索URLを補完する
 */
function resolveSkuUsedSnapshot(product, sku, usedItemsMap = {}) {
  const precollected =
    usedItemsMap[`${product.id}:${sku.id}`] ||
    usedItemsMap[`${product.id}:${sku.storage}`] ||
    usedItemsMap[`${product.id}:${sku.label}`] ||
    null;

  const mergedUp = sku?.usedPricing
    ? {
        ...sku.usedPricing,
        offers:
          Array.isArray(sku.usedPricing.offers) && sku.usedPricing.offers.length > 0
            ? sku.usedPricing.offers
            : precollected?.offers || [],
      }
    : precollected?.usedPricing || null;

  const launchPrice = getSkuLaunchApplePrice(sku);
  const latestPrice = getSkuLatestApplePrice(sku);
  const storageLabel = resolveSkuSearchStorage(sku, product.category);
  const fallbackLinks = buildMallFallbackLinks({
    productName: product.name,
    storage: storageLabel,
    category: product.category,
    launchPrice: launchPrice || latestPrice || 98800,
  });

  if (mergedUp && typeof mergedUp.lowestPrice === 'number' && mergedUp.lowestPrice > 0) {
    const rSource = mergedUp.rakuten?.source;
    const ySource = mergedUp.yahoo?.source;
    const hasRealApi =
      !mergedUp.isEstimated && (rSource === 'api' || ySource === 'api' || (mergedUp.offers?.length ?? 0) > 0);
    const isYahooLowest = mergedUp.lowestPlatform === 'yahoo';
    const bestOffer = isYahooLowest
      ? mergedUp.yahoo ?? mergedUp.rakuten
      : mergedUp.rakuten ?? mergedUp.yahoo;
    const bestUrl =
      bestOffer?.url ||
      (isYahooLowest ? fallbackLinks?.yahoo?.url : fallbackLinks?.rakuten?.url) ||
      appleStoreUrlForCategory(product.category);
    const offers = Array.isArray(mergedUp.offers) ? mergedUp.offers : [];
    const unusedOffer = hasRealApi ? offers.find((o) => o && o.conditionRank === 'unused' && o.price > 0) || null : null;

    return {
      lowestPrice: mergedUp.lowestPrice,
      lowestPlatform: isYahooLowest ? 'yahoo' : 'rakuten',
      resaleValuePercent: mergedUp.resaleValuePercent ?? null,
      isEstimated: !hasRealApi,
      shopName: hasRealApi ? bestOffer?.shopName || '' : '',
      url: bestUrl,
      unusedOffer: unusedOffer
        ? {
            price: unusedOffer.price,
            shopName: unusedOffer.shopName || '',
            title: unusedOffer.title || '',
            url: unusedOffer.url || bestUrl,
          }
        : null,
      offers,
    };
  }

  // 未収集SKU向けの年式減価償却推定フォールバック
  const basePrice = launchPrice ?? latestPrice;
  if (!basePrice || basePrice <= 0) return null;

  const relMs = Date.parse(`${product.releaseDate || '2023-09-22'}T00:00:00Z`);
  const nowMs = Date.now();
  const ageYears = Math.max(0, (nowMs - (Number.isFinite(relMs) ? relMs : nowMs)) / (365.25 * 864e5));
  const catFactor =
    product.category === 'iPhone'
      ? 0.84
      : product.category === 'iPad'
        ? 0.78
        : product.category === 'Mac'
          ? 0.75
          : 0.68;
  const seed = hashCode32(`${product.id}:${sku.id}`);
  const decay = Math.pow(0.86, ageYears);
  const jitter = ((seed % 7) - 3) * 0.008;
  const rawRatio = Math.min(0.9, Math.max(0.18, catFactor * decay + jitter));
  const estimatedLowest = Math.max(3000, Math.round((basePrice * rawRatio) / 1000) * 1000 - 200);
  const isYahooLowest = seed % 2 === 0;

  return {
    lowestPrice: isYahooLowest ? Math.max(3000, estimatedLowest - 1000) : estimatedLowest,
    lowestPlatform: isYahooLowest ? 'yahoo' : 'rakuten',
    resaleValuePercent: launchPrice ? Math.round((estimatedLowest / launchPrice) * 100) : null,
    isEstimated: true,
    shopName: '',
    url:
      (isYahooLowest ? fallbackLinks?.yahoo?.url : fallbackLinks?.rakuten?.url) ||
      appleStoreUrlForCategory(product.category),
    unusedOffer: null,
    offers: [],
  };
}

async function loadBestAvailableRefurbishedItems(context) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) {
    try {
      const hit = await cache.match(
        new Request('https://cache.apple-price-atlas.internal/api/v1/refurbished/jp'),
      );
      if (hit) {
        const parsed = await hit.json();
        if (Array.isArray(parsed?.items)) return parsed.items;
      }
    } catch {
      /* fallback to static snapshot */
    }
  }
  const staticRefurb = await loadStaticRefurbishedDataset(context);
  return Array.isArray(staticRefurb?.items) ? staticRefurb.items : [];
}

/* ============================================================================
 * 3. 全6ツールの実装ハンドラ
 * ============================================================================ */

async function executeSearchProducts(context, args, affiliateMode, moshimoCfg) {
  const catCheck = validateCategoryOption(args?.category);
  if (!catCheck.ok) return toolErrorResult(catCheck.error);

  const discCheck = parseOptionalBoolean(args?.discontinued, null, 'discontinued');
  if (!discCheck.ok) return toolErrorResult(discCheck.error);

  const hatsuuriCheck = parseOptionalBoolean(args?.hatsuuriOnly, false, 'hatsuuriOnly');
  if (!hatsuuriCheck.ok) return toolErrorResult(hatsuuriCheck.error);

  const eduCheck = parseOptionalBoolean(args?.eduOnly, false, 'eduOnly');
  if (!eduCheck.ok) return toolErrorResult(eduCheck.error);

  const limitCheck = parseBoundedInt(args?.limit, {
    defaultVal: 20,
    min: 1,
    max: 100,
    paramName: 'limit',
  });
  if (!limitCheck.ok) return toolErrorResult(limitCheck.error);

  const offsetCheck = parseBoundedInt(args?.offset, {
    defaultVal: 0,
    min: 0,
    max: 10000,
    paramName: 'offset',
  });
  if (!offsetCheck.ok) return toolErrorResult(offsetCheck.error);

  const salePhase = resolveNewYearSalePhase({ nowMs: context?.nowMs });
  const attachSale = salePhase !== 'ended';

  const qRaw = String(args?.query ?? '').trim().normalize('NFKC').toLowerCase();
  const dataset = await loadProductsDataset(context);
  let filtered = Array.isArray(dataset.products) ? dataset.products : [];

  if (hatsuuriCheck.value === true) {
    filtered = filtered.filter((p) => isNewYearSaleProduct(p.id));
  }

  if (eduCheck.value === true) {
    filtered = filtered.filter((p) => !p.isDiscontinued && isEduEligibleProduct(p.id));
  }

  if (catCheck.categoryFilter) {
    filtered = filtered.filter(
      (p) => String(p.category ?? '').toLowerCase() === catCheck.categoryFilter.toLowerCase(),
    );
  }

  if (discCheck.value === true) {
    filtered = filtered.filter((p) => Boolean(p.isDiscontinued));
  } else if (discCheck.value === false) {
    filtered = filtered.filter((p) => !p.isDiscontinued);
  }

  if (qRaw) {
    const terms = qRaw.split(/\s+/).filter(Boolean);
    filtered = filtered.filter((p) => {
      const haystack = [
        p.id,
        p.name,
        p.category,
        p.generation,
        p.releaseDate,
        p.specs?.soc,
        p.specs?.cpu,
        p.specs?.gpu,
        p.specs?.material,
        p.specs?.frontGlass,
        p.specs?.identifier,
        p.specs?.modelNumbers,
        p.specs?.partNumbers,
        p.specs?.colors,
        ...(Array.isArray(p.skus)
          ? p.skus.map((s) =>
              [
                s.label || '',
                s.storage || '',
                s.caseMaterial || '',
                s.standType || '',
                Array.isArray(s.partNumbers) ? s.partNumbers.join(' ') : '',
                s.specOverrides && typeof s.specOverrides === 'object'
                  ? Object.values(s.specOverrides).flat().join(' ')
                  : '',
              ].join(' '),
            )
          : []),
      ]
        .filter(Boolean)
        .join(' ')
        .normalize('NFKC')
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }

  const total = filtered.length;
  const offset = offsetCheck.value;
  const limit = limitCheck.value;
  const sliced = filtered.slice(offset, offset + limit);

  const compactProducts = sliced.map((p) => {
    const skus = Array.isArray(p.skus) ? p.skus : [];
    let currentDirectLowestPriceJpy = null;
    let launchLowestPriceJpy = null;
    let usedLowestPriceJpy = null;
    let usedLowestIsEstimated = null;

    for (const sku of skus) {
      const launchP = getSkuLaunchApplePrice(sku);
      if (launchP != null && (launchLowestPriceJpy == null || launchP < launchLowestPriceJpy)) {
        launchLowestPriceJpy = launchP;
      }
      const isActive = !isProductDiscontinued(p, sku);
      const latestP = getSkuLatestApplePrice(sku);
      if (
        isActive &&
        latestP != null &&
        (currentDirectLowestPriceJpy == null || latestP < currentDirectLowestPriceJpy)
      ) {
        currentDirectLowestPriceJpy = latestP;
      }
      const upLowest = sku?.usedPricing?.lowestPrice;
      if (typeof upLowest === 'number' && upLowest > 0) {
        if (usedLowestPriceJpy == null || upLowest < usedLowestPriceJpy) {
          usedLowestPriceJpy = upLowest;
          usedLowestIsEstimated = Boolean(sku.usedPricing.isEstimated);
        }
      }
    }

    const saleInfo = attachSale ? buildProductNewYearSaleInfo(p, salePhase) : null;
    const eduSummary = !p.isDiscontinued ? buildProductEduPricingSummary(p) : null;

    return {
      id: p.id,
      name: p.name,
      category: p.category,
      generation: p.generation || null,
      releaseDate: p.releaseDate || null,
      isDiscontinued: Boolean(p.isDiscontinued),
      soc: p.specs?.soc || p.specs?.cpu || null,
      ram: p.specs?.ram || null,
      displaySize: p.specs?.displaySize || p.specs?.display || null,
      appleIntelligence: p.specs?.appleIntelligence || null,
      currentDirectLowestPriceJpy,
      launchLowestPriceJpy,
      usedLowestPriceJpy,
      ...(usedLowestPriceJpy != null ? { usedLowestIsEstimated } : {}),
      ...(eduSummary
        ? {
            eduPricing: {
              minEduJpy: eduSummary.minEduJpy,
              maxSavingsJpy: eduSummary.maxSavingsJpy,
              maxDiscountPctJpy: eduSummary.maxDiscountPctJpy,
              minEduUsd: eduSummary.minEduUsd,
              maxSavingsUsd: eduSummary.maxSavingsUsd,
              annualLimit: eduSummary.annualLimit,
              recentlyAddedToEdu: eduSummary.recentlyAddedToEdu,
            },
          }
        : {}),
      ...(saleInfo
        ? {
            newYearSale: {
              campaignId: saleInfo.campaignId,
              phase: saleInfo.phase,
              saleStartAt: saleInfo.saleStartAt,
              saleEndAt: saleInfo.saleEndAt,
              giftCardJpy: saleInfo.giftCardJpy,
              minEffectivePriceJpy: saleInfo.minEffectivePriceJpy,
              maxReturnRatePct: saleInfo.maxReturnRatePct,
              isCashDiscount: false,
              specialAirTag: saleInfo.specialAirTag,
              note: saleInfo.note,
            },
          }
        : {}),
      skuCount: skus.length,
      skuLabels: skus.slice(0, 10).map((s) => s.label || s.storage || s.id),
    };
  });

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'search_products',
        affiliateMode,
        total,
        count: compactProducts.length,
        limit,
        offset,
        hasMore: offset + compactProducts.length < total,
        category: catCheck.categoryFilter || 'all',
        query: qRaw || null,
        ...(hatsuuriCheck.value ? { hatsuuriOnly: true } : {}),
        ...(eduCheck.value ? { eduOnly: true } : {}),
        ...(attachSale ? { newYearSalePhase: salePhase } : {}),
        datasetGeneratedAt: dataset.meta?.generatedAt || null,
        latestUsdJpy: dataset.meta?.latestUsdJpy || null,
      },
      products: compactProducts,
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

async function executeGetProductDetail(context, args, affiliateMode, moshimoCfg) {
  const rawProductId = String(args?.productId ?? '').trim();
  if (!rawProductId) {
    return toolErrorResult(
      "必須引数 'productId' を指定してください（例: \"iphone-16\", \"macbook-air-13-m4-2025\", \"watch-s10\"）。",
    );
  }
  const rawStorage = args?.storage != null ? String(args.storage).trim() : '';

  const [dataset, usedDataset, refurbItems] = await Promise.all([
    loadProductsDataset(context),
    loadUsedPricesDataset(context),
    loadBestAvailableRefurbishedItems(context),
  ]);

  const products = dataset.products || [];
  const product = findProductInCatalog(products, rawProductId);
  if (!product) {
    const suggestions = suggestSimilarProducts(products, rawProductId);
    const hint = suggestions.length > 0 ? ` 類似モデル候補: ${suggestions.join(', ')}。` : '';
    return toolErrorResult(
      `指定された製品 '${rawProductId}' が見つかりませんでした。${hint} search_products ツールで正確な productId を確認してください。`,
    );
  }

  let targetSkus = Array.isArray(product.skus) ? product.skus : [];
  if (rawStorage) {
    const matched = matchSkusByToken(product, rawStorage);
    if (matched.length === 0) {
      const available = targetSkus.map((s) => `${s.id} (${s.label})`).join(', ');
      return toolErrorResult(
        `製品 '${product.id}' (${product.name}) に storage='${rawStorage}' に一致するSKUが見つかりませんでした。利用可能なSKU: ${available}`,
      );
    }
    targetSkus = matched;
  }

  const specSheet = buildDetailedSpecSheet(product);
  const latestUsdJpy = dataset.meta?.latestUsdJpy ?? 152.8;
  const usedItemsMap = usedDataset?.items ?? {};
  const salePhase = resolveNewYearSalePhase({ nowMs: context?.nowMs });
  const attachSale = salePhase !== 'ended';
  const productSaleInfo = attachSale ? buildProductNewYearSaleInfo(product, salePhase) : null;
  const productEduSummary = !product.isDiscontinued
    ? buildProductEduPricingSummary(product)
    : null;

  const enrichedSkus = targetSkus.map((sku) => {
    const precollectedUsed =
      usedItemsMap[`${product.id}:${sku.id}`] ||
      usedItemsMap[`${product.id}:${sku.storage}`] ||
      usedItemsMap[`${product.id}:${sku.label}`] ||
      null;
    const mergedUsedPricing = sku.usedPricing
      ? {
          ...sku.usedPricing,
          offers:
            Array.isArray(sku.usedPricing.offers) && sku.usedPricing.offers.length > 0
              ? sku.usedPricing.offers
              : precollectedUsed?.offers || [],
        }
      : precollectedUsed?.usedPricing || null;

    const history = Array.isArray(sku.priceHistory) ? sku.priceHistory : [];
    const launchPoint = history[0] || null;
    const latestPoint = history.length > 0 ? history[history.length - 1] : null;
    const discInfo = getSkuDiscontinuedInfo(product, sku);
    const isCurrentlySoldNew = !discInfo.isDiscontinued;
    const currentApplePrice = getSkuLatestApplePrice(sku);

    const skuVariantSearchTerm = sku.caseMaterial
      ? sku.label
      : sku.glassType
        ? [sku.glassType, sku.standType || ''].filter(Boolean).join(' ')
        : sku.storage && sku.storage !== '-'
          ? sku.storage
          : sku.label && sku.label !== '標準' && sku.label !== '-'
            ? sku.label
            : '';
    const mallSearchKeyword = [product.name, skuVariantSearchTerm, '中古']
      .filter(Boolean)
      .join(' ');
    const mallLinks = buildRawMallSearchUrls(mallSearchKeyword);
    const unitPriceJpy =
      typeof sku.packCount === 'number' && sku.packCount > 1 && currentApplePrice
        ? Math.round(currentApplePrice / sku.packCount)
        : null;

    const topOffers = Array.isArray(mergedUsedPricing?.offers)
      ? mergedUsedPricing.offers.slice(0, 3)
      : [];
    const skuSaleInfo =
      attachSale && isCurrentlySoldNew
        ? buildSkuNewYearSaleInfo(product, sku, salePhase, false)
        : null;
    const skuEduInfo = isCurrentlySoldNew ? resolveSkuEduPricing(product, sku) : null;

    return {
      id: sku.id,
      label: sku.label,
      storage: sku.storage,
      connectivity: sku.connectivity,
      ...(sku.caseMaterial ? { caseMaterial: sku.caseMaterial } : {}),
      ...(sku.glassType ? { glassType: sku.glassType } : {}),
      ...(sku.standType ? { standType: sku.standType } : {}),
      ...(typeof sku.packCount === 'number' ? { packCount: sku.packCount } : {}),
      ...(unitPriceJpy != null ? { unitPriceJpy } : {}),
      partNumbers: Array.isArray(sku.partNumbers) ? sku.partNumbers : [],
      ...(sku.specOverrides && Object.keys(sku.specOverrides).length > 0
        ? { specOverrides: sku.specOverrides }
        : {}),
      isDiscontinued: discInfo.isDiscontinued,
      ...(discInfo.discontinuedDate ? { discontinuedDate: discInfo.discontinuedDate } : {}),
      ...(skuEduInfo ? { eduPricing: skuEduInfo } : {}),
      ...(skuSaleInfo
        ? {
            newYearSale: {
              giftCardJpy: skuSaleInfo.giftCardJpy,
              effectivePriceJpy: skuSaleInfo.effectivePriceJpy,
              returnRatePct: skuSaleInfo.returnRatePct,
              isCashDiscount: false,
            },
          }
        : {}),
      performanceScore: computePerformanceScore(product, sku),
      appleDirectPricing: {
        launchPriceJpy: getSkuLaunchApplePrice(sku),
        currentPriceJpy: isCurrentlySoldNew ? currentApplePrice : null,
        lastKnownPriceJpy: currentApplePrice,
        priceHistory: history.slice(-20),
      },
      fxAnalysis: {
        latestUsdJpy,
        launchDate: launchPoint?.date || product.releaseDate || null,
        launchJpyTaxIncluded: launchPoint?.appleStorePrice ?? null,
        launchUsdTaxExcluded: launchPoint?.usdPrice ?? null,
        launchMarketUsdJpy: sku.marketUsdJpy ?? launchPoint?.marketUsdJpy ?? null,
        launchImpliedAppleRate: sku.impliedAppleRate ?? launchPoint?.impliedAppleRate ?? null,
        launchRateDiff: sku.rateDiff ?? launchPoint?.rateDiff ?? null,
        currentJpyTaxIncluded: latestPoint?.appleStorePrice ?? null,
        currentUsdTaxExcluded: latestPoint?.usdPrice ?? null,
        currentFairJpyAtLatestFx: sku.currentFairJpy ?? latestPoint?.currentFairJpy ?? null,
      },
      carrierComparison: buildCarrierComparisonSummary(sku),
      usedMarketSummary: mergedUsedPricing
        ? {
            lowestPrice: mergedUsedPricing.lowestPrice ?? null,
            lowestPlatform: mergedUsedPricing.lowestPlatform ?? null,
            resaleValuePercent: mergedUsedPricing.resaleValuePercent ?? null,
            isEstimated: Boolean(mergedUsedPricing.isEstimated),
            rakutenLowest: mergedUsedPricing.rakuten
              ? {
                  price: mergedUsedPricing.rakuten.price,
                  shopName: mergedUsedPricing.rakuten.shopName || null,
                  isTrustedShop: Boolean(mergedUsedPricing.rakuten.isTrustedShop),
                  url: mergedUsedPricing.rakuten.url || mallLinks.rakuten,
                }
              : null,
            yahooLowest: mergedUsedPricing.yahoo
              ? {
                  price: mergedUsedPricing.yahoo.price,
                  shopName: mergedUsedPricing.yahoo.shopName || null,
                  isTrustedShop: Boolean(mergedUsedPricing.yahoo.isTrustedShop),
                  url: mergedUsedPricing.yahoo.url || mallLinks.yahoo,
                }
              : null,
            topOffers,
            mallSearchLinks: mallLinks,
          }
        : {
            lowestPrice: null,
            isEstimated: true,
            topOffers: [],
            mallSearchLinks: mallLinks,
          },
    };
  });

  const matchingRefurbished = refurbItems
    .filter((item) => item.productId === product.id)
    .sort((a, b) => a.refurbishedPrice - b.refurbishedPrice);

  const refurbSummary = {
    inStockCount: matchingRefurbished.length,
    lowestRefurbishedPriceJpy:
      matchingRefurbished.length > 0 ? matchingRefurbished[0].refurbishedPrice : null,
    maxDiscountPercent:
      matchingRefurbished.length > 0
        ? Math.max(...matchingRefurbished.map((i) => Number(i.discountPercent || 0)))
        : null,
    items: matchingRefurbished.slice(0, 10).map((it) => ({
      id: it.id,
      title: it.title,
      skuId: it.skuId,
      skuLabel: it.skuLabel,
      refurbishedPrice: it.refurbishedPrice,
      originalNewPrice: it.originalNewPrice,
      discountAmount: it.discountAmount,
      discountPercent: it.discountPercent,
      stockStatus: it.stockStatus,
      url: it.url,
    })),
  };

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'get_product_detail',
        affiliateMode,
        productId: product.id,
        storageFilter: rawStorage || null,
        totalSkusInProduct: (product.skus || []).length,
        returnedSkuCount: enrichedSkus.length,
        specFieldCount: specSheet.totalSpecFields,
        populatedSpecFieldCount: specSheet.populatedSpecFields,
        refurbishedCount: matchingRefurbished.length,
        datasetGeneratedAt: dataset.meta?.generatedAt || null,
        latestUsdJpy,
        latestFxDate: dataset.meta?.latestFxDate || null,
      },
      product: {
        id: product.id,
        category: product.category,
        name: product.name,
        generation: product.generation || null,
        releaseDate: product.releaseDate || null,
        isDiscontinued: Boolean(product.isDiscontinued),
        ...(product.discontinuedDate ? { discontinuedDate: product.discontinuedDate } : {}),
        ...(productEduSummary ? { eduPricing: productEduSummary } : {}),
        ...(productSaleInfo
          ? {
              newYearSale: {
                campaignId: productSaleInfo.campaignId,
                phase: productSaleInfo.phase,
                saleStartAt: productSaleInfo.saleStartAt,
                saleEndAt: productSaleInfo.saleEndAt,
                giftCardJpy: productSaleInfo.giftCardJpy,
                minEffectivePriceJpy: productSaleInfo.minEffectivePriceJpy,
                maxReturnRatePct: productSaleInfo.maxReturnRatePct,
                isCashDiscount: false,
                specialAirTag: productSaleInfo.specialAirTag,
                note: productSaleInfo.note,
              },
            }
          : {}),
        appleStoreUrl: appleStoreUrlForCategory(product.category),
        specSheet: {
          totalSpecFields: specSheet.totalSpecFields,
          populatedSpecFields: specSheet.populatedSpecFields,
          flat: specSheet.flat,
          groups: specSheet.groups,
        },
        skus: enrichedSkus,
        refurbishedSummary: refurbSummary,
      },
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

async function executeGetUsedPrices(context, args, affiliateMode, moshimoCfg) {
  const productId = String(args?.productId ?? '').trim();
  const storage = String(args?.storage ?? '').trim();
  const query = String(args?.query ?? '').trim();

  if (!productId && !query) {
    return toolErrorResult(
      "引数 'productId'（例: \"iphone-16\"）または 'query'（例: \"iPhone 16 128GB\"）のいずれかを指定してください。",
    );
  }

  const limitCheck = parseBoundedInt(args?.limit, {
    defaultVal: 15,
    min: 1,
    max: 50,
    paramName: 'limit',
  });
  if (!limitCheck.ok) return toolErrorResult(limitCheck.error);

  const res = await queryUsedPrices(context, {
    productId,
    query,
    storage,
    limit: limitCheck.value,
    affiliateMode,
    moshimoCfg,
  });

  if (!res.ok) {
    return toolErrorResult(res.message || '中古価格の検索パラメータが不正です。');
  }

  const d = res.transformed;
  const offers = Array.isArray(d.offers) ? d.offers : [];
  const up = d.usedPricing;

  const compactPayload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'get_used_prices',
        affiliateMode,
        cache: res.cacheStatus,
        cacheTtlSeconds: res.cacheTtlSeconds,
        totalAvailableOffers: res.totalOffers,
        returnedOfferCount: offers.length,
        limit: limitCheck.value,
      },
      productId: d.productId ?? null,
      productName: d.productName,
      storage: d.storage ?? null,
      category: d.category,
      keyword: d.keyword ?? null,
      source: d.source,
      sourceStatus: d.sourceStatus ?? null,
      isEstimated: Boolean(d.isEstimated),
      launchPriceJpy: d.launchPrice ?? null,
      resaleValuePercent: up?.resaleValuePercent ?? d.resaleRate ?? null,
      summary: up
        ? {
            lowestPriceJpy: up.lowestPrice ?? null,
            lowestPlatform: up.lowestPlatform ?? null,
            isEstimated: Boolean(up.isEstimated ?? d.isEstimated),
            rakutenLowest: up.rakuten
              ? {
                  price: up.rakuten.price,
                  shopName: up.rakuten.shopName || null,
                  isTrustedShop: Boolean(up.rakuten.isTrustedShop),
                  url: up.rakuten.url,
                }
              : null,
            yahooLowest: up.yahoo
              ? {
                  price: up.yahoo.price,
                  shopName: up.yahoo.shopName || null,
                  isTrustedShop: Boolean(up.yahoo.isTrustedShop),
                  url: up.yahoo.url,
                }
              : null,
          }
        : null,
      offers: offers.map((o, idx) => ({
        rank: idx + 1,
        platform: o.platform,
        price: o.price,
        conditionRank: o.conditionRank,
        simFree: Boolean(o.simFree),
        isTrusted: Boolean(o.isTrusted),
        shopName: o.shopName,
        title: o.title,
        url: o.url,
      })),
      mallSearchLinks: {
        rakuten: d.rakutenSearchUrl || d.mallLinks?.rakuten?.url || null,
        yahoo: d.yahooSearchUrl || d.mallLinks?.yahoo?.url || null,
        amazon: d.amazonSearchUrl || d.mallLinks?.amazon?.url || null,
      },
      ...(d.warning ? { warning: d.warning } : {}),
      cachedAt: d.cachedAt || null,
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(compactPayload);
}

async function executeGetRefurbishedStock(context, args, affiliateMode, moshimoCfg) {
  const catCheck = validateCategoryOption(args?.category);
  if (!catCheck.ok) return toolErrorResult(catCheck.error);

  const limitCheck = parseBoundedInt(args?.limit, {
    defaultVal: 20,
    min: 1,
    max: 100,
    paramName: 'limit',
  });
  if (!limitCheck.ok) return toolErrorResult(limitCheck.error);

  const res = await queryRefurbishedStock(context, {
    category: catCheck.categoryFilter || '',
    query: args?.query,
    limit: limitCheck.value,
    affiliateMode,
    moshimoCfg,
  });

  const compactItems = (res.items || []).map((it) => ({
    id: it.id,
    title: it.title,
    category: it.category,
    productId: it.productId,
    productName: it.productName,
    skuId: it.skuId,
    skuLabel: it.skuLabel,
    connectivity: it.connectivity || null,
    refurbishedPriceJpy: it.refurbishedPrice,
    originalNewPriceJpy: it.originalNewPrice ?? null,
    discountAmountJpy: it.discountAmount ?? null,
    discountPercent: it.discountPercent ?? null,
    usedLowestPriceJpy: it.usedLowestPrice ?? null,
    usedPlatform: it.usedPlatform ?? null,
    usedShopName: it.usedShopName || null,
    usedIsEstimated: Boolean(it.usedIsEstimated),
    priceGapVsUsedJpy: it.priceGapVsUsed ?? null,
    usedUrl: it.usedUrl || null,
    url: it.url,
    stockStatus: it.stockStatus || 'Live',
    stockLabel: it.stockLabel || null,
    publishedAt: it.publishedAt || null,
    specs: {
      soc: it.specs?.soc || it.specs?.cpu || null,
      ram: it.specs?.ram || null,
      display: it.specs?.display || null,
    },
  }));

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'get_refurbished_stock',
        affiliateMode,
        category: res.categoryFilter || 'all',
        query: res.qRaw || null,
        totalMatched: res.totalMatched,
        returnedCount: compactItems.length,
        limit: limitCheck.value,
        hasMore: compactItems.length < res.totalMatched,
        updatedAt: res.updatedAt,
        cache: res.cacheStatus,
      },
      sources: res.sources,
      items: compactItems,
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

async function executeCompareProducts(context, args, affiliateMode, moshimoCfg) {
  const rawIds = args?.productIds;
  if (!Array.isArray(rawIds) || rawIds.length < 2 || rawIds.length > 4) {
    return toolErrorResult(
      "必須引数 'productIds' には比較する 2〜4 機種の製品ID文字列配列を指定してください（例: [\"iphone-15\", \"iphone-16\", \"iphone-16-pro\"]）。",
    );
  }

  const onlyDiffCheck = parseOptionalBoolean(args?.onlyDifferences, true, 'onlyDifferences');
  if (!onlyDiffCheck.ok) return toolErrorResult(onlyDiffCheck.error);

  const mnpCheck = parseOptionalBoolean(args?.mnp, true, 'mnp');
  if (!mnpCheck.ok) return toolErrorResult(mnpCheck.error);

  const onlyDifferences = onlyDiffCheck.value;
  const mnp = mnpCheck.value;

  const [dataset, usedDataset, refurbItems] = await Promise.all([
    loadProductsDataset(context),
    loadUsedPricesDataset(context),
    loadBestAvailableRefurbishedItems(context),
  ]);

  const products = dataset.products || [];
  const usedItemsMap = usedDataset?.items ?? {};
  const salePhase = resolveNewYearSalePhase({ nowMs: context?.nowMs });
  const attachSale = salePhase !== 'ended';

  const targets = [];
  const usedColumnKeys = new Set();

  for (const rawEntry of rawIds) {
    const token = String(rawEntry ?? '').trim();
    if (!token) {
      return toolErrorResult("'productIds' 内に空文字列が含まれています。有効な製品IDを 2〜4 件指定してください。");
    }
    const colonIdx = token.indexOf(':');
    const rawPid = colonIdx >= 0 ? token.slice(0, colonIdx).trim() : token;
    const rawSkuHint = colonIdx >= 0 ? token.slice(colonIdx + 1).trim() : '';

    const product = findProductInCatalog(products, rawPid);
    if (!product) {
      const suggestions = suggestSimilarProducts(products, rawPid);
      const hint = suggestions.length > 0 ? ` 類似候補: ${suggestions.join(', ')}。` : '';
      return toolErrorResult(
        `比較対象の製品 '${rawPid}' が見つかりませんでした。${hint} search_products ツールで正確な productId を確認してください。`,
      );
    }

    const skus = Array.isArray(product.skus) ? product.skus : [];
    const priced = skus.filter(isSkuPriced);
    const defaultPool = priced.length > 0 ? priced : skus;
    let repSku = defaultPool[0];
    if (rawSkuHint) {
      const matchedSkus = matchSkusByToken(product, rawSkuHint);
      if (matchedSkus.length === 0) {
        const available = skus.map((s) => `${s.id} (${s.label})`).join(', ');
        return toolErrorResult(
          `製品 '${product.id}' に指定された容量/SKU '${rawSkuHint}' が存在しません。利用可能なSKU: ${available}`,
        );
      }
      repSku = matchedSkus[0];
    }

    let colKey = rawSkuHint ? `${product.id}:${repSku.id}` : product.id;
    if (usedColumnKeys.has(colKey)) {
      colKey = `${product.id}:${repSku.id}#${targets.length + 1}`;
    }
    usedColumnKeys.add(colKey);

    targets.push({
      colKey,
      product,
      repSku,
      explicitSkuFilter: Boolean(rawSkuHint),
      effectiveSpecs: buildSkuEffectiveSpecs(product, repSku),
    });
  }

  const comparedModels = targets.map(({ colKey, product, repSku, explicitSkuFilter }) => {
    const skusToScan = explicitSkuFilter
      ? [repSku]
      : (product.skus || []).filter(isSkuPriced).length > 0
        ? (product.skus || []).filter(isSkuPriced)
        : product.skus || [];

    // 1. Apple 直販最安 ＆ 学割最安
    let bestAppleDirect = null;
    let bestAppleEdu = null;
    let lastKnownAppleDirect = null;
    for (const sku of skusToScan) {
      const price = getSkuLatestApplePrice(sku);
      if (price == null) continue;
      if (!lastKnownAppleDirect || price < lastKnownAppleDirect.priceJpy) {
        lastKnownAppleDirect = { priceJpy: price, skuId: sku.id, skuLabel: sku.label };
      }
      if (!isProductDiscontinued(product, sku)) {
        if (!bestAppleDirect || price < bestAppleDirect.priceJpy) {
          bestAppleDirect = {
            priceJpy: price,
            skuId: sku.id,
            skuLabel: sku.label,
            url: appleStoreUrlForCategory(product.category),
          };
        }
        const eduInfo = resolveSkuEduPricing(product, sku);
        if (eduInfo && eduInfo.eduJpy != null) {
          if (!bestAppleEdu || eduInfo.eduJpy < bestAppleEdu.eduPriceJpy) {
            bestAppleEdu = {
              eduPriceJpy: eduInfo.eduJpy,
              regularPriceJpy: eduInfo.regularJpy,
              savingsJpy: eduInfo.savingsJpy,
              discountPctJpy: eduInfo.discountPctJpy,
              eduPriceUsd: eduInfo.eduUsd,
              regularPriceUsd: eduInfo.regularUsd,
              savingsUsd: eduInfo.savingsUsd,
              annualLimit: eduInfo.annualLimit,
              recentlyAddedToEdu: eduInfo.recentlyAddedToEdu,
              skuId: sku.id,
              skuLabel: sku.label,
              url: eduInfo.eduStoreUrlJp,
            };
          }
        }
      }
    }

    // 2. 中古最安
    let bestUsed = null;
    for (const sku of skusToScan) {
      const snap = resolveSkuUsedSnapshot(product, sku, usedItemsMap);
      if (!snap || !snap.lowestPrice) continue;
      if (!bestUsed || snap.lowestPrice < bestUsed.priceJpy) {
        bestUsed = {
          priceJpy: snap.lowestPrice,
          skuId: sku.id,
          skuLabel: sku.label,
          platform: snap.lowestPlatform,
          shopName: snap.shopName || null,
          isEstimated: snap.isEstimated,
          resaleValuePercent: snap.resaleValuePercent,
          url: snap.url,
        };
      }
    }

    // 3. 認定整備済品最安
    const matchingRefurb = refurbItems
      .filter(
        (it) =>
          it.productId === product.id &&
          (!explicitSkuFilter || !it.skuId || it.skuId === repSku.id),
      )
      .sort((a, b) => a.refurbishedPrice - b.refurbishedPrice);
    const bestRefurb =
      matchingRefurb.length > 0
        ? {
            priceJpy: matchingRefurb[0].refurbishedPrice,
            skuLabel: matchingRefurb[0].skuLabel,
            originalNewPriceJpy: matchingRefurb[0].originalNewPrice ?? null,
            discountAmountJpy: matchingRefurb[0].discountAmount ?? null,
            discountPercent: matchingRefurb[0].discountPercent ?? null,
            inStockCount: matchingRefurb.length,
            url: matchingRefurb[0].url,
          }
        : null;

    // 4. 4キャリア 2年返却 / MNP最安
    let bestCarrierReturn = null;
    let bestCarrierBulk = null;
    for (const sku of skusToScan) {
      const carrierSummary = buildCarrierComparisonSummary(sku);
      for (const cid of ['docomo', 'au', 'softbank', 'rakuten']) {
        const c = carrierSummary[cid];
        if (!c) continue;
        const effReturn = mnp ? c.effectivePrices.return2YrWithMnp : c.effectivePrices.return2Yr;
        if (typeof effReturn === 'number') {
          if (!bestCarrierReturn || effReturn < bestCarrierReturn.effectiveCostJpy) {
            bestCarrierReturn = {
              carrier: cid,
              carrierLabel: CARRIER_LABELS[cid],
              effectiveCostJpy: effReturn,
              programName: c.returnProgram?.name || null,
              skuId: sku.id,
              skuLabel: sku.label,
              mnpApplied: mnp,
              url: CARRIER_STORE_URLS[cid],
            };
          }
        }
        const effBulk = mnp ? c.effectivePrices.bulkWithMnp : c.effectivePrices.bulk;
        if (typeof effBulk === 'number') {
          if (!bestCarrierBulk || effBulk < bestCarrierBulk.priceJpy) {
            bestCarrierBulk = {
              carrier: cid,
              carrierLabel: CARRIER_LABELS[cid],
              priceJpy: effBulk,
              skuId: sku.id,
              skuLabel: sku.label,
              mnpApplied: mnp,
              url: CARRIER_STORE_URLS[cid],
            };
          }
        }
      }
    }

    const repDisc = isProductDiscontinued(product, repSku);
    const repSaleInfo =
      attachSale && !repDisc ? buildSkuNewYearSaleInfo(product, repSku, salePhase, false) : null;
    const productSaleInfo = attachSale ? buildProductNewYearSaleInfo(product, salePhase) : null;

    return {
      key: colKey,
      productId: product.id,
      name: product.name,
      category: product.category,
      releaseDate: product.releaseDate || null,
      isDiscontinued: Boolean(product.isDiscontinued),
      ...(productSaleInfo
        ? {
            newYearSale: {
              campaignId: productSaleInfo.campaignId,
              phase: productSaleInfo.phase,
              saleStartAt: productSaleInfo.saleStartAt,
              saleEndAt: productSaleInfo.saleEndAt,
              giftCardJpy: productSaleInfo.giftCardJpy,
              minEffectivePriceJpy: productSaleInfo.minEffectivePriceJpy,
              maxReturnRatePct: productSaleInfo.maxReturnRatePct,
              isCashDiscount: false,
              specialAirTag: productSaleInfo.specialAirTag,
              note: productSaleInfo.note,
            },
          }
        : {}),
      representativeSku: {
        id: repSku.id,
        label: repSku.label,
        storage: repSku.storage,
        ...(repSaleInfo
          ? {
              newYearSale: {
                giftCardJpy: repSaleInfo.giftCardJpy,
                effectivePriceJpy: repSaleInfo.effectivePriceJpy,
                returnRatePct: repSaleInfo.returnRatePct,
                isCashDiscount: false,
              },
            }
          : {}),
      },
      performanceScore: computePerformanceScore(product, repSku),
      pricing: {
        appleDirectLowest: bestAppleDirect,
        ...(bestAppleEdu ? { appleEducationLowest: bestAppleEdu } : {}),
        ...(bestAppleDirect && productSaleInfo
          ? {
              appleNewYearSaleEffectiveLowest: {
                effectivePriceJpy: Math.max(0, bestAppleDirect.priceJpy - productSaleInfo.giftCardJpy),
                appleStorePriceJpy: bestAppleDirect.priceJpy,
                giftCardJpy: productSaleInfo.giftCardJpy,
                returnRatePct:
                  Math.round((productSaleInfo.giftCardJpy / bestAppleDirect.priceJpy) * 1000) / 10,
                isCashDiscount: false,
                specialAirTag: productSaleInfo.specialAirTag,
                skuId: bestAppleDirect.skuId,
                skuLabel: bestAppleDirect.skuLabel,
                url: bestAppleDirect.url,
              },
            }
          : {}),
        ...(bestAppleDirect == null && lastKnownAppleDirect
          ? { discontinuedLastAppleDirect: lastKnownAppleDirect }
          : {}),
        usedLowest: bestUsed,
        refurbishedLowest: bestRefurb,
        carrier2YrReturnLowest: bestCarrierReturn,
        carrierBulkLowest: bestCarrierBulk,
      },
    };
  });

  // スペック差分 (differences) と共通項目 (common) の分類
  const differences = [];
  const common = [];
  const allSpecs = [];

  for (const group of PRODUCT_SPEC_GROUPS) {
    for (const row of group.rows) {
      const rawValuesByKey = {};
      const normValues = [];
      let hasAnyValue = false;

      for (const t of targets) {
        const val = t.effectiveSpecs[row.key] ?? null;
        rawValuesByKey[t.colKey] = val;
        if (val != null) hasAnyValue = true;
        normValues.push(normalizeSpecForCompare(val));
      }

      if (!hasAnyValue) continue;

      const allSame = normValues.every((nv) => nv === normValues[0]);
      if (allSame) {
        const firstVal = Object.values(rawValuesByKey).find((v) => v != null) ?? null;
        common.push({
          key: row.key,
          group: group.title,
          label: row.label,
          value: firstVal,
        });
      } else {
        differences.push({
          key: row.key,
          group: group.title,
          label: row.label,
          values: rawValuesByKey,
        });
      }

      if (!onlyDifferences) {
        allSpecs.push({
          key: row.key,
          group: group.title,
          label: row.label,
          isDifferent: !allSame,
          values: rawValuesByKey,
        });
      }
    }
  }

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'compare_products',
        affiliateMode,
        comparedCount: comparedModels.length,
        onlyDifferences,
        mnp,
        differenceFieldCount: differences.length,
        commonFieldCount: common.length,
        latestUsdJpy: dataset.meta?.latestUsdJpy || null,
      },
      models: comparedModels,
      specComparison: {
        differences,
        common,
        ...(!onlyDifferences ? { allSpecs } : {}),
      },
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

async function executeSearchByBudget(context, args, affiliateMode, moshimoCfg) {
  const rawBudget = args?.maxBudgetJpy;
  const maxBudgetJpy = Number(rawBudget);
  if (rawBudget === undefined || rawBudget === null || !Number.isFinite(maxBudgetJpy) || maxBudgetJpy <= 0) {
    return toolErrorResult(
      "必須引数 'maxBudgetJpy' には正の数値（税込・日本円、例: 100000）を指定してください。",
    );
  }

  const catCheck = validateCategoryOption(args?.category);
  if (!catCheck.ok) return toolErrorResult(catCheck.error);

  const includeUsedCheck = parseOptionalBoolean(args?.includeUsed, true, 'includeUsed');
  if (!includeUsedCheck.ok) return toolErrorResult(includeUsedCheck.error);

  const onlyNewCheck = parseOptionalBoolean(args?.onlyNew, false, 'onlyNew');
  if (!onlyNewCheck.ok) return toolErrorResult(onlyNewCheck.error);

  const includeEduCheck = parseOptionalBoolean(args?.includeEdu, false, 'includeEdu');
  if (!includeEduCheck.ok) return toolErrorResult(includeEduCheck.error);

  const includeProgCheck = parseOptionalBoolean(
    args?.includeCarrierProgram,
    false,
    'includeCarrierProgram',
  );
  if (!includeProgCheck.ok) return toolErrorResult(includeProgCheck.error);

  const mnpCheck = parseOptionalBoolean(args?.mnp, true, 'mnp');
  if (!mnpCheck.ok) return toolErrorResult(mnpCheck.error);

  const limitCheck = parseBoundedInt(args?.limit, {
    defaultVal: 12,
    min: 1,
    max: 30,
    paramName: 'limit',
  });
  if (!limitCheck.ok) return toolErrorResult(limitCheck.error);

  const includeUsed = includeUsedCheck.value;
  const onlyNew = onlyNewCheck.value;
  const includeEdu = includeEduCheck.value;
  const includeCarrierProgram = includeProgCheck.value;
  const mnp = mnpCheck.value;
  const limit = limitCheck.value;

  const [dataset, usedDataset] = await Promise.all([
    loadProductsDataset(context),
    loadUsedPricesDataset(context),
  ]);

  const usedItemsMap = usedDataset?.items ?? {};
  const salePhase = resolveNewYearSalePhase({ nowMs: context?.nowMs });
  const attachSale = salePhase !== 'ended';
  const allProducts = Array.isArray(dataset.products) ? dataset.products : [];
  const targetProducts = allProducts.filter((p) => {
    const hasPricedSku = Array.isArray(p.skus) && p.skus.some(isSkuPriced);
    if (!hasPricedSku) return false;
    if (catCheck.categoryFilter) {
      return String(p.category ?? '').toLowerCase() === catCheck.categoryFilter.toLowerCase();
    }
    return true;
  });

  const byProduct = new Map();
  let nearestNewAboveBudget = null;

  for (const p of targetProducts) {
    const skus = (p.skus || []).filter(isSkuPriced);
    for (const sku of skus) {
      const score = computePerformanceScore(p, sku);
      const isCurrentlySoldNew = !isProductDiscontinued(p, sku);
      const rawApplePrice = getSkuLatestApplePrice(sku);
      const appleNewPrice = isCurrentlySoldNew ? rawApplePrice : null;
      const skuSaleInfo =
        attachSale && isCurrentlySoldNew
          ? buildSkuNewYearSaleInfo(p, sku, salePhase, false)
          : null;
      const skuEduInfo = isCurrentlySoldNew ? resolveSkuEduPricing(p, sku) : null;

      if (appleNewPrice != null && appleNewPrice > maxBudgetJpy) {
        if (
          !nearestNewAboveBudget ||
          appleNewPrice < nearestNewAboveBudget.priceJpy ||
          (appleNewPrice === nearestNewAboveBudget.priceJpy &&
            score.total > nearestNewAboveBudget.performanceScore)
        ) {
          nearestNewAboveBudget = {
            productId: p.id,
            name: p.name,
            skuId: sku.id,
            skuLabel: sku.label,
            priceJpy: appleNewPrice,
            extraBudgetNeededJpy: appleNewPrice - maxBudgetJpy,
            performanceScore: score.total,
            socLabel: score.socLabel,
            url: appleStoreUrlForCategory(p.category),
          };
        }
      }

      const usedSnap = resolveSkuUsedSnapshot(p, sku, usedItemsMap);

      let bestCarrierReturn = null;
      const carrierSummary = buildCarrierComparisonSummary(sku);
      for (const cid of ['docomo', 'au', 'softbank', 'rakuten']) {
        const c = carrierSummary[cid];
        if (!c?.returnProgram) continue;
        const eff = mnp ? c.effectivePrices.return2YrWithMnp : c.effectivePrices.return2Yr;
        if (typeof eff === 'number') {
          if (!bestCarrierReturn || eff < bestCarrierReturn.effectiveCost) {
            bestCarrierReturn = {
              cid,
              carrierLabel: CARRIER_LABELS[cid],
              effectiveCost: eff,
              programName: c.returnProgram.name,
            };
          }
        }
      }

      const routes = [];
      if (onlyNew) {
        if (appleNewPrice != null && appleNewPrice <= maxBudgetJpy) {
          routes.push({
            route: 'new',
            label: 'Apple Store新品',
            shopName: 'Apple Store',
            priceJpy: appleNewPrice,
            isEstimated: false,
            url: appleStoreUrlForCategory(p.category),
          });
        }
        if (includeEdu && skuEduInfo?.eduJpy != null && skuEduInfo.eduJpy <= maxBudgetJpy) {
          routes.push({
            route: 'edu',
            label: 'Apple 学生・教職員ストア新品（通年学割）',
            shopName: 'Apple Store (Education)',
            priceJpy: skuEduInfo.eduJpy,
            regularPriceJpy: skuEduInfo.regularJpy,
            savingsJpy: skuEduInfo.savingsJpy,
            isEstimated: false,
            url: eduAppleStoreUrlForCategory(p.category, 'ja'),
          });
        }
        if (skuSaleInfo && skuSaleInfo.effectivePriceJpy <= maxBudgetJpy) {
          routes.push({
            route: 'new_year_sale',
            label: 'Appleの初売り2027 実質目安（ギフトカード還元後）',
            shopName: 'Apple Store',
            priceJpy: skuSaleInfo.effectivePriceJpy,
            appleStorePriceJpy: skuSaleInfo.appleStorePriceJpy,
            giftCardJpy: skuSaleInfo.giftCardJpy,
            isCashDiscount: false,
            isEstimated: false,
            url: appleStoreUrlForCategory(p.category),
          });
        }
      } else {
        if (appleNewPrice != null && appleNewPrice <= maxBudgetJpy) {
          routes.push({
            route: 'new',
            label: 'Apple Store新品',
            shopName: 'Apple Store',
            priceJpy: appleNewPrice,
            isEstimated: false,
            url: appleStoreUrlForCategory(p.category),
          });
        }
        if (includeEdu && skuEduInfo?.eduJpy != null && skuEduInfo.eduJpy <= maxBudgetJpy) {
          routes.push({
            route: 'edu',
            label: 'Apple 学生・教職員ストア新品（通年学割）',
            shopName: 'Apple Store (Education)',
            priceJpy: skuEduInfo.eduJpy,
            regularPriceJpy: skuEduInfo.regularJpy,
            savingsJpy: skuEduInfo.savingsJpy,
            isEstimated: false,
            url: eduAppleStoreUrlForCategory(p.category, 'ja'),
          });
        }
        if (skuSaleInfo && skuSaleInfo.effectivePriceJpy <= maxBudgetJpy) {
          routes.push({
            route: 'new_year_sale',
            label: 'Appleの初売り2027 実質目安（ギフトカード還元後）',
            shopName: 'Apple Store',
            priceJpy: skuSaleInfo.effectivePriceJpy,
            appleStorePriceJpy: skuSaleInfo.appleStorePriceJpy,
            giftCardJpy: skuSaleInfo.giftCardJpy,
            isCashDiscount: false,
            isEstimated: false,
            url: appleStoreUrlForCategory(p.category),
          });
        }
        if (includeUsed && usedSnap) {
          if (usedSnap.lowestPrice <= maxBudgetJpy) {
            routes.push({
              route: 'used',
              label: usedSnap.isEstimated
                ? '中古参考推定相場'
                : usedSnap.lowestPlatform === 'yahoo'
                  ? 'Yahoo!中古'
                  : '楽天中古',
              shopName: usedSnap.shopName || null,
              priceJpy: usedSnap.lowestPrice,
              isEstimated: usedSnap.isEstimated,
              url: usedSnap.url,
            });
          }
          if (usedSnap.unusedOffer && usedSnap.unusedOffer.price <= maxBudgetJpy) {
            routes.push({
              route: 'unused',
              label: 'EC未使用品',
              shopName: usedSnap.unusedOffer.shopName || null,
              priceJpy: usedSnap.unusedOffer.price,
              isEstimated: false,
              url: usedSnap.unusedOffer.url,
            });
          }
        }
        if (
          includeCarrierProgram &&
          bestCarrierReturn &&
          bestCarrierReturn.effectiveCost <= maxBudgetJpy
        ) {
          routes.push({
            route: 'program',
            label: `${bestCarrierReturn.carrierLabel} 2年返却`,
            shopName: bestCarrierReturn.carrierLabel,
            programName: bestCarrierReturn.programName,
            mnpApplied: mnp,
            priceJpy: bestCarrierReturn.effectiveCost,
            isEstimated: false,
            url: CARRIER_STORE_URLS[bestCarrierReturn.cid],
          });
        }
      }

      if (routes.length === 0) continue;
      routes.sort((a, b) => a.priceJpy - b.priceJpy);
      const chosen = routes[0];

      const candidate = {
        productId: p.id,
        name: p.name,
        category: p.category,
        releaseDate: p.releaseDate || null,
        isCurrentlySoldNew,
        sku: {
          id: sku.id,
          label: sku.label,
          storage: sku.storage,
          connectivity: sku.connectivity !== '-' ? sku.connectivity : null,
        },
        ...(skuSaleInfo
          ? {
              newYearSale: {
                campaignId: skuSaleInfo.campaignId,
                phase: skuSaleInfo.phase,
                giftCardJpy: skuSaleInfo.giftCardJpy,
                effectivePriceJpy: skuSaleInfo.effectivePriceJpy,
                returnRatePct: skuSaleInfo.returnRatePct,
                isCashDiscount: false,
                specialAirTag: skuSaleInfo.specialAirTag,
                note: skuSaleInfo.note,
              },
            }
          : {}),
        performanceScore: score,
        bestRoute: chosen,
        budgetRemainingJpy: maxBudgetJpy - chosen.priceJpy,
        qualifyingRoutes: routes,
        referencePrices: {
          appleNewPriceJpy: appleNewPrice,
          ...(skuEduInfo?.eduJpy != null ? { appleEduPriceJpy: skuEduInfo.eduJpy } : {}),
          ...(skuSaleInfo ? { newYearSaleEffectivePriceJpy: skuSaleInfo.effectivePriceJpy } : {}),
          usedLowestPriceJpy: usedSnap?.lowestPrice ?? null,
          usedIsEstimated: usedSnap?.isEstimated ?? null,
          unusedPriceJpy: usedSnap?.unusedOffer?.price ?? null,
          carrier2YrReturnLowestJpy: bestCarrierReturn?.effectiveCost ?? null,
        },
      };

      const prev = byProduct.get(p.id);
      if (
        !prev ||
        candidate.performanceScore.total > prev.performanceScore.total ||
        (candidate.performanceScore.total === prev.performanceScore.total &&
          candidate.bestRoute.priceJpy < prev.bestRoute.priceJpy)
      ) {
        byProduct.set(p.id, candidate);
      }
    }
  }

  const allCandidates = Array.from(byProduct.values()).sort(
    (a, b) =>
      b.performanceScore.total - a.performanceScore.total ||
      a.bestRoute.priceJpy - b.bestRoute.priceJpy,
  );

  const ranked = allCandidates.slice(0, limit).map((cand, idx) => ({
    rank: idx + 1,
    ...cand,
  }));

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'search_by_budget',
        affiliateMode,
        maxBudgetJpy,
        category: catCheck.categoryFilter || 'all',
        includeUsed: includeUsed && !onlyNew,
        onlyNew,
        includeEdu,
        includeCarrierProgram: includeCarrierProgram && !onlyNew,
        mnp,
        totalQualifyingModels: allCandidates.length,
        returnedCount: ranked.length,
        limit,
      },
      candidates: ranked,
      ...(nearestNewAboveBudget ? { nearestNewAboveBudget } : {}),
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

async function executeGetNewYearSale(context, args, affiliateMode, moshimoCfg) {
  const catCheck = validateCategoryOption(args?.category);
  if (!catCheck.ok) return toolErrorResult(catCheck.error);

  const rawSort = args?.sortBy != null ? String(args.sortBy).trim().toLowerCase() : 'return_rate';
  const validSorts = new Set(['return_rate', 'gift_card', 'effective_price']);
  if (!validSorts.has(rawSort)) {
    return toolErrorResult(
      `無効な sortBy '${rawSort}' です。指定可能な値: return_rate, gift_card, effective_price`,
    );
  }

  const res = await queryNewYearSaleComparison(context, {
    category: catCheck.categoryFilter || '',
    sortBy: rawSort,
    affiliateMode,
    moshimoCfg,
  });

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'get_new_year_sale',
        affiliateMode,
        phase: res.phase,
        isArchived: res.phase === 'ended',
        category: res.categoryFilter || 'all',
        sortBy: res.sortBy,
        returnedCount: res.items.length,
        uncatalogedCount: res.uncatalogedItems.length,
        notableExclusionCount: res.notableExclusions.length,
        refurbishedUpdatedAt: res.refurbishedUpdatedAt,
        datasetGeneratedAt: res.datasetGeneratedAt,
      },
      campaign: res.campaign,
      items: res.items,
      uncatalogedItems: res.uncatalogedItems,
      notableExclusions: res.notableExclusions,
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

async function executeGetSaleCampaign(context, args, affiliateMode, moshimoCfg) {
  const catCheck = validateCategoryOption(args?.category);
  if (!catCheck.ok) return toolErrorResult(catCheck.error);

  const rawCampaignId =
    args?.campaignId != null && String(args.campaignId).trim() !== ''
      ? String(args.campaignId).trim()
      : 'list';

  const rawSort = args?.sortBy != null ? String(args.sortBy).trim().toLowerCase() : 'return_rate';
  const validSorts = new Set(['return_rate', 'gift_card', 'effective_price', 'total_savings']);
  if (!validSorts.has(rawSort)) {
    return toolErrorResult(
      `無効な sortBy '${rawSort}' です。指定可能な値: return_rate, gift_card, effective_price, total_savings`,
    );
  }

  const rawPeriod = args?.period != null ? String(args.period).trim().toLowerCase() : 'all';
  const validPeriods = new Set(['all', 'latest', 'early', 'full_term', 'march_added']);
  if (!validPeriods.has(rawPeriod)) {
    return toolErrorResult(
      `無効な period '${rawPeriod}' です。指定可能な値: all, latest, early`,
    );
  }

  const res = await querySaleCampaign(context, {
    campaignId: rawCampaignId,
    category: catCheck.categoryFilter || '',
    sortBy: rawSort,
    period: rawPeriod,
    affiliateMode,
    moshimoCfg,
  });

  if (!res.ok) {
    return toolErrorResult(res.message);
  }

  if (res.mode === 'list') {
    return toolSuccessResult({
      affiliateMode,
      meta: {
        tool: 'get_sale_campaign',
        affiliateMode,
        mode: 'list',
        totalCount: res.campaigns.length,
        availableCampaignIds: res.availableCampaignIds,
        hasActiveEvent: Boolean(res.activeEvent),
        datasetGeneratedAt: res.datasetGeneratedAt,
      },
      activeEvent: res.activeEvent ?? null,
      campaigns: res.campaigns,
    });
  }

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'get_sale_campaign',
        affiliateMode,
        mode: 'detail',
        campaignId: res.campaignId,
        phase: res.phase,
        isArchived: res.isArchived,
        isHistoricalArchive: res.isHistoricalArchive,
        comparisonMode: res.comparisonMode,
        category: res.categoryFilter || 'all',
        ...(res.campaign?.type === 'back_to_school' ? { period: res.periodFilter || 'all' } : {}),
        sortBy: res.sortBy,
        returnedCount: res.items.length,
        uncatalogedCount: res.uncatalogedItems.length,
        notableExclusionCount: res.notableExclusions.length,
        ...(res.comparisonMode === 'live_market'
          ? { refurbishedUpdatedAt: res.refurbishedUpdatedAt }
          : {}),
        datasetGeneratedAt: res.datasetGeneratedAt,
      },
      campaign: res.campaign,
      items: res.items,
      uncatalogedItems: res.uncatalogedItems,
      notableExclusions: res.notableExclusions,
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

async function executeGetEduPricing(context, args, affiliateMode, moshimoCfg) {
  const catCheck = validateCategoryOption(args?.category);
  if (!catCheck.ok) return toolErrorResult(catCheck.error);

  const rawCurrency =
    args?.currency != null && String(args.currency).trim() !== ''
      ? String(args.currency).trim().toUpperCase()
      : 'JPY';
  if (rawCurrency !== 'JPY' && rawCurrency !== 'USD') {
    return toolErrorResult(
      `無効な currency '${rawCurrency}' です。指定可能な値: JPY, USD`,
    );
  }

  const rawSort = args?.sortBy != null ? String(args.sortBy).trim().toLowerCase() : 'discount_rate';
  const validSorts = new Set(['discount_rate', 'savings', 'edu_price']);
  if (!validSorts.has(rawSort)) {
    return toolErrorResult(
      `無効な sortBy '${rawSort}' です。指定可能な値: discount_rate, savings, edu_price`,
    );
  }

  const recentCheck = parseOptionalBoolean(args?.recentlyAddedOnly, false, 'recentlyAddedOnly');
  if (!recentCheck.ok) return toolErrorResult(recentCheck.error);

  const res = await queryEduPricing(context, {
    category: catCheck.categoryFilter || '',
    currency: rawCurrency,
    sortBy: rawSort,
    recentlyAddedOnly: recentCheck.value,
    affiliateMode,
    moshimoCfg,
  });

  const payload = transformPayloadAffiliateUrls(
    {
      affiliateMode,
      meta: {
        tool: 'get_edu_pricing',
        affiliateMode,
        currency: res.currency,
        locale: res.locale,
        category: res.categoryFilter || 'all',
        sortBy: res.sortBy,
        ...(res.recentlyAddedOnly ? { recentlyAddedOnly: true } : {}),
        returnedCount: res.items.length,
        eligibleCategories: res.eligibleCategories,
        ...(res.currency === 'JPY'
          ? { refurbishedUpdatedAt: res.refurbishedUpdatedAt }
          : {}),
        latestUsdJpy: res.latestUsdJpy,
        datasetGeneratedAt: res.datasetGeneratedAt,
      },
      eligibilityNote: res.eligibilityNote,
      items: res.items,
    },
    affiliateMode,
    moshimoCfg,
  );

  return toolSuccessResult(payload);
}

/* ============================================================================
 * 4. JSON-RPC 2.0 メソッドディスパッチ ＆ Streamable HTTP リクエストハンドラ
 * ============================================================================ */

async function dispatchToolCall(context, params, auth, moshimoCfg) {
  if (!params || typeof params !== 'object' || typeof params.name !== 'string' || !params.name.trim()) {
    return toolErrorResult(
      "tools/call の params.name にツール名を指定してください。利用可能なツール: search_products, get_product_detail, get_used_prices, get_refurbished_stock, compare_products, search_by_budget, get_new_year_sale, get_sale_campaign, get_edu_pricing",
    );
  }

  const toolName = params.name.trim();
  const rawArgs = params.arguments;
  if (rawArgs !== undefined && rawArgs !== null && (typeof rawArgs !== 'object' || Array.isArray(rawArgs))) {
    return toolErrorResult(
      `ツール '${toolName}' の arguments は JSON オブジェクト形式で指定してください。`,
    );
  }
  const args = rawArgs || {};

  try {
    switch (toolName) {
      case 'search_products':
        return await executeSearchProducts(context, args, auth.affiliateMode, moshimoCfg);
      case 'get_product_detail':
        return await executeGetProductDetail(context, args, auth.affiliateMode, moshimoCfg);
      case 'get_used_prices':
        return await executeGetUsedPrices(context, args, auth.affiliateMode, moshimoCfg);
      case 'get_refurbished_stock':
        return await executeGetRefurbishedStock(context, args, auth.affiliateMode, moshimoCfg);
      case 'compare_products':
        return await executeCompareProducts(context, args, auth.affiliateMode, moshimoCfg);
      case 'search_by_budget':
        return await executeSearchByBudget(context, args, auth.affiliateMode, moshimoCfg);
      case 'get_new_year_sale':
        return await executeGetNewYearSale(context, args, auth.affiliateMode, moshimoCfg);
      case 'get_sale_campaign':
        return await executeGetSaleCampaign(context, args, auth.affiliateMode, moshimoCfg);
      case 'get_edu_pricing':
        return await executeGetEduPricing(context, args, auth.affiliateMode, moshimoCfg);
      default:
        return toolErrorResult(
          `未知のツール '${toolName}' です。利用可能な9ツール: search_products, get_product_detail, get_used_prices, get_refurbished_stock, compare_products, search_by_budget, get_new_year_sale, get_sale_campaign, get_edu_pricing`,
        );
    }
  } catch (err) {
    return toolErrorResult(
      `ツール '${toolName}' の実行中にエラーが発生しました: ${String(err?.message ?? err)}`,
    );
  }
}

async function handleSingleRpcMessage(context, msg, auth, moshimoCfg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32600,
        message: 'Invalid Request: JSON-RPC message must be an object.',
      },
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  const id = hasId ? msg.id : null;

  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || !msg.method.trim()) {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32600,
        message: 'Invalid Request: jsonrpc must be "2.0" and method must be a non-empty string.',
      },
    };
  }

  const method = msg.method.trim();

  // id を持たない通知（notifications/initialized, notifications/cancelled 等）はレスポンス要素を生成しない
  if (!hasId) {
    return null;
  }

  if (method === 'initialize') {
    const requestedVersion = String(msg.params?.protocolVersion ?? '').trim();
    const protocolVersion = SUPPORTED_MCP_PROTOCOL_VERSIONS.includes(requestedVersion)
      ? requestedVersion
      : DEFAULT_MCP_PROTOCOL_VERSION;

    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: {
          tools: {},
        },
        serverInfo: { ...MCP_SERVER_INFO },
        instructions:
          'Apple Price Atlas 公式リモート MCP サーバー（apple.azarin.me）。Apple全8カテゴリの製品検索（search_products）、32項目以上の詳細スペック・4キャリア実質価格・為替分析（get_product_detail）、リアルタイム中古相場（get_used_prices）、認定整備済品在庫（get_refurbished_stock）、2〜4機種の横並び比較（compare_products）、予算上限からの最高スペック逆算検索（search_by_budget）、Appleの初売り2027 損得比較（get_new_year_sale）、歴代セール・新学期学割キャンペーン横断比較（get_sale_campaign）、および学生・教職員向けストア通年学割の日米価格・比較（get_edu_pricing）の全9ツールを利用できます。',
      },
    };
  }

  if (method === 'ping' || method.startsWith('notifications/')) {
    return {
      jsonrpc: '2.0',
      id,
      result: {},
    };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (method === 'tools/call') {
    const callResult = await dispatchToolCall(context, msg.params, auth, moshimoCfg);
    return {
      jsonrpc: '2.0',
      id,
      result: callResult,
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: {
      code: -32601,
      message: `Method not found: ${method}`,
    },
  };
}

function messageBatchContainsToolsCall(parsedBody) {
  if (!parsedBody || typeof parsedBody !== 'object') return false;
  if (Array.isArray(parsedBody)) {
    return parsedBody.some(
      (item) => item && typeof item === 'object' && String(item.method ?? '').trim() === 'tools/call',
    );
  }
  return String(parsedBody.method ?? '').trim() === 'tools/call';
}

/**
 * /api/mcp エンドポイント統合 Web Standard ハンドラ
 */
export async function handleMcpHttpRequest(context) {
  const { request, env } = context;
  const method = String(request.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return mcpOptionsResponse();
  }

  if (method === 'GET' || method === 'DELETE' || method !== 'POST') {
    return mcpMethodNotAllowedResponse(method);
  }

  let rawText = '';
  let parsedBody = null;
  let jsonParseFailed = false;

  try {
    rawText = await request.text();
    parsedBody = JSON.parse(rawText);
  } catch {
    jsonParseFailed = true;
  }

  const shouldConsumeQuota = !jsonParseFailed && messageBatchContainsToolsCall(parsedBody);
  const origin = new URL(request.url).origin;

  // APIキー / OAuthアクセストークン検証（tools/call を含むリクエストのみクォータ・レート制限を消費）
  const auth = await authenticateV1Request(context, {
    consumeQuota: shouldConsumeQuota,
    corsHeaders: MCP_CORS_HEADERS,
    unauthorizedHeaders: {
      'WWW-Authenticate': `Bearer realm="apple-price-atlas", resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
    },
  });
  if (!auth.ok) {
    return auth.response;
  }

  if (jsonParseFailed) {
    return mcpJsonResponse(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: 'Parse error: Invalid JSON body.',
        },
      },
      400,
      auth.rateHeaders,
    );
  }

  const moshimoCfg = injectMoshimoEnv(env);

  // バッチ JSON-RPC リクエスト
  if (Array.isArray(parsedBody)) {
    if (parsedBody.length === 0) {
      return mcpJsonResponse(
        {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32600,
            message: 'Invalid Request: JSON-RPC batch array must not be empty.',
          },
        },
        400,
        auth.rateHeaders,
      );
    }

    const responses = [];
    for (const item of parsedBody) {
      const resItem = await handleSingleRpcMessage(context, item, auth, moshimoCfg);
      if (resItem !== null) {
        responses.push(resItem);
      }
    }

    // すべて通知（id なし）だった場合は HTTP 202 Accepted（ボディなし）
    if (responses.length === 0) {
      return mcpAcceptedResponse(auth.rateHeaders);
    }

    return mcpJsonResponse(responses, 200, auth.rateHeaders);
  }

  // 単一 JSON-RPC リクエストまたは通知
  const singleRes = await handleSingleRpcMessage(context, parsedBody, auth, moshimoCfg);
  if (singleRes === null) {
    return mcpAcceptedResponse(auth.rateHeaders);
  }

  return mcpJsonResponse(singleRes, 200, auth.rateHeaders);
}

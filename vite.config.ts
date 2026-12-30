import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { configureRuntimeEnv, searchRakutenUsedPrice } from './scripts/fetch-live-prices.mjs';
import { MOSHIMO_DEFAULT_AIDS } from './scripts/lib/moshimo.mjs';
import { tryHandleOAuthWellKnownRequest } from './scripts/lib/oauth.mjs';

/**
 * 開発/プレビューサーバー用 API ミドルウェア
 * （本番は Cloudflare Pages Functions: functions/api/*）
 * - /api/used-price : 既存フロントエンド用中古検索
 * - /api/portal/*   : Zero Trust 開発者コンソール（ローカル SQLite D1 互換 DB + DEV_USER_EMAIL 対応）
 * - /api/v1/*       : 外部公開 REST API v1（認証・レート制限・アフィリエイト出し分け対応）
 * - /api/mcp        : 公式リモート MCP サーバー（ステートレス Streamable HTTP / JSON-RPC 2.0）
 */
function usedPriceProxy(envConfig: {
  yahooClientId: string;
  rakutenProxyUrl: string;
  fullEnv: Record<string, string>;
}): Plugin {
  let localDbPromise: Promise<any> | null = null;
  const getLocalDb = () => {
    if (!localDbPromise) {
      localDbPromise = import('./scripts/lib/node-d1-sqlite.mjs').then((m) =>
        m.createLocalD1Database('.wrangler/vite-local-d1.sqlite', 'migrations'),
      );
    }
    return localDbPromise;
  };

  const SPA_INDEX_FALLBACK_PATHS = new Set([
    '/',
    '/event',
    '/events',
    '/hatsuuri_2027',
    '/hatsuuri-2027',
    '/hatsuuri',
    '/hatsuuri_2026',
    '/hatsuuri-2026',
    '/shingakki_2026',
    '/shingakki-2026',
    '/gakusei_2026',
    '/gakusei-2026',
    '/budget',
    '/refurbished',
    '/refurb',
    '/timeline',
    '/fx',
    '/developers',
    '/developer',
    '/portal',
  ]);

  const STORE_PREFIX_RE = /^\/(?:jp-edu|ja-edu|en-edu|us-edu|en|us|jp|ja)(?:\/(.*))?$/i;

  const attachMiddleware = (middlewares: any) => {
    middlewares.use(async (req: any, res: any, next: any) => {
      const rawUrl = String(req.url ?? '');
      const methodUpper = String(req.method || 'GET').toUpperCase();
      if (methodUpper === 'GET' || methodUpper === 'HEAD') {
        try {
          const parsedUrl = new URL(rawUrl, `http://${req.headers?.host || 'localhost:5173'}`);
          const cleanPath = parsedUrl.pathname.replace(/\/+$/, '') || '/';
          const prefMatch = cleanPath.match(STORE_PREFIX_RE);
          if (prefMatch) {
            const subPath = prefMatch[1] ? `/${prefMatch[1].toLowerCase()}` : '/';
            if (
              SPA_INDEX_FALLBACK_PATHS.has(subPath) ||
              subPath === '/terms' ||
              subPath === '/terms/index.html' ||
              subPath === '/privacy' ||
              subPath === '/privacy/index.html'
            ) {
              req.url = `/index.html${parsedUrl.search}`;
              return next();
            }
          } else {
            if (cleanPath !== '/' && SPA_INDEX_FALLBACK_PATHS.has(cleanPath.toLowerCase())) {
              req.url = `/index.html${parsedUrl.search}`;
              return next();
            }
            if (cleanPath === '/terms' || cleanPath === '/terms/index.html') {
              req.url = `/terms/index.html${parsedUrl.search}`;
              return next();
            }
            if (cleanPath === '/privacy' || cleanPath === '/privacy/index.html') {
              req.url = `/privacy/index.html${parsedUrl.search}`;
              return next();
            }
          }
        } catch {
          /* ignore malformed URL */
        }
      }

      if (
        !rawUrl.startsWith('/.well-known') &&
        !rawUrl.startsWith('/api/oauth') &&
        !rawUrl.startsWith('/api/portal') &&
        !rawUrl.startsWith('/api/v1') &&
        !rawUrl.startsWith('/api/mcp') &&
        !rawUrl.startsWith('/api/apply') &&
        !rawUrl.startsWith('/api/application-status') &&
        !rawUrl.startsWith('/api/discord/interactions') &&
        !rawUrl.startsWith('/api/slack/interactions')
      ) {
        return next();
      }
      try {
        const fullUrl = new URL(rawUrl, `http://${req.headers.host || 'localhost:5173'}`);
        const pathname = fullUrl.pathname.replace(/\/+$/, '') || '/';
        const method = String(req.method || 'GET').toUpperCase();

        const chunks: Buffer[] = [];
        if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
          for await (const ch of req) {
            chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
          }
        }
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers || {})) {
          if (Array.isArray(v)) headers.set(k, v.join(', '));
          else if (typeof v === 'string') headers.set(k, v);
        }
        const webReq = new Request(fullUrl.toString(), {
          method,
          headers,
          body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
        });

        // OAuth 2.1 / OIDC / Protected Resource Well-Known メタデータを本番 _middleware.js と同様に最優先返却
        const wellKnownRes = tryHandleOAuthWellKnownRequest(webReq);
        if (wellKnownRes) {
          res.statusCode = wellKnownRes.status;
          wellKnownRes.headers.forEach((val, key) => {
            res.setHeader(key, val);
          });
          const wkBuf = Buffer.from(await wellKnownRes.arrayBuffer());
          res.end(wkBuf);
          return;
        }

        const db = await getLocalDb();

        const runtimeEnv = {
          ...envConfig.fullEnv,
          YAHOO_CLIENT_ID: envConfig.yahooClientId || envConfig.fullEnv.YAHOO_CLIENT_ID || '',
          RAKUTEN_PROXY_URL: envConfig.rakutenProxyUrl || envConfig.fullEnv.RAKUTEN_PROXY_URL || '',
          OWNER_EMAIL: envConfig.fullEnv.OWNER_EMAIL || 'owner@example.com',
          DEV_USER_EMAIL: envConfig.fullEnv.DEV_USER_EMAIL || envConfig.fullEnv.OWNER_EMAIL || 'owner@example.com',
          DB: db,
        };

        let mod: any = null;
        let params: Record<string, string> = {};

        if (pathname === '/api/apply') {
          mod = await import('./functions/api/apply.js');
        } else if (pathname === '/api/application-status') {
          mod = await import('./functions/api/application-status.js');
        } else if (pathname === '/api/discord/interactions') {
          mod = await import('./functions/api/discord/interactions.js');
        } else if (pathname === '/api/slack/interactions') {
          mod = await import('./functions/api/slack/interactions.js');
        } else if (pathname === '/api/oauth/register') {
          mod = await import('./functions/api/oauth/register.js');
        } else if (pathname === '/api/oauth/authorize') {
          mod = await import('./functions/api/oauth/authorize.js');
        } else if (pathname === '/api/oauth/token') {
          mod = await import('./functions/api/oauth/token.js');
        } else if (pathname === '/api/oauth/revoke') {
          mod = await import('./functions/api/oauth/revoke.js');
        } else if (pathname === '/api/portal/me') {
          mod = await import('./functions/api/portal/me.js');
        } else if (pathname === '/api/portal/login') {
          mod = await import('./functions/api/portal/login.js');
        } else if (pathname === '/api/portal/oauth-approve') {
          mod = await import('./functions/api/portal/oauth-approve.js');
        } else if (pathname === '/api/portal/applications') {
          mod = await import('./functions/api/portal/applications.js');
        } else if (pathname === '/api/portal/sync-access') {
          mod = await import('./functions/api/portal/sync-access.js');
        } else if (pathname === '/api/portal/keys') {
          mod = await import('./functions/api/portal/keys/index.js');
        } else if (pathname.startsWith('/api/portal/keys/')) {
          params = { id: pathname.slice('/api/portal/keys/'.length) };
          mod = await import('./functions/api/portal/keys/[id].js');
        } else if (pathname === '/api/portal/users') {
          mod = await import('./functions/api/portal/users/index.js');
        } else if (pathname.startsWith('/api/portal/users/')) {
          params = { email: pathname.slice('/api/portal/users/'.length) };
          mod = await import('./functions/api/portal/users/[email].js');
        } else if (pathname === '/api/v1/products') {
          mod = await import('./functions/api/v1/products/index.js');
        } else if (pathname.startsWith('/api/v1/products/')) {
          params = { id: pathname.slice('/api/v1/products/'.length) };
          mod = await import('./functions/api/v1/products/[id].js');
        } else if (pathname === '/api/v1/used-price') {
          mod = await import('./functions/api/v1/used-price.js');
        } else if (pathname === '/api/v1/refurbished') {
          mod = await import('./functions/api/v1/refurbished.js');
        } else if (pathname === '/api/v1/new-year-sale') {
          mod = await import('./functions/api/v1/new-year-sale.js');
        } else if (pathname === '/api/v1/campaigns') {
          mod = await import('./functions/api/v1/campaigns.js');
        } else if (pathname === '/api/v1/edu-pricing') {
          mod = await import('./functions/api/v1/edu-pricing.js');
        } else if (pathname === '/api/mcp') {
          mod = await import('./functions/api/mcp.js');
        } else {
          return next();
        }

        const handlerName = `onRequest${method[0]}${method.slice(1).toLowerCase()}`;
        const handler = mod[handlerName] || mod.onRequest;
        if (typeof handler !== 'function') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: `Method ${method} Not Allowed` }));
          return;
        }

        const webRes: Response = await handler({
          request: webReq,
          env: runtimeEnv,
          params,
          waitUntil: (p: Promise<unknown>) => {
            Promise.resolve(p).catch(() => {});
          },
        });

        res.statusCode = webRes.status;
        webRes.headers.forEach((val, key) => {
          res.setHeader(key, val);
        });
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.end(buf);
      } catch (err: any) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: err?.message ?? 'Internal Dev API Error' }));
      }
    });

    middlewares.use('/api/used-price', async (req: any, res: any) => {
      try {
        const fullUrl = new URL(req.url ?? '', `http://${req.headers?.host || 'localhost:5173'}`);
        if (!fullUrl.pathname.startsWith('/api/used-price')) {
          fullUrl.pathname = '/api/used-price';
        }
        const webReq = new Request(fullUrl.toString(), { method: 'GET' });
        const mod = await import('./functions/api/used-price.js');
        const webRes: Response = await mod.onRequestGet({
          request: webReq,
          env: {
            ...envConfig.fullEnv,
            YAHOO_CLIENT_ID: envConfig.yahooClientId,
            RAKUTEN_PROXY_URL: envConfig.rakutenProxyUrl,
          },
          waitUntil: (p: Promise<unknown>) => {
            Promise.resolve(p).catch(() => {});
          },
        });
        res.statusCode = webRes.status;
        webRes.headers.forEach((val, key) => {
          res.setHeader(key, val);
        });
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.end(buf);
      } catch (err: any) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: err?.message ?? 'Internal Error' }));
      }
    });
  };

  return {
    name: 'used-price-proxy',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

// base './' = GitHub Pages / Cloudflare Pages どちらでも動く相対パス
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const pick = (...keys: string[]) =>
    keys.map((k) => String(process.env[k] || env[k] || '').trim()).find(Boolean) ?? '';

  const yahooClientId = pick('YAHOO_CLIENT_ID', 'YAHOO_APP_ID', 'VITE_YAHOO_CLIENT_ID', 'VITE_YAHOO_APP_ID');
  const rakutenProxyUrl = pick('RAKUTEN_PROXY_URL');
  // もしもアフィリエイト a_id（MOSHIMO_* / VITE_MOSHIMO_* どちらでも可・リンクに含まれる公開値）
  // 未設定時は既定の提携ID（楽天市場: 5900939 / Yahoo!: 5900940 / Amazon: 未提携のため空）
  const moshimoRakutenAid = pick('VITE_MOSHIMO_RAKUTEN_AID', 'MOSHIMO_RAKUTEN_AID') || MOSHIMO_DEFAULT_AIDS.rakutenAid;
  const moshimoYahooAid = pick('VITE_MOSHIMO_YAHOO_AID', 'MOSHIMO_YAHOO_AID') || MOSHIMO_DEFAULT_AIDS.yahooAid;
  const moshimoAmazonAid = pick('VITE_MOSHIMO_AMAZON_AID', 'MOSHIMO_AMAZON_AID') || MOSHIMO_DEFAULT_AIDS.amazonAid;

  // dev サーバー内（Node 側）の共通ユーティリティにも同じ値を注入
  configureRuntimeEnv({
    YAHOO_CLIENT_ID: yahooClientId,
    RAKUTEN_PROXY_URL: rakutenProxyUrl,
    MOSHIMO_RAKUTEN_AID: moshimoRakutenAid,
    MOSHIMO_YAHOO_AID: moshimoYahooAid,
    MOSHIMO_AMAZON_AID: moshimoAmazonAid,
  });

  return {
    base: '/',
    envPrefix: ['VITE_', 'YAHOO_', 'MOSHIMO_'],
    define: {
      'import.meta.env.YAHOO_APP_ID': JSON.stringify(yahooClientId),
      'import.meta.env.YAHOO_CLIENT_ID': JSON.stringify(yahooClientId),
      'import.meta.env.VITE_MOSHIMO_RAKUTEN_AID': JSON.stringify(moshimoRakutenAid),
      'import.meta.env.VITE_MOSHIMO_YAHOO_AID': JSON.stringify(moshimoYahooAid),
      'import.meta.env.VITE_MOSHIMO_AMAZON_AID': JSON.stringify(moshimoAmazonAid),
      'import.meta.env.MOSHIMO_RAKUTEN_AID': JSON.stringify(moshimoRakutenAid),
      'import.meta.env.MOSHIMO_YAHOO_AID': JSON.stringify(moshimoYahooAid),
      'import.meta.env.MOSHIMO_AMAZON_AID': JSON.stringify(moshimoAmazonAid),
    },
    plugins: [react(), usedPriceProxy({ yahooClientId, rakutenProxyUrl, fullEnv: env })],
    build: {
      rollupOptions: {
        input: {
          main: 'index.html',
          privacy: 'privacy/index.html',
          terms: 'terms/index.html',
        },
      },
    },
  };
});

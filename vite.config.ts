import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { configureRuntimeEnv } from './scripts/fetch-live-prices.mjs';
import { MOSHIMO_DEFAULT_AIDS } from './scripts/lib/moshimo.mjs';
import { tryHandleOAuthWellKnownRequest } from './scripts/lib/oauth.mjs';
import {
  createApiNotFoundResponse,
  isKnownWebRoutePathname,
  localizeNotFoundHtml,
} from './scripts/lib/routes.mjs';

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

  const STATIC_ASSET_EXT_RE =
    /\.(?:js|mjs|cjs|ts|tsx|jsx|css|map|json|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|txt|xml|webmanifest|pdf|mp4|webm|mp3|wav|zip)$/i;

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

  const sendWebResponse = async (res: any, webRes: Response, methodUpper: string) => {
    res.statusCode = webRes.status;
    webRes.headers.forEach((val, key) => {
      res.setHeader(key, val);
    });
    if (methodUpper === 'HEAD') {
      res.end();
      return;
    }
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.end(buf);
  };

  const attachMiddleware = (
    middlewares: any,
    options: { devServer?: ViteDevServer; previewServer?: PreviewServer } = {},
  ) => {
    middlewares.use(async (req: any, res: any, next: any) => {
      const rawUrl = String(req.url ?? '');
      const methodUpper = String(req.method || 'GET').toUpperCase();

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl, `http://${req.headers?.host || 'localhost:5173'}`);
      } catch {
        return next();
      }

      const rawPathname = parsedUrl.pathname || '/';
      const cleanPath = rawPathname.replace(/\/+$/, '') || '/';

      const isWellKnown =
        rawPathname === '/.well-known' || rawPathname.startsWith('/.well-known/');
      const isApiPath = cleanPath === '/api' || cleanPath.startsWith('/api/');

      // /api/used-price は直下の専用ミドルウェアで処理するため素通し
      if (cleanPath === '/api/used-price') {
        return next();
      }

      // 1) Web の GET / HEAD リクエスト（既知ルート 200 SPAフォールバック ＆ 未知ルート HTTP 404 SPA応答）
      if (!isWellKnown && !isApiPath && (methodUpper === 'GET' || methodUpper === 'HEAD')) {
        const isViteInternal =
          rawPathname.startsWith('/@') ||
          rawPathname.startsWith('/__vite') ||
          rawPathname.startsWith('/src/') ||
          rawPathname.startsWith('/node_modules/');
        const isStaticDir =
          rawPathname === '/assets' ||
          rawPathname.startsWith('/assets/') ||
          rawPathname.startsWith('/cdn-cgi/');
        const lastSegment = rawPathname.split('/').pop() || '';
        const isStaticFileExt =
          STATIC_ASSET_EXT_RE.test(rawPathname) ||
          (lastSegment.includes('.') && !/\.html?$/i.test(lastSegment));
        const secFetchDest = String(req.headers?.['sec-fetch-dest'] || '')
          .trim()
          .toLowerCase();
        const isSubresource = Boolean(secFetchDest && NON_DOCUMENT_DESTINATIONS.has(secFetchDest));
        const acceptHeader = String(req.headers?.['accept'] || '')
          .trim()
          .toLowerCase();
        const acceptsHtmlOrAny =
          !acceptHeader || acceptHeader.includes('text/html') || acceptHeader.includes('*/*');

        if (!isViteInternal && !isStaticDir && !isStaticFileExt && !isSubresource && acceptsHtmlOrAny) {
          if (isKnownWebRoutePathname(rawPathname)) {
            if (cleanPath === '/terms' || cleanPath === '/terms/index.html') {
              req.url = `/terms/index.html${parsedUrl.search}`;
              return next();
            }
            if (cleanPath === '/privacy' || cleanPath === '/privacy/index.html') {
              req.url = `/privacy/index.html${parsedUrl.search}`;
              return next();
            }
            if (cleanPath !== '/') {
              req.url = `/index.html${parsedUrl.search}`;
              return next();
            }
            return next();
          }

          // 未知の Web パス: SPA の /index.html シェルを status 404 + X-Robots-Tag: noindex, nofollow で返却
          try {
            if (options.devServer) {
              const indexFile = path.resolve(options.devServer.config.root, 'index.html');
              const rawHtml = await fs.promises.readFile(indexFile, 'utf-8');
              const transformed = await options.devServer.transformIndexHtml(
                '/index.html',
                rawHtml,
                req.originalUrl || rawUrl,
              );
              const finalHtml = localizeNotFoundHtml(transformed, rawPathname);
              res.writeHead(404, 'Not Found', {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Robots-Tag': 'noindex, nofollow',
              });
              res.end(methodUpper === 'HEAD' ? undefined : finalHtml);
              return;
            }

            if (options.previewServer) {
              const outDir = path.resolve(
                options.previewServer.config.root,
                options.previewServer.config.build.outDir,
              );
              const distIndex = path.resolve(outDir, 'index.html');
              if (fs.existsSync(distIndex)) {
                const rawHtml = await fs.promises.readFile(distIndex, 'utf-8');
                const finalHtml = localizeNotFoundHtml(rawHtml, rawPathname);
                res.writeHead(404, 'Not Found', {
                  'Content-Type': 'text/html; charset=utf-8',
                  'Cache-Control': 'no-store',
                  'X-Robots-Tag': 'noindex, nofollow',
                });
                res.end(methodUpper === 'HEAD' ? undefined : finalHtml);
                return;
              }
            }
          } catch {
            /* ファイル直読み失敗時は下の writeHead フック経由フォールバックへ */
          }

          delete req.headers['if-none-match'];
          delete req.headers['if-modified-since'];
          req.url = `/index.html${parsedUrl.search}`;
          res.statusCode = 404;
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
          const origWriteHead = res.writeHead.bind(res);
          res.writeHead = function (_code: number, arg2?: any, arg3?: any) {
            const hdrs = typeof arg2 === 'object' && arg2 !== null ? arg2 : arg3;
            if (hdrs && typeof hdrs === 'object' && !Array.isArray(hdrs)) {
              delete hdrs['etag'];
              delete hdrs['ETag'];
              hdrs['Cache-Control'] = 'no-store';
              hdrs['X-Robots-Tag'] = 'noindex, nofollow';
            }
            res.removeHeader('ETag');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Robots-Tag', 'noindex, nofollow');
            if (typeof arg2 === 'string') {
              return origWriteHead(404, 'Not Found', arg3);
            }
            return origWriteHead(404, arg2);
          };
          return next();
        }
      }

      if (!isWellKnown && !isApiPath) {
        return next();
      }

      try {
        const fullUrl = parsedUrl;
        const pathname = cleanPath;
        const method = methodUpper;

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
          await sendWebResponse(res, wellKnownRes, method);
          return;
        }
        if (isWellKnown) {
          return next();
        }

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
          const rest = pathname.slice('/api/portal/keys/'.length);
          if (rest && !rest.includes('/')) {
            params = { id: rest };
            mod = await import('./functions/api/portal/keys/[id].js');
          }
        } else if (pathname === '/api/portal/users') {
          mod = await import('./functions/api/portal/users/index.js');
        } else if (pathname.startsWith('/api/portal/users/')) {
          const rest = pathname.slice('/api/portal/users/'.length);
          if (rest && !rest.includes('/')) {
            params = { email: rest };
            mod = await import('./functions/api/portal/users/[email].js');
          }
        } else if (pathname === '/api/refurbished') {
          mod = await import('./functions/api/refurbished.js');
        } else if (pathname === '/api/v1/products') {
          mod = await import('./functions/api/v1/products/index.js');
        } else if (pathname.startsWith('/api/v1/products/')) {
          const rest = pathname.slice('/api/v1/products/'.length);
          if (rest && !rest.includes('/')) {
            params = { id: rest };
            mod = await import('./functions/api/v1/products/[id].js');
          }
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
        }

        // どのハンドラにも一致しない /api または /api/* は HTML フォールバックさせず JSON 404 を返却
        if (!mod) {
          const notFoundRes = createApiNotFoundResponse(webReq);
          await sendWebResponse(res, notFoundRes, method);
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

        await sendWebResponse(res, webRes, method);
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
      attachMiddleware(server.middlewares, { devServer: server });
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares, { previewServer: server });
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

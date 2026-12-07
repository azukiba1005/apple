// Cloudflare Pages Function: POST /api/discord/interactions（※Cloudflare Access 保護外の公開パス）
// Discord Developer Portal の Interactions Endpoint URL として登録し、1つの Discord Application で
// Apple Price Atlas と azarin.me 統合CMS の双方を処理する：
// 1) Web Crypto API (Ed25519) による厳密な署名検証（rawBody を保持）
// 2) PING (type=1) への即時 PONG 応答
// 3) azarin.me 統合CMS 宛てインタラクション（custom_id が az_inq: / az_cms:、または /azarin コマンド）の
//    署名ヘッダー付き透過プロキシ転送（3秒制限対応）
// 4) Apple Price Atlas の［承認してAccessに追加］［却下する］ボタン (type=3) 押下時の
//    D1更新＋Cloudflare Access同期＋承認メール送信＋メッセージ即時更新
import { isPlaceholderConfigValue, readEnv } from '../../../scripts/lib/api-platform.mjs';
import {
  reviewApiApplication,
  verifyDiscordEd25519Signature,
} from '../../../scripts/lib/approval.mjs';

export const DEFAULT_AZARIN_CMS_INTERACTIONS_URL = 'https://azarin.me/api/discord/interactions';
export const AZARIN_PROXY_TIMEOUT_MS = 2600;
export const AZARIN_CUSTOM_ID_PREFIXES = Object.freeze(['az_inq:', 'az_cms:']);
export const AZARIN_COMMAND_NAME = 'azarin';

const INTERACTION_PING = 1;
const INTERACTION_APPLICATION_COMMAND = 2;
const INTERACTION_MESSAGE_COMPONENT = 3;
const INTERACTION_APPLICATION_COMMAND_AUTOCOMPLETE = 4;
const INTERACTION_MODAL_SUBMIT = 5;

const RESPONSE_PONG = 1;
const RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE = 4;
const RESPONSE_DEFERRED_UPDATE_MESSAGE = 6;
const RESPONSE_UPDATE_MESSAGE = 7;
const RESPONSE_APPLICATION_COMMAND_AUTOCOMPLETE_RESULT = 8;
const EPHEMERAL_FLAG = 64;

function discordJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * azarin.me 統合CMS 側が担当する Discord インタラクションかどうかを判定する。
 * - ボタン / セレクトメニュー (type=3) または モーダル送信 (type=5) で custom_id が az_inq: / az_cms: で始まるもの
 * - スラッシュコマンド (type=2) または オートコンプリート (type=4) で data.name === 'azarin' のもの
 */
export function isAzarinCmsInteraction(interaction) {
  const type = interaction?.type;
  if (type === INTERACTION_MESSAGE_COMPONENT || type === INTERACTION_MODAL_SUBMIT) {
    const customId = typeof interaction?.data?.custom_id === 'string' ? interaction.data.custom_id : '';
    return AZARIN_CUSTOM_ID_PREFIXES.some((prefix) => customId.startsWith(prefix));
  }
  if (
    type === INTERACTION_APPLICATION_COMMAND ||
    type === INTERACTION_APPLICATION_COMMAND_AUTOCOMPLETE
  ) {
    return interaction?.data?.name === AZARIN_COMMAND_NAME;
  }
  return false;
}

export function resolveAzarinInteractionsUrl(env) {
  const configured = readEnv(env, 'AZARIN_CMS_INTERACTIONS_URL');
  if (!isPlaceholderConfigValue(configured)) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      /* invalid URL -> fallback to default */
    }
  }
  return DEFAULT_AZARIN_CMS_INTERACTIONS_URL;
}

function isSameCanonicalSite(hostA, hostB) {
  const cleanA = String(hostA ?? '').toLowerCase().replace(/^www\./, '');
  const cleanB = String(hostB ?? '').toLowerCase().replace(/^www\./, '');
  return Boolean(cleanA) && cleanA === cleanB;
}

/**
 * azarin.me 統合CMS 側の Interactions エンドポイントへ生ボディ・Ed25519署名ヘッダーを保ったまま透過転送する。
 */
export async function forwardInteractionToAzarinCms({
  request,
  env,
  rawBody,
  signatureHex,
  timestamp,
  interaction,
  timeoutMs = AZARIN_PROXY_TIMEOUT_MS,
}) {
  if (request.headers.get('X-Discord-Forwarded-By') === 'apple-price-atlas') {
    return discordJson({ error: 'Forwarding loop detected' }, 508);
  }

  const targetUrl = resolveAzarinInteractionsUrl(env);
  let targetUrlObj;
  try {
    targetUrlObj = new URL(targetUrl);
    const currentUrlObj = new URL(request.url);
    if (
      targetUrlObj.origin === currentUrlObj.origin &&
      targetUrlObj.pathname.replace(/\/+$/, '') === currentUrlObj.pathname.replace(/\/+$/, '')
    ) {
      return discordJson({ error: 'AZARIN_CMS_INTERACTIONS_URL points to self' }, 508);
    }
  } catch {
    return discordJson({ error: 'Invalid AZARIN_CMS_INTERACTIONS_URL' }, 500);
  }

  const forwardHeaders = new Headers({
    'Content-Type': request.headers.get('Content-Type') || 'application/json',
    'X-Signature-Ed25519': signatureHex,
    'X-Signature-Timestamp': timestamp,
    'X-Discord-Forwarded-By': 'apple-price-atlas',
  });

  const userAgent = request.headers.get('User-Agent');
  if (userAgent) {
    forwardHeaders.set('User-Agent', userAgent);
  }

  const accessClientId = readEnv(env, 'AZARIN_CF_ACCESS_CLIENT_ID');
  const accessClientSecret = readEnv(env, 'AZARIN_CF_ACCESS_CLIENT_SECRET');
  if (
    !isPlaceholderConfigValue(accessClientId) &&
    !isPlaceholderConfigValue(accessClientSecret)
  ) {
    forwardHeaders.set('CF-Access-Client-Id', accessClientId);
    forwardHeaders.set('CF-Access-Client-Secret', accessClientSecret);
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let upstreamRes = await fetch(targetUrl, {
      method: 'POST',
      headers: forwardHeaders,
      body: rawBody,
      redirect: 'manual',
      signal: controller.signal,
    });

    // azarin.me <-> www.azarin.me 等の正規化リダイレクトのみ POST + rawBody + 署名ヘッダーを維持して1回追跡
    // （外部の *.cloudflareaccess.com 等へは認証ヘッダー漏洩防止のためリダイレクトしない）
    if ([301, 302, 307, 308].includes(upstreamRes.status)) {
      const location = upstreamRes.headers.get('Location');
      if (location) {
        const nextUrlObj = new URL(location, targetUrl);
        if (
          (nextUrlObj.protocol === 'https:' || nextUrlObj.protocol === 'http:') &&
          isSameCanonicalSite(targetUrlObj.hostname, nextUrlObj.hostname)
        ) {
          upstreamRes = await fetch(nextUrlObj.toString(), {
            method: 'POST',
            headers: forwardHeaders,
            body: rawBody,
            redirect: 'manual',
            signal: controller.signal,
          });
        } else {
          console.error(
            JSON.stringify({
              level: 'error',
              event: 'azarin_discord_proxy_cross_origin_redirect_blocked',
              status: upstreamRes.status,
              redirectHost: nextUrlObj.hostname,
            }),
          );
        }
      }
    }

    const resHeaders = new Headers();
    resHeaders.set(
      'Content-Type',
      upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8',
    );
    resHeaders.set('Cache-Control', 'no-store');

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: resHeaders,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'azarin_discord_proxy_failed',
        targetUrl,
        interactionType: interaction?.type ?? null,
        message: String(err?.message ?? err),
      }),
    );

    if (interaction?.type === INTERACTION_APPLICATION_COMMAND_AUTOCOMPLETE) {
      return discordJson({
        type: RESPONSE_APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
        data: { choices: [] },
      });
    }

    return discordJson({
      type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: EPHEMERAL_FLAG,
        content:
          '⚠️ azarin.me CMS へのインタラクション転送がタイムアウトまたは失敗しました。しばらくしてから再度お試しください。',
      },
    });
  } finally {
    clearTimeout(timerId);
  }
}

function parseIdSet(raw) {
  const s = String(raw ?? '').trim();
  if (isPlaceholderConfigValue(s)) return new Set();
  return new Set(
    s
      .split(/[\s,]+/)
      .map((v) => v.trim())
      .filter(Boolean),
  );
}

function isDiscordMemberAuthorized(interaction, env) {
  const allowedUserIds = parseIdSet(readEnv(env, 'DISCORD_ADMIN_USER_IDS'));
  const allowedRoleIds = parseIdSet(readEnv(env, 'DISCORD_ALLOWED_ROLE_ID'));

  // どちらも未設定の場合はチャンネル閲覧・押下権限を持つメンバーを許可
  if (allowedUserIds.size === 0 && allowedRoleIds.size === 0) {
    return true;
  }

  const userObj = interaction?.member?.user || interaction?.user || {};
  const userId = String(userObj.id ?? '').trim();
  const memberRoles = Array.isArray(interaction?.member?.roles)
    ? interaction.member.roles.map((r) => String(r).trim())
    : [];

  if (userId && allowedUserIds.has(userId)) return true;
  if (memberRoles.some((r) => allowedRoleIds.has(r))) return true;
  return false;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const publicKeyHex = readEnv(env, 'DISCORD_PUBLIC_KEY');
  if (isPlaceholderConfigValue(publicKeyHex)) {
    return discordJson({ error: 'DISCORD_PUBLIC_KEY is not configured' }, 401);
  }

  const signatureHex = request.headers.get('X-Signature-Ed25519') || '';
  const timestamp = request.headers.get('X-Signature-Timestamp') || '';
  const rawBody = await request.text();

  const validSig = await verifyDiscordEd25519Signature({
    rawBody,
    signatureHex,
    timestamp,
    publicKeyHex,
  });

  if (!validSig) {
    return discordJson({ error: 'Invalid request signature' }, 401);
  }

  let interaction;
  try {
    interaction = JSON.parse(rawBody);
  } catch {
    return discordJson({ error: 'Invalid JSON payload' }, 400);
  }

  // 1) Discord Developer Portal の URL 登録検証用 PING → PONG
  if (interaction?.type === INTERACTION_PING) {
    return discordJson({ type: RESPONSE_PONG });
  }

  // 2) azarin.me 統合CMS 担当インタラクション（az_inq:* / az_cms:* / /azarin）は生ボディ＋署名ヘッダーのまま透過転送
  if (isAzarinCmsInteraction(interaction)) {
    return forwardInteractionToAzarinCms({
      request,
      env,
      rawBody,
      signatureHex,
      timestamp,
      interaction,
    });
  }

  // 3) Apple Price Atlas 用 インタラクティブボタン押下 (MESSAGE_COMPONENT)
  if (interaction?.type === INTERACTION_MESSAGE_COMPONENT) {
    if (!env?.DB) {
      return discordJson({
        type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: EPHEMERAL_FLAG,
          content: '⚠️ Cloudflare D1 (DB) バインディングが未設定のため処理できません。',
        },
      });
    }

    if (!isDiscordMemberAuthorized(interaction, env)) {
      return discordJson({
        type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: EPHEMERAL_FLAG,
          content:
            '⛔ この申請を承認・却下する権限がありません（DISCORD_ADMIN_USER_IDS / DISCORD_ALLOWED_ROLE_ID 制限）。',
        },
      });
    }

    const customId = String(interaction?.data?.custom_id ?? '');
    const match = customId.match(/^(approve_app|reject_app):([0-9a-fA-F-]{8,})$/);
    if (!match) {
      return discordJson({
        type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: EPHEMERAL_FLAG,
          content: `⚠️ 未対応のボタン操作です (${customId})。`,
        },
      });
    }

    const action = match[1] === 'approve_app' ? 'approve' : 'reject';
    const applicationId = match[2];
    const discordUser = interaction?.member?.user || interaction?.user || {};
    const actorName =
      discordUser.global_name || discordUser.username || discordUser.id || 'discord-admin';
    const reviewerLabel = `Discord:${actorName}`;
    const originUrl = new URL(request.url).origin;

    const reviewPromise = reviewApiApplication({
      db: env.DB,
      env,
      applicationId,
      action,
      reviewerLabel,
      source: 'discord',
      originUrl,
    });

    // Discord の 3秒タイムアウト制約対策:
    // 2.1秒以内に完了すれば即座に type:7 (UPDATE_MESSAGE) でワンショット更新、
    // 万一 Access API 通信が長引いた場合は type:6 (DEFERRED_UPDATE_MESSAGE) を返して waitUntil で元メッセージを更新
    const timeoutSymbol = Symbol('timeout');
    const raced = await Promise.race([
      reviewPromise,
      new Promise((resolve) => setTimeout(() => resolve(timeoutSymbol), 2100)),
    ]);

    if (raced === timeoutSymbol) {
      const followupPromise = reviewPromise
        .then(async (result) => {
          if (!interaction.application_id || !interaction.token) return;
          const webhookPatchUrl = `https://discord.com/api/v10/webhooks/${encodeURIComponent(interaction.application_id)}/${encodeURIComponent(interaction.token)}/messages/@original`;
          if (result.ok && result.discordPayload) {
            await fetch(webhookPatchUrl, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(result.discordPayload),
            });
          }
        })
        .catch((err) => {
          console.error('[error] Deferred Discord interaction update failed:', err);
        });

      if (typeof context.waitUntil === 'function') {
        context.waitUntil(followupPromise);
      }
      return discordJson({ type: RESPONSE_DEFERRED_UPDATE_MESSAGE });
    }

    if (!raced.ok) {
      return discordJson({
        type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: EPHEMERAL_FLAG,
          content: `⚠️ ${raced.error || '審査処理に失敗しました。'}`,
        },
      });
    }

    return discordJson({
      type: RESPONSE_UPDATE_MESSAGE,
      data: raced.discordPayload,
    });
  }

  return discordJson({ error: 'Unsupported interaction type' }, 400);
}

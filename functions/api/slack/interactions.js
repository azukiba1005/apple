// Cloudflare Pages Function: POST /api/slack/interactions（※Cloudflare Access 保護外の公開パス）
// Slack App の Interactivity & Shortcuts > Request URL として登録し、
// Apple Price Atlas の API利用申請ボタン審査（承認 / 却下）を処理する：
// 1) Web Crypto API (HMAC-SHA256 + 定数時間比較 + ±300秒リプレイ防止) による厳密な署名検証
// 2) Slack URL Verification (type="url_verification") への即時 challenge 応答
// 3) 同一 Slack App を共有する azarin.me 統合CMS 宛てインタラクション（az_inq:* / az_cms:* / /azarin）の透過中継
// 4) Slack の 3秒タイムアウト制約を回避するため即時 HTTP 200 で ACK し、
//    D1更新・Cloudflare Accessポリシー同期・Resend承認メール送信・Slackメッセージ更新を context.waitUntil() で非同期実行
import { isPlaceholderConfigValue, readEnv } from '../../../scripts/lib/api-platform.mjs';
import { reviewApiApplication } from '../../../scripts/lib/approval.mjs';
import {
  postSlackInteractionResponseUrl,
  resolveSlackSigningSecret,
  SLACK_ACTION_APPROVE_APP,
  SLACK_ACTION_OPEN_PORTAL,
  SLACK_ACTION_REJECT_APP,
  updateSlackMessageOnReview,
  verifySlackSignature,
} from '../../../scripts/lib/slack.mjs';

export const DEFAULT_AZARIN_CMS_SLACK_INTERACTIONS_URL =
  'https://azarin.me/api/slack/interactions';
export const AZARIN_SLACK_PROXY_TIMEOUT_MS = 2600;
export const AZARIN_SLACK_RELAY_USER_AGENT = 'AzarinSecretarySlackRelay/1.0';
export const AZARIN_SLACK_ID_PREFIXES = Object.freeze(['az_inq:', 'az_cms:', 'azarin_']);
export const AZARIN_SLACK_COMMAND = '/azarin';

function slackJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function slackAck() {
  return new Response('', {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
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

export function isSlackMemberAuthorized(payload, env) {
  const allowedUserIds = parseIdSet(readEnv(env, 'SLACK_ADMIN_USER_IDS'));
  // 未設定時は非公開管理チャンネルの閲覧・ボタン押下権限を持つメンバーを許可
  if (allowedUserIds.size === 0) return true;

  const userId = String(payload?.user?.id ?? '').trim();
  return Boolean(userId && allowedUserIds.has(userId));
}

/**
 * Slack からのリクエストボディ（application/x-www-form-urlencoded または application/json）を解析する
 */
export function parseSlackRequestPayload(rawBody, contentType = '') {
  const ct = String(contentType ?? '').toLowerCase();
  const trimmed = String(rawBody ?? '').trim();

  if (ct.includes('application/json') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    return { kind: 'json', payload: parsed };
  }

  const params = new URLSearchParams(rawBody);
  const payloadRaw = params.get('payload');
  if (payloadRaw) {
    return { kind: 'interactive', payload: JSON.parse(payloadRaw) };
  }

  if (params.has('command')) {
    return {
      kind: 'slash_command',
      payload: {
        type: 'slash_command',
        command: params.get('command') || '',
        text: params.get('text') || '',
        response_url: params.get('response_url') || '',
        user: {
          id: params.get('user_id') || '',
          username: params.get('user_name') || '',
        },
        channel: {
          id: params.get('channel_id') || '',
        },
      },
    };
  }

  throw new Error('Unsupported Slack request body format');
}

/**
 * 同一 Slack App を共有する azarin.me 統合CMS 側のインタラクションかどうかを判定する
 */
export function isAzarinCmsSlackInteraction(payload) {
  if (!payload || typeof payload !== 'object') return false;

  if (payload.type === 'slash_command') {
    return String(payload.command ?? '').trim().toLowerCase() === AZARIN_SLACK_COMMAND;
  }

  const callbackId = String(
    payload.callback_id || payload.view?.callback_id || '',
  ).trim();
  if (AZARIN_SLACK_ID_PREFIXES.some((p) => callbackId.startsWith(p))) {
    return true;
  }

  if (Array.isArray(payload.actions)) {
    return payload.actions.some((act) => {
      const actionId = String(act?.action_id ?? '').trim();
      const blockId = String(act?.block_id ?? '').trim();
      return AZARIN_SLACK_ID_PREFIXES.some(
        (p) => actionId.startsWith(p) || blockId.startsWith(p),
      );
    });
  }

  return false;
}

export function resolveAzarinSlackInteractionsUrl(env) {
  const configured = readEnv(env, 'AZARIN_CMS_SLACK_INTERACTIONS_URL');
  if (!isPlaceholderConfigValue(configured)) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      /* fallback to default */
    }
  }
  return DEFAULT_AZARIN_CMS_SLACK_INTERACTIONS_URL;
}

function isSameCanonicalSite(hostA, hostB) {
  const cleanA = String(hostA ?? '').toLowerCase().replace(/^www\./, '');
  const cleanB = String(hostB ?? '').toLowerCase().replace(/^www\./, '');
  return Boolean(cleanA) && cleanA === cleanB;
}

/**
 * azarin.me 統合CMS 側の Slack Interactions エンドポイントへ生ボディ・HMAC署名ヘッダーを保ったまま透過転送する
 */
export async function forwardSlackInteractionToAzarinCms({
  request,
  env,
  rawBody,
  signature,
  timestamp,
  payload,
  timeoutMs = AZARIN_SLACK_PROXY_TIMEOUT_MS,
}) {
  if (request.headers.get('X-Slack-Forwarded-By') === 'apple-price-atlas') {
    return slackJson(
      {
        response_type: 'ephemeral',
        replace_original: false,
        text: '⚠️ azarin.me CMS への Slack インタラクション中継で自己転送ループを検出しました。',
      },
      200,
    );
  }

  const targetUrl = resolveAzarinSlackInteractionsUrl(env);
  let targetUrlObj;
  try {
    targetUrlObj = new URL(targetUrl);
    const currentUrlObj = new URL(request.url);
    if (
      targetUrlObj.origin === currentUrlObj.origin &&
      targetUrlObj.pathname.replace(/\/+$/, '') === currentUrlObj.pathname.replace(/\/+$/, '')
    ) {
      return slackJson(
        {
          response_type: 'ephemeral',
          replace_original: false,
          text: '⚠️ AZARIN_CMS_SLACK_INTERACTIONS_URL が自サイトを指しています。',
        },
        200,
      );
    }
  } catch {
    return slackJson(
      {
        response_type: 'ephemeral',
        replace_original: false,
        text: '⚠️ AZARIN_CMS_SLACK_INTERACTIONS_URL のURL形式が不正です。',
      },
      200,
    );
  }

  const forwardHeaders = new Headers({
    'Content-Type':
      request.headers.get('Content-Type') || 'application/x-www-form-urlencoded',
    'User-Agent': AZARIN_SLACK_RELAY_USER_AGENT,
    'X-Slack-Signature': signature,
    'X-Slack-Request-Timestamp': timestamp,
    'X-Slack-Forwarded-By': 'apple-price-atlas',
  });

  const relaySecret =
    readEnv(env, 'SLACK_INTERNAL_RELAY_SECRET') ||
    readEnv(env, 'DISCORD_INTERNAL_RELAY_SECRET');
  if (!isPlaceholderConfigValue(relaySecret)) {
    forwardHeaders.set('X-Azarin-Relay-Secret', relaySecret);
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
        }
      }
    }

    if (upstreamRes.status !== 200) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'azarin_slack_proxy_non200',
          targetUrl,
          status: upstreamRes.status,
          interactionType: payload?.type ?? null,
        }),
      );
      return slackJson(
        {
          response_type: 'ephemeral',
          replace_original: false,
          text: `⚠️ azarin.me CMS への Slack 中継に失敗しました（HTTP ${upstreamRes.status}）。`,
        },
        200,
      );
    }

    const resHeaders = new Headers();
    const upstreamCt = upstreamRes.headers.get('Content-Type');
    if (upstreamCt) resHeaders.set('Content-Type', upstreamCt);
    resHeaders.set('Cache-Control', 'no-store');

    return new Response(upstreamRes.body, {
      status: 200,
      headers: resHeaders,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'azarin_slack_proxy_exception',
        targetUrl,
        error: String(err?.message ?? err),
      }),
    );
    return slackJson(
      {
        response_type: 'ephemeral',
        replace_original: false,
        text: '⚠️ azarin.me CMS への Slack 中継がタイムアウトまたは通信失敗しました。',
      },
      200,
    );
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Slack ボタンアクション要素から審査アクション ('approve' | 'reject') と申請ID (UUID) を抽出する
 */
export function extractReviewActionFromSlack(actionItem) {
  if (!actionItem || typeof actionItem !== 'object') return null;

  const actionId = String(actionItem.action_id ?? '').trim();
  const rawValue = String(actionItem.value ?? '').trim();

  if (actionId === SLACK_ACTION_OPEN_PORTAL || (actionItem.url && !rawValue)) {
    return { type: 'link_ack' };
  }

  // パターン1: action_id = "apa_approve_app" / "apa_reject_app", value = "<applicationId>"
  if (
    (actionId === SLACK_ACTION_APPROVE_APP || actionId === 'approve_app') &&
    /^[0-9a-fA-F-]{8,}$/.test(rawValue)
  ) {
    return { type: 'review', action: 'approve', applicationId: rawValue };
  }
  if (
    (actionId === SLACK_ACTION_REJECT_APP || actionId === 'reject_app') &&
    /^[0-9a-fA-F-]{8,}$/.test(rawValue)
  ) {
    return { type: 'review', action: 'reject', applicationId: rawValue };
  }

  // パターン2: action_id または value が "approve_app:<applicationId>" / "reject_app:<applicationId>"
  const combinedMatch =
    actionId.match(/^(?:apa_)?(approve_app|reject_app):([0-9a-fA-F-]{8,})$/) ||
    rawValue.match(/^(?:apa_)?(approve_app|reject_app):([0-9a-fA-F-]{8,})$/);
  if (combinedMatch) {
    return {
      type: 'review',
      action: combinedMatch[1] === 'approve_app' ? 'approve' : 'reject',
      applicationId: combinedMatch[2],
    };
  }

  return null;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const signingSecret = resolveSlackSigningSecret(env);
  if (!signingSecret) {
    return slackJson({ error: 'SLACK_SIGNING_SECRET is not configured' }, 401);
  }

  const signature = request.headers.get('X-Slack-Signature') || '';
  const timestamp = request.headers.get('X-Slack-Request-Timestamp') || '';
  const rawBody = await request.text();

  const validSig = await verifySlackSignature({
    rawBody,
    signature,
    timestamp,
    signingSecret,
  });

  if (!validSig) {
    return slackJson({ error: 'Invalid Slack request signature' }, 401);
  }

  let parsedReq;
  try {
    parsedReq = parseSlackRequestPayload(
      rawBody,
      request.headers.get('Content-Type') || '',
    );
  } catch {
    return slackJson({ error: 'Invalid Slack payload' }, 400);
  }

  const { payload } = parsedReq;

  // 1) Slack URL Verification (Events API 併用時のチャレンジ応答)
  if (payload?.type === 'url_verification') {
    return slackJson({ challenge: String(payload.challenge ?? '') });
  }

  // 2) 同一 Slack App を共有する azarin.me 統合CMS 宛てインタラクションの透過中継
  if (isAzarinCmsSlackInteraction(payload)) {
    return forwardSlackInteractionToAzarinCms({
      request,
      env,
      rawBody,
      signature,
      timestamp,
      payload,
    });
  }

  // 3) Block Kit インタラクティブボタン押下 (block_actions)
  if (payload?.type === 'block_actions') {
    const firstAction = Array.isArray(payload.actions) ? payload.actions[0] : null;
    const parsedAction = extractReviewActionFromSlack(firstAction);

    // 「管理画面を開く」リンクボタン押下時は何も変更せず 200 ACK を即返す
    if (parsedAction?.type === 'link_ack') {
      return slackAck();
    }

    const responseUrl = String(payload?.response_url ?? '').trim();

    if (!parsedAction || parsedAction.type !== 'review') {
      if (responseUrl) {
        const warnPromise = postSlackInteractionResponseUrl(responseUrl, {
          response_type: 'ephemeral',
          replace_original: false,
          text: `⚠️ 未対応の Slack ボタン操作です (${String(firstAction?.action_id ?? 'unknown')})。`,
        }).catch(() => {});
        if (typeof context.waitUntil === 'function') {
          context.waitUntil(warnPromise);
        } else {
          await warnPromise;
        }
      }
      return slackAck();
    }

    if (!env?.DB) {
      if (responseUrl) {
        const dbErrPromise = postSlackInteractionResponseUrl(responseUrl, {
          response_type: 'ephemeral',
          replace_original: false,
          text: '⚠️ Cloudflare D1 (DB) バインディングが未設定のため審査処理を実行できません。',
        }).catch(() => {});
        if (typeof context.waitUntil === 'function') {
          context.waitUntil(dbErrPromise);
        } else {
          await dbErrPromise;
        }
      }
      return slackAck();
    }

    if (!isSlackMemberAuthorized(payload, env)) {
      if (responseUrl) {
        const authErrPromise = postSlackInteractionResponseUrl(responseUrl, {
          response_type: 'ephemeral',
          replace_original: false,
          text: '⛔ この申請を承認・却下する権限がありません（SLACK_ADMIN_USER_IDS 制限）。',
        }).catch(() => {});
        if (typeof context.waitUntil === 'function') {
          context.waitUntil(authErrPromise);
        } else {
          await authErrPromise;
        }
      }
      return slackAck();
    }

    const { action, applicationId } = parsedAction;
    const slackUser = payload?.user || {};
    const actorName =
      slackUser.username || slackUser.name || slackUser.id || 'slack-admin';
    const reviewerLabel = `Slack:@${actorName}`;
    const channelId = String(
      payload?.channel?.id || payload?.container?.channel_id || '',
    ).trim();
    const messageTs = String(
      payload?.message?.ts || payload?.container?.message_ts || '',
    ).trim();
    const originUrl = new URL(request.url).origin;

    // Slack の 3秒タイムアウト制約対策:
    // 重い処理（D1更新 + Cloudflare Access API同期 + Resendメール送信 + Slack元メッセージ置換）は
    // context.waitUntil() に登録して非同期実行し、Slack へは即座に HTTP 200 ACK を返す。
    const backgroundReviewTask = (async () => {
      try {
        const result = await reviewApiApplication({
          db: env.DB,
          env,
          applicationId,
          action,
          reviewerLabel,
          source: 'slack',
          originUrl,
        });

        if (!result.ok) {
          if (responseUrl) {
            await postSlackInteractionResponseUrl(responseUrl, {
              response_type: 'ephemeral',
              replace_original: false,
              text: `⚠️ ${result.error || '審査処理に失敗しました。'}`,
            });
          }
          return;
        }

        if (result.slackPayload) {
          let updatedViaResponseUrl = false;
          if (responseUrl) {
            const respRes = await postSlackInteractionResponseUrl(responseUrl, {
              replace_original: true,
              text: result.slackPayload.text,
              blocks: result.slackPayload.blocks,
            });
            updatedViaResponseUrl = Boolean(respRes.ok);
          }

          if (!updatedViaResponseUrl && channelId && messageTs) {
            await updateSlackMessageOnReview({
              slackChannelId: channelId,
              slackMessageTs: messageTs,
              payload: result.slackPayload,
              env,
            });
          }
        }
      } catch (err) {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'slack_interaction_review_exception',
            applicationId,
            action,
            error: String(err?.message ?? err),
          }),
        );
        if (responseUrl) {
          await postSlackInteractionResponseUrl(responseUrl, {
            response_type: 'ephemeral',
            replace_original: false,
            text: `⚠️ 審査処理中にエラーが発生しました: ${String(err?.message ?? err)}`,
          }).catch(() => {});
        }
      }
    })();

    if (typeof context.waitUntil === 'function') {
      context.waitUntil(backgroundReviewTask);
    } else {
      await backgroundReviewTask;
    }

    return slackAck();
  }

  return slackJson({ error: 'Unsupported Slack interaction type' }, 400);
}

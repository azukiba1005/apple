// Cloudflare Pages Function: POST /api/discord/interactions（※Cloudflare Access 保護外の公開パス）
// Discord Developer Portal の Interactions Endpoint URL として登録し、
// 1) Web Crypto API (Ed25519) による厳密な署名検証
// 2) PING (type=1) への即時 PONG 応答
// 3) ［承認してAccessに追加］［却下する］ボタン (type=3) 押下時の D1更新＋Cloudflare Access同期＋メッセージ即時更新
// を行う。
import { isPlaceholderConfigValue, readEnv } from '../../../scripts/lib/api-platform.mjs';
import {
  reviewApiApplication,
  verifyDiscordEd25519Signature,
} from '../../../scripts/lib/approval.mjs';

const INTERACTION_PING = 1;
const INTERACTION_MESSAGE_COMPONENT = 3;

const RESPONSE_PONG = 1;
const RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE = 4;
const RESPONSE_DEFERRED_UPDATE_MESSAGE = 6;
const RESPONSE_UPDATE_MESSAGE = 7;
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

  // 2) インタラクティブボタン押下 (MESSAGE_COMPONENT)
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

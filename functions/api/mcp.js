// Cloudflare Pages Function: /api/mcp
// Apple Price Atlas 公式リモート MCP (Model Context Protocol) サーバーエンドポイント
// ステートレス Streamable HTTP トランスポート (JSON-RPC 2.0) / APIキー認証 (apa_live_...)
import {
  handleMcpHttpRequest,
  mcpMethodNotAllowedResponse,
  mcpOptionsResponse,
} from '../../scripts/lib/mcp-server.mjs';

export function onRequestOptions() {
  return mcpOptionsResponse();
}

export function onRequestGet() {
  return mcpMethodNotAllowedResponse('GET');
}

export function onRequestDelete() {
  return mcpMethodNotAllowedResponse('DELETE');
}

export async function onRequestPost(context) {
  return handleMcpHttpRequest(context);
}

export async function onRequest(context) {
  return handleMcpHttpRequest(context);
}

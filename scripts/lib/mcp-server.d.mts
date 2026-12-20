export declare const MCP_SERVER_INFO: Readonly<{ name: string; version: string }>;
export declare const SUPPORTED_MCP_PROTOCOL_VERSIONS: readonly ['2025-06-18', '2025-03-26'];
export declare const DEFAULT_MCP_PROTOCOL_VERSION: '2025-03-26';
export declare const MCP_CORS_HEADERS: Readonly<Record<string, string>>;
export declare const MCP_TOOLS: readonly Record<string, any>[];

export declare function mcpOptionsResponse(): Response;
export declare function mcpMethodNotAllowedResponse(method?: string): Response;
export declare function handleMcpHttpRequest(context: Record<string, any>): Promise<Response>;

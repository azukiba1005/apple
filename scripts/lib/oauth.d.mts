export declare const OAUTH_AUTH_REQUEST_TTL_MS: number;
export declare const OAUTH_AUTH_CODE_TTL_MS: number;
export declare const OAUTH_ACCESS_TOKEN_TTL_SEC: number;
export declare const OAUTH_ACCESS_TOKEN_TTL_MS: number;
export declare const OAUTH_REFRESH_TOKEN_TTL_MS: number;
export declare const SUPPORTED_TOKEN_AUTH_METHODS: readonly ['none', 'client_secret_post', 'client_secret_basic'];
export declare const OAUTH_CORS_HEADERS: Readonly<Record<string, string>>;
export declare const WELL_KNOWN_CORS_HEADERS: Readonly<Record<string, string>>;

export declare function computePkceS256Challenge(codeVerifier: string): Promise<string>;
export declare function oauthOptionsResponse(): Response;
export declare function oauthJsonResponse(
  body: unknown,
  status?: number,
  extraHeaders?: Record<string, string>,
): Response;
export declare function oauthHtmlResponse(html: string, status?: number): Response;
export declare function oauthRedirectResponse(targetUrl: string): Response;
export declare function parseOAuthRequestBody(request: Request): Promise<Record<string, any>>;

export declare function buildProtectedResourceMetadata(origin: string): Record<string, any>;
export declare function buildAuthorizationServerMetadata(origin: string): Record<string, any>;
export declare function tryHandleOAuthWellKnownRequest(request: Request): Response | null;

export declare function validateRegistrableRedirectUri(
  rawUri: unknown,
  options?: { allowGoogleTailWildcard?: boolean },
): { ok: true; uri: string } | { ok: false; error: string };
export declare function isRedirectUriAllowedForClient(
  requestedUri: string,
  registeredUris: string[],
): boolean;

export declare function scheduleOAuthCleanup(context: Record<string, any>, db: unknown): void;
export declare function renderOAuthErrorHtml(opts: {
  title?: string;
  message: string;
  detail?: string;
  showConsoleLink?: boolean;
}): string;
export declare function renderOAuthAuthorizeHtml(opts: {
  reqId: string;
  clientName: string;
  clientId: string;
  redirectUri: string;
  scope?: string;
  errorMessage?: string;
}): string;

export declare function handleOAuthRegister(context: Record<string, any>): Promise<Response>;
export declare function handleOAuthAuthorizeGet(context: Record<string, any>): Promise<Response>;
export declare function handleOAuthAuthorizePost(context: Record<string, any>): Promise<Response>;
export declare function handlePortalOAuthApproveGet(context: Record<string, any>): Promise<Response>;
export declare function handleOAuthToken(context: Record<string, any>): Promise<Response>;
export declare function handleOAuthRevoke(context: Record<string, any>): Promise<Response>;

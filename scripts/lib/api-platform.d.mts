export declare const VALID_ROLES: readonly ['owner', 'admin', 'user'];
export declare const VALID_LINK_MODES: readonly ['default', 'direct'];
export declare const ROLE_RATE_LIMITS: Readonly<{ owner: null; admin: number; user: number }>;
export declare const ROLE_MAX_ACTIVE_KEYS: Readonly<{ owner: null; admin: number; user: number }>;
export declare const V1_CORS_HEADERS: Readonly<Record<string, string>>;

export declare function readEnv(env: Record<string, unknown> | undefined, key: string): string;
export declare function injectMoshimoEnv(env: Record<string, unknown> | undefined): {
  rakutenAid: string;
  yahooAid: string;
  amazonAid: string;
};
export declare function normalizeEmail(raw: unknown): string;
export declare function sha256Hex(plainText: string): Promise<string>;
export declare function generateApiKeyRecord(): Promise<{
  id: string;
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
}>;
export declare function ensurePlatformSchema(db: unknown): Promise<void>;
export declare function bootstrapOwnerInDb(db: unknown, env: Record<string, unknown> | undefined): Promise<string>;
export declare function authenticatePortalRequest(
  request: Request,
  env: Record<string, unknown> | undefined,
): Promise<Record<string, any>>;
export declare function isPlaceholderConfigValue(v: unknown): boolean;
export declare function isAccessApiConfigured(env: Record<string, unknown> | undefined): boolean;
export declare function syncCloudflareAccessPolicy(
  db: unknown,
  env: Record<string, unknown> | undefined,
): Promise<Record<string, any>>;
export declare function portalJsonResponse(body: unknown, status?: number): Response;
export declare function v1OptionsResponse(): Response;
export declare function v1JsonResponse(
  body: unknown,
  status?: number,
  extraHeaders?: Record<string, string>,
): Response;
export declare function extractApiKeyFromRequest(request: Request): string;
export declare function resolveAffiliateMode(
  keyLinkMode: string | null | undefined,
  queryParam: string | null | undefined,
): 'default' | 'raw';
export declare function transformPayloadAffiliateUrls<T>(
  node: T,
  affiliateMode?: 'default' | 'raw',
  moshimoOpts?: Record<string, string>,
): T;
export declare function authenticateV1Request(
  context: Record<string, any>,
  options?: {
    consumeQuota?: boolean;
    corsHeaders?: Record<string, string>;
    unauthorizedHeaders?: Record<string, string>;
  },
): Promise<Record<string, any>>;
export declare function loadProductsDataset(context: Record<string, any>): Promise<Record<string, any>>;
export declare function loadUsedPricesDataset(context: Record<string, any>): Promise<Record<string, any>>;
export declare function loadStaticRefurbishedDataset(context: Record<string, any>): Promise<Record<string, any>>;
export declare function normalizeCategoryQuery(raw: string | null | undefined): string;
export declare function toSlug(s: unknown): string;
export declare function findProductInCatalog(products: any[], rawIdOrQuery: string): any;
export declare function buildDetailedSpecSheet(product: any): Record<string, any>;
export declare function buildSkuEffectiveSpecs(product: any, sku: any): Record<string, string | null>;
export declare function buildCarrierComparisonSummary(sku: any): Record<string, any>;

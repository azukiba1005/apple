export declare const USED_PRICE_CACHE_TTL_SECONDS: number;
export declare const REFURBISHED_CACHE_TTL_SECONDS: number;

export declare function normalizeMaterialQuery(raw: unknown): string;

export declare function queryUsedPrices(
  context: Record<string, any>,
  options?: Record<string, any>,
): Promise<Record<string, any>>;

export declare function queryRefurbishedStock(
  context: Record<string, any>,
  options?: Record<string, any>,
): Promise<Record<string, any>>;

export declare function resolveCatalogSkuUsedSnapshot(
  product: Record<string, any>,
  sku: Record<string, any>,
  usedItemsMap?: Record<string, any>,
): Record<string, any> | null;

export declare function queryNewYearSaleComparison(
  context: Record<string, any>,
  options?: Record<string, any>,
): Promise<Record<string, any>>;

export declare function querySaleCampaign(
  context: Record<string, any>,
  options?: Record<string, any>,
): Promise<Record<string, any>>;

export declare function queryEduPricing(
  context: Record<string, any>,
  options?: Record<string, any>,
): Promise<Record<string, any>>;

export interface PerformanceScoreBreakdown {
  total: number;
  socScore: number;
  yearBonus: number;
  ramBonus: number;
  proBonus: number;
  storageBonus: number;
  socLabel: string;
  ramGb: number;
  releaseYear: number;
  remainingSupportYears: number;
}

export declare const CARRIER_STORE_URLS: Readonly<{
  apple: string;
  docomo: string;
  au: string;
  softbank: string;
  rakuten: string;
}>;

export declare const CARRIER_LABELS: Readonly<{
  apple: string;
  docomo: string;
  au: string;
  softbank: string;
  rakuten: string;
}>;

export declare function appleStoreUrlForCategory(cat: string): string;
export declare function skuRamRank(
  label?: string,
  storage?: string,
  specOverrides?: Record<string, string | string[]>,
): number;
export declare function skuStorRank(label?: string, storage?: string): number;
export declare function normalizeSpecForCompare(raw: unknown): string;
export declare function resolveEffectiveSkuSpec(
  p: { specs: Record<string, any>; skus?: any[] },
  sku: Record<string, any> | undefined,
  key: string,
  fallbacks?: string[],
): string | string[] | undefined;
export declare function getSkuDiscontinuedInfo(
  p: Record<string, any>,
  s?: Record<string, any>,
): { isDiscontinued: boolean; discontinuedDate?: string };
export declare function isProductDiscontinued(p: Record<string, any>, sku: Record<string, any>): boolean;
export declare function computePerformanceScore(
  p: Record<string, any>,
  sku: Record<string, any>,
): PerformanceScoreBreakdown;

export interface EduSkuSavingsOverride {
  readonly savingsJpy: number;
  readonly savingsUsd: number;
}

export interface EduPricingMasterEntry {
  readonly productId: string;
  readonly category: 'Mac' | 'iPad' | 'Apple Watch' | 'アクセサリ';
  readonly defaultSavingsJpy: number;
  readonly defaultSavingsUsd: number;
  readonly skuSavingsOverrides: Readonly<Record<string, EduSkuSavingsOverride>>;
  readonly annualLimit: number | null;
  readonly recentlyAddedToEdu: boolean;
  readonly noteJa: string | null;
  readonly noteEn: string | null;
}

export interface SkuEduPricingInfo {
  productId: string;
  skuId: string;
  category: string;
  regularJpy: number | null;
  eduJpy: number | null;
  savingsJpy: number | null;
  discountPctJpy: number | null;
  regularUsd: number | null;
  eduUsd: number | null;
  savingsUsd: number | null;
  discountPctUsd: number | null;
  annualLimit: number | null;
  recentlyAddedToEdu: boolean;
  noteJa: string | null;
  noteEn: string | null;
  eduStoreUrlJp: string;
  eduStoreUrlUs: string;
}

export interface ProductEduPricingSummary {
  productId: string;
  category: string;
  minRegularJpy: number | null;
  minEduJpy: number | null;
  baseSavingsJpy: number;
  maxSavingsJpy: number | null;
  maxDiscountPctJpy: number | null;
  minRegularUsd: number | null;
  minEduUsd: number | null;
  baseSavingsUsd: number;
  maxSavingsUsd: number | null;
  maxDiscountPctUsd: number | null;
  annualLimit: number | null;
  recentlyAddedToEdu: boolean;
  noteJa: string | null;
  noteEn: string | null;
  eduStoreUrlJp: string;
  eduStoreUrlUs: string;
}

export declare const EDU_STORE_CATEGORIES: readonly ['Mac', 'iPad', 'Apple Watch', 'アクセサリ'];
export declare const EDU_ELIGIBILITY_NOTE_JA: string;
export declare const EDU_ELIGIBILITY_NOTE_EN: string;
export declare const EDU_PRICING_ITEMS: readonly EduPricingMasterEntry[];
export declare const EDU_PRICING_MAP: Map<string, EduPricingMasterEntry>;

export declare function eduAppleStoreUrlForCategory(
  category: string,
  locale?: 'ja' | 'en',
): string;

export declare function localizedAppleStoreUrlForCategory(
  category: string,
  options?: { locale?: 'ja' | 'en'; isEdu?: boolean },
): string;

export declare function isEduEligibleProduct(productId?: string | null): boolean;
export declare function getEduPricingMasterEntry(
  productId?: string | null,
): EduPricingMasterEntry | null;

export declare function extractSkuRegularPrices(sku: unknown): {
  regularJpy: number | null;
  regularUsd: number | null;
};

export declare function resolveSkuEduPricing(
  productOrId: string | { id: string; isDiscontinued?: boolean },
  sku: {
    id: string;
    isDiscontinued?: boolean;
    priceHistory?: Array<{ appleStorePrice?: number; usdPrice?: number }>;
    carriers?: { apple?: { currentPrice?: number } };
  },
): SkuEduPricingInfo | null;

export declare function buildProductEduPricingSummary(product: {
  id: string;
  isDiscontinued?: boolean;
  skus?: Array<any>;
}): ProductEduPricingSummary | null;

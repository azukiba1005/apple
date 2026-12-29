export type NewYearSalePhase = 'preview' | 'active' | 'ended';

export interface NewYearSaleMasterEntry {
  readonly productId: string;
  readonly category: string;
  readonly giftCardJpy: number;
  readonly specialAirTag: boolean;
  readonly note: string | null;
}

export interface UncatalogedNewYearSaleItem {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly giftCardJpy: number;
  readonly appleStoreUrl: string;
  readonly note: string;
}

export interface NotableSaleExclusionEntry {
  readonly productId: string;
  readonly reason: string;
}

export interface NewYearSaleImportantNote {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}

export interface SkuNewYearSaleInfo {
  campaignId: string;
  phase: NewYearSalePhase;
  appleStorePriceJpy: number;
  giftCardJpy: number;
  effectivePriceJpy: number;
  returnRatePct: number;
  isCashDiscount: false;
  specialAirTag: boolean;
  note: string | null;
}

export interface ProductNewYearSaleInfo {
  campaignId: string;
  phase: NewYearSalePhase;
  saleStartAt: string;
  saleEndAt: string;
  giftCardJpy: number;
  minAppleStorePriceJpy: number;
  minEffectivePriceJpy: number;
  maxReturnRatePct: number;
  isCashDiscount: false;
  specialAirTag: boolean;
  note: string | null;
}

export interface NewYearSaleBestOption {
  route: 'new_year_sale' | 'refurbished' | 'used';
  label: string;
  priceJpy: number;
  verdictBadge: string;
  diffVsRefurbishedJpy: number | null;
  diffVsUsedJpy: number | null;
  advantageVsAlternativeJpy: number;
}

export interface NewYearSaleCampaignMeta {
  id: string;
  title: string;
  path: string;
  phase: NewYearSalePhase;
  isArchived: boolean;
  saleStartAt: string;
  saleEndAt: string;
  rebatesPreEntryDeadlineAt: string;
  maxGiftCardJpy: number;
  eligibleCatalogModelCount: number;
  uncatalogedEligibleCount: number;
  rewardType: 'apple_gift_card';
  isCashDiscount: false;
  specialAirTag: {
    eligibleCategory: string;
    eligibleProductIds: string[];
    limitCount: number;
    design: string;
    note: string;
  };
  statusMessage: string;
  importantNotes: readonly NewYearSaleImportantNote[];
}

export declare const NEW_YEAR_SALE_CAMPAIGN_ID: string;
export declare const NEW_YEAR_SALE_TITLE: string;
export declare const NEW_YEAR_SALE_PATH: string;
export declare const SALE_START_AT: string;
export declare const SALE_END_AT: string;
export declare const REBATES_PRE_ENTRY_DEADLINE_AT: string;
export declare const SALE_START_MS: number;
export declare const SALE_END_MS: number;
export declare const SPECIAL_AIRTAG_LIMIT_COUNT: number;
export declare const MAX_GIFT_CARD_JPY: number;

export declare const NEW_YEAR_SALE_ITEMS: readonly NewYearSaleMasterEntry[];
export declare const NEW_YEAR_SALE_MAP: ReadonlyMap<string, NewYearSaleMasterEntry>;
export declare const UNCATALOGED_NEW_YEAR_SALE_ITEMS: readonly UncatalogedNewYearSaleItem[];
export declare const NOTABLE_SALE_EXCLUSIONS: readonly NotableSaleExclusionEntry[];
export declare const NOTABLE_SALE_EXCLUSION_IDS: readonly string[];
export declare const NEW_YEAR_SALE_IMPORTANT_NOTES: readonly NewYearSaleImportantNote[];

export declare function parseSalePhaseOverride(searchOrValue?: string | null): NewYearSalePhase | null;
export declare function resolveNewYearSalePhase(options?: {
  nowMs?: number | string | null;
  overridePhase?: string | null;
}): NewYearSalePhase;

export declare function isNewYearSaleProduct(productId: string): boolean;
export declare function getNewYearSaleEntry(productId: string): NewYearSaleMasterEntry | null;
export declare function extractSkuCurrentApplePrice(sku: Record<string, any>): number | null;

export declare function buildSkuNewYearSaleInfo(
  productIdOrProduct: string | Record<string, any>,
  sku: Record<string, any>,
  phase?: NewYearSalePhase,
  isDiscontinuedOverride?: boolean | null,
): SkuNewYearSaleInfo | null;

export declare function buildProductNewYearSaleInfo(
  product: Record<string, any>,
  phase?: NewYearSalePhase,
): ProductNewYearSaleInfo | null;

export declare function evaluateNewYearSaleBestOption(params: {
  effectivePriceJpy: number;
  refurbishedPriceJpy?: number | null;
  refurbishedInStock?: boolean;
  usedPriceJpy?: number | null;
  usedIsEstimated?: boolean;
}): NewYearSaleBestOption;

export declare function buildNewYearSaleCampaignMeta(
  phase?: NewYearSalePhase,
): NewYearSaleCampaignMeta;

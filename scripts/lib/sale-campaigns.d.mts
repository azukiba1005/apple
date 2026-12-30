import type {
  NewYearSaleImportantNote,
  NewYearSaleMasterEntry,
  NewYearSalePhase,
  UncatalogedNewYearSaleItem,
} from './new-year-sale.mjs';

export type SaleCampaignId = 'hatsuuri-2027' | 'shingakki-2026' | 'hatsuuri-2026';
export type SaleCampaignType = 'new_year_sale' | 'back_to_school';
export type SaleCampaignComparisonMode = 'live_market' | 'historical_snapshot';
export type CampaignAvailabilityPeriod = 'full_term' | 'early_half' | 'march_added';
export type CampaignPeriodFilter = 'all' | 'latest' | 'early' | 'full_term' | 'march_added';
export type CampaignSortKey =
  | 'return_rate'
  | 'gift_card'
  | 'effective_price'
  | 'total_savings'
  | 'advantage';

export interface HistoricalSaleCampaignItem {
  readonly productId: string;
  readonly category: string;
  readonly baseConfigLabel: string;
  readonly historicalRegularPriceJpy: number;
  readonly historicalEduPriceJpy: number | null;
  readonly eduDiscountJpy: number | null;
  readonly giftCardJpy: number;
  readonly effectivePriceJpy: number;
  readonly totalSavingsFromRegularJpy: number;
  readonly returnRatePct: number;
  readonly effectiveDiscountRatePct: number;
  readonly isCashDiscount: false;
  readonly specialAirTag: boolean;
  readonly availabilityPeriod: CampaignAvailabilityPeriod;
  readonly availabilityNote: string | null;
  readonly note: string | null;
}

export interface CampaignNotableExclusion {
  readonly id: string;
  readonly productId: string | null;
  readonly label: string | null;
  readonly category: string | null;
  readonly reason: string;
}

export interface SaleCampaignSpecialAirTag {
  readonly design: string;
  readonly limitCount: number;
  readonly eligibleCategory: string;
  readonly eligibleProductIds: readonly string[];
  readonly note: string;
}

export interface SaleCampaignDefinition {
  readonly id: SaleCampaignId;
  readonly legacyCampaignId: string | null;
  readonly slug: 'hatsuuri_2027' | 'shingakki_2026' | 'hatsuuri_2026';
  readonly path: '/hatsuuri_2027/' | '/shingakki_2026/' | '/hatsuuri_2026/';
  readonly type: SaleCampaignType;
  readonly year: number;
  readonly title: string;
  readonly shortTitle: string;
  readonly pillLabel: string;
  readonly startAt: string;
  readonly endAt: string;
  readonly rebatesPreEntryDeadlineAt: string | null;
  readonly isHistoricalArchive: boolean;
  readonly comparisonMode: SaleCampaignComparisonMode;
  readonly maxGiftCardJpy: number;
  readonly eligibilityNote: string | null;
  readonly archiveNotice: string | null;
  readonly specialAirTag: SaleCampaignSpecialAirTag | null;
  readonly items: readonly (NewYearSaleMasterEntry | HistoricalSaleCampaignItem)[];
  readonly uncatalogedItems: readonly UncatalogedNewYearSaleItem[];
  readonly notableExclusions: readonly CampaignNotableExclusion[];
  readonly importantNotes: readonly NewYearSaleImportantNote[];
}

export interface SaleCampaignSummary {
  id: SaleCampaignId;
  legacyCampaignId: string | null;
  slug: string;
  path: string;
  type: SaleCampaignType;
  year: number;
  title: string;
  shortTitle: string;
  phase: NewYearSalePhase;
  isArchived: boolean;
  isHistoricalArchive: boolean;
  comparisonMode: SaleCampaignComparisonMode;
  startAt: string;
  endAt: string;
  rebatesPreEntryDeadlineAt: string | null;
  maxGiftCardJpy: number;
  eligibleCatalogModelCount: number;
  uncatalogedEligibleCount: number;
  notableExclusionCount: number;
  categories: string[];
  rewardType: 'apple_gift_card' | 'education_discount_plus_apple_gift_card';
  hasEducationPricing: boolean;
  isCashDiscount: false;
  eligibilityNote: string | null;
  archiveNotice: string | null;
  specialAirTag: {
    design: string;
    limitCount: number;
    eligibleCategory: string;
    eligibleProductIds: string[];
    note: string;
  } | null;
  statusMessage: string;
  importantNotes: readonly NewYearSaleImportantNote[];
}

export interface HistoricalCampaignDetailResult {
  campaign: SaleCampaignSummary;
  phase: 'ended';
  categoryFilter: string;
  periodFilter: CampaignPeriodFilter;
  sortBy: CampaignSortKey;
  items: Array<Record<string, any>>;
  uncatalogedItems: readonly UncatalogedNewYearSaleItem[];
  notableExclusions: Array<{
    id: string;
    productId: string | null;
    name: string;
    category: string | null;
    isCurrentlyDiscontinued: boolean | null;
    reason: string;
    compareUrl: string | null;
  }>;
}

export declare const HATSUURI_2026_ITEMS: readonly HistoricalSaleCampaignItem[];
export declare const UNCATALOGED_HATSUURI_2026_ITEMS: readonly UncatalogedNewYearSaleItem[];
export declare const NOTABLE_HATSUURI_2026_EXCLUSIONS: readonly CampaignNotableExclusion[];
export declare const HATSUURI_2026_IMPORTANT_NOTES: readonly NewYearSaleImportantNote[];

export declare const SHINGAKKI_2026_ELIGIBILITY_NOTE: string;
export declare const SHINGAKKI_2026_ITEMS: readonly HistoricalSaleCampaignItem[];
export declare const NOTABLE_SHINGAKKI_2026_EXCLUSIONS: readonly CampaignNotableExclusion[];
export declare const SHINGAKKI_2026_IMPORTANT_NOTES: readonly NewYearSaleImportantNote[];

export declare const SALE_CAMPAIGNS: readonly SaleCampaignDefinition[];
export declare const SALE_CAMPAIGN_IDS: readonly SaleCampaignId[];

export declare function normalizeSaleCampaignId(rawId?: string | null): SaleCampaignId | null;
export declare function getSaleCampaignById(rawId?: string | null): SaleCampaignDefinition | null;
export declare function resolveSaleCampaignPhase(
  campaignOrId: SaleCampaignDefinition | string,
  options?: { nowMs?: number | string | null; overridePhase?: string | null },
): NewYearSalePhase;

export declare function buildSaleCampaignSummary(
  campaignOrId: SaleCampaignDefinition | string,
  options?: { nowMs?: number | string | null; overridePhase?: string | null },
): SaleCampaignSummary | null;

export declare function listSaleCampaignSummaries(options?: {
  nowMs?: number | string | null;
  overridePhase?: string | null;
}): SaleCampaignSummary[];

export declare function resolveActiveEventCampaign(options?: {
  nowMs?: number | string | null;
  overridePhase?: string | null;
}): SaleCampaignSummary | null;

export declare function normalizeCampaignPeriodFilter(rawPeriod?: string | null): CampaignPeriodFilter;
export declare function normalizeCampaignSortKey(
  rawSort?: string | null,
  campaignType?: SaleCampaignType,
): CampaignSortKey;

export declare function buildHistoricalCampaignDetail(
  campaignOrId: SaleCampaignDefinition | string,
  products?: Array<Record<string, any>>,
  options?: {
    categoryFilter?: string;
    period?: string | null;
    sortBy?: string | null;
    nowMs?: number | string | null;
    overridePhase?: string | null;
  },
): HistoricalCampaignDetailResult | null;

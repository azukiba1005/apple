export type StoreLocale = 'ja' | 'en';
export type StoreCurrency = 'JPY' | 'USD';
export type StorePrefix = '' | '/en' | '/jp-edu' | '/en-edu';

export type SuggestTargetView = 'app' | 'developers' | 'terms' | 'privacy';
export type SuggestTargetTab =
  | 'compare'
  | 'event'
  | 'hatsuuri_2027'
  | 'shingakki_2026'
  | 'hatsuuri_2026'
  | 'budget'
  | 'refurbished'
  | 'timeline'
  | 'fx';

export interface ExtractedStorePathname {
  locale: StoreLocale;
  currency: StoreCurrency;
  isEdu: boolean;
  prefix: StorePrefix;
  restPath: string;
}

export interface RouteSuggestion {
  id: string;
  canonicalSubPath: string;
  path: string;
  view: SuggestTargetView;
  tab: SuggestTargetTab;
  title: string;
  titleJa: string;
  titleEn: string;
  description: string;
  descJa: string;
  descEn: string;
  score: number;
}

export interface SuggestClosestRoutesOptions {
  prefix?: StorePrefix;
  locale?: StoreLocale;
  limit?: number;
}

export declare const KNOWN_WEB_SUBPATHS: ReadonlySet<string>;
export declare const AVAILABLE_PUBLIC_API_ENDPOINTS: readonly string[];
export declare const API_NOT_FOUND_CORS_HEADERS: Readonly<Record<string, string>>;

export declare function resolveStorePrefix(locale: StoreLocale, isEdu: boolean): StorePrefix;

export declare function buildStoreRuntime(
  locale: StoreLocale,
  isEdu: boolean,
): {
  locale: StoreLocale;
  currency: StoreCurrency;
  isEdu: boolean;
  prefix: StorePrefix;
};

export declare function extractStorePrefixFromPathname(pathname: string): ExtractedStorePathname;

export declare function buildStorePath(prefix: StorePrefix, subPath: string): string;

export declare function normalizeWebSubPath(subPath: string): string;

export declare function isKnownWebRoutePathname(pathname: string): boolean;

export declare function computeLevenshteinDistance(a: string, b: string): number;

export declare function suggestClosestRoutes(
  rawSubPath: string,
  options?: SuggestClosestRoutesOptions,
): RouteSuggestion[];

export declare function createApiNotFoundResponse(request: Request): Response;

export declare function localizeNotFoundHtml(rawHtml: string, pathname: string): string;

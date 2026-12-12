import type { Category, Product, Sku } from './App';
import { toMoshimoUrl } from './utils/moshimo';

/* =====================================================================================
 * 楽天市場（APIキー不要の公開検索ページ抽出: サーバー側 /api/used-price）＆
 * Yahoo!ショッピングAPI (v3: ShoppingWebService/V3/itemSearch)
 * 横断中古最安値・リセールバリュー取得モジュール（厳密タイトル検証＆大手ショップ優先版）
 * ※ 楽天公式API（RAKUTEN_APP_ID）は使用しない。全リンクは もしもアフィリエイト経由に統一。
 * ===================================================================================== */

export const YAHOO_API_ENDPOINT = 'https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch';

export const RAKUTEN_NG_KEYWORD =
  'フィルム 保護ケース ケースのみ ジャンク ジャンク品 レンタル モック 空箱 替芯 ペン先 バッテリー交換';

export const YAHOO_NEGATIVE_TERMS =
  '-フィルム -保護ケース -ケースのみ -修理 -レンタル -ジャンク -バッテリー交換 -モック -空箱 -AQUOS -Galaxy -Xperia -Pixel -OPPO -Xiaomi';

export function buildRakutenNgKeyword(productName = '', category = ''): string {
  const normProd = String(productName ?? '').normalize('NFKC');
  const isWatch = /WATCH/i.test(normProd) || /watch/i.test(category);
  const isAirPods = /^AIRPODS/i.test(normProd) || /airpods/i.test(category);
  const isVision = /VISION\s*PRO/i.test(normProd) || category === 'Vision';
  const isMac = /MAC/i.test(normProd) || category === 'Mac';
  const isDisplay = /STUDIO\s*DISPLAY|PRO\s*DISPLAY/i.test(normProd);

  const terms = [RAKUTEN_NG_KEYWORD];
  if (!isWatch && !isAirPods && !isVision && !isMac && !isDisplay) {
    terms.push('ケース カバー');
  }
  if (/Apple\s*TV/i.test(normProd) && !/\b4K\b/i.test(normProd)) {
    terms.push(/\bHD\b/i.test(normProd) ? '4K' : '4K HD');
  }
  return terms.join(' ');
}

export function buildYahooNegativeTerms(productName = '', category = ''): string {
  const normProd = String(productName ?? '').normalize('NFKC');
  const isWatch = /WATCH/i.test(normProd) || /watch/i.test(category);
  const isAirPods = /^AIRPODS/i.test(normProd) || /airpods/i.test(category);
  const isVision = /VISION\s*PRO/i.test(normProd) || category === 'Vision';
  const isMac = /MAC/i.test(normProd) || category === 'Mac';
  const isDisplay = /STUDIO\s*DISPLAY|PRO\s*DISPLAY/i.test(normProd);

  const terms = [YAHOO_NEGATIVE_TERMS];
  if (!isWatch && !isAirPods && !isVision && !isMac && !isDisplay) {
    terms.push('-ケース -カバー');
  }
  if (!isDisplay && !isWatch) {
    terms.push('-ガラス');
  }
  if (!isWatch && !isVision) {
    terms.push('-バンド -ベルト');
  }
  if (/Apple\s*TV/i.test(normProd) && !/\b4K\b/i.test(normProd)) {
    terms.push(/\bHD\b/i.test(normProd) ? '-4K' : '-4K -HD');
  }
  return terms.join(' ');
}

export const RAKUTEN_GENRE_IDS: Record<string, string> = {
  iPhone: '560202',
  iPad: '560029',
  Mac: '100040',
  'Apple Watch': '564500',
  Watch: '564500',
  AirPods: '502835',
};

export const YAHOO_GENRE_CATEGORY_IDS: Record<string, string> = {
  iPhone: '38338',        // スマホ本体
  iPad: '38340',          // タブレット本体
  Mac: '2514',            // Macノート
  'Apple Watch': '49950', // スマートウォッチ
  Watch: '49950',
  AirPods: '49014',       // イヤホン、ヘッドホン
};

/** 他社スマホ・アクセサリー・ジャンクの完全ブラックリスト */
export const TITLE_BLACKLIST = [
  'AQUOS', 'Galaxy', 'Xperia', 'Pixel', 'arrows', 'OPPO', 'Xiaomi', 'Redmi', 'ZenFone', 'HUAWEI',
  'ケース', 'カバー', 'フィルム', 'ガラス', 'バンド', 'ベルト', 'ストラップ', '充電器', 'ケーブル', 'アダプタ',
  '用', '対応', '互換', '保護', '修理', '交換', 'バッテリー交換',
  'ジャンク', '難あり', '訳あり', '画面割れ', '赤ロム', 'モック', '空箱', '箱のみ', 'レンタル', 'ふるさと納税',
];

const NORMALIZED_BLACKLIST = TITLE_BLACKLIST.map((w) => w.normalize('NFKC').toUpperCase());

/** 信頼できる大手中古ショップキーワード一覧 */
export const TRUSTED_SHOP_KEYWORDS = [
  'イオシス', 'じゃんぱら', 'ゲオ', 'GEO', 'ソフマップ', 'リコレ', 'ビックカメラ',
  'ヤマダ', 'ケーズ', 'ノジマ', 'エディオン', 'カメラのキタムラ', 'ブックオフ', 'BOOKOFF',
  'ハードオフ', 'セカンドストリート', '2nd STREET', 'にこスマ', 'エコたん', 'PCコンフル',
  'デジタルコレクション', 'モバックス', 'ムスビー', 'ワールドモバイル', 'アメモバ',
  '대黒屋', '大黒屋', 'コメ兵', 'KOMEHYO', 'Be-Stock',
];

const NORMALIZED_TRUSTED_SHOPS = TRUSTED_SHOP_KEYWORDS.map((w) => ({
  raw: w,
  norm: w.normalize('NFKC').toUpperCase(),
}));

const ALL_CAPACITIES = ['16GB', '32GB', '64GB', '128GB', '256GB', '512GB', '1TB', '2TB'];

export type UsedPlatformId = 'rakuten' | 'yahoo';

export type UsedConditionRank = 'unused' | 'rankA' | 'rankB' | 'rankC' | 'used';

export interface UsedShopOffer {
  platform: UsedPlatformId;
  price: number;
  title: string;
  shopName: string;
  isTrusted: boolean;
  conditionRank: UsedConditionRank;
  simFree: boolean;
  url: string;
}

export interface UsedPlatformOffer {
  price: number;
  shopName: string;
  url: string;
  updatedAt: string;
  isTrustedShop?: boolean;
  itemName?: string;
  source?: 'api' | 'mock';
  offers?: UsedShopOffer[];
}

export interface UsedPricing {
  lowestPrice: number;
  lowestPlatform: UsedPlatformId;
  /** (lowestPrice / launchApplePrice) * 100 */
  resaleValuePercent: number | null;
  /** 実APIデータがなく発売時価格・年式からの推定相場である場合 true */
  isEstimated?: boolean;
  rakuten: UsedPlatformOffer | null;
  yahoo: UsedPlatformOffer | null;
  offers?: UsedShopOffer[];
}

export interface UsedItemOffer {
  price: number;
  shopName: string;
  itemName: string;
  itemUrl: string;
  isTrustedShop?: boolean;
}

export interface UsedMarketData {
  productId: string;
  skuId: string;
  keyword: string;
  genreId: string;
  minPrice: number;
  launchPrice: number | null;
  usedPricing: UsedPricing;
  offers: UsedShopOffer[];
  used: UsedItemOffer;
  unused: UsedItemOffer | null;
  /** （現在の中古最安値 ÷ 発売時Apple直販価格）× 100 */
  resaleRate: number | null;
  /** 'api' = 楽天・Yahoo!・事前収集キャッシュから実取得, 'mock' = 実在庫未取得時の推定フォールバック */
  source: 'api' | 'mock';
  /** 実APIから取得した実在庫データがない推定相場の場合 true */
  isEstimated: boolean;
  /** 楽天市場の条件付き検索URL（もしもアフィリエイト経由） */
  rakutenSearchUrl: string;
  /** Yahoo!ショッピングの条件付き検索URL（もしもアフィリエイト経由） */
  yahooSearchUrl: string;
  /** Amazon.co.jp の検索URL（整備済品・新品 / もしもアフィリエイト経由） */
  amazonSearchUrl: string;
  /** 各モールの取得状況（サーバー応答から。楽天抽出0件の判定などに利用） */
  sourceStatus?: { rakuten?: string; yahoo?: string };
  fetchedAt: string;
}

/** モール別に もしもアフィリエイト経由URLへ変換（旧 楽天アフィリエイト/VC リンクも自動で置換） */
function moshimoFor(url: string | null | undefined, platform: UsedPlatformId | 'amazon'): string {
  return toMoshimoUrl(url, platform);
}

/** UsedMarketData 内のすべてのリンクを もしもアフィリエイト経由に正規化する */
export function applyMoshimoLinks(data: UsedMarketData): UsedMarketData {
  const up = data.usedPricing;
  const mapOffer = (o: UsedShopOffer): UsedShopOffer => ({ ...o, url: moshimoFor(o.url, o.platform) });
  const offers = (data.offers ?? []).map(mapOffer);
  const upOffers = up.offers ? up.offers.map(mapOffer) : undefined;
  const bestPlatform: UsedPlatformId = up.lowestPlatform === 'yahoo' ? 'yahoo' : 'rakuten';
  return {
    ...data,
    usedPricing: {
      ...up,
      rakuten: up.rakuten ? { ...up.rakuten, url: moshimoFor(up.rakuten.url, 'rakuten') } : null,
      yahoo: up.yahoo ? { ...up.yahoo, url: moshimoFor(up.yahoo.url, 'yahoo') } : null,
      ...(upOffers ? { offers: upOffers } : {}),
    },
    offers,
    used: { ...data.used, itemUrl: moshimoFor(data.used.itemUrl, bestPlatform) },
    unused: data.unused ? { ...data.unused, itemUrl: moshimoFor(data.unused.itemUrl, 'rakuten') } : null,
    rakutenSearchUrl: moshimoFor(data.rakutenSearchUrl, 'rakuten'),
    yahooSearchUrl: moshimoFor(data.yahooSearchUrl, 'yahoo'),
    amazonSearchUrl: moshimoFor(data.amazonSearchUrl, 'amazon'),
  };
}

/**
 * 商品タイトルから状態ランク (`conditionRank`) を自動判定する
 * - `"unused"`: タイトルに `未使用` / `新古` / `未開封` を含む
 * - `"rankA"`: タイトルに `Aランク` / `ランクA` / `超美品` / `極美品` / `美品` / `Sランク` を含む
 * - `"rankB"`: タイトルに `Bランク` / `ランクB` / `良品` を含む
 * - `"rankC"`: タイトルに `Cランク` / `ランクC` を含む
 * - `"used"`: 上記以外の一般中古品
 */
export function inferConditionRank(title: string, defaultRank: UsedConditionRank = 'used'): UsedConditionRank {
  const norm = String(title ?? '').normalize('NFKC');
  if (/未使用|新古|未開封/i.test(norm)) return 'unused';
  if (/Aランク|ランクA|超美品|極美品|美品|Sランク|ランクS/i.test(norm)) return 'rankA';
  if (/Bランク|ランクB|良品/i.test(norm)) return 'rankB';
  if (/Cランク|ランクC/i.test(norm)) return 'rankC';
  return defaultRank;
}

/**
 * 商品タイトルに `SIMフリー` または `SIMロック解除` を含むか判定する
 */
export function inferSimFree(title: string): boolean {
  const norm = String(title ?? '').normalize('NFKC');
  return /SIMフリー|SIMロック解除/i.test(norm);
}

/**
 * 複数の出品リストを結合・重複排除・価格昇順ソートし、最大 `maxOffers` 件（デフォルト15件）を返す
 */
export function mergeAndSortShopOffers(
  offerLists: Array<UsedShopOffer[] | undefined | null>,
  maxOffers = 15,
): UsedShopOffer[] {
  const seen = new Set<string>();
  const merged: UsedShopOffer[] = [];
  for (const list of offerLists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || !Number.isFinite(Number(raw.price)) || Number(raw.price) <= 0) continue;
      const platform: UsedPlatformId = raw.platform === 'yahoo' ? 'yahoo' : 'rakuten';
      const price = Number(raw.price);
      const title = String(raw.title ?? '').trim();
      const shopName = String(raw.shopName || (platform === 'yahoo' ? 'Yahoo!ショッピング店' : '楽天市場ショップ')).trim();
      const dedupeKey = `${platform}:${price}:${shopName}:${title.slice(0, 48)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const isTrusted = typeof raw.isTrusted === 'boolean' ? raw.isTrusted : isTrustedShop(shopName);
      const conditionRank: UsedConditionRank = raw.conditionRank || inferConditionRank(title, 'used');
      const simFree = typeof raw.simFree === 'boolean' ? raw.simFree : inferSimFree(title);
      merged.push({
        platform,
        price,
        title,
        shopName,
        isTrusted,
        conditionRank,
        simFree,
        url: String(raw.url || ''),
      });
    }
  }
  merged.sort((a, b) => a.price - b.price);
  return merged.slice(0, maxOffers);
}

/**
 * ショップ名が信頼できる大手中古ショップに該当するか判定する
 */
export function isTrustedShop(shopName: string): boolean {
  const norm = String(shopName ?? '').normalize('NFKC').toUpperCase();
  if (!norm) return false;
  return NORMALIZED_TRUSTED_SHOPS.some((k) => norm.includes(k.norm));
}

export interface SkuMatchContext {
  partNumbers?: string[];
  siblingPartNumbers?: string[];
  specOverrides?: Record<string, string | string[]>;
}

function extractPartCore4List(partNumbers?: string[] | string): string[] {
  if (!partNumbers) return [];
  const list = Array.isArray(partNumbers) ? partNumbers : [partNumbers];
  const out: string[] = [];
  for (const raw of list) {
    for (const m of String(raw ?? '').toUpperCase().matchAll(/\b[MFG]([A-Z0-9]{3}[0-9])(?:J|ZP|ZA|LL)?\/A\b/g)) {
      out.push(m[1]);
    }
  }
  return [...new Set(out)];
}

function titleHasPartCore4(upperTitle: string, core4: string): boolean {
  if (!core4) return false;
  return new RegExp(`\\b[MFG]${core4}(?:(?:J|ZP|ZA|LL)?\\/A|\\b)`, 'i').test(upperTitle);
}

/**
 * 厳密タイトル検証関数 (`isValidProductTitle`)
 * 1. NFKC正規化後にブラックリスト語句を完全除外
 * 2. 別モデル（Pro / Plus / Max / mini / e / Air 等）の誤爆を厳密に防止
 * 3. ストレージ容量・コア数・ケース仕様・スタンド仕様・J/A型番の一致確認と他SKUの除外
 */
export function isValidProductTitle(
  title: string,
  productName: string,
  storage = '',
  category = '',
  skuContext: SkuMatchContext | null = null,
): boolean {
  if (!title || !productName) return false;
  const normTitle = String(title).normalize('NFKC');
  const upperTitle = normTitle.toUpperCase();
  const normProd = String(productName).normalize('NFKC').trim();
  const upperProd = normProd.toUpperCase();

  const isWatchProd = /WATCH/i.test(normProd) || category === 'Apple Watch' || category === 'Watch';
  const isAirPodsProd = /^AIRPODS/i.test(normProd) || category === 'AirPods';
  const isAirTagProd = /AIRTAG/i.test(normProd);
  const isPencilProd = /PENCIL/i.test(normProd);
  const isDisplayProd = /STUDIO\s*DISPLAY|PRO\s*DISPLAY/i.test(normProd);
  const isAppleTvProd = /APPLE\s*TV/i.test(normProd);
  const isHomePodProd = /HOMEPOD/i.test(normProd);
  const isHomeViewProd = /HOMEVIEW/i.test(normProd);
  const isVisionProd = /VISION\s*PRO/i.test(normProd) || category === 'Vision';

  // [条件3] ブラックリスト文字列が1つでも含まれる場合は無条件で除外（公式名称のケース・ガラス・アダプタ同梱等は文脈判定）
  if (
    /\bFOR\s+(?:APPLE|AIRTAG|IPHONE|IPAD|MAC|MACBOOK|IMAC|WATCH|IWATCH|AIRPODS|HOMEPOD|VISION)\b/i.test(upperTitle) ||
    /\d+\s*台セット|まとめ売り|モックアップ|展示モック|外箱のみ|元箱のみ|部品取り|アクティベーションロック|基板のみ|液晶のみ|パネルのみ/i.test(upperTitle)
  ) {
    return false;
  }

  for (const word of NORMALIZED_BLACKLIST) {
    if (!upperTitle.includes(word)) continue;
    if (word === '用') {
      const strippedUse = upperTitle.replace(/未使用|使用感|使用少|使用済|使用品|使用期間|利用制限|自宅用|仕事用|業務用/g, '');
      if (!strippedUse.includes('用')) continue;
    }
    if (isAirPodsProd && word === 'ケース') {
      const hasOfficialChargingCase = /充電ケース|CHARGING\s*CASE/i.test(upperTitle);
      const isCaseOnlyOrCover = /ケースのみ|ケース単体|充電ケースのみ|保護ケース|シリコン|レザー|クリア|カラビナ|カバー/i.test(upperTitle);
      if (hasOfficialChargingCase && !isCaseOnlyOrCover) continue;
    }
    if (isWatchProd && (word === 'ケース' || word === 'バンド' || word === 'ベルト' || word === 'ガラス')) {
      const hasWatchBodyTerm =
        /\bGPS\b|CELLULAR|セルラー|アルミニウムケース|チタニウムケース|ステンレス(?:スチール)?ケース|セラミックケース|APPLE\s*WATCH\s*本体|\bEDITION\b/i.test(
          upperTitle,
        );
      const isBandOrCaseOnly =
        /バンドのみ|ベルトのみ|ケースのみ|バンド単体|ベルト単体|交換バンド|交換ベルト|替えバンド|替えベルト|ウォッチバンド|WATCH\s*バンド|レザーバンド|保護ケース|保護フィルム|ガラスフィルム|カバー|フィルム|充電器のみ|SLG\s*DESIGN|SPIGEN|CASETIFY/i.test(
          upperTitle,
        );
      if (hasWatchBodyTerm && !isBandOrCaseOnly) continue;
    }
    if (isVisionProd && (word === 'バンド' || word === 'ケース' || word === 'カバー' || word === 'バッテリー')) {
      const isVisionAccessoryOnly =
        /トラベルケース|ケースのみ|バンドのみ|バンド単体|バッテリーのみ|バッテリー単体|カバーのみ|保護カバー|保護ケース|シリコンカバー|レンズカバー/i.test(
          upperTitle,
        );
      if (!isVisionAccessoryOnly) continue;
    }
    if (isDisplayProd && word === 'ガラス') {
      if (!/保護ガラス|ガラスフィルム|強化ガラスフィルム/i.test(upperTitle)) continue;
    }
    if (isPencilProd && word === 'アダプタ') {
      if (/アダプタ同梱|アダプタ付|MQLY3|MYQW3/i.test(upperTitle) && !/アダプタのみ|アダプタ単体|変換アダプタのみ/i.test(upperTitle)) continue;
    }
    if ((isPencilProd || isAppleTvProd || isHomePodProd || isDisplayProd || isVisionProd) && word === '対応') {
      if (!/対応ケース|対応カバー|対応フィルム|対応ペン先|対応替芯|対応リモコンカバー|対応スタンド|対応ホルダー|対応マウント|対応バンド/i.test(upperTitle)) continue;
    }
    return false;
  }

  if (isAirPodsProd && /片耳|右耳のみ|左耳のみ|Lのみ|Rのみ|イヤーチップのみ|ダストガード/i.test(upperTitle)) {
    return false;
  }

  // [条件0] J/A 部品番号（MxxxxJ/A・整備済 FxxxxJ/A）による兄弟SKU誤混入の厳密除外
  if (skuContext && typeof skuContext === 'object') {
    const ownCores = extractPartCore4List(skuContext.partNumbers);
    const sibCores = extractPartCore4List(skuContext.siblingPartNumbers).filter((c) => !ownCores.includes(c));
    if (sibCores.length > 0) {
      const matchedOwn = ownCores.some((c) => titleHasPartCore4(upperTitle, c));
      const matchedSib = sibCores.some((c) => titleHasPartCore4(upperTitle, c));
      if (matchedSib && !matchedOwn) return false;
    }
  }

  // [条件1] 別モデル（上位/下位機種）の誤爆防止
  if (/^IPHONE/i.test(normProd) || category === 'iPhone') {
    if (!upperTitle.includes('IPHONE')) return false;
    if (/IPAD|MACBOOK|APPLE\s*WATCH|AIRPODS/i.test(upperTitle)) return false;

    const seMatch = normProd.match(/^iPhone\s*SE/i);
    const isIphoneAir = /^iPhone\s+Air\b/i.test(normProd);
    const isIphoneDuo = /^iPhone\s+Duo\b/i.test(normProd);
    const isOriginalIphone = /^iPhone$/i.test(normProd);

    if (seMatch) {
      if (!/IPHONE\s*SE\b/i.test(upperTitle)) return false;
      if (/第3世代|3rd/i.test(normProd)) {
        if (!/第\s*3\s*世代|3\s*世代|3RD|SE3|SE\s*3|2022|MMY/i.test(upperTitle)) return false;
      } else if (/第2世代|2nd/i.test(normProd)) {
        if (!/第\s*2\s*世代|2\s*世代|2ND|SE2|SE\s*2|2020|MX9|MXD|MHG|MHGP/i.test(upperTitle)) return false;
        if (/第\s*3\s*世代|3\s*世代|3RD|SE3|SE\s*3|2022/i.test(upperTitle)) return false;
      } else if (/第1世代|1st/i.test(normProd)) {
        if (/第\s*[23]\s*世代|[23]\s*世代|2ND|3RD|SE\s*[23]|2020|2022/i.test(upperTitle)) return false;
        if (!/第\s*1\s*世代|1\s*世代|1ST|初代|SE1|2016|A1723|A1662/i.test(upperTitle)) return false;
      }
    } else if (isIphoneAir) {
      if (!/IPHONE\s*(?:17\s*)?AIR\b/i.test(upperTitle)) return false;
      if (/\bPRO\b|\bMAX\b|\bPLUS\b|\bMINI\b|\bSE\b/i.test(upperTitle)) return false;
    } else if (isIphoneDuo) {
      if (!/IPHONE\s*(?:DUO|FOLD)\b/i.test(upperTitle)) return false;
    } else if (isOriginalIphone) {
      if (!/初代|2G|2007|\bA1203\b|MA712/i.test(upperTitle)) return false;
    } else {
      const tokenMatch = normProd.match(/^iPhone\s*(3GS|3G|4S|4|5[cs]|5|6s|6|7|8|1[1-9]e?|XR|XS|X)\b/i);
      const rawToken = tokenMatch ? tokenMatch[1].toUpperCase() : '';
      const eModel = rawToken.match(/^(\d+)E$/);
      const modelCode = eModel ? eModel[1] : rawToken;
      if (modelCode) {
        const wantPro = /\bPRO\b/i.test(normProd);
        const wantMax = /\bMAX\b/i.test(normProd);
        const wantPlus = /\bPLUS\b/i.test(normProd);
        const wantMini = /\bMINI\b/i.test(normProd);
        const wantE = Boolean(eModel);

        if (wantE) {
          const eRe = new RegExp(`IPHONE\\s*${modelCode}\\s*E(?![A-Z0-9])`, 'i');
          if (!eRe.test(upperTitle)) return false;
        } else {
          const baseRe = new RegExp(`IPHONE\\s*${modelCode}(?![0-9A-Z]|\\s*(?:E|S|C|GS|R)\\b)`, 'i');
          if (!baseRe.test(upperTitle)) return false;
          const afterModelRe = new RegExp(
            `IPHONE\\s*${modelCode}\\s*(PRO|PLUS|MAX|MINI|E)\\b`,
            'i',
          );
          if (!wantPro && !wantPlus && !wantMax && !wantMini && afterModelRe.test(upperTitle)) {
            return false;
          }
        }

        if (wantPro !== /\bPRO\b/i.test(upperTitle)) return false;
        if (wantMax !== /\bMAX\b/i.test(upperTitle)) return false;
        if (wantPlus !== /\bPLUS\b/i.test(upperTitle)) return false;
        if (wantMini !== /\bMINI\b/i.test(upperTitle)) return false;
        if (/IPHONE\s*SE\b|IPHONE\s*AIR\b|IPHONE\s*DUO\b/i.test(upperTitle)) return false;

        const allModelTokens = ['3GS', '3G', '4S', '4', '5S', '5C', '5', '6S', '6', '7', '8', 'XR', 'XS', 'X', '11', '12', '13', '14', '15', '16', '17', '18'];
        for (const on of allModelTokens) {
          if (on === rawToken || on === modelCode) continue;
          if (new RegExp(`IPHONE\\s*${on}(?![0-9A-Z])`, 'i').test(upperTitle)) return false;
        }
      }
    }
  } else if (/^IPAD/i.test(normProd) || category === 'iPad') {
    if (!upperTitle.includes('IPAD')) return false;
    const wantAir = /\bAIR\b/i.test(normProd);
    const wantPro = /\bPRO\b/i.test(normProd) && !/\(A\d+\s*PRO\)/i.test(normProd);
    const wantMini = /\bMINI\b/i.test(normProd);

    const hasAirInTitle = /IPAD\s*AIR|\bAIR(?:\s*\d+)?\b/i.test(upperTitle);
    const hasMiniInTitle = /IPAD\s*MINI|\bMINI(?:\s*\d+)?\b/i.test(upperTitle);
    const hasProInTitle =
      /\bIPAD\s*PRO\b|PRO(?:\s*\d+(?:\.\d+)?)?/i.test(upperTitle) &&
      (/\bIPAD\s*PRO\b/i.test(upperTitle) || (/\bPRO\b/i.test(upperTitle) && !/A\d+\s*PRO/i.test(upperTitle)));

    if (wantAir !== hasAirInTitle) return false;
    if (wantPro !== hasProInTitle) return false;
    if (wantMini !== hasMiniInTitle) return false;

    const aChipMatch = normProd.match(/\((A\d+(?:\s*Pro)?)\)/i);
    if (aChipMatch) {
      const aChip = aChipMatch[1].toUpperCase().replace(/\s+/g, '\\s*');
      if (/A16/i.test(aChipMatch[1])) {
        if (!new RegExp(`\\b${aChip}\\b|第\\s*11\\s*世代|11\\s*世代|2025`, 'i').test(upperTitle)) return false;
        if (/第\s*(?:[1-9]|10)\s*世代|(?:[1-9]|10)\s*世代/i.test(upperTitle)) return false;
      } else if (/A17/i.test(aChipMatch[1])) {
        if (!new RegExp(`\\b${aChip}\\b|第\\s*7\\s*世代|7\\s*世代|MINI\\s*7|2024`, 'i').test(upperTitle)) return false;
        if (/第\s*[1-68]\s*世代|MINI\s*[1-68]\b/i.test(upperTitle)) return false;
      } else if (/A20/i.test(aChipMatch[1])) {
        if (!new RegExp(`\\b${aChip}\\b|第\\s*8\\s*世代|8\\s*世代|MINI\\s*8|2026`, 'i').test(upperTitle)) return false;
        if (/第\s*[1-7]\s*世代|MINI\s*[1-7]\b|A17/i.test(upperTitle)) return false;
      } else if (!new RegExp(`\\b${aChip}\\b`, 'i').test(upperTitle)) {
        return false;
      }
    }

    const genMatch =
      normProd.match(/第(\d+)世代|(\d+)(?:st|nd|rd|th)\s+generation/i) ||
      normProd.match(/^iPad\s+(?:mini|Air)\s+(\d+)\b/i) ||
      normProd.match(/^iPad\s+(\d+)\b/i);
    const chipMatch = normProd.match(/\b(M\d+)\b/i);

    if (chipMatch) {
      const chip = chipMatch[1].toUpperCase();
      let altGenRe: RegExp | null = null;
      if (wantAir && chip === 'M2') altGenRe = /第\s*6\s*世代|AIR\s*6\b/i;
      else if (wantAir && chip === 'M3') altGenRe = /第\s*7\s*世代|AIR\s*7\b/i;
      else if (wantAir && chip === 'M4') altGenRe = /第\s*8\s*世代|AIR\s*8\b/i;
      const hasChip = new RegExp(`\\b${chip}\\b`, 'i').test(upperTitle) || (altGenRe ? altGenRe.test(upperTitle) : false);
      if (!hasChip) return false;
      for (const otherM of ['M1', 'M2', 'M3', 'M4', 'M5', 'M6']) {
        if (otherM !== chip && new RegExp(`\\b${otherM}\\b`, 'i').test(upperTitle)) return false;
      }
      if (wantAir && /AIR\s*2\b|第\s*[1-5]\s*世代/i.test(upperTitle)) return false;
    } else if (genMatch) {
      const genNum = genMatch[1] || genMatch[2];
      const prefixWord = wantMini ? 'MINI' : wantAir ? 'AIR' : 'IPAD';
      const genRe = new RegExp(
        `(第\\s*${genNum}\\s*世代|${genNum}\\s*世代|${genNum}(?:ST|ND|RD|TH)|第${genNum}(?!\\d)|${prefixWord}\\s*${genNum}(?![0-9.]))`,
        'i',
      );
      const mAlias =
        (wantAir && genNum === '5' && /\bM1\b/i.test(upperTitle)) ||
        (wantPro && /11/.test(normProd) && genNum === '3' && /\bM1\b/i.test(upperTitle)) ||
        (wantPro && /11/.test(normProd) && genNum === '4' && /\bM2\b/i.test(upperTitle)) ||
        (wantPro && /12\.9/.test(normProd) && genNum === '5' && /\bM1\b/i.test(upperTitle)) ||
        (wantPro && /12\.9/.test(normProd) && genNum === '6' && /\bM2\b/i.test(upperTitle));
      if (!genRe.test(upperTitle) && !mAlias) return false;
      if (!mAlias && /\bM[2-6]\b/i.test(upperTitle) && Number(genNum) <= 4 && !wantPro) return false;
    } else if (/^iPad$/i.test(normProd) || /^iPad\s+Air$/i.test(normProd) || /^iPad\s+mini$/i.test(normProd)) {
      if (/第\s*[2-9]\s*世代|第\s*1[01]\s*世代|\bM[1-6]\b|\bA1[4-9]\b|\bA20\b|(?:AIR|MINI|IPAD)\s*[2-9]\b/i.test(upperTitle)) {
        return false;
      }
      if (!/第\s*1\s*世代|1ST|初代|2010|2012|2013|A1219|A1337|A1432|A1454|A1474|A1475/i.test(upperTitle)) {
        return false;
      }
    }

    const inchMatch = normProd.match(/(\d+(?:\.\d+)?)\s*(?:インチ|-inch)/i);
    if (inchMatch) {
      const inchNum = inchMatch[1];
      const inchEsc = inchNum.replace('.', '\\.');
      if (!new RegExp(`(?<!\\d)${inchEsc}\\s*(?:インチ|INCH|型)?`, 'i').test(upperTitle)) return false;
      for (const otherInch of ['7.9', '8.3', '9.7', '10.2', '10.5', '10.9', '11', '12.9', '13']) {
        if (otherInch === inchNum) continue;
        if (inchNum === '11' && otherInch === '10.9') continue;
        const oEsc = otherInch.replace('.', '\\.');
        if (new RegExp(`(?<!\\d)${oEsc}\\s*(?:インチ|INCH|型)`, 'i').test(upperTitle)) return false;
      }
    }

    const normIpadStor = String(storage ?? '').normalize('NFKC');
    if (/CELLULAR/i.test(normIpadStor)) {
      if (!/CELLULAR|セルラー|SIMフリー|DOCOMO|ドコモ|\bAU\b|SOFTBANK|ソフトバンク|LTE|5G/i.test(upperTitle)) {
        return false;
      }
    } else if (/WI-?FI/i.test(normIpadStor)) {
      if (/CELLULAR|セルラー/i.test(upperTitle)) return false;
    }
    if (/Nano-?texture/i.test(normIpadStor)) {
      if (!/NANO-?TEXTURE|ナノテクスチャ/i.test(upperTitle)) return false;
    } else if (/iPad\s*Pro/i.test(normProd) && /\bM[456]\b/i.test(normProd)) {
      if (/NANO-?TEXTURE|ナノテクスチャ/i.test(upperTitle)) return false;
    }
  } else if (/WATCH/i.test(normProd) || category === 'Apple Watch' || category === 'Watch') {
    if (!upperTitle.includes('WATCH')) return false;
    const wantUltra = /\bULTRA\b/i.test(normProd);
    const wantSE = /\bSE\b/i.test(normProd);
    const seriesMatch = normProd.match(/Series\s*(\d+)/i);

    if (wantUltra !== /\bULTRA\b/i.test(upperTitle)) return false;
    if (wantSE !== /\bSE\b/i.test(upperTitle)) return false;
    if (seriesMatch) {
      const sNum = seriesMatch[1];
      const sRe = new RegExp(`(SERIES\\s*${sNum}|S${sNum})(?![0-9])`, 'i');
      if (!sRe.test(upperTitle)) return false;
      for (let n = 1; n <= 13; n++) {
        if (String(n) === sNum) continue;
        if (new RegExp(`SERIES\\s*${n}(?![0-9])`, 'i').test(upperTitle)) return false;
      }
    } else if (wantUltra) {
      const uMatch = normProd.match(/Ultra\s*(\d+)/i);
      if (uMatch) {
        const uNum = uMatch[1];
        if (!new RegExp(`ULTRA\\s*${uNum}|第\\s*${uNum}\\s*世代`, 'i').test(upperTitle)) return false;
      } else {
        if (/ULTRA\s*[234]|第\s*[234]\s*世代/i.test(upperTitle)) return false;
      }
    } else if (wantSE) {
      if (/SE\s*3|第3世代|3rd/i.test(normProd)) {
        if (!/SE\s*3|第\s*3\s*世代|3\s*世代|3RD|2025/i.test(upperTitle)) return false;
      } else if (/第2世代|2nd|SE\s*2/i.test(normProd)) {
        if (!/SE\s*2|第\s*2\s*世代|2\s*世代|2ND|2022|2024|MNJ|MNT|MR9|MXE/i.test(upperTitle)) return false;
        if (/SE\s*3|第\s*[13]\s*世代/i.test(upperTitle)) return false;
      } else {
        if (/SE\s*[23]|第\s*[23]\s*世代|2ND|3RD|2022|2024|2025/i.test(upperTitle)) return false;
      }
    } else if (/1st\s+generation|第1世代/i.test(normProd)) {
      if (/SERIES\s*\d+|ULTRA|\bSE\b/i.test(upperTitle)) return false;
      if (!/初代|第\s*1\s*世代|1ST|A1553|A1554/i.test(upperTitle)) return false;
    }

    const allMmMatches = [...upperTitle.matchAll(/(?<!\d)(38|40|41|42|44|45|46|49)\s*MM/gi)].map((m) => m[1]);
    if (new Set(allMmMatches).size >= 2 || /(?<!\d)(?:38|40|41|42|44|45|46)\s*[/／・]\s*(?:40|41|42|44|45|46|49)\s*MM/i.test(upperTitle)) {
      return false;
    }

    const normWatchSpec = String(storage ?? '').normalize('NFKC');
    const mmMatch = normWatchSpec.match(/(\d+)\s*mm/i);
    if (mmMatch) {
      const mmNum = mmMatch[1];
      if (!new RegExp(`(?<!\\d)${mmNum}\\s*MM`, 'i').test(upperTitle)) return false;
    }
    if (!wantUltra) {
      if (/CELLULAR/i.test(normWatchSpec)) {
        if (!/CELLULAR|セルラー/i.test(upperTitle)) return false;
      } else if (/\bGPS\b/i.test(normWatchSpec)) {
        if (/CELLULAR|セルラー/i.test(upperTitle)) return false;
      }
      if (/チタニウム|TITANIUM/i.test(normWatchSpec)) {
        if (!/チタニウム|チタン|TITANIUM/i.test(upperTitle)) return false;
        if (/アルミ|ALUMINUM|ALUMINIUM|ステンレス|STAINLESS|セラミック|CERAMIC/i.test(upperTitle)) return false;
      } else if (/ステンレス|STAINLESS/i.test(normWatchSpec)) {
        if (!/ステンレス|ステン(?!ド)|STAINLESS/i.test(upperTitle)) return false;
        if (/アルミ|ALUMINUM|ALUMINIUM|チタニウム|チタン|TITANIUM|セラミック|CERAMIC/i.test(upperTitle)) return false;
      } else if (/セラミック|CERAMIC/i.test(normWatchSpec)) {
        if (!/セラミック|CERAMIC/i.test(upperTitle)) return false;
        if (/アルミ|ステンレス|ステン(?!ド)|チタニウム|チタン/i.test(upperTitle)) return false;
      } else if (/18K|ゴールド/i.test(normWatchSpec)) {
        if (!/18K|EDITION/i.test(upperTitle)) return false;
        if (/アルミ|ステンレス|チタニウム|セラミック/i.test(upperTitle)) return false;
      } else if (/アルミ|ALUMINUM/i.test(normWatchSpec)) {
        if (/ステンレス|ステン(?!ド)|STAINLESS|チタニウム|チタン|TITANIUM|セラミック|CERAMIC|\b18K\b/i.test(upperTitle)) return false;
      }
    }
  } else if (/MAC/i.test(normProd) || category === 'Mac') {
    if (/IPAD|IPHONE|APPLE\s*WATCH|AIRPODS/i.test(upperTitle)) return false;
    if (/MACBOOK\s*AIR/i.test(normProd)) {
      if (!/MACBOOK\s*AIR/i.test(upperTitle) || /MACBOOK\s*PRO|MACBOOK\s*NEO/i.test(upperTitle)) return false;
    } else if (/MACBOOK\s*PRO/i.test(normProd)) {
      if (!/MACBOOK\s*PRO/i.test(upperTitle) || /MACBOOK\s*AIR|MACBOOK\s*NEO/i.test(upperTitle)) return false;
    } else if (/MACBOOK\s*NEO/i.test(normProd)) {
      if (!/MACBOOK\s*NEO/i.test(upperTitle)) return false;
    } else if (/^MACBOOK\b/i.test(normProd)) {
      if (!/\bMACBOOK\b/i.test(upperTitle) || /MACBOOK\s*(?:AIR|PRO|NEO)/i.test(upperTitle)) return false;
    } else if (/MAC\s*MINI/i.test(normProd)) {
      if (!/MAC\s*MINI/i.test(upperTitle)) return false;
    } else if (/IMAC\s*PRO/i.test(normProd)) {
      if (!/IMAC\s*PRO/i.test(upperTitle)) return false;
    } else if (/IMAC/i.test(normProd)) {
      if (!/\bIMAC\b/i.test(upperTitle) || /IMAC\s*PRO/i.test(upperTitle)) return false;
    } else if (/MAC\s*STUDIO/i.test(normProd)) {
      if (!/MAC\s*STUDIO/i.test(upperTitle)) return false;
    } else if (/MAC\s*PRO/i.test(normProd)) {
      if (!/\bMAC\s*PRO\b/i.test(upperTitle) || /MACBOOK\s*PRO|IMAC\s*PRO/i.test(upperTitle)) return false;
    } else if (/IBOOK/i.test(normProd)) {
      if (!/\bIBOOK\b/i.test(upperTitle)) return false;
    } else if (/POWERBOOK/i.test(normProd)) {
      if (!/\bPOWERBOOK\b/i.test(upperTitle)) return false;
    } else if (/POWER\s*MAC|POWER\s*MACINTOSH/i.test(normProd)) {
      if (!/POWER\s*MAC/i.test(upperTitle)) return false;
    } else if (/\bEMAC\b/i.test(normProd)) {
      if (!/\bEMAC\b/i.test(upperTitle)) return false;
    }

    const mChipTierMatch = normProd.match(/\b(M\d+)\s*(Pro|Max|Ultra)?\b/i);
    if (mChipTierMatch) {
      const mGen = mChipTierMatch[1].toUpperCase();
      const mTier = (mChipTierMatch[2] || '').toUpperCase();
      if (mTier) {
        if (!new RegExp(`\\b${mGen}\\s*${mTier}\\b`, 'i').test(upperTitle)) return false;
      } else {
        if (!new RegExp(`\\b${mGen}\\b`, 'i').test(upperTitle)) return false;
        if (new RegExp(`\\b${mGen}\\s*(?:PRO|MAX|ULTRA)\\b`, 'i').test(upperTitle)) return false;
      }
      for (const otherM of ['M1', 'M2', 'M3', 'M4', 'M5', 'M6']) {
        if (otherM !== mGen && new RegExp(`\\b${otherM}\\b`, 'i').test(upperTitle)) return false;
      }
    } else {
      if (/\bM[1-6](?:\s*(?:PRO|MAX|ULTRA))?\b/i.test(upperTitle)) return false;
      const yearMatch = normProd.match(/\b(199\d|20[012]\d)\b/);
      if (yearMatch) {
        const targetYear = yearMatch[1];
        if (!upperTitle.includes(targetYear)) return false;
      }
    }

    const macInchMatch = normProd.match(/(\d+(?:\.\d+)?)\s*(?:インチ|-inch)/i);
    if (macInchMatch) {
      const baseInch = Math.floor(Number(macInchMatch[1]));
      const inchRe = new RegExp(`(?<!\\d)${baseInch}(?:\\.\\d+)?\\s*(?:インチ|INCH|型)`, 'i');
      const isM1Air13 = /MACBOOK\s*AIR/i.test(normProd) && /\bM1\b/i.test(normProd) && baseInch === 13;
      if (!inchRe.test(upperTitle) && !isM1Air13) return false;
      for (const otherBase of [11, 12, 13, 14, 15, 16, 17, 20, 21, 24, 27]) {
        if (otherBase === baseInch) continue;
        if (new RegExp(`(?<!\\d)${otherBase}(?:\\.\\d+)?\\s*(?:インチ|INCH|型)`, 'i').test(upperTitle)) return false;
      }
    }

    const macSpecHint = [
      String(storage ?? ''),
      String(skuContext?.specOverrides?.soc ?? ''),
      String(skuContext?.specOverrides?.cpuCores ?? ''),
      String(skuContext?.specOverrides?.gpu ?? ''),
      String(skuContext?.specOverrides?.cpu ?? ''),
    ]
      .join(' ')
      .normalize('NFKC');
    const gpuCoreHint = macSpecHint.match(/(\d+)\s*(?:C|コア|-?CORE)\s*GPU/i)?.[1];
    if (gpuCoreHint) {
      const titleGpuCores = [...upperTitle.matchAll(/(\d+)\s*(?:コア|C|-?CORE)\s*GPU/gi)].map((m) => m[1]);
      if (titleGpuCores.length > 0 && !titleGpuCores.includes(gpuCoreHint)) return false;
    }
    const cpuCoreHint =
      macSpecHint.match(/(\d+)\s*(?:C|コア|-?CORE)\s*CPU/i)?.[1] ??
      String(skuContext?.specOverrides?.cpuCores ?? '').normalize('NFKC').match(/^(\d+)\s*コア/)?.[1];
    if (cpuCoreHint) {
      const titleCpuCores = [...upperTitle.matchAll(/(\d+)\s*(?:コア|C|-?CORE)\s*CPU/gi)].map((m) => m[1]);
      if (titleCpuCores.length > 0 && !titleCpuCores.includes(cpuCoreHint)) return false;
    }
    const intelTiers = ['I3', 'I5', 'I7', 'I9'].filter((t) => new RegExp(`CORE\\s*${t}\\b`, 'i').test(macSpecHint));
    if (intelTiers.length === 1) {
      const wantTier = intelTiers[0];
      const titleTiers = ['I3', 'I5', 'I7', 'I9'].filter((t) => new RegExp(`CORE\\s*${t}\\b`, 'i').test(upperTitle));
      if (titleTiers.length > 0 && !titleTiers.includes(wantTier)) return false;
    }
  } else if (isAirPodsProd) {
    if (!upperTitle.includes('AIRPODS')) return false;
    const wantPro = /\bPRO\b/i.test(normProd);
    const wantMax = /\bMAX\b/i.test(normProd);
    if (wantPro !== /\bPRO\b/i.test(upperTitle)) return false;
    if (wantMax !== /\bMAX\b/i.test(upperTitle)) return false;

    const normApStor = String(storage ?? '').normalize('NFKC');
    if (/PRODUCT\s*RED/i.test(normApStor)) {
      if (!/\bRED\b|レッド/i.test(upperTitle)) return false;
    }

    if (wantPro) {
      if (/3\b|第3世代|3rd/i.test(normProd)) {
        if (!/PRO\s*3|第\s*3\s*世代|3\s*世代|3RD/i.test(upperTitle)) return false;
      } else if (/2nd|第2世代/i.test(normProd)) {
        if (!/PRO\s*2|第\s*2\s*世代|2\s*世代|2ND|MTJV3|MQD83|A2931|A2698|A3047|A3048/i.test(upperTitle)) return false;
        if (/USB-?C/i.test(normApStor)) {
          if (/LIGHTNING|ライトニング|MQD83|A2698|A2699|A2700/i.test(upperTitle)) return false;
          if (!/USB-?C|TYPE-?C|MTJV3|A3047|A3048|A2968/i.test(upperTitle)) return false;
        } else if (/LIGHTNING/i.test(normApStor)) {
          if (/USB-?C|TYPE-?C|MTJV3|A3047|A3048|A2968/i.test(upperTitle)) return false;
        }
      } else if (/1st|第1世代/i.test(normProd)) {
        if (/PRO\s*[23]|第\s*[23]\s*世代|[23]\s*世代|2ND|3RD|MTJV3|MQD83/i.test(upperTitle)) return false;
        if (!/第\s*1\s*世代|1\s*世代|1ST|初代|MWP22|MLWK3|A2084|A2083/i.test(upperTitle)) return false;
        if (/MAGSAFE/i.test(normApStor)) {
          if (/MWP22/i.test(upperTitle)) return false;
          if (!/MAGSAFE|MLWK3|2021/i.test(upperTitle)) return false;
        } else if (/WIRELESS|ワイヤレス/i.test(normApStor)) {
          if (/MAGSAFE|MLWK3/i.test(upperTitle)) return false;
        }
      }
    } else if (wantMax) {
      if (/Max\s*2/i.test(normProd)) {
        if (!/MAX\s*2(?![0-9])|第\s*2\s*世代|2026/i.test(upperTitle)) return false;
      } else if (/USB-?C/i.test(normProd)) {
        if (!/USB-?C|2024|MWW/i.test(upperTitle)) return false;
        if (/MAX\s*2(?![0-9])|LIGHTNING/i.test(upperTitle)) return false;
      } else {
        if (/MAX\s*2(?![0-9])|USB-?C|MWW/i.test(upperTitle)) return false;
      }
    } else {
      const numMatch = normProd.match(/AirPods\s*(\d+)/i) || normProd.match(/\((\d+)(?:st|nd|rd|th)\s+generation\)/i) || normProd.match(/第(\d+)世代/);
      if (numMatch) {
        const genNum = numMatch[1];
        if (genNum === '1') {
          if (/AIRPODS\s*[2345]|第\s*[2345]\s*世代|[2345]\s*世代|MV7N2|MRXJ2|MME73|MPNY3|MXP63|MXP93/i.test(upperTitle)) return false;
          if (!/第\s*1\s*世代|1\s*世代|1ST|初代|MMEF2|A1523|A1722/i.test(upperTitle)) return false;
        } else if (genNum === '2') {
          if (!/AIRPODS\s*2|第\s*2\s*世代|2\s*世代|2ND|MV7N2|MRXJ2|A2031|A2032/i.test(upperTitle)) return false;
          if (/第\s*[1345]\s*世代|AIRPODS\s*[345]/i.test(upperTitle)) return false;
          if (/ワイヤレス|WIRELESS/i.test(normApStor)) {
            if (/MV7N2|有線/i.test(upperTitle)) return false;
            if (!/ワイヤレス|WIRELESS|MRXJ2|A1938/i.test(upperTitle)) return false;
          } else if (/有線|LIGHTNING/i.test(normApStor)) {
            if (/ワイヤレス|WIRELESS|MRXJ2|A1938/i.test(upperTitle)) return false;
          }
        } else if (genNum === '3') {
          if (!/AIRPODS\s*3|第\s*3\s*世代|3\s*世代|3RD|MME73|MPNY3|A2564|A2565/i.test(upperTitle)) return false;
          if (/第\s*[1245]\s*世代|AIRPODS\s*[245]/i.test(upperTitle)) return false;
          if (/MAGSAFE/i.test(normApStor)) {
            if (/MPNY3|A2897/i.test(upperTitle)) return false;
            if (/LIGHTNING/i.test(upperTitle) && !/MAGSAFE/i.test(upperTitle)) return false;
          } else if (/LIGHTNING/i.test(normApStor)) {
            if (/MAGSAFE|MME73|A2566/i.test(upperTitle)) return false;
          }
        } else {
          const genRe = new RegExp(`(AIRPODS\\s*${genNum}|第\\s*${genNum}\\s*世代|${genNum}\\s*世代|${genNum}(?:ST|ND|RD|TH))`, 'i');
          if (!genRe.test(upperTitle)) return false;
        }
      }
      if (/Active\s*Noise\s*Cancellation|アクティブノイズキャンセリング/i.test(normProd)) {
        if (!/ノイズキャンセリング|ANC|MXP93/i.test(upperTitle)) return false;
      } else if (/^AirPods\s*4$/i.test(normProd)) {
        if (/ノイズキャンセリング|ANC|MXP93/i.test(upperTitle)) return false;
      }
    }
  } else if (isAirTagProd) {
    if (!/AIRTAG|エアタグ/i.test(upperTitle)) return false;
    if (
      /ケース|カバー|キーリング|キーホルダー|フィルム|保護|ホルダー|ループ|ストラップ|カラビナ|シリコン|レザー|PUレザー|本革|ステッカー|シール|マウント|首輪|財布|ウォレット|カード型|互換|サードパーティ|スマートタグ|紛失防止タグ|スマートトラッカー|エアタグ用|AIRTAG用/i.test(
        upperTitle,
      )
    ) {
      return false;
    }
    const wantGen2 = /第2世代|2nd|AirTag\s*2/i.test(normProd);
    if (wantGen2) {
      if (!/第\s*2\s*世代|2\s*世代|2ND|AIRTAG\s*2\b|A2937/i.test(upperTitle)) return false;
    } else {
      if (/第\s*2\s*世代|2\s*世代|2ND|AIRTAG\s*2\b|A2937/i.test(upperTitle)) return false;
    }
    const normStor = String(storage ?? '').normalize('NFKC');
    if (/4\s*個|4pack/i.test(normStor)) {
      if (!/4\s*個|4\s*パック|4\s*PACK|4入り|MX542/i.test(upperTitle)) return false;
      if (/1\s*個(?:のみ|売り|入り)|バラ売り|単品/i.test(upperTitle)) return false;
    } else {
      const isSingleBreakout = /1\s*個|バラ売り|単品/i.test(upperTitle);
      if (!isSingleBreakout && /[234]\s*個(?:入り|セット|パック)?|4\s*パック|4\s*PACK|MX542/i.test(upperTitle)) {
        return false;
      }
    }
  } else if (isAppleTvProd) {
    if (!/APPLE\s*TV/i.test(upperTitle)) return false;
    if (
      /リモコン単体|リモコンのみ|SIRI\s*REMOTE\s*(?:単体|のみ)|リモコンカバー|リモコンケース|シリコンカバー|HDMI\s*ケーブル|電源ケーブルのみ|電源コードのみ|マウント|ブラケット|壁掛け|スタンドのみ|ホルダー/i.test(
        upperTitle,
      )
    ) {
      return false;
    }
    if (/SIRI\s*REMOTE/i.test(upperTitle) && !/APPLE\s*TV\s*(?:HD|4K)|(?:\b32|\b64|\b128)\s*GB/i.test(upperTitle)) {
      return false;
    }
    if (/APPLE\s*REMOTE\s*(?:単体|のみ)|純正リモコンのみ/i.test(upperTitle)) {
      return false;
    }
    const want4K = /\b4K\b/i.test(normProd);
    const wantHD = /\bHD\b/i.test(normProd);
    const normStor = String(storage ?? '').normalize('NFKC');
    if (want4K) {
      if (!/\b4K\b|A1842|A2169|A2737|A2843|A3593/i.test(upperTitle)) return false;
      if (/\b(?:A1218|A1378|A1427|A1469|A1625)\b|MA711|MB189|MC572|MD199|MGY52|MR912|\b(?:40|160)\s*GB\b/i.test(upperTitle)) {
        return false;
      }
      if (/第1世代|1st/i.test(normProd)) {
        if (!/第\s*1\s*世代|1\s*世代|1ST|2017|A1842|MQD22|MP7P2/i.test(upperTitle)) return false;
        if (/第\s*[234]\s*世代|[234]\s*世代|2021|2022|2026|A2169|A2737|A2843|A3593/i.test(upperTitle)) return false;
      } else if (/第2世代|2nd/i.test(normProd)) {
        if (!/第\s*2\s*世代|2\s*世代|2ND|2021|A2169|MXGY2|MXH02/i.test(upperTitle)) return false;
        if (/第\s*[134]\s*世代|[134]\s*世代|2017|2022|2026|A1842|A2737|A2843|A3593/i.test(upperTitle)) return false;
      } else if (/第3世代|3rd/i.test(normProd)) {
        if (!/第\s*3\s*世代|3\s*世代|3RD|2022|A2737|A2843|MN873|MN893/i.test(upperTitle)) return false;
        if (/第\s*[124]\s*世代|[124]\s*世代|2017|2021|2026|A1842|A2169|A3593/i.test(upperTitle)) return false;
      } else if (/第4世代|4th/i.test(normProd)) {
        if (!/第\s*4\s*世代|4\s*世代|4TH|2026|A3593/i.test(upperTitle)) return false;
      }
      if (/第[34]世代|3rd|4th/i.test(normProd)) {
        if (/Ethernet|128GB/i.test(normStor)) {
          if (/64\s*GB|MN873|A2737/i.test(upperTitle)) return false;
        } else if (/64GB|Wi-Fi/i.test(normStor)) {
          if (/ETHERNET|イーサネット|128\s*GB|MN893|A2843/i.test(upperTitle)) return false;
        }
      }
    } else if (wantHD) {
      if (
        /\b4K\b|\b(?:A1218|A1378|A1427|A1469|A1842|A2169|A2737|A2843|A3593)\b|MA711|MB189|MC572|MD199|MQD22|MP7P2|MXGY2|MXH02|MN873|MN893|\b(?:40|128|160)\s*GB\b/i.test(
          upperTitle,
        )
      ) {
        return false;
      }
      if (!/\bHD\b|第\s*4\s*世代|4\s*世代|4TH|A1625|MGY52|MR912|MHY93/i.test(upperTitle)) return false;
    } else {
      // 無印 Apple TV (第1世代 / 第2世代 / 第3世代)
      if (
        /\b4K\b|\bHD\b|SIRI\s*REMOTE|TVOS|第\s*4\s*世代|4\s*世代|4TH|\b(?:32|64|128)\s*GB\b|\b(?:A1625|A1842|A2169|A2737|A2843|A3593)\b|MGY52|MR912|MHY93|MQD22|MP7P2|MXGY2|MXH02|MN873|MN893/i.test(
          upperTitle,
        )
      ) {
        return false;
      }
      if (/第1世代|1st/i.test(normProd)) {
        if (/第\s*[23]\s*世代|[23]\s*世代|2ND|3RD|\b(?:A1378|A1427|A1469)\b|MC572|MD199/i.test(upperTitle)) {
          return false;
        }
        if (!/第\s*1\s*世代|1\s*世代|1ST|初代|2007|\bA1218\b|MA711|MB189|\b(?:40|160)\s*GB\b/i.test(upperTitle)) {
          return false;
        }
        if (/160\s*GB/i.test(normStor)) {
          if (/\b40\s*GB\b|MA711/i.test(upperTitle)) return false;
          if (!/\b160\s*GB\b|MB189/i.test(upperTitle)) return false;
        } else if (/40\s*GB/i.test(normStor)) {
          if (/\b160\s*GB\b|MB189/i.test(upperTitle)) return false;
          if (!/\b40\s*GB\b|MA711/i.test(upperTitle)) return false;
        }
      } else if (/第2世代|2nd/i.test(normProd)) {
        if (
          /第\s*[13]\s*世代|[13]\s*世代|1ST|3RD|初代|\b(?:A1218|A1427|A1469)\b|MA711|MB189|MD199|\b(?:40|160)\s*GB\b/i.test(
            upperTitle,
          )
        ) {
          return false;
        }
        if (!/第\s*2\s*世代|2\s*世代|2ND|2010|\bA1378\b|MC572/i.test(upperTitle)) return false;
      } else if (/第3世代|3rd/i.test(normProd)) {
        if (
          /第\s*[12]\s*世代|[12]\s*世代|1ST|2ND|初代|\b(?:A1218|A1378)\b|MA711|MB189|MC572|\b(?:40|160)\s*GB\b/i.test(
            upperTitle,
          )
        ) {
          return false;
        }
        if (!/第\s*3\s*世代|3\s*世代|3RD|2012|2013|REV\s*A|\b(?:A1427|A1469)\b|MD199/i.test(upperTitle)) return false;
      }
    }
  } else if (isHomePodProd) {
    if (!/HOMEPOD/i.test(upperTitle)) return false;
    if (/スタンド|マウント|ホルダー|カバー|ケース|電源アダプタのみ/i.test(upperTitle)) return false;
    const wantMini = /\bMINI\b/i.test(normProd);
    if (wantMini !== /\bMINI\b/i.test(upperTitle)) return false;
    const wantGen2 = /第2世代|2nd|mini\s*2/i.test(normProd);
    if (wantMini) {
      if (wantGen2 && !/MINI\s*2|第\s*2\s*世代|2\s*世代|2ND|2026|A3374/i.test(upperTitle)) return false;
      if (!wantGen2 && /MINI\s*2|第\s*2\s*世代|2\s*世代|2ND|2026|A3374/i.test(upperTitle)) return false;
    } else {
      if (wantGen2 && !/第\s*2\s*世代|2\s*世代|2ND|2023|MQJ73|MQJ83|A2825/i.test(upperTitle)) return false;
      if (!wantGen2 && /第\s*2\s*世代|2\s*世代|2ND|2023|MQJ73|MQJ83|A2825/i.test(upperTitle)) return false;
    }
  } else if (isHomeViewProd) {
    if (!/HOMEVIEW/i.test(upperTitle)) return false;
  } else if (isPencilProd) {
    if (!/APPLE\s*PENCIL|アップルペンシル/i.test(upperTitle)) return false;
    if (
      /ペン先|替芯|替え芯|チップ|交換ペン先|グリップ|カバー|ケース|キャップのみ|キャップ単体|ホルダー|シール|スキン|スリーブ|充電器のみ|アダプタのみ|変換アダプタ単体|互換|サードパーティ|タッチペン|スタイラスペン|PENCIL用|ペンシル用/i.test(
        upperTitle,
      )
    ) {
      return false;
    }
    if (/Pencil\s*Pro/i.test(normProd)) {
      if (!/PENCIL\s*PRO\b|ペンシル\s*PRO\b|MX2D3|A2538/i.test(upperTitle)) return false;
      if (/第\s*[12]\s*世代|[12]\s*世代|USB-?C|MK0C2|MQLY3|MU8F2|MUWA3|A1603|A2051|A3085/i.test(upperTitle)) return false;
    } else if (/USB-?C/i.test(normProd)) {
      if (!/USB-?C|MUWA3|A3085/i.test(upperTitle)) return false;
      if (/第\s*[12]\s*世代|[12]\s*世代|PENCIL\s*PRO|アダプタ同梱|MK0C2|MQLY3|MYQW3|MU8F2|MX2D3|A1603|A2051|A2538/i.test(upperTitle)) return false;
    } else if (/第2世代|2nd/i.test(normProd)) {
      if (!/第\s*2\s*世代|2\s*世代|2ND|MU8F2|A2051/i.test(upperTitle)) return false;
      if (/第\s*1\s*世代|1\s*世代|1ST|PENCIL\s*PRO|USB-?C|MK0C2|MQLY3|MUWA3|MX2D3|A1603|A3085|A2538/i.test(upperTitle)) return false;
    } else if (/第1世代|1st/i.test(normProd)) {
      if (!/第\s*1\s*世代|1\s*世代|1ST|MK0C2|MQLY3|MYQW3|A1603/i.test(upperTitle)) return false;
      if (/第\s*2\s*世代|2\s*世代|2ND|PENCIL\s*PRO|MU8F2|MUWA3|MX2D3|A2051|A3085|A2538/i.test(upperTitle)) return false;
    }
  } else if (isDisplayProd) {
    if (
      /モニターアームのみ|スタンドのみ|PRO\s*STANDのみ|VESAマウントアダプタのみ|ポリッシングクロス|保護フィルム|カバー/i.test(
        upperTitle,
      )
    ) {
      return false;
    }
    if (/Pro\s*Display\s*XDR/i.test(normProd)) {
      if (!/PRO\s*DISPLAY\s*XDR/i.test(upperTitle)) return false;
    } else if (/Studio\s*Display\s*XDR/i.test(normProd)) {
      if (!/STUDIO\s*DISPLAY\s*XDR/i.test(upperTitle)) return false;
    } else if (/Studio\s*Display\s*\(2026\)/i.test(normProd)) {
      if (!/STUDIO\s*DISPLAY/i.test(upperTitle) || /\bXDR\b/i.test(upperTitle)) return false;
      if (!/2026|第\s*2\s*世代|A3350/i.test(upperTitle)) return false;
    } else {
      if (!/STUDIO\s*DISPLAY/i.test(upperTitle) || /\bXDR\b|2026|A3350/i.test(upperTitle)) return false;
    }
    const normStor = String(storage ?? '').normalize('NFKC');
    if (/Nano-?texture/i.test(normStor)) {
      if (!/NANO-?TEXTURE|ナノテクスチャ/i.test(upperTitle)) return false;
    } else if (/標準ガラス/i.test(normStor)) {
      if (/NANO-?TEXTURE|ナノテクスチャ/i.test(upperTitle)) return false;
    }
    if (/VESA/i.test(normStor)) {
      if (!/VESA/i.test(upperTitle)) return false;
      if (/高さ調整|傾き・高さ/i.test(upperTitle)) return false;
    } else if (/高さ/i.test(normStor)) {
      if (!/高さ|HEIGHT/i.test(upperTitle)) return false;
      if (/VESA/i.test(upperTitle)) return false;
    } else if (/傾き/i.test(normStor)) {
      if (/VESA|高さ調整|傾き・高さ/i.test(upperTitle)) return false;
    }
  } else if (isVisionProd) {
    if (!/VISION\s*PRO/i.test(upperTitle)) return false;
    if (/トラベルケースのみ|バンドのみ|バッテリーのみ|ライトシーリングのみ|レンズインサート|スタンド|ホルダー|保護カバー/i.test(upperTitle)) {
      return false;
    }
    const wantM5 = /\bM5\b/i.test(normProd);
    if (wantM5 && !/\bM5\b|2025|A3416/i.test(upperTitle)) return false;
    if (!wantM5 && /\bM5\b|A3416/i.test(upperTitle)) return false;
  } else {
    if (!upperTitle.includes(upperProd)) return false;
  }

  // [条件2] ストレージ容量（MacはRAM/SSD分離）の一致確認（Watch・キャッシュ表記・無印Apple TV第1世代型番一致は専用処理）
  const isWatch = /WATCH/i.test(normProd) || category === 'Apple Watch' || category === 'Watch';
  const isMac = /MAC/i.test(normProd) || category === 'Mac';
  const normStorageRaw = String(storage ?? '').normalize('NFKC');
  const isCacheOnlyStorage = /キャッシュ/.test(normStorageRaw);
  const isClassicAtv1PartMatched =
    isAppleTvProd && !/\b(?:4K|HD)\b/i.test(normProd) && /MA711|MB189/i.test(upperTitle);

  const macMemStor = isMac ? parseMacMemoryAndStorage(normStorageRaw) : { ram: '', ssd: '' };
  if (isMac && macMemStor.ssd) {
    const ssdM = macMemStor.ssd.match(/^(\d+)(GB|TB)$/);
    if (ssdM) {
      const ssdRe =
        ssdM[2] === 'GB'
          ? new RegExp(`(?<!\\d)${ssdM[1]}\\s*G(?:B)?(?![A-Z0-9])`, 'i')
          : new RegExp(`(?<!\\d)${ssdM[1]}\\s*T(?:B)?(?![A-Z0-9])`, 'i');
      if (!ssdRe.test(upperTitle)) return false;
    }
    if (macMemStor.ram) {
      const ramM = macMemStor.ram.match(/^(\d+)(GB|TB)$/);
      if (ramM) {
        const ramNum = ramM[1];
        const ramRe = new RegExp(`(?<!\\d)${ramNum}\\s*G(?:B)?(?![A-Z0-9])`, 'i');
        if (!ramRe.test(upperTitle)) return false;
        for (const otherRam of ['4', '8', '12', '16', '18', '24', '32', '36', '48', '64', '96', '128', '192']) {
          if (otherRam === ramNum || `${otherRam}GB` === macMemStor.ssd) continue;
          const explicitOtherRamRe = new RegExp(
            `(?:(?<!\\d)${otherRam}\\s*G(?:B)?\\s*[/／]|(?:メモリ|RAM)\\s*[:：]?\\s*${otherRam}\\s*G(?:B)?(?![0-9]))`,
            'i',
          );
          if (explicitOtherRamRe.test(upperTitle)) return false;
        }
      }
    }
    const MAC_SSD_CAPACITIES = ['128GB', '256GB', '512GB', '1TB', '2TB', '4TB', '8TB'];
    for (const cap of MAC_SSD_CAPACITIES) {
      if (cap === macMemStor.ssd || cap === macMemStor.ram) continue;
      const mCap = cap.match(/^(\d+)(GB|TB)$/);
      if (!mCap) continue;
      const otherRe =
        mCap[2] === 'GB'
          ? new RegExp(`(?<!\\d)${mCap[1]}\\s*G(?:B)?(?![A-Z0-9])`, 'i')
          : new RegExp(`(?<!\\d)${mCap[1]}\\s*T(?:B)?(?![A-Z0-9])`, 'i');
      if (otherRe.test(upperTitle)) return false;
    }
  } else {
    const storMatch = normStorageRaw.toUpperCase().match(/\b(\d+)\s*(GB|TB)\b/);
    if (storMatch && !isWatch && !isCacheOnlyStorage && !isClassicAtv1PartMatched) {
      const targetNum = storMatch[1];
      const targetUnit = storMatch[2];
      const targetCap = `${targetNum}${targetUnit}`;

      const targetRe =
        targetUnit === 'GB'
          ? new RegExp(`(?<!\\d)${targetNum}\\s*G(?:B)?(?![A-Z0-9])`, 'i')
          : new RegExp(`(?<!\\d)${targetNum}\\s*T(?:B)?(?![A-Z0-9])`, 'i');

      if (!targetRe.test(upperTitle)) return false;

      const MAC_RAM_ONLY = new Set(['8GB', '16GB', '18GB', '24GB', '32GB', '36GB', '48GB', '64GB', '96GB']);
      for (const cap of ALL_CAPACITIES) {
        if (cap === targetCap) continue;
        if (isMac && MAC_RAM_ONLY.has(cap)) continue;
        const mCap = cap.match(/^(\d+)(GB|TB)$/);
        if (!mCap) continue;
        const otherRe =
          mCap[2] === 'GB'
            ? new RegExp(`(?<!\\d)${mCap[1]}\\s*G(?:B)?(?![A-Z0-9])`, 'i')
            : new RegExp(`(?<!\\d)${mCap[1]}\\s*T(?:B)?(?![A-Z0-9])`, 'i');
        if (otherRe.test(upperTitle)) return false;
      }
    }
  }

  return true;
}

export function parseMacMemoryAndStorage(rawStorage: string): { ram: string; ssd: string } {
  const norm = String(rawStorage ?? '').normalize('NFKC');
  const m = norm.match(/(\d+\s*(?:GB|TB))\s*[/／]\s*(\d+\s*(?:GB|TB))/i);
  if (!m) return { ram: '', ssd: '' };
  return {
    ram: m[1].replace(/\s+/g, '').toUpperCase(),
    ssd: m[2].replace(/\s+/g, '').toUpperCase(),
  };
}

/** カテゴリに応じた楽天ジャンルIDを返す */
export function getRakutenGenreId(category: Category | string): string {
  if (category in RAKUTEN_GENRE_IDS) return RAKUTEN_GENRE_IDS[category];
  if (/tv|home|アクセサリ|accessory|vision/i.test(category)) return '';
  if (/airpods/i.test(category)) return RAKUTEN_GENRE_IDS.AirPods;
  if (/watch/i.test(category)) return RAKUTEN_GENRE_IDS.Watch;
  if (/ipad/i.test(category)) return RAKUTEN_GENRE_IDS.iPad;
  if (/mac/i.test(category)) return RAKUTEN_GENRE_IDS.Mac;
  return RAKUTEN_GENRE_IDS.iPhone;
}

/** カテゴリに応じたYahoo!ショッピング genre_category_id を返す */
export function getYahooGenreCategoryId(category: Category | string): string {
  if (category in YAHOO_GENRE_CATEGORY_IDS) return YAHOO_GENRE_CATEGORY_IDS[category];
  if (/tv|home|アクセサリ|accessory|vision/i.test(category)) return '';
  if (/airpods/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.AirPods;
  if (/watch/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.Watch;
  if (/ipad/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.iPad;
  if (/mac/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.Mac;
  return YAHOO_GENRE_CATEGORY_IDS.iPhone;
}

/** SKU・製品情報から発売時Apple直販価格(税込)を取得する */
export function getLaunchApplePrice(product: Product, sku: Sku): number | null {
  if (sku.priceHistory.length > 0 && sku.priceHistory[0].appleStorePrice > 0) {
    return sku.priceHistory[0].appleStorePrice;
  }
  if (sku.carriers.apple?.launchPrice && sku.carriers.apple.launchPrice > 0) {
    return sku.carriers.apple.launchPrice;
  }
  const rawSpec = product.specs?.launchPriceJpy;
  if (typeof rawSpec === 'string') {
    const m = rawSpec.replace(/,/g, '').match(/¥?(\d{4,7})/);
    if (m) return Number(m[1]);
  }
  return null;
}

/** SKU・製品情報から現行/最終Apple直販価格(税込)を取得する */
export function getCurrentApplePrice(product: Product, sku: Sku): number | null {
  if (sku.priceHistory.length > 0) {
    const last = sku.priceHistory[sku.priceHistory.length - 1];
    if (last.appleStorePrice > 0) return last.appleStorePrice;
  }
  if (sku.carriers.apple?.currentPrice && sku.carriers.apple.currentPrice > 0) {
    return sku.carriers.apple.currentPrice;
  }
  return getLaunchApplePrice(product, sku);
}

/** 製品カテゴリ・発売年・バリアントに応じた中古価格の上下限サニティしきい値 */
export function calcPriceBounds(opts: {
  launchPrice?: number | null;
  currentPrice?: number | null;
  category?: string;
  releaseDate?: string;
  storage?: string;
  productName?: string;
} = {}): { minPrice: number; maxPrice: number } {
  const launch = Number(opts.launchPrice) > 0 ? Number(opts.launchPrice) : 0;
  const curr = Number(opts.currentPrice) > 0 ? Number(opts.currentPrice) : launch;
  const lowRef = launch > 0 && curr > 0 ? Math.min(launch, curr) : launch || curr;
  const highRef = Math.max(launch, curr, lowRef);
  if (lowRef <= 0) return { minPrice: 3000, maxPrice: 1500000 };

  const normProd = String(opts.productName ?? '').normalize('NFKC');
  const normStor = String(opts.storage ?? '').normalize('NFKC');
  const category = String(opts.category ?? '');
  const relMs = opts.releaseDate ? Date.parse(`${opts.releaseDate}T00:00:00Z`) : NaN;
  const ageYears = Number.isFinite(relMs) ? Math.max(0, (Date.now() - relMs) / (365.25 * 864e5)) : 3;

  if (/AirTag/i.test(normProd)) {
    if (/4\s*個|4pack/i.test(normStor)) {
      return { minPrice: 8500, maxPrice: Math.max(26000, Math.round(highRef * 1.45)) };
    }
    return { minPrice: 2200, maxPrice: Math.max(8500, Math.round(highRef * 1.55)) };
  }
  if (/Pencil/i.test(normProd)) {
    return {
      minPrice: Math.max(4200, Math.round(lowRef * 0.32)),
      maxPrice: Math.max(Math.round(highRef * 1.35), highRef + 4000),
    };
  }
  if (/Studio\s*Display|Pro\s*Display/i.test(normProd)) {
    return {
      minPrice: Math.max(75000, Math.round(lowRef * 0.35)),
      maxPrice: Math.round(highRef * 1.45),
    };
  }
  if (/Vision\s*Pro/i.test(normProd) || category === 'Vision') {
    return {
      minPrice: Math.max(180000, Math.round(lowRef * 0.30)),
      maxPrice: Math.round(highRef * 1.35),
    };
  }
  if (/HomePod/i.test(normProd)) {
    const isMini = /\bmini\b/i.test(normProd);
    return {
      minPrice: isMini ? Math.max(5000, Math.round(lowRef * 0.38)) : Math.max(10000, Math.round(lowRef * 0.28)),
      maxPrice: Math.max(isMini ? 30000 : 58000, Math.round(highRef * 1.4)),
    };
  }
  if (/Apple\s*TV/i.test(normProd)) {
    if (/\b4K\b/i.test(normProd)) {
      const isRecent4K = /第[34]世代|3rd|4th/i.test(normProd);
      return {
        minPrice: isRecent4K ? Math.max(9500, Math.round(lowRef * 0.42)) : 5500,
        maxPrice: Math.max(36000, Math.round(highRef * 1.35) + 5000),
      };
    }
    if (/\bHD\b/i.test(normProd)) {
      return { minPrice: 3500, maxPrice: 28000 };
    }
    return { minPrice: 1800, maxPrice: Math.max(28000, Math.round(highRef * 1.5)) };
  }
  if (/^AirPods/i.test(normProd) || category === 'AirPods') {
    if (/\bMax\b/i.test(normProd)) {
      return { minPrice: Math.max(22000, Math.round(lowRef * 0.30)), maxPrice: Math.round(highRef * 1.35) };
    }
    return {
      minPrice: ageYears <= 3 ? Math.max(7500, Math.round(lowRef * 0.32)) : Math.max(3500, Math.round(lowRef * 0.18)),
      maxPrice: Math.max(Math.round(highRef * 1.35), highRef + 5000),
    };
  }

  const ageRatio =
    ageYears <= 1.5
      ? 0.36
      : ageYears <= 3.5
        ? 0.28
        : ageYears <= 6.0
          ? 0.18
          : ageYears <= 10.0
            ? 0.10
            : 0.05;
  const isVintage = ageYears > 8;
  const catFloor =
    category === 'Mac'
      ? isVintage
        ? 4000
        : 15000
      : /Watch/i.test(category)
        ? isVintage
          ? 2500
          : 6000
        : category === 'iPad'
          ? isVintage
            ? 2500
            : 7000
          : isVintage
            ? 2500
            : 8000;

  const minPrice = Math.max(catFloor, Math.round(lowRef * ageRatio));
  const maxPrice =
    ageYears > 14
      ? Math.max(Math.round(highRef * 3.0), 180000)
      : Math.max(Math.round(highRef * 1.45), highRef + 20000);
  return { minPrice, maxPrice };
}

/** 発売時価格・文脈に応じたノイズ除外下限価格 */
export function calcMinPrice(
  launchPrice: number | null | undefined,
  opts?: {
    currentPrice?: number | null;
    category?: string;
    releaseDate?: string;
    storage?: string;
    productName?: string;
  },
): number {
  if (opts && (opts.productName || opts.category || opts.storage || opts.releaseDate || opts.currentPrice)) {
    return calcPriceBounds({ launchPrice, ...opts }).minPrice;
  }
  if (!launchPrice || !Number.isFinite(launchPrice) || launchPrice <= 0) return 5000;
  if (launchPrice <= 6000) return Math.max(Math.round(launchPrice * 0.45), 2000);
  if (launchPrice <= 12000) return Math.max(Math.round(launchPrice * 0.28), 2200);
  if (launchPrice <= 25000) return Math.max(Math.round(launchPrice * 0.30), 3500);
  return Math.max(Math.round(launchPrice * 0.18), 5000);
}

/** リセールバリュー（残価率）= （現在の中古最安値 ÷ 発売時Apple直販価格）× 100 */
export function calcResaleRate(usedPrice: number | null | undefined, launchPrice: number | null | undefined): number | null {
  if (!usedPrice || !launchPrice || launchPrice <= 0) return null;
  return Math.round((usedPrice / launchPrice) * 100);
}

export function cleanSearchProductName(productName: string, category = ''): string {
  let s = String(productName ?? '').normalize('NFKC').trim();
  s = s.replace(/Vision\s+Pro\s*\(M2\)/gi, 'Vision Pro');

  if (/^(?:HomePod(?:\s+mini)?|(?:Apple\s+)?AirTag|AirPods(?:\s+Pro)?)\s*\((?:第1世代|1st\s+generation)\)$/i.test(s)) {
    s = s.replace(/\s*\((?:第1世代|1st\s+generation)\)$/i, '');
  }

  s = s
    .replace(/\((\d+)(?:st|nd|rd|th)\s+generation\)/gi, '第$1世代')
    .replace(/with\s+Active\s+Noise\s+Cancellation/gi, 'アクティブノイズキャンセリング')
    .replace(/with\s+Wireless\s+Charging\s+Case/gi, 'ワイヤレス充電ケース')
    .replace(/with\s+USB-C/gi, 'USB-C')
    .replace(/(\d+(?:\.\d+)?)\s*-?\s*inch\b/gi, '$1インチ');

  const isMac = category === 'Mac' || /^(?:MacBook|iMac|Mac\s+(?:mini|Studio|Pro)|iBook|PowerBook|Power\s*Mac)\b/i.test(s);
  if (isMac) {
    s = s
      .replace(/\b(?:Four|Two)\s+(?:Ports?|Thunderbolt(?:\s*\d+)?\s*ports?)\b/gi, ' ')
      .replace(/\b\d+\s*-?\s*core\b/gi, ' ')
      .replace(/\bRetina(?:\s*[45]K)?\b/gi, ' ')
      .replace(/\bPROLED\s+XDR\b/gi, ' ')
      .replace(/\b(?:Early|Mid|Late|Summer|Spring|Fall|Winter|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(?=\d{4}\b)/gi, ' ')
      .replace(/\b(?:Revision\s+[A-Z]|Slot\s+Loading|Flat\s+Panel)\b/gi, ' ');
    if (/\bM[1-9]\b/i.test(s)) {
      s = s.replace(/\b202\d\b/g, ' ');
    }
  }

  if (/^(?:AirTag|Studio\s+Display|Pro\s+Display)/i.test(s)) {
    s = `Apple ${s}`;
  }

  return s
    .replace(/[()（）+/]/g, ' ')
    .replace(/(?<!USB)-(?!C\b|texture|Fi\b)/gi, ' ')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractStorageToken(storage: string, category = '', productName = ''): string {
  const norm = String(storage ?? '').normalize('NFKC').trim();
  if (!norm || norm === '-') return '';
  if (/watch/i.test(category)) {
    const mm = norm.match(/\b(\d+mm)\b/i)?.[1] ?? '';
    const isUltra = /\bUltra\b/i.test(String(productName ?? ''));
    let mat = '';
    if (!isUltra) {
      if (/チタニウム/i.test(norm)) mat = 'チタニウム';
      else if (/ステンレス/i.test(norm)) mat = 'ステンレス';
      else if (/セラミック/i.test(norm)) mat = 'セラミック';
      else if (/18K/i.test(norm)) mat = '18K';
    }
    const connToken = !isUltra && !mat && /Cellular/i.test(norm) ? 'Cellular' : '';
    return [mm, mat, connToken].filter(Boolean).join(' ');
  }
  if (/キャッシュ/.test(norm)) return '';
  if (/4\s*個入り|4pack/i.test(norm)) return '4';
  if (/1\s*個入り|1pack/i.test(norm)) return '';
  if (!/ipad/i.test(category)) {
    if (/Nano-?texture/i.test(norm) && /VESA/i.test(norm)) return 'Nano-texture VESA';
    if (/Nano-?texture/i.test(norm)) return 'Nano-texture';
    if (/標準ガラス/i.test(norm) && /VESA/i.test(norm)) return 'VESA';
    if (/標準ガラス/i.test(norm)) return '';
  }
  if (/airpods/i.test(category)) {
    if (/USB-?C/i.test(norm) && !/USB-?C/i.test(String(productName ?? ''))) return 'USB-C';
    if (/ワイヤレス|Wireless/i.test(norm) && /2nd|第2世代/i.test(String(productName ?? ''))) return 'ワイヤレス';
    if (/MagSafe/i.test(norm) && /1st|第1世代|3rd|第3世代/i.test(String(productName ?? ''))) return 'MagSafe';
    return '';
  }
  if (/PRODUCT\s*RED/i.test(norm)) return 'RED';
  if (/^(?:Wi-Fi|標準|標準ベースモデル|標準（.*）)$/i.test(norm)) return '';

  if (/mac/i.test(category) || /\d+\s*(?:GB|TB)\s*[/／]\s*\d+\s*(?:GB|TB)/i.test(norm)) {
    const { ram, ssd } = parseMacMemoryAndStorage(norm);
    if (ram && ssd) return `${ram} ${ssd}`;
    if (ssd) return ssd;
  }

  const m = norm.match(/\b(\d+\s*(?:GB|TB))\b/i);
  const cap = m ? m[1].replace(/\s+/g, '') : '';
  if (cap && /ipad/i.test(category)) {
    const parts = [cap];
    if (/Cellular/i.test(norm)) parts.push('Cellular');
    if (/Nano-?texture/i.test(norm)) parts.push('Nano-texture');
    return parts.join(' ');
  }
  return cap;
}

export function resolveSkuSearchStorage(sku: Sku, category = ''): string {
  const label = String(sku.label ?? '').trim();
  const storage = String(sku.storage ?? '').trim();
  const conn = String(sku.connectivity ?? '').trim();
  const combined = `${storage} ${label}`.trim();

  if (sku.caseMaterial || /watch/i.test(category)) {
    if (label && /\d+\s*mm/i.test(label) && (sku.caseMaterial ? label.includes(sku.caseMaterial) : true)) {
      return label;
    }
    const mm = combined.match(/(\d+\s*mm)/i)?.[1]?.replace(/\s+/g, '') ?? '';
    return [mm, sku.caseMaterial || '', conn && conn !== '-' ? conn : ''].filter(Boolean).join(' ').trim() || label || storage;
  }
  if (/ipad/i.test(category) && storage && storage !== '-') {
    const baseConn = /Cellular/i.test(`${conn} ${label}`) ? `${storage} Cellular` : `${storage} Wi-Fi`;
    if ((sku.glassType && /Nano-?texture/i.test(sku.glassType)) || /Nano-?texture/i.test(label)) {
      return `${baseConn} Nano-texture`;
    }
    return baseConn;
  }
  if (sku.glassType || /標準ガラス|Nano-?texture/i.test(combined)) {
    return [sku.glassType || storage || label, sku.standType || ''].filter(Boolean).join(' ').trim();
  }
  if (typeof sku.packCount === 'number' || /[14]\s*個入り|[14]pack/i.test(combined)) {
    return label || storage;
  }
  if (/airpods/i.test(category)) {
    const apRaw = label && label !== '-' ? label : storage;
    return /^(?:標準|-)$/i.test(apRaw) ? '' : apRaw;
  }
  if (/PRODUCT\)?RED/i.test(label)) {
    return 'PRODUCT RED';
  }
  if (conn && /Ethernet/i.test(conn) && /128\s*GB/i.test(combined)) {
    return '128GB Ethernet';
  }
  if (/キャッシュ/.test(combined)) {
    return '8GB (キャッシュ用)';
  }
  if (/mac/i.test(category) && label && /\d+\s*(?:MB|GB|TB)\s*[/／]\s*\d+/i.test(label)) {
    return label;
  }
  const raw = storage && storage !== '-' ? storage : label;
  if (/^(?:Wi-Fi|標準|標準ベースモデル|標準（.*）|-)$/i.test(raw)) {
    return '';
  }
  return raw;
}

/** 楽天検索用キーワード `${製品名} ${容量} 中古` (または `未使用`) を組み立てる */
export function buildSearchKeyword(
  productName: string,
  storage: string,
  condition: '中古' | '未使用' = '中古',
  category = '',
): string {
  const cleanName = cleanSearchProductName(productName, category);
  const cleanStorage = extractStorageToken(storage, category, productName);
  return [cleanName, cleanStorage, condition].filter(Boolean).join(' ');
}

/** Yahoo!ショッピングAPI (v3) 用AND検索＋マイナス検索つきクエリを組み立てる */
export function buildYahooSearchQuery(productName: string, storage: string, category = ''): string {
  const cleanName = cleanSearchProductName(productName, category);
  const cleanStorage = extractStorageToken(storage, category, productName);
  const negTerms = buildYahooNegativeTerms(productName, category);
  return [cleanName, cleanStorage, negTerms].filter(Boolean).join(' ');
}

/** Yahoo!ショッピングAPI (v3) のリクエストパラメータを生成する (results=20) */
export function buildYahooSearchParams(opts: {
  yahooAppId: string;
  productName: string;
  storage: string;
  category: string;
  launchPrice?: number | null;
  currentPrice?: number | null;
  releaseDate?: string;
}): URLSearchParams {
  const query = buildYahooSearchQuery(opts.productName, opts.storage, opts.category);
  const genreCategoryId = getYahooGenreCategoryId(opts.category);
  const { minPrice: priceFrom, maxPrice: priceTo } = calcPriceBounds({
    launchPrice: opts.launchPrice,
    currentPrice: opts.currentPrice,
    category: opts.category,
    releaseDate: opts.releaseDate,
    storage: opts.storage,
    productName: opts.productName,
  });

  return new URLSearchParams({
    appid: opts.yahooAppId,
    query,
    condition: 'used',
    ...(genreCategoryId ? { genre_category_id: genreCategoryId } : {}),
    price_from: String(priceFrom),
    ...(Number.isFinite(priceTo) && priceTo > priceFrom ? { price_to: String(priceTo) } : {}),
    sort: '+price',
    results: '20',
  });
}

/** 楽天市場のWeb検索URL（素のURL。表示時は applyMoshimoLinks / toMoshimoUrl で変換） */
export function buildRakutenWebUrl(opts: {
  productName: string;
  storage: string;
  category: string;
  launchPrice?: number | null;
  currentPrice?: number | null;
  releaseDate?: string;
  condition?: '中古' | '未使用';
}): string {
  const keyword = buildSearchKeyword(opts.productName, opts.storage, opts.condition ?? '中古', opts.category);
  const genreId = getRakutenGenreId(opts.category);
  const { minPrice, maxPrice } = calcPriceBounds({
    launchPrice: opts.launchPrice,
    currentPrice: opts.currentPrice,
    category: opts.category,
    releaseDate: opts.releaseDate,
    storage: opts.storage,
    productName: opts.productName,
  });
  const encodedKw = encodeURIComponent(keyword).replace(/%20/g, '+');
  const qs = new URLSearchParams({
    min: String(minPrice),
    ...(Number.isFinite(maxPrice) && maxPrice > minPrice ? { max: String(maxPrice) } : {}),
    nitem: buildRakutenNgKeyword(opts.productName, opts.category),
    s: '2',
  });
  if (genreId) {
    return `https://search.rakuten.co.jp/search/mall/${encodedKw}/${genreId}/?${qs.toString()}`;
  }
  return `https://search.rakuten.co.jp/search/mall/${encodedKw}/?${qs.toString()}`;
}

/** Yahoo!ショッピングのWeb検索URL */
export function buildYahooWebUrl(opts: {
  productName: string;
  storage: string;
  category: string;
  launchPrice?: number | null;
  currentPrice?: number | null;
  releaseDate?: string;
}): string {
  const cleanName = cleanSearchProductName(opts.productName, opts.category);
  const cleanStorage = extractStorageToken(opts.storage, opts.category, opts.productName);
  const normProd = String(opts.productName ?? '').normalize('NFKC');
  const omitBareCase = /WATCH|^AIRPODS|VISION\s*PRO|STUDIO\s*DISPLAY|PRO\s*DISPLAY/i.test(normProd) || /watch|airpods|vision|mac/i.test(String(opts.category ?? ''));
  const extraNeg =
    /Apple\s*TV/i.test(normProd) && !/\b4K\b/i.test(normProd)
      ? /\bHD\b/i.test(normProd)
        ? '-4K'
        : '-4K -HD'
      : '';
  const p = [cleanName, cleanStorage, '中古', omitBareCase ? '-保護ケース -ケースのみ' : '-ケース', '-フィルム', '-ジャンク', extraNeg].filter(Boolean).join(' ');
  const cid = getYahooGenreCategoryId(opts.category);
  const { minPrice: pf, maxPrice: pt } = calcPriceBounds({
    launchPrice: opts.launchPrice,
    currentPrice: opts.currentPrice,
    category: opts.category,
    releaseDate: opts.releaseDate,
    storage: opts.storage,
    productName: opts.productName,
  });
  const qs = new URLSearchParams({
    p,
    ...(cid ? { cid } : {}),
    pf: String(pf),
    ...(Number.isFinite(pt) && pt > pf ? { pt: String(pt) } : {}),
    used: '1',
    X: '2',
  });
  return `https://shopping.yahoo.co.jp/search?${qs.toString()}`;
}

/** Amazon.co.jp の検索URL（整備済品・新品。素のURL） */
export function buildAmazonWebUrl(opts: { productName: string; storage: string; category: string }): string {
  const cleanName = cleanSearchProductName(opts.productName, opts.category);
  const cleanStorage = extractStorageToken(opts.storage, opts.category, opts.productName);
  const k = [/^Apple\b/i.test(cleanName) ? '' : 'Apple', cleanName, cleanStorage].filter(Boolean).join(' ');
  return `https://www.amazon.co.jp/s?${new URLSearchParams({ k }).toString()}`;
}

/** 機種・容量から3大モール（楽天市場・Yahoo!・Amazon）の もしも経由検索URLを生成 */
export function buildMallSearchUrlsForSku(product: Product, sku: Sku): {
  rakuten: string;
  yahoo: string;
  amazon: string;
} {
  const launchPrice = getLaunchApplePrice(product, sku);
  const currentPrice = getCurrentApplePrice(product, sku);
  const storage = resolveSkuSearchStorage(sku, product.category);
  const base = { productName: product.name, storage, category: product.category };
  return {
    rakuten: moshimoFor(
      buildRakutenWebUrl({ ...base, launchPrice, currentPrice, releaseDate: product.releaseDate, condition: '中古' }),
      'rakuten',
    ),
    yahoo: moshimoFor(buildYahooWebUrl({ ...base, launchPrice, currentPrice, releaseDate: product.releaseDate }), 'yahoo'),
    amazon: moshimoFor(buildAmazonWebUrl(base), 'amazon'),
  };
}

/**
 * 候補リストから「大手ショップ (`isTrustedShop: true`) の最安値」を最優先で採用し、
 * 大手ショップが0件の場合のみ「一般ショップの最安値（参考価格）」を採用する
 */
function selectBestValidatedCandidate(
  candidates: UsedPlatformOffer[],
  offers: UsedShopOffer[] = [],
): UsedPlatformOffer | null {
  if (!candidates.length) return null;
  const sorted = [...candidates].sort((a, b) => a.price - b.price);
  const trusted = sorted.filter((c) => c.isTrustedShop);
  if (trusted.length > 0) return { ...trusted[0], offers };
  return { ...sorted[0], offers };
}

export function pickCheapestRakutenOffer(
  items: any[],
  minPrice: number,
  productName: string,
  storage = '',
  category = '',
  defaultRank: UsedConditionRank = 'used',
  maxPrice = Infinity,
  skuContext: SkuMatchContext | null = null,
): UsedPlatformOffer | null {
  if (!Array.isArray(items)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const candidates: UsedPlatformOffer[] = [];
  const rawOffers: UsedShopOffer[] = [];
  for (const raw of items.slice(0, 45)) {
    const it = raw?.Item ?? raw;
    if (!it) continue;
    const price = Number(it.itemPrice ?? it.price);
    const title = String(it.itemName ?? it.title ?? '');
    const shopName = String(it.shopName || '楽天市場ショップ');
    if (!Number.isFinite(price) || price < minPrice || (Number.isFinite(maxPrice) && price > maxPrice)) continue;
    if (!isValidProductTitle(title, productName, storage, category, skuContext)) continue;
    const url = moshimoFor(String(it.itemUrl || it.url || ''), 'rakuten');
    const trusted = isTrustedShop(shopName);
    candidates.push({
      price,
      shopName,
      url,
      updatedAt: today,
      itemName: title,
      isTrustedShop: trusted,
      source: 'api',
    });
    rawOffers.push({
      platform: 'rakuten',
      price,
      title,
      shopName,
      isTrusted: trusted,
      conditionRank: inferConditionRank(title, defaultRank),
      simFree: inferSimFree(title),
      url,
    });
  }
  const offers = mergeAndSortShopOffers([rawOffers], 15);
  return selectBestValidatedCandidate(candidates, offers);
}

/**
 * Yahoo!ショッピングAPI (v3) の上位20件から
 * 厳密タイトル検証 (`isValidProductTitle`) ＋ 大手ショップ優先 (`isTrustedShop`) で最安の1件を採用する
 */
export function pickCheapestYahooOffer(
  hits: any[],
  minPrice: number,
  productName: string,
  storage = '',
  category = '',
  defaultRank: UsedConditionRank = 'used',
  maxPrice = Infinity,
  skuContext: SkuMatchContext | null = null,
): UsedPlatformOffer | null {
  if (!Array.isArray(hits)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const candidates: UsedPlatformOffer[] = [];
  const rawOffers: UsedShopOffer[] = [];
  for (const hit of hits.slice(0, 20)) {
    if (!hit) continue;
    const price = Number(hit.price);
    const title = String(hit.name ?? '');
    const shopName = String(hit.seller?.name || 'Yahoo!ショッピング店');
    if (!Number.isFinite(price) || price < minPrice || (Number.isFinite(maxPrice) && price > maxPrice)) continue;
    if (!isValidProductTitle(title, productName, storage, category, skuContext)) continue;
    const url = moshimoFor(String(hit.url || ''), 'yahoo');
    const trusted = isTrustedShop(shopName);
    candidates.push({
      price,
      shopName,
      url,
      updatedAt: today,
      itemName: title,
      isTrustedShop: trusted,
      source: 'api',
    });
    rawOffers.push({
      platform: 'yahoo',
      price,
      title,
      shopName,
      isTrusted: trusted,
      conditionRank: inferConditionRank(title, defaultRank),
      simFree: inferSimFree(title),
      url,
    });
  }
  const offers = mergeAndSortShopOffers([rawOffers], 15);
  return selectBestValidatedCandidate(candidates, offers);
}

/** Yahoo!ショッピング Client ID（YAHOO_CLIENT_ID 優先・旧 YAHOO_APP_ID も可。Node / Vite 両対応） */
export function resolveYahooAppId(): string {
  const keys = ['YAHOO_CLIENT_ID', 'YAHOO_APP_ID', 'VITE_YAHOO_CLIENT_ID', 'VITE_YAHOO_APP_ID'];
  try {
    const metaEnv = (import.meta as any)?.env;
    for (const k of keys) if (metaEnv?.[k]) return String(metaEnv[k]).trim();
  } catch { /* ignore */ }
  try {
    const procEnv = (globalThis as any)?.process?.env;
    for (const k of keys) if (procEnv?.[k]) return String(procEnv[k]).trim();
  } catch { /* ignore */ }
  return '';
}

function hashCode(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function isRealApiOffer(offer: UsedPlatformOffer | null | undefined): boolean {
  if (!offer) return false;
  const src = String(offer.source ?? '');
  return src === 'api' || src === 'live';
}

/**
 * 実APIから取得されたオファーのみから出品リスト（最大15件）を構築する。
 * 推定相場時（実APIデータ未取得時）には架空の店舗名やダミー出品を一切生成せず空配列を返す。
 */
export function buildRealShopOffers(params: {
  rakutenOffer: UsedPlatformOffer | null;
  yahooOffer: UsedPlatformOffer | null;
  existingOffers?: UsedShopOffer[];
  isEstimated: boolean;
}): UsedShopOffer[] {
  const { rakutenOffer, yahooOffer, existingOffers, isEstimated } = params;
  if (isEstimated) return [];

  const directOffers: UsedShopOffer[] = [];
  if (rakutenOffer && isRealApiOffer(rakutenOffer) && rakutenOffer.price > 0 && rakutenOffer.shopName) {
    const rTitle = rakutenOffer.itemName || `${rakutenOffer.shopName} 出品`;
    directOffers.push({
      platform: 'rakuten',
      price: rakutenOffer.price,
      title: rTitle,
      shopName: rakutenOffer.shopName,
      isTrusted: rakutenOffer.isTrustedShop ?? isTrustedShop(rakutenOffer.shopName),
      conditionRank: inferConditionRank(rTitle, 'used'),
      simFree: inferSimFree(rTitle),
      url: rakutenOffer.url,
    });
  }
  if (yahooOffer && isRealApiOffer(yahooOffer) && yahooOffer.price > 0 && yahooOffer.shopName) {
    const yTitle = yahooOffer.itemName || `${yahooOffer.shopName} 出品`;
    directOffers.push({
      platform: 'yahoo',
      price: yahooOffer.price,
      title: yTitle,
      shopName: yahooOffer.shopName,
      isTrusted: yahooOffer.isTrustedShop ?? isTrustedShop(yahooOffer.shopName),
      conditionRank: inferConditionRank(yTitle, 'used'),
      simFree: inferSimFree(yTitle),
      url: yahooOffer.url,
    });
  }

  return mergeAndSortShopOffers(
    [
      existingOffers,
      isRealApiOffer(rakutenOffer) ? rakutenOffer?.offers : undefined,
      isRealApiOffer(yahooOffer) ? yahooOffer?.offers : undefined,
      directOffers,
    ],
    15,
  );
}

/** 楽天・Yahoo!のオファーから `UsedPricing` 横断比較オブジェクトを組み立てる */
export function buildUsedPricing(
  rakutenOffer: UsedPlatformOffer | null,
  yahooOffer: UsedPlatformOffer | null,
  launchPrice: number | null | undefined,
  extraOffers?: UsedShopOffer[],
): UsedPricing {
  const rIsApi = isRealApiOffer(rakutenOffer);
  const yIsApi = isRealApiOffer(yahooOffer);
  const anyApi = rIsApi || yIsApi;
  const rTrusted = rIsApi && Boolean(rakutenOffer?.isTrustedShop);
  const yTrusted = yIsApi && Boolean(yahooOffer?.isTrustedShop);

  let lowestPlatform: UsedPlatformId = 'rakuten';
  let lowestPrice = rakutenOffer?.price ?? yahooOffer?.price ?? 0;

  const pickCheaper = (r: UsedPlatformOffer, y: UsedPlatformOffer) => {
    if (rTrusted && !yTrusted) {
      lowestPlatform = 'rakuten';
      lowestPrice = r.price;
    } else if (!rTrusted && yTrusted) {
      lowestPlatform = 'yahoo';
      lowestPrice = y.price;
    } else if (y.price < r.price) {
      lowestPlatform = 'yahoo';
      lowestPrice = y.price;
    } else {
      lowestPlatform = 'rakuten';
      lowestPrice = r.price;
    }
  };

  if (rIsApi && yIsApi && rakutenOffer && yahooOffer) {
    pickCheaper(rakutenOffer, yahooOffer);
  } else if (rIsApi && rakutenOffer) {
    lowestPlatform = 'rakuten';
    lowestPrice = rakutenOffer.price;
  } else if (yIsApi && yahooOffer) {
    lowestPlatform = 'yahoo';
    lowestPrice = yahooOffer.price;
  } else if (rakutenOffer && yahooOffer) {
    pickCheaper(rakutenOffer, yahooOffer);
  } else if (yahooOffer) {
    lowestPlatform = 'yahoo';
    lowestPrice = yahooOffer.price;
  }

  const offers = anyApi
    ? mergeAndSortShopOffers(
        [
          extraOffers,
          rIsApi ? rakutenOffer?.offers : undefined,
          yIsApi ? yahooOffer?.offers : undefined,
        ],
        15,
      )
    : [];

  return {
    lowestPrice,
    lowestPlatform,
    resaleValuePercent: calcResaleRate(lowestPrice, launchPrice),
    isEstimated: !anyApi,
    rakuten: rakutenOffer
      ? {
          ...rakutenOffer,
          shopName: rIsApi ? rakutenOffer.shopName : '',
          isTrustedShop: rIsApi ? (rakutenOffer.isTrustedShop ?? isTrustedShop(rakutenOffer.shopName)) : false,
          source: rIsApi ? 'api' : 'mock',
        }
      : null,
    yahoo: yahooOffer
      ? {
          ...yahooOffer,
          shopName: yIsApi ? yahooOffer.shopName : '',
          isTrustedShop: yIsApi ? (yahooOffer.isTrustedShop ?? isTrustedShop(yahooOffer.shopName)) : false,
          source: yIsApi ? 'api' : 'mock',
        }
      : null,
    ...(offers.length > 0 ? { offers } : {}),
  };
}

/**
 * APIキー未設定時またはオフライン時の推定中古・未使用品最安値ジェネレータ
 * （実データ未取得時は特定の店舗名や「大手認定」を一切付与しない）
 */
export function estimateUsedMarketData(product: Product, sku: Sku): UsedMarketData {
  return applyMoshimoLinks(estimateUsedMarketDataRaw(product, sku));
}

function estimateUsedMarketDataRaw(product: Product, sku: Sku): UsedMarketData {
  const launchPrice = getLaunchApplePrice(product, sku);
  const latestPrice = getCurrentApplePrice(product, sku) ?? launchPrice ?? 98800;
  const basePrice = launchPrice ?? latestPrice;
  const storageLabel = resolveSkuSearchStorage(sku, product.category);
  const { minPrice } = calcPriceBounds({
    launchPrice,
    currentPrice: latestPrice,
    category: product.category,
    releaseDate: product.releaseDate,
    storage: storageLabel,
    productName: product.name,
  });
  const genreId = getRakutenGenreId(product.category);
  const keyword = buildSearchKeyword(product.name, storageLabel, '中古', product.category);
  const today = new Date().toISOString().slice(0, 10);
  const seed = hashCode(`${product.id}:${sku.id}`);

  const rakutenSearchUrl = buildRakutenWebUrl({
    productName: product.name,
    storage: storageLabel,
    category: product.category,
    launchPrice,
    currentPrice: latestPrice,
    releaseDate: product.releaseDate,
    condition: '中古',
  });
  const yahooSearchUrl = buildYahooWebUrl({
    productName: product.name,
    storage: storageLabel,
    category: product.category,
    launchPrice,
    currentPrice: latestPrice,
    releaseDate: product.releaseDate,
  });
  const amazonSearchUrl = buildAmazonWebUrl({
    productName: product.name,
    storage: storageLabel,
    category: product.category,
  });

  if (sku.usedPricing && sku.usedPricing.lowestPrice > 0) {
    const rIsApi = isRealApiOffer(sku.usedPricing.rakuten);
    const yIsApi = isRealApiOffer(sku.usedPricing.yahoo);
    const hasRealApi = !sku.usedPricing.isEstimated && (rIsApi || yIsApi);

    const normalizedRakuten: UsedPlatformOffer | null = sku.usedPricing.rakuten
      ? {
          ...sku.usedPricing.rakuten,
          shopName: rIsApi ? sku.usedPricing.rakuten.shopName : '',
          url: sku.usedPricing.rakuten.url || rakutenSearchUrl,
          isTrustedShop: rIsApi
            ? (sku.usedPricing.rakuten.isTrustedShop ?? isTrustedShop(sku.usedPricing.rakuten.shopName))
            : false,
          source: rIsApi ? 'api' : 'mock',
        }
      : null;
    const normalizedYahoo: UsedPlatformOffer | null = sku.usedPricing.yahoo
      ? {
          ...sku.usedPricing.yahoo,
          shopName: yIsApi ? sku.usedPricing.yahoo.shopName : '',
          url: sku.usedPricing.yahoo.url || yahooSearchUrl,
          isTrustedShop: yIsApi
            ? (sku.usedPricing.yahoo.isTrustedShop ?? isTrustedShop(sku.usedPricing.yahoo.shopName))
            : false,
          source: yIsApi ? 'api' : 'mock',
        }
      : null;

    const offers = buildRealShopOffers({
      rakutenOffer: normalizedRakuten,
      yahooOffer: normalizedYahoo,
      existingOffers: hasRealApi ? sku.usedPricing.offers : [],
      isEstimated: !hasRealApi,
    });

    const up: UsedPricing = {
      ...sku.usedPricing,
      isEstimated: !hasRealApi,
      rakuten: normalizedRakuten,
      yahoo: normalizedYahoo,
      offers,
    };
    const best = up.lowestPlatform === 'yahoo' ? up.yahoo ?? up.rakuten : up.rakuten ?? up.yahoo;
    const unusedOfferFromOffers = offers.find((o) => o.conditionRank === 'unused');
    return {
      productId: product.id,
      skuId: sku.id,
      keyword,
      genreId,
      minPrice,
      launchPrice,
      usedPricing: up,
      offers,
      used: {
        price: up.lowestPrice,
        shopName: hasRealApi ? (best?.shopName ?? '') : '',
        itemName: hasRealApi ? (best?.itemName ?? '') : '',
        itemUrl: best?.url ?? (up.lowestPlatform === 'yahoo' ? yahooSearchUrl : rakutenSearchUrl),
        isTrustedShop: hasRealApi ? Boolean(best?.isTrustedShop) : false,
      },
      unused:
        hasRealApi && unusedOfferFromOffers
          ? {
              price: unusedOfferFromOffers.price,
              shopName: unusedOfferFromOffers.shopName,
              itemName: unusedOfferFromOffers.title,
              itemUrl: unusedOfferFromOffers.url,
              isTrustedShop: unusedOfferFromOffers.isTrusted,
            }
          : null,
      resaleRate: up.resaleValuePercent ?? calcResaleRate(up.lowestPrice, launchPrice),
      source: hasRealApi ? 'api' : 'mock',
      isEstimated: !hasRealApi,
      rakutenSearchUrl,
      yahooSearchUrl,
      amazonSearchUrl,
      fetchedAt: today,
    };
  }

  const relMs = Date.parse((product.releaseDate || '2023-09-22') + 'T00:00:00Z');
  const nowMs = Date.now();
  const ageYears = Math.max(0, (nowMs - (Number.isFinite(relMs) ? relMs : nowMs)) / (365.25 * 864e5));

  const catFactor =
    product.category === 'iPhone'
      ? 0.84
      : product.category === 'iPad'
        ? 0.78
        : product.category === 'Mac'
          ? 0.75
          : 0.68;

  const decay = Math.pow(0.86, ageYears);
  const jitter = ((seed % 7) - 3) * 0.008;
  const rawRatio = Math.min(0.9, Math.max(0.18, catFactor * decay + jitter));

  const baseUsed = Math.max(minPrice, Math.round((basePrice * rawRatio) / 1000) * 1000 - 200);
  const yahooDelta = seed % 2 === 0 ? -1000 : 1000;
  const rakutenPrice = Math.max(minPrice, baseUsed);
  const yahooPrice = Math.max(minPrice, baseUsed + yahooDelta);

  const rakutenOffer: UsedPlatformOffer = {
    price: rakutenPrice,
    shopName: '',
    url: rakutenSearchUrl,
    updatedAt: today,
    isTrustedShop: false,
    source: 'mock',
  };

  const yahooOffer: UsedPlatformOffer = {
    price: yahooPrice,
    shopName: '',
    url: yahooSearchUrl,
    updatedAt: today,
    isTrustedShop: false,
    source: 'mock',
  };

  const usedPricing = buildUsedPricing(rakutenOffer, yahooOffer, launchPrice, []);
  const bestOffer = usedPricing.lowestPlatform === 'yahoo' ? yahooOffer : rakutenOffer;

  return {
    productId: product.id,
    skuId: sku.id,
    keyword,
    genreId,
    minPrice,
    launchPrice,
    usedPricing,
    offers: [],
    used: {
      price: usedPricing.lowestPrice,
      shopName: '',
      itemName: '',
      itemUrl: bestOffer.url,
      isTrustedShop: false,
    },
    unused: null,
    resaleRate: usedPricing.resaleValuePercent,
    source: 'mock',
    isEstimated: true,
    rakutenSearchUrl,
    yahooSearchUrl,
    amazonSearchUrl,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * 楽天市場（/api/used-price 経由のAPIキー不要抽出）＆ Yahoo!ショッピングAPI (v3) の横断最安値を取得する関数
 */
const memoryCache = new Map<string, UsedMarketData>();

export async function fetchUsedMarketPrice(
  product: Product,
  sku: Sku,
  options?: { yahooAppId?: string; forceRefresh?: boolean },
): Promise<UsedMarketData> {
  const cacheKey = `${product.id}__${sku.id}`;
  if (!options?.forceRefresh && memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey)!;
  }

  const launchPrice = getLaunchApplePrice(product, sku);
  const currentPrice = getCurrentApplePrice(product, sku);
  const storageTerm = resolveSkuSearchStorage(sku, product.category);
  const { minPrice, maxPrice } = calcPriceBounds({
    launchPrice,
    currentPrice,
    category: product.category,
    releaseDate: product.releaseDate,
    storage: storageTerm,
    productName: product.name,
  });
  const genreId = getRakutenGenreId(product.category);
  const keyword = buildSearchKeyword(product.name, storageTerm, '中古', product.category);
  const yahooAppId = options?.yahooAppId?.trim() || resolveYahooAppId();
  const fallback = estimateUsedMarketData(product, sku);

  const siblingPartNumbers = product.skus
    .filter((k) => k.id !== sku.id)
    .flatMap((k) => k.partNumbers ?? []);
  const skuContext: SkuMatchContext = {
    partNumbers: sku.partNumbers ?? [],
    siblingPartNumbers,
    specOverrides: sku.specOverrides,
  };

  // 1) ローカル/Cloudflare の `/api/used-price` プロキシエンドポイントが利用可能な場合
  if (typeof window !== 'undefined') {
    try {
      const proxyParams = new URLSearchParams({
        productId: product.id,
        skuId: sku.id,
        productName: product.name,
        storage: storageTerm,
        ...(sku.caseMaterial ? { caseMaterial: sku.caseMaterial } : {}),
        ...(sku.connectivity && sku.connectivity !== '-' ? { connectivity: sku.connectivity } : {}),
        ...(sku.partNumbers?.length ? { partNumbers: sku.partNumbers.join(',') } : {}),
        ...(siblingPartNumbers.length ? { siblingPartNumbers: siblingPartNumbers.join(',') } : {}),
        category: product.category,
        launchPrice: launchPrice ? String(launchPrice) : '',
        ...(currentPrice ? { currentPrice: String(currentPrice) } : {}),
        releaseDate: product.releaseDate || '',
      });
      const res = await fetch(`/api/used-price?${proxyParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.usedPricing && typeof data.usedPricing.lowestPrice === 'number') {
          const isApiSource =
            !data.isEstimated &&
            (data.source === 'api' ||
              data.source === 'cached_catalog' ||
              isRealApiOffer(data.usedPricing.rakuten) ||
              isRealApiOffer(data.usedPricing.yahoo));

          // ライブ取得が推定フォールバックで、かつ products.json 側に既に事前収集済みの実API価格がある場合は実価格を維持
          if (!isApiSource && !fallback.isEstimated && fallback.source === 'api') {
            const preserved: UsedMarketData = {
              ...fallback,
              sourceStatus: data.sourceStatus && typeof data.sourceStatus === 'object' ? data.sourceStatus : fallback.sourceStatus,
            };
            memoryCache.set(cacheKey, preserved);
            return preserved;
          }

          const rOffer = data.usedPricing.rakuten
            ? {
                ...data.usedPricing.rakuten,
                shopName: isRealApiOffer(data.usedPricing.rakuten) ? data.usedPricing.rakuten.shopName : '',
                isTrustedShop: isRealApiOffer(data.usedPricing.rakuten)
                  ? (data.usedPricing.rakuten.isTrustedShop ?? isTrustedShop(data.usedPricing.rakuten.shopName))
                  : false,
              }
            : fallback.usedPricing.rakuten;
          const yOffer = data.usedPricing.yahoo
            ? {
                ...data.usedPricing.yahoo,
                shopName: isRealApiOffer(data.usedPricing.yahoo) ? data.usedPricing.yahoo.shopName : '',
                isTrustedShop: isRealApiOffer(data.usedPricing.yahoo)
                  ? (data.usedPricing.yahoo.isTrustedShop ?? isTrustedShop(data.usedPricing.yahoo.shopName))
                  : false,
              }
            : fallback.usedPricing.yahoo;
          const apiOffers: UsedShopOffer[] = isApiSource
            ? Array.isArray(data.usedPricing.offers)
              ? data.usedPricing.offers
              : Array.isArray(data.offers)
                ? data.offers
                : []
            : [];
          const up = buildUsedPricing(rOffer, yOffer, launchPrice, apiOffers);
          const best = up.lowestPlatform === 'yahoo' ? up.yahoo ?? up.rakuten! : up.rakuten ?? up.yahoo!;
          const result: UsedMarketData = {
            productId: product.id,
            skuId: sku.id,
            keyword,
            genreId,
            minPrice,
            launchPrice,
            usedPricing: up,
            offers: isApiSource ? (up.offers ?? []) : [],
            used: {
              price: up.lowestPrice,
              shopName: isApiSource ? best.shopName : '',
              itemName: isApiSource ? (best.itemName ?? '') : '',
              itemUrl: best.url,
              isTrustedShop: isApiSource ? Boolean(best.isTrustedShop) : false,
            },
            unused: isApiSource ? (data.unused ?? null) : null,
            resaleRate: up.resaleValuePercent,
            source: isApiSource ? 'api' : 'mock',
            isEstimated: !isApiSource,
            rakutenSearchUrl: fallback.rakutenSearchUrl,
            yahooSearchUrl: fallback.yahooSearchUrl,
            amazonSearchUrl: fallback.amazonSearchUrl,
            sourceStatus: data.sourceStatus && typeof data.sourceStatus === 'object' ? data.sourceStatus : undefined,
            fetchedAt: data.fetchedAt ?? new Date().toISOString(),
          };
          const normalized = applyMoshimoLinks(result);
          memoryCache.set(cacheKey, normalized);
          return normalized;
        }
      }
    } catch {
      /* プロキシ未応答時は直接API呼び出しまたはフォールバックへ */
    }
  }

  // 2) プロキシ未応答時: Yahoo!ショッピングAPI（YAHOO_CLIENT_ID）のみブラウザから直接取得
  if (yahooAppId) {
    let yahooOffer = null as UsedPlatformOffer | null;
    try {
      const yParams = buildYahooSearchParams({
        yahooAppId,
        productName: product.name,
        storage: storageTerm,
        category: product.category,
        launchPrice,
        currentPrice,
        releaseDate: product.releaseDate,
      });
      const yRes = await fetch(`${YAHOO_API_ENDPOINT}?${yParams.toString()}`);
      if (yRes.ok) {
        const yJson = await yRes.json();
        yahooOffer = pickCheapestYahooOffer(
          yJson?.hits ?? [],
          minPrice,
          product.name,
          storageTerm,
          product.category,
          'used',
          maxPrice,
          skuContext,
        );
      }
    } catch {
      /* ignore */
    }

    if (yahooOffer) {
      const finalRakuten = fallback.usedPricing.rakuten;
      const usedPricing = buildUsedPricing(finalRakuten, yahooOffer, launchPrice, yahooOffer.offers ?? []);
      const best = usedPricing.lowestPlatform === 'yahoo' ? yahooOffer : finalRakuten ?? yahooOffer;
      const result: UsedMarketData = {
        productId: product.id,
        skuId: sku.id,
        keyword,
        genreId,
        minPrice,
        launchPrice,
        usedPricing,
        offers: usedPricing.offers ?? [],
        used: {
          price: usedPricing.lowestPrice,
          shopName: best.shopName,
          itemName: best.itemName ?? '',
          itemUrl: best.url,
          isTrustedShop: Boolean(best.isTrustedShop),
        },
        unused: null,
        resaleRate: usedPricing.resaleValuePercent,
        source: 'api',
        isEstimated: false,
        rakutenSearchUrl: fallback.rakutenSearchUrl,
        yahooSearchUrl: fallback.yahooSearchUrl,
        amazonSearchUrl: fallback.amazonSearchUrl,
        sourceStatus: { rakuten: 'unavailable', yahoo: 'ok' },
        fetchedAt: new Date().toISOString(),
      };
      const normalized = applyMoshimoLinks(result);
      memoryCache.set(cacheKey, normalized);
      return normalized;
    }
  }

  // 3) フォールバック（モック/推定値）
  memoryCache.set(cacheKey, fallback);
  return fallback;
}

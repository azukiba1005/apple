/**
 * 4大キャリア最新端末価格 ＆ 楽天市場・Yahoo!ショッピング中古最安値 自動収集モジュール＆CLIスクリプト
 * 出力先: data/cache/live-prices-cache.json
 *
 * 1. 楽天モバイル（新品キャリア価格）の取得:
 *    - APIキー不要の楽天市場 公開検索ページ抽出で「楽天モバイル公式 楽天市場店」（item.rakuten.co.jp/rakutenmobile/）の
 *      新品一括価格と商品URLを取得（取得不可時は既存データを維持）
 * 2. docomo / au / SoftBank のキャリア価格取得（Playwright + フォールバック設計）:
 *    - Playwright (Chromium) を使用し、各キャリアの公式オンラインショップ価格一覧ページから
 *      「通常一括価格」と「2年返却プログラム適用時の実質負担額」の取得を試行
 *    - HTML構造変更やWAFブロック等で取得できなかった項目はエラーで止めず既存マスターデータを維持
 * 3. 楽天市場 ＆ Yahoo!ショッピングの中古最安値取得（楽天公式API / RAKUTEN_APP_ID は不使用）:
 *    - 楽天市場: APIキー不要の公開検索ページ（search.rakuten.co.jp）HTML から JSON / ld+json / 商品要素を軽量抽出
 *      （RAKUTEN_PROXY_URL 設定時は `{RAKUTEN_PROXY_URL}?url=...` の中継プロキシ経由で取得）
 *    - Yahoo!ショッピング: 商品検索API v3（YAHOO_CLIENT_ID / YAHOO_APP_ID）をメインに在庫・最安値を取得
 *    - 厳密タイトル検証 (`isValidProductTitle`) ＋ 大手中古ショップ優先ロジック (`isTrustedShop`)
 *    - 楽天側が0件でも処理を止めず、Yahoo!実在庫＋もしも経由の楽天/Amazon検索リンクで補完
 *    - 全リンクを もしもアフィリエイト（楽天市場・Yahoo!・Amazon）経由URLへ変換
 *    - レートリミット回避のため 1リクエストごとに `1200ms` のウェイトを挿入
 */
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildRawMallSearchUrls,
  getRuntimeEnv,
  resolveMoshimoConfig,
  toMoshimoAffiliateUrl,
} from './lib/moshimo.mjs';

export {
  configureRuntimeEnv,
  toMoshimoAffiliateUrl,
  toMoshimoRakutenUrl,
  toMoshimoYahooUrl,
  toMoshimoAmazonUrl,
  buildMoshimoMallSearchLinks,
} from './lib/moshimo.mjs';

// ローカルの .env があれば自動で読み込む（Edge環境等での例外を安全に回避）
try {
  if (typeof existsSync === 'function' && existsSync('.env')) {
    for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
      }
    }
  }
} catch {
  /* ignore in non-Node / worker runtimes */
}

/* ============================================================================
 * 0. 楽天市場・Yahoo!ショッピング 中古検索＆厳密タイトル検証ユーティリティ
 * ============================================================================ */

/** 楽天市場 公開検索ページ（APIキー不要） */
export const RAKUTEN_SEARCH_BASE = 'https://search.rakuten.co.jp/search/mall';
/** 一般的なブラウザの User-Agent（楽天市場 公開検索ページ取得用） */
export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
export const YAHOO_API_ENDPOINT = 'https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch';

export const RAKUTEN_NG_KEYWORD =
  'フィルム 保護ケース ケースのみ ジャンク ジャンク品 レンタル モック 空箱 替芯 ペン先 バッテリー交換';

export const YAHOO_NEGATIVE_TERMS =
  '-フィルム -保護ケース -ケースのみ -修理 -レンタル -ジャンク -バッテリー交換 -モック -空箱 -AQUOS -Galaxy -Xperia -Pixel -OPPO -Xiaomi';

export function buildRakutenNgKeyword(productName = '', category = '') {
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

export function buildYahooNegativeTerms(productName = '', category = '') {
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

export const RAKUTEN_GENRE_IDS = {
  iPhone: '560202',
  iPad: '560029',
  Mac: '100040',
  'Apple Watch': '564500',
  Watch: '564500',
  AirPods: '502835',
};

export const YAHOO_GENRE_CATEGORY_IDS = {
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

/**
 * ショップ名が信頼できる大手中古ショップに該当するか判定する
 */
export function isTrustedShop(shopName) {
  const norm = String(shopName ?? '').normalize('NFKC').toUpperCase();
  if (!norm) return false;
  return NORMALIZED_TRUSTED_SHOPS.some((k) => norm.includes(k.norm));
}

function extractPartCore4List(partNumbers) {
  if (!partNumbers) return [];
  const list = Array.isArray(partNumbers) ? partNumbers : [partNumbers];
  const out = [];
  for (const raw of list) {
    for (const m of String(raw ?? '').toUpperCase().matchAll(/\b[MFG]([A-Z0-9]{3}[0-9])(?:J|ZP|ZA|LL)?\/A\b/g)) {
      out.push(m[1]);
    }
  }
  return [...new Set(out)];
}

function titleHasPartCore4(upperTitle, core4) {
  if (!core4) return false;
  return new RegExp(`\\b[MFG]${core4}(?:(?:J|ZP|ZA|LL)?\\/A|\\b)`, 'i').test(upperTitle);
}

/**
 * 厳密タイトル検証関数 (`isValidProductTitle`)
 * 1. NFKC正規化後にブラックリスト語句を完全除外
 * 2. 別モデル（Pro / Plus / Max / mini / e / Air 等）の誤爆を厳密に防止
 * 3. ストレージ容量・コア数・ケース仕様・スタンド仕様・J/A型番の一致確認と他SKUの除外
 */
export function isValidProductTitle(title, productName, storage = '', category = '', skuContext = null) {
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

  // [条件3] ブラックリスト文字列が1つでも含まれる場合は無条件で除外
  // ただし公式仕様名称に含まれる語句（Apple Watchのケース/バンド、AirPodsの充電ケース、純正ディスプレイの標準ガラス/Nano-textureガラス、Apple Pencil第1世代のアダプタ同梱等）は文脈判定する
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
      // iPad Air M2 = 第6世代, iPad Air M3 = 第7世代, iPad Air M4 = 第8世代 の表記ゆれも許容
      let altGenRe = null;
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
      // M1/M2 iPad Pro・Air 第5世代はチップ名表記のみも許容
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

    // 複数サイズが併記された互換バンド・保護ケースタイトル（例: "49mm 46mm 45mm 44mm 42mm" や "42/44mm"）を除外
    const allMmMatches = [...upperTitle.matchAll(/(?<!\d)(38|40|41|42|44|45|46|49)\s*MM/gi)].map((m) => m[1]);
    if (new Set(allMmMatches).size >= 2 || /(?<!\d)(?:38|40|41|42|44|45|46)\s*[/／・]\s*(?:40|41|42|44|45|46|49)\s*MM/i.test(upperTitle)) {
      return false;
    }

    // Apple Watch: サイズ (mm)・通信方式 (GPS / Cellular)・ケース素材 の厳密判定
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
      // Intel / PowerPC Mac の場合、Apple Silicon (M1〜M6) を除外し、年式があれば一致確認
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
      // 13インチ (13 / 13.3 / 13.6), 14インチ (14 / 14.2), 15インチ (15 / 15.3 / 15.4), 16インチ (16 / 16.2) 等を許容
      const inchRe = new RegExp(`(?<!\\d)${baseInch}(?:\\.\\d+)?\\s*(?:インチ|INCH|型)`, 'i');
      const isM1Air13 = /MACBOOK\s*AIR/i.test(normProd) && /\bM1\b/i.test(normProd) && baseInch === 13;
      if (!inchRe.test(upperTitle) && !isM1Air13) return false;
      for (const otherBase of [11, 12, 13, 14, 15, 16, 17, 20, 21, 24, 27]) {
        if (otherBase === baseInch) continue;
        if (new RegExp(`(?<!\\d)${otherBase}(?:\\.\\d+)?\\s*(?:インチ|INCH|型)`, 'i').test(upperTitle)) return false;
      }
    }

    // Mac 上位/下位吊るし構成（GPUコア数・CPUコア数・Intel Core i3/i5/i7/i9）の混入防止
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
      /リモコン単体|リモコンのみ|SIRI\s*REMOTE\s*(?:単体|のみ)|APPLE\s*REMOTE\s*(?:単体|のみ)|純正リモコンのみ|リモコンカバー|リモコンケース|シリコンカバー|HDMI\s*ケーブル|電源ケーブルのみ|電源コードのみ|マウント|ブラケット|壁掛け|スタンドのみ|ホルダー/i.test(
        upperTitle,
      )
    ) {
      return false;
    }
    if (/SIRI\s*REMOTE/i.test(upperTitle) && !/APPLE\s*TV\s*(?:HD|4K)|(?:\b32|\b64|\b128)\s*GB/i.test(upperTitle)) {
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
      if (wantGen2) {
        if (!/MINI\s*2|第\s*2\s*世代|2\s*世代|2ND|2026|A3374/i.test(upperTitle)) return false;
      } else {
        if (/MINI\s*2|第\s*2\s*世代|2\s*世代|2ND|2026|A3374/i.test(upperTitle)) return false;
      }
    } else {
      if (wantGen2) {
        if (!/第\s*2\s*世代|2\s*世代|2ND|2023|MQJ73|MQJ83|A2825/i.test(upperTitle)) return false;
      } else {
        if (/第\s*2\s*世代|2\s*世代|2ND|2023|MQJ73|MQJ83|A2825/i.test(upperTitle)) return false;
      }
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
    if (wantM5) {
      if (!/\bM5\b|2025|A3416/i.test(upperTitle)) return false;
    } else {
      if (/\bM5\b|A3416/i.test(upperTitle)) return false;
    }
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

export function parseMacMemoryAndStorage(rawStorage) {
  const norm = String(rawStorage ?? '').normalize('NFKC');
  const m = norm.match(/(\d+\s*(?:GB|TB))\s*[/／]\s*(\d+\s*(?:GB|TB))/i);
  if (!m) return { ram: '', ssd: '' };
  return {
    ram: m[1].replace(/\s+/g, '').toUpperCase(),
    ssd: m[2].replace(/\s+/g, '').toUpperCase(),
  };
}

/**
 * 全ファイル共通の SKU 検索バリアント文字列解決ルール
 * （Apple Watch素材/サイズ/通信、AirTag個数、Displayガラス、Apple TV Ethernet、iPad Wi-Fi/Cellular、Mac RAM/SSD 等）
 */
export function resolveSkuSearchStorage(sku, category = '') {
  if (!sku || typeof sku !== 'object') return '';
  const label = String(sku.label ?? '').trim();
  const storage = String(sku.storage ?? '').trim();
  const conn = String(sku.connectivity ?? '').trim();
  const combined = `${storage} ${label}`.trim();

  if (sku.caseMaterial || /watch/i.test(category)) {
    if (label && /\d+\s*mm/i.test(label) && (sku.caseMaterial ? label.includes(sku.caseMaterial) : true)) {
      return label;
    }
    const mm = combined.match(/(\d+\s*mm)/i)?.[1]?.replace(/\s+/g, '') ?? sku.size ?? '';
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

export function getRakutenGenreId(category) {
  if (RAKUTEN_GENRE_IDS[category]) return RAKUTEN_GENRE_IDS[category];
  if (/tv|home|アクセサリ|accessory|vision/i.test(category)) return '';
  if (/airpods/i.test(category)) return RAKUTEN_GENRE_IDS.AirPods;
  if (/watch/i.test(category)) return RAKUTEN_GENRE_IDS.Watch;
  if (/ipad/i.test(category)) return RAKUTEN_GENRE_IDS.iPad;
  if (/mac/i.test(category)) return RAKUTEN_GENRE_IDS.Mac;
  return RAKUTEN_GENRE_IDS.iPhone;
}

export function getYahooGenreCategoryId(category) {
  if (YAHOO_GENRE_CATEGORY_IDS[category]) return YAHOO_GENRE_CATEGORY_IDS[category];
  if (/tv|home|アクセサリ|accessory|vision/i.test(category)) return '';
  if (/airpods/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.AirPods;
  if (/watch/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.Watch;
  if (/ipad/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.iPad;
  if (/mac/i.test(category)) return YAHOO_GENRE_CATEGORY_IDS.Mac;
  return YAHOO_GENRE_CATEGORY_IDS.iPhone;
}

/**
 * 製品カテゴリ・発売年・バリアント（1個入り/4個入り等）に応じた中古価格の上下限サニティしきい値
 */
export function calcPriceBounds({
  launchPrice,
  currentPrice = null,
  category = '',
  releaseDate = '',
  storage = '',
  productName = '',
} = {}) {
  const launch = Number(launchPrice) > 0 ? Number(launchPrice) : 0;
  const curr = Number(currentPrice) > 0 ? Number(currentPrice) : launch;
  const lowRef = launch > 0 && curr > 0 ? Math.min(launch, curr) : launch || curr;
  const highRef = Math.max(launch, curr, lowRef);
  if (lowRef <= 0) return { minPrice: 3000, maxPrice: 1500000 };

  const normProd = String(productName ?? '').normalize('NFKC');
  const normStor = String(storage ?? '').normalize('NFKC');
  const relMs = releaseDate ? Date.parse(`${releaseDate}T00:00:00Z`) : NaN;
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
export function calcMinPrice(launchPrice, opts = {}) {
  if (opts && (opts.productName || opts.category || opts.storage || opts.releaseDate || opts.currentPrice)) {
    return calcPriceBounds({ launchPrice, ...opts }).minPrice;
  }
  const n = Number(launchPrice);
  if (!Number.isFinite(n) || n <= 0) return 5000;
  if (n <= 6000) return Math.max(Math.round(n * 0.45), 2000);
  if (n <= 12000) return Math.max(Math.round(n * 0.28), 2200);
  if (n <= 25000) return Math.max(Math.round(n * 0.30), 3500);
  return Math.max(Math.round(n * 0.18), 5000);
}

/** 検索向けに製品名をクリーン化（全8カテゴリ対応） */
export function cleanSearchProductName(productName, category = '') {
  let s = String(productName ?? '').normalize('NFKC').trim();

  // Apple Vision Pro (M2) のみ (M2) を除去（iPad Air (M2) や MacBook Air (M2) のチップ名は必ず維持）
  s = s.replace(/Vision\s+Pro\s*\(M2\)/gi, 'Vision Pro');

  // 初代モデルで市場タイトルに「第1世代」と書かれない製品群は検索クエリから世代表記を除外（タイトル検証側で第2世代以降を厳密除外）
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

export function extractStorageToken(storage, category = '', productName = '') {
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

export function sanitizeRakutenKeyword(rawKeyword) {
  return String(rawKeyword ?? '')
    .normalize('NFKC')
    .replace(/[()（）+/,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function buildRakutenKeyword(productName, storage, condition = '中古', category = '') {
  const cleanName = cleanSearchProductName(productName, category);
  const cleanStorage = extractStorageToken(storage, category, productName);
  return sanitizeRakutenKeyword([cleanName, cleanStorage, condition].filter(Boolean).join(' '));
}

export function buildYahooQuery(productName, storage, category = '') {
  const cleanName = cleanSearchProductName(productName, category);
  const cleanStorage = extractStorageToken(storage, category, productName);
  const negTerms = buildYahooNegativeTerms(productName, category);
  return [cleanName, cleanStorage, negTerms].filter(Boolean).join(' ');
}

/** 楽天市場 公開検索ページのURL（アフィリエイト変換前・価格が安い順 s=2） */
export function buildRakutenRawSearchUrl({
  productName,
  storage,
  category,
  launchPrice,
  currentPrice = null,
  releaseDate = '',
  condition = '中古',
  keyword: explicitKeyword = '',
  withFilters = true,
  /** 'price' = 価格が安い順 (s=2) / 'standard' = 楽天標準順（関連度） */
  sort = 'price',
}) {
  const keyword = explicitKeyword || buildRakutenKeyword(productName, storage, condition, category);
  // 楽天市場はスペースを「+」表記に正規化して 301 リダイレクトするため、最初から「+」で組み立てる
  const kwPath = encodeURIComponent(keyword).replace(/%20/g, '+');
  const qs = new URLSearchParams();
  if (sort === 'price') qs.set('s', '2');
  if (withFilters) {
    const { minPrice, maxPrice } = calcPriceBounds({
      launchPrice,
      currentPrice,
      category,
      releaseDate,
      storage,
      productName,
    });
    qs.set('min', String(minPrice));
    if (Number.isFinite(maxPrice) && maxPrice > minPrice) {
      qs.set('max', String(maxPrice));
    }
    qs.set('nitem', buildRakutenNgKeyword(productName, category));
    const genreId = getRakutenGenreId(category);
    if (genreId) {
      return `${RAKUTEN_SEARCH_BASE}/${kwPath}/${genreId}/?${qs.toString()}`;
    }
    return `${RAKUTEN_SEARCH_BASE}/${kwPath}/?${qs.toString()}`;
  }
  return `${RAKUTEN_SEARCH_BASE}/${kwPath}/?${qs.toString()}`;
}

/** 楽天市場の検索URL（もしもアフィリエイト経由） */
export function buildRakutenWebSearchUrl(opts) {
  return toMoshimoAffiliateUrl(buildRakutenRawSearchUrl(opts), { platform: 'rakuten' });
}

export function buildYahooRawSearchUrl({ productName, storage, category, launchPrice, currentPrice = null, releaseDate = '' }) {
  const cleanName = cleanSearchProductName(productName, category);
  const cleanStorage = extractStorageToken(storage, category, productName);
  const normProd = String(productName ?? '').normalize('NFKC');
  const omitBareCase = /WATCH|^AIRPODS|VISION\s*PRO|STUDIO\s*DISPLAY|PRO\s*DISPLAY/i.test(normProd) || /watch|airpods|vision|mac/i.test(String(category ?? ''));
  const extraNeg =
    /Apple\s*TV/i.test(normProd) && !/\b4K\b/i.test(normProd)
      ? /\bHD\b/i.test(normProd)
        ? '-4K'
        : '-4K -HD'
      : '';
  const p = [cleanName, cleanStorage, '中古', omitBareCase ? '-保護ケース -ケースのみ' : '-ケース', '-フィルム', '-ジャンク', extraNeg].filter(Boolean).join(' ');
  const cid = getYahooGenreCategoryId(category);
  const { minPrice: pf, maxPrice: pt } = calcPriceBounds({
    launchPrice,
    currentPrice,
    category,
    releaseDate,
    storage,
    productName,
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

/** Yahoo!ショッピングの検索URL（もしもアフィリエイト経由） */
export function buildYahooWebSearchUrl(opts) {
  return toMoshimoAffiliateUrl(buildYahooRawSearchUrl(opts), { platform: 'yahoo' });
}

/** Amazon.co.jp の検索URL（整備済品・新品、もしもアフィリエイト経由） */
export function buildAmazonWebSearchUrl({ productName, storage, category }) {
  const cleanName = cleanSearchProductName(productName, category);
  const cleanStorage = extractStorageToken(storage, category, productName);
  const keyword = [/^Apple\b/i.test(cleanName) ? '' : 'Apple', cleanName, cleanStorage].filter(Boolean).join(' ');
  const raw = buildRawMallSearchUrls(keyword).amazon;
  return toMoshimoAffiliateUrl(raw, { platform: 'amazon' });
}

/**
 * 3大モール横断の検索結果ページ直リンク（もしもアフィリエイト経由）。
 * 楽天市場の抽出が0件だった場合などのフォールバックボタンとして返す。
 */
export function buildMallFallbackLinks({ productName, storage, category, launchPrice }) {
  return {
    rakuten: {
      label: '楽天市場で在庫を見る',
      url: buildRakutenWebSearchUrl({ productName, storage, category, launchPrice, condition: '中古' }),
    },
    yahoo: {
      label: 'Yahoo!ショッピングで探す',
      url: buildYahooWebSearchUrl({ productName, storage, category, launchPrice }),
    },
    amazon: {
      label: 'Amazonで在庫を見る',
      url: buildAmazonWebSearchUrl({ productName, storage, category }),
    },
  };
}

/** Yahoo!ショッピング Client ID（YAHOO_CLIENT_ID 優先・旧 YAHOO_APP_ID も許容） */
export function resolveYahooClientId(explicit = '') {
  return String(explicit ?? '').trim() || getRuntimeEnv('YAHOO_CLIENT_ID') || getRuntimeEnv('YAHOO_APP_ID');
}

/** モール別に もしもアフィリエイトURLへ変換（platform: 'rakuten' | 'yahoo' | 'amazon'） */
export function toMallAffiliateUrl(rawUrl, platform) {
  return toMoshimoAffiliateUrl(String(rawUrl ?? ''), platform ? { platform } : {});
}

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function inferConditionRank(title, defaultRank = 'used') {
  const norm = String(title ?? '').normalize('NFKC');
  if (/未使用|新古|未開封/i.test(norm)) return 'unused';
  if (/Aランク|ランクA|超美品|極美品|美品|Sランク|ランクS/i.test(norm)) return 'rankA';
  if (/Bランク|ランクB|良品/i.test(norm)) return 'rankB';
  if (/Cランク|ランクC/i.test(norm)) return 'rankC';
  return defaultRank;
}

export function inferSimFree(title) {
  const norm = String(title ?? '').normalize('NFKC');
  return /SIMフリー|SIMロック解除/i.test(norm);
}

export function mergeAndSortShopOffers(offerLists = [], maxOffers = 15) {
  const seen = new Set();
  const merged = [];
  for (const list of offerLists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || !Number.isFinite(Number(raw.price)) || Number(raw.price) <= 0) continue;
      const platform = raw.platform === 'yahoo' ? 'yahoo' : 'rakuten';
      const price = Number(raw.price);
      const title = String(raw.title || raw.itemName || '').trim();
      const shopName = String(raw.shopName || (platform === 'yahoo' ? 'Yahoo!ショッピング店' : '楽天市場ショップ')).trim();
      const dedupeKey = `${platform}:${price}:${shopName}:${title.slice(0, 48)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const isTrusted =
        typeof raw.isTrusted === 'boolean'
          ? raw.isTrusted
          : typeof raw.isTrustedShop === 'boolean'
            ? raw.isTrustedShop
            : isTrustedShop(shopName);
      const conditionRank = raw.conditionRank || inferConditionRank(title, 'used');
      const simFree = typeof raw.simFree === 'boolean' ? raw.simFree : inferSimFree(title);
      const url = toMallAffiliateUrl(String(raw.url || ''), platform);
      merged.push({
        platform,
        price,
        title,
        shopName,
        isTrusted,
        conditionRank,
        simFree,
        url,
      });
    }
  }
  merged.sort((a, b) => a.price - b.price);
  return merged.slice(0, maxOffers);
}

export function estimatePlatformOffers({
  productName,
  storage = '',
  category = 'iPhone',
  launchPrice = 98800,
  releaseDate = '2023-09-22',
}) {
  const basePrice = Number(launchPrice) > 0 ? Number(launchPrice) : 98800;
  const minPrice = calcMinPrice(basePrice);
  const today = new Date().toISOString().slice(0, 10);

  const relMs = Date.parse(`${releaseDate}T00:00:00Z`);
  const ageYears = Math.max(0, (Date.now() - (Number.isFinite(relMs) ? relMs : Date.now())) / (365.25 * 864e5));
  const catFactor =
    category === 'iPhone' ? 0.84 : category === 'iPad' ? 0.78 : category === 'Mac' ? 0.75 : 0.68;
  const decay = Math.pow(0.86, ageYears);
  const seed = hashCode(`${productName}:${storage}`);
  const jitter = ((seed % 7) - 3) * 0.008;
  const ratio = Math.min(0.9, Math.max(0.18, catFactor * decay + jitter));

  const baseUsed = Math.max(minPrice, Math.round((basePrice * ratio) / 1000) * 1000 - 200);
  const yahooDelta = seed % 2 === 0 ? -1000 : 1000;
  const rakutenPrice = Math.max(minPrice, baseUsed);
  const yahooPrice = Math.max(minPrice, baseUsed + yahooDelta);
  const unusedPrice = Math.max(
    Math.max(rakutenPrice, yahooPrice) + 3000,
    Math.min(
      Math.round((basePrice * 0.96) / 1000) * 1000 - 200,
      Math.round((baseUsed * 1.14) / 1000) * 1000 - 200,
    ),
  );

  const rakutenSearchUrl = buildRakutenWebSearchUrl({ productName, storage, category, launchPrice: basePrice, condition: '中古' });
  const yahooSearchUrl = buildYahooWebSearchUrl({ productName, storage, category, launchPrice: basePrice });
  const unusedSearchUrl = buildRakutenWebSearchUrl({ productName, storage, category, launchPrice: basePrice, condition: '未使用' });

  const rakutenOffer = {
    price: rakutenPrice,
    shopName: '',
    url: rakutenSearchUrl,
    updatedAt: today,
    itemName: '',
    isTrustedShop: false,
    source: 'mock',
    offers: [],
  };

  const yahooOffer = {
    price: yahooPrice,
    shopName: '',
    url: yahooSearchUrl,
    updatedAt: today,
    itemName: '',
    isTrustedShop: false,
    source: 'mock',
    offers: [],
  };

  const unusedOffer = {
    price: unusedPrice,
    shopName: '',
    url: unusedSearchUrl,
    updatedAt: today,
    itemName: '',
    isTrustedShop: false,
    source: 'mock',
    offers: [],
  };

  return { rakutenOffer, yahooOffer, unusedOffer, offers: [], isEstimated: true };
}

function selectBestValidatedCandidate(candidates, offers = []) {
  if (!candidates.length) return null;
  const sorted = [...candidates].sort((a, b) => a.price - b.price);
  const trusted = sorted.filter((c) => c.isTrustedShop);
  if (trusted.length > 0) {
    return {
      ...trusted[0],
      generalFallbackPrice: sorted[0].price < trusted[0].price ? sorted[0].price : undefined,
      offers,
    };
  }
  return {
    ...sorted[0],
    isReferenceGeneralShop: true,
    offers,
  };
}

export function extractValidatedRakutenOffers(
  items,
  minPrice,
  productName,
  storage = '',
  category = '',
  defaultRank = 'used',
  maxPrice = Infinity,
  skuContext = null,
) {
  if (!Array.isArray(items)) return [];
  const offers = [];
  // 楽天市場 公開検索ページ抽出結果（{ itemName, itemPrice, shopName, itemUrl }）
  for (const raw of items.slice(0, RAKUTEN_SCRAPE_MAX_ITEMS * 3)) {
    const it = raw?.Item ?? raw;
    if (!it) continue;
    const price = Number(it.itemPrice ?? it.price);
    const title = String(it.itemName ?? it.title ?? '');
    const shopName = String(it.shopName || '楽天市場ショップ');
    if (!Number.isFinite(price) || price < minPrice || (Number.isFinite(maxPrice) && price > maxPrice)) continue;
    if (!isValidProductTitle(title, productName, storage, category, skuContext)) continue;
    offers.push({
      platform: 'rakuten',
      price,
      title,
      shopName,
      isTrusted: isTrustedShop(shopName),
      conditionRank: inferConditionRank(title, defaultRank),
      simFree: inferSimFree(title),
      url: toMallAffiliateUrl(String(it.itemUrl || it.url || ''), 'rakuten'),
    });
  }
  return mergeAndSortShopOffers([offers], 15);
}

export function pickCheapestRakutenItem(
  items,
  minPrice,
  productName,
  storage = '',
  category = '',
  today = new Date().toISOString().slice(0, 10),
  defaultRank = 'used',
  maxPrice = Infinity,
  skuContext = null,
) {
  if (!Array.isArray(items)) return null;
  const offers = extractValidatedRakutenOffers(items, minPrice, productName, storage, category, defaultRank, maxPrice, skuContext);
  const candidates = offers.map((o) => ({
    price: o.price,
    shopName: o.shopName,
    url: o.url,
    updatedAt: today,
    itemName: o.title,
    isTrustedShop: o.isTrusted,
    source: 'api',
  }));
  return selectBestValidatedCandidate(candidates, offers);
}

export function extractValidatedYahooOffers(
  hits,
  minPrice,
  productName,
  storage = '',
  category = '',
  defaultRank = 'used',
  maxPrice = Infinity,
  skuContext = null,
) {
  if (!Array.isArray(hits)) return [];
  const offers = [];
  for (const hit of hits.slice(0, 20)) {
    if (!hit) continue;
    const price = Number(hit.price);
    const title = String(hit.name ?? '');
    const shopName = String(hit.seller?.name || 'Yahoo!ショッピング店');
    if (!Number.isFinite(price) || price < minPrice || (Number.isFinite(maxPrice) && price > maxPrice)) continue;
    if (!isValidProductTitle(title, productName, storage, category, skuContext)) continue;
    offers.push({
      platform: 'yahoo',
      price,
      title,
      shopName,
      isTrusted: isTrustedShop(shopName),
      conditionRank: inferConditionRank(title, defaultRank),
      simFree: inferSimFree(title),
      url: toMallAffiliateUrl(String(hit.url || ''), 'yahoo'),
    });
  }
  return mergeAndSortShopOffers([offers], 15);
}

export function pickCheapestYahooItem(
  hits,
  minPrice,
  productName,
  storage = '',
  category = '',
  today = new Date().toISOString().slice(0, 10),
  defaultRank = 'used',
  maxPrice = Infinity,
  skuContext = null,
) {
  if (!Array.isArray(hits)) return null;
  const offers = extractValidatedYahooOffers(hits, minPrice, productName, storage, category, defaultRank, maxPrice, skuContext);
  const candidates = offers.map((o) => ({
    price: o.price,
    shopName: o.shopName,
    url: o.url,
    updatedAt: today,
    itemName: o.title,
    isTrustedShop: o.isTrusted,
    source: 'api',
  }));
  return selectBestValidatedCandidate(candidates, offers);
}

/* ============================================================================
 * 楽天市場: APIキー不要の公開検索ページ抽出（楽天公式API / RAKUTEN_APP_ID は不使用）
 *   - https://search.rakuten.co.jp/search/mall/{keyword}/?s=2 を一般ブラウザUAで取得
 *   - RAKUTEN_PROXY_URL 設定時は `{RAKUTEN_PROXY_URL}?url={encodeURIComponent(検索URL)}` を経由
 *   - HTML 内の埋め込み JSON（window.__INITIAL_STATE__ 等）/ ld+json / 商品要素（searchresultitem）から
 *     「商品タイトル」「価格」「ショップ名」「商品URL」を軽量な正規表現で抽出
 * ========================================================================== */

export const RAKUTEN_FETCH_TIMEOUT_MS = 9000;
export const RAKUTEN_SCRAPE_MAX_ITEMS = 45;
/** 連続でこの回数「HTTPエラー・ブロック・通信失敗」になったら、その実行中は楽天抽出を停止（正常な該当0件はカウントしない） */
export const RAKUTEN_SCRAPE_MAX_CONSECUTIVE_FAILURES = 12;

const rakutenScrapeState = { consecutiveFailures: 0, disabledReason: null, lastStatus: null };
/** バッチ実行時の同一URL重複fetch防止用インメモリキャッシュ（完了済み＋実行中Promise） */
const rakutenUrlResponseCache = new Map();
const rakutenUrlInflightCache = new Map();

export function isRakutenScrapeDisabled() {
  return Boolean(rakutenScrapeState.disabledReason);
}

export function getRakutenScrapeState() {
  return { ...rakutenScrapeState };
}

export function resetRakutenScrapeState() {
  rakutenScrapeState.consecutiveFailures = 0;
  rakutenScrapeState.disabledReason = null;
  rakutenScrapeState.lastStatus = null;
  rakutenUrlResponseCache.clear();
  rakutenUrlInflightCache.clear();
}

function noteRakutenScrapeResult(ok, reason = '') {
  if (ok) {
    rakutenScrapeState.consecutiveFailures = 0;
    return;
  }
  rakutenScrapeState.consecutiveFailures += 1;
  if (
    !rakutenScrapeState.disabledReason &&
    rakutenScrapeState.consecutiveFailures >= RAKUTEN_SCRAPE_MAX_CONSECUTIVE_FAILURES
  ) {
    rakutenScrapeState.disabledReason = reason || 'consecutive failures';
    console.warn(
      `[warn] 楽天市場 公開検索ページの抽出が連続${rakutenScrapeState.consecutiveFailures}回失敗しました (${rakutenScrapeState.disabledReason})\n` +
        '       → HTML仕様変更・IP制限の可能性があります。以降は Yahoo!ショッピング実在庫＋もしも経由の楽天/Amazon検索リンクで補完します。\n' +
        '       → 継続的にブロックされる場合は RAKUTEN_PROXY_URL（Xserver等の中継プロキシ）を設定してください。',
    );
  }
}

/** RAKUTEN_PROXY_URL（任意）を解決 */
export function resolveRakutenProxyUrl(explicit = '') {
  return String(explicit ?? '').trim() || getRuntimeEnv('RAKUTEN_PROXY_URL', { allowVitePrefix: false });
}

/** 実際に fetch するURL（プロキシ設定時は `{proxy}?url=...`） */
export function buildRakutenFetchUrl(searchUrl, proxyUrl = '') {
  const proxy = resolveRakutenProxyUrl(proxyUrl);
  if (!proxy) return searchUrl;
  const sep = proxy.includes('?') ? '&' : '?';
  return `${proxy}${sep}url=${encodeURIComponent(searchUrl)}`;
}

async function fetchWithTimeout(url, init = {}, timeoutMs = RAKUTEN_FETCH_TIMEOUT_MS) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await fetch(url, ctrl ? { ...init, signal: ctrl.signal } : init);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const HTML_ENTITY_MAP = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', yen: '¥' };

export function decodeHtmlEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return HTML_ENTITY_MAP[code.toLowerCase()] ?? m;
  });
}

function stripTags(s) {
  return decodeHtmlEntities(String(s ?? '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** "39,800円" / 39800 / { value: 39800 } などから価格(数値)を取り出す */
export function parseYenPrice(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  if (typeof v === 'object') {
    return parseYenPrice(v.value ?? v.amount ?? v.price ?? v.min ?? v.minPrice ?? v.low ?? v.lowPrice ?? null);
  }
  const m = String(v).normalize('NFKC').match(/\d[\d,]*/);
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** 楽天市場の商品ページURLか判定し、クエリ等を除いた正規URLを返す（対象外は空文字） */
export function normalizeRakutenItemUrl(raw) {
  const s = decodeHtmlEntities(String(raw ?? '').trim()).replace(/\\\//g, '/');
  const m = s.match(/^(?:https?:)?\/\/item\.rakuten\.co\.jp\/([^/?#\s"']+)\/([^/?#\s"']+)\/?/i);
  if (!m) return '';
  return `https://item.rakuten.co.jp/${m[1]}/${m[2]}/`;
}

function shopCodeFromItemUrl(url) {
  const m = String(url ?? '').match(/item\.rakuten\.co\.jp\/([^/?#]+)/i);
  return m ? m[1] : '';
}

function firstNonEmptyString(...vals) {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

function toRakutenItemCandidate(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const itemUrl = normalizeRakutenItemUrl(
    firstNonEmptyString(o.itemUrl, o.itemURL, o.url, o.link, o.href, o.itemLink, o.productUrl, o['@id']),
  );
  if (!itemUrl) return null;
  const itemName = firstNonEmptyString(o.itemName, o.name, o.title, o.productName, o.itemTitle);
  if (!itemName) return null;
  const itemPrice = parseYenPrice(
    o.itemPrice ?? o.price ?? o.salePrice ?? o.minPrice ?? o.priceWithTax ?? o.offers?.price ?? o.offers?.lowPrice ?? o.priceInfo,
  );
  if (!itemPrice) return null;
  const shopName = firstNonEmptyString(
    o.shopName,
    o.shop?.name,
    o.shop?.shopName,
    o.merchantName,
    o.merchant?.name,
    o.seller?.name,
    o.offers?.seller?.name,
  );
  return { itemName: decodeHtmlEntities(itemName), itemPrice, shopName: decodeHtmlEntities(shopName), itemUrl };
}

function collectRakutenItemCandidates(node, out, depth = 0, budget = { n: 0 }) {
  if (!node || depth > 40 || out.length >= RAKUTEN_SCRAPE_MAX_ITEMS * 2 || ++budget.n > 200000) return;
  if (Array.isArray(node)) {
    for (const v of node) if (v && typeof v === 'object') collectRakutenItemCandidates(v, out, depth + 1, budget);
    return;
  }
  if (typeof node !== 'object') return;
  const cand = toRakutenItemCandidate(node);
  if (cand) out.push(cand);
  for (const v of Object.values(node)) {
    if (v && typeof v === 'object') collectRakutenItemCandidates(v, out, depth + 1, budget);
  }
}

/** `marker` 直後の最初の `{` から対応する `}` までの JSON 文字列を取り出す（文字列リテラル考慮） */
function extractBalancedJson(text, startIdx) {
  const open = text.indexOf('{', startIdx);
  if (open < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(open, i + 1);
    }
  }
  return null;
}

function tryParseJson(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** 1-A: 埋め込み JSON（window.__INITIAL_STATE__ / __NEXT_DATA__ / application/json） */
function extractFromEmbeddedJson(html) {
  const out = [];
  const markers = ['window.__INITIAL_STATE__', '__INITIAL_STATE__', 'window.__NUXT__', 'window.__PRELOADED_STATE__'];
  for (const marker of markers) {
    let idx = html.indexOf(marker);
    let guard = 0;
    while (idx >= 0 && guard++ < 3) {
      const json = extractBalancedJson(html, idx + marker.length);
      const parsed = json ? tryParseJson(json) : null;
      if (parsed) collectRakutenItemCandidates(parsed, out);
      idx = html.indexOf(marker, idx + marker.length);
    }
    if (out.length) return out;
  }
  const scriptRe = /<script[^>]+type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = scriptRe.exec(html))) {
    const parsed = tryParseJson(m[1].trim());
    if (parsed) collectRakutenItemCandidates(parsed, out);
  }
  return out;
}

/** 1-B: ld+json（ItemList / Product） */
function extractFromLdJson(html) {
  const out = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const parsed = tryParseJson(m[1].trim());
    if (parsed) collectRakutenItemCandidates(parsed, out);
  }
  return out;
}

/** 1-C: 商品アイテム要素（searchresultitem）を軽量正規表現で抽出 */
function extractFromItemBlocks(html) {
  const out = [];
  const parts = html.split(/<div[^>]+class=["'][^"']*\bsearchresultitem\b[^"']*["'][^>]*>/i);
  for (const rawChunk of parts.slice(1, RAKUTEN_SCRAPE_MAX_ITEMS + 1)) {
    const chunk = rawChunk.slice(0, 20000);
    const urlM = chunk.match(/href=["']((?:https?:)?\/\/item\.rakuten\.co\.jp\/[^"']+)["']/i);
    const itemUrl = urlM ? normalizeRakutenItemUrl(urlM[1]) : '';
    if (!itemUrl) continue;

    let itemName = '';
    const titleAttr =
      chunk.match(/<a[^>]+href=["'](?:https?:)?\/\/item\.rakuten\.co\.jp\/[^"']+["'][^>]*\btitle=["']([^"']+)["']/i) ||
      chunk.match(/<a[^>]+\btitle=["']([^"']+)["'][^>]*href=["'](?:https?:)?\/\/item\.rakuten\.co\.jp\//i);
    if (titleAttr) itemName = stripTags(titleAttr[1]);
    if (!itemName) {
      const h2 = chunk.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
      if (h2) itemName = stripTags(h2[1]);
    }
    if (!itemName) {
      const alt = chunk.match(/<img[^>]+\balt=["']([^"']{8,})["']/i);
      if (alt) itemName = stripTags(alt[1]);
    }
    if (!itemName) continue;

    const priceM =
      chunk.match(/class=["'][^"']*\bprice[^"']*["'][^>]*>\s*(?:<[^>]+>\s*)*([\d,]{3,})/i) ||
      chunk.match(/class=["'][^"']*\bimportant\b[^"']*["'][^>]*>\s*([\d,]{3,})/i) ||
      chunk.match(/([\d,]{3,})\s*(?:<[^>]+>\s*)*円/);
    const itemPrice = priceM ? parseYenPrice(priceM[1]) : null;
    if (!itemPrice) continue;

    let shopName = '';
    const shopM = chunk.match(/href=["'](?:https?:)?\/\/www\.rakuten\.co\.jp\/[^/"'?]+\/?[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
    if (shopM) shopName = stripTags(shopM[1]);

    out.push({ itemName, itemPrice, shopName, itemUrl });
  }
  return out;
}

/**
 * 楽天市場 公開検索ページ HTML から商品リストを抽出する（3方式を合算・URL重複排除）。
 * @returns {{ itemName: string, itemPrice: number, shopName: string, itemUrl: string }[]}
 */
export function parseRakutenSearchHtml(html) {
  const text = String(html ?? '');
  if (!text) return [];
  const merged = new Map();
  for (const list of [extractFromEmbeddedJson(text), extractFromLdJson(text), extractFromItemBlocks(text)]) {
    for (const it of list) {
      const prev = merged.get(it.itemUrl);
      if (!prev) merged.set(it.itemUrl, { ...it });
      else if (!prev.shopName && it.shopName) prev.shopName = it.shopName;
    }
    if (merged.size >= RAKUTEN_SCRAPE_MAX_ITEMS) break;
  }
  return [...merged.values()].slice(0, RAKUTEN_SCRAPE_MAX_ITEMS).map((it) => ({
    ...it,
    shopName: it.shopName || shopCodeFromItemUrl(it.itemUrl) || '楽天市場ショップ',
  }));
}

/**
 * 楽天市場 公開検索ページを取得して抽出する（失敗しても例外を投げない）。
 * @returns {Promise<{ status: 'ok'|'empty'|'error'|'disabled', items: any[], httpStatus?: number, error?: string }>}
 */
export async function scrapeRakutenSearch({ searchUrl, proxyUrl = '', useUrlCache = false }) {
  if (isRakutenScrapeDisabled()) return { status: 'disabled', items: [], fromCache: false };
  if (typeof process !== 'undefined' && process.env?.SKIP_RAKUTEN_SCRAPE === '1') {
    return { status: 'disabled', items: [], fromCache: false };
  }
  const fetchUrl = buildRakutenFetchUrl(searchUrl, proxyUrl);
  if (useUrlCache && rakutenUrlResponseCache.has(fetchUrl)) {
    const cached = rakutenUrlResponseCache.get(fetchUrl);
    return { ...cached, fromCache: true };
  }
  if (useUrlCache && rakutenUrlInflightCache.has(fetchUrl)) {
    const inflight = await rakutenUrlInflightCache.get(fetchUrl);
    return { ...inflight, fromCache: true };
  }

  const doFetch = async () => {
    try {
      const res = await fetchWithTimeout(fetchUrl, {
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ja,en-US;q=0.8,en;q=0.6',
          'Cache-Control': 'no-cache',
        },
        redirect: 'follow',
      });
      if (!res.ok) {
        noteRakutenScrapeResult(false, `HTTP ${res.status}`);
        rakutenScrapeState.lastStatus = 'error';
        return { status: 'error', items: [], httpStatus: res.status, error: `HTTP ${res.status}`, fromCache: false };
      }
      const html = await res.text();
      const items = parseRakutenSearchHtml(html);
      const isLegitRakutenPage =
        items.length > 0 ||
        /該当する商品はありません|検索結果が0件|楽天市場|search\.rakuten\.co\.jp/i.test(html);
      noteRakutenScrapeResult(isLegitRakutenPage, isLegitRakutenPage ? '' : 'unexpected html structure');
      rakutenScrapeState.lastStatus = items.length > 0 ? 'ok' : 'empty';
      const result = { status: items.length > 0 ? 'ok' : 'empty', items, httpStatus: res.status, fromCache: false };
      if (useUrlCache && rakutenUrlResponseCache.size < 3000) {
        rakutenUrlResponseCache.set(fetchUrl, { status: result.status, items: result.items, httpStatus: res.status });
      }
      return result;
    } catch (err) {
      const msg = String(err?.name === 'AbortError' ? 'timeout' : (err?.message ?? err));
      noteRakutenScrapeResult(false, msg);
      rakutenScrapeState.lastStatus = 'error';
      return { status: 'error', items: [], error: msg, fromCache: false };
    } finally {
      if (useUrlCache) rakutenUrlInflightCache.delete(fetchUrl);
    }
  };

  if (useUrlCache) {
    const p = doFetch();
    rakutenUrlInflightCache.set(fetchUrl, p);
    return await p;
  }
  return await doFetch();
}

/**
 * 楽天市場（APIキー不要）から中古/未使用の有効出品を取得して最安候補を返す。
 * @returns {Promise<{ offer: object|null, status: string, rawCount: number, searchUrl: string, networkRequests: number }>}
 */
export async function searchRakutenMarketOffers({
  productName,
  storage = '',
  category = 'iPhone',
  launchPrice = 98800,
  currentPrice = null,
  releaseDate = '',
  condition = '中古',
  proxyUrl = '',
  useUrlCache = false,
  skuContext = null,
}) {
  const { minPrice, maxPrice } = calcPriceBounds({
    launchPrice,
    currentPrice,
    category,
    releaseDate,
    storage,
    productName,
  });
  const defaultRank = condition === '未使用' ? 'unused' : 'used';
  const today = new Date().toISOString().slice(0, 10);
  const base = { productName, storage, category, launchPrice, currentPrice, releaseDate, condition };
  const pick = (items) =>
    items.length > 0
      ? pickCheapestRakutenItem(items, minPrice, productName, storage, category, today, defaultRank, maxPrice, skuContext)
      : null;

  let networkRequests = 0;

  // ① 価格が安い順（s=2）
  const priceUrl = buildRakutenRawSearchUrl({ ...base, sort: 'price' });
  const first = await scrapeRakutenSearch({ searchUrl: priceUrl, proxyUrl, useUrlCache });
  if (!first.fromCache && first.status !== 'disabled') networkRequests++;
  let items = first.items;
  let offer = pick(items);
  let lastStatus = first.status;
  let usedUrl = priceUrl;

  // ② 安い順でアイテム自体は返ってきたが別モデル等に枠を埋められて有効出品が少ない場合のみ「標準順（関連度）」も合算
  if (first.status === 'ok' && items.length >= 20 && (offer?.offers?.length ?? 0) < 2) {
    const standardUrl = buildRakutenRawSearchUrl({ ...base, sort: 'standard' });
    const second = await scrapeRakutenSearch({ searchUrl: standardUrl, proxyUrl, useUrlCache });
    if (!second.fromCache && second.status !== 'disabled') networkRequests++;
    if (second.items.length > 0) {
      const seen = new Set(items.map((it) => it.itemUrl));
      items = [...items, ...second.items.filter((it) => !seen.has(it.itemUrl))];
      offer = pick(items);
      usedUrl = standardUrl;
    }
    lastStatus = items.length > 0 ? 'ok' : second.status;
  } else if (first.status === 'empty') {
    // ③ フィルタ/ジャンル指定付きで0件だった場合のみ、フィルタを緩和した検索で最終確認（minPrice/maxPrice + isValidProductTitle は引き続き厳密適用）
    const plainUrl = buildRakutenRawSearchUrl({ ...base, sort: 'price', withFilters: false });
    const third = await scrapeRakutenSearch({ searchUrl: plainUrl, proxyUrl, useUrlCache });
    if (!third.fromCache && third.status !== 'disabled') networkRequests++;
    items = third.items;
    offer = pick(items);
    lastStatus = third.status;
    usedUrl = plainUrl;
  }

  // ④ Mac で RAM+SSD 指定が0件だった場合、または iPad / Watch の Cellular 指定・ステンレス表記ゆれで0件だった場合のフォールバック検索
  if (!offer && category === 'Mac') {
    const { ram, ssd } = parseMacMemoryAndStorage(storage);
    if (ram && ssd) {
      const ssdOnlyKw = sanitizeRakutenKeyword([cleanSearchProductName(productName, category), ssd, condition].filter(Boolean).join(' '));
      const ssdUrl = buildRakutenRawSearchUrl({ ...base, keyword: ssdOnlyKw, sort: 'standard' });
      const fourth = await scrapeRakutenSearch({ searchUrl: ssdUrl, proxyUrl, useUrlCache });
      if (!fourth.fromCache && fourth.status !== 'disabled') networkRequests++;
      if (fourth.items.length > 0) {
        const seen = new Set(items.map((it) => it.itemUrl));
        items = [...items, ...fourth.items.filter((it) => !seen.has(it.itemUrl))];
        offer = pick(items);
        if (offer) {
          lastStatus = 'ok';
          usedUrl = ssdUrl;
        }
      }
    }
  } else if (!offer && (category === 'iPad' || /Watch/i.test(category)) && /Cellular|ステンレス/i.test(storage)) {
    const altTok = /Watch/i.test(category)
      ? [
          String(storage).match(/\b(\d+mm)\b/i)?.[1] ?? '',
          /ステンレス/i.test(storage) ? 'ステン' : 'セルラー',
        ]
          .filter(Boolean)
          .join(' ')
      : `${String(storage).match(/\b(\d+(?:GB|TB))\b/i)?.[1] ?? ''} SIMフリー`.trim();
    const altKw = sanitizeRakutenKeyword([cleanSearchProductName(productName, category), altTok, condition].filter(Boolean).join(' '));
    const altUrl = buildRakutenRawSearchUrl({ ...base, keyword: altKw, sort: 'price' });
    const fourth = await scrapeRakutenSearch({ searchUrl: altUrl, proxyUrl, useUrlCache });
    if (!fourth.fromCache && fourth.status !== 'disabled') networkRequests++;
    if (fourth.items.length > 0) {
      const seen = new Set(items.map((it) => it.itemUrl));
      items = [...items, ...fourth.items.filter((it) => !seen.has(it.itemUrl))];
      offer = pick(items);
      if (offer) {
        lastStatus = 'ok';
        usedUrl = altUrl;
      }
    }
  }

  return {
    offer,
    status: offer ? 'ok' : lastStatus === 'ok' ? 'filtered_empty' : lastStatus,
    rawCount: items.length,
    searchUrl: usedUrl,
    networkRequests,
  };
}

/** 楽天市場（APIキー不要）の最安候補のみを返すショートハンド */
export async function fetchFromRakutenMarket(opts) {
  const { offer } = await searchRakutenMarketOffers(opts);
  return offer;
}

/* ============================================================================
 * Yahoo!ショッピング 商品検索API v3（YAHOO_CLIENT_ID / 旧 YAHOO_APP_ID）
 * ========================================================================== */

export async function fetchFromYahooApi({
  productName,
  storage = '',
  category = 'iPhone',
  launchPrice = 98800,
  currentPrice = null,
  releaseDate = '',
  yahooAppId = '',
  skuContext = null,
}) {
  const cleanYahooAppId = resolveYahooClientId(yahooAppId);
  if (!cleanYahooAppId) return null;
  const { minPrice: priceFrom, maxPrice: priceTo } = calcPriceBounds({
    launchPrice,
    currentPrice,
    category,
    releaseDate,
    storage,
    productName,
  });
  const genreCategoryId = getYahooGenreCategoryId(category);
  const query = buildYahooQuery(productName, storage, category);

  const params = new URLSearchParams({
    appid: cleanYahooAppId,
    query,
    condition: 'used',
    ...(genreCategoryId ? { genre_category_id: genreCategoryId } : {}),
    price_from: String(priceFrom),
    ...(Number.isFinite(priceTo) && priceTo > priceFrom ? { price_to: String(priceTo) } : {}),
    sort: '+price',
    results: '20',
  });

  const res = await fetchWithTimeout(`${YAHOO_API_ENDPOINT}?${params.toString()}`, {}, 10000);
  if (!res.ok) throw new Error(`Yahoo! Shopping API HTTP ${res.status}`);
  const json = await res.json();
  return pickCheapestYahooItem(json?.hits ?? [], priceFrom, productName, storage, category, undefined, 'used', priceTo, skuContext);
}


export function buildUsedPricingObject({
  rakutenOffer,
  yahooOffer,
  unusedOffer = null,
  launchPrice,
}) {
  const baseLaunch = Number(launchPrice) > 0 ? Number(launchPrice) : null;

  const rawRIsApi = rakutenOffer?.source === 'api' || rakutenOffer?.source === 'live';
  const yIsApi = yahooOffer?.source === 'api' || yahooOffer?.source === 'live';
  const uIsApi = unusedOffer?.source === 'api' || unusedOffer?.source === 'live';
  const effectiveRakuten = !rawRIsApi && uIsApi ? unusedOffer : rakutenOffer;
  const rIsApi = effectiveRakuten?.source === 'api' || effectiveRakuten?.source === 'live';
  rakutenOffer = effectiveRakuten;
  const rTrusted = rIsApi && Boolean(rakutenOffer?.isTrustedShop);
  const yTrusted = yIsApi && Boolean(yahooOffer?.isTrustedShop);

  let lowestPlatform = 'rakuten';
  let lowestPrice = rakutenOffer?.price ?? yahooOffer?.price ?? 0;

  const pickCheaper = () => {
    if (rTrusted && !yTrusted) {
      lowestPlatform = 'rakuten';
      lowestPrice = rakutenOffer.price;
    } else if (!rTrusted && yTrusted) {
      lowestPlatform = 'yahoo';
      lowestPrice = yahooOffer.price;
    } else if (yahooOffer.price < rakutenOffer.price) {
      lowestPlatform = 'yahoo';
      lowestPrice = yahooOffer.price;
    } else {
      lowestPlatform = 'rakuten';
      lowestPrice = rakutenOffer.price;
    }
  };

  if (rIsApi && yIsApi) {
    pickCheaper();
  } else if (rIsApi && !yIsApi) {
    lowestPlatform = 'rakuten';
    lowestPrice = rakutenOffer.price;
  } else if (!rIsApi && yIsApi) {
    lowestPlatform = 'yahoo';
    lowestPrice = yahooOffer.price;
  } else if (rakutenOffer && yahooOffer) {
    pickCheaper();
  } else if (yahooOffer) {
    lowestPlatform = 'yahoo';
    lowestPrice = yahooOffer.price;
  }

  const resaleValuePercent =
    baseLaunch && lowestPrice > 0 ? Math.round((lowestPrice / baseLaunch) * 100) : null;

  const formatOffer = (offer, platform = 'rakuten') => {
    if (!offer) return null;
    const isRealApi = offer.source === 'api' || offer.source === 'live';
    return {
      price: offer.price,
      shopName: isRealApi ? String(offer.shopName ?? '') : '',
      url: toMallAffiliateUrl(offer.url, platform),
      updatedAt: offer.updatedAt,
      isTrustedShop: isRealApi ? Boolean(offer.isTrustedShop) : false,
      ...(isRealApi && offer.itemName ? { itemName: offer.itemName } : {}),
      source: isRealApi ? 'api' : 'mock',
    };
  };

  const toSingleShopOffer = (offer, platform = 'rakuten', defaultRank = 'used') => {
    const isRealApi = offer?.source === 'api' || offer?.source === 'live';
    if (!isRealApi || !offer || !Number.isFinite(Number(offer.price))) return [];
    if (Array.isArray(offer.offers) && offer.offers.length > 0) return offer.offers;
    const title = String(offer.itemName || offer.title || `${offer.shopName || ''} 出品`).trim();
    return [
      {
        platform,
        price: Number(offer.price),
        title,
        shopName: String(offer.shopName || (platform === 'yahoo' ? 'Yahoo!ショッピング店' : '楽天市場ショップ')),
        isTrusted: Boolean(offer.isTrustedShop),
        conditionRank: inferConditionRank(title, defaultRank),
        simFree: inferSimFree(title),
        url: toMallAffiliateUrl(offer.url, platform),
      },
    ];
  };

  const anyApi = rIsApi || yIsApi || uIsApi;
  const offerGroups = anyApi
    ? [
        ...(rIsApi ? [toSingleShopOffer(rakutenOffer, 'rakuten', 'used')] : []),
        ...(yIsApi ? [toSingleShopOffer(yahooOffer, 'yahoo', 'used')] : []),
        ...(uIsApi ? [toSingleShopOffer(unusedOffer, 'rakuten', 'unused')] : []),
      ]
    : [];

  const offers = mergeAndSortShopOffers(offerGroups, 15);

  return {
    lowestPrice,
    lowestPlatform,
    resaleValuePercent,
    isEstimated: !anyApi,
    rakuten: formatOffer(rakutenOffer, 'rakuten'),
    yahoo: formatOffer(yahooOffer, 'yahoo'),
    ...(uIsApi && unusedOffer ? { unused: formatOffer(unusedOffer, 'rakuten') } : {}),
    offers,
  };
}

/**
 * 楽天市場（APIキー不要の公開検索ページ抽出）＆ Yahoo!ショッピングAPI 横断検索メイン関数
 * （Cloudflare Pages Functions / Vite dev server 用）
 *
 * - 楽天公式API（RAKUTEN_APP_ID）は使用しない
 * - 楽天側が HTML仕様変更・IP制限等で0件でもエラーで止めず、Yahoo!の実在庫を最安値として返し、
 *   楽天市場・Amazon は もしもアフィリエイト経由の検索結果ページ直リンク（mallLinks）で補完する
 */
export async function searchRakutenUsedPrice({
  productName,
  storage = '',
  category = 'iPhone',
  launchPrice = 98800,
  currentPrice = null,
  releaseDate = '2023-09-22',
  yahooAppId = '',
  /** 任意: Xserver等の中継プロキシURL（未設定時は RAKUTEN_PROXY_URL → 直接fetch） */
  proxyUrl = '',
  /** 連続する楽天市場ページ取得の間に挿入する待機時間(ms)（アクセス集中の回避） */
  rakutenGapMs = 0,
  /** 任意: SKU型番・specOverrides コンテキスト */
  skuContext = null,
}) {
  const { minPrice } = calcPriceBounds({
    launchPrice,
    currentPrice,
    category,
    releaseDate,
    storage,
    productName,
  });
  const genreId = getRakutenGenreId(category);
  const keyword = buildRakutenKeyword(productName, storage, '中古', category);
  const fallback = estimatePlatformOffers({ productName, storage, category, launchPrice, releaseDate });
  const resolvedYahooId = resolveYahooClientId(yahooAppId);

  let rakutenOffer = null;
  let yahooOffer = null;
  let unusedOffer = null;
  let rakutenStatus = 'skipped';
  let yahooStatus = resolvedYahooId ? 'pending' : 'not_configured';

  const tasks = [
    (async () => {
      let usedRawCount = 0;
      try {
        const used = await searchRakutenMarketOffers({
          productName,
          storage,
          category,
          launchPrice,
          currentPrice,
          releaseDate,
          condition: '中古',
          proxyUrl,
          skuContext,
        });
        rakutenOffer = used.offer;
        rakutenStatus = used.status;
        usedRawCount = used.rawCount;
      } catch (err) {
        rakutenStatus = 'error';
        console.warn(`[warn] 楽天市場 抽出 (${productName} ${storage}): ${err?.message ?? err}`);
      }
      if (isRakutenScrapeDisabled() || usedRawCount === 0) return;
      if (rakutenGapMs > 0) await new Promise((r) => setTimeout(r, rakutenGapMs));
      try {
        unusedOffer = await fetchFromRakutenMarket({
          productName,
          storage,
          category,
          launchPrice,
          currentPrice,
          releaseDate,
          condition: '未使用',
          proxyUrl,
          skuContext,
        });
      } catch {
        /* ignore */
      }
    })(),
  ];

  if (resolvedYahooId) {
    tasks.push(
      (async () => {
        try {
          yahooOffer = await fetchFromYahooApi({
            productName,
            storage,
            category,
            launchPrice,
            currentPrice,
            releaseDate,
            yahooAppId: resolvedYahooId,
            skuContext,
          });
          yahooStatus = yahooOffer ? 'ok' : 'empty';
        } catch (err) {
          yahooStatus = 'error';
          console.warn(`[warn] Yahoo API (${productName} ${storage}): ${err?.message ?? err}`);
        }
      })(),
    );
  }

  await Promise.all(tasks);

  const finalRakuten = rakutenOffer ?? fallback.rakutenOffer;
  const finalYahoo = yahooOffer ?? fallback.yahooOffer;
  const finalUnused = unusedOffer ?? fallback.unusedOffer;

  const usedPricing = buildUsedPricingObject({
    rakutenOffer: finalRakuten,
    yahooOffer: finalYahoo,
    unusedOffer: finalUnused,
    launchPrice,
  });

  const bestOffer = usedPricing.lowestPlatform === 'yahoo' ? finalYahoo : finalRakuten;
  const anyApi = rakutenOffer?.source === 'api' || yahooOffer?.source === 'api';
  const unusedIsApi = unusedOffer?.source === 'api';
  const mallLinks = buildMallFallbackLinks({ productName, storage, category, launchPrice });
  const hasRakutenOffers = (usedPricing.offers ?? []).some((o) => o.platform === 'rakuten');

  return {
    keyword,
    genreId,
    minPrice,
    launchPrice: Number(launchPrice) > 0 ? Number(launchPrice) : null,
    usedPricing,
    offers: usedPricing.offers ?? [],
    isEstimated: !anyApi,
    used: {
      price: usedPricing.lowestPrice,
      shopName: anyApi ? bestOffer.shopName : '',
      itemName: anyApi ? (bestOffer.itemName ?? '') : '',
      itemUrl: bestOffer.url,
      isTrustedShop: anyApi ? Boolean(bestOffer.isTrustedShop) : false,
    },
    unused: unusedIsApi && unusedOffer
      ? {
          price: unusedOffer.price,
          shopName: unusedOffer.shopName,
          itemName: unusedOffer.itemName ?? '',
          itemUrl: unusedOffer.url,
          isTrustedShop: Boolean(unusedOffer.isTrustedShop),
        }
      : null,
    resaleRate: usedPricing.resaleValuePercent,
    source: anyApi ? 'api' : 'mock',
    /** 各モールの取得状況（rakuten: ok / filtered_empty / empty / error / disabled, yahoo: ok / empty / error / not_configured） */
    sourceStatus: { rakuten: rakutenStatus, yahoo: yahooStatus },
    /** もしもアフィリエイト経由の3大モール検索結果ページ直リンク（常に付与） */
    mallLinks,
    /** 楽天市場の実出品が0件だった場合に表示すべき直リンクボタン（楽天市場・Amazon） */
    fallbackLinks: hasRakutenOffers ? [] : [mallLinks.rakuten, mallLinks.amazon],
    rakutenSearchUrl: mallLinks.rakuten.url,
    yahooSearchUrl: mallLinks.yahoo.url,
    amazonSearchUrl: mallLinks.amazon.url,
    fetchedAt: new Date().toISOString(),
  };
}

export const searchCrossPlatformUsedPrice = searchRakutenUsedPrice;

/* ============================================================================
 * 1. キャリア価格・中古最安値バッチ収集 (`data/cache/live-prices-cache.json`)
 * ============================================================================ */

export const LIVE_CACHE_PATH = 'data/cache/live-prices-cache.json';
export const CATALOG_DIR = 'data/catalog';
export const API_WAIT_MS = 1200;
const TODAY = new Date().toISOString().slice(0, 10);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const CARRIER_PRICE_URLS = {
  docomo: {
    iPhone: 'https://onlineshop.smt.docomo.ne.jp/products/iphone/index.html',
    iPad: 'https://onlineshop.smt.docomo.ne.jp/products/ipad/index.html',
    'Apple Watch': 'https://onlineshop.smt.docomo.ne.jp/products/apple_watch/index.html',
  },
  au: {
    iPhone: 'https://www.au.com/iphone/',
    iPad: 'https://www.au.com/ipad/',
    'Apple Watch': 'https://www.au.com/apple-watch/',
  },
  softbank: {
    iPhone: 'https://www.softbank.jp/iphone/',
    iPad: 'https://www.softbank.jp/ipad/',
    'Apple Watch': 'https://www.softbank.jp/mobile/apple-watch/',
  },
};

const CARRIER_PROGRAM_DEFAULT = {
  docomo: { name: 'いつでもカエドキプログラム', months: 23, residualRatio: 0.42, mnpDiscount: 22000 },
  au: { name: 'スマホトクするプログラム', months: 24, residualRatio: 0.5, mnpDiscount: 22000 },
  softbank: { name: '新トクするサポート', months: 24, residualRatio: 0.5, mnpDiscount: 21600 },
  rakuten: { name: '楽天モバイル買い替え超トクプログラム', months: 24, residualRatio: 0.5, mnpDiscount: 20000 },
};

const CARRIER_MULTIPLIER_DEFAULT = {
  iPhone: { docomo: 1.19, au: 1.17, softbank: 1.18, rakuten: 1.02 },
  iPad: { docomo: 1.15, au: 1.13, softbank: 1.155 },
  'Apple Watch': { docomo: 1.15, au: 1.13, softbank: 1.145, rakuten: 1.055 },
  AirPods: { docomo: 1.0, au: 1.0, softbank: 1.0, rakuten: 1.0 },
};

const round10 = (n) => Math.round(n / 10) * 10;

/**
 * 既存のマスターデータ（`data/catalog/*.json`, `public/products.json`, `data/cache/live-prices-cache.json`）を統合して
 * 安全なフォールバック用ベースラインを構築する
 */
export function loadMasterBaseline() {
  const masterProducts = new Map();
  const priceResearchByFamily = new Map();
  const detailProductsFromCatalog = [];

  // 1) data/catalog/*.json から Apple Store 価格履歴と詳細データ(detail)を読み込む
  if (existsSync(CATALOG_DIR)) {
    for (const f of readdirSync(CATALOG_DIR).filter((f) => f.endsWith('.json'))) {
      try {
        const ds = JSON.parse(readFileSync(`${CATALOG_DIR}/${f}`, 'utf8'));
        for (const [fam, entry] of Object.entries(ds.families ?? {})) {
          priceResearchByFamily.set(fam, entry);
          if (entry.detail) {
            detailProductsFromCatalog.push(entry.detail);
          }
        }
      } catch {
        /* ignore invalid json */
      }
    }
  }

  // 2) public/products.json があれば全製品・SKU構造を読み込む
  if (existsSync('public/products.json')) {
    try {
      const pub = JSON.parse(readFileSync('public/products.json', 'utf8'));
      for (const p of pub.products ?? []) {
        masterProducts.set(p.id, structuredClone(p));
      }
    } catch {
      /* ignore */
    }
  }

  // 3) カタログ内の detail 製品データを補完
  for (const d of detailProductsFromCatalog) {
    const existing = masterProducts.get(d.id);
    if (!existing) {
      masterProducts.set(d.id, { ...structuredClone(d), detail: true });
    } else {
      existing.detail = true;
      for (const dSku of d.skus ?? []) {
        const targetSku = existing.skus?.find(
          (s) =>
            s.id === dSku.id ||
            (s.storage === dSku.storage &&
              (s.connectivity === dSku.connectivity || !dSku.connectivity || dSku.connectivity === '-')),
        );
        if (targetSku && (!targetSku.carriers || Object.keys(targetSku.carriers).length === 0)) {
          targetSku.carriers = structuredClone(dSku.carriers ?? {});
        }
      }
    }
  }

  // 4) 既存の data/cache/live-prices-cache.json があればフォールバックソースとして保持
  let previousCache = null;
  if (existsSync(LIVE_CACHE_PATH)) {
    try {
      previousCache = JSON.parse(readFileSync(LIVE_CACHE_PATH, 'utf8'));
    } catch {
      previousCache = null;
    }
  }

  return { masterProducts, priceResearchByFamily, previousCache };
}

const RESEARCHED_CARRIER_PRICES = {
  'iPhone 17|256GB': { docomo: 199793, au: 186800, softbank: 199440, rakuten: 176800 },
  'iPhone 17|512GB': { docomo: 234883, au: 224800, softbank: 239040, rakuten: 211800 },
  'iPhone Air|256GB': { docomo: 215490, au: 204800, softbank: 214560, rakuten: 194800 },
  'iPhone Air|512GB': { docomo: 252890, au: 242800, softbank: 254160, rakuten: 229800 },
  'iPhone Air|1TB': { docomo: 344960, au: 334800, softbank: 345600, rakuten: 304800 },
  'iPhone 17 Pro|256GB': { docomo: 234960, au: 224800, softbank: 234720, rakuten: 214800 },
  'iPhone 17 Pro|512GB': { docomo: 274560, au: 262800, softbank: 275040, rakuten: 249800 },
  'iPhone 17 Pro|1TB': { docomo: 314160, au: 300800, softbank: 315360, rakuten: 284800 },
  'iPhone 17 Pro Max|256GB': { docomo: 254760, au: 244800, softbank: 254880, rakuten: 234800 },
  'iPhone 17 Pro Max|512GB': { docomo: 294360, au: 282800, softbank: 295200, rakuten: 269800 },
  'iPhone 17 Pro Max|1TB': { docomo: 333960, au: 320800, softbank: 335520, rakuten: 304800 },
  'iPhone 17 Pro Max|2TB': { docomo: 399960, au: 388800, softbank: 403200, rakuten: 369800 },
  'iPhone 16e|128GB': { docomo: 118910, au: 112800, softbank: 116640, rakuten: 110800 },
  'iPhone 16e|256GB': { docomo: 140690, au: 132800, softbank: 136800, rakuten: 130100 },
  'iPhone 16e|512GB': { docomo: 182930, au: 172800, softbank: 177120, rakuten: 166800 },
  'iPhone 17e|256GB': { docomo: 145970, au: 141800, softbank: 145440, rakuten: 129800 },
  'iPhone 17e|512GB': { docomo: 186890, au: 181800, softbank: 186480, rakuten: 165800 },
  'iPad (10th generation)|64GB': { docomo: 97680, au: 96000, softbank: 97920 },
  'iPad (10th generation)|256GB': { docomo: 127380, au: 125400, softbank: 127440 },
  'iPad (第10世代)|64GB': { docomo: 97680, au: 96000, softbank: 97920 },
  'iPad (第10世代)|256GB': { docomo: 127380, au: 125400, softbank: 127440 },
  'iPad (A16)|128GB': { docomo: 115500, au: 113400, softbank: 115920 },
  'iPad (A16)|256GB': { docomo: 134970, au: 132800, softbank: 135360 },
  'iPad (A16)|512GB': { docomo: 175560, au: 172800, softbank: 176400 },
  'iPad mini (6th generation)|64GB': { docomo: 127380, au: 125400, softbank: 128160 },
  'iPad mini (6th generation)|256GB': { docomo: 157410, au: 154800, softbank: 157680 },
  'iPad mini (A17 Pro)|128GB': { docomo: 144870, au: 142200, softbank: 145440 },
  'iPad mini (A17 Pro)|256GB': { docomo: 164340, au: 161400, softbank: 164880 },
  'iPad mini (A17 Pro)|512GB': { docomo: 204600, au: 201000, softbank: 205200 },
  'iPad mini (A20 Pro)|128GB': { docomo: 173140, au: 168800, softbank: 180720 },
  'iPad mini (A20 Pro)|256GB': { docomo: 193380, au: 189800, softbank: 202320 },
  'iPad mini (A20 Pro)|512GB': { docomo: 234960, au: 228800, softbank: 246240 },
  'iPad Air 11-inch (M2)|128GB': { docomo: 143550, au: 141000, softbank: 144000 },
  'iPad Air 11-inch (M2)|256GB': { docomo: 162030, au: 159000, softbank: 162720 },
  'iPad Air 11-inch (M2)|512GB': { docomo: 203280, au: 199800, softbank: 203760 },
  'iPad Air 11-inch (M2)|1TB': { docomo: 244860, au: 240600, softbank: 245520 },
  'iPad Air 11インチ (M2)|128GB': { docomo: 143550, au: 141000, softbank: 144000 },
  'iPad Air 13-inch (M2)|128GB': { docomo: 178200, au: 175200, softbank: 178560 },
  'iPad Air 13-inch (M2)|256GB': { docomo: 196680, au: 193200, softbank: 197280 },
  'iPad Air 13-inch (M2)|512GB': { docomo: 237930, au: 234000, softbank: 238320 },
  'iPad Air 13-inch (M2)|1TB': { docomo: 279180, au: 274800, softbank: 279360 },
  'iPad Air 11-inch (M3)|128GB': { docomo: 179190, au: 176400, softbank: 179280 },
  'iPad Air 11-inch (M3)|256GB': { docomo: 198660, au: 195600, softbank: 199440 },
  'iPad Air 11-inch (M3)|512GB': { docomo: 238920, au: 235200, softbank: 239760 },
  'iPad Air 11-inch (M3)|1TB': { docomo: 279180, au: 274800, softbank: 279360 },
  'iPad Air 13-inch (M3)|128GB': { docomo: 225390, au: 221400, softbank: 226080 },
  'iPad Air 13-inch (M3)|256GB': { docomo: 244860, au: 240600, softbank: 245520 },
  'iPad Air 13-inch (M3)|512GB': { docomo: 285120, au: 280200, softbank: 285840 },
  'iPad Air 13-inch (M3)|1TB': { docomo: 325380, au: 319800, softbank: 326160 },
  'iPad Pro 11-inch (M4)|256GB': { docomo: 235620, au: 231600, softbank: 236160 },
  'iPad Pro 11-inch (M4)|512GB': { docomo: 276870, au: 272400, softbank: 277920 },
  'iPad Pro 11-inch (M4)|1TB': { docomo: 355080, au: 349200, softbank: 355680 },
  'iPad Pro 11-inch (M4)|2TB': { docomo: 433290, au: 426000, softbank: 434160 },
  'iPad Pro 13-inch (M4)|256GB': { docomo: 293040, au: 288000, softbank: 293760 },
  'iPad Pro 13-inch (M4)|512GB': { docomo: 334620, au: 328800, softbank: 335520 },
  'iPad Pro 13-inch (M4)|1TB': { docomo: 412830, au: 405600, softbank: 413280 },
  'iPad Pro 13-inch (M4)|2TB': { docomo: 491040, au: 482400, softbank: 491760 },
  'iPad Pro 11-inch (M5)|256GB': { docomo: 282810, au: 277800, softbank: 283680 },
  'iPad Pro 11-inch (M5)|512GB': { docomo: 323070, au: 317400, softbank: 324000 },
  'iPad Pro 11-inch (M5)|1TB': { docomo: 403590, au: 396600, softbank: 404640 },
  'iPad Pro 11-inch (M5)|2TB': { docomo: 484110, au: 475800, softbank: 485280 },
  'iPad Pro 13-inch (M5)|256GB': { docomo: 351780, au: 345600, softbank: 352800 },
  'iPad Pro 13-inch (M5)|512GB': { docomo: 392040, au: 385200, softbank: 393120 },
  'iPad Pro 13-inch (M5)|1TB': { docomo: 472560, au: 464400, softbank: 473760 },
  'iPad Pro 13-inch (M5)|2TB': { docomo: 553080, au: 543600, softbank: 554400 },
  'Apple Watch SE (2nd generation)|40mm': { docomo: 49390, au: 48400, softbank: 48960, rakuten: 44800 },
  'Apple Watch SE (2nd generation)|44mm': { docomo: 54890, au: 53900, softbank: 54720, rakuten: 49800 },
  'Apple Watch Series 10|42mm': { docomo: 87890, au: 86800, softbank: 87120, rakuten: 80800 },
  'Apple Watch Series 10|46mm': { docomo: 93500, au: 92400, softbank: 92880, rakuten: 85800 },
  'Apple Watch Series 11|42mm': { docomo: 103290, au: 101400, softbank: 102960, rakuten: 94800 },
  'Apple Watch Series 11|46mm': { docomo: 109010, au: 107000, softbank: 108720, rakuten: 99800 },
  'Apple Watch Series 12|42mm': { docomo: 103290, au: 101400, softbank: 102960, rakuten: 94800 },
  'Apple Watch Series 12|46mm': { docomo: 113630, au: 111600, softbank: 113040, rakuten: 104200 },
  'Apple Watch Ultra 2|49mm': { docomo: 152130, au: 148800, softbank: 150480, rakuten: 136800 },
  'Apple Watch Ultra 3|49mm': { docomo: 164230, au: 161400, softbank: 164160, rakuten: 150800 },
  'Apple Watch Ultra 4|49mm': { docomo: 164230, au: 161400, softbank: 164160, rakuten: 150800 },
  'Apple Watch SE 3|40mm': { docomo: 58630, au: 57400, softbank: 58320, rakuten: 53800 },
  'Apple Watch SE 3|44mm': { docomo: 64350, au: 63000, softbank: 64080, rakuten: 58800 },
  'AirPods Pro (2nd generation)|標準': { docomo: 39800, au: 39800, softbank: 39800, rakuten: 39800 },
  'AirPods Pro 3|標準': { docomo: 42800, au: 42800, softbank: 42800, rakuten: 42800 },
  'AirPods 4|標準': { docomo: 23800, au: 23800, softbank: 23800, rakuten: 23800 },
  'AirPods 4 with Active Noise Cancellation|標準': { docomo: 32800, au: 32800, softbank: 32800, rakuten: 32800 },
  'AirPods Max|標準': { docomo: 84800, au: 84800, softbank: 84800, rakuten: 84800 },
  'AirPods Max with USB-C|標準': { docomo: 84800, au: 84800, softbank: 84800, rakuten: 84800 },
  'AirPods Max 2|標準': { docomo: 89800, au: 89800, softbank: 89800, rakuten: 89800 },
  'AirPods 5|標準': { docomo: 23800, au: 23800, softbank: 23800, rakuten: 23800 },
  'AirPods 5 with Wireless Charging Case|標準': { docomo: 27800, au: 27800, softbank: 27800, rakuten: 27800 },
};

export const ALL_CATALOG_CATEGORIES = [
  'iPhone',
  'iPad',
  'Mac',
  'Apple Watch',
  'Vision',
  'AirPods',
  'TV & Home',
  'アクセサリ',
];

export function parseCliFetchOptions(argv = []) {
  const opts = {
    categories: null,
    ids: null,
    since: '',
    missingOnly: false,
    skipPlaywright: false,
    skipUnused: false,
    skipRakutenMobile: false,
    waitMs: 400,
    concurrency: 3,
  };
  for (const arg of argv) {
    if (arg === '--missing-only') opts.missingOnly = true;
    else if (arg === '--skip-playwright') opts.skipPlaywright = true;
    else if (arg === '--skip-unused') opts.skipUnused = true;
    else if (arg === '--skip-rakuten-mobile') opts.skipRakutenMobile = true;
    else if (arg.startsWith('--category=')) {
      const vals = arg
        .slice('--category='.length)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      if (vals.length) opts.categories = new Set(vals);
    } else if (arg.startsWith('--ids=')) {
      const vals = arg
        .slice('--ids='.length)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      if (vals.length) opts.ids = new Set(vals);
    } else if (arg.startsWith('--since=')) {
      opts.since = arg.slice('--since='.length).trim();
    } else if (arg.startsWith('--wait=')) {
      const w = Number(arg.slice('--wait='.length));
      if (Number.isFinite(w) && w >= 0) opts.waitMs = Math.round(w);
    } else if (arg.startsWith('--concurrency=')) {
      const c = Number(arg.slice('--concurrency='.length));
      if (Number.isFinite(c) && c >= 1 && c <= 8) opts.concurrency = Math.round(c);
    }
  }
  return opts;
}

/**
 * 全8カテゴリ・全製品（または CLI フィルタ指定分）をバッチ収集対象として選択する
 */
export function selectTargetProducts(masterProducts, cliOpts = {}) {
  const allowedCats = cliOpts?.categories instanceof Set ? cliOpts.categories : null;
  const allowedIds = cliOpts?.ids instanceof Set ? cliOpts.ids : null;
  const since = cliOpts?.since || '';

  const targets = [];
  for (const p of masterProducts.values()) {
    if (!ALL_CATALOG_CATEGORIES.includes(p.category)) continue;
    if (allowedCats && !allowedCats.has(p.category)) continue;
    if (allowedIds && !allowedIds.has(p.id)) continue;
    if (since && String(p.releaseDate || '') < since) continue;
    if (!Array.isArray(p.skus) || p.skus.length === 0) continue;
    targets.push(p);
  }
  return targets;
}

export function buildFallbackCarrierPrices(product, sku, previousCachedSku = null) {
  const launchApplePrice =
    sku.priceHistory?.[0]?.appleStorePrice ?? sku.carriers?.apple?.launchPrice ?? 98800;
  const currentApplePrice =
    sku.priceHistory?.at(-1)?.appleStorePrice ?? sku.carriers?.apple?.currentPrice ?? launchApplePrice;

  const existingCarriers = sku.carriers ?? {};
  const cachedCarriers = previousCachedSku?.carriers ?? {};
  const result = {};

  if (sku.priceHistory?.length && product.name !== 'iPhone') {
    result.apple = {
      launchPrice: launchApplePrice,
      currentPrice: currentApplePrice,
      mnpPrice: null,
      returnProgram: null,
    };
  } else if (existingCarriers.apple || cachedCarriers.apple) {
    result.apple = structuredClone(existingCarriers.apple ?? cachedCarriers.apple);
  }

  if (sku.carrierPricing === null) {
    return result;
  }

  const isDefaultWatchMat =
    product.category !== 'Apple Watch' ||
    !sku.caseMaterial ||
    sku.caseMaterial === 'アルミニウム' ||
    (/^Apple Watch Ultra/i.test(product.name) && sku.caseMaterial === 'チタニウム');

  const isCarrierTarget =
    product.category === 'iPhone' ||
    product.category === 'AirPods' ||
    (product.category === 'iPad' && /Cellular/i.test(sku.connectivity || '')) ||
    (product.category === 'Apple Watch' &&
      /Cellular/i.test(sku.connectivity || '') &&
      sku.caseMaterial !== 'セラミック' &&
      sku.caseMaterial !== '18Kゴールド');

  if (!isCarrierTarget) {
    return result;
  }

  const multMap = CARRIER_MULTIPLIER_DEFAULT[product.category] ?? null;
  const sizeOrStor =
    product.category === 'Apple Watch'
      ? (String(sku.label ?? '').match(/(\d+mm)/i)?.[1] ?? sku.storage)
      : (sku.storage || sku.label);
  const researched = isDefaultWatchMat
    ? (RESEARCHED_CARRIER_PRICES[`${product.name}|${sizeOrStor}`] ?? null)
    : (RESEARCHED_CARRIER_PRICES[`${product.name}|${sizeOrStor}|${sku.caseMaterial}`] ?? null);
  const isAirPods = product.category === 'AirPods';
  const hasReturnProgram = !isAirPods;

  for (const carrierId of ['docomo', 'au', 'softbank', 'rakuten']) {
    if (product.category === 'iPad' && carrierId === 'rakuten') continue;
    const prog = CARRIER_PROGRAM_DEFAULT[carrierId];
    const cachedC = cachedCarriers[carrierId];
    const validCachedLive =
      cachedC &&
      (cachedC.source === 'playwright' || cachedC.source === 'rakutenmobile_scrape') &&
      isDefaultWatchMat &&
      cachedC.currentPrice >= currentApplePrice * 0.85
        ? cachedC
        : null;

    if (existingCarriers[carrierId] || validCachedLive) {
      const base = structuredClone(validCachedLive ?? existingCarriers[carrierId]);
      if (isAirPods) {
        base.mnpPrice = null;
        base.programEffective2Yr = null;
        base.returnProgram = null;
      } else if (hasReturnProgram && !base.returnProgram && prog) {
        const cur = base.currentPrice ?? currentApplePrice;
        const eff = round10(cur * (1 - prog.residualRatio));
        base.programEffective2Yr = eff;
        base.returnProgram = {
          name: prog.name,
          months: prog.months,
          effectiveCost: eff,
          residualValue: Math.max(cur - eff, 0),
        };
      }
      result[carrierId] = base;
    } else if (multMap) {
      const mult = multMap[carrierId] ?? 1.1;
      const researchedPrice = researched?.[carrierId] ?? null;
      const launchPrice = researchedPrice ?? round10(launchApplePrice * mult);
      const currentPrice = researchedPrice ?? round10(currentApplePrice * mult);
      const mnpPrice =
        product.category === 'iPhone' ? Math.max(0, currentPrice - prog.mnpDiscount) : null;
      const effCost = hasReturnProgram ? round10(currentPrice * (1 - prog.residualRatio)) : null;
      result[carrierId] = {
        launchPrice,
        currentPrice,
        mnpPrice,
        programEffective2Yr: effCost,
        returnProgram: hasReturnProgram
          ? {
              name: prog.name,
              months: prog.months,
              effectiveCost: effCost,
              residualValue: Math.max(currentPrice - effCost, 0),
            }
          : null,
        note: researchedPrice ? '各社公式オンラインショップ価格表に基づく一括価格' : 'マスターデータ由来の推定・基準価格',
      };
    }
  }

  if (result.rakuten?.url) {
    result.rakuten.url = toMallAffiliateUrl(result.rakuten.url, 'rakuten');
  }

  return result;
}

export async function fetchRakutenMobileOfficialPrice({
  productName,
  storage = '',
  connectivity = '-',
  category = 'iPhone',
  launchPrice = 98800,
  proxyUrl = '',
}) {
  if (isRakutenScrapeDisabled()) return null;

  if (category === 'Mac' || category === 'iPad') return null;
  if (category === 'Apple Watch' && !/Cellular/i.test(connectivity)) return null;

  const cleanName = cleanSearchProductName(productName);
  const cleanStorage = extractStorageToken(storage, category);
  const keyword = ['楽天モバイル', cleanName, cleanStorage]
    .filter(Boolean)
    .join(' ')
    .replace(/[()（）+/,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const minFloor = category === 'AirPods' ? 10000 : category === 'Apple Watch' ? 18000 : 25000;
  const defaultLaunch = category === 'AirPods' ? 23800 : category === 'Apple Watch' ? 42800 : 80000;
  const minNewPrice = Math.max(Math.round((Number(launchPrice) || defaultLaunch) * 0.5), minFloor);

  // APIキー不要: 楽天市場 公開検索ページから「楽天モバイル公式 楽天市場店（/rakutenmobile/）」の出品のみ抽出
  const searchUrl = `${RAKUTEN_SEARCH_BASE}/${encodeURIComponent(keyword).replace(/%20/g, '+')}/?${new URLSearchParams({
    min: String(minNewPrice),
    s: '2',
  }).toString()}`;
  const scraped = await scrapeRakutenSearch({ searchUrl, proxyUrl });
  const items = scraped.items.filter((it) => /item\.rakuten\.co\.jp\/rakutenmobile\//i.test(it.itemUrl));
  if (items.length === 0) return null;

  const validItems = [];
  for (const raw of items) {
    const it = raw?.Item ?? raw;
    if (!it) continue;
    const price = Number(it.itemPrice);
    const title = String(it.itemName ?? '');
    if (!Number.isFinite(price) || price < minNewPrice) continue;
    if (!isValidProductTitle(title, productName, storage, category)) continue;

    if (category === 'Apple Watch') {
      const wantCell = /Cellular/i.test(connectivity);
      const hasCellInTitle = /Cellular|セルラー/i.test(title);
      if (wantCell !== hasCellInTitle && /GPS/i.test(title)) continue;
    }

    const isStandalone = /単品|本体のみ|回線セットなし|SIMフリー/i.test(title) && !/回線セット|プランセット/i.test(title);
    validItems.push({
      price,
      url: toMallAffiliateUrl(String(it.itemUrl || ''), 'rakuten'),
      itemName: title,
      shopName: String(it.shopName || '楽天モバイル公式 楽天市場店'),
      isStandalone,
      updatedAt: TODAY,
    });
  }

  if (validItems.length === 0) return null;

  validItems.sort((a, b) => Number(b.isStandalone) - Number(a.isStandalone) || a.price - b.price);
  const picked = validItems[0];

  return {
    currentPrice: picked.price,
    url: picked.url,
    itemName: picked.itemName,
    shopName: picked.shopName,
    updatedAt: picked.updatedAt,
    source: 'rakutenmobile_scrape',
  };
}

function parseCarrierBlocksForSku(blocks, product, sku, carrierId) {
  if (!product || !sku || sku.isDiscontinued || product.isDiscontinued) return null;
  if (product.category === 'Apple Watch') {
    if (!/Cellular/i.test(sku.connectivity || '')) return null;
    const isDefaultMat =
      !sku.caseMaterial ||
      sku.caseMaterial === 'アルミニウム' ||
      (/^Apple Watch Ultra/i.test(product.name) && sku.caseMaterial === 'チタニウム');
    if (!isDefaultMat) return null;
  } else if (product.category === 'iPad' && !/Cellular/i.test(sku.connectivity || '')) {
    return null;
  }

  const productName = product.name;
  const searchSpec = resolveSkuSearchStorage(sku, product.category);
  const normProd = cleanSearchProductName(productName, product.category).toUpperCase();
  const currentApplePrice =
    sku.priceHistory?.at(-1)?.appleStorePrice ?? sku.carriers?.apple?.currentPrice ?? 0;

  for (const text of blocks) {
    const normText = String(text ?? '').normalize('NFKC');
    const upperText = normText.toUpperCase();
    if (!isValidProductTitle(normText, productName, searchSpec, product.category)) continue;
    if (!upperText.includes(normProd) && !upperText.includes(productName.toUpperCase())) continue;

    const yenMatches = [...normText.matchAll(/(?:¥|￥)?\s*(\d{1,3}(?:,\d{3})+)\s*円?/g)]
      .map((m) => Number(m[1].replace(/,/g, '')))
      .filter((n) => Number.isFinite(n) && n >= 1000 && n <= 650000);

    if (yenMatches.length === 0) continue;

    const minCarrierTotal = currentApplePrice > 0 ? Math.max(35000, Math.round(currentApplePrice * 0.85)) : 40000;
    const maxCarrierTotal = currentApplePrice > 0 ? Math.round(currentApplePrice * 1.45) : 550000;
    const totalCandidates = yenMatches.filter((n) => n >= minCarrierTotal && n <= maxCarrierTotal);
    const currentPrice = totalCandidates.length > 0 ? Math.max(...totalCandidates) : null;

    let effectiveCost = null;
    if (currentPrice) {
      const programRegex =
        carrierId === 'docomo'
          ? /(?:カエドキ|実質負担|負担額)[^0-9]{0,30}(\d{1,3}(?:,\d{3})+)\s*円/
          : carrierId === 'au'
            ? /(?:トクする|実質負担|負担額)[^0-9]{0,30}(\d{1,3}(?:,\d{3})+)\s*円/
            : /(?:新トクする|実質負担|負担額)[^0-9]{0,30}(\d{1,3}(?:,\d{3})+)\s*円/;
      const pm = normText.match(programRegex);
      if (pm) {
        const val = Number(pm[1].replace(/,/g, ''));
        if (val > 0 && val < currentPrice) effectiveCost = val;
      }
      if (!effectiveCost) {
        const smaller = yenMatches.filter((n) => n >= 9800 && n < currentPrice * 0.85);
        if (smaller.length > 0) effectiveCost = Math.min(...smaller);
      }
    }

    if (currentPrice) {
      return { currentPrice, effectiveCost, updatedAt: TODAY, source: 'playwright' };
    }
  }
  return null;
}

async function scrapeCarrierCategoryBlocks(context, carrierId, url) {
  let page = null;
  try {
    page = await context.newPage();
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    if (!res || res.status() >= 400) {
      console.log(`[info] ${carrierId} (${url}): HTTP ${res?.status() ?? 'ERR'} - 既存マスターデータを維持します`);
      return [];
    }
    await page.waitForTimeout(2000);
    const blocks = await page.evaluate(() => {
      const selectors = [
        'table tr',
        '[class*="price"]',
        '[class*="product"]',
        '[class*="model"]',
        '[class*="card"]',
        '[class*="item"]',
        'section',
        'article',
        'li',
      ];
      const nodes = document.querySelectorAll(selectors.join(','));
      const results = [];
      for (const el of nodes) {
        const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length >= 15 && txt.length <= 1200 && /(iPhone|iPad|Watch)/i.test(txt) && /[0-9]{2,3},[0-9]{3}/.test(txt)) {
          results.push(txt);
        }
      }
      return results.slice(0, 400);
    });
    return Array.isArray(blocks) ? blocks : [];
  } catch (err) {
    console.warn(`[warn] ${carrierId} スクレイピング失敗 (${url}): ${err.message} → 既存マスターデータを維持します`);
    return [];
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
  }
}

export async function scrapeDocomoPrices(context, targetProducts) {
  const blocksByCat = {};
  for (const [cat, url] of Object.entries(CARRIER_PRICE_URLS.docomo)) {
    blocksByCat[cat] = await scrapeCarrierCategoryBlocks(context, 'docomo', url);
  }
  const results = new Map();
  for (const p of targetProducts) {
    const blocks = blocksByCat[p.category] ?? [];
    if (!blocks.length) continue;
    for (const s of p.skus ?? []) {
      const parsed = parseCarrierBlocksForSku(blocks, p, s, 'docomo');
      if (parsed) results.set(`${p.id}:${s.id}`, parsed);
    }
  }
  return results;
}

export async function scrapeAuPrices(context, targetProducts) {
  const blocksByCat = {};
  for (const [cat, url] of Object.entries(CARRIER_PRICE_URLS.au)) {
    blocksByCat[cat] = await scrapeCarrierCategoryBlocks(context, 'au', url);
  }
  const results = new Map();
  for (const p of targetProducts) {
    const blocks = blocksByCat[p.category] ?? [];
    if (!blocks.length) continue;
    for (const s of p.skus ?? []) {
      const parsed = parseCarrierBlocksForSku(blocks, p, s, 'au');
      if (parsed) results.set(`${p.id}:${s.id}`, parsed);
    }
  }
  return results;
}

export async function scrapeSoftbankPrices(context, targetProducts) {
  const blocksByCat = {};
  for (const [cat, url] of Object.entries(CARRIER_PRICE_URLS.softbank)) {
    blocksByCat[cat] = await scrapeCarrierCategoryBlocks(context, 'softbank', url);
  }
  const results = new Map();
  for (const p of targetProducts) {
    const blocks = blocksByCat[p.category] ?? [];
    if (!blocks.length) continue;
    for (const s of p.skus ?? []) {
      const parsed = parseCarrierBlocksForSku(blocks, p, s, 'softbank');
      if (parsed) results.set(`${p.id}:${s.id}`, parsed);
    }
  }
  return results;
}

export async function scrapeAllCarriersWithPlaywright(targetProducts) {
  const scraped = {
    docomo: new Map(),
    au: new Map(),
    softbank: new Map(),
  };

  if (process.env.SKIP_PLAYWRIGHT === '1') {
    console.log('[info] SKIP_PLAYWRIGHT=1 のため Playwright スクレイピングをスキップし、マスターデータを使用します。');
    return scraped;
  }

  let playwrightModule = null;
  try {
    playwrightModule = await import('playwright');
  } catch (err) {
    console.warn(`[warn] Playwright が未導入またはロード不可 (${err.message}) のため、キャリア価格は既存マスターデータを維持します。`);
    return scraped;
  }

  let browser = null;
  try {
    browser = await playwrightModule.chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'],
    });
    const context = await browser.newContext({
      locale: 'ja-JP',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      viewport: { width: 1440, height: 900 },
    });

    console.log('🌐 Playwright (Chromium) で docomo / au / SoftBank 公式価格ページを確認中...');
    scraped.docomo = await scrapeDocomoPrices(context, targetProducts);
    scraped.au = await scrapeAuPrices(context, targetProducts);
    scraped.softbank = await scrapeSoftbankPrices(context, targetProducts);
  } catch (err) {
    console.warn(`[warn] Playwright 実行中エラー (${err.message}) → 全キャリア既存マスターデータへ安全にフォールバックします。`);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  return scraped;
}

export function mergeLiveCarrierPrice(baseCarrierObj, liveData, carrierId, category = '') {
  if (!liveData || typeof liveData.currentPrice !== 'number' || liveData.currentPrice <= 0) {
    return baseCarrierObj;
  }

  const isAirPods = category === 'AirPods';
  const progDefault = CARRIER_PROGRAM_DEFAULT[carrierId];
  const merged = structuredClone(
    baseCarrierObj ?? {
      launchPrice: liveData.currentPrice,
      currentPrice: liveData.currentPrice,
      mnpPrice: isAirPods ? null : Math.max(0, liveData.currentPrice - (progDefault?.mnpDiscount ?? 20000)),
      programEffective2Yr: null,
      returnProgram: null,
    },
  );

  const prevDiscount =
    merged.mnpPrice != null && merged.currentPrice > merged.mnpPrice
      ? merged.currentPrice - merged.mnpPrice
      : (progDefault?.mnpDiscount ?? 20000);

  merged.currentPrice = liveData.currentPrice;
  if (isAirPods) {
    merged.mnpPrice = null;
    merged.programEffective2Yr = null;
    merged.returnProgram = null;
  } else if (merged.mnpPrice !== null) {
    merged.mnpPrice = Math.max(0, liveData.currentPrice - prevDiscount);
  }

  if (!isAirPods && typeof liveData.effectiveCost === 'number' && liveData.effectiveCost > 0) {
    const residualValue = Math.max(0, liveData.currentPrice - liveData.effectiveCost);
    merged.programEffective2Yr = liveData.effectiveCost;
    merged.returnProgram = {
      name: merged.returnProgram?.name ?? progDefault?.name ?? '2年返却プログラム',
      months: merged.returnProgram?.months ?? progDefault?.months ?? 24,
      effectiveCost: liveData.effectiveCost,
      residualValue,
    };
  } else if (!isAirPods && merged.returnProgram && merged.returnProgram.effectiveCost > 0) {
    const ratio = progDefault?.residualRatio ?? 0.5;
    const eff = round10(liveData.currentPrice * (1 - ratio));
    merged.programEffective2Yr = eff;
    merged.returnProgram = {
      ...merged.returnProgram,
      effectiveCost: eff,
      residualValue: round10(liveData.currentPrice * ratio),
    };
  }

  if (liveData.url) merged.url = liveData.url;
  if (liveData.shopName) merged.shopName = liveData.shopName;
  if (liveData.updatedAt) merged.updatedAt = liveData.updatedAt;
  if (liveData.source) merged.source = liveData.source;

  return merged;
}

/**
 * `public/used-prices.json` 用の統一アイテムマップを構築する。
 * 主キー `${productId}:${skuId}` に加え、`${productId}:${searchStorage}` / `${productId}:${label}` / `${productId}:${storage}` のエイリアスも索引化する。
 */
export function buildUsedPricesJsonItems(productsCollection, generatedAt = new Date().toISOString()) {
  const items = {};
  const list = Array.isArray(productsCollection) ? productsCollection : Object.values(productsCollection ?? {});

  for (const prod of list) {
    if (!prod?.id) continue;
    const skusList = Array.isArray(prod.skus)
      ? prod.skus
      : Object.entries(prod.skus ?? {}).map(([k, v]) => ({ id: v.skuId || k, ...v }));

    for (const skuObj of skusList) {
      const sid = skuObj.id || skuObj.skuId;
      if (!sid || !skuObj.usedPricing) continue;
      const searchSpec = resolveSkuSearchStorage(skuObj, prod.category);
      const entry = {
        productId: prod.id,
        skuId: sid,
        label: skuObj.label || '',
        storage: skuObj.storage || '',
        caseMaterial: skuObj.caseMaterial || undefined,
        keyword: buildRakutenKeyword(prod.name, searchSpec, '中古', prod.category),
        genreId: getRakutenGenreId(prod.category),
        usedPricing: skuObj.usedPricing,
        offers: skuObj.usedPricing.offers ?? [],
        isEstimated: Boolean(skuObj.usedPricing.isEstimated),
        resaleRate: skuObj.usedPricing.resaleValuePercent ?? 0,
        source: skuObj.usedPricing.isEstimated ? 'mock' : 'api',
        fetchedAt: generatedAt,
      };

      const primaryKey = `${prod.id}:${sid}`;
      items[primaryKey] = entry;

      const aliases = [
        searchSpec ? `${prod.id}:${searchSpec}` : '',
        skuObj.label ? `${prod.id}:${skuObj.label}` : '',
        skuObj.storage && skuObj.storage !== '-' ? `${prod.id}:${skuObj.storage}` : '',
        `${prod.id}:`,
      ].filter(Boolean);

      for (const aliasKey of aliases) {
        if (!items[aliasKey]) {
          items[aliasKey] = entry;
        }
      }
    }
  }
  return items;
}

/**
 * `public/used-prices.json` から製品ID＋SKU ID / バリアント名で安全にエントリを検索する
 */
export function lookupStaticUsedPriceEntry(staticUsed, { productId = '', skuId = '', storage = '', label = '' } = {}) {
  const items = staticUsed?.items;
  if (!items || !productId) return null;

  const candidates = [
    skuId ? `${productId}:${skuId}` : '',
    storage ? `${productId}:${storage}` : '',
    label ? `${productId}:${label}` : '',
    !storage && !skuId ? `${productId}:` : '',
  ].filter(Boolean);

  for (const key of candidates) {
    if (items[key]) return items[key];
  }

  const norm = (v) =>
    String(v ?? '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s+/g, '');
  const prefix = `${productId.toLowerCase()}:`;
  const targetTokens = [skuId, storage, label].map(norm).filter(Boolean);
  for (const [k, val] of Object.entries(items)) {
    if (!k.toLowerCase().startsWith(prefix)) continue;
    const suffix = norm(k.slice(prefix.length));
    if (targetTokens.length === 0 || targetTokens.includes(suffix)) {
      return val;
    }
  }
  return null;
}

function isPrevUsedPricingStillValid(prevSkuCache, product, sku, launchPrice, currentPrice) {
  const up = prevSkuCache?.usedPricing;
  if (!up || up.isEstimated) return false;
  const rOk = up.rakuten?.source === 'api';
  const yOk = up.yahoo?.source === 'api';
  if (!rOk && !yOk) return false;
  const searchSpec = resolveSkuSearchStorage(sku, product.category);
  const { minPrice, maxPrice } = calcPriceBounds({
    launchPrice,
    currentPrice,
    category: product.category,
    releaseDate: product.releaseDate,
    storage: searchSpec,
    productName: product.name,
  });
  if (rOk) {
    if (up.rakuten.price < minPrice || up.rakuten.price > maxPrice) return false;
    if (up.rakuten.itemName && !isValidProductTitle(up.rakuten.itemName, product.name, searchSpec, product.category)) {
      return false;
    }
  }
  if (yOk) {
    if (up.yahoo.price < minPrice || up.yahoo.price > maxPrice) return false;
    if (up.yahoo.itemName && !isValidProductTitle(up.yahoo.itemName, product.name, searchSpec, product.category)) {
      return false;
    }
  }
  return true;
}

export async function runFetchLivePrices(rawArgv = typeof process !== 'undefined' ? process.argv.slice(2) : []) {
  const cliOpts = parseCliFetchOptions(rawArgv);
  if (cliOpts.skipPlaywright && typeof process !== 'undefined') {
    process.env.SKIP_PLAYWRIGHT = '1';
  }
  const waitMs = cliOpts.waitMs;
  const yahooAppId = resolveYahooClientId();
  const proxyUrl = resolveRakutenProxyUrl();
  const moshimo = resolveMoshimoConfig();
  const flag = (name, resolved) =>
    getRuntimeEnv(name) ? `設定済 (${resolved})` : resolved ? `既定値 (${resolved})` : '未設定 (もしも変換なし・元URLのまま)';

  console.log('================================================================');
  console.log('📦 Apple Price Atlas 自動価格収集バッチ (scripts/fetch-live-prices.mjs)');
  console.log('  楽天市場            : APIキー不要の公開検索ページ抽出（楽天公式APIは不使用）');
  console.log(`  RAKUTEN_PROXY_URL   : ${proxyUrl ? '設定済 (中継プロキシ経由)' : '未設定 (直接fetch)'}`);
  console.log(`  YAHOO_CLIENT_ID     : ${yahooAppId ? '設定済' : '未設定 (既存データ/推定フォールバック)'}`);
  console.log(`  MOSHIMO_RAKUTEN_AID : ${flag('MOSHIMO_RAKUTEN_AID', moshimo.rakutenAid)}`);
  console.log(`  MOSHIMO_YAHOO_AID   : ${flag('MOSHIMO_YAHOO_AID', moshimo.yahooAid)}`);
  console.log(`  MOSHIMO_AMAZON_AID  : ${flag('MOSHIMO_AMAZON_AID', moshimo.amazonAid)}`);
  if (cliOpts.categories || cliOpts.ids || cliOpts.since || cliOpts.missingOnly) {
    console.log(
      `  実行フィルタ        : categories=${cliOpts.categories ? [...cliOpts.categories].join(',') : 'ALL'} / ids=${cliOpts.ids ? [...cliOpts.ids].join(',') : 'ALL'} / since=${cliOpts.since || 'ALL'} / missingOnly=${cliOpts.missingOnly}`,
    );
  }
  console.log('================================================================\n');

  resetRakutenScrapeState();
  const { masterProducts, previousCache } = loadMasterBaseline();
  const targetProducts = selectTargetProducts(masterProducts, cliOpts);
  const targetIdSet = new Set(targetProducts.map((p) => p.id));

  const activeCarrierTargets = targetProducts.filter((p) => !p.isDiscontinued);
  const scrapedCarriers = await scrapeAllCarriersWithPlaywright(activeCarrierTargets);

  const rakutenMobileQueryCache = new Map();
  const usedPriceQueryCache = new Map();

  let rakutenMobileHits = 0;
  let usedApiHits = 0;
  let rakutenScrapeHits = 0;
  let yahooApiHits = 0;
  let preservedValidHits = 0;
  const cacheProductsOut = {};

  const allCatalogProducts = [...masterProducts.values()].filter((p) =>
    ALL_CATALOG_CATEGORIES.includes(p.category),
  );

  // 1) まず全製品をベースライン（既存有効キャッシュまたは推定フォールバック）で即座に初期化する
  for (const product of allCatalogProducts) {
    const prevProdCache = previousCache?.products?.[product.id] ?? null;
    const skusOut = {};
    for (const sku of product.skus ?? []) {
      const prevSkuCache =
        prevProdCache?.skus?.[sku.id] ??
        Object.values(prevProdCache?.skus ?? {}).find(
          (cs) =>
            (!sku.caseMaterial || cs.caseMaterial === sku.caseMaterial) &&
            ((sku.storage && cs.storage === sku.storage && (cs.connectivity === sku.connectivity || sku.connectivity === '-')) ||
              (cs.label && cs.label === sku.label)),
        ) ??
        null;
      const launchPrice =
        sku.priceHistory?.[0]?.appleStorePrice ?? sku.carriers?.apple?.launchPrice ?? 98800;
      const currentPrice =
        sku.priceHistory?.at(-1)?.appleStorePrice ?? sku.carriers?.apple?.currentPrice ?? launchPrice;
      const storageTerm = resolveSkuSearchStorage(sku, product.category);
      const carriers = buildFallbackCarrierPrices(product, sku, prevSkuCache);
      const prevValid = isPrevUsedPricingStillValid(prevSkuCache, product, sku, launchPrice, currentPrice);
      let usedPricing;
      if (prevValid) {
        usedPricing = structuredClone(prevSkuCache.usedPricing);
        if (!targetIdSet.has(product.id)) preservedValidHits++;
      } else {
        const fallbackOffers = estimatePlatformOffers({
          productName: product.name,
          storage: storageTerm,
          category: product.category,
          launchPrice,
          releaseDate: product.releaseDate,
        });
        usedPricing = buildUsedPricingObject({
          rakutenOffer: fallbackOffers.rakutenOffer,
          yahooOffer: fallbackOffers.yahooOffer,
          unusedOffer: fallbackOffers.unusedOffer,
          launchPrice,
        });
      }
      skusOut[sku.id] = {
        skuId: sku.id,
        label: sku.label,
        storage: sku.storage ?? '',
        connectivity: sku.connectivity ?? '-',
        ...(sku.caseMaterial ? { caseMaterial: sku.caseMaterial } : {}),
        ...(sku.glassType ? { glassType: sku.glassType } : {}),
        ...(typeof sku.packCount === 'number' ? { packCount: sku.packCount } : {}),
        carriers,
        usedPricing,
      };
    }
    cacheProductsOut[product.id] = {
      id: product.id,
      name: product.name,
      category: product.category,
      releaseDate: product.releaseDate,
      skus: skusOut,
    };
  }

  const writeCacheSnapshot = () => {
    const anyRealRakuten = Object.values(cacheProductsOut).some((p) =>
      Object.values(p.skus ?? {}).some((s) => s.usedPricing?.rakuten?.source === 'api'),
    );
    const anyRealYahoo = Object.values(cacheProductsOut).some((p) =>
      Object.values(p.skus ?? {}).some((s) => s.usedPricing?.yahoo?.source === 'api'),
    );
    const snap = {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      sources: {
        rakutenMobileScrape: rakutenMobileHits > 0 ? 'scraped' : previousCache?.sources?.rakutenMobileScrape || 'fallback',
        carrierScraping: {
          docomo: scrapedCarriers.docomo.size > 0 ? 'scraped' : 'fallback',
          au: scrapedCarriers.au.size > 0 ? 'scraped' : 'fallback',
          softbank: scrapedCarriers.softbank.size > 0 ? 'scraped' : 'fallback',
        },
        usedPricesApi: {
          rakuten: rakutenScrapeHits > 0 || anyRealRakuten ? 'scraped' : 'fallback',
          yahoo: (yahooAppId && yahooApiHits > 0) || anyRealYahoo ? 'api' : 'fallback',
        },
      },
      products: cacheProductsOut,
    };
    mkdirSync('data/cache', { recursive: true });
    writeFileSync(LIVE_CACHE_PATH, JSON.stringify(snap, null, 2));
    return snap;
  };

  // 2) 対象製品を concurrency 並列ワーカー＋スタッガード待機で収集
  let completedTargets = 0;
  let nextIdx = 0;
  const concurrency = Math.max(1, Math.min(8, cliOpts.concurrency || 3));

  const processOneTargetProduct = async (product) => {
    const prevProdCache = previousCache?.products?.[product.id] ?? null;
    const skusOut = {};

    for (const sku of product.skus ?? []) {
      const prevSkuCache =
        prevProdCache?.skus?.[sku.id] ??
        Object.values(prevProdCache?.skus ?? {}).find(
          (cs) =>
            (!sku.caseMaterial || cs.caseMaterial === sku.caseMaterial) &&
            ((sku.storage && cs.storage === sku.storage && (cs.connectivity === sku.connectivity || sku.connectivity === '-')) ||
              (cs.label && cs.label === sku.label)),
        ) ??
        null;

      const launchPrice =
        sku.priceHistory?.[0]?.appleStorePrice ?? sku.carriers?.apple?.launchPrice ?? 98800;
      const currentPrice =
        sku.priceHistory?.at(-1)?.appleStorePrice ?? sku.carriers?.apple?.currentPrice ?? launchPrice;
      const storageTerm = resolveSkuSearchStorage(sku, product.category);

      const carriers = buildFallbackCarrierPrices(product, sku, prevSkuCache);
      for (const cid of ['docomo', 'au', 'softbank']) {
        const liveScraped = scrapedCarriers[cid]?.get(`${product.id}:${sku.id}`);
        if (liveScraped && carriers[cid]) {
          carriers[cid] = mergeLiveCarrierPrice(carriers[cid], liveScraped, cid, product.category);
        }
      }

      const isDefaultWatchMat =
        product.category !== 'Apple Watch' ||
        !sku.caseMaterial ||
        sku.caseMaterial === 'アルミニウム' ||
        (/^Apple Watch Ultra/i.test(product.name) && sku.caseMaterial === 'チタニウム');
      const isCurrentlyOnSale = !product.isDiscontinued && !sku.isDiscontinued;
      const isRakutenEligible =
        isCurrentlyOnSale &&
        sku.carrierPricing !== null &&
        isDefaultWatchMat &&
        (product.category === 'iPhone' ||
          product.category === 'AirPods' ||
          (product.category === 'Apple Watch' && /Cellular/i.test(sku.connectivity || '')));

      if (!isRakutenScrapeDisabled() && isRakutenEligible && !cliOpts.missingOnly && !cliOpts.skipRakutenMobile) {
        const rmKey = `${product.name}|${storageTerm}|${sku.connectivity || '-'}`;
        let rmLive = null;
        if (rakutenMobileQueryCache.has(rmKey)) {
          rmLive = rakutenMobileQueryCache.get(rmKey);
        } else {
          try {
            rmLive = await fetchRakutenMobileOfficialPrice({
              productName: product.name,
              storage: storageTerm,
              connectivity: sku.connectivity,
              category: product.category,
              launchPrice: currentPrice || launchPrice,
              proxyUrl,
            });
            if (rmLive) rakutenMobileHits++;
          } catch (err) {
            console.warn(`[warn] 楽天モバイル公式 楽天市場店 抽出 (${product.name} ${storageTerm}): ${err.message}`);
          }
          rakutenMobileQueryCache.set(rmKey, rmLive);
          if (!isRakutenScrapeDisabled() && waitMs > 0) await sleep(waitMs);
        }
        if (rmLive) {
          carriers.rakuten = mergeLiveCarrierPrice(carriers.rakuten, rmLive, 'rakuten', product.category);
        }
      }

      const prevValid = isPrevUsedPricingStillValid(prevSkuCache, product, sku, launchPrice, currentPrice);
      const shouldFetchUsed = !(cliOpts.missingOnly && prevValid);
      const usedKey = `${product.id}|${storageTerm || sku.id}|${product.category}`;
      let usedPricing = null;

      if (!shouldFetchUsed) {
        usedPricing = structuredClone(prevSkuCache.usedPricing);
        preservedValidHits++;
      } else if (usedPriceQueryCache.has(usedKey)) {
        usedPricing = structuredClone(usedPriceQueryCache.get(usedKey));
        if (!usedPricing.isEstimated) usedApiHits++;
      } else {
        const fallbackOffers = estimatePlatformOffers({
          productName: product.name,
          storage: storageTerm,
          category: product.category,
          launchPrice,
          releaseDate: product.releaseDate,
        });

        const prevRakuten =
          prevValid && prevSkuCache?.usedPricing?.rakuten?.source === 'api'
            ? prevSkuCache.usedPricing.rakuten
            : fallbackOffers.rakutenOffer;
        const prevYahoo =
          prevValid && prevSkuCache?.usedPricing?.yahoo?.source === 'api'
            ? prevSkuCache.usedPricing.yahoo
            : fallbackOffers.yahooOffer;
        const prevUnused =
          prevValid && prevSkuCache?.usedPricing?.unused?.source === 'api'
            ? prevSkuCache.usedPricing.unused
            : fallbackOffers.unusedOffer;

        let rakutenOffer = null;
        let yahooOffer = null;
        let unusedOffer = null;

        if (!isRakutenScrapeDisabled()) {
          let usedRawCount = 0;
          let netReqs = 0;
          try {
            const usedRes = await searchRakutenMarketOffers({
              productName: product.name,
              storage: storageTerm,
              category: product.category,
              launchPrice,
              currentPrice,
              releaseDate: product.releaseDate,
              condition: '中古',
              proxyUrl,
              useUrlCache: true,
            });
            rakutenOffer = usedRes.offer;
            usedRawCount = usedRes.rawCount;
            netReqs = usedRes.networkRequests;
          } catch (err) {
            console.warn(`[warn] 楽天市場 抽出 中古 (${product.name} ${storageTerm}): ${err.message}`);
          }
          if (rakutenOffer) rakutenScrapeHits++;
          if (!isRakutenScrapeDisabled() && netReqs > 0 && waitMs > 0) await sleep(waitMs);

          if (!isRakutenScrapeDisabled() && !cliOpts.skipUnused && usedRawCount > 0 && isCurrentlyOnSale) {
            try {
              const unusedRes = await searchRakutenMarketOffers({
                productName: product.name,
                storage: storageTerm,
                category: product.category,
                launchPrice,
                currentPrice,
                releaseDate: product.releaseDate,
                condition: '未使用',
                proxyUrl,
                useUrlCache: true,
              });
              unusedOffer = unusedRes.offer;
              if (!isRakutenScrapeDisabled() && unusedRes.networkRequests > 0 && waitMs > 0) await sleep(waitMs);
            } catch {
              /* ignore */
            }
          }
        }

        if (yahooAppId) {
          try {
            yahooOffer = await fetchFromYahooApi({
              productName: product.name,
              storage: storageTerm,
              category: product.category,
              launchPrice,
              currentPrice,
              releaseDate: product.releaseDate,
              yahooAppId,
            });
          } catch (err) {
            console.warn(`[warn] Yahoo! API 中古 (${product.name} ${storageTerm}): ${err.message}`);
          }
          if (yahooOffer) yahooApiHits++;
          if (waitMs > 0) await sleep(waitMs);
        }

        if (rakutenOffer?.source === 'api' || yahooOffer?.source === 'api') {
          usedApiHits++;
        }

        usedPricing = buildUsedPricingObject({
          rakutenOffer: rakutenOffer ?? prevRakuten,
          yahooOffer: yahooOffer ?? prevYahoo,
          unusedOffer: unusedOffer ?? prevUnused,
          launchPrice,
        });

        usedPriceQueryCache.set(usedKey, usedPricing);
      }

      if (usedPricing) {
        if (usedPricing.rakuten?.url) {
          usedPricing.rakuten.url = toMallAffiliateUrl(usedPricing.rakuten.url, 'rakuten');
        }
        if (usedPricing.yahoo?.url) {
          usedPricing.yahoo.url = toMallAffiliateUrl(usedPricing.yahoo.url, 'yahoo');
        }
        if (usedPricing.unused?.url) {
          usedPricing.unused.url = toMallAffiliateUrl(usedPricing.unused.url, 'rakuten');
        }
        if (Array.isArray(usedPricing.offers)) {
          usedPricing.offers = usedPricing.offers.slice(0, 15).map((offer) => ({
            ...offer,
            url: toMallAffiliateUrl(offer.url, offer.platform === 'yahoo' ? 'yahoo' : 'rakuten'),
          }));
        }
        usedPricing.resaleValuePercent =
          launchPrice > 0 && usedPricing.lowestPrice > 0
            ? Math.round((usedPricing.lowestPrice / launchPrice) * 100)
            : usedPricing.resaleValuePercent;
      }

      skusOut[sku.id] = {
        skuId: sku.id,
        label: sku.label,
        storage: sku.storage ?? '',
        connectivity: sku.connectivity ?? '-',
        ...(sku.caseMaterial ? { caseMaterial: sku.caseMaterial } : {}),
        ...(sku.glassType ? { glassType: sku.glassType } : {}),
        ...(typeof sku.packCount === 'number' ? { packCount: sku.packCount } : {}),
        carriers,
        usedPricing,
      };
    }

    cacheProductsOut[product.id] = {
      id: product.id,
      name: product.name,
      category: product.category,
      releaseDate: product.releaseDate,
      skus: skusOut,
    };

    completedTargets++;
    const realSkusCount = Object.values(skusOut).filter((s) => !s.usedPricing?.isEstimated).length;
    if (completedTargets % 5 === 0 || completedTargets === targetProducts.length || realSkusCount > 0) {
      console.log(
        `[${completedTargets}/${targetProducts.length}] ${product.category} | ${product.name} -> 実在庫ヒット ${realSkusCount}/${Object.keys(skusOut).length} SKU (累計実取得: ${usedApiHits})`,
      );
    }
    if (completedTargets % 15 === 0) {
      writeCacheSnapshot();
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, targetProducts.length)) }, async (_, wIdx) => {
    if (wIdx > 0 && waitMs > 0) await sleep(wIdx * 200);
    while (nextIdx < targetProducts.length) {
      const idx = nextIdx++;
      await processOneTargetProduct(targetProducts[idx]);
    }
  });

  await Promise.all(workers);

  const output = writeCacheSnapshot();

  // public/used-prices.json も全製品×全SKUの統一キー構造で同期保存
  try {
    const usedPricesPath = 'public/used-prices.json';
    const items = buildUsedPricesJsonItems(cacheProductsOut, output.updatedAt);
    mkdirSync('public', { recursive: true });
    writeFileSync(usedPricesPath, JSON.stringify({ generatedAt: output.updatedAt, items }, null, 2));
  } catch (err) {
    console.warn(`[warn] public/used-prices.json の同期保存に失敗: ${err.message}`);
  }

  console.log(`\n✅ ${LIVE_CACHE_PATH} を更新しました。`);
  console.log(
    `   総キャッシュ機種: ${Object.keys(cacheProductsOut).length}機種 (今回対象: ${targetProducts.length}機種) / 楽天モバイル実取得: ${rakutenMobileHits}件 / キャリアスクレイピング: docomo=${scrapedCarriers.docomo.size}, au=${scrapedCarriers.au.size}, softbank=${scrapedCarriers.softbank.size} / 中古新規実取得: ${usedApiHits}件 (楽天抽出=${rakutenScrapeHits}, Yahoo!API=${yahooApiHits}, 既存有効維持=${preservedValidHits})`,
  );

  return output;
}

if (typeof process !== 'undefined' && process.argv?.[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runFetchLivePrices().catch((err) => {
    console.error('[error] scripts/fetch-live-prices.mjs failed:', err);
    process.exitCode = 1;
  });
}


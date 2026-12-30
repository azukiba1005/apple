/**
 * Apple Price Atlas: フロントエンド (src/App.tsx) ＆ バックエンド (MCP / REST API) 共通
 * 性能スコア算出・SKU実効スペック解決・終売判定ユーティリティ
 *
 * Web Standard / Pure ESM（外部依存ゼロ・Node 22+ / Cloudflare Workers / Browser 共通動作）
 */

export const CARRIER_STORE_URLS = Object.freeze({
  apple: 'https://www.apple.com/jp/shop/goto/buy_iphone',
  docomo: 'https://onlineshop.smt.docomo.ne.jp/',
  au: 'https://www.au.com/online-shop/',
  softbank: 'https://www.softbank.jp/online-shop/',
  rakuten: 'https://network.mobile.rakuten.co.jp/product/iphone/',
});

export const CARRIER_LABELS = Object.freeze({
  apple: 'Apple Store',
  docomo: 'ドコモ',
  au: 'au',
  softbank: 'ソフトバンク',
  rakuten: '楽天モバイル',
});

export function appleStoreUrlForCategory(cat) {
  switch (cat) {
    case 'iPad':
      return 'https://www.apple.com/jp/shop/goto/buy_ipad';
    case 'Mac':
      return 'https://www.apple.com/jp/shop/goto/buy_mac';
    case 'Apple Watch':
      return 'https://www.apple.com/jp/shop/goto/buy_watch';
    case 'Vision':
      return 'https://www.apple.com/jp/apple-vision-pro/';
    case 'AirPods':
      return 'https://www.apple.com/jp/airpods/';
    case 'TV & Home':
      return 'https://www.apple.com/jp/tv-home/';
    case 'アクセサリ':
      return 'https://www.apple.com/jp/shop/accessories/all';
    default:
      return 'https://www.apple.com/jp/shop/goto/buy_iphone';
  }
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

export function skuRamRank(label = '', storage = '', specOverrides) {
  const m = `${label} ${storage}`.match(/(\d+(?:\.\d+)?)\s*(TB|GB|MB)\s*[/／]/i);
  if (m) {
    const mult = { TB: 1024, GB: 1, MB: 1 / 1024 };
    return parseFloat(m[1]) * (mult[m[2].toUpperCase()] ?? 1);
  }
  const ov = specOverrides?.ram ? String(specOverrides.ram).match(/(\d+(?:\.\d+)?)\s*(TB|GB|MB)/i) : null;
  if (ov) {
    const mult = { TB: 1024, GB: 1, MB: 1 / 1024 };
    return parseFloat(ov[1]) * (mult[ov[2].toUpperCase()] ?? 1);
  }
  return 0;
}

export function skuStorRank(label = '', storage = '') {
  const mult = { TB: 1e6, GB: 1e3, MB: 1 };
  const slashMatch = `${storage} ${label}`.match(/\d+(?:\.\d+)?\s*(?:TB|GB|MB)\s*[/／]\s*([\d.]+)\s*(TB|GB|MB)/i);
  if (slashMatch) {
    return parseFloat(slashMatch[1]) * (mult[slashMatch[2].toUpperCase()] ?? 1);
  }
  const primary = storage && storage !== '-' ? storage : label;
  const primaryMatches = [...String(primary).matchAll(/([\d.]+)\s*(TB|GB|MB)/gi)];
  if (primaryMatches.length) {
    const first = primaryMatches[0];
    return parseFloat(first[1]) * (mult[first[2].toUpperCase()] ?? 1);
  }
  const s = `${storage} ${label}`;
  const matches = [...s.matchAll(/([\d.]+)\s*(TB|GB|MB)/gi)];
  if (!matches.length) return 0;
  const last = matches[matches.length - 1];
  return parseFloat(last[1]) * (mult[last[2].toUpperCase()] ?? 1);
}

/**
 * スペック値の差分判定用正規化:
 * - 全角/半角 (NFKC)、大文字/小文字、空白・改行、波ダッシュ・ハイフン表記ゆれを吸収
 * - null / undefined / "-" / "—" / "不明" / "非公開" / "データなし" 等はすべて空文字 "" に正規化
 */
export function normalizeSpecForCompare(raw) {
  if (raw == null) return '';
  const text = (Array.isArray(raw) ? raw.join('/') : String(raw))
    .normalize('NFKC')
    .trim()
    .toLowerCase();
  if (!text) return '';
  const compact = text
    .replace(/[\s\u3000]+/g, '')
    .replace(/[〜～~]/g, '~')
    .replace(/[－−–—―ｰ]/g, '-');
  if (
    !compact ||
    compact === '-' ||
    compact === '--' ||
    compact === '不明' ||
    compact === '非公開' ||
    compact === 'データなし' ||
    compact === 'なし' ||
    compact === 'unknown' ||
    compact === 'undisclosed' ||
    compact === 'nodata' ||
    compact === 'n/a' ||
    compact === 'none' ||
    compact === 'null' ||
    compact === 'undefined'
  ) {
    return '';
  }
  return compact;
}

/**
 * 選択中のSKUで有効な単一スペック値を取得（specOverrides → SKU専用属性 → 本体共通 specs の順）
 */
export function resolveEffectiveSkuSpec(p, sku, key, fallbacks = []) {
  const specs = p?.specs ?? {};
  const keys = [key, ...fallbacks];
  if (sku?.specOverrides) {
    for (const k of keys) {
      const ov = sku.specOverrides[k];
      if (ov != null && (Array.isArray(ov) ? ov.length > 0 : String(ov).trim() !== '' && String(ov).trim() !== '—')) {
        return ov;
      }
    }
  }
  if (key === 'partNumbers') {
    if (sku?.partNumbers && sku.partNumbers.length > 0) return sku.partNumbers.join(', ');
    if ((p?.skus?.length ?? 0) > 1) return undefined;
  }
  if (key === 'material' && sku?.caseMaterial) return sku.caseMaterial;
  if (key === 'frontGlass' && sku?.frontGlass) return sku.frontGlass;
  if (key === 'weight' && sku?.weight) return sku.weight;
  for (const k of keys) {
    const v = specs[k];
    if (v != null && (Array.isArray(v) ? v.length > 0 : String(v).trim() !== '' && String(v).trim() !== '—')) {
      return v;
    }
  }
  return undefined;
}

export function getSkuDiscontinuedInfo(p, s) {
  const ph = s?.priceHistory ?? [];
  const lastPt = ph.length ? ph[ph.length - 1] : undefined;
  if (lastPt && /販売終了|終売|\bdiscontinued\b/i.test(String(lastPt.event ?? ''))) {
    return { isDiscontinued: true, discontinuedDate: lastPt.date };
  }
  if (s?.isDiscontinued === true) {
    return { isDiscontinued: true, discontinuedDate: s.discontinuedDate ?? p?.discontinuedDate };
  }
  const specDisc =
    typeof p?.specs?.discontinued === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.specs.discontinued)
      ? p.specs.discontinued
      : undefined;
  if (specDisc || p?.isDiscontinued === true) {
    return { isDiscontinued: true, discontinuedDate: specDisc ?? p?.discontinuedDate ?? lastPt?.date };
  }

  const rel = String(p?.releaseDate ?? '');
  const relYear = parseInt(rel.slice(0, 4), 10) || 2020;
  const name = String(p?.name ?? '');

  // Pro / Pro Max シリーズ (iPhone): 次世代モデル発売時点(約1年後)でApple Store直販は販売終了
  if (p?.category === 'iPhone' && (/\bPro(\s+Max)?\b/i.test(name) || /^iPhone\s+(X|XS|XS Max)$/i.test(name))) {
    if (rel < '2026-01-01') {
      return { isDiscontinued: true, discontinuedDate: `${relYear + 1}-09-10` };
    }
  }

  // 無印 / Plus / mini / SE / e (iPhone): iPhone 15以前、mini / SE / 16 Plus / 16e 等は終売
  if (p?.category === 'iPhone') {
    if (
      rel < '2024-09-01' ||
      /\b(mini|SE)\b/i.test(name) ||
      /^iPhone 16 (Plus|Pro|Pro Max)$/i.test(name) ||
      /^iPhone 16e$/i.test(name)
    ) {
      return { isDiscontinued: true, discontinuedDate: `${Math.min(2026, relYear + 2)}-09-10` };
    }
  }

  // iPad / Mac / Apple Watch / AirPods: 後継世代が出た旧世代 (2024年以前のモデル) は終売
  if (!['iPhone', 'TV & Home', 'アクセサリ', 'Vision'].includes(p?.category) && rel < '2025-01-01') {
    return { isDiscontinued: true, discontinuedDate: `${Math.min(2026, relYear + 2)}-09-01` };
  }

  return { isDiscontinued: false };
}

export function isProductDiscontinued(p, sku) {
  return getSkuDiscontinuedInfo(p, sku).isDiscontinued;
}

/**
 * スペック性能スコア (performanceScore) 算出ロジック
 * 1. SoC（チップ）世代スコア（最重要）
 * 2. 発売年ボーナス ((releaseYear - 2015) * 2)
 * 3. RAM容量ボーナス (16GB以上: +15, 12GB: +12, 8GB: +10, 6GB: +6, 4GB: +3)
 * 4. Pro / Ultra / Max モデル補正 (+5)
 * 5. ストレージ容量ボーナス (同一予算内で大容量SKUを上位に)
 */
export function computePerformanceScore(p, sku) {
  const socRaw = String(resolveEffectiveSkuSpec(p, sku, 'soc') ?? '').normalize('NFKC');
  const cpuRaw = String(resolveEffectiveSkuSpec(p, sku, 'cpu') ?? '').normalize('NFKC');
  const nameRaw = String(p?.name ?? '').normalize('NFKC');
  const combined = `${socRaw} ${cpuRaw} ${nameRaw}`;

  let socScore = 40;
  // Mシリーズ判定（Core m3/m5/m7 との誤判定を防ぐため Apple Silicon 系または大文字 M を優先）
  if (!cpuRaw && /\bM6\b/.test(combined)) socScore = 102;
  else if (!cpuRaw && /\bM5\s*(Ultra|Max)\b/i.test(combined)) socScore = 104;
  else if (!cpuRaw && /\bM5\s*Pro\b/i.test(combined)) socScore = 99;
  else if (!cpuRaw && /\bM5\b/.test(combined)) socScore = 94;
  else if (!cpuRaw && /\bM4\s*(Ultra|Max)\b/i.test(combined)) socScore = 100;
  else if (!cpuRaw && /\bM4\s*Pro\b/i.test(combined)) socScore = 95;
  else if (!cpuRaw && /\bM4\b/.test(combined)) socScore = 90;
  else if (!cpuRaw && /\bM3\s*(Ultra|Max|Pro)\b/i.test(combined)) socScore = 88;
  else if (!cpuRaw && /\bM3\b/.test(combined)) socScore = 82;
  else if (!cpuRaw && /\bM2\s*(Ultra|Max|Pro)\b/i.test(combined)) socScore = 79;
  else if (!cpuRaw && /\bM2\b/.test(combined)) socScore = 75;
  else if (!cpuRaw && /\bM1\s*(Ultra|Max|Pro)\b/i.test(combined)) socScore = 72;
  else if (!cpuRaw && /\bM1\b/.test(combined)) socScore = 68;
  // Aシリーズ判定
  else if (/\bA20\s*Pro\b/i.test(combined)) socScore = 98;
  else if (/\bA20\b/i.test(combined)) socScore = 93;
  else if (/\bA19\s*Pro\b/i.test(combined)) socScore = 94;
  else if (/\bA19\b/i.test(combined)) socScore = 89;
  else if (/\bA18\s*Pro\b/i.test(combined)) socScore = 90;
  else if (/\bA18\b/i.test(combined)) socScore = 85;
  else if (/\bA17\s*Pro\b/i.test(combined)) socScore = 82;
  else if (/\bA16\b/i.test(combined)) socScore = 76;
  else if (/\bA15\b/i.test(combined)) socScore = 70;
  else if (/\bA14\b/i.test(combined)) socScore = 62;
  else if (/\bA13\b/i.test(combined)) socScore = 55;
  else if (/\bA12[XZ]\b/i.test(combined)) socScore = 50;
  else if (/\bA12\b/i.test(combined)) socScore = 46;
  // Sシリーズ (Watch) / Hシリーズ (AirPods)
  else if (/\bS(11|10|9)\b/i.test(combined)) socScore = 80;
  else if (/\bS(8|7|6)\b/i.test(combined)) socScore = 65;
  else if (/\bS(5|4|3)\b/i.test(combined)) socScore = 48;
  else if (/\bH2\b/i.test(combined)) socScore = 78;
  else if (/\bH1\b/i.test(combined)) socScore = 62;
  // Intel / PowerPC プロセッサ判定
  else if (/\bXeon\s*W-3/i.test(cpuRaw)) socScore = 52;
  else if (/\bXeon\b/i.test(cpuRaw)) socScore = 45;
  else if (/\bCore\s*i9\b/i.test(cpuRaw)) socScore = 46;
  else if (/\bCore\s*i7\b/i.test(cpuRaw)) socScore = 38;
  else if (/\bCore\s*i5\b/i.test(cpuRaw)) socScore = 34;
  else if (/\bCore\s*i3\b/i.test(cpuRaw)) socScore = 28;
  else if (/\bCore\s*m[357]?\b/i.test(cpuRaw)) socScore = 26;
  else if (/\bCore\s*2\s*Duo\b/i.test(cpuRaw)) socScore = 20;
  else if (/\b(?:Core\s*(?:Duo|Solo)|Pentium|PowerPC)\b/i.test(cpuRaw)) socScore = 15;

  const releaseYear = parseInt(String(p?.releaseDate ?? '').slice(0, 4), 10) || 2020;
  const yearBonus = Math.max(0, (releaseYear - 2015) * 2);
  const remainingSupportYears = Math.max(1, releaseYear + 7 - 2026);

  // RAM容量の抽出 (SKU specOverrides.ram、SKUラベル "16GB/512GB" または specs.ram "8GB")
  const skuRam = skuRamRank(sku?.label ?? '', sku?.storage ?? '', sku?.specOverrides);
  const effRam = String(resolveEffectiveSkuSpec(p, sku, 'ram') ?? '');
  const specRamMatch = effRam.match(/(\d+(?:\.\d+)?)\s*(TB|GB|MB)/i);
  const specRamGb = specRamMatch
    ? parseFloat(specRamMatch[1]) *
      (specRamMatch[2].toUpperCase() === 'TB' ? 1024 : specRamMatch[2].toUpperCase() === 'MB' ? 1 / 1024 : 1)
    : 0;
  const ramGb = skuRam > 0 ? skuRam : specRamGb;
  const ramBonus = ramGb >= 16 ? 15 : ramGb >= 12 ? 12 : ramGb >= 8 ? 10 : ramGb >= 6 ? 6 : ramGb >= 4 ? 3 : 0;

  // Pro / Ultra / Max モデル補正 (120Hz ProMotionや上位カメラ搭載)
  const isProTier =
    /\b(Pro|Ultra|Max|Studio)\b/i.test(nameRaw) ||
    /120Hz|ProMotion/i.test(String(p?.specs?.display ?? p?.specs?.refreshRate ?? ''));
  const proBonus = isProTier ? 5 : 0;

  // ストレージ容量ボーナス
  const storRank = skuStorRank(sku?.label ?? '', sku?.storage ?? '');
  const storageBonus =
    storRank >= 2e6
      ? 6
      : storRank >= 1e6
        ? 5
        : storRank >= 512e3
          ? 4
          : storRank >= 256e3
            ? 2.5
            : storRank >= 128e3
              ? 1.5
              : storRank >= 64e3
                ? 0.5
                : 0;

  const total = round1(socScore + yearBonus + ramBonus + proBonus + storageBonus);
  const socLabel = socRaw
    ? socRaw.split(' (')[0].trim()
    : cpuRaw
      ? cpuRaw.split(/\s*[/／]/)[0].split(' (')[0].trim()
      : '専用チップ';

  return {
    total,
    socScore,
    yearBonus,
    ramBonus,
    proBonus,
    storageBonus,
    socLabel,
    ramGb,
    releaseYear,
    remainingSupportYears,
  };
}

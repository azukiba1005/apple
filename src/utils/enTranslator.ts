/**
 * Apple Price Atlas: 完全英語ローカライズ変換エンジン
 *
 * カタログ全400モデル超の製品名・世代名・SKUラベル・価格改定イベント・全61項目スペック値・
 * 認定整備済品タイトル・セール/学割キャンペーン文言を自然な英語へ変換する。
 */

export function ordinalEn(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function normalizeJaPunctuationToEn(input: string): string {
  return input
    .replace(/（/g, ' (')
    .replace(/）/g, ') ')
    .replace(/［/g, ' [')
    .replace(/］/g, '] ')
    .replace(/「/g, '"')
    .replace(/」/g, '"')
    .replace(/『/g, '"')
    .replace(/』/g, '"')
    .replace(/、/g, ', ')
    .replace(/。/g, '. ')
    .replace(/・/g, ' · ')
    .replace(/〜/g, '–')
    .replace(/～/g, '–')
    .replace(/／/g, ' / ')
    .replace(/：/g, ': ')
    .replace(/＋/g, ' + ')
    .replace(/\s+\)/g, ')')
    .replace(/\(\s+/g, '(')
    .replace(/\s+,/g, ',')
    .replace(/\s+\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * キャンペーン・セール・アーカイブ関連の定型テキスト完全英訳辞書
 */
const CAMPAIGN_EXACT_EN: Record<string, string> = {
  'Appleの初売り 2027': 'Apple Japan New Year Sale 2027',
  '初売り 2027': 'New Year Sale 2027',
  '「だるま」デザイン限定 AirTag': 'Limited-Edition Daruma AirTag',
  '先着115,000名限定（在庫がなくなり次第終了・Apple Storeアプリ経由購入は対象外となる条件に注意）':
    'First 115,000 eligible customers while supplies last (purchases via the Apple Store app are excluded)',
  'Hermèsモデル含む': 'Includes Hermès models',
  '一部限定エディション除く': 'Excludes select limited editions',
  'アクセサリ': 'Accessories',
  'Beats / オーディオ': 'Beats / Audio',
  '次回以降使える Apple Gift Card 12,000円分還元': '¥12,000 Apple Gift Card for future purchases',
  '次回以降使える Apple Gift Card 8,000円分還元': '¥8,000 Apple Gift Card for future purchases',
  '次回以降使える Apple Gift Card 4,000円分還元': '¥4,000 Apple Gift Card for future purchases',
  'iPad Pro / iPad Air 用 Magic Keyboard': 'Magic Keyboard for iPad Pro / iPad Air',
  'iPadアクセサリ': 'iPad Accessories',
  '最新Proシリーズは初売り還元・だるまAirTagともに対象外。キャリア2年返却やEC未使用品との比較がおすすめ。':
    'Latest Pro models are excluded from both New Year Gift Cards and the Daruma AirTag. Compare 2-year carrier return programs or unused market listings instead.',
  '最新Pro Maxは初売り対象外。キャリア返却プログラム・下取り追い金比較がおすすめ。':
    'Latest Pro Max is excluded from the New Year Sale. Compare carrier return programs and trade-in upgrade costs.',
  '最新フラッグシップ（iPhone Duo）は初売り対象外。':
    'Latest flagship (iPhone Duo) is excluded from the New Year Sale.',
  'MacBook Neoは初売り対象外（MacBook Air M5 / MacBook Pro M6・M5系は対象）。':
    'MacBook Neo is excluded from the New Year Sale (MacBook Air M5 and MacBook Pro M6/M5 models are eligible — MacBook Neo is eligible for year-round Education pricing).',
  'Mac Studio（M5 Max）は初売り対象外。認定整備済品の在庫状況もあわせて確認がおすすめ。':
    'Mac Studio (M5 Max) is excluded from the New Year Sale. Check Apple Certified Refurbished stock for discounts.',
  'Mac Studio（M5 Ultra）は初売り対象外。':
    'Mac Studio (M5 Ultra) is excluded from the New Year Sale.',
  '純正ディスプレイ製品は初売り対象外。認定整備済品・中古相場との比較がおすすめ。':
    'Apple displays are excluded from the New Year Sale. Compare Certified Refurbished stock or Education Store pricing.',
  'Studio Display XDRは初売り対象外。':
    'Studio Display XDR is excluded from the New Year Sale.',
  '無印 iPad (A16) は初売り対象外（iPad Air M4 / iPad mini A20 Pro / iPad Pro M5 は対象）。':
    'Standard iPad (A16) is excluded from the New Year Sale (iPad Air M4, iPad mini A20 Pro, and iPad Pro M5 are eligible).',
  'Apple Vision Pro は初売り対象外。':
    'Apple Vision Pro is excluded from the New Year Sale.',
  'Apple TV 4K は初売り対象外（HomePod 第2世代・HomePod mini 2 は対象）。':
    'Apple TV 4K is excluded from the New Year Sale (HomePod 2nd gen and HomePod mini 2 are eligible).',
  'Apple HomeView は初売り対象外。':
    'Apple HomeView is excluded from the New Year Sale.',
  'AirTag単体購入は初売り還元対象外（対象iPhone 4モデル購入時の先着特典AirTagのみ）。':
    'Standalone AirTag purchases are excluded (limited Daruma AirTag is gifted only with eligible iPhone purchases).',
  'その場の値引きではなく次回以降使えるギフトカード還元':
    'Apple Gift Card reward for future purchases — not an instant checkout discount',
  '購入時の決済額はApple Store現行定価のままとなり、製品発送後に次回以降のApple製品・アクセサリ・App Store等で使える Apple Gift Card が還元されます（実質目安額 ＝ 直販定価 − 還元額）。':
    'You pay the standard Apple Store retail price at checkout and receive an Apple Gift Card after shipment for future Apple hardware, accessories, or App Store purchases (Effective price = Retail price − Gift Card value).',
  '学割ストア・Apple認定整備済品とは併用不可':
    'Cannot be combined with Education Store pricing or Certified Refurbished items',
  '学生・教職員向けストア割引や Apple認定整備済製品には初売りギフトカード還元は適用されません。整備済品に在庫がある機種は直接価格差を比較するのがおすすめです。':
    'New Year Sale Gift Cards do not apply to Apple Education Store purchases or Apple Certified Refurbished items. Compare effective prices directly when refurbished stock is available.',
  '楽天リーベイツ併用は 1/1 23:59 までの事前エントリー＆Webブラウザ購入が必須':
    'Rakuten Rebates stacking requires pre-entry by Jan 1 23:59 JST & web browser checkout',
  '楽天リーベイツ経由のポイント還元を上乗せする場合は、2027年1月1日（金）23:59までの事前エントリーが必須です。また Apple Storeアプリで決済するとポイント対象外になるため、必ずWebブラウザから購入してください。':
    'To stack Rakuten Rebates points, register before Jan 1, 2027 23:59 JST and complete checkout in a web browser (Apple Store app checkouts are ineligible for Rebates tracking).',
  '新学期を始めよう 2026（学割キャンペーン）': 'Back to School 2026 (Education Campaign)',
  '新学期学割 2026': 'Back to School 2026',
  '新学期学割 2026（アーカイブ）': 'Back to School 2026 (Archive)',
  '大学生・高専生・専門学生、春からの進学決定者（新入生）とその保護者、小・中・高・大学・専門学校の教職員・PTA役員が対象（UNiDAYS認証または店頭学生証提示）':
    'Eligible for university, technical college, and vocational students, newly accepted incoming students (and parents purchasing on their behalf), faculty/staff at all grade levels, and PTA officers (UNiDAYS or student/staff ID verification required).',
  '2026年1月29日〜4月8日開催当時の学割キャンペーン実績アーカイブ（2026年6月価格改定前の最小構成価格ベース）':
    'Historical archive of Japan Back to School 2026 (Jan 29 – Apr 8, 2026), recorded at base SKU prices prior to the June 2026 JPY price revision.',
  '期間前半（1/29〜3/3）対象': 'Early window (Jan 29 – Mar 3)',
  '3月発売後〜4/8 追加対象': 'Added Mar 4 – Apr 8 upon launch',
  '通期対象': 'Full campaign period',
  '学生・教職員向けストア本体価格は適用可だが、新学期キャンペーンのギフトカード還元（24,000円分）は対象外。':
    'Eligible for year-round Education Store discount, but excluded from the ¥24,000 Back to School Gift Card.',
  '学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外（年始の初売り2026では15,000円還元対象）。':
    'Eligible for year-round Education pricing, but excluded from the Back to School Gift Card (received ¥15,000 Gift Card in New Year Sale 2026).',
  '学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外。':
    'Eligible for year-round Education Store pricing, but excluded from the Back to School Gift Card promotion.',
  '無印 iPad (A16) は学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外（iPad Air / Pro のみ対象）。':
    'Standard iPad (A16) qualifies for year-round Education pricing, but was excluded from the Back to School Gift Card (iPad Air & Pro only).',
  'iPad mini (A17 Pro) は学割本体価格は適用可だが、新学期キャンペーンのギフトカード還元は対象外。':
    'iPad mini (A17 Pro) qualified for year-round Education pricing, but was excluded from the Back to School Gift Card.',
  'iPhone・Apple Watch・AirPods 全モデル': 'All iPhone, Apple Watch (at the time) & AirPods models',
  'iPhone・Apple Watch・AirPods 全モデルは学生・教職員割引および新学期キャンペーンともに対象外です。':
    'iPhone, Apple Watch (during Spring 2026), and AirPods were excluded from the Back to School 2026 campaign.',
  '2026年6月価格改定前の学割価格＋還元額アーカイブ':
    'Pre-June 2026 JPY revision Education price + Gift Card archive',
  '本データは2026年1月29日〜4月8日開催当時の通常定価・学生・教職員価格・Apple Gift Card 還元額の実績記録です（税込最小構成SKUベース）。現在の中古相場や現行価格とは混ぜず当時の実績のみを掲載しています。':
    'Records actual regular retail prices, Education Store prices, and Apple Gift Card values from Jan 29 – Apr 8, 2026 (tax-included base SKUs), preserved without mixing current market prices.',
  '学割本体値引き＋Apple Gift Card 還元の二重特典':
    'Upfront Education discount + Apple Gift Card double savings',
  '初売りとは異なり、購入時の決済額自体に「学生・教職員価格（学割値引き）」が適用されたうえで、さらに Mac は 24,000円分、iPad Pro / iPad Air は 19,000円分の Apple Gift Card が還元されました。':
    'Unlike the New Year Sale, buyers received an upfront Education Store discount at checkout plus an additional ¥24,000 Apple Gift Card on eligible Macs or ¥19,000 on iPad Pro / iPad Air.',
  '3月初旬の新モデル発売に伴う対象世代の切り替え':
    'Mid-campaign lineup transition for March 2026 hardware launches',
  '期間途中の2026年3月初旬に M5 MacBook Air・M5 Pro/Max MacBook Pro・M4 iPad Air が発売され、前半（1/29〜3/3）の旧世代から新世代モデルへ対象機種が引き継がれました。':
    'When M5 MacBook Air, M5 Pro/Max MacBook Pro, and M4 iPad Air launched in early March 2026, eligibility transitioned from the previous generation (Jan 29 – Mar 3) to the new models.',
  'Appleの初売り 2026': 'Apple Japan New Year Sale 2026',
  '初売り 2026': 'New Year Sale 2026',
  '初売り 2026（アーカイブ）': 'New Year Sale 2026 (Archive)',
  '2026年1月2日〜5日開催当時の実績アーカイブ（2026年夏・秋の価格改定前の税込最小構成定価ベース）':
    'Historical archive of Apple Japan New Year Sale 2026 (Jan 2–5, 2026), recorded at tax-included base SKU prices prior to summer/autumn 2026 JPY revisions.',
  'Daruma（だるま）デザイン限定AirTag': 'Limited-Edition Daruma AirTag',
  '対象iPhone 3モデル購入の先着65,000名限定（Apple Storeアプリ経由購入は対象外）':
    'First 65,000 eligible iPhone buyers (Apple Store app purchases excluded)',
  'MagSafe充電ケース (USB-C)': 'MagSafe Charging Case (USB-C)',
  'ANC搭載モデル': 'Model with Active Noise Cancellation',
  '標準モデル': 'Standard model',
  '第2世代': '2nd generation',
  'Proモデル': 'Pro model',
  'Apple Gift Card 8,000円分還元': '¥8,000 Apple Gift Card reward',
  'Apple Gift Card 6,000円分還元': '¥6,000 Apple Gift Card reward',
  'Apple Gift Card 4,000円分還元': '¥4,000 Apple Gift Card reward',
  'iPad Pro / Air 用 Magic Keyboard・Magic Keyboard Folio':
    'Magic Keyboard & Magic Keyboard Folio for iPad Pro / Air',
  '当時の最新 iPhone 17 は2026年初売り対象外（翌年の2027年初売りから還元対象に追加）。':
    'Then-latest iPhone 17 was excluded in Jan 2026 (added to eligible lineup in New Year Sale 2027).',
  '当時の最新 iPhone Air は2026年初売り対象外（翌年の2027年初売りから還元対象に追加）。':
    'Then-latest iPhone Air was excluded in Jan 2026 (added to eligible lineup in New Year Sale 2027).',
  '当時の最新 iPhone 17 Pro は初売り還元・限定AirTagともに対象外。':
    'Then-latest iPhone 17 Pro was excluded from both Gift Cards and the Daruma AirTag.',
  '当時の最新 iPhone 17 Pro Max は初売り対象外。':
    'Then-latest iPhone 17 Pro Max was excluded from New Year Sale 2026.',
  '2026年初売りでは Apple Watch Ultra 3 は還元対象外（Series 11・SE 3 のみ対象）。':
    'Apple Watch Ultra 3 was excluded in New Year Sale 2026 (only Series 11 and SE 3 were eligible).',
  '第1世代 HomePod mini は対象外（HomePod 第2世代・Apple TV 4K 第3世代は対象）。':
    '1st-gen HomePod mini was excluded (HomePod 2nd gen and Apple TV 4K 3rd gen were eligible).',
  'Mac Studio（M4 Max）は初売り対象外。': 'Mac Studio (M4 Max) was excluded from New Year Sale 2026.',
  'Mac Studio（M3 Ultra）は初売り対象外。': 'Mac Studio (M3 Ultra) was excluded from New Year Sale 2026.',
  'Studio Display 等の純正ディスプレイは初売り対象外。':
    'Apple displays such as Studio Display were excluded from New Year Sale 2026.',
  '2026年夏・秋の価格改定前の当時定価アーカイブ':
    'Pre-summer/autumn 2026 JPY price revision historical archive',
  '本データは2026年1月2日〜5日開催当時の税込最小構成定価と Apple Gift Card 還元額の実績記録です。2026年6月・7月・9月の円安価格改定前の定価であり、現在の中古相場・認定整備済品在庫・現行直販価格とは混ぜずに掲載しています。':
    'Records actual tax-included base retail prices and Apple Gift Card amounts from Jan 2–5, 2026 (prior to the June/July/September 2026 JPY price hikes), without mixing current market prices.',
  '決済時は当時通常定価・次回以降使える Apple Gift Card 還元':
    'Full retail checkout at the time + Apple Gift Card for future purchases',
  '購入時の支払額は当時のApple Store通常定価のままで、製品発送後に最大38,000円分の Apple Gift Card が付与される形式でした（当時実質目安額 ＝ 当時定価 − 還元額）。':
    'Customers paid the then-current Apple Store retail price and received up to ¥38,000 in Apple Gift Cards after shipment (Historical effective price = Historical retail − Gift Card).',
  '対象iPhone 3モデルは先着65,000名に Daruma 限定AirTag 進呈':
    'Limited Daruma AirTag gifted to the first 65,000 buyers of 3 eligible iPhones',
  'iPhone 16 / iPhone 16 Plus / iPhone 16e をApple公式サイト（Webブラウザ）または直営店で購入した先着65,000名に Daruma（だるま）デザイン限定AirTag が進呈されました（Apple Storeアプリ経由の購入は対象外）。':
    'The first 65,000 buyers of iPhone 16, iPhone 16 Plus, or iPhone 16e on apple.com (web browser) or at Apple Retail Stores received a Daruma-design AirTag (Apple Store app orders were excluded).',
};

/**
 * 製品名の英訳（例: "iPad (第10世代)" -> "iPad (10th generation)", "MacBook Air 13インチ (M2)" -> "MacBook Air 13-inch (M2)"）
 */
export function translateProductNameEn(name: string): string {
  if (!name) return name;
  return name
    .replace(/\(第(\d+)世代\)/g, (_, n) => `(${ordinalEn(Number(n))} generation)`)
    .replace(/（第(\d+)世代）/g, (_, n) => `(${ordinalEn(Number(n))} generation)`)
    .replace(/第(\d+)世代/g, (_, n) => `${ordinalEn(Number(n))} gen`)
    .replace(/(\d+(?:\.\d+)?)インチ/g, '$1-inch');
}

/**
 * 世代文字列の英訳
 */
export function translateGenerationEn(gen: string): string {
  if (!gen) return gen;
  let out = gen
    .replace(/第(\d+)世代/g, (_, n) => `Gen ${n}`)
    .replace(/(\d{4})年発売/g, '$1')
    .replace(/(\d+(?:\.\d+)?)インチ/g, '$1-inch')
    .replace(/Rev A含む/g, 'incl. Rev A')
    .replace(/日本発売\s*(\d{4})/g, 'JP launch $1')
    .replace(/スマートホームディスプレイ/g, 'Smart Home Display')
    .replace(/ミニLED/g, 'Mini-LED')
    .replace(/USB-Cモデル/g, 'USB-C Model')
    .replace(/Proモデル/g, 'Pro Model')
    .replace(/シリーズ/g, 'Series')
    .replace(/モデル/g, 'Model');
  return normalizeJaPunctuationToEn(out);
}

/**
 * ケース素材・ガラス・スタンド等のUIラベル英訳
 */
export function translateMaterialOptionEn(val: string): string {
  if (!val) return val;
  const exact: Record<string, string> = {
    'アルミニウム': 'Aluminum',
    'チタニウム': 'Titanium',
    'ステンレススチール': 'Stainless Steel',
    'セラミック': 'Ceramic',
    '18Kゴールド': '18K Gold',
    '標準ガラス': 'Standard glass',
    'Nano-textureガラス': 'Nano-texture glass',
    'ナノテクスチャガラス': 'Nano-texture glass',
    '傾き調整スタンド': 'Tilt-adjustable stand',
    '傾きを調整できるスタンド': 'Tilt-adjustable stand',
    '傾き・高さ調整スタンド': 'Tilt- & height-adjustable stand',
    '傾きと高さを調整できるスタンド': 'Tilt- & height-adjustable stand',
    'VESAマウントアダプタ': 'VESA mount adapter',
    'サファイアクリスタル': 'Sapphire crystal',
    'Ion-Xガラス': 'Ion-X glass',
    'Ion-X前面ガラス': 'Ion-X front glass',
  };
  if (exact[val]) return exact[val];
  return translateSpecValueEn(val);
}

/**
 * 価格改定イベント名の英訳
 */
export function translatePriceEventEn(ev: string): string {
  if (!ev) return ev;
  let s = ev.trim();
  if (s === '発売時') return 'Launch';
  if (s === '現在 (販売中)') return 'Current (On Sale)';
  if (s === 'Apple Store販売終了' || s === '販売終了') return 'Discontinued';
  if (s === '学生・教職員価格 (現在)') return 'Current Education Pricing';
  if (s === '価格改定') return 'Price Revision';

  s = translateProductNameEn(s)
    .replace(/Apple Store\s*で\s*SIM\s*フリー版販売開始/g, 'SIM-free model launched on Apple Store')
    .replace(/消費税率変更[（(](\d+%)→(\d+%)[)）]および税別表示移行/g, 'Consumption tax change ($1→$2) & ex-tax display')
    .replace(/消費税率変更[（(](\d+%)→(\d+%)[)）]/g, 'Consumption tax change ($1→$2)')
    .replace(/税込表示の端数調整/g, 'Tax-included price rounding adjustment')
    .replace(/円安に伴う価格改定（値上げ）/g, 'FX Price Adjustment (JPY Hike)')
    .replace(/円高に伴う価格改定（値下げ）/g, 'FX Price Adjustment (JPY Cut)')
    .replace(/部品コスト高騰・為替変動に伴う価格改定（値上げ）/g, 'Component Cost & FX Price Increase')
    .replace(/部品コスト高騰に伴う価格改定（値上げ）/g, 'Component Cost Price Increase')
    .replace(/為替変動に伴う価格改定（値上げ）/g, 'FX Price Increase')
    .replace(/為替変動に伴う価格改定（値下げ）/g, 'FX Price Reduction')
    .replace(/次世代発表に伴う価格改定（値下げ）/g, 'Next-Gen Launch Price Cut')
    .replace(/新型(.+?)発表に伴う価格改定（値下げ）/g, 'New $1 Launch Price Cut')
    .replace(/新しいiPad/g, 'New iPad')
    .replace(/発表に伴う価格改定（値下げ）/g, ' Launch Price Cut')
    .replace(/発表に伴う価格改定（値上げ）/g, ' Launch Price Hike')
    .replace(/に伴う価格改定（値下げ）/g, ' Price Cut')
    .replace(/に伴う価格改定（値上げ）/g, ' Price Increase')
    .replace(/に伴う価格改定/g, ' Price Revision')
    .replace(/価格改定（値上げ）/g, 'Price Increase')
    .replace(/価格改定（値下げ）/g, 'Price Reduction')
    .replace(/の価格改定/g, ' Price Revision')
    .replace(/容量ラインナップ変更/g, 'Storage Lineup Change')
    .replace(/クロック引き上げモデルへ移行により終了/g, 'Discontinued (Superseded by speed-bumped model)')
    .replace(/クロック引き上げ新標準構成追加/g, 'New speed-bumped standard configuration added')
    .replace(/仕様強化モデルへ移行[（(]?(?:販売終了|Discontinued)[)）]?/g, 'Discontinued (Superseded by upgraded configuration)')
    .replace(/仕様強化モデルへ移行/g, 'Transitioned to upgraded configuration')
    .replace(/仕様強化・(?:価格改定|Price Reduction)/g, 'Spec Upgrade & Price Reduction')
    .replace(/仕様改定に伴い(?:販売終了|Discontinued)/g, 'Discontinued due to spec revision')
    .replace(/仕様・(?:価格改定|Price Reduction)/g, 'Spec Update & Price Reduction')
    .replace(/上位標準構成追加/g, 'Higher-tier standard configuration added')
    .replace(/新標準構成追加/g, 'New standard configuration added')
    .replace(/米国価格改定/g, 'US Price Revision')
    .replace(/日本価格据え置き/g, 'JP Price Unchanged')
    .replace(/液晶標準化/g, 'LCD standardized')
    .replace(/最小構成化/g, 'Base configuration update')
    .replace(/モデル一本化・値下げ/g, 'Lineup consolidated & price cut')
    .replace(/へ改称/g, ' renamed')
    .replace(/同梱改定/g, ' bundled accessory update')
    .replace(/倍増により販売終了/g, ' doubling (Discontinued)')
    .replace(/倍増・価格改定/g, ' doubled & price revised')
    .replace(/容量倍増/g, 'Storage doubled')
    .replace(/化による/g, ' transition: ')
    .replace(/化により販売終了/g, ' transition (Discontinued)')
    .replace(/化に伴う/g, ' transition ')
    .replace(/搭載モデルの/g, '-equipped model ')
    .replace(/教育機関向け/g, 'Education ')
    .replace(/部品コスト高騰/g, 'Component Cost ')
    .replace(/為替変動/g, 'FX ')
    .replace(/価格改定/g, 'Price Revision')
    .replace(/販売終了/g, 'Discontinued')
    .replace(/値下げ/g, 'Price Cut')
    .replace(/値上げ/g, 'Price Hike')
    .replace(/発売時/g, 'Launch');

  return translateSpecValueEn(s);
}

/**
 * 長い複合フレーズから短い単語へ順に適用するスペック・SKU共通辞書
 */
const RAW_SPEC_PHRASE_PAIRS: Array<[string, string]> = [
  // 長文・定型説明
  ['ケータイ Watch', 'K-tai Watch'],
  ['発表に伴う旧モデル価格改定', 'old-model price revision following launch'],
  ['シリーズ発表時 Apple Store 価格', 'Series launch Apple Store price'],
  ['シリーズ発表時価格', 'Series launch price'],
  ['シリーズ価格', 'Series price'],
  ['米国 Apple Store の改定後価格', 'revised U.S. Apple Store price'],
  ['米国 Apple Store の revised後価格', 'revised U.S. Apple Store price'],
  ['等の一般報道に基づく', 'and general media reports'],
  ['ラインナップから外れた', 'removed from lineup'],
  ['の販売終了日と整合', 'consistent with discontinued date'],
  ['日本時間', 'JST'],
  ['旧モデル', 'previous-gen'],
  ['※SoC統合', '(Integrated in SoC)'],
  ['SoC統合', 'Integrated in SoC'],
  ['内蔵CPU', 'Integrated CPU'],
  ['を搭載した', ' with '],
  ['傾きと高さを調整できるスタンド', 'Tilt- and height-adjustable stand'],
  ['傾きを調整できるスタンド', 'Tilt-adjustable stand'],
  ['分割ローカルディミング', '-zone local dimming'],
  ['リチウムイオン', 'Li-ion'],
  ['バックライト', 'backlit '],
  ['タッチ対応', 'touchscreen'],
  ['タッチ', 'touch '],
  ['転送対応', ' transfer'],
  ['転送', ' transfer'],
  ['メッセージ', 'Messages'],
  ['メッシュ', 'mesh '],
  ['サウンド', 'sound'],
  ['コーティング', ' coating'],
  ['教育機関向け', 'Education'],
  ['輝度', 'brightness '],
  ['最高', 'up to '],
  ['光学', 'optical '],
  ['音声', 'audio '],
  ['キューブ', ' cube'],
  ['着脱式', 'Detachable '],
  ['等に割り当て', ' etc. assignable'],
  ['容量倍増', 'doubled storage'],
  ['倍増', ' doubled'],
  ['音量・再生', 'volume & playback'],
  ['音量', 'volume'],
  ['再生', 'playback'],
  ['専用起動', '-only boot'],
  ['起動対応', ' bootable'],
  ['起動', ' boot'],
  ['日本発売', 'JP Launch'],
  ['日本', 'Japan '],
  ['発表', ' Launch '],
  ['表示領域', ' viewable'],
  ['領域', ' area'],
  ['消費税', 'Consumption tax '],
  ['ワイド', 'widescreen '],
  ['の範囲', ' range'],
  ['も対応', ' also supported'],
  ['時は', ': '],
  ['ハードウェアアクセラレーテッドレイトレーシング対応', 'hardware-accelerated ray tracing'],
  ['ハードウェアアクセラレーテッドレイトレーシング', 'hardware-accelerated ray tracing'],
  ['ハードウェアレイトレーシング対応', 'hardware ray tracing'],
  ['カメラ・スピーカー・マイク非搭載', 'No built-in camera, speakers, or mics'],
  ['プロフェッショナルモニター専用設計', 'dedicated pro reference monitor design'],
  ['ナノメートル単位エッチング極低反射仕様・専用ポリッシングクロス同梱', 'nanometer-level etched ultra-low reflectivity, polishing cloth included'],
  ['ナノメートル単位エッチング極低反射仕様', 'nanometer-level etched ultra-low reflectivity'],
  ['ナノメートル単位エッチング低反射仕様', 'nanometer-level etched low reflectivity'],
  ['冷却ファンを排した垂直チムニー自然対流設計', 'fanless vertical chimney convection cooling'],
  ['ニューヨーク近代美術館', 'MoMA'],
  ['永久収蔵品', 'permanent collection'],
  ['単独起動に対応した最終世代の', 'Final generation supporting native standalone boot of '],
  ['単独起動に対応した最後の', 'Last model supporting standalone boot of '],
  ['ネイティブ単独起動対応の最終', 'Final native standalone boot '],
  ['印刷業界向けに継続販売された', 'continued for publishing/print workflows, '],
  ['純正水冷システム', 'Apple liquid cooling system'],
  ['を初採用', ' introduced for the first time'],
  ['へサイレントアップグレードされた最終', ' silently upgraded final '],
  ['世界初の無線', "world's first wireless "],
  ['世界初の', "world's first "],
  ['アンテナ標準内蔵ノート', 'antenna built into a notebook'],
  ['ダブルタップでツール切り替え', 'Double-tap to switch tools'],
  ['スクイーズ・バレルロール・触覚フィードバックは非対応', 'squeeze, barrel roll & haptics not supported'],
  ['ダブルタップ・スクイーズ・バレルロールなし', 'no double-tap, squeeze, or barrel roll'],
  ['ボタン・タップセンサーなし', 'no buttons or tap sensors'],
  ['筆圧検知なし', 'no pressure sensing'],
  ['高精度筆圧センサー', 'high-precision pressure sensor'],
  ['傾き・シェーディング検知', 'tilt & shading detection'],
  ['ブラシ形状・角度リアルタイムプレビュー', 'real-time brush shape & angle preview'],
  ['パレット呼出', 'tool palette'],
  ['ジャイロ回転制御', 'gyro rotation control'],
  ['側面の新設計磁気インターフェースによるワイヤレス充電・ペアリング', 'wireless charging & pairing via redesigned side magnetic interface'],
  ['側面の磁気コネクタによるワイヤレス充電・自動ペアリング', 'wireless charging & auto-pairing via side magnetic connector'],
  ['コネクタ直挿し充電・ペアリング', 'direct plug-in charging & pairing'],
  ['コネクタ直挿し', 'direct plug-in'],
  ['ケーブル接続による充電・ペアリング', 'cable charging & pairing'],
  ['ケーブル充電・ペアリング', 'cable charging & pairing'],
  ['スライドキャップ内', 'under sliding cap'],
  ['磁気装着でスリープ保持', 'magnetic attachment for sleep/hold'],
  ['利用時は変換アダプタ必須', 'requires adapter'],
  ['アダプタ・予備チップ同梱', 'adapter & extra tip included'],
  ['アダプタ併用で', 'with adapter, supports '],
  ['手元から離れたときの通知', 'Notify When Left Behind'],
  ['航空会社との持ち物位置共有機能', 'Share Item Location with airlines'],
  ['持ち物の位置情報共有', 'Share Item Location'],
  ['正確な場所を見つける', 'Precision Finding'],
  ['紛失モード連絡先表示', 'Lost Mode contact display'],
  ['スピーカー改ざん防止強化構造', 'tamper-resistant speaker design'],
  ['新設計大音量内蔵スピーカー', 'Redesigned louder built-in speaker'],
  ['大音量・チャイム音刷新', 'louder volume & updated chime'],
  ['標準音量・振動板一体型', 'standard volume, integrated diaphragm'],
  ['コイン型リチウム電池', 'coin-cell lithium battery'],
  ['ユーザー交換可能', 'user-replaceable'],
  ['年以上駆動', '+ year battery life'],
  ['煙・一酸化炭素警報音検知', 'smoke & CO alarm sound recognition'],
  ['高精度温度・湿度センサー内蔵', 'High-precision temperature & humidity sensor'],
  ['温度・湿度センサー内蔵', 'Built-in temperature & humidity sensor'],
  ['温度・湿度センサー', 'Temperature & humidity sensor'],
  ['近接・在室センサー内蔵', 'Built-in proximity & occupancy sensors'],
  ['サウンド認識対応', 'Sound Recognition supported'],
  ['サウンド認識', 'Sound Recognition'],
  ['インターコム対応', 'Intercom supported'],
  ['リアルタイム音響チューニング', 'real-time acoustic tuning'],
  ['室内空間認識', 'room sensing'],
  ['コンピュテーショナルオーディオ', 'computational audio'],
  ['バーチャル空間オーディオ処理対応', 'virtual Spatial Audio processing'],
  ['パーソナライズされた空間オーディオ対応', 'Personalized Spatial Audio'],
  ['パーソナライズされた空間オーディオ', 'Personalized Spatial Audio'],
  ['ダイナミックヘッドトラッキング対応', 'dynamic head tracking'],
  ['ダイナミックヘッドトラッキング', 'dynamic head tracking'],
  ['フォースキャンセリングウーファー搭載', 'with force-cancelling woofers'],
  ['フォースキャンセリングウーファー', 'force-cancelling woofers'],
  ['デュアルパッシブラジエーター', 'dual passive radiators'],
  ['ホーンロードツイーター', 'horn-loaded tweeters'],
  ['ビームフォーミングアレイ', 'beamforming array'],
  ['ビームフォーミングマイク', 'beamforming mics'],
  ['高偏位ウーファー', 'high-excursion woofer'],
  ['新設計フルレンジドライバ', 'redesigned full-range driver'],
  ['カスタムフルレンジドライバ', 'custom full-range driver'],
  ['フルレンジドライバ', 'full-range driver'],
  ['ダウンファイリングウーファー', 'down-firing woofer'],
  ['アコースティックウェーブガイド', 'acoustic waveguide'],
  ['ウェーブガイド', 'waveguide'],
  ['低域強化', 'enhanced bass '],
  ['着脱式編み込み電源ケーブル', 'Detachable braided power cable'],
  ['編み込み電源ケーブル', 'braided power cable'],
  ['専用マグネット給電ケーブル', 'magnetic power cable'],
  ['壁面マウントマグネット給電アダプタ', 'wall-mount magnetic power adapter'],
  ['壁内配線対応', 'in-wall wiring ready'],
  ['メガネ型端子', 'figure-8 connector'],
  ['着脱不可ケーブル', 'non-detachable power cord'],
  ['電源ケーブル一体型', 'captive power cord'],
  ['電源直結', 'AC mains powered'],
  ['電源駆動', 'AC powered'],
  ['シームレスメッシュファブリック球体デザイン', 'Seamless mesh fabric spherical design'],
  ['再生メッシュファブリック球体デザイン', 'Recycled mesh fabric spherical design'],
  ['シームレスメッシュファブリック筐体', 'Seamless mesh fabric enclosure'],
  ['再生メッシュファブリック筐体', 'Recycled mesh fabric enclosure'],
  ['天面全面エッジトゥエッジ発光タッチサーフェス', 'Edge-to-edge illuminated top touch surface'],
  ['天面バックライトタッチサーフェス', 'Backlit top touch surface'],
  ['天面エッジ発光タッチサーフェス', 'Edge-lit top touch surface'],
  ['天面タッチサーフェス', 'Top touch surface'],
  ['ドーム型メッシュスピーカーベース', 'Domed mesh speaker base'],
  ['フルレンジドライバ内蔵スピーカーベース', 'Speaker base with full-range driver'],
  ['メッシュスピーカーベース', 'Mesh speaker base'],
  ['卓上スピーカーベース', 'Tabletop speaker base'],
  ['スピーカーベース構成', 'with speaker base'],
  ['スピーカーベース', 'speaker base'],
  ['壁掛け時は薄型ステレオスピーカー', 'slim stereo speakers when wall-mounted'],
  ['薄型壁掛け専用設計', 'slim wall-mount design'],
  ['薄型ステレオ構成', 'slim stereo configuration'],
  ['卓上モデル', 'Tabletop model'],
  ['壁掛けモデル', 'Wall-mount model'],
  ['環境光適応トゥルートーン対応', 'ambient-adaptive True Tone'],
  ['高精細スクエア', 'High-res square '],
  ['スマートホームディスプレイ', 'Smart Home Display'],
  ['リモートアクセス一部対応', 'Partial remote access'],
  ['オートメーション非対応', 'no automation support'],
  ['ボーダールーター標準搭載', 'Built-in Thread Border Router'],
  ['ボーダールーター', 'Border Router'],
  ['ホームハブ標準対応', 'Home Hub built in'],
  ['ホームハブ対応', 'Home Hub supported'],
  ['ホームハブ', 'Home Hub'],
  ['ステレオペア', 'Stereo Pair'],
  ['ホームシアター対応', 'Home Theater audio'],
  ['オーディオリターン対応', 'eARC/ARC supported'],
  ['でのリモコン探索対応', ' Precision Finding for remote'],
  ['キャッシュ用フラッシュストレージ内蔵', 'built-in caching flash storage'],
  ['ストリーミング専用', 'streaming-only'],
  ['ドルビープロロジック', 'Dolby Pro Logic'],
  ['サラウンドパススルー', 'surround pass-through'],
  ['光デジタルパススルー', 'optical digital pass-through'],
  ['パススルー', 'pass-through'],
  ['コンポーネントビデオ出力', 'Component video out'],
  ['コンポーネントビデオ', 'Component video'],
  ['コンポジットビデオ出力', 'Composite video out'],
  ['コンポジット別売アダプタ', 'optional composite adapter'],
  ['コンポジット', 'Composite'],
  ['アルミニウム製クリックパッド', 'aluminum clickpad'],
  ['クリックパッド', 'clickpad'],
  ['タッチサーフェス', 'touch surface'],
  ['ホワイトプラスチック', 'white plastic'],
  ['赤外線レシーバー', 'IR receiver'],
  ['赤外線リモコン付属', 'IR remote included'],
  ['赤外線', 'IR'],
  ['底面通気スリット構造', 'bottom intake vent design'],
  ['再生プラスチック採用コンパクトファンレス筐体', 'Compact fanless recycled plastic enclosure'],
  ['再生素材コンパクト筐体', 'Compact recycled-material enclosure'],
  ['ブラックポリカーボネート小型筐体', 'Compact black polycarbonate enclosure'],

  // Vision / AirPods / Watch 特有表現
  ['オーディオレイトレーシング対応デュアルドライバ・オーディオポッド', 'Dual-driver audio pods with Audio Ray Tracing'],
  ['オーディオレイトレーシング対応オーディオポッド', 'Audio pods with Audio Ray Tracing'],
  ['外付けバッテリー併用・給電しながら終日利用可', 'with external battery; all-day use while plugged in'],
  ['外付けバッテリーパック接続コネクタ', 'External battery pack connector'],
  ['外付けバッテリー併用', 'with external battery'],
  ['外付けバッテリー別', 'excl. external battery'],
  ['外付けバッテリー', 'external battery'],
  ['ライトシーリング・バンド構成による', 'varies by Light Seal and headland'],
  ['デュアルニットバンド標準同梱', 'Dual Knit Band included'],
  ['デュアルニットバンド装着時', 'with Dual Knit Band'],
  ['成形ラミネートガラス前面カバー', 'Three-dimensionally formed laminated glass front'],
  ['成形ラミネートガラス', 'Three-dimensionally formed laminated glass'],
  ['カスタムアルミニウム合金フレーム', 'Custom aluminum alloy frame'],
  ['虹彩生体認証', 'iris biometric authentication'],
  ['視線トラッキング', 'eye tracking'],
  ['ハンドジェスチャー', 'hand gestures'],
  ['トラッキングカメラ', 'tracking cameras'],
  ['空間写真・空間ビデオ撮影', 'Spatial photo & spatial video capture'],
  ['空間ディスプレイ', 'spatial display'],
  ['立体視', 'stereoscopic 3D '],
  ['仮想ディスプレイ・高リフレッシュ対応', 'Mac Virtual Display with high refresh rate'],
  ['高速センサーフュージョン', 'high-speed sensor fusion'],
  ['ミリ秒光子遅延', 'ms photon-to-photon latency'],
  ['レンダリング画素', 'rendered pixels'],
  ['両目合計', 'total both eyes'],
  ['片目', 'per eye'],
  ['一般使用', 'general use'],
  ['次世代アクティブノイズキャンセリング', 'Next-gen Active Noise Cancellation'],
  ['アクティブノイズキャンセリング搭載', 'with Active Noise Cancellation'],
  ['アクティブノイズキャンセリング', 'Active Noise Cancellation'],
  ['ノイズキャンセリング非対応', 'No Active Noise Cancellation'],
  ['外部音取り込み', 'Transparency mode'],
  ['適応型オーディオ', 'Adaptive Audio'],
  ['アダプティブオーディオ', 'Adaptive Audio'],
  ['適応型環境音除去', 'Adaptive Noise Control'],
  ['会話感知', 'Conversation Awareness'],
  ['ライブ翻訳', 'Live Translation'],
  ['聴覚補助機能', 'Hearing Health / Hearing Aid feature'],
  ['ヘッドジェスチャー', 'Head Gestures'],
  ['頷く・首を振る', 'nod / shake head'],
  ['スワイプで音量調整', 'swipe for volume'],
  ['スワイプ・押す', 'swipe & press'],
  ['ノイズコントロールボタン', 'noise control button'],
  ['酸化皮膜処理アルミニウムイヤーカップ', 'Anodized aluminum ear cups'],
  ['ステンレススチール製ヘッドバンドフレーム', 'stainless steel headband frame'],
  ['通気性ニットメッシュキャノピー', 'breathable knit mesh canopy'],
  ['超低遅延ロスレスオーディオ対応', 'ultra-low-latency lossless audio'],
  ['ロスレス・超低遅延オーディオ対応', 'lossless & ultra-low-latency audio'],
  ['有線超低遅延オーディオ対応', 'wired ultra-low-latency audio'],
  ['ロスレスオーディオ対応', 'Lossless Audio supported'],
  ['ロスレスオーディオ', 'Lossless Audio'],
  ['心拍数モニタリングセンサー内蔵', 'Built-in heart rate monitoring sensor'],
  ['ワークアウト心拍計測', 'workout heart rate sensing'],
  ['自動接続・耳検出', 'auto-connect & in-ear detection'],
  ['自動デバイス切替', 'automatic device switching'],
  ['デュアル光学センサー', 'dual optical sensors'],
  ['収納時超低電力状態', 'ultra-low-power state in case'],
  ['探す対応スピーカー内蔵ケース', 'Find My case with built-in speaker'],
  ['充電器対応・探すスピーカー内蔵', 'charger compatible, Find My speaker built in'],
  ['充電器対応・スピーカー内蔵', 'charger compatible, built-in speaker'],
  ['スピーカー・紛失防止ストラップループ内蔵', 'built-in speaker & lanyard loop'],
  ['ストラップループ', 'lanyard loop'],
  ['リストストラップ同梱', 'wrist loop included'],
  ['ケース精密探索', 'Precision Finding for case'],
  ['ワイヤレス充電ケースはオプション', 'Wireless Charging Case optional'],
  ['ワイヤレス充電非対応', 'no wireless charging'],
  ['ワイヤレス充電対応', 'wireless charging supported'],
  ['ワイヤレス非対応', 'wired only'],
  ['ワイヤレス対応', 'wireless supported'],
  ['有線充電ケース', 'Wired Charging Case'],
  ['ワイヤレス充電ケース', 'Wireless Charging Case'],
  ['ダブルタップ・手首フリックジェスチャー', 'Double Tap & wrist flick gestures'],
  ['ダブルタップジェスチャー', 'Double Tap gesture'],
  ['ダブルタップ', 'Double Tap'],
  ['睡眠時無呼吸の通知', 'Sleep Apnea Notifications'],
  ['睡眠時無呼吸通知', 'Sleep Apnea Notifications'],
  ['血中酸素ウェルネス', 'Blood Oxygen'],
  ['高血圧通知', 'Hypertension Notifications'],
  ['皮膚温センサー', 'temperature sensing'],
  ['心電図', 'ECG'],
  ['睡眠スコア', 'Sleep Score'],
  ['常時計測高度計', 'always-on altimeter'],
  ['気圧高度計', 'barometric altimeter'],
  ['水深・水温センサー', 'depth & water temperature sensor'],
  ['水深計', 'depth gauge'],
  ['ダイビング対応', 'recreational scuba diving'],
  ['緊急モーションセンサー', 'high-g emergency motion sensor'],
  ['転倒検出', 'Fall Detection'],
  ['衝突事故検出', 'Crash Detection'],
  ['衛星経由の緊急', 'Emergency SOS via satellite '],
  ['衛星通信', 'satellite connectivity'],
  ['衛星', 'satellite '],
  ['サイレン', 'Siren'],
  ['磁気急速充電', 'Magnetic fast charging'],
  ['誘導充電', 'Inductive magnetic charging'],
  ['フラットサファイアクリスタル前面ディスプレイ', 'Flat sapphire crystal front display'],
  ['サファイアクリスタル前面ディスプレイ', 'Sapphire crystal front display'],
  ['背面ナイロン複合材', 'nylon composite back'],
  ['耐亀裂強化', 'crack-resistant '],
  ['耐擦傷強化', 'scratch-resistant '],
  ['耐擦傷性能', 'scratch resistance'],
  ['耐擦傷', 'scratch resistance'],
  ['防塵耐汗耐水', 'dust, sweat & water resistant'],
  ['耐汗耐水', 'sweat & water resistant'],
  ['防塵耐水構造', 'dust & water resistant'],
  ['等級防塵耐水', ' dust & water resistance'],
  ['防沫性能', 'splash resistance'],

  // Watch / アクセサリ SKU バンド名
  ['ナチュラルチタニウムケースとネイビーオーシャンバンド', 'Natural Titanium Case with Navy Ocean Band'],
  ['ナチュラルチタニウムケースとアンカーブルーオーシャンバンド', 'Natural Titanium Case with Anchor Blue Ocean Band'],
  ['ジェットブラックアルミニウムケースと', 'Jet Black Aluminum Case with '],
  ['スターライトアルミニウムケースと', 'Starlight Aluminum Case with '],
  ['ナチュラルチタニウムケースと', 'Natural Titanium Case with '],
  ['スレートチタニウムケースと', 'Slate Titanium Case with '],
  ['スターライトスポーツバンド', 'Starlight Sport Band'],
  ['ブラックスポーツバンド', 'Black Sport Band'],
  ['ストーングレイスポーツバンド', 'Stone Gray Sport Band'],
  ['スターライトアルミニウムケース', 'Starlight Aluminum Case'],
  ['ジェットブラックアルミニウムケース', 'Jet Black Aluminum Case'],
  ['ミッドナイトアルミニウムケース', 'Midnight Aluminum Case'],
  ['ナチュラルチタニウムケース', 'Natural Titanium Case'],
  ['シルバーステンレススチールケース', 'Silver Stainless Steel Case'],
  ['ホワイトセラミックケース', 'White Ceramic Case'],
  ['ステンレススチールケース', 'Stainless Steel Case'],
  ['アルミニウムケース', 'Aluminum Case'],
  ['チタニウムケース', 'Titanium Case'],
  ['セラミックケース', 'Ceramic Case'],
  ['ゴールドケース', 'Gold Case'],
  ['デザートチタニウム', 'Desert Titanium'],
  ['ナチュラルチタニウム', 'Natural Titanium'],
  ['ブラックチタニウム', 'Black Titanium'],

  // カメラ・ディスプレイ・筐体・I/O・電源
  ['感圧式ホームボタン', 'Solid-state Home button'],
  ['ホームボタン（生体認証なし）', 'Home button (no biometrics)'],
  ['生体認証なし', 'no biometrics'],
  ['サイドボタン内蔵', 'built into top/side button'],
  ['画面下埋め込み', 'under-display'],
  ['ホームボタン', 'Home button'],
  ['着信/消音スイッチ', 'Ring/Silent switch'],
  ['着信 / 消音スイッチ', 'Ring/Silent switch'],
  ['消音スイッチ', 'Silent switch'],
  ['アクションボタン', 'Action button'],
  ['カメラコントロール', 'Camera Control'],
  ['サイドボタン', 'Side button'],
  ['トップボタン', 'Top button'],
  ['タッチコントロール', 'touch control'],
  ['感圧センサー', 'force sensor'],
  ['感圧タッチトラックパッド', 'Force Touch trackpad'],
  ['感圧タッチ対応', 'Force Touch'],
  ['感圧タッチ', 'Force Touch'],
  ['本指スクロール対応トラックパッド', '-finger scrolling trackpad'],
  ['トラックパッド', 'trackpad'],
  ['環境光センサー連動ファイバーバックライトキーボード', 'Ambient-light fiber-optic backlit keyboard'],
  ['環境光センサー連動バックライトキーボード', 'Ambient-light backlit keyboard'],
  ['高輝度バックライトキーボード', 'Backlit keyboard'],
  ['バックライトキーボード', 'Backlit keyboard'],
  ['フルサイズキーボード', 'Full-size keyboard'],
  ['半透明ブロンズキーボード', 'Translucent bronze keyboard'],
  ['非搭載・ロックキー搭載キーボード', 'no Touch ID, Lock key keyboard'],
  ['ロックキー付き', 'with Lock key'],
  ['キーボード対応', 'keyboard support'],
  ['キーボード', 'keyboard'],
  ['タッチスクリーン', 'touchscreen'],
  ['マルチタッチディスプレイ', 'Multi-Touch display'],
  ['マルチタッチ', 'Multi-Touch'],
  ['ワイドスクリーン', 'widescreen'],
  ['アクティブマトリクス液晶', 'active-matrix LCD'],
  ['パッシブマトリクス', 'passive-matrix'],
  ['シャドウマスク', 'shadow-mask '],
  ['フルラミネーション・反射防止コーティングガラス', 'Fully laminated anti-reflective glass'],
  ['フルラミネーション', 'fully laminated'],
  ['反射防止コーティングディスプレイ', 'anti-reflective coated display'],
  ['反射防止コーティング強化ガラス', 'anti-reflective strengthened glass'],
  ['超低反射コーティング', 'ultra-low-reflective coating'],
  ['低反射コーティング', 'low-reflective coating'],
  ['反射低減コーティング', 'anti-reflective coating'],
  ['反射防止コーティング', 'anti-reflective coating'],
  ['耐指紋性撥油コーティング前面ガラス', 'Fingerprint-resistant oleophobic front glass'],
  ['耐指紋性撥油コーティング', 'fingerprint-resistant oleophobic coating'],
  ['アルミノケイ酸強化ガラス', 'Aluminosilicate strengthened glass'],
  ['光学強化ガラス', 'Optical strengthened glass'],
  ['カラーインフューズドガラス', 'color-infused back glass'],
  ['背面テクスチャードマットガラス', 'textured matte glass back'],
  ['テクスチャードマットガラス', 'textured matte glass'],
  ['前背面ガラス', 'front & back glass'],
  ['前面ガラス', 'front glass'],
  ['背面ガラス', 'glass back'],
  ['ディスプレイガラス', 'display glass'],
  ['ナノテクスチャガラス', 'Nano-texture glass'],
  ['標準ガラス搭載', 'Standard glass'],
  ['標準ガラス', 'Standard glass'],
  ['ガラス選択可', 'glass option available'],
  ['ディスプレイ選択可', 'display option available'],
  ['標準ディスプレイ', 'Standard display'],
  ['強化ガラス', 'strengthened glass'],
  ['サファイアクリスタル', 'Sapphire crystal'],
  ['再生アルミニウムエンクロージャ', 'Recycled aluminum enclosure'],
  ['再生アルミニウムユニボディ', 'Recycled aluminum unibody'],
  ['格子状放熱加工アルミニウムエンクロージャ', 'Machined lattice aluminum thermal enclosure'],
  ['アルミニウムエンクロージャ', 'Aluminum enclosure'],
  ['アルミニウムユニボディ', 'Aluminum unibody'],
  ['陽極酸化アルミニウム筐体', 'Anodized aluminum enclosure'],
  ['陽極酸化アルミニウムフレーム', 'Anodized aluminum frame'],
  ['アルミニウムトップ', 'Aluminum top'],
  ['アルミニウムベース', 'Aluminum base'],
  ['アルミニウムスタンド', 'Aluminum stand'],
  ['シリーズアルミニウム', ' series aluminum'],
  ['再生アルミ', 'recycled aluminum'],
  ['チタニウム折りたたみ筐体', 'Foldable titanium enclosure'],
  ['チタニウム合金筐体', 'Titanium alloy enclosure'],
  ['純チタン', 'pure titanium'],
  ['カーボンファイバーフレーム', 'carbon-fiber frame'],
  ['スチール補強フレーム', 'steel-reinforced frame'],
  ['ポリッシュドステンレススチール背面', 'polished stainless steel back'],
  ['強化ステンレス製フリーアングルアーム', 'reinforced stainless steel free-angle arm'],
  ['ステンレス製フリーアングルアーム', 'stainless steel free-angle arm'],
  ['不透明ホワイト・ポリカーボネート超薄型一体型筐体', 'Opaque white ultra-slim all-in-one polycarbonate enclosure'],
  ['ホワイト・ポリカーボネート超薄型一体型筐体', 'White ultra-slim all-in-one polycarbonate enclosure'],
  ['ホワイト・ポリカーボネート薄型一体型筐体', 'White slim all-in-one polycarbonate enclosure'],
  ['不透明ホワイト・ポリカーボネート一体型筐体', 'Opaque white all-in-one polycarbonate enclosure'],
  ['半透明ポリカーボネート一体型筐体', 'Translucent all-in-one polycarbonate enclosure'],
  ['ポリカーボネート透明サスペンション筐体', 'Clear suspended polycarbonate cube enclosure'],
  ['ポリカーボネート半球ドーム筐体', 'Hemispherical polycarbonate dome enclosure'],
  ['不透明ホワイト・ポリカーボネート筐体', 'Opaque white polycarbonate enclosure'],
  ['半透明ポリカーボネート筐体', 'Translucent polycarbonate enclosure'],
  ['ポリカーボネート筐体', 'Polycarbonate enclosure'],
  ['ポリカーボネート天板', 'polycarbonate top'],
  ['半透明ポリカーボネート', 'translucent polycarbonate'],
  ['ポリカーボネート', 'Polycarbonate'],
  ['ホワイト樹脂フロント', 'white polymer front'],
  ['ホワイト樹脂ベース', 'white polymer base'],
  ['マットホワイト仕上げ', 'matte white finish'],
  ['樹脂背面', 'plastic back'],
  ['ラバー筐体', 'rubberized enclosure'],
  ['パンチングメッシュ', 'Perforated aluminum mesh '],
  ['ゾーン独立空冷タワー', '-zone independent airflow tower'],
  ['クイックシルバー・サイドドア開閉式タワー', 'Quicksilver fold-down side-door tower'],
  ['グラファイト・サイドドア開閉式タワー', 'Graphite fold-down side-door tower'],
  ['ホワイト・サイドドア開閉式タワー', 'White/Teal fold-down side-door tower'],
  ['ミラードドライブドア筐体', 'Mirrored Drive Doors tower'],
  ['角超小型筐体', ' square ultra-compact enclosure'],
  ['クラムシェル・収納式ハンドル付', 'Clamshell design with fold-away handle'],
  ['初代クラムシェル', 'Original clamshell'],
  ['クラムシェル', 'Clamshell'],
  ['ヨーヨー型', 'Yo-yo '],
  ['ボンダイブルー', 'Bondi Blue'],
  ['キャンディカラー', 'candy colors'],
  ['ブルーベリー', 'Blueberry'],
  ['インディゴ', 'Indigo'],
  ['グラファイト', 'Graphite'],
  ['キーライム', 'Key Lime'],
  ['ルビー', 'Ruby'],
  ['セージ', 'Sage'],
  ['スノー', 'Snow'],
  ['スペースブラック', 'Space Black'],
  ['スペースグレイ', 'Space Gray'],
  ['スターライト', 'Starlight'],
  ['ミッドナイト', 'Midnight'],
  ['スカイブルー', 'Sky Blue'],
  ['ブラッシュ', 'Blush'],
  ['シトラス', 'Citrus'],
  ['シルバー', 'Silver'],
  ['ゴールド', 'Gold'],
  ['ホワイト', 'White'],
  ['ブラック', 'Black'],
  ['ブルー', 'Blue'],
  ['パープル', 'Purple'],
  ['ピンク', 'Pink'],
  ['イエロー', 'Yellow'],
  ['ナチュラル', 'Natural'],

  // カメラ・ビデオ・オーディオ
  ['光学品質ズームレンジ', 'optical-quality zoom range'],
  ['光学ズームレンジ', 'optical zoom range'],
  ['光学ズームアウト', 'optical zoom out'],
  ['光学ズームなし', 'No optical zoom'],
  ['光学相当', 'optical-quality'],
  ['センサークロップ', 'sensor crop'],
  ['テトラプリズム', 'Tetraprism'],
  ['可変絞り', 'variable aperture'],
  ['世代センサーシフト', '-gen sensor-shift'],
  ['センサーシフト', 'sensor-shift'],
  ['光学式手ぶれ補正', 'OIS'],
  ['動画手ぶれ補正', 'video stabilization'],
  ['オートフォーカス', 'autofocus'],
  ['固定焦点', 'fixed focus'],
  ['マクロ対応', 'macro photography'],
  ['ポートレートモード対応', 'Portrait mode'],
  ['ポートレートライティング対応', 'Portrait Lighting'],
  ['シネマティックモード', 'Cinematic mode'],
  ['シネマティック', 'Cinematic'],
  ['アクションモード', 'Action mode'],
  ['スローモーション', 'slo-mo'],
  ['デュアルキャプチャ', 'Dual Capture'],
  ['空間ビデオ', 'Spatial Video'],
  ['空間オーディオ撮影', 'Spatial Audio capture'],
  ['空間オーディオ録音', 'Spatial Audio recording'],
  ['空間オーディオ再生', 'Spatial Audio playback'],
  ['空間オーディオ有効時', 'with Spatial Audio enabled'],
  ['空間オーディオ非対応', 'No Spatial Audio'],
  ['空間オーディオ対応', 'Spatial Audio'],
  ['空間オーディオ', 'Spatial Audio'],
  ['オーディオミックス対応', 'Audio Mix'],
  ['オーディオミックス', 'Audio Mix'],
  ['風切り音低減', 'wind noise reduction'],
  ['動画撮影非対応', 'No video recording'],
  ['横向きセンターフレームカメラ', 'Landscape Center Stage camera'],
  ['横向き・センターフレーム対応', 'landscape, Center Stage'],
  ['センターフレームカメラ', 'Center Stage camera'],
  ['センターフレーム対応', 'Center Stage'],
  ['センターフレーム', 'Center Stage'],
  ['デスクビュー対応', 'Desk View'],
  ['横向き前面', 'Landscape front'],
  ['横向きステレオスピーカー', 'Landscape stereo speakers'],
  ['横向き最適化', 'landscape-optimized'],
  ['底面指向ステレオスピーカー', 'Bottom-firing stereo speakers'],
  ['サラウンド対応ステレオスピーカー', 'Surround stereo speakers'],
  ['デジタルアンプ内蔵ステレオスピーカー', 'Stereo speakers with digital amp'],
  ['デジタルアンプ内蔵スピーカー', 'Built-in speaker with digital amp'],
  ['デジタルアンプ内蔵', 'built-in digital amp'],
  ['デジタル球形ステレオスピーカー付属', ' Apple Pro Speakers included'],
  ['共同設計オデッセイ・ステレオスピーカー', 'co-engineered Odyssey stereo speakers'],
  ['オデッセイ・ステレオスピーカー', 'Odyssey stereo speakers'],
  ['ワイドステレオ', 'wide stereo'],
  ['ステレオスピーカー', 'stereo speakers'],
  ['スピーカーオーディオ', 'speaker audio'],
  ['スピーカーシステム', 'speaker system'],
  ['内蔵モノラルスピーカー', 'Built-in mono speaker'],
  ['本体スピーカー非搭載', 'No internal speaker'],
  ['スピーカー内蔵', 'built-in speaker'],
  ['スピーカー搭載', 'with speaker'],
  ['内蔵スピーカー', 'Built-in speaker'],
  ['リアウーファー', 'rear woofer'],
  ['ミッドレンジ', 'midrange'],
  ['スタジオ品質の', 'studio-quality '],
  ['スタジオ品質マイク', 'studio-quality mics'],
  ['スタジオ品質', 'studio-quality '],
  ['内蔵無指向性マイク', 'built-in omnidirectional mic'],
  ['マイクアレイ', 'mic array'],
  ['デュアルマイク', 'dual mics'],
  ['内蔵マイク', 'built-in mic'],
  ['ノイズ抑制', 'noise suppression'],
  ['光デジタル音声入出力・アナログ音声ライン入出力・前面ヘッドフォン端子', 'Optical digital audio I/O, analog line I/O & front headphone jack'],
  ['光デジタル音声入出力', 'Optical digital audio I/O'],
  ['光デジタル音声出力', 'Optical digital audio out'],
  ['光デジタル音声', 'Optical digital audio'],
  ['光デジタル', 'optical digital'],
  ['アナログ音声ライン出力', 'analog audio line out'],
  ['アナログ音声入出力', 'analog audio I/O'],
  ['ステレオ音声ライン入力・出力・マイク入力', 'Stereo line in/out & mic in'],
  ['ステレオ音声ライン入力・出力', 'Stereo audio line in/out'],
  ['ステレオ音声ライン入出力', 'Stereo audio line I/O'],
  ['音声ライン入力・ヘッドフォン出力', 'Audio line in & headphone out'],
  ['ヘッドフォン出力・音声ライン入力', 'Headphone out & audio line in'],
  ['音声ライン入出力', 'audio line I/O'],
  ['ステレオ音声入力・ヘッドフォン出力', 'Stereo audio in & headphone out'],
  ['音声入力・ヘッドフォン出力', 'Audio in & headphone out'],
  ['ステレオ音声入出力', 'Stereo audio I/O'],
  ['音声入出力', 'audio I/O'],
  ['ステレオヘッドフォン出力', 'Stereo headphone out'],
  ['前面ヘッドフォン端子', 'front headphone jack'],
  ['前面ヘッドフォン出力', 'front headphone out'],
  ['ヘッドフォン端子', 'headphone jack'],
  ['ヘッドフォンジャック', 'headphone jack'],
  ['ヘッドフォン出力', 'headphone out'],
  ['ヘッドフォン', 'headphone'],
  ['ステレオジャック', 'stereo jack'],
  ['イヤホン端子廃止', 'no headphone jack'],
  ['イヤホン端子', 'headphone jack'],
  ['ステレオ音声', 'stereo audio'],

  // ポート・充電・SIM・通信・メモリ・ストレージ
  ['ポートコンパクト電源アダプタ付属', '-port compact power adapter included'],
  ['電源アダプタ付属・急速充電対応', 'power adapter included, fast-charge capable'],
  ['電源アダプタ付属', 'power adapter included'],
  ['電源アダプタ同梱', 'power adapter included'],
  ['以上の電源アダプタ推奨', '+ power adapter recommended'],
  ['電源アダプタ', 'power adapter'],
  ['外部電源アダプタ・ファンレス', 'External power adapter, fanless'],
  ['電源内蔵', 'Built-in power supply'],
  ['タッチセンサー式電源スイッチ', 'capacitive touch power sensor'],
  ['静電容量方式', 'capacitive'],
  ['ファンレス自然対流冷却', 'fanless natural convection cooling'],
  ['ファンレス対流冷却', 'fanless convection cooling'],
  ['ファンレス静音設計', 'fanless silent design'],
  ['有線急速充電', 'Fast wired charging'],
  ['有線高速充電', 'Fast wired charging'],
  ['ケーブル有線充電', 'wired cable charging'],
  ['有線充電', 'Wired charging'],
  ['高速充電対応', 'fast-charge capable'],
  ['急速充電対応', 'fast-charge capable'],
  ['急速充電', 'fast charging'],
  ['高速充電', 'fast charging'],
  ['充電ポート搭載バッテリー同梱', 'battery pack with charging port included'],
  ['充電対応', 'charging'],
  ['給電・デイジーチェーン対応', 'power delivery & daisy-chain'],
  ['ホスト最大', 'up to '],
  ['給電', ' host power'],
  ['対応アダプタで約', 'compatible adapter: ~'],
  ['対応アダプタで', 'compatible adapter: '],
  ['以上アダプタで約', '+ adapter: ~'],
  ['アダプタ同梱版', 'with adapter'],
  ['アダプタ同梱', 'adapter included'],
  ['アダプタ付属', 'adapter included'],
  ['アダプタ別売', 'adapter sold separately'],
  ['付属アダプタ', 'included adapter'],
  ['アダプタ経由で', 'via adapter '],
  ['アダプタ経由', 'via adapter'],
  ['アダプタ版', 'adapter edition'],
  ['アダプタ使用', 'with adapter'],
  ['アダプタが必要', 'adapter required'],
  ['旧パッケージ', 'early package'],
  ['デュアルeSIM専用（物理SIM非対応）', 'Dual eSIM only (no physical SIM)'],
  ['物理SIM非対応', 'no physical SIM'],
  ['日本国内未発売', 'not released in Japan'],
  ['日本モデル', 'Japan model'],
  ['国内版', 'Japan model'],
  ['日本発売時', 'at JP launch'],
  ['日本発売', 'JP launch'],
  ['フリー版販売開始', '-free version launched'],
  ['第2世代超広帯域チップ', '2nd-gen Ultra Wideband chip'],
  ['世代超広帯域チップ', '-gen Ultra Wideband chip'],
  ['超広帯域チップ', 'Ultra Wideband chip'],
  ['超広帯域', 'Ultra Wideband'],
  ['精密探索対応', 'Precision Finding'],
  ['精密探索', 'Precision Finding'],
  ['探索対応', 'finding'],
  ['探すネットワーク', 'Find My network'],
  ['探す対応', 'Find My support'],
  ['探す', 'Find My'],
  ['モーションコプロセッサ', 'motion coprocessor'],
  ['デジタルコンパス', 'digital compass'],
  ['コンパス', 'compass'],
  ['軸ジャイロセンサー', '-axis gyroscope'],
  ['ジャイロスコープ', 'gyroscope'],
  ['環境光センサー搭載', 'ambient light sensor'],
  ['触覚フィードバック', 'haptic feedback'],
  ['触覚エンジン', 'Haptic Engine'],
  ['触覚・バレルロール対応', 'haptics & barrel roll'],
  ['バレルロール', 'barrel roll'],
  ['スクイーズ', 'squeeze'],
  ['ホバー非対応', 'no hover'],
  ['ホバー対応', 'hover supported'],
  ['ユニファイドメモリ', 'Unified memory'],
  ['メインメモリ共有', 'shared with main memory'],
  ['標準メモリ', 'standard memory'],
  ['標準ストレージ', 'standard storage'],
  ['外部ストレージ', 'external storage'],
  ['本体保存', 'internal storage'],
  ['垂直スロットローディング', 'Vertical slot-loading'],
  ['スロットローディング光学ドライブ', 'Slot-loading optical drive'],
  ['スロットローディング', 'Slot-loading'],
  ['トレイ式', 'Tray-loading'],
  ['光学ドライブ', 'optical drive'],
  ['カードスロット', 'card slot'],
  ['拡張スロット', 'expansion slots'],
  ['デュアル拡張ベイ', 'dual expansion bays'],
  ['デュアルバッテリーベイ対応', 'dual battery bays'],
  ['デュアルバッテリー対応', 'dual battery support'],
  ['グラフィックカード標準搭載', 'discrete graphics standard'],
  ['グラフィックカード', 'graphics card'],
  ['デコーダカード付属', 'decoder card included'],
  ['デコーダ搭載', 'decoder built in'],
  ['コンボカード', 'combo card'],
  ['フロントサイドバス採用', 'frontside bus'],
  ['フロントサイドバス', 'FSB'],
  ['および銅配線', '& copper interconnects'],
  ['水冷システム', 'liquid cooling'],
  ['コア水冷', '-core liquid-cooled'],
  ['水冷', 'liquid-cooled'],

  // 外部ディスプレイ・画面仕様・スタンド
  ['画面拡張デスクトップ標準対応', 'Extended desktop supported natively'],
  ['デュアルデジタルディスプレイ出力', 'Dual digital display output'],
  ['デュアルディスプレイ出力標準対応', 'Dual display output standard'],
  ['デュアルディスプレイ出力対応', 'Dual display output'],
  ['デュアルディスプレイ出力', 'Dual display output'],
  ['デュアルディスプレイ対応', 'Dual display support'],
  ['デュアル出力標準対応', 'Dual output standard'],
  ['外部ディスプレイ出力対応', ' external display output'],
  ['外部ディスプレイ出力', 'External display output'],
  ['外部ディスプレイ別売', 'External display sold separately'],
  ['ポート経由ミラーリング', 'port video mirroring'],
  ['ミラーリング出力', 'Video mirroring out'],
  ['ミラーリング対応', 'video mirroring'],
  ['本体を閉じた状態で', 'with lid closed '],
  ['タイミングコントローラ', 'timing controller'],
  ['リファレンスモード対応', 'Reference Modes'],
  ['コントラスト比', 'contrast ratio'],
  ['分割ローカルディミング', '-zone local dimming'],
  ['アダプティブリフレッシュレート', 'adaptive refresh rate'],
  ['フルスクリーン持続', 'full-screen sustained'],
  ['フルスクリーン', 'full-screen'],
  ['屋外ピーク', 'outdoor peak'],
  ['インチ表示領域', '-inch viewable'],
  ['インチキューブ', '-inch cube'],
  ['ドーム直径', 'Dome diameter'],
  ['画面幅', 'screen width'],
  ['アーム展開時', 'arm extended'],
  ['パネル単体', 'panel only'],
  ['スタンド含む', 'with stand'],
  ['スタンド別売', 'stand sold separately'],
  ['傾き・高さ調整スタンド構成', 'with tilt- & height-adjustable stand'],
  ['傾き調整スタンド構成', 'with tilt-adjustable stand'],
  ['マウントアダプタ構成', 'with mount adapter'],
  ['マウントアダプタ装着時', 'with mount adapter'],
  ['傾き・高さ調整スタンド', 'Tilt- & height-adjustable stand'],
  ['傾き調整スタンド', 'Tilt-adjustable stand'],
  ['標準ガラス・高さ調整', 'Standard glass · Height-adjustable'],
  ['標準ガラス・傾き調整', 'Standard glass · Tilt-adjustable'],
  ['高さ調整', 'Height-adjustable'],
  ['傾き調整', 'Tilt-adjustable'],
  ['マウントアダプタ', 'mount adapter'],
  ['磁気ワイヤレス充電モデル', 'Magnetic wireless charging'],
  ['磁気ワイヤレス充電', 'Magnetic wireless charging'],
  ['充電モデル', 'charging'],
  ['片面フラット磁気装着ボディ', 'Flat-edge magnetic attach body'],
  ['キャップ・片面フラット磁気保持対応', 'cap, flat-edge magnetic hold'],
  ['スライド式', 'Sliding '],
  ['光沢ホワイトポリカーボネート円筒ボディ', 'Glossy white cylindrical polycarbonate body'],
  ['マグネットキャップ', 'magnetic cap'],

  // 整備済品・一般ステータス・単位
  ['Apple公式 在庫あり', 'In Stock at Apple'],
  ['参考整備済相場（在庫なし）', 'Reference Refurbished Price (Out of Stock)'],
  ['参考整備済相場', 'Reference Refurbished Price'],
  ['在庫あり', 'In Stock'],
  ['在庫なし', 'Out of Stock'],
  ['整備済製品', 'Certified Refurbished'],
  ['税込・発売時最小構成', 'tax incl., base config at launch'],
  ['サポート終了', 'End of support'],
  ['提供地域のみ', 'where available'],
  ['常時表示非対応', 'no Always-On'],
  ['常時表示対応', 'Always-On display'],
  ['常時表示時', 'with Always-On'],
  ['常時表示', 'Always-On'],
  ['広視野角', 'Wide-angle '],
  ['広色域', 'Wide color'],
  ['高解像度ワイド', 'High-res widescreen'],
  ['レイトレーシングゲーム対応', 'hardware ray-tracing gaming'],
  ['オンデバイス', 'On-device '],
  ['音声コントロール', 'Voice Control'],
  ['音声コマンド', 'voice commands'],
  ['音声入力', 'voice input'],
  ['ソフトウェアアップデート対応', 'via software update'],
  ['ステレオペア時', 'when stereo-paired'],
  ['イヤホン・ケース', 'earbuds & case'],
  ['イヤホン各', 'each earbud '],
  ['ケース併用', 'with case'],
  ['ケース用', 'case'],
  ['低電力モードで最大', 'Up to '],
  ['ビデオ再生', 'video playback'],
  ['連続再生', 'continuous playback'],
  ['通常使用', 'normal use'],
  ['ブラウズ', 'web browsing'],
  ['展開時', 'Unfolded'],
  ['折りたたみ時', 'Folded'],
  ['折りたたみ', 'foldable'],
  ['サービス・復元用', 'service & restore'],
  ['サービス用', 'service'],
  ['上位標準・下位オプション', 'standard on upper tier, BTO on base'],
  ['上位標準・下位', 'upper tier standard, base '],
  ['中上位モデルは', 'mid/upper configs: '],
  ['全モデル標準搭載', 'standard on all models'],
  ['全モデルデュアル', 'dual on all models '],
  ['全モデル', 'all models'],
  ['上位構成', 'higher-tier config'],
  ['最上位', 'top-tier '],
  ['初期構成', 'initial config'],
  ['標準搭載', 'built in'],
  ['標準最大', 'standard up to '],
  ['選択可', 'configurable'],
  ['オプション', 'optional'],
  ['別売', 'sold separately'],
  ['同梱の', 'included '],
  ['同梱', 'included'],
  ['付属', 'included'],
  ['内蔵', 'built-in '],
  ['搭載の最終', '-equipped final '],
  ['採用の最終', ' final '],
  ['メモリ採用の最終', ' memory final '],
  ['最終モデル', 'final model'],
  ['従来比さらに薄型化', 'thinner profile'],
  ['専用コントローラ', 'dedicated controller'],
  ['コントローラ', 'controller'],
  ['クラスタ', 'cluster'],
  ['ソフトウェア', 'software'],
  ['ネットワーク', 'network'],
  ['デスクトップ', 'Desktop'],
  ['ポータブル', 'Portable'],
  ['タワー', 'Tower'],
  ['ラックマウント', 'Rackmount'],
  ['ラック', 'Rack'],
  ['ファンクション', 'function'],
  ['ギガビット', 'Gigabit'],
  ['モデム', 'modem'],
  ['シリアル', 'serial'],
  ['スキャナ', 'scanner'],
  ['フラッシュ', 'flash'],
  ['ノッチ', 'notch'],
  ['タンデム', 'Tandem '],
  ['マイクロ', 'micro-'],
  ['酸化物', 'oxide '],
  ['有機EL', 'OLED'],
  ['液晶', 'LCD'],
  ['ミニ', 'Mini-'],
  ['シュリンク版', 'die-shrink'],
  ['シングルコア有効化', 'single-core enabled'],
  ['デュアルコア', 'Dual-core'],
  ['シングルコア', 'Single-core'],
  ['高性能', 'performance'],
  ['高効率', 'efficiency'],
  ['アルミニウム', 'Aluminum'],
  ['アルミ', 'Aluminum'],
  ['ステンレススチール', 'Stainless Steel'],
  ['ステンレス', 'Stainless Steel'],
  ['チタニウム', 'Titanium'],
  ['セラミック', 'Ceramic'],
  ['ガラス', 'glass'],
  ['超広角カメラ', 'Ultra Wide camera'],
  ['メインカメラ', 'Main camera'],
  ['超広角', 'Ultra Wide'],
  ['広角', 'Wide'],
  ['望遠', 'Telephoto'],
  ['メイン', 'Main'],
  ['トリプル', 'Triple'],
  ['デュアル', 'Dual'],
  ['シングル', 'Single'],
  ['デュアルバンド', 'dual-band'],
  ['アダプティブ', 'Adaptive'],
  ['デジタル最大', 'digital up to '],
  ['デジタル出力', 'digital out'],
  ['デジタル', 'digital '],
  ['アナログ', 'analog '],
  ['ワイヤレスチップ', 'wireless chip'],
  ['ワイヤレス', 'wireless'],
  ['有線', 'wired'],
  ['充電器', 'charger'],
  ['充電ケース', 'Charging Case'],
  ['充電', 'charging'],
  ['電源', 'power'],
  ['カメラ', 'camera'],
  ['ディスプレイ', 'display'],
  ['スピーカー', 'speaker'],
  ['マイク', 'mic'],
  ['チップ搭載', ' chip'],
  ['チップ', 'chip'],
  ['コネクタ', 'connector'],
  ['ケーブル', 'cable'],
  ['アダプタ', 'adapter'],
  ['ドライブ', 'drive'],
  ['カード', 'card'],
  ['ピン', '-pin'],
  ['ポート構成', '-port config'],
  ['ポート非搭載', ' port omitted'],
  ['ポート搭載のすべての', '-port '],
  ['ポート', '-port'],
  ['端子', ' port'],
  ['ジャック', 'jack'],
  ['ケース', 'Case'],
  ['モデルのみ搭載', ' model only'],
  ['モデルは非対応', ' model not supported'],
  ['モデルのみ', ' model only'],
  ['モデルは', ' model: '],
  ['モデル搭載', ' model'],
  ['モデル', ' model'],
  ['構成は', ' config: '],
  ['構成', ' config'],
  ['出力非搭載', ' output omitted'],
  ['画面出力対応', ' display output'],
  ['出力', ' out'],
  ['表示', ' display'],
  ['設計', 'design'],
  ['採用', 'equipped'],
  ['改良型', 'improved '],
  ['向上', 'improved'],
  ['縮小', 'reduced'],
  ['容量制限', 'capacity limit'],
  ['標準化', 'standardized'],
  ['初対応', 'first supported'],
  ['非対応', 'Not supported'],
  ['非搭載', 'Not equipped'],
  ['非公開', 'Undisclosed'],
  ['対応', 'Supported'],
  ['搭載', 'equipped'],
  ['専用', 'only'],
  ['物理', 'physical '],
  ['前面', 'front '],
  ['背面', 'rear '],
  ['本体厚さ', 'thickness '],
  ['厚さ', 'thick '],
  ['高さ', 'height '],
  ['長さ', 'length '],
  ['直径', 'diameter '],
  ['対角', 'diagonal '],
  ['スクエア', 'square '],
  ['フラット', 'flat '],
  ['インナー', 'Inner '],
  ['アウター', 'Outer '],
  ['ピーク', 'peak'],
  ['持続', 'sustained'],
  ['標準', 'standard'],
  ['最大約', 'up to ~'],
  ['最大水深', 'max depth '],
  ['最大', 'up to '],
  ['合計約', 'total ~'],
  ['合計', 'total '],
  ['計', 'total '],
  ['約', '~'],
  ['以上は', '+: '],
  ['以上の', '+ '],
  ['以上', '+'],
  ['以降での', '+ '],
  ['以降で有効化', '+ enabled'],
  ['以降は', '+: '],
  ['以降', '+'],
  ['との組み合わせ時', ' when paired'],
  ['接続時', ' when connected'],
  ['装着時', ' attached'],
  ['オン時', ' when on'],
  ['オン', ' on'],
  ['オフ', ' off'],
  ['有効時', ' enabled'],
  ['有効化', ' enabled'],
  ['への変更', ' transition'],
  ['全世代', 'all generations'],
  ['世代比', ' gen: '],
  ['世代', ' gen'],
  ['初代', '1st-gen '],
  ['初期', 'early '],
  ['上位', 'upper '],
  ['新しい', 'new '],
  ['公式', 'Official'],
  ['共有', 'shared'],
  ['独立', 'independent'],
  ['高速応答', 'fast-response'],
  ['高速', 'high-speed '],
  ['遠距離', 'far-field '],
  ['低音', 'bass'],
  ['サラウンド', 'surround'],
  ['ビデオ出力', 'video out'],
  ['ビデオ', 'video'],
  ['動画対応', 'video'],
  ['動画', 'video'],
  ['ズーム', 'zoom'],
  ['ピクセル', 'pixels'],
  ['グレード', 'grade '],
  ['バス', 'bus'],
  ['キー', 'key'],
  ['タップ', 'tap'],
  ['押す', 'press'],
  ['刻印', 'engraving'],
  ['フリー', '-free'],
  ['ベース', 'base'],
  ['ハブ', 'hub'],
  ['ベイ', 'bay'],
  ['層対応', '-layer'],
  ['層', '-layer'],
  ['周波', '-frequency'],
  ['等級', ' rated'],
  ['規格', ' standard '],
  ['耐水', 'water resistant'],
  ['防塵', 'dust resistant'],
  ['本体', 'unit'],
  ['外部', 'external '],
  ['内部', 'internal '],
  ['別', ' separate'],
  ['または', ' or '],
  ['および', ' & '],
  ['ほか', 'etc.'],
  ['など', 'etc.'],
  ['含む', 'incl.'],
  ['系', ' series'],
  ['製', ' '],
  ['用', ' for '],
  ['比', ' vs '],
  ['超', '+'],
  ['各', 'each '],
  ['可', 'supported'],
];

const SORTED_SPEC_PHRASE_PAIRS: ReadonlyArray<readonly [string, string]> = [...RAW_SPEC_PHRASE_PAIRS].sort(
  (a, b) => b[0].length - a[0].length,
);

/**
 * 任意のスペック値・説明文を自然な英語へ変換
 */
export function translateSpecValueEn(val: string): string {
  if (!val || val === '—' || val === '-') return val;
  if (CAMPAIGN_EXACT_EN[val]) return CAMPAIGN_EXACT_EN[val];
  if (val === '共通 (本体仕様参照)') return 'Standard (See device specs)';
  if (val === '非対応') return 'Not supported';
  if (val === '対応') return 'Supported';
  if (val === '非搭載') return 'None';
  if (val === '非公開') return 'Undisclosed';
  if (val === '専用チップ') return 'Custom Silicon';

  let out = val
    // 発売経過期間
    .replace(/（発売予定）/g, ' (Upcoming)')
    .replace(/（発売から1ヶ月未満）/g, ' (< 1 mo since launch)')
    .replace(/（発売から(\d+)年(\d+)ヶ月）/g, ' ($1 yr $2 mo since launch)')
    .replace(/（発売から(\d+)年）/g, ' ($1 yr since launch)')
    .replace(/（発売から(\d+)ヶ月）/g, ' ($1 mo since launch)')
    // 年月日・世代・数値単位パターン
    .replace(/(\d{4})年(\d{1,2})月(\d{1,2})日/g, '$1-$2-$3')
    .replace(/(\d{4})年(\d{1,2})月改定の上位モデルで標準搭載/g, 'standard on upper model revised $1-$2')
    .replace(/(\d{4})年(\d{1,2})月改定版は/g, '$1-$2 revision: ')
    .replace(/(\d{4})年(\d{1,2})月改定/g, 'revised $1-$2')
    .replace(/(\d{4})年(\d{1,2})月以降は/g, 'from $1-$2: ')
    .replace(/(\d{4})年(\d{1,2})月より/g, 'from $1-$2 ')
    .replace(/(\d{4})年(\d{1,2})月容量倍増モデル/g, '$1-$2 doubled-storage model')
    .replace(/(\d{4})年(\d{1,2})月上位モデルに/g, '$1-$2 upper model ')
    .replace(/(\d{4})年(\d{1,2})月追加/g, 'added $1-$2')
    .replace(/(\d{4})年(\d{1,2})月/g, '$1-$2')
    .replace(/(\d{4})年発売/g, 'Released $1')
    .replace(/(\d{4})年/g, '$1')
    .replace(/第(\d+)〜第(\d+)世代/g, (_, a, b) => `${ordinalEn(Number(a))}–${ordinalEn(Number(b))} gen`)
    .replace(/第(\d+)・第(\d+)世代/g, (_, a, b) => `${ordinalEn(Number(a))} & ${ordinalEn(Number(b))} gen`)
    .replace(/第(\d+)世代以降/g, (_, n) => `${ordinalEn(Number(n))} gen & later`)
    .replace(/第(\d+)世代/g, (_, n) => `${ordinalEn(Number(n))} gen`)
    .replace(/(\d+(?:\.\d+)?)インチ/g, '$1-inch')
    .replace(/(\d+(?:\.\d+)?)型/g, '$1-inch')
    .replace(/(\d+)コアCPU/g, '$1-core CPU')
    .replace(/(\d+)コアGPU/g, '$1-core GPU')
    .replace(/Neural Engine\s*(\d+)コア/g, '$1-core Neural Engine')
    .replace(/(\d+)コア/g, '$1-core')
    .replace(/(\d+)万ピクセル/g, (_, n) => `${(Number(n) / 100).toFixed(Number(n) % 100 === 0 ? 0 : 1)}M pixels`)
    .replace(/(\d+)億色/g, (_, n) => `${Number(n) / 10}B colors`)
    .replace(/(\d+)色キャンディカラー/g, '$1 candy colors')
    .replace(/(\d+)色カラー/g, '$1 colors')
    .replace(/(\d+)平方mm/g, '$1 sq mm')
    .replace(/平方/g, 'sq ')
    .replace(/(\d+)度/g, '$1° ')
    .replace(/(\d+)メートルで最大(\d+)分間/g, 'up to $1m for $2 min')
    .replace(/(\d+)メートル/g, '$1m')
    .replace(/(\d+)分間/g, '$1 min')
    .replace(/(\d+)分割ローカルディミング/g, '$1-zone local dimming')
    .replace(/(\d+)分約(\d+)%/g, '~$2% in $1 min')
    .replace(/(\d+)分最大(\d+)%/g, 'up to $2% in $1 min')
    .replace(/(\d+)分で約(\d+)%/g, '~$2% in $1 min')
    .replace(/(\d+)分で(\d+)%/g, '$2% in $1 min')
    .replace(/約(\d+)分で/g, 'in ~$1 min ')
    .replace(/(\d+)分で/g, 'in $1 min ')
    .replace(/(\d+)時間/g, '$1 hrs')
    .replace(/(\d+(?:\.\d+)?)時間/g, '$1 hrs')
    .replace(/(\d{1,2})月改定/g, 'revised Month $1')
    .replace(/(\d{1,2})月/g, 'Month $1 ')
    .replace(/(\d+)分/g, '$1 min')
    .replace(/(\d+)日/g, '$1 days')
    .replace(/(\d+)個入り/g, '$1-Pack')
    .replace(/(\d+)個装着時/g, 'with $1 installed ')
    .replace(/(\d+)個/g, '$1 pcs')
    .replace(/(\d+)台対応/g, 'up to $1 displays')
    .replace(/(\d+)台/g, '$1 units')
    .replace(/(\d+)基含む/g, 'incl. $1')
    .replace(/(\d+)基/g, '×$1')
    .replace(/(\d+(?:\.\d+)?)倍/g, '$1x');

  // フレーズ辞書を長い順にソートして一度だけ構築し順次適用
  for (const [ja, en] of SORTED_SPEC_PHRASE_PAIRS) {
    if (out.includes(ja)) {
      out = out.split(ja).join(en);
    }
  }

  // 残った助詞・接続語のクリーンアップ
  out = out
    .replace(/を搭載した/g, ' with ')
    .replace(/をequippedした/g, ' with ')
    .replace(/に標準搭載/g, ' standard')
    .replace(/でプレビューSupported/g, ' hover preview')
    .replace(/当初/g, 'initially ')
    .replace(/追加/g, ' added')
    .replace(/改定/g, ' revised')
    .replace(/発売/g, 'launch')
    .replace(/時間/g, ' hrs')
    .replace(/最大/g, 'up to ')
    .replace(/第(\d+)/g, (_, n) => ordinalEn(Number(n)))
    .replace(/もSupported/g, ' also supported')
    .replace(/([A-Za-z0-9)])化/g, '$1')
    .replace(/化/g, '')
    .replace(/([A-Za-z0-9)])と([A-Za-z0-9(])/g, '$1 & $2')
    .replace(/([A-Za-z0-9)])で([A-Za-z0-9(])/g, '$1 at $2')
    .replace(/([A-Za-z0-9)])は([A-Za-z0-9(])/g, '$1: $2')
    .replace(/([A-Za-z0-9)])に([A-Za-z0-9(])/g, '$1 to $2')
    .replace(/([A-Za-z0-9)])の([A-Za-z0-9(])/g, '$1 $2')
    .replace(/([A-Za-z0-9)])を([A-Za-z0-9(])/g, '$1 $2');

  out = normalizeJaPunctuationToEn(out)
    .replace(/\b(\d+(?:st|nd|rd|th)\s+gen)([A-Za-z])/g, '$1 $2')
    .replace(/([A-Za-z0-9%])Supported\b/g, '$1 supported')
    .replace(/\bApple\s+Apple\b/g, 'Apple')
    .replace(/\bSOS\s+SOS\b/g, 'SOS')
    .replace(/\bup to\s+up to\b/gi, 'up to')
    .replace(/\bhrs\s+hrs\b/gi, 'hrs')
    .replace(/Supported\s*\(([^)]+)\)/g, 'Supported ($1)')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return out;
}

/**
 * SKU ラベルの英訳
 */
export function translateSkuLabelEn(label: string): string {
  if (!label) return label;
  if (label === '標準') return 'Standard';
  return translateSpecValueEn(label);
}

/**
 * Apple 認定整備済製品タイトルの英訳
 */
export function translateRefurbTitleEn(title: string): string {
  if (!title) return title;
  let out = translateProductNameEn(title)
    .replace(/\[整備済製品\]/g, '[Certified Refurbished]')
    .replace(/（整備済製品）/g, '(Certified Refurbished)')
    .replace(/整備済製品/g, 'Certified Refurbished');
  return translateSpecValueEn(out);
}

/**
 * キャンペーン・注意事項・除外理由テキストの英訳
 */
export function translateCampaignTextEn(text: string | null | undefined): string {
  if (!text) return text ?? '';
  const trimmed = text.trim();
  if (CAMPAIGN_EXACT_EN[trimmed]) return CAMPAIGN_EXACT_EN[trimmed];
  return translateSpecValueEn(trimmed);
}

/**
 * 価格改定履歴の出典・備考（pt.source / pt.note）の完全英訳
 */
export function translatePriceHistoryNoteEn(text: string | null | undefined): string {
  if (!text) return '';
  const trimmed = text.trim();
  if (/^https?:\/\/\S+$/.test(trimmed)) return trimmed;
  let s = translateProductNameEn(trimmed)
    .replace(/一斉値上げ/g, 'bulk price hike')
    .replace(/再値上げ/g, 'additional price hike')
    .replace(/値上げ/g, 'price hike')
    .replace(/値下げ/g, 'price cut')
    .replace(/円安/g, 'weak yen')
    .replace(/円高/g, 'strong yen')
    .replace(/メモリ等部材コスト高騰/g, 'rising memory & component costs')
    .replace(/メモリ価格高騰/g, 'rising memory costs')
    .replace(/この時点では据え置き/g, 'unchanged at this time')
    .replace(/据え置き/g, 'unchanged')
    .replace(/米国価格/g, 'U.S. price')
    .replace(/米国/g, 'U.S. ')
    .replace(/既存モデル/g, 'existing models ')
    .replace(/既存/g, 'existing ')
    .replace(/新機種/g, 'new model ')
    .replace(/異例の/g, 'unusual ')
    .replace(/による/g, ' due to ')
    .replace(/に伴う/g, ' following ')
    .replace(/と報道/g, ' reported')
    .replace(/販売終了/g, 'discontinued')
    .replace(/一律/g, 'flat ')
    .replace(/実施/g, 'effective');
  s = translateSpecValueEn(s);
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(s)) {
    s = s
      .replace(/\([^)]*[\u3040-\u30ff\u3400-\u9fff][^)]*\)/g, '')
      .replace(/[\u3040-\u30ff\u3400-\u9fff]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.)/])/g, '$1')
      .replace(/^[\s·/:,-]+|[\s·/:,-]+$/g, '')
      .trim();
  }
  return s;
}

// スペック拡充モジュール: AppleDB (data/cache/appledb-main.json) の自動マッピング ＋ data/specs/ のマスター辞書を
// products の各製品 specs へ統合する（ビルド時に scripts/build-products.mjs から呼び出し）。
//
// 追加される specs キー（すべて文字列。値が無い項目は付与しない → フロントで自動非表示）
//   チップ・AI・OS : soc / cpu / gpu / process / cpuCores / gpuCores / neuralEngine / ramBandwidth / appleIntelligence / osInitial / osLatest
//   ディスプレイ   : displaySize / resolution / refreshRate / brightness / alwaysOn / frontBio / material / frontGlass / pencil
//   カメラ・操作系 : rearCamera / zoom / video / frontCamera / controls / audio
//   端子・通信     : portSpeed / externalDisplay / charging / simSpec / wireless / extras
//   TV & Home      : speakerConfig / spatialAudio / smartHomeHub / envSensor / hdmiEthernet / remoteSpec
//   AirTag         : uwbPrecision / speakerSpec / waterResistance / batteryType
//   Apple Pencil   : pressureSensitivity / tiltSensitivity / hoverSupport / pencilGestures / chargingPairing / compatibleIpads
//   Display        : displayCameraAudio / thunderboltPower
//   サイズ・電池   : dimensions / batteryLife
//   技術仕様       : board / arch / releaseDate （identifier / modelNumbers は既存）
import { CHIPS, resolveChipKey } from '../data/specs/chips.mjs';
import { IPHONE_SPECS } from '../data/specs/iphone.mjs';
import { MAC_SPECS } from '../data/specs/mac.mjs';
import { IPAD_SPECS } from '../data/specs/ipad.mjs';
import { INTEL_POWERPC_MAC_SPECS } from '../data/specs/intel-mac.mjs';
import { PPC_MAC_SPECS, PPC_MAC_PRACTICAL_SPECS } from '../data/specs/ppc-mac.mjs';
import { WATCH_SPECS, AIRPODS_SPECS } from '../data/specs/watch-airpods.mjs';
import { TV_HOME_SPECS, ACCESSORIES_SPECS, VISION_SPECS } from '../data/specs/tv-home-accessories.mjs';

/** マスター辞書の短縮キー → specs の正式キー */
const KEYMAP = {
  sz: 'displaySize', res: 'resolution', hz: 'refreshRate', nit: 'brightness', aod: 'alwaysOn', front: 'frontBio',
  mat: 'material', fg: 'frontGlass', pen: 'pencil',
  cam: 'rearCamera', zoom: 'zoom', vid: 'video', fcam: 'frontCamera', ctl: 'controls', aud: 'audio',
  port: 'portSpeed', ext: 'externalDisplay', chg: 'charging', sim: 'simSpec', wl: 'wireless', ex: 'extras',
  dim: 'dimensions', wt: 'weight', gpu: 'gpuCores', bl: 'batteryLife', os0: 'osInitial', os1: 'osLatest', ai: 'appleIntelligence',
  cpuSpec: 'cpu', gpuSpec: 'gpu', proc: 'process', cpuCoresSpec: 'cpuCores', ramSpec: 'ram',
  // TV & Home
  spk: 'speakerConfig', spat: 'spatialAudio', hub: 'smartHomeHub', sens: 'envSensor', hdmi: 'hdmiEthernet', rem: 'remoteSpec',
  // AirTag
  uwb: 'uwbPrecision', aspeaker: 'speakerSpec', ipr: 'waterResistance', btype: 'batteryType',
  // Apple Pencil
  pres: 'pressureSensitivity', tilt: 'tiltSensitivity', hov: 'hoverSupport', pgest: 'pencilGestures', pcharg: 'chargingPairing', pipad: 'compatibleIpads',
  // Display
  dcam: 'displayCameraAudio', tbpow: 'thunderboltPower',
};

const DISCRETE_MAC_SPECS = {
  ...PPC_MAC_SPECS,
  ...INTEL_POWERPC_MAC_SPECS,
};

const MASTER = {
  iPhone: IPHONE_SPECS,
  Mac: { ...PPC_MAC_PRACTICAL_SPECS, ...MAC_SPECS },
  iPad: IPAD_SPECS,
  'Apple Watch': WATCH_SPECS,
  AirPods: AIRPODS_SPECS,
  'TV & Home': TV_HOME_SPECS,
  'アクセサリ': ACCESSORIES_SPECS,
  Vision: VISION_SPECS,
};

const unique = (arr) => [...new Set(arr.filter(Boolean))];

/** 'XコアCPU' など AppleDB 由来の個別構成数があれば、チップ辞書の複数バリエーションから該当構成を選ぶ */
function pickVariant(text, count) {
  if (!text) return undefined;
  const parts = String(text).split(' / ');
  if (parts.length < 2 || !count) return text;
  return parts.find((p) => p.startsWith(`${count}コア`)) ?? text;
}

function findDevices(product, db) {
  const ids = String(product.specs.identifier ?? '').split(';').map((s) => s.trim()).filter(Boolean);
  const byId = db.filter((d) => d.identifier?.length && ids.some((i) => d.identifier.includes(i)));
  if (byId.length) return byId;
  const byModel = db.filter((d) => d.model?.length && ids.some((i) => d.model.includes(i)));
  if (byModel.length) return byModel;
  return db.filter((d) => d.identifier?.length && d.name === product.name);
}

function inferMaterialAndFrontGlass(product, s) {
  const id = product.id;
  const name = product.name || '';
  const rel = product.releaseDate || '';

  if (product.category === 'iPhone') {
    if (!s.frontGlass) {
      if (/^iphone-(17|18|air|duo)/.test(id)) s.frontGlass = 'Ceramic Shield 2（耐擦傷性能3倍・反射低減コーティング）';
      else if (/^iphone-(12|13|14|15|16)/.test(id) && !/se/.test(id)) s.frontGlass = 'Ceramic Shield 前面';
      else if (rel >= '2014-09-01') s.frontGlass = 'Ion-X強化ガラス（耐指紋性撥油コーティング）';
      else s.frontGlass = 'アルミノケイ酸強化ガラス';
    }
    if (!s.material) {
      if (/^iphone-(15-pro|16-pro|air|duo)/.test(id)) s.material = 'チタニウムフレーム + ガラス';
      else if (/^iphone-(x|xs|11-pro|12-pro|13-pro|14-pro)/.test(id)) s.material = 'ステンレススチールフレーム + ガラス';
      else if (/^iphone-5c$/.test(id) || /^iphone-3g/.test(id)) s.material = 'ポリカーボネート筐体';
      else if (/^iphone-4/.test(id)) s.material = 'ステンレススチールフレーム + 前背面ガラス';
      else s.material = 'アルミニウム筐体';
    }
  } else if (product.category === 'iPad') {
    if (!s.material) s.material = 'アルミニウムユニボディ筐体';
    if (!s.frontGlass) {
      if (/ipad-pro.*(m4|m5)/i.test(id)) s.frontGlass = '標準ガラス（反射防止コーティング）/ 1TB・2TBはNano-textureガラス選択可';
      else if (/ipad-(pro|air)/i.test(id) && rel >= '2014-10-01') s.frontGlass = 'フルラミネーション・反射防止コーティングガラス';
      else s.frontGlass = '耐指紋性撥油コーティング前面ガラス';
    }
  } else if (product.category === 'Mac') {
    if (!s.material && rel >= '2008-10-01') {
      s.material = 'アルミニウムエンクロージャ';
    }
    if (!s.frontGlass && /^(MacBook|iMac)/i.test(name) && rel >= '2022-01-01') {
      s.frontGlass = /MacBook Pro|iMac \(24-inch, M4/i.test(name) && rel >= '2024-10-01'
        ? '標準ディスプレイ（Nano-textureディスプレイ選択可）'
        : '反射防止コーティングディスプレイ';
    }
  } else if (product.category === 'Apple Watch') {
    const mats = unique((product.skus ?? []).map((k) => k.caseMaterial).filter(Boolean));
    if (mats.length && !s.material) {
      s.material = mats.join(' / ');
    }
    if (!s.frontGlass) {
      if (mats.length === 1 && mats[0] === 'アルミニウム') s.frontGlass = 'Ion-X前面ガラス';
      else if (mats.length === 1) s.frontGlass = 'サファイアクリスタル前面ディスプレイ';
      else if (mats.length > 1) s.frontGlass = 'Ion-X前面ガラス（アルミ）/ サファイアクリスタル（上位素材）';
    }
  }
}

function extractSingleCoreHint(product, kind) {
  const re = kind === 'cpu' ? /(?<![,\d])(\d+)コアCPU/ : /(?<![,\d])(\d+)コアGPU/;
  const fromSoc = String(product.specs?.soc ?? '').match(re)?.[1];
  if (fromSoc) return fromSoc;
  const skuNotes = (product.skus ?? [])
    .flatMap((sk) => [sk.note, ...(sk.priceHistory ?? []).map((h) => h.note)])
    .filter(Boolean);
  const counts = unique(skuNotes.map((n) => String(n).match(re)?.[1]).filter(Boolean));
  return counts.length === 1 ? counts[0] : undefined;
}

function formatSoCGpu(rawGpuCores, chipKey, chip) {
  if (!rawGpuCores) return undefined;
  const raw = String(rawGpuCores).trim();
  if (/PowerVR|内蔵GPU|GeForce|Radeon|Intel/i.test(raw)) return raw;
  const cleaned = raw.replace(/（Apple設計）/g, '').trim();
  const withGpuWord = cleaned.includes('GPU') ? cleaned : `${cleaned}GPU`;
  if (chip?.gpuArch) {
    return `${withGpuWord}（${chip.gpuArch}）`;
  }
  if (/^M\d/i.test(chipKey || '')) {
    return chip?.rt ? `${withGpuWord}（ハードウェアアクセラレーテッドレイトレーシング対応）` : withGpuWord;
  }
  if (/^A\d/i.test(chipKey || '')) {
    return chip?.rt ? `Apple ${withGpuWord}（ハードウェアアクセラレーテッドレイトレーシング対応）` : `Apple ${withGpuWord}`;
  }
  return withGpuWord;
}

export function enrichProductSpecs(product, db) {
  const s = product.specs;
  const put = (k, v) => {
    if (v === undefined || v === null || v === '') return;
    s[k] = v;
  };

  // ① AppleDB 自動マッピング（旧世代・レガシー機種を含む全製品）
  const devs = findDevices(product, db);
  if (devs.length) {
    put('board', unique(devs.flatMap((d) => [].concat(d.board ?? []))).join(', '));
    put('arch', unique(devs.map((d) => d.arch)).join(', '));
    const models = unique(devs.flatMap((d) => d.model ?? []));
    if (models.length) put('modelNumbers', models.slice(0, 8).join(', '));
    if (!s.identifier) put('identifier', unique(devs.flatMap((d) => d.identifier ?? [])).join(';'));
    if (!s.soc) {
      const devSoc = devs.find((d) => d.soc)?.soc;
      const devSocStr = Array.isArray(devSoc) ? devSoc.join(' + ') : devSoc;
      if (devSocStr && !/Intel|Pentium|PowerPC/i.test(devSocStr)) {
        put('soc', devSocStr);
      }
    }
  }
  put('releaseDate', product.releaseDate);

  // ①-b Intel / PowerPC Mac 専用マスター（SoC は非該当とし、正式 CPU 型番・GPU・プロセスを設定）
  const discreteMac = product.category === 'Mac' ? DISCRETE_MAC_SPECS[product.id] : null;
  if (discreteMac) {
    delete s.soc;
    put('cpu', discreteMac.cpu);
    put('gpu', discreteMac.gpu);
    put('process', discreteMac.proc);
    put('appleIntelligence', '非対応');
  }

  // ② チップ辞書（Apple Silicon / SoC 搭載機の製造プロセス・コア数・Neural Engine・メモリ帯域・Apple Intelligence）
  const rawSocForResolve = Array.isArray(s.soc) ? s.soc[0] : s.soc;
  const devSocRaw = devs.find((d) => d.soc)?.soc;
  const devSocCandidate = Array.isArray(devSocRaw) ? devSocRaw[0] : devSocRaw;
  const chipKey = !discreteMac
    ? resolveChipKey(rawSocForResolve) ??
      (devSocCandidate && !/Intel|Pentium|PowerPC/i.test(String(devSocCandidate)) ? resolveChipKey(devSocCandidate) : null)
    : null;
  const chip = chipKey ? CHIPS[chipKey] : null;
  if (chip) {
    const cpuN = extractSingleCoreHint(product, 'cpu');
    const gpuN = extractSingleCoreHint(product, 'gpu');
    put('process', chip.process && chip.process !== '—' ? chip.process : undefined);
    if (product.category !== 'アクセサリ') {
      put('cpuCores', pickVariant(chip.cpu, cpuN));
      if (!/HomePod/i.test(product.name || '')) {
        put('gpuCores', pickVariant(chip.gpu, gpuN));
      }
      put('neuralEngine', chip.ne);
      put('ramBandwidth', chip.bw ? `ユニファイドメモリ ${chip.bw}` : undefined);
    }
  }
  if (['iPhone', 'iPad', 'Mac', 'Vision'].includes(product.category)) {
    if (chip) put('appleIntelligence', chip.ai === true ? '対応' : '非対応');
    else if (discreteMac || /Intel|Pentium|PowerPC/i.test(String(s.cpu ?? s.soc ?? ''))) put('appleIntelligence', '非対応');
  }

  // ③ マスター辞書（実用スペック。辞書の値が最優先）
  const master = MASTER[product.category]?.[product.id];
  if (master) {
    for (const [short, value] of Object.entries(master)) {
      const key = KEYMAP[short];
      if (!key) continue;
      if (key === 'appleIntelligence') {
        s.appleIntelligence = String(value);
        continue;
      }
      put(key, String(value));
    }
  }

  // Intel Pentium M 等のディスクリート CPU 搭載機（Apple TV 第1世代など）は SoC を空に保つ
  if (s.cpu && /Intel|Pentium|PowerPC/i.test(String(s.cpu))) {
    delete s.soc;
  }

  // ②-b Apple Silicon / SoC 機の GPU（グラフィックス）表記を生成（マスター辞書で gpu コア数指定時は強制再生成）
  const hasMasterGpuCores = Boolean(master && master.gpu && !master.gpuSpec);
  if (
    (!s.gpu || hasMasterGpuCores) &&
    (s.soc || chipKey) &&
    product.category !== 'アクセサリ' &&
    product.category !== 'AirPods' &&
    !/HomePod/i.test(product.name || '')
  ) {
    const formattedGpu = formatSoCGpu(s.gpuCores, chipKey, chip);
    put('gpu', formattedGpu);
  }

  // ④ 筐体素材・前面ガラスの自動補完
  inferMaterialAndFrontGlass(product, s);
  if ((master?.sz || !s.display) && s.displaySize) s.display = s.displaySize;
  if (!s.ports && (s.portSpeed || s.chargingPairing || s.charging)) s.ports = s.portSpeed || s.chargingPairing || s.charging;
  if (!s.battery && (s.batteryLife || s.batteryType)) s.battery = s.batteryLife || s.batteryType;
  if (product.category === 'Vision' && !s.ram) s.ram = '16GB';

  return product;
}

export function hasMasterSpec(product) {
  if (!product || !product.id) return false;
  if (MASTER[product.category]?.[product.id]) return true;
  if (product.category === 'Mac' && DISCRETE_MAC_SPECS[product.id]) return true;
  return false;
}

function requiresBuiltInDisplaySize(product) {
  const cat = product?.category;
  const name = String(product?.name ?? '');
  if (['iPhone', 'iPad', 'Apple Watch', 'Vision'].includes(cat)) return true;
  if (cat === 'Mac' && /^(MacBook|iMac|PowerBook|iBook|eMac)/i.test(name)) return true;
  if (cat === 'アクセサリ' && /Display/i.test(name)) return true;
  if (cat === 'TV & Home' && /HomeView/i.test(name)) return true;
  return false;
}

function inspectCurrentProductCompleteness(product) {
  if (!product || product.isDiscontinued) return null;
  const s = product.specs ?? {};
  const skus = Array.isArray(product.skus) ? product.skus : [];
  const missingFields = [];

  const validPricedSkus = skus.filter((sk) => {
    if (!sk || sk.isDiscontinued) return false;
    const hasHistoryJpy =
      Array.isArray(sk.priceHistory) &&
      sk.priceHistory.some((pt) => typeof pt?.appleStorePrice === 'number' && pt.appleStorePrice > 0);
    const hasCarrierAppleJpy =
      typeof sk.carriers?.apple?.currentPrice === 'number' && sk.carriers.apple.currentPrice > 0;
    return hasHistoryJpy || hasCarrierAppleJpy;
  });

  if (validPricedSkus.length === 0) {
    missingFields.push('validPricedSku');
  }
  if (requiresBuiltInDisplaySize(product) && (!s.displaySize || s.displaySize === '—')) {
    missingFields.push('displaySize');
  }
  if (!s.weight || s.weight === '—') {
    missingFields.push('weight');
  }
  if (['iPhone', 'iPad', 'Mac', 'Apple Watch', 'Vision'].includes(product.category) && !s.soc && !s.cpu) {
    missingFields.push('soc/cpu');
  }

  if (missingFields.length === 0) return null;
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    releaseDate: product.releaseDate ?? null,
    isDiscontinued: false,
    missingFields,
  };
}

export function enrichAllProducts(products, db) {
  const devices = Array.isArray(db) ? db : [];
  let withMaster = 0;
  const missingMasterProducts = [];
  const incompleteCurrentProducts = [];

  for (const p of products) {
    enrichProductSpecs(p, devices);
    if (hasMasterSpec(p)) {
      withMaster++;
    } else {
      missingMasterProducts.push({
        id: p.id,
        name: p.name,
        category: p.category,
        releaseDate: p.releaseDate ?? null,
        isDiscontinued: Boolean(p.isDiscontinued),
      });
    }
    const incomplete = inspectCurrentProductCompleteness(p);
    if (incomplete) {
      incompleteCurrentProducts.push(incomplete);
    }
  }
  return {
    withMaster,
    total: products.length,
    missingMasterProducts,
    incompleteCurrentProducts,
  };
}

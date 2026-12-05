// Intel Mac (2006〜2020: 全160機種) および PowerPC Mac (1998〜2005: 全22機種) の
// 正式CPU型番（SKU・コア/スレッド数・ベースクロック・主なCTO構成）・GPU型番（内蔵GPU＋外部dGPU・VRAM容量）・製造プロセス辞書
// ※ これらのモデルでは SoC 欄は非該当（undefined）とし、CPU 行・GPU 行に正確なハードウェア仕様を分離出力する。

export const INTEL_POWERPC_MAC_SPECS = {
  // ======================== PowerPC G3 / G4 / G5 (1998〜2005) ========================
  'imac-revision-a': {
    cpu: 'PowerPC 750 (G3, 1C, 233MHz)',
    gpu: 'ATI Rage IIc (2MB SGRAM)',
    proc: '250nm',
  },
  'imac-revision-b': {
    cpu: 'PowerPC 750 (G3, 1C, 233MHz)',
    gpu: 'ATI Rage Pro Turbo (6MB SGRAM)',
    proc: '250nm',
  },
  'imac-1999': {
    cpu: 'PowerPC 750 (G3, 1C, 266MHz / 333MHz)',
    gpu: 'ATI Rage Pro Turbo (6MB SGRAM)',
    proc: '250nm / 200nm',
  },
  'imac-slot-loading': {
    cpu: 'PowerPC 750 (G3, 1C, 350MHz / 400MHz)',
    gpu: 'ATI Rage 128 VR (8MB SDRAM)',
    proc: '200nm',
  },
  'imac-summer-2000': {
    cpu: 'PowerPC 750 / 750CX (G3, 1C, 350MHz / 400MHz / 450MHz / 500MHz)',
    gpu: 'ATI Rage 128 Pro (8MB SDRAM)',
    proc: '180nm',
  },
  'imac-early-2001': {
    cpu: 'PowerPC 750CX / 750CXe (G3, 1C, 400MHz / 500MHz / 600MHz)',
    gpu: 'ATI Rage 128 Pro (8MB SDRAM) / Rage 128 Ultra (16MB SDRAM)',
    proc: '180nm',
  },
  'imac-summer-2001': {
    cpu: 'PowerPC 750CXe (G3, 1C, 500MHz / 600MHz / 700MHz)',
    gpu: 'ATI Rage 128 Ultra (16MB SDRAM)',
    proc: '180nm',
  },
  'imac-flat-panel': {
    cpu: 'PowerPC 7450 (G4, 1C, 700MHz / 800MHz)',
    gpu: 'NVIDIA GeForce2 MX (32MB DDR SDRAM)',
    proc: '180nm',
  },
  'imac-17-inch-flat-panel': {
    cpu: 'PowerPC 7445 (G4, 1C, 800MHz)',
    gpu: 'NVIDIA GeForce4 MX (32MB DDR SDRAM)',
    proc: '180nm',
  },
  'imac-15-inch-early-2003': {
    cpu: 'PowerPC 7450 (G4, 1C, 800MHz)',
    gpu: 'NVIDIA GeForce2 MX (32MB DDR SDRAM)',
    proc: '180nm',
  },
  'imac-17-inch': {
    cpu: 'PowerPC 7455 (G4, 1C, 1.0GHz)',
    gpu: 'NVIDIA GeForce4 MX (64MB DDR SDRAM)',
    proc: '180nm',
  },
  'imac-15-inch-usb-2-0': {
    cpu: 'PowerPC 7455 (G4, 1C, 1.0GHz)',
    gpu: 'NVIDIA GeForce4 MX (32MB DDR SDRAM)',
    proc: '180nm',
  },
  'imac-17-inch-usb-2-0': {
    cpu: 'PowerPC 7455 (G4, 1C, 1.25GHz)',
    gpu: 'NVIDIA GeForce FX 5200 Ultra (64MB DDR SDRAM)',
    proc: '180nm',
  },
  'imac-20-inch-usb-2-0': {
    cpu: 'PowerPC 7455 (G4, 1C, 1.25GHz)',
    gpu: 'NVIDIA GeForce FX 5200 Ultra (64MB DDR SDRAM)',
    proc: '180nm',
  },
  'imac-g5-17-inch': {
    cpu: 'PowerPC 970fx (G5, 1C, 1.6GHz / 1.8GHz)',
    gpu: 'NVIDIA GeForce FX 5200 Ultra (64MB DDR SDRAM)',
    proc: '90nm',
  },
  'imac-g5-20-inch': {
    cpu: 'PowerPC 970fx (G5, 1C, 1.8GHz)',
    gpu: 'NVIDIA GeForce FX 5200 Ultra (64MB DDR SDRAM)',
    proc: '90nm',
  },
  'mac-mini-early-2005': {
    cpu: 'PowerPC 7447A (G4, 1C, 1.25GHz / 1.42GHz)',
    gpu: 'ATI Radeon 9200 (32MB DDR SDRAM)',
    proc: '130nm',
  },
  'imac-g5-17-inch-als': {
    cpu: 'PowerPC 970fx (G5, 1C, 1.8GHz / 2.0GHz)',
    gpu: 'ATI Radeon 9600 (128MB DDR SDRAM)',
    proc: '90nm',
  },
  'imac-g5-20-inch-als': {
    cpu: 'PowerPC 970fx (G5, 1C, 2.0GHz)',
    gpu: 'ATI Radeon 9600 (128MB DDR SDRAM)',
    proc: '90nm',
  },
  'mac-mini-late-2005': {
    cpu: 'PowerPC 7447A (G4, 1C, 1.33GHz / 1.5GHz)',
    gpu: 'ATI Radeon 9200 (32MB / 64MB DDR SDRAM)',
    proc: '130nm',
  },
  'imac-g5-17-inch-isight': {
    cpu: 'PowerPC 970fx (G5, 1C, 1.9GHz)',
    gpu: 'ATI Radeon X600 Pro (128MB DDR SDRAM)',
    proc: '90nm',
  },
  'imac-g5-20-inch-isight': {
    cpu: 'PowerPC 970fx (G5, 1C, 2.1GHz)',
    gpu: 'ATI Radeon X600 XT (128MB DDR SDRAM)',
    proc: '90nm',
  },

  // ======================== Intel Yonah / Core Duo (2006, 65nm) ========================
  'imac-17-inch-early-2006': {
    cpu: 'Intel Core Duo T2400 (2C/2T, 1.83GHz)',
    gpu: 'ATI Radeon X1600 (128MB GDDR3)',
    proc: '65nm',
  },
  'imac-20-inch-early-2006': {
    cpu: 'Intel Core Duo T2500 (2C/2T, 2.0GHz)',
    gpu: 'ATI Radeon X1600 (128MB / 256MB GDDR3)',
    proc: '65nm',
  },
  'macbook-pro-15-inch-early-2006': {
    cpu: 'Intel Core Duo T2400 (2C/2T, 1.83GHz) / T2500 (2.0GHz) / T2600 (2.16GHz)',
    gpu: 'ATI Mobility Radeon X1600 (128MB / 256MB GDDR3)',
    proc: '65nm',
  },
  'mac-mini-early-2006': {
    cpu: 'Intel Core Solo T1200 (1C/1T, 1.5GHz) / Core Duo T2300 (2C/2T, 1.66GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },
  'macbook-pro-17-inch-early-2006': {
    cpu: 'Intel Core Duo T2600 (2C/2T, 2.16GHz)',
    gpu: 'ATI Mobility Radeon X1600 (256MB GDDR3)',
    proc: '65nm',
  },
  'macbook-13-inch-mid-2006': {
    cpu: 'Intel Core Duo T2400 (2C/2T, 1.83GHz) / T2500 (2C/2T, 2.0GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },
  'imac-17-inch-mid-2006': {
    cpu: 'Intel Core Duo T2400 (2C/2T, 1.83GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },
  'mac-mini-late-2006': {
    cpu: 'Intel Core Duo T2300 (2C/2T, 1.66GHz) / T2400 (2C/2T, 1.83GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },

  // ======================== Intel Merom & Penryn / Core 2 Duo & Xeon (2006〜2010) ========================
  'mac-pro-mid-2006': {
    cpu: 'Dual Intel Xeon 5130 (合計4C/4T, 2.0GHz) / Xeon 5150 (2.66GHz) / Xeon 5160 (3.0GHz)',
    gpu: 'NVIDIA GeForce 7300 GT (256MB GDDR2) / ATI Radeon X1900 XT (512MB GDDR3) / Quadro FX 4500',
    proc: '65nm',
  },
  'imac-17-inch-late-2006-dedicated-graphics': {
    cpu: 'Intel Core 2 Duo T7200 (2C/2T, 2.0GHz) / T7400 (2.16GHz)',
    gpu: 'ATI Radeon X1600 (128MB GDDR3)',
    proc: '65nm',
  },
  'imac-17-inch-late-2006-integrated-graphics': {
    cpu: 'Intel Core 2 Duo T5600 (2C/2T, 1.83GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },
  'imac-20-inch-late-2006': {
    cpu: 'Intel Core 2 Duo T7400 (2C/2T, 2.16GHz) / T7600 (2.33GHz)',
    gpu: 'ATI Radeon X1600 (128MB / 256MB GDDR3)',
    proc: '65nm',
  },
  'imac-24-inch-late-2006': {
    cpu: 'Intel Core 2 Duo T7400 (2C/2T, 2.16GHz) / T7600 (2.33GHz)',
    gpu: 'NVIDIA GeForce 7300 GT (128MB GDDR3) / GeForce 7600 GT (256MB GDDR3)',
    proc: '65nm',
  },
  'macbook-pro-15-inch-late-2006': {
    cpu: 'Intel Core 2 Duo T7400 (2C/2T, 2.16GHz) / T7600 (2C/2T, 2.33GHz)',
    gpu: 'ATI Mobility Radeon X1600 (128MB / 256MB GDDR3)',
    proc: '65nm',
  },
  'macbook-pro-17-inch-late-2006': {
    cpu: 'Intel Core 2 Duo T7600 (2C/2T, 2.33GHz)',
    gpu: 'ATI Mobility Radeon X1600 (256MB GDDR3)',
    proc: '65nm',
  },
  'macbook-13-inch-late-2006': {
    cpu: 'Intel Core 2 Duo T5600 (2C/2T, 1.83GHz) / T7200 (2C/2T, 2.0GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },
  'mac-pro-early-2007': {
    cpu: 'Dual Intel Xeon X5365 (合計8C/8T, 3.0GHz)',
    gpu: 'NVIDIA GeForce 7300 GT (256MB) / ATI Radeon X1900 XT (512MB GDDR3) / Quadro FX 4500',
    proc: '65nm',
  },
  'macbook-13-inch-mid-2007': {
    cpu: 'Intel Core 2 Duo T7200 (2C/2T, 2.0GHz) / T7400 (2C/2T, 2.16GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },
  'macbook-pro-15-inch-mid-2007': {
    cpu: 'Intel Core 2 Duo T7500 (2C/2T, 2.2GHz) / T7700 (2C/2T, 2.4GHz)',
    gpu: 'NVIDIA GeForce 8600M GT (128MB / 256MB GDDR3)',
    proc: '65nm',
  },
  'macbook-pro-17-inch-mid-2007': {
    cpu: 'Intel Core 2 Duo T7700 (2C/2T, 2.4GHz)',
    gpu: 'NVIDIA GeForce 8600M GT (256MB GDDR3)',
    proc: '65nm',
  },
  'imac-20-inch-mid-2007': {
    cpu: 'Intel Core 2 Duo T7300 (2C/2T, 2.0GHz) / T7700 (2C/2T, 2.4GHz)',
    gpu: 'ATI Radeon HD 2400 XT (128MB GDDR3) / Radeon HD 2600 Pro (256MB GDDR3)',
    proc: '65nm',
  },
  'imac-24-inch-mid-2007': {
    cpu: 'Intel Core 2 Duo T7700 (2C/2T, 2.4GHz) / Core 2 Extreme X7900 (2C/2T, 2.8GHz)',
    gpu: 'ATI Radeon HD 2600 Pro (256MB GDDR3)',
    proc: '65nm',
  },
  'mac-mini-mid-2007': {
    cpu: 'Intel Core 2 Duo T5600 (2C/2T, 1.83GHz) / T7200 (2C/2T, 2.0GHz)',
    gpu: 'Intel GMA 950 (64MBメインメモリ共有)',
    proc: '65nm',
  },
  'macbook-13-inch-late-2007': {
    cpu: 'Intel Core 2 Duo T7300 (2C/2T, 2.0GHz) / T7500 (2C/2T, 2.2GHz)',
    gpu: 'Intel GMA X3100 (144MBメインメモリ共有)',
    proc: '65nm',
  },
  'macbook-pro-15-inch-late-2007': {
    cpu: 'Intel Core 2 Duo T7500 (2C/2T, 2.2GHz) / T7700 (2.4GHz) / T7800 (2.6GHz)',
    gpu: 'NVIDIA GeForce 8600M GT (128MB / 256MB GDDR3)',
    proc: '65nm',
  },
  'macbook-pro-17-inch-late-2007': {
    cpu: 'Intel Core 2 Duo T7700 (2C/2T, 2.4GHz) / T7800 (2C/2T, 2.6GHz)',
    gpu: 'NVIDIA GeForce 8600M GT (256MB GDDR3)',
    proc: '65nm',
  },
  'mac-pro-early-2008': {
    cpu: 'Intel Xeon E5462 (4C/8C構成, 2.8GHz) / E5472 (3.0GHz) / X5482 (3.2GHz)',
    gpu: 'ATI Radeon HD 2600 XT (256MB GDDR3) / NVIDIA GeForce 8800 GT (512MB GDDR3) / Quadro FX 5600',
    proc: '45nm',
  },
  'macbook-air-early-2008': {
    cpu: 'Intel Core 2 Duo P7500 (2C/2T, 1.6GHz) / P7700 (2C/2T, 1.8GHz)',
    gpu: 'Intel GMA X3100 (144MBメインメモリ共有)',
    proc: '65nm',
  },
  'macbook-13-inch-early-2008': {
    cpu: 'Intel Core 2 Duo T8100 (2C/2T, 2.1GHz) / T8300 (2C/2T, 2.4GHz)',
    gpu: 'Intel GMA X3100 (144MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-pro-15-inch-early-2008': {
    cpu: 'Intel Core 2 Duo T8300 (2C/2T, 2.4GHz) / T9300 (2.5GHz) / T9500 (2.6GHz)',
    gpu: 'NVIDIA GeForce 8600M GT (256MB / 512MB GDDR3)',
    proc: '45nm',
  },
  'macbook-pro-17-inch-early-2008': {
    cpu: 'Intel Core 2 Duo T9300 (2C/2T, 2.5GHz) / T9500 (2C/2T, 2.6GHz)',
    gpu: 'NVIDIA GeForce 8600M GT (512MB GDDR3)',
    proc: '45nm',
  },
  'imac-20-inch-early-2008': {
    cpu: 'Intel Core 2 Duo E8135 (2C/2T, 2.4GHz) / E8335 (2C/2T, 2.66GHz)',
    gpu: 'ATI Radeon HD 2400 XT (128MB GDDR3) / Radeon HD 2600 Pro (256MB GDDR3)',
    proc: '45nm',
  },
  'imac-24-inch-early-2008': {
    cpu: 'Intel Core 2 Duo E8235 (2C/2T, 2.8GHz) / E8435 (2C/2T, 3.06GHz)',
    gpu: 'ATI Radeon HD 2600 Pro (256MB GDDR3) / NVIDIA GeForce 8800 GS (512MB GDDR3)',
    proc: '45nm',
  },
  'macbook-13-inch-aluminum-late-2008': {
    cpu: 'Intel Core 2 Duo P7350 (2C/2T, 2.0GHz) / P8600 (2C/2T, 2.4GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-13-inch-late-2008': {
    cpu: 'Intel Core 2 Duo T8100 (2C/2T, 2.1GHz)',
    gpu: 'Intel GMA X3100 (144MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-pro-15-inch-late-2008': {
    cpu: 'Intel Core 2 Duo P8600 (2C/2T, 2.4GHz) / T9400 (2.53GHz) / T9600 (2.8GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MB共有) + GeForce 9600M GT (256MB / 512MB GDDR3)',
    proc: '45nm',
  },
  'macbook-air-late-2008': {
    cpu: 'Intel Core 2 Duo SL9300 (2C/2T, 1.6GHz) / SL9400 (2C/2T, 1.86GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-13-inch-early-2009': {
    cpu: 'Intel Core 2 Duo P7350 (2C/2T, 2.0GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-pro-17-inch-early-2009': {
    cpu: 'Intel Core 2 Duo T9550 (2C/2T, 2.66GHz) / T9800 (2C/2T, 2.93GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MB共有) + GeForce 9600M GT (512MB GDDR3)',
    proc: '45nm',
  },
  'macbook-pro-15-inch-early-2009': {
    cpu: 'Intel Core 2 Duo P8600 (2C/2T, 2.4GHz) / T9550 (2.66GHz) / T9800 (2.93GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MB共有) + GeForce 9600M GT (256MB / 512MB GDDR3)',
    proc: '45nm',
  },
  'imac-20-inch-early-2009': {
    cpu: 'Intel Core 2 Duo E8135 (2C/2T, 2.66GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'imac-24-inch-early-2009': {
    cpu: 'Intel Core 2 Duo E8135 (2C/2T, 2.66GHz) / E8335 (2.93GHz) / E8435 (3.06GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MB共有) / GeForce GT 120 (256MB) / GT 130 (512MB) / ATI Radeon HD 4850 (512MB)',
    proc: '45nm',
  },
  'mac-mini-early-2009': {
    cpu: 'Intel Core 2 Duo P7350 (2C/2T, 2.0GHz) / P8400 (2C/2T, 2.26GHz)',
    gpu: 'NVIDIA GeForce 9400M (128MB / 256MBメインメモリ共有)',
    proc: '45nm',
  },
  'imac-20-inch-mid-2009': {
    cpu: 'Intel Core 2 Duo P7350 (2C/2T, 2.0GHz) / P7550 (2.26GHz)',
    gpu: 'NVIDIA GeForce 9400M (128MB / 256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-13-inch-mid-2009': {
    cpu: 'Intel Core 2 Duo P7450 (2C/2T, 2.13GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-air-mid-2009': {
    cpu: 'Intel Core 2 Duo SL9400 (2C/2T, 1.86GHz) / SL9600 (2C/2T, 2.13GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-pro-13-inch-mid-2009': {
    cpu: 'Intel Core 2 Duo P7550 (2C/2T, 2.26GHz) / P8700 (2C/2T, 2.53GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-pro-15-inch-mid-2009-dedicated-graphics': {
    cpu: 'Intel Core 2 Duo P8800 (2C/2T, 2.66GHz) / T9600 (2.8GHz) / T9900 (3.06GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MB共有) + GeForce 9600M GT (256MB / 512MB GDDR3)',
    proc: '45nm',
  },
  'macbook-pro-15-inch-mid-2009-integrated-graphics': {
    cpu: 'Intel Core 2 Duo P8700 (2C/2T, 2.53GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-pro-17-inch-mid-2009': {
    cpu: 'Intel Core 2 Duo T9600 (2C/2T, 2.8GHz) / T9900 (2C/2T, 3.06GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MB共有) + GeForce 9600M GT (512MB GDDR3)',
    proc: '45nm',
  },
  'macbook-13-inch-late-2009': {
    cpu: 'Intel Core 2 Duo P7550 (2C/2T, 2.26GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'imac-21-5-inch-late-2009': {
    cpu: 'Intel Core 2 Duo E7600 (2C/2T, 3.06GHz) / E8600 (2C/2T, 3.33GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MB共有) / ATI Radeon HD 4670 (256MB GDDR3)',
    proc: '45nm',
  },
  'imac-27-inch-late-2009-core-2-duo': {
    cpu: 'Intel Core 2 Duo E7600 (2C/2T, 3.06GHz) / E8600 (2C/2T, 3.33GHz)',
    gpu: 'ATI Radeon HD 4670 (256MB GDDR3) / Radeon HD 4850 (512MB GDDR3)',
    proc: '45nm',
  },
  'mac-mini-late-2009': {
    cpu: 'Intel Core 2 Duo P7550 (2C/2T, 2.26GHz) / P8700 (2.53GHz) / P8800 (2.66GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'mac-mini-mac-os-x-server': {
    cpu: 'Intel Core 2 Duo P8700 (2C/2T, 2.53GHz)',
    gpu: 'NVIDIA GeForce 9400M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-pro-13-inch-mid-2010': {
    cpu: 'Intel Core 2 Duo P8600 (2C/2T, 2.4GHz) / P8800 (2C/2T, 2.66GHz)',
    gpu: 'NVIDIA GeForce 320M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-13-inch-mid-2010': {
    cpu: 'Intel Core 2 Duo P8600 (2C/2T, 2.4GHz)',
    gpu: 'NVIDIA GeForce 320M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'mac-mini-mid-2010': {
    cpu: 'Intel Core 2 Duo P8600 (2C/2T, 2.4GHz) / P8800 (2C/2T, 2.66GHz)',
    gpu: 'NVIDIA GeForce 320M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'mac-mini-server-mid-2010': {
    cpu: 'Intel Core 2 Duo P8800 (2C/2T, 2.66GHz)',
    gpu: 'NVIDIA GeForce 320M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-air-11-inch-late-2010': {
    cpu: 'Intel Core 2 Duo SU9400 (2C/2T, 1.4GHz) / SU9600 (2C/2T, 1.6GHz)',
    gpu: 'NVIDIA GeForce 320M (256MBメインメモリ共有)',
    proc: '45nm',
  },
  'macbook-air-13-inch-late-2010': {
    cpu: 'Intel Core 2 Duo SL9400 (2C/2T, 1.86GHz) / SL9600 (2C/2T, 2.13GHz)',
    gpu: 'NVIDIA GeForce 320M (256MBメインメモリ共有)',
    proc: '45nm',
  },

  // ======================== Intel Nehalem / Arrandale / Westmere (2009〜2012) ========================
  'mac-pro-early-2009': {
    cpu: 'Intel Xeon W3520 (4C/8T, 2.66GHz) / W3540 (2.93GHz) / W3580 (3.33GHz) / Dual Xeon E5520〜X5570 (8C/16T)',
    gpu: 'NVIDIA GeForce GT 120 (512MB GDDR3) / ATI Radeon HD 4870 (512MB GDDR5)',
    proc: '45nm',
  },
  'imac-27-inch-late-2009-core-i5-i7': {
    cpu: 'Intel Core i5-750 (4C/4T, 2.66GHz) / Core i7-860 (4C/8T, 2.8GHz)',
    gpu: 'ATI Radeon HD 4850 (512MB GDDR3)',
    proc: '45nm',
  },
  'macbook-pro-15-inch-mid-2010': {
    cpu: 'Intel Core i5-520M (2C/4T, 2.4GHz) / Core i5-540M (2.53GHz) / Core i7-620M (2C/4T, 2.66GHz)',
    gpu: 'Intel HD Graphics + NVIDIA GeForce GT 330M (256MB / 512MB GDDR3)',
    proc: '32nm',
  },
  'macbook-pro-17-inch-mid-2010': {
    cpu: 'Intel Core i5-540M (2C/4T, 2.53GHz) / Core i7-620M (2C/4T, 2.66GHz)',
    gpu: 'Intel HD Graphics + NVIDIA GeForce GT 330M (512MB GDDR3)',
    proc: '32nm',
  },
  'imac-21-5-inch-mid-2010': {
    cpu: 'Intel Core i3-540 (2C/4T, 3.06GHz) / Core i3-550 (3.2GHz) / Core i5-680 (2C/4T, 3.6GHz)',
    gpu: 'ATI Radeon HD 4670 (256MB GDDR3) / Radeon HD 5670 (512MB GDDR3)',
    proc: '32nm',
  },
  'imac-27-inch-mid-2010': {
    cpu: 'Intel Core i3-550 (2C/4T, 3.2GHz) / Core i5-760 (4C/4T, 2.8GHz) / Core i7-870 (4C/8T, 2.93GHz)',
    gpu: 'ATI Radeon HD 5670 (512MB GDDR3) / Radeon HD 5750 (1GB GDDR5)',
    proc: '32nm / 45nm',
  },
  'mac-pro-late-2010': {
    cpu: 'Intel Xeon W3530 (4C/8T, 2.8GHz) / W3680 (6C/12T, 3.33GHz) / Dual Xeon E5620 (8C/16T) / X5650・X5670 (12C/24T)',
    gpu: 'ATI Radeon HD 5770 (1GB GDDR5) / Radeon HD 5870 (1GB GDDR5)',
    proc: '45nm / 32nm',
  },
  'mac-pro-server-mid-2010': {
    cpu: 'Intel Xeon W3530 (4C/8T, 2.8GHz) / W3680 (6C/12T) / Dual Xeon E5620〜X5670 (8〜12C)',
    gpu: 'ATI Radeon HD 5770 (1GB GDDR5)',
    proc: '45nm / 32nm',
  },
  'mac-pro-mid-2012': {
    cpu: 'Intel Xeon W3565 (4C/8T, 3.2GHz) / W3680 (6C/12T, 3.33GHz) / Dual Xeon E5645 (12C/24T, 2.4GHz) / X5675 (3.06GHz)',
    gpu: 'ATI Radeon HD 5770 (1GB GDDR5) / Radeon HD 5870 (1GB GDDR5)',
    proc: '45nm / 32nm',
  },
  'mac-pro-server-mid-2012': {
    cpu: 'Intel Xeon W3565 (4C/8T, 3.2GHz) / Dual Xeon E5645 (12C/24T, 2.4GHz) / X5675 (3.06GHz)',
    gpu: 'ATI Radeon HD 5770 (1GB GDDR5)',
    proc: '45nm / 32nm',
  },

  // ======================== Intel 第2世代 Sandy Bridge (2011, 32nm) ========================
  'macbook-pro-13-inch-early-2011': {
    cpu: 'Intel Core i5-2415M (2C/4T, 2.3GHz) / Core i7-2620M (2C/4T, 2.7GHz)',
    gpu: 'Intel HD Graphics 3000',
    proc: '32nm',
  },
  'macbook-pro-15-inch-early-2011': {
    cpu: 'Intel Core i7-2635QM (4C/8T, 2.0GHz) / Core i7-2720QM (2.2GHz) / Core i7-2820QM (2.3GHz)',
    gpu: 'Intel HD Graphics 3000 + AMD Radeon HD 6490M (256MB GDDR5) / Radeon HD 6750M (1GB GDDR5)',
    proc: '32nm',
  },
  'macbook-pro-17-inch-early-2011': {
    cpu: 'Intel Core i7-2720QM (4C/8T, 2.2GHz) / Core i7-2820QM (4C/8T, 2.3GHz)',
    gpu: 'Intel HD Graphics 3000 + AMD Radeon HD 6750M (1GB GDDR5)',
    proc: '32nm',
  },
  'imac-21-5-inch-mid-2011': {
    cpu: 'Intel Core i5-2400S (4C/4T, 2.5GHz) / Core i5-2500S (2.7GHz) / Core i7-2600S (4C/8T, 2.8GHz)',
    gpu: 'AMD Radeon HD 6750M (512MB GDDR5) / Radeon HD 6770M (512MB GDDR5)',
    proc: '32nm',
  },
  'imac-27-inch-mid-2011': {
    cpu: 'Intel Core i5-2500S (4C/4T, 2.7GHz) / Core i5-2400 (3.1GHz) / Core i7-2600 (4C/8T, 3.4GHz)',
    gpu: 'AMD Radeon HD 6770M (512MB GDDR5) / Radeon HD 6970M (1GB / 2GB GDDR5)',
    proc: '32nm',
  },
  'macbook-air-11-inch-mid-2011': {
    cpu: 'Intel Core i5-2467M (2C/4T, 1.6GHz) / Core i7-2677M (2C/4T, 1.8GHz)',
    gpu: 'Intel HD Graphics 3000',
    proc: '32nm',
  },
  'macbook-air-13-inch-mid-2011': {
    cpu: 'Intel Core i5-2557M (2C/4T, 1.7GHz) / Core i7-2677M (2C/4T, 1.8GHz)',
    gpu: 'Intel HD Graphics 3000',
    proc: '32nm',
  },
  'mac-mini-mid-2011-dedicated-graphics': {
    cpu: 'Intel Core i5-2520M (2C/4T, 2.5GHz) / Core i7-2620M (2C/4T, 2.7GHz)',
    gpu: 'AMD Radeon HD 6630M (256MB GDDR5)',
    proc: '32nm',
  },
  'mac-mini-mid-2011-integrated-graphics': {
    cpu: 'Intel Core i5-2415M (2C/4T, 2.3GHz)',
    gpu: 'Intel HD Graphics 3000',
    proc: '32nm',
  },
  'mac-mini-mid-2011-server': {
    cpu: 'Intel Core i7-2635QM (4C/8T, 2.0GHz)',
    gpu: 'Intel HD Graphics 3000',
    proc: '32nm',
  },
  'imac-21-5-inch-late-2011': {
    cpu: 'Intel Core i3-2100 (2C/4T, 3.1GHz)',
    gpu: 'AMD Radeon HD 6750M (256MB GDDR5)',
    proc: '32nm',
  },
  'macbook-pro-13-inch-late-2011': {
    cpu: 'Intel Core i5-2435M (2C/4T, 2.4GHz) / Core i7-2640M (2C/4T, 2.8GHz)',
    gpu: 'Intel HD Graphics 3000',
    proc: '32nm',
  },
  'macbook-pro-15-inch-late-2011': {
    cpu: 'Intel Core i7-2675QM (4C/8T, 2.2GHz) / Core i7-2760QM (2.4GHz) / Core i7-2860QM (2.5GHz)',
    gpu: 'Intel HD Graphics 3000 + AMD Radeon HD 6750M (512MB GDDR5) / Radeon HD 6770M (1GB GDDR5)',
    proc: '32nm',
  },
  'macbook-pro-17-inch-late-2011': {
    cpu: 'Intel Core i7-2760QM (4C/8T, 2.4GHz) / Core i7-2860QM (4C/8T, 2.5GHz)',
    gpu: 'Intel HD Graphics 3000 + AMD Radeon HD 6770M (1GB GDDR5)',
    proc: '32nm',
  },

  // ======================== Intel 第3世代 Ivy Bridge & Ivy Bridge-EP (2012〜2013, 22nm) ========================
  'macbook-air-11-inch-mid-2012': {
    cpu: 'Intel Core i5-3317U (2C/4T, 1.7GHz) / Core i7-3667U (2C/4T, 2.0GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'macbook-air-13-inch-mid-2012': {
    cpu: 'Intel Core i5-3427U (2C/4T, 1.8GHz) / Core i7-3667U (2C/4T, 2.0GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'macbook-pro-13-inch-mid-2012': {
    cpu: 'Intel Core i5-3210M (2C/4T, 2.5GHz) / Core i7-3520M (2C/4T, 2.9GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'macbook-pro-15-inch-mid-2012': {
    cpu: 'Intel Core i7-3615QM (4C/8T, 2.3GHz) / Core i7-3720QM (2.6GHz) / Core i7-3820QM (2.7GHz)',
    gpu: 'Intel HD Graphics 4000 + NVIDIA GeForce GT 650M (512MB / 1GB GDDR5)',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-mid-2012': {
    cpu: 'Intel Core i7-3615QM (4C/8T, 2.3GHz) / Core i7-3720QM (2.6GHz) / Core i7-3820QM (2.7GHz)',
    gpu: 'Intel HD Graphics 4000 + NVIDIA GeForce GT 650M (1GB GDDR5)',
    proc: '22nm',
  },
  'macbook-pro-retina-13-inch-late-2012': {
    cpu: 'Intel Core i5-3210M (2C/4T, 2.5GHz) / Core i7-3520M (2C/4T, 2.9GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'imac-21-5-inch-late-2012': {
    cpu: 'Intel Core i5-3330S (4C/4T, 2.7GHz) / Core i5-3470S (2.9GHz) / Core i7-3770S (4C/8T, 3.1GHz)',
    gpu: 'NVIDIA GeForce GT 640M (512MB GDDR5) / GeForce GT 650M (512MB GDDR5)',
    proc: '22nm',
  },
  'imac-27-inch-late-2012': {
    cpu: 'Intel Core i5-3470S (4C/4T, 2.9GHz) / Core i5-3470 (3.2GHz) / Core i7-3770 (4C/8T, 3.4GHz)',
    gpu: 'NVIDIA GeForce GTX 660M (512MB) / GeForce GTX 675MX (1GB) / GeForce GTX 680MX (2GB GDDR5)',
    proc: '22nm',
  },
  'mac-mini-late-2012-core-i5': {
    cpu: 'Intel Core i5-3210M (2C/4T, 2.5GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'mac-mini-late-2012-core-i7': {
    cpu: 'Intel Core i7-3615QM (4C/8T, 2.3GHz) / Core i7-3720QM (4C/8T, 2.6GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'mac-mini-server-late-2012': {
    cpu: 'Intel Core i7-3615QM (4C/8T, 2.3GHz) / Core i7-3720QM (4C/8T, 2.6GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'macbook-pro-retina-13-inch-early-2013': {
    cpu: 'Intel Core i5-3230M (2C/4T, 2.6GHz) / Core i7-3540M (2C/4T, 3.0GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-early-2013': {
    cpu: 'Intel Core i7-3635QM (4C/8T, 2.4GHz) / Core i7-3740QM (2.7GHz) / Core i7-3840QM (2.8GHz)',
    gpu: 'Intel HD Graphics 4000 + NVIDIA GeForce GT 650M (1GB GDDR5)',
    proc: '22nm',
  },
  'imac-21-5-inch-early-2013': {
    cpu: 'Intel Core i3-3225 (2C/4T, 3.3GHz)',
    gpu: 'Intel HD Graphics 4000',
    proc: '22nm',
  },
  'mac-pro-late-2013': {
    cpu: 'Intel Xeon E5-1620 v2 (4C/8T, 3.7GHz) / E5-1650 v2 (6C/12T, 3.5GHz) / E5-1680 v2 (8C/16T, 3.0GHz) / E5-2697 v2 (12C/24T, 2.7GHz)',
    gpu: 'Dual AMD FirePro D300 (2GB×2) / FirePro D500 (3GB×2) / FirePro D700 (6GB×2 GDDR5)',
    proc: '22nm',
  },

  // ======================== Intel 第4世代 Haswell (2013〜2015, 22nm) ========================
  'macbook-air-11-inch-mid-2013': {
    cpu: 'Intel Core i5-4250U (2C/4T, 1.3GHz) / Core i7-4650U (2C/4T, 1.7GHz)',
    gpu: 'Intel HD Graphics 5000',
    proc: '22nm',
  },
  'macbook-air-13-inch-mid-2013': {
    cpu: 'Intel Core i5-4250U (2C/4T, 1.3GHz) / Core i7-4650U (2C/4T, 1.7GHz)',
    gpu: 'Intel HD Graphics 5000',
    proc: '22nm',
  },
  'imac-21-5-inch-late-2013-dedicated-graphics': {
    cpu: 'Intel Core i5-4570S (4C/4T, 2.9GHz) / Core i7-4770S (4C/8T, 3.1GHz)',
    gpu: 'NVIDIA GeForce GT 750M (1GB GDDR5)',
    proc: '22nm',
  },
  'imac-21-5-inch-late-2013-integrated-graphics': {
    cpu: 'Intel Core i5-4570R (4C/4T, 2.7GHz)',
    gpu: 'Intel Iris Pro Graphics 5200',
    proc: '22nm',
  },
  'imac-27-inch-late-2013': {
    cpu: 'Intel Core i5-4570 (4C/4T, 3.2GHz) / Core i5-4670 (3.4GHz) / Core i7-4771 (4C/8T, 3.5GHz)',
    gpu: 'NVIDIA GeForce GT 755M (1GB) / GeForce GTX 775M (2GB) / GeForce GTX 780M (4GB GDDR5)',
    proc: '22nm',
  },
  'macbook-pro-retina-13-inch-late-2013': {
    cpu: 'Intel Core i5-4258U (2C/4T, 2.4GHz) / Core i5-4288U (2.6GHz) / Core i7-4558U (2C/4T, 2.8GHz)',
    gpu: 'Intel Iris Graphics 5100',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-late-2013-dedicated-graphics': {
    cpu: 'Intel Core i7-4850HQ (4C/8T, 2.3GHz) / Core i7-4960HQ (4C/8T, 2.6GHz)',
    gpu: 'Intel Iris Pro Graphics 5200 + NVIDIA GeForce GT 750M (2GB GDDR5)',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-late-2013-integrated-graphics': {
    cpu: 'Intel Core i7-4750HQ (4C/8T, 2.0GHz) / Core i7-4850HQ (2.3GHz) / Core i7-4960HQ (2.6GHz)',
    gpu: 'Intel Iris Pro Graphics 5200',
    proc: '22nm',
  },
  'macbook-air-11-inch-early-2014': {
    cpu: 'Intel Core i5-4260U (2C/4T, 1.4GHz) / Core i7-4650U (2C/4T, 1.7GHz)',
    gpu: 'Intel HD Graphics 5000',
    proc: '22nm',
  },
  'macbook-air-13-inch-early-2014': {
    cpu: 'Intel Core i5-4260U (2C/4T, 1.4GHz) / Core i7-4650U (2C/4T, 1.7GHz)',
    gpu: 'Intel HD Graphics 5000',
    proc: '22nm',
  },
  'imac-21-5-inch-mid-2014': {
    cpu: 'Intel Core i5-4260U (2C/4T, 1.4GHz)',
    gpu: 'Intel HD Graphics 5000',
    proc: '22nm',
  },
  'macbook-pro-retina-13-inch-mid-2014': {
    cpu: 'Intel Core i5-4278U (2C/4T, 2.6GHz) / Core i5-4308U (2.8GHz) / Core i7-4578U (2C/4T, 3.0GHz)',
    gpu: 'Intel Iris Graphics 5100',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-mid-2014-dedicated-graphics': {
    cpu: 'Intel Core i7-4870HQ (4C/8T, 2.5GHz) / Core i7-4980HQ (4C/8T, 2.8GHz)',
    gpu: 'Intel Iris Pro Graphics 5200 + NVIDIA GeForce GT 750M (2GB GDDR5)',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-mid-2014-integrated-graphics': {
    cpu: 'Intel Core i7-4770HQ (4C/8T, 2.2GHz) / Core i7-4870HQ (2.5GHz) / Core i7-4980HQ (2.8GHz)',
    gpu: 'Intel Iris Pro Graphics 5200',
    proc: '22nm',
  },
  'imac-retina-5k-27-inch-late-2014': {
    cpu: 'Intel Core i5-4690 (4C/4T, 3.5GHz) / Core i7-4790K (4C/8T, 4.0GHz)',
    gpu: 'AMD Radeon R9 M290X (2GB GDDR5) / Radeon R9 M295X (4GB GDDR5)',
    proc: '22nm',
  },
  'mac-mini-late-2014': {
    cpu: 'Intel Core i5-4260U (2C/4T, 1.4GHz) / i5-4278U (2.6GHz) / i5-4308U (2.8GHz) / Core i7-4578U (3.0GHz)',
    gpu: 'Intel HD Graphics 5000 / Intel Iris Graphics 5100',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-mid-2015-dedicated-graphics': {
    cpu: 'Intel Core i7-4870HQ (4C/8T, 2.5GHz) / Core i7-4980HQ (4C/8T, 2.8GHz)',
    gpu: 'Intel Iris Pro Graphics 5200 + AMD Radeon R9 M370X (2GB GDDR5)',
    proc: '22nm',
  },
  'macbook-pro-retina-15-inch-mid-2015-integrated-graphics': {
    cpu: 'Intel Core i7-4770HQ (4C/8T, 2.2GHz) / Core i7-4870HQ (2.5GHz) / Core i7-4980HQ (2.8GHz)',
    gpu: 'Intel Iris Pro Graphics 5200',
    proc: '22nm',
  },
  'imac-retina-5k-27-inch-mid-2015': {
    cpu: 'Intel Core i5-4590 (4C/4T, 3.3GHz)',
    gpu: 'AMD Radeon R9 M290 (2GB GDDR5)',
    proc: '22nm',
  },

  // ======================== Intel 第5世代 Broadwell (2015〜2017, 14nm) ========================
  'macbook-air-11-inch-early-2015': {
    cpu: 'Intel Core i5-5250U (2C/4T, 1.6GHz) / Core i7-5650U (2C/4T, 2.2GHz)',
    gpu: 'Intel HD Graphics 6000',
    proc: '14nm',
  },
  'macbook-air-13-inch-early-2015': {
    cpu: 'Intel Core i5-5250U (2C/4T, 1.6GHz) / Core i7-5650U (2C/4T, 2.2GHz)',
    gpu: 'Intel HD Graphics 6000',
    proc: '14nm',
  },
  'macbook-pro-retina-13-inch-early-2015': {
    cpu: 'Intel Core i5-5257U (2C/4T, 2.7GHz) / Core i5-5287U (2.9GHz) / Core i7-5557U (2C/4T, 3.1GHz)',
    gpu: 'Intel Iris Graphics 6100',
    proc: '14nm',
  },
  'macbook-retina-12-inch-early-2015': {
    cpu: 'Intel Core M-5Y31 (2C/4T, 1.1GHz) / Core M-5Y51 (1.2GHz) / Core M-5Y71 (1.3GHz)',
    gpu: 'Intel HD Graphics 5300',
    proc: '14nm',
  },
  'imac-21-5-inch-late-2015': {
    cpu: 'Intel Core i5-5250U (2C/4T, 1.6GHz) / Core i5-5575R (4C/4T, 2.8GHz)',
    gpu: 'Intel HD Graphics 6000 / Intel Iris Pro Graphics 6200',
    proc: '14nm',
  },
  'imac-retina-4k-21-5-inch-late-2015': {
    cpu: 'Intel Core i5-5675R (4C/4T, 3.1GHz) / Core i7-5775R (4C/8T, 3.3GHz)',
    gpu: 'Intel Iris Pro Graphics 6200',
    proc: '14nm',
  },
  'macbook-air-13-inch-2017': {
    cpu: 'Intel Core i5-5350U (2C/4T, 1.8GHz) / Core i7-5650U (2C/4T, 2.2GHz)',
    gpu: 'Intel HD Graphics 6000',
    proc: '14nm',
  },

  // ======================== Intel 第6世代 Skylake (2015〜2016, 14nm) ========================
  'imac-retina-5k-27-inch-late-2015': {
    cpu: 'Intel Core i5-6500 (4C/4T, 3.2GHz) / Core i5-6600 (3.3GHz) / Core i7-6700K (4C/8T, 4.0GHz)',
    gpu: 'AMD Radeon R9 M380 (2GB) / R9 M390 (2GB) / R9 M395 (2GB) / R9 M395X (4GB GDDR5)',
    proc: '14nm',
  },
  'macbook-retina-12-inch-early-2016': {
    cpu: 'Intel Core m3-6Y30 (2C/4T, 1.1GHz) / Core m5-6Y54 (1.2GHz) / Core m7-6Y75 (1.3GHz)',
    gpu: 'Intel HD Graphics 515',
    proc: '14nm',
  },
  'macbook-pro-13-inch-2016-two-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-6360U (2C/4T, 2.0GHz) / Core i7-6660U (2C/4T, 2.4GHz)',
    gpu: 'Intel Iris Graphics 540',
    proc: '14nm',
  },
  'macbook-pro-13-inch-2016-four-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-6267U (2C/4T, 2.9GHz) / Core i5-6287U (3.1GHz) / Core i7-6567U (2C/4T, 3.3GHz)',
    gpu: 'Intel Iris Graphics 550',
    proc: '14nm',
  },
  'macbook-pro-15-inch-2016': {
    cpu: 'Intel Core i7-6700HQ (4C/8T, 2.6GHz) / Core i7-6820HQ (2.7GHz) / Core i7-6920HQ (2.9GHz)',
    gpu: 'Intel HD Graphics 530 + AMD Radeon Pro 450 (2GB) / Radeon Pro 455 (2GB) / Radeon Pro 460 (4GB GDDR5)',
    proc: '14nm',
  },

  // ======================== Intel 第7世代 Kaby Lake & Skylake-W (2017, 14nm) ========================
  'macbook-retina-12-inch-2017': {
    cpu: 'Intel Core m3-7Y32 (2C/4T, 1.2GHz) / Core i5-7Y54 (1.3GHz) / Core i7-7Y75 (1.4GHz)',
    gpu: 'Intel HD Graphics 615',
    proc: '14nm',
  },
  'macbook-pro-13-inch-2017-two-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-7360U (2C/4T, 2.3GHz) / Core i7-7660U (2C/4T, 2.5GHz)',
    gpu: 'Intel Iris Plus Graphics 640',
    proc: '14nm',
  },
  'macbook-pro-13-inch-2017-four-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-7267U (2C/4T, 3.1GHz) / Core i5-7287U (3.3GHz) / Core i7-7567U (2C/4T, 3.5GHz)',
    gpu: 'Intel Iris Plus Graphics 650',
    proc: '14nm',
  },
  'macbook-pro-15-inch-2017': {
    cpu: 'Intel Core i7-7700HQ (4C/8T, 2.8GHz) / Core i7-7820HQ (2.9GHz) / Core i7-7920HQ (3.1GHz)',
    gpu: 'Intel HD Graphics 630 + AMD Radeon Pro 555 (2GB GDDR5) / Radeon Pro 560 (4GB GDDR5)',
    proc: '14nm',
  },
  'imac-21-5-inch-2017': {
    cpu: 'Intel Core i5-7360U (2C/4T, 2.3GHz)',
    gpu: 'Intel Iris Plus Graphics 640',
    proc: '14nm',
  },
  'imac-retina-4k-21-5-inch-2017': {
    cpu: 'Intel Core i5-7400 (4C/4T, 3.0GHz) / Core i5-7500 (3.4GHz) / Core i7-7700 (4C/8T, 3.6GHz)',
    gpu: 'AMD Radeon Pro 555 (2GB GDDR5) / Radeon Pro 560 (4GB GDDR5)',
    proc: '14nm',
  },
  'imac-retina-5k-27-inch-2017': {
    cpu: 'Intel Core i5-7500 (4C/4T, 3.4GHz) / i5-7600 (3.5GHz) / i5-7600K (3.8GHz) / Core i7-7700K (4C/8T, 4.2GHz)',
    gpu: 'AMD Radeon Pro 570 (4GB GDDR5) / Radeon Pro 575 (4GB GDDR5) / Radeon Pro 580 (8GB GDDR5)',
    proc: '14nm',
  },
  'imac-pro-retina-5k-27-inch-late-2017': {
    cpu: 'Intel Xeon W-2140B (8C/16T, 3.2GHz) / W-2150B (10C/20T, 3.0GHz) / W-2170B (14C/28T, 2.5GHz) / W-2191B (18C/36T, 2.3GHz)',
    gpu: 'AMD Radeon Pro Vega 56 (8GB HBM2) / Radeon Pro Vega 64 (16GB HBM2) / Radeon Pro Vega 64X (16GB HBM2)',
    proc: '14nm',
  },

  // ======================== Intel 第8/9世代 Coffee Lake / Amber Lake / Cascade Lake (2018〜2020) ========================
  'macbook-pro-13-inch-2018': {
    cpu: 'Intel Core i5-8259U (4C/8T, 2.3GHz) / Core i7-8559U (4C/8T, 2.7GHz)',
    gpu: 'Intel Iris Plus Graphics 655',
    proc: '14nm',
  },
  'macbook-pro-15-inch-mid-2018': {
    cpu: 'Intel Core i7-8750H (6C/12T, 2.2GHz) / Core i7-8850H (2.6GHz) / Core i9-8950HK (6C/12T, 2.9GHz)',
    gpu: 'Intel UHD Graphics 630 + AMD Radeon Pro 555X (4GB GDDR5) / Radeon Pro 560X (4GB GDDR5)',
    proc: '14nm',
  },
  'macbook-air-retina-13-inch-2018': {
    cpu: 'Intel Core i5-8210Y (2C/4T, 1.6GHz)',
    gpu: 'Intel UHD Graphics 617',
    proc: '14nm',
  },
  'mac-mini-late-2018': {
    cpu: 'Intel Core i3-8100B (4C/4T, 3.6GHz) / Core i5-8500B (6C/6T, 3.0GHz) / Core i7-8700B (6C/12T, 3.2GHz)',
    gpu: 'Intel UHD Graphics 630',
    proc: '14nm',
  },
  'macbook-pro-15-inch-late-2018-radeon-pro-vega-graphics': {
    cpu: 'Intel Core i7-8850H (6C/12T, 2.6GHz) / Core i9-8950HK (6C/12T, 2.9GHz)',
    gpu: 'Intel UHD Graphics 630 + AMD Radeon Pro Vega 16 (4GB HBM2) / Radeon Pro Vega 20 (4GB HBM2)',
    proc: '14nm',
  },
  'imac-retina-4k-21-5-inch-2019': {
    cpu: 'Intel Core i3-8100 (4C/4T, 3.6GHz) / Core i5-8500 (6C/6T, 3.0GHz) / Core i7-8700 (6C/12T, 3.2GHz)',
    gpu: 'AMD Radeon Pro 555X (2GB GDDR5) / Radeon Pro 560X (4GB GDDR5) / Radeon Pro Vega 20 (4GB HBM2)',
    proc: '14nm',
  },
  'imac-retina-5k-27-inch-2019': {
    cpu: 'Intel Core i5-8500 (6C/6T, 3.0GHz) / i5-8600 (3.1GHz) / i5-9600K (6C/6T, 3.7GHz) / Core i9-9900K (8C/16T, 3.6GHz)',
    gpu: 'AMD Radeon Pro 570X (4GB) / 575X (4GB) / 580X (8GB GDDR5) / Radeon Pro Vega 48 (8GB HBM2)',
    proc: '14nm',
  },
  'macbook-pro-13-inch-2019-four-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-8279U (4C/8T, 2.4GHz) / Core i7-8569U (4C/8T, 2.8GHz)',
    gpu: 'Intel Iris Plus Graphics 655',
    proc: '14nm',
  },
  'macbook-pro-15-inch-2019-radeon-pro-vega-graphics': {
    cpu: 'Intel Core i9-9880H (8C/16T, 2.3GHz) / Core i9-9980HK (8C/16T, 2.4GHz)',
    gpu: 'Intel UHD Graphics 630 + AMD Radeon Pro Vega 16 (4GB HBM2) / Radeon Pro Vega 20 (4GB HBM2)',
    proc: '14nm',
  },
  'macbook-pro-15-inch-2019': {
    cpu: 'Intel Core i7-9750H (6C/12T, 2.6GHz) / Core i9-9880H (8C/16T, 2.3GHz) / Core i9-9980HK (8C/16T, 2.4GHz)',
    gpu: 'Intel UHD Graphics 630 + AMD Radeon Pro 555X (4GB GDDR5) / Radeon Pro 560X (4GB GDDR5)',
    proc: '14nm',
  },
  'macbook-air-retina-13-inch-2019': {
    cpu: 'Intel Core i5-8210Y (2C/4T, 1.6GHz)',
    gpu: 'Intel UHD Graphics 617',
    proc: '14nm',
  },
  'macbook-pro-13-inch-2019-two-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-8257U (4C/8T, 1.4GHz) / Core i7-8557U (4C/8T, 1.7GHz)',
    gpu: 'Intel Iris Plus Graphics 645',
    proc: '14nm',
  },
  'macbook-pro-16-inch-2019': {
    cpu: 'Intel Core i7-9750H (6C/12T, 2.6GHz) / Core i9-9880H (8C/16T, 2.3GHz) / Core i9-9980HK (8C/16T, 2.4GHz)',
    gpu: 'Intel UHD Graphics 630 + AMD Radeon Pro 5300M (4GB GDDR6) / Radeon Pro 5500M (4GB / 8GB GDDR6)',
    proc: '14nm',
  },
  'macbook-pro-16-inch-2019-radeon-pro-5600m-graphics': {
    cpu: 'Intel Core i7-9750H (6C/12T, 2.6GHz) / Core i9-9880H (8C/16T, 2.3GHz) / Core i9-9980HK (8C/16T, 2.4GHz)',
    gpu: 'Intel UHD Graphics 630 + AMD Radeon Pro 5600M (8GB HBM2)',
    proc: '14nm',
  },
  'mac-pro-2019': {
    cpu: 'Intel Xeon W-3223 (8C/16T, 3.5GHz) / W-3235 (12C/24T, 3.3GHz) / W-3245 (16C/32T, 3.2GHz) / W-3265M (24C/48T, 2.7GHz) / W-3275M (28C/56T, 2.5GHz)',
    gpu: 'AMD Radeon Pro 580X (8GB GDDR5) / W5500X (8GB) / W5700X (16GB) / Radeon Pro Vega II (32GB HBM2) / W6800X・W6900X (32GB GDDR6)',
    proc: '14nm',
  },
  'mac-pro-rack-2019': {
    cpu: 'Intel Xeon W-3223 (8C/16T, 3.5GHz) / W-3235 (12C/24T, 3.3GHz) / W-3245 (16C/32T, 3.2GHz) / W-3265M (24C/48T, 2.7GHz) / W-3275M (28C/56T, 2.5GHz)',
    gpu: 'AMD Radeon Pro 580X (8GB GDDR5) / W5500X (8GB) / W5700X (16GB) / Radeon Pro Vega II (32GB HBM2) / W6800X・W6900X (32GB GDDR6)',
    proc: '14nm',
  },
  'macbook-pro-13-inch-2020-two-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-8257U (4C/8T, 1.4GHz) / Core i7-8557U (4C/8T, 1.7GHz)',
    gpu: 'Intel Iris Plus Graphics 645',
    proc: '14nm',
  },

  // ======================== Intel 第10世代 Ice Lake (10nm) & Comet Lake (14nm) (2020) ========================
  'macbook-air-retina-13-inch-2020': {
    cpu: 'Intel Core i3-1000NG4 (2C/4T, 1.1GHz) / Core i5-1030NG7 (4C/8T, 1.1GHz) / Core i7-1060NG7 (4C/8T, 1.2GHz)',
    gpu: 'Intel Iris Plus Graphics',
    proc: '10nm',
  },
  'macbook-pro-13-inch-2020-four-thunderbolt-3-ports': {
    cpu: 'Intel Core i5-1038NG7 (4C/8T, 2.0GHz) / Core i7-1068NG7 (4C/8T, 2.3GHz)',
    gpu: 'Intel Iris Plus Graphics',
    proc: '10nm',
  },
  'imac-retina-5k-27-inch-2020': {
    cpu: 'Intel Core i5-10500 (6C/12T, 3.1GHz) / i5-10600 (6C/12T, 3.3GHz) / Core i7-10700K (8C/16T, 3.8GHz) / Core i9-10910 (10C/20T, 3.6GHz)',
    gpu: 'AMD Radeon Pro 5300 (4GB GDDR6) / Radeon Pro 5500 XT (8GB GDDR6)',
    proc: '14nm',
  },
  'imac-retina-5k-27-inch-2020-rx-5700-xt': {
    cpu: 'Intel Core i7-10700K (8C/16T, 3.8GHz) / Core i9-10910 (10C/20T, 3.6GHz)',
    gpu: 'AMD Radeon Pro 5700 (8GB GDDR6) / Radeon Pro 5700 XT (16GB GDDR6)',
    proc: '14nm',
  },
};

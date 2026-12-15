/**
 * Aplikasi Pemroses Backlog Order Marketplace Multi-Channel & Multi-Brand
 * - Halaman 1: TikTok & Tokopedia (template raw OrderSKUList)
 * - Halaman 2: Shopee (template raw Order.all / sheet orders)
 * - Mengecek otomatis 2 hari ke belakang s/d tanggal acuan (H-2, H-1, H)
 * - Menghasilkan:
 *   1. Sheet "Nomer pesanan" (semua pesanan terbuka + Instant, Same Day, Reguler & Status RTS)
 *   2. Sheet "BACK LOG TIKTOK" / "BACK LOG SHOPEE" (jam 8:00, 11:00, 16:00 dan riwayat invoice)
 *   3. Sheet "Backlog" (Rekap JKT & SBY per brand dan tanggal H-2, H-1, H + Grand Total)
 */

(function () {
  'use strict';

  const MONTHS_ID_FULL = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const MONTHS_ID_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
  ];

  const CHECKPOINT_HOURS = [8, 11, 16]; // 08:00, 11:00, 16:00 sesuai GSheet BACK LOG TIKTOK
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
  const TIKTOK_TOMORROW_REMINDER = 'Besok, cek ulang pesanan hari ini jika masih belum dikirim.';

  const DEFAULT_BRAND_NAME = 'Marketplace';
  const BRAND_SUGGESTIONS = [
    'Enesis', 'Royal Canin', 'P&G', 'Kispray', 'Plossa',
    'Inaba', 'Ranjani', 'Unilever', 'Nestle', 'Wardah', 'Kao', 'Kalbe'
  ];
  const KNOWN_BRAND_RULES = [
    {
      name: 'Royal Canin',
      filenameRe: /royal[\s_-]*canin/i,
      productRe: /\broyal[\s_-]*canin\b|\brc\s+(?:kitten|adult|persian|hairball|urinary|mini|medium|maxi|poodle|shih|mother|indoor|sterilised|renal|gastro|recovery|sensible|exigent)\b/i
    },
    {
      name: 'P&G',
      filenameRe: /(?:^|[\s_\-[(\/])p\s*&\s*g(?:$|[\s_\-\])\/])|\bprocter\b|\bp[\s_-]?n[\s_-]?g\b/i,
      productRe: /\bp\s*&\s*g\b|\bprocter\b|\bpantene\b|\bhead\s*&\s*shoulders\b|\bdowny\b|\bpampers\b|\bgillette\b|\boral[\s-]*b\b|\bolay\b|\brejoice\b|\bvicks\b|\bherbal\s*essences\b|\bambi\s*pur\b|\bneurobion\b|\bsangobion\b|\bfebreze\b|\bwhisper\b/i
    },
    {
      name: 'Kispray',
      filenameRe: /\bkispray\b/i,
      productRe: null
    },
    {
      name: 'Plossa',
      filenameRe: /\bplossa\b/i,
      productRe: null
    },
    {
      name: 'Enesis',
      filenameRe: /\benesis\b/i,
      productRe: /\benesis\b|\bkispray\b|\bplossa\b|\bforce\s*magic\b|\badem\s*sari\b|\bsoffell\b|\bantis\b|\bvegeta\b|\bamunizer\b|\bscrubber\b|\btesori\b/i
    },
    {
      name: 'Inaba',
      filenameRe: /\binaba\b|\bciao\b/i,
      productRe: /\binaba\b|\bciao\b|\bchuru\b/i
    },
    {
      name: 'Ranjani',
      filenameRe: /\branjani\b|\byouka\b/i,
      productRe: /\branjani\b|\byouka\b/i
    },
    {
      name: 'Whiskas',
      filenameRe: /\bwhiskas\b/i,
      productRe: /\bwhiskas\b/i
    },
    {
      name: 'Pedigree',
      filenameRe: /\bpedigree\b/i,
      productRe: /\bpedigree\b/i
    },
    {
      name: 'Me-O',
      filenameRe: /\bme[\s-]*o\b/i,
      productRe: /\bme[\s-]*o\b/i
    },
    {
      name: 'Unilever',
      filenameRe: /\bunilever\b/i,
      productRe: /\bunilever\b|\blifebuoy\b|\bsunsilk\b|\bdove\b|\bpepsodent\b|\brexona\b|\bclear\b|\bvaseline\b|\bsunlight\b|\brinso\b|\broyco\b|\bbango\b|\bpond'?s\b/i
    },
    {
      name: 'Nestle',
      filenameRe: /\bnestl[eé]\b/i,
      productRe: /\bnestl[eé]\b|\bmilo\b|\bnescafe\b|\bdancow\b|\bbear\s*brand\b|\bkitkat\b|\blactogrow\b|\bcerelac\b/i
    },
    {
      name: "L'Oreal",
      filenameRe: /l['’]?or[eé]al/i,
      productRe: /\bl['’]?or[eé]al\b/i
    },
    {
      name: 'Garnier',
      filenameRe: /\bgarnier\b/i,
      productRe: /\bgarnier\b/i
    },
    {
      name: 'Maybelline',
      filenameRe: /\bmaybelline\b/i,
      productRe: /\bmaybelline\b/i
    },
    {
      name: 'Wardah',
      filenameRe: /\bwardah\b/i,
      productRe: /\bwardah\b/i
    },
    {
      name: 'Nivea',
      filenameRe: /\bnivea\b/i,
      productRe: /\bnivea\b/i
    },
    {
      name: 'Kao',
      filenameRe: /\bkao\b|\bbi[oò]re\b|\blaurier\b|\bmerries\b/i,
      productRe: /\bbi[oò]re\b|\blaurier\b|\bmerries\b|\battack\b|\bmagiclean\b/i
    },
    {
      name: 'Kalbe',
      filenameRe: /\bkalbe\b/i,
      productRe: /\bkalbe\b|\bmorinaga\b|\bchil[\s-]*kid\b|\bdiabetasol\b|\bentrasol\b|\bblackmores\b|\bhydro\s*coco\b/i
    }
  ];

  const PAGE_CONFIGS = {
    tiktok: {
      id: 'tiktok',
      navLabel: 'TikTok & Tokopedia',
      channelLabel: 'TikTok Shop & Tokopedia · Template OrderSKUList',
      heroTitleHtml: 'Rekap pesanan<br class="intro-break" /> TikTok &amp; Tokopedia',
      heroSubtitle: 'Upload file raw OrderSKUList dari TikTok Seller Center, cek prioritas Instant dan Same Day, lalu unduh rekap Excel.',
      dropTitle: 'Tarik file pesanan TikTok ke sini',
      dropSubtitle: 'Template raw TikTok Seller Center · Sheet OrderSKUList (.xlsx, .xls, atau .csv).',
      guideHeading: 'Cara pakai — Template TikTok & Tokopedia',
      step1Title: 'Ambil file pesanan',
      step1DescHtml: 'Ekspor <em>All Orders</em> atau <em>To Ship</em> (sheet <code>OrderSKUList</code>) dari TikTok Seller Center.',
      step2Title: 'Cek backlog dan reminder',
      step2Desc: 'Backlog TikTok mengikuti tanggal WIB. Jam cek 08:00, 11:00, dan 16:00 terisi otomatis saat data tersedia.',
      step3Title: 'Unduh rekap Excel',
      step3Desc: 'Daftar Instant, Same Day, Reguler & RTS, BACK LOG TIKTOK, dan rekap gudang tersedia di satu file.',
      refDateNote: 'Dipakai di Nomer pesanan dan Rekap. Backlog TikTok memakai tanggal WIB.',
      opt2SheetLabel: '2 sheet · Pesanan dan TikTok',
      backlogTabLabel: 'Backlog TikTok',
      backlogSheetName: 'BACK LOG TIKTOK',
      rekapBannerTitle: 'REKAP BACKLOG MARKETPLACE',
      openStatusLabel: 'To ship',
      rtsColumnLabel: 'RTS Time',
      rtsHint: 'Sudah RTS = sudah ada RTS Time  |  Belum RTS = belum diproses RTS',
      rtsHintUi: 'Sudah RTS / Belum RTS: status kelengkapan RTS Time per pesanan.',
      exportFilePrefix: 'Backlog Marketplace',
      masterChannelPrefix: (brand) => `Tiktok & Tokopedia ${brand}`,
      warehouseColLabel: (brand, region) => `Tiktok ${brand} & Tokopedia ${brand} ${region}`
    },
    shopee: {
      id: 'shopee',
      navLabel: 'Shopee',
      channelLabel: 'Shopee Seller Center · Template Order.all (orders)',
      heroTitleHtml: 'Rekap pesanan<br class="intro-break" /> Shopee untuk gudang',
      heroSubtitle: 'Upload file raw Order.all (.xlsx) dari Shopee Seller Center, cek pesanan Perlu Dikirim (Instant, Same Day, Reguler), lalu unduh rekap Excel.',
      dropTitle: 'Tarik file pesanan Shopee ke sini',
      dropSubtitle: 'Template raw Shopee Seller Center · Order.all / Sheet orders (.xlsx, .xls, atau .csv).',
      guideHeading: 'Cara pakai — Template Shopee (Order.all)',
      step1Title: 'Ambil file Order.all Shopee',
      step1DescHtml: 'Ekspor pesanan (<code>Order.all.*.xlsx</code>, sheet <code>orders</code>) dari Shopee Seller Center.',
      step2Title: 'Cek backlog Shopee & status RTS',
      step2Desc: 'Memisahkan pesanan Perlu Dikirim (H-2, H-1, Hari Ini), status RTS / Resi terbit, dan batas kirim secara otomatis.',
      step3Title: 'Unduh rekap Excel Shopee',
      step3Desc: 'Daftar Instant, Same Day, Reguler & RTS, BACK LOG SHOPEE, dan rekap gudang JKT/SBY tersedia di satu file.',
      refDateNote: 'Dipakai di Nomer pesanan dan Rekap. Backlog Shopee memakai tanggal WIB.',
      opt2SheetLabel: '2 sheet · Pesanan dan Shopee',
      backlogTabLabel: 'Backlog Shopee',
      backlogSheetName: 'BACK LOG SHOPEE',
      rekapBannerTitle: 'REKAP BACKLOG SHOPEE',
      openStatusLabel: 'Perlu Dikirim',
      rtsColumnLabel: 'RTS / Atur Kirim',
      rtsHint: 'Sudah RTS = sudah atur pengiriman / no. resi terbit  |  Belum RTS = belum atur pengiriman',
      rtsHintUi: 'Sudah RTS / Belum RTS: status pengaturan kirim & nomor resi Shopee per pesanan.',
      exportFilePrefix: 'Backlog Shopee',
      masterChannelPrefix: (brand) => `Shopee ${brand}`,
      warehouseColLabel: (brand, region) => `Shopee ${brand} ${region}`
    }
  };

  function createPageState() {
    return {
      files: [], // { id, name, sheetName, platform, brand, rowCount, uniqueOrders, exportTs, exportLabel, ordersMap, fileSignature }
      refDateKey: '', // 'YYYY-MM-DD'
      autoRefDate: true,
      activeTab: 'nomer-pesanan', // 'nomer-pesanan' | 'backlog-tiktok' | 'rekap-backlog'
      brandFilter: 'ALL',
      sameDayMode: 'all', // 'all' | 'instant' | 'sameday' | 'reguler'
      includeInterSlotDone: false, // Tampilkan juga Instant/SameDay yang masuk & selesai di sela jam checkpoint
      includeOlderThanH2: false, // Ikutsertakan order terbuka yang lebih lama dari H-2 pada Nomer pesanan
      exportFormat: '3sheet', // '3sheet' | '2sheet' | 'enesis_orig'
      searchQuery: '',
      computed: null
    };
  }

  // Application State per halaman template
  const pagesState = {
    tiktok: createPageState(),
    shopee: createPageState()
  };
  let activePage = 'tiktok';
  let state = pagesState.tiktok;

  function getPageConfig(pageId = activePage) {
    return PAGE_CONFIGS[pageId] || PAGE_CONFIGS.tiktok;
  }

  // ==================== DATE & TIME UTILITIES ====================

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /**
   * Parse tanggal/waktu TikTok secara eksplisit (DD/MM/YYYY HH:mm:ss, YYYY-MM-DD HH:mm:ss, atau Excel serial)
   * TIDAK menggunakan new Date("09/12/2026") agar DD/MM tidak tertukar menjadi MM/DD!
   */
  function parseTikTokDateTime(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number' && !isNaN(raw) && raw > 20000 && raw < 90000) {
      // Excel serial date (epoch 1899-12-30)
      const utcMs = Math.round((raw - 25569) * 86400 * 1000);
      return timestampFromWibMs(utcMs);
    }

    const str = String(raw).trim();
    if (!str || str === '-' || str.toLowerCase() === 'null') return null;

    // Pattern 1: DD/MM/YYYY [HH:mm[:ss]] atau DD-MM-YYYY [HH:mm[:ss]]
    let m = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.\d+)?)?)?$/);
    if (m) {
      const [, day, month, year, hour = '0', minute = '0', second = '0'] = m;
      return makeTimestampObj(+year, +month, +day, +hour, +minute, +second);
    }

    // Tanggal ISO tanpa offset sudah menggunakan WIB.
    m = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.\d+)?)?(?:\s*(Z|[+-]\d{2}:?\d{2}))?)?$/i);
    if (!m) return null;

    const [, year, month, day, hour = '0', minute = '0', second = '0', zone] = m;
    const timestamp = makeTimestampObj(+year, +month, +day, +hour, +minute, +second);
    if (!timestamp || !zone) return timestamp;
    if (zone.toUpperCase() === 'Z') return timestampFromWibMs(timestamp.epochMs + WIB_OFFSET_MS);

    const zoneHours = Number(zone.slice(1, 3));
    const zoneMinutes = Number(zone.slice(-2));
    if (zoneHours > 23 || zoneMinutes > 59) return null;
    const offsetMs = (zoneHours * 60 + zoneMinutes) * 60 * 1000 * (zone[0] === '-' ? -1 : 1);
    return timestampFromWibMs(timestamp.epochMs + WIB_OFFSET_MS - offsetMs);
  }

  function timestampFromWibMs(epochMs) {
    const date = new Date(epochMs);
    return makeTimestampObj(
      date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(),
      date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()
    );
  }

  function makeTimestampObj(Y, M, D, hh, mm, ss) {
    const epochMs = Date.UTC(Y, M - 1, D, hh, mm, ss);
    const date = new Date(epochMs);
    if (
      date.getUTCFullYear() !== Y || date.getUTCMonth() + 1 !== M || date.getUTCDate() !== D ||
      date.getUTCHours() !== hh || date.getUTCMinutes() !== mm || date.getUTCSeconds() !== ss
    ) {
      return null;
    }
    const dateKey = `${Y}-${pad2(M)}-${pad2(D)}`;
    const dateSlash = `${pad2(D)}/${pad2(M)}/${Y}`;
    return {
      Y, M, D, hh, mm, ss,
      dateKey,
      dateSlash,
      dateTimeDisplay: `${dateSlash} ${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`,
      epochMs
    };
  }

  function dateKeyToObj(dateKey) {
    const parts = dateKey.split('-').map(Number);
    return makeTimestampObj(parts[0], parts[1], parts[2], 0, 0, 0);
  }

  function addDays(dateKey, deltaDays) {
    const parts = dateKey.split('-').map(Number);
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
    return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
  }

  function formatDateSlash(dateKey) {
    const [Y, M, D] = dateKey.split('-').map(Number);
    return `${pad2(D)}/${pad2(M)}/${Y}`;
  }

  function formatDateShortId(dateKey) {
    const [, M, D] = dateKey.split('-').map(Number);
    return `${D} ${MONTHS_ID_SHORT[M - 1]}`;
  }

  function formatDateFullId(dateKey) {
    const [Y, M, D] = dateKey.split('-').map(Number);
    return `${D} ${MONTHS_ID_FULL[M - 1]} ${Y}`;
  }

  function getTodayWibDateKey(nowMs = Date.now()) {
    return new Date(nowMs + WIB_OFFSET_MS).toISOString().slice(0, 10);
  }

  function getTodayWibParts(nowMs = Date.now()) {
    const d = new Date(nowMs + WIB_OFFSET_MS);
    const dateKey = d.toISOString().slice(0, 10);
    const hh = pad2(d.getUTCHours());
    const mm = pad2(d.getUTCMinutes());
    const ss = pad2(d.getUTCSeconds());
    return {
      dateKey,
      dateFullId: formatDateFullId(dateKey),
      dateSlash: formatDateSlash(dateKey),
      timeDot: `${hh}.${mm}`,
      timeColon: `${hh}:${mm}:${ss}`
    };
  }

  function getOutputExcelFilename(nowMs = Date.now(), pageId = activePage) {
    const wib = getTodayWibParts(nowMs);
    const cfg = getPageConfig(pageId);
    return `${cfg.exportFilePrefix} ${wib.dateFullId} ${wib.timeDot} WIB.xlsx`;
  }

  function checkpointEpochMs(dateKey, hour) {
    const [Y, M, D] = dateKey.split('-').map(Number);
    return Date.UTC(Y, M - 1, D, hour, 0, 0);
  }

  function extractExportTimestampFromFilename(filename) {
    // Contoh: All order-2026-12-10-14_43.xlsx atau 2026-12-10-10_21
    const m = String(filename).match(/(\d{4})[\-_](\d{2})[\-_](\d{2})[\-_\s]+(\d{2})[_\-:](\d{2})/);
    if (m) {
      return makeTimestampObj(
        parseInt(m[1], 10),
        parseInt(m[2], 10),
        parseInt(m[3], 10),
        parseInt(m[4], 10),
        parseInt(m[5], 10),
        59
      );
    }
    return null;
  }

  function normalizeBrandName(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim();
  }

  function cleanStoreOrBrandText(raw) {
    const cleaned = normalizeBrandName(raw)
      .replace(/\b(?:official\s*(?:store|shop|mall)?|flagship\s*store|indonesia|id)\b/gi, ' ')
      .replace(/[\-|–—]+$/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned;
  }

  function detectBrandFromFilename(filename) {
    const base = String(filename || '').replace(/\.[^.]+$/, '');
    for (const rule of KNOWN_BRAND_RULES) {
      if (rule.filenameRe && rule.filenameRe.test(base)) {
        return rule.name;
      }
    }
    // Jika nama file bukan nama generik export Seller Center, ambil nama brand kustom dari nama file
    const stripped = base
      .replace(/\./g, ' ')
      .replace(/\b\d{4}[\-_]\d{2}[\-_]\d{2}(?:[\-_\s]+\d{2}[_\-:]\d{2}(?:[_\-:]\d{2})?)?\b/g, ' ')
      .replace(/\b\d{8}(?:[\s_\-]+\d{8})?\b/g, ' ')
      .replace(/\bpart[\s_\-]*\d+(?:[\s_\-]*of[\s_\-]*\d+)?\b/gi, ' ')
      .replace(/\b\d{1,2}[\s\-_]*(?:jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|agu(?:stus)?|sep(?:tember)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)[\s\-_]*(?:\d{2,4})?\b/gi, ' ')
      .replace(/\b(?:all\s*orders?|orders?\s*all|semua\s*pesanan|to\s*ship|perlu\s*dikirim|orderskulist|backlog|marketplace|tiktok|tokopedia|shopee|shop|export|orders?|all|pesanan|data|rekap|copy|final|revisi|raw|template|synthetic|test|part|of)\b/gi, ' ')
      .replace(/\(\s*\d+\s*\)/g, ' ')
      .replace(/[_\-]+/g, ' ')
      .replace(/\b\d+\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped && /[a-zA-Z]/.test(stripped) && stripped.length >= 2 && stripped.length <= 40) {
      return stripped;
    }
    return '';
  }

  function detectBrandFromProducts(productSamples, explicitBrands) {
    // Prioritas 1: Kolom Brand / Nama Toko eksplisit di file jika tersedia
    if (explicitBrands && explicitBrands.size > 0) {
      let bestName = '';
      let bestCount = 0;
      for (const [rawName, count] of explicitBrands.entries()) {
        if (count > bestCount) {
          bestCount = count;
          bestName = rawName;
        }
      }
      if (bestName) {
        for (const rule of KNOWN_BRAND_RULES) {
          if ((rule.filenameRe && rule.filenameRe.test(bestName)) || (rule.productRe && rule.productRe.test(bestName))) {
            return rule.name;
          }
        }
        const cleaned = cleanStoreOrBrandText(bestName);
        if (cleaned) return cleaned;
      }
    }

    // Prioritas 2: Voting dari Product Name / Seller SKU
    if (productSamples && productSamples.length > 0) {
      const votes = new Map();
      for (const text of productSamples) {
        for (const rule of KNOWN_BRAND_RULES) {
          if (rule.productRe && rule.productRe.test(text)) {
            votes.set(rule.name, (votes.get(rule.name) || 0) + 1);
            break;
          }
        }
      }
      let winner = '';
      let winnerVotes = 0;
      for (const [brandName, count] of votes.entries()) {
        if (count > winnerVotes) {
          winnerVotes = count;
          winner = brandName;
        }
      }
      if (winner === 'Enesis') {
        let plossaCount = 0;
        let kisprayCount = 0;
        let otherEnesisCount = 0;
        for (const text of productSamples) {
          if (/\bplossa\b/i.test(text)) plossaCount += 1;
          else if (/\bkispray\b/i.test(text)) kisprayCount += 1;
          else if (/\benesis\b|\bforce\s*magic\b|\badem\s*sari\b|\bsoffell\b|\bantis\b|\bvegeta\b|\bamunizer\b|\bscrubber\b|\btesori\b/i.test(text)) {
            otherEnesisCount += 1;
          }
        }
        const subTotal = plossaCount + kisprayCount + otherEnesisCount;
        if (subTotal > 0 && otherEnesisCount === 0) {
          if (plossaCount / subTotal >= 0.95) return 'Plossa';
          if (kisprayCount / subTotal >= 0.95) return 'Kispray';
        }
      }
      if (winner) return winner;
    }

    return '';
  }

  function detectBrandForFile(filename, productSamples, explicitBrands) {
    return (
      detectBrandFromFilename(filename) ||
      detectBrandFromProducts(productSamples, explicitBrands) ||
      DEFAULT_BRAND_NAME
    );
  }

  function formatBrandListLabel(brandNames) {
    const clean = brandNames.map(normalizeBrandName).filter(Boolean);
    if (clean.length === 0) return DEFAULT_BRAND_NAME;
    if (clean.length === 1) return clean[0];
    if (clean.length === 2) return `${clean[0]} & ${clean[1]}`;
    return clean.join(', ');
  }

  // ==================== BUSINESS CLASSIFIERS ====================

  function isToShipStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return (
      s === 'to ship' ||
      s === 'perlu dikirim' ||
      s === 'menunggu pengiriman' ||
      s === 'siap dikirim' ||
      s === 'awaiting shipment' ||
      s === 'awaiting collection'
    );
  }

  function isCancelledStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return s === 'batal' || s.startsWith('dibatalkan') || s.startsWith('cancel');
  }

  function isUnpaidStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return s === 'belum bayar' || s === 'unpaid' || s === 'menunggu pembayaran';
  }

  function isShopeeDispatchedStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return (
      s === 'sedang dikirim' ||
      s === 'telah dikirim' ||
      s === 'dikirim' ||
      s === 'selesai' ||
      s === 'shipped' ||
      s === 'completed' ||
      s === 'delivered' ||
      s.startsWith('pesanan diterima')
    );
  }

  function buildOrderRtsInfo(platform, isToShip, rtsTs, trackingId, pickupMode) {
    if (platform === 'shopee') {
      if (rtsTs) {
        return { isRtsReady: true, rtsDisplayLabel: rtsTs.dateTimeDisplay };
      }
      const hasResi = Boolean(trackingId && trackingId !== '-');
      if (isToShip && hasResi) {
        return {
          isRtsReady: true,
          rtsDisplayLabel: pickupMode ? `Resi Terbit (${pickupMode})` : 'Resi Terbit'
        };
      }
      return { isRtsReady: false, rtsDisplayLabel: 'Belum RTS' };
    }
    return {
      isRtsReady: Boolean(rtsTs),
      rtsDisplayLabel: rtsTs ? rtsTs.dateTimeDisplay : 'Belum RTS'
    };
  }

  function classifyWarehouse(whName) {
    const w = String(whName || '').toLowerCase();
    if (w.includes('surabaya') || w.includes('sby') || w.includes('sidoarjo') || w.includes('jatim')) {
      return 'SBY';
    }
    return 'JKT';
  }

  function classifyDeliveryType(deliveryOption, shippingProvider) {
    for (const source of [deliveryOption, shippingProvider]) {
      const label = normalizeHeader(source);
      if (/same[\s_-]*day|\bhari yang sama\b/.test(label)) return 'SAME DAY';
      if (label.includes('instan')) return 'INSTANT';
      if (/\b(?:regular|reguler|standard|standar|economy|ekonomi)\b/.test(label)) return 'REGULER';
    }
    return 'REGULER';
  }

  // ==================== EXCEL / CSV PARSER ====================

  function normalizeHeader(h) {
    return String(h || '')
      .trim()
      .toLowerCase()
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ');
  }

  function getCellString(sheet, r, c) {
    const addr = XLSX.utils.encode_cell({ r, c });
    const cell = sheet[addr];
    if (!cell) return '';
    if (typeof cell.v === 'string') return cell.v.trim();
    if (cell.w !== undefined && cell.w !== null && !String(cell.w).includes('E+')) {
      return String(cell.w).trim();
    }
    if (cell.v !== undefined && cell.v !== null) return String(cell.v).trim();
    return '';
  }

  function getCellRawOrString(sheet, r, c) {
    const addr = XLSX.utils.encode_cell({ r, c });
    const cell = sheet[addr];
    if (!cell) return '';
    if (typeof cell.v === 'number' && cell.t === 'n') return cell.v;
    return getCellString(sheet, r, c);
  }

  function findTargetSheetAndHeader(workbook, preferredPlatform = activePage) {
    const names = workbook.SheetNames || [];
    const candidates = [];

    for (const name of names) {
      const sheet = workbook.Sheets[name];
      if (!sheet || !sheet['!ref']) continue;
      const range = XLSX.utils.decode_range(sheet['!ref']);
      const maxHeaderRow = Math.min(range.e.r, range.s.r + 10);

      for (let r = range.s.r; r <= maxHeaderRow; r++) {
        const headerMap = {};
        for (let c = range.s.c; c <= range.e.c; c++) {
          const val = normalizeHeader(getCellString(sheet, r, c));
          if (val && headerMap[val] === undefined) {
            headerMap[val] = c;
          }
        }
        const hasOrderId =
          headerMap['order id'] !== undefined ||
          headerMap['no. pesanan'] !== undefined ||
          headerMap['nomor pesanan'] !== undefined ||
          headerMap['no pesanan'] !== undefined ||
          headerMap['invoice'] !== undefined;
        const hasStatus =
          headerMap['order status'] !== undefined ||
          headerMap['status pesanan'] !== undefined;

        if (hasOrderId && hasStatus) {
          const lowerSheet = name.trim().toLowerCase();
          const isOrderSkuList = lowerSheet === 'orderskulist';
          const isShopeeSheet = lowerSheet === 'orders';
          const hasShopeeCols =
            headerMap['no. pesanan'] !== undefined ||
            headerMap['waktu pengiriman diatur'] !== undefined ||
            headerMap['diskon dari shopee'] !== undefined ||
            headerMap['pesanan harus dikirimkan sebelum (menghindari keterlambatan)'] !== undefined ||
            headerMap['opsi pengiriman'] !== undefined;
          const hasTiktokCols =
            headerMap['order id'] !== undefined ||
            headerMap['rts time'] !== undefined ||
            headerMap['delivery option'] !== undefined ||
            headerMap['order substatus'] !== undefined;
          const platform =
            (isShopeeSheet || hasShopeeCols) && !isOrderSkuList && !hasTiktokCols
              ? 'shopee'
              : 'tiktok';
          const rowSpan = range.e.r - r;
          candidates.push({
            sheetName: name,
            sheet,
            range,
            headerRow: r,
            headerMap,
            isOrderSkuList,
            isShopeeSheet,
            platform,
            rowSpan
          });
          break;
        }
      }
    }

    if (candidates.length === 0) {
      throw new Error(
        'Tidak ditemukan sheet template pesanan TikTok ("OrderSKUList" / "Order ID") atau Shopee ("orders" / "No. Pesanan"). Pastikan file berasal dari Export Order Seller Center.'
      );
    }

    candidates.sort((a, b) => {
      const aExact = preferredPlatform === 'shopee' ? a.isShopeeSheet : a.isOrderSkuList;
      const bExact = preferredPlatform === 'shopee' ? b.isShopeeSheet : b.isOrderSkuList;
      if (aExact !== bExact) return aExact ? -1 : 1;
      const aMatch = a.platform === preferredPlatform;
      const bMatch = b.platform === preferredPlatform;
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
      if (a.isOrderSkuList !== b.isOrderSkuList) return a.isOrderSkuList ? -1 : 1;
      if (a.isShopeeSheet !== b.isShopeeSheet) return a.isShopeeSheet ? -1 : 1;
      return b.rowSpan - a.rowSpan;
    });

    return candidates[0];
  }

  function pickCol(headerMap, aliases) {
    for (const alias of aliases) {
      if (headerMap[alias] !== undefined) return headerMap[alias];
    }
    return -1;
  }

  function parseWorkbookBuffer(arrayBuffer, filename, brandOverride, preferredPlatform = activePage) {
    const isCsv = /\.csv$/i.test(filename);
    const workbook = XLSX.read(arrayBuffer, {
      type: 'array',
      raw: isCsv, // Penting untuk CSV agar 18-digit Order ID tidak dikonversi ke float!
      cellDates: false
    });

    const target = findTargetSheetAndHeader(workbook, preferredPlatform);
    const { sheet, range, headerRow, headerMap, sheetName, platform } = target;

    const cols = {
      orderId: pickCol(headerMap, ['order id', 'no. pesanan', 'nomor pesanan', 'no pesanan', 'invoice']),
      orderStatus: pickCol(headerMap, ['order status', 'status pesanan']),
      orderSubstatus: pickCol(headerMap, ['order substatus', 'substatus pesanan']),
      pickupMode: pickCol(headerMap, ['antar ke counter/ pick-up', 'antar ke counter/pick-up']),
      shipByTime: pickCol(headerMap, ['pesanan harus dikirimkan sebelum (menghindari keterlambatan)', 'batas waktu pengiriman']),
      createdTime: pickCol(headerMap, ['created time', 'waktu pesanan dibuat', 'waktu dibuat', 'tanggal dibuat']),
      dateOnly: pickCol(headerMap, ['date', 'tanggal']),
      paidTime: pickCol(headerMap, ['paid time', 'waktu pembayaran dilakukan', 'waktu pembayaran', 'waktu dibayar']),
      rtsTime: pickCol(headerMap, ['rts time', 'waktu rts', 'waktu pengiriman diatur']),
      shippedTime: pickCol(headerMap, ['shipped time', 'waktu pengiriman', 'waktu dikirim']),
      deliveredTime: pickCol(headerMap, ['delivered time', 'waktu diterima', 'waktu pesanan selesai']),
      cancelledTime: pickCol(headerMap, ['cancelled time', 'canceled time', 'waktu pembatalan']),
      warehouse: pickCol(headerMap, ['warehouse name', 'nama gudang', 'warehouse']),
      trackingId: pickCol(headerMap, ['tracking id', 'no. resi', 'nomor resi', 'no resi', 'resi']),
      deliveryOption: pickCol(headerMap, ['delivery option', 'opsi pengiriman', 'tipe pengiriman']),
      shippingProvider: pickCol(headerMap, ['shipping provider name', 'jasa kirim', 'kurir']),
      productName: pickCol(headerMap, ['product name', 'nama produk']),
      sellerSku: pickCol(headerMap, ['seller sku', 'nomor referensi sku', 'sku induk', 'sku penjual']),
      brandCol: pickCol(headerMap, ['brand', 'merek', 'nama brand', 'shop name', 'store name', 'nama toko', 'seller name']),
      quantity: pickCol(headerMap, ['quantity', 'jumlah']),
      orderChannel: pickCol(headerMap, ['order channel', 'kanal pesanan', 'tipe pesanan']),
      tokopediaInvoice: pickCol(headerMap, ['tokopedia invoice number'])
    };

    const ordersMap = new Map();
    const productSamples = [];
    const explicitBrands = new Map();
    let rawDataRows = 0;
    let maxObservedTs = null;

    for (let r = headerRow + 1; r <= range.e.r; r++) {
      const orderId = getCellString(sheet, r, cols.orderId).replace(/^['"]+/, '');
      if (!orderId) continue;

      // Skip baris ke-2 deskripsi template TikTok ("Platform unique order ID.")
      const lowId = orderId.toLowerCase();
      if (
        lowId.includes('platform unique') ||
        lowId.includes('unique order') ||
        lowId === 'order id' ||
        lowId === 'no. pesanan' ||
        lowId.includes('id pesanan')
      ) {
        continue;
      }

      const orderStatus = getCellString(sheet, r, cols.orderStatus);
      if (orderStatus.toLowerCase().includes('current order status')) continue;

      rawDataRows++;

      const createdRaw = cols.createdTime >= 0 ? getCellRawOrString(sheet, r, cols.createdTime) : '';
      const dateOnlyRaw = cols.dateOnly >= 0 ? getCellRawOrString(sheet, r, cols.dateOnly) : '';
      const createdTs = parseTikTokDateTime(createdRaw) || parseTikTokDateTime(dateOnlyRaw);
      if (!createdTs) continue;

      let paidTs = cols.paidTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.paidTime)) : null;
      const rawRtsTs = cols.rtsTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.rtsTime)) : null;
      let shippedTs = cols.shippedTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.shippedTime)) : null;
      const deliveredTs = cols.deliveredTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.deliveredTime)) : null;
      const cancelledTs = cols.cancelledTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.cancelledTime)) : null;
      const shipByTs = cols.shipByTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.shipByTime)) : null;

      const isToShip = isToShipStatus(orderStatus);
      const isCancelled = isCancelledStatus(orderStatus);
      const isUnpaid = isUnpaidStatus(orderStatus);
      const isDispatched = !isToShip && !isCancelled && !isUnpaid && isShopeeDispatchedStatus(orderStatus);

      let rtsTs = rawRtsTs;
      if (platform === 'shopee') {
        if (isToShip) {
          rtsTs = rawRtsTs;
          shippedTs = null;
        } else if (isDispatched) {
          rtsTs = rawRtsTs;
          shippedTs = shippedTs || rawRtsTs || deliveredTs;
        } else if (isCancelled || isUnpaid) {
          rtsTs = null;
          shippedTs = null;
          if (isUnpaid) paidTs = null;
        }
      }

      for (const ts of [createdTs, paidTs, rawRtsTs, shippedTs, deliveredTs, cancelledTs]) {
        if (ts && (!maxObservedTs || ts.epochMs > maxObservedTs.epochMs)) {
          maxObservedTs = ts;
        }
      }

      const rawSubstatus = cols.orderSubstatus >= 0 ? getCellString(sheet, r, cols.orderSubstatus) : '';
      const pickupMode = cols.pickupMode >= 0 ? getCellString(sheet, r, cols.pickupMode) : '';
      const orderSubstatus =
        rawSubstatus ||
        (platform === 'shopee'
          ? [pickupMode, shipByTs ? `Batas: ${shipByTs.dateTimeDisplay.slice(0, 16)}` : ''].filter(Boolean).join(' · ')
          : '');
      const warehouseName = cols.warehouse >= 0 ? getCellString(sheet, r, cols.warehouse) : '';
      const trackingId = cols.trackingId >= 0 ? getCellString(sheet, r, cols.trackingId).replace(/^['"]+/, '') : '';
      const deliveryOption = cols.deliveryOption >= 0 ? getCellString(sheet, r, cols.deliveryOption) : '';
      const shippingProvider = cols.shippingProvider >= 0 ? getCellString(sheet, r, cols.shippingProvider) : '';
      const productName = cols.productName >= 0 ? getCellString(sheet, r, cols.productName) : '';
      const sellerSku = cols.sellerSku >= 0 ? getCellString(sheet, r, cols.sellerSku) : '';
      const rawBrandVal = cols.brandCol >= 0 ? normalizeBrandName(getCellString(sheet, r, cols.brandCol)) : '';
      const qtyVal = cols.quantity >= 0 ? parseInt(getCellString(sheet, r, cols.quantity), 10) || 1 : 1;
      const orderChannel = cols.orderChannel >= 0 ? getCellString(sheet, r, cols.orderChannel) : '';

      if (rawBrandVal && rawBrandVal !== '-') {
        explicitBrands.set(rawBrandVal, (explicitBrands.get(rawBrandVal) || 0) + 1);
      }
      if (productName || sellerSku) {
        productSamples.push(`${productName} ${sellerSku}`);
      }

      if (!ordersMap.has(orderId)) {
        const rtsInfo = buildOrderRtsInfo(platform, isToShip, rtsTs, trackingId, pickupMode);
        ordersMap.set(orderId, {
          orderId,
          platform,
          orderStatus,
          orderSubstatus,
          pickupMode,
          shipByTs,
          isToShip,
          createdTs,
          dateKey: createdTs.dateKey,
          dateSlash: createdTs.dateSlash,
          paidTs,
          rtsTs,
          isRtsReady: rtsInfo.isRtsReady,
          rtsDisplayLabel: rtsInfo.rtsDisplayLabel,
          shippedTs,
          cancelledTs,
          warehouseName: warehouseName || '-',
          warehouseRegion: classifyWarehouse(warehouseName),
          trackingId: trackingId || '',
          deliveryOption: deliveryOption || '-',
          shippingProvider: shippingProvider || '',
          deliveryCategory: classifyDeliveryType(deliveryOption, shippingProvider),
          orderChannel,
          skuLines: 1,
          totalQty: qtyVal,
          products: productName ? [`${productName}${sellerSku ? ' (' + sellerSku + ')' : ''} x${qtyVal}`] : []
        });
      } else {
        const existing = ordersMap.get(orderId);
        existing.skuLines += 1;
        existing.totalQty += qtyVal;
        existing.trackingId ||= trackingId;
        existing.pickupMode ||= pickupMode;
        existing.shipByTs ??= shipByTs;
        existing.paidTs ??= paidTs;
        existing.rtsTs ??= rtsTs;
        existing.shippedTs ??= shippedTs;
        existing.cancelledTs ??= cancelledTs;
        if (!existing.orderStatus && orderStatus) {
          existing.orderStatus = orderStatus;
          existing.isToShip = isToShipStatus(orderStatus);
        }
        existing.orderSubstatus ||= orderSubstatus;
        if ((!existing.warehouseName || existing.warehouseName === '-') && warehouseName) {
          existing.warehouseName = warehouseName;
          existing.warehouseRegion = classifyWarehouse(warehouseName);
        }
        if (existing.deliveryOption === '-' && deliveryOption && deliveryOption !== '-') {
          existing.deliveryOption = deliveryOption;
        }
        existing.shippingProvider ||= shippingProvider;
        existing.deliveryCategory = classifyDeliveryType(existing.deliveryOption, existing.shippingProvider);
        const rtsInfo = buildOrderRtsInfo(existing.platform, existing.isToShip, existing.rtsTs, existing.trackingId, existing.pickupMode);
        existing.isRtsReady = rtsInfo.isRtsReady;
        existing.rtsDisplayLabel = rtsInfo.rtsDisplayLabel;
        if (productName && existing.products.length < 5) {
          existing.products.push(`${productName}${sellerSku ? ' (' + sellerSku + ')' : ''} x${qtyVal}`);
        }
      }
    }

    if (ordersMap.size === 0) {
      throw new Error('Tidak ada pesanan dengan tanggal yang valid.');
    }

    const exportTs = extractExportTimestampFromFilename(filename) ?? maxObservedTs;
    const brand = normalizeBrandName(brandOverride) || detectBrandForFile(filename, productSamples, explicitBrands);

    return {
      id: 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name: filename,
      sheetName,
      platform,
      brand,
      rowCount: rawDataRows,
      uniqueOrders: ordersMap.size,
      exportTs,
      exportLabel: exportTs.dateTimeDisplay,
      ordersMap
    };
  }

  // ==================== BACKLOG COMPUTATION ENGINE ====================

  function mergeAllOrders() {
    // Gabungkan order dari semua file (jika ada beberapa file diupload, file dengan exportTs terbaru menang)
    const sortedFiles = [...state.files].sort((a, b) => {
      const ta = a.exportTs ? a.exportTs.epochMs : 0;
      const tb = b.exportTs ? b.exportTs.epochMs : 0;
      return ta - tb;
    });

    const brandOrder = [];
    for (const f of state.files) {
      const b = normalizeBrandName(f.brand) || DEFAULT_BRAND_NAME;
      if (!brandOrder.includes(b)) brandOrder.push(b);
    }

    const byBrand = new Map();
    for (const b of brandOrder) {
      byBrand.set(b, new Map());
    }
    const allOrders = new Map();
    let latestExportTs = null;
    let maxOrderDateKey = '';

    for (const f of sortedFiles) {
      if (f.exportTs && (!latestExportTs || f.exportTs.epochMs > latestExportTs.epochMs)) {
        latestExportTs = f.exportTs;
      }
      const brandName = normalizeBrandName(f.brand) || DEFAULT_BRAND_NAME;
      if (!byBrand.has(brandName)) byBrand.set(brandName, new Map());
      const brandMap = byBrand.get(brandName);
      for (const [oid, ord] of f.ordersMap.entries()) {
        const tagged = { ...ord, brand: brandName, sourceFile: f.name };
        brandMap.set(oid, tagged);
        allOrders.set(oid, tagged);
        if (!maxOrderDateKey || ord.dateKey > maxOrderDateKey) {
          maxOrderDateKey = ord.dateKey;
        }
      }
    }

    return { byBrand, brandOrder, allOrders, latestExportTs, maxOrderDateKey };
  }

  /**
   * Evaluasi apakah order sedang berstatus "To ship" (backlog) pada suatu titik waktu T (epochMs)
   */
  function wasOrderBacklogAtTime(ord, slotEpochMs) {
    const entryTs = ord.paidTs || ord.rtsTs || ((ord.isToShip || ord.shippedTs) ? ord.createdTs : null);
    if (!entryTs) return false;
    if (entryTs.epochMs > slotEpochMs) return false;

    // Jika sudah dikirim pada atau sebelum slotEpochMs -> sudah bukan backlog
    if (ord.shippedTs && ord.shippedTs.epochMs <= slotEpochMs) return false;

    // Jika sudah dibatalkan pada atau sebelum slotEpochMs -> sudah bukan backlog
    if (ord.cancelledTs && ord.cancelledTs.epochMs <= slotEpochMs) return false;

    // Safeguard jika status sudah Shipped/Completed/Canceled tetapi kolom waktu kosong
    if (!ord.isToShip && !ord.shippedTs && !ord.cancelledTs) {
      return false;
    }

    return true;
  }

  function getTiktokSnapshot(files) {
    const latestByBrand = new Map();
    for (const file of files) {
      const ts = file.exportTs;
      const brandName = normalizeBrandName(file.brand) || DEFAULT_BRAND_NAME;
      if (!ts || (state.brandFilter !== 'ALL' && brandName !== state.brandFilter)) continue;
      const previous = latestByBrand.get(brandName);
      if (!previous || ts.epochMs > previous.epochMs) latestByBrand.set(brandName, ts);
    }
    // Semua brand yang digabung harus punya data untuk jam checkpoint yang sama.
    return [...latestByBrand.values()].sort((a, b) => a.epochMs - b.epochMs)[0];
  }

  function buildTiktokDailyBlocks(orders, nowWibMs, cutoffMs) {
    const todayKey = new Date(nowWibMs).toISOString().slice(0, 10);
    const validOrders = orders
      .filter((order) => order.createdTs.epochMs <= nowWibMs)
      .sort((a, b) => a.createdTs.epochMs - b.createdTs.epochMs);

    const earliestOrderMs = validOrders.reduce(
      (first, order) => Math.min(first, order.createdTs.epochMs),
      Infinity
    );

    const ordersByDate = new Map();
    for (const order of validOrders) {
      const dayOrders = ordersByDate.get(order.dateKey) ?? [];
      dayOrders.push(order);
      ordersByDate.set(order.dateKey, dayOrders);
    }

    return [-2, -1, 0, 1].map((offset) => {
      const dateKey = addDays(todayKey, offset);
      const dateShort = formatDateShortId(dateKey);
      const isReminder = offset >= 0;
      const groupLabel =
        offset === -2 ? 'Backlog (H-2)'
          : offset === -1 ? 'Backlog (H-1)'
            : offset === 0 ? 'Pesanan Hari Ini (Reminder)'
              : 'Reminder Besok';
      const shortGroupLabel =
        offset === -2 ? 'Backlog (H-2)'
          : offset === -1 ? 'Backlog (H-1)'
            : offset === 0 ? 'Hari Ini (Reminder)'
              : 'Reminder Besok';
      const dayOrders = ordersByDate.get(dateKey) ?? [];
      const slots = CHECKPOINT_HOURS.map((hour) => {
        const slotMs = checkpointEpochMs(dateKey, hour);
        return { label: hour + ':00', slotMs, available: slotMs <= cutoffMs && earliestOrderMs <= slotMs };
      });

      const counts = {
        INSTANT: slots.map((slot) => slot.available ? 0 : null),
        'SAME DAY': slots.map((slot) => slot.available ? 0 : null),
        REGULER: slots.map((slot) => slot.available ? 0 : null)
      };
      const invoiceTrackerRows = [];
      const pendingOrders = dayOrders.filter((order) => order.isToShip && !order.shippedTs && !order.cancelledTs);
      const pendingByType = { INSTANT: 0, 'SAME DAY': 0, REGULER: 0 };
      const pendingByWh = { JKT: 0, SBY: 0 };
      const pendingRts = { done: 0, pending: 0 };
      for (const pOrd of pendingOrders) {
        pendingByType[pOrd.deliveryCategory] = (pendingByType[pOrd.deliveryCategory] || 0) + 1;
        pendingByWh[pOrd.warehouseRegion] = (pendingByWh[pOrd.warehouseRegion] || 0) + 1;
        if (pOrd.isRtsReady) pendingRts.done += 1;
        else pendingRts.pending += 1;
      }

      for (const order of validOrders) {
        const awaiting = slots.map((slot) => slot.available && wasOrderBacklogAtTime(order, slot.slotMs));
        awaiting.forEach((open, i) => {
          if (open) counts[order.deliveryCategory][i]++;
        });

        if (order.deliveryCategory === 'REGULER') continue;
        const wasAwaiting = awaiting.some(Boolean);
        const shippedOnThisDay = Boolean(order.shippedTs && order.shippedTs.dateKey === dateKey);
        if (!wasAwaiting && !(state.includeInterSlotDone && shippedOnThisDay)) continue;

        const shippedAt = order.shippedTs?.epochMs ?? Infinity;
        const cancelledAt = order.cancelledTs?.epochMs ?? Infinity;
        const endedAt = Math.min(shippedAt, cancelledAt);
        let observedOpen = false;
        let reportedEnd = false;
        const statuses = slots.map((slot, i) => {
          if (!slot.available) return null;
          if (awaiting[i]) {
            observedOpen = true;
            return 'on process';
          }
          const canShowInterSlotDone =
            state.includeInterSlotDone && !wasAwaiting && shippedOnThisDay && shippedAt < cancelledAt;
          if (!reportedEnd && (observedOpen || canShowInterSlotDone) && endedAt <= slot.slotMs) {
            reportedEnd = true;
            return cancelledAt <= shippedAt ? 'dibatalkan' : 'done';
          }
          return '-';
        });

        if (statuses.some((status) => status && status !== '-')) {
          invoiceTrackerRows.push({
            orderId: order.orderId,
            deliveryCategory: order.deliveryCategory,
            createdDisplay: order.createdTs.dateTimeDisplay,
            shippedDisplay: order.shippedTs?.dateTimeDisplay ?? '-',
            statuses
          });
        }
      }

      return {
        offset,
        dateKey,
        dateShort,
        dateSlash: formatDateSlash(dateKey),
        groupLabel,
        shortGroupLabel,
        dateLabel: `${dateShort} · ${shortGroupLabel}`,
        isReminder,
        slots,
        counts,
        invoiceTrackerRows,
        pendingOrders,
        pendingByType,
        pendingByWh,
        pendingRts,
        pendingCount: dayOrders.length ? pendingOrders.length : null
      };
    });
  }

  function computeRtsBreakdown(ordersList) {
    const byType = {
      INSTANT: { total: 0, rtsDone: 0, rtsPending: 0 },
      'SAME DAY': { total: 0, rtsDone: 0, rtsPending: 0 },
      REGULER: { total: 0, rtsDone: 0, rtsPending: 0 }
    };
    let total = 0;
    let rtsDone = 0;
    let rtsPending = 0;
    for (const ord of ordersList) {
      const bucket = byType[ord.deliveryCategory] || byType.REGULER;
      bucket.total += 1;
      total += 1;
      if (ord.isRtsReady) {
        bucket.rtsDone += 1;
        rtsDone += 1;
      } else {
        bucket.rtsPending += 1;
        rtsPending += 1;
      }
    }
    return { total, rtsDone, rtsPending, byType };
  }

  function computeBacklogData() {
    if (state.files.length === 0) {
      state.computed = null;
      return null;
    }

    const { byBrand, brandOrder, allOrders, latestExportTs, maxOrderDateKey } = mergeAllOrders();

    if ((state.autoRefDate || !state.refDateKey) && maxOrderDateKey) {
      state.refDateKey = maxOrderDateKey;
    }
    const refDateKey = state.refDateKey || maxOrderDateKey;

    // 2 Hari ke Belakang + Hari Acuan: [H-2, H-1, H]
    const checkDates = [
      addDays(refDateKey, -2), // H-2
      addDays(refDateKey, -1), // H-1
      refDateKey               // H
    ];
    const checkDateSet = new Set(checkDates);
    const minDateKey = checkDates[0];

    // Pilih koleksi order sesuai filter brand aktif untuk Sheet 1 (Nomer pesanan) & Sheet 2 (BACK LOG TIKTOK)
    const activeOrdersIter =
      state.brandFilter === 'ALL'
        ? Array.from(allOrders.values())
        : Array.from((byBrand.get(state.brandFilter) || new Map()).values());
    const activeBrandLabel =
      state.brandFilter === 'ALL' ? formatBrandListLabel(brandOrder) : state.brandFilter;

    // Cek order "To ship" di rentang [H-2 .. H] dan yang lebih lama dari H-2
    const toShipInWindow = [];
    const toShipOlderThanH2 = [];
    const toShipFuture = [];

    for (const ord of activeOrdersIter) {
      if (!ord.isToShip) continue;
      if (checkDateSet.has(ord.dateKey)) {
        toShipInWindow.push(ord);
      } else if (ord.dateKey < minDateKey) {
        toShipOlderThanH2.push(ord);
      } else if (ord.dateKey > refDateKey) {
        toShipFuture.push(ord);
      }
    }

    // Urutkan terbaru ke terlama (sesuai file Backlog Enesis 10 Desember 2026.xlsx)
    const sortNewestFirst = (a, b) => {
      if (b.createdTs.epochMs !== a.createdTs.epochMs) {
        return b.createdTs.epochMs - a.createdTs.epochMs;
      }
      return b.orderId.localeCompare(a.orderId);
    };

    toShipInWindow.sort(sortNewestFirst);
    toShipOlderThanH2.sort(sortNewestFirst);

    const nomerPesananList = state.includeOlderThanH2
      ? [...toShipInWindow, ...toShipOlderThanH2]
      : [...toShipInWindow];

    const ordersByType = {
      INSTANT: nomerPesananList.filter((order) => order.deliveryCategory === 'INSTANT'),
      'SAME DAY': nomerPesananList.filter((order) => order.deliveryCategory === 'SAME DAY'),
      REGULER: nomerPesananList.filter((order) => order.deliveryCategory === 'REGULER')
    };
    const rtsSummary = computeRtsBreakdown(nomerPesananList);

    const nowWibMs = Date.now() + WIB_OFFSET_MS;
    const todayWibKey = new Date(nowWibMs).toISOString().slice(0, 10);
    const todayWibFullId = formatDateFullId(todayWibKey);
    const todayWibSlash = formatDateSlash(todayWibKey);
    const isRefToday = refDateKey === todayWibKey;

    // ==================== REKAP JKT / SBY PER TANGGAL (H-2, H-1, H) ====================
    function buildBrandSummary(ordersList) {
      const rows = checkDates.map((dk, idx) => ({
        dateKey: dk,
        dateSlash: formatDateSlash(dk),
        roleLabel:
          idx === 0 ? 'Backlog (H-2)'
            : idx === 1 ? 'Backlog (H-1)'
              : isRefToday ? 'Pesanan Hari Ini (H)' : 'Pesanan Hari Acuan (H)',
        isBacklog: idx < 2,
        JKT: 0,
        SBY: 0,
        INSTANT: 0,
        'SAME DAY': 0,
        REGULER: 0,
        rtsDone: 0,
        rtsPending: 0,
        total: 0
      }));
      const idxByDate = new Map(checkDates.map((dk, i) => [dk, i]));

      for (const ord of ordersList) {
        if (!ord.isToShip) continue;
        const idx = idxByDate.get(ord.dateKey);
        if (idx === undefined) continue;
        rows[idx][ord.warehouseRegion] += 1;
        rows[idx][ord.deliveryCategory] += 1;
        if (ord.isRtsReady) rows[idx].rtsDone += 1;
        else rows[idx].rtsPending += 1;
        rows[idx].total += 1;
      }

      const sumRows = (subset) => subset.reduce(
        (acc, r) => {
          acc.JKT += r.JKT;
          acc.SBY += r.SBY;
          acc.INSTANT += r.INSTANT;
          acc['SAME DAY'] += r['SAME DAY'];
          acc.REGULER += r.REGULER;
          acc.rtsDone += r.rtsDone;
          acc.rtsPending += r.rtsPending;
          acc.total += r.total;
          return acc;
        },
        { JKT: 0, SBY: 0, INSTANT: 0, 'SAME DAY': 0, REGULER: 0, rtsDone: 0, rtsPending: 0, total: 0 }
      );

      const totals = sumRows(rows);
      const backlogTotals = sumRows(rows.slice(0, 2));
      const currentDayRow = rows[2];

      return { rows, totals, backlogTotals, currentDayRow };
    }

    const activeSummary = buildBrandSummary(activeOrdersIter);
    const brandSummaries = brandOrder.map((brand) => {
      const summary = buildBrandSummary(Array.from((byBrand.get(brand) || new Map()).values()));
      return { brand, ...summary };
    });

    const warehouseNames = Array.from(
      new Set(
        (nomerPesananList.length > 0 ? nomerPesananList : activeOrdersIter)
          .map((o) => o.warehouseName)
          .filter((name) => name && name !== '-')
      )
    );

    const tiktokSnapshot = getTiktokSnapshot(state.files);
    const tiktokCutoffMs = Math.min(nowWibMs, tiktokSnapshot?.epochMs ?? -Infinity);
    const cutoffIso = tiktokSnapshot ? new Date(tiktokCutoffMs).toISOString() : '';
    const tiktokDailyBlocks = buildTiktokDailyBlocks(activeOrdersIter, nowWibMs, tiktokCutoffMs);

    state.computed = {
      platform: activePage,
      refDateKey,
      refDateFullId: formatDateFullId(refDateKey),
      refDateSlash: formatDateSlash(refDateKey),
      todayWibKey,
      todayWibFullId,
      todayWibSlash,
      isRefToday,
      checkDates,
      periodLabel: `${formatDateSlash(checkDates[0])} s/d ${formatDateSlash(checkDates[2])} (H-2 s/d H)`,
      latestExportLabel: latestExportTs ? latestExportTs.dateTimeDisplay : '-',
      activeBrandLabel,
      warehouseSummaryLabel: warehouseNames.length > 0 ? warehouseNames.slice(0, 3).join(' · ') : 'Gudang JKT & SBY',
      totalUniqueAllStatuses: activeOrdersIter.length,
      nomerPesananList,
      ordersByType,
      rtsSummary,
      toShipInWindow,
      toShipOlderThanH2,
      activeSummary,
      brandSummaries,
      tiktokCutoffLabel: cutoffIso ? `${formatDateSlash(cutoffIso.slice(0, 10))} ${cutoffIso.slice(11, 19)}` : '',
      tiktokDailyBlocks
    };

    return state.computed;
  }

  // ==================== EXCELJS STYLED EXPORT ====================

  const THIN_BORDER = {
    top: { style: 'thin', color: { argb: 'FF999999' } },
    left: { style: 'thin', color: { argb: 'FF999999' } },
    bottom: { style: 'thin', color: { argb: 'FF999999' } },
    right: { style: 'thin', color: { argb: 'FF999999' } }
  };

  function fillSolid(argb) {
    return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
  }

  function writeExcelRtsCells(ws, timeAddress, statusAddress, order) {
    const timestamp = order?.rtsTs || null;
    const isReady = Boolean(order?.isRtsReady || timestamp);
    const displayLabel = order?.rtsDisplayLabel || (timestamp ? timestamp.dateTimeDisplay : 'Belum RTS');

    const timeCell = ws.getCell(timeAddress);
    if (timestamp) {
      // epochMs menyimpan jam lokal dari ekspor dalam komponen UTC.
      timeCell.value = new Date(timestamp.epochMs);
      timeCell.numFmt = 'dd/mm/yyyy hh:mm:ss';
      timeCell.font = { name: 'Calibri', size: 10 };
    } else if (isReady) {
      timeCell.value = displayLabel;
      timeCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF245747' } };
    } else {
      timeCell.value = 'Belum RTS';
      timeCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF7B4E1E' } };
    }
    timeCell.border = THIN_BORDER;
    timeCell.alignment = { horizontal: 'center', vertical: 'middle' };

    const statusCell = ws.getCell(statusAddress);
    statusCell.value = isReady ? 'Sudah RTS' : 'Belum RTS';
    statusCell.font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: isReady ? 'FF245747' : 'FF7B4E1E' }
    };
    statusCell.fill = fillSolid(isReady ? 'FFE2EFDA' : 'FFFFF2CC');
    statusCell.border = THIN_BORDER;
    statusCell.alignment = { horizontal: 'center', vertical: 'middle' };
  }

  function buildSheetNomerPesanan(wb, data) {
    const cfg = getPageConfig(data.platform);
    const ws = wb.addWorksheet('Nomer pesanan');
    ws.views = [{ state: 'frozen', ySplit: 2 }];

    function writeHeader(cell, text, color) {
      cell.value = text;
      cell.font = { name: 'Calibri', size: 10, bold: true };
      cell.fill = fillSolid(color);
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }

    function writeGroupBanner(rangeRef, startCell, text, color, cols) {
      ws.mergeCells(rangeRef);
      writeHeader(ws.getCell(startCell), text, color);
      cols.forEach((col) => {
        ws.getCell(`${col}1`).border = THIN_BORDER;
        ws.getCell(`${col}1`).fill = fillSolid(color);
      });
    }

    function writeHeaders(headers, color) {
      headers.forEach(({ col, text }) => writeHeader(ws.getCell(`${col}2`), text, color));
    }

    const rtsAll = data.rtsSummary;
    const rtsInst = rtsAll.byType.INSTANT;
    const rtsSd = rtsAll.byType['SAME DAY'];
    const rtsReg = rtsAll.byType.REGULER;

    const masterTitle = `${cfg.masterChannelPrefix(data.activeBrandLabel)} — Semua "${cfg.openStatusLabel}" (Total: ${rtsAll.total} · Sudah RTS: ${rtsAll.rtsDone} | Belum RTS: ${rtsAll.rtsPending})`;
    const instantTitle = `Instant (Total: ${rtsInst.total} · Sudah RTS: ${rtsInst.rtsDone} | Belum RTS: ${rtsInst.rtsPending})`;
    const sameDayTitle = `Same Day (Total: ${rtsSd.total} · Sudah RTS: ${rtsSd.rtsDone} | Belum RTS: ${rtsSd.rtsPending})`;
    const regulerTitle = `Reguler (Total: ${rtsReg.total} · Sudah RTS: ${rtsReg.rtsDone} | Belum RTS: ${rtsReg.rtsPending})`;

    const masterHeaders = [
      { col: 'B', text: 'Invoice' },
      { col: 'C', text: 'Resi' },
      { col: 'D', text: 'Warehouse' },
      { col: 'E', text: 'Tipe Pengiriman' },
      { col: 'F', text: 'Date' },
      { col: 'G', text: cfg.rtsColumnLabel },
      { col: 'H', text: 'Status RTS' }
    ];
    const instantHeaders = [
      { col: 'J', text: 'Instant ID' },
      { col: 'K', text: 'Resi' },
      { col: 'L', text: 'Warehouse' },
      { col: 'M', text: 'Date' },
      { col: 'N', text: `${cfg.rtsColumnLabel} (Instant)` },
      { col: 'O', text: 'Status RTS' }
    ];
    const sameDayHeaders = [
      { col: 'Q', text: 'Same Day ID' },
      { col: 'R', text: 'Resi' },
      { col: 'S', text: 'Warehouse' },
      { col: 'T', text: 'Date' },
      { col: 'U', text: `${cfg.rtsColumnLabel} (Same Day)` },
      { col: 'V', text: 'Status RTS' }
    ];
    const regulerHeaders = [
      { col: 'X', text: 'Reguler ID' },
      { col: 'Y', text: 'Resi' },
      { col: 'Z', text: 'Warehouse' },
      { col: 'AA', text: 'Date' },
      { col: 'AB', text: `${cfg.rtsColumnLabel} (Reguler)` },
      { col: 'AC', text: 'Status RTS' }
    ];

    writeGroupBanner('B1:H1', 'B1', masterTitle, 'FFD9EAD3', ['B', 'C', 'D', 'E', 'F', 'G', 'H']);
    writeGroupBanner('J1:O1', 'J1', instantTitle, 'FFD0E0E3', ['J', 'K', 'L', 'M', 'N', 'O']);
    writeGroupBanner('Q1:V1', 'Q1', sameDayTitle, 'FFFFF2CC', ['Q', 'R', 'S', 'T', 'U', 'V']);
    writeGroupBanner('X1:AC1', 'X1', regulerTitle, 'FFEAECEF', ['X', 'Y', 'Z', 'AA', 'AB', 'AC']);

    writeHeaders(masterHeaders, 'FFD9EAD3');
    writeHeaders(instantHeaders, 'FFD0E0E3');
    writeHeaders(sameDayHeaders, 'FFFFF2CC');
    writeHeaders(regulerHeaders, 'FFEAECEF');
    ws.getRow(1).height = 24;
    ws.getRow(2).height = 22;

    if (data.nomerPesananList.length === 0) {
      ws.mergeCells('B3:H3');
      const emptyCell = ws.getCell('B3');
      emptyCell.value = `Tidak ada pesanan "${cfg.openStatusLabel}" pada rentang tanggal ini.`;
      emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF666666' } };
      emptyCell.alignment = { horizontal: 'center' };
      emptyCell.border = THIN_BORDER;
    } else {
      data.nomerPesananList.forEach((ord, idx) => {
        const r = idx + 3;
        const cInv = ws.getCell(`B${r}`);
        cInv.value = String(ord.orderId);
        cInv.numFmt = '@';
        cInv.border = THIN_BORDER;

        const cResi = ws.getCell(`C${r}`);
        cResi.value = String(ord.trackingId || '');
        cResi.numFmt = '@';
        cResi.border = THIN_BORDER;

        const cWh = ws.getCell(`D${r}`);
        cWh.value = ord.warehouseName;
        cWh.border = THIN_BORDER;

        const cType = ws.getCell(`E${r}`);
        cType.value = ord.deliveryCategory;
        cType.border = THIN_BORDER;
        cType.alignment = { horizontal: 'center' };
        if (ord.deliveryCategory === 'INSTANT') cType.fill = fillSolid('FFD0E0E3');
        else if (ord.deliveryCategory === 'SAME DAY') cType.fill = fillSolid('FFFFF2CC');

        const cDt = ws.getCell(`F${r}`);
        cDt.value = ord.dateSlash;
        cDt.numFmt = '@';
        cDt.border = THIN_BORDER;
        cDt.alignment = { horizontal: 'center' };

        writeExcelRtsCells(ws, `G${r}`, `H${r}`, ord);
      });
    }

    function writeCategoryOrders(orders, headers, label) {
      if (orders.length === 0) {
        ws.mergeCells(`${headers[0].col}3:${headers[5].col}3`);
        const emptyCell = ws.getCell(`${headers[0].col}3`);
        emptyCell.value = `Tidak ada pesanan ${label} yang belum dikirim.`;
        emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF666666' } };
        emptyCell.alignment = { horizontal: 'center' };
        headers.forEach(({ col }) => (ws.getCell(`${col}3`).border = THIN_BORDER));
        return;
      }
      orders.forEach((order, index) => {
        const row = index + 3;
        const values = [String(order.orderId), String(order.trackingId || ''), order.warehouseName, order.dateSlash];
        values.forEach((value, idx) => {
          const cell = ws.getCell(`${headers[idx].col}${row}`);
          cell.value = value;
          cell.border = THIN_BORDER;
          if (idx === 0 || idx === 1 || idx === 3) cell.numFmt = '@';
          if (idx === 3) cell.alignment = { horizontal: 'center' };
        });
        writeExcelRtsCells(ws, `${headers[4].col}${row}`, `${headers[5].col}${row}`, order);
      });
    }

    writeCategoryOrders(data.ordersByType.INSTANT, instantHeaders, 'Instant');
    writeCategoryOrders(data.ordersByType['SAME DAY'], sameDayHeaders, 'Same Day');
    writeCategoryOrders(data.ordersByType.REGULER, regulerHeaders, 'Reguler');

    const rtsColWidth = data.platform === 'shopee' ? 28 : 21;
    ws.columns = [
      { width: 4 },  // A
      { width: 24 }, // B Invoice
      { width: 26 }, // C Resi
      { width: 22 }, // D Warehouse
      { width: 16 }, // E Tipe
      { width: 13 }, // F Date
      { width: rtsColWidth }, // G RTS Time / Atur Kirim
      { width: 13 }, // H Status RTS
      { width: 3 },  // I spacer
      { width: 24 }, // J Instant ID
      { width: 26 }, // K Resi
      { width: 22 }, // L Warehouse
      { width: 13 }, // M Date
      { width: rtsColWidth }, // N RTS Time (Instant)
      { width: 13 }, // O Status RTS
      { width: 3 },  // P spacer
      { width: 24 }, // Q Same Day ID
      { width: 26 }, // R Resi
      { width: 22 }, // S Warehouse
      { width: 13 }, // T Date
      { width: rtsColWidth }, // U RTS Time (Same Day)
      { width: 13 }, // V Status RTS
      { width: 3 },  // W spacer
      { width: 24 }, // X Reguler ID
      { width: 26 }, // Y Resi
      { width: 22 }, // Z Warehouse
      { width: 13 }, // AA Date
      { width: rtsColWidth }, // AB RTS Time (Reguler)
      { width: 13 }  // AC Status RTS
    ];
  }

  function buildSheetBacklogTiktok(wb, data) {
    const cfg = getPageConfig(data.platform);
    const ws = wb.addWorksheet(cfg.backlogSheetName);
    const types = ['INSTANT', 'SAME DAY', 'REGULER'];
    const typeFill = { INSTANT: 'FFD0E0E3', 'SAME DAY': 'FFFFF2CC', REGULER: 'FFEFEFEF' };
    const statusFill = { 'on process': 'FFFFF2CC', done: 'FFD9EAD3', dibatalkan: 'FFF4CCCC' };

    const writeSectionLabel = (row, endCol, value, fill, opts = {}) => {
      ws.mergeCells(row, 2, row, endCol);
      const cell = ws.getCell(row, 2);
      cell.value = value;
      cell.font = {
        name: 'Arial',
        size: opts.size || 10,
        bold: opts.bold !== undefined ? opts.bold : Boolean(fill),
        italic: opts.italic !== undefined ? opts.italic : !fill
      };
      cell.alignment = { horizontal: opts.align || 'left', vertical: 'middle', wrapText: true };
      for (let c = 2; c <= endCol; c++) {
        ws.getCell(row, c).border = THIN_BORDER;
        if (fill) ws.getCell(row, c).fill = fillSolid(fill);
      }
    };

    // ==================== HEADER PENJELASAN BACKLOG & PESANAN HARI INI (BARIS 1-4) ====================
    const b0 = data.tiktokDailyBlocks[0];
    const b1 = data.tiktokDailyBlocks[1];
    const b2 = data.tiktokDailyBlocks[2];
    const b3 = data.tiktokDailyBlocks[3];
    const backlogBlocks = [b0, b1];
    const sumPendingBlocks = (list) => list.reduce(
      (acc, blk) => {
        acc.INSTANT += blk.pendingByType.INSTANT;
        acc['SAME DAY'] += blk.pendingByType['SAME DAY'];
        acc.REGULER += blk.pendingByType.REGULER;
        acc.JKT += blk.pendingByWh.JKT;
        acc.SBY += blk.pendingByWh.SBY;
        acc.rtsDone += blk.pendingRts.done;
        acc.rtsPending += blk.pendingRts.pending;
        acc.total += blk.pendingOrders.length;
        return acc;
      },
      { INSTANT: 0, 'SAME DAY': 0, REGULER: 0, JKT: 0, SBY: 0, rtsDone: 0, rtsPending: 0, total: 0 }
    );
    const blSum = sumPendingBlocks(backlogBlocks);
    const tdSum = sumPendingBlocks([b2]);
    const allOpenSum = sumPendingBlocks(data.tiktokDailyBlocks);

    writeSectionLabel(
      1, 14,
      `${cfg.backlogSheetName} — ${data.activeBrandLabel} | Tanggal Hari Ini (WIB): ${data.todayWibFullId}`,
      'FFD9EAD3',
      { size: 11, bold: true, italic: false }
    );
    ws.getRow(1).height = 24;

    writeSectionLabel(
      2, 14,
      `Brand: ${data.activeBrandLabel}  |  Update Data File: ${data.latestExportLabel} WIB  |  Batas Data Checkpoint: ${data.tiktokCutoffLabel ? data.tiktokCutoffLabel + ' WIB' : 'Belum diketahui'}  |  Waktu Unduh: ${data.downloadTimeLabel || '-'}`,
      'FFF4F6F2',
      { bold: false, italic: false }
    );
    writeSectionLabel(
      3, 14,
      `Penjelasan Tanggal: Backlog (H-2 & H-1) = ${b0.dateSlash} & ${b1.dateSlash} (pesanan 2 hari ke belakang belum terkirim)  |  Pesanan Hari Ini (Reminder Gudang) = ${b2.dateSlash}  |  Reminder Besok = ${b3.dateSlash}`,
      'FFF4F6F2',
      { bold: false, italic: false }
    );
    writeSectionLabel(
      4, 14,
      `Ringkasan Terbuka Saat Ekspor: Backlog (H-2 & H-1) = ${blSum.total} pesanan (Instant: ${blSum.INSTANT}, Same Day: ${blSum['SAME DAY']}, Reguler: ${blSum.REGULER} · Sudah RTS: ${blSum.rtsDone} | Belum RTS: ${blSum.rtsPending})  |  Pesanan Hari Ini (${b2.dateShort}) = ${tdSum.total} pesanan (Instant: ${tdSum.INSTANT}, Same Day: ${tdSum['SAME DAY']}, Reguler: ${tdSum.REGULER} · Sudah RTS: ${tdSum.rtsDone} | Belum RTS: ${tdSum.rtsPending})`,
      'FFFFF9E6',
      { bold: false, italic: false }
    );
    ws.getRow(2).height = 20;
    ws.getRow(3).height = 22;
    ws.getRow(4).height = 28;

    // ==================== BAGIAN ATAS (BARIS 6-11): MATRIKS CHECKPOINT MULTI-HARI ====================
    const topStartRow = 6;
    ws.mergeCells(`B${topStartRow}:B${topStartRow + 1}`);
    const hdrType = ws.getCell(`B${topStartRow}`);
    hdrType.value = 'TYPE PENGIRIMAN';
    hdrType.font = { name: 'Arial', size: 10, bold: true };
    hdrType.fill = fillSolid('FFD9EAD3');
    hdrType.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getCell(`B${topStartRow}`).border = THIN_BORDER;
    ws.getCell(`B${topStartRow + 1}`).border = THIN_BORDER;

    types.forEach((t, i) => {
      const cell = ws.getCell(topStartRow + 2 + i, 2);
      cell.value = t;
      cell.font = { name: 'Arial', size: 10, bold: true };
      cell.border = THIN_BORDER;
    });

    data.tiktokDailyBlocks.forEach((blk, dIdx) => {
      const startCol = 3 + dIdx * 3; // C=3, F=6, I=9, L=12
      ws.mergeCells(topStartRow, startCol, topStartRow, startCol + 2);
      const dCell = ws.getCell(topStartRow, startCol);
      dCell.value = blk.dateLabel;
      dCell.font = { name: 'Arial', size: 10, bold: true };
      dCell.fill = fillSolid(blk.isReminder ? 'FFFFF2CC' : 'FFD9EAD3');
      dCell.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = startCol; c <= startCol + 2; c++) {
        ws.getCell(topStartRow, c).border = THIN_BORDER;
      }

      blk.slots.forEach((slot, sIdx) => {
        const col = startCol + sIdx;
        const tCell = ws.getCell(topStartRow + 1, col);
        tCell.value = slot.label;
        tCell.font = { name: 'Arial', size: 10, bold: true };
        tCell.fill = fillSolid('FFEFEFEF');
        tCell.alignment = { horizontal: 'center', vertical: 'middle' };
        tCell.border = THIN_BORDER;

        types.forEach((tp, tIdx) => {
          const vCell = ws.getCell(topStartRow + 2 + tIdx, col);
          vCell.value = blk.counts[tp][sIdx];
          vCell.font = { name: 'Arial', size: 10 };
          vCell.alignment = { horizontal: 'center', vertical: 'middle' };
          vCell.border = THIN_BORDER;
        });
      });

      const pendingRow = topStartRow + 5;
      ws.mergeCells(pendingRow, startCol, pendingRow, startCol + 2);
      const pendingCell = ws.getCell(pendingRow, startCol);
      pendingCell.value = blk.pendingCount;
      pendingCell.font = { bold: true };
      pendingCell.alignment = { horizontal: 'center' };
      for (let c = startCol; c <= startCol + 2; c++) {
        ws.getCell(pendingRow, c).border = THIN_BORDER;
      }
    });

    const pendingRow = topStartRow + 5;
    ws.getCell(`B${pendingRow}`).value = 'Sisa saat ekspor';
    ws.getCell(`B${pendingRow}`).font = { bold: true };
    ws.getCell(`B${pendingRow}`).border = THIN_BORDER;
    ws.mergeCells(`B${pendingRow + 1}:N${pendingRow + 1}`);
    ws.getCell(`B${pendingRow + 1}`).value = TIKTOK_TOMORROW_REMINDER;
    ws.getCell(`B${pendingRow + 1}`).font = { name: 'Arial', size: 10, italic: true };

    // ==================== RINGKASAN DETAIL BACKLOG, HARI INI & STATUS RTS PER TANGGAL ====================
    let row = pendingRow + 3;
    writeSectionLabel(row++, 14, 'Ringkasan Detail Backlog, Pesanan Hari Ini & Status RTS per Tanggal (WIB)', 'FFD9EAD3', { bold: true, italic: false });

    const recapCols = [
      [2, 2, 'Tanggal'],
      [3, 5, 'Kelompok / Keterangan'],
      [6, 6, 'Instant'],
      [7, 7, 'Same Day'],
      [8, 8, 'Reguler'],
      [9, 9, 'Sudah RTS'],
      [10, 10, 'Belum RTS'],
      [11, 11, 'JKT'],
      [12, 12, 'SBY'],
      [13, 14, 'Total Terbuka']
    ];
    const writeRecapRow = (r, values, { isHeader = false, fill = null, bold = false, isFormula = false } = {}) => {
      recapCols.forEach(([first, last], idx) => {
        if (first !== last) ws.mergeCells(r, first, r, last);
        const cell = ws.getCell(r, first);
        cell.value = values[idx];
        cell.font = { name: 'Arial', size: 10, bold: isHeader || bold || idx === 9 };
        cell.alignment = { horizontal: idx === 1 && !isHeader ? 'left' : 'center', vertical: 'middle', wrapText: true };
        if (!isHeader && idx >= 2) {
          cell.numFmt = idx === 9 || bold ? '#,##0' : '#,##0;-#,##0;"-"';
        }
        if (!isHeader && idx === 0) cell.numFmt = '@';
        for (let c = first; c <= last; c++) {
          ws.getCell(r, c).border = THIN_BORDER;
          if (isHeader) ws.getCell(r, c).fill = fillSolid('FFEFEFEF');
          else if (fill) ws.getCell(r, c).fill = fillSolid(fill);
        }
      });
    };

    writeRecapRow(row++, recapCols.map((c) => c[2]), { isHeader: true });
    const recapDataStart = row;
    data.tiktokDailyBlocks.forEach((blk) => {
      const r = row++;
      const totalVal = blk.pendingOrders.length;
      writeRecapRow(r, [
        blk.dateSlash,
        blk.groupLabel,
        blk.pendingByType.INSTANT,
        blk.pendingByType['SAME DAY'],
        blk.pendingByType.REGULER,
        blk.pendingRts.done,
        blk.pendingRts.pending,
        blk.pendingByWh.JKT,
        blk.pendingByWh.SBY,
        { formula: `SUM(F${r}:H${r})`, result: totalVal }
      ], { fill: blk.offset === 0 ? 'FFFFF9E6' : null });
    });
    const rBlEnd = recapDataStart + 1;
    const rTodayRow = recapDataStart + 2;
    const rAllEnd = recapDataStart + 3;

    const blSubRow = row++;
    writeRecapRow(blSubRow, [
      'Subtotal',
      `Total Backlog (${b0.dateShort} & ${b1.dateShort})`,
      { formula: `SUM(F${recapDataStart}:F${rBlEnd})`, result: blSum.INSTANT },
      { formula: `SUM(G${recapDataStart}:G${rBlEnd})`, result: blSum['SAME DAY'] },
      { formula: `SUM(H${recapDataStart}:H${rBlEnd})`, result: blSum.REGULER },
      { formula: `SUM(I${recapDataStart}:I${rBlEnd})`, result: blSum.rtsDone },
      { formula: `SUM(J${recapDataStart}:J${rBlEnd})`, result: blSum.rtsPending },
      { formula: `SUM(K${recapDataStart}:K${rBlEnd})`, result: blSum.JKT },
      { formula: `SUM(L${recapDataStart}:L${rBlEnd})`, result: blSum.SBY },
      { formula: `SUM(M${recapDataStart}:M${rBlEnd})`, result: blSum.total }
    ], { fill: 'FFF4F6F2', bold: true });

    const tdSubRow = row++;
    writeRecapRow(tdSubRow, [
      'Hari Ini',
      `Total Pesanan Hari Ini (${b2.dateSlash})`,
      { formula: `F${rTodayRow}`, result: tdSum.INSTANT },
      { formula: `G${rTodayRow}`, result: tdSum['SAME DAY'] },
      { formula: `H${rTodayRow}`, result: tdSum.REGULER },
      { formula: `I${rTodayRow}`, result: tdSum.rtsDone },
      { formula: `J${rTodayRow}`, result: tdSum.rtsPending },
      { formula: `K${rTodayRow}`, result: tdSum.JKT },
      { formula: `L${rTodayRow}`, result: tdSum.SBY },
      { formula: `M${rTodayRow}`, result: tdSum.total }
    ], { fill: 'FFFFF2CC', bold: true });

    const grandRow = row++;
    writeRecapRow(grandRow, [
      'Grand Total',
      'Total Semua Pesanan Terbuka (H-2 s/d H+1)',
      { formula: `SUM(F${recapDataStart}:F${rAllEnd})`, result: allOpenSum.INSTANT },
      { formula: `SUM(G${recapDataStart}:G${rAllEnd})`, result: allOpenSum['SAME DAY'] },
      { formula: `SUM(H${recapDataStart}:H${rAllEnd})`, result: allOpenSum.REGULER },
      { formula: `SUM(I${recapDataStart}:I${rAllEnd})`, result: allOpenSum.rtsDone },
      { formula: `SUM(J${recapDataStart}:J${rAllEnd})`, result: allOpenSum.rtsPending },
      { formula: `SUM(K${recapDataStart}:K${rAllEnd})`, result: allOpenSum.JKT },
      { formula: `SUM(L${recapDataStart}:L${rAllEnd})`, result: allOpenSum.SBY },
      { formula: `SUM(M${recapDataStart}:M${rAllEnd})`, result: allOpenSum.total }
    ], { fill: 'FFE2EFDA', bold: true });

    const writeDetailRow = (r, values, { header = false, invoice = false } = {}) => {
      values.forEach((value, index) => {
        const cell = ws.getCell(r, 2 + index);
        const color = header ? 'FFEFEFEF' : invoice && index > 0 ? statusFill[value] : null;
        cell.value = value;
        cell.font = { name: 'Arial', size: 10, bold: header || (!invoice && index === 0) || Boolean(color) };
        cell.border = THIN_BORDER;
        if (index > 0) cell.alignment = { horizontal: 'center', vertical: 'middle' };
        if (invoice && index === 0) cell.numFmt = '@';
        if (color) cell.fill = fillSolid(color);
      });
    };

    ws.columns = [{ width: 4 }, { width: 23 }, ...Array.from({ length: 12 }, () => ({ width: 13 }))];
    row += 2;
    const historyBlocks = data.tiktokDailyBlocks.filter((block) => block.slots.some((slot) => slot.available));
    if (historyBlocks.length === 0) {
      writeSectionLabel(row++, 5, 'Belum ada riwayat pengecekan.');
      row++;
    }
    for (const block of historyBlocks) {
      const slotLabels = block.slots.map((slot) => slot.label);
      writeSectionLabel(row++, 5, block.dateLabel, block.isReminder ? 'FFFFF2CC' : 'FFD9EAD3');
      writeDetailRow(row++, ['TYPE PENGIRIMAN', ...slotLabels], { header: true });
      for (const type of types) {
        writeDetailRow(row++, [type, ...block.counts[type]]);
      }
      for (const type of types.slice(0, 2)) {
        row++;
        writeSectionLabel(row++, 5, type, typeFill[type]);
        writeDetailRow(row++, ['Invoice', ...slotLabels], { header: true });
        const trackerRows = block.invoiceTrackerRows.filter((tracker) => tracker.deliveryCategory === type);
        if (trackerRows.length === 0) writeSectionLabel(row++, 5, 'Tidak ada invoice yang tercatat.');
        for (const tracker of trackerRows) {
          writeDetailRow(row++, [String(tracker.orderId), ...tracker.statuses], { invoice: true });
        }
      }
      row++;
    }

    writeSectionLabel(row++, 14, 'Detail Pesanan Terbuka Saat Ekspor (Backlog & Pesanan Hari Ini)', 'FFD9EAD3', { bold: true, italic: false });

    const statusColumns = [
      [2, 2, 'Tanggal Pesanan'], [3, 4, 'Kelompok'], [5, 6, 'Invoice'],
      [7, 8, 'Gudang'], [9, 9, 'Tipe'], [10, 11, cfg.rtsColumnLabel],
      [12, 12, 'Status RTS'], [13, 14, 'Status / Substatus']
    ];
    const writeStatusRow = (r, values, isHeader, orderObj) => {
      const rtsTimestamp = orderObj?.rtsTs || null;
      const isReady = Boolean(orderObj?.isRtsReady || rtsTimestamp);
      const rtsLabel = orderObj?.rtsDisplayLabel || (rtsTimestamp ? rtsTimestamp.dateTimeDisplay : 'Belum RTS');
      statusColumns.forEach(([first, last], i) => {
        if (first !== last) ws.mergeCells(r, first, r, last);
        const cell = ws.getCell(r, first);
        if (!isHeader && i === 5) {
          if (rtsTimestamp) {
            cell.value = new Date(rtsTimestamp.epochMs);
            cell.numFmt = 'dd/mm/yyyy hh:mm:ss';
            cell.font = { name: 'Arial', size: 10 };
          } else if (isReady) {
            cell.value = rtsLabel;
            cell.font = { name: 'Arial', size: 10, color: { argb: 'FF245747' } };
          } else {
            cell.value = 'Belum RTS';
            cell.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF7B4E1E' } };
          }
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (!isHeader && i === 6) {
          cell.value = isReady ? 'Sudah RTS' : 'Belum RTS';
          cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: isReady ? 'FF245747' : 'FF7B4E1E' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          for (let c = first; c <= last; c++) ws.getCell(r, c).fill = fillSolid(isReady ? 'FFE2EFDA' : 'FFFFF2CC');
        } else {
          cell.value = values[i];
          if (isHeader) {
            cell.font = { name: 'Arial', size: 10, bold: true };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            for (let c = first; c <= last; c++) ws.getCell(r, c).fill = fillSolid('FFEFEFEF');
          } else {
            cell.font = { name: 'Arial', size: 10 };
            if (i === 0 || i === 4) cell.alignment = { horizontal: 'center', vertical: 'middle' };
            if (i === 2) cell.numFmt = '@';
          }
        }
        for (let c = first; c <= last; c++) {
          ws.getCell(r, c).border = THIN_BORDER;
        }
      });
    };
    for (const type of types) {
      writeSectionLabel(row++, 14, type, typeFill[type]);
      writeStatusRow(row++, statusColumns.map((column) => column[2]), true, null);
      const sectionFirstRow = row;
      for (const block of data.tiktokDailyBlocks) {
        for (const order of block.pendingOrders) {
          if (order.deliveryCategory !== type) continue;
          const statusCombined = order.orderSubstatus
            ? `${order.orderStatus} · ${order.orderSubstatus}`
            : order.orderStatus;
          writeStatusRow(row++, [
            block.dateSlash, block.groupLabel,
            String(order.orderId), order.warehouseName, order.deliveryCategory,
            null, null, statusCombined
          ], false, order);
        }
      }
      if (row === sectionFirstRow) writeSectionLabel(row++, 14, 'Belum ada pesanan terbuka yang tercatat.');
      row++;
    }
  }

  function buildSheetRekapBacklog(wb, data) {
    const cfg = getPageConfig(data.platform);
    const ws = wb.addWorksheet('Backlog');
    const blocks = data.brandSummaries.length > 0
      ? data.brandSummaries
      : [{ brand: data.activeBrandLabel, ...data.activeSummary }];

    const writeInfoBanner = (row, text, fill, opts = {}) => {
      ws.mergeCells(`B${row}:K${row}`);
      const cell = ws.getCell(`B${row}`);
      cell.value = text;
      cell.font = { name: 'Calibri', size: opts.size || 10, bold: Boolean(opts.bold), italic: Boolean(opts.italic) };
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].forEach((col) => {
        ws.getCell(`${col}${row}`).border = THIN_BORDER;
        if (fill) ws.getCell(`${col}${row}`).fill = fillSolid(fill);
      });
    };

    writeInfoBanner(1, `${cfg.rekapBannerTitle} — ${data.activeBrandLabel}`, 'FFD9EAD3', { size: 11, bold: true });
    writeInfoBanner(
      2,
      `Tanggal Hari Ini (WIB): ${data.todayWibFullId}  |  Periode Rekap (H-2 s/d H): ${data.periodLabel}  |  Waktu Data Ekspor: ${data.latestExportLabel} WIB  |  Waktu Unduh: ${data.downloadTimeLabel || '-'}`,
      'FFF4F6F2'
    );
    writeInfoBanner(
      3,
      `Penjelasan: H-2 & H-1 = Backlog (pesanan 2 hari ke belakang belum terkirim)  |  H = ${data.isRefToday ? 'Pesanan Hari Ini' : 'Pesanan Hari Acuan'} (${data.refDateSlash})  |  ${cfg.rtsHint}`,
      'FFFFF9E6'
    );
    ws.getRow(1).height = 24;
    ws.getRow(2).height = 20;
    ws.getRow(3).height = 24;

    let nextRow = 5;

    blocks.forEach((summary) => {
      const brand = summary.brand;
      const topRow = nextRow;
      const hdrRow = topRow + 1;
      const startR = topRow + 2;
      const endR = startR + summary.rows.length - 1;
      const backlogR = endR + 1;
      const todayR = endR + 2;
      const sumR = endR + 3;

      const styleMergedHeader = (range, startAddr, text, fill, cols) => {
        ws.mergeCells(range);
        const c = ws.getCell(startAddr);
        c.value = text;
        c.font = { name: 'Calibri', size: 11, bold: true };
        c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cols.forEach((addr) => {
          ws.getCell(addr).fill = fillSolid(fill);
          ws.getCell(addr).border = THIN_BORDER;
        });
      };

      styleMergedHeader(`B${topRow}:E${topRow}`, `B${topRow}`, `${brand} — Rekap Gudang`, 'FFFFF2CC', [`B${topRow}`, `C${topRow}`, `D${topRow}`, `E${topRow}`]);
      styleMergedHeader(`F${topRow}:H${topRow}`, `F${topRow}`, 'Rincian Tipe Pengiriman', 'FFD0E0E3', [`F${topRow}`, `G${topRow}`, `H${topRow}`]);
      styleMergedHeader(`I${topRow}:J${topRow}`, `I${topRow}`, 'Status RTS', 'FFE2EFDA', [`I${topRow}`, `J${topRow}`]);
      styleMergedHeader(`K${topRow}:K${hdrRow}`, `K${topRow}`, 'Grand Total', 'FFFFF2CC', [`K${topRow}`, `K${hdrRow}`]);

      [
        { col: 'B', text: 'Date', fill: 'FFD9EAD3' },
        { col: 'C', text: 'Keterangan', fill: 'FFD9EAD3' },
        { col: 'D', text: cfg.warehouseColLabel(brand, 'JKT'), fill: 'FFD9EAD3' },
        { col: 'E', text: cfg.warehouseColLabel(brand, 'SBY'), fill: 'FFD9EAD3' },
        { col: 'F', text: 'Instant', fill: 'FFD0E0E3' },
        { col: 'G', text: 'Same Day', fill: 'FFFFF2CC' },
        { col: 'H', text: 'Reguler', fill: 'FFEFEFEF' },
        { col: 'I', text: 'Sudah RTS', fill: 'FFE2EFDA' },
        { col: 'J', text: 'Belum RTS', fill: 'FFFFF2CC' }
      ].forEach((h) => {
        const c = ws.getCell(`${h.col}${hdrRow}`);
        c.value = h.text;
        c.font = { name: 'Calibri', size: 10, bold: true };
        c.fill = fillSolid(h.fill);
        c.border = THIN_BORDER;
        c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      });
      ws.getRow(hdrRow).height = 30;

      summary.rows.forEach((rObj, idx) => {
        const r = startR + idx;
        const rowFill = idx === 2 ? 'FFFFF9E6' : null;
        const writeNumCell = (col, val) => {
          const c = ws.getCell(`${col}${r}`);
          c.value = val;
          c.numFmt = '#,##0;-#,##0;"-"';
          c.border = THIN_BORDER;
          c.alignment = { horizontal: 'center' };
          if (rowFill) c.fill = fillSolid(rowFill);
        };

        const cDate = ws.getCell(`B${r}`);
        cDate.value = rObj.dateSlash;
        cDate.numFmt = '@';
        cDate.border = THIN_BORDER;
        cDate.alignment = { horizontal: 'center' };
        if (rowFill) cDate.fill = fillSolid(rowFill);

        const cKet = ws.getCell(`C${r}`);
        cKet.value = rObj.roleLabel;
        cKet.border = THIN_BORDER;
        cKet.alignment = { horizontal: 'left' };
        if (rowFill) cKet.fill = fillSolid(rowFill);

        writeNumCell('D', rObj.JKT);
        writeNumCell('E', rObj.SBY);
        writeNumCell('F', rObj.INSTANT);
        writeNumCell('G', rObj['SAME DAY']);
        writeNumCell('H', rObj.REGULER);
        writeNumCell('I', rObj.rtsDone);
        writeNumCell('J', rObj.rtsPending);

        const cTot = ws.getCell(`K${r}`);
        cTot.value = { formula: `SUM(D${r}:E${r})`, result: rObj.total };
        cTot.numFmt = '#,##0';
        cTot.font = { bold: true };
        cTot.border = THIN_BORDER;
        cTot.alignment = { horizontal: 'center' };
        if (rowFill) cTot.fill = fillSolid(rowFill);
      });

      const writeSummaryRow = (r, label, note, formulasAndResults, fill, highlightTotalFill) => {
        const cLabel = ws.getCell(`B${r}`);
        cLabel.value = label;
        cLabel.font = { bold: true };
        cLabel.border = THIN_BORDER;
        if (fill) cLabel.fill = fillSolid(fill);

        const cNote = ws.getCell(`C${r}`);
        cNote.value = note;
        cNote.font = { italic: true, size: 10 };
        cNote.border = THIN_BORDER;
        if (fill) cNote.fill = fillSolid(fill);

        const cols = ['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
        cols.forEach((col, i) => {
          const cell = ws.getCell(`${col}${r}`);
          cell.value = formulasAndResults[i];
          cell.numFmt = '#,##0';
          cell.font = { bold: true };
          cell.border = THIN_BORDER;
          cell.alignment = { horizontal: 'center' };
          if (col === 'K' && highlightTotalFill) cell.fill = fillSolid(highlightTotalFill);
          else if (fill) cell.fill = fillSolid(fill);
        });
      };

      const bl = summary.backlogTotals;
      const cur = summary.currentDayRow;
      const tot = summary.totals;
      const blEndR = startR + 1;

      writeSummaryRow(
        backlogR,
        'Subtotal Backlog',
        `H-2 & H-1 (${summary.rows[0].dateSlash} – ${summary.rows[1].dateSlash})`,
        [
          { formula: `SUM(D${startR}:D${blEndR})`, result: bl.JKT },
          { formula: `SUM(E${startR}:E${blEndR})`, result: bl.SBY },
          { formula: `SUM(F${startR}:F${blEndR})`, result: bl.INSTANT },
          { formula: `SUM(G${startR}:G${blEndR})`, result: bl['SAME DAY'] },
          { formula: `SUM(H${startR}:H${blEndR})`, result: bl.REGULER },
          { formula: `SUM(I${startR}:I${blEndR})`, result: bl.rtsDone },
          { formula: `SUM(J${startR}:J${blEndR})`, result: bl.rtsPending },
          { formula: `SUM(K${startR}:K${blEndR})`, result: bl.total }
        ],
        'FFF4F6F2',
        null
      );

      writeSummaryRow(
        todayR,
        data.isRefToday ? 'Pesanan Hari Ini' : 'Pesanan Hari Acuan',
        `Tanggal H (${cur.dateSlash})`,
        [
          { formula: `D${endR}`, result: cur.JKT },
          { formula: `E${endR}`, result: cur.SBY },
          { formula: `F${endR}`, result: cur.INSTANT },
          { formula: `G${endR}`, result: cur['SAME DAY'] },
          { formula: `H${endR}`, result: cur.REGULER },
          { formula: `I${endR}`, result: cur.rtsDone },
          { formula: `J${endR}`, result: cur.rtsPending },
          { formula: `K${endR}`, result: cur.total }
        ],
        'FFFFF9E6',
        null
      );

      writeSummaryRow(
        sumR,
        'Jumlah',
        `Grand Total H-2 s/d H (${data.periodLabel})`,
        [
          { formula: `SUM(D${startR}:D${endR})`, result: tot.JKT },
          { formula: `SUM(E${startR}:E${endR})`, result: tot.SBY },
          { formula: `SUM(F${startR}:F${endR})`, result: tot.INSTANT },
          { formula: `SUM(G${startR}:G${endR})`, result: tot['SAME DAY'] },
          { formula: `SUM(H${startR}:H${endR})`, result: tot.REGULER },
          { formula: `SUM(I${startR}:I${endR})`, result: tot.rtsDone },
          { formula: `SUM(J${startR}:J${endR})`, result: tot.rtsPending },
          { formula: `SUM(K${startR}:K${endR})`, result: tot.total }
        ],
        'FFEFEFEF',
        'FFF4CCCC'
      );

      nextRow = sumR + 2;
    });

    if (data.toShipOlderThanH2.length > 0) {
      writeInfoBanner(
        nextRow,
        `Catatan: Ditemukan ${data.toShipOlderThanH2.length} pesanan berstatus "${cfg.openStatusLabel}" yang dibuat lebih lama dari H-2 (< ${formatDateSlash(data.checkDates[0])}).`,
        'FFFFF2CC',
        { italic: true }
      );
    }

    ws.columns = [
      { width: 4 },  // A
      { width: 18 }, // B Date / Label
      { width: 28 }, // C Keterangan
      { width: 28 }, // D JKT
      { width: 28 }, // E SBY
      { width: 12 }, // F Instant
      { width: 12 }, // G Same Day
      { width: 12 }, // H Reguler
      { width: 13 }, // I Sudah RTS
      { width: 13 }, // J Belum RTS
      { width: 15 }  // K Grand Total
    ];
  }

  async function downloadExcelOutput(modeOverride) {
    const data = computeBacklogData();
    if (!data) return;

    const downloadNowMs = Date.now();
    const downloadWib = getTodayWibParts(downloadNowMs);
    const exportData = {
      ...data,
      downloadTimeLabel: `${downloadWib.dateSlash} ${downloadWib.timeColon} WIB`
    };
    const filename = getOutputExcelFilename(downloadNowMs, data.platform);
    const btnDownloadLabel = document.getElementById('downloadFileNamePreview');
    if (btnDownloadLabel) btnDownloadLabel.textContent = filename;

    const mode = modeOverride || state.exportFormat;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Backlog Marketplace';
    wb.created = new Date(downloadNowMs);

    if (mode === '2sheet') {
      // Sheet 1: Nomer pesanan, Sheet 2: BACK LOG TIKTOK
      buildSheetNomerPesanan(wb, exportData);
      buildSheetBacklogTiktok(wb, exportData);
    } else if (mode === 'enesis_orig') {
      // Format asli Backlog Enesis: Sheet 1 Backlog, Sheet 2 Nomer pesanan
      buildSheetRekapBacklog(wb, exportData);
      buildSheetNomerPesanan(wb, exportData);
    } else {
      // Default lengkap: Sheet 1 Nomer pesanan, Sheet 2 BACK LOG TIKTOK, Sheet 3 Backlog
      buildSheetNomerPesanan(wb, exportData);
      buildSheetBacklogTiktok(wb, exportData);
      buildSheetRekapBacklog(wb, exportData);
    }

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);

    showToast(`Berhasil mengunduh "${filename}"`);
  }

  // ==================== CLIPBOARD COPY FOR GOOGLE SHEETS ====================

  function copyTsvToClipboard(rows2D, label) {
    const tsv = rows2D
      .map((row) =>
        row
          .map((v) => {
            if (v === null || v === undefined) return '';
            return String(v).replace(/[\t\r\n]+/g, ' ');
          })
          .join('\t')
      )
      .join('\n');

    navigator.clipboard.writeText(tsv).then(
      () => showToast(`Data ${label} berhasil disalin! Siap di-paste (Ctrl+V) jika diperlukan.`),
      () => showToast('Gagal menyalin ke clipboard.', true)
    );
  }

  function copyNomerPesananTsv() {
    const data = state.computed;
    if (!data) return;
    const cfg = getPageConfig(data.platform);
    const instantOrders = data.ordersByType.INSTANT;
    const sameDayOrders = data.ordersByType['SAME DAY'];
    const regulerOrders = data.ordersByType.REGULER;
    const maxLen = Math.max(data.nomerPesananList.length, instantOrders.length, sameDayOrders.length, regulerOrders.length);
    const rows = [
      [
        cfg.masterChannelPrefix(data.activeBrandLabel), '', '', '', '', '', '', '',
        'Instant', '', '', '', '', '', '',
        'Same Day', '', '', '', '', '', '',
        'Reguler', '', '', '', '', ''
      ],
      [
        'Invoice', 'Resi', 'Warehouse', 'Tipe Pengiriman', 'Date', cfg.rtsColumnLabel, 'Status RTS', '',
        'Instant ID', 'Resi', 'Warehouse', 'Date', `${cfg.rtsColumnLabel} (Instant)`, 'Status RTS', '',
        'Same Day ID', 'Resi', 'Warehouse', 'Date', `${cfg.rtsColumnLabel} (Same Day)`, 'Status RTS', '',
        'Reguler ID', 'Resi', 'Warehouse', 'Date', `${cfg.rtsColumnLabel} (Reguler)`, 'Status RTS'
      ]
    ];
    const fmtRtsTime = (ord) => (ord ? (ord.rtsDisplayLabel || ord.rtsTs?.dateTimeDisplay || 'Belum RTS') : '');
    const fmtRtsStatus = (ord) => (ord ? (ord.isRtsReady ? 'Sudah RTS' : 'Belum RTS') : '');
    for (let i = 0; i < maxLen; i++) {
      const m = data.nomerPesananList[i];
      const inst = instantOrders[i];
      const sd = sameDayOrders[i];
      const reg = regulerOrders[i];
      rows.push([
        m ? `'${m.orderId}` : '',
        m ? (m.trackingId ? `'${m.trackingId}` : '') : '',
        m ? m.warehouseName : '',
        m ? m.deliveryCategory : '',
        m ? m.dateSlash : '',
        fmtRtsTime(m),
        fmtRtsStatus(m),
        '',
        inst ? `'${inst.orderId}` : '',
        inst ? (inst.trackingId ? `'${inst.trackingId}` : '') : '',
        inst ? inst.warehouseName : '',
        inst ? inst.dateSlash : '',
        fmtRtsTime(inst),
        fmtRtsStatus(inst),
        '',
        sd ? `'${sd.orderId}` : '',
        sd ? (sd.trackingId ? `'${sd.trackingId}` : '') : '',
        sd ? sd.warehouseName : '',
        sd ? sd.dateSlash : '',
        fmtRtsTime(sd),
        fmtRtsStatus(sd),
        '',
        reg ? `'${reg.orderId}` : '',
        reg ? (reg.trackingId ? `'${reg.trackingId}` : '') : '',
        reg ? reg.warehouseName : '',
        reg ? reg.dateSlash : '',
        fmtRtsTime(reg),
        fmtRtsStatus(reg)
      ]);
    }
    copyTsvToClipboard(rows, 'Sheet Nomer pesanan');
  }

  function copyBacklogTiktokTopTsv() {
    const data = computeBacklogData();
    if (!data) return;
    const rDate = ['TYPE PENGIRIMAN'];
    const rHour = [''];
    const rInst = ['INSTANT'];
    const rSame = ['SAME DAY'];
    const rReg = ['REGULER'];
    const rPending = ['Sisa saat ekspor'];

    data.tiktokDailyBlocks.forEach((blk) => {
      rDate.push(blk.dateLabel, '', '');
      rPending.push(blk.pendingCount, '', '');
      blk.slots.forEach((s, idx) => {
        rHour.push(s.label);
        rInst.push(blk.counts.INSTANT[idx]);
        rSame.push(blk.counts['SAME DAY'][idx]);
        rReg.push(blk.counts.REGULER[idx]);
      });
    });

    const cfg = getPageConfig(data.platform);
    copyTsvToClipboard([rDate, rHour, rInst, rSame, rReg, rPending], `Tabel Atas ${cfg.backlogSheetName}`);
  }

  // ==================== UI RENDERING ====================

  function escapeHtml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const UI_ICONS = {
    file: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3.5H7.5A2 2 0 0 0 5.5 5.5v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8L14 3.5Z"/><path d="M14 3.5V8h4.5"/><path d="M9 12.5h6M9 16h4.5"/></svg>',
    close: '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
    alert: '<svg class="ui-icon warning-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 4.5L2.9 17.5a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.5a2 2 0 0 0-3.4 0Z"/><path d="M12 9.5v4.2"/><circle cx="12" cy="16.8" r=".8" fill="currentColor" stroke="none"/></svg>',
    copy: '<svg class="ui-icon btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/></svg>',
    download: '<svg class="ui-icon btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5v10.5"/><path d="M8 11l4 4 4-4"/><path d="M4.5 18.5h15"/></svg>',
    checkCircle: '<svg class="ui-icon toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.3 2.3 4.7-4.8"/></svg>',
    errorCircle: '<svg class="ui-icon toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4.5"/><circle cx="12" cy="15.8" r=".9" fill="currentColor" stroke="none"/></svg>'
  };

  function showToast(msg, isError) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = `${isError ? UI_ICONS.errorCircle : UI_ICONS.checkCircle}<span>${escapeHtml(msg)}</span>`;
    el.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.className = 'toast';
    }, 3500);
  }
  if (typeof window !== 'undefined') {
    window.showDashboardToast = showToast;
  }

  function updatePageNavBadges() {
    const map = {
      tiktok: document.getElementById('navCountTiktok'),
      shopee: document.getElementById('navCountShopee')
    };
    Object.entries(map).forEach(([pageId, badgeEl]) => {
      if (!badgeEl) return;
      const count = pagesState[pageId].files.length;
      badgeEl.textContent = String(count);
      badgeEl.hidden = count === 0;
    });
  }

  function applyPageChrome() {
    document.querySelectorAll('.page-nav-btn').forEach((btn) => {
      const isAct = btn.getAttribute('data-page') === activePage;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-current', isAct ? 'page' : 'false');
    });

    const backlogView = document.getElementById('backlogView');
    const autoPoView = document.getElementById('autoPoView');
    const isAutoPo = activePage === 'auto-po';
    if (backlogView) backlogView.hidden = isAutoPo;
    if (autoPoView) autoPoView.hidden = !isAutoPo;

    if (!isAutoPo) {
      const cfg = getPageConfig(activePage);
      const setText = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
      };
      const setHtml = (id, html) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = html;
      };

      setText('uploadChannelLabel', cfg.channelLabel);
      setHtml('uploadTitle', cfg.heroTitleHtml);
      setText('uploadIntroDesc', cfg.heroSubtitle);
      setText('dropZoneTitle', cfg.dropTitle);
      setText('dropZoneSubtitle', cfg.dropSubtitle);
      setText('guideHeading', cfg.guideHeading);
      setText('guideStep1Title', cfg.step1Title);
      setHtml('guideStep1Desc', cfg.step1DescHtml);
      setText('guideStep2Title', cfg.step2Title);
      setText('guideStep2Desc', cfg.step2Desc);
      setText('guideStep3Title', cfg.step3Title);
      setText('guideStep3Desc', cfg.step3Desc);
      setText('refDateSubNote', cfg.refDateNote);
      setText('optExport2Sheet', cfg.opt2SheetLabel);
      setText('tabLabelBacklogChannel', cfg.backlogTabLabel);

      const selExportFormat = document.getElementById('selExportFormat');
      if (selExportFormat) selExportFormat.value = state.exportFormat;
    }

    updatePageNavBadges();
  }

  function setActivePage(pageId, { updateHash = true } = {}) {
    const normalized = pageId === 'shopee' ? 'shopee' : pageId === 'auto-po' ? 'auto-po' : 'tiktok';
    activePage = normalized;
    if (normalized !== 'auto-po') {
      state = pagesState[normalized];
    }
    if (updateHash && typeof window !== 'undefined' && window.history && window.location) {
      const targetHash = `#${normalized}`;
      if (window.location.hash !== targetHash) {
        try {
          window.history.replaceState(null, '', targetHash);
        } catch (_) {
          // ignore sandbox history errors
        }
      }
    }
    applyPageChrome();
    if (normalized !== 'auto-po') {
      refreshAll();
    }
  }

  function renderFileList() {
    updatePageNavBadges();
    const container = document.getElementById('uploadedFilesSection');
    if (!container) return;
    if (state.files.length === 0) {
      container.innerHTML = '';
      return;
    }

    const suggestionSet = new Set(BRAND_SUGGESTIONS);
    state.files.forEach((f) => {
      const b = normalizeBrandName(f.brand);
      if (b) suggestionSet.add(b);
    });
    const datalistOptions = Array.from(suggestionSet)
      .map((b) => `<option value="${escapeHtml(b)}"></option>`)
      .join('');

    const itemsHtml = state.files
      .map(
        (f) => `
      <div class="file-chip">
        <div class="file-chip-info">
          <span class="file-icon" aria-hidden="true">${UI_ICONS.file}</span>
          <div>
            <div class="file-name">${escapeHtml(f.name)}</div>
            <div class="file-meta">
              Sheet: <strong>${escapeHtml(f.sheetName)}</strong> ·
              ${f.rowCount.toLocaleString('id-ID')} baris SKU (${f.uniqueOrders.toLocaleString('id-ID')} pesanan unik) ·
              Waktu data: <strong>${escapeHtml(f.exportLabel)}</strong>
            </div>
          </div>
        </div>
        <div class="file-chip-actions">
          <label class="mini-label">Brand:
            <input
              type="text"
              class="brand-input"
              list="brandSuggestions"
              data-file-id="${f.id}"
              value="${escapeHtml(f.brand)}"
              placeholder="Nama brand..."
              aria-label="Nama brand untuk ${escapeHtml(f.name)}"
            />
          </label>
          <button type="button" class="btn-icon-remove" data-remove-id="${f.id}" title="Hapus file" aria-label="Hapus file">${UI_ICONS.close}</button>
        </div>
      </div>`
      )
      .join('');

    container.innerHTML = `
      <div class="files-header">
        <span>File Order Dimuat (${state.files.length})</span>
        <button type="button" class="btn-link-danger" id="btnClearAllFiles">Reset Semua File</button>
      </div>
      <div class="file-chips-list">${itemsHtml}</div>
      <datalist id="brandSuggestions">${datalistOptions}</datalist>
    `;

    container.querySelectorAll('.brand-input').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const fid = e.target.getAttribute('data-file-id');
        const fileObj = state.files.find((x) => x.id === fid);
        if (fileObj) {
          fileObj.brand = normalizeBrandName(e.target.value) || DEFAULT_BRAND_NAME;
          computeBacklogData();
          renderDashboard();
        }
      });
      inp.addEventListener('blur', (e) => {
        const fid = e.target.getAttribute('data-file-id');
        const fileObj = state.files.find((x) => x.id === fid);
        if (fileObj) {
          const clean = normalizeBrandName(e.target.value) || DEFAULT_BRAND_NAME;
          fileObj.brand = clean;
          e.target.value = clean;
          computeBacklogData();
          renderDashboard();
        }
      });
    });

    container.querySelectorAll('[data-remove-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.getAttribute('data-remove-id');
        state.files = state.files.filter((x) => x.id !== fid);
        if (state.files.length === 0) {
          state.autoRefDate = true;
          state.refDateKey = '';
        }
        refreshAll();
      });
    });

    const btnClear = document.getElementById('btnClearAllFiles');
    if (btnClear) {
      btnClear.addEventListener('click', () => {
        state.files = [];
        state.autoRefDate = true;
        state.refDateKey = '';
        refreshAll();
      });
    }
  }

  function renderDashboard() {
    const emptyState = document.getElementById('emptyState');
    const workspace = document.getElementById('resultWorkspace');
    const data = state.computed;

    if (!data) {
      emptyState.style.display = 'block';
      workspace.style.display = 'none';
      return;
    }

    emptyState.style.display = 'none';
    workspace.style.display = 'block';

    // Update controls
    const refInput = document.getElementById('inputRefDate');
    if (refInput && refInput.value !== data.refDateKey) {
      refInput.value = data.refDateKey;
    }

    const btnDownloadLabel = document.getElementById('downloadFileNamePreview');
    if (btnDownloadLabel) {
      btnDownloadLabel.textContent = getOutputExcelFilename();
    }

    // Summary KPI Cards
    const sum = data.activeSummary;
    document.getElementById('kpiPeriod').textContent = data.periodLabel;
    document.getElementById('kpiExportTime').textContent = `Update terakhir file: ${data.latestExportLabel}`;
    document.getElementById('kpiTotalBacklog').textContent = data.nomerPesananList.length;
    document.getElementById('kpiDateBreakdown').textContent = sum.rows
      .map((r) => `${formatDateShortId(r.dateKey)}: ${r.total}`)
      .join(' · ');
    document.getElementById('kpiJktCount').textContent = sum.totals.JKT;
    document.getElementById('kpiSbyCount').textContent = sum.totals.SBY;
    const whSubEl = document.getElementById('kpiWarehouseSub');
    if (whSubEl) whSubEl.textContent = data.warehouseSummaryLabel;
    document.getElementById('kpiPriorityCount').textContent =
      sum.totals.INSTANT + sum.totals['SAME DAY'];
    document.getElementById('kpiDeliveryBreakdown').textContent =
      `Instant: ${sum.totals.INSTANT} · Same Day: ${sum.totals['SAME DAY']} · Reguler: ${sum.totals.REGULER}`;

    const cfg = getPageConfig(data.platform);
    // Older than H-2 alert banner
    const olderBanner = document.getElementById('olderWarningBanner');
    if (data.toShipOlderThanH2.length > 0) {
      olderBanner.style.display = 'flex';
      olderBanner.innerHTML = `
        <div class="warning-lead">
          ${UI_ICONS.alert}
          <div>
            <strong>Perhatian:</strong> Ditemukan <strong>${data.toShipOlderThanH2.length}</strong> pesanan berstatus
            <code>${escapeHtml(cfg.openStatusLabel)}</code> yang dibuat lebih lama dari 2 hari ke belakang (&lt; ${escapeHtml(formatDateSlash(data.checkDates[0]))}).
          </div>
        </div>
        <label class="checkbox-inline">
          <input type="checkbox" id="chkIncludeOlder" ${state.includeOlderThanH2 ? 'checked' : ''} />
          Ikutsertakan ke Sheet Nomer pesanan
        </label>
      `;
      document.getElementById('chkIncludeOlder').addEventListener('change', (e) => {
        state.includeOlderThanH2 = e.target.checked;
        refreshAll();
      });
    } else {
      olderBanner.style.display = 'none';
    }

    // Tab counts
    document.getElementById('badgeNomerPesanan').textContent = data.nomerPesananList.length;
    document.getElementById('badgeTiktokDates').textContent = `${data.tiktokDailyBlocks.length} Hari`;
    document.getElementById('badgeRekapTotal').textContent = data.activeSummary.totals.total;

    renderActiveTabContent(data);
  }

  function renderActiveTabContent(data) {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.getAttribute('data-tab') === state.activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const container = document.getElementById('tabContentContainer');
    if (state.activeTab === 'nomer-pesanan') {
      renderTabNomerPesanan(container, data);
    } else if (state.activeTab === 'backlog-tiktok') {
      renderTabBacklogTiktok(container, data);
    } else if (state.activeTab === 'rekap-backlog') {
      renderTabRekapBacklog(container, data);
    }
  }

  function renderTypeBadge(category) {
    const cls =
      category === 'INSTANT' ? 'type-instant'
        : category === 'SAME DAY' ? 'type-sameday'
          : 'type-reguler';
    return `<span class="type-badge ${cls}">${escapeHtml(category)}</span>`;
  }

  function renderRtsStatusBadge(orderOrReady) {
    const ready = typeof orderOrReady === 'boolean' ? orderOrReady : Boolean(orderOrReady?.isRtsReady || orderOrReady?.rtsTs);
    return ready
      ? '<span class="rts-badge rts-done">Sudah RTS</span>'
      : '<span class="rts-badge rts-pending">Belum RTS</span>';
  }

  function renderTabNomerPesanan(container, data) {
    const cfg = getPageConfig(data.platform);
    const q = state.searchQuery.trim().toLowerCase();
    const matchOrder = (o) =>
      !q ||
      o.orderId.toLowerCase().includes(q) ||
      o.trackingId.toLowerCase().includes(q) ||
      o.warehouseName.toLowerCase().includes(q) ||
      o.deliveryCategory.toLowerCase().includes(q) ||
      (o.isRtsReady ? 'sudah rts' : 'belum rts').includes(q) ||
      (o.rtsDisplayLabel || '').toLowerCase().includes(q) ||
      o.dateSlash.includes(q);

    const filteredMain = data.nomerPesananList.filter(matchOrder);
    const filteredInstant = data.ordersByType.INSTANT.filter(matchOrder);
    const filteredSameDay = data.ordersByType['SAME DAY'].filter(matchOrder);
    const filteredReguler = data.ordersByType.REGULER.filter(matchOrder);

    const mainRowsHtml =
      filteredMain.length === 0
        ? `<tr><td colspan="8" class="empty-cell">Tidak ada pesanan "${escapeHtml(cfg.openStatusLabel)}" pada rentang tanggal ini.</td></tr>`
        : filteredMain
            .map(
              (o, i) => `
          <tr>
            <td class="col-num">${i + 1}</td>
            <td class="mono">${escapeHtml(o.orderId)}</td>
            <td class="mono">${escapeHtml(o.trackingId || '-')}</td>
            <td><span class="wh-badge wh-${o.warehouseRegion.toLowerCase()}">${escapeHtml(o.warehouseName)}</span></td>
            <td class="text-center">${renderTypeBadge(o.deliveryCategory)}</td>
            <td class="text-center">${escapeHtml(o.dateSlash)}</td>
            <td class="mono text-center">${escapeHtml(o.rtsDisplayLabel || o.rtsTs?.dateTimeDisplay || 'Belum RTS')}</td>
            <td class="text-center">${renderRtsStatusBadge(o)}</td>
          </tr>`
            )
            .join('');

    function renderCategoryTable(label, orders, stats, columns, headerClass) {
      const rows = orders.map((o) => `
          <tr>
            <td class="mono">${escapeHtml(o.orderId)}</td>
            <td class="mono">${escapeHtml(o.trackingId || '-')}</td>
            <td>${escapeHtml(o.warehouseName)}</td>
            <td class="text-center">${escapeHtml(o.dateSlash)}</td>
            <td class="mono text-center">${escapeHtml(o.rtsDisplayLabel || o.rtsTs?.dateTimeDisplay || 'Belum RTS')}</td>
            <td class="text-center">${renderRtsStatusBadge(o)}</td>
          </tr>`).join('');

      return `
        <div class="sheet-box">
          <div class="sheet-box-title ${headerClass}">
            <span>${label} (${orders.length}) · Sudah RTS: ${stats.rtsDone} | Belum RTS: ${stats.rtsPending}</span>
            <small>Kolom ${columns}</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table" aria-label="Pesanan ${label}">
              <thead>
                <tr class="${headerClass}">
                  <th>${label} ID</th>
                  <th>Resi</th>
                  <th>Warehouse</th>
                  <th>Date</th>
                  <th>${escapeHtml(cfg.rtsColumnLabel)}</th>
                  <th>Status RTS</th>
                </tr>
              </thead>
              <tbody>${rows || `<tr><td colspan="6" class="empty-cell">Tidak ada pesanan ${label} yang belum dikirim.</td></tr>`}</tbody>
            </table>
          </div>
        </div>`;
    }

    const rts = data.rtsSummary;
    const showInstant = state.sameDayMode === 'all' || state.sameDayMode === 'instant';
    const showSameDay = state.sameDayMode === 'all' || state.sameDayMode === 'sameday';
    const showReguler = state.sameDayMode === 'all' || state.sameDayMode === 'reguler';

    const instantTable = showInstant
      ? renderCategoryTable('Instant', filteredInstant, rts.byType.INSTANT, 'J – O', 'hdr-cyan')
      : '';
    const sameDayTable = showSameDay
      ? renderCategoryTable('Same Day', filteredSameDay, rts.byType['SAME DAY'], 'Q – V', 'hdr-yellow')
      : '';
    const regulerTable = showReguler
      ? renderCategoryTable('Reguler', filteredReguler, rts.byType.REGULER, 'X – AC', 'hdr-gray')
      : '';

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 1 · Nomer pesanan</span>
          <input
            type="search"
            id="searchOrderInput"
            class="search-input"
            placeholder="Cari Invoice / Resi / Tipe / RTS..."
            value="${escapeHtml(state.searchQuery)}"
          />
        </div>
        <div class="toolbar-right">
          <label class="mini-label">Tampilan rincian
            <select id="selSameDayMode">
              <option value="all" ${state.sameDayMode === 'all' ? 'selected' : ''}>Semua (Instant, Same Day &amp; Reguler)</option>
              <option value="instant" ${state.sameDayMode === 'instant' ? 'selected' : ''}>Hanya Instant</option>
              <option value="sameday" ${state.sameDayMode === 'sameday' ? 'selected' : ''}>Hanya Same Day</option>
              <option value="reguler" ${state.sameDayMode === 'reguler' ? 'selected' : ''}>Hanya Reguler</option>
            </select>
          </label>
          <button type="button" class="btn-secondary" id="btnCopyNomerPesanan">${UI_ICONS.copy}<span>Salin Tabel (TSV)</span></button>
        </div>
      </div>

      <div class="rts-summary-grid" aria-label="Ringkasan RTS per tipe pengiriman">
        <div class="rts-summary-card instant">
          <div>
            <div class="rts-summary-title">RTS Instant</div>
            <div class="rts-summary-sub">Sudah RTS: <strong>${rts.byType.INSTANT.rtsDone}</strong> · Belum RTS: <strong>${rts.byType.INSTANT.rtsPending}</strong></div>
          </div>
          <div class="rts-summary-total">${rts.byType.INSTANT.total}</div>
        </div>
        <div class="rts-summary-card sameday">
          <div>
            <div class="rts-summary-title">RTS Same Day</div>
            <div class="rts-summary-sub">Sudah RTS: <strong>${rts.byType['SAME DAY'].rtsDone}</strong> · Belum RTS: <strong>${rts.byType['SAME DAY'].rtsPending}</strong></div>
          </div>
          <div class="rts-summary-total">${rts.byType['SAME DAY'].total}</div>
        </div>
        <div class="rts-summary-card reguler">
          <div>
            <div class="rts-summary-title">RTS Reguler</div>
            <div class="rts-summary-sub">Sudah RTS: <strong>${rts.byType.REGULER.rtsDone}</strong> · Belum RTS: <strong>${rts.byType.REGULER.rtsPending}</strong></div>
          </div>
          <div class="rts-summary-total">${rts.byType.REGULER.total}</div>
        </div>
      </div>

      <div class="split-sheet-grid">
        <div class="sheet-box">
          <div class="sheet-box-title green-hdr">
            <span>${escapeHtml(cfg.masterChannelPrefix(data.activeBrandLabel))} — Semua "${escapeHtml(cfg.openStatusLabel)}" (${filteredMain.length})</span>
            <small>Sudah RTS: ${rts.rtsDone} | Belum RTS: ${rts.rtsPending} · Kolom B – H</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table">
              <thead>
                <tr class="hdr-green">
                  <th style="width:42px">#</th>
                  <th>Invoice</th>
                  <th>Resi</th>
                  <th>Warehouse</th>
                  <th>Tipe</th>
                  <th>Date</th>
                  <th>${escapeHtml(cfg.rtsColumnLabel)}</th>
                  <th>Status RTS</th>
                </tr>
              </thead>
              <tbody>${mainRowsHtml}</tbody>
            </table>
          </div>
        </div>

        <div style="display:grid; gap:16px; min-width:0;">
          ${instantTable}
          ${sameDayTable}
          ${regulerTable}
        </div>
      </div>
    `;

    document.getElementById('searchOrderInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderTabNomerPesanan(container, data);
      const inp = document.getElementById('searchOrderInput');
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    });

    document.getElementById('selSameDayMode').addEventListener('change', (e) => {
      state.sameDayMode = e.target.value;
      refreshAll();
    });

    document.getElementById('btnCopyNomerPesanan').addEventListener('click', copyNomerPesananTsv);
  }

  function renderTabBacklogTiktok(container, data) {
    const cfg = getPageConfig(data.platform);
    const blocks = data.tiktokDailyBlocks;
    const types = ['INSTANT', 'SAME DAY', 'REGULER'];
    const typeHeadingClass = { INSTANT: 'hdr-cyan', 'SAME DAY': 'hdr-yellow', REGULER: 'hdr-gray' };
    const slotHeaders = (block) => block.slots
      .map((slot) => `<th class="text-center hdr-gray">${escapeHtml(slot.label)}</th>`)
      .join('');
    const countCells = (block, type) => block.slots.map((slot, index) => {
      const count = slot.available ? block.counts[type][index] : null;
      return `<td class="text-center ${slot.available ? '' : 'cell-future'}">${count ?? ''}</td>`;
    }).join('');

    const topDateCols = blocks
      .map((block) => `
        <th colspan="${block.slots.length}" class="text-center ${block.isReminder ? 'hdr-cyan' : 'hdr-green'}">
          ${escapeHtml(block.dateShort)}
          <div class="th-sub">${escapeHtml(block.shortGroupLabel)}</div>
        </th>`)
      .join('');
    const topSlotCols = blocks.map(slotHeaders).join('');
    const topBodyRows = types
      .map((type) => `<tr><td class="font-bold">${type}</td>${blocks.map((block) => countCells(block, type)).join('')}</tr>`)
      .join('');
    const pendingCells = blocks
      .map((block) => `<td colspan="${block.slots.length}" class="text-center font-bold">${block.pendingCount ?? ''}</td>`)
      .join('');

    const sumPending = (list) => list.reduce(
      (acc, blk) => {
        acc.INSTANT += blk.pendingByType.INSTANT;
        acc['SAME DAY'] += blk.pendingByType['SAME DAY'];
        acc.REGULER += blk.pendingByType.REGULER;
        acc.rtsDone += blk.pendingRts.done;
        acc.rtsPending += blk.pendingRts.pending;
        acc.JKT += blk.pendingByWh.JKT;
        acc.SBY += blk.pendingByWh.SBY;
        acc.total += blk.pendingOrders.length;
        return acc;
      },
      { INSTANT: 0, 'SAME DAY': 0, REGULER: 0, rtsDone: 0, rtsPending: 0, JKT: 0, SBY: 0, total: 0 }
    );
    const blSum = sumPending(blocks.slice(0, 2));
    const tdSum = sumPending([blocks[2]]);
    const allSum = sumPending(blocks);

    const detailSummaryRows = blocks
      .map((blk) => `
        <tr>
          <td class="text-center mono">${escapeHtml(blk.dateSlash)}</td>
          <td>${escapeHtml(blk.groupLabel)}</td>
          <td class="text-center">${blk.pendingByType.INSTANT || '-'}</td>
          <td class="text-center">${blk.pendingByType['SAME DAY'] || '-'}</td>
          <td class="text-center">${blk.pendingByType.REGULER || '-'}</td>
          <td class="text-center">${blk.pendingRts.done || '-'}</td>
          <td class="text-center">${blk.pendingRts.pending || '-'}</td>
          <td class="text-center">${blk.pendingByWh.JKT || '-'}</td>
          <td class="text-center">${blk.pendingByWh.SBY || '-'}</td>
          <td class="text-center font-bold">${blk.pendingOrders.length}</td>
        </tr>`)
      .join('');

    const pendingGroups = types.map((type) => {
      const rows = blocks.flatMap((block) => block.pendingOrders
        .filter((order) => order.deliveryCategory === type)
        .map((order) => `
          <tr>
            <td class="mono text-center">${escapeHtml(block.dateSlash)}</td>
            <td>${escapeHtml(block.groupLabel)}</td>
            <td class="mono">${escapeHtml(order.orderId)}</td>
            <td>${escapeHtml(order.warehouseName)}</td>
            <td class="text-center">${renderTypeBadge(order.deliveryCategory)}</td>
            <td class="mono text-center">${escapeHtml(order.rtsDisplayLabel || order.rtsTs?.dateTimeDisplay || 'Belum RTS')}</td>
            <td class="text-center">${renderRtsStatusBadge(order)}</td>
            <td>${escapeHtml(order.orderStatus)}</td>
            <td>${escapeHtml(order.orderSubstatus || '-')}</td>
          </tr>`))
        .join('');
      return `
        <tbody>
          <tr><th scope="rowgroup" colspan="9" class="${typeHeadingClass[type]}">${type}</th></tr>
          ${rows || '<tr><td colspan="9" class="empty-cell">Belum ada pesanan terbuka yang tercatat.</td></tr>'}
        </tbody>`;
    })
      .join('');

    const dailyCardsHtml = blocks
      .filter((block) => block.slots.some((slot) => slot.available))
      .map((block) => {
        const typeRows = types
          .map((type) => `<tr><td class="font-bold">${type}</td>${countCells(block, type)}</tr>`)
          .join('');
        const invoiceSections = types.slice(0, 2).map((type) => {
          const rows = block.invoiceTrackerRows.filter((tracker) => tracker.deliveryCategory === type).map((tracker) => {
            const statusCells = block.slots.map((slot, index) => {
              const status = slot.available ? tracker.statuses[index] : null;
              const statusClass = {
                'on process': 'status-onprocess',
                done: 'status-done',
                dibatalkan: 'hdr-yellow'
              }[status] || 'text-muted';
              return `<td class="text-center ${statusClass}">${escapeHtml(status ?? '')}</td>`;
            }).join('');
            return `
              <tr>
                <td class="mono" title="Dibuat ${escapeHtml(tracker.createdDisplay)} · Dikirim ${escapeHtml(tracker.shippedDisplay)}">
                  ${escapeHtml(tracker.orderId)}
                </td>
                ${statusCells}
              </tr>`;
          }).join('');
          return `
            <table class="excel-table compact" style="margin-top: 12px;">
              <thead>
                <tr><th scope="colgroup" colspan="${block.slots.length + 1}" class="${typeHeadingClass[type]}">${type}</th></tr>
                <tr>
                  <th class="hdr-gray">Invoice</th>
                  ${slotHeaders(block)}
                </tr>
              </thead>
              <tbody>${rows || '<tr><td colspan="4" class="empty-cell">Tidak ada invoice yang tercatat.</td></tr>'}</tbody>
            </table>`;
        }).join('');

        return `
        <div class="daily-gsheet-block">
          <table class="excel-table compact">
            <thead>
              <tr>
                <th rowspan="2" class="hdr-green">TYPE PENGIRIMAN</th>
                <th colspan="${block.slots.length}" class="text-center hdr-green">${escapeHtml(block.dateLabel)}</th>
              </tr>
              <tr>${slotHeaders(block)}</tr>
            </thead>
            <tbody>${typeRows}</tbody>
          </table>

          ${invoiceSections}
        </div>`;
      })
      .join('');
    const cutoffLabel = data.tiktokCutoffLabel
      ? `${escapeHtml(data.tiktokCutoffLabel)} WIB`
      : 'Belum diketahui';

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 2 · ${escapeHtml(cfg.backlogSheetName)}</span>
          <span class="hint-text">${TIKTOK_TOMORROW_REMINDER}</span>
        </div>
        <div class="toolbar-right">
          <label class="checkbox-inline" title="Ikut tampilkan pesanan Instant dan Same Day yang selesai di antara dua jam pengecekan">
            <input type="checkbox" id="chkInterSlotDone" ${state.includeInterSlotDone ? 'checked' : ''} />
            Tampilkan Instant/SD selesai di sela jam
          </label>
          <button type="button" class="btn-secondary" id="btnCopyTiktokTop">${UI_ICONS.copy}<span>Salin Tabel Ringkasan (TSV)</span></button>
        </div>
      </div>

      <div class="info-explain-box">
        <div class="info-explain-row">
          <span>Brand: <strong>${escapeHtml(data.activeBrandLabel)}</strong></span>
          <span>Tanggal Hari Ini (WIB): <strong>${escapeHtml(data.todayWibFullId)}</strong></span>
          <span>Update File: <strong>${escapeHtml(data.latestExportLabel)} WIB</strong></span>
          <span>Batas Checkpoint: <strong>${cutoffLabel}</strong></span>
        </div>
        <div class="info-explain-row">
          <span><strong>Backlog (H-2 &amp; H-1):</strong> ${escapeHtml(blocks[0].dateSlash)} &amp; ${escapeHtml(blocks[1].dateSlash)} (<strong>${blSum.total}</strong> pesanan terbuka · Instant ${blSum.INSTANT}, Same Day ${blSum['SAME DAY']}, Reguler ${blSum.REGULER} · Sudah RTS ${blSum.rtsDone} / Belum RTS ${blSum.rtsPending})</span>
        </div>
        <div class="info-explain-row">
          <span><strong>Pesanan Hari Ini (Reminder):</strong> ${escapeHtml(blocks[2].dateSlash)} (<strong>${tdSum.total}</strong> pesanan terbuka · Instant ${tdSum.INSTANT}, Same Day ${tdSum['SAME DAY']}, Reguler ${tdSum.REGULER} · Sudah RTS ${tdSum.rtsDone} / Belum RTS ${tdSum.rtsPending}) · <strong>Reminder Besok:</strong> ${escapeHtml(blocks[3].dateSlash)}</span>
        </div>
      </div>

      <div class="sheet-box" style="margin-bottom: 18px;">
        <div class="sheet-box-title green-hdr">
          <span>Ringkasan Multi-Hari ${escapeHtml(cfg.backlogSheetName)} (${escapeHtml(blocks[0].dateShort)} – ${escapeHtml(blocks[blocks.length - 1].dateShort)})</span>
          <small>Jam pengecekan WIB · termasuk carryover belum terkirim</small>
        </div>
        <div class="table-scroll">
          <table class="excel-table">
            <thead>
              <tr>
                <th rowspan="2" class="hdr-green" style="min-width:165px">TYPE PENGIRIMAN</th>
                ${topDateCols}
              </tr>
              <tr>${topSlotCols}</tr>
            </thead>
            <tbody>
              ${topBodyRows}
              <tr class="sum-row"><th scope="row">Sisa saat ekspor</th>${pendingCells}</tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="sheet-box" style="margin-bottom: 18px;">
        <div class="sheet-box-title yellow-hdr">
          <span>Detail Backlog, Pesanan Hari Ini &amp; Status RTS per Tanggal (WIB)</span>
          <small>Rincian pesanan terbuka saat ekspor</small>
        </div>
        <div class="table-scroll">
          <table class="excel-table">
            <thead>
              <tr class="hdr-gray">
                <th class="text-center">Tanggal</th>
                <th>Kelompok / Keterangan</th>
                <th class="text-center hdr-cyan">Instant</th>
                <th class="text-center hdr-yellow">Same Day</th>
                <th class="text-center">Reguler</th>
                <th class="text-center hdr-green">Sudah RTS</th>
                <th class="text-center hdr-yellow">Belum RTS</th>
                <th class="text-center">JKT</th>
                <th class="text-center">SBY</th>
                <th class="text-center hdr-green">Total Terbuka</th>
              </tr>
            </thead>
            <tbody>
              ${detailSummaryRows}
              <tr class="subtotal-row">
                <td class="text-center">Subtotal</td>
                <td>Total Backlog (${escapeHtml(blocks[0].dateShort)} &amp; ${escapeHtml(blocks[1].dateShort)})</td>
                <td class="text-center">${blSum.INSTANT}</td>
                <td class="text-center">${blSum['SAME DAY']}</td>
                <td class="text-center">${blSum.REGULER}</td>
                <td class="text-center">${blSum.rtsDone}</td>
                <td class="text-center">${blSum.rtsPending}</td>
                <td class="text-center">${blSum.JKT}</td>
                <td class="text-center">${blSum.SBY}</td>
                <td class="text-center">${blSum.total}</td>
              </tr>
              <tr class="subtotal-row">
                <td class="text-center">Hari Ini</td>
                <td>Total Pesanan Hari Ini (${escapeHtml(blocks[2].dateSlash)})</td>
                <td class="text-center">${tdSum.INSTANT}</td>
                <td class="text-center">${tdSum['SAME DAY']}</td>
                <td class="text-center">${tdSum.REGULER}</td>
                <td class="text-center">${tdSum.rtsDone}</td>
                <td class="text-center">${tdSum.rtsPending}</td>
                <td class="text-center">${tdSum.JKT}</td>
                <td class="text-center">${tdSum.SBY}</td>
                <td class="text-center">${tdSum.total}</td>
              </tr>
              <tr class="sum-row">
                <td class="text-center font-bold">Grand Total</td>
                <td class="font-bold">Total Semua Pesanan Terbuka (H-2 s/d H+1)</td>
                <td class="text-center font-bold">${allSum.INSTANT}</td>
                <td class="text-center font-bold">${allSum['SAME DAY']}</td>
                <td class="text-center font-bold">${allSum.REGULER}</td>
                <td class="text-center font-bold">${allSum.rtsDone}</td>
                <td class="text-center font-bold">${allSum.rtsPending}</td>
                <td class="text-center font-bold">${allSum.JKT}</td>
                <td class="text-center font-bold">${allSum.SBY}</td>
                <td class="text-center font-bold cell-grand-total">${allSum.total}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="sheet-box" style="margin-bottom: 18px;">
        <div class="sheet-box-title green-hdr">
          <span>Detail Pesanan Terbuka Saat Ekspor (Backlog &amp; Pesanan Hari Ini)</span>
          <small>Lengkap dengan RTS Time &amp; Status RTS</small>
        </div>
        <div class="table-scroll">
          <table class="excel-table">
            <thead>
              <tr class="hdr-gray">
                <th class="text-center">Tanggal</th>
                <th>Kelompok</th>
                <th>Invoice</th>
                <th>Gudang</th>
                <th class="text-center">Tipe</th>
                <th class="text-center">${escapeHtml(cfg.rtsColumnLabel)}</th>
                <th class="text-center">Status RTS</th>
                <th>Status</th>
                <th>Substatus</th>
              </tr>
            </thead>
            ${pendingGroups}
          </table>
        </div>
      </div>

      <div class="sheet-box">
        <div class="sheet-box-title yellow-hdr">
          <span>Riwayat pengecekan Instant dan Same Day</span>
        </div>
        <div class="daily-blocks-grid" style="grid-template-columns: minmax(0, 1fr);">
          ${dailyCardsHtml || '<p class="hint-text">Belum ada riwayat pengecekan.</p>'}
        </div>
      </div>
    `;

    container.querySelector('#chkInterSlotDone').addEventListener('change', (e) => {
      state.includeInterSlotDone = e.target.checked;
      refreshAll();
    });

    container.querySelector('#btnCopyTiktokTop').addEventListener('click', copyBacklogTiktokTopTsv);
  }

  function renderTabRekapBacklog(container, data) {
    const cfg = getPageConfig(data.platform);
    const blocks = data.brandSummaries.length > 0
      ? data.brandSummaries
      : [{ brand: data.activeBrandLabel, ...data.activeSummary }];

    const blocksHtml = blocks
      .map((summary) => {
        const brand = summary.brand;
        const bl = summary.backlogTotals;
        const cur = summary.currentDayRow;
        const tot = summary.totals;
        const rowsHtml = summary.rows
          .map(
            (r) => `
        <tr>
          <td class="text-center mono">${escapeHtml(r.dateSlash)}</td>
          <td>${escapeHtml(r.roleLabel)}</td>
          <td class="text-center">${r.JKT === 0 ? '-' : r.JKT}</td>
          <td class="text-center">${r.SBY === 0 ? '-' : r.SBY}</td>
          <td class="text-center">${r.INSTANT === 0 ? '-' : r.INSTANT}</td>
          <td class="text-center">${r['SAME DAY'] === 0 ? '-' : r['SAME DAY']}</td>
          <td class="text-center">${r.REGULER === 0 ? '-' : r.REGULER}</td>
          <td class="text-center">${r.rtsDone === 0 ? '-' : r.rtsDone}</td>
          <td class="text-center">${r.rtsPending === 0 ? '-' : r.rtsPending}</td>
          <td class="text-center font-bold">${r.total}</td>
        </tr>`
          )
          .join('');

        return `
      <div class="sheet-box">
        <div class="sheet-box-title yellow-hdr">
          <span>${escapeHtml(brand)} — Rekap Backlog H-2 s/d ${data.isRefToday ? 'Hari Ini' : 'Tanggal Acuan'}</span>
          <small>Rumus SUM otomatis 3 baris (H-2 s/d H)</small>
        </div>
        <div class="table-scroll">
          <table class="excel-table">
            <thead>
              <tr>
                <th colspan="4" class="hdr-yellow text-center">${escapeHtml(brand)} — Rekap Gudang</th>
                <th colspan="3" class="hdr-cyan text-center">Rincian Tipe Pengiriman</th>
                <th colspan="2" class="hdr-green text-center">Status RTS</th>
                <th rowspan="2" class="hdr-yellow text-center">Grand Total</th>
              </tr>
              <tr>
                <th class="hdr-green text-center">Date</th>
                <th class="hdr-green text-center">Keterangan</th>
                <th class="hdr-green text-center">${escapeHtml(cfg.warehouseColLabel(brand, 'JKT'))}</th>
                <th class="hdr-green text-center">${escapeHtml(cfg.warehouseColLabel(brand, 'SBY'))}</th>
                <th class="hdr-cyan text-center">Instant</th>
                <th class="hdr-yellow text-center">Same Day</th>
                <th class="hdr-gray text-center">Reguler</th>
                <th class="hdr-green text-center">Sudah RTS</th>
                <th class="hdr-yellow text-center">Belum RTS</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
              <tr class="subtotal-row">
                <td class="text-center">Subtotal Backlog</td>
                <td>H-2 &amp; H-1 (${escapeHtml(summary.rows[0].dateSlash)} – ${escapeHtml(summary.rows[1].dateSlash)})</td>
                <td class="text-center">${bl.JKT}</td>
                <td class="text-center">${bl.SBY}</td>
                <td class="text-center">${bl.INSTANT}</td>
                <td class="text-center">${bl['SAME DAY']}</td>
                <td class="text-center">${bl.REGULER}</td>
                <td class="text-center">${bl.rtsDone}</td>
                <td class="text-center">${bl.rtsPending}</td>
                <td class="text-center">${bl.total}</td>
              </tr>
              <tr class="subtotal-row">
                <td class="text-center">${data.isRefToday ? 'Pesanan Hari Ini' : 'Pesanan Hari Acuan'}</td>
                <td>Tanggal H (${escapeHtml(cur.dateSlash)})</td>
                <td class="text-center">${cur.JKT}</td>
                <td class="text-center">${cur.SBY}</td>
                <td class="text-center">${cur.INSTANT}</td>
                <td class="text-center">${cur['SAME DAY']}</td>
                <td class="text-center">${cur.REGULER}</td>
                <td class="text-center">${cur.rtsDone}</td>
                <td class="text-center">${cur.rtsPending}</td>
                <td class="text-center">${cur.total}</td>
              </tr>
              <tr class="sum-row">
                <td class="text-center font-bold">Jumlah</td>
                <td class="font-bold">Grand Total H-2 s/d H</td>
                <td class="text-center font-bold">${tot.JKT}</td>
                <td class="text-center font-bold">${tot.SBY}</td>
                <td class="text-center font-bold">${tot.INSTANT}</td>
                <td class="text-center font-bold">${tot['SAME DAY']}</td>
                <td class="text-center font-bold">${tot.REGULER}</td>
                <td class="text-center font-bold">${tot.rtsDone}</td>
                <td class="text-center font-bold">${tot.rtsPending}</td>
                <td class="text-center font-bold cell-grand-total">${tot.total}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>`;
      })
      .join('');

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 3 · Backlog</span>
          <span class="hint-text">Rekap per tanggal H-2, H-1 (Backlog), dan H (${data.isRefToday ? 'Pesanan Hari Ini' : 'Tanggal Acuan'}) sesuai nama brand.</span>
        </div>
        <div class="toolbar-right">
          <button type="button" class="btn-secondary" id="btnDownloadEnesisReference">${UI_ICONS.download}<span>Unduh Excel (3 Sheet)</span></button>
        </div>
      </div>

      <div class="info-explain-box">
        <div class="info-explain-row">
          <span>Brand: <strong>${escapeHtml(data.activeBrandLabel)}</strong></span>
          <span>Tanggal Hari Ini (WIB): <strong>${escapeHtml(data.todayWibFullId)}</strong></span>
          <span>Periode Rekap: <strong>${escapeHtml(data.periodLabel)}</strong></span>
          <span>Update File: <strong>${escapeHtml(data.latestExportLabel)} WIB</strong></span>
        </div>
        <div class="info-explain-row">
          <span><strong>Backlog (H-2 &amp; H-1):</strong> pesanan 2 hari ke belakang yang masih perlu dikirim · <strong>${data.isRefToday ? 'Pesanan Hari Ini' : 'Pesanan Hari Acuan'} (H):</strong> pesanan tanggal ${escapeHtml(data.refDateSlash)} · <strong>${escapeHtml(cfg.rtsHintUi)}</strong></span>
        </div>
      </div>

      <div class="recap-blocks-stack">
        ${blocksHtml}
      </div>
    `;

    document.getElementById('btnDownloadEnesisReference').addEventListener('click', () => {
      downloadExcelOutput('3sheet');
    });
  }

  function refreshAll() {
    computeBacklogData();
    renderFileList();
    renderDashboard();
  }

  function refreshTiktokDate() {
    if (document.hidden || !state.computed) return;
    const today = getTodayWibDateKey();
    const btnDownloadLabel = document.getElementById('downloadFileNamePreview');
    const nextFilename = getOutputExcelFilename();
    if (btnDownloadLabel && btnDownloadLabel.textContent !== nextFilename) {
      btnDownloadLabel.textContent = nextFilename;
    }
    if (state.activeTab === 'backlog-tiktok' && state.computed.tiktokDailyBlocks[2].dateKey !== today) {
      renderActiveTabContent(computeBacklogData());
    }
  }

  // ==================== FILE UPLOAD ====================

  async function handleFilesSelected(fileList) {
    if (!fileList || fileList.length === 0) return;
    const filesArr = Array.from(fileList);
    const pdfFiles = filesArr.filter((f) => /\.pdf$/i.test(f.name));
    const nonPdfFiles = filesArr.filter((f) => !/\.pdf$/i.test(f.name));

    if (pdfFiles.length > 0 && nonPdfFiles.length === 0) {
      setActivePage('auto-po');
      if (typeof window !== 'undefined' && window.AutoPoApp?.processExternalFiles) {
        showToast('File PDF terdeteksi. Otomatis berpindah ke halaman Auto PO.');
        await window.AutoPoApp.processExternalFiles(pdfFiles);
      }
      return;
    }

    let loadedCount = 0;
    let duplicateCount = 0;
    let switchedToPage = null;

    for (const file of nonPdfFiles) {
      try {
        const buf = await file.arrayBuffer();
        const crypto = globalThis.crypto?.subtle;
        const digest = crypto ? await crypto.digest('SHA-256', buf).catch(() => null) : null;
        const fileSignature = { hashed: digest !== null, bytes: new Uint8Array(digest ?? buf) };
        const parsed = parseWorkbookBuffer(buf, file.name, undefined, activePage);
        const targetPage = parsed.platform === 'shopee' ? 'shopee' : 'tiktok';
        const targetState = pagesState[targetPage];
        const duplicate = targetState.files.some((entry) => {
          const existing = entry.fileSignature;
          return entry.name === file.name && existing?.hashed === fileSignature.hashed &&
            existing.bytes.length === fileSignature.bytes.length &&
            existing.bytes.every((byte, index) => byte === fileSignature.bytes[index]);
        });
        if (duplicate) {
          duplicateCount++;
          continue;
        }
        parsed.fileSignature = fileSignature;
        targetState.files.push(parsed);
        targetState.autoRefDate = true;
        loadedCount++;
        if (targetPage !== activePage) {
          switchedToPage = targetPage;
        }
      } catch (err) {
        console.error(err);
        showToast(`Gagal membaca "${file.name}": ${err.message}`, true);
      }
    }

    if (loadedCount > 0) {
      if (switchedToPage) {
        setActivePage(switchedToPage);
        const cfg = getPageConfig(switchedToPage);
        showToast(`File terdeteksi sebagai template ${cfg.navLabel}. Otomatis berpindah ke menu ${cfg.navLabel} (${loadedCount} file dimuat).`);
      } else {
        refreshAll();
        showToast(`${loadedCount} file berhasil diproses! Mengecek otomatis H-2 s/d H.`);
      }
    } else if (duplicateCount > 0) {
      showToast(`${duplicateCount} file sudah dimuat.`);
    }
  }

  // ==================== INITIALIZATION ====================

  function initApp() {
    const fileInput = document.getElementById('fileInput');
    const dropZone = document.getElementById('dropZone');
    const btnPickFile = document.getElementById('btnPickFile');
    const inputRefDate = document.getElementById('inputRefDate');
    const selExportFormat = document.getElementById('selExportFormat');
    const btnDownloadExcel = document.getElementById('btnDownloadExcel');

    document.querySelectorAll('.page-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPage = btn.getAttribute('data-page');
        if (nextPage && nextPage !== activePage) {
          setActivePage(nextPage);
        }
      });
    });

    const initialHash = typeof window !== 'undefined' && window.location ? window.location.hash.replace(/^#/, '').toLowerCase() : '';
    if (initialHash === 'shopee' || initialHash === 'tiktok' || initialHash === 'auto-po') {
      activePage = initialHash;
      if (initialHash !== 'auto-po') state = pagesState[initialHash];
    }
    applyPageChrome();

    btnPickFile.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });

    dropZone.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
      handleFilesSelected(e.target.files);
      fileInput.value = '';
    });

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      handleFilesSelected(e.dataTransfer.files);
    });

    inputRefDate.addEventListener('change', (e) => {
      if (e.target.value) {
        state.refDateKey = e.target.value;
        state.autoRefDate = false;
        refreshAll();
      }
    });

    document.getElementById('btnAutoDate').addEventListener('click', () => {
      state.autoRefDate = true;
      refreshAll();
    });

    selExportFormat.addEventListener('change', (e) => {
      state.exportFormat = e.target.value;
    });

    btnDownloadExcel.addEventListener('click', () => {
      downloadExcelOutput();
    });

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-tab');
        if (state.computed) renderActiveTabContent(computeBacklogData());
      });
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('hashchange', () => {
        const nextHash = window.location.hash.replace(/^#/, '').toLowerCase();
        if ((nextHash === 'shopee' || nextHash === 'tiktok' || nextHash === 'auto-po') && nextHash !== activePage) {
          setActivePage(nextHash, { updateHash: false });
        }
      });
    }

    document.addEventListener('visibilitychange', refreshTiktokDate);
    setInterval(refreshTiktokDate, 10_000);
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();

/**
 * Aplikasi Pemroses Backlog Order Marketplace Multi-Channel & Multi-Brand
 * - Halaman 1: TikTok & Tokopedia (template raw OrderSKUList)
 * - Halaman 2: Shopee (template raw Order.all / sheet orders)
 * - Halaman 3: Blibli (template raw Bulk Order / sheet Data)
 * - Halaman 4: Lazada (template raw Export Order / sheet1)
 * - Mengecek otomatis 7 hari ke belakang s/d tanggal acuan (H-7 s/d H)
 * - Menghasilkan:
 *   1. Sheet "Nomer pesanan" (semua pesanan terbuka + Instant, Same Day, Reguler & Status RTS)
 *   2. Sheet "BACK LOG TIKTOK" / "BACK LOG SHOPEE" / "BACK LOG BLIBLI" / "BACK LOG LAZADA" (jam 8:00, 11:00, 16:00 dan riwayat invoice)
 *   3. Sheet "Backlog" (Rekap dinamis semua gudang per brand dan tanggal H-7 s/d H + Grand Total)
 *   4. Sheet "Invoice" (Template per gudang: Gudang, Tanggal, No. Invoice, Nomor Barcode/Resi, & kolom Diterima Gudang)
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

  const BACKLOG_DAYS_BACK = 7; // H-7 s/d H-1 = Backlog, H = Pesanan Hari Ini / Acuan
  const CHECKPOINT_HOURS = [8, 11, 16]; // 08:00, 11:00, 16:00 sesuai GSheet BACK LOG TIKTOK
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
  const TIKTOK_TOMORROW_REMINDER = 'Besok, cek ulang pesanan hari ini jika masih belum dikirim.';

  const DEFAULT_BRAND_NAME = 'Marketplace';
  const BRAND_SUGGESTIONS = [
    'Enesis', 'Royal Canin', 'P&G', 'Kino', 'Kispray', 'Plossa',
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
      name: 'Kino',
      filenameRe: /\bkino\b/i,
      productRe: /\bkino\b|\bellips\b|\bsleek\b|\bcap\s*panda\b|\bcap\s*kaki\s*tiga\b|\beskulin\b|\bovale\b|\bresik[\s-]*v\b|\babsolute\b|\binstance\b|\bsasha\b/i
    },
    {
      name: 'Kalbe',
      filenameRe: /\bkalbe\b/i,
      productRe: /\bkalbe\b|\bmorinaga\b|\bchil[\s-]*kid\b|\bdiabetasol\b|\bentrasol\b|\bblackmores\b|\bhydro\s*coco\b/i
    }
  ];

  function formatChannelBrand(channelName, brand) {
    const clean = normalizeBrandName(brand);
    if (!clean || clean.toLowerCase() === DEFAULT_BRAND_NAME.toLowerCase()) return channelName;
    return `${channelName} ${clean}`;
  }

  const PAGE_CONFIGS = {
    tiktok: {
      id: 'tiktok',
      navLabel: 'TikTok & Tokopedia',
      channelLabel: 'TikTok Shop & Tokopedia · Template OrderSKUList',
      heroTitleHtml: 'Rekap pesanan<br class="intro-break" /> TikTok &amp; Tokopedia',
      heroSubtitle: 'Upload file raw OrderSKUList dari TikTok Seller Center, pisahkan otomatis backlog TikTok & Tokped, lalu unduh rekap Excel.',
      dropTitle: 'Tarik file pesanan TikTok ke sini',
      dropSubtitle: 'Template raw TikTok Seller Center · Sheet OrderSKUList (.xlsx, .xls, atau .csv).',
      guideHeading: 'Cara pakai — Template TikTok & Tokopedia',
      step1Title: 'Ambil file pesanan',
      step1DescHtml: 'Ekspor <em>All Orders</em> atau <em>To Ship</em> (sheet <code>OrderSKUList</code>) dari TikTok Seller Center.',
      step2Title: 'Pisah TikTok & Tokped otomatis',
      step2Desc: 'Backlog 7 hari (H-7 s/d Hari Ini), jam cek 08:00/11:00/16:00 WIB, dan RTS dipisahkan otomatis per channel TikTok dan Tokped.',
      step3Title: 'Unduh rekap Excel',
      step3Desc: 'Tetap 4 sheet (Nomer pesanan, BACK LOG TIKTOK & TOKPED, Backlog, dan Invoice) dengan tabel TikTok dan Tokped berdampingan.',
      refDateNote: '',
      opt2SheetLabel: '2 sheet · Pesanan dan TikTok/Tokped',
      backlogTabLabel: 'Backlog TikTok & Tokped',
      backlogSheetName: 'BACK LOG TIKTOK',
      openStatusLabel: 'To ship',
      rtsColumnLabel: 'RTS Time',
      exportFilePrefix: 'Backlog TikTok & Tokped',
      masterChannelPrefix: () => 'TikTok & Tokped',
      warehouseColLabel: (_brand, region) => `TikTok ${region}`
    },
    shopee: {
      id: 'shopee',
      navLabel: 'Shopee',
      channelLabel: 'Shopee Seller Center · Template Order.all (orders)',
      heroTitleHtml: 'Rekap pesanan<br class="intro-break" /> Shopee untuk gudang',
      heroSubtitle: 'Upload file raw Order.all / Order.toship (.xlsx) dari Shopee Seller Center, cek pesanan Perlu Dikirim (Instant, Same Day, Reguler), lalu unduh rekap Excel.',
      dropTitle: 'Tarik file pesanan Shopee ke sini',
      dropSubtitle: 'Template raw Shopee Seller Center · Order.all / Order.toship / Sheet orders (.xlsx, .xls, atau .csv).',
      guideHeading: 'Cara pakai — Template Shopee',
      step1Title: 'Ambil file pesanan Shopee',
      step1DescHtml: 'Ekspor pesanan (<code>Order.all.*.xlsx</code> atau <code>Order.toship.*.xlsx</code>, sheet <code>orders</code>) dari Shopee Seller Center.',
      step2Title: 'Cek backlog 7 hari & RTS',
      step2Desc: 'Memisahkan pesanan Perlu Dikirim (H-7 s/d Hari Ini), semua gudang, dan status RTS / Resi terbit secara otomatis.',
      step3Title: 'Unduh rekap Excel Shopee',
      step3Desc: 'Daftar Instant, Same Day, Reguler & RTS, BACK LOG SHOPEE, rekap semua gudang, dan Sheet Invoice per gudang tersedia di satu file.',
      refDateNote: '',
      opt2SheetLabel: '2 sheet · Pesanan dan Shopee',
      backlogTabLabel: 'Backlog Shopee',
      backlogSheetName: 'BACK LOG SHOPEE',
      openStatusLabel: 'Perlu Dikirim',
      rtsColumnLabel: 'RTS / Atur Kirim',
      exportFilePrefix: 'Backlog Shopee',
      masterChannelPrefix: (brand) => formatChannelBrand('Shopee', brand),
      warehouseColLabel: (brand, region) => `${formatChannelBrand('Shopee', brand)} ${region}`
    },
    blibli: {
      id: 'blibli',
      navLabel: 'Blibli',
      channelLabel: 'Blibli Seller Center · Template Bulk Order (Data)',
      heroTitleHtml: 'Rekap pesanan<br class="intro-break" /> Blibli untuk gudang',
      heroSubtitle: 'Upload file raw bulk order (.xlsx) dari Blibli Seller Center, cek pesanan terbuka (Instant, Same Day, Reguler & RTS), lalu unduh rekap Excel.',
      dropTitle: 'Tarik file pesanan Blibli ke sini',
      dropSubtitle: 'Template raw Blibli Seller Center · bulk-order-download / Sheet Data (.xlsx, .xls, atau .csv).',
      guideHeading: 'Cara pakai — Template Blibli',
      step1Title: 'Ambil file pesanan Blibli',
      step1DescHtml: 'Ekspor pesanan (<code>bulk-order-download-*.xlsx</code>, sheet <code>Data</code>) dari Blibli Seller Center.',
      step2Title: 'Cek backlog 7 hari & RTS',
      step2Desc: 'Memisahkan pesanan terbuka (Diterima & Menunggu Kurir, H-7 s/d Hari Ini), lokasi gudang, Grab Instant / Sameday, dan status RTS otomatis.',
      step3Title: 'Unduh rekap Excel Blibli',
      step3Desc: 'Daftar Instant, Same Day, Reguler & RTS, BACK LOG BLIBLI, rekap semua gudang, dan Sheet Invoice per gudang tersedia di satu file.',
      refDateNote: '',
      opt2SheetLabel: '2 sheet · Pesanan dan Blibli',
      backlogTabLabel: 'Backlog Blibli',
      backlogSheetName: 'BACK LOG BLIBLI',
      openStatusLabel: 'Diterima / Menunggu Kurir',
      rtsColumnLabel: 'RTS / Kurir',
      exportFilePrefix: 'Backlog Blibli',
      masterChannelPrefix: (brand) => formatChannelBrand('Blibli', brand),
      warehouseColLabel: (brand, region) => `${formatChannelBrand('Blibli', brand)} ${region}`
    },
    lazada: {
      id: 'lazada',
      navLabel: 'Lazada',
      channelLabel: 'Lazada Seller Center · Template Export Order',
      heroTitleHtml: 'Rekap pesanan<br class="intro-break" /> Lazada untuk gudang',
      heroSubtitle: 'Upload file raw ekspor pesanan (.xlsx/.csv) dari Lazada Seller Center, cek pesanan terbuka (P2P Instant, Express Same Day, Reguler & RTS), lalu unduh rekap Excel.',
      dropTitle: 'Tarik file pesanan Lazada ke sini',
      dropSubtitle: 'Template raw Lazada Seller Center · Export Order (.xlsx, .xls, atau .csv).',
      guideHeading: 'Cara pakai — Template Lazada',
      step1Title: 'Ambil file pesanan Lazada',
      step1DescHtml: 'Ekspor pesanan (<code>*.xlsx</code> / <code>*.csv</code> dengan kolom <code>orderNumber</code> &amp; <code>deliveryType</code>) dari Lazada Seller Center.',
      step2Title: 'Cek backlog 7 hari & RTS',
      step2Desc: 'Otomatis memetakan P2P (Instant), Express (Same Day), Standard/Economy (Reguler), serta status Belum RTS (packed) dan Sudah RTS (ready_to_ship).',
      step3Title: 'Unduh rekap Excel Lazada',
      step3Desc: 'Daftar Instant, Same Day, Reguler & RTS, BACK LOG LAZADA, rekap semua gudang, dan Sheet Invoice per gudang tersedia di satu file.',
      refDateNote: '',
      opt2SheetLabel: '2 sheet · Pesanan dan Lazada',
      backlogTabLabel: 'Backlog Lazada',
      backlogSheetName: 'BACK LOG LAZADA',
      openStatusLabel: 'Packed / Ready to Ship',
      rtsColumnLabel: 'RTS Time',
      exportFilePrefix: 'Backlog Lazada',
      masterChannelPrefix: (brand) => formatChannelBrand('Lazada', brand),
      warehouseColLabel: (brand, region) => `${formatChannelBrand('Lazada', brand)} ${region}`
    }
  };

  function createPageState() {
    return {
      files: [], // { id, name, sheetName, platform, brand, rowCount, uniqueOrders, exportTs, exportLabel, ordersMap, fileSignature }
      refDateKey: '', // 'YYYY-MM-DD'
      autoRefDate: true,
      activeTab: 'nomer-pesanan', // 'nomer-pesanan' | 'backlog-tiktok' | 'rekap-backlog'
      brandFilter: 'ALL',
      channelFilter: 'ALL', // 'ALL' | 'TIKTOK' | 'TOKPED' (khusus halaman TikTok & Tokopedia)
      sameDayMode: 'all', // 'all' | 'instant' | 'sameday' | 'reguler'
      includeInterSlotDone: false, // Tampilkan juga Instant/SameDay yang masuk & selesai di sela jam checkpoint
      includeOlderThanH2: false, // Ikutsertakan order terbuka yang lebih lama dari H-2 pada Nomer pesanan
      exportFormat: '4sheet', // '4sheet' | '3sheet' | '2sheet' | 'enesis_orig'
      searchQuery: '',
      invoiceWhFilter: 'ALL',
      invoiceSearchQuery: '',
      computed: null
    };
  }

  // Application State per halaman template
  const pagesState = {
    tiktok: createPageState(),
    shopee: createPageState(),
    blibli: createPageState(),
    lazada: createPageState()
  };
  const VALID_BACKLOG_PAGES = new Set(['tiktok', 'shopee', 'blibli', 'lazada']);
  let activePage = 'tiktok';
  let state = pagesState.tiktok;

  function getPageConfig(pageId = activePage) {
    return PAGE_CONFIGS[pageId] || PAGE_CONFIGS.tiktok;
  }

  // ==================== DATE & TIME UTILITIES ====================

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  const MONTH_NAME_MAP = {
    jan: 1, january: 1, januari: 1,
    feb: 2, february: 2, februari: 2,
    mar: 3, march: 3, maret: 3,
    apr: 4, april: 4,
    may: 5, mei: 5,
    jun: 6, june: 6, juni: 6,
    jul: 7, july: 7, juli: 7,
    aug: 8, august: 8, agu: 8, agustus: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, okt: 10, oktober: 10,
    nov: 11, november: 11,
    dec: 12, december: 12, des: 12, desember: 12
  };

  /**
   * Parse tanggal/waktu secara eksplisit (DD/MM/YYYY HH:mm:ss, DD Mon YYYY HH:mm, YYYY-MM-DD HH:mm:ss, atau Excel serial)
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

    // Pattern 2: DD Mon YYYY [HH:mm[:ss]] (format Lazada: "16 Dec 2026 10:24")
    m = str.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s\-]+(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.\d+)?)?)?$/);
    if (m) {
      const [, day, monText, year, hour = '0', minute = '0', second = '0'] = m;
      const month = MONTH_NAME_MAP[monText.toLowerCase()];
      if (month) {
        return makeTimestampObj(+year, month, +day, +hour, +minute, +second);
      }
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
    let prefix = cfg.exportFilePrefix;
    if (pageId === 'tiktok') {
      const cf = pagesState.tiktok.channelFilter || 'ALL';
      if (cf === 'TIKTOK') prefix = 'Backlog TikTok';
      else if (cf === 'TOKPED') prefix = 'Backlog Tokped';
      else prefix = 'Backlog TikTok & Tokped';
    }
    return `${prefix} ${wib.dateFullId} ${wib.timeDot} WIB.xlsx`;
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

  function detectKnownBrandFromFilename(filename) {
    const base = String(filename || '').replace(/\.[^.]+$/, '');
    const spaced = base.replace(/[._\-]+/g, ' ');
    for (const rule of KNOWN_BRAND_RULES) {
      if (rule.filenameRe && (rule.filenameRe.test(base) || rule.filenameRe.test(spaced))) {
        return rule.name;
      }
    }
    return '';
  }

  function detectCustomBrandFromFilename(filename) {
    const base = String(filename || '').replace(/\.[^.]+$/, '');
    // Pisahkan pemisah . _ - terlebih dahulu agar kata generik export Seller Center terhapus bersih
    const stripped = base
      .replace(/\b\d{4}[\-_]\d{2}[\-_]\d{2}(?:[\-_\s]+\d{2}[_\-:]\d{2}(?:[_\-:]\d{2})?)?\b/g, ' ')
      .replace(/\b\d{8}(?:[\s_\-]+\d{8})?\b/g, ' ')
      .replace(/[._\-\/]+/g, ' ')
      .replace(/\bpart\s*\d+(?:\s*of\s*\d+)?\b/gi, ' ')
      .replace(/\b\d{1,2}\s*(?:jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|agu(?:stus)?|sep(?:tember)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)\s*(?:\d{2,4})?\b/gi, ' ')
      .replace(/\b[a-f0-9]{16,}\b/gi, ' ')
      .replace(/\b(?:all\s*orders?|orders?\s*all|semua\s*pesanan|to\s*ship|toship|perlu\s*dikirim|untuk\s*dikirim|siap\s*dikirim|sedang\s*dikemas|belum\s*bayar|orderskulist|backlog|marketplace|tiktok|tokopedia|shopee|blibli|lazada|bulk|download|seller|center|shop|export|orders?|all|pesanan|untuk|dikirim|perlu|siap|belum|sedang|selesai|batal|creation|created|paid|date|time|tanggal|waktu|data|rekap|report|list|detail|summary|copy|final|revisi|raw|template|synthetic|test|part|of|unpaid|shipped|shipping|completed|cancelled|canceled|return|refund)\b/gi, ' ')
      .replace(/\(\s*\d+\s*\)/g, ' ')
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
      detectKnownBrandFromFilename(filename) ||
      detectBrandFromProducts(productSamples, explicitBrands) ||
      detectCustomBrandFromFilename(filename) ||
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

  function isToShipStatus(status, platform = 'tiktok') {
    const s = String(status || '').trim().toLowerCase();
    if (platform === 'blibli') {
      return (
        s === 'diterima' ||
        s === 'pesanan diterima' ||
        s === 'menunggu kurir' ||
        s === 'menunggu pickup' ||
        s === 'menunggu pick up' ||
        s === 'siap dikirim' ||
        s === 'siap diambil' ||
        s === 'pesanan baru' ||
        s === 'baru' ||
        s === 'diproses' ||
        s === 'dalam proses' ||
        s === 'dalam pengemasan' ||
        s === 'sedang dikemas' ||
        s === 'menunggu pengiriman' ||
        s === 'perlu dikirim' ||
        s === 'perlu diproses' ||
        s === 'received' ||
        s === 'order received' ||
        s === 'new order' ||
        s === 'in progress' ||
        s === 'processing' ||
        s === 'waiting for courier' ||
        s === 'awaiting courier' ||
        s === 'ready to ship'
      );
    }
    if (platform === 'lazada') {
      return (
        s === 'pending' ||
        s === 'unpacked' ||
        s === 'topack' ||
        s === 'to_pack' ||
        s === 'packed' ||
        s === 'repacked' ||
        s === 'ready_to_ship' ||
        s === 'ready to ship' ||
        s === 'awaiting_collection' ||
        s === 'tertunda' ||
        s === 'belum dikemas' ||
        s === 'perlu dikemas' ||
        s === 'menunggu dikemas' ||
        s === 'siap dikemas' ||
        s === 'dikemas' ||
        s === 'sudah dikemas' ||
        s === 'terkemas' ||
        s === 'perlu dikirim' ||
        s === 'siap dikirim' ||
        s === 'siap untuk dikirim' ||
        s === 'menunggu kurir' ||
        s === 'menunggu pickup' ||
        s === 'menunggu pick up' ||
        s === 'menunggu penjemputan' ||
        s === 'menunggu pengambilan'
      );
    }
    return (
      s === 'to ship' ||
      s === 'ready to ship' ||
      s === 'to process' ||
      s === 'processed' ||
      s === 'perlu dikirim' ||
      s === 'perlu diproses' ||
      s === 'sedang dikemas' ||
      s === 'menunggu pengiriman' ||
      s === 'menunggu pickup' ||
      s === 'menunggu penjemputan' ||
      s === 'menunggu pengambilan' ||
      s === 'siap dikirim' ||
      s === 'awaiting shipment' ||
      s === 'awaiting collection'
    );
  }

  function isCancelledStatus(status, platform = 'tiktok') {
    const s = String(status || '').trim().toLowerCase();
    if (platform === 'lazada') {
      return (
        s === 'batal' ||
        s.startsWith('dibatalkan') ||
        s.startsWith('cancel') ||
        s === 'failed_delivery' ||
        s === 'failed' ||
        s === 'returned' ||
        s === 'lost_by_3pl' ||
        s === 'damaged_by_3pl'
      );
    }
    if (platform === 'blibli') {
      return s === 'batal' || s.startsWith('dibatalkan') || s.startsWith('cancel') || s === 'ditolak' || s === 'gagal' || s === 'retur' || s === 'dikembalikan';
    }
    return s === 'batal' || s.startsWith('dibatalkan') || s.startsWith('cancel');
  }

  function isUnpaidStatus(status, platform = 'tiktok') {
    const s = String(status || '').trim().toLowerCase();
    if (platform === 'lazada') {
      return s === 'unpaid' || s === 'pending_payment' || s === 'belum bayar';
    }
    return s === 'belum bayar' || s === 'unpaid' || s === 'to pay' || s === 'menunggu pembayaran';
  }

  function isShopeeDispatchedStatus(status, platform = 'shopee') {
    const s = String(status || '').trim().toLowerCase();
    if (platform === 'blibli') {
      return (
        s === 'terkirim' ||
        s === 'dikirim' ||
        s === 'dalam pengiriman' ||
        s === 'sedang dikirim' ||
        s === 'telah dikirim' ||
        s === 'selesai' ||
        s === 'delivered' ||
        s === 'shipped' ||
        s === 'completed'
      );
    }
    if (platform === 'lazada') {
      return (
        s === 'shipped' ||
        s === 'delivered' ||
        s === 'confirmed' ||
        s === 'completed' ||
        s === 'in_transit' ||
        s === 'shipped_back'
      );
    }
    return (
      s === 'sedang dikirim' ||
      s === 'telah dikirim' ||
      s === 'dikirim' ||
      s === 'selesai' ||
      s === 'shipping' ||
      s === 'shipped' ||
      s === 'to receive' ||
      s === 'completed' ||
      s === 'delivered' ||
      s.startsWith('pesanan diterima')
    );
  }

  function isBlibliRtsReadyStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return (
      s === 'menunggu kurir' ||
      s === 'siap dikirim' ||
      s === 'siap diambil' ||
      s === 'menunggu pickup' ||
      s === 'menunggu pick up' ||
      s === 'waiting for courier' ||
      s === 'ready to ship' ||
      s === 'awaiting courier'
    );
  }

  function isLazadaRtsReadyStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return (
      s === 'ready_to_ship' ||
      s === 'ready to ship' ||
      s === 'siap dikirim' ||
      s === 'siap untuk dikirim' ||
      s === 'menunggu kurir' ||
      s === 'menunggu pickup' ||
      s === 'menunggu pick up' ||
      s === 'menunggu penjemputan' ||
      s === 'menunggu pengambilan'
    );
  }

  function buildOrderRtsInfo(platform, isToShip, rtsTs, trackingId, pickupMode, orderStatus = '') {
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
    if (platform === 'blibli') {
      if (isToShip && isBlibliRtsReadyStatus(orderStatus)) {
        return {
          isRtsReady: true,
          rtsDisplayLabel: rtsTs ? rtsTs.dateTimeDisplay : (String(orderStatus || '').trim() || 'Menunggu Kurir')
        };
      }
      return { isRtsReady: false, rtsDisplayLabel: 'Belum RTS' };
    }
    if (platform === 'lazada') {
      if (isToShip && isLazadaRtsReadyStatus(orderStatus)) {
        return {
          isRtsReady: true,
          rtsDisplayLabel: rtsTs ? rtsTs.dateTimeDisplay : 'Ready to Ship'
        };
      }
      return { isRtsReady: false, rtsDisplayLabel: 'Belum RTS' };
    }
    return {
      isRtsReady: Boolean(rtsTs),
      rtsDisplayLabel: rtsTs ? rtsTs.dateTimeDisplay : 'Belum RTS'
    };
  }

  const BASELINE_WAREHOUSE_KEYS = ['JKT', 'SBY', 'JOGJA', 'MAKASSAR', 'MEDAN'];
  const KNOWN_WAREHOUSE_RULES = [
    { key: 'JKT', label: 'JKT', test: (w) => /\b(?:cakung|jakarta|jkt|marunda|sunter|pulogadung|cilincing|jabodetabek|warehouse1|default|utama)\b/.test(w) || w.includes('cakung') || w.includes('jakarta') },
    { key: 'MALANG', label: 'Malang', test: (w) => w.includes('malang') || /(?:^|[\s_\-\/()])mlg(?:$|[\s_\-\/()])/.test(w) },
    { key: 'SBY', label: 'SBY', test: (w) => w.includes('surabaya') || w.includes('sby') || w.includes('sier') || w.includes('rungkut') || w.includes('sidoarjo') || w.includes('gresik') || w.includes('jatim') || w.includes('jawa timur') },
    { key: 'JOGJA', label: 'Jogja', test: (w) => w.includes('jogja') || w.includes('yogya') || w.includes('sleman') || w.includes('bantul') || /(?:^|[\s_\-\/()])(?:jog|yog|ygy|diy)(?:$|[\s_\-\/()])/.test(w) },
    { key: 'MAKASSAR', label: 'Makassar', test: (w) => w.includes('makassar') || w.includes('makasar') || w.includes('ujung pandang') || w.includes('sulsel') || w.includes('sulawesi selatan') || /(?:^|[\s_\-\/()])(?:mks|upg)(?:$|[\s_\-\/()])/.test(w) },
    { key: 'MEDAN', label: 'Medan', test: (w) => w.includes('medan') || w.includes('deli serdang') || w.includes('tanjung morawa') || w.includes('sumut') || w.includes('sumatera utara') || /(?:^|[\s_\-\/()])mdn(?:$|[\s_\-\/()])/.test(w) },
    { key: 'SEMARANG', label: 'Semarang', test: (w) => w.includes('semarang') || w.includes('jateng') || w.includes('jawa tengah') || /(?:^|[\s_\-\/()])smg(?:$|[\s_\-\/()])/.test(w) },
    { key: 'BANDUNG', label: 'Bandung', test: (w) => w.includes('bandung') || w.includes('cimahi') || w.includes('jabar') || w.includes('jawa barat') || /(?:^|[\s_\-\/()])bdg(?:$|[\s_\-\/()])/.test(w) },
    { key: 'BALI', label: 'Bali', test: (w) => w.includes('denpasar') || w.includes('badung') || /(?:^|[\s_\-\/()])(?:bali|dps)(?:$|[\s_\-\/()])/.test(w) },
    { key: 'PALEMBANG', label: 'Palembang', test: (w) => w.includes('palembang') || w.includes('sumsel') || w.includes('sumatera selatan') || /(?:^|[\s_\-\/()])plg(?:$|[\s_\-\/()])/.test(w) },
    { key: 'BALIKPAPAN', label: 'Balikpapan', test: (w) => w.includes('balikpapan') || /(?:^|[\s_\-\/()])bpn(?:$|[\s_\-\/()])/.test(w) },
    { key: 'BANJARMASIN', label: 'Banjarmasin', test: (w) => w.includes('banjarmasin') || /(?:^|[\s_\-\/()])bjm(?:$|[\s_\-\/()])/.test(w) },
    { key: 'PEKANBARU', label: 'Pekanbaru', test: (w) => w.includes('pekanbaru') || /(?:^|[\s_\-\/()])(?:pku|riau)(?:$|[\s_\-\/()])/.test(w) },
    { key: 'SOLO', label: 'Solo', test: (w) => w.includes('surakarta') || /(?:^|[\s_\-\/()])(?:solo|soc)(?:$|[\s_\-\/()])/.test(w) },
    { key: 'SAMARINDA', label: 'Samarinda', test: (w) => w.includes('samarinda') || /(?:^|[\s_\-\/()])smd(?:$|[\s_\-\/()])/.test(w) },
    { key: 'PONTIANAK', label: 'Pontianak', test: (w) => w.includes('pontianak') || /(?:^|[\s_\-\/()])pnk(?:$|[\s_\-\/()])/.test(w) },
    { key: 'MANADO', label: 'Manado', test: (w) => w.includes('manado') || /(?:^|[\s_\-\/()])mdc(?:$|[\s_\-\/()])/.test(w) },
    { key: 'LAMPUNG', label: 'Lampung', test: (w) => w.includes('lampung') || /(?:^|[\s_\-\/()])tkg(?:$|[\s_\-\/()])/.test(w) },
    { key: 'PADANG', label: 'Padang', test: (w) => w.includes('padang') || /(?:^|[\s_\-\/()])pdg(?:$|[\s_\-\/()])/.test(w) },
    { key: 'BATAM', label: 'Batam', test: (w) => w.includes('batam') || /(?:^|[\s_\-\/()])bth(?:$|[\s_\-\/()])/.test(w) },
    { key: 'CIREBON', label: 'Cirebon', test: (w) => w.includes('cirebon') || /(?:^|[\s_\-\/()])crb(?:$|[\s_\-\/()])/.test(w) },
    { key: 'BEKASI', label: 'Bekasi', test: (w) => w.includes('bekasi') || /(?:^|[\s_\-\/()])bks(?:$|[\s_\-\/()])/.test(w) },
    { key: 'TANGERANG', label: 'Tangerang', test: (w) => w.includes('tangerang') || /(?:^|[\s_\-\/()])tng(?:$|[\s_\-\/()])/.test(w) },
    { key: 'BOGOR', label: 'Bogor', test: (w) => w.includes('bogor') || /(?:^|[\s_\-\/()])bgr(?:$|[\s_\-\/()])/.test(w) },
    { key: 'DEPOK', label: 'Depok', test: (w) => w.includes('depok') || /(?:^|[\s_\-\/()])dpk(?:$|[\s_\-\/()])/.test(w) }
  ];
  const WAREHOUSE_PRIORITY = new Map([
    ...KNOWN_WAREHOUSE_RULES.map((r, i) => [r.key, i + 10]),
    ['JKT', 0],
    ['SBY', 1],
    ['JOGJA', 2],
    ['MAKASSAR', 3],
    ['MEDAN', 4],
    ['MALANG', 5]
  ]);
  const KNOWN_WAREHOUSE_BY_KEY = new Map(KNOWN_WAREHOUSE_RULES.map((r) => [r.key, { key: r.key, label: r.label }]));

  function formatWarehouseDynamicLabel(rawName) {
    const original = String(rawName || '').replace(/\s+/g, ' ').trim();
    const withoutTags = original
      .replace(/\(\s*(?:temp|temporary|main|primary|default|active|sementara)\s*\)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const stripped = withoutTags
      .replace(/^(?:(?:orbiz|borwita|pt|cv)\s+)?(?:wh|warehouse|gudang|gdg|hub|dc|depo|cabang)[\s\-:_]+/i, '')
      .replace(/^(?:wh|warehouse|gudang|gdg)[\s\-:_]+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const candidate = stripped && /[a-zA-Z]/.test(stripped) ? stripped : (withoutTags || original);
    return candidate
      .split(' ')
      .filter(Boolean)
      .map((word) => {
        if (/^[A-Z0-9]{2,4}$/.test(word)) return word;
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(' ');
  }

  function classifyWarehouseInfo(whName, whAddress = '') {
    const raw = String(whName || '').replace(/\s+/g, ' ').trim();
    const rawAddr = String(whAddress || '').replace(/\s+/g, ' ').trim();
    if ((!raw || raw === '-') && (!rawAddr || rawAddr === '-')) return { key: 'JKT', label: 'JKT' };
    const orderToCheck = [
      ...KNOWN_WAREHOUSE_RULES.filter((r) => r.key !== 'JKT'),
      KNOWN_WAREHOUSE_RULES[0]
    ];
    if (raw && raw !== '-') {
      const w = raw.toLowerCase();
      for (const rule of orderToCheck) {
        if (rule.test(w)) {
          return { key: rule.key, label: rule.label };
        }
      }
    }
    // Fallback alamat pengambilan (khusus Blibli saat "Lokasi pengambilan" hanya berisi nama PT/brand)
    if (rawAddr && rawAddr !== '-') {
      const a = rawAddr.toLowerCase();
      for (const rule of orderToCheck) {
        if (rule.test(a)) {
          return { key: rule.key, label: rule.label };
        }
      }
    }
    const label = formatWarehouseDynamicLabel(raw || rawAddr);
    const key = label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'LAINNYA';
    return { key, label: label || 'Lainnya' };
  }

  function classifyWarehouse(whName) {
    return classifyWarehouseInfo(whName).key;
  }

  function buildActiveWarehouses(ordersList) {
    const byKey = new Map();
    for (const key of BASELINE_WAREHOUSE_KEYS) {
      const base = KNOWN_WAREHOUSE_BY_KEY.get(key);
      if (base) byKey.set(key, base);
    }
    for (const ord of ordersList) {
      const key = ord.warehouseRegion || 'JKT';
      if (!byKey.has(key)) {
        const known = KNOWN_WAREHOUSE_BY_KEY.get(key);
        byKey.set(key, known || { key, label: ord.warehouseLabel || key });
      }
    }
    return Array.from(byKey.values()).sort((a, b) => {
      const pa = WAREHOUSE_PRIORITY.has(a.key) ? WAREHOUSE_PRIORITY.get(a.key) : 1000;
      const pb = WAREHOUSE_PRIORITY.has(b.key) ? WAREHOUSE_PRIORITY.get(b.key) : 1000;
      if (pa !== pb) return pa - pb;
      return a.label.localeCompare(b.label, 'id');
    });
  }

  function whBadgeClass(regionKey) {
    return 'wh-' + String(regionKey || 'jkt').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  }

  function colIndexToLetter(colIdx) {
    let n = colIdx;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  const SAME_DAY_RE = /same[\s_\-–—]*day|\b(?:di\s*)?hari\s+(?:yang\s+)?sama\b|\bdihari\s+yang\s+sama\b|\b(?:tiba|sampai|kirim|pengiriman)\s+hari\s+ini\b|\bhari\s+ini\b|\b[68]\s*jam(?:\s+sampai)?\b|\brara\s*delivery\b|\b(?:spx|grab|grab[\s-]*express|gosend|go[\s-]*send|bes|anteraja|paxel|lalamove|borzo)[\s_-]+sd\b/i;
  const INSTANT_RE = /instan|\b[234]\s*jam(?:\s+sampai)?\b|\b2js\b|\bbluebird(?:\s+kirim)?\b|\bon[\s_\-]*demand\b|\bpoint[\s_\-]*to[\s_\-]*point\b/i;
  const LAZADA_P2P_RE = /(?:^|[^a-z0-9])p2p(?:$|[^a-z0-9])/i;
  const LAZADA_EXPRESS_RE = /(?:^|[^a-z0-9])express(?:$|[^a-z0-9])/i;
  const REGULAR_EXPRESS_CARRIER_RE = /\b(?:j&t|jnt|id|ninja|shopee|spx|lion|wahana|sap|rpx|tiki|lex|lazada|blibli)\s*express\b/i;
  const ON_DEMAND_COURIER_RE = /\b(?:gosend|go[\s-]*send|gojek|grab[\s-]*express|grab[\s-]*id|grab|borzo|lalamove|mrspeedy|blitz(?:[\s-]*id)?)\b/i;
  const EXPLICIT_REGULER_RE = /\b(?:regular|reguler|standard|standar|economy|ekonomi|hemat|kargo|cargo|bulky|trucking|besok\s+sampai|next[\s_\-–—]*day)\b/i;

  function classifyDeliveryType(deliveryOption, shippingProvider, platform = 'tiktok', extraSources = []) {
    const typeSources = Array.isArray(deliveryOption) ? deliveryOption : [deliveryOption];
    const providerSources = Array.isArray(shippingProvider) ? shippingProvider : [shippingProvider];
    const allTypeLabels = typeSources.map(normalizeHeader).filter((v) => v && v !== '-');
    const allProviderLabels = [
      ...providerSources,
      ...(Array.isArray(extraSources) ? extraSources : [extraSources])
    ].map(normalizeHeader).filter((v) => v && v !== '-');
    const allLabels = [...allTypeLabels, ...allProviderLabels];

    // Pass 1: Deteksi eksplisit SAME DAY di seluruh kolom pengiriman (sebelum pernah fallback ke REGULER)
    for (const label of allLabels) {
      if (SAME_DAY_RE.test(label)) return 'SAME DAY';
    }

    // Pass 2: Deteksi eksplisit INSTANT di seluruh kolom pengiriman (termasuk P2P di Lazada & 2/3/4 Jam / Bluebird)
    for (const label of allLabels) {
      if (INSTANT_RE.test(label)) return 'INSTANT';
      if (platform === 'lazada' && LAZADA_P2P_RE.test(label)) return 'INSTANT';
    }

    // Pass 3: Khusus Lazada, kode EXPRESS pada deliveryType / shippingProviderType (atau non-reguler express) = SAME DAY
    if (platform === 'lazada') {
      for (const label of allTypeLabels) {
        if (LAZADA_EXPRESS_RE.test(label) && !REGULAR_EXPRESS_CARRIER_RE.test(label)) {
          return 'SAME DAY';
        }
      }
      for (const label of allProviderLabels) {
        if (LAZADA_EXPRESS_RE.test(label) && !REGULAR_EXPRESS_CARRIER_RE.test(label)) {
          return 'SAME DAY';
        }
      }
    }

    // Pass 4: Fallback kurir on-demand (GoSend / Grab / Borzo / Lalamove / Blitz) yang belum punya label Same Day
    for (const label of allLabels) {
      if (ON_DEMAND_COURIER_RE.test(label)) return 'INSTANT';
    }

    return 'REGULER';
  }

  // ==================== EXCEL / CSV PARSER ====================

  function normalizeHeader(h) {
    return String(h || '')
      .replace(/^\uFEFF/, '')
      .trim()
      .toLowerCase()
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[:*]+$/g, '')
      .trim();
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
          headerMap['id pesanan'] !== undefined ||
          headerMap['order sn'] !== undefined ||
          headerMap['no. pesanan'] !== undefined ||
          headerMap['nomor pesanan'] !== undefined ||
          headerMap['no pesanan'] !== undefined ||
          headerMap['ordernumber'] !== undefined ||
          headerMap['order number'] !== undefined ||
          headerMap['order no.'] !== undefined ||
          headerMap['nomor invoice'] !== undefined ||
          headerMap['invoice'] !== undefined;
        const hasStatus =
          headerMap['order status'] !== undefined ||
          headerMap['status pesanan'] !== undefined ||
          headerMap['status terakhir'] !== undefined ||
          headerMap['status'] !== undefined;

        if (hasOrderId && hasStatus) {
          const lowerSheet = name.trim().toLowerCase();
          const isOrderSkuList = lowerSheet === 'orderskulist';
          const isShopeeSheet = lowerSheet === 'orders';
          const hasLazadaCols =
            headerMap['lazadaid'] !== undefined ||
            headerMap['lazadasku'] !== undefined ||
            headerMap['ordernumber'] !== undefined ||
            headerMap['rtssla'] !== undefined ||
            headerMap['ttssla'] !== undefined ||
            (headerMap['deliverytype'] !== undefined && headerMap['shippingprovidertype'] !== undefined);
          const hasBlibliCols =
            headerMap['sku blibli'] !== undefined ||
            headerMap['blibli sku'] !== undefined ||
            headerMap['kode mta sku'] !== undefined ||
            headerMap['mta sku code'] !== undefined ||
            headerMap['nomor item pesanan'] !== undefined ||
            headerMap['order item no.'] !== undefined ||
            headerMap['lokasi pengambilan'] !== undefined ||
            headerMap['alamat pengambilan'] !== undefined ||
            headerMap['pickup location'] !== undefined ||
            headerMap['pickup address'] !== undefined ||
            headerMap['nama logistik'] !== undefined ||
            headerMap['logistic name'] !== undefined ||
            headerMap['nomor resi/awb'] !== undefined ||
            headerMap['awb no.'] !== undefined;
          const isBlibliSheet = lowerSheet === 'data' && hasBlibliCols;
          const isLazadaSheet = hasLazadaCols;
          const hasShopeeCols =
            headerMap['no. pesanan'] !== undefined ||
            headerMap['waktu pengiriman diatur'] !== undefined ||
            headerMap['diskon dari shopee'] !== undefined ||
            headerMap['pesanan harus dikirimkan sebelum (menghindari keterlambatan)'] !== undefined ||
            headerMap['opsi pengiriman'] !== undefined ||
            headerMap['order creation date'] !== undefined ||
            headerMap['shipping option'] !== undefined ||
            headerMap['sku reference no.'] !== undefined;
          const hasTiktokCols =
            headerMap['rts time'] !== undefined ||
            headerMap['delivery option'] !== undefined ||
            headerMap['order substatus'] !== undefined ||
            (headerMap['order id'] !== undefined && !hasShopeeCols && !hasBlibliCols && !hasLazadaCols);
          let platform = 'tiktok';
          if (hasLazadaCols) {
            platform = 'lazada';
          } else if (hasBlibliCols) {
            platform = 'blibli';
          } else if ((isShopeeSheet || hasShopeeCols) && !isOrderSkuList && !hasTiktokCols) {
            platform = 'shopee';
          }
          const rowSpan = range.e.r - r;
          candidates.push({
            sheetName: name,
            sheet,
            range,
            headerRow: r,
            headerMap,
            isOrderSkuList,
            isShopeeSheet,
            isBlibliSheet,
            isLazadaSheet,
            platform,
            rowSpan
          });
          break;
        }
      }
    }

    if (candidates.length === 0) {
      throw new Error(
        'Tidak ditemukan sheet template pesanan TikTok ("OrderSKUList"), Shopee ("orders"), Blibli ("Data" / "Nomor pesanan"), atau Lazada ("orderNumber"). Pastikan file berasal dari Export Order Seller Center.'
      );
    }

    candidates.sort((a, b) => {
      const isExactForPref = (cand) => {
        if (preferredPlatform === 'shopee') return cand.isShopeeSheet;
        if (preferredPlatform === 'blibli') return cand.isBlibliSheet;
        if (preferredPlatform === 'lazada') return cand.isLazadaSheet;
        return cand.isOrderSkuList;
      };
      const aExact = isExactForPref(a);
      const bExact = isExactForPref(b);
      if (aExact !== bExact) return aExact ? -1 : 1;
      const aMatch = a.platform === preferredPlatform;
      const bMatch = b.platform === preferredPlatform;
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
      if (a.isOrderSkuList !== b.isOrderSkuList) return a.isOrderSkuList ? -1 : 1;
      if (a.isShopeeSheet !== b.isShopeeSheet) return a.isShopeeSheet ? -1 : 1;
      if (a.isBlibliSheet !== b.isBlibliSheet) return a.isBlibliSheet ? -1 : 1;
      if (a.isLazadaSheet !== b.isLazadaSheet) return a.isLazadaSheet ? -1 : 1;
      return b.rowSpan - a.rowSpan;
    });

    return candidates[0];
  }

  function classifyTikTokSubChannel(purchaseChannel, tokopediaInvoice, filename = '') {
    const pc = normalizeHeader(purchaseChannel);
    if (pc.includes('tokopedia') || pc.includes('tokped')) return 'TOKPED';
    if (tokopediaInvoice && String(tokopediaInvoice).trim() && String(tokopediaInvoice).trim() !== '-') return 'TOKPED';
    if (pc.includes('tiktok') || pc.includes('tik tok')) return 'TIKTOK';
    if (/tokopedia|tokped/i.test(String(filename || ''))) return 'TOKPED';
    return 'TIKTOK';
  }

  function formatSubChannelLabel(subChannel) {
    return subChannel === 'TOKPED' ? 'Tokped' : 'TikTok';
  }

  function pickCol(headerMap, aliases) {
    for (const alias of aliases) {
      if (headerMap[alias] !== undefined) return headerMap[alias];
    }
    return -1;
  }

  function pickAllCols(headerMap, aliases) {
    const cols = [];
    const seen = new Set();
    for (const alias of aliases) {
      const idx = headerMap[alias];
      if (idx !== undefined && !seen.has(idx)) {
        seen.add(idx);
        cols.push(idx);
      }
    }
    return cols;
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

    const deliveryTypeAliases = [
      'delivery option', 'shipping option', 'opsi pengiriman', 'tipe pengiriman',
      'jenis pengiriman', 'deliverytype', 'delivery type', 'shippingprovidertype',
      'shipping provider type', 'shipping type', 'delivery service', 'shipping service',
      'layanan pengiriman', 'jenis layanan', 'service type', 'logistics service',
      'nama logistik', 'logistic name', 'logistic', 'logistics', 'metode kirim'
    ];
    const shippingProviderAliases = [
      'shipping provider name', 'nama penyedia pengiriman', 'penyedia pengiriman',
      'jasa kirim', 'kurir', 'nama kurir', 'kurir pengiriman', 'shippingprovider',
      'shipping provider', 'shippingproviderfm', 'metode pengiriman', 'shipping method',
      'delivery method', 'ekspedisi', 'nama ekspedisi', 'carrier', 'courier',
      'logistics provider', '3pl'
    ];

    const cols = {
      orderId: pickCol(headerMap, ['order id', 'id pesanan', 'order sn', 'no. pesanan', 'nomor pesanan', 'no pesanan', 'ordernumber', 'order number', 'order no.', 'nomor invoice', 'invoice']),
      orderStatus: pickCol(headerMap, ['order status', 'status pesanan', 'status terakhir', 'status']),
      orderSubstatus: pickCol(headerMap, ['order substatus', 'substatus pesanan']),
      pickupMode: pickCol(headerMap, ['antar ke counter/ pick-up', 'antar ke counter/pick-up', 'shipment method', 'metode pengiriman', 'shipping method']),
      shipByTime: pickCol(headerMap, ['pesanan harus dikirimkan sebelum (menghindari keterlambatan)', 'ship by date', 'batas waktu pengiriman']),
      createdTime: pickCol(headerMap, ['created time', 'order creation date', 'waktu pesanan dibuat', 'waktu dibuat', 'tanggal dibuat', 'tanggal pesanan', 'order date', 'createtime', 'create time']),
      updateTime: pickCol(headerMap, ['updatetime', 'update time']),
      dateOnly: pickCol(headerMap, ['date', 'tanggal']),
      paidTime: pickCol(headerMap, ['paid time', 'order paid time', 'waktu pembayaran dilakukan', 'waktu pembayaran', 'waktu dibayar', 'tanggal pembayaran']),
      rtsTime: pickCol(headerMap, ['rts time', 'waktu rts', 'waktu pengiriman diatur', 'ship time']),
      shippedTime: pickCol(headerMap, ['shipped time', 'waktu pengiriman', 'waktu dikirim', 'tanggal pengiriman', 'shipping date']),
      deliveredTime: pickCol(headerMap, ['delivered time', 'waktu diterima', 'waktu pesanan selesai', 'order complete time', 'delivereddate', 'delivery date']),
      cancelledTime: pickCol(headerMap, ['cancelled time', 'canceled time', 'waktu pembatalan']),
      warehouse: pickCol(headerMap, ['warehouse name', 'nama gudang', 'warehouse', 'gudang', 'lokasi gudang', 'fulfillment warehouse', 'lokasi pengambilan', 'pickup location', 'pickup point']),
      warehouseAddress: pickCol(headerMap, ['alamat pengambilan', 'pickup address']),
      trackingId: pickCol(headerMap, ['tracking id', 'tracking number', 'no. resi', 'nomor resi', 'no resi', 'resi', 'trackingcode', 'nomor resi/awb', 'awb no.', 'airway bill']),
      deliveryOption: pickCol(headerMap, deliveryTypeAliases),
      shippingProvider: pickCol(headerMap, shippingProviderAliases),
      deliveryTypeCols: pickAllCols(headerMap, deliveryTypeAliases),
      providerCols: pickAllCols(headerMap, shippingProviderAliases),
      productName: pickCol(headerMap, ['product name', 'nama produk', 'itemname', 'item name']),
      sellerSku: pickCol(headerMap, ['seller sku', 'sku reference no.', 'parent sku reference no.', 'nomor referensi sku', 'sku induk', 'sku penjual', 'sellersku', 'sku seller']),
      brandCol: pickCol(headerMap, ['brand', 'merek', 'nama brand', 'shop name', 'store name', 'nama toko', 'seller name', 'nama seller']),
      quantity: pickCol(headerMap, ['quantity', 'jumlah', 'total produk']),
      purchaseChannel: pickCol(headerMap, ['purchase channel', 'saluran pembelian', 'kanal pembelian', 'channel pembelian', 'sales channel', 'channel']),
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
      let cancelledTs = cols.cancelledTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.cancelledTime)) : null;
      const updateTs = cols.updateTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.updateTime)) : null;
      const shipByTs = cols.shipByTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.shipByTime)) : null;

      const isToShip = isToShipStatus(orderStatus, platform);
      const isCancelled = isCancelledStatus(orderStatus, platform);
      const isUnpaid = isUnpaidStatus(orderStatus, platform);
      const isDispatched = !isToShip && !isCancelled && !isUnpaid && isShopeeDispatchedStatus(orderStatus, platform);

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
      } else if (platform === 'blibli') {
        if (isToShip) {
          rtsTs = rawRtsTs;
          shippedTs = null;
        } else if (isDispatched) {
          shippedTs = shippedTs || deliveredTs;
        } else if (isCancelled || isUnpaid) {
          rtsTs = null;
          shippedTs = null;
          if (isUnpaid) paidTs = null;
        }
      } else if (platform === 'lazada') {
        if (isToShip) {
          rtsTs = isLazadaRtsReadyStatus(orderStatus) ? (rawRtsTs || updateTs) : null;
          shippedTs = null;
        } else if (isDispatched) {
          shippedTs = shippedTs || deliveredTs || updateTs;
        } else if (isCancelled) {
          rtsTs = null;
          shippedTs = null;
          cancelledTs = cancelledTs || updateTs;
        } else if (isUnpaid) {
          rtsTs = null;
          shippedTs = null;
          paidTs = null;
        }
      }

      for (const ts of [createdTs, paidTs, rawRtsTs, shippedTs, deliveredTs, cancelledTs, updateTs]) {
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
          : platform === 'blibli'
            ? pickupMode
            : '');
      const warehouseName = cols.warehouse >= 0 ? getCellString(sheet, r, cols.warehouse) : '';
      const warehouseAddress = cols.warehouseAddress >= 0 ? getCellString(sheet, r, cols.warehouseAddress) : '';
      const trackingId = cols.trackingId >= 0 ? getCellString(sheet, r, cols.trackingId).replace(/^['"]+/, '') : '';
      const deliveryTypeValues = cols.deliveryTypeCols
        .map((cIdx) => getCellString(sheet, r, cIdx))
        .filter((v) => v && v !== '-');
      const providerValues = cols.providerCols
        .map((cIdx) => getCellString(sheet, r, cIdx))
        .filter((v) => v && v !== '-');
      const deliveryOption = (cols.deliveryOption >= 0 ? getCellString(sheet, r, cols.deliveryOption) : '') || deliveryTypeValues[0] || '';
      const shippingProvider = (cols.shippingProvider >= 0 ? getCellString(sheet, r, cols.shippingProvider) : '') || providerValues[0] || '';
      const productName = cols.productName >= 0 ? getCellString(sheet, r, cols.productName) : '';
      const sellerSku = cols.sellerSku >= 0 ? getCellString(sheet, r, cols.sellerSku) : '';
      const rawBrandVal = cols.brandCol >= 0 ? normalizeBrandName(getCellString(sheet, r, cols.brandCol)) : '';
      const qtyVal = cols.quantity >= 0 ? parseInt(getCellString(sheet, r, cols.quantity), 10) || 1 : 1;
      const purchaseChannel = cols.purchaseChannel >= 0 ? getCellString(sheet, r, cols.purchaseChannel) : '';
      const orderChannel = cols.orderChannel >= 0 ? getCellString(sheet, r, cols.orderChannel) : '';
      const tokopediaInvoice = cols.tokopediaInvoice >= 0 ? getCellString(sheet, r, cols.tokopediaInvoice) : '';
      const subChannel = platform === 'tiktok'
        ? classifyTikTokSubChannel(purchaseChannel, tokopediaInvoice, filename)
        : platform.toUpperCase();
      const subChannelLabel = platform === 'tiktok'
        ? formatSubChannelLabel(subChannel)
        : getPageConfig(platform).navLabel;

      if (rawBrandVal && rawBrandVal !== '-') {
        explicitBrands.set(rawBrandVal, (explicitBrands.get(rawBrandVal) || 0) + 1);
      }
      if (productName || sellerSku) {
        productSamples.push(`${productName} ${sellerSku}`);
      }

      if (!ordersMap.has(orderId)) {
        const rtsInfo = buildOrderRtsInfo(platform, isToShip, rtsTs, trackingId, pickupMode, orderStatus);
        const whInfo = classifyWarehouseInfo(warehouseName, warehouseAddress);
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
          warehouseRegion: whInfo.key,
          warehouseLabel: whInfo.label,
          trackingId: trackingId || '',
          deliveryOption: deliveryOption || '-',
          shippingProvider: shippingProvider || '',
          deliveryTypeValues: Array.from(new Set(deliveryTypeValues)),
          providerValues: Array.from(new Set(providerValues)),
          deliveryCategory: classifyDeliveryType(deliveryTypeValues, providerValues, platform),
          purchaseChannel,
          subChannel,
          subChannelLabel,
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
          existing.isToShip = isToShipStatus(orderStatus, existing.platform);
        }
        existing.orderSubstatus ||= orderSubstatus;
        if ((!existing.warehouseName || existing.warehouseName === '-') && warehouseName) {
          const whInfo = classifyWarehouseInfo(warehouseName, warehouseAddress);
          existing.warehouseName = warehouseName;
          existing.warehouseRegion = whInfo.key;
          existing.warehouseLabel = whInfo.label;
        }
        if (existing.deliveryOption === '-' && deliveryOption && deliveryOption !== '-') {
          existing.deliveryOption = deliveryOption;
        }
        existing.shippingProvider ||= shippingProvider;
        for (const v of deliveryTypeValues) {
          if (!existing.deliveryTypeValues.includes(v)) existing.deliveryTypeValues.push(v);
        }
        for (const v of providerValues) {
          if (!existing.providerValues.includes(v)) existing.providerValues.push(v);
        }
        existing.deliveryCategory = classifyDeliveryType(existing.deliveryTypeValues, existing.providerValues, existing.platform);
        if (!existing.purchaseChannel && purchaseChannel) {
          existing.purchaseChannel = purchaseChannel;
          if (existing.platform === 'tiktok') {
            existing.subChannel = classifyTikTokSubChannel(purchaseChannel, tokopediaInvoice, filename);
            existing.subChannelLabel = formatSubChannelLabel(existing.subChannel);
          }
        }
        const rtsInfo = buildOrderRtsInfo(existing.platform, existing.isToShip, existing.rtsTs, existing.trackingId, existing.pickupMode, existing.orderStatus);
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
    // Untuk pesanan COD (Bayar di tempat) tanpa Paid Time, waktu masuk antrean gudang adalah Created Time
    const entryTs = ord.paidTs || ((ord.isToShip || ord.shippedTs || ord.rtsTs) ? ord.createdTs : null);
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

  function getTiktokSnapshot(files, refDateKey = '') {
    const latestByBrand = new Map();
    for (const file of files) {
      const ts = file.exportTs;
      const brandName = normalizeBrandName(file.brand) || DEFAULT_BRAND_NAME;
      if (!ts || (state.brandFilter !== 'ALL' && brandName !== state.brandFilter)) continue;
      const previous = latestByBrand.get(brandName);
      if (!previous || ts.epochMs > previous.epochMs) latestByBrand.set(brandName, ts);
    }
    const candidates = [...latestByBrand.values()];
    if (candidates.length === 0) return undefined;
    // Jika multi-brand memiliki tanggal ekspor berbeda, utamakan file pada tanggal acuan agar slot 8:00/11:00/16:00 tetap terbaca.
    const sameRefDate = refDateKey ? candidates.filter((ts) => ts.dateKey === refDateKey) : [];
    const pool = sameRefDate.length > 0 ? sameRefDate : candidates;
    return pool.sort((a, b) => a.epochMs - b.epochMs)[0];
  }

  function buildTiktokDailyBlocks(orders, refDateKey, cutoffMs, openOrdersList = [], activeWarehouses = []) {
    const dateKey = refDateKey || getTodayWibDateKey();
    const openOrderIdSet = new Set(openOrdersList.map((o) => o.orderId));
    const openCounts = { INSTANT: 0, 'SAME DAY': 0, REGULER: 0 };
    for (const o of openOrdersList) {
      openCounts[o.deliveryCategory] = (openCounts[o.deliveryCategory] || 0) + 1;
    }

    // Pastikan semua pesanan terbuka dari Nomer pesanan ikut terbaca di BACK LOG TIKTOK/SHOPEE
    const mergedMap = new Map();
    for (const o of orders) mergedMap.set(o.orderId, o);
    for (const o of openOrdersList) mergedMap.set(o.orderId, o);

    const validOrders = Array.from(mergedMap.values())
      .sort((a, b) => a.createdTs.epochMs - b.createdTs.epochMs);

    const ordersByDate = new Map();
    for (const order of validOrders) {
      const dayOrders = ordersByDate.get(order.dateKey) ?? [];
      dayOrders.push(order);
      ordersByDate.set(order.dateKey, dayOrders);
    }

    return [0].map((offset) => {
      const blkDateKey = addDays(dateKey, offset);
      const dateShort = formatDateShortId(blkDateKey);
      const isReminder = false;
      const groupLabel = 'Hari Ini';
      const shortGroupLabel = 'Hari Ini';
      const dayOrders = ordersByDate.get(blkDateKey) ?? [];
      const slots = CHECKPOINT_HOURS.map((hour) => {
        const slotMs = checkpointEpochMs(blkDateKey, hour);
        return { label: hour + ':00', slotMs, available: slotMs <= cutoffMs };
      });

      const counts = {
        INSTANT: slots.map((slot) => slot.available ? 0 : null),
        'SAME DAY': slots.map((slot) => slot.available ? 0 : null),
        REGULER: slots.map((slot) => slot.available ? 0 : null)
      };
      const invoiceTrackerRows = [];
      const pendingOrders = openOrdersList;
      const pendingByType = { ...openCounts };
      const pendingByWh = {};
      for (const wh of activeWarehouses) pendingByWh[wh.key] = 0;
      const pendingRts = { done: 0, pending: 0 };
      for (const pOrd of pendingOrders) {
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
        const isOpenNow = openOrderIdSet.has(order.orderId);
        const wasAwaiting = awaiting.some(Boolean);
        const shippedOnThisDay = Boolean(order.shippedTs && order.shippedTs.dateKey === blkDateKey);
        if (!isOpenNow && !wasAwaiting && !(state.includeInterSlotDone && shippedOnThisDay)) continue;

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

        const currentStatus = isOpenNow
          ? 'on process'
          : order.cancelledTs
            ? 'dibatalkan'
            : order.shippedTs
              ? 'done'
              : '-';

        if (isOpenNow || statuses.some((status) => status && status !== '-')) {
          invoiceTrackerRows.push({
            orderId: order.orderId,
            deliveryCategory: order.deliveryCategory,
            createdDisplay: order.createdTs.dateTimeDisplay,
            shippedDisplay: order.shippedTs?.dateTimeDisplay ?? '-',
            statuses,
            currentStatus
          });
        }
      }

      const slotTotals = slots.map((slot, i) =>
        slot.available
          ? (counts.INSTANT[i] || 0) + (counts['SAME DAY'][i] || 0) + (counts.REGULER[i] || 0)
          : null
      );

      return {
        offset,
        dateKey: blkDateKey,
        dateShort,
        dateFullId: formatDateFullId(blkDateKey),
        dateSlash: formatDateSlash(blkDateKey),
        groupLabel,
        shortGroupLabel,
        dateLabel: formatDateFullId(blkDateKey),
        isReminder,
        slots,
        counts,
        slotTotals,
        openCounts,
        openTotal: openOrdersList.length,
        invoiceTrackerRows,
        pendingOrders,
        pendingByType,
        pendingByWh,
        pendingRts,
        pendingCount: openOrdersList.length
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

    // 7 Hari ke Belakang + Hari Acuan: [H-7 .. H-1, H]
    const checkDates = [];
    for (let d = -BACKLOG_DAYS_BACK; d <= 0; d++) {
      checkDates.push(addDays(refDateKey, d));
    }
    const checkDateSet = new Set(checkDates);
    const minDateKey = checkDates[0];

    // Pilih koleksi order sesuai filter brand aktif
    const baseOrdersIter =
      state.brandFilter === 'ALL'
        ? Array.from(allOrders.values())
        : Array.from((byBrand.get(state.brandFilter) || new Map()).values());
    const activeBrandLabel =
      state.brandFilter === 'ALL' ? formatBrandListLabel(brandOrder) : state.brandFilter;

    // Urutkan terbaru ke terlama
    const sortNewestFirst = (a, b) => {
      if (b.createdTs.epochMs !== a.createdTs.epochMs) {
        return b.createdTs.epochMs - a.createdTs.epochMs;
      }
      return b.orderId.localeCompare(a.orderId);
    };

    const nowWibMs = Date.now() + WIB_OFFSET_MS;
    const todayWibKey = new Date(nowWibMs).toISOString().slice(0, 10);
    const todayWibFullId = formatDateFullId(todayWibKey);
    const todayWibSlash = formatDateSlash(todayWibKey);
    const isRefToday = refDateKey === todayWibKey;

    // ==================== REKAP DINAMIS SEMUA GUDANG PER TANGGAL (H-7 s/d H) ====================
    const activeWarehouses = buildActiveWarehouses(Array.from(allOrders.values()));

    function makeEmptyWhMap() {
      const m = {};
      for (const wh of activeWarehouses) m[wh.key] = 0;
      return m;
    }

    function buildBrandSummary(ordersList) {
      const rows = checkDates.map((dk, idx) => {
        const daysAgo = BACKLOG_DAYS_BACK - idx;
        const isCurrentDay = daysAgo === 0;
        return {
          dateKey: dk,
          dateSlash: formatDateSlash(dk),
          roleLabel: isCurrentDay
            ? (isRefToday ? 'Pesanan Hari Ini (H)' : 'Pesanan Hari Acuan (H)')
            : `Backlog (H-${daysAgo})`,
          isBacklog: !isCurrentDay,
          byWh: makeEmptyWhMap(),
          INSTANT: 0,
          'SAME DAY': 0,
          REGULER: 0,
          rtsDone: 0,
          rtsPending: 0,
          total: 0
        };
      });
      const idxByDate = new Map(checkDates.map((dk, i) => [dk, i]));

      for (const ord of ordersList) {
        if (!ord.isToShip) continue;
        const idx = idxByDate.get(ord.dateKey);
        if (idx === undefined) continue;
        const whKey = ord.warehouseRegion || 'JKT';
        rows[idx].byWh[whKey] = (rows[idx].byWh[whKey] || 0) + 1;
        rows[idx][ord.deliveryCategory] += 1;
        if (ord.isRtsReady) rows[idx].rtsDone += 1;
        else rows[idx].rtsPending += 1;
        rows[idx].total += 1;
      }

      const sumRows = (subset) => subset.reduce(
        (acc, r) => {
          for (const wh of activeWarehouses) {
            acc.byWh[wh.key] = (acc.byWh[wh.key] || 0) + (r.byWh[wh.key] || 0);
          }
          acc.INSTANT += r.INSTANT;
          acc['SAME DAY'] += r['SAME DAY'];
          acc.REGULER += r.REGULER;
          acc.rtsDone += r.rtsDone;
          acc.rtsPending += r.rtsPending;
          acc.total += r.total;
          return acc;
        },
        { byWh: makeEmptyWhMap(), INSTANT: 0, 'SAME DAY': 0, REGULER: 0, rtsDone: 0, rtsPending: 0, total: 0 }
      );

      const totals = sumRows(rows);
      const backlogTotals = sumRows(rows.slice(0, BACKLOG_DAYS_BACK));
      const currentDayRow = rows[BACKLOG_DAYS_BACK];

      return { rows, totals, backlogTotals, currentDayRow };
    }

    const tiktokSnapshot = getTiktokSnapshot(state.files, refDateKey);
    const tiktokCutoffMs = tiktokSnapshot ? tiktokSnapshot.epochMs : nowWibMs;
    const cutoffIso = tiktokSnapshot ? new Date(tiktokCutoffMs).toISOString() : '';

    function buildSubsetMetrics(subsetOrders, brandFilterFn) {
      const inWin = [];
      const older = [];
      const future = [];
      for (const ord of subsetOrders) {
        if (!ord.isToShip) continue;
        if (checkDateSet.has(ord.dateKey)) inWin.push(ord);
        else if (ord.dateKey < minDateKey) older.push(ord);
        else if (ord.dateKey > refDateKey) future.push(ord);
      }
      inWin.sort(sortNewestFirst);
      older.sort(sortNewestFirst);

      const openList = state.includeOlderThanH2 ? [...inWin, ...older] : [...inWin];
      const byType = {
        INSTANT: openList.filter((order) => order.deliveryCategory === 'INSTANT'),
        'SAME DAY': openList.filter((order) => order.deliveryCategory === 'SAME DAY'),
        REGULER: openList.filter((order) => order.deliveryCategory === 'REGULER')
      };
      const rts = computeRtsBreakdown(openList);
      const summary = buildBrandSummary(subsetOrders);
      const brandSums = brandOrder.map((brand) => {
        const list = Array.from((byBrand.get(brand) || new Map()).values()).filter(brandFilterFn);
        return { brand, ...buildBrandSummary(list) };
      });
      const winOrders = subsetOrders.filter((ord) =>
        state.includeOlderThanH2 ? ord.dateKey <= refDateKey : checkDateSet.has(ord.dateKey)
      );
      const dailyBlocks = buildTiktokDailyBlocks(
        winOrders,
        refDateKey,
        tiktokCutoffMs,
        openList,
        activeWarehouses
      );
      const invBlocks = activeWarehouses.map((wh) => {
        const whOrders = openList.filter((o) => (o.warehouseRegion || 'JKT') === wh.key);
        const rawNames = Array.from(
          new Set(whOrders.map((o) => o.warehouseName).filter((name) => name && name !== '-'))
        );
        return { key: wh.key, label: wh.label, rawNames, orders: whOrders };
      });
      return {
        toShipInWindow: inWin,
        toShipOlderThanH2: older,
        toShipFuture: future,
        nomerPesananList: openList,
        ordersByType: byType,
        rtsSummary: rts,
        activeSummary: summary,
        brandSummaries: brandSums,
        tiktokDailyBlocks: dailyBlocks,
        invoiceBlocks: invBlocks
      };
    }

    let channelCounts = null;
    let channelDatasets = null;
    const activeChannelFilter = activePage === 'tiktok' ? (state.channelFilter || 'ALL') : 'ALL';

    if (activePage === 'tiktok') {
      const tiktokAll = baseOrdersIter.filter((o) => (o.subChannel || 'TIKTOK') === 'TIKTOK');
      const tokpedAll = baseOrdersIter.filter((o) => o.subChannel === 'TOKPED');
      const tiktokMetrics = buildSubsetMetrics(tiktokAll, (o) => (o.subChannel || 'TIKTOK') === 'TIKTOK');
      const tokpedMetrics = buildSubsetMetrics(tokpedAll, (o) => o.subChannel === 'TOKPED');

      const tiktokDataset = {
        key: 'TIKTOK',
        label: 'TikTok',
        nomerSheetName: 'Nomer pesanan TikTok',
        backlogSheetName: 'BACK LOG TIKTOK',
        invoiceSheetName: 'Invoice TikTok',
        ...tiktokMetrics
      };
      const tokpedDataset = {
        key: 'TOKPED',
        label: 'Tokped',
        nomerSheetName: 'Nomer pesanan Tokped',
        backlogSheetName: 'BACK LOG TOKPED',
        invoiceSheetName: 'Invoice Tokped',
        ...tokpedMetrics
      };

      channelCounts = {
        ALL: tiktokDataset.nomerPesananList.length + tokpedDataset.nomerPesananList.length,
        TIKTOK: tiktokDataset.nomerPesananList.length,
        TOKPED: tokpedDataset.nomerPesananList.length
      };
      if (activeChannelFilter === 'TIKTOK') {
        channelDatasets = [tiktokDataset];
      } else if (activeChannelFilter === 'TOKPED') {
        channelDatasets = [tokpedDataset];
      } else {
        channelDatasets = [tiktokDataset, tokpedDataset];
      }
    }

    const activeOrdersIter =
      activeChannelFilter === 'TIKTOK'
        ? baseOrdersIter.filter((o) => (o.subChannel || 'TIKTOK') === 'TIKTOK')
        : activeChannelFilter === 'TOKPED'
          ? baseOrdersIter.filter((o) => o.subChannel === 'TOKPED')
          : baseOrdersIter;

    const mainFilterFn =
      activeChannelFilter === 'TIKTOK'
        ? (o) => (o.subChannel || 'TIKTOK') === 'TIKTOK'
        : activeChannelFilter === 'TOKPED'
          ? (o) => o.subChannel === 'TOKPED'
          : () => true;

    const mainMetrics = buildSubsetMetrics(activeOrdersIter, mainFilterFn);
    const {
      toShipInWindow,
      toShipOlderThanH2,
      nomerPesananList,
      ordersByType,
      rtsSummary,
      activeSummary,
      brandSummaries,
      tiktokDailyBlocks,
      invoiceBlocks
    } = mainMetrics;

    const warehouseNames = Array.from(
      new Set(
        (nomerPesananList.length > 0 ? nomerPesananList : activeOrdersIter)
          .map((o) => o.warehouseName)
          .filter((name) => name && name !== '-')
      )
    );

    state.computed = {
      platform: activePage,
      channelFilter: activeChannelFilter,
      channelCounts,
      channelDatasets,
      refDateKey,
      refDateFullId: formatDateFullId(refDateKey),
      refDateSlash: formatDateSlash(refDateKey),
      todayWibKey,
      todayWibFullId,
      todayWibSlash,
      isRefToday,
      checkDates,
      periodLabel: `${formatDateSlash(checkDates[0])} s/d ${formatDateSlash(checkDates[BACKLOG_DAYS_BACK])} (H-${BACKLOG_DAYS_BACK} s/d H)`,
      latestExportLabel: latestExportTs ? latestExportTs.dateTimeDisplay : '-',
      activeBrandLabel,
      activeWarehouses,
      invoiceBlocks,
      warehouseSummaryLabel: warehouseNames.length > 0
        ? (warehouseNames.length <= 5 ? warehouseNames.join(' · ') : `${warehouseNames.slice(0, 5).join(' · ')} (+${warehouseNames.length - 5})`)
        : 'Semua gudang terdeteksi otomatis',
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

  function getSideBySideChannels(data) {
    if (data.platform === 'tiktok' && Array.isArray(data.channelDatasets) && data.channelDatasets.length > 0) {
      return data.channelDatasets;
    }
    return null;
  }

  function getBacklogSheetNameForData(data) {
    const cfg = getPageConfig(data.platform);
    if (data.platform === 'tiktok') {
      if (data.channelFilter === 'TIKTOK') return 'BACK LOG TIKTOK';
      if (data.channelFilter === 'TOKPED') return 'BACK LOG TOKPED';
      return 'BACK LOG TIKTOK & TOKPED';
    }
    return cfg.backlogSheetName;
  }

  function buildSheetNomerPesanan(wb, data, opts = {}) {
    const cfg = getPageConfig(data.platform);
    const ws = wb.addWorksheet(opts.sheetName || 'Nomer pesanan');
    ws.views = [{ state: 'frozen', ySplit: 2 }];

    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const blocks = channelSets
      ? channelSets.map((ch) => ({
          key: ch.key,
          label: ch.label,
          bannerFill: ch.key === 'TOKPED' ? 'FFDCE6F2' : 'FFD9EAD3',
          nomerPesananList: ch.nomerPesananList || [],
          ordersByType: ch.ordersByType,
          rtsSummary: ch.rtsSummary
        }))
      : [{
          key: 'SINGLE',
          label: opts.channelLabel || cfg.masterChannelPrefix(data.activeBrandLabel),
          bannerFill: 'FFD9EAD3',
          nomerPesananList: data.nomerPesananList || [],
          ordersByType: data.ordersByType,
          rtsSummary: data.rtsSummary
        }];

    function writeHeader(cell, text, color) {
      cell.value = text;
      cell.font = { name: 'Calibri', size: 10, bold: true };
      cell.fill = fillSolid(color);
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }

    function writeGroupBanner(startCol, endCol, text, color) {
      ws.mergeCells(1, startCol, 1, endCol);
      writeHeader(ws.getCell(1, startCol), text, color);
      for (let c = startCol; c <= endCol; c++) {
        ws.getCell(1, c).border = THIN_BORDER;
        ws.getCell(1, c).fill = fillSolid(color);
      }
    }

    function writeHeaders(headers, color) {
      headers.forEach(({ colIdx, text }) => writeHeader(ws.getCell(2, colIdx), text, color));
    }

    function writeCategoryOrders(orders, headers, label) {
      if (orders.length === 0) {
        ws.mergeCells(3, headers[0].colIdx, 3, headers[5].colIdx);
        const emptyCell = ws.getCell(3, headers[0].colIdx);
        emptyCell.value = `Tidak ada pesanan ${label} yang belum dikirim.`;
        emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF666666' } };
        emptyCell.alignment = { horizontal: 'center' };
        headers.forEach(({ colIdx }) => (ws.getCell(3, colIdx).border = THIN_BORDER));
        return;
      }
      orders.forEach((order, index) => {
        const row = index + 3;
        const values = [String(order.orderId), String(order.trackingId || ''), order.warehouseName, order.dateSlash];
        values.forEach((value, idx) => {
          const cell = ws.getCell(row, headers[idx].colIdx);
          cell.value = value;
          cell.border = THIN_BORDER;
          if (idx === 0 || idx === 1 || idx === 3) cell.numFmt = '@';
          if (idx === 3) cell.alignment = { horizontal: 'center' };
        });
        writeExcelRtsCells(
          ws,
          `${colIndexToLetter(headers[4].colIdx)}${row}`,
          `${colIndexToLetter(headers[5].colIdx)}${row}`,
          order
        );
      });
    }

    const rtsColWidth = data.platform === 'shopee' ? 28 : 21;
    const blockColWidths = [
      { width: 24 }, // +0 Invoice
      { width: 26 }, // +1 Resi
      { width: 22 }, // +2 Warehouse
      { width: 16 }, // +3 Tipe
      { width: 13 }, // +4 Date
      { width: rtsColWidth }, // +5 RTS Time / Atur Kirim
      { width: 13 }, // +6 Status RTS
      { width: 3 },  // +7 spacer
      { width: 24 }, // +8 Instant ID
      { width: 26 }, // +9 Resi
      { width: 22 }, // +10 Warehouse
      { width: 13 }, // +11 Date
      { width: rtsColWidth }, // +12 RTS Time (Instant)
      { width: 13 }, // +13 Status RTS
      { width: 3 },  // +14 spacer
      { width: 24 }, // +15 Same Day ID
      { width: 26 }, // +16 Resi
      { width: 22 }, // +17 Warehouse
      { width: 13 }, // +18 Date
      { width: rtsColWidth }, // +19 RTS Time (Same Day)
      { width: 13 }, // +20 Status RTS
      { width: 3 },  // +21 spacer
      { width: 24 }, // +22 Reguler ID
      { width: 26 }, // +23 Resi
      { width: 22 }, // +24 Warehouse
      { width: 13 }, // +25 Date
      { width: rtsColWidth }, // +26 RTS Time (Reguler)
      { width: 13 }  // +27 Status RTS
    ];
    const BLOCK_STRIDE = blockColWidths.length; // 28 cols per channel block
    const CHANNEL_GAP = 2; // 2 kolom kosong pemisah TikTok & Tokped
    const allColWidths = [{ width: 4 }]; // Col A

    blocks.forEach((blk, bIdx) => {
      if (bIdx > 0) {
        allColWidths.push({ width: 4 }, { width: 4 });
      }
      allColWidths.push(...blockColWidths);

      const baseCol = 2 + bIdx * (BLOCK_STRIDE + CHANNEL_GAP);
      const rtsAll = blk.rtsSummary;
      const rtsInst = rtsAll.byType.INSTANT;
      const rtsSd = rtsAll.byType['SAME DAY'];
      const rtsReg = rtsAll.byType.REGULER;
      const chPrefix = isSideBySide ? `${blk.label} · ` : '';

      const masterTitle = `${blk.label} (${rtsAll.total})`;
      const instantTitle = `${chPrefix}Instant (${rtsInst.total})`;
      const sameDayTitle = `${chPrefix}Same Day (${rtsSd.total})`;
      const regulerTitle = `${chPrefix}Reguler (${rtsReg.total})`;

      const masterHeaders = [
        { colIdx: baseCol + 0, text: 'Invoice' },
        { colIdx: baseCol + 1, text: 'Resi' },
        { colIdx: baseCol + 2, text: 'Warehouse' },
        { colIdx: baseCol + 3, text: 'Tipe Pengiriman' },
        { colIdx: baseCol + 4, text: 'Date' },
        { colIdx: baseCol + 5, text: cfg.rtsColumnLabel },
        { colIdx: baseCol + 6, text: 'Status RTS' }
      ];
      const instantHeaders = [
        { colIdx: baseCol + 8, text: 'Instant ID' },
        { colIdx: baseCol + 9, text: 'Resi' },
        { colIdx: baseCol + 10, text: 'Warehouse' },
        { colIdx: baseCol + 11, text: 'Date' },
        { colIdx: baseCol + 12, text: `${cfg.rtsColumnLabel} (Instant)` },
        { colIdx: baseCol + 13, text: 'Status RTS' }
      ];
      const sameDayHeaders = [
        { colIdx: baseCol + 15, text: 'Same Day ID' },
        { colIdx: baseCol + 16, text: 'Resi' },
        { colIdx: baseCol + 17, text: 'Warehouse' },
        { colIdx: baseCol + 18, text: 'Date' },
        { colIdx: baseCol + 19, text: `${cfg.rtsColumnLabel} (Same Day)` },
        { colIdx: baseCol + 20, text: 'Status RTS' }
      ];
      const regulerHeaders = [
        { colIdx: baseCol + 22, text: 'Reguler ID' },
        { colIdx: baseCol + 23, text: 'Resi' },
        { colIdx: baseCol + 24, text: 'Warehouse' },
        { colIdx: baseCol + 25, text: 'Date' },
        { colIdx: baseCol + 26, text: `${cfg.rtsColumnLabel} (Reguler)` },
        { colIdx: baseCol + 27, text: 'Status RTS' }
      ];

      writeGroupBanner(baseCol + 0, baseCol + 6, masterTitle, blk.bannerFill);
      writeGroupBanner(baseCol + 8, baseCol + 13, instantTitle, 'FFD0E0E3');
      writeGroupBanner(baseCol + 15, baseCol + 20, sameDayTitle, 'FFFFF2CC');
      writeGroupBanner(baseCol + 22, baseCol + 27, regulerTitle, 'FFEAECEF');

      writeHeaders(masterHeaders, blk.bannerFill);
      writeHeaders(instantHeaders, 'FFD0E0E3');
      writeHeaders(sameDayHeaders, 'FFFFF2CC');
      writeHeaders(regulerHeaders, 'FFEAECEF');

      if (blk.nomerPesananList.length === 0) {
        ws.mergeCells(3, baseCol + 0, 3, baseCol + 6);
        const emptyCell = ws.getCell(3, baseCol + 0);
        emptyCell.value = `Tidak ada pesanan "${cfg.openStatusLabel}" pada rentang tanggal ini.`;
        emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF666666' } };
        emptyCell.alignment = { horizontal: 'center' };
        for (let c = baseCol; c <= baseCol + 6; c++) ws.getCell(3, c).border = THIN_BORDER;
      } else {
        blk.nomerPesananList.forEach((ord, idx) => {
          const r = idx + 3;
          const cInv = ws.getCell(r, baseCol + 0);
          cInv.value = String(ord.orderId);
          cInv.numFmt = '@';
          cInv.border = THIN_BORDER;

          const cResi = ws.getCell(r, baseCol + 1);
          cResi.value = String(ord.trackingId || '');
          cResi.numFmt = '@';
          cResi.border = THIN_BORDER;

          const cWh = ws.getCell(r, baseCol + 2);
          cWh.value = ord.warehouseName;
          cWh.border = THIN_BORDER;

          const cType = ws.getCell(r, baseCol + 3);
          cType.value = ord.deliveryCategory;
          cType.border = THIN_BORDER;
          cType.alignment = { horizontal: 'center' };
          if (ord.deliveryCategory === 'INSTANT') cType.fill = fillSolid('FFD0E0E3');
          else if (ord.deliveryCategory === 'SAME DAY') cType.fill = fillSolid('FFFFF2CC');

          const cDt = ws.getCell(r, baseCol + 4);
          cDt.value = ord.dateSlash;
          cDt.numFmt = '@';
          cDt.border = THIN_BORDER;
          cDt.alignment = { horizontal: 'center' };

          writeExcelRtsCells(
            ws,
            `${colIndexToLetter(baseCol + 5)}${r}`,
            `${colIndexToLetter(baseCol + 6)}${r}`,
            ord
          );
        });
      }

      writeCategoryOrders(blk.ordersByType.INSTANT, instantHeaders, 'Instant');
      writeCategoryOrders(blk.ordersByType['SAME DAY'], sameDayHeaders, 'Same Day');
      writeCategoryOrders(blk.ordersByType.REGULER, regulerHeaders, 'Reguler');
    });

    // Blok Total Gabungan TikTok & Tokped di sebelah kanan (BJ..BO)
    if (isSideBySide) {
      const totalBaseCol = 2 + blocks.length * (BLOCK_STRIDE + CHANNEL_GAP);
      allColWidths.push({ width: 4 }, { width: 4 });
      allColWidths.push(
        { width: 18 }, // Tipe Pengiriman
        { width: 12 }, // TikTok
        { width: 12 }, // Tokped
        { width: 12 }, // Total
        { width: 13 }, // Sudah RTS
        { width: 13 }  // Belum RTS
      );

      const tikBlk = blocks[0];
      const tokBlk = blocks[1];
      const combinedTotal = tikBlk.rtsSummary.total + tokBlk.rtsSummary.total;
      const tikTypeCol = colIndexToLetter(2 + 3); // E
      const tikRtsCol = colIndexToLetter(2 + 6);  // H
      const tikLastRow = 2 + tikBlk.nomerPesananList.length;
      const tokBase = 2 + (BLOCK_STRIDE + CHANNEL_GAP);
      const tokTypeCol = colIndexToLetter(tokBase + 3); // AI
      const tokRtsCol = colIndexToLetter(tokBase + 6);  // AL
      const tokLastRow = 2 + tokBlk.nomerPesananList.length;

      writeGroupBanner(totalBaseCol, totalBaseCol + 5, `Total TikTok & Tokped (${combinedTotal})`, 'FFFFE599');
      const totalHeaders = [
        { colIdx: totalBaseCol + 0, text: 'Tipe Pengiriman', fill: 'FFE2EFDA' },
        { colIdx: totalBaseCol + 1, text: tikBlk.label, fill: 'FFD9EAD3' },
        { colIdx: totalBaseCol + 2, text: tokBlk.label, fill: 'FFDCE6F2' },
        { colIdx: totalBaseCol + 3, text: 'Total', fill: 'FFFFE599' },
        { colIdx: totalBaseCol + 4, text: 'Sudah RTS', fill: 'FFE2EFDA' },
        { colIdx: totalBaseCol + 5, text: 'Belum RTS', fill: 'FFFFF2CC' }
      ];
      totalHeaders.forEach(({ colIdx, text, fill }) => writeHeader(ws.getCell(2, colIdx), text, fill));

      const types = ['INSTANT', 'SAME DAY', 'REGULER'];
      const typeFills = { INSTANT: 'FFD0E0E3', 'SAME DAY': 'FFFFF2CC', REGULER: 'FFEFEFEF' };
      const tikColLtr = colIndexToLetter(totalBaseCol + 1);
      const tokColLtr = colIndexToLetter(totalBaseCol + 2);

      const makeRtsStatusFormula = (tp, rtsLabel) => {
        const parts = [];
        if (tikLastRow >= 3) parts.push(`COUNTIFS($${tikTypeCol}$3:$${tikTypeCol}$${tikLastRow},"${tp}",$${tikRtsCol}$3:$${tikRtsCol}$${tikLastRow},"${rtsLabel}")`);
        if (tokLastRow >= 3) parts.push(`COUNTIFS($${tokTypeCol}$3:$${tokTypeCol}$${tokLastRow},"${tp}",$${tokRtsCol}$3:$${tokRtsCol}$${tokLastRow},"${rtsLabel}")`);
        return parts.length > 0 ? parts.join('+') : null;
      };

      types.forEach((tp, idx) => {
        const r = 3 + idx;
        const tikStat = tikBlk.rtsSummary.byType[tp];
        const tokStat = tokBlk.rtsSummary.byType[tp];
        const sumTot = tikStat.total + tokStat.total;
        const sumDone = tikStat.rtsDone + tokStat.rtsDone;
        const sumPend = tikStat.rtsPending + tokStat.rtsPending;

        const cLbl = ws.getCell(r, totalBaseCol + 0);
        cLbl.value = tp;
        cLbl.font = { name: 'Calibri', size: 10, bold: true };
        cLbl.fill = fillSolid(typeFills[tp]);
        cLbl.border = THIN_BORDER;

        const cTik = ws.getCell(r, totalBaseCol + 1);
        cTik.value = tikLastRow >= 3
          ? { formula: `COUNTIF($${tikTypeCol}$3:$${tikTypeCol}$${tikLastRow},"${tp}")`, result: tikStat.total }
          : 0;
        cTik.numFmt = '#,##0';
        cTik.alignment = { horizontal: 'center', vertical: 'middle' };
        cTik.border = THIN_BORDER;

        const cTok = ws.getCell(r, totalBaseCol + 2);
        cTok.value = tokLastRow >= 3
          ? { formula: `COUNTIF($${tokTypeCol}$3:$${tokTypeCol}$${tokLastRow},"${tp}")`, result: tokStat.total }
          : 0;
        cTok.numFmt = '#,##0';
        cTok.alignment = { horizontal: 'center', vertical: 'middle' };
        cTok.border = THIN_BORDER;

        const cSum = ws.getCell(r, totalBaseCol + 3);
        cSum.value = { formula: `${tikColLtr}${r}+${tokColLtr}${r}`, result: sumTot };
        cSum.numFmt = '#,##0';
        cSum.font = { name: 'Calibri', size: 10, bold: true };
        cSum.fill = fillSolid('FFFFF9E6');
        cSum.alignment = { horizontal: 'center', vertical: 'middle' };
        cSum.border = THIN_BORDER;

        const doneExpr = makeRtsStatusFormula(tp, 'Sudah RTS');
        const cDone = ws.getCell(r, totalBaseCol + 4);
        cDone.value = doneExpr ? { formula: doneExpr, result: sumDone } : 0;
        cDone.numFmt = '#,##0';
        cDone.alignment = { horizontal: 'center', vertical: 'middle' };
        cDone.border = THIN_BORDER;

        const pendExpr = makeRtsStatusFormula(tp, 'Belum RTS');
        const cPend = ws.getCell(r, totalBaseCol + 5);
        cPend.value = pendExpr ? { formula: pendExpr, result: sumPend } : 0;
        cPend.numFmt = '#,##0';
        cPend.alignment = { horizontal: 'center', vertical: 'middle' };
        cPend.border = THIN_BORDER;
      });

      const totRow = 6;
      const totLbl = ws.getCell(totRow, totalBaseCol + 0);
      totLbl.value = 'Total';
      totLbl.font = { name: 'Calibri', size: 10, bold: true };
      totLbl.fill = fillSolid('FFEFEFEF');
      totLbl.border = THIN_BORDER;

      const grandVals = [
        tikBlk.rtsSummary.total,
        tokBlk.rtsSummary.total,
        combinedTotal,
        tikBlk.rtsSummary.rtsDone + tokBlk.rtsSummary.rtsDone,
        tikBlk.rtsSummary.rtsPending + tokBlk.rtsSummary.rtsPending
      ];
      grandVals.forEach((val, idx) => {
        const colIdx = totalBaseCol + 1 + idx;
        const colLtr = colIndexToLetter(colIdx);
        const c = ws.getCell(totRow, colIdx);
        c.value = { formula: `SUM(${colLtr}3:${colLtr}5)`, result: val };
        c.numFmt = '#,##0';
        c.font = { name: 'Calibri', size: 10, bold: true };
        c.fill = fillSolid(idx === 2 ? 'FFE2EFDA' : 'FFEFEFEF');
        c.alignment = { horizontal: 'center', vertical: 'middle' };
        c.border = THIN_BORDER;
      });
    }

    ws.getRow(1).height = 24;
    ws.getRow(2).height = 22;
    ws.columns = allColWidths;
  }

  function buildSheetBacklogTiktok(wb, data, opts = {}) {
    const cfg = getPageConfig(data.platform);
    const ws = wb.addWorksheet(opts.sheetName || getBacklogSheetNameForData(data));
    const types = ['INSTANT', 'SAME DAY', 'REGULER'];
    const typeFill = { INSTANT: 'FFD0E0E3', 'SAME DAY': 'FFFFF2CC', REGULER: 'FFEFEFEF' };
    const statusFill = { 'on process': 'FFFFF2CC', done: 'FFD9EAD3', dibatalkan: 'FFF4CCCC' };

    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const sides = channelSets
      ? channelSets.map((ch) => ({
          key: ch.key,
          label: ch.label,
          headerFill: ch.key === 'TOKPED' ? 'FFDCE6F2' : 'FFD9EAD3',
          todayBlock: ch.tiktokDailyBlocks[0],
          openOrders: ch.nomerPesananList || []
        }))
      : [{
          key: 'SINGLE',
          label: '',
          headerFill: 'FFD9EAD3',
          todayBlock: data.tiktokDailyBlocks[0],
          openOrders: data.nomerPesananList || []
        }];

    const BLOCK_STRIDE = 9; // 9 kolom per channel (B..J / M..U)
    const CHANNEL_GAP = 2;  // 2 kolom pemisah (K..L)
    const sideBaseCols = sides.map((_, idx) => 2 + idx * (BLOCK_STRIDE + CHANNEL_GAP));

    const writeSectionLabel = (row, baseCol, endCol, value, fill, labelOpts = {}) => {
      ws.mergeCells(row, baseCol, row, endCol);
      const cell = ws.getCell(row, baseCol);
      cell.value = value;
      cell.font = {
        name: 'Arial',
        size: labelOpts.size || 10,
        bold: labelOpts.bold !== undefined ? labelOpts.bold : Boolean(fill),
        italic: labelOpts.italic !== undefined ? labelOpts.italic : !fill
      };
      cell.alignment = { horizontal: labelOpts.align || 'left', vertical: 'middle', wrapText: true };
      for (let c = baseCol; c <= endCol; c++) {
        ws.getCell(row, c).border = THIN_BORDER;
        if (fill) ws.getCell(row, c).fill = fillSolid(fill);
      }
    };

    const writeDetailRow = (r, baseCol, values, { header = false, invoice = false } = {}) => {
      values.forEach((value, index) => {
        const cell = ws.getCell(r, baseCol + index);
        const color = header ? 'FFEFEFEF' : invoice && index > 0 ? statusFill[value] : null;
        cell.value = value;
        cell.font = { name: 'Arial', size: 10, bold: header || (!invoice && index === 0) || Boolean(color) };
        cell.border = THIN_BORDER;
        if (index > 0) cell.alignment = { horizontal: 'center', vertical: 'middle' };
        if (invoice && index === 0) cell.numFmt = '@';
        if (color) cell.fill = fillSolid(color);
      });
    };

    const makeStatusColumns = (baseCol) => [
      [baseCol + 0, baseCol + 0, 'Tanggal'],
      [baseCol + 1, baseCol + 2, 'Invoice'],
      [baseCol + 3, baseCol + 4, 'Gudang'],
      [baseCol + 5, baseCol + 5, 'Tipe'],
      [baseCol + 6, baseCol + 6, cfg.rtsColumnLabel],
      [baseCol + 7, baseCol + 7, 'Status RTS'],
      [baseCol + 8, baseCol + 8, 'Status / Substatus']
    ];

    const writeStatusRow = (r, statusColumns, values, isHeader, orderObj) => {
      const rtsTimestamp = orderObj?.rtsTs || null;
      const isReady = Boolean(orderObj?.isRtsReady || rtsTimestamp);
      const rtsLabel = orderObj?.rtsDisplayLabel || (rtsTimestamp ? rtsTimestamp.dateTimeDisplay : 'Belum RTS');
      statusColumns.forEach(([first, last], i) => {
        if (first !== last) ws.mergeCells(r, first, r, last);
        const cell = ws.getCell(r, first);
        if (!isHeader && i === 4) {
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
        } else if (!isHeader && i === 5) {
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
            if (i === 0 || i === 3) cell.alignment = { horizontal: 'center', vertical: 'middle' };
            if (i === 1) cell.numFmt = '@';
          }
        }
        for (let c = first; c <= last; c++) {
          ws.getCell(r, c).border = THIN_BORDER;
        }
      });
    };

    // ==================== 1. TABEL CHECKPOINT TANGGAL SEKARANG (SEBELAH-SEBELAHAN) ====================
    const topStartRow = 2;
    const pendingRow = topStartRow + 5;

    sides.forEach((side, sIdx) => {
      const baseCol = sideBaseCols[sIdx];
      const todayBlock = side.todayBlock;
      const openOrders = side.openOrders;
      const startCol = baseCol + 1; // C..F atau N..Q
      const exportCol = startCol + todayBlock.slots.length;
      const dateBannerText = side.label
        ? `${side.label.toUpperCase()} · ${todayBlock.dateLabel}`
        : todayBlock.dateLabel;

      ws.mergeCells(topStartRow, baseCol, topStartRow + 1, baseCol);
      const hdrType = ws.getCell(topStartRow, baseCol);
      hdrType.value = 'TYPE PENGIRIMAN';
      hdrType.font = { name: 'Arial', size: 10, bold: true };
      hdrType.fill = fillSolid(side.headerFill);
      hdrType.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell(topStartRow, baseCol).border = THIN_BORDER;
      ws.getCell(topStartRow + 1, baseCol).border = THIN_BORDER;

      types.forEach((t, i) => {
        const cell = ws.getCell(topStartRow + 2 + i, baseCol);
        cell.value = t;
        cell.font = { name: 'Arial', size: 10, bold: true };
        cell.border = THIN_BORDER;
      });

      ws.mergeCells(topStartRow, startCol, topStartRow, exportCol);
      const dCell = ws.getCell(topStartRow, startCol);
      dCell.value = dateBannerText;
      dCell.font = { name: 'Arial', size: 10, bold: true };
      dCell.fill = fillSolid(side.headerFill);
      dCell.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = startCol; c <= exportCol; c++) {
        ws.getCell(topStartRow, c).border = THIN_BORDER;
      }

      todayBlock.slots.forEach((slot, slotIdx) => {
        const col = startCol + slotIdx;
        const tCell = ws.getCell(topStartRow + 1, col);
        tCell.value = slot.label;
        tCell.font = { name: 'Arial', size: 10, bold: true };
        tCell.fill = fillSolid('FFEFEFEF');
        tCell.alignment = { horizontal: 'center', vertical: 'middle' };
        tCell.border = THIN_BORDER;

        types.forEach((tp, tIdx) => {
          const vCell = ws.getCell(topStartRow + 2 + tIdx, col);
          vCell.value = todayBlock.counts[tp][slotIdx];
          vCell.font = { name: 'Arial', size: 10 };
          vCell.alignment = { horizontal: 'center', vertical: 'middle' };
          vCell.border = THIN_BORDER;
        });
      });

      const expHdr = ws.getCell(topStartRow + 1, exportCol);
      expHdr.value = 'Saat Ekspor';
      expHdr.font = { name: 'Arial', size: 10, bold: true };
      expHdr.fill = fillSolid('FFFFF2CC');
      expHdr.alignment = { horizontal: 'center', vertical: 'middle' };
      expHdr.border = THIN_BORDER;

      types.forEach((tp, tIdx) => {
        const vCell = ws.getCell(topStartRow + 2 + tIdx, exportCol);
        vCell.value = todayBlock.openCounts[tp] || 0;
        vCell.font = { name: 'Arial', size: 10, bold: true };
        vCell.fill = fillSolid('FFFFF9E6');
        vCell.alignment = { horizontal: 'center', vertical: 'middle' };
        vCell.border = THIN_BORDER;
      });

      const totLabelCell = ws.getCell(pendingRow, baseCol);
      totLabelCell.value = 'Total';
      totLabelCell.font = { name: 'Arial', size: 10, bold: true };
      totLabelCell.fill = fillSolid('FFEFEFEF');
      totLabelCell.border = THIN_BORDER;

      todayBlock.slots.forEach((slot, slotIdx) => {
        const col = startCol + slotIdx;
        const colLtr = colIndexToLetter(col);
        const cell = ws.getCell(pendingRow, col);
        if (slot.available) {
          cell.value = { formula: `SUM(${colLtr}${topStartRow + 2}:${colLtr}${topStartRow + 4})`, result: todayBlock.slotTotals[slotIdx] };
        } else {
          cell.value = null;
        }
        cell.font = { name: 'Arial', size: 10, bold: true };
        cell.fill = fillSolid('FFEFEFEF');
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = THIN_BORDER;
      });

      const expColLtr = colIndexToLetter(exportCol);
      const pendingCell = ws.getCell(pendingRow, exportCol);
      pendingCell.value = { formula: `SUM(${expColLtr}${topStartRow + 2}:${expColLtr}${topStartRow + 4})`, result: openOrders.length };
      pendingCell.font = { name: 'Arial', size: 10, bold: true };
      pendingCell.fill = fillSolid('FFE2EFDA');
      pendingCell.alignment = { horizontal: 'center', vertical: 'middle' };
      pendingCell.border = THIN_BORDER;
    });

    // Tabel Checkpoint Total Gabungan (TikTok + Tokped) di sebelah kanan (X..AB)
    if (isSideBySide) {
      const totalBaseCol = 2 + sides.length * (BLOCK_STRIDE + CHANNEL_GAP); // X (24)
      const combinedBlock = data.tiktokDailyBlocks[0];
      const startCol = totalBaseCol + 1; // Y..AB
      const exportCol = startCol + combinedBlock.slots.length; // AB (28)

      ws.mergeCells(topStartRow, totalBaseCol, topStartRow + 1, totalBaseCol);
      const hdrType = ws.getCell(topStartRow, totalBaseCol);
      hdrType.value = 'TYPE PENGIRIMAN';
      hdrType.font = { name: 'Arial', size: 10, bold: true };
      hdrType.fill = fillSolid('FFFFE599');
      hdrType.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell(topStartRow, totalBaseCol).border = THIN_BORDER;
      ws.getCell(topStartRow + 1, totalBaseCol).border = THIN_BORDER;

      types.forEach((t, i) => {
        const cell = ws.getCell(topStartRow + 2 + i, totalBaseCol);
        cell.value = t;
        cell.font = { name: 'Arial', size: 10, bold: true };
        cell.border = THIN_BORDER;
      });

      ws.mergeCells(topStartRow, startCol, topStartRow, exportCol);
      const dCell = ws.getCell(topStartRow, startCol);
      dCell.value = `TOTAL · ${combinedBlock.dateLabel}`;
      dCell.font = { name: 'Arial', size: 10, bold: true };
      dCell.fill = fillSolid('FFFFE599');
      dCell.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = startCol; c <= exportCol; c++) {
        ws.getCell(topStartRow, c).border = THIN_BORDER;
      }

      combinedBlock.slots.forEach((slot, slotIdx) => {
        const col = startCol + slotIdx;
        const tCell = ws.getCell(topStartRow + 1, col);
        tCell.value = slot.label;
        tCell.font = { name: 'Arial', size: 10, bold: true };
        tCell.fill = fillSolid('FFEFEFEF');
        tCell.alignment = { horizontal: 'center', vertical: 'middle' };
        tCell.border = THIN_BORDER;

        types.forEach((tp, tIdx) => {
          const r = topStartRow + 2 + tIdx;
          const vCell = ws.getCell(r, col);
          if (slot.available) {
            const expr = sideBaseCols.map((sb) => `${colIndexToLetter(sb + 1 + slotIdx)}${r}`).join('+');
            const sumVal = sides.reduce((acc, s) => acc + (s.todayBlock.counts[tp][slotIdx] || 0), 0);
            vCell.value = { formula: expr, result: sumVal };
          } else {
            vCell.value = null;
          }
          vCell.font = { name: 'Arial', size: 10, bold: true };
          vCell.alignment = { horizontal: 'center', vertical: 'middle' };
          vCell.border = THIN_BORDER;
        });
      });

      const expHdr = ws.getCell(topStartRow + 1, exportCol);
      expHdr.value = 'Saat Ekspor';
      expHdr.font = { name: 'Arial', size: 10, bold: true };
      expHdr.fill = fillSolid('FFFFF2CC');
      expHdr.alignment = { horizontal: 'center', vertical: 'middle' };
      expHdr.border = THIN_BORDER;

      types.forEach((tp, tIdx) => {
        const r = topStartRow + 2 + tIdx;
        const expr = sideBaseCols.map((sb) => `${colIndexToLetter(sb + 1 + combinedBlock.slots.length)}${r}`).join('+');
        const sumOpen = sides.reduce((acc, s) => acc + (s.todayBlock.openCounts[tp] || 0), 0);
        const vCell = ws.getCell(r, exportCol);
        vCell.value = { formula: expr, result: sumOpen };
        vCell.font = { name: 'Arial', size: 10, bold: true };
        vCell.fill = fillSolid('FFFFF9E6');
        vCell.alignment = { horizontal: 'center', vertical: 'middle' };
        vCell.border = THIN_BORDER;
      });

      const totLabelCell = ws.getCell(pendingRow, totalBaseCol);
      totLabelCell.value = 'Total';
      totLabelCell.font = { name: 'Arial', size: 10, bold: true };
      totLabelCell.fill = fillSolid('FFEFEFEF');
      totLabelCell.border = THIN_BORDER;

      combinedBlock.slots.forEach((slot, slotIdx) => {
        const col = startCol + slotIdx;
        const colLtr = colIndexToLetter(col);
        const cell = ws.getCell(pendingRow, col);
        if (slot.available) {
          const sumSlot = sides.reduce((acc, s) => acc + (s.todayBlock.slotTotals[slotIdx] || 0), 0);
          cell.value = { formula: `SUM(${colLtr}${topStartRow + 2}:${colLtr}${topStartRow + 4})`, result: sumSlot };
        } else {
          cell.value = null;
        }
        cell.font = { name: 'Arial', size: 10, bold: true };
        cell.fill = fillSolid('FFEFEFEF');
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = THIN_BORDER;
      });

      const expColLtr = colIndexToLetter(exportCol);
      const totalOpenAll = sides.reduce((acc, s) => acc + s.openOrders.length, 0);
      const pendingCell = ws.getCell(pendingRow, exportCol);
      pendingCell.value = { formula: `SUM(${expColLtr}${topStartRow + 2}:${expColLtr}${topStartRow + 4})`, result: totalOpenAll };
      pendingCell.font = { name: 'Arial', size: 10, bold: true };
      pendingCell.fill = fillSolid('FFE2EFDA');
      pendingCell.alignment = { horizontal: 'center', vertical: 'middle' };
      pendingCell.border = THIN_BORDER;
    }

    // ==================== 2. TRACKER INSTANT & SAME DAY (SEJAJAR KIRI-KANAN) ====================
    let sectionStartRow = pendingRow + 2;
    for (const type of types.slice(0, 2)) {
      let maxNextRow = sectionStartRow;
      sides.forEach((side, sIdx) => {
        const baseCol = sideBaseCols[sIdx];
        const todayBlock = side.todayBlock;
        const exportCol = baseCol + 1 + todayBlock.slots.length;
        const slotLabels = [...todayBlock.slots.map((slot) => slot.label), 'Saat Ekspor'];
        const trackerRows = todayBlock.invoiceTrackerRows.filter((tracker) => tracker.deliveryCategory === type);
        const prefix = isSideBySide ? `${side.label.toUpperCase()} · ` : '';

        let r = sectionStartRow;
        writeSectionLabel(r++, baseCol, exportCol, `${prefix}${type} (${trackerRows.length})`, typeFill[type]);
        writeDetailRow(r++, baseCol, ['Invoice', ...slotLabels], { header: true });
        if (trackerRows.length === 0) {
          writeSectionLabel(r++, baseCol, exportCol, 'Tidak ada invoice yang tercatat.');
        } else {
          for (const tracker of trackerRows) {
            writeDetailRow(r++, baseCol, [String(tracker.orderId), ...tracker.statuses, tracker.currentStatus], { invoice: true });
          }
        }
        if (r > maxNextRow) maxNextRow = r;
      });
      sectionStartRow = maxNextRow + 1;
    }

    // ==================== 3. DETAIL PESANAN TERBUKA (SEJAJAR KIRI-KANAN) ====================
    for (const type of types) {
      let maxNextRow = sectionStartRow;
      sides.forEach((side, sIdx) => {
        const baseCol = sideBaseCols[sIdx];
        const endCol = baseCol + BLOCK_STRIDE - 1;
        const statusColumns = makeStatusColumns(baseCol);
        const prefix = isSideBySide ? `${side.label.toUpperCase()} · ` : '';
        const matchingOrders = side.openOrders.filter((order) => order.deliveryCategory === type);

        let r = sectionStartRow;
        writeSectionLabel(r++, baseCol, endCol, `${prefix}${type} (${matchingOrders.length})`, typeFill[type]);
        writeStatusRow(r++, statusColumns, statusColumns.map((column) => column[2]), true, null);
        if (matchingOrders.length === 0) {
          writeSectionLabel(r++, baseCol, endCol, 'Belum ada pesanan terbuka yang tercatat.');
        } else {
          for (const order of matchingOrders) {
            const statusCombined = order.orderSubstatus
              ? `${order.orderStatus} · ${order.orderSubstatus}`
              : order.orderStatus;
            writeStatusRow(r++, statusColumns, [
              order.dateSlash,
              String(order.orderId),
              order.warehouseName,
              order.deliveryCategory,
              null,
              null,
              statusCombined
            ], false, order);
          }
        }
        if (r > maxNextRow) maxNextRow = r;
      });
      sectionStartRow = maxNextRow + 1;
    }

    const rtsColWidth = data.platform === 'shopee' ? 28 : 21;
    const singleSideCols = [
      { width: 24 }, // +0
      { width: 16 }, // +1
      { width: 16 }, // +2
      { width: 16 }, // +3
      { width: 22 }, // +4
      { width: 14 }, // +5
      { width: rtsColWidth }, // +6
      { width: 14 }, // +7
      { width: 26 }  // +8
    ];
    const allCols = [{ width: 4 }]; // Col A
    sides.forEach((_, idx) => {
      if (idx > 0) allCols.push({ width: 4 }, { width: 4 });
      allCols.push(...singleSideCols);
    });
    if (isSideBySide) {
      allCols.push({ width: 4 }, { width: 4 }); // V..W spacer
      allCols.push(
        { width: 22 }, // X TYPE PENGIRIMAN
        { width: 14 }, // Y 8:00
        { width: 14 }, // Z 11:00
        { width: 14 }, // AA 16:00
        { width: 16 }  // AB Saat Ekspor
      );
    }
    ws.columns = allCols;
  }

  function buildSheetRekapBacklog(wb, data) {
    const cfg = getPageConfig(data.platform);
    const ws = wb.addWorksheet('Backlog');
    const warehouses = (data.activeWarehouses && data.activeWarehouses.length > 0)
      ? data.activeWarehouses
      : BASELINE_WAREHOUSE_KEYS.map((k) => KNOWN_WAREHOUSE_BY_KEY.get(k));

    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const blockColWidth = warehouses.length + 8; // Date, Keterangan, W gudang, 3 tipe, 2 RTS, Grand Total
    const CHANNEL_GAP = 2;

    // Susun baris grup: tiap baris grup berisi 1 blok (single channel) atau 3 blok berdampingan (TikTok | Tokped | Total)
    let rowGroups = [];
    if (channelSets) {
      const perChannelBrands = channelSets.map((ch) => {
        const chBrands = ch.brandSummaries && ch.brandSummaries.length > 0
          ? ch.brandSummaries
          : [{ brand: data.activeBrandLabel, ...ch.activeSummary }];
        return chBrands.map((b) => ({
          ...b,
          channelKey: ch.key,
          channelLabel: ch.label,
          titleFill: ch.key === 'TOKPED' ? 'FFDCE6F2' : 'FFFFF2CC',
          whHdrFill: ch.key === 'TOKPED' ? 'FFDCE6F2' : 'FFD9EAD3',
          blockTitle:
            !b.brand || b.brand.toLowerCase() === DEFAULT_BRAND_NAME.toLowerCase()
              ? ch.label
              : `${ch.label} · ${b.brand}`,
          whColHeader: (whLabel) => `${ch.label} ${whLabel}`
        }));
      });
      const combinedBrands = data.brandSummaries && data.brandSummaries.length > 0
        ? data.brandSummaries
        : [{ brand: data.activeBrandLabel, ...data.activeSummary }];
      const brandCount = Math.max(...perChannelBrands.map((arr) => arr.length), 1);
      const srcBaseCols = channelSets.map((_, idx) => 2 + idx * (blockColWidth + CHANNEL_GAP));

      for (let i = 0; i < brandCount; i++) {
        const rowBlocks = perChannelBrands.map((arr) => arr[i]).filter(Boolean);
        if (isSideBySide) {
          const comb = combinedBrands[i] || { brand: data.activeBrandLabel, ...data.activeSummary };
          const hasNamedBrand = comb.brand && comb.brand.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase();
          rowBlocks.push({
            ...comb,
            channelKey: 'TOTAL',
            channelLabel: 'Total',
            titleFill: 'FFFFE599',
            whHdrFill: 'FFE2EFDA',
            blockTitle: hasNamedBrand ? `Total · ${comb.brand}` : 'Total TikTok & Tokped',
            whColHeader: (whLabel) => `Total ${whLabel}`,
            formulaSourceBaseCols: srcBaseCols
          });
        }
        rowGroups.push(rowBlocks);
      }

      if (isSideBySide && brandCount > 1) {
        const allBrandRow = channelSets.map((ch) => ({
          brand: 'Semua Brand',
          ...ch.activeSummary,
          channelKey: ch.key,
          channelLabel: ch.label,
          titleFill: ch.key === 'TOKPED' ? 'FFDCE6F2' : 'FFFFF2CC',
          whHdrFill: ch.key === 'TOKPED' ? 'FFDCE6F2' : 'FFD9EAD3',
          blockTitle: `${ch.label} · Semua Brand`,
          whColHeader: (whLabel) => `${ch.label} ${whLabel}`
        }));
        allBrandRow.push({
          brand: 'Semua Brand',
          ...data.activeSummary,
          channelKey: 'TOTAL',
          channelLabel: 'Total',
          titleFill: 'FFFFE599',
          whHdrFill: 'FFE2EFDA',
          blockTitle: 'Total TikTok & Tokped',
          whColHeader: (whLabel) => `Total ${whLabel}`,
          formulaSourceBaseCols: srcBaseCols
        });
        rowGroups.push(allBrandRow);
      }
    } else {
      const singleBlocks = (data.brandSummaries.length > 0
        ? data.brandSummaries
        : [{ brand: data.activeBrandLabel, ...data.activeSummary }]
      ).map((b) => ({
        ...b,
        titleFill: 'FFFFF2CC',
        whHdrFill: 'FFD9EAD3',
        blockTitle: b.brand,
        whColHeader: (whLabel) => cfg.warehouseColLabel(b.brand, whLabel)
      }));
      rowGroups = singleBlocks.map((b) => [b]);
    }

    const styleMergedHeader = (r1, c1, r2, c2, text, fill) => {
      ws.mergeCells(r1, c1, r2, c2);
      const c = ws.getCell(r1, c1);
      c.value = text;
      c.font = { name: 'Calibri', size: 11, bold: true };
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      for (let r = r1; r <= r2; r++) {
        for (let ci = c1; ci <= c2; ci++) {
          ws.getCell(r, ci).fill = fillSolid(fill);
          ws.getCell(r, ci).border = THIN_BORDER;
        }
      }
    };

    const writeRecapBlockAt = (summary, topRow, baseCol) => {
      const whStartIdx = baseCol + 2;
      const whEndIdx = whStartIdx + warehouses.length - 1;
      const instIdx = whEndIdx + 1;
      const sdIdx = whEndIdx + 2;
      const regIdx = whEndIdx + 3;
      const rtsDoneIdx = whEndIdx + 4;
      const rtsPendIdx = whEndIdx + 5;
      const totalIdx = whEndIdx + 6;

      const whStartCol = colIndexToLetter(whStartIdx);
      const whEndCol = colIndexToLetter(whEndIdx);
      const totalCol = colIndexToLetter(totalIdx);

      const numericColLetters = [];
      for (let ci = whStartIdx; ci <= totalIdx; ci++) {
        numericColLetters.push(colIndexToLetter(ci));
      }

      const blockTitle = summary.blockTitle || summary.brand;
      const hdrRow = topRow + 1;
      const startR = topRow + 2;
      const endR = startR + summary.rows.length - 1;
      const backlogR = endR + 1;
      const todayR = endR + 2;
      const sumR = endR + 3;

      styleMergedHeader(topRow, baseCol, topRow, whEndIdx, blockTitle, summary.titleFill || 'FFFFF2CC');
      styleMergedHeader(topRow, instIdx, topRow, regIdx, 'Rincian Tipe Pengiriman', 'FFD0E0E3');
      styleMergedHeader(topRow, rtsDoneIdx, topRow, rtsPendIdx, 'Status RTS', 'FFE2EFDA');
      styleMergedHeader(topRow, totalIdx, hdrRow, totalIdx, 'Grand Total', 'FFFFF2CC');

      const whFill = summary.whHdrFill || 'FFD9EAD3';
      const subHeaders = [
        { colIdx: baseCol, text: 'Date', fill: whFill },
        { colIdx: baseCol + 1, text: 'Keterangan', fill: whFill },
        ...warehouses.map((wh, i) => ({
          colIdx: whStartIdx + i,
          text: summary.whColHeader ? summary.whColHeader(wh.label) : cfg.warehouseColLabel(summary.brand, wh.label),
          fill: whFill
        })),
        { colIdx: instIdx, text: 'Instant', fill: 'FFD0E0E3' },
        { colIdx: sdIdx, text: 'Same Day', fill: 'FFFFF2CC' },
        { colIdx: regIdx, text: 'Reguler', fill: 'FFEFEFEF' },
        { colIdx: rtsDoneIdx, text: 'Sudah RTS', fill: 'FFE2EFDA' },
        { colIdx: rtsPendIdx, text: 'Belum RTS', fill: 'FFFFF2CC' }
      ];
      subHeaders.forEach((h) => {
        const c = ws.getCell(hdrRow, h.colIdx);
        c.value = h.text;
        c.font = { name: 'Calibri', size: 10, bold: true };
        c.fill = fillSolid(h.fill);
        c.border = THIN_BORDER;
        c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      });
      ws.getRow(hdrRow).height = 30;

      summary.rows.forEach((rObj, idx) => {
        const r = startR + idx;
        const rowFill = !rObj.isBacklog ? 'FFFFF9E6' : null;
        const srcBaseCols = summary.formulaSourceBaseCols;
        const writeNumCell = (colIdx, val) => {
          const c = ws.getCell(r, colIdx);
          if (srcBaseCols && srcBaseCols.length > 0) {
            const offset = colIdx - baseCol;
            const expr = srcBaseCols.map((sb) => `${colIndexToLetter(sb + offset)}${r}`).join('+');
            c.value = { formula: expr, result: val };
          } else {
            c.value = val;
          }
          c.numFmt = '#,##0;-#,##0;"-"';
          c.border = THIN_BORDER;
          c.alignment = { horizontal: 'center' };
          if (rowFill) c.fill = fillSolid(rowFill);
        };

        const cDate = ws.getCell(r, baseCol);
        cDate.value = rObj.dateSlash;
        cDate.numFmt = '@';
        cDate.border = THIN_BORDER;
        cDate.alignment = { horizontal: 'center' };
        if (rowFill) cDate.fill = fillSolid(rowFill);

        const cKet = ws.getCell(r, baseCol + 1);
        cKet.value = rObj.roleLabel;
        cKet.border = THIN_BORDER;
        cKet.alignment = { horizontal: 'left' };
        if (rowFill) cKet.fill = fillSolid(rowFill);

        warehouses.forEach((wh, i) => {
          writeNumCell(whStartIdx + i, rObj.byWh[wh.key] || 0);
        });
        writeNumCell(instIdx, rObj.INSTANT);
        writeNumCell(sdIdx, rObj['SAME DAY']);
        writeNumCell(regIdx, rObj.REGULER);
        writeNumCell(rtsDoneIdx, rObj.rtsDone);
        writeNumCell(rtsPendIdx, rObj.rtsPending);

        const cTot = ws.getCell(r, totalIdx);
        cTot.value = { formula: `SUM(${whStartCol}${r}:${whEndCol}${r})`, result: rObj.total };
        cTot.numFmt = '#,##0';
        cTot.font = { bold: true };
        cTot.border = THIN_BORDER;
        cTot.alignment = { horizontal: 'center' };
        if (rowFill) cTot.fill = fillSolid(rowFill);
      });

      const writeSummaryRow = (r, label, note, formulasAndResults, fill, highlightTotalFill) => {
        const cLabel = ws.getCell(r, baseCol);
        cLabel.value = label;
        cLabel.font = { bold: true };
        cLabel.border = THIN_BORDER;
        if (fill) cLabel.fill = fillSolid(fill);

        const cNote = ws.getCell(r, baseCol + 1);
        cNote.value = note;
        cNote.font = { italic: true, size: 10 };
        cNote.border = THIN_BORDER;
        if (fill) cNote.fill = fillSolid(fill);

        numericColLetters.forEach((col, i) => {
          const cell = ws.getCell(`${col}${r}`);
          cell.value = formulasAndResults[i];
          cell.numFmt = '#,##0';
          cell.font = { bold: true };
          cell.border = THIN_BORDER;
          cell.alignment = { horizontal: 'center' };
          if (col === totalCol && highlightTotalFill) cell.fill = fillSolid(highlightTotalFill);
          else if (fill) cell.fill = fillSolid(fill);
        });
      };

      const bl = summary.backlogTotals;
      const cur = summary.currentDayRow;
      const tot = summary.totals;
      const blEndR = startR + BACKLOG_DAYS_BACK - 1;

      const buildMetricResults = (obj) => [
        ...warehouses.map((wh) => obj.byWh[wh.key] || 0),
        obj.INSTANT,
        obj['SAME DAY'],
        obj.REGULER,
        obj.rtsDone,
        obj.rtsPending,
        obj.total
      ];

      const blVals = buildMetricResults(bl);
      const curVals = buildMetricResults(cur);
      const totVals = buildMetricResults(tot);

      writeSummaryRow(
        backlogR,
        'Subtotal Backlog',
        `H-${BACKLOG_DAYS_BACK} s/d H-1`,
        numericColLetters.map((col, i) => ({ formula: `SUM(${col}${startR}:${col}${blEndR})`, result: blVals[i] })),
        'FFF4F6F2',
        null
      );

      writeSummaryRow(
        todayR,
        data.isRefToday ? 'Pesanan Hari Ini' : 'Pesanan Hari Acuan',
        cur.dateSlash,
        numericColLetters.map((col, i) => ({ formula: `${col}${endR}`, result: curVals[i] })),
        'FFFFF9E6',
        null
      );

      writeSummaryRow(
        sumR,
        'Jumlah',
        `H-${BACKLOG_DAYS_BACK} s/d H`,
        numericColLetters.map((col, i) => ({ formula: `SUM(${col}${startR}:${col}${endR})`, result: totVals[i] })),
        'FFEFEFEF',
        'FFF4CCCC'
      );

      return sumR;
    };

    let nextRow = 2;
    rowGroups.forEach((pair) => {
      let maxSumR = nextRow;
      pair.forEach((summary, pIdx) => {
        const baseCol = 2 + pIdx * (blockColWidth + CHANNEL_GAP);
        const endR = writeRecapBlockAt(summary, nextRow, baseCol);
        if (endR > maxSumR) maxSumR = endR;
      });
      nextRow = maxSumR + 2;
    });

    const singleBlockWidths = [
      { width: 18 }, // Date / Label
      { width: 28 }, // Keterangan
      ...warehouses.map((wh) => ({ width: Math.max(20, Math.min(26, 16 + wh.label.length)) })),
      { width: 12 }, // Instant
      { width: 12 }, // Same Day
      { width: 12 }, // Reguler
      { width: 13 }, // Sudah RTS
      { width: 13 }, // Belum RTS
      { width: 15 }  // Grand Total
    ];
    const sideCount = isSideBySide ? channelSets.length + 1 : 1;
    const allCols = [{ width: 4 }]; // Col A
    for (let s = 0; s < sideCount; s++) {
      if (s > 0) allCols.push({ width: 4 }, { width: 4 });
      allCols.push(...singleBlockWidths);
    }
    ws.columns = allCols;
  }

  function buildSheetInvoice(wb, data, opts = {}) {
    const ws = wb.addWorksheet(opts.sheetName || 'Invoice');
    const whBannerFill = {
      JKT: 'FFD0E0E3',
      SBY: 'FFFFF2CC',
      JOGJA: 'FFDCE6F2',
      MAKASSAR: 'FFF2DCDB',
      MEDAN: 'FFE4DFEC',
      MALANG: 'FFE2EFDA'
    };

    const headers = [
      'No',
      'Gudang',
      'Tanggal',
      'No. Invoice',
      'Nomor Barcode (Resi)',
      'Tipe Pengiriman',
      'Tanggal Diterima Gudang',
      'Jam Diterima Gudang'
    ];
    const BLOCK_STRIDE = headers.length; // 8 cols
    const CHANNEL_GAP = 2;

    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const sides = channelSets
      ? channelSets.map((ch) => ({
          key: ch.key,
          label: ch.label,
          blocks: ch.invoiceBlocks || []
        }))
      : [{
          key: 'SINGLE',
          label: '',
          blocks: data.invoiceBlocks || []
        }];

    const whCount = Math.max(...sides.map((s) => s.blocks.length), 0);

    const writeWarehouseInvoiceBlock = (blk, startRow, baseCol, channelPrefix) => {
      const endCol = baseCol + BLOCK_STRIDE - 1;
      const fillHex = whBannerFill[blk.key] || 'FFD9EAD3';
      const titleSuffix = blk.rawNames.length > 0 ? ` · ${blk.rawNames.join(' / ')}` : '';
      let r = startRow;

      ws.mergeCells(r, baseCol, r, endCol);
      const titleCell = ws.getCell(r, baseCol);
      titleCell.value = `${channelPrefix}GUDANG ${blk.label.toUpperCase()}${titleSuffix} (${blk.orders.length})`;
      titleCell.font = { name: 'Calibri', size: 11, bold: true };
      titleCell.alignment = { horizontal: 'left', vertical: 'middle' };
      for (let c = baseCol; c <= endCol; c++) {
        ws.getCell(r, c).fill = fillSolid(fillHex);
        ws.getCell(r, c).border = THIN_BORDER;
      }
      ws.getRow(r).height = 24;
      r++;

      headers.forEach((text, i) => {
        const cell = ws.getCell(r, baseCol + i);
        cell.value = text;
        cell.font = { name: 'Calibri', size: 10, bold: true };
        cell.fill = fillSolid('FFEFEFEF');
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = THIN_BORDER;
      });
      ws.getRow(r).height = 24;
      r++;

      if (blk.orders.length === 0) {
        ws.mergeCells(r, baseCol, r, endCol);
        const emptyCell = ws.getCell(r, baseCol);
        emptyCell.value = `Tidak ada invoice untuk gudang ${blk.label}.`;
        emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF666666' } };
        emptyCell.alignment = { horizontal: 'center', vertical: 'middle' };
        for (let c = baseCol; c <= endCol; c++) {
          ws.getCell(r, c).border = THIN_BORDER;
        }
        return { nextRow: r + 1, totalRow: null, count: 0, resiCount: 0 };
      }

      const firstDataRow = r;
      let resiFilledCount = 0;

      blk.orders.forEach((ord, idx) => {
        const hasResi = Boolean(ord.trackingId && ord.trackingId !== '-');
        if (hasResi) resiFilledCount++;

        const cNo = ws.getCell(r, baseCol + 0);
        cNo.value = idx + 1;
        cNo.alignment = { horizontal: 'center', vertical: 'middle' };
        cNo.font = { name: 'Calibri', size: 10 };
        cNo.border = THIN_BORDER;

        const cWh = ws.getCell(r, baseCol + 1);
        cWh.value = ord.warehouseName;
        cWh.font = { name: 'Calibri', size: 10 };
        cWh.alignment = { horizontal: 'left', vertical: 'middle' };
        cWh.border = THIN_BORDER;

        const cDt = ws.getCell(r, baseCol + 2);
        cDt.value = ord.dateSlash;
        cDt.numFmt = '@';
        cDt.font = { name: 'Calibri', size: 10 };
        cDt.alignment = { horizontal: 'center', vertical: 'middle' };
        cDt.border = THIN_BORDER;

        const cInv = ws.getCell(r, baseCol + 3);
        cInv.value = String(ord.orderId);
        cInv.numFmt = '@';
        cInv.font = { name: 'Calibri', size: 10 };
        cInv.border = THIN_BORDER;

        const cBar = ws.getCell(r, baseCol + 4);
        cBar.value = hasResi ? String(ord.trackingId) : '';
        cBar.numFmt = '@';
        cBar.font = { name: 'Calibri', size: 10 };
        cBar.border = THIN_BORDER;

        const cType = ws.getCell(r, baseCol + 5);
        cType.value = ord.deliveryCategory;
        cType.font = { name: 'Calibri', size: 10 };
        cType.alignment = { horizontal: 'center', vertical: 'middle' };
        cType.border = THIN_BORDER;
        if (ord.deliveryCategory === 'INSTANT') cType.fill = fillSolid('FFD0E0E3');
        else if (ord.deliveryCategory === 'SAME DAY') cType.fill = fillSolid('FFFFF2CC');

        const cRecvDate = ws.getCell(r, baseCol + 6);
        cRecvDate.value = null;
        cRecvDate.numFmt = 'dd/mm/yyyy';
        cRecvDate.alignment = { horizontal: 'center', vertical: 'middle' };
        cRecvDate.border = THIN_BORDER;

        const cRecvTime = ws.getCell(r, baseCol + 7);
        cRecvTime.value = null;
        cRecvTime.numFmt = 'hh:mm';
        cRecvTime.alignment = { horizontal: 'center', vertical: 'middle' };
        cRecvTime.border = THIN_BORDER;

        r++;
      });

      const lastDataRow = r - 1;
      const invColLtr = colIndexToLetter(baseCol + 3);
      const resiColLtr = colIndexToLetter(baseCol + 4);
      const recvColLtr = colIndexToLetter(baseCol + 6);

      ws.mergeCells(r, baseCol, r, baseCol + 2);
      const totLbl = ws.getCell(r, baseCol);
      totLbl.value = `Total ${blk.label}`;
      totLbl.font = { name: 'Calibri', size: 10, bold: true };
      totLbl.alignment = { horizontal: 'left', vertical: 'middle' };

      const totInv = ws.getCell(r, baseCol + 3);
      totInv.value = { formula: `COUNTA(${invColLtr}${firstDataRow}:${invColLtr}${lastDataRow})`, result: blk.orders.length };
      totInv.numFmt = '#,##0';
      totInv.font = { name: 'Calibri', size: 10, bold: true };
      totInv.alignment = { horizontal: 'center', vertical: 'middle' };

      const totResi = ws.getCell(r, baseCol + 4);
      totResi.value = { formula: `COUNTIF(${resiColLtr}${firstDataRow}:${resiColLtr}${lastDataRow},"?*")`, result: resiFilledCount };
      totResi.numFmt = '#,##0';
      totResi.font = { name: 'Calibri', size: 10, bold: true };
      totResi.alignment = { horizontal: 'center', vertical: 'middle' };

      const totRecv = ws.getCell(r, baseCol + 6);
      totRecv.value = { formula: `COUNTA(${recvColLtr}${firstDataRow}:${recvColLtr}${lastDataRow})`, result: 0 };
      totRecv.numFmt = '#,##0';
      totRecv.font = { name: 'Calibri', size: 10, bold: true };
      totRecv.alignment = { horizontal: 'center', vertical: 'middle' };

      for (let c = baseCol; c <= endCol; c++) {
        ws.getCell(r, c).fill = fillSolid('FFF4F6F2');
        ws.getCell(r, c).border = THIN_BORDER;
      }

      return { nextRow: r + 1, totalRow: r, count: blk.orders.length, resiCount: resiFilledCount };
    };

    const whStatsByRow = [];
    let row = 2;
    for (let wIdx = 0; wIdx < whCount; wIdx++) {
      let maxNextRow = row;
      const perSideStats = [];
      let whLabel = '';
      sides.forEach((side, sIdx) => {
        const blk = side.blocks[wIdx];
        if (!blk) {
          perSideStats.push({ totalRow: null, count: 0, resiCount: 0 });
          return;
        }
        if (!whLabel) whLabel = blk.label;
        const baseCol = 2 + sIdx * (BLOCK_STRIDE + CHANNEL_GAP);
        const prefix = side.label ? `${side.label.toUpperCase()} · ` : '';
        const res = writeWarehouseInvoiceBlock(blk, row, baseCol, prefix);
        perSideStats.push(res);
        if (res.nextRow > maxNextRow) maxNextRow = res.nextRow;
      });
      whStatsByRow.push({ label: whLabel, perSideStats });
      row = maxNextRow + 1;
    }

    const singleSideCols = [
      { width: 6 },  // No
      { width: 22 }, // Gudang
      { width: 13 }, // Tanggal
      { width: 24 }, // No. Invoice
      { width: 28 }, // Nomor Barcode (Resi)
      { width: 15 }, // Tipe Pengiriman
      { width: 22 }, // Tanggal Diterima Gudang
      { width: 18 }  // Jam Diterima Gudang
    ];
    const allCols = [{ width: 4 }]; // Col A
    sides.forEach((_, idx) => {
      if (idx > 0) allCols.push({ width: 4 }, { width: 4 });
      allCols.push(...singleSideCols);
    });

    // Ringkasan Total Invoice Gabungan per Gudang (TikTok + Tokped) di sebelah kanan (V..AA)
    if (isSideBySide && whStatsByRow.length > 0) {
      const totalBaseCol = 2 + sides.length * (BLOCK_STRIDE + CHANNEL_GAP); // V (22)
      allCols.push({ width: 4 }, { width: 4 }); // T..U spacer
      allCols.push(
        { width: 18 }, // Gudang
        { width: 12 }, // TikTok
        { width: 12 }, // Tokped
        { width: 15 }, // Total Invoice
        { width: 16 }, // Barcode Terisi
        { width: 16 }  // Diterima Gudang
      );

      const tikBaseCol = 2;
      const tokBaseCol = 2 + (BLOCK_STRIDE + CHANNEL_GAP);
      const tikInvLtr = colIndexToLetter(tikBaseCol + 3);  // E
      const tikResiLtr = colIndexToLetter(tikBaseCol + 4); // F
      const tikRecvLtr = colIndexToLetter(tikBaseCol + 6); // H
      const tokInvLtr = colIndexToLetter(tokBaseCol + 3);  // O
      const tokResiLtr = colIndexToLetter(tokBaseCol + 4); // P
      const tokRecvLtr = colIndexToLetter(tokBaseCol + 6); // R

      ws.mergeCells(2, totalBaseCol, 2, totalBaseCol + 5);
      const tTitle = ws.getCell(2, totalBaseCol);
      tTitle.value = 'TOTAL INVOICE PER GUDANG (TIKTOK + TOKPED)';
      tTitle.font = { name: 'Calibri', size: 11, bold: true };
      tTitle.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = totalBaseCol; c <= totalBaseCol + 5; c++) {
        ws.getCell(2, c).fill = fillSolid('FFFFE599');
        ws.getCell(2, c).border = THIN_BORDER;
      }

      const sumHeaders = [
        { text: 'Gudang', fill: 'FFE2EFDA' },
        { text: sides[0].label, fill: 'FFD9EAD3' },
        { text: sides[1].label, fill: 'FFDCE6F2' },
        { text: 'Total Invoice', fill: 'FFFFE599' },
        { text: 'Barcode Terisi', fill: 'FFEFEFEF' },
        { text: 'Diterima Gudang', fill: 'FFE2EFDA' }
      ];
      sumHeaders.forEach((h, i) => {
        const c = ws.getCell(3, totalBaseCol + i);
        c.value = h.text;
        c.font = { name: 'Calibri', size: 10, bold: true };
        c.fill = fillSolid(h.fill);
        c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        c.border = THIN_BORDER;
      });

      const sumRefs = (tikRow, tikLtr, tokRow, tokLtr) => {
        const parts = [];
        if (tikRow) parts.push(`${tikLtr}${tikRow}`);
        if (tokRow) parts.push(`${tokLtr}${tokRow}`);
        return parts.length > 0 ? parts.join('+') : null;
      };

      const tikSumLtr = colIndexToLetter(totalBaseCol + 1); // W
      const tokSumLtr = colIndexToLetter(totalBaseCol + 2); // X
      let grandTik = 0;
      let grandTok = 0;
      let grandResi = 0;

      whStatsByRow.forEach((item, idx) => {
        const r = 4 + idx;
        const tikS = item.perSideStats[0] || { totalRow: null, count: 0, resiCount: 0 };
        const tokS = item.perSideStats[1] || { totalRow: null, count: 0, resiCount: 0 };
        grandTik += tikS.count;
        grandTok += tokS.count;
        grandResi += tikS.resiCount + tokS.resiCount;

        const cWh = ws.getCell(r, totalBaseCol + 0);
        cWh.value = item.label;
        cWh.font = { name: 'Calibri', size: 10, bold: true };
        cWh.alignment = { horizontal: 'left', vertical: 'middle' };
        cWh.border = THIN_BORDER;

        const cTik = ws.getCell(r, totalBaseCol + 1);
        cTik.value = tikS.totalRow ? { formula: `${tikInvLtr}${tikS.totalRow}`, result: tikS.count } : 0;
        cTik.numFmt = '#,##0';
        cTik.alignment = { horizontal: 'center', vertical: 'middle' };
        cTik.border = THIN_BORDER;

        const cTok = ws.getCell(r, totalBaseCol + 2);
        cTok.value = tokS.totalRow ? { formula: `${tokInvLtr}${tokS.totalRow}`, result: tokS.count } : 0;
        cTok.numFmt = '#,##0';
        cTok.alignment = { horizontal: 'center', vertical: 'middle' };
        cTok.border = THIN_BORDER;

        const cTot = ws.getCell(r, totalBaseCol + 3);
        cTot.value = { formula: `${tikSumLtr}${r}+${tokSumLtr}${r}`, result: tikS.count + tokS.count };
        cTot.numFmt = '#,##0';
        cTot.font = { name: 'Calibri', size: 10, bold: true };
        cTot.fill = fillSolid('FFFFF9E6');
        cTot.alignment = { horizontal: 'center', vertical: 'middle' };
        cTot.border = THIN_BORDER;

        const resiExpr = sumRefs(tikS.totalRow, tikResiLtr, tokS.totalRow, tokResiLtr);
        const cResi = ws.getCell(r, totalBaseCol + 4);
        cResi.value = resiExpr ? { formula: resiExpr, result: tikS.resiCount + tokS.resiCount } : 0;
        cResi.numFmt = '#,##0';
        cResi.alignment = { horizontal: 'center', vertical: 'middle' };
        cResi.border = THIN_BORDER;

        const recvExpr = sumRefs(tikS.totalRow, tikRecvLtr, tokS.totalRow, tokRecvLtr);
        const cRecv = ws.getCell(r, totalBaseCol + 5);
        cRecv.value = recvExpr ? { formula: recvExpr, result: 0 } : 0;
        cRecv.numFmt = '#,##0';
        cRecv.alignment = { horizontal: 'center', vertical: 'middle' };
        cRecv.border = THIN_BORDER;
      });

      const lastSumRow = 3 + whStatsByRow.length;
      const grandRow = lastSumRow + 1;
      const cGrandLbl = ws.getCell(grandRow, totalBaseCol + 0);
      cGrandLbl.value = 'Total Semua';
      cGrandLbl.font = { name: 'Calibri', size: 10, bold: true };
      cGrandLbl.fill = fillSolid('FFEFEFEF');
      cGrandLbl.border = THIN_BORDER;

      [grandTik, grandTok, grandTik + grandTok, grandResi, 0].forEach((val, i) => {
        const colIdx = totalBaseCol + 1 + i;
        const colLtr = colIndexToLetter(colIdx);
        const c = ws.getCell(grandRow, colIdx);
        c.value = { formula: `SUM(${colLtr}4:${colLtr}${lastSumRow})`, result: val };
        c.numFmt = '#,##0';
        c.font = { name: 'Calibri', size: 10, bold: true };
        c.fill = fillSolid(i === 2 ? 'FFE2EFDA' : 'FFEFEFEF');
        c.alignment = { horizontal: 'center', vertical: 'middle' };
        c.border = THIN_BORDER;
      });
    }

    ws.columns = allCols;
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
      // 2 sheet: Nomer pesanan & BACK LOG (TikTok & Tokped berdampingan bila mode Semua)
      buildSheetNomerPesanan(wb, exportData);
      buildSheetBacklogTiktok(wb, exportData);
    } else if (mode === 'enesis_orig') {
      // 2 sheet: Backlog & Nomer pesanan
      buildSheetRekapBacklog(wb, exportData);
      buildSheetNomerPesanan(wb, exportData);
    } else if (mode === '3sheet') {
      // 3 sheet tanpa Invoice
      buildSheetNomerPesanan(wb, exportData);
      buildSheetBacklogTiktok(wb, exportData);
      buildSheetRekapBacklog(wb, exportData);
    } else {
      // Default lengkap: 4 sheet (Nomer pesanan, BACK LOG, Backlog, Invoice)
      buildSheetNomerPesanan(wb, exportData);
      buildSheetBacklogTiktok(wb, exportData);
      buildSheetRekapBacklog(wb, exportData);
      buildSheetInvoice(wb, exportData);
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
    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const blocks = channelSets
      ? channelSets.map((ch) => ({
          label: ch.label,
          nomerPesananList: ch.nomerPesananList || [],
          ordersByType: ch.ordersByType
        }))
      : [{
          label: cfg.masterChannelPrefix(data.activeBrandLabel),
          nomerPesananList: data.nomerPesananList || [],
          ordersByType: data.ordersByType
        }];

    const fmtRtsTime = (ord) => (ord ? (ord.rtsDisplayLabel || ord.rtsTs?.dateTimeDisplay || 'Belum RTS') : '');
    const fmtRtsStatus = (ord) => (ord ? (ord.isRtsReady ? 'Sudah RTS' : 'Belum RTS') : '');

    let maxLen = 0;
    blocks.forEach((b) => {
      maxLen = Math.max(
        maxLen,
        b.nomerPesananList.length,
        b.ordersByType.INSTANT.length,
        b.ordersByType['SAME DAY'].length,
        b.ordersByType.REGULER.length
      );
    });

    const row1 = [];
    const row2 = [];
    blocks.forEach((b, bIdx) => {
      if (bIdx > 0) {
        row1.push('', '');
        row2.push('', '');
      }
      const pfx = isSideBySide ? `${b.label} · ` : '';
      row1.push(
        b.label, '', '', '', '', '', '', '',
        `${pfx}Instant`, '', '', '', '', '', '',
        `${pfx}Same Day`, '', '', '', '', '', '',
        `${pfx}Reguler`, '', '', '', '', ''
      );
      row2.push(
        'Invoice', 'Resi', 'Warehouse', 'Tipe Pengiriman', 'Date', cfg.rtsColumnLabel, 'Status RTS', '',
        'Instant ID', 'Resi', 'Warehouse', 'Date', `${cfg.rtsColumnLabel} (Instant)`, 'Status RTS', '',
        'Same Day ID', 'Resi', 'Warehouse', 'Date', `${cfg.rtsColumnLabel} (Same Day)`, 'Status RTS', '',
        'Reguler ID', 'Resi', 'Warehouse', 'Date', `${cfg.rtsColumnLabel} (Reguler)`, 'Status RTS'
      );
    });

    const rows = [row1, row2];
    for (let i = 0; i < maxLen; i++) {
      const r = [];
      blocks.forEach((b, bIdx) => {
        if (bIdx > 0) r.push('', '');
        const m = b.nomerPesananList[i];
        const inst = b.ordersByType.INSTANT[i];
        const sd = b.ordersByType['SAME DAY'][i];
        const reg = b.ordersByType.REGULER[i];
        r.push(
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
        );
      });
      rows.push(r);
    }
    copyTsvToClipboard(rows, 'Sheet Nomer pesanan');
  }

  function copyBacklogTiktokTopTsv() {
    const data = computeBacklogData();
    if (!data) return;
    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const sides = channelSets
      ? [
          ...channelSets.map((ch) => ({ label: ch.label, blk: ch.tiktokDailyBlocks[0], total: ch.nomerPesananList.length })),
          ...(isSideBySide ? [{ label: 'TOTAL', blk: data.tiktokDailyBlocks[0], total: data.nomerPesananList.length }] : [])
        ]
      : [{ label: '', blk: data.tiktokDailyBlocks[0], total: data.nomerPesananList.length }];

    const rDate = [];
    const rHour = [];
    const rInst = [];
    const rSame = [];
    const rReg = [];
    const rTotal = [];

    sides.forEach(({ label, blk, total }, sIdx) => {
      if (sIdx > 0) {
        rDate.push('', '');
        rHour.push('', '');
        rInst.push('', '');
        rSame.push('', '');
        rReg.push('', '');
        rTotal.push('', '');
      }
      const title = label ? `${label.toUpperCase()} · ${blk.dateLabel}` : blk.dateLabel;
      rDate.push('TYPE PENGIRIMAN', title, '', '', '');
      rHour.push('');
      rInst.push('INSTANT');
      rSame.push('SAME DAY');
      rReg.push('REGULER');
      rTotal.push('Total');

      blk.slots.forEach((s, idx) => {
        rHour.push(s.label);
        rInst.push(blk.counts.INSTANT[idx]);
        rSame.push(blk.counts['SAME DAY'][idx]);
        rReg.push(blk.counts.REGULER[idx]);
        rTotal.push(blk.slotTotals[idx]);
      });
      rHour.push('Saat Ekspor');
      rInst.push(blk.openCounts.INSTANT);
      rSame.push(blk.openCounts['SAME DAY']);
      rReg.push(blk.openCounts.REGULER);
      rTotal.push(total);
    });

    copyTsvToClipboard([rDate, rHour, rInst, rSame, rReg, rTotal], `Tabel ${getBacklogSheetNameForData(data)}`);
  }

  function copyInvoiceTsv() {
    const data = state.computed;
    if (!data) return;
    const channelSets = getSideBySideChannels(data);
    const sides = channelSets
      ? channelSets.map((ch) => ({
          label: ch.label,
          blocks: (ch.invoiceBlocks || []).filter((b) => state.invoiceWhFilter === 'ALL' || b.key === state.invoiceWhFilter)
        }))
      : [{
          label: '',
          blocks: (data.invoiceBlocks || []).filter((b) => state.invoiceWhFilter === 'ALL' || b.key === state.invoiceWhFilter)
        }];

    const whCount = Math.max(...sides.map((s) => s.blocks.length), 0);
    const emptyBlockRow = ['', '', '', '', '', '', '', ''];
    const headerCols = [
      'No', 'Gudang', 'Tanggal', 'No. Invoice', 'Nomor Barcode (Resi)',
      'Tipe Pengiriman', 'Tanggal Diterima Gudang', 'Jam Diterima Gudang'
    ];
    const rows = [];

    for (let wIdx = 0; wIdx < whCount; wIdx++) {
      if (wIdx > 0) rows.push([]);
      const bannerRow = [];
      const hdrRow = [];
      let maxOrders = 0;

      sides.forEach((side, sIdx) => {
        if (sIdx > 0) {
          bannerRow.push('', '');
          hdrRow.push('', '');
        }
        const blk = side.blocks[wIdx];
        if (!blk) {
          bannerRow.push(...emptyBlockRow);
          hdrRow.push(...emptyBlockRow);
          return;
        }
        const prefix = side.label ? `${side.label.toUpperCase()} · ` : '';
        const suffix = blk.rawNames.length > 0 ? ` · ${blk.rawNames.join(' / ')}` : '';
        bannerRow.push(`${prefix}GUDANG ${blk.label.toUpperCase()}${suffix} (${blk.orders.length})`, '', '', '', '', '', '', '');
        hdrRow.push(...headerCols);
        if (blk.orders.length > maxOrders) maxOrders = blk.orders.length;
      });
      rows.push(bannerRow, hdrRow);

      for (let i = 0; i < maxOrders; i++) {
        const line = [];
        sides.forEach((side, sIdx) => {
          if (sIdx > 0) line.push('', '');
          const blk = side.blocks[wIdx];
          const o = blk && blk.orders[i];
          if (!o) {
            line.push(...emptyBlockRow);
          } else {
            line.push(
              i + 1,
              o.warehouseName,
              o.dateSlash,
              `'${o.orderId}`,
              o.trackingId ? `'${o.trackingId}` : '',
              o.deliveryCategory,
              '',
              ''
            );
          }
        });
        rows.push(line);
      }
    }
    copyTsvToClipboard(rows, 'Sheet Invoice');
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
      shopee: document.getElementById('navCountShopee'),
      blibli: document.getElementById('navCountBlibli'),
      lazada: document.getElementById('navCountLazada')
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
    const normalized = pageId === 'auto-po'
      ? 'auto-po'
      : VALID_BACKLOG_PAGES.has(pageId)
        ? pageId
        : 'tiktok';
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
      if (emptyState) emptyState.style.display = 'block';
      workspace.style.display = 'none';
      return;
    }

    if (emptyState) emptyState.style.display = 'none';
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

    // Filter channel TikTok vs Tokped (khusus halaman TikTok & Tokopedia)
    const chFilterGroup = document.getElementById('channelFilterGroup');
    if (chFilterGroup) {
      const showChFilter = data.platform === 'tiktok' && Boolean(data.channelCounts);
      chFilterGroup.hidden = !showChFilter;
      if (showChFilter) {
        const setTxt = (id, val) => {
          const el = document.getElementById(id);
          if (el) el.textContent = String(val);
        };
        setTxt('chCountAll', data.channelCounts.ALL);
        setTxt('chCountTiktok', data.channelCounts.TIKTOK);
        setTxt('chCountTokped', data.channelCounts.TOKPED);
        chFilterGroup.querySelectorAll('.channel-pill').forEach((pill) => {
          const active = pill.getAttribute('data-channel') === (data.channelFilter || 'ALL');
          pill.classList.toggle('active', active);
          pill.setAttribute('aria-pressed', String(active));
        });
      }
    }

    // Summary KPI Cards
    const sum = data.activeSummary;
    const warehouses = data.activeWarehouses || [];
    document.getElementById('kpiPeriod').textContent = data.periodLabel;
    document.getElementById('kpiExportTime').textContent = `Update terakhir file: ${data.latestExportLabel}`;
    document.getElementById('kpiTotalBacklog').textContent = data.nomerPesananList.length;
    const dateParts = [
      `Backlog H-${BACKLOG_DAYS_BACK}..H-1: ${sum.backlogTotals.total}`,
      `${data.isRefToday ? 'Hari Ini' : 'Hari Acuan'}: ${sum.currentDayRow.total}`
    ];
    if (data.platform === 'tiktok' && data.channelCounts && data.channelFilter === 'ALL') {
      dateParts.push(`TikTok: ${data.channelCounts.TIKTOK} · Tokped: ${data.channelCounts.TOKPED}`);
    }
    if (state.includeOlderThanH2 && data.toShipOlderThanH2.length > 0) {
      dateParts.push(`<${formatDateShortId(data.checkDates[0])}: ${data.toShipOlderThanH2.length}`);
    }
    document.getElementById('kpiDateBreakdown').textContent = dateParts.join(' · ');
    const whCountsEl = document.getElementById('kpiWarehouseCounts');
    if (whCountsEl) {
      whCountsEl.classList.toggle('is-compact', warehouses.length > 4);
      whCountsEl.innerHTML = warehouses
        .map((wh) => {
          const count = sum.totals.byWh[wh.key] || 0;
          return `<span class="kpi-wh-item">${escapeHtml(wh.label)}: <strong>${count}</strong></span>`;
        })
        .join('');
    }
    const whSubEl = document.getElementById('kpiWarehouseSub');
    if (whSubEl) whSubEl.textContent = data.warehouseSummaryLabel;
    document.getElementById('kpiPriorityCount').textContent =
      sum.totals.INSTANT + sum.totals['SAME DAY'];
    document.getElementById('kpiDeliveryBreakdown').textContent =
      `Instant: ${sum.totals.INSTANT} · Same Day: ${sum.totals['SAME DAY']} · Reguler: ${sum.totals.REGULER}`;

    // Filter opsional untuk pesanan lebih lama dari H-7 (tanpa teks penjelasan)
    const olderBanner = document.getElementById('olderWarningBanner');
    if (olderBanner) {
      if (data.toShipOlderThanH2.length > 0) {
        olderBanner.style.display = 'flex';
        olderBanner.innerHTML = `
          <label class="checkbox-inline">
            <input type="checkbox" id="chkIncludeOlder" ${state.includeOlderThanH2 ? 'checked' : ''} />
            Sertakan pesanan &lt; ${escapeHtml(formatDateSlash(data.checkDates[0]))} (${data.toShipOlderThanH2.length})
          </label>
        `;
        document.getElementById('chkIncludeOlder').addEventListener('change', (e) => {
          state.includeOlderThanH2 = e.target.checked;
          refreshAll();
        });
      } else {
        olderBanner.style.display = 'none';
      }
    }

    // Tab counts
    document.getElementById('badgeNomerPesanan').textContent = data.nomerPesananList.length;
    document.getElementById('badgeTiktokDates').textContent = data.tiktokDailyBlocks[0]?.dateShort || 'Hari Ini';
    document.getElementById('badgeRekapTotal').textContent = data.activeSummary.totals.total;
    const badgeInvEl = document.getElementById('badgeInvoiceCount');
    if (badgeInvEl) badgeInvEl.textContent = data.nomerPesananList.length;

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
    } else if (state.activeTab === 'invoice-gudang') {
      renderTabInvoice(container, data);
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

  function renderChannelBadge(ord) {
    const isTokped = ord?.subChannel === 'TOKPED';
    return `<span class="ch-badge ${isTokped ? 'ch-tokped' : 'ch-tiktok'}">${isTokped ? 'Tokped' : 'TikTok'}</span>`;
  }

  function renderTabNomerPesanan(container, data) {
    const cfg = getPageConfig(data.platform);
    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const q = state.searchQuery.trim().toLowerCase();
    const matchOrder = (o) =>
      !q ||
      o.orderId.toLowerCase().includes(q) ||
      o.trackingId.toLowerCase().includes(q) ||
      o.warehouseName.toLowerCase().includes(q) ||
      o.warehouseRegion.toLowerCase().includes(q) ||
      (o.warehouseLabel || '').toLowerCase().includes(q) ||
      (o.subChannelLabel || '').toLowerCase().includes(q) ||
      o.deliveryCategory.toLowerCase().includes(q) ||
      (o.isRtsReady ? 'sudah rts' : 'belum rts').includes(q) ||
      (o.rtsDisplayLabel || '').toLowerCase().includes(q) ||
      o.dateSlash.includes(q);

    function renderMasterTable(titleLabel, orders, rtsStats, headerClass, colHint) {
      const rowsHtml =
        orders.length === 0
          ? `<tr><td colspan="8" class="empty-cell">Tidak ada pesanan "${escapeHtml(cfg.openStatusLabel)}" pada rentang tanggal ini.</td></tr>`
          : orders
              .map(
                (o, i) => `
            <tr>
              <td class="col-num">${i + 1}</td>
              <td class="mono">${escapeHtml(o.orderId)}</td>
              <td class="mono">${escapeHtml(o.trackingId || '-')}</td>
              <td><span class="wh-badge ${whBadgeClass(o.warehouseRegion)}">${escapeHtml(o.warehouseName)}</span></td>
              <td class="text-center">${renderTypeBadge(o.deliveryCategory)}</td>
              <td class="text-center">${escapeHtml(o.dateSlash)}</td>
              <td class="mono text-center">${escapeHtml(o.rtsDisplayLabel || o.rtsTs?.dateTimeDisplay || 'Belum RTS')}</td>
              <td class="text-center">${renderRtsStatusBadge(o)}</td>
            </tr>`
              )
              .join('');

      return `
        <div class="sheet-box">
          <div class="sheet-box-title ${headerClass}">
            <span>${escapeHtml(titleLabel)} (${orders.length})</span>
            <small>Sudah RTS: ${rtsStats.rtsDone} | Belum RTS: ${rtsStats.rtsPending}${colHint ? ` · ${colHint}` : ''}</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table">
              <thead>
                <tr class="${headerClass}">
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
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>`;
    }

    function renderCategoryTable(label, orders, stats, columns, headerClass, titlePrefix = '') {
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
            <span>${escapeHtml(titlePrefix)}${label} (${orders.length}) · Sudah RTS: ${stats.rtsDone} | Belum RTS: ${stats.rtsPending}</span>
            <small>Kolom ${columns}</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table" aria-label="Pesanan ${escapeHtml(titlePrefix)}${label}">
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

    let bodyGridHtml = '';
    if (isSideBySide) {
      const tikCh = channelSets[0];
      const tokCh = channelSets[1];
      const types = ['INSTANT', 'SAME DAY', 'REGULER'];
      const totalSummaryRows = types.map((tp) => {
        const t1 = tikCh.rtsSummary.byType[tp];
        const t2 = tokCh.rtsSummary.byType[tp];
        return `
          <tr>
            <td class="font-bold">${tp}</td>
            <td class="text-center">${t1.total}</td>
            <td class="text-center">${t2.total}</td>
            <td class="text-center font-bold">${t1.total + t2.total}</td>
            <td class="text-center">${t1.rtsDone + t2.rtsDone}</td>
            <td class="text-center">${t1.rtsPending + t2.rtsPending}</td>
          </tr>`;
      }).join('');
      const combinedSummaryBox = `
        <div class="sheet-box" style="margin-bottom: 14px;">
          <div class="sheet-box-title hdr-total">
            <span>Total TikTok &amp; Tokped (${rts.total})</span>
            <small>Kolom BJ – BO · Gabungan</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table compact" aria-label="Total Gabungan TikTok dan Tokped">
              <thead>
                <tr>
                  <th class="hdr-green">Tipe Pengiriman</th>
                  <th class="hdr-green text-center">${escapeHtml(tikCh.label)}</th>
                  <th class="hdr-tokped text-center">${escapeHtml(tokCh.label)}</th>
                  <th class="hdr-total text-center">Total</th>
                  <th class="hdr-green text-center">Sudah RTS</th>
                  <th class="hdr-yellow text-center">Belum RTS</th>
                </tr>
              </thead>
              <tbody>
                ${totalSummaryRows}
                <tr class="sum-row">
                  <th scope="row">Total</th>
                  <td class="text-center font-bold">${tikCh.rtsSummary.total}</td>
                  <td class="text-center font-bold">${tokCh.rtsSummary.total}</td>
                  <td class="text-center font-bold cell-grand-total">${rts.total}</td>
                  <td class="text-center font-bold">${rts.rtsDone}</td>
                  <td class="text-center font-bold">${rts.rtsPending}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>`;

      const colBlocksHtml = channelSets.map((ch, idx) => {
        const baseCol = 2 + idx * 30;
        const colRange = (s, e) => `${colIndexToLetter(baseCol + s)} – ${colIndexToLetter(baseCol + e)}`;
        const hdrClass = ch.key === 'TOKPED' ? 'hdr-tokped' : 'hdr-green';
        const chMain = (ch.nomerPesananList || []).filter(matchOrder);
        const chInst = ch.ordersByType.INSTANT.filter(matchOrder);
        const chSd = ch.ordersByType['SAME DAY'].filter(matchOrder);
        const chReg = ch.ordersByType.REGULER.filter(matchOrder);
        const pfx = `${ch.label} · `;
        return `
          <div class="channel-col-stack">
            ${renderMasterTable(ch.label, chMain, ch.rtsSummary, hdrClass, `Kolom ${colRange(0, 6)}`)}
            ${showInstant ? renderCategoryTable('Instant', chInst, ch.rtsSummary.byType.INSTANT, colRange(8, 13), 'hdr-cyan', pfx) : ''}
            ${showSameDay ? renderCategoryTable('Same Day', chSd, ch.rtsSummary.byType['SAME DAY'], colRange(15, 20), 'hdr-yellow', pfx) : ''}
            ${showReguler ? renderCategoryTable('Reguler', chReg, ch.rtsSummary.byType.REGULER, colRange(22, 27), 'hdr-gray', pfx) : ''}
          </div>`;
      }).join('');
      bodyGridHtml = `${combinedSummaryBox}<div class="channel-side-by-side-grid">${colBlocksHtml}</div>`;
    } else {
      const filteredMain = data.nomerPesananList.filter(matchOrder);
      const filteredInstant = data.ordersByType.INSTANT.filter(matchOrder);
      const filteredSameDay = data.ordersByType['SAME DAY'].filter(matchOrder);
      const filteredReguler = data.ordersByType.REGULER.filter(matchOrder);
      const mainTitleLabel = data.platform === 'tiktok'
        ? (data.channelFilter === 'TOKPED' ? 'Tokped' : 'TikTok')
        : cfg.masterChannelPrefix(data.activeBrandLabel);
      const hdrClass = data.platform === 'tiktok' && data.channelFilter === 'TOKPED' ? 'hdr-tokped' : 'hdr-green';

      bodyGridHtml = `
        <div class="split-sheet-grid">
          ${renderMasterTable(mainTitleLabel, filteredMain, rts, hdrClass, 'Kolom B – H')}
          <div style="display:grid; gap:16px; min-width:0;">
            ${showInstant ? renderCategoryTable('Instant', filteredInstant, rts.byType.INSTANT, 'J – O', 'hdr-cyan') : ''}
            ${showSameDay ? renderCategoryTable('Same Day', filteredSameDay, rts.byType['SAME DAY'], 'Q – V', 'hdr-yellow') : ''}
            ${showReguler ? renderCategoryTable('Reguler', filteredReguler, rts.byType.REGULER, 'X – AC', 'hdr-gray') : ''}
          </div>
        </div>`;
    }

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

      ${bodyGridHtml}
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
    const types = ['INSTANT', 'SAME DAY', 'REGULER'];
    const typeHeadingClass = { INSTANT: 'hdr-cyan', 'SAME DAY': 'hdr-yellow', REGULER: 'hdr-gray' };
    const statusClassMap = {
      'on process': 'status-onprocess',
      done: 'status-done',
      dibatalkan: 'hdr-yellow'
    };

    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const sheetTitle = getBacklogSheetNameForData(data);
    const sides = channelSets
      ? channelSets.map((ch, idx) => ({
          key: ch.key,
          label: ch.label,
          hdrClass: ch.key === 'TOKPED' ? 'hdr-tokped' : 'hdr-green',
          colHint: idx === 0 ? 'Kolom B – J' : 'Kolom M – U',
          block: ch.tiktokDailyBlocks[0],
          openOrders: ch.nomerPesananList || []
        }))
      : [{
          key: 'SINGLE',
          label: '',
          hdrClass: 'hdr-green',
          colHint: 'Kolom B – J',
          block: data.tiktokDailyBlocks[0],
          openOrders: data.nomerPesananList || []
        }];

    function renderTopCheckpointCard(side) {
      const { block, openOrders, label, hdrClass } = side;
      const slotHeaders = block.slots
        .map((slot) => `<th class="text-center hdr-gray">${escapeHtml(slot.label)}</th>`)
        .join('') + '<th class="text-center hdr-yellow">Saat Ekspor</th>';
      const countCells = (type) => block.slots.map((slot, index) => {
        const count = slot.available ? block.counts[type][index] : null;
        return `<td class="text-center ${slot.available ? '' : 'cell-future'}">${count ?? ''}</td>`;
      }).join('') + `<td class="text-center font-bold">${block.openCounts[type] || 0}</td>`;

      const totalSlotCells = block.slots.map((slot, index) => {
        const sumVal = slot.available ? block.slotTotals[index] : null;
        return `<td class="text-center font-bold ${slot.available ? '' : 'cell-future'}">${sumVal ?? ''}</td>`;
      }).join('') + `<td class="text-center font-bold cell-grand-total">${openOrders.length}</td>`;

      const topBodyRows = types
        .map((type) => `<tr><td class="font-bold">${type}</td>${countCells(type)}</tr>`)
        .join('');
      const dateHeader = label ? `${label.toUpperCase()} · ${block.dateLabel}` : block.dateLabel;

      return `
        <div class="sheet-box">
          <div class="table-scroll">
            <table class="excel-table">
              <thead>
                <tr>
                  <th rowspan="2" class="${hdrClass}" style="min-width:140px">TYPE PENGIRIMAN</th>
                  <th colspan="${block.slots.length + 1}" class="text-center ${hdrClass}">${escapeHtml(dateHeader)}</th>
                </tr>
                <tr>${slotHeaders}</tr>
              </thead>
              <tbody>
                ${topBodyRows}
                <tr class="sum-row">
                  <th scope="row">Total</th>
                  ${totalSlotCells}
                </tr>
              </tbody>
            </table>
          </div>
        </div>`;
    }

    function renderTrackerCard(side, type) {
      const { block, label } = side;
      const slotHeaders = block.slots
        .map((slot) => `<th class="text-center hdr-gray">${escapeHtml(slot.label)}</th>`)
        .join('') + '<th class="text-center hdr-yellow">Saat Ekspor</th>';
      const trackers = block.invoiceTrackerRows.filter((tracker) => tracker.deliveryCategory === type);
      const rows = trackers.map((tracker) => {
        const statusCells = block.slots.map((slot, index) => {
          const status = slot.available ? tracker.statuses[index] : null;
          const statusClass = statusClassMap[status] || 'text-muted';
          return `<td class="text-center ${statusClass}">${escapeHtml(status ?? '')}</td>`;
        }).join('');
        const curStatus = tracker.currentStatus || '-';
        const curClass = statusClassMap[curStatus] || 'text-muted';
        return `
          <tr>
            <td class="mono" title="Dibuat ${escapeHtml(tracker.createdDisplay)} · Dikirim ${escapeHtml(tracker.shippedDisplay)}">
              ${escapeHtml(tracker.orderId)}
            </td>
            ${statusCells}
            <td class="text-center ${curClass}">${escapeHtml(curStatus)}</td>
          </tr>`;
      }).join('');
      const prefix = isSideBySide ? `${label.toUpperCase()} · ` : '';

      return `
        <div class="sheet-box">
          <div class="sheet-box-title ${typeHeadingClass[type]}">
            <span>${escapeHtml(prefix)}${type} (${trackers.length})</span>
            <small>${escapeHtml(block.dateShort)}</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table compact">
              <thead>
                <tr>
                  <th class="hdr-gray">Invoice</th>
                  ${slotHeaders}
                </tr>
              </thead>
              <tbody>${rows || `<tr><td colspan="${block.slots.length + 2}" class="empty-cell">Tidak ada invoice yang tercatat.</td></tr>`}</tbody>
            </table>
          </div>
        </div>`;
    }

    function renderPendingDetailCard(side) {
      const { openOrders, label, hdrClass, colHint } = side;
      const detailLabel = label ? `${label} (${openOrders.length})` : `${sheetTitle} (${openOrders.length})`;
      const pendingGroups = types.map((type) => {
        const rows = openOrders
          .filter((order) => order.deliveryCategory === type)
          .map((order) => `
            <tr>
              <td class="mono text-center">${escapeHtml(order.dateSlash)}</td>
              <td class="mono">${escapeHtml(order.orderId)}</td>
              <td><span class="wh-badge ${whBadgeClass(order.warehouseRegion)}">${escapeHtml(order.warehouseName)}</span></td>
              <td class="text-center">${renderTypeBadge(order.deliveryCategory)}</td>
              <td class="mono text-center">${escapeHtml(order.rtsDisplayLabel || order.rtsTs?.dateTimeDisplay || 'Belum RTS')}</td>
              <td class="text-center">${renderRtsStatusBadge(order)}</td>
              <td>${escapeHtml(order.orderStatus)}</td>
              <td>${escapeHtml(order.orderSubstatus || '-')}</td>
            </tr>`)
          .join('');
        return `
          <tbody>
            <tr><th scope="rowgroup" colspan="8" class="${typeHeadingClass[type]}">${type}</th></tr>
            ${rows || '<tr><td colspan="8" class="empty-cell">Belum ada pesanan terbuka yang tercatat.</td></tr>'}
          </tbody>`;
      }).join('');

      return `
        <div class="sheet-box">
          <div class="sheet-box-title ${hdrClass}">
            <span>Detail Pesanan Terbuka — ${escapeHtml(detailLabel)}</span>
            <small>${colHint}</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table">
              <thead>
                <tr class="hdr-gray">
                  <th class="text-center">Tanggal</th>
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
        </div>`;
    }

    const topSides = isSideBySide
      ? [
          ...sides,
          {
            key: 'TOTAL',
            label: 'Total',
            hdrClass: 'hdr-total',
            colHint: 'Kolom X – AB',
            block: data.tiktokDailyBlocks[0],
            openOrders: data.nomerPesananList || []
          }
        ]
      : sides;

    const contentHtml = isSideBySide
      ? `
        <div class="channel-triple-grid" style="margin-bottom: 16px;">
          ${topSides.map((s) => renderTopCheckpointCard(s)).join('')}
        </div>
        <div class="channel-side-by-side-grid" style="margin-bottom: 16px;">
          ${sides.map((s) => renderTrackerCard(s, 'INSTANT')).join('')}
        </div>
        <div class="channel-side-by-side-grid" style="margin-bottom: 16px;">
          ${sides.map((s) => renderTrackerCard(s, 'SAME DAY')).join('')}
        </div>
        <div class="channel-side-by-side-grid">
          ${sides.map((s) => renderPendingDetailCard(s)).join('')}
        </div>`
      : `
        <div style="margin-bottom: 18px;">
          ${renderTopCheckpointCard(sides[0])}
        </div>
        <div class="split-sheet-grid" style="margin-bottom: 18px;">
          ${renderTrackerCard(sides[0], 'INSTANT')}
          ${renderTrackerCard(sides[0], 'SAME DAY')}
        </div>
        ${renderPendingDetailCard(sides[0])}`;

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 2 · ${escapeHtml(sheetTitle)}</span>
        </div>
        <div class="toolbar-right">
          <label class="checkbox-inline" title="Ikut tampilkan pesanan Instant dan Same Day yang selesai di antara dua jam pengecekan">
            <input type="checkbox" id="chkInterSlotDone" ${state.includeInterSlotDone ? 'checked' : ''} />
            Tampilkan Instant/SD selesai di sela jam
          </label>
          <button type="button" class="btn-secondary" id="btnCopyTiktokTop">${UI_ICONS.copy}<span>Salin Tabel (TSV)</span></button>
        </div>
      </div>

      ${contentHtml}
    `;

    container.querySelector('#chkInterSlotDone').addEventListener('change', (e) => {
      state.includeInterSlotDone = e.target.checked;
      refreshAll();
    });

    container.querySelector('#btnCopyTiktokTop').addEventListener('click', copyBacklogTiktokTopTsv);
  }

  function renderTabRekapBacklog(container, data) {
    const cfg = getPageConfig(data.platform);
    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const warehouses = (data.activeWarehouses && data.activeWarehouses.length > 0)
      ? data.activeWarehouses
      : BASELINE_WAREHOUSE_KEYS.map((k) => KNOWN_WAREHOUSE_BY_KEY.get(k));
    const blockColWidth = warehouses.length + 8;

    let rowGroups = [];
    if (channelSets) {
      const perChannelBrands = channelSets.map((ch) => {
        const chBrands = ch.brandSummaries && ch.brandSummaries.length > 0
          ? ch.brandSummaries
          : [{ brand: data.activeBrandLabel, ...ch.activeSummary }];
        return chBrands.map((b) => ({
          ...b,
          titleHdrClass: ch.key === 'TOKPED' ? 'hdr-tokped' : 'yellow-hdr',
          subHdrClass: ch.key === 'TOKPED' ? 'hdr-tokped' : 'hdr-green',
          blockTitle:
            !b.brand || b.brand.toLowerCase() === DEFAULT_BRAND_NAME.toLowerCase()
              ? ch.label
              : `${ch.label} · ${b.brand}`,
          whColHeader: (whLabel) => `${ch.label} ${whLabel}`
        }));
      });
      const combinedBrands = data.brandSummaries && data.brandSummaries.length > 0
        ? data.brandSummaries
        : [{ brand: data.activeBrandLabel, ...data.activeSummary }];
      const brandCount = Math.max(...perChannelBrands.map((arr) => arr.length), 1);
      for (let i = 0; i < brandCount; i++) {
        const pair = perChannelBrands.map((arr) => arr[i]).filter(Boolean);
        let totalBlock = null;
        if (isSideBySide) {
          const comb = combinedBrands[i] || { brand: data.activeBrandLabel, ...data.activeSummary };
          const hasNamedBrand = comb.brand && comb.brand.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase();
          totalBlock = {
            ...comb,
            titleHdrClass: 'hdr-total',
            subHdrClass: 'hdr-green',
            blockTitle: hasNamedBrand ? `Total · ${comb.brand}` : 'Total TikTok & Tokped',
            whColHeader: (whLabel) => `Total ${whLabel}`
          };
        }
        rowGroups.push({ pair, totalBlock });
      }
      if (isSideBySide && brandCount > 1) {
        rowGroups.push({
          pair: channelSets.map((ch) => ({
            brand: 'Semua Brand',
            ...ch.activeSummary,
            titleHdrClass: ch.key === 'TOKPED' ? 'hdr-tokped' : 'yellow-hdr',
            subHdrClass: ch.key === 'TOKPED' ? 'hdr-tokped' : 'hdr-green',
            blockTitle: `${ch.label} · Semua Brand`,
            whColHeader: (whLabel) => `${ch.label} ${whLabel}`
          })),
          totalBlock: {
            brand: 'Semua Brand',
            ...data.activeSummary,
            titleHdrClass: 'hdr-total',
            subHdrClass: 'hdr-green',
            blockTitle: 'Total TikTok & Tokped',
            whColHeader: (whLabel) => `Total ${whLabel}`
          }
        });
      }
    } else {
      const singleBlocks = (data.brandSummaries.length > 0
        ? data.brandSummaries
        : [{ brand: data.activeBrandLabel, ...data.activeSummary }]
      ).map((b) => ({
        ...b,
        titleHdrClass: 'yellow-hdr',
        subHdrClass: 'hdr-green',
        blockTitle: b.brand,
        whColHeader: (whLabel) => cfg.warehouseColLabel(b.brand, whLabel)
      }));
      rowGroups = singleBlocks.map((b) => ({ pair: [b], totalBlock: null }));
    }

    const renderSingleSummaryCard = (summary, colIdxOffset) => {
      const blockTitle = summary.blockTitle || summary.brand;
      const bl = summary.backlogTotals;
      const cur = summary.currentDayRow;
      const tot = summary.totals;
      const startCol = 2 + colIdxOffset * (blockColWidth + 2);
      const endCol = startCol + blockColWidth - 1;
      const colHint = `Kolom ${colIndexToLetter(startCol)} – ${colIndexToLetter(endCol)}`;
      const whHeadersHtml = warehouses
        .map((wh) => `<th class="${summary.subHdrClass} text-center wh-col-hdr">${escapeHtml(summary.whColHeader(wh.label))}</th>`)
        .join('');
      const renderWhCells = (whMap, { dashZero = false, bold = false } = {}) =>
        warehouses
          .map((wh) => {
            const v = whMap[wh.key] || 0;
            return `<td class="text-center${bold ? ' font-bold' : ''}">${dashZero && v === 0 ? '-' : v}</td>`;
          })
          .join('');
      const rowsHtml = summary.rows
        .map(
          (r) => `
      <tr>
        <td class="text-center mono">${escapeHtml(r.dateSlash)}</td>
        <td>${escapeHtml(r.roleLabel)}</td>
        ${renderWhCells(r.byWh, { dashZero: true })}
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
      <div class="sheet-box-title ${summary.titleHdrClass}">
        <span>${escapeHtml(blockTitle)}</span>
        <small>${colHint} · H-${BACKLOG_DAYS_BACK} s/d ${data.isRefToday ? 'Hari Ini' : 'Tanggal Acuan'}</small>
      </div>
      <div class="table-scroll">
        <table class="excel-table${isSideBySide ? ' compact' : ''}">
          <thead>
            <tr>
              <th colspan="${2 + warehouses.length}" class="${summary.titleHdrClass} text-center">${escapeHtml(blockTitle)}</th>
              <th colspan="3" class="hdr-cyan text-center">Rincian Tipe Pengiriman</th>
              <th colspan="2" class="hdr-green text-center">Status RTS</th>
              <th rowspan="2" class="hdr-yellow text-center">Grand Total</th>
            </tr>
            <tr>
              <th class="${summary.subHdrClass} text-center">Date</th>
              <th class="${summary.subHdrClass} text-center">Keterangan</th>
              ${whHeadersHtml}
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
              <td>H-${BACKLOG_DAYS_BACK} s/d H-1</td>
              ${renderWhCells(bl.byWh)}
              <td class="text-center">${bl.INSTANT}</td>
              <td class="text-center">${bl['SAME DAY']}</td>
              <td class="text-center">${bl.REGULER}</td>
              <td class="text-center">${bl.rtsDone}</td>
              <td class="text-center">${bl.rtsPending}</td>
              <td class="text-center">${bl.total}</td>
            </tr>
            <tr class="subtotal-row">
              <td class="text-center">${data.isRefToday ? 'Pesanan Hari Ini' : 'Pesanan Hari Acuan'}</td>
              <td>${escapeHtml(cur.dateSlash)}</td>
              ${renderWhCells(cur.byWh)}
              <td class="text-center">${cur.INSTANT}</td>
              <td class="text-center">${cur['SAME DAY']}</td>
              <td class="text-center">${cur.REGULER}</td>
              <td class="text-center">${cur.rtsDone}</td>
              <td class="text-center">${cur.rtsPending}</td>
              <td class="text-center">${cur.total}</td>
            </tr>
            <tr class="sum-row">
              <td class="text-center font-bold">Jumlah</td>
              <td class="font-bold">H-${BACKLOG_DAYS_BACK} s/d H</td>
              ${renderWhCells(tot.byWh, { bold: true })}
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
    };

    const blocksHtml = rowGroups
      .map(({ pair, totalBlock }) => {
        if (isSideBySide && pair.length > 1) {
          const totalCardHtml = totalBlock ? renderSingleSummaryCard(totalBlock, 2) : '';
          return `
            <div class="channel-side-by-side-grid">${pair.map((s, idx) => renderSingleSummaryCard(s, idx)).join('')}</div>
            ${totalCardHtml}`;
        }
        return renderSingleSummaryCard(pair[0], 0);
      })
      .join('');

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 3 · Backlog</span>
        </div>
        <div class="toolbar-right">
          <button type="button" class="btn-secondary" id="btnDownloadEnesisReference">${UI_ICONS.download}<span>Unduh Excel (4 Sheet)</span></button>
        </div>
      </div>

      <div class="recap-blocks-stack">
        ${blocksHtml}
      </div>
    `;

    document.getElementById('btnDownloadEnesisReference').addEventListener('click', () => {
      downloadExcelOutput('4sheet');
    });
  }

  function renderTabInvoice(container, data) {
    const channelSets = getSideBySideChannels(data);
    const isSideBySide = Boolean(channelSets && channelSets.length > 1);
    const allBlocks = data.invoiceBlocks || [];
    const q = (state.invoiceSearchQuery || '').trim().toLowerCase();
    const whFilter = state.invoiceWhFilter || 'ALL';
    const whHeaderClass = {
      JKT: 'hdr-cyan',
      SBY: 'hdr-yellow',
      JOGJA: 'hdr-jogja',
      MAKASSAR: 'hdr-makassar',
      MEDAN: 'hdr-medan'
    };

    const matchOrder = (o) =>
      !q ||
      o.orderId.toLowerCase().includes(q) ||
      o.trackingId.toLowerCase().includes(q) ||
      o.warehouseName.toLowerCase().includes(q) ||
      (o.warehouseLabel || '').toLowerCase().includes(q) ||
      (o.subChannelLabel || '').toLowerCase().includes(q) ||
      o.dateSlash.includes(q) ||
      o.deliveryCategory.toLowerCase().includes(q);

    const visibleWhKeys = allBlocks
      .filter((b) => whFilter === 'ALL' || b.key === whFilter)
      .map((b) => b.key);

    const whOptionsHtml = [
      `<option value="ALL" ${whFilter === 'ALL' ? 'selected' : ''}>Semua Gudang (${data.nomerPesananList.length})</option>`,
      ...allBlocks.map(
        (b) => `<option value="${escapeHtml(b.key)}" ${whFilter === b.key ? 'selected' : ''}>${escapeHtml(b.label)} (${b.orders.length})</option>`
      )
    ].join('');

    const renderInvoiceCard = (blk, channelLabel, colHint) => {
      const filtered = blk.orders.filter(matchOrder);
      const hdrCls = whHeaderClass[blk.key] || 'green-hdr';
      const prefix = channelLabel ? `${channelLabel.toUpperCase()} · ` : '';
      const suffix = blk.rawNames.length > 0 ? ` · ${blk.rawNames.join(' / ')}` : '';
      const rowsHtml =
        filtered.length === 0
          ? `<tr><td colspan="8" class="empty-cell">Tidak ada invoice untuk gudang ${escapeHtml(blk.label)}.</td></tr>`
          : filtered
              .map(
                (o, i) => `
            <tr>
              <td class="col-num">${i + 1}</td>
              <td><span class="wh-badge ${whBadgeClass(o.warehouseRegion)}">${escapeHtml(o.warehouseName)}</span></td>
              <td class="mono text-center">${escapeHtml(o.dateSlash)}</td>
              <td class="mono">${escapeHtml(o.orderId)}</td>
              <td class="mono">${escapeHtml(o.trackingId || '-')}</td>
              <td class="text-center">${renderTypeBadge(o.deliveryCategory)}</td>
              <td class="cell-blank-input"></td>
              <td class="cell-blank-input"></td>
            </tr>`
              )
              .join('');

      return `
      <div class="sheet-box">
        <div class="sheet-box-title ${hdrCls}">
          <span>${escapeHtml(prefix)}GUDANG ${escapeHtml(blk.label.toUpperCase())}${escapeHtml(suffix)} (${filtered.length})</span>
          <small>${colHint}</small>
        </div>
        <div class="table-scroll">
          <table class="excel-table${isSideBySide ? ' compact' : ''}" aria-label="Invoice ${escapeHtml(prefix)}Gudang ${escapeHtml(blk.label)}">
            <thead>
              <tr class="hdr-gray">
                <th style="width:42px" class="text-center">No</th>
                <th>Gudang</th>
                <th class="text-center">Tanggal</th>
                <th>No. Invoice</th>
                <th>Nomor Barcode (Resi)</th>
                <th class="text-center">Tipe</th>
                <th class="text-center">Tanggal Diterima Gudang</th>
                <th class="text-center">Jam Diterima Gudang</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>`;
    };

    let blocksHtml = '';
    if (isSideBySide) {
      let grandTik = 0;
      let grandTok = 0;
      let grandResi = 0;
      const summaryRowsHtml = visibleWhKeys.map((whKey) => {
        const tikBlk = (channelSets[0].invoiceBlocks || []).find((b) => b.key === whKey);
        const tokBlk = (channelSets[1].invoiceBlocks || []).find((b) => b.key === whKey);
        const tikOrders = (tikBlk?.orders || []).filter(matchOrder);
        const tokOrders = (tokBlk?.orders || []).filter(matchOrder);
        const resiCnt = [...tikOrders, ...tokOrders].filter((o) => Boolean(o.trackingId && o.trackingId !== '-')).length;
        const label = tikBlk?.label || tokBlk?.label || whKey;
        grandTik += tikOrders.length;
        grandTok += tokOrders.length;
        grandResi += resiCnt;
        return `
          <tr>
            <td class="font-bold">${escapeHtml(label)}</td>
            <td class="text-center">${tikOrders.length}</td>
            <td class="text-center">${tokOrders.length}</td>
            <td class="text-center font-bold">${tikOrders.length + tokOrders.length}</td>
            <td class="text-center">${resiCnt}</td>
          </tr>`;
      }).join('');

      const invoiceTotalCard = `
        <div class="sheet-box">
          <div class="sheet-box-title hdr-total">
            <span>TOTAL INVOICE PER GUDANG (TIKTOK + TOKPED)</span>
            <small>Kolom V – AA · Gabungan</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table compact" aria-label="Total Invoice per Gudang">
              <thead>
                <tr>
                  <th class="hdr-green">Gudang</th>
                  <th class="hdr-green text-center">${escapeHtml(channelSets[0].label)}</th>
                  <th class="hdr-tokped text-center">${escapeHtml(channelSets[1].label)}</th>
                  <th class="hdr-total text-center">Total Invoice</th>
                  <th class="hdr-gray text-center">Barcode Terisi</th>
                </tr>
              </thead>
              <tbody>
                ${summaryRowsHtml}
                <tr class="sum-row">
                  <th scope="row">Total Semua</th>
                  <td class="text-center font-bold">${grandTik}</td>
                  <td class="text-center font-bold">${grandTok}</td>
                  <td class="text-center font-bold cell-grand-total">${grandTik + grandTok}</td>
                  <td class="text-center font-bold">${grandResi}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>`;

      const warehousePairsHtml = visibleWhKeys.map((whKey) => {
        const pairCards = channelSets.map((ch, idx) => {
          const blk = (ch.invoiceBlocks || []).find((b) => b.key === whKey);
          if (!blk) return '';
          const colHint = idx === 0 ? 'Kolom B – I' : 'Kolom L – S';
          return renderInvoiceCard(blk, ch.label, colHint);
        }).join('');
        return `<div class="channel-side-by-side-grid">${pairCards}</div>`;
      }).join('');

      blocksHtml = `${invoiceTotalCard}${warehousePairsHtml}`;
    } else {
      const singleLabel = channelSets && channelSets.length === 1 ? channelSets[0].label : '';
      const visibleBlocks = allBlocks.filter((b) => whFilter === 'ALL' || b.key === whFilter);
      blocksHtml = visibleBlocks
        .map((blk) => renderInvoiceCard(blk, singleLabel, 'Kolom B – I'))
        .join('');
    }

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 4 · Invoice</span>
          <input
            type="search"
            id="searchInvoiceInput"
            class="search-input"
            placeholder="Cari Invoice / Barcode / Gudang..."
            value="${escapeHtml(state.invoiceSearchQuery)}"
          />
        </div>
        <div class="toolbar-right">
          <label class="mini-label">Gudang
            <select id="selInvoiceWhFilter">${whOptionsHtml}</select>
          </label>
          <button type="button" class="btn-secondary" id="btnCopyInvoiceTsv">${UI_ICONS.copy}<span>Salin Tabel (TSV)</span></button>
          <button type="button" class="btn-secondary" id="btnDownloadInvoiceExcel">${UI_ICONS.download}<span>Unduh Excel (4 Sheet)</span></button>
        </div>
      </div>

      <div class="recap-blocks-stack">
        ${blocksHtml}
      </div>
    `;

    document.getElementById('searchInvoiceInput').addEventListener('input', (e) => {
      state.invoiceSearchQuery = e.target.value;
      renderTabInvoice(container, data);
      const inp = document.getElementById('searchInvoiceInput');
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    });

    document.getElementById('selInvoiceWhFilter').addEventListener('change', (e) => {
      state.invoiceWhFilter = e.target.value;
      renderTabInvoice(container, data);
    });

    document.getElementById('btnCopyInvoiceTsv').addEventListener('click', copyInvoiceTsv);
    document.getElementById('btnDownloadInvoiceExcel').addEventListener('click', () => {
      downloadExcelOutput('4sheet');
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
    if (state.activeTab === 'backlog-tiktok' && state.computed.tiktokDailyBlocks[0]?.dateKey !== today) {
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
        const targetPage = VALID_BACKLOG_PAGES.has(parsed.platform) ? parsed.platform : 'tiktok';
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
        showToast(`${loadedCount} file berhasil diproses (H-${BACKLOG_DAYS_BACK} s/d H).`);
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
    if (VALID_BACKLOG_PAGES.has(initialHash) || initialHash === 'auto-po') {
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

    document.querySelectorAll('.channel-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        const nextCh = pill.getAttribute('data-channel');
        if (nextCh && nextCh !== state.channelFilter) {
          state.channelFilter = nextCh;
          refreshAll();
        }
      });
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
        if ((VALID_BACKLOG_PAGES.has(nextHash) || nextHash === 'auto-po') && nextHash !== activePage) {
          setActivePage(nextHash, { updateHash: false });
        }
      });
    }

    document.addEventListener('visibilitychange', refreshTiktokDate);
    setInterval(refreshTiktokDate, 10_000);
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();

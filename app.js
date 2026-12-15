/**
 * Aplikasi Pemroses Backlog Order TikTok & Tokopedia (Multi-Brand)
 * - Membaca 1 atau banyak file export Excel/CSV TikTok Seller Center (template OrderSKUList)
 * - Mengecek otomatis 2 hari ke belakang s/d tanggal acuan (H-2, H-1, H)
 * - Menghasilkan:
 *   1. Sheet "Nomer pesanan" (semua pesanan, daftar Instant dan Same Day, serta RTS Time)
 *   2. Sheet "BACK LOG TIKTOK" (jam 8:00, 11:00, 16:00 dan riwayat invoice per tipe pengiriman)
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

  // Application State
  const state = {
    files: [], // { id, name, brand, rowCount, uniqueOrders, exportTs, exportLabel, ordersMap, fileSignature }
    refDateKey: '', // 'YYYY-MM-DD'
    autoRefDate: true,
    activeTab: 'nomer-pesanan', // 'nomer-pesanan' | 'backlog-tiktok' | 'rekap-backlog'
    brandFilter: 'ALL',
    sameDayMode: 'instant_sameday', // 'instant_sameday' | 'sameday_only'
    includeInterSlotDone: false, // Tampilkan juga Instant/SameDay yang masuk & selesai di sela jam checkpoint
    includeOlderThanH2: false, // Ikutsertakan order To ship yang lebih lama dari H-2 pada Nomer pesanan
    exportFormat: '3sheet', // '3sheet' (Nomer pesanan + BACK LOG TIKTOK + Backlog) | '2sheet' (Nomer pesanan + BACK LOG TIKTOK) | 'enesis_orig' (Backlog + Nomer pesanan)
    searchQuery: '',
    computed: null
  };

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

  function getOutputExcelFilename(nowMs = Date.now()) {
    return `Backlog Marketplace ${formatDateFullId(getTodayWibDateKey(nowMs))}.xlsx`;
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
      .replace(/\b\d{4}[\-_]\d{2}[\-_]\d{2}(?:[\-_\s]+\d{2}[_\-:]\d{2}(?:[_\-:]\d{2})?)?\b/g, ' ')
      .replace(/\b\d{1,2}[\s\-_]*(?:jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|agu(?:stus)?|sep(?:tember)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)[\s\-_]*(?:\d{2,4})?\b/gi, ' ')
      .replace(/\b(?:all\s*orders?|semua\s*pesanan|to\s*ship|perlu\s*dikirim|orderskulist|backlog|marketplace|tiktok|tokopedia|shop|export|orders?|pesanan|data|rekap|copy|final|revisi|synthetic|test)\b/gi, ' ')
      .replace(/\(\s*\d+\s*\)/g, ' ')
      .replace(/[_\-]+/g, ' ')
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

  function findTargetSheetAndHeader(workbook) {
    // Prioritaskan tab bernama OrderSKUList
    const names = workbook.SheetNames || [];
    let candidates = [];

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
          headerMap['nomor pesanan'] !== undefined ||
          headerMap['no pesanan'] !== undefined ||
          headerMap['invoice'] !== undefined;
        const hasStatus =
          headerMap['order status'] !== undefined ||
          headerMap['status pesanan'] !== undefined;

        if (hasOrderId && hasStatus) {
          const isOrderSkuList = name.trim().toLowerCase() === 'orderskulist';
          const rowSpan = range.e.r - r;
          candidates.push({
            sheetName: name,
            sheet,
            range,
            headerRow: r,
            headerMap,
            isOrderSkuList,
            rowSpan
          });
          break;
        }
      }
    }

    if (candidates.length === 0) {
      throw new Error(
        'Tidak ditemukan sheet template Order TikTok (kolom "Order ID" dan "Order Status"). Pastikan file berasal dari Export Order TikTok Seller Center.'
      );
    }

    // Urutkan: OrderSKUList selalu menang, lalu jumlah baris terbanyak
    candidates.sort((a, b) => {
      if (a.isOrderSkuList !== b.isOrderSkuList) return a.isOrderSkuList ? -1 : 1;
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

  function parseWorkbookBuffer(arrayBuffer, filename, brandOverride) {
    const isCsv = /\.csv$/i.test(filename);
    const workbook = XLSX.read(arrayBuffer, {
      type: 'array',
      raw: isCsv, // Penting untuk CSV agar 18-digit Order ID tidak dikonversi ke float!
      cellDates: false
    });

    const target = findTargetSheetAndHeader(workbook);
    const { sheet, range, headerRow, headerMap, sheetName } = target;

    const cols = {
      orderId: pickCol(headerMap, ['order id', 'nomor pesanan', 'no pesanan', 'invoice']),
      orderStatus: pickCol(headerMap, ['order status', 'status pesanan']),
      orderSubstatus: pickCol(headerMap, ['order substatus', 'substatus pesanan']),
      createdTime: pickCol(headerMap, ['created time', 'waktu dibuat', 'tanggal dibuat']),
      dateOnly: pickCol(headerMap, ['date', 'tanggal']),
      paidTime: pickCol(headerMap, ['paid time', 'waktu pembayaran', 'waktu dibayar']),
      rtsTime: pickCol(headerMap, ['rts time', 'waktu rts']),
      shippedTime: pickCol(headerMap, ['shipped time', 'waktu pengiriman', 'waktu dikirim']),
      deliveredTime: pickCol(headerMap, ['delivered time', 'waktu diterima']),
      cancelledTime: pickCol(headerMap, ['cancelled time', 'canceled time', 'waktu pembatalan']),
      warehouse: pickCol(headerMap, ['warehouse name', 'nama gudang', 'warehouse']),
      trackingId: pickCol(headerMap, ['tracking id', 'nomor resi', 'no resi', 'resi']),
      deliveryOption: pickCol(headerMap, ['delivery option', 'opsi pengiriman', 'tipe pengiriman']),
      shippingProvider: pickCol(headerMap, ['shipping provider name', 'jasa kirim', 'kurir']),
      productName: pickCol(headerMap, ['product name', 'nama produk']),
      sellerSku: pickCol(headerMap, ['seller sku', 'sku penjual']),
      brandCol: pickCol(headerMap, ['brand', 'merek', 'nama brand', 'shop name', 'store name', 'nama toko', 'seller name']),
      quantity: pickCol(headerMap, ['quantity', 'jumlah']),
      orderChannel: pickCol(headerMap, ['order channel', 'kanal pesanan']),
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

      const paidTs = cols.paidTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.paidTime)) : null;
      const rtsTs = cols.rtsTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.rtsTime)) : null;
      const shippedTs = cols.shippedTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.shippedTime)) : null;
      const cancelledTs = cols.cancelledTime >= 0 ? parseTikTokDateTime(getCellRawOrString(sheet, r, cols.cancelledTime)) : null;

      for (const ts of [createdTs, paidTs, rtsTs, shippedTs, cancelledTs]) {
        if (ts && (!maxObservedTs || ts.epochMs > maxObservedTs.epochMs)) {
          maxObservedTs = ts;
        }
      }

      const orderSubstatus = cols.orderSubstatus >= 0 ? getCellString(sheet, r, cols.orderSubstatus) : '';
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
        ordersMap.set(orderId, {
          orderId,
          orderStatus,
          orderSubstatus,
          isToShip: isToShipStatus(orderStatus),
          createdTs,
          dateKey: createdTs.dateKey,
          dateSlash: createdTs.dateSlash,
          paidTs,
          rtsTs,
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
        dateKey,
        dateShort,
        dateSlash: formatDateSlash(dateKey),
        dateLabel: dateShort + (isReminder ? ' · Reminder gudang' : ' · Backlog'),
        isReminder,
        slots,
        counts,
        invoiceTrackerRows,
        pendingOrders,
        pendingCount: dayOrders.length ? pendingOrders.length : null
      };
    });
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

    const priorityOrdersByType = {
      'SAME DAY': nomerPesananList.filter((order) => order.deliveryCategory === 'SAME DAY'),
      INSTANT: state.sameDayMode === 'sameday_only'
        ? []
        : nomerPesananList.filter((order) => order.deliveryCategory === 'INSTANT')
    };

    // ==================== REKAP JKT / SBY PER TANGGAL (H-2, H-1, H) ====================
    function buildBrandSummary(ordersList) {
      const rows = checkDates.map((dk) => ({
        dateKey: dk,
        dateSlash: formatDateSlash(dk),
        JKT: 0,
        SBY: 0,
        INSTANT: 0,
        'SAME DAY': 0,
        REGULER: 0,
        total: 0
      }));
      const idxByDate = new Map(checkDates.map((dk, i) => [dk, i]));

      for (const ord of ordersList) {
        if (!ord.isToShip) continue;
        const idx = idxByDate.get(ord.dateKey);
        if (idx === undefined) continue;
        rows[idx][ord.warehouseRegion] += 1;
        rows[idx][ord.deliveryCategory] += 1;
        rows[idx].total += 1;
      }

      const totals = rows.reduce(
        (acc, r) => {
          acc.JKT += r.JKT;
          acc.SBY += r.SBY;
          acc.INSTANT += r.INSTANT;
          acc['SAME DAY'] += r['SAME DAY'];
          acc.REGULER += r.REGULER;
          acc.total += r.total;
          return acc;
        },
        { JKT: 0, SBY: 0, INSTANT: 0, 'SAME DAY': 0, REGULER: 0, total: 0 }
      );

      return { rows, totals };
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
    // Stempel waktu dalam file menggunakan jam WIB yang direpresentasikan sebagai UTC.
    const nowWibMs = Date.now() + WIB_OFFSET_MS;
    const tiktokCutoffMs = Math.min(nowWibMs, tiktokSnapshot?.epochMs ?? -Infinity);
    const cutoffIso = tiktokSnapshot ? new Date(tiktokCutoffMs).toISOString() : '';
    const tiktokDailyBlocks = buildTiktokDailyBlocks(activeOrdersIter, nowWibMs, tiktokCutoffMs);

    state.computed = {
      refDateKey,
      refDateFullId: formatDateFullId(refDateKey),
      refDateSlash: formatDateSlash(refDateKey),
      checkDates,
      periodLabel: `${formatDateSlash(checkDates[0])} s/d ${formatDateSlash(checkDates[2])} (H-2 s/d H)`,
      latestExportLabel: latestExportTs ? latestExportTs.dateTimeDisplay : '-',
      activeBrandLabel,
      warehouseSummaryLabel: warehouseNames.length > 0 ? warehouseNames.slice(0, 3).join(' · ') : 'Gudang JKT & SBY',
      totalUniqueAllStatuses: activeOrdersIter.length,
      nomerPesananList,
      priorityOrdersByType,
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

  function buildSheetNomerPesanan(wb, data) {
    const ws = wb.addWorksheet('Nomer pesanan');
    ws.views = [{ state: 'frozen', ySplit: 2 }];

    const brandTitle = `Tiktok & Tokopedia ${data.activeBrandLabel}`;

    ws.getCell('B1').value = brandTitle;
    ws.getCell('B1').font = { name: 'Calibri', size: 11, bold: true };
    ws.getCell('B1').fill = fillSolid('FFD9EAD3');

    const leftHeaders = [
      { col: 'B', text: 'Invoice' },
      { col: 'C', text: 'Resi' },
      { col: 'D', text: 'Warehouse' },
      { col: 'E', text: 'Date' },
      { col: 'J', text: 'RTS Time (Invoice)' }
    ];
    const sameDayHeaders = [
      { col: 'F', text: 'Same Day ID' },
      { col: 'G', text: 'Resi' },
      { col: 'H', text: 'Date' },
      { col: 'I', text: 'Warehouse' },
      { col: 'K', text: 'RTS Time (Same Day)' }
    ];
    const instantHeaders = [
      { col: 'L', text: 'Instant ID' },
      { col: 'M', text: 'Resi' },
      { col: 'N', text: 'Date' },
      { col: 'O', text: 'Warehouse' },
      { col: 'P', text: 'RTS Time (Instant)' }
    ];

    function writeHeader(cell, text, color) {
      cell.value = text;
      cell.font = { name: 'Calibri', size: 11, bold: true };
      cell.fill = fillSolid(color);
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    function writeHeaders(headers, color) {
      headers.forEach(({ col, text }) => writeHeader(ws.getCell(`${col}2`), text, color));
    }

    ws.mergeCells('F1:I1');
    ws.mergeCells('L1:P1');
    writeHeader(ws.getCell('F1'), 'Same Day', 'FFFFF2CC');
    writeHeader(ws.getCell('L1'), 'Instant', 'FFD0E0E3');
    writeHeaders(leftHeaders, 'FFD9EAD3');
    writeHeaders(sameDayHeaders, 'FFFFF2CC');
    writeHeaders(instantHeaders, 'FFD0E0E3');

    function writeRtsTime(address, timestamp) {
      const cell = ws.getCell(address);
      // epochMs menyimpan jam lokal dari ekspor dalam komponen UTC.
      cell.value = timestamp ? new Date(timestamp.epochMs) : null;
      cell.numFmt = 'dd/mm/yyyy hh:mm:ss';
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'center' };
    }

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

      const cDt = ws.getCell(`E${r}`);
      cDt.value = ord.dateSlash;
      cDt.numFmt = '@';
      cDt.border = THIN_BORDER;
      cDt.alignment = { horizontal: 'center' };

      writeRtsTime(`J${r}`, ord.rtsTs);
    });

    function writePriorityOrders(orders, headers) {
      orders.forEach((order, index) => {
        const row = index + 3;
        const values = [String(order.orderId), String(order.trackingId || ''), order.dateSlash, order.warehouseName];
        values.forEach((value, index) => {
          const cell = ws.getCell(`${headers[index].col}${row}`);
          cell.value = value;
          cell.border = THIN_BORDER;
          if (index < 3) cell.numFmt = '@';
          if (index === 2) cell.alignment = { horizontal: 'center' };
        });
        writeRtsTime(`${headers[4].col}${row}`, order.rtsTs);
      });
    }
    writePriorityOrders(data.priorityOrdersByType['SAME DAY'], sameDayHeaders);
    writePriorityOrders(data.priorityOrdersByType.INSTANT, instantHeaders);

    ws.columns = [
      { width: 4 },  // A
      { width: 24 }, // B Invoice
      { width: 28 }, // C Resi
      { width: 22 }, // D Warehouse
      { width: 14 }, // E Date
      { width: 24 }, // F Same Day ID
      { width: 28 }, // G Resi
      { width: 14 }, // H Date
      { width: 22 }, // I Warehouse
      { width: 24 }, // J RTS Time (Invoice)
      { width: 24 }, // K RTS Time (Same Day)
      { width: 24 }, // L Instant ID
      { width: 28 }, // M Resi
      { width: 14 }, // N Date
      { width: 22 }, // O Warehouse
      { width: 24 }  // P RTS Time (Instant)
    ];
  }

  function buildSheetBacklogTiktok(wb, data) {
    const ws = wb.addWorksheet('BACK LOG TIKTOK');

    // ==================== BAGIAN ATAS (BARIS 2-6): MATRIKS RINGKASAN HARIAN ====================
    ws.mergeCells('B2:B3');
    const hdrType = ws.getCell('B2');
    hdrType.value = 'TYPE PENGIRIMAN';
    hdrType.font = { name: 'Arial', size: 10, bold: true };
    hdrType.fill = fillSolid('FFD9EAD3');
    hdrType.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getCell('B2').border = THIN_BORDER;
    ws.getCell('B3').border = THIN_BORDER;

    const types = ['INSTANT', 'SAME DAY', 'REGULER'];
    types.forEach((t, i) => {
      const cell = ws.getCell(4 + i, 2);
      cell.value = t;
      cell.font = { name: 'Arial', size: 10, bold: true };
      cell.border = THIN_BORDER;
    });

    data.tiktokDailyBlocks.forEach((blk, dIdx) => {
      const startCol = 3 + dIdx * 3; // C=3, F=6, I=9
      ws.mergeCells(2, startCol, 2, startCol + 2);
      const dCell = ws.getCell(2, startCol);
      dCell.value = blk.dateLabel;
      dCell.font = { name: 'Arial', size: 10, bold: true };
      dCell.fill = fillSolid(blk.isReminder ? 'FFFFF2CC' : 'FFD9EAD3');
      dCell.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = startCol; c <= startCol + 2; c++) {
        ws.getCell(2, c).border = THIN_BORDER;
      }

      blk.slots.forEach((slot, sIdx) => {
        const col = startCol + sIdx;
        const tCell = ws.getCell(3, col);
        tCell.value = slot.label;
        tCell.font = { name: 'Arial', size: 10, bold: true };
        tCell.fill = fillSolid('FFEFEFEF');
        tCell.alignment = { horizontal: 'center', vertical: 'middle' };
        tCell.border = THIN_BORDER;

        types.forEach((tp, tIdx) => {
          const vCell = ws.getCell(4 + tIdx, col);
          vCell.value = blk.counts[tp][sIdx];
          vCell.font = { name: 'Arial', size: 10 };
          vCell.alignment = { horizontal: 'center', vertical: 'middle' };
          vCell.border = THIN_BORDER;
        });
      });

      ws.mergeCells(7, startCol, 7, startCol + 2);
      const pendingCell = ws.getCell(7, startCol);
      pendingCell.value = blk.pendingCount;
      pendingCell.font = { bold: true };
      pendingCell.alignment = { horizontal: 'center' };
      pendingCell.border = THIN_BORDER;
    });

    ws.getCell('B7').value = 'Sisa saat ekspor';
    ws.getCell('B7').font = { bold: true };
    ws.getCell('B7').border = THIN_BORDER;
    ws.mergeCells('B8:N8');
    ws.getCell('B8').value = data.tiktokCutoffLabel
      ? `Batas data checkpoint ${data.tiktokCutoffLabel} WIB`
      : 'Belum ada waktu ekspor untuk memverifikasi checkpoint';
    ws.mergeCells('B9:N9');
    ws.getCell('B9').value = TIKTOK_TOMORROW_REMINDER;

    const typeFill = { INSTANT: 'FFD0E0E3', 'SAME DAY': 'FFFFF2CC', REGULER: 'FFEFEFEF' };
    const statusFill = { 'on process': 'FFFFF2CC', done: 'FFD9EAD3', dibatalkan: 'FFF4CCCC' };
    const writeSectionLabel = (row, endCol, value, fill) => {
      ws.mergeCells(row, 2, row, endCol);
      const cell = ws.getCell(row, 2);
      cell.value = value;
      cell.font = { name: 'Arial', size: 10, bold: Boolean(fill), italic: !fill };
      cell.border = THIN_BORDER;
      if (fill) cell.fill = fillSolid(fill);
    };
    const writeDetailRow = (row, values, { header = false, invoice = false } = {}) => {
      values.forEach((value, index) => {
        const cell = ws.getCell(row, 2 + index);
        const color = header ? 'FFEFEFEF' : invoice && index > 0 ? statusFill[value] : null;
        cell.value = value;
        cell.font = { name: 'Arial', size: 10, bold: header || (!invoice && index === 0) || Boolean(color) };
        cell.border = THIN_BORDER;
        if (index > 0) cell.alignment = { horizontal: 'center', vertical: 'middle' };
        if (invoice && index === 0) cell.numFmt = '@';
        if (color) cell.fill = fillSolid(color);
      });
    };

    ws.columns = [{ width: 4 }, { width: 23 }, ...Array.from({ length: 12 }, () => ({ width: 12 }))];
    let row = 11;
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

    writeSectionLabel(row++, 14, 'Status pesanan saat ekspor', 'FFD9EAD3');

    const statusColumns = [
      [2, 2, 'Tanggal pesanan'], [3, 4, 'Kelompok'], [5, 6, 'Invoice'],
      [7, 8, 'Gudang'], [9, 9, 'Tipe'], [10, 11, 'Status'], [12, 14, 'Substatus']
    ];
    const writeStatusRow = (row, values, isHeader) => {
      statusColumns.forEach(([first, last], i) => {
        if (first !== last) ws.mergeCells(row, first, row, last);
        const cell = ws.getCell(row, first);
        cell.value = values[i];
        cell.border = THIN_BORDER;
        if (isHeader) {
          cell.font = { bold: true };
          cell.fill = fillSolid('FFEFEFEF');
        } else if (i === 2) {
          cell.numFmt = '@';
        }
      });
    };
    for (const type of types) {
      writeSectionLabel(row++, 14, type, typeFill[type]);
      writeStatusRow(row++, statusColumns.map((column) => column[2]), true);
      const sectionFirstRow = row;
      for (const block of data.tiktokDailyBlocks) {
        for (const order of block.pendingOrders) {
          if (order.deliveryCategory !== type) continue;
          writeStatusRow(row++, [
            block.dateSlash, block.isReminder ? 'Reminder gudang' : 'Backlog',
            String(order.orderId), order.warehouseName, order.deliveryCategory,
            order.orderStatus, order.orderSubstatus || null
          ], false);
        }
      }
      if (row === sectionFirstRow) writeSectionLabel(row++, 14, 'Belum ada pesanan terbuka yang tercatat.');
      row++;
    }
  }

  function buildSheetRekapBacklog(wb, data) {
    const ws = wb.addWorksheet('Backlog');
    const blocks = data.brandSummaries.length > 0
      ? data.brandSummaries
      : [{ brand: data.activeBrandLabel, ...data.activeSummary }];

    let nextRow = 1;

    blocks.forEach((summary) => {
      const brand = summary.brand;
      const topRow = nextRow;
      const hdrRow = topRow + 1;
      const startR = topRow + 2;
      const endR = startR + summary.rows.length - 1;
      const sumR = endR + 1;

      ws.mergeCells(`B${topRow}:D${topRow}`);
      ws.getCell(`B${topRow}`).value = brand;
      ws.getCell(`B${topRow}`).font = { name: 'Calibri', size: 11, bold: true };
      ws.getCell(`B${topRow}`).fill = fillSolid('FFFFF2CC');
      ws.getCell(`B${topRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
      ['B', 'C', 'D'].forEach((col) => (ws.getCell(`${col}${topRow}`).border = THIN_BORDER));

      ws.mergeCells(`E${topRow}:E${hdrRow}`);
      ws.getCell(`E${topRow}`).value = 'Grand Total';
      ws.getCell(`E${topRow}`).font = { name: 'Calibri', size: 11, bold: true };
      ws.getCell(`E${topRow}`).fill = fillSolid('FFFFF2CC');
      ws.getCell(`E${topRow}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getCell(`E${topRow}`).border = THIN_BORDER;
      ws.getCell(`E${hdrRow}`).border = THIN_BORDER;

      [
        { col: 'B', text: 'Date' },
        { col: 'C', text: `Tiktok ${brand} & Tokopedia ${brand} JKT` },
        { col: 'D', text: `Tiktok ${brand} & Tokopedia ${brand} SBY` }
      ].forEach((h) => {
        const c = ws.getCell(`${h.col}${hdrRow}`);
        c.value = h.text;
        c.font = { name: 'Calibri', size: 10, bold: true };
        c.fill = fillSolid('FFD9EAD3');
        c.border = THIN_BORDER;
        c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      });
      ws.getRow(hdrRow).height = 30;

      summary.rows.forEach((rObj, idx) => {
        const r = startR + idx;
        const cDate = ws.getCell(`B${r}`);
        cDate.value = rObj.dateSlash;
        cDate.numFmt = '@';
        cDate.border = THIN_BORDER;
        cDate.alignment = { horizontal: 'center' };

        const cJkt = ws.getCell(`C${r}`);
        cJkt.value = rObj.JKT;
        cJkt.numFmt = '#,##0;-#,##0;"-"';
        cJkt.border = THIN_BORDER;
        cJkt.alignment = { horizontal: 'center' };

        const cSby = ws.getCell(`D${r}`);
        cSby.value = rObj.SBY;
        cSby.numFmt = '#,##0;-#,##0;"-"';
        cSby.border = THIN_BORDER;
        cSby.alignment = { horizontal: 'center' };

        const cTot = ws.getCell(`E${r}`);
        cTot.value = { formula: `SUM(C${r}:D${r})`, result: rObj.total };
        cTot.numFmt = '#,##0';
        cTot.border = THIN_BORDER;
        cTot.alignment = { horizontal: 'center' };
      });

      ws.getCell(`B${sumR}`).value = 'Jumlah';
      ws.getCell(`B${sumR}`).font = { bold: true };
      ws.getCell(`B${sumR}`).border = THIN_BORDER;

      const cSumJkt = ws.getCell(`C${sumR}`);
      cSumJkt.value = { formula: `SUM(C${startR}:C${endR})`, result: summary.totals.JKT };
      cSumJkt.numFmt = '#,##0';
      cSumJkt.font = { bold: true };
      cSumJkt.border = THIN_BORDER;
      cSumJkt.alignment = { horizontal: 'center' };

      const cSumSby = ws.getCell(`D${sumR}`);
      cSumSby.value = { formula: `SUM(D${startR}:D${endR})`, result: summary.totals.SBY };
      cSumSby.numFmt = '#,##0';
      cSumSby.font = { bold: true };
      cSumSby.border = THIN_BORDER;
      cSumSby.alignment = { horizontal: 'center' };

      const cSumTot = ws.getCell(`E${sumR}`);
      cSumTot.value = { formula: `SUM(E${startR}:E${endR})`, result: summary.totals.total };
      cSumTot.numFmt = '#,##0';
      cSumTot.font = { bold: true };
      cSumTot.fill = fillSolid('FFF4CCCC');
      cSumTot.border = THIN_BORDER;
      cSumTot.alignment = { horizontal: 'center' };

      nextRow = sumR + 2;
    });

    ws.columns = [
      { width: 4 },  // A
      { width: 15 }, // B Date
      { width: 32 }, // C JKT
      { width: 32 }, // D SBY
      { width: 16 }  // E Grand Total
    ];
  }

  async function downloadExcelOutput(modeOverride) {
    const data = computeBacklogData();
    if (!data) return;

    const mode = modeOverride || state.exportFormat;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Backlog Marketplace';
    wb.created = new Date();

    if (mode === '2sheet') {
      // Sheet 1: Nomer pesanan, Sheet 2: BACK LOG TIKTOK
      buildSheetNomerPesanan(wb, data);
      buildSheetBacklogTiktok(wb, data);
    } else if (mode === 'enesis_orig') {
      // Format asli Backlog Enesis: Sheet 1 Backlog, Sheet 2 Nomer pesanan
      buildSheetRekapBacklog(wb, data);
      buildSheetNomerPesanan(wb, data);
    } else {
      // Default lengkap: Sheet 1 Nomer pesanan, Sheet 2 BACK LOG TIKTOK, Sheet 3 Backlog
      buildSheetNomerPesanan(wb, data);
      buildSheetBacklogTiktok(wb, data);
      buildSheetRekapBacklog(wb, data);
    }

    const buffer = await wb.xlsx.writeBuffer();
    const filename = getOutputExcelFilename();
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
    const sameDayOrders = data.priorityOrdersByType['SAME DAY'];
    const instantOrders = data.priorityOrdersByType.INSTANT;
    const maxLen = Math.max(data.nomerPesananList.length, sameDayOrders.length, instantOrders.length);
    const rows = [
      [`Tiktok & Tokopedia ${data.activeBrandLabel}`, '', '', '', 'Same Day', '', '', '', '', '', 'Instant', '', '', '', ''],
      [
        'Invoice', 'Resi', 'Warehouse', 'Date', 'Same Day ID', 'Resi', 'Date', 'Warehouse',
        'RTS Time (Invoice)', 'RTS Time (Same Day)', 'Instant ID', 'Resi', 'Date', 'Warehouse', 'RTS Time (Instant)'
      ]
    ];
    for (let i = 0; i < maxLen; i++) {
      const l = data.nomerPesananList[i];
      const r = sameDayOrders[i];
      const instant = instantOrders[i];
      rows.push([
        l ? `'${l.orderId}` : '',
        l ? (l.trackingId ? `'${l.trackingId}` : '') : '',
        l ? l.warehouseName : '',
        l ? l.dateSlash : '',
        r ? `'${r.orderId}` : '',
        r ? (r.trackingId ? `'${r.trackingId}` : '') : '',
        r ? r.dateSlash : '',
        r ? r.warehouseName : '',
        l?.rtsTs?.dateTimeDisplay ?? '',
        r?.rtsTs?.dateTimeDisplay ?? '',
        instant ? `'${instant.orderId}` : '',
        instant?.trackingId ? `'${instant.trackingId}` : '',
        instant?.dateSlash ?? '',
        instant?.warehouseName ?? '',
        instant?.rtsTs?.dateTimeDisplay ?? ''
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

    copyTsvToClipboard([rDate, rHour, rInst, rSame, rReg, rPending], 'Tabel Atas BACK LOG TIKTOK');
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

  function renderFileList() {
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

    // Older than H-2 alert banner
    const olderBanner = document.getElementById('olderWarningBanner');
    if (data.toShipOlderThanH2.length > 0) {
      olderBanner.style.display = 'flex';
      olderBanner.innerHTML = `
        <div class="warning-lead">
          ${UI_ICONS.alert}
          <div>
            <strong>Perhatian:</strong> Ditemukan <strong>${data.toShipOlderThanH2.length}</strong> pesanan berstatus
            <code>To ship</code> yang dibuat lebih lama dari 2 hari ke belakang (&lt; ${escapeHtml(formatDateSlash(data.checkDates[0]))}).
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

  function renderTabNomerPesanan(container, data) {
    const q = state.searchQuery.trim().toLowerCase();
    const filteredMain = q
      ? data.nomerPesananList.filter(
          (o) =>
            o.orderId.toLowerCase().includes(q) ||
            o.trackingId.toLowerCase().includes(q) ||
            o.warehouseName.toLowerCase().includes(q) ||
            o.dateSlash.includes(q)
        )
      : data.nomerPesananList;

    const mainRowsHtml =
      filteredMain.length === 0
        ? `<tr><td colspan="6" class="empty-cell">Tidak ada pesanan "To ship" pada rentang tanggal ini.</td></tr>`
        : filteredMain
            .map(
              (o, i) => `
          <tr>
            <td class="col-num">${i + 1}</td>
            <td class="mono">${escapeHtml(o.orderId)}</td>
            <td class="mono">${escapeHtml(o.trackingId || '-')}</td>
            <td><span class="wh-badge wh-${o.warehouseRegion.toLowerCase()}">${escapeHtml(o.warehouseName)}</span></td>
            <td class="text-center">${escapeHtml(o.dateSlash)}</td>
            <td class="mono text-center">${escapeHtml(o.rtsTs?.dateTimeDisplay ?? '-')}</td>
          </tr>`
            )
            .join('');

    function renderPriorityTable(label, orders, columns, headerClass) {
      const rows = orders.map((o) => `
          <tr>
            <td class="mono">${escapeHtml(o.orderId)}</td>
            <td class="mono">${escapeHtml(o.trackingId || '-')}</td>
            <td class="text-center">${escapeHtml(o.dateSlash)}</td>
            <td>${escapeHtml(o.warehouseName)}</td>
            <td class="mono text-center">${escapeHtml(o.rtsTs?.dateTimeDisplay ?? '-')}</td>
          </tr>`).join('');

      return `
        <div class="sheet-box">
          <div class="sheet-box-title ${headerClass}">
            <span>${label} (${orders.length})</span>
            <small>Kolom ${columns}</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table" aria-label="Pesanan ${label}">
              <thead>
                <tr class="${headerClass}">
                  <th>${label} ID</th>
                  <th>Resi</th>
                  <th>Date</th>
                  <th>Warehouse</th>
                  <th>RTS Time</th>
                </tr>
              </thead>
              <tbody>${rows || `<tr><td colspan="5" class="empty-cell">Tidak ada pesanan ${label} yang belum dikirim.</td></tr>`}</tbody>
            </table>
          </div>
        </div>`;
    }

    const priorities = data.priorityOrdersByType;
    const instantTable = state.sameDayMode === 'sameday_only'
      ? ''
      : renderPriorityTable('Instant', priorities.INSTANT, 'L – P', 'hdr-cyan');
    const sameDayTable = renderPriorityTable('Same Day', priorities['SAME DAY'], 'F – I, K', 'hdr-yellow');

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 1: Nomer pesanan</span>
          <input
            type="search"
            id="searchOrderInput"
            class="search-input"
            placeholder="Cari Invoice / No Resi / Warehouse..."
            value="${escapeHtml(state.searchQuery)}"
          />
        </div>
        <div class="toolbar-right">
          <label class="mini-label">Daftar prioritas
            <select id="selSameDayMode">
              <option value="instant_sameday" ${state.sameDayMode === 'instant_sameday' ? 'selected' : ''}>Instant &amp; Same Day</option>
              <option value="sameday_only" ${state.sameDayMode === 'sameday_only' ? 'selected' : ''}>Hanya Same Day</option>
            </select>
          </label>
          <button type="button" class="btn-secondary" id="btnCopyNomerPesanan">${UI_ICONS.copy}<span>Salin Tabel (TSV)</span></button>
        </div>
      </div>

      <div class="split-sheet-grid">
        <div class="sheet-box">
          <div class="sheet-box-title green-hdr">
            <span>Tiktok &amp; Tokopedia ${escapeHtml(data.activeBrandLabel)} — Semua "To ship" (${filteredMain.length})</span>
            <small>Kolom B – E, J</small>
          </div>
          <div class="table-scroll">
            <table class="excel-table">
              <thead>
                <tr class="hdr-green">
                  <th style="width:42px">#</th>
                  <th>Invoice</th>
                  <th>Resi</th>
                  <th>Warehouse</th>
                  <th>Date</th>
                  <th>RTS Time</th>
                </tr>
              </thead>
              <tbody>${mainRowsHtml}</tbody>
            </table>
          </div>
        </div>

        <div style="display:grid; gap:16px; min-width:0;">
          ${instantTable}
          ${sameDayTable}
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
          <div class="th-sub">${block.isReminder ? 'Reminder gudang' : 'Backlog'}</div>
        </th>`)
      .join('');
    const topSlotCols = blocks.map(slotHeaders).join('');
    const topBodyRows = types
      .map((type) => `<tr><td class="font-bold">${type}</td>${blocks.map((block) => countCells(block, type)).join('')}</tr>`)
      .join('');
    const pendingCells = blocks
      .map((block) => `<td colspan="${block.slots.length}" class="text-center font-bold">${block.pendingCount ?? ''}</td>`)
      .join('');
    const pendingGroups = types.map((type) => {
      const rows = blocks.flatMap((block) => block.pendingOrders
        .filter((order) => order.deliveryCategory === type)
        .map((order) => `
          <tr>
            <td>${escapeHtml(block.dateSlash)}</td>
            <td>${block.isReminder ? 'Reminder gudang' : 'Backlog'}</td>
            <td class="mono">${escapeHtml(order.orderId)}</td>
            <td>${escapeHtml(order.warehouseName)}</td>
            <td>${escapeHtml(order.deliveryCategory)}</td>
            <td>${escapeHtml(order.orderStatus)}</td>
            <td>${escapeHtml(order.orderSubstatus)}</td>
          </tr>`))
        .join('');
      return `
        <tbody>
          <tr><th scope="rowgroup" colspan="7" class="${typeHeadingClass[type]}">${type}</th></tr>
          ${rows || '<tr><td colspan="7" class="empty-cell">Belum ada pesanan terbuka yang tercatat.</td></tr>'}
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
      ? `Batas data checkpoint ${escapeHtml(data.tiktokCutoffLabel)} WIB.`
      : 'Waktu ekspor belum diketahui.';

    container.innerHTML = `
      <div class="panel-toolbar">
        <div class="toolbar-left">
          <span class="sheet-tag">Sheet 2 · BACK LOG TIKTOK</span>
          <span class="hint-text">${cutoffLabel} Jam yang belum tercakup data dibiarkan kosong.</span>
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

      <div class="sheet-box" style="margin-bottom: 18px;">
        <div class="sheet-box-title green-hdr">
          <span>Ringkasan Multi-Hari BACK LOG TIKTOK (${escapeHtml(blocks[0].dateShort)} – ${escapeHtml(blocks[blocks.length - 1].dateShort)})</span>
          <small>Jam pengecekan WIB</small>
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
        <div class="sheet-box-title green-hdr">
          <span>Status pesanan saat ekspor</span>
        </div>
        <div class="table-scroll">
          <table class="excel-table">
            <thead>
              <tr class="hdr-gray">
                <th>Tanggal</th>
                <th>Kategori</th>
                <th>Invoice</th>
                <th>Gudang</th>
                <th>Tipe</th>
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
    const blocks = data.brandSummaries.length > 0
      ? data.brandSummaries
      : [{ brand: data.activeBrandLabel, ...data.activeSummary }];

    const blocksHtml = blocks
      .map((summary) => {
        const brand = summary.brand;
        const rowsHtml = summary.rows
          .map(
            (r) => `
        <tr>
          <td class="text-center">${escapeHtml(r.dateSlash)}</td>
          <td class="text-center">${r.JKT === 0 ? '-' : r.JKT}</td>
          <td class="text-center">${r.SBY === 0 ? '-' : r.SBY}</td>
          <td class="text-center font-bold">${r.total}</td>
        </tr>`
          )
          .join('');

        return `
      <div class="sheet-box">
        <div class="sheet-box-title yellow-hdr">
          <span>${escapeHtml(brand)} — Rekap Backlog H-2 s/d Tanggal Acuan</span>
          <small>Rumus SUM otomatis 3 baris (H-2 s/d H)</small>
        </div>
        <div class="table-scroll">
          <table class="excel-table">
            <thead>
              <tr>
                <th colspan="3" class="hdr-yellow text-center">${escapeHtml(brand)}</th>
                <th rowspan="2" class="hdr-yellow text-center">Grand Total</th>
              </tr>
              <tr>
                <th class="hdr-green text-center">Date</th>
                <th class="hdr-green text-center">Tiktok ${escapeHtml(brand)} &amp; Tokopedia ${escapeHtml(brand)} JKT</th>
                <th class="hdr-green text-center">Tiktok ${escapeHtml(brand)} &amp; Tokopedia ${escapeHtml(brand)} SBY</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
              <tr class="sum-row">
                <td class="font-bold">Jumlah</td>
                <td class="text-center font-bold">${summary.totals.JKT}</td>
                <td class="text-center font-bold">${summary.totals.SBY}</td>
                <td class="text-center font-bold cell-grand-total">${summary.totals.total}</td>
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
          <span class="hint-text">Rekap per tanggal H-2, H-1, dan H berdasarkan Gudang JKT &amp; SBY sesuai nama brand.</span>
        </div>
        <div class="toolbar-right">
          <button type="button" class="btn-secondary" id="btnDownloadEnesisReference">${UI_ICONS.download}<span>Unduh Excel (3 Sheet)</span></button>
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
    let loadedCount = 0;
    let duplicateCount = 0;

    for (const file of Array.from(fileList)) {
      try {
        const buf = await file.arrayBuffer();
        const crypto = globalThis.crypto?.subtle;
        const digest = crypto ? await crypto.digest('SHA-256', buf).catch(() => null) : null;
        const fileSignature = { hashed: digest !== null, bytes: new Uint8Array(digest ?? buf) };
        const duplicate = state.files.some((entry) => {
          const existing = entry.fileSignature;
          return entry.name === file.name && existing?.hashed === fileSignature.hashed &&
            existing.bytes.length === fileSignature.bytes.length &&
            existing.bytes.every((byte, index) => byte === fileSignature.bytes[index]);
        });
        if (duplicate) {
          duplicateCount++;
          continue;
        }
        const parsed = parseWorkbookBuffer(buf, file.name);
        parsed.fileSignature = fileSignature;
        state.files.push(parsed);
        loadedCount++;
      } catch (err) {
        console.error(err);
        showToast(`Gagal membaca "${file.name}": ${err.message}`, true);
      }
    }

    if (loadedCount > 0) {
      state.autoRefDate = true;
      refreshAll();
      showToast(`${loadedCount} file berhasil diproses! Mengecek otomatis H-2 s/d H.`);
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

    document.addEventListener('visibilitychange', refreshTiktokDate);
    setInterval(refreshTiktokDate, 30_000);
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();

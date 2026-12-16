import { parsePurchaseOrder } from './po-parser.mjs?v=20261216_0948';
import { createMasterTemplateWorkbook, createWorkbook, readMasterWorkbook } from './po-workbook.mjs?v=20261216_0948';

if (typeof Uint8Array !== 'undefined' && !Uint8Array.prototype.toHex) {
  Uint8Array.prototype.toHex = function () {
    return Array.from(this, b => b.toString(16).padStart(2, '0')).join('');
  };
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const IDB_NAME = 'backlog-marketting-autopo';
const IDB_STORE = 'master';
const IDB_KEY = 'current';

let pdfjsLib = null;
let products = [];
let candidates = [];
let masterSource = '';
let po = null;
let mapped = [];
let view = 'bi'; // 'bi' | 'pdf' | 'stock'
let editing = -1;
let busy = false;
let poList = [];
let activePoIndex = 0;

const $ = id => document.getElementById(id);
const pad2 = n => String(n).padStart(2, '0');
const fmtNum = (n, digits = 0) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: digits }).format(n);
const rupiah = n => `Rp${fmtNum(n, 2)}`;
const excelNumber = n => fmtNum(Math.abs(n) < 0.5 ? 0 : n, 0);
const fmtDate = value => value
  ? new Date(`${value}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
  : '-';
const available = value => (value == null ? 'Tidak tersedia' : fmtNum(value, 4));

function getWibStamp(nowMs = Date.now()) {
  const d = new Date(nowMs + WIB_OFFSET_MS);
  const yyyy = d.getUTCFullYear();
  const mm = pad2(d.getUTCMonth() + 1);
  const dd = pad2(d.getUTCDate());
  const hh = pad2(d.getUTCHours());
  const mi = pad2(d.getUTCMinutes());
  const ss = pad2(d.getUTCSeconds());
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    dateSlash: `${dd}/${mm}/${yyyy}`,
    timeDot: `${hh}.${mi}`,
    timeColon: `${hh}:${mi}:${ss}`,
    fullLabel: `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss} WIB`
  };
}

function getPoFilename(targetPo, nowMs = Date.now()) {
  const wib = getWibStamp(nowMs);
  const shortNum = targetPo.number.match(/(?:^|-)PO-(\d+)(?:-|$)/i)?.[1] || targetPo.number;
  const datePart = targetPo.transactionDate || wib.dateKey;
  return `PO ${targetPo.customer || 'Borwita'} ${shortNum} ${datePart} ${wib.timeDot} WIB.xlsx`
    .replace(/[\/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function getBatchZipFilename(nowMs = Date.now()) {
  const wib = getWibStamp(nowMs);
  return `Auto-PO-Batch-${wib.dateKey}-${wib.timeDot}-WIB.zip`;
}

async function loadPdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import('./vendor/pdf.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href;
  }
  return pdfjsLib;
}

// ==================== INDEXEDDB LOCAL MASTER STORAGE ====================

function openMasterDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveMasterToLocal(payload) {
  try {
    const db = await openMasterDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Abaikan jika browser memblokir storage lokal
  }
}

async function loadMasterFromLocal() {
  try {
    const db = await openMasterDb();
    if (!db) return null;
    const data = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return data;
  } catch {
    return null;
  }
}

async function clearMasterFromLocal() {
  try {
    const db = await openMasterDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

// ==================== UI HELPERS ====================

function updateNavBadge() {
  const badge = $('navCountAutoPo');
  const validCount = poList.filter(e => e.po).length;
  if (badge) {
    badge.textContent = String(validCount);
    badge.hidden = validCount === 0;
  }
}

function showDashboardToast(msg, isError = false) {
  if (typeof window.showDashboardToast === 'function') {
    window.showDashboardToast(msg, isError);
  }
}

function notify(message = '', error = false) {
  const box = $('poNotice');
  if (!box) return;
  box.textContent = message;
  box.classList.toggle('is-error', error);
  box.hidden = !message;
}

function updateMasterStatus() {
  const statusEl = $('poMasterStatus');
  const clearBtn = $('poBtnClearMaster');
  if (statusEl) {
    statusEl.textContent = products.length > 0
      ? `${fmtNum(products.length)} barcode siap · ${masterSource} (tersimpan lokal)`
      : 'Opsional · Belum ada Master diunggah (PDF tetap langsung jadi Excel)';
  }
  if (clearBtn) {
    clearBtn.hidden = products.length === 0;
  }
  const datalist = $('poMasterOptions');
  if (datalist) {
    const bySku = new Map(candidates.map(p => [p.sku, p]));
    datalist.replaceChildren(...[...bySku.values()].map(p => {
      const opt = document.createElement('option');
      opt.value = p.sku;
      opt.label = `${p.name} · ${fmtNum(p.price, 4)}`;
      return opt;
    }));
  }
}

function stockValues(productObj, field) {
  const raw = productObj?.[field];
  const inner = productObj?.innerMaster;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { raw: null, pcs: null, cartons: null };
  }
  const unit = $('poStockUnit')?.value || 'PCS';
  return unit === 'PCS'
    ? { raw, pcs: raw, cartons: inner > 0 ? raw / inner : null }
    : { raw, pcs: inner > 0 ? raw * inner : null, cartons: raw };
}

function getTaxRate() {
  const input = $('poTaxRate');
  if (!input || input.value.trim() === '' || !input.checkValidity()) {
    throw new Error('Isi faktor pajak PPN antara 0 dan 100%.');
  }
  return Number(input.value) / 100;
}

function getPriceAdjRate() {
  const input = $('poPriceAdjRate');
  if (!input || input.value.trim() === '' || !input.checkValidity()) return 0;
  return Number(input.value) / 100;
}

function setBusy(value) {
  busy = value;
  const pdfOne = $('poPdfFile');
  const pdfMulti = $('poPdfMultiFile');
  const masterInp = $('poMasterFile');
  const btnDl = $('poBtnDownload');
  const btnZip = $('poBtnDownloadAll');
  if (pdfOne) pdfOne.disabled = value;
  if (pdfMulti) pdfMulti.disabled = value;
  if (masterInp) masterInp.disabled = value;
  if (btnDl) btnDl.disabled = value || !po;
  if (btnZip) btnZip.disabled = value || !poList.some(e => e.po);
}

// ==================== MAPPING & RENDERING ====================

function remapPo(entry) {
  if (!entry?.po) return;
  const adjRate = entry.po.priceAdjRate !== undefined ? entry.po.priceAdjRate : 0;
  entry.mapped = entry.po.items.map(item => {
    const barcodes = String(item.barcode || '').split('/').map(x => x.trim()).filter(Boolean);
    const matches = barcodes.length ? products.filter(p => barcodes.includes(p.barcode)) : [];
    const distinct = new Set(matches.map(p => `${p.sku}|${p.name}|${p.price}`));
    const rawMaster = distinct.size === 1 ? matches[0] : null;
    let master = null;
    if (rawMaster) {
      const price = rawMaster.customPrice != null ? rawMaster.customPrice : (rawMaster.price * (1 - adjRate));
      master = { ...rawMaster, price, rawPrice: rawMaster.price, priceAdjRate: adjRate };
    }
    return {
      ...item,
      master,
      selectedBarcode: master?.barcode || barcodes[0] || item.id,
      ambiguous: distinct.size > 1
    };
  });
}

function remapAll() {
  for (const entry of poList) remapPo(entry);
  if (poList[activePoIndex]) {
    po = poList[activePoIndex].po;
    mapped = poList[activePoIndex].mapped;
  }
  renderBatchTabs();
  renderResults();
}

function addCell(row, textContent, className = '') {
  const td = document.createElement('td');
  td.textContent = textContent;
  if (className) td.className = className;
  row.append(td);
  return td;
}

function addProductCell(row, title, detail) {
  const td = document.createElement('td');
  td.className = 'po-product-cell';
  const strong = document.createElement('div');
  strong.className = 'po-product-name';
  strong.textContent = title;
  const small = document.createElement('div');
  small.className = 'po-product-sub mono';
  small.textContent = detail;
  td.append(strong, small);
  row.append(td);
}

function updateFilenamePreview() {
  const previewEl = $('poDownloadFilenamePreview');
  if (previewEl && po) {
    previewEl.textContent = getPoFilename(po);
  }
}

function renderResults() {
  const resultsEl = $('poResultsSection');
  const emptyEl = $('poEmptyGuide');
  if (!po) {
    if (resultsEl) resultsEl.hidden = true;
    if (emptyEl) emptyEl.hidden = false;
    updateNavBadge();
    return;
  }

  let rate;
  try {
    rate = getTaxRate();
  } catch (err) {
    notify(err.message, true);
    if ($('poBtnDownload')) $('poBtnDownload').disabled = true;
    return;
  }

  if (resultsEl) resultsEl.hidden = false;
  if (emptyEl) emptyEl.hidden = true;

  const shortPo = po.number.match(/PO-(\d+)/) ? `PO ${po.number.match(/PO-(\d+)/)[1]}` : po.number;
  $('poHeading').textContent = `${po.customer || 'PO'} · ${shortPo}`;
  $('poMeta').textContent = `Dibuat ${fmtDate(po.transactionDate)} · Pengantaran ${fmtDate(po.deliveryDate)} · ${po.supplier || '-'}`;
  $('poStatItems').textContent = `${mapped.length}`;
  $('poStatCartons').textContent = fmtNum(mapped.reduce((s, i) => s + i.poQty, 0), 2);
  $('poStatPcs').textContent = fmtNum(mapped.reduce((s, i) => s + i.invQty, 0), 2);
  $('poStatTotal').textContent = rupiah(po.total);
  $('poStatTotalSub').textContent = po.priceIncludesTax === false ? 'Total incl. VAT (PDF)' : 'Total PO dari PDF';

  const matchedCount = mapped.filter(i => i.master).length;
  const unresolvedCount = mapped.length - matchedCount;
  const adjRate = po.priceAdjRate !== undefined ? po.priceAdjRate : 0;
  const adjPct = Math.round(adjRate * 10000) / 100;
  const adjLabel = adjRate !== 0 ? `Harga BI (Diskon ${adjPct}%)` : 'Harga BI';
  const adjNote = adjRate !== 0 ? ` (Diskon Harga BI: ${adjPct}%)` : '';

  const valEl = $('poValidationBanner');
  if (valEl) {
    valEl.classList.toggle('is-warn', unresolvedCount > 0);
    if (unresolvedCount === 0) {
      valEl.textContent = `Seluruh ${mapped.length} barang cocok dengan Master BI. Subtotal cocok dengan total PDF.${adjNote} ${po.warnings?.join(' ') || ''}`.trim();
    } else if (matchedCount === 0) {
      valEl.textContent = `PDF terbaca lengkap (${mapped.length} barang). Excel sudah bisa langsung diunduh dari PDF; unggah Master Excel (.xlsx) atau klik "Lengkapi" bila ingin menghitung Harga BI, LPTT, dan GAP otomatis.`;
    } else {
      valEl.textContent = `${matchedCount} dari ${mapped.length} barang cocok Master BI (${unresolvedCount} belum cocok). Excel tetap bisa langsung diunduh, atau klik "Lengkapi" untuk mengisi sisanya.`;
    }
    const innerMismatch = mapped.filter(i => i.master?.innerMaster > 0 && i.master.innerMaster !== i.inner);
    if (innerMismatch.length) {
      valEl.textContent += ` Perhatian: ${innerMismatch.length} barang memiliki inner berbeda antara PDF dan Master (kuantitas asli PDF tetap dipakai).`;
    }
  }

  if ($('poBtnDownload')) $('poBtnDownload').disabled = busy || !po;
  updateFilenamePreview();
  $('poTableCount').textContent = `${mapped.length} baris`;

  const headers = view === 'bi'
    ? ['No.', 'Barang (BI / PDF)', 'SKU BI', 'GAP / PCS', 'QTY PCS', adjLabel, 'LPTT', 'Total inc. Tax', 'Aksi']
    : view === 'stock'
      ? ['No.', 'Barang BI', 'Inner master', 'Cakung PCS', 'Cakung Karton', 'Utama PCS', 'Utama Karton', 'OM PCS', 'OM Karton', 'QTY PO PCS', 'Sisa Cakung PCS']
      : ['No.', `Barang ${po.customer || 'PO'}`, 'Barcode', 'Inner PDF', po.priceIncludesTax === false ? 'Harga asli / PCS excl. tax' : 'Harga asli / karton inc. tax', 'QTY PO', 'Total PCS', po.priceIncludesTax === false ? 'Jumlah asli excl. tax' : 'Subtotal inc. tax'];

  const thead = $('poTableHead');
  const tbody = $('poTableBody');
  thead.replaceChildren();
  const trHead = document.createElement('tr');
  trHead.className = 'hdr-green';
  headers.forEach((title, idx) => {
    const th = document.createElement('th');
    th.textContent = title;
    if (idx >= 3 && title !== 'Aksi') th.className = 'text-right';
    if (idx === 0 || title === 'Aksi') th.className = 'text-center';
    trHead.append(th);
  });
  thead.append(trHead);

  tbody.replaceChildren();
  let biTotal = 0;

  mapped.forEach((item, index) => {
    const tr = document.createElement('tr');
    if (!item.master) tr.className = 'po-row-unmapped';
    addCell(tr, String(index + 1), 'col-num');

    if (view === 'bi') {
      const m = item.master;
      const detail = m
        ? item.selectedBarcode
        : item.ambiguous
          ? `${item.barcode} · Barcode memiliki beberapa kecocokan`
          : `${item.barcode || item.id} · Data langsung dari PDF`;
      addProductCell(tr, m?.name || item.name, detail);
      addCell(tr, m?.sku || '-', 'mono text-center');

      const poNet = po.priceIncludesTax === false ? item.rawUnitPrice : item.price / item.inner / (1 + rate);
      const gapVal = m ? (m.price - poNet) : null;
      const gapTd = addCell(tr, m ? excelNumber(gapVal) : '-', 'text-right mono');
      if (m) {
        gapTd.title = `Harga BI: ${fmtNum(m.price, 2)} | Harga PO: ${fmtNum(poNet, 2)} | GAP: ${fmtNum(gapVal, 2)}`;
        if (Math.abs(gapVal) >= 0.5) {
          gapTd.classList.add(gapVal < 0 ? 'po-gap-neg' : 'po-gap-pos');
        }
      }

      addCell(tr, fmtNum(item.invQty, 2), 'text-right mono');
      addCell(tr, m ? excelNumber(m.price) : '-', 'text-right mono');
      const lptt = m ? item.invQty * m.price : null;
      addCell(tr, m ? excelNumber(lptt) : '-', 'text-right mono');
      addCell(tr, m ? excelNumber(lptt * (1 + rate)) : '-', 'text-right mono');

      const actionTd = addCell(tr, '', 'text-center');
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-mini';
      editBtn.textContent = m ? 'Ubah' : 'Lengkapi';
      editBtn.setAttribute('aria-label', `${m ? 'Ubah' : 'Lengkapi'} master ${item.name}`);
      editBtn.addEventListener('click', () => openMappingDialog(index));
      actionTd.append(editBtn);

      biTotal += (lptt || 0) * (1 + rate);
    } else if (view === 'stock') {
      const m = item.master;
      const stockUnit = $('poStockUnit')?.value || 'PCS';
      addProductCell(tr, m?.name || item.name, `${m?.sku || 'Belum ada Master'} · sumber stok: ${stockUnit}`);
      addCell(tr, available(m?.innerMaster), 'text-right mono');
      for (const key of ['stockCakung', 'stockUtama', 'stockOm']) {
        const s = stockValues(m, key);
        addCell(tr, available(s.pcs), 'text-right mono');
        addCell(tr, available(s.cartons), 'text-right mono');
      }
      addCell(tr, fmtNum(item.invQty), 'text-right mono');
      const cakung = stockValues(m, 'stockCakung').pcs;
      const requested = m
        ? mapped.filter(i => i.master?.sku === m.sku).reduce((sum, i) => sum + i.invQty, 0)
        : item.invQty;
      const sisaTd = addCell(tr, cakung == null ? 'Tidak tersedia' : fmtNum(cakung - requested, 4), 'text-right mono');
      if (cakung != null && cakung < requested) sisaTd.classList.add('po-stock-low');
    } else {
      addProductCell(tr, item.name, `${item.id} · ${item.invUnit}`);
      addCell(tr, item.barcode || '-', 'mono');
      addCell(tr, fmtNum(item.inner), 'text-right mono');
      addCell(tr, fmtNum(item.rawUnitPrice ?? item.price, 2), 'text-right mono');
      addCell(tr, `${fmtNum(item.poQty, 2)} ${item.poUnit}`, 'text-right mono');
      addCell(tr, fmtNum(item.invQty, 2), 'text-right mono');
      addCell(tr, fmtNum(item.rawSubtotal ?? item.subtotal, 2), 'text-right mono');
    }

    tbody.append(tr);
  });

  if (view !== 'bi') {
    biTotal = mapped.reduce((sum, i) => sum + (i.master ? i.master.price * i.invQty * (1 + rate) : 0), 0);
  }

  $('poTotalBiSummary').textContent = matchedCount === 0
    ? `Total nilai PDF: ${rupiah(po.total)} (unggah Master BI untuk hitung perbandingan LPTT & GAP)`
    : unresolvedCount > 0
      ? `Total BI terpetakan (${matchedCount}/${mapped.length} item): ${rupiah(biTotal)} · Total PDF: ${rupiah(po.total)}`
      : `Total BI inc. tax ${rupiah(biTotal)} · Selisih terhadap PDF ${rupiah(biTotal - po.total)}`;

  const gapSummaryEl = $('poGapSummary');
  if (gapSummaryEl) {
    if (matchedCount === 0) {
      gapSummaryEl.textContent = `Mode langsung dari PDF · ${mapped.length} barang siap diekspor ke Excel (A:L lengkap dari PDF).`;
    } else {
      const gapCount = mapped.filter(i => i.master && Math.abs(i.master.price - (po.priceIncludesTax === false ? i.rawUnitPrice : i.price / i.inner / (1 + rate))) >= 0.5).length;
      const totalGap = mapped.reduce((sum, i) => sum + (i.master ? (i.master.price - (po.priceIncludesTax === false ? i.rawUnitPrice : i.price / i.inner / (1 + rate))) * i.invQty : 0), 0);
      gapSummaryEl.textContent = gapCount
        ? `GAP terdeteksi pada ${gapCount} dari ${matchedCount} barang cocok Master (Total selisih: ${rupiah(totalGap)})`
        : `Seluruh ${matchedCount} barang cocok Master memiliki GAP = 0 terhadap harga PO`;
    }
  }

  updateNavBadge();
}

// ==================== PDF & MASTER PROCESSING ====================

async function parsePdfFile(file) {
  if (!/\.pdf$/i.test(file.name)) throw new Error(`${file.name}: Pilih file PDF purchase order.`);
  if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name}: Ukuran PDF melebihi 20 MB.`);
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useSystemFonts: true
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 100) throw new Error(`${file.name}: Maksimal 100 halaman untuk satu PO.`);
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      pages.push({ width: viewport.width, height: viewport.height, items: content.items });
    }
    const parsed = parsePurchaseOrder(pages);
    parsed.sourceFile = file.name;
    return parsed;
  } finally {
    await task?.destroy().catch(() => {});
  }
}

function renderBatchTabs() {
  const bar = $('poBatchBar');
  const tabsWrap = $('poBatchTabs');
  const countEl = $('poBatchCount');
  if (!bar || !tabsWrap) return;

  if (poList.length <= 1) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  if (countEl) countEl.textContent = String(poList.length);
  tabsWrap.replaceChildren();

  poList.forEach((entry, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `po-batch-tab${idx === activePoIndex ? ' active' : ''}${entry.error ? ' has-error' : ''}`;
    const badge = document.createElement('span');
    badge.className = 'po-batch-badge';
    badge.textContent = entry.po ? (entry.po.customer || 'PO') : 'ERROR';
    const label = document.createElement('span');
    const shortNum = entry.po?.number?.match(/PO-(\d+)/)
      ? `PO ${entry.po.number.match(/PO-(\d+)/)[1]}`
      : (entry.po?.number || entry.file.name);
    label.textContent = entry.po ? `${shortNum} (${entry.mapped.length} item)` : entry.file.name;
    btn.append(badge, label);
    btn.addEventListener('click', () => selectPo(idx));
    tabsWrap.append(btn);
  });
}

function selectPo(index) {
  if (index < 0 || index >= poList.length) return;
  activePoIndex = index;
  const entry = poList[index];
  if (!entry || !entry.po) return;
  po = entry.po;
  mapped = entry.mapped || [];

  if (po.priceAdjRate !== undefined) {
    if ($('poPriceAdjRate')) $('poPriceAdjRate').value = String(Math.round(po.priceAdjRate * 10000) / 100);
  } else {
    po.priceAdjRate = 0;
    if ($('poPriceAdjRate')) $('poPriceAdjRate').value = '0';
  }
  if ($('poTaxRate')) $('poTaxRate').value = String(Math.round((po.taxRate ?? 0.11) * 10000) / 100);
  if ($('poTaxHelp')) {
    $('poTaxHelp').textContent = po.priceIncludesTax === false
      ? 'Harga asli PDF sebelum pajak; GAP memakai harga asli tersebut.'
      : 'Harga PDF sudah termasuk pajak; mengikuti rumus template Borwita.';
  }
  renderBatchTabs();
  renderResults();
}

async function processPdfFiles(files) {
  if (!files || !files.length || busy) return;
  setBusy(true);
  notify();
  const statusEl = $('poFileStatus');
  if (statusEl) statusEl.textContent = `Membaca ${files.length} file PDF...`;

  poList = [];
  const errors = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (statusEl) statusEl.textContent = `Membaca (${i + 1}/${files.length}) ${file.name}...`;
    try {
      const parsedPo = await parsePdfFile(file);
      const entry = { file, po: parsedPo, mapped: [], error: null };
      remapPo(entry);
      poList.push(entry);
    } catch (err) {
      errors.push(`${file.name}: ${err.message || 'Gagal dibaca'}`);
      poList.push({ file, po: null, mapped: [], error: err.message || 'Gagal dibaca' });
    }
  }

  const validEntries = poList.filter(e => e.po);
  if (!validEntries.length) {
    po = null;
    mapped = [];
    renderBatchTabs();
    renderResults();
    if (statusEl) statusEl.textContent = 'Tidak ada file PDF yang dapat dikonversi.';
    notify(errors.join('\n') || 'Semua file PDF gagal dikonversi.', true);
    setBusy(false);
    return;
  }

  const firstValidIdx = poList.findIndex(e => e.po);
  selectPo(firstValidIdx >= 0 ? firstValidIdx : 0);
  if (statusEl) statusEl.textContent = `${validEntries.length} dari ${files.length} file PDF PO siap diunduh ke Excel.`;
  if (errors.length) {
    notify(`Sebagian file gagal dibaca:\n${errors.join('\n')}`, true);
  } else {
    showDashboardToast(`${validEntries.length} file PDF PO berhasil dibaca! Siap unduh Excel.`);
  }
  setBusy(false);
}

async function loadMasterFile(file) {
  if (!file || busy) return;
  setBusy(true);
  notify();
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('Ukuran workbook master maksimal 20 MB.');
    const result = await readMasterWorkbook(await file.arrayBuffer());
    if (!result.products.length && !result.candidates.length) {
      throw new Error('Tidak ada produk dengan kode dan harga lengkap pada workbook tersebut.');
    }
    products = result.products;
    candidates = result.candidates || result.products;
    masterSource = file.name;
    await saveMasterToLocal({ source: masterSource, savedAt: Date.now(), products, candidates });
    updateMasterStatus();
    remapAll();
    const warnMsg = result.warnings?.length ? ` (${result.warnings.length} catatan dilewati)` : '';
    showDashboardToast(`Master diperbarui: ${fmtNum(products.length)} barcode dari "${file.name}"${warnMsg}.`);
  } catch (err) {
    notify(err.message || 'Workbook master gagal dibaca.', true);
    showDashboardToast(err.message || 'Workbook master gagal dibaca.', true);
  } finally {
    setBusy(false);
  }
}

async function handleMixedFiles(files) {
  const list = Array.from(files || []);
  const excelFiles = list.filter(f => /\.(xlsx|xls|csv)$/i.test(f.name));
  const pdfFiles = list.filter(f => /\.pdf$/i.test(f.name));

  if (!excelFiles.length && !pdfFiles.length) {
    notify('Format file tidak didukung. Pilih file PDF Purchase Order (.pdf) atau Master Price (.xlsx, .xls, .csv).', true);
    return;
  }
  if (excelFiles.length) await loadMasterFile(excelFiles[0]);
  if (pdfFiles.length) await processPdfFiles(pdfFiles);
}

// ==================== MAPPING DIALOG ====================

function openMappingDialog(index) {
  editing = index;
  const item = mapped[index];
  if (!item) return;

  $('poMapProductLabel').textContent = item.name;
  const barcodes = String(item.barcode || item.id).split('/').map(s => s.trim()).filter(Boolean);
  const bcSel = $('poMapBarcode');
  bcSel.replaceChildren(...barcodes.map(code => {
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = code;
    return opt;
  }));
  bcSel.value = item.selectedBarcode || barcodes[0];
  $('poMapSku').value = item.master?.sku || '';
  $('poMapName').value = item.master?.name || item.name;
  $('poMapPrice').value = item.master?.price ?? '';
  $('poMappingDialog').showModal();
}

// ==================== DOWNLOAD EXCEL / ZIP ====================

async function downloadMasterTemplate() {
  if (busy) return;
  try {
    const wb = await createMasterTemplateWorkbook();
    const buf = await wb.xlsx.writeBuffer();
    const filename = 'Template_Master_Price_Barang_Auto_PO.xlsx';
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 300);
    showDashboardToast(`Berhasil mengunduh "${filename}"`);
  } catch (err) {
    notify(err.message || 'Gagal membuat template Master.', true);
    showDashboardToast(err.message || 'Gagal membuat template Master.', true);
  }
}

async function downloadCurrentExcel() {
  if (!po || busy) return;
  setBusy(true);
  notify();
  const titleEl = $('poBtnDownloadLabel');
  if (titleEl) titleEl.textContent = 'Menyiapkan Excel...';
  try {
    const nowMs = Date.now();
    const wib = getWibStamp(nowMs);
    po.masterSource = masterSource;
    po.stockSourceUnit = $('poStockUnit')?.value || 'PCS';
    po.priceAdjRate = getPriceAdjRate();
    po.downloadTimeLabel = wib.fullLabel;

    const workbook = await createWorkbook(po, mapped, getTaxRate());
    const buf = await workbook.xlsx.writeBuffer();
    const filename = getPoFilename(po, nowMs);
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 300);
    updateFilenamePreview();
    showDashboardToast(`Berhasil mengunduh "${filename}"`);
  } catch (err) {
    notify(err.message || 'Excel gagal dibuat.', true);
    showDashboardToast(err.message || 'Excel gagal dibuat.', true);
  } finally {
    if (titleEl) titleEl.textContent = 'Unduh Excel PO';
    setBusy(false);
  }
}

async function downloadAllZip() {
  const valid = poList.filter(e => e.po);
  if (!valid.length || busy) return;
  setBusy(true);
  notify();
  const btnZip = $('poBtnDownloadAll');
  const prevHtml = btnZip ? btnZip.innerHTML : '';
  if (btnZip) btnZip.textContent = 'Menyiapkan ZIP...';
  try {
    const JSZip = globalThis.JSZip;
    if (!JSZip) throw new Error('Komponen ZIP belum siap. Muat ulang aplikasi.');
    const nowMs = Date.now();
    const wib = getWibStamp(nowMs);
    const zip = new JSZip();
    for (const entry of valid) {
      entry.po.masterSource = masterSource;
      entry.po.stockSourceUnit = $('poStockUnit')?.value || 'PCS';
      entry.po.priceAdjRate = entry.po.priceAdjRate !== undefined ? entry.po.priceAdjRate : 0;
      entry.po.downloadTimeLabel = wib.fullLabel;
      const workbook = await createWorkbook(entry.po, entry.mapped, getTaxRate());
      const buf = await workbook.xlsx.writeBuffer();
      zip.file(getPoFilename(entry.po, nowMs), buf);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const zipName = getBatchZipFilename(nowMs);
    const url = URL.createObjectURL(zipBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = zipName;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 300);
    showDashboardToast(`Berhasil mengunduh ${valid.length} file Excel dalam "${zipName}"`);
  } catch (err) {
    notify(err.message || 'Gagal membuat arsip ZIP.', true);
    showDashboardToast(err.message || 'Gagal membuat arsip ZIP.', true);
  } finally {
    if (btnZip) btnZip.innerHTML = prevHtml;
    setBusy(false);
  }
}

// ==================== INITIALIZATION ====================

async function initAutoPo() {
  if (!$('autoPoView')) return;

  const saved = await loadMasterFromLocal();
  if (saved?.products?.length) {
    products = saved.products;
    candidates = saved.candidates || saved.products;
    masterSource = saved.source || 'Master tersimpan';
  }
  updateMasterStatus();

  const dropzone = $('poDropZone');
  const pdfFile = $('poPdfFile');
  const pdfMulti = $('poPdfMultiFile');
  const masterFile = $('poMasterFile');

  if ($('poBtnPickSingle')) {
    $('poBtnPickSingle').addEventListener('click', e => {
      e.stopPropagation();
      pdfFile?.click();
    });
  }
  if ($('poBtnPickMulti')) {
    $('poBtnPickMulti').addEventListener('click', e => {
      e.stopPropagation();
      pdfMulti?.click();
    });
  }
  if ($('poBtnPickMaster')) {
    $('poBtnPickMaster').addEventListener('click', e => {
      e.stopPropagation();
      masterFile?.click();
    });
  }
  if ($('poBtnDownloadTemplate')) {
    $('poBtnDownloadTemplate').addEventListener('click', downloadMasterTemplate);
  }
  if ($('poBtnPickMasterInline')) {
    $('poBtnPickMasterInline').addEventListener('click', e => {
      e.stopPropagation();
      masterFile?.click();
    });
  }
  if (dropzone) {
    dropzone.addEventListener('click', e => {
      if (e.target.closest('button, input, label, select')) return;
      pdfMulti?.click();
    });
    dropzone.addEventListener('dragover', e => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
    dropzone.addEventListener('drop', e => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      handleMixedFiles(e.dataTransfer.files);
    });
  }

  pdfFile?.addEventListener('change', e => {
    if (e.target.files.length) processPdfFiles([...e.target.files]);
    e.target.value = '';
  });
  pdfMulti?.addEventListener('change', e => {
    if (e.target.files.length) processPdfFiles([...e.target.files]);
    e.target.value = '';
  });
  masterFile?.addEventListener('change', async e => {
    const f = e.target.files[0];
    if (f) await loadMasterFile(f);
    e.target.value = '';
  });

  $('poBtnClearMaster')?.addEventListener('click', async () => {
    products = [];
    candidates = [];
    masterSource = '';
    await clearMasterFromLocal();
    updateMasterStatus();
    remapAll();
    showDashboardToast('Master Price tersimpan berhasil dihapus.');
  });

  $('poBtnResetAll')?.addEventListener('click', () => {
    poList = [];
    activePoIndex = 0;
    po = null;
    mapped = [];
    notify();
    if ($('poFileStatus')) $('poFileStatus').textContent = '';
    renderBatchTabs();
    renderResults();
  });

  document.querySelectorAll('.po-view-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      view = btn.getAttribute('data-po-tab') || 'bi';
      document.querySelectorAll('.po-view-tab').forEach(other => {
        const isAct = other === btn;
        other.classList.toggle('active', isAct);
        other.setAttribute('aria-pressed', String(isAct));
      });
      renderResults();
    });
  });

  $('poTaxRate')?.addEventListener('input', () => {
    notify();
    renderResults();
  });
  $('poPriceAdjRate')?.addEventListener('input', () => {
    if (po) po.priceAdjRate = getPriceAdjRate();
    remapAll();
  });
  $('poStockUnit')?.addEventListener('change', renderResults);

  $('poBtnDownload')?.addEventListener('click', downloadCurrentExcel);
  $('poBtnDownloadAll')?.addEventListener('click', downloadAllZip);

  // Mapping dialog listeners
  $('poCloseDialog')?.addEventListener('click', () => $('poMappingDialog')?.close());
  $('poMapSku')?.addEventListener('change', () => {
    const sku = $('poMapSku').value.trim();
    const found = candidates.find(p => p.sku === sku);
    if (found) {
      const price = found.price * (1 - getPriceAdjRate());
      $('poMapName').value = found.name;
      $('poMapPrice').value = Math.round((price + Number.EPSILON) * 10000) / 10000;
    }
  });
  $('poMappingForm')?.addEventListener('submit', e => {
    e.preventDefault();
    if (editing < 0 || !mapped[editing]) return;
    const sku = $('poMapSku').value.trim();
    const name = $('poMapName').value.trim();
    const barcode = $('poMapBarcode').value.trim();
    const manualPrice = Number($('poMapPrice').value);
    if (!sku || !name || !Number.isFinite(manualPrice) || manualPrice < 0) return;

    const existing = candidates.find(p => p.sku === sku);
    const entry = {
      ...(existing || {}),
      sku,
      name,
      barcode,
      customPrice: manualPrice,
      price: manualPrice
    };
    const aliases = String(mapped[editing].barcode || '').split('/').map(s => s.trim()).filter(Boolean);
    products = products.filter(p => !aliases.includes(p.barcode) && p.barcode !== barcode);
    products.push(entry);
    if (!candidates.some(c => c.sku === sku)) candidates.push(entry);
    if (!masterSource) masterSource = 'Input manual sesi ini';
    updateMasterStatus();
    $('poMappingDialog').close();
    remapAll();
    showDashboardToast(`SKU BI "${sku}" diterapkan untuk baris ${editing + 1}.`);
  });

  setInterval(() => {
    if (!document.hidden && po) updateFilenamePreview();
  }, 15_000);
}

window.AutoPoApp = {
  processExternalFiles: handleMixedFiles,
  getLoadedCount: () => poList.filter(e => e.po).length
};

document.addEventListener('DOMContentLoaded', initAutoPo);

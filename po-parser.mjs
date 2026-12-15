// This parser intentionally supports Segari's original, text-based PO table.
// ponytail: fixed Segari columns; add a separate layout only with a verified sample.
const COLUMNS = [40, 65, 137, 228, 255, 294, 323, 368, 403, 455, 507, 571];
const MONTHS = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
const fail = message => { throw new Error(message); };

function ordered(items) {
  return [...items].sort((a, b) => Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x);
}

function text(items, separator = ' ') {
  return ordered(items).map(item => item.str).join(separator).replace(/\s+/g, ' ').trim();
}

function dateOnLine(items, label) {
  const marker = items.find(item => item.str.includes(label));
  if (!marker) fail(`Tanggal ${label.toLowerCase()} tidak ditemukan dalam PDF.`);
  const value = text(items.filter(item => item.x > marker.x && Math.abs(item.y - marker.y) < 2));
  const match = value.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/);
  const month = match && MONTHS.indexOf(match[2].toLowerCase());
  if (!match || month < 0) fail(`Tanggal pada "${label}" tidak dapat dibaca.`);
  const day = Number(match[1]), year = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) {
    fail(`Tanggal pada "${label}" tidak valid.`);
  }
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function number(value, label, row, money = false) {
  const raw = value.replace(/\s/g, '');
  const valid = money ? /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(raw) : /^\d+(?:\.\d+)?$/.test(raw);
  const result = Number(raw.replaceAll(',', ''));
  if (!valid || !Number.isFinite(result) || result <= 0) fail(`Baris ${row}: ${label} tidak valid ("${value}"). Periksa format PDF.`);
  return result;
}

function normalizePages(pages, targetWidth = 595.275) {
  if (!Array.isArray(pages) || !pages.length) fail('PDF tidak mempunyai halaman yang dapat dibaca.');
  return pages.map((page, index) => {
    if (!page.width || !page.height || !Array.isArray(page.items)) fail(`Data halaman ${index + 1} tidak valid.`);
    const scale = targetWidth / page.width;
    const items = page.items.filter(item => typeof item.str === 'string' && item.str.trim()).map(item => {
      if (!Array.isArray(item.transform) || !Number.isFinite(item.transform[4]) || !Number.isFinite(item.transform[5])) {
        fail(`Posisi teks pada halaman ${index + 1} tidak valid.`);
      }
      return {str: item.str.trim(), x: item.transform[4] * scale, y: item.transform[5] * scale};
    });
    if (!items.length) fail(`Halaman ${index + 1} tidak berisi teks yang dapat dibaca. Gunakan PDF PO asli; PDF hasil scan memerlukan OCR.`);
    return {items, height: page.height * scale};
  });
}

function parseSegari(normalized) {
  const all = normalized.flatMap(page => page.items);
  const documentText = all.map(item => item.str).join(' ');
  if (!/Purchase\s+Order/i.test(documentText) || !/(?:PT\s+Sayur\s+Untuk\s+Semua|Segari)/i.test(documentText)) {
    fail('Format belum didukung. Unggah PDF Purchase Order Segari / PT Sayur Untuk Semua.');
  }
  const first = normalized[0].items;
  const numberMatch = text(first).match(/\bNo\.\s*(\d{6}-PO-[A-Za-z0-9\-/]+)/i);
  if (!numberMatch) fail('Nomor Purchase Order Segari tidak ditemukan. Periksa PDF yang diunggah.');
  for (const header of ['Nama Barang', 'Barcode', 'Subtotal']) {
    if (!first.some(item => item.str.includes(header))) fail(`Kolom "${header}" tidak ditemukan. Format tabel PO ini belum didukung.`);
  }
  const supplierMarker = first.find(item => /Vendor\s*\/\s*Supplier/i.test(item.str));
  const supplier = supplierMarker ? text(first.filter(item => item.x > 170 && Math.abs(item.y - supplierMarker.y) < 2)) : '';
  if (!supplier) fail('Nama vendor/supplier tidak ditemukan.');
  const result = {
    customer: 'Segari',
    priceIncludesTax: true,
    number: numberMatch[1],
    transactionDate: dateOnLine(first, 'Waktu Transaksi'),
    deliveryDate: dateOnLine(first, 'Estimasi Waktu Pengantaran'),
    supplier,
    items: [],
    total: null,
    warnings: [],
  };

  for (const [pageIndex, page] of normalized.entries()) {
    const anchors = page.items.filter(item => item.x >= 40 && item.x < 65 && /^\d{1,4}$/.test(item.str)).sort((a, b) => b.y - a.y);
    const totals = page.items.filter(item => /^Total\s*\(Rp\)\s*:/i.test(item.str));
    for (const marker of totals) {
      if (result.total !== null) fail('Lebih dari satu total PO ditemukan. Unggah satu PO per file.');
      const raw = text(page.items.filter(item => item.x >= 507 && Math.abs(item.y - marker.y) < 2), '');
      result.total = number(raw, 'total PO', 'total', true);
    }
    const tableHeader = page.items.find(item => item.str === 'Nama Barang');
    const top = tableHeader ? tableHeader.y - 16 : page.height - 20;
    const bottom = totals.length ? totals[0].y + 4 : 20;
    const tableItems = page.items.filter(item => item.x >= 40 && item.x < 571 && item.y < top && item.y > bottom);
    for (const [index, anchor] of anchors.entries()) {
      const no = Number(anchor.str);
      if (no !== result.items.length + 1) fail(`Urutan barang tidak lengkap: diharapkan baris ${result.items.length + 1}, tetapi ditemukan ${no} (halaman ${pageIndex + 1}).`);
      const rowTop = index === 0 ? top : (anchors[index - 1].y + anchor.y) / 2;
      const rowBottom = index === anchors.length - 1 ? bottom : (anchors[index + 1].y + anchor.y) / 2;
      const row = tableItems.filter(item => item.y < rowTop && item.y > rowBottom);
      const cell = (column, compact = false) => text(row.filter(item => item.x >= COLUMNS[column] && item.x < COLUMNS[column + 1]), compact ? '' : ' ');
      const id = cell(1, true);
      if (!/^\d{11}$/.test(id)) fail(`Baris ${no}: ID barang harus berisi 11 digit (terbaca "${id}").`);
      const entry = {
        no, id,
        name: cell(2),
        poQty: number(cell(3, true), 'PO Qty', no),
        poUnit: cell(4),
        invQty: number(cell(5, true), 'Inv. Qty', no),
        invUnit: cell(6),
        inner: number(cell(7, true), 'Qty Inner', no),
        barcode: cell(8, true),
        price: number(cell(9, true), 'harga', no, true),
        subtotal: number(cell(10, true), 'subtotal', no, true),
      };
      if (!entry.name || !entry.poUnit || !entry.invUnit || !Number.isInteger(entry.inner)) fail(`Baris ${no}: nama barang, satuan, atau Qty Inner tidak lengkap.`);
      if (!/^\d{13}(?:\/\d{13})*$/.test(entry.barcode)) fail(`Baris ${no}: barcode 13 digit tidak dapat dibaca lengkap ("${entry.barcode}").`);
      if (Math.abs(entry.poQty * entry.price - entry.subtotal) > 0.02) fail(`Baris ${no}: PO Qty × harga tidak cocok dengan subtotal PDF. Konversi dihentikan agar nilai Excel tidak keliru.`);
      if (Math.abs(entry.poQty * entry.inner - entry.invQty) > 0.0001) fail(`Baris ${no}: PO Qty × Qty Inner tidak cocok dengan Inv. Qty PDF.`);
      result.items.push(entry);
    }
    // Detect an item whose row number disappeared, including on a new page.
    const ids = page.items.filter(item => item.x >= 65 && item.x < 137 && /^\d{11}$/.test(item.str));
    if (ids.length !== anchors.length) fail(`Halaman ${pageIndex + 1}: jumlah ID barang dan nomor baris berbeda. Ada baris yang tidak dapat dibaca lengkap.`);
  }
  if (!result.items.length) fail('Tabel barang tidak dapat dibaca. Gunakan PDF PO Segari asli dengan teks yang dapat dipilih.');
  if (result.total === null) fail('Total PO tidak ditemukan; kelengkapan hasil belum dapat diverifikasi.');
  const sum = result.items.reduce((value, item) => value + item.subtotal, 0);
  if (Math.abs(sum - result.total) > 0.02) fail(`Jumlah subtotal barang (${sum.toLocaleString('id-ID')}) berbeda dari total PDF (${result.total.toLocaleString('id-ID')}). Ada data yang hilang atau belum terbaca.`);
  return result;
}

function lineValue(items, label, left, right = 612) {
  const marker = items.find(item => item.str === label);
  if (!marker) fail(`Kolom "${label}" tidak ditemukan dalam PO AlloFresh.`);
  const value = text(items.filter(item => item.x >= left && item.x < right && Math.abs(item.y - marker.y) < 2));
  if (!value) fail(`Nilai "${label}" tidak dapat dibaca dalam PO AlloFresh.`);
  return value;
}

function numericDate(value, label) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) fail(`Tanggal "${label}" tidak dapat dibaca dalam PO AlloFresh.`);
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month) || date.getUTCDate() !== Number(day)) fail(`Tanggal "${label}" tidak valid.`);
  return `${year}-${month}-${day}`;
}

function parseAlloFresh(pages) {
  const normalized = normalizePages(pages, 612), first = normalized[0].items;
  for (const header of ['Barcode', 'Kode Barang', 'Nama Barang', 'Quantity Dipesan', 'UOM', 'Harga Barang', 'Jumlah', 'Normal', '(pack)', 'Free Good']) {
    if (!first.some(item => item.str === header)) fail(`Kolom "${header}" tidak ditemukan. Format tabel AlloFresh ini belum didukung dan perlu ditinjau.`);
  }
  const poNumber = lineValue(first, 'PO No', 130, 340);
  if (!/^PO\d{4}-\d+$/.test(poNumber)) fail('Nomor PO AlloFresh tidak dapat dibaca lengkap.');
  const result = {
    customer: 'AlloFresh',
    // Source price convention; normalized price/subtotal below include document VAT.
    priceIncludesTax: false,
    number: poNumber,
    transactionDate: numericDate(lineValue(first, 'Tanggal Order', 130, 340), 'Tanggal Order'),
    deliveryDate: numericDate(lineValue(first, 'Tanggal Pengiriman', 130, 340), 'Tanggal Pengiriman'),
    supplier: lineValue(first, 'Nama Supplier', 435),
    items: [], total: null, netTotal: null, taxAmount: null, warnings: [],
  };
  const columns = [39, 60, 130, 202, 289, 334, 383, 421, 459, 520, 594];
  for (const [pageIndex, page] of normalized.entries()) {
    const totals = page.items.filter(item => item.str === 'Total Harga');
    if (totals.length) {
      if (totals.length !== 1 || result.total !== null) fail('Lebih dari satu total PO ditemukan. Unggah satu PO per file.');
      result.netTotal = number(lineValue(page.items, 'Total Harga', 520), 'Total Harga', 'total', true);
      const taxText = lineValue(page.items, 'VAT', 520).replace(/\s/g, '');
      result.taxAmount = /^0(?:\.00)?$/.test(taxText) ? 0 : number(taxText, 'VAT', 'total', true);
      result.total = number(lineValue(page.items, 'Sub Total', 520), 'Sub Total', 'total', true);
      if (Math.abs(result.netTotal + result.taxAmount - result.total) > 0.02) fail('Total Harga + VAT berbeda dari Sub Total PO AlloFresh. Konversi dihentikan.');
    }
    const anchors = page.items.filter(item => item.x >= 39 && item.x < 60 && /^\d{1,4}$/.test(item.str)).sort((a, b) => b.y - a.y);
    const footer = totals[0] || page.items.find(item => item.str === 'Remark');
    const bottom = footer ? footer.y + 3 : 20;
    for (const [index, anchor] of anchors.entries()) {
      const no = Number(anchor.str);
      if (no !== result.items.length + 1) fail(`Urutan barang AlloFresh tidak lengkap: diharapkan baris ${result.items.length + 1}, ditemukan ${no} (halaman ${pageIndex + 1}).`);
      const rowBottom = anchors[index + 1] ? anchors[index + 1].y + 3 : bottom;
      const row = page.items.filter(item => item.y <= anchor.y + 3 && item.y > rowBottom);
      const cell = (column, compact = false) => text(row.filter(item => item.x >= columns[column] && item.x < columns[column + 1]), compact ? '' : ' ');
      const barcode = cell(1, true), id = cell(2, true), name = cell(3);
      if (!/^\d{13}$/.test(barcode)) fail(`Baris ${no}: barcode AlloFresh 13 digit tidak lengkap ("${barcode}").`);
      if (!/^[A-Z0-9]{8,20}$/i.test(id) || !name) fail(`Baris ${no}: kode atau nama barang AlloFresh tidak lengkap.`);
      const rawPoQty = number(cell(4, true), 'Quantity Normal (pack)', no);
      const rawFreeQtyText = cell(5, true);
      const rawFreeQty = !rawFreeQtyText || /^0(?:\.0+)?$/.test(rawFreeQtyText) ? 0 : number(rawFreeQtyText, 'Free Good (pcs)', no);
      if (rawFreeQty > 0) fail(`Baris ${no}: PO AlloFresh dengan Free Good lebih dari 0 belum didukung. Perlu ditinjau agar barang bonus tidak menjadi jumlah berbayar.`);
      const rawUom = number(cell(6, true), 'UOM', no);
      const invQty = number(cell(7, true), 'Total Qty (pcs)', no);
      const rawUnitPrice = number(cell(8, true), 'Harga Barang', no, true);
      const rawSubtotal = number(cell(9, true), 'Jumlah', no, true);
      if (!Number.isInteger(rawUom) || Math.abs(rawPoQty * rawUom - invQty) > 0.0001) fail(`Baris ${no}: Quantity Normal × UOM berbeda dari Total Qty (pcs) AlloFresh.`);
      if (Math.abs(invQty * rawUnitPrice - rawSubtotal) > 0.02) fail(`Baris ${no}: Total Qty × Harga Barang berbeda dari Jumlah AlloFresh.`);
      result.items.push({no, id, name, poQty: rawPoQty, poUnit: 'pack', invQty, invUnit: 'PCS', inner: rawUom, barcode,
        rawUnitPrice, rawSubtotal, rawPriceBasis: 'excl tax / PCS', rawPoQty, rawUom, rawFreeQty, rawFreeQtyText});
    }
    const barcodes = page.items.filter(item => item.x >= 60 && item.x < 130 && /^\d{13}$/.test(item.str));
    if (barcodes.length !== anchors.length) fail(`Halaman ${pageIndex + 1}: jumlah barcode dan nomor baris AlloFresh berbeda. Ada baris yang tidak terbaca lengkap.`);
  }
  if (!result.items.length) fail('Tabel barang AlloFresh tidak dapat dibaca. Gunakan PDF asli dengan teks yang dapat dipilih.');
  if (result.total === null || result.netTotal === null || result.taxAmount === null) fail('Total Harga, VAT, atau Sub Total AlloFresh tidak ditemukan.');
  const sum = result.items.reduce((value, item) => value + item.rawSubtotal, 0);
  if (Math.abs(sum - result.netTotal) > 0.02) fail('Jumlah nilai barang berbeda dari Total Harga AlloFresh. Ada data yang hilang atau belum terbaca.');
  result.taxRate = result.taxAmount / result.netTotal;
  const roundMoney = value => Math.round((value + Number.EPSILON) * 100) / 100;
  if (result.items.length > 1 && result.taxAmount > 0) {
    result.taxAllocation = 'proportional';
    result.warnings.push('Pajak dokumen dialokasikan proporsional ke nilai barang; harga asli sebelum pajak tetap disimpan.');
  }
  let allocated = 0;
  for (const [index, item] of result.items.entries()) {
    // Allocate document VAT; give the final line the remaining cents so totals agree.
    item.subtotal = index === result.items.length - 1 ? roundMoney(result.total - allocated) : roundMoney(item.rawSubtotal * (1 + result.taxRate));
    item.taxAmount = roundMoney(item.subtotal - item.rawSubtotal);
    item.price = item.subtotal / item.poQty;
    allocated += item.subtotal;
  }
  if (Math.abs(result.items.reduce((value, item) => value + item.subtotal, 0) - result.total) > 0.02) fail('Nilai termasuk VAT barang berbeda dari total PO AlloFresh.');
  return result;
}

const EXT_MONTHS = {
  januari: 1, january: 1, jan: 1,
  februari: 2, february: 2, feb: 2,
  maret: 3, march: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5, may: 5,
  juni: 6, june: 6, jun: 6,
  juli: 7, july: 7, jul: 7,
  agustus: 8, august: 8, aug: 8, ags: 8,
  september: 9, sept: 9, sep: 9,
  oktober: 10, october: 10, okt: 10, oct: 10,
  november: 11, nov: 11,
  desember: 12, december: 12, des: 12, dec: 12,
};

function parseIndonesianDate(str) {
  const match = str.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/);
  if (!match) return '';
  const m = EXT_MONTHS[match[2].toLowerCase()];
  if (!m) return '';
  return `${match[3]}-${String(m).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
}

function parseUsDate(str) {
  const match = str.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (!match) return '';
  return `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
}

function parseIdNumber(str) {
  if (!str) return 0;
  const clean = str.replace(/IDR|Rp\s*/gi, '').replace(/\s/g, '').replace(/\./g, '').replace(/,/g, '.');
  return Number(clean);
}

function parseEnNumber(str) {
  if (!str) return 0;
  const clean = str.replace(/IDR|Rp\s*/gi, '').replace(/\s/g, '').replace(/,/g, '');
  return Number(clean);
}

function allocateTaxHelper(items, netTotal, taxAmount, total) {
  const taxRate = netTotal > 0 ? taxAmount / netTotal : 0.11;
  const roundMoney = v => Math.round((v + Number.EPSILON) * 100) / 100;
  let allocated = 0;
  for (const [index, item] of items.entries()) {
    item.subtotal = index === items.length - 1 ? roundMoney(total - allocated) : roundMoney(item.rawSubtotal * (1 + taxRate));
    item.taxAmount = roundMoney(item.subtotal - item.rawSubtotal);
    item.price = item.subtotal / item.poQty;
    allocated += item.subtotal;
  }
}

function parseDarkstore(pages) {
  const scale = 595.275 / pages[0].width;
  const allPagesItems = pages.map(p => p.items.filter(it => it.str && it.str.trim()).map(it => ({
    str: it.str.trim(),
    x: it.transform[4] * scale,
    y: it.transform[5] * scale,
  })));

  const fullText = allPagesItems.flatMap(p => p.map(it => it.str)).join(' ');
  const p1Text = allPagesItems[0].map(it => it.str).join(' ');

  const poNumMatch = p1Text.match(/PO Number\s*:\s*([A-Za-z0-9\-]+)/i);
  const poNum = poNumMatch ? poNumMatch[1] : '';

  const orderDateMatch = p1Text.match(/Order Date[^\:]*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  const orderDate = orderDateMatch ? parseUsDate(orderDateMatch[1]) : '';

  const delivDateMatch = p1Text.match(/Delivery Date[^\:]*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  const delivDate = delivDateMatch ? parseUsDate(delivDateMatch[1]) : '';

  const vendorMatch = p1Text.match(/Vendor\s*:\s*([^|\n]+)/i);
  const supplier = vendorMatch ? vendorMatch[1].trim() : 'PT BORWITA INDAH';

  const subtotalMatch = fullText.match(/Subtotal\s*(?:Rp)?\s*([\d,]+)/i);
  const netTotal = subtotalMatch ? parseEnNumber(subtotalMatch[1]) : 0;

  const taxesMatch = fullText.match(/Taxes\s*(?:Rp)?\s*([\d,]+)/i);
  const taxAmount = taxesMatch ? parseEnNumber(taxesMatch[1]) : 0;

  const totalMatch = fullText.match(/\bTotal\s*(?:Rp)?\s*([\d,]+)/i);
  const total = totalMatch ? parseEnNumber(totalMatch[1]) : 0;

  const items = [];
  for (let pIdx = 0; pIdx < allPagesItems.length; pIdx++) {
    const pItems = allPagesItems[pIdx];
    const anchors = pItems.filter(it => it.x >= 25 && it.x <= 45 && /^\d+$/.test(it.str)).sort((a,b) => b.y - a.y);
    if (!anchors.length) continue;

    const footers = pItems.filter(it => /Subtotal|Amount in Word|TERM & CONDITION/i.test(it.str));
    const pageBottom = footers.length ? Math.max(...footers.map(f => f.y)) + 5 : 20;

    for (let i = 0; i < anchors.length; i++) {
      const cur = anchors[i];
      const no = Number(cur.str);
      const nextY = i < anchors.length - 1 ? anchors[i+1].y : (pageBottom - 10);
      const row = pItems.filter(it => it.y <= cur.y + 10 && it.y > nextY + 10);

      const barcodeItem = row.find(it => /^\d{13}$/.test(it.str));
      const barcode = barcodeItem ? barcodeItem.str : '';

      const nameItems = row.filter(it => it.x >= 120 && it.x < 300);
      let fullName = nameItems.map(it => it.str).join(' ').trim();
      let sku = '';
      const skuMatch = fullName.match(/^(GS\d+)\s*(.*)$/);
      if (skuMatch) {
        sku = skuMatch[1];
        fullName = skuMatch[2];
      }

      const rightItems = row.filter(it => it.x >= 370).sort((a,b) => a.x - b.x);
      const rightText = rightItems.map(it => it.str).join(' ');

      const qtyMatch = rightText.match(/(\d[\d,]*)\s*(pcs|per\s*pack|pack)/i);
      const poQty = qtyMatch ? Number(qtyMatch[1].replace(/,/g, '')) : 0;
      const poUnit = qtyMatch && qtyMatch[2].includes('pack') ? 'pack' : 'pcs';

      const priceMatch = rightText.match(/(\d{1,3}(?:,\d{3})*\.\d{2})/);
      const rawUnitPrice = priceMatch ? parseEnNumber(priceMatch[1]) : 0;

      const amtMatch = rightText.match(/Rp\s*([\d,]+)/);
      const rawSubtotal = amtMatch ? parseEnNumber(amtMatch[1]) : (poQty * rawUnitPrice);

      items.push({
        no,
        id: sku || barcode,
        name: fullName,
        poQty,
        poUnit,
        invQty: poQty,
        invUnit: 'PCS',
        inner: 1,
        barcode,
        rawUnitPrice,
        rawSubtotal,
        rawPriceBasis: 'excl tax / PCS',
      });
    }
  }

  allocateTaxHelper(items, netTotal, taxAmount, total);

  return {
    customer: 'Darkstore',
    priceIncludesTax: false,
    number: poNum,
    transactionDate: orderDate,
    deliveryDate: delivDate,
    supplier,
    items,
    netTotal,
    taxAmount,
    taxRate: netTotal > 0 ? taxAmount / netTotal : 0.11,
    total,
    warnings: ['Pajak dokumen dialokasikan proporsional ke nilai barang; harga asli sebelum pajak tetap disimpan.'],
  };
}

function parseSayurbox(pages) {
  const scale = 595.275 / pages[0].width;
  const items = pages[0].items.filter(it => it.str && it.str.trim()).map(it => ({
    str: it.str.trim(),
    x: it.transform[4] * scale,
    y: it.transform[5] * scale,
  }));

  const allText = items.map(it => it.str).join(' ');
  const poNumMatch = allText.match(/No\.\s*([A-Za-z0-9\/]+)/i);
  const poNum = poNumMatch ? poNumMatch[1] : '';

  const orderDateMatch = allText.match(/Tgl Order\s*:\s*([^\n]+?)(?:Tgl Pengiriman|Nama Suplier|$)/i);
  const orderDate = orderDateMatch ? parseIndonesianDate(orderDateMatch[1]) : '';

  const delivDateMatch = allText.match(/Tgl Pengiriman\s*:\s*([^\n]+?)(?:Nama Suplier|PO Type|$)/i);
  const delivDate = delivDateMatch ? parseIndonesianDate(delivDateMatch[1]) : '';

  const supplierMatch = allText.match(/Nama Suplier\s*:\s*([^\n]+?)(?:PO Type|PO Payment|$)/i);
  const supplier = supplierMatch ? supplierMatch[1].trim() : 'PT Borwita Indah';

  const subtotalMatch = allText.match(/Subtotal\s*(?:Rp)?\s*([\d\.,]+)/i);
  const netTotal = subtotalMatch ? parseIdNumber(subtotalMatch[1]) : 0;

  const ppnMatch = allText.match(/Pajak PPN\s*(?:Rp)?\s*([\d\.,]+)/i);
  const taxAmount = ppnMatch ? parseIdNumber(ppnMatch[1]) : 0;

  const totalNearItems = items.filter(it => it.y <= 470 && it.y >= 450);
  const totalText = totalNearItems.map(it => it.str).join(' ');
  const totalMatch = totalText.match(/([\d\.,]+)/);
  const total = totalMatch ? parseIdNumber(totalMatch[1]) : (netTotal + taxAmount);

  const rowAnchors = items.filter(it => it.x >= 35 && it.x <= 50 && /^\d+$/.test(it.str) && it.y < 585 && it.y > 530).sort((a,b) => b.y - a.y);
  const rows = [];
  for (let i = 0; i < rowAnchors.length; i++) {
    const cur = rowAnchors[i];
    const no = Number(cur.str);
    const nextY = i < rowAnchors.length - 1 ? rowAnchors[i+1].y : 530;
    const rItems = items.filter(it => it.y <= cur.y + 5 && it.y > nextY + 5);
    const rText = rItems.map(it => it.str).join(' ');

    const skuItem = rItems.find(it => it.x >= 55 && it.x < 95 && /^\d+$/.test(it.str));
    const sku = skuItem ? skuItem.str : '';

    const barcodeMatch = rText.match(/(\d{13})/);
    const barcode = barcodeMatch ? barcodeMatch[1] : '';

    const nameItems = rItems.filter(it => it.x >= 95 && it.x < 170);
    const name = nameItems.map(it => it.str).join(' ').trim();

    const qtyItem = rItems.find(it => it.x >= 240 && it.x < 275 && /^\d+$/.test(it.str));
    const poQty = qtyItem ? Number(qtyItem.str) : 0;

    const unitItem = rItems.find(it => it.x >= 355 && it.x < 385);
    const poUnit = unitItem ? unitItem.str : 'pack';

    const priceItem = rItems.find(it => it.x >= 385 && it.x < 440 && it.str.includes('Rp'));
    const rawUnitPrice = priceItem ? parseIdNumber(priceItem.str) : 0;

    const subItem = rItems.find(it => it.x >= 440 && it.x < 505 && it.str.includes('Rp'));
    const rawSubtotal = subItem ? parseIdNumber(subItem.str) : (poQty * rawUnitPrice);

    rows.push({
      no,
      id: sku || barcode,
      name,
      poQty,
      poUnit,
      invQty: poQty,
      invUnit: 'PCS',
      inner: 1,
      barcode,
      rawUnitPrice,
      rawSubtotal,
      rawPriceBasis: 'excl tax / PCS',
    });
  }

  allocateTaxHelper(rows, netTotal, taxAmount, total);

  return {
    customer: 'Sayurbox',
    priceIncludesTax: false,
    number: poNum,
    transactionDate: orderDate,
    deliveryDate: delivDate,
    supplier,
    items: rows,
    netTotal,
    taxAmount,
    taxRate: netTotal > 0 ? taxAmount / netTotal : 0.11,
    total,
    warnings: ['Pajak PPN 11% dialokasikan proporsional ke nilai barang; harga asli sebelum pajak tetap disimpan.'],
  };
}

function parseGoTo(pages) {
  const scale = 595.275 / pages[0].width;
  const p1Items = pages[0].items.filter(it => it.str && it.str.trim()).map(it => ({
    str: it.str.trim(),
    x: it.transform[4] * scale,
    y: it.transform[5] * scale,
  }));

  const allP1Text = p1Items.map(it => it.str).join(' ');
  const poNumMatch = allP1Text.match(/\b(3\d{9})\b/) || allP1Text.match(/PO number[\s\S]*?(\d{10})/i);
  const poNum = poNumMatch ? poNumMatch[1] : '';

  const dates = [...allP1Text.matchAll(/\b(\d{1,2}\s+[A-Za-z]+\s+\d{4})\b/g)].map(m => parseIndonesianDate(m[1]));
  const orderDate = dates[0] || '';
  const delivDate = dates[1] || '';

  const vendorMatch = allP1Text.match(/Vendor\s*Name[\s\S]*?:\s*([^:\n]+?)(?:Ship to|HUB|$)/i);
  const supplier = vendorMatch ? vendorMatch[1].trim() : 'PT. BORWITA INDAH';

  const idrTotals = [...allP1Text.matchAll(/IDR\s*([\d\.,]+)/g)].map(m => parseIdNumber(m[1]));
  const netTotal = idrTotals[0] || 0;
  const taxAmount = idrTotals[1] || 0;
  const total = idrTotals[2] || (netTotal + taxAmount);

  const rowAnchors = p1Items.filter(it => it.x >= 65 && it.x <= 75 && /^\d+$/.test(it.str) && it.y >= 470 && it.y <= 530).sort((a,b) => b.y - a.y);
  const items = [];
  for (let i = 0; i < rowAnchors.length; i++) {
    const cur = rowAnchors[i];
    const no = Number(cur.str);
    const nextY = i < rowAnchors.length - 1 ? rowAnchors[i+1].y : 470;
    const row = p1Items.filter(it => it.y <= cur.y + 5 && it.y > nextY + 5);
    const rowText = row.map(it => it.str).join(' ');

    const itemCodeMatch = rowText.match(/(PA\d{13})/);
    const id = itemCodeMatch ? itemCodeMatch[1] : '';

    const barcodeMatch = rowText.match(/(\d{13})/);
    const barcode = barcodeMatch ? barcodeMatch[1] : (id.replace(/^PA/, ''));

    const nameItems = row.filter(it => it.x >= 140 && it.x < 280);
    const name = nameItems.map(it => it.str).join(' ').trim();

    let poQty = 0;
    const qtyUpcItem = row.find(it => it.x >= 270 && it.x < 360 && /^\d+\s+\d{13}$/.test(it.str));
    if (qtyUpcItem) {
      const parts = qtyUpcItem.str.split(/\s+/);
      poQty = Number(parts[0]);
    } else {
      const qMatch = rowText.match(/(\d+)\s+\d{13}/);
      if (qMatch) poQty = Number(qMatch[1]);
    }

    const priceItem = row.find(it => it.x >= 370 && it.x < 425 && /^[\d\.]+$/.test(it.str));
    const rawUnitPrice = priceItem ? parseIdNumber(priceItem.str) : 0;

    const totalItem = row.find(it => it.x >= 470 && it.x < 540 && /^[\d\.]+$/.test(it.str));
    const rawSubtotal = totalItem ? parseIdNumber(totalItem.str) : (poQty * rawUnitPrice);

    items.push({
      no,
      id,
      name,
      poQty,
      poUnit: 'PCS',
      invQty: poQty,
      invUnit: 'PCS',
      inner: 1,
      barcode,
      rawUnitPrice,
      rawSubtotal,
      rawPriceBasis: 'excl tax / PCS',
    });
  }

  allocateTaxHelper(items, netTotal, taxAmount, total);

  return {
    customer: 'GoTo',
    priceIncludesTax: false,
    number: poNum,
    transactionDate: orderDate,
    deliveryDate: delivDate,
    supplier,
    items,
    netTotal,
    taxAmount,
    taxRate: netTotal > 0 ? taxAmount / netTotal : 0.11,
    total,
    warnings: ['Pajak VAT 11% dialokasikan proporsional ke nilai barang; harga asli sebelum pajak tetap disimpan.'],
  };
}

function parseAstro(pages) {
  const p1Text = pages[0].items.map(it => it.str).join(' ');
  const summaryPage = [...pages].reverse().find(p => /\bSubtotal\b/i.test(p.items.map(it => it.str).join(' '))) || pages[pages.length - 1];
  const rawSummaryText = summaryPage.items.map(it => it.str).join(' ');
  const subIdx = rawSummaryText.search(/\bSubtotal\b/i);
  const summaryText = subIdx >= 0 ? rawSummaryText.slice(subIdx) : rawSummaryText;

  const poNumMatch = p1Text.match(/PO Number\s*([A-Za-z0-9\/]+)/i);
  const poNum = poNumMatch ? poNumMatch[1] : '';

  const dateMatch = p1Text.match(/\bDate\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
  const orderDate = dateMatch ? parseIndonesianDate(dateMatch[1]) : '';

  const shipDateMatch = p1Text.match(/Shipping Date\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
  const delivDate = shipDateMatch ? parseIndonesianDate(shipDateMatch[1]) : '';

  const vendorMatch = p1Text.match(/Vendor Name\s*([^\n]+?)(?:Contact|Payment Terms|$)/i);
  const supplier = vendorMatch ? vendorMatch[1].trim() : 'PT Borwita Indah';

  const subtotalMatch = summaryText.match(/Subtotal\s*(?:Rp)?\s*([\d\.,]+)/i);
  const netTotal = subtotalMatch ? parseIdNumber(subtotalMatch[1]) : 0;

  const discountMatch = summaryText.match(/Total Discount\s*(?:Rp)?\s*([\d\.,]+)/i);
  const discount = discountMatch ? parseIdNumber(discountMatch[1]) : 0;

  const taxMatch = summaryText.match(/\bTax\s*(?:Rp)?\s*([\d\.,]+)/i);
  const taxAmount = taxMatch ? parseIdNumber(taxMatch[1]) : 0;

  const totalMatch = summaryText.match(/\bTotal\s*(?:Rp)?\s*([\d\.,]+)/i);
  const total = totalMatch ? parseIdNumber(totalMatch[1]) : 0;

  const items = [];
  let no = 0;
  for (let i = 0; i < pages.length; i++) {
    const pageItems = pages[i].items.filter(it => it.str && it.str.trim()).map(it => ({
      str: it.str.trim(),
      x: it.transform[4],
      y: it.transform[5],
    })).sort((a,b) => Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x);

    const barcodes = pageItems.filter(it => it.x >= 20 && it.x <= 30 && /^\d{13}$/.test(it.str)).sort((a,b) => b.y - a.y);
    for (let j = 0; j < barcodes.length; j++) {
      no++;
      const cur = barcodes[j];
      const nextY = j < barcodes.length - 1 ? barcodes[j+1].y : (i < pages.length - 1 ? 0 : 300);
      const rowItems = pageItems.filter(it => it.y <= cur.y + 10 && it.y > nextY + 10 && it.x > 30);
      const rowText = rowItems.map(it => it.str).join(' ');

      const rpMatches = [...rowText.matchAll(/(?:Rp\s*)?([\d\.,]+)(?:\s*Rp)?/g)]
        .map(m => m[1])
        .filter(s => /[\.,]/.test(s) && parseIdNumber(s) > 100);

      const qtyMatch = rowText.match(/(\d+)\s+Rp/);
      const poQty = qtyMatch ? Number(qtyMatch[1]) : 0;

      const namePart = rowText.split(/\b\d+\s+Rp/)[0] || '';
      const name = namePart.replace(/Quick Commerce/gi, '').trim();

      const rawUnitPrice = rpMatches.length >= 1 ? parseIdNumber(rpMatches[0]) : 0;
      const rawSubtotal = rpMatches.length >= 3 ? parseIdNumber(rpMatches[2]) : (poQty * rawUnitPrice);

      items.push({
        no,
        id: cur.str,
        name,
        poQty,
        poUnit: 'PCS',
        invQty: poQty,
        invUnit: 'PCS',
        inner: 1,
        barcode: cur.str,
        rawUnitPrice,
        rawSubtotal,
        rawPriceBasis: 'excl tax / PCS',
      });
    }
  }

  const taxRate = netTotal > 0 ? taxAmount / (netTotal - discount) : 0.11;
  const roundMoney = v => Math.round((v + Number.EPSILON) * 100) / 100;
  let allocated = 0;
  for (const [index, item] of items.entries()) {
    item.subtotal = index === items.length - 1 ? roundMoney(total - allocated) : roundMoney(item.rawSubtotal * (1 + taxRate));
    item.taxAmount = roundMoney(item.subtotal - item.rawSubtotal);
    item.price = item.subtotal / item.poQty;
    allocated += item.subtotal;
  }

  return {
    customer: 'Astro',
    priceIncludesTax: false,
    number: poNum,
    transactionDate: orderDate,
    deliveryDate: delivDate,
    supplier,
    items,
    netTotal,
    taxAmount,
    taxRate,
    total,
    warnings: ['Pajak PPN 11% dialokasikan proporsional ke nilai barang; harga asli sebelum pajak tetap disimpan.'],
  };
}

export function parsePurchaseOrder(pages) {
  const normalized = normalizePages(pages);
  const documentText = normalized.flatMap(page => page.items).map(item => item.str).join(' ');
  if (/Purchase\s+Order/i.test(documentText) && /(?:PT\s+Sayur\s+Untuk\s+Semua|Segari)/i.test(documentText)) return parseSegari(normalized);
  if (/Purchase\s+Order/i.test(documentText) && /(?:PT\s+Allo\s*Fresh\s+Indonesia|DC\s+AlloFresh)/i.test(documentText)) return parseAlloFresh(pages);
  if (/DARKSTORE/i.test(documentText)) return parseDarkstore(pages);
  if (/(?:PT\s+Kreasi\s+Nostra\s+Mandiri|Sayurbox)/i.test(documentText)) return parseSayurbox(pages);
  if (/(?:PT\s+GOTO\s+SOLUSI\s+NIAGA|GOTO)/i.test(documentText)) return parseGoTo(pages);
  if (/(?:PT\s+Astro\s+Technologies|Astro\s+Admin|FCFS)/i.test(documentText)) return parseAstro(pages);
  fail('Format PO belum didukung. Format yang telah diuji: Segari, AlloFresh, Darkstore, Sayurbox, GoTo, dan Astro. Gunakan PDF asli dengan susunan kolom yang sesuai; format lain perlu ditinjau.');
}

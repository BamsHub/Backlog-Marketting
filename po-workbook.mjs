const HEADERS = [
  'SKU ID SEGARI', 'SKU NAME SEGARI', 'Barcode Product', 'Gramasi', 'Inner QTY (PCS/CTN)',
  'Price Inc tax (per ctn)', 'Price Inc tax \n(per pcs)', 'QTY PO', 'UOM', 'Total PO (pcs)',
  'Total Price', '', '', 'SKUBI', 'SKU Name', 'Harga BI', 'QTY', 'LPTT',
  'Total Value inc. Tax', 'GAP', 'DP FEEDBACK'
];
const WIDTHS = [
  14.5546875, 62.44140625, 16.5546875, 14.6640625, 20.5546875,
  20.88671875, 22.21875, 8.109375, 7, 14.109375,
  11, 6.5546875, 3, 12.88671875, 46.44140625, 8.5546875,
  6.5546875, 10.109375, 18.21875, 5.5546875, 14.109375
];
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const formula = (f, result) => ({ formula: f, result });
const text = value => String(value ?? '').trim();

const excel = namespace => {
  const api = namespace || globalThis.ExcelJS;
  if (!api?.Workbook) throw new Error('Komponen Excel belum siap. Muat ulang aplikasi.');
  return api;
};

function number(value, label, positive = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || (positive ? value <= 0 : value < 0)) {
    throw new Error(`${label} harus berupa angka ${positive ? 'lebih dari nol' : 'nol atau lebih'}.`);
  }
  return value;
}

function date(value, label) {
  const match = text(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  const result = value instanceof Date
    ? new Date(value)
    : match
      ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]))
      : null;
  if (!result || !Number.isFinite(result.getTime()) || (match && (result.getUTCMonth() !== +match[2] - 1 || result.getUTCDate() !== +match[3]))) {
    throw new Error(`${label} tidak valid. Gunakan tanggal YYYY-MM-DD.`);
  }
  return result;
}

function product(value, barcode, label, adjMultiplier = 1) {
  if (!value || !text(value.sku) || !text(value.name) || !text(barcode)) {
    throw new Error(`${label}: barcode, SKU BI, dan nama master harus lengkap.`);
  }
  const rawPrice = number(value.selectedPrice ?? value.price, `${label}: harga BI`);
  const price = (value.astroAdjusted || value.customPrice != null) ? rawPrice : rawPrice * adjMultiplier;
  return {
    ...value,
    barcode: text(barcode),
    sku: text(value.sku),
    name: text(value.name),
    price,
    astroAdjusted: adjMultiplier !== 1 || Boolean(value.astroAdjusted)
  };
}

const sameProduct = (a, b) => a.sku === b.sku && a.name === b.name && a.price === b.price;
const optionalNumber = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

function stockNote(master) {
  if (!master) return 'Belum dicocokkan ke Master Barang.';
  const missing = [['stockCakung', 'Cakung'], ['stockUtama', 'Utama'], ['stockOm', 'OM']]
    .filter(([key]) => optionalNumber(master[key]) === null)
    .map(([, label]) => label);
  return [
    text(master.stockNote),
    missing.length ? `Stok ${missing.join(', ')} tidak tersedia; sel dikosongkan.` : ''
  ].filter(Boolean).join(' ');
}

/**
 * Bangun workbook Excel A:U Borwita langsung dari hasil pembacaan PDF PO.
 * - Jika Master BI terisi (penuh/sebagian), kolom N:T memakai VLOOKUP ke sheet Master Barang + LPTT + Total + GAP.
 * - Jika Master BI belum diunggah, kolom A:L dan Q tetap terisi penuh langsung dari PDF tanpa error #N/A.
 */
export async function createWorkbook(po, mappedItems, taxRate = 0.11, namespace) {
  const ExcelJS = excel(namespace);
  number(taxRate, 'PPN');
  if (taxRate > 1) throw new Error('Isi PPN sebagai desimal, misalnya 0.11 untuk 11%.');
  if (!po || !text(po.number) || !Array.isArray(mappedItems) || !mappedItems.length) {
    throw new Error('PO dan barang belum lengkap.');
  }
  if (po.items && po.items.length !== mappedItems.length) {
    throw new Error('Jumlah baris hasil tidak sama dengan PDF.');
  }

  const fallbackDate = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const created = date(po.transactionDate || fallbackDate, 'Created Date');
  const inbound = date(po.deliveryDate || po.transactionDate || fallbackDate, 'Inbound Date');
  const customAdjRate = typeof po.priceAdjRate === 'number' ? po.priceAdjRate : 0;
  const adjMultiplier = 1 - customAdjRate;

  const masterByBarcode = new Map();
  const masterBySku = new Map();

  const items = mappedItems.map((item, index) => {
    const label = `Barang ${index + 1}`;
    if (!text(item.id) || !text(item.name) || !text(item.invUnit) || !text(item.poUnit)) {
      throw new Error(`${label}: data PDF belum lengkap.`);
    }
    for (const field of ['poQty', 'invQty', 'price', 'subtotal']) {
      number(item[field], `${label}: ${field}`);
    }
    number(item.inner, `${label}: inner`, true);
    if (po.priceIncludesTax === false && item.rawUnitPrice != null) {
      number(item.rawUnitPrice, `${label}: harga asli PDF sebelum pajak`);
    }

    const fallbackBarcode = text(item.selectedBarcode || item.master?.barcode || String(item.barcode || '').split('/')[0] || item.id);
    if (!item.master) {
      return { ...item, master: null, selectedBarcode: fallbackBarcode };
    }

    const barcode = text(item.selectedBarcode || item.master.barcode);
    const master = product(item.master, barcode, label, adjMultiplier);
    if (text(item.master.barcode) !== barcode) {
      throw new Error(`${label}: barcode pilihan tidak cocok dengan master.`);
    }
    const oldBarcode = masterByBarcode.get(barcode);
    const oldSku = masterBySku.get(master.sku);
    if ((oldBarcode && !sameProduct(oldBarcode, master)) || (oldSku && !sameProduct(oldSku, master))) {
      throw new Error(`${label}: master duplikat memiliki SKU, nama, atau harga berbeda.`);
    }
    masterByBarcode.set(barcode, master);
    masterBySku.set(master.sku, master);
    return { ...item, master, selectedBarcode: barcode };
  });

  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  if (po.total != null && Math.abs(number(po.total, 'Total PDF') - subtotal) > 0.02) {
    throw new Error('Jumlah subtotal barang tidak sama dengan total PDF. Periksa hasil pembacaan.');
  }

  const hasAnyMaster = masterByBarcode.size > 0;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Backlog Marketting — Auto PO';
  workbook.calcProperties = { fullCalcOnLoad: true, forceFullCalc: true, calcMode: 'auto' };

  const stamp = `${String(created.getUTCDate()).padStart(2, '0')}${String(created.getUTCMonth() + 1).padStart(2, '0')}${String(created.getUTCFullYear()).slice(-2)}`;
  const sheet = workbook.addWorksheet(`PO ${stamp}`, { views: [{ state: 'frozen', ySplit: 5, xSplit: 2 }] });
  const masterSheet = workbook.addWorksheet('Master Barang');
  const last = items.length + 5;
  const masterLast = Math.max(2, masterByBarcode.size + 1);

  WIDTHS.forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
  for (let r = 1; r <= last; r++) {
    sheet.getRow(r).height = r === 5 ? 45 : r >= 6 ? 36 : 27;
    for (let c = 1; c <= 21; c++) {
      const cell = sheet.getCell(r, c);
      cell.font = { name: 'Arial', size: 10, color: { argb: 'FF000000' } };
      cell.alignment = { vertical: 'middle' };
    }
  }

  sheet.getCell('A1').value = 'PO ID';
  const shortPo = text(po.number).match(/(?:^|-)PO-(\d+)(?:-|$)/i)?.[1] || text(po.number);
  sheet.getCell('B1').value = /^\d+$/.test(shortPo) && Number.isSafeInteger(Number(shortPo)) ? Number(shortPo) : shortPo;
  sheet.getCell('A2').value = 'Created Date';
  sheet.getCell('B2').value = created;
  sheet.getCell('A3').value = 'Inbound Date';
  sheet.getCell('B3').value = inbound;
  for (const address of ['A1', 'B1', 'A2', 'B2', 'A3', 'B3']) {
    sheet.getCell(address).font = { name: 'Arial', size: 10, bold: true };
  }
  for (const address of ['B2', 'B3']) {
    sheet.getCell(address).numFmt = 'dddd", "d" "mmm" "yyyy';
  }
  for (const address of ['A3', 'B3']) {
    sheet.getCell(address).fill = fill('FF4472C4');
    sheet.getCell(address).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  }

  sheet.mergeCells('O2:R2');
  sheet.getCell('O2').value = 'PPN sesuai template';
  sheet.getCell('O2').alignment = { horizontal: 'right', vertical: 'middle' };
  sheet.getCell('S2').value = taxRate;
  sheet.getCell('S2').numFmt = '0.00%';
  sheet.getCell('S2').fill = fill('FFFFF2CC');
  sheet.getCell('S2').dataValidation = {
    type: 'decimal',
    operator: 'between',
    allowBlank: false,
    formulae: [0, 1],
    showErrorMessage: true,
    errorTitle: 'PPN tidak valid',
    error: 'Masukkan nilai 0% sampai 100%.'
  };

  HEADERS.forEach((header, i) => {
    if (!header) return;
    const cell = sheet.getCell(5, i + 1);
    const customerName = text(po.customer || 'CUSTOMER').toUpperCase();
    const discPct = Math.round(customAdjRate * 10000) / 100;
    const biHeader = discPct !== 0 ? `Harga BI (Diskon ${discPct}%)` : 'Harga BI';
    cell.value = header.includes('SEGARI') ? header.replace('SEGARI', customerName) : (i === 15 ? biHeader : header);
    cell.fill = fill(i < 11 ? 'FF38761D' : i < 18 ? 'FFFFE1CC' : 'FFFFFF00');
    cell.font = {
      name: i < 11 ? 'Calibri' : 'Arial',
      size: i < 11 ? 12 : 10,
      bold: true,
      color: { argb: i < 11 ? 'FFFFFFFF' : 'FF000000' }
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  masterSheet.columns = [
    { header: 'Barcode', key: 'barcode', width: 22 },
    { header: 'SKU BI', key: 'sku', width: 20 },
    { header: 'Nama BI', key: 'name', width: 65 },
    { header: 'Harga BI', key: 'price', width: 18 },
    { header: 'Barcode asli PDF', key: 'original', width: 48 },
    { header: 'Inner master', key: 'innerMaster', width: 16 },
    { header: 'Stok BASE Cakung', key: 'stockCakung', width: 20 },
    { header: 'Stok BASE Utama', key: 'stockUtama', width: 20 },
    { header: 'Stok BASE OM', key: 'stockOm', width: 20 },
    { header: 'Stok Bundle Cakung', key: 'stockBundle', width: 22 },
    { header: 'Stok Bundle 80%', key: 'stockBundle80', width: 20 },
    { header: 'Catatan stok', key: 'stockNote', width: 60 },
    { header: 'Harga ECM sumber', key: 'ecmPrice', width: 20 },
    { header: 'Harga dipakai', key: 'selectedPrice', width: 18 },
    { header: 'Alias barcode master', key: 'rawBarcode', width: 36 }
  ];

  for (const master of masterByBarcode.values()) {
    const originals = [...new Set(
      items.filter(item => item.master && item.selectedBarcode === master.barcode).map(item => text(item.barcode))
    )].join('; ');
    const row = {
      ...master,
      original: originals,
      stockNote: stockNote(master),
      selectedPrice: master.price,
      rawBarcode: text(master.rawBarcode || master.alias || master.barcode)
    };
    for (const key of ['innerMaster', 'stockCakung', 'stockUtama', 'stockOm', 'stockBundle', 'stockBundle80', 'ecmPrice']) {
      row[key] = optionalNumber(master[key]);
    }
    masterSheet.addRow(row);
  }
  masterSheet.getColumn('A').numFmt = '@';
  masterSheet.getColumn('B').numFmt = '@';
  masterSheet.getColumn('D').numFmt = '#,##0.0000';
  masterSheet.eachRow(row => {
    row.height = 36;
    row.eachCell(cell => {
      cell.font = { name: 'Arial', size: 10 };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
  });
  masterSheet.getRow(1).height = 40;
  masterSheet.getRow(1).eachCell(cell => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = fill('FF38761D');
  });
  masterSheet.views = [{ state: 'frozen', ySplit: 1 }];
  masterSheet.autoFilter = `A1:O${masterLast}`;
  masterSheet.getCell(`A${masterLast + 3}`).value = 'Sumber master';
  masterSheet.getCell(`B${masterLast + 3}`).value = hasAnyMaster
    ? (text(po.masterSource) || 'Master yang dipilih di aplikasi')
    : 'Belum ada Master Price diunggah — kolom A:L dibuat langsung dari PDF';

  items.forEach((item, index) => {
    const r = index + 6;
    const pricePcs = item.price / item.inner;
    const netPrice = pricePcs / (1 + taxRate);
    const rawNetPrice = (po.priceIncludesTax === false && item.rawUnitPrice != null) ? item.rawUnitPrice : null;

    let colN = null;
    let colO = null;
    let colP = null;
    let colR = null;
    let colS = null;
    let colT = null;

    if (item.master) {
      const netTotal = item.invQty * item.master.price;
      const taxTotal = netTotal * (1 + taxRate);
      colN = formula(`VLOOKUP(C${r},'Master Barang'!$A$2:$B$${masterLast},2,0)`, item.master.sku);
      colO = formula(`VLOOKUP(N${r},'Master Barang'!$B$2:$D$${masterLast},2,0)`, item.master.name);
      colP = formula(`VLOOKUP(N${r},'Master Barang'!$B$2:$D$${masterLast},3,0)`, item.master.price);
      colR = formula(`Q${r}*P${r}`, netTotal);
      colS = formula(`R${r}*(1+$S$2)`, taxTotal);
      colT = formula(`P${r}-L${r}`, item.master.price - (rawNetPrice ?? netPrice));
    } else {
      colR = formula(`IF(ISNUMBER(P${r}),Q${r}*P${r},"")`, '');
      colS = formula(`IF(ISNUMBER(R${r}),R${r}*(1+$S$2),"")`, '');
      colT = formula(`IF(ISNUMBER(P${r}),P${r}-L${r},"")`, '');
    }

    const values = [
      text(item.id),
      text(item.name),
      item.selectedBarcode,
      text(item.invUnit),
      item.inner,
      item.price,
      formula(`F${r}/E${r}`, pricePcs),
      item.poQty,
      text(item.poUnit),
      item.invQty,
      item.subtotal,
      formula(rawNetPrice !== null ? `'Data PDF'!G${r}` : `G${r}/(1+$S$2)`, rawNetPrice ?? netPrice),
      null,
      colN,
      colO,
      colP,
      formula(`J${r}`, item.invQty),
      colR,
      colS,
      colT,
      null
    ];

    values.forEach((value, i) => {
      if (value !== null) sheet.getCell(r, i + 1).value = value;
    });

    for (const column of ['A', 'C', 'N']) sheet.getCell(`${column}${r}`).numFmt = '@';
    for (const column of ['E', 'F', 'G', 'H', 'J', 'K', 'L', 'P', 'Q', 'R', 'S', 'T']) {
      sheet.getCell(`${column}${r}`).numFmt = '#,##0';
    }
    for (let c = 2; c <= 7; c++) sheet.getCell(r, c).fill = fill('FFD9D9D9');
    for (const column of ['J', 'K']) sheet.getCell(`${column}${r}`).fill = fill('FFCCCCCC');
    for (const column of ['B', 'D', 'O']) sheet.getCell(`${column}${r}`).alignment = { vertical: 'middle', wrapText: true };
    for (const column of ['H', 'I', 'N', 'Q']) sheet.getCell(`${column}${r}`).alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const totals = {
    H: items.reduce((sum, item) => sum + item.poQty, 0),
    J: items.reduce((sum, item) => sum + item.invQty, 0),
    K: subtotal,
    R: items.reduce((sum, item) => sum + (item.master ? item.invQty * item.master.price : 0), 0),
    S: items.reduce((sum, item) => sum + (item.master ? item.invQty * item.master.price * (1 + taxRate) : 0), 0)
  };
  for (const [column, total] of Object.entries(totals)) {
    const cell = sheet.getCell(`${column}4`);
    cell.value = formula(column === 'R' ? `SUBTOTAL(9,R6:R${last})` : `SUM(${column}6:${column}${last})`, total);
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.numFmt = '#,##0';
  }

  sheet.autoFilter = `A5:U${last}`;
  sheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: '1:5',
    printArea: `A1:U${last}`
  };
  sheet.getCell(`A${last + 3}`).value = 'Sumber PDF';
  sheet.getCell(`B${last + 3}`).value = text(po.sourceFile) || text(po.number);
  if (po.downloadTimeLabel) {
    sheet.getCell(`A${last + 4}`).value = 'Waktu Unduh';
    sheet.getCell(`B${last + 4}`).value = po.downloadTimeLabel;
  }

  const stockSheet = workbook.addWorksheet('Stok Master', { views: [{ state: 'frozen', ySplit: 5 }] });
  const stockSourceUnit = text(po.stockSourceUnit).toLowerCase() === 'karton' ? 'Karton' : 'PCS';
  stockSheet.columns = [6, 20, 62, 16, 18, 18, 18, 18, 18, 18, 16, 16, 62].map(width => ({ width }));
  stockSheet.mergeCells('A1:M1');
  stockSheet.getCell('A1').value = 'Stok Master — barang pada PDF';
  stockSheet.mergeCells('B2:M2');
  stockSheet.getCell('A2').value = 'Sumber';
  stockSheet.getCell('B2').value = hasAnyMaster
    ? (text(po.masterSource) || 'Master yang dipilih di aplikasi')
    : 'Belum ada Master Price diunggah';
  stockSheet.mergeCells('A3:M3');
  stockSheet.getCell('A3').value = stockSourceUnit === 'PCS'
    ? 'Konversi: stok master dianggap PCS; karton = stok / inner master. Angka stok adalah snapshot master.'
    : 'Konversi: stok master dianggap Karton; PCS = stok × inner master. Angka stok adalah snapshot master.';
  stockSheet.getRow(5).values = [
    'No.', 'SKU BI', 'Nama BI', 'QTY PO PCS',
    'Cakung PCS', 'Cakung Karton', 'Utama PCS', 'Utama Karton',
    'OM PCS', 'OM Karton', 'Inner master', 'Inner PDF', 'Catatan'
  ];

  items.forEach((item, index) => {
    const r = index + 6;
    const m = item.master;
    const notes = [stockNote(m)];
    if (m && optionalNumber(m.innerMaster) !== null && m.innerMaster !== item.inner) {
      notes.push(`Inner master ${m.innerMaster} berbeda dari inner PDF ${item.inner}.`);
    }
    const inner = m && optionalNumber(m.innerMaster) > 0 ? m.innerMaster : null;
    if (m && inner === null) notes.push('Inner master tidak tersedia; konversi stok dikosongkan.');

    const values = [
      index + 1,
      m ? formula(`'${sheet.name}'!N${r}`, m.sku) : '',
      m ? formula(`'${sheet.name}'!O${r}`, m.name) : text(item.name),
      formula(`'${sheet.name}'!J${r}`, item.invQty)
    ];

    for (const [key, pcsColumn, cartonColumn] of [['stockCakung', 'E', 'F'], ['stockUtama', 'G', 'H'], ['stockOm', 'I', 'J']]) {
      const raw = m ? optionalNumber(m[key]) : null;
      const calculated = raw !== null && inner !== null
        ? (stockSourceUnit === 'PCS' ? raw / inner : raw * inner)
        : '';
      if (stockSourceUnit === 'PCS') {
        values.push(raw, formula(`IF(AND(ISNUMBER(${pcsColumn}${r}),ISNUMBER(K${r}),K${r}>0),${pcsColumn}${r}/K${r},"")`, calculated));
      } else {
        values.push(formula(`IF(AND(ISNUMBER(${cartonColumn}${r}),ISNUMBER(K${r}),K${r}>0),${cartonColumn}${r}*K${r},"")`, calculated), raw);
      }
    }
    stockSheet.getRow(r).values = [...values, inner, item.inner, notes.filter(Boolean).join(' ')];
    for (let c = 4; c <= 12; c++) stockSheet.getCell(r, c).numFmt = '#,##0.####';
  });

  stockSheet.eachRow(row => {
    row.height = 40;
    row.eachCell(cell => {
      cell.font = { name: 'Arial', size: 10 };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
  });
  stockSheet.getCell('A1').font = { name: 'Arial', size: 14, bold: true };
  stockSheet.getRow(5).eachCell(cell => {
    cell.fill = fill('FF38761D');
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  });
  stockSheet.autoFilter = `A5:M${last}`;

  if (po.priceIncludesTax === false) {
    const raw = workbook.addWorksheet('Data PDF');
    raw.columns = [8, 20, 60, 24, 16, 16, 20, 20, 34].map(width => ({ width }));
    raw.mergeCells('A1:I1');
    raw.getCell('A1').value = `Data PDF ${po.customer || ''} — nilai asli sebelum penyesuaian format`;
    raw.getCell('A2').value = 'Sumber';
    raw.mergeCells('B2:I2');
    raw.getCell('B2').value = text(po.sourceFile) || text(po.number);
    raw.getCell('A3').value = 'Net Total';
    raw.getCell('B3').value = optionalNumber(po.netTotal);
    raw.getCell('D3').value = 'Tax Amount';
    raw.getCell('E3').value = optionalNumber(po.taxAmount);
    raw.getRow(5).values = ['No.', 'ID PDF', 'Nama PDF', 'Barcode PDF', 'QTY PO', 'UOM PO', 'Harga satuan asli', 'Subtotal asli', 'Basis harga asli'];
    items.forEach((item, index) => {
      raw.getRow(index + 6).values = [
        index + 1,
        text(item.id),
        text(item.name),
        text(item.barcode),
        item.poQty,
        text(item.poUnit),
        optionalNumber(item.rawUnitPrice),
        optionalNumber(item.rawSubtotal),
        text(item.rawPriceBasis)
      ];
    });
    raw.eachRow(row => {
      row.height = 36;
      row.eachCell(cell => {
        cell.font = { name: 'Arial', size: 10 };
        cell.alignment = { wrapText: true, vertical: 'middle' };
      });
    });
    raw.getRow(5).eachCell(cell => {
      cell.fill = fill('FF38761D');
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    });
    raw.getColumn(2).numFmt = '@';
    raw.getColumn(4).numFmt = '@';
    raw.getColumn(7).numFmt = '#,##0.0000';
    raw.getColumn(8).numFmt = '#,##0.0000';
    raw.views = [{ state: 'frozen', ySplit: 5 }];
    raw.autoFilter = `A5:I${last}`;
  }

  return workbook;
}

/** Bangun file template Excel Master Price & Barang yang 100% terbaca oleh Auto PO. */
export async function createMasterTemplateWorkbook(namespace) {
  const ExcelJS = excel(namespace);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Backlog Marketting — Auto PO';

  const ws = wb.addWorksheet('Master Barang', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Barcode', key: 'barcode', width: 20 },
    { header: 'SKU BI', key: 'sku', width: 18 },
    { header: 'Nama BI', key: 'name', width: 44 },
    { header: 'Harga BI', key: 'price', width: 16 },
    { header: 'Inner master', key: 'innerMaster', width: 15 },
    { header: 'Stok BASE Cakung', key: 'stockCakung', width: 18 },
    { header: 'Stok BASE Utama', key: 'stockUtama', width: 18 },
    { header: 'Stok BASE OM', key: 'stockOm', width: 16 }
  ];

  ws.addRow({
    barcode: '8990000000011',
    sku: 'SKU-CONTOH-01',
    name: 'Produk Contoh Alpha 100ml',
    price: 9000,
    innerMaster: 24,
    stockCakung: 240,
    stockUtama: 0,
    stockOm: 0
  });
  ws.addRow({
    barcode: '8990000000028',
    sku: 'SKU-CONTOH-02',
    name: 'Produk Contoh Beta 250ml',
    price: 11250,
    innerMaster: 12,
    stockCakung: 120,
    stockUtama: 48,
    stockOm: 0
  });

  ws.getColumn('A').numFmt = '@';
  ws.getColumn('B').numFmt = '@';
  ws.getColumn('D').numFmt = '#,##0.00';
  ws.getColumn('E').numFmt = '#,##0';
  ws.getColumn('F').numFmt = '#,##0';
  ws.getColumn('G').numFmt = '#,##0';
  ws.getColumn('H').numFmt = '#,##0';

  ws.getRow(1).height = 30;
  ws.getRow(1).eachCell((cell, colNumber) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = fill(colNumber <= 4 ? 'FF38761D' : 'FF53625A');
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  for (let r = 2; r <= 3; r++) {
    ws.getRow(r).height = 24;
    ws.getRow(r).eachCell((cell) => {
      cell.font = { name: 'Arial', size: 10 };
      cell.alignment = { vertical: 'middle' };
    });
  }
  ws.autoFilter = 'A1:H3';

  const guide = wb.addWorksheet('Panduan Pengisian');
  guide.columns = [
    { header: 'Nama Kolom (Sheet Master Barang)', width: 28 },
    { header: 'Status', width: 12 },
    { header: 'Format Data', width: 26 },
    { header: 'Keterangan & Contoh', width: 58 }
  ];
  const guideRows = [
    ['Barcode', 'WAJIB', 'Teks (8-14 digit)', 'Samakan persis dengan barcode produk pada PDF PO. Contoh: 8992772123068'],
    ['SKU BI', 'WAJIB', 'Teks', 'Kode SKU internal BI / distributor. Contoh: 29/01010101A'],
    ['Nama BI', 'WAJIB', 'Teks', 'Nama barang sesuai master BI. Contoh: Plossa Eucalyptus 10ml'],
    ['Harga BI', 'WAJIB', 'Angka (ex-PPN / PCS)', 'Harga jual per PCS sebelum pajak (tanpa "Rp"). Contoh: 14805'],
    ['Inner master', 'Opsional', 'Angka bulat', 'Isi PCS per karton (untuk konversi stok PCS <-> Karton). Contoh: 48'],
    ['Stok BASE Cakung', 'Opsional', 'Angka', 'Jumlah stok gudang Cakung (default dibaca PCS, bisa diganti Karton di UI)'],
    ['Stok BASE Utama', 'Opsional', 'Angka', 'Jumlah stok gudang Utama (kosongkan jika tidak dipakai)'],
    ['Stok BASE OM', 'Opsional', 'Angka', 'Jumlah stok gudang OM (kosongkan jika tidak dipakai)']
  ];
  guideRows.forEach((r) => guide.addRow(r));

  guide.getRow(1).height = 28;
  guide.getRow(1).eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = fill('FF305F4F');
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  for (let r = 2; r <= guide.rowCount; r++) {
    guide.getRow(r).height = 24;
    guide.getRow(r).eachCell((cell, colNumber) => {
      cell.font = { name: 'Arial', size: 10, bold: colNumber === 2 && cell.value === 'WAJIB' };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
  }

  return wb;
}

function cellValue(cell) {
  const value = cell.value;
  if (value && typeof value === 'object') {
    if ('formula' in value || 'sharedFormula' in value) return cell.result;
    if (value.richText) return value.richText.map(part => part.text).join('');
    if ('text' in value) return value.text;
    return undefined;
  }
  return value;
}

function parseMasterNumber(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = text(raw).replace(/IDR|Rp\.?\s*/gi, '').replace(/\s+/g, '');
  if (!s || s === '-') return NaN;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,6})?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,6})?$/.test(s)) return Number(s.replace(/,/g, ''));
  if (/^\d+,\d{1,6}$/.test(s)) return Number(s.replace(',', '.'));
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  return NaN;
}

function cleanCodeText(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(Math.trunc(raw));
  return text(raw).replace(/^['"]+/, '').trim();
}

function loadViaSheetJsFallback(buffer) {
  const XLSX = globalThis.XLSX;
  if (!XLSX?.read) return null;
  try {
    const wb = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: false });
    const sheets = (wb.SheetNames || []).map((name) => {
      const ws = wb.Sheets[name];
      const rows = ws ? XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) : [];
      const rowCount = rows.length;
      const columnCount = rows.reduce((m, r) => Math.max(m, r ? r.length : 0), 0);
      return {
        name,
        rowCount,
        columnCount,
        getCell(r, c) {
          const v = rows[r - 1]?.[c - 1];
          return { value: v === undefined ? null : v };
        }
      };
    });
    return { worksheets: sheets };
  } catch {
    return null;
  }
}

/** Import live ECM and stock snapshots. Ambiguous barcodes remain manual candidates. */
export async function readMasterWorkbook(buffer, namespace) {
  let workbook = null;
  try {
    const ExcelJS = excel(namespace);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    workbook = wb;
  } catch {
    workbook = loadViaSheetJsFallback(buffer);
  }
  if (!workbook) {
    throw new Error('File master tidak dapat dibaca. Pilih file Excel (.xlsx / .xls / .csv) yang valid.');
  }

  const warnings = [];
  const entries = [];
  const fullSkus = new Map();
  const get = (sheet, row, column) => cellValue(sheet.getCell(row, column));

  const add = (barcode, sku, name, price, location, extra = {}) => {
    const bc = cleanCodeText(barcode);
    const skuClean = cleanCodeText(sku);
    const nameClean = text(name);
    if (!bc || !skuClean || !nameClean || typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
      warnings.push(`${location}: master tidak lengkap atau harga tidak valid; baris dilewati.`);
      return;
    }
    entries.push({ ...extra, barcode: bc, sku: skuClean, name: nameClean, price });
  };

  for (const sheet of workbook.worksheets) {
    let matchedExplicitSheet = false;

    if (text(get(sheet, 5, 3)).toLowerCase() === 'barcode product' && text(get(sheet, 5, 14)).toLowerCase() === 'skubi') {
      matchedExplicitSheet = true;
      for (let r = 6; r <= sheet.rowCount; r++) {
        if (text(get(sheet, r, 1)) && text(get(sheet, r, 3))) {
          add(get(sheet, r, 3), get(sheet, r, 14), get(sheet, r, 15), parseMasterNumber(get(sheet, r, 16)), `${sheet.name} baris ${r}`);
        }
      }
    }

    if (text(get(sheet, 1, 1)).toLowerCase() === 'barcode' && text(get(sheet, 1, 2)).toLowerCase() === 'sku bi') {
      matchedExplicitSheet = true;
      const hdrIndex = {};
      for (let c = 1; c <= Math.min(25, sheet.columnCount); c++) {
        const h = text(get(sheet, 1, c)).toLowerCase().replace(/\s+/g, ' ');
        if (h && !hdrIndex[h]) hdrIndex[h] = c;
      }
      const cBarcode = hdrIndex['barcode'] || 1;
      const cSku = hdrIndex['sku bi'] || 2;
      const cName = hdrIndex['nama bi'] || 3;
      const cPrice = hdrIndex['harga bi'] || 4;
      const cInner = hdrIndex['inner master'] || 0;
      const cCakung = hdrIndex['stok base cakung'] || 0;
      const cUtama = hdrIndex['stok base utama'] || 0;
      const cOm = hdrIndex['stok base om'] || 0;
      const cBundle = hdrIndex['stok bundle cakung'] || 0;
      const cBundle80 = hdrIndex['stok bundle 80%'] || 0;
      const cNote = hdrIndex['catatan stok'] || 0;
      const cEcm = hdrIndex['harga ecm sumber'] || 0;
      const cSelPrice = hdrIndex['harga dipakai'] || 0;
      const cRawBc = hdrIndex['alias barcode master'] || 0;

      for (let r = 2; r <= sheet.rowCount; r++) {
        const bcVal = cleanCodeText(get(sheet, r, cBarcode));
        if (!bcVal || bcVal.toLowerCase() === 'sumber master') {
          if (bcVal.toLowerCase() === 'sumber master') break;
          continue;
        }
        const parsedP = parseMasterNumber(get(sheet, r, cPrice));
        const optNum = (colIdx) => {
          if (!colIdx) return null;
          const v = parseMasterNumber(get(sheet, r, colIdx));
          return Number.isFinite(v) ? v : null;
        };
        add(bcVal, get(sheet, r, cSku), get(sheet, r, cName), parsedP, `${sheet.name} baris ${r}`, {
          innerMaster: optNum(cInner),
          stockCakung: optNum(cCakung),
          stockUtama: optNum(cUtama),
          stockOm: optNum(cOm),
          stockBundle: optNum(cBundle),
          stockBundle80: optNum(cBundle80),
          stockNote: cNote ? text(get(sheet, r, cNote)) : '',
          ecmPrice: optNum(cEcm) ?? parsedP,
          selectedPrice: optNum(cSelPrice),
          rawBarcode: cRawBc ? cleanCodeText(get(sheet, r, cRawBc)) : bcVal
        });
      }
    }

    if (matchedExplicitSheet) continue;

    // Format price list umum (mis. Kino atau template kustom dengan header Barcode, SKU/Kode BI, Nama, Harga)
    for (let headerRow = 1; headerRow <= Math.min(5, sheet.rowCount); headerRow++) {
      const colMap = {};
      for (let c = 1; c <= Math.min(30, sheet.columnCount); c++) {
        const val = text(get(sheet, headerRow, c)).toLowerCase().replace(/\s+/g, ' ');
        if (val) colMap[c] = val;
      }
      const barcodeCol = Object.entries(colMap).find(([, h]) => h.includes('barcode'))?.[0];
      const skuCol = Object.entries(colMap).find(([, h]) => h.includes('kode bi') || h === 'sku bi' || h === 'skubi' || h === 'sku')?.[0];
      const nameCol = Object.entries(colMap).find(([, h]) => h.includes('nama brg') || h.includes('nama barang') || h.includes('nama bi') || h.includes('nama produk') || h.includes('sku name'))?.[0];
      const priceCol = Object.entries(colMap).find(([, h]) => (h.includes('price pcs ex tax') || h.includes('price pcs') || h.includes('harga jual') || h.includes('harga bi') || h === 'price' || h === 'harga') && !h.includes('crt') && !h.includes('ctn') && !h.includes('inc tax'))?.[0];
      const innerCol = Object.entries(colMap).find(([, h]) => h.includes('isi/crt') || h.includes('isi / crt') || h.includes('inner') || h.includes('jumlpcs'))?.[0];
      const cakungCol = Object.entries(colMap).find(([, h]) => h.includes('cakung'))?.[0];
      const utamaCol = Object.entries(colMap).find(([, h]) => h.includes('utama'))?.[0];
      const omCol = Object.entries(colMap).find(([, h]) => h.includes('stok base om') || h === 'om')?.[0];

      if (barcodeCol && skuCol && nameCol && priceCol && Number(headerRow) !== 5) {
        for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
          const barcode = cleanCodeText(get(sheet, r, Number(barcodeCol)));
          const sku = cleanCodeText(get(sheet, r, Number(skuCol)));
          const name = text(get(sheet, r, Number(nameCol)));
          const price = parseMasterNumber(get(sheet, r, Number(priceCol)));
          const innerVal = innerCol ? parseMasterNumber(get(sheet, r, Number(innerCol))) : NaN;
          const cVal = cakungCol ? parseMasterNumber(get(sheet, r, Number(cakungCol))) : NaN;
          const uVal = utamaCol ? parseMasterNumber(get(sheet, r, Number(utamaCol))) : NaN;
          const oVal = omCol ? parseMasterNumber(get(sheet, r, Number(omCol))) : NaN;
          if (barcode && sku && name && Number.isFinite(price) && price >= 0) {
            add(barcode, sku, name, price, `${sheet.name} baris ${r}`, {
              innerMaster: Number.isFinite(innerVal) && innerVal > 0 ? innerVal : null,
              stockCakung: Number.isFinite(cVal) ? cVal : null,
              stockUtama: Number.isFinite(uVal) ? uVal : null,
              stockOm: Number.isFinite(oVal) ? oVal : null,
              ecmPrice: price,
              rawBarcode: barcode
            });
          }
        }
        break;
      }
    }
  }

  const barang = workbook.worksheets.find(sheet => sheet.name.trim().toLowerCase() === 'master barang');
  const prices = workbook.worksheets.find(sheet => sheet.name.trim().toLowerCase() === 'master price');
  const bundling = workbook.worksheets.find(sheet => sheet.name.trim().toLowerCase() === 'master bundling');
  const baseStocks = new Map();
  const bundleStocks = new Map();
  const badBaseStocks = new Set();
  const badBundleStocks = new Set();

  if (bundling) {
    const collect = (map, conflicts, sku, values) => {
      if (!sku) return;
      const old = map.get(sku);
      if (old && old.some((value, i) => value !== values[i])) conflicts.add(sku);
      map.set(sku, values);
    };
    for (let r = 2; r <= bundling.rowCount; r++) {
      collect(baseStocks, badBaseStocks, text(get(bundling, r, 7)), [9, 13, 14].map(c => optionalNumber(get(bundling, r, c))));
      collect(bundleStocks, badBundleStocks, text(get(bundling, r, 5)), [11, 12].map(c => optionalNumber(get(bundling, r, c))));
    }
    for (const sku of badBaseStocks) warnings.push(`SKU ${sku}: stok BASE berulang berbeda; stok dikosongkan tanpa penjumlahan.`);
    for (const sku of badBundleStocks) warnings.push(`SKU ${sku}: stok BUNDLE berulang berbeda; stok bundle dikosongkan.`);
  }

  const stocks = sku => {
    const base = badBaseStocks.has(sku) ? null : baseStocks.get(sku);
    const bundle = badBundleStocks.has(sku) ? null : bundleStocks.get(sku);
    return {
      stockCakung: base?.[0] ?? null,
      stockUtama: base?.[1] ?? null,
      stockOm: base?.[2] ?? null,
      stockBundle: bundle?.[0] ?? null,
      stockBundle80: bundle?.[1] ?? null,
      stockNote: badBaseStocks.has(sku)
        ? 'Stok BASE berulang tidak konsisten; perlu konfirmasi master.'
        : !base
          ? 'SKU tidak ditemukan pada kolom SKU BASE master stok.'
          : ''
    };
  };

  if (barang && prices && text(get(barang, 1, 1)).toLowerCase() !== 'barcode') {
    const priceBySku = new Map();
    const badSkus = new Set();
    for (let r = 1; r <= prices.rowCount; r++) {
      const sku = text(get(prices, r, 2));
      const name = text(get(prices, r, 3));
      const price = get(prices, r, 11);
      if (!sku || !name || typeof price !== 'number' || !Number.isFinite(price) || price < 0) continue;
      const innerMaster = optionalNumber(get(prices, r, 5));
      const entry = {
        sku,
        name,
        price,
        ecmPrice: price,
        innerMaster: innerMaster > 0 ? innerMaster : null,
        ...stocks(sku)
      };
      const old = priceBySku.get(sku);
      if (old && (!sameProduct(old, entry) || old.innerMaster !== entry.innerMaster)) badSkus.add(sku);
      priceBySku.set(sku, entry);
    }
    for (const [sku, entry] of priceBySku) {
      if (badSkus.has(sku)) warnings.push(`SKU ${sku}: nama/harga/inner master bertentangan; SKU dilewati.`);
      else fullSkus.set(sku, { ...entry, barcode: '' });
    }
    for (let r = 1; r <= barang.rowCount; r++) {
      const barcode = text(get(barang, r, 7));
      const sku = text(get(barang, r, 8));
      const entry = priceBySku.get(sku);
      if (!barcode || !sku || !entry || badSkus.has(sku)) continue;
      add(barcode, sku, entry.name, entry.price, `${barang.name} baris ${r}`, { ...entry, rawBarcode: barcode });
    }
  }

  const candidatesByKey = new Map();
  for (const entry of entries) {
    const key = JSON.stringify([entry.barcode, entry.sku, entry.name, entry.price]);
    candidatesByKey.set(key, { ...candidatesByKey.get(key), ...entry });
  }
  const candidates = [...candidatesByKey.values()];
  const byBarcode = new Map();
  for (const entry of candidates) {
    const list = byBarcode.get(entry.barcode) || [];
    list.push(entry);
    byBarcode.set(entry.barcode, list);
    fullSkus.delete(entry.sku);
  }
  const products = [];
  for (const [barcode, matches] of byBarcode) {
    if (matches.length === 1) products.push(matches[0]);
    else warnings.push(`Barcode ${barcode} memiliki beberapa master berbeda; pilih SKU manual.`);
  }
  candidates.push(...fullSkus.values());
  if (!candidates.length) {
    throw new Error('Tidak ditemukan master yang valid. Gunakan template PO atau Master Barang dan Master Price.');
  }
  return { products, candidates, warnings: [...new Set(warnings)] };
}

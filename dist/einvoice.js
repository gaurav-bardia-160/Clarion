(() => {
  'use strict';
  // Reads the QR code printed on GST e-invoices. The QR holds a signed token whose payload lists the seller and buyer GSTIN,
  // invoice number, date, value, item count, main HSN code and IRN. The signature cannot be checked offline, so anyone could have made the code:
  // nothing here may present its contents as confirmed.
  const gst = globalThis.ClarionGst;
  const core = globalThis.RelayImpact;
  const SAMPLE = 'eyJhbGciOiJSUzI1NiIsImtpZCI6IlNBTVBMRSIsInR5cCI6IkpXVCJ9.eyJkYXRhIjoie1wiU2VsbGVyR3N0aW5cIjpcIjI3QUFGQ0k3NDAzSzFaRlwiLFwiQnV5ZXJHc3RpblwiOlwiMjdBQUVDUzQ4MjFGMVpIXCIsXCJEb2NOb1wiOlwiSU5ELTg0NVwiLFwiRG9jVHlwXCI6XCJJTlZcIixcIkRvY0R0XCI6XCIxMi8xMi8yMDI2XCIsXCJUb3RJbnZWYWxcIjo3MzEuNixcIkl0ZW1DbnRcIjoxLFwiTWFpbkhzbkNvZGVcIjpcIjM5MjNcIixcIklyblwiOlwiNzVlNzQwOWEyZGI4OTE3ZTA2ZmUwOGM2MGZkODE1ZDg5NTRiNWMwOWIzMTk4YmFkNzBiZjk4NzJlZmUyNmIxMFwiLFwiSXJuRHRcIjpcIjIwMjYtMTItMTIgMTA6NDE6MDBcIn0iLCJpc3MiOiJOSUMgc2FtcGxlIChub3Qgc2lnbmVkKSJ9.c2FtcGxlLXNpZ25hdHVyZS1ub3QtdmFsaWQ';
  const DOC_TYPES = { INV: 'Tax invoice', CRN: 'Credit note', DBN: 'Debit note' };

  function base64url(text) {
    const padded = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
    const binary = atob(padded);
    return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
  }

  function decode(text) {
    const raw = String(text ?? '').trim();
    if (!raw) throw new Error('Scan or paste the e-invoice QR code first.');
    let payload, signed = false;
    const parts = raw.split('.');
    if (parts.length === 3 && /^[\w-]+$/.test(parts[0]) && /^[\w-]+$/.test(parts[1])) {
      try { payload = JSON.parse(base64url(parts[1])); } catch { throw new Error('The QR text looks like a signed token but could not be read.'); }
      signed = Boolean(parts[2]);
    } else {
      try { payload = JSON.parse(raw); } catch { throw new Error('This is not a GST e-invoice QR code. E-invoice codes hold a signed token with the IRN.'); }
    }
    let data = payload?.data ?? payload;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { throw new Error('The QR code payload could not be read.'); } }
    if (!data || typeof data !== 'object' || !(data.SellerGstin || data.DocNo || data.Irn)) throw new Error('This QR code does not contain e-invoice details.');
    return { raw, signed, issuer: String(payload?.iss ?? ''), data };
  }

  const totalText = value => {
    if (typeof value === 'number' && Number.isFinite(value) && Number.isSafeInteger(Math.round(value * 100))) return String(Math.round(value * 100) / 100);
    return String(value ?? '').trim();
  };

  // Turns decoded data into invoice fields and checks it against the books.
  function inspect(decoded, records = [], profile = {}) {
    const d = decoded.data;
    const fields = {
      invoiceId: String(d.DocNo ?? '').trim(), supplierGstin: gst.normalizeGstin(d.SellerGstin), buyerGstin: gst.normalizeGstin(d.BuyerGstin),
      date: gst.isoDate(d.DocDt), total: totalText(d.TotInvVal), hsn: String(d.MainHsnCode ?? '').trim(),
      irn: String(d.Irn ?? '').trim(), currency: 'INR'
    };
    const seller = gst.validateGstin(fields.supplierGstin), buyer = gst.validateGstin(fields.buyerGstin);
    const invoices = records.filter(record => record.type === 'invoice');
    const supplierRecord = invoices.find(record => gst.normalizeGstin(record.fields.supplierGstin) === fields.supplierGstin);
    const supplier = supplierRecord?.fields.supplier ?? '';
    const year = core.financialYear(fields.date);
    const sameYear = value => !year || !core.financialYear(value) || core.financialYear(value) === year;
    const match = invoices.find(record => core.docRef(record.fields.invoiceId) === core.docRef(fields.invoiceId) && sameYear(record.fields.date) &&
      (!record.fields.supplierGstin || gst.normalizeGstin(record.fields.supplierGstin) === fields.supplierGstin || (supplier && core.supplierKey(record.fields.supplier) === core.supplierKey(supplier))));
    const checks = [];
    const add = (state, text) => checks.push({ state, text });
    // Blockers stop the document from being saved as an invoice.
    const blockers = [];
    const block = text => { blockers.push(text); add('warn', text); };
    const type = String(d.DocTyp ?? '').trim().toUpperCase();
    if (type === 'CRN' || type === 'DBN') block(`This is a ${DOC_TYPES[type].toLowerCase()}, not an invoice. Clarion does not record these yet.`);
    else if (type && type !== 'INV') block(`Document type “${type.slice(0, 20)}” is not a tax invoice.`);
    if (!core.ref(fields.invoiceId)) block('The invoice number is missing.');
    const total = core.amount(fields.total);
    if (total === null || total <= 0) block(`The invoice value “${fields.total.slice(0, 40) || 'blank'}” is not a positive amount.`);
    if (core.date(fields.date) === null) block(`The invoice date “${fields.date.slice(0, 40) || 'blank'}” is not a real date.`);
    add(seller.valid ? 'ok' : 'warn', seller.valid ? `Seller GSTIN ${seller.value} is valid (${seller.stateName}).` : `Seller GSTIN: ${seller.reason}`);
    if (fields.buyerGstin) {
      if (!buyer.valid) add('warn', `Buyer GSTIN: ${buyer.reason}`);
      else if (profile.gstin && gst.normalizeGstin(profile.gstin) !== buyer.value) add('warn', `Billed to ${buyer.value}, not your GSTIN ${gst.normalizeGstin(profile.gstin)}. Credit can only be claimed on invoices billed to you.`);
      else add('ok', `Billed to ${buyer.value}${profile.gstin ? ', your GSTIN' : ''}.`);
    }
    if (!fields.irn || !/^[0-9a-f]{64}$/i.test(fields.irn)) add('warn', 'The IRN is missing or not 64 characters long.');
    else add('info', 'An IRN is present but not verified. Check it on the GST e-invoice portal before you pay or claim credit.');
    let comparison = null;
    if (match) {
      const differences = [];
      const booksTotal = core.amount(match.fields.total), qrTotal = core.amount(fields.total);
      if (booksTotal !== null && qrTotal !== null && Math.abs(booksTotal - qrTotal) > 100) differences.push(`Total ${core.money(booksTotal, 'INR')} in your records, ${core.money(qrTotal, 'INR')} in the e-invoice.`);
      if (match.fields.supplierGstin && gst.normalizeGstin(match.fields.supplierGstin) !== fields.supplierGstin) differences.push(`GSTIN ${gst.normalizeGstin(match.fields.supplierGstin)} in your records, ${fields.supplierGstin} in the e-invoice.`);
      if (match.fields.date && fields.date && (core.date(match.fields.date) ?? match.fields.date) !== (core.date(fields.date) ?? fields.date)) differences.push(`Date ${match.fields.date} in your records, ${fields.date} in the e-invoice.`);
      if (match.fields.irn && match.fields.irn !== fields.irn) differences.push('A different IRN is already saved for this invoice.');
      comparison = { record: match, differences };
    }
    return { data: d, raw: decoded.raw ?? '', fields, docType: DOC_TYPES[type] ?? type, items: d.ItemCnt ?? null, irnDate: String(d.IrnDt ?? ''), seller, buyer, supplier, comparison, checks, blockers, verified: false, signed: decoded.signed, issuer: decoded.issuer };
  }

  // ------------------------------------------------------------------ Reading images and PDFs (browser only)
  let library;
  function loadDecoder() {
    if (globalThis.jsQR) return Promise.resolve(globalThis.jsQR);
    library ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './vendor/jsQR.js';
      script.onload = () => globalThis.jsQR ? resolve(globalThis.jsQR) : reject(new Error('The QR reader did not load.'));
      script.onerror = () => { library = undefined; reject(new Error('The QR reader could not be loaded.')); };
      document.head.append(script);
    });
    return library;
  }

  function scanCanvas(source, width, height, decoder) {
    const attempts = [];
    const longest = Math.max(width, height);
    for (const limit of [1600, 2600]) {
      const scale = Math.min(1, limit / longest);
      attempts.push({ sx: 0, sy: 0, sw: width, sh: height, scale });
      if (scale === 1) break;
    }
    // Most e-invoices print the code in the top right corner; try that area enlarged.
    attempts.push({ sx: width / 2, sy: 0, sw: width / 2, sh: height / 2, scale: Math.min(2, 1400 / Math.max(width / 2, height / 2)) });
    attempts.push({ sx: 0, sy: 0, sw: width / 2, sh: height / 2, scale: Math.min(2, 1400 / Math.max(width / 2, height / 2)) });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    for (const { sx, sy, sw, sh, scale } of attempts) {
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const found = decoder(pixels.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
      if (found?.data) return found.data;
    }
    return null;
  }

  async function imageFrom(file) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(file); } catch { /* Falls back to an image element below. */ }
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }

  async function pdfPages(file) {
    if (location.protocol === 'file:') throw new Error('Open Clarion through the Windows app or a local server to read PDFs. You can also upload a photo of the QR code.');
    const pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', location.href).href;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false,
      standardFontDataUrl: new URL('./vendor/standard_fonts/', location.href).href, cMapUrl: new URL('./vendor/cmaps/', location.href).href,
      wasmUrl: new URL('./vendor/wasm/', location.href).href }).promise;
    const pages = [];
    for (let number = 1; number <= Math.min(pdf.numPages, 4); number += 1) {
      const page = await pdf.getPage(number);
      const regular = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 2400 / Math.max(regular.width, regular.height)) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      pages.push(canvas);
    }
    return pages;
  }

  async function readFile(file) {
    if (file.size > 15 * 1024 * 1024) throw new Error('Choose a file smaller than 15 MB.');
    const decoder = await loadDecoder();
    const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    const sources = pdf ? await pdfPages(file) : [await imageFrom(file)];
    for (const source of sources) {
      const text = scanCanvas(source, source.width, source.height, decoder);
      if (text) return text;
    }
    throw new Error('No QR code was found. Try a sharper photo with the whole code in view, or paste the QR text.');
  }

  async function readUrl(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('The sample e-invoice could not be opened.');
    const blob = await response.blob();
    return readFile(new File([blob], url.split('/').at(-1), { type: blob.type }));
  }

  globalThis.ClarionEInvoice = Object.freeze({ SAMPLE, decode, inspect, readFile, readUrl, loadDecoder, scanCanvas });
})();

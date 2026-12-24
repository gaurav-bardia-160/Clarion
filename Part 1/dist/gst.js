(() => {
  'use strict';
  // GST checks for purchase invoices and GSTR-2B reconciliation. Pure functions; no storage, no network.
  const core = globalThis.RelayImpact;
  const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const STATES = Object.freeze({
    '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
    '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland',
    14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha',
    22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 25: 'Daman and Diu', 26: 'Dadra and Nagar Haveli and Daman and Diu',
    27: 'Maharashtra', 28: 'Andhra Pradesh (old code)', 29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu',
    34: 'Puducherry', 35: 'Andaman and Nicobar Islands', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other Territory',
    99: 'Centre Jurisdiction'
  });
  // Rate slabs in force since 22 September 2025, and the slabs before it. Special rates (precious metals and stones) apply to both.
  const REFORM = '2025-09-22';
  const SLABS_NOW = [0, 5, 18, 40];
  const SLABS_BEFORE = [0, 5, 12, 18, 28];
  const SPECIAL = [0.25, 1.5, 3];
  const cents = value => core.amount(value);
  const money = (value, currency = 'INR') => value === null || value === undefined ? 'Unavailable'
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: value % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(value / 100);
  const clean = value => String(value ?? '').trim();
  const refKey = value => clean(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const nameKey = value => clean(value).toLowerCase().replace(/\b(pvt|private|ltd|limited|llp|co|company|inc|the)\b/g, '').replace(/[^a-z0-9]/g, '');

  function normalizeGstin(value) {
    return clean(value).toUpperCase().replace(/[\s-]/g, '');
  }

  function checkDigit(first14) {
    let sum = 0;
    for (let index = 0; index < 14; index += 1) {
      const product = CHARS.indexOf(first14[index]) * (index % 2 ? 2 : 1);
      sum += Math.floor(product / 36) + (product % 36);
    }
    return CHARS[(36 - (sum % 36)) % 36];
  }

  function validateGstin(value) {
    const gstin = normalizeGstin(value);
    const result = { value: gstin, valid: false, reason: '', state: '', stateName: '', pan: '' };
    if (!gstin) return { ...result, reason: 'No GSTIN recorded.' };
    if (gstin.length !== 15) return { ...result, reason: `A GSTIN has 15 characters; this one has ${gstin.length}.` };
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/.test(gstin)) return { ...result, reason: 'The characters are not in GSTIN order (state code, PAN, entity, check digit).' };
    const state = gstin.slice(0, 2);
    const stateName = STATES[state] ?? STATES[Number(state)] ?? '';
    if (!stateName) return { ...result, state, reason: `State code ${state} is not a GST state code.` };
    const expected = checkDigit(gstin.slice(0, 14));
    if (gstin[14] !== expected) return { ...result, state, stateName, pan: gstin.slice(2, 12), reason: `The check digit should be ${expected}, not ${gstin[14]}. One character is probably mistyped.` };
    return { ...result, valid: true, state, stateName, pan: gstin.slice(2, 12) };
  }

  function stateOf(value) {
    const text = clean(value);
    if (/^\d{1,2}$/.test(text)) return text.padStart(2, '0');
    const gst = validateGstin(text);
    if (gst.state) return gst.state;
    const found = Object.entries(STATES).find(([, name]) => name.toLowerCase() === text.toLowerCase());
    return found ? String(found[0]).padStart(2, '0') : '';
  }

  const beforeReform = value => {
    const iso = isoDate(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso < REFORM;
  };
  function slabsFor(dateText) {
    const base = beforeReform(dateText) ? SLABS_BEFORE : SLABS_NOW;
    return [...base, ...SPECIAL].sort((a, b) => a - b);
  }

  function taxParts(fields) {
    const parts = { cgst: cents(fields.cgst), sgst: cents(fields.sgst), igst: cents(fields.igst) };
    const split = [parts.cgst, parts.sgst, parts.igst].some(value => value !== null);
    const tax = cents(fields.tax);
    const sum = (parts.cgst ?? 0) + (parts.sgst ?? 0) + (parts.igst ?? 0);
    return { ...parts, split, tax: split ? sum : tax, recordedTax: tax };
  }

  // Checks one invoice record. profile: { gstin, state } of the buying business.
  function invoiceChecks(record, profile = {}) {
    const f = record.fields ?? {};
    const checks = [];
    const add = (name, state, detail) => checks.push({ name, state, detail });
    const supplier = validateGstin(f.supplierGstin);
    const buyerGstin = f.buyerGstin || profile.gstin;
    const buyer = validateGstin(buyerGstin);
    if (!f.supplierGstin) add('Supplier GSTIN', 'warn', 'No supplier GSTIN on this invoice. Input tax credit needs the supplier’s GSTIN.');
    else if (supplier.valid) add('Supplier GSTIN', 'ok', `${supplier.value} is valid, registered in ${supplier.stateName}.`);
    else add('Supplier GSTIN', 'warn', `${supplier.value}: ${supplier.reason}`);
    if (f.buyerGstin && profile.gstin && normalizeGstin(f.buyerGstin) !== normalizeGstin(profile.gstin)) {
      add('Billed to', 'warn', `The invoice is billed to ${normalizeGstin(f.buyerGstin)}, not your GSTIN ${normalizeGstin(profile.gstin)}. Credit can only be claimed on invoices billed to you.`);
    }
    const supplierState = supplier.state || stateOf(f.supplierGstin);
    const buyerState = stateOf(f.placeOfSupply) || buyer.state || stateOf(profile.state);
    const supply = supplierState && buyerState ? (supplierState === buyerState ? 'intra' : 'inter') : null;
    const subtotal = cents(f.subtotal), total = cents(f.total);
    const parts = taxParts(f);
    if (supply === 'intra') {
      if (parts.split && (parts.igst ?? 0) > 0) add('Tax type', 'warn', `Supplier and buyer are both in ${STATES[Number(supplierState)] ?? supplierState}, so the invoice should charge CGST and SGST, not IGST.`);
      else if (parts.split && parts.cgst !== null && parts.sgst !== null && Math.abs(parts.cgst - parts.sgst) > 100) add('Tax type', 'warn', `CGST ${money(parts.cgst)} and SGST ${money(parts.sgst)} should be equal halves.`);
      else add('Tax type', 'ok', 'Same-state supply: CGST and SGST apply.');
    } else if (supply === 'inter') {
      if (parts.split && ((parts.cgst ?? 0) > 0 || (parts.sgst ?? 0) > 0)) add('Tax type', 'warn', 'Supplier and buyer are in different states, so the invoice should charge IGST, not CGST and SGST.');
      else add('Tax type', 'ok', 'Inter-state supply: IGST applies.');
    } else add('Tax type', 'info', 'Add your GSTIN or state in GST settings to check CGST, SGST and IGST.');
    if (subtotal !== null && total !== null && parts.tax !== null) {
      const gap = subtotal + parts.tax - total;
      if (Math.abs(gap) > 100) add('Tax totals', 'warn', `Taxable value ${money(subtotal)} plus GST ${money(parts.tax)} is ${money(subtotal + parts.tax)}, but the invoice total is ${money(total)}.`);
      else add('Tax totals', 'ok', `Taxable value ${money(subtotal)} plus GST ${money(parts.tax)} equals the total.`);
      if (parts.split && parts.recordedTax !== null && Math.abs(parts.recordedTax - parts.tax) > 100) add('Tax split', 'warn', `CGST, SGST and IGST add up to ${money(parts.tax)}, but the tax field says ${money(parts.recordedTax)}.`);
    }
    let rate = null;
    if (subtotal > 0 && parts.tax !== null) {
      rate = Math.round(parts.tax / subtotal * 10000) / 100;
      const slabs = slabsFor(f.date);
      const nearest = slabs.reduce((best, slab) => Math.abs(slab - rate) < Math.abs(best - rate) ? slab : best, slabs[0]);
      if (parts.tax === 0 && supplier.valid) add('GST rate', 'warn', 'No GST charged by a registered supplier. Confirm the goods are exempt or nil-rated; otherwise ask for a corrected invoice.');
      else if (Math.abs(nearest - rate) <= 0.15) add('GST rate', 'ok', `Effective rate ${nearest}%${beforeReform(f.date) ? ' (rates before 22 September 2025)' : ''}.`);
      else add('GST rate', 'warn', `Effective rate ${rate}% does not match a GST slab (${slabs.join('%, ')}%). Check the HSN rate or a rounding error.`);
    }
    const itc = supplier.valid && parts.tax > 0 ? parts.tax : 0;
    return { record, supplier, buyer, supply, rate, parts, subtotal, total, itc, checks, ok: checks.every(check => check.state !== 'warn') };
  }

  // ---------------------------------------------------------------- GSTR-2B
  const columnAliases = {
    gstin: ['gstin of supplier', 'supplier gstin', 'gstin', 'ctin', 'gstin/uin of supplier'],
    tradeName: ['trade/legal name', 'trade name', 'legal name', 'supplier name', 'trdnm', 'name of supplier'],
    invoiceNo: ['invoice number', 'invoice no', 'invoice no.', 'document number', 'inum', 'invoice'],
    date: ['invoice date', 'document date', 'date', 'dt'],
    value: ['invoice value', 'invoice value (₹)', 'value', 'val', 'total'],
    taxable: ['taxable value', 'taxable value (₹)', 'txval', 'taxable'],
    igst: ['integrated tax', 'integrated tax (₹)', 'igst', 'iamt'],
    cgst: ['central tax', 'central tax (₹)', 'cgst', 'camt'],
    sgst: ['state/ut tax', 'state/ut tax (₹)', 'state tax', 'sgst', 'samt'],
    cess: ['cess', 'cess (₹)', 'csamt'],
    itc: ['itc availability', 'itc available', 'itcavl']
  };

  function splitCsvLine(line, delimiter) {
    const out = []; let cur = ''; let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (quoted) {
        if (char === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
        else if (char === '"') quoted = false;
        else cur += char;
      } else if (char === '"') quoted = true;
      else if (char === delimiter) { out.push(cur); cur = ''; }
      else cur += char;
    }
    out.push(cur);
    return out.map(value => value.trim());
  }

  function isoDate(value) {
    const text = clean(value);
    const fullYear = year => year.length === 2 ? String(Number(year) < 70 ? 2000 + Number(year) : 1900 + Number(year)) : year;
    let m = text.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/);
    if (m) return `${fullYear(m[3])}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = text.match(/^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ](\d{2}|\d{4})$/);
    if (m) {
      const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
      const index = months.indexOf(m[2].toLowerCase().slice(0, 3));
      if (index >= 0) return `${fullYear(m[3])}-${String(index + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : text;
  }

  const num = value => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Math.round(value * 100);
    return cents(String(value).replace(/[₹,\s]/g, '').replace(/^(-?\d+(?:\.\d{1,2})?)\d*$/, '$1'));
  };

  function row2b(values) {
    return {
      gstin: normalizeGstin(values.gstin), tradeName: clean(values.tradeName), invoiceNo: clean(values.invoiceNo), date: isoDate(values.date),
      value: num(values.value), taxable: num(values.taxable), igst: num(values.igst) ?? 0, cgst: num(values.cgst) ?? 0, sgst: num(values.sgst) ?? 0,
      cess: num(values.cess) ?? 0, itcAvailable: !/^(n|no)$/i.test(clean(values.itc))
    };
  }

  function parse2b(text) {
    const source = String(text ?? '').replace(/^﻿/, '').trim();
    if (!source) return { rows: [], period: '', gstin: '', errors: ['The file is empty.'] };
    if (source.startsWith('{') || source.startsWith('[')) {
      let json;
      try { json = JSON.parse(source); } catch { return { rows: [], period: '', gstin: '', errors: ['This JSON file could not be read.'] }; }
      const data = json.data ?? json;
      const b2b = data.docdata?.b2b ?? data.b2b ?? [];
      const rows = [];
      for (const supplier of b2b) {
        for (const inv of supplier.inv ?? []) {
          const items = inv.items ?? inv.itms ?? [];
          const sum = key => items.reduce((total, item) => total + (Number(item[key] ?? item.itm_det?.[key]) || 0), 0);
          rows.push(row2b({ gstin: supplier.ctin, tradeName: supplier.trdnm, invoiceNo: inv.inum, date: inv.dt, value: inv.val,
            taxable: inv.txval ?? sum('txval'), igst: inv.igst ?? sum('igst'), cgst: inv.cgst ?? sum('cgst'), sgst: inv.sgst ?? sum('sgst'),
            cess: inv.cess ?? sum('cess'), itc: inv.itcavl }));
        }
      }
      const errors = rows.length ? [] : ['No B2B invoices were found. Download GSTR-2B as JSON from the GST portal, or use the CSV columns shown.'];
      return { rows, period: clean(data.rtnprd), gstin: normalizeGstin(data.gstin), errors };
    }
    const lines = source.split(/\r?\n/).filter(line => line.trim());
    const delimiter = (lines[0].match(/\t/g) ?? []).length > (lines[0].match(/,/g) ?? []).length ? '\t' : ',';
    const headerIndex = lines.findIndex(line => /gstin|ctin/i.test(line));
    if (headerIndex < 0) return { rows: [], period: '', gstin: '', errors: ['Add a header row with GSTIN of supplier, Invoice number, Invoice date, Taxable value and tax columns.'] };
    const headers = splitCsvLine(lines[headerIndex], delimiter).map(h => h.toLowerCase().replace(/\s+/g, ' ').trim());
    const index = Object.fromEntries(Object.entries(columnAliases).map(([key, names]) => [key, headers.findIndex(h => names.includes(h))]));
    if (index.gstin < 0 || index.invoiceNo < 0) return { rows: [], period: '', gstin: '', errors: ['The file needs at least a supplier GSTIN column and an invoice number column.'] };
    const rows = lines.slice(headerIndex + 1).map(line => splitCsvLine(line, delimiter)).filter(cells => cells[index.gstin] && cells[index.invoiceNo])
      .map(cells => row2b(Object.fromEntries(Object.entries(index).map(([key, i]) => [key, i >= 0 ? cells[i] : '']))));
    return { rows, period: '', gstin: '', errors: rows.length ? [] : ['No invoice rows were found under the header.'] };
  }

  // Matches purchase invoices in the books with GSTR-2B rows.
  function reconcile(records, rows, profile = {}) {
    const invoices = records.filter(record => record.type === 'invoice');
    const used = new Set();
    const supplierGstins = new Map();
    for (const record of invoices) if (record.fields.supplierGstin) supplierGstins.set(core.supplierKey(record.fields.supplier), normalizeGstin(record.fields.supplierGstin));
    const results = invoices.map(record => {
      const check = invoiceChecks(record, profile);
      const number = refKey(record.fields.invoiceId);
      const gstin = normalizeGstin(record.fields.supplierGstin);
      let index = rows.findIndex((row, i) => !used.has(i) && refKey(row.invoiceNo) === number && gstin && row.gstin === gstin);
      let matchedBy = 'GSTIN and invoice number';
      if (index < 0) {
        index = rows.findIndex((row, i) => !used.has(i) && refKey(row.invoiceNo) === number && (nameKey(row.tradeName) && nameKey(row.tradeName) === nameKey(record.fields.supplier)));
        matchedBy = 'supplier name and invoice number';
      }
      if (index < 0) return { record, check, status: 'missing', row: null, booksTax: check.parts.tax ?? 0, portalTax: 0, diffs: [] };
      used.add(index);
      const row = rows[index];
      const portalTax = row.igst + row.cgst + row.sgst;
      const booksTax = check.parts.tax ?? 0;
      const diffs = [];
      if (gstin && row.gstin !== gstin) diffs.push(`GSTIN in books ${gstin}, supplier filed under ${row.gstin}.`);
      if (!gstin) diffs.push(`No GSTIN in books; supplier filed under ${row.gstin}.`);
      if (row.taxable !== null && check.subtotal !== null && Math.abs(row.taxable - check.subtotal) > 100) diffs.push(`Taxable value ${money(check.subtotal)} in books, ${money(row.taxable)} in GSTR-2B.`);
      if (Math.abs(portalTax - booksTax) > 100) diffs.push(`GST ${money(booksTax)} in books, ${money(portalTax)} in GSTR-2B.`);
      if (!row.itcAvailable) diffs.push('GSTR-2B marks this credit as not available.');
      return { record, check, row, matchedBy, status: diffs.length ? 'mismatch' : 'matched', booksTax, portalTax, diffs };
    });
    const extra = rows.map((row, i) => ({ row, i })).filter(({ i }) => !used.has(i)).map(({ row }) => ({ record: null, row, status: 'not-in-books', booksTax: 0, portalTax: row.igst + row.cgst + row.sgst, diffs: [] }));
    const sum = (list, fn) => list.reduce((total, item) => total + fn(item), 0);
    const missing = results.filter(item => item.status === 'missing');
    const mismatched = results.filter(item => item.status === 'mismatch');
    const matched = results.filter(item => item.status === 'matched');
    const summary = {
      invoices: invoices.length, matched: matched.length, mismatched: mismatched.length, missing: missing.length, notInBooks: extra.length,
      itcSafe: sum(matched, item => Math.min(item.booksTax, item.portalTax)),
      itcAtRisk: sum(missing, item => item.booksTax) + sum(mismatched, item => Math.max(0, item.booksTax - item.portalTax)),
      itcUnbooked: sum(mismatched, item => Math.max(0, item.portalTax - item.booksTax)) + sum(extra, item => item.portalTax)
    };
    void supplierGstins;
    return { results, extra, summary };
  }

  // A GSTR-2B for the linked example: one invoice filed correctly, one filed with GST the books missed,
  // one invoice not filed by the supplier, and one supplier invoice the books do not have.
  function sample2b(on = new Date().toISOString().slice(0, 10)) {
    const [year, month, day] = on.split('-');
    const dated = shift => { const value = new Date(Date.UTC(+year, +month - 1, +day + shift)); return `${String(value.getUTCDate()).padStart(2, '0')}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${value.getUTCFullYear()}`; };
    return {
      data: {
        gstin: '27AAECS4821F1ZH', rtnprd: `${month}${year}`,
        docdata: { b2b: [
          { ctin: '27AAFCI7403K1ZF', trdnm: 'Indigo Moulding', inv: [{ inum: 'IND-831', dt: dated(0), val: 3100, pos: '27', rev: 'N', itcavl: 'Y', typ: 'R', items: [{ num: 1, rt: 0, txval: 3100, igst: 0, cgst: 0, sgst: 0, cess: 0 }] }] },
          { ctin: '29AADCL2290M1Z3', trdnm: 'Lattice Components', inv: [{ inum: 'LAT-104', dt: dated(0), val: 2601.9, pos: '27', rev: 'N', itcavl: 'Y', typ: 'R', items: [{ num: 1, rt: 18, txval: 2205, igst: 396.9, cgst: 0, sgst: 0, cess: 0 }] }] },
          { ctin: '24AAKCC6142B1Z3', trdnm: 'Coastline Supply', inv: [{ inum: 'CS-5521', dt: dated(-3), val: 4720, pos: '27', rev: 'N', itcavl: 'Y', typ: 'R', items: [{ num: 1, rt: 18, txval: 4000, igst: 720, cgst: 0, sgst: 0, cess: 0 }] }] }
        ] }
      }
    };
  }

  globalThis.ClarionGst = Object.freeze({ STATES, REFORM, normalizeGstin, checkDigit, validateGstin, stateOf, slabsFor, taxParts, invoiceChecks, parse2b, reconcile, sample2b, isoDate });
})();

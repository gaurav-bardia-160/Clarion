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
  const money = (value, currency = 'INR') => value === null || value === undefined ? 'Unavailable' : !currency ? core.money(value, currency)
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: value % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(value / 100);
  const clean = value => String(value ?? '').trim();
  const refKey = value => clean(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const nameKey = value => clean(value).toLowerCase().replace(/\b(pvt|private|ltd|limited|llp|co|company|inc|the)\b/g, '').replace(/[^\p{L}\p{M}\p{N}]/gu, '');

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

  // Bills write the place of supply as 29-Karnataka, Karnataka (29), 29 - KA or New Delhi.
  const stateName = value => value.toLowerCase().replace(/&/g, ' and ').replace(/\(.*?\)/g, ' ').replace(/[^a-z]+/g, ' ').trim();
  const STATE_ALIASES = Object.freeze({ jk: '01', hp: '02', pb: '03', ch: '04', uk: '05', ua: '05', uttaranchal: '05', hr: '06', dl: '07', 'new delhi': '07', 'nct of delhi': '07', 'delhi nct': '07',
    rj: '08', up: '09', br: '10', sk: '11', ar: '12', nl: '13', mn: '14', mz: '15', tr: '16', ml: '17', as: '18', wb: '19', jh: '20', or: '21', od: '21', orissa: '21', cg: '22', ct: '22', chattisgarh: '22',
    mp: '23', gj: '24', dn: '26', dd: '26', 'daman and diu': '26', 'dadra and nagar haveli': '26', mh: '27', ka: '29', ga: '30', ld: '31', kl: '32', tn: '33', tamilnadu: '33', py: '34', pondicherry: '34',
    an: '35', 'andaman and nicobar': '35', ts: '36', tg: '36', ad: '37', ap: '37', 'andhra pradesh': '37', la: '38' });
  function stateOf(value) {
    const text = clean(value);
    if (/^\d{1,2}$/.test(text)) return STATES[text.padStart(2, '0')] ? text.padStart(2, '0') : '';
    const gst = validateGstin(text);
    if (gst.state) return gst.state;
    const name = stateName(text);
    const found = STATE_ALIASES[name] ?? Object.entries(STATES).find(([, label]) => stateName(label) === name)?.[0];
    const named = found ? String(found).padStart(2, '0') : '';
    const code = text.match(/^(\d{1,2})\s*[-–:,.]?\s*\D/)?.[1] ?? text.match(/\D\(?\s*(\d{1,2})\s*\)?$/)?.[1];
    const coded = code && (STATES[code.padStart(2, '0')] ?? STATES[Number(code)]) ? code.padStart(2, '0') : '';
    // A code and a name that disagree, such as 27-Karnataka, settle nothing.
    return code && named && coded !== named ? '' : named || (name.length < 3 || !named ? coded : '');
  }

  const beforeReform = value => {
    const at = readDate(value);
    return at !== null && at < core.date(REFORM);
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
    // CGST and SGST are always charged together. One without the other means half the tax was not recorded.
    const oneSided = parts.cgst > 0 && !parts.sgst ? 'CGST' : parts.sgst > 0 && !parts.cgst ? 'SGST' : '';
    return { ...parts, split, oneSided, tax: split ? sum : tax, recordedTax: tax };
  }

  // True unless the record says the bill has one item.
  const severalItems = f => clean(f.invoiceItems) ? clean(f.invoiceItems).split(/\r?\n/).filter(line => line.trim()).length > 1 : !clean(f.sku) && !clean(f.quantity) && taxParts(f).split;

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
    const place = clean(f.placeOfSupply), placeState = stateOf(place);
    // An unread place of supply is reported, not replaced with the buyer's own state.
    const buyerState = place ? placeState : buyer.state || stateOf(profile.state);
    const supply = supplierState && buyerState ? (supplierState === buyerState ? 'intra' : 'inter') : null;
    const subtotal = cents(f.subtotal), total = cents(f.total);
    const parts = taxParts(f);
    if (supply === 'intra') {
      if (parts.split && (parts.igst ?? 0) > 0) add('Tax type', 'warn', `Supplier and buyer are both in ${STATES[Number(supplierState)] ?? supplierState}, so the invoice should charge CGST and SGST, not IGST.`);
      else if (parts.oneSided) add('Tax type', 'warn', `Only ${parts.oneSided} is recorded. A same-state invoice charges CGST and SGST in equal halves, so the other half is missing.`);
      else if (parts.split && parts.cgst !== null && parts.sgst !== null && Math.abs(parts.cgst - parts.sgst) > 100) add('Tax type', 'warn', `CGST ${money(parts.cgst)} and SGST ${money(parts.sgst)} should be equal halves.`);
      else add('Tax type', 'ok', 'Same-state supply: CGST and SGST apply.');
    } else if (supply === 'inter') {
      if (parts.split && ((parts.cgst ?? 0) > 0 || (parts.sgst ?? 0) > 0)) add('Tax type', 'warn', 'Supplier and buyer are in different states, so the invoice should charge IGST, not CGST and SGST.');
      else add('Tax type', 'ok', 'Inter-state supply: IGST applies.');
    } else if (place && !placeState) add('Tax type', 'info', `The place of supply “${place.slice(0, 40)}” is not a state Clarion knows. Enter a state name or its two-digit code.`);
    else add('Tax type', 'info', 'Add your GSTIN or state in GST settings to check CGST, SGST and IGST.');
    if (subtotal !== null && total !== null && parts.tax !== null) {
      const charges = (cents(f.cess) ?? 0) + (cents(f.tcs) ?? 0);
      const gap = subtotal + parts.tax + charges - total;
      if (Math.abs(gap) > 100) add('Tax totals', 'warn', `Taxable value ${money(subtotal)} plus GST ${money(parts.tax)}${charges ? `, cess and TCS ${money(charges)}` : ''} is ${money(subtotal + parts.tax + charges)}, but the invoice total is ${money(total)}.`);
      else add('Tax totals', 'ok', `Taxable value ${money(subtotal)} plus GST ${money(parts.tax)}${charges ? `, cess and TCS ${money(charges)}` : ''} ${gap ? 'is within ₹1 of' : 'equals'} the total.`);
      if (parts.split && parts.recordedTax !== null && Math.abs(parts.recordedTax - parts.tax) > 100) add('Tax split', 'warn', `CGST, SGST and IGST add up to ${money(parts.tax)}, but the tax field says ${money(parts.recordedTax)}.`);
    }
    let rate = null;
    if (subtotal > 0 && parts.tax !== null) {
      rate = Math.round(parts.tax / subtotal * 10000) / 100;
      const slabs = slabsFor(f.date);
      const nearest = slabs.reduce((best, slab) => Math.abs(slab - rate) < Math.abs(best - rate) ? slab : best, slabs[0]);
      if (parts.tax === 0 && supplier.valid) add('GST rate', 'warn', 'No GST charged by a registered supplier. Confirm the goods are exempt or nil-rated; otherwise ask for a corrected invoice.');
      // Tax is rounded to the rupee at most once per tax line, so a real slab is never further away than that.
      else if (Math.abs(parts.tax - subtotal * nearest / 100) <= (parts.cgst !== null && parts.sgst !== null ? 100 : 50)) add('GST rate', 'ok', `Effective rate ${nearest}%${beforeReform(f.date) ? ' (rates before 22 September 2025)' : ''}.`);
      // One bill can hold items at 5% and 18%, which gives a rate in between. Old slabs and rates outside the range are still reported.
      // Exactly half of a slab, with no item details to explain it, is usually one half of the tax left out.
      else if (!clean(f.invoiceItems) && slabs.some(slab => slab >= 5 && Math.abs(parts.tax - subtotal * slab / 200) <= 5)) add('GST rate', 'warn', `Effective rate ${rate}% is exactly half of ${rate * 2}%. Check that the full CGST and SGST are recorded.`);
      else if (rate < Math.max(...slabs) && ![12, 28].some(old => Math.abs(old - rate) < 0.1) && severalItems(f)) add('GST rate', 'info', `The GST comes to ${rate}% overall. That is normal when a bill has items at different rates. Check the rate of each item.`);
      else add('GST rate', 'warn', `Effective rate ${rate}% does not match a GST slab (${slabs.join('%, ')}%). Check the HSN rate or a rounding error.`);
    }
    const billedElsewhere = Boolean(f.buyerGstin && profile.gstin && normalizeGstin(f.buyerGstin) !== normalizeGstin(profile.gstin));
    const itc = supplier.valid && parts.tax > 0 && !billedElsewhere ? parts.tax : 0;
    return { record, supplier, buyer, supply, rate, parts, subtotal, total, itc, checks, ok: checks.every(check => check.state !== 'warn') };
  }

  // The buying business, set by the app so that checks outside the GST page know who the bills should be made out to.
  let owner = () => ({});
  const setOwner = read => { owner = read; };

  // What the GST checks mean for approving a bill. `block`: the bill or its record is wrong and has to be corrected. `review`: it may be
  // right, so a person gives a reason. `notes`: worth knowing. No GST at all is a note, because many goods are exempt.
  function approvalChecks(record, profile = owner()) {
    const found = { block: [], review: [], notes: [] }, f = record.fields ?? {};
    if (core.currencyOf(f) !== 'INR') return found;
    const check = invoiceChecks(record, profile), own = validateGstin(profile.gstin), billed = validateGstin(f.buyerGstin);
    const put = (kind, name, detail, action) => found[kind].push({ name, detail, action });
    if (f.supplierGstin && !check.supplier.valid) put('block', 'Supplier GSTIN', `${check.supplier.value}: ${check.supplier.reason}`, 'Correct the number from the bill, or clear it if the supplier is not registered.');
    else if (!f.supplierGstin && check.parts.tax > 0) put(own.valid ? 'review' : 'notes', 'Supplier GSTIN', 'GST is charged but no supplier GSTIN is recorded. Credit cannot be claimed without it.', 'Add the supplier’s GSTIN from the bill.');
    if (f.buyerGstin && own.valid && billed.value !== own.value) {
      const sameBusiness = billed.valid && billed.value.slice(2, 12) === own.value.slice(2, 12);
      put(sameBusiness ? 'review' : 'block', 'Billed to', `The invoice is billed to ${billed.value}, not your GSTIN ${own.value}.${sameBusiness ? ' It has the same PAN, so it may be another branch of your business.' : ''}`,
        sameBusiness ? 'Confirm which branch should pay and claim this bill.' : 'Ask the supplier for a bill made out to your GSTIN, or correct the number if it was misread.');
    }
    if (check.parts.oneSided) put('block', 'Tax type', `Only ${check.parts.oneSided} is recorded. CGST and SGST are always charged together.`, 'Add the other half of the tax, or ask for a corrected bill.');
    for (const item of check.checks) {
      if (item.name === 'GST rate' && item.state === 'warn') put(check.parts.tax === 0 ? 'notes' : 'review', item.name, item.detail, 'Check the rate against the HSN code on the bill.');
      else if (item.state === 'warn' && (item.name === 'Tax split' || item.name === 'Tax type' && !check.parts.oneSided)) put('review', item.name, item.detail, 'Check the tax lines on the bill.');
      else if (item.state === 'info' && item.name === 'Tax type' && clean(f.placeOfSupply)) put('notes', item.name, item.detail, '');
    }
    return found;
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
    itc: ['itc availability', 'itc available', 'itcavl'],
    reverse: ['supply attract reverse charge', 'supply attracts reverse charge', 'reverse charge', 'rev']
  };
  // Portal exports write the same heading as Central Tax(₹), Central Tax (₹) or Central tax.
  const heading = value => String(value).toLowerCase().replace(/\((?:₹|rs\.?|inr)\)|[₹*]/g, ' ').replace(/\s+/g, ' ').trim();

  // One row can continue on the next line inside a quoted cell. A quote that never closes is treated as an ordinary character.
  function csvRows(source, delimiter) {
    const rows = []; let start = 0, quoted = false, empty = true;
    for (let i = 0; i < source.length; i += 1) {
      const char = source[i];
      if (quoted) { if (char === '"') { if (source[i + 1] === '"') i += 1; else quoted = false; } }
      else if (char === '"' && empty) { quoted = true; empty = false; }
      else if (char === '\n') { rows.push(source.slice(start, i).replace(/\r$/, '')); start = i + 1; empty = true; }
      else if (char === delimiter) empty = true;
      else if (char.trim()) empty = false;
    }
    if (quoted) return source.split(/\r?\n/);
    rows.push(source.slice(start));
    return rows;
  }

  function splitCsvLine(line, delimiter) {
    const out = []; let cur = ''; let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (quoted) {
        if (char === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
        else if (char === '"') quoted = false;
        else cur += char;
      } else if (char === '"' && !cur.trim()) { quoted = true; cur = ''; }
      else if (char === delimiter) { out.push(cur); cur = ''; }
      else cur += char;
    }
    out.push(cur);
    return out.map(value => value.replace(/\s*\r?\n\s*/g, ' ').trim());
  }

  // Portal files add a time to some dates. A value that is not a real date is returned as typed.
  function readDate(value) {
    const text = clean(value);
    return core.date(/^\d{4}-\d{2}-\d{2}[T ]/.test(text) ? text.slice(0, 10) : text);
  }
  function isoDate(value) {
    const at = readDate(value);
    return at === null ? clean(value) : new Date(at).toISOString().slice(0, 10);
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
      cess: num(values.cess) ?? 0, itcAvailable: !/^(n|no)$/i.test(clean(values.itc)), reverseCharge: /^(y|yes)$/i.test(clean(values.reverse))
    };
  }

  // Portal downloads name the taxes igst, cgst, sgst and cess. GSTR-1 style files use iamt, camt, samt and csamt inside itm_det.
  const taxKeys = { taxable: ['txval'], igst: ['igst', 'iamt'], cgst: ['cgst', 'camt'], sgst: ['sgst', 'samt'], cess: ['cess', 'csamt'] };
  const given = value => value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value));
  // Some tools write a single entry as an object instead of a list, or leave empty entries in a list.
  const listOf = value => [value ?? []].flat(2).filter(item => item !== null && item !== undefined);
  const isObject = value => Boolean(value) && typeof value === 'object';
  function documentTax(doc) {
    const items = [doc.items, doc.itms].map(list => listOf(list).filter(isObject)).find(list => list.length) ?? [];
    const values = {};
    let seen = false;
    for (const [name, keys] of Object.entries(taxKeys)) {
      const own = keys.map(key => doc[key]).find(given);
      const parts = items.map(item => [item, item.itm_det ?? {}].flatMap(place => keys.map(key => place[key])).find(given)).filter(given);
      if (own !== undefined || parts.length) seen = true;
      values[name] = own ?? parts.reduce((total, value) => total + Number(value), 0);
    }
    return { values, readable: seen && (Object.values(values).some(Number) || !Number(doc.val)) };
  }

  // The same row listed twice must not count as extra credit.
  const rowKey = row => JSON.stringify([row.gstin, row.invoiceNo.toUpperCase(), row.date, row.value, row.taxable, row.igst, row.cgst, row.sgst, row.cess]);
  const uniqueRows = rows => [...new Map(rows.map(row => [rowKey(row), row])).values()];
  const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  function parsed(rows, details) {
    const unique = uniqueRows(rows), notes = details.notes ?? [];
    const repeated = rows.length - unique.length;
    return { period: '', gstin: '', errors: [], ...details, rows: unique,
      notes: repeated ? [`${plural(repeated, 'repeated row')} counted once.`, ...notes] : notes };
  }

  // Sections other than B2B are not matched. Say so, because credit notes reduce the credit that can be claimed.
  function otherSections(docdata) {
    const notes = [];
    const documents = (key, list) => listOf(docdata[key]).flatMap(supplier => listOf(supplier?.[list])).filter(isObject);
    for (const [key, amended] of [['cdnr', ''], ['cdnra', 'amended ']]) {
      const all = documents(key, 'nt');
      const credits = all.filter(note => !/^d/i.test(clean(note.typ ?? note.ntty)));
      const tax = credits.reduce((total, note) => { const { values } = documentTax(note); return total + Math.round((Number(values.igst) + Number(values.cgst) + Number(values.sgst)) * 100); }, 0);
      if (credits.length) notes.push(`${plural(credits.length, `${amended}credit note`)} with ${money(Math.abs(tax))} of GST in this file ${credits.length === 1 ? 'is' : 'are'} not matched here. Credit notes reduce the credit you can claim, so subtract them yourself.`);
      if (all.length > credits.length) notes.push(`${plural(all.length - credits.length, `${amended}debit note`)} in this file ${all.length - credits.length === 1 ? 'is' : 'are'} not matched here.`);
    }
    const changed = documents('b2ba', 'inv').length;
    if (changed) notes.push(`${plural(changed, 'amended invoice')} in this file ${changed === 1 ? 'is' : 'are'} not matched here. Check on the GST portal.`);
    const others = ['isd', 'isda', 'impg', 'impga', 'impgsez', 'impgseza', 'ecom', 'ecoma'].filter(key => [docdata[key] ?? []].flat().length);
    if (others.length) notes.push(`This file also has sections Clarion does not match: ${others.join(', ').toUpperCase()}.`);
    return notes;
  }

  function parse2b(text) {
    const failed = message => ({ rows: [], period: '', gstin: '', errors: [message], notes: [] });
    const source = String(text ?? '').replace(/^\uFEFF/, '').trim();
    if (!source) return failed('The file is empty.');
    if (source.startsWith('{') || source.startsWith('[')) {
      let json;
      try { json = JSON.parse(source); } catch { return failed('This JSON file could not be read.'); }
      const data = json?.data ?? json ?? {};
      const docdata = isObject(data.docdata) ? data.docdata : data;
      const rows = [], unreadable = [];
      for (const supplier of listOf(docdata.b2b)) {
        for (const inv of listOf(supplier.inv)) {
          if (!isObject(inv)) { unreadable.push('an entry without details'); continue; }
          const { values, readable } = documentTax(inv);
          if (!readable) unreadable.push(clean(inv.inum) || 'no number');
          rows.push(row2b({ gstin: supplier.ctin, tradeName: supplier.trdnm, invoiceNo: inv.inum, date: inv.dt, value: inv.val, ...values, itc: inv.itcavl, reverse: inv.rev }));
        }
      }
      // A zero here would look like a supplier who filed no tax, so stop instead of guessing.
      if (unreadable.length) return failed(`The tax amounts could not be read for ${unreadable.slice(0, 3).join(', ')}${unreadable.length > 3 ? ` and ${unreadable.length - 3} more` : ''}. Download GSTR-2B as JSON from the GST portal again, or use the CSV columns shown.`);
      const notes = otherSections(docdata);
      return parsed(rows, { period: clean(data.rtnprd), gstin: normalizeGstin(data.gstin), notes,
        errors: rows.length ? [] : ['No B2B invoices were found. Download GSTR-2B as JSON from the GST portal, or use the CSV columns shown.'] });
    }
    const [top] = source.split(/\r?\n/, 1);
    const delimiter = (top.match(/\t/g) ?? []).length > (top.match(/,/g) ?? []).length ? '\t' : ',';
    const lines = csvRows(source, delimiter).filter(line => line.trim());
    const headerIndex = lines.findIndex(line => /gstin|ctin/i.test(line));
    if (headerIndex < 0) return failed('Add a header row with GSTIN of supplier, Invoice number, Invoice date, Taxable value and tax columns.');
    const headers = splitCsvLine(lines[headerIndex], delimiter).map(heading);
    const index = Object.fromEntries(Object.entries(columnAliases).map(([key, names]) => [key, headers.findIndex(h => names.map(heading).includes(h))]));
    if (index.gstin < 0 || index.invoiceNo < 0) return failed('The file needs at least a supplier GSTIN column and an invoice number column.');
    // A tax column that is not recognised would read as zero tax filed, so stop instead.
    if (index.igst < 0 && index.cgst < 0 && index.sgst < 0) return failed('No tax columns were found. Use the headings Integrated Tax, Central Tax and State/UT Tax.');
    if ((index.cgst < 0) !== (index.sgst < 0)) return failed(`The ${index.cgst < 0 ? 'Central Tax' : 'State/UT Tax'} column was not found. Add it and load the file again.`);
    const cellRows = lines.slice(headerIndex + 1).map(line => splitCsvLine(line, delimiter)).filter(cells => cells[index.gstin] && cells[index.invoiceNo]);
    const unread = cellRows.find(cells => ['taxable', 'igst', 'cgst', 'sgst'].some(key => index[key] >= 0 && clean(cells[index[key]]).replace(/^-$/, '') && num(cells[index[key]]) === null));
    if (unread) return failed(`An amount for invoice ${unread[index.invoiceNo]} could not be read. Check that row and load the file again.`);
    const rows = cellRows
      .map(cells => row2b(Object.fromEntries(Object.entries(index).map(([key, i]) => [key, i >= 0 ? cells[i] : '']))));
    return parsed(rows, { errors: rows.length ? [] : ['No invoice rows were found under the header.'] });
  }

  const daysApart = (left, right) => {
    const a = readDate(left), b = readDate(right);
    return a === null || b === null ? null : Math.abs(a - b) / 864e5;
  };

  // Matches purchase invoices in the books with GSTR-2B rows.
  function reconcile(records, portalRows, profile = {}) {
    const rows = uniqueRows(portalRows);
    const invoices = records.filter(record => record.type === 'invoice');
    const used = new Set();
    const byNumber = new Map();
    rows.forEach((row, i) => { const key = refKey(row.invoiceNo); if (!byNumber.has(key)) byNumber.set(key, []); byNumber.get(key).push({ row, i }); });
    // The portal may drop leading zeros: 0045 and 45. These are tried only after every exact number has been matched.
    const looseNumber = value => clean(value).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).map(part => part.replace(/(^|[A-Z])0+(?=\d)/g, '$1')).join('');
    const byLoose = new Map();
    rows.forEach((row, i) => { const key = looseNumber(row.invoiceNo); if (!byLoose.has(key)) byLoose.set(key, []); byLoose.get(key).push({ row, i }); });
    const prepared = invoices.map(record => {
      const check = invoiceChecks(record, profile);
      const number = refKey(record.fields.invoiceId);
      const gstin = normalizeGstin(record.fields.supplierGstin);
      const typed = clean(record.fields.invoiceId).toUpperCase();
      const sameSupplier = row => nameKey(row.tradeName) && nameKey(row.tradeName) === nameKey(record.fields.supplier);
      // INV-1/2 and INV-12 look alike without punctuation, so an identical number wins, then the closest date.
      const find = belongs => {
        const found = (byNumber.get(number) ?? []).filter(({ row, i }) => !used.has(i) && belongs(row));
        const gap = row => { const days = daysApart(record.fields.date, row.date); return days === null ? Infinity : days; };
        return found.sort((a, b) => Number(b.row.invoiceNo.toUpperCase() === typed) - Number(a.row.invoiceNo.toUpperCase() === typed) || (gap(a.row) === gap(b.row) ? 0 : gap(a.row) - gap(b.row)))[0]?.i ?? -1;
      };
      let index = gstin ? find(row => row.gstin === gstin) : -1;
      let matchedBy = 'GSTIN and invoice number';
      if (index < 0) { index = find(sameSupplier); matchedBy = 'supplier name and invoice number'; }
      if (index >= 0) used.add(index);
      return { record, check, gstin, index, matchedBy };
    });
    for (const item of prepared) {
      if (item.index >= 0 || !item.gstin) continue;
      const near = (byLoose.get(looseNumber(item.record.fields.invoiceId)) ?? []).filter(({ row, i }) => !used.has(i) && row.gstin === item.gstin &&
        (daysApart(item.record.fields.date, row.date) ?? Infinity) <= 3);
      if (near.length !== 1) continue;
      item.index = near[0].i; item.matchedBy = 'GSTIN, date and invoice number without leading zeros'; used.add(item.index);
    }
    const results = prepared.map(({ record, check, gstin, index, matchedBy }) => {
      if (index < 0) return { record, check, status: 'missing', row: null, booksTax: check.parts.tax ?? 0, portalTax: 0, diffs: [] };
      const row = rows[index];
      const portalTax = row.igst + row.cgst + row.sgst;
      const booksTax = check.parts.tax ?? 0;
      const diffs = [];
      if (gstin && row.gstin !== gstin) diffs.push(`GSTIN in books ${gstin}, supplier filed under ${row.gstin}.`);
      if (!gstin) diffs.push(`No GSTIN in books; supplier filed under ${row.gstin}.`);
      if (row.taxable !== null && check.subtotal !== null && Math.abs(row.taxable - check.subtotal) > 100) diffs.push(`Taxable value ${money(check.subtotal)} in books, ${money(row.taxable)} in GSTR-2B.`);
      if (Math.abs(portalTax - booksTax) > 100) diffs.push(`GST ${money(booksTax)} in books, ${money(portalTax)} in GSTR-2B.`);
      if (daysApart(record.fields.date, row.date) > 3) diffs.push(`Invoice date ${isoDate(record.fields.date)} in books, ${isoDate(row.date)} in GSTR-2B.`);
      // Equal totals under different heads (CGST and SGST against IGST) are still the wrong credit.
      const heads = [['IGST', check.parts.igst ?? 0, row.igst], ['CGST', check.parts.cgst ?? 0, row.cgst], ['SGST', check.parts.sgst ?? 0, row.sgst]];
      const wrongHead = check.parts.split && Math.abs(portalTax - booksTax) <= 100 && heads.some(([, books, filed]) => Math.abs(books - filed) > 100);
      if (wrongHead) diffs.push(`Books show ${heads.filter(head => head[1]).map(head => `${head[0]} ${money(head[1])}`).join(' and ')}, GSTR-2B shows ${heads.filter(head => head[2]).map(head => `${head[0]} ${money(head[2])}`).join(' and ')}.`);
      if (!row.itcAvailable) diffs.push('GSTR-2B marks this credit as not available.');
      if (row.reverseCharge) diffs.push('Reverse charge: you pay this GST to the government first, then claim it.');
      const atRisk = !row.itcAvailable || row.reverseCharge ? booksTax : wrongHead ? heads.reduce((total, [, books, filed]) => total + Math.max(0, books - filed), 0) : Math.max(0, booksTax - portalTax);
      return { record, check, row, matchedBy, atRisk, status: diffs.length ? 'mismatch' : 'matched', booksTax, portalTax, diffs };
    });
    const extra = rows.map((row, i) => ({ row, i })).filter(({ i }) => !used.has(i)).map(({ row }) => ({ record: null, row, status: 'not-in-books', booksTax: 0, portalTax: row.igst + row.cgst + row.sgst, diffs: [] }));
    const sum = (list, fn) => list.reduce((total, item) => total + fn(item), 0);
    // Rows loaded before reverse charge was read have no flag, so only a clear yes excludes them.
    const claimable = row => row.itcAvailable !== false && !row.reverseCharge;
    const missing = results.filter(item => item.status === 'missing');
    const mismatched = results.filter(item => item.status === 'mismatch');
    const matched = results.filter(item => item.status === 'matched');
    const summary = {
      invoices: invoices.length, matched: matched.length, mismatched: mismatched.length, missing: missing.length, notInBooks: extra.length,
      itcSafe: sum(matched, item => Math.min(item.booksTax, item.portalTax)),
      itcAtRisk: sum(missing, item => item.booksTax) + sum(mismatched, item => item.atRisk),
      itcUnbooked: sum(mismatched.filter(item => claimable(item.row)), item => Math.max(0, item.portalTax - item.booksTax)) + sum(extra.filter(item => claimable(item.row)), item => item.portalTax)
    };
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

  globalThis.ClarionGst = Object.freeze({ STATES, REFORM, normalizeGstin, checkDigit, validateGstin, stateOf, slabsFor, taxParts, invoiceChecks, approvalChecks, setOwner, parse2b, reconcile, sample2b, isoDate });
})();

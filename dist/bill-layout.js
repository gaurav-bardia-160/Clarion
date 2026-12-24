(() => {
  'use strict';
  // Reads printed bills whose labels sit above or beside their values: boxed bills such as Tally prints, and bills with a table of items.
  // It returns only what is printed. Amounts are used together, and only when taxable value, tax and total agree with each other.
  const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/g;
  const DATE = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?[ .-]*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ ,.-]*\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2},? \d{4})\b/i;
  const AMOUNT = /(?<![\d,./-])(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?![\d%]|\.\d)/g;
  const TITLE = /^(?:\W*)(?:(?:tax|gst|retail|sales|commercial|cash|credit|export)\s+inv\s?[o0]\s?ice|inv\s?[o0]\s?ice|bill of supply|e-?invoice|original|duplicate|triplicate|(?:original|duplicate|triplicate)\b.*|\(?original for recipient\)?|page \d.*|irn\b.*|ack\b.*)\W*$/i;
  const HEADING = /\b(?:tax|gst|retail|sales|commercial)\s+inv\s?[o0]\s?ice\b|\bbill of supply\b|^\W*inv\s?[o0]\s?ice\W*$/im;
  const LABELS = /\s+(?:(?:tax\s+)?invoice\s*(?:no|number|date|#)|bill\s*(?:no|date)|dated?\b|delivery note|e-?way bill|tax invoice|invoice$|place of supply|gstin|state name|reference no|mode\/terms|ph(?:one)?\s*[:.]|original for).*$/i;
  const cents = text => Math.round(Number(String(text).replace(/,/g, '')) * 100);
  const amounts = line => [...line.matchAll(AMOUNT)].map(match => cents(match[0]));
  const near = (a, b, gap = 100) => Math.abs(a - b) <= gap;
  const plain = value => String(value / 100);

  const isBill = text => {
    const top = String(text ?? '').slice(0, 900);
    return HEADING.test(top) && !/\b(?:credit note|debit note|pro\s?-?forma|payment advice|purchase order\s*$|quotation)\b/i.test(top.slice(0, 300)) &&
      (/\bgstin\b/i.test(text) || new RegExp(GSTIN.source).test(text) || /\b(?:invoice|bill)\s*(?:no|number|#)/i.test(text));
  };

  // “INR Eleven Thousand Eight Hundred and Fifty paise Only”
  const SMALL = Object.fromEntries('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').map((word, index) => [word, index]));
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const SCALE = { thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
  function numberFrom(list) {
    let total = 0, part = 0, seen = false;
    for (const word of list) {
      if (word === 'and') continue;
      if (Object.hasOwn(SMALL, word)) part += SMALL[word];
      else if (Object.hasOwn(TENS, word)) part += TENS[word];
      else if (word === 'hundred') part = (part || 1) * 100;
      else if (Object.hasOwn(SCALE, word)) { total += (part || 1) * SCALE[word]; part = 0; }
      else return null;
      seen = true;
    }
    return seen ? total + part : null;
  }
  function wordsAmount(text) {
    for (const match of text.matchAll(/(?:\b(?:inr|rs\.?|rupees?|indian rupees?)\b|₹)[ :]*((?:[a-z]+[ -]*){1,30}?)\s*(?:only|\n|$)/gi)) {
      const list = match[1].toLowerCase().split(/[^a-z]+/).filter(word => word && !['rupee', 'rupees', 'indian', 'inr'].includes(word));
      const paise = list.findIndex(word => /^pais[ea]$/.test(word));
      let whole = list, extra = 0;
      if (paise >= 0) {
        // “… and fifty paise” or “… and paise fifty”
        if (paise < list.length - 1) { extra = numberFrom(list.slice(paise + 1)); whole = list.slice(0, paise); }
        else { const from = list.lastIndexOf('and'); if (from < 0) continue; extra = numberFrom(list.slice(from + 1, paise)); whole = list.slice(0, from); }
      }
      const value = numberFrom(whole);
      if (value !== null && extra !== null && extra < 100 && value > 0) return value * 100 + extra;
    }
    return null;
  }

  const identifier = token => /^(?=.*\d)[A-Z0-9][A-Z0-9/_-]*$/i.test(token) && !new RegExp(`^${GSTIN.source}$`).test(token) && token.length <= 30;
  // Photo reading often turns the Z in a GSTIN into 7 or 2. It is put back only when the check digit then agrees.
  const repairGstin = text => text.replace(/\b(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d])[72]([A-Z\d])\b/g, (all, start, end) => globalThis.ClarionGst?.validateGstin(`${start}Z${end}`).valid ? `${start}Z${end}` : all);
  // The value beside a label, or in the next lines when the label is a box heading.
  function beside(lines, label, { skip = /$^/, ahead = 3 } = {}) {
    for (const [at, line] of lines.entries()) {
      const match = line.match(label);
      if (!match) continue;
      const rest = line.slice(match.index + match[0].length).replace(/^[\s:.#–-]+/, '');
      const pick = (text, last) => {
        const tokens = text.replace(DATE, ' ').split(/[\s|]+/).map(token => token.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/gi, '')).filter(token => identifier(token) && !skip.test(token));
        return last ? tokens.at(-1) : tokens[0];
      };
      const own = pick(rest.split(/\s{2,}|\t/)[0], false) ?? pick(rest, false);
      if (own) return { value: own, at };
      for (let step = 1; step <= ahead && at + step < lines.length; step += 1) {
        const found = pick(lines[at + step], true);
        if (found && !/^\d{1,5}$/.test(found)) return { value: found, at: at + step };
        // A short bill number is accepted only when it stands alone in its box or right before the date.
        const box = lines[at + step], day = box.match(DATE);
        if (found && (box.replace(DATE, '').trim() === found || day && box.slice(0, day.index).trim().endsWith(` ${found}`))) return { value: found, at: at + step };
      }
    }
    return null;
  }

  function sellerName(lines) {
    const tidy = text => text.replace(LABELS, '').replace(/\s*\(?\s*from\s.*\)?$/i, '').replace(/[\s|,:–-]+$/, '').trim();
    const usable = text => text.length > 2 && text.length <= 90 && /\p{L}{3}/u.test(text) && !TITLE.test(text) && !/^(?:gstin|state name|email|e-mail|phone|mob|tel|address|invoice|bill|dated?|m\/s\.?$)\b/i.test(text);
    const signature = lines.map(line => line.match(/^\W*for[ :,]+(?:m\/s\.?\s*)?(.{3,80})$/i)?.[1]).filter(Boolean).map(text => tidy(text).replace(/\s*(?:authori[sz]ed|proprietor|partner|director).*$/i, '')).filter(text => usable(text) && !/\b(?:recipient|customer|payment|delivery|supply)\b/i.test(text)).at(-1);
    const top = [];
    for (const line of lines.slice(0, 14)) {
      if (/\b(?:buyer|bill(?:ed)? to|ship(?:ped)? to|consignee|customer|recipient)\b/i.test(line) && !TITLE.test(line)) break;
      const text = tidy(line);
      if (usable(text)) top.push(text);
      if (new RegExp(GSTIN.source).test(line)) break;
    }
    const key = value => globalThis.RelayImpact?.supplierKey(value) ?? value.toLowerCase();
    if (signature && (!top.length || top.some(text => key(text).includes(key(signature)) || key(signature).includes(key(text))))) return signature;
    return top[0]?.replace(/^m\/s\.?\s*/i, '') ?? signature ?? '';
  }

  function money(lines, text) {
    const heads = { cgst: 0, sgst: 0, igst: 0 }, seen = { cgst: 0, sgst: 0, igst: 0 };
    let summary = null, subtotal = null;
    const totals = [], printed = new Set();
    for (const line of lines) {
      const values = amounts(line);
      values.forEach(value => printed.add(value));
      if (!values.length) continue;
      const tax = line.match(/^(?:\W|output|input|add\b|less\b|\d{1,2} )*\b(c|s|i|ut)gst/i);
      if (tax && !/\b(?:cgst|sgst|igst|utgst)\b.*\b(?:cgst|sgst|igst|utgst)\b/i.test(line)) {
        const name = { c: 'cgst', s: 'sgst', ut: 'sgst', i: 'igst' }[tax[1].toLowerCase()];
        heads[name] += values.at(-1); seen[name] += 1;
        continue;
      }
      // The tax summary ends with a line such as “Total 10,000.00 900.00 900.00 1,800.00”.
      if (values.length >= 4 && values.at(-1) > 0 && near(values.at(-3) + values.at(-2), values.at(-1), 2) && values.at(-3) === values.at(-2) && values.at(-4) > values.at(-1) &&
          (!summary || values.at(-4) > summary.subtotal)) summary = { subtotal: values.at(-4), cgst: values.at(-3), sgst: values.at(-2), igst: 0, tax: values.at(-1) };
      else if (/^\W*total\b/i.test(line) && values.length === 3 && values[1] === values[2] && values[0] > values[1] && !summary) summary = { subtotal: values[0], cgst: 0, sgst: 0, igst: values[1], tax: values[2] };
      if (/^\W*(?:sub\s*-?\s*total|taxable\s*(?:value|amount|amt)|total\s+(?:taxable|before tax).*|amount before tax|net amount)\b/i.test(line)) subtotal ??= values.at(-1);
      else if (/^\W*(?:grand\s*total|invoice\s*(?:total|value|amount)|total\s*(?:amount|payable|due|invoice)|amount\s*(?:due|payable)|balance\s*due|net\s*payable|total)\b/i.test(line) && !/\btotal\s+(?:tax|gst)\b/i.test(line) && values.length <= 2) totals.push(values.at(-1));
    }
    const spoken = wordsAmount(text);
    if (spoken) totals.unshift(spoken);
    const paired = seen.cgst === seen.sgst;
    const labelled = paired && (seen.cgst || seen.igst) ? { ...heads, tax: heads.cgst + heads.sgst + heads.igst } : null;
    const result = (base, tax, total) => ({ subtotal: base, tax: tax.tax, cgst: tax.cgst, sgst: tax.sgst, igst: tax.igst, total });
    for (const total of [...new Set(totals)].sort((a, b) => totals.filter(value => value === b).length - totals.filter(value => value === a).length || b - a)) {
      for (const tax of [labelled, summary].filter(Boolean)) {
        const bases = [subtotal, summary?.subtotal, ...[...printed].filter(value => near(value + tax.tax, total))].filter(value => value > 0);
        const base = bases.find(value => near(value + tax.tax, total));
        if (base !== undefined) return result(base, tax, total);
      }
    }
    return null;
  }

  function read(source) {
    const text = repairGstin(String(source ?? '').replace(/\r/g, ''));
    if (!isBill(text)) return null;
    const lines = text.split('\n').map(line => line.replace(/\u00a0/g, ' ').trim()).filter(Boolean);
    const out = {};
    const bill = beside(lines, /\b(?:tax\s+)?(?:invoice|bill|inv\.?)\s*(?:no\b\.?|number\b|#)/i) ?? beside(lines, /^#(?=\s*:)/, { ahead: 0 });
    if (bill) out.invoiceId = bill.value;
    const start = lines.findIndex(line => /\b(?:invoice|bill|inv\.?)\s*(?:no\b|number\b|#|date)|^#\s*:/i.test(line));
    const dated = lines.findIndex((line, at) => at >= Math.max(0, start) && /\b(?:invoice|bill)\s*date\b/i.test(line));
    for (const line of lines.slice(dated >= 0 ? dated : Math.max(0, start), (dated >= 0 ? dated : Math.max(0, start)) + 6)) {
      if (/\b(?:due|ack|order)\s*date\b/i.test(line) && !/\binvoice\s*date\b/i.test(line)) continue;
      const found = line.match(DATE)?.[0];
      if (found) { out.date = found.trim(); break; }
    }
    const order = beside(lines, /\b(?:buyer.?s\s+order|purchase\s+order|customer\s+po|p\.?\s*o\.?|po|order)\s*(?:no\b\.?|number\b|ref\b\.?|#)|\bp\.o\.\s*(?=:)/i, { skip: new RegExp(`^${(out.invoiceId ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') || '$^'}$`) });
    if (order) out.orderId = order.value;
    const supplier = sellerName(lines);
    if (supplier) out.supplier = supplier;
    const numbers = [...new Set(text.match(GSTIN) ?? [])];
    const buyerAt = text.search(/\b(?:buyer|bill(?:ed)? to|consignee|ship(?:ped)? to|recipient)\b(?!'s)/i);
    if (numbers.length) {
      const first = numbers[0], other = numbers.find(value => value !== first);
      if (buyerAt < 0 || text.indexOf(first) < buyerAt || numbers.length > 1) out.supplierGstin = first;
      if (other) out.buyerGstin = other;
    }
    const place = text.match(/\bplace of supply\s*[:.-]*\s*([^\n|]{2,40})/i)?.[1]?.split(/\s{2,}/)[0].trim();
    if (place && globalThis.ClarionGst?.stateOf(place)) out.placeOfSupply = place;
    const found = money(lines, text);
    if (found) {
      for (const key of ['subtotal', 'tax', 'total']) out[key] = plain(found[key]);
      for (const key of ['cgst', 'sgst', 'igst']) if (found[key]) out[key] = plain(found[key]);
    }
    return out;
  }

  // Puts the layout reading into fields read from labels. A label reading that already makes sense is kept.
  function merge(fields, source, { extra = true } = {}) {
    const layout = read(source);
    if (!layout) return fields;
    const next = { ...fields };
    const value = key => globalThis.RelayImpact.amount(next[key]);
    if (layout.invoiceId && !/\d/.test(next.invoiceId ?? '')) next.invoiceId = layout.invoiceId;
    if (layout.date && globalThis.RelayImpact.date(next.date) === null) next.date = layout.date;
    if (layout.orderId && (!/\d/.test(next.orderId ?? '') || layout.orderId !== next.orderId && layout.orderId.toUpperCase().endsWith(String(next.orderId).toUpperCase()) || DATE.test(next.orderId))) next.orderId = layout.orderId;
    if (layout.supplier && (!next.supplier || LABELS.test(next.supplier) || TITLE.test(next.supplier))) next.supplier = layout.supplier;
    const agrees = value('subtotal') !== null && value('tax') !== null && value('total') !== null && near(value('subtotal') + value('tax') + (value('cess') ?? 0) + (value('tcs') ?? 0), value('total'));
    if (layout.total && !agrees) {
      for (const key of ['cgst', 'sgst', 'igst']) delete next[key];
      for (const key of ['subtotal', 'tax', 'total', ...(extra ? ['cgst', 'sgst', 'igst'] : [])]) if (layout[key]) next[key] = layout[key];
    }
    if (extra) for (const key of ['supplierGstin', 'buyerGstin', 'placeOfSupply']) if (layout[key] && !next[key]) next[key] = layout[key];
    return next;
  }

  globalThis.ClarionBillLayout = Object.freeze({ isBill, read, merge, wordsAmount });
})();

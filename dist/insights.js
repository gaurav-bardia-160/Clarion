(() => {
  'use strict';
  // Business numbers for owners: money found and protected, supplier scores, prices, margins and supplier follow-ups.
  // Everything is computed from saved records; nothing is estimated beyond what the existing checks report.
  const core = globalThis.RelayImpact;
  const gst = globalThis.ClarionGst;
  const BILLING = new Set(['receipt-billing-gap', 'quote-variance', 'pending-excess']);
  const INTERNAL = new Set(['spec-packaging', 'spec-listing', 'pending-excess']);
  const cache = new WeakMap();
  const cents = value => core.amount(value);
  const today = () => globalThis.RelayActions?.today?.() ?? new Date().toISOString().slice(0, 10);
  const attempt = (fn, fallback) => { try { return fn(); } catch { return fallback; } };

  function base(file) {
    let entry = cache.get(file);
    if (!entry) {
      const assessed = core.assess(file.records, file.events, file.decisions, file.reviewHistory);
      entry = { assessed, byId: new Map(file.records.map(record => [record.id, record])) };
      cache.set(file, entry);
    }
    return entry;
  }

  function latestReviews(file) {
    const latest = new Map();
    for (const review of file.invoiceReviews ?? []) latest.set(review.id, review.status);
    return latest;
  }

  function mainCurrency(list) {
    const totals = new Map();
    for (const item of list) totals.set(item.currency, (totals.get(item.currency) ?? 0) + Math.abs(item.cents));
    if (totals.has('INR') || !totals.size) return 'INR';
    return [...totals.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  // Findings with an amount, grouped so that one order's value is counted once when several specification checks flag it.
  function findings(file) {
    const { assessed, byId } = base(file);
    const reviews = latestReviews(file);
    const rows = attempt(() => globalThis.RelayActions.build(file), []);
    const resolved = new Set(rows.filter(row => row.done || row.cleared).map(row => row.issue?.id ?? row.id));
    const groups = new Map();
    for (const issue of assessed.issues) {
      if (!issue.exposure || issue.decision?.status === 'Dismissed') continue;
      const records = issue.ids.map(id => byId.get(id)).filter(Boolean);
      const orders = [...new Set(records.filter(record => record.type === 'order').map(record => record.fields.orderId).filter(Boolean))].sort();
      const key = issue.kind.startsWith('spec-') && orders.length ? `spec|${orders.join(',')}|${issue.exposure.currency}` : issue.id;
      const held = records.some(record => record.type === 'invoice' && reviews.get(record.id) === 'Held');
      const state = issue.decision?.status === 'Confirmed' ? 'Confirmed' : held ? 'Payment held' : resolved.has(issue.id) ? 'Resolved' : 'Open';
      const entry = { key, issue, issues: [issue], state, cents: issue.exposure.cents, currency: issue.exposure.currency, certainty: issue.certainty, orders, records };
      const previous = groups.get(key);
      if (!previous) { groups.set(key, entry); continue; }
      previous.issues.push(issue);
      if (entry.cents > previous.cents) Object.assign(previous, { issue, cents: entry.cents, certainty: entry.certainty });
      if (previous.state === 'Open' && entry.state !== 'Open') previous.state = entry.state;
    }
    return [...groups.values()].sort((a, b) => b.cents - a.cents);
  }

  const grouped = (items, key) => {
    const map = new Map();
    for (const item of items) { const value = key(item); if (!map.has(value)) map.set(value, []); map.get(value).push(item); }
    return map;
  };

  // The Home page, the owner report and Plan a purchase all ask for this, so it is worked out once per version of the records and day.
  const savingsCache = new WeakMap();
  function savings(file) {
    const known = savingsCache.get(file), day = today();
    if (known?.day === day) return known.found;
    const found = findSavings(file);
    savingsCache.set(file, { day, found });
    return found;
  }
  function findSavings(file) {
    const sourcing = globalThis.RelaySourcing;
    if (!sourcing) return [];
    const { assessed } = base(file);
    const orders = file.records.filter(record => record.type === 'order');
    const specs = core.approvedSpecs(file.records, file.events);
    const found = [];
    const ids = new Set(orders.map(order => order.id)), linkedTo = new Map(orders.map(order => [order.id, new Set()]));
    for (const link of assessed.links) if (link.confidence === 'Matched') {
      if (ids.has(link.a)) linkedTo.get(link.a).add(link.b);
      if (ids.has(link.b)) linkedTo.get(link.b).add(link.a);
    }
    const position = new Map(file.records.map((record, index) => [record.id, [index, record]]));
    const byReference = grouped(orders, item => core.ref(item.fields.orderId));
    for (const order of orders) {
      const quotes = [...linkedTo.get(order.id)].map(id => position.get(id)).filter(entry => entry?.[1].type === 'quote').sort((a, b) => a[0] - b[0]).map(entry => entry[1]);
      if (quotes.length < 2) continue;
      const lines = byReference.get(core.ref(order.fields.orderId));
      const result = attempt(() => sourcing.solve(order, quotes, specs.get(core.ref(order.fields.sku)),
        { quantity: order.fields.quantity, start: today(), limit: 3, allowUnspecifiedSku: lines.length === 1 }), null);
      if (result?.saving > 0) found.push({ order, cents: result.saving, currency: result.best.cost.currency, best: result.best, single: result.single });
    }
    return found.sort((a, b) => b.cents - a.cents);
  }

  // options.gst: result of ClarionGst.reconcile, when a GSTR-2B is loaded.
  function money(file, options = {}) {
    const all = findings(file);
    const currency = mainCurrency(all);
    const list = all.filter(entry => entry.currency === currency);
    const sum = rows => rows.reduce((total, row) => total + row.cents, 0);
    const counted = list.filter(row => row.certainty !== 'Possible' || row.state !== 'Open');
    const protectedRows = list.filter(row => row.state !== 'Open');
    const openRows = list.filter(row => row.state === 'Open');
    const found = savings(file).filter(item => item.currency === currency);
    const summary = options.gst?.summary ?? null;
    return {
      currency, entries: list, other: all.filter(entry => entry.currency !== currency),
      caught: sum(counted), protected: sum(protectedRows), atRisk: sum(openRows.filter(row => row.certainty !== 'Possible')),
      possible: sum(openRows.filter(row => row.certainty === 'Possible')), open: openRows, protectedRows,
      savings: found, savingsTotal: sum(found),
      itcAtRisk: summary?.itcAtRisk ?? 0, itcUnclaimed: summary?.itcUnbooked ?? 0, gst: summary
    };
  }

  // ---------------------------------------------------------------- Supplier scorecard
  const WEIGHTS = { delivery: 0.35, quality: 0.25, billing: 0.25, compliance: 0.15 };
  const gradeFor = score => score === null ? 'New' : score >= 85 ? 'Reliable' : score >= 70 ? 'Watch' : 'Review terms';
  const advice = {
    Reliable: 'A good candidate for more volume or a longer rate contract.',
    Watch: 'Keep ordering, and raise the points below before the next order.',
    'Review terms': 'Ask for better terms or move part of the volume to another supplier.',
    New: 'Quotes only so far. A score appears after the first delivery or invoice.'
  };

  function scorecard(file, options = {}) {
    const profiles = attempt(() => globalThis.RelaySuppliers.build(file), new Map());
    const { assessed, byId } = base(file);
    const invoices = file.records.filter(record => record.type === 'invoice');
    const filed = new Map();
    for (const item of options.gst?.results ?? []) filed.set(item.record.id, item.status !== 'missing');
    // Spend is shown in rupees, so bills in another currency are left out of it.
    const rupees = record => core.currencyOf(record.fields) === 'INR' ? cents(record.fields.total) ?? 0 : 0;
    const spendTotal = invoices.reduce((total, record) => total + rupees(record), 0);
    const rows = [];
    for (const [key, profile] of profiles) {
      const reasons = [];
      const deliveries = profile.deliveries ?? [];
      const onTime = deliveries.filter(item => /on time/i.test(item.status)).length;
      const late = deliveries.filter(item => /late$/i.test(item.status) || /^past due/i.test(item.status)).length;
      const delivery = onTime + late ? Math.round(onTime / (onTime + late) * 100) : null;
      for (const item of deliveries.filter(row => /late$/i.test(row.status) || /^past due/i.test(row.status))) {
        reasons.push(`${item.order.fields.orderId} ${item.order.fields.sku}: ${item.status.toLowerCase()} (promised ${day(item.planned)})`);
      }
      const inspected = (profile.accepted ?? 0) + (profile.rejected ?? 0);
      const quality = inspected ? Math.round((profile.accepted ?? 0) / inspected * 1000) / 10 : null;
      if (profile.rejected) reasons.push(`${profile.rejected} of ${inspected} inspected units rejected`);
      const own = invoices.filter(record => core.supplierKey(record.fields.supplier) === key);
      const flagged = new Set();
      for (const issue of assessed.issues) {
        if (!BILLING.has(issue.kind) || issue.decision?.status === 'Dismissed') continue;
        for (const id of issue.ids) if (own.some(record => record.id === id)) flagged.add(id);
      }
      const billing = own.length ? Math.round((1 - flagged.size / own.length) * 100) : null;
      for (const id of flagged) reasons.push(`Invoice ${byId.get(id)?.label} has a billing finding`);
      let compliance = null;
      if (own.length) {
        const gstins = own.map(record => gst.validateGstin(record.fields.supplierGstin));
        const valid = gstins.filter(item => item.valid).length / own.length;
        gstins.forEach((item, index) => { if (!item.valid) reasons.push(`GSTIN on ${own[index].label}: ${item.reason}`); });
        const known = own.filter(record => filed.has(record.id));
        if (known.length) {
          const share = known.filter(record => filed.get(record.id)).length / known.length;
          known.filter(record => !filed.get(record.id)).forEach(record => reasons.push(`${record.label} is missing from GSTR-2B`));
          compliance = Math.round((valid * 0.6 + share * 0.4) * 100);
        } else compliance = Math.round(valid * 100);
      }
      const parts = { delivery, quality, billing, compliance };
      const weight = Object.entries(parts).filter(([, value]) => value !== null).reduce((total, [name]) => total + WEIGHTS[name], 0);
      const score = weight ? Math.round(Object.entries(parts).filter(([, value]) => value !== null).reduce((total, [name, value]) => total + WEIGHTS[name] * value, 0) / weight) : null;
      const spend = own.reduce((total, record) => total + rupees(record), 0);
      const grade = gradeFor(score);
      rows.push({ key, name: profile.name, score, grade, parts, reasons, advice: advice[grade], spend, share: spendTotal ? spend / spendTotal : 0,
        invoices: own.length, deliveries: deliveries.length, open: (profile.findings ?? []).length });
    }
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.spend - a.spend || a.name.localeCompare(b.name));
    const top = rows.filter(row => row.spend).sort((a, b) => b.share - a.share)[0];
    const concentration = top && top.share >= 0.5 && rows.filter(row => row.spend).length > 1 ? top : null;
    return { rows, spendTotal, concentration, weights: WEIGHTS };
  }

  // ---------------------------------------------------------------- Prices and margins
  function unitQuote(quote) {
    const unit = core.unitAmount(quote.fields.unitPrice), fees = cents(quote.fields.fees) ?? 0;
    return unit === null ? null : { unit, fees, currency: core.currencyOf(quote.fields) };
  }

  const costOf = (terms, quantity) => core.priceFor(terms.unit, Math.round(quantity * 1000)) + terms.fees;
  const priceKey = (sku, currency) => `${core.ref(sku)}|${currency}`;

  function prices(file) {
    const quotes = file.records.filter(record => record.type === 'quote');
    const orders = file.records.filter(record => record.type === 'order');
    const quotesByNumber = grouped(quotes, record => core.ref(record.fields.quoteId));
    const findQuote = (quoteId, supplier, sku) => (quotesByNumber.get(core.ref(quoteId)) ?? []).find(record => core.ref(record.fields.quoteId) === core.ref(quoteId) &&
      (!supplier || core.supplierKey(record.fields.supplier) === core.supplierKey(supplier)) && (!sku || !record.fields.sku || core.ref(record.fields.sku) === core.ref(sku)));
    const billed = [];
    for (const invoice of file.records.filter(record => record.type === 'invoice')) {
      for (const line of core.invoiceDetails(invoice).rows) {
        const f = line.fields;
        const quantity = core.quantity(f.quantity), subtotal = cents(f.subtotal), currency = core.currencyOf(f);
        if (!quantity || subtotal === null || !f.sku) continue;
        const quote = f.quoteId ? findQuote(f.quoteId, f.supplier, f.sku) : null;
        const terms = quote && unitQuote(quote);
        const quoted = terms && currency && terms.currency === currency ? costOf(terms, quantity) : null;
        billed.push({ invoice, orderId: f.orderId ?? '', sku: f.sku, supplier: f.supplier, quantity, billedAs: f.quantity, subtotal, perUnit: subtotal / quantity, quote, quoted,
          diff: quoted === null ? null : subtotal - quoted, pct: quoted ? (subtotal - quoted) / quoted * 100 : null, currency });
      }
    }
    const { assessed } = base(file);
    const blocked = new Set(assessed.issues.filter(issue => issue.kind === 'spec-quote' && issue.decision?.status !== 'Dismissed').flatMap(issue => issue.ids));
    const bySku = new Map();
    for (const quote of quotes) {
      const terms = unitQuote(quote);
      if (!terms || !quote.fields.sku) continue;
      // Prices in different currencies cannot be ranked against each other.
      const key = priceKey(quote.fields.sku, terms.currency);
      if (!bySku.has(key)) bySku.set(key, { sku: quote.fields.sku, quotes: [] });
      bySku.get(key).quotes.push({ quote, supplier: quote.fields.supplier, ...terms, available: core.quantity(quote.fields.available), date: quote.fields.date ?? '', blocked: blocked.has(quote.id) });
    }
    const spreads = [...bySku.values()].map(item => {
      const sorted = item.quotes.sort((a, b) => a.unit - b.unit);
      const lowest = sorted[0], high = sorted.at(-1);
      const low = sorted.find(row => !row.blocked) ?? lowest;
      return { ...item, quotes: sorted, low, lowest, high, spread: sorted.length > 1 && lowest.unit ? (high.unit - lowest.unit) / lowest.unit * 100 : 0 };
    }).sort((a, b) => b.spread - a.spread || a.sku.localeCompare(b.sku));
    const plans = new Map(savings(file).map(item => [item.order.id, item]));
    const lineKey = (orderId, sku) => `${core.ref(orderId)}|${core.ref(sku)}`;
    const billedByLine = grouped(billed, item => lineKey(item.orderId, item.sku));
    const margins = orders.map(order => {
      const quantity = core.quantity(order.fields.quantity), unit = core.unitAmount(order.fields.unitPrice), currency = core.currencyOf(order.fields);
      if (!quantity || unit === null || !currency) return null;
      const sell = core.priceFor(unit, Math.round(quantity * 1000));
      const lines = billedByLine.get(lineKey(order.fields.orderId, order.fields.sku)) ?? [];
      // A cost in another currency or another unit gives no margin.
      if (lines.some(item => item.currency !== currency) || core.mixedUnits(order.fields.quantity, ...lines.map(item => item.billedAs))) return null;
      let cost = null, basis = '', costQuantity = quantity;
      if (lines.length) {
        const units = lines.reduce((total, item) => total + item.quantity, 0);
        const value = lines.reduce((total, item) => total + item.subtotal, 0);
        costQuantity = Math.min(units, quantity);
        cost = Math.round(value / units * quantity);
        basis = `Billed price on ${[...new Set(lines.map(item => item.invoice.label))].join(', ')}`;
      } else if (plans.get(order.id)?.currency === currency) {
        cost = plans.get(order.id).best.cost.cents; basis = 'Best quote plan';
      } else {
        const options = (bySku.get(priceKey(order.fields.sku, currency))?.quotes ?? []).filter(item => item.quote.fields.orderId ? core.ref(item.quote.fields.orderId) === core.ref(order.fields.orderId) : true);
        const usable = options.filter(item => item.available === null || item.available >= quantity);
        const pick = (usable.length ? usable : options).map(item => ({ item, total: costOf(item, quantity) })).sort((a, b) => a.total - b.total)[0];
        if (pick) { cost = pick.total; basis = `Quote ${pick.item.quote.label} (${pick.item.supplier})`; }
      }
      if (cost === null) return null;
      const margin = sell - cost;
      return { order, quantity, sell, cost, basis, costQuantity, margin, pct: sell ? margin / sell * 100 : null, currency };
    }).filter(Boolean).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
    return { billed: billed.sort((a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity)), spreads, margins };
  }

  // ---------------------------------------------------------------- Supplier follow-ups (English and Hindi)
  const fmt = (value, currency = 'INR') => value === null || value === undefined ? 'Unavailable' : !currency ? core.money(value, currency)
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: value % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(value / 100);
  const day = value => {
    const match = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return String(value ?? '');
    return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  };
  const tidyField = value => String(value ?? '').trim().toLowerCase();
  const templates = {
    'receipt-billing-gap': v => ({
      subject: `Invoice ${v.inv}: billed units above received`,
      en: `Hello ${v.supplier} team, invoice ${v.inv} for order ${v.po} bills ${v.billed} units of ${v.sku}, but we have received and accepted ${v.accepted}. Please send a credit note for the ${v.gap} extra unit${v.gap === 1 ? '' : 's'} (${v.amount}) or tell us when the balance will be delivered.`,
      hi: `नमस्ते ${v.supplier} टीम, ऑर्डर ${v.po} के इनवॉइस ${v.inv} में ${v.sku} की ${v.billed} यूनिट का बिल है, लेकिन हमें ${v.accepted} यूनिट ही मिली हैं। कृपया बची ${v.gap} यूनिट (${v.amount}) का क्रेडिट नोट भेजें, या बताएं कि बाकी माल कब पहुंचेगा।` }),
    'quote-variance': v => ({
      subject: `Invoice ${v.inv}: price above quote ${v.quote}`,
      en: `Hello ${v.supplier} team, invoice ${v.inv} comes to ${v.billed} before tax, while quote ${v.quote} for the same quantity comes to ${v.quoted}. That is ${v.amount} above the agreed price. Please confirm the reason or send a revised invoice.`,
      hi: `नमस्ते ${v.supplier} टीम, इनवॉइस ${v.inv} की रकम टैक्स से पहले ${v.billed} है, जबकि इसी मात्रा के लिए कोटेशन ${v.quote} में ${v.quoted} तय हुआ था। यह तय कीमत से ${v.amount} ज़्यादा है। कृपया कारण बताएं या संशोधित इनवॉइस भेजें।` }),
    'receipt-rejected': v => ({
      subject: `Order ${v.po}: rejected units on ${v.receipt}`,
      en: `Hello ${v.supplier} team, on delivery ${v.receipt} for order ${v.po} we rejected ${v.rejected} of ${v.total} units of ${v.sku} at inspection. Please arrange a replacement or a credit note, and share the dispatch date.`,
      hi: `नमस्ते ${v.supplier} टीम, ऑर्डर ${v.po} की डिलीवरी ${v.receipt} में ${v.sku} की ${v.total} में से ${v.rejected} यूनिट जांच में रिजेक्ट हुई हैं। कृपया बदले में माल या क्रेडिट नोट भेजें, और डिस्पैच की तारीख बताएं।` }),
    availability: v => ({
      subject: `Quote ${v.quote}: remaining quantity for ${v.po}`,
      en: `Hello ${v.supplier} team, thank you for quote ${v.quote}. We need ${v.need} units of ${v.sku} for order ${v.po}, and the quote covers ${v.available}. Can you supply the remaining ${v.short === 1 ? 'unit' : `${v.short} units`}, and by what date?`,
      hi: `नमस्ते ${v.supplier} टीम, कोटेशन ${v.quote} के लिए धन्यवाद। ऑर्डर ${v.po} के लिए हमें ${v.sku} की ${v.need} यूनिट चाहिए, और कोटेशन में ${v.available} यूनिट हैं। क्या आप बाकी ${v.short} यूनिट भी दे पाएंगे, और किस तारीख तक?` }),
    'spec-quote': v => ({
      subject: `Quote ${v.quote}: specification for ${v.sku}`,
      en: `Hello ${v.supplier} team, quote ${v.quote} lists ${v.field} ${v.quoted} for ${v.sku}, but our approved specification is ${v.approved}. Please confirm whether you can supply the approved version, and at what price.`,
      hi: `नमस्ते ${v.supplier} टीम, कोटेशन ${v.quote} में ${v.sku} का ${v.field} ${v.quoted} लिखा है, जबकि हमारी मंज़ूर स्पेसिफिकेशन ${v.approved} है। कृपया बताएं कि क्या आप मंज़ूर वर्ज़न दे सकते हैं, और किस कीमत पर।` }),
    delivery: v => ({
      subject: `Order ${v.po}: delivery by ${v.due}`,
      en: `Hello ${v.supplier} team, quote ${v.quote} gives a lead time of ${v.lead} days, but we need order ${v.po} by ${v.due}. Can you deliver by ${v.due}? Please confirm before we place the order.`,
      hi: `नमस्ते ${v.supplier} टीम, कोटेशन ${v.quote} में डिलीवरी का समय ${v.lead} दिन है, पर हमें ऑर्डर ${v.po} का माल ${v.due} तक चाहिए। क्या आप ${v.due} तक डिलीवरी कर पाएंगे? ऑर्डर देने से पहले कृपया पुष्टि करें।` }),
    'past-due': v => ({
      subject: `Order ${v.po}: delivery pending`,
      en: `Hello ${v.supplier} team, order ${v.po} (${v.sku}) was promised for ${v.promised} and has not reached us yet. Please share the dispatch date and tracking details today.`,
      hi: `नमस्ते ${v.supplier} टीम, ऑर्डर ${v.po} (${v.sku}) की डिलीवरी ${v.promised} तक होनी थी, लेकिन माल अभी तक नहीं मिला है। कृपया आज ही डिस्पैच की तारीख और ट्रैकिंग की जानकारी भेजें।` }),
    'late-delivery': v => ({
      subject: `Order ${v.po}: delivery dates on future orders`,
      en: `Hello ${v.supplier} team, order ${v.po} (${v.sku}) was promised for ${v.promised} and reached us on ${v.actual}. For the next orders, please quote dates you can hold so we can give our customers firm dates.`,
      hi: `नमस्ते ${v.supplier} टीम, ऑर्डर ${v.po} (${v.sku}) की डिलीवरी ${v.promised} तक होनी थी, पर माल ${v.actual} को मिला। अगले ऑर्डर से कृपया वही तारीख बताएं जिस पर डिलीवरी पक्की हो, ताकि हम अपने ग्राहकों को सही समय दे सकें।` }),
    'gst-missing': v => ({
      subject: `Invoice ${v.inv} missing from GSTR-2B`,
      en: `Hello ${v.supplier} team, invoice ${v.inv} dated ${v.date} (GST ${v.amount}) does not appear in our GSTR-2B. Please check that it is filed in your GSTR-1 against our GSTIN ${v.buyer}, so we can claim the input tax credit.`,
      hi: `नमस्ते ${v.supplier} टीम, ${v.date} का इनवॉइस ${v.inv} (GST ${v.amount}) हमारे GSTR-2B में नहीं दिख रहा है। कृपया जांच लें कि यह आपके GSTR-1 में हमारे GSTIN ${v.buyer} पर फाइल हुआ है, ताकि हम इनपुट टैक्स क्रेडिट ले सकें।` }),
    'gstin-invalid': v => ({
      subject: `Invoice ${v.inv}: GSTIN check`,
      en: `Hello ${v.supplier} team, the GSTIN printed on invoice ${v.inv} (${v.gstin}) does not pass the GST check digit test${v.filed ? `, and your GST filing shows ${v.filed}` : ''}. Please confirm your correct GSTIN and send a corrected invoice.`,
      hi: `नमस्ते ${v.supplier} टीम, इनवॉइस ${v.inv} पर लिखा GSTIN (${v.gstin}) GST जांच में सही नहीं निकला${v.filed ? `, और आपकी GST फाइलिंग में ${v.filed} दिख रहा है` : ''}। कृपया अपना सही GSTIN बताएं और सुधरा हुआ इनवॉइस भेजें।` }),
    'gst-amount': v => ({
      subject: `Invoice ${v.inv}: GST amount differs from filing`,
      en: `Hello ${v.supplier} team, for invoice ${v.inv} your GST filing shows ${v.portal}, but the invoice copy we received shows ${v.books}. Please send the correct invoice copy so both records match.`,
      hi: `नमस्ते ${v.supplier} टीम, इनवॉइस ${v.inv} के लिए आपकी GST फाइलिंग में ${v.portal} है, लेकिन हमें मिले इनवॉइस में ${v.books} है। कृपया सही इनवॉइस की कॉपी भेजें, ताकि दोनों रिकॉर्ड मेल खा सकें।` })
  };
  const closing = { en: 'Thank you.', hi: 'धन्यवाद।' };

  function compose(kind, values, sender = '') {
    const draft = templates[kind](values);
    const sign = lang => `${draft[lang]}\n${closing[lang]}${sender ? `\n${sender}` : ''}`;
    return { subject: draft.subject, en: sign('en'), hi: sign('hi') };
  }

  function followUps(file, options = {}) {
    const { assessed, byId } = base(file);
    const sender = String(options.sender ?? '').trim();
    const out = [];
    const ofType = (issue, type) => issue.ids.map(id => byId.get(id)).filter(record => record?.type === type);
    const needs = { 'receipt-billing-gap': ['inv', 'po', 'sku', 'billed', 'accepted', 'amount'], 'quote-variance': ['inv', 'quote', 'billed', 'quoted', 'amount'],
      'receipt-rejected': ['receipt', 'po', 'sku', 'rejected', 'total'], availability: ['quote', 'po', 'sku', 'need', 'available'],
      'spec-quote': ['quote', 'sku', 'field', 'approved', 'quoted'], delivery: ['quote', 'po', 'lead', 'due'] };
    for (const issue of assessed.issues) {
      if (INTERNAL.has(issue.kind) || !templates[issue.kind] || !needs[issue.kind] || !issue.supplier || issue.decision?.status === 'Dismissed') continue;
      const invoice = ofType(issue, 'invoice')[0], order = ofType(issue, 'order')[0], quote = ofType(issue, 'quote')[0], receipt = ofType(issue, 'receipt')[0];
      const values = { supplier: issue.supplier, inv: invoice?.label ?? '', po: order?.fields.orderId ?? invoice?.fields.orderId ?? quote?.fields.orderId ?? receipt?.fields.orderId ?? '',
        sku: order?.fields.sku ?? quote?.fields.sku ?? receipt?.fields.sku ?? invoice?.fields.sku ?? '', quote: quote?.label ?? '',
        amount: issue.exposure ? fmt(issue.exposure.cents, issue.exposure.currency) : '' };
      if (issue.kind === 'receipt-billing-gap') {
        const invoices = ofType(issue, 'invoice'), receipts = ofType(issue, 'receipt');
        const total = (list, field) => {
          let sum = 0;
          for (const record of list) { const value = core.quantity(record.fields[field]); if (value === null) return null; sum += value; }
          return list.length ? Math.round(sum * 1000) / 1000 : null;
        };
        const billed = total(invoices, 'quantity'), accepted = total(receipts, 'accepted');
        if (billed !== null && accepted !== null) Object.assign(values, { inv: invoices.map(item => item.label).join(', ') || values.inv, billed, accepted, gap: Math.round((billed - accepted) * 1000) / 1000 });
      } else if (issue.kind === 'quote-variance') {
        const terms = quote && unitQuote(quote), quantity = core.quantity(invoice?.fields.quantity), subtotal = cents(invoice?.fields.subtotal), currency = invoice && core.currencyOf(invoice.fields);
        if (terms && quantity && subtotal !== null && currency && terms.currency === currency) Object.assign(values, { billed: fmt(subtotal, currency), quoted: fmt(costOf(terms, quantity), currency) });
      } else if (issue.kind === 'receipt-rejected') {
        const accepted = core.quantity(receipt?.fields.accepted) ?? 0, rejected = core.quantity(receipt?.fields.rejected);
        if (rejected) Object.assign(values, { receipt: receipt.label, rejected, total: Math.round((accepted + rejected) * 1000) / 1000, po: receipt.fields.orderId ?? values.po, sku: receipt.fields.sku ?? values.sku });
      } else if (issue.kind === 'availability') {
        const need = core.quantity(order?.fields.quantity), available = core.quantity(quote?.fields.available);
        if (need && available !== null) Object.assign(values, { need, available, short: Math.round((need - available) * 1000) / 1000 });
      } else if (issue.kind === 'spec-quote') {
        const match = issue.evidence.map(line => line.match(/^(.+?) on (.+?): approved “(.+?)”, record says “(.+?)”/)).find(Boolean);
        if (match) Object.assign(values, { field: tidyField(match[1]), sku: match[2], approved: match[3], quoted: match[4] });
      } else if (issue.kind === 'delivery') {
        const lead = core.integer(quote?.fields.leadDays);
        if (lead && order?.fields.due) Object.assign(values, { lead, due: day(order.fields.due) });
      }
      if (needs[issue.kind].some(key => values[key] === undefined || values[key] === null || values[key] === '')) continue;
      out.push({ id: `issue|${issue.id}`, kind: issue.kind, supplier: issue.supplier, title: issue.title, refs: [values.inv, values.po, values.quote].filter(Boolean),
        amount: BILLING.has(issue.kind) ? issue.exposure ?? null : null, ...compose(issue.kind, values, sender) });
    }
    const profiles = attempt(() => globalThis.RelaySuppliers.build(file), new Map());
    for (const profile of profiles.values()) {
      for (const item of profile.deliveries ?? []) {
        const kind = /^past due/i.test(item.status) ? 'past-due' : /late$/i.test(item.status) ? 'late-delivery' : null;
        if (!kind) continue;
        const values = { supplier: profile.name, po: item.order.fields.orderId, sku: item.order.fields.sku, promised: day(item.planned), actual: day(item.actual ?? '') };
        out.push({ id: `delivery|${item.order.id}|${kind}`, kind, supplier: profile.name, title: kind === 'past-due' ? 'Delivery past the promised date' : 'Delivered after the promised date',
          refs: [values.po], amount: null, ...compose(kind, values, sender) });
      }
    }
    for (const item of options.gst?.results ?? []) {
      const f = item.record.fields;
      const supplier = f.supplier;
      if (item.status === 'missing' && item.booksTax > 0) {
        out.push({ id: `gst-missing|${item.record.id}`, kind: 'gst-missing', supplier, title: 'Invoice missing from GSTR-2B', refs: [item.record.label],
          amount: { cents: item.booksTax, currency: 'INR', label: 'Input tax credit at risk' },
          ...compose('gst-missing', { supplier, inv: item.record.label, date: f.date ? day(f.date) : 'the invoice date', amount: fmt(item.booksTax), buyer: options.buyerGstin || 'on the invoice' }, sender) });
      }
      if (f.supplierGstin && !item.check.supplier.valid) {
        out.push({ id: `gstin|${item.record.id}`, kind: 'gstin-invalid', supplier, title: 'Supplier GSTIN fails the check digit', refs: [item.record.label], amount: null,
          ...compose('gstin-invalid', { supplier, inv: item.record.label, gstin: gst.normalizeGstin(f.supplierGstin), filed: item.row && item.row.gstin !== gst.normalizeGstin(f.supplierGstin) ? item.row.gstin : '' }, sender) });
      }
      if (item.status === 'mismatch' && item.row && Math.abs(item.portalTax - item.booksTax) > 100) {
        out.push({ id: `gst-amount|${item.record.id}`, kind: 'gst-amount', supplier, title: 'GST differs between invoice and filing', refs: [item.record.label],
          amount: { cents: Math.abs(item.portalTax - item.booksTax), currency: 'INR', label: 'GST difference' },
          ...compose('gst-amount', { supplier, inv: item.record.label, portal: `GST of ${fmt(item.portalTax)}`, books: `GST of ${fmt(item.booksTax)}` }, sender) });
      }
    }
    return out;
  }

  const whatsapp = text => `https://wa.me/?text=${encodeURIComponent(text)}`;
  const email = (subject, text) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  globalThis.ClarionInsights = Object.freeze({ fmt, day, findings, savings, money, scorecard, prices, followUps, compose, templates, whatsapp, email, gradeFor, WEIGHTS });
})();

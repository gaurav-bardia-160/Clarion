'use strict';

const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'memory', 'sourcing', 'firewall', 'actions', 'handover', 'commitments', 'suppliers', 'attention', 'gst', 'einvoice', 'insights', 'tally', 'ask']) {
  require(`../dist/${name}.js`);
}
const { RelayImpact: core, RelayMemory: memory, RelayFirewall: firewall, ClarionGst: gst, ClarionEInvoice: einvoice, ClarionInsights: insights,
  ClarionTally: tally, ClarionAsk: ask } = globalThis;
const source = memory.example({ team: true });
const invoice = label => source.records.find(record => record.type === 'invoice' && record.label === label);
const profile = { gstin: '27AAECS4821F1ZH', businessName: 'Example Trading Co.' };

// GSTIN check digit, state codes and formatting errors.
assert.equal(gst.validateGstin('27AAPFU0939F1ZV').valid, true);
assert.equal(gst.validateGstin(' 27aapfu0939f1zv ').value, '27AAPFU0939F1ZV');
assert.match(gst.validateGstin('27AAPFU0939F1ZX').reason, /check digit should be V/);
assert.match(gst.validateGstin('00AAPFU0939F1ZV').reason, /State code 00/);
assert.match(gst.validateGstin('27AAPFU0939F1Z').reason, /15 characters/);
assert.equal(gst.validateGstin('').valid, false);

// Rate slabs follow the invoice date: 12% is valid before 22 September 2025 and not after it.
const at = (date, tax) => gst.invoiceChecks(core.makeRecord('invoice', { invoiceId: 'T-1', supplier: 'Test', supplierGstin: '27AAFCI7403K1ZF', subtotal: '1000', tax, total: String(1000 + Number(tax)), date }), profile)
  .checks.find(check => check.name === 'GST rate').state;
assert.equal(at('2025-08-01', '120'), 'ok');
assert.equal(at('2026-01-10', '120'), 'warn');
assert.equal(at('2026-01-10', '180'), 'ok');
assert.equal(at('2026-01-10', '400'), 'ok');

// Example invoices: inter-state IGST, a zero-GST bill from a registered supplier, and a mistyped GSTIN.
const pc = gst.invoiceChecks(invoice('PC-994'), profile);
assert.equal(pc.supply, 'inter');
assert.equal(pc.ok, true);
assert.equal(pc.itc, 185400);
assert.equal(gst.invoiceChecks(invoice('IND-831'), profile).checks.find(check => check.name === 'GST rate').state, 'warn');
assert.equal(gst.invoiceChecks(invoice('LAT-104'), profile).supplier.valid, false);
const wrongSplit = gst.invoiceChecks(core.makeRecord('invoice', { invoiceId: 'T-2', supplier: 'Test', supplierGstin: '27AAFCI7403K1ZF', subtotal: '1000', igst: '180', total: '1180', date: '2026-12-01' }), profile);
assert.equal(wrongSplit.checks.find(check => check.name === 'Tax type').state, 'warn');

// GSTR-2B: portal JSON and CSV both parse, and reconciliation finds each case once.
const parsed = gst.parse2b(JSON.stringify(gst.sample2b('2026-12-12')));
assert.equal(parsed.rows.length, 3);
assert.equal(parsed.period, '122026');
assert.equal(parsed.rows.find(row => row.invoiceNo === 'LAT-104').igst, 39690);
const csv = gst.parse2b('GSTIN of supplier,Trade/Legal name,Invoice number,Invoice date,Invoice value,Taxable value,Integrated Tax,Central Tax,State/UT Tax\n"24AAKCP5531R1ZU","Peak Components","PC-994","12-12-2026","12,154.00","10,300","1,854","0","0"');
assert.deepEqual([csv.rows[0].taxable, csv.rows[0].igst, csv.rows[0].date], [1030000, 185400, '2026-12-12']);
assert.match(gst.parse2b('just text').errors[0], /header row/);
const rec = gst.reconcile(source.records, gst.parse2b(JSON.stringify(gst.sample2b())).rows, profile);
assert.deepEqual(Object.fromEntries(rec.results.map(item => [item.record.label, item.status])), { 'PC-994': 'missing', 'IND-831': 'matched', 'LAT-104': 'mismatch' });
assert.deepEqual(rec.extra.map(item => item.row.invoiceNo), ['CS-5521']);
assert.equal(rec.summary.itcAtRisk, 185400);
assert.equal(rec.summary.itcUnbooked, 39690 + 72000);

// E-invoice QR: the embedded sample decodes and links to the supplier by GSTIN; other codes are refused.
const decoded = einvoice.decode(einvoice.SAMPLE);
const read = einvoice.inspect(decoded, source.records, profile);
assert.equal(read.fields.invoiceId, 'IND-845');
assert.equal(read.fields.date, '2026-12-12');
assert.equal(read.supplier, 'Indigo Moulding');
assert.equal(read.comparison, null);
assert(read.checks.every(check => check.state !== 'warn'));
assert.equal(read.checks.find(check => /IRN/.test(check.text)).state, 'info');
assert.equal(read.verified, false);
assert.deepEqual(read.blockers, []);
assert.throws(() => einvoice.decode('https://example.com'), /not a GST e-invoice/);
const known = einvoice.inspect(decoded, [...source.records, core.makeRecord('invoice', { invoiceId: 'IND-845', supplier: 'Indigo Moulding', total: '700' })], profile);
assert.match(known.comparison.differences[0], /Total ₹700/);

// Money: specification findings on one order are counted once, possible findings are kept apart,
// and holding an invoice moves its findings to protected.
const money = insights.money(source, { gst: rec });
assert.equal(money.caught, 2040000 + 1215400 + 62000);
assert.equal(money.possible, 69700);
assert.equal(money.protected, 0);
assert.equal(money.savingsTotal, 56000);
const pcInvoice = invoice('PC-994');
const report = firewall.evaluate(source, pcInvoice.id);
const held = firewall.reviewInvoice(source, pcInvoice.id, { signature: report.signature, status: 'Held', author: 'Mira Shah', note: 'Payment queue shows a second transfer.' });
const after = insights.money(held, { gst: rec });
assert.equal(after.protected, 1215400 + 69700);
assert.equal(after.atRisk, money.atRisk - 1215400);

// Supplier scorecard: weights renormalise when parts are missing, and concentration is flagged.
const card = insights.scorecard(source, { gst: rec });
const row = key => card.rows.find(item => item.key === key);
assert.equal(row('indigomoulding').score, 75);
assert.equal(row('indigomoulding').grade, 'Watch');
assert.equal(row('latticecomponents').grade, 'Review terms');
assert.equal(row('peakcomponents').score, 23);
assert.equal(row('masonindustrial').grade, 'New');
assert.equal(card.concentration.name, 'Peak Components');

// Prices and margins.
const prices = insights.prices(source);
assert.equal(prices.billed.find(item => item.invoice.label === 'PC-994').diff, 69700);
const rail = prices.spreads.find(item => item.sku === 'RAIL-24');
assert.equal(rail.lowest.supplier, 'Peak Components');
assert.equal(rail.low.supplier, 'Coastline Supply');
assert.equal(prices.margins[0].order.label, 'PO-9751');
assert.equal(Math.round(prices.margins[0].pct), 31);

// Supplier messages in English and Hindi carry the facts from the records.
const drafts = insights.followUps(source, { gst: rec, buyerGstin: profile.gstin, sender: profile.businessName });
const gap = drafts.find(item => item.kind === 'receipt-billing-gap');
assert.match(gap.en, /bills 10 units of CAP-50, but we have received and accepted 8/);
assert.match(gap.hi, /CAP-50 की 10 यूनिट/);
assert(gap.en.endsWith('Thank you.\nExample Trading Co.'));
assert(drafts.some(item => item.kind === 'gst-missing' && item.en.includes('27AAECS4821F1ZH')));
assert(drafts.some(item => item.kind === 'past-due' && item.supplier === 'Lattice Components'));
assert(!drafts.some(item => item.kind === 'spec-packaging' || item.kind === 'pending-excess'));
assert.match(insights.whatsapp('a b&c'), /^https:\/\/wa\.me\/\?text=a%20b%26c$/);

// Tally: vouchers balance, follow the supply type, escape names and refuse totals that do not add up.
const lines = tally.voucherLines(invoice('PC-994'), tally.DEFAULT_LEDGERS, profile).lines;
assert.equal(lines.reduce((sum, line) => sum + line.amount, 0), 0);
assert.deepEqual(lines.map(line => line.ledger), ['Peak Components', 'Purchase Accounts', 'Input IGST']);
const local = core.makeRecord('invoice', { invoiceId: 'R&D-1', supplier: 'A & B <Traders>', supplierGstin: '27AAFCI7403K1ZF', subtotal: '1000', tax: '180.01', total: '1180', date: '2026-12-01' });
const split = tally.voucherLines(local, tally.DEFAULT_LEDGERS, profile).lines;
assert.deepEqual(split.map(line => [line.ledger, line.amount]), [['A & B <Traders>', 118000], ['Purchase Accounts', -100000], ['Input CGST', -9000], ['Input SGST', -9001], ['Round Off', 1]]);
const exported = tally.exportXml([local, invoice('PC-994')], { ...tally.DEFAULT_LEDGERS, company: 'Example & Co' }, profile);
assert.equal(exported.exported.length, 2);
assert(exported.text.includes('<PARTYLEDGERNAME>A &amp; B &lt;Traders&gt;</PARTYLEDGERNAME>'));
assert(exported.text.includes('<SVCURRENTCOMPANY>Example &amp; Co</SVCURRENTCOMPANY>'));
assert.equal((exported.text.match(/<VOUCHER /g) ?? []).length, 2);
const broken = core.makeRecord('invoice', { invoiceId: 'B-1', supplier: 'Test', supplierGstin: '27AAFCI7403K1ZF', subtotal: '1000', tax: '180', total: '1500', date: '2026-12-01' });
assert.match(tally.voucherLines(broken, tally.DEFAULT_LEDGERS, profile).problems[0], /not the total/);
const totalOnly = core.makeRecord('invoice', { invoiceId: 'Q-1', supplier: 'Test', total: '731.60', date: '2026-12-01' });
assert.match(tally.voucherLines(totalOnly, tally.DEFAULT_LEDGERS, profile).problems[0], /taxable value and GST/);
assert.equal(tally.register([invoice('PC-994')], profile)[1][8], 1854);

// Ask Clarion answers from records, in English and Hinglish, and admits what it cannot answer.
const context = { gst: rec, profile };
assert.equal(ask.answer('How much money is at risk?', source, context).intent, 'money');
assert.equal(ask.answer('kitna paisa risk mein hai', source, context).intent, 'money');
assert.equal(ask.answer('which deliveries are late', source, context).rows.length, 2);
assert.match(ask.answer('cheapest quote for kit-31', source, context).title, /Mason Industrial/);
assert.match(ask.answer('RAIL-24 price', source, context).title, /Coastline Supply has the lowest compliant quote/);
assert.equal(ask.answer('Draft a reminder to Lattice Components', source, context).supplier, 'latticecomponents');
assert.match(ask.answer('How much GST credit is at risk?', source, context).title, /₹1,854/);
assert.equal(ask.answer('what is the weather', source, context).intent, 'unknown');
assert.equal(ask.answer('', source, context), null);

console.log('Passed GSTIN check digits, date-aware GST slabs, GSTR-2B parsing and matching, e-invoice QR reading, money protected, supplier scores, prices and margins, bilingual supplier messages, Tally vouchers and Ask Clarion answers.');

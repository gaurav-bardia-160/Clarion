'use strict';

// One check for each bug found in the 25 December 2026 bug and security review.
const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'bill-layout', 'intake', 'memory', 'sourcing', 'firewall', 'actions', 'handover', 'commitments', 'suppliers', 'attention', 'gst', 'insights', 'tally', 'features', 'ask', 'account']) {
  require(`../dist/${name}.js`);
}
const { RelayEngine: engine, RelayImpact: core, RelayMemory: memory, RelayFirewall: firewall, RelaySuppliers: suppliers, RelaySourcing: sourcing,
  ClarionGst: gst, ClarionTally: tally, ClarionInsights: insights, ClarionAsk: ask, ClarionAccount: account } = globalThis;
const make = (kind, fields) => core.makeRecord(kind, fields, 'Test');
const save = (...records) => memory.save(memory.blank(), records);

// State codes 01 to 09 have a leading zero. Their names were missing from the GST message and the Tally register.
const gstin = start => start + gst.checkDigit(start);
const delhi = make('invoice', { invoiceId: 'D-1', supplier: 'Delhi Co', supplierGstin: gstin('07AAFCI7403K1Z'), buyerGstin: gstin('07AAECS4821F1Z'),
  date: '2026-12-01', subtotal: '1000', igst: '180', tax: '180', total: '1180' });
assert.match(gst.invoiceChecks(delhi, {}).checks.find(item => item.name === 'Tax type').detail, /both in Delhi,/);
assert.match(JSON.stringify(tally.register([delhi], {})), /07 Delhi/);

// Amounts typed with commas and without quotes were split into two cells and read as other numbers.
const ledger = row => engine.run('duplicate', ['Supplier: Acme\nInvoice number: INV-1001\nInvoice date: 01/12/2026\nTotal: 29500', row]).data.rows[0];
assert.deepEqual(ledger('Acme,INV-1001,01/12/2026,₹29,500,Paid').slice(2, 4), ['₹29,500', 'Paid']);
assert.deepEqual(ledger('Acme,INV-1001,01/12/2026,1,29,500.00,Paid').slice(2, 4), ['₹1,29,500', 'Paid']);
assert.deepEqual(ledger('Acme,INV-1001,01/12/2026,29500,Paid').slice(2, 4), ['₹29,500', 'Paid']);
const quotes = text => engine.run('quotes', ['100', '10', text]);
const compared = quotes('Voltline,120,₹1,325,900,4\nAcme,200,14,100,5');
assert.deepEqual(compared.data.rows.map(row => row[0]), ['Acme']);
assert.match(compared.findings.map(item => item.title).join(), /could not be read/);
assert.match(quotes('Voltline,120,₹1,325,900,4').summary, /inside double quotes/);
assert.equal(quotes('Voltline,120,"₹1,325",900,4').data.rows.length, 1);
assert.equal(quotes('Voltline,120,13,900,4,Good terms').data.rows.length, 1);

// Goods counted as “1,000”, “100 kg” or “2.5” were reported as never delivered, and left out of prices, margins and plans.
const line = { orderId: 'PO-1', sku: 'W-1', supplier: 'Kilo Co', currency: 'INR' };
const delivered = units => {
  const file = save(make('order', { ...line, quantity: units, unitPrice: '20', due: '2026-12-20' }),
    make('quote', { ...line, quoteId: 'Q-1', unitPrice: '10', fees: '0', available: '5000', date: '2026-12-01', promisedDelivery: '2026-12-10', leadDays: '3' }),
    make('receipt', { ...line, receiptId: 'G-1', accepted: units, date: '2026-12-09' }),
    make('invoice', { ...line, invoiceId: 'I-1', quoteId: 'Q-1', quantity: units, subtotal: '20', tax: '0', total: '20', date: '2026-12-09' }));
  const quote = file.records.find(record => record.type === 'quote');
  return firewall.approveQuote(file, quote.id, { revision: quote.revision, author: 'Buyer', note: 'Agreed.' });
};
for (const [units, count] of [['8', 8], ['1,000', 1000], ['100 kg', 100], ['2.5', 2.5], ['8 pcs', 8]]) {
  const file = delivered(units), [profile] = suppliers.build(file).values(), prices = insights.prices(file);
  assert.equal(profile.accepted, count, units);
  assert.deepEqual(profile.deliveries.map(item => item.status), ['First acceptance on time'], units);
  assert.deepEqual([prices.billed.length, prices.margins.length], [1, 1], units);
}
const plan = (needed, available) => sourcing.solve(make('order', { ...line, quantity: needed, due: '2026-12-30' }),
  [make('quote', { ...line, quoteId: 'Q-1', unitPrice: '10', fees: '0', available, date: '2026-12-01', leadDays: '3' })], null, { start: '2026-12-10' });
assert.equal(plan('1,000', '1,200 pcs').best.allocations[0].units, 1000);
assert.equal(plan('10', '5 boxes').best, null, 'boxes are not pieces');
assert.equal(plan('2.5', '10').best, null);

// Dollar bills were shown in rupees, also in the message to the supplier, and dollar and rupee prices were ranked together.
const dollars = { orderId: 'PO-2', sku: 'A-1', supplier: 'US Parts', currency: 'USD' };
const mixed = save(make('order', { ...dollars, quantity: '10', unitPrice: '100', due: '2027-01-01' }),
  make('quote', { ...dollars, quoteId: 'Q-1', unitPrice: '50', fees: '0', available: '20', date: '2026-12-01' }),
  make('quote', { ...dollars, supplier: 'IN Parts', currency: 'INR', quoteId: 'Q-2', unitPrice: '4000', fees: '0', available: '20', date: '2026-12-01' }),
  make('invoice', { ...dollars, invoiceId: 'I-1', quoteId: 'Q-1', quantity: '10', subtotal: '600', tax: '0', total: '600', date: '2026-12-02' }));
const [draft] = insights.followUps(mixed, {}).filter(item => item.kind === 'quote-variance');
assert.match(draft.en, /\$600 before tax.*\$500/);
assert.doesNotMatch(draft.en + draft.hi, /₹/);
assert.deepEqual(insights.prices(mixed).spreads.map(item => item.spread), [0, 0]);
assert.equal(insights.scorecard(mixed).spendTotal, 0, 'dollars are not added to rupee spend');
assert.match(ask.answer('Which orders have the lowest margin?', mixed).text, /\$1,000 against a cost of \$600/);

// Security: plan decisions, handovers, promises and guides carry the name of the person who is signed in, and staff cannot approve plans.
for (const form of ['plan-review', 'handover-save', 'handover-ack', 'commitment-save', 'commitment-update', 'guide-save']) assert(account.NAMED.includes(form), form);
assert(account.APPROVE.includes('plan-review'));
console.log('Passed: every bug from the 25 December bug and security review.');

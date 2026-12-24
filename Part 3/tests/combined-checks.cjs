'use strict';
// Checks added when the handover fixes were combined with the original source.
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const dist = join(__dirname, '..', 'dist');
for (const name of ['engine', 'case', 'impact', 'intake', 'gst', 'insights']) if (existsSync(join(dist, `${name}.js`))) require(join(dist, `${name}.js`));
const core = globalThis.RelayImpact, intake = globalThis.RelayIntake, insights = globalThis.ClarionInsights;
const features = [join(dist, 'features.js'), join(__dirname, '..', 'features.js')].find(existsSync);
const make = (type, fields) => core.makeRecord(type, { orderId: 'PO-1', sku: 'X-1', currency: 'INR', date: '2026-12-20', ...fields });
const order = quantity => make('order', { quantity, unitPrice: '400' });
const bill = (quantity, more) => make('invoice', { invoiceId: 'B-1', supplier: 'Acme', quantity, subtotal: '3100', tax: '0', total: '3100', ...more });
const receipt = accepted => make('receipt', { receiptId: 'G-1', supplier: 'Acme', accepted });
const kinds = records => core.assess(records).issues.map(issue => issue.kind);

// Quantities in different units ask for a check. They never produce a rupee claim.
assert.deepEqual(kinds([order('1000 g'), bill('1000 g'), receipt('1 kg')]), ['receipt-data']);
assert.deepEqual(kinds([order('1 kg'), bill('1 kg'), receipt('1000 g')]), ['receipt-data']);
assert.deepEqual(kinds([order('24'), bill('2 boxes'), receipt('24')]), ['receipt-data']);
assert.ok(!kinds([order('1 kg'), bill('1000 g')]).includes('excess-billed'));
assert.deepEqual(kinds([order('12.5 kg'), bill('12.5 kgs'), receipt('12.5')]), []);
assert.ok(kinds([order('12.5 kg'), bill('12.5 kg'), receipt('10 kg')]).includes('receipt-billing-gap'));
assert.ok(kinds([order('10'), bill('10 pcs'), receipt('8 units')]).includes('receipt-billing-gap'));

// Sentences: totals are money, tax is never guessed, and spaced references stay whole.
const read = text => intake.inspect({ name: 'message.txt', text }, 'invoice').candidates[0].record.fields;
assert.equal(read('Invoice INV-9 from Acme Tools for 50 units at Rs 10 each. Total 50 units. Amount due Rs 590.').total, '590');
assert.equal(read('Invoice INV-11 from Acme. Subtotal Rs 1000. Freight Rs 100. Total Rs 1280.').tax, undefined);
assert.equal(read('Invoice INV-10 from Acme for 5 kg. Subtotal 1000. GST 18.5% extra. Total 1185.').tax, '185');
assert.equal(read('Invoice INV-10 from Acme for 5 kg. Subtotal 1000. Total 1185.').quantity, '5 kg');
assert.equal(read('Invoice No: IND 845 dated 5 Dec 2026').invoiceId, 'IND 845');

// One reading of payment status everywhere. Unclear wording still asks for a check.
const payment = (paymentId, status) => core.makeRecord('payment', { paymentId, invoiceId: 'B-1', supplier: 'Acme', amount: '3100', currency: 'INR', date: '2026-12-21', status });
const twice = status => kinds([bill('10'), payment('P-1', status), payment('P-2', status)]);
for (const status of ['Paid', 'PAID IN FULL', 'Fully paid', 'Payment successful', 'Successfully paid', 'Paid via NEFT', 'Paid by cheque', 'Payment made']) assert.ok(twice(status).includes('paid-excess'), status);
for (const status of ['Pending', 'Processing', 'In process', 'Awaiting approval']) assert.ok(twice(status).includes('pending-excess'), status);
for (const status of ['', 'Unpaid', 'Not paid', 'Partially paid', 'On hold', 'Paid on hold', 'To be paid', 'Paid?? check', 'Payment not successful']) {
  if (status === 'Paid?? check') { assert.ok(twice(status).includes('payment-status'), status); continue; }
  assert.ok(twice(status).includes('payment-status') && !twice(status).includes('paid-excess'), status || 'blank');
}
for (const status of ['Failed', 'Reversed', 'Cancelled']) assert.ok(!twice(status).some(kind => ['paid-excess', 'pending-excess', 'payment-status'].includes(kind)), status);

// GST lines: a percentage is never read as rupees and half a pair is never recorded as the whole tax.
const taxOf = lines => read(`Invoice No: IND-845\nSupplier: Indigo\nSubtotal: 3100\n${lines}\nTotal: 3658`).tax;
for (const lines of ['CGST 9% 279.00\nSGST 9% 279.00', 'CGST @ 9% 279\nSGST (9%): 279', 'CGST: 279, SGST: 279', 'CGST | 9% | 279\nSGST | 9% | 279', 'CGST 279\nUTGST 279',
  'IGST @ 18%: Rs 558', 'GST (18%): 558', 'GST @ 18% Rs 558', 'GST 18%', 'GST: 558']) assert.equal(taxOf(lines), '558', lines);
for (const lines of ['IGST 18%', 'CGST 9%\nSGST 9%', 'CGST 279\nSGST unreadable']) assert.equal(taxOf(lines), undefined, lines);
const two = read('Invoice INV-18 from Acme for 10 units at Rs 100 each plus 5 units at Rs 50 each. Total Rs 1250.');
assert.deepEqual([two.quantity, two.subtotal, two.total], [undefined, undefined, '1250']);
assert.equal(read('Credit note CN-1 from Acme against invoice INV-2. Total 500').supplier, 'Acme');

// The 18.0 message reader follows the same rules.
if (existsSync(join(dist, 'intelligence.js'))) {
  require(join(dist, 'intelligence.js'));
  const known = text => Object.fromEntries(globalThis.ClareonIntelligence.analyze(text, 'invoice').fields.map(row => [row.key, row.value]));
  assert.equal(known('Invoice INV-11 from Acme. Subtotal Rs 1000. Freight Rs 100. Total Rs 1280.').tax, undefined);
  assert.equal(known('Invoice INV-11 from Acme. Subtotal Rs 1000. Total Rs 1000.').tax, undefined);
  assert.equal(known('Invoice No: IND-845\nSubtotal: 3100\nCGST 9% 279.00\nSGST 9% 279.00\nTotal: 3658').tax, '558');
  assert.equal(known('Invoice No: IND-845\nSubtotal: 3100\nIGST 18%\nTotal: 3658').tax, undefined);
  assert.equal(known('Invoice INV-14 from Acme for 12.5 kg at Rs 200 per kg. Total 2500.').quantity, '12.5 kg');
  assert.equal(known('Invoice INV-9 from Acme for 50 units at Rs 10 each. Total 50 units. Amount payable Rs 590.').total, '590');
}

if (insights) {
  const drafts = records => insights.followUps({ records, events: [], decisions: {}, reviewHistory: [], actions: {}, invoiceReviews: [] }).map(item => item.en).join('\n');
  assert.match(drafts([order('12.5'), bill('12.5'), receipt('10')]), /bills 12\.5 units .* accepted 10\. .* 2\.5 extra units/);
}
if (existsSync(join(dist, 'tally.js'))) {
  require(join(dist, 'tally.js'));
  const xml = date => globalThis.ClarionTally.exportXml([bill('10', { date, tax: '558', total: '3658', supplierGstin: '27AAFCI7403K1ZF' })], undefined, { gstin: '27AAECS4821F1ZH' });
  for (const date of ['2026-12-20', '20/12/2026', '20-Dec-2026']) assert.match(xml(date).text, /<DATE>20261220<\/DATE>/, date);
  assert.equal(xml('soon').skipped.length, 1);
}
if (features) {
  const { solve } = require(features);
  assert.equal(solve('A quote Asha 500. B quote Ravi 400. Both qualified. Which quote is cheapest?').ref, 'B');
  assert.equal(solve('A quote Asha 500. B quote Ravi 400. B is not technically qualified. Which is cheapest?'), null);
}
console.log('Passed payment wording, GST lines, mixed units, sentence totals, tax and references, part-unit supplier messages and the qualified-quote guard.');

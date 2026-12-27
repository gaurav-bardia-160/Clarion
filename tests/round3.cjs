'use strict';

// One check for each bug in the 25 December 2026 round 3 report, with the cases that have to keep working.
const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'bill-layout', 'intake', 'memory', 'sourcing', 'firewall', 'actions', 'handover', 'commitments', 'suppliers', 'attention', 'gst', 'einvoice', 'insights', 'tally', 'automation-policy', 'approvers', 'backup', 'ask']) {
  require(`../dist/${name}.js`);
}
const { RelayImpact: core, RelayMemory: memory, RelayFirewall: firewall, ClarionGst: gst, ClarionTally: tally, ClarionApprovers: approvers, ClarionAsk: ask } = globalThis;
const own = { gstin: '27AAECS4821F1ZH' };
const make = (kind, fields) => core.makeRecord(kind, fields, 'Test');
const line = { orderId: 'PO-1', sku: 'BRG-1', supplier: 'Acme Traders', currency: 'INR' };
function chain(invoice = {}) {
  let file = memory.save(memory.blank(), [make('spec', { sku: 'BRG-1', voltage: '12 V DC' }), make('order', { ...line, quantity: '100' }),
    make('quote', { ...line, quoteId: 'Q-1', unitPrice: '10', fees: '0', available: '100', voltage: '12 V DC', date: '01/12/2026' }),
    make('receipt', { ...line, receiptId: 'G-1', accepted: '100', date: '04/12/2026' }),
    make('invoice', { ...line, invoiceId: 'INV-1', quantity: '100', date: '05/12/2026', subtotal: '1000', cgst: '90', sgst: '90', tax: '180', total: '1180', supplierGstin: '27AAFCI7403K1ZF', buyerGstin: own.gstin, ...invoice })]);
  const find = type => file.records.find(record => record.type === type);
  file = memory.approve(file, find('spec').id, 'Engineer', 'Checked.');
  file = firewall.approveQuote(file, find('quote').id, { author: 'Buyer', note: 'Agreed.', revision: find('quote').revision });
  return { file, id: find('invoice').id, invoice: find('invoice') };
}
const approve = ({ file, id }, extra = {}) => firewall.reviewInvoice(file, id, { author: 'Asha', note: 'Checked.', status: 'Approved', signature: firewall.evaluate(file, id).signature, ...extra });

// N1. Approval uses the GST checks. Mistakes have to be corrected, doubtful bills need a reason, and exempt goods are only noted.
gst.setOwner(() => own);
const half = { cgst: '45', sgst: '45', tax: '90', total: '1090' };
const outcomes = {
  right: [{}, 'plain'], 'half the tax': [{ sgst: '', tax: '90', total: '1090' }, 'blocked'], 'no such rate': [half, 'reason'],
  'invalid supplier GSTIN': [{ supplierGstin: '27AAFCI7403K1ZZ' }, 'blocked'], 'no supplier GSTIN': [{ supplierGstin: '' }, 'reason'],
  'another business': [{ buyerGstin: '27AAFCI7403K1ZF' }, 'blocked'], 'another branch': [{ buyerGstin: `29AAECS4821F1Z${gst.checkDigit('29AAECS4821F1Z')}`, cgst: '', sgst: '', igst: '180' }, 'reason'],
  'exempt goods': [{ cgst: '', sgst: '', tax: '0', total: '1000' }, 'plain']
};
for (const [name, [fields, expected]] of Object.entries(outcomes)) {
  const bill = chain(fields);
  let result = 'plain';
  try { approve(bill); } catch { try { assert(approve(bill, { exception: 'yes' }).invoiceReviews[0].exceptions.length); result = 'reason'; } catch { result = 'blocked'; } }
  assert.equal(result, expected, name);
  const { problems } = tally.voucherLines(bill.invoice, undefined, own);
  assert.equal(problems.length > 0, expected === 'blocked', `Tally export: ${name}: ${problems}`);
}
assert.match(firewall.evaluate(chain(outcomes['exempt goods'][0]).file, chain(outcomes['exempt goods'][0]).id).notes[0], /exempt/);
// A business that has not entered its GSTIN, or a bill in another currency, is not asked about GST credit.
gst.setOwner(() => ({}));
assert(approve(chain({ supplierGstin: '' })));
gst.setOwner(() => own);
assert.deepEqual(gst.approvalChecks(make('invoice', { invoiceId: 'X', supplier: 'Dubai Parts', currency: 'USD', subtotal: '100', tax: '9', total: '109' })), { block: [], review: [], notes: [] });
// The half-tax hint also works without item details, and mixed-rate bills stay an information line.
const rate = fields => gst.invoiceChecks(make('invoice', { invoiceId: 'R', supplier: 'A', date: '05/12/2026', currency: 'INR', supplierGstin: '27AAFCI7403K1ZF', ...fields }), own).checks.find(check => check.name === 'GST rate');
assert.equal(rate({ subtotal: '1000', ...half }).state, 'warn');
assert.equal(rate({ subtotal: '1000', cgst: '57.50', sgst: '57.50', tax: '115', total: '1115' }).state, 'info');

// N3. An odd GSTR-2B file gives a message, never an error, and is never misread.
const b2b = value => gst.parse2b(JSON.stringify({ data: { docdata: { b2b: value } } }));
const doc = { inum: 'INV-1', dt: '05-12-2026', val: 118 }, taxes = { txval: 100, camt: 9, samt: 9 };
for (const odd of [[{ ctin: own.gstin, inv: { inum: '1' } }], [null, { ctin: own.gstin, inv: [null] }], [{ ctin: own.gstin, inv: 'text' }], 'text', 7, { ctin: own.gstin }, [[null]]]) assert(b2b(odd).errors.length, JSON.stringify(odd));
for (const text of ['null', '[]', '[null]', '{"data":null}', '{"data":{"docdata":[]}}', '{"data":{"docdata":{"b2b":[],"cdnr":[null,{"nt":null},{"nt":[null,3]}]}}}']) assert(gst.parse2b(text).errors.length, text);
for (const items of [{ items: [], itms: [{ itm_det: taxes }] }, { itms: { itm_det: taxes } }, { items: [null, { itm_det: taxes }] }]) {
  assert.deepEqual(b2b([{ ctin: own.gstin, inv: [{ ...doc, ...items }] }]).rows.map(row => [row.taxable, row.cgst, row.sgst]), [[10000, 900, 900]]);
}
const head = 'GSTIN of supplier,Trade name,Invoice number,Invoice Date,Taxable Value,Central Tax,State Tax,Integrated Tax\n';
const csv = text => gst.parse2b(head + text).rows.map(row => [row.gstin, row.tradeName, row.invoiceNo, row.taxable, row.cgst]);
assert.deepEqual(csv(`${own.gstin},"Acme\r\nTraders, Pune",INV-1,05/12/2026,100,9,9,0\r\n${own.gstin},Bharat,INV-2,06/12/2026,200,18,18,0`),
  [[own.gstin, 'Acme Traders, Pune', 'INV-1', 10000, 900], [own.gstin, 'Bharat', 'INV-2', 20000, 1800]]);
assert.equal(csv(`${own.gstin},"Acme,INV-1,05/12/2026,100,9,9,0\n${own.gstin},Bharat,INV-2,06/12/2026,200,18,18,0`).at(-1)[2], 'INV-2', 'A quote that never closes must not swallow the next rows.');

// N4. Many bills with the same total are compared quickly, and real repeats are still found.
const many = Array.from({ length: 7500 }, (_, index) => ({ ...make('invoice', { invoiceId: `A${index * 7}`, supplier: `Supplier ${index % 1500}`, date: `${1 + index % 28}/${1 + index % 12}/2026`, currency: 'INR', total: '1180' }), id: `b${index}` }));
many.push({ ...make('invoice', { invoiceId: 'FIRST', supplier: 'Acme Traders', date: '05/12/2026', currency: 'INR', total: '1180' }), id: 'x' }, { ...make('invoice', { invoiceId: 'SECOND', supplier: 'Acme Trader', date: '07/12/2026', currency: 'INR', total: '1180' }), id: 'y' });
const started = Date.now();
const { issues } = core.assess(many, [], {}, []);
assert(Date.now() - started < 8000, `7,500 bills with one total took ${Date.now() - started} ms.`);
assert(issues.some(issue => issue.kind === 'invoice-repeat' && issue.ids.includes('x') && issue.ids.includes('y')));

// N5. Made-up figures are caught in words too, and a figure in the question is not proof.
const facts = '{"overdue":4500,"rate":"18%"}';
for (const [text, question, expected] of [['You owe ninety thousand rupees.', '', [90000]], ['About 2.5 lakh is due.', '', [250000]], ['You owe forty five hundred.', '', []], ['आप पर 5 लाख बाकी है', '', [500000]],
  ['Yes, you owe 50,000.', 'Do I owe 50,000?', [50000]], ['A 12 percent rise in 2026.', 'What if prices rise 12 percent in 2026?', []], ['There are two late deliveries.', '', []], ['Rs 4,500 at 18%.', '', []], ['Check one hundred and twenty five units.', '', [125]]]) {
  assert.deepEqual(ask.unsupported(text, facts, question), expected, text);
}

(async () => {
  let asked = 0;
  const model = async () => { asked += 1; return { ok: false }; };
  for (const question of ['Write a haiku about my suppliers', 'Write Python code for my invoices', 'Tell me a fun fact about GST']) assert.equal(await ask.local(question, chain().file, {}, model), null);
  assert.equal(asked, 0);
  await ask.local('Give me the HSN code for BRG-1', chain().file, {}, model);
  assert.equal(asked, 1, 'An ordinary question still reaches the model.');

  // N6. Once there are PINs, no approval is saved without one, whoever calls for it.
  const bill = chain();
  bill.file = approvers.save(bill.file, await approvers.prepare('Asha Rao', '482100'));
  bill.file = approvers.save(bill.file, await approvers.prepare('Ravi', '775500'));
  for (const extra of [{}, { pinChecked: true }, { pinPass: {} }, { pinPass: true }]) assert.throws(() => approve(bill, { author: 'Asha Rao', ...extra }), /Enter the PIN/);
  const { pass } = await approvers.verify(bill.file, 'Asha Rao', '482100');
  assert.throws(() => approve(bill, { author: 'Ravi', pinPass: pass }), /Enter the PIN/);
  assert.equal(approve(bill, { author: 'Asha Rao', pinPass: pass }).invoiceReviews[0].pinChecked, true);
  const spec = memory.save(bill.file, [make('spec', { sku: 'NEW-1', voltage: '5 V' })]), added = spec.records.find(record => record.fields.sku === 'NEW-1');
  assert.throws(() => memory.approve(spec, added.id, 'Asha Rao', 'ok'), /Enter the PIN/);
  console.log('Passed the round 3 regressions: GST in approvals and Tally, odd GSTR-2B files, many equal totals, figures in words and PINs.');
})().catch(error => { console.error(error); process.exitCode = 1; });

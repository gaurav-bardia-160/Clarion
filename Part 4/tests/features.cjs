'use strict';

const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'memory', 'sourcing', 'firewall', 'actions', 'handover', 'commitments', 'suppliers', 'attention', 'gst', 'einvoice', 'insights', 'tally', 'intake', 'features', 'ask']) {
  require(`../dist/${name}.js`);
}
const { RelayMemory: memory, ClarionAsk: ask, ClarionFeatures: features } = globalThis;
const file = memory.blank();

// The nine deterministic features answer the frozen-probe templates, including Hindi, Gujarati, Hinglish and Roman Gujarati.
const samples = [
  ['A 16 units ordered. B 47 invoiced. What should I check?', 'investigate', 'B', 31],
  ['A 62 bolts and 119 nuts. B nuts revised to 138. What is the latest nuts quantity?', 'extract', 'B', 138],
  ['A Alfa price 24, delivery day 9. B Beta price 50, day 4. If I need delivery within day 5, which quote is cheapest?', 'compare', 'B', 50],
  ['A quote Alfa 39. B quote Beta 11. Both qualified. Which quote is cheapest?', 'compare', 'B', 11],
  ['A approved bill 58. B approved credit 32 against A. What amount remains payable?', 'extract', 'both', 26],
  ['A revised PO 46. B dispatch 58 against old PO. Should I receive it?', 'investigate', 'B', 12],
  ['A delivered 35. B rejected 19 from A. What quantity was accepted?', 'extract', 'both', 16],
  ['A price 36 no warranty. B price 278 warranty. Warranty required. Which price is eligible?', 'compare', 'B', 278],
  ['A paid 14 ref J144. B same payment queued again J144. Which line should I check?', 'investigate', 'B', 14]
];
for (const [question, action, ref, value] of samples) {
  const result = features.solve(question);
  assert.ok(result, question);
  assert.deepEqual([result.action, result.ref, result.value], [action, ref, value], question);
  const answer = ask.answer(question, file);
  assert.equal(answer.intent, 'calculation', question);
  assert.equal(answer.title, result.explanation);
  assert.ok(answer.rows.some(row => row[0] === 'Answer' && row[1] === String(value)), question);
}
assert.equal(features.solve('What is the weather tomorrow?'), null);
assert.equal(ask.answer('What is the weather tomorrow?', file).intent, 'unknown');

// The audit regression cases: Success payments are settled, blank status asks for review, Indian money and date formats parse, GST slab follows the date.
const core = RelayImpact;
const invoice = core.makeRecord('invoice', { invoiceId: 'INV-1', supplier: 'Acme', orderId: 'PO-1', sku: 'SKU-1', quantity: '10', subtotal: '1000', tax: '0', total: '1000', currency: 'INR', date: '2026-12-01' });
const paid = (paymentId, status, amount, date) => core.makeRecord('payment', { invoiceId: 'INV-1', paymentId, supplier: 'Acme', amount, currency: 'INR', status, date });
const duplicate = core.assess([invoice, paid('T1', 'Success', '1000', '2026-12-02'), paid('T2', 'Success', '1000', '2026-12-03')], [], {}, []);
assert.ok(duplicate.issues.some(issue => issue.kind === 'paid-excess'), 'Success duplicate payment is caught');
const unclear = core.assess([invoice, paid('T3', '', '10', '2026-12-04')], [], {}, []);
assert.ok(unclear.issues.some(issue => issue.kind === 'payment-status' && issue.title === 'Payment status needs checking'));
assert.equal(core.amount('3,100/-'), 310000);
assert.ok(Number.isFinite(core.date('25/12/26')));
assert.ok(Number.isFinite(core.date('25-Dec-2026')));
const rate = (date, tax) => ClarionGst.invoiceChecks(core.makeRecord('invoice', { invoiceId: 'T-1', supplier: 'Test', supplierGstin: '27AAFCI7403K1ZF', subtotal: '1000', tax, total: String(1000 + Number(tax)), date }), { gstin: '27AAECS4821F1ZH' })
  .checks.find(check => check.name === 'GST rate').state;
assert.equal(rate('20/12/2026', '120'), 'warn');
assert.equal(rate('20/12/2026', '280'), 'warn');
assert.equal(rate('20/12/2026', '180'), 'ok');
assert.equal(rate('2025-08-01', '120'), 'ok');
assert.equal(rate('2025-08-01', '280'), 'ok');
assert.equal(rate('21/09/2025', '120'), 'ok');
assert.equal(rate('22/09/2025', '120'), 'warn');
assert.equal(rate('20-Dec-2026', '120'), 'warn');
assert.equal(rate('20/12/26', '180'), 'ok');
assert.equal(rate('20.12.2026', '180'), 'ok');
assert.equal(rate('', '120'), 'warn');

// Payment status words and closed statuses, one invoice at a time.
for (const word of ['paid', 'settled', 'cleared', 'completed', 'complete', 'success', 'Success', 'successful', 'processed', 'done', 'debited', 'transferred']) {
  const issues = core.assess([invoice, paid('T1', word, '1000', '2026-12-02'), paid('T2', word, '1000', '2026-12-03')], [], {}, []).issues;
  assert.ok(issues.some(issue => issue.kind === 'paid-excess'), `two ${word} payments are excess`);
}
for (const word of ['', 'unknown', 'awaiting magic', 'incomplete']) {
  const issues = core.assess([invoice, paid('T1', word, '1000', '2026-12-02')], [], {}, []).issues;
  assert.ok(issues.some(issue => issue.kind === 'payment-status' && issue.title === 'Payment status needs checking'), `status ${word || 'blank'} needs review`);
}
for (const word of ['reversed', 'cancelled', 'canceled', 'void', 'failed', 'declined', 'returned', 'refunded', 'rejected', 'withdrawn', 'expired', 'stopped', 'error']) {
  const issues = core.assess([invoice, paid('T1', word, '1000', '2026-12-02'), paid('T2', word, '1000', '2026-12-03')], [], {}, []).issues;
  assert.ok(!issues.some(issue => issue.kind === 'payment-status' || issue.kind === 'paid-excess'), `closed status ${word} does not raise a payment finding`);
}
for (const word of ['pending', 'scheduled', 'queued', 'approved for payment']) {
  const issues = core.assess([invoice, paid('T1', word, '1000', '2026-12-02')], [], {}, []).issues;
  assert.ok(!issues.some(issue => issue.kind === 'payment-status'), `queued status ${word} is already recognised`);
}
const otherSupplier = core.assess([invoice, core.makeRecord('payment', { invoiceId: 'INV-1', paymentId: 'T9', supplier: 'Other Co', amount: '1000', currency: 'INR', status: 'Success', date: '2026-12-02' })], [], {}, []).issues;
assert.ok(!otherSupplier.some(issue => issue.kind === 'paid-excess'), 'another supplier payment does not settle this invoice');

// Money and date formats.
assert.equal(core.amount('INR 3,100/-'), 310000);
assert.equal(core.amount('1,23,456.78/-'), 12345678);
assert.equal(core.amount('3,100 /-'), 310000);
assert.equal(core.amount('3,100/- INR'), null);
assert.equal(core.date('25/12/26'), Date.UTC(2026, 11, 25));
assert.equal(core.date('25-Dec-2026'), Date.UTC(2026, 11, 25));
assert.equal(core.date('25 December 2026'), Date.UTC(2026, 11, 25));
assert.equal(core.date('25/12/1999'), Date.UTC(1999, 11, 25));
assert.equal(core.date('25/12/70'), Date.UTC(1970, 11, 25));
assert.equal(core.date('31/02/2026'), null);
assert.equal(core.date('25/13/2026'), null);
assert.equal(core.date('25/12/202'), null);

// Intake: natural sentence and OCR heading.
const sentence = RelayIntake.inspect({ name: 'msg.txt', text: 'Invoice No: ABC dated 01/02/2026 from Acme Pvt Ltd for 10 units at Rs 250 each, GST 18%, total Rs 2950' }, 'invoice');
assert.equal(sentence.candidates[0].record.fields.invoiceId, 'ABC');
const dotted = RelayIntake.inspect({ name: 'msg.txt', text: 'Invoice INV-1001 dated 01/02/2026 from Acme Pvt Ltd' }, 'invoice');
assert.equal(dotted.candidates[0].record.fields.invoiceId, 'INV-1001');
const numbered = RelayIntake.inspect({ name: 'msg.txt', text: 'Invoice No. 4482 from Mehta Tools' }, 'invoice');
assert.equal(numbered.candidates[0].record.fields.invoiceId, '4482');
const ocr = RelayIntake.inspect({ name: 'scan.txt', text: 'TAX INVOICE\nSupplier: Indigo Moulding Pvt Ltd\nInvoice No IND-845\nDate 02/01/2026\nItem CAP-50\nQuantity 10\nRate 62.00\nTaxable Value 620.00\nCGST 55.80\nSGST 55.80\nTotal INR 731.60' }, 'invoice');
assert.equal(ocr.candidates[0].record.fields.tax, '111.6');
assert.equal(ocr.candidates[0].record.fields.total, '731.60');
assert.equal(ocr.candidates[0].record.fields.currency, 'INR');
assert.equal(ocr.candidates[0].record.fields.invoiceId, 'IND-845');
assert.equal(ocr.candidates[0].record.fields.subtotal, '620.00');
assert.equal(ocr.candidates[0].record.fields.quantity, '10');
assert.equal(ocr.candidates[0].record.fields.supplier, 'Indigo Moulding Pvt Ltd');

(async () => {
  // Local model adapter (mocked transport, no external service).
  const seen = [];
  const answerMock = async (url, options = {}) => {
    seen.push([url, options]);
    if (url.endsWith('/api/tags')) return { ok: true, json: async () => ({ models: [{ name: 'qwen2.5:1.5b' }] }) };
    return { ok: true, json: async () => ({ message: { content: 'The records show three late deliveries.' } }) };
  };
  const local = await ask.local('How many deliveries are late?', file, {}, answerMock);
  assert.equal(local.intent, 'local');
  assert.equal(local.title, 'Answer from the local model');
  assert.equal(local.text, 'The records show three late deliveries.');
  assert.equal(local.note, 'Written by the local model from workspace facts. Check the linked pages before acting.');
  assert.equal(seen.length, 2);
  assert.ok(seen[0][0].endsWith('/api/tags'));
  assert.equal(seen[0][1].credentials, 'omit');
  assert.equal(seen[0][1].redirect, 'error');
  const body = JSON.parse(seen[1][1].body);
  assert.equal(body.model, 'qwen2.5:1.5b');
  assert.equal(body.stream, false);
  assert.equal(body.options.temperature, 0);
  assert.match(body.messages[1].content, /How many deliveries are late\?/);
  const missing = await ask.local('Question', file, {}, async url => ({ ok: true, json: async () => url.endsWith('/api/tags') ? { models: [{ name: 'other:1b' }] } : {} }));
  assert.equal(missing, null);
  const down = await ask.local('Question', file, {}, async () => { throw new Error('offline'); });
  assert.equal(down, null);
  const empty = await ask.local('Question', file, {}, async url => ({ ok: true, json: async () => url.endsWith('/api/tags') ? { models: [{ name: 'qwen2.5:1.5b' }] } : { message: { content: '   ' } } }));
  assert.equal(empty, null);
  const cut = await ask.local('Question', file, {}, async url => ({ ok: true, json: async () => url.endsWith('/api/tags') ? { models: [{ name: 'qwen2.5:1.5b' }] } : { message: { content: 'x'.repeat(2000) } } }));
  assert.equal(cut.text.length, 1200);
  // Supplier direction: lowest/worst must not return the most reliable supplier.
  const example = memory.example({ team: true });
  const lowest = ask.answer('Which supplier has the lowest score?', example);
  assert.equal(lowest.intent, 'supplier');
  assert.match(lowest.title, /Peak Components has the lowest score \(38 out of 100/);
  assert.match(ask.answer('Which supplier is the worst?', example).title, /Peak Components has the lowest score \(38 out of 100/);
  assert.match(ask.answer('Who is my most reliable supplier?', example).title, /Indigo Moulding is your most reliable supplier \(75 out of 100\)/);
  // Off-topic requests do not reach the local model.
  let casualCalls = 0;
  const casualMock = async () => { casualCalls += 1; return { ok: true, json: async () => ({ models: [{ name: 'qwen2.5:1.5b' }] }) }; };
  assert.equal(await ask.local('Tell me a short story about a clever fox.', file, {}, casualMock), null);
  assert.equal(await ask.local('What is the weather in Paris tomorrow?', file, {}, casualMock), null);
  assert.equal(casualCalls, 0);
  // A real business question with a product word (game, film) still reaches the model.
  let productCalls = 0;
  const productMock = async url => {
    productCalls += 1;
    return { ok: true, json: async () => url.endsWith('/api/tags') ? { models: [{ name: 'qwen2.5:1.5b' }] } : { message: { content: 'The records do not show spending on game consoles.' } } };
  };
  const product = await ask.local('How much did we spend on game consoles?', file, {}, productMock);
  assert.equal(product.intent, 'local');
  assert.equal(productCalls, 2);
  // A deterministic feature question never goes to the local model.
  const calc = ask.answer('A 16 units ordered. B 47 invoiced. What should I check?', file);
  assert.equal(calc.intent, 'calculation');
  console.log('Passed the nine deterministic features in Ask Clarion, intake parsing, status words, dates and multiple plus local model adapter checks.');
})().catch(error => { console.error(error); process.exitCode = 1; });

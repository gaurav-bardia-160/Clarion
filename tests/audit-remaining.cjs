'use strict';
// Regression checks for the remaining audit fixes: part units, missing receipt warning, OCR CGST+SGST, natural sentences, payment classification.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
for (const name of ['engine', 'impact', 'intake']) require(`../dist/${name}.js`);
const core = globalThis.RelayImpact;
const intake = globalThis.RelayIntake;
const engine = globalThis.RelayEngine;

// 1. Part units such as 12.5 kg.
assert.equal(core.quantity('12.5 kg'), 12.5);
assert.equal(core.quantity('10'), 10);
assert.equal(core.quantity('1,250.5 kg'), 1250.5);
assert.equal(core.quantity('12.5555 kg'), null);
assert.equal(core.integer('12.5 kg'), null, 'integer() stays strict for whole units');
const order = core.makeRecord('order', { orderId: 'PO-DEC', customer: 'Parts Co', sku: 'FIL-1', quantity: '20', unitPrice: '200', currency: 'INR', date: '2026-12-01', due: '2026-12-20' });
const receipt = core.makeRecord('receipt', { receiptId: 'GR-1', orderId: 'PO-DEC', sku: 'FIL-1', supplier: 'Acme', accepted: '10', rejected: '0', date: '2026-12-05' });
const decimalInvoice = core.makeRecord('invoice', { invoiceId: 'INV-DEC', supplier: 'Acme', orderId: 'PO-DEC', sku: 'FIL-1', quantity: '12.5 kg', subtotal: '2500', tax: '0', total: '2500', currency: 'INR', date: '2026-12-06' });
const decimalResult = core.assess([order, receipt, decimalInvoice], [], {}, []);
const gap = decimalResult.issues.find(issue => issue.kind === 'receipt-billing-gap');
assert.ok(gap, 'decimal receipt gap is raised');
assert.deepEqual(gap.exposure, { cents: 50000, currency: 'INR', label: 'Estimated pre-tax value of unmatched units' });
const decimalRow = decimalResult.receivingByOrder?.get(order.id)?.[0];
assert.equal(decimalRow.accepted, 10);
assert.equal(decimalRow.billed, 12.5);
assert.equal(decimalRow.unmatched, 2.5);
assert.equal(decimalRow.status, 'Billed above accepted');
assert.ok(!decimalResult.issues.some(issue => issue.kind === 'receipt-data'), 'decimal quantities do not ask for a data check');
assert.ok(!decimalResult.issues.some(issue => issue.kind === 'receipt-missing'), 'recorded receipt suppresses the missing receipt warning');

// 2. Missing-delivery warning for a billed order line with no goods receipt.
const undelivered = core.makeRecord('invoice', { invoiceId: 'INV-NO-GRN', supplier: 'Acme', orderId: 'PO-DEC', sku: 'FIL-1', quantity: '10', subtotal: '2000', tax: '0', total: '2000', currency: 'INR', date: '2026-12-06' });
const missingResult = core.assess([order, undelivered], [], {}, []);
const missing = missingResult.issues.find(issue => issue.kind === 'receipt-missing');
assert.ok(missing, 'missing receipt issue is raised');
assert.equal(missing.title, 'Missing goods receipt');
assert.equal(missing.certainty, 'Possible');
assert.ok(JSON.stringify(missing).includes('INV-NO-GRN'), 'missing receipt issue names the invoice');
const unrelated = core.makeRecord('invoice', { invoiceId: 'INV-OTHER', supplier: 'Acme', orderId: 'PO-DEC', sku: 'OTHER-9', quantity: '1', subtotal: '10', tax: '0', total: '10', currency: 'INR', date: '2026-12-06' });
assert.ok(!core.assess([order, unrelated], [], {}, []).issues.some(issue => issue.kind === 'receipt-missing'), 'no warning without a unique matching order line');

// 3. OCR text sums CGST + SGST into tax and keeps currency prefix out of total.
const ocrText = 'TAX INVOICE\nSupplier: Indigo Moulding Pvt Ltd\nInvoice No IND-845\nDate 02/01/2026\nItem CAP-50\nQuantity 10\nRate 62.00\nTaxable Value 620.00\nCGST 55.80\nSGST 55.80\nTotal INR 731.60';
const ocr = intake.inspect({ name: 'scan.txt', text: ocrText }, 'invoice');
assert.equal(ocr.candidates[0].record.fields.tax, '111.6');
assert.equal(ocr.candidates[0].record.fields.total, '731.60');
assert.equal(ocr.candidates[0].record.fields.currency, 'INR');
assert.equal(ocr.candidates[0].record.fields.subtotal, '620.00');
assert.equal(ocr.candidates[0].record.fields.invoiceId, 'IND-845');
assert.equal(engine.readInvoice(ocrText)['Tax'], '111.6');

// 4. Natural-sentence extraction for invoice, order and quote.
const invoiceSentence = 'Invoice INV-1001 dated 01/02/2026 from Acme Pvt Ltd for 10 units at Rs 250 each, GST 18%, total Rs 2950';
const parsedInvoice = intake.inspect({ name: 'msg.txt', text: invoiceSentence }, 'invoice').candidates[0].record.fields;
for (const [key, value] of Object.entries({ invoiceId: 'INV-1001', supplier: 'Acme Pvt Ltd', date: '2026-02-01', quantity: '10', subtotal: '2500', tax: '450', total: '2950', currency: 'INR' })) {
  assert.equal(parsedInvoice[key], value, `natural invoice ${key}`);
}
const secondInvoice = 'Invoice number 4482 from Mehta Tools, subtotal INR 12,500, CGST 1,125, SGST 1,125, total INR 14,750.';
const parsedSecond = intake.inspect({ name: 'msg.txt', text: secondInvoice }, 'invoice').candidates[0].record.fields;
for (const [key, value] of Object.entries({ invoiceId: '4482', supplier: 'Mehta Tools', subtotal: '12500', tax: '2250', total: '14750', currency: 'INR' })) {
  assert.equal(parsedSecond[key], value, `natural invoice 2 ${key}`);
}
const orderSentence = 'Order PO-7788 for customer Sunrise Traders. Please send 25 pcs of SKU AB-12 before 15 Jan 2027.';
const parsedOrder = intake.inspect({ name: 'msg.txt', text: orderSentence }, 'order').candidates[0].record.fields;
for (const [key, value] of Object.entries({ orderId: 'PO-7788', customer: 'Sunrise Traders', sku: 'AB-12', quantity: '25', due: '2027-01-15' })) {
  assert.equal(parsedOrder[key], value, `natural order ${key}`);
}
const quoteSentence = 'Quotation: supplier Orion Metals, item TX-90, 500 units at 18.40 each, delivery in 7 days, valid till 31 Jan 2027.';
const parsedQuote = intake.inspect({ name: 'msg.txt', text: quoteSentence }, 'quote').candidates[0].record.fields;
for (const [key, value] of Object.entries({ supplier: 'Orion Metals', sku: 'TX-90', available: '500', unitPrice: '18.40', leadDays: '7', validThrough: '2027-01-31' })) {
  assert.equal(parsedQuote[key], value, `natural quote ${key}`);
}

// 5. Payment text is classified as a payment, never as a goods receipt.
const paymentSentence = 'Payment of USD 4,200 received from customer Dune Gear on 5 December 2026 via NEFT ref N12345.';
const classified = intake.inspect({ name: 'msg.txt', text: paymentSentence });
assert.equal(classified.kind, 'payment');
assert.notEqual(classified.kind, 'receipt');
const paymentFields = classified.candidates[0].record.fields;
for (const [key, value] of Object.entries({ paymentId: 'N12345', amount: '4200', currency: 'USD', date: '2026-12-05' })) {
  assert.equal(paymentFields[key], value, `payment ${key}`);
}
assert.ok(classified.candidates[0].missing.includes('invoiceId'));
const genuineReceipt = 'Goods receipt GRN-9 dated 05/12/2026 from Acme Pvt Ltd: accepted 10 units, rejected 0 units.';
assert.equal(intake.inspect({ name: 'msg.txt', text: genuineReceipt }).kind, 'receipt', 'receipt text still classifies as a receipt');

// 2B/4B natural extraction in ClareonIntelligence (rules only, evidence offsets).
const intelligencePath = path.join(__dirname, '..', 'dist', 'intelligence.js');
if (fs.existsSync(intelligencePath)) {
  for (const name of ['engine', 'impact', 'brand', 'transactions', 'documents', 'services', 'intelligence', 'ai-workspace']) require(`../dist/${name}.js`);
  const intel = globalThis.ClareonIntelligence;
  const cases = [
    [invoiceSentence, 'invoice', { invoiceId: 'INV-1001', supplier: 'Acme Pvt Ltd', quantity: '10', subtotal: '2500', tax: '450', total: '2950', currency: 'INR' }],
    [secondInvoice, 'invoice', { invoiceId: '4482', supplier: 'Mehta Tools', subtotal: '12500', tax: '2250', total: '14750', currency: 'INR' }],
    [orderSentence, 'order', { orderId: 'PO-7788', customer: 'Sunrise Traders', sku: 'AB-12', quantity: '25', due: '2027-01-15' }],
    [quoteSentence, 'quote', { supplier: 'Orion Metals', sku: 'TX-90', unitPrice: '18.40', leadDays: '7' }],
    [paymentSentence, 'unknown', {}]
  ];
  let total = 0;
  for (const [text, kind, expected] of cases) {
    const result = intel.analyze(text);
    assert.equal(result.kind, kind, text);
    assert.equal(result.fields.length, Object.keys(expected).length, text);
    total += result.fields.length;
    const values = Object.fromEntries(result.fields.map(field => [field.key, field.value]));
    assert.deepEqual(values, expected, text);
    for (const field of result.fields) assert.equal(text.slice(field.offset, field.offset + field.evidence.length), field.evidence, `evidence for ${field.key}`);
  }
  assert.equal(total, 22, 'unseen natural-sentence field total');
}

console.log('Passed remaining audit regressions: decimal part units, missing receipt warning, OCR CGST+SGST tax, natural-sentence extraction and payment classification.');

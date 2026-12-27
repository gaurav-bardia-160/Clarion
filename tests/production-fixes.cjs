'use strict';

// One regression check for each problem in the 24 December 2026 production test report. The numbers match its list.
const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'bill-layout', 'intake', 'memory', 'sourcing', 'firewall', 'actions', 'handover', 'commitments', 'suppliers', 'attention', 'gst', 'einvoice', 'insights', 'tally', 'automation-policy', 'approvers', 'backup']) {
  require(`../dist/${name}.js`);
}
const { RelayImpact: core, RelayEngine: engine, RelayIntake: intake, RelayMemory: memory, RelayFirewall: firewall, ClarionGst: gst, ClarionTally: tally, ClarionInsights: insights,
  RelayAutomationPolicy: policy, ClarionApprovers: approvers, ClarionBackup: backup, ClarionBillLayout: layout, ClarionEInvoice: einvoice } = globalThis;
const profile = { gstin: '27AAECS4821F1ZH' };
const seller = '27AAFCI7403K1ZF';
const make = (kind, fields) => core.makeRecord(kind, fields, 'Test');
const bill = fields => make('invoice', { invoiceId: 'INV-1', supplier: 'Acme Traders', date: '05/12/2026', currency: 'INR', ...fields });
const store = (...records) => memory.save(memory.blank(), records);
const issues = file => core.assess(file.records, file.events, file.decisions, file.reviewHistory).issues;
const kinds = file => issues(file).map(issue => issue.kind);

// 1. Different bills never replace each other; the same bill still updates.
let file = store(bill({ invoiceId: 'INV-1/2', total: '500' }));
file = memory.save(file, [bill({ invoiceId: 'INV-12', total: '900', date: '20/12/2026' })]);
assert.deepEqual(file.records.map(record => record.fields.invoiceId), ['INV-1/2', 'INV-12']);
assert.equal(memory.save(file, [bill({ invoiceId: 'inv 12', total: '950', date: '20/12/2026' })]).records.length, 2);
assert.equal(store(bill({ invoiceId: '001', date: '01/03/2026' }), bill({ invoiceId: '001', date: '10/04/2026' })).records.length, 2);
const undated = store(bill({ invoiceId: '77', date: '', total: '10' }));
assert.equal(memory.save(undated, [bill({ invoiceId: '77', total: '10' })]).records.length, 1);
// A record saved by an earlier version keeps its id, is still recognised, and is not mixed up with a look-alike.
const legacy = memory.blank();
const old = { ...bill({ invoiceId: 'INV-1/2', total: '500' }), id: 'invoice:acmetraders|inv12', identity: 'invoice:acmetraders|inv12', revision: 1 };
legacy.records = [old]; legacy.events = [{ type: 'Added', id: old.id, at: '2026-12-01', record: old }];
assert.equal(memory.save(legacy, [bill({ invoiceId: 'INV-1/2', total: '510' })]).records[0].id, old.id);
const grown = memory.save(legacy, [bill({ invoiceId: 'INV-12', date: '', total: '900' })]);
assert.equal(new Set(grown.records.map(record => record.id)).size, 2);
assert.equal(memory.save(grown, [bill({ invoiceId: 'INV-12', date: '', total: '901' })]).records.length, 2);
assert.throws(() => memory.save(file, [{ ...bill({ invoiceId: 'INV-12', date: '20/12/2026' }), id: file.records[0].id }], { replace: true }), /already uses this reference/);
// Payments follow the exact number, and the right year when a number is used twice.
const pay = fields => make('payment', { supplier: 'Acme Traders', status: 'Paid', currency: 'INR', ...fields });
const split = memory.save(file, [pay({ paymentId: 'P1', invoiceId: 'INV-12', amount: '900', date: '21/12/2026' })]);
assert(!kinds(split).includes('paid-excess'));
const paidCheck = id => firewall.evaluate(split, split.records.find(record => record.fields.invoiceId === id).id).checks.find(check => check.name === 'Prior payments').state;
assert.deepEqual([paidCheck('INV-1/2'), paidCheck('INV-12')], ['Verified', 'Human review']);
const twoYears = store(bill({ invoiceId: '001', date: '01/03/2026', total: '500' }), bill({ invoiceId: '001', date: '10/04/2026', total: '700' }), pay({ paymentId: 'P2', invoiceId: '001', amount: '500', date: '20/03/2026' }));
assert(!kinds(twoYears).includes('paid-excess') && !kinds(twoYears).includes('unmatched-payment'));
// A repeated file is still recognised as already saved.
const text = 'Invoice Number,Supplier,Invoice Date,Currency,Subtotal,Tax,Invoice Total\nINV-12,Acme Traders,20/12/2026,INR,,,900';
assert.equal(policy.route([{ input: { name: 'a.csv', text }, analysis: intake.inspect({ name: 'a.csv', text }) }], file.records).unchanged, 1);
const qr = (number, date) => einvoice.inspect({ data: { DocNo: number, SellerGstin: seller, DocTyp: 'INV', DocDt: date, TotInvVal: 500, Irn: 'a'.repeat(64) } }, [bill({ invoiceId: 'INV-1/2', total: '500', supplierGstin: seller })], profile).comparison;
assert.equal(qr('INV-12', '05/12/2026'), null);
assert(qr('INV-1/2', '05/12/2026'));

// 2. Names in Hindi and other scripts are different suppliers.
const hindi = store(bill({ invoiceId: '101', supplier: 'शर्मा ट्रेडर्स', total: '1180' }), bill({ invoiceId: '101', supplier: 'गुप्ता स्टोर्स', total: '1180' }));
assert.equal(hindi.records.length, 2);
assert.deepEqual(core.missing('receipt', { receiptId: 'G1', orderId: 'PO-1', sku: 'A-1', supplier: 'शर्मा ट्रेडर्स', accepted: '3', date: '2026-12-01' }), []);
assert.equal(core.supplierKey('Acme Traders Pvt. Ltd.'), core.supplierKey('ACME TRADERS'));

// 3. Boxed and table bills.
const boxed = `Tax Invoice\nShree Balaji Traders Pvt Ltd Invoice No. Dated\n12 MIDC Road, Pune SBT/2627/0452 5-Dec-26\nGSTIN/UIN: ${seller}\nBuyer's Order No. Dated\nPO-7781 1-Dec-26\nBuyer (Bill to)\nExample Trading Co.\nGSTIN/UIN : ${profile.gstin}\n1 Bearing 6204 84821011 100 Nos 60.00 Nos 6,000.00\n2 Oil Seal 40169330 50 Nos 80.00 Nos 4,000.00\nCGST 9 % 900.00\nSGST 9 % 900.00\nTotal 150 Nos ₹ 11,800.00\nAmount Chargeable (in words)\nINR Eleven Thousand Eight Hundred Only\nTotal 10,000.00 900.00 900.00 1,800.00\nfor Shree Balaji Traders Pvt Ltd`;
const readBill = (source, name = 'bill.pdf') => { const result = intake.inspect({ name, text: source }); assert.equal(result.kind, 'invoice'); return result.candidates[0].record.fields; };
let f = readBill(boxed);
assert.deepEqual([f.supplier, f.invoiceId, core.isoDate(f.date), f.orderId, f.subtotal, f.tax, f.cgst, f.sgst, f.total, f.supplierGstin, f.buyerGstin],
  ['Shree Balaji Traders Pvt Ltd', 'SBT/2627/0452', '2026-12-05', 'PO-7781', '10000', '1800', '900', '900', '11800', seller, profile.gstin]);
assert.equal(engine.readInvoice(boxed)['Invoice total'], '11800');
f = readBill(`Shree Balaji Traders\nGSTIN ${seller}\nTAX INVOICE\n# : SBT/2627/0452\nInvoice Date : 05/12/2026\nDue Date : 04/01/2027\nP.O.# : PO-7781\nPlace Of Supply : Maharashtra (27)\n# Item & Description HSN Qty Rate CGST SGST Amount\n1 Bearing 84821011 100.00 100.00 9% 9% 10,000.00\nSub Total 10,000.00\nCGST9 (9%) 900.00\nSGST9 (9%) 900.00\nTotal ₹11,800.00\nBalance Due ₹11,800.00`);
assert.deepEqual([f.supplier, f.invoiceId, core.isoDate(f.date), f.orderId, f.subtotal, f.tax, f.total], ['Shree Balaji Traders', 'SBT/2627/0452', '2026-12-05', 'PO-7781', '10000', '1800', '11800']);
assert.equal(layout.wordsAmount('INR One Lakh Forty Two Thousand One Hundred Ninety and Fifty paise Only'), 14219050);
// Amounts that do not agree with each other are not guessed.
assert.equal(layout.read('Tax Invoice\nInvoice No: A-1\nSub Total 100.00\nCGST 9.00\nSGST 9.00\nTotal 500.00').total, undefined);

// 4. A bill rounded to the rupee is right; a real difference is still wrong.
const rounded = bill({ subtotal: '1003', tax: '180.54', total: '1184' });
assert(!kinds(store(rounded)).includes('invoice-math'));
assert.equal(firewall.evaluate(store(rounded), rounded.id).checks.find(check => check.name === 'Invoice totals').state, 'Verified');
for (const total of ['1185', '1183.60']) assert(kinds(store(bill({ subtotal: '1003', tax: '180.54', total }))).includes('invoice-math'), total);
assert(kinds(store(bill({ subtotal: '1003', tax: '180.54', total: '1184', currency: 'USD' }))).includes('invoice-math'));

// 5. Ordinary bills can be approved with a reason, and contradictions still cannot.
const line = { orderId: 'PO-1', sku: 'BRG-1', supplier: 'Acme Traders', currency: 'INR' };
function chain({ invoice = {}, quote = {}, more = [], accepted = '100' } = {}) {
  let next = store(make('order', { ...line, customer: 'A', quantity: '100', unitPrice: '20', date: '2026-12-01' }), make('quote', { ...line, quoteId: 'Q-1', available: '100', unitPrice: '10', fees: '0', date: '2026-12-01', ...quote }),
    make('receipt', { ...line, receiptId: 'G-1', accepted, date: '2026-12-04' }), bill({ ...line, quantity: '100', subtotal: '1000', tax: '180', total: '1180', ...invoice }), ...more);
  const saved = next.records.find(record => record.type === 'quote');
  next = firewall.approveQuote({ ...next, quoteApprovals: {} }, saved.id, { author: 'Buyer', note: 'Agreed.', revision: saved.revision });
  return { file: next, id: next.records.find(record => record.type === 'invoice').id };
}
const approve = ({ file: from, id }, extra = {}) => firewall.reviewInvoice(from, id, { author: 'Asha', note: 'Checked by phone.', status: 'Approved', signature: firewall.evaluate(from, id).signature, ...extra });
const noSpec = chain();
assert.equal(firewall.evaluate(noSpec.file, noSpec.id).state, 'Incomplete');
assert.throws(() => approve(noSpec), /requires all current checks/);
const allowed = approve(noSpec, { exception: 'yes' });
assert(firewall.evaluate(allowed, noSpec.id).approval);
assert.deepEqual(allowed.invoiceReviews[0].exceptions, ['Technical specification']);
assert(approve(chain({ more: [pay({ paymentId: 'ADV', invoiceId: 'INV-1', amount: '300', date: '02/12/2026' })] }), { exception: 'yes' }));
const priceCheck = value => firewall.evaluate(value.file, value.id).checks.find(check => check.name === 'Approved price').state;
assert.equal(priceCheck(chain({ invoice: { subtotal: '950', tax: '171', total: '1121' } })), 'Human review');
assert.equal(priceCheck(chain({ quote: { fees: '500' } })), 'Verified');
const over = chain({ invoice: { subtotal: '1100', tax: '198', total: '1298' } });
assert.equal(priceCheck(over), 'Contradictory');
assert.throws(() => approve(over, { exception: 'yes' }), /requires all current checks/);
assert.throws(() => approve(chain({ accepted: '60' }), { exception: 'yes' }), /requires all current checks/);
const rent = store(bill({ invoiceId: 'RENT-12', supplier: 'Landlord', subtotal: '10000', tax: '1800', total: '11800' }));
assert(approve({ file: { ...rent, quoteApprovals: {} }, id: rent.records[0].id }, { exception: 'yes' }));
const unread = store(bill({ invoiceId: 'RENT-13', supplier: 'Landlord' }));
assert.throws(() => approve({ file: { ...unread, quoteApprovals: {} }, id: unread.records[0].id }, { exception: 'yes' }), /requires all current checks/);
let limited = firewall.draftPolicy(noSpec.file, { amount: '100', currency: 'INR', effective: '2026-01-01', manager: 'Ravi', author: 'Meena' });
limited = firewall.publishPolicy(limited, { id: limited.invoicePolicyDraft.id, author: 'Suresh' });
assert.throws(() => approve({ file: limited, id: noSpec.id }, { exception: 'yes' }), /requires all current checks/);

// 6 and 14. GSTR-2B: unavailable credit, reverse charge, wrong tax head, headings and leading zeros.
const books = bill({ supplierGstin: seller, subtotal: '1000', cgst: '90', sgst: '90', tax: '180', total: '1180' });
const portal = (row = {}, record = books) => gst.reconcile([record], gst.parse2b(JSON.stringify({ data: { docdata: { b2b: [{ ctin: seller, trdnm: 'Acme Traders', inv: [{ inum: 'INV-1', dt: '05-12-2026', val: 1180, itcavl: 'Y', rev: 'N', items: [{ txval: 1000, cgst: 90, sgst: 90 }], ...row }] }] } } })).rows, profile).summary;
assert.deepEqual([portal().itcSafe, portal().itcAtRisk], [18000, 0]);
for (const row of [{ itcavl: 'N' }, { rev: 'Y' }, { items: [{ txval: 1000, igst: 180 }] }]) assert.deepEqual([portal(row).itcSafe, portal(row).itcAtRisk], [0, 18000], JSON.stringify(row));
assert.equal(portal({ inum: '45' }, bill({ ...books.fields, invoiceId: '0045' })).matched, 1);
assert.equal(portal({ inum: '45', dt: '05-10-2026' }, bill({ ...books.fields, invoiceId: '0045' })).matched, 0);
const csv = (heads, cells) => gst.parse2b(`GSTIN of supplier,Trade/Legal name,Invoice number,Invoice Date,Taxable Value (₹),${heads}\n${seller},Acme,INV-1,05/12/2026,1000,${cells}`);
assert.deepEqual([csv('Integrated Tax(₹),Central Tax(₹),State/UT Tax(₹)', '0,90,90').rows[0].cgst, csv('Integrated Tax(₹),Central Tax(₹),State/UT Tax(₹)', '0,90,90').rows[0].sgst], [9000, 9000]);
assert.match(csv('Tax A,Tax B', '90,90').errors[0], /No tax columns/);
assert.match(csv('Central Tax,Other', '90,90').errors[0], /State\/UT Tax column/);
assert.match(csv('Integrated Tax,Central Tax,State/UT Tax', '0,abc,90').errors[0], /could not be read/);

// 7 and 16. Tally: foreign currency is refused; cess and TCS have their own ledgers and the voucher balances.
assert.match(tally.voucherLines(bill({ subtotal: '1000', tax: '0', total: '1000', currency: 'USD' }), undefined, profile).problems.join(' '), /in USD/);
const charged = tally.voucherLines(bill({ supplierGstin: seller, subtotal: '1000', cgst: '90', sgst: '90', cess: '10', tcs: '2', total: '1192' }), undefined, profile);
assert.deepEqual(charged.problems, []);
assert.equal(charged.lines.reduce((sum, item) => sum + item.amount, 0), 0);
assert.deepEqual(charged.lines.filter(item => /Cess|TCS/.test(item.ledger)).map(item => item.amount), [-1000, -200]);
assert(!kinds(store(bill({ subtotal: '1000', tax: '180', cess: '10', tcs: '2', total: '1192' }))).includes('invoice-math'));
assert.match(tally.voucherLines(bill({ supplierGstin: seller, subtotal: '1000', cgst: '90', sgst: '90', total: '1192' }), undefined, profile).problems[0], /cess or TCS/);

// 8. An unsupported currency never stops a page.
assert.match(core.money(100, null), /currency unclear/);
const dirham = store(make('order', { ...line, quantity: '10', unitPrice: '500' }), make('quote', { ...line, quoteId: 'Q-9', unitPrice: '20', fees: '0', available: '10', currency: 'AED' }));
assert.doesNotThrow(() => { const prices = insights.prices(dirham); prices.spreads.forEach(item => insights.fmt(item.low.unit, item.low.currency)); });
assert.match(core.problems('quote', { supplier: 'A', currency: 'AED' })[0], /unclear/);

// 9. More room, with delete and archive.
assert.equal(core.RECORD_LIMIT, 15000);
const past = { ...line, orderId: 'PO-0', date: '2024-05-01' };
const aged = memory.save(chain().file, [make('order', { ...past, customer: 'A', quantity: '5' }), bill({ ...past, invoiceId: 'OLD-1', quantity: '5', subtotal: '50', tax: '9', total: '59', date: '2024-05-02' }), make('spec', { sku: 'BRG-1', weight: '50 g' })]);
assert.deepEqual(memory.archivable(aged, '2025-04-01'), []);
assert.equal(memory.archivable(aged, '2025-04-01', { includeOpen: true }).length, 2);
const closed = memory.save(aged, [make('receipt', { ...past, receiptId: 'G-0', accepted: '5', date: '2024-05-02' })]);
const finished = memory.archivable(closed, '2025-04-01');
assert.deepEqual(finished.map(id => closed.records.find(record => record.id === id).label).sort(), ['G-0', 'OLD-1', 'PO-0']);
const trimmed = memory.remove(closed, finished, { type: 'Archived' });
assert.equal(trimmed.records.length, closed.records.length - 3);
assert(trimmed.events.every(event => !finished.includes(event.id)));
assert.equal(trimmed.removals[0].count, 3);
assert.deepEqual(memory.archivable(memory.save(closed, [pay({ paymentId: 'LATE', invoiceId: 'OLD-1', amount: '59', date: '2026-12-01' })]), '2025-04-01', { includeOpen: true }), []);

// 11. The same bill sent again later under a similar number.
const repeat = (number, date, total = '11800') => kinds(store(bill({ invoiceId: 'INV-104', total: '11800', date: '01/12/2026' }), bill({ invoiceId: number, total, date }))).includes('invoice-repeat');
assert.deepEqual([repeat('INV-104A', '11/12/2026'), repeat('104', '06/12/2026'), repeat('INV-1O4', '20/12/2026'), repeat('0104', '20/12/2026', '11801')], [true, true, true, true]);
assert.deepEqual([repeat('INV-105', '11/12/2026'), repeat('INV-104A', '11/12/2026', '9000')], [false, false]);
assert(!kinds(store(bill({ invoiceId: 'RENT/2026/11', total: '500', date: '01/11/2026' }), bill({ invoiceId: 'RENT/2026/12', total: '500', date: '01/12/2026' }))).includes('invoice-repeat'));
assert.equal(engine.run('duplicate', ['Supplier: Acme\nInvoice number: INV-104\nInvoice date: 2026-12-01\nTotal: 11800', 'Acme,104,2026-12-11,11800,Paid']).title, 'Potential duplicate found');

// 12 and 13. Place of supply and mixed rates.
for (const [value, code] of [['29-Karnataka', '29'], ['Karnataka (29)', '29'], ['29 - KA', '29'], ['Jammu & Kashmir', '01'], ['New Delhi', '07'], ['Tamilnadu', '33'], ['Orissa', '21'], ['27-Karnataka', ''], ['Atlantis', '']]) assert.equal(gst.stateOf(value), code, value);
const checksOf = fields => gst.invoiceChecks(bill({ supplierGstin: seller, ...fields }), profile).checks;
const stateFor = (fields, name) => checksOf(fields).find(check => check.name === name).state;
assert.equal(stateFor({ subtotal: '1000', igst: '180', total: '1180', placeOfSupply: '29-Karnataka' }, 'Tax type'), 'ok');
assert.equal(stateFor({ subtotal: '1000', igst: '180', total: '1180', placeOfSupply: 'Atlantis' }, 'Tax type'), 'info');
assert.equal(stateFor({ subtotal: '2000', cgst: '115', sgst: '115', total: '2230' }, 'GST rate'), 'info');
assert.equal(stateFor({ subtotal: '1000', cgst: '60', sgst: '60', total: '1120' }, 'GST rate'), 'warn');
assert.equal(stateFor({ subtotal: '2000', cgst: '115', sgst: '115', total: '2230', sku: 'A-1', quantity: '2' }, 'GST rate'), 'warn');

// 15. Prices below one paisa's precision.
assert.deepEqual(core.problems('quote', { supplier: 'A', unitPrice: '0.125' }), []);
assert.equal(core.costFor(make('quote', { ...line, unitPrice: '0.125', fees: '0' }), 1000).cents, 12500);
assert.equal(core.costFor(make('quote', { ...line, unitPrice: '125000', fees: '0' }), 50000).cents, 625000000000);
assert.equal(intake.inspect({ text: 'Quote Number,Purchase Order,SKU,Supplier,Available,Unit Price,Freight,Currency\nQ-1,PO-1,BRG-1,Acme,1000,₹0.125,0,INR' }).candidates[0].record.fields.unitPrice, '0.125');
assert.equal(core.amount('0.125'), null);

// 10 and 17. Approval PINs and encrypted backups.
(async () => {
  assert.throws(() => firewall.publishPolicy(firewall.draftPolicy(memory.blank(), { amount: '100', currency: 'INR', effective: '2026-01-01', manager: 'Ravi', author: 'Amit' }), { id: 'x', author: 'Amit K' }), /different reviewer/);
  const drafted = firewall.draftPolicy(memory.blank(), { amount: '100', currency: 'INR', effective: '2026-01-01', manager: 'Ravi', author: 'Amit' });
  assert.throws(() => firewall.publishPolicy(drafted, { id: drafted.invoicePolicyDraft.id, author: 'Amit K' }), /different reviewer/);
  await assert.rejects(approvers.prepare('Asha', '12'), /6 to 12 digits/);
  const team = approvers.save(noSpec.file, await approvers.prepare('Asha Rao', '482100'));
  assert(!JSON.stringify(team.approvers).includes('482100'));
  assert.equal((await approvers.verify(team, 'asha  rao', '482100')).name, 'Asha Rao');
  await assert.rejects(approvers.verify(team, 'Ravi', '482100'), /no approval PIN/);
  for (let attempt = 0; attempt < 5; attempt += 1) await assert.rejects(approvers.verify(team, 'Asha Rao', '0000', 1000), /is wrong/);
  await assert.rejects(approvers.verify(team, 'Asha Rao', '482100', 2000), /Too many wrong PINs/);
  assert(await approvers.verify(team, 'Asha Rao', '482100', 40000));
  const { pass } = await approvers.verify(team, 'Asha Rao', '482100');
  assert.equal(approve({ file: team, id: noSpec.id }, { exception: 'yes', author: 'Asha Rao', pinPass: pass }).invoiceReviews[0].pinChecked, true);

  const open = backup.create(team, { profile });
  assert.deepEqual(backup.read(open).workspace.approvers, team.approvers);
  assert.throws(() => backup.read(open.replace(team.approvers[0].hash, '<img src=x>')), /approval PINs are unreadable/);
  await assert.rejects(backup.seal(open, 'short'), /at least 8/);
  const sealed = await backup.seal(open, 'correct horse');
  assert(backup.sealed(sealed) && !backup.sealed(open) && !sealed.includes('Acme'));
  assert.equal(await backup.unseal(sealed, 'correct horse'), open);
  await assert.rejects(backup.unseal(sealed, 'wrong horse'), /password is wrong/);
  console.log('Passed the production report regressions: separate bills, Hindi names, boxed bills, rounding, approvals with a reason, GSTR-2B, Tally, currencies, archive, repeat bills, states, rates, small prices, PINs and encrypted backups.');
})().catch(error => { console.error(error); process.exitCode = 1; });

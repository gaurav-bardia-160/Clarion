'use strict';

const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'intake', 'memory', 'sourcing', 'actions', 'handover', 'my-work', 'commitments', 'firewall', 'automation-policy', 'transactions', 'documents', 'accounting']) require(`../dist/${name}.js`);
const { RelayImpact: core, RelayMemory: memory, RelayCommitments: commitments, RelayFirewall: firewall, RelayIntake: intake, RelayMyWork: work } = globalThis;
const source = { orderId: 'JE-917', sku: 'CAP-A6', supplier: 'Trellis Machining Ltd.', currency: 'USD', date: '2026-12-08' };
const record = (kind, fields) => core.makeRecord(kind, { ...source, ...fields }, 'Test source');
const order = record('order', { customer: 'Fieldstone Assembly', quantity: '10', unitPrice: '19.75' });
const quote = record('quote', { quoteId: 'J-Q7', unitPrice: '12.50', fees: '5', available: '20', width: '5 cm' });
const invoice = record('invoice', { invoiceId: 'J-94', quoteId: 'J-Q7', quantity: '10', subtotal: '130.00', tax: '12', total: '142.00' });
const spec = record('spec', { title: 'Cap A6', width: '50 mm' });
const receipt = record('receipt', { receiptId: 'J-R7', accepted: '8', rejected: '0' });
const approve = (file, id, status = 'Approved') => firewall.reviewInvoice(file, id, { author: 'Finance reviewer', note: 'Checked source documents.', signature: firewall.evaluate(file, id).signature, status });
const check = (file, name) => firewall.evaluate(file, invoice.id).checks.find(item => item.name === name);
const blank = memory.blank();
let file = memory.save(blank, [order, quote, invoice, spec]);
assert.equal(check(file, 'Missing goods receipt').state, 'Incomplete');
assert.equal(check(file, 'Approved price').state, 'Incomplete');
assert.throws(() => approve(file, invoice.id), /requires all current checks/);
file = memory.approve(file, spec.id, 'Engineer', 'Named baseline.');
file = firewall.approveQuote(file, quote.id, { author: 'Buyer', note: 'Agreed terms.', revision: 1 });
file = memory.save(file, [receipt, record('receipt', { receiptId: 'OTHER-VENDOR', supplier: 'Unrelated', accepted: '0', rejected: '100' }),
  record('receipt', { receiptId: 'OTHER-SKU', sku: 'CAP-A7', accepted: '100' })]);
assert.equal(check(file, 'Billed units exceed recorded acceptance').state, 'Contradictory');
let raw = core.assess(file.records, file.events, file.decisions, file.reviewHistory).issues.find(item => item.kind === 'receipt-billing-gap');
assert.equal(raw.exposure.cents, 2600);
const held = approve(file, invoice.id, 'Held');
const secondReceipt = record('receipt', { receiptId: 'J-R8', accepted: '2' });
file = memory.save(held, [secondReceipt, secondReceipt]);
assert.equal(firewall.evaluate(file, invoice.id).state, 'Verified');
assert.equal(core.assess(file.records, file.events).receivingByOrder.get(order.id).find(row => row.supplier === source.supplier).accepted, 10);
const baseline = structuredClone(file);
const sim = firewall.simulateOrder(file, invoice.id, 7);
assert.equal(sim.state, 'Contradictory');
assert.equal(sim.valueChange.cents, -5925);
assert(sim.newIssues.some(item => item.kind === 'excess-billed'));
assert.deepEqual(file, baseline);

const allowed = approve(file, invoice.id);
assert(allowed.invoiceReviews.some(item => item.status === 'Held'));
assert(firewall.evaluate(allowed, invoice.id).approval);
const voucher={id:invoice.id,number:'J-94',ledger:source.supplier,revision:1,approved:firewall.evaluate(allowed,invoice.id).approval.at,author:'Ledger checker',confirm:'on'};
const batch=ClareonAccounting.voucher(allowed,voucher);
assert.equal(batch.rows[1][7],'142.00');
assert.throws(()=>ClareonAccounting.voucher(batch.file,voucher),/already/);
const legacyVoucher={...batch.file.purchaseExports[0],id:'seen-on-other-import',key:JSON.stringify([source.supplier,' Ｊ-９４ '])};
assert.throws(()=>ClareonAccounting.voucher({...batch.file,purchaseExports:[legacyVoucher]},voucher),/already/);
assert.throws(()=>ClareonAccounting.voucher(allowed,{...voucher,ledger:'Trellis'}));
assert.throws(()=>ClareonAccounting.voucher(held,voucher));
const restore=JSON.parse(JSON.stringify(batch.file));
assert.throws(()=>ClareonAccounting.voucher(restore,voucher),/already/);
assert.throws(()=>ClareonAccounting.voucher(restore,{...voucher,number:'J-94b'}));
assert.deepEqual(ClareonAccounting.voucher(allowed,voucher).rows,batch.rows);
const repeatTable=ClareonAccounting.map({name:'repeat.csv',text:'Voucher Number,Party Name,Currency,Amount\nJ-94,Trellis Machining Ltd.,USD,142.00\nＪ-９４,Trellis Machining Ltd.,USD,145.00'});
assert(ClareonAccounting.compare(restore,repeatTable,{...repeatTable.suggested,direction:'Purchase'}).every(r=>r.status==='Duplicate ledger reference'));
assert.throws(()=>ClareonAccounting.compare(restore,repeatTable,{...repeatTable.suggested,party:'00',direction:'Purchase'}));
console.log('Interrupted export retry, restored replay, edited voucher and ambiguous mapping passed.');
console.log('Passed approved purchase interchange, party checks and repeat export denial.');
const stale = memory.save(allowed, [record('quote', { ...quote.fields, unitPrice: '12.75' })]);
assert.equal(check(stale, 'Approved price').state, 'Incomplete');
assert.equal(firewall.evaluate(stale, invoice.id).approval, undefined);
const ledger = globalThis.ClareonAccounting.map({name:'purchases.csv',text:'Voucher Number,Party Name,Currency,Amount\nJ-94,Trellis Machining Ltd.,USD,142.00'});
const reconcile = current => globalThis.ClareonAccounting.compare(current,ledger,{...ledger.suggested,direction:'Purchase'})[0].status;
assert.equal(reconcile(allowed),'Matches approved invoice');
assert.equal(reconcile(stale),'Totals agree · review approval');
const paid = memory.save(allowed, [record('payment', { invoiceId: invoice.label, amount: '142', status: 'Settled', paymentId: 'J-T91' })]);
assert.equal(check(paid, 'Prior payments').state, 'Human review');
assert.equal(firewall.evaluate(paid, invoice.id).approval, undefined);

const foreignTax = memory.save(allowed, [record('invoice', { ...invoice.fields, tax: 'EUR 12' })]);
assert.equal(core.declaredCurrency(foreignTax.records.find(item => item.id === invoice.id).fields), null);
assert.equal(check(foreignTax, 'Invoice totals').state, 'Incomplete');
assert.throws(() => approve(foreignTax, invoice.id), /requires all current checks/);
const foreign = record('payment', { invoiceId: invoice.label, amount: 'EUR 142', currency: '', status: 'Settled', paymentId: 'J-T92' });
const assess = file => core.assess(file.records, file.events, file.decisions, file.reviewHistory);
assert(assess(memory.save(allowed, [foreign])).issues.some(item => item.kind === 'payment-currency'));
const reversed = memory.save(allowed, [record('payment', { ...foreign.fields, status: 'Reversed', currency: 'EUR' })]);
assert(!assess(reversed).issues.some(item => item.kind === 'payment-currency'));
assert.equal(firewall.evaluate(reversed, invoice.id).state, 'Verified');
const encodedInvoice = record('invoice', { ...invoice.fields, subtotal: 'USD 130.00', total: 'USD 142.00', currency: '' });
const encodedCurrencies = memory.save(blank, [encodedInvoice, foreign]);
assert(assess(encodedCurrencies).issues.some(item => item.kind === 'payment-currency'));

const freeInvoice = record('invoice', { invoiceId: 'FREE-1', subtotal: '0', tax: '0', total: '0' });
const mistakenPayment = record('payment', { invoiceId: freeInvoice.label, amount: '8.25', paymentId: 'FREE-PAY', status: 'Settled' });
const queuedPayment = record('payment', { invoiceId: freeInvoice.label, amount: '1.75', paymentId: 'FREE-QUEUE', status: 'Scheduled' });
const freeFindings = assess(memory.save(blank, [freeInvoice, mistakenPayment, queuedPayment])).issues;
assert.equal(freeFindings.find(item => item.kind === 'paid-excess')?.exposure.cents, 825);
assert.equal(freeFindings.find(item => item.kind === 'pending-excess')?.exposure.cents, 175);

const draft = firewall.draftPolicy(file, { amount: '100', currency: 'USD', effective: '2026-12-01', manager: 'A. Green', author: 'Buyer' });
assert.throws(() => firewall.publishPolicy(draft, { id: draft.invoicePolicyDraft.id, author: ' buyer ' }), /different reviewer/);
const policy = firewall.publishPolicy(draft, { id: draft.invoicePolicyDraft.id, author: 'Supervisor' });
const foreignPolicyDraft=firewall.draftPolicy(policy,{amount:'555',currency:'INR',effective:'2026-12-02',manager:'Other',author:'Buyer'});
const mixedPolicies=firewall.publishPolicy(foreignPolicyDraft,{id:foreignPolicyDraft.invoicePolicyDraft.id,author:'Other reviewer'});
assert(firewall.evaluate(mixedPolicies,invoice.id).needsManager);
assert.equal(firewall.evaluate(mixedPolicies,invoice.id).manager,'A. Green');
const laterPolicyDraft=firewall.draftPolicy(mixedPolicies,{amount:'555',currency:'USD',effective:'2027-12-02',manager:'Future',author:'Buyer'});
assert.equal(firewall.evaluate(firewall.publishPolicy(laterPolicyDraft,{id:laterPolicyDraft.invoicePolicyDraft.id,author:'Supervisor'}),invoice.id).manager,'A. Green');
console.log('Effective threshold preserved across currencies and later policies.');
const managerCheck = firewall.evaluate(policy, invoice.id);
assert.equal(managerCheck.state, 'Human review');
const signed = firewall.managerReview(policy, invoice.id, { author: 'a. green', note: 'Agreed.', base: managerCheck.base });
assert.equal(firewall.evaluate(signed, invoice.id).state, 'Verified');
assert(approve(signed, invoice.id).invoiceReviews.at(-1).status === 'Approved');

const message = 'I will reduce the next invoice for JE-917 by $8. Please leave the delivery box at the door.';
const promise = { kind: 'Discount', summary: 'Reduce the next invoice by $8.', quote: 'I will reduce the next invoice for JE-917 by $8.', author: 'Buyer',
  supplier: source.supplier, orderId: source.orderId, due: '2026-12-09', messageDate: '2026-12-07', source: message };
const tracked = commitments.save(file, promise);
assert.equal(commitments.build(tracked, '2026-12-11')[0].status, 'Overdue');
assert.equal(check(tracked, 'Unverified supplier commitment').state, 'Potential risk');
const commitment = commitments.build(tracked)[0];
assert.throws(() => commitments.update(tracked, commitment.id, { revision: 1, status: 'Fulfilled', author: 'Buyer', note: 'Done.' }), /matching receipt or invoice/);
const revised = commitments.update(tracked, commitment.id, { revision: 1, status: 'Fulfilled', author: 'Buyer', note: 'Agreed invoice credit is recorded.', evidenceId: invoice.id });
assert.equal(commitments.build(revised)[0].status, 'Fulfilled');
assert.equal(commitments.build(memory.save(revised, [record('invoice', { ...invoice.fields, total: '140' })]))[0].status, 'Evidence changed');
assert.equal(commitments.candidates({ items: [promise, { ...promise, quote: 'I invented this.' }] }, message).length, 1);

const note = intake.inspect({ name: 'warehouse.csv', text: 'Goods receipt number,Purchase order,SKU,Supplier,Accepted units,Rejected units,Delivery date\nR-821,JE-917,CAP-A6,Trellis Machining,9,1,2026-12-08' });
assert.equal(note.kind, 'receipt');
assert.equal(note.candidates[0].record.fields.accepted, '9');
assert.equal(intake.inspect({ name: 'bank receipt.txt', text: 'Bank transfer receipt\nInvoice reference: JE-221\nPayment reference: TX-9352\nPaid amount: USD 25.49\nPayment status: Settled' }).kind, 'payment');
const demo = memory.example({ team: true });
assert.equal(work.build(demo, { person: 'mira shah' }).assigned.length, 1);
assert.equal(work.build(demo, { person: 'Mira Shah' }).incoming.length, 1);

async function modelAdapter() {
  const commands = ['We will credit $8 on JE-917.', 'हम अगले बिल में ₹800 कम करेंगे।', 'અમે આવતા બિલમાં ₹૮૦૦ ઓછા કરીશું.'];
  for (const [index, source] of commands.entries()) {
    const calls = [];
    const rows = [{ ...promise, quote: source, due: '' }, { ...promise, quote: 'Invented supporting text' }];
    const result = await commitments.extract(source,'2026-12-08',async text=>{
      calls.push(text);
      return {items:rows};
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].quote, commands[index]);
    assert.deepEqual(calls,[source]);
  }
  await assert.rejects(commitments.extract(commands[0],''), /Local provider unavailable/);
}

modelAdapter().then(() => {
  console.log('Passed pre-approval blocking, exact receipt matching, evidence invalidation, policy sign-off, non-mutating simulation, commitments, employee worklists, and local model adapter validation.');
}).catch(error => { console.error(error); process.exitCode = 1; });

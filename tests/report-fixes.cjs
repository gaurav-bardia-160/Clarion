'use strict';

// One regression check for each bug in the December 2026 deep test report. The letters match its issue list.
const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'intake', 'memory', 'sourcing', 'firewall', 'actions', 'handover', 'commitments', 'suppliers', 'attention', 'gst', 'einvoice', 'insights', 'tally', 'ask', 'automation-policy', 'backup']) {
  require(`../dist/${name}.js`);
}
const { RelayImpact: core, RelayIntake: intake, RelayMemory: memory, ClarionGst: gst, ClarionEInvoice: einvoice, ClarionTally: tally,
  ClarionAsk: ask, RelayAutomationPolicy: policy, ClarionBackup: backup } = globalThis;
const profile = { gstin: '27AAECS4821F1ZH' };
const seller = '27AAFCI7403K1ZF';
const bill = fields => core.makeRecord('invoice', { invoiceId: 'IND-845', supplier: 'Indigo Moulding', supplierGstin: seller, date: '12/12/2026', ...fields });
const warnings = record => gst.invoiceChecks(record, profile).checks.filter(check => check.state === 'warn').map(check => check.name);
const fieldsOf = (text, kind = 'invoice') => intake.inspect({ text }, kind).candidates[0].record.fields;

// A1. Tax inside itms[].itm_det, and a layout that cannot be read.
const nested = (items, extra = {}) => ({ data: { gstin: profile.gstin, rtnprd: '122026', docdata: { b2b: [{ ctin: seller, trdnm: 'Indigo Moulding',
  inv: [{ inum: 'IND-845', dt: '12-12-2026', val: 731.6, itcavl: 'Y', itms: items }] }], ...extra } } });
const portal = nested([{ num: 1, itm_det: { rt: 18, txval: 620, iamt: 0, camt: 55.8, samt: 55.8, csamt: 0 } }]);
const file = gst.parse2b(JSON.stringify(portal));
assert.deepEqual([file.rows[0].taxable, file.rows[0].igst, file.rows[0].cgst, file.rows[0].sgst], [62000, 0, 5580, 5580]);
const booked = bill({ subtotal: '620', cgst: '55.8', sgst: '55.8', tax: '111.6', total: '731.6' });
const match = gst.reconcile([booked], file.rows, profile);
assert.equal(match.results[0].status, 'matched');
assert.deepEqual([match.summary.itcSafe, match.summary.itcAtRisk], [11160, 0]);
assert.match(gst.parse2b(JSON.stringify(nested([{ num: 1, detail: { integrated: 111.6 } }]))).errors[0], /could not be read for IND-845/);
const credits = gst.parse2b(JSON.stringify(nested(portal.data.docdata.b2b[0].inv[0].itms, { cdnr: [{ ctin: seller, nt: [{ ntnum: 'CN-1', typ: 'C', val: 118, items: [{ txval: 100, cgst: 9, sgst: 9 }] }] }] })));
assert.match(credits.notes[0], /1 credit note with ₹18 of GST/);

// A2. Anyone can make a QR token, so its contents are never shown as confirmed and bad documents cannot be saved.
const token = data => { const part = value => Buffer.from(JSON.stringify(value)).toString('base64url'); return `${part({ alg: 'RS256' })}.${part({ data: JSON.stringify(data), iss: 'attacker.example' })}.ZmFrZQ`; };
const good = { SellerGstin: seller, BuyerGstin: profile.gstin, DocNo: 'FORGED-1', DocTyp: 'INV', DocDt: '01/12/2026', TotInvVal: 118, Irn: 'a'.repeat(64) };
const inspect = (change, records = []) => einvoice.inspect(einvoice.decode(token({ ...good, ...change })), records, profile);
assert.equal(inspect({}).verified, false);
assert.equal(inspect({}).checks.find(check => /IRN/.test(check.text)).state, 'info');
assert.deepEqual(inspect({}).blockers, []);
assert.equal(inspect({ TotInvVal: 118.00000000000001 }).fields.total, '118');
for (const [change, reason] of [[{ DocTyp: 'CRN', TotInvVal: -118 }, /credit note/], [{ TotInvVal: -118 }, /not a positive amount/], [{ TotInvVal: 'abc' }, /not a positive amount/],
  [{ TotInvVal: null }, /not a positive amount/], [{ DocDt: '99/99/9999' }, /not a real date/], [{ DocNo: '' }, /number is missing/]]) assert(inspect(change).blockers.some(text => reason.test(text)), String(reason));
const typed = core.makeRecord('invoice', { invoiceId: 'FORGED-1', supplier: 'Indigo Moulding', supplierGstin: seller, total: '118', date: '1/12/2026' });
assert.deepEqual(inspect({}, [typed]).comparison.differences, []);

// A3. Half of a CGST and SGST pair.
for (const half of [{ cgst: '90' }, { sgst: '90' }, { cgst: '90', sgst: '0' }]) {
  const record = bill({ subtotal: '1000', tax: '90', total: '1090', ...half });
  assert(warnings(record).includes('Tax type'));
  assert.match(tally.voucherLines(record, undefined, profile).problems[0], /other half/);
}
assert.deepEqual(warnings(bill({ subtotal: '1000', cgst: '90', sgst: '90', tax: '180', total: '1180' })), []);

// A4. A space before a quoted cell.
const csv = 'Invoice Number,Supplier,Invoice Date,Subtotal,Tax,Invoice Total\n';
const spaced = fieldsOf(`${csv}I-1, "Acme, Pvt Ltd",01/12/2026,100,18,118`);
assert.deepEqual([spaced.supplier, spaced.date, spaced.subtotal, spaced.tax, spaced.total], ['Acme, Pvt Ltd', '01/12/2026', '100', '18', '118']);
assert.equal(fieldsOf(`${csv}I-1,"Acme ""Best"" Ltd" ,01/12/2026,100,18,118`).supplier, 'Acme "Best" Ltd');

// B1 and B2. Spreadsheet noise is removed; values the app cannot use are reported before saving.
const row = cells => fieldsOf(csv + cells);
assert.equal(row('I-1,Acme,01/12/2026,100,18,118.5600000000001').total, '118.56');
assert.equal(row('I-1,Acme,01/12/2026,100,18,1.185600000000001E2').total, '118.56');
const problems = cells => core.problems('invoice', row(cells)).join(' ');
assert.match(problems('I-1,Acme,01/12/2026,100,18,118.567'), /Invoice total “118.567” cannot be read/);
assert.match(problems('I-1,Acme,01/12/2026,-100,-18,-118'), /credit notes/);
assert.match(problems('I-1,Acme,12/31/2026,100,18,118'), /12\/31\/2026.*cannot be read/);
assert.equal(problems('I-1,Acme,31/12/2026,100,18,118'), '');
assert.deepEqual(core.gaps('invoice', row('I-1,Acme,,100,18,')).length, 2);
const currency = (code, total) => fieldsOf(`Invoice Number,Supplier,Currency,Invoice Total,Invoice Date\nI-1,Acme,${code},${total},01/12/2026`);
assert.match(core.problems('invoice', currency('ABC', '118'))[0], /“ABC” is unclear/);
assert.match(core.problems('invoice', currency('XYZ', 'USD 118'))[0], /unclear/);
assert.match(core.problems('invoice', currency('EUR', 'USD 118'))[0], /unclear/);
assert.equal(currency('Rs.', '118').currency, 'INR');
assert.deepEqual(core.problems('invoice', currency('USD', 'USD 118')), []);

// B3. One date reader everywhere, with real calendar dates only.
for (const value of ['31/02/2026', '2026-13-45', '12/31/2026', '12/12-2026']) {
  assert.equal(core.date(value), null, value);
  assert.equal(gst.isoDate(value), value);
}
for (const value of ['1/12/2026', '01-12-26', '1 Dec 2026', '1st December 2026', 'Dec 1, 2026', '2026-12-01']) assert.equal(core.isoDate(value), '2026-12-01', value);

// B4. Clearing a field in the edit form removes it and records that it was cleared. A later import that lacks the field keeps it.
const first = memory.save(memory.blank(), [bill({ total: '118', hsn: '1111' })]);
const cleared = memory.save(first, [bill({ total: '118', hsn: '' })], { replace: true });
assert.equal(cleared.records[0].fields.hsn, undefined);
assert.deepEqual(cleared.events.at(-1).changed, ['hsn']);
assert.equal(memory.save(first, [bill({ total: '120' })]).records[0].fields.hsn, '1111');

// B5. Dates, repeated rows and look-alike numbers in GSTR-2B.
const portalRow = change => ({ ...file.rows[0], ...change });
assert.match(gst.reconcile([booked], [portalRow({ date: '2025-01-01' })], profile).results[0].diffs[0], /Invoice date 2026-12-12 in books, 2025-01-01/);
assert.equal(gst.reconcile([booked], [portalRow({ date: '2026-12-14' })], profile).results[0].status, 'matched');
const repeated = gst.reconcile([booked], [portalRow({}), portalRow({})], profile).summary;
assert.deepEqual([repeated.notInBooks, repeated.itcUnbooked], [0, 0]);
const alike = gst.reconcile([bill({ invoiceId: 'INV-12', total: '118' })], [portalRow({ invoiceNo: 'INV-1/2' }), portalRow({ invoiceNo: 'INV-12' })], profile);
assert.equal(alike.results[0].row.invoiceNo, 'INV-12');

// B6. Same reference, different document: warn before the first one is overwritten.
assert.match(core.differentDocument(bill({ total: '118' }), bill({ total: '500', date: '1/3/2026' })), /different date and total/);
assert.equal(core.differentDocument(bill({ total: '118' }), bill({ total: '120' })), '');
const order = customer => core.makeRecord('order', { orderId: 'PO1', sku: 'A', customer });
assert.match(core.differentDocument(order('Harbour'), order('Meridian')), /different customer/);

// B7. State codes, rate tolerance and wording.
assert.deepEqual(['77', '7', '00', '27'].map(gst.stateOf), ['', '07', '', '27']);
assert(warnings(bill({ subtotal: '1000', tax: '179', total: '1179' })).includes('GST rate'));
assert.deepEqual(warnings(bill({ subtotal: '1002.22', cgst: '90', sgst: '90', tax: '180', total: '1182.22' })), []);
assert.match(gst.invoiceChecks(bill({ subtotal: '1000', tax: '180', total: '1180.50' }), profile).checks.find(check => check.name === 'Tax totals').detail, /within ₹1 of/);
assert.equal(gst.invoiceChecks(bill({ subtotal: '1000', tax: '180', total: '1180', buyerGstin: '29AAECS4821F1ZD' }), profile).itc, 0);

// B8. Nothing to post, or a negative total.
assert.match(tally.voucherLines(bill({ subtotal: '0', tax: '0', total: '0' }), undefined, profile).problems[0], /zero/);
assert.match(tally.voucherLines(bill({ subtotal: '-100', tax: '-18', total: '-118' }), undefined, profile).problems[0], /Credit notes/);

// Taxable value, CGST, SGST and total printed on one line keep the whole tax.
for (const line of ['Taxable value 1000.00 CGST 90.00 SGST 90.00 Total 1180.00', 'Taxable value: 1000.00 CGST 9%: 90.00 SGST 9%: 90.00 Total: 1180.00',
  'Taxable value 1000.00  CGST @9% 90.00  SGST @9% 90.00  Total 1180.00', 'Taxable value 1000.00, CGST Rs. 90.00, SGST Rs. 90.00, Total 1180.00']) {
  const read = fieldsOf(`Tax invoice\nSupplier: Acme Ltd\nInvoice no: A-1\nInvoice date: 12/12/2026\n${line}`);
  assert.deepEqual([read.subtotal, read.tax, read.cgst, read.sgst, read.total].map(core.amount), [100000, 18000, 9000, 9000, 118000], line);
}
assert.equal(fieldsOf('Supplier: Acme Ltd\nInvoice no: A-1\nSubtotal: 1000\nCGST + SGST 180\nTotal: 1180').sgst, undefined);

// C1. A backup restores exactly what was saved, and a damaged or foreign file changes nothing.
const work = memory.example({ team: true });
const saved = backup.create(work, { profile: { gstin: profile.gstin, businessName: 'Example' }, ledgers: { purchase: 'Purchases' }, language: 'hi' });
const opened = backup.read(saved);
assert.deepEqual(opened.workspace, JSON.parse(JSON.stringify(work)));
assert.deepEqual(opened.settings, { profile: { gstin: profile.gstin, businessName: 'Example' }, ledgers: { purchase: 'Purchases' }, language: 'hi' });
assert.deepEqual({ ...backup.compare(first, opened.workspace), removed: 0 }, { now: 1, backup: work.records.length, added: work.records.length, changed: 0, removed: 0 });
assert.equal(backup.replace({ version: 90 }, opened.workspace).version, 91);
const damaged = change => { const copy = JSON.parse(saved); change(copy); return () => backup.read(JSON.stringify(copy)); };
assert.throws(() => backup.read('not json'), /not a Clarion backup/);
assert.throws(() => backup.read('{"records":[]}'), /not a Clarion backup/);
assert.throws(damaged(copy => { copy.workspace.schema = 99; }), /different version/);
assert.throws(damaged(copy => { copy.workspace.records[0].type = 'constructor'; }), /unknown type/);
assert.throws(damaged(copy => { copy.workspace.records[0].fields.quantity = { a: 1 }; }), /unreadable fields/);
assert.throws(damaged(copy => { copy.workspace.records[0].revision = '1"><img src=x>'; }), /revision number/);
assert.throws(damaged(copy => { copy.workspace.records.push(copy.workspace.records[0]); }), /repeated/);
assert.throws(damaged(copy => { copy.workspace.events = {}; }), /events is unreadable/);
assert.throws(damaged(copy => { copy.workspace.automation = { inbox: 'x' }; }), /automation is unreadable/);
assert.throws(damaged(copy => { copy.workspace.automation = { runs: [{ saved: '<meta http-equiv="refresh" content="0;url=https://example.com">' }] }; }), /import count/);
assert.doesNotThrow(damaged(copy => { copy.workspace.automation = { runs: [{ saved: 1, review: 0, duplicates: 0, unchanged: 0, errors: 0 }] }; }));

// C2. The same workspace is assessed once, and a changed one is assessed again.
const assessment = state => core.assess(state.records, state.events, state.decisions, state.reviewHistory);
assert.equal(assessment(work), assessment(work));
assert.notEqual(assessment(work), assessment(memory.save(work, [bill({ total: '5' })])));

// C3. Damaged queue entries go to review instead of stopping the whole batch.
for (const entry of [null, { analysis: null }, { analysis: { candidates: [null, {}] } }]) assert.equal(policy.route([entry], []).review.length, 1);

// D1. Figures the local model invents are called out.
(async () => {
  const reply = content => async url => ({ ok: true, json: async () => url.endsWith('/api/tags') ? { models: [{ name: 'qwen2.5:1.5b' }] } : { message: { content } } });
  const invented = await ask.local('How are my suppliers doing?', work, {}, reply('You owe ₹98,765 to Peak Components.'));
  assert.match(invented.note, /Do not rely on this answer: 98,765 is not in your records/);
  const real = JSON.stringify(ask.facts(work)).match(/₹([\d,]{5,})/)[0];
  assert.deepEqual((await ask.local('How are my suppliers doing?', work, {}, reply(`Caught ${real}.`))).unsupported, []);
  console.log('Passed the deep test report regressions: GSTR-2B layouts, e-invoice trust, tax halves, CSV quoting, amounts, dates, look-alike documents, Tally limits, backup and restore, and model figures.');
})().catch(error => { console.error(error); process.exitCode = 1; });

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47888';
const url = `http://127.0.0.1:${port}/`;
const executable = process.argv[2] ?? join(__dirname, '../outputs/Clareon-Offline.exe');
function start() { return spawn(executable, ['--no-browser', '--workspace-port', port], { windowsHide: true, stdio: 'ignore' }); }
async function stop(process) { if (process.exitCode === null) { const done = once(process, 'exit'); process.kill(); await done; } }
async function ready(process) {
  for (let attempt = 0; attempt < 45; attempt += 1) {
    if (process.exitCode !== null) throw new Error(`Clareon stopped with code ${process.exitCode}.`);
    try { if ((await fetch(url, { signal: AbortSignal.timeout(650) })).ok) return; } catch { /* Starting. */ }
    await delay(160);
  }
  throw new Error('Clareon did not start.');
}

(async () => {
  let server = start(), browser, page;
  try {
    await ready(server);
    browser = await chromium.launch({ executablePath: process.env.CLAREON_CHROME_PATH || process.env.RELAY_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const unexpected = [];
    await context.route('**/*', request => request.request().url().startsWith(url) || /^(?:blob|data):/.test(request.request().url())
      ? request.continue() : (unexpected.push(request.request().url()), request.abort()));
    page = await context.newPage(); page.setDefaultTimeout(12000);
    page.on('pageerror', error => unexpected.push(error.message));
    const btn=name=>page.getByRole('button',{name,exact:true});
    await page.goto(url+'#records');
    await page.getByRole('heading',{name:'Business records',exact:true}).waitFor();
    await page.evaluate(async()=>{
      const m=RelayMemory, r=RelayImpact.makeRecord;
      const fields={orderId:'M-220',sku:'B-361',currency:'USD'};
      const q=r('quote',{...fields,supplier:'Inlet Tools',quoteId:'XA-12',unitPrice:'12.00',fees:'1.00',available:'6',validThrough:'2099-12-20'});
      const saved=m.save({...m.blank(),seller:{name:'Cairn House',address:'4 Test Lane',tax:'27AAFCI7403K1ZF',terms:'On receipt'}},[
        r('order',{...fields,quantity:'5',title:'Gasket',customer:'Forest Trading',unitPrice:'21.50'}),q,
        r('invoice',{...fields,invoiceId:'IT-899',supplier:'Inlet Tools',quantity:'7',subtotal:'84',tax:'0',total:'85'}),
        r('payment',{paymentId:'G-110',invoiceId:'IT-899',supplier:'Inlet Tools',amount:'86',currency:'USD',status:'Settled'})
      ]);
      await m.write('work',()=>RelayFirewall.approveQuote(saved,q.id,{revision:1,author:'Lorraine',note:'Checked'}));
    });
    await page.reload();
    await page.goto(url+'#overview');
    const first=page.locator('.attention-row').first();
    await page.locator('#decision-focus').selectOption('unresolved');
    await page.getByText(/Nothing needs attention/).waitFor();
    await page.locator('#decision-focus').selectOption('unassigned');
    await first.locator('.decision-detail summary').click();
    assert(await first.locator('.decision-finding').count()>=2);
    await first.getByRole('button',{name:'Trace transaction'}).click();
    await page.getByRole('heading',{name:'Supporting records'}).waitFor();
    const pick=async text=>{
      const choice=page.locator('#transaction-source option').filter({hasText:text}).first();
      await page.locator('#transaction-source').selectOption(await choice.getAttribute('value'));
    };
    const approve=async()=>{
      await btn('Save draft for review').click();
      await page.getByLabel('Document reviewer').waitFor();
      if(await page.locator('input[name=verifiedTax]').count())await page.locator('input[name=verifiedTax]').check();
      await page.getByLabel('Document reviewer').fill('Reviewer');
      await btn('Approve document').click();
      await btn('Print / Save PDF').waitFor();
    };
    await pick('XA-12');
    await btn('Draft purchase order').click();
    await page.getByLabel('Tax %').fill('5');
    await approve();
    assert.match(await page.locator('.print-document').first().textContent(),/64/);
    await page.emulateMedia({media:'print'});
    assert((await page.pdf({format:'A4'})).length>10000);
    await page.emulateMedia({media:'screen'});
    await page.goto(url+'#transactions');
    await pick('Forest Trading');
    await btn('Draft customer quotation').click();
    await page.getByLabel('Tax %').fill('10');
    await page.getByLabel('Valid through').fill('2099-10-15');
    await approve();
    await btn('Create invoice from quotation').click();
    await page.getByLabel('Invoice date').waitFor();
    assert.equal(await page.getByLabel('Tax %').inputValue(),'10');
    const filled=await page.locator('.document-editor input:not([type=checkbox]),.document-editor select').evaluateAll(fields=>[fields.filter(e=>e.value).length,fields.length]);
    console.log('Invoice fields populated from order, company and reviewed quotation',filled);
    await approve();
    const invoices=await page.evaluate(async()=>ClareonDocuments.current(await RelayMemory.load('work')).filter(d=>d.kind==='Sales invoice'));
    assert.equal(invoices[0].totals.total,11825);
    await page.locator('summary').filter({hasText:'Payment status'}).click();
    await page.getByLabel(/Received to date/).fill('18.24');
    await page.getByLabel('Checked by').fill('Nisha');
    await page.getByLabel('Ledger evidence').fill('Synthetic ledger row 18');
    await btn('Confirm payment status').click();
    await btn('Prepare payment statement').click();
    await approve();
    assert.match(await page.locator('.print-document').first().textContent(),/100\.01/);
    await page.getByText('Company message wording',{exact:true}).click();
    await page.getByLabel('Company signature').fill('Cairn orders team');
    await btn('Save wording').click();
    await page.getByText(/Wording saved/).first().waitFor();
    await page.goto(url+'#overview');
    await page.locator('#decision-focus').selectOption('');
    await page.goto(url+'#records');
    await page.locator('summary').filter({hasText:'Company operating rules'}).click();
    await page.getByLabel(/Flag active order lines/).check();
    await btn('Test against saved history').click();
    await page.getByText('Policy preview only').waitFor();
    assert(!await page.evaluate(async()=> (await RelayMemory.load('work')).operatingRules));
    await page.getByLabel('Rule author').fill('Kira');
    await page.getByLabel('Reason for change').fill('Confirm order changes');
    await btn('Activate operating rules').click();
    await page.getByText(/Operating rules activated/).first().waitFor();
    await page.goto(url+'#overview');
    await btn('Draft confirmation').click();
    assert.match(await page.locator('#letter-body').inputValue(),/Cairn orders team/);
    await approve();
    await page.getByText('Record confirmation evidence',{exact:true}).click();
    await page.getByLabel('Verified by').fill('Tara');
    await page.getByLabel('External message reference').fill('Inbox entry #132');
    await btn('Save confirmation evidence').click();
    await page.getByText(/Confirmation recorded for this order/).waitFor();
    await page.goto(url+'#overview');
    await page.locator('.attention-row').first().waitFor();
    assert.equal(await btn('Draft confirmation').count(),0);
    console.log('Passed rule preview and confirmation with separate evidence.');
    await page.keyboard.press('Control+k');
    const finder=page.getByRole('dialog',{name:'Search workspace'});
    const searchStart=performance.now();
    await finder.getByRole('searchbox').fill('document: customer bill');
    await finder.getByRole('link',{name:/SI-00001/}).first().waitFor();
    await finder.getByRole('searchbox').fill('document: CQ-00001');
    await finder.getByRole('link',{name:/CQ-00001/}).waitFor();
    console.log('Small synthetic workspace, browser input through visible result',Math.round(performance.now()-searchStart),'ms');
    await finder.getByRole('link',{name:/CQ-00001/}).click();
    await page.locator('.print-document').first().getByText(/Customer quotation/).first().waitFor();
    await page.goto(url+'#transactions');
    await pick('Forest Trading');
    await page.locator('#timeline-scope').selectOption('customer');
    await page.getByText(/Inbox entry #132/).first().waitFor();
    await page.getByText(/Inspect revision/).first().click();
    await page.setViewportSize({width:375,height:825});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    console.log('Passed scoped document search and mobile customer timeline with confirmation evidence.');
    await page.evaluate(async()=>RelayMemory.write('work',file=>RelayCommitments.save(file,{kind:'Other',summary:'Split shipment',supplier:'Inlet Tools',orderId:'M-220',source:'Please split the shipment.',quote:'split the shipment',author:'Tara'})));
    await page.goto(url+'#commitments');
    await page.reload();
    await page.locator('[data-commitment] summary').first().click();
    await btn('Draft follow-up').click();
    assert.match(await page.locator('#letter-body').inputValue(),/Split shipment/);
    await approve();
    await btn('Review commitment').click();
    await page.locator('[data-commitment][open]').waitFor();
    console.log('Passed reviewed payment statement, company wording and direct supplier follow-up.');
    assert.deepEqual(unexpected,[]);
    console.log('Passed grouped evidence, purchase PDF, customer quotation and converted invoice approvals.');
  } catch (error) {
    if (page) {
      console.error((await page.locator('main').innerText().catch(() => '')).slice(0, 5200));
      await page.screenshot({ path: join(__dirname, 'decision-ui-failure.png'), fullPage: true }).catch(() => {});
    }
    throw error;
  } finally { await browser?.close(); await stop(server); }
})().catch(error => { console.error(error); process.exitCode = 1; });

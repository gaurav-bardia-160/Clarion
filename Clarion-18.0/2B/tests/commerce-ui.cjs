const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47889';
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
      const directory=ClareonDirectory;
      const sheet={name:'start.csv',text:'Type,Name,SKU,Address,GSTIN,HSN\nCustomer,Forest Trading,,East Street,27AAFCI7403K1ZF,\nProduct,Gasket,B-361,,,1234\nSupplier,Inlet Tools,,,,'};
      const ready=directory.save(saved,directory.parse(saved,[sheet]),'Lee');
      await m.write('work',()=>RelayFirewall.approveQuote(ready,q.id,{revision:1,author:'Lorraine',note:'Checked'}));
    });
    await page.reload();
    await page.goto(url+'#documents');
    await page.getByText('Company document defaults and numbering').click();
    await page.getByLabel('Invoice prefix').fill('CNR');
    await page.getByLabel('Print layout').selectOption('Compact');
    await page.getByLabel('Document footer').fill('Warehouse 18');
    await btn('Save document defaults').click();
    await page.getByText('Document defaults saved.').first().waitFor();
    const approve=async()=>{
      await btn('Save draft for review').click();
      await page.getByLabel('Document reviewer').waitFor();
      if(await page.locator('input[name=verifiedTax]').count())await page.locator('input[name=verifiedTax]').check();
      await page.getByLabel('Document reviewer').fill('Asha');
      await btn('Approve document').click();
      await btn('Print / Save PDF').waitFor();
    };
    const startFirst=performance.now();
    await btn('Draft sales invoice').click();
    assert.equal(await page.getByLabel('Invoice number').inputValue(),'CNR-00001');
    const populated=()=>page.locator('.document-editor input:not([type=checkbox]),.document-editor select').evaluateAll(fields=>[fields.filter(e=>e.value).length,fields.length]);
    console.log('First invoice',await populated());
    await page.getByLabel('Quantity',{exact:true}).fill('2');
    await page.getByLabel('Tax %').fill('10');
    await page.getByLabel('Place of supply').fill('Harbor City');
    await approve();
    await page.locator('.compact-print').first().waitFor({state:'attached'});
    console.log('First invoice through approval ms / clicks / input fills',Math.round(performance.now()-startFirst),4,4);
    assert.match(await page.locator('.compact-print').first().textContent(),/Warehouse 18/);
    const pdf=await page.pdf({format:'A4',printBackground:true});
    assert(pdf.length>5000&&pdf.subarray(0,5).toString()==='%PDF-');
    const download=page.waitForEvent('download');await btn('Export CSV').click();
    const csv=require('node:fs').readFileSync(await (await download).path(),'utf8');
    assert(csv.includes('CNR-00001')&&csv.includes('B-361'));
    const total=await page.evaluate(async()=> (await RelayMemory.load('work')).documents.find(d=>d.number==='CNR-00001'&&d.status==='Approved').totals.total);
    assert(csv.includes((total/100).toFixed(2)));
    console.log('Configured compact invoice, footer, PDF stream and CSV number, SKU and total passed.');
    const repeatStart=performance.now();
    await btn('Bill remaining units').click();
    assert.equal(await page.getByLabel('Quantity',{exact:true}).inputValue(),'3');
    assert.equal(await page.getByLabel('Tax %').inputValue(),'10');
    assert.equal(await page.getByLabel('Place of supply').inputValue(),'Harbor City');
    console.log('Repeat prefill through three field checks (ms)',Math.round(performance.now()-repeatStart));
    console.log('Repeat partial invoice, 1 click to prefill, populated controls',await page.locator('.document-editor input:not([type=checkbox]),.document-editor select').evaluateAll(fields=>[fields.filter(e=>e.value).length,fields.length]));
    await approve();
    console.log('Remaining invoice through approval ms / clicks / input fills',Math.round(performance.now()-repeatStart),4,1);
    await page.getByText('Cancel this document',{exact:true}).click();
    await page.getByLabel(/I verified this document/).check();
    await page.getByLabel('Cancellation reviewer').fill('Asha');
    await page.getByLabel('Reason and evidence').fill('Withdrawn, ref A27');
    await btn('Confirm cancellation').click();
    await btn('Prepare replacement').click();
    assert.equal(await page.getByLabel('Invoice number').inputValue(),'CNR-00003');
    await approve();
    await page.reload();
    await page.getByText('Replaces CNR-00002',{exact:true}).first().waitFor();
    console.log('Passed numbered partial sales, cancellation and linked replacement after restart.');
    await page.getByText('Record customer return',{exact:true}).click();
    const form=page.locator('[data-business-form="returned"]');
    for (const [name,val] of Object.entries({units:'1',reason:'Scratched',author:'Ella',reference:'RET-1'})) await form.locator('[name='+name+']').fill(val);
    await btn('Record return').click();
    await btn('Prepare credit note').click();
    await approve();
    const match=page.locator('[data-business-form="reconcile"]');
    for (const [name,val] of Object.entries({amount:'23.65',reference:'GL-34',author:'Lee'})) await match.locator('[name='+name+']').fill(val);
    await btn('Match ledger entry').click();
    await page.getByText('Matched by Lee / GL-34',{exact:true}).waitFor();
    console.log('Passed customer return, note approval and external evidence match.');
    await page.goto(url+'#overview');
    const snapshot=()=>page.evaluate(()=>RelayMemory.load('work'));
    const initial=await snapshot();
    const started=Date.now();
    await btn('Run offline demo').click();
    const panel=page.locator('[data-show]');
    await panel.waitFor();
    for(const pattern of [/WhatsApp/,/8 required/,/Contradictory/,/Dear Arbor/,/Verification . Verified/,/Privacy Gateway/]) {
      await panel.getByText(pattern).first().waitFor();
      if (await btn('Next step').count()) await btn('Next step').click();
    }
    console.log('Timed demo through privacy preview (ms)',Date.now()-started);
    await btn('Restart demo').click();
    await panel.getByText(/WhatsApp/).first().waitFor();
    await btn('Close demo').click();
    assert.deepEqual(await snapshot(),initial);
    await btn('Guided commands').click();
    await btn('Check remaining units').click();
    await page.getByText(/0 billable/).first().waitFor();
    await page.getByLabel('New assignee').fill('Lea');
    await btn('Preview assignment').click();
    await btn('Confirm assignment').waitFor();
    assert.deepEqual(await snapshot(),initial);
    await btn('Confirm assignment').click();
    await btn('Guided commands').waitFor();
    assert.ok(Object.values((await snapshot()).actions).some(row=>row.assignee==='Lea'));
    console.log('Passed demo restart, working file isolation and reviewed assignment.');
    await page.goto(url+'#documents');
    await page.getByText(/Communication centre/).first().click();
    await btn('Prepare quotation request').click();
    await page.getByLabel('Recipient',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Recipient',{exact:true}).inputValue(),'Inlet Tools');
    await approve();
    await page.getByText('External correspondence evidence',{exact:true}).click();
    const log=page.locator('[data-business-form="message-log"]');
    await log.locator('[name=due]').fill('2099-02-01');
    await log.locator('[name=reference]').fill('MAIL-01');
    await log.locator('[name=author]').fill('Todd');
    await btn('Record sent evidence').click();
    await page.getByText('External evidence recorded.').first().waitFor();
    await page.getByText('External correspondence evidence',{exact:true}).click();
    await btn('Record reply').waitFor();
    console.log('Passed communication centre, directory RFQ, message review and external reference history.');
    await page.getByText(/Payments and credits ·/).first().click();
    await page.getByText('Allocate bank movement',{exact:true}).click();
    const movement=page.locator('[data-business-form=cash]');
    for(const [name,value] of Object.entries({amount:'30.05',reference:'TR-441',author:'Tess'})) await movement.locator('[name='+name+']').fill(value);
    await movement.locator('[name^=bill-]').first().fill('30.05');
    await movement.locator('[name=checked]').check();
    await btn('Prepare movement').click();
    await page.getByLabel('Independent reviewer').fill('Leo');
    await page.getByLabel('Evidence and reason').fill('Account extract 13');
    await btn('Approve movement').click();
    await page.getByText(/TR-441 .*Approved/).first().waitFor();
    console.log('Passed bank movement approval workflow.');
    await page.goto(url+'#guides');
    await page.getByText('Propose company knowledge',{exact:true}).click();
    const knowledge=page.locator('[data-business-form=knowledge]');
    for(const [name,value] of Object.entries({title:'Check edge seals',author:'Rima',proof:'Clause 4',body:'Record seal numbers before acceptance.'}))
      await knowledge.locator('[name='+name+']').fill(value);
    await btn('Submit for approval').click();
    await page.getByLabel('Procedure reviewer').fill('Cal');
    await btn('Approve procedure').click();
    await page.getByText(/Check edge seals .*Approved/).first().waitFor();
    console.log('Passed knowledge submission and approval.');
    assert.deepEqual(unexpected,[]);
  } catch (error) {
    if (page) {
      console.error((await page.locator('main').innerText().catch(() => '')).slice(0, 5200));
      await page.screenshot({ path: join(__dirname, 'commerce-ui-failure.png'), fullPage: true }).catch(() => {});
    }
    throw error;
  } finally { await browser?.close(); await stop(server); }
})().catch(error => { console.error(error); process.exitCode = 1; });

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47892';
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

    const counts=()=>page.locator('.document-editor input:not([type=checkbox]),.document-editor select').evaluateAll(fields=>[fields.filter(e=>e.value).length,fields.length]);
    await btn('Draft sales invoice').click();
    console.log('First',await counts());
    await page.getByLabel('Quantity',{exact:true}).fill('2');
    await page.getByLabel('Tax %').fill('10');
    if(process.argv.includes('--place'))await page.getByLabel('Place of supply').fill('Harbor City');
    await btn('Save draft for review').click();
    await page.waitForFunction(()=>document.querySelector('[data-business-form=document-approve]') || document.querySelector('.business-notice'));
    if (await btn('Approve document').count()===0) {
      console.log('Blocked partial bill',await page.locator('.business-notice').first().innerText());
      assert.match(executable,/previous/); return;
    }
    await page.getByLabel('Document reviewer').waitFor();
      if(await page.locator('input[name=verifiedTax]').count())await page.locator('input[name=verifiedTax]').check();
      await page.getByLabel('Document reviewer').fill('Asha');
    await btn('Approve document').click();
    await btn('Print / Save PDF').waitFor();
    if (!await btn('Bill remaining units').count()) {console.log('No remaining-unit shortcut');return;}
    const start=performance.now();
    await btn('Bill remaining units').click();
    await page.getByLabel('Quantity',{exact:true}).waitFor();
    console.log('Remaining units click to editor ms',Math.round(performance.now()-start));
    console.log('Repeat',await counts(),await page.getByLabel('Quantity',{exact:true}).inputValue(),await page.getByLabel('Tax %').inputValue());
    if(process.argv.includes('--place'))console.log('Place of supply',await page.getByLabel('Place of supply').inputValue() || '(blank)');
    assert.deepEqual(unexpected,[]);
  } finally { await browser?.close(); await stop(server); }
})().catch(error => { console.error(error); process.exitCode = 1; });

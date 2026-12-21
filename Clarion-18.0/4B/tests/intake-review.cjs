const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47884';
const url = `http://127.0.0.1:${port}/`;
const executable = process.argv[2] ?? join(__dirname, '../outputs/Clareon-Offline.exe');
const today = new Date().toISOString().slice(0, 10);
const due = new Date(Date.now() + 12 * 864e5).toISOString().slice(0, 10);
const orderColumns = 'Purchase Order,Customer,SKU,Quantity,Needed By,Currency';
const order = `${orderColumns}\nPO-K9001,Firefly Workshop,PLT-620,4,${due},INR`;
const invoice = 'Invoice number,Vendor,Subtotal,Tax,Total,Currency\nVF-620,Firefly Supply,300.00,54.00,354.00,INR';
const quote = `Quote number,Purchase order,SKU,Supplier,Available quantity,Unit price,Freight and fees,Lead days,Document date,Currency\nQU-622,PO-K9001,PLT-620,Harbour Foundry,10,90.25,75,3,${today},INR`;
const folderOrder = `${orderColumns}\nPO-K9200,Firefly Workshop,PLT-621,2,${due},INR`;
const laterOrder = `${orderColumns}\nPO-K9201,Firefly Workshop,PLT-622,3,${due},INR`;
const asFile = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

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
    // Use a Chromium file system handle in place of the native chooser. This keeps permission,
    // enumeration, file data, timer, and IndexedDB paths real while making the test repeatable.
    await context.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Clareon intake test', { create: true });
    });
    const unexpected = [];
    await context.route('**/*', request => request.request().url().startsWith(url) || /^(?:blob|data):/.test(request.request().url())
      ? request.continue() : (unexpected.push(request.request().url()), request.abort()));
    page = await context.newPage(); page.setDefaultTimeout(12000);
    page.on('pageerror', error => unexpected.push(error.message));
    await page.goto(url+'#intake');
    const loadSheet = async id=>page.getByLabel('Choose business files').setInputFiles(asFile('vendor.csv','Bill code,Payable to,Face value,Currency\n'+id+',Mesa Co,110.50,USD'));
    await loadSheet('MX-786');
    await page.getByText('Map spreadsheet columns',{exact:true}).click();
    const form = page.locator('[data-business-form="mapping"]');
    await form.locator('[name=kind]').selectOption('invoice');
    for (const [i,key] of ['invoiceId','supplier','total','currency'].entries())
      await form.locator('[name=column]').nth(i).selectOption(key);
    await form.getByRole('button',{name:'Preview and remember layout'}).click();
    await page.locator('.stage-row').filter({hasText:'MX-786'}).locator('summary').first().click();
    await page.locator('input[name$=":total"]').fill('110.51');
    await page.getByRole('button',{name:'Keep manual drafts for later'}).click();
    await page.getByText(/Manual drafts kept/).first().waitFor();
    await page.reload();
    await page.locator('summary').filter({hasText:'vendor.csv'}).first().click();
    await page.getByRole('button',{name:'Inspect import'}).click();
    assert.equal(await page.locator('input[name$=":total"]').inputValue(),'110.51');
    await page.locator('input[name$=":total"]').fill('110.67');
    await page.getByRole('button',{name:'Keep review edits'}).click();
    await page.getByText(/Review edits kept/).first().waitFor();
    await page.reload();
    await page.locator('summary').filter({hasText:'vendor.csv'}).first().click();
    await page.getByRole('button',{name:'Inspect import'}).click();
    assert.equal(await page.locator('input[name$=":total"]').inputValue(),'110.67');
    console.log('Reopened edits survived a second review and reload.');
    const saved = await page.evaluate(async()=>RelayMemory.load('work'));
    assert.equal(saved.records.length,0);
    assert.equal(saved.automation.inbox.length,1);
    assert(!saved.automation.inbox[0].input.text);
    assert(!JSON.stringify(saved.sheetMaps).includes('Mesa Co'));
    await page.getByRole('button',{name:'Clear inbox'}).click();
    await loadSheet('MX-787');
    await page.getByText(/Map spreadsheet columns .*saved layout/).click();
    assert.equal(await form.locator('[name=column]').nth(1).inputValue(),'supplier');
    await form.getByRole('button',{name:'Preview mapping'}).click();
    await page.locator('.stage-row').filter({hasText:'MX-787'}).waitFor();
    await page.getByText(/Map spreadsheet columns .*saved layout/).click();
    await form.getByRole('button',{name:'Forget layout'}).click();
    await page.getByText('Map spreadsheet columns',{exact:true}).waitFor();
    assert.equal(await page.evaluate(async()=> (await RelayMemory.load('work')).sheetMaps.length),0);
    await page.getByRole('button',{name:'Clear inbox'}).click();
    await page.getByLabel('Choose business files').setInputFiles([asFile('first.csv',invoice),asFile('second.csv',invoice.replace('354.00','355.00'))]);
    await page.getByText(/Conflicting values were extracted/).first().waitFor();
    assert(await page.locator('[data-business="confirm-import"]').isDisabled());
    await page.locator('.stage-row > summary').last().click();
    await page.getByRole('button',{name:'Exclude record'}).last().click();
    await page.getByRole('button',{name:'Save 1 reviewed record'}).waitFor();
    await page.getByRole('button',{name:'Clear inbox'}).click();
    await page.goto(url+'#automation');
    await page.getByLabel('Save clear new routine records automatically').check();
    await page.waitForFunction(async ()=>(await RelayMemory.load('work')).automation?.autoSave);
    await page.evaluate(()=>{
      const read = File.prototype.text;
      File.prototype.text = function(){
        File.prototype.text = read;
        throw new Error('Temporary reader failure');
      };
    });
    const source = asFile('delayed.csv',order);
    await page.getByLabel('Process a file batch').setInputFiles(source);
    await page.getByText('Temporary reader failure').first().waitFor();
    await page.reload();
    const retry = page.getByLabel('Retry original file');
    await retry.setInputFiles(asFile('delayed.csv',order+' '));
    await page.getByText(/Choose the original file/).first().waitFor();
    await retry.setInputFiles(source);
    await page.locator('.auto-queue-row').filter({hasText:'PO-K9001'}).waitFor();
    const recovered = await page.evaluate(async()=>RelayMemory.load('work'));
    assert.equal(recovered.records.length,0);
    assert.equal(recovered.automation.inbox.filter(item=>item.status==='Retried').length,1);
    assert.equal(recovered.automation.runs[0].source,'File retry');
    assert.equal(await retry.count(),0);
    console.log('Passed interrupted reader recovery, hash mismatch and review-only retry.');
    await page.goto(url+'#intake');
    await page.getByText('Review a voice note',{exact:true}).click();
    const voice=page.locator('[data-business-form=voice]');
    const wav=Buffer.alloc(1644);
    wav.write('RIFF');wav.writeUInt32LE(1636,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);
    wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(1600,40);
    await voice.locator('input[type=file]').setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:wav});
    await voice.locator('audio').waitFor();
    await voice.locator('[name=reference]').fill('REC-740');
    await voice.locator('[name=thread]').fill('Export 34');
    await voice.locator('[name=transcript]').fill('Invoice no: VOI-21\\nSupplier: Oceana Labs\\nTotal: 89.75');
    await voice.locator('[name=verified]').check();
    assert(await voice.evaluate(form=>{
      const audio=form.querySelector('input[type=file]').files[0];
      const v=ClareonVoice;
      const stub=v.input(audio);
      const data=v.reviewed(audio,Object.fromEntries(new FormData(form)));
      return stub.format==='wav' && !stub.audio.name && !v.validate({version:1,text:'text',unexpected:'x'}) &&
        ClareonInbox.provenance(data).thread==='Export 34';
    }));
    await voice.getByRole('button',{name:'Review transcript'}).click();
    await page.getByText('Transcript ready for review.',{exact:true}).first().waitFor();
    console.log('Passed local WAV selection, manual transcript review, source association and restricted speech contract.');
    assert.deepEqual(unexpected,[]);
    console.log('Passed saved layout reuse, deletion, draft recovery, field edits and raw source exclusion.');
  } catch (error) {
    if (page) {
      console.error((await page.locator('main').innerText().catch(() => '')).slice(0, 5200));
      await page.screenshot({ path: join(__dirname, 'intake-review-failure.png'), fullPage: true }).catch(() => {});
    }
    throw error;
  } finally { await browser?.close(); await stop(server); }
})().catch(error => { console.error(error); process.exitCode = 1; });

// Browser checks for the round 3 report: editing a record, a wrong GSTR-2B file, GST in approvals and the PIN wait.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47886';
const url = `http://127.0.0.1:${port}/`;
const app = process.argv[2] ?? join(__dirname, '../Clarion-Automation-Offline.exe');

(async () => {
  const server = spawn(app, ['--no-browser', '--workspace-port', port], { stdio: 'ignore', windowsHide: true });
  let browser;
  try {
    for (let attempt = 0; ; attempt += 1) {
      try { if ((await fetch(url, { signal: AbortSignal.timeout(550) })).ok) break; } catch { /* Starting. */ }
      if (attempt > 40 || server.exitCode !== null) throw new Error('The test instance did not start.');
      await delay(150);
    }
    browser = await chromium.launch({ executablePath: process.env.RELAY_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
    // These checks are about the app behind the login page. tests/account.cjs covers the login page.
    await context.addInitScript(() => { try { localStorage.setItem('clarion-account-v1', '{"skipped":true}'); } catch { /* A blank page has no storage. */ } });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const unexpected = [];
    page.on('pageerror', error => unexpected.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /content security policy/i.test(message.text())) unexpected.push(message.text()); });
    const main = page.locator('main');
    const bill = '27AAFCI7403K1ZZ';
    await page.goto(`${url}#preferences`);
    await page.getByLabel('Your GSTIN').fill('27AAECS4821F1ZH');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await main.getByText('Registration saved.').waitFor();
    await page.goto(`${url}#intake`);
    await page.getByLabel('Paste text').fill(`Invoice Number,Supplier,Supplier GSTIN,Invoice Date,Currency,Subtotal,CGST,SGST,Tax,Invoice Total\nINV-UI-1,Acme,${bill},05/12/2026,INR,1000,90,90,180,1180`);
    await page.getByRole('button', { name: 'Read this text' }).click();
    await page.getByRole('button', { name: 'Save 1 reviewed record' }).click();
    await main.getByText('1 reviewed record(s) processed.', { exact: true }).waitFor();

    // A wrong GSTIN shows on the bill, and no approval is offered until it is corrected.
    await page.goto(`${url}#verification`);
    await main.locator('summary').getByText('Supplier GSTIN').waitFor();
    assert.equal(await main.getByRole('button', { name: /^Approve/ }).count(), 0);
    if (process.env.RELAY_SHOTS) { await delay(900); await page.screenshot({ path: `${process.env.RELAY_SHOTS}/gst-block.png` }); }

    // An edit follows the same rules as an import. What was typed stays, and the saved record does not change.
    const saved = () => page.evaluate(() => globalThis.RelayMemory.load('work').then(file => file.records[0].fields));
    await page.goto(`${url}#records`);
    await main.getByRole('link', { name: 'INV-UI-1', exact: true }).click();
    const detail = page.locator('#business-record-detail');
    await detail.getByRole('button', { name: 'Edit record' }).click();
    await detail.getByLabel('Invoice total').fill('abc');
    await detail.getByLabel('Document date').fill('99/99/9999');
    await detail.getByRole('button', { name: 'Save and check impact' }).click();
    await main.getByText(/Not saved\..*abc.*99\/99\/9999/).waitFor();
    assert.equal(await detail.getByLabel('Invoice total').inputValue(), 'abc');
    assert.equal((await saved()).total, '1180');
    if (process.env.RELAY_SHOTS) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${process.env.RELAY_SHOTS}/edit-refused.png` }); }
    await detail.getByLabel('Invoice total').fill('1180');
    await detail.getByLabel('Document date').fill('06/12/2026');
    await detail.getByLabel('Supplier GSTIN').fill('27AAFCI7403K1ZF');
    await detail.getByRole('button', { name: 'Save and check impact' }).click();
    await main.getByText('Record saved. Related checks updated.').waitFor();
    assert.equal((await saved()).supplierGstin, '27AAFCI7403K1ZF');
    await page.goto(`${url}#verification`);
    await main.getByText('Approve with a reason', { exact: true }).waitFor();

    // A record that was saved with an unreadable value earlier can still have another field corrected.
    await page.evaluate(() => globalThis.RelayMemory.write('work', file => ({ ...file, version: file.version + 1, records: file.records.map(record => ({ ...record, fields: { ...record.fields, date: '31/31/2026' } })) })));
    await page.goto(`${url}#records`); await page.reload();
    await main.getByRole('link', { name: 'INV-UI-1', exact: true }).click();
    await detail.getByRole('button', { name: 'Edit record' }).click();
    await detail.getByLabel('HSN code').fill('8482');
    await detail.getByRole('button', { name: 'Save and check impact' }).click();
    await main.getByText('Record saved. Related checks updated.').waitFor();

    // A file that is not GSTR-2B says so.
    await page.goto(`${url}#gst`);
    const choose = async text => main.locator('input[type=file]').first().setInputFiles({ name: 'b2b.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await choose('{"data":{"docdata":{"b2b":[{"ctin":"27AAFCI7403K1ZF","inv":{"inum":"1"}}]}}}');
    await main.getByText('The tax amounts could not be read for 1.', { exact: false }).waitFor();
    await choose('{"data":{"docdata":{"b2b":[{"ctin":"27AAFCI7403K1ZF","trdnm":"Acme","inv":[{"inum":"INV-UI-1","dt":"06-12-2026","val":1180,"items":[{"txval":1000,"cgst":90,"sgst":90}]}]}]}}}');
    await main.getByText(/^1 invoices loaded from/).first().waitFor();

    // Reloading the page does not clear the wait after five wrong PINs.
    await page.goto(`${url}#privacy`);
    const pins = page.getByRole('region', { name: 'Approval PINs' });
    await pins.getByLabel('Person who approves').fill('Asha Rao');
    await pins.getByLabel('New PIN, 6 to 12 digits').fill('482100');
    await pins.getByRole('button', { name: 'Save PIN' }).click();
    await main.getByText('PIN saved for Asha Rao.').first().waitFor();
    const attempt = pin => page.evaluate(async value => { const file = await globalThis.RelayMemory.load('work'); return globalThis.ClarionApprovers.verify(file, 'Asha Rao', value).then(() => 'ok', error => error.message); }, pin);
    for (let count = 0; count < 5; count += 1) assert.match(await attempt('0000'), /is wrong/);
    await page.reload();
    assert.match(await attempt('482100'), /Too many wrong PINs/);

    assert.deepEqual(unexpected, []);
    console.log('Round 3 browser checks passed.');
  } finally {
    await browser?.close();
    if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill(); await closed; }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

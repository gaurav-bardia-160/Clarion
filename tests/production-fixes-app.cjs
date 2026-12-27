// Browser checks for the 24 December 2026 production report: separate bills, boxed bills, approval with a reason and PIN, delete, archive and encrypted backup.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47883';
const url = `http://127.0.0.1:${port}/`;
const app = process.argv[2] ?? join(__dirname, '../Clarion-Automation-Offline.exe');
const heads = 'Invoice Number,Supplier,Invoice Date,Currency,Subtotal,Tax,Invoice Total\n';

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
    const add = async (text, count) => {
      await page.goto(`${url}#intake`);
      await page.getByLabel('Paste text').fill(text);
      await page.getByRole('button', { name: 'Read this text' }).click();
      await page.getByRole('button', { name: `Save ${count} reviewed record${count === 1 ? '' : 's'}` }).click();
      await main.getByText(`${count} reviewed record(s) processed.`, { exact: true }).waitFor();
    };
    const labels = () => page.evaluate(async () => (await globalThis.RelayMemory.load('work')).records.map(record => record.label).sort());

    // Look-alike numbers and Hindi suppliers stay separate, in one file and across files.
    await add(`${heads}INV-1/2,Acme Traders,01/12/2026,INR,1003,180.54,1184\nINV-12,Acme Traders,09/12/2026,INR,3000,540,3540`, 2);
    await add(`${heads}101,शर्मा ट्रेडर्स,01/12/2026,INR,1000,180,1180`, 1);
    await add(`${heads}101,गुप्ता स्टोर्स,09/12/2026,INR,1000,180,1180`, 1);
    assert.deepEqual(await labels(), ['101', '101', 'INV-1/2', 'INV-12']);

    // A boxed bill, read from a PDF and from a picture with ruled lines.
    const fixture = await context.newPage();
    await fixture.setViewportSize({ width: 1700, height: 1500 });
    await fixture.setContent(`<style>body{font:26px Arial;padding:30px;background:#fff}table{border-collapse:collapse;width:100%}td,th{border:2px solid #000;padding:8px;vertical-align:top}</style><center><b>Tax Invoice</b></center>
      <table><tr><td><b>Kaveri Pumps LLP</b><br>Peenya, Bengaluru<br>GSTIN/UIN: 29AAGFK4021B1ZQ</td><td>Invoice No.<br><b>KP-1187</b></td><td>Dated<br><b>14-Nov-26</b></td></tr></table>
      <table><tr><th>Sl</th><th>Description of Goods</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr><tr><td>1</td><td>Centrifugal pump</td><td>3 Nos</td><td>14,250.00</td><td>42,750.00</td></tr>
      <tr><td></td><td>IGST</td><td></td><td>18 %</td><td>7,695.00</td></tr><tr><td></td><td>Total</td><td>3 Nos</td><td></td><td>50,445.00</td></tr></table><p>INR Fifty Thousand Four Hundred Forty Five Only</p><p>for Kaveri Pumps LLP</p>`);
    const picture = await fixture.screenshot(), pdf = await fixture.pdf({ format: 'A4' });
    await fixture.close();
    for (const file of [{ name: 'bill.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: 'bill.png', mimeType: 'image/png', buffer: picture }]) {
      await page.goto(`${url}#intake`);
      await page.locator('#intake-files').setInputFiles(file);
      const row = page.locator('.stage-row');
      await row.waitFor({ timeout: 40000 });
      assert.equal(await page.locator('.stage-document select').inputValue(), 'invoice', file.name);
      const read = await row.locator('form').evaluate(form => Object.fromEntries([...form.elements].filter(item => item.name).map(item => [item.name.split(':')[1], item.value])));
      assert.deepEqual([read.supplier, read.invoiceId, read.date, read.subtotal, read.igst, read.total], ['Kaveri Pumps LLP', 'KP-1187', '14-Nov-26', '42750', '7695', '50445'], file.name);
      await page.getByRole('button', { name: 'Clear inbox' }).click();
    }
    console.log('Passed separate bills, Hindi suppliers, and boxed bills from PDF and picture.');

    // A quote in an unsupported currency leaves Plan a purchase working.
    await add('Purchase Order,Customer,SKU,Quantity,Unit Price,Currency,Needed by\nPO-1,Ravi Stores,BRG-1,10,500,INR,2027-01-20', 1);
    await add('Quote Number,Purchase Order,SKU,Supplier,Available,Unit Price,Freight,Lead Days,Currency\nQ-1,PO-1,BRG-1,Dubai Parts,10,20,0,5,AED', 1);
    await page.goto(`${url}#planning`);
    await page.getByRole('heading', { name: 'Plan a purchase', exact: true }).waitFor();
    await main.getByText(/currency unclear/).first().waitFor();

    // Set an approval PIN, then approve a rounded bill with a reason.
    await page.goto(`${url}#privacy`);
    const pins = page.getByRole('region', { name: 'Approval PINs' });
    await pins.getByLabel('Person who approves').fill('Asha Rao');
    await pins.getByLabel('New PIN, 6 to 12 digits').fill('482100');
    await pins.getByRole('button', { name: 'Save PIN' }).click();
    await main.getByText('PIN saved for Asha Rao.').first().waitFor();
    await page.goto(`${url}#verification`);
    await page.getByLabel('Choose a bill').selectOption({ label: 'INV-1/2 · Acme Traders' });
    await main.getByText('Approve with a reason', { exact: true }).click();
    const reason = page.locator('form').filter({ hasText: 'Why it is safe to pay' });
    const fill = async (name, pin) => {
      await reason.getByLabel('Approver name').fill(name);
      await reason.getByLabel('Why it is safe to pay').fill('Service bill, checked by phone.');
      await reason.getByLabel('Approver PIN').fill(pin);
      await reason.getByRole('button', { name: 'Approve with this reason' }).click();
    };
    await fill('Ravi', '482100');
    await reason.getByText(/no approval PIN/).waitFor();
    await fill('Asha Rao', '1111');
    await reason.getByText('The PIN for Asha Rao is wrong.').waitFor();
    await fill('Asha Rao', '482100');
    await main.getByText(/Approved with a reason while these were open/).waitFor();
    await main.getByText(/PIN checked/).first().waitFor();
    await page.screenshot({ path: join(__dirname, 'production-approval.png'), fullPage: true });
    console.log('Passed the currency check and approval with a reason and PIN.');

    // Delete one record, after a confirmation.
    await page.goto(`${url}#records`);
    await main.getByRole('link', { name: 'INV-12', exact: true }).click();
    await page.getByRole('button', { name: 'Delete record' }).click();
    await page.getByRole('button', { name: 'Keep it' }).click();
    assert((await labels()).includes('INV-12'));
    await page.getByRole('button', { name: 'Delete record' }).click();
    await page.getByRole('button', { name: 'Delete permanently' }).click();
    await main.getByText('INV-12 deleted.').first().waitFor();
    assert(!(await labels()).includes('INV-12'));

    // An encrypted backup opens only with its password.
    await page.goto(`${url}#privacy`);
    await page.getByText('Save with a password', { exact: true }).click();
    await page.getByLabel('Backup password, 8 or more characters').fill('correct horse');
    let download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save encrypted backup' }).click();
    const sealed = readFileSync(await (await download).path(), 'utf8');
    assert(!sealed.includes('Acme'));
    const before = await labels();

    // Archive downloads everything first, then removes only finished old records.
    await add(`${heads}OLD-1,Acme Traders,01/05/2024,INR,100,18,118`, 1);
    await page.goto(`${url}#privacy`);
    await page.getByLabel('Archive finished records dated before').fill('2025-04-01');
    await page.getByRole('button', { name: 'Check what can be archived' }).click();
    await main.getByText('Archive 1 records?').waitFor();
    download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup and archive' }).click();
    assert(JSON.parse(readFileSync(await (await download).path(), 'utf8')).workspace.records.some(record => record.label === 'OLD-1'));
    await main.getByText(/1 records archived/).first().waitFor();
    assert.deepEqual(await labels(), before);

    await page.locator('#backup-file').setInputFiles({ name: 'sealed.json', mimeType: 'application/json', buffer: Buffer.from(sealed) });
    await page.getByLabel('Password for this backup').fill('wrong horse');
    await page.getByRole('button', { name: 'Open backup' }).click();
    await main.getByText(/password is wrong/).first().waitFor();
    await page.getByLabel('Password for this backup').fill('correct horse');
    await page.getByRole('button', { name: 'Open backup' }).click();
    await main.getByText('Replace your records with this backup?').waitFor();
    await page.getByRole('button', { name: 'Cancel' }).click();

    // The automatic backup writes to the chosen folder after a change. The browser's private storage stands in for the folder.
    await page.evaluate(() => { globalThis.showDirectoryPicker = async () => { const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('copies', { create: true }); return folder; }; });
    await page.getByRole('button', { name: 'Choose automatic backup folder' }).click();
    await main.getByText(/Automatic backup is on/).first().waitFor();
    const copies = () => page.evaluate(async () => { const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('copies'); for await (const file of folder.values()) return JSON.parse(await (await file.getFile()).text()).records; return 0; });
    assert.equal(await copies(), before.length);
    await page.screenshot({ path: join(__dirname, 'production-records.png'), fullPage: true });
    await page.setViewportSize({ width: 320, height: 800 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(unexpected, []);
    console.log('Passed delete, encrypted backup, archive, automatic backup and the 320 px layout.');
  } catch (error) {
    console.error((await browser?.contexts()[0]?.pages()[0]?.locator('main').innerText().catch(() => '') ?? '').slice(0, 1500));
    throw error;
  } finally {
    await browser?.close();
    if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill(); await closed; }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

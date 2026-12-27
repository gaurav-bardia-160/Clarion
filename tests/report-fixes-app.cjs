// Browser checks for the December 2026 deep test report fixes: import gate, e-invoice trust, GSTR-2B, Tally selection, backup and restore.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47881';
const url = `http://127.0.0.1:${port}/`;
const app = process.argv[2] ?? join(__dirname, '../Clarion-Automation-Offline.exe');
const seller = '27AAFCI7403K1ZF', buyer = '27AAECS4821F1ZH';
const token = data => { const part = value => Buffer.from(JSON.stringify(value)).toString('base64url'); return `${part({ alg: 'RS256' })}.${part({ data: JSON.stringify(data), iss: 'attacker.example' })}.ZmFrZQ`; };
const asFile = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });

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
    page.setDefaultTimeout(9500);
    const unexpected = [];
    page.on('pageerror', error => unexpected.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /content security policy/i.test(message.text())) unexpected.push(message.text()); });
    const main = page.locator('main');

    // Import: the quoted supplier stays whole, and an unreadable invoice cannot be saved until it is corrected.
    await page.goto(`${url}#intake`);
    await page.getByLabel('Paste text').fill(`Invoice Number,Supplier,Invoice Date,Subtotal,CGST,SGST,Tax,Invoice Total,Supplier GSTIN,Billed to GSTIN
IND-845, "Indigo, Moulding",12/12/2026,620,55.8,55.8,111.6,731.6000000000001,${seller},${buyer}
BAD-1,Bad Dates Ltd,12/31/2026,100,,,18,118,,`);
    await page.getByRole('button', { name: 'Read this text' }).click();
    const bad = page.locator('.stage-row').filter({ hasText: 'BAD-1' });
    await bad.getByText('Fix before saving').waitFor();
    await bad.getByText(/12\/31\/2026.*cannot be read/).waitFor();
    await page.screenshot({ path: join(__dirname, 'report-import.png'), fullPage: true });
    await page.getByRole('button', { name: 'Save 1 reviewed record' }).waitFor();
    await bad.getByLabel('Document date').fill('31/12/2026');
    await bad.getByRole('button', { name: 'Apply field edits' }).click();
    await page.getByRole('button', { name: 'Save 2 reviewed records' }).click();
    await main.getByText('2 reviewed record(s) processed.', { exact: true }).waitFor();
    console.log('Passed the import checks for quoted cells, spreadsheet noise and unreadable dates.');

    // GSTR-2B with tax inside itm_det, listed twice, with a credit note beside it.
    await page.goto(`${url}#gst`);
    const inv = { inum: 'IND-845', dt: '12-12-2026', val: 731.6, itcavl: 'Y', itms: [{ num: 1, itm_det: { rt: 18, txval: 620, iamt: 0, camt: 55.8, samt: 55.8, csamt: 0 } }] };
    await page.locator('#g-2b-file').setInputFiles(asFile('2b.json', JSON.stringify({ data: { gstin: buyer, rtnprd: '122026', docdata: { b2b: [{ ctin: seller, trdnm: 'Indigo Moulding', inv: [inv, inv] }],
      cdnr: [{ ctin: seller, nt: [{ ntnum: 'CN-1', typ: 'C', val: 118, items: [{ txval: 100, cgst: 9, sgst: 9 }] }] }] } } })));
    await main.getByRole('row').filter({ hasText: 'IND-845' }).getByText('Matched', { exact: true }).waitFor();
    await main.getByText(/1 credit note with ₹18 of GST/).waitFor();
    await main.getByText(/1 repeated row counted once/).waitFor();
    await page.screenshot({ path: join(__dirname, 'report-gst.png'), fullPage: true });
    console.log('Passed the GSTR-2B match, repeated rows and credit note warning.');

    // E-invoice: a forged credit note is refused, and a plausible code is still marked as not verified.
    await main.getByRole('tab', { name: 'E-invoice reader' }).click();
    const paste = async data => {
      await main.getByText('Paste the QR text instead').click();
      await page.getByLabel('QR text', { exact: true }).fill(token(data));
      await main.getByRole('button', { name: 'Read QR text' }).click();
    };
    const forged = { SellerGstin: seller, BuyerGstin: buyer, DocNo: 'FORGED-1', DocTyp: 'CRN', DocDt: '01/12/2026', TotInvVal: -118, Irn: 'a'.repeat(64) };
    await paste(forged);
    await main.getByText('Not verified', { exact: true }).waitFor();
    await main.getByText(/This cannot be saved as an invoice/).waitFor();
    assert.equal(await main.getByRole('button', { name: 'Save as a new invoice' }).count(), 0);
    await page.screenshot({ path: join(__dirname, 'report-einvoice.png'), fullPage: true });
    await main.getByRole('button', { name: 'Close e-invoice' }).click();
    await paste({ ...forged, DocTyp: 'INV', TotInvVal: 118 });
    await main.getByText('Not verified', { exact: true }).waitFor();
    await main.getByRole('button', { name: 'Save as a new invoice' }).waitFor();
    console.log('Passed the e-invoice checks for forged and unsupported documents.');

    // Tally: an invoice nobody approved is not selected.
    await main.getByRole('tab', { name: 'Tally export' }).click();
    const pick = page.getByLabel('Export IND-845');
    await pick.waitFor();
    assert.deepEqual([await pick.isChecked(), await pick.isEnabled()], [false, true]);

    // Backup, clear a field, restore.
    await page.goto(`${url}#records`);
    await main.getByText('These records have no recent backup.', { exact: false }).getByRole('link', { name: 'Settings' }).click();
    await main.getByText('No backup saved yet.', { exact: true }).waitFor();
    await main.getByLabel('Backup password, 8 or more characters').fill('correct horse battery');
    const download = page.waitForEvent('download');
    await main.getByRole('button', { name: 'Save a backup' }).click();
    const saved = readFileSync(await (await download).path(), 'utf8');
    assert(!saved.includes('IND-845') && !saved.includes(buyer), 'The default backup must be encrypted.');
    await page.goto(`${url}#records`);
    await main.getByRole('link', { name: 'IND-845', exact: true }).click();
    const detail = page.locator('#business-record-detail');
    await detail.getByRole('button', { name: 'Edit record' }).click();
    await detail.getByLabel('Supplier GSTIN').fill('');
    await detail.getByRole('button', { name: 'Save and check impact' }).click();
    await main.getByText('Record saved. Related checks updated.').waitFor();
    assert.equal(await detail.locator('.field-readout').getByText(seller).count(), 0);
    await page.goto(`${url}#privacy`);
    await page.locator('#backup-file').setInputFiles(asFile('notes.json', '{"a":1}'));
    await main.getByText(/This file is not a Clarion backup/).waitFor();
    await page.locator('#backup-file').setInputFiles(asFile('clarion-backup.json', saved));
    await main.getByLabel('Password for this backup').fill('correct horse battery');
    await main.getByRole('button', { name: 'Open backup' }).click();
    await main.getByText('0 added, 1 changed, 0 removed').waitFor();
    await page.locator('#backup-panel').screenshot({ path: join(__dirname, 'report-backup.png') });
    const safety = page.waitForEvent('download');
    await main.getByRole('button', { name: 'Replace my records' }).click();
    assert.match((await safety).suggestedFilename(), /^clarion-before-restore-/);
    await main.getByText('2 records restored.', { exact: true }).waitFor();
    await page.goto(`${url}#records`);
    await page.reload();
    await main.getByRole('link', { name: 'IND-845', exact: true }).click();
    await detail.locator('.field-readout').getByText(seller).waitFor();
    await page.setViewportSize({ width: 320, height: 800 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(unexpected, []);
    console.log('Passed unapproved Tally selection, clearing a field, backup, damaged file refusal and restore.');
  } finally {
    await browser?.close();
    if (server.exitCode === null) { const exit = once(server, 'exit'); server.kill(); await exit; }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

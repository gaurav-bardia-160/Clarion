// Browser checks for the 25 December 2026 security review: roles and names on decisions, and hostile text in every record field.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47889';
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
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const unexpected = [];
    page.on('pageerror', error => unexpected.push(error.message));
    const main = page.locator('main');

    // The owner saves an order with a quote and adds a staff member.
    await page.goto(url);
    await page.evaluate(() => globalThis.ClarionAccount.create({ name: 'Asha Rao', business: 'Rao Traders', email: 'asha@example.com', password: 'velvet otter 91 lamp' }));
    await page.reload();
    const given = await page.evaluate(async () => {
      const { RelayImpact: core, RelayMemory: memory, RelayActions: actions, ClarionAccount: account } = globalThis;
      const today = actions.today(), due = new Date(Date.parse(today) + 12 * 864e5).toISOString().slice(0, 10);
      const line = { orderId: 'PO-1', sku: 'BRG-1', currency: 'INR' };
      await memory.write('work', file => memory.save(file, [core.makeRecord('order', { ...line, customer: 'Apex', quantity: '10', unitPrice: '90', due }, 'Test'),
        core.makeRecord('quote', { ...line, quoteId: 'Q-1', supplier: 'Acme', available: '20', unitPrice: '50', fees: '0', date: today, leadDays: '2' }, 'Test')]));
      return account.addPerson({ name: 'Priya Shah', email: 'priya@example.com', role: 'Staff' });
    });
    const signIn = async (email, password) => { await page.getByLabel('Email').fill(email); await page.locator('#account-password').fill(password); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); };
    const signOut = () => page.locator('.account-who').getByRole('button', { name: 'Sign out' }).click();
    const reviews = () => page.evaluate(() => globalThis.RelayMemory.load('work').then(file => (file.automation?.planReviews ?? []).map(item => [item.status, item.author])));
    const plan = main.locator('.auto-plan').first();

    // Staff cannot approve a purchase plan, not even by sending the form themselves.
    await signOut();
    await signIn('priya@example.com', given.password);
    await page.getByRole('heading', { name: 'Choose your password' }).waitFor();
    await page.locator('#account-password').fill('green kettle 47 moon');
    await page.getByRole('button', { name: 'Save and open Clarion' }).click();
    await page.locator('.account-who').getByText('Priya Shah').waitFor().catch(async error => {
      const shown = await page.evaluate(() => [document.querySelector('.account h1')?.textContent, document.querySelector('.account-message')?.textContent, document.querySelector('.account-submit')?.textContent]);
      throw new Error(`Priya could not sign in. The page shows ${JSON.stringify(shown)}. ${error.message}`);
    });
    await page.goto(`${url}#automation`);
    await plan.locator('summary').first().click();
    await plan.getByText('Only the owner or a manager can approve this.').waitFor();
    assert.equal(await plan.locator('form').count(), 0);
    await plan.evaluate(async card => {
      const item = globalThis.RelayAutomationPlans.build(await globalThis.RelayMemory.load('work')).recommendations[0];
      const form = document.createElement('form');
      form.dataset.automationForm = 'plan-review'; form.dataset.id = item.id; form.dataset.evidence = JSON.stringify(item);
      form.innerHTML = '<input name="status" value="Approved"><input name="author" value="Asha Rao"><input name="note" value="Forged"><button>Go</button>';
      card.append(form); form.requestSubmit();
    });
    await main.locator('.business-notice.warn').getByText('Only the owner or a manager can approve this.').waitFor();
    assert.deepEqual(await reviews(), []);

    // A handover is signed by whoever is signed in, whatever the box says.
    await page.goto(`${url}#handover`);
    const form = main.locator('form[data-business-form="handover-save"]');
    await form.locator('[name=title]').fill('Evening');
    await form.locator('[name=notes]').fill('Check the gate.');
    await form.locator('[name=author]').evaluate(box => { box.readOnly = false; box.value = 'Asha Rao'; });
    await form.getByRole('button').last().click();
    await main.getByText('Shift handover saved locally.').waitFor();
    assert.deepEqual(await page.evaluate(() => globalThis.RelayMemory.load('work').then(file => file.handovers.map(item => item.author))), ['Priya Shah']);

    // The owner can approve, under their own name.
    await signOut();
    await signIn('asha@example.com', 'velvet otter 91 lamp');
    await page.locator('.account-who').getByText('Asha Rao').waitFor();
    await page.goto(`${url}#automation`);
    await plan.locator('summary').first().click();
    assert.equal(await plan.locator('[name=author]').inputValue(), 'Asha Rao');
    await plan.locator('[name=author]').evaluate(box => { box.readOnly = false; box.value = 'Priya Shah'; });
    await plan.locator('[name=note]').fill('Good price.');
    await plan.getByRole('button', { name: 'Record decision' }).click();
    await plan.getByText('Approved by Asha Rao').waitFor();
    assert.deepEqual(await reviews(), [['Approved', 'Asha Rao']]);
    console.log('Passed: staff cannot approve plans, and decisions and handovers carry the signed-in name.');

    // Text from a supplier's file must never become part of the page.
    await page.evaluate(async () => {
      const { RelayImpact: core, RelayMemory: memory, RelayActions: actions } = globalThis;
      const evil = name => `"'><img src=x data-evil="${name}"></textarea></option></script><b data-evil="${name}">`;
      const small = name => `"'><img src=x data-evil="${name}"></option>`;
      const today = actions.today(), numbers = { quantity: '10', accepted: '4', rejected: '1', available: '3', unitPrice: '50', fees: '5', subtotal: '900', tax: '18', total: '950', amount: '2000', leadDays: '90', date: today, due: today, promisedDelivery: today, currency: 'INR', status: 'Settled' };
      const shared = { orderId: `PO-9 ${evil('order')}`, sku: `S9 ${evil('sku')}`, supplier: `Bad ${evil('supplier')}`, invoiceId: `I-9 ${evil('invoice')}`, quoteId: `Q-9 ${evil('quote')}` };
      const records = Object.keys(core.types).map(kind => core.makeRecord(kind, Object.fromEntries(core.types[kind].fields.filter(key => key !== 'invoiceItems').map(key => [key, numbers[key] ?? shared[key] ?? evil(key)])), evil('source')));
      await memory.write('work', file => {
        let next = memory.save(file, records);
        const row = actions.build(next)[0];
        next = actions.save(next, row.id, { assignee: small('assignee'), due: today, status: 'To do', note: evil('note'), revision: 0, evidence: row.evidence });
        next = globalThis.RelayHandover.save(next, { title: evil('title'), author: small('author'), recipient: small('to'), notes: evil('notes'), issueIds: [row.id] });
        next = globalThis.RelayCommitments.save(next, { kind: 'Other', summary: evil('summary'), quote: evil('said'), source: evil('said'), supplier: small('seller'), author: small('by'), orderId: '', due: '', messageDate: '' });
        return globalThis.ClarionRecap.save(next, { title: evil('event'), details: evil('details'), date: today, author: 'Asha Rao', important: 'yes' });
      });
    });
    await page.reload();
    const ids = await page.locator('a[href^="#"]').evaluateAll(links => [...new Set(links.map(link => link.hash.slice(1)))].filter(Boolean));
    const tabs = ['overview', 'records', 'impact', 'actions', 'my-work', 'desk', 'planning', 'suppliers', 'reminders', 'commitments', 'verification', 'gst', 'handover', 'recap', 'report', 'ask', 'automation', 'intake', 'guides', 'people', 'privacy', 'preferences'];
    let seen = 0;
    for (const id of new Set([...ids, ...tabs])) {
      await page.goto(`${url}#${id}`);
      await page.waitForTimeout(150);
      assert.equal(await page.locator('[data-evil]').count(), 0, `#${id} turned record text into page elements.`);
      if ((await main.innerText()).includes('data-evil')) seen += 1;
    }
    assert(seen >= 8, `The hostile text has to be on the pages for this check to mean anything; it was on ${seen}.`);
    assert.deepEqual(unexpected, []);
    console.log(`Passed: hostile text stayed text on ${seen} pages that show it.`);
  } finally {
    await browser?.close();
    if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

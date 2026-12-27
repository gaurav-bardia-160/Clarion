// Tries to get at a business's records without a password, and checks that the encryption never loses any.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47885';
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
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const unexpected = [], hosts = new Set();
    context.on('request', request => { if (/^(https?|wss?):/.test(request.url())) hosts.add(new URL(request.url()).host); });
    const open = async (from = context) => { const tab = await from.newPage(); tab.setDefaultTimeout(12000); tab.on('pageerror', error => unexpected.push(error.message)); return tab; };
    const page = await open(), owner = 'velvet otter 91 lamp', email = 'owner@example.com';
    const secrets = ['TOPSECRET-77', 'HiddenSupplier', 'SECRETSHOP', '27AAECS4821F1ZH', owner];
    const button = (name, tab = page) => tab.getByRole('button', { name, exact: true });
    const heading = (name, tab = page) => tab.getByRole('heading', { name, exact: true });
    const signIn = async (who, password, tab = page) => { await tab.getByLabel('Email').fill(who); await tab.locator('#account-password').fill(password); await button('Sign in', tab).click(); };
    const add = async (rows, tab = page) => {
      await tab.goto(`${url}#intake`);
      await tab.getByLabel('Paste text').fill(`Invoice Number,Supplier,Invoice Date,Currency,Subtotal,Tax,Invoice Total\n${rows.map(id => `${id},HiddenSupplier Ltd,2026-12-01,INR,1000,180,1180`).join('\n')}`);
      await button('Read this text', tab).click();
      await button(`Save ${rows.length} reviewed record${rows.length === 1 ? '' : 's'}`, tab).click();
      await tab.locator('main').getByText(`${rows.length} reviewed record(s) processed.`, { exact: true }).waitFor();
    };
    const labels = tab => tab.evaluate(() => globalThis.RelayMemory.load('work').then(file => file.records.map(record => record.label).sort()));
    const shelf = (tab, work) => tab.evaluate(async code => {
      const db = await new Promise(done => { const request = indexedDB.open('relay-business-v1'); request.onsuccess = () => done(request.result); });
      const store = db.transaction('workspaces', 'readwrite').objectStore('workspaces');
      const read = key => new Promise(done => { const request = store.get(key); request.onsuccess = () => done(request.result); });
      const all = await new Promise(done => { const request = store.getAll(); request.onsuccess = () => done(request.result); });
      const work = await read('work');
      if (code === 'damage') { const data = new Uint8Array(work.data.slice(0)); data[20] ^= 1; store.put({ ...work, data: data.buffer }, 'work'); }
      db.close();
      return { sealed: work?.sealed, print: work?.iv ? String(work.iv) : '', text: JSON.stringify(all) };
    }, work);

    // Records saved before there was an account are readable. Creating one encrypts them, and loses none.
    await page.goto(url);
    await button('Use Clarion without an account').click();
    await add(['OLD-1', 'OLD-2']);
    assert.ok((await shelf(page)).text.includes('HiddenSupplier'));
    await page.locator('.account-who').getByRole('button', { name: 'Create' }).click();
    await page.getByLabel('Your name').fill('Asha Mehta');
    await page.getByLabel('Email').fill(email);
    for (const weak of ['password123', '1234567890', 'aaaaaaaaaaaa', 'Clarion2026!', 'ashaowner1', '9876543210']) {
      await page.locator('#account-password').fill(weak);
      await button('Create account').click();
      await page.locator('.account-message').getByText('This password is easy to guess.', { exact: false }).waitFor();
      await page.locator('#account-password').fill('x');
      await button('Create account').click();
      await page.locator('.account-message').getByText('Use at least 10', { exact: false }).waitFor();
    }
    await page.locator('#account-password').fill(owner);
    await button('Create account').click();
    const code = await page.locator('.account-code').innerText();
    await page.getByLabel('I have saved this code').check();
    await button('Open Clarion').click();
    await button('Sign out').waitFor();
    await add(['TOPSECRET-77']);
    assert.deepEqual(await labels(page), ['OLD-1', 'OLD-2', 'TOPSECRET-77']);
    await page.goto(`${url}#preferences`);
    await page.getByLabel('Business name').fill('SECRETSHOP');
    await page.getByLabel('Your GSTIN').fill('27AAECS4821F1ZH');
    await button('Save').click();
    // Straight to sign-out: the setting just saved must not be lost.
    await page.locator('.account-who').getByRole('button', { name: 'Sign out' }).click();
    await heading('Sign in').waitFor();

    // Someone at the computer without a password reads everything the browser keeps, and the page behind the login.
    const snoop = async tab => {
      const text = (await shelf(tab)).text + await tab.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]) + document.documentElement.innerHTML);
      return [...secrets, code].filter(word => text.includes(word));
    };
    assert.deepEqual(await snoop(page), []);
    assert.equal((await shelf(page)).sealed, 1);
    await assert.rejects(page.evaluate(() => globalThis.RelayMemory.load('work')), /Sign in to open your records/);
    await assert.rejects(page.evaluate(() => globalThis.RelayMemory.write('work', file => ({ ...file, records: [] }))), /Sign in to open your records/);
    console.log('Passed: nothing readable after signing out.');

    // They invent a session, and then an owner of their own. Neither opens the records or replaces them.
    const before = (await shelf(page)).print;
    await page.evaluate(() => { const [boss] = JSON.parse(localStorage['clarion-account-v1']).people; sessionStorage['clarion-session-v1'] = JSON.stringify({ id: boss.id, at: Date.now() + 9e9, key: '11'.repeat(32) }); });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.account') || document.querySelector('.account-who'));
    assert.deepEqual(await snoop(page), []);
    await page.evaluate(() => { sessionStorage.clear(); });
    const real = await page.evaluate(() => localStorage['clarion-account-v1']);
    await page.evaluate(() => { localStorage['clarion-account-v1'] = '{"skipped":true}'; });
    await page.goto(`${url}#records`); await page.reload();
    await page.getByText('Sign in to open your records.', { exact: false }).first().waitFor();
    assert.deepEqual(await snoop(page), []);
    assert.equal((await shelf(page)).print, before, 'The locked records must be untouched.');
    console.log('Passed: a made-up session and a removed login do not open the records.');

    // If only the login is cleared from the browser, the copy beside the records brings it back.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await heading('Sign in').waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage['clarion-account-v1']).people.length), JSON.parse(real).people.length);
    await signIn(email, owner);
    await button('Sign out').waitFor();
    assert.deepEqual(await labels(page), ['OLD-1', 'OLD-2', 'TOPSECRET-77']);
    await page.goto(`${url}#preferences`);
    assert.equal(await page.getByLabel('Business name').inputValue(), 'SECRETSHOP');

    // Two windows save at the same moment. Every record is kept.
    await page.locator('.account-who').getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Keep me signed in on this computer').check();
    await signIn(email, owner);
    await button('Sign out').waitFor();
    const second = await open();
    await second.goto(url);
    await button('Sign out', second).waitFor();
    const burst = (tab, name) => tab.evaluate(async word => {
      const make = index => globalThis.RelayImpact.makeRecord('invoice', { invoiceId: `${word}-${index}`, supplier: 'HiddenSupplier Ltd', date: '2026-12-01', total: '1180' }, 'Test');
      await Promise.all(Array.from({ length: 12 }, (_, index) => globalThis.RelayMemory.write('work', file => globalThis.RelayMemory.save(file, [make(index)]))));
    }, name);
    await Promise.all([burst(page, 'LEFT'), burst(second, 'RIGHT')]);
    assert.equal((await labels(page)).length, 27);
    assert.equal((await labels(second)).length, 27);
    await second.close();
    console.log('Passed: two windows saving together lose nothing.');

    // Nobody touches the computer for 15 minutes. It locks, and keeps what was being typed for the same person.
    const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } }), idle = await open(desk);
    await idle.clock.install();
    await idle.goto(url);
    await idle.getByLabel('Your name').fill('Asha Mehta');
    await idle.getByLabel('Email').fill(email);
    await idle.locator('#account-password').fill(owner);
    await button('Create account', idle).click();
    await idle.getByLabel('I have saved this code').check();
    await button('Open Clarion', idle).click();
    await button('Sign out', idle).waitFor();
    await idle.goto(`${url}#intake`);
    await idle.getByLabel('Paste text').fill('half typed bill');
    await idle.clock.runFor(14 * 60000);
    assert.equal(await idle.locator('.account').count(), 0);
    await idle.clock.runFor(2 * 60000);
    await heading('Sign in', idle).waitFor();
    assert.equal(await idle.locator('#navigation').isVisible(), false);
    assert.equal(await idle.evaluate(() => sessionStorage['clarion-session-v1']), undefined);
    await idle.locator('#account-password').fill('wrong password here');
    await button('Sign in', idle).click();
    await idle.getByText('The email or password is wrong.').waitFor();
    await idle.locator('#account-password').fill(owner);
    await button('Sign in', idle).click();
    await button('Sign out', idle).waitFor();
    assert.equal(await idle.getByLabel('Paste text').inputValue(), 'half typed bill');
    await idle.goto(`${url}#settings`);
    await idle.getByLabel('Lock Clarion when nobody uses it for').selectOption('0');
    await idle.getByText('Automatic lock saved.').waitFor();
    await idle.clock.runFor(3 * 3600000);
    assert.equal(await idle.locator('.account').count(), 0);
    await desk.close();
    console.log('Passed: the automatic lock.');

    // One changed bit on the disk is noticed, and the damaged records are neither shown nor written over.
    const copy = await shelf(page, 'damage');
    await page.goto(`${url}#records`); await page.reload();
    await page.getByText('the saved copy is damaged', { exact: false }).first().waitFor();
    await assert.rejects(page.evaluate(() => globalThis.RelayMemory.write('work', file => ({ ...file, records: [] }))), /damaged/);
    assert.equal((await shelf(page)).print, copy.print);
    console.log('Passed: damaged records are refused.');

    // Roles are signed by an owner-held key. A staff member cannot read that key or forge a role by editing storage.
    // A clean computer of its own: create an owner, add a staff member, then act as that staff member.
    const roleCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), rp = await open(roleCtx);
    const ownerPass = 'velvet otter 91 lamp', ownerMail = 'boss@example.com', staffMail = 'ravi@example.com';
    await rp.goto(url);
    await rp.getByLabel('Your name').fill('Owner One');
    await rp.getByLabel('Email').fill(ownerMail);
    await rp.locator('#account-password').fill(ownerPass);
    await button('Create account', rp).click();
    await rp.getByLabel('I have saved this code').check();
    await button('Open Clarion', rp).click();
    await button('Sign out', rp).waitFor();
    await rp.goto(`${url}#people`);
    await heading('People and roles', rp).waitFor();
    await rp.locator('.people-form [name=name]').fill('Ravi');
    await rp.locator('.people-form [name=email]').fill(staffMail);
    await rp.locator('.people-form [name=role]').selectOption('Staff');
    await button('Add person', rp).click();
    await heading('First password for Ravi', rp).waitFor();
    const staffFirst = await rp.locator('#people-password').innerText();
    await button('Done', rp).click();
    assert.ok(await rp.evaluate(() => Boolean(JSON.parse(localStorage['clarion-account-v1']).roleKey)), 'The account must carry a public role key.');
    assert.equal(await rp.evaluate(() => JSON.parse(localStorage['clarion-account-v1']).people.filter(p => p.sign).every(p => p.role === 'Owner')), true, 'Only an owner may carry signing material.');

    await rp.locator('.account-who').getByRole('button', { name: 'Sign out' }).click();
    await heading('Sign in', rp).waitFor();
    await signIn(staffMail, staffFirst, rp);
    await button('Save and open Clarion', rp).waitFor();
    await rp.locator('#account-password').fill('river lantern 22 fox');
    await button('Save and open Clarion', rp).click();
    await button('Sign out', rp).waitFor();
    // (a) The signing key is never in the staff member's session.
    assert.equal(await rp.evaluate(() => sessionStorage['clarion-signer-v1'] ?? null), null, 'Staff must not hold the signing key.');
    assert.equal(await rp.evaluate(() => globalThis.ClarionAccount.session().role), 'Staff');
    assert.equal(await rp.evaluate(() => globalThis.ClarionAccount.refusal('delete-record')), 'Only the owner can do this.');
    // (b) Editing the stored role to Owner is not trusted after a reload: the signature no longer matches.
    await rp.evaluate(() => { const a = JSON.parse(localStorage['clarion-account-v1']); a.people = a.people.map(p => p.role === 'Owner' ? p : { ...p, role: 'Owner' }); localStorage['clarion-account-v1'] = JSON.stringify(a); });
    await rp.reload();
    await button('Sign out', rp).waitFor();
    assert.equal(await rp.evaluate(() => globalThis.ClarionAccount.session().role), 'Staff', 'A tampered role must not be trusted.');
    assert.equal(await rp.evaluate(() => globalThis.ClarionAccount.refusal('approve-quote')), 'Only the owner or a manager can approve this.');
    // (c) Swapping the public key for one the staff member made (they lack the owner private key) still grants nothing.
    await rp.evaluate(async () => {
      const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const pub = Array.from(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)), v => v.toString(16).padStart(2, '0')).join('');
      const a = JSON.parse(localStorage['clarion-account-v1']); a.roleKey = pub; localStorage['clarion-account-v1'] = JSON.stringify(a);
    });
    await rp.reload();
    await button('Sign out', rp).waitFor();
    assert.equal(await rp.evaluate(() => globalThis.ClarionAccount.session().role), 'Staff', 'Swapping the public key must not grant a role.');
    await roleCtx.close();
    console.log('Passed: roles are signed; a staff member cannot read the key, forge a role, or swap the public key.');

    assert.deepEqual([...hosts], [`127.0.0.1:${port}`], 'Clarion must contact nothing outside this computer.');
    assert.deepEqual(unexpected, []);
    console.log('Security checks passed.');
  } finally {
    await browser?.close();
    if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill(); await closed; }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

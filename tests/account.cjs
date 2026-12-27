// Checks the login page: creating an account, signing in and out, wrong passwords, recovery and going without an account.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47884';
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
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const unexpected = [];
    page.on('pageerror', error => unexpected.push(error.message));
    page.on('console', message => { if (message.type() === 'error') unexpected.push(message.text()); });
    const heading = name => page.getByRole('heading', { name, exact: true });
    const button = name => page.getByRole('button', { name, exact: true });
    const password = () => page.locator('#account-password');
    const shot = async name => { if (process.env.RELAY_SHOTS) await page.screenshot({ path: `${process.env.RELAY_SHOTS}/${name}.png` }); };
    const says = text => page.locator('.account-message').filter({ hasText: text }).waitFor();
    const hidden = async () => assert.equal(await page.locator('#navigation').isVisible(), false, 'The app must stay hidden before sign-in.');

    await page.goto(url);
    await heading('Create your account').waitFor();
    if (process.env.RELAY_SHOTS) await delay(2500);
    await hidden();
    await page.keyboard.press('Control+k');
    assert.equal(await page.locator('#tool-finder').evaluate(item => item.open), false, 'Search must not open over the login page.');
    await shot('create-empty');
    await button('Create account').click();
    await says('Fill in your name.');
    await page.getByLabel('Your name').fill('Asha <b>Rao</b>');
    await page.getByLabel('Business name').fill('Rao Traders');
    await page.getByLabel('Email').fill('asha');
    await password().fill('short');
    await button('Create account').click();
    await says('Enter a full email address');
    await page.getByLabel('Email').fill('Asha@Example.com');
    await button('Create account').click();
    await says('Use at least 10 characters');
    // The browser's own password pop-up appears only on password boxes, so there are none. The letters are still hidden until asked.
    assert.equal(await page.locator('input[type=password]').count(), 0);
    const mask = () => password().evaluate(box => getComputedStyle(box).webkitTextSecurity);
    assert.equal(await mask(), 'disc');
    await password().selectText();
    await page.keyboard.press('Control+c');
    assert.notEqual(await page.evaluate(() => navigator.clipboard.readText().catch(() => '')), 'short', 'Hidden letters cannot be copied.');
    await button('Show password').click();
    assert.equal(await mask(), 'none');
    await button('Hide password').click();
    assert.equal(await mask(), 'disc');
    await button('Suggest password').click();
    const first = await password().inputValue();
    await button('Suggest another').click();
    const secret = await password().inputValue();
    assert.notEqual(first, secret);
    for (const kind of [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/]) assert.match(secret, kind);
    assert.equal(secret.length, 16);
    await button('Copy password').click();
    await button('Copied').waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), secret);
    await shot('create-filled');
    await button('Create account').click();
    await heading('Save your recovery code').waitFor();
    const code = await page.locator('.account-code').innerText();
    assert.match(code, /^([A-Z2-9]{4}-){4}[A-Z2-9]{4}$/);
    await shot('recovery-code');
    assert.equal(await button('Open Clarion').isDisabled(), true);
    await page.getByLabel('I have saved this code').check();
    await button('Open Clarion').click();
    await page.getByText('Asha <b>Rao</b>', { exact: true }).waitFor();
    await page.locator('#navigation').waitFor();
    await shot('signed-in');
    const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
    assert.ok(!kept.includes(secret) && !kept.includes(code), 'The password and the code must not be stored as text.');

    // A reload keeps the visit. Signing out, or a new window without "Keep me signed in", asks again.
    await page.reload();
    await button('Sign out').waitFor();
    const other = await context.newPage();
    await other.goto(url);
    await other.getByRole('heading', { name: 'Sign in', exact: true }).waitFor();
    await other.close();
    await button('Sign out').click();
    await heading('Sign in').waitFor();
    await hidden();
    assert.equal(await button('Use Clarion without an account').count(), 0, 'An account cannot be skipped once it exists.');
    await shot('sign-in');

    // Wrong passwords give one message, then a wait that a reload does not clear.
    const signIn = async (email, value) => { await page.getByLabel('Email').fill(email); await password().fill(value); await button('Sign in').click(); };
    const wrongFive = async () => { for (let attempt = 0; attempt < 5; attempt += 1) { await signIn('asha@example.com', `wrong-password-${attempt}`); await page.waitForFunction(() => !document.querySelector('.account-submit').disabled && document.querySelector('.account-message').textContent); } };
    const stored = () => page.evaluate(() => JSON.parse(localStorage['clarion-account-v1']).people[0]);
    const clearWait = () => page.evaluate(() => { const saved = JSON.parse(localStorage['clarion-account-v1']); saved.people[0].waitUntil = 0; localStorage['clarion-account-v1'] = JSON.stringify(saved); });
    await signIn('someone@example.com', secret);
    await says('The email or password is wrong.');
    await wrongFive();
    await page.reload();
    await signIn('asha@example.com', secret);
    await says('Too many wrong tries.');
    await shot('sign-in-wait');
    const lockOne = await stored();
    assert.equal(lockOne.locks, 1, 'The first lock-out is level 1.');
    assert(lockOne.waitUntil - Date.now() > 10000 && lockOne.waitUntil - Date.now() <= 30000, 'The first wait is about 30 seconds.');
    // A second block of wrong tries locks sign-in for longer than the first.
    await clearWait();
    await wrongFive();
    const lockTwo = await stored();
    assert.equal(lockTwo.locks, 2, 'The second lock-out is level 2.');
    assert(lockTwo.waitUntil - Date.now() > 45000, 'Each lock-out waits longer than the last (about a minute).');
    await clearWait();

    // Keep me signed in covers a second window, and signing out there signs out this one too.
    await page.getByLabel('Keep me signed in on this computer').check();
    await signIn(' ASHA@example.com ', secret);
    await button('Sign out').waitFor();
    const second = await context.newPage();
    await second.goto(url);
    await second.getByRole('button', { name: 'Sign out', exact: true }).click();
    await heading('Sign in').waitFor();
    await second.close();

    // Recovery needs the code, works in any letter case, and replaces both the password and the code.
    const recover = async (value, next) => { await button('Forgot password?').click(); await page.getByLabel('Email').fill('asha@example.com'); await page.getByLabel('Recovery code').fill(value); await password().fill(next); await button('Save and sign in').click(); };
    await recover('AAAA-AAAA-AAAA-AAAA-AAAA', 'maple bridge 604');
    await says('The email or recovery code is wrong.');
    await shot('recover');
    await button('Back to sign in').click();
    await recover(code.toLowerCase().replaceAll('-', ' '), 'maple bridge 604');
    await heading('Save your recovery code').waitFor();
    assert.notEqual(await page.locator('.account-code').innerText(), code);
    await page.getByLabel('I have saved this code').check();
    await button('Open Clarion').click();
    await button('Sign out').click();
    await signIn('asha@example.com', secret);
    await says('The email or password is wrong.');
    await signIn('asha@example.com', 'maple bridge 604');
    await button('Sign out').waitFor();

    // Settings is at the foot of the menu, with People and backup inside it. Search is in the menu.
    assert.equal(await page.locator('#navigation').getByRole('link', { name: 'Settings' }).count(), 0);
    assert.equal(await page.getByText('Works without internet').count(), 0);
    await page.locator('.sidebar #find-tool').click();
    await page.locator('#tool-finder').getByRole('link', { name: /Privacy and backup/ }).waitFor();
    await page.keyboard.press('Escape');
    await page.goto(`${url}#overview`);
    assert.deepEqual(await page.locator('.section-tab').allInnerTexts(), ['Home', 'Owner report']);
    await page.locator('#settings-nav').getByRole('link', { name: 'Settings' }).click();
    await heading('Account').waitFor();
    assert.equal(await page.locator('#settings-nav .nav-link').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('#navigation [aria-current]').count(), 0);
    assert.deepEqual(await page.locator('.section-tab').allInnerTexts(), ['Account', 'People and roles', 'Preferences', 'Privacy and backup']);

    // A person's own login changes only with the current password.
    const mine = kind => page.locator(`[data-mine=${kind}]`);
    await mine('details').locator('[name=name]').fill('Asha R');
    await mine('details').locator('[name=current]').fill('not the password');
    await mine('details').locator('button').click();
    await mine('details').getByText('Your current password is wrong.').waitFor();
    assert.equal(await mine('details').locator('[name=name]').inputValue(), 'Asha R', 'A failed save keeps what was typed.');
    await mine('details').locator('[name=current]').fill('maple bridge 604');
    await mine('details').locator('button').click();
    await page.getByText('Details saved.').waitFor();
    await page.locator('.account-who').getByText('Asha R', { exact: true }).waitFor();
    await mine('password').locator('[name=current]').fill('maple bridge 604');
    await button('Suggest password').click();
    const made = await mine('password').locator('[name=password]').inputValue();
    assert.equal(made.length, 16);
    await mine('password').locator('button').click();
    await page.getByText('Password changed.').waitFor();
    await mine('code').locator('[name=current]').fill(made);
    await mine('code').locator('button').click();
    const renewed = await page.locator('main .account-code').innerText();
    await shot('settings-account');
    await page.locator('main').getByRole('button', { name: 'I have saved it' }).click();
    await page.locator('main').getByRole('button', { name: 'Sign out', exact: true }).click();
    await heading('Sign in').waitFor();
    await signIn('asha@example.com', 'maple bridge 604');
    await says('The email or password is wrong.');
    await recover(renewed, 'maple bridge 604');
    await heading('Save your recovery code').waitFor();
    await page.getByLabel('I have saved this code').check();
    await button('Open Clarion').click();

    // Preferences: the theme follows both controls, and the GST details are the same ones as on the GST page.
    await page.goto(`${url}#preferences`);
    await heading('Preferences').waitFor();
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    await button('Dark').click();
    assert.equal(await theme(), 'dark');
    await page.locator('#theme-toggle').click();
    assert.equal(await theme(), 'light');
    assert.equal(await button('Light').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByLabel('Business name').inputValue(), 'Rao Traders', 'The name given with the account is used until another is saved.');
    await page.getByLabel('Your GSTIN').fill('27AAECS4821F1ZX');
    await button('Save').click();
    await page.locator('main').getByText(/^Not saved\./).waitFor();
    await page.getByLabel('Your GSTIN').fill('27AAECS4821F1ZH');
    await button('Save').click();
    await page.locator('main').getByText('Registration saved.').waitFor();
    await button('हिंदी').click();
    await shot('settings-preferences');
    await page.goto(`${url}#gst`);
    await heading('GST and Tally').waitFor();
    assert.equal(await page.getByLabel('Your GSTIN').inputValue(), '27AAECS4821F1ZH');
    await page.goto(`${url}#privacy`);
    await heading('Privacy and backup').waitFor();
    if (process.env.RELAY_SHOTS) { await delay(900); await page.screenshot({ path: `${process.env.RELAY_SHOTS}/settings-privacy.png`, fullPage: true }); }
    for (const width of [320, 700, 900, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      for (const id of ['settings', 'people', 'preferences', 'privacy']) {
        await page.goto(`${url}#${id}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${id} must fit ${width} px.`);
      }
    }
    await page.setViewportSize({ width: 390, height: 800 });
    await button('Open menu').click();
    await shot('menu-phone');
    await page.locator('#settings-nav .nav-link').click();
    await page.locator('#settings-nav').waitFor({ state: 'hidden' });
    await button('Open menu').click();
    await page.locator('#find-tool').click();
    await page.locator('#finder-query').waitFor();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 900 });

    // The owner adds people. Each gets a first password, chooses their own, and can do only what their role allows.
    const own = 'maple bridge 604';
    await page.goto(`${url}#people`);
    await heading('People and roles').waitFor();
    const addPerson = async (name, email, role) => {
      await page.locator('.people-form [name=name]').fill(name);
      await page.locator('.people-form [name=email]').fill(email);
      await page.locator('.people-form [name=role]').selectOption(role);
      await button('Add person').click();
    };
    await addPerson('Priya', 'asha@example.com', 'Staff');
    await page.locator('.people-form').getByText('Someone here already uses this email.').waitFor();
    await addPerson('Priya', 'priya@example.com', 'Staff');
    await heading('First password for Priya').waitFor();
    const given = await page.locator('#people-password').innerText();
    await shot('people');
    await addPerson('priya', 'other@example.com', 'Staff');
    await page.locator('.people-form').getByText('Someone here already has this name.', { exact: false }).waitFor();
    await addPerson('Manoj', 'manoj@example.com', 'Manager');
    await heading('First password for Manoj').waitFor();
    const managerGiven = await page.locator('#people-password').innerText();
    const bill = 'Invoice Number,Supplier,Invoice Date,Currency,Subtotal,Tax,Invoice Total\nAC-1,Acme Traders,2026-12-01,INR,1000,180,1180\n';
    const swap = async (email, value) => { await button('Sign out').click(); await signIn(email, value); };
    const openBill = async () => { await page.goto(`${url}#overview`); await page.goto(`${url}#verification`); await page.getByRole('heading', { level: 1 }).waitFor(); };

    await swap('priya@example.com', given);
    await heading('Choose your password').waitFor();
    await hidden();
    await page.reload();
    await heading('Sign in').waitFor();
    await signIn('priya@example.com', given);
    await heading('Choose your password').waitFor();
    await password().fill(given);
    await button('Save and open Clarion').click();
    await says('different from the first one');
    await password().fill('violet kettle 58');
    await button('Save and open Clarion').click();
    await button('Sign out').waitFor();
    await page.goto(`${url}#intake`);
    await page.getByLabel('Paste text').fill(bill);
    await button('Read this text').click();
    await button('Save 1 reviewed record').click();
    await page.locator('main').getByText('1 reviewed record(s) processed.', { exact: true }).waitFor();
    await openBill();
    await page.getByText('Only the owner or a manager can approve this.').first().waitFor();
    assert.equal(await page.locator('[data-business-form=verify-invoice]').count(), 0);
    if (process.env.RELAY_SHOTS) await delay(900);
    await shot('staff-bill');
    await page.goto(`${url}#people`);
    await heading('People and roles').waitFor();
    assert.equal(await page.locator('.people-form, .people-row select, .people-row button').count(), 0);
    await page.goto(`${url}#records`);
    await heading('All records').waitFor();
    const ownerOnly = async () => {
      for (const action of ['backup-save', 'delete-record', 'auto-backup-pick']) assert.equal(await page.locator(`[data-business=${action}]`).count(), 0, action);
      assert.equal(await page.locator('#backup-file, [data-business-form=approver-save], [data-business-form=backup-sealed], [data-business-form=archive-preview]').count(), 0);
    };
    await page.locator('main').getByRole('link', { name: 'AC-1', exact: true }).click();
    await ownerOnly();
    await page.goto(`${url}#privacy`);
    await page.getByText('Only the owner can back up, restore or archive records.').waitFor();
    await ownerOnly();
    await page.goto(`${url}#settings`);
    await page.getByText('The owner sets your name, email and role.').waitFor();
    assert.equal(await page.locator('[data-mine=details], [data-mine=code]').count(), 0);
    await assert.rejects(page.evaluate(() => globalThis.ClarionAccount.renewCode({ current: 'violet kettle 58' })), /Only the owner/);
    await page.goto(`${url}#records`);
    await heading('All records').waitFor();
    // Putting a removed control back into the page does not get past the check behind it.
    const records = () => page.evaluate(() => globalThis.RelayMemory.load('work').then(file => ({ records: file.records, reviews: file.invoiceReviews ?? [], events: file.events })));
    const [saved] = (await records()).records;
    await page.evaluate(({ id, revision }) => {
      const forged = document.createElement('button');
      Object.assign(forged.dataset, { business: 'delete-confirm', recordId: id, revision });
      document.querySelector('main .business-view').append(forged); forged.click();
    }, saved);
    await page.getByText('Only the owner can do this.').first().waitFor();
    assert.equal((await records()).records.length, 1);
    assert.equal((await records()).events[0].by, 'Priya');
    await assert.rejects(page.evaluate(() => globalThis.ClarionAccount.addPerson({ name: 'X', email: 'x@example.com', role: 'Manager' })), /Only the owner/);

    // A manager approves under their own name, whatever is typed into the form.
    await swap('manoj@example.com', managerGiven);
    await heading('Choose your password').waitFor();
    await password().fill('copper lantern 23');
    await button('Save and open Clarion').click();
    await button('Sign out').waitFor();
    await openBill();
    const hold = page.locator('[data-business-form=verify-invoice]').first();
    assert.equal(await hold.locator('[name=author]').inputValue(), 'Manoj');
    await hold.locator('[name=author]').evaluate(box => { box.readOnly = false; box.value = 'Asha'; });
    await hold.locator('[name=note]').fill('Waiting for the order');
    await hold.locator('button').click();
    await page.getByText('Invoice decision recorded.').first().waitFor();
    assert.equal((await records()).reviews[0].author, 'Manoj');

    // A person who is removed loses the window they have open, and cannot sign in again.
    await swap('asha@example.com', own);
    await button('Sign out').waitFor();
    const theirs = await context.newPage();
    await theirs.goto(url);
    await theirs.getByLabel('Email').fill('priya@example.com');
    await theirs.locator('#account-password').fill('violet kettle 58');
    await theirs.getByRole('button', { name: 'Sign in', exact: true }).click();
    await theirs.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
    await page.goto(`${url}#people`);
    await page.getByLabel('Role for Priya').selectOption('Manager');
    await page.getByText('Role changed.').waitFor();
    await theirs.locator('.account-who').getByText('Manager').waitFor();
    await button('Remove Priya').click();
    await page.locator('.people-confirm').getByRole('button', { name: 'Remove', exact: true }).click();
    await page.locator('main').getByText('Person removed.').waitFor();
    await theirs.getByRole('heading', { name: 'Sign in', exact: true }).waitFor();
    await theirs.close();
    await button('New password for Manoj').click();
    await heading('First password for Manoj').waitFor();
    await swap('manoj@example.com', 'copper lantern 23');
    await says('The email or password is wrong.');

    // An account from before the records were encrypted: the owner signs in once, and the readable records become encrypted ones.
    const older = await (await browser.newContext()).newPage();
    older.on('pageerror', error => unexpected.push(error.message));
    await older.addInitScript(() => { if (!sessionStorage.seeded) { sessionStorage.seeded = '1'; localStorage['clarion-account-v1'] = '{"skipped":true}'; } });
    await older.goto(`${url}#intake`);
    await older.getByLabel('Paste text').fill(bill);
    await older.getByRole('button', { name: 'Read this text' }).click();
    await older.getByRole('button', { name: 'Save 1 reviewed record' }).click();
    await older.locator('main').getByText('1 reviewed record(s) processed.', { exact: true }).waitFor();
    await older.evaluate(async () => {
      const hash = async secret => {
        const salt = '0123456789abcdef0123456789abcdef', bytes = Uint8Array.from(salt.match(/../g), pair => parseInt(pair, 16));
        const source = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: 310000 }, source, 256);
        return { salt, hash: [...new Uint8Array(bits)].map(value => value.toString(16).padStart(2, '0')).join('') };
      };
      const person = async (id, name, role) => ({ id, name, email: `${id}@example.com`, role, password: await hash('old password 7'), signedOutAt: 0, missed: 0, waitUntil: 0 });
      localStorage['clarion-growth-v1'] = JSON.stringify({ profile: { gstin: '27AAECS4821F1ZH', businessName: 'Old Shop' } });
      localStorage['clarion-account-v1'] = JSON.stringify({ business: 'Old Shop', people: [{ ...await person('boss', 'Old Boss', 'Owner'), recovery: await hash('AAAA') }, await person('helper', 'Old Helper', 'Staff')] });
    });
    await older.reload();
    const oldSignIn = async email => { await older.getByLabel('Email').fill(email); await older.locator('#account-password').fill('old password 7'); await older.getByRole('button', { name: 'Sign in', exact: true }).click(); };
    await oldSignIn('helper@example.com');
    await older.getByText('The owner has to sign in once', { exact: false }).waitFor();
    await oldSignIn('boss@example.com');
    await older.getByRole('heading', { name: 'Save your recovery code' }).waitFor();
    await older.getByLabel('I have saved this code').check();
    await older.getByRole('button', { name: 'Open Clarion' }).click();
    await older.locator('.account-who').getByText('Owner').waitFor();
    await older.goto(`${url}#records`);
    await older.getByRole('link', { name: 'AC-1', exact: true }).waitFor();
    await older.goto(`${url}#preferences`);
    assert.equal(await older.getByLabel('Business name').inputValue(), 'Old Shop');
    assert.equal(await older.evaluate(() => localStorage['clarion-growth-v1']), undefined);
    await older.goto(`${url}#people`);
    await older.getByText('Needs a new password from you').waitFor();
    await older.getByRole('button', { name: 'New password for Old Helper' }).click();
    await older.getByRole('heading', { name: 'First password for Old Helper' }).waitFor();

    // Without an account the app opens as before, and an account can be added later.
    const plain = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    plain.on('pageerror', error => unexpected.push(error.message));
    await plain.goto(`${url}#gst`);
    await plain.getByRole('heading', { name: 'Create your account' }).waitFor();
    if (process.env.RELAY_SHOTS) await plain.screenshot({ path: `${process.env.RELAY_SHOTS}/phone.png` });
    assert.ok(await plain.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The login page must fit a narrow window.');
    await plain.getByRole('button', { name: 'Use Clarion without an account' }).click();
    await plain.getByRole('heading', { name: 'GST and Tally', level: 1 }).waitFor();
    await plain.reload();
    await plain.getByRole('heading', { name: 'GST and Tally', level: 1 }).waitFor();
    await plain.setViewportSize({ width: 1440, height: 900 });
    await plain.getByRole('button', { name: 'Create', exact: true }).click();
    await plain.getByRole('heading', { name: 'Create your account' }).waitFor();
    if (process.env.RELAY_SHOTS) { await plain.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await delay(500); await plain.screenshot({ path: `${process.env.RELAY_SHOTS}/dark.png` }); }
    assert.deepEqual(unexpected, []);
    console.log('Login page checks passed.');
  } finally {
    await browser?.close();
    if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill(); await closed; }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

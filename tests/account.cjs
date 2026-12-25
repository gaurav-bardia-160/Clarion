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
    await button('Make one for me').click();
    const first = await password().inputValue();
    await button('Make another').click();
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
    await signIn('someone@example.com', secret);
    await says('The email or password is wrong.');
    for (let attempt = 0; attempt < 4; attempt += 1) { await signIn('asha@example.com', `wrong-password-${attempt}`); await page.waitForFunction(() => !document.querySelector('.account-submit').disabled && document.querySelector('.account-message').textContent); }
    await page.reload();
    await signIn('asha@example.com', secret);
    await says('Too many wrong tries.');
    await shot('sign-in-wait');
    await page.evaluate(() => { const saved = JSON.parse(localStorage['clarion-account-v1']); saved.waitUntil = 0; localStorage['clarion-account-v1'] = JSON.stringify(saved); });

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
    await recover('AAAA-AAAA-AAAA-AAAA-AAAA', 'a new password');
    await says('The email or recovery code is wrong.');
    await shot('recover');
    await button('Back to sign in').click();
    await recover(code.toLowerCase().replaceAll('-', ' '), 'a new password');
    await heading('Save your recovery code').waitFor();
    assert.notEqual(await page.locator('.account-code').innerText(), code);
    await page.getByLabel('I have saved this code').check();
    await button('Open Clarion').click();
    await button('Sign out').click();
    await signIn('asha@example.com', secret);
    await says('The email or password is wrong.');
    await signIn('asha@example.com', 'a new password');
    await button('Sign out').waitFor();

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

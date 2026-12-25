// Browser checks for the day recap: recording events, the week view, the AI summary with a stand-in model, PINs and saved data.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');

const port = '47883';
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
    page.setDefaultTimeout(9500);
    const unexpected = [];
    page.on('pageerror', error => unexpected.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /content security policy/i.test(message.text())) unexpected.push(message.text()); });
    let running = false, asked;
    await context.route('http://127.0.0.1:11434/**', async route => {
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (!running) { await route.abort(); return; }
      if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
      if (route.request().url().endsWith('/api/tags')) { await route.fulfill({ headers, json: { models: [{ name: 'qwen2.5:1.5b' }] } }); return; }
      asked = JSON.parse(JSON.parse(route.request().postData()).messages.at(-1).content);
      await route.fulfill({ headers, json: { message: { content: JSON.stringify({ lines: [{ number: 1, text: 'Order desk moved upstairs by Friday.' }, { number: 2, text: 'Rent of ₹99,999 paid.' }] }) } } });
    });
    const main = page.locator('main'), record = page.locator('.recap-record'), summary = page.locator('[data-recap="summary"]'), events = page.locator('[data-recap="events"]');
    const add = async (title, important = false, details = '') => {
      await record.getByLabel('What happened?').fill(title);
      await record.getByLabel('Details, if any').fill(details);
      await record.getByLabel('Your name (manager or head)').fill('Asha Rao');
      if (important) await record.getByRole('checkbox').check();
      await record.getByRole('button', { name: 'Save event' }).click();
    };

    // The page is reached from Home. Events are typed text, so markup in them is shown and never run.
    await page.goto(url);
    await main.getByRole('link', { name: 'Day recap' }).click();
    await summary.getByText('No events were recorded on this day').waitFor();
    await add('Machine 2 stopped <img src=x onerror=alert(1)>', true);
    await main.getByText('Event saved.').waitFor();
    assert.equal(await main.locator('img').count(), 0);
    await add('Order desk moved upstairs', false, 'The movers will finish by Friday.');
    await events.getByText('Order desk moved upstairs').waitFor();
    await add('Office rent paid', false, 'The rent of ₹40,000 was paid by bank transfer.');
    await events.getByText('Office rent paid').waitFor();
    assert.equal(await record.getByLabel('Your name (manager or head)').inputValue(), 'Asha Rao');

    // No model: the main events stay on the page, and a half-written event is kept.
    await record.getByLabel('What happened?').fill('Half written');
    await summary.getByRole('button', { name: 'Summarise with AI' }).click();
    await main.getByText(/offline AI is not running/).waitFor();
    await summary.getByText(/Machine 2 stopped/).waitFor();
    assert.equal(await record.getByLabel('What happened?').inputValue(), 'Half written');

    // With a model: the line with an invented figure is not used, the important event keeps its words, and the summary survives a reload.
    running = true;
    await main.getByRole('button', { name: 'Week', exact: true }).click();
    await summary.getByRole('button', { name: 'Summarise with AI' }).click();
    await summary.getByText('Order desk moved upstairs by Friday.').waitFor();
    await summary.getByText(/Machine 2 stopped/).waitFor();
    await summary.getByText(/rent of ₹40,000 was paid/).waitFor();
    assert.equal(asked.lines.length, 2);
    assert.equal(await main.getByText('99,999').count(), 0);
    await page.reload();
    await main.getByRole('button', { name: 'This week' }).click();
    await summary.getByText('AI summary', { exact: true }).waitFor();
    await page.screenshot({ path: join(__dirname, 'recap-week.png'), fullPage: true });
    await events.locator('.issue').filter({ hasText: 'Order desk moved' }).locator('summary').first().click();
    await events.getByText('Change or remove').filter({ visible: true }).click();
    await events.getByLabel('Your name (manager or head)').filter({ visible: true }).fill('Ravi Mehta');
    await events.getByRole('button', { name: 'Remove event' }).filter({ visible: true }).click();
    await main.getByText('Event removed.').waitFor();
    await summary.getByText('Events changed', { exact: true }).waitFor();
    console.log('Passed recording, the offline fallback, the checked summary, removal and the outdated mark.');

    // Once someone has a PIN, recording needs it.
    await page.goto(`${url}#records`);
    const pins = page.getByRole('region', { name: 'Approval PINs' });
    await pins.locator('input[name="person"]').fill('Asha Rao');
    await pins.locator('input[name="newPin"]').fill('4321');
    await pins.locator('button').first().click();
    await main.getByText('PIN saved for Asha Rao.').waitFor();
    await page.goto(`${url}#recap`);
    await record.getByLabel('What happened?').fill('Gate closed early');
    await record.getByLabel('Your name (manager or head)').fill('Asha Rao');
    await record.getByLabel('PIN', { exact: true }).fill('1111');
    await record.getByRole('button', { name: 'Save event' }).click();
    await record.getByText('The PIN for Asha Rao is wrong.').waitFor();
    await record.getByLabel('PIN', { exact: true }).fill('4321');
    await record.getByRole('button', { name: 'Save event' }).click();
    await events.getByText('Gate closed early').waitFor();
    console.log('Passed the PIN check for recording an event.');

    // Example events and a phone-sized screen.
    await main.getByRole('button', { name: 'Try with sample data' }).click();
    await events.getByText('New gate pass rule').waitFor();
    await page.screenshot({ path: join(__dirname, 'recap-day.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page fits a phone screen');
    await page.screenshot({ path: join(__dirname, 'recap-phone.png'), fullPage: true });
    assert.deepEqual(unexpected, []);
    console.log('Passed the example and phone layout.');
  } finally {
    await browser?.close();
    if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

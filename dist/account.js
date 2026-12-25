// The login page. Runs in the head, before the page is drawn, so nothing shows before sign-in.
// One account per computer. The password is kept only as a salted hash on this computer. This is a screen lock:
// it does not encrypt saved records, and the email is not checked. An online account service would replace `store` below.
(() => {
  'use strict';
  const KEY = 'clarion-account-v1', SESSION = 'clarion-session-v1', ROUNDS = 310000, SHORTEST = 10;
  const SETS = ['abcdefghijkmnpqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%&*?'];
  const page = globalThis.document?.documentElement;

  const box = name => { try { return globalThis[name]; } catch { return null; } };
  const read = (area, key) => { try { return JSON.parse(box(area).getItem(key)) ?? null; } catch { return null; } };
  const write = (area, key, value) => {
    try { box(area).setItem(key, JSON.stringify(value)); }
    catch { throw new Error('This browser is not letting Clarion save the account. Allow site data for Clarion, then try again.'); }
  };
  const forget = (area, key) => { try { box(area).removeItem(key); } catch { /* Nothing was kept. */ } };

  // An unbiased pick: numbers past the last full round are thrown away.
  function pick(size) {
    const limit = 256 - 256 % size, byte = new Uint8Array(1);
    do globalThis.crypto.getRandomValues(byte); while (byte[0] >= limit);
    return byte[0] % size;
  }
  function makePassword(length = 16) {
    const all = SETS.join('');
    const letters = [...SETS.map(set => set[pick(set.length)]), ...Array.from({ length: length - SETS.length }, () => all[pick(all.length)])];
    for (let index = letters.length - 1; index > 0; index--) {
      const other = pick(index + 1);
      [letters[index], letters[other]] = [letters[other], letters[index]];
    }
    return letters.join('');
  }
  const makeCode = () => Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => (SETS[1] + SETS[2])[pick(32)]).join('')).join('-');
  const tidyCode = code => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
  async function seal(secret, salt = hex(globalThis.crypto.getRandomValues(new Uint8Array(16)))) {
    const { subtle } = globalThis.crypto;
    const source = await subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
    const bytes = Uint8Array.from(salt.match(/../g), pair => parseInt(pair, 16));
    return { salt, hash: hex(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: ROUNDS }, source, 256)) };
  }
  const matches = async (secret, kept) => (await seal(secret, kept.salt)).hash === kept.hash;

  const tidyEmail = email => String(email ?? '').trim().toLowerCase();
  const tidyName = name => String(name ?? '').trim().replace(/\s+/gu, ' ').slice(0, 80);
  function checkPassword(password) {
    if (String(password ?? '').length < SHORTEST) throw new Error(`Use at least ${SHORTEST} characters, or let Clarion make a password.`);
    if (password.length > 200) throw new Error('Use a password of 200 characters or fewer.');
  }

  const store = {
    account() { const saved = read('localStorage', KEY); return saved?.password?.hash && saved?.recovery?.hash ? saved : null; },
    skipped: () => read('localStorage', KEY)?.skipped === true,
    save: account => write('localStorage', KEY, account),
    skip: () => write('localStorage', KEY, { skipped: true })
  };
  function session() {
    const account = store.account();
    const found = read('sessionStorage', SESSION) ?? read('localStorage', SESSION);
    return account && found?.email === account.email && found.at >= (account.signedOutAt ?? 0) ? account : null;
  }
  function begin(account, keep) {
    forget('localStorage', SESSION);
    write(keep ? 'localStorage' : 'sessionStorage', SESSION, { email: account.email, at: Date.now() });
  }

  async function create({ name, business, email, password, keep }) {
    if (store.account()) throw new Error('This computer already has an account. Sign in instead.');
    const entry = { name: tidyName(name), business: tidyName(business), email: tidyEmail(email) };
    if (!entry.name) throw new Error('Enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(entry.email) || entry.email.length > 254) throw new Error('Enter a full email address, like name@business.com.');
    checkPassword(password);
    const code = makeCode();
    const account = { ...entry, password: await seal(password), recovery: await seal(tidyCode(code)), createdAt: Date.now(), signedOutAt: 0, missed: 0, waitUntil: 0 };
    if (store.account()) throw new Error('This computer already has an account. Sign in instead.');
    store.save(account);
    begin(account, keep);
    return code;
  }

  // Five wrong tries mean a 30 second wait. The count is saved, so reloading the page does not clear it.
  async function guarded(email, test, wrong) {
    const account = store.account();
    if (!account) throw new Error('This computer has no account yet. Create one first.');
    if (account.waitUntil > Date.now()) throw new Error('Too many wrong tries. Wait 30 seconds and try again.');
    if (!await test(account) || tidyEmail(email) !== account.email) {
      const missed = (store.account()?.missed ?? 0) + 1;
      store.save({ ...account, missed: missed >= 5 ? 0 : missed, waitUntil: missed >= 5 ? Date.now() + 30000 : 0 });
      throw new Error(wrong);
    }
    return { ...account, missed: 0, waitUntil: 0 };
  }
  async function signIn({ email, password, keep }) {
    const account = await guarded(email, kept => matches(String(password ?? ''), kept.password), 'The email or password is wrong.');
    store.save(account);
    begin(account, keep);
  }
  async function recover({ email, code, password, keep }) {
    checkPassword(password);
    const account = await guarded(email, kept => matches(tidyCode(code), kept.recovery), 'The email or recovery code is wrong.');
    const next = makeCode();
    const changed = { ...account, password: await seal(password), recovery: await seal(tidyCode(next)), signedOutAt: Date.now() };
    store.save(changed);
    begin(changed, keep);
    return next;
  }
  function signOut() {
    const account = store.account();
    if (account) store.save({ ...account, signedOutAt: Date.now() + 1 });
    forget('sessionStorage', SESSION);
    forget('localStorage', SESSION);
  }

  globalThis.ClarionAccount = Object.freeze({ create, signIn, recover, signOut, session, makePassword, skipped: store.skipped, exists: () => Boolean(store.account()) });
  if (!page) return;

  /* ---------- the page ---------- */
  const locked = () => !session() && !(store.skipped() && !store.account());
  if (locked()) page.dataset.account = 'locked';

  const field = (id, label, type, complete, extra = '') => `<label class="account-field" for="account-${id}"><span>${label}</span><input id="account-${id}" name="${id}" type="${type}" autocomplete="${complete}" maxlength="254" ${extra}></label>`;
  const secret = (label, complete, making) => `<div class="account-field"><div class="account-label"><label for="account-password">${label}</label>${making ? '<button type="button" class="account-link" data-account="make">Make one for me</button>' : '<button type="button" class="account-link" data-account="recover">Forgot password?</button>'}</div>
    <div class="account-secret"><input id="account-password" name="password" type="password" autocomplete="${complete}" maxlength="200" spellcheck="false" autocapitalize="none" required${making ? ' aria-describedby="account-hint"' : ''}><button type="button" data-account="show" aria-pressed="false" aria-label="Show password">Show</button></div>
    ${making ? `<p class="account-hint" id="account-hint">At least ${SHORTEST} characters.</p>` : ''}</div>`;
  const keep = '<label class="account-keep"><input type="checkbox" name="keep"><span>Keep me signed in on this computer</span></label>';
  const views = {
    create: { title: 'Create your account', intro: 'One account opens Clarion on this computer.', button: 'Create account', busy: 'Creating account',
      body: () => `<div class="account-pair">${field('name', 'Your name', 'text', 'name', 'required')}${field('business', 'Business name <i>optional</i>', 'text', 'organization')}</div>${field('email', 'Email', 'email', 'username', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${secret('Password', 'new-password', true)}${keep}`,
      foot: '<button type="button" class="account-link" data-account="skip">Use Clarion without an account</button>' },
    signin: { title: 'Sign in', intro: 'Welcome back. Your records are on this computer.', button: 'Sign in', busy: 'Signing in',
      body: () => `${field('email', 'Email', 'email', 'username', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${secret('Password', 'current-password', false)}${keep}`, foot: '' },
    recover: { title: 'Set a new password', intro: 'Use the recovery code you saved when you created the account.', button: 'Save and sign in', busy: 'Saving password',
      body: () => `${field('email', 'Email', 'email', 'username', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${field('code', 'Recovery code', 'text', 'off', 'required placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" spellcheck="false" class="account-mono"')}${secret('New password', 'new-password', true)}${keep}`,
      foot: '<button type="button" class="account-link" data-account="signin">Back to sign in</button>' }
  };

  let screen, view, codeShown = '';
  const at = selector => screen.querySelector(selector);
  const say = (text, good = false) => { const line = at('.account-message'); line.textContent = text; line.classList.toggle('is-good', good); };
  async function copy(text, button) {
    try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; }
    catch { say('Copying is blocked here. Select the text and copy it yourself.'); }
  }

  function draw(next) {
    view = next;
    const { title, intro, button, body, foot } = views[next];
    const email = at('[name=email]')?.value ?? '';
    at('.account-card').innerHTML = `<h1 id="account-title">${title}</h1><p class="account-intro">${intro}</p><form novalidate>${body()}<p class="account-message" role="alert"></p><button type="submit" class="button button-dark account-submit">${button}</button></form>${foot ? `<div class="account-foot">${foot}</div>` : ''}`;
    at('[name=email]').value = email;
    at('form').addEventListener('submit', submit);
    [...at('form').querySelectorAll('input[required]')].find(input => !input.value)?.focus();
  }
  function drawCode(code) {
    codeShown = code;
    at('.account-card').innerHTML = `<h1 id="account-title" tabindex="-1">Save your recovery code</h1><p class="account-intro">If you forget your password, this code is the only way to set a new one. Clarion cannot email it to you, and it is shown only once.</p><output class="account-code account-mono"></output><div class="account-actions"><button type="button" class="button button-outline" data-account="copy-code">Copy code</button></div><p class="account-message" role="alert"></p><label class="account-keep"><input type="checkbox" id="account-saved"><span>I have saved this code somewhere safe</span></label><button type="button" class="button button-dark account-submit" data-account="enter" disabled>Open Clarion</button>`;
    at('.account-code').textContent = code;
    at('#account-title').focus();
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget, button = at('.account-submit'), chosen = view;
    if (button.disabled) return;
    say('');
    const empty = [...form.querySelectorAll('input[required]')].find(input => !input.value.trim());
    if (empty) { empty.focus(); say(`Fill in ${empty.name === 'name' ? 'your name' : empty.name === 'code' ? 'the recovery code' : `your ${empty.name}`}.`); return; }
    const values = Object.fromEntries(new FormData(form));
    values.keep = form.elements.keep.checked;
    button.disabled = true;
    button.textContent = views[chosen].busy;
    try {
      const code = await { create, signin: signIn, recover }[chosen](values);
      if (code) drawCode(code); else open();
    } catch (error) {
      button.disabled = false;
      button.textContent = views[chosen].button;
      say(error.message);
      if (chosen === 'signin') { form.elements.password.select(); }
    }
  }

  function click(event) {
    const button = event.target.closest('[data-account]');
    if (event.target.id === 'account-saved') at('[data-account=enter]').disabled = !event.target.checked;
    if (!button) return;
    const action = button.dataset.account, password = at('[name=password]');
    const show = on => { const toggle = at('[data-account=show]'); password.type = on ? 'text' : 'password'; toggle.textContent = on ? 'Hide' : 'Show'; toggle.setAttribute('aria-pressed', String(on)); toggle.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); };
    if (action === 'show') show(password.type === 'password');
    else if (action === 'make') {
      password.value = makePassword();
      show(true);
      button.textContent = 'Make another';
      say('');
      at('#account-hint').innerHTML = 'Save this password before you go on. <button type="button" class="account-link" data-account="copy">Copy password</button>';
    } else if (action === 'copy') copy(password.value, button);
    else if (action === 'copy-code') copy(codeShown, button);
    else if (action === 'recover' || action === 'signin') draw(action);
    else if (action === 'enter') open();
    else if (action === 'skip') try { store.skip(); open(); } catch (error) { say(error.message); }
  }

  function open() {
    codeShown = '';
    screen.remove();
    screen = null;
    delete page.dataset.account;
    document.querySelector('.layout').inert = false;
    who();
    document.getElementById('main')?.focus({ preventScroll: true });
  }
  function lock() {
    page.dataset.account = 'locked';
    document.querySelector('.layout').inert = true;
    screen = document.createElement('section');
    screen.className = 'account';
    screen.setAttribute('aria-labelledby', 'account-title');
    screen.innerHTML = '<div class="account-side"><div class="account-brand"></div><div class="account-line"><p>Check the bill<br>before you pay it.</p><small>Purchase orders, bills, GST and Tally in one place.</small></div><svg class="account-mark" viewBox="226 680 460 454" aria-hidden="true"><path class="logo-c" d="M601 785A190.5 190.5 0 1 0 601 1029"/><path class="logo-line" d="M355 840H514"/><path class="logo-line" d="M355 973H480"/><path class="logo-line logo-line-2" d="M355 906.5H633"/></svg></div><div class="account-main"><div class="account-card"></div><p class="account-note">Your account and records stay on this computer.</p></div>';
    screen.querySelector('.account-brand').append(document.querySelector('.brand .logo').cloneNode(true));
    screen.addEventListener('click', click);
    document.body.prepend(screen);
    draw(store.account() ? 'signin' : 'create');
  }

  // The name and the sign-out button, above the note at the foot of the menu.
  function who() {
    document.querySelector('.account-who')?.remove();
    const account = session(), row = document.createElement('div');
    row.className = 'account-who';
    row.innerHTML = `<div><strong></strong><small></small></div><button type="button" class="button button-outline button-small">${account ? 'Sign out' : 'Create'}</button>`;
    row.querySelector('strong').textContent = account ? account.name : 'No account';
    row.querySelector('small').textContent = account ? account.business || account.email : 'Anyone here can open this';
    row.querySelector('button').addEventListener('click', () => {
      if (account) { signOut(); location.reload(); } else { row.remove(); lock(); }
    });
    document.querySelector('.sidebar-foot').before(row);
  }

  document.addEventListener('DOMContentLoaded', () => { if (locked()) lock(); else who(); });
  // The app's own shortcuts, such as Ctrl+K for search, must not open anything over the login page.
  addEventListener('keydown', event => { if (page.dataset.account === 'locked' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  // Signing out in one window signs out the others.
  addEventListener('storage', event => { if (event.key === KEY && page.dataset.account !== 'locked' && locked()) location.reload(); });
})();

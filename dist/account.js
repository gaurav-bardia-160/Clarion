// The login page. Runs in the head, before the page is drawn, so nothing shows before sign-in.
// One business per computer, with a login for each person. The password is kept only as a salted hash on this computer. This is a screen lock:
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

  // What each role may do. The checks in business.js use this list too, so hiding a button is never the only guard.
  const ROLES = {
    Owner: 'Everything, including people, deleting and restoring',
    Manager: 'Add and check bills, approve them, set approval rules',
    Staff: 'Add and check bills, but not approve them'
  };
  const APPROVE = ['approve-quote', 'verify-invoice', 'manager-review', 'draft-invoice-policy', 'publish-invoice-policy', 'approve-spec'];
  const OWNER = ['approver-save', 'archive-preview', 'archive-confirm', 'delete-record', 'delete-confirm', 'backup-save', 'backup-sealed', 'backup-unlock', 'backup-restore', 'auto-backup-pick', 'auto-backup-resume', 'auto-backup-off'];
  const LIMIT = 50;

  const store = {
    account() {
      const saved = read('localStorage', KEY);
      if (Array.isArray(saved?.people) && saved.people.length) return saved;
      // The first version of this page kept one person. That person is the owner.
      if (saved?.password?.hash) { const { business, ...owner } = saved; return { business, people: [{ ...owner, id: 'owner', role: 'Owner' }] }; }
      return null;
    },
    skipped: () => read('localStorage', KEY)?.skipped === true,
    save: account => write('localStorage', KEY, account),
    skip: () => write('localStorage', KEY, { skipped: true })
  };
  const byEmail = (account, email) => account.people.find(person => person.email === tidyEmail(email));
  // Reads the saved list again before each change, so a change made in another window is not lost.
  function change(id, fields) {
    const account = store.account();
    const people = account.people.map(person => person.id === id ? { ...person, ...fields } : person);
    store.save({ ...account, people });
    return people.find(person => person.id === id);
  }
  function session() {
    const found = read('sessionStorage', SESSION) ?? read('localStorage', SESSION);
    const person = found && store.account()?.people.find(item => item.id === found.id);
    return person && !person.first && found.at >= (person.signedOutAt ?? 0) ? person : null;
  }
  function begin(person, keep) {
    forget('localStorage', SESSION);
    forget('sessionStorage', SESSION);
    write(keep ? 'localStorage' : 'sessionStorage', SESSION, { id: person.id, at: Date.now() });
  }
  function details(name, email, account, id) {
    const entry = { name: tidyName(name), email: tidyEmail(email) };
    if (!entry.name) throw new Error('Enter a name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(entry.email) || entry.email.length > 254) throw new Error('Enter a full email address, like name@business.com.');
    const others = (account?.people ?? []).filter(person => person.id !== id);
    if (others.some(person => person.email === entry.email)) throw new Error('Someone here already uses this email.');
    // Approvals are recorded by name, so two people cannot share one.
    const same = value => value.normalize('NFKC').toLocaleLowerCase();
    if (others.some(person => same(person.name) === same(entry.name))) throw new Error('Someone here already has this name. Add a surname or initial, because approvals are recorded by name.');
    return entry;
  }
  const fresh = { signedOutAt: 0, missed: 0, waitUntil: 0 };

  async function create({ name, business, email, password, keep }) {
    const taken = () => { if (store.account()) throw new Error('This computer already has an account. Sign in instead.'); };
    taken();
    const entry = details(name, email);
    checkPassword(password);
    const code = makeCode();
    const owner = { id: globalThis.crypto.randomUUID(), ...entry, role: 'Owner', password: await seal(password), recovery: await seal(tidyCode(code)), createdAt: Date.now(), ...fresh };
    taken();
    store.save({ business: tidyName(business), people: [owner] });
    begin(owner, keep);
    return code;
  }

  // Five wrong tries mean a 30 second wait. The count is saved, so reloading the page does not clear it.
  async function guarded(email, test, wrong) {
    const account = store.account();
    if (!account) throw new Error('This computer has no account yet. Create one first.');
    const person = byEmail(account, email);
    if (!person) { await seal('no such person'); throw new Error(wrong); }
    if (person.waitUntil > Date.now()) throw new Error('Too many wrong tries. Wait 30 seconds and try again.');
    if (!await test(person)) {
      const missed = (byEmail(store.account(), email)?.missed ?? 0) + 1;
      change(person.id, { missed: missed >= 5 ? 0 : missed, waitUntil: missed >= 5 ? Date.now() + 30000 : 0 });
      throw new Error(wrong);
    }
    return change(person.id, { missed: 0, waitUntil: 0 });
  }
  // Someone signing in with a first password from the owner has to choose their own before anything opens.
  async function signIn({ email, password, keep }) {
    const person = await guarded(email, kept => matches(String(password ?? ''), kept.password), 'The email or password is wrong.');
    if (person.first) return 'first';
    begin(person, keep);
    return '';
  }
  async function choose({ email, current, password, keep }) {
    checkPassword(password);
    if (password === current) throw new Error('Choose a password that is different from the first one.');
    const person = await guarded(email, kept => matches(String(current ?? ''), kept.password), 'The first password is wrong. Sign in again.');
    begin(change(person.id, { password: await seal(password), first: false }), keep);
  }
  async function recover({ email, code, password, keep }) {
    checkPassword(password);
    const person = await guarded(email, kept => kept.recovery ? matches(tidyCode(code), kept.recovery) : false, 'The email or recovery code is wrong.');
    const next = makeCode();
    begin(change(person.id, { password: await seal(password), recovery: await seal(tidyCode(next)), signedOutAt: Date.now() }), keep);
    return next;
  }
  // Changes to a person's own login need their current password, so an unlocked screen is not enough.
  async function confirmed(current) {
    const me = session();
    if (!me) throw new Error('Sign in again to do this.');
    return guarded(me.email, kept => matches(String(current ?? ''), kept.password), 'Your current password is wrong.');
  }
  async function updateDetails({ name, email, current }) {
    owner();
    const { id } = await confirmed(current);
    change(id, details(name, email, store.account(), id));
  }
  async function changePassword({ current, password }) {
    checkPassword(password);
    if (password === current) throw new Error('Choose a password that is different from your current one.');
    const keep = Boolean(read('localStorage', SESSION));
    const { id } = await confirmed(current);
    begin(change(id, { password: await seal(password), signedOutAt: Date.now() }), keep);
  }
  async function renewCode({ current }) {
    owner();
    const { id } = await confirmed(current);
    const code = makeCode();
    change(id, { recovery: await seal(tidyCode(code)) });
    return code;
  }
  function signOut() {
    const person = session();
    if (person) change(person.id, { signedOutAt: Date.now() + 1 });
    forget('sessionStorage', SESSION);
    forget('localStorage', SESSION);
  }

  /* ---------- people ---------- */
  function owner() { if (session()?.role !== 'Owner') throw new Error('Only the owner can change this.'); }
  function staffRole(role) { if (!['Manager', 'Staff'].includes(role)) throw new Error('Choose Manager or Staff.'); return role; }
  function other(id) {
    owner();
    const person = store.account().people.find(item => item.id === id);
    if (!person) throw new Error('This person was already removed.');
    if (person.role === 'Owner') throw new Error('The owner cannot be changed here.');
    return person;
  }
  async function addPerson({ name, email, role }) {
    owner(); staffRole(role);
    details(name, email, store.account());
    const password = makePassword(12), sealed = await seal(password);
    owner();
    const account = store.account(), entry = details(name, email, account);
    if (account.people.length >= LIMIT) throw new Error(`Clarion holds up to ${LIMIT} people.`);
    store.save({ ...account, people: [...account.people, { id: globalThis.crypto.randomUUID(), ...entry, role, password: sealed, first: true, createdAt: Date.now(), ...fresh }] });
    return { ...entry, password };
  }
  async function resetPerson(id) {
    const { name, email } = other(id);
    const password = makePassword(12), sealed = await seal(password);
    other(id);
    change(id, { password: sealed, first: true, ...fresh, signedOutAt: Date.now() + 1 });
    return { name, email, password };
  }
  function setRole(id, role) { other(id); change(id, { role: staffRole(role) }); }
  function removePerson(id) { other(id); const account = store.account(); store.save({ ...account, people: account.people.filter(person => person.id !== id) }); }
  const people = () => (store.account()?.people ?? []).map(({ id, name, email, role, first }) => ({ id, name, email, role, first: Boolean(first) }));

  // Empty when allowed, otherwise the reason. Without an account everyone can do everything, as before.
  function refusal(action) {
    if (!store.account()) return '';
    const role = session()?.role;
    if (role === 'Owner') return '';
    if (OWNER.includes(action)) return 'Only the owner can do this.';
    if (APPROVE.includes(action) && role !== 'Manager') return 'Only the owner or a manager can approve this.';
    return role ? '' : 'Sign in again to do this.';
  }
  const who = () => session()?.name ?? '';

  const pub = { create, signIn, choose, recover, signOut, session: () => { const found = session(); return found && { id: found.id, name: found.name, email: found.email, role: found.role }; }, makePassword, skipped: store.skipped, exists: () => Boolean(store.account()), business: () => store.account()?.business ?? '', addPerson, resetPerson, setRole, removePerson, updateDetails, changePassword, renewCode, people, refusal, who, APPROVE, OWNER };
  if (!page) { globalThis.ClarionAccount = Object.freeze(pub); return; }

  /* ---------- the page ---------- */
  const locked = () => !session() && !(store.skipped() && !store.account());
  if (locked()) page.dataset.account = 'locked';

  const field = (id, label, type, complete, extra = '') => `<label class="account-field" for="account-${id}"><span>${label}</span><input id="account-${id}" name="${id}" type="${type}" autocomplete="${complete}" maxlength="254" ${extra}></label>`;
  const secret = (label, complete, making) => `<div class="account-field"><div class="account-label"><label for="account-password">${label}</label>${making ? '<button type="button" class="account-link" data-account="make">Make one for me</button>' : '<button type="button" class="account-link" data-account="recover">Forgot password?</button>'}</div>
    <div class="account-secret"><input id="account-password" name="password" type="password" autocomplete="${complete}" maxlength="200" spellcheck="false" autocapitalize="none" required${making ? ' aria-describedby="account-hint"' : ''}><button type="button" data-account="show" aria-pressed="false" aria-label="Show password">Show</button></div>
    ${making ? `<p class="account-hint" id="account-hint">At least ${SHORTEST} characters.</p>` : ''}</div>`;
  const keep = '<label class="account-keep"><input type="checkbox" name="keep"><span>Keep me signed in on this computer</span></label>';
  const views = {
    create: { title: 'Create your account', intro: 'You are the owner. You can add your staff once you are in.', button: 'Create account', busy: 'Creating account',
      body: () => `<div class="account-pair">${field('name', 'Your name', 'text', 'name', 'required')}${field('business', 'Business name <i>optional</i>', 'text', 'organization')}</div>${field('email', 'Email', 'email', 'username', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${secret('Password', 'new-password', true)}${keep}`,
      foot: '<button type="button" class="account-link" data-account="skip">Use Clarion without an account</button>' },
    signin: { title: 'Sign in', intro: 'Welcome back. Your records are on this computer.', button: 'Sign in', busy: 'Signing in',
      body: () => `${field('email', 'Email', 'email', 'username', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${secret('Password', 'current-password', false)}${keep}`, foot: '' },
    recover: { title: 'Set a new password', intro: 'Owners: use the recovery code you saved. Staff and managers: ask the owner for a new first password.', button: 'Save and sign in', busy: 'Saving password',
      body: () => `${field('email', 'Email', 'email', 'username', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${field('code', 'Recovery code', 'text', 'off', 'required placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" spellcheck="false" class="account-mono"')}${secret('New password', 'new-password', true)}${keep}`,
      foot: '<button type="button" class="account-link" data-account="signin">Back to sign in</button>' },
    first: { title: 'Choose your password', intro: 'The owner gave you a first password. Now set one that only you know.', button: 'Save and open Clarion', busy: 'Saving password',
      body: () => `<input type="hidden" name="email">${secret('New password', 'new-password', true)}${keep}`, foot: '<button type="button" class="account-link" data-account="signin">Back to sign in</button>' }
  };

  let screen, view, codeShown = '', firstPassword = '';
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
      if (chosen === 'first') values.current = firstPassword;
      const next = await { create, signin: signIn, recover, first: choose }[chosen](values);
      if (next === 'first') { firstPassword = values.password; draw('first'); }
      else if (next) drawCode(next); else open();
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
    codeShown = firstPassword = '';
    screen.remove();
    screen = null;
    delete page.dataset.account;
    document.querySelector('.layout').inert = false;
    showWho();
    redraw();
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

  function leave() { signOut(); location.reload(); }
  // The name and the sign-out button, above Settings at the foot of the menu.
  function showWho() {
    document.querySelector('.account-who')?.remove();
    const account = session(), row = document.createElement('div');
    row.className = 'account-who';
    row.innerHTML = `<div><strong></strong><small></small></div><button type="button" class="button button-outline button-small">${account ? 'Sign out' : 'Create'}</button>`;
    row.querySelector('strong').textContent = account ? account.name : 'No account';
    row.querySelector('small').textContent = account ? account.role : 'Anyone here can open this';
    row.querySelector('button').addEventListener('click', () => {
      if (account) leave(); else { row.remove(); lock(); }
    });
    document.querySelector('.sidebar-foot').before(row);
  }

  document.addEventListener('DOMContentLoaded', () => { if (locked()) lock(); else showWho(); });
  // The app's own shortcuts, such as Ctrl+K for search, must not open anything over the login page.
  addEventListener('keydown', event => { if (page.dataset.account === 'locked' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  // Signing out, or a change by the owner, reaches the other windows too.
  addEventListener('storage', event => {
    if (event.key !== KEY || page.dataset.account === 'locked') return;
    if (locked()) location.reload(); else { showWho(); redraw(); }
  });

  /* ---------- the People page ---------- */
  const esc = value => String(value ?? '').replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter]);
  const team = { given: null, removing: '', error: '', notice: '' };
  let redraw = () => {};
  function renderPeople() {
    const me = session(), list = people(), head = '<div class="business-head"><div><h1>People and roles</h1><p>Each person signs in with their own email, so you can see who did what.</p></div></div>';
    if (!me) return `<div class="business-view people-page">${head}<section class="panel business-panel"><div class="business-body"><p>Create the owner account first. Then you can add your staff here.</p><button type="button" class="button button-dark" data-people="create">Create owner account</button></div></section></div>`;
    const boss = me.role === 'Owner';
    const row = person => `<li class="people-row"><div class="people-name"><strong>${esc(person.name)}${person.id === me.id ? ' (you)' : ''}</strong><small>${esc(person.email)}${person.first ? ' · Has not signed in yet' : ''}</small></div>
      ${boss && person.role !== 'Owner' ? `<label><span class="sr-only">Role for ${esc(person.name)}</span><select data-people="role" data-id="${esc(person.id)}">${['Manager', 'Staff'].map(role => `<option${role === person.role ? ' selected' : ''}>${role}</option>`).join('')}</select></label>
      <button type="button" class="button button-outline button-small" data-people="reset" data-id="${esc(person.id)}" aria-label="New password for ${esc(person.name)}">New password</button><button type="button" class="button button-outline button-small" data-people="remove" data-id="${esc(person.id)}" aria-label="Remove ${esc(person.name)}">Remove</button>` : `<span class="badge">${esc(person.role)}</span>`}
      ${team.removing === person.id ? `<div class="people-confirm"><p>Remove ${esc(person.name)}? They will not be able to sign in. Their past approvals stay in the records.</p><button type="button" class="button button-dark button-small" data-people="remove-yes" data-id="${esc(person.id)}">Remove</button> <button type="button" class="button button-outline button-small" data-people="remove-no">Keep</button></div>` : ''}</li>`;
    return `<div class="business-view people-page">${head}
      ${team.error ? `<div class="business-notice warn"><p role="alert">${esc(team.error)}</p></div>` : ''}${team.notice ? `<div class="business-notice"><p role="status">${esc(team.notice)}</p></div>` : ''}
      ${boss && team.given ? `<section class="panel business-panel people-given"><div class="panel-heading"><h2>First password for ${esc(team.given.name)}</h2></div><div class="business-body"><p>Give these to ${esc(team.given.name)}. The password is shown only now, and they choose their own when they sign in.</p>
        <dl><dt>Email</dt><dd>${esc(team.given.email)}</dd><dt>First password</dt><dd class="account-mono" id="people-password">${esc(team.given.password)}</dd></dl><button type="button" class="button button-dark button-small" data-people="copy">Copy both</button> <button type="button" class="button button-outline button-small" data-people="done">Done</button></div></section>` : ''}
      <section class="panel business-panel"><div class="panel-heading"><h2>People</h2></div><ul class="people-list">${list.map(row).join('')}</ul></section>
      ${boss ? `<section class="panel business-panel"><div class="panel-heading"><h2>Add a person</h2></div><div class="business-body"><form class="people-form" novalidate><label>Name<input name="name" maxlength="80" autocomplete="off" required></label><label>Email<input name="email" type="email" maxlength="254" autocomplete="off" required></label><label>Role<select name="role"><option>Staff</option><option>Manager</option></select></label><button class="button button-dark">Add person</button></form></div></section>` : ''}
      <section class="panel business-panel"><div class="panel-heading"><h2>What each role can do</h2></div><ul class="people-list">${Object.entries(ROLES).map(([role, text]) => `<li class="people-row"><div class="people-name"><strong>${role}</strong><small>${text}</small></div></li>`).join('')}</ul></section></div>`;
  }
  /* ---------- the Account page ---------- */
  const mine = { code: '', notice: '' };
  function renderAccount() {
    const me = session(), head = '<div class="business-head"><div><h1>Account</h1><p>Your own login for Clarion on this computer.</p></div></div>';
    if (!me) return `<div class="business-view people-page">${head}<section class="panel business-panel"><div class="business-body"><p>You are using Clarion without an account, so anyone at this computer can open it.</p><button type="button" class="button button-dark" data-people="create">Create owner account</button></div></section></div>`;
    const boss = me.role === 'Owner';
    const current = id => `<label>Current password<input id="${id}" name="current" type="password" maxlength="200" autocomplete="current-password" required></label>`;
    const panel = (title, body) => `<section class="panel business-panel" aria-label="${title}"><div class="panel-heading"><h2>${title}</h2></div><div class="business-body">${body}</div></section>`;
    const form = (kind, fields, action) => `<form class="people-form mine-form" data-mine="${kind}" novalidate>${fields}<button class="button button-dark">${action}</button></form>`;
    return `<div class="business-view people-page">${head}${mine.notice ? `<div class="business-notice"><p role="status">${esc(mine.notice)}</p></div>` : ''}
      ${panel('Your details', boss ? form('details', `<label>Name<input name="name" maxlength="80" autocomplete="name" value="${esc(me.name)}" required></label><label>Email<input name="email" type="email" maxlength="254" autocomplete="username" value="${esc(me.email)}" required></label>${current('mine-details')}`, 'Save details')
        : `<dl class="mine-list"><dt>Name</dt><dd>${esc(me.name)}</dd><dt>Email</dt><dd>${esc(me.email)}</dd><dt>Role</dt><dd>${esc(me.role)}</dd></dl><p class="muted-copy">The owner sets your name, email and role.</p>`)}
      ${panel('Password', form('password', `${current('mine-password')}<label>New password<input name="password" type="password" maxlength="200" autocomplete="new-password" spellcheck="false" required></label>`, 'Change password') + `<p class="muted-copy">At least ${SHORTEST} characters. <button type="button" class="account-link" data-people="make">Make one for me</button></p>`)}
      ${boss ? panel('Recovery code', mine.code ? `<p>Save this new code. The old one no longer works, and this is shown only now.</p><output class="account-code account-mono">${esc(mine.code)}</output><div class="account-actions"><button type="button" class="button button-dark button-small" data-people="copy-code">Copy code</button> <button type="button" class="button button-outline button-small" data-people="code-done">I have saved it</button></div>`
        : `<p class="muted-copy">The code sets a new password if you forget yours. Make a new one if you lost it or someone else saw it.</p>${form('code', current('mine-code'), 'Make a new code')}`) : ''}
      ${panel('Sign out', '<p class="muted-copy">The next person has to sign in with their own login.</p><button type="button" class="button button-outline" data-people="sign-out">Sign out</button>')}</div>`;
  }
  document.addEventListener('submit', event => {
    const form = event.target.closest?.('[data-mine]');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('.button'), values = Object.fromEntries(new FormData(form)), kind = form.dataset.mine;
    if (button.disabled) return;
    form.querySelector('.save-error')?.remove();
    button.disabled = true;
    ({ details: updateDetails, password: changePassword, code: renewCode })[kind](values).then(code => {
      mine.code = code || mine.code;
      mine.notice = { details: 'Details saved.', password: 'Password changed.', code: '' }[kind];
      showWho(); redraw();
    }, error => {
      button.disabled = false;
      form.insertAdjacentHTML('beforeend', `<p class="account-message save-error" role="alert">${esc(error.message)}</p>`);
    });
  });
  addEventListener('hashchange', () => { mine.notice = mine.code = ''; }, true);

  async function teamDo(work, notice = '') {
    Object.assign(team, { error: '', notice: '', removing: '' });
    try { const given = await work(); if (given?.password) team.given = given; team.notice = notice; }
    catch (error) { team.error = error.message; }
    redraw();
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button[data-people]');
    if (!button) return;
    const { people: action, id } = button.dataset;
    if (action === 'create') lock();
    else if (action === 'sign-out') leave();
    else if (action === 'make') { const box = document.querySelector('[data-mine=password] [name=password]'); box.type = 'text'; box.value = makePassword(); button.textContent = 'Make another'; }
    else if (action === 'code-done') { mine.code = ''; redraw(); }
    else if (action === 'copy-code') navigator.clipboard.writeText(mine.code).then(() => { button.textContent = 'Copied'; }, () => { button.textContent = 'Select the code and copy it yourself'; });
    else if (action === 'reset') { button.disabled = true; void teamDo(() => resetPerson(id)); }
    else if (action === 'remove') { Object.assign(team, { removing: id, error: '', notice: '' }); redraw(); }
    else if (action === 'remove-no') { team.removing = ''; redraw(); }
    else if (action === 'remove-yes') void teamDo(() => { if (team.given?.email === people().find(person => person.id === id)?.email) team.given = null; removePerson(id); }, 'Person removed.');
    else if (action === 'done') { team.given = null; redraw(); }
    else if (action === 'copy') navigator.clipboard.writeText(`Clarion sign-in\nEmail: ${team.given.email}\nFirst password: ${team.given.password}`).then(() => { button.textContent = 'Copied'; }, () => { team.error = 'Copying is blocked here. Select the text and copy it yourself.'; redraw(); });
  });
  document.addEventListener('change', event => {
    if (event.target.dataset?.people === 'role') void teamDo(() => setRole(event.target.dataset.id, event.target.value), 'Role changed.');
  });
  document.addEventListener('submit', event => {
    const form = event.target.closest?.('.people-form');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('button'), values = Object.fromEntries(new FormData(form));
    if (button.disabled) return;
    button.disabled = true;
    addPerson(values).then(given => { Object.assign(team, { given, error: '', notice: '', removing: '' }); redraw(); }, error => {
      button.disabled = false;
      form.querySelector('.save-error')?.remove();
      form.insertAdjacentHTML('beforeend', `<p class="account-message save-error" role="alert">${esc(error.message)}</p>`);
    });
  });

  // Fits each page to the person: approvals carry the signed-in name, and actions they cannot take are not offered.
  function fit(root) {
    const me = session();
    if (!me) return;
    for (const form of root.querySelectorAll('form[data-business-form]')) {
      const reason = refusal(form.dataset.businessForm);
      if (reason) { form.outerHTML = `<p class="muted-copy role-note">${reason}</p>`; continue; }
      const box = [...APPROVE, 'decision'].includes(form.dataset.businessForm) && form.elements.author;
      if (box) { box.value = me.name; box.readOnly = true; }
    }
    for (const button of root.querySelectorAll('button[data-business]')) if (refusal(button.dataset.business)) button.remove();
    if (refusal('backup-restore')) root.querySelector('#backup-file')?.closest('label')?.remove();
  }
  globalThis.ClarionAccount = Object.freeze({ ...pub, renderPeople, renderAccount, fit, onChange: draw => { redraw = draw; } });
})();

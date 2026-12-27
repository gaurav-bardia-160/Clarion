// The login page. Runs in the head, before the page is drawn, so nothing shows before sign-in.
// One business per computer, with a login for each person. Records are encrypted with one random key. Each person's password
// (and the owner's recovery code) locks a copy of that key, so without one of them the saved records cannot be read.
// Roles are kept by the app, not by the encryption: everyone who signs in holds the same key. Emails are not checked.
(() => {
  'use strict';
  const KEY = 'clarion-account-v1', SESSION = 'clarion-session-v1', ROUNDS = 600000, OLD_ROUNDS = 310000, SHORTEST = 10;
  const READY = 'clarion-ready-v1', ACTIVE = 'clarion-active-v1', OPEN = 'clarion-open:', SIGNER = 'clarion-signer-v1';
  // Settings that hold business details. They are encrypted too once there is an account.
  const PRIVATE = ['clarion-growth-v1', 'relay-cases-v2', 'relay-work-person-v1'];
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
  const unhex = text => Uint8Array.from(text.match(/../g) ?? [], pair => parseInt(pair, 16));
  const random = size => globalThis.crypto.getRandomValues(new Uint8Array(size));
  const encode = text => new TextEncoder().encode(text);

  /* ---------- the lock on the records ---------- */
  async function derive(secret, salt, rounds, use) {
    const { subtle } = globalThis.crypto;
    const source = await subtle.importKey('raw', encode(secret), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: rounds }, source, { name: 'AES-GCM', length: 256 }, false, [use]);
  }
  // Locks a copy of the records' key with a password. Opening the copy is also how a password is checked.
  async function wrap(secret, key) {
    const salt = hex(random(16)), iv = random(12);
    const box = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(secret, salt, ROUNDS, 'encrypt'), key);
    return { salt, rounds: ROUNDS, iv: hex(iv), box: hex(box) };
  }
  async function unwrap(secret, kept) {
    const lock = await derive(secret, kept.salt, kept.rounds, 'decrypt');
    try { return new Uint8Array(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(kept.iv) }, lock, unhex(kept.box))); } catch { return null; }
  }
  // Accounts made before records were encrypted kept a hash of the password.
  async function oldMatch(secret, kept) {
    const { subtle } = globalThis.crypto;
    const source = await subtle.importKey('raw', encode(secret), 'PBKDF2', false, ['deriveBits']);
    return hex(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(kept.salt), iterations: OLD_ROUNDS }, source, 256)) === kept.hash;
  }

  // ---------- owner signature on roles ----------
  // Each person's role is signed by an owner-held ECDSA key. The private key is wrapped under owner credentials only,
  // so a signed-in staff member cannot read it, and editing the stored role no longer grants powers: the signature
  // no longer matches, so the role is not trusted. The public key verifies roles and is safe to read.
  // Limit: this defeats tampering with a stored value. It cannot stop someone who runs their own JavaScript in the
  // page (devtools): a browser-only app hands the whole runtime to whoever is at the keyboard. A real boundary needs
  // per-person keys (see the security report, flaw 1).
  const SIGN = { name: 'ECDSA', namedCurve: 'P-256' }, SIGNING = { name: 'ECDSA', hash: 'SHA-256' };
  let signerKey = null, signerPriv = null;
  const trusted = new Map();
  async function makeSigner() {
    const pair = await globalThis.crypto.subtle.generateKey(SIGN, true, ['sign', 'verify']);
    return { priv: new Uint8Array(await globalThis.crypto.subtle.exportKey('pkcs8', pair.privateKey)), pub: hex(await globalThis.crypto.subtle.exportKey('raw', pair.publicKey)) };
  }
  const importPriv = priv => globalThis.crypto.subtle.importKey('pkcs8', priv, SIGN, false, ['sign']);
  // The owner's signing key is held for the session so they can manage people after the page reloads, without signing in again.
  // It is kept in this session's own storage, so another person's sign-in (a different session) cannot read it.
  const persistSigner = () => { try { if (signerPriv) box('sessionStorage')?.setItem(SIGNER, hex(signerPriv)); } catch { /* Held for this window. */ } };
  async function restoreSigner() {
    if (signerKey) return;
    const kept = box('sessionStorage')?.getItem(SIGNER);
    if (!kept) return;
    try { signerPriv = unhex(kept); signerKey = await importPriv(signerPriv); } catch { signerKey = signerPriv = null; }
  }
  const importPub = pub => globalThis.crypto.subtle.importKey('raw', unhex(pub), SIGN, false, ['verify']);
  const roleMessage = (id, role) => encode(`clarion-role\u0000${id}\u0000${role}`);
  const signRole = async (sk, id, role) => hex(await globalThis.crypto.subtle.sign(SIGNING, sk, roleMessage(id, role)));
  async function verifyRole(pub, sig, id, role) {
    try { return typeof sig === 'string' && await globalThis.crypto.subtle.verify(SIGNING, pub, unhex(sig), roleMessage(id, role)); } catch { return false; }
  }
  // Rebuilds the in-memory map of roles that carry a valid owner signature. Roles without one are not trusted.
  async function refreshTrust() {
    trusted.clear();
    const account = store.account();
    if (!account?.roleKey) return;
    let pub;
    try { pub = await importPub(account.roleKey); } catch { return; }
    for (const person of account.people) if (await verifyRole(pub, person.roleSig, person.id, person.role)) trusted.set(person.id, person.role);
  }
  // Signs every person's current role and wraps the private key under the credentials in hand. Only an owner runs this.
  async function anchorRoles(account, wraps) {
    const signer = await makeSigner(), sk = await importPriv(signer.priv), sign = {};
    for (const [part, secret] of Object.entries(wraps)) if (secret != null) sign[part] = await wrap(secret, signer.priv);
    const people = [];
    for (const person of account.people) {
      const { sign: _drop, ...rest } = person;
      people.push({ ...rest, roleSig: await signRole(sk, person.id, person.role), ...(person.role === 'Owner' ? { sign } : {}) });
    }
    signerKey = sk; signerPriv = signer.priv; persistSigner();
    const next = { ...account, roleKey: signer.pub, people };
    store.save(next);
    await refreshTrust();
    return next;
  }
  // Loads the owner's signing key from storage using the credential they just proved. Kept in memory only.
  async function loadSigner(secret, person) {
    signerKey = null; signerPriv = null;
    for (const kept of [person?.sign?.password, person?.sign?.recovery]) {
      if (!kept) continue;
      const priv = await unwrap(secret, kept);
      if (priv) { signerKey = await importPriv(priv).catch(() => null); if (signerKey) { signerPriv = priv; persistSigner(); return; } }
    }
  }
  // Re-signs the account after an owner change. Uses the in-memory key; re-anchors if it is missing.
  async function signedSave(account) {
    if (!account.roleKey || !signerKey) { store.save(account); return account; }
    const people = [];
    for (const person of account.people) people.push({ ...person, roleSig: await signRole(signerKey, person.id, person.role) });
    const next = { ...account, people };
    store.save(next);
    await refreshTrust();
    return next;
  }

  let recordKey = null;
  const cipher = (key, use) => globalThis.crypto.subtle.importKey('raw', key, 'AES-GCM', false, [use]);
  const isSealed = value => value?.sealed === 1 && value.data instanceof ArrayBuffer;
  async function sealValue(value) {
    if (!recordKey) throw new Error('Sign in to open your records.');
    const iv = random(12), data = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cipher(recordKey, 'encrypt'), encode(JSON.stringify(value)));
    return { sealed: 1, iv, data };
  }
  async function openValue(value) {
    if (!recordKey) throw new Error('Sign in to open your records.');
    try { return JSON.parse(new TextDecoder().decode(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: value.iv }, await cipher(recordKey, 'decrypt'), value.data))); }
    catch { throw new Error('These records are locked with a different key, or the saved copy is damaged. Restore a backup.'); }
  }
  const vault = Object.freeze({ needed: () => Boolean(store.account()), isSealed, seal: sealValue, open: openValue });

  // The same browser database as memory.js.
  let database;
  function openDatabase() {
    database ??= new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.open('relay-business-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('workspaces');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { database = null; reject(request.error); };
      request.onblocked = () => { database = null; reject(new Error('Close other Clarion windows, then try again.')); };
    });
    return database;
  }
  async function shelf(mode, work) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('workspaces', mode), request = work(tx.objectStore('workspaces'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('This browser could not save the locked records.'));
    });
  }
  const shelfGet = key => shelf('readonly', kept => kept.get(key));
  const shelfPut = (key, value) => shelf('readwrite', kept => kept.put(value, key));
  // Checks that the encrypted copy opens to the same thing before it takes the place of the readable one.
  async function sealed(value) {
    const box = await sealValue(value);
    if (JSON.stringify(await openValue(box)) !== JSON.stringify(value)) throw new Error('The encrypted copy did not match, so nothing was changed.');
    return box;
  }

  // Encrypts anything still readable, then opens the private settings for this window. Safe to run again.
  async function prepare() {
    for (;;) {
      const work = await shelfGet('work');
      if (!work || isSealed(work)) break;
      const box = await sealed(work);
      const done = await shelf('readwrite', kept => {
        const now = kept.get('work');
        now.onsuccess = () => { if (!isSealed(now.result) && now.result?.version === work.version) kept.put(box, 'work'); };
        return now;
      });
      if (isSealed(done) || done?.version === work.version) break;
    }
    for (const name of PRIVATE) {
      const plain = box('localStorage').getItem(name);
      if (plain !== null) { await shelfPut(`private:${name}`, await sealed(plain)); forget('localStorage', name); }
      const kept = await shelfGet(`private:${name}`);
      if (kept) box('sessionStorage').setItem(OPEN + name, await openValue(kept)); else forget('sessionStorage', OPEN + name);
    }
    write('sessionStorage', READY, opened()?.at ?? 0);
  }
  const closeSettings = () => { for (const name of PRIVATE) forget('sessionStorage', OPEN + name); forget('sessionStorage', READY); };

  // Where the other pages keep private settings. Without an account they stay in the browser's plain storage, as before.
  let saving = Promise.resolve();
  const settings = Object.freeze({
    get(name) {
      if (!store.account()) return box('localStorage')?.getItem(name) ?? null;
      return recordKey ? box('sessionStorage')?.getItem(OPEN + name) ?? null : null;
    },
    set(name, value) {
      if (!store.account()) { box('localStorage').setItem(name, value); return; }
      if (!recordKey) throw new Error('Sign in to save this.');
      if (!idle) box('sessionStorage').setItem(OPEN + name, value);
      saving = saving.catch(() => {}).then(async () => shelfPut(`private:${name}`, await sealValue(value)));
      saving.catch(() => {});
    },
    settled: () => saving
  });

  const tidyEmail = email => String(email ?? '').trim().toLowerCase();
  const tidyName = name => String(name ?? '').trim().replace(/\s+/gu, ' ').slice(0, 80);
  function checkPassword(password, person = {}) {
    const text = String(password ?? ''), low = text.toLowerCase();
    if (text.length < SHORTEST) throw new Error(`Use at least ${SHORTEST} characters, or let Clarion suggest one.`);
    if (text.length > 200) throw new Error('Use a password of 200 characters or fewer.');
    const known = [tidyEmail(person.email).split('@')[0], ...tidyName(person.name).toLowerCase().split(' ')].filter(word => word.length >= 4);
    if (new Set(low).size < 5 || /^(password|passw0rd|clarion|qwerty|asdfgh|abc123|abcdef|letmein|welcome|admin|iloveyou|0?12345|98765)[a-z0-9]{0,6}[^a-z]{0,6}$/.test(low) || /^\d+$/.test(low)
      || known.some(word => low.includes(word) && low.replace(word, '').length < 6)) throw new Error('This password is easy to guess. Use a few unrelated words, or let Clarion suggest one.');
  }

  // What each role may do. The checks in business.js use this list too, so hiding a button is never the only guard.
  const ROLES = {
    Owner: 'Everything, including people, deleting and restoring',
    Manager: 'Add and check bills, approve them, set approval rules, record events for the day recap',
    Staff: 'Add and check bills, but not approve them. Read the day recap'
  };
  const APPROVE = ['approve-quote', 'verify-invoice', 'manager-review', 'draft-invoice-policy', 'publish-invoice-policy', 'approve-spec', 'plan-review'];
  const RECORD = ['recap-event'];
  // Forms that carry the signed-in person's name.
  const NAMED = [...APPROVE, ...RECORD, 'decision', 'handover-save', 'handover-ack', 'commitment-save', 'commitment-update', 'guide-save'];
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
    // A copy goes beside the records, so clearing one kind of storage cannot leave records that nobody can unlock.
    save(account) { write('localStorage', KEY, account); shelfPut('account', account).catch(() => {}); },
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
  const opened = () => read('sessionStorage', SESSION) ?? read('localStorage', SESSION);
  function session() {
    const found = opened();
    const account = store.account();
    const person = found?.key && account?.people.find(item => item.id === found.id);
    if (!(person?.password?.box && !person.first && found.at >= (person.signedOutAt ?? 0))) return null;
    // Once roles are signed, only a role with a valid owner signature is trusted; a tampered stored role falls to Staff.
    const role = account.roleKey ? (trusted.get(person.id) ?? 'Staff') : person.role;
    return { ...person, role };
  }
  async function begin(person, keep, key, secret) {
    forget('localStorage', SESSION);
    forget('sessionStorage', SESSION);
    recordKey = key;
    await loadSigner(secret, store.account()?.people.find(item => item.id === person.id) ?? person);
    write(keep ? 'localStorage' : 'sessionStorage', SESSION, { id: person.id, at: Date.now(), key: hex(key) });
    await prepare();
    await refreshTrust();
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
  const fresh = { signedOutAt: 0, missed: 0, waitUntil: 0, locks: 0 };

  // Each block of five wrong tries locks sign-in for longer than the last, so guessing
  // slows to a crawl: 30 seconds, then 1, 3, 10 and 30 minutes. A correct sign-in clears it.
  const WAITS = [30000, 60000, 180000, 600000, 1800000];
  const penalty = locks => WAITS[Math.min(Math.max(locks, 1) - 1, WAITS.length - 1)];
  const waitMessage = ms => {
    const span = ms >= 60000 ? `${Math.ceil(ms / 60000)} minute${ms >= 120000 ? 's' : ''}` : `${Math.ceil(ms / 1000)} seconds`;
    return `Too many wrong tries. Wait ${span} and try again.`;
  };

  async function create({ name, business, email, password, keep }) {
    const taken = () => { if (store.account()) throw new Error('This computer already has an account. Sign in instead.'); };
    taken();
    const entry = details(name, email);
    checkPassword(password, entry);
    if (isSealed(await shelfGet('work'))) throw new Error('The records here are locked by an account that is missing from this browser. Restore a backup in a new browser profile.');
    const code = makeCode(), key = random(32);
    const owner = { id: globalThis.crypto.randomUUID(), ...entry, role: 'Owner', password: await wrap(password, key), recovery: await wrap(tidyCode(code), key), createdAt: Date.now(), ...fresh };
    taken();
    store.save({ business: tidyName(business), people: [owner] });
    await anchorRoles(store.account(), { password, recovery: tidyCode(code) });
    await begin(store.account().people.find(item => item.id === owner.id), keep, key, password);
    return code;
  }

  // Five wrong tries mean a wait that grows with each lock-out (see WAITS). The count is
  // saved, so reloading the page does not clear it.
  async function guarded(email, secret, part, wrong) {
    const account = store.account();
    if (!account) throw new Error('This computer has no account yet. Create one first.');
    const person = byEmail(account, email), kept = person?.[part];
    if (person && person.waitUntil > Date.now()) throw new Error(waitMessage(person.waitUntil - Date.now()));
    if (person && !person.password) throw new Error('Ask the owner for a new first password.');
    // An unknown email takes as long as a wrong password.
    if (!kept) { await derive('no such person', '00'.repeat(16), ROUNDS, 'decrypt'); throw new Error(wrong); }
    const old = Boolean(kept.hash), key = old ? null : await unwrap(secret, kept);
    if (!(old ? await oldMatch(secret, kept) : key)) {
      const current = byEmail(store.account(), email), missed = (current?.missed ?? 0) + 1;
      if (missed >= 5) { const locks = (current?.locks ?? 0) + 1; change(person.id, { missed: 0, locks, waitUntil: Date.now() + penalty(locks) }); }
      else change(person.id, { missed, waitUntil: 0 });
      throw new Error(wrong);
    }
    return { person: change(person.id, { missed: 0, waitUntil: 0, locks: 0 }), key, old };
  }
  // Moves an account made before records were encrypted. Only the owner can start it. Other people then need a new first password,
  // because their old one was never able to lock the key.
  async function upgrade(person, password, keep) {
    if (person.role !== 'Owner') throw new Error('Clarion now encrypts the records. The owner has to sign in once, then give you a new first password.');
    const code = makeCode(), key = random(32), [mine, recovery] = [await wrap(password, key), await wrap(tidyCode(code), key)];
    const account = store.account();
    store.save({ ...account, people: account.people.map(item => item.id === person.id ? { ...item, password: mine, recovery } : { ...item, password: null, first: true }) });
    await anchorRoles(store.account(), { password, recovery: tidyCode(code) });
    await begin(store.account().people.find(item => item.id === person.id), keep, key, password);
    return code;
  }
  // Someone signing in with a first password from the owner has to choose their own before anything opens.
  async function signIn({ email, password, keep }) {
    const { person, key, old } = await guarded(email, String(password ?? ''), 'password', 'The email or password is wrong.');
    if (old) return upgrade(person, password, keep);
    if (person.first) return 'first';
    // An older lock is replaced with a stronger one when the number of rounds goes up.
    if (person.password.rounds < ROUNDS) change(person.id, { password: await wrap(password, key) });
    await begin(person, keep, key, password);
    // An account from before role signing is signed on the owner's first sign-in (the owner holds the key).
    // Roles are only signed by someone who already holds the owner credentials, so a tampered role cannot bootstrap itself.
    if (!store.account().roleKey && store.account().people.find(item => item.id === person.id)?.role === 'Owner') await anchorRoles(store.account(), { password });
    return '';
  }
  async function choose({ email, current, password, keep }) {
    const account = store.account();
    checkPassword(password, account && byEmail(account, email));
    if (password === current) throw new Error('Choose a password that is different from the first one.');
    const { person, key } = await guarded(email, String(current ?? ''), 'password', 'The first password is wrong. Sign in again.');
    await begin(change(person.id, { password: await wrap(password, key), first: false }), keep, key);
  }
  async function recover({ email, code, password, keep }) {
    const account = store.account();
    checkPassword(password, account && byEmail(account, email));
    const { person, key, old } = await guarded(email, tidyCode(code), 'recovery', 'The email or recovery code is wrong.');
    if (old) return upgrade(person, password, keep);
    const next = makeCode();
    const updated = change(person.id, { password: await wrap(password, key), recovery: await wrap(tidyCode(next), key), signedOutAt: Date.now() });
    await begin(updated, keep, key, password);
    // Only owners hold a recovery code, so this path is owner-authenticated: re-sign roles under the new credentials.
    await anchorRoles(store.account(), { password, recovery: tidyCode(next) });
    return next;
  }
  // Changes to a person's own login need their current password, so an unlocked screen is not enough.
  async function confirmed(current) {
    const me = session();
    if (!me) throw new Error('Sign in again to do this.');
    return guarded(me.email, String(current ?? ''), 'password', 'Your current password is wrong.');
  }
  async function updateDetails({ name, email, current }) {
    owner();
    const { person: { id } } = await confirmed(current);
    change(id, details(name, email, store.account(), id));
  }
  async function changePassword({ current, password }) {
    checkPassword(password, session() ?? {});
    if (password === current) throw new Error('Choose a password that is different from your current one.');
    const keep = Boolean(read('localStorage', SESSION));
    const { person: { id }, key } = await confirmed(current);
    change(id, { password: await wrap(password, key), signedOutAt: Date.now() });
    // Keep the owner's signing key reachable under the new password (the key itself does not change).
    if (store.account().roleKey && signerPriv) {
      const acct = store.account(), box = await wrap(password, signerPriv);
      store.save({ ...acct, people: acct.people.map(p => p.id === id && p.sign ? { ...p, sign: { ...p.sign, password: box } } : p) });
    }
    await begin(store.account().people.find(p => p.id === id), keep, key, password);
  }
  async function renewCode({ current }) {
    owner();
    const { person: { id }, key } = await confirmed(current);
    const code = makeCode();
    const acct = store.account(), recovery = await wrap(tidyCode(code), key);
    const box = acct.roleKey && signerPriv ? await wrap(tidyCode(code), signerPriv) : null;
    store.save({ ...acct, people: acct.people.map(p => p.id === id ? { ...p, recovery, ...(box && p.sign ? { sign: { ...p.sign, recovery: box } } : {}) } : p) });
    return code;
  }
  function signOut() {
    const person = session();
    if (person) change(person.id, { signedOutAt: Date.now() + 1 });
    forget('sessionStorage', SESSION);
    forget('localStorage', SESSION);
    forget('sessionStorage', SIGNER);
    closeSettings();
    recordKey = null; signerKey = null; signerPriv = null; trusted.clear();
  }
  // How long an unused window stays open. A person who chose to stay signed in is not locked out.
  let idle = '';
  const lockAfter = () => store.account()?.lockAfter ?? 15;
  function setLockAfter(minutes) {
    owner();
    if (![0, 5, 15, 30, 60].includes(Number(minutes))) throw new Error('Choose a time from the list.');
    store.save({ ...store.account(), lockAfter: Number(minutes) });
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
    const password = makePassword(12), locked = await wrap(password, recordKey);
    owner();
    const account = store.account(), entry = details(name, email, account);
    if (account.people.length >= LIMIT) throw new Error(`Clarion holds up to ${LIMIT} people.`);
    if (account.roleKey && !signerKey) throw new Error('Sign out and sign in again with your password to add people.');
    const next = { ...account, people: [...account.people, { id: globalThis.crypto.randomUUID(), ...entry, role, password: locked, first: true, createdAt: Date.now(), ...fresh }] };
    await signedSave(next);
    return { ...entry, password };
  }
  async function resetPerson(id) {
    const { name, email } = other(id);
    const password = makePassword(12), locked = await wrap(password, recordKey);
    other(id);
    change(id, { password: locked, first: true, ...fresh, signedOutAt: Date.now() + 1 });
    return { name, email, password };
  }
  async function setRole(id, role) {
    other(id); staffRole(role);
    if (store.account().roleKey && !signerKey) throw new Error('Sign out and sign in again with your password to change roles.');
    const acct = store.account();
    await signedSave({ ...acct, people: acct.people.map(p => p.id === id ? { ...p, role: staffRole(role) } : p) });
  }
  function removePerson(id) { other(id); const account = store.account(); store.save({ ...account, people: account.people.filter(person => person.id !== id) }); }
  const people = () => (store.account()?.people ?? []).map(({ id, name, email, role, first, password }) => ({ id, name, email, role, first: Boolean(first), waiting: !password?.box }));

  // Empty when allowed, otherwise the reason. Without an account everyone can do everything, as before.
  function refusal(action) {
    if (!store.account()) return '';
    const role = session()?.role;
    if (role === 'Owner') return '';
    if (OWNER.includes(action)) return 'Only the owner can do this.';
    if (APPROVE.includes(action) && role !== 'Manager') return 'Only the owner or a manager can approve this.';
    if (RECORD.includes(action) && role !== 'Manager') return 'Only the owner or a manager can record events.';
    return role ? '' : 'Sign in again to do this.';
  }
  const who = () => session()?.name ?? '';

  const pub = { create, signIn, choose, recover, signOut, session: () => { const found = session(); return found && { id: found.id, name: found.name, email: found.email, role: found.role }; }, makePassword, skipped: store.skipped, exists: () => Boolean(store.account()), business: () => store.account()?.business ?? '', addPerson, resetPerson, setRole, removePerson, updateDetails, changePassword, renewCode, people, refusal, who, vault, settings, lockAfter, setLockAfter, APPROVE, NAMED, OWNER };
  if (!page) { globalThis.ClarionAccount = Object.freeze(pub); return; }

  /* ---------- the page ---------- */
  const ready = () => read('sessionStorage', READY) === opened()?.at;
  const locked = () => store.account() ? !session() || !ready() : !store.skipped();
  if (session()) { recordKey = unhex(opened().key); Promise.all([restoreSigner(), refreshTrust()]).then(() => redraw()); }
  if (locked()) page.dataset.account = 'locked';

  // Browsers put their own password pop-up on password boxes and ignore requests not to. A text box with hidden letters does not get it.
  // Where the letters cannot be hidden this way, an ordinary password box is used.
  const hides = globalThis.CSS?.supports?.('-webkit-text-security', 'disc') ?? false;
  const secretBox = complete => hides ? 'type="text" class="account-masked" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true"' : `type="password" autocomplete="${complete}"`;
  const isHidden = input => hides ? input.classList.contains('account-masked') : input.type === 'password';
  const setHidden = (input, on) => { if (hides) input.classList.toggle('account-masked', on); else input.type = on ? 'password' : 'text'; };
  for (const kind of ['copy', 'cut']) document.addEventListener(kind, event => { if (event.target.classList?.contains('account-masked')) event.preventDefault(); });

  const field = (id, label, type, complete, extra = '') => `<label class="account-field" for="account-${id}"><span>${label}</span><input id="account-${id}" name="${id}" type="${type}" autocomplete="${complete}" maxlength="254" ${extra}></label>`;
  const secret = (label, complete, making) => `<div class="account-field"><div class="account-label"><label for="account-password">${label}</label>${making ? '<button type="button" class="account-link" data-account="make">Suggest password</button>' : '<button type="button" class="account-link" data-account="recover">Forgot password?</button>'}</div>
    <div class="account-secret"><input id="account-password" name="password" ${secretBox(complete)} maxlength="200" required${making ? ' aria-describedby="account-hint"' : ''}><button type="button" data-account="show" aria-pressed="false" aria-label="Show password">Show</button></div>
    ${making ? `<p class="account-hint" id="account-hint">At least ${SHORTEST} characters.</p>` : ''}</div>`;
  const keep = '<label class="account-keep"><input type="checkbox" name="keep"><span>Keep me signed in on this computer <i>only if nobody else uses it</i></span></label>';
  const views = {
    create: { title: 'Create your account', intro: 'You are the owner. You can add your staff once you are in.', button: 'Create account', busy: 'Creating account',
      body: () => `<div class="account-pair">${field('name', 'Your name', 'text', 'name', 'required')}${field('business', 'Business name <i>optional</i>', 'text', 'organization')}</div>${field('email', 'Email', 'email', 'email', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${secret('Password', 'new-password', true)}${keep}`,
      foot: '<button type="button" class="account-link" data-account="skip">Use Clarion without an account</button>' },
    signin: { title: 'Sign in', intro: 'Welcome back. Your records are on this computer.', button: 'Sign in', busy: 'Signing in',
      body: () => `${field('email', 'Email', 'email', 'off', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${secret('Password', 'current-password', false)}${keep}`, foot: '' },
    recover: { title: 'Set a new password', intro: 'Owners: use the recovery code you saved. Staff and managers: ask the owner for a new first password.', button: 'Save and sign in', busy: 'Saving password',
      body: () => `${field('email', 'Email', 'email', 'off', 'required inputmode="email" autocapitalize="none" spellcheck="false"')}${field('code', 'Recovery code', 'text', 'off', 'required placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" spellcheck="false" class="account-mono"')}${secret('New password', 'new-password', true)}${keep}`,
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
    at('.account-card').innerHTML = `<h1 id="account-title" tabindex="-1">Save your recovery code</h1><p class="account-intro">Your records are now encrypted. If you forget your password, this code is the only way back in. Without both, nobody can open the records, including us. It is shown only once.</p><output class="account-code account-mono"></output><div class="account-actions"><button type="button" class="button button-outline" data-account="copy-code">Copy code</button></div><p class="account-message" role="alert"></p><label class="account-keep"><input type="checkbox" id="account-saved"><span>I have saved this code somewhere safe</span></label><button type="button" class="button button-dark account-submit" data-account="enter" disabled>Open Clarion</button>`;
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
      else if (next) drawCode(next); else enter();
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
    const show = on => { const toggle = at('[data-account=show]'); setHidden(password, !on); toggle.textContent = on ? 'Hide' : 'Show'; toggle.setAttribute('aria-pressed', String(on)); toggle.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); };
    if (action === 'show') show(isHidden(password));
    else if (action === 'make') {
      password.value = makePassword();
      show(true);
      button.textContent = 'Suggest another';
      say('');
      at('#account-hint').innerHTML = 'Save this password before you go on. <button type="button" class="account-link" data-account="copy">Copy password</button>';
    } else if (action === 'copy') copy(password.value, button);
    else if (action === 'copy-code') copy(codeShown, button);
    else if (action === 'recover' || action === 'signin') draw(action);
    else if (action === 'enter') enter();
    else if (action === 'skip') try { store.skip(); open(); } catch (error) { say(error.message); }
  }

  // The other pages start again after a sign-in, so they read the opened records. After an automatic lock the same person carries on
  // where they were, with anything they had typed.
  function enter() {
    if (idle && session()?.id === idle) { idle = ''; last = Date.now(); open(false); } else location.reload();
  }
  function open(fresh = true) {
    codeShown = firstPassword = '';
    screen.remove();
    screen = null;
    delete page.dataset.account;
    document.querySelector('.layout').inert = false;
    showWho();
    if (!fresh) return;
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
    // If only the account was cleared from this browser, the copy beside the records brings it back.
    if (!store.account()) Promise.all([shelfGet('work'), shelfGet('account')]).then(([work, kept]) => {
      if (isSealed(work) && kept?.people?.length && !store.account()) { write('localStorage', KEY, kept); location.reload(); }
    }).catch(() => {});
  }

  // Lets a setting that is still being encrypted finish first.
  async function leave() { await saving.catch(() => {}); signOut(); location.reload(); }
  // The name and the sign-out button, above Settings at the foot of the menu.
  function showWho() {
    document.querySelector('.account-who')?.remove();
    const account = session(), row = document.createElement('div');
    row.className = 'account-who';
    row.innerHTML = `<div><strong></strong><small></small></div><button type="button" class="button button-outline button-small">${account ? 'Sign out' : 'Create'}</button>`;
    row.querySelector('strong').textContent = account ? account.name : 'No account';
    row.querySelector('small').textContent = account ? account.role : 'Anyone here can open this';
    row.querySelector('button').addEventListener('click', () => {
      if (account) void leave(); else { row.remove(); lock(); }
    });
    document.querySelector('.sidebar-foot').before(row);
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!locked()) { refreshTrust().then(() => { showWho(); redraw(); }); return; }
    // A new window of someone who stays signed in: open their settings first, then start.
    if (session()) prepare().then(() => { if (ready()) location.reload(); else lock(); }, error => { signOut(); lock(); say(error.message); });
    else lock();
  });
  let last = Date.now();
  const active = () => Math.max(last, Number(read('localStorage', ACTIVE)) || 0);
  function checkIdle() {
    const minutes = lockAfter();
    if (!minutes || idle || screen || !read('sessionStorage', SESSION) || !session() || Date.now() - active() < minutes * 60000) return;
    idle = session().id;
    forget('sessionStorage', SESSION);
    closeSettings();
    document.querySelectorAll('dialog[open]').forEach(item => item.close());
    lock();
    at('[name=email]').value = store.account().people.find(person => person.id === idle)?.email ?? '';
    at('[name=password]').focus();
    say('Clarion locked itself because nobody was using it.');
  }
  // The wait is checked before a movement counts, so waking a sleeping computer does not unlock it.
  function touched() {
    checkIdle();
    if (screen || Date.now() - last < 5000) return;
    last = Date.now();
    if (session()) try { write('localStorage', ACTIVE, last); } catch { /* This window still keeps its own time. */ }
  }
  for (const kind of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(kind, touched, { capture: true, passive: true });
  setInterval(checkIdle, 15000);
  // The app's own shortcuts, such as Ctrl+K for search, must not open anything over the login page.
  addEventListener('keydown', event => { if (page.dataset.account === 'locked' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  // Signing out, or a change by the owner, reaches the other windows too.
  addEventListener('storage', event => {
    if (event.key !== KEY || page.dataset.account === 'locked') return;
    refreshTrust().then(() => { if (locked()) location.reload(); else { showWho(); redraw(); } });
  });

  /* ---------- the People page ---------- */
  const esc = value => String(value ?? '').replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter]);
  const team = { given: null, removing: '', error: '', notice: '' };
  let redraw = () => {};
  function renderPeople() {
    const me = session(), list = people(), head = '<div class="business-head"><div><h1>People and roles</h1><p>Each person signs in with their own email, so you can see who did what.</p></div></div>';
    if (!me) return `<div class="business-view people-page">${head}<section class="panel business-panel"><div class="business-body"><p>Create the owner account first. Then you can add your staff here.</p><button type="button" class="button button-dark" data-people="create">Create owner account</button></div></section></div>`;
    const boss = me.role === 'Owner';
    const row = person => `<li class="people-row"><div class="people-name"><strong>${esc(person.name)}${person.id === me.id ? ' (you)' : ''}</strong><small>${esc(person.email)}${person.first ? person.waiting && person.role !== 'Owner' ? ' · Needs a new password from you' : ' · Has not signed in yet' : ''}</small></div>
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
    const current = id => `<label>Current password<input id="${id}" name="current" ${secretBox('current-password')} maxlength="200" required></label>`;
    const panel = (title, body) => `<section class="panel business-panel" aria-label="${title}"><div class="panel-heading"><h2>${title}</h2></div><div class="business-body">${body}</div></section>`;
    const form = (kind, fields, action) => `<form class="people-form mine-form" data-mine="${kind}" novalidate>${fields}<button class="button button-dark">${action}</button></form>`;
    return `<div class="business-view people-page">${head}${mine.notice ? `<div class="business-notice"><p role="status">${esc(mine.notice)}</p></div>` : ''}
      ${panel('Your details', boss ? form('details', `<label>Name<input name="name" maxlength="80" autocomplete="name" value="${esc(me.name)}" required></label><label>Email<input name="email" type="email" maxlength="254" autocomplete="username" value="${esc(me.email)}" required></label>${current('mine-details')}`, 'Save details')
        : `<dl class="mine-list"><dt>Name</dt><dd>${esc(me.name)}</dd><dt>Email</dt><dd>${esc(me.email)}</dd><dt>Role</dt><dd>${esc(me.role)}</dd></dl><p class="muted-copy">The owner sets your name, email and role.</p>`)}
      ${panel('Password', form('password', `${current('mine-password')}<label>New password<input name="password" ${secretBox('new-password')} maxlength="200" required></label>`, 'Change password') + `<p class="muted-copy">At least ${SHORTEST} characters. <button type="button" class="account-link" data-people="make">Suggest password</button></p>`)}
      ${boss ? panel('Recovery code', mine.code ? `<p>Save this new code. The old one no longer works, and this is shown only now.</p><output class="account-code account-mono">${esc(mine.code)}</output><div class="account-actions"><button type="button" class="button button-dark button-small" data-people="copy-code">Copy code</button> <button type="button" class="button button-outline button-small" data-people="code-done">I have saved it</button></div>`
        : `<p class="muted-copy">The code sets a new password if you forget yours. Make a new one if you lost it or someone else saw it.</p>${form('code', current('mine-code'), 'Make a new code')}`) : ''}
      ${boss ? panel('Automatic lock', `<label class="mine-lock">Lock Clarion when nobody uses it for<select data-people="lock-after">${[[5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [0, 'Never']].map(([value, label]) => `<option value="${value}"${value === lockAfter() ? ' selected' : ''}>${label}</option>`).join('')}</select></label><p class="muted-copy">This applies to everyone, except in a browser where someone chose to stay signed in.</p>`) : ''}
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
    else if (action === 'sign-out') void leave();
    else if (action === 'make') { const box = document.querySelector('[data-mine=password] [name=password]'); setHidden(box, false); box.value = makePassword(); button.textContent = 'Suggest another'; }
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
    if (event.target.dataset?.people === 'lock-after') { try { setLockAfter(event.target.value); mine.notice = 'Automatic lock saved.'; } catch (error) { mine.notice = error.message; } redraw(); }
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
      const box = NAMED.includes(form.dataset.businessForm) && form.elements.author;
      if (box) { box.value = me.name; box.readOnly = true; }
    }
    for (const button of root.querySelectorAll('button[data-business]')) if (refusal(button.dataset.business)) button.remove();
    if (refusal('backup-restore')) root.querySelector('#backup-file')?.closest('label')?.remove();
  }
  globalThis.ClarionAccount = Object.freeze({ ...pub, renderPeople, renderAccount, fit, onChange: draw => { redraw = draw; } });
})();

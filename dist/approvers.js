(() => {
  'use strict';
  // Optional PINs for people who approve. Once someone has a PIN, approvals need a listed name and that person's PIN.
  // PINs are stored as salted hashes. This stops one person approving under another's name in the app; it does not replace a login on the computer.
  const MAX = 30, ROUNDS = 600000, LEGACY = 210000, MIN = 6, HEX = /^[0-9a-f]{32,64}$/;
  // Wrong tries are kept in the browser, so reloading the page does not clear the wait.
  const WAIT = 'clarion-pin-wait-v1', memory = new Map();
  const storage = () => { try { return globalThis.localStorage; } catch { return null; } };
  const failures = {
    all() { try { return JSON.parse(storage()?.getItem(WAIT)) ?? {}; } catch { return {}; } },
    get(id) { return memory.get(id) ?? this.all()[id]; },
    put(id, value) { if (value) memory.set(id, value); else memory.delete(id); const next = this.all(); if (value) next[id] = value; else delete next[id]; try { storage()?.setItem(WAIT, JSON.stringify(next)); } catch { /* Kept for this visit. */ } }
  };
  // A pass proves that a PIN was checked. It works for one person's current PIN, for a minute.
  const passes = new WeakMap();
  function passed(file, name, pass) {
    const kept = pass && typeof pass === 'object' ? passes.get(pass) : null;
    return Boolean(kept) && kept.salt === find(file, name)?.salt && Date.now() < kept.until;
  }
  const tidy = name => String(name ?? '').trim().replace(/\s+/gu, ' ').slice(0, 80);
  const key = name => tidy(name).normalize('NFKC').toLocaleLowerCase();
  const list = file => file?.approvers ?? [];
  const find = (file, name) => list(file).find(item => key(item.name) === key(name));
  const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');

  async function hash(pin, salt, rounds = ROUNDS) {
    const { subtle } = globalThis.crypto;
    const source = await subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
    const bytes = Uint8Array.from(salt.match(/../g), pair => parseInt(pair, 16));
    return hex(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: rounds }, source, 256));
  }

  async function verify(file, name, pin, now = Date.now()) {
    const person = find(file, name);
    if (!person) throw new Error('This name has no approval PIN. Choose a person listed under Settings, Privacy and backup.');
    const missed = failures.get(person.salt) ?? { count: 0, until: 0 };
    if (missed.until > now) throw new Error('Too many wrong PINs. Wait 30 seconds and try again.');
    if (await hash(pin, person.salt, person.rounds ?? LEGACY) !== person.hash) {
      const count = missed.count + 1;
      failures.put(person.salt, count >= 5 ? { count: 0, until: now + 30000 } : { count, until: 0 });
      throw new Error(`The PIN for ${person.name} is wrong.`);
    }
    failures.put(person.salt, null);
    const pass = Object.freeze({});
    passes.set(pass, { salt: person.salt, until: Date.now() + 60000 });
    return { ...person, pass };
  }

  // Works out the hash first, because saving to the browser's store cannot wait for it.
  async function prepare(name, pin) {
    if (!tidy(name)) throw new Error('Enter the name of the person who approves.');
    if (!new RegExp(`^\\d{${MIN},12}$`).test(String(pin ?? ''))) throw new Error(`Use a PIN of ${MIN} to 12 digits.`);
    const salt = hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
    return { name: tidy(name), salt, hash: await hash(pin, salt), rounds: ROUNDS };
  }
  function save(file, entry) {
    const others = list(file).filter(item => key(item.name) !== key(entry.name));
    if (others.length >= MAX) throw new Error(`Clarion holds up to ${MAX} approval PINs.`);
    return { ...file, approvers: [...others, entry], version: file.version + 1 };
  }
  function remove(file, name) {
    return { ...file, approvers: list(file).filter(item => key(item.name) !== key(name)), version: file.version + 1 };
  }
  const valid = entry => typeof entry?.name === 'string' && entry.name.length > 0 && entry.name.length <= 80 && HEX.test(entry.salt ?? '') && HEX.test(entry.hash ?? '')
    && (entry.rounds === undefined || (Number.isInteger(entry.rounds) && entry.rounds >= LEGACY && entry.rounds <= 5000000));

  globalThis.ClarionApprovers = Object.freeze({ list, find, verify, passed, prepare, save, remove, valid });
})();

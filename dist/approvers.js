(() => {
  'use strict';
  // Optional PINs for people who approve. Once someone has a PIN, approvals need a listed name and that person's PIN.
  // PINs are stored as salted hashes. This stops one person approving under another's name in the app; it does not replace a login on the computer.
  const MAX = 30, ROUNDS = 210000, HEX = /^[0-9a-f]{32,64}$/;
  const failures = new Map();
  const tidy = name => String(name ?? '').trim().replace(/\s+/gu, ' ').slice(0, 80);
  const key = name => tidy(name).normalize('NFKC').toLocaleLowerCase();
  const list = file => file?.approvers ?? [];
  const find = (file, name) => list(file).find(item => key(item.name) === key(name));
  const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');

  async function hash(pin, salt) {
    const { subtle } = globalThis.crypto;
    const source = await subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
    const bytes = Uint8Array.from(salt.match(/../g), pair => parseInt(pair, 16));
    return hex(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: ROUNDS }, source, 256));
  }

  async function verify(file, name, pin, now = Date.now()) {
    const person = find(file, name);
    if (!person) throw new Error('This name has no approval PIN. Choose a person listed under Business records, Approval PINs.');
    const missed = failures.get(person.salt) ?? { count: 0, until: 0 };
    if (missed.until > now) throw new Error('Too many wrong PINs. Wait 30 seconds and try again.');
    if (await hash(pin, person.salt) !== person.hash) {
      const count = missed.count + 1;
      failures.set(person.salt, count >= 5 ? { count: 0, until: now + 30000 } : { count, until: 0 });
      throw new Error(`The PIN for ${person.name} is wrong.`);
    }
    failures.delete(person.salt);
    return person;
  }

  // Works out the hash first, because saving to the browser's store cannot wait for it.
  async function prepare(name, pin) {
    if (!tidy(name)) throw new Error('Enter the name of the person who approves.');
    if (!/^\d{4,12}$/.test(String(pin ?? ''))) throw new Error('Use a PIN of 4 to 12 digits.');
    const salt = hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
    return { name: tidy(name), salt, hash: await hash(pin, salt) };
  }
  function save(file, entry) {
    const others = list(file).filter(item => key(item.name) !== key(entry.name));
    if (others.length >= MAX) throw new Error(`Clarion holds up to ${MAX} approval PINs.`);
    return { ...file, approvers: [...others, entry], version: file.version + 1 };
  }
  function remove(file, name) {
    return { ...file, approvers: list(file).filter(item => key(item.name) !== key(name)), version: file.version + 1 };
  }
  const valid = entry => typeof entry?.name === 'string' && entry.name.length > 0 && entry.name.length <= 80 && HEX.test(entry.salt ?? '') && HEX.test(entry.hash ?? '');

  globalThis.ClarionApprovers = Object.freeze({ list, find, verify, prepare, save, remove, valid });
})();

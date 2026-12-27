(() => {
  'use strict';
  // Backup files: everything saved in the working records, plus GST details and ledger names, as one JSON file.
  // A backup can come from anywhere, so reading one checks every record before anything is replaced.
  const core = globalThis.RelayImpact;
  const memory = globalThis.RelayMemory;
  const FORMAT = 'clarion-backup';
  const VERSION = 1;
  const LIMIT = 60 * 1024 * 1024;
  const plain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const lists = ['approvers', 'removals', 'records', 'events', 'reviewHistory', 'invoiceReviews', 'commitments', 'handovers', 'dayEvents', 'daySummaries', 'invoicePolicyHistory', 'invoiceManagerReviews', 'quoteApprovalHistory'];
  const maps = ['decisions', 'actions', 'problemGuides', 'quoteApprovals', 'automation', 'historyArchive', 'invoicePolicy', 'invoicePolicyDraft'];

  function create(file, settings = {}, at = new Date().toISOString()) {
    return JSON.stringify({ format: FORMAT, version: VERSION, created: at, records: file.records.length, workspace: file, settings });
  }

  // Password protection. The whole backup is encrypted, so a lost password cannot be recovered.
  const SEALED = 'clarion-backup-encrypted', ROUNDS = 600000, OLD_ROUNDS = 310000;
  const encode = bytes => { let text = ''; for (let at = 0; at < bytes.length; at += 32768) text += String.fromCharCode(...bytes.subarray(at, at + 32768)); return btoa(text); };
  const decode = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
  async function keyFor(password, salt, rounds) {
    const { subtle } = globalThis.crypto;
    const source = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, source, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(text, password) {
    if (String(password ?? '').length < 8) throw new Error('Use a backup password of at least 8 characters.');
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const data = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt, ROUNDS), new TextEncoder().encode(text));
    return JSON.stringify({ format: SEALED, version: VERSION, rounds: ROUNDS, salt: encode(salt), iv: encode(iv), data: encode(new Uint8Array(data)) });
  }
  const sealed = text => /^\uFEFF?\s*\{\s*"format"\s*:\s*"clarion-backup-encrypted"/.test(String(text).slice(0, 200));
  async function unseal(text, password) {
    let source, key;
    try { source = JSON.parse(String(text).replace(/^\uFEFF/, '')); const rounds = source.rounds ?? OLD_ROUNDS; if (!Number.isInteger(rounds) || rounds < 1 || rounds > 5000000) throw new Error('Unreadable.'); key = await keyFor(String(password ?? ''), decode(source.salt), rounds); }
    catch { throw new Error('This backup is damaged. Nothing was changed.'); }
    try { return new TextDecoder().decode(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(source.iv) }, key, decode(source.data))); }
    catch { throw new Error('The password is wrong, or the backup is damaged. Nothing was changed.'); }
  }

  // Encryption with the records' own key, for copies that stay on this computer (automatic and safety backups).
  // No password to remember; it opens only where the account is signed in. Use a password backup to move to another computer.
  const VAULT = 'clarion-backup-sealed';
  const vaultSealed = text => /^\uFEFF?\s*\{\s*"format"\s*:\s*"clarion-backup-sealed"/.test(String(text).slice(0, 200));
  async function sealWith(text, vault) {
    const box = await vault.seal(String(text));
    return JSON.stringify({ format: VAULT, version: VERSION, iv: encode(new Uint8Array(box.iv)), data: encode(new Uint8Array(box.data)) });
  }
  async function unsealWith(text, vault) {
    let source;
    try { source = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { throw new Error('This backup is damaged. Nothing was changed.'); }
    try { return await vault.open({ iv: decode(source.iv), data: decode(source.data).buffer }); }
    catch { throw new Error('This backup belongs to a different account on this computer, or it is damaged. Nothing was changed.'); }
  }

  function checkRecord(record, place) {
    const fail = reason => { throw new Error(`This backup is damaged: ${place} ${reason}. Nothing was changed.`); };
    if (!plain(record) || typeof record.id !== 'string' || !record.id) fail('has no reference');
    if (!Object.hasOwn(core.types, record.type)) fail('has an unknown type');
    if (!plain(record.fields) || Object.values(record.fields).some(value => typeof value !== 'string' || value.length > 24001)) fail('has unreadable fields');
    for (const key of ['label', 'source', 'updated', 'identity']) if (record[key] !== undefined && record[key] !== null && typeof record[key] !== 'string') fail(`has an unreadable ${key}`);
  }

  // Revision numbers and import counts are printed as numbers, so nothing except a whole number is accepted for them.
  function checkNumbers(value, depth = 0) {
    if (depth > 40) throw new Error('This backup is nested too deeply to read. Nothing was changed.');
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__') throw new Error('This backup is damaged. Nothing was changed.');
      if (key === 'revision' && item !== undefined && !Number.isSafeInteger(item)) throw new Error('This backup is damaged: a revision number is unreadable. Nothing was changed.');
      checkNumbers(item, depth + 1);
    }
  }

  function settingsFrom(value) {
    const source = plain(value) ? value : {};
    const text = (item, limit) => typeof item === 'string' ? item.trim().slice(0, limit) : '';
    const ledgers = plain(source.ledgers) ? Object.fromEntries(Object.entries(source.ledgers).filter(([, item]) => typeof item === 'string').map(([key, item]) => [key, text(item, 120)])) : {};
    return { profile: { gstin: text(source.profile?.gstin, 20), businessName: text(source.profile?.businessName, 80) }, ledgers, language: source.language === 'hi' ? 'hi' : 'en' };
  }

  function read(text) {
    let data;
    try { data = JSON.parse(String(text ?? '').replace(/^\uFEFF/, '')); } catch { throw new Error('This file is not a Clarion backup. Choose a file named clarion-backup.'); }
    if (!plain(data) || data.format !== FORMAT || !plain(data.workspace)) throw new Error('This file is not a Clarion backup. Choose a file named clarion-backup.');
    if (!Number.isInteger(data.version) || data.version > VERSION || !Number.isInteger(data.workspace.schema) || data.workspace.schema > memory.blank().schema) {
      throw new Error('This backup was made by a different version of Clarion and cannot be opened here.');
    }
    checkNumbers(data.workspace);
    const source = { ...memory.blank(), ...data.workspace };
    for (const key of lists) if (source[key] !== undefined && (!Array.isArray(source[key]) || source[key].some(item => !plain(item)))) throw new Error(`This backup is damaged: ${key} is unreadable. Nothing was changed.`);
    for (const key of maps) if (source[key] !== undefined && source[key] !== null && !plain(source[key])) throw new Error(`This backup is damaged: ${key} is unreadable. Nothing was changed.`);
    if ((source.approvers ?? []).some(entry => !globalThis.ClarionApprovers?.valid(entry))) throw new Error('This backup is damaged: approval PINs are unreadable. Nothing was changed.');
    if ((source.dayEvents ?? []).some(item => !globalThis.ClarionRecap?.validEvent(item)) || (source.daySummaries ?? []).some(item => !globalThis.ClarionRecap?.validSummary(item))) throw new Error('This backup is damaged: the day recap is unreadable. Nothing was changed.');
    const auto = source.automation ?? {};
    if (['inbox', 'runs', 'planReviews'].some(key => auto[key] !== undefined && (!Array.isArray(auto[key]) || auto[key].some(item => !plain(item)))) || (auto.fingerprints !== undefined && !plain(auto.fingerprints))) {
      throw new Error('This backup is damaged: automation is unreadable. Nothing was changed.');
    }
    if ((auto.runs ?? []).some(run => ['processed', 'saved', 'review', 'duplicates', 'unchanged', 'errors'].some(key => run[key] !== undefined && !(Number.isSafeInteger(run[key]) && run[key] >= 0)))) {
      throw new Error('This backup is damaged: an import count is unreadable. Nothing was changed.');
    }
    if (!Number.isSafeInteger(source.version) || source.version < 0) throw new Error('This backup is damaged: its version is unreadable. Nothing was changed.');
    const workspace = memory.currentWorkspace(source);
    if (workspace.records.length > core.RECORD_LIMIT) throw new Error(`This backup has more than ${core.RECORD_LIMIT.toLocaleString('en-IN')} records and cannot be opened.`);
    const ids = new Set();
    workspace.records.forEach((record, index) => {
      checkRecord(record, `record ${index + 1}`);
      if (ids.has(record.id)) throw new Error(`This backup is damaged: record ${index + 1} is repeated. Nothing was changed.`);
      ids.add(record.id);
    });
    workspace.events.forEach((event, index) => { if (event.record) checkRecord(event.record, `history entry ${index + 1}`); });
    // Run the checks every page depends on. A file that breaks them would leave the app unusable after the restore.
    try {
      core.assess(workspace.records, workspace.events, workspace.decisions, workspace.reviewHistory);
      globalThis.RelayActions?.build(workspace);
      globalThis.RelayHandover?.build(workspace);
      globalThis.RelayCommitments?.build(workspace);
      globalThis.RelaySuppliers?.build(workspace);
      globalThis.RelayAttention?.build?.(workspace);
    } catch { throw new Error('This backup is damaged and its records cannot be checked. Nothing was changed.'); }
    const created = typeof data.created === 'string' && Number.isFinite(Date.parse(data.created)) ? data.created : '';
    return { workspace, settings: settingsFrom(data.settings), created };
  }

  // What replacing the current records with the backup would do.
  function compare(current, incoming) {
    const before = new Map(current.records.map(record => [record.id, record])), after = new Map(incoming.records.map(record => [record.id, record]));
    const same = (a, b) => JSON.stringify(Object.entries(a.fields).sort()) === JSON.stringify(Object.entries(b.fields).sort());
    return {
      now: before.size, backup: after.size,
      added: [...after.keys()].filter(id => !before.has(id)).length,
      changed: [...after].filter(([id, record]) => before.has(id) && !same(before.get(id), record)).length,
      removed: [...before].filter(([id]) => !after.has(id)).map(([, record]) => record.label || record.id)
    };
  }

  // A higher version than either side makes open tabs reload and stops them saving over the restored records.
  const replace = (current, incoming) => ({ ...incoming, version: Math.max(current.version ?? 0, incoming.version ?? 0) + 1 });

  globalThis.ClarionBackup = Object.freeze({ LIMIT, create, seal, sealed, unseal, sealWith, unsealWith, vaultSealed, read, compare, replace });
})();

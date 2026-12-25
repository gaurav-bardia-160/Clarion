'use strict';

const assert = require('node:assert/strict');
for (const name of ['engine', 'impact', 'memory', 'sourcing', 'actions', 'handover', 'my-work', 'commitments', 'firewall', 'recap', 'approvers', 'backup']) require(`../dist/${name}.js`);
const { RelayMemory: memory, ClarionRecap: recap, ClarionBackup: backup } = globalThis;
const today = '2026-12-25'; // A Friday.
const event = { date: '2026-12-24', title: ' Machine 2  stopped ', details: 'Repair costs ₹4,500.', author: 'Asha Rao', important: 'yes' };
const add = (file, values, newId) => recap.save(file, { ...event, ...values }, { today, newId, timestamp: `2026-12-25T0${newId.length}:00:00.000Z` });

// Recording, changing and removing.
const blank = memory.blank();
assert.throws(() => add(blank, { title: ' ' }, 'a'), /what happened/);
assert.throws(() => add(blank, { author: ' ' }, 'a'), /manager or head/);
assert.throws(() => add(blank, { date: '2026-12-26' }, 'a'), /earlier day/);
assert.throws(() => add(blank, { date: '2026-02-30' }, 'a'), /earlier day/);
let file = add(blank, {}, 'a');
assert.equal(blank.dayEvents, undefined);
assert.equal(file.dayEvents[0].title, 'Machine 2 stopped');
file = add(file, { title: 'Gate pass rule', details: '', important: '' }, 'bb');
file = add(file, { title: 'Stock count', details: '40 boxes', date: '2026-12-21', important: '' }, 'ccc');
file = add(file, { title: 'Sunday visit', details: '', date: '2026-12-20', important: '' }, 'dddd');
const changed = recap.save(file, { ...event, title: 'Machine 2 repaired', author: 'Ravi' }, { id: 'a', revision: 1, today });
assert.deepEqual([changed.dayEvents[0].author, changed.dayEvents[0].edited.author, changed.dayEvents[0].revision], ['Asha Rao', 'Ravi', 2]);
assert.throws(() => recap.save(changed, event, { id: 'a', revision: 1, today }), /another tab/);
assert.throws(() => recap.remove(changed, 'a', 1, { author: 'Ravi' }), /another tab/);
const removed = recap.remove(changed, 'a', 2, { author: 'Ravi' });
assert.equal(removed.dayEvents.length, 3);
assert.deepEqual([removed.removals[0].labels, removed.removals[0].author], [['event Machine 2 repaired'], 'Ravi']);

const withPin = { ...changed, approvers: [{ name: 'Asha Rao', salt: 'a'.repeat(32), hash: 'b'.repeat(64) }] };
assert.throws(() => add(withPin, { pinChecked: true, pinPass: {} }, 'a'), /Enter the PIN/, 'a made-up pass is refused');
assert.throws(() => recap.remove(withPin, 'a', 2, { author: 'Asha Rao' }), /Enter the PIN/);

// Days and weeks. A week is Monday to Sunday.
assert.deepEqual([recap.period('2026-12-27', 'week').from, recap.period('2026-12-21', 'week').from, recap.period('2026-12-20', 'week').from], ['2026-12-21', '2026-12-21', '2026-12-14']);
const day = recap.build(file, { today });
assert.equal(day.date, '2026-12-24', 'opens on the last earlier day with an event');
assert.deepEqual(day.events.map(item => item.id), ['a', 'bb']);
const week = recap.build(file, { date: today, scope: 'week', today });
assert.deepEqual(week.events.map(item => item.id), ['ccc', 'a', 'bb']);
assert.equal(recap.build(blank, { today }).date, today);
assert.match(recap.message(recap.build(blank, { today })), /No events were recorded/);
assert.match(recap.message(day), /- Machine 2 stopped\. Repair costs ₹4,500\./);

// A shortened line may only leave words out. These wrong lines are the kind the real model wrote.
const ok = (line, source) => recap.faithful(line, source);
const source = 'Stock count finished. 1,120 bolts were found and 80 are short, so Ravi may order more.';
assert(ok('1,120 bolts found, 80 short. Ravi may order more.', source));
for (const wrong of ['1,120 bolts short.', '80 bolts found, 1,120 short. Ravi may order more.', '1,120 bolts found, 80 short. Ravi will order more.',
  '1,120 bolts found, 80 stolen. Ravi may order more.', source, '']) assert(!ok(wrong, source), wrong);
assert(!ok('Indigo accepted eight closures.', 'Eight closures were accepted from Indigo Moulding today.'), 'who did what cannot be swapped');
assert(!ok('Release the payment.', 'Do not release the payment to the bank.'));
assert(!ok("Don't worry, release the payment.", "Don't release the payment to the bank."));
assert(!ok('Peak agreed the second payment.', 'Peak Components agreed the payment is not due. The second payment can wait.'));
// Lines that read well but drop the word that matters.
for (const [line, from] of [
  ['Order from Harbour Works. 12 rails.', 'Order from Harbour Works cancelled. They wanted 12 rails.'],
  ['Asha said Machine 3. Should use it.', 'Asha said Machine 3 is unsafe. Nobody should use it.'],
  ['Quality check for 15 flanges.', 'Quality check failed for 15 flanges from the new batch.'],
  ['Ravi the offer from Peak Components ₹500.', 'Ravi refused the offer from Peak Components. It was ₹500.'],
  ['Payment received. ₹40,000.', 'Payment received today. ₹40,000 is still due.'],
  ['80 than the register.', 'Count is 80 fewer than the register says.'],
  ['Delivery 29 December.', 'Delivery is delayed to 29 December.'],
  ['Contract Mira Shah.', 'Contact person is Mira Shah in stores.'],
  ['Office close on Friday.', 'The office will close early on Friday.']
]) assert(!ok(line, from), line);
// Good lines from the real model.
for (const [line, from] of [
  ['Harbour Works liked inspection rail and may order 12 more.', 'Harbour Works visited the workshop. They liked the inspection rail and may order 12 more.'],
  ['Forklift battery replaced. Cost ₹32,500, 18 month warranty.', 'Forklift battery replaced. The new battery cost ₹32,500 and has an 18 month warranty.']
]) assert(ok(line, from), line);

(async () => {
  const server = (content, models = [{ name: 'qwen2.5:1.5b' }]) => {
    const calls = [];
    return Object.assign(async (url, config) => {
      calls.push([url, config]);
      return { ok: true, json: async () => url.endsWith('/api/tags') ? { models } : { message: { content } } };
    }, { calls });
  };
  file = add(file, { title: 'Office rent paid', details: 'The rent of ₹40,000 was paid to the owner by bank transfer this morning.', important: '' }, 'eeeee');
  file = add(file, { title: 'नई मशीन आई', details: 'कल चालू होगी', important: '' }, 'ffffff');
  const reply = (...texts) => JSON.stringify({ lines: texts.map((text, index) => ({ number: index + 1, text })) });
  const full = recap.build(file, { date: today, scope: 'week', today });
  const good = server(reply('Stock count 40.', 'Office rent of ₹40,000 paid by bank transfer.'));
  const summary = await recap.summarise(full, good);
  assert.deepEqual(good.calls.map(([url]) => url), ['http://127.0.0.1:11434/api/tags', 'http://127.0.0.1:11434/api/chat']);
  const sent = JSON.parse(JSON.parse(good.calls[1][1].body).messages.at(-1).content).lines.map(line => line.text);
  assert.deepEqual(sent.map(line => line.slice(0, 11)), ['Stock count', 'Office rent'], 'important, short and Hindi events are not given to the model');
  assert.equal(summary.points.length, full.events.length, 'no event is ever left out');
  assert.deepEqual(summary.points[0], { text: 'Thu, 24 Dec, 2026: Machine 2 stopped. Repair costs ₹4,500.', important: true });
  assert(summary.points.some(point => point.text.endsWith(': Office rent of ₹40,000 paid by bank transfer.')));
  assert(summary.points.some(point => point.text.endsWith('नई मशीन आई. कल चालू होगी')));

  // Kept for everyone on this computer, once for each day or week, and marked when the events change.
  let kept = recap.keep(recap.keep(file, summary), summary);
  assert.equal(kept.daySummaries.length, 1);
  const read = recap.build(kept, { date: '2026-12-22', scope: 'week', today });
  assert.equal(read.stale, false);
  assert.match(recap.message(read), /Important:\n- .*Machine 2 stopped.*\n\nAlso:/);
  assert.match(recap.message(read), /Offline AI shortened 2 of 5 events/);
  assert.equal(recap.build(kept, { today }).summary, null, 'the week summary is not shown for a day');
  const later = add(kept, { title: 'Late news', date: today }, 'ggggggg');
  assert.equal(recap.build(later, { date: today, scope: 'week', today }).stale, true);
  assert.doesNotMatch(recap.message(recap.build(later, { date: today, scope: 'week', today })), /Offline AI/, 'an outdated summary is not sent');

  await assert.rejects(recap.summarise(full, server('', [])), /not running/);
  await assert.rejects(recap.summarise(full, async () => { throw new Error('offline'); }), /not running/);
  await assert.rejects(recap.summarise(full, server('not json')), /reliably/);
  const answers = [reply('Costs ₹1.'), reply('Stock count 40.')];
  const second = await recap.summarise(full, async url => ({ ok: true, json: async () => url.endsWith('/api/tags') ? { models: [{ name: 'qwen2.5:1.5b' }] } : { message: { content: answers.shift() } } }));
  assert.equal(second.shortened, 1, 'an unusable first answer is asked for once more');
  await assert.rejects(recap.summarise(recap.build(add(blank, { title: 'Machine kharab ho gayi', details: 'Kal theek hogi, mistri aayega', important: '' }, 'a'), { today }), good), /nothing for the AI/, 'Hinglish stays as written');
  await assert.rejects(recap.summarise(full, server(reply('Costs ₹1.', 'Rent unpaid.'))), /reliably/);
  await assert.rejects(recap.summarise(recap.build(add(blank, {}, 'a'), { today }), good), /nothing for the AI/);

  // A busy day gives the model a limited number of events and still lists all of them.
  let busy = blank;
  for (let index = 0; index < 60; index += 1) busy = add(busy, { title: `Event ${index}`, details: 'Extra words here '.repeat(20), important: '' }, `id-${index}`.slice(0, 5));
  const long = server(reply('Event 0.'));
  assert.equal((await recap.summarise(recap.build(busy, { today }), long)).points.length, 60);
  assert(long.calls[1][1].body.length < 7500);

  // Backups carry the log and refuse a damaged one.
  const restored = backup.read(backup.create(kept)).workspace;
  assert.deepEqual([restored.dayEvents, restored.daySummaries], [kept.dayEvents, kept.daySummaries]);
  assert.throws(() => backup.read(backup.create({ ...kept, dayEvents: [{ id: 'x' }] })), /day recap is unreadable/);
  assert.equal(recap.build(memory.example({ team: true }), {}).events.length, 4);
  console.log('Passed the day recap checks: recording, days and weeks, checked AI summaries, outdated summaries and backups.');
})().catch(error => { console.error(error); process.exitCode = 1; });

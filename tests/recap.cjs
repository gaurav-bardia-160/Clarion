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

// Sentences are split where a person would split them.
assert.deepEqual(recap.sentences('Paid Rs. 500 to Dr. Rao at 10 a.m. today. Bill 4.5 is next!\nकाम पूरा हुआ। कल छुट्टी है।'), ['Paid Rs. 500 to Dr. Rao at 10 a.m. today.', 'Bill 4.5 is next!', 'काम पूरा हुआ।', 'कल छुट्टी है।']);

// The model may only leave out whole sentences, and never one that warns, refuses or sets a limit.
const visit = { id: 'v', title: 'Client visit', important: false, details: "They had tea. Asha's car was near the gate. The order was cancelled. They may order later. Payment is due Friday. Nobody should use Machine 3. A new price list came. It starts on Monday." };
const open = recap.choices([visit, { ...visit, id: 'w', important: true }]);
assert.deepEqual(open.map(item => item.sentence), ['They had tea.', "Asha's car was near the gate.", 'A new price list came.', 'It starts on Monday.']);
const answer = (...words) => Object.fromEntries(words.map((word, index) => [`s${index + 1}`, word]));
assert.equal(recap.checked(answer('drop', 'drop', 'drop', 'keep'), open).get('v'), 'Client visit. The order was cancelled. They may order later. Payment is due Friday. Nobody should use Machine 3. A new price list came. It starts on Monday.',
  'a sentence that the next one leans on is kept');
assert.equal(recap.checked(answer('keep', 'keep', 'keep', 'keep'), open).size, 0);
for (const bad of [null, [], {}, answer('drop', 'drop', 'drop'), answer('drop', 'drop', 'drop', 'maybe')]) assert.equal(recap.checked(bad, open), null);

(async () => {
  const server = (content, models = [{ name: 'qwen2.5:1.5b' }]) => {
    const calls = [];
    return Object.assign(async (url, config) => {
      calls.push([url, config]);
      return { ok: true, json: async () => url.endsWith('/api/tags') ? { models } : { message: { content } } };
    }, { calls });
  };
  file = add(file, { title: 'Office rent paid', details: 'The rent of ₹40,000 went by bank transfer. The owner sent a thank-you card.', important: '' }, 'eeeee');
  file = add(file, { title: 'नई मशीन आई', details: 'कल चालू होगी।', important: '' }, 'ffffff');
  const reply = (...words) => JSON.stringify(answer(...words));
  const full = recap.build(file, { date: today, scope: 'week', today });
  const good = server(reply('drop', 'keep', 'drop', 'keep'));
  const summary = await recap.summarise(full, good);
  assert.deepEqual(good.calls.map(([url]) => url), ['http://127.0.0.1:11434/api/tags', 'http://127.0.0.1:11434/api/chat']);
  assert.deepEqual(JSON.parse(good.calls[1][1].body).messages.at(-1).content.split('\n'), ['s1 [Stock count] 40 boxes', 's2 [Office rent paid] The rent of ₹40,000 went by bank transfer.',
    's3 [Office rent paid] The owner sent a thank-you card.', 's4 [नई मशीन आई] कल चालू होगी।'], 'important events are not given to the model');
  assert.equal(summary.points.length, full.events.length, 'no event is ever left out');
  assert.deepEqual(summary.points[0], { text: 'Thu, 24 Dec, 2026: Machine 2 stopped. Repair costs ₹4,500.', important: true });
  assert(summary.points.some(point => point.text.endsWith(': Office rent paid. The rent of ₹40,000 went by bank transfer.')));
  assert(summary.points.some(point => point.text.endsWith(': Stock count')));

  // Kept for everyone on this computer, once for each day or week, and marked when the events change.
  let kept = recap.keep(recap.keep(file, summary), summary);
  assert.equal(kept.daySummaries.length, 1);
  const read = recap.build(kept, { date: '2026-12-22', scope: 'week', today });
  assert.equal(read.stale, false);
  assert.match(recap.message(read), /Important:\n- .*Machine 2 stopped.*\n\nAlso:/);
  assert.match(recap.message(read), /Offline AI left out details from 2 of 5 events/);
  assert.equal(recap.build(kept, { today }).summary, null, 'the week summary is not shown for a day');
  const later = add(kept, { title: 'Late news', date: today }, 'ggggggg');
  assert.equal(recap.build(later, { date: today, scope: 'week', today }).stale, true);
  assert.doesNotMatch(recap.message(recap.build(later, { date: today, scope: 'week', today })), /Offline AI/, 'an outdated summary is not sent');

  // Changed and removed words do not stay behind in a summary, not even one that was still being written.
  const stopped = kept.dayEvents.find(item => item.title === 'Machine 2 stopped');
  const signedBy = { author: 'Ravi Mehta' };
  const removed = recap.remove(kept, stopped.id, stopped.revision, signedBy);
  assert.deepEqual(removed.daySummaries, []);
  assert.throws(() => recap.keep(removed, summary), /events changed/);
  const edited = recap.save(kept, { ...stopped, ...signedBy, title: 'Machine 3 stopped' }, { id: stopped.id, revision: stopped.revision, today });
  assert.doesNotMatch(JSON.stringify(edited), /Machine 2 stopped/);

  await assert.rejects(recap.summarise(full, server('', [])), /not running/);
  await assert.rejects(recap.summarise(full, async () => { throw new Error('offline'); }), /not running/);
  await assert.rejects(recap.summarise(full, server('not json')), /usable answer/);
  await assert.rejects(recap.summarise(full, server(reply('drop'))), /usable answer/);
  await assert.rejects(recap.summarise(full, server(reply('keep', 'keep', 'keep', 'keep'))), /nothing to leave out/);
  await assert.rejects(recap.summarise(recap.build(add(blank, {}, 'a'), { today }), good), /nothing for the AI/);

  // A busy day gives the model a limited number of events and still lists all of them.
  let busy = blank;
  for (let index = 0; index < 60; index += 1) busy = add(busy, { title: `Event ${index}`, details: 'Extra words here '.repeat(20), important: '' }, `id-${index}`.slice(0, 5));
  const long = server(reply(...Array(24).fill('drop')));
  assert.equal((await recap.summarise(recap.build(busy, { today }), long)).points.length, 60);
  assert(long.calls[1][1].body.length < 11000);

  // Backups carry the log and refuse a damaged one.
  const restored = backup.read(backup.create(kept)).workspace;
  assert.deepEqual([restored.dayEvents, restored.daySummaries], [kept.dayEvents, kept.daySummaries]);
  assert.throws(() => backup.read(backup.create({ ...kept, dayEvents: [{ id: 'x' }] })), /day recap is unreadable/);
  assert.equal(recap.build(memory.example({ team: true }), {}).events.length, 4);
  console.log('Passed the day recap checks: recording, days and weeks, checked AI summaries, outdated summaries and backups.');
})().catch(error => { console.error(error); process.exitCode = 1; });

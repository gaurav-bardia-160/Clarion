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
assert.throws(() => recap.remove(changed, 'a', 1, 'Ravi'), /another tab/);
const removed = recap.remove(changed, 'a', 2, 'Ravi');
assert.equal(removed.dayEvents.length, 3);
assert.deepEqual([removed.removals[0].labels, removed.removals[0].author], [['event Machine 2 repaired'], 'Ravi']);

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

// What the model writes is checked against the events it names.
const point = (text, events) => ({ text, events });
assert.deepEqual(recap.checked({ points: [point('Repair costs ₹9,500.', [1]), point('Nothing happened.', [7]), point('No source.', [])] }, day.events), []);
const mixed = recap.checked({ points: [point('A gate pass is needed.', [2]), point('A gate pass is needed.', [2]), point('A repair costs ₹4500.', [2])] }, day.events);
assert.deepEqual(mixed.map(item => [item.text, Boolean(item.added)]), [['A gate pass is needed.', false], ['Machine 2 stopped. Repair costs ₹4,500.', true]], 'an important event is never left out');
assert.deepEqual(recap.checked({ points: 'x' }, day.events), []);

(async () => {
  const server = (content, models = [{ name: 'qwen2.5:1.5b' }]) => {
    const calls = [];
    return Object.assign(async (url, config) => {
      calls.push([url, config]);
      return { ok: true, json: async () => url.endsWith('/api/tags') ? { models } : { message: { content } } };
    }, { calls });
  };
  const good = server(JSON.stringify({ points: [point('Machine 2 stopped and the repair costs ₹4,500.', [1])] }));
  const summary = await recap.summarise(week, good);
  assert.deepEqual(good.calls.map(([url]) => url), ['http://127.0.0.1:11434/api/tags', 'http://127.0.0.1:11434/api/chat']);
  const sent = JSON.parse(good.calls[1][1].body);
  assert.equal(JSON.parse(sent.messages[1].content).events.length, 3);
  assert.match(sent.messages[0].content, /during one week/);
  assert.equal(summary.id, 'week:2026-12-21');

  // Kept for everyone on this computer, once for each day or week, and marked when the events change.
  let kept = recap.keep(recap.keep(file, summary), summary);
  assert.equal(kept.daySummaries.length, 1);
  const read = recap.build(kept, { date: '2026-12-22', scope: 'week', today });
  assert.equal(read.stale, false);
  assert.match(recap.message(read), /written by offline AI from 3 events/);
  assert.equal(recap.build(kept, { today }).summary, null, 'the week summary is not shown for a day');
  const later = add(kept, { title: 'Late news', date: today }, 'eeeee');
  assert.equal(recap.build(later, { date: today, scope: 'week', today }).stale, true);
  assert.doesNotMatch(recap.message(recap.build(later, { date: today, scope: 'week', today })), /offline AI/, 'an outdated summary is not sent');

  await assert.rejects(recap.summarise(week, server('', [])), /not running/);
  await assert.rejects(recap.summarise(week, async () => { throw new Error('offline'); }), /not running/);
  await assert.rejects(recap.summarise(week, server('not json')), /reliable summary/);
  await assert.rejects(recap.summarise(week, server(JSON.stringify({ points: [point('Costs ₹1.', [1])] }))), /reliable summary/);

  // A busy week is shortened for the model with important events first.
  let busy = blank;
  for (let index = 0; index < 60; index += 1) busy = add(busy, { title: `Event ${index}`, details: 'x'.repeat(300), important: index === 59 ? 'yes' : '' }, `id-${index}`.slice(0, 5));
  const long = server(JSON.stringify({ points: [point('Event 59 happened.', [1])] }));
  const partial = await recap.summarise(recap.build(busy, { today }), long);
  assert(partial.read < partial.total);
  assert(long.calls[1][1].body.length < 7000);

  // Backups carry the log and refuse a damaged one.
  const restored = backup.read(backup.create(kept)).workspace;
  assert.deepEqual([restored.dayEvents, restored.daySummaries], [kept.dayEvents, kept.daySummaries]);
  assert.throws(() => backup.read(backup.create({ ...kept, dayEvents: [{ id: 'x' }] })), /day recap is unreadable/);
  assert.equal(recap.build(memory.example({ team: true }), {}).events.length, 4);
  console.log('Passed the day recap checks: recording, days and weeks, checked AI summaries, outdated summaries and backups.');
})().catch(error => { console.error(error); process.exitCode = 1; });

// node --test tools/cal27/   (run `npm install` in worker/planner first)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../../cal27/logic.js';
import * as V from '../../cal27/vault.js';
import { expand } from '../../worker/planner/src/ics.js';

const todo = (id, date, done = null) => ({ id, type: 'todo', title: id, date, done, u: 1 });
const habit = (id, from, to = null) => ({ id, type: 'habit', title: id, from, to, u: 1 });
const tick = (h, date) => ({ id: L.tickId(h, date), type: 'tick', habit: h, date, on: true, u: 1 });
const book = (...rs) => Object.fromEntries(rs.map((r) => [r.id, r]));
const ids = (records, day, today) => L.dayItems(records, day, today).all.map((i) => i.id);

test('an unfinished to-do stays on the list until it is done', () => {
  const r = book(todo('a', '2027-01-01', '2027-01-03'));
  assert.deepEqual(ids(r, '2027-01-02', '2027-01-03'), ['a']);
  assert.equal(L.progress(r, '2027-01-02', '2027-01-03').done, 0);
  assert.equal(L.progress(r, '2027-01-03', '2027-01-03').done, 1);
  assert.deepEqual(ids(r, '2027-01-04', '2027-01-04'), []);
});

test('a future to-do shows only on its own day', () => {
  const r = book(todo('a', '2027-01-05'));
  assert.deepEqual(ids(r, '2027-01-03', '2027-01-03'), []);
  assert.deepEqual(ids(r, '2027-01-05', '2027-01-03'), ['a']);
});

test('a removed habit keeps its past but leaves today', () => {
  const r = book(habit('h', '2027-01-01', '2027-01-03'));
  assert.deepEqual(ids(r, '2027-01-02', '2027-01-03'), ['h']);
  assert.deepEqual(ids(r, '2027-01-03', '2027-01-03'), []);
});

test('the streak needs half the day, and today cannot break it early', () => {
  const base = [habit('h', '2027-01-01'), habit('i', '2027-01-01'), tick('h', '2027-01-01'), tick('h', '2027-01-02')];
  assert.equal(L.streak(book(...base), '2027-01-03'), 2);
  assert.equal(L.streak(book(...base, tick('i', '2027-01-03')), '2027-01-03'), 3);
  assert.equal(L.streak(book(...base), '2027-01-04'), 0);
});

test('points and level', () => {
  const r = book(
    todo('a', '2027-01-01', '2027-01-01'), habit('h', '2027-01-01'), tick('h', '2027-01-01'),
    { id: 'g', type: 'goal', u: 1 }, { id: 's', type: 'step', goal: 'g', done: '2027-01-01', u: 1 },
  );
  assert.equal(L.points(r), 30);
  r.g.del = true;
  assert.equal(L.points(r), 20);
  assert.equal(L.level(99), 1);
  assert.equal(L.level(100), 2);
});

test('the newest change wins', () => {
  const r = book({ id: 'word', value: 'old', u: 5 });
  assert.equal(L.merge(r, { id: 'word', value: 'older', u: 4 }), false);
  assert.equal(L.merge(r, { id: 'word', value: 'new', u: 6 }), true);
  assert.equal(r.word.value, 'new');
});

const ics = (...events) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VTIMEZONE', 'TZID:Asia/Kolkata', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
  'TZOFFSETFROM:+0530', 'TZOFFSETTO:+0530', 'END:STANDARD', 'END:VTIMEZONE',
  ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']),
  'END:VCALENDAR',
].join('\r\n');

test('a repeating meeting: skipped, moved and cancelled days are right', () => {
  const weekly = [
    'UID:1', 'SUMMARY:Standup', 'RRULE:FREQ=WEEKLY;COUNT=4',
    'DTSTART;TZID=Asia/Kolkata:20270104T100000', 'DTEND;TZID=Asia/Kolkata:20270104T103000',
    'EXDATE;TZID=Asia/Kolkata:20270111T100000',
  ];
  const moved = [
    'UID:1', 'SUMMARY:Standup moved', 'RECURRENCE-ID;TZID=Asia/Kolkata:20270118T100000',
    'DTSTART;TZID=Asia/Kolkata:20270119T110000', 'DTEND;TZID=Asia/Kolkata:20270119T113000',
  ];
  const off = [
    'UID:1', 'SUMMARY:Standup', 'STATUS:CANCELLED', 'RECURRENCE-ID;TZID=Asia/Kolkata:20270125T100000',
    'DTSTART;TZID=Asia/Kolkata:20270125T100000', 'DTEND;TZID=Asia/Kolkata:20270125T103000',
  ];
  const found = expand(ics(weekly, moved, off), new Date('2027-01-01'), new Date('2027-03-01'));
  assert.deepEqual(found.map((e) => [e.title, e.start]), [
    ['Standup', '2027-01-04T04:30:00.000Z'],
    ['Standup moved', '2027-01-19T05:30:00.000Z'],
  ]);
});

test('an all-day event keeps its date', () => {
  const found = expand(
    ics(['UID:2', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20270126', 'DTEND;VALUE=DATE:20270127']),
    new Date('2027-01-01'), new Date('2027-02-01'),
  );
  assert.deepEqual(found, [{ title: 'Holiday', allDay: true, day: '2027-01-26', endDay: '2027-01-27' }]);
});

const lift = (id, date, name, weight, reps = 10) => ({ id, type: 'lift', date, name, sets: 3, reps, weight, at: id.length, u: 1 });

test('a finished book earns points', () => {
  const r = book({ id: 'k', type: 'book', title: 'k', done: '2027-02-01', u: 1 }, { id: 'l', type: 'book', title: 'l', done: null, u: 1 });
  assert.equal(L.points(r), 10);
});

const gym = (date, went) => ({ id: `gym:${date}`, type: 'gym', date, went, u: 1 });

test('saying yes to the gym counts the day once, no or no answer counts nothing', () => {
  const r = book(gym('2027-01-01', true), lift('a', '2027-01-01', 'Squat', 40), gym('2027-01-02', true), gym('2027-01-03', false));
  assert.deepEqual([...L.gymDays(r)].sort(), ['2027-01-01', '2027-01-02']);
  assert.equal(L.progress(r, '2027-01-02', '2027-01-03').done, 1);
  assert.equal(L.progress(r, '2027-01-03', '2027-01-03').total, 0);
  assert.equal(L.points(r), 20);
});

test('an exercise from the older log counts as going, unless you answered no', () => {
  assert.deepEqual([...L.gymDays(book(lift('a', '2027-01-01', 'Squat', 40)))], ['2027-01-01']);
  assert.deepEqual([...L.gymDays(book(gym('2027-01-01', false), lift('a', '2027-01-01', 'Squat', 40)))], []);
});

test('runs count once a day, apart from the gym, and read well', () => {
  const run = (id, date, km, minutes = null) => ({ id, type: 'run', kind: 'run', date, km, minutes, u: 1 });
  const r = book(run('a', '2027-01-02', 5, 32), run('b', '2027-01-02', 3), run('c', '2027-01-09', 21.1, 125), gym('2027-01-02', true));
  assert.deepEqual(L.runs(r).map((x) => x.id)[0], 'c');
  assert.equal(L.progress(r, '2027-01-02', '2027-01-09').done, 2);
  assert.equal(L.history(r, '2027-01-09').get('2027-01-02').done, 2);
  assert.equal(L.points(r), 30);
  assert.equal(L.fileOf(r.a), '2027/01-january/data.json');
  assert.equal(L.duration(125), '2 h 5 min');
  assert.equal(L.duration(120), '2 h');
  assert.equal(L.pace(r.a), '6:24');
});

test('how many more today keeps the streak', () => {
  assert.equal(L.toKeepStreak({ done: 0, total: 7 }), 4);
  assert.equal(L.toKeepStreak({ done: 3, total: 6 }), 0);
  assert.equal(L.toKeepStreak({ done: 0, total: 0 }), 0);
});

test('what goes to GitHub comes back the same, in any language', () => {
  const r = book({ id: 'b', title: 'नमस्ते ₹500 🏔️', u: 2 }, { id: 'a', title: 'Call Amma', u: 1 });
  assert.deepEqual(L.fromFile(L.toFile(r)), r);
  assert.equal(L.toFile(r), L.toFile({ a: r.a, b: r.b }));
  assert.deepEqual(L.fromFile(L.toFile({})), {});
});

test('each record goes to the folder of its month, or to all-year', () => {
  assert.equal(L.fileOf(todo('a', '2027-01-31')), '2027/01-january/data.json');
  assert.equal(L.fileOf(todo('a', '2027-01-31', '2027-02-02')), '2027/01-january/data.json');
  assert.equal(L.fileOf(tick('h', '2027-12-01')), '2027/12-december/data.json');
  assert.equal(L.fileOf(gym('2026-12-31', true)), '2026/12-december/data.json');
  for (const r of [habit('h', '2027-03-01'), { id: 's', type: 'step', month: 5 }, { id: 'word' }]) {
    assert.equal(L.fileOf(r), '2027/all-year/data.json');
  }
});

test('the one-pass history agrees with counting each day', () => {
  const today = '2027-02-10';
  const r = book(
    todo('a', '2027-01-03', '2027-01-09'), todo('b', '2027-01-05'), todo('c', '2027-02-01', '2027-02-01'),
    todo('late', '2027-01-20', '2027-01-18'), todo('next', '2027-02-20'),
    habit('h', '2027-01-02'), habit('i', '2027-01-04', '2027-01-20'),
    tick('h', '2027-01-04'), tick('i', '2027-01-04'), tick('h', today), gym('2027-01-07', true),
  );
  const days = L.history(r, today);
  for (let d = '2026-12-30'; d <= today; d = L.addDays(d, 1)) {
    const { done, total } = L.progress(r, d, today);
    assert.deepEqual(days.get(d) || { done: 0, total: 0 }, { done, total }, d);
  }
});

const plan = (id, from, to) => ({ id, type: 'plan', title: id, kind: 'trip', date: from, from, to, u: 1 });

test('plans are cut at the month and share the height when they share a day', () => {
  const plans = [plan('long', '2027-01-30', '2027-02-02'), plan('a', '2027-02-02', '2027-02-04'), plan('b', '2027-02-10', '2027-02-28')];
  const at = (month) => L.monthBlocks(plans, month).map((b) => [b.plan.id, b.start, b.end, b.lane, b.lanes]);
  assert.deepEqual(at('2027-01'), [['long', 30, 31, 0, 1]]);
  assert.deepEqual(at('2027-02'), [['long', 1, 2, 0, 2], ['a', 2, 4, 1, 2], ['b', 10, 28, 0, 1]]);
  assert.deepEqual(at('2027-03'), []);
  assert.equal(L.fileOf(plans[0]), '2027/01-january/data.json');
});

const aim = (id, span, from, more = {}) => ({ id, type: 'aim', span, from, date: L.aimDate(from), title: id, area: 'personal', done: null, u: 1, ...more });

test('a week runs Monday to Sunday, and the first week of 2027 is filed under January', () => {
  assert.equal(L.periodStart('week', '2027-01-01'), '2026-12-28');
  assert.equal(L.periodStart('week', '2027-01-03'), '2026-12-28');
  assert.equal(L.periodStart('week', '2027-01-04'), '2027-01-04');
  assert.equal(L.turnPeriod('week', '2026-12-28', 1), '2027-01-04');
  assert.equal(L.turnPeriod('month', '2027-01-01', -1), '2026-12-01');
  assert.equal(L.turnPeriod('month', '2027-12-01', 1), '2028-01-01');
  assert.equal(L.fileOf(aim('a', 'week', '2026-12-28')), '2027/01-january/data.json');
  assert.equal(L.fileOf(aim('a', 'month', '2027-05-01')), '2027/05-may/data.json');
});

test('a month shows its own goals and the goal steps planned for it', () => {
  const r = book(
    aim('a', 'month', '2027-01-01'), aim('b', 'month', '2027-02-01'), aim('w', 'week', '2027-01-04'),
    { id: 'g', type: 'goal', title: 'Run', u: 1 }, { id: 'p', type: 'goal', title: 'Ship', area: 'work', u: 1 }, { id: 'x', type: 'goal', title: 'Gone', del: true, u: 1 },
    { id: 's1', type: 'step', goal: 'g', title: 's1', month: 1, u: 1 }, { id: 's2', type: 'step', goal: 'p', title: 's2', month: 1, done: '2027-01-02', u: 1 },
    { id: 's3', type: 'step', goal: 'g', title: 's3', month: 2, u: 1 }, { id: 's4', type: 'step', goal: 'x', title: 's4', month: 1, u: 1 },
  );
  assert.deepEqual(L.aimsIn(r, 'month', '2027-01-01').map((i) => [i.id, i.area, i.goal]),
    [['a', 'personal', undefined], ['s1', 'personal', 'Run'], ['s2', 'work', 'Ship']]);
  assert.deepEqual(L.aimsIn(r, 'week', '2027-01-04').map((i) => i.id), ['w']);
  assert.deepEqual(L.aimsIn(r, 'month', '2028-01-01'), []);
});

test('a finished week or month goal earns points', () => {
  assert.equal(L.points(book(aim('a', 'week', '2027-01-04', { done: '2027-01-05' }), aim('b', 'month', '2027-01-01'))), 10);
});

test('a note written on two devices keeps the words of both', () => {
  assert.equal(L.joinNotes('Woke up.', 'Woke up.', 'Woke up. Ran.'), 'Woke up. Ran.');
  assert.equal(L.joinNotes('Woke up.', 'Woke up.\nMet Priya.', 'Woke up.\nRan.'), 'Woke up.\nMet Priya.\nRan.');
  assert.equal(L.joinNotes('', 'Met Priya.', 'Ran.'), 'Met Priya.\nRan.');
  assert.equal(L.joinNotes('Woke up.', 'Woke up. Ran.', 'Woke up.'), 'Woke up. Ran.');
  assert.equal(L.joinNotes('Woke up.', 'Woke up. Ran late.', 'Woke up. Met Priya.'), 'Woke up. Ran late.\nMet Priya.');
  assert.equal(L.joinNotes('Woke up.', 'Slept.', 'Ran.'), 'Slept.\nRan.');
});

test('only the right passcode opens what was scrambled', async () => {
  const salt = V.newSalt();
  const key = await V.lockKey('chai at the blue gate', salt);
  const text = JSON.stringify({ key: 'secret', note: 'नमस्ते 🏔️', long: 'x'.repeat(200000) });
  const box = await V.seal(key, text);
  assert.ok(!JSON.stringify(box).includes('secret'));
  assert.equal(await V.unseal(await V.lockKey('chai at the blue gate', salt), box), text);
  await assert.rejects(async () => V.unseal(await V.lockKey('chai at the blue gatE', salt), box));
  await assert.rejects(async () => V.unseal(await V.lockKey('chai at the blue gate', V.newSalt()), box));
  assert.notEqual((await V.seal(key, text)).data, box.data);
});

test('easy passcodes are refused', () => {
  for (const weak of ['short', 'aaaaaaaaaaaaaaaa', '123456789012', 'passwordpassword', 'qwertyuiop123', 'ritik2027ritik', '            ', 'abcabcabcabcabc']) {
    assert.ok(V.weakness(weak), weak);
  }
  for (const good of ['chai at the blue gate', 'Kettle-Mango-77-river', 'सुबह की चाय और बारिश']) assert.equal(V.weakness(good), '', good);
});

// node --test tools/2027/   (run `npm install` in worker/planner first)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../../2027/logic.js';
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

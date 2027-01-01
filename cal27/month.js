// One month, large: weeks as rows, plans laid across the days, and the year's months as tabs beside it.
import * as L from './logic.js';
import { h, button, nice, MONTHS } from './dom.js';
import { HOLIDAYS } from './holidays.js';

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const plain = (text) => text?.replaceAll('\u00AD', '');
const time = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });

// What is on a day besides its plans: meetings first, then to-dos on their own date.
function thingsOn(records, day, eventsOn) {
  return [
    ...eventsOn(day).map((e) => h('i', { class: 'event' }, e.allDay ? e.title : `${time(e.start)} ${e.title}`)),
    ...L.live(records, 'todo').filter((t) => (t.done || t.date) === day)
      .map((t) => h('i', { class: t.done ? 'done' : '' }, t.title)),
  ];
}

export function monthBoard({ records, wall, eventsOn, month, picked, now, days, pick }) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const weeks = Math.ceil((lead + new Date(y, m, 0).getDate()) / 7);
  const start = L.addDays(L.dayKey(first), -lead);
  const plans = L.live(records, 'plan');
  const room = weeks > 5 ? 3 : 4; // lines that fit under the number

  const box = (key, blocks, column) => {
    const bars = Math.max(0, ...blocks.filter((b) => b.start <= column && column <= b.end).map((b) => b.lane + 1));
    const things = thingsOn(records, key, eventsOn);
    const fits = Math.max(0, room - bars);
    const shown = things.length > fits ? Math.max(0, fits - 1) : things.length;
    const words = [nice(key, { weekday: 'long', day: 'numeric', month: 'long' }), plain(HOLIDAYS[key]),
      ...L.plansOn(records, key).map((p) => p.title), things.length > 0 && `${things.length} to do`].filter(Boolean).join(', ');
    return h('button', {
      type: 'button', 'data-day': key, 'aria-label': words, 'aria-pressed': String(key === picked),
      tabindex: key === picked ? 0 : -1, style: `grid-column:${column};--bars:${bars}`,
      class: ['day', column > 5 && 'weekend', HOLIDAYS[key] && 'holy', key === now && 'now', key < now && 'past',
        key.slice(0, 7) !== month && 'outside', key === picked && 'picked'].filter(Boolean).join(' '),
    },
      h('b', {}, Number(key.slice(8))),
      HOLIDAYS[key] && h('em', {}, plain(HOLIDAYS[key])),
      h('span', { class: `things${things.length * 2 <= fits ? ' roomy' : ''}` }, things.slice(0, shown), things.length > shown && h('small', {}, `${things.length - shown} more`)));
  };

  const week = (w) => {
    const keys = Array.from({ length: 7 }, (_, i) => L.addDays(start, w * 7 + i));
    const blocks = L.blocksBetween(plans, keys[0], keys[6]);
    return h('div', { class: 'week-row' },
      keys.map((key, i) => box(key, blocks, i + 1)),
      wall.ridge(keys, now, days),
      h('div', { class: 'bars' }, blocks.map(({ plan, start: a, end: b, lane }) =>
        h('button', {
          type: 'button', title: plan.title, style: `grid-area:${lane + 1}/${a}/auto/${b + 1}`,
          class: ['block', plan.kind, plan.from < keys[0] && 'came', plan.to > keys[6] && 'goes'].filter(Boolean).join(' '),
          onclick: () => wall.open({ plan }),
        }, plan.title))));
  };

  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  return h('div', {
    class: 'month', style: `--weeks:${weeks}`, ...wall.dragging,
    onclick: (e) => { const day = e.target.closest('.day')?.dataset.day; if (day) pick(day); },
    ondblclick: (e) => { const day = e.target.closest('.day')?.dataset.day; if (day) wall.open({ from: day }); },
    onkeydown: (e) => {
      const day = e.target.closest('.day')?.dataset.day;
      if (!day || !step[e.key]) return;
      e.preventDefault();
      pick(L.addDays(day, step[e.key]));
    },
  },
    h('div', { class: 'weekdays', 'aria-hidden': 'true' }, WEEK.map((d) => h('span', {}, d))),
    Array.from({ length: weeks }, (_, w) => week(w)));
}

// The year as tabs down the side, each marked with the colours of its plans.
export function monthTabs({ records, year, month, now, open }) {
  const plans = L.live(records, 'plan');
  return h('div', { class: 'tabs', role: 'group', 'aria-label': `Months of ${year}` }, MONTHS.map((name, i) => {
    const key = `${year}-${L.pad(i + 1)}`;
    const kinds = plans.filter((p) => p.from.slice(0, 7) <= key && key <= p.to.slice(0, 7)).map((p) => p.kind);
    return h('button', {
      type: 'button', 'aria-current': key === month && 'true', onclick: () => open(key),
      class: key === now.slice(0, 7) ? 'now' : '',
      'aria-label': `${name}, ${kinds.length} ${kinds.length === 1 ? 'plan' : 'plans'}`,
    }, h('span', {}, name.slice(0, 3)), h('span', { class: 'marks' }, kinds.slice(0, 5).map((kind) => h('i', { class: kind }))));
  }));
}

// The next few plans after a day.
export function comingUp({ records, now, open }) {
  const plans = L.live(records, 'plan').filter((p) => p.to > now).sort((a, b) => a.from.localeCompare(b.from)).slice(0, 4);
  return plans.length > 0 && h('section', {}, h('h3', {}, 'Coming up'),
    h('ul', { class: 'coming' }, plans.map((p) => h('li', {},
      button(h('span', {}, h('i', { class: p.kind }), p.title), () => open(p.from), '', `Show ${p.title}`),
      h('small', {}, nice(p.from, { day: 'numeric', month: 'short' }))))));
}

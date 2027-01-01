// The year on one wall: a row for each month, a box for each day, and plans laid across them.
import * as L from './logic.js';
import { h, button, icon, doodle, nice, MONTHS, CLOSE } from './dom.js';
import { HOLIDAYS } from './holidays.js';

// `goal` is how many a good year has: one hard thing, and an adventure every other month.
export const KINDS = [
  ['big', 'The big one', 1],
  ['adventure', 'Small adventure', 6],
  ['trip', 'Trip'],
  ['work', 'Work'],
  ['people', 'People'],
  ['national', 'National holiday'],
];
// Birthdays had a kind of their own before; they count as people now.
const kindOf = (plan) => (plan.kind === 'birthday' ? 'people' : plan.kind);
const YEAR = 2027;
const long = { weekday: 'long', day: 'numeric', month: 'long' };
const short = { day: 'numeric', month: 'short' };

const span = (plan) =>
  plan.from === plan.to ? nice(plan.from, short) : `${nice(plan.from, short)} to ${nice(plan.to, short)}`;

export function makeWall({ records, put, newId, tell, render, openDay, openMonth }) {
  let sel = null; // the days being planned, lit up on the wall
  let only = null; // the one kind shown, or all of them
  let fresh = null; // just added, so it can unroll

  const dialog = h('dialog', {
    class: 'sheet',
    onclick: (e) => {
      const box = dialog.getBoundingClientRect();
      const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
      if (e.target === dialog && !inside) dialog.close();
    },
    onclose: () => { sel = null; paint(); },
  });

  // Puts the form next to the days it is about, so the year stays in view.
  function place(from) {
    const day = document.querySelector(`.day[data-day="${from}"]`);
    dialog.classList.toggle('beside', !!day);
    dialog.style.left = dialog.style.top = '';
    if (!day || innerWidth <= 760) return;
    const lit = [...day.parentElement.querySelectorAll('.day.sel')];
    const box = day.getBoundingClientRect();
    const right = (lit.at(-1) || day).getBoundingClientRect().right;
    const { offsetWidth: w, offsetHeight: high } = dialog;
    const left = (box.left + right - w) / 2;
    const below = box.bottom + 8;
    const top = below + high <= innerHeight - 8 ? below : box.top - 8 - high;
    dialog.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
    dialog.style.top = `${Math.max(8, Math.min(top, innerHeight - high - 8))}px`;
  }

  function save(plan, next) {
    const sameMonth = plan && plan.from.slice(0, 7) === next.from.slice(0, 7);
    // A plan lives in its month's file, so a plan that changes month starts again there.
    if (plan && !sameMonth) put({ ...records[plan.id], del: true });
    const id = sameMonth ? plan.id : newId('plan');
    put({ ...records[id], ...next, id, type: 'plan', date: next.from });
    fresh = id;
  }

  // Opens one plan, or a stretch of days to plan something on.
  function open({ plan, from = plan.from, to = plan ? plan.to : from }) {
    const oneDay = !plan && from === to;
    const title = h('input', { id: 'plan-title', placeholder: 'What is happening?', 'aria-label': 'What is happening?', maxlength: 80, required: true, autocomplete: 'off', value: plan?.title || '' });
    const edge = (id, label, value) => h('label', {}, label, h('input', { type: 'date', id, value, min: `${YEAR}-01-01`, max: `${YEAR}-12-31`, required: true }));
    const first = edge('plan-from', 'From', from);
    const last = edge('plan-to', 'Until', to);
    const chosen = plan ? kindOf(plan) : from === to ? 'people' : 'trip';
    const kinds = h('fieldset', { class: 'kinds' }, h('legend', {}, 'What kind?'), KINDS.map(([id, label]) => {
      const radio = h('input', { type: 'radio', name: 'kind', value: id });
      radio.checked = id === chosen;
      return h('label', { class: `kind ${id}` }, radio, h('span', {}, label), doodle(id));
    }));

    const close = (day) => {
      dialog.close();
      render(true);
      document.querySelector(`.day[data-day="${day}"]`)?.focus({ preventScroll: true });
    };
    const picked = () => {
      const [a, b] = [first, last].map((l) => l.querySelector('input').value).sort();
      return { kind: kinds.querySelector(':checked').value, from: a, to: b };
    };
    const form = h('form', {
      oninput: () => { sel = picked(); paint(); },
      onsubmit: (e) => {
        e.preventDefault();
        if (!title.value.trim()) return;
        const next = { title: title.value.trim(), ...picked() };
        save(plan, next);
        close(next.from);
      },
    }, title, kinds, h('div', { class: 'edges' }, first, last),
      h('div', { class: 'row' },
        h('button', { class: 'primary' }, plan ? 'Save' : 'Add to the year'),
        plan && button('Remove', () => {
          const before = records[plan.id];
          put({ ...before, del: true });
          close(plan.from);
          tell(`Removed ${before.title}`, () => put(before));
        }),
        oneDay && button('Open this day', () => { dialog.close(); openDay(from); }, 'link')));

    const there = oneDay ? L.plansOn(records, from) : [];
    dialog.replaceChildren(
      h('header', {},
        h('h2', {}, plan || oneDay ? nice(from, long) : `${nice(from, short)} to ${nice(to, short)}`),
        button(icon(CLOSE), () => dialog.close(), 'icon', 'Close')),
      ...[HOLIDAYS[from] && (plan || oneDay) && h('p', { class: 'holiday' }, HOLIDAYS[from]),
        there.length > 0 && h('div', { class: 'there' }, there.map((p) => button(p.title, () => open({ plan: p }), `block ${p.kind}`)))].filter(Boolean),
      form);
    sel = picked();
    paint();
    if (!dialog.open) dialog.showModal();
    place(from);
    title.focus({ preventScroll: true });
  }

  /* ---------- dragging across days ---------- */
  let drag = null;
  const range = () => [drag.a, drag.b].sort();
  function paint() {
    const [a, b] = drag ? range() : sel ? [sel.from, sel.to] : ['', ''];
    for (const el of document.querySelectorAll('.day')) el.classList.toggle('sel', a !== '' && a <= el.dataset.day && el.dataset.day <= b);
    const board = document.querySelector('.poster, .month');
    if (board) board.className = `${board.classList[0]} ${(!drag && sel?.kind) || ''}`;
  }
  addEventListener('pointerup', () => {
    if (!drag) return;
    const [from, to] = range();
    drag = null;
    paint();
    if (from !== to) open({ from, to });
  });
  addEventListener('pointercancel', () => { drag = null; paint(); });

  const dragging = {
    onpointerdown: (e) => { if (e.pointerType === 'mouse' && e.button === 0 && dayOf(e)) drag = { a: dayOf(e), b: dayOf(e) }; },
    onpointerover: (e) => { if (drag && dayOf(e)) { drag.b = dayOf(e); paint(); } },
  };
  const dayOf = (e) => e.target.closest?.('.day')?.dataset.day;

  function onkeydown(e) {
    const day = dayOf(e);
    if (!day) return;
    const [y, m, d] = day.split('-').map(Number);
    const sameDay = (month) => L.dayKey(new Date(y, month, Math.min(d, new Date(y, month + 1, 0).getDate())));
    const next = {
      ArrowLeft: () => L.addDays(day, -1), ArrowRight: () => L.addDays(day, 1),
      ArrowUp: () => sameDay(m - 2), ArrowDown: () => sameDay(m),
    }[e.key]?.();
    const el = next && document.querySelector(`.day[data-day="${next}"]`);
    if (!el) return;
    e.preventDefault();
    for (const other of document.querySelectorAll('.day[tabindex="0"]')) other.tabIndex = -1;
    el.tabIndex = 0;
    el.focus();
  }

  function dayBox(key, now, days, plans) {
    const weekday = L.parseDay(key).getDay();
    const holiday = HOLIDAYS[key];
    const p = days.get(key);
    const pct = p?.total ? Math.round((p.done / p.total) * 100) : 0;
    const here = plans.filter((x) => x.from <= key && key <= x.to);
    const words = [nice(key, long), holiday?.replaceAll('\u00AD', ''), ...here.map((x) => x.title), pct > 0 && `${pct}% done`].filter(Boolean).join(', ');
    return h('button', {
      type: 'button', 'data-day': key, title: words, 'aria-label': words, style: `grid-column:${Number(key.slice(8)) + 1}`,
      class: ['day', holiday && (!only || only === 'national') && 'holy', (weekday === 0 || weekday === 6) && 'weekend', key === now && 'now', key < now && 'past', here.length > 0 && 'busy'].filter(Boolean).join(' '),
      tabindex: key === (now.startsWith(String(YEAR)) ? now : `${YEAR}-01-01`) ? 0 : -1,
    },
      h('b', {}, Number(key.slice(8))), h('span', {}, nice(key, { weekday: 'short' }).slice(0, 2)));
  }

  // A holiday's name runs on over the next empty days, the way you would write it on paper.
  function holidayNames(month, count, blocks) {
    const days = Object.keys(HOLIDAYS).filter((d) => d.startsWith(month)).map((d) => Number(d.slice(8)));
    return days.map((d) => {
      const stops = [d + 3, count + 1, ...days.filter((x) => x > d), ...blocks.map((b) => b.start).filter((x) => x > d)];
      const under = blocks.some((b) => b.start <= d && d <= b.end);
      const end = Math.min(...stops);
      return h('em', { class: `${under ? 'line' : ''}${under || end === d + 1 ? ' tight' : ''}`, style: `grid-column:${d}/${end}` }, HOLIDAYS[`${month}-${L.pad(d)}`]);
    });
  }

  // A row of days as a ridge: every day's peak is how much of it got done.
  function ridge(keys, now, days) {
    const peaks = keys.filter((d) => d <= now).map((d) => days.get(d)).map((p) => (p?.total ? p.done / p.total : 0));
    if (!peaks.some(Boolean)) return false;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${keys.length} 100`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'ridge');
    svg.setAttribute('aria-hidden', 'true');
    // Between two days the ridge dips, so each day stands as its own peak.
    const dip = (i) => 0.45 * Math.min(peaks[i - 1] ?? 1, peaks[i] ?? 1);
    const at = (x, height) => `L${x} ${100 - height * 100}`;
    svg.innerHTML = `<path d="M0 100${peaks.map((p, i) => at(i, dip(i)) + at(i + 0.5, p)).join('')}${at(peaks.length, dip(peaks.length))}L${peaks.length} 100Z"/>`;
    return svg;
  }

  function monthRow(m, now, days, plans) {
    const month = `${YEAR}-${L.pad(m + 1)}`;
    const count = new Date(YEAR, m + 1, 0).getDate();
    const blocks = L.monthBlocks(plans, month);
    return h('div', { class: 'wall-row' },
      button(MONTHS[m].slice(0, 3), () => openMonth(month), `wall-month${now.startsWith(month) ? ' now' : ''}`, `Open ${MONTHS[m]}`),
      Array.from({ length: count }, (_, i) => dayBox(`${month}-${L.pad(i + 1)}`, now, days, plans)),
      ridge(Array.from({ length: 31 }, (_, i) => `${month}-${L.pad(i + 1)}`).map((d, i) => (i < count ? d : '9')), now, days),
      h('div', { class: 'blocks' }, holidayNames(month, count, blocks), blocks.map(({ plan, start, end, lane, lanes }) => {
        const holy = Object.keys(HOLIDAYS).filter((d) => d.startsWith(month)).map((d) => Number(d.slice(8)));
        const low = holy.some((d) => start <= d && d <= end);
        // A plan of a day or two has no room for its name, so its note runs on, paler, over the empty days after it.
        const stops = [count + 1, start + 4, ...blocks.map((b) => b.start).filter((x) => x > end), ...holy.filter((x) => x > end)];
        const last = lanes === 1 && end - start < 2 ? Math.min(...stops) - 1 : end;
        return h('button', {
          type: 'button', title: `${plan.title}, ${span(plan)}`,
          class: `block ${plan.kind}${low ? ' low' : ''}${lanes > 1 ? ' shared' : ''}${last > end ? ' tail' : ''}${only && only !== kindOf(plan) ? ' dim' : ''}${plan.id === fresh ? ' fresh' : ''}`,
          style: `grid-column:${start}/${last + 1};--lane:${lane};--lanes:${lanes};--solid:${((end - start + 1) / (last - start + 1)) * 100}%`,
          onclick: () => open({ plan }),
        }, h('span', {}, plan.title));
      })));
  }

  function page(now, days) {
    const plans = L.live(records, 'plan');
    return h('section', { class: 'wall-part' },
      h('header', { class: 'legend' },
        KINDS.map(([id, label, goal]) => {
          const n = plans.filter((p) => kindOf(p) === id).length + (id === 'national' ? Object.keys(HOLIDAYS).length : 0);
          return h('button', {
            type: 'button', class: `kind ${id}`, 'aria-pressed': String(only === id), disabled: !n && only !== id,
            title: only === id ? 'Show everything' : `Show only: ${label}`,
            onclick: () => { only = only === id ? null : id; render(true); },
          }, doodle(id), h('span', {}, label), h('small', {}, goal ? `${n} of ${goal}` : n || ''));
        }),
        h('p', { class: 'muted' }, (plans.length > 2 && next(now)) || 'Click a day, or drag across days, to plan something.')),
      h('div', {
        class: 'poster', onkeydown, ...dragging,
        onclick: (e) => { const day = dayOf(e); if (day) open({ from: day }); },
      }, MONTHS.map((_, m) => monthRow(m, now, days, plans))));
  }

  // Writes each plan as large as its box allows, without breaking a word.
  const pen = document.createElement('canvas').getContext('2d');
  function fit() {
    pen.font = "700 100px Caveat, Kalam, cursive";
    for (const el of document.querySelectorAll('.blocks .block:not(.shared)')) {
      const widest = Math.max(...el.textContent.split(/\s+/).map((word) => pen.measureText(word).width)) / 100;
      let size = Math.max(9, Math.min(20, Math.floor((el.clientWidth - 8) / widest)));
      el.style.fontSize = `${size}px`;
      while (size > 10 && el.scrollHeight > el.clientHeight) el.style.fontSize = `${--size}px`;
    }
    fresh = null;
    if (sel) paint();
  }
  addEventListener('resize', fit);
  document.fonts.addEventListener('loadingdone', fit);

  // The next thing to look forward to.
  function next(now) {
    const plan = L.live(records, 'plan').filter((p) => p.from > now).sort((a, b) => a.from.localeCompare(b.from))[0];
    if (!plan) return null;
    const left = Math.round((L.parseDay(plan.from) - L.parseDay(now)) / 86400000);
    return `${plan.title} ${left === 1 ? 'is tomorrow' : `in ${left} days`}`;
  }

  const planList = (day) => {
    const plans = L.plansOn(records, day);
    return plans.length > 0 && h('div', { class: 'there' }, plans.map((p) => button(p.title, () => open({ plan: p }), `block ${p.kind}`, `${p.title}, ${span(p)}`)));
  };

  return { page, fit, next, planList, open, ridge, dragging, dialog };
}

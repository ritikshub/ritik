import * as L from './logic.js';
import * as store from './store.js';
import { weakness } from './vault.js';
import { makeScene, climb, makeBanner, setBanner } from './scene.js';
import { h, button, icon, nice, MONTHS, CLOSE, LEFT, RIGHT } from './dom.js';
import { HOLIDAYS } from './holidays.js';
import { makeWall } from './wall.js';
import { monthBoard, monthTabs, comingUp } from './month.js';

const { records, put, newId } = store;

const PAGES = [
  ['calendar', 'Month', '<path d="M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4"/>'],
  ['year', 'Year', '<path d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01"/>'],
  ['today', 'Today', '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'],
  ['goals', 'Goals', '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>'],
  ['fitness', 'Fitness', '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>'],
  ['books', 'Books', '<path d="M12 6C10 4 7 4 4 5v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1v13"/>'],
  ['growth', 'Growth', '<path d="M5 20v-8M12 20V4M19 20v-5"/>'],
  ['review', 'Review', '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>'],
];
const GEAR = '<path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.5"/><circle cx="10" cy="17" r="2.5"/>';

const today = () => L.dayKey(new Date());
const ui = {
  day: null, // null follows the real today
  gymDay: null,
  gymMonth: null,
  month: null,
  picked: null,
  editing: null,
  sure: null,
  fresh: null, // just ticked, so it can pop
  from: { week: null, month: null }, // the week and month open on Goals, null follows today
  book: null,
  nextBook: null, // the book to open once the Books page shows
  review: null, // the week being looked back on, null follows today
  stats: { span: 'week', day: null }, // the week, month or year being counted, null follows today
  query: '',
  shown: null,
};

/* ---------- small DOM helpers ---------- */

const clock = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

// A small mountain that fills from the bottom: the planner's one progress mark.
function peak(pct) {
  const width = 28;
  const height = 22;
  // The fill is by area, not height: a triangle half as high is already three quarters full.
  const p = 1 - Math.sqrt(1 - pct / 100);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `-2 -12 ${width + 4} ${height + 14}`);
  svg.setAttribute('width', width + 4);
  svg.setAttribute('height', height + 14);
  svg.setAttribute('class', `peak-mark${pct === 100 ? ' full' : ''}`);
  svg.setAttribute('aria-hidden', 'true');
  const half = width / 2;
  svg.innerHTML = `<path class="body" d="M0 ${height}L${half} 0 ${width} ${height}Z"/>`
    + (p ? `<path class="fill" d="M0 ${height}H${width}L${width - half * p} ${height * (1 - p)}H${half * p}Z"/>` : '')
    + (pct === 100 ? `<path class="pole" d="M${half} 0V-10"/><path class="fill" d="M${half} -10l8 3-8 3Z"/>` : '');
  return svg;
}

const part = (title, extra, ...children) =>
  h('section', { class: 'part' },
    title && h('header', {}, h('h2', {}, title), extra && h('span', { class: 'muted' }, extra)),
    ...children.flat());

// A form with one text field. `id` lets focus return to it after a redraw.
function adder(id, placeholder, label, submit, ...more) {
  const input = h('input', { id, placeholder, maxlength: 200, autocomplete: 'off', 'aria-label': placeholder });
  return h('form', {
    class: 'row',
    onsubmit: (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) return;
      input.value = '';
      submit(title, e.target);
      render(true);
    },
  }, input, ...more, h('button', { class: 'primary' }, label));
}

let pressed = false;
addEventListener('pointerdown', () => (pressed = true), true);
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => (pressed = false));

// Words that turn into a text field when tapped.
function editable(key, value, save, cls = '', long = false) {
  if (ui.editing !== key) {
    return h('span', { class: `editable ${cls}` },
      h('button', {
        type: 'button', class: 'title', title: 'Tap to edit',
        onclick: () => { ui.editing = key; render(true); document.getElementById('edit')?.focus(); },
      }, value));
  }
  const input = h(long ? 'textarea' : 'input', { id: 'edit', value, maxlength: long ? 1000 : 200, 'aria-label': 'Edit' });
  const done = (keep) => {
    if (ui.editing !== key) return;
    ui.editing = null;
    const next = input.value.trim();
    if (keep && next && next !== value) save(next);
    // A click elsewhere ended the edit: redraw after it lands, or it hits a button that is gone.
    if (pressed) addEventListener('pointerup', () => setTimeout(() => render(true)), { once: true });
    else setTimeout(() => render(true));
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) done(true);
    if (e.key === 'Escape') done(false);
  });
  input.addEventListener('blur', () => done(true));
  return input;
}

const toast = h('div', { class: 'toast', role: 'status', hidden: true });
let toastTimer;
function tell(message, undo) {
  clearTimeout(toastTimer);
  toast.replaceChildren(h('span', {}, message),
    button('Undo', () => { toast.hidden = true; undo(); render(true); }, 'link'));
  toast.hidden = false;
  toastTimer = setTimeout(() => (toast.hidden = true), 6000);
}

function remover(key, act, label = 'Remove') {
  return button(icon(CLOSE), () => {
    const before = records[key];
    act();
    render(true);
    tell(`Removed ${before.title || before.text || 'the run'}`, () => put(before));
  }, 'icon', label);
}

/* ---------- actions ---------- */

const change = (id, patch) => put({ ...records[id], ...patch });

function addTodo(title, date, priority = false) {
  const id = newId('todo');
  put({ id, type: 'todo', title, date, done: null, priority });
  return id;
}

// The days of the week a habit is for. Sunday is 0.
const HABIT_DAYS = [['Every day', null], ['Mon to Fri', [1, 2, 3, 4, 5]], ['Mon to Sat', [1, 2, 3, 4, 5, 6]], ['Weekends', [0, 6]]];
const daysAt = (days) => Math.max(0, HABIT_DAYS.findIndex(([, d]) => String(d) === String(days ?? null)));

function addHabit(title, day, days = null) {
  const now = today();
  const id = newId('habit');
  put({ id, type: 'habit', title, from: day < now ? day : now, to: null, ...(days && { days }) });
  return id;
}

// Puts an unfinished to-do on tomorrow, so it stops counting against today and the days behind it.
function later(item) {
  const before = records[item.id];
  change(item.id, { date: L.addDays(today(), 1) });
  render(true);
  tell('Moved to tomorrow', () => put(before));
}

function habitDays(item) {
  const at = daysAt(records[item.id].days);
  return button(HABIT_DAYS[at][0], () => {
    const before = records[item.id];
    const [name, days] = HABIT_DAYS[(at + 1) % HABIT_DAYS.length];
    put({ ...before, days });
    render(true);
    tell(`${before.title} is now for: ${name}`, () => put(before));
  }, `chip${at ? '' : ' quiet'}`, 'Change the days');
}

function toggle(item, day) {
  ui.fresh = item.done ? null : item.id;
  if (item.kind === 'todo') change(item.id, { done: item.done ? null : day });
  else put({ ...records[L.tickId(item.id, day)], id: L.tickId(item.id, day), type: 'tick', habit: item.id, date: day, on: !item.done });
  render(true);
}

const rowClass = (id, done) => [done && 'done', ui.fresh === id && 'fresh'].filter(Boolean).join(' ');

function itemRow(item, day) {
  const future = day > today();
  const box = h('input', { type: 'checkbox', disabled: future, 'aria-label': item.title, onchange: () => toggle(item, day) });
  box.checked = item.done;
  const carried = item.kind === 'todo' && !item.done && item.date < day;
  return h('li', { class: rowClass(item.id, item.done) },
    h('label', { class: 'tick' }, box),
    editable(item.id, item.title, (title) => change(item.id, { title })),
    carried && h('small', {}, `from ${nice(item.date, { day: 'numeric', month: 'short' })}`),
    item.kind === 'todo' && !item.done && day === today() && button('Later', () => later(item), 'chip quiet', 'Move to tomorrow'),
    item.kind === 'habit' && habitDays(item),
    remover(item.id, () => change(item.id, item.kind === 'todo' ? { del: true } : { to: today() })));
}

// A day's diary: one box of free text that saves while you type.
let flushNote = null;
function dayNote(day) {
  const id = `note:${day}`;
  const stored = () => (records[id] && !records[id].del ? records[id].text : '');
  let known = stored();
  let timer;
  const box = h('textarea', { id: 'day-note', class: 'note', rows: 4, value: known, placeholder: 'Type anything. It saves by itself.', 'aria-label': `What happened on ${nice(day, { day: 'numeric', month: 'long' })}` });
  const save = () => {
    clearTimeout(timer);
    flushNote = null;
    if (box.value === known) return;
    // The other device may have written here since this box was drawn.
    const text = L.joinNotes(known, stored(), box.value);
    if (text !== box.value) box.value = text;
    known = text;
    put({ id, type: 'note', date: day, text, del: !text.trim() });
  };
  box.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(save, 250);
    flushNote = save;
  });
  box.addEventListener('change', save);
  return box;
}
addEventListener('pagehide', () => flushNote?.());

const list = (items, day, empty) =>
  items.length ? h('ul', { class: 'items' }, items.map((i) => itemRow(i, day))) : h('p', { class: 'muted' }, empty);

const eventList = (events) =>
  h('ul', { class: 'events' }, events.map((e) =>
    h('li', {}, h('b', {}, e.allDay ? 'All day' : clock(e.start)), h('span', {}, e.title))));

/* ---------- pages ---------- */

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning,';
  return hour < 17 ? 'Good afternoon,' : 'Good evening,';
}

// The look follows the clock: dawn from 5, day from 8, dusk from 17, night from 20.
function phase() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 17) return 'day';
  return hour >= 17 && hour < 20 ? 'dusk' : 'night';
}

const go = (day) => {
  ui.day = day === today() ? null : day;
  render(true);
};

function todayHero() {
  const day = ui.day || today();
  const now = today();
  return [
    h('div', { class: 'intro' },
      h('div', { class: 'dates' },
        button(icon(LEFT), () => go(L.addDays(day, -1)), 'icon', 'Previous day'),
        h('span', {}, nice(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
        button(icon(RIGHT), () => go(L.addDays(day, 1)), 'icon', 'Next day'),
        day !== now && button('Back to today', () => go(now), 'link')),
      h('h1', {}, greeting(), h('br'), 'Ritik'),
      h('p', {}, 'My word for 2027 is ',
        editable('word', records.word?.value || 'Unwritten', (value) => put({ id: 'word', type: 'word', value }), 'word'))),
  ];
}

function tally(day) {
  const now = today();
  const p = L.progress(records, day, now);
  const run = L.streak(records, now);
  const left = p.total - p.done;
  return h('header', { class: 'tally' },
    h('div', {},
      h('p', { class: 'climb' },
        !p.total ? 'Add something to start climbing' : !left ? 'You are at the top' : `${left} more to the top`),
      h('p', { class: 'muted' }, `${p.done} of ${p.total} done. ${run} day streak.`),
      day === now && run > 0 && L.toKeepStreak(p) > 0 &&
        h('p', { class: 'nudge' }, `${L.toKeepStreak(p)} more today keeps your streak.`)),
    h('div', { class: 'week', role: 'group', 'aria-label': 'Last seven days' },
      Array.from({ length: 7 }, (_, i) => {
        const key = L.addDays(day, i - 6);
        const pct = key <= now ? L.progress(records, key, now).pct : 0;
        const label = `${nice(key, { weekday: 'long', day: 'numeric', month: 'short' })}, ${pct}% done`;
        return h('button', { type: 'button', class: key === day ? 'shown' : '', title: label, 'aria-label': label, onclick: () => go(key) },
          peak(pct), h('span', {}, nice(key, { weekday: 'narrow' })));
      })));
}

function todayPage() {
  const day = ui.day || today();
  const now = today();
  const { todos, habits } = L.dayItems(records, day, now);
  const priority = todos.find((t) => t.priority);
  const others = todos.filter((t) => t !== priority);
  const events = store.eventsOn(day);
  const week = L.periodStart('week', day);
  const doneCount = (items) => (items.length ? `${items.filter((i) => i.done).length} of ${items.length}` : null);

  const when = h('select', { id: 'quick-when', 'aria-label': 'When' },
    h('option', { value: 'shown' }, day === now ? 'Today' : 'This day'),
    h('option', { value: 'next' }, day === now ? 'Tomorrow' : 'Day after'),
    h('option', { value: 'pick' }, 'Pick a date'));
  const date = h('input', { type: 'date', id: 'quick-date', value: day, hidden: true, 'aria-label': 'Date' });
  when.addEventListener('change', () => {
    date.hidden = when.value !== 'pick';
    date.required = !date.hidden;
  });
  const habitFor = h('select', { id: 'habit-days', 'aria-label': 'Which days' },
    HABIT_DAYS.map(([name], i) => h('option', { value: i }, name)));

  return [
    tally(day),
    h('div', { class: 'spread' },
      h('div', {},
        h('section', { class: 'priority' },
          h('h2', {}, day === now ? 'The one thing today' : 'The one thing'),
          priority
            ? h('ul', { class: 'items' }, itemRow(priority, day))
            : adder('priority', 'What matters most?', 'Set', (title) => addTodo(title, day, true))),
        h('div', { class: 'columns' },
          part('To-dos', doneCount(others),
            list(others, day, 'Nothing else yet. Write it below.'),
            adder('quick', 'Add a to-do', 'Add', (title) => {
              const target = when.value === 'next' ? L.addDays(day, 1) : when.value === 'pick' ? date.value : day;
              const id = addTodo(title, target);
              if (target !== day) {
                tell(`Added for ${nice(target, { weekday: 'short', day: 'numeric', month: 'short' })}`, () => change(id, { del: true }));
              }
            }, when, date)),
          part('Habits', doneCount(habits),
            list(habits, day, 'Pick one to start, or write your own.'),
            habits.length === 0 && h('div', { class: 'starters' },
              ['Walk 20 minutes', 'Read 10 pages', 'Drink more water', 'Sleep by 11'].map((title) =>
                button(`+ ${title}`, () => { addHabit(title, day); render(true); }))),
            adder('habit', 'New habit', 'Add', (title) => {
              const [name, days] = HABIT_DAYS[Number(habitFor.value)];
              const id = addHabit(title, day, days);
              if (!L.habitOn({ days }, day)) tell(`Added for: ${name}`, () => change(id, { del: true }));
            }, habitFor))),
        day <= now && h('section', { class: 'daily' }, gymAsk(day, true))),
      h('div', {},
        day <= now && part(day === now ? 'What happened today' : 'What happened that day', null, dayNote(day)),
        part(week === L.periodStart('week', now) ? 'This week' : `Week of ${nice(week, { day: 'numeric', month: 'short' })}`, null,
          aimsBrief('week', week, 'Set goals for this week')),
        (events.length > 0 || L.plansOn(records, day).length > 0 || HOLIDAYS[day]) && part('On the calendar', HOLIDAYS[day]?.replaceAll('\u00AD', ''), wall.planList(day), eventList(events)))),
  ];
}

const AREAS = [['personal', 'Personal'], ['work', 'Professional']];
const areaName = (area) => AREAS.find((a) => a[0] === area)[1];

function aimRow(item, ...more) {
  const box = h('input', { type: 'checkbox', 'aria-label': item.title, onchange: () => {
    ui.fresh = item.done ? null : item.id;
    change(item.id, { done: item.done ? null : today() });
    render(true);
  } });
  box.checked = !!item.done;
  return h('li', { class: rowClass(item.id, item.done) },
    h('label', { class: 'tick' }, box),
    editable(item.id, item.title, (title) => change(item.id, { title })),
    ...more);
}

function sideMover(id, area) {
  const other = area === 'work' ? 'personal' : 'work';
  return button(icon(area === 'work' ? LEFT : RIGHT), () => { change(id, { area: other }); render(true); }, 'icon', `Move to ${areaName(other)}`);
}

// The goals of a week or month as they show on other pages: tick them there, set them on Goals.
function aimsBrief(span, from, empty) {
  const items = L.aimsIn(records, span, from);
  const open = () => { ui.from[span] = from; location.hash = 'goals'; };
  return [
    items.length > 0 && h('ul', { class: 'items' }, items.map((i) =>
      aimRow(i, i.area === 'work' && h('small', {}, 'Professional')))),
    button(items.length ? 'Open Goals' : empty, open, 'link plain'),
  ];
}

// One line of the goals page: a week or a month, with its two sides.
function periodRow(span) {
  const now = L.periodStart(span, today());
  const from = ui.from[span] || now;
  const turn = (n) => { ui.from[span] = L.turnPeriod(span, from, n); render(true); };
  const back = () => { ui.from[span] = null; render(true); };
  const short = { day: 'numeric', month: 'short' };
  const month = nice(from, from.startsWith('2027') ? { month: 'long' } : { month: 'long', year: 'numeric' });
  const near = { [now]: `This ${span}`, [L.turnPeriod(span, now, -1)]: `Last ${span}`, [L.turnPeriod(span, now, 1)]: `Next ${span}` };
  const name = near[from] || (span === 'week' ? `Week of ${nice(from, short)}` : month);
  const items = L.aimsIn(records, span, from);
  const left = from === now ? L.aimsIn(records, span, L.turnPeriod(span, now, -1)).filter((i) => !i.done).length : 0;
  const bring = (item) => {
    const before = records[item.id];
    change(item.id, { from: now, date: L.aimDate(now) });
    render(true);
    tell(`Moved to this ${span}`, () => put(before));
  };
  return [
    h('header', { class: 'when' },
      h('h2', {}, name),
      h('p', { class: 'muted' }, span === 'week' ? `${nice(from, short)} to ${nice(L.addDays(from, 6), short)}` : near[from] ? month : ''),
      h('div', { class: 'turn' },
        button(icon(LEFT), () => turn(-1), 'icon', `Earlier ${span}`),
        button(icon(RIGHT), () => turn(1), 'icon', `Later ${span}`),
        from !== now && button(`This ${span}`, back, 'link')),
      left > 0 && button(`${left} left from last ${span}`, () => turn(-1), 'link plain')),
    AREAS.map(([area, label]) => h('section', { 'aria-label': `${name}, ${label}` },
      h('ul', { class: 'items' }, items.filter((i) => i.area === area).map((i) => i.goal
        ? aimRow(i, h('small', { class: 'from' }, i.goal))
        : aimRow(i,
            from < now && !i.done && button(`Move to this ${span}`, () => bring(i), 'chip'),
            sideMover(i.id, area),
            remover(i.id, () => change(i.id, { del: true }))))),
      adder(`aim-${span}-${area}`, `A goal for ${from === now ? 'this' : 'that'} ${span}`, 'Add', (title) =>
        put({ id: newId('aim'), type: 'aim', span, area, title, from, date: L.aimDate(from), done: null })))),
  ];
}

const KINDS = [['learn', 'Learn'], ['build', 'Build']];
const kindOptions = () => KINDS.map(([id, label]) => h('option', { value: id }, label));

function goalCard(goal) {
  const area = L.areaOf(goal);
  const steps = L.goalSteps(records, goal.id);
  const month = h('select', { id: `month-${goal.id}`, 'aria-label': 'Month' },
    h('option', { value: '' }, 'Any month'),
    MONTHS.map((m, i) => h('option', { value: i + 1 }, m)));
  const kind = h('select', { class: 'goal-kind', 'aria-label': 'Learn or build', onchange: () => { change(goal.id, { kind: kind.value }); render(true); } },
    !goal.kind && h('option', { value: '' }, 'Learn or build?'), kindOptions());
  kind.value = goal.kind || '';
  return h('div', { class: 'part goal' },
    h('header', {},
      peak(steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0),
      h('h3', {}, editable(goal.id, goal.title, (title) => change(goal.id, { title }))),
      area === 'work' && kind,
      steps.length > 0 && h('span', { class: 'muted' }, `${steps.filter((s) => s.done).length} of ${steps.length}`),
      sideMover(goal.id, area),
      remover(goal.id, () => change(goal.id, { del: true }), 'Remove goal')),
    h('ul', { class: 'items' }, steps.map((s) => aimRow(s,
      s.month && h('small', {}, MONTHS[s.month - 1]),
      remover(s.id, () => change(s.id, { del: true }))))),
    adder(`step-${goal.id}`, 'Next small step', 'Add step', (title) =>
      put({ id: newId('step'), type: 'step', goal: goal.id, title, month: Number(month.value) || null, done: null }), month));
}

function yearRow() {
  const goals = L.live(records, 'goal').sort((a, b) => a.at - b.at);
  const kind = h('select', { id: 'goal-kind', 'aria-label': 'Learn or build' }, kindOptions());
  return [
    h('header', { class: 'when' }, h('h2', {}, 'This year'), h('p', { class: 'muted' }, '2027')),
    AREAS.map(([area, label]) => h('section', { 'aria-label': `This year, ${label}` },
      goals.filter((g) => L.areaOf(g) === area).map(goalCard),
      adder(`goal-${area}`, area === 'work' ? 'What will you learn or build?' : 'What do you want from 2027?', 'Add goal', (title) =>
        put({ id: newId('goal'), type: 'goal', area, title, ...(area === 'work' && { kind: kind.value }) }), area === 'work' && kind))),
  ];
}

function goalsPage() {
  return [h('div', { class: 'ledger' },
    h('span'), AREAS.map(([, label]) => h('p', { class: 'side' }, label)),
    [periodRow('week'), periodRow('month'), yearRow()].flat(2))];
}

const RUNS = [['run', 'Run'], ['5k', '5K race', 5], ['10k', '10K race', 10], ['half', 'Half marathon', 21.1], ['full', 'Marathon', 42.2]];
const km = (n) => `${Number(n.toFixed(1))} km`;
// Under the distance: the time and pace when known, then the name it was given.
const runWords = (r) => [r.minutes && `${L.duration(r.minutes)}, ${L.pace(r)} per km`, r.name || (r.kind !== 'run' && RUNS.find(([id]) => id === r.kind)?.[1])].filter(Boolean).join(' · ') || 'Run';
const ran = (r) => `${km(r.km)}${r.minutes ? ` in ${L.duration(r.minutes)}, ${L.pace(r)} per km` : ''}`;

function runForm(day) {
  const field = (id, label, attrs) => h('label', {}, h('span', {}, label), h('input', { id, autocomplete: 'off', ...attrs }));
  const distance = field('run-km', 'Distance (km)', { type: 'number', inputmode: 'decimal', placeholder: '5.4', min: 0.1, max: 500, step: 'any', required: true });
  const minutes = field('run-minutes', 'Time (minutes)', { type: 'number', inputmode: 'numeric', placeholder: '34', min: 1, max: 6000 });
  // Any words will do: "Morning run", "Treadmill". The list only suggests.
  const name = field('run-name', 'Name (if you like)', { type: 'text', list: 'run-names', placeholder: 'Morning run', maxlength: 40 });
  const names = h('datalist', { id: 'run-names' }, RUNS.slice(1).map(([, label]) => h('option', { value: label })));
  const [km, mins, words] = [distance, minutes, name].map((l) => l.lastChild);
  const race = () => RUNS.find(([, label]) => label.toLowerCase() === words.value.trim().toLowerCase());
  // A race has a known distance, for when nothing is typed yet.
  words.addEventListener('input', () => {
    if (race()?.[2] && !km.value) km.value = race()[2];
  });
  return h('form', {
    class: 'run',
    onsubmit: (e) => {
      e.preventDefault();
      const title = words.value.trim();
      put({ id: newId('run'), type: 'run', date: day, kind: race()?.[0] || 'run', ...(title && !race() && { name: title }), km: Number(km.value), minutes: Number(mins.value) || null });
      km.value = mins.value = words.value = '';
      render(true);
    },
  }, distance, minutes, name, names, h('button', { class: 'primary' }, 'Add run'));
}

// Asked once a day. Once answered it only says so, with a way to change it.
function gymAsk(day, onToday = false) {
  const id = `gym:${day}`;
  const went = L.gymDays(records).has(day) ? true : records[id]?.went ?? null;
  const answer = (value) => {
    put({ ...records[id], id, type: 'gym', date: day, went: value });
    render(true);
  };
  const choice = (label, value) => h('button', { type: 'button', class: value ? 'yes' : 'no', onclick: () => answer(value) }, label);
  const when = day === today() ? 'today' : `on ${nice(day, { day: 'numeric', month: 'short' })}`;
  const run = onToday && h('a', {
    href: '#fitness', class: 'muted',
    onclick: () => { ui.gymDay = day === today() ? null : day; ui.gymMonth = null; },
  }, 'Log a run');
  if (went === null) {
    return h('div', { class: 'ask' },
      h('p', {}, `Did you go to the gym ${when}?`),
      h('div', { role: 'group', 'aria-label': `Gym ${when}` }, choice('Yes', true), choice('No', false)),
      run);
  }
  return h('div', { class: `ask answered ${went ? 'went' : 'missed'}` },
    h('p', {}, went ? `You went to the gym ${when}.` : `No gym ${when}.`),
    button('Change', () => answer(!went), 'link', went ? 'Change to: did not go' : 'Change to: went'),
    run);
}

function gymCalendar(day) {
  const now = today();
  const month = ui.gymMonth || day.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const went = L.gymDays(records);
  const count = [...went].filter((d) => d.startsWith(month)).length;
  const move = (n) => {
    ui.gymMonth = L.dayKey(new Date(y, m - 1 + n, 1)).slice(0, 7);
    render(true);
  };
  return h('section', { class: 'part' },
    h('header', { class: 'months' },
      h('h2', {}, `${MONTHS[m - 1]} ${y}`),
      h('span', { class: 'muted' }, `${count} ${count === 1 ? 'day' : 'days'}`),
      button(icon(LEFT), () => move(-1), 'icon', 'Previous month'),
      button(icon(RIGHT), () => move(1), 'icon', 'Next month')),
    h('div', { class: 'gym-month' },
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('b', {}, d)),
      monthCells(y, m - 1).map((key) => {
        if (!key) return h('span');
        const state = went.has(key) ? 'went' : records[`gym:${key}`]?.went === false ? 'missed' : '';
        const words = state === 'went' ? 'went' : state === 'missed' ? 'did not go' : 'no answer';
        return h('button', {
          type: 'button',
          class: [state, key === now && 'now', key === day && 'picked'].filter(Boolean).join(' '),
          disabled: key > now,
          'aria-label': `${nice(key, { day: 'numeric', month: 'long' })}, ${words}`,
          onclick: () => { ui.gymDay = key === now ? null : key; render(true); },
        }, Number(key.slice(8)));
      })));
}

// How far to run in 2027, and how far along that is.
function runTarget(runs) {
  const now = today();
  const goal = records.runGoal?.km;
  const save = (text) => {
    const n = parseFloat(text);
    if (n >= 0) put({ id: 'runGoal', type: 'target', km: Math.min(n, 100000) });
  };
  if (!goal) {
    const input = h('input', { id: 'run-goal', type: 'number', min: 1, max: 100000, step: 'any', placeholder: 'Km to run in 2027', 'aria-label': 'Km to run in 2027', autocomplete: 'off' });
    return h('form', { class: 'row target', onsubmit: (e) => { e.preventDefault(); save(input.value); render(true); } },
      input, h('button', { class: 'primary' }, 'Set target'));
  }
  const done = runs.filter((r) => r.date.startsWith('2027')).reduce((sum, r) => sum + r.km, 0);
  const left = goal - done;
  const daysLeft = now < '2027-01-01' ? 365 : Math.round((L.parseDay('2027-12-31') - L.parseDay(now)) / 86400000) + 1;
  const weeks = Math.max(1, Math.ceil(daysLeft / 7));
  return h('div', { class: 'target' },
    peak(Math.min(100, Math.round((done / goal) * 100))),
    h('div', {},
      h('p', {}, `${km(done)} of `, editable('runGoal', km(goal), save), ' in 2027'),
      h('p', { class: 'muted' }, left > 0 ? `${km(left)} to go, about ${km(left / weeks)} a week.` : 'Target reached.')));
}

function fitnessPage() {
  const now = today();
  const day = ui.gymDay && ui.gymDay < now ? ui.gymDay : now;
  const runs = L.runs(records);
  const total = (start) => km(runs.filter((r) => r.date.startsWith(start)).reduce((sum, r) => sum + r.km, 0));
  return [
    h('div', { class: 'spread' },
      h('div', {},
        h('section', { class: 'part' }, gymAsk(day)),
        gymCalendar(day)),
      h('div', {},
        part('Running', day === now ? null : `for ${nice(day, { day: 'numeric', month: 'long' })}`, runForm(day)),
        part('Your runs', null,
          runTarget(runs),
          runs.length
            ? [h('p', { class: 'muted' }, `${total(now.slice(0, 7))} this month, ${total('2027')} in 2027. Longest ${km(Math.max(...runs.map((r) => r.km)))}.`),
              h('ul', { class: 'items' }, runs.map((r) =>
                h('li', {},
                  h('span', { class: 'exercise' }, h('strong', {}, km(r.km)), h('small', {}, runWords(r))),
                  h('small', {}, nice(r.date, { day: 'numeric', month: 'short' })),
                  remover(r.id, () => change(r.id, { del: true }), 'Remove run'))))]
            : h('p', { class: 'muted' }, 'Add your first run above: the distance is enough. Races go here too.')))),
  ];
}

// The same title always gets the same colour and height.
const hash = (text) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);

const openBook = (id) => { ui.book = id; render(true); };

const count = (n) => `${n} ${n === 1 ? 'learning' : 'learnings'}`;

function lessonRow(l) {
  return h('li', {},
    editable(l.id, l.text, (text) => change(l.id, { text }), '', true),
    remover(l.id, () => change(l.id, { del: true })));
}

function bookDetail(book) {
  const lessons = L.lessonsOf(records, book.id);
  const text = h('textarea', { id: 'lesson', rows: 2, maxlength: 1000, placeholder: 'What did this book teach you?', 'aria-label': 'What did this book teach you?' });
  const form = h('form', {
    class: 'row',
    onsubmit: (e) => {
      e.preventDefault();
      const value = text.value.trim();
      if (!value) return;
      text.value = '';
      put({ id: newId('lesson'), type: 'lesson', book: book.id, text: value, date: today() });
      render(true);
    },
  }, text, h('button', { class: 'primary' }, 'Add'));
  text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });
  return [
    button('All learnings', () => openBook(null), 'link plain'),
    h('header', {},
      h('h2', {}, editable(book.id, book.title, (title) => change(book.id, { title }))),
      remover(book.id, () => { change(book.id, { del: true }); ui.book = null; }, 'Remove book')),
    h('p', { class: 'muted' },
      book.done ? `Finished ${nice(book.done, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Still reading',
      button(book.done ? 'Not finished' : 'Mark as finished', () => finishBook(book), 'link')),
    h('h3', {}, 'What I learned'),
    lessons.length > 0 && h('ul', { class: 'items lessons' }, lessons.map(lessonRow)),
    form,
  ];
}

function allLessons(books) {
  const groups = books
    .map((book) => [book, L.lessonsOf(records, book.id)])
    .filter(([, lessons]) => lessons.length);
  return [
    h('header', {}, h('h2', {}, 'All learnings')),
    groups.length
      ? groups.map(([book, lessons]) => h('section', {},
          h('h3', {}, button(book.title, () => openBook(book.id), 'name', `Open ${book.title}`)),
          h('ul', { class: 'items lessons' }, lessons.map(lessonRow))))
      : h('p', { class: 'muted' }, 'Open a book and write down what it taught you. It all collects here.'),
  ];
}

function finishBook(b) {
  ui.fresh = b.done ? null : b.id;
  ui.book = b.id;
  change(b.id, { done: b.done ? null : today() });
  render(true);
}

function booksPage() {
  const books = L.live(records, 'book').sort((a, b) => a.at - b.at);
  const unread = books.filter((b) => !b.done);
  const read = books.filter((b) => b.done).sort((a, b) => a.done.localeCompare(b.done) || a.at - b.at);
  const picked = books.find((b) => b.id === ui.book);
  const toggleBook = (b) => openBook(b === picked ? null : b.id);
  const row = (b) => {
    const n = L.lessonsOf(records, b.id).length;
    return h('li', { class: b === picked ? 'open' : '' },
      h('label', { class: 'tick' }, h('input', { type: 'checkbox', 'aria-label': `Finished ${b.title}`, onchange: () => finishBook(b) })),
      h('button', { type: 'button', class: 'name', 'aria-pressed': String(b === picked), onclick: () => toggleBook(b) }, b.title),
      n > 0 && h('small', {}, count(n)));
  };
  const thisYear = read.filter((b) => b.done.startsWith('2027')).length;
  return [h('div', { class: 'spread library' },
    h('div', {},
      part('Reading and to read', null,
        unread.length ? h('ul', { class: 'items' }, unread.map(row)) : h('p', { class: 'muted' }, 'Name a book you want to read.'),
        adder('book', 'Book name', 'Add', (title) => put({ id: newId('book'), type: 'book', title, done: null }))),
      part('Your shelf', `${thisYear} finished in 2027`,
        h('div', { class: 'shelf' },
          read.map((b) => h('button', {
            type: 'button',
            class: `spine c${hash(b.title) % 5}${ui.fresh === b.id ? ' fresh' : ''}`,
            style: `height: ${Math.min(232, Math.max(128, 64 + b.title.length * 8)) + (hash(b.title) % 4) * 6}px`,
            'aria-pressed': String(b === picked),
            onclick: () => toggleBook(b),
          }, h('span', {}, b.title)))),
        !read.length && h('p', { class: 'muted' }, 'Finished books stand here.'))),
    h('article', { class: 'learned' }, (picked ? bookDetail(picked) : allLessons(books)).flat()))];
}

// Monday-first cells for a month, padded with nulls.
function monthCells(year, month) {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return [
    ...Array(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => L.dayKey(new Date(year, month, i + 1))),
  ];
}

// Shows a day on the month page, turning to its month when needed.
function pick(day) {
  ui.picked = day === today() ? null : day;
  ui.month = day.slice(0, 7) === today().slice(0, 7) ? null : day.slice(0, 7);
  render(true);
  document.querySelector('.month .day.picked')?.focus({ preventScroll: true });
}

const pickMonth = (month) => pick(month === today().slice(0, 7) ? today() : `${month}-01`);

function calendarPage() {
  const now = today();
  const month = ui.month || now.slice(0, 7);
  const picked = ui.picked || now;
  const p = L.progress(records, picked, now);
  const active = [L.gymDays(records).has(picked) && 'Went to the gym', ...L.runs(records).filter((r) => r.date === picked).map((r) => `Ran ${ran(r)}`)].filter(Boolean);
  const events = store.eventsOn(picked);
  const plans = wall.planList(picked);
  return [h('div', { class: 'board' },
    monthTabs({ records, year: month.slice(0, 4), month, now, open: pickMonth }),
    monthBoard({ records, wall, eventsOn: store.eventsOn, month, picked, now, days: L.history(records, now), pick }),
    h('aside', { class: 'about', 'aria-label': 'The chosen day' },
      h('section', {},
        h('h2', {}, nice(picked, { weekday: 'long', day: 'numeric', month: 'long' })),
        HOLIDAYS[picked] && h('p', { class: 'holiday' }, HOLIDAYS[picked].replaceAll('\u00AD', '')),
        plans,
        h('div', { class: 'row' },
          button('Plan something', () => wall.open({ from: picked }), 'primary'),
          picked !== now && button('Back to today', () => pick(now), 'link'))),
      events.length > 0 && h('section', {}, h('h3', {}, 'Meetings'), eventList(events)),
      picked >= now && h('section', {},
        adder('month-todo', picked === now ? 'Add a to-do for today' : `Add a to-do for ${nice(picked, { day: 'numeric', month: 'short' })}`, 'Add', (title) => addTodo(title, picked))),
      h('section', { class: 'brief' },
        h('p', {}, p.total ? `${p.done} of ${p.total} done` : picked < now ? 'Nothing was written down.' : 'Nothing to do yet.'),
        active.length > 0 && h('p', { class: 'muted' }, `${active.join('. ')}.`),
        button(picked === now ? 'Open today' : 'Open this day', () => openDay(picked), 'link plain'),
        button(`Goals for ${MONTHS[Number(month.slice(5)) - 1]}`, () => { ui.from.month = `${month}-01`; location.hash = 'goals'; }, 'link plain')),
      comingUp({ records, now, open: pick })))];
}

const openDay = (day) => { location.hash = 'today'; go(day); };

const wall = makeWall({
  records, put, newId, tell, render, openDay,
  openMonth: (month) => { pickMonth(month); location.hash = 'calendar'; },
});

function calendarHero() {
  const now = today();
  const month = ui.month || now.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const turn = (n) => pickMonth(L.dayKey(new Date(y, m - 1 + n, 1)).slice(0, 7));
  return wideHero(MONTHS[m - 1], h('div', { class: 'turn' },
    button(icon(LEFT), () => turn(-1), 'icon', 'Previous month'),
    button(icon(RIGHT), () => turn(1), 'icon', 'Next month')));
}

function wideHero(title, more) {
  return h('div', { class: 'intro' },
    h('h1', {}, title),
    more);
}

const yearPage = () => [wall.page(today(), L.history(records, today()))];

/* ---------- settings: the backup, the passcode, this device ---------- */

const settings = h('dialog', { class: 'sheet settings', onclick: (e) => { if (e.target === settings) settings.close(); } });

// A backup is the file `Download backup` made: every record under its own name.
async function restoreFrom(file, say) {
  let list = [];
  try {
    list = Object.values(JSON.parse(await file.text()))
      .filter((r) => r && typeof r.id === 'string' && /^[\w:.-]+$/.test(r.id) && r.id !== '__proto__' && typeof r.type === 'string' && typeof r.u === 'number');
  } catch { /* not a backup */ }
  if (!list.length) return say('That file is not a planner backup.');
  const n = store.restore(list);
  say(n ? `Brought back ${n} ${n === 1 ? 'thing' : 'things'}.` : 'Everything in that backup is already here.');
}

function openSettings(said = '') {
  const note = h('p', { class: 'muted', role: 'status' }, said);
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup file' });
  file.addEventListener('change', () => file.files[0] && restoreFrom(file.files[0], (text) => (note.textContent = text)));
  const away = (then) => () => { settings.close(); then(); };
  settings.replaceChildren(
    h('header', {}, h('h2', {}, 'Settings'), button(icon(CLOSE), () => settings.close(), 'icon', 'Close')),
    h('div', { class: 'stack' },
      button('Download backup', store.backup, 'primary'),
      button('Restore a backup', () => file.click()), file,
      !store.connected() && button('Connect GitHub', away(() => lockScreen('key'))),
      button(store.hasPasscode() ? 'Change passcode' : 'Set a passcode', away(() => lockScreen('new'))),
      store.hasPasscode() && button('Lock now', away(leave)),
      store.hasPasscode() && button(
        ui.sure !== 'out' ? 'Remove from this device'
          : store.unsynced() ? `Sure? ${store.unsynced()} changes are not on GitHub and will be lost` : 'Sure? It stays on GitHub',
        () => { if (ui.sure === 'out') store.forget(); else { ui.sure = 'out'; openSettings(); } })),
    note);
  if (!settings.open) settings.showModal();
}
settings.addEventListener('close', () => (ui.sure = null));

/* ---------- review: search, and a week to look back on ---------- */

const KIND_NAMES = { todo: 'To-do', plan: 'Plan', note: 'Note', lesson: 'Learning', book: 'Book', goal: 'Goal', step: 'Goal step', habit: 'Habit' };

// A few words around the place where the search matched.
function around(text, q) {
  const at = Math.max(0, text.toLowerCase().indexOf(q.trim().toLowerCase()) - 40);
  const cut = text.slice(at, at + 120).replace(/\s+/g, ' ').trim();
  return `${at ? '…' : ''}${cut}${at + 120 < text.length ? '…' : ''}`;
}

function openFound(r) {
  const now = today();
  if (r.type === 'todo') return openDay(r.done || (r.date < now ? now : r.date));
  if (r.type === 'note') return openDay(r.date);
  if (r.type === 'habit') return openDay(r.to && r.to <= now ? L.addDays(r.to, -1) : now);
  if (r.type === 'plan') { pick(r.from); location.hash = 'calendar'; return; }
  if (r.type === 'book' || r.type === 'lesson') { ui.nextBook = r.book || r.id; location.hash = 'books'; return; }
  if (r.type === 'aim') ui.from[r.span] = r.from;
  location.hash = 'goals';
}

function found(q) {
  if (q.trim().length < 2) return [];
  const hits = L.find(records, q);
  if (!hits.length) return [h('p', { class: 'muted' }, 'Nothing found.')];
  const short = { day: 'numeric', month: 'short' };
  return [h('ul', { class: 'coming found' }, hits.map((r) => {
    const day = r.done || r.date || r.from;
    const kind = r.type === 'aim' ? `${r.span === 'week' ? 'Week' : 'Month'} goal` : KIND_NAMES[r.type];
    return h('li', {},
      button(around(r.title || r.text, q), () => openFound(r)),
      h('small', {}, [kind, r.type !== 'habit' && day && nice(day, short)].filter(Boolean).join(', ')));
  }))];
}

function reviewPage() {
  const now = today();
  const thisWeek = L.periodStart('week', now);
  const from = ui.review || thisWeek;
  const w = L.weekOf(records, from, now);
  const short = { day: 'numeric', month: 'short' };
  const turn = (n) => { const next = L.addDays(from, 7 * n); ui.review = next === thisWeek ? null : next; render(true); };
  const name = from === thisWeek ? 'This week' : from === L.addDays(thisWeek, -7) ? 'Last week' : `Week of ${nice(from, short)}`;
  const aims = L.aimsIn(records, 'week', from);
  const sums = [
    `${w.done.length} ${w.done.length === 1 ? 'to-do' : 'to-dos'} done`,
    `${w.gym} gym ${w.gym === 1 ? 'day' : 'days'}`,
    `${km(w.km)} run`,
    aims.length > 0 && `${aims.filter((a) => a.done).length} of ${aims.length} week goals`,
  ].filter(Boolean);

  const results = h('div', { class: 'results' }, found(ui.query));
  const box = h('input', { id: 'search', type: 'search', value: ui.query, maxlength: 80, autocomplete: 'off', placeholder: 'Search to-dos, plans, notes and learnings', 'aria-label': 'Search' });
  box.addEventListener('input', () => { ui.query = box.value; results.replaceChildren(...found(ui.query)); });

  return [
    h('section', { class: 'part search' }, h('div', { class: 'row' }, box), results),
    h('header', { class: 'tally' },
      h('div', {},
        h('p', { class: 'climb' }, name),
        h('p', { class: 'muted' }, `${nice(from, short)} to ${nice(w.days[6], short)}. ${sums.join(', ')}.`)),
      h('div', { class: 'turn' },
        button(icon(LEFT), () => turn(-1), 'icon', 'Earlier week'),
        from < thisWeek && button(icon(RIGHT), () => turn(1), 'icon', 'Later week'),
        from !== thisWeek && button('This week', () => { ui.review = null; render(true); }, 'link')),
      h('div', { class: 'week', role: 'group', 'aria-label': 'The days of this week' },
        w.days.map((key) => {
          const pct = key <= now ? L.progress(records, key, now).pct : 0;
          const label = `${nice(key, { weekday: 'long', day: 'numeric', month: 'short' })}, ${pct}% done`;
          return h('button', { type: 'button', title: label, 'aria-label': label, onclick: () => openDay(key) },
            peak(pct), h('span', {}, nice(key, { weekday: 'narrow' })));
        }))),
    h('div', { class: 'spread' },
      h('div', {},
        part('Done', w.done.length ? String(w.done.length) : null,
          w.done.length
            ? h('ul', { class: 'items' }, w.done.map((t) => h('li', { class: 'done' },
                h('span', { class: 'editable' }, h('span', { class: 'title' }, t.title)),
                h('small', {}, nice(t.done, { weekday: 'short', day: 'numeric' })))))
            : h('p', { class: 'muted' }, `No to-do was ticked ${from === thisWeek ? 'this' : 'that'} week.`)),
        part('Habits', null,
          w.habits.length
            ? h('ul', { class: 'items' }, w.habits.map((x) => h('li', {},
                peak(Math.round((x.done / x.of) * 100)),
                h('span', { class: 'editable' }, x.title),
                h('small', {}, `${x.done} of ${x.of} days`))))
            : h('p', { class: 'muted' }, `No habits were running ${from === thisWeek ? 'this' : 'that'} week.`)),
        aims.length > 0 && part('Week goals', null,
          h('ul', { class: 'items' }, aims.map((a) => h('li', { class: a.done ? 'done' : '' },
            h('span', { class: 'editable' }, h('span', { class: 'title' }, a.title)),
            h('small', {}, a.done ? 'Done' : 'Not done')))))),
      h('div', {},
        part('What happened', null,
          w.notes.length
            ? w.notes.map((n) => h('div', { class: 'diary' },
                button(nice(n.date, { weekday: 'long', day: 'numeric', month: 'short' }), () => openDay(n.date), 'link plain'),
                h('p', {}, n.text)))
            : h('p', { class: 'muted' }, `No notes were written ${from === thisWeek ? 'this' : 'that'} week.`)))),
  ];
}

/* ---------- growth: the numbers for a week, a month or the year ---------- */

const SPANS = [['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const share = (done, of) => (of ? `${Math.round((done / of) * 100)}%` : '–');

function statsPage() {
  const now = today();
  const { span } = ui.stats;
  const [first, last] = L.spanOf(span, ui.stats.day || now);
  const [nowFirst] = L.spanOf(span, now);
  const current = first === nowFirst;
  const days = L.history(records, now);
  const s = L.statsOf(records, first, last, now, days);
  // Nothing was counted before 2027, so January and its first week have nothing to be compared with.
  const before = span !== 'year' && first > '2027-01-01' && L.statsOf(records, ...L.spanOf(span, L.addDays(first, -1)), now, days);
  const short = { day: 'numeric', month: 'short' };
  const show = (to, day = null) => { ui.stats = { span: to, day: day && L.spanOf(to, day)[0] === L.spanOf(to, now)[0] ? null : day }; render(true); };
  const name = span === 'year' ? first.slice(0, 4)
    : span === 'month' ? `${MONTHS[Number(first.slice(5, 7)) - 1]} ${first.slice(0, 4)}`
    : current ? 'This week' : first === L.addDays(nowFirst, -7) ? 'Last week' : `Week of ${nice(first, short)}`;
  const word = span === 'year' ? `in ${first.slice(0, 4)}` : `${current ? 'this' : 'that'} ${span}`;
  const was = (value) => before && `${value} the ${span} before`;

  const tile = (label, value, ...lines) => h('div', { class: 'stat' },
    h('p', { class: 'muted' }, label), h('p', { class: 'figure' }, value), lines.filter(Boolean).map((line) => h('small', {}, line)));
  const none = () => h('span', { class: 'none' }, '–');
  const cell = (value, text = value) => h('td', {}, value ? String(text) : none());

  const rows = L.partsOf(span, first, last).map(([a, b]) => {
    const p = L.statsOf(records, a, b, now, days);
    const label = span === 'week' ? nice(a, { weekday: 'short', day: 'numeric' })
      : span === 'month' ? (a === b ? nice(a, short) : `${nice(a, { day: 'numeric' })} to ${nice(b, short)}`)
      : MONTHS[Number(a.slice(5, 7)) - 1];
    const open = span === 'week' ? () => openDay(a) : () => show(span === 'month' ? 'week' : 'month', a);
    return h('tr', { class: a > now ? 'ahead' : a <= now && now <= b ? 'now' : '' },
      h('th', { scope: 'row' }, a > now && span === 'week' ? label : button(label, open)),
      cell(p.gym, span === 'week' ? 'Yes' : p.gym),
      cell(p.km, km(p.km)),
      cell(p.todos),
      h('td', {}, p.asked ? share(p.kept, p.asked) : none()));
  });

  const line = (label, value) => h('li', {}, h('span', { class: 'editable' }, label), h('strong', {}, value));

  return [
    h('header', { class: 'tally' },
      h('div', {},
        h('p', { class: 'climb' }, name),
        h('p', { class: 'muted' }, `${nice(first, short)} to ${nice(last, short)}${current && last > now ? `, ${many(s.days, 'day')} so far` : ''}.`)),
      h('div', { class: 'spans', role: 'group', 'aria-label': 'Count by' },
        SPANS.map(([id, label]) => h('button', { type: 'button', 'aria-pressed': String(id === span), onclick: () => show(id, id === 'year' ? null : ui.stats.day) }, label))),
      span !== 'year' && h('div', { class: 'turn' },
        button(icon(LEFT), () => show(span, L.addDays(first, -1)), 'icon', `Earlier ${span}`),
        !current && first < nowFirst && button(icon(RIGHT), () => show(span, L.addDays(last, 1)), 'icon', `Later ${span}`),
        !current && button(`This ${span}`, () => show(span), 'link'))),
    h('section', { class: 'stats' },
      tile('Gym days', String(s.gym), `out of ${many(s.days, 'day')}`, was(before.gym)),
      tile('Distance run', km(s.km), s.runs ? `${many(s.runs, 'run')}${s.minutes ? `, ${L.duration(s.minutes)}` : ''}` : 'No runs', was(km(before.km || 0))),
      tile('To-dos done', String(s.todos), was(before.todos)),
      tile('Habits kept', share(s.kept, s.asked), s.asked ? `${s.kept} of ${s.asked} ticks` : 'No habits running', before && before.asked > 0 && was(share(before.kept, before.asked)))),
    h('div', { class: 'spread' },
      h('div', {},
        part(span === 'week' ? 'Day by day' : span === 'month' ? 'Week by week' : 'Month by month', null,
          h('table', { class: 'numbers' },
            h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'sr' }, span === 'week' ? 'Day' : span === 'month' ? 'Week' : 'Month')),
              ['Gym', 'Run', 'To-dos', 'Habits'].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', {}, rows)))),
      h('div', {},
        part('Running', null,
          s.runs
            ? h('ul', { class: 'items' },
                line('Runs', `${s.runs} on ${many(s.runDays, 'day')}`),
                line('Distance', km(s.km)),
                s.minutes > 0 && line('Time', L.duration(s.minutes)),
                s.minutes > 0 && line('Average pace', `${L.pace({ km: s.timedKm, minutes: s.minutes })} per km`),
                line('Longest run', km(s.longest)))
            : h('p', { class: 'muted' }, `No runs ${word}.`)),
        part('Habits', null,
          s.habits.length
            ? h('ul', { class: 'items' }, s.habits.map((x) => h('li', {},
                peak(Math.round((x.done / x.of) * 100)),
                h('span', { class: 'editable' }, x.title),
                h('small', {}, `${x.done} of ${many(x.of, 'day')}`))))
            : h('p', { class: 'muted' }, `No habits were running ${word}.`)),
        part('The rest', null,
          h('ul', { class: 'items' },
            line('Days at least half done', s.askedDays ? `${s.goodDays} of ${s.askedDays}` : '–'),
            s.aims > 0 && line('Week and month goals done', `${s.aimsDone} of ${s.aims}`),
            line('Books finished', String(s.books)),
            line('Learnings written', String(s.lessons)),
            line('Days with a note', String(s.notes)))))),
  ];
}

/* ---------- shell ---------- */

const root = document.getElementById('app');
const scene = makeScene();
const banner = makeBanner();
const heroText = h('div', { class: 'hero-text' });
const IST = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const istTime = h('span');
const hero = h('div', { class: 'hero' }, scene, banner, heroText, h('div', { class: 'ist' }, istTime, h('small', {}, 'IST')));
const tickClock = () => (istTime.textContent = IST.format(new Date()));
tickClock();
setInterval(tickClock, 1000);
const content = h('div', { class: 'content' });
const saved = h('small', { class: 'saved', role: 'status' });
const countdown = h('p', { class: 'countdown' });
const nav = h('nav', { class: 'glass' },
  h('div', { class: 'logo' }, '2027'),
  PAGES.map(([id, label, paths]) => h('a', { href: `#${id}`, title: label }, icon(paths), h('span', {}, label))),
  button([icon(GEAR), h('span', {}, 'Settings')], () => openSettings(), 'gear', 'Settings'),
  countdown,
  saved);

function yearDay() {
  const n = Math.round((L.parseDay(today()) - new Date(2027, 0, 1)) / 86400000) + 1;
  if (n > 365) return '2027 is complete';
  if (n > 0) return `Day ${n} of 365`;
  return n === 0 ? '2027 starts tomorrow' : `${1 - n} days to 2027`;
}

function showStatus() {
  saved.textContent = store.status;
  saved.toggleAttribute('data-quiet', store.status === 'Saved');
}

const WIDE = ['calendar', 'year', 'goals', 'fitness', 'books', 'growth', 'review'];

const page = () => {
  const id = location.hash.slice(1);
  return PAGES.some((p) => p[0] === id) ? id : 'calendar';
};

// Hides the page at once, then locks it.
function leave() {
  flushNote?.();
  root.replaceChildren();
  store.lock();
}

// One field at the door: the passcode, the GitHub key, or choosing a passcode.
function lockScreen(step = store.needs()) {
  const field = (name, label, autocomplete) =>
    h('input', { type: 'password', id: name, name, autocomplete, required: true, 'aria-label': label, placeholder: label });
  const error = h('p', { class: 'error', role: 'alert' });
  const open = h('button', { class: 'primary' }, step === 'new' ? 'Save passcode' : 'Open');
  const opened = !store.locked(); // came here from inside the planner
  const old = step === 'new' && store.hasPasscode() && field('old', 'Your passcode now', 'current-password');
  const first = step === 'key' ? field('github-key', 'GitHub key', 'off')
    : step === 'new' ? field('passcode', 'New passcode', 'new-password') : field('passcode', 'Passcode', 'current-password');
  const second = step === 'new' && field('passcode-again', 'The same passcode again', 'new-password');
  const next = async () => {
    if (store.locked()) return lockScreen();
    // A new device gets everything first, so it never opens empty.
    if (step !== 'passcode') {
      open.textContent = 'Getting your planner…';
      await store.sync();
      if (store.locked()) return lockScreen();
    }
    start();
    store.sync();
  };
  const tryIt = async () => {
    if (step === 'passcode') return store.enter(first.value);
    if (step === 'key') return store.unlock(first.value);
    const weak = weakness(first.value);
    if (weak) return weak;
    if (first.value !== second.value) return 'The two passcodes are not the same.';
    if (old && !(await store.rightPasscode(old.value))) return 'That is not your passcode now.';
    await store.setPasscode(first.value);
    return '';
  };
  const words = {
    passcode: ['Welcome back', ''],
    key: ['Open the planner', 'Paste your GitHub key. You do this once on each device.'],
    new: [old ? 'Change your passcode' : 'Choose a passcode', 'At least 12 characters. A short sentence works well. The planner asks for it every time you open it.'],
  }[step];
  const lost = () => {
    const n = store.waiting();
    forgot.replaceChildren(
      h('p', {}, n ? `${n} ${n === 1 ? 'change' : 'changes'} on this device did not reach GitHub and will be lost. ` : '',
        'Then paste your GitHub key again and choose a new passcode.'),
      button('Start again on this device', store.forget, 'danger'));
  };
  const forgot = h('div', { class: 'forgot' }, button('I forgot my passcode', lost, 'link'));
  const sky = makeScene();
  document.body.dataset.phase = phase();
  document.body.classList.remove('wide');
  document.body.dataset.page = 'lock';
  root.replaceChildren(h('main', { class: 'lock' },
    h('div', { class: 'hero' }, sky),
    h('div', { class: 'content' }, h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (open.disabled) return;
        open.disabled = true;
        error.textContent = '';
        const wrong = await tryIt();
        if (!wrong) return next();
        open.disabled = false;
        error.textContent = wrong;
        first.select();
      },
    },
      h('h1', {}, words[0]),
      words[1] && h('p', { class: 'muted' }, words[1]),
      // Lets the phone's password keeper save the passcode under a name.
      step !== 'key' && h('input', { type: 'text', autocomplete: 'username', value: 'planner', hidden: true }),
      old, first, second, open, error,
      opened && button('Back', start, 'link')),
      step === 'passcode' && forgot)));
  climb(sky, 0);
  (old || first).focus();
}

// A redraw that nobody asked for must not wipe what is being typed.
function render(asked = false) {
  if (store.locked() || document.querySelector('.lock')) return;
  const active = document.activeElement;
  const typing = active && content.contains(active) && active.matches('input:not([type=checkbox]), textarea, select');
  if (!asked && (ui.editing || (typing && (active.value || flushNote)))) return;
  flushNote?.();
  const focused = active?.id;
  const current = page();

  document.body.dataset.phase = phase();
  document.body.dataset.page = current;
  document.body.classList.toggle('wide', WIDE.includes(current));
  showStatus();
  countdown.textContent = yearDay();
  for (const a of nav.querySelectorAll('a')) {
    if (a.hash === `#${current}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  const scenic = current === 'today';
  hero.classList.toggle('slim', !scenic);
  scene.toggleAttribute('hidden', !scenic);
  banner.toggleAttribute('hidden', scenic);
  const now = today();
  setBanner(banner, current === 'review' || current === 'growth' ? 'goals' : current, now < '2027' ? 0 : now > '2028' ? 12 : Number(now.slice(5, 7)));
  const name = PAGES.find((p) => p[0] === current)[1];
  heroText.replaceChildren(...[current === 'today' ? todayHero() : current === 'calendar' ? calendarHero() : wideHero(name)].flat());

  const views = { today: todayPage, goals: goalsPage, fitness: fitnessPage, books: booksPage, calendar: calendarPage, year: yearPage, growth: statsPage, review: reviewPage };
  // Nobody asked for this redraw, so choices made but not yet submitted stay.
  const chosen = asked ? [] : [...content.querySelectorAll('select[id], input[id]:not([type=checkbox]), textarea[id]:not(.note)')].map((el) => [el.id, el.value]);
  content.replaceChildren(...[views[current]()].flat(2).filter(Boolean));
  for (const [id, value] of chosen) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.value = value;
    el.dispatchEvent(new Event('change'));
  }

  if (current === 'year') wall.fit();
  if (scenic) climb(scene, L.progress(records, ui.day || today(), today()).pct);
  ui.fresh = null;
  if (ui.shown !== current) {
    ui.shown = current;
    content.classList.add('enter');
    setTimeout(() => content.classList.remove('enter'), 900);
  }
  if (focused && focused !== 'edit') document.getElementById(focused)?.focus({ preventScroll: true });
}

function start() {
  ui.sure = null;
  root.replaceChildren(nav, h('main', {}, hero, content), toast, wall.dialog, settings);
  render(true);
}

store.onChange((what) => {
  if (what === 'locked') lockScreen();
  else if (what === 'status') showStatus();
  else render();
});

addEventListener('hashchange', () => { ui.editing = ui.sure = null; ui.book = ui.nextBook; ui.nextBook = null; if (page() !== 'goals') ui.from = { week: null, month: null }; scrollTo(0, 0); render(true); store.sync(); });

let lastSeen = today();
setInterval(() => {
  if (document.hidden) return;
  store.sync();
  if (today() !== lastSeen || document.body.dataset.phase !== phase()) {
    lastSeen = today();
    render();
  }
}, 30000);

document.addEventListener('visibilitychange', () => {
  // A phone may close a hidden page without warning.
  if (document.hidden) flushNote?.();
  else if (unattended()) return;
  store.sync();
  if (!document.hidden) render();
});
addEventListener('online', () => store.sync());

// Thirty minutes without a touch or a key, and the planner locks itself.
const AWAY = 30 * 60000;
let touched = Date.now();
const unattended = () => {
  if (!store.hasPasscode() || store.locked() || Date.now() - touched < AWAY) return false;
  leave();
  return true;
};
for (const kind of ['pointerdown', 'keydown']) {
  addEventListener(kind, (e) => {
    if (unattended()) e.stopPropagation();
    else touched = Date.now();
  }, true);
}
setInterval(unattended, 15000);

if (store.locked()) lockScreen();
else {
  start();
  store.sync();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

import * as L from './logic.js';
import * as store from './store.js';
import { makeScene, climb, makeBanner, setBanner } from './scene.js';
import { celebrate, summit, weather } from './fx.js';

const { records, put, newId } = store;

const PAGES = [
  ['today', 'Today', '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'],
  ['journey', 'Journey', '<path d="M3 20 10 6l4 8 2-3 5 9Z"/>'],
  ['goals', 'Goals', '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>'],
  ['fitness', 'Fitness', '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>'],
  ['books', 'Books', '<path d="M12 6C10 4 7 4 4 5v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1v13"/>'],
  ['calendar', 'Calendar', '<path d="M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4"/>'],
  ['year', 'Year', '<path d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01"/>'],
];
const PHASES = [['auto', 'Auto'], ['dawn', 'Dawn'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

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
  book: null,
  shown: null,
};

/* ---------- small DOM helpers ---------- */

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== false && c != null));
  return el;
}

const nice = (key, options) => L.parseDay(key).toLocaleDateString('en-GB', options);
const clock = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function icon(paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = paths;
  return svg;
}

// A small mountain that fills from the bottom: the planner's one progress mark.
function peak(pct, width = 28, height = 22) {
  const p = pct / 100;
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
    ...children);

const button = (label, onclick, cls = '', title) =>
  h('button', { type: 'button', class: cls, onclick, title, 'aria-label': title }, label);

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

// Words that turn into a text field when tapped.
function editable(key, value, save, cls = '') {
  if (ui.editing !== key) {
    return h('span', { class: `editable ${cls}` },
      h('button', {
        type: 'button', class: 'title', title: 'Tap to edit',
        onclick: () => { ui.editing = key; render(true); document.getElementById('edit')?.focus(); },
      }, value));
  }
  const input = h('input', { id: 'edit', value, maxlength: 200, 'aria-label': 'Edit' });
  const done = (keep) => {
    if (ui.editing !== key) return;
    ui.editing = null;
    const next = input.value.trim();
    if (keep && next && next !== value) save(next);
    render(true);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') done(true);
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
  return button('×', () => {
    const before = records[key];
    act();
    render(true);
    tell(`Removed ${before.title || before.name}`, () => put(before));
  }, 'icon', label);
}

/* ---------- actions ---------- */

const change = (id, patch) => put({ ...records[id], ...patch });

function addTodo(title, date, priority = false) {
  const id = newId('todo');
  put({ id, type: 'todo', title, date, done: null, priority });
  return id;
}

function addHabit(title, day) {
  const now = today();
  put({ id: newId('habit'), type: 'habit', title, from: day < now ? day : now, to: null });
}

// Runs a change and throws a party if it was something finished.
function reward(day, finishing, act) {
  const before = L.progress(records, day, today()).pct;
  act();
  if (!finishing) return;
  celebrate();
  if (before < 100 && L.progress(records, day, today()).pct === 100) summit();
}

function toggle(item, day) {
  reward(day, !item.done, () => mark(item, day));
}

function mark(item, day) {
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
    remover(item.id, () => change(item.id, item.kind === 'todo' ? { del: true } : { to: today() })));
}

const list = (items, day, empty) =>
  items.length ? h('ul', { class: 'items' }, items.map((i) => itemRow(i, day))) : h('p', { class: 'muted' }, empty);

const eventList = (events) =>
  h('ul', { class: 'events' }, events.map((e) =>
    h('li', {}, h('b', {}, e.allDay ? 'All day' : clock(e.start)), h('span', {}, e.title))));

/* ---------- pages ---------- */

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'good morning,';
  return hour < 17 ? 'good afternoon,' : 'good evening,';
}

function phase() {
  const choice = localStorage.getItem('p27-phase') || 'auto';
  if (choice !== 'auto') return choice;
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
  const chosen = localStorage.getItem('p27-phase') || 'auto';
  return [
    h('div', { class: 'intro' },
      h('div', { class: 'dates' },
        button('‹', () => go(L.addDays(day, -1)), 'icon', 'Previous day'),
        h('span', {}, nice(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
        button('›', () => go(L.addDays(day, 1)), 'icon', 'Next day'),
        day !== now && button('Back to today', () => go(now), 'link')),
      h('h1', {}, h('span', { class: 'hello' }, greeting()), h('span', { class: 'name' }, 'Ritik')),
      h('p', {}, 'My word for 2027 is ',
        editable('word', records.word?.value || 'Unwritten', (value) => put({ id: 'word', type: 'word', value }), 'word'))),
    h('div', { class: 'phases', role: 'group', 'aria-label': 'Sky' },
      PHASES.map(([id, label]) =>
        button(label, () => { localStorage.setItem('p27-phase', id); render(true); }, chosen === id ? 'on' : ''))),
    button(`Sky: ${PHASES.find((p) => p[0] === chosen)[1]}`, () => {
      const next = PHASES[(PHASES.findIndex((p) => p[0] === chosen) + 1) % PHASES.length][0];
      localStorage.setItem('p27-phase', next);
      render(true);
    }, 'sky-next'),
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
      h('p', { class: 'muted' },
        `${p.done} of ${p.total} done`),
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

  return [
    tally(day),
    h('section', { class: 'priority' },
      h('h2', {}, day === now ? 'The one thing today' : 'The one thing'),
      priority
        ? h('ul', { class: 'items' }, itemRow(priority, day))
        : adder('priority', 'What matters most?', 'Set', (title) => addTodo(title, day, true))),
    day <= now && h('section', { class: 'daily' }, gymAsk(day, true)),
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
        adder('habit', 'New habit', 'Add', (title) => addHabit(title, day)))),
    events.length > 0 && part('On the calendar', null, eventList(events)),
  ];
}

function journeyPage() {
  const year = L.yearProgress(records);
  const goals = L.live(records, 'goal').sort((a, b) => a.at - b.at);
  return [
    part('The year so far', `${year.done} of ${year.total} steps`,
      goals.length
        ? h('div', { class: 'range' }, goals.map((g) => {
            const steps = L.goalSteps(records, g.id);
            const done = steps.filter((s) => s.done).length;
            const next = steps.find((s) => !s.done);
            return h('a', { href: '#goals' },
              peak(steps.length ? Math.round((done / steps.length) * 100) : 0, 140, 56 + Math.min(steps.length, 8) * 9),
              h('strong', {}, g.title),
              h('span', { class: 'muted' },
                !steps.length ? 'No steps yet' : next ? `${done} of ${steps.length}. Next: ${next.title}` : 'Climbed'));
          }))
        : h('p', { class: 'muted' }, 'Add goals and their steps to start the climb. ', h('a', { href: '#goals' }, 'Go to Goals'))),
  ];
}

function goalCard(goal) {
  const steps = L.goalSteps(records, goal.id);
  const month = h('select', { id: `month-${goal.id}`, 'aria-label': 'Month' },
    h('option', { value: '' }, 'Any month'),
    MONTHS.map((m, i) => h('option', { value: i + 1 }, m)));
  return h('section', { class: 'part' },
    h('header', {},
      peak(steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0),
      h('h2', {}, editable(goal.id, goal.title, (title) => change(goal.id, { title }))),
      h('span', { class: 'muted' }, `${steps.filter((s) => s.done).length} of ${steps.length}`),
      remover(goal.id, () => change(goal.id, { del: true }), 'Remove goal')),
    h('ul', { class: 'items' }, steps.map((s) => {
      const box = h('input', { type: 'checkbox', 'aria-label': s.title, onchange: () => { ui.fresh = s.done ? null : s.id; change(s.id, { done: s.done ? null : today() }); if (!s.done) celebrate(); render(true); } });
      box.checked = !!s.done;
      return h('li', { class: rowClass(s.id, s.done) },
        h('label', { class: 'tick' }, box),
        editable(s.id, s.title, (title) => change(s.id, { title })),
        s.month && h('small', {}, MONTHS[s.month - 1]),
        remover(s.id, () => change(s.id, { del: true })));
    })),
    adder(`step-${goal.id}`, 'Next small step', 'Add step', (title) =>
      put({ id: newId('step'), type: 'step', goal: goal.id, title, month: Number(month.value) || null, done: null }), month));
}

function goalsPage() {
  return [
    part('New goal', null, adder('goal', 'What do you want from 2027?', 'Add goal', (title) =>
      put({ id: newId('goal'), type: 'goal', title }))),
    L.live(records, 'goal').sort((a, b) => a.at - b.at).map(goalCard),
  ];
}

const lifted = (l) => `${l.sets} × ${l.reps}${l.weight ? ` at ${l.weight} kg` : ''}`;

const liftList = (day) =>
  h('ul', { class: 'items' }, L.liftsOn(records, day).map((l) =>
    h('li', {},
      h('span', { class: 'editable' }, l.name),
      h('small', {}, lifted(l)),
      remover(l.id, () => change(l.id, { del: true })))));

function liftForm(day, known) {
  const field = (id, label, attrs) => h('input', { id, placeholder: label, 'aria-label': label, autocomplete: 'off', ...attrs });
  const name = field('lift-name', 'Exercise', { list: 'exercises', maxlength: 60, required: true, class: 'wide' });
  const sets = field('lift-sets', 'Sets', { type: 'number', min: 1, max: 50, required: true });
  const reps = field('lift-reps', 'Reps', { type: 'number', min: 1, max: 1000, required: true });
  const weight = field('lift-kg', 'kg', { type: 'number', min: 0, max: 1000, step: 'any' });
  // Picking an exercise done before fills in what was lifted last time.
  name.addEventListener('change', () => {
    const last = known.find((e) => e.name.toLowerCase() === name.value.trim().toLowerCase())?.last;
    if (!last) return;
    sets.value = last.sets;
    reps.value = last.reps;
    weight.value = last.weight || '';
  });
  return h('form', {
    class: 'row lift',
    onsubmit: (e) => {
      e.preventDefault();
      if (!name.value.trim()) return;
      put({
        id: newId('lift'), type: 'lift', date: day, name: name.value.trim(),
        sets: Number(sets.value), reps: Number(reps.value), weight: Number(weight.value) || 0,
      });
      render(true);
    },
  }, name, sets, reps, weight, h('button', { class: 'primary' }, 'Add'),
    h('datalist', { id: 'exercises' }, known.map((e) => h('option', { value: e.name }))));
}

// Yes, no, or not answered. Pressing the chosen one again clears it.
function gymAsk(day, onToday = false) {
  const id = `gym:${day}`;
  const count = L.liftsOn(records, day).length;
  const logged = count > 0;
  const went = logged ? true : records[id]?.went ?? null;
  const answer = (value) => {
    reward(day, value && went !== true, () => put({ ...records[id], id, type: 'gym', date: day, went: went === value ? null : value }));
    render(true);
  };
  const choice = (label, value) => h('button', {
    type: 'button', class: value ? 'yes' : 'no', 'aria-pressed': String(went === value),
    disabled: logged, onclick: () => answer(value),
  }, label);
  const when = day === today() ? 'today' : `on ${nice(day, { day: 'numeric', month: 'short' })}`;
  return h('div', { class: 'ask' },
    h('p', {}, `Did you go to the gym ${when}?`),
    h('div', { role: 'group', 'aria-label': `Gym ${when}` }, choice('Yes', true), choice('No', false)),
    onToday
      ? h('a', {
          href: '#fitness', class: 'muted',
          onclick: () => { ui.gymDay = day === today() ? null : day; ui.gymMonth = null; },
        }, !logged ? 'Log exercises' : `${count} ${count === 1 ? 'exercise' : 'exercises'} logged`)
      : logged && h('small', { class: 'muted' }, 'Counted from your workout log.'));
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
      button('‹', () => move(-1), 'icon', 'Previous month'),
      button('›', () => move(1), 'icon', 'Next month')),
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

function fitnessPage() {
  const now = today();
  const day = ui.gymDay && ui.gymDay < now ? ui.gymDay : now;
  const known = L.exercises(records);
  const short = { day: 'numeric', month: 'short' };
  const dayName = day === now ? 'today' : nice(day, short);
  const again = (e) => {
    const id = newId('lift');
    const { sets, reps, weight } = e.last;
    put({ id, type: 'lift', date: day, name: e.name, sets, reps, weight });
    render(true);
    tell(`Added ${e.name} to ${dayName}`, () => change(id, { del: true }));
  };
  return [
    h('section', { class: 'part' }, gymAsk(day)),
    gymCalendar(day),
    part(day === now ? 'Today’s workout' : `Workout on ${nice(day, { day: 'numeric', month: 'long' })}`, null,
      L.liftsOn(records, day).length ? liftList(day) : h('p', { class: 'muted' }, 'Nothing logged yet.'),
      liftForm(day, known)),
    known.length > 0 && part('Your exercises', null,
      h('ul', { class: 'items' }, known.map((e) =>
        h('li', {},
          h('span', { class: 'exercise' }, h('strong', {}, e.name),
            h('small', {}, `Last ${lifted(e.last)} on ${nice(e.last.date, short)}. Best ${lifted(e.best)}.`)),
          button(`Add to ${dayName}`, () => again(e), 'chip'))))),
  ];
}

// The same title always gets the same colour and height.
const hash = (text) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);

function booksPage() {
  const books = L.live(records, 'book').sort((a, b) => a.at - b.at);
  const unread = books.filter((b) => !b.done);
  const read = books.filter((b) => b.done).sort((a, b) => a.done.localeCompare(b.done) || a.at - b.at);
  const picked = read.find((b) => b.id === ui.book);
  const finish = (b) => {
    if (!b.done) celebrate();
    ui.fresh = ui.book = b.done ? null : b.id;
    change(b.id, { done: b.done ? null : today() });
    render(true);
  };
  const row = (b) => h('li', {},
    h('label', { class: 'tick' }, h('input', { type: 'checkbox', 'aria-label': `Finished ${b.title}`, onchange: () => finish(b) })),
    editable(b.id, b.title, (title) => change(b.id, { title })),
    remover(b.id, () => change(b.id, { del: true })));
  const thisYear = read.filter((b) => b.done.startsWith('2027')).length;
  return [
    part('To read', null,
      unread.length ? h('ul', { class: 'items' }, unread.map(row)) : h('p', { class: 'muted' }, 'Name a book you want to read.'),
      adder('book', 'Book name', 'Add', (title) => put({ id: newId('book'), type: 'book', title, done: null }))),
    part('Your shelf', `${thisYear} finished in 2027`,
      h('div', { class: 'shelf' },
        read.map((b) => h('button', {
          type: 'button',
          class: `spine c${hash(b.title) % 5}${ui.fresh === b.id ? ' fresh' : ''}`,
          style: `height: ${170 + (hash(b.title) % 5) * 9}px`,
          'aria-pressed': String(b === picked),
          onclick: () => { ui.book = b === picked ? null : b.id; render(true); },
        }, h('span', {}, b.title)))),
      picked
        ? h('ul', { class: 'items' }, h('li', {},
            editable(picked.id, picked.title, (title) => change(picked.id, { title })),
            h('small', {}, `Finished ${nice(picked.done, { day: 'numeric', month: 'short', year: 'numeric' })}`),
            button('Not finished', () => finish(picked), 'link'),
            remover(picked.id, () => change(picked.id, { del: true }))))
        : h('p', { class: 'muted' }, read.length ? 'Tap a book for its details.' : 'Finished books stand here.')),
  ];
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

function calendarPage() {
  const now = today();
  const month = ui.month || now.slice(0, 7);
  const picked = ui.picked || now;
  const [y, m] = month.split('-').map(Number);
  const move = (n) => {
    ui.month = L.dayKey(new Date(y, m - 1 + n, 1)).slice(0, 7);
    render(true);
  };
  const all = L.dayItems(records, picked, now).all.filter((i) => i.kind !== 'gym');
  const lifts = L.liftsOn(records, picked);
  const gymmed = L.gymDays(records);
  const events = store.eventsOn(picked);
  return [
    part(null, null,
      h('header', { class: 'months' },
        h('h2', {}, `${MONTHS[m - 1]} ${y}`),
        button('‹', () => move(-1), 'icon', 'Previous month'),
        button('›', () => move(1), 'icon', 'Next month')),
      h('div', { class: 'month' },
        ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('b', {}, d)),
        monthCells(y, m - 1).map((key) => {
          if (!key) return h('span');
          // Only a to-do's own date is marked here, not every day it was carried.
          const titles = [
            ...store.eventsOn(key).map((e) => ['event', e.title]),
            ...L.live(records, 'todo').filter((t) => (t.done || t.date) === key).map((t) => ['todo', t.title]),
          ];
          if (gymmed.has(key)) titles.push(['todo', 'Fitness']);
          return h('button', {
            type: 'button',
            class: `cell${key === now ? ' now' : ''}${key === picked ? ' picked' : ''}`,
            onclick: () => { ui.picked = key; render(true); },
          },
            h('span', {}, Number(key.slice(8))),
            titles.slice(0, 2).map(([kind, t]) => h('i', { class: kind }, t)),
            titles.length > 2 && h('small', {}, `+${titles.length - 2}`));
        }))),
    part(nice(picked, { weekday: 'long', day: 'numeric', month: 'long' }), null,
      events.length > 0 && eventList(events),
      gymmed.has(picked) && h('p', {}, h('b', {}, 'Fitness: '), lifts.map((l) => l.name).join(', ') || 'went to the gym'),
      list(all, picked, 'Nothing planned.'),
      adder('cal-add', 'Add a to-do on this day', 'Add', (title) => addTodo(title, picked))),
  ];
}

function yearPage() {
  const now = today();
  return [
    part('2027', 'Yellow, orange, pink, green: more done',
      h('div', { class: 'year' }, MONTHS.map((name, m) =>
        h('div', {},
          h('h3', {}, name),
          h('div', { class: 'mini' }, monthCells(2027, m).map((key) => {
            if (!key) return h('span');
            const pct = key <= now ? L.progress(records, key, now).pct : 0;
            const heat = pct === 0 ? 0 : pct < 50 ? 1 : pct < 75 ? 2 : pct < 100 ? 3 : 4;
            const label = `${nice(key, { day: 'numeric', month: 'long' })}, ${pct}% done`;
            return h('button', {
              type: 'button', class: `heat${heat}${key === now ? ' now' : ''}`, title: label, 'aria-label': label,
              onclick: () => { location.hash = 'today'; go(key); },
            });
          })))))),
    part('Your data', null,
      h('div', { class: 'row' },
        button('Download backup', store.backup, 'primary'),
        !store.locked() && button(ui.sure === 'lock' ? `Sure? ${store.unsynced()} changes not synced` : 'Lock this device', () => {
          if (store.unsynced() && ui.sure !== 'lock') { ui.sure = 'lock'; render(true); } else store.lock();
        }))),
  ];
}

/* ---------- shell ---------- */

const root = document.getElementById('app');
const scene = makeScene();
const banner = makeBanner();
const heroText = h('div', { class: 'hero-text' });
const hero = h('div', { class: 'hero' }, scene, banner, weather(new Date().getMonth()), heroText);
const IST = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
});
const istTime = h('span');
hero.append(h('div', { class: 'ist' }, istTime, h('small', {}, 'IST')));
const tickClock = () => (istTime.textContent = IST.format(new Date()));
tickClock();
setInterval(tickClock, 1000);

hero.addEventListener('pointermove', (e) => {
  const box = hero.getBoundingClientRect();
  hero.style.setProperty('--px', ((e.clientX - box.x) / box.width - 0.5).toFixed(2));
  hero.style.setProperty('--py', ((e.clientY - box.y) / box.height - 0.5).toFixed(2));
});
const content = h('div', { class: 'content' });
const saved = h('small', { class: 'saved', role: 'status' });
const tape = h('div', { class: 'tape' });
const nav = h('nav', { class: 'glass' },
  h('div', { class: 'logo' }, '2027'),
  PAGES.map(([id, label, paths]) => h('a', { href: `#${id}` }, icon(paths), h('span', {}, label))),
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

// Rebuilt only when the words change, so the scrolling never jumps.
function fillTape() {
  const pts = L.points(records);
  const words = [
    `🔥 ${L.streak(records, today())} day streak`, `${pts} points`, `level ${L.level(pts)}`, yearDay(),
    `be ${records.word?.value || 'unwritten'}`,
  ];
  const text = words.join(', ');
  if (tape.dataset.text === text) return;
  tape.dataset.text = text;
  tape.setAttribute('role', 'img');
  tape.setAttribute('aria-label', text);
  // Two identical halves, so the loop has no seam.
  tape.replaceChildren(h('div', {}, [...words, ...words, ...words, ...words].map((w) => h('span', {}, w))));
}

const page = () => {
  const id = location.hash.slice(1);
  return PAGES.some((p) => p[0] === id) ? id : 'today';
};

function lockScreen() {
  const input = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Passcode', placeholder: 'Passcode' });
  const error = h('p', { class: 'error', role: 'alert' });
  const sky = makeScene();
  root.replaceChildren(h('main', { class: 'lock' },
    h('div', { class: 'hero' }, sky),
    h('div', { class: 'content' }, h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (!input.value) return;
        error.textContent = await store.unlock(input.value);
        if (!store.locked()) {
          start();
          store.loadEvents();
        }
      },
    }, h('div', { class: 'logo' }, '2027'), input, h('button', { class: 'primary' }, 'Open'), error))));
  climb(sky, 0);
}

// A redraw that nobody asked for must not wipe what is being typed.
function render(asked = false) {
  if (store.locked()) return;
  const active = document.activeElement;
  const typing = active && content.contains(active) && active.matches('input:not([type=checkbox]), select');
  if (!asked && (ui.editing || (typing && active.value))) return;
  const focused = active?.id;
  const current = page();

  document.body.dataset.phase = phase();
  showStatus();
  fillTape();
  for (const a of nav.querySelectorAll('a')) {
    if (a.hash === `#${current}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  const scenic = current === 'today' || current === 'journey';
  hero.classList.toggle('slim', !scenic);
  scene.toggleAttribute('hidden', !scenic);
  banner.toggleAttribute('hidden', scenic);
  const now = today();
  setBanner(banner, current, now < '2027' ? 0 : now > '2028' ? 12 : Number(now.slice(5, 7)));
  const name = PAGES.find((p) => p[0] === current)[1];
  heroText.replaceChildren(...[current === 'today' ? todayHero() : h('div', { class: 'intro' },
    h('h1', { class: 'page' }, name),
    current === 'journey' && h('p', {}, 'Every goal step takes you higher.'))].flat());

  const views = { today: todayPage, journey: journeyPage, goals: goalsPage, fitness: fitnessPage, books: booksPage, calendar: calendarPage, year: yearPage };
  // Nobody asked for this redraw, so choices made but not yet submitted stay.
  const chosen = asked ? [] : [...content.querySelectorAll('select[id], input[id]:not([type=checkbox])')].map((el) => [el.id, el.value]);
  content.replaceChildren(...[views[current]()].flat(2).filter(Boolean));
  for (const [id, value] of chosen) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.value = value;
    el.dispatchEvent(new Event('change'));
  }

  if (scenic) {
    climb(scene, current === 'journey' ? L.yearProgress(records).pct : L.progress(records, ui.day || today(), today()).pct);
  }
  ui.fresh = null;
  if (ui.shown !== current) {
    ui.shown = current;
    content.classList.add('enter');
    setTimeout(() => content.classList.remove('enter'), 900);
  }
  if (focused && focused !== 'edit') document.getElementById(focused)?.focus({ preventScroll: true });
}

function start() {
  root.replaceChildren(nav, h('main', {}, hero, tape, content), toast);
  render(true);
}

store.onChange((what) => {
  if (what === 'locked') lockScreen();
  else if (what === 'status') showStatus();
  else render();
});

addEventListener('hashchange', () => { ui.editing = ui.sure = ui.book = null; scrollTo(0, 0); render(true); store.sync(); });

let lastSeen = today();
let ticks = 0;
setInterval(() => {
  if (document.hidden) return;
  store.sync();
  if (++ticks % 10 === 0) store.loadEvents();
  if (today() !== lastSeen || document.body.dataset.phase !== phase()) {
    lastSeen = today();
    render();
  }
}, 30000);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  store.sync();
  store.loadEvents();
  render();
});
addEventListener('online', () => store.sync());

if (store.locked()) {
  document.body.dataset.phase = phase();
  lockScreen();
} else {
  start();
  store.sync();
  store.loadEvents();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

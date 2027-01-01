// The planner's rules. No DOM and no storage here, so node can test them.

export const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (key, n) => {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

export const live = (records, type) =>
  Object.values(records).filter((r) => r.type === type && !r.del);

// A habit can be for some days of the week only (0 is Sunday). With no days named it is for every day.
export const habitOn = (habit, day) => !habit.days || habit.days.includes(parseDay(day).getDay());

export const tickId = (habitId, day) => `tick:${habitId}:${day}`;

const byAge = (a, b) => (a.at || 0) - (b.at || 0);

// An unfinished to-do stays on the list of every day from its own date up to today.
function todoOnDay(t, day, today) {
  if (t.done === day) return true;
  if (day > today) return t.date === day && !t.done;
  return t.date <= day && (!t.done || t.done > day);
}

export function dayItems(records, day, today) {
  const todos = live(records, 'todo')
    .filter((t) => todoOnDay(t, day, today))
    .sort(byAge)
    .map((t) => ({
      kind: 'todo', id: t.id, title: t.title, done: t.done === day,
      priority: !!t.priority, date: t.date,
    }));
  const habits = live(records, 'habit')
    .filter((h) => h.from <= day && (!h.to || day < h.to) && habitOn(h, day))
    .sort(byAge)
    .map((h) => ({
      kind: 'habit', id: h.id, title: h.title,
      done: !!records[tickId(h.id, day)]?.on,
    }));
  // Going to the gym counts once a day, and so does running. A day without them is not held against you.
  const gym = gymDays(records).has(day)
    ? [{ kind: 'gym', id: `gym:${day}`, title: 'Gym', done: true }]
    : [];
  const run = runDays(records).has(day) ? [{ kind: 'run', id: `run:${day}`, title: 'Run', done: true }] : [];
  return { todos, habits, all: [...todos, ...habits, ...gym, ...run] };
}

export function progress(records, day, today) {
  const { all } = dayItems(records, day, today);
  const done = all.filter((i) => i.done).length;
  const total = all.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export const toKeepStreak = ({ done, total }) => Math.max(0, Math.ceil(total / 2) - done);

// Done and total for every day up to today, in one pass over the records.
export function history(records, today) {
  const days = new Map();
  const add = (day, done) => {
    const d = days.get(day) || days.set(day, { done: 0, total: 0 }).get(day);
    d.total++;
    if (done) d.done++;
  };
  for (const t of live(records, 'todo')) {
    const end = t.done && t.done < today ? t.done : today;
    for (let d = t.done && t.done < t.date ? t.done : t.date; d <= end; d = addDays(d, 1)) add(d, t.done === d);
  }
  for (const habit of live(records, 'habit')) {
    for (let d = habit.from; d <= today && (!habit.to || d < habit.to); d = addDays(d, 1)) {
      if (habitOn(habit, d)) add(d, !!records[tickId(habit.id, d)]?.on);
    }
  }
  for (const d of [...gymDays(records), ...runDays(records)]) if (d <= today) add(d, true);
  return days;
}

// A day that asked for nothing (a rest day) neither adds to the streak nor breaks it.
export function streak(records, today, days = history(records, today)) {
  const good = (p) => !!p && p.done * 2 >= p.total;
  const first = [...days.keys()].sort()[0];
  let n = good(days.get(today)) ? 1 : 0;
  for (let d = addDays(today, -1); first && d >= first; d = addDays(d, -1)) {
    const p = days.get(d);
    if (!p) continue;
    if (!good(p)) break;
    n++;
  }
  return n;
}

export function goalSteps(records, goalId) {
  return live(records, 'step')
    .filter((s) => s.goal === goalId)
    .sort((a, b) => (a.month || 13) - (b.month || 13) || byAge(a, b));
}

// Goals from before the split have no side, and count as personal.
export const areaOf = (r) => (r.area === 'work' ? 'work' : 'personal');

// A week is named by its Monday, a month by its 1st.
export const periodStart = (span, day) =>
  span === 'week' ? addDays(day, -((parseDay(day).getDay() + 6) % 7)) : `${day.slice(0, 7)}-01`;

export function turnPeriod(span, from, n) {
  if (span === 'week') return addDays(from, 7 * n);
  const d = parseDay(from);
  return dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

// The day a week or month goal is filed under. The first week of 2027 starts in December.
export const aimDate = (from) => (from < '2027-01-01' ? '2027-01-01' : from);

// What to achieve in a week or a month. A month also shows the goal steps planned for it.
export function aimsIn(records, span, from) {
  const aims = live(records, 'aim').filter((a) => a.span === span && a.from === from).sort(byAge)
    .map((a) => ({ id: a.id, title: a.title, done: a.done, area: areaOf(a) }));
  if (span === 'week' || !from.startsWith('2027')) return aims;
  const month = Number(from.slice(5, 7));
  return [...aims, ...live(records, 'goal').sort(byAge).flatMap((g) =>
    goalSteps(records, g.id).filter((s) => s.month === month)
      .map((s) => ({ id: s.id, title: s.title, done: s.done, area: areaOf(g), goal: g.title })))];
}

// One week to look back on: what got done, the habits kept, the gym, the running and the notes.
export function weekOf(records, from, today) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const inWeek = (day) => !!day && from <= day && day <= days[6];
  const habits = live(records, 'habit').sort(byAge).map((h) => {
    const asked = days.filter((d) => d <= today && h.from <= d && (!h.to || d < h.to) && habitOn(h, d));
    return { id: h.id, title: h.title, of: asked.length, done: asked.filter((d) => records[tickId(h.id, d)]?.on).length };
  }).filter((h) => h.of > 0);
  return {
    days,
    done: live(records, 'todo').filter((t) => inWeek(t.done)).sort((a, b) => a.done.localeCompare(b.done) || byAge(a, b)),
    habits,
    gym: [...gymDays(records)].filter(inWeek).length,
    km: live(records, 'run').filter((r) => inWeek(r.date)).reduce((sum, r) => sum + r.km, 0),
    notes: live(records, 'note').filter((n) => inWeek(n.date) && n.text.trim()).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

const SEARCHED = ['todo', 'plan', 'note', 'lesson', 'book', 'goal', 'step', 'aim', 'habit'];

// Everything written down that holds these words, newest first.
export function find(records, words, most = 40) {
  const q = words.trim().toLowerCase();
  if (q.length < 2) return [];
  return Object.values(records)
    .filter((r) => !r.del && SEARCHED.includes(r.type) && (r.title || r.text || '').toLowerCase().includes(q))
    .sort((a, b) => (b.done || b.date || b.from || '').localeCompare(a.done || a.date || a.from || '') || byAge(b, a))
    .slice(0, most);
}

export const lessonsOf = (records, bookId) =>
  live(records, 'lesson').filter((l) => l.book === bookId).sort(byAge);

// Two versions of one day's note, both written from `base`: keeps what each of them added.
export function joinNotes(base, theirs, mine) {
  if (theirs === base || mine.startsWith(theirs)) return mine;
  if (mine === base || theirs.startsWith(mine)) return theirs;
  if (mine.startsWith(base)) return `${theirs.trimEnd()}\n${mine.slice(base.length).trim()}`;
  if (theirs.startsWith(base)) return `${mine.trimEnd()}\n${theirs.slice(base.length).trim()}`;
  return `${theirs.trimEnd()}\n${mine}`;
}

// The days you went to the gym. Exercises from the older log still count, unless you answered for that day.
export const gymDays = (records) => new Set([
  ...live(records, 'gym').filter((g) => g.went).map((g) => g.date),
  ...live(records, 'lift').map((l) => l.date).filter((day) => typeof records[`gym:${day}`]?.went !== 'boolean'),
]);

export const runDays = (records) => new Set(live(records, 'run').map((r) => r.date));

// Newest first.
export const runs = (records) =>
  live(records, 'run').sort((a, b) => b.date.localeCompare(a.date) || byAge(b, a));

// 125 minutes reads as "2 h 5 min".
export const duration = (minutes) => {
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
};

// Minutes and seconds for one kilometre.
export const pace = ({ km, minutes }) => {
  const seconds = Math.round((minutes * 60) / km);
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
};

const byStart = (a, b) => a.from.localeCompare(b.from) || b.to.localeCompare(a.to) || byAge(a, b);

export const plansOn = (records, day) =>
  live(records, 'plan').filter((p) => p.from <= day && day <= p.to).sort(byStart);

const daysFrom = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000);

export const monthBlocks = (plans, month) => {
  const [y, m] = month.split('-').map(Number);
  return blocksBetween(plans, `${month}-01`, `${month}-${new Date(y, m, 0).getDate()}`);
};

// Where each plan sits in a row of days, counted from 1. Plans that share a day get their own lanes.
export function blocksBetween(plans, first, last) {
  const blocks = plans
    .filter((p) => p.from <= last && p.to >= first)
    .sort(byStart)
    .map((plan) => ({
      plan,
      start: plan.from < first ? 1 : daysFrom(first, plan.from) + 1,
      end: daysFrom(first, plan.to > last ? last : plan.to) + 1,
    }));
  let group = [];
  const close = () => {
    for (const b of group) b.lanes = Math.max(...group.map((g) => g.lane)) + 1;
    group = [];
  };
  for (const b of blocks) {
    if (group.every((g) => g.end < b.start)) close();
    b.lane = 0;
    while (group.some((g) => g.lane === b.lane && g.end >= b.start)) b.lane++;
    group.push(b);
  }
  close();
  return blocks;
}

// Newest change wins. Returns true when the incoming record replaced ours.
export function merge(records, incoming) {
  const mine = records[incoming.id];
  if (mine && mine.u >= incoming.u) return false;
  records[incoming.id] = incoming;
  return true;
}

const MONTH_FOLDERS = ['01-january', '02-february', '03-march', '04-april', '05-may', '06-june',
  '07-july', '08-august', '09-september', '10-october', '11-november', '12-december'];

// Where a record lives on GitHub: its month's folder, or `all-year` when it has no day
// (habits, goals and their steps, books, the word of the year).
export function fileOf(record) {
  const [year, month] = (record.date || '').split('-');
  return month ? `${year}/${MONTH_FOLDERS[month - 1]}/data.json` : '2027/all-year/data.json';
}

// A file holds one record per line, in a fixed order, so its history reads well.
export const toFile = (records) =>
  `[\n${Object.keys(records).sort().map((id) => JSON.stringify(records[id])).join(',\n')}\n]\n`;
export const fromFile = (text) => Object.fromEntries(JSON.parse(text).map((r) => [r.id, r]));

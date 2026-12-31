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
    .filter((h) => h.from <= day && (!h.to || day < h.to))
    .sort(byAge)
    .map((h) => ({
      kind: 'habit', id: h.id, title: h.title,
      done: !!records[tickId(h.id, day)]?.on,
    }));
  // Going to the gym counts once a day. A day without it is not held against you.
  const gym = gymDays(records).has(day)
    ? [{ kind: 'gym', id: `gym:${day}`, title: 'Fitness', done: true }]
    : [];
  return { todos, habits, all: [...todos, ...habits, ...gym] };
}

export function progress(records, day, today) {
  const { all } = dayItems(records, day, today);
  const done = all.filter((i) => i.done).length;
  const total = all.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export const toKeepStreak = ({ done, total }) => Math.max(0, Math.ceil(total / 2) - done);

const goodDay = (records, day, today) => {
  const p = progress(records, day, today);
  return p.total > 0 && p.done * 2 >= p.total;
};

export function streak(records, today) {
  let n = goodDay(records, today, today) ? 1 : 0;
  for (let d = addDays(today, -1); goodDay(records, d, today); d = addDays(d, -1)) n++;
  return n;
}

export function points(records) {
  const todos = live(records, 'todo').filter((t) => t.done).length;
  const ticks = live(records, 'tick').filter((t) => t.on).length;
  const goals = new Set(live(records, 'goal').map((g) => g.id));
  const steps = live(records, 'step').filter((s) => s.done && goals.has(s.goal)).length;
  const books = live(records, 'book').filter((b) => b.done).length;
  return (todos + ticks + steps + gymDays(records).size + books) * 10;
}

export const level = (pts) => 1 + Math.floor(pts / 100);

export function goalSteps(records, goalId) {
  return live(records, 'step')
    .filter((s) => s.goal === goalId)
    .sort((a, b) => (a.month || 13) - (b.month || 13) || byAge(a, b));
}

export function yearProgress(records) {
  const steps = live(records, 'goal').flatMap((g) => goalSteps(records, g.id));
  const done = steps.filter((s) => s.done).length;
  const total = steps.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

// The days you went: you said yes, or you logged an exercise.
export const gymDays = (records) => new Set([
  ...live(records, 'gym').filter((g) => g.went).map((g) => g.date),
  ...live(records, 'lift').map((l) => l.date),
]);

export const liftsOn = (records, day) =>
  live(records, 'lift').filter((l) => l.date === day).sort(byAge);

// One entry per exercise name, most recently done first.
export function exercises(records) {
  const found = new Map();
  const oldestFirst = live(records, 'lift').sort((a, b) => a.date.localeCompare(b.date) || byAge(a, b));
  for (const lift of oldestFirst) {
    const key = lift.name.trim().toLowerCase();
    const best = found.get(key)?.best;
    const beats = !best || lift.weight > best.weight || (lift.weight === best.weight && lift.reps > best.reps);
    found.set(key, { name: lift.name.trim(), last: lift, best: beats ? lift : best });
  }
  return [...found.values()].sort((a, b) => b.last.date.localeCompare(a.last.date));
}

// Newest change wins. Returns true when the incoming record replaced ours.
export function merge(records, incoming) {
  const mine = records[incoming.id];
  if (mine && mine.u >= incoming.u) return false;
  records[incoming.id] = incoming;
  return true;
}

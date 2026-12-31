// Saved on the device first, then synced with the Worker.
import { API } from './config.js';
import { merge, dayKey } from './logic.js';

const KEY = 'p27';
const PASS = 'p27-pass';
const EVENTS = 'p27-events';

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const saved = read(KEY, {});
export const records = saved.records || {};
const dirty = new Set(saved.dirty || []);
let since = saved.since || 0;
let passcode = localStorage.getItem(PASS) || '';

export let events = read(EVENTS, []);
export let status = API ? 'Saved' : 'Saved on this device';

let listener = () => {};
export const onChange = (fn) => (listener = fn);

export const locked = () => !!API && !passcode;

const persist = () =>
  localStorage.setItem(KEY, JSON.stringify({ records, dirty: [...dirty], since }));

const setStatus = (text) => {
  status = text;
  listener('status');
};

let timer;
export function put(record) {
  const u = Math.max(Date.now(), (records[record.id]?.u || 0) + 1);
  records[record.id] = { at: u, ...record, u };
  dirty.add(record.id);
  persist();
  clearTimeout(timer);
  timer = setTimeout(sync, 800);
}

// Another tab on this device saved something: take it in before we overwrite it.
addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  const other = JSON.parse(e.newValue);
  let changed = false;
  for (const r of Object.values(other.records)) changed = merge(records, r) || changed;
  for (const id of other.dirty) dirty.add(id);
  if (changed) listener('data');
});

export const newId = (type) => `${type}:${crypto.randomUUID()}`;

const call = (path, options = {}) =>
  fetch(API + path, {
    ...options,
    headers: { authorization: `Bearer ${passcode}`, ...options.headers },
  });

function refuse() {
  passcode = '';
  localStorage.removeItem(PASS);
  listener('locked');
}

let running = null;
export function sync() {
  if (!API || !passcode) return Promise.resolve();
  running ??= exchange().finally(() => (running = null));
  return running;
}

async function exchange() {
  const sent = [...dirty].map((id) => records[id]);
  try {
    const res = await call('/sync', {
      method: 'POST',
      body: JSON.stringify({ since, changes: sent }),
    });
    if (res.status === 401) return refuse();
    if (!res.ok) throw new Error(res.status);
    const answer = await res.json();
    for (const r of sent) if (records[r.id].u === r.u) dirty.delete(r.id);
    let changed = false;
    for (const r of answer.records) changed = merge(records, r) || changed;
    since = answer.seq;
    persist();
    setStatus(dirty.size ? 'Saving…' : 'Saved');
    if (changed) listener('data');
    if (dirty.size) timer = setTimeout(sync, 800);
  } catch {
    setStatus(navigator.onLine ? 'Not synced, will retry' : 'Offline, saved here');
  }
}

export async function unlock(given) {
  passcode = given;
  let res;
  try {
    res = await call('/sync', { method: 'POST', body: JSON.stringify({ since: 0, changes: [] }) });
  } catch {
    passcode = '';
    return 'Cannot reach the server.';
  }
  if (!res.ok) {
    passcode = '';
    if (res.status === 429) return 'Too many tries. Wait 15 minutes.';
    return res.status === 401 ? 'Wrong passcode.' : 'The server is not ready.';
  }
  localStorage.setItem(PASS, given);
  since = 0;
  await sync();
  return '';
}

export function lock() {
  for (const key of [KEY, PASS, EVENTS]) localStorage.removeItem(key);
  location.reload();
}

export const unsynced = () => (API ? dirty.size : 0);

export async function loadEvents() {
  if (!API || !passcode) return;
  const from = new Date(2026, 11, 1);
  const to = new Date(Math.max(new Date(2028, 1, 1), Date.now() + 90 * 86400000));
  try {
    const res = await call(`/events?from=${from.toISOString()}&to=${to.toISOString()}`);
    if (!res.ok) return;
    const answer = await res.json();
    events = answer.events;
    localStorage.setItem(EVENTS, JSON.stringify(events));
    listener('data');
  } catch {
    // the last copy stays on screen
  }
}

export function eventsOn(day) {
  return events.filter((e) => {
    if (e.allDay) return e.day <= day && (day < e.endDay || day === e.day);
    const start = dayKey(new Date(e.start));
    const end = dayKey(new Date(Math.max(new Date(e.start), new Date(e.end) - 1)));
    return start <= day && day <= end;
  });
}

export function backup() {
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `planner-2027-backup-${dayKey(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

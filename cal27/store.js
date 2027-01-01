// Saved on the device first, then in a private GitHub repo (see config.js).
import { REPO, FOLDER, LOCAL } from './config.js';
import { merge, dayKey, fileOf, toFile, fromFile, joinNotes } from './logic.js';

const KEY = 'p27';
const GITHUB_KEY = 'p27-key';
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
const bases = saved.bases || {}; // each unsaved day note as GitHub last had it, so two devices' words can be joined
let head = saved.head || null; // the commit on GitHub that `records` already includes
let files = saved.files || {}; // the version of each file in that commit
let key = localStorage.getItem(GITHUB_KEY) || '';

const savedEvents = read(EVENTS, {});
export let events = savedEvents.events || [];
let eventsSha = savedEvents.sha || null;

const HERE = 'Saved on this device';
export let status = key ? 'Saved' : HERE;

let listener = () => {};
export const onChange = (fn) => (listener = fn);

export const connected = () => !!key;
export const locked = () => !LOCAL && !key;

const persist = () =>
  localStorage.setItem(KEY, JSON.stringify({ records, dirty: [...dirty], bases, head, files }));

const setStatus = (text) => {
  status = text;
  listener('status');
};

let timer;
export function put(record) {
  const u = Math.max(Date.now(), (records[record.id]?.u || 0) + 1);
  if (record.type === 'note' && !dirty.has(record.id)) bases[record.id] = records[record.id] || { u: 0, text: '' };
  records[record.id] = { at: u, ...record, u };
  dirty.add(record.id);
  persist();
  if (!key) return;
  setStatus('Saving…');
  // Every save is a commit, so a run of ticks waits to go as one.
  clearTimeout(timer);
  timer = setTimeout(sync, 2000);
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

async function github(path, options = {}) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    cache: 'no-store',
    ...options,
    headers: { authorization: `Bearer ${key}`, accept: 'application/vnd.github+json', ...options.headers },
  });
  if (!res.ok) throw Object.assign(new Error(`GitHub answered ${res.status}`), { code: res.status });
  return res;
}

const latest = async () => (await (await github('git/ref/heads/main')).json()).object.sha;

const download = async (version) =>
  (await github(`git/blobs/${version}`, { headers: { accept: 'application/vnd.github.raw+json' } })).text();

const send = async (path, method, body) =>
  (await github(path, { method, body: JSON.stringify(body) })).json();

// Takes in one record from GitHub. A day's note written on both devices keeps the words of both.
function take(r) {
  const mine = records[r.id];
  const base = bases[r.id];
  if (!base || r.u === base.u) return merge(records, r);
  bases[r.id] = r;
  if (r.text === mine.text) return merge(records, r);
  const text = joinNotes(base.text, r.text, mine.text);
  records[r.id] = { ...r, text, del: !text.trim(), u: Math.max(Date.now(), r.u + 1, mine.u + 1) };
  dirty.add(r.id);
  return true;
}

// Takes in the files that changed on GitHub, and marks what GitHub does not have yet.
async function pull() {
  const commit = await latest();
  if (commit === head) return false;
  const { tree } = await (await github(`git/trees/${commit}?recursive=1`)).json();
  const found = Object.fromEntries(tree.filter((f) => f.type === 'blob').map((f) => [f.path, f.sha]));

  let changed = false;
  const news = Object.keys(found).filter((path) =>
    path.startsWith(`${FOLDER}20`) && path.endsWith('/data.json') && found[path] !== files[path]);
  const texts = await Promise.all(news.map((path) => download(found[path])));
  // A plan or goal moved to another month leaves its old copy in the old file, so the newest counts.
  const theirs = {};
  for (const r of texts.flatMap((text) => Object.values(fromFile(text)))) merge(theirs, r);
  for (const r of Object.values(theirs)) changed = take(r) || changed;
  for (const r of Object.values(records)) {
    const path = FOLDER + fileOf(r);
    if ((news.includes(path) || !found[path]) && !(theirs[r.id]?.u >= r.u)) dirty.add(r.id);
  }
  if (found['events.json'] && found['events.json'] !== eventsSha) {
    events = JSON.parse(await download(found['events.json'])).events;
    eventsSha = found['events.json'];
    localStorage.setItem(EVENTS, JSON.stringify({ sha: eventsSha, events }));
    changed = true;
  }
  head = commit;
  files = found;
  persist();
  return changed;
}

// Writes the months that changed, as one commit.
// False when the other device saved first: pull again, then retry.
async function push() {
  if (!dirty.size) return true;
  const sent = [...dirty].map((id) => records[id]);
  const paths = [...new Set(sent.map(fileOf))].sort();
  const tree = paths.map((path) => ({
    path: FOLDER + path, mode: '100644', type: 'blob',
    content: toFile(Object.fromEntries(Object.entries(records).filter(([, r]) => fileOf(r) === path))),
  }));
  const made = await send('git/trees', 'POST', { base_tree: head, tree });
  const message = `Planner: ${paths.map((path) => path.split('/')[1]).join(', ')}`;
  const commit = await send('git/commits', 'POST', { message, tree: made.sha, parents: [head] });
  try {
    await send('git/refs/heads/main', 'PATCH', { sha: commit.sha });
  } catch (err) {
    if (err.code === 409 || err.code === 422) return false;
    throw err;
  }
  head = commit.sha;
  for (const path of paths) delete files[FOLDER + path];
  for (const r of sent) {
    const same = records[r.id].u === r.u;
    if (same) dirty.delete(r.id);
    if (same) delete bases[r.id];
    else if (r.type === 'note') bases[r.id] = r;
  }
  persist();
  return true;
}

function refuse() {
  key = '';
  localStorage.removeItem(GITHUB_KEY);
  if (locked()) listener('locked');
  else setStatus(HERE);
}

let running = null;
export function sync() {
  if (!key) return Promise.resolve();
  running ??= exchange().finally(() => (running = null));
  return running;
}

async function exchange() {
  let changed = false;
  try {
    for (let tries = 1; ; tries++) {
      changed = (await pull()) || changed;
      if (await push()) break;
      if (tries === 4) throw new Error('GitHub is busy');
      await new Promise((done) => setTimeout(done, 500 * tries));
    }
    setStatus(dirty.size ? 'Saving…' : 'Saved');
    if (dirty.size) timer = setTimeout(sync, 2000);
  } catch (err) {
    if (err.code === 401) return refuse();
    if (err.code === 403 || err.code === 404) setStatus('Not on GitHub: check the key');
    else setStatus(navigator.onLine ? 'Not synced, will retry' : 'Offline, saved here');
  } finally {
    if (changed) listener('data');
  }
}

// Returns what went wrong, or nothing.
export async function unlock(given) {
  key = given.trim();
  try {
    await latest();
  } catch (err) {
    key = '';
    if (err.code === 401) return 'GitHub does not know this key.';
    if (err.code === 403 || err.code === 404) return `This key cannot open ${REPO}.`;
    return 'Cannot reach GitHub.';
  }
  localStorage.setItem(GITHUB_KEY, key);
  await sync();
  return '';
}

export function lock() {
  for (const name of [KEY, GITHUB_KEY, EVENTS]) localStorage.removeItem(name);
  location.reload();
}

// Before the first save to GitHub, everything here exists only here.
export const unsynced = () => (head ? dirty.size : Object.keys(records).length);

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

// Saved on the device first, then in a private GitHub repo (see config.js).
// With a passcode set, all of it, the GitHub key included, is scrambled on the device (see vault.js).
import { REPO, FOLDER, LOCAL } from './config.js';
import { merge, dayKey, fileOf, toFile, fromFile, joinNotes } from './logic.js';
import { ROUNDS, newSalt, lockKey, seal, unseal } from './vault.js';

const KEY = 'p27';
const GITHUB_KEY = 'p27-key';
const EVENTS = 'p27-events';
const VAULT = 'p27-vault';

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

export const records = {};
const dirty = new Set();
const bases = {}; // each unsaved day note as GitHub last had it, so two devices' words can be joined
let head = null; // the commit on GitHub that `records` already includes
let files = {}; // the version of each file in that commit
let key = '';
export let events = [];
let eventsSha = null;

let vault = read(VAULT, null); // the scrambled copy: salt, rounds, iv, data, and how many changes wait for GitHub
let passkey = null; // made from the passcode, kept only while the planner is open

const HERE = 'Saved on this device';
export let status = HERE;

function fill(saved) {
  Object.assign(records, saved.records);
  for (const id of saved.dirty || []) dirty.add(id);
  Object.assign(bases, saved.bases);
  head = saved.head || null;
  files = saved.files || {};
  key = saved.key || '';
  events = saved.events || [];
  eventsSha = saved.eventsSha || null;
  status = key ? 'Saved' : HERE;
}

// Without a passcode the device keeps everything as it is.
if (!vault) {
  const { sha: plainSha, events: plainEvents } = read(EVENTS, {});
  fill({ ...read(KEY, {}), key: localStorage.getItem(GITHUB_KEY), events: plainEvents, eventsSha: plainSha });
}

let listener = () => {};
export const onChange = (fn) => (listener = fn);

export const connected = () => !!key;
export const hasPasscode = () => !!vault;
// What has to be typed before the planner opens: the passcode, the GitHub key, or a first passcode.
export const needs = () => {
  if (vault && !passkey) return 'passcode';
  if (!LOCAL && !key) return 'key';
  return key && !vault ? 'new' : '';
};
export const locked = () => !!needs();

const everything = () => ({ records, dirty: [...dirty], bases, head, files });

let writing = null;
let again = false;
function persist() {
  if (!vault) {
    if (!key) localStorage.setItem(KEY, JSON.stringify(everything()));
    return Promise.resolve();
  }
  again = true;
  writing ??= write().finally(() => (writing = null));
  return writing;
}

// One write at a time; changes made meanwhile go into the next one.
async function write() {
  while (again) {
    again = false;
    const waiting = unsynced();
    const box = await seal(passkey, JSON.stringify({ ...everything(), key, events, eventsSha }));
    vault = { salt: vault.salt, rounds: vault.rounds, waiting, ...box };
    localStorage.setItem(VAULT, JSON.stringify(vault));
  }
}

// The key made from the passcode stays on this device for half an hour after the planner was last open,
// so a refresh does not ask for the passcode again. It cannot be read out, only used.
const STAY = 30 * 60000;
const door = (mode, act) => new Promise((done) => {
  try {
    const open = indexedDB.open('p27', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('door');
    open.onerror = () => done(null);
    open.onsuccess = () => {
      const db = open.result;
      const asked = act(db.transaction('door', mode).objectStore('door'));
      asked.onsuccess = () => { db.close(); done(asked.result); };
      asked.onerror = () => { db.close(); done(null); };
    };
  } catch {
    done(null);
  }
});
const remember = () => door('readwrite', (s) => s.put({ key: passkey, salt: vault.salt, seen: Date.now() }, 'passkey'));
const unremember = () => door('readwrite', (s) => s.delete('passkey'));

// Called while the planner is open and looked at.
export const stay = () => { if (passkey) remember(); };

// Opens the planner without asking, when it was open a moment ago.
export async function resume() {
  if (!vault || passkey) return;
  try {
    const kept = await door('readonly', (s) => s.get('passkey'));
    if (!kept) return;
    if (kept.salt !== vault.salt || Date.now() - kept.seen > STAY) return void (await unremember());
    fill(JSON.parse(await unseal(kept.key, vault)));
    passkey = kept.key;
  } catch {
    // The passcode is asked for instead.
  }
}

// Opens the planner. Returns what went wrong, or nothing.
export async function enter(passcode) {
  try {
    const made = await lockKey(passcode, vault.salt, vault.rounds);
    fill(JSON.parse(await unseal(made, vault)));
    passkey = made;
    remember();
    return '';
  } catch {
    return 'That passcode is not right.';
  }
}

export async function rightPasscode(passcode) {
  try {
    await unseal(await lockKey(passcode, vault.salt, vault.rounds), vault);
    return true;
  } catch {
    return false;
  }
}

// Sets the first passcode, or a new one.
export async function setPasscode(passcode) {
  const salt = newSalt();
  const made = await lockKey(passcode, salt);
  await writing;
  passkey = made;
  vault = { salt, rounds: ROUNDS };
  await persist();
  remember();
  for (const name of [KEY, GITHUB_KEY, EVENTS]) localStorage.removeItem(name);
}

// Changes on this device that GitHub does not have, readable before the passcode is typed.
export const waiting = () => vault?.waiting || 0;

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
addEventListener('storage', async (e) => {
  if (e.key !== (vault ? VAULT : KEY) && e.key !== VAULT) return;
  // Signed out, or given a passcode, in the other tab.
  if (!e.newValue || (!vault && e.key === VAULT)) return location.reload();
  let other = JSON.parse(e.newValue);
  if (vault) {
    if (!passkey) return void (vault = other);
    if (other.salt !== vault.salt) return location.reload();
    other = JSON.parse(await unseal(passkey, other));
  }
  let changed = false;
  for (const r of Object.values(other.records)) changed = merge(records, r) || changed;
  for (const id of other.dirty) dirty.add(id);
  // The other tab may have saved without something typed here a moment ago.
  if (Object.values(records).some((r) => !(other.records[r.id]?.u >= r.u))) persist();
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
  persist();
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
  let saving = false; // reading worked, and the writing is what failed
  try {
    for (let tries = 1; ; tries++) {
      saving = false;
      changed = (await pull()) || changed;
      saving = true;
      if (await push()) break;
      if (tries === 4) throw new Error('GitHub is busy');
      await new Promise((done) => setTimeout(done, 500 * tries));
    }
    setStatus(dirty.size ? 'Saving…' : 'Saved');
    if (dirty.size) timer = setTimeout(sync, 2000);
  } catch (err) {
    if (err.code === 401) return refuse();
    if (err.code === 403 || err.code === 404) setStatus(saving ? 'Not saving: your GitHub key is read-only' : 'Not saving: your GitHub key cannot open the data');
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
  if (passkey) await persist();
  return '';
}

// Asks for the passcode again, once what was typed last is safely written.
export async function lock() {
  await writing;
  await unremember();
  passkey = null;
  location.reload();
}

// Takes the planner off this device. What is on GitHub stays.
export async function forget() {
  await unremember();
  for (const name of [KEY, GITHUB_KEY, EVENTS, VAULT]) localStorage.removeItem(name);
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

// Takes in a backup file: what is missing here comes back, and for the rest the newest change stays.
export function restore(incoming) {
  let taken = 0;
  for (const r of incoming) {
    if (!merge(records, r)) continue;
    dirty.add(r.id);
    taken++;
  }
  if (!taken) return 0;
  persist();
  if (key) {
    setStatus('Saving…');
    clearTimeout(timer);
    timer = setTimeout(sync, 2000);
  }
  listener('data');
  return taken;
}

export function backup() {
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `planner-2027-backup-${dayKey(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

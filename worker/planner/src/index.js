// The 2027 planner's server: one user, one Durable Object.
import { DurableObject } from 'cloudflare:workers';
import { expand } from './ics.js';

const MAX_TRIES = 10;
const LOCK_MS = 15 * 60 * 1000;
const CACHE_MS = 5 * 60 * 1000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const digest = async (text) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const cors = (env.ALLOWED_ORIGINS || '').split(',').includes(origin)
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-max-age': '86400',
          vary: 'origin',
        }
      : {};
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const stub = env.PLANNER.get(env.PLANNER.idFromName('ritik'));
    const answer = await stub.fetch(request);
    const response = new Response(answer.body, answer);
    for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
    return response;
  },
};

export class Planner extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, data TEXT, u INTEGER, seq INTEGER)',
    );
    this.sql.exec('CREATE TABLE IF NOT EXISTS tries (ip TEXT PRIMARY KEY, n INTEGER, until INTEGER)');
    this.cache = null;
  }

  async fetch(request) {
    const refused = await this.check(request);
    if (refused) {
      // an unread body breaks the connection for the next request
      await request.arrayBuffer();
      return refused;
    }

    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/sync' && request.method === 'POST') return this.sync(request);
    if (pathname === '/events' && request.method === 'GET') return this.events(searchParams);
    return json({ error: 'not found' }, 404);
  }

  async check(request) {
    if (!this.env.PASSCODE) return json({ error: 'no passcode set' }, 503);
    const ip = request.headers.get('cf-connecting-ip') || 'local';
    this.sql.exec('DELETE FROM tries WHERE until < ?', Date.now());
    const [seen] = this.sql.exec('SELECT n FROM tries WHERE ip = ?', ip).toArray();
    if (seen?.n >= MAX_TRIES) return json({ error: 'too many tries' }, 429);

    const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
    const [a, b] = await Promise.all([digest(given), digest(this.env.PASSCODE)]);
    if (crypto.subtle.timingSafeEqual(a, b)) {
      this.sql.exec('DELETE FROM tries WHERE ip = ?', ip);
      return null;
    }
    this.sql.exec(
      'INSERT OR REPLACE INTO tries (ip, n, until) VALUES (?, ?, ?)',
      ip, (seen?.n || 0) + 1, Date.now() + LOCK_MS,
    );
    return json({ error: 'wrong passcode' }, 401);
  }

  async sync(request) {
    const text = await request.text();
    if (text.length > 2_000_000) return json({ error: 'too big' }, 413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad json' }, 400);
    }
    const since = Number(body.since) || 0;
    let seq = this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS s FROM records').one().s;

    // Records we hold that are newer than what was sent go back to the sender.
    const stale = [];
    for (const r of Array.isArray(body.changes) ? body.changes : []) {
      if (typeof r?.id !== 'string' || !Number.isFinite(r.u)) continue;
      const [held] = this.sql.exec('SELECT data, u FROM records WHERE id = ?', r.id).toArray();
      if (held && held.u >= r.u) {
        stale.push(JSON.parse(held.data));
        continue;
      }
      this.sql.exec(
        'INSERT OR REPLACE INTO records (id, data, u, seq) VALUES (?, ?, ?, ?)',
        r.id, JSON.stringify(r), r.u, ++seq,
      );
    }

    const fresh = this.sql
      .exec('SELECT data FROM records WHERE seq > ?', since)
      .toArray()
      .map((row) => JSON.parse(row.data));
    return json({ records: [...fresh, ...stale], seq });
  }

  async events(params) {
    if (!this.env.ICAL_URL) return json({ configured: false, events: [] });
    const from = new Date(params.get('from'));
    const to = new Date(params.get('to'));
    if (!(from < to) || to - from > 500 * 86400000) return json({ error: 'bad range' }, 400);

    try {
      if (!this.cache || Date.now() - this.cache.at > CACHE_MS) {
        const res = await fetch(this.env.ICAL_URL);
        if (!res.ok) throw new Error(`calendar answered ${res.status}`);
        this.cache = { at: Date.now(), text: await res.text() };
      }
      return json({ configured: true, events: expand(this.cache.text, from, to) });
    } catch (err) {
      console.error(err.message);
      return json({ error: 'calendar unavailable' }, 502);
    }
  }
}

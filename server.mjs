import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const days = ['2026-12-14', '2026-12-15', '2026-12-17', '2026-12-18'];
const starts = ['10:00', '10:30', '11:00', '11:30', '13:00', '13:30'];
const slots = days.flatMap(day => starts.map(start => day + 'T' + start));
const allowed = new Set(slots);
const dbPath = resolve(process.env.BOOKING_DB || 'data/bookings.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS booking (
    slot TEXT PRIMARY KEY,
    name_key TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL UNIQUE
  ) STRICT;
`);
const booked = db.prepare('SELECT slot FROM booking');
const reserve = db.prepare('INSERT OR IGNORE INTO booking VALUES (?, ?, ?)');
const cancel = db.prepare('DELETE FROM booking WHERE slot = ? AND token_hash = ?');
const nameExists = db.prepare('SELECT 1 FROM booking WHERE name_key = ?');
const slotExists = db.prepare('SELECT 1 FROM booking WHERE slot = ?');
const hash = value => createHash('sha256').update(value).digest('hex');
const assets = new Map([
  ['/', ['text/html; charset=utf-8', 'index.html']],
  ['/app.js', ['text/javascript; charset=utf-8', 'app.js']],
  ['/style.css', ['text/css; charset=utf-8', 'style.css']],
].map(([url, [type, file]]) => [url, [type, readFileSync(new URL('./public/' + file, import.meta.url))]]));

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req) {
  let content = '';
  for await (const chunk of req.setEncoding('utf8')) {
    content += chunk;
    if (content.length > 4096) return null;
  }
  try { return JSON.parse(content); } catch { return null; }
}

export const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && assets.has(path)) {
      const [type, bytes] = assets.get(path);
      res.writeHead(200, { 'Content-Type': type });
      res.end(bytes);
      return;
    }
    if (req.method === 'GET' && path === '/api/slots') {
      return json(res, 200, { slots, booked: booked.all().map(row => row.slot) });
    }
    if (req.method !== 'POST' || !['/api/book', '/api/cancel'].includes(path)) {
      return json(res, 404, { error: 'not_found' });
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
      return json(res, 415, { error: 'invalid_request' });
    }
    const data = await body(req);
    if (!allowed.has(data?.slot)) return json(res, 400, { error: 'invalid_slot' });
    if (path === '/api/cancel') {
      if (typeof data.token !== 'string' || !/^[a-f0-9]{64}$/.test(data.token)) {
        return json(res, 400, { error: 'invalid_request' });
      }
      const { changes } = cancel.run(data.slot, hash(data.token));
      return changes || !slotExists.get(data.slot)
        ? json(res, 200, { ok: true })
        : json(res, 403, { error: 'invalid_token' });
    }
    const name = typeof data.name === 'string' ? data.name.normalize('NFKC').trim() : '';
    if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
      return json(res, 400, { error: 'invalid_name' });
    }
    const nameKey = name.replace(/\s+/g, '').toLowerCase();
    const token = randomBytes(32).toString('hex');
    if (!reserve.run(data.slot, nameKey, hash(token)).changes) {
      return json(res, 409, { error: nameExists.get(nameKey) ? 'name_taken' : 'slot_taken' });
    }
    return json(res, 201, { slot: data.slot, token });
  } catch (error) {
    console.error(error);
    return json(res, 500, { error: 'server' });
  }
}).listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log('Booking server listening on port ' + (process.env.PORT || 3000));
});

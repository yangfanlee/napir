import { addDisplayName, allowed, columns, insertBooking, listBookings, schema, slots } from './schedule.mjs';

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
const json = (status, data) => Response.json(data, { status, headers });
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const hash = async text => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

async function ensureDisplayName(db) {
  const hasColumn = async () => (await db.prepare(columns).all()).results.some(column => column.name === 'display_name');
  if (await hasColumn()) return;
  try { await db.prepare(addDisplayName).run(); }
  catch (error) { if (!(await hasColumn())) throw error; }
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const isList = request.method === 'GET' && path === '/api/slots';
    const isWrite = request.method === 'POST' && ['/api/book', '/api/cancel'].includes(path);
    if (!isList && !isWrite) return json(404, { error: 'not_found' });
    const db = env.BOOKINGS;
    try {
      await db.prepare(schema).run();
      await ensureDisplayName(db);
      if (isList) {
        const { results } = await db.prepare(listBookings).all();
        return json(200, { slots, booked: results.map(row => row.slot), bookings: results });
      }
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) {
        return json(415, { error: 'invalid_request' });
      }
      const body = await request.text();
      let data;
      try { if (body.length <= 4096) data = JSON.parse(body); } catch {}
      if (!allowed.has(data?.slot)) return json(400, { error: 'invalid_slot' });
      if (path === '/api/cancel') {
        if (typeof data.token !== 'string' || !/^[a-f0-9]{64}$/.test(data.token)) {
          return json(400, { error: 'invalid_request' });
        }
        const result = await db.prepare('DELETE FROM booking WHERE slot = ? AND token_hash = ?')
          .bind(data.slot, await hash(data.token)).run();
        const stillBooked = !result.meta.changes && await db.prepare('SELECT 1 FROM booking WHERE slot = ?').bind(data.slot).first();
        return stillBooked ? json(403, { error: 'invalid_token' }) : json(200, { ok: true });
      }
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
        return json(400, { error: 'invalid_name' });
      }
      const nameKey = name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
      const token = hex(crypto.getRandomValues(new Uint8Array(32)));
      const result = await db.prepare(insertBooking)
        .bind(data.slot, nameKey, await hash(token), name).run();
      if (!result.meta.changes) {
        const existing = await db.prepare('SELECT 1 FROM booking WHERE name_key = ?').bind(nameKey).first();
        return json(409, { error: existing ? 'name_taken' : 'slot_taken' });
      }
      return json(201, { slot: data.slot, token });
    } catch (error) {
      console.error(error);
      return json(500, { error: 'server' });
    }
  },
};

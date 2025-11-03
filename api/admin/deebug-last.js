import { store } from '../_store.js';

const ok  = (res, data) => res.status(200).json({ ok: true, ...data });
const bad = (res, code, msg) => res.status(code).json({ ok: false, error: msg });

export default async function handler(req, res) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (!key || key !== process.env.ADMIN_SECRET) return bad(res, 401, 'unauthorized');

  const data = await store.get('debug:last') || null;
  if (!data) return ok(res, { last: null, note: 'No hay aún' });
  return ok(res, { last: data });
}

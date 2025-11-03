import { store } from '../_store.js';

const STORE_KEY = () => `promos:${process.env.TN_STORE_ID || 'default'}`;
const ok  = (res, data) => res.status(200).json({ ok: true, ...data });
const bad = (res, code, msg) => res.status(code).json({ ok: false, error: msg });

const requireAdmin = (req, res) => {
  const k = req.headers['x-admin-key'] || req.query.key;
  if (!k || k !== process.env.ADMIN_SECRET) { bad(res, 401, 'unauthorized'); return false; }
  return true;
};

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;

  if (req.method === 'GET') {
    try {
      const list = await store.get(STORE_KEY()) || [];
      return ok(res, { promos: list });
    } catch (e) {
      return bad(res, 500, 'store get failed: ' + (e?.message || 'unknown'));
    }
  }

  if (req.method === 'POST') {
    const body = req.body ?? await new Promise(resolve => {
      let data=''; req.on('data',c=>data+=c); req.on('end',()=>{ try { resolve(JSON.parse(data||'{}')) } catch { resolve({}) } });
    });

    const op = body.op || 'create';
    let list = [];
    try { list = await store.get(STORE_KEY()); } catch { list = []; }
    if (!Array.isArray(list)) list = [];

    try {
      if (op === 'create') {
        const id = crypto.randomUUID();
        const promo = {
          id,
          name: body.name || `Promo ${id.slice(0,8)}`,
          active: !!body.active,
          priority: Number(body.priority || 0),
          percent: Number(body.percent || 50),
          minQty: Number(body.minQty || 2),
          applyPerPair: !!body.applyPerPair,
          target: body.target || { type: 'products', values: [] },
          display_text: body.display_text || { 'es-ar': 'Promo 2×: el más barato -50%' },
          promotion_id: body.promotion_id || ''
        };
        list.push(promo);
        await store.set(STORE_KEY(), list);
        return ok(res, { promo });
      }

      if (op === 'update') {
        const id = String(body.id || '');
        const idx = list.findIndex(p => p.id === id);
        if (idx === -1) return bad(res, 404, 'promo not found');
        list[idx] = { ...list[idx], ...body, id, target: body.target || list[idx].target };
        await store.set(STORE_KEY(), list);
        return ok(res, { promo: list[idx] });
      }

      if (op === 'delete') {
        const id = String(body.id || '');
        const next = list.filter(p => p.id !== id);
        await store.set(STORE_KEY(), next);
        return ok(res, { deleted: id });
      }

      return bad(res, 400, 'invalid op');
    } catch (e) {
      return bad(res, 500, 'store set failed: ' + (e?.message || 'unknown'));
    }
  }

  return bad(res, 405, 'method not allowed');
}

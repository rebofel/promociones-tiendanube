import { store } from '../_store.js';

const API = (id) => `https://api.tiendanube.com/2025-03/${id}`;

function hAuth() {
  const token = String(process.env.TN_ACCESS_TOKEN || '').trim();
  const ua    = String(process.env.USER_AGENT || 'Xinu Promo Admin').trim();
  return { 'Content-Type': 'application/json', 'Authentication': `bearer ${token}`, 'User-Agent': ua };
}
function hAuthz() {
  const token = String(process.env.TN_ACCESS_TOKEN || '').trim();
  const ua    = String(process.env.USER_AGENT || 'Xinu Promo Admin').trim();
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'User-Agent': ua };
}

const ok  = (res, data) => res.status(200).json({ ok: true, ...data });
const bad = (res, code, msg) => res.status(code).json({ ok: false, error: msg });

export default async function handler(req, res) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (!key || key !== process.env.ADMIN_SECRET) return bad(res, 401, 'unauthorized');

  const per = 200;
  let page = 1;
  const brandNames = new Map();       // lower -> display
  const brandMap   = new Map();       // lower -> Set(product_id)
  const catMap     = new Map();       // cat_id -> Set(product_id)

  while (true) {
    let r = await fetch(`${API(process.env.TN_STORE_ID)}/products?page=${page}&per_page=${per}`, { headers: hAuth() });
    if (r.status === 401) r = await fetch(`${API(process.env.TN_STORE_ID)}/products?page=${page}&per_page=${per}`, { headers: hAuthz() });

    const text = await r.text();
    if (!r.ok) return bad(res, r.status, text || 'tiendanube error');

    let arr = [];
    try { arr = JSON.parse(text); } catch { arr = []; }

    for (const p of arr) {
      const pid = String(p.id);
      // brand
      const b = (p.brand || '').trim();
      if (b) {
        const lower = b.toLowerCase();
        if (!brandNames.has(lower)) brandNames.set(lower, b);
        if (!brandMap.has(lower)) brandMap.set(lower, new Set());
        brandMap.get(lower).add(pid);
      }
      // categories
      if (Array.isArray(p.categories)) {
        for (const c of p.categories) {
          const cid = String(c?.id ?? '');
          if (!cid) continue;
          if (!catMap.has(cid)) catMap.set(cid, new Set());
          catMap.get(cid).add(pid);
        }
      }
    }

    if (arr.length < per) break;
    page++;
    if (page > 200) break; // safety
  }

  const brandIdx = {
    names: Object.fromEntries(Array.from(brandNames.entries())),
    map:   Object.fromEntries(Array.from(brandMap.entries()).map(([k, v]) => [k, Array.from(v)]))
  };
  const catIdx = {
    map: Object.fromEntries(Array.from(catMap.entries()).map(([k, v]) => [k, Array.from(v)]))
  };

  await store.set('idx:brand', brandIdx);
  await store.set('idx:cat',   catIdx);

  return ok(res, {
    products_indexed: Array.from(new Set([].concat(...Object.values(catIdx.map)))).length,
    brands: Object.keys(brandIdx.names).length,
    categories: Object.keys(catIdx.map).length
  });
}

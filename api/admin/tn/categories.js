// Lista categorías (una pasada, hasta 1000 en páginas de 200).
const API = (storeId) => `https://api.tiendanube.com/2025-03/${storeId}`;

function headersAuth() {
  const token = String(process.env.TN_ACCESS_TOKEN || '').trim();
  const ua    = String(process.env.USER_AGENT || 'Xinu Promo Admin').trim();
  return { 'Content-Type': 'application/json', 'Authentication': `bearer ${token}`, 'User-Agent': ua };
}
function headersAuthz() {
  const token = String(process.env.TN_ACCESS_TOKEN || '').trim();
  const ua    = String(process.env.USER_AGENT || 'Xinu Promo Admin').trim();
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'User-Agent': ua };
}
const bad = (res, code, msg) => res.status(code).json({ ok: false, error: msg });
const ok  = (res, data) => res.status(200).json({ ok: true, ...data });

export default async function handler(req, res) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (!key || key !== process.env.ADMIN_SECRET) return bad(res, 401, 'unauthorized');

  const per = 200;
  let page = 1;
  let out = [];

  while (page <= 5) { // hasta 1000 por seguridad
    let r = await fetch(`${API(process.env.TN_STORE_ID)}/categories?page=${page}&per_page=${per}`, { headers: headersAuth() });
    if (r.status === 401) r = await fetch(`${API(process.env.TN_STORE_ID)}/categories?page=${page}&per_page=${per}`, { headers: headersAuthz() });
    const text = await r.text();
    if (!r.ok) return bad(res, r.status, text || 'tiendanube error');
    let arr = [];
    try { arr = JSON.parse(text); } catch { arr = []; }
    out = out.concat(arr.map(c => ({
      id: c.id,
      name: (c.name?.es || c.name?.en || c.name?.['pt-br'] || '').trim(),
      parent: c.parent ?? null
    })));
    if (arr.length < per) break;
    page++;
  }

  return ok(res, { items: out });
}

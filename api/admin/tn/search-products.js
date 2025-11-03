const API = (storeId) => `https://api.tiendanube.com/2025-03/${storeId}`;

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

const bad = (res, code, msg) => res.status(code).json({ ok: false, error: msg });
const ok  = (res, data) => res.status(200).json({ ok: true, ...data });

export default async function handler(req, res) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (!key || key !== process.env.ADMIN_SECRET) return bad(res, 401, 'unauthorized');

  const per   = Math.max(1, Math.min(50, parseInt(req.query.per_page || '20', 10)));
  const q     = String(req.query.q || '').trim().toLowerCase();
  const page  = Math.max(1, parseInt(req.query.page || '1', 10));
  const cursorStart = Math.max(1, parseInt(req.query.cursor || String(page), 10));

  // Sin query -> paginado simple
  if (!q) {
    let r = await fetch(`${API(process.env.TN_STORE_ID)}/products?page=${page}&per_page=${per}`, { headers: hAuth() });
    if (r.status === 401) r = await fetch(`${API(process.env.TN_STORE_ID)}/products?page=${page}&per_page=${per}`, { headers: hAuthz() });
    const text = await r.text();
    if (!r.ok) return bad(res, r.status, text || 'tiendanube error');
    let arr = [];
    try { arr = JSON.parse(text); } catch { arr = []; }
    const items = arr.map(p => ({
      id: p.id,
      name: (p.name?.es || p.name?.en || p.name?.['pt-br'] || '').trim(),
      brand: (p.brand || '').trim(),
      price: String(p?.variants?.[0]?.price || '')
    }));
    const hasMore = arr.length === per;
    return ok(res, { items, page, per_page: per, hasMore });
  }

  // Con query -> escaneo con cursor
  const gathered = [];
  let cur = cursorStart;
  while (gathered.length < per) {
    let r = await fetch(`${API(process.env.TN_STORE_ID)}/products?page=${cur}&per_page=200`, { headers: hAuth() });
    if (r.status === 401) r = await fetch(`${API(process.env.TN_STORE_ID)}/products?page=${cur}&per_page=200`, { headers: hAuthz() });
    const text = await r.text();
    if (!r.ok) return bad(res, r.status, text || 'tiendanube error');
    let arr = [];
    try { arr = JSON.parse(text); } catch { arr = []; }

    for (const p of arr) {
      const name = (p.name?.es || p.name?.en || p.name?.['pt-br'] || '').trim();
      if (name.toLowerCase().includes(q)) {
        gathered.push({
          id: p.id,
          name,
          brand: (p.brand || '').trim(),
          price: String(p?.variants?.[0]?.price || '')
        });
        if (gathered.length >= per) break;
      }
    }

    if (arr.length < 200) break; // fin
    cur++;
    if (cur > 500) break; // safety
  }

  const nextCursor = (gathered.length >= per) ? cur : null;
  const prevCursor = (cursorStart > 1) ? Math.max(1, cursorStart - 5) : null;

  return ok(res, {
    items: gathered.slice(0, per),
    cursor: cursorStart,
    next_cursor: nextCursor,
    prev_cursor: prevCursor
  });
}

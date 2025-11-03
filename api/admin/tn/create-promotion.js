const API = (storeId) => `https://api.tiendanube.com/2025-03/${storeId}`;

function headersAuth() {
  const token = String(process.env.TN_ACCESS_TOKEN || '').trim();
  const ua    = String(process.env.USER_AGENT || 'Xinu Promo Admin').trim();
  return {
    'Content-Type': 'application/json',
    'Authentication': `bearer ${token}`,
    'User-Agent': ua
  };
}
function headersAuthz() {
  const token = String(process.env.TN_ACCESS_TOKEN || '').trim();
  const ua    = String(process.env.USER_AGENT || 'Xinu Promo Admin').trim();
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
    'User-Agent': ua
  };
}

const bad = (res, code, msg) => res.status(code).json({ ok: false, error: msg });

export default async function handler(req, res) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (!key || key !== process.env.ADMIN_SECRET) return bad(res, 401, 'unauthorized');
  if (req.method !== 'POST') return bad(res, 405, 'method not allowed');

  const body = req.body ?? await new Promise(resolve => {
    let data=''; req.on('data',c=>data+=c); req.on('end',()=>{ try{resolve(JSON.parse(data||'{}'))}catch{resolve({})} });
  });

  const name = body.name || 'Promo 2× -X%';
  const description = body.description || 'Descuento automático por línea';
  const active = body.active !== false;

  // 1) primer intento con Authentication
  let r = await fetch(`${API(process.env.TN_STORE_ID)}/promotions`, {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({
      name,
      allocation_type: 'line_item',
      description,
      active
    })
  });

  // 2) si 401, probamos con Authorization
  if (r.status === 401) {
    r = await fetch(`${API(process.env.TN_STORE_ID)}/promotions`, {
      method: 'POST',
      headers: headersAuthz(),
      body: JSON.stringify({
        name,
        allocation_type: 'line_item',
        description,
        active
      })
    });
  }

  const text = await r.text();
  if (!r.ok) return bad(res, r.status, text || 'tiendanube error');

  let j = {};
  try { j = JSON.parse(text); } catch { j = { data: { raw: text } }; }
  return res.status(200).json({ ok: true, data: j.data || j, note: 'Use data.id como promotion_id' });
}

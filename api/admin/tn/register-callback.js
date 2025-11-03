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

export default async function handler(req, res) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (!key || key !== process.env.ADMIN_SECRET) return bad(res, 401, 'unauthorized');
  if (req.method !== 'POST') return bad(res, 405, 'method not allowed');

  const host  = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const proto = String(req.headers['x-forwarded-proto'] || 'https');
  const url   = `${proto}://${host}/api/discount-callback`;

  let r = await fetch(`${API(process.env.TN_STORE_ID)}/discounts/callbacks`, {
    method: 'PUT',
    headers: headersAuth(),
    body: JSON.stringify({ url })
  });
  if (r.status === 401) {
    r = await fetch(`${API(process.env.TN_STORE_ID)}/discounts/callbacks`, {
      method: 'PUT',
      headers: headersAuthz(),
      body: JSON.stringify({ url })
    });
  }

  const text = await r.text();
  if (r.status !== 204) return bad(res, r.status, text || 'tiendanube error');
  return res.status(200).json({ ok: true, url });
}

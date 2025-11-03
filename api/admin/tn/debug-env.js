const ok  = (res, data) => res.status(200).json({ ok: true, ...data });
const bad = (res, code, msg) => res.status(code).json({ ok: false, error: msg });

export default async function handler(req, res) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (!key || key !== process.env.ADMIN_SECRET) return bad(res, 401, 'unauthorized');

  const tn = String(process.env.TN_ACCESS_TOKEN || '');
  const ua = String(process.env.USER_AGENT || '');
  const sid = String(process.env.TN_STORE_ID || '');

  const head = tn.slice(0,6);
  const tail = tn.slice(-4);
  const len  = tn.length;

  ok(res, {
    store_id: sid,
    user_agent: ua,
    token_present: !!tn,
    token_len: len,
    token_preview: `${head}...${tail}`
  });
}

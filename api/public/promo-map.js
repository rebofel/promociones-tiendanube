// api/public/promo-map.js
import { store } from '../_store.js';

const STORE_KEY = () => `promos:${process.env.TN_STORE_ID || 'default'}`;

function normalizePromos(raw) {
  if (!Array.isArray(raw)) return [];
  // Solo activas y con promotion_id; orden por prioridad asc
  return raw
    .filter(p => p?.active && p?.promotion_id)
    .sort((a, b) => (a.priority || 0) - (b.priority || 0));
}

function setMergeToArraySet(dst, src) {
  for (const id of src) dst.add(String(id));
}

export default async function handler(req, res) {
  try {
    // Promos actuales
    let promos = await store.get(STORE_KEY());
    promos = normalizePromos(promos);

    // Índices
    const brandIdx = (await store.get('idx:brand')) || { names: {}, map: {} };
    const catIdx   = (await store.get('idx:cat'))   || { map: {} };

    // Para cada promo, expandimos a product_ids
    const expanded = [];
    for (const p of promos) {
      const minQty   = Number(p.minQty || 2);
      const percent  = Math.max(1, Math.min(100, Number(p.percent || 50)));
      const twoForOne = (minQty === 2 && percent === 100);

      let products = new Set();

      const t = p.target?.type;
      const v = p.target?.values;

      if (t === 'products') {
        (v || []).forEach(id => products.add(String(id)));
      } else if (t === 'categories') {
        for (const cat of (v || [])) {
          const arr = catIdx?.map?.[String(cat)] || [];
          setMergeToArraySet(products, arr);
        }
      } else if (t === 'brand') {
        const key = String(v || '').toLowerCase().trim();
        const arr = brandIdx?.map?.[key] || [];
        setMergeToArraySet(products, arr);
      }

      if (products.size === 0) continue;

      expanded.push({
        id: p.id,
        priority: Number(p.priority || 0),
        minQty,
        percent,
        twoForOne,
        product_ids: Array.from(products),
      });
    }

    // Para cada product_id elegir la "mejor" promo para badge:
    // preferimos 2x1 > mayor % > menor prioridad
    const best = new Map(); // product_id -> { kind, percent, text }

    function chooseBetter(a, b) {
      // a y b tienen: {twoForOne, percent, priority}
      if (a.twoForOne && !b.twoForOne) return a;
      if (!a.twoForOne && b.twoForOne) return b;
      if (a.percent !== b.percent) return (a.percent > b.percent) ? a : b;
      return (a.priority <= b.priority) ? a : b;
    }

    for (const e of expanded) {
      for (const pid of e.product_ids) {
        const curr = best.get(pid);
        const cand = {
          twoForOne: e.twoForOne,
          percent: e.percent,
          priority: e.priority,
        };
        const picked = curr ? chooseBetter(curr, cand) : cand;
        best.set(pid, picked);
      }
    }

    const items = Array.from(best.entries()).map(([product_id, v]) => {
      const kind = v.twoForOne ? '2x1' : 'second_percent';
      const text = v.twoForOne
        ? '2×1'
        : `${v.percent}% OFF 2ª unidad`;
      return { product_id, kind, percent: v.percent, badge_text: text };
    });

    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    return res.status(200).json({
      ok: true,
      updated_at: new Date().toISOString(),
      items
    });
  } catch (e) {
    console.error('[promo-map] error', e);
    return res.status(200).json({ ok: true, items: [] });
  }
}

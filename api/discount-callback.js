// api/discount-callback.js
import { store } from './_store.js';

/**
 * Este callback aplica promos tipo “2x: el más barato -X%”
 * Soporta ámbitos: products (IDs), categories (IDs), brand (nombre).
 * Usa índices persistidos en Redis (creados por /api/admin/reindex) para
 * resolver marca/categorías aunque el payload no las traiga.
 *
 * FIX idempotente: por cada promo primero enviamos remove_discount
 * y luego (si corresponde) create_or_update_discount. Así evitamos
 * stacking de líneas de descuento cuando hay callbacks concurrentes.
 */

const STORE_KEY = () => `promos:${process.env.TN_STORE_ID || 'default'}`;
const DEBUG = process.env.DEBUG === '1';

const toMoney = (n) =>
  (Math.round((Number(n) + Number.EPSILON) * 100) / 100).toFixed(2);

// -------------------- Índices --------------------
async function loadIndices() {
  const brandIdx = (await store.get('idx:brand')) || { names: {}, map: {} };
  const catIdx = (await store.get('idx:cat')) || { map: {} };
  return { brandIdx, catIdx };
}

// -------------------- Elegibilidad --------------------
function eligibleByProducts(p, values) {
  const set = new Set((values || []).map(String));
  return set.has(String(p.product_id));
}

function eligibleByBrand(p, brandValue, brandIdx) {
  const want = String(brandValue || '').toLowerCase().trim();
  if (!want) return false;

  // 1) Si el payload trae brand, comparo directo
  const payloadBrand = (p.brand || p.Brand || '').toString().toLowerCase().trim();
  if (payloadBrand && payloadBrand === want) return true;

  // 2) Fallback índice: ¿está el product_id en la marca?
  const ids = brandIdx?.map?.[want] || [];
  return ids.includes(String(p.product_id));
}

function eligibleByCategories(p, catValues, catIdx) {
  const values = new Set((catValues || []).map(String));

  // 1) Si el payload trae categories
  if (Array.isArray(p.categories)) {
    for (const c of p.categories) {
      if (!c) continue;
      if (values.has(String(c.id))) return true;
      if (c.parent != null && values.has(String(c.parent))) return true;
      if (Array.isArray(c.subcategories)) {
        for (const sub of c.subcategories) {
          if (values.has(String(sub))) return true;
        }
      }
    }
  }

  // 2) Fallback índice
  for (const vid of values) {
    const ids = catIdx?.map?.[vid] || [];
    if (ids.includes(String(p.product_id))) return true;
  }
  return false;
}

// -------------------- Handler --------------------
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true, info: 'Discount callback alive' });
  }

  // 1) Cargar promos activas desde Redis
  let promos = await store.get(STORE_KEY());
  if (!Array.isArray(promos)) promos = [];
  promos = promos
    .filter((p) => p.active && p.promotion_id)
    .sort((a, b) => (a.priority || 0) - (b.priority || 0));

  if (promos.length === 0) return res.status(204).end();

  // 2) Parsear payload
  const payload =
    req.body ??
    (await new Promise((resolve) => {
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        try {
          resolve(JSON.parse(data || '{}'));
        } catch {
          resolve({});
        }
      });
    }));

  const currency = payload?.currency || 'ARS';
  const products = Array.isArray(payload?.products) ? payload.products : [];

  // 3) Expandir unidades (para poder “tomar” las más baratas)
  const units = []; // { lineItemId, unitPrice, raw }
  for (const p of products) {
    const qty = Number(p.quantity || 0);
    const unitPrice = Number(p.price || 0);
    const lineItemId = String(p.id); // es el ID de line_item
    for (let i = 0; i < qty; i++) units.push({ lineItemId, unitPrice, raw: p });
  }

  // Evitar descontar más unidades de las disponibles en cada línea
  const consumedByLine = new Map();

  // 4) Índices (marca/categoría)
  const { brandIdx, catIdx } = await loadIndices();

  const commands = [];
  const debugMatch = {};

  // 5) Procesar promo a promo
  for (const promo of promos) {
    // Recolectar elegibles
    const eligibles = [];
    for (const u of units) {
      const totalUnitsInLine = units.filter((x) => x.lineItemId === u.lineItemId).length;
      const consumed = consumedByLine.get(u.lineItemId) || 0;
      if (consumed >= totalUnitsInLine) continue;

      let ok = false;
      const t = promo.target?.type;
      if (t === 'products') {
        ok = eligibleByProducts(u.raw, promo.target?.values);
      } else if (t === 'brand') {
        ok = eligibleByBrand(u.raw, promo.target?.values || '', brandIdx);
      } else if (t === 'categories') {
        ok = eligibleByCategories(u.raw, promo.target?.values, catIdx);
      }
      if (ok) eligibles.push(u);
    }

    debugMatch[promo.id || promo.name || 'promo'] = eligibles.map((x) =>
      String(x.raw.product_id)
    );

    const minQty = Math.max(2, Number(promo.minQty || 2));
    const perPair = !!promo.applyPerPair;
    const percent = Math.max(1, Math.min(100, Number(promo.percent || 50))) / 100;

    // Patrón idempotente: SIEMPRE limpiamos la promo primero
    commands.push({
      command: 'remove_discount',
      specs: { scope: 'cart', promotion_ids: [promo.promotion_id] },
    });

    if (eligibles.length < minQty) {
      // No recreamos nada si no llega al mínimo
      continue;
    }

    // ¿Cuántas unidades se descuentan?
    const discUnits = perPair ? Math.floor(eligibles.length / minQty) : 1;

    // Elegir “discUnits” más baratas
    eligibles.sort((a, b) => a.unitPrice - b.unitPrice);
    const cheapest = eligibles.slice(0, discUnits);

    // Acumular por línea
    const lineMap = new Map(); // lineItemId -> amount total
    for (const u of cheapest) {
      lineMap.set(u.lineItemId, (lineMap.get(u.lineItemId) || 0) + u.unitPrice * percent);
      consumedByLine.set(u.lineItemId, (consumedByLine.get(u.lineItemId) || 0) + 1);
    }

    const line_items = Array.from(lineMap.entries()).map(([lineItemId, amount]) => ({
      line_item: String(lineItemId),
      discount_specs: { type: 'fixed', amount: toMoney(amount) },
    }));

    if (line_items.length === 0) {
      // No recreamos la promo (ya la limpiamos más arriba)
      continue;
    }

    const display_text =
      promo.display_text ||
      {
        'es-ar': `Promo 2x: el más barato -${Math.round(percent * 100)}%`,
        en: `Buy 2: cheapest -${Math.round(percent * 100)}%`,
        'pt-br': `Leve 2: o mais barato -${Math.round(percent * 100)}%`,
      };

    // Recrear la promo con las líneas calculadas
    commands.push({
      command: 'create_or_update_discount',
      specs: {
        promotion_id: promo.promotion_id,
        currency,
        display_text,
        line_items,
      },
    });
  }

  // 6) Debug opcional
  if (DEBUG) {
    try {
      await store.set(
        'debug:last',
        {
          at: new Date().toISOString(),
          products: products.map((p) => ({
            id: p.id,
            product_id: p.product_id,
            price: p.price,
            brand: p.brand,
            cats: p.categories?.map((c) => c.id),
            qty: p.quantity,
          })),
          matched_by_promo: debugMatch,
          commands,
        },
        { ex: 60 * 15 } // 15 minutos
      );
    } catch (e) {
      console.error('[DEBUG persist] error', e?.message);
    }
  }

  // 7) Responder
  if (commands.length === 0) return res.status(204).end();
  return res.status(200).json({ commands });
}

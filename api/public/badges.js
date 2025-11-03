// public/badges.js
(function(){
  const ENDPOINT = '/api/public/promo-map';
  const BADGE_CLASS = 'xinu-badge';
  const DATA_KEYS = ['xinu-product-id', 'product-id', 'id', 'product']; // robustez

  // Helpers
  const once = (el, sel) => el.querySelector(sel);
  const all  = (el, sel) => Array.from(el.querySelectorAll(sel));

  function getProductIdFrom(el) {
    // Busca data-* en el propio elemento o ancestros cercanos
    for (const key of DATA_KEYS) {
      const v = el.dataset?.[key];
      if (v) return String(v);
    }
    // Probar en ancestros
    let n = el;
    for (let i = 0; i < 4 && n; i++) {
      for (const key of DATA_KEYS) {
        const v = n.dataset?.[key];
        if (v) return String(v);
      }
      n = n.parentElement;
    }
    return null;
  }

  function ensureWrapperPosition(el) {
    const cs = getComputedStyle(el);
    if (cs.position === 'static' || !cs.position) {
      el.style.position = 'relative';
    }
  }

  function makeBadge(text, kind, pdp) {
    const b = document.createElement('span');
    b.className = BADGE_CLASS + ' ' + (kind === '2x1' ? 'xinu-badge--2x1' : 'xinu-badge--second') + (pdp ? ' xinu-badge--pdp' : '');
    b.textContent = text;
    return b;
  }

  function paintCard(cardEl, info) {
    if (!cardEl || !info) return;
    // Evitar duplicados
    const existing = once(cardEl, '.' + BADGE_CLASS);
    if (existing) existing.remove();

    ensureWrapperPosition(cardEl);
    cardEl.appendChild(makeBadge(info.badge_text, info.kind, false));
  }

  function paintPDP(hostEl, info) {
    if (!hostEl || !info) return;
    const badgeHost =
      once(hostEl, '.xinu-badge-pdp-host') ||
      (function(){
        // Insertar arriba del título si existe, si no arriba del contenedor
        const title = document.querySelector('[itemprop="name"], .product-title, h1');
        const cont  = hostEl;
        const anchor = title || cont;
        const div = document.createElement('div');
        div.className = 'xinu-badge-pdp-host';
        anchor.parentElement.insertBefore(div, anchor);
        return div;
      })();

    const existing = once(badgeHost, '.' + BADGE_CLASS);
    if (existing) existing.remove();
    badgeHost.appendChild(makeBadge(info.badge_text, info.kind, true));
  }

  function indexByProduct(items) {
    const m = new Map();
    for (const it of items) m.set(String(it.product_id), it);
    return m;
  }

  function scanAndPaint(map) {
    // Product cards: probamos selectores típicos
    const cardCandidates = document.querySelectorAll(
      [
        '[data-xinu-product-id]',
        '[data-product-id]',
        '.product-item',
        '.product-card',
        'article[class*="product"]'
      ].join(',')
    );

    cardCandidates.forEach(el => {
      const pid = getProductIdFrom(el);
      if (!pid) return;
      const info = map.get(pid);
      if (info) paintCard(el, info);
    });

    // PDP (product page)
    const pdpHost =
      document.querySelector('[data-xinu-product-id]') ||
      document.querySelector('[data-product-id]') ||
      document.querySelector('body');

    const pidPDP = getProductIdFrom(pdpHost);
    if (pidPDP && map.has(pidPDP)) {
      paintPDP(pdpHost, map.get(pidPDP));
    }
  }

  async function init() {
    try {
      const r = await fetch(ENDPOINT, { credentials: 'omit' });
      const j = await r.json();
      const items = Array.isArray(j?.items) ? j.items : [];
      const map = indexByProduct(items);

      // Pintar ahora
      scanAndPaint(map);

      // Y repintar ante cambios dinámicos (filtros, infinite scroll)
      const mo = new MutationObserver(() => scanAndPaint(map));
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {
      console.warn('[xinu-badges] fail', e);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

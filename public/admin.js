// public/admin.js
(function () {
  const $ = (id) => document.getElementById(id);

  // ----------------------- Auth (ADMIN_SECRET) -----------------------
  const qs = new URLSearchParams(location.search);
  const qsKey = qs.get('key');
  if (qsKey) {
    sessionStorage.setItem('ADMIN_KEY', qsKey);
    history.replaceState({}, '', location.pathname);
  }
  let KEY = sessionStorage.getItem('ADMIN_KEY') || '';
  function setKey(k) { KEY = k; sessionStorage.setItem('ADMIN_KEY', k); }
  function showOverlay(msg) { $('overlay').style.display = 'flex'; $('lockMsg').textContent = msg || 'Ingresá tu clave de admin'; }
  function hideOverlay() { $('overlay').style.display = 'none'; }

  $('unlockBtn').onclick = async () => {
    const k = $('keyInput').value.trim();
    if (!k) { $('lockMsg').textContent = 'Poné una clave'; return; }
    setKey(k);
    const ok = await pingAuth();
    if (!ok) { $('lockMsg').textContent = 'Clave incorrecta'; return; }
    hideOverlay(); init();
  };
  $('useQueryBtn').onclick = () => {
    const k = qsKey || '';
    if (!k) { $('lockMsg').textContent = 'No hay ?key= en la URL'; return; }
    $('keyInput').value = k; $('unlockBtn').click();
  };

  async function pingAuth() {
    try {
      const r = await fetch('/api/admin/promos', { headers: { 'x-admin-key': KEY } });
      return r.status !== 401;
    } catch { return false; }
  }

  async function api(path, opt = {}) {
    opt.headers = Object.assign({}, opt.headers, {
      'x-admin-key': KEY,
      'Content-Type': 'application/json'
    });
    const r = await fetch(path, opt);
    let body = {};
    try { body = await r.json(); } catch { body = { ok: false, error: `HTTP ${r.status}` }; }
    if (!r.ok || body.ok === false) throw new Error(body.error || `HTTP ${r.status}`);
    return body;
  }

  // ----------------------- Lista / acciones de promos -----------------------
  async function loadList() {
    try {
      const j = await api('/api/admin/promos');
      const promos = j.promos || [];
      if (promos.length === 0) {
        $('list').innerHTML = '<div class="muted">No hay promos.</div>';
        return;
      }
      let html = `<table style="width:100%; border-collapse:collapse;">
        <thead><tr>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Nombre</th>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Activa</th>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">%</th>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Ámbito</th>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Valores</th>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Prioridad</th>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Promotion ID</th>
          <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Acciones</th>
        </tr></thead><tbody>`;
      for (const p of promos) {
        const targetStr = p.target?.type || '';
        const valuesStr = Array.isArray(p.target?.values) ? p.target.values.join(',') : (p.target?.values || '');
        html += `<tr>
          <td style="padding:6px;border-top:1px solid #f3f4f6;">${p.name}</td>
          <td style="padding:6px;border-top:1px solid #f3f4f6;">${p.active ? '<span class="badge">ON</span>' : '<span class="muted">OFF</span>'}</td>
          <td style="padding:6px;border-top:1px solid #f3f4f6;">${p.percent}%</td>
          <td style="padding:6px;border-top:1px solid #f3f4f6;">${targetStr}</td>
          <td style="padding:6px;border-top:1px solid #f3f4f6; max-width:420px; overflow:auto;">${valuesStr}</td>
          <td style="padding:6px;border-top:1px solid #f3f4f6;">${p.priority || 0}</td>
          <td style="padding:6px;border-top:1px solid #f3f4f6; word-break:break-all;">${p.promotion_id || '-'}</td>
          <td style="padding:6px;border-top:1px solid #f3f4f6;">
            <button class="btn secondary" data-edit="${p.id}">Editar</button>
            <button class="btn secondary" data-toggle="${p.id}">${p.active ? 'Desactivar' : 'Activar'}</button>
            <button class="btn secondary" data-del="${p.id}">Eliminar</button>
          </td>
        </tr>`;
      }
      html += '</tbody></table>';
      $('list').innerHTML = html;

      $('list').querySelectorAll('[data-edit]').forEach(b => {
        b.onclick = () => editPromo(b.getAttribute('data-edit'));
      });
      $('list').querySelectorAll('[data-toggle]').forEach(b => {
        b.onclick = () => togglePromo(b.getAttribute('data-toggle'));
      });
      $('list').querySelectorAll('[data-del]').forEach(b => {
        b.onclick = () => delPromo(b.getAttribute('data-del'));
      });
    } catch (e) {
      $('list').innerHTML = `<div class="err">Error cargando promos: ${e.message}</div>`;
    }
  }

  async function editPromo(id) {
    try {
      const j = await api('/api/admin/promos');
      const p = (j.promos || []).find(x => x.id === id); if (!p) return;
      $('name').value = p.name || '';
      $('active').value = p.active ? 'true' : 'false';
      $('percent').value = p.percent || 50;
      $('minQty').value = p.minQty || 2;
      $('applyPerPair').value = p.applyPerPair ? 'true' : 'false';
      $('targetType').value = p.target?.type || 'products'; onTargetTypeChange();
      $('targetValues').value = Array.isArray(p.target?.values) ? p.target.values.join(',') : (p.target?.values || '');
      $('textES').value = p.display_text?.['es-ar'] || '';
      $('textEN').value = p.display_text?.en || '';
      $('textPT').value = p.display_text?.['pt-br'] || '';
      $('priority').value = p.priority || 0;
      $('promotionId').value = p.promotion_id || '';
      $('saveBtn').dataset.editing = id;
      $('msg').innerHTML = `<span class="muted">Editando ${id}</span>`;
    } catch (e) {
      $('msg').innerHTML = `<span class="err">${e.message}</span>`;
    }
  }

  async function togglePromo(id) {
    try {
      const j0 = await api('/api/admin/promos');
      const p = (j0.promos || []).find(x => x.id === id); if (!p) throw new Error('Promo no encontrada');
      await api('/api/admin/promos', { method: 'POST', body: JSON.stringify({ op: 'update', id, active: !p.active }) });
      $('msg').innerHTML = '<span class="ok">Estado actualizado</span>';
      loadList();
    } catch (e) {
      $('msg').innerHTML = `<span class="err">${e.message}</span>`;
    }
  }

  async function delPromo(id) {
    if (!confirm('¿Eliminar promo?')) return;
    try {
      await api('/api/admin/promos', { method: 'POST', body: JSON.stringify({ op: 'delete', id }) });
      $('msg').innerHTML = '<span class="ok">Eliminada</span>';
      if ($('saveBtn').dataset.editing === id) clearForm();
      loadList();
    } catch (e) {
      $('msg').innerHTML = `<span class="err">${e.message}</span>`;
    }
  }

  function clearForm() {
    $('name').value = '';
    $('active').value = 'true';
    $('percent').value = 50;
    $('minQty').value = 2;
    $('applyPerPair').value = 'false';
    $('targetType').value = 'products'; onTargetTypeChange();
    $('targetValues').value = '';
    $('textES').value = '';
    $('textEN').value = '';
    $('textPT').value = '';
    $('priority').value = 0;
    $('promotionId').value = '';
    delete $('saveBtn').dataset.editing;
    $('msg').innerHTML = '';
  }
  $('clearBtn').onclick = clearForm;

  $('saveBtn').onclick = async () => {
    try {
      const targetType = $('targetType').value;
      const rawVals = $('targetValues').value.trim();
      const values = (targetType === 'brand') ? rawVals : rawVals.split(',').map(s => s.trim()).filter(Boolean);

      const pct = Number($('percent').value || 50);
      const promo = {
        name: $('name').value || '',
        active: $('active').value === 'true',
        percent: Number.isFinite(pct) ? pct : 50,
        minQty: Number($('minQty').value || 2),
        applyPerPair: $('applyPerPair').value === 'true',
        priority: Number($('priority').value || 0),
        target: { type: targetType, values: (targetType === 'brand') ? rawVals : values },
        display_text: {
          'es-ar': $('textES').value || `Promo 2x: el más barato -${pct}%`,
          'en': $('textEN').value || `Buy 2: cheapest -${pct}%`,
          'pt-br': $('textPT').value || `Leve 2: o mais barato -${pct}%`
        },
        promotion_id: $('promotionId').value || ''
      };
      const editing = $('saveBtn').dataset.editing;
      const payload = editing ? { op: 'update', id: editing, ...promo } : { op: 'create', ...promo };
      await api('/api/admin/promos', { method: 'POST', body: JSON.stringify(payload) });
      $('msg').innerHTML = `<span class="ok">${editing ? 'Actualizado' : 'Creado'}</span>`;
      clearForm(); loadList();
    } catch (e) {
      $('msg').innerHTML = `<span class="err">${e.message}</span>`;
    }
  };

  // ----------------------- Acciones Tiendanube -----------------------
  $('btnCreatePromoTN').onclick = async () => {
    try {
      const name = $('name').value || 'Promo 2×';
      const percent = $('percent').value || 'X';
      const description = `2×: el más barato -${percent}%`;
      const j = await api('/api/admin/tn/create-promotion', { method: 'POST', body: JSON.stringify({ name, description, active: true }) });
      const id = j?.data?.id || '';
      if (!id) throw new Error('No llegó id desde Tiendanube');
      $('promotionId').value = id;
      $('msg').innerHTML = `<span class="ok">Promotion creada: ${id}</span>`;
    } catch (e) {
      $('msg').innerHTML = `<span class="err">Error creando promoción: ${e.message}</span>`;
    }
  };

  $('btnRegisterCallback').onclick = async () => {
    try {
      const j = await api('/api/admin/tn/register-callback', { method: 'POST', body: JSON.stringify({}) });
      $('msg').innerHTML = `<span class="ok">Callback registrado: ${j.url}</span>`;
    } catch (e) {
      $('msg').innerHTML = `<span class="err">Error registrando callback: ${e.message}</span>`;
    }
  };

  // ----------------------- Selector Inteligente -----------------------
  function onTargetTypeChange() {
    const t = $('targetType').value;
    $('picker-products').style.display = (t === 'products') ? 'block' : 'none';
    $('picker-categories').style.display = (t === 'categories') ? 'block' : 'none';
    $('picker-brand').style.display = (t === 'brand') ? 'block' : 'none';
  }
  $('targetType').onchange = onTargetTypeChange; onTargetTypeChange();

  // ---- Productos (búsqueda por cursor) ----
  let prodCursor = 1, prodPer = 20; let prodCheckSel = new Set();
  let prodNextCursor = null, prodPrevCursor = null;

  async function searchProducts() {
    try {
      $('prodResults').innerHTML = '<li class="muted">Buscando…</li>';
      const q = $('prodSearch').value.trim();
      const url = q
        ? `/api/admin/tn/search-products?q=${encodeURIComponent(q)}&cursor=${prodCursor}&per_page=${prodPer}`
        : `/api/admin/tn/search-products?page=${prodCursor}&per_page=${prodPer}`;
      const j = await api(url);
      const items = j.items || [];
      prodNextCursor = j.next_cursor || (j.hasMore ? (prodCursor + 1) : null);
      prodPrevCursor = j.prev_cursor || (prodCursor > 1 ? prodCursor - 1 : null);

      if (items.length === 0) {
        $('prodResults').innerHTML = '<li class="muted">Sin resultados</li>';
        $('prodInfo').textContent = q ? `Cursor ${prodCursor}` : `Página ${prodCursor}`;
        return;
      }
      $('prodResults').innerHTML = items.map(p => {
        const id = String(p.id); const checked = prodCheckSel.has(id) ? 'checked' : '';
        return `<li><input type="checkbox" data-id="${id}" ${checked}/> <strong>#${id}</strong> ${p.name} ${p.brand ? `<span class="badge">${p.brand}</span>` : ''}</li>`;
      }).join('');
      $('prodResults').querySelectorAll('input[type=checkbox]').forEach(c => {
        c.onchange = () => { const id = c.getAttribute('data-id'); if (c.checked) prodCheckSel.add(id); else prodCheckSel.delete(id); };
      });
      $('prodInfo').textContent = q ? `Cursor ${prodCursor}${prodNextCursor ? ' (hay más)' : ''}` : `Página ${prodCursor}${j.hasMore ? ' (hay más)' : ''}`;
    } catch (e) {
      $('prodResults').innerHTML = `<li class="err">${e.message}</li>`;
    }
  }
  $('btnProdSearch').onclick = () => { prodCursor = 1; searchProducts(); };
  $('prodPrev').onclick = () => { if (prodPrevCursor) { prodCursor = prodPrevCursor; searchProducts(); } };
  $('prodNext').onclick = () => { if (prodNextCursor) { prodCursor = prodNextCursor; searchProducts(); } };
  $('prodAdd').onclick = () => {
    const current = $('targetValues').value.split(',').map(x => x.trim()).filter(Boolean);
    const next = [...new Set(current.concat(Array.from(prodCheckSel)))];
    $('targetValues').value = next.join(',');
    $('msg').innerHTML = '<span class="ok">Productos agregados</span>';
  };

  // ---- Categorías ----
  let catsSel = new Set();
  $('btnLoadCats').onclick = async () => {
    try {
      $('catResults').innerHTML = '<li class="muted">Cargando…</li>';
      const j = await api('/api/admin/tn/categories');
      const items = j.items || [];
      if (items.length === 0) { $('catResults').innerHTML = '<li class="muted">No hay categorías</li>'; return; }
      items.sort((a, b) => (a.parent ?? 0) - (b.parent ?? 0) || a.name.localeCompare(b.name));
      $('catResults').innerHTML = items.map(c => {
        const id = String(c.id); const checked = catsSel.has(id) ? 'checked' : '';
        const prefix = c.parent ? '— ' : '';
        return `<li><input type="checkbox" data-id="${id}" ${checked}/> ${prefix}<strong>#${id}</strong> ${c.name}</li>`;
      }).join('');
      $('catResults').querySelectorAll('input[type=checkbox]').forEach(c => {
        c.onchange = () => { const id = c.getAttribute('data-id'); if (c.checked) catsSel.add(id); else catsSel.delete(id); };
      });
    } catch (e) {
      $('catResults').innerHTML = `<li class="err">${e.message}</li>`;
    }
  };
  $('catAdd').onclick = () => {
    const current = $('targetValues').value.split(',').map(x => x.trim()).filter(Boolean);
    const next = [...new Set(current.concat(Array.from(catsSel)))];
    $('targetValues').value = next.join(',');
    $('msg').innerHTML = '<span class="ok">Categorías agregadas</span>';
  };

  // ---- Marcas ----
  $('btnLoadBrands').onclick = async () => {
    try {
      $('brandResults').innerHTML = '<li class="muted">Cargando…</li>';
      const j = await api('/api/admin/tn/brands');
      if (j.needsIndex) {
        $('brandResults').innerHTML = '<li class="muted">Falta índice. Click en “Actualizar índice (marcas/categorías)”.</li>';
        return;
      }
      const items = j.items || [];
      if (items.length === 0) { $('brandResults').innerHTML = '<li class="muted">Sin marcas detectadas</li>'; return; }
      $('brandResults').innerHTML = items.map(b => `<li><button class="btn secondary" data-brand="${b}">${b}</button></li>`).join('');
      $('brandResults').querySelectorAll('button[data-brand]').forEach(btn => {
        btn.onclick = () => { $('targetValues').value = btn.getAttribute('data-brand'); $('msg').innerHTML = '<span class="ok">Marca seleccionada</span>'; };
      });
    } catch (e) {
      $('brandResults').innerHTML = `<li class="err">${e.message}</li>`;
    }
  };

  // ----------------------- Herramientas -----------------------
  $('btnReindex').onclick = async () => {
    try {
      $('msg').innerHTML = 'Reindexando… (esto puede tardar un poco)';
      const j = await api('/api/admin/reindex');
      $('msg').innerHTML = `<span class="ok">Índice actualizado: ${j.products_indexed} productos, ${j.brands} marcas, ${j.categories} categorías</span>`;
    } catch (e) {
      $('msg').innerHTML = `<span class="err">Error reindexando: ${e.message}</span>`;
    }
  };

  $('btnViewLast').onclick = async () => {
    try {
      const j = await api('/api/admin/debug-last');
      if (!j.last) { $('msg').innerHTML = '<span class="muted">Aún no hay callbacks guardados</span>'; return; }
      $('msg').innerHTML = '<span class="ok">Último callback capturado (abrí la consola)</span>';
      console.log('[DEBUG last callback]', j.last);
    } catch (e) {
      $('msg').innerHTML = `<span class="err">Error: ${e.message}</span>`;
    }
  };

  // ----------------------- Init -----------------------
  (async function start() {
    const ok = await pingAuth();
    if (!ok) { showOverlay('Ingresá tu clave de admin'); return; }
    hideOverlay(); init();
  })();

  function init() {
    loadList();
    onTargetTypeChange();
  }
})();

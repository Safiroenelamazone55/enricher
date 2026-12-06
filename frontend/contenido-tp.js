// Contenido · pantallas que replican Taplio, al mismo nivel visual (contenido-tp.css):
//  Borradores (tablero con columnas propias) · Generar posts (desde idea / URL / YouTube) · Carruseles (estudio con PDF)
//  · Media (infografías con tu marca) · Mi perfil en 4 pasos · menú de IA del compositor.
// Lo que usa IA está construido entero: funciona en cuanto se pega ANTHROPIC_API_KEY en el servidor; mientras tanto avisa.
const ContenidoTP = (() => {
  const C = () => ContenidoModule._int;
  const e = s => C().e(s);
  const IC = {
    plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    cols: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="6" height="16" rx="1.5"/><rect x="11" y="4" width="6" height="11" rx="1.5"/><path d="M19 4h2v8"/></svg>',
    spark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h7l-1 8 10-12h-7z"/></svg>',
    eye: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17.9 17.9A10 10 0 0 1 12 19c-7 0-11-7-11-7a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 7 11 7a18 18 0 0 1-2.2 3.2M1 1l22 22"/></svg>',
    trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    edit: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    up: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 15l-6-6-6 6"/></svg>',
    down: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    dl: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
    save: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>',
    link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
    pen: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  };
  const COLORES = ['#E4E7EC', '#FEE4E2', '#FEF0C7', '#FDEAD7', '#D3F8DF', '#D1E9FF', '#E0EAFF', '#F4EBFF', '#FCE7F6'];
  const _modal = (titulo, cuerpo, pie, cls) => {
    document.getElementById('ct-mini')?.remove();
    const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.onclick = ev => { if (ev.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox ${cls || ''}"><div class="fin-pi-box__hd"><h3>${titulo}</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()" aria-label="Cerrar">✕</button></div><div class="flt-body ct-form">${cuerpo}</div>${pie ? `<div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns">${pie}</div></div>` : ''}</div>`;
    document.body.appendChild(m); return m;
  };
  const _cerrarModal = () => document.getElementById('ct-mini')?.remove();
  let _ia = null;   // estado de la IA del servidor
  async function _iaEstado() { if (_ia) return _ia; try { _ia = await C().j('/content/ia/estado'); } catch (_) { _ia = { activa: false }; } return _ia; }
  const _iaAviso = () => (_ia && !_ia.activa ? `<div class="tp-ia-off">${IC.spark}<div><b>La IA está lista, falta la clave</b><span>Cuando pegues ANTHROPIC_API_KEY en el servidor, esto funciona al momento. Nada más que configurar.</span></div></div>` : '');
  async function _iaPide(body) {
    try { return await C().post('/content/ia', body); }
    catch (err) { C().toast(/clave/i.test(err.message) ? 'La IA está lista: falta pegar la clave de Anthropic en el servidor.' : err.message, 'error'); throw err; }
  }
  // Abre «Escribir» con un texto ya puesto.
  function _aEscribir(texto, red, media) {
    const w = C().wNuevo(); red = red || 'linkedin'; w.redes = [red]; w.red = red; w.textos = { [red]: texto || '' }; if (media && media.length) w.media = media;
    if (C().f.client) w.base.client_id = Number(C().f.client);
    C().w = w; C().ir('contenido-escribir');
  }

  // ═══════════════ BORRADORES: tablero con columnas propias (como «Drafts» de Taplio) ═══════════════
  const DEF_COLS = [{ k: 'ideas', nombre: 'Ideas', color: '#E4E7EC', base: 'idea', oculta: false }, { k: 'progreso', nombre: 'En progreso', color: '#FEF0C7', base: 'desarrollo', oculta: false }, { k: 'listo', nombre: 'Listo para publicar', color: '#D3F8DF', base: 'revision', oculta: false }];
  let _tab = null, _bq = '', _bDrag = null;
  async function _bCarga() {
    if (_tab) return;
    try { const r = await C().j('/content/prefs/tablero'); _tab = r.valor && r.valor.columnas && r.valor.columnas.length ? r.valor : null; } catch (_) {}
    if (!_tab) _tab = { columnas: DEF_COLS.map(x => ({ ...x })), vista: 'tablero' };
  }
  async function _bGuardar() { try { _tab = (await C().post('/content/prefs/tablero', { valor: _tab }, 'PUT')).valor; } catch (err) { C().toast(err.message, 'error'); } }
  const _cols = () => _tab.columnas;
  function _colDe(p) {
    if (p.estado === 'programado') return '__prog';
    const k = (p.extra || {}).columna, cs = _cols();
    if (k && cs.some(c => c.k === k)) return k;
    const b = cs.find(c => c.base && c.base === p.estado); if (b) return b.k;
    if (p.estado === 'idea') return cs[0].k;
    return (cs.find(c => c.k === 'progreso') || cs[Math.min(1, cs.length - 1)]).k;
  }
  const _txt = p => { const cp = p.copy || {}; return String(Object.values(cp).find(x => (x || '').trim()) || p.titulo || '').trim(); };
  function _bPiezas() {
    const q = _bq.trim().toLowerCase(), cl = C().f.client;
    return (C().D.pieces || []).filter(p => p.estado !== 'publicado' && (!cl || String(p.client_id) === cl) && (!q || (_txt(p) + ' ' + p.titulo).toLowerCase().includes(q)));
  }
  const _hace = s => { if (!s) return ''; const d = (Date.now() - new Date(s).getTime()) / 864e5; return d < 1 ? 'hoy' : d < 2 ? 'ayer' : 'hace ' + Math.floor(d) + ' días'; };
  function _bCard(p) {
    const t = _txt(p), th = (p.media || []).map(C().med).find(m => m && m.tipo === 'imagen');
    const prog = p.estado === 'programado' && p.fecha_plan ? `${C().fechaL(p.fecha_plan)}${p.hora_plan ? ' · ' + e(p.hora_plan) : ''}` : 'Actualizado ' + _hace(p.updated_at || p.created_at);
    return `<article class="tp-dcard" draggable="true" ondragstart="ContenidoTP.bDrag(event,${p.id})" onclick="ContenidoModule.wAbrir(${p.id})">
      ${th ? `<img class="tp-dcard__img" src="${e(th.url)}" alt="" loading="lazy">` : ''}
      <p class="tp-dcard__t">${e(t.slice(0, 220)) || '<em>Sin texto todavía</em>'}</p>
      <footer><span class="tp-dcard__m">${C().redesHtml(p)}</span><small>${prog}</small></footer></article>`;
  }
  function _vBorradores() {
    const ps = _bPiezas(), cs = _cols().filter(c => !c.oculta), por = {};
    ps.forEach(p => { const k = _colDe(p); (por[k] = por[k] || []).push(p); });
    if (_tab.vista === 'lista') {
      const filas = ps.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))).map(p => { const k = _colDe(p), c = k === '__prog' ? { nombre: 'Programado', color: '#D1E9FF' } : (_cols().find(x => x.k === k) || {});
        return `<tr onclick="ContenidoModule.wAbrir(${p.id})"><td class="tp-lt">${e(_txt(p).slice(0, 140)) || '<em>Sin texto</em>'}</td><td><span class="tp-chip" style="--cc:${e(c.color)}">${e(c.nombre || '')}</span></td><td>${C().redesHtml(p)}</td><td>${e(C().cliName(p.client_id))}</td><td class="tp-mute">${e(_hace(p.updated_at || p.created_at))}</td></tr>`; }).join('');
      return `<table class="ct-tbl tp-tbl"><thead><tr><th>Borrador</th><th>Columna</th><th>Redes</th><th>Cliente</th><th>Actualizado</th></tr></thead><tbody>${filas || '<tr><td colspan="5"><div class="ct-empty ct-empty--s">No hay borradores.</div></td></tr>'}</tbody></table>`;
    }
    const col = (k, nombre, color, items, fija) => `<section class="tp-col" ondragover="event.preventDefault();this.classList.add('is-over')" ondragleave="this.classList.remove('is-over')" ondrop="ContenidoTP.bSoltar(event,'${k}')">
      <header><span class="tp-chip" style="--cc:${e(color)}">${e(nombre)}</span><i>${items.length}</i>${fija ? '' : `<button type="button" class="tp-ib" title="Escribir en esta columna" onclick="ContenidoTP.bNuevo('${k}')">${IC.plus}</button><button type="button" class="tp-ib" title="Opciones de la columna" onclick="ContenidoTP.bColMenu(this,'${k}')">⋮</button>`}</header>
      <div class="tp-col__b">${fija ? '' : `<button type="button" class="tp-col__new" onclick="ContenidoTP.bNuevo('${k}')">${IC.plus} Escribir un post</button>`}${items.map(_bCard).join('') || (fija ? `<div class="tp-col__empty"><div class="tp-ghost"></div><span>Nada programado</span></div>` : '')}</div></section>`;
    return `<div class="tp-board">${cs.map(c => col(c.k, c.nombre, c.color, por[c.k] || [], false)).join('')}${col('__prog', 'Programado', '#D1E9FF', (por.__prog || []).sort((a, b) => String(a.fecha_plan).localeCompare(String(b.fecha_plan))), true)}</div>`;
  }
  function _cabBorradores() {
    const v = _tab ? _tab.vista : 'tablero';
    return `<label class="tp-search">${'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>'}<input type="search" placeholder="Buscar" value="${e(_bq)}" oninput="ContenidoTP.bBuscar(this.value)"></label>
      <select class="ct-sel ct-sel--hd" onchange="ContenidoModule.filtrar('client',this.value)" aria-label="Cliente"><option value="">Todos los clientes</option>${C().clienteOpts(C().f.client)}</select>
      <button type="button" class="ct-dd" onclick="ContenidoTP.bColumnas(this)">${IC.cols}<span>Columnas</span><em>▾</em></button>
      <span class="ct-seg"><button type="button" class="${v === 'tablero' ? 'on' : ''}" onclick="ContenidoTP.bVista('tablero')">Tablero</button><button type="button" class="${v === 'lista' ? 'on' : ''}" onclick="ContenidoTP.bVista('lista')">Lista</button></span>
      <button type="button" class="btn btn--primary btn--sm" onclick="ContenidoTP.bNuevo('${_tab ? _cols()[0].k : 'ideas'}')">${IC.plus} Escribir un post</button>`;
  }
  let _bT = null;
  function bBuscar(v) { _bq = v; clearTimeout(_bT); _bT = setTimeout(() => { C().pintar(); const i = document.querySelector('.tp-search input'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }, 200); }
  function bVista(v) { _tab.vista = v; _bGuardar(); C().pintar(); }
  function bDrag(ev, id) { _bDrag = id; try { ev.dataTransfer.setData('text/plain', String(id)); ev.dataTransfer.effectAllowed = 'move'; } catch (_) {} }
  async function bSoltar(ev, k) {
    ev.preventDefault(); ev.currentTarget.classList.remove('is-over');
    const p = (C().D.pieces || []).find(x => x.id === _bDrag); _bDrag = null; if (!p) return;
    if (k === '__prog') { C().toast('Para pasarlo a Programado, prográmalo desde Escribir (Programar →).', 'info'); return; }
    if (p.estado === 'programado') { C().toast('Este post está programado: cancela la programación en Escribir para moverlo.', 'info'); return; }
    if (_colDe(p) === k) return;
    const antes = p.extra; p.extra = Object.assign({}, p.extra || {}, { columna: k }); C().pintar();
    try { Object.assign(p, await C().post('/content/pieces/' + p.id + '/columna', { columna: k }, 'PUT')); C().pintar(); } catch (err) { p.extra = antes; C().pintar(); C().toast(err.message, 'error'); }
  }
  async function bNuevo(k) {
    const c = _cols().find(x => x.k === k) || _cols()[0];
    try {
      const r = await C().post('/content/pieces', { titulo: 'Post sin título', estado: c.base === 'idea' ? 'idea' : 'desarrollo', formato: 'post', redes: ['linkedin'], client_id: C().f.client || null, copy: { linkedin: '' }, extra: { columna: c.k } });
      C().D.pieces.unshift(r); ContenidoModule.wAbrir(r.id);
    } catch (err) { C().toast(err.message, 'error'); }
  }
  function bColumnas(btn) {
    const cs = _cols();
    C().pop(btn, `<div class="cw-mh">Columnas</div>${cs.map((c, i) => `<div class="tp-colrow"><span class="tp-chip" style="--cc:${e(c.color)}">${e(c.nombre)}</span><span class="tp-colrow__a">
      <button type="button" class="tp-ib" title="Subir" ${i ? '' : 'disabled'} onclick="ContenidoTP.bMover(${i},-1,this)">${IC.up}</button><button type="button" class="tp-ib" title="Bajar" ${i < cs.length - 1 ? '' : 'disabled'} onclick="ContenidoTP.bMover(${i},1,this)">${IC.down}</button>
      <button type="button" class="tp-ib" title="${c.oculta ? 'Mostrar' : 'Ocultar'}" onclick="ContenidoTP.bOcultar(${i})">${c.oculta ? IC.eyeOff : IC.eye}</button><button type="button" class="tp-ib" title="Editar" onclick="ContenidoTP.bEditar('${c.k}')">${IC.edit}</button></span></div>`).join('')}
      <button type="button" class="cw-mi cw-mi--opt" onclick="ContenidoTP.bEditar('')"><span class="cw-mi__ic">${IC.plus}</span><span><b>Nueva columna</b></span></button>`, 'cw-pop--dn cw-pop--w');
  }
  function bMover(i, d) { const cs = _cols(), j = i + d; if (j < 0 || j >= cs.length) return; [cs[i], cs[j]] = [cs[j], cs[i]]; _bGuardar(); document.getElementById('cw-pop')?.remove(); C().pintar(); }
  function bOcultar(i) { const c = _cols()[i]; if (!c.oculta && _cols().filter(x => !x.oculta).length < 2) { C().toast('Deja al menos una columna visible', 'info'); return; } c.oculta = !c.oculta; _bGuardar(); document.getElementById('cw-pop')?.remove(); C().pintar(); }
  function bColMenu(btn, k) {
    C().pop(btn, `<button type="button" class="cw-mi cw-mi--opt" onclick="ContenidoTP.bEditar('${k}')"><span class="cw-mi__ic">${IC.edit}</span><span><b>Editar</b></span></button><button type="button" class="cw-mi cw-mi--opt tp-danger" onclick="ContenidoTP.bBorrarCol('${k}')"><span class="cw-mi__ic">${IC.trash}</span><span><b>Eliminar columna</b></span></button>`, 'cw-pop--dn');
  }
  function bEditar(k) {
    document.getElementById('cw-pop')?.remove();
    const c = _cols().find(x => x.k === k) || { k: '', nombre: '', color: COLORES[2] };
    window.__tpColor = c.color;
    _modal(k ? 'Editar columna' : 'Nueva columna', `<label class="ct-lbl">Nombre<input id="tp-cn" class="ct-in" maxlength="40" value="${e(c.nombre)}" placeholder="Ej. Para revisar"></label>
      <div class="ct-lbl">Color<div class="tp-colors">${COLORES.map(x => `<button type="button" class="tp-color${x === c.color ? ' on' : ''}" style="--cc:${x}" onclick="window.__tpColor='${x}';this.parentNode.querySelectorAll('.tp-color').forEach(b=>b.classList.remove('on'));this.classList.add('on')" aria-label="Color ${x}"></button>`).join('')}</div></div>`,
      `<button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoTP.bEditarOk('${k}')">${k ? 'Guardar' : 'Crear columna'}</button>`);
    setTimeout(() => document.getElementById('tp-cn')?.focus(), 30);
  }
  function bEditarOk(k) {
    const n = (document.getElementById('tp-cn') || {}).value.trim(); if (!n) { C().toast('Escribe el nombre', 'error'); return; }
    if (k) { const c = _cols().find(x => x.k === k); if (c) { c.nombre = n; c.color = window.__tpColor || c.color; } }
    else _cols().push({ k: 'c' + Date.now().toString(36), nombre: n, color: window.__tpColor || COLORES[0], base: '', oculta: false });
    _cerrarModal(); _bGuardar(); C().pintar();
  }
  function bBorrarCol(k) {
    document.getElementById('cw-pop')?.remove();
    if (_cols().length < 2) { C().toast('Tiene que quedar al menos una columna', 'info'); return; }
    const c = _cols().find(x => x.k === k), n = _bPiezas().filter(p => _colDe(p) === k).length;
    _modal('Eliminar columna', `<p>Se eliminará «${e(c.nombre)}».${n ? ` Sus ${n === 1 ? 'borrador pasa' : n + ' borradores pasan'} a la columna según su etapa; no se borra ningún post.` : ''}</p>`,
      `<button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm tp-btn-danger" onclick="ContenidoTP.bBorrarColOk('${k}')">Eliminar</button>`);
  }
  async function bBorrarColOk(k) {
    _tab.columnas = _cols().filter(x => x.k !== k); _cerrarModal(); await _bGuardar();
    for (const p of (C().D.pieces || []).filter(x => (x.extra || {}).columna === k)) { try { Object.assign(p, await C().post('/content/pieces/' + p.id + '/columna', { columna: '' }, 'PUT')); } catch (_) {} }
    C().pintar();
  }

  // ═══════════════ GENERAR POSTS (como «Post builder» de Taplio) ═══════════════
  const VARS = [['accionable', 'Accionable'], ['historia', 'Historia'], ['para pensar', 'Para pensar'], ['promocional', 'Promocional']];
  const ETQ = {
    formato: ['Listas', 'Conciso', 'Largo', 'Sin emojis', 'Con cifras', 'Una línea'],
    tono: ['Firme', 'Entusiasta', 'Irreverente', 'Cercano', 'Con humor', 'Irónico', 'Formal', 'Serio', 'Humilde', 'Persuasivo', 'Crítico', 'Directo', 'Optimista', 'Celebrando', 'Empático'],
    angulo: ['A la contra', 'Inspirador', 'Historia', 'Experiencia propia', 'Pasos fáciles', 'Comparación', 'Lo estás haciendo mal', 'Mi secreto', 'Táctico', 'Creía que sabía'],
    estructura: ['AIDA', 'PAS', 'BAB', 'PPP'],
  };
  const ETQ_N = { formato: 'Formato', tono: 'Tono', angulo: 'Ángulo', estructura: 'Estructura (para promocionales)' };
  let _g = null;
  const _gNuevo = () => { let et = { formato: [], tono: [], angulo: [], estructura: [] }; try { const s = JSON.parse(localStorage.getItem('ct_gen_et') || 'null'); if (s) et = Object.assign(et, s); } catch (_) {} return { modo: 'idea', tema: '', url: '', tipo: 'articulo', vars: ['accionable'], et, red: 'linkedin', posts: [], cargando: false, abierto: false, guardar: !!localStorage.getItem('ct_gen_et') }; };
  async function _gCarga() { if (!_g) _g = _gNuevo(); await _iaEstado(); }
  const _gN = () => Object.values(_g.et).reduce((s, a) => s + a.length, 0);
  function _vGenerar() {
    const g = _g, redes = (window.ContentKit && window.ContentKit.ORDEN) || ['linkedin'];
    const resumen = Object.keys(ETQ).map(k => `<div class="tp-ft__r"><span>${ETQ_N[k].split(' (')[0]}</span><b>${g.et[k].length ? e(g.et[k].join(', ')) : '—'}</b></div>`).join('');
    const etq = g.abierto ? `<p class="tp-mute tp-ft__h">Elige hasta 5 etiquetas.</p>${Object.keys(ETQ).map(k => `<div class="tp-ft__g"><h5>${ETQ_N[k]}</h5><div class="tp-pills">${ETQ[k].map(x => `<button type="button" class="tp-pill${g.et[k].includes(x) ? ' on' : ''}" onclick="ContenidoTP.gEt('${k}','${e(x)}')">${e(x)}</button>`).join('')}</div></div>`).join('')}` : resumen;
    const izq = g.modo === 'idea'
      ? `<section class="tp-panel"><div class="tp-panel__h"><div><h4>Tema del post</h4><p>Cuéntame la idea y la convierto en posts listos para publicar.</p></div><button type="button" class="tp-soft" onclick="ContenidoTP.gTema(this)">${IC.spark} Sugerir tema</button></div>
          <textarea id="tp-gt" class="ct-ta tp-gta" maxlength="3000" placeholder="Por ejemplo: un post con lo que aprendí en 5 años construyendo un negocio en público…" oninput="ContenidoTP.gSet('tema',this.value)">${e(g.tema)}</textarea><div class="tp-cnt"><span>1–3 frases</span><span id="tp-gtc">${g.tema.length}/3000</span></div>
          <div class="tp-sep"></div><h4>Variaciones</h4><p class="tp-mute">${g.vars.length} ${g.vars.length === 1 ? 'elegida' : 'elegidas'} · un post por cada una</p>
          <div class="tp-pills tp-pills--lg">${VARS.map(([k, l]) => `<button type="button" class="tp-pill${g.vars.includes(k) ? ' on' : ''}" onclick="ContenidoTP.gVar('${k}')">${l}</button>`).join('')}</div></section>`
      : `<section class="tp-panel"><h4>Desde un enlace</h4><p class="tp-mute">Pega un artículo o un video de YouTube y lo convierto en posts.</p>
          <div class="tp-url"><span class="ct-seg"><button type="button" class="${g.tipo === 'articulo' ? 'on' : ''}" onclick="ContenidoTP.gSet('tipo','articulo',1)">Artículo</button><button type="button" class="${g.tipo === 'youtube' ? 'on' : ''}" onclick="ContenidoTP.gSet('tipo','youtube',1)">Video de YouTube</button></span>
          <input id="tp-gu" class="ct-in" type="url" placeholder="${g.tipo === 'youtube' ? 'https://www.youtube.com/watch?v=…' : 'https://sitio.com/articulo'}" value="${e(g.url)}" oninput="ContenidoTP.gSet('url',this.value)"></div>
          ${g.tipo === 'youtube' ? '<p class="tp-mute">De YouTube se usan el título y la descripción del video (YouTube no deja leer la transcripción sin su API).</p>' : ''}
          <div class="tp-sep"></div><h4>Variaciones</h4><div class="tp-pills tp-pills--lg">${VARS.map(([k, l]) => `<button type="button" class="tp-pill${g.vars.includes(k) ? ' on' : ''}" onclick="ContenidoTP.gVar('${k}')">${l}</button>`).join('')}</div></section>`;
    const der = `<section class="tp-panel tp-ft"><div class="tp-panel__h"><h4>Formato y tono</h4><button type="button" class="tp-link" onclick="ContenidoTP.gAbrir()">${g.abierto ? 'Listo' : 'Editar'}</button></div>${etq}
        ${g.abierto ? `<label class="ct-chk"><input type="checkbox" ${g.guardar ? 'checked' : ''} onchange="ContenidoTP.gGuardarEt(this.checked)"><span>Guardar para la próxima vez</span></label>` : ''}
        <div class="tp-sep"></div><h5 class="tp-h5">Red</h5><div class="tp-pills">${redes.map(r => `<button type="button" class="tp-pill${g.red === r ? ' on' : ''}" onclick="ContenidoTP.gSet('red','${r}',1)">${e(window.ContentKit.REDES[r].n)}</button>`).join('')}</div></section>`;
    const res = g.cargando ? `<div class="tp-results tp-results--load">${[0, 1].map(() => '<div class="tp-skel"><i></i><i></i><i></i><i></i></div>').join('')}</div>`
      : g.posts.length ? `<div class="tp-results">${g.posts.map((p, i) => `<article class="tp-gpost"><header><span class="tp-chip" style="--cc:#E0EAFF">${e(p.enfoque || 'Post ' + (i + 1))}</span><small>${p.texto.length} caracteres</small></header><div class="tp-gpost__t">${e(p.texto)}</div>
          <footer><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoTP.gCopiar(${i})">Copiar</button><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoTP.gEditar(${i})">${IC.pen} Editar en Escribir</button></footer></article>`).join('')}</div>`
      : `<div class="tp-empty"><div class="tp-empty__ic">${IC.spark}</div><b>Tus posts aparecerán aquí</b><span>Escribe la idea arriba y pulsa «Generar posts».</span></div>`;
    return `${_iaAviso()}<div class="tp-tabs"><button type="button" class="${g.modo === 'idea' ? 'on' : ''}" onclick="ContenidoTP.gSet('modo','idea',1)">${IC.pen} Desde una idea</button><button type="button" class="${g.modo === 'url' ? 'on' : ''}" onclick="ContenidoTP.gSet('modo','url',1)">${IC.link} Desde un enlace</button></div>
      <div class="tp-gen">${izq}<div class="tp-gen__r">${der}<button type="button" class="btn btn--primary tp-genbtn" ${g.cargando ? 'disabled' : ''} onclick="ContenidoTP.gGenerar()">${IC.spark} ${g.cargando ? 'Generando…' : 'Generar posts'}</button></div></div>${res}`;
  }
  function gSet(k, v, pintar) { _g[k] = v; if (k === 'tema') { const c = document.getElementById('tp-gtc'); if (c) c.textContent = v.length + '/3000'; } if (pintar) C().pintar(); }
  function gVar(k) { const a = _g.vars; const i = a.indexOf(k); if (i >= 0) { if (a.length > 1) a.splice(i, 1); } else if (a.length < 4) a.push(k); C().pintar(); }
  function gEt(k, v) { const a = _g.et[k], i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else { if (_gN() >= 5) { C().toast('Máximo 5 etiquetas', 'info'); return; } a.push(v); } if (_g.guardar) localStorage.setItem('ct_gen_et', JSON.stringify(_g.et)); C().pintar(); }
  function gAbrir() { _g.abierto = !_g.abierto; C().pintar(); }
  function gGuardarEt(on) { _g.guardar = on; if (on) localStorage.setItem('ct_gen_et', JSON.stringify(_g.et)); else localStorage.removeItem('ct_gen_et'); }
  async function gTema(btn) {
    if (btn) btn.disabled = true;
    try { const r = await _iaPide({ accion: 'tema', red: _g.red }); _g.tema = r.texto; C().pintar(); } catch (_) {} finally { if (btn) btn.disabled = false; }
  }
  async function gGenerar() {
    const g = _g; if (g.modo === 'idea' && !g.tema.trim()) { C().toast('Escribe la idea del post', 'error'); document.getElementById('tp-gt')?.focus(); return; }
    if (g.modo === 'url' && !/^https?:\/\//i.test(g.url.trim())) { C().toast('Pega una dirección que empiece por https://', 'error'); return; }
    g.cargando = true; g.posts = []; C().pintar();
    try { const r = await _iaPide({ accion: 'generar', red: g.red, variaciones: g.vars, etiquetas: g.et, ...(g.modo === 'idea' ? { tema: g.tema } : { url: g.url.trim() }) }); g.posts = r.posts || []; }
    catch (_) {} finally { g.cargando = false; C().pintar(); }
  }
  function gCopiar(i) { C().copiar(_g.posts[i].texto, 'Post copiado'); }
  function gEditar(i) { _aEscribir(_g.posts[i].texto, _g.red); }

  // ═══════════════ CARRUSELES (como «Carousel generator» de Taplio, con lienzo propio y PDF) ═══════════════
  const PALETAS = [['#4F46E5', '#475467', '#FFFFFF'], ['#2563EB', '#0EA5E9', '#F8FAFC'], ['#059669', '#0D9488', '#F0FDF4'], ['#D97706', '#92400E', '#FFFBEB'], ['#DC2626', '#9F1239', '#FFF1F2'], ['#7C3AED', '#6366F1', '#F5F3FF'], ['#0891B2', '#0284C7', '#ECFEFF'], ['#65A30D', '#15803D', '#F7FEE7'],
    ['#EA580C', '#7C2D12', '#FFF7ED'], ['#DB2777', '#A21CAF', '#FDF2F8'], ['#0F172A', '#475569', '#F8FAFC'], ['#00804C', '#101828', '#F6FBF8'], ['#F59E0B', '#111827', '#111827'], ['#22D3EE', '#E5E7EB', '#0B1120'], ['#A3E635', '#F9FAFB', '#14532D'], ['#F472B6', '#FCE7F3', '#1F2937']];
  const FONDOS = [['blobs', 'Manchas'], ['circulos', 'Círculos'], ['puntos', 'Puntos'], ['lineas', 'Líneas'], ['cuadricula', 'Cuadrícula'], ['ondas', 'Ondas'], ['geometrico', 'Geométrico'], ['ninguno', 'Ninguno']];
  const FUENTES = [['Georgia', 'Georgia (serif)'], ['Inter', 'Inter (sans)'], ['Trebuchet MS', 'Trebuchet'], ['Verdana', 'Verdana'], ['Palatino Linotype', 'Palatino'], ['Courier New', 'Courier (mono)']];
  const W = 1080, H = 1350;
  let _c = null;
  const _cDoc = () => ({ id: '', titulo: 'Título principal del carrusel', subtitulo: 'Subtítulo de la portada', laminas: [{ titulo: 'Lámina 1', texto: 'Texto de la lámina 1', oculta: false }, { titulo: 'Lámina 2', texto: 'Texto de la lámina 2', oculta: false }],
    resumen: { titulo: 'En resumen', texto: 'Lo más importante en una frase.', oculta: false }, cierre: { titulo: '¿Te sirvió?', texto: 'Sígueme para más y guarda este carrusel.', oculta: false },
    aj: { ft: 'Georgia', wt: '700', fx: 'Inter', tam: 'm', foto: true, nombre: true, usuario: true, num: true }, tema: { fondo: 'blobs', fondoOn: true, pal: 0, custom: null } });
  async function _cCarga() {
    if (!_c) _c = { doc: _cDoc(), sel: 0, tab: 'contenido', fuente: 'texto', entrada: '', pestana: 'crear', lib: null, cargando: false, marca: null, preview: false };
    const cid = Number(C().f.client) || 0;
    try { _c.marca = (await C().j('/content/prefs/marca:' + cid)).valor || {}; } catch (_) { _c.marca = {}; }
    await _iaEstado();
  }
  const _pal = d => (d.tema.custom ? [d.tema.custom.acc, d.tema.custom.txt, d.tema.custom.bg] : PALETAS[d.tema.pal] || PALETAS[0]);
  function _slides(d, todas) {
    const s = [{ tipo: 'portada', titulo: d.titulo, texto: d.subtitulo }].concat(d.laminas.map((l, i) => ({ tipo: 'lamina', i, ...l }))).concat([{ tipo: 'resumen', ...d.resumen }, { tipo: 'cierre', ...d.cierre }]);
    return todas ? s : s.filter(x => !x.oculta);
  }
  function _lineas(ctx, txt, ancho) {
    const out = []; String(txt || '').split('\n').forEach(par => { let l = ''; par.split(/\s+/).forEach(w => { const p = l ? l + ' ' + w : w; if (ctx.measureText(p).width > ancho && l) { out.push(l); l = w; } else l = p; }); out.push(l); });
    return out;
  }
  const _lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  function _fondo(ctx, d, acc) {
    if (!d.tema.fondoOn || d.tema.fondo === 'ninguno') return;
    ctx.save(); ctx.fillStyle = acc; ctx.strokeStyle = acc;
    const f = d.tema.fondo;
    if (f === 'blobs') { ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(560, 0); ctx.bezierCurveTo(520, 120, 380, 190, 200, 170); ctx.bezierCurveTo(90, 160, 30, 210, 0, 250); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(W, H); ctx.lineTo(W, H - 320); ctx.bezierCurveTo(W - 120, H - 300, W - 200, H - 200, W - 260, H - 90); ctx.bezierCurveTo(W - 290, H - 30, W - 330, H, W - 380, H); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.55; for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { ctx.beginPath(); ctx.arc(600 + x * 34, 80 + y * 34, 5, 0, 7); ctx.fill(); } for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) { ctx.beginPath(); ctx.arc(W - 300 + x * 34, H - 470 + y * 34, 5, 0, 7); ctx.fill(); } }
    else if (f === 'circulos') { ctx.globalAlpha = 0.14; ctx.beginPath(); ctx.arc(W - 80, 120, 260, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(60, H - 60, 220, 0, 7); ctx.fill(); ctx.globalAlpha = 0.3; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(W - 80, 120, 330, 0, 7); ctx.stroke(); }
    else if (f === 'puntos') { ctx.globalAlpha = 0.18; for (let y = 40; y < H; y += 54) for (let x = 40; x < W; x += 54) { ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); } }
    else if (f === 'lineas') { ctx.globalAlpha = 0.12; ctx.lineWidth = 10; for (let i = -H; i < W; i += 90) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke(); } }
    else if (f === 'cuadricula') { ctx.globalAlpha = 0.1; ctx.lineWidth = 2; for (let x = 0; x <= W; x += 72) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y <= H; y += 72) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); } }
    else if (f === 'ondas') { ctx.globalAlpha = 0.16; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(0, H - 120 - k * 70); for (let x = 0; x <= W; x += 20) ctx.lineTo(x, H - 120 - k * 70 + Math.sin(x / 90 + k) * 30); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill(); } }
    else if (f === 'geometrico') { ctx.globalAlpha = 0.16; ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W - 420, 0); ctx.lineTo(W, 420); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(320, H); ctx.lineTo(0, H - 320); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.35; ctx.fillRect(W - 140, 470, 60, 60); }
    ctx.restore();
  }
  function _dibujar(cv, sl, n, total, d, marca) {
    const ctx = cv.getContext('2d'); cv.width = W; cv.height = H;
    const [acc, txt, bg] = _pal(d), oscuro = _lum(bg) < 0.45, tinta = oscuro ? '#F9FAFB' : '#101828', suave = oscuro ? 'rgba(249,250,251,.75)' : txt;
    const k = { s: 0.85, m: 1, l: 1.15 }[d.aj.tam] || 1;
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); _fondo(ctx, d, acc);
    const X = 110, ancho = W - 2 * X;
    let y = sl.tipo === 'portada' ? 470 : 380;
    if (sl.tipo === 'lamina' && d.aj.num) { ctx.fillStyle = oscuro ? 'rgba(255,255,255,.18)' : txt; ctx.beginPath(); ctx.arc(X + 50, y - 120, 50, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `600 52px ${d.aj.fx}, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(sl.i + 1), X + 50, y - 118); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; y += 20; }
    const ft = Math.round((sl.tipo === 'portada' ? 118 : 96) * k);
    ctx.font = `${d.aj.wt} ${ft}px ${d.aj.ft}, serif`; ctx.fillStyle = oscuro ? acc : acc;
    const lt = _lineas(ctx, sl.titulo, ancho).slice(0, 5); lt.forEach(l => { y += ft * 1.08; ctx.fillText(l, X, y); });
    const fx = Math.round((sl.tipo === 'portada' ? 50 : 46) * k); ctx.font = `400 ${fx}px ${d.aj.fx}, sans-serif`; ctx.fillStyle = suave; y += fx * 0.9;
    _lineas(ctx, sl.texto, ancho).slice(0, 10).forEach(l => { y += fx * 1.35; ctx.fillText(l, X, y); });
    // Pie con autor
    const nombre = (marca && marca.nombre) || 'Tu nombre', usuario = (marca && marca.titular) || '';
    let px = X; const py = H - 130;
    if (d.aj.foto) { ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(px + 40, py, 40, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `700 30px ${d.aj.fx}, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(C().ini(nombre), px + 40, py + 1); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; px += 100; }
    if (d.aj.nombre) { ctx.fillStyle = oscuro ? '#F9FAFB' : acc; ctx.font = `700 32px ${d.aj.ft}, serif`; ctx.fillText(nombre, px, py - (d.aj.usuario && usuario ? 4 : -10)); }
    if (d.aj.usuario && usuario) { ctx.fillStyle = suave; ctx.font = `400 24px ${d.aj.fx}, sans-serif`; ctx.fillText(usuario.slice(0, 48), px, py + 32); }
    if (total > 1 && sl.tipo !== 'portada') { ctx.fillStyle = suave; ctx.font = `500 26px ${d.aj.fx}, sans-serif`; ctx.textAlign = 'right'; ctx.fillText(n + ' / ' + total, W - X, 110); ctx.textAlign = 'left'; }
    ctx.fillStyle = tinta; return cv;
  }
  function _cPintarLienzos() {
    const d = _c.doc, todas = _slides(d, true), vis = _slides(d), m = _c.marca;
    const sel = todas[_c.sel] || todas[0], idx = vis.indexOf(vis.find(x => x === sel));
    const big = document.getElementById('tp-cbig'); if (big) _dibujar(big, sel, Math.max(1, vis.findIndex(x => x.tipo === sel.tipo && x.i === sel.i) + 1), vis.length, d, m);
    document.querySelectorAll('.tp-cth canvas').forEach((cv, i) => { const s = todas[i]; _dibujar(cv, s, i + 1, vis.length, d, m); });
    document.querySelectorAll('.tp-cprev canvas').forEach((cv, i) => _dibujar(cv, vis[i], i + 1, vis.length, d, m));
    return idx;
  }
  function _cCampo(lbl, html, sw) { return `<div class="tp-field"><div class="tp-field__h"><span>${lbl}</span>${sw || ''}</div>${html}</div>`; }
  function _sw(on, fn) { return `<label class="cw-sw"><input type="checkbox" ${on ? 'checked' : ''} onchange="${fn}"><i></i></label>`; }
  function _vCarruseles() {
    if (_c.pestana === 'lib') return _cLib();
    const d = _c.doc, todas = _slides(d, true), s = todas[_c.sel] || todas[0];
    const src = `<section class="tp-panel tp-csrc"><span class="ct-seg">${[['texto', 'Desde texto'], ['tema', 'Tema (IA)'], ['url', 'Enlace (IA)']].map(([k, l]) => `<button type="button" class="${_c.fuente === k ? 'on' : ''}" onclick="ContenidoTP.cSet('fuente','${k}',1)">${l}</button>`).join('')}</span>
      ${_c.fuente === 'texto' ? `<textarea class="ct-ta tp-csrc__in" rows="2" placeholder="Pega el texto: cada párrafo (o cada bloque separado por ---) será una lámina; el primero, la portada." oninput="ContenidoTP.cSet('entrada',this.value)">${e(_c.entrada)}</textarea>` : `<input class="ct-in tp-csrc__in" placeholder="${_c.fuente === 'url' ? 'https://… (artículo o video de YouTube)' : 'Ej. 5 errores al pedir una reunión en frío'}" value="${e(_c.entrada)}" oninput="ContenidoTP.cSet('entrada',this.value)">`}
      <button type="button" class="btn btn--primary" ${_c.cargando ? 'disabled' : ''} onclick="ContenidoTP.cGenerar()">${IC.spark} ${_c.cargando ? 'Generando…' : 'Generar carrusel'}</button></section>`;
    let panel = '';
    if (_c.tab === 'contenido') {
      const portada = s.tipo === 'portada', campo = portada ? ['titulo', 'subtitulo'] : ['titulo', 'texto'];
      panel = `<h4 class="tp-ph">Contenido · ${e(portada ? 'Portada' : s.tipo === 'lamina' ? 'Lámina ' + (s.i + 1) : s.tipo === 'resumen' ? 'Resumen' : 'Cierre')}</h4>
        ${_cCampo('Título', `<input class="ct-in" maxlength="90" value="${e(portada ? d.titulo : s.titulo)}" oninput="ContenidoTP.cTxt('${campo[0]}',this.value)">`)}
        ${_cCampo(portada ? 'Subtítulo' : 'Texto', `<textarea class="ct-ta" rows="4" maxlength="400" oninput="ContenidoTP.cTxt('${campo[1]}',this.value)">${e(portada ? d.subtitulo : s.texto)}</textarea>`)}
        ${!portada ? `<button type="button" class="tp-link tp-danger" onclick="ContenidoTP.cOcultar(${_c.sel})">${s.oculta ? 'Mostrar esta lámina' : 'Ocultar esta lámina'}</button>` : ''}`;
    } else if (_c.tab === 'ajustes') {
      const sel = (k, ops) => `<select class="ct-sel tp-w100" onchange="ContenidoTP.cAj('${k}',this.value)">${ops.map(([v, l]) => `<option value="${e(v)}"${d.aj[k] === v ? ' selected' : ''}>${e(l)}</option>`).join('')}</select>`;
      panel = `<h4 class="tp-ph">Ajustes</h4>${_cCampo('Fuente del título', `<div class="tp-row2">${sel('ft', FUENTES)}${sel('wt', [['700', 'Negrita'], ['600', 'Seminegrita'], ['400', 'Normal']])}</div>`)}
        ${_cCampo('Fuente del texto', sel('fx', FUENTES))}${_cCampo('Tamaño de letra', `<span class="ct-seg tp-seg-full">${[['s', 'Pequeña'], ['m', 'Mediana'], ['l', 'Grande']].map(([v, l]) => `<button type="button" class="${d.aj.tam === v ? 'on' : ''}" onclick="ContenidoTP.cAj('tam','${v}')">${l}</button>`).join('')}</span>`)}
        ${[['foto', 'Foto o iniciales'], ['nombre', 'Nombre'], ['usuario', 'Titular'], ['num', 'Número de lámina']].map(([k, l]) => `<div class="tp-swrow"><span>${l}</span>${_sw(d.aj[k], `ContenidoTP.cAj('${k}',this.checked)`)}</div>`).join('')}
        <p class="tp-mute">El nombre y el titular salen de tu marca (Media → Mi marca).</p>`;
    } else {
      panel = `<h4 class="tp-ph">Tema</h4>${_cCampo('Elementos de fondo', `<select class="ct-sel tp-w100" onchange="ContenidoTP.cTema('fondo',this.value)">${FONDOS.map(([v, l]) => `<option value="${v}"${d.tema.fondo === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`, _sw(d.tema.fondoOn, "ContenidoTP.cTema('fondoOn',this.checked)"))}
        ${_cCampo('Paleta de colores', `<div class="tp-pals">${PALETAS.map((p, i) => `<button type="button" class="tp-pal${!d.tema.custom && d.tema.pal === i ? ' on' : ''}" onclick="ContenidoTP.cTema('pal',${i})" aria-label="Paleta ${i + 1}">${p.map(c => `<i style="background:${c}"></i>`).join('')}</button>`).join('')}</div>`)}
        <div class="tp-swrow"><span>Colores propios</span>${_sw(!!d.tema.custom, 'ContenidoTP.cCustom(this.checked)')}</div>
        ${d.tema.custom ? `<div class="tp-row3">${[['acc', 'Principal'], ['txt', 'Texto'], ['bg', 'Fondo']].map(([k, l]) => `<label class="tp-colpick"><input type="color" value="${e(d.tema.custom[k])}" oninput="ContenidoTP.cCol('${k}',this.value)"><span>${l}</span></label>`).join('')}</div>` : ''}`;
    }
    const tabs = [['contenido', 'Contenido'], ['ajustes', 'Ajustes'], ['tema', 'Tema']];
    const tira = todas.map((x, i) => `<div class="tp-cth${i === _c.sel ? ' on' : ''}${x.oculta ? ' is-off' : ''}" onclick="ContenidoTP.cSel(${i})"><canvas></canvas><div class="tp-cth__a">${x.tipo === 'lamina' ? `<button type="button" title="Eliminar" onclick="event.stopPropagation();ContenidoTP.cBorrar(${x.i})">${IC.trash}</button>` : `<button type="button" title="${x.oculta ? 'Mostrar' : 'Ocultar'}" onclick="event.stopPropagation();ContenidoTP.cOcultar(${i})">${x.oculta ? IC.eyeOff : IC.eye}</button>`}</div></div>${x.tipo === 'lamina' && x.i === d.laminas.length - 1 ? `<button type="button" class="tp-cadd" onclick="ContenidoTP.cAnadir()" title="Añadir lámina">${IC.plus}</button>` : ''}`).join('');
    const prev = _c.preview ? `<div class="tp-cprev">${_slides(d).map(() => '<canvas></canvas>').join('')}</div>` : '';
    setTimeout(_cPintarLienzos, 0);
    return `${_iaAviso()}<div class="tp-tabs"><button type="button" class="on">${IC.plus} Crear</button><button type="button" onclick="ContenidoTP.cPestana('lib')">${IC.save} Mis carruseles</button></div>${src}
      ${_c.preview ? `<div class="tp-panel"><div class="tp-panel__h"><h4>Vista previa</h4><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoTP.cSet('preview',false,1)">Salir de la vista previa</button></div>${prev}</div>` : `<div class="tp-cgrid"><div class="tp-cstage"><canvas id="tp-cbig"></canvas></div>
      <div class="tp-panel tp-cpanel"><div class="tp-ptabs">${tabs.map(([k, l]) => `<button type="button" class="${_c.tab === k ? 'on' : ''}" onclick="ContenidoTP.cSet('tab','${k}',1)">${l}</button>`).join('')}<button type="button" onclick="ContenidoTP.cSet('preview',true,1)">Vista previa</button><button type="button" onclick="ContenidoTP.cReset()">Restablecer</button></div>${panel}</div></div>
      <div class="tp-ctira">${tira}</div>`}
      <div class="tp-cfoot"><button type="button" class="btn btn--ghost" onclick="ContenidoTP.cGuardar()">${IC.save} Guardar para después</button><button type="button" class="btn btn--primary" onclick="ContenidoTP.cCrearPost(this)">${IC.pen} Crear post</button><button type="button" class="btn btn--ghost" onclick="ContenidoTP.cPdf(this)">${IC.dl} Descargar PDF</button></div>`;
  }
  function _cLib() {
    const l = _c.lib || [];
    return `<div class="tp-tabs"><button type="button" onclick="ContenidoTP.cPestana('crear')">${IC.plus} Crear</button><button type="button" class="on">${IC.save} Mis carruseles</button></div>
      ${l.length ? `<div class="tp-lib">${l.map((x, i) => `<article class="tp-libc" onclick="ContenidoTP.cAbrir(${i})"><b>${e(x.titulo || 'Sin título')}</b><span>${(x.laminas || []).length + 3} láminas · ${e(x.fecha || '')}</span><button type="button" class="tp-ib" title="Eliminar" onclick="event.stopPropagation();ContenidoTP.cLibBorrar(${i})">${IC.trash}</button></article>`).join('')}</div>`
        : `<div class="tp-empty"><div class="tp-empty__ic">${IC.save}</div><b>Aún no tienes carruseles guardados</b><span>Crea uno y pulsa «Guardar para después».</span></div>`}`;
  }
  function cSet(k, v, pintar) { _c[k] = v; if (pintar) C().pintar(); }
  function cSel(i) { _c.sel = i; C().pintar(); }
  function _cActual() { return _slides(_c.doc, true)[_c.sel]; }
  function cTxt(campo, v) {
    const d = _c.doc, s = _cActual();
    if (s.tipo === 'portada') d[campo === 'titulo' ? 'titulo' : 'subtitulo'] = v;
    else if (s.tipo === 'lamina') d.laminas[s.i][campo] = v;
    else d[s.tipo][campo] = v;
    _cPintarLienzos();
  }
  function cOcultar(i) { const s = _slides(_c.doc, true)[i]; if (s.tipo === 'portada') return; if (s.tipo === 'lamina') _c.doc.laminas[s.i].oculta = !_c.doc.laminas[s.i].oculta; else _c.doc[s.tipo].oculta = !_c.doc[s.tipo].oculta; C().pintar(); }
  function cBorrar(i) { if (_c.doc.laminas.length < 2) { C().toast('Deja al menos una lámina', 'info'); return; } _c.doc.laminas.splice(i, 1); _c.sel = Math.min(_c.sel, _slides(_c.doc, true).length - 1); C().pintar(); }
  function cAnadir() { if (_c.doc.laminas.length >= 15) return; _c.doc.laminas.push({ titulo: 'Lámina ' + (_c.doc.laminas.length + 1), texto: 'Texto de la lámina', oculta: false }); _c.sel = _c.doc.laminas.length; C().pintar(); }
  function cAj(k, v) { _c.doc.aj[k] = v; C().pintar(); }
  function cTema(k, v) { _c.doc.tema[k] = v; if (k === 'pal') _c.doc.tema.custom = null; C().pintar(); }
  function cCustom(on) { const p = PALETAS[_c.doc.tema.pal] || PALETAS[0]; _c.doc.tema.custom = on ? { acc: p[0], txt: p[1], bg: p[2] } : null; C().pintar(); }
  function cCol(k, v) { _c.doc.tema.custom[k] = v; _cPintarLienzos(); }
  function cReset() { _c.doc = _cDoc(); _c.sel = 0; C().pintar(); }
  function cPestana(p) { _c.pestana = p; if (p === 'lib' && !_c.lib) { C().j('/content/prefs/carruseles').then(r => { _c.lib = (r.valor && r.valor.lista) || []; C().pintar(); }).catch(() => { _c.lib = []; C().pintar(); }); } C().pintar(); }
  async function cGenerar() {
    const t = _c.entrada.trim(); if (!t) { C().toast(_c.fuente === 'texto' ? 'Pega el texto del carrusel' : 'Escribe el tema o pega el enlace', 'error'); return; }
    if (_c.fuente === 'texto') {
      const ls = window.ContentKit.laminas(t); if (!ls.length) return;
      const [p, ...resto] = ls; _c.doc.titulo = p.titulo; _c.doc.subtitulo = p.cuerpo || '';
      const fin = resto.length > 2 && ls[ls.length - 1].tipo === 'cierre' ? resto.pop() : null;
      _c.doc.laminas = (resto.length ? resto : [{ titulo: 'Lámina 1', cuerpo: '' }]).map(x => ({ titulo: x.titulo, texto: x.cuerpo, oculta: false }));
      if (fin) _c.doc.cierre = { titulo: fin.titulo, texto: fin.cuerpo, oculta: false };
      _c.sel = 0; C().pintar(); C().toast('Carrusel creado con ' + (ls.length) + ' láminas'); return;
    }
    _c.cargando = true; C().pintar();
    try {
      const r = await _iaPide({ accion: 'carrusel', ...(_c.fuente === 'url' ? { url: t } : { tema: t }) });
      const d = _c.doc; d.titulo = r.titulo || d.titulo; d.subtitulo = r.subtitulo || ''; d.laminas = (r.laminas || []).map(x => ({ titulo: x.titulo, texto: x.texto, oculta: false })); if (!d.laminas.length) d.laminas = _cDoc().laminas;
      d.resumen = { titulo: 'En resumen', texto: r.resumen || '', oculta: !r.resumen }; d.cierre = { titulo: '¿Te sirvió?', texto: r.cierre || '', oculta: !r.cierre }; _c.sel = 0;
    } catch (_) {} finally { _c.cargando = false; C().pintar(); }
  }
  async function _cPdfBytes() {
    const d = _c.doc, vis = _slides(d), pags = [], cv = document.createElement('canvas');
    for (let i = 0; i < vis.length; i++) {
      _dibujar(cv, vis[i], i + 1, vis.length, d, _c.marca);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
      pags.push({ w: W, h: H, jpeg: new Uint8Array(await blob.arrayBuffer()) });
    }
    return window.ContentKit.pdf(pags);
  }
  const _nombrePdf = () => (_c.doc.titulo || 'carrusel').toLowerCase().normalize('NFD').replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').slice(0, 50) + '.pdf';
  async function cPdf(btn) {
    if (btn) btn.disabled = true;
    try { const b = new Blob([await _cPdfBytes()], { type: 'application/pdf' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = _nombrePdf(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    catch (err) { C().toast('No se pudo crear el PDF: ' + err.message, 'error'); } finally { if (btn) btn.disabled = false; }
  }
  async function cCrearPost(btn) {
    if (btn) btn.disabled = true;
    try {
      const fd = new FormData(); fd.append('files', new Blob([await _cPdfBytes()], { type: 'application/pdf' }), _nombrePdf()); if (C().f.client) fd.append('client_id', C().f.client); fd.append('carpeta', 'Carruseles');
      const r = await apiFetch((typeof API !== 'undefined' ? API : '/api') + '/content/media', { method: 'POST', body: fd }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Error al subir');
      (j.media || []).forEach(m => C().D.media.unshift(m));
      const txt = [_c.doc.titulo, _c.doc.subtitulo].filter(Boolean).join('\n\n');
      _aEscribir(txt, 'linkedin', (j.media || []).map(m => m.id));
      C().toast('El carrusel quedó adjunto como documento PDF');
    } catch (err) { C().toast(err.message, 'error'); } finally { if (btn) btn.disabled = false; }
  }
  async function cGuardar() {
    try {
      const r = await C().j('/content/prefs/carruseles'); const l = (r.valor && r.valor.lista) || [];
      const doc = JSON.parse(JSON.stringify(_c.doc)); if (!doc.id) doc.id = 'k' + Date.now().toString(36); _c.doc.id = doc.id; doc.fecha = new Date().toLocaleDateString('es-PE');
      const i = l.findIndex(x => x.id === doc.id); if (i >= 0) l[i] = doc; else l.unshift(doc);
      _c.lib = (await C().post('/content/prefs/carruseles', { valor: { lista: l.slice(0, 40) } }, 'PUT')).valor.lista; C().toast('Carrusel guardado en «Mis carruseles»');
    } catch (err) { C().toast(err.message, 'error'); }
  }
  function cAbrir(i) { _c.doc = JSON.parse(JSON.stringify(_c.lib[i])); _c.sel = 0; _c.pestana = 'crear'; C().pintar(); }
  async function cLibBorrar(i) { const l = _c.lib.slice(); l.splice(i, 1); try { _c.lib = (await C().post('/content/prefs/carruseles', { valor: { lista: l } }, 'PUT')).valor.lista; C().pintar(); } catch (err) { C().toast(err.message, 'error'); } }

  // ═══════════════ MEDIA: infografías con tu marca (como «Infographics» de Taplio) + Mi marca ═══════════════
  const PLANTILLAS = [['pasos', 'Pasos', 'Un proceso numerado de 3 a 6 pasos.'], ['numero', 'Gran número', 'Una cifra que lo dice todo, con contexto.'], ['barras', 'Gráfico de barras', 'Compara hasta 6 valores.'], ['antes', 'Antes / después', 'Dos columnas para contrastar.']];
  const PAL_INF = [['Clásico de tu marca', null], ['Naranja sobre crema', ['#E4572E', '#1F1A17', '#F6F1EA']], ['Azul sobre negro', ['#7C9CFF', '#F5F5F5', '#111216']], ['Amarillo sobre negro', ['#FFD43B', '#FFFDF2', '#121212']], ['Rosa sobre crema', ['#E5357A', '#1D1D1F', '#F5F1EA']], ['Ámbar sobre verde', ['#F3B33D', '#F2F7F4', '#0E3B33']], ['Azul sobre azul', ['#2D6BE4', '#0F1A3A', '#EEF3FF']]];
  let _m = null;
  async function _mCarga() {
    const cid = Number(C().f.client) || 0;
    if (!_m || _m.cid !== cid) _m = { cid, marca: null, pl: '', estilo: 'clasico', pal: 0, datos: {} };
    try { _m.marca = (await C().j('/content/prefs/marca:' + cid)).valor || {}; } catch (_) { _m.marca = {}; }
  }
  const _mDef = { pasos: { titulo: 'Un post que la gente *responde*', sub: 'Lo que tienen en común 223 posts virales.', items: 'Gancho: una línea que frena el scroll\nLínea 2: el motivo para abrir «ver más»\nCuerpo: una idea, con tus cifras\nCierre: una razón clara para responder' }, numero: { titulo: 'Vistas medianas por post', sub: 'mientras el promedio es 3.386', num: '367', items: '12.000 posts analizados\nEl 60 % de las vistas viene de 10 posts\nTu post típico rinde menos que el promedio' }, barras: { titulo: 'Interacción por *tamaño* de cuenta', sub: 'Cuentas con 1–5K seguidores rinden más.', items: '<1K: 1,7\n1–5K: 2,2\n5–10K: 1,8\n10–50K: 1,5\n50K+: 0,6' }, antes: { titulo: 'Solo texto vs *una imagen*', sub: '', items: 'Solo texto | Una imagen\n320 vistas | 1.200 vistas\n2 comentarios | 9 comentarios\nPasa desapercibido | Frena el scroll' } };
  function _mPal() { const p = PAL_INF[_m.pal][1], mk = _m.marca || {}; return p || [mk.primario || '#00804C', mk.secundario || '#101828', mk.fondo || '#FBFBFB']; }
  function _mDibujar(cv) {
    const ctx = cv.getContext('2d'); cv.width = W; cv.height = H;
    const [acc, txt0, bg0] = _mPal(), estilo = _m.estilo, oscuro = estilo === 'grotesk', bg = oscuro ? '#111216' : estilo === 'editorial' ? '#F4EEE5' : bg0, txt = oscuro ? '#F5F5F5' : txt0;
    const d = Object.assign({}, _mDef[_m.pl], _m.datos[_m.pl] || {}), X = 90, ff = estilo === 'editorial' ? 'Georgia, serif' : 'Inter, sans-serif';
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (estilo === 'clasico') { ctx.fillStyle = acc; ctx.globalAlpha = 0.12; ctx.beginPath(); ctx.arc(W - 40, 120, 300, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(80, H - 60, 200, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    if (estilo === 'editorial') { ctx.fillStyle = txt; ctx.fillRect(X, 90, W - 2 * X, 3); }
    // Título con *palabra* resaltada
    let y = 210; const fs = 76; ctx.font = `${estilo === 'editorial' ? 400 : 800} ${fs}px ${ff}`; ctx.textBaseline = 'alphabetic';
    const partes = String(d.titulo || '').split(/(\*[^*]+\*)/).filter(Boolean); let x = X;
    partes.forEach(p => { const hl = /^\*.*\*$/.test(p), t = p.replace(/\*/g, ''); t.split(/(\s+)/).forEach(w => { const ww = ctx.measureText(w).width; if (x + ww > W - X && w.trim()) { x = X; y += fs * 1.12; } ctx.fillStyle = hl ? acc : txt; ctx.fillText(w, x, y); x += ww; }); });
    y += 60; ctx.font = `400 34px ${ff}`; ctx.fillStyle = oscuro ? '#B8BCC6' : '#667085'; if (d.sub) { ctx.fillText(String(d.sub).slice(0, 70), X, y); y += 40; }
    const items = String(d.items || '').split('\n').map(s => s.trim()).filter(Boolean);
    y += 40;
    if (_m.pl === 'pasos') items.slice(0, 6).forEach((it, i) => { ctx.fillStyle = oscuro ? '#1E2027' : estilo === 'editorial' ? 'transparent' : '#EEF0F3'; if (estilo === 'editorial') { ctx.strokeStyle = txt; ctx.lineWidth = 2; ctx.strokeRect(X + 90, y, W - 2 * X - 90, 110); } else ctx.fillRect(X + 90, y, W - 2 * X - 90, 110); ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(X + 40, y + 55, 34, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `700 34px ${ff}`; ctx.textAlign = 'center'; ctx.fillText(String(i + 1), X + 40, y + 67); ctx.textAlign = 'left'; ctx.fillStyle = txt; ctx.font = `500 34px ${ff}`; ctx.fillText(it.slice(0, 48), X + 120, y + 67); y += 140; });
    if (_m.pl === 'numero') { ctx.fillStyle = acc; ctx.font = `800 300px ${ff}`; ctx.fillText(String(d.num || '0').slice(0, 6), X - 10, y + 250); y += 330; items.slice(0, 3).forEach((it, i) => { const cw = (W - 2 * X - 40) / 3; ctx.strokeStyle = oscuro ? '#2A2D36' : '#E4E7EC'; ctx.lineWidth = 2; ctx.strokeRect(X + i * (cw + 20), y, cw, 170); ctx.fillStyle = txt; ctx.font = `500 28px ${ff}`; _lineas(ctx, it, cw - 40).slice(0, 4).forEach((l, k) => ctx.fillText(l, X + i * (cw + 20) + 20, y + 50 + k * 36)); }); }
    if (_m.pl === 'barras') { const vals = items.slice(0, 6).map(it => { const [l, v] = it.split(':'); return { l: (l || '').trim(), v: parseFloat(String(v || '0').replace(',', '.')) || 0 }; }); const mx = Math.max(1, ...vals.map(v => v.v)), bh = 520, bw = (W - 2 * X) / Math.max(1, vals.length); vals.forEach((v, i) => { const h = v.v / mx * bh, bx = X + i * bw + bw * 0.15; ctx.fillStyle = v.v === mx ? acc : (oscuro ? '#3A3F4D' : '#C9D0DC'); ctx.fillRect(bx, y + bh - h, bw * 0.7, h); ctx.fillStyle = txt; ctx.font = `700 30px ${ff}`; ctx.textAlign = 'center'; ctx.fillText(String(v.v).replace('.', ','), bx + bw * 0.35, y + bh - h - 16); ctx.font = `400 26px ${ff}`; ctx.fillText(v.l.slice(0, 10), bx + bw * 0.35, y + bh + 40); ctx.textAlign = 'left'; }); }
    if (_m.pl === 'antes') { const filas = items.map(it => it.split('|').map(s => s.trim())), cw = (W - 2 * X - 30) / 2; [0, 1].forEach(c => { const cx = X + c * (cw + 30); ctx.fillStyle = c ? acc : (oscuro ? '#1E2027' : '#EEF0F3'); ctx.globalAlpha = c ? 0.12 : 1; ctx.fillRect(cx, y, cw, 640); ctx.globalAlpha = 1; if (c) { ctx.strokeStyle = acc; ctx.lineWidth = 3; ctx.strokeRect(cx, y, cw, 640); } filas.slice(0, 6).forEach((f, k) => { ctx.fillStyle = k === 0 ? (c ? acc : txt) : txt; ctx.font = `${k === 0 ? 700 : 400} ${k === 0 ? 36 : 30}px ${ff}`; ctx.fillText(String(f[c] || '').slice(0, 26), cx + 30, y + 70 + k * 100); }); }); }
    // Pie con el autor
    const mk = _m.marca || {}, nom = mk.nombre || 'Tu nombre', tit = mk.titular || mk.empresa || '';
    ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(X + 32, H - 100, 32, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `700 24px ${ff}`; ctx.textAlign = 'center'; ctx.fillText(C().ini(nom), X + 32, H - 92); ctx.textAlign = 'left';
    ctx.fillStyle = txt; ctx.font = `700 26px ${ff}`; ctx.fillText(nom, X + 80, H - 104); ctx.fillStyle = oscuro ? '#B8BCC6' : '#667085'; ctx.font = `400 22px ${ff}`; ctx.fillText(tit.slice(0, 70), X + 80, H - 72);
    return cv;
  }
  function _vMedia() {
    if (!_m.pl) {
      const mk = _m.marca || {};
      setTimeout(() => document.querySelectorAll('.tp-tplc canvas').forEach((cv, i) => { const ant = _m.pl; _m.pl = PLANTILLAS[i][0]; _mDibujar(cv); _m.pl = ant; }), 0);
      return `<div class="tp-mhero"><div><h3>Crea un visual para tu post</h3><p>Una infografía en la que escribes tú, con los colores de tu marca.</p></div><button type="button" class="tp-brand" onclick="ContenidoTP.mMarca()"><span class="tp-brand__dots"><i style="background:${e(mk.primario || '#00804C')}"></i><i style="background:${e(mk.secundario || '#101828')}"></i></span>${e(mk.empresa || mk.nombre || 'Mi marca')}</button></div>
        <section class="tp-panel"><div class="tp-panel__h"><div><h4>Infografías <span class="tp-badge-ok">Ilimitadas</span></h4><p>Una página que explica una cifra, unos pasos, una comparación o un gráfico.</p></div></div>
        <div class="tp-tpls">${PLANTILLAS.map(([k, n, dsc]) => `<button type="button" class="tp-tplc" onclick="ContenidoTP.mPlantilla('${k}')"><canvas></canvas><b>${n}</b><span>${dsc}</span></button>`).join('')}</div></section>
        <section class="tp-panel tp-panel--soft"><h4>Imágenes con IA</h4><p class="tp-mute">Tú en una escena que acompaña al post (en tu escritorio, en un escenario, sosteniendo una cifra…). Necesita un servicio de imágenes aparte de Claude: queda para cuando se conecte uno.</p></section>`;
    }
    const d = Object.assign({}, _mDef[_m.pl], _m.datos[_m.pl] || {}), nm = PLANTILLAS.find(x => x[0] === _m.pl);
    setTimeout(() => { const cv = document.getElementById('tp-mbig'); if (cv) _mDibujar(cv); }, 0);
    const campo = (k, l, ta, ph) => `<div class="tp-field"><div class="tp-field__h"><span>${l}</span></div>${ta ? `<textarea class="ct-ta" rows="${ta}" placeholder="${e(ph || '')}" oninput="ContenidoTP.mDato('${k}',this.value)">${e(d[k] || '')}</textarea>` : `<input class="ct-in" value="${e(d[k] || '')}" placeholder="${e(ph || '')}" oninput="ContenidoTP.mDato('${k}',this.value)">`}</div>`;
    const ayuda = { pasos: 'Un paso por línea (de 3 a 6).', numero: 'Hasta 3 datos de apoyo, uno por línea.', barras: 'Una barra por línea: «etiqueta: valor».', antes: 'Primera línea: los dos títulos separados por «|». Luego una fila por línea: «antes | después».' }[_m.pl];
    return `<div class="tp-medit"><div class="tp-medit__l"><button type="button" class="tp-back" onclick="ContenidoTP.mPlantilla('')">← ${e(nm[1])}</button><p class="tp-mute">${e(nm[2])}</p><div class="tp-mstage"><canvas id="tp-mbig"></canvas></div><p class="tp-mute">En el título, escribe *así* la palabra que quieras resaltar.</p></div>
      <div class="tp-medit__r"><section class="tp-panel"><h4>Texto</h4>${campo('titulo', 'Título', 0)}${campo('sub', 'Subtítulo', 0)}${_m.pl === 'numero' ? campo('num', 'Número', 0) : ''}${campo('items', 'Contenido', 6)}<p class="tp-mute">${ayuda}</p></section>
      <section class="tp-panel"><div class="tp-panel__h"><h4>Colores</h4><button type="button" class="tp-link" onclick="ContenidoTP.mMarca()">Editar marca</button></div>
        <div class="tp-infpals">${PAL_INF.map(([n, p], i) => { const c = p || [(_m.marca || {}).primario || '#00804C', (_m.marca || {}).secundario || '#101828', (_m.marca || {}).fondo || '#FBFBFB']; return `<button type="button" class="tp-infpal${_m.pal === i ? ' on' : ''}" title="${e(n)}" onclick="ContenidoTP.mSet('pal',${i})">${c.map(x => `<i style="background:${x}"></i>`).join('')}</button>`; }).join('')}</div>
        <h5 class="tp-h5">Estilo</h5><span class="ct-seg tp-seg-full">${[['clasico', 'Clásico'], ['grotesk', 'Grotesk'], ['editorial', 'Editorial']].map(([k, l]) => `<button type="button" class="${_m.estilo === k ? 'on' : ''}" onclick="ContenidoTP.mSet('estilo','${k}')">${l}</button>`).join('')}</span></section></div></div>
      <div class="tp-cfoot"><button type="button" class="btn btn--ghost" onclick="ContenidoTP.mPlantilla('')">Volver a las plantillas</button><button type="button" class="btn btn--ghost" onclick="ContenidoTP.mDescargar()">${IC.dl} Descargar</button><button type="button" class="btn btn--primary" onclick="ContenidoTP.mAPost(this)">${IC.pen} Añadir a un post nuevo</button></div>`;
  }
  function mPlantilla(k) { _m.pl = k; C().pintar(); }
  function mSet(k, v) { _m[k] = v; C().pintar(); }
  function mDato(k, v) { (_m.datos[_m.pl] = _m.datos[_m.pl] || {})[k] = v; const cv = document.getElementById('tp-mbig'); if (cv) _mDibujar(cv); }
  function mDescargar() { const cv = _mDibujar(document.createElement('canvas')); const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'infografia-' + _m.pl + '.png'; a.click(); }
  async function mAPost(btn) {
    if (btn) btn.disabled = true;
    try {
      const cv = _mDibujar(document.createElement('canvas')), blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const fd = new FormData(); fd.append('files', blob, 'infografia-' + _m.pl + '.png'); if (C().f.client) fd.append('client_id', C().f.client); fd.append('carpeta', 'Infografías');
      const r = await apiFetch((typeof API !== 'undefined' ? API : '/api') + '/content/media', { method: 'POST', body: fd }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Error al subir');
      (j.media || []).forEach(m => C().D.media.unshift(m)); _aEscribir('', 'linkedin', (j.media || []).map(m => m.id)); C().toast('Infografía adjunta al post');
    } catch (err) { C().toast(err.message, 'error'); } finally { if (btn) btn.disabled = false; }
  }
  function mMarca() {
    const mk = _m ? (_m.marca || {}) : {}, cid = _m ? _m.cid : 0;
    _modal('Tu marca · ' + e(cid ? C().cliName(cid) : 'cuenta personal'), `<p class="tp-mute">Va en cada infografía y carrusel que crees.</p>
      <div class="tp-row2"><label class="ct-lbl">Tu nombre<input id="tp-mk-n" class="ct-in" maxlength="80" value="${e(mk.nombre || '')}" placeholder="Como aparece en LinkedIn"></label><label class="ct-lbl">Empresa<input id="tp-mk-e" class="ct-in" maxlength="80" value="${e(mk.empresa || '')}"></label></div>
      <label class="ct-lbl">Titular<input id="tp-mk-t" class="ct-in" maxlength="160" value="${e(mk.titular || '')}" placeholder="Ej. Fundadora · Prospección B2B"></label>
      <div class="ct-lbl">Colores<div class="tp-row3">${[['p', 'Principal', mk.primario || '#00804C'], ['s', 'Secundario', mk.secundario || '#101828'], ['f', 'Fondo', mk.fondo || '#FBFBFB']].map(([k, l, v]) => `<label class="tp-colpick"><input id="tp-mk-${k}" type="color" value="${e(v)}"><span>${l}</span></label>`).join('')}</div></div>`,
      `<button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoTP.mMarcaOk(${cid})">Guardar</button>`);
  }
  async function mMarcaOk(cid) {
    const v = id => (document.getElementById(id) || {}).value || '';
    try {
      const r = await C().post('/content/prefs/marca:' + cid, { valor: { nombre: v('tp-mk-n'), empresa: v('tp-mk-e'), titular: v('tp-mk-t'), primario: v('tp-mk-p'), secundario: v('tp-mk-s'), fondo: v('tp-mk-f') } }, 'PUT');
      if (_m) _m.marca = r.valor; if (_c) _c.marca = r.valor; _cerrarModal(); C().pintar(); C().toast('Marca guardada');
    } catch (err) { C().toast(err.message, 'error'); }
  }

  // ═══════════════ MI PERFIL en 4 pasos (como «My Profile» de Taplio) ═══════════════
  const INDUSTRIAS = ['Marketing y publicidad', 'Software', 'Servicios de TI', 'Consultoría', 'Ventas y desarrollo de negocio', 'Recursos humanos y selección', 'Formación y coaching', 'Servicios financieros', 'Inmobiliaria', 'Construcción', 'Salud', 'Educación', 'Comercio electrónico', 'Retail', 'Logística', 'Industria y manufactura', 'Legal', 'Turismo y hostelería', 'Alimentación', 'Medios y contenido', 'Energía', 'Sin ánimo de lucro', 'Otra'];
  const PASOS = [['Sobre ti', 'Quién eres'], ['Tono de voz', 'Cómo suenas'], ['Pilares', 'De qué escribes'], ['Audiencia', 'Quién te lee']];
  let _pf = null;
  async function _pfCarga() { try { const r = await C().j('/content/voice'); _pf = { v: r.voz || {}, pasos: r.pasos || [], paso: _pf ? _pf.paso : 0, edit: -1, sucio: false }; } catch (err) { _pf = { v: {}, pasos: [], paso: 0, edit: -1 }; throw err; } await _iaEstado(); }
  function _pfPrev() {
    const v = _pf.v, ej = (v.ejemplos || [])[0];
    if (ej) return e(ej.slice(0, 600)) + (ej.length > 600 ? '…' : '');
    const largo = { corto: 'Corto', medio: 'Medio', largo: 'Largo' }[v.largo_post] || '';
    return `<em class="tp-mute">Añade uno de tus mejores posts abajo y aquí verás cómo escribirá Nova con tu voz${largo ? ' (' + largo.toLowerCase() + ')' : ''}.</em>`;
  }
  function _vPerfil() {
    const v = _pf.v, p = _pf.paso, hechos = (_pf.pasos || []).filter(Boolean).length;
    const step = PASOS.map(([t, s], i) => `<button type="button" class="tp-step${i === p ? ' on' : ''}${_pf.pasos[i] ? ' ok' : ''}" onclick="ContenidoTP.pfPaso(${i})"><i>${_pf.pasos[i] && i !== p ? '✓' : i + 1}</i><span><b>${t}</b><small>${s}</small></span></button>`).join('');
    const ta = (k, l, max, rows, ph) => `<div class="tp-field"><div class="tp-field__h"><span>${l}</span></div><textarea class="ct-ta" rows="${rows || 3}" maxlength="${max}" placeholder="${e(ph || '')}" oninput="ContenidoTP.pfSet('${k}',this.value,this)">${e(v[k] || '')}</textarea><div class="tp-cnt"><span></span><span>${(v[k] || '').length}/${max}</span></div></div>`;
    const inp = (k, l, ph) => `<div class="tp-field"><div class="tp-field__h"><span>${l}</span></div><input class="ct-in" maxlength="160" value="${e(v[k] || '')}" placeholder="${e(ph || '')}" oninput="ContenidoTP.pfSet('${k}',this.value)"></div>`;
    const seg = (k, ops) => `<span class="ct-seg">${ops.map(([x, l]) => `<button type="button" class="${v[k] === x ? 'on' : ''}" onclick="ContenidoTP.pfSet('${k}','${x}',null,1)">${l}</button>`).join('')}</span>`;
    let cuerpo = '';
    if (p === 0) cuerpo = `<h3>Sobre ti</h3><p class="tp-mute">Estos datos guían cada idea y cada post que se escribe con tu voz.</p><div class="tp-row2">${inp('cargo', 'Cargo', 'Ej. Fundadora y estratega de outbound B2B')}${inp('empresa', 'Empresa', 'Ej. NovaCentrax')}</div>
      <div class="tp-field"><div class="tp-field__h"><span>Industria</span></div><select class="ct-sel tp-w100" onchange="ContenidoTP.pfSet('industria',this.value)"><option value="">Elige tu industria</option>${INDUSTRIAS.map(x => `<option${v.industria === x ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
      ${ta('nicho', 'A qué te dedicas / de qué hablas', 800, 2, 'Ej. Prospección B2B para agencias y consultoras')}${ta('about', 'Sobre ti', 800, 3, 'Tu trayectoria y lo que te hace distinta')}${ta('contexto', 'Contexto adicional (opcional)', 2000, 3, 'Clientes, resultados, historias que puedes contar…')}`;
    else if (p === 1) cuerpo = `<h3>Tono de voz</h3><p class="tp-mute">Tus posts deben sonar a ti, no a una IA genérica.</p><div class="tp-two"><div>
      <div class="tp-opt"><div><b>Idioma</b><small>¿En qué idioma publicas?</small></div><select class="ct-sel" onchange="ContenidoTP.pfSet('idioma',this.value)">${[['es', 'Español'], ['en', 'Inglés (EE. UU.)'], ['en-GB', 'Inglés (Reino Unido)'], ['fr', 'Francés'], ['de', 'Alemán'], ['pt', 'Portugués'], ['it', 'Italiano'], ['ca', 'Catalán']].map(([x, l]) => `<option value="${x}"${(v.idioma || 'es') === x ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="tp-opt"><div><b>Largo de las frases</b><small>Cortas: más ritmo. Largas: más detalle.</small></div>${seg('largo_frase', [['cortas', 'Cortas'], ['normales', 'Normales'], ['largas', 'Largas']])}</div>
      <div class="tp-opt tp-opt--col"><div><b>Largo del post</b><small>Cuánto detalle sueles dar.</small></div><div class="tp-cards4">${[['corto', 'Corto', 'Menos de 400'], ['medio', 'Medio', '400–1.200'], ['largo', 'Largo', '1.200–3.000'], ['variado', 'Variado', 'Depende']].map(([x, l, s]) => `<button type="button" class="tp-c4${v.largo_post === x ? ' on' : ''}" onclick="ContenidoTP.pfSet('largo_post','${x}',null,1)"><b>${l}</b><small>${s} caracteres</small></button>`).join('')}</div></div>
      <div class="tp-opt"><div><b>Emojis</b><small>¿Usas emojis?</small></div>${seg('emojis', [['nunca', 'Nunca'], ['pocos', 'Pocos'], ['a veces', 'A veces'], ['muchos', 'Muchos']])}</div>
      ${ta('tono', 'Cómo escribes', 700, 2, 'Ej. Directo, cercano, sin jerga; algo de humor')}${ta('estilo', 'Guía de estilo', 700, 3, 'Reglas propias: cómo empiezas, qué palabras usas, cómo cierras…')}${ta('evitar', 'Nunca debe aparecer', 700, 2, 'Ej. «Sinergia», promesas exageradas')}
      <div class="tp-field"><div class="tp-field__h"><span>Uno de tus mejores posts</span></div><textarea class="ct-ta" rows="5" maxlength="3000" placeholder="Pega aquí un post tuyo que funcionó: es lo que más ayuda a imitar tu estilo." oninput="ContenidoTP.pfEjemplo(this.value)">${e((v.ejemplos || [])[0] || '')}</textarea></div>
      </div><aside class="tp-pv"><h5 class="tp-h5">Vista previa</h5><div class="tp-pvcard"><header><span class="tp-av">${e(C().ini(v.cargo || 'Tú'))}</span><div><b>${e(((_c && _c.marca) || {}).nombre || 'Tú')}</b><small>ahora · 🌐</small></div></header><div class="tp-pvtxt">${_pfPrev()}</div></div></aside></div>`;
    else if (p === 2) {
      const ps = v.pilares_det && v.pilares_det.length ? v.pilares_det : (v.pilares || []).map(n => ({ nombre: n, descripcion: '' }));
      cuerpo = `<h3>Pilares de contenido</h3><p class="tp-mute">Los temas a los que vuelve cada uno de tus posts. Ajústalos a lo que quieres que se te conozca.</p>
        ${ps.map((x, i) => _pf.edit === i ? `<div class="tp-item tp-item--edit"><div class="tp-field"><div class="tp-field__h"><span>Nombre del pilar</span></div><input id="tp-pn" class="ct-in" maxlength="80" value="${e(x.nombre)}"></div><div class="tp-field"><div class="tp-field__h"><span>Descripción</span></div><textarea id="tp-pd" class="ct-ta" rows="2" maxlength="250">${e(x.descripcion)}</textarea></div><div class="tp-item__f"><button type="button" class="tp-ib tp-danger" onclick="ContenidoTP.pfLista('pilares_det','del',${i})">${IC.trash}</button><span></span><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoTP.pfEdit(-1)">Cancelar</button><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoTP.pfLista('pilares_det','ok',${i})">Guardar</button></div></div>`
          : `<div class="tp-item"><span class="tp-item__ic">⚑</span><div><b>${e(x.nombre)}</b><small>${e(x.descripcion || 'Sin descripción')}</small></div><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoTP.pfEdit(${i})">${IC.edit} Editar</button><button type="button" class="tp-ib tp-danger" onclick="ContenidoTP.pfLista('pilares_det','del',${i})">${IC.trash}</button></div>`).join('')}
        ${ps.length < 8 ? `<button type="button" class="tp-additem" onclick="ContenidoTP.pfLista('pilares_det','add')">${IC.plus} Añadir un pilar</button>` : ''}`;
    } else {
      const as = v.audiencias_det || [];
      cuerpo = `<h3>Audiencia</h3><p class="tp-mute">A quién quieres llegar y qué le preocupa. Así cada post le habla a alguien concreto.</p><div class="tp-two"><div>
        ${as.map((x, i) => _pf.edit === i ? `<div class="tp-item tp-item--edit"><div class="tp-field"><div class="tp-field__h"><span>Escribes para</span></div><input id="tp-pn" class="ct-in" maxlength="80" value="${e(x.rol)}" placeholder="Ej. Fundadores de agencias"></div><div class="tp-field"><div class="tp-field__h"><span>para ayudarles a</span></div><textarea id="tp-pd" class="ct-ta" rows="2" maxlength="250" placeholder="Ej. conseguir reuniones con clientes nuevos">${e(x.dolor)}</textarea></div><div class="tp-item__f"><button type="button" class="tp-ib tp-danger" onclick="ContenidoTP.pfLista('audiencias_det','del',${i})">${IC.trash}</button><span></span><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoTP.pfEdit(-1)">Cancelar</button><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoTP.pfLista('audiencias_det','ok',${i})">Guardar</button></div></div>`
          : `<div class="tp-item"><span class="tp-item__ic">👥</span><div><span class="tp-mute">Escribes para</span> <b>${e(x.rol)}</b><br><span class="tp-mute">para ayudarles a</span> <b>${e(x.dolor || '…')}</b></div><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoTP.pfEdit(${i})">${IC.edit} Editar</button><button type="button" class="tp-ib tp-danger" onclick="ContenidoTP.pfLista('audiencias_det','del',${i})">${IC.trash}</button></div>`).join('')}
        ${as.length < 8 ? `<button type="button" class="tp-additem" onclick="ContenidoTP.pfLista('audiencias_det','add')">${IC.plus} Añadir una audiencia</button>` : ''}</div>
        <aside class="tp-panel tp-aud"><h4>Tu audiencia ideal</h4><div class="tp-aud__r"><span>Rol</span><b>${e(as.map(x => x.rol).join(', ') || '—')}</b></div><div class="tp-aud__r"><span>Industria</span><b>${e(v.industria || '—')}</b></div><div class="tp-aud__r"><span>Qué buscan</span><b>${e(as.map(x => x.dolor).filter(Boolean).join(' · ') || '—')}</b></div></aside></div>`;
    }
    return `<div class="tp-prof"><aside class="tp-prof__s"><h5>Configura tu perfil</h5><div class="tp-ring"><b>${hechos}/4</b><span>pasos completos</span></div>${step}</aside>
      <section class="tp-prof__b">${cuerpo}<footer class="tp-prof__f"><button type="button" class="btn btn--ghost" ${p ? '' : 'disabled'} onclick="ContenidoTP.pfPaso(${p - 1})">← Atrás</button><span></span>${p < 3 ? `<button type="button" class="tp-link" onclick="ContenidoTP.pfPaso(${p + 1})">Saltar</button>` : ''}<button type="button" class="btn btn--primary" onclick="ContenidoTP.pfGuardar(${p < 3 ? p + 1 : -1})">${p < 3 ? 'Guardar y seguir →' : 'Guardar y terminar'}</button></footer></section></div>`;
  }
  function pfSet(k, v, el, pintar) { _pf.v[k] = v; _pf.sucio = true; if (el) { const c = el.parentNode.querySelector('.tp-cnt span:last-child'); if (c) c.textContent = v.length + '/' + el.maxLength; } if (pintar) C().pintar(); }
  function pfEjemplo(v) { const ej = (_pf.v.ejemplos || []).slice(); ej[0] = v; _pf.v.ejemplos = ej.filter((x, i) => i === 0 || x); _pf.sucio = true; const pv = document.querySelector('.tp-pvtxt'); if (pv) pv.innerHTML = _pfPrev(); }
  function pfEdit(i) { _pf.edit = i; C().pintar(); }
  function pfLista(k, op, i) {
    const l = (_pf.v[k] || (k === 'pilares_det' ? (_pf.v.pilares || []).map(n => ({ nombre: n, descripcion: '' })) : [])).slice(), a = k === 'pilares_det' ? 'nombre' : 'rol', b = k === 'pilares_det' ? 'descripcion' : 'dolor';
    if (op === 'add') { l.push({ [a]: k === 'pilares_det' ? 'Nuevo pilar' : 'Nueva audiencia', [b]: '' }); _pf.edit = l.length - 1; }
    else if (op === 'del') { l.splice(i, 1); _pf.edit = -1; }
    else { const n = (document.getElementById('tp-pn') || {}).value.trim(); if (!n) { C().toast('Escribe el nombre', 'error'); return; } l[i] = { [a]: n, [b]: (document.getElementById('tp-pd') || {}).value.trim() }; _pf.edit = -1; }
    _pf.v[k] = l; _pf.sucio = true; C().pintar();
  }
  function pfPaso(i) { if (i < 0 || i > 3) return; _pf.paso = i; _pf.edit = -1; C().pintar(); }
  async function pfGuardar(sig) {
    try { const r = await C().post('/content/voice', _pf.v, 'PUT'); _pf.v = r.voz; _pf.pasos = r.pasos; _pf.sucio = false; if (sig >= 0) _pf.paso = sig; C().pintar(); C().toast(sig >= 0 ? 'Guardado' : 'Perfil guardado'); }
    catch (err) { C().toast(err.message, 'error'); }
  }

  // ═══════════════ MENÚ DE IA del compositor (Mejorar, Acortar, Gramática, Emojis, Gancho, CTA, Casual, Formal, Ampliar, Seguir escribiendo) ═══════════════
  const IA_MENU = [['mejorar', 'Mejorar'], ['acortar', 'Acortar'], ['gramatica', 'Corregir gramática'], ['emojis', 'Añadir emojis'], null, ['gancho', 'Gancho'], ['cta', 'Llamado a la acción'], ['casual', 'Más cercano'], ['formal', 'Más formal'], ['ampliar', 'Ampliar'], ['continuar', 'Seguir escribiendo']];
  let _iaPrev = null;
  async function iaMenu(btn) {
    await _iaEstado();
    const w = C().w; if (!w || !(w.texto || '').trim()) { C().toast('Escribe algo primero y la IA lo trabaja', 'info'); return; }
    C().pop(btn, `<div class="cw-mh">Sobre todo el post${_ia.activa ? '' : ' · falta la clave de IA'}</div>${IA_MENU.map(x => x ? `<button type="button" class="cw-mi cw-mi--opt" onclick="ContenidoTP.iaHacer('${x[0]}')"><span><b>${x[1]}</b></span></button>` : '<div class="tp-msep"></div>').join('')}${_iaPrev ? '<div class="tp-msep"></div><button type="button" class="cw-mi cw-mi--opt" onclick="ContenidoTP.iaDeshacer()"><span><b>↶ Deshacer el último cambio</b></span></button>' : ''}`, 'cw-pop--w');
  }
  async function iaHacer(modo) {
    document.getElementById('cw-pop')?.remove();
    const w = C().w; if (!w) return;
    C().toast('La IA está trabajando…', 'info');
    try { const r = await _iaPide({ accion: 'reescribir', modo, texto: w.texto, red: w.red }); _iaPrev = { red: w.red, texto: w.texto }; w.texto = r.texto; C().wDirty(); C().wRepintar(); C().toast('Listo. Si no te gusta, IA → Deshacer'); } catch (_) {}
  }
  function iaDeshacer() { document.getElementById('cw-pop')?.remove(); const w = C().w; if (!w || !_iaPrev) return; w.red = _iaPrev.red; w.texto = _iaPrev.texto; _iaPrev = null; C().wDirty(); C().wRepintar(); }

  // Registro de pantallas en el módulo
  function registrar() {
    if (typeof ContenidoModule === 'undefined' || !ContenidoModule._int) return setTimeout(registrar, 200);
    const x = ContenidoModule._int.ext;
    x.vistas['contenido-borradores'] = _vBorradores; x.cab['contenido-borradores'] = _cabBorradores; x.carga['contenido-borradores'] = _bCarga;
    x.vistas['contenido-generar'] = _vGenerar; x.carga['contenido-generar'] = _gCarga;
    x.vistas['contenido-carruseles'] = _vCarruseles; x.carga['contenido-carruseles'] = _cCarga;
    x.vistas['contenido-media'] = _vMedia; x.carga['contenido-media'] = _mCarga;
    x.cab['contenido-media'] = () => `<select class="ct-sel ct-sel--hd" onchange="ContenidoModule.filtrar('client',this.value);ContenidoTP.mRecarga()" aria-label="Cliente"><option value="">Cuenta personal</option>${C().clienteOpts(C().f.client)}</select><button type="button" class="ct-dd" onclick="ContenidoTP.mMarca()"><span>Mi marca</span></button>`;
    x.vistas['contenido-voz'] = _vPerfil; x.carga['contenido-voz'] = _pfCarga;
  }
  async function mRecarga() { await _mCarga(); C().pintar(); }
  registrar();
  return { bBuscar, bVista, bDrag, bSoltar, bNuevo, bColumnas, bMover, bOcultar, bColMenu, bEditar, bEditarOk, bBorrarCol, bBorrarColOk,
    gSet, gVar, gEt, gAbrir, gGuardarEt, gTema, gGenerar, gCopiar, gEditar,
    cSet, cSel, cTxt, cOcultar, cBorrar, cAnadir, cAj, cTema, cCustom, cCol, cReset, cPestana, cGenerar, cPdf, cCrearPost, cGuardar, cAbrir, cLibBorrar,
    mPlantilla, mSet, mDato, mDescargar, mAPost, mMarca, mMarcaOk, mRecarga,
    pfSet, pfEjemplo, pfEdit, pfLista, pfPaso, pfGuardar, iaMenu, iaHacer, iaDeshacer };
})();

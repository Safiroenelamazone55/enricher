// Módulo Contenido: de la idea suelta a la pieza publicada y medida.
// Secciones: Hoy · Estrategia · Ideas · Producción · Calendario · Campañas · Biblioteca · Aprobaciones · Publicar · Analítica · Informes · Clientes y pilares.
const ContenidoModule = (() => {
  const ETAPAS = [['idea', 'Idea'], ['desarrollo', 'Desarrollo'], ['texto', 'Texto'], ['diseno', 'Diseño'], ['revision', 'Revisión interna'], ['aprobacion', 'Aprobación cliente'], ['programado', 'Programado'], ['publicado', 'Publicado']];
  const FORMATOS = [['post', 'Post'], ['carrusel', 'Carrusel'], ['reel', 'Reel'], ['story', 'Story'], ['video', 'Video'], ['articulo', 'Artículo'], ['hilo', 'Hilo'], ['otro', 'Otro']];
  const REDES = [['instagram', 'Instagram', 'IG'], ['tiktok', 'TikTok', 'TT'], ['linkedin', 'LinkedIn', 'in'], ['facebook', 'Facebook', 'FB'], ['x', 'X', 'X'], ['youtube', 'YouTube', 'YT'], ['pinterest', 'Pinterest', 'Pin'], ['threads', 'Threads', 'Th'], ['bluesky', 'Bluesky', 'Bs'], ['telegram', 'Telegram', 'Tg'], ['blog', 'Blog', 'Blog'], ['otra', 'Otra', '…']];
  const URL_RED = { instagram: 'https://www.instagram.com/', tiktok: 'https://www.tiktok.com/upload', linkedin: 'https://www.linkedin.com/feed/', facebook: 'https://business.facebook.com/', x: 'https://x.com/compose/post', youtube: 'https://studio.youtube.com/', pinterest: 'https://www.pinterest.com/pin-builder/', threads: 'https://www.threads.net/' };
  const LIMITE = { x: 280, instagram: 2200, tiktok: 2200, linkedin: 3000, facebook: 63000, threads: 500, youtube: 5000, pinterest: 500 };
  const LISTAS = {
    post: ['Imagen o diseño listo', 'Texto revisado', 'Hashtags', 'Enlace o llamado a la acción'],
    carrusel: ['Estructura de las diapositivas', 'Texto de cada diapositiva', 'Diseño de todas', 'Texto de la publicación', 'Revisar ortografía'],
    reel: ['Guion', 'Grabar', 'Editar', 'Subtítulos', 'Portada', 'Música o audio', 'Texto de la publicación'],
    story: ['Imagen o video', 'Texto en pantalla', 'Enlace o sticker'],
    video: ['Guion', 'Grabar', 'Editar', 'Miniatura', 'Título y descripción'],
    articulo: ['Esquema', 'Redacción', 'Imágenes', 'Revisión', 'Título y descripción'],
    hilo: ['Idea central', 'Redactar cada parte', 'Revisar ortografía'],
    otro: ['Contenido listo', 'Revisión'],
  };
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const SECC = {
    'contenido-hoy': ['Hoy', 'Lo que toca ahora: entregas, publicaciones, aprobaciones y huecos.'],
    'contenido-voz': ['Mi voz', 'Cómo escribes: es lo que lee tu asistente antes de redactar cualquier post para que suene como tú.'],
    'contenido-inspiracion': ['Inspiración', 'Posts de otras personas que están funcionando y los ganchos que más abren el «ver más».'],
    'contenido-claude': ['Conectar Claude', 'Conecta Claude, ChatGPT o Cursor a Nova para que escriba, programe y analice tus posts por ti.'],
    'contenido-escribir': ['Escribir', 'Un texto para cada red, con revisión, vista previa e IA con tu voz. Guárdalo, prográmalo o publícalo.'],
    'contenido-estrategia': ['Estrategia', 'Objetivos, audiencia, tono y reglas de cada cliente: la base de todo lo que se crea.'],
    'contenido-ideas': ['Banco de ideas', 'Anota todo lo que se te ocurra; después lo conviertes en pieza.'],
    contenido: ['Producción', 'Todas las piezas por etapa: arrastra una tarjeta (o pulsa ›) para avanzar.'],
    'contenido-cal': ['Calendario', 'Qué se publica cada día. Arrastra una pieza a otro día para moverla.'],
    'contenido-campanas': ['Campañas', 'Lanzamientos, temporadas y acciones con inicio y fin, y cuánto llevan hecho.'],
    'contenido-biblioteca': ['Biblioteca', 'Imágenes, videos y documentos por cliente, listos para usar en cualquier pieza.'],
    'contenido-aprobaciones': ['Aprobaciones', 'Envía piezas al cliente con un enlace para que apruebe o pida cambios, sin que inicie sesión.'],
    'contenido-publicar': ['Publicar', 'Cola de salida: texto y archivos listos para publicar, y marcar lo que ya salió.'],
    'contenido-analitica': ['Analítica', 'Qué funciona: resultados por red, formato, pilar y pieza.'],
    'contenido-informes': ['Informes', 'El resumen mensual para entregar al cliente, listo para imprimir o guardar en PDF.'],
    'contenido-conexiones': ['Conexiones', 'Conecta LinkedIn, Instagram, Facebook, TikTok, X, Threads, YouTube, Pinterest, Bluesky y Telegram para publicar y programar desde aquí.'],
    'contenido-clientes': ['Clientes y pilares', 'Las cuentas de cada cliente y sus líneas de contenido.'],
    'contenido-borradores': ['Borradores', 'Organiza tus ideas y borradores en columnas.'],
    'contenido-generar': ['Generar posts', 'De una idea, un artículo o un video a varios posts listos para editar.'],
    'contenido-carruseles': ['Carruseles', 'Crea carruseles de láminas con tu marca y descárgalos en PDF.'],
    'contenido-media': ['Media', 'Infografías con tu marca, listas para publicar.'],
  };
  // Pantallas que viven en contenido-tp.js: se registran aquí (vista, acciones de cabecera y carga previa).
  const _ext = { vistas: {}, cab: {}, carga: {} };
  let _D = null, _host = null, _sec = 'contenido-hoy', _f = { client: '', resp: '', q: '' }, _cal = { y: 0, m: 0, sel: '', modo: 'mes', ref: '' }, _p = null, _drag = null, _comments = [];
  let _bib = { client: '', carpeta: '', q: '' }, _an = { client: '', rango: '90' }, _str = { client: 0 }, _pvRed = '', _pick = null, _ap = { client: '', sel: {} }, _inf = { client: '', mes: '' };
  const _e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const _api = () => (typeof API !== 'undefined' ? API : '/api');
  const _lbl = (arr, k) => (arr.find(x => x[0] === k) || [k, k])[1];
  const _pad = n => String(n).padStart(2, '0');
  const _iso = d => d.getFullYear() + '-' + _pad(d.getMonth() + 1) + '-' + _pad(d.getDate());
  const _hoy = () => _iso(new Date());
  const _d10 = s => String(s || '').slice(0, 10);
  const _fecha = s => { if (!s) return ''; const d = new Date(_d10(s) + 'T00:00:00'); return d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3).toLowerCase(); };
  const _fechaL = s => { if (!s) return ''; const d = new Date(_d10(s) + 'T00:00:00'); return DIAS[(d.getDay() + 6) % 7] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()].toLowerCase(); };
  const _cli = id => (_D.clients || []).find(c => c.id === id);
  const _cliName = id => { const c = _cli(id); return c ? (c.empresa || c.nombre) : 'Sin cliente'; };
  const _pilar = id => (_D.pillars || []).find(p => p.id === id);
  const _camp = id => (_D.campaigns || []).find(c => c.id === id);
  const _med = id => (_D.media || []).find(m => m.id === id);
  const _ini = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const _hue = s => { let h = 0; for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  const _n = x => Number(x || 0).toLocaleString('es-PE');
  const _redShort = k => (REDES.find(x => x[0] === k) || [0, 0, '·'])[2];
  async function _j(url, opt) {
    const r = await apiFetch(_api() + url, opt);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('Error ' + r.status));
    return d;
  }
  const _post = (url, body, method) => _j(url, { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  function _toast(m, t) { if (typeof showBanner === 'function') showBanner(m, t || 'success'); }
  // Copiar al portapapeles sin quedarse esperando: si el navegador no responde en 1,5 s se usa el método clásico.
  async function _copiar(txt, ok) {
    const fallback = () => { const t = document.createElement('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); let good = false; try { good = document.execCommand('copy'); } catch (_) {} t.remove(); _toast(good ? (ok || 'Copiado') : 'No se pudo copiar', good ? 'success' : 'error'); };
    try { await Promise.race([navigator.clipboard.writeText(txt), new Promise((_, rej) => setTimeout(() => rej(new Error('t')), 1500))]); _toast(ok || 'Copiado'); } catch (_) { fallback(); }
  }

  async function _load() { _D = await _j('/content/bootstrap'); try { _D.social = await _j('/content/social'); } catch (_) { _D.social = { redes: [], conexiones: [] }; } }
  const _conectadas = cid => { const r = new Set(); ((_D.social || {}).conexiones || []).forEach(c => { if (c.estado === 'ok' && (c.client_id === cid || !c.client_id)) r.add(c.red); }); return r; };
  function _visibles(sinIdeas) {
    const q = _f.q.trim().toLowerCase();
    return (_D.pieces || []).filter(p => (!_f.client || String(p.client_id) === _f.client) && (!_f.resp || p.responsable === _f.resp)
      && (!q || (p.titulo + ' ' + p.brief + ' ' + _cliName(p.client_id)).toLowerCase().includes(q)) && (!sinIdeas || p.estado !== 'idea'));
  }
  const _atrasada = p => p.fecha_plan && _d10(p.fecha_plan) < _hoy() && p.estado !== 'publicado';
  const _cliLbl = c => (c.empresa || c.nombre) + (c.estado === 'inactivo' ? ' (inactivo)' : '');
  const _clienteOpts = sel => (_D.clients || []).map(c => `<option value="${c.id}"${String(c.id) === String(sel) ? ' selected' : ''}>${_e(_cliLbl(c))}</option>`).join('');

  // ── Tarjeta de pieza ──
  function _redesHtml(p) { return (p.redes || []).map(r => `<span class="ct-net" title="${_e(_lbl(REDES, r))}">${_e(_redShort(r))}</span>`).join(''); }
  function _card(p) {
    const pil = _pilar(p.pilar_id), cl = _cliName(p.client_id), chk = p.checklist || [], done = chk.filter(i => i.ok).length;
    const i = ETAPAS.findIndex(e => e[0] === p.estado), nx = ETAPAS[i + 1], th = (p.media || []).map(_med).find(m => m && m.tipo === 'imagen');
    return `<div class="ct-card${_atrasada(p) ? ' is-late' : ''}" draggable="true" data-id="${p.id}" ondragstart="ContenidoModule.dragStart(event,${p.id})" onclick="ContenidoModule.abrir(${p.id})">
      ${pil ? `<span class="ct-card__pil" style="background:${_e(pil.color)}" title="${_e(pil.nombre)}"></span>` : ''}
      ${th ? `<img class="ct-card__th" src="${_e(th.url)}" alt="" loading="lazy">` : ''}
      <div class="ct-card__t">${_e(p.titulo)}</div>
      <div class="ct-card__m"><span class="ct-chip" style="--h:${_hue(cl)}">${_e(cl)}</span><span class="ct-fmt">${_e(_lbl(FORMATOS, p.formato))}</span>${_redesHtml(p)}</div>
      ${p.aprob_estado === 'cambios' ? '<div class="ct-flag ct-flag--c">El cliente pidió cambios</div>' : p.aprob_estado === 'pendiente' ? '<div class="ct-flag">Esperando al cliente</div>' : p.aprob_estado === 'aprobado' ? '<div class="ct-flag ct-flag--ok">Aprobada por el cliente</div>' : ''}
      <div class="ct-card__f">
        ${p.fecha_plan ? `<span class="ct-date${_atrasada(p) ? ' is-late' : ''}">${_fecha(p.fecha_plan)}${p.hora_plan ? ' · ' + _e(p.hora_plan) : ''}</span>` : '<span class="ct-date ct-date--no">Sin fecha</span>'}
        ${chk.length ? `<span class="ct-prog">${done}/${chk.length}</span>` : ''}
        ${p.n_comentarios ? `<span class="ct-prog" title="Comentarios">${p.n_comentarios} com.</span>` : ''}
        ${p.responsable ? `<span class="ct-av" title="${_e(p.responsable)}">${_e(_ini(p.responsable))}</span>` : ''}
        ${nx ? `<button type="button" class="ct-next" title="Pasar a «${_e(nx[1])}»" onclick="event.stopPropagation();ContenidoModule.mover(${p.id},'${nx[0]}')">›</button>` : ''}
      </div></div>`;
  }
  function _filtros(extra) {
    const resp = (_D.team || []).map(n => `<option${n === _f.resp ? ' selected' : ''}>${_e(n)}</option>`).join('');
    return `<div class="ct-bar"><input type="search" class="ct-search" placeholder="Buscar pieza o idea…" value="${_e(_f.q)}" oninput="ContenidoModule.filtrar('q',this.value)">
      <select class="ct-sel" onchange="ContenidoModule.filtrar('client',this.value)"><option value="">Todos los clientes</option>${_clienteOpts(_f.client)}</select>
      <select class="ct-sel" onchange="ContenidoModule.filtrar('resp',this.value)"><option value="">Todo el equipo</option>${resp}</select>${extra || ''}</div>`;
  }
  function _stats() {
    const v = _visibles(), hoy = _hoy(), fin = _iso(new Date(Date.now() + 6 * 864e5));
    const sem = v.filter(p => p.fecha_plan && _d10(p.fecha_plan) >= hoy && _d10(p.fecha_plan) <= fin && p.estado !== 'publicado').length;
    return `<div class="ct-stats"><span><b>${v.filter(p => p.estado === 'idea').length}</b> ideas</span><span><b>${sem}</b> esta semana</span><span class="${v.filter(_atrasada).length ? 'is-late' : ''}"><b>${v.filter(_atrasada).length}</b> atrasadas</span><span><b>${v.filter(p => p.estado === 'aprobacion').length}</b> por aprobar</span></div>`;
  }

  // ══ HOY ══
  function _vHoy() {
    const v = (_D.pieces || []), hoy = _hoy(), d = new Date();
    const deHoy = v.filter(p => p.fecha_plan && _d10(p.fecha_plan) === hoy && p.estado !== 'publicado' && p.estado !== 'idea');
    const tarde = v.filter(_atrasada), pend = v.filter(p => p.aprob_estado === 'pendiente' && p.estado !== 'publicado'), camb = v.filter(p => p.aprob_estado === 'cambios' && p.estado !== 'publicado');
    const ideas = v.filter(p => p.estado === 'idea').slice(0, 5);
    const lun = new Date(d); lun.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const semana = [0, 1, 2, 3, 4, 5, 6].map(i => { const x = new Date(lun); x.setDate(lun.getDate() + i); const k = _iso(x); return { k, d: x, n: v.filter(p => p.fecha_plan && _d10(p.fecha_plan) === k && p.estado !== 'idea').length }; });
    const iniSem = _iso(lun), finSem = semana[6].k, huecos = [];
    (_D.clients || []).forEach(c => {
      const fr = ((_D.strategies || {})[c.id] || {}).frecuencia || {};
      Object.entries(fr).forEach(([red, meta]) => { if (!meta) return; const hay = v.filter(p => p.client_id === c.id && (p.redes || []).includes(red) && p.fecha_plan && _d10(p.fecha_plan) >= iniSem && _d10(p.fecha_plan) <= finSem && p.estado !== 'idea').length; if (hay < meta) huecos.push({ c, red, falta: meta - hay, meta }); });
    });
    const kpi = (n, l, cls) => `<div class="ct-kpi ${cls || ''}"><b>${n}</b><span>${l}</span></div>`;
    const lista = (arr, vacio) => arr.length ? `<div class="ct-wrapcards">${arr.map(_card).join('')}</div>` : `<div class="ct-empty ct-empty--s">${vacio}</div>`;
    return `<div class="ct-kpis">${kpi(deHoy.length, 'Para hoy', deHoy.length ? 'is-on' : '')}${kpi(tarde.length, 'Atrasadas', tarde.length ? 'is-bad' : '')}${kpi(pend.length, 'Esperando al cliente')}${kpi(camb.length, 'Con cambios pedidos', camb.length ? 'is-bad' : '')}</div>
      <h4 class="ct-h4">Esta semana</h4><div class="ct-week">${semana.map(s => `<div class="ct-wk${s.k === hoy ? ' is-today' : ''}" onclick="ContenidoModule.irDia('${s.k}')"><small>${DIAS[(s.d.getDay() + 6) % 7]}</small><b>${s.d.getDate()}</b><span>${s.n ? s.n + (s.n === 1 ? ' pieza' : ' piezas') : '—'}</span></div>`).join('')}</div>
      <h4 class="ct-h4">Para hoy</h4>${lista(deHoy, 'Nada programado para hoy.')}
      ${tarde.length ? `<h4 class="ct-h4 is-late">Atrasadas</h4>${lista(tarde)}` : ''}
      ${camb.length ? `<h4 class="ct-h4 is-late">El cliente pidió cambios</h4>${lista(camb)}` : ''}
      ${pend.length ? `<h4 class="ct-h4">Esperando respuesta del cliente</h4>${lista(pend)}` : ''}
      ${huecos.length ? `<h4 class="ct-h4">Huecos de esta semana (según la frecuencia de cada cliente)</h4><div class="ct-gaps">${huecos.map(h => `<div class="ct-gap"><span class="ct-chip" style="--h:${_hue(h.c.empresa || h.c.nombre)}">${_e(h.c.empresa || h.c.nombre)}</span> ${_e(_lbl(REDES, h.red))}: faltan <b>${h.falta}</b> de ${h.meta}<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.nuevaPara(${h.c.id},'${h.red}')">＋ Pieza</button></div>`).join('')}</div>` : ''}
      ${ideas.length ? `<h4 class="ct-h4">Ideas recientes</h4>${lista(ideas)}` : ''}`;
  }

  // ══ ESTRATEGIA ══
  function _vEstrategia() {
    const cl = _D.clients || [];
    if (!cl.length) return '<div class="ct-empty">Todavía no tienes clientes. Créalos en Operaciones → Clientes y aparecerán aquí.</div>';
    if (!_str.client || !cl.some(c => c.id === _str.client)) _str.client = cl[0].id;
    const s = (_D.strategies || {})[_str.client] || {}, fr = s.frecuencia || {};
    const redesC = [...new Set((_D.accounts || []).filter(a => a.client_id === _str.client).map(a => a.red))];
    const redesFr = redesC.length ? redesC : ['instagram', 'linkedin', 'tiktok', 'facebook'];
    const ta = (k, l, ph, rows) => `<label class="ct-lbl">${l}<textarea id="ct-s-${k}" class="ct-ta" rows="${rows || 3}" placeholder="${_e(ph)}">${_e(s[k] || '')}</textarea></label>`;
    return `<div class="ct-bar"><select class="ct-sel" style="flex-basis:280px" onchange="ContenidoModule.estrCliente(this.value)">${_clienteOpts(_str.client)}</select><span class="ct-hint">Esta información guía las ideas, el texto y los pendientes de cada pieza de este cliente.</span></div>
      <div class="ct-strat">${ta('objetivos', 'Objetivos de contenido', 'Ej. Generar consultas por WhatsApp, posicionarse como experto en…')}
        ${ta('audiencia', 'A quién le hablamos', 'Quién es, qué le preocupa, qué busca, dónde pasa el tiempo…')}
        ${ta('tono', 'Tono de voz', 'Cercano, técnico, divertido… y cómo se expresa la marca.')}
        ${ta('si_decir', 'Siempre decir / destacar', 'Mensajes clave, ventajas, frases de marca.')}
        ${ta('no_decir', 'Nunca decir / evitar', 'Temas prohibidos, palabras que no usa, promesas que no puede hacer.')}
        ${ta('hashtags', 'Hashtags base', '#marca #categoria …', 2)}
        ${ta('competidores', 'Referentes y competencia', 'Cuentas a mirar y qué hacen bien.', 2)}
        ${ta('horarios', 'Mejores horarios', 'Ej. Instagram: martes y jueves 19:00. LinkedIn: lunes 8:30.', 2)}
        ${ta('firma', 'Firma o cierre fijo', 'Texto que se añade al final de las publicaciones.', 2)}
        ${ta('notas', 'Notas', 'Cualquier otra regla o contexto.', 2)}</div>
      <h4 class="ct-h4">Frecuencia objetivo (piezas por semana y red)</h4>
      <div class="ct-freq">${redesFr.map(r => `<label class="ct-fr"><span>${_e(_lbl(REDES, r))}</span><input type="number" min="0" max="50" id="ct-fr-${r}" value="${_e(fr[r] || 0)}" class="ct-in"></label>`).join('')}</div>
      <div class="ct-actions"><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.guardarEstrategia()">Guardar estrategia</button></div>`;
  }
  function estrCliente(v) { _str.client = +v; _pintar(); }
  async function guardarEstrategia() {
    const d = {}; ['objetivos', 'audiencia', 'tono', 'si_decir', 'no_decir', 'hashtags', 'competidores', 'horarios', 'firma', 'notas'].forEach(k => { d[k] = (document.getElementById('ct-s-' + k) || {}).value || ''; });
    d.frecuencia = {}; REDES.forEach(r => { const i = document.getElementById('ct-fr-' + r[0]); if (i) d.frecuencia[r[0]] = parseInt(i.value) || 0; });
    try { _D.strategies[_str.client] = await _post('/content/strategy/' + _str.client, d, 'PUT'); _toast('Estrategia guardada'); } catch (e) { _toast(e.message, 'error'); }
  }

  // ══ TABLERO / IDEAS ══
  function _vTablero() {
    const v = _visibles();
    const cols = ETAPAS.map(([k, l]) => { const items = v.filter(p => p.estado === k);
      return `<section class="ct-col" data-estado="${k}" ondragover="event.preventDefault();this.classList.add('is-over')" ondragleave="this.classList.remove('is-over')" ondrop="ContenidoModule.soltar(event,'${k}')"><header class="ct-col__h"><span>${l}</span><i>${items.length}</i></header><div class="ct-col__b">${items.map(_card).join('') || '<div class="ct-col__e">—</div>'}</div></section>`; }).join('');
    return `${_filtros('<button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.nueva()">＋ Nueva pieza</button>')}${_stats()}<div class="ct-board">${cols}</div>`;
  }
  function _vIdeas() {
    const ideas = _visibles().filter(p => p.estado === 'idea');
    return `<div class="ct-quick"><input id="ct-q-t" class="ct-quick__t" placeholder="Escribe una idea y pulsa Enter…" onkeydown="if(event.key==='Enter')ContenidoModule.capturar()"><select id="ct-q-c" class="ct-sel"><option value="">Sin cliente</option>${_clienteOpts(_f.client)}</select><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.capturar()">Guardar idea</button></div>${_filtros()}
      <div class="ct-ideas">${ideas.length ? ideas.map(p => `<div class="ct-idea" onclick="ContenidoModule.abrir(${p.id})"><div class="ct-idea__t">${_e(p.titulo)}</div><div class="ct-idea__m"><span class="ct-chip" style="--h:${_hue(_cliName(p.client_id))}">${_e(_cliName(p.client_id))}</span><span class="ct-fmt">${_e(_lbl(FORMATOS, p.formato))}</span>${_redesHtml(p)}</div><button type="button" class="btn btn--ghost btn--sm" onclick="event.stopPropagation();ContenidoModule.mover(${p.id},'desarrollo')">Desarrollar ›</button></div>`).join('') : '<div class="ct-empty">Aún no hay ideas. Anota la primera arriba: título corto y listo, la desarrollas después.</div>'}</div>`;
  }

  // ══ CALENDARIO (mes y semana) ══
  function _evHtml(p) {
    const pil = _pilar(p.pilar_id), cp = _camp(p.campaign_id), col = cp ? cp.color : (pil ? pil.color : '');
    return `<div class="ct-ev ct-ev--${_e(p.estado)}" draggable="true" ondragstart="ContenidoModule.dragStart(event,${p.id})" onclick="event.stopPropagation();ContenidoModule.abrir(${p.id})" style="${col ? '--pc:' + _e(col) : ''}" title="${_e(p.titulo)}">${p.hora_plan ? `<b>${_e(p.hora_plan)}</b> ` : ''}${_e(p.titulo)}</div>`;
  }
  function _celda(d, items, extra) {
    const k = _iso(d), hoy = _hoy(), hu = _huecosDia(k), maxH = _cal.modo === 'semana' ? 12 : Math.max(0, 3 - items.length);
    return `<div class="ct-day${extra || ''}${k === hoy ? ' is-today' : ''}${k === _cal.sel ? ' is-sel' : ''}" ondragover="event.preventDefault()" ondrop="ContenidoModule.soltarDia(event,'${k}')" onclick="ContenidoModule.dia('${k}')">
      <div class="ct-day__n"><span>${_pad(d.getDate())}</span><small>${MESES[d.getMonth()].slice(0, 3).toLowerCase()}</small><button type="button" class="ct-day__add" title="Nueva pieza este día" onclick="event.stopPropagation();ContenidoModule.nueva('${k}')">＋</button></div>
      ${items.slice(0, _cal.modo === 'semana' ? 30 : 3).map(_evHtml).join('')}${_cal.modo === 'mes' && items.length > 3 ? `<div class="ct-more">+${items.length - 3} más</div>` : ''}
      ${hu.slice(0, maxH).map(h => `<button type="button" class="ct-slot" title="Horario libre: escribir un post para esta hora" onclick="event.stopPropagation();ContenidoModule.escribirEn('${k}','${h}')">${_e(h)}</button>`).join('')}
      ${items.length ? `<div class="ct-dots">${items.slice(0, 5).map(p => `<i class="ct-dot ct-dot--${_e(p.estado)}"></i>`).join('')}</div>` : ''}</div>`;
  }
  function _vCal() {
    const now = new Date(); if (!_cal.y) { _cal.y = now.getFullYear(); _cal.m = now.getMonth(); }
    if (!_cal.ref) { const r = new Date(now); r.setDate(r.getDate() - ((r.getDay() + 6) % 7)); _cal.ref = _iso(r); }
    if (!(_slotCid() in _slots)) { _slots[_slotCid()] = null; _slotsCarga(true).then(() => { if (_sec === 'contenido-cal') _pintar(); }); }
    if (_cal.modo === 'dia') return _vAgenda();
    const v = _visibles().filter(p => p.fecha_plan && _verOk(p)), byDay = {};
    v.forEach(p => { const k = _d10(p.fecha_plan); (byDay[k] = byDay[k] || []).push(p); });
    Object.values(byDay).forEach(a => a.sort((x, y) => (x.hora_plan || '99').localeCompare(y.hora_plan || '99')));
    let cells = '', titulo = '';
    if (_cal.modo === 'semana') {
      const ini = new Date(_cal.ref + 'T00:00:00'); const fin = new Date(ini); fin.setDate(ini.getDate() + 6);
      titulo = ini.getDate() + ' ' + MESES[ini.getMonth()].slice(0, 3) + ' – ' + fin.getDate() + ' ' + MESES[fin.getMonth()].slice(0, 3) + ' ' + fin.getFullYear();
      for (let i = 0; i < 7; i++) { const d = new Date(ini); d.setDate(ini.getDate() + i); cells += _celda(d, byDay[_iso(d)] || [], ' is-wk'); }
    } else {
      titulo = MESES[_cal.m] + ' ' + _cal.y;
      const first = new Date(_cal.y, _cal.m, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
      for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const fuera = d.getMonth() !== _cal.m; if (i >= 35 && fuera) break; cells += _celda(d, byDay[_iso(d)] || [], fuera ? ' is-out' : ''); }
    }
    const sinFecha = _visibles().filter(p => !p.fecha_plan && p.estado !== 'idea' && p.estado !== 'publicado');
    const selList = _cal.sel ? (byDay[_cal.sel] || []) : [];
    const camps = (_D.campaigns || []).filter(c => !_f.client || String(c.client_id) === _f.client);
    return `${_calBarra(titulo)}
      ${camps.length ? `<div class="ct-legend">${camps.map(c => `<span><i style="background:${_e(c.color)}"></i>${_e(c.nombre)}</span>`).join('')}</div>` : ''}
      <div class="ct-cal"><div class="ct-wd">${DIAS.map(x => `<span>${x}</span>`).join('')}</div><div class="ct-grid${_cal.modo === 'semana' ? ' is-week' : ''}">${cells}</div></div>
      ${_cal.sel ? `<div class="ct-agenda"><h4>${_e(_fechaL(_cal.sel))} <button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.nueva('${_cal.sel}')">＋ Nueva pieza</button></h4>${selList.map(_card).join('') || '<div class="ct-empty">Nada planificado este día.</div>'}</div>` : ''}
      ${sinFecha.length ? `<div class="ct-agenda"><h4>Sin fecha asignada (${sinFecha.length})</h4><div class="ct-wrapcards">${sinFecha.map(_card).join('')}</div></div>` : ''}`;
  }

  // ══ AGENDA POR HORARIOS (la cola de Taplio: tus horarios por cliente, huecos libres, rellenar y mezclar) ══
  let _slots = {}, _cver = 'todo';
  const _slotCid = () => Number(_f.client) || 0;
  async function _slotsCarga(force, cid) {
    const c = cid == null ? _slotCid() : cid;
    if (_slots[c] && !force) return _slots[c];
    try { _slots[c] = await _j('/content/slots?client_id=' + c + '&n=20'); } catch (_) { _slots[c] = null; }
    return _slots[c];
  }
  const _esError = p => Object.values(p.publicaciones || {}).some(x => x && x.ok === false);
  function _verOk(p) { return _cver === 'programado' ? p.estado === 'programado' : _cver === 'publicado' ? p.estado === 'publicado' : _cver === 'error' ? _esError(p) : true; }
  const _horaYa = () => { const d = new Date(); return _pad(d.getHours()) + ':' + _pad(d.getMinutes()); };
  // Horarios libres de un día para el cliente elegido (o la cuenta personal): solo a futuro y si nada ocupa esa hora.
  function _huecosDia(k) {
    const s = _slots[_slotCid()], hoy = _hoy();
    if (!s || k < hoy || _cver === 'publicado' || _cver === 'error') return [];
    const dw = (new Date(k + 'T00:00:00').getDay() + 6) % 7, cid = _slotCid();
    const ocup = new Set((_D.pieces || []).filter(p => (p.client_id || 0) === cid && _d10(p.fecha_plan) === k && ['programado', 'publicado'].includes(p.estado)).map(p => (p.hora_plan || '09:00').slice(0, 5)));
    return s.horarios.filter(x => x.dias[dw] === '1' && !ocup.has(x.h) && !(k === hoy && x.h <= _horaYa())).map(x => x.h);
  }
  const _IC_CAL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
  const _IC_REL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>';
  const _CAL_VER = [['todo', 'Todo'], ['programado', 'Programados'], ['publicado', 'Publicados'], ['error', 'Con errores']];
  const _CAL_VISTA = [['mes', 'Ver por mes'], ['semana', 'Ver por semana'], ['dia', 'Ver por día']];
  // Controles de la cabecera: cliente, qué se ve, vista y acciones (como «Scheduled posts ▾ · View by day ▾ · Actions ▾»).
  function _calCab() {
    const nErr = (_D.pieces || []).filter(_esError).length, resp = (_D.team || []).map(n => `<option${n === _f.resp ? ' selected' : ''}>${_e(n)}</option>`).join('');
    return `<select class="ct-sel ct-sel--hd" onchange="ContenidoModule.filtrar('client',this.value)" aria-label="Cliente"><option value="">Todos los clientes</option>${_clienteOpts(_f.client)}</select>
      ${resp ? `<select class="ct-sel ct-sel--hd" onchange="ContenidoModule.filtrar('resp',this.value)" aria-label="Responsable"><option value="">Todo el equipo</option>${resp}</select>` : ''}
      <button type="button" class="ct-dd" onclick="ContenidoModule.calMenu(this,'ver')">${_IC_REL}<span>${_e(_lbl(_CAL_VER, _cver))}</span>${nErr && _cver !== 'error' ? `<i class="ct-dot-err" title="${nErr} con errores"></i>` : ''}<em>▾</em></button>
      <button type="button" class="ct-dd" onclick="ContenidoModule.calMenu(this,'vista')">${_IC_CAL}<span>${_e(_lbl(_CAL_VISTA, _cal.modo))}</span><em>▾</em></button>
      <button type="button" class="ct-dd" onclick="ContenidoModule.calAcciones(this)"><span>Acciones</span><em>▾</em></button>`;
  }
  function calMenu(btn, k) {
    const ops = k === 'ver' ? _CAL_VER : _CAL_VISTA, cur = k === 'ver' ? _cver : _cal.modo, nErr = (_D.pieces || []).filter(_esError).length;
    _pop(btn, ops.map(([v, l]) => `<button type="button" class="cw-mi cw-mi--opt${v === cur ? ' is-on' : ''}" onclick="document.getElementById('cw-pop')?.remove();ContenidoModule.${k === 'ver' ? 'calVer' : 'modo'}('${v}')"><span><b>${l}</b></span>${v === 'error' && nErr ? `<i class="ct-nerr">${nErr}</i>` : ''}${v === cur ? '<span class="cw-mi__ok">✓</span>' : ''}</button>`).join(''), 'cw-pop--dn');
  }
  function _calBarra(titulo) {
    return `<div class="ct-calh"><button type="button" class="btn btn--ghost btn--sm ct-calh__nav" onclick="ContenidoModule.mes(-1)" aria-label="Anterior">‹</button><button type="button" class="btn btn--ghost btn--sm ct-calh__nav" onclick="ContenidoModule.mes(1)" aria-label="Siguiente">›</button><b>${_e(titulo)}</b><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.mes(0)">Hoy</button></div>`;
  }
  // Vista «Por día»: 14 días desde la fecha elegida, cada uno con lo programado y sus horarios libres.
  function _vAgenda() {
    if (!_cal.d0) _cal.d0 = _hoy();
    const ini = new Date(_cal.d0 + 'T00:00:00'), fin = new Date(ini); fin.setDate(ini.getDate() + 13);
    const titulo = ini.getDate() + ' ' + MESES[ini.getMonth()].slice(0, 3) + ' – ' + fin.getDate() + ' ' + MESES[fin.getMonth()].slice(0, 3) + ' ' + fin.getFullYear();
    const v = _visibles().filter(p => p.fecha_plan && _verOk(p)), s = _slots[_slotCid()], hoy = _hoy();
    const manana = _iso(new Date(Date.now() + 864e5));
    let dias = '', alguno = false;
    for (let i = 0; i < 14; i++) {
      const d = new Date(ini); d.setDate(ini.getDate() + i); const k = _iso(d);
      const items = v.filter(p => _d10(p.fecha_plan) === k).map(p => ({ h: (p.hora_plan || '').slice(0, 5) || '—', p }));
      const filas = items.concat(_huecosDia(k).map(h => ({ h, libre: true }))).sort((a, b) => a.h.localeCompare(b.h));
      if (items.length) alguno = true;
      const nombre = (k === hoy ? 'Hoy' : k === manana ? 'Mañana' : DIAS[(d.getDay() + 6) % 7]) + ' | ' + d.getDate() + ' de ' + MESES[d.getMonth()].toLowerCase();
      dias += `<section class="ct-ag__d"><h4>${_e(nombre)}</h4>${filas.map(x => x.libre
        ? `<button type="button" class="ct-ag__r is-free" onclick="ContenidoModule.escribirEn('${k}','${x.h}')"><b>${_e(x.h)}</b><span>Horario libre</span><em>＋ Escribir para esta hora</em></button>`
        : `<div class="ct-ag__r" onclick="ContenidoModule.abrir(${x.p.id})"><b>${_e(x.h)}</b><span class="ct-ag__t">${_e(x.p.titulo)}<small>${_e(_cliName(x.p.client_id))} · ${_e(_lbl(ETAPAS, x.p.estado))}${_esError(x.p) ? ' · <i class="is-bad">falló al publicar</i>' : ''}</small></span>${_redesHtml(x.p)}</div>`).join('') || '<div class="ct-ag__none">' + (k === hoy && s && s.horarios.length ? 'Ya pasaron los horarios de hoy.' : 'Sin horarios ese día.') + '</div>'}</section>`;
    }
    const aviso = !alguno && _cver !== 'publicado' && _cver !== 'error' ? `<div class="ct-ag__warn">No hay nada programado en estos 14 días${s && s.horarios.length ? '' : ' y no tienes horarios: créalos en Acciones → Editar horarios'}.</div>` : '';
    return `${_calBarra(titulo)}<p class="ct-hint">Horarios de <b>${_e(_slotCid() ? _cliName(_slotCid()) : 'tu cuenta personal')}</b>${_slotCid() ? '' : ' (elige un cliente arriba para ver los suyos)'} · hora de Lima.</p>${aviso}<div class="ct-ag">${dias}</div>`;
  }
  function calVer(k) { _cver = k; _pintar(); }
  function calAcciones(btn) {
    _pop(btn, `<div class="cw-mh">Acciones de la agenda</div>
      <button type="button" class="cw-mi" onclick="ContenidoModule.horariosEditar()"><span class="cw-mi__ic">⏱</span><span><b>Editar horarios</b><small>Tus horas de publicación por día de la semana</small></span></button>
      <button type="button" class="cw-mi" onclick="ContenidoModule.colaConfirmar('fill')"><span class="cw-mi__ic">⇤</span><span><b>Rellenar huecos</b><small>Lo programado pasa a los primeros horarios libres, en el mismo orden</small></span></button>
      <button type="button" class="cw-mi" onclick="ContenidoModule.colaConfirmar('shuffle')"><span class="cw-mi__ic">⤨</span><span><b>Mezclar</b><small>Reparte al azar lo programado entre los mismos horarios</small></span></button>`, 'cw-pop--w cw-pop--dn');
  }
  function colaConfirmar(tipo) {
    document.getElementById('cw-pop')?.remove(); document.getElementById('ct-mini')?.remove();
    const quien = _slotCid() ? _cliName(_slotCid()) : 'tu cuenta personal';
    const txt = tipo === 'fill' ? `Lo programado de <b>${_e(quien)}</b> se moverá a los primeros horarios libres, sin cambiar el orden.` : `Lo programado de <b>${_e(quien)}</b> se repartirá al azar entre los mismos horarios que ya ocupa.`;
    const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.onclick = e => { if (e.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox"><div class="fin-pi-box__hd"><h3>${tipo === 'fill' ? 'Rellenar huecos' : 'Mezclar'}</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div><div class="flt-body ct-form"><p>${txt}</p><p class="ct-hint">Solo afecta a lo que aún no ha salido.</p></div>
      <div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns"><button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoModule.colaHacer('${tipo}',this)">Confirmar</button></div></div></div>`;
    document.body.appendChild(m);
  }
  async function colaHacer(tipo, btn) {
    if (btn) btn.disabled = true;
    try {
      const r = await _post('/content/queue/' + tipo, { client_id: _slotCid() });
      (r.piezas || []).forEach(x => { const p = _D.pieces.find(y => y.id === x.id); if (p) Object.assign(p, x); });
      document.getElementById('ct-mini')?.remove(); await _slotsCarga(true); _pintar();
      _toast(r.cambiadas ? (r.cambiadas === 1 ? '1 post cambió de horario' : r.cambiadas + ' posts cambiaron de horario') : 'No hacía falta mover nada');
    } catch (e) { _toast(e.message, 'error'); if (btn) btn.disabled = false; }
  }
  // Editor de horarios: horas × días, como «Edit your post schedule».
  let _hEd = null;
  async function horariosEditar() {
    document.getElementById('cw-pop')?.remove();
    const s = await _slotsCarga(true); if (!s) { _toast('No se pudieron cargar los horarios', 'error'); return; }
    _hEd = { cid: _slotCid(), horarios: s.horarios.map(x => ({ ...x })), rend: s.rendimiento, tz: s.tz, verRend: false };
    _hPintar();
  }
  function _hPintar() {
    const e = _hEd; document.getElementById('ct-mini')?.remove();
    const DS = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'], FR = ['0–3 h', '3–6 h', '6–9 h', '9–12 h', '12–15 h', '15–18 h', '18–21 h', '21–24 h'];
    const r = e.rend || { posts: 0, porHora: [], porDia: [] };
    const barras = (rows, lbl) => { const mx = Math.max(1, ...rows.map(x => x.inter)); return rows.map(x => `<div class="ct-hr__b"><span>${lbl(x.k)}</span><i style="width:${Math.round(x.inter / mx * 100)}%"></i><b>${x.inter.toFixed(1)}</b><small>${x.n} ${x.n === 1 ? 'post' : 'posts'}</small></div>`).join(''); };
    const rend = r.posts >= 3 ? `<p class="ct-hint">Media de interacciones de tus ${r.posts} publicaciones con resultados.</p><h5>Por franja horaria</h5>${barras(r.porHora, k => FR[k / 3])}<h5>Por día</h5>${barras(r.porDia, k => DIAS[k])}`
      : `<p class="ct-hint">${r.posts ? 'Solo hay ' + r.posts + (r.posts === 1 ? ' publicación' : ' publicaciones') + ' con resultados' : 'Todavía no hay publicaciones con resultados'}${r.total ? ' (de ' + r.total + ' publicadas)' : ''}. Con 3 o más verás aquí a qué hora y qué día te va mejor; los resultados se anotan en Analítica.</p>`;
    const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.onclick = ev => { if (ev.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox ct-hbox"><div class="fin-pi-box__hd"><h3>Editar horarios · ${_e(e.cid ? _cliName(e.cid) : 'cuenta personal')}</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div>
      <div class="flt-body ct-form"><table class="ct-htab"><thead><tr><th>Hora</th>${DS.map(d => `<th>${d}</th>`).join('')}<th></th></tr></thead><tbody>
        ${e.horarios.map((x, i) => `<tr><td><input type="time" class="ct-in ct-htab__h" value="${_e(x.h)}" onchange="ContenidoModule.hEd(${i},'h',this.value)"></td>${DS.map((_, d) => `<td><input type="checkbox" ${x.dias[d] === '1' ? 'checked' : ''} onchange="ContenidoModule.hEd(${i},${d},this.checked)" aria-label="${DS[d]} ${_e(x.h)}"></td>`).join('')}<td><button type="button" class="cw-x" onclick="ContenidoModule.hEd(${i},'del')" aria-label="Quitar horario">×</button></td></tr>`).join('') || `<tr><td colspan="9" class="ct-empty ct-empty--s">Sin horarios: añade el primero.</td></tr>`}
      </tbody></table>
      <div class="ct-actions"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.hEd(-1,'add')">＋ Añadir horario</button><button type="button" class="cw-lk" onclick="ContenidoModule.hEd(-1,'rend')">${e.verRend ? '▾' : '▸'} Cuándo te va mejor</button></div>
      ${e.verRend ? `<div class="ct-hr">${rend}</div>` : ''}<p class="ct-hint">Zona horaria: ${_e(e.tz === 'America/Lima' ? 'Lima (GMT−5)' : e.tz)}. Es la hora a la que se publica.</p></div>
      <div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns"><button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoModule.horariosGuardar(this)">Guardar</button></div></div></div>`;
    document.body.appendChild(m);
  }
  function hEd(i, k, v) {
    const e = _hEd; if (!e) return;
    if (k === 'add') { const usados = new Set(e.horarios.map(x => x.h)); let h = 9; while (usados.has(_pad(h) + ':00') && h < 23) h++; e.horarios.push({ h: _pad(h) + ':00', dias: '1111100' }); }
    else if (k === 'del') e.horarios.splice(i, 1);
    else if (k === 'rend') e.verRend = !e.verRend;
    else if (k === 'h') { if (/^\d\d:\d\d$/.test(v)) e.horarios[i].h = v; return; }
    else { const d = e.horarios[i].dias.split(''); d[k] = v ? '1' : '0'; e.horarios[i].dias = d.join(''); return; }
    _hPintar();
  }
  async function horariosGuardar(btn) {
    const e = _hEd; if (!e) return;
    const hs = e.horarios.filter(x => x.dias.includes('1')), dup = hs.map(x => x.h).filter((h, i, a) => a.indexOf(h) !== i);
    if (dup.length) { _toast('Hay dos horarios a las ' + dup[0], 'error'); return; }
    if (btn) btn.disabled = true;
    try { _slots[e.cid] = Object.assign(_slots[e.cid] || {}, await _post('/content/slots', { client_id: e.cid, horarios: hs }, 'PUT')); document.getElementById('ct-mini')?.remove(); _pintar(); _toast('Horarios guardados'); }
    catch (err) { _toast(err.message, 'error'); if (btn) btn.disabled = false; }
  }
  // Clic en un horario libre: abre «Escribir» con esa fecha y hora ya puestas.
  function escribirEn(f, h) {
    _w = _wNuevo(); if (_slotCid()) _w.base.client_id = _slotCid(); _w.fecha = f; _w.hora = h;
    if (typeof window._novaSwitchTab === 'function') window._novaSwitchTab('contenido-escribir'); else { _sec = 'contenido-escribir'; _pintar(); }
    _toast('Escribe el post: al pulsar «Programar» ya tendrá el ' + _fechaL(f) + ' a las ' + h, 'info');
  }

  // ══ CAMPAÑAS ══
  function _vCampanas() {
    const cs = (_D.campaigns || []).filter(c => !_f.client || String(c.client_id) === _f.client);
    const cards = cs.map(c => {
      const ps = (_D.pieces || []).filter(p => p.campaign_id === c.id), pub = ps.filter(p => p.estado === 'publicado').length, pct = ps.length ? Math.round(pub / ps.length * 100) : 0;
      const fin = c.fin ? _d10(c.fin) : '', act = (!c.inicio || _d10(c.inicio) <= _hoy()) && (!fin || fin >= _hoy());
      return `<article class="ct-camp" style="--cc:${_e(c.color)}"><header><b>${_e(c.nombre)}</b><span class="ct-badge ${act ? 'is-on' : ''}">${act ? 'En curso' : (fin && fin < _hoy() ? 'Terminada' : 'Próxima')}</span></header>
        <div class="ct-camp__m"><span class="ct-chip" style="--h:${_hue(_cliName(c.client_id))}">${_e(_cliName(c.client_id))}</span><span>${c.inicio ? _fecha(c.inicio) : '—'} → ${c.fin ? _fecha(c.fin) : '—'}</span></div>
        ${c.objetivo ? `<p>${_e(c.objetivo)}</p>` : ''}<div class="ct-bar2"><i style="width:${pct}%"></i></div><small>${pub} de ${ps.length} piezas publicadas</small>
        <div class="ct-actions"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.campania(${c.id})">Editar</button><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.nuevaCamp(${c.id})">＋ Pieza de la campaña</button></div></article>`;
    }).join('');
    return `${_filtros('<button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.campania(0)">＋ Nueva campaña</button>')}<div class="ct-clients">${cards || '<div class="ct-empty">Aún no hay campañas. Crea una para agrupar las piezas de un lanzamiento o temporada.</div>'}</div>`;
  }
  function campania(id) {
    const c = id ? _camp(id) : { id: 0, nombre: '', client_id: _f.client ? +_f.client : null, objetivo: '', inicio: '', fin: '', color: '#3B82F6' };
    document.getElementById('ct-mini')?.remove();
    const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.onclick = e => { if (e.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox"><div class="fin-pi-box__hd"><h3>${id ? 'Editar campaña' : 'Nueva campaña'}</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div>
      <div class="flt-body ct-form"><label class="ct-lbl">Nombre<input id="ct-cp-n" class="ct-in" value="${_e(c.nombre)}" placeholder="Ej. Lanzamiento colección verano"></label>
      <label class="ct-lbl">Cliente<select id="ct-cp-c" class="ct-in"><option value="">—</option>${_clienteOpts(c.client_id)}</select></label>
      <div class="ct-row3"><label class="ct-lbl">Inicio<input id="ct-cp-i" type="date" class="ct-in" value="${_e(_d10(c.inicio))}"></label><label class="ct-lbl">Fin<input id="ct-cp-f" type="date" class="ct-in" value="${_e(_d10(c.fin))}"></label><label class="ct-lbl">Color<input id="ct-cp-k" type="color" class="ct-in" value="${_e(c.color)}"></label></div>
      <label class="ct-lbl">Objetivo<textarea id="ct-cp-o" class="ct-ta" rows="3" placeholder="Qué queremos lograr con la campaña">${_e(c.objetivo)}</textarea></label></div>
      <div class="fin-pi-box__ft"><span>${id ? `<button type="button" class="btn btn--ghost btn--sm ct-del" onclick="ContenidoModule.borrarCamp(${id})">Eliminar</button>` : ''}</span><div class="fin-pi-ft-btns"><button class="btn btn--primary btn--sm" onclick="ContenidoModule.guardarCamp(${id})">Guardar</button></div></div></div>`;
    document.body.appendChild(m);
  }
  async function guardarCamp(id) {
    const g = i => document.getElementById(i).value, body = { nombre: g('ct-cp-n'), client_id: g('ct-cp-c') || null, inicio: g('ct-cp-i'), fin: g('ct-cp-f'), color: g('ct-cp-k'), objetivo: g('ct-cp-o') };
    try { const r = await _post('/content/campaigns' + (id ? '/' + id : ''), body, id ? 'PUT' : 'POST'); const i = _D.campaigns.findIndex(c => c.id === r.id); if (i >= 0) _D.campaigns[i] = r; else _D.campaigns.push(r); document.getElementById('ct-mini').remove(); _pintar(); _toast('Campaña guardada'); } catch (e) { _toast(e.message, 'error'); }
  }
  async function borrarCamp(id) { if (!confirm('¿Eliminar la campaña? Las piezas se quedan, sin campaña.')) return; try { await _j('/content/campaigns/' + id, { method: 'DELETE' }); _D.campaigns = _D.campaigns.filter(c => c.id !== id); _D.pieces.forEach(p => { if (p.campaign_id === id) p.campaign_id = null; }); document.getElementById('ct-mini').remove(); _pintar(); } catch (e) { _toast(e.message, 'error'); } }

  // ══ BIBLIOTECA ══
  function _mediaFiltrada() { const q = _bib.q.toLowerCase(); return (_D.media || []).filter(m => (!_bib.client || String(m.client_id) === _bib.client) && (!_bib.carpeta || m.carpeta === _bib.carpeta) && (!q || m.nombre.toLowerCase().includes(q))); }
  function _mediaThumb(m, cls) { return m.tipo === 'imagen' ? `<img src="${_e(m.url)}" alt="" loading="lazy" class="${cls || ''}">` : m.tipo === 'video' ? `<video src="${_e(m.url)}#t=0.1" preload="metadata" muted playsinline class="${cls || ''}"></video>` : `<div class="ct-doc ${cls || ''}">PDF</div>`; }
  function _vBiblioteca() {
    const ms = _mediaFiltrada(), carpetas = [...new Set((_D.media || []).filter(m => !_bib.client || String(m.client_id) === _bib.client).map(m => m.carpeta).filter(Boolean))];
    const uso = id => (_D.pieces || []).filter(p => (p.media || []).includes(id)).length;
    return `<div class="ct-bar"><input type="search" class="ct-search" placeholder="Buscar archivo…" value="${_e(_bib.q)}" oninput="ContenidoModule.bibFiltro('q',this.value)">
        <select class="ct-sel" onchange="ContenidoModule.bibFiltro('client',this.value)"><option value="">Todos los clientes</option>${_clienteOpts(_bib.client)}</select>
        <select class="ct-sel" onchange="ContenidoModule.bibFiltro('carpeta',this.value)"><option value="">Todas las carpetas</option>${carpetas.map(c => `<option${c === _bib.carpeta ? ' selected' : ''}>${_e(c)}</option>`).join('')}</select></div>
      <label class="ct-drop" id="ct-drop" ondragover="event.preventDefault();this.classList.add('is-over')" ondragleave="this.classList.remove('is-over')" ondrop="event.preventDefault();this.classList.remove('is-over');ContenidoModule.subir(event.dataTransfer.files)">
        <input type="file" multiple accept="image/*,video/mp4,video/quicktime,video/webm,application/pdf" style="display:none" onchange="ContenidoModule.subir(this.files)">
        <b>Arrastra archivos aquí o haz clic para subir</b><span>Imágenes, videos (hasta 90 MB) y PDF. ${_bib.client ? 'Se guardan en ' + _e(_cliName(+_bib.client)) + '.' : 'Elige un cliente arriba para asignarlos.'}</span></label>
      <div class="ct-media">${ms.map(m => `<div class="ct-m" onclick="ContenidoModule.verMedia(${m.id})">${_mediaThumb(m)}<div class="ct-m__i"><span title="${_e(m.nombre)}">${_e(m.nombre)}</span><small>${_e(_cliName(m.client_id))}${uso(m.id) ? ' · en ' + uso(m.id) + ' pieza(s)' : ''}</small></div></div>`).join('') || '<div class="ct-empty" style="grid-column:1/-1">Aún no hay archivos.</div>'}</div>`;
  }
  function bibFiltro(k, v) { _bib[k] = v; _pintar(); if (k === 'q') { const i = _host.querySelector('.ct-search'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } } }
  async function subir(files, opt) {
    files = [...(files || [])]; if (!files.length) return;
    const cid = (opt && opt.client_id) || _bib.client; if (!cid) { _toast('Elige primero un cliente para guardar los archivos', 'error'); return; }
    const fd = new FormData(); files.forEach(f => fd.append('files', f)); fd.append('client_id', cid); if (_bib.carpeta) fd.append('carpeta', _bib.carpeta);
    _toast('Subiendo ' + files.length + ' archivo(s)…', 'info');
    try {
      const r = await apiFetch(_api() + '/content/media', { method: 'POST', body: fd }); const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo subir');
      _D.media = (d.media || []).concat(_D.media || []);
      if (d.skipped && d.skipped.length) _toast('No se aceptó: ' + d.skipped.join(', '), 'error'); else _toast('Archivos subidos');
      if (opt && opt.attach && _p) { _p.media = (_p.media || []).concat((d.media || []).map(m => m.id)); recargar(); } else _pintar();
    } catch (e) { _toast(e.message, 'error'); }
  }
  function verMedia(id) {
    const m = _med(id); if (!m) return; document.getElementById('ct-mini')?.remove();
    const mo = document.createElement('div'); mo.id = 'ct-mini'; mo.className = 'fin-pi-backdrop'; mo.onclick = e => { if (e.target === mo) mo.remove(); };
    const cont = m.tipo === 'imagen' ? `<img src="${_e(m.url)}" alt="" class="ct-mv">` : m.tipo === 'video' ? `<video src="${_e(m.url)}" controls playsinline class="ct-mv"></video>` : `<a href="${_e(m.url)}" target="_blank" rel="noopener" class="btn btn--ghost">Abrir PDF</a>`;
    mo.innerHTML = `<div class="fin-pi-box ct-mbox"><div class="fin-pi-box__hd"><h3 title="${_e(m.nombre)}">${_e(m.nombre)}</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div><div class="flt-body ct-center">${cont}<small>${_e(_cliName(m.client_id))} · ${(m.size / 1048576).toFixed(1)} MB</small></div>
      <div class="fin-pi-box__ft"><span><button type="button" class="btn btn--ghost btn--sm ct-del" onclick="ContenidoModule.borrarMedia(${m.id})">Eliminar</button></span><div class="fin-pi-ft-btns"><button class="btn btn--ghost btn--sm" onclick="ContenidoModule.copiarTxt('${_e(m.url)}')">Copiar enlace</button><a class="btn btn--primary btn--sm" href="${_e(m.url)}" download="${_e(m.nombre)}" target="_blank" rel="noopener">Descargar</a></div></div></div>`;
    document.body.appendChild(mo);
  }
  function copiarTxt(t) { _copiar(t, 'Copiado'); }
  async function borrarMedia(id) { if (!confirm('¿Eliminar este archivo? Se quita también de las piezas que lo usan.')) return; try { await _j('/content/media/' + id, { method: 'DELETE' }); _D.media = _D.media.filter(m => m.id !== id); _D.pieces.forEach(p => { p.media = (p.media || []).filter(x => x !== id); }); document.getElementById('ct-mini')?.remove(); _pintar(); } catch (e) { _toast(e.message, 'error'); } }

  // ══ APROBACIONES ══
  function _vAprobaciones() {
    const elegibles = (_D.pieces || []).filter(p => p.estado !== 'publicado' && p.estado !== 'idea' && (!_ap.client || String(p.client_id) === _ap.client));
    const ap = (_D.approvals || []);
    return `<div class="ct-two"><section class="ct-panel"><h4>Nuevo envío al cliente</h4>
        <div class="ct-bar"><select class="ct-sel" style="flex:1" onchange="ContenidoModule.apCliente(this.value)"><option value="">Elige un cliente</option>${_clienteOpts(_ap.client)}</select></div>
        <div class="ct-pickl">${_ap.client ? (elegibles.map(p => `<label class="ct-pk"><input type="checkbox" ${_ap.sel[p.id] ? 'checked' : ''} onchange="ContenidoModule.apSel(${p.id},this.checked)"><span><b>${_e(p.titulo)}</b><small>${_e(_lbl(ETAPAS, p.estado))}${p.fecha_plan ? ' · ' + _fecha(p.fecha_plan) : ''}${p.aprob_estado ? ' · ' + _e(p.aprob_estado) : ''}</small></span></label>`).join('') || '<div class="ct-empty ct-empty--s">Este cliente no tiene piezas en producción.</div>') : '<div class="ct-empty ct-empty--s">Elige un cliente para ver sus piezas.</div>'}</div>
        <label class="ct-lbl">Título del envío<input id="ct-ap-t" class="ct-in" placeholder="Ej. Contenido de noviembre"></label>
        <div class="ct-actions"><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.apCrear()">Crear enlace para el cliente</button></div></section>
      <section class="ct-panel"><h4>Enlaces enviados</h4>${ap.length ? ap.map(a => { const ps = (_D.pieces || []).filter(p => (a.piece_ids || []).includes(p.id)), c = k => ps.filter(p => p.aprob_estado === k).length, vivo = !a.revoked && new Date(a.expires_at) > new Date();
        return `<div class="ct-apr"><div><b>${_e(a.titulo || 'Sin título')}</b><small>${_e(_cliName(a.client_id))} · ${(a.piece_ids || []).length} piezas · ${_fecha(a.created_at)}</small>
          <div class="ct-apr__s"><span class="ct-badge is-ok">${c('aprobado')} aprobadas</span><span class="ct-badge is-bad">${c('cambios')} con cambios</span><span class="ct-badge">${c('pendiente')} pendientes</span>${vivo ? '' : '<span class="ct-badge">Cerrado</span>'}</div></div>
          <div class="ct-apr__b">${vivo ? `<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.copiarTxt('${_e(a.url)}')">Copiar enlace</button><a class="btn btn--ghost btn--sm" href="${_e(a.url)}" target="_blank" rel="noopener">Abrir</a><button type="button" class="btn btn--ghost btn--sm ct-del" onclick="ContenidoModule.apRevocar(${a.id})">Cerrar</button>` : ''}</div></div>`; }).join('') : '<div class="ct-empty ct-empty--s">Todavía no has enviado nada.</div>'}</section></div>`;
  }
  function apCliente(v) { _ap.client = v; _ap.sel = {}; _pintar(); }
  function apSel(id, on) { if (on) _ap.sel[id] = 1; else delete _ap.sel[id]; }
  async function apCrear(ids, titulo) {
    ids = ids || Object.keys(_ap.sel).map(Number); if (!ids.length) { _toast('Marca al menos una pieza', 'error'); return; }
    const t = titulo || (document.getElementById('ct-ap-t') || {}).value || '';
    try {
      const r = await _post('/content/approvals', { piece_ids: ids, titulo: t, client_id: _ap.client || null }); (_D.approvals = _D.approvals || []).unshift(r);
      ids.forEach(id => { const p = _D.pieces.find(x => x.id === id); if (p) { p.aprob_estado = 'pendiente'; if (['idea', 'desarrollo', 'texto', 'diseno', 'revision'].includes(p.estado)) p.estado = 'aprobacion'; } });
      _ap.sel = {}; await _copiar(r.url, 'Enlace creado y copiado. Envíaselo al cliente.'); _pintar();
    } catch (e) { _toast(e.message, 'error'); }
  }
  async function apRevocar(id) { if (!confirm('¿Cerrar este enlace? El cliente ya no podrá verlo.')) return; try { await _j('/content/approvals/' + id + '/revoke', { method: 'POST' }); const a = _D.approvals.find(x => x.id === id); if (a) a.revoked = true; _pintar(); } catch (e) { _toast(e.message, 'error'); } }

  // ══ PUBLICAR ══
  function _vPublicar() {
    const hoy = _hoy(), fin = _iso(new Date(Date.now() + 7 * 864e5));
    const cola = _visibles().filter(p => p.estado === 'programado' || (p.estado === 'aprobacion' && p.aprob_estado === 'aprobado'));
    const g = {
      'Atrasadas': cola.filter(p => p.fecha_plan && _d10(p.fecha_plan) < hoy), 'Hoy': cola.filter(p => p.fecha_plan && _d10(p.fecha_plan) === hoy),
      'Próximos 7 días': cola.filter(p => p.fecha_plan && _d10(p.fecha_plan) > hoy && _d10(p.fecha_plan) <= fin), 'Más adelante': cola.filter(p => p.fecha_plan && _d10(p.fecha_plan) > fin), 'Listas, sin fecha': cola.filter(p => !p.fecha_plan),
    };
    const recientes = _visibles().filter(p => p.estado === 'publicado').sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || ''))).slice(0, 8);
    const fila = p => {
      const st = ((_D.strategies || {})[p.client_id] || {}), medias = (p.media || []).map(_med).filter(Boolean);
      const bloques = (p.redes || []).map(r => { const base = (p.copy || {})[r] || ''; const full = (base + (p.hashtags ? '\n\n' + p.hashtags : '') + (st.firma ? '\n\n' + st.firma : '')).trim();
        return `<div class="ct-out"><div class="ct-out__h"><span class="ct-net">${_e(_redShort(r))}</span><b>${_e(_lbl(REDES, r))}</b>${URL_RED[r] ? `<a class="ct-link" href="${_e(URL_RED[r])}" target="_blank" rel="noopener">Abrir ${_e(_lbl(REDES, r))}</a>` : ''}<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.copiarPub(${p.id},'${r}')">Copiar texto</button></div><pre>${_e(full) || '<sin texto para esta red>'}</pre></div>`; }).join('') || '<div class="ct-empty ct-empty--s">Esta pieza no tiene redes elegidas.</div>';
      return `<div class="ct-pub"><div class="ct-pub__h" onclick="ContenidoModule.abrir(${p.id})"><b>${_e(p.titulo)}</b><span class="ct-chip" style="--h:${_hue(_cliName(p.client_id))}">${_e(_cliName(p.client_id))}</span><span class="ct-date${_atrasada(p) ? ' is-late' : ''}">${p.fecha_plan ? _fecha(p.fecha_plan) + (p.hora_plan ? ' · ' + _e(p.hora_plan) : '') : 'Sin fecha'}</span></div>
        <div class="ct-pub__b">${bloques}
        ${p.primer_comentario ? `<div class="ct-out"><div class="ct-out__h"><b>Primer comentario</b><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.copiarPrimer(${p.id})">Copiar</button></div><pre>${_e(p.primer_comentario)}</pre></div>` : ''}
        ${medias.length ? `<div class="ct-out"><div class="ct-out__h"><b>Archivos (${medias.length})</b></div><div class="ct-thumbs">${medias.map(m => `<a href="${_e(m.url)}" download="${_e(m.nombre)}" target="_blank" rel="noopener" title="Descargar ${_e(m.nombre)}">${_mediaThumb(m)}</a>`).join('')}</div></div>` : ''}
        <div class="ct-actions">${_btnPublicar(p)}<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.marcarPub(${p.id})">Marcar como publicada a mano</button><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.abrir(${p.id})">Editar pieza</button></div></div></div>`;
    };
    return `${_filtros()}<p class="ct-hint">Aquí aparece lo que está <b>programado</b> o ya <b>aprobado por el cliente</b>. Copia el texto, descarga los archivos, publícalo en la red y márcalo como publicado con su enlace.</p>
      ${Object.entries(g).filter(([, a]) => a.length).map(([t, a]) => `<h4 class="ct-h4${t === 'Atrasadas' ? ' is-late' : ''}">${t} (${a.length})</h4>${a.map(fila).join('')}`).join('') || '<div class="ct-empty">No hay nada listo para publicar. Cuando una pieza pase a «Programado» o el cliente la apruebe, aparecerá aquí.</div>'}
      ${recientes.length ? `<h4 class="ct-h4">Publicadas recientemente</h4><div class="ct-wrapcards">${recientes.map(_card).join('')}</div>` : ''}`;
  }
  // Redes en las que Nova publica sola: las que el servidor sabe conectar (si aún no cargó, la lista conocida).
  const _SOC_BASE = ['linkedin', 'instagram', 'facebook', 'tiktok', 'x', 'threads', 'youtube', 'pinterest', 'bluesky', 'telegram'];
  const _SOC = { includes: r => { const rs = (_D.social || {}).redes; return rs && rs.length ? rs.some(x => x.red === r) : _SOC_BASE.includes(r); } };
  function _estadoPub(p) {
    const pb = p.publicaciones || {}, items = Object.entries(pb).map(([r, x]) => x.ok ? `<span class="ct-badge is-ok">${_e(_lbl(REDES, r))}: ${x.borrador ? 'enviado como borrador' : 'publicado'}${x.url ? ` · <a class="ct-link" href="${_e(x.url)}" target="_blank" rel="noopener">ver</a>` : ''}</span>` : `<span class="ct-badge is-bad" title="${_e(x.error)}">${_e(_lbl(REDES, r))}: error · ${_e((x.error || '').slice(0, 90))}</span>`);
    return items.length ? `<div class="ct-apr__s" style="margin:4px 0">${items.join('')}</div>` : '';
  }
  function _btnPublicar(p) {
    const con = _conectadas(p.client_id), redes = (p.redes || []).filter(r => _SOC.includes(r)), listas = redes.filter(r => con.has(r) && !((p.publicaciones || {})[r] || {}).ok);
    const auto = `<label class="ct-chk" style="display:inline-flex;margin-right:10px"><input type="checkbox" ${p.auto_publicar ? 'checked' : ''} onchange="ContenidoModule.autoPub(${p.id},this.checked)"><span>Publicar solo a la hora</span></label>`;
    return (listas.length ? `<button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.publicarYa(${p.id},this)">Publicar ahora en ${listas.map(r => _e(_lbl(REDES, r))).join(', ')}</button>${auto}` : (redes.length ? '<span class="ct-hint" style="margin-right:8px">Conecta las cuentas en «Conexiones» para publicar desde aquí.</span>' : '')) + _estadoPub(p);
  }
  async function publicarYa(id, btn) {
    if (!confirm('¿Publicar ahora en las redes conectadas? Esto sale de verdad a la cuenta del cliente.')) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Publicando…'; }
    try { const r = await _post('/content/pieces/' + id + '/publish', {}); const p = _D.pieces.find(x => x.id === id); if (p) Object.assign(p, r); _pintar(); const mal = Object.values(r.publicaciones || {}).filter(x => !x.ok).length; _toast(mal ? 'Algunas redes fallaron: revisa el detalle' : 'Publicado', mal ? 'error' : 'success'); }
    catch (e) { _toast(e.message, 'error'); _pintar(); }
  }
  async function autoPub(id, on) { try { const r = await _post('/content/pieces/' + id + '/auto', { auto: on }, 'PUT'); const p = _D.pieces.find(x => x.id === id); if (p) p.auto_publicar = r.auto_publicar; _toast(on ? 'Se publicará sola a la hora indicada' : 'Publicación automática desactivada'); } catch (e) { _toast(e.message, 'error'); _pintar(); } }
  function copiarPrimer(id) { const p = _D.pieces.find(x => x.id === id); if (p) _copiar(p.primer_comentario || '', 'Comentario copiado'); }
  function copiarPub(id, red) { const p = _D.pieces.find(x => x.id === id); if (!p) return; const st = (_D.strategies || {})[p.client_id] || {}; _copiar(((p.copy || {})[red] || '') + (p.hashtags ? '\n\n' + p.hashtags : '') + (st.firma ? '\n\n' + st.firma : ''), 'Texto copiado'); }
  function marcarPub(id) {
    document.getElementById('ct-mini')?.remove(); const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.onclick = e => { if (e.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox"><div class="fin-pi-box__hd"><h3>Marcar como publicada</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div><div class="flt-body ct-form"><label class="ct-lbl">Enlace de la publicación (opcional)<input id="ct-pub-l" class="ct-in" placeholder="https://…"></label><p class="ct-hint">Después podrás anotar sus resultados en Analítica.</p></div><div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns"><button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoModule.confirmarPub(${id})">Marcar publicada</button></div></div></div>`;
    document.body.appendChild(m); setTimeout(() => document.getElementById('ct-pub-l')?.focus(), 30);
  }
  async function confirmarPub(id) {
    const l = (document.getElementById('ct-pub-l') || {}).value || '';
    try { const r = await _post('/content/pieces/' + id, { estado: 'publicado', link_publicado: l.trim() }, 'PATCH'); const p = _D.pieces.find(x => x.id === id); if (p) Object.assign(p, r); document.getElementById('ct-mini').remove(); _pintar(); _toast('Marcada como publicada'); } catch (e) { _toast(e.message, 'error'); }
  }

  // ══ ANALÍTICA ══
  const _inter = r => (r.likes || 0) + (r.comentarios || 0) + (r.guardados || 0) + (r.compartidos || 0);
  function _pubs(cid, dias) {
    const lim = dias === 'todo' ? '' : _iso(new Date(Date.now() - (+dias) * 864e5));
    return (_D.pieces || []).filter(p => p.estado === 'publicado' && (!cid || String(p.client_id) === String(cid)) && (!lim || _d10(p.published_at || p.fecha_plan || p.updated_at) >= lim));
  }
  function _suma(arr) { const t = { alcance: 0, interacciones: 0, clics: 0, n: arr.length, conRes: 0 }; arr.forEach(p => { const r = p.resultados || {}; if (r.alcance || r.likes || r.comentarios || r.guardados || r.compartidos || r.clics) t.conRes++; t.alcance += r.alcance || 0; t.interacciones += _inter(r); t.clics += r.clics || 0; }); t.tasa = t.alcance ? (t.interacciones / t.alcance * 100) : 0; return t; }
  function _desglose(arr, keyFn, labelFn) {
    const m = {}; arr.forEach(p => { (keyFn(p) || []).forEach(k => { const o = m[k] = m[k] || { k, n: 0, alcance: 0, inter: 0 }; o.n++; const r = p.resultados || {}; o.alcance += r.alcance || 0; o.inter += _inter(r); }); });
    const rows = Object.values(m).sort((a, b) => b.alcance - a.alcance || b.n - a.n), max = Math.max(1, ...rows.map(r => r.alcance));
    return rows.length ? `<table class="ct-tbl"><thead><tr><th></th><th>Piezas</th><th>Alcance</th><th>Interacciones</th><th>Tasa</th></tr></thead><tbody>${rows.map(r => `<tr><td>${_e(labelFn(r.k))}<div class="ct-bar2"><i style="width:${Math.round(r.alcance / max * 100)}%"></i></div></td><td>${r.n}</td><td>${_n(r.alcance)}</td><td>${_n(r.inter)}</td><td>${r.alcance ? (r.inter / r.alcance * 100).toFixed(1) + '%' : '—'}</td></tr>`).join('')}</tbody></table>` : '<div class="ct-empty ct-empty--s">Sin datos todavía.</div>';
  }
  function _vAnalitica() {
    const arr = _pubs(_an.client, _an.rango), t = _suma(arr);
    const top = arr.slice().sort((a, b) => _inter(b.resultados || {}) - _inter(a.resultados || {})).filter(p => _inter(p.resultados || {}) > 0).slice(0, 5);
    const semanas = []; for (let i = 7; i >= 0; i--) { const f = new Date(Date.now() - i * 7 * 864e5); const ini = new Date(f); ini.setDate(f.getDate() - ((f.getDay() + 6) % 7)); const fin = new Date(ini); fin.setDate(ini.getDate() + 6); semanas.push({ l: ini.getDate() + '/' + (ini.getMonth() + 1), n: arr.filter(p => { const k = _d10(p.published_at || p.fecha_plan); return k >= _iso(ini) && k <= _iso(fin); }).length }); }
    const mx = Math.max(1, ...semanas.map(s => s.n));
    return `<div class="ct-bar"><select class="ct-sel" onchange="ContenidoModule.anFiltro('client',this.value)"><option value="">Todos los clientes</option>${_clienteOpts(_an.client)}</select>
        <select class="ct-sel" onchange="ContenidoModule.anFiltro('rango',this.value)">${[['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['365', 'Último año'], ['todo', 'Todo']].map(([k, l]) => `<option value="${k}"${_an.rango === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="ct-kpis"><div class="ct-kpi"><b>${t.n}</b><span>Publicadas</span></div><div class="ct-kpi"><b>${_n(t.alcance)}</b><span>Alcance</span></div><div class="ct-kpi"><b>${_n(t.interacciones)}</b><span>Interacciones</span></div><div class="ct-kpi"><b>${t.tasa ? t.tasa.toFixed(1) + '%' : '—'}</b><span>Tasa de interacción</span></div><div class="ct-kpi"><b>${_n(t.clics)}</b><span>Clics</span></div></div>
      ${t.n && t.conRes < t.n ? `<p class="ct-hint">${t.n - t.conRes} de ${t.n} piezas aún no tienen resultados anotados. Pulsa «Anotar» en la lista de abajo.</p>` : ''}
      <h4 class="ct-h4">Publicaciones por semana</h4><div class="ct-bars">${semanas.map(s => `<div><i style="height:${Math.round(s.n / mx * 70) + 4}px" title="${s.n}"></i><b>${s.n}</b><small>${s.l}</small></div>`).join('')}</div>
      <div class="ct-two"><section class="ct-panel"><h4>Por red</h4>${_desglose(arr, p => p.redes, k => _lbl(REDES, k))}</section><section class="ct-panel"><h4>Por formato</h4>${_desglose(arr, p => [p.formato], k => _lbl(FORMATOS, k))}</section></div>
      <div class="ct-two"><section class="ct-panel"><h4>Por pilar</h4>${_desglose(arr, p => [p.pilar_id ? String(p.pilar_id) : '0'], k => k === '0' ? 'Sin pilar' : ((_pilar(+k) || {}).nombre || 'Pilar'))}</section>
        <section class="ct-panel"><h4>Mejores piezas</h4>${top.length ? top.map((p, i) => `<div class="ct-top" onclick="ContenidoModule.abrir(${p.id})"><b>${i + 1}</b><span>${_e(p.titulo)}<small>${_e(_cliName(p.client_id))} · ${_n(_inter(p.resultados || {}))} interacciones</small></span></div>`).join('') : '<div class="ct-empty ct-empty--s">Anota resultados para ver cuáles funcionan mejor.</div>'}</section></div>
      <h4 class="ct-h4">Piezas publicadas</h4><table class="ct-tbl"><thead><tr><th>Pieza</th><th>Cliente</th><th>Alcance</th><th>Interacc.</th><th></th></tr></thead><tbody>${arr.map(p => { const r = p.resultados || {}; return `<tr><td>${_e(p.titulo)}${p.link_publicado ? ` <a class="ct-link" href="${_e(p.link_publicado)}" target="_blank" rel="noopener">ver</a>` : ''}</td><td>${_e(_cliName(p.client_id))}</td><td>${r.alcance ? _n(r.alcance) : '—'}</td><td>${_inter(r) ? _n(_inter(r)) : '—'}</td><td><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.anotar(${p.id})">Anotar</button></td></tr>`; }).join('') || '<tr><td colspan="5" class="ct-empty">Aún no hay piezas publicadas en este periodo.</td></tr>'}</tbody></table>`;
  }
  function anFiltro(k, v) { _an[k] = v; _pintar(); }
  function anotar(id) {
    const p = _D.pieces.find(x => x.id === id); if (!p) return; const r = p.resultados || {}; document.getElementById('ct-mini')?.remove();
    const campos = [['alcance', 'Alcance'], ['impresiones', 'Impresiones'], ['likes', 'Me gusta'], ['comentarios', 'Comentarios'], ['guardados', 'Guardados'], ['compartidos', 'Compartidos'], ['clics', 'Clics'], ['seguidores', 'Seguidores nuevos']];
    const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.onclick = e => { if (e.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox"><div class="fin-pi-box__hd"><h3>Resultados · ${_e(p.titulo)}</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div><div class="flt-body ct-form"><div class="ct-row3">${campos.map(([k, l]) => `<label class="ct-lbl">${l}<input id="ct-r-${k}" type="number" min="0" class="ct-in" value="${_e(r[k] || '')}"></label>`).join('')}</div><label class="ct-lbl">Nota<textarea id="ct-r-nota" class="ct-ta" rows="2" placeholder="Qué aprendimos de esta pieza">${_e(r.nota || '')}</textarea></label></div>
      <div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns"><button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoModule.guardarRes(${id})">Guardar</button></div></div></div>`;
    document.body.appendChild(m);
  }
  async function guardarRes(id) {
    const body = {}; ['alcance', 'impresiones', 'likes', 'comentarios', 'guardados', 'compartidos', 'clics', 'seguidores'].forEach(k => { body[k] = (document.getElementById('ct-r-' + k) || {}).value || 0; }); body.nota = (document.getElementById('ct-r-nota') || {}).value || '';
    try { const r = await _post('/content/pieces/' + id + '/resultados', body, 'PUT'); const p = _D.pieces.find(x => x.id === id); if (p) Object.assign(p, r); document.getElementById('ct-mini').remove(); _pintar(); _toast('Resultados guardados'); } catch (e) { _toast(e.message, 'error'); }
  }

  // ══ INFORMES ══
  function _vInformes() {
    const hoy = new Date(); if (!_inf.mes) _inf.mes = hoy.getFullYear() + '-' + _pad(hoy.getMonth() + 1);
    return `<div class="ct-panel" style="max-width:640px"><h4>Informe mensual para el cliente</h4><div class="ct-row3"><label class="ct-lbl" style="grid-column:span 2">Cliente<select class="ct-in" onchange="ContenidoModule.infFiltro('client',this.value)"><option value="">Elige un cliente</option>${_clienteOpts(_inf.client)}</select></label><label class="ct-lbl">Mes<input type="month" class="ct-in" value="${_e(_inf.mes)}" onchange="ContenidoModule.infFiltro('mes',this.value)"></label></div>
      <p class="ct-hint">El informe resume lo publicado en el mes, sus resultados por red y las mejores piezas, y adelanta lo planificado para el mes siguiente. Se abre listo para imprimir o guardar como PDF.</p>
      <div class="ct-actions"><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.generarInforme()">Generar informe</button></div></div>`;
  }
  function infFiltro(k, v) { _inf[k] = v; }
  function generarInforme() {
    if (!_inf.client) { _toast('Elige un cliente', 'error'); return; }
    const cid = +_inf.client, [y, mo] = _inf.mes.split('-').map(Number), ini = _inf.mes + '-01', finD = new Date(y, mo, 0), fin = _iso(finD), sig = new Date(y, mo, 1), sigK = sig.getFullYear() + '-' + _pad(sig.getMonth() + 1);
    const pub = (_D.pieces || []).filter(p => p.client_id === cid && p.estado === 'publicado' && _d10(p.published_at || p.fecha_plan) >= ini && _d10(p.published_at || p.fecha_plan) <= fin);
    const prox = (_D.pieces || []).filter(p => p.client_id === cid && p.estado !== 'publicado' && p.fecha_plan && _d10(p.fecha_plan).startsWith(sigK)).sort((a, b) => _d10(a.fecha_plan).localeCompare(_d10(b.fecha_plan)));
    const t = _suma(pub), nombre = _cliName(cid), top = pub.slice().sort((a, b) => _inter(b.resultados || {}) - _inter(a.resultados || {})).filter(p => _inter(p.resultados || {}) > 0).slice(0, 3);
    const porRed = {}; pub.forEach(p => (p.redes || []).forEach(r => { const o = porRed[r] = porRed[r] || { n: 0, a: 0, i: 0 }; o.n++; const x = p.resultados || {}; o.a += x.alcance || 0; o.i += _inter(x); }));
    const css = 'body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:#14211B;max-width:820px;margin:0 auto;padding:36px 28px}h1{font-size:24px;margin:0 0 2px}h2{font-size:14px;margin:28px 0 8px;border-bottom:2px solid #00804C;padding-bottom:4px;text-transform:none;letter-spacing:normal}.s{color:#6B7770;margin:0 0 18px}.k{display:flex;gap:10px;flex-wrap:wrap}.k div{flex:1;min-width:130px;border:1px solid #E3E8E5;border-radius:8px;padding:12px}.k b{display:block;font-size:24px}.k span{color:#6B7770;font-size:12px}table{width:100%;border-collapse:collapse}td,th{padding:7px 8px;border-bottom:1px solid #EEF1EF;text-align:left;font-size:14px}th{color:#6B7770;font-size:12px;text-transform:none}.b{margin-top:22px}@media print{.np{display:none}body{padding:0}}';
    const w = window.open('', '_blank'); if (!w) { _toast('El navegador bloqueó la ventana del informe: permítela e inténtalo de nuevo', 'error'); return; }
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe de contenido · ${_e(nombre)} · ${_e(MESES[mo - 1])} ${y}</title><style>${css}</style></head><body>
      <button class="np" onclick="print()" style="float:right;padding:8px 14px;border:0;border-radius:6px;background:#00804C;color:#fff;cursor:pointer">Imprimir / Guardar PDF</button>
      <h1>Informe de contenido</h1><p class="s">${_e(nombre)} · ${_e(MESES[mo - 1])} ${y}</p>
      <h2>Resumen del mes</h2><div class="k"><div><b>${t.n}</b><span>Piezas publicadas</span></div><div><b>${_n(t.alcance)}</b><span>Alcance</span></div><div><b>${_n(t.interacciones)}</b><span>Interacciones</span></div><div><b>${t.tasa ? t.tasa.toFixed(1) + '%' : '—'}</b><span>Tasa de interacción</span></div></div>
      <h2>Por red</h2>${Object.keys(porRed).length ? `<table><tr><th>Red</th><th>Piezas</th><th>Alcance</th><th>Interacciones</th></tr>${Object.entries(porRed).map(([r, o]) => `<tr><td>${_e(_lbl(REDES, r))}</td><td>${o.n}</td><td>${_n(o.a)}</td><td>${_n(o.i)}</td></tr>`).join('')}</table>` : '<p class="s">No hubo publicaciones este mes.</p>'}
      ${top.length ? `<h2>Mejores publicaciones</h2><table>${top.map(p => `<tr><td><b>${_e(p.titulo)}</b><br><span class="s">${_e(_lbl(FORMATOS, p.formato))} · ${(p.redes || []).map(r => _e(_lbl(REDES, r))).join(', ')}</span></td><td>${_n(_inter(p.resultados || {}))} interacciones</td></tr>`).join('')}</table>` : ''}
      <h2>Todo lo publicado</h2>${pub.length ? `<table><tr><th>Fecha</th><th>Pieza</th><th>Redes</th><th>Alcance</th></tr>${pub.sort((a, b) => _d10(a.published_at || a.fecha_plan).localeCompare(_d10(b.published_at || b.fecha_plan))).map(p => `<tr><td>${_fecha(p.published_at || p.fecha_plan)}</td><td>${_e(p.titulo)}</td><td>${(p.redes || []).map(r => _e(_lbl(REDES, r))).join(', ')}</td><td>${(p.resultados || {}).alcance ? _n(p.resultados.alcance) : '—'}</td></tr>`).join('')}</table>` : '<p class="s">Sin publicaciones.</p>'}
      <h2>Planificado para ${_e(MESES[sig.getMonth()])}</h2>${prox.length ? `<table>${prox.map(p => `<tr><td>${_fecha(p.fecha_plan)}</td><td>${_e(p.titulo)}</td><td>${(p.redes || []).map(r => _e(_lbl(REDES, r))).join(', ')}</td></tr>`).join('')}</table>` : '<p class="s">Aún no hay piezas planificadas.</p>'}
      </body></html>`);
    w.document.close();
  }

  // ══ CONEXIONES ══
  const AYUDA = { linkedin: 'developers.linkedin.com → tu app → Auth → copia Client ID y Client Secret. En «Products» activa «Share on LinkedIn» y «Sign In with LinkedIn using OpenID Connect».', facebook: 'developers.facebook.com → tu app → Configuración → Básica → ID de la app y Clave secreta. Añade el producto «Inicio de sesión con Facebook» y pega abajo la dirección de retorno.', instagram: 'developers.facebook.com → tu app → Instagram → «Inicio de sesión de Instagram»: copia el ID y el secreto de la app de Instagram y pega la dirección de retorno.', tiktok: 'developers.tiktok.com → tu app → copia Client Key y Client Secret. Añade el producto «Content Posting API» y la dirección de retorno.',
    x: 'developer.x.com → Projects & Apps → tu app → «User authentication settings»: tipo «Web App», permisos «Read and write», pega la dirección de retorno. Luego en «Keys and tokens» copia el Client ID y el Client Secret de OAuth 2.0. Publicar por API necesita un plan con escritura (el gratuito permite pocas publicaciones al mes).',
    threads: 'developers.facebook.com → crea una app con el caso de uso «Acceder a la API de Threads» → Configuración: copia el ID y la clave secreta de la app de Threads, activa threads_basic y threads_content_publish y pega la dirección de retorno. Mientras la app no esté revisada, añade tu cuenta como probadora.',
    youtube: 'console.cloud.google.com → crea un proyecto → activa «YouTube Data API v3» → Pantalla de consentimiento (externa, añádete como usuaria de prueba) → Credenciales → ID de cliente OAuth tipo «Aplicación web» con la dirección de retorno. Copia el ID de cliente y el secreto.',
    pinterest: 'developers.pinterest.com → My apps → crea la app → copia App ID y App secret key y añade la dirección de retorno en «Redirect URIs». Al principio Pinterest da acceso de prueba (solo tus pines visibles para ti) hasta que aprueba la app.',
    bluesky: 'En Bluesky: Ajustes → Privacidad y seguridad → Contraseñas de aplicación → Añadir. Usa esa contraseña (no la tuya) y tu usuario, por ejemplo nombre.bsky.social.',
    telegram: 'En Telegram habla con @BotFather → /newbot y copia el token. Añade el bot como administrador de tu canal o grupo con permiso para publicar, y escribe abajo el @ del canal (o el ID numérico del grupo).' };
  function _vConexiones() {
    const so = _D.social || { redes: [], conexiones: [] };
    return `<p class="ct-hint">Cada red necesita una <b>app de desarrollador</b> que crees tú en su sitio (guía en cada tarjeta). Aquí pegas sus claves, que se guardan cifradas, y después conectas la cuenta de cada cliente. Bluesky y Telegram no necesitan app: se conectan con su contraseña de aplicación o el token del bot. TikTok envía el video como borrador a tu buzón, salvo que actives «Publicar directo».</p>
      <div class="ct-clients">${so.redes.map(r => {
        const cs = so.conexiones.filter(c => c.red === r.red);
        if (r.manual) return _cardManual(r, cs);
        return `<article class="ct-cl"><header>${_logoRed(r.red)}<b>${_e(r.nombre)}</b><span class="ct-badge ${r.configurada ? 'is-ok' : ''}">${r.configurada ? 'App configurada' : 'Sin configurar'}</span></header>
          <h5>1. Claves de la app (${_e(r.claves)})</h5>
          <div class="ct-add"><input id="ct-sa-${r.red}" class="ct-in" placeholder="ID de la app" value="${_e(r.app_id)}"></div><div class="ct-add"><input id="ct-ss-${r.red}" type="password" class="ct-in" placeholder="${r.configurada ? 'Secreto guardado (escribe para cambiarlo)' : 'Secreto de la app'}" autocomplete="new-password"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.guardarApp('${r.red}')">Guardar</button>${r.configurada ? `<button type="button" class="btn btn--ghost btn--sm ct-del" onclick="ContenidoModule.quitarApp('${r.red}')">Quitar</button>` : ''}</div>
          <div class="ct-hint">Dirección de retorno que debes pegar en la app:</div><div class="ct-add"><input class="ct-in" readonly value="${_e(r.redirect)}" onfocus="this.select()"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.copiarTxt('${_e(r.redirect)}')">Copiar</button></div>
          <details class="ct-det"><summary>Dónde conseguir las claves</summary><p>${_e(AYUDA[r.red] || '')}</p></details>
          <h5>2. Cuentas conectadas</h5><div class="ct-tags">${cs.map(c => _tagConexion(c)).join('') || '<em>Ninguna todavía</em>'}</div>${_tablerosHtml(cs)}
          <div class="ct-add"><select id="ct-sc-${r.red}" class="ct-sel"><option value="">Cuenta personal (sin cliente)</option>${_clienteOpts('')}</select><button type="button" class="btn btn--primary btn--sm" ${r.configurada ? '' : 'disabled title="Guarda primero las claves"'} onclick="ContenidoModule.conectar('${r.red}')">Conectar cuenta</button></div></article>`;
      }).join('')}</div>`;
  }
  const _tagConexion = c => `<span class="ct-tag"><i class="ct-pdot" style="background:${c.estado === 'ok' ? '#16A34A' : '#DC2626'}"></i>${_e(c.cuenta)} · ${_e(c.client_id ? _cliName(c.client_id) : 'sin cliente')}${c.estado !== 'ok' ? ' · ' + _e(c.estado) : ''}<button type="button" onclick="ContenidoModule.quitarConexion(${c.id})" aria-label="Desconectar">×</button></span>`;
  // Pinterest: en qué tablero se publica por defecto (en cada post se puede cambiar).
  const _tablerosHtml = cs => cs.filter(c => c.red === 'pinterest').map(c => `<div class="ct-add"><span class="ct-hint" style="margin:0">Tablero de ${_e(c.cuenta)}:</span><select class="ct-sel" onchange="ContenidoModule.elegirTablero(${c.id},this.value)">${(c.tableros || []).map(t => `<option value="${_e(t.id)}"${t.id === c.tablero ? ' selected' : ''}>${_e(t.nombre)}</option>`).join('') || '<option value="">Sin tableros</option>'}</select><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.elegirTablero(${c.id},'')">Actualizar</button></div>`).join('');
  // Bluesky y Telegram: sin app de desarrollador, se conectan con sus propias claves.
  function _cardManual(r, cs) {
    const bs = r.red === 'bluesky';
    return `<article class="ct-cl"><header>${_logoRed(r.red)}<b>${_e(r.nombre)}</b><span class="ct-badge is-ok">Sin app de desarrollador</span></header>
      <h5>Conectar con ${_e(r.claves.toLowerCase())}</h5>
      <div class="ct-add"><input id="ct-mu-${r.red}" class="ct-in" placeholder="${bs ? 'Usuario (ej. nombre.bsky.social)' : 'Canal (@micanal) o ID del grupo'}" autocomplete="off"></div>
      <div class="ct-add"><input id="ct-mk-${r.red}" type="password" class="ct-in" placeholder="${bs ? 'Contraseña de aplicación' : 'Token del bot'}" autocomplete="new-password"></div>
      <details class="ct-det"><summary>Dónde conseguirlo</summary><p>${_e(AYUDA[r.red] || '')}</p></details>
      <h5>Cuentas conectadas</h5><div class="ct-tags">${cs.map(_tagConexion).join('') || '<em>Ninguna todavía</em>'}</div>
      <div class="ct-add"><select id="ct-sc-${r.red}" class="ct-sel"><option value="">Cuenta personal (sin cliente)</option>${_clienteOpts('')}</select><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.conectarManual('${r.red}',this)">Conectar</button></div></article>`;
  }
  const _logoRed = red => { const k = (window.ContentKit && window.ContentKit.REDES[red]) || {}; return `<i class="ct-cl__logo" style="--c:${k.color || '#101828'}">${_e(k.corto || red.slice(0, 2))}</i>`; };
  async function conectarManual(red, btn) {
    const v = id => ((document.getElementById(id) || {}).value || '').trim();
    if (btn) btn.disabled = true;
    try { const r = await _post('/content/social/manual/' + red, { usuario: v('ct-mu-' + red), clave: v('ct-mk-' + red), client_id: v('ct-sc-' + red) }); _D.social = await _j('/content/social'); _pintar(); _toast('Conectado: ' + r.cuenta, 'success'); }
    catch (e) { _toast(e.message, 'error'); if (btn) btn.disabled = false; }
  }
  async function elegirTablero(id, tablero) {
    try { await _post('/content/social/connections/' + id + '/tableros', { tablero }); _D.social = await _j('/content/social'); _pintar(); _toast(tablero ? 'Tablero guardado' : 'Tableros actualizados'); } catch (e) { _toast(e.message, 'error'); }
  }
  async function guardarApp(red) {
    const id = (document.getElementById('ct-sa-' + red) || {}).value || '', secret = (document.getElementById('ct-ss-' + red) || {}).value || '';
    try { await _post('/content/social/apps/' + red, { app_id: id, secret }, 'PUT'); _D.social = await _j('/content/social'); _pintar(); _toast('Claves guardadas'); } catch (e) { _toast(e.message, 'error'); }
  }
  async function quitarApp(red) { if (!confirm('¿Quitar las claves de esta app? Las cuentas ya conectadas dejarán de renovarse.')) return; try { await _j('/content/social/apps/' + red, { method: 'DELETE' }); _D.social = await _j('/content/social'); _pintar(); } catch (e) { _toast(e.message, 'error'); } }
  async function conectar(red) {
    const cid = (document.getElementById('ct-sc-' + red) || {}).value || '';
    try { const r = await _j('/content/social/connect/' + red + '?client_id=' + cid); location.href = r.url; } catch (e) { _toast(e.message, 'error'); }
  }
  async function quitarConexion(id) { if (!confirm('¿Desconectar esta cuenta? Las piezas ya publicadas no se tocan.')) return; try { await _j('/content/social/connections/' + id, { method: 'DELETE' }); _D.social = await _j('/content/social'); _pintar(); } catch (e) { _toast(e.message, 'error'); } }
  function _volverConexion() {
    try { const q = new URLSearchParams(location.search); if (!q.get('conexion')) return; const ok = q.get('conexion') === 'ok'; _toast((ok ? 'Conectado: ' : 'No se pudo conectar: ') + (q.get('msg') || ''), ok ? 'success' : 'error'); q.delete('conexion'); q.delete('red'); q.delete('msg'); history.replaceState({}, '', location.pathname + '?' + q.toString()); } catch (_) {}
  }

  // ══ CLIENTES Y PILARES ══
  function _vClientes() {
    const cl = _D.clients || [];
    if (!cl.length) return '<div class="ct-empty">Todavía no tienes clientes. Créalos en Operaciones → Clientes y aparecerán aquí.</div>';
    return `<div class="ct-clients">${cl.map(c => {
      const ac = (_D.accounts || []).filter(a => a.client_id === c.id), pi = (_D.pillars || []).filter(p => p.client_id === c.id), n = (_D.pieces || []).filter(p => p.client_id === c.id);
      const redOpts = REDES.map(r => `<option value="${r[0]}">${r[1]}</option>`).join('');
      return `<article class="ct-cl"><header><span class="ct-chip" style="--h:${_hue(c.empresa || c.nombre)}">${_e(c.empresa || c.nombre)}</span><small>${n.length} piezas · ${n.filter(p => p.estado === 'publicado').length} publicadas</small></header>
        <h5>Cuentas</h5><div class="ct-tags">${ac.map(a => `<span class="ct-tag">${_e(_lbl(REDES, a.red))}${a.handle ? ' · ' + _e(a.handle) : ''}<button type="button" onclick="ContenidoModule.borrarCuenta(${a.id})" aria-label="Quitar">×</button></span>`).join('') || '<em>Sin cuentas</em>'}</div>
        <div class="ct-add"><select id="ct-ar-${c.id}" class="ct-sel">${redOpts}</select><input id="ct-ah-${c.id}" class="ct-search" placeholder="@usuario"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.addCuenta(${c.id})">Añadir</button></div>
        <h5>Pilares de contenido</h5><div class="ct-tags">${pi.map(p => `<span class="ct-tag"><i class="ct-pdot" style="background:${_e(p.color)}"></i>${_e(p.nombre)}<button type="button" onclick="ContenidoModule.borrarPilar(${p.id})" aria-label="Quitar">×</button></span>`).join('') || '<em>Sin pilares</em>'}</div>
        <div class="ct-add"><input id="ct-pn-${c.id}" class="ct-search" placeholder="Ej. Educativo, Producto, Testimonios…"><input id="ct-pc-${c.id}" type="color" class="ct-color" value="#00804C"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.addPilar(${c.id})">Añadir</button></div></article>`;
    }).join('')}</div>`;
  }

  // ── Render principal ──
  async function render(sec) {
    _sec = sec || _sec; const id = _sec === 'contenido' ? 'contenido-body' : _sec + '-body'; _host = document.getElementById(id); if (!_host) return;
    if (!_D) { _host.innerHTML = '<div class="ct-empty">Cargando…</div>'; try { await _load(); } catch (e) { _host.innerHTML = '<div class="ct-empty">No se pudo cargar: ' + _e(e.message) + '</div>'; return; } }
    if (_sec === 'contenido-conexiones' || _sec === 'contenido-escribir') { try { _D.social = await _j('/content/social'); } catch (_) {} if (_sec === 'contenido-conexiones') _volverConexion(); }
    if (_sec === 'contenido-voz') { try { _vz = await _j('/content/voice'); } catch (e) { _toast(e.message, 'error'); } }
    if (_sec === 'contenido-inspiracion') { try { await _inspCarga(); } catch (e) { _toast(e.message, 'error'); } }
    if (_sec === 'contenido-claude') { try { _cl = await _j('/content/mcp'); } catch (e) { _toast(e.message, 'error'); } }
    if (_ext.carga[_sec]) { try { await _ext.carga[_sec](); } catch (e) { _toast(e.message, 'error'); } }
    _pintar();
  }
  function _pintar() {
    if (!_host || !_D) return;
    const [t, s] = SECC[_sec] || SECC.contenido;
    const vistas = { 'contenido-voz': _vVoz, 'contenido-inspiracion': _vInsp, 'contenido-claude': _vClaude, 'contenido-escribir': _vEscribir, 'contenido-hoy': _vHoy, 'contenido-estrategia': _vEstrategia, 'contenido-ideas': _vIdeas, contenido: _vTablero, 'contenido-cal': _vCal, 'contenido-campanas': _vCampanas, 'contenido-biblioteca': _vBiblioteca, 'contenido-aprobaciones': _vAprobaciones, 'contenido-publicar': _vPublicar, 'contenido-analitica': _vAnalitica, 'contenido-informes': _vInformes, 'contenido-conexiones': _vConexiones, 'contenido-clientes': _vClientes };
    const sx = _host.querySelector('.ct-board') ? _host.querySelector('.ct-board').scrollLeft : 0, sy = _host.closest('.app-main') ? _host.closest('.app-main').scrollTop : 0;
    const hdA = _ext.cab[_sec] || { 'contenido-cal': _calCab }[_sec], vista = _ext.vistas[_sec] || vistas[_sec] || _vTablero;
    _host.innerHTML = `<div class="ct"><div class="ct-hd"><h2>${_e(t)}</h2><p>${_e(s)}</p>${hdA ? `<div class="ct-hd__a">${hdA()}</div>` : ''}</div>${vista()}</div>`;
    const b = _host.querySelector('.ct-board'); if (b) b.scrollLeft = sx; const am = _host.closest('.app-main'); if (am) am.scrollTop = sy;
  }
  function filtrar(k, v) { _f[k] = v; const was = k === 'q'; _pintar(); if (was) { const i = _host.querySelector('.ct-search'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } } }
  function mes(d) {
    const sem = _cal.modo === 'semana';
    if (_cal.modo === 'dia') { if (d === 0) _cal.d0 = _hoy(); else { const r = new Date((_cal.d0 || _hoy()) + 'T00:00:00'); r.setDate(r.getDate() + 14 * d); _cal.d0 = _iso(r); } _pintar(); return; }
    if (d === 0) { const n = new Date(); _cal.y = n.getFullYear(); _cal.m = n.getMonth(); _cal.sel = _hoy(); const r = new Date(n); r.setDate(r.getDate() - ((r.getDay() + 6) % 7)); _cal.ref = _iso(r); }
    else if (sem) { const r = new Date(_cal.ref + 'T00:00:00'); r.setDate(r.getDate() + 7 * d); _cal.ref = _iso(r); }
    else { _cal.m += d; if (_cal.m < 0) { _cal.m = 11; _cal.y--; } if (_cal.m > 11) { _cal.m = 0; _cal.y++; } }
    _pintar();
  }
  function modo(m) { _cal.modo = m; _pintar(); }
  function dia(k) { _cal.sel = _cal.sel === k ? '' : k; _pintar(); }
  function irDia(k) { _cal.sel = k; const d = new Date(k + 'T00:00:00'); _cal.y = d.getFullYear(); _cal.m = d.getMonth(); if (typeof window._novaSwitchTab === 'function') window._novaSwitchTab('contenido-cal'); }

  // ── Acciones rápidas ──
  async function capturar() {
    const t = document.getElementById('ct-q-t'), c = document.getElementById('ct-q-c'); const titulo = (t.value || '').trim(); if (!titulo) { t.focus(); return; }
    try { const r = await _post('/content/pieces', { titulo, client_id: c.value || null, estado: 'idea' }); _D.pieces.unshift(r); _pintar(); const i = document.getElementById('ct-q-t'); if (i) i.focus(); } catch (e) { _toast(e.message, 'error'); }
  }
  async function mover(id, estado) {
    const p = _D.pieces.find(x => x.id === id); if (!p || p.estado === estado) return; const prev = p.estado; p.estado = estado; _pintar();
    try { const r = await _post('/content/pieces/' + id, { estado }, 'PATCH'); Object.assign(p, r); _pintar(); } catch (e) { p.estado = prev; _pintar(); _toast(e.message, 'error'); }
  }
  function dragStart(ev, id) { _drag = id; try { ev.dataTransfer.setData('text/plain', String(id)); ev.dataTransfer.effectAllowed = 'move'; } catch (_) {} }
  function soltar(ev, estado) { ev.preventDefault(); ev.currentTarget.classList.remove('is-over'); if (_drag) mover(_drag, estado); _drag = null; }
  async function soltarDia(ev, k) {
    ev.preventDefault(); const id = _drag; _drag = null; const p = _D.pieces.find(x => x.id === id); if (!p) return; const prev = p.fecha_plan; p.fecha_plan = k; _pintar();
    try { const r = await _post('/content/pieces/' + id, { fecha_plan: k }, 'PATCH'); Object.assign(p, r); _pintar(); } catch (e) { p.fecha_plan = prev; _pintar(); _toast(e.message, 'error'); }
  }
  async function addCuenta(cid) { const red = document.getElementById('ct-ar-' + cid).value, handle = document.getElementById('ct-ah-' + cid).value; try { _D.accounts.push(await _post('/content/accounts', { client_id: cid, red, handle })); _pintar(); } catch (e) { _toast(e.message, 'error'); } }
  async function borrarCuenta(id) { try { await _j('/content/accounts/' + id, { method: 'DELETE' }); _D.accounts = _D.accounts.filter(a => a.id !== id); _pintar(); } catch (e) { _toast(e.message, 'error'); } }
  async function addPilar(cid) { const nombre = document.getElementById('ct-pn-' + cid).value, color = document.getElementById('ct-pc-' + cid).value; if (!nombre.trim()) { document.getElementById('ct-pn-' + cid).focus(); return; } try { _D.pillars.push(await _post('/content/pillars', { client_id: cid, nombre, color })); _pintar(); } catch (e) { _toast(e.message, 'error'); } }
  async function borrarPilar(id) { if (!confirm('¿Quitar este pilar? Las piezas que lo usan se quedan sin pilar.')) return; try { await _j('/content/pillars/' + id, { method: 'DELETE' }); _D.pillars = _D.pillars.filter(p => p.id !== id); _D.pieces.forEach(p => { if (p.pilar_id === id) p.pilar_id = null; }); _pintar(); } catch (e) { _toast(e.message, 'error'); } }

  // ══ EDITOR DE LA PIEZA (con vista previa por red) ══
  const _vacia = () => ({ id: 0, titulo: '', client_id: _f.client ? +_f.client : null, estado: 'idea', formato: 'post', redes: [], pilar_id: null, responsable: '', fecha_plan: '', hora_plan: '', brief: '', copy: {}, notas: '', checklist: [], enlaces: [], media: [], campaign_id: null, primer_comentario: '', hashtags: '' });
  function nueva(fecha) { _p = _vacia(); if (fecha) { _p.fecha_plan = fecha; _p.estado = 'desarrollo'; } _comments = []; _modal(); }
  function nuevaPara(cid, red) { _p = _vacia(); _p.client_id = cid; _p.redes = [red]; _p.estado = 'desarrollo'; const st = (_D.strategies || {})[cid] || {}; _p.hashtags = st.hashtags || ''; _comments = []; _modal(); }
  function nuevaCamp(id) { const c = _camp(id); _p = _vacia(); _p.campaign_id = id; _p.client_id = c ? c.client_id : null; _p.estado = 'desarrollo'; _comments = []; _modal(); }
  async function abrir(id) {
    const p = _D.pieces.find(x => x.id === id); if (!p) return;
    _p = JSON.parse(JSON.stringify(p)); _p.fecha_plan = p.fecha_plan ? _d10(p.fecha_plan) : ''; _p.media = p.media || []; _comments = []; _modal();
    try { _comments = await _j('/content/pieces/' + id + '/comments'); const b = document.getElementById('ct-cm'); if (b) b.innerHTML = _comentariosHtml(); } catch (_) {}
  }
  function _comentariosHtml() { return (_comments.length ? _comments.map(c => `<div class="ct-cmt"><b>${_e(c.autor || 'Equipo')}</b> <small>${_e(new Date(c.created_at).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small><div>${_e(c.texto)}</div></div>`).join('') : '<div class="ct-empty ct-empty--s">Sin comentarios.</div>'); }
  function _modal() {
    document.getElementById('ct-modal')?.remove(); _pvRed = '';
    const m = document.createElement('div'); m.id = 'ct-modal'; m.className = 'fin-pi-backdrop'; m.onclick = e => { if (e.target === m) cerrar(); };
    m.innerHTML = `<div class="fin-pi-box ct-box"><div class="fin-pi-box__hd"><h3>${_p.id ? 'Pieza' : 'Nueva pieza'}</h3><button class="fin-pi-x" onclick="ContenidoModule.cerrar()">✕</button></div>
      <div class="ct-split"><div class="flt-body ct-form" id="ct-form"></div><aside class="ct-pvw" id="ct-pvw"></aside></div>
      <div class="fin-pi-box__ft"><span>${_p.id ? `<button type="button" class="btn btn--ghost btn--sm ct-del" onclick="ContenidoModule.borrar()">Eliminar</button> <button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.duplicar()">Duplicar</button> <button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.pedirAprob()">Pedir aprobación</button>` : ''}</span>
        <div class="fin-pi-ft-btns"><button class="btn btn--ghost btn--sm" onclick="ContenidoModule.cerrar()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoModule.guardar()">Guardar</button></div></div></div>`;
    document.body.appendChild(m); recargar(); setTimeout(() => document.getElementById('ct-f-t')?.focus(), 30);
  }
  function _formHtml() {
    const p = _p, cli = (_D.clients || []).map(c => `<option value="${c.id}"${p.client_id === c.id ? ' selected' : ''}>${_e(_cliLbl(c))}</option>`).join('');
    const pil = (_D.pillars || []).filter(x => !p.client_id || x.client_id === p.client_id).map(x => `<option value="${x.id}"${p.pilar_id === x.id ? ' selected' : ''}>${_e(x.nombre)}</option>`).join('');
    const cps = (_D.campaigns || []).filter(x => !p.client_id || x.client_id === p.client_id).map(x => `<option value="${x.id}"${p.campaign_id === x.id ? ' selected' : ''}>${_e(x.nombre)}</option>`).join('');
    const etapas = ETAPAS.map(([k, l]) => `<option value="${k}"${p.estado === k ? ' selected' : ''}>${l}</option>`).join('');
    const fmt = FORMATOS.map(([k, l]) => `<option value="${k}"${p.formato === k ? ' selected' : ''}>${l}</option>`).join('');
    const team = (_D.team || []).map(n => `<option${p.responsable === n ? ' selected' : ''}>${_e(n)}</option>`).join('');
    const redes = REDES.map(([k, l]) => `<button type="button" class="ct-pick${p.redes.includes(k) ? ' on' : ''}" onclick="ContenidoModule.red('${k}')">${l}</button>`).join('');
    const st = (_D.strategies || {})[p.client_id] || {};
    const copy = p.redes.length ? p.redes.map(k => { const v = p.copy[k] || '', lim = LIMITE[k]; return `<label class="ct-lbl">${_e(_lbl(REDES, k))} <small id="ct-cc-${k}" class="${lim && v.length > lim ? 'is-over' : ''}">${v.length}${lim ? ' / ' + lim : ''}</small><textarea class="ct-ta" rows="4" oninput="ContenidoModule.copia('${k}',this)" onfocus="ContenidoModule.pvRed('${k}')" placeholder="Texto para ${_e(_lbl(REDES, k))}…">${_e(v)}</textarea></label>`; }).join('') + (p.redes.length > 1 ? `<button type="button" class="btn btn--ghost btn--sm" style="align-self:flex-start" onclick="ContenidoModule.copiarATodas()">Usar el texto de ${_e(_lbl(REDES, p.redes[0]))} en todas las redes</button>` : '') : '<div class="ct-empty ct-empty--s">Elige las redes arriba para escribir el texto de cada una.</div>';
    const chk = p.checklist.map((i, n) => `<div class="ct-chk"><input type="checkbox" ${i.ok ? 'checked' : ''} onchange="ContenidoModule.chk(${n},this.checked)"><span class="${i.ok ? 'is-ok' : ''}">${_e(i.t)}</span><button type="button" onclick="ContenidoModule.chkDel(${n})" aria-label="Quitar">×</button></div>`).join('');
    const enl = p.enlaces.map((i, n) => `<div class="ct-chk"><a href="${_e(i.u)}" target="_blank" rel="noopener">${_e(i.t || i.u)}</a><button type="button" onclick="ContenidoModule.enlDel(${n})" aria-label="Quitar">×</button></div>`).join('');
    const adj = (p.media || []).map(_med).filter(Boolean).map(m => `<div class="ct-att">${_mediaThumb(m)}<button type="button" onclick="ContenidoModule.desadjuntar(${m.id})" aria-label="Quitar">×</button></div>`).join('');
    return `${st.tono || st.no_decir || st.si_decir ? `<div class="ct-guia"><b>Guía de ${_e(_cliName(p.client_id))}</b>${st.tono ? `<span>Tono: ${_e(st.tono)}</span>` : ''}${st.si_decir ? `<span>Decir: ${_e(st.si_decir)}</span>` : ''}${st.no_decir ? `<span class="is-no">Evitar: ${_e(st.no_decir)}</span>` : ''}</div>` : ''}
      <label class="ct-lbl">Título o idea<input id="ct-f-t" class="ct-in" value="${_e(p.titulo)}" oninput="ContenidoModule._s('titulo',this.value)" placeholder="Ej. 3 errores al elegir un colchón"></label>
      <div class="ct-row3"><label class="ct-lbl">Cliente<select class="ct-in" onchange="ContenidoModule._s('client_id',this.value?+this.value:null);ContenidoModule._s('pilar_id',null);ContenidoModule._s('campaign_id',null);ContenidoModule.recargar()"><option value="">Sin cliente</option>${cli}</select></label>
        <label class="ct-lbl">Etapa<select class="ct-in" onchange="ContenidoModule._s('estado',this.value)">${etapas}</select></label>
        <label class="ct-lbl">Formato<select class="ct-in" onchange="ContenidoModule._s('formato',this.value)">${fmt}</select></label></div>
      <div class="ct-lbl">Redes<div class="ct-picks">${redes}</div></div>
      <div class="ct-row3"><label class="ct-lbl">Pilar<select class="ct-in" onchange="ContenidoModule._s('pilar_id',this.value?+this.value:null)"><option value="">—</option>${pil}</select></label>
        <label class="ct-lbl">Campaña<select class="ct-in" onchange="ContenidoModule._s('campaign_id',this.value?+this.value:null)"><option value="">—</option>${cps}</select></label>
        <label class="ct-lbl">Responsable<select class="ct-in" onchange="ContenidoModule._s('responsable',this.value)"><option value="">—</option>${team}</select></label></div>
      <div class="ct-lbl ct-dt">Fecha y hora de publicación<div><input type="date" class="ct-in" value="${_e(p.fecha_plan)}" onchange="ContenidoModule._s('fecha_plan',this.value)"><input type="time" class="ct-in" value="${_e(p.hora_plan)}" onchange="ContenidoModule._s('hora_plan',this.value)"></div></div>
      <label class="ct-lbl">Brief: de qué trata, objetivo y enfoque<textarea class="ct-ta" rows="3" oninput="ContenidoModule._s('brief',this.value)" placeholder="Qué queremos lograr con esta pieza, a quién le habla, idea central…">${_e(p.brief)}</textarea></label>
      <div class="ct-sec">Texto por red</div><div id="ct-copy" class="ct-copyw">${copy}</div>
      <label class="ct-lbl">Hashtags ${st.hashtags ? `<button type="button" class="ct-lk" onclick="ContenidoModule.hashBase()">usar los del cliente</button>` : ''}<textarea class="ct-ta" rows="2" oninput="ContenidoModule._s('hashtags',this.value);ContenidoModule.pv()" placeholder="#marca #tema">${_e(p.hashtags)}</textarea></label>
      <label class="ct-lbl">Primer comentario (opcional)<textarea class="ct-ta" rows="2" oninput="ContenidoModule._s('primer_comentario',this.value)" placeholder="Texto que se pone como primer comentario de la publicación">${_e(p.primer_comentario)}</textarea></label>
      <div class="ct-sec">Archivos de la pieza</div><div class="ct-atts">${adj || '<span class="ct-hint">Sin archivos todavía.</span>'}</div>
      <div class="ct-add"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.elegirMedia()">Elegir de la biblioteca</button><label class="btn btn--ghost btn--sm" style="cursor:pointer">Subir nuevo<input type="file" multiple accept="image/*,video/mp4,video/quicktime,video/webm,application/pdf" style="display:none" onchange="ContenidoModule.subirAqui(this.files)"></label></div>
      <div class="ct-sec">Pendientes</div><div id="ct-chk">${chk}</div><div class="ct-add"><input id="ct-chk-n" class="ct-in" placeholder="Ej. Grabar video, pedir logo…" onkeydown="if(event.key==='Enter'){event.preventDefault();ContenidoModule.chkAdd()}"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.chkAdd()">Añadir</button><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.chkSugerida()">Lista sugerida</button></div>
      <div class="ct-sec">Otros archivos y enlaces (Drive, Canva, Figma…)</div><div id="ct-enl">${enl}</div><div class="ct-add"><input id="ct-enl-t" class="ct-in" placeholder="Nombre"><input id="ct-enl-u" class="ct-in" placeholder="https://…" onkeydown="if(event.key==='Enter'){event.preventDefault();ContenidoModule.enlAdd()}"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.enlAdd()">Añadir</button></div>
      <label class="ct-lbl">Notas internas<textarea class="ct-ta" rows="2" oninput="ContenidoModule._s('notas',this.value)">${_e(p.notas)}</textarea></label>
      ${p.id ? `${p.aprob_estado === 'cambios' ? `<div class="ct-flag ct-flag--c">El cliente pidió cambios: ${_e(p.aprob_nota || '')}</div>` : ''}<label class="ct-lbl">Enlace de la publicación<input class="ct-in" value="${_e(p.link_publicado || '')}" oninput="ContenidoModule._s('link_publicado',this.value)" placeholder="https://…"></label>
      <div class="ct-sec">Comentarios</div><div id="ct-cm">${_comentariosHtml()}</div><div class="ct-add"><input id="ct-cm-n" class="ct-in" placeholder="Escribe un comentario…" onkeydown="if(event.key==='Enter'){event.preventDefault();ContenidoModule.comentar()}"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.comentar()">Enviar</button></div>` : ''}`;
  }
  function _pvHtml() {
    const p = _p, red = _pvRed && p.redes.includes(_pvRed) ? _pvRed : (p.redes[0] || ''), cn = _cliName(p.client_id), st = (_D.strategies || {})[p.client_id] || {};
    const acc = (_D.accounts || []).find(a => a.client_id === p.client_id && a.red === red), handle = acc && acc.handle ? acc.handle : '@' + cn.toLowerCase().replace(/[^a-z0-9]/g, '');
    const meds = (p.media || []).map(_med).filter(Boolean), txt = ((p.copy || {})[red] || '').trim(), lim = LIMITE[red], largo = lim && txt.length > lim;
    const tabs = p.redes.length > 1 ? `<div class="ct-pvt">${p.redes.map(r => `<button type="button" class="${r === red ? 'on' : ''}" onclick="ContenidoModule.pvRed('${r}')">${_e(_lbl(REDES, r))}</button>`).join('')}</div>` : '';
    if (!red) return '<div class="ct-pvh">Vista previa</div><div class="ct-empty ct-empty--s">Elige una red para ver cómo se verá la publicación.</div>';
    const media = meds.length ? `<div class="ct-pvm ct-pvm--${Math.min(meds.length, 4)}">${meds.slice(0, 4).map(m => _mediaThumb(m)).join('')}${meds.length > 1 ? `<span class="ct-pvn">1/${meds.length}</span>` : ''}</div>` : '';
    return `<div class="ct-pvh">Vista previa</div>${tabs}<div class="ct-pv ct-pv--${_e(red)}"><div class="ct-pv__h"><span class="ct-pv__av" style="--h:${_hue(cn)}">${_e(_ini(cn))}</span><div><b>${_e(cn)}</b><small>${_e(handle)} · ${_e(_lbl(REDES, red))}</small></div></div>
      ${red === 'instagram' || red === 'tiktok' || red === 'pinterest' ? media : ''}<div class="ct-pv__t">${txt ? _e(txt).replace(/\n/g, '<br>') : '<span class="ct-pv__ph">El texto aparecerá aquí…</span>'}${p.hashtags ? `<div class="ct-pv__h2">${_e(p.hashtags)}</div>` : ''}${st.firma ? `<div class="ct-pv__f">${_e(st.firma)}</div>` : ''}</div>
      ${red !== 'instagram' && red !== 'tiktok' && red !== 'pinterest' ? media : ''}<div class="ct-pv__a"><span>Me gusta</span><span>Comentar</span><span>Compartir</span></div></div>
      ${largo ? `<div class="ct-flag ct-flag--c">El texto supera el límite de ${_e(_lbl(REDES, red))} (${txt.length} / ${lim}).</div>` : ''}${p.redes.length && !meds.length && ['instagram', 'tiktok', 'pinterest', 'youtube'].includes(red) ? '<div class="ct-flag">Esta red necesita imagen o video.</div>' : ''}`;
  }
  function pv() { const el = document.getElementById('ct-pvw'); if (el) el.innerHTML = _pvHtml(); }
  function pvRed(k) { _pvRed = k; pv(); }
  function _s(k, v) { _p[k] = v; if (['titulo', 'client_id'].includes(k)) pv(); }
  function recargar() { const f = document.getElementById('ct-form'); if (!f) return; const sy = f.scrollTop; f.innerHTML = _formHtml(); f.scrollTop = sy; pv(); }
  function red(k) { const i = _p.redes.indexOf(k); if (i >= 0) _p.redes.splice(i, 1); else _p.redes.push(k); recargar(); }
  function copia(k, el) { _p.copy[k] = el.value; _pvRed = k; const c = document.getElementById('ct-cc-' + k), lim = LIMITE[k]; if (c) { c.textContent = el.value.length + (lim ? ' / ' + lim : ''); c.classList.toggle('is-over', !!(lim && el.value.length > lim)); } pv(); }
  function copiarATodas() { const base = (_p.copy[_p.redes[0]] || ''); _p.redes.forEach(r => { _p.copy[r] = base; }); recargar(); }
  function hashBase() { const st = (_D.strategies || {})[_p.client_id] || {}; _p.hashtags = st.hashtags || ''; recargar(); }
  function chk(n, ok) { _p.checklist[n].ok = ok; recargar(); }
  function chkDel(n) { _p.checklist.splice(n, 1); recargar(); }
  function chkAdd() { const i = document.getElementById('ct-chk-n'); const t = (i.value || '').trim(); if (!t) return; _p.checklist.push({ t, ok: false }); recargar(); setTimeout(() => document.getElementById('ct-chk-n')?.focus(), 10); }
  function chkSugerida() { (LISTAS[_p.formato] || LISTAS.otro).forEach(t => { if (!_p.checklist.some(i => i.t === t)) _p.checklist.push({ t, ok: false }); }); recargar(); }
  function enlDel(n) { _p.enlaces.splice(n, 1); recargar(); }
  function enlAdd() { const u = (document.getElementById('ct-enl-u').value || '').trim(), t = (document.getElementById('ct-enl-t').value || '').trim(); if (!u) return; _p.enlaces.push({ t, u: /^https?:\/\//i.test(u) ? u : 'https://' + u }); recargar(); }
  function desadjuntar(id) { _p.media = (_p.media || []).filter(x => x !== id); recargar(); }
  async function subirAqui(files) { if (!_p.client_id) { _toast('Elige primero el cliente de la pieza', 'error'); return; } await subir(files, { client_id: _p.client_id, attach: true }); }
  function elegirMedia() {
    _pick = {}; document.getElementById('ct-mini')?.remove();
    const ms = (_D.media || []).filter(m => !_p.client_id || m.client_id === _p.client_id);
    const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.style.zIndex = 10050; m.onclick = e => { if (e.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox ct-mbox--w"><div class="fin-pi-box__hd"><h3>Elegir de la biblioteca</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div><div class="flt-body"><div class="ct-media">${ms.map(x => `<div class="ct-m ct-m--pk${(_p.media || []).includes(x.id) ? ' on' : ''}" data-id="${x.id}" onclick="ContenidoModule.pickMedia(${x.id},this)">${_mediaThumb(x)}<div class="ct-m__i"><span>${_e(x.nombre)}</span></div></div>`).join('') || '<div class="ct-empty" style="grid-column:1/-1">No hay archivos de este cliente. Súbelos con «Subir nuevo».</div>'}</div></div><div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns"><button class="btn btn--primary btn--sm" onclick="ContenidoModule.pickOk()">Añadir a la pieza</button></div></div></div>`;
    document.body.appendChild(m); (_p.media || []).forEach(id => { _pick[id] = 1; });
  }
  function pickMedia(id, el) { if (_pick[id]) { delete _pick[id]; el.classList.remove('on'); } else { _pick[id] = 1; el.classList.add('on'); } }
  function pickOk() { _p.media = Object.keys(_pick).map(Number); document.getElementById('ct-mini').remove(); recargar(); }
  async function comentar() {
    const i = document.getElementById('ct-cm-n'); const texto = (i.value || '').trim(); if (!texto || !_p.id) return;
    try { _comments.push(await _post('/content/pieces/' + _p.id + '/comments', { texto })); i.value = ''; document.getElementById('ct-cm').innerHTML = _comentariosHtml(); const pz = _D.pieces.find(x => x.id === _p.id); if (pz) pz.n_comentarios = (pz.n_comentarios || 0) + 1; } catch (e) { _toast(e.message, 'error'); }
  }
  function cerrar() { document.getElementById('ct-modal')?.remove(); _p = null; }
  async function guardar() {
    if (!(_p.titulo || '').trim()) { _toast('Escribe un título o una idea', 'error'); document.getElementById('ct-f-t')?.focus(); return; }
    try {
      const r = _p.id ? await _post('/content/pieces/' + _p.id, _p, 'PUT') : await _post('/content/pieces', _p);
      const i = _D.pieces.findIndex(x => x.id === r.id); if (i >= 0) _D.pieces[i] = Object.assign(_D.pieces[i], r); else _D.pieces.unshift(r);
      cerrar(); _pintar(); _toast('Guardado');
    } catch (e) { _toast(e.message, 'error'); }
  }
  async function pedirAprob() {
    if (!_p || !_p.id) return; const id = _p.id, t = _p.titulo; await guardar(); if (_p) return;   // si no se pudo guardar, la ventana sigue abierta
    _ap.client = ''; await apCrear([id], t); _pintar();
  }
  async function borrar() {
    if (!_p || !_p.id || !confirm('¿Eliminar esta pieza? No se puede deshacer.')) return;
    try { await _j('/content/pieces/' + _p.id, { method: 'DELETE' }); _D.pieces = _D.pieces.filter(x => x.id !== _p.id); cerrar(); _pintar(); _toast('Pieza eliminada'); } catch (e) { _toast(e.message, 'error'); }
  }
  function duplicar() { if (!_p) return; const c = JSON.parse(JSON.stringify(_p)); c.id = 0; c.titulo = c.titulo + ' (copia)'; c.estado = 'desarrollo'; c.fecha_plan = ''; c.link_publicado = ''; c.aprob_estado = ''; c.checklist.forEach(i => { i.ok = false; }); _p = c; _comments = []; _modal(); }

  // ══ ESCRIBIR: compositor multirred (LinkedIn, Instagram, Facebook, X, Threads, TikTok) ══
  // Cada post es una pieza del módulo: un texto por red (piece.copy), archivos compartidos, y el borrador, el calendario
  // y «Publicar» siguen funcionando igual. Extras (encuesta, etiquetas, ocultar gancho) viajan en piece.extra.
  // Las reglas de cada red, la revisión, los hilos y las instrucciones para la IA viven en contenido-kit.js.
  const CK = window.ContentKit;
  const CW_EMOJI = ['👇', '👉', '✅', '❌', '🚀', '🔥', '💡', '📌', '📈', '📉', '🎯', '🧠', '⚠️', '⏱️', '💬', '🤝', '👀', '🙌', '💪', '✨', '📊', '💰', '🧩', '🔑', '📣', '🛠️', '🗓️', '📎', '🔁', '➡️', '1️⃣', '2️⃣', '3️⃣', '😅', '🙂', '🤔'];
  let _w = null, _wT = null, _wBusy = false, _snips = null, _wVista = 'desktop';
  const _wBase = o => Object.defineProperty(o, 'texto', { get() { return this.textos[this.red] || ''; }, set(v) { this.textos[this.red] = v; }, enumerable: false, configurable: true });
  const _wNuevo = () => { const b = _vacia(); b.client_id = null; b.formato = 'post'; b.redes = ['linkedin']; b.estado = 'desarrollo'; return _wBase({ base: b, id: 0, redes: ['linkedin'], red: 'linkedin', textos: { linkedin: '' }, conns: {}, tituloAuto: true, encuesta: null, media: [], primer: '', primerOn: false, etiquetas: [], oculto: false, opciones: {}, fecha: '', hora: '', estado: 'desarrollo', auto: false, pubs: {}, ia: null }); };
  const _wTitulo = (textos, redes, encuesta) => { const t = redes.map(r => (textos[r] || '').trim()).find(Boolean) || ''; const l = CK.plano((t.split('\n').find(x => x.trim()) || '').trim()); return (l || (encuesta && encuesta.pregunta) || 'Post sin título').slice(0, 80); };
  function _wDesde(p) {
    const x = p.extra || {}, copia = p.copy || {};
    let redes = CK.ORDEN.filter(r => (p.redes || []).includes(r)); if (!redes.length) redes = ['linkedin'];
    const textos = {}; redes.forEach(r => { textos[r] = copia[r] || ''; });
    const enc = x.encuesta ? { pregunta: x.encuesta.pregunta || '', opciones: (x.encuesta.opciones || []).slice(), dias: x.encuesta.dias || 3 } : null;
    const auto = !p.titulo || ['Post de LinkedIn', 'Post sin título'].includes(p.titulo) || p.titulo === _wTitulo(textos, redes, enc);
    return _wBase({ base: JSON.parse(JSON.stringify(p)), id: p.id, redes, red: redes[0], textos, conns: {}, tituloAuto: auto, encuesta: enc,
      media: (p.media || []).slice(), primer: p.primer_comentario || '', primerOn: !!p.primer_comentario, etiquetas: (x.etiquetas || []).slice(), oculto: !!x.ocultar_gancho, opciones: JSON.parse(JSON.stringify(x.opciones || {})),
      fecha: p.fecha_plan ? _d10(p.fecha_plan) : '', hora: p.hora_plan || '', estado: p.estado, auto: !!p.auto_publicar, pubs: Object.assign({}, p.publicaciones || {}), ia: null });
  }

  // ── Redes y cuentas ──
  const _rn = r => CK.REDES[r].n;
  const _wPrincipal = () => (_w.redes.includes('linkedin') ? 'linkedin' : _w.redes[0]);
  const _wAll = red => ((_D.social || {}).conexiones || []).filter(c => c.red === red && c.estado === 'ok');
  // Misma regla que usa el servidor al publicar: la cuenta del cliente de la pieza o una personal (sin cliente).
  function _wConn(red) {
    red = red || _w.red; const all = _wAll(red); if (!all.length) return null;
    const elegida = all.find(c => String(c.id) === String(_w.conns[red]));
    if (red === _wPrincipal()) {
      if (elegida) return elegida;
      if (!_w.base.client_id) return all.find(c => !c.client_id) || all[0];
      return all.find(c => c.client_id === _w.base.client_id) || all.find(c => !c.client_id) || null;
    }
    const cid = _wCid(), ok = c => !c.client_id || c.client_id === cid;
    if (elegida && ok(elegida)) return elegida;
    return all.find(c => c.client_id && c.client_id === cid) || all.find(c => !c.client_id) || null;
  }
  function _wCid() { if (_w.base.client_id) return _w.base.client_id; const c = _wConn(_wPrincipal()); return c ? c.client_id : null; }
  const _wOk = r => !!(_w.pubs[r] && _w.pubs[r].ok);
  const _wTodoPub = () => _w.redes.every(_wOk);
  const _wTargets = () => _w.redes.filter(r => _SOC.includes(r) && !_wOk(r) && _wConn(r));
  const _wMed = () => _w.media.map(_med).filter(Boolean);
  const _wCtx = () => { const ms = _wMed(); return { imagenes: ms.filter(m => m.tipo === 'imagen').length, video: ms.some(m => m.tipo === 'video'), documento: ms.some(m => m.tipo === 'documento') }; };
  const _wFirma = () => (((_D.strategies || {})[_wCid()] || {}).firma || '');
  // Exactamente lo que sale al publicar: texto de la red + hashtags de la pieza + firma del cliente.
  const _wFinal = r => [(_w.textos[r] || '').trim(), _w.base.hashtags, _wFirma()].filter(Boolean).join('\n\n');
  const _wLargo = r => CK.largo(r, _wFinal(r));
  const _wTieneContenido = () => !!(_w.redes.some(r => (_w.textos[r] || '').trim()) || (_w.encuesta && (_w.encuesta.pregunta || '').trim()) || _w.media.length);

  // ── Guardado ──
  function _wPieza() {
    const w = _w, b = JSON.parse(JSON.stringify(w.base)), enc = w.redes.includes('linkedin') ? w.encuesta : null;
    if (!w.id || w.tituloAuto) b.titulo = _wTitulo(w.textos, [_wPrincipal()].concat(w.redes), enc);
    b.redes = (b.redes || []).filter(r => !CK.ORDEN.includes(r)).concat(w.redes);
    const copia = Object.assign({}, b.copy); CK.ORDEN.forEach(r => { delete copia[r]; }); w.redes.forEach(r => { copia[r] = w.textos[r] || ''; }); b.copy = copia;
    if (['post', 'carrusel'].includes(b.formato)) b.formato = _wCtx().documento ? 'carrusel' : 'post';
    b.media = w.media; b.primer_comentario = w.primerOn && w.redes.includes('linkedin') ? w.primer : ''; b.fecha_plan = w.fecha; b.hora_plan = w.hora; b.estado = w.estado;
    b.client_id = _wCid();
    // Se conserva lo que otras pantallas guardan en extra (columna del tablero, etc.); el compositor solo pisa lo suyo.
    b.extra = Object.assign({}, (w.base && w.base.extra) || {}, { etiquetas: w.etiquetas, ocultar_gancho: w.oculto }); delete b.extra.opciones; delete b.extra.encuesta;
    const op = {}; w.redes.forEach(r => { if (w.opciones && w.opciones[r] && Object.keys(w.opciones[r]).length) op[r] = w.opciones[r]; }); if (Object.keys(op).length) b.extra.opciones = op;
    if (enc && ((enc.pregunta || '').trim() || enc.opciones.some(o => (o || '').trim()))) b.extra.encuesta = enc;
    return b;
  }
  const _wSaved = s => { const el = document.getElementById('cw-saved'); if (el) el.textContent = s; };
  function _wDirty() { if (_wTodoPub()) return; _wSaved('Sin guardar…'); clearTimeout(_wT); _wT = setTimeout(() => _wGuardar(true), 1200); }
  async function _wGuardar(silencioso) {
    clearTimeout(_wT); if (!_w) return 0;
    while (_wBusy) await new Promise(r => setTimeout(r, 100));
    if (!_wTieneContenido() || _wTodoPub()) return _w.id || 0;
    _wBusy = true;
    const w = _w;
    try {
      const b = _wPieza(), r = w.id ? await _post('/content/pieces/' + w.id, b, 'PUT') : await _post('/content/pieces', b);
      const i = _D.pieces.findIndex(x => x.id === r.id); if (i >= 0) _D.pieces[i] = Object.assign(_D.pieces[i], r); else _D.pieces.unshift(r);
      w.id = r.id; w.base = JSON.parse(JSON.stringify(Object.assign({}, _D.pieces.find(x => x.id === r.id) || r))); _wSaved('Guardado ✓'); return r.id;
    } catch (e) { _wSaved('No se pudo guardar'); if (!silencioso) _toast(e.message, 'error'); return 0; } finally { _wBusy = false; }
  }

  // ── Barra de redes ──
  const _wBadge = (r, cls) => `<i class="cw-nb ${cls || ''}" style="--c:${CK.REDES[r].color}">${_e(CK.REDES[r].corto)}</i>`;
  function _wRedesHtml() {
    const chip = r => { const ok = _wOk(r), mal = !ok && _wLargo(r) > CK.REDES[r].max, falla = !ok && _w.pubs[r] && _w.pubs[r].error;
      return `<span class="cw-net${r === _w.red ? ' on' : ''}"><button type="button" class="cw-net__b" onclick="ContenidoModule.wRed('${r}')" aria-pressed="${r === _w.red}">${_wBadge(r)}${_e(_rn(r))}${ok ? '<em class="is-ok" title="Publicado">✓</em>' : falla ? '<em class="is-bad" title="Falló al publicar">!</em>' : mal ? '<em class="is-bad" title="Se pasa de caracteres">!</em>' : ''}</button>${r === _w.red && _w.redes.length > 1 && !ok ? `<button type="button" class="cw-net__x" onclick="ContenidoModule.wRedDel('${r}')" aria-label="Quitar ${_e(_rn(r))}">×</button>` : ''}</span>`; };
    return _w.redes.map(chip).join('') + (_w.redes.length < CK.ORDEN.length || _w.redes.length > 1 ? `<button type="button" class="cw-net__add" onclick="ContenidoModule.wRedMenu(this)">+ Red</button>` : '');
  }
  function wRed(r) { if (_w.red === r) return; _w.red = r; _wRepintar(); }
  function wRedMenu(btn) {
    const faltan = CK.ORDEN.filter(r => !_w.redes.includes(r));
    const sub = r => (!_SOC.includes(r) ? 'Se publica a mano (copiar y abrir)' : _wAll(r).length ? 'Cuenta conectada' : 'Sin conectar todavía');
    _pop(btn, `${faltan.length ? '<div class="cw-mh">Añadir red</div>' + faltan.map(r => `<button type="button" class="cw-mi" onclick="ContenidoModule.wRedAdd('${r}')">${_wBadge(r, 'cw-nb--l')}<span><b>${_e(_rn(r))}</b><small>${sub(r)}</small></span></button>`).join('') : ''}${_w.redes.length > 1 ? `<button type="button" class="cw-mi cw-mi--add" onclick="ContenidoModule.wIgualar()"><span class="cw-mi__ic">=</span><span><b>Usar el texto de ${_e(_rn(_w.red))} en todas</b><small>Reemplaza lo escrito en las otras</small></span></button>` : ''}`, 'cw-pop--dn');
  }
  function wRedAdd(r) {
    document.getElementById('cw-pop')?.remove(); if (_w.redes.includes(r)) return;
    if (!(_w.textos[r] || '').trim()) _w.textos[r] = _w.texto;
    _w.redes = CK.ORDEN.filter(x => x === r || _w.redes.includes(x)); _w.red = r; _wDirty(); _wRepintar();
  }
  function wRedDel(r) { if (_w.redes.length < 2 || _wOk(r)) return; _w.redes = _w.redes.filter(x => x !== r); if (_w.red === r) _w.red = _w.redes[0]; _wDirty(); _wRepintar(); }
  function wIgualar() {
    document.getElementById('cw-pop')?.remove(); const t = _w.texto, otras = _w.redes.filter(r => r !== _w.red && !_wOk(r));
    if (otras.some(r => (_w.textos[r] || '').trim() && _w.textos[r] !== t) && !confirm('Las otras redes tienen texto distinto. ¿Reemplazarlo con el de ' + _rn(_w.red) + '?')) return;
    otras.forEach(r => { _w.textos[r] = t; }); _wDirty(); _wRepintar(); _toast('Mismo texto en todas las redes');
  }

  // ── Texto, gancho y avisos en vivo ──
  const _conGancho = r => r !== 'x' && r !== 'threads';
  function _wGanchoHtml() {
    if (_w.oculto || !_conGancho(_w.red) || !_w.texto.trim()) return '';
    const c = CK.corte(_w.red, _w.texto, false);
    return `<div class="cw-hook"><span class="cw-hook__l">Gancho</span><span class="cw-hook__t">${_e(c.vis.replace(/\n\s*\n/g, '\n').trim()).replace(/\n/g, '<br>')}</span>${c.cortado ? '<em>…ver más</em>' : ''}<small>${c.vis.length}/${c.lim}</small></div>`;
  }
  function _wExtraHtml() {
    const r = _w.red, out = [], n = _wLargo(r), max = CK.REDES[r].max, firma = _wFirma(), tags = _w.base.hashtags;
    if (n > max && (r === 'x' || r === 'threads')) out.push(`<div class="cw-note cw-note--warn">Se pasa por ${n - max} caracteres: se publicará como hilo.<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.wHilo()">Ver como hilo (${CK.partirHilo(_wFinal(r), max).length})</button></div>`);
    if (tags || firma) out.push(`<div class="cw-add"><b>Al publicar se añade al final:</b> <span>${_e([tags, firma].filter(Boolean).join(' · ').replace(/\s+/g, ' ').slice(0, 140))}</span>${tags ? '<button type="button" class="cw-lk" onclick="ContenidoModule.wSinTags()">Quitar hashtags</button>' : ''}</div>`);
    if (_w.encuesta && r !== 'linkedin' && _w.redes.includes('linkedin')) out.push('<div class="cw-add">La encuesta sale solo en LinkedIn.</div>');
    return out.join('');
  }
  function wSinTags() { _w.base.hashtags = ''; _wDirty(); _wRepintar(); }
  function _wCuentaTxt() { const n = _wLargo(_w.red), max = CK.REDES[_w.red].max; return { t: n + ' / ' + max, over: n > max, warn: n > max * 0.9 && n <= max }; }
  function _wVivo() {
    const k = _wCuentaTxt(), el = document.getElementById('cw-count'); if (el) { el.textContent = k.t; el.classList.toggle('is-over', k.over); el.classList.toggle('is-warn', k.warn); }
    const set = (id, h) => { const x = document.getElementById(id); if (x && x.innerHTML !== h) x.innerHTML = h; };
    set('cw-hookw', _wGanchoHtml()); set('cw-extra', _wExtraHtml()); set('cw-nets', _wRedesHtml()); set('cw-rev', _wRevHtml());
  }
  function wTexto(el) { _w.texto = el.value; _wVivo(); _wDirty(); }
  function wGancho() { _w.oculto = !_w.oculto; _wDirty(); _wRepintar(); }

  // ── Formato ──
  // Se escribe con insertText para que Ctrl+Z siga funcionando.
  function _wInserta(ta, ini, fin, nuevo, sel) {
    ta.focus(); ta.setSelectionRange(ini, fin);
    let hecho = false; try { hecho = document.execCommand('insertText', false, nuevo); } catch (_) {}
    if (!hecho || ta.value.slice(ini, ini + nuevo.length) !== nuevo) ta.value = ta.value.slice(0, ini) + nuevo + ta.value.slice(hecho ? ini + nuevo.length : fin);
    if (sel) ta.setSelectionRange(ini, ini + nuevo.length); else ta.setSelectionRange(ini + nuevo.length, ini + nuevo.length);
    wTexto(ta);
  }
  function wFmt(k) {
    const ta = document.getElementById('cw-ta'); if (!ta || ta.readOnly) return;
    let a = ta.selectionStart, b = ta.selectionEnd; const v = ta.value;
    if (k === 'negrita' || k === 'cursiva') {
      if (a === b) { _toast('Selecciona primero el texto', 'info'); ta.focus(); return; }
      _wInserta(ta, a, b, CK.alternar(v.slice(a, b), k), true);
    } else if (k === 'lista' || k === 'num') {
      a = v.lastIndexOf('\n', a - 1) + 1; let f = v.indexOf('\n', b > a && v[b - 1] === '\n' ? b - 1 : b); b = f < 0 ? v.length : f;
      if (!v.slice(a, b).trim()) { _wInserta(ta, a, b, k === 'num' ? '1. ' : '• ', false); return; }
      _wInserta(ta, a, b, CK.lista(v.slice(a, b), k === 'num' ? '1' : '•'), true);
    } else if (k === 'airear') {
      const n = CK.airear(v); if (n === v) { _toast('Ya está bien separado', 'info'); return; }
      _wInserta(ta, 0, v.length, n, false);
    }
  }
  function wTecla(ev) { if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey) return; const k = ev.key.toLowerCase(); if (k !== 'b' && k !== 'i') return; ev.preventDefault(); wFmt(k === 'b' ? 'negrita' : 'cursiva'); }
  function wEmojis(btn) { _pop(btn, `<div class="cw-mh">Emojis</div><div class="cw-emo">${CW_EMOJI.map(x => `<button type="button" onclick="ContenidoModule.wEmoji('${x}')">${x}</button>`).join('')}</div>`); }
  function wEmoji(x) { const ta = document.getElementById('cw-ta'); document.getElementById('cw-pop')?.remove(); if (ta && !ta.readOnly) _wInserta(ta, ta.selectionStart, ta.selectionEnd, x, false); }

  // ── IA: Nova arma la instrucción con tu voz; la IA la pone la que ya usas ──
  const _mia = (ic, t, d, on) => `<button type="button" class="cw-mi" onclick="${on}"><span class="cw-mi__ic">${ic}</span><span><b>${t}</b><small>${d}</small></span></button>`;
  function wIA(btn) {
    const hay = !!_w.texto.trim(), li = _w.red === 'linkedin';
    const it = (k, ic, d) => _mia(ic, CK.ACCIONES[k][0], d, `ContenidoModule.wIAPide('${k}')`);
    _pop(btn, `<div class="cw-mh">IA con tu voz</div>${hay ? it('ganchos', '⚡', '5 primeras líneas distintas') + it('mejorar', '✨', 'Más claro y específico') + it('acortar', '✂️', 'A la mitad') + it('versiones', '🔀', 'Historia, lista y opinión') + _mia('🔁', 'Adaptar a otra red', 'Reescrito con su estilo y límites', "ContenidoModule.wIAAdaptar(document.getElementById('cw-b-ia'))") + it('carrusel', '🗂️', 'Láminas listas para el estudio') + it('hashtags', '#', 'Los que convienen en esta red') : it('idea', '💡', 'Escribe tus notas y conviértelas en post') + '<div class="cw-none">Escribe una idea o unas notas en el editor y vuelve aquí.</div>'}${li && _w.id ? _mia('🤖', 'Que lo haga Claude conectado', 'Edita el borrador sin que pegues nada', 'ContenidoModule.wIAClaude()') : ''}`, 'cw-pop--w cw-pop--ia');
  }
  function wIAAdaptar(btn) { _pop(btn, `<div class="cw-mh">Adaptar a</div>${CK.ORDEN.filter(r => r !== _w.red && !_wOk(r)).map(r => `<button type="button" class="cw-mi" onclick="ContenidoModule.wIAPide('adaptar','${r}')">${_wBadge(r, 'cw-nb--l')}<span><b>${_e(_rn(r))}</b><small>Máximo ${CK.REDES[r].max} caracteres</small></span></button>`).join('')}`, 'cw-pop--w'); }
  async function wIAPide(accion, destino) {
    document.getElementById('cw-pop')?.remove();
    if (!_w.texto.trim()) { _toast('Escribe primero una idea o unas notas', 'info'); document.getElementById('cw-ta')?.focus(); return; }
    if (!_vz) { try { _vz = await _j('/content/voice'); } catch (_) {} }
    const ins = CK.instruccionIA(accion, { red: _w.red, destino, texto: _w.texto, voz: (_vz && _vz.voz) || {} });
    await _copiar(ins, 'Instrucción copiada: pégala en tu IA');
    if (destino) wRedAdd(destino);
    const vozVacia = !(_vz && _vz.voz && (_vz.voz.tono || _vz.voz.nicho));
    _w.ia = { red: _w.red, soloLeer: accion === 'ganchos' || accion === 'hashtags', carrusel: accion === 'carrusel', voz: vozVacia, previo: null };
    _wRepintar();
  }
  function wIAClaude() { document.getElementById('cw-pop')?.remove(); _wGuardar(true).then(id => { if (!id) return; _copiar(`Mejora el borrador #${id} de Nova: léelo con get_draft y mi voz con get_voice, propón los cambios aquí y, cuando yo los apruebe, guárdalos con update_draft. No publiques nada.`, 'Pedido copiado: pégalo en tu chat con Claude'); _w.ia = { claude: true, red: _w.red }; _wRepintar(); }); }
  async function wIAPegar() {
    let t = ''; try { t = (await navigator.clipboard.readText()) || ''; } catch (_) { _toast('El navegador no dejó leer el portapapeles: pega con Ctrl+V en el editor', 'info'); document.getElementById('cw-ta')?.focus(); return; }
    t = t.trim().replace(/^"""\s*|\s*"""$/g, '');
    if (!t) { _toast('El portapapeles está vacío', 'error'); return; }
    if (/^Eres quien escribe mis publicaciones/.test(t)) { _toast('Eso es la instrucción: copia la respuesta de tu IA y vuelve a pulsar', 'error'); return; }
    const previo = _w.texto; _w.texto = t; _w.ia.previo = previo; _wDirty(); _wRepintar(); _toast('Texto reemplazado');
  }
  function wIADeshacer() { if (!_w.ia || _w.ia.previo === null) return; _w.red = _w.ia.red; _w.texto = _w.ia.previo; _w.ia.previo = null; _wDirty(); _wRepintar(); }
  function wIACerrar() { _w.ia = null; _wRepintar(); }
  async function wRecargar() { const id = _w.id; if (!id) return; try { await _load(); const p = _D.pieces.find(x => x.id === id); if (p) { const red = _w.red; _w = _wDesde(p); if (_w.redes.includes(red)) _w.red = red; } _wRepintar(); _toast('Borrador actualizado'); } catch (e) { _toast(e.message, 'error'); } }
  function _wIAHtml() {
    const a = _w.ia; if (!a || a.red !== _w.red) return '';
    const x = '<button type="button" class="cw-x" onclick="ContenidoModule.wIACerrar()" aria-label="Cerrar">×</button>';
    if (a.claude) return `<div class="cw-ia"><span><b>Pedido copiado.</b> Pégalo en tu chat con Claude y, cuando termine, trae los cambios.</span><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.wRecargar()">Traer cambios</button>${x}</div>`;
    return `<div class="cw-ia"><span><b>Instrucción copiada.</b> ${a.soloLeer ? 'Pégala en tu IA y elige lo que te sirva.' : 'Pégala en tu IA, copia su respuesta y vuelve.'}${a.voz ? ' <button type="button" class="cw-lk" onclick="window._novaSwitchTab(\'contenido-voz\')">Completa «Mi voz» para que suene a ti</button>' : ''}</span>${a.soloLeer ? '' : a.previo === null ? '<button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.wIAPegar()">Pegar respuesta</button>' : '<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.wIADeshacer()">Deshacer</button>'}${x}</div>`;
  }

  // ── Hilo (X / Threads) ──
  function wHilo() {
    const r = _w.red, ts = CK.partirHilo(_wFinal(r), CK.REDES[r].max);
    _wModal('cw-hilobox', 'Hilo para ' + _rn(r) + ' · ' + ts.length + ' partes', `<p class="ct-hint">Publícalo en orden: la primera parte como post y las demás como respuestas.</p>${ts.map((t, i) => `<div class="cw-hilo"><div class="cw-hilo__t">${_e(t).replace(/\n/g, '<br>')}</div><div class="cw-hilo__f"><small>${CK.largo(r, t)} / ${CK.REDES[r].max}</small><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.wHiloCopiar(${i},this)">Copiar parte ${i + 1}</button></div></div>`).join('')}`);
  }
  async function wHiloCopiar(i, btn) { const r = _w.red, t = CK.partirHilo(_wFinal(r), CK.REDES[r].max)[i]; if (t === undefined) return; await _copiar(t, 'Parte ' + (i + 1) + ' copiada'); if (btn) { btn.textContent = 'Copiada ✓'; btn.classList.add('is-done'); } }
  function _wModal(cls, titulo, cuerpo, pie) {
    document.getElementById('ct-mini')?.remove();
    const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.style.zIndex = 10050; m.onclick = e => { if (e.target === m) m.remove(); };
    m.innerHTML = `<div class="fin-pi-box ct-mbox ${cls}"><div class="fin-pi-box__hd"><h3>${_e(titulo)}</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div><div class="flt-body" id="cw-mbody">${cuerpo}</div>${pie || ''}</div>`;
    document.body.appendChild(m); return m;
  }

  // ── Encuesta ──
  function wEncuesta() {
    document.getElementById('cw-pop')?.remove();
    if (_w.media.length && !confirm('Una encuesta no puede ir con imágenes, video ni documento. ¿Quitar los archivos del post?')) return;
    _w.media = []; _w.encuesta = _w.encuesta || { pregunta: '', opciones: ['', ''], dias: 3 }; _wDirty(); _wRepintar(); setTimeout(() => document.getElementById('cw-enc-q')?.focus(), 30);
  }
  function wEnc(k, v) { _w.encuesta[k] = v; _wDirty(); }
  function wEncOp(i, v) { _w.encuesta.opciones[i] = v; _wDirty(); }
  function wEncAdd() { if (_w.encuesta.opciones.length < 4) { _w.encuesta.opciones.push(''); _wRepintar(); } }
  function wEncDel(i) { if (_w.encuesta.opciones.length > 2) { _w.encuesta.opciones.splice(i, 1); _wDirty(); _wRepintar(); } }
  function wEncDias(d) { _w.encuesta.dias = d; _wDirty(); _wRepintar(); }
  function wEncQuitar() { _w.encuesta = null; _wDirty(); _wRepintar(); }
  function _wEncHtml() {
    const e = _w.encuesta; if (!e || _w.red !== 'linkedin') return '';
    return `<div class="cw-poll"><div class="cw-poll__h"><b>Encuesta</b><button type="button" class="cw-x" onclick="ContenidoModule.wEncQuitar()" aria-label="Quitar la encuesta">×</button></div>
      <input id="cw-enc-q" class="ct-in" maxlength="140" value="${_e(e.pregunta)}" placeholder="Tu pregunta (máx. 140)" oninput="ContenidoModule.wEnc('pregunta',this.value)">
      ${e.opciones.map((o, i) => `<div class="cw-poll__o"><input class="ct-in" maxlength="30" value="${_e(o)}" placeholder="Opción ${i + 1} (máx. 30)" oninput="ContenidoModule.wEncOp(${i},this.value)">${e.opciones.length > 2 ? `<button type="button" class="cw-x" onclick="ContenidoModule.wEncDel(${i})" aria-label="Quitar opción">×</button>` : ''}</div>`).join('')}
      <div class="cw-poll__f">${e.opciones.length < 4 ? '<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.wEncAdd()">+ Opción</button>' : ''}<span class="cw-seg">${[1, 3, 7, 14].map(d => `<button type="button" class="${e.dias === d ? 'on' : ''}" onclick="ContenidoModule.wEncDias(${d})">${d} ${d === 1 ? 'día' : 'días'}</button>`).join('')}</span></div></div>`;
  }

  // ── Archivos (los mismos para todas las redes) ──
  function _wAjustaMedia(ids) {
    const ms = ids.map(_med).filter(Boolean), doc = ms.find(m => m.tipo === 'documento'), vid = ms.find(m => m.tipo === 'video');
    if (doc) { if (ms.length > 1) _toast('Un documento va solo en el post: dejé solo ese', 'info'); return [doc.id]; }
    if (vid) { if (ms.length > 1) _toast('Un video va solo en el post: dejé solo ese', 'info'); return [vid.id]; }
    const max = _w.redes.includes('linkedin') ? 9 : 10; if (ms.length > max) _toast('Máximo ' + max + ' imágenes', 'info');
    return ms.slice(0, max).map(m => m.id);
  }
  function _wPonMedia(ids) { _w.media = _wAjustaMedia(ids); if (_w.media.length && _w.encuesta) { _w.encuesta = null; _toast('Quité la encuesta: no puede ir con archivos', 'info'); } _wDirty(); _wRepintar(); }
  function wQuitarMedia(id) { _w.media = _w.media.filter(x => x !== id); _wDirty(); _wRepintar(); }
  function wMover(id, d) { const i = _w.media.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= _w.media.length) return; [_w.media[i], _w.media[j]] = [_w.media[j], _w.media[i]]; _wDirty(); _wRepintar(); }
  async function wSubir(files) {
    files = [...(files || [])]; if (!files.length) return;
    const fd = new FormData(); files.forEach(f => fd.append('files', f)); const cid = _wCid(); if (cid) fd.append('client_id', cid); _toast('Subiendo ' + files.length + ' archivo(s)…', 'info');
    try {
      const r = await apiFetch(_api() + '/content/media', { method: 'POST', body: fd }), d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo subir');
      _D.media = (d.media || []).concat(_D.media || []);
      if (d.skipped && d.skipped.length) _toast('No se aceptó: ' + d.skipped.join(', '), 'error');
      _wPonMedia(_w.media.concat((d.media || []).map(m => m.id)));
    } catch (e) { _toast(e.message, 'error'); }
  }
  function wSoltar(ev) { ev.preventDefault(); ev.currentTarget.classList.remove('is-drop'); const f = ev.dataTransfer && ev.dataTransfer.files; if (f && f.length && !_wTodoPub()) wSubir(f); }
  function wSobre(ev) { if (ev.dataTransfer && [...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); ev.currentTarget.classList.add('is-drop'); } }
  function wBiblio() {
    document.getElementById('cw-pop')?.remove(); _pick = {}; _w.media.forEach(id => { _pick[id] = 1; });
    _wModal('ct-mbox--w', 'Elegir de la biblioteca', `<div class="ct-media">${(_D.media || []).map(x => `<div class="ct-m ct-m--pk${_pick[x.id] ? ' on' : ''}" onclick="ContenidoModule.pickMedia(${x.id},this)">${_mediaThumb(x)}<div class="ct-m__i"><span>${_e(x.nombre)}</span></div></div>`).join('') || '<div class="ct-empty" style="grid-column:1/-1">Todavía no hay archivos. Súbelos con «Archivo».</div>'}</div>`, '<div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns"><button class="btn btn--primary btn--sm" onclick="ContenidoModule.wBiblioOk()">Usar en el post</button></div></div>');
  }
  function wBiblioOk() { const ids = Object.keys(_pick || {}).map(Number); document.getElementById('ct-mini')?.remove(); _wPonMedia(ids); }
  function _wAdjHtml() {
    const ms = _wMed(); if (!ms.length) return '';
    return `<div class="cw-atts">${ms.map((m, i) => `<div class="cw-att">${_mediaThumb(m)}${m.tipo === 'documento' ? `<span class="cw-att__n">${_e(m.nombre)}</span>` : ''}<button type="button" class="cw-x" onclick="ContenidoModule.wQuitarMedia(${m.id})" aria-label="Quitar">×</button>${ms.length > 1 ? `<span class="cw-att__mv">${i ? `<button type="button" onclick="ContenidoModule.wMover(${m.id},-1)" aria-label="Mover antes">‹</button>` : ''}<b>${i + 1}</b>${i < ms.length - 1 ? `<button type="button" onclick="ContenidoModule.wMover(${m.id},1)" aria-label="Mover después">›</button>` : ''}</span>` : ''}</div>`).join('')}</div>`;
  }

  // ── Menús propios (sin <select>): posicionados sobre la barra ──
  function _pop(anchor, html, cls) {
    if (!anchor) return null;
    const r = anchor.getBoundingClientRect();
    document.getElementById('cw-pop')?.remove();
    const d = document.createElement('div'); d.id = 'cw-pop'; d.className = 'cw-pop ' + (cls || ''); d.innerHTML = html; document.body.appendChild(d);
    const ancho = d.offsetWidth, alto = d.offsetHeight;
    const left = Math.max(8, Math.min(r.left, innerWidth - ancho - 8)); let top = r.top - alto - 8, up = true;
    if (top < 8 || (cls || '').includes('cw-pop--dn')) { if (r.bottom + 8 + alto <= innerHeight - 8) { top = r.bottom + 8; up = false; } else top = Math.max(8, top); }
    d.style.left = left + 'px'; d.style.top = top + 'px'; d.style.transformOrigin = (up ? 'bottom' : 'top') + ' left';
    setTimeout(() => { const off = ev => { if (!d.isConnected) { document.removeEventListener('mousedown', off, true); return; } if (!d.contains(ev.target)) { d.remove(); document.removeEventListener('mousedown', off, true); } }; document.addEventListener('mousedown', off, true); }, 0);
    return d;
  }
  const _ic = p => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const IC = { img: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>', doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>', vid: '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="M16 10l6-3v10l-6-3z"/>', lib: '<path d="M4 4h5v16H4zM11 4h5v16h-5z"/><path d="M18 5l3 1-4 14-3-1"/>', poll: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', snip: '<path d="M7 8l-4 4 4 4M17 8l4 4-4 4M14 4l-4 16"/>' };
  const _mi = (ic, t, d, on) => `<button type="button" class="cw-mi" onclick="${on}"><span class="cw-mi__ic">${_ic(IC[ic])}</span><span><b>${t}</b><small>${d}</small></span></button>`;
  function wMenu(kind, btn) {
    if (kind === 'media') {
      const fila = (ic, t, d, accept, multi) => `<label class="cw-mi"><span class="cw-mi__ic">${_ic(IC[ic])}</span><span><b>${t}</b><small>${d}</small></span><input type="file" ${multi ? 'multiple' : ''} accept="${accept}" hidden onchange="ContenidoModule.wSubir(this.files);document.getElementById('cw-pop')?.remove()"></label>`;
      _pop(btn, `<div class="cw-mh">Adjuntar</div>${fila('img', 'Imágenes', 'Puedes elegir varias, o arrastrarlas al editor', 'image/*', true)}${fila('doc', 'Documento (carrusel PDF)', 'Un PDF; en LinkedIn se ve como carrusel', 'application/pdf')}${fila('vid', 'Video', 'MP4, hasta 90 MB', 'video/mp4,video/quicktime,video/webm')}${_mi('lib', 'De la biblioteca', 'Archivos que ya subiste', 'ContenidoModule.wBiblio()')}`);
    } else if (kind === 'insert') {
      _pop(btn, `<div class="cw-mh">Insertar</div>${_w.red === 'linkedin' ? _mi('poll', 'Encuesta', 'Una pregunta y 2 a 4 respuestas', 'ContenidoModule.wEncuesta()') : ''}${_mi('snip', 'Snippet', 'Un texto que repites, en el cursor', "ContenidoModule.wMenu('snip',document.getElementById('cw-b-ins'))")}`);
    } else if (kind === 'snip') { _wSnipMenu(btn); }
  }
  async function _wSnipMenu(btn) {
    if (!_snips) { try { _snips = await _j('/content/snippets'); } catch (_) { _snips = []; } }
    _pop(btn, `<div class="cw-mh">Snippets</div>${_snips.length ? _snips.map(s => `<div class="cw-sn"><button type="button" class="cw-sn__b" onclick="ContenidoModule.wSnipUsar(${s.id})"><b>${_e(s.nombre)}</b><small>${_e(s.texto.slice(0, 70))}</small></button><button type="button" class="cw-x" onclick="ContenidoModule.wSnipBorrar(${s.id})" aria-label="Eliminar">×</button></div>`).join('') : '<div class="cw-none">Aún no tienes snippets.</div>'}
      <button type="button" class="cw-mi cw-mi--add" onclick="ContenidoModule.wSnipGuardar()"><span class="cw-mi__ic">+</span><span><b>Guardar el texto actual como snippet</b><small>Úsalo luego en cualquier post</small></span></button>`);
  }
  function wSnipUsar(id) {
    const s = (_snips || []).find(x => x.id === id), ta = document.getElementById('cw-ta'); document.getElementById('cw-pop')?.remove(); if (!s || !ta || ta.readOnly) return;
    _wInserta(ta, ta.selectionStart, ta.selectionEnd, s.texto, false);
  }
  async function wSnipGuardar() {
    const ta = document.getElementById('cw-ta'); const sel = ta && ta.selectionStart !== ta.selectionEnd ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : _w.texto;
    if (!sel.trim()) { _toast('Escribe o selecciona primero el texto', 'error'); return; }
    const nombre = (prompt('Nombre del snippet (ej. «Firma», «Llamado a la acción»)') || '').trim(); if (!nombre) return;
    try { const r = await _post('/content/snippets', { nombre, texto: sel.trim() }); (_snips = _snips || []).push(r); document.getElementById('cw-pop')?.remove(); _toast('Snippet guardado'); } catch (e) { _toast(e.message, 'error'); }
  }
  async function wSnipBorrar(id) { try { await _j('/content/snippets/' + id, { method: 'DELETE' }); _snips = (_snips || []).filter(s => s.id !== id); const b = document.getElementById('cw-b-ins'); if (b) _wSnipMenu(b); } catch (e) { _toast(e.message, 'error'); } }

  // ── Cuenta desde la que se publica ──
  function wCuentas(btn) {
    const r = _w.red;
    if (!_SOC.includes(r)) { _toast(_rn(r) + ' se publica a mano: usa «Copiar y abrir»', 'info'); return; }
    const principal = r === _wPrincipal(), cid = _wCid();
    const cs = _wAll(r).filter(c => principal || !c.client_id || c.client_id === cid);
    if (!cs.length) { _toast(_wAll(r).length ? 'Esa cuenta es de otro cliente: elige la cuenta principal primero' : 'Conecta primero tu ' + _rn(r) + ' en «Conexiones»', 'info'); return; }
    const act = _wConn(r);
    _pop(btn, `<div class="cw-mh">Publicar como</div>${cs.map(c => `<button type="button" class="cw-mi${act && act.id === c.id ? ' is-on' : ''}" onclick="ContenidoModule.wCuenta(${c.id})"><span class="cw-mi__ic cw-av" style="--h:${_hue(c.cuenta)}">${_e(_ini(c.cuenta))}</span><span><b>${_e(c.cuenta)}</b><small>${_e(c.client_id ? _cliName(c.client_id) : 'Cuenta personal')}</small></span></button>`).join('')}`, 'cw-pop--dn');
  }
  function wCuenta(id) {
    const c = _wAll(_w.red).find(x => x.id === id); if (!c) return;
    _w.conns[_w.red] = id; if (_w.red === _wPrincipal()) _w.base.client_id = c.client_id || null;
    document.getElementById('cw-pop')?.remove(); _wDirty(); _wRepintar();
  }

  // ── Etiquetas y primer comentario ──
  function wEtiqueta(ev, el) { if (ev.key !== 'Enter' && ev.key !== ',') return; ev.preventDefault(); const t = el.value.trim().replace(/,$/, ''); if (!t || _w.etiquetas.includes(t) || _w.etiquetas.length >= 10) return; _w.etiquetas.push(t); _wDirty(); _wRepintar(); setTimeout(() => document.getElementById('cw-tag')?.focus(), 20); }
  function wEtiquetaDel(i) { _w.etiquetas.splice(i, 1); _wDirty(); _wRepintar(); }
  function wPrimerOn(on) { _w.primerOn = on; _wDirty(); _wRepintar(); if (on) setTimeout(() => document.getElementById('cw-prim')?.focus(), 30); }
  function wPrimer(el) { _w.primer = el.value; const c = document.getElementById('cw-prim-c'); if (c) c.textContent = el.value.length + ' / 2000'; _wDirty(); }

  // ── Vista previa por red ──
  let _wPvFull = false;
  function _wPvHtml() {
    const r = _w.red, c = _wConn(r), nombre = c ? c.cuenta : 'Tu nombre', handle = String(nombre).replace(/^@/, '').toLowerCase().replace(/\s+/g, ''), mov = _wVista === 'movil';
    const t = _wFinal(r).trim(), cut = CK.corte(r, t, mov), full = _wPvFull, br = s => _e(s).replace(/\n/g, '<br>');
    const txt = !t ? '<span class="cw-pv__ph">Tu texto aparecerá aquí…</span>' : (full || !cut.cortado ? br(t) : br(cut.vis) + ' <button type="button" class="cw-pv__more" onclick="ContenidoModule.wPvMas()">…' + (r === 'instagram' || r === 'tiktok' ? 'más' : 'ver más') + '</button>');
    const ms = _wMed(), imgs = ms.filter(m => m.tipo !== 'documento'), av = (cls) => `<span class="cw-av ${cls || 'cw-av--l'}" style="--h:${_hue(nombre)}">${_e(_ini(nombre))}</span>`;
    const grid = (n) => (imgs.length ? `<div class="ct-pvm ct-pvm--${Math.min(imgs.length, n)}">${imgs.slice(0, n).map(m => _mediaThumb(m)).join('')}${imgs.length > n ? `<span class="ct-pvn">+${imgs.length - n}</span>` : ''}</div>` : '');
    const docBox = ms[0] && ms[0].tipo === 'documento' ? `<div class="cw-pv__doc">${_ic(IC.doc)}<b>${_e(ms[0].nombre)}</b><small>Documento · se ve como carrusel</small></div>` : '';
    const cab = `<div class="cw-pvt"><span class="cw-pvn__r">${_w.redes.map(x => `<button type="button" class="${x === r ? 'on' : ''}" onclick="ContenidoModule.wPvRed('${x}')">${_wBadge(x)}${_e(_rn(x))}</button>`).join('')}</span><span class="cw-seg"><button type="button" class="${!mov ? 'on' : ''}" onclick="ContenidoModule.wVista('desktop')">Escritorio</button><button type="button" class="${mov ? 'on' : ''}" onclick="ContenidoModule.wVista('movil')">Móvil</button></span></div>`;
    const marco = mov ? 'movil' : 'desktop', pie = '<p class="cw-pvnota">Vista aproximada: cada red decide el corte según el ancho de la pantalla.</p>';
    let cuerpo;
    if (r === 'instagram') {
      cuerpo = `<div class="cw-pv cw-ig cw-pv--movil"><div class="cw-pv__h">${av('')}<div><b>${_e(handle)}</b></div></div>${imgs.length ? `<div class="cw-ig__m">${_mediaThumb(imgs[0])}${imgs.length > 1 ? `<span>1/${imgs.length}</span>` : ''}</div>${imgs.length > 1 ? `<div class="cw-ig__d">${imgs.slice(0, 10).map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>` : ''}` : '<div class="cw-ig__m cw-ig__m--no">Instagram necesita una imagen o un video</div>'}<div class="cw-ig__a">♡&ensp;💬&ensp;➤</div><div class="cw-pv__t"><b>${_e(handle)}</b> ${txt}</div></div>`;
    } else if (r === 'tiktok') {
      const v = imgs.find(m => m.tipo === 'video');
      cuerpo = `<div class="cw-tt">${v ? _mediaThumb(v) : '<span class="cw-tt__no">TikTok necesita un video</span>'}<div class="cw-tt__c"><b>@${_e(handle)}</b><div>${txt}</div></div></div>`;
    } else if (r === 'x' || r === 'threads') {
      const partes = t && CK.largo(r, t) > CK.REDES[r].max ? CK.partirHilo(t, CK.REDES[r].max) : [t];
      cuerpo = `<div class="cw-pv cw-xp cw-pv--${marco}">${partes.map((p, i) => `<div class="cw-xp__i">${av('')}<div class="cw-xp__b"><div class="cw-xp__h"><b>${_e(nombre)}</b> <small>@${_e(handle)} · ahora</small></div><div class="cw-pv__t">${p ? br(p) : '<span class="cw-pv__ph">Tu texto aparecerá aquí…</span>'}</div>${i === 0 ? grid(4) : ''}<div class="cw-xp__a"><span>💬</span><span>🔁</span><span>♡</span><span>↗</span></div></div></div>`).join('')}</div>`;
    } else {
      const poll = r === 'linkedin' && _w.encuesta && (_w.encuesta.pregunta || '').trim() ? `<div class="cw-pv__poll"><b>${_e(_w.encuesta.pregunta)}</b>${_w.encuesta.opciones.filter(o => (o || '').trim()).map(o => `<div>${_e(o)}</div>`).join('')}<small>Encuesta · ${_w.encuesta.dias} ${_w.encuesta.dias === 1 ? 'día' : 'días'}</small></div>` : '';
      const acc = r === 'facebook' ? ['Me gusta', 'Comentar', 'Compartir'] : ['Recomendar', 'Comentar', 'Compartir', 'Enviar'];
      cuerpo = `<div class="cw-pv cw-pv--${marco}"><div class="cw-pv__h">${av()}<div><b>${_e(nombre)}</b><small>Ahora · Público</small></div></div><div class="cw-pv__t">${txt}</div>${poll || docBox || grid(4)}<div class="cw-pv__a">${acc.map(a => `<span>${a}</span>`).join('')}</div></div>
        ${r === 'linkedin' && _w.primerOn && _w.primer.trim() ? `<div class="cw-pv cw-pv--c cw-pv--${marco}"><div class="cw-pv__h">${av('')}<div><b>${_e(nombre)}</b><small>Autor · primer comentario</small></div></div><div class="cw-pv__t">${br(_w.primer)}</div></div>` : ''}`;
    }
    return cab + cuerpo + pie;
  }
  function wPreview() { _wPvFull = false; _wModal('cw-pvbox', 'Vista previa', _wPvHtml()); }
  const _wPvRe = () => { const b = document.getElementById('cw-mbody'); if (b) b.innerHTML = _wPvHtml(); };
  function wVista(v) { _wVista = v; _wPvFull = false; _wPvRe(); }
  function wPvMas() { _wPvFull = true; _wPvRe(); }
  function wPvRed(r) { _w.red = r; _wPvFull = false; _wPvRe(); _wRepintar(); }

  // ── Borradores ──
  function wBorradores() {
    const ps = (_D.pieces || []).filter(p => (p.redes || []).some(r => CK.ORDEN.includes(r))).sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
    const fila = p => { const rs = CK.ORDEN.filter(r => (p.redes || []).includes(r)); const t = CK.plano(rs.map(r => (p.copy || {})[r]).find(x => (x || '').trim()) || p.titulo || '').replace(/\s+/g, ' ').slice(0, 120); const lbl = p.estado === 'publicado' ? 'Publicado' : p.estado === 'programado' ? 'Programado' : 'Borrador';
      return `<div class="cw-dr${_w && _w.id === p.id ? ' is-on' : ''}"><button type="button" class="cw-dr__b" onclick="ContenidoModule.wAbrir(${p.id})"><span>${_e(t) || '<em>Sin texto</em>'}</span><small>${rs.map(r => _wBadge(r)).join('')}<i class="cw-st cw-st--${p.estado === 'publicado' ? 'pub' : p.estado === 'programado' ? 'prog' : 'bor'}">${lbl}</i>${p.fecha_plan ? ' · ' + _e(_fecha(p.fecha_plan)) + (p.hora_plan ? ' ' + _e(p.hora_plan) : '') : ''}</small></button>${p.estado !== 'publicado' ? `<button type="button" class="cw-x" onclick="ContenidoModule.wBorrar(${p.id})" aria-label="Eliminar">×</button>` : ''}</div>`; };
    const bor = ps.filter(p => p.estado !== 'publicado' && p.estado !== 'programado'), prog = ps.filter(p => p.estado === 'programado').sort((a, b) => (_d10(a.fecha_plan) + a.hora_plan).localeCompare(_d10(b.fecha_plan) + b.hora_plan)), pub = ps.filter(p => p.estado === 'publicado').slice(0, 8);
    _wModal('cw-drbox', 'Tus posts', [['Borradores', bor], ['Programados', prog], ['Publicados', pub]].map(([t, a]) => `<h4 class="ct-h4">${t} (${a.length})</h4>${a.length ? a.map(fila).join('') : '<div class="cw-none">Nada por aquí.</div>'}`).join(''));
  }
  async function wAbrir(id) {
    const p = (_D.pieces || []).find(x => x.id === id); if (!p) return; await _wGuardar(true); _w = _wDesde(p); document.getElementById('ct-mini')?.remove();
    if (_sec !== 'contenido-escribir' && typeof window._novaSwitchTab === 'function') window._novaSwitchTab('contenido-escribir'); else _wRepintar();
  }
  async function wNuevo() { await _wGuardar(true); _w = _wNuevo(); document.getElementById('ct-mini')?.remove(); _wRepintar(); setTimeout(() => document.getElementById('cw-ta')?.focus(), 30); }
  async function wBorrar(id) {
    if (!confirm('¿Eliminar este borrador? No se puede deshacer.')) return;
    try { await _j('/content/pieces/' + id, { method: 'DELETE' }); _D.pieces = _D.pieces.filter(x => x.id !== id); if (_w && _w.id === id) { _w = _wNuevo(); _wRepintar(); } wBorradores(); } catch (e) { _toast(e.message, 'error'); }
  }

  // ── Programar y publicar ──
  const _wFechaTxt = () => (_w.fecha ? _fechaL(_w.fecha) + (_w.hora ? ' · ' + _w.hora : '') : '');
  const _wLista = rs => rs.map(_rn).join(', ').replace(/, ([^,]*)$/, ' y $1');
  const _wManuales = () => _w.redes.filter(r => !_wOk(r) && !_wTargets().includes(r));
  async function wProgramar(btn) {
    const manana = new Date(Date.now() + 864e5), lun = new Date(); lun.setDate(lun.getDate() + ((8 - lun.getDay()) % 7 || 7));
    const solas = _wTargets(), mano = _wManuales(), cid = _wCid() || 0;
    // «Tus horarios»: los siguientes huecos libres de la agenda de este cliente (o de la cuenta personal).
    const s = await _slotsCarga(true, cid), libres = (s && s.libres || []).filter(x => !(_w.id && (_D.pieces.find(p => p.id === _w.id) || {}).fecha_plan && _d10(_D.pieces.find(p => p.id === _w.id).fecha_plan) === x.f && (_D.pieces.find(p => p.id === _w.id).hora_plan || '') === x.h)).slice(0, 6);
    const chip = x => `<button type="button" onclick="ContenidoModule.wRapido('${x.f}','${x.h}')">${_e(_fechaL(x.f).replace(/ de \S+$/, ''))} · ${_e(x.h)}</button>`;
    _pop(btn, `<div class="cw-mh">Programar</div><div class="cw-prog"><div class="cw-prog__r"><input id="cw-pf" type="date" class="ct-in" min="${_hoy()}" value="${_e(_w.fecha || (libres[0] || {}).f || _iso(manana))}"><input id="cw-ph" type="time" class="ct-in" value="${_e(_w.hora || (libres[0] || {}).h || '09:00')}"></div>
      ${libres.length ? `<div class="cw-sl">Tus horarios libres</div><div class="cw-chips">${libres.map(chip).join('')}</div>` : `<div class="cw-chips"><button type="button" onclick="ContenidoModule.wRapido('${_iso(manana)}','09:00')">Mañana 9:00</button><button type="button" onclick="ContenidoModule.wRapido('${_iso(lun)}','09:00')">Próximo lunes 9:00</button></div>`}
      <small>Hora de Lima. ${solas.length ? 'Se publica solo en ' + _wLista(solas) + '.' : ''} ${mano.length ? 'En ' + _wLista(mano) + ' queda como recordatorio para publicar a mano.' : ''}</small>
      <div class="cw-prog__b">${libres.length ? '<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.wCola()" title="Al siguiente horario libre de tu agenda">Añadir a la cola</button>' : '<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.horariosDesde()">Crear mis horarios</button>'}<button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.wProgramarOk()">Programar</button></div>
      <div class="cw-prog__o">${solas.length ? `<button type="button" class="cw-lk" onclick="document.getElementById('cw-pop')?.remove();ContenidoModule.wPublicar(this)">Publicar ahora${solas.length > 1 ? ' en ' + solas.length + ' redes' : ''}</button>` : '<span title="Conecta una cuenta en Conexiones">Publicar ahora: sin cuenta conectada</span>'}${_wOk(_w.red) ? '' : `<button type="button" class="cw-lk" onclick="document.getElementById('cw-pop')?.remove();ContenidoModule.wCopiarAbrir()">Copiar y abrir</button>`}</div></div>`, 'cw-pop--w');
  }
  // «Añadir a la cola»: guarda y lo pone en el siguiente horario libre (lo decide el servidor, para no chocar con otro post).
  async function wCola() {
    if (!_wTieneContenido()) { _toast('Escribe primero el post', 'error'); return; }
    const err = _wValida(); if (err) { document.getElementById('cw-pop')?.remove(); _wFalla(err); return; }
    document.getElementById('cw-pop')?.remove();
    const id = await _wGuardar(false); if (!id) return;
    try {
      const r = await _post('/content/pieces/' + id + '/queue', {});
      const p = _D.pieces.find(x => x.id === id); if (p) Object.assign(p, r);
      _w.fecha = _d10(r.fecha_plan); _w.hora = r.hora_plan; _w.estado = 'programado'; _w.auto = r.auto_publicar; _w.base = JSON.parse(JSON.stringify(p || r));
      delete _slots[_wCid() || 0]; _wRepintar(); _toast('En la cola: ' + _wFechaTxt());
    } catch (e) { _toast(e.message, 'error'); }
  }
  function horariosDesde() { document.getElementById('cw-pop')?.remove(); _f.client = _wCid() ? String(_wCid()) : ''; horariosEditar(); }
  function wRapido(f, h) { const a = document.getElementById('cw-pf'), b = document.getElementById('cw-ph'); if (a) a.value = f; if (b) b.value = h; }
  // Devuelve [red, problema] o null. Solo exige las reglas de la red en las que Nova publica solo.
  function _wValida() {
    const solas = _wTargets(), ctx = _wCtx();
    for (const r of _w.redes.filter(x => !_wOk(x))) {
      if (!(_w.textos[r] || '').trim()) return [r, 'Falta el texto de ' + _rn(r)];
      if (!solas.includes(r)) continue;
      if (_wLargo(r) > CK.REDES[r].max && r !== 'x' && r !== 'threads') return [r, 'El texto de ' + _rn(r) + ' supera los ' + CK.REDES[r].max + ' caracteres' + (_wFinal(r) !== (_w.textos[r] || '').trim() ? ' (contando hashtags y firma)' : '')];
      if (r === 'instagram' && !ctx.imagenes && !ctx.video) return [r, 'Instagram necesita una imagen o un video'];
      if (r === 'tiktok' && !ctx.video && !ctx.imagenes) return [r, 'TikTok necesita un video o fotos'];
      if (r === 'youtube' && !ctx.video) return [r, 'YouTube necesita un video'];
      if (r === 'pinterest' && !ctx.video && !ctx.imagenes) return [r, 'Pinterest necesita una imagen o un video'];
      if (r === 'pinterest' && !_wOpcTablero()) return [r, 'Elige el tablero de Pinterest'];
      if (ctx.documento && r !== 'linkedin') return [r, _rn(r) + ' no admite PDF: usa imágenes o quita esa red'];
    }
    if (_w.encuesta && _w.redes.includes('linkedin') && !_wOk('linkedin')) { const e = _w.encuesta; if (!(e.pregunta || '').trim()) return ['linkedin', 'Escribe la pregunta de la encuesta']; if (e.opciones.filter(o => (o || '').trim()).length < 2) return ['linkedin', 'La encuesta necesita al menos 2 opciones']; }
    if (_w.primerOn && _w.primer.length > 2000) return ['linkedin', 'El primer comentario es demasiado largo'];
    return null;
  }
  function _wFalla(err) { _toast(err[1], 'error'); if (_w.red !== err[0] && _w.redes.includes(err[0])) { _w.red = err[0]; _wRepintar(); } }
  async function wProgramarOk() {
    const f = (document.getElementById('cw-pf') || {}).value, h = (document.getElementById('cw-ph') || {}).value || '09:00';
    if (!f) { _toast('Elige la fecha', 'error'); return; } if (!_wTieneContenido()) { _toast('Escribe primero el post', 'error'); return; }
    if (new Date(f + 'T' + h + ':00-05:00').getTime() < Date.now()) { _toast('Esa hora ya pasó (hora de Lima)', 'error'); return; }
    const err = _wValida(); if (err) { document.getElementById('cw-pop')?.remove(); _wFalla(err); return; }
    document.getElementById('cw-pop')?.remove(); await _wFijar(f, h);
  }
  async function _wFijar(f, h) {
    const antes = _w.estado; _w.fecha = f; _w.hora = h; _w.estado = 'programado';
    const id = await _wGuardar(false); if (!id) { _w.estado = antes; return; }
    try { const r = await _post('/content/pieces/' + id + '/auto', { auto: _wTargets().length > 0 }, 'PUT'); _w.auto = r.auto_publicar; const p = _D.pieces.find(x => x.id === id); if (p) p.auto_publicar = r.auto_publicar; } catch (_) { _toast('Quedó con fecha, pero no pude activar la publicación automática', 'error'); }
    _wRepintar(); _toast('Programado para ' + _wFechaTxt());
  }
  async function wCancelarProg() {
    _w.estado = 'desarrollo'; _w.fecha = ''; _w.hora = ''; const id = await _wGuardar(false);
    if (id) { try { await _post('/content/pieces/' + id + '/auto', { auto: false }, 'PUT'); _w.auto = false; } catch (_) {} }
    _wRepintar(); _toast('Programación cancelada');
  }
  async function wPublicar(btn) {
    if (!_wTieneContenido()) { _toast('Escribe primero el post', 'error'); return; }
    const redes = _wTargets(); if (!redes.length) { _toast('No hay ninguna cuenta conectada en las redes elegidas: usa «Copiar y abrir»', 'error'); return; }
    const err = _wValida(); if (err) { _wFalla(err); return; }
    const quien = redes.map(r => '• ' + _rn(r) + ' como «' + _wConn(r).cuenta + '»').join('\n'), mano = _wManuales();
    if (!confirm('¿Publicar ahora? Sale de verdad en:\n' + quien + (mano.length ? '\n\nNo se publica en ' + _wLista(mano) + ' (a mano).' : ''))) return;
    const b0 = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Publicando…'; }
    try {
      const id = await _wGuardar(false); if (!id) throw new Error('No se pudo guardar antes de publicar');
      const r = await _post('/content/pieces/' + id + '/publish', { redes }); const p = _D.pieces.find(x => x.id === id); if (p) Object.assign(p, r);
      _w.pubs = Object.assign({}, r.publicaciones || {}); _w.base = JSON.parse(JSON.stringify(Object.assign({}, p || r))); if (r.estado) _w.estado = r.estado;
      const mal = redes.filter(x => !_wOk(x)), li = (_w.pubs.linkedin || {}).comentario;
      if (mal.length) { _w.red = mal[0]; _toast('No se publicó en ' + _wLista(mal), 'error'); } else if (li && !li.ok && redes.includes('linkedin')) _toast('Publicado, pero el primer comentario falló', 'error'); else _toast('Publicado en ' + _wLista(redes));
      _wRepintar();
    } catch (e) { _toast(e.message, 'error'); }
    finally { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = b0; } }
  }
  async function wCopiarAbrir() {
    const r = _w.red; if (!(_w.textos[r] || '').trim()) { _toast('Escribe primero el texto', 'error'); return; }
    await _copiar(_wFinal(r), 'Texto copiado: pégalo en ' + _rn(r)); window.open(CK.REDES[r].url, '_blank', 'noopener'); _wGuardar(true);
  }
  function wMarcarPub() { if (_w.id) marcarPub(_w.id); }

  // ── Pantalla ──
  function _wAvisosHtml() {
    const out = [];
    for (const r of _w.redes) {
      const p = _w.pubs[r]; if (!p) continue;
      if (p.ok) { const cm = p.comentario; out.push(`<div class="cw-note cw-note--ok"><b>${p.borrador ? 'Enviado a tu buzón de ' + _e(_rn(r)) : 'Publicado en ' + _e(_rn(r))}</b>${p.url ? ` · <a class="ct-link" href="${_e(p.url)}" target="_blank" rel="noopener">Ver el post</a>` : ''}${cm ? (cm.ok ? ' · primer comentario publicado' : ` · <span class="is-bad">el primer comentario falló: ${_e(cm.error || '')}</span>`) : ''}</div>`); }
      else if (p.error) out.push(`<div class="cw-note cw-note--bad"><b>No se publicó en ${_e(_rn(r))}:</b> ${_e(p.error)}</div>`);
    }
    if (_wTodoPub()) out.push('<div class="cw-fin"><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.wNuevo()">Escribir otro post</button></div>');
    else if (_w.estado === 'programado' && _w.fecha) { const solas = _wTargets(), mano = _wManuales(); out.push(`<div class="cw-note"><b>Programado:</b> ${_e(_wFechaTxt())} (hora de Lima) · ${_w.auto && solas.length ? 'se publica solo en ' + _e(_wLista(solas)) + (mano.length ? '; ' + _e(_wLista(mano)) + ' a mano' : '') : 'recordatorio: se publica a mano'}<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.wCancelarProg()">Cancelar</button></div>`); }
    return out.join('');
  }
  function _wRevHtml() {
    const r = _w.red, rv = CK.revisar(r, _w.texto.trim() ? _wFinal(r) : '', _wCtx());
    if (!rv.items.length) return `<div class="cw-sec">Revisión para ${_e(_rn(r))}</div><div class="cw-none">Escribe y aquí verás qué mejorar antes de publicar.</div>`;
    const tono = rv.puntos >= 80 ? 'ok' : rv.puntos >= 50 ? 'ojo' : 'mal', mal = rv.items.filter(i => i.estado !== 'ok').sort((a, b) => (b.estado === 'mal') - (a.estado === 'mal') || b.peso - a.peso), bien = rv.items.filter(i => i.estado === 'ok');
    return `<div class="cw-score cw-score--${tono}"><span class="cw-score__n" style="--p:${rv.puntos}"><b>${rv.puntos}</b></span><span><b>${tono === 'ok' ? 'Listo para publicar' : tono === 'ojo' ? 'Se puede mejorar' : 'Conviene corregir'}</b><small>Revisión para ${_e(_rn(r))}</small></span></div>
      ${mal.map(i => `<div class="cw-chk cw-chk--${i.estado}"><i></i><span><b>${_e(i.t)}</b><small>${_e(i.d)}</small></span></div>`).join('')}
      ${bien.length ? `<details class="cw-bien"${mal.length ? '' : ' open'}><summary>${bien.length} ${bien.length === 1 ? 'punto' : 'puntos'} bien</summary>${bien.map(i => `<div class="cw-chk cw-chk--ok"><i></i><span><b>${_e(i.t)}</b></span></div>`).join('')}</details>` : ''}`;
  }
  function _wSideHtml() {
    const r = _w.red, c = _wConn(r), li = _w.redes.includes('linkedin');
    const sinCuenta = !c && _SOC.includes(r);
    return `<aside class="cw-side"><div id="cw-rev">${_wRevHtml()}</div>
      ${li && r === 'linkedin' ? `<div class="cw-sec">Primer comentario</div><div class="cw-au"><span class="cw-au__t"><b>Publicarlo con el post</b><small>Ideal para el enlace</small></span><label class="cw-sw"><input type="checkbox" ${_w.primerOn ? 'checked' : ''} ${_wOk('linkedin') ? 'disabled' : ''} onchange="ContenidoModule.wPrimerOn(this.checked)"><i></i></label></div>
      ${_w.primerOn ? `<textarea id="cw-prim" class="ct-ta" rows="3" maxlength="2000" oninput="ContenidoModule.wPrimer(this)" placeholder="Ej. el enlace al recurso">${_e(_w.primer)}</textarea><small class="cw-cc" id="cw-prim-c">${_w.primer.length} / 2000</small>` : ''}` : ''}
      ${_wOpcHtml(r)}<div class="cw-sec">Etiquetas</div><div class="cw-tags">${_w.etiquetas.map((t, i) => `<span class="cw-tag">${_e(t)}<button type="button" onclick="ContenidoModule.wEtiquetaDel(${i})" aria-label="Quitar">×</button></span>`).join('')}<input id="cw-tag" class="cw-tagin" placeholder="${_w.etiquetas.length ? '' : 'Añadir etiqueta y Enter'}" onkeydown="ContenidoModule.wEtiqueta(event,this)" maxlength="30"></div>
      ${sinCuenta ? `<div class="cw-conn"><b>${_e(_rn(r))} sin conectar</b><p>Para publicar desde aquí hace falta conectar la cuenta. Mientras tanto usa «Copiar y abrir».</p><button type="button" class="btn btn--ghost btn--sm" onclick="window._novaSwitchTab('contenido-conexiones')">Ir a Conexiones</button></div>` : !_SOC.includes(r) ? `<div class="cw-conn cw-conn--info"><b>${_e(_rn(r))} se publica a mano</b><p>«Copiar y abrir» deja el texto listo; si lo programas, te queda como recordatorio.</p></div>` : ''}</aside>`;
  }
  // ── Opciones propias de cada red (se guardan en piece.extra.opciones[red] y el servidor las aplica al publicar) ──
  const _wOp = r => (_w.opciones[r] = _w.opciones[r] || {});
  function _wOpcTablero() { const c = _wConn('pinterest'); return _wOp('pinterest').tablero || (c && c.tablero) || ''; }
  function _wOpcHtml(r) {
    if (!['youtube', 'pinterest', 'tiktok'].includes(r)) return '';
    const o = _wOp(r), ro = _wOk(r) ? 'disabled' : '', inp = (k, ph, max, tipo) => `<input class="ct-in cw-op__in" type="${tipo || 'text'}" ${ro} maxlength="${max}" value="${_e(o[k] || '')}" placeholder="${_e(ph)}" oninput="ContenidoModule.wOpc('${r}','${k}',this.value)">`;
    const seg = (k, ops, def) => `<span class="cw-seg cw-op__seg">${ops.map(([v, l]) => `<button type="button" ${ro} class="${(o[k] || def) === v ? 'on' : ''}" onclick="ContenidoModule.wOpc('${r}','${k}','${v}',1)">${l}</button>`).join('')}</span>`;
    const sw = (k, t, d, def) => `<div class="cw-au"><span class="cw-au__t"><b>${t}</b>${d ? `<small>${d}</small>` : ''}</span><label class="cw-sw"><input type="checkbox" ${ro} ${(o[k] === undefined ? def : o[k]) ? 'checked' : ''} onchange="ContenidoModule.wOpc('${r}','${k}',this.checked,1)"><i></i></label></div>`;
    let h = '';
    if (r === 'youtube') h = `<label class="cw-op__l">Título del video</label>${inp('titulo', 'Si lo dejas vacío, el de la pieza', 100)}<label class="cw-op__l">Visibilidad</label>${seg('privacidad', [['public', 'Público'], ['unlisted', 'Oculto'], ['private', 'Privado']], 'public')}${sw('para_ninos', 'Hecho para niños', 'Obligatorio decirlo si lo es', false)}`;
    else if (r === 'pinterest') {
      const c = _wConn('pinterest'), tbs = (c && c.tableros) || [], cur = _wOpcTablero();
      h = `<label class="cw-op__l">Tablero</label>${tbs.length ? `<select class="ct-sel cw-op__in" ${ro} onchange="ContenidoModule.wOpc('pinterest','tablero',this.value)">${tbs.map(t => `<option value="${_e(t.id)}"${t.id === cur ? ' selected' : ''}>${_e(t.nombre)}</option>`).join('')}</select>` : '<div class="cw-none">Conecta Pinterest para elegir el tablero.</div>'}
        <label class="cw-op__l">Título del pin</label>${inp('titulo', 'Hasta 100 letras', 100)}<label class="cw-op__l">Enlace al que lleva</label>${inp('enlace', 'https://…', 500, 'url')}<label class="cw-op__l">Texto alternativo de la imagen</label>${inp('alt', 'Qué se ve en la imagen', 500)}`;
    } else {
      h = `<label class="cw-op__l">Quién puede verlo</label>${seg('privacidad', [['PUBLIC_TO_EVERYONE', 'Todos'], ['FOLLOWER_OF_CREATOR', 'Seguidores'], ['MUTUAL_FOLLOW_FRIENDS', 'Amigos'], ['SELF_ONLY', 'Solo yo']], 'PUBLIC_TO_EVERYONE')}
        ${sw('allowComment', 'Permitir comentarios', '', true)}${sw('allowDuet', 'Permitir dúos', '', true)}${sw('allowStitch', 'Permitir stitch', '', true)}${sw('musica', 'Música automática', 'Solo en carrusel de fotos: TikTok elige una canción', false)}${sw('directo', 'Publicar directo', 'Si no, llega a tu buzón de TikTok para terminarlo en la app (directo exige app auditada)', false)}`;
    }
    return `<div class="cw-sec">Opciones de ${_e(_rn(r))}</div><div class="cw-op">${h}</div>`;
  }
  function wOpc(r, k, v, repintar) { if (!_w || _wOk(r)) return; _wOp(r)[k] = v; _wDirty(); if (repintar) _wRepintar(); }
  const _wPh = { linkedin: '¿De qué quieres hablar? La primera línea es tu gancho: es lo único que se ve antes de «ver más».', instagram: 'Escribe el pie de foto. Lo primero que se ve son unas 125 letras.', facebook: 'Cuéntalo como se lo contarías a tu comunidad.', x: 'Una idea, clara y corta. Si te pasas, lo convertimos en hilo.', threads: 'Escribe en tono de conversación.', tiktok: 'El texto que acompaña tu video o tus fotos.', youtube: 'La descripción del video. El título va en las opciones de la derecha.', pinterest: 'La descripción del pin: qué va a encontrar quien lo guarde.', bluesky: 'Hasta 300 letras, en tono de conversación.', telegram: 'El mensaje para tu canal.' };
  function _wHtml() {
    const r = _w.red, c = _wConn(r), nombre = c ? c.cuenta : 'Tu cuenta de ' + _rn(r), ro = _wOk(r), k = _wCuentaTxt(), targets = _wTargets();
    const varias = _wAll(r).length > 1;
    const fb = (t, ic, on, extra) => `<button type="button" class="cw-fb" title="${t}" aria-label="${t}" ${extra || ''} onclick="${on}">${ic}</button>`;
    return `<div class="cw-col"><div class="cw-nets" id="cw-nets">${_wRedesHtml()}</div>
      <section class="cw-card" ondragover="ContenidoModule.wSobre(event)" ondragleave="this.classList.remove('is-drop')" ondrop="ContenidoModule.wSoltar(event)">
        <header class="cw-hd"><button type="button" class="cw-who" onclick="ContenidoModule.wCuentas(this)"><span class="cw-av cw-av--l" style="--h:${_hue(nombre)}">${_e(_ini(c ? c.cuenta : _rn(r)))}</span><span><b>${_e(nombre)}</b><small>${_e(_rn(r))} · ${c ? 'Conectada' : _SOC.includes(r) ? 'Sin conectar' : 'Publicación manual'}</small></span>${varias ? _ic('<path d="M6 9l6 6 6-6"/>') : ''}</button>
          <span class="cw-meta">${_conGancho(r) ? `<button type="button" class="cw-lk" onclick="ContenidoModule.wGancho()">${_w.oculto ? 'Mostrar gancho' : 'Ocultar gancho'}</button>` : ''}<span id="cw-saved" class="cw-saved">${_w.id ? 'Guardado ✓' : ''}</span><span id="cw-count" class="cw-count${k.over ? ' is-over' : k.warn ? ' is-warn' : ''}">${k.t}</span></span></header>
        <textarea id="cw-ta" class="cw-ta" rows="10" ${ro ? 'readonly' : ''} placeholder="${_e(_wPh[r])}" oninput="ContenidoModule.wTexto(this)" onkeydown="ContenidoModule.wTecla(event)">${_e(_w.texto)}</textarea>
        ${ro ? '' : `<div class="cw-fmt">${fb('Negrita (Ctrl+B)', '<b>B</b>', "ContenidoModule.wFmt('negrita')")}${fb('Cursiva (Ctrl+I)', '<em>I</em>', "ContenidoModule.wFmt('cursiva')")}${fb('Lista con viñetas', _ic('<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), "ContenidoModule.wFmt('lista')")}${fb('Lista numerada', _ic('<path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>'), "ContenidoModule.wFmt('num')")}${fb('Separar en párrafos cortos', _ic('<path d="M4 6h16M4 10h10M4 16h16M4 20h8"/>'), "ContenidoModule.wFmt('airear')")}${fb('Emojis', '☺', 'ContenidoModule.wEmojis(this)')}<span class="cw-grow"></span><button type="button" class="cw-iab" id="cw-b-ia" onclick="ContenidoModule.wIA(this)">✨ IA con mi voz</button></div>`}
        ${_wIAHtml()}<div id="cw-hookw">${_wGanchoHtml()}</div>${_wEncHtml()}${_wAdjHtml()}<div id="cw-extra">${_wExtraHtml()}</div>${_wAvisosHtml()}</section>
      <div class="cw-bar"><button type="button" class="cw-bb" onclick="ContenidoModule.wMenu('media',this)" ${_wTodoPub() ? 'disabled' : ''}>${_ic(IC.img)}Archivo</button><button type="button" class="cw-bb" id="cw-b-ins" onclick="ContenidoModule.wMenu('insert',this)" ${ro ? 'disabled' : ''}>${_ic('<path d="M12 5v14M5 12h14"/>')}Insertar</button><button type="button" class="cw-bb" onclick="ContenidoTP.iaMenu(this)" ${ro ? 'disabled' : ''}>✨ IA</button><i class="cw-sep"></i>
        <button type="button" class="cw-bb" onclick="ContenidoModule.wPreview()">${_ic('<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>')}Vista previa</button><button type="button" class="cw-bb" onclick="ContenidoModule.wBorradores()">${_ic(IC.doc)}Posts</button><button type="button" class="cw-bb cw-bb--ic" title="Nuevo post" aria-label="Nuevo post" onclick="ContenidoModule.wNuevo()">${_ic('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>')}</button><span class="cw-grow"></span>
        <button type="button" class="btn btn--primary btn--sm cw-sched" ${_wTodoPub() ? 'disabled' : ''} onclick="ContenidoModule.wProgramar(this)">Programar <span aria-hidden="true">→</span></button></div></div>${_wSideHtml()}`;
  }
  function _wRepintar() {
    const h = document.getElementById('cw'); if (!h) return;
    const ta = document.getElementById('cw-ta'), foco = ta && document.activeElement === ta, a = ta ? ta.selectionStart : 0, b = ta ? ta.selectionEnd : 0;
    h.innerHTML = _wHtml();
    if (foco) { const t = document.getElementById('cw-ta'); if (t) { t.focus(); t.setSelectionRange(Math.min(a, t.value.length), Math.min(b, t.value.length)); } }
  }
  function _vEscribir() { if (!_w) _w = _wNuevo(); return `<div class="cw" id="cw">${_wHtml()}</div>`; }

  // ══ MI VOZ · INSPIRACIÓN · CONECTAR CLAUDE ══
  // Claude (por MCP) escribe los posts; Nova le da tu voz y lo que está funcionando. Estas tres pantallas alimentan y controlan eso.
  let _vz = null, _ins = { items: [], q: '', orden: 'reacciones', solo: false, tab: 'posts', cargado: false }, _hooks = null, _cl = null, _clTab = 'claude';
  const _copiaPrompt = (txt, ok) => _copiar(txt, ok || 'Copiado: pégalo en Claude');

  // ── Mi voz ──
  const VZ_CAMPOS = [['nicho', 'A qué te dedicas / de qué hablas', 'Ej. Prospección B2B para agencias y consultoras', 1], ['audiencia', 'A quién le escribes', 'Ej. Fundadores y gerentes comerciales de pymes de servicios', 1], ['objetivo', 'Qué quieres lograr con LinkedIn', 'Ej. Que me escriban prospectos calificados', 1],
    ['tono', 'Cómo escribes', 'Ej. Directo, cercano, sin jerga; frases cortas; algo de humor', 1], ['evitar', 'Qué nunca debe aparecer', 'Ej. «Sinergia», promesas exageradas, emojis en exceso', 1], ['idioma', 'Idioma', 'es, en…', 0], ['llamado_a_la_accion', 'Cómo sueles cerrar', 'Ej. Una pregunta a la audiencia o «escríbeme “ICP”»', 0], ['firma', 'Firma o texto fijo al final', 'Opcional', 0]];
  function _vVoz() {
    if (!_vz) return '<div class="ct-empty">Cargando…</div>';
    const v = _vz.voz, pasos = _vz.pasos || [], hechos = pasos.filter(Boolean).length;
    const paso = (ok, t) => `<span class="vz-step${ok ? ' is-ok' : ''}">${ok ? '✓' : '○'} ${t}</span>`;
    const chips = (k, ph) => `<div class="cw-tags vz-chips">${(v[k] || []).map((t, i) => `<span class="cw-tag">${_e(t)}<button type="button" onclick="ContenidoModule.vzChipDel('${k}',${i})" aria-label="Quitar">×</button></span>`).join('')}<input class="cw-tagin" placeholder="${(v[k] || []).length ? '' : ph}" maxlength="80" onkeydown="ContenidoModule.vzChip(event,'${k}',this)"></div>`;
    return `<div class="vz"><div class="vz-prog"><b>${hechos} de 4</b>${paso(pasos[0], 'Nicho y audiencia')}${paso(pasos[1], 'Pilares')}${paso(pasos[2], 'Tono')}${paso(pasos[3], 'Ejemplos')}</div>
      <p class="ct-hint">Esto es lo que lee Claude antes de escribir cualquier post para que suene como tú. Cuanto más concreto, mejor. Se guarda cuando pulsas «Guardar».</p>
      <div class="vz-grid">${VZ_CAMPOS.map(([k, l, ph, grande]) => `<label class="ct-lbl${grande ? ' vz-w' : ''}">${l}${grande ? `<textarea class="ct-ta" rows="2" maxlength="1500" placeholder="${_e(ph)}" oninput="ContenidoModule.vzSet('${k}',this.value)">${_e(v[k])}</textarea>` : `<input class="ct-in" maxlength="1500" placeholder="${_e(ph)}" value="${_e(v[k])}" oninput="ContenidoModule.vzSet('${k}',this.value)">`}</label>`).join('')}</div>
      <div class="ct-lbl">Pilares de contenido (los 3 a 5 temas de los que hablas siempre)${chips('pilares', 'Escribe un pilar y Enter')}</div>
      <div class="ct-lbl">Palabras clave de tu nicho (para buscar inspiración)${chips('temas', 'Ej. ICP, prospección, LinkedIn y Enter')}</div>
      <div class="ct-lbl">Tus mejores posts (pega el texto completo; Claude imita el estilo)</div>
      ${(v.ejemplos || []).map((t, i) => `<div class="vz-ej"><textarea class="ct-ta" rows="4" maxlength="3000" placeholder="Texto completo de un post tuyo que funcionó" oninput="ContenidoModule.vzEj(${i},this.value)">${_e(t)}</textarea><button type="button" class="cw-x" onclick="ContenidoModule.vzEjDel(${i})" aria-label="Quitar">×</button></div>`).join('')}
      ${(v.ejemplos || []).length < 6 ? '<button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.vzEjAdd()">+ Añadir un post de ejemplo</button>' : ''}
      <div class="vz-save"><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.vzGuardar(this)">Guardar mi voz</button></div></div>`;
  }
  function vzSet(k, val) { _vz.voz[k] = val; }
  function vzChip(ev, k, el) { if (ev.key !== 'Enter' && ev.key !== ',') return; ev.preventDefault(); const t = el.value.trim().replace(/,$/, ''); if (!t || (_vz.voz[k] || []).includes(t) || (_vz.voz[k] || []).length >= (k === 'pilares' ? 8 : 12)) return; (_vz.voz[k] = _vz.voz[k] || []).push(t); _pintar(); setTimeout(() => { const a = _host.querySelectorAll('.vz-chips input'); (a[k === 'pilares' ? 0 : 1] || {}).focus?.(); }, 20); }
  function vzChipDel(k, i) { _vz.voz[k].splice(i, 1); _pintar(); }
  function vzEj(i, val) { _vz.voz.ejemplos[i] = val; }
  function vzEjAdd() { _vz.voz.ejemplos.push(''); _pintar(); setTimeout(() => { const a = _host.querySelectorAll('.vz-ej textarea'); a[a.length - 1]?.focus(); }, 20); }
  function vzEjDel(i) { _vz.voz.ejemplos.splice(i, 1); _pintar(); }
  async function vzGuardar(btn) {
    if (btn) btn.disabled = true;
    try { const v = _vz.voz; v.ejemplos = (v.ejemplos || []).filter(t => (t || '').trim()); _vz = await _post('/content/voice', v, 'PUT'); _pintar(); _toast('Voz guardada'); } catch (e) { _toast(e.message, 'error'); if (btn) btn.disabled = false; }
  }

  // ── Inspiración y ganchos ──
  async function _inspCarga() {
    const p = new URLSearchParams({ orden: _ins.orden, limit: '60' }); if (_ins.q.trim()) p.set('q', _ins.q.trim()); if (_ins.solo) p.set('guardados', '1');
    _ins.items = await _j('/content/inspiration?' + p.toString()); _ins.cargado = true;
    if (!_hooks) { try { _hooks = await _j('/content/hooks'); } catch (_) { _hooks = []; } }
  }
  function _inCard(r) {
    const largo = r.texto.length > 420, id = r.id;
    return `<article class="in-card"><header><span class="cw-av" style="--h:${_hue(r.autor || 'x')}">${_e(_ini(r.autor || '?'))}</span><div><b>${_e(r.autor || 'Autor sin nombre')}</b>${r.autor_titulo ? `<small>${_e(r.autor_titulo)}</small>` : ''}</div>
        <button type="button" class="in-star${r.guardado ? ' on' : ''}" title="${r.guardado ? 'Quitar de guardados' : 'Guardar'}" onclick="ContenidoModule.inGuardar(${id},${!r.guardado})">${r.guardado ? '★' : '☆'}</button></header>
      ${(r.temas || []).length ? `<div class="in-tags">${r.temas.map(t => `<span>${_e(t)}</span>`).join('')}</div>` : ''}
      <div class="in-txt" id="in-t-${id}">${_e(largo ? r.texto.slice(0, 420) + '…' : r.texto).replace(/\n/g, '<br>')}</div>${largo ? `<button type="button" class="cw-lk" onclick="ContenidoModule.inMas(${id})">Ver todo</button>` : ''}
      ${r.por_que ? `<div class="in-why"><b>Por qué funciona</b> ${_e(r.por_que)}</div>` : ''}
      <footer><span title="Reacciones">👍 ${_n(r.reacciones)}</span><span title="Comentarios">💬 ${_n(r.comentarios)}</span><span title="Reposts">🔁 ${_n(r.reposts)}</span>${r.url ? `<a class="ct-link" href="${_e(r.url)}" target="_blank" rel="noopener">Abrir</a>` : ''}<span class="cw-grow"></span>
        <button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.inRemix(${id})">Pedir remix a Claude</button><button type="button" class="cw-x" onclick="ContenidoModule.inBorrar(${id})" aria-label="Eliminar">×</button></footer></article>`;
  }
  function _vInsp() {
    const tabs = `<span class="cw-seg"><button type="button" class="${_ins.tab === 'posts' ? 'on' : ''}" onclick="ContenidoModule.inTab('posts')">Posts que funcionan</button><button type="button" class="${_ins.tab === 'ganchos' ? 'on' : ''}" onclick="ContenidoModule.inTab('ganchos')">Ganchos</button></span>`;
    if (_ins.tab === 'ganchos') {
      return `<div class="ct-bar">${tabs}</div><p class="ct-hint">Patrones de primera línea que suelen funcionar. Úsalos de punto de partida: se rellenan con tus datos reales. Claude también los consulta al escribir.</p>
        <div class="hk-grid">${(_hooks || []).map(h => `<article class="hk"><b>${_e(h.nombre)}</b><code>${_e(h.plantilla)}</code><p>${_e(h.ejemplo_es)}</p><small>${_e(h.cuando)}</small><div class="hk-a"><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.hkUsar('${_e(h.id)}')">Usar en Escribir</button></div></article>`).join('')}</div>`;
    }
    const lista = _ins.items.map(_inCard).join('') || `<div class="ct-empty">Todavía no hay posts guardados. Pídele a Claude: «busca posts recientes con mucha interacción sobre mi tema y guárdalos», o añade uno a mano.</div>`;
    return `<div class="ct-bar">${tabs}<input type="search" class="ct-search" placeholder="Buscar por texto, autor o tema…" value="${_e(_ins.q)}" oninput="ContenidoModule.inBuscar(this.value)">
        <span class="cw-seg"><button type="button" class="${_ins.orden === 'reacciones' ? 'on' : ''}" onclick="ContenidoModule.inOrden('reacciones')">Más reacciones</button><button type="button" class="${_ins.orden === 'recientes' ? 'on' : ''}" onclick="ContenidoModule.inOrden('recientes')">Recientes</button></span>
        <label class="ct-chk" style="display:inline-flex"><input type="checkbox" ${_ins.solo ? 'checked' : ''} onchange="ContenidoModule.inSolo(this.checked)"><span>Solo guardados</span></label><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.inNuevo()">+ Añadir post</button></div>
      <p class="ct-hint">Tu biblioteca de posts de otras personas que están funcionando. Nova no copia LinkedIn: los posts llegan cuando Claude los encuentra por ti en la web o cuando los añades tú.</p><div class="in-grid">${lista}</div>`;
  }
  let _inT = null;
  function inBuscar(v) { _ins.q = v; clearTimeout(_inT); _inT = setTimeout(async () => { try { await _inspCarga(); _pintar(); const i = _host.querySelector('.ct-search'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } } catch (e) { _toast(e.message, 'error'); } }, 300); }
  async function inOrden(o) { _ins.orden = o; try { await _inspCarga(); } catch (_) {} _pintar(); }
  async function inSolo(on) { _ins.solo = on; try { await _inspCarga(); } catch (_) {} _pintar(); }
  function inTab(t) { _ins.tab = t; _pintar(); }
  function inMas(id) { const r = _ins.items.find(x => x.id === id), el = document.getElementById('in-t-' + id); if (r && el) { el.innerHTML = _e(r.texto).replace(/\n/g, '<br>'); el.nextElementSibling?.remove(); } }
  async function inGuardar(id, on) { try { const r = await _post('/content/inspiration/' + id + '/guardar', { guardado: on }, 'PUT'); const i = _ins.items.findIndex(x => x.id === id); if (i >= 0) _ins.items[i] = r; _pintar(); } catch (e) { _toast(e.message, 'error'); } }
  async function inBorrar(id) { if (!confirm('¿Quitar este post de la biblioteca?')) return; try { await _j('/content/inspiration/' + id, { method: 'DELETE' }); _ins.items = _ins.items.filter(x => x.id !== id); _pintar(); } catch (e) { _toast(e.message, 'error'); } }
  function inRemix(id) { _copiaPrompt(`Hazle un remix al post de inspiración #${id} con mi voz: léelo con get_inspiration, mi voz con get_voice, no copies sus frases (usa solo la idea y la estructura), dame 2 versiones y crea la que elija con create_draft. No publiques nada sin mi confirmación.`, 'Pedido copiado: pégalo en tu chat con Claude'); }
  function hkUsar(id) { const h = (_hooks || []).find(x => x.id === id); if (!h) return; _w = _wNuevo(); _w.texto = h.plantilla + '\n\n'; if (typeof window._novaSwitchTab === 'function') window._novaSwitchTab('contenido-escribir'); setTimeout(() => { const ta = document.getElementById('cw-ta'); if (ta) { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; } }, 80); }
  function inNuevo() {
    document.getElementById('ct-mini')?.remove(); const m = document.createElement('div'); m.id = 'ct-mini'; m.className = 'fin-pi-backdrop'; m.style.zIndex = 10050; m.onclick = e => { if (e.target === m) m.remove(); };
    const f = (id, l, ph, tipo) => `<label class="ct-lbl">${l}<input id="in-f-${id}" class="ct-in" ${tipo === 'n' ? 'type="number" min="0"' : ''} placeholder="${_e(ph || '')}"></label>`;
    m.innerHTML = `<div class="fin-pi-box ct-mbox ct-mbox--w"><div class="fin-pi-box__hd"><h3>Añadir un post que funciona</h3><button class="fin-pi-x" onclick="document.getElementById('ct-mini').remove()">✕</button></div><div class="flt-body ct-form">
      <label class="ct-lbl">Texto completo del post<textarea id="in-f-texto" class="ct-ta" rows="7" placeholder="Pega aquí el texto del post"></textarea></label>
      <div class="ct-row3">${f('autor', 'Autor', 'Nombre')}${f('autor_titulo', 'Cargo', 'Opcional')}${f('url', 'Enlace', 'https://…')}</div>
      <div class="ct-row3">${f('reacciones', 'Reacciones', '', 'n')}${f('comentarios', 'Comentarios', '', 'n')}${f('reposts', 'Reposts', '', 'n')}</div>
      ${f('temas', 'Temas (separados por coma)', 'ICP, prospección')}<label class="ct-lbl">Por qué crees que funciona<textarea id="in-f-por_que" class="ct-ta" rows="2" placeholder="Gancho, estructura, formato…"></textarea></label></div>
      <div class="fin-pi-box__ft"><span></span><div class="fin-pi-ft-btns"><button class="btn btn--ghost btn--sm" onclick="document.getElementById('ct-mini').remove()">Cancelar</button><button class="btn btn--primary btn--sm" onclick="ContenidoModule.inGuardarNuevo()">Guardar</button></div></div></div>`;
    document.body.appendChild(m); setTimeout(() => document.getElementById('in-f-texto')?.focus(), 30);
  }
  async function inGuardarNuevo() {
    const g = id => (document.getElementById('in-f-' + id) || {}).value || '', b = {}; ['texto', 'autor', 'autor_titulo', 'url', 'reacciones', 'comentarios', 'reposts', 'por_que'].forEach(k => { b[k] = g(k); }); b.temas = g('temas').split(',').map(s => s.trim()).filter(Boolean);
    try { await _post('/content/inspiration', b); document.getElementById('ct-mini')?.remove(); await _inspCarga(); _pintar(); _toast('Post guardado en la biblioteca'); } catch (e) { _toast(e.message, 'error'); }
  }

  // ── Conectar Claude (MCP) ──
  const EJEMPLOS = [['Escribir un post con lo que funciona', 'Escribe un post de LinkedIn sobre [mi tema] usando mi voz y lo que está funcionando ahora en ese tema. Dame 3 versiones con ganchos distintos y crea la que elija como borrador.'], ['Encontrar ganchos', 'Encuentra 3 ganchos que estén funcionando en LinkedIn sobre [mi tema] y redacta un borrador de cada uno.'], ['Guardar inspiración', 'Busca en la web 5 posts recientes de LinkedIn con mucha interacción sobre [mi tema] y guárdalos en mi biblioteca de inspiración con por qué funcionan.'], ['Revisar mi rendimiento', '¿Cómo me fue este mes en LinkedIn y qué debería publicar después?'], ['Planificar la semana', 'Propón 3 posts para esta semana según mis pilares, créalos como borradores y dime qué día y hora programar cada uno.']];
  function _clPasos(url) {
    const caja = t => `<div class="cl-code"><code>${_e(t)}</code><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.copiarTxt(${_e(JSON.stringify(t))})">Copiar</button></div>`;
    if (_clTab === 'claude') return `<ol class="cl-ol"><li>En Claude abre <b>Ajustes → Conectores</b>.</li><li>Pulsa <b>Añadir conector personalizado</b>, ponle de nombre «Nova» y pega la dirección del servidor.</li><li>Pulsa <b>Conectar</b>, inicia sesión en Nova si te lo pide y pulsa <b>Permitir</b>.</li><li>Abre un chat nuevo y pide, por ejemplo: «escribe un post sobre mi tema con lo que funciona».</li></ol>`;
    if (_clTab === 'code') return `<p class="ct-hint">En una terminal:</p>${caja('claude mcp add --transport http nova ' + url)}<p class="ct-hint">Luego, dentro de Claude Code, escribe <b>/mcp</b>, elige «nova» y completa el inicio de sesión en el navegador.</p>`;
    if (_clTab === 'chatgpt') return `<ol class="cl-ol"><li>En ChatGPT abre <b>Ajustes → Conectores</b> y activa el <b>modo desarrollador</b>.</li><li>Crea un conector nuevo con la dirección del servidor y el nombre «Nova».</li><li>Elige inicio de sesión <b>OAuth</b>, conecta y pulsa <b>Permitir</b> en Nova.</li></ol>`;
    if (_clTab === 'cursor') return `<p class="ct-hint">Añade esto a tu <b>mcp.json</b> de Cursor:</p>${caja(JSON.stringify({ mcpServers: { nova: { url } } }))}<p class="ct-hint">Cursor abrirá el navegador para que inicies sesión y pulses Permitir.</p>`;
    return `<p class="ct-hint">Cualquier cliente MCP con conexión remota (Streamable HTTP) y OAuth sirve: usa la dirección del servidor y deja que se registre solo. No hay claves que copiar.</p>`;
  }
  function _vClaude() {
    if (!_cl) return '<div class="ct-empty">Cargando…</div>';
    const url = _cl.url, TABS = [['claude', 'Claude'], ['code', 'Claude Code'], ['chatgpt', 'ChatGPT'], ['cursor', 'Cursor'], ['otro', 'Otro cliente']];
    const grupos = [['Tu cuenta y tu voz', ['get_profile', 'get_voice', 'update_voice', 'get_post_performance']], ['Borradores', ['list_drafts', 'get_draft', 'create_draft', 'update_draft', 'delete_draft', 'list_snippets', 'create_snippet']], ['Programar y publicar', ['get_calendar', 'schedule_post', 'publish_post']], ['Inspiración: lo que funciona', ['search_inspiration', 'get_inspiration', 'save_inspiration', 'list_hook_patterns']]];
    return `<div class="cl"><section class="cl-hero"><div><h3>Maneja tu LinkedIn hablando con tu IA</h3><p>Conecta Claude, ChatGPT o Cursor a Nova. Tu asistente lee tu voz y lo que está funcionando, escribe los posts, los guarda como borradores y los programa. <b>Nada se publica sin que tú lo confirmes en la conversación.</b> No necesitas ninguna clave de IA: escribe tu propio Claude.</p>
        <label class="ct-lbl">Dirección del servidor</label><div class="cl-code"><code>${_e(url)}</code><button type="button" class="btn btn--primary btn--sm" onclick="ContenidoModule.copiarTxt('${_e(url)}')">Copiar</button></div></div></section>
      <section class="cl-card"><h4>1 · Conecta tu asistente</h4><div class="cw-seg">${TABS.map(([k, l]) => `<button type="button" class="${_clTab === k ? 'on' : ''}" onclick="ContenidoModule.clTab('${k}')">${l}</button>`).join('')}</div><div class="cl-steps">${_clPasos(url)}</div></section>
      <section class="cl-card"><h4>2 · Pídele lo que necesites</h4><div class="cl-ex">${EJEMPLOS.map(([t, p], i) => `<div class="cl-ex__i"><b>${_e(t)}</b><p>«${_e(p)}»</p><button type="button" class="btn btn--ghost btn--sm" onclick="ContenidoModule.clEj(${i})">Copiar pedido</button></div>`).join('')}</div></section>
      <section class="cl-card"><h4>Apps con acceso a tu Nova</h4>${(_cl.apps || []).length ? (_cl.apps || []).map(a => `<div class="cl-app"><span><b>${_e(a.client_name || 'Aplicación')}</b><small>Conectada ${_e(_fecha(a.created_at))}${a.last_used_at ? ' · último uso ' + _e(_fecha(a.last_used_at)) : ' · sin usar todavía'}</small></span><button type="button" class="btn btn--ghost btn--sm ct-del" onclick="ContenidoModule.clQuitar(${a.id})">Quitar acceso</button></div>`).join('') : '<div class="cw-none">Ninguna app conectada todavía.</div>'}</section>
      <section class="cl-card"><h4>Qué puede hacer (${(_cl.herramientas || []).length} herramientas)</h4>${grupos.map(([t, ns]) => `<details class="ct-det"><summary>${_e(t)} · ${ns.length}</summary>${ns.map(n => { const h = (_cl.herramientas || []).find(x => x.nombre === n); return h ? `<div class="cl-tool"><code>${_e(n)}</code><span>${_e(h.descripcion)}</span></div>` : ''; }).join('')}</details>`).join('')}
        <p class="ct-hint">Próximamente: comentar en posts de tu nicho y conectar con personas, con los mismos topes de seguridad de FLOW.</p></section></div>`;
  }
  function clTab(k) { _clTab = k; _pintar(); }
  function clEj(i) { _copiaPrompt(EJEMPLOS[i][1], 'Pedido copiado: pégalo en tu chat con Claude'); }
  async function clQuitar(id) { if (!confirm('¿Quitar el acceso de esta app? Tendrá que volver a conectarse.')) return; try { await _j('/content/mcp/' + id, { method: 'DELETE' }); _cl = await _j('/content/mcp'); _pintar(); _toast('Acceso quitado'); } catch (e) { _toast(e.message, 'error'); } }

  // Acceso interno para contenido-tp.js (mismo módulo, otro archivo).
  const _int = {
    get D() { return _D; }, get sec() { return _sec; }, get f() { return _f; }, get w() { return _w; }, set w(v) { _w = v; },
    ext: _ext, pintar: () => _pintar(), j: _j, post: _post, e: _e, toast: _toast, pop: _pop, copiar: _copiar, lbl: _lbl, cliName: _cliName, clienteOpts: _clienteOpts,
    med: _med, hue: _hue, ini: _ini, iso: _iso, hoy: _hoy, d10: _d10, fechaL: _fechaL, pad: _pad, card: _card, redesHtml: _redesHtml, ETAPAS, FORMATOS, MESES, DIAS,
    wNuevo: () => _wNuevo(), wRepintar: () => _wRepintar(), wDirty: () => _wDirty(), wGuardar: s => _wGuardar(s), wCid: () => _wCid(), abrir: id => abrir(id),
    ir: sec => { if (typeof window._novaSwitchTab === 'function') window._novaSwitchTab(sec); else { _sec = sec; _pintar(); } },
  };
  return { _int, render, filtrar, mes, modo, dia, irDia, capturar, mover, dragStart, soltar, soltarDia, addCuenta, borrarCuenta, addPilar, borrarPilar, nueva, nuevaPara, nuevaCamp, abrir, cerrar, guardar, pedirAprob, borrar, duplicar, red, copia, copiarATodas, hashBase, chk, chkDel, chkAdd, chkSugerida, enlDel, enlAdd, comentar, recargar, pv, pvRed, _s,
    estrCliente, guardarEstrategia, campania, guardarCamp, borrarCamp, bibFiltro, subir, subirAqui, verMedia, borrarMedia, copiarTxt, desadjuntar, elegirMedia, pickMedia, pickOk, apCliente, apSel, apCrear, apRevocar, copiarPub, copiarPrimer, marcarPub, guardarApp, quitarApp, conectar, quitarConexion, publicarYa, autoPub, confirmarPub, anFiltro, anotar, guardarRes, infFiltro, generarInforme,
    wTexto, wGancho, wRed, wRedMenu, wRedAdd, wRedDel, wIgualar, wSinTags, wFmt, wTecla, wEmojis, wEmoji, wIA, wIAAdaptar, wIAPide, wIAClaude, wIAPegar, wIADeshacer, wIACerrar, wRecargar, wHilo, wHiloCopiar, wMover, wSoltar, wSobre, wPvRed, wEncuesta, wEnc, wEncOp, wEncAdd, wEncDel, wEncDias, wEncQuitar, wQuitarMedia, wSubir, wBiblio, wBiblioOk, wMenu, wSnipUsar, wSnipGuardar, wSnipBorrar, wCuentas, wCuenta, wEtiqueta, wEtiquetaDel, wPrimerOn, wPrimer, wOpc, wCola, horariosDesde, calVer, calMenu, calAcciones, colaConfirmar, colaHacer, horariosEditar, hEd, horariosGuardar, escribirEn, conectarManual, elegirTablero, wPreview, wVista, wPvMas, wBorradores, wAbrir, wNuevo, wBorrar, wProgramar, wRapido, wProgramarOk, wCancelarProg, wPublicar, wCopiarAbrir, wMarcarPub,
    vzSet, vzChip, vzChipDel, vzEj, vzEjAdd, vzEjDel, vzGuardar, inBuscar, inOrden, inSolo, inTab, inMas, inGuardar, inBorrar, inRemix, hkUsar, inNuevo, inGuardarNuevo, clTab, clEj, clQuitar };
})();

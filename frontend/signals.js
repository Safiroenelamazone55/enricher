// Outreach · Agentes de señales + Columnas de IA + Conectar Claude (MCP de Outreach).
// La IA la pone Claude por MCP (busca en la web y guarda aquí); el servidor guarda, deduplica y respeta topes. Ver backend/services/signalsService.js.
const SignalsModule = (() => {
  const _e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const _api = () => (typeof API !== 'undefined' ? API : '/api');
  async function _j(url, opt) {
    const r = await apiFetch(_api() + url, opt), d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('Error ' + r.status));
    return d;
  }
  const _post = (url, body, method) => _j(url, { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const _toast = (m, t) => { if (typeof showBanner === 'function') showBanner(m, t || 'success'); };
  const _fecha = d => { try { return new Date(d).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }); } catch (_) { return ''; } };
  async function _copiar(txt, ok) {
    const fb = () => { const t = document.createElement('textarea'); t.value = txt; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (_) {} t.remove(); _toast(ok || 'Copiado'); };
    try { await Promise.race([navigator.clipboard.writeText(txt), new Promise((_, rej) => setTimeout(() => rej(new Error('t')), 1500))]); _toast(ok || 'Copiado'); } catch (_) { fb(); }
  }
  const IC = {
    radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
    send: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  };
  const svg = (k, s) => `<svg width="${s || 16}" height="${s || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[k] || ''}</svg>`;
  const FUENTE = { ia: ['Claude (IA)', 'sg-b--ia'], webhook: ['Webhook', 'sg-b--wh'], linkedin: ['Extensión FLOW', 'sg-b--soon'], proveedor: ['Proveedor externo', 'sg-b--soon'] };
  const disponible = s => s.fuente === 'ia' || s.fuente === 'webhook';

  // ── Estado de la página ──
  let _host = '', _cat = null, _agents = null, _events = null, _seqs = null, _lists = null, _clients = null, _f = { agent: 0, estado: 'nuevo' }, _w = null, _desc = '', _sugs = null;
  const $ = id => document.getElementById(id);
  async function _loadCat() { if (!_cat) _cat = await _j('/lm/signals/catalog'); return _cat; }
  async function _loadRefs() {
    if (_seqs) return;
    const [a, b, c] = await Promise.all([_j('/sequences').catch(() => []), _j('/lm/lists').catch(() => []), _j('/outbound-clients').catch(() => [])]);
    _seqs = Array.isArray(a) ? a : (a.sequences || []); _lists = Array.isArray(b) ? b : (b.lists || []); _clients = Array.isArray(c) ? c : (c.clients || []);
  }
  async function _reload() {
    const q = new URLSearchParams({ limite: 200 }); if (_f.agent) q.set('agent_id', _f.agent); if (_f.estado) q.set('estado', _f.estado);
    [_agents, _events] = await Promise.all([_j('/lm/signals/agents'), _j('/lm/signals/events?' + q)]);
  }
  async function mount(hostId) {
    _host = hostId; const h = $(hostId); if (!h) return;
    h.innerHTML = '<div class="sg"><div class="sg-empty">Cargando…</div></div>';
    try { await Promise.all([_loadCat(), _reload(), _loadRefs()]); } catch (e) { h.innerHTML = `<div class="sg"><div class="sg-empty">No se pudo cargar: ${_e(e.message)}</div></div>`; return; }
    _paint();
  }
  const _senal = id => ((_cat || {}).senales || []).find(s => s.id === id) || { n: id, fuente: 'ia', cat: '' };
  const _alcTxt = a => {
    const m = (a || {}).modo || 'todos', n = (arr, id) => (arr || []).find(x => x.id === id);
    let t = m === 'secuencia' ? 'Secuencia: ' + ((n(_seqs, a.secuencia_id) || {}).nombre || '#' + a.secuencia_id) : m === 'lista' ? 'Lista: ' + ((n(_lists, a.lista_id) || {}).nombre || '#' + a.lista_id) : m === 'cliente' ? 'Cliente: ' + ((n(_clients, a.cliente_id) || {}).nombre || '#' + a.cliente_id) : 'Todas tus cuentas';
    const f = [].concat(a.paises || [], a.industrias || [], a.tamanos || []); return t + (f.length ? ' · ' + f.slice(0, 3).join(', ') + (f.length > 3 ? '…' : '') : '');
  };

  // ── Página principal ──
  function _hero() {
    const sug = _sugs;
    return `<div class="sg-hero"><div class="sg-hero__ic">${svg('radar', 26)}</div><h2>Configura tu primer agente de señales</h2>
      <p>Descríbelo en pocas palabras y Nova te propone la señal, o elígela del catálogo y ajústala tú.</p>
      <div class="sg-ask"><textarea id="sg-desc" rows="2" placeholder="Describe el tipo de señal que quieres monitorizar… (ej. empresas que recibieron financiación, que están contratando comerciales, cambios de cargo)" oninput="SignalsModule.descIn(this.value)" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();SignalsModule.descGo()}">${_e(_desc)}</textarea>
        <button class="sg-send" onclick="SignalsModule.descGo()" title="Buscar señal">${svg('send', 16)}</button></div>
      ${sug ? _sugHtml(sug) : ''}
      <div class="sg-or"><span>o</span></div>
      <div class="sg-two"><button class="sg-card2" onclick="SignalsModule.sugerir()"><b>${svg('spark', 15)} Sugerir agentes de señales</b><span>Las señales que más se usan para empezar: financiación, contrataciones y cambios de empleo.</span></button>
        <button class="sg-card2" onclick="SignalsModule.nuevo()"><b>${svg('plus', 15)} Crear manualmente</b><span>Elige un tipo de señal del catálogo y configúralo tú.</span></button></div></div>`;
  }
  function _sugHtml(list) {
    if (!list.length) return `<div class="sg-sug"><div class="sg-sug__t">No encontré una señal parecida en el catálogo.</div><button class="btn btn--ghost btn--sm" onclick="SignalsModule.nuevoIA()">Crear una señal personalizada con esa descripción</button></div>`;
    return `<div class="sg-sug"><div class="sg-sug__t">Señales que encajan con lo que describes</div>${list.map(s => `<button class="sg-sug__i" onclick="SignalsModule.nuevo('${_e(s.id)}')"><b>${_e(s.n)}</b><span>${_e(s.d)}</span></button>`).join('')}<button class="sg-sug__o" onclick="SignalsModule.nuevoIA()">Ninguna encaja: crear una señal personalizada</button></div>`;
  }
  function _agentCard(a) {
    const sg = _senal(a.tipo), fu = FUENTE[a.fuente] || FUENTE.ia, act = a.estado === 'activo';
    return `<div class="sg-ag${act ? '' : ' is-off'}"><div class="sg-ag__h"><div><b>${_e(a.nombre)}</b><span class="sg-b ${fu[1]}">${_e(fu[0])}</span><span class="sg-b">${a.entidad === 'contacto' ? 'Contactos' : 'Empresas'}</span></div>
        <label class="sg-sw" title="${act ? 'Pausar' : 'Activar'}"><input type="checkbox" ${act ? 'checked' : ''} onchange="SignalsModule.toggle(${a.id})"><i></i></label></div>
      <div class="sg-ag__s">${_e(sg.n)} · ${_e(_alcTxt(a.alcance))}</div>
      <div class="sg-ag__m"><span><b>${a.nuevos || 0}</b> nuevas</span><span><b>${a.eventos || 0}</b> en total</span><span>${a.semana || 0} / ${a.limite_semanal} esta semana</span>${a.last_run_at ? `<span>Última revisión ${_e(_fecha(a.last_run_at))}</span>` : '<span>Aún sin revisar</span>'}</div>
      <div class="sg-ag__a">${a.fuente === 'ia' ? `<button class="btn btn--primary btn--sm" onclick="SignalsModule.claude(${a.id})">${svg('spark', 14)} Revisar con Claude</button>` : ''}${a.webhook_secret ? `<button class="btn btn--ghost btn--sm" onclick="SignalsModule.hook(${a.id})">${svg('link', 14)} Dirección del webhook</button>` : ''}
        <button class="btn btn--ghost btn--sm" onclick="SignalsModule.ver(${a.id})">Ver señales</button><button class="btn btn--ghost btn--sm" onclick="SignalsModule.editar(${a.id})">Editar</button><button class="btn btn--ghost btn--sm sg-del" onclick="SignalsModule.borrar(${a.id})">Eliminar</button></div></div>`;
  }
  function _eventsHtml() {
    const ESTS = [['nuevo', 'Nuevas'], ['', 'Todas'], ['revisado', 'Revisadas'], ['descartado', 'Descartadas']];
    const rows = (_events || []).map(e => {
      const quien = e.entidad === 'contacto' ? `<b>${_e(e.contacto)}</b><small>${_e(e.cargo)}${e.empresa ? ' · ' + _e(e.empresa) : ''}</small>` : `<b>${_e(e.empresa || '—')}</b><small>${_e(e.dominio)}</small>`;
      const fu = (e.fuentes || []).slice(0, 3).map((f, i) => `<a href="${_e(f.url)}" target="_blank" rel="noopener">${_e(f.titulo || ('Fuente ' + (i + 1)))}</a>`).join('');
      return `<tr><td>${quien}</td><td><span class="sg-b sg-b--ia">${_e(e.senal)}</span><small>${_e(e.agente)}</small></td><td class="sg-res">${_e(e.resumen) || '<span class="sg-dim">—</span>'}${e.confianza != null ? `<small>Confianza ${e.confianza}%</small>` : ''}</td><td class="sg-fu">${fu || '<span class="sg-dim">—</span>'}</td><td>${_e(_fecha(e.fecha_senal || e.creado))}</td>
        <td><select class="sg-sel" onchange="SignalsModule.estado(${e.id},this.value)">${[['nuevo', 'Nueva'], ['revisado', 'Revisada'], ['descartado', 'Descartada'], ['en_secuencia', 'En secuencia']].map(([k, l]) => `<option value="${k}"${e.estado === k ? ' selected' : ''}>${l}</option>`).join('')}</select></td></tr>`;
    }).join('');
    return `<div class="sg-sec"><div class="sg-sec__h"><h3>Señales detectadas</h3><div class="sg-flt"><select class="sg-sel" onchange="SignalsModule.filtroAg(this.value)"><option value="0">Todos los agentes</option>${(_agents || []).map(a => `<option value="${a.id}"${_f.agent === a.id ? ' selected' : ''}>${_e(a.nombre)}</option>`).join('')}</select>
        <div class="sg-seg">${ESTS.map(([k, l]) => `<button class="${_f.estado === k ? 'on' : ''}" onclick="SignalsModule.filtroEs('${k}')">${l}</button>`).join('')}</div></div></div>
      ${rows ? `<div class="sg-tw"><table class="sg-t"><thead><tr><th>Cuenta</th><th>Señal</th><th>Qué pasó</th><th>Fuentes</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="sg-empty">Aún no hay señales ${_f.estado === 'nuevo' ? 'nuevas' : 'con este filtro'}. Pulsa <b>Revisar con Claude</b> en un agente para que investigue tus cuentas en la web.</div>`}</div>`;
  }
  function _paint() {
    const h = $(_host); if (!h) return;
    if (!_agents.length) { h.innerHTML = `<div class="sg">${_hero()}</div>`; return; }
    const nuevas = _agents.reduce((s, a) => s + (a.nuevos || 0), 0);
    h.innerHTML = `<div class="sg"><div class="sg-head"><div><h2>Agentes de señales</h2><p>Nova vigila tus cuentas y te avisa cuando pasa algo que justifica escribirles. Claude investiga por ti; tú decides a quién contactar${nuevas ? ` · <b>${nuevas}</b> señales nuevas` : ''}.</p></div>
      <button class="btn btn--primary btn--sm" onclick="SignalsModule.nuevo()">${svg('plus', 14)} Crear agente</button></div>
      <div class="sg-grid">${_agents.map(_agentCard).join('')}</div>${_eventsHtml()}</div>`;
  }

  // ── Acciones de la página ──
  const _norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const KW = { financiacion: ['financ', 'fondos', 'ronda', 'funding', 'inversi', 'raise', 'capital'], contratando: ['contrat', 'hiring', 'ofertas de empleo', 'vacante', 'reclut'], campana_contratacion: ['campana de contrat', 'muchas ofertas', 'agresiv'], cambio_empleo: ['cambio de empleo', 'cambia de empresa', 'cambio de trabajo', 'nuevo trabajo', 'job change'], promocion: ['ascen', 'promoci', 'promoted'], nueva_contratacion: ['nuevo director', 'nueva contrat', 'recien incorporad', 'nuevo responsable'], fusiones: ['fusion', 'adquisi', 'acquisition', 'merger', 'compra de empresa'], lanzamiento_producto: ['lanzamiento', 'nuevo producto', 'launch'], anuncios: ['anuncio', 'publicidad', 'ads'], expansion_mercado: ['expansion', 'nuevo mercado', 'nuevo pais'], apertura_oficina: ['nueva oficina', 'apertura'], cambio_tecnologia: ['tecnolog', 'software', 'herramienta', 'migra'], reduccion_costes: ['recorte', 'despido', 'layoff', 'reduccion de costes'], incidentes_seguridad: ['brecha', 'seguridad', 'hackeo', 'breach'], cuestiones_legales: ['demanda', 'legal', 'lawsuit'], premios: ['premio', 'reconocimiento', 'award'], nueva_colaboracion: ['alianza', 'colaboraci', 'partner'] };
  function descIn(v) { _desc = v; }
  function descGo() {
    const q = _norm(_desc); if (!q.trim()) { _toast('Describe la señal que buscas', 'info'); return; }
    const sc = ((_cat || {}).senales || []).filter(disponible).map(s => {
      let p = 0; (KW[s.id] || []).forEach(k => { if (q.includes(k)) p += 3; });
      _norm(s.n + ' ' + s.d).split(/\W+/).filter(w => w.length > 4).forEach(w => { if (q.includes(w)) p += 1; });
      return [p, s];
    }).filter(x => x[0] > 0 && x[1].id !== 'senales_ia').sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
    _sugs = sc; _paint(); const t = $('sg-desc'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  }
  function sugerir() { _sugs = ['financiacion', 'contratando', 'cambio_empleo'].map(_senal); _paint(); }
  async function toggle(id) { try { await _post('/lm/signals/agents/' + id + '/toggle', {}); await _reload(); _paint(); } catch (e) { _toast(e.message, 'error'); } }
  async function borrar(id) { const a = _agents.find(x => x.id === id); if (!confirm(`¿Eliminar el agente «${a ? a.nombre : ''}» y sus señales? No se puede deshacer.`)) return; try { await _j('/lm/signals/agents/' + id, { method: 'DELETE' }); _f.agent = 0; await _reload(); _paint(); _toast('Agente eliminado'); } catch (e) { _toast(e.message, 'error'); } }
  async function estado(id, v) { try { await _post('/lm/signals/events/' + id, { estado: v }, 'PATCH'); const e = (_events || []).find(x => x.id === id); if (e) e.estado = v; } catch (x) { _toast(x.message, 'error'); } }
  async function filtroAg(v) { _f.agent = parseInt(v) || 0; await _reload(); _paint(); }
  async function filtroEs(v) { _f.estado = v; await _reload(); _paint(); }
  async function ver(id) { _f.agent = id; _f.estado = ''; await _reload(); _paint(); const s = document.querySelector('.sg-sec'); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function claude(id) {
    const a = _agents.find(x => x.id === id); if (!a) return;
    _copiar(`Revisa mi agente de señales «${a.nombre}» en Nova: pide las cuentas pendientes con get_signal_targets, investiga cada una en la web y guarda los resultados con report_signals (también las que no tengan señal).`, 'Pedido copiado: pégalo en tu chat con Claude (con Nova conectado)');
  }
  function hook(ref) {
    const a = typeof ref === 'object' ? ref : (_agents || []).find(x => x.id === ref); if (!a || !a.webhook_secret) return;
    const url = (typeof API_ORIGIN !== 'undefined' ? API_ORIGIN : 'https://api.novacentrax.com') + '/hooks/signals/' + a.id + '/' + a.webhook_secret;
    _modal('Dirección del webhook', `<p class="ll-m__p">Envía un <b>POST</b> con JSON a esta dirección cada vez que ocurra el evento (formulario, registro, visita…). Nova busca la empresa por <b>email</b> o <b>dominio</b>.</p><div class="sg-code"><code>${_e(url)}</code><button class="btn btn--primary btn--sm" onclick="SignalsModule.copia(${_e(JSON.stringify(url))})">Copiar</button></div>
      <p class="ll-m__p" style="margin-top:12px">Ejemplo de cuerpo:</p><div class="sg-code"><code>{"email":"ana@empresa.com","evento":"Pidió una demo","resumen":"Rellenó el formulario de precios","url":"https://tusitio.com/precios"}</code></div>`, '<button class="btn btn--ghost btn--sm" onclick="SignalsModule.cerrar()">Cerrar</button>', 560);
  }
  const copia = t => _copiar(t);

  // ── Modal propio ──
  function _modal(title, body, foot, wide) {
    $('sg-modal')?.remove();
    const m = document.createElement('div'); m.id = 'sg-modal'; m.className = 'fin-pi-backdrop'; m.onclick = ev => { if (ev.target === m) cerrar(); };
    m.innerHTML = `<div class="ll-m sg-m" ${wide ? `style="width:${wide}px"` : ''}><div class="ll-m__hd"><b>${title}</b><button onclick="SignalsModule.cerrar()">✕</button></div><div class="ll-m__bd">${body}</div>${foot ? `<div class="ll-m__ft">${foot}</div>` : ''}</div>`;
    document.body.appendChild(m); return m;
  }
  function cerrar() { $('sg-modal')?.remove(); _w = null; }

  // ── Asistente de 3 pasos: señal → alcance → resumen ──
  const PRE = ['Does {account}', 'Did {account}', 'Is {account}', 'Has {account}', 'Are {account}', 'Will {account}'];
  const blankW = () => ({ step: 1, id: 0, tipo: '', nombre: '', preguntas: [{ pre: 'Does {account}', txt: '', nombre: '' }], extra: '', modo: 'todos', secuencia_id: 0, lista_id: 0, cliente_id: 0, paises: '', industrias: '', tamanos: '', excluir: '', limite: 50, dias: 30, q: '', abiertas: {} });
  async function nuevo(tipo, opt) {
    await Promise.all([_loadCat(), _loadRefs()]); _w = blankW();
    if (opt && opt.secuencia_id) { _w.modo = 'secuencia'; _w.secuencia_id = opt.secuencia_id; }
    if (tipo) { _w.tipo = tipo; _w.step = 2; _w.nombre = _senal(tipo).n; }
    _wPaint();
  }
  function nuevoIA() { nuevo('senales_ia').then(() => { if (_w && _desc) { _w.preguntas[0].txt = _desc.replace(/\?+$/, ''); _w.preguntas[0].nombre = _desc.split(/\s+/).slice(0, 3).join(' '); _wPaint(); } }); }
  async function editar(id) {
    await Promise.all([_loadCat(), _loadRefs()]); const a = _agents.find(x => x.id === id); if (!a) return;
    const al = a.alcance || {}; _w = Object.assign(blankW(), { step: 2, id: a.id, tipo: a.tipo, nombre: a.nombre, modo: al.modo || 'todos', secuencia_id: al.secuencia_id || 0, lista_id: al.lista_id || 0, cliente_id: al.cliente_id || 0, paises: (al.paises || []).join(', '), industrias: (al.industrias || []).join(', '), tamanos: (al.tamanos || []).join(', '), excluir: (al.excluir || []).join('\n'), limite: a.limite_semanal, dias: (a.config || {}).revisar_cada_dias || 30 });
    if (a.tipo === 'senales_ia') _w.preguntas = ((a.config || {}).preguntas || []).map(p => { const m = PRE.find(x => p.pregunta.startsWith(x + ' ')); return { pre: m || 'Does {account}', txt: m ? p.pregunta.slice(m.length + 1) : p.pregunta, nombre: p.nombre }; });
    _wPaint();
  }
  function _wCatalogo() {
    const q = _norm(_w.q), cats = (_cat || {}).categorias || [], all = (_cat || {}).senales || [];
    return `<div class="sg-srch">${svg('search', 15)}<input placeholder="Buscar señales, palabra clave…" value="${_e(_w.q)}" oninput="SignalsModule.wq(this.value)"></div>` + cats.map(c => {
      const items = all.filter(s => s.cat === c.id && (!q || _norm(s.n + ' ' + s.d).includes(q))); if (!items.length) return '';
      const open = !!q || (_w.abiertas[c.id] !== undefined ? _w.abiertas[c.id] : c.id === 'crecimiento');
      return `<div class="sg-cat"><button class="sg-cat__h" onclick="SignalsModule.wcat('${c.id}')"><span><b>${_e(c.n)}</b><small>${_e(c.d)}</small></span><span class="sg-cat__n">${items.length}</span><i class="${open ? 'up' : ''}">⌄</i></button>
        ${open ? `<div class="sg-cat__b">${items.map(s => { const fu = FUENTE[s.fuente] || FUENTE.ia, ok = disponible(s); return `<button class="sg-sig${ok ? '' : ' is-soon'}" ${ok ? `onclick="SignalsModule.wtipo('${s.id}')"` : 'disabled'} title="${_e(s.nota || '')}"><span class="sg-b ${fu[1]}">${_e(ok ? (s.entidad === 'contacto' ? 'Contacto' : 'Empresa') + ' · ' + fu[0] : 'Próximamente')}</span><b>${_e(s.n)}</b><span>${_e(s.d)}</span></button>`; }).join('')}</div>` : ''}</div>`;
    }).join('');
  }
  function _preguntaTxt(p) { const t = (p.pre + ' ' + p.txt).trim(); return /\?$/.test(t) ? t : t + '?'; }
  function _wSenal() {
    const s = _senal(_w.tipo);
    let cfg = '';
    if (_w.tipo === 'senales_ia') {
      cfg = `<p class="ll-m__p">Formula tu señal como una <b>pregunta sobre la cuenta</b>. <code>{account}</code> se reemplaza por cada empresa. Las preguntas funcionan mejor en inglés; los resultados llegan en el idioma de la fuente.</p>
        ${_w.preguntas.map((p, i) => `<div class="sg-q"><label class="ll-f"><span>Nombre de la señal</span><input value="${_e(p.nombre)}" placeholder="Ej. Financiación" oninput="SignalsModule.wq2(${i},'nombre',this.value)"></label>
          <label class="ll-f"><span>Pregunta a vigilar</span><div class="sg-qrow"><select onchange="SignalsModule.wq2(${i},'pre',this.value)">${PRE.map(x => `<option${x === p.pre ? ' selected' : ''}>${x}</option>`).join('')}</select><input value="${_e(p.txt)}" placeholder="raise funding this month?" oninput="SignalsModule.wq2(${i},'txt',this.value)"></div></label>
          ${_w.preguntas.length > 1 ? `<button class="btn btn--ghost btn--sm" onclick="SignalsModule.wqdel(${i})">Quitar</button>` : ''}</div>`).join('')}
        ${_w.preguntas.length < 6 ? `<button class="btn btn--ghost btn--sm" onclick="SignalsModule.wqadd()">${svg('plus', 13)} Añadir otra señal a detectar</button>` : ''}
        <div class="sg-tpl"><b>Plantillas</b><div>${((_cat || {}).plantillas_ia || []).map((t, i) => `<button class="sg-chip" onclick="SignalsModule.wtpl(${i})" title="${_e(t.q)}">${_e(t.n)}</button>`).join('')}</div></div>`;
    } else if (s.fuente === 'webhook') {
      cfg = `<p class="ll-m__p">Esta señal la envías tú: al crear el agente te damos una <b>dirección secreta (webhook)</b> y mandas un POST cada vez que ocurra el evento. Nova lo asocia a la empresa o al contacto por email o dominio.</p>`;
    } else {
      cfg = `<div class="sg-fixq"><small>Pregunta que investiga Claude</small><code>${_e(s.pregunta)}</code></div><label class="ll-f"><span>Matiz opcional (en inglés)</span><input value="${_e(_w.extra)}" placeholder="Ej. Focus on Spain and LatAm." oninput="SignalsModule.wf('extra',this.value)"></label>`;
    }
    return `<label class="ll-f"><span>Nombre del agente</span><input value="${_e(_w.nombre)}" placeholder="${_e(s.n)}" oninput="SignalsModule.wf('nombre',this.value)"></label>${cfg}`;
  }
  const _sel = (arr, cur, key, vacio) => `<select class="sg-sel" onchange="SignalsModule.wid('${key}',this.value)"><option value="0">${vacio}</option>${(arr || []).map(x => `<option value="${x.id}"${x.id === cur ? ' selected' : ''}>${_e(x.nombre || x.name || ('#' + x.id))}</option>`).join('')}</select>`;
  function _wAlcance() {
    const MODOS = [['todos', 'Todas tus cuentas', 'Vigila todas las empresas de tu base.'], ['secuencia', 'Una secuencia', 'Solo las cuentas de una secuencia.'], ['lista', 'Una lista', 'Solo las cuentas de una lista estática.'], ['cliente', 'Un cliente outbound', 'Solo las cuentas de un cliente.']];
    return `<div class="sg-modos">${MODOS.map(([k, t, d]) => `<button class="${_w.modo === k ? 'on' : ''}" onclick="SignalsModule.wf('modo','${k}')"><b>${t}</b><span>${d}</span></button>`).join('')}</div>
      ${_w.modo === 'secuencia' ? `<label class="ll-f"><span>Secuencia</span>${_sel(_seqs, _w.secuencia_id, 'secuencia_id', 'Elige una secuencia')}</label>` : ''}
      ${_w.modo === 'lista' ? `<label class="ll-f"><span>Lista</span>${_sel(_lists, _w.lista_id, 'lista_id', 'Elige una lista')}</label>` : ''}
      ${_w.modo === 'cliente' ? `<label class="ll-f"><span>Cliente</span>${_sel(_clients, _w.cliente_id, 'cliente_id', 'Elige un cliente')}</label>` : ''}
      <div class="sg-lim"><div class="sg-lim__h"><b>Límite de señales por semana</b><span>${_w.limite}</span></div><input type="range" min="5" max="300" step="5" value="${Math.min(300, _w.limite)}" oninput="SignalsModule.wlim(this.value)"><div class="sg-lim__q">${[25, 50, 100].map(n => `<button class="sg-chip${_w.limite === n ? ' on' : ''}" onclick="SignalsModule.wlim(${n})">${n}</button>`).join('')}</div>
        <small>Es un tope de señales detectadas, no de cuentas revisadas. Sirve para que no te llegue más de lo que puedes trabajar.</small></div>
      <div class="sg-crit"><b>Criterios</b><p class="ll-m__p">Separa con comas. Déjalo vacío para no filtrar.</p>
        <label class="ll-f"><span>Países</span><input value="${_e(_w.paises)}" placeholder="España, México" oninput="SignalsModule.wf('paises',this.value,1)"></label>
        <label class="ll-f"><span>Industrias</span><input value="${_e(_w.industrias)}" placeholder="Software, Salud" oninput="SignalsModule.wf('industrias',this.value,1)"></label>
        <label class="ll-f"><span>Tamaños de empresa</span><input value="${_e(_w.tamanos)}" placeholder="11-50, 51-200" oninput="SignalsModule.wf('tamanos',this.value,1)"></label>
        <label class="ll-f"><span>Empresas a excluir (dominios, uno por línea)</span><textarea rows="2" oninput="SignalsModule.wf('excluir',this.value,1)">${_e(_w.excluir)}</textarea></label>
        <label class="ll-f"><span>Volver a revisar la misma cuenta cada (días)</span><input type="number" min="1" max="180" value="${_w.dias}" oninput="SignalsModule.wf('dias',this.value,1)" style="width:90px"></label></div>`;
  }
  function _wResumen() {
    const s = _senal(_w.tipo), fu = FUENTE[s.fuente] || FUENTE.ia, al = _wAlc();
    const qs = _w.tipo === 'senales_ia' ? _w.preguntas.filter(p => p.nombre && p.txt).map(p => `<li><b>${_e(p.nombre)}</b>: ${_e(_preguntaTxt(p))}</li>`).join('') : `<li>${_e(s.pregunta || s.d)}</li>`;
    return `<div class="sg-sum"><div class="sg-sum__r"><small>Agente</small><b>${_e(_w.nombre || s.n)}</b></div><div class="sg-sum__r"><small>Tipo</small><b>${_e(s.n)}</b> <span class="sg-b ${fu[1]}">${_e(fu[0])}</span></div>
      <div class="sg-sum__r"><small>Qué vigila</small><ul>${qs}</ul></div><div class="sg-sum__r"><small>Alcance</small><b>${_e(_alcTxt(al))}</b></div><div class="sg-sum__r"><small>Tope</small><b>${_w.limite} señales por semana</b>, cada cuenta se revisa cada ${_w.dias} días</div></div>
      ${s.fuente === 'ia' ? `<div class="sg-note"><b>Cómo se ejecuta:</b> Claude busca en la web, cuenta por cuenta, y guarda lo que encuentra. Conecta Claude en <b>Configuración → Conectar Claude</b> y pulsa «Revisar con Claude» en el agente. Las cuentas ya revisadas no se repiten.</div>` : ''}`;
  }
  const _lst = v => String(v || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
  function _wAlc() { return { modo: _w.modo, secuencia_id: _w.secuencia_id, lista_id: _w.lista_id, cliente_id: _w.cliente_id, paises: _lst(_w.paises), industrias: _lst(_w.industrias), tamanos: _lst(_w.tamanos), excluir: _lst(_w.excluir) }; }
  function _wPaint() {
    if (!_w) return;
    const body = _w.step === 1 ? _wCatalogo() : _w.step === 2 ? _wSenal() : _w.step === 3 ? _wAlcance() : _wResumen();
    const titulo = (_w.id ? 'Editar agente de señales' : 'Crear agente de señales');
    const step = Math.min(_w.step, 4);
    const foot = (_w.step > 1 ? `<button class="btn btn--ghost btn--sm" onclick="SignalsModule.wback()">Anterior</button>` : `<button class="btn btn--ghost btn--sm" onclick="SignalsModule.cerrar()">Cancelar</button>`) +
      (_w.step === 1 ? '' : step < 4 ? `<button class="btn btn--primary btn--sm" onclick="SignalsModule.wnext()">Siguiente</button>` : `<button class="btn btn--primary btn--sm" onclick="SignalsModule.wsave()">${_w.id ? 'Guardar cambios' : 'Crear agente'}</button>`);
    const m = _modal(titulo, `${_w.step === 1 ? '<div class="sg-steps sg-steps--1"><span class="on"><i>1</i>Elige un tipo de señal</span></div>' : _wSteps2()}${body}`, foot, 680);
    m.querySelector('.ll-m__bd').scrollTop = _w._sc || 0;
  }
  function _wSteps2() { const L = ['Señal', 'Alcance', 'Resumen'], cur = _w.step === 2 ? 1 : _w.step === 3 ? 2 : 3; return `<div class="sg-steps">${L.map((s, i) => `<span class="${cur === i + 1 ? 'on' : cur > i + 1 ? 'ok' : ''}"><i>${cur > i + 1 ? '✓' : i + 1}</i>${s}</span>`).join('<em></em>')}</div>`; }
  const wf = (k, v, noPaint) => { if (!_w) return; _w[k] = k === 'dias' ? Math.max(1, Math.min(180, parseInt(v) || 30)) : v; if (!noPaint) { _w._sc = $('sg-modal').querySelector('.ll-m__bd').scrollTop; _wPaint(); } };
  const wid = (k, v) => { if (_w) _w[k] = parseInt(v) || 0; };
  const wlim = v => { if (!_w) return; _w.limite = Math.max(5, parseInt(v) || 50); _w._sc = $('sg-modal').querySelector('.ll-m__bd').scrollTop; _wPaint(); };
  const wq = v => { if (!_w) return; _w.q = v; _wPaint(); const i = $('sg-modal').querySelector('.sg-srch input'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } };
  const wcat = id => { _w.abiertas[id] = !(_w.abiertas[id] !== undefined ? _w.abiertas[id] : id === 'crecimiento'); _wPaint(); };
  const wtipo = id => { _w.tipo = id; _w.nombre = _senal(id).n; _w.step = 2; _wPaint(); };
  const wq2 = (i, k, v) => { if (_w) _w.preguntas[i][k] = v; };
  const wqadd = () => { _w.preguntas.push({ pre: 'Does {account}', txt: '', nombre: '' }); _wPaint(); };
  const wqdel = i => { _w.preguntas.splice(i, 1); _wPaint(); };
  const wtpl = i => { const t = ((_cat || {}).plantillas_ia || [])[i]; if (!t) return; const m = PRE.find(x => t.q.startsWith(x + ' ')) || 'Does {account}', p = { pre: m, txt: t.q.slice(m.length + 1).replace(/\?$/, ''), nombre: t.n }, v = _w.preguntas.findIndex(x => !x.txt); if (v >= 0) _w.preguntas[v] = p; else if (_w.preguntas.length < 6) _w.preguntas.push(p); _wPaint(); };
  function wback() { if (!_w) return; _w.step = Math.max(_w.id ? 2 : 1, _w.step - 1); _wPaint(); }
  function wnext() {
    if (_w.step === 2 && _w.tipo === 'senales_ia' && !_w.preguntas.some(p => p.nombre.trim() && p.txt.trim())) { _toast('Escribe el nombre y la pregunta de al menos una señal', 'info'); return; }
    if (_w.step === 3 && ((_w.modo === 'secuencia' && !_w.secuencia_id) || (_w.modo === 'lista' && !_w.lista_id) || (_w.modo === 'cliente' && !_w.cliente_id))) { _toast('Elige a qué se aplica el agente', 'info'); return; }
    _w.step++; _wPaint();
  }
  async function wsave() {
    const s = _senal(_w.tipo), body = { tipo: _w.tipo, nombre: _w.nombre.trim() || s.n, alcance: _wAlc(), limite_semanal: _w.limite, config: { revisar_cada_dias: _w.dias } };
    if (_w.tipo === 'senales_ia') body.config.preguntas = _w.preguntas.filter(p => p.nombre.trim() && p.txt.trim()).map(p => ({ nombre: p.nombre.trim(), pregunta: _preguntaTxt(p) }));
    else if (_w.extra.trim()) body.config.pregunta_extra = _w.extra.trim();
    try {
      const a = await _post('/lm/signals/agents' + (_w.id ? '/' + _w.id : ''), body, _w.id ? 'PUT' : 'POST'); const era = _w.id; cerrar();
      if (_host && $(_host)) { await _reload(); _paint(); }
      _toast(era ? 'Agente actualizado' : 'Agente creado');
      if (!era && a.webhook_secret) hook(a);
      if (typeof _onChange === 'function') _onChange();
    } catch (e) { _toast(e.message, 'error'); }
  }
  let _onChange = null;

  // ── Columnas de IA: plantillas sueltas y flujos (disposición de 3 paneles) ──
  let _cc = null;   // { seq, cb, view, sel, q, cat, cols, params, custom, cf, ocupado }
  const CATS_COL = [['limpiar', 'Limpiar'], ['redaccion', 'Redactar textos publicitarios'], ['crm', 'CRM'], ['extraer', 'Extraer'], ['investigar', 'Investigación'], ['segmentar', 'Segmento']];
  const VAR_TXT = { nombre: 'nombre completo', nombre_pila: 'nombre', apellido: 'apellido', cargo: 'cargo', empresa: 'empresa', dominio: 'dominio', website: 'web', industria: 'industria', descripcion: 'descripción', tamano: 'tamaño', pais: 'país', ciudad: 'ciudad', linkedin: 'LinkedIn', perfil: 'texto del perfil', email: 'email', direccion: 'dirección' };
  async function openColumns(seqId, cb, modo) {
    _cc = { seq: seqId, cb, view: 'col', sel: '', q: '', cat: null, cols: [], params: {}, custom: modo === 'custom', cf: { nombre: '', prompt: '', tipo: 'texto', entidad: 'contacto', web: false }, ocupado: '' };
    _modal('Plantillas de columna de IA', '<div class="sg-empty">Cargando…</div>', '', 1120).classList.add('sg-xlw');
    try { const [cat, d] = await Promise.all([_j('/lm/ai-columns/catalog'), _j('/lm/ai-columns?scope_type=sequence&scope_id=' + seqId)]); _cc.cat = cat; _cc.cols = d.columnas || []; _cc.sel = cat.recomendadas[0]; _ccPaint(); } catch (e) { cerrar(); _toast(e.message, 'error'); }
  }
  const _ccTieneS = id => (_cc.cols || []).find(c => c.clave === id);
  const _ccFlujoEst = f => { const ex = f.columnas.filter(k => (_cc.cols || []).some(c => c.clave === k.id)); return { n: ex.length, total: f.columnas.length }; };
  const _ccSelObj = () => _cc.view === 'flujo' ? (_cc.cat.flujos || []).find(f => f.id === _cc.sel) : (_cc.cat.columnas || []).find(c => c.id === _cc.sel);
  const _chip = t => `<span class="sg-vc">${_e(t)}</span>`;
  const _varChips = v => (v || []).map(x => _chip('{' + (VAR_TXT[x] ? x : x) + '}')).join('');
  function _ccLista() {
    const q = _norm(_cc.q), vis = t => !q || _norm(t).includes(q);
    if (_cc.view === 'flujo') {
      const fl = (_cc.cat.flujos || []).filter(f => vis(f.nombre + ' ' + f.descripcion));
      return fl.map((f, i) => { const st = _ccFlujoEst(f); return `<button class="sg-li${_cc.sel === f.id ? ' on' : ''}" onclick="SignalsModule.ccSel('${f.id}')">${i + 1}. ${_e(f.nombre)}${st.n ? `<i class="sg-ok" title="${st.n}/${st.total} columnas añadidas">✓</i>` : ''}</button>`; }).join('') || '<div class="sg-empty">Sin resultados</div>';
    }
    const all = (_cc.cat.columnas || []).filter(c => vis(c.nombre + ' ' + c.descripcion));
    const grupos = CATS_COL.map(([k, l]) => { const it = all.filter(c => c.tab === k); return it.length ? `<div class="sg-lg">${_e(l)}</div>${it.map(c => `<button class="sg-li${_cc.sel === c.id ? ' on' : ''}" onclick="SignalsModule.ccSel('${c.id}')">${_e(c.nombre)}${_ccTieneS(c.id) ? '<i class="sg-ok">✓</i>' : ''}</button>`).join('')}` : ''; }).join('');
    const propias = (_cc.cols || []).filter(c => !(_cc.cat.columnas || []).some(x => x.id === c.clave) && !/^flujo:/.test(c.catalog_id));
    return grupos + (propias.length ? `<div class="sg-lg">Mis columnas</div>${propias.map(c => `<div class="sg-li sg-li--own"><span>${_e(c.nombre)}<small>${c.listos}/${c.total} listas</small></span><button class="sg-x" title="Quitar" onclick="SignalsModule.ccDel(${c.id})">✕</button></div>`).join('')}` : '');
  }
  function _ccParams(defs) {
    if (!(defs || []).length) return '';
    return `<div class="sg-pp"><b>Antes de usarla, completa:</b>${defs.map(p => `<label class="ll-f"><span>${_e(p.l)}</span><input value="${_e(_cc.params[p.k] || '')}" placeholder="${_e(p.ph || '')}" oninput="SignalsModule.ccP('${p.k}',this.value)"></label>`).join('')}</div>`;
  }
  function _ccDetalle() {
    const o = _ccSelObj(); if (!o) return '<div class="sg-empty">Elige una plantilla de la lista</div>';
    const fl = _cc.view === 'flujo';
    const quien = ia => ia ? `<span class="sg-mc sg-mc--ia">✨ La completa Claude</span>` : `<span class="sg-mc sg-mc--rg">⚡ Se calcula al instante</span>`;
    if (!fl) {
      const ins = _ccTieneS(o.id), reg = o.modo === 'regla';
      return `<div class="sg-dh"><h3>${_e(o.nombre)}</h3><span class="sg-cr" title="Las columnas de IA de Nova no gastan créditos">Sin créditos</span></div><p class="sg-dd">${_e(o.descripcion)}</p>
        <div class="sg-meta"><div><small>Creado por</small><span class="sg-mc"><i class="sg-av">N</i>Nova</span></div><div><small>${reg ? 'Cómo se calcula' : 'Quién la completa'}</small>${quien(!reg)}${o.web ? '<span class="sg-mc sg-mc--web">🌐 Busca en la web</span>' : ''}</div></div>
        ${(o.variables || []).length ? `<small class="sg-sm">Esta columna utilizará las variables</small><div class="sg-vcs">${_varChips(o.variables)}</div>` : ''}
        ${(o.depende_de || []).length ? `<div class="sg-dep">🔗 Necesita antes: ${(o.depende_de || []).map(d => _e(((_cc.cat.columnas || []).find(x => x.id === d) || { nombre: d }).nombre)).join(', ')} (se añade sola si falta).</div>` : ''}
        ${(o.ejemplos || []).length ? `<small class="sg-sm">Ejemplos</small><table class="sg-ejt"><thead><tr><th>Antes</th><th>✨ Después</th></tr></thead><tbody>${o.ejemplos.map(e => `<tr><td>${_e(e[0])}</td><td>${_e(e[1]) || '<span class="sg-dim">(vacío)</span>'}</td></tr>`).join('')}</tbody></table>` : ''}
        ${ins ? `<div class="sg-inst">✓ Ya está en esta lista · ${ins.listos}/${ins.total} celdas ${reg ? 'calculadas' : 'listas'} <button class="btn btn--ghost btn--sm sg-del" onclick="SignalsModule.ccDel(${ins.id})">Quitar</button>${!reg && ins.listos < ins.total ? ` <button class="btn btn--ghost btn--sm" onclick="SignalsModule.ccPedir()">Pedir a Claude que la complete</button>` : ''}</div>` : _ccParams(o.params)}`;
    }
    const st = _ccFlujoEst(o), webs = o.columnas.some(k => k.web), reg = o.columnas.every(k => k.modo === 'regla');
    return `<div class="sg-dh"><h3>${_e(o.nombre)}</h3><span class="sg-cr" title="Las columnas de IA de Nova no gastan créditos">Sin créditos</span></div><p class="sg-dd">${_e(o.descripcion)}</p>
      <div class="sg-meta"><div><small>Creado por</small><span class="sg-mc"><i class="sg-av">N</i>Nova</span></div><div><small>Quién la completa</small>${reg ? quien(false) : quien(true)}${webs ? '<span class="sg-mc sg-mc--web">🌐 Busca en la web</span>' : ''}</div></div>
      <small class="sg-sm">Columnas de IA en esta tabla</small>
      <div class="sg-prev"><table><thead><tr>${o.columnas.map(k => `<th title="${_e(k.nombre)}">${(k.depende_de || []).length ? '<i title="Usa el resultado de otras columnas">🔗</i>' : ''}<i>${k.modo === 'regla' ? '⚡' : '✨'}</i>${_e(k.id)}</th>`).join('')}</tr></thead><tbody>${[0, 1].map(() => `<tr>${o.columnas.map(() => '<td><span class="sg-sk"></span></td>').join('')}</tr>`).join('')}</tbody></table></div>
      <small class="sg-sm">Columnas de entrada obligatorias para esta plantilla</small><div class="sg-vcs">${_varChips(o.entrada)}</div>
      ${st.n ? `<div class="sg-inst">✓ ${st.n}/${st.total} columnas ya están en esta lista. ${st.n < st.total ? 'Pulsa «Usar este flujo» para añadir las que faltan.' : ''}${!reg ? ` <button class="btn btn--ghost btn--sm" onclick="SignalsModule.ccPedir()">Pedir a Claude que las complete</button>` : ''}</div>` : ''}
      ${_ccParams(o.params)}`;
  }
  function _ccPrompt() {
    const o = _ccSelObj(); if (!o) return '';
    const txt = x => x.modo === 'regla' ? `Regla de Nova (sin IA): ${x.descripcion || 'se calcula con reglas fijas'}.` : x.prompt;
    if (_cc.view !== 'flujo') return `<div class="sg-pt">Prompt</div><div class="sg-pb">${o.modo === 'regla' ? _e(`Regla de Nova, sin IA. ${o.descripcion}`) : _e(o.prompt)}</div>${o.modo === 'ia' ? '<p class="sg-ph">Claude lo ejecuta fila por fila. Puedes cambiar el prompt creando una columna personalizada.</p>' : ''}`;
    return `<div class="sg-pt">Prompt de cada columna</div>${o.columnas.map((k, i) => `<details class="sg-pd"${i === 0 ? ' open' : ''}><summary>${(k.depende_de || []).length ? '🔗 ' : ''}${_e(k.nombre)} <small>${_e(k.id)}</small></summary><div class="sg-pb">${_e(k.modo === 'regla' ? 'Regla de Nova, sin IA: se calcula al instante.' : k.prompt)}</div></details>`).join('')}`;
  }
  function _ccCustom() {
    const f = _cc.cf, V = ['nombre_pila', 'apellido', 'cargo', 'empresa', 'dominio', 'website', 'industria', 'descripcion', 'pais', 'ciudad', 'linkedin'];
    return `<div class="sg-cust"><h3>Nueva columna de IA</h3><p class="sg-dd">Escribe qué quieres saber de cada prospecto. Claude la completa fila por fila.</p>
      <label class="ll-f"><span>Nombre de la columna</span><input value="${_e(f.nombre)}" placeholder="¿Recibió financiación este mes?" oninput="SignalsModule.ccF('nombre',this.value)"></label>
      <label class="ll-f"><span>Instrucción (prompt)</span><textarea id="sg-cprompt" rows="6" placeholder="¿{empresa} ({website}) anunció financiación en los últimos 30 días? Responde Sí o No." oninput="SignalsModule.ccF('prompt',this.value)">${_e(f.prompt)}</textarea></label>
      <div class="sg-vcs"><small>Insertar variable:</small>${V.map(v => `<button type="button" class="sg-vc sg-vc--btn" onclick="SignalsModule.ccIns('${v}')">{${v}}</button>`).join('')}</div>
      <div class="sg-two2"><label class="ll-f"><span>Tipo de respuesta</span><select onchange="SignalsModule.ccF('tipo',this.value)">${[['texto', 'Texto'], ['si_no', 'Sí / No'], ['numero', 'Número'], ['fecha', 'Fecha'], ['url', 'Enlace']].map(([k, l]) => `<option value="${k}"${f.tipo === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="ll-f"><span>Una respuesta por</span><select onchange="SignalsModule.ccF('entidad',this.value)"><option value="contacto"${f.entidad === 'contacto' ? ' selected' : ''}>Contacto</option><option value="empresa"${f.entidad === 'empresa' ? ' selected' : ''}>Empresa</option></select></label></div>
      <label class="sg-chk"><input type="checkbox" ${f.web ? 'checked' : ''} onchange="SignalsModule.ccF('web',this.checked)"> Claude debe buscar en la web para responder</label>
      <div class="sg-fb"><button class="btn btn--ghost btn--sm" onclick="SignalsModule.ccCustom(false)">Volver a las plantillas</button><button class="btn btn--primary btn--sm" onclick="SignalsModule.ccCrear()">Crear columna</button></div></div>`;
  }
  function _ccPaint() {
    if (!_cc || !$('sg-modal')) return;
    const md = $('sg-modal'), box = md.querySelector('.ll-m'); box.classList.add('sg-xl');
    const o = _ccSelObj(), fl = _cc.view === 'flujo', ins = o && (fl ? _ccFlujoEst(o).n === o.columnas.length : _ccTieneS(o.id));
    const body = _cc.custom ? _ccCustom() : `<div class="sg-3"><aside class="sg-3l"><div class="sg-vt"><button class="${!fl ? 'on' : ''}" onclick="SignalsModule.ccView('col')">Columna de IA</button><button class="${fl ? 'on' : ''}" onclick="SignalsModule.ccView('flujo')">Flujo de columnas de IA</button></div>
      <div class="sg-srch sg-srch--s">${svg('search', 14)}<input placeholder="Buscar…" value="${_e(_cc.q)}" oninput="SignalsModule.ccQ(this.value)"></div><div class="sg-ll">${_ccLista()}</div></aside>
      <section class="sg-3m">${_ccDetalle()}</section><section class="sg-3r">${_ccPrompt()}</section></div>`;
    const pie = _cc.custom ? '' : `<div class="sg-pie"><span>¿Falta el caso de uso? <a href="#" onclick="SignalsModule.ccFalta();return false">Cuéntanos qué necesitas</a></span><span><button class="btn btn--ghost btn--sm" onclick="SignalsModule.ccCustom(true)">Crear desde cero</button> <button class="btn btn--primary btn--sm" ${ins && !(fl && _ccFlujoEst(o).n < o.columnas.length) ? 'disabled' : ''} onclick="SignalsModule.ccUsar()">${_cc.ocupado ? 'Creando…' : fl ? (_ccFlujoEst(o).n ? 'Añadir las que faltan' : 'Usar este flujo') : (ins ? 'Ya añadida' : 'Usar esta plantilla')}</button></span></div>`;
    md.querySelector('.ll-m__bd').innerHTML = body; md.querySelector('.ll-m__ft')?.remove();
    if (pie) { const ft = document.createElement('div'); ft.className = 'll-m__ft sg-ft'; ft.innerHTML = pie; box.appendChild(ft); }
  }
  const ccSel = id => { _cc.sel = id; _cc.params = {}; _ccPaint(); };
  const ccView = v => { _cc.view = v; _cc.sel = v === 'flujo' ? _cc.cat.flujos[0].id : _cc.cat.recomendadas[0]; _cc.params = {}; _ccPaint(); };
  function ccQ(v) { _cc.q = v; _ccPaint(); const i = $('sg-modal').querySelector('.sg-srch input'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }
  const ccP = (k, v) => { _cc.params[k] = v; };
  const ccF = (k, v) => { _cc.cf[k] = v; };
  const ccCustom = on => { _cc.custom = on; _ccPaint(); };
  function ccIns(v) { const t = $('sg-cprompt'); if (!t) return; const a = t.selectionStart, b = t.selectionEnd; t.value = t.value.slice(0, a) + '{' + v + '}' + t.value.slice(b); _cc.cf.prompt = t.value; t.focus(); t.setSelectionRange(a + v.length + 2, a + v.length + 2); }
  async function _ccRefresh() { const d = await _j('/lm/ai-columns?scope_type=sequence&scope_id=' + _cc.seq); _cc.cols = d.columnas || []; if (typeof _cc.cb === 'function') _cc.cb(d); _ccPaint(); }
  async function ccUsar() {
    const o = _ccSelObj(); if (!o || _cc.ocupado) return; const fl = _cc.view === 'flujo';
    const faltan = (o.params || []).filter(p => !(_cc.params[p.k] || '').trim()).map(p => p.l); if (faltan.length) { _toast('Completa: ' + faltan.join(', '), 'info'); return; }
    _cc.ocupado = o.id; _ccPaint();
    try {
      const body = Object.assign({ scope_type: 'sequence', scope_id: _cc.seq, params: _cc.params }, fl ? { flujo_id: o.id } : { catalog_id: o.id });
      const r = await _post('/lm/ai-columns', body); await _ccRefresh();
      _toast(fl ? `${r.creadas} columnas añadidas${r.ya_existian ? ' (' + r.ya_existian + ' ya estaban)' : ''}. ${o.columnas.some(k => k.modo === 'ia') ? 'Pídele a Claude que las complete.' : ''}` : (r.columna && r.columna.modo === 'regla' ? 'Columna añadida y calculada' : 'Columna añadida. Pídele a Claude que la complete.'));
    } catch (e) { _toast(e.message, 'error'); }
    _cc.ocupado = ''; _ccPaint();
  }
  async function ccDel(id) { if (!confirm('¿Quitar esta columna y sus datos?')) return; try { await _j('/lm/ai-columns/' + id, { method: 'DELETE' }); await _ccRefresh(); } catch (e) { _toast(e.message, 'error'); } }
  async function ccCrear() {
    const f = _cc.cf; if (!f.nombre.trim() || !f.prompt.trim()) { _toast('Ponle nombre y escribe la instrucción', 'info'); return; }
    try { await _post('/lm/ai-columns', { nombre: f.nombre.trim(), prompt: f.prompt.trim(), tipo: f.tipo, entidad: f.entidad, web: !!f.web, scope_type: 'sequence', scope_id: _cc.seq }); _cc.cf = { nombre: '', prompt: '', tipo: 'texto', entidad: 'contacto', web: false }; _cc.custom = false; await _ccRefresh(); _toast('Columna creada. Pídele a Claude que la complete.'); } catch (e) { _toast(e.message, 'error'); }
  }
  function ccPedir() { const falta = (_cc.cols || []).filter(c => c.modo === 'ia' && c.listos < c.total).map(c => '«' + c.nombre + '»'); if (!falta.length) { _toast('No hay celdas pendientes', 'info'); return; } _copiar(`Completa en Nova las columnas de IA ${falta.join(', ')} de la secuencia ${_cc.seq}: usa list_ai_columns, get_ai_column_pending (de 10 en 10; completa primero las columnas previas) y set_ai_column_values hasta que no falten celdas. Busca en la web solo si buscar_en_la_web es true. Si no hay dato, escribe «Sin datos».`, 'Pedido copiado: pégalo en tu chat con Claude (con Nova conectado)'); }
  function ccFalta() { _copiar('Crea en Nova una columna de IA personalizada en mi secuencia para este caso de uso: [describe qué quieres saber de cada prospecto]. Usa create_ai_column con un prompt claro y luego complétala con get_ai_column_pending y set_ai_column_values.', 'Pedido copiado: descríbele tu caso a Claude'); }
  // Acciones rápidas desde la tabla (menú «+ Añadir» y cabecera de la columna)
  async function quickAdd(seqId, catalogId, cb) { try { const r = await _post('/lm/ai-columns', { catalog_id: catalogId, scope_type: 'sequence', scope_id: seqId }); _toast(r.columna && r.columna.modo === 'regla' ? 'Columna añadida y calculada' : 'Columna añadida. Pídele a Claude que la complete.'); if (typeof cb === 'function') cb(); } catch (e) { _toast(e.message, 'error'); } }
  function pedirEmails(seqId) { _copiar(`Busca los emails que faltan en la secuencia ${seqId} de Nova: con list_prospects (solo_sin_email) toma los prospectos y, para cada uno, busca en fuentes públicas (web de la empresa, página de equipo, GitHub, notas de prensa, perfiles públicos) una dirección escrita de esa persona. Guarda con set_prospect_emails solo las que veas escritas, con su URL y confianza 90; si solo es una deducción por patrón, confianza 50 (no se agrega). No adivines direcciones. Al final dime cuántas agregaste y cuántas quedaron como candidatas.`, 'Pedido copiado: pégalo en tu chat con Claude (con Nova conectado)'); }
  function pedirColumna(nombre, seqId) { _copiar(`Completa en Nova la columna de IA «${nombre}» de la secuencia ${seqId}: usa list_ai_columns, get_ai_column_pending (de 10 en 10) y set_ai_column_values hasta que no falten celdas. Si no hay dato, escribe «Sin datos».`, 'Pedido copiado: pégalo en tu chat con Claude (con Nova conectado)'); }

  // ── Conectar Claude (Outreach) ──
  let _cn = null, _cnTab = 'claude';
  const EJ = [
    ['Revisar señales de compra', 'Revisa mi agente de señales en Nova: pide las cuentas pendientes con get_signal_targets, investiga cada una en la web y guarda los resultados con report_signals (también las que no tengan señal).'],
    ['Crear un agente desde una idea', 'Crea en Nova un agente de señales que detecte empresas de mi secuencia «NOMBRE» que hayan recibido financiación en los últimos 90 días, con tope de 50 señales por semana.'],
    ['Buscar emails con alta confianza', 'Busca los emails que faltan en mi secuencia «NOMBRE» de Nova. Agrega solo los de confianza 75 % o más y dime cuántos quedaron por debajo.'],
    ['Completar una columna de IA', 'Completa la columna de IA «Rompehielos» de mi secuencia «NOMBRE» en Nova con get_ai_column_pending y set_ai_column_values, hasta que no falten celdas.'],
    ['Crear una columna con tu pregunta', 'En mi secuencia «NOMBRE» de Nova crea una columna de IA llamada «¿Recibió financiación este mes?» (tipo Sí/No, por empresa) y complétala investigando en la web.'],
  ];
  async function mountConnect(hostId) {
    const h = $(hostId); if (!h) return; h.innerHTML = '<div class="sg-empty">Cargando…</div>';
    try { _cn = await _j('/content/mcp'); } catch (e) { h.innerHTML = `<div class="sg-empty">No se pudo cargar: ${_e(e.message)}</div>`; return; }
    _cn._host = hostId; _connPaint();
  }
  function _connPaint() {
    const h = $(_cn._host); if (!h) return; const url = _cn.url;
    const caja = t => `<div class="sg-code"><code>${_e(t)}</code><button class="btn btn--ghost btn--sm" onclick="SignalsModule.copia(${_e(JSON.stringify(t))})">Copiar</button></div>`;
    const TABS = [['claude', 'Claude'], ['code', 'Claude Code'], ['chatgpt', 'ChatGPT'], ['cursor', 'Cursor']];
    const pasos = _cnTab === 'claude' ? '<ol class="sg-ol"><li>En Claude abre <b>Ajustes → Conectores</b>.</li><li>Pulsa <b>Añadir conector personalizado</b>, ponle de nombre «Nova» y pega la dirección del servidor.</li><li>Pulsa <b>Conectar</b>, inicia sesión en Nova y pulsa <b>Permitir</b>.</li></ol>'
      : _cnTab === 'code' ? `<p class="ll-m__p">En una terminal:</p>${caja('claude mcp add --transport http nova ' + url)}<p class="ll-m__p">Luego escribe <b>/mcp</b> dentro de Claude Code, elige «nova» y completa el inicio de sesión.</p>`
      : _cnTab === 'chatgpt' ? '<ol class="sg-ol"><li>En ChatGPT abre <b>Ajustes → Conectores</b> y activa el modo desarrollador.</li><li>Crea un conector con la dirección del servidor y el nombre «Nova».</li><li>Elige inicio de sesión OAuth y permite el acceso.</li></ol>'
      : `<p class="ll-m__p">Añade esto a tu <b>mcp.json</b>:</p>${caja(JSON.stringify({ mcpServers: { nova: { url } } }))}`;
    const hs = (_cn.herramientas || []).filter(t => t.modulo === 'outreach'), gu = (_cn.guias || []).filter(g => g.modulo === 'outreach');
    const G = [['Resumen', ['outreach_overview', 'list_sequences', 'list_prospects']], ['Buscar emails (≥ 75 % de confianza)', ['find_emails', 'email_search_status']], ['Agentes de señales', ['list_signal_types', 'list_signal_agents', 'create_signal_agent', 'get_signal_targets', 'report_signals', 'list_signal_events']], ['Columnas de IA', ['list_ai_column_types', 'list_ai_columns', 'create_ai_column', 'get_ai_column_pending', 'set_ai_column_values']]];
    h.innerHTML = `<div class="sg-cn"><p class="ll-m__p">Conecta Claude (o ChatGPT / Cursor) a Nova para que <b>investigue en la web por ti</b>: revisa señales de compra, completa columnas de IA y busca emails de tus secuencias. Nova guarda los resultados, no repite cuentas y respeta tus topes. Es la misma conexión que usas para Contenido: no hay claves que copiar.</p>
      <label class="ll-f"><span>Dirección del servidor</span></label>${`<div class="sg-code"><code>${_e(url)}</code><button class="btn btn--primary btn--sm" onclick="SignalsModule.copia(${_e(JSON.stringify(url))})">Copiar</button></div>`}
      <div class="sg-seg" style="margin:12px 0">${TABS.map(([k, l]) => `<button class="${_cnTab === k ? 'on' : ''}" onclick="SignalsModule.cnTab('${k}')">${l}</button>`).join('')}</div>${pasos}
      <b class="sg-h4">Pídele lo que necesites</b><div class="sg-ex">${EJ.map(([t, p], i) => `<div class="sg-ex__i"><b>${_e(t)}</b><p>«${_e(p)}»</p><button class="btn btn--ghost btn--sm" onclick="SignalsModule.cnEj(${i})">Copiar pedido</button></div>`).join('')}</div>
      <b class="sg-h4">Qué puede hacer (${hs.length} herramientas de Outreach)</b>${G.map(([t, ns]) => `<details class="sg-det"><summary>${_e(t)} · ${ns.length}</summary>${ns.map(n => { const x = hs.find(y => y.nombre === n); return x ? `<div class="sg-tool"><code>${_e(n)}</code><span>${_e(x.descripcion)}</span>${x.escritura ? '<em>escribe</em>' : '<em class="ro">solo lectura</em>'}</div>` : ''; }).join('')}</details>`).join('')}
      ${gu.length ? `<b class="sg-h4">Guías rápidas</b><div class="sg-guias">${gu.map(g => `<span class="sg-chip" title="${_e(g.descripcion)}">${_e(g.nombre)}</span>`).join('')}</div>` : ''}
      <b class="sg-h4">Apps con acceso a tu Nova</b>${(_cn.apps || []).length ? _cn.apps.map(a => `<div class="sg-app"><span><b>${_e(a.client_name || 'Aplicación')}</b><small>Conectada ${_e(_fecha(a.created_at))}${a.last_used_at ? ' · última vez ' + _e(_fecha(a.last_used_at)) : ''}</small></span><button class="btn btn--ghost btn--sm sg-del" onclick="SignalsModule.cnQuitar(${a.id})">Quitar acceso</button></div>`).join('') : '<p class="ll-m__p">Todavía no hay ninguna app conectada.</p>'}</div>`;
  }
  const cnTab = k => { _cnTab = k; _connPaint(); };
  const cnEj = i => _copiar(EJ[i][1], 'Pedido copiado: pégalo en tu chat con Claude');
  async function cnQuitar(id) { if (!confirm('¿Quitar el acceso de esta app? Tendrá que volver a conectarse.')) return; try { await _j('/content/mcp/' + id, { method: 'DELETE' }); _cn = Object.assign(await _j('/content/mcp'), { _host: _cn._host }); _connPaint(); _toast('Acceso quitado'); } catch (e) { _toast(e.message, 'error'); } }

  function setOnChange(fn) { _onChange = fn; }
  return { mount, mountConnect, openColumns, nuevo, nuevoIA, editar, borrar, toggle, estado, filtroAg, filtroEs, ver, claude, hook, descIn, descGo, sugerir, cerrar, copia,
    wf, wid, wlim, wq, wcat, wtipo, wq2, wqadd, wqdel, wtpl, wback, wnext, wsave, ccSel, ccView, ccQ, ccP, ccF, ccCustom, ccIns, ccUsar, ccDel, ccCrear, ccPedir, ccFalta, quickAdd, pedirColumna, pedirEmails, cnTab, cnEj, cnQuitar, setOnChange };
})();

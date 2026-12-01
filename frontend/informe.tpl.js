// Visor público de un informe compartido de Nova (estilo lemlist: /report/rpd_…). Se abre desde el enlace «Compartir» o desde el portal del cliente.
// PLANTILLA: el script _tools_build/build_informe.py inserta aquí los widgets REALES de Informes (copiados de app.js) y genera informe.js.
(function () {
  'use strict';
  const API = /^(localhost|127\.)/.test(location.hostname) ? 'http://localhost:3000/api' : 'https://api.novacentrax.com/api';
  const TOKEN = (location.pathname.split('/').filter(Boolean).pop() || '').replace(/[^A-Za-z0-9_-]/g, '');
  const PORTAL = ((new URLSearchParams(location.search)).get('portal') || '').replace(/[^a-z0-9-]/gi, '').slice(0, 60);
  const $ = id => document.getElementById(id);

  // ── Sustitutos de lo que los widgets esperan encontrar en la app de Nova ──
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const _llI = (d, w) => `<svg width="${w || 15}" height="${w || 15}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const _cmIni = s => (String(s || '?').replace(/@.*/, '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('') || '?').toUpperCase();
  const _TOUCH = { email: ['Email'], linkedin: ['LinkedIn'], call: ['Llamada'], task: ['Tarea'], whatsapp: ['WhatsApp'] };
  const _ACCIONES = {
    email: [['inicial', 'Email inicial'], ['seguimiento', 'Email de seguimiento'], ['valor', 'Email con caso de éxito'], ['cierre', 'Email de cierre']],
    linkedin: [['invite_nota', 'Invitación con nota'], ['invite', 'Invitación sin nota'], ['mensaje', 'Mensaje directo'], ['inmail', 'InMail'], ['follow', 'Seguir el perfil'], ['comentario', 'Comentar una publicación'], ['like', 'Reaccionar a una publicación'], ['visita', 'Visitar el perfil']],
    whatsapp: [['mensaje', 'Mensaje'], ['llamada', 'Llamada por WhatsApp']],
    call: [['llamada', 'Llamada'], ['voicemail', 'Llamada + voicemail']],
  };
  function _accionLabel(canal, a) { const x = (_ACCIONES[canal] || []).find(y => y[0] === a); return x ? x[1] : ''; }
  const _clients = [], _gcli = 0;
  const _inf = { tab: 'overview', data: null, ext: {}, extBusy: {}, met: 'resp', gran: 'D', canal: '', wd: false, tmet: 'intentado', capSel: 'linkedin', tcanal: '', chSort: 'intentados', above: {}, editing: false, cli: 0 };
  let META = null;
  const _infRange = () => {
    const r = (_inf.ext.overview || _inf.ext.campaigns || _inf.ext.activity || _inf.ext.team || _inf.ext.calls || {}).range;
    return r ? [r.from, r.to] : [META.rango.from, META.rango.to];
  };

  /*__INF_SYS__*/
  /*__WIDGETS__*/

  // ── Visor ──
  const PRE = [['hoy', 'Hoy'], ['semana', 'Esta semana'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['mes', 'Este mes'], ['anio', 'Este año'], ['mespas', 'El mes pasado'], ['aniopas', 'El año pasado']];
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fmt = s => { const d = new Date(String(s).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : d.getDate() + ' ' + MES[d.getMonth()] + ' ' + d.getFullYear(); };
  const F = { preset: '', from: '', to: '', campaign: 0, tags: '' };   // lo que cambia quien mira (solo si el dueño dejó los filtros abiertos)
  let WIDGETS = [], TAB = '';

  async function api(path, qs) {
    const r = await fetch(API + path + (qs ? '?' + qs : ''), { credentials: 'include' });
    let j = null; try { j = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error((j && j.error) || 'No se pudo cargar el informe'); e.status = r.status; e.restringido = !!(j && j.restringido); throw e; }
    return j;
  }
  const qs = () => {
    const p = [];
    if (F.preset) p.push('preset=' + F.preset); else if (F.from && F.to) p.push('from=' + F.from, 'to=' + F.to);
    if (F.campaign) p.push('campaign=' + F.campaign);
    if (F.tags) p.push('tags=' + encodeURIComponent(F.tags));
    if (_inf.wd) p.push('workdays=1'); if (_inf.canal) p.push('canal=' + _inf.canal);
    return p.join('&');
  };

  // Marca del encabezado: la del CLIENTE al que pertenece el informe (logo, o su nombre si no tiene logo). Sin cliente, la de Nova.
  const marca = () => (META && META.marca) || null;
  const logo = () => {
    const m = marca();
    if (!m) return `<a class="ip-logo" href="https://app.novacentrax.com/" aria-label="Nova"><img src="/logo-nova.svg" alt="" height="34"><span class="ip-wm">Nova</span></a>`;
    const nombre = `<span class="ip-wm"${m.logo ? ' style="display:none"' : ''}>${esc(m.nombre)}</span>`;
    return `<span class="ip-logo ip-logo--cli" aria-label="${esc(m.nombre)}">${m.logo ? `<img src="${API}/public/informe/${TOKEN}/logo?v=${m.v}" alt="${esc(m.nombre)}" height="40" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'">` : ''}${nombre}</span>`;
  };
  let BLOQ = false;   // pantalla de error/sin acceso mostrada: las cargas que terminen tarde no deben volver a pintar el informe
  function pantalla(titulo, texto, boton) {
    BLOQ = true;
    document.body.innerHTML = `<div class="ip ip--msg"><header class="ip-top"><span></span><div class="ip-r">${logo()}</div></header><div class="ip-msg"><h2>${esc(titulo)}</h2><p>${esc(texto)}</p>${boton || ''}</div></div>`;
  }

  const tabObj = k => (META.tabs || []).find(t => t.key === k) || (META.tabs || [])[0];
  const widgetsDe = k => {
    const t = tabObj(k); let w = t.sys !== false ? ((_INF_SYS[t.key] || [])[2] || []) : (t.widgets || []).filter(x => _RPW[x]);
    if (META.ocultar_prospectos) w = w.filter(x => x !== 'c_list');   // el listado de llamadas trae nombres de prospectos (el servidor tampoco los envía)
    return w;
  };
  function tabsHtml() {
    const ts = META.tabs || []; if (ts.length < 2) return '';
    return `<nav class="ip-tabs" role="tablist" aria-label="Pestañas del informe">${ts.map(t => `<button type="button" role="tab" aria-selected="${t.key === TAB}" class="ip-tab${t.key === TAB ? ' on' : ''}" onclick="IP.tab('${esc(t.key)}')">${_llI(`<path d="${(_INF_SYS[t.key] || [])[1] || 'M18 20V10M12 20V4M6 20v-6'}"/>`, 16)}<span>${esc(t.nombre)}</span></button>`).join('')}</nav>`;
  }
  function filtrosHtml() {
    if (META.bloquear_filtros) return '';
    const o = META.opciones || {}, cur = F.preset || (F.from ? 'custom' : META.filtros.preset), camp = F.campaign || META.filtros.camp || 0;
    return `<select class="ip-sel" onchange="IP.filtro('preset',this.value)" aria-label="Período">${PRE.map(([k, l]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${l}</option>`).join('')}${cur === 'custom' ? `<option value="custom" selected>${esc(fmt(META.rango.from))} → ${esc(fmt(META.rango.to))}</option>` : ''}</select>`
      + ((o.campanas || []).length ? `<select class="ip-sel" onchange="IP.filtro('campaign',this.value)" aria-label="Campaña"><option value="0">Todas las campañas</option>${o.campanas.map(c => `<option value="${c.id}"${camp === c.id ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>` : '')
      + ((o.tags || []).length ? `<select class="ip-sel" onchange="IP.filtro('tags',this.value)" aria-label="Etiqueta"><option value="">Todas las etiquetas</option>${o.tags.map(t => `<option value="${esc(t)}"${F.tags === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : '');
  }
  function cabecera() {
    const dr = _infRange(), t = tabObj(TAB);
    // Con la marca del cliente no se menciona a Nova; con el portal, un botón para volver
    const derecha = PORTAL ? `<a class="ip-btn" href="/portal/${PORTAL}">← Volver al portal</a>` : (marca() ? '' : `<a class="ip-btn" href="https://app.novacentrax.com/">Iniciar sesión en Nova</a>`);
    return `<header class="ip-top"><h1>${esc(t.nombre)}</h1><div class="ip-r">${derecha}${logo()}</div></header>${tabsHtml()}`
      + `<div class="ip-bar">${filtrosHtml()}<span class="ip-chip">${esc(fmt(dr[0]))} → ${esc(fmt(dr[1]))}</span>${META.ocultar_prospectos ? '<span class="ip-chip ip-chip--m">Sin datos de prospectos</span>' : ''}</div>`;   // filtros y etiquetas en UNA sola fila
  }
  function pintar() {
    if (!META || BLOQ) return;
    let body = $('inf-body');
    if (!body) { document.body.innerHTML = `<div class="ip"><div id="ip-head"></div><main class="ip-card" id="inf-body"></main><footer class="ip-foot">${marca() ? 'Informe de ' + esc(marca().nombre) : 'Informe compartido desde Nova'}</footer></div>`; body = $('inf-body'); }
    const h = $('ip-head'); if (h) h.innerHTML = cabecera();
    body.innerHTML = _infWidgetsHtml({ widgets: WIDGETS });
    _rpScrollEnd();
  }
  async function cargar(srcs) {
    await Promise.all(srcs.map(async s => {
      _inf.extBusy[s] = true;
      try {
        const d = await api('/public/informe/' + TOKEN + '/data/' + s, qs());
        if (s === 'dash') _inf.data = Object.assign({ kpi: {} }, d); else _inf.ext[s] = d;
      } catch (e) {
        if (e.status === 401 || e.status === 403 && e.restringido) return sinAcceso(e);
        if (s === 'dash') _inf.data = { error: true }; else _inf.ext[s] = { error: true };
      }
      _inf.extBusy[s] = false; pintar();
    }));
  }
  function sinAcceso(e) {
    pantalla(e.status === 401 ? 'Este informe es privado' : 'No tienes acceso a este informe', e.status === 401 ? 'Inicia sesión con una cuenta que tenga acceso para verlo.' : 'Tu cuenta no tiene permiso para ver este informe. Pídele acceso a quien te lo compartió.',
      PORTAL ? `<a class="ip-btn ip-btn--p" href="/portal/${PORTAL}">Ir al portal</a>` : `<a class="ip-btn ip-btn--p" href="https://app.novacentrax.com/">Iniciar sesión en Nova</a>`);
  }
  const necesarias = () => _infNeeds(WIDGETS);
  const cargado = s => s === 'dash' ? !!_inf.data : !!_inf.ext[s];
  const faltan = () => necesarias().filter(s => !cargado(s) && !_inf.extBusy[s]);
  function recargar(soloEstas) { const need = necesarias().filter(s => !soloEstas || soloEstas.includes(s)); need.forEach(s => { if (s === 'dash') _inf.data = null; else delete _inf.ext[s]; }); pintar(); return cargar(need); }

  // Lo que los botones de los widgets llaman (en la app son métodos de LeadManagerModule)
  window.LeadManagerModule = {
    infSet(k, v) {
      if (k === 'canal') { _inf.canal = v; return recargar(['campaigns']); }
      if (k === 'wd') { _inf.wd = v === true || v === 'true'; return recargar(['activity', 'team']); }
      _inf[k] = v; pintar();
    },
    infAbove(id, v) { _inf.above[id] = _inf.above[id] === v ? '' : v; pintar(); },
    openCampaignDrawer() {}, openClientLimits() {}, openContactPage() {}, infWDel() {},
  };
  window.IP = {
    filtro(k, v) {
      if (k === 'preset') { F.preset = v === 'custom' ? '' : v; F.from = F.to = ''; }
      else if (k === 'campaign') F.campaign = parseInt(v) || 0; else if (k === 'tags') F.tags = v || '';
      _inf.ext = {}; _inf.data = null; recargar();
    },
    // Cambio de pestaña: solo se piden los datos que aún no se tienen (los filtros son los mismos en todas)
    tab(k) {
      if (!META || BLOQ || k === TAB || !(META.tabs || []).some(t => t.key === k)) return;
      TAB = k; _inf.tab = k; WIDGETS = widgetsDe(k); document.title = tabObj(k).nombre + ' · Informe';
      try { history.replaceState(null, '', location.pathname + location.search + '#' + encodeURIComponent(k)); } catch (_) {}
      pintar(); window.scrollTo(0, 0); cargar(faltan());
    },
  };
  window.addEventListener('hashchange', () => { const h = decodeURIComponent((location.hash || '').slice(1)); if (META && h) window.IP.tab(h); });

  (async function init() {
    if (!TOKEN) return pantalla('Enlace no válido', 'Revisa que el enlace esté completo.');
    try { META = await api('/public/informe/' + TOKEN); }
    catch (e) {
      if (e.status === 401 || e.status === 403) return sinAcceso(e);
      return pantalla(e.status === 404 ? 'Este informe no está disponible' : 'No se pudo abrir el informe', e.status === 404 ? 'El enlace no existe o dejó de estar compartido.' : 'Inténtalo de nuevo en unos minutos.');
    }
    const h = decodeURIComponent((location.hash || '').slice(1));
    TAB = (META.tabs || []).some(t => t.key === h) ? h : META.tab; _inf.tab = TAB;
    WIDGETS = widgetsDe(TAB);
    document.title = tabObj(TAB).nombre + ' · Informe';
    pintar();
    cargar(necesarias());
  })();
})();

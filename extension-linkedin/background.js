// Service worker de «FLOW».
//  · Pregunta a Nova qué acción toca, abre el perfil, la ejecuta con el content script y devuelve el resultado.
//  · Comprueba que el LinkedIn de este Chrome es la cuenta correcta (identidad) y se lo dice a Nova.
//  · Vigila TODAS las pestañas de LinkedIn: si aparece un captcha, una verificación o una restricción, o LinkedIn cierra la sesión,
//    avisa a Nova (que pausa la cuenta) y se pausa a sí misma.
//  · Recibe de Nova la configuración (textos, selectores, patrones de bloqueo): si LinkedIn cambia su página, se corrige en el servidor.
// Nunca envía la cookie de LinkedIn: solo comprueba que existe para saber si la sesión está iniciada.
const VERSION = chrome.runtime.getManifest().version;   // la del manifiesto: así Nova ve la que de verdad está cargada
const DEFAULTS = { apiBase: 'https://api.novacentrax.com', token: '', paused: true };
const CONFIG_DEFECTO = {
  v: 0,
  textos: { connect: ['connect', 'conectar'], pending: ['pending', 'pendiente'], message: ['message', 'mensaje'], addNote: ['add a note', 'añadir una nota', 'agregar una nota'], send: ['send', 'enviar'], sendNoNote: ['send without a note', 'enviar sin nota'], more: ['more', 'más'] },
  selectores: { notaTextarea: 'textarea[name="message"], textarea#custom-message, .artdeco-modal textarea', cajaMensaje: 'div.msg-form__contenteditable[contenteditable="true"], div[role="textbox"][contenteditable="true"]', botonEnviarMensaje: 'button.msg-form__send-button', modal: '.artdeco-modal, [role="dialog"]' },
  deteccion: {
    urlPatterns: [{ pattern: '/checkpoint/challenge/', pageType: 'captcha' }, { pattern: '/checkpoint/lg/login-challenge-submit', pageType: 'identity-verification' }, { pattern: '/flagship-web/login/login-restriction', pageType: 'login-restriction' }],
    bodyPatterns: [{ source: 'restricted your account until .+? because we detected the use of software that automates activity', flags: 'i', pageType: 'account-restricted' }],
  },
  chequeos: { check_connections: 'https://www.linkedin.com/mynetwork/invite-connect/connections/', check_inbox: 'https://www.linkedin.com/messaging/', check_notifications: 'https://www.linkedin.com/notifications/' },
};
let busy = false;

const get = () => chrome.storage.local.get({ ...DEFAULTS, estado: {}, config: null, identidad: { slug: '', t: 0 } });
const setEstado = async (e) => { const { estado } = await get(); await chrome.storage.local.set({ estado: { ...estado, ...e, t: Date.now() } }); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cfg = async () => (await get()).config || CONFIG_DEFECTO;

// El sondeo NO es un reloj fijo de 60 s (eso deja un patrón perfecto): cada ciclo agenda el siguiente a 28–80 s al azar.
// Una alarma de seguridad cada 2 min lo reanima si el service worker se durmió.
let lastTick = 0;
const armar = () => chrome.alarms.create('poll', { delayInMinutes: (28 + Math.random() * 52) / 60 });
const iniciarAlarmas = () => { armar(); chrome.alarms.create('poll_safe', { periodInMinutes: 2 }); };
chrome.runtime.onInstalled.addListener(iniciarAlarmas);
// La lectura amplia de conexiones va por grupos, uno en cada revisión (hay al menos una hora entre revisiones), nunca todo de golpe
const GRUPOS_CONEXIONES = [35, 70, 100];
async function metaConexiones() { const g = await chrome.storage.local.get({ conexPendiente: false, conexGrupo: 0 }); if (g.conexPendiente) return GRUPOS_CONEXIONES[g.conexGrupo] || 100;
  return (await desdeConexiones()) ? 100 : 0;
}
const PARON_MS = 12 * 3600e3;
async function desdeConexiones() {   // fecha de la última lectura si hubo un parón; si no, vacío
  const { ultimaConex } = await chrome.storage.local.get({ ultimaConex: 0 });
  return ultimaConex && Date.now() - ultimaConex > PARON_MS ? new Date(ultimaConex - 86400e3).toISOString().slice(0, 10) : '';
}
async function avanzaConexiones() {
  await chrome.storage.local.set({ ultimaConex: Date.now() });
  const g = await chrome.storage.local.get({ conexPendiente: false, conexGrupo: 0 });
  if (g.conexPendiente) await chrome.storage.local.set(g.conexGrupo + 1 < GRUPOS_CONEXIONES.length ? { conexGrupo: g.conexGrupo + 1 } : { conexPendiente: false, conexGrupo: 0 });
}
// 0.17.3 reconoce por nombre a quien no tiene enlace de perfil: la siguiente lectura de conexiones se hace profunda una vez, para recuperar aceptaciones anteriores
chrome.runtime.onInstalled.addListener(d => { if (d.reason === 'update' && /^0\.(\d|1[0-6]|17\.[0-2])(\.|$)/.test(d.previousVersion || '')) chrome.storage.local.set({ conexPendiente: true, conexGrupo: 0 }); });
chrome.runtime.onStartup.addListener(iniciarAlarmas);
// El icono abre el panel lateral de Chrome: la página se acomoda a su lado y el panel sigue abierto aunque la página cambie o se recargue
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'poll') tick(); else if (a.name === 'poll_safe' && Date.now() - lastTick > 150000) tick(); });

// ── Registro de errores: lo ve la persona en la pestaña «Errores» y se guarda también en Nova (para poder decir «falló X») ──
const MAX_ERR = 150;
async function logErr(nivel, tipo, msg, ctx) {
  try {
    const { errores } = await chrome.storage.local.get({ errores: [] });
    const it = { t: Date.now(), nivel, tipo, msg: String(msg || '').slice(0, 400), ctx: ctx || null, v: VERSION };
    const last = errores[0];
    if (last && last.tipo === tipo && last.msg === it.msg && it.t - last.t < 120000) { last.n = (last.n || 1) + 1; last.t = it.t; } else errores.unshift(it);
    await chrome.storage.local.set({ errores: errores.slice(0, MAX_ERR) });
    if (nivel !== 'info' && tipo !== 'red') api('/ext/log', { nivel, tipo, msg: it.msg, ctx: it.ctx, version: VERSION }).catch(() => {});
  } catch (_) {}
}
// ── Ventana de trabajo ──
// Nova pide abrir un perfil, Sales Navigator, la web de la empresa o una búsqueda. Se usa UNA sola ventana NORMAL (con pestañas): en las ventanas
// «emergentes» Chrome no muestra ninguna extensión (ni FLOW, ni Apollo…). Cada tipo de enlace tiene su pestaña dentro de esa ventana y se
// reutiliza con el siguiente prospecto, así no se llena todo de ventanas ni de pestañas. Con LinkedIn, FLOW se abre a su lado. Recuerda el tamaño.
const esLinkedIn = u => { try { const x = new URL(String(u || '')); return x.protocol === 'https:' && /(^|\.)linkedin\.com$/i.test(x.hostname); } catch (_) { return false; } };
const esWeb = u => { try { return /^https?:$/.test(new URL(String(u || '')).protocol); } catch (_) { return false; } };
const TIPOS = new Set(['linkedin', 'nav', 'web', 'ia', 'buscar']);
const leerVentana = async () => (await chrome.storage.local.get({ liVentana: null })).liVentana;
async function ventanaDeTrabajo() {
  const v = await leerVentana();
  if (!v || !v.id) return { win: 0, pos: (v && v.pos) || null };
  try { const w = await chrome.windows.get(v.id); if (w.type === 'normal') return { win: w.id, pos: v.pos || null }; } catch (_) {}
  return { win: 0, pos: v.pos || null };
}
function medidas(pantalla, pos) {
  const p = pantalla || {}, W = Number(p.w) || 1366, H = Number(p.h) || 768, x = Number(p.x) || 0, y = Number(p.y) || 0;
  // La medida que le dejaste solo se usa si cabe en esta pantalla: Chrome rechaza posiciones fuera de ella y, al reintentar, ya no deja abrir el panel
  if (pos && pos.width >= 600 && pos.height >= 400) {
    const ancho = Math.min(pos.left + pos.width, x + W) - Math.max(pos.left, x), alto = Math.min(pos.top + pos.height, y + H) - Math.max(pos.top, y);
    if (ancho >= pos.width * 0.7 && alto >= pos.height * 0.7) return { width: pos.width, height: pos.height, left: pos.left, top: pos.top };
  }
  const width = Math.round(Math.min(W, Math.max(1100, W * 0.66)));   // sitio para LinkedIn y el panel de FLOW
  return { width, height: Math.round(H), left: Math.round(x + W - width), top: Math.round(y) };
}
let turno = Promise.resolve(), enCurso = 0;   // en fila: dos clics seguidos no abren dos ventanas
// El panel solo se puede abrir dentro del mismo clic: por eso se pide ANTES de cualquier espera, y en la ventana nueva desde la propia respuesta de Chrome.
function abrirLado(datos, send, desde) {
  const d = datos || {}, url = String(d.url || '');
  if (!esWeb(url)) { send({ ok: false, error: 'sitio_no_permitido' }); return; }
  const li = esLinkedIn(url);
  const tipo = TIPOS.has(d.tipo) ? d.tipo : !li ? 'web' : /linkedin\.com\/sales\//i.test(url) ? 'nav' : 'linkedin';
  const panel = windowId => chrome.sidePanel.open({ windowId }).then(() => true, () => false);
  const libre = !enCurso, pedida = Number(d.win) || 0;
  const antes = li && libre && pedida && pedida !== desde ? panel(pedida) : null;
  let pos = d.pos || null;
  const terminar = async (id, tabId, abierto, nueva) => {
    if (li && !abierto) await chrome.storage.local.set({ invitarPanel: { t: Date.now() } });   // LinkedIn mostrará «pulsa aquí» junto al botón de FLOW
    const v = (await leerVentana()) || {};
    const tabs = nueva || v.id !== id ? {} : { ...(v.tabs || {}) };
    if (tabId) tabs[tipo] = tabId;
    await chrome.storage.local.set({ liVentana: { ...v, id, tabs } });
    send({ ok: true, win: id, panel: !!abierto, nueva });
  };
  const crear = () => new Promise((listo, falla) => {
    const base = { url, type: 'normal', focused: true };
    const hecha = w => { (li ? panel(w.id) : Promise.resolve(false)).then(ok => terminar(w.id, w.tabs && w.tabs[0] && w.tabs[0].id, ok, true)).then(listo, falla); };
    chrome.windows.create({ ...base, ...medidas(d.pantalla, pos) }, w => {
      if (!chrome.runtime.lastError && w) return hecha(w);
      // posición guardada fuera de la pantalla actual (cambiaste de monitor): se abre con la medida normal
      chrome.windows.create(base, w2 => { if (chrome.runtime.lastError || !w2) return falla(new Error('no_pude_abrir')); hecha(w2); });
    });
  });
  const usar = async id => {
    let win, tabs;
    try { win = await chrome.windows.get(id); if (win.type !== 'normal') return false; tabs = await chrome.tabs.query({ windowId: id }); } catch (_) { return false; }
    if (!tabs.length) return false;
    const v = await leerVentana(), mias = (v && v.id === id && v.tabs) || {};
    const deOtro = new Set(Object.keys(mias).filter(k => k !== tipo).map(k => mias[k]));
    // La pestaña de este tipo; en LinkedIn, si aún no tiene, vale una de LinkedIn que no sea de otro tipo; y si no, una pestaña nueva
    const libreLi = x => !deOtro.has(x.id) && esLinkedIn(x.url || x.pendingUrl);
    let tab = tabs.find(x => x.id === mias[tipo]) || (li ? tabs.find(x => x.active && libreLi(x)) || tabs.find(libreLi) : null);
    if (tab) await chrome.tabs.update(tab.id, { url, active: true }); else tab = await chrome.tabs.create({ windowId: id, url, active: true });
    await chrome.windows.update(id, win.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true });
    await terminar(id, tab.id, antes ? await antes : li ? await panel(id) : false, false);
    return true;
  };
  const paso = async () => {
    let id = pedida;
    // LinkedIn con la fila libre no puede esperar (se perdería el clic): usa la ventana que le pasa la página. El resto lee la guardada.
    if (!(li && libre)) { const v = await ventanaDeTrabajo(); id = v.win; pos = pos || v.pos; }
    if (id === desde) id = 0;   // nunca encima de la propia ventana de Nova
    if (id && await usar(id)) return;
    await crear();
  };
  enCurso++;
  turno = (libre ? paso() : turno.then(paso)).catch(() => send({ ok: false, error: 'no_pude_abrir' })).finally(() => { enCurso--; });
}
chrome.windows.onBoundsChanged && chrome.windows.onBoundsChanged.addListener(async w => {
  const v = await leerVentana();
  if (!v || v.id !== w.id || w.state !== 'normal') return;
  await chrome.storage.local.set({ liVentana: { ...v, pos: { width: w.width, height: w.height, left: w.left, top: w.top } } });
});

chrome.runtime.onMessage.addListener((m, _s, send) => {
  if (!m) return false;
  if (m.cmd === 'li_ventana' || m.cmd === 'abrir_linkedin' || m.cmd === 'abrir_lado') {
    if (!/^https:\/\/app\.novacentrax\.com\//i.test((_s && _s.url) || '')) { send({ ok: false, error: 'origen' }); return false; }
    if (m.cmd === 'li_ventana') { ventanaDeTrabajo().then(send).catch(() => send({ win: 0, pos: null })); return true; }
    if (m.cmd === 'abrir_linkedin' && !esLinkedIn(m.datos && m.datos.url)) { send({ ok: false, error: 'sitio_no_permitido' }); return false; }
    abrirLado(m.datos, send, (_s && _s.tab && _s.tab.windowId) || 0); return true;
  }
  // Muñeco flotante: Chrome solo deja abrir el panel dentro del mismo clic, así que va primero y sin esperas
  if (m.cmd === 'abrirPanel') {
    const windowId = _s.tab && _s.tab.windowId;
    chrome.sidePanel.open({ windowId }).then(() => { chrome.runtime.sendMessage({ cmd: 'flow_lanzador', windowId }).catch(() => {}); send({ ok: true }); }).catch(e => send({ ok: false, error: String(e && e.message || e) }));
    return true;
  }
  if (m.cmd === 'tick') { tick(true).then(() => send({ ok: true })); return true; }
  if (m.cmd === 'config') { cfg().then(send); return true; }
  if (m.cmd === 'sales_aqui') {   // estás en la bandeja de Sales Navigator: se lee como mucho cada 5 minutos
    (async () => { const { token, paused } = await get(); const { ultimoSales } = await chrome.storage.local.get({ ultimoSales: 0 }); if (token && !paused && _s.tab && Date.now() - ultimoSales > 5 * 60000) await salesSync(_s.tab.id); })().finally(() => send({ ok: true }));
    return true;
  }
  if (m.cmd === 'dormir') { setTimeout(() => send({ ok: true }), Math.min(Math.max(+m.ms || 0, 0), 60000)); return true; }
  if (m.cmd === 'puente') { puente(m.orden, m.datos || {}).then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'nova_google') { get().then(({ apiBase }) => chrome.tabs.create({ url: apiBase + '/api/auth/google' })).then(() => send({ ok: true })).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'nova_forgot') { novaFetch('/auth/forgot', { method: 'POST', body: JSON.stringify({ email: String((m.datos || {}).email || '').trim() }) }).then(r => send(r.status === 200 ? { ok: true } : { error: (r.data && r.data.error) || 'No se pudo enviar el enlace' })).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'nova_logout') { novaFetch('/auth/logout').then(() => send({ ok: true })).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'nova_login') { novaLogin(m.datos || {}).then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'enviado') { (async () => { const { token, paused, identidad } = await get(); if (!token || paused || !identidad || !identidad.slug) return; await api('/ext/enviado', { li_slug: identidad.slug, ...(m.datos || {}) }); })().catch(() => {}).finally(() => send({ ok: true })); return true; }
  if (m.cmd === 'perfil_abierto') { (async () => { if (_s.tab) await perfilAbierto(_s.tab.id, m.datos || {}); })().finally(() => send({ ok: true })); return true; }
  if (m.cmd === 'pausa_cuenta') { pausaCuenta().then(send).catch(() => send(null)); return true; }
  if (m.cmd === 'par_estado') { parEstado().then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'par_vincular') { parVincular(m.datos || {}).then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'activar') { activar(!!m.datos).then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'probar') { probar().then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'cola') { api('/ext/cola', {}).then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'comentario') { api('/ext/comentario', { id: m.id, post: m.post }).then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  if (m.cmd === 'alerta') { alertar(m.tipo, m.url).then(() => send({ ok: true })); return true; }
  // Panel «Prospecto»: leer el perfil abierto en la pestaña y hablar con Nova sobre ese prospecto
  if (m.cmd === 'perfil_leer') {
    (async () => {
      const t = await pestanaDe(_s, m.datos);
      if (!t) return send({ hayPerfil: false });
      const dir = deLaDireccion(t.url);   // quién es según la dirección: sirve aunque la página todavía no haya pintado el nombre
      chrome.tabs.sendMessage(t.id, { cmd: 'perfil' }, r => {
        if (!chrome.runtime.lastError && r) return send({ ...r, ...dir });
        if (t.status === 'complete' && (dir.urlSlug || dir.urlSales)) reponer(t.id);   // la pestaña se quedó sin la parte de FLOW que lee la página
        send({ hayPerfil: false, sinPagina: true, cargando: t.status === 'loading', ...dir });   // la página aún está cargando: el panel conserva lo que tenía
      });
    })().catch(() => send({ hayPerfil: false }));
    return true;
  }
  // Comentar: leer las publicaciones de la pestaña (solo lo que ya está en pantalla) y abrir «Actividad» de la persona cuando ella lo pide
  if (m.cmd === 'publicaciones_leer' || m.cmd === 'publicaciones_abrir') {
    (async () => {
      const t = await pestanaDe(_s, m.datos), id = t && t.id;
      if (!id) return send({ actividad: false });
      if (m.cmd === 'publicaciones_abrir') { const s = String((m.datos || {}).slug || ''); if (!s) return send({ ok: false }); await chrome.tabs.update(id, { url: 'https://www.linkedin.com/in/' + encodeURIComponent(s) + '/recent-activity/' + ((m.datos || {}).tipo === 'comentarios' ? 'comments' : 'all') + '/' }); return send({ ok: true }); }
      chrome.tabs.sendMessage(id, { cmd: 'publicaciones' }, r => send(chrome.runtime.lastError || !r ? { actividad: false, sinPagina: true } : r));
    })().catch(() => send({ actividad: false }));
    return true;
  }
  if (m.cmd === 'publicacion_enfocar') {
    (async () => {
      const t = await pestanaDe(_s, m.datos);
      if (!t) return send({ ok: false, motivo: 'sin_pestana' });
      chrome.tabs.sendMessage(t.id, { cmd: 'enfocar', datos: m.datos }, r => send(chrome.runtime.lastError || !r ? { ok: false, motivo: 'sin_pagina' } : r));
    })().catch(() => send({ ok: false }));
    return true;
  }
  const RUTAS = { prospecto_vincular: '/ext/prospecto/vincular', instruccion: '/ext/instruccion', comentario_log: '/ext/comentario/log', prospecto: '/ext/prospecto', prospecto_guardar: '/ext/prospecto/guardar', prospecto_campana: '/ext/prospecto/campana', prospecto_datos: '/ext/prospecto/datos', prefs: '/ext/prefs' };
  if (RUTAS[m.cmd]) { api(RUTAS[m.cmd], m.datos || {}).then(send).catch(e => send({ error: String(e && e.message || e) })); return true; }
  return false;
});

function deLaDireccion(url) {
  let u; try { u = new URL(String(url || '')); } catch (_) { return {}; }
  if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return {};
  const s = u.pathname.match(/^\/sales\/(?:lead|people)\/([A-Za-z0-9_-]{20,})/); if (s) return { urlSales: s[1] };
  const m = u.pathname.match(/^\/in\/([^/]+)/); if (!m) return {};
  let slug = m[1]; try { slug = decodeURIComponent(slug); } catch (_) {}
  const act = u.pathname.match(/^\/in\/[^/]+\/recent-activity\/?([a-z]*)/i);
  return { urlSlug: slug.toLowerCase(), urlActividad: act ? (act[1] || 'all') : '' };
}
const _repuesto = new Map();
function reponer(tabId) {
  if (Date.now() - (_repuesto.get(tabId) || 0) < 30000) return; _repuesto.set(tabId, Date.now());
  chrome.scripting.executeScript({ target: { tabId }, files: ['content.js', 'launcher.js'] }).catch(() => {});
}

// La pestaña que se está mirando: la activa de la ventana donde está el panel
async function pestanaDe(remitente, datos) {
  if (remitente && remitente.tab) return remitente.tab;
  const w = datos && datos.windowId;
  const [t] = await chrome.tabs.query(w ? { active: true, windowId: w } : { active: true, lastFocusedWindow: true });
  return t || null;
}

async function api(path, body) {
  const { apiBase, token } = await get();
  const r = await fetch(apiBase + '/api/li' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body || {}) });
  let d = {}; try { d = await r.json(); } catch (_) {}
  if (!r.ok) { const e = new Error(d.error || ('HTTP ' + r.status)); e.status = r.status; e.path = path; throw e; }
  return d;
}
// El resultado de una acción YA ejecutada no se puede perder (si no, Nova la daría por fallida y pausaría la secuencia): se reintenta
// con espera creciente y, si sigue sin haber red, queda guardado para enviarlo en el siguiente ciclo.
async function enviarResultado(id, res) {
  for (const espera of [0, 2000, 6000, 15000, 30000]) {
    if (espera) await sleep(espera);
    try { await api('/ext/result', { id, ...res }); await chrome.storage.local.remove('resultadoPendiente'); return true; } catch (e) { if (e.status && e.status < 500) { await logErr('error', 'resultado_rechazado', `Nova rechazó el resultado de la acción ${id}: ${e.message}`, { id, codigo: res.codigo }); return false; } }
  }
  await chrome.storage.local.set({ resultadoPendiente: { id, res, t: Date.now() } });
  await logErr('aviso', 'resultado_pendiente', `No pude avisar a Nova del resultado de la acción ${id}; lo reintento en el próximo ciclo`, { id, codigo: res.codigo });
  return false;
}

// Un solo interruptor: activa la extensión Y la cuenta en Nova (salvo pausas por restricción, que Nova no levanta sola)
async function pausaCuenta() {
  const { token } = await get();
  if (!token) return null;
  try { return await api('/ext/pausa', {}); } catch (_) { return null; }
}
async function activar(on) {
  if (!on) { await chrome.storage.local.set({ paused: true }); await setEstado({ msg: 'Pausada por ti. No se ejecuta nada.', nivel: 'warn', motivo: 'pausa_local' }); return { ok: true }; }
  await chrome.storage.local.set({ paused: false });
  let r = {}; try { r = await api('/ext/activar', {}); } catch (e) { r = { ok: false, error: e.message }; }
  if (r && r.ok === false && !r.error) await setEstado({ msg: 'Nova mantiene esta cuenta en pausa: ' + (r.motivo || 'restricción'), nivel: 'err', motivo: 'cuenta_restringida' });
  tick(true);
  return { ok: true, nova: r };
}

// Solo para pruebas o tras un fallo: salta la espera sorteada y deja que la siguiente acción salga ya
async function probar() {
  try { await api('/ext/activar', { prueba: true }); } catch (e) { await logErr('aviso', 'probar', 'No pude saltar la espera: ' + e.message); }
  await tick(true); return { ok: true };
}

async function sesionIniciada() {
  try { return !!(await chrome.cookies.get({ url: 'https://www.linkedin.com', name: 'li_at' })); } catch (_) { return false; }
}

// ── Identidad: ¿qué cuenta de LinkedIn hay abierta en este Chrome? ──
// «/in/me/» solo se resuelve DENTRO de la página (no con fetch): se abre una pestaña en segundo plano y se lee a dónde llega. Se cachea 6 h.
let _idP = null;
function leerIdentidadUnica() { if (!_idP) _idP = leerIdentidad().finally(() => { _idP = null; }); return _idP; }
async function leerIdentidad() {
  const { identidad } = await get();
  if (identidad && identidad.slug && Date.now() - identidad.t < (identidad.ttl || 6 * 3600 * 1000)) return identidad.slug;
  let tab;
  try {
    tab = await chrome.tabs.create({ url: 'https://www.linkedin.com/in/me/', active: false });
    for (let i = 0; i < 20; i++) {
      await sleep(600);
      const t = await chrome.tabs.get(tab.id);
      const m = String(t.url || '').match(/linkedin\.com\/in\/([^\/?#]+)/i);
      if (m && m[1].toLowerCase() !== 'me') { const slug = decodeURIComponent(m[1]).toLowerCase(); await chrome.storage.local.set({ identidad: { slug, t: Date.now(), ttl: (5 + Math.random() * 4) * 3600e3 } }); return slug; }   // se vuelve a leer cada 5–9 h (no a una hora fija)
    }
  } catch (_) {} finally { if (tab) chrome.tabs.remove(tab.id).catch(() => {}); }
  return (identidad && identidad.slug) || '';
}

// ── Alertas: bloqueo o sesión cerrada, en cualquier pestaña de LinkedIn ──
const avisadas = new Map();
async function alertar(tipo, url) {
  const { token } = await get();
  if (!token) return;
  const clave = tipo + '|' + String(url || '').split('?')[0];
  if (avisadas.get(clave) && Date.now() - avisadas.get(clave) < 10 * 60 * 1000) return;
  avisadas.set(clave, Date.now());
  // 0.17.10: la misma página de aviso (dirección completa) ya vista en los últimos 7 días es una pestaña vieja que se recargó
  // (p. ej. al despertar el equipo): no es un aviso nuevo y no vuelve a pausar. Se guarda en disco porque el service worker se duerme.
  if (tipo !== 'sesion_cerrada' && /^https?:/.test(String(url || ''))) {
    const { avisosVistos } = await chrome.storage.local.get({ avisosVistos: {} });
    const k = tipo + '|' + String(url).slice(0, 200), ahora = Date.now();
    for (const x of Object.keys(avisosVistos)) if (ahora - avisosVistos[x] > 7 * 86400e3) delete avisosVistos[x];
    if (avisosVistos[k]) return;
    avisosVistos[k] = ahora;
    await chrome.storage.local.set({ avisosVistos });
  }
  await chrome.storage.local.set({ paused: true });   // la propia extensión se detiene hasta que la reactives a mano
  await setEstado({ msg: `LinkedIn mostró «${tipo}». Extensión en pausa: entra a LinkedIn, revisa el aviso y reactívala.`, nivel: 'err' });
  await logErr('error', 'alerta_linkedin', `LinkedIn mostró «${tipo}»: la extensión se pausó sola`, { tipo, url: String(url || '').slice(0, 160) });
  try { await api('/ext/alert', { tipo, url: String(url || '').slice(0, 300), ua: navigator.userAgent }); } catch (_) {}
}
chrome.tabs.onUpdated.addListener(async (_id, info, tab) => {
  const url = info.url || (info.status === 'complete' ? tab.url : '');
  if (!url || !/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(url)) return;
  const c = await cfg();
  for (const p of (c.deteccion && c.deteccion.urlPatterns) || []) if (url.includes(p.pattern)) { alertar(p.pageType, url); return; }
});
// LinkedIn cierra una sesión respondiendo con «li_at=delete me» (o Clear-Site-Data): se avisa para no seguir enviando a ciegas
try {
  chrome.webRequest.onHeadersReceived.addListener(det => {
    for (const h of det.responseHeaders || []) {
      const n = (h.name || '').toLowerCase(), v = String(h.value || '');
      if ((n === 'set-cookie' && /li_at=delete me/i.test(v)) || (n === 'clear-site-data' && /"cookies"|"\*"/.test(v))) { alertar('sesion_cerrada', det.url); return; }
    }
  }, { urls: ['*://*.linkedin.com/*'] }, ['responseHeaders', 'extraHeaders']);
} catch (_) {}

let fallosRed = 0;
const hm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
async function tick(manual) {
  const ahora = Date.now();
  try {
    const { ultimoLatido } = await chrome.storage.local.get({ ultimoLatido: 0 });
    if (ultimoLatido && ahora - ultimoLatido > 6 * 60000 && !manual) {
      const m = Math.round((ahora - ultimoLatido) / 60000);
      await logErr('aviso', 'equipo_inactivo', 'FLOW estuvo ~' + (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min') + ' sin poder trabajar (de ' + hm(ultimoLatido) + ' a ' + hm(ahora) + '): el equipo se durmió o Chrome estuvo cerrado/congelado.', { desde: ultimoLatido, hasta: ahora, min: m });
    }
    await chrome.storage.local.set({ ultimoLatido: ahora });
  } catch (_) {}
  lastTick = ahora;
  try { await tickInner(manual); } finally { armar(); ajustarDespierto(); }
}
// Mantener el equipo despierto SOLO mientras FLOW tiene que trabajar (en horario de envío, o ejecutando una acción). La pantalla sí puede apagarse. Se puede quitar en Ajustes.
async function ajustarDespierto() {
  try {
    const { token, paused, estado, mantenerDespierto } = await chrome.storage.local.get({ token: '', paused: true, estado: {}, mantenerDespierto: true });
    const v = estado && estado.resumen && estado.resumen.ventana;
    const trabajando = !!(v && (v.en_ventana || v.descanso)) || (estado && estado.nivel === 'work');
    if (token && !paused && mantenerDespierto !== false && trabajando) chrome.power.requestKeepAwake('system');
    else chrome.power.releaseKeepAwake();
  } catch (_) {}
}
chrome.storage.onChanged.addListener(c => { if (c.paused || c.token || c.mantenerDespierto || c.estado) ajustarDespierto(); });
async function tickInner(manual) {
  if (busy) return;
  const { token, paused } = await get();
  if (!token) return setEstado({ msg: 'Falta el token. Pégalo en este panel.', nivel: 'warn' });
  if (paused) return setEstado({ msg: 'Extensión en pausa. Actívala en este panel.', nivel: 'warn' });
  busy = true;
  try {
    const { resultadoPendiente: pend } = await chrome.storage.local.get({ resultadoPendiente: null });
    if (pend) { if (Date.now() - pend.t > 6 * 3600e3) await chrome.storage.local.remove('resultadoPendiente'); else await enviarResultado(pend.id, pend.res); }
    const sesion = await sesionIniciada();
    const slug = sesion ? await leerIdentidad() : '';
    const r = await api('/ext/next', { version: VERSION, sesion, li_slug: slug });
    fallosRed = 0;
    if (r.config && r.config.v !== undefined) await chrome.storage.local.set({ config: r.config });
    if (!sesion) { await logErr('aviso', 'sin_sesion_linkedin', 'No hay sesión de LinkedIn iniciada en este Chrome'); return setEstado({ msg: 'Inicia sesión en LinkedIn en este Chrome.', nivel: 'warn' }); }
    if (!r.accion && ['cuenta_distinta', 'sesion_cerrada'].includes(r.motivo)) await logErr('error', r.motivo, traducir(r.motivo), { slug });
    if (!r.accion) return setEstado({ msg: (() => { const t = traducir(r.motivo); return t.charAt(0).toUpperCase() + t.slice(1) + (r.espera_s ? ` · reintento en ${Math.ceil(r.espera_s / 60)} min` : ''); })(), nivel: r.motivo === 'cuenta_distinta' ? 'err' : 'ok', slug, motivo: r.motivo || '', resumen: r.resumen || null, ...(r.modo ? { modo: r.modo } : {}) });
    await setEstado({ msg: `Ejecutando: ${r.accion.tipo} → ${r.accion.slug}` + (r.modo === 'auto' ? '' : ' (asistido)'), nivel: 'work', accion: r.accion, slug, modo: r.modo || '' });
    // Si abrir la página o hablar con ella falla, igual se informa a Nova (si no, la acción quedaría «en curso» y se daría por fallida a los 10 min)
    let res; try { res = await ejecutar(r.accion, r.modo); } catch (e) { res = { codigo: 'fallo', error: /tard/i.test(e.message) ? 'pagina_lenta' : 'excepcion_extension', detalle: String(e && e.message || e).slice(0, 200) }; }
    if (res.codigo !== 'ok') await logErr(res.codigo === 'omitida' || res.error === 'equipo_suspendido' ? 'aviso' : 'error', 'accion_' + (res.error || res.codigo), `${r.accion.tipo} → ${r.accion.slug}: ${res.codigo}${res.error ? ' (' + res.error + ')' : ''}${res.detalle ? ' — ' + String(res.detalle).slice(0, 150) : ''}`, { tipo: r.accion.tipo, slug: r.accion.slug, codigo: res.codigo, error: res.error, detalle: res.detalle, diag: res.diag || null });
    await enviarResultado(r.accion.id, res);
    if (r.accion.tipo === 'check_connections' && res.codigo === 'ok') await avanzaConexiones();
    if (res.codigo === 'restringida') await chrome.storage.local.set({ paused: true });
    await setEstado({ msg: `Resultado ${r.accion.tipo}: ${res.codigo}${res.error ? ' (' + res.error + ')' : ''}`, nivel: res.codigo === 'ok' ? 'ok' : 'warn', accion: null });
  } catch (e) {
    // Un 5xx o un corte de red es del lado de Nova/internet, no de LinkedIn: se reintenta solo y solo se muestra en rojo si se repite
    const red = (e.status && e.status >= 500) || /Failed to fetch|NetworkError|Load failed/i.test(String(e.message));
    if (red) {
      fallosRed++;
      const grave = fallosRed >= 5;
      await logErr(grave ? 'error' : 'aviso', 'red', `Nova no respondió (${e.message})${e.path ? ' en ' + e.path : ''} · intento ${fallosRed}`, { status: e.status || 0, path: e.path || '' });
      await setEstado({ msg: grave ? `Nova no responde desde hace ${fallosRed} intentos (${e.message}). Sigo reintentando.` : `Nova no respondió (${e.message}). Reintento automático…`, nivel: grave ? 'err' : 'warn', resumen: null });
    } else {
      await logErr('error', 'ciclo', e.message, { path: e.path || '', status: e.status || 0 });
      await setEstado({ msg: 'Error: ' + e.message, nivel: 'err' });
    }
  } finally { busy = false; }
}

function traducir(m) {
  return ({ cola_vacia: 'cola vacía', fuera_de_horario: 'fuera de horario', dia_no_laborable: 'día sin envíos', espera_entre_acciones: 'espera entre acciones', tope_total_dia: 'tope diario', tope_invite_dia: 'tope de invitaciones', tope_invitaciones_semana: 'tope semanal', tope_message_dia: 'tope de mensajes', tope_visit_dia: 'tope de visitas', tope_inmail_dia: 'tope de InMail', tope_notas_mes_cuenta_gratis: 'tope de notas', cuenta_pausada: 'cuenta en pausa', cuenta_restringida: 'cuenta restringida', cuenta_desconectada: 'cuenta desconectada', cuenta_distinta: 'OTRA CUENTA en este Chrome: revisa el token', pausa_hasta: 'pausa activa', pausa_descanso: 'descanso', accion_en_curso: 'acción en curso' })[m] || (m || '');
}

// Puesta al día: datos de quienes aceptaron, de una persona en una (cada 30-45 s) y solo con LinkedIn ya abierto. El tope diario lo pone Nova.
const programarFicha = min => chrome.alarms.create('fichas', { delayInMinutes: min || 0.5 + Math.random() * 0.25 });
async function siguienteFicha() {
  let espera = 30;   // sin nada pendiente (o sin permiso) se vuelve a preguntar más tarde
  try {
    const { token, paused, identidad } = await get();
    const [tab] = token && !paused ? await chrome.tabs.query({ url: 'https://www.linkedin.com/*' }) : [];
    if (!tab) { espera = 2; return; }
    const li_slug = identidad && identidad.slug;
    const n = await api('/ext/sales', { li_slug, siguiente: true });
    if (!n.pedir || !n.pedir.length) return;
    const f = await chrome.tabs.sendMessage(tab.id, { cmd: 'sales_fichas', pedir: n.pedir, rapido: true });
    if (f && f.contactos && f.contactos.length) await api('/ext/sales', { li_slug, contactos: f.contactos });
    espera = 0;
  } catch (e) { await logErr('aviso', 'sales', 'No pude traer la siguiente ficha: ' + String(e && e.message || e).slice(0, 150)); }
  finally { programarFicha(espera); }
}
chrome.alarms.onAlarm.addListener(al => { if (al.name === 'fichas') siguienteFicha(); });
chrome.alarms.get('fichas').then(al => { if (!al) programarFicha(); });

// Perfil que la persona tiene abierto: Nova marca si ya aceptó y, si faltan datos, se piden en el momento
async function perfilAbierto(tabId, datos) {
  try {
    const { token, paused, identidad } = await get();
    if (!token || paused) return;
    const li_slug = identidad && identidad.slug;
    const n = await api('/ext/sales', { li_slug, perfil: datos });
    if (!n.pedir || !n.pedir.length) return;
    const f = await chrome.tabs.sendMessage(tabId, { cmd: 'sales_fichas', pedir: n.pedir, rapido: true });
    if (f && f.contactos && f.contactos.length) await api('/ext/sales', { li_slug, contactos: f.contactos });
  } catch (e) { await logErr('aviso', 'sales', 'No pude leer el perfil abierto: ' + String(e && e.message || e).slice(0, 150)); }
}

// Sales Navigator: lee sus conversaciones en la pestaña indicada, las manda a Nova y le trae los datos de contacto que Nova pida
let salesEnCurso = false;
async function salesSync(tabId) {
  if (salesEnCurso) return;
  salesEnCurso = true;
  try {
    const { ultimoSalesOk } = await chrome.storage.local.get({ ultimoSalesOk: 0 });
    const desde = ultimoSalesOk ? ultimoSalesOk - 3600e3 : Date.now() - 3 * 86400e3;   // hasta dónde bajar en la bandeja
    await chrome.storage.local.set({ ultimoSales: Date.now() });
    const { identidad } = await get();
    const permiso = await api('/ext/sales', { li_slug: identidad && identidad.slug, preguntar: true });
    if (!permiso.ok) return;   // cuenta en pausa o restringida en Nova: no se toca LinkedIn
    const r = await chrome.tabs.sendMessage(tabId, { cmd: 'sales_leer', desde });
    if (!r || !r.hilos) return;   // sin Sales Navigator en esta cuenta, o LinkedIn pide esperar
    const n = await api('/ext/sales', { li_slug: r.slug, hilos: r.hilos });
    if (r.completo) await chrome.storage.local.set({ ultimoSalesOk: Date.now() });
    const pedir = (n.pedir || []).map(p => ({ contact_id: p.contact_id, perfil: p.perfil || r.perfiles[p.miembro] }));
    if (!pedir.length) return;
    const f = await chrome.tabs.sendMessage(tabId, { cmd: 'sales_fichas', pedir });
    if (f && f.contactos && f.contactos.length) await api('/ext/sales', { li_slug: r.slug, contactos: f.contactos });
  } catch (e) { await logErr('aviso', 'sales', 'No pude leer Sales Navigator: ' + String(e && e.message || e).slice(0, 150)); }
  finally { salesEnCurso = false; }
}

// Abre el perfil (en primer plano si es asistido y es una acción real) y le pide al content script que la haga.
const LIMITE_MS = { visit: 120000, check_connections: 180000, check_inbox: 180000, check_notifications: 180000, invite: 180000, follow: 150000, react: 150000 };
async function ejecutar(a, modo) {
  const asistido = !String(a.tipo).startsWith('check_') && modo !== 'auto';
  const limite = asistido ? 300000 : (LIMITE_MS[a.tipo] || 240000);   // asistido: la persona puede tardar; en automático una visita no pasa de ~1 min
  const t0 = Date.now(), est = { tabId: null, winId: null, asistido };
  let timer;
  const vencido = new Promise(res => { timer = setTimeout(async () => res(await diagnosticoTimeout(a, est, t0, limite)), limite); });
  try { return await Promise.race([ejecutarInner(a, modo, est), vencido]); } finally { clearTimeout(timer); }
}
// Cuando una acción no responde: deja escrito POR QUÉ (equipo inactivo/bloqueado, pestaña congelada o descartada, ventana minimizada, pasos que llegó a hacer, batería)
async function diagnosticoTimeout(a, est, t0, limite) {
  const d = { transcurrido_s: Math.round((Date.now() - t0) / 1000), limite_s: Math.round(limite / 1000) };
  try { d.equipo = await new Promise(r => chrome.idle.queryState(60, r)); } catch (_) {}
  try {
    if (est.tabId) {
      const t = await chrome.tabs.get(est.tabId);
      d.pestana = { estado: t.status, activa: t.active, descartada: !!t.discarded };
      try { const w = await chrome.windows.get(t.windowId); d.ventana = { estado: w.state, enfocada: w.focused }; } catch (_) {}
      d.contenido = await Promise.race([new Promise(r => chrome.tabs.sendMessage(est.tabId, { cmd: 'diagnostico' }, x => r(chrome.runtime.lastError ? { sin_respuesta: String(chrome.runtime.lastError.message).slice(0, 60) } : x))), sleep(4000).then(() => ({ colgada: true }))]);
      if (!est.asistido) setTimeout(() => cerrarAccion(est.tabId, est.winId), 500);
    } else d.pestana = 'no_llego_a_abrirse';
  } catch (e) { d.diag_error = String(e && e.message || e).slice(0, 80); }
  const exceso = d.transcurrido_s * 1000 - limite;
  const dormido = exceso > 90000;   // el aviso llegó con mucho retraso: el equipo estuvo suspendido
  return { codigo: 'fallo', error: dormido ? 'equipo_suspendido' : 'tiempo_agotado', detalle: (dormido ? 'El equipo estuvo suspendido o Chrome congelado (el aviso llegó ' + Math.round(exceso / 60000) + ' min tarde). ' : 'La acción tardó más de ' + Math.round(limite / 1000) + ' s sin responder. ') + 'Diag: ' + JSON.stringify(d).slice(0, 420), diag: d };
}
async function ejecutarInner(a, modo, est) {
  const esCheck = String(a.tipo).startsWith('check_');
  const asistido = !esCheck && modo !== 'auto';
  const url = a.url || (await cfg()).chequeos[a.tipo];
  // Con TODAS las ventanas de Chrome minimizadas, una pestaña nueva queda congelada y la acción no avanza (tiempo agotado): se usa una ventana propia, visible pero sin robar el foco
  let tab, winId = null;
  if (!asistido && await todasMinimizadas()) {
    try { const w = await chrome.windows.create({ url, type: 'normal', state: 'normal', focused: false, width: 1280, height: 820, left: 120, top: 60 }); winId = w.id; tab = (w.tabs && w.tabs[0]) || (await chrome.tabs.query({ windowId: w.id }))[0]; } catch (_) { tab = null; winId = null; }
  }
  if (!tab) tab = await chrome.tabs.create({ url, active: asistido });
  if (est) { est.tabId = tab.id; est.winId = winId; }
  try {
    await esperarCarga(tab.id, 45000);
    await sleep(2500 + Math.random() * 6500);   // un humano tarda en mirar la página (2,5–9 s, nunca igual)
    // En una pestaña en segundo plano Chrome frena los temporizadores de la página y una espera de 15 s puede alargarse hasta minutos:
    // la «lectura» de la visita se hace aquí (el service worker no se frena) y la página solo hace un desplazamiento rápido.
    if (a.tipo === 'visit' && !asistido) await sleep(6000 + Math.random() * 8000);
    let r;
    // InMail: el clic en «Mensaje» abre Sales Navigator en una pestaña nueva; hay que escuchar ANTES de pulsar
    let nuevaTab = null, quitarEscucha = () => {};
    if (a.tipo === 'inmail') {
      nuevaTab = new Promise(res => {
        const f = t => { if (t.openerTabId === tab.id || /\/sales\//.test(t.pendingUrl || t.url || '')) { chrome.tabs.onCreated.removeListener(f); res(t); } };
        chrome.tabs.onCreated.addListener(f);
        quitarEscucha = () => chrome.tabs.onCreated.removeListener(f);
        setTimeout(() => { quitarEscucha(); res(null); }, 25000);
      });
    }
    // Si la página no contesta (pestaña restaurada tras dormir el equipo, extensión recargada…), se vuelve a cargar FLOW en ella y se reintenta.
    for (let i = 0; i < 4; i++) {
      try { r = await chrome.tabs.sendMessage(tab.id, { cmd: 'ejecutar', accion: a, asistido, config: await cfg(), profundo: a.tipo === 'check_connections' ? await metaConexiones() : 0, desde: a.tipo === 'check_connections' ? await desdeConexiones() : '' }); break; }
      catch (e) { if (i < 2) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js', 'launcher.js'] }).catch(() => {}); await sleep(2500); }
    }
    if (a.tipo === 'inmail' && r && r.codigo === 'abierto') {
      const t2 = await nuevaTab; quitarEscucha();
      if (!t2) return { codigo: 'omitida', error: 'sin_inmail', detalle: 'LinkedIn no abrió el redactor de InMail (¿sin créditos o sin Premium?)' };
      try {
        await esperarCarga(t2.id, 45000); await sleep(2500 + Math.random() * 3500);
        let r2;
        for (let i = 0; i < 4; i++) { try { r2 = await chrome.tabs.sendMessage(t2.id, { cmd: 'ejecutar', accion: a, asistido, config: await cfg() }); break; } catch (e) { if (i < 2) await chrome.scripting.executeScript({ target: { tabId: t2.id }, files: ['content.js', 'launcher.js'] }).catch(() => {}); await sleep(2500); } }
        return r2 || { codigo: 'fallo', error: 'sin_content_script', detalle: 'La pestaña de Sales Navigator no respondió' };
      } finally { if (!asistido) setTimeout(() => chrome.tabs.remove(t2.id).catch(() => {}), 3000); }
    }
    quitarEscucha();
    // Con la bandeja ya abierta se mira también la de Sales Navigator (si tarda, no frena la lectura)
    if (a.tipo === 'check_inbox' && r && r.codigo === 'ok') await Promise.race([salesSync(tab.id), sleep(60000)]);
    return r || { codigo: 'fallo', error: 'sin_content_script', detalle: 'La página no respondió' };
  } finally {
    if (!asistido) setTimeout(() => cerrarAccion(tab.id, winId), 3000);
  }
}
async function todasMinimizadas() {
  try { const ws = await chrome.windows.getAll({ windowTypes: ['normal'] }); return ws.length > 0 && ws.every(w => w.state === 'minimized'); } catch (_) { return false; }
}
function cerrarAccion(tabId, winId) { if (winId) chrome.windows.remove(winId).catch(() => chrome.tabs.remove(tabId).catch(() => {})); else chrome.tabs.remove(tabId).catch(() => {}); }
function esperarCarga(tabId, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { chrome.tabs.onUpdated.removeListener(f); rej(new Error('La página tardó demasiado en cargar')); }, ms);
    const f = (id, info) => { if (id === tabId && info.status === 'complete') { clearTimeout(t); chrome.tabs.onUpdated.removeListener(f); res(); } };
    chrome.tabs.onUpdated.addListener(f);
  });
}


// ── Órdenes que llegan desde la página de Nova (vincular sin copiar tokens) ──
async function puente(orden, datos) {
  const { token, paused, estado } = await get();
  if (orden === 'hello') {
    const sesion = await sesionIniciada();
    const { identidad } = await get();
    const slug = sesion && identidad && identidad.slug ? identidad.slug : '';
    if (sesion && !slug) leerIdentidadUnica().catch(() => {});   // se lee en segundo plano: el próximo «hello» ya la trae (la respuesta tiene que ser inmediata)
    return { instalada: true, version: VERSION, sesion_linkedin: sesion, li_slug: slug, vinculada: !!token, pausada: paused };
  }
  if (orden === 'vincular') {
    if (!/^nvli_[a-f0-9]+$/i.test(String(datos.token || ''))) return { error: 'token_invalido' };
    await chrome.storage.local.set({ token: datos.token, paused: true, estado: {}, identidad: { slug: '', t: 0 } });
    return { ok: true };
  }
  if (orden === 'activar') {
    if (!token && !datos.token) return { error: 'sin_vincular' };
    if (datos.activa) await activar(true); else await chrome.storage.local.set({ paused: true });
    return { ok: true, pausada: !datos.activa };
  }
  if (orden === 'estado') return { vinculada: !!token, pausada: paused, estado };
  return { error: 'orden_desconocida' };
}


// ── Vinculación desde la propia extensión: se usa la sesión de Nova de este Chrome, sin copiar tokens ──
async function novaFetch(path, opts) {
  const { apiBase } = await get();
  const r = await fetch(apiBase + '/api' + path, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...(opts || {}) });
  let d = {}; try { d = await r.json(); } catch (_) {}
  return { status: r.status, data: d };
}
// Inicia sesión en Nova con correo y contraseña (la contraseña solo viaja a Nova, no se guarda en la extensión)
async function novaLogin(d) {
  const r = await novaFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email: String(d.email || '').trim(), password: String(d.password || '') }) });
  return r.status === 200 && r.data && r.data.ok ? { ok: true } : { error: (r.data && r.data.error) || ('No se pudo iniciar sesión (' + r.status + ')') };
}
async function parEstado() {
  const sesion = await sesionIniciada();
  const slug = sesion ? await leerIdentidadUnica() : '';
  let nova = null;
  try { nova = await novaFetch('/li/pair/accounts'); } catch (e) { return { nova: 'sin_conexion', sesion_linkedin: sesion, li_slug: slug }; }
  if (nova.status === 401) return { nova: 'sin_sesion', sesion_linkedin: sesion, li_slug: slug };
  if (nova.status !== 200) return { nova: 'error', detalle: (nova.data && nova.data.error) || ('HTTP ' + nova.status), sesion_linkedin: sesion, li_slug: slug };
  return { nova: 'ok', sesion_linkedin: sesion, li_slug: slug, cuentas: nova.data.cuentas || [], clientes: nova.data.clientes || [], usuario: nova.data.usuario || '', nombre: nova.data.nombre || '' };
}
async function parVincular(d) {
  const slug = (await sesionIniciada()) ? await leerIdentidadUnica() : '';
  const body = d.account_id ? { account_id: d.account_id, li_slug: slug, ...(Array.isArray(d.clientes) ? { clientes: d.clientes } : {}) } : { nueva: { nombre: d.nombre || 'Cuenta LinkedIn', outbound_client_id: d.cliente_id || null }, li_slug: slug, ...(Array.isArray(d.clientes) ? { clientes: d.clientes } : {}) };
  const r = await novaFetch('/li/pair', { method: 'POST', body: JSON.stringify(body) });
  if (r.status !== 200 || !r.data.token) return { error: (r.data && r.data.error) || ('HTTP ' + r.status) };
  await chrome.storage.local.set({ token: r.data.token, paused: true, conexPendiente: true, conexGrupo: 0, estado: { msg: 'Cuenta vinculada. Pulsa Activar cuando quieras empezar.', nivel: 'ok', t: Date.now(), slug }, identidad: { slug, t: Date.now() } });
  return { ok: true, cuenta: r.data.cuenta, slug };
}


// Los scripts de una extensión no entran en pestañas que ya estaban abiertas al instalarla o recargarla: se inyecta el puente en las pestañas de Nova abiertas
async function inyectarPuente() {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://app.novacentrax.com/*' });
    for (const t of tabs) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['puente.js'] }).catch(() => {});
  } catch (_) {}
}
// Igual en LinkedIn: tras instalar o recargar FLOW, las pestañas ya abiertas se quedaban sin respuesta hasta refrescarlas
async function inyectarLinkedIn() {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://*.linkedin.com/*' });
    for (const t of tabs) if (!t.discarded) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content.js', 'launcher.js'] }).catch(() => {});
  } catch (_) {}
}
chrome.runtime.onInstalled.addListener(inyectarLinkedIn);
chrome.runtime.onInstalled.addListener(inyectarPuente);
chrome.runtime.onStartup.addListener(inyectarPuente);
inyectarPuente();

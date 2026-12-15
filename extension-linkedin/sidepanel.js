const $ = id => document.getElementById(id);
// iconos de los avisos (estilo banner de Nova)
const _sv = p => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const AVICO = {
  ok: _sv('<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>'),
  warn: _sv('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
  err: _sv('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
  work: _sv('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
  info: _sv('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
};
const avico = n => '<span class="ico">' + (AVICO[n] || AVICO.info) + '</span>';
const APP = 'https://app.novacentrax.com/';
let accion = null;   // qué hace el botón «Abrir»

const msg = (cmd, datos) => new Promise(res => { try { chrome.runtime.sendMessage({ cmd, datos }, r => res(r || { error: 'sin_respuesta' })); } catch (e) { res({ error: String(e) }); } });

// Aviso de pausa de ESTA cuenta, con la fecha en que se puede reanudar
async function pintarPausa() {
  const p = await msg('pausa_cuenta'), el = $('pausa-av');
  const { paused } = await chrome.storage.local.get({ paused: true });   // con FLOW activado, se reanuda sola al cumplirse el plazo
  const fin = p && p.pausa_hasta && /^(restringida|pausada)$/.test(p.estado) && !/^Cuenta distinta/.test(p.motivo || '') ? new Date(p.pausa_hasta) : null;
  const fecha = d => d.toLocaleString('es', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const datos = p && p.datos_hasta && new Date(p.datos_hasta) > new Date() ? new Date(p.datos_hasta) : null;
  const notaDatos = datos ? '<b>Protección de cuenta activa</b><br>El enriquecimiento de correos y teléfonos se reanuda el ' + esc(fecha(datos)) + '.' : '';
  el.style.display = fin || datos ? '' : 'none';
  if (!fin) { el.className = 'msg'; if (datos) el.innerHTML = avico('ok') + '<div>' + notaDatos + (paused ? '' : '<br>Todo lo demás funciona con normalidad.') + '</div>'; return; }
  el.className = 'msg warn';
  const cuando = fecha(fin);
  const titulo = p.estado === 'restringida' ? 'Pausa preventiva de la cuenta' : 'Cuenta en pausa';
  el.innerHTML = avico('warn') + '<div><b>' + titulo + '</b><br>' + (fin > new Date()
    ? (paused ? 'Termina el ' + esc(cuando) + '.<br><b>No se activa sola:</b> ese día pulsa «Activar».' : '<b>Se activará sola</b> el ' + esc(cuando) + ', si Chrome está abierto.')
    : 'La pausa terminó el ' + esc(cuando) + '. ' + (paused ? 'Revisa LinkedIn y pulsa «Activar».' : 'Se reanuda en unos minutos.'))
    + (datos ? '<br>' + notaDatos : '') + '</div>';
}
async function pintarVinculada() {
  const { paused, estado } = await chrome.storage.local.get({ paused: true, estado: {} });
  const e = estado.msg ? estado : { msg: 'Listo.', nivel: 'ok' };
  const novaPausa = !paused && /^cuenta_(pausada|restringida)/.test(e.motivo || '');
  const on = !paused && !novaPausa;
  $('hero').className = 'hero' + (on ? ' on' : '');
  $('pill').textContent = on ? 'Activa' : (novaPausa ? 'Pausada en Nova' : 'En pausa');
  $('sub').textContent = on ? 'Trabajando dentro de tus topes' : (novaPausa ? 'En pausa en Nova' : 'Actívala para empezar');
  $('toggle').textContent = paused ? 'Activar' : 'Pausar';
  $('toggle').className = paused ? 'go' : 'pri';
  $('swon').checked = on;
  $('st').className = 'msg ' + (e.nivel || '');
  $('st').innerHTML = avico(e.nivel || 'ok') + '<div>' + esc(e.msg) + (e.t ? '<small>Revisado ' + new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</small>' : '') + '</div>';
  {
    // Muestra el nombre y el usuario de LinkedIn, no la URL completa
    const base = String(e.slug || '').replace(/-[a-z0-9]{6,12}$/i, '');
    const nombre = base.split('-').filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    $('acctname').textContent = e.slug ? (nombre || e.slug) : 'Leyendo cuenta…';
    $('acctslug').textContent = e.slug ? '@' + e.slug : 'Cuenta de LinkedIn en este Chrome';
  }
  pintarExtra(on ? e : { ...e, resumen: null });
  pintarPausa();
  const md = $('modo');
  if (e.modo === 'auto') { md.className = 'modo au'; md.innerHTML = '<b>Automático</b><span>Envía solo, con topes y horario.</span>'; }
  else if (e.modo) { md.className = 'modo as'; md.innerHTML = '<b>Asistido</b><span>Tú pulsas <u>«Enviar»</u>.</span>'; }
  else { md.className = 'modo nd'; md.innerHTML = '<b>Detectando…</b><span></span>'; }

}

const TIPO = { visit: 'Visitar perfil', invite: 'Enviar invitación', message: 'Enviar mensaje', inmail: 'Enviar InMail', react: 'Reaccionar', follow: 'Seguir perfil', comment: 'Comentar' };
function faltan(ts) { const m = Math.max(0, Math.round((new Date(ts) - Date.now()) / 60000)); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; }
const hh = n => String(n).padStart(2, '0') + ':00';
function pintarExtra(e) {
  const r = e.resumen, box = $('extra'); const enCola = r ? r.en_cola : 0; $('nlista').textContent = enCola; $('nlista').hidden = !enCola; if (!r) { box.innerHTML = ''; return; }
  const v = r.ventana || {}, pt = r.por_tipo || {}, prox = r.proximas || [];
  const hora = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const partes = [pt.visit && pt.visit + ' visitas', pt.invite && pt.invite + ' invitaciones', pt.message && pt.message + ' mensajes', pt.inmail && pt.inmail + ' InMail'].filter(Boolean).join(' · ');
  const hoy = prox.filter(p => p.hoy), luego = prox.filter(p => !p.hoy);
  const fila = p => '<div class="nx"><span class="tm">~' + hora(p.ts) + '</span><i class="tp ' + esc(p.tipo) + '">' + esc(TIPO[p.tipo] || p.tipo) + '</i><span class="nm">' + esc(p.quien) + '</span></div>';
  let h = '';
  let cuando, sub;
  if (v.en_ventana) { cuando = 'Trabajando'; sub = 'hasta las ' + esc(v.finTxt || hh(v.fin)); }
  else if (v.descanso) { cuando = 'Descanso'; sub = 'vuelve a las ' + esc(v.hora) + ' · ' + faltan(v.ts); }
  else if (v.ts) { cuando = esc(v.dia) + ' ' + hora(v.ts); sub = 'trabaja de ' + esc(v.hora) + ' a ' + esc(v.finTxt || hh(v.fin)) + ' · ' + esc(v.tz); }
  else { cuando = 'Sin horario'; sub = 'revisa los días en Nova'; }
  h += '<div class="sec">Resumen</div><div class="tiles"><div class="tile"><small>En cola</small><b>' + r.en_cola + '</b><span>' + (partes || 'vacía') + '</span></div><div class="tile"><small>Horario</small><b>' + cuando + '</b><span>' + sub + '</span></div></div>';
  if (e.modo !== 'auto') h += '<details class="card" style="margin-top:14px"><summary>Qué pasa en modo asistido</summary><div class="in-d">La extensión abre cada perfil en una pestaña de LinkedIn. <b>Las visitas se hacen solas.</b> En invitaciones y mensajes deja el texto escrito y <b>tú pulsas «Enviar»</b>; luego sigue con la siguiente. Mantén este Chrome abierto con LinkedIn iniciado.</div></details>';
  box.innerHTML = h;
}
// «Acciones restantes hoy» + lo hecho por tipo (los números reales de Nova, con los topes de HOY)
// Solo salen los tipos PROGRAMADOS PARA HOY (hechos hoy o en cola para hoy) como «hechas/tope»; los que hoy no se usan no aparecen.
const TIPOS_HOY = [['invite', 'invitaciones'], ['visit', 'visitas'], ['message', 'mensajes'], ['inmail', 'InMail'], ['react', 'reacciones'], ['follow', 'seguimientos'], ['comment', 'comentarios']];
function trozosHoy(h) {
  const x = h.por_tipo || {}, c = h.en_cola || {}, t = h.topes || {};
  const usados = TIPOS_HOY.filter(([k]) => (x[k] || 0) > 0 || (c[k] || 0) > 0);
  return usados.length ? usados.map(([k, l]) => l + ' ' + (x[k] || 0) + '/' + (t[k] || 0)) : ['sin acciones programadas para hoy'];
}
let _hoyT = 0;
async function pintarHoy(forzar) {
  const box = $('hoy'); if (!box) return;
  if (!forzar && Date.now() - _hoyT < 20000) return; _hoyT = Date.now();
  const p = await msg('prefs', {});
  if (!p || p.error || !p.hoy) { box.innerHTML = ''; return; }
  const h = p.hoy;
  const pct = h.tope ? Math.min(100, Math.round(100 * (h.hechas || 0) / h.tope)) : 0;
  const trozos = ['Hechas hoy: <b>' + (h.hechas || 0) + '</b>', ...trozosHoy(h)];
  box.innerHTML = '<div class="hoy"><small>Acciones restantes hoy</small><div class="n">' + (h.restantes != null ? h.restantes : '—') + '<span>' + (h.tope ? 'de ' + h.tope + ' de hoy' : '') + '</span></div><div class="bar"><i style="width:' + pct + '%"></i></div><div class="d">' + trozos.join(' · ') + '</div></div>';
}
let _proxT = 0;
async function pintarProx(forzar) {
  const box = $('prox'); if (!box) return;
  if (!forzar && Date.now() - _proxT < 15000) return;
  _proxT = Date.now();
  const r = await msg('cola');
  if (!r || r.error) { box.innerHTML = '<div class="sec">Próximas acciones de hoy</div><div class="vacio">No pude cargar la lista (' + esc((r && r.error) || 'sin respuesta') + ').</div>'; return; }
  const hora = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const hoy = r.cola.filter(p => p.hoy), ver = hoy.slice(0, 6);
  const fila = p => '<div class="nx' + (p.en_curso ? ' cur' : '') + '"><span class="tm">' + (p.en_curso ? 'ahora' : '~' + hora(p.ts)) + '</span><i class="tp ' + esc(p.tipo) + '">' + esc(TIPO[p.tipo] || p.tipo) + '</i><span class="nm">' + esc(p.quien) + '</span></div>';
  let h = '<div class="sec">Próximas acciones de hoy' + (hoy.length ? '<span class="ct">' + hoy.length + '</span>' : '') + '</div>';
  if (!r.total) h += '<div class="vacio">No hay nada programado para esta cuenta todavía.</div>';
  else h += '<div class="nxl">' + (ver.length ? ver.map(fila).join('') : '<div class="nx"><span class="nm" style="color:var(--mut)">Nada más por hoy (' + r.total + ' en cola).</span></div>') + '<button class="vermas" id="vermas">Ver toda la lista (' + r.total + (r.total >= 80 ? '+' : '') + ') →</button></div><p class="foot">Horas estimadas: cambian un poco cada vez a propósito.</p>';
  box.innerHTML = h;
  const vm = $('vermas'); if (vm) vm.onclick = () => mostrarPestana('lista');
}
setInterval(() => { pintar(); pintarHoy(true); if (pestana === 'lista') pintarLista(); }, 30000);

const paso = (ok, t) => `<div class="step${ok ? ' ok' : ''}"><i>${ok ? '✓' : '·'}</i><span>${t}</span></div>`;

// ── cabecera y atajos (estilo lemlist) ──
const NOVA_LM = APP + '?tab=lead-manager';
const abrirU = u => chrome.tabs.create({ url: u });
$('e-lista').onclick = () => mostrarPestana('lista');
$('e-err').onclick = () => mostrarPestana('errores');
async function bienvenida() {
  const r = await msg('par_estado');   const nombre = String((r && r.nombre) || '').trim().split(/\s+/)[0] || String(r && r.usuario || '').split(/[ @]/)[0];   // el mismo nombre que Nova usa contigo
  $('hola-t').textContent = 'Hola' + (nombre ? ', ' + nombre.charAt(0).toUpperCase() + nombre.slice(1) : '') + '. Bienvenido a Flow';
}
function mostrarLogin(on) { const l = $('login-wrap'); if (l) l.hidden = !on; }
window.addEventListener('message', ev => {
  if (!ev.data || !ev.data.flowLogin) return;
  mostrarLogin(false);
  if (ev.data.ok) { _gateOk = true; conectar(); }
});
let _gateOk = false, _clis = new Set(), _ctx = { cuentas: [], clientes: [], slug: '' };
async function conectar() {
  $('err').textContent = ''; $('elegir').hidden = true; $('gate').hidden = true; $('accion-extra').hidden = true;
  $('pasos').innerHTML = paso(false, 'Buscando tu sesión de Nova y de LinkedIn…');
  const r = await msg('par_estado');
  if (r.error) { $('pasos').innerHTML = paso(false, 'No pude comprobar la conexión'); $('err').textContent = r.error; $('accion-extra').hidden = false; accion = APP; $('abrir').textContent = 'Abrir Nova'; return; }
  const nova = r.nova === 'ok';
  mostrarLogin(r.nova === 'sin_sesion');
  if (!nova) {
    $('pasos').innerHTML = paso(false, r.nova === 'sin_sesion' ? 'Inicia sesión con tu cuenta de Nova' : 'No pude hablar con Nova');
    if (r.nova === 'error') $('err').textContent = r.detalle || '';
    accion = APP; $('abrir').textContent = 'Abrir Nova'; $('accion-extra').hidden = false;
    return;
  }
  // Siempre se pide confirmar con qué cuenta de Nova se entra (no se aprovecha la sesión en silencio)
  if (!_gateOk) { $('pasos').innerHTML = ''; $('gate-user').textContent = r.usuario || 'Tu cuenta de Nova'; $('gate').hidden = false; return; }
  if (!r.sesion_linkedin) {
    $('pasos').innerHTML = paso(true, 'Sesión de Nova (' + esc(r.usuario || '') + ')') + paso(false, 'Inicia sesión en LinkedIn en este Chrome');
    accion = 'https://www.linkedin.com/login'; $('abrir').textContent = 'Abrir LinkedIn'; $('accion-extra').hidden = false;
    return;
  }
  if (!r.li_slug) { $('pasos').innerHTML = paso(true, 'Sesión de Nova (' + esc(r.usuario || '') + ')') + paso(false, 'Leyendo tu cuenta de LinkedIn…'); setTimeout(conectar, 2500); return; }
  $('pasos').innerHTML = '';
  $('slug').textContent = 'linkedin.com/in/' + r.li_slug; $('elegir-user').textContent = r.usuario || '';
  _ctx = { cuentas: r.cuentas || [], clientes: r.clientes || [], slug: r.li_slug };
  const propia = _ctx.cuentas.find(c => c.li_slug && c.li_slug === r.li_slug);
  // si este LinkedIn ya estaba conectado, se proponen sus mismos clientes (puede tener varios)
  _clis = new Set(propia ? ((propia.clientes && propia.clientes.length) ? propia.clientes : [propia.outbound_client_id || 0]) : []);
  $('cbuscar').value = ''; pintarClientes(); $('elegir').hidden = false;
}
function pintarClientes() {
  const q = $('cbuscar').value.trim().toLowerCase();
  const cl = _ctx.clientes.filter(c => !q || c.nombre.toLowerCase().includes(q));
  const filaC = (id, nombre, sub) => '<div class="cli' + (_clis.has(id) ? ' on' : '') + '" data-id="' + id + '"><i>' + esc((nombre || '?')[0].toUpperCase()) + '</i><div><b>' + esc(nombre) + '</b><small>' + esc(sub) + '</small></div><span class="ck"></span></div>';
  const delCli = (a, id) => (a.clientes && a.clientes.length ? a.clientes : [a.outbound_client_id]).includes(id);
  $('clist').innerHTML = cl.map(c => {
    const ac = _ctx.cuentas.filter(a => delCli(a, c.id));
    return filaC(c.id, c.nombre, ac.length ? 'Cuenta de LinkedIn: ' + ac.map(a => a.li_slug ? '@' + a.li_slug : 'sin vincular').join(', ') : 'Aún sin cuenta de LinkedIn');
  }).join('') + (q ? '' : filaC(0, 'Sin cliente (solo pruebas)', 'No se liga a ningún cliente outbound')) || '<div class="vacio">No hay clientes que coincidan.</div>';
  const elegidos = [..._clis].filter(Boolean);
  const otras = elegidos.map(id => _ctx.cuentas.find(a => delCli(a, id) && a.li_slug && a.li_slug !== _ctx.slug)).filter(Boolean);
  const avisos = [];
  if (elegidos.length > 1) avisos.push('Este mismo LinkedIn trabajará para ' + elegidos.length + ' clientes: los topes diarios son de la cuenta y se reparten entre todos.');
  if (otras.length) avisos.push('Alguno de los clientes ya tiene otra cuenta de LinkedIn conectada (@' + otras[0].li_slug + '). Esta será una cuenta más.');
  $('caviso').textContent = avisos.join(' ');
  $('vincular').disabled = _clis.size === 0;
}
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let pestana = 'estado';
function mostrarPestana(p) {
  pestana = p;
  $('t-pro').className = p === 'prospecto' ? 'on' : ''; $('t-estado').className = p === 'estado' ? 'on' : ''; $('t-lista').className = p === 'lista' ? 'on' : ''; $('t-err').className = p === 'errores' ? 'on' : '';
  $('tab-prospecto').hidden = p !== 'prospecto'; $('tab-estado').hidden = p !== 'estado'; $('tab-lista').hidden = p !== 'lista'; $('tab-errores').hidden = p !== 'errores';
  if (p === 'prospecto') { _proSig = ''; pintarProspecto(); }
  if (p === 'errores') pintarErrores();
  if (p === 'lista') pintarLista();
}
async function pintarLista() {
  const r = await msg('cola');
  const box = $('lista-body');
  if (!r || r.error) { box.innerHTML = '<div class="vacio">No pude cargar la lista (' + esc((r && r.error) || 'sin respuesta') + '). Reintenta en un momento.</div>'; return; }
  const hora = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const fila = p => '<div class="nx' + (p.en_curso ? ' cur' : '') + '"><span class="tm">' + (p.en_curso ? 'ahora' : '~' + hora(p.ts)) + '</span><i class="tp ' + esc(p.tipo) + '">' + esc(TIPO[p.tipo] || p.tipo) + '</i><span class="nm">' + esc(p.quien) + '</span>' + (p.campana ? '<span class="cp" title="' + esc(p.campana) + '">' + esc(p.campana) + '</span>' : '') + '</div>';
  const hoy = r.cola.filter(p => p.hoy), luego = r.cola.filter(p => !p.hoy);
  const diaDe = ts => new Date(ts).toLocaleDateString([], { weekday: 'short', day: 'numeric' });
  const filaL = p => fila(p).replace('<span class="tm">~', '<span class="tm">' + esc(diaDe(p.ts)) + ' ~');
  const hechas = (r.hechas || []).map(p => '<div class="nx hecha"><span class="tm">' + hora(p.t) + '</span><i class="tp ' + esc(p.tipo) + '">' + esc(TIPO[p.tipo] || p.tipo) + '</i><span class="nm">' + esc(p.quien) + '</span><span class="' + (p.estado === 'done' ? 'ok' : 'ko') + '">' + (p.estado === 'done' ? '✓' : p.estado === 'skipped' ? '↷' : '✕') + '</span></div>').join('');
  $('lista-ct').textContent = r.total + (r.total >= 80 ? '+' : '') + ' en cola';
  let h = '';
  if (hoy.length) h += '<div class="nxl">' + '<div class="nx sep">Por hacer hoy</div>' + hoy.map(fila).join('') + '</div>';
  if (luego.length) h += '<div class="nxl" style="margin-top:12px"><div class="nx sep">Después</div>' + luego.map(filaL).join('') + '</div>';
  if (hechas) h += '<div class="nxl" style="margin-top:12px"><div class="nx sep">Hechas en las últimas 24 h</div>' + hechas + '</div>';
  box.innerHTML = h || '<div class="vacio">No hay nada programado para esta cuenta todavía.</div>';
}
const fechaE = t => new Date(t).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
async function pintarAlerta() {
  const box = $('alerta'); if (!box) return;
  const { errores, estado, alertaVista } = await chrome.storage.local.get({ errores: [], estado: {}, alertaVista: 0 });
  const e = errores.find(x => x.nivel === 'error' && Date.now() - x.t < 2 * 3600e3 && x.t > alertaVista);
  const bloqueo = !e && estado && estado.nivel === 'err' ? estado : null;
  if (!e && !bloqueo) { box.hidden = true; return; }
  const txt = e ? e.tipo.replace(/_/g, ' ') + ': ' + String(e.msg || '').slice(0, 110) : String(bloqueo.msg || '').slice(0, 130);
  box.innerHTML = avico('err') + '<span class="tx"><b>Hay un error</b>' + esc(txt) + '</span><button class="mas" id="alerta-mas">Ver más</button><button class="x" id="alerta-x" title="Ocultar">×</button>';
  box.hidden = false;
  $('alerta-mas').onclick = () => mostrarPestana('errores');
  $('alerta-x').onclick = async () => { await chrome.storage.local.set({ alertaVista: Date.now() }); box.hidden = true; };
}
async function pintarErrores() {
  pintarAlerta();
  const { errores } = await chrome.storage.local.get({ errores: [] });
  const dia = errores.filter(e => e.nivel === 'error' && Date.now() - e.t < 864e5).length;
  $('nerr').hidden = !dia; $('nerr').textContent = dia;
  if (pestana !== 'errores') return;
  const ICO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  $('errlista').innerHTML = errores.length ? errores.map((e, i) => '<div class="code ' + esc(e.nivel) + '"><button class="cpi" data-i="' + i + '" title="Copiar este error">' + ICO + '</button><span class="ch">[' + esc(fechaE(e.t)) + '] ' + esc(String(e.nivel).toUpperCase()) + ' ' + esc(e.tipo) + (e.n > 1 ? ' ×' + e.n : '') + '</span>' + esc(e.msg) + (e.ctx ? '\n' + esc(JSON.stringify(e.ctx)) : '') + '</div>').join('') : '<div class="code"><button class="cpi" data-i="-1" title="Copiar informe">' + ICO + '</button><span class="ch">// errores</span><span class="ok">✓ Sin errores registrados</span></div>';
}
async function informe() {
  const { errores, estado, identidad, paused } = await chrome.storage.local.get({ errores: [], estado: {}, identidad: {}, paused: true });
  const man = chrome.runtime.getManifest();
  const l = ['FLOW v' + man.version + ' — informe', 'Generado: ' + new Date().toLocaleString(), 'Cuenta de LinkedIn en este Chrome: ' + (identidad.slug ? 'linkedin.com/in/' + identidad.slug : '(sin leer)'), 'Extensión: ' + (paused ? 'en pausa' : 'activa'), 'Estado: ' + (estado.msg || '—'), '', 'Últimos errores y avisos (' + Math.min(errores.length, 25) + ' de ' + errores.length + '):'];
  errores.slice(0, 25).forEach(e => l.push('[' + fechaE(e.t) + '] ' + e.nivel.toUpperCase() + ' ' + e.tipo + (e.n > 1 ? ' ×' + e.n : '') + ' — ' + e.msg + (e.ctx ? ' ' + JSON.stringify(e.ctx) : '')));
  return l.join('\n');
}
$('t-estado').onclick = () => mostrarPestana('estado');
$('t-err').onclick = () => mostrarPestana('errores');
$('t-lista').onclick = () => mostrarPestana('lista');
$('copiar').onclick = async () => {
  const txt = await informe();
  try { await navigator.clipboard.writeText(txt); } catch (_) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  $('copiado').hidden = false; setTimeout(() => { $('copiado').hidden = true; }, 2500);
};
$('errlista').addEventListener('click', async ev => {
  const b = ev.target.closest('.cpi'); if (!b) return;
  const { errores, estado, identidad } = await chrome.storage.local.get({ errores: [], estado: {}, identidad: {} });
  const e = errores[Number(b.dataset.i)];
  const txt = !e ? await informe() : ['FLOW v' + chrome.runtime.getManifest().version + ' — error', 'Cuenta: ' + (identidad.slug ? 'linkedin.com/in/' + identidad.slug : '(sin leer)'), '[' + fechaE(e.t) + '] ' + e.nivel.toUpperCase() + ' ' + e.tipo + (e.n > 1 ? ' ×' + e.n : ''), e.msg, e.ctx ? JSON.stringify(e.ctx) : '', 'Estado: ' + (estado.msg || '—')].filter(Boolean).join('\n');
  try { await navigator.clipboard.writeText(txt); } catch (_) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  b.classList.add('hecho'); const h = b.innerHTML; b.textContent = '✓'; setTimeout(() => { b.innerHTML = h; b.classList.remove('hecho'); }, 1500);
});
$('limpiar').onclick = async () => { await chrome.storage.local.set({ errores: [] }); pintarErrores(); };

async function pintar() {
  const { token } = await chrome.storage.local.get({ token: '' });
  $('vinculada').hidden = !token; $('conectar').hidden = !!token; $('tabs').hidden = !token; document.body.classList.toggle('sinvin', !token);
  if (!token && pestana !== 'estado') mostrarPestana('estado');
  if (token) { pintarVinculada(); pintarHoy(); }
  pintarErrores();
  pintarAlerta();
  if (token) bienvenida();
}

chrome.storage.local.get({ lanzadorOculto: false }, r => { $('vlanz').checked = !r.lanzadorOculto; });
$('vlanz').onchange = () => chrome.storage.local.set({ lanzadorOculto: !$('vlanz').checked });
$('cbuscar').oninput = pintarClientes;
$('clist').onclick = ev => { const f = ev.target.closest('.cli'); if (!f) return; const id = Number(f.dataset.id); if (id === 0) { _clis = new Set([0]); } else { _clis.delete(0); if (_clis.has(id)) _clis.delete(id); else _clis.add(id); } pintarClientes(); };
$('gate-ok').onclick = () => { _gateOk = true; conectar(); };
$('gate-otro').onclick = async () => { $('gate-otro').disabled = true; await msg('nova_logout'); $('gate-otro').disabled = false; _gateOk = false; conectar(); };
$('abrir').onclick = () => { if (accion) chrome.tabs.create({ url: accion }); };
$('reintentar').onclick = conectar;
$('vincular').onclick = async () => {
  const b = $('vincular'); b.disabled = true; b.textContent = 'Conectando…'; $('err').textContent = '';
  const lista = [..._clis].filter(Boolean), cli = lista[0] || null, nomCli = (_ctx.clientes.find(c => c.id === cli) || {}).nombre || '';
  const delCli = (a, id) => (a.clientes && a.clientes.length ? a.clientes : [a.outbound_client_id]).includes(id);
  // este mismo LinkedIn si ya estaba conectado; si no, la cuenta de un cliente elegido que aún no tiene LinkedIn; si no hay, se crea una nueva (Nova no duplica el mismo LinkedIn)
  const ya = _ctx.cuentas.find(a => a.li_slug && a.li_slug === _ctx.slug) || (lista.length ? _ctx.cuentas.find(a => lista.some(id => delCli(a, id)) && !a.li_slug) : null);
  const r = await msg('par_vincular', ya ? { account_id: ya.id, clientes: lista } : { nombre: (nomCli ? nomCli + ' · ' : '') + _ctx.slug, cliente_id: cli, clientes: lista });
  if (!r || r.error || !r.ok) { b.disabled = false; b.textContent = 'Permitir y conectar'; $('err').textContent = (r && r.error) || 'No se pudo conectar'; return; }
  b.textContent = 'Permitir y conectar'; pintar();
};
$('save').onclick = async () => {
  const v = $('tok').value.trim();
  if (!/^nvli_[a-f0-9]+$/i.test(v)) { $('err').textContent = 'El token debe empezar por nvli_'; return; }
  await chrome.storage.local.set({ token: v, paused: true, estado: {} }); $('tok').value = ''; pintar();
};
$('desvincular').onclick = async () => { await chrome.storage.local.set({ token: '', paused: true, estado: {}, identidad: { slug: '', t: 0 } }); pintar(); conectar(); };
$('toggle').onclick = async () => {
  const { paused } = await chrome.storage.local.get({ paused: true });
  $('toggle').disabled = true; $('swon').disabled = true;
  await msg('activar', paused);   // un solo interruptor: extensión + cuenta en Nova
  $('toggle').disabled = false; $('swon').disabled = false;
  pintarVinculada();
};
$('swon').onchange = () => $('toggle').onclick();
// FLOW vive en el panel lateral de Chrome. El muñeco flotante lo abre y, si ya estaba abierto, lo cierra.
const _abierto = Date.now();
let _ventana = 0;
chrome.windows.getCurrent().then(w => { _ventana = w.id; refrescarPerfil(); }).catch(() => {});
chrome.runtime.onMessage.addListener(m => { if (m && m.cmd === 'flow_lanzador' && m.windowId === _ventana && Date.now() - _abierto > 1500) window.close(); });
$('probar').onclick = async () => { $('probar').disabled = true; await msg('probar'); $('probar').disabled = false; pintarVinculada(); };
$('now').onclick = () => chrome.runtime.sendMessage({ cmd: 'tick' }, () => pintarVinculada());
chrome.storage.onChanged.addListener(() => pintar());
pintar().then(async () => { const { token } = await chrome.storage.local.get({ token: '' }); if (!token) conectar(); });

// ═══════════════ Ficha del prospecto, Ajustes y menús (estilo lemlist) ═══════════════
const IC = {
  bulb: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/></svg>',
  gear: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  out: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
  mail: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  tel: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
  plane: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>',
  plus: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  ok: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
};

// ── Menús del encabezado: el de las tres secciones (icono con flecha) y el de los tres puntos ──
let _popK = '';
function popup(k, items) {
  const p = $('pop');
  if (!p.hidden && _popK === k) { p.hidden = true; return; }
  _popK = k;
  p.innerHTML = items.map((i, n) => '<button data-i="' + n + '" class="' + (i.cls || '') + '">' + (i.ico || '') + '<span>' + i.t + '</span></button>').join('');
  p.hidden = false;
  p.onclick = ev => { const b = ev.target.closest('button'); if (!b) return; p.hidden = true; items[Number(b.dataset.i)].f(); };
}
document.addEventListener('click', ev => { if (!ev.target.closest('#pop, #h-mas')) $('pop').hidden = true; });
$('h-mas').onclick = () => popup('m', [
  { t: 'Abrir Nova', f: () => abrirU(APP) },
  { t: '¿Cómo hacerlo?', ico: IC.bulb, f: () => { $('pag-how').hidden = false; } },
  { t: 'Ajustes', ico: IC.gear, f: () => abrirAjustes() },
  { t: 'Cerrar sesión', ico: IC.out, cls: 'danger', f: () => { $('cf').hidden = false; } }]);
const cerrarPanel = () => window.close();

// ── Ajustes (como la página de ajustes de lemlist) ──
let _ajT = 0;
async function abrirAjustes() {
  $('pag-ajustes').hidden = false;
  const r = await msg('par_estado');
  const mail = String((r && r.usuario) || '');
  const loc = mail.split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+.*$/, '').trim();
  const nom = String((r && r.nombre) || '').trim() || loc.split(' ').filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || mail || 'Tu cuenta';
  $('aj-nom').textContent = nom; $('aj-mail').textContent = mail;
  $('aj-ini').textContent = nom.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const p = await msg('prefs', {});
  if (!p || p.error) { $('aj-rest').textContent = '—'; $('aj-de').textContent = ''; $('aj-det').textContent = 'No pude leer los datos de hoy (' + ((p && p.error) || 'sin respuesta') + ').'; return; }
  const pr = p.prefs || {}, h = p.hoy || {};
  document.querySelectorAll('input[name=dup]').forEach(x => { x.checked = x.value === (pr.dup_modo || 'esta'); });
  $('aj-dias-on').checked = !!pr.dup_dias_on; $('aj-dias').value = pr.dup_dias || 30; ajSub();
  $('aj-rest').textContent = h.restantes != null ? h.restantes : '—';
  $('aj-de').textContent = h.tope ? 'de ' + h.tope + ' de hoy' : '';
  $('aj-det').textContent = ['Hechas hoy: ' + (h.hechas || 0), ...trozosHoy(h)].join(' · ');
}
const ajSub = () => { const m = (document.querySelector('input[name=dup]:checked') || {}).value; $('aj-sub').dataset.off = m === 'activa' ? '0' : '1'; };
async function ajGuardar() {
  ajSub();
  const modo = (document.querySelector('input[name=dup]:checked') || {}).value || 'esta';
  const r = await msg('prefs', { guardar: true, dup_modo: modo, dup_dias_on: $('aj-dias-on').checked, dup_dias: Number($('aj-dias').value) || 30 });
  const ok = $('aj-ok'); ok.style.color = r && !r.error ? '' : 'var(--err)'; ok.textContent = r && !r.error ? '✓ Guardado' : 'No se pudo guardar: ' + ((r && r.error) || 'sin respuesta');
  clearTimeout(_ajT); _ajT = setTimeout(() => { ok.textContent = ''; }, 2500);
}
document.querySelectorAll('input[name=dup]').forEach(x => { x.onchange = ajGuardar; });
$('aj-dias-on').onchange = ajGuardar; $('aj-dias').onchange = ajGuardar;
chrome.storage.local.get({ mantenerDespierto: true }, r => { $('aj-despierto').checked = r.mantenerDespierto !== false; });
$('aj-despierto').onchange = () => chrome.storage.local.set({ mantenerDespierto: $('aj-despierto').checked });
$('aj-atras').onclick = () => { $('pag-ajustes').hidden = true; };
$('aj-x').onclick = () => { $('pag-ajustes').hidden = true; cerrarPanel(); };
$('aj-lista').onclick = () => { $('pag-ajustes').hidden = true; mostrarPestana('lista'); };
$('aj-nova').onclick = () => abrirU(APP);
$('aj-inv').onclick = () => abrirU(APP + '?tab=mgmt-team');
$('aj-out').onclick = () => { $('cf').hidden = false; };
$('aj-avanzado').onclick = () => { $('pag-ajustes').hidden = true; mostrarPestana('estado'); const d = $('avanzado'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
$('how-atras').onclick = () => { $('pag-how').hidden = true; };
$('how-x').onclick = () => { $('pag-how').hidden = true; cerrarPanel(); };
$('cf-no').onclick = () => { $('cf').hidden = true; };
$('cf-si').onclick = () => { $('cf').hidden = true; $('pag-ajustes').hidden = true; $('desvincular').click(); };

// ── Pestaña «Prospecto»: quién es la persona que tienes abierta en LinkedIn y qué puedes hacer con ella en Nova ──
let perfilActual = { hayPerfil: false };
let pro = null, _proSig = '', _proBusy = false;
const iniciales = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const proFirma = () => JSON.stringify([pro && (pro.posibles || []).map(x => x.id), perfilActual.actividad, perfilActual.slug, perfilActual.nombre, perfilActual.titular, perfilActual.empresa, pro && pro.contacto && [pro.contacto.id, pro.contacto.email, pro.contacto.email_status, pro.contacto.telefono], pro && (pro.inscrito || []).map(i => i.id + i.estado), pro && pro.error]);
// Con qué datos reconoce Nova a la persona abierta (perfil público o Sales Navigator)
function quien() {
  const p = perfilActual, c = pro && pro.contacto;
  const contacto = c ? c.id : (_alias && _alias.slug === p.slug ? _alias.id : 0);
  return { slug: p.sales ? '' : p.slug, miembro: p.sales ? p.salesId : (p.miembro || ''), sales_url: p.salesUrl || '', contact_id: contacto || 0, nombre: p.nombre, empresa: p.empresa || '' };
}
const pedirPro = () => conLimite(msg('prospecto', quien()), 20000);
// Ninguna consulta puede dejar el panel congelado: pasado el límite se da por perdida y se reintenta en la vuelta siguiente
function conLimite(pr, ms) { return Promise.race([pr, new Promise(res => setTimeout(() => res({ error: 'sin_respuesta' }), ms))]); }
// La dirección de la pestaña dice que sigue siendo la misma persona: su ficha no se quita aunque la página aún no muestre el nombre
const mismaPersona = p => !!(p && perfilActual.hayPerfil && (perfilActual.sales ? p.urlSales === perfilActual.salesId : p.urlSlug && p.urlSlug === perfilActual.slug));
let _alias = null, _ir = null, _cargaDesde = 0;   // _ir: de qué contacto venimos al pulsar «Ver sus publicaciones»
const plano = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[,(|].*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
async function refrescarPerfil(forzar) {
  if (_proBusy) return; _proBusy = true;
  try {
    const { token } = await chrome.storage.local.get({ token: '' });
    const p = await conLimite(msg('perfil_leer', { windowId: _ventana }), 8000);
    const nuevo = !!(p && p.hayPerfil);
    if (!nuevo && mismaPersona(p)) {
      // Al pasar entre perfil, publicaciones y comentarios solo cambia la vista
      if (!perfilActual.sales) { if (p.urlActividad) perfilActual.actividad = p.urlActividad; else delete perfilActual.actividad; }
      if (pestana === 'prospecto') { pintarProspecto(); await comRefrescar(); }
      return;
    }
    // Sin respuesta puntual (o página cargando sin dirección legible): se conserva la ficha un momento
    if (!nuevo && p && perfilActual.hayPerfil && ((p.error && !p.urlSlug) || (p.cargando && !p.urlSlug && !p.slug))) {
      _cargaDesde = _cargaDesde || Date.now(); if (Date.now() - _cargaDesde < 20000) return;
    }
    _cargaDesde = 0;
    // En «Actividad» el nombre puede venir abreviado: si la dirección es la misma y el nombre empieza igual, es la misma ficha
    const mismoNombre = () => plano(perfilActual.nombre) === plano(p.nombre) || (!!p.actividad && plano(perfilActual.nombre).split(' ')[0] === plano(p.nombre).split(' ')[0]);
    const cambio = nuevo && (!perfilActual.hayPerfil || perfilActual.slug !== p.slug || !mismoNombre());
    if (nuevo && !cambio) { if (p.actividad && perfilActual.nombre) p.nombre = perfilActual.nombre; for (const k of ['titular', 'empresa', 'ubicacion', 'grado', 'foto', 'miembro']) if (!p[k] && perfilActual[k]) p[k] = perfilActual[k]; }
    // de Sales Navigator a su actividad pública es la misma persona: la cabecera conserva lo que ya se sabía
    if (nuevo && cambio && p.actividad && _ir && plano(_ir.nombre) === plano(p.nombre) && perfilActual.hayPerfil) for (const k of ['titular', 'empresa', 'ubicacion', 'grado', 'foto']) if (!p[k]) p[k] = perfilActual[k] || '';
    perfilActual = nuevo ? p : { hayPerfil: false };
    $('t-pro').hidden = !(token && nuevo);
    if (!nuevo) { if (pestana === 'prospecto') mostrarPestana('estado'); pro = null; _proSig = ''; return; }
    if (cambio || forzar || !pro) {
      if (cambio) {
        pro = null; _proSig = ''; _pm = { t: '', n: '' }; if (token) mostrarPestana('prospecto');
        if (_ir && Date.now() - _ir.t < 90000 && plano(_ir.nombre) === plano(p.nombre)) _alias = { slug: p.slug, id: _ir.id };
      }
      if (token) { const r = await pedirPro(); pro = r && !r.error ? r : { contacto: null, inscrito: [], secuencias: [], error: (r && r.error) || 'sin respuesta' }; }
    }
    if (pestana === 'prospecto') { pintarProspecto(); await comRefrescar(); }
  } finally { _proBusy = false; }
}
async function verActividad(tipo) {
  const p = perfilActual, c = pro && pro.contacto;
  let slug = p.slug;
  if (p.sales) slug = ((c && String(c.linkedin || '').match(/\/in\/([^/?#]+)/)) || [])[1] || (/^ACoA/.test(p.salesId) ? p.salesId : '');
  if (!slug) return comNota('Para ver su actividad falta su perfil público: en Sales Navigator abre «···» → «View LinkedIn profile» y guárdalo en su ficha de Nova.', 'warn');
  _ir = c ? { id: c.id, nombre: p.nombre, t: Date.now() } : null;
  await msg('publicaciones_abrir', { slug, tipo, windowId: _ventana });
}
async function proVincular(id) {
  const r = await msg('prospecto_vincular', { ...quien(), contact_id: id });
  if (!r || r.error || !r.contacto) return proMsg((r && r.error) || 'No se pudo vincular', 'err');
  pro = { ...pro, ...r, posibles: [] }; proMsg('Listo: desde ahora Nova reconoce esta persona en Sales Navigator.', 'ok'); _proSig = ''; pintarProspecto(); await comRefrescar();
}
function pintarProspecto() {
  const sig = proFirma(); if (sig === _proSig && $('pro-body').innerHTML) return; _proSig = sig;
  const box = $('pro-body'), p = perfilActual, c = pro && pro.contacto;
  if (!p.hayPerfil) { box.innerHTML = '<div class="vacio">Abre el perfil de un prospecto en LinkedIn y aparecerá aquí.</div>'; return; }
  const ins = (pro && pro.inscrito) || [];
  const ST = { valid: ['ok', 'Verificado', 'El email existe y acepta correo'], invalid: ['err', 'Rebotado', 'El email no existe o rebota: no se le escribe'], 'catch-all': ['warn', 'Acepta todo', 'El dominio acepta cualquier dirección: no se puede confirmar'], risky: ['warn', 'Dudoso', 'No se pudo confirmar con certeza'], manual: ['ok', 'Confirmado', 'Confirmado a mano'], blocked: ['err', 'Bloqueado', 'El servidor de correo bloquea la comprobación'], unknown: ['', 'Sin verificar', 'No se pudo comprobar'] };
  const stEmail = c && c.email ? (ST[c.email_status] || ['', 'Sin verificar', 'Aún no se ha comprobado']) : null;
  const pillEmail = stEmail ? '<span class="pf-find st ' + stEmail[0] + '" id="pf-fe" title="' + esc(stEmail[2]) + '">' + esc(stEmail[1]) + '</span>' : '<button class="pf-find" id="pf-fe">Encontrar email</button>';
  const tieneTel = !!(c && (c.telefono || c.movil));
  const pillTel = tieneTel ? '' : '<button class="pf-find" id="pf-ft">Encontrar teléfono</button>';
  const refCamp = ins.find(i => i.estado === 'activo') || ins[0];
  const nomCamp = refCamp ? (refCamp.campana || refCamp.nombre) : '';
  const btnCamp = ins.length
    ? '<button class="pri en" id="pf-camp" title="' + esc(ins.map(i => (i.campana ? i.campana + ' · ' : '') + i.nombre + (i.estado === 'activo' ? '' : ' (' + i.estado + ')')).join('\n') + '\nClic para añadirlo a otra') + '">' + IC.ok + '<span class="tx">Campaña: ' + esc(nomCamp) + (ins.length > 1 ? ' +' + (ins.length - 1) : '') + '</span></button>'
    : '<button class="pri" id="pf-camp">' + IC.plane + 'Añadir a la campaña</button>';
  box.innerHTML =
    '<div class="pf-head">' + (p.foto ? '<img class="pf-av" alt="" src="' + esc(p.foto) + '">' : '<div class="pf-av">' + esc(iniciales(p.nombre)) + '</div>') +
    '<div class="pf-nm"><b>' + esc(p.nombre) + '</b><i class="vl">in</i></div></div>' +
    '<div class="pf-sub">' + (p.titular ? '<div class="t">' + esc(p.titular) + '</div>' : '') + (p.empresa ? '<span class="pf-chip"><i>' + esc(iniciales(p.empresa)) + '</i><span>' + esc(p.empresa) + '</span></span>' : '') + '</div>' +
    (p.ubicacion ? '<div class="pf-loc">' + esc(p.ubicacion) + (p.grado ? ' · ' + esc(p.grado) : '') + '</div>' : '') +
    (!c && pro && (pro.clientes || []).length > 1 ? '<div class="pf-cli" style="margin:0 0 8px"><label style="font-size:12px;opacity:.75">Guardar en el cliente</label><select id="pf-cli" style="width:100%;padding:6px 8px;border-radius:8px">' + pro.clientes.map(x => '<option value="' + x.id + '">' + esc(x.nombre) + '</option>').join('') + '</select></div>' : '') + '<div class="pf-acts">' + btnCamp + '<button id="pf-save"' + (c ? ' class="hecho" disabled' : '') + '>' + (c ? IC.ok + 'Guardado en Nova' : IC.plus + 'Guardar contacto') + '</button></div>' +
    (!c && pro && (pro.posibles || []).length ? '<div class="pf-pos"><b>¿Ya está en Nova?</b><p>Coincide el nombre, pero no pude confirmar la empresa. Revísalo antes de guardar para no duplicar.</p>' + pro.posibles.map(x => '<div class="pf-pos-f"><span><b>' + esc(x.nombre) + '</b><i>' + esc([x.empresa, x.cargo].filter(Boolean).join(' · ') || 'sin empresa') + '</i></span><button class="pf-es" data-id="' + x.id + '">Es esta persona</button></div>').join('') + '</div>' : '') +
    '<div id="pf-msg" class="pf-msg">' + htmlMsg() + '</div><div id="pf-pick"></div>' +
    (pro && pro.error ? '<div class="msg warn pf-msg">' + avico('warn') + '<div>No pude consultar a Nova (' + esc(pro.error) + '). Reintento solo.</div></div>' : '') +
    (ins.length > 1 || (ins.length && ins[0].estado !== 'activo') ? '<div class="pf-seq">' + ins.map(i => '<span class="' + (i.estado === 'activo' ? '' : 'p') + '" title="Paso ' + esc(i.paso) + '">' + esc(i.nombre) + (i.estado === 'activo' ? '' : ' · ' + esc(i.estado)) + '</span>').join('') + '</div>' : '') +
    '<div class="pf-card" id="pf-com"></div>' +
    '<div class="pf-card"><h3>Información de contacto</h3>' +
    '<label for="pf-email">Email</label><div class="pf-in">' + IC.mail + '<input id="pf-email" type="email" placeholder="Introducir email" autocomplete="off" value="' + esc(c ? c.email : '') + '">' + pillEmail + '</div><div class="pf-nota" id="pf-email-n"></div>' +
    '<label for="pf-tel">Teléfono</label><div class="pf-in">' + IC.tel + '<input id="pf-tel" type="tel" placeholder="Introducir número de teléfono" autocomplete="off" value="' + esc(c ? (c.telefono || c.movil || '') : '') + '">' + pillTel + '</div><div class="pf-nota" id="pf-tel-n"></div></div>';
  comPintar();
}
// ── Comentar o responder (manual, sin API): se leen sus publicaciones o sus comentarios, se elige y se copia la instrucción para cualquier IA ──
const ENFOQUES = [['', 'Libre'], ['pregunta', 'Pregunta'], ['aportar', 'Aportar'], ['felicitar', 'Felicitar'], ['acuerdo', 'De acuerdo'], ['matizar', 'Matizar'], ['agradecer', 'Agradecer']];
const TONOS = [['', 'Natural'], ['cercano', 'Cercano'], ['carismatico', 'Carismático'], ['directo', 'Directo'], ['humor', 'Con humor']];
const LARGOS = [['', 'Una frase'], ['corto', 'Muy corto'], ['desarrollado', '2–3 frases']];
const EMOJIS = [['', 'Sin emojis'], ['uno', 'Máximo uno']];
const CUANTOS = [['', '1 comentario'], ['3', '3 para elegir']];
let _estilo = { enfoque: '', tono: '', largo: '', emoji: '', opciones: '' };
chrome.storage.local.get({ comEstilo: _estilo }, r => { if (r && r.comEstilo) _estilo = r.comEstilo; });
const comNuevo = (slug, pag) => ({ slug, pag: pag || '', modo: pag === 'comments' ? 'com' : 'post', manual: false, leido: null, resp: '', texto: '', suyo: '', autorPost: '', sel: -1, clave: '', nota: '', nivel: '' });
let _com = comNuevo('');
const comClave = x => (x.comentario || x.texto || (x.edad + '|' + x.reacciones)).slice(0, 140);
// Se muestran TODAS, de la más nueva a la más antigua; la recomendación solo se marca, la elección es de quien comenta
const VIEJA = 180;   // días: algo más antiguo no se recomienda comentarlo
const comVigente = x => x.dias == null || x.dias <= VIEJA;
const hace = d => { const n = d >= 365 ? Math.floor(d / 365) : d >= 30 ? Math.floor(d / 30) : d; return 'hace ' + n + ' ' + (d >= 365 ? (n === 1 ? 'año' : 'años') : d >= 30 ? (n === 1 ? 'mes' : 'meses') : (n === 1 ? 'día' : 'días')); };
function comMarcar(items, nota) {
  const lista = items.map((x, n) => ({ x, n })).sort((a, b) => ((a.x.dias == null ? 999 : a.x.dias) - (b.x.dias == null ? 999 : b.x.dias)) || a.n - b.n).map(o => ({ ...o.x }));
  if (!lista.length) return lista;
  const vig = lista.filter(comVigente), mes = vig.filter(p => p.dias == null || p.dias <= 30), base = mes.length ? mes : vig.length ? vig : lista;
  const mejor = f => base.reduce((a, b) => (f(b) > f(a) ? b : a), base[0]);
  if (vig.length) mejor(p => nota(p) / (1 + (p.dias || 0) / 7)).rec = true;   // si todo es viejo no se recomienda nada
  if (comVigente(lista[0])) lista[0].reciente = true;
  if (lista[0].reacciones != null) { const top = mejor(p => p.reacciones + p.comentarios * 3); if (top.reacciones + top.comentarios > 0) top.top = true; }
  return lista;
}
const comPosts = l => comMarcar(l, p => (p.texto.length >= 40 ? 1 : 0.1) * (p.sinTextoPropio ? 0.25 : 1) * (1 + p.reacciones + p.comentarios * 3));
const comComentarios = l => comMarcar(l, c => Math.min(c.comentario.length, 300));
const comLista = () => !_com.leido ? null : _com.modo === 'com' ? _com.leido.coms : _com.leido.posts;
function comElige(i) {
  const x = (comLista() || [])[i]; if (!x) return;
  _com.sel = i; _com.clave = comClave(x);
  if (_com.modo === 'com') { _com.suyo = x.comentario; _com.texto = x.post; _com.autorPost = x.autorPost; } else _com.texto = x.texto;
}
const comRecomendada = () => (comLista() || []).findIndex(x => x.rec);   // -1: nada que recomendar, no se elige solo
const comAvisoViejo = x => x && !comVigente(x) ? 'Ojo: es de ' + hace(x.dias) + '. Comentarla ahora puede verse fuera de lugar.' : '';
const comLimpio = extra => Object.assign(_com, { resp: '', texto: '', suyo: '', autorPost: '', sel: -1, clave: '', nota: '', nivel: '', manual: false }, extra || {});
// Une lo ya leído con lo que se ve ahora. Si la página cambió casi entera (al saltar de Publicaciones a Comentarios) manda lo nuevo.
function comUnir(antes, ahora) {
  const claves = l => new Set(l.map(comClave));
  const va = claves(antes), vn = claves(ahora);
  if (!ahora.some(x => !va.has(comClave(x)))) return null;   // nada nuevo: no se toca lo que estás mirando
  const comunes = antes.filter(x => vn.has(comClave(x))).length;
  return comunes < antes.length / 2 ? ahora : ahora.concat(antes.filter(x => !vn.has(comClave(x))));
}
function comAjusta() { const p = perfilActual; if (_com.slug !== p.slug || (p.actividad && p.actividad !== _com.pag)) _com = comNuevo(p.slug, p.actividad || ''); }
async function comRefrescar() {
  const p = perfilActual; if (!p.hayPerfil) return;
  comAjusta();
  const escribiendo = document.activeElement && /^com-(txt|suyo|resp)$/.test(document.activeElement.id);
  if (!p.actividad || escribiendo) { comPintar(); return; }
  const actual = _com;
  const r = await conLimite(msg('publicaciones_leer', { windowId: _ventana }), 8000);
  if (actual !== _com || !r || !r.actividad || r.slug !== _com.slug) return;
  const posts = r.posts || [], coms = r.comentarios || [];
  if (!_com.leido) _com.leido = { posts: comPosts(posts), coms: comComentarios(coms) };
  else {
    const p2 = comUnir(_com.leido.posts, posts), c2 = comUnir(_com.leido.coms, coms);
    if (!p2 && !c2) { comPintar(); return; }
    if (p2) _com.leido.posts = comPosts(p2); if (c2) _com.leido.coms = comComentarios(c2);
  }
  const sigue = _com.clave ? (comLista() || []).findIndex(x => comClave(x) === _com.clave) : -1;
  // lo elegido solo se respeta si lo elegiste tú o sigue en la lista; la recomendación automática se actualiza sola
  if (sigue >= 0 && _com.manual) _com.sel = sigue;
  else if (!_com.manual && (_com.clave || (!_com.texto && !_com.suyo))) { Object.assign(_com, { texto: '', suyo: '', autorPost: '', sel: -1, clave: '' }); comElige(comRecomendada()); }
  else _com.sel = sigue;
  comPintar(true);
}
function comPintar(forzar) {
  const box = $('pf-com'), p = perfilActual; if (!box) return;
  comAjusta();
  const com = _com.modo === 'com', ls = comLista();
  const sig = JSON.stringify([p.actividad, p.slug, _com.modo, ls && ls.map(x => comClave(x).slice(0, 30)), _com.sel]);
  if (!forzar && box.dataset.sig === sig && box.innerHTML) return; box.dataset.sig = sig;
  const antes = box.querySelector('.com-list'), alto = antes ? antes.scrollTop : 0;
  const seg = '<div class="com-seg"><button class="com-s' + (com ? '' : ' on') + '" data-m="post">Sus publicaciones' + (!com && ls && ls.length ? ' · ' + ls.length : '') + '</button><button class="com-s' + (com ? ' on' : '') + '" data-m="com">Sus comentarios' + (com && ls && ls.length ? ' · ' + ls.length : '') + '</button></div>';
  const ir = '<button class="com-ir" id="com-abrir">' + (com ? 'Ver todos sus comentarios ›' : 'Ver todas sus publicaciones ›') + '</button>';
  const enPagina = com ? p.actividad === 'comments' : !!p.actividad && p.actividad !== 'comments';
  const tarjetas = !ls ? '' : ls.map((x, i) => '<button class="com-p' + (i === _com.sel ? ' on' : '') + '" data-p="' + i + '"><span class="com-m">' +
    (x.rec ? '<i class="r">★ Recomendad' + (com ? 'o' : 'a') + '</i>' : '') + (x.reciente ? '<i>Reciente</i>' : '') + (x.top ? '<i class="t">Top</i>' : '') + (!com && x.compartida ? '<i title="' + (x.sinTextoPropio ? 'No escribió nada: compartió la publicación de otro' : 'Compartió una publicación con un texto suyo') + '">↻ ' + (x.de ? 'de ' + esc(x.de.length > 18 ? x.de.slice(0, 17) + '…' : x.de) : 'Compartida') + '</i>' : '') +
    '<small>' + esc(x.edad || '') + (com ? ' · en la de ' + esc(x.autorPost || '—') : ' · 👍 ' + x.reacciones + ' · 💬 ' + x.comentarios) + '</small></span><span class="com-t">' + esc((com ? x.comentario : x.texto) || '(sin texto: imagen o video)') + '</span></button>').join('');
  const ver = !p.actividad ? ir + '<div class="pf-nota">O pega el texto en «Opciones».</div>'
    : !ls ? '<div class="pf-nota">Leyendo la página…</div>'
    : !ls.length ? '<div class="pf-nota warn">' + (com ? 'No veo comentarios suyos en esta vista.' : 'No veo publicaciones propias en esta vista.') + (enPagina ? ' Baja un poco en la página.' : '') + '</div>' + (enPagina ? '' : ir)
    : (ls.some(comVigente) ? '' : '<div class="com-viejo"><b>Sin actividad reciente</b>' + (com ? 'Su último comentario' : 'Lo último que publicó') + ' es de ' + hace(ls[0].dias) + '. Mejor no comentar: en Nova pulsa «No tiene nada reciente».</div>') + '<div class="com-list">' + tarjetas + '</div>' + (enPagina ? '' : ir);
  const chips = (rot, lista, k) => '<div class="com-chips' + (_mas[k] ? ' todo' : '') + '"><b>' + rot + '</b><div class="com-tira" data-k="' + k + '">' + lista.map(([v, t]) => '<button class="com-e' + ((_estilo[k] || '') === v ? ' on' : '') + '" data-k="' + k + '" data-v="' + v + '">' + t + '</button>').join('') + '</div><button class="com-mas" data-k="' + k + '" aria-expanded="' + !!_mas[k] + '" title="' + (_mas[k] ? 'Volver a una fila' : 'Ver todas (también con la rueda del ratón o arrastrando)') + '">' + (_mas[k] ? '▴' : '⋯') + '</button></div>';
  const sels = '<div class="com-sels">' + [['largo', LARGOS], ['emoji', EMOJIS], ['opciones', CUANTOS]].map(([k, l]) => '<select class="com-sl" data-k="' + k + '" aria-label="' + k + '">' + l.map(([v, t]) => '<option value="' + v + '"' + ((_estilo[k] || '') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>').join('') + '</div>';
  const campos = com
    ? '<label for="com-suyo">Su comentario</label><textarea id="com-suyo" class="com-ta" rows="2" placeholder="Texto de su comentario…">' + esc(_com.suyo) + '</textarea>' +
      '<label for="com-txt">La publicación (contexto)</label><textarea id="com-txt" class="com-ta" rows="2" placeholder="Opcional">' + esc(_com.texto) + '</textarea>'
    : '<label for="com-txt">Publicación elegida</label><textarea id="com-txt" class="com-ta" rows="3" placeholder="Texto de la publicación…">' + esc(_com.texto) + '</textarea>';
  const ver_ = '<button type="button" class="com-a" id="com-ver" aria-expanded="' + _ver + '" title="Texto de la publicación, enfoque, tono, largo y emojis">Opciones ' + (_ver ? '▴' : '▾') + '</button>';
  box.innerHTML = '<div class="com-hd"><h3>Comentar</h3>' + (p.actividad ? '<button class="com-a" id="com-leer">Releer</button><button class="com-a" id="com-sel">Usar selección</button>' : '') + ver_ + '</div>' + seg + ver +
    (_ver ? campos + chips('Enfoque', ENFOQUES, 'enfoque') + chips('Tono', TONOS, 'tono') + sels : '') +
    '<button class="pri com-w" id="com-copiar">' + (com ? 'Copiar instrucción para responderle' : 'Copiar instrucción para mi IA') + '</button><div id="com-nota" class="pf-nota ' + _com.nivel + '">' + esc(_com.nota) + '</div>' +
    '<details class="com-opc"' + (_com.resp ? ' open' : '') + '><summary>Guardar el texto exacto (opcional)</summary><textarea id="com-resp" class="com-ta" rows="2" placeholder="Pega aquí la respuesta de tu IA">' + esc(_com.resp) + '</textarea><div id="com-ops">' + comOpsHtml() + '</div></details>';
  const despues = box.querySelector('.com-list'); if (despues) despues.scrollTop = alto;
  box.querySelectorAll('.com-tira').forEach(tiraColocar);
}
const _mas = {}, _tiraX = {};
// El texto y las opciones (enfoque, tono, largo, emojis) van plegados al abrir el panel; las publicaciones detectadas, siempre a la vista
let _ver = false;
const comAbrir = () => { if (!_ver) { _ver = true; comPintar(true); } };
// Cada fila recuerda hasta dónde la deslizaste y nunca deja la opción elegida fuera de la vista
function tiraColocar(t) {
  const k = t.dataset.k, on = t.querySelector('.com-e.on');
  t.scrollLeft = _tiraX[k] || 0;
  if (on) { const a = on.offsetLeft - t.offsetLeft, b = a + on.offsetWidth; if (a < t.scrollLeft + 24) t.scrollLeft = Math.max(0, a - 26); else if (b > t.scrollLeft + t.clientWidth - 24) t.scrollLeft = b - t.clientWidth + 26; }
  tiraBorde(t);
}
function tiraBorde(t) { const mas = t.scrollWidth - t.clientWidth - t.scrollLeft > 2; t.classList.toggle('mas', mas); t.classList.toggle('menos', t.scrollLeft > 2); _tiraX[t.dataset.k] = t.scrollLeft; }
$('pro-body').addEventListener('wheel', ev => {
  const t = ev.target.closest && ev.target.closest('.com-tira'); if (!t || t.scrollWidth <= t.clientWidth) return;
  const d = ev.deltaY || ev.deltaX, puede = d > 0 ? t.scrollWidth - t.clientWidth - t.scrollLeft > 1 : t.scrollLeft > 0;
  if (!puede) return;   // en el extremo la rueda vuelve a mover el panel
  ev.preventDefault(); t.scrollLeft += d; tiraBorde(t);
}, { passive: false });
let _arrastre = null;
$('pro-body').addEventListener('pointerdown', ev => { const t = ev.target.closest && ev.target.closest('.com-tira'); if (t && ev.button === 0 && t.scrollWidth > t.clientWidth) _arrastre = { t, x: ev.clientX, s: t.scrollLeft, movio: false }; });
window.addEventListener('pointermove', ev => { if (!_arrastre) return; const d = ev.clientX - _arrastre.x; if (Math.abs(d) > 6) _arrastre.movio = true; if (_arrastre.movio) { _arrastre.t.scrollLeft = _arrastre.s - d; tiraBorde(_arrastre.t); } });
window.addEventListener('pointerup', () => { if (_arrastre && _arrastre.movio) { const t = _arrastre.t, no = e => { e.stopPropagation(); e.preventDefault(); }; t.addEventListener('click', no, { capture: true, once: true }); setTimeout(() => t.removeEventListener('click', no, { capture: true }), 60); } _arrastre = null; });
// Lo que devolvió la IA, separado en opciones; la traducción se enseña pero nunca se copia
function comParse(raw) {
  const cab = /^[ \t>*_#]*(?:opci[oó]n\s*)?([1-5])\s*(?:\*\*)?\s*(?:\)|\.(?!\d)|:|-(?=\s)|–|—|(?=\s*$))\s*(?:\*\*)?\s*(.*)$/i;
  const tra = /^[ \t>*_(]*(?:es[*_)]*\s*:|(?:(?:copia )?en )?español(?: [^:\n]{0,20})?[*_)]*\s*:|traducci[oó]n(?: [^:\n]{0,30})?[*_)]*\s*:)[*_]*\s*(.*)$/i;
  const sep = /^[ \t>*_]*-{3}\s*no publicar/i;
  const lineas = String(raw || '').replace(/\r/g, '').split('\n');
  const multi = lineas.filter(l => { const m = l.match(cab); return m && !tra.test(m[2]); }).length >= 2;
  const ops = []; let cur = null, modo = 'c', hueco = false;
  for (const l of lineas) {
    const m = l.match(cab); let resto = l;
    if (m) {
      const t = m[2].match(tra);
      if (t) { modo = 't'; if (cur) cur.t.push(t[1]); continue; }
      if (multi) { ops.push(cur = { c: [m[2]], t: [] }); modo = 'c'; hueco = false; continue; }
      if (!cur && m[1] === '1') resto = m[2];
    }
    const t = resto.match(tra);
    if (t) { modo = 't'; hueco = false; if (cur) cur.t.push(t[1]); continue; }
    if (sep.test(resto)) { modo = 't'; continue; }
    if (!cur) { if (multi || !resto.trim()) continue; ops.push(cur = { c: [], t: [] }); }
    if (multi) {
      if (!resto.trim()) { if (cur.c.join('').trim()) hueco = true; continue; }
      if (hueco) continue; // frase suelta tras la opción (despedida de la IA)
    }
    (modo === 'c' ? cur.c : cur.t).push(resto);
  }
  const limpia = x => x.trim().replace(/^\*\*|\*\*$/g, '').trim().replace(/^["“”«']+|["“”»']+$/g, '').trim();
  return ops.map(o => ({ comentario: limpia(o.c.join('\n')), trad: limpia(o.t.join(' ')) })).filter(o => o.comentario);
}
function comOpsHtml() {
  const ops = comParse(_com.resp);
  if (!ops.length) return '';
  return ops.map((o, i) => '<div class="com-op"><div>' + esc(o.comentario) + (o.trad ? '<small>En español (no se publica): ' + esc(o.trad) + '</small>' : '') + '</div><button class="com-usar" data-i="' + i + '">Copiar y registrar</button></div>').join('') + '<div class="pf-nota" id="com-reg"></div>';
}
async function comUsar(i, b) {
  const o = comParse(_com.resp)[i]; if (!o) return;
  const nota = (t, n) => { const m = $('com-reg'); if (m) { m.className = 'pf-nota ' + n; m.textContent = t; } };
  if (!(await comPortapapeles(o.comentario))) return nota('No pude copiar al portapapeles.', 'err');
  b.closest('.com-op').classList.add('on');
  const r = await msg('comentario_log', { ...quien(), comentario: o.comentario });
  if (!r || r.error) return nota('Copiado, pero no quedó registrado: ' + ((r && r.error) || 'Nova no respondió.'), 'warn');
  nota(r.en_nova ? '✓ Copiado y registrado en su ficha. Pégalo en LinkedIn y marca la tarea en Nova.' : '✓ Copiado. Aún no está guardado en Nova, así que no se registra.', 'ok');
}
const comNota = (t, nivel) => { _com.nota = t || ''; _com.nivel = nivel || ''; const m = $('com-nota'); if (m) { m.className = 'pf-nota ' + _com.nivel; m.textContent = _com.nota; } };
async function comPortapapeles(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (_) { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; }
}
async function comCopiar() {
  const com = _com.modo === 'com', post = (_com.texto || '').trim(), suyo = (_com.suyo || '').trim();
  if (com && suyo.length < 2) { comAbrir(); return comNota('Elige o pega primero su comentario.', 'warn'); }
  if (!com && post.length < 10) { comAbrir(); return comNota('Elige o pega primero la publicación.', 'warn'); }
  const b = $('com-copiar'); b.disabled = true; comNota('Preparando la instrucción…');
  const x = _com.sel >= 0 ? (comLista() || [])[_com.sel] : null;
  const contexto = x ? { dias: x.dias, compartida: !com && !!x.sinTextoPropio, de: !com && x.de || '' } : null;
  const r = await msg('instruccion', { ...quien(), titular: perfilActual.titular, post, respuesta: com ? { comentario: suyo, autor_post: _com.autorPost } : null, estilo: _estilo, contexto });
  if (b) b.disabled = false;
  if (!r || r.error || !r.texto) return comNota((r && r.error) || 'Nova no respondió. Vuelve a intentarlo.', 'err');
  if (!(await comPortapapeles(r.texto))) return comNota('No pude copiar al portapapeles.', 'err');
  comNota('✓ Copiada' + (r.registrado ? ' y registrada en su ficha' : '') + (r.secuencia ? ' (instrucción de «' + ((r.secuencia.match(/^C\d{3,}-[A-Z0-9]+-S\d+/) || [r.secuencia])[0]) + '»)' : '') + '. ' + (com ? 'Pégala en tu IA; en LinkedIn pulsa «Responder» bajo su comentario y pega a continuación.' : 'Pégala en tu IA y publica su respuesta.') + (r.registrado ? ' Luego marca la tarea como hecha en Nova.' : '') + (r.sin_identidad ? ' Falta tu cargo y empresa en el cliente.' : ''), r.sin_identidad ? 'warn' : 'ok');
}
$('pro-body').addEventListener('input', ev => {
  const id = ev.target.id;
  if (id === 'com-resp') { _com.resp = ev.target.value; const o = $('com-ops'); if (o) o.innerHTML = comOpsHtml(); return; }
  if (id !== 'com-txt' && id !== 'com-suyo') return;
  if (id === 'com-suyo') { _com.suyo = ev.target.value; _com.autorPost = ''; } else _com.texto = ev.target.value;
  _com.sel = -1; _com.clave = ''; document.querySelectorAll('.com-p.on').forEach(x => x.classList.remove('on'));
});
$('pro-body').addEventListener('change', ev => {
  const s = ev.target; if (!s.classList || !s.classList.contains('com-sl')) return;
  _estilo = { ..._estilo, [s.dataset.k]: s.value }; chrome.storage.local.set({ comEstilo: _estilo }); comNota('');
});
$('pro-body').addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.classList.contains('com-p')) { _com.resp = ''; _com.manual = true; comElige(Number(b.dataset.p)); const v = comAvisoViejo((comLista() || [])[Number(b.dataset.p)]); comNota(v, v ? 'warn' : ''); comPintar(true); comIr(Number(b.dataset.p)); }
  else if (b.classList.contains('com-mas')) { _mas[b.dataset.k] = !_mas[b.dataset.k]; comPintar(true); }
  else if (b.classList.contains('com-usar')) comUsar(Number(b.dataset.i), b);
  else if (b.classList.contains('com-e')) { _estilo = { ..._estilo, [b.dataset.k]: b.dataset.v }; chrome.storage.local.set({ comEstilo: _estilo }); b.parentElement.querySelectorAll('.com-e').forEach(x => x.classList.toggle('on', x === b)); comNota(''); if (_mas[b.dataset.k]) { _mas[b.dataset.k] = false; comPintar(true); } }
  else if (b.classList.contains('com-s')) { comLimpio({ modo: b.dataset.m }); comElige(comRecomendada()); comPintar(true); comRefrescar(); }
  else if (b.id === 'com-abrir') verActividad(_com.modo === 'com' ? 'comentarios' : 'publicaciones');
  else if (b.id === 'com-leer') { comLimpio({ leido: null }); comPintar(true); comRefrescar(); }
  else if (b.id === 'com-sel') { const r = await msg('publicaciones_leer', { windowId: _ventana }); if (r && r.seleccion) { if (_com.modo === 'com') { _com.suyo = r.seleccion; _com.autorPost = ''; } else _com.texto = r.seleccion; _com.sel = -1; _com.clave = ''; comNota(''); _ver = true; comPintar(true); } else comNota('Primero selecciona el texto con el ratón.', 'warn'); }
  else if (b.id === 'com-copiar') comCopiar();
  else if (b.id === 'com-ver') { _ver = !_ver; comPintar(true); }
});
// Al pulsar una tarjeta, LinkedIn se desplaza hasta esa publicación o comentario
async function comIr(i) {
  const x = (comLista() || [])[i]; if (!x) return;
  const com = _com.modo === 'com';
  const r = await conLimite(msg('publicacion_enfocar', { windowId: _ventana, modo: com ? 'com' : 'post', texto: (com ? x.comentario : x.texto) || '', edad: x.edad || '', reacciones: x.reacciones }), 5000);
  if (r && r.ok) return;
  comNota(r && r.motivo === 'otra_pagina' ? 'Para ir hasta ella abre «Ver todas ' + (com ? 'sus comentarios' : 'sus publicaciones') + '».' : 'No la encuentro en la página ahora mismo: pulsa «Releer».', 'warn');
}
let _pm = { t: '', n: '' };   // último aviso de la ficha: sobrevive a que la ficha se repinte
const htmlMsg = () => _pm.t ? '<div class="msg ' + (_pm.n || '') + '">' + avico(_pm.n || 'info') + '<div>' + esc(_pm.t) + '</div></div>' : '';
const proMsg = (t, nivel) => { _pm = { t: t || '', n: nivel || '' }; const m = $('pf-msg'); if (m) m.innerHTML = htmlMsg(); };
const proNota = (id, t, nivel) => { const m = $(id); if (m) { m.className = 'pf-nota' + (nivel ? ' ' + nivel : ''); m.textContent = t || ''; } };
async function asegurarContacto() {
  if (pro && pro.contacto) return pro.contacto;
  const p = perfilActual;
  const r = await msg('prospecto_guardar', { ...quien(), cliente_id: ($('pf-cli') && Number($('pf-cli').value)) || undefined, cargo: p.cargo || p.titular, empresa: p.empresa, ubicacion: p.ubicacion });
  if (!r || r.error || !r.contacto) throw new Error((r && r.error) || 'No se pudo guardar en Nova');
  pro = { ...(pro || {}), contacto: r.contacto, inscrito: r.inscrito || [], secuencias: (pro && pro.secuencias) || [] };
  return { ...r.contacto, _nuevo: !r.existia };
}
async function recargarPro() { const r = await pedirPro(); if (r && !r.error) pro = r; pintarProspecto(); }
async function proGuardar() {
  const b = $('pf-save'); b.disabled = true;
  try { const c = await asegurarContacto(); proMsg(c._nuevo === false ? 'Este prospecto ya estaba en Nova.' : 'Guardado en Nova. Ya lo puedes añadir a una secuencia.', 'ok'); _proSig = ''; pintarProspecto(); }
  catch (e) { proMsg(e.message, 'err'); b.disabled = false; }
}
function proElegir() {
  const box = $('pf-pick'); if (box.innerHTML) { box.innerHTML = ''; return; }
  const sec = (pro && pro.secuencias) || [];
  const cli = pro && pro.cliente && pro.cliente.nombre;
  const lista = (q) => {
    const f = sec.filter(s => !q || (s.nombre + ' ' + s.campana + ' ' + s.cliente).toLowerCase().includes(q.toLowerCase()));
    const fila = s => '<button class="it" data-id="' + s.id + '"><b>' + esc(s.nombre) + '</b><small>' + esc([s.campana, s.cliente].filter(Boolean).join(' · ')) + (s.estado === 'draft' ? ' · borrador' : s.estado === 'activa' ? '' : ' · ' + esc(s.estado)) + '</small></button>';
    const a = f.filter(s => s.del_cliente), o = f.filter(s => !s.del_cliente);
    return (a.length ? '<div class="sep">' + (cli ? 'Del cliente ' + esc(cli) : 'Del cliente de esta cuenta') + '</div>' + a.map(fila).join('') : '') + (o.length ? '<div class="sep">Otras secuencias</div>' + o.map(fila).join('') : '') + (!f.length ? '<div class="vacio" style="border:0">No hay secuencias que coincidan.</div>' : '');
  };
  box.innerHTML = '<div class="pf-pick"><input id="pf-q" placeholder="Buscar secuencia…" autocomplete="off"><div class="ls" id="pf-ls">' + lista('') + '</div></div>';
  $('pf-q').oninput = () => { $('pf-ls').innerHTML = lista($('pf-q').value.trim()); };
  $('pf-q').focus();
  $('pf-ls').onclick = async ev => {
    const it = ev.target.closest('.it'); if (!it) return;
    box.innerHTML = ''; proMsg('Añadiendo…', '');
    try {
      const c = await asegurarContacto();
      const r = await msg('prospecto_campana', { contact_id: c.id, sequence_id: Number(it.dataset.id) });
      if (r && r.ok) proMsg('✓ Añadido a «' + r.secuencia + '». FLOW lo trabajará con tus topes y horario.', 'ok');
      else proMsg((r && (r.motivo || r.error)) || 'No se pudo añadir.', 'warn');
      await recargarPro();
    } catch (e) { proMsg(e.message, 'err'); }
  };
}
async function proDato(campo, valor) {
  const nid = campo === 'email' ? 'pf-email-n' : 'pf-tel-n';
  try {
    const c = await asegurarContacto();
    const r = await msg('prospecto_datos', { contact_id: c.id, [campo]: valor });
    if (r && r.error) return proNota(nid, r.error, 'err');
    proNota(nid, valor ? '✓ Guardado' : '', 'ok'); if (campo === 'email' && valor) setTimeout(recargarPro, 6000);
  } catch (e) { proNota(nid, e.message, 'err'); }
}
async function proBuscarEmail() {
  const b = $('pf-fe'); if (b.disabled) return; b.disabled = true; b.textContent = 'Buscando…'; proNota('pf-email-n', 'Buscando con el buscador de Nova (puede tardar hasta un minuto)…', '');
  try {
    const c = await asegurarContacto();
    if (c.email) { proNota('pf-email-n', 'Ya tiene un email guardado.', 'warn'); return; }
    const r = await msg('prospecto_datos', { contact_id: c.id, accion: 'buscar_email' });
    if (!r || r.error) { proNota('pf-email-n', (r && r.error) || 'No se pudo buscar', 'err'); return; }
    for (let i = 0; i < 18; i++) {
      await new Promise(res => setTimeout(res, 4000));
      const q = await pedirPro();
      if (q && q.contacto && (q.contacto.email || q.contacto.email_status)) {
        pro = q; _proSig = '';
        if (q.contacto.email) { pintarProspecto(); return; }
        proNota('pf-email-n', 'No encontré un email fiable para esta persona. Si lo tienes, escríbelo.', 'warn'); return;
      }
    }
    proNota('pf-email-n', 'Sigue buscando en segundo plano; vuelve a abrir la ficha en un minuto.', 'warn');
  } catch (e) { proNota('pf-email-n', e.message, 'err'); }
  finally { const bb = $('pf-fe'); if (bb && bb.tagName === 'BUTTON') { bb.disabled = false; bb.textContent = 'Encontrar email'; } }
}
async function proBuscarTel() {
  try {
    const c = await asegurarContacto();
    const r = await msg('prospecto_datos', { contact_id: c.id, accion: 'buscar_telefono' });
    if (r && r.telefono) { $('pf-tel').value = r.telefono; proNota('pf-tel-n', 'Teléfono que Nova ya tenía de esta persona.', 'ok'); }
    else proNota('pf-tel-n', 'Nova aún no tiene un buscador de teléfonos conectado: escríbelo a mano si lo tienes.', 'warn');
  } catch (e) { proNota('pf-tel-n', e.message, 'err'); }
}
$('pro-body').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.classList.contains('pf-es')) proVincular(Number(b.dataset.id)); else if (b.id === 'pf-save') proGuardar(); else if (b.id === 'pf-camp') proElegir(); else if (b.id === 'pf-fe' && b.tagName === 'BUTTON') proBuscarEmail(); else if (b.id === 'pf-ft') proBuscarTel();
});
$('pro-body').addEventListener('change', ev => {
  if (ev.target.id === 'pf-email') proDato('email', ev.target.value.trim());
  else if (ev.target.id === 'pf-tel') proDato('telefono', ev.target.value.trim());
});
$('pro-body').addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.target.id === 'pf-email' || ev.target.id === 'pf-tel')) ev.target.blur(); });
$('t-pro').onclick = () => mostrarPestana('prospecto');
// LinkedIn cambia de perfil sin recargar la página: se sigue la pestaña activa y además se comprueba cada pocos segundos
const seguirPestana = () => setTimeout(() => refrescarPerfil(), 350);
chrome.tabs.onActivated.addListener(seguirPestana);
chrome.tabs.onUpdated.addListener((_id, info, t) => { if (t.active && (info.url || info.status === 'complete')) seguirPestana(); });
setInterval(() => { if (document.visibilityState === 'visible') refrescarPerfil(); }, 2000);
refrescarPerfil(true);

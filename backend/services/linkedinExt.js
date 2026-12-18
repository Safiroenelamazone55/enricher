'use strict';
// LinkedIn con extensión propia: Nova decide QUÉ acción toca y CUÁNDO; la extensión (instalada en el Chrome de cada
// cuenta) la ejecuta con la sesión de ese perfil y devuelve el resultado. Todos los límites se aplican AQUÍ, en el servidor,
// no en la extensión: una extensión modificada o con un error no puede saltárselos.
//
// Cifras por defecto = guía pública de lemlist (help.lemlist.com, leída 2026-11-23): 20 invitaciones/día, ~100/semana móvil,
// 30 mensajes/día, 30 visitas/día, 100 acciones/día en total, calentamiento +2 invitaciones/día desde 5, cuentas nuevas ~50
// acciones/día, tras una restricción: parar 48 h y reiniciar en 5. LinkedIn no publica sus límites: son estimaciones.
// Confirmado en la pantalla «Límites» de una cuenta real de lemlist (2026-11-23): visitas 30, invitaciones 20, mensajes 30, InMail 5,
// seguimientos 20, retiros de invitación 30, «me gusta» 30 — todos «en 24 h» (ventana móvil, no día natural). Su planificación de envío:
// 9:00–18:00, 5 de 7 días, una acción cada 20 min. Cifras PROPIAS (conservadoras): esperas de 5–20 min y el calentamiento de mensajes/visitas.
// Cuenta gratuita de LinkedIn: 3 invitaciones con nota por mes (guía de lemlist).
const crypto = require('crypto');
const { calendario } = require('./calendario');
const { ubicacionDe } = require('./calendario'), { locDe } = require('./ubicacion');

const DEF = {
  inv_dia: 20, inv_semana: 100, msg_dia: 30, vis_dia: 30, inmail_dia: 5, total_dia: 100, notas_mes_gratis: 3,
  ramp_activo: true, ramp_inicio: 5, ramp_paso: 2, ramp_dias: 14, total_nuevo: 50,
  react_dia: 30, follow_dia: 25, comment_dia: 12, hora_ini: 9, hora_fin: 18, dias: [1, 2, 3, 4, 5], gap_min: 300, gap_max: 1200, nota_max: 200, tz: 'America/Lima',
};
const TIPOS = ['invite', 'message', 'visit', 'inmail'];
const CHEQUEOS = ['check_connections', 'check_inbox', 'check_notifications'];   // lecturas que hace la extensión para detectar aceptaciones, respuestas e interacciones
const CHEQUEO_CADA_MIN = { check_connections: 60, check_inbox: 45, check_notifications: 180 };
// Actividad (alias ac) que prueba que se envió una invitación de LinkedIn: la de FLOW, una tarea manual hecha de un paso de tipo invitación, o «linkedin_connect».
const SQL_EVID_INVITE = `(ac.tipo='linkedin_connect' OR ac.nota LIKE 'Invitación de LinkedIn enviada%' OR (ac.nota ~ '^Paso [0-9]+' AND (${require('./metricas').PASO('st.accion').replace(/\ba\./g, 'ac.')}) IN ('invite','invite_nota')) OR ac.nota ~* '^Paso [0-9]+: .*(conexi|conect|invit|connect|solicitud)')`;
DEF.chequeos_dia = 30;   // «comprobaciones de red en 24 h»: el valor de la pantalla Límites de lemlist

// Configuración que viaja DESDE el servidor hacia la extensión (como hace lemlist): si LinkedIn cambia su página, se corrige aquí y
// las extensiones lo reciben solas, sin reinstalarlas. Los patrones de bloqueo son los que usa lemlist (leídos en su extensión).
const CONFIG = {
  v: 3,
  bandeja: { item: 'li.msg-conversation-listitem', nombre: '.msg-conversation-card__participant-names, .msg-conversation-listitem__participant-names', extracto: '.msg-conversation-card__message-snippet' },   // comprobado en una cuenta real el 2026-11-23
  textos: {
    connect: ['connect', 'conectar'], pending: ['pending', 'pendiente'], message: ['message', 'mensaje'],
    addNote: ['add a note', 'añadir una nota', 'agregar una nota'], send: ['send', 'enviar'],
    sendNoNote: ['send without a note', 'enviar sin nota'], more: ['more', 'más'],
    like: ['react like', 'like', 'recomendar', 'me gusta', 'reaccionar'], follow: ['follow', 'seguir'], following: ['following', 'siguiendo'], comment: ['comment', 'comentar'],
  },
  reacciones: { recomendar: ['react like', 'like', 'recomendar'], celebrar: ['celebrate', 'celebrar'], apoyar: ['support', 'apoyar'], me_encanta: ['love', 'me encanta'], interesante: ['insightful', 'interesante'] },
  selectores: {
    notaTextarea: 'textarea[name="message"], textarea#custom-message, .artdeco-modal textarea',
    cajaMensaje: 'div.msg-form__contenteditable[contenteditable="true"], div[role="textbox"][contenteditable="true"]',
    botonEnviarMensaje: 'button.msg-form__send-button',
    modal: '.artdeco-modal, [role="dialog"]',
  },
  deteccion: {
    urlPatterns: [
      { pattern: '/checkpoint/challenge/', pageType: 'captcha' },
      { pattern: '/checkpoint/lg/login-challenge-submit', pageType: 'identity-verification' },
      { pattern: '/flagship-web/login/login-restriction', pageType: 'login-restriction' },
    ],
    bodyPatterns: [
      { source: 'restricted your account until .+? because we detected the use of software that automates activity', flags: 'i', pageType: 'account-restricted' },
      { source: 'weekly invitation limit|límite semanal de invitaciones', flags: 'i', pageType: 'invitation-limit' },
    ],
  },
  chequeos: {
    check_connections: 'https://www.linkedin.com/mynetwork/invite-connect/connections/',
    check_inbox: 'https://www.linkedin.com/messaging/',
    check_notifications: 'https://www.linkedin.com/notifications/',
  },
};
// Versión mínima de la extensión para cada tipo de acción: una versión vieja que sabemos que falla NO debe gastar reintentos ni insistir sobre perfiles reales.
const EXT_MIN = { invite: '0.10.15', message: '0.10.4', inmail: '0.10.4', follow: '0.10.3', react: '0.10.3', comment: '0.10.3' };
const vNum = v => String(v || '0').split('.').map(x => parseInt(x, 10) || 0);
const vMenor = (a, b) => { const x = vNum(a), y = vNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
// Freno por tipo: si las últimas 3 acciones de ese tipo fallaron (o se omitieron por un motivo técnico) con la versión actual, se detiene ese tipo 6 h.
// Antes solo contaban los fallos «seguidos» de toda la cuenta y una visita buena los reseteaba, así que un fallo constante de invitaciones nunca frenaba nada.
const FRENO_H = 6, TRANSITORIAS_FRENO = new Set(['sin_boton_conectar', 'sin_boton_seguir', 'perfil_no_encontrado', 'sin_content_script', 'pagina_lenta']);
async function tipoFrenado(pool, a, tipo) {
  const { rows } = await pool.query(`SELECT estado, error, COALESCE(done_at, taken_at) AS t FROM li_actions
     WHERE account_id=$1 AND tipo=$2 AND estado IN ('done','failed','skipped') AND COALESCE(done_at, taken_at) > COALESCE($3::timestamptz, NOW() - INTERVAL '24 hours')
     ORDER BY COALESCE(done_at, taken_at) DESC LIMIT 3`, [a.id, tipo, a.ext_version_at]);
  if (rows.length < 3) return null;
  const mal = rows.every(r => r.estado === 'failed' || (r.estado === 'skipped' && TRANSITORIAS_FRENO.has(r.error)));
  if (!mal) return null;
  const falta = FRENO_H * 3600e3 - (Date.now() - new Date(rows[0].t).getTime());
  return falta > 0 ? { espera_s: Math.min(3600, Math.ceil(falta / 1000)), error: rows[0].error } : null;
}
const FALLOS_PAUSA = 3;          // fallos seguidos que pausan la cuenta (algo cambió o LinkedIn avisa)
const PAUSA_RESTRICCION_H = 48;  // tras una restricción / aviso de LinkedIn
const PAUSA_FALLOS_H = 24;
const TECNICOS = new Set(['tiempo_agotado', 'equipo_suspendido', 'sin_content_script', 'pagina_lenta', 'excepcion_extension']);   // el equipo/Chrome no respondió: NO es una señal de LinkedIn
const FALLOS_TECNICOS_PAUSA = 6, PAUSA_TECNICA_H = 2;
const TAKEN_TIMEOUT_MIN = 10;    // una acción «en curso» que no responde NUNCA se reintenta sola (podría haberse enviado)

const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const newToken = () => 'nvli_' + crypto.randomBytes(24).toString('hex');

// ── Hora local de la cuenta ──
function localParts(d, tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz || DEF.tz, hour12: false, weekday: 'short', hour: '2-digit', minute: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
  const dow = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return { dow, hour: (parseInt(p.hour, 10) % 24) + parseInt(p.minute, 10) / 60, ymd: `${p.year}-${p.month}-${p.day}` };
}
const daysBetween = (ymd1, ymd2) => Math.round((Date.parse(ymd2 + 'T00:00:00Z') - Date.parse(ymd1 + 'T00:00:00Z')) / 864e5);

// ── Huella: nada de rutinas idénticas día tras día ──
// Cada DÍA (estable durante ese día, distinto del siguiente) la cuenta tiene su propio perfil: cuánto hace (72–100 % de los topes),
// a qué hora arranca (hasta 45 min después de abrir el horario), cuándo termina (hasta 30 min antes) y una pausa de descanso a mediodía de 30–75 min.
const hrand = s => parseInt(crypto.createHash('md5').update(String(s)).digest('hex').slice(0, 8), 16) / 0x100000000;
function perfilDia(a, ymd) {
  const k = x => hrand(a.id + '|' + ymd + '|' + x);
  let ini = a.hora_ini + 0.75 * k('i'), fin = a.hora_fin - 0.5 * k('e');
  if (fin - ini < 1) { ini = a.hora_ini; fin = a.hora_fin; }
  let pausa = null;
  if (fin - ini >= 6) { const d = 0.5 + 0.75 * k('d'), s = 12 + 1.5 * k('p'); if (s > ini + 1 && s + d < fin - 1) pausa = [s, s + d]; }
  return { ini, fin, pausa, f: 0.72 + 0.28 * k('f') };
}
const fmtH = h => { const m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

// ── ¿Cuándo vuelve a abrir el horario de la cuenta? (para decirle a la persona a qué hora empieza) ──
function proximaVentana(a, now) {
  const dias = a.dias || DEF.dias, tz = a.tz, lp0 = localParts(now, tz);
  const enPausa = (pd, h) => !!(pd.pausa && h >= pd.pausa[0] && h < pd.pausa[1]);
  const dentro = p => { const pd = perfilDia(a, p.ymd); return dias.includes(p.dow) && p.hour >= pd.ini && p.hour < pd.fin && !enPausa(pd, p.hour); };
  const pd0 = perfilDia(a, lp0.ymd);
  if (dentro(lp0)) return { en_ventana: true, fin: pd0.fin, finTxt: fmtH(pd0.fin) };
  if (dias.includes(lp0.dow) && lp0.hour >= pd0.ini && lp0.hour < pd0.fin && enPausa(pd0, lp0.hour)) return { en_ventana: false, descanso: true, ts: new Date(now.getTime() + (pd0.pausa[1] - lp0.hour) * 3600e3).toISOString(), dia: 'hoy', hora: fmtH(pd0.pausa[1]), fin: pd0.fin, finTxt: fmtH(pd0.fin), tz };
  const DOW = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  for (let m = 15; m <= 8 * 24 * 60; m += 15) {
    const t = new Date(now.getTime() + m * 60000), p = localParts(t, tz);
    if (dentro(p)) { const pd = perfilDia(a, p.ymd), diff = daysBetween(lp0.ymd, p.ymd); return { en_ventana: false, ts: new Date(t.getTime() - (p.hour - pd.ini) * 3600e3).toISOString(), dia: diff === 0 ? 'hoy' : diff === 1 ? 'mañana' : DOW[p.dow], hora: fmtH(pd.ini), fin: pd.fin, finTxt: fmtH(pd.fin), tz }; }
  }
  return { en_ventana: false, sin_dias: true };
}
// Si una hora estimada cae dentro de la pausa de descanso de ese día, se mueve al final de la pausa (así las horas estimadas no prometen trabajo durante el descanso)
function saltarPausa(ms, a) {
  for (let i = 0; i < 3; i++) {
    const lp = localParts(new Date(ms), a.tz), pd = perfilDia(a, lp.ymd);
    if (pd.pausa && lp.hour >= pd.pausa[0] && lp.hour < pd.pausa[1]) ms += Math.ceil((pd.pausa[1] - lp.hour) * 3600e3) + 60e3; else break;
  }
  return ms;
}
// Lo que la persona ve en el panel cuando no hay nada que hacer AHORA: cuánto hay en cola, qué viene y cuándo empieza.
async function resumenCola(pool, a, now) {
  const [{ rows: [c] }, { rows: prox }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE tipo='visit')::int AS visit, COUNT(*) FILTER (WHERE tipo='invite')::int AS invite, COUNT(*) FILTER (WHERE tipo='message')::int AS message, COUNT(*) FILTER (WHERE tipo='inmail')::int AS inmail FROM li_actions WHERE account_id=$1 AND estado='queued' AND tipo IN ('visit','invite','message','inmail','react','follow','comment')`, [a.id]),
    pool.query(`SELECT q.sequence_id, q.tipo, TRIM(COALESCE(k.nombre,'')||' '||COALESCE(k.apellido,'')) AS nombre, q.slug FROM li_actions q LEFT JOIN lm_contacts k ON k.id=q.contact_id WHERE q.account_id=$1 AND q.estado='queued' AND q.tipo IN ('visit','invite','message','inmail','react','follow','comment') ORDER BY q.id LIMIT 10`, [a.id]),
  ]);
  let tzPrim = null;
  if (prox[0] && prox[0].sequence_id) { const { rows: [sq] } = await pool.query(`SELECT timezone FROM sequences WHERE id=$1`, [prox[0].sequence_id]); tzPrim = sq && sq.timezone || null; }
  const tzR = tzPrim || a.tz, aR = tzPrim ? { ...a, tz: tzPrim } : a, ptr = proximaVentana(aR, now);
  const gapS = Math.max(60, await mediaReparto(pool, aR, prox[0] ? prox[0].tipo : 'visit', false) || ((a.gap_min || 300) + (a.gap_max || 1200)) / 2);
  let t0 = Math.max(now.getTime(), a.proxima_accion_at ? new Date(a.proxima_accion_at).getTime() : 0);
  if (ptr && !ptr.en_ventana && ptr.ts) t0 = Math.max(t0, new Date(ptr.ts).getTime());
  const lpHoy = localParts(now, tzR), pdHoy = perfilDia(aR, lpHoy.ymd);
  let cur = t0;
  const proxEst = prox.map((r, i) => { cur = saltarPausa(cur, aR); const ts = new Date(cur), lp = localParts(ts, tzR); cur += gapS * 1000 * (0.85 + (i % 3) * 0.15); return { tipo: r.tipo, quien: r.nombre || r.slug, ts: ts.toISOString(), hoy: lp.ymd === lpHoy.ymd && lp.hour < pdHoy.fin }; });
  return { en_cola: c.n, por_tipo: { visit: c.visit, invite: c.invite, message: c.message, inmail: c.inmail }, proximas: proxEst, ventana: proximaVentana(tzPrim ? { ...a, tz: tzPrim } : a, now), topes: { inv: a.inv_dia, msg: a.msg_dia, vis: a.vis_dia } };
}

// ── Límites efectivos de HOY (calentamiento incluido) ──
function efectivos(a, now) {
  const lp = localParts(now, a.tz);
  const desde = a.ramp_desde ? (a.ramp_desde instanceof Date ? a.ramp_desde.toISOString() : String(a.ramp_desde)).slice(0, 10) : lp.ymd;
  const dia = Math.max(0, daysBetween(desde, lp.ymd));
  const calentando = !!a.ramp_activo && dia < a.ramp_dias;
  let inv = a.inv_dia, msg = a.msg_dia, vis = a.vis_dia, inmail = a.inmail_dia, total = a.total_dia;
  if (a.ramp_activo) {
    inv = Math.min(a.inv_dia, a.ramp_inicio + a.ramp_paso * dia);                       // 5, 7, 9 … hasta el tope (guía de lemlist)
    if (calentando) {
      total = Math.min(a.total_dia, DEF.total_nuevo);                                   // cuentas nuevas: ~50 acciones/día
      msg = Math.min(a.msg_dia, 8 + 2 * dia);                                           // cifra propia
      vis = Math.min(a.vis_dia, 10 + 2 * dia);
      inmail = Math.min(a.inmail_dia, 2 + dia);
    }
  }
  // El tope de HOY es un 72–100 % del configurado (distinto cada día): hacer exactamente el máximo todos los días es una huella muy clara.
  const pd = perfilDia(a, lp.ymd), esc = x => Math.max(1, Math.round(x * pd.f));
  return { inv: esc(inv), inv_semana: a.inv_semana, msg: esc(msg), vis: esc(vis), inmail: esc(inmail), react: esc(a.react_dia != null ? a.react_dia : DEF.react_dia), follow: esc(a.follow_dia != null ? a.follow_dia : DEF.follow_dia), comment: esc(a.comment_dia != null ? a.comment_dia : DEF.comment_dia), total: esc(total), dia, calentando, local: lp, perfil: pd };
}

// ── ¿Puede la cuenta hacer una acción de este tipo AHORA? ──
// hist: { inv_hoy, msg_hoy, vis_hoy, inmail_hoy, total_hoy, inv_semana, ultima: Date|null }
function evaluar(a, hist, tipo, now, rnd, conNota) {
  now = now || new Date(); rnd = typeof rnd === 'number' ? rnd : Math.random();
  if (a.estado === 'restringida' || a.estado === 'pausada' || a.estado === 'desconectada') {
    if (!(a.pausa_hasta && new Date(a.pausa_hasta) <= now && a.estado !== 'desconectada')) return { ok: false, motivo: 'cuenta_' + a.estado, espera_s: 600 };
  }
  if (a.pausa_hasta && new Date(a.pausa_hasta) > now) return { ok: false, motivo: 'pausa_hasta', espera_s: Math.min(3600, Math.ceil((new Date(a.pausa_hasta) - now) / 1000)) };
  const ef = efectivos(a, now), lp = ef.local;
  if (!(a.dias || DEF.dias).includes(lp.dow)) return { ok: false, motivo: 'dia_no_laborable', espera_s: 3600 };
  const pd = ef.perfil;
  if (lp.hour < pd.ini || lp.hour >= pd.fin) return { ok: false, motivo: 'fuera_de_horario', espera_s: 1800 };
  if (pd.pausa && lp.hour >= pd.pausa[0] && lp.hour < pd.pausa[1]) return { ok: false, motivo: 'pausa_descanso', espera_s: Math.max(60, Math.ceil((pd.pausa[1] - lp.hour) * 3600)) };
  const esCheck = String(tipo).startsWith('check_');
  if (!esCheck && hist.total_hoy >= ef.total) return { ok: false, motivo: 'tope_total_dia', espera_s: 3600 };
  const caps = esCheck ? [hist.chequeos_hoy || 0, DEF.chequeos_dia] :  { invite: [hist.inv_hoy, ef.inv], message: [hist.msg_hoy, ef.msg], visit: [hist.vis_hoy, ef.vis], inmail: [hist.inmail_hoy, ef.inmail], react: [hist.react_hoy, ef.react], follow: [hist.follow_hoy, ef.follow], comment: [hist.comment_hoy, ef.comment] }[tipo];
  if (!caps) return { ok: false, motivo: 'tipo_desconocido', espera_s: 0 };
  if (caps[0] >= caps[1]) return { ok: false, motivo: 'tope_' + tipo + '_dia', espera_s: 3600 };
  if (tipo === 'invite' && hist.inv_semana >= ef.inv_semana) return { ok: false, motivo: 'tope_invitaciones_semana', espera_s: 3600 };
  if (tipo === 'invite' && conNota && a.plan !== 'premium' && (hist.notas_mes || 0) >= DEF.notas_mes_gratis) return { ok: false, motivo: 'tope_notas_mes_cuenta_gratis', espera_s: 3600 };
  // Espera entre acciones: la hora de la próxima se SORTEA UNA SOLA VEZ al terminar la anterior (proxima_accion_at) y se respeta.
  // (Antes se volvía a sortear en cada sondeo: eso empujaba las acciones hacia el mínimo y las dejaba casi a intervalos regulares.)
  if (a.proxima_accion_at) {
    const t = new Date(a.proxima_accion_at);
    if (t > now) return { ok: false, motivo: 'espera_entre_acciones', espera_s: Math.ceil((t - now) / 1000) };
  } else if (hist.ultima) {
    const gap = a.gap_min + rnd * Math.max(0, a.gap_max - a.gap_min);
    const falta = gap - (now - new Date(hist.ultima)) / 1000;
    if (falta > 0) return { ok: false, motivo: 'espera_entre_acciones', espera_s: Math.ceil(falta) };
  }
  return { ok: true, ef };
}
// Segundos de espera hasta la próxima acción. Nunca un número redondo ni constante: uniforme entre el mínimo y el máximo de la cuenta,
// con un 12 % de «pausas largas» (como quien se distrae) y algo de ruido en segundos.
// «media» = lo que toca para REPARTIR el resto del tope del día en lo que queda de horario (así trabaja lemlist: ~1 acción cada 21 min, repartidas
// por toda la jornada y no en ráfagas al empezar). Alrededor de esa media se varía ±30 %, con alguna pausa larga y ruido en segundos.
function siguienteEspera(a, media) {
  const mn = Math.max(20, a.gap_min || 300), tope = Math.max(4 * (a.gap_max || 1200), mn);
  const m = Math.min(Math.max(media || ((a.gap_min || 300) + (a.gap_max || 1200)) / 2, mn), tope);
  let s = m * (0.7 + Math.random() * 0.6);
  if (Math.random() < 0.08) s *= 1.3 + Math.random() * 0.7;
  return Math.round(Math.max(mn, s) + (Math.random() * 2 - 1) * 17 + Math.random());
}
// Media de espera que reparte lo que falta del tope del día de ESE tipo de acción en lo que queda del horario de hoy.
async function mediaReparto(pool, a, tipo, sumaUna) {
  try {
    const ahora = new Date(), ef = efectivos(a, ahora), hist = await historial(pool, a, ahora);
    const usado = ({ invite: hist.inv_hoy, message: hist.msg_hoy, visit: hist.vis_hoy, inmail: hist.inmail_hoy, react: hist.react_hoy, follow: hist.follow_hoy, comment: hist.comment_hoy })[tipo], cap = ({ invite: ef.inv, message: ef.msg, visit: ef.vis, inmail: ef.inmail, react: ef.react, follow: ef.follow, comment: ef.comment })[tipo];
    if (usado == null || !cap) return 0;
    const pd = ef.perfil; let resto = pd.fin - ef.local.hour;
    if (pd.pausa && ef.local.hour < pd.pausa[1]) resto -= pd.pausa[1] - Math.max(ef.local.hour, pd.pausa[0]);   // el descanso no cuenta como tiempo de trabajo
    const restoDia = Math.max(0, resto) * 3600, quedan = Math.max(1, cap - usado - (sumaUna ? 1 : 0));
    return restoDia > 0 ? restoDia / quedan : 0;
  } catch (_) { return 0; }
}

// ── Enlaces de LinkedIn ──
function slugDe(url) {
  const m = String(url || '').trim().match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^\/?#\s]+)/i);
  if (!m) return null;
  let s; try { s = decodeURIComponent(m[1]); } catch (_) { s = m[1]; }
  return s.toLowerCase();
}
const urlDeSlug = s => 'https://www.linkedin.com/in/' + encodeURIComponent(s) + '/';

// ── Esquema ──
async function ensure(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS li_accounts (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, nombre TEXT NOT NULL DEFAULT '', outbound_client_id INTEGER,
    token_hash TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'pausada', motivo TEXT NOT NULL DEFAULT '', pausa_hasta TIMESTAMPTZ,
    modo TEXT NOT NULL DEFAULT 'asistido',
    inv_dia INTEGER NOT NULL DEFAULT 20, inv_semana INTEGER NOT NULL DEFAULT 100, msg_dia INTEGER NOT NULL DEFAULT 30, vis_dia INTEGER NOT NULL DEFAULT 30,
    inmail_dia INTEGER NOT NULL DEFAULT 5, total_dia INTEGER NOT NULL DEFAULT 100,
    ramp_activo BOOLEAN NOT NULL DEFAULT TRUE, ramp_inicio INTEGER NOT NULL DEFAULT 5, ramp_paso INTEGER NOT NULL DEFAULT 2, ramp_dias INTEGER NOT NULL DEFAULT 14, ramp_desde DATE,
    hora_ini REAL NOT NULL DEFAULT 9, hora_fin REAL NOT NULL DEFAULT 18, dias INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5}', tz TEXT NOT NULL DEFAULT 'America/Lima',
    gap_min INTEGER NOT NULL DEFAULT 300, gap_max INTEGER NOT NULL DEFAULT 1200, fallos_seguidos INTEGER NOT NULL DEFAULT 0,
    ultimo_visto TIMESTAMPTZ, ext_version TEXT NOT NULL DEFAULT '', li_nombre TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'gratis'`);
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS ext_version_at TIMESTAMPTZ`).catch(() => {});
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS plan_renovacion DATE`).catch(() => {});
  await pool.query(`ALTER TABLE li_accounts ALTER COLUMN inmail_dia SET DEFAULT 5, ALTER COLUMN gap_min SET DEFAULT 300, ALTER COLUMN gap_max SET DEFAULT 1200`);
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS li_slug TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS fallos_tecnicos INTEGER NOT NULL DEFAULT 0`);
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS proxima_accion_at TIMESTAMPTZ`);
  await pool.query(`CREATE TABLE IF NOT EXISTS li_ext_log (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, account_id INTEGER, nivel TEXT NOT NULL DEFAULT 'error', tipo TEXT NOT NULL DEFAULT '', msg TEXT NOT NULL DEFAULT '', ctx JSONB, version TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS li_ext_log_idx ON li_ext_log (user_id, created_at DESC)`);
  // Ajustes del panel de FLOW (Ajustes → Gestionar duplicados): uno por espacio de trabajo.
  await pool.query(`CREATE TABLE IF NOT EXISTS li_ext_prefs (user_id INTEGER PRIMARY KEY, dup_modo TEXT NOT NULL DEFAULT 'esta', dup_dias_on BOOLEAN NOT NULL DEFAULT FALSE, dup_dias INTEGER NOT NULL DEFAULT 30, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`ALTER TABLE li_actions ADD COLUMN IF NOT EXISTS snapshot TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE li_actions ADD COLUMN IF NOT EXISTS datos JSONB`);
  await pool.query(`ALTER TABLE sequences ADD COLUMN IF NOT EXISTS linkedin_auto BOOLEAN NOT NULL DEFAULT FALSE`).catch(() => {});
  await pool.query(`ALTER TABLE sequences ADD COLUMN IF NOT EXISTS li_plan TEXT NOT NULL DEFAULT 'gratis'`).catch(() => {});   // tipo de cuenta de LinkedIn de la campaña: 'gratis' | 'premium' (Premium / Sales Navigator: permite InMail)
  await pool.query(`ALTER TABLE li_actions ADD COLUMN IF NOT EXISTS params JSONB`).catch(() => {});
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS react_dia INTEGER NOT NULL DEFAULT 30`).catch(() => {});
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS follow_dia INTEGER NOT NULL DEFAULT 25`).catch(() => {});
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS comment_dia INTEGER NOT NULL DEFAULT 12`).catch(() => {});
  await pool.query(`ALTER TABLE li_accounts ADD COLUMN IF NOT EXISTS inmail_bloqueado_hasta TIMESTAMPTZ`).catch(() => {});
  // Modo de LinkedIn POR CAMPAÑA/SECUENCIA ('asistido' | 'auto'); antes era de la cuenta. Migración única: hereda 'auto' si la cuenta del cliente lo era.
  const { rows: [hadCol] } = await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_name='sequences' AND column_name='li_modo'`).catch(() => ({ rows: [] }));
  await pool.query(`ALTER TABLE sequences ADD COLUMN IF NOT EXISTS li_modo TEXT NOT NULL DEFAULT 'asistido'`).catch(() => {});
  if (!hadCol) await pool.query(`UPDATE sequences s SET li_modo='auto' WHERE s.linkedin_auto AND EXISTS (SELECT 1 FROM li_accounts a WHERE a.outbound_client_id = s.outbound_client_id AND a.modo='auto')`).catch(() => {});
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_li_accounts_token ON li_accounts (token_hash)`);
  // Perfil de LinkedIn con el que se trabaja a cada contacto (el que mandó la invitación / el que lo tiene conectado): los pasos siguientes salen del MISMO perfil
  await pool.query(`ALTER TABLE lm_contacts ADD COLUMN IF NOT EXISTS li_cuenta_id INTEGER`).catch(() => {});
  // Una misma cuenta de LinkedIn puede trabajar para varios clientes outbound: el principal sigue en li_accounts.outbound_client_id; los demás, aquí.
  await pool.query(`CREATE TABLE IF NOT EXISTS li_account_clients (account_id INTEGER NOT NULL REFERENCES li_accounts(id) ON DELETE CASCADE, outbound_client_id INTEGER NOT NULL REFERENCES outbound_clients(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (account_id, outbound_client_id))`);
  await pool.query(`CREATE INDEX IF NOT EXISTS li_account_clients_cli_idx ON li_account_clients (outbound_client_id)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS li_actions (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, account_id INTEGER NOT NULL REFERENCES li_accounts(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL, slug TEXT NOT NULL, url TEXT NOT NULL, contact_id INTEGER, sequence_id INTEGER, step_id INTEGER,
    nota TEXT NOT NULL DEFAULT '', texto TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'queued',
    error TEXT NOT NULL DEFAULT '', detalle TEXT NOT NULL DEFAULT '', not_before TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), taken_at TIMESTAMPTZ, done_at TIMESTAMPTZ)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS li_actions_acc_idx ON li_actions (account_id, estado, created_at)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS li_actions_slug_idx ON li_actions (user_id, slug, tipo)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS li_events (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, account_id INTEGER NOT NULL REFERENCES li_accounts(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL, slug TEXT NOT NULL DEFAULT '', detalle TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}

// ── Contadores (día local de la cuenta, y 7 días móviles para invitaciones) ──
async function historial(pool, a, now) {
  const { rows: [r] } = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE tipo='invite'  AND done_at > $2::timestamptz - INTERVAL '24 hours')::int
         + (SELECT COUNT(*) FROM li_events ev WHERE ev.account_id=$1 AND ev.tipo='invitacion_enviada' AND ev.created_at > $2::timestamptz - INTERVAL '24 hours')::int AS inv_hoy,
       COUNT(*) FILTER (WHERE tipo='message' AND done_at > $2::timestamptz - INTERVAL '24 hours')::int
         + (SELECT COUNT(*) FROM li_events ev WHERE ev.account_id=$1 AND ev.tipo='mensaje_enviado' AND ev.created_at > $2::timestamptz - INTERVAL '24 hours')::int AS msg_hoy,
       COUNT(*) FILTER (WHERE tipo='visit'   AND done_at > $2::timestamptz - INTERVAL '24 hours')::int AS vis_hoy,
       COUNT(*) FILTER (WHERE tipo='inmail'  AND done_at > $2::timestamptz - INTERVAL '24 hours')::int AS inmail_hoy,
       COUNT(*) FILTER (WHERE tipo='react'   AND done_at > $2::timestamptz - INTERVAL '24 hours')::int AS react_hoy,
       COUNT(*) FILTER (WHERE tipo='follow'  AND done_at > $2::timestamptz - INTERVAL '24 hours')::int AS follow_hoy,
       COUNT(*) FILTER (WHERE tipo='comment' AND done_at > $2::timestamptz - INTERVAL '24 hours')::int AS comment_hoy,
       COUNT(*) FILTER (WHERE tipo NOT LIKE 'check\_%' AND done_at > $2::timestamptz - INTERVAL '24 hours')::int AS total_hoy,
       COUNT(*) FILTER (WHERE tipo='invite' AND done_at > $2::timestamptz - INTERVAL '7 days')::int
         + (SELECT COUNT(*) FROM li_events ev WHERE ev.account_id=$1 AND ev.tipo='invitacion_enviada' AND ev.created_at > $2::timestamptz - INTERVAL '7 days')::int AS inv_semana,
       COUNT(*) FILTER (WHERE tipo='invite' AND nota <> '' AND done_at > $2::timestamptz - INTERVAL '30 days')::int AS notas_mes,
       COUNT(*) FILTER (WHERE tipo LIKE 'check\_%' AND done_at > $2::timestamptz - INTERVAL '24 hours')::int AS chequeos_hoy,
       MAX(COALESCE(done_at, taken_at)) AS ultima
     FROM li_actions WHERE account_id=$1 AND (estado='done' OR estado='taken')`, [a.id, now.toISOString()]);
  return r;
}

async function pausar(pool, accId, horas, estado, motivo, resetRamp) {
  await pool.query(
    `UPDATE li_accounts SET estado=$2, motivo=$3, pausa_hasta=NOW() + ($4 || ' hours')::interval,
       ramp_desde = CASE WHEN $5 THEN (NOW() AT TIME ZONE tz)::date ELSE ramp_desde END WHERE id=$1`,
    [accId, estado, motivo, String(horas), !!resetRamp]);
}

const normNombre = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const slugRegex = slug => '/in/' + String(slug || '').replace(/[^a-z0-9\-_%]/gi, '') + '/?$';
// «Ana Pérez ha visto tu perfil» / «Ana Pérez viewed your profile» → { nombre, tipo }
function parseNotificacion(txt) {
  const t = String(txt || '').replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.{3,70}?)\s+(viewed your profile|ha visto tu perfil|vio tu perfil|reacted to|(?:ha )?reaccion(?:[oó]|ado) a|replied to your|(?:ha )?respondi(?:[oó]|do) a tu|(?:ha )?contest(?:[oó]|ado) a? ?tu|commented on|(?:ha )?coment(?:[oó]|ado)|liked|le (?:ha )?gust(?:[oó]|ado)|(?:ha )?recomend(?:[oó]|ado)|loves|mentioned you|te (?:ha )?mencion(?:[oó]|ado)|accepted your invitation|(?:ha )?acept(?:[oó]|ado) tu invitaci[oó]n|started following you|(?:ha )?empez(?:[oó]|ado) a seguirte)/i);
  if (!m) return null;
  const x = m[2].toLowerCase(), resto = t.slice(m[0].length).toLowerCase();
  const tipo = /profile|perfil/.test(x) ? 'visita_perfil' : /follow|seguirte/.test(x) ? 'seguidor' : /accept|acept/.test(x) ? 'aceptada' : 'interaccion';
  const sobre = /^.{0,25}(comment|comentario)/.test(resto) ? 'tu comentario' : 'tu publicación';
  const detalle = tipo !== 'interaccion' ? '' : /replied|respondi|contest/.test(x) ? 'Contestó ' + sobre : /mention|mencion/.test(x) ? 'Te mencionó' : /^coment|comented|commented|ha coment/.test(x) ? 'Comentó una publicación' : 'Reaccionó a ' + sobre;
  return { nombre: m[1].trim(), tipo, detalle };
}

const ETQ_ACCION = { invite_nota: 'Invitación con nota', invite: 'Invitación sin nota', mensaje: 'Mensaje directo', inmail: 'InMail', follow: 'Seguir el perfil', comentario: 'Comentar una publicación', like: 'Reaccionar a una publicación', visita: 'Visitar el perfil' };
function mount(app, { pool, requireAuth, applyDisposition, addMembership, avanzarPaso }) {
  const aplicar = async (uid, cid, body) => { try { return applyDisposition ? await applyDisposition(uid, cid, body) : null; } catch (e) { console.error('[li] disposición', e.message); return null; } };
  const sendEngine = () => require('./sendEngine');
  const pausarInscripcion = async (a, motivo, nota) => {
    if (!a.contact_id || !a.sequence_id) return;
    const r = await pool.query(`UPDATE lm_contact_sequences SET estado='pausado', paused_reason=$4, pausa_dato=$5, pausa_revisada=NULL WHERE user_id=$1 AND contact_id=$2 AND sequence_id=$3 AND estado='activo'`, [a.user_id, a.contact_id, a.sequence_id, motivo, motivo === 'linkedin_sin_url' ? '' : null]);
    if (r.rowCount) await pool.query(`INSERT INTO activities (user_id, contact_id, tipo, nota, fecha, estado) VALUES ($1,$2,'pausa_secuencia',$3,NOW(),'hecha')`, [a.user_id, a.contact_id, nota]).catch(() => {});
  };
  // ── Reintento automático ante errores TÉCNICOS (distinto de cuando la persona responde o se pausa por decisión): hasta 3 reintentos, a las 2 h, ~20 h y ~24 h.
  // Solo se reintenta lo que es seguro: visitas, seguir, reaccionar e invitaciones (la extensión mira antes si ya está «Pendiente»/conectado y entonces no repite);
  // un mensaje/InMail/comentario solo si el fallo ocurrió ANTES de enviar. Si tras 3 reintentos sigue fallando, recién ahí se pausa para revisión humana.
  const REINTENTO_DEMORA_H = [2, 20, 24];
  const SEGUROS = new Set(['visit', 'follow', 'react', 'invite']);
  const ANTES_DE_ENVIAR = new Set(['sin_campo_mensaje', 'sin_boton_enviar', 'sin_ventana_invitacion', 'sin_boton_nota', 'sin_campo_nota', 'sin_content_script', 'pagina_lenta']);
  const OMITIDAS_TRANSITORIAS = new Set(['sin_boton_conectar', 'sin_boton_seguir', 'perfil_no_encontrado', 'sin_content_script', 'pagina_lenta']);
  async function reintentar(ac, error, esOmitida) {
    try {
      if (!ac.contact_id || !ac.sequence_id || !ac.step_id || String(ac.tipo).startsWith('check_')) return false;
      const ok = esOmitida ? OMITIDAS_TRANSITORIAS.has(error) : (SEGUROS.has(ac.tipo) || ANTES_DE_ENVIAR.has(error));
      if (!ok) return false;
      const { rows: [c] } = await pool.query(`SELECT COUNT(*)::int AS n FROM li_actions WHERE contact_id=$1 AND step_id=$2 AND estado IN ('failed','skipped')`, [ac.contact_id, ac.step_id]);
      const tec = TECNICOS.has(error), MIN_TEC = [10, 30, 60, 120, 240];
      const maxN = tec ? MIN_TEC.length : REINTENTO_DEMORA_H.length;
      if (c.n > maxN) return false;
      const minutos = tec ? MIN_TEC[c.n - 1] : REINTENTO_DEMORA_H[c.n - 1] * 60;
      await pool.query(`INSERT INTO li_actions (user_id, account_id, tipo, slug, url, contact_id, sequence_id, step_id, nota, texto, params, not_before)
        SELECT user_id, account_id, tipo, slug, url, contact_id, sequence_id, step_id, nota, texto, params, NOW() + ($2 || ' minutes')::interval FROM li_actions WHERE id=$1`, [ac.id, String(minutos)]);
      await nota(ac, `Reintento automático ${c.n}/${maxN} dentro de ${minutos >= 60 ? (minutos / 60) + ' h' : minutos + ' min'} (${error || 'error'}): no hace falta que hagas nada`);
      return true;
    } catch (e) { console.error('[li] reintentar', e.message); return false; }
  }
  // El texto de una invitación con nota / mensaje / InMail se vuelve a armar JUSTO al entregarlo con los datos más recientes del contacto y de su empresa
  // (antes quedaba fijo desde que se puso en cola, así que un nombre de empresa corregido después no se veía). Si el texto nuevo no cabe, se conserva el anterior.
  async function refrescarTexto(ac, cuenta) {
    try {
      if (!ac.step_id || !ac.contact_id || !['invite', 'message', 'inmail'].includes(ac.tipo)) return ac;
      const { rows: [e] } = await pool.query(`SELECT st.accion, st.plantilla, st.variants, st.variant_mode, st.variant_field, (SELECT sq.timezone FROM sequences sq WHERE sq.id=st.sequence_id) AS seq_timezone, k.id AS contact_id, k.nombre, k.apellido, k.cargo, k.empresa_nombre, k.ciudad, k.pais, k.linkedin, k.idioma, k.idiomas, k.company_id, NULLIF(TRIM(co.nombre), '') AS company_nombre
          FROM sequence_steps st JOIN lm_contacts k ON k.id=$2 LEFT JOIN lm_companies co ON co.id=k.company_id WHERE st.id=$1`, [ac.step_id, ac.contact_id]);
      if (!e) return ac;
      const se = sendEngine(), ctx = await se.attachCustom(pool, { ...e, user_id: ac.user_id }, ac.user_id);
      const v = se.pickVariant({ id: ac.step_id, plantilla: e.plantilla, variants: e.variants, variant_mode: e.variant_mode, variant_field: e.variant_field }, ctx);
      const texto = se.renderTemplate((v && v.cuerpo) || e.plantilla || '', ctx).replace(/<[^>]*>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      if (!texto) return ac;
      if (ac.tipo === 'invite') {
        if (e.accion !== 'invite_nota' || !ac.nota || texto === ac.nota || texto.length > (cuenta && cuenta.plan === 'premium' ? 300 : DEF.nota_max)) return ac;
        ac.nota = texto; await pool.query('UPDATE li_actions SET nota=$2 WHERE id=$1', [ac.id, texto]);
      } else if (texto !== ac.texto) { ac.texto = texto; await pool.query('UPDATE li_actions SET texto=$2 WHERE id=$1', [ac.id, texto]); }
      return ac;
    } catch (e) { console.error('[li] refrescarTexto', e.message); return ac; }
  }
  const nota = (a, texto) => a.contact_id ? pool.query(`INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,'nota','linkedin',$3,NOW(),'hecha')`, [a.user_id, a.contact_id, texto]).catch(() => {}) : null;

  // Avanza la inscripción tras un paso hecho. Caso especial: tras una invitación, si los pasos que siguen solo aplican a quien ACEPTA y aún no aceptó,
  // la inscripción NO termina: queda en espera (pausada: «esperando_aceptacion») y se reanuda sola cuando se detecta la aceptación.
  async function avanzar(ac) {
    const se = sendEngine();
    try {
      if (ac.tipo === 'invite') {
        const { rows: steps } = await pool.query(`SELECT id, dia, canal, espera_dias, cond, cond_step_id, conds, cond_dias FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [ac.sequence_id]);
        const cur = steps.findIndex(x => x.id === ac.step_id);
        const { rows: [k] } = await pool.query(`SELECT disposition, li_aceptado_at FROM lm_contacts WHERE id=$1`, [ac.contact_id]);
        const later = steps.slice(cur + 1);
        const eff = await se.nextEffIdx(pool, steps, { contact_id: ac.contact_id, disposition: k && k.disposition, li_aceptado_at: k && k.li_aceptado_at }, cur + 1, 'look');
        if (cur >= 0 && eff < 0 && later.some(x => x.cond === 'replied' || (x.conds || []).some(c => c && c.cond === 'replied')) && !(k && k.li_aceptado_at)) {
          await pool.query(`UPDATE lm_contact_sequences SET estado='pausado', paused_reason='esperando_aceptacion', paso_date=CURRENT_DATE WHERE user_id=$1 AND contact_id=$2 AND sequence_id=$3 AND estado='activo'`, [ac.user_id, ac.contact_id, ac.sequence_id]);
          return;
        }
      }
      await se.advancePastStep(pool, ac.user_id, ac.contact_id, ac.sequence_id, ac.step_id);
    } catch (e) { console.error('[li] avanzar', e.message); }
  }

  // ── Una cuenta de LinkedIn puede servir a varios clientes outbound (el principal + los de li_account_clients) ──
  const SQL_CTA = (al, p) => `(${al}.outbound_client_id=${p} OR EXISTS (SELECT 1 FROM li_account_clients lac WHERE lac.account_id=${al}.id AND lac.outbound_client_id=${p}))`;
  async function clientesDe(a) {
    const ids = a.outbound_client_id ? [a.outbound_client_id] : [];
    try { const { rows } = await pool.query(`SELECT outbound_client_id FROM li_account_clients WHERE account_id=$1 ORDER BY created_at, outbound_client_id`, [a.id]); rows.forEach(x => { if (!ids.includes(x.outbound_client_id)) ids.push(x.outbound_client_id); }); } catch (_) {}
    return ids;
  }
  async function clientesONull(a) { const c = await clientesDe(a); return c.length ? c : null; }
  // Guarda la lista de clientes de la cuenta: el primero es el principal. Solo se aceptan clientes del propio espacio.
  async function fijarClientes(accId, uid, lista) {
    const ids = [...new Set((lista || []).map(x => parseInt(x, 10)).filter(x => x > 0))];
    const { rows: ok } = ids.length ? await pool.query(`SELECT id FROM outbound_clients WHERE user_id=$1 AND id = ANY($2::int[])`, [uid, ids]) : { rows: [] };
    const validos = ids.filter(x => ok.some(o => o.id === x));
    const principal = validos[0] || null;
    await pool.query(`UPDATE li_accounts SET outbound_client_id=$2 WHERE id=$1 AND user_id=$3`, [accId, principal, uid]);
    await pool.query(`DELETE FROM li_account_clients WHERE account_id=$1`, [accId]);
    for (const x of validos.slice(1)) await pool.query(`INSERT INTO li_account_clients (account_id, outbound_client_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [accId, x]);
    return validos;
  }

  // Contactos que esta cuenta ha tocado en los últimos 60 días (para casar nombres de bandeja y notificaciones)
  // Incluye lo que FLOW envió Y lo que se hizo a mano desde una tarea de Nova (antes solo se veía lo de FLOW: las respuestas a invitaciones/mensajes manuales no se detectaban nunca).
  // `habla` = ya pudo escribirnos: aceptó la conexión o le enviamos un mensaje/InMail (guarda contra conversaciones viejas de alguien que no tiene que ver con la secuencia).
  async function contactosDeCuenta(a) {
    const { rows } = await pool.query(
      `SELECT k.id, k.nombre, k.apellido, k.linkedin, k.disposition,
              (k.li_aceptado_at IS NOT NULL OR EXISTS (SELECT 1 FROM li_actions m WHERE m.contact_id=k.id AND m.estado='done' AND m.tipo IN ('message','inmail'))
                 OR EXISTS (SELECT 1 FROM activities ma WHERE ma.contact_id=k.id AND ma.estado='hecha' AND ma.tipo='linkedin_msg' AND ma.fecha > NOW() - INTERVAL '60 days'
                              AND NOT (ma.nota LIKE 'Invitación de LinkedIn enviada%' OR ma.nota ~* '^Paso [0-9]+: .*(conexi|conect|invit|connect|solicitud)'))) AS habla
         FROM lm_contacts k
        WHERE k.user_id=$1 AND ($2::int[] IS NULL OR k.outbound_client_id = ANY($2::int[])) AND k.linkedin <> '' AND (
              EXISTS (SELECT 1 FROM li_actions x WHERE x.contact_id=k.id AND x.account_id=$3 AND x.estado='done' AND x.tipo IN ('invite','message','inmail') AND x.done_at > NOW() - INTERVAL '60 days')
           OR EXISTS (SELECT 1 FROM activities ac WHERE ac.contact_id=k.id AND ac.estado='hecha' AND ac.fecha > NOW() - INTERVAL '60 days' AND ac.tipo IN ('linkedin_msg','linkedin_connect')))`,
      [a.user_id, await clientesONull(a), a.id]);
    return rows.map(r => ({ ...r, full: normNombre([r.nombre, r.apellido].join(' ')) })).filter(r => r.full.includes(' '));
  }
  async function eventoNuevo(a, tipo, slug, detalle, dias) {
    const { rows } = await pool.query(`SELECT 1 FROM li_events WHERE account_id=$1 AND tipo=$2 AND slug=$3 AND detalle=$4 AND created_at > NOW() - ($5 || ' days')::interval LIMIT 1`, [a.id, tipo, slug || '', detalle || '', String(dias || 7)]);
    if (rows.length) return false;
    await pool.query(`INSERT INTO li_events (user_id, account_id, tipo, slug, detalle) VALUES ($1,$2,$3,$4,$5)`, [a.user_id, a.id, tipo, slug || '', String(detalle || '').slice(0, 500)]);
    return true;
  }

  const sales = require('./liSales')({ pool, aplicar, eventoNuevo, contactosDeCuenta, normNombre, evidInvite: SQL_EVID_INVITE });

  // Resultado de una lectura de la extensión: aceptaciones, respuestas, interacciones
  async function procesarChequeo(a, tipo, datos) {
    const out = { aceptadas: 0, respuestas: 0, interacciones: 0 };
    if (tipo === 'check_connections') {
      // La extensión manda {conexiones:[{slug, fecha:'YYYY-MM-DD'}]} (versión nueva) o solo {slugs:[…]} (anterior).
      const lista = Array.isArray(datos && datos.conexiones) ? datos.conexiones : (Array.isArray(datos && datos.slugs) ? datos.slugs.map(s => ({ slug: s })) : []);
      const mapa = new Map();
      for (const x of lista.slice(0, 300)) { const s = String((x && x.slug) || '').toLowerCase().trim(); if (s) mapa.set(s, /^\d{4}-\d{2}-\d{2}$/.test(String((x && x.fecha) || '')) ? x.fecha : null); }
      if (!mapa.size) return out;
      const tz = a.tz || DEF.tz;
      const { rows: todos } = await pool.query(`SELECT id, nombre, apellido, linkedin FROM lm_contacts WHERE user_id=$1 AND ($2::int[] IS NULL OR outbound_client_id = ANY($2::int[]))`, [a.user_id, await clientesONull(a)]);
      const porNombre = require('./liConexiones')(lista, todos, normNombre);
      // Candidatos: contactos de ESTE cliente que están en la lista de conexiones, sin aceptación registrada y con una invitación enviada
      // (por FLOW o a mano desde una tarea de Nova). Antes solo se miraban las que FLOW envió, y las demás no se detectaban nunca.
      const { rows } = await pool.query(
        `SELECT k.id, k.nombre, lower(split_part(split_part(regexp_replace(k.linkedin,'[?#].*$',''),'/in/',2),'/',1)) AS slug,
                (SELECT ((MIN(t)) AT TIME ZONE $4)::date::text FROM (
                    SELECT x.done_at AS t FROM li_actions x WHERE x.contact_id=k.id AND x.tipo='invite' AND x.estado='done'
                    UNION ALL
                    SELECT ac.fecha FROM activities ac WHERE ac.contact_id=k.id AND ac.estado='hecha' AND ${SQL_EVID_INVITE}) q) AS invitada
           FROM lm_contacts k
          WHERE k.user_id=$1 AND ($2::int[] IS NULL OR k.outbound_client_id = ANY($2::int[])) AND k.li_aceptado_at IS NULL
            AND lower(split_part(split_part(regexp_replace(k.linkedin,'[?#].*$',''),'/in/',2),'/',1)) = ANY($3::text[]) OR k.id = ANY($5::int[]) AND k.user_id=$1 AND k.li_aceptado_at IS NULL`,
        [a.user_id, await clientesONull(a), [...new Set([...mapa.keys()].flatMap(s => [s, encodeURIComponent(s).toLowerCase()]))], tz, [...porNombre.keys()]]);
      const hoy = localParts(new Date(), tz).ymd;
      const decod = s => { try { return decodeURIComponent(s); } catch (_) { return s; } };
      for (const r of rows) {
        if (!r.invitada) continue;                       // sin ninguna invitación enviada: ya era contacto, no es una aceptación
        const fecha = porNombre.get(r.id) || mapa.get(r.slug) || mapa.get(decod(r.slug)) || null;          // día en que se conectaron (si la página lo dice)
        if (fecha && fecha < r.invitada) continue;       // se conectaron ANTES de invitarla: no aceptó nuestra invitación
        const historico = !!fecha && daysBetween(fecha, hoy) > 1;   // detectado tarde: se registra con su fecha real, sin re-enrutar la secuencia
        await eventoNuevo(a, 'aceptada', r.slug || 'c:' + r.id, 'conexión aceptada');
        out.aceptadas++;
        await aplicar(a.user_id, r.id, { cuenta_id: a.id, disposition: 'aceptado', canal: 'linkedin', nota: 'Detectado automáticamente en tu lista de conexiones de LinkedIn' + (fecha ? ' (conectaron el ' + fecha + ')' : ''), fecha: fecha || undefined, historico });
      }
      console.log(`[li] conexiones cuenta ${a.id}: ${mapa.size} leídas, ${lista.filter(x => x && x.nombre).length} con nombre, ${rows.length} por registrar, ${out.aceptadas} aceptadas`);
    } else if (tipo === 'check_inbox') {
      const conv = (Array.isArray(datos && datos.conversaciones) ? datos.conversaciones : []).slice(0, 60);
      // Una respuesta es una conversación cuyo ÚLTIMO mensaje es de la otra persona. Ya NO se exige que esté «sin leer»: si abrías el mensaje
      // en LinkedIn antes de que FLOW lo leyera (o desde el celular), quedaba marcado como leído y nunca se registraba.
      const nuevos = conv.filter(c => c && c.nombre && !c.propio && String(c.extracto || '').trim());
      const mios = conv.filter(c => c && c.nombre && c.propio && String(c.extracto || '').trim());
      if (!nuevos.length && !mios.length) return out;
      const cts = await contactosDeCuenta(a);
      for (const c of mios) {   // tu contestación a una respuesta suya: queda en la ficha y la tarea «Revisar respuesta» se da por hecha
        const n = normNombre(c.nombre), k = cts.find(x => x.full === n);
        if (k) await sales.contestadaClasica(a, k, String(c.extracto).slice(0, 300));
      }
      const GESTIONADO = new Set(['respondio', 'interesado', 'mas_adelante', 'reunion', 'derivado', 'no_es_persona', 'no_interesado', 'no_califica', 'no_contactar']);
      for (const c of nuevos) {
        const n = normNombre(c.nombre), k = cts.find(x => x.full === n);
        if (!k || !k.habla) continue;
        if (GESTIONADO.has(k.disposition || '')) continue;   // ya lo marcaste tú (o ya respondió): no se pisa su estado
        const extracto = String(c.extracto || '').slice(0, 300);
        const clase = require('./metricas').clasificaMensajeLi(extracto);
        if (clase === 'aceptacion') continue;   // aviso de conexión aceptada: la aceptación se detecta en la lista de conexiones
        if (clase === 'interaccion') {          // reaccionó a tu mensaje: es interacción, no respuesta (no pausa ni cambia el estado)
          if (!(await eventoNuevo(a, 'interaccion', slugDe(k.linkedin) || '', extracto, 3650))) continue;
          out.interacciones++;
          await pool.query(`INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,'interaccion','linkedin',$3,NOW(),'hecha')`, [a.user_id, k.id, 'Reaccionó a tu mensaje de LinkedIn: «' + extracto.slice(0, 160) + '»']).catch(() => {});
          continue;
        }
        if (!(await eventoNuevo(a, 'respuesta', slugDe(k.linkedin) || '', extracto || 'respuesta', 3650))) continue;   // una vez por mensaje, para siempre
        out.respuestas++;
        await aplicar(a.user_id, k.id, { disposition: 'respondio', canal: 'linkedin', nota: 'Respondió por LinkedIn' + (extracto ? ': «' + extracto.slice(0, 200) + '»' : '') });
      }
    } else if (tipo === 'check_notifications') {
      const items = (Array.isArray(datos && datos.items) ? datos.items : []).slice(0, 60).map(i => parseNotificacion(i && i.texto)).filter(Boolean);
      if (!items.length) return out;
      const cts = await contactosDeCuenta(a);
      for (const it of items) {
        const k = cts.find(x => x.full === normNombre(it.nombre));
        if (!k) continue;
        const slug = slugDe(k.linkedin) || '';
        if (!(await eventoNuevo(a, it.tipo, slug, it.nombre + ' · ' + it.tipo + (it.detalle ? ' · ' + it.detalle : '')))) continue;
        out.interacciones++;
        if (it.tipo === 'aceptada') await aplicar(a.user_id, k.id, { cuenta_id: a.id, disposition: 'aceptado', canal: 'linkedin', nota: 'Detectado en las notificaciones de LinkedIn' });
        else await pool.query(`INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,'interaccion','linkedin',$3,NOW(),'hecha')`, [a.user_id, k.id, it.tipo === 'visita_perfil' ? 'Visitó tu perfil de LinkedIn' : it.tipo === 'seguidor' ? 'Empezó a seguirte en LinkedIn' : (it.detalle || 'Interactuó contigo') + ' en LinkedIn']).catch(() => {});
      }
    }
    return out;
  }

  // Cada minuto: (1) encola las lecturas de detección y (2) convierte en acciones los pasos de LinkedIn de las secuencias automáticas
  async function puenteTick() {
    try {
      // (2a) Limpieza: acciones en cola de una inscripción que ya no está activa
      await pool.query(`UPDATE li_actions x SET estado='cancelled', detalle='La secuencia ya no está activa para esta persona' WHERE x.estado='queued' AND x.sequence_id IS NOT NULL AND x.contact_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id AND s.estado='activa' WHERE cs.contact_id=x.contact_id AND cs.sequence_id=x.sequence_id AND cs.estado='activo')`);
      // Quien lleva 21 días sin aceptar la invitación sale de la secuencia (la espera no es eterna)
      await pool.query(`UPDATE lm_contact_sequences SET estado='terminado', paused_reason='' WHERE estado='pausado' AND paused_reason='esperando_aceptacion' AND paso_date < CURRENT_DATE - 21`);
      // (1) Lecturas de detección, solo en cuentas conectadas y activas, y solo si hay algo que esperar
      const { rows: cuentas } = await pool.query(`SELECT * FROM li_accounts WHERE estado='activa' AND ultimo_visto > NOW() - INTERVAL '10 minutes'`);
      // Clientes que apagaron «Detectar aceptaciones y respuestas» en TODAS sus campañas vigentes (la detección va por cuenta, no por modo de ejecución)
      const { rows: sinDet } = await pool.query(`SELECT outbound_client_id FROM campaigns WHERE outbound_client_id IS NOT NULL AND estado NOT IN ('cerrada','archivada') GROUP BY outbound_client_id HAVING bool_and(COALESCE(config->'planificacion'->>'li_detectar','true') = 'false')`);
      const sinDetSet = new Set(sinDet.map(r => r.outbound_client_id));
      for (const a of cuentas) {
        { const cs0 = await clientesDe(a); if (cs0.length && cs0.every(x => sinDetSet.has(x))) continue; }
        for (const t of CHEQUEOS) {
          // Las lecturas de control (conexiones, bandeja, notificaciones) tampoco van a intervalos fijos: pasado el 70 % del período se
          // dispara con una probabilidad por minuto, así llegan en momentos distintos cada vez.
          const { rows: [ya] } = await pool.query(`SELECT 1 FROM li_actions WHERE account_id=$1 AND tipo=$2 AND (estado IN ('queued','taken') OR created_at > NOW() - ($3 || ' minutes')::interval) LIMIT 1`, [a.id, t, String(Math.round(CHEQUEO_CADA_MIN[t] * 0.7))]);
          if (ya) continue;
          if (Math.random() > Math.min(1, 1 / (CHEQUEO_CADA_MIN[t] * 0.3))) continue;
          const filtro = t === 'check_connections' ? `tipo='invite'` : t === 'check_inbox' ? `tipo IN ('invite','message','inmail')` : `tipo IN ('invite','message','inmail')`;
          let { rows: [hay] } = await pool.query(`SELECT 1 FROM li_actions WHERE account_id=$1 AND estado='done' AND ${filtro} AND done_at > NOW() - INTERVAL '45 days' LIMIT 1`, [a.id]);
          if (!hay && t === 'check_connections') {
            // invitaciones enviadas a mano (tarea hecha en Nova) que aún no figuran como aceptadas
            ({ rows: [hay] } = await pool.query(`SELECT 1 FROM activities ac JOIN lm_contacts k ON k.id=ac.contact_id WHERE k.user_id=$1 AND ($2::int[] IS NULL OR k.outbound_client_id = ANY($2::int[])) AND k.li_aceptado_at IS NULL AND ac.estado='hecha' AND ac.fecha > NOW() - INTERVAL '45 days' AND ${SQL_EVID_INVITE} LIMIT 1`, [a.user_id, await clientesONull(a)]));
          }
          if (!hay && t !== 'check_connections') {
            // Bandeja y notificaciones también deben mirarse cuando se trabaja a mano: invitaciones/mensajes de LinkedIn hechos desde una tarea de Nova en los últimos 45 días
            ({ rows: [hay] } = await pool.query(`SELECT 1 FROM activities ac JOIN lm_contacts k ON k.id=ac.contact_id WHERE k.user_id=$1 AND ($2::int[] IS NULL OR k.outbound_client_id = ANY($2::int[])) AND ac.estado='hecha' AND ac.fecha > NOW() - INTERVAL '45 days' AND ac.tipo IN ('linkedin_msg','linkedin_connect') LIMIT 1`, [a.user_id, await clientesONull(a)]));
          }
          if (!hay) continue;
          await pool.query(`INSERT INTO li_actions (user_id, account_id, tipo, slug, url) VALUES ($1,$2,$3,'-',$4)`, [a.user_id, a.id, t, CONFIG.chequeos[t]]);
        }
      }
      // (2b) Pasos de LinkedIn de secuencias con «LinkedIn automático»
      const { rows: pend } = await pool.query(`
        SELECT cs.id AS enr_id, cs.user_id, cs.contact_id, cs.sequence_id, cs.paso, s.drip_per_day, s.timezone AS seq_tz, s.outbound_client_id, s.campaign_id, s.send_days, s.nombre AS seq_nombre,
               st.id AS step_id, st.accion, st.plantilla, st.asunto, st.post_dias, st.reaccion, s.li_plan, st.variants, st.variant_mode, st.variant_field, st.canal, st.cond, st.cond_step_id, st.conds, st.cond_dias, s.festivos,
               k.nombre, k.apellido, k.cargo, k.empresa_nombre, k.ciudad, k.pais, k.region, k.linkedin, k.idioma, k.idiomas, k.company_id, k.disposition, k.li_aceptado_at,
               (SELECT c.pais FROM lm_companies c WHERE c.id=k.company_id) AS uco_pais, (SELECT c.region FROM lm_companies c WHERE c.id=k.company_id) AS uco_region, (SELECT c.ciudad FROM lm_companies c WHERE c.id=k.company_id) AS uco_ciudad
          FROM lm_contact_sequences cs
          JOIN sequences s ON s.id = cs.sequence_id AND s.estado = 'activa' AND s.linkedin_auto
          JOIN lm_contacts k ON k.id = cs.contact_id
          LEFT JOIN lm_custom_field_labels pfl ON pfl.user_id = cs.user_id AND pfl.entity = 'contact' AND lower(trim(pfl.label)) = 'prioridad'
          JOIN LATERAL (SELECT * FROM sequence_steps ss WHERE ss.sequence_id = cs.sequence_id ORDER BY ss.dia ASC, ss.orden ASC, ss.id ASC OFFSET GREATEST(cs.paso - 1, 0) LIMIT 1) st ON TRUE
         WHERE cs.estado = 'activo' AND (cs.next_action_at IS NULL OR cs.next_action_at <= NOW()) AND st.canal = 'linkedin'
           AND st.accion IN ('invite_nota','invite','mensaje','visita','like','follow','comentario','inmail')
           AND NOT EXISTS (SELECT 1 FROM li_actions a WHERE a.contact_id = cs.contact_id AND a.step_id = st.id AND a.estado <> 'cancelled')   -- una acción cancelada (p. ej. al pausar la campaña) no cuenta: al reanudar, el paso vuelve a la cola
         ORDER BY (cs.paso > 1) DESC, (CASE lower(trim(COALESCE(NULLIF(CASE pfl.field_key WHEN 'campo1' THEN k.campo1 WHEN 'campo2' THEN k.campo2 WHEN 'campo3' THEN k.campo3 WHEN 'campo4' THEN k.campo4 WHEN 'campo5' THEN k.campo5 WHEN 'campo6' THEN k.campo6 WHEN 'campo7' THEN k.campo7 WHEN 'campo8' THEN k.campo8 WHEN 'campo9' THEN k.campo9 WHEN 'campo10' THEN k.campo10 END, ''), k.contact_priority, ''))) WHEN 'alta' THEN 0 WHEN 'media' THEN 1 WHEN 'baja' THEN 2 ELSE 3 END) ASC, cs.next_action_at ASC NULLS FIRST LIMIT 40`);
      const se = sendEngine();
      const cupoEntrada = new Map();   // «contactos que entran por día» (drip): cuántos del primer paso caben todavía hoy en cada secuencia
      for (const e of pend) {
        if (calendario({ festivos: e.festivos, timezone: e.seq_tz }, locDe(e)).feriadoHoy()) continue;   // festivo donde está su empresa: no se encola
        if (await sendEngine().aunNoToca(pool, e.sequence_id, e.enr_id)) continue;   // nada sale antes de la espera que marca la secuencia
        if (e.paso <= 1 && e.drip_per_day > 0) {
          const ck = e.sequence_id + ':' + e.step_id;
          if (!cupoEntrada.has(ck)) {
            const { rows: [u] } = await pool.query(`SELECT COUNT(*)::int AS n FROM li_actions WHERE sequence_id=$1 AND step_id=$2 AND (estado IN ('queued','taken') OR (estado='done' AND done_at >= ((NOW() AT TIME ZONE $3)::date::timestamp AT TIME ZONE $3)))`, [e.sequence_id, e.step_id, e.seq_tz || 'America/Lima']).catch(() => ({ rows: [{ n: 0 }] }));
            cupoEntrada.set(ck, e.drip_per_day - u.n);
          }
          if (cupoEntrada.get(ck) <= 0) continue;
          cupoEntrada.set(ck, cupoEntrada.get(ck) - 1);
        }
        // ¿El paso aplica a esta persona (condición de aceptó / respondió)? Si no, se salta
        if (!(await se.condMatch(pool, { cond: e.cond, cond_step_id: e.cond_step_id, conds: e.conds || [], cond_dias: e.cond_dias || 0 }, { contact_id: e.contact_id, disposition: e.disposition, li_aceptado_at: e.li_aceptado_at }, 'exec'))) { await se.advancePastStep(pool, e.user_id, e.contact_id, e.sequence_id, e.step_id); continue; }
        if (e.accion === 'comentario' && !process.env.ANTHROPIC_API_KEY) continue;   // sin clave de IA: se hace a mano (la secuencia muestra el aviso)
        if (e.accion === 'inmail' && e.li_plan !== 'premium') continue;              // campaña con cuenta gratuita: InMail a mano
        const slug = slugDe(e.linkedin);
        if (!slug) { await pausarInscripcion(e, 'linkedin_sin_url', 'Secuencia pausada: este contacto no tiene un enlace de LinkedIn válido.'); continue; }
        const { rows: cuentasC } = await pool.query(`SELECT a.*, (SELECT COUNT(*) FROM li_actions q WHERE q.account_id=a.id AND q.estado='queued')::int AS cola FROM li_accounts a WHERE a.user_id=$1 AND ${SQL_CTA('a', '$2')} AND a.estado IN ('activa','pausada')
           AND (NOT EXISTS (SELECT 1 FROM campaign_senders c1 WHERE c1.campaign_id=$3 AND c1.tipo='linkedin') OR EXISTS (SELECT 1 FROM campaign_senders c2 WHERE c2.campaign_id=$3 AND c2.tipo='linkedin' AND c2.ref_id=a.id AND c2.activo))
         ORDER BY (a.id = (SELECT li_cuenta_id FROM lm_contacts WHERE id=$4)) DESC NULLS LAST,
                  EXISTS (SELECT 1 FROM li_actions d WHERE d.account_id=a.id AND d.contact_id=$4 AND d.estado='done') DESC, cola ASC LIMIT 1`, [e.user_id, e.outbound_client_id || 0, e.campaign_id || 0, e.contact_id]);
        if (!cuentasC.length) continue;   // sin cuenta ligada a este cliente: el paso sigue siendo manual
        const acc = cuentasC[0];
        // Un mensaje solo puede salir del perfil que tiene conectado a la persona: si ese perfil no está disponible (restringido, desconectado), el paso espera en vez de salir de otro perfil
        { const { rows: [asig] } = await pool.query(`SELECT li_cuenta_id AS id FROM lm_contacts WHERE id=$1`, [e.contact_id]);
          if (asig && asig.id && asig.id !== acc.id && (tipo_de(e) === 'message' || tipo_de(e) === 'inmail')) continue;
          if (asig && !asig.id) await pool.query(`UPDATE lm_contacts SET li_cuenta_id=$2 WHERE id=$1 AND li_cuenta_id IS NULL`, [e.contact_id, acc.id]); }
        if (e.accion === 'inmail' && acc.inmail_bloqueado_hasta && new Date(acc.inmail_bloqueado_hasta) > new Date()) continue;   // sin créditos / suscripción vencida: InMail a mano mientras dure el bloqueo
        const { rows: ex } = await pool.query(`SELECT 1 FROM lm_exclusions WHERE user_id=$1 AND linkedin_slug=$2 AND (scope='global' OR (scope='cliente' AND outbound_client_id=$3)) LIMIT 1`, [e.user_id, slug, e.outbound_client_id || 0]).catch(() => ({ rows: [] }));
        if (ex.length) { await pausarInscripcion(e, 'disposition_no_contactar', 'Secuencia pausada: la persona está en tus exclusiones.'); continue; }
        const tipo = e.accion === 'mensaje' ? 'message' : e.accion === 'visita' ? 'visit' : e.accion === 'like' ? 'react' : e.accion === 'follow' ? 'follow' : e.accion === 'comentario' ? 'comment' : e.accion === 'inmail' ? 'inmail' : 'invite';
        let texto = '', params = null, urlAccion = urlDeSlug(slug);
        if (tipo === 'react' || tipo === 'comment') { params = { post_dias: e.post_dias || 0 }; urlAccion = urlDeSlug(slug) + 'recent-activity/all/'; }
        if (tipo === 'react') texto = e.reaccion || '';
        if (tipo === 'comment') {
          const ctx0 = await se.attachCustom(pool, { ...e, contact_id: e.contact_id, user_id: e.user_id }, e.user_id);
          params.prompt = se.renderTemplate(e.plantilla || '', ctx0).replace(/<[^>]*>/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, 6000);
        }
        if (tipo === 'message' || tipo === 'invite' || tipo === 'inmail') {
          const ctx = await se.attachCustom(pool, { ...e, contact_id: e.contact_id, user_id: e.user_id }, e.user_id);
          const v = se.pickVariant({ id: e.step_id, plantilla: e.plantilla, variants: e.variants, variant_mode: e.variant_mode, variant_field: e.variant_field }, ctx);
          texto = se.renderTemplate((v && v.cuerpo) || e.plantilla || '', ctx).replace(/<[^>]*>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
          if ((tipo === 'message' || tipo === 'inmail') && !texto) { await pausarInscripcion(e, 'linkedin_sin_texto', 'Secuencia pausada: el paso de mensaje de LinkedIn no tiene texto.'); continue; }
          if (tipo === 'invite' && e.accion === 'invite_nota' && texto.length > (acc.plan === 'premium' ? 300 : DEF.nota_max)) { await pausarInscripcion(e, 'linkedin_nota_larga', `Secuencia pausada: la nota de la invitación mide ${texto.length} caracteres y el máximo es ${acc.plan === 'premium' ? 300 : DEF.nota_max}.`); continue; }
        }
        await pool.query(
          `INSERT INTO li_actions (user_id, account_id, tipo, slug, url, contact_id, sequence_id, step_id, nota, texto, params) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
          [e.user_id, acc.id, tipo, slug, urlAccion, e.contact_id, e.sequence_id, e.step_id, tipo === 'invite' && e.accion === 'invite_nota' ? texto : (tipo === 'inmail' ? String(e.asunto || '').slice(0, 200) : ''), (tipo === 'message' || tipo === 'inmail') ? texto : (tipo === 'react' ? texto : ''), params ? JSON.stringify(params) : null]);
      }
    } catch (e) { console.error('[li] puente', e.message); }
  }
  // Con dos o más perfiles en un cliente, cada contacto se trabaja SIEMPRE desde el mismo perfil (invitación, mensajes siguientes, respuestas).
  // Se reparte en proporción al tope diario de invitaciones de cada perfil (el nuevo, que sube poco a poco, recibe menos). Quien ya aceptó queda con el perfil más antiguo.
  async function asignarPerfiles() {
    try {
      const { rows: clientes } = await pool.query(`SELECT DISTINCT cid AS id FROM (SELECT outbound_client_id AS cid FROM li_accounts WHERE estado='activa' AND outbound_client_id IS NOT NULL) t`);
      for (const c of clientes) {
        const { rows: cuentas } = await pool.query(`SELECT a.* FROM li_accounts a WHERE a.estado='activa' AND ${SQL_CTA('a', '$1')} ORDER BY a.created_at, a.id`, [c.id]);
        if (cuentas.length < 2) continue;
        const ids = cuentas.map(a => a.id), now = new Date();
        const peso = new Map(cuentas.map(a => [a.id, Math.max(1, Number((efectivos(a, now) || {}).inv) || 1)]));
        await pool.query(`UPDATE lm_contacts SET li_cuenta_id=$2 WHERE outbound_client_id=$1 AND li_cuenta_id IS NULL AND li_aceptado_at IS NOT NULL`, [c.id, ids[0]]);
        const { rows: nuevos } = await pool.query(
          `SELECT DISTINCT k.id FROM lm_contacts k JOIN lm_contact_sequences cs ON cs.contact_id=k.id AND cs.estado IN ('activo','pausado')
            WHERE k.outbound_client_id=$1 AND k.li_cuenta_id IS NULL AND k.linkedin <> '' AND COALESCE(k.disposition,'') NOT IN ('no_califica','no_contactar','no_interesado')
              AND EXISTS (SELECT 1 FROM sequence_steps st WHERE st.sequence_id=cs.sequence_id AND st.canal='linkedin') ORDER BY k.id LIMIT 500`, [c.id]);
        if (!nuevos.length) continue;
        const { rows: act } = await pool.query(`SELECT li_cuenta_id AS id, COUNT(*)::int AS n FROM lm_contacts WHERE outbound_client_id=$1 AND li_cuenta_id = ANY($2::int[]) GROUP BY 1`, [c.id, ids]);
        const cuenta = new Map(ids.map(id => [id, (act.find(x => x.id === id) || {}).n || 0]));
        const por = new Map(ids.map(id => [id, []]));
        for (const k of nuevos) {
          let mejor = ids[0], mv = Infinity;
          for (const id of ids) { const v = (cuenta.get(id) + 1) / peso.get(id); if (v < mv) { mv = v; mejor = id; } }
          cuenta.set(mejor, cuenta.get(mejor) + 1); por.get(mejor).push(k.id);
        }
        for (const [id, lista] of por) if (lista.length) await pool.query(`UPDATE lm_contacts SET li_cuenta_id=$2 WHERE id = ANY($1::int[]) AND li_cuenta_id IS NULL`, [lista, id]);
      }
    } catch (e) { console.error('[li] asignar perfiles', e.message); }
  }
  // Desactivado a pedido de Jenny (2026-12-15): Nova NO asigna perfil; ella usa el que tenga disponible y el perfil de cada contacto se registra al detectar lo que se hizo.
  // setInterval(asignarPerfiles, 5 * 60 * 1000).unref();
  const tipo_de = e => e.accion === 'mensaje' ? 'message' : e.accion === 'inmail' ? 'inmail' : '';
  setInterval(puenteTick, 60 * 1000).unref();
  ensure(pool).catch(e => console.error('[li] esquema', e.message));
  const num = (v, d, mn, mx) => { const n = Number(v); return Number.isFinite(n) ? Math.min(mx, Math.max(mn, Math.round(n))) : d; };
  const publica = a => { const { token_hash, ...r } = a; return r; };

  // ───────── Lado Nova (sesión web) ─────────
  app.get('/api/li/renovaciones', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(`SELECT a.id, a.nombre, a.outbound_client_id AS cliente_id, a.plan, a.plan_renovacion::text AS f, oc.nombre AS cliente
          FROM li_accounts a LEFT JOIN outbound_clients oc ON oc.id=a.outbound_client_id WHERE a.user_id=$1 AND a.plan_renovacion IS NOT NULL`, [req.workspaceOwnerId]);
      const hoy = new Date(); hoy.setUTCHours(0, 0, 0, 0);
      const out = [];
      for (const r of rows) {
        let d = new Date(r.f + 'T00:00:00Z'); if (isNaN(d)) continue;
        let g = 0; while (d < hoy && g++ < 600) { const y = d.getUTCFullYear(), m = d.getUTCMonth(), dia = d.getUTCDate(); const n = new Date(Date.UTC(y, m + 1, 1)); const ult = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0)).getUTCDate(); d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), Math.min(dia, ult))); }
        const dias = Math.round((d - hoy) / 864e5);
        if (dias <= 2) out.push({ id: r.id * 10000 + ((d.getUTCFullYear() % 100) * 100 + d.getUTCMonth() + 1), cuenta_id: r.id, cliente_id: r.cliente_id, nombre: [r.cliente, r.plan === 'premium' ? 'Premium / Sales Navigator' : 'LinkedIn'].filter(Boolean).join(' · '), fecha: d.toISOString().slice(0, 10), dias });
      }
      res.json(out);
    } catch (e) { console.error('[li] renovaciones', e.message); res.json([]); }
  });

  app.get('/api/li/accounts', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(`SELECT * FROM li_accounts WHERE user_id=$1 ORDER BY id`, [req.workspaceOwnerId]);
      const now = new Date(), out = [];
      for (const a of rows) {
        const h = await historial(pool, a, now), ef = efectivos(a, now);
        const { rows: [q] } = await pool.query(`SELECT COUNT(*) FILTER (WHERE estado='queued')::int AS cola, COUNT(*) FILTER (WHERE estado='failed')::int AS fallos FROM li_actions WHERE account_id=$1 AND created_at > NOW() - INTERVAL '7 days'`, [a.id]);
        out.push({ ...publica(a), clientes: await clientesDe(a), hoy: h, efectivos: { inv: ef.inv, inv_semana: ef.inv_semana, msg: ef.msg, vis: ef.vis, inmail: ef.inmail, react: ef.react, follow: ef.follow, comment: ef.comment, total: ef.total, dia_calentamiento: ef.dia, calentando: ef.calentando }, cola: q.cola, fallos_7d: q.fallos,
          conectada: !!(a.ultimo_visto && now - new Date(a.ultimo_visto) < 5 * 60 * 1000) });
      }
      res.json(out);
    } catch (e) { console.error('[li] accounts', e.message); res.status(500).json({ error: 'No se pudieron cargar las cuentas' }); }
  });

  app.post('/api/li/accounts', requireAuth, async (req, res) => {
    try {
      const b = req.body || {}, token = newToken();
      const { rows: [a] } = await pool.query(
        `INSERT INTO li_accounts (user_id, nombre, outbound_client_id, token_hash, estado, motivo, ramp_desde, tz, li_slug)
         VALUES ($1,$2,$3,$4,'pausada','Recién creada: conecta la extensión y actívala', (NOW() AT TIME ZONE $5)::date, $5, $6) RETURNING *`,
        [req.workspaceOwnerId, String(b.nombre || 'Cuenta LinkedIn').slice(0, 80), parseInt(b.outbound_client_id, 10) || null, hash(token), String(b.tz || DEF.tz), String(b.li_slug || '').toLowerCase().slice(0, 120)]);
      if (Array.isArray(b.clientes)) await fijarClientes(a.id, req.workspaceOwnerId, b.clientes);
      res.json({ ...publica(a), clientes: await clientesDe({ ...a, outbound_client_id: (await pool.query('SELECT outbound_client_id FROM li_accounts WHERE id=$1', [a.id])).rows[0].outbound_client_id }), token });   // el token solo se muestra ahora
    } catch (e) { console.error('[li] create', e.message); res.status(500).json({ error: 'No se pudo crear la cuenta' }); }
  });

  app.put('/api/li/accounts/:id', requireAuth, async (req, res) => {
    try {
      const b = req.body || {}, id = parseInt(req.params.id, 10);
      const { rows: [cur] } = await pool.query(`SELECT * FROM li_accounts WHERE id=$1 AND user_id=$2`, [id, req.workspaceOwnerId]);
      if (!cur) return res.status(404).json({ error: 'Cuenta no encontrada' });
      const v = {
        nombre: b.nombre !== undefined ? String(b.nombre).slice(0, 80) : cur.nombre,
        outbound_client_id: b.outbound_client_id !== undefined ? (parseInt(b.outbound_client_id, 10) || null) : cur.outbound_client_id,
        modo: b.modo === 'auto' ? 'auto' : (b.modo === 'asistido' ? 'asistido' : cur.modo),
        // Los topes nunca superan el doble de la guía: un error de tecleo no puede poner la cuenta en riesgo.
        inv_dia: num(b.inv_dia, cur.inv_dia, 0, 40), inv_semana: num(b.inv_semana, cur.inv_semana, 0, 150), msg_dia: num(b.msg_dia, cur.msg_dia, 0, 60),
        vis_dia: num(b.vis_dia, cur.vis_dia, 0, 60), inmail_dia: num(b.inmail_dia, cur.inmail_dia, 0, 30), total_dia: num(b.total_dia, cur.total_dia, 0, 150),
        ramp_activo: b.ramp_activo !== undefined ? !!b.ramp_activo : cur.ramp_activo, ramp_inicio: num(b.ramp_inicio, cur.ramp_inicio, 1, 20), ramp_paso: num(b.ramp_paso, cur.ramp_paso, 0, 5),
        ramp_dias: num(b.ramp_dias, cur.ramp_dias, 0, 60),
        hora_ini: num(b.hora_ini, cur.hora_ini, 0, 23), hora_fin: num(b.hora_fin, cur.hora_fin, 1, 24), tz: b.tz ? String(b.tz).slice(0, 60) : cur.tz,
        dias: Array.isArray(b.dias) ? b.dias.map(Number).filter(d => d >= 1 && d <= 7) : cur.dias,
        plan: b.plan === 'premium' ? 'premium' : (b.plan === 'gratis' ? 'gratis' : cur.plan),
        gap_min: num(b.gap_min, cur.gap_min, 20, 3600), gap_max: num(b.gap_max, cur.gap_max, 20, 7200),
      };
      if (v.gap_max < v.gap_min) v.gap_max = v.gap_min;
      if (Array.isArray(b.clientes)) { const ids0 = [...new Set(b.clientes.map(x => parseInt(x, 10)).filter(x => x > 0))]; v.outbound_client_id = ids0[0] || null; }
      try { new Intl.DateTimeFormat('en', { timeZone: v.tz }); } catch (_) { return res.status(400).json({ error: 'Zona horaria no válida' }); }
      let estado = cur.estado, motivo = cur.motivo, pausa = cur.pausa_hasta, ramp = cur.ramp_desde;
      if (b.accion === 'activar') { estado = 'activa'; motivo = ''; pausa = null; }
      if (b.accion === 'pausar') { estado = 'pausada'; motivo = 'Pausada manualmente'; pausa = null; }
      if (b.accion === 'reiniciar_calentamiento') ramp = new Date().toISOString().slice(0, 10);
      if (b.accion === 'reiniciar_identidad') { await pool.query(`UPDATE li_accounts SET li_slug='' WHERE id=$1`, [id]); pausa = null; estado = 'pausada'; motivo = 'Identidad reiniciada: activa la cuenta cuando estés listo'; }
      const { rows: [a] } = await pool.query(
        `UPDATE li_accounts SET nombre=$3, outbound_client_id=$4, modo=$5, inv_dia=$6, inv_semana=$7, msg_dia=$8, vis_dia=$9, inmail_dia=$10, total_dia=$11,
           ramp_activo=$12, ramp_inicio=$13, ramp_paso=$14, ramp_dias=$15, hora_ini=$16, hora_fin=$17, tz=$18, dias=$19, gap_min=$20, gap_max=$21, plan=$27,
           estado=$22, motivo=$23, pausa_hasta=$24, ramp_desde=$25, fallos_seguidos=CASE WHEN $26 THEN 0 ELSE fallos_seguidos END
         WHERE id=$1 AND user_id=$2 RETURNING *`,
        [id, req.workspaceOwnerId, v.nombre, v.outbound_client_id, v.modo, v.inv_dia, v.inv_semana, v.msg_dia, v.vis_dia, v.inmail_dia, v.total_dia,
          v.ramp_activo, v.ramp_inicio, v.ramp_paso, v.ramp_dias, v.hora_ini, v.hora_fin, v.tz, v.dias, v.gap_min, v.gap_max, estado, motivo, pausa, ramp, b.accion === 'activar', v.plan]);
      { const rd = num(b.react_dia, cur.react_dia != null ? cur.react_dia : 30, 0, 60), fd = num(b.follow_dia, cur.follow_dia != null ? cur.follow_dia : 25, 0, 60), cd = num(b.comment_dia, cur.comment_dia != null ? cur.comment_dia : 12, 0, 30);
        await pool.query(`UPDATE li_accounts SET react_dia=$2, follow_dia=$3, comment_dia=$4 WHERE id=$1`, [id, rd, fd, cd]); a.react_dia = rd; a.follow_dia = fd; a.comment_dia = cd; }
      if (b.plan_renovacion !== undefined) { const d = /^\d{4}-\d{2}-\d{2}$/.test(String(b.plan_renovacion)) ? String(b.plan_renovacion) : null; await pool.query('UPDATE li_accounts SET plan_renovacion=$2 WHERE id=$1', [id, d]); a.plan_renovacion = d; }
      if (b.accion === 'activar') await pool.query(`UPDATE li_accounts SET proxima_accion_at = NOW() + ($2 || ' seconds')::interval WHERE id=$1`, [id, String(180 + Math.floor(Math.random() * 360))]);   // sin acción instantánea al activar
      if (Array.isArray(b.clientes)) await fijarClientes(id, req.workspaceOwnerId, b.clientes);
      res.json({ ...publica(a), clientes: await clientesDe(a) });
    } catch (e) { console.error('[li] update', e.message); res.status(500).json({ error: 'No se pudo guardar' }); }
  });

  app.post('/api/li/accounts/:id/token', requireAuth, async (req, res) => {
    try {
      const token = newToken();
      const slugNuevo = String((req.body || {}).li_slug || '').toLowerCase().slice(0, 120);
      const r = await pool.query(`UPDATE li_accounts SET token_hash=$3, estado='pausada', motivo='Reconectada: actívala cuando estés lista', ultimo_visto=NULL, li_slug=CASE WHEN $4 <> '' THEN $4 ELSE li_slug END, pausa_hasta=NULL WHERE id=$1 AND user_id=$2`, [parseInt(req.params.id, 10), req.workspaceOwnerId, hash(token), slugNuevo]);
      if (!r.rowCount) return res.status(404).json({ error: 'Cuenta no encontrada' });
      res.json({ token });
    } catch (e) { res.status(500).json({ error: 'No se pudo regenerar el token' }); }
  });

  app.delete('/api/li/accounts/:id', requireAuth, async (req, res) => {
    try {
      const r = await pool.query(`DELETE FROM li_accounts WHERE id=$1 AND user_id=$2`, [parseInt(req.params.id, 10), req.workspaceOwnerId]);
      res.json({ ok: !!r.rowCount });
    } catch (e) { res.status(500).json({ error: 'No se pudo eliminar' }); }
  });

  app.get('/api/li/queue', requireAuth, async (req, res) => {
    try {
      const acc = parseInt(req.query.account_id, 10) || 0;
      const { rows } = await pool.query(
        `SELECT id, account_id, tipo, slug, url, contact_id, nota, texto, estado, error, detalle, created_at, taken_at, done_at
           FROM li_actions WHERE user_id=$1 AND ($2=0 OR account_id=$2) ORDER BY id DESC LIMIT 200`, [req.workspaceOwnerId, acc]);
      res.json(rows);
    } catch (e) { res.status(500).json({ error: 'No se pudo cargar la cola' }); }
  });

  // Encolar una acción. Aquí se aplican las protecciones de contenido (duplicados, exclusiones, longitud de la nota).
  app.post('/api/li/queue', requireAuth, async (req, res) => {
    try {
      const b = req.body || {}, uid = req.workspaceOwnerId;
      const tipo = String(b.tipo || '');
      if (!TIPOS.includes(tipo)) return res.status(400).json({ error: 'Tipo de acción no válido' });
      const { rows: [a] } = await pool.query(`SELECT * FROM li_accounts WHERE id=$1 AND user_id=$2`, [parseInt(b.account_id, 10) || 0, uid]);
      if (!a) return res.status(400).json({ error: 'Elige una cuenta de LinkedIn conectada' });
      const slug = slugDe(b.url);
      if (!slug) return res.status(400).json({ error: 'El enlace debe ser un perfil de LinkedIn (linkedin.com/in/…)' });
      const nota = String(b.nota || '').trim(), texto = String(b.texto || '').trim();
      if (tipo === 'invite' && nota.length > DEF.nota_max) return res.status(400).json({ error: `La nota de la invitación tiene ${nota.length} caracteres; el máximo es ${DEF.nota_max}. Acórtala.` });
      if ((tipo === 'message' || tipo === 'inmail') && !texto) return res.status(400).json({ error: 'Falta el texto del mensaje' });
      // Exclusiones (global o del cliente de la cuenta)
      const { rows: ex } = await pool.query(
        `SELECT 1 FROM lm_exclusions WHERE user_id=$1 AND linkedin_slug=$2 AND (scope='global' OR (scope='cliente' AND outbound_client_id = ANY($3::int[]))) LIMIT 1`, [uid, slug, await clientesDe(a)]).catch(() => ({ rows: [] }));
      if (ex.length) return res.status(409).json({ error: 'Esta persona está en tu lista de exclusiones' });
      // Sin duplicados: la misma persona no recibe dos veces lo mismo, ni desde otra cuenta del espacio
      const { rows: dup } = await pool.query(
        `SELECT id, estado FROM li_actions WHERE user_id=$1 AND slug=$2 AND tipo=$3 AND tipo <> 'message' AND tipo <> 'inmail' AND estado IN ('queued','taken','done') LIMIT 1`, [uid, slug, tipo]);
      if (dup.length) return res.status(409).json({ error: tipo === 'invite' ? 'A esta persona ya se le envió o encoló una invitación' : 'Esta visita ya está encolada o hecha' });
      const { rows: [r] } = await pool.query(
        `INSERT INTO li_actions (user_id, account_id, tipo, slug, url, contact_id, sequence_id, step_id, nota, texto, not_before)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [uid, a.id, tipo, slug, urlDeSlug(slug), parseInt(b.contact_id, 10) || null, parseInt(b.sequence_id, 10) || null, parseInt(b.step_id, 10) || null, nota, texto, b.not_before || null]);
      res.json({ ok: true, id: r.id });
    } catch (e) { console.error('[li] queue', e.message); res.status(500).json({ error: 'No se pudo encolar' }); }
  });

  app.delete('/api/li/queue/:id', requireAuth, async (req, res) => {
    try {
      const r = await pool.query(`UPDATE li_actions SET estado='cancelled' WHERE id=$1 AND user_id=$2 AND estado='queued'`, [parseInt(req.params.id, 10), req.workspaceOwnerId]);
      res.json({ ok: !!r.rowCount });
    } catch (e) { res.status(500).json({ error: 'No se pudo cancelar' }); }
  });

  // ───────── Vinculación desde la propia extensión (sesión de Nova, sin copiar tokens) ─────────
  // La extensión usa la sesión de Nova de ese Chrome para ver las cuentas, elegir o crear una y recibir su token directamente.
  app.get('/api/li/pair/accounts', requireAuth, async (req, res) => {
    try {
      const uid = req.workspaceOwnerId;
      const { rows: cuentas } = await pool.query(`SELECT a.id, a.nombre, a.li_slug, a.estado, a.outbound_client_id, c.nombre AS cliente, (a.ultimo_visto > NOW() - INTERVAL '5 minutes') AS conectada FROM li_accounts a LEFT JOIN outbound_clients c ON c.id=a.outbound_client_id WHERE a.user_id=$1 ORDER BY a.id`, [uid]);
      const { rows: clientes } = await pool.query(`SELECT id, nombre FROM outbound_clients WHERE user_id=$1 AND COALESCE(estado,'') <> 'cerrado' ORDER BY nombre`, [uid]);
      { const { rows: exs } = cuentas.length ? await pool.query(`SELECT account_id, outbound_client_id FROM li_account_clients WHERE account_id = ANY($1::int[]) ORDER BY created_at`, [cuentas.map(c => c.id)]) : { rows: [] };
        cuentas.forEach(c => { c.clientes = [c.outbound_client_id, ...exs.filter(x => x.account_id === c.id).map(x => x.outbound_client_id)].filter(Boolean); }); }
      let nombreU = (req.user && req.user.name) || '';
      try { const { rows: [tm] } = await pool.query(`SELECT nombre FROM team_members WHERE user_id=$1 AND LOWER(email)=LOWER($2) LIMIT 1`, [uid, req.user && req.user.email]); if (tm && tm.nombre) nombreU = tm.nombre; } catch (_) {}
      res.json({ ok: true, cuentas, clientes, nombre: nombreU, usuario: (req.user && (req.user.email || req.user.nombre || req.user.name)) || '' });
    } catch (e) { console.error('[li] pair accounts', e.message); res.status(500).json({ error: 'No se pudieron cargar las cuentas' }); }
  });
  app.post('/api/li/pair', requireAuth, async (req, res) => {
    try {
      const uid = req.workspaceOwnerId, b = req.body || {}, token = newToken();
      const slug = String(b.li_slug || '').toLowerCase().slice(0, 120);
      if (parseInt(b.account_id, 10)) {
        const r = await pool.query(`UPDATE li_accounts SET token_hash=$3, estado='pausada', motivo='Reconectada desde la extensión: actívala cuando estés lista', ultimo_visto=NULL, li_slug=CASE WHEN $4 <> '' THEN $4 ELSE li_slug END, pausa_hasta=NULL WHERE id=$1 AND user_id=$2 RETURNING id, nombre`, [parseInt(b.account_id, 10), uid, hash(token), slug]);
        if (!r.rowCount) return res.status(404).json({ error: 'Cuenta no encontrada' });
        if (Array.isArray(b.clientes)) await fijarClientes(r.rows[0].id, uid, b.clientes);
        return res.json({ ok: true, token, cuenta: r.rows[0] });
      }
      // Reinstalar la extensión NO debe crear una segunda cuenta de la misma persona de LinkedIn (doblaría los topes: cada cuenta cuenta los suyos).
      if (slug) {
        const { rows: [ya] } = await pool.query(`SELECT id, nombre FROM li_accounts WHERE user_id=$1 AND li_slug=$2 ORDER BY id LIMIT 1`, [uid, slug]);
        if (ya) {
          // Reconectar el mismo LinkedIn: si se eligen clientes se fijan tal cual (varios a la vez); si solo llega uno nuevo, se AÑADE (antes se movía y el otro cliente se quedaba sin cuenta).
          await pool.query(`UPDATE li_accounts SET token_hash=$2, estado='pausada', motivo='Reconectada desde la extensión: actívala cuando estés lista', ultimo_visto=NULL, pausa_hasta=NULL WHERE id=$1`, [ya.id, hash(token)]);
          if (Array.isArray(b.clientes)) await fijarClientes(ya.id, uid, b.clientes);
          else { const nuevoC = parseInt((b.nueva || {}).outbound_client_id, 10) || 0; if (nuevoC) { const act = await clientesDe((await pool.query('SELECT * FROM li_accounts WHERE id=$1', [ya.id])).rows[0]); if (!act.includes(nuevoC)) await fijarClientes(ya.id, uid, [...act, nuevoC]); } }
          return res.json({ ok: true, token, cuenta: ya, reutilizada: true });
        }
      }
      const n = b.nueva || {};
      const { rows: [a] } = await pool.query(
        `INSERT INTO li_accounts (user_id, nombre, outbound_client_id, token_hash, estado, motivo, ramp_desde, tz, li_slug)
         VALUES ($1,$2,$3,$4,'pausada','Conectada desde la extensión: actívala cuando estés lista', (NOW() AT TIME ZONE $5)::date, $5, $6) RETURNING id, nombre`,
        [uid, String(n.nombre || 'Cuenta LinkedIn').slice(0, 80), parseInt(n.outbound_client_id, 10) || null, hash(token), DEF.tz, slug]);
      if (Array.isArray(b.clientes)) await fijarClientes(a.id, uid, b.clientes);
      res.json({ ok: true, token, cuenta: a });
    } catch (e) { console.error('[li] pair', e.message); res.status(500).json({ error: 'No se pudo vincular' }); }
  });

  // ───────── Lado extensión (token de cuenta) ─────────
  async function liAuth(req, res, next) {
    const m = (req.headers.authorization || '').match(/^Bearer\s+(nvli_[a-f0-9]+)$/i);
    if (!m) return res.status(401).json({ error: 'Token no válido' });
    try {
      const { rows: [a] } = await pool.query(`SELECT * FROM li_accounts WHERE token_hash=$1`, [hash(m[1])]);
      if (!a) return res.status(401).json({ error: 'Token no válido o revocado' });
      req.liAcc = a; next();
    } catch (_) { res.status(500).json({ error: 'Error' }); }
  }

  // La extensión pregunta cada ~30–60 s. Responde con UNA acción o con cuánto esperar y por qué.
  app.post('/api/li/ext/next', liAuth, async (req, res) => {
    const a = req.liAcc, b = req.body || {};
    try {
      const now = new Date();
      await pool.query(`UPDATE li_accounts SET ultimo_visto=NOW(), ext_version_at=CASE WHEN ext_version IS DISTINCT FROM $2 THEN NOW() ELSE ext_version_at END, ext_version=$2, li_nombre=CASE WHEN $3 <> '' THEN $3 ELSE li_nombre END WHERE id=$1`, [a.id, String(b.version || '').slice(0, 20), String(b.li_nombre || '').slice(0, 120)]);
      if (String(b.version || '') && String(b.version) !== String(a.ext_version || '')) { a.ext_version_at = new Date(); a.ext_version = String(b.version); }   // versión nueva: los fallos de la anterior ya no cuentan
      // Identidad: la primera sesión de LinkedIn que se ve queda como la de esta cuenta. Si luego cambia (token pegado en el Chrome
      // equivocado, otra cuenta iniciada), la cuenta se PAUSA y no se ejecuta nada.
      const slugVisto = String(b.li_slug || '').toLowerCase().slice(0, 120);
      if (slugVisto) {
        if (!a.li_slug) { await pool.query(`UPDATE li_accounts SET li_slug=$2 WHERE id=$1`, [a.id, slugVisto]); a.li_slug = slugVisto; }
        else if (a.li_slug !== slugVisto) {
          await pausar(pool, a.id, 24 * 365, 'pausada', `Cuenta distinta: este Chrome tiene abierto «${slugVisto}» y la cuenta estaba ligada a «${a.li_slug}». Revisa el token o reinicia la identidad`, false);
          return res.json({ accion: null, espera_s: 600, motivo: 'cuenta_distinta', config: CONFIG });
        }
      }
      if (b.sesion === false) {
        await pool.query(`UPDATE li_accounts SET estado='desconectada', motivo='La sesión de LinkedIn de ese Chrome no está iniciada' WHERE id=$1 AND estado = 'activa'`, [a.id]);
        return res.json({ accion: null, espera_s: 600, motivo: 'sesion_cerrada', config: CONFIG });
      }
      if (a.estado === 'desconectada') await pool.query(`UPDATE li_accounts SET estado='activa', motivo='' WHERE id=$1`, [a.id]), a.estado = 'activa';
      // Una acción «en curso» sin respuesta se marca fallida: no se reintenta (podría haberse enviado)
      { const { rows: colgadas } = await pool.query(`UPDATE li_actions SET estado='failed', error='sin_respuesta', detalle='La extensión no confirmó el resultado; revisa en LinkedIn antes de repetir' WHERE account_id=$1 AND estado='taken' AND taken_at < NOW() - ($2 || ' minutes')::interval RETURNING *`, [a.id, String(TAKEN_TIMEOUT_MIN)]);
        for (const ac of colgadas) { if (!(await reintentar(ac, 'sin_respuesta', false)) && ac.contact_id && ac.sequence_id && !String(ac.tipo).startsWith('check_')) await pausarInscripcion(ac, 'linkedin_fallo', 'Secuencia pausada: un paso de LinkedIn no confirmó su resultado. Puede haberse enviado: revisa en LinkedIn antes de repetir.'); } }
      if (a.estado !== 'activa' && !(a.pausa_hasta && new Date(a.pausa_hasta) <= now)) return res.json({ accion: null, espera_s: 300, motivo: 'cuenta_' + a.estado, config: CONFIG });
      if (a.estado !== 'activa') { await pool.query(`UPDATE li_accounts SET estado='activa', motivo='', pausa_hasta=NULL WHERE id=$1`, [a.id]); a.estado = 'activa'; a.pausa_hasta = null; }
      { const cs1 = await clientesDe(a); const { rows: [ci] } = cs1.length ? await pool.query(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE estado IN ('pausado','cerrado'))::int AS p FROM outbound_clients WHERE id = ANY($1::int[])`, [cs1]) : { rows: [null] }; if (ci && ci.n > 0 && ci.p === ci.n) return res.json({ accion: null, espera_s: 1800, motivo: 'cuenta_pausada', config: CONFIG }); }   // cliente pausado o cerrado: en reposo
      const { rows: [enCurso] } = await pool.query(`SELECT 1 FROM li_actions WHERE account_id=$1 AND estado='taken' LIMIT 1`, [a.id]);
      if (enCurso) return res.json({ accion: null, espera_s: 60, motivo: 'accion_en_curso' });
      let modoRes = null;   // el modo es de la campaña (secuencia) de la acción, no de la cuenta
      const sinAccion = async (espera_s, motivo) => res.json({ accion: null, espera_s, motivo, modo: modoRes, resumen: await resumenCola(pool, a, new Date()), config: CONFIG });
      const hist = await historial(pool, a, now);
      // Reparto justo: se mezclan las secuencias (las 6 más antiguas de cada una, de la 1.ª a la 6.ª) para que una campaña con 80 acciones en cola no deje sin turno a otra recién activada
      const { rows: cola } = await pool.query(`SELECT * FROM (SELECT x.*, ROW_NUMBER() OVER (PARTITION BY COALESCE(x.sequence_id, 0) ORDER BY CASE WHEN x.tipo='visit' THEN 1 ELSE 0 END, x.id) AS rn FROM li_actions x WHERE x.account_id=$1 AND x.estado='queued' AND (x.not_before IS NULL OR x.not_before <= NOW())) q WHERE q.rn <= 6 ORDER BY q.rn, q.id LIMIT 30`, [a.id]);
      if (!cola.length) return sinAccion(60, 'cola_vacia');
      // El horario (días, hora de inicio/fin, pausa) se mide en la zona horaria de la CAMPAÑA (la de su secuencia), no en la de la cuenta; si la secuencia no tiene, vale la de la cuenta.
      const seqIds = [...new Set(cola.map(q => q.sequence_id).filter(Boolean))];
      const tzSeq = {};
      const modoSeq = {};
      const fiesta = {};
      if (seqIds.length) (await pool.query(`SELECT id, timezone, li_modo, festivos FROM sequences WHERE id = ANY($1::int[])`, [seqIds])).rows.forEach(r => { if (r.timezone) tzSeq[r.id] = r.timezone; modoSeq[r.id] = r.li_modo === 'auto' ? 'auto' : 'asistido'; fiesta[r.id] = r; });
      modoRes = modoSeq[cola[0].sequence_id] || 'asistido';
      let mejor = null, espera = 3600, motivo = ''; const oks = []; const frenos = {};
      const rnd = Math.random();
      for (const q of cola) {
        // Si la persona ya respondió, salió o la secuencia se pausó mientras esperaba en la cola, la acción se cancela
        if (q.sequence_id && q.contact_id) {
          const { rows: [vivo] } = await pool.query(`SELECT 1 FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id AND s.estado='activa' WHERE cs.contact_id=$1 AND cs.sequence_id=$2 AND cs.estado='activo'`, [q.contact_id, q.sequence_id]);
          if (!vivo) { await pool.query(`UPDATE li_actions SET estado='cancelled', detalle='La secuencia ya no está activa para esta persona' WHERE id=$1`, [q.id]); continue; }
        }
        // festivo donde está la empresa del contacto: se queda en cola hasta su siguiente día de trabajo
        const hf = fiesta[q.sequence_id] ? calendario(fiesta[q.sequence_id], await ubicacionDe(pool, q.contact_id)).feriadoHoy() : null;
        if (hf) { if (3600 <= espera) { espera = 3600; motivo = 'festivo en ' + hf.paisNombre + ' (' + hf.nombre + ')'; } continue; }
        // versión de la extensión demasiado vieja para este tipo de acción: no se entrega (así no se gasta un reintento ni se toca un perfil real)
        if (EXT_MIN[q.tipo] && vMenor(String(b.version || a.ext_version || ''), EXT_MIN[q.tipo])) { if (900 < espera) { espera = 900; motivo = 'actualiza FLOW a la ' + EXT_MIN[q.tipo] + ' para ' + ({ invite: 'invitaciones', message: 'mensajes', inmail: 'InMail', follow: 'seguir', react: 'reaccionar', comment: 'comentar' }[q.tipo] || q.tipo); } continue; }
        // freno por fallos repetidos de este tipo
        if (frenos[q.tipo] === undefined) frenos[q.tipo] = await tipoFrenado(pool, { ...a, ext_version_at: a.ext_version_at }, q.tipo).catch(() => null);
        if (frenos[q.tipo]) { const fr = frenos[q.tipo]; if (fr.espera_s < espera) { espera = fr.espera_s; motivo = 'frenado por fallos seguidos de este tipo (' + (fr.error || 'error') + '): reintenta solo en unas horas'; } await eventoNuevo(a, 'alerta', '', 'Las últimas 3 acciones de tipo «' + q.tipo + '» fallaron: se detienen 6 h para no insistir y cuidar la cuenta').catch(() => {}); continue; }
        const ev = evaluar(tzSeq[q.sequence_id] ? { ...a, tz: tzSeq[q.sequence_id] } : a, hist, q.tipo, now, rnd, !!(q.nota && q.nota.trim()));
        if (ev.ok) { oks.push(q); if (oks.length >= 8) break; continue; }
        if (ev.espera_s < espera) { espera = ev.espera_s; motivo = ev.motivo; }
      }
      // No se recorre la lista siempre en el mismo orden (id 1, 2, 3…): se elige entre las primeras permitidas, con preferencia por las más antiguas.
      // Las lecturas de control (aceptaciones, respuestas, notificaciones) van PRIMERO: son solo lectura, no gastan topes y, tras horas sin Chrome, cuanto antes se lean antes aparecen en Nova.
      if (oks.length) { const lect = oks.filter(q => String(q.tipo).startsWith('check_')).sort((x, y) => x.id - y.id)[0]; mejor = lect || oks[Math.floor(Math.pow(Math.random(), 1.6) * oks.length)]; }
      if (!mejor) return sinAccion(espera, motivo);
      const { rowCount } = await pool.query(`UPDATE li_actions SET estado='taken', taken_at=NOW() WHERE id=$1 AND estado='queued'`, [mejor.id]);
      if (!rowCount) return res.json({ accion: null, espera_s: 15, motivo: 'reintentar' });
      await refrescarTexto(mejor, a);
      res.json({ accion: { id: mejor.id, tipo: mejor.tipo, url: mejor.url || CONFIG.chequeos[mejor.tipo] || '', slug: mejor.slug, nota: mejor.nota, texto: mejor.texto, params: mejor.params || null }, modo: modoSeq[mejor.sequence_id] || 'asistido', config: CONFIG });
    } catch (e) { console.error('[li] next', e.message); res.status(500).json({ error: 'Error' }); }
  });

  // Resultado de una acción. Códigos: ok | omitida (ya conectado, pendiente, no encontrada…) | restringida | sesion | fallo
  app.post('/api/li/ext/result', liAuth, async (req, res) => {
    const a = req.liAcc, b = req.body || {};
    try {
      const id = parseInt(b.id, 10) || 0, codigo = String(b.codigo || 'fallo');
      const { rows: [ac] } = await pool.query(`SELECT * FROM li_actions WHERE id=$1 AND account_id=$2`, [id, a.id]);
      if (!ac) return res.status(404).json({ error: 'Acción no encontrada' });
      const det = String(b.detalle || '').slice(0, 500);
      const snap = String(b.snapshot || '').slice(0, 300000);
      let extra = null;
      // Se sortea aquí (al TERMINAR, no al empezar) cuánto falta para la próxima acción: así el intervalo no incluye lo que tardes en pulsar «Enviar».
      if (codigo !== 'sesion') {
        if (String(ac.tipo).startsWith('check_')) await pool.query(`UPDATE li_accounts SET proxima_accion_at = GREATEST(COALESCE(proxima_accion_at, NOW()), NOW() + ($2 || ' seconds')::interval) WHERE id=$1`, [a.id, String(30 + Math.floor(Math.random() * 60))]);
        else {
          const { rows: [sig] } = await pool.query(`SELECT tipo FROM li_actions WHERE account_id=$1 AND estado='queued' AND tipo IN ('invite','message','visit','inmail','react','follow','comment') ORDER BY id LIMIT 1`, [a.id]);
          const media = await mediaReparto(pool, a, sig ? sig.tipo : ac.tipo, codigo === 'ok');
          await pool.query(`UPDATE li_accounts SET proxima_accion_at = NOW() + ($2 || ' seconds')::interval WHERE id=$1`, [a.id, String(siguienteEspera(a, media))]);
        }
      }
      if (codigo === 'ok') {
        await pool.query(`UPDATE li_actions SET estado='done', done_at=NOW(), error='', detalle=$2, datos=$3::jsonb WHERE id=$1`, [id, det, b.datos ? JSON.stringify(b.datos).slice(0, 200000) : null]);
        await pool.query(`UPDATE li_accounts SET fallos_seguidos=0, fallos_tecnicos=0 WHERE id=$1`, [a.id]);
        if (String(ac.tipo).startsWith('check_')) extra = await procesarChequeo(a, ac.tipo, b.datos);
        else if (ac.contact_id && ac.sequence_id && ac.step_id) {
          const rot = { invite: 'Invitación de LinkedIn enviada' + (ac.nota ? ' con nota' : ''), message: 'Mensaje de LinkedIn enviado', visit: 'Perfil de LinkedIn visitado', react: 'Reaccionó a una publicación en LinkedIn', follow: ac.params && ac.params.fallback_de ? 'Siguió el perfil en LinkedIn (no tenía publicación reciente)' : 'Siguió el perfil en LinkedIn', comment: 'Comentó una publicación en LinkedIn' + (b.datos && b.datos.comentario ? ': «' + String(b.datos.comentario).slice(0, 300) + '»' : ''), inmail: 'InMail de LinkedIn enviado' }[ac.tipo] || 'Acción de LinkedIn hecha';
          await nota(ac, rot + ' (automático, extensión)');
          await avanzar(ac);
        }
      } else if (codigo === 'omitida') {
        await pool.query(`UPDATE li_actions SET estado='skipped', done_at=NOW(), error=$2, detalle=$3 WHERE id=$1`, [id, String(b.error || 'omitida').slice(0, 60), det]);
        if (!String(ac.tipo).startsWith('check_') && ac.contact_id && ac.sequence_id) {
          if (b.error === 'ya_conectado' && ac.tipo === 'invite') {
            await aplicar(ac.user_id, ac.contact_id, { cuenta_id: ac.account_id, disposition: 'aceptado', canal: 'linkedin', nota: 'Ya estaba conectado en LinkedIn', sequence_id: ac.sequence_id });
            if (ac.step_id) await avanzar({ ...ac, tipo: 'visit' });
          } else if (b.error === 'ya_pendiente' && ac.tipo === 'invite') {
            if (ac.step_id) await avanzar(ac);
          } else if (['react', 'comment'].includes(ac.tipo) && b.error === 'sin_publicacion') {
            // Plan B: la persona no tiene publicación (reciente) → se la sigue en vez de reaccionar/comentar
            await pool.query(`INSERT INTO li_actions (user_id, account_id, tipo, slug, url, contact_id, sequence_id, step_id, params) VALUES ($1,$2,'follow',$3,$4,$5,$6,$7,$8::jsonb)`,
              [ac.user_id, ac.account_id, ac.slug, urlDeSlug(ac.slug), ac.contact_id, ac.sequence_id, ac.step_id, JSON.stringify({ fallback_de: ac.tipo })]);
            await nota(ac, 'Sin publicación reciente para ' + (ac.tipo === 'react' ? 'reaccionar' : 'comentar') + ': se la seguirá en su lugar');
          } else if (ac.tipo === 'follow' && b.error === 'ya_siguiendo') {
            if (ac.step_id) await avanzar(ac);
          } else if (ac.tipo === 'react' && b.error === 'ya_reaccionado') {
            if (ac.step_id) await avanzar(ac);
          } else if (ac.tipo === 'inmail' && b.error === 'ya_conectado') {
            if (ac.step_id) await avanzar(ac);
          } else if (ac.tipo === 'inmail' && b.error === 'sin_inmail') {
            // Bloqueo SOLO de InMail: sin créditos / suscripción vencida / cuenta gratuita. El paso queda como tarea manual y lo demás sigue igual.
            await pool.query(`UPDATE li_accounts SET inmail_bloqueado_hasta = NOW() + INTERVAL '24 hours' WHERE id=$1`, [ac.account_id]);
            await pool.query(`INSERT INTO li_events (user_id, account_id, tipo, slug, detalle) VALUES ($1,$2,'alerta',$3,$4)`, [ac.user_id, ac.account_id, ac.slug, 'InMail no disponible (sin créditos o suscripción vencida): los pasos de InMail pasan a manual 24 h']).catch(() => {});
            await nota(ac, 'InMail no disponible (sin créditos o suscripción vencida): este paso queda como tarea manual');
          } else if (ac.tipo === 'comment' && ['sin_clave_ia', 'sin_comentario_ia'].includes(b.error)) {
            await nota(ac, 'No se pudo generar el comentario con IA (' + (b.detalle || b.error) + '): este paso queda como tarea manual');
          } else if (await reintentar(ac, b.error, true)) {
            // reprogramado solo: no se pausa
          } else {
            await pausarInscripcion(ac, 'linkedin_omitido', `Secuencia pausada: la extensión no pudo ejecutar el paso de LinkedIn tras varios intentos (${b.error || 'omitido'}${det ? ': ' + det : ''}). Revísalo.`);
          }
        }
      } else if (codigo === 'restringida') {
        // LinkedIn avisó, pidió captcha o dijo «límite alcanzado»: se para TODO 48 h y el calentamiento vuelve a empezar
        await pool.query(`UPDATE li_actions SET estado='failed', error='restringida', detalle=$2, snapshot=$3 WHERE id=$1`, [id, det, snap]);
        await pausar(pool, a.id, PAUSA_RESTRICCION_H, 'restringida', 'LinkedIn mostró un aviso o límite: pausa de 48 h. Entra a mano, revisa el aviso y reduce los topes', true);
      } else if (codigo === 'sesion') {
        await pool.query(`UPDATE li_actions SET estado='queued', taken_at=NULL WHERE id=$1`, [id]);   // no llegó a ejecutarse: vuelve a la cola
        await pool.query(`UPDATE li_accounts SET estado='desconectada', motivo='La sesión de LinkedIn se cerró' WHERE id=$1`, [a.id]);
      } else {
        await pool.query(`UPDATE li_actions SET estado='failed', error=$2, detalle=$3, snapshot=$4 WHERE id=$1`, [id, String(b.error || 'fallo').slice(0, 60), det, snap]);
        if (!String(ac.tipo).startsWith('check_') && !(await reintentar(ac, b.error, false))) await pausarInscripcion(ac, 'linkedin_fallo', `Secuencia pausada: falló un paso de LinkedIn (${b.error || 'fallo'}). Puede haberse enviado: revisa en LinkedIn antes de repetir.`);
        const esLectura = String(ac.tipo).startsWith('check_');   // una lectura que no encuentra datos no cuenta como fallo de la cuenta
        if (TECNICOS.has(b.error)) {
          // Chrome/el equipo no respondió (suspensión, pestaña congelada…): no se pausa 24 h por esto; solo si se repite muchas veces seguidas, 2 h para que lo revises
          const { rows: [t] } = await pool.query(`UPDATE li_accounts SET fallos_tecnicos = fallos_tecnicos + 1 WHERE id=$1 RETURNING fallos_tecnicos`, [a.id]);
          if (t && t.fallos_tecnicos >= FALLOS_TECNICOS_PAUSA) await pausar(pool, a.id, PAUSA_TECNICA_H, 'pausada', `${FALLOS_TECNICOS_PAUSA} veces seguidas sin que Chrome responda (equipo suspendido o pestaña congelada): pausa de ${PAUSA_TECNICA_H} h. Revisa que Chrome esté abierto y el equipo despierto`, false);
          return res.json({ ok: true, extra });
        }
        const { rows: [u] } = esLectura ? { rows: [null] } : await pool.query(`UPDATE li_accounts SET fallos_seguidos = fallos_seguidos + 1 WHERE id=$1 RETURNING fallos_seguidos`, [a.id]);
        if (u && u.fallos_seguidos >= FALLOS_PAUSA) await pausar(pool, a.id, PAUSA_FALLOS_H, 'pausada', `${FALLOS_PAUSA} fallos seguidos: pausa automática de 24 h. Puede que LinkedIn haya cambiado su página o haya un aviso`, false);
      }
      res.json({ ok: true, extra });
    } catch (e) { console.error('[li] result', e.message); res.status(500).json({ error: 'Error' }); }
  });

  // Un solo interruptor: al pulsar «Activar» en la extensión también se activa la cuenta en Nova. NO levanta pausas por restricción/alerta (esas llevan fecha).
  // Lista de Outreach completa para el panel de la extensión: lo ya hecho hoy + toda la cola con hora estimada y campaña.
  app.post('/api/li/ext/cola', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, now = new Date();
      const { rows: hechas } = await pool.query(`SELECT q.tipo, q.estado, q.done_at, TRIM(COALESCE(k.nombre,'')||' '||COALESCE(k.apellido,'')) AS nombre, q.slug, s.nombre AS campana
        FROM li_actions q LEFT JOIN lm_contacts k ON k.id=q.contact_id LEFT JOIN sequences s ON s.id=q.sequence_id
        WHERE q.account_id=$1 AND q.tipo IN ('visit','invite','message','inmail','react','follow','comment') AND q.estado IN ('done','failed','skipped') AND q.done_at > NOW() - INTERVAL '24 hours' ORDER BY q.done_at DESC LIMIT 25`, [a.id]);
      const { rows: cola } = await pool.query(`SELECT q.id, q.sequence_id, q.tipo, q.estado, q.not_before, TRIM(COALESCE(k.nombre,'')||' '||COALESCE(k.apellido,'')) AS nombre, q.slug, s.nombre AS campana, s.timezone AS tz
        FROM li_actions q LEFT JOIN lm_contacts k ON k.id=q.contact_id LEFT JOIN sequences s ON s.id=q.sequence_id
        WHERE q.account_id=$1 AND q.estado IN ('queued','taken') AND q.tipo IN ('visit','invite','message','inmail','react','follow','comment') ORDER BY (q.estado='taken') DESC, (q.not_before IS NOT NULL AND q.not_before > NOW()), CASE WHEN q.tipo='visit' THEN 1 ELSE 0 END, q.id LIMIT 80`, [a.id]);
      const tz = (cola[0] && cola[0].tz) || a.tz, aR = { ...a, tz }, ptr = proximaVentana(aR, now);
      const gapS = Math.max(60, await mediaReparto(pool, aR, cola[0] ? cola[0].tipo : 'visit', false) || ((a.gap_min || 300) + (a.gap_max || 1200)) / 2);
      let t0 = Math.max(now.getTime(), a.proxima_accion_at ? new Date(a.proxima_accion_at).getTime() : 0);
      if (ptr && !ptr.en_ventana && ptr.ts) t0 = Math.max(t0, new Date(ptr.ts).getTime());
      const lpHoy = localParts(now, tz), pdHoy = perfilDia(aR, lpHoy.ymd);
      let cur = t0;
      // Simulación realista: cada acción cae SOLO dentro del horario de la cuenta (inicio–fin de ese día, sin el descanso) y respeta el tope diario de su tipo;
      // lo que no cabe hoy pasa al siguiente día laborable (antes se seguía sumando tiempo y salían horas como las 7 p. m. fuera del horario).
      const DIAS = aR.dias || DEF.dias, CAPCOL = { visit: 'vis_dia', invite: 'inv_dia', message: 'msg_dia', inmail: 'inmail_dia', react: 'react_dia', follow: 'follow_dia', comment: 'comment_dia' };
      const capDe = tipo => { const v = Number(aR[CAPCOL[tipo]]); return Math.max(1, Math.floor((Number.isFinite(v) && v > 0 ? v : 20) * 0.86)); };
      const hist = await historial(pool, aR, now).catch(() => ({}));
      const hoyUsado = { visit: hist.vis_hoy, invite: hist.inv_hoy, message: hist.msg_hoy, inmail: hist.inmail_hoy, react: hist.react_hoy, follow: hist.follow_hoy, comment: hist.comment_hoy };
      const usados = {};
      const colocar = tipo => {
        for (let g = 0; g < 500; g++) {
          cur = saltarPausa(cur, aR);
          const lp = localParts(new Date(cur), tz), pd = perfilDia(aR, lp.ymd);
          const abierto = DIAS.includes(lp.dow) && lp.hour >= pd.ini && lp.hour < pd.fin;
          if (!abierto) { const pv = proximaVentana(aR, new Date(cur)); cur = pv && pv.ts ? Math.max(cur + 60e3, new Date(pv.ts).getTime()) : cur + 3600e3; continue; }
          const key = lp.ymd + '|' + tipo, usado = usados[key] !== undefined ? usados[key] : (lp.ymd === lpHoy.ymd ? (hoyUsado[tipo] || 0) : 0);
          if (usado >= capDe(tipo)) { cur += Math.ceil((pd.fin - lp.hour) * 3600e3) + 60e3; continue; }   // tope del día agotado: pasa al próximo día laborable
          usados[key] = usado + 1;
          return { lp, pd };
        }
        return { lp: localParts(new Date(cur), tz), pd: pdHoy };
      };
      res.json({
        hechas: hechas.map(r => ({ tipo: r.tipo, estado: r.estado, quien: r.nombre || r.slug, campana: r.campana || '', t: r.done_at })),
        cola: cola.map((r, i) => {
          if (r.not_before && new Date(r.not_before).getTime() > cur) cur = new Date(r.not_before).getTime();
          const { lp, pd } = colocar(r.tipo), ts = new Date(cur);
          const gap = lp.ymd === lpHoy.ymd ? gapS : Math.max(a.gap_min || 300, ((pd.fin - pd.ini - 1.2) * 3600) / capDe(r.tipo));
          cur += gap * 1000 * (0.85 + (i % 3) * 0.15);
          return { tipo: r.tipo, quien: r.nombre || r.slug, campana: r.campana || '', en_curso: r.estado === 'taken', ts: ts.toISOString(), hoy: lp.ymd === lpHoy.ymd };
        }),
        total: cola.length,
      });
    } catch (e) { console.error('[li] cola', e.message); res.status(500).json({ error: 'Error' }); }
  });

  // La extensión pide el texto del comentario (IA) con el contenido real de la publicación. Sin clave de IA o sin presupuesto → error y el paso queda manual.
  app.post('/api/li/ext/comentario', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {};
      if (!process.env.ANTHROPIC_API_KEY) return res.json({ error: 'Falta la clave de IA (ANTHROPIC_API_KEY) en el servidor' });
      const { rows: [ac] } = await pool.query(`SELECT * FROM li_actions WHERE id=$1 AND account_id=$2 AND tipo='comment'`, [parseInt(b.id, 10) || 0, a.id]);
      if (!ac || !ac.contact_id) return res.json({ error: 'Acción no encontrada' });
      const { generateComment } = require('./aiPersonalizeService');
      const r = await generateComment(pool, ac.user_id, { contactId: ac.contact_id, stepId: ac.step_id, sequenceId: ac.sequence_id, prompt: String((ac.params && ac.params.prompt) || '').slice(0, 8000), post: String(b.post || '').slice(0, 12000), identidadIncluida: false });
      res.json({ comentario: r.comentario });
    } catch (e) { res.json({ error: String(e.message || 'No se pudo generar el comentario').slice(0, 200) }); }
  });

  // Datos para proyectar la carga de una secuencia contra los topes diarios (la proyección se calcula en la pantalla)
  app.get('/api/li/sequence/:id/capacidad-datos', requireAuth, async (req, res) => {
    try {
      const sid = parseInt(req.params.id, 10), uid = req.workspaceOwnerId;
      const { rows: [sq] } = await pool.query(`SELECT id, outbound_client_id, campaign_id, drip_per_day, send_days, starts_on, timezone FROM sequences WHERE id=$1 AND user_id=$2`, [sid, uid]);
      if (!sq) return res.status(404).json({ error: 'Secuencia no encontrada' });
      const { rows: steps } = await pool.query(`SELECT st.id, st.dia, st.canal, st.accion, st.cond, c.canal AS cond_canal, c.accion AS cond_accion FROM sequence_steps st LEFT JOIN sequence_steps c ON c.id = st.cond_step_id WHERE st.sequence_id=$1 ORDER BY st.dia ASC, st.orden ASC, st.id ASC`, [sid]);
      // Solo las cuentas que esa campaña puede usar (si eligió remitentes de LinkedIn), igual que hace el motor al enviar
      const { rows: cuentas } = await pool.query(`SELECT * FROM li_accounts a WHERE a.user_id=$1 AND ${SQL_CTA('a', '$2')} AND a.estado IN ('activa','pausada','desconectada')
         AND (NOT EXISTS (SELECT 1 FROM campaign_senders c1 WHERE c1.campaign_id=$3 AND c1.tipo='linkedin') OR EXISTS (SELECT 1 FROM campaign_senders c2 WHERE c2.campaign_id=$3 AND c2.tipo='linkedin' AND c2.ref_id=a.id AND c2.activo)) ORDER BY a.id`, [uid, sq.outbound_client_id || 0, sq.campaign_id || 0]);
      const sum = k => cuentas.reduce((t, a) => t + (Number(a[k]) || 0), 0);
      const sinCuenta = !cuentas.length;
      const caps = sinCuenta ? { inv: DEF.inv_dia, inv_semana: DEF.inv_semana, msg: DEF.msg_dia, vis: DEF.vis_dia, inmail: DEF.inmail_dia, react: DEF.react_dia, follow: DEF.follow_dia, comment: DEF.comment_dia, total: DEF.total_dia }
        : { inv: sum('inv_dia'), inv_semana: sum('inv_semana'), msg: sum('msg_dia'), vis: sum('vis_dia'), inmail: sum('inmail_dia'), react: sum('react_dia'), follow: sum('follow_dia'), comment: sum('comment_dia'), total: sum('total_dia') };
      const a0 = cuentas[0];
      const ramp = a0 && a0.ramp_activo ? { activo: true, inicio: a0.ramp_inicio, paso: a0.ramp_paso, dias: a0.ramp_dias, dia_actual: Math.max(0, daysBetween(String(a0.ramp_desde || '').slice(0, 10) || localParts(new Date(), a0.tz).ymd, localParts(new Date(), a0.tz).ymd)), total_nuevo: DEF.total_nuevo } : { activo: false };
      const { rows: [ct] } = await pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE estado='activo')::int AS activos FROM lm_contact_sequences WHERE sequence_id=$1`, [sid]);
      // Los límites son del CLIENTE (sus cuentas de LinkedIn), no de la campaña: lo que ya consumen las demás secuencias automáticas activas se descuenta
      const { rows: otras } = await pool.query(`SELECT s.id, s.nombre, s.drip_per_day, (SELECT COUNT(*)::int FROM lm_contact_sequences x WHERE x.sequence_id=s.id AND x.estado='activo') AS activos FROM sequences s WHERE s.user_id=$1 AND s.outbound_client_id=$2 AND s.id<>$3 AND s.estado='activa' AND s.linkedin_auto`, [uid, sq.outbound_client_id || 0, sid]);
      const reservado = { inv: 0, vis: 0, msg: 0, inmail: 0, react: 0, follow: 0, comment: 0 };
      const MAPA = { visita: 'vis', invite: 'inv', invite_nota: 'inv', mensaje: 'msg', inmail: 'inmail', like: 'react', follow: 'follow', comentario: 'comment' };
      for (const o of otras) {
        const { rows: os } = await pool.query(`SELECT st.accion, st.cond, c.canal AS cond_canal FROM sequence_steps st LEFT JOIN sequence_steps c ON c.id = st.cond_step_id WHERE st.sequence_id=$1 AND st.canal='linkedin'`, [o.id]);
        const ritmo = o.drip_per_day || Math.min(10, o.activos || 0);
        for (const p of os) { const k = MAPA[p.accion]; if (!k) continue; const f = p.cond === 'replied' ? 0.3 : p.cond === 'no_reply' ? 0.7 : 1; reservado[k] += ritmo * f; }
      }
      const real7d = { inv: 0, vis: 0, msg: 0, inmail: 0, react: 0, follow: 0, comment: 0 };
      if (cuentas.length) {
        const { rows: rr } = await pool.query(`SELECT tipo, COUNT(*)::int AS n FROM li_actions WHERE account_id = ANY($1::int[]) AND estado='done' AND sequence_id IS DISTINCT FROM $2 AND done_at > NOW() - INTERVAL '7 days' AND tipo IN ('visit','invite','message','inmail','react','follow','comment') GROUP BY tipo`, [cuentas.map(a => a.id), sid]);
        const T = { visit: 'vis', invite: 'inv', message: 'msg', inmail: 'inmail', react: 'react', follow: 'follow', comment: 'comment' };
        rr.forEach(r => { real7d[T[r.tipo]] = +(r.n / 5).toFixed(1); });
      }
      Object.keys(reservado).forEach(k => { reservado[k] = Math.round(Math.max(reservado[k], real7d[k]) * 10) / 10; });
      const { rows: [qo] } = cuentas.length ? await pool.query(`SELECT COUNT(*)::int AS n FROM li_actions WHERE account_id = ANY($1::int[]) AND estado='queued' AND sequence_id IS DISTINCT FROM $2`, [cuentas.map(a => a.id), sid]) : { rows: [{ n: 0 }] };
      // Avance real: contactos que ya pasaron el paso 1 (con su paso actual) y lo que las cuentas ya hicieron HOY
      const { rows: av } = await pool.query("SELECT paso, estado='activo' AS activo, GREATEST(0, (CURRENT_DATE - COALESCE(paso_date, CURRENT_DATE)))::int AS hace, COUNT(*)::int AS n FROM lm_contact_sequences WHERE sequence_id=$1 AND paso > 1 GROUP BY 1,2,3", [sid]);
      const hoy = { inv: 0, vis: 0, msg: 0, inmail: 0, react: 0, follow: 0, comment: 0 };
      if (cuentas.length) {
        const tz0 = a0.tz || DEF.tz, { rows: hh } = await pool.query("SELECT tipo, COUNT(*)::int AS n FROM li_actions WHERE account_id = ANY($1::int[]) AND estado='done' AND done_at >= ((NOW() AT TIME ZONE $2)::date::timestamp AT TIME ZONE $2) GROUP BY tipo", [cuentas.map(a => a.id), tz0]);
        const T2 = { visit: 'vis', invite: 'inv', message: 'msg', inmail: 'inmail', react: 'react', follow: 'follow', comment: 'comment' };
        hh.forEach(r => { if (T2[r.tipo]) hoy[T2[r.tipo]] = r.n; });
      }
      // Invitaciones de ESTA secuencia en los 6 días anteriores (el tope semanal cuenta una ventana de 7 días): [hace 6 días … ayer]
      const inv_hist = [0, 0, 0, 0, 0, 0];
      if (cuentas.length) {
        const tz1 = a0.tz || DEF.tz, { rows: ih } = await pool.query("SELECT ((NOW() AT TIME ZONE $3)::date - (done_at AT TIME ZONE $3)::date) AS ago, COUNT(*)::int AS n FROM li_actions WHERE sequence_id=$1 AND account_id = ANY($2::int[]) AND tipo='invite' AND estado='done' AND done_at >= (((NOW() AT TIME ZONE $3)::date - 6)::timestamp AT TIME ZONE $3) GROUP BY 1", [sid, cuentas.map(a => a.id), tz1]);
        ih.forEach(r => { const ago = Number(r.ago); if (ago >= 1 && ago <= 6) inv_hist[6 - ago] = r.n; });
      }
      // Lo que de verdad pasó en los últimos 7 días (todas las acciones de las cuentas del cliente) y cuánto cabe aún HOY en lo que queda de horario
      const pasado = []; let resto_hoy = null;
      if (cuentas.length) {
        const tz2 = a0.tz || DEF.tz, dias2 = a0.dias || DEF.dias, lpN = localParts(new Date(), tz2);
        const { rows: ph } = await pool.query("SELECT ((NOW() AT TIME ZONE $2)::date - (done_at AT TIME ZONE $2)::date) AS ago, tipo, COUNT(*)::int AS n FROM li_actions WHERE account_id = ANY($1::int[]) AND estado='done' AND tipo IN ('visit','invite','message','inmail','react','follow','comment') AND done_at >= (((NOW() AT TIME ZONE $2)::date - 7)::timestamp AT TIME ZONE $2) GROUP BY 1,2", [cuentas.map(a => a.id), tz2]);
        for (let ago = 7; ago >= 1; ago--) {
          const t = new Date(Date.parse(lpN.ymd + 'T00:00:00Z') - ago * 864e5), dow = t.getUTCDay() === 0 ? 7 : t.getUTCDay(), row = { ymd: t.toISOString().slice(0, 10), laborable: dias2.includes(dow), vis: 0, inv: 0, msg: 0, inmail: 0, otros: 0, total: 0 };
          ph.filter(r => Number(r.ago) === ago).forEach(r => { const k = { visit: 'vis', invite: 'inv', message: 'msg', inmail: 'inmail' }[r.tipo] || 'otros'; row[k] += r.n; row.total += r.n; });
          pasado.push(row);
        }
        resto_hoy = 0;
        for (const a of cuentas) {
          const lp = localParts(new Date(), a.tz || DEF.tz);
          if (!(a.dias || DEF.dias).includes(lp.dow) || !['activa'].includes(a.estado)) continue;
          const pd = perfilDia(a, lp.ymd); let h = pd.fin - Math.max(lp.hour, pd.ini);
          if (pd.pausa && lp.hour < pd.pausa[1]) h -= pd.pausa[1] - Math.max(lp.hour, pd.pausa[0]);
          if (h > 0) resto_hoy += Math.floor(h * 3600 / (Math.max(20, a.gap_min || 300) * 1.1));
        }
      }
      // ── Email: lo que permiten los buzones del cliente (hasta 20): suma de topes por día, lo ya enviado hoy y el ritmo máximo por horario ──
      let emailInfo = { sin_buzon: true, modo: 'manual', cap_dias: [] };
      try {
        const { rows: mbs } = await pool.query(`SELECT id, email, daily_limit, ramp_on, ramp_start, ramp_step, ramp_target, ramp_auto, ramp_techo, to_char(ramp_started_on,'YYYY-MM-DD') AS desde FROM lm_mailboxes WHERE user_id=$1 AND outbound_client_id=$2 AND estado IN ('conectado','solo_envio') ORDER BY id`, [uid, sq.outbound_client_id]);
        const { rows: [ss] } = await pool.query(`SELECT send_mode, send_interval_min, daily_limit FROM sequences WHERE id=$1`, [sid]);
        const { rows: [cfgE] } = await pool.query(`SELECT window_start, window_end FROM lm_send_settings WHERE user_id=$1`, [uid]);
        const hoyD = new Date(); hoyD.setUTCHours(0, 0, 0, 0);
        const capDia = (mb, t) => { if (mb.daily_limit > 0) return mb.daily_limit; if (mb.ramp_on && mb.desde) { const wk = Math.floor(Math.max((t - Date.parse(mb.desde)) / 864e5, 0) / 7); return Math.min(mb.ramp_target, mb.ramp_start + mb.ramp_step * wk); } return null; };
        const cap_dias = [];
        for (let i = 0; i < 125; i++) { const t = hoyD.getTime() + i * 864e5; let tot = 0, sin = false; for (const mb of mbs) { const c = capDia(mb, t); if (c == null) { sin = true; break; } tot += c; } cap_dias.push(mbs.length && !sin ? tot : null); }
        const { rows: [hh] } = mbs.length ? await pool.query(`SELECT COALESCE(SUM(nv_mb_sent(id,'America/Lima')),0)::int AS n FROM lm_mailboxes WHERE id = ANY($1::int[])`, [mbs.map(m => m.id)]) : { rows: [{ n: 0 }] };
        const { rows: [qe] } = await pool.query(`SELECT COUNT(*) FILTER (WHERE m.sequence_id = $2 AND (m.sent_at AT TIME ZONE 'America/Lima')::date = (NOW() AT TIME ZONE 'America/Lima')::date)::int AS esta_hoy, COUNT(*) FILTER (WHERE m.sequence_id <> $2)::int AS otras7 FROM lm_messages m JOIN sequences s2 ON s2.id = m.sequence_id WHERE s2.outbound_client_id=$1 AND m.estado IN ('sent','replied','bounced') AND m.sent_at > NOW() - interval '7 days'`, [sq.outbound_client_id, sid]);
        const hrs = Math.max(1, ((cfgE && cfgE.window_end) != null ? cfgE.window_end : 18) - ((cfgE && cfgE.window_start) != null ? cfgE.window_start : 9)), nmb = Math.max(1, mbs.length), ivE = Math.max(1, ((ss && ss.send_interval_min) || 5) / nmb);
        const autos = mbs.filter(m => m.ramp_auto);
        emailInfo = { sin_buzon: !mbs.length, modo: (ss && ss.send_mode) || 'manual', cap_dias, hoy: hh.n, esta_hoy: qe.esta_hoy, otras_dia: Math.round(qe.otras7 / 5 * 10) / 10, limite_seq: (ss && ss.daily_limit) || 0,
          ritmo_max: Math.floor(hrs * 60 / (ivE * 1.05)), intervalo_min: (ss && ss.send_interval_min) || 5, ventana: [cfgE && cfgE.window_start != null ? cfgE.window_start : 9, cfgE && cfgE.window_end != null ? cfgE.window_end : 18],
          auto: autos.length > 0, techo_total: autos.length === mbs.length && autos.length ? autos.reduce((a, m) => a + m.ramp_techo, 0) : null,
          buzones: mbs.map(m => ({ email: m.email, auto: !!m.ramp_auto, techo: m.ramp_techo, cap_hoy: capDia(m, hoyD.getTime()) })) };
      } catch (e) { console.error('[li] capacidad email', e.message); }
      // Ritmo máximo por horario y espera mínima entre acciones (una sola acción a la vez por cuenta): ~1,5 h menos por el arranque/cierre aleatorio y el descanso
      const ritmo_max = cuentas.length ? cuentas.reduce((t, a) => t + Math.floor(Math.max(1, (a.hora_fin - a.hora_ini) - ((a.hora_fin - a.hora_ini) >= 6 ? 1.5 : 0.6)) * 3600 / (Math.max(20, a.gap_min || 300) * 1.1)), 0) : null;
      res.json({ email: emailInfo, avance: av, hoy, inv_hist, pasado, resto_hoy, ritmo_max, otras: { secuencias: otras.map(o => ({ id: o.id, nombre: o.nombre, activos: o.activos })), reservado, real7d, en_cola: qo.n }, steps, caps, cuentas: cuentas.length, sin_cuenta: sinCuenta, ramp, drip: sq.drip_per_day || 0, send_days: (() => { const m = String(sq.send_days || '1111100').padEnd(7, '0'), dd = a0 ? (a0.dias || DEF.dias) : null; return dd ? m.split('').map((c, i) => (c === '1' && dd.includes(i + 1) ? '1' : '0')).join('') : m; })(), starts_on: sq.starts_on, tz: sq.timezone || '', contactos: ct });
    } catch (e) { console.error('[li] capacidad', e.message); res.status(500).json({ error: 'No se pudo cargar' }); }
  });

  // Avisos de una secuencia: qué pasos de LinkedIn no se pueden automatizar ahora y se harán a mano
  app.get('/api/li/sequence/:id/avisos', requireAuth, async (req, res) => {
    try {
      const sid = parseInt(req.params.id, 10);
      const { rows: [sq] } = await pool.query(`SELECT id, linkedin_auto, li_plan, li_modo, outbound_client_id FROM sequences WHERE id=$1 AND user_id=$2`, [sid, req.workspaceOwnerId]);
      if (!sq || !sq.linkedin_auto) return res.json({ avisos: [] });
      const { rows: st } = await pool.query(`SELECT accion, COUNT(*)::int AS n FROM sequence_steps WHERE sequence_id=$1 AND canal='linkedin' AND accion IN ('comentario','inmail') GROUP BY accion`, [sid]);
      const n = x => (st.find(r => r.accion === x) || {}).n || 0, avisos = [];
      if (n('comentario') && !process.env.ANTHROPIC_API_KEY) avisos.push({ tipo: 'comentario', msg: 'Falta la clave de IA en el servidor: los pasos «Comentar una publicación» se harán a mano (aparecen como tarea).' });
      if (n('inmail') && sq.li_plan !== 'premium') avisos.push({ tipo: 'inmail', msg: 'La campaña tiene cuenta de LinkedIn gratuita: los pasos de InMail se harán a mano. Si tienes Premium o Sales Navigator, márcalo en la configuración de la campaña.' });
      if (n('inmail') && sq.li_plan === 'premium') {
        const { rows: [bl] } = await pool.query(`SELECT MAX(a.inmail_bloqueado_hasta) AS h FROM li_accounts a WHERE a.user_id=$1 AND ${SQL_CTA('a', '$2')}`, [req.workspaceOwnerId, sq.outbound_client_id || 0]);
        if (bl && bl.h && new Date(bl.h) > new Date()) avisos.push({ tipo: 'inmail', msg: 'LinkedIn no ofreció InMail en el último intento (sin créditos o la suscripción venció): los pasos de InMail van a mano hasta ' + new Date(bl.h).toLocaleString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' }) + '. El resto de pasos sigue normal.' });
      }
      res.json({ avisos });
    } catch (e) { res.json({ avisos: [] }); }
  });

  app.post('/api/li/ext/activar', liAuth, async (req, res) => {
    try {
      const a = req.liAcc;
      // La pausa automática por «3 fallos seguidos» la puede levantar la persona desde FLOW (es una decisión suya y reinicia el contador);
      // las pausas por restricción o aviso de LinkedIn, no: esas solo se levantan desde Nova.
      const porFallos = a.estado === 'pausada' && /fallos seguidos/i.test(a.motivo || '');
      const cumplida = !!a.pausa_hasta && new Date(a.pausa_hasta) <= new Date();
      if ((a.estado === 'restringida' && !cumplida) || (a.estado === 'pausada' && a.pausa_hasta && !cumplida && !porFallos)) return res.json({ ok: false, estado: a.estado, motivo: a.motivo });
      if (a.estado !== 'activa') await pool.query(`UPDATE li_accounts SET estado='activa', motivo='', pausa_hasta=NULL, fallos_seguidos=0 WHERE id=$1`, [a.id]);
      // Al activar NO sale una acción al instante (huella clara: «lo prendí y ya hizo algo»): se sortea una espera de 3–9 min.
      // Solo en modo prueba (botón «Probar ahora») se salta la espera.
      const prueba = !!(req.body && req.body.prueba);
      await pool.query(prueba ? `UPDATE li_accounts SET proxima_accion_at = NOW() - INTERVAL '1 second' WHERE id=$1` : `UPDATE li_accounts SET proxima_accion_at = NOW() + ($2 || ' seconds')::interval WHERE id=$1`, prueba ? [a.id] : [a.id, String(180 + Math.floor(Math.random() * 360))]);
      res.json({ ok: true, estado: 'activa', prueba });
    } catch (e) { console.error('[li] activar', e.message); res.status(500).json({ error: 'Error' }); }
  });

  // ───────── Panel del prospecto: FLOW abierto sobre un perfil de LinkedIn (como el de lemlist) ─────────
  const { miembroNum, slugLimpio, salesLimpia, porId, recordar, resolver } = require('./liPersona');
  const PREFS_DEF = { dup_modo: 'esta', dup_dias_on: false, dup_dias: 30 };
  const leerPrefs = async uid => { const { rows: [p] } = await pool.query(`SELECT dup_modo, dup_dias_on, dup_dias FROM li_ext_prefs WHERE user_id=$1`, [uid]); return p || { ...PREFS_DEF }; };
  const fichaContacto = async (uid, quien) => {
    const { k, posibles } = await resolver(pool, uid, quien);
    if (!k) return { contacto: null, inscrito: [], posibles };
    const { rows: ins } = await pool.query(`SELECT s.id, s.nombre, c.nombre AS campana, cs.estado, cs.paso FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id LEFT JOIN campaigns c ON c.id=s.campaign_id WHERE cs.user_id=$1 AND cs.contact_id=$2 ORDER BY (cs.estado='activo') DESC, cs.created_at DESC`, [uid, k.id]);
    return { contacto: k, inscrito: ins, posibles: [] };
  };
  // ¿Quién es este prospecto en Nova? + a qué secuencias se le puede añadir (las del cliente de esta cuenta, primero).
  app.post('/api/li/ext/prospecto', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {};
      const prefs = await leerPrefs(a.user_id);
      if (!slugLimpio(b.slug) && !salesLimpia(b.sales_url)) return res.json({ contacto: null, inscrito: [], secuencias: [], cliente: null, prefs });
      const f = await fichaContacto(a.user_id, b);
      const { rows: secs } = await pool.query(
        `SELECT s.id, s.nombre, s.estado, c.nombre AS campana, oc.nombre AS cliente, COALESCE(c.outbound_client_id, s.outbound_client_id) AS cliente_id
           FROM sequences s LEFT JOIN campaigns c ON c.id=s.campaign_id LEFT JOIN outbound_clients oc ON oc.id=COALESCE(c.outbound_client_id, s.outbound_client_id)
          WHERE s.user_id=$1 AND s.estado <> 'archivada'
          ORDER BY COALESCE(COALESCE(c.outbound_client_id, s.outbound_client_id) = ANY($2::int[]), FALSE) DESC, s.id DESC LIMIT 200`, [a.user_id, await clientesDe(a)]);
      const cidsA = await clientesDe(a); const { rows: clis } = cidsA.length ? await pool.query(`SELECT id, nombre FROM outbound_clients WHERE id = ANY($1::int[])`, [cidsA]) : { rows: [] }; clis.sort((x, y) => cidsA.indexOf(x.id) - cidsA.indexOf(y.id)); const cl = clis[0] || null;
      res.json({ ...f, cliente: cl || null, clientes: clis, prefs, secuencias: secs.map(s => ({ id: s.id, nombre: s.nombre, estado: s.estado, campana: s.campana || '', cliente: s.cliente || '', del_cliente: s.cliente_id != null && cidsA.includes(s.cliente_id) })) });
    } catch (e) { console.error('[li] prospecto', e.message); res.status(500).json({ error: 'Error' }); }
  });
  // Comentario manual: instrucción lista para pegar en cualquier IA, con la publicación leída en pantalla y la del paso «Comentar» de su secuencia.
  app.post('/api/li/ext/instruccion', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {}, post = String(b.post || '').trim().slice(0, 8000);
      const { promptComentario, limpiaRespuesta } = require('./aiPersonalizeService');
      const respuesta = limpiaRespuesta(b.respuesta);
      if (!respuesta && post.length < 10) return res.json({ error: 'Elige o pega primero la publicación' });
      const k = (await fichaContacto(a.user_id, b)).contacto;
      let paso = null;
      if (k) ({ rows: [paso] } = await pool.query(
        `SELECT s.id AS sequence_id, s.nombre AS seq_nombre, s.outbound_client_id, st.plantilla
           FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id
           JOIN LATERAL (SELECT ss.*, ROW_NUMBER() OVER (ORDER BY ss.dia, ss.orden, ss.id) AS n FROM sequence_steps ss WHERE ss.sequence_id=cs.sequence_id) st ON st.accion='comentario'
          WHERE cs.user_id=$1 AND cs.contact_id=$2 AND cs.estado <> 'finalizado'
          ORDER BY (cs.estado='activo') DESC, (st.n = cs.paso) DESC, (st.n > cs.paso) DESC, st.n LIMIT 1`, [a.user_id, k.id]));
      const prompt = String((paso && paso.plantilla) || '').replace(/<[^>]*>/g, ' ').replace(/[ \t]+/g, ' ').trim();
      const r = await promptComentario(pool, a.user_id, { respuesta, estilo: b.estilo, contexto: b.contexto, contactId: k ? k.id : 0, sequenceId: paso && paso.sequence_id, clienteId: a.outbound_client_id, prompt, post, nombre: String(b.nombre || '').slice(0, 200), titular: String(b.titular || '').slice(0, 300) });
      const { anotarInstruccion } = require('./aiPersonalizeService');
      const reg = k ? await anotarInstruccion(pool, a.user_id, k.id, { post, respuesta, estilo: b.estilo }).catch(e => { console.error('[li] instruccion registro', e.message); return null; }) : null;
      res.json({ ...r, secuencia: paso ? paso.seq_nombre : '', en_nova: !!k, registrado: !!reg });
    } catch (e) { console.error('[li] instruccion', e.message); res.json({ error: 'No se pudo armar la instrucción' }); }
  });
  // Comentario copiado desde FLOW: queda en el historial del contacto (uno por contacto y día), igual que desde la tarea de Nova.
  app.post('/api/li/ext/comentario/log', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {}, texto = String(b.comentario || '').trim().slice(0, 2000);
      if (!texto) return res.json({ error: 'Falta el comentario' });
      const k = (await fichaContacto(a.user_id, b)).contacto;
      if (!k) return res.json({ ok: true, en_nova: false });
      const nota = '💬 Comentario en LinkedIn: ' + texto;
      const { rows: [prev] } = await pool.query(`SELECT id FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo='comentario_li' AND fecha::date = CURRENT_DATE ORDER BY id DESC LIMIT 1`, [a.user_id, k.id]);
      if (prev) await pool.query(`UPDATE activities SET nota=$1, fecha=NOW() WHERE id=$2`, [nota, prev.id]);
      else await pool.query(`INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,$3,'comentario_li','linkedin',$4,NOW(),'hecha')`, [a.user_id, k.id, k.outbound_client_id || null, nota]);
      res.json({ ok: true, en_nova: true });
    } catch (e) { console.error('[li] comentario/log', e.message); res.json({ error: 'No se pudo registrar' }); }
  });
  // «Guardar contacto»: lo crea en Nova (cliente = el de esta cuenta de LinkedIn). Si ya existía, devuelve el que hay (nunca duplica).
  app.post('/api/li/ext/prospecto/guardar', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {}, slug = slugLimpio(b.slug), sales = salesLimpia(b.sales_url), num = miembroNum(b.miembro);
      if (!slug && !sales) return res.status(400).json({ error: 'No pude leer el perfil de LinkedIn' });
      const f = await fichaContacto(a.user_id, b);
      if (f.contacto) return res.json({ ...f, existia: true });
      const t = s => String(s == null ? '' : s).trim().slice(0, 300);
      const partes = t(b.nombre).replace(/,.*$/, '').split(/\s+/).filter(Boolean);
      if (!partes.length) return res.status(400).json({ error: 'Falta el nombre del prospecto' });
      const { rows: [k] } = await pool.query(
        `INSERT INTO lm_contacts (user_id, nombre, apellido, cargo, linkedin, empresa_nombre, ciudad, estado, fuente, outbound_client_id, linkedin_sales_nav, li_member_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'nuevo','extension_linkedin',$8,$9,$10) RETURNING id, outbound_client_id`,
        // desde Sales Navigator no se ve la URL pública: con un id ACoA el enlace /in/ funciona; con ACwA queda solo el de Sales
        [a.user_id, partes[0], partes.slice(1).join(' '), t(b.cargo), slug ? 'https://www.linkedin.com/in/' + slug : (/^ACoA/.test(String(b.miembro || '')) ? 'https://www.linkedin.com/in/' + String(b.miembro).replace(/[^A-Za-z0-9_-]/g, '') : ''), t(b.empresa), t(b.ubicacion), await (async () => { const cs3 = await clientesDe(a); const pedido = parseInt(b.cliente_id, 10) || 0; return cs3.includes(pedido) ? pedido : (cs3[0] || null); })(), sales, num || null]);
      await pool.query(`INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, nota, fecha, estado) VALUES ($1,$2,$3,'nota','Contacto creado · fuente: extensión de LinkedIn (FLOW)',NOW(),'hecha')`, [a.user_id, k.id, k.outbound_client_id]).catch(() => {});
      res.status(201).json({ ...(await fichaContacto(a.user_id, { contact_id: k.id })), existia: false });
    } catch (e) { console.error('[li] prospecto/guardar', e.message); res.status(500).json({ error: 'No se pudo guardar el contacto' }); }
  });
  // «Es esta persona»: ella confirma que el lead de Sales Navigator es un contacto que ya estaba en Nova.
  app.post('/api/li/ext/prospecto/vincular', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {}, cid = parseInt(b.contact_id, 10), sales = salesLimpia(b.sales_url), num = miembroNum(b.miembro);
      const k = cid ? await porId(pool, a.user_id, cid) : null;
      if (!k || !sales) return res.json({ error: 'No pude vincular: vuelve a abrir el perfil' });
      await recordar(pool, a.user_id, k, num, sales);
      await pool.query(`INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, nota, fecha, estado) VALUES ($1,$2,$3,'nota','Vinculado con su perfil de Sales Navigator (FLOW)',NOW(),'hecha')`, [a.user_id, k.id, k.outbound_client_id || null]).catch(() => {});
      res.json(await fichaContacto(a.user_id, { contact_id: k.id }));
    } catch (e) { console.error('[li] prospecto/vincular', e.message); res.json({ error: 'No se pudo vincular' }); }
  });
  // «Añadir a la campaña»: aplica Ajustes → Gestionar duplicados y luego inscribe con la lógica normal de Nova (exclusiones, goteo, cadencia, regla del mismo cliente).
  app.post('/api/li/ext/prospecto/campana', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {}, cid = parseInt(b.contact_id, 10), sid = parseInt(b.sequence_id, 10);
      if (!cid || !sid) return res.status(400).json({ error: 'Faltan datos' });
      const { rows: [k] } = await pool.query(`SELECT id FROM lm_contacts WHERE id=$1 AND user_id=$2`, [cid, a.user_id]);
      const { rows: [s] } = await pool.query(`SELECT id, nombre FROM sequences WHERE id=$1 AND user_id=$2 AND estado <> 'archivada'`, [sid, a.user_id]);
      if (!k || !s) return res.status(404).json({ error: 'No encontrado' });
      const p = await leerPrefs(a.user_id);
      const { rows: ins } = await pool.query(`SELECT cs.sequence_id, cs.estado, s.nombre FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id WHERE cs.user_id=$1 AND cs.contact_id=$2 ORDER BY cs.created_at DESC`, [a.user_id, cid]);
      const omitir = motivo => res.json({ ok: false, omitido: true, motivo });
      const aqui = ins.find(x => x.sequence_id === sid);
      if (aqui) return omitir(`Ya está en «${aqui.nombre}».`);
      if (p.dup_modo === 'activa') {
        const o = ins.find(x => x.estado === 'activo');
        if (o) return omitir(`Se omite: ya está en la secuencia activa «${o.nombre}» (Ajustes → Gestionar duplicados).`);
        if (p.dup_dias_on) {
          const { rows: [r] } = await pool.query(
            `SELECT 1 FROM activities WHERE user_id=$1 AND contact_id=$2 AND estado='hecha' AND fecha > NOW() - ($3 || ' days')::interval
               AND (tipo IN ('email','email_enviado','linkedin_msg','linkedin_connect','linkedin_visita','llamada') OR (tipo='nota' AND nota ~ '\\(automático, extensión\\)[[:space:]]*$')) LIMIT 1`, [a.user_id, cid, String(p.dup_dias)]);
          if (r) return omitir(`Se omite: lo contactaste en los últimos ${p.dup_dias} días (Ajustes → Gestionar duplicados).`);
        }
      } else if (p.dup_modo === 'cualquiera' && ins.length) {
        return omitir(`Se omite: ya está en otra secuencia («${ins[0].nombre}») (Ajustes → Gestionar duplicados).`);
      }
      if (!addMembership) return res.status(500).json({ error: 'No disponible' });
      const r = await addMembership(a.user_id, 'sequence', [cid], sid);
      if (!r || !r.added) return res.json({ ok: false, omitido: true, motivo: (r && r.excluidos) ? 'Se omite: la empresa está en la lista de exclusión.' : 'Nova no lo añadió: ya fue contactado por este cliente o está en marcha en otra secuencia suya.', detalle: r || null });
      res.json({ ok: true, secuencia: s.nombre, detalle: r });
    } catch (e) { console.error('[li] prospecto/campana', e.message); res.json({ ok: false, omitido: true, motivo: e.message || 'No se pudo añadir' }); }
  });
  // Email / teléfono del prospecto: guardar a mano o pedir a Nova que lo busque (mismo buscador y verificador del Lead Manager).
  app.post('/api/li/ext/prospecto/datos', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {}, cid = parseInt(b.contact_id, 10);
      const { rows: [k] } = await pool.query(`SELECT id, email, telefono FROM lm_contacts WHERE id=$1 AND user_id=$2`, [cid, a.user_id]);
      if (!k) return res.status(404).json({ error: 'No encontrado' });
      if (b.accion === 'buscar_email') {
        const { queueVerify } = require('./lmVerifyService');
        await pool.query(`UPDATE lm_contacts SET email_status=NULL WHERE id=$1 AND COALESCE(email,'')=''`, [cid]);
        return res.json({ ok: true, ...queueVerify(pool, a.user_id, [cid]) });
      }
      if (b.accion === 'buscar_telefono') {
        // No hay un buscador de teléfonos: solo se mira lo que Nova ya sabe (otro contacto de la empresa o la ficha de la empresa).
        const { rows: [t] } = await pool.query(`SELECT COALESCE(NULLIF(k.telefono,''), NULLIF(k.movil,'')) AS tel FROM lm_contacts k WHERE k.id=$1`, [cid]);
        return res.json({ ok: true, telefono: (t && t.tel) || '' });
      }
      const sets = [], vals = [cid, a.user_id];
      if (typeof b.email === 'string') {
        const e = b.email.trim().toLowerCase();
        if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return res.status(400).json({ error: 'Ese email no parece válido' });
        vals.push(e); sets.push(`email=$${vals.length}`, `email_status=NULL`, `email_score=NULL`);
      }
      if (typeof b.telefono === 'string') { vals.push(b.telefono.trim().slice(0, 40)); sets.push(`telefono=$${vals.length}`); }
      if (!sets.length) return res.json({ ok: true });
      await pool.query(`UPDATE lm_contacts SET ${sets.join(', ')}, updated_at=NOW() WHERE id=$1 AND user_id=$2`, vals);
      if (typeof b.email === 'string' && b.email.trim()) { try { require('./lmVerifyService').queueVerify(pool, a.user_id, [cid]); } catch (_) {} }
      res.json({ ok: true });
    } catch (e) { console.error('[li] prospecto/datos', e.message); res.status(500).json({ error: 'Error' }); }
  });
  // Ajustes del panel (Gestionar duplicados) + lo que queda por hacer hoy (equivale a los «créditos» de lemlist).
  app.post('/api/li/ext/prefs', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {};
      if (b.guardar) {
        const modo = ['esta', 'activa', 'cualquiera'].includes(b.dup_modo) ? b.dup_modo : 'esta';
        const dias = Math.max(1, Math.min(365, parseInt(b.dup_dias, 10) || 30));
        await pool.query(`INSERT INTO li_ext_prefs (user_id, dup_modo, dup_dias_on, dup_dias, updated_at) VALUES ($1,$2,$3,$4,NOW()) ON CONFLICT (user_id) DO UPDATE SET dup_modo=EXCLUDED.dup_modo, dup_dias_on=EXCLUDED.dup_dias_on, dup_dias=EXCLUDED.dup_dias, updated_at=NOW()`, [a.user_id, modo, !!b.dup_dias_on, dias]);
      }
      const ef = efectivos(a, new Date());
      const { rows: hechas } = await pool.query(`SELECT tipo, COUNT(*)::int n FROM li_actions WHERE account_id=$1 AND estado='done' AND tipo IN ('invite','visit','message','inmail','react','follow','comment') AND (done_at AT TIME ZONE $2)::date = (NOW() AT TIME ZONE $2)::date GROUP BY 1`, [a.id, a.tz || DEF.tz]);
      const por = Object.fromEntries(hechas.map(r => [r.tipo, r.n]));
      const hoy = hechas.reduce((s, r) => s + r.n, 0);
      // en_cola = lo PROGRAMADO PARA HOY (no lo de otros días): sin fecha de espera, o con espera que vence hoy en la hora local de la cuenta
      const { rows: cola } = await pool.query(`SELECT tipo, COUNT(*)::int n FROM li_actions WHERE account_id=$1 AND estado='queued' AND tipo IN ('invite','visit','message','inmail','react','follow','comment') AND (not_before IS NULL OR (not_before AT TIME ZONE $2)::date <= (NOW() AT TIME ZONE $2)::date) GROUP BY 1`, [a.id, a.tz || DEF.tz]);
      res.json({ prefs: await leerPrefs(a.user_id), hoy: { hechas: hoy, tope: ef.total, restantes: Math.max(0, ef.total - hoy), por_tipo: por, en_cola: Object.fromEntries(cola.map(r => [r.tipo, r.n])), topes: { invite: ef.inv, visit: ef.vis, message: ef.msg, inmail: ef.inmail, react: ef.react, follow: ef.follow, comment: ef.comment } } });
    } catch (e) { console.error('[li] prefs', e.message); res.status(500).json({ error: 'Error' }); }
  });

  // Registro de errores de la extensión (para que la persona pueda decir «falló X» y se vea qué pasó). Solo texto corto, nunca datos de LinkedIn.
  app.post('/api/li/ext/log', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {};
      const items = (Array.isArray(b.items) ? b.items : [b]).slice(0, 20);
      for (const it of items) {
        const ctx = it.ctx && typeof it.ctx === 'object' ? JSON.stringify(it.ctx).slice(0, 4000) : null;
        await pool.query(`INSERT INTO li_ext_log (user_id, account_id, nivel, tipo, msg, ctx, version) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
          [a.user_id, a.id, ['error', 'aviso', 'info'].includes(it.nivel) ? it.nivel : 'error', String(it.tipo || '').slice(0, 60), String(it.msg || '').slice(0, 600), ctx, String(it.version || '').slice(0, 20)]);
      }
      await pool.query(`DELETE FROM li_ext_log WHERE account_id=$1 AND id NOT IN (SELECT id FROM li_ext_log WHERE account_id=$1 ORDER BY id DESC LIMIT 500)`, [a.id]);
      res.json({ ok: true });
    } catch (e) { console.error('[li] log', e.message); res.status(500).json({ error: 'Error' }); }
  });
  app.get('/api/li/ext-log', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(`SELECT l.id, l.nivel, l.tipo, l.msg, l.ctx, l.version, l.created_at, a.nombre AS cuenta FROM li_ext_log l LEFT JOIN li_accounts a ON a.id=l.account_id WHERE l.user_id=$1 ORDER BY l.id DESC LIMIT 200`, [req.workspaceOwnerId]);
      res.json(rows);
    } catch (e) { res.status(500).json({ error: 'No se pudo cargar el registro' }); }
  });

  // Alertas que la extensión ve en cualquier pestaña de LinkedIn (aunque no esté ejecutando nada): verificación, captcha, restricción, sesión cerrada.
  // Para el aviso del panel: hasta cuándo está en pausa ESTA cuenta (la del token). Solo lee.
  app.post('/api/li/ext/pausa', liAuth, async (req, res) => {
    try {
      // Tras un aviso de LinkedIn no se piden correos ni teléfonos durante 7 días: hasta cuándo
      const { rows: [d] } = await pool.query(`SELECT MAX(created_at) + INTERVAL '7 days' AS hasta FROM li_events WHERE account_id=$1 AND tipo='alerta' AND detalle ~ '^[a-z_-]+: https?:' AND created_at > NOW() - INTERVAL '7 days'`, [req.liAcc.id]);
      res.json({ estado: req.liAcc.estado, motivo: req.liAcc.motivo, pausa_hasta: req.liAcc.pausa_hasta, datos_hasta: (d && d.hasta) || null });
    } catch (e) { console.error('[li] pausa', e.message); res.status(500).json({ error: 'Error' }); }
  });

  app.post('/api/li/ext/alert', liAuth, async (req, res) => {
    try {
      const a = req.liAcc, b = req.body || {}, tipo = String(b.tipo || '').slice(0, 40), det = `${tipo}: ${String(b.url || '').slice(0, 200)}`;
      // La MISMA página de aviso (misma dirección completa) vista otra vez en 7 días no es un aviso nuevo: es una pestaña vieja que se recargó
      // (por ejemplo al despertar el equipo). Se anota aparte y NO renueva la pausa ni la protección de 7 días.
      if (tipo !== 'sesion_cerrada' && /^https?:/.test(String(b.url || ''))) {
        const { rows: [rep] } = await pool.query(`SELECT 1 FROM li_events WHERE account_id=$1 AND tipo='alerta' AND detalle=$2 AND created_at > NOW() - INTERVAL '7 days' LIMIT 1`, [a.id, det]);
        if (rep) {
          await pool.query(`INSERT INTO li_events (user_id, account_id, tipo, slug, detalle) VALUES ($1,$2,'alerta_repetida','',$3)`, [a.user_id, a.id, det]);
          return res.json({ ok: true, repetida: true });
        }
      }
      await pool.query(`INSERT INTO li_events (user_id, account_id, tipo, slug, detalle) VALUES ($1,$2,'alerta','',$3)`, [a.user_id, a.id, det]);
      if (tipo === 'sesion_cerrada') {
        await pool.query(`UPDATE li_accounts SET estado='desconectada', motivo='LinkedIn cerró la sesión de este Chrome' WHERE id=$1 AND estado='activa'`, [a.id]);
      } else if (['captcha', 'identity-verification', 'login-restriction', 'account-restricted', 'invitation-limit'].includes(tipo)) {
        await pausar(pool, a.id, PAUSA_RESTRICCION_H, 'restringida', `LinkedIn mostró «${tipo}»: pausa de 48 h. Entra a mano, revisa el aviso y reduce los topes`, true);
      }
      res.json({ ok: true });
    } catch (e) { console.error('[li] alert', e.message); res.status(500).json({ error: 'Error' }); }
  });

  // «LinkedIn automático» por secuencia + feed de eventos para el panel
  app.put('/api/li/sequence/:id', requireAuth, async (req, res) => {
    try {
      const mb = (req.body || {}).modo, modo = mb === 'auto' ? 'auto' : 'asistido', auto = mb ? mb !== 'manual' : !!(req.body || {}).auto;
      const { rows: [sq] } = await pool.query(`UPDATE sequences SET linkedin_auto=$3, li_modo=$4, li_plan=COALESCE($5, li_plan) WHERE id=$1 AND user_id=$2 RETURNING id, linkedin_auto, li_modo, outbound_client_id`, [parseInt(req.params.id, 10), req.workspaceOwnerId, auto, modo, ['gratis', 'premium'].includes((req.body || {}).plan) ? req.body.plan : null]);
      if (!sq) return res.status(404).json({ error: 'Secuencia no encontrada' });
      const { rows: [cu] } = await pool.query(`SELECT COUNT(*)::int AS n FROM li_accounts a WHERE a.user_id=$1 AND ${SQL_CTA('a', '$2')}`, [req.workspaceOwnerId, sq.outbound_client_id || 0]);
      res.json({ ok: true, auto: sq.linkedin_auto, modo: sq.li_modo, cuentas_del_cliente: cu.n });
    } catch (e) { res.status(500).json({ error: 'No se pudo guardar' }); }
  });
  app.get('/api/li/events', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(`SELECT e.id, e.account_id, e.tipo, e.slug, e.detalle, e.created_at FROM li_events e WHERE e.user_id=$1 ORDER BY e.id DESC LIMIT 60`, [req.workspaceOwnerId]);
      res.json(rows);
    } catch (e) { res.status(500).json({ error: 'Error' }); }
  });
  app.get('/api/li/queue/:id/snapshot', requireAuth, async (req, res) => {
    try {
      const { rows: [r] } = await pool.query(`SELECT snapshot FROM li_actions WHERE id=$1 AND user_id=$2`, [parseInt(req.params.id, 10), req.workspaceOwnerId]);
      res.type('text/plain').send(r ? r.snapshot : '');
    } catch (e) { res.status(500).send(''); }
  });

  // Eventos que la extensión observa (invitación aceptada, respuesta recibida…)
  // Sales Navigator: FLOW manda las conversaciones que ve (al revisar la bandeja y mientras trabajas allí) y, después, los datos de contacto que Nova le pidió
  const salesOcupada = new Set();
  app.post('/api/li/ext/sales', liAuth, async (req, res) => {
    const a = req.liAcc, b = req.body || {};
    // Solo la cuenta ligada: con otro LinkedIn abierto en este Chrome no se registra nada
    if (!a.li_slug || String(b.li_slug || '').toLowerCase() !== a.li_slug) return res.json({ ok: false, motivo: 'cuenta_distinta' });
    // Cuenta en pausa o restringida: no se le pide nada a LinkedIn
    if (a.estado !== 'activa') return res.json({ ok: false, motivo: 'cuenta_' + a.estado });
    const abierto = !!b.perfil;   // un perfil abierto no espera a la lectura de la bandeja
    if (!abierto && salesOcupada.has(a.id)) return res.json({ ok: false, motivo: 'ocupada' });
    if (!abierto) salesOcupada.add(a.id);
    try {
      { const cs2 = await clientesDe(a);
        if (cs2.length) {
          const { rows: off } = await pool.query(`SELECT outbound_client_id FROM campaigns WHERE outbound_client_id = ANY($1::int[]) AND estado NOT IN ('cerrada','archivada') GROUP BY outbound_client_id HAVING bool_and(COALESCE(config->'planificacion'->>'li_detectar','true') = 'false')`, [cs2]);
          if (off.length === cs2.length) return res.json({ ok: false, motivo: 'sin_deteccion' });
        }
      }
      if (b.preguntar) return res.json({ ok: true });
      if (Array.isArray(b.contactos)) return res.json({ ok: true, ...(await sales.guardarContactos(a, b.contactos)) });
      // Tras un captcha o un cierre de sesión, una semana sin pedir fichas de contacto
      const { rows: [aviso] } = await pool.query(`SELECT 1 FROM li_events WHERE account_id=$1 AND tipo='alerta' AND detalle ~ '^[a-z_-]+: https?:' AND created_at > NOW() - INTERVAL '7 days' LIMIT 1`, [a.id]);
      if (b.siguiente) return res.json({ ok: true, ...(aviso ? { pedir: [] } : await sales.siguienteFicha(a)) });
      if (abierto) return res.json({ ok: true, ...(await sales.procesarPerfil(a, b.perfil, { pedirFichas: !aviso })) });
      res.json({ ok: true, ...(await sales.procesarHilos(a, b.hilos, { pedirFichas: !aviso })) });
    } catch (e) { console.error('[li] sales', e.message); res.status(500).json({ error: 'Error' }); }
    finally { if (!abierto) salesOcupada.delete(a.id); }
  });

  // FLOW vio que la persona envió una invitación o un mensaje a mano en LinkedIn: Nova anota desde QUÉ perfil, cuenta contra el tope semanal de ese perfil
  // y, si el contacto tenía esa tarea pendiente en una secuencia, la da por hecha (igual que «Tarea hecha»).
  app.post('/api/li/ext/enviado', liAuth, async (req, res) => {
    const a = req.liAcc, b = req.body || {};
    try {
      if (!a.li_slug || String(b.li_slug || '').toLowerCase() !== a.li_slug) return res.json({ ok: false, motivo: 'cuenta_distinta' });
      const tipo = b.tipo === 'invite' ? 'invite' : b.tipo === 'message' ? 'message' : null;
      if (!tipo) return res.status(400).json({ error: 'Tipo no válido' });
      const slug = slugDe(b.url) || '';
      const nombre = String(b.nombre || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      const texto = String(b.texto || '').replace(/\r/g, '').trim().slice(0, 5000);
      const desde = 'LinkedIn · ' + (a.li_slug || (a.nombre || '').split(' · ').pop());
      const clientes = await clientesDe(a);
      let k = null;
      if (clientes.length && slug) {
        const { rows } = await pool.query(`SELECT k.id, k.disposition, k.li_aceptado_at, k.outbound_client_id FROM lm_contacts k WHERE k.user_id=$1 AND k.outbound_client_id = ANY($2::int[])
            AND lower(split_part(split_part(regexp_replace(k.linkedin,'[?#].*$',''),'/in/',2),'/',1)) = $3 LIMIT 2`, [a.user_id, clientes, slug]);
        if (rows.length === 1) k = rows[0];
      }
      if (!k && clientes.length && nombre) {
        const { rows } = await pool.query(`SELECT k.id, k.disposition, k.li_aceptado_at, k.outbound_client_id FROM lm_contacts k WHERE k.user_id=$1 AND k.outbound_client_id = ANY($2::int[]) AND lower(trim(concat_ws(' ', k.nombre, k.apellido))) = lower($3) LIMIT 2`, [a.user_id, clientes, nombre]);
        if (rows.length === 1) k = rows[0];
      }
      await pool.query(`INSERT INTO li_events (user_id, account_id, tipo, slug, detalle) VALUES ($1,$2,$3,$4,$5)`,
        [a.user_id, a.id, tipo === 'invite' ? 'invitacion_enviada' : 'mensaje_enviado', slug || '', (nombre + (b.con_nota ? ' · con nota' : '') + (k ? ' · contacto ' + k.id : ' · sin contacto en Nova')).slice(0, 300)]);
      if (!k) return res.json({ ok: true, contacto: false });
      await pool.query(`UPDATE lm_contacts SET li_cuenta_id=$2 WHERE id=$1`, [k.id, a.id]);
      let hecho = null;
      if (avanzarPaso) {
        const se = sendEngine();
        const { rows: insc } = await pool.query(`SELECT cs.sequence_id, cs.paso, cs.estado FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id WHERE cs.user_id=$1 AND cs.contact_id=$2 AND cs.estado='activo' AND s.estado='activa' ORDER BY cs.created_at DESC NULLS LAST`, [a.user_id, k.id]);
        for (const e of insc) {
          const { rows: steps } = await pool.query(`SELECT id, dia, canal, accion, titulo, espera_dias, cond, cond_step_id, conds, cond_dias FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [e.sequence_id]);
          const eff = await se.nextEffIdx(pool, steps, { contact_id: k.id, disposition: k.disposition, li_aceptado_at: k.li_aceptado_at }, (e.paso || 1) - 1, 'look');
          const st = eff >= 0 ? steps[eff] : null;
          const coincide = st && st.canal === 'linkedin' && (tipo === 'invite' ? ['invite', 'invite_nota'].includes(st.accion) : st.accion === 'mensaje');
          if (!coincide) continue;
          await pool.query(`INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado, enviado_texto, enviado_desde) VALUES ($1,$2,$3,'linkedin_msg','linkedin',$4,NOW(),'hecha',$5,$6)`,
            [a.user_id, k.id, k.outbound_client_id || null, `Paso ${e.paso}: ${ETQ_ACCION[st.accion] || 'LinkedIn'}`, texto || null, desde]);
          // siguiente paso que le aplica a la persona (saltando ramas): mismo cálculo que al marcar «Tarea hecha»
          const sig = await se.nextEffIdx(pool, steps, { contact_id: k.id, disposition: k.disposition, li_aceptado_at: k.li_aceptado_at }, eff + 1, 'look');
          await avanzarPaso(a.user_id, e.sequence_id, k.id, sig < 0 ? { estado: 'terminado' } : { paso: sig + 1 });
          hecho = { secuencia: e.sequence_id, paso: e.paso };
          break;
        }
      }
      if (!hecho) await pool.query(`INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado, enviado_texto, enviado_desde) VALUES ($1,$2,$3,'linkedin_msg','linkedin',$4,NOW(),'hecha',$5,$6)`,
        [a.user_id, k.id, k.outbound_client_id || null, tipo === 'invite' ? (b.con_nota ? 'Invitación con nota enviada a mano' : 'Invitación enviada a mano') : 'Mensaje directo enviado a mano', texto || null, desde]);
      res.json({ ok: true, contacto: true, tarea_hecha: hecho });
    } catch (e) { console.error('[li] enviado', e.message); res.status(500).json({ error: 'Error' }); }
  });

  app.post('/api/li/ext/event', liAuth, async (req, res) => {
    try {
      const b = req.body || {}, tipo = String(b.tipo || '').slice(0, 30), slug = slugDe(b.url) || String(b.slug || '').toLowerCase().slice(0, 120);
      if (!['aceptada', 'respuesta'].includes(tipo)) return res.status(400).json({ error: 'Evento no válido' });
      await pool.query(`INSERT INTO li_events (user_id, account_id, tipo, slug, detalle) VALUES ($1,$2,$3,$4,$5)`, [req.liAcc.user_id, req.liAcc.id, tipo, slug, String(b.detalle || '').slice(0, 500)]);
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: 'Error' }); }
  });
}

module.exports = { mount, evaluar, efectivos, localParts, slugDe, DEF, hash };

'use strict';
// Avisos de Slack en tiempo real («burbuja» arriba a la derecha, como WhatsApp).
//
// Slack no empuja eventos a estas conexiones (cada Slack se conecta con su propio token, sin suscripción a eventos), así que el SERVIDOR pregunta —una sola vez por Slack, no una por
// ventana abierta— y avisa por el mismo canal de avisos en tiempo real que ya usa WhatsApp (services/notify.js → NovaToast).
//
// Dos carriles, para no pasarse del límite de peticiones de Slack:
//   · carril lento (cada ~60 s): lista de conversaciones + actividad de cada una (lo MISMO que ya calcula el contador de no leídos, que lo guarda 60 s). Detecta lo que hubiera en cualquiera.
//   · carril rápido (cada 15 s): solo las conversaciones «calientes» (las 6 con más actividad + las que tienen sin leer): conversations.history desde el último mensaje visto.
//
// Qué avisa (como Slack): mensajes directos y grupos de directos; en canales SOLO si te mencionan (@tú, @channel, @here, @everyone). No avisa lo que escribiste tú, ni lo de canales silenciados,
// ni lo que ya había al arrancar el servidor (la primera pasada solo toma la línea base). El aviso va únicamente a quien conectó ese Slack.
const notify = require('./notify');

const INTERVALO_MS = 15_000, ESCANEO_MS = 60_000, NOMBRES_MS = 10 * 60_000, CALIENTES = 6, MAX_CALIENTES = 12;
const SUBTIPOS_OK = new Set([undefined, 'file_share', 'thread_broadcast', 'me_message']);
const _st = new Map();                       // id del Slack -> { last, caliente, escaneoAt, canales, mutes, nombres, avatares, nombresAt, backoff }
let _emit = (wid, aviso) => notify.push(wid, aviso);
const setEmitter = fn => { _emit = fn; };    // (solo para pruebas: ver qué avisaría sin enviarlo)

// El texto de Slack trae marcas (<@U123>, <https://…|texto>, &amp;…): se deja legible.
function limpiar(t, nombres = {}) {
  return String(t || '')
    .replace(/<@([A-Z0-9]+)(?:\|[^>]*)?>/g, (_, id) => '@' + (nombres[id] || 'alguien'))
    .replace(/<#[A-Z0-9]+\|([^>]*)>/g, '#$1')
    .replace(/<!(here|channel|everyone)(?:\|[^>]*)?>/g, '@$1')
    .replace(/<(https?:[^|>]+)\|([^>]*)>/g, '$2').replace(/<(https?:[^>]+)>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

async function nuevos(slackSvc, w, st, id, prev) {
  const h = await slackSvc.historial(w, id, { limit: 5, oldest: prev });
  const msgs = (h.mensajes || []).filter(m => parseFloat(m.ts) > parseFloat(prev)).sort((a, b) => parseFloat(a.ts) - parseFloat(b.ts));
  if (!msgs.length) return;
  st.last[id] = msgs[msgs.length - 1].ts;                       // se anota ANTES de avisar: un mensaje nunca avisa dos veces
  if (st.mutes.has(id)) return;                                 // canal silenciado
  const c = st.canales.find(x => x.id === id) || {}, esDm = !!(c.is_im || c.is_mpim), yo = w.slack_user_id || '';
  for (const m of msgs.slice(-3)) {
    if (yo && m.user === yo) continue;                          // lo escribí yo (desde Nova, el celular o Slack)
    if (m.user === 'USLACKBOT') continue;                       // mensajes automáticos de Slackbot (promociones, recordatorios del sistema)
    if (m.bot_id && !esDm) continue;
    if (!SUBTIPOS_OK.has(m.subtype)) continue;                  // entradas/salidas de canal, cambios de tema…
    const txt = String(m.text || '');
    const menciona = (yo && txt.includes('<@' + yo + '>')) || /<!(channel|here|everyone)/.test(txt);
    if (!esDm && !menciona) continue;                           // en canales, solo si te mencionan
    const quien = st.nombres[m.user] || m.username || 'Slack';
    const cuerpo = limpiar(txt, st.nombres) || (m.files && m.files.length ? '📎 ' + (m.files[0].name || 'archivo') : '');
    _emit(w.user_id, {
      kind: 'slack', para: w.connected_by || w.user_id,
      titulo: esDm ? quien : `${quien} en #${c.name || 'canal'}`,
      texto: cuerpo.length > 140 ? cuerpo.slice(0, 137) + '…' : cuerpo,
      avatar: st.avatares[m.user] || '', ws: w.id, canal: id, ts: m.ts, es_dm: esDm, menciona,
    });
  }
}

async function revisar(pool, slackSvc, w) {
  let st = _st.get(w.id);
  if (!st) { st = { last: {}, caliente: [], escaneoAt: 0, canales: [], mutes: new Set(), nombres: {}, avatares: {}, nombresAt: 0, backoff: 0 }; _st.set(w.id, st); }
  const ahora = Date.now();
  if (ahora < st.backoff) return;
  try {
    if (ahora - st.nombresAt > NOMBRES_MS) {
      const m = await slackSvc.miembros(w);
      st.nombres = m.indice || {}; st.avatares = {};
      (m.miembros || []).forEach(u => { if (u.avatar) st.avatares[u.id] = u.avatar; });
      st.nombresAt = ahora;
    }
    if (ahora - st.escaneoAt > ESCANEO_MS) {
      st.escaneoAt = ahora;
      const { canales } = await slackSvc.canales(w); st.canales = canales;
      const { rows } = await pool.query('SELECT canal_id FROM slack_mutes WHERE workspace_id=$1', [w.id]);
      st.mutes = new Set(rows.map(r => r.canal_id));
      const d = await slackSvc.noLeidos(w, canales), act = d.actividad || {};
      for (const [id, ts] of Object.entries(act)) {
        const prev = st.last[id];
        if (prev === undefined) { st.last[id] = ts; continue; }               // primera vez: línea base, sin avisar
        if (parseFloat(ts) > parseFloat(prev)) await nuevos(slackSvc, w, st, id, prev);
      }
      st.caliente = Object.entries(act).sort((a, b) => parseFloat(b[1]) - parseFloat(a[1])).slice(0, CALIENTES).map(x => x[0]);
      for (const id of Object.keys(d.porCanal || {})) if (!st.caliente.includes(id) && st.caliente.length < MAX_CALIENTES) st.caliente.push(id);
    } else {
      for (const id of st.caliente) { const prev = st.last[id]; if (prev !== undefined) await nuevos(slackSvc, w, st, id, prev); }
    }
  } catch (e) {
    if (/limitando|ratelimited/i.test(e.message)) st.backoff = Date.now() + 60_000;   // Slack pide calma: se espera un minuto
    else console.warn(`[slack-notif] espacio ${w.id}: ${e.message}`);
  }
}

function start({ pool, slackSvc }) {
  let ocupado = false;
  const t = setInterval(async () => {
    if (ocupado) return; ocupado = true;
    try {
      const { rows } = await pool.query(`SELECT * FROM slack_workspaces WHERE estado='conectado'`);
      for (const w of rows) await revisar(pool, slackSvc, w);
    } catch (e) { console.warn('[slack-notif]', e.message); } finally { ocupado = false; }
  }, INTERVALO_MS);
  if (t.unref) t.unref();
}

module.exports = { start, _t: { revisar, nuevos, limpiar, setEmitter, _st } };

// ─────────────────────────────────────────────────────────────────────
// Send Engine — motor de envío automático de secuencias (LM Fase A)
//
// Worker in-process (setInterval 60s). Por cada workspace con envío activado:
//   1. Respeta ventana horaria (timezone local), fin de semana, límite diario
//      y throttle entre envíos. Máx 1 email por workspace por tick.
//   2. Toma el enrolamiento activo más atrasado (next_action_at <= NOW).
//   3. Paso 'email'  → renderiza plantilla, agrega tracking, envía por Gmail.
//      Paso manual   → crea activity pendiente (LinkedIn/llamada/tarea) y avanza.
//   4. NUNCA envía a un contacto con email vacío, sin verificar o inválido:
//      pausa el enrolamiento con paused_reason y crea tarea manual.
//
// Estado persiste en DB (next_action_at): si PM2 reinicia, retoma solo.
// ─────────────────────────────────────────────────────────────────────

const crypto = require('crypto');
const calendario = require('./calendario');
const horaContacto = require('./horaContacto');
const liquid = require('./liquid');   // mismo archivo que usa la app para la vista previa

let _timer = null;
let _running = false;
let _lastTickAt = 0; // heartbeat: para diagnosticar si el motor dejó de tiquear en silencio
let _lastHeartbeatAt = 0;

// Estados de verificación con los que SÍ se permite enviar.
// 'manual' = email ingresado/confirmado a mano por la usuaria (se confía sin sonda SMTP).
const SENDABLE_STATUS = ['valid', 'catch-all', 'risky', 'manual'];

// ── A/B: selección de variante — MISMA regla determinista que el frontend ──
// (random: (contact_id + step_id) % n · segment: match de variant_field en targets)
// Así la variante que Jenny ve en la tarea manual y la que envía el motor coinciden.
function stepVariants(st) {
  const v = Array.isArray(st.variants) ? st.variants.filter(x => x && ((x.cuerpo || '').trim() || (x.nombre || '').trim())) : [];
  if (v.length) return v;
  return [{ nombre: 'A', cuerpo: st.plantilla || '', targets: [] }];
}
// Idiomas que habla el contacto (principal primero). lm_contacts.idiomas = [{idioma, nivel}] (jsonb); tolera texto JSON.
function langList(ctx) {
  let a = ctx && ctx.idiomas;
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch (_) { a = []; } }
  // Orden por prioridad: el de mayor nivel primero (nativo > avanzado > …); a igual nivel, el orden de su lista.
  const geo = require('./geoService');
  const arr = (Array.isArray(a) ? a : []).map((x, i) => ({ nm: (x && typeof x === 'object') ? x.idioma : x, r: geo._nivelRank ? geo._nivelRank(x && typeof x === 'object' ? x.nivel : '') : 0, i })).filter(x => x.nm);
  return arr.sort((p, q) => (q.r - p.r) || (p.i - q.i)).map(x => x.nm);
}
function pickVariant(st, ctx) {
  const vars = stepVariants(st);
  if (vars.length <= 1) return vars[0];
  const mode = st.variant_mode || 'off';
  if (mode === 'segment' && st.variant_field) {
    const nz = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const val = nz(ctx[st.variant_field] != null && ctx[st.variant_field] !== '' ? ctx[st.variant_field] : (ctx._extra || {})[st.variant_field]);   // también campos de la empresa (company_segmento…) que viven en _extra
    // Varios mensajes del MISMO idioma = test A/B dentro de ese idioma (se reparten al azar de forma estable por contacto)
    let hits = vars.filter(v => (Array.isArray(v.targets) ? v.targets : []).some(t => nz(t) === val));
    // Segmento por idioma: si no hay mensaje en su idioma principal, se prueba con los demás idiomas que habla (en orden).
    if (!hits.length && st.variant_field === 'idioma') {
      for (const l of langList(ctx)) { hits = vars.filter(v => (Array.isArray(v.targets) ? v.targets : []).some(t => nz(t) === nz(l))); if (hits.length) break; }
    }
    if (hits.length > 1) return hits[Math.abs((ctx.contact_id || 0) + (st.id || 0)) % hits.length];
    return hits[0] || vars[0];
  }
  if (mode === 'random') return vars[Math.abs((ctx.contact_id || 0) + (st.id || 0)) % vars.length];
  return vars[0];
}

// Un email sin texto no se redacta ni se envía NUNCA: el paso no tiene mensaje escrito (o quedó vacío tras reemplazar variables).
const blankBody = x => !String(x == null ? '' : x).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();
function stepHasCopy(st) {
  if (!st) return false;
  if (!blankBody(st.plantilla)) return true;
  return (Array.isArray(st.variants) ? st.variants : []).some(v => v && !blankBody(v.cuerpo));
}
// Paso "por idioma" (segmento sobre el campo idioma): si el contacto TIENE idioma y ningún mensaje del paso lo cubre, devuelve ese idioma.
// Sin idioma conocido no se bloquea nada (se usa el mensaje base). Solo se aplica si la secuencia tiene idioma_faltante='detener'.
function idiomaGap(step, enr) {
  if (!step || step.variant_mode !== 'segment' || step.variant_field !== 'idioma') return '';
  if ((enr.idioma_faltante || 'base') !== 'detener') return '';
  const lang = String(enr.idioma || '').trim(); if (!lang) return '';
  const nz = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const vars = stepVariants(step);
  const cubre = l => vars.some(v => (Array.isArray(v.targets) ? v.targets : []).some(t => nz(t) === nz(l)));
  // Basta con que el paso tenga mensaje en CUALQUIER idioma que el contacto habla.
  return (cubre(lang) || langList(enr).some(cubre)) ? '' : lang;
}

// ── Campos personalizados como variables: cada campo con nombre (Configuración → Campos personalizados) se usa como {{nombre_del_campo}} ──
const _CF_KEYS = Array.from({ length: 10 }, (_, i) => 'campo' + (i + 1));
function _slugVar(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }
// Un campo personalizado se puede escribir en español o en inglés dentro del mensaje: {{competidor_1}} o {{competitor_1}}.
// (Las variantes por idioma suelen llevar el nombre traducido; sin esto el dato existe pero la variable sale sin resolver.)
// Dominio inexistente (NXDOMAIN): un email como «hola@empresa.comconecto» (texto pegado tras el .com) rebota seguro y daña la reputación del buzón.
// Solo se bloquea el «dominio no existe»; cualquier otro fallo de DNS (timeout, SERVFAIL) NO bloquea.
const _dnsP = require('dns').promises;
const _deadCache = new Map();
async function emailDomainDead(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) return true;
  const d = e.split('@')[1];
  const hit = _deadCache.get(d);
  if (hit && Date.now() - hit.t < 6 * 3600e3) return hit.dead;
  let dead = false;
  try { await _dnsP.resolveMx(d); }
  catch (err) {
    if (err.code === 'ENOTFOUND') dead = true;
    else if (err.code === 'ENODATA') { try { await _dnsP.resolve4(d); } catch (e2) { dead = e2.code === 'ENOTFOUND' || e2.code === 'ENODATA'; } }
  }
  _deadCache.set(d, { dead, t: Date.now() });
  return dead;
}
const _VAR_WORDS = { competidor: 'competitor', competidores: 'competitors', empresa: 'company', ciudad: 'city', pais: 'country', cliente: 'client', clientes: 'clients', agencia: 'agency', agencias: 'agencies', ubicacion: 'location', industria: 'industry', zona: 'area', sitio: 'site', producto: 'product', servicio: 'service' };
const _VAR_WORDS_REV = Object.fromEntries(Object.entries(_VAR_WORDS).map(([a, b]) => [b, a]));
function _slugAliases(slug) {
  const w = String(slug).split('_');
  return [...new Set([w.map(x => _VAR_WORDS[x] || x).join('_'), w.map(x => _VAR_WORDS_REV[x] || x).join('_')])].filter(a => a && a !== slug);
}
const _cfLabelCache = new Map();   // user_id → { t, rows }
async function _cfLabels(pool, uid) {
  const hit = _cfLabelCache.get(uid);
  if (hit && Date.now() - hit.t < 60000) return hit.rows;
  const { rows } = await pool.query("SELECT entity, field_key, label FROM lm_custom_field_labels WHERE user_id=$1 AND label <> ''", [uid]);
  _cfLabelCache.set(uid, { t: Date.now(), rows });
  return rows;
}
// Un campo personalizado que se usa dentro de un mensaje es un dato corto (un nombre, una ciudad…). Si trae un texto larguísimo o con saltos de
// línea (p. ej. un prompt de IA pegado por error en la celda), NO se inserta en el mensaje: se trata como vacío y el motor lo avisa en vez de enviarlo.
const _saneVar = v => { const s = String(v == null ? '' : v); return !(s.length > 240 || (s.length > 100 && s.includes('\n'))); };
const _hostDe = u => String(u || '').trim().replace(/^[a-z]+:\/\//i, '').replace(/^www\./i, '').split(/[\/?#\s]/)[0].toLowerCase();
// Deja en ctx._custom los valores de los campos personalizados (de la empresa y del contacto) por nombre-variable. Nunca rompe el envío.
async function attachCustom(pool, ctx, uidFallback) {
  try {
    const uid = ctx.user_id || uidFallback, cid = ctx.contact_id;
    if (!uid || !cid) return ctx;
    const { rows: [k] } = await pool.query('SELECT * FROM lm_contacts WHERE id=$1 AND user_id=$2', [cid, uid]);
    if (!k) return ctx;
    let co = {};
    if (k.company_id) { const r = await pool.query('SELECT * FROM lm_companies WHERE id=$1 AND user_id=$2', [k.company_id, uid]); co = r.rows[0] || {}; }
    // Datos para TODAS las variables del selector (contacto y empresa): antes el motor solo conocía unas pocas y el resto salía en blanco.
    ctx._extra = {
      personal_email: k.email_personal, phone: k.telefono, mobile: k.movil, seniority: k.seniority, department: k.departamento, departamento: k.departamento,
      buyer_role: k.buyer_role, contact_priority: k.contact_priority, linkedin: k.linkedin, region: k.region, stage: k.estado, source: k.fuente,
      company_name: co.nombre || k.empresa_nombre,
      // Sin dominio ni web en la empresa, vale el del email profesional (la misma regla con la que se revisa DKIM · DMARC · SPF).
      company_domain: co.dominio || _hostDe(co.website) || require('./columnService').dominioDe({ email: k.email }), company_website: co.website, company_industry: co.industria,
      company_size: co.tamano, company_revenue: co.ingresos, company_city: co.ciudad, company_country: co.pais, company_target_tier: co.target_tier,
      company_segmento: co.segmento, company_linkedin: co.linkedin,
    };
    // Variables propias del prospecto. De menor a mayor prioridad (la última manda): columnas importadas de la empresa y del
    // contacto, columnas de IA (generales y de esta secuencia) y columnas / campos personalizados.
    const out = {};
    const pon = (nombre, v) => {
      const slug = _slugVar(nombre);
      if (!slug || v == null || typeof v === 'object') return;
      const s = String(v).trim();
      if (!s || !_saneVar(s)) return;
      out[slug] = s; _slugAliases(slug).forEach(a => { if (!(a in out)) out[a] = s; });
    };
    for (const raw of [co.raw, k.raw]) if (raw && typeof raw === 'object') for (const [n, v] of Object.entries(raw)) pon(n, v);
    try {
      const { rows: ia } = await pool.query(
        `SELECT a.clave, a.nombre, v.valor FROM ai_column_values v JOIN ai_columns a ON a.id=v.column_id
          WHERE a.user_id=$1 AND v.estado='listo' AND v.valor<>'' AND (a.scope_type='global' OR (a.scope_type='sequence' AND a.scope_id=$4))
            AND ((a.entidad='contacto' AND v.entity_id=$2) OR (a.entidad='empresa' AND v.entity_id=$3))
          ORDER BY (a.scope_type='sequence'), a.id`, [uid, cid, k.company_id || 0, ctx.sequence_id || 0]);
      for (const r of ia) { pon(r.nombre, r.valor); pon(r.clave, r.valor); }
    } catch (e) { console.warn('[sendEngine] columnas de IA:', e.message); }
    for (const l of await _cfLabels(pool, uid)) pon(l.label, (l.entity === 'company' ? co : k)[l.field_key]);
    ctx._custom = out;
  } catch (err) { console.warn('[sendEngine] campos personalizados:', err.message); }
  return ctx;
}

// Destino del envío: SIEMPRE el email profesional. El personal solo entra cuando el profesional no está disponible
// (vacío o rebotado) Y el personal no rebotó ya. Con eso el contacto sigue en la secuencia en vez de quedar pausado.
async function _destino(pool, enr) {
  const pers = String(enr.email_personal || '').trim();
  const profOk = enr.email && enr.email_status !== 'invalid';
  if (profOk || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pers)) return enr;
  const { rows: [rb] } = await pool.query(`SELECT 1 FROM lm_messages WHERE user_id=$1 AND contact_id=$2 AND estado='bounced' AND lower(to_email)=lower($3) LIMIT 1`, [enr.user_id, enr.contact_id, pers]);
  if (rb) return enr;   // el personal ya rebotó: no se insiste
  enr.email_profesional = enr.email || '';
  enr.email = pers; enr.email_status = ''; enr.destino_personal = true;
  return enr;
}

// ── Render de plantillas: {{first_name}}, {{company}}, {{title}}, … ──
function renderTemplate(str, ctx) {
  return liquid.render(str, _envLiquid(ctx));
}
function _envLiquid(ctx, extra) {
  const valor = _valorDe(ctx);
  // {{ "now" }} es la hora prevista de envío (un borrador por aprobar se redacta antes), en la zona de la secuencia.
  const prevista = ctx.next_action_at ? new Date(ctx.next_action_at) : null;
  return Object.assign({ valor: k => valor(k) || null, semilla: ctx.contact_id || ctx.id || ctx.email, tz: ctx.seq_timezone || ctx.seq_tz, now: prevista && prevista > new Date() ? prevista : new Date() }, extra);
}
// Valor de una variable para un contacto. Orden: datos básicos → datos del selector → columnas propias → otros nombres de lo mismo.
function _valorDe(ctx) {
  const map = {
    first_name: ctx.nombre, last_name: ctx.apellido,
    full_name:  [ctx.nombre, ctx.apellido].filter(Boolean).join(' '),
    email:      ctx.email,  title: ctx.cargo,
    company:    ctx.company_nombre || ctx.empresa_nombre,
    city:       ctx.ciudad, country: ctx.pais,
    // alias en español (mismas variables)
    nombre: ctx.nombre, apellido: ctx.apellido, cargo: ctx.cargo,
    empresa: ctx.company_nombre || ctx.empresa_nombre, ciudad: ctx.ciudad, pais: ctx.pais,
  };
  const custom = ctx._custom || {}, extra = ctx._extra || {};
  // Mismos nombres alternativos que reconoce la vista previa. Si tienes una columna propia con ese nombre, manda la tuya.
  const alias = {};
  const igual = (nombres, v) => nombres.split(' ').forEach(n => { alias[n] = v; });
  igual('firstname name first', ctx.nombre); igual('lastname last surname', ctx.apellido); igual('fullname nombre_completo', map.full_name);
  igual('correo', ctx.email); igual('email_personal correo_personal', extra.personal_email); igual('telefono tel', extra.phone); igual('movil celular cell', extra.mobile);
  igual('job_title jobtitle puesto position', ctx.cargo); igual('buyerrole rol_compra', extra.buyer_role); igual('priority prioridad', extra.contact_priority);
  igual('state', extra.region); igual('estado', extra.stage); igual('fuente', extra.source); igual('cuenta account', map.company);
  igual('company_dominio domain dominio domaine', extra.company_domain); igual('company_industria', extra.company_industry);
  igual('company_tamano', extra.company_size); igual('company_ingresos', extra.company_revenue); igual('company_segment segmento icp', extra.company_segmento);
  return k0 => {
    const k = String(k0).toLowerCase().trim().replace(/[\s-]+/g, '_'), ks = _slugVar(k0);
    for (const o of [map, extra, custom, alias]) {
      const v = o[k] != null && o[k] !== '' ? o[k] : o[ks];
      if (v != null && v !== '' && typeof v !== 'function') return String(v);
    }
    return '';
  };
}
// Variables de un texto que NO tienen valor para este contacto (o que no existen): salen en blanco, y eso casi siempre es un error.
// Solo cuenta lo que de verdad va a salir (la rama del {% if %} que se cumple); con filtro «default» no hay hueco.
function emptyVars(str, ctx) {
  const out = [];
  liquid.render(str, _envLiquid(ctx, { falta: (raw, nombre) => { out.push(nombre); return ''; } }));
  return [...new Set(out)];
}

// Qué le impide salir al mensaje de un paso para este contacto: datos que faltan o condiciones mal escritas.
// La usan el envío y la reanudación automática, para que nunca opinen distinto.
function _problemaMensaje(step, enr) {
  const v = pickVariant(step, enr);
  const asunto = (v && v.asunto) || step.asunto || '', cuerpo = (v && v.cuerpo) || step.plantilla || '';
  const salida = renderTemplate(asunto || 'Seguimiento — {{company}}', enr) + ' ' + renderTemplate(cuerpo, enr);
  return { faltan: emptyVars(cuerpo + ' ' + asunto, enr), mal: /\{%|%\}|\{\{/.test(salida), vacio: blankBody(renderTemplate(cuerpo, enr)) };
}

// Huecos en un mensaje YA redactado (asunto + cuerpo): un dato que faltaba (ciudad, nombre de una empresa…) deja frases como «agencias en .» o «incluyendo  y X».
// Sirve para mensajes escritos por la IA o editados a mano, donde no hay plantilla contra la que comparar. Devuelve [{campo, motivo, texto}]; vacío = sin huecos.
// Borradores que se están redactando ahora: el reloj y «redactar ya» (al guardar un dato) corrían a la vez y salían copias
const _redactando = new Set();
const _GAP_RULES = [
  ['variable sin resolver', /\{\{[^}]*\}\}/],
  ['condición Liquid sin cerrar o mal escrita', /\{%|%\}/],
  ['dato vacío (dos espacios seguidos)', /[^\S\r\n]{2,}\S/],
  ['dato vacío antes de un signo', /\b(in|en|de|del|for|at|para|por|to|of|and|y|und|et)[^\S\r\n]+[.,;:?!)]/i],
  ['saludo sin nombre', /(^|\n)\s*(Hi|Hola|Hello|Ciao|Hallo|Hej|Olá|Bonjour|Dear|Estimad[oa])[^\S\r\n]*,(?=[^\S\r\n]*($|\r|\n|[:;,.!?]))/i],
  ['frase que termina sin el dato', /\b(in|en|de|at|for|para|por|of|to|and|y)[^\S\r\n]*$/im],
  ['paréntesis vacíos', /\(\s*\)|\[\s*\]/],
];
function draftGaps(asunto, cuerpo) {
  const plain = t => String(t == null ? '' : t).replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ');
  const out = [];
  for (const [campo, t] of [['asunto', plain(asunto)], ['cuerpo', plain(cuerpo)]]) {
    for (const [motivo, re] of _GAP_RULES) {
      const x = re.exec(t);
      if (x) { out.push({ campo, motivo, texto: ('…' + t.slice(Math.max(0, x.index - 28), x.index + x[0].length + 14).replace(/\n/g, ' ') + '…').trim() }); break; }
    }
  }
  return out;
}

// Borradores «en el mismo hilo» de alguien que todavía no ha recibido ningún email de la secuencia
async function sinEmailPrevio(pool, ids) {
  if (!ids.length) return new Set();
  const { rows } = await pool.query(
    `SELECT m.id FROM lm_messages m JOIN sequence_steps st ON st.id = m.step_id
      WHERE m.id = ANY($1::bigint[]) AND st.reply_to_prev
        AND NOT EXISTS (SELECT 1 FROM lm_messages p WHERE p.contact_id = m.contact_id AND p.sequence_id = m.sequence_id AND p.id <> m.id AND p.estado IN ('sent','replied','bounced'))`, [ids]);
  return new Set(rows.map(r => String(r.id)));
}

function _esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Texto plano → HTML: escapa, enlaza URLs (con tracking opcional) y respeta saltos.
// Firma del buzón según el idioma del contacto: la de su idioma si existe; si no, la predeterminada del buzón.
function pickSignature(signatureHtml, signatures, idioma, variantName) {
  try {
    const sg = (signatures && typeof signatures === 'object') ? signatures : {};
    const nz = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    // La firma sigue al idioma del MENSAJE: si el nombre de la variante es un idioma («Español», «Inglés B»), manda ese; si no, el idioma del contacto.
    const vn = nz(String(variantName || '').replace(/\s+[A-Za-z]$/, ''));
    let want = nz(idioma);
    if (vn && Object.keys(sg).some(x => nz(x) === vn)) want = vn;
    if (want) { const k = Object.keys(sg).find(x => nz(x) === want); if (k && String(sg[k]).trim()) return sg[k]; }
  } catch (_) {}
  return signatureHtml || '';
}

// Hace responsiva cualquier firma HTML al enviarla (se pegue como se pegue): el texto puede saltar de línea, las imágenes y tablas nunca
// pasan del ancho de la pantalla y mantienen su proporción. Solo toca estilos en línea; el contenido no cambia.
function responsiveSig(html) {
  let h = String(html || ''); if (!h.includes('<')) return h;
  const addStyle = (a, extra) => {
    a = a.replace(/\/\s*$/, '');
    return /style\s*=\s*"/i.test(a) ? a.replace(/style\s*=\s*"([^"]*)"/i, (x, s) => `style="${s.replace(/;?\s*$/, ';')}${extra}"`) : `${a} style="${extra}"`;
  };
  h = h.replace(/white-space\s*:\s*nowrap\s*;?/gi, '');
  h = h.replace(/<img\b([^>]*)>/gi, (m, a) => `<img${addStyle(a, 'max-width:100%;height:auto;')}>`);
  h = h.replace(/<table\b([^>]*)>/gi, (m, a) => `<table${addStyle(a, 'max-width:100%;')}>`);
  return h;
}

// La firma tal como sale en el correo (se guarda con el mensaje para que la bandeja la muestre)
const firmaHtml = firma => !firma ? '' : (String(firma).includes('<') ? responsiveSig(firma) : _esc(firma).replace(/\n/g, '<br>'));

function buildHtml({ text, firma, trackToken, apiBase, trackOpens, trackClicks }) {
  let html = _esc(text);
  html = html.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
    const href = trackClicks
      ? `${apiBase}/t/c/${trackToken}?url=${encodeURIComponent(url)}`
      : url;
    return `<a href="${href}" style="color:#00804C">${url}</a>`;
  });
  html = html.replace(/\n/g, '<br>');
  let out = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1a1a2e">${html}`;
  if (firma) out += `<br><br>${firmaHtml(firma)}`;
  out += '</div>';
  if (trackOpens) out += `<img src="${apiBase}/t/o/${trackToken}.png" width="1" height="1" alt="" style="display:none">`;
  return out;
}

// ── Enlace de baja (opt-out): solo si la campaña del paso lo tiene activado (Configuración de la campaña → General) ──
async function _unsubFooter(pool, contactId, sequenceId, apiBase) {
  try {
    if (!sequenceId || !contactId || !apiBase) return '';
    const { rows: [sq] } = await pool.query(`SELECT campaign_id FROM sequences WHERE id=$1`, [sequenceId]);
    if (!sq || !sq.campaign_id) return '';
    const cfg = await require('./campaignConfig').configGuardada(pool, sq.campaign_id);
    // Por defecto el enlace de baja va ACTIVO; solo se omite si la campaña lo apagó a propósito en su configuración.
    const baja = cfg && cfg.general ? cfg.general : { enlace_baja: true, baja: 'email' };
    if (!baja.enlace_baja) return '';
    let { rows: [k] } = await pool.query(`SELECT unsub_token, idioma FROM lm_contacts WHERE id=$1`, [contactId]);
    let token = k && k.unsub_token;
    if (!token) {
      token = crypto.randomBytes(16).toString('hex');
      await pool.query(`UPDATE lm_contacts SET unsub_token=$1 WHERE id=$2 AND unsub_token IS NULL`, [token, contactId]);
      ({ rows: [k] } = await pool.query(`SELECT unsub_token, idioma FROM lm_contacts WHERE id=$1`, [contactId]));
      token = (k && k.unsub_token) || token;
    }
    const all = (baja.baja === 'todo') ? '1' : '0';
    const url = `${apiBase}/u/${token}?all=${all}`;
    // Bilingüe según el idioma del CONTACTO (no el del remitente): la mayoría de clientes prospectan en inglés.
    const en = String((k && k.idioma) || '').toLowerCase().startsWith('en');
    const texto = en ? 'If you no longer wish to receive these emails, ' : 'Si no deseas seguir recibiendo estos correos, ';
    const liga = en ? 'click here to unsubscribe' : 'haz clic aquí para darte de baja';
    return `<div style="margin-top:18px;padding-top:10px;border-top:1px solid #E5E7EB;font-size:11px;color:#9CA3AF;font-family:Arial,Helvetica,sans-serif">${texto}<a href="${url}" style="color:#9CA3AF;text-decoration:underline">${liga}</a>.</div>`;
  } catch (e) { console.warn('[send-engine] unsub footer', e.message); return ''; }
}

// Hora y día actuales en el timezone del workspace.
const _WDX = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
function _localNow(tz, at) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || 'America/Lima', hour: 'numeric', hour12: false, weekday: 'short',
    }).formatToParts(at || new Date());
    const hour = parseInt(parts.find(p => p.type === 'hour')?.value ?? '12');
    const wd   = parts.find(p => p.type === 'weekday')?.value || 'Mon';
    return { hour: hour === 24 ? 0 : hour, weekend: wd === 'Sat' || wd === 'Sun', wdIdx: _WDX[wd] ?? 0 };
  } catch { return { hour: 12, weekend: false, wdIdx: 0 }; }
}
// ── Días de cadencia permitidos (Lun→Dom, '1'=permitido) ──
function _sanSendDays(v) { const s = String(v || ''); return (/^[01]{7}$/.test(s) && s.includes('1')) ? s : '1111100'; }
function _todayUTC() { const t = new Date(); return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())); }

// Días de espera hasta el próximo paso (espera_dias relativo > diff de 'dia' absoluto).
function _delayDays(cur, next) {
  if (!next) return 0;
  if (next.espera_dias > 0) return next.espera_dias;
  const diff = (next.dia || 1) - (cur?.dia || 1);
  if (diff > 0) return diff;
  return next.canal === 'email' ? 3 : 0; // sin datos: 3 días entre emails, mismo día para tareas
}

// Nutrición automática al terminar una secuencia sin ninguna señal del contacto (ver
// nurture_days en db.js — apagado por defecto, cada secuencia lo prende a propósito).
// "Sin señal" = disposition vacío: si ya es 'respondio'/'perdido'/'mas_adelante'/etc.
// algo ya pasó y una decisión humana ya está en juego — no se pisa.
async function _maybeAutoNurture(pool, enrId) {
  const { rows: [row] } = await pool.query(`
    SELECT cs.contact_id, cs.user_id, s.nurture_days, k.disposition
      FROM lm_contact_sequences cs
      JOIN sequences s ON s.id = cs.sequence_id
      JOIN lm_contacts k ON k.id = cs.contact_id
     WHERE cs.id=$1`, [enrId]);
  if (!row || !row.nurture_days || row.nurture_days <= 0 || row.disposition) return;
  const nurtureAt = new Date(); nurtureAt.setDate(nurtureAt.getDate() + row.nurture_days);
  const fecha = nurtureAt.toISOString().slice(0, 10);
  await pool.query(`UPDATE lm_contacts SET disposition='mas_adelante', nurture_at=$1 WHERE id=$2`, [fecha, row.contact_id]);
  await pool.query(
    `INSERT INTO activities (user_id, contact_id, tipo, nota, fecha, estado)
     VALUES ($1,$2,'disposition_change',$3,NOW(),'hecha')`,
    [row.user_id, row.contact_id, `Estado: (sin estado) → Contactar más adelante — secuencia terminada sin respuesta, retomar el ${fecha} (automático)`]);
}

// Señal de "respondió" de UN paso puntual — pedido explícito 2026-09-16: "no
// respondió a la llamada de WhatsApp" es distinto de "no respondió al mensaje
// de WhatsApp" o "no respondió la invitación de LinkedIn", cada paso tiene su
// propia señal, no una sola global.
// Orden: 1) marca manual en lm_step_outcomes (siempre gana — Jenny puede
// volver y actualizarla en cualquier momento, ej. una llamada que le
// devolvieron más tarde); 2) si no hay marca manual, señal automática por
// canal (email: replied_at del mensaje de ESE paso; LinkedIn: aceptó la
// conexión — global porque normalmente hay un solo paso de invitación por
// secuencia); 3) sin ninguna señal, "no respondió".
async function _stepResponded(pool, contactId, stepId) {
  const { rows: [manual] } = await pool.query(
    `SELECT resultado FROM lm_step_outcomes WHERE contact_id=$1 AND step_id=$2`, [contactId, stepId]);
  if (manual) return manual.resultado === 'respondio';
  const { rows: [step] } = await pool.query(`SELECT canal, accion FROM sequence_steps WHERE id=$1`, [stepId]);
  if (step && step.canal === 'email') {
    const { rows: [msg] } = await pool.query(
      `SELECT 1 FROM lm_messages WHERE contact_id=$1 AND step_id=$2 AND replied_at IS NOT NULL LIMIT 1`, [contactId, stepId]);
    return !!msg;
  }
  if (step && step.canal === 'linkedin') {
    const { rows: [c] } = await pool.query(`SELECT li_aceptado_at, disposition FROM lm_contacts WHERE id=$1`, [contactId]);
    // Un mensaje o InMail se mide por respuesta; la invitación (y el resto), por conexión aceptada.
    if (['mensaje', 'inmail'].includes(step.accion)) return !!(c && ['respondio', 'interesado', 'mas_adelante', 'reunion', 'derivado'].includes(c.disposition));
    return !!(c && c.li_aceptado_at);
  }
  return false;
}
// Ramificación por condición — MISMA regla que el frontend (_stepCondMatch en app.js).
// Un paso puede llevar VARIAS condiciones que deben cumplirse a la vez (Y): las externas en step.conds (ramas anidadas de un template:
// «si abrió el email → si aceptó la invitación») y la propia (cond / cond_step_id / cond_dias), que es la más interna.
//   · 'opened' / 'not_opened' / 'clicked' / 'not_clicked': señal del email de OTRO paso (solo emails enviados por Nova llevan seguimiento).
//   · 'replied' / 'no_reply': respondió / aceptó la conexión. Sin cond_step_id es GLOBAL (disposition='respondio' O aceptó LinkedIn en cualquier parte).
//   · 'has_email' / 'no_email': el contacto tiene (o no) email.
// Plazo (dias > 0, «en el plazo de 4 días»): la señal solo cuenta si ocurrió dentro del plazo (email) y la decisión se toma UNA vez por contacto
// (lm_branch_decisions) cuando llega a la rama: no cambia aunque la señal cambie después.
// Modos: 'live' (por defecto: usa la decisión guardada o mira ahora, sin guardar) · 'look' (para elegir el siguiente paso: una condición con plazo
// aún sin decidir se da por POSIBLE, porque se decide al llegar) · 'exec' (al ejecutar el paso: mira ahora y GUARDA la decisión).
const _NEG = new Set(['not_opened', 'not_clicked', 'no_reply', 'no_email']);
const _condBase = c => String(c || '').replace(/^not_/, '').replace(/^no_reply$/, 'replied').replace(/^no_email$/, 'has_email');
const _KNOWN = new Set(['opened', 'clicked', 'replied', 'has_email']);
const _condList = step => { const out = Array.isArray(step && step.conds) ? step.conds.filter(c => c && c.cond) : []; if (step && step.cond) out.push({ cond: step.cond, step_id: step.cond_step_id || null, dias: step.cond_dias || 0 }); return out; };
const _isWindowed = step => _condList(step).some(c => c.dias > 0 && c.step_id);
async function _ensureConds(pool, step) {
  if (!step || !step.id || step.conds !== undefined) return;
  const { rows: [r] } = await pool.query('SELECT conds, cond_dias FROM sequence_steps WHERE id=$1', [step.id]);
  step.conds = (r && r.conds) || []; if (step.cond_dias === undefined) step.cond_dias = (r && r.cond_dias) || 0;
}
// Valor «positivo» de una señal (abrió, hizo clic, respondió, tiene email), o null si no se puede medir (la condición entonces no restringe).
async function _signalNow(pool, base, stepId, enr, dias) {
  if (base === 'has_email') {
    let e = enr.email;
    if (e === undefined) { const { rows: [k] } = await pool.query('SELECT email FROM lm_contacts WHERE id=$1', [enr.contact_id]); e = k && k.email; }
    return !!(e && String(e).trim());
  }
  if (base === 'opened' || base === 'clicked') {
    if (!stepId) return null;
    const tipo = base === 'opened' ? 'open' : 'click';
    const { rows: [ev] } = await pool.query(
      `SELECT COALESCE(BOOL_OR(e.tipo=$3 AND ($4::int <= 0 OR m.sent_at IS NULL OR e.created_at <= m.sent_at + ($4::int || ' days')::interval)), false) AS v
         FROM lm_messages m JOIN lm_message_events e ON e.message_id = m.id
        WHERE m.contact_id=$1 AND m.step_id=$2`, [enr.contact_id, stepId, tipo, dias || 0]);
    return !!(ev && ev.v);
  }
  return stepId ? await _stepResponded(pool, enr.contact_id, stepId) : (['respondio', 'interesado'].includes(enr.disposition) || !!enr.li_aceptado_at);
}
async function _condOne(pool, c, enr, mode) {
  const base = _condBase(c.cond); if (!_KNOWN.has(base)) return true;
  const stepId = c.step_id || null, dias = parseInt(c.dias) || 0;
  let val;
  if (dias > 0 && stepId) {
    const { rows: [d] } = await pool.query('SELECT value FROM lm_branch_decisions WHERE contact_id=$1 AND step_id=$2 AND signal=$3', [enr.contact_id, stepId, base]);
    if (d) val = d.value;
    else if (mode === 'look') return true;
    else {
      val = await _signalNow(pool, base, stepId, enr, dias);
      if (val !== null && mode === 'exec') await pool.query('INSERT INTO lm_branch_decisions (contact_id, step_id, signal, value) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [enr.contact_id, stepId, base, val]);
    }
  } else val = await _signalNow(pool, base, stepId, enr, dias);
  if (val === null) return true;
  return _NEG.has(c.cond) ? !val : val;
}
async function _condMatch(pool, step, enr, mode) {
  // Contacto marcado «No tiene email»: sus pasos de email no le aplican (si luego se agrega uno, vuelven a aplicar).
  if (step && step.canal === 'email') {
    const { rowCount } = await pool.query(`SELECT 1 FROM lm_contacts WHERE id=$1 AND sin_email AND COALESCE(email,'')=''`, [enr.contact_id]);
    if (rowCount) return false;
  }
  await _ensureConds(pool, step);
  for (const c of _condList(step)) if (!(await _condOne(pool, c, enr, mode || 'live'))) return false;
  return true;
}
// Primer índice desde fromIdx (inclusive) cuya condición aplica al contacto, o -1.
async function _nextEffIdx(pool, steps, enr, fromIdx, mode) {
  for (let i = Math.max(0, fromIdx); i < steps.length; i++) if (await _condMatch(pool, steps[i], enr, mode)) return i;
  return -1;
}
// Tras saltar un paso que no aplica: con ramas de plazo, el paso al que se salta espera lo que dicta el template (diferencia de días entre ambos), no sale de inmediato.
// Días de espera entre el paso anterior (del mismo camino) y el siguiente. Sin ningún email no hay correo que esperar:
// el mensaje de LinkedIn de quien aceptó toca al siguiente día de envío (misma regla que _dueForEff en la app).
function _espera(prev, cur, enr, gap) {
  if (gap > 1 && cur && prev && cur.canal === 'linkedin' && prev.canal === 'email' && !enr.email && !enr.email_personal) return 1;
  return gap;
}
async function _saltarA(pool, enr, steps, curIdx, skipIdx, conSalida) {
  const cur = steps[curIdx], tgt = steps[skipIdx];
  if (cur && tgt && (_isWindowed(cur) || _isWindowed(tgt))) {
    const d = Math.max(0, (tgt.dia || 1) - (cur.dia || 1));
    if (d > 0) {
      const cal = await calendario.deContacto(pool, enr.sequence_id, enr.contact_id);
      const when = cal.sumar(calendario.hoyEn(cal.tz), d).toISOString();
      await pool.query(`UPDATE lm_contact_sequences SET paso=$1, next_action_at=$3 WHERE id=$2`, [skipIdx + 1, enr.enr_id, when]);
      return;
    }
  }
  await pool.query(conSalida ? `UPDATE lm_contact_sequences SET paso=$1, next_action_at=NOW() WHERE id=$2` : `UPDATE lm_contact_sequences SET paso=$1 WHERE id=$2`, [skipIdx + 1, enr.enr_id]);
}

// Desde qué día puede salir el paso actual: al día en que se completó el anterior (paso_date) se le suma la separación entre ambos, y si cae
// en un día no permitido pasa al siguiente. null = ya puede salir. Misma regla que la fecha de la tarea que muestra la app (_dueForEff).
async function _fechaDelPaso(pool, enr, steps, curIdx) {
  if (curIdx <= 0 || !steps[curIdx] || !enr.paso_date) return null;
  let prev = -1;
  for (let i = curIdx - 1; i >= 0; i--) if (await _condMatch(pool, steps[i], enr, 'live')) { prev = i; break; }
  if (prev < 0) return null;
  const gap = _espera(steps[prev], steps[curIdx], enr, steps[curIdx].espera_dias > 0 ? steps[curIdx].espera_dias : (steps[curIdx].dia || 1) - (steps[prev].dia || 1));
  if (!(gap > 0)) return null;
  const d = new Date(String(enr.paso_date).slice(0, 10) + 'T00:00:00Z');
  const cal = await calendario.deContacto(pool, enr.sequence_id, enr.contact_id);
  const dia = cal.sumar(d, gap);
  if (dia <= calendario.hoyEn(cal.tz)) return null;
  dia.setUTCHours(5);   // madrugada en Europa y América: la hora real la decide la ventana de envío
  return dia;
}
// Guarda para quien encola fuera del motor de envío (LinkedIn automático): si el paso aún no toca, anota su fecha y devuelve true.
async function aunNoToca(pool, sequenceId, enrId) {
  const { rows: [enr] } = await pool.query(
    `SELECT cs.id AS enr_id, cs.contact_id, cs.sequence_id, cs.paso, cs.paso_date::text AS paso_date, k.email, k.email_personal, k.disposition, k.li_aceptado_at
       FROM lm_contact_sequences cs JOIN lm_contacts k ON k.id = cs.contact_id WHERE cs.id=$1 AND cs.sequence_id=$2`, [enrId, sequenceId]);
  if (!enr) return false;
  const { rows: steps } = await pool.query(
    `SELECT id, dia, canal, espera_dias, cond, cond_step_id, conds, cond_dias FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [sequenceId]);
  const due = await _fechaDelPaso(pool, enr, steps, (enr.paso || 1) - 1);
  if (!due) return false;
  await pool.query(`UPDATE lm_contact_sequences SET next_action_at=$1 WHERE id=$2`, [due.toISOString(), enr.enr_id]);
  return true;
}
// Tras completar un paso a mano: deja anotada la fecha del siguiente (sin esto el motor lo tomaba como pendiente ya mismo).
async function programarPaso(pool, userId, sequenceId, contactId) {
  const { rows: [enr] } = await pool.query(
    `SELECT cs.id AS enr_id, cs.contact_id, cs.sequence_id, cs.paso, cs.paso_date::text AS paso_date, s.send_days, k.email, k.email_personal, k.disposition, k.li_aceptado_at
       FROM lm_contact_sequences cs JOIN sequences s ON s.id = cs.sequence_id JOIN lm_contacts k ON k.id = cs.contact_id
      WHERE cs.user_id=$1 AND cs.sequence_id=$2 AND cs.contact_id=$3 AND cs.estado='activo'`, [userId, sequenceId, contactId]);
  if (!enr) return null;
  const { rows: steps } = await pool.query(
    `SELECT id, dia, canal, espera_dias, cond, cond_step_id, conds, cond_dias FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [sequenceId]);
  const due = await _fechaDelPaso(pool, enr, steps, (enr.paso || 1) - 1);
  const { rows: [r] } = await pool.query(`UPDATE lm_contact_sequences SET next_action_at=COALESCE($2::timestamptz, NOW()) WHERE id=$1 RETURNING next_action_at`, [enr.enr_id, due ? due.toISOString() : null]);
  return r.next_action_at;
}

async function _pauseEnrollment(pool, enr, reason, taskNote) {
  await pool.query(
    `UPDATE lm_contact_sequences SET estado='pausado', paused_reason=$1, pausa_dato=$3, pausa_revisada=NULL WHERE id=$2`,
    [reason, enr.enr_id, reason === 'variables_vacias' ? '' : null]
  );
  if (taskNote) {
    await pool.query(
      `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
       VALUES ($1,$2,'tarea','', $3, NOW(), 'pendiente')`,
      [enr.user_id, enr.contact_id, taskNote]
    );
  }
}

// Rotación por empresa (ver rotacion_empresa/rotacion_empresa_paso en db.js y el
// encolado al enrolar en server.js _lmAddMembership) — pedido explícito
// 2026-09-16: "no de forma paralela... voy a empezar con el primero, si no
// responde... en el tercer o cuarto paso ya esté intentando contactar al
// siguiente". Activa al SIGUIENTE contacto en espera ('pausado'/
// 'rotacion_empresa') de la MISMA empresa+secuencia — sin tocar al que sigue
// activo, así el actual puede seguir respondiendo aunque ya se haya activado
// el siguiente. "Respondió" = igual criterio que _stepResponded/_condMatch
// (disposition='respondio' o aceptó LinkedIn) — si ya respondió, NO se activa
// a nadie más (ya hay una conversación real en curso).
async function _maybeActivateNextInRotation(pool, enr) {
  if (!enr.company_id) return;
  const responded = ['respondio','interesado'].includes(enr.disposition) || !!enr.li_aceptado_at;
  if (responded) return;
  const { rows: [nextInLine] } = await pool.query(
    `SELECT cs.id FROM lm_contact_sequences cs JOIN lm_contacts k ON k.id = cs.contact_id
      WHERE cs.user_id=$1 AND cs.sequence_id=$2 AND cs.estado='pausado' AND cs.paused_reason='rotacion_empresa'
        AND k.company_id=$3
      ORDER BY CASE k.contact_priority WHEN 'alta' THEN 3 WHEN 'media' THEN 2 WHEN 'baja' THEN 1 ELSE 0 END DESC, cs.id ASC
      LIMIT 1`,
    [enr.user_id, enr.sequence_id, enr.company_id]);
  if (!nextInLine) return;
  await pool.query(
    `UPDATE lm_contact_sequences SET estado='activo', paused_reason='', next_action_at=NOW() WHERE id=$1`,
    [nextInLine.id]);
}

async function _advance(pool, enr, steps, curIdx) {
  // Salta los pasos cuya condición ('replied'/'no_reply') no aplique al contacto —
  // ramificación automática, mismo criterio que _effIdx en el frontend.
  const nextIdx = await _nextEffIdx(pool, steps, enr, curIdx + 1, 'look');
  const next = nextIdx >= 0 ? steps[nextIdx] : null;
  if (!next) {
    await pool.query(
      `UPDATE lm_contact_sequences SET estado='terminado', next_action_at=NULL WHERE id=$1`,
      [enr.enr_id]
    );
    await _maybeAutoNurture(pool, enr.enr_id);
    await _maybeActivateNextInRotation(pool, enr);
    return;
  }
  const days = _espera(steps[curIdx], next, enr, _delayDays(steps[curIdx], next));
  // se cuenta desde hoy (fecha en la zona de la secuencia) con los días de envío y los festivos de la empresa del contacto
  const cal = await calendario.deContacto(pool, enr.sequence_id, enr.contact_id);
  const hoy = calendario.hoyEn(cal.tz), target = cal.sumar(hoy, days);
  target.setUTCHours(5);
  await pool.query(
    `UPDATE lm_contact_sequences SET paso=$1, next_action_at=$2, paso_date=$4::date WHERE id=$3`,
    [nextIdx + 1, target.toISOString(), enr.enr_id, hoy.toISOString().slice(0, 10)]
  );
  // Umbral configurable (rotacion_empresa_paso): activar al siguiente en cuanto
  // el actual llega a ESE paso sin haber respondido, sin esperar a que termine
  // toda la secuencia. 0/NULL = desactivado (solo al terminar, arriba).
  if (enr.rotacion_empresa_paso > 0 && (nextIdx + 1) >= enr.rotacion_empresa_paso) {
    await _maybeActivateNextInRotation(pool, enr);
  }
}

// Secuencias con «correos sin espera» (búsquedas por señales; pedido de Jenny 2026-12-15): el email sale en su día aunque la tarea de
// LinkedIn anterior no esté marcada. La tarea no se pierde: queda como actividad pendiente, con su texto. Solo con correo_sin_espera = TRUE.
const _LIB = '] Pendiente de LinkedIn · ';
async function _liberarPasosManuales(pool) {
  // Las que ya no tocan se retiran: contestó, o el InMail de quien ya aceptó.
  await pool.query(
    `DELETE FROM activities a USING lm_contacts k
      WHERE k.id = a.contact_id AND a.estado='pendiente' AND a.tipo IN ('linkedin_msg','linkedin_connect') AND a.nota LIKE '[%' || $1 || '%'
        AND (k.disposition IN ('respondio','interesado','reunion','mas_adelante','derivado','no_interesado','no_contactar')
             OR (k.li_aceptado_at IS NOT NULL AND a.nota LIKE '%' || $1 || 'InMail%'))`, [_LIB]);
  const { rows: enrs } = await pool.query(
    `SELECT cs.id AS enr_id, cs.user_id, cs.contact_id, cs.sequence_id, cs.paso, cs.paso_date::text AS paso_date, cs.next_action_at,
            s.nombre AS seq_nombre, s.outbound_client_id, k.email, k.email_personal, k.disposition, k.li_aceptado_at
       FROM lm_contact_sequences cs
       JOIN sequences s ON s.id = cs.sequence_id AND s.estado='activa' AND s.send_mode='auto' AND s.correo_sin_espera
       JOIN lm_contacts k ON k.id = cs.contact_id
      WHERE cs.estado='activo' AND (cs.next_action_at IS NULL OR cs.next_action_at <= NOW())`);
  let n = 0;
  for (const enr of enrs) {
    const { rows: steps } = await pool.query(
      `SELECT id, dia, canal, accion, espera_dias, cond, cond_step_id, conds, cond_dias, plantilla, variants, variant_mode, variant_field
         FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [enr.sequence_id]);
    const i = (enr.paso || 1) - 1, cur = steps[i];
    if (!cur || cur.canal !== 'linkedin') continue;
    const j = await _nextEffIdx(pool, steps, enr, i + 1, 'look');
    if (j < 0 || steps[j].canal !== 'email') continue;   // sin correo por delante no hay nada que frenar
    const cal = await calendario.deContacto(pool, enr.sequence_id, enr.contact_id);
    const desde = enr.next_action_at ? new Date(enr.next_action_at).toISOString().slice(0, 10) : String(enr.paso_date || '').slice(0, 10);
    if (!desde) continue;
    const vence = new Date(desde + 'T00:00:00Z');
    if (cal.sumar(vence, Math.max(0, (steps[j].dia || 1) - (cur.dia || 1))) > calendario.hoyEn(cal.tz)) continue;   // el email aún no toca
    const { rowCount } = await pool.query(
      `UPDATE lm_contact_sequences SET paso=$1, next_action_at=NOW(), paso_date=$2::date WHERE id=$3 AND paso=$4`, [j + 1, desde, enr.enr_id, enr.paso]);
    if (!rowCount) continue;
    n++;
    if (!(await _condMatch(pool, cur, enr, 'look'))) continue;   // ese paso ya no le tocaba: no deja tarea
    let texto = '';
    try {
      const { rows: [k] } = await pool.query(`SELECT k.*, k.id AS contact_id FROM lm_contacts k WHERE k.id=$1`, [enr.contact_id]);
      const ctx = await attachCustom(pool, { ...k, user_id: enr.user_id }, enr.user_id);
      const v = pickVariant(cur, ctx);
      texto = renderTemplate((v && v.cuerpo) || cur.plantilla || '', ctx).replace(/<[^>]*>/g, ' ').replace(/[ \t]+/g, ' ').trim();
    } catch (e) { console.warn('[send-engine] texto de la tarea liberada:', e.message); }
    const invita = /^invite/.test(cur.accion || '');
    const que = invita ? 'Invitación con nota' : cur.accion === 'inmail' ? 'InMail' : 'Mensaje';
    await pool.query(
      `INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,$3,$4,'linkedin',$5,NOW(),'pendiente')`,
      [enr.user_id, enr.contact_id, enr.outbound_client_id, invita ? 'linkedin_connect' : 'linkedin_msg',
       `[${enr.seq_nombre}${_LIB}${que}${texto ? ': «' + texto.slice(0, 1500) + '»' : ''}`]);
  }
  return n;
}

// Procesa UN workspace: devuelve true si envió un email (para logging).
// Orden por «Prioridad» de la lista (campo personalizado de contacto, valores Alta / Media / Baja): a igual de fecha, Alta sale antes que Media y Media antes que Baja.
// Si el contacto no tiene prioridad, se mira «contact_priority»; sin ninguna, va al final de su grupo.
const _PRIO_JOIN = `LEFT JOIN lm_custom_field_labels pfl ON pfl.user_id = cs.user_id AND pfl.entity = 'contact' AND lower(trim(pfl.label)) = 'prioridad'`;
const _PRIO_RANK = `(CASE lower(trim(COALESCE(NULLIF(CASE pfl.field_key WHEN 'campo1' THEN k.campo1 WHEN 'campo2' THEN k.campo2 WHEN 'campo3' THEN k.campo3 WHEN 'campo4' THEN k.campo4 WHEN 'campo5' THEN k.campo5 WHEN 'campo6' THEN k.campo6 WHEN 'campo7' THEN k.campo7 WHEN 'campo8' THEN k.campo8 WHEN 'campo9' THEN k.campo9 WHEN 'campo10' THEN k.campo10 END, ''), k.contact_priority, ''))) WHEN 'alta' THEN 0 WHEN 'media' THEN 1 WHEN 'baja' THEN 2 ELSE 3 END)`;
async function _tickWorkspace(pool, cfg, apiBase, gmailCallback, served = [0]) {
  const uid = cfg.user_id;
  // Nota: el día de la semana (wdIdx, usado más abajo contra send_days) se calcula en
  // la hora del WORKSPACE — es solo para saber "qué día es hoy" a fin de agenda, no
  // afecta la hora de envío. La ventana horaria real del email se evalúa más abajo,
  // por secuencia, en la hora LOCAL DEL PROSPECTO (ver bug reportado por Jenny 2026-09-12).
  const { wdIdx } = _localNow(cfg.timezone);

  // Límite diario (día local del workspace)
  const { rows: [cnt] } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM lm_messages
      WHERE user_id=$1 AND estado IN ('sent','replied','bounced')
        AND (sent_at AT TIME ZONE $2)::date = (NOW() AT TIME ZONE $2)::date`,
    [uid, cfg.timezone || 'America/Lima']
  );
  // El tope diario del WORKSPACE se eliminó: los límites son por BUZÓN (calentamiento) y, si la persona lo define, por secuencia.
  // Con muchos buzones un tope global haría que unos esperen a otros. (cnt queda por si se quiere mostrar.)

  // Throttle: espacio mínimo entre envíos
  const { rows: [last] } = await pool.query(
    `SELECT MAX(sent_at) AS at FROM lm_messages WHERE user_id=$1 AND sent_at IS NOT NULL`, [uid]
  );
  // (el espaciado mínimo ahora es por CLIENTE/buzón, no global: ver más abajo)

  // Enrolamiento más atrasado que ya toca (NULL = recién enrolado, también toca).
  // Solo secuencias ACTIVAS: pausar la secuencia detiene todos sus envíos.
  const { rows: [enr] } = await pool.query(`
    SELECT cs.id AS enr_id, cs.user_id, cs.contact_id, cs.sequence_id, cs.paso, cs.next_action_at, cs.paso_date::text AS paso_date,
           k.nombre, k.apellido, k.email, k.email_personal, k.cargo, k.empresa_nombre, k.ciudad, k.pais,
           k.seniority, k.departamento, k.buyer_role, k.region, k.contact_priority, k.company_id, k.idioma, k.idiomas,
           k.email_status, k.disposition, k.li_aceptado_at, k.email_opt_out, co.nombre AS company_nombre, s.nombre AS seq_nombre, s.send_days, s.idioma_faltante,
           s.send_mode, s.send_interval_min, s.timezone AS seq_timezone, s.hora_del_contacto, s.festivos, s.conteo_dias, s.rotacion_empresa_paso, s.outbound_client_id, s.track_opens AS seq_track_opens, s.track_clicks AS seq_track_clicks, s.campaign_id
      FROM lm_contact_sequences cs
      JOIN sequences   s  ON s.id = cs.sequence_id AND s.estado = 'activa'
      JOIN lm_contacts k  ON k.id = cs.contact_id
      LEFT JOIN lm_companies co ON co.id = k.company_id
      ${_PRIO_JOIN}
      -- Canal del paso ACTUAL del contacto (el paso-ésimo en el orden de la secuencia).
      LEFT JOIN LATERAL (
        SELECT ss.canal FROM sequence_steps ss
         WHERE ss.sequence_id = cs.sequence_id
         ORDER BY ss.dia ASC, ss.orden ASC, ss.id ASC
         OFFSET GREATEST(cs.paso - 1, 0) LIMIT 1
      ) cur ON TRUE
     WHERE cs.user_id = $1 AND cs.estado = 'activo'
       AND (cs.next_action_at IS NULL OR cs.next_action_at <= NOW())
       -- Modo de envío: 'manual' = la secuencia se maneja externamente, el motor NO la toca.
       AND s.send_mode IN ('auto','preaprobado')
       -- El motor SOLO maneja pasos de EMAIL. Los pasos manuales (WhatsApp/llamada/
       -- LinkedIn/tarea) los completa la usuaria en el task-runner; al marcarlos "Hecha"
       -- el enrolamiento avanza (PATCH). Así el paso 3 (email) NO avanza hasta que el
       -- paso 2 (WhatsApp) se haga a mano. Sin esto el motor los auto-saltaba.
       AND cur.canal = 'email'
       -- Pre-aprobado: quien ya tiene su borrador esperando (por aprobar o aprobado) NO se vuelve a elegir. Antes el motor lo "pateaba"
       -- +12 h en cada pasada, y como _flushApproved exige next_action_at <= ahora, el email aprobado quedaba aplazado para siempre.
       AND NOT (s.send_mode = 'preaprobado' AND EXISTS (
            SELECT 1 FROM lm_messages w WHERE w.contact_id = cs.contact_id AND w.sequence_id = cs.sequence_id AND w.estado IN ('awaiting','approved')))
       -- Intervalo anti-ráfaga POR SECUENCIA: espera N min desde el último envío de esta secuencia.
       AND NOT EXISTS (
            SELECT 1 FROM lm_messages mi
             WHERE mi.sequence_id = s.id AND mi.sent_at IS NOT NULL
               AND mi.sent_at > NOW() - (GREATEST(COALESCE(s.send_interval_min,5)::numeric / nv_mb_n(s.outbound_client_id),1) * (0.6 + random() * 0.9) * interval '1 minute')
           )
       -- Calentamiento gradual de los BUZONES del cliente (hasta 5): se salta solo si TODOS sus buzones conectados ya llegaron hoy a su tope.
       AND NOT nv_client_full(s.outbound_client_id, $2)
       -- Límite diario POR SECUENCIA (buzón del cliente): si esta secuencia ya llegó a su tope hoy,
       -- se salta y el motor sigue con las demás. 0 = sin límite propio (aplica solo el global).
       AND (COALESCE(s.daily_limit, 0) <= 0 OR (
            SELECT COUNT(*) FROM lm_messages m
             WHERE m.sequence_id = s.id AND m.estado IN ('sent','replied','bounced')
               AND (m.sent_at AT TIME ZONE $2)::date = (NOW() AT TIME ZONE $2)::date
           ) < s.daily_limit)
       -- Reparto justo: cada vuelta atiende UNA vez a cada secuencia (la de más atraso primero), no siempre a la misma.
       AND cs.sequence_id <> ALL($3::int[])
     ORDER BY ${_PRIO_RANK} ASC, cs.next_action_at ASC NULLS FIRST
     LIMIT 1
  `, [uid, cfg.timezone || 'America/Lima', served]);
  if (!enr) return false;
  await _destino(pool, enr);
  cfg._lastSeq = enr.sequence_id;
  // Hora de cada contacto: desde aquí la zona de la secuencia es la de la persona (ventana, día de la semana y {{now}}).
  const zonaPersona = enr.hora_del_contacto ? await horaContacto.zonaDe(pool, enr.contact_id) : '';
  if (zonaPersona) enr.seq_timezone = zonaPersona;

  // Espaciado mínimo entre envíos del MISMO cliente/buzón (antes era global y una sola secuencia lo acaparaba).
  if (cfg.throttle_seconds > 0 && enr.outbound_client_id) {
    const { rows: [lc] } = await pool.query(
      `SELECT MAX(m.sent_at) AS at FROM lm_messages m JOIN sequences ss ON ss.id = m.sequence_id WHERE ss.outbound_client_id = $1 AND m.sent_at IS NOT NULL`, [enr.outbound_client_id]);
    if (lc?.at && (Date.now() - new Date(lc.at).getTime()) < cfg.throttle_seconds * 1000) return false;
  }

  // Días de cadencia de la secuencia: si hoy no es día permitido, reprograma al próximo día permitido.
  const seqMask = _sanSendDays(enr.send_days);
  // Festivo donde está la empresa del contacto (fecha local de la secuencia): ese día no sale ni se prepara nada.
  const cal = await calendario.deContacto(pool, enr.sequence_id, enr.contact_id);
  const feriado = cal.feriadoHoy();
  if (seqMask[zonaPersona ? _localNow(zonaPersona).wdIdx : wdIdx] !== '1' || feriado) {
    const base = feriado ? calendario.hoyEn(cal.tz) : _todayUTC(); base.setUTCDate(base.getUTCDate() + 1); // desde mañana → garantiza día futuro
    const nextDay = cal.rodar(base); nextDay.setUTCHours(5);
    await pool.query(`UPDATE lm_contact_sequences SET next_action_at=$1 WHERE id=$2`, [nextDay.toISOString(), enr.enr_id]);
    if (feriado) console.log(`[send-engine] festivo en ${feriado.paisNombre} (${feriado.nombre}) → secuencia ${enr.sequence_id} sigue el ${nextDay.toISOString().slice(0, 10)}`);
    return false;
  }

  // Opt-out / no contactar: nunca tocar.
  if (['no_contactar', 'no_interesado'].includes(enr.disposition)) {
    await _pauseEnrollment(pool, enr, 'disposition_' + enr.disposition, null);
    return false;
  }

  // Lista de exclusión: si la empresa se excluyó DESPUÉS de inscribirlo, no se le escribe nunca.
  try {
    if (await require('./exclusions').isEnrollmentExcluded(pool, enr)) {
      await _pauseEnrollment(pool, enr, 'excluida', null);
      return false;
    }
  } catch (e) { console.warn('[send-engine] exclusiones:', e.message); }

  const { rows: steps } = await pool.query(
    `SELECT id, dia, canal, titulo, plantilla, espera_dias, variants, variant_mode, variant_field, asunto, cc_off, reply_to_prev, reply_to_step_id, cond, cond_step_id, conds, cond_dias
       FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`,
    [enr.sequence_id]
  );
  const curIdx = (enr.paso || 1) - 1;
  let step = steps[curIdx];
  // Secuencias del radar: quien se saltó el Email 1 (no tenía correo) y luego recibe uno NO debe empezar por un seguimiento
  // («Un detalle sobre lo que te escribí») sin que nunca haya recibido nada: en ese lugar sale el primer email, y la secuencia sigue igual.
  if (step && step.canal === 'email' && step.reply_to_prev) {
    try {
      const { rows: [fl] } = await pool.query(`SELECT inicial_primero FROM sequences WHERE id=$1`, [enr.sequence_id]);
      const ini = fl && fl.inicial_primero ? steps.find(x => x.canal === 'email' && !x.reply_to_prev) : null;
      if (ini && ini.id !== step.id) {
        const { rows: [prev] } = await pool.query(`SELECT 1 FROM lm_messages WHERE contact_id=$1 AND sequence_id=$2 AND estado IN ('sent','replied','bounced','scheduled','approved','awaiting') LIMIT 1`, [enr.contact_id, enr.sequence_id]);
        if (!prev) step = ini;
      }
    } catch (e) { console.warn('[send-engine] inicial-primero:', e.message); }
  }
  if (!step) { // sin pasos restantes → terminado
    await pool.query(`UPDATE lm_contact_sequences SET estado='terminado', next_action_at=NULL WHERE id=$1`, [enr.enr_id]);
    return false;
  }
  // Antes de nada: ¿ya es su día? Venga de donde venga (paso hecho a mano, contacto reactivado, email añadido), nada sale antes de la
  // separación que marca la secuencia, ni se decide una rama antes de tiempo.
  const desde = await _fechaDelPaso(pool, enr, steps, curIdx);
  if (desde) { await pool.query(`UPDATE lm_contact_sequences SET next_action_at=$1 WHERE id=$2`, [desde.toISOString(), enr.enr_id]); return false; }
  // Ramificación por respuesta (mismo criterio que el task-runner en el frontend,
  // ver _stepCondMatch/_effIdx): si el paso donde quedó el contacto ya NO aplica
  // (p. ej. "solo si no respondió" y justo respondió), el motor lo saltaba
  // igual y mandaba el correo de todas formas — acá se corrige el paso YA MISMO
  // (sin enviar nada en este tick) y se reintenta en el próximo (60s).
  if (!(await _condMatch(pool, step, enr, 'exec'))) {
    const skipIdx = await _nextEffIdx(pool, steps, enr, curIdx, 'exec');
    if (skipIdx < 0) await pool.query(`UPDATE lm_contact_sequences SET estado='terminado', next_action_at=NULL WHERE id=$1`, [enr.enr_id]);
    else await _saltarA(pool, enr, steps, curIdx, skipIdx, true);
    return false;
  }

  // ── Paso manual (linkedin / call / task / whatsapp): crear tarea y avanzar ──
  if (step.canal !== 'email') {
    const LBL = { linkedin: 'LinkedIn', call: 'Llamada', task: 'Tarea', whatsapp: 'WhatsApp' };
    await pool.query(
      `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
       VALUES ($1,$2,'tarea',$3,$4,NOW(),'pendiente')`,
      [uid, enr.contact_id, step.canal,
       `[${enr.seq_nombre} · paso ${enr.paso}] ${LBL[step.canal] || step.canal}: ${renderTemplate(step.titulo, enr) || 'seguimiento'}`]
    );
    await _advance(pool, enr, steps, curIdx);
    return false;
  }

  // ── Ventana horaria del envío automático: se evalúa en la hora LOCAL DEL
  // PROSPECTO (timezone de la secuencia), no la del workspace de la usuaria —
  // antes un email podía salir a las 17:00 hora de Perú aunque fueran las 23:00
  // en España. Si cae fuera de horario o fin de semana, se pone en espera (no se
  // envía) y se reintenta en 1h. Modo pre-aprobado no aplica acá: su envío real
  // pasa por _flushApproved, que tiene su propia guarda con el mismo criterio.
  if (enr.send_mode === 'auto') {
    const tz = enr.seq_timezone || cfg.timezone;
    const { hour, weekend } = _localNow(tz);
    if (hour < cfg.window_start || hour >= cfg.window_end || (weekend && !cfg.send_weekends)) {
      await pool.query(`UPDATE lm_contact_sequences SET next_action_at = NOW() + interval '1 hour' WHERE id=$1`, [enr.enr_id]);
      return false;
    }
  }

  // ── Paso email: guardas ──
  // Solo se bloquea lo que de verdad NO se puede enviar: sin email, o un email que YA
  // rebotó (email_status='invalid', marcado por el vigilante IMAP tras un rebote real).
  // "Sin verificar" NO bloquea: se confía en el dato importado/ingresado por la usuaria.
  // La sonda SMTP previa da demasiados falsos positivos/negativos como para exigirla;
  // la protección real es la detección de rebotes reales (que sí marca invalid y pausa).
  if (!enr.email) {
    await _pauseEnrollment(pool, enr, 'sin_email',
      `[${enr.seq_nombre}] Contacto sin email — agregar email para reanudar`);
    return false;
  }
  if (enr.email_status === 'invalid') {
    await _pauseEnrollment(pool, enr, 'email_invalido',
      `[${enr.seq_nombre}] Email de ${enr.nombre || enr.email} rebotó antes — corregir para reanudar`);
    return false;
  }
  // Baja SOLO del email (el contacto se dio de baja desde el enlace de un correo, con el modo
  // "solo este canal"): este paso de email se omite, pero la secuencia sigue para LinkedIn/WhatsApp.
  if (enr.email_opt_out) {
    await pool.query(
      `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,'nota','email',$3,NOW(),'hecha')`,
      [uid, enr.contact_id, `[${enr.seq_nombre} · paso ${enr.paso}] Email omitido: el contacto se dio de baja de este canal`]);
    await _advance(pool, enr, steps, curIdx);
    return false;
  }
  if (await emailDomainDead(enr.email)) {
    await pool.query(`UPDATE lm_contacts SET email_status='invalid' WHERE id=$1`, [enr.contact_id]);
    await _pauseEnrollment(pool, enr, 'email_invalido',
      `[${enr.seq_nombre}] El email de ${enr.nombre || enr.email} (${enr.email}) no es válido: su dominio no existe — corregir para reanudar`);
    return false;
  }

  // Paso por idioma sin mensaje para el idioma de este contacto (y la secuencia pide detener): se pausa y se avisa, no se manda en otro idioma.
  { const gap = idiomaGap(step, enr); if (gap) { await _pauseEnrollment(pool, enr, 'sin_traduccion', `[${enr.seq_nombre}] ${enr.nombre || enr.email}: falta el mensaje en ${gap} (paso ${enr.paso}) — agrégalo en el paso para reanudar`); return false; } }
  // Personalización con IA: si hay un borrador APROBADO para este contacto+paso, se usa
  // en vez de la plantilla (el diferenciador premium — Fable 5/Haiku ya lo redactó).
  let asunto, cuerpoTxt;
  const { rows: [aiDraft] } = await pool.query(
    `SELECT asunto, cuerpo FROM lm_ai_drafts
      WHERE user_id=$1 AND contact_id=$2 AND step_id=$3 AND status='approved'
      ORDER BY updated_at DESC LIMIT 1`,
    [uid, enr.contact_id, step.id]
  );
  await attachCustom(pool, enr);
  let variantName = '';
  if (aiDraft && (aiDraft.asunto || aiDraft.cuerpo)) {
    // El borrador ya viene personalizado con datos reales; render por si quedó alguna variable.
    asunto    = renderTemplate(aiDraft.asunto, enr) || `(${enr.seq_nombre} — paso ${enr.paso})`;
    cuerpoTxt = renderTemplate(aiDraft.cuerpo, enr);
    variantName = 'IA';
  } else {
    // A/B: elegir variante (misma regla que el frontend) y registrarla para medir conversión.
    const variant = pickVariant(step, enr);
    const multi = stepVariants(step).length > 1;
    // Asunto: el de la variante > el asunto propio del paso > default con variable.
    // NUNCA usar step.titulo (nombre INTERNO del paso, a menudo el nombre de la
    // plantilla — se ve horrible como subject y era el bug reportado por Jenny).
    asunto    = renderTemplate((variant && variant.asunto) || step.asunto || 'Seguimiento — {{company}}', enr) || `Seguimiento — ${enr.company_nombre || enr.empresa_nombre || enr.nombre || enr.email}`;
    cuerpoTxt = renderTemplate((variant && variant.cuerpo) || step.plantilla, enr);
    variantName = multi ? String(variant.nombre || 'A') : '';
    // Nunca se envía solo un mensaje con huecos («…versus  y …»): se pausa el contacto y queda una tarea que dice qué dato falta.
    const { faltan, mal } = _problemaMensaje(step, enr);
    if (faltan.length) {
      await _pauseEnrollment(pool, enr, 'variables_vacias', `Mensaje sin enviar: faltan datos (${faltan.join(', ')}) para ${enr.nombre || enr.email || 'este contacto'} en «${enr.seq_nombre}». Complétalos en la ficha o salta el paso.`);
      return false;
    }
    if (mal) {
      await _pauseEnrollment(pool, enr, 'variables_vacias', `Mensaje sin enviar: hay una condición o variable Liquid mal escrita en «${enr.seq_nombre}» (paso ${enr.paso}). Corrígela en el mensaje.`);
      return false;
    }
  }
  if (blankBody(cuerpoTxt)) { await _pauseEnrollment(pool, enr, 'paso_sin_mensaje', null); return false; }
  const token = crypto.randomBytes(12).toString('hex');

  // ── Modo PRE-APROBADO: el motor deja el email redactado como borrador y espera.
  // Al aprobarlo (o editarlo y aprobarlo) en la UI, _flushApproved lo envía y avanza.
  if (enr.send_mode === 'preaprobado') {
    const llave = enr.contact_id + ':' + step.id;
    if (_redactando.has(llave)) return false;
    _redactando.add(llave);
    try {
    const { rows: [waiting] } = await pool.query(
      `SELECT id FROM lm_messages WHERE user_id=$1 AND contact_id=$2 AND step_id=$3 AND estado IN ('awaiting','approved') LIMIT 1`,
      [uid, enr.contact_id, step.id]
    );
    if (!waiting) {
      const mbq = await _pickMailbox(pool, uid, enr.sequence_id, enr.contact_id, cfg.timezone);
      // Sin buzón conectado no se redacta el borrador (evita huérfanos que fallan al
      // aprobar). Se reintenta en el próximo tick cuando la usuaria conecte el buzón.
      if (!mbq) { await pool.query(`UPDATE lm_contact_sequences SET next_action_at = NOW() + interval '1 hour' WHERE id=$1`, [enr.enr_id]); return false; }
      // scheduled_at = la fecha en que TOCA enviarlo: aprobar antes no lo adelanta.
      await pool.query(
        `INSERT INTO lm_messages (user_id, contact_id, sequence_id, step_id, asunto, cuerpo, to_email, estado, track_token, variant, mailbox_id, scheduled_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'awaiting',$8,$9,$10,$11)`,
        [uid, enr.contact_id, enr.sequence_id, step.id, asunto, cuerpoTxt, enr.email, token, variantName, mbq ? mbq.id : null, enr.next_action_at || new Date().toISOString()]
      );
      console.log(`[send-engine] borrador por aprobar → ${enr.email} (${enr.seq_nombre} paso ${enr.paso})`);
    }
    } finally { _redactando.delete(llave); }
    // NO se toca next_action_at: la fecha real del paso debe quedar intacta para que _flushApproved envíe al aprobar.
    // El pick ya excluye a quien tiene borrador esperando; si el borrador se descarta, vuelve a elegirse solo.
    return false;
  }

  // ── Buzón del cliente (F2): si la secuencia pertenece a un cliente con buzón
  // conectado, el envío sale por SU buzón (SMTP). Sin buzón → Gmail del workspace.
  const mbx = await _pickMailbox(pool, uid, enr.sequence_id, enr.contact_id, cfg.timezone, enr.send_interval_min);

  // Firma: la del buzón (si el cliente puso una) pisa a la global del user.
  // Así cada cliente tiene su propia firma personalizada.
  const firmaEfectiva = (mbx && (mbx.signature_html || (mbx.signatures && Object.keys(mbx.signatures).length))) ? (pickSignature(mbx.signature_html, mbx.signatures, enr.idioma, variantName) || cfg.firma) : cfg.firma;

  let html = buildHtml({
    text: cuerpoTxt, firma: firmaEfectiva, trackToken: token, apiBase,
    trackOpens: enr.seq_track_opens ?? cfg.track_opens, trackClicks: enr.seq_track_clicks ?? cfg.track_clicks,
  });
  html += await _unsubFooter(pool, enr.contact_id, enr.sequence_id, apiBase);

  // Reply threading: si el paso pide encadenar (reply_to_prev), buscar el último
  // smtp_message_id del contacto en esta secuencia y prefijar "Re: " al asunto si
  // falta. El motor lo aplica en el momento del envío para que refleje la config
  // ACTUAL del paso (permite editar la secuencia en vivo sin colapsar borradores).
  let inReplyTo = null;
  if (step.reply_to_prev) {
    const { rows: [prev] } = await pool.query(
      `SELECT smtp_message_id, asunto FROM lm_messages
        WHERE user_id=$1 AND contact_id=$2 AND sequence_id=$3
          AND smtp_message_id <> '' AND estado IN ('sent','replied','bounced')
        -- si el paso eligió un email concreto (reply_to_step_id), ese hilo va primero; si aún no existe, cae al último enviado
        ORDER BY (CASE WHEN $4::int IS NOT NULL AND step_id = $4::int THEN 0 ELSE 1 END), sent_at DESC NULLS LAST, id DESC LIMIT 1`,
      [uid, enr.contact_id, enr.sequence_id, step.reply_to_step_id || null]);
    if (prev && prev.smtp_message_id) {
      inReplyTo = prev.smtp_message_id;
      // Mismo asunto que el email anterior (con un solo "Re:"): así el hilo se agrupa en el cliente de correo del prospecto.
      if (prev.asunto) asunto = 'Re: ' + String(prev.asunto).replace(/^((re|rv)\s*:\s*)+/i, '').trim();
      else if (!/^re:\s/i.test(asunto)) asunto = 'Re: ' + asunto;
    }
    // Si no hay email previo (es el primer paso o los anteriores fueron manuales),
    // se envía como conversación nueva sin fallar — reply_to_prev queda inerte.
  }

  const { rows: [msg] } = await pool.query(
    `INSERT INTO lm_messages (user_id, contact_id, sequence_id, step_id, asunto, cuerpo, to_email, estado, track_token, variant, mailbox_id, in_reply_to)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'queued',$8,$9,$10,$11) RETURNING id`,
    [uid, enr.contact_id, enr.sequence_id, step.id, asunto, cuerpoTxt, enr.email, token, variantName, mbx ? mbx.id : null, inReplyTo || '']
  );

  try {
    if (mbx) {
      const { sendFromMailbox, getMailboxAuth } = require('./mailboxService');
      const auth = await getMailboxAuth(pool, mbx);
      const sent = await sendFromMailbox(mbx, auth, {
        to: enr.email, subject: asunto, html,
        text: cuerpoTxt + (firmaEfectiva ? `\n\n${String(firmaEfectiva).replace(/<[^>]+>/g, '')}` : ''),
        fromName: mbx.from_name || cfg.from_name,
        cc: (!step.cc_off && mbx.cc_email) || undefined,  // CC del cliente, salvo que el paso lo desactive
        inReplyTo: inReplyTo || undefined,
        references: inReplyTo || undefined,
      });
      await pool.query(
        `UPDATE lm_messages SET estado='sent', sent_at=NOW(), smtp_message_id=$1, firma_html=$3 WHERE id=$2`,
        [sent.messageId || '', msg.id, firmaHtml(firmaEfectiva)]
      );
    } else {
      const { sendEmail } = require('./gmailService');
      const sent = await sendEmail(pool, uid, gmailCallback, {
        to: enr.email, subject: asunto, html, text: cuerpoTxt + (cfg.firma ? `\n\n${cfg.firma.replace(/<[^>]+>/g, '')}` : ''),
        fromName: cfg.from_name,
      });
      await pool.query(
        `UPDATE lm_messages SET estado='sent', sent_at=NOW(), gmail_message_id=$1, gmail_thread_id=$2 WHERE id=$3`,
        [sent.id || '', sent.threadId || '', msg.id]
      );
    }
    await pool.query( // actividad 'hecha' → alimenta métricas existentes (contactados)
      `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
       VALUES ($1,$2,'email','email',$3,NOW(),'hecha')`,
      [uid, enr.contact_id, `[${enr.seq_nombre} · paso ${enr.paso}] Email enviado: ${asunto}`]
    );
    await _advance(pool, enr, steps, curIdx);
    console.log(`[send-engine] sent → ${enr.email} (${enr.seq_nombre} paso ${enr.paso})`);
    return true;
  } catch (err) {
    const fatal = err.message === 'gmail_not_connected';
    await pool.query(`UPDATE lm_messages SET estado='failed', error=$1 WHERE id=$2`, [err.message.slice(0, 500), msg.id]);
    if (mbx && /535|auth|credentials|login/i.test(err.message)) {
      // El buzón del cliente dejó de autenticar (contraseña revocada, etc.):
      // marcarlo en el buzón para que se vea en la UI. El enrolamiento reintenta
      // en 15 min (si Jenny reconecta el buzón, retoma solo).
      await pool.query(`UPDATE lm_mailboxes SET last_error=$1 WHERE id=$2`,
        [('SMTP: ' + err.message).slice(0, 300), mbx.id]).catch(() => {});
    }
    if (fatal) {
      await _pauseEnrollment(pool, enr, 'gmail_desconectado', null);
    } else {
      // Backoff: reintenta en 15 min sin avanzar de paso (lección del 429)
      await pool.query(`UPDATE lm_contact_sequences SET next_action_at = NOW() + interval '15 minutes' WHERE id=$1`, [enr.enr_id]);
    }
    console.warn(`[send-engine] fail → ${enr.email}: ${err.message}`);
    return false;
  }
}

// ── Envíos programados (Inbox): despacha los 'scheduled' vencidos ──
// Corren FUERA de la ventana/límites del workspace: la usuaria eligió esa hora
// a propósito (p. ej. la ventana recomendada del país del prospecto).
async function _flushScheduled(pool, apiBase) {
  const { rows: due } = await pool.query(`
    SELECT m.id, m.user_id, m.contact_id, m.sequence_id, m.asunto, m.cuerpo, m.to_email, m.in_reply_to, m.mailbox_id,
           COALESCE(m.cc_emails,'') AS cc_emails, m.track_token,
           mb.id AS mb_ok, mb.email AS mb_email, mb.pass_enc, mb.smtp_host, mb.smtp_port, mb.smtp_secure,
           mb.imap_host, mb.imap_port, mb.provider, mb.sent_folder, mb.estado AS mb_estado,
           mb.auth_method, mb.oauth_provider, mb.oauth_access_enc, mb.oauth_refresh_enc, mb.oauth_expires_at,
           mb.from_name AS mb_from_name, cfg.from_name AS cfg_from_name, COALESCE(m.con_firma, FALSE) OR m.sequence_id IS NULL AS con_firma,
           mb.signature_html AS mb_signature, mb.signatures AS mb_signatures, (SELECT k.idioma FROM lm_contacts k WHERE k.id = m.contact_id) AS k_idioma,
           COALESCE(sq0.track_opens, cfg.track_opens, true) AS track_opens, COALESCE(sq0.track_clicks, cfg.track_clicks, true) AS track_clicks
      FROM lm_messages m
      LEFT JOIN sequences sq0 ON sq0.id = m.sequence_id
      LEFT JOIN lm_mailboxes mb ON mb.id = m.mailbox_id
      LEFT JOIN lm_send_settings cfg ON cfg.user_id = m.user_id
     WHERE m.estado='scheduled' AND m.scheduled_at <= NOW()
     ORDER BY m.scheduled_at ASC
     LIMIT 200
  `);
  for (const m of due) {
    try {
      if (!m.mb_ok || !['conectado', 'solo_envio'].includes(m.mb_estado)) {
        throw new Error('El buzón ya no está conectado');
      }
      const { sendFromMailbox, getMailboxAuth } = require('./mailboxService');
      let html = buildHtml({
        text: m.cuerpo, firma: m.con_firma ? pickSignature(m.mb_signature, m.mb_signatures, m.k_idioma) : '', trackToken: m.track_token, apiBase,
        trackOpens: !!(apiBase && m.track_token && m.track_opens),
        trackClicks: !!(apiBase && m.track_token && m.track_clicks),
      });
      html += await _unsubFooter(pool, m.contact_id, m.sequence_id, apiBase);
      const mb = { id: m.mb_ok, email: m.mb_email, pass_enc: m.pass_enc, smtp_host: m.smtp_host, smtp_port: m.smtp_port,
                   smtp_secure: m.smtp_secure, imap_host: m.imap_host, imap_port: m.imap_port, provider: m.provider, sent_folder: m.sent_folder,
                   auth_method: m.auth_method, oauth_provider: m.oauth_provider, oauth_access_enc: m.oauth_access_enc,
                   oauth_refresh_enc: m.oauth_refresh_enc, oauth_expires_at: m.oauth_expires_at };
      const auth = await getMailboxAuth(pool, mb);
      const sent = await sendFromMailbox(mb, auth, {
        to: m.to_email, cc: m.cc_emails || undefined,   // conserva a los de copia
        subject: m.asunto, text: m.cuerpo, html,
        fromName: m.mb_from_name || m.cfg_from_name || undefined,
        inReplyTo: m.in_reply_to || undefined,
        references: m.in_reply_to || undefined,
      });
      await pool.query(`UPDATE lm_messages SET estado='sent', sent_at=NOW(), smtp_message_id=$1 WHERE id=$2`,
        [sent.messageId || '', m.id]);
      await pool.query(
        `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
         VALUES ($1,$2,'email','email',$3,NOW(),'hecha')`,
        [m.user_id, m.contact_id, `[Inbox] Respuesta programada enviada: ${m.asunto}`]);
      console.log(`[send-engine] scheduled → ${m.to_email} ("${m.asunto}")`);
    } catch (err) {
      await pool.query(`UPDATE lm_messages SET estado='failed', error=$1 WHERE id=$2`,
        [err.message.slice(0, 500), m.id]).catch(() => {});
      console.warn(`[send-engine] scheduled fail → ${m.to_email}: ${err.message}`);
    }
  }
}

// ── Avanza un enrolamiento saltando el paso indicado (aprobación enviada o descartada) ──
async function advancePastStep(pool, userId, contactId, sequenceId, stepId) {
  const { rows: [enr] } = await pool.query(
    `SELECT cs.id AS enr_id, cs.user_id, cs.contact_id, cs.sequence_id, s.send_days, k.email, k.email_personal, k.disposition, k.li_aceptado_at, k.company_id, s.rotacion_empresa_paso
       FROM lm_contact_sequences cs JOIN sequences s ON s.id = cs.sequence_id
       JOIN lm_contacts k ON k.id = cs.contact_id
      WHERE cs.user_id=$1 AND cs.contact_id=$2 AND cs.sequence_id=$3 AND cs.estado='activo'`,
    [userId, contactId, sequenceId]);
  if (!enr) return false;
  const { rows: steps } = await pool.query(
    `SELECT id, dia, canal, espera_dias, cond, cond_step_id, conds, cond_dias FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`,
    [sequenceId]);
  const curIdx = steps.findIndex(x => x.id === stepId);
  if (curIdx < 0) return false;
  await _advance(pool, enr, steps, curIdx);
  return true;
}

// Hora estimada de salida de los emails APROBADOS que aún esperan: misma regla que
// _flushApproved (ventana en la hora del prospecto/secuencia, días permitidos, fin de
// semana, intervalo entre envíos de la secuencia). Es una estimación, no una promesa.
async function estimateSendTimes(pool, uid) {
  const { rows } = await pool.query(`
    SELECT m.id, m.contact_id, m.sequence_id, m.scheduled_at, s.send_days, s.festivos, s.timezone AS seq_tz, s.hora_del_contacto, COALESCE(s.send_interval_min,5)::numeric / nv_mb_n(s.outbound_client_id) AS iv,
           cfg.window_start, cfg.window_end, cfg.send_weekends, cfg.timezone AS cfg_tz,
           s.daily_limit AS seq_limit, s.outbound_client_id AS ocid,
           (SELECT MAX(mi.sent_at) FROM lm_messages mi WHERE mi.sequence_id=m.sequence_id) AS last_sent,
           (SELECT e.next_action_at FROM lm_contact_sequences e WHERE e.sequence_id=m.sequence_id AND e.contact_id=m.contact_id LIMIT 1) AS enr_next,
           (SELECT COUNT(*)::int FROM lm_messages x WHERE x.sequence_id=m.sequence_id AND x.estado IN ('sent','replied','bounced')
               AND (x.sent_at AT TIME ZONE COALESCE(cfg.timezone,'America/Lima'))::date = (NOW() AT TIME ZONE COALESCE(cfg.timezone,'America/Lima'))::date) AS sent_today,
           (SELECT COUNT(*)::int FROM lm_messages x JOIN sequences xs ON xs.id=x.sequence_id WHERE xs.outbound_client_id=s.outbound_client_id AND x.estado IN ('sent','replied','bounced')
               AND (x.sent_at AT TIME ZONE COALESCE(cfg.timezone,'America/Lima'))::date = (NOW() AT TIME ZONE COALESCE(cfg.timezone,'America/Lima'))::date) AS client_today,
           (SELECT json_agg(row_to_json(b)) FROM (SELECT mb.daily_limit, mb.ramp_on, to_char(mb.ramp_started_on,'YYYY-MM-DD') AS ramp_started_on, mb.ramp_start, mb.ramp_step, mb.ramp_target
              FROM lm_mailboxes mb WHERE mb.outbound_client_id = s.outbound_client_id AND mb.estado IN ('conectado','solo_envio')) b) AS mbx
      FROM lm_messages m JOIN sequences s ON s.id = m.sequence_id
      LEFT JOIN lm_send_settings cfg ON cfg.user_id = m.user_id
     WHERE m.user_id=$1 AND m.estado='approved' AND s.estado='activa' ORDER BY COALESCE(m.scheduled_at, m.created_at) ASC, m.created_at ASC`, [uid]);
  const out = {}, cursor = {}, perDay = {}, clientDay = {};
  // Tope del buzón del cliente en una fecha (mismo criterio que _mailboxFull): límite propio, o calentamiento semanal.
  const mbCap1 = (mb, dk) => {
    if (mb.daily_limit > 0) return mb.daily_limit;
    if (mb.ramp_on && mb.ramp_started_on) {
      const wk = Math.floor(Math.max((Date.parse(dk) - Date.parse(mb.ramp_started_on)) / 864e5, 0) / 7);
      return Math.min(mb.ramp_target, mb.ramp_start + mb.ramp_step * wk);
    }
    return 0;
  };
  // Con varios buzones el tope del cliente es la SUMA de los topes; si alguno no tiene tope, no hay tope.
  const mbCap = (mbs, dk) => {
    if (!mbs || !mbs.length) return 0;
    let tot = 0;
    for (const mb of mbs) { const c = mbCap1(mb, dk); if (!c) return 0; tot += c; }
    return tot;
  };
  for (const r of rows) {
    const zp = r.hora_del_contacto ? await horaContacto.zonaDe(pool, r.contact_id) : '';
    const tz = zp || r.seq_tz || r.cfg_tz || 'America/Lima', ws = r.window_start ?? 9, we = r.window_end ?? 18, mask = _sanSendDays(r.send_days);
    const cal = calendario.calendario({ send_days: r.send_days, festivos: r.festivos, timezone: zp || r.seq_tz }, await calendario.ubicacionDe(pool, r.contact_id));
    const wsTz = r.cfg_tz || 'America/Lima', lim = r.seq_limit > 0 ? r.seq_limit : 0;
    const dayKey = d => new Intl.DateTimeFormat('en-CA', { timeZone: wsTz }).format(d);
    const ivMs = Math.max(r.iv, 1) * 60000;
    const today = dayKey(new Date());
    const days = perDay[r.sequence_id] || (perDay[r.sequence_id] = { [today]: r.sent_today });
    const cdays = clientDay[r.ocid] || (clientDay[r.ocid] = { [today]: r.client_today });
    let t = Math.max(Date.now(), (!zp && cursor[r.sequence_id]) || 0, r.last_sent ? new Date(r.last_sent).getTime() + ivMs : 0,
      r.scheduled_at ? new Date(r.scheduled_at).getTime() : 0, r.enr_next ? new Date(r.enr_next).getTime() : 0);
    for (let i = 0; i < 2000; i++) {
      const { hour, weekend, wdIdx } = _localNow(tz, new Date(t));
      const dk = dayKey(new Date(t));
      const cap = mbCap(r.mbx, dk);
      if (hour >= ws && hour < we && !(weekend && !r.send_weekends) && mask[wdIdx] === '1' && !cal.feriadoHoy(new Date(t))
          && !(lim && (days[dk] || 0) >= lim) && !(cap && (cdays[dk] || 0) >= cap)) break;
      t += 30 * 60000;
    }
    const dk = dayKey(new Date(t)); days[dk] = (days[dk] || 0) + 1; cdays[dk] = (cdays[dk] || 0) + 1;
    out[r.id] = new Date(t).toISOString();
    // El envío real espera entre 0.6x y 1.5x el intervalo (anti-patrón de bot); la estimación usa un factor fijo por mensaje en ese rango.
    const jit = 0.6 + ((r.id * 2654435761) % 1000) / 1000 * 0.9;
    cursor[r.sequence_id] = t + Math.round(ivMs * jit);
  }
  return out;
}

// ── Envíos pre-aprobados: despacha los 'approved' respetando el intervalo por secuencia ──
// ¿El buzón de este cliente ya llegó hoy a su tope? (límite propio del buzón; si no tiene, el calentamiento). Cuenta TODAS sus secuencias.
async function _mailboxFull(pool, clientId, tz) {
  if (!clientId) return false;
  const { rows: [r] } = await pool.query(`SELECT nv_client_full($1,$2) AS full`, [clientId, tz]);
  return !!(r && r.full);
}

// Elige el buzón de envío entre los del cliente de la secuencia (hasta 5): primero el que YA escribió a ese contacto (mismo remitente en todo el hilo)
// si aún tiene cupo hoy; si no, el que tenga más cupo restante (descontando los borradores que ya tiene apartados). Sin cupo en ninguno → el primero.
async function _pickMailbox(pool, uid, sequenceId, contactId, tz, intervaloMin) {
  const { rows } = await pool.query(
    `SELECT mb.id, nv_mb_cap(mb.id,$4) AS cap, nv_mb_sent(mb.id,$4) AS hoy,
            (SELECT COUNT(*)::int FROM lm_messages pm WHERE pm.mailbox_id = mb.id AND pm.contact_id = $3 AND pm.estado IN ('sent','replied','bounced')) AS previos,
            (SELECT COUNT(*)::int FROM lm_messages dm WHERE dm.mailbox_id = mb.id AND dm.estado IN ('awaiting','approved','queued')) AS pend,
            (SELECT EXTRACT(EPOCH FROM (NOW() - MAX(lx.sent_at)))/60 FROM lm_messages lx WHERE lx.mailbox_id = mb.id AND lx.sent_at IS NOT NULL AND lx.estado IN ('sent','replied','bounced')) AS hace_min
       FROM lm_mailboxes mb JOIN sequences s ON s.outbound_client_id = mb.outbound_client_id AND s.user_id = mb.user_id
      WHERE s.id=$1 AND mb.user_id=$2 AND mb.estado IN ('conectado','solo_envio') ORDER BY mb.id`,
    [sequenceId, uid, contactId || 0, tz || 'America/Lima']);
  if (!rows.length) return null;
  const libre = r => (r.cap === null ? 1000 : r.cap - r.hoy);
  const conCupo = rows.filter(r => libre(r) > 0);
  // descanso propio del buzón (60 % del intervalo de la secuencia): si hay buzones descansados, solo entre ellos; si no, el que lleva más tiempo sin enviar
  const descansado = r => !intervaloMin || r.hace_min === null || Number(r.hace_min) >= 0.6 * Number(intervaloMin);
  const base = conCupo.length ? conCupo : rows, libres = base.filter(descansado);
  const reposo = r => (r.hace_min === null ? 1e9 : Number(r.hace_min));
  const orden = (libres.length ? libres : base).slice().sort((a, b) => ((b.previos > 0) - (a.previos > 0)) || ((libre(b) - b.pend) - (libre(a) - a.pend)) || (reposo(b) - reposo(a)) || (a.id - b.id));
  const { rows: [mb] } = await pool.query(
    `SELECT mb.*, COALESCE(oc.cc_email,'') AS cc_email FROM lm_mailboxes mb LEFT JOIN outbound_clients oc ON oc.id = mb.outbound_client_id WHERE mb.id=$1`, [orden[0].id]);
  return mb || null;
}
// Un borrador aprobado sale por el buzón que se le asignó al crearlo; si ese buzón ya llegó a su tope hoy y otro del cliente tiene cupo, sale por el otro.
async function _rebalanceDraftMailbox(pool, m) {
  if (!m.mb_ok) return;
  const tz = m.timezone || 'America/Lima';
  const { rows: [st] } = await pool.query(`SELECT nv_mb_cap($1,$2) AS cap, nv_mb_sent($1,$2) AS hoy`, [m.mb_ok, tz]);
  if (!st || st.cap === null || st.hoy < st.cap) return;
  const alt = await _pickMailbox(pool, m.user_id, m.sequence_id, m.contact_id, tz);
  if (!alt || alt.id === m.mb_ok) return;
  await pool.query(`UPDATE lm_messages SET mailbox_id=$1 WHERE id=$2`, [alt.id, m.id]);
  Object.assign(m, { mb_ok: alt.id, mb_email: alt.email, pass_enc: alt.pass_enc, smtp_host: alt.smtp_host, smtp_port: alt.smtp_port, smtp_secure: alt.smtp_secure,
    imap_host: alt.imap_host, imap_port: alt.imap_port, provider: alt.provider, sent_folder: alt.sent_folder, mb_estado: alt.estado,
    auth_method: alt.auth_method, oauth_provider: alt.oauth_provider, oauth_access_enc: alt.oauth_access_enc, oauth_refresh_enc: alt.oauth_refresh_enc,
    oauth_expires_at: alt.oauth_expires_at, mb_signature: alt.signature_html, mb_signatures: alt.signatures, mb_from_name: alt.from_name, mailbox_id: alt.id });
  console.log(`[send-engine] buzón lleno → el borrador ${m.id} sale por ${alt.email}`);
}

async function _flushApproved(pool, apiBase) {
  const { rows: due } = await pool.query(`
    SELECT DISTINCT ON (m.sequence_id) s.outbound_client_id AS ocid, m.scheduled_at,
           m.id, m.user_id, m.contact_id, m.sequence_id, m.step_id, m.asunto, m.cuerpo, m.to_email, m.track_token, m.variant,
           mb.id AS mb_ok, mb.email AS mb_email, mb.pass_enc, mb.smtp_host, mb.smtp_port, mb.smtp_secure,
           mb.imap_host, mb.imap_port, mb.provider, mb.sent_folder, mb.estado AS mb_estado,
           mb.auth_method, mb.oauth_provider, mb.oauth_access_enc, mb.oauth_refresh_enc, mb.oauth_expires_at,
           mb.signature_html AS mb_signature, mb.signatures AS mb_signatures, k.idioma AS k_idioma, mb.from_name AS mb_from_name,
           cfg.from_name AS cfg_from_name, cfg.firma, COALESCE(s.track_opens, cfg.track_opens) AS track_opens, COALESCE(s.track_clicks, cfg.track_clicks) AS track_clicks,
           cfg.window_start, cfg.window_end, cfg.send_weekends, cfg.timezone,
           s.send_days, s.festivos, s.timezone AS seq_timezone, s.hora_del_contacto, s.campaign_id,
           COALESCE(oc.cc_email,'') AS cc_email, COALESCE(st.cc_off, FALSE) AS cc_off,
           COALESCE(st.reply_to_prev, FALSE) AS reply_to_prev, st.reply_to_step_id AS reply_to_step_id,
           k.disposition AS k_disposition
      FROM lm_messages m
      JOIN sequences s ON s.id = m.sequence_id
      JOIN lm_contacts k ON k.id = m.contact_id
      LEFT JOIN lm_mailboxes mb ON mb.id = m.mailbox_id
      LEFT JOIN lm_send_settings cfg ON cfg.user_id = m.user_id
      LEFT JOIN outbound_clients oc ON oc.id = s.outbound_client_id
      LEFT JOIN sequence_steps st ON st.id = m.step_id
     WHERE m.estado='approved'
       AND s.estado = 'activa'   -- secuencia pausada/archivada/completada/borrador: lo aprobado NO sale (sale al reactivarla)
       AND btrim(regexp_replace(COALESCE(m.cuerpo,''), '<[^>]*>', ' ', 'g')) <> ''
       -- Respetar la fecha del paso: aprobar con anticipación NO adelanta el envío.
       AND (m.scheduled_at IS NULL OR m.scheduled_at <= NOW())
       AND NOT EXISTS (
            SELECT 1 FROM lm_messages mi
             WHERE mi.sequence_id = m.sequence_id AND mi.sent_at IS NOT NULL
               AND mi.sent_at > NOW() - (GREATEST(COALESCE(s.send_interval_min,5)::numeric / nv_mb_n(s.outbound_client_id),1) * (0.6 + random() * 0.9) * interval '1 minute')
           )
       -- Mismos topes que el envío automático: el límite PROPIO de la secuencia manda; si no tiene, el calentamiento del buzón.
       -- Lo que no cabe hoy espera a mañana por SU propio tope, nunca por lo que hagan otras secuencias o clientes.
       AND (COALESCE(s.daily_limit,0) <= 0 OR (SELECT COUNT(*) FROM lm_messages x WHERE x.sequence_id = s.id AND x.estado IN ('sent','replied','bounced')
            AND (x.sent_at AT TIME ZONE COALESCE(cfg.timezone,'America/Lima'))::date = (NOW() AT TIME ZONE COALESCE(cfg.timezone,'America/Lima'))::date) < s.daily_limit)
       AND NOT nv_client_full(s.outbound_client_id, COALESCE(cfg.timezone,'America/Lima'))
       -- El goteo escalonado manda: aunque lo aprobaras antes, no sale hasta el día que le toca a SU contacto.
       AND NOT EXISTS (SELECT 1 FROM lm_contact_sequences e WHERE e.sequence_id = m.sequence_id AND e.contact_id = m.contact_id AND e.next_action_at > NOW())
     ORDER BY m.sequence_id, COALESCE(m.scheduled_at, m.created_at) ASC, m.created_at ASC
  `);
  for (const m of due.slice().sort((a, b) => new Date(a.scheduled_at || 0) - new Date(b.scheduled_at || 0))) {   // orden de programación: sale primero lo que lleva más tiempo esperando
    try {
      try { await _rebalanceDraftMailbox(pool, m); } catch (e) { console.warn('[flush] rebalance buzón:', e.message); }
      // Red de seguridad: un borrador aprobado con un hueco (dato vacío) NO sale: vuelve a «por aprobar» para que lo completes.
      { const _gp = draftGaps(m.asunto, m.cuerpo); if (_gp.length) { await pool.query(`UPDATE lm_messages SET estado='awaiting' WHERE id=$1 AND estado='approved'`, [m.id]); console.warn('[flush] borrador con hueco devuelto a por aprobar:', m.id, _gp[0].motivo); continue; } }
      // Lista de exclusión: aunque el borrador ya esté aprobado, si ahora su empresa/contacto está excluido NO sale.
      try {
        if (await require('./exclusions').isEnrollmentExcluded(pool, { user_id: m.user_id, sequence_id: m.sequence_id, contact_id: m.contact_id })) {
          await pool.query(`UPDATE lm_messages SET estado='failed', error='No enviado: la empresa está en la lista de exclusión' WHERE id=$1`, [m.id]);
          await pool.query(`UPDATE lm_contact_sequences SET estado='pausado', paused_reason='excluida' WHERE sequence_id=$1 AND contact_id=$2`, [m.sequence_id, m.contact_id]);
          continue;
        }
      } catch (e) { console.warn('[flush] exclusiones:', e.message); }
      // Email con dominio inexistente (p. ej. «…com» + texto pegado): no se envía; se marca inválido y se pausa para corregir.
      if (await emailDomainDead(m.to_email)) {
        await pool.query(`UPDATE lm_messages SET estado='failed', error=$1 WHERE id=$2`, ['No enviado: el email ' + m.to_email + ' no es válido (el dominio no existe)', m.id]);
        await pool.query(`UPDATE lm_contacts SET email_status='invalid' WHERE id=$1`, [m.contact_id]);
        await pool.query(`UPDATE lm_contact_sequences SET estado='pausado', paused_reason='email_invalido' WHERE sequence_id=$1 AND contact_id=$2`, [m.sequence_id, m.contact_id]);
        console.warn('[flush] email con dominio inexistente, no se envía:', m.to_email);
        continue;
      }
      // El buzón es compartido: si ya está lleno hoy (por esta o por otra secuencia), este queda para mañana, en su orden.
      if (await _mailboxFull(pool, m.ocid, m.timezone || 'America/Lima')) continue;
      // Ventana horaria, fin de semana y DÍAS DE CADENCIA de la secuencia: aprobar un
      // sábado (o fuera de horario) NO dispara el envío — espera al próximo día hábil
      // permitido dentro de la ventana. El intervalo (5 min) se aplica igual.
      // La hora se evalúa en la timezone de la SECUENCIA (la del prospecto) cuando está
      // configurada; si no, cae a la del workspace de la usuaria. Antes usaba siempre la
      // del workspace — causaba envíos a horas inapropiadas para el prospecto (reporte
      // de Jenny 2026-09-12: email a las 17:00 hora de Perú, medianoche en España).
      // Última guarda antes de enviar: el contacto NO puede haber respondido ni haber salido de la secuencia desde que se aprobó el mensaje.
      {
        const { rows: [g] } = await pool.query(
          `SELECT (EXISTS (SELECT 1 FROM lm_inbox_messages im WHERE im.contact_id = $1 AND im.tipo = 'reply' AND im.received_at > (SELECT created_at FROM lm_messages WHERE id = $3))) AS respondio,
                  (SELECT cs.estado FROM lm_contact_sequences cs WHERE cs.user_id = $2 AND cs.contact_id = $1 AND cs.sequence_id = $4 LIMIT 1) AS enr_estado`,
          [m.contact_id, m.user_id, m.id, m.sequence_id]);
        if (g && (g.respondio || ['respondido', 'terminado'].includes(g.enr_estado))) {
          await pool.query(`UPDATE lm_messages SET estado='omitido', error=$1 WHERE id=$2`, ['No enviado a propósito: el contacto respondió o salió de la secuencia mientras este mensaje esperaba', m.id]);   // no es un fallo: es lo esperado
          console.log(`[send-engine] approved SKIP → ${m.to_email} (respondió / fuera de la secuencia)`);
          continue;
        }
      }
      if (m.hora_del_contacto) { const z = await horaContacto.zonaDe(pool, m.contact_id); if (z) m.seq_timezone = z; }
      const { hour, weekend, wdIdx } = _localNow(m.seq_timezone || m.timezone);
      if (hour < (m.window_start ?? 9) || hour >= (m.window_end ?? 18)) continue;
      if (weekend && !m.send_weekends) continue;
      if (_sanSendDays(m.send_days)[wdIdx] !== '1') continue;
      if (calendario.calendario({ festivos: m.festivos, timezone: m.seq_timezone }, await calendario.ubicacionDe(pool, m.contact_id)).feriadoHoy()) continue;   // festivo donde está su empresa: sale el siguiente día
      // Guarda de opt-out: si el contacto quedó "no interesado"/"no contactar" DESPUÉS de
      // aprobar el borrador (o de crearlo), el email aprobado NO sale jamás.
      if (['respondio', 'interesado', 'mas_adelante', 'reunion', 'derivado'].includes(m.k_disposition)) {
        await pool.query(`UPDATE lm_messages SET estado='failed', error=$1 WHERE id=$2`, ['No enviado: el contacto ya respondió antes (' + m.k_disposition + ') y tiene su propio seguimiento', m.id]);
        console.log(`[send-engine] approved SKIP → ${m.to_email} (ya respondió: ${m.k_disposition})`);
        continue;
      }
      if (['no_interesado', 'no_contactar'].includes(m.k_disposition)) {
        await pool.query(`UPDATE lm_messages SET estado='failed', error=$1 WHERE id=$2`,
          ['No enviado: el contacto está marcado como ' + m.k_disposition.replace('_', ' '), m.id]);
        console.log(`[send-engine] approved SKIP → ${m.to_email} (disposición ${m.k_disposition})`);
        continue;
      }
      if (!m.mb_ok || !['conectado', 'solo_envio'].includes(m.mb_estado)) throw new Error('El buzón ya no está conectado');
      // Anti-patrón: el motor despierta cada 60 s, así que sin esto todos los envíos caen en el segundo :00. Se añaden 0–20 s al azar.
      await new Promise(r => setTimeout(r, Math.floor(Math.random() * 20000)));
      const { sendFromMailbox, getMailboxAuth } = require('./mailboxService');
      // Firma: la del buzón pisa a la del user (misma regla que el auto-sender).
      const firmaEfectiva = pickSignature(m.mb_signature, m.mb_signatures, m.k_idioma, m.variant) || m.firma;
      let html = buildHtml({
        text: m.cuerpo, firma: firmaEfectiva, trackToken: m.track_token, apiBase,
        trackOpens: !!apiBase && m.track_opens, trackClicks: !!apiBase && m.track_clicks,
      });
      html += await _unsubFooter(pool, m.contact_id, m.sequence_id, apiBase);
      const mb = { id: m.mb_ok, email: m.mb_email, pass_enc: m.pass_enc, smtp_host: m.smtp_host, smtp_port: m.smtp_port,
                   smtp_secure: m.smtp_secure, imap_host: m.imap_host, imap_port: m.imap_port, provider: m.provider, sent_folder: m.sent_folder,
                   auth_method: m.auth_method, oauth_provider: m.oauth_provider, oauth_access_enc: m.oauth_access_enc,
                   oauth_refresh_enc: m.oauth_refresh_enc, oauth_expires_at: m.oauth_expires_at };
      const auth = await getMailboxAuth(pool, mb);
      // Reply threading para pre-aprobados: si el step lo pide, buscar el último
      // smtp_message_id en la secuencia y prefijar "Re: " al asunto.
      let subject = m.asunto, inReplyTo = null;
      if (m.reply_to_prev) {
        const { rows: [prev] } = await pool.query(
          `SELECT smtp_message_id, asunto FROM lm_messages
            WHERE user_id=$1 AND contact_id=$2 AND sequence_id=$3
              AND smtp_message_id <> '' AND estado IN ('sent','replied','bounced')
              AND id <> $4
            ORDER BY (CASE WHEN $5::int IS NOT NULL AND step_id = $5::int THEN 0 ELSE 1 END), sent_at DESC NULLS LAST, id DESC LIMIT 1`,
          [m.user_id, m.contact_id, m.sequence_id, m.id, m.reply_to_step_id || null]);
        if (prev && prev.smtp_message_id) {
          inReplyTo = prev.smtp_message_id;
          if (prev.asunto) subject = 'Re: ' + String(prev.asunto).replace(/^((re|rv)\s*:\s*)+/i, '').trim();
          else if (!/^re:\s/i.test(subject)) subject = 'Re: ' + subject;
        }
      }
      const sent = await sendFromMailbox(mb, auth, {
        to: m.to_email, subject, html,
        text: m.cuerpo + (firmaEfectiva ? `\n\n${String(firmaEfectiva).replace(/<[^>]+>/g, '')}` : ''),
        fromName: m.mb_from_name || m.cfg_from_name || undefined,
        cc: (!m.cc_off && m.cc_email) || undefined,  // CC del cliente, salvo que el paso lo desactive
        inReplyTo: inReplyTo || undefined,
        references: inReplyTo || undefined,
      });
      await pool.query(`UPDATE lm_messages SET estado='sent', sent_at=NOW(), smtp_message_id=$1, asunto=$2, in_reply_to=$3, firma_html=$5 WHERE id=$4`,
        [sent.messageId || '', subject, inReplyTo || '', m.id, firmaHtml(firmaEfectiva)]);
      await pool.query(
        `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
         VALUES ($1,$2,'email','email',$3,NOW(),'hecha')`,
        [m.user_id, m.contact_id, `[Aprobado] Email enviado: ${m.asunto}`]);
      await advancePastStep(pool, m.user_id, m.contact_id, m.sequence_id, m.step_id);
      console.log(`[send-engine] approved → ${m.to_email} ("${m.asunto}")`);
    } catch (err) {
      await pool.query(`UPDATE lm_messages SET estado='failed', error=$1 WHERE id=$2`,
        [err.message.slice(0, 500), m.id]).catch(() => {});
      console.warn(`[send-engine] approved fail → ${m.to_email}: ${err.message}`);
    }
  }
}

// ── Borradores ANTICIPADOS (modo pre-aprobado): el email aparece en "Aprobar"
// hasta 3 días antes de su fecha de envío (cubre el fin de semana: el viernes ya
// ves lo del lunes). Aprobarlo antes no lo adelanta — scheduled_at manda. ──
async function _draftPreapprovedBatch(pool, seen, onlyContactId) {
  const { rows: enrs } = await pool.query(`
    SELECT cs.id AS enr_id, cs.user_id, cs.contact_id, cs.sequence_id, cs.paso, cs.next_action_at,
           k.nombre, k.apellido, k.email, k.email_personal, k.cargo, k.empresa_nombre, k.ciudad, k.pais,
           k.seniority, k.departamento, k.buyer_role, k.region, k.contact_priority, k.email_status, k.idioma, k.idiomas,
           k.disposition, k.li_aceptado_at, co.nombre AS company_nombre, s.nombre AS seq_nombre, s.send_days, s.festivos, s.timezone AS seq_timezone, s.idioma_faltante
      FROM lm_contact_sequences cs
      JOIN sequences s ON s.id = cs.sequence_id AND s.estado='activa' AND s.send_mode='preaprobado'
      JOIN lm_contacts k ON k.id = cs.contact_id
      LEFT JOIN lm_companies co ON co.id = k.company_id
      ${_PRIO_JOIN}
     WHERE cs.estado='activo'
       AND (cs.next_action_at IS NULL OR cs.next_action_at <= NOW() + interval '3 days')
       AND NOT (cs.id = ANY($1::int[]))
       AND ($2::int IS NULL OR cs.contact_id = $2)
       -- Solo quien REALMENTE puede tener borrador: antes los ~400 enrolados viejos que nunca podían redactarse
       -- (paso no-email, sin buzón, sin email…) ocupaban los 25 cupos de cada pasada y dejaban sin borrador a las secuencias nuevas.
       AND ((k.email IS NOT NULL AND k.email <> '' AND COALESCE(k.email_status,'') <> 'invalid') OR COALESCE(k.email_personal,'') <> '')
       -- Quien ya respondió o fue clasificado (interesado, reunión, no interesado…) NO recibe más borradores: antes se redactaban y el barrido los descartaba cada 10 min, en bucle.
       AND COALESCE(k.disposition,'') NOT IN ('respondio','interesado','mas_adelante','reunion','derivado','no_es_persona','no_interesado','no_califica','no_contactar')
       AND (SELECT st3.canal FROM sequence_steps st3 WHERE st3.sequence_id = cs.sequence_id ORDER BY st3.dia ASC, st3.orden ASC, st3.id ASC OFFSET GREATEST(COALESCE(cs.paso,1),1) - 1 LIMIT 1) = 'email'
       AND EXISTS (SELECT 1 FROM lm_mailboxes mb2 WHERE mb2.user_id = s.user_id AND mb2.outbound_client_id = s.outbound_client_id AND mb2.estado IN ('conectado','solo_envio'))
       AND NOT EXISTS (SELECT 1 FROM lm_messages w WHERE w.user_id = cs.user_id AND w.contact_id = cs.contact_id AND w.sequence_id = cs.sequence_id AND w.estado IN ('awaiting','approved'))
     ORDER BY ${_PRIO_RANK} ASC, cs.next_action_at ASC NULLS FIRST
     LIMIT 500
  `, [seen, onlyContactId || null]);
  enrs.forEach(e => seen.push(e.enr_id));   // lo ya visto en esta pasada no vuelve a entrar al lote
  // Horizonte por secuencia: aparece lo de HOY y la tanda del próximo día de envío (según los días de cadencia), no todo de golpe.
  // Así el arranque escalonado se ve como es: 20 hoy, 13 mañana… y no los 33 juntos.
  const _hz = {};
  const _horizon = (e) => { const k = e.sequence_id; if (!_hz[k]) { const t = _todayUTC(); t.setUTCDate(t.getUTCDate() + 1); const nx = calendario.calendario({ send_days: e.send_days, festivos: e.festivos, timezone: e.seq_timezone }).rodar(t); nx.setUTCDate(nx.getUTCDate() + 1); _hz[k] = nx.getTime(); } return _hz[k]; };
  for (const enr of enrs) {
    try {
      if (enr.next_action_at && new Date(enr.next_action_at).getTime() >= _horizon(enr)) continue;
      // Solo se salta sin email o con email que ya rebotó (invalid). "Sin verificar" SÍ
      // genera borrador (se confía en el dato; el rebote real lo detecta el vigilante).
      await _destino(pool, enr);
      if (!enr.email || enr.email_status === 'invalid') continue;
      // Opt-out: a un contacto descartado no se le redacta ni el borrador.
      if (['respondio', 'interesado', 'mas_adelante', 'reunion', 'derivado', 'no_es_persona', 'no_interesado', 'no_califica', 'no_contactar'].includes(enr.disposition)) continue;
      // Lista de exclusión: si la empresa/contacto quedó excluido DESPUÉS de inscribirse (o entró por otra vía), no se redacta ni el borrador.
      try { if (await require('./exclusions').isEnrollmentExcluded(pool, enr)) { await _pauseEnrollment(pool, enr, 'excluida', null); continue; } } catch (e) { console.warn('[draft] exclusiones:', e.message); }
      const { rows: steps } = await pool.query(
        `SELECT id, dia, canal, titulo, plantilla, espera_dias, variants, variant_mode, variant_field, asunto, cc_off, cond, cond_step_id, conds, cond_dias
           FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [enr.sequence_id]);
      const curIdx0 = (enr.paso || 1) - 1;
      let step = steps[curIdx0];
      // Mismo auto-salto que _tickWorkspace: si el paso donde está ya no aplica
      // (ramificación por respuesta), corrige el paso YA y no redacta un borrador
      // que no debería salir — la próxima pasada retoma desde el paso correcto.
      if (step && !(await _condMatch(pool, step, enr, 'exec'))) {
        const skipIdx = await _nextEffIdx(pool, steps, enr, curIdx0, 'exec');
        if (skipIdx < 0) await pool.query(`UPDATE lm_contact_sequences SET estado='terminado', next_action_at=NULL WHERE id=$1`, [enr.enr_id]);
        else await _saltarA(pool, enr, steps, curIdx0, skipIdx, false);
        continue;
      }
      if (!step || step.canal !== 'email') continue;
      if (idiomaGap(step, enr)) continue;
      const llave = enr.contact_id + ':' + step.id;
      if (_redactando.has(llave)) continue;
      _redactando.add(llave);
      try {
      const { rows: [waiting] } = await pool.query(
        `SELECT id FROM lm_messages WHERE user_id=$1 AND contact_id=$2 AND step_id=$3 AND estado IN ('awaiting','approved') LIMIT 1`,
        [enr.user_id, enr.contact_id, step.id]);
      if (waiting) continue;
      // Mismo render que el flujo principal (borrador IA aprobado > variante A/B > plantilla).
      await attachCustom(pool, enr);
      let asunto, cuerpoTxt, variantName = '';
      const { rows: [aiDraft] } = await pool.query(
        `SELECT asunto, cuerpo FROM lm_ai_drafts WHERE user_id=$1 AND contact_id=$2 AND step_id=$3 AND status='approved'
          ORDER BY updated_at DESC LIMIT 1`, [enr.user_id, enr.contact_id, step.id]);
      if (aiDraft && (aiDraft.asunto || aiDraft.cuerpo)) {
        asunto = renderTemplate(aiDraft.asunto, enr) || `(${enr.seq_nombre} — paso ${enr.paso})`;
        cuerpoTxt = renderTemplate(aiDraft.cuerpo, enr); variantName = 'IA';
      } else {
        const variant = pickVariant(step, enr);
        const multi = stepVariants(step).length > 1;
        // Fallback del asunto: nunca usar step.titulo (que es el nombre INTERNO
        // del paso — a menudo el nombre de una plantilla, se ve horrible como
        // subject). Preferir variant.asunto → step.asunto → default neutral con
        // variable de empresa/contacto para que al menos personalice.
        asunto = renderTemplate((variant && variant.asunto) || step.asunto || 'Seguimiento — {{company}}', enr) || `Seguimiento — ${enr.company_nombre || enr.empresa_nombre || enr.nombre || enr.email}`;
        cuerpoTxt = renderTemplate((variant && variant.cuerpo) || step.plantilla, enr);
        variantName = multi ? String(variant.nombre || 'A') : '';
      }
      if (blankBody(cuerpoTxt)) continue;   // paso sin mensaje: no se genera borrador vacío
      const mbq = await _pickMailbox(pool, enr.user_id, enr.sequence_id, enr.contact_id, 'America/Lima');
      if (!mbq) continue; // sin buzón conectado: no se redacta borrador (evita huérfanos)
      const token = crypto.randomBytes(12).toString('hex');
      await pool.query(
        `INSERT INTO lm_messages (user_id, contact_id, sequence_id, step_id, asunto, cuerpo, to_email, estado, track_token, variant, mailbox_id, scheduled_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'awaiting',$8,$9,$10,$11)`,
        [enr.user_id, enr.contact_id, enr.sequence_id, step.id, asunto, cuerpoTxt, enr.email, token, variantName, mbq ? mbq.id : null, enr.next_action_at || new Date().toISOString()]);
      console.log(`[send-engine] borrador anticipado → ${enr.email} (${enr.seq_nombre} paso ${enr.paso}, envío ${enr.next_action_at ? new Date(enr.next_action_at).toISOString().slice(0, 10) : 'hoy'})`);
      } finally { _redactando.delete(llave); }
    } catch (e) { console.warn('[send-engine] draft-preaprobado:', e.message); }
  }
}

// Sin tope: procesa en tandas de 500 hasta agotar a TODOS los contactos pendientes (con 20 buzones y miles de
// enrolados un cupo fijo dejaría secuencias sin borrador). Cada contacto visto sale del lote siguiente, así que
// termina sola; solo la frena un presupuesto de 45 s por pasada (lo que falte sigue en la próxima, 60 s después).
let _lastTaskSweep = 0;
async function _draftPreapproved(pool) {
  // Barrido (cada ~10 min): las tareas que el sistema abrió para una secuencia que ya NO está activa (pausada, cerrada, archivada) se cierran.
  if (Date.now() - _lastTaskSweep > 10 * 60 * 1000) {
    _lastTaskSweep = Date.now();
    // Red de seguridad: ningún mensaje en cola (por aprobar o ya aprobado) sale hacia alguien que respondió o salió de la secuencia mientras esperaba.
    await pool.query(`UPDATE lm_messages m SET estado='omitido', error='No enviado a propósito: el contacto respondió o salió de la secuencia mientras este mensaje esperaba'
        FROM lm_contacts k
       WHERE k.id = m.contact_id AND m.estado IN ('awaiting','approved')
         AND ( k.disposition IN ('respondio','interesado','mas_adelante','reunion','derivado','no_es_persona','no_interesado','no_califica','no_contactar')
            OR EXISTS (SELECT 1 FROM lm_contact_sequences cs WHERE cs.user_id = m.user_id AND cs.contact_id = m.contact_id AND cs.sequence_id = m.sequence_id AND cs.estado IN ('respondido','terminado'))
            OR EXISTS (SELECT 1 FROM lm_inbox_messages im WHERE im.contact_id = m.contact_id AND im.tipo = 'reply' AND im.received_at > m.created_at) )`)
      .then(r => { if (r.rowCount) console.log(`[send-engine] ${r.rowCount} mensaje(s) en cola cancelados: el contacto ya respondió`); }).catch(x => console.warn('[send-engine] cancelar-en-cola:', x.message));
    // Borradores vacíos (de pasos sin mensaje) estorban en "Por aprobar": se retiran; vuelven a generarse cuando el paso tenga texto.
    await pool.query(`DELETE FROM lm_messages WHERE estado='awaiting' AND btrim(regexp_replace(COALESCE(cuerpo,''), '<[^>]*>', ' ', 'g')) = ''`)
      .then(r => { if (r.rowCount) console.log(`[send-engine] ${r.rowCount} borrador(es) vacío(s) retirados`); }).catch(x => console.warn('[send-engine] borradores-vacios:', x.message));
    // Reanudar contactos que esperaban un mensaje en el paso (paso_sin_mensaje) en cuanto el paso ya tiene texto.
    try {
      const { rows: pm } = await pool.query(`SELECT cs.id, cs.paso, cs.sequence_id FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id
         WHERE cs.estado='pausado' AND cs.paused_reason='paso_sin_mensaje' AND s.estado='activa' LIMIT 1000`);
      const cache = {};
      for (const z of pm) {
        const sts = cache[z.sequence_id] || (cache[z.sequence_id] = (await pool.query(`SELECT id, plantilla, variants FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [z.sequence_id])).rows);
        if (stepHasCopy(sts[(z.paso || 1) - 1])) await pool.query(`UPDATE lm_contact_sequences SET estado='activo', paused_reason='', next_action_at=NOW() WHERE id=$1`, [z.id]);
      }
    } catch (x) { console.warn('[send-engine] reanudar-sin-mensaje:', x.message); }
    // Reanudar contactos pausados por falta de traducción en cuanto el mensaje de su idioma existe (o la secuencia deja de exigirlo).
    try {
      const { rows: pz } = await pool.query(`SELECT cs.id, cs.paso, cs.sequence_id, k.idioma, s.idioma_faltante
          FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id JOIN lm_contacts k ON k.id=cs.contact_id
         WHERE cs.estado='pausado' AND cs.paused_reason='sin_traduccion' AND s.estado='activa' LIMIT 500`);
      for (const z of pz) {
        const { rows: sts } = await pool.query(`SELECT id, variants, variant_mode, variant_field, plantilla FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [z.sequence_id]);
        if (!idiomaGap(sts[(z.paso || 1) - 1], z)) await pool.query(`UPDATE lm_contact_sequences SET estado='activo', paused_reason='', next_action_at=NOW() WHERE id=$1`, [z.id]);
      }
    } catch (x) { console.warn('[send-engine] reanudar-traduccion:', x.message); }
    await pool.query(`UPDATE activities a SET estado='hecha' FROM sequences s
        WHERE a.estado='pendiente' AND a.tipo='tarea' AND s.user_id=a.user_id AND s.estado<>'activa'
          AND left(a.nota, length(s.nombre) + 2) = '[' || s.nombre || ']'`).catch(x => console.warn('[send-engine] barrido-tareas:', x.message));
    // Autocompletar: una secuencia ACTIVA con contactos, ninguno activo ni pausado y sin empresas pendientes en cola pasó por todo → 'completada'.
    await pool.query(`UPDATE sequences s SET estado='completada', updated_at=NOW()
        WHERE s.estado='activa'
          AND EXISTS (SELECT 1 FROM lm_contact_sequences x WHERE x.sequence_id=s.id)
          AND NOT EXISTS (SELECT 1 FROM lm_contact_sequences x WHERE x.sequence_id=s.id AND x.estado IN ('activo','pausado'))
          AND NOT EXISTS (SELECT 1 FROM lm_company_sequences q WHERE q.sequence_id=s.id AND q.estado='pendiente')`)
      .then(r => { if (r.rowCount) console.log(`[send-engine] ${r.rowCount} secuencia(s) pasaron a Completada`); })
      .catch(x => console.warn('[send-engine] autocompletar:', x.message));
    await pool.query(`UPDATE activities a SET estado='hecha' WHERE a.estado='pendiente' AND a.tipo='tarea' AND a.nota LIKE 'Rebote:%'
        AND NOT EXISTS (SELECT 1 FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id
                         WHERE cs.contact_id=a.contact_id AND s.estado='activa' AND cs.estado IN ('activo','pausado'))`).catch(x => console.warn('[send-engine] barrido-rebotes:', x.message));
  }
  // Red de seguridad (autocuración): un contacto en el paso 1 cuya fecha de arranque (start_date) ya llegó NO puede tener next_action_at en el futuro
  // (solo "Repartir/re-anclar" la mueve, y ese camino cambia también start_date). Si pasa, algo la aplazó por error: se restaura a su fecha real
  // y se avisa en el log, para que un borrador aprobado nunca se quede esperando indefinidamente.
  // quien hoy está de fiesta no se «restaura» (se aplazó a propósito)
  const enFiesta = (await calendario.enFiestaHoy(pool).catch(() => [])).map(r => r.id);
  await pool.query(`UPDATE lm_contact_sequences cs SET next_action_at = cs.start_date::timestamptz
      FROM sequences s
     WHERE s.id = cs.sequence_id AND s.estado='activa' AND s.send_mode='preaprobado' AND NOT (cs.id = ANY($1::int[]))
       AND cs.estado='activo' AND cs.paso = 1 AND cs.start_date IS NOT NULL AND cs.start_date <= CURRENT_DATE
       AND cs.next_action_at > NOW() + interval '5 minutes'
       -- solo en día de cadencia permitido (si hoy no se envía, el motor mueve la fecha al próximo día permitido a propósito)
       AND substr(COALESCE(NULLIF(s.send_days,''),'1111100'), EXTRACT(ISODOW FROM (NOW() AT TIME ZONE 'UTC'))::int, 1) = '1'
       AND EXISTS (SELECT 1 FROM lm_messages m WHERE m.contact_id=cs.contact_id AND m.sequence_id=cs.sequence_id AND m.estado IN ('awaiting','approved'))`, [enFiesta])
    .then(r => { if (r.rowCount) console.warn(`[send-engine] autocuración: ${r.rowCount} contacto(s) del paso 1 tenían la fecha aplazada por error — restaurados a su start_date`); })
    .catch(e => console.warn('[send-engine] autocuracion:', e.message));
  // Alinea la fecha de envío de los borradores pendientes con la fecha REAL de su contacto (puede haber cambiado al editar la
  // fecha de inicio, la cadencia o el goteo después de redactarlos; sin esto salían un día antes de lo previsto).
  await pool.query(`UPDATE lm_messages m SET scheduled_at = cs.next_action_at
      FROM lm_contact_sequences cs
     WHERE m.estado IN ('awaiting','approved') AND cs.contact_id = m.contact_id AND cs.sequence_id = m.sequence_id
       AND cs.estado = 'activo' AND cs.next_action_at IS NOT NULL AND m.scheduled_at IS DISTINCT FROM cs.next_action_at`).catch(e => console.warn('[send-engine] sync-borradores:', e.message));
  const seen = [0], t0 = Date.now();
  for (let i = 0; i < 200 && Date.now() - t0 < 45000; i++) {
    const before = seen.length;
    await _draftPreapprovedBatch(pool, seen);
    if (seen.length === before) break;
  }
}

// ── Auto-activación ─────────────────────────────────────────────────────────
// Una secuencia en borrador (draft) NO tiene tareas ni envíos hasta que tú la actives. Se activa solo de dos maneras:
//  1. Manualmente (botón/estado «Activa»).
//  2. Por fecha: si le pones una fecha de inicio, ese día pasa a activa sola.
// Enrolar o mover contactos a una secuencia en borrador YA NO la activa (antes se activaba al tener contactos en curso, y aparecían todas las
// tareas de golpe aunque no la hubieras lanzado). 'pausada' no se reactiva sola: pausar es una decisión deliberada.
// Al activarse, se propaga a la campaña padre: no tiene sentido que la secuencia corra y la campaña siga en borrador.
async function _autoActivate(pool) {
  const { rows: porFecha } = await pool.query(`
    UPDATE sequences SET estado='activa', updated_at=NOW()
     WHERE estado = 'draft'
       AND starts_on IS NOT NULL AND starts_on <= CURRENT_DATE
       AND NOT EXISTS (SELECT 1 FROM outbound_clients oc WHERE oc.id = sequences.outbound_client_id AND oc.estado IN ('pausado','cerrado'))   -- cliente pausado/cerrado: no arranca solo
       AND NOT EXISTS (SELECT 1 FROM campaigns cp WHERE cp.id = sequences.campaign_id AND cp.estado IN ('pausada','cerrada','archivada'))   -- campaña pausada/cerrada/archivada: no arranca sola
     RETURNING id, nombre, campaign_id`);
  for (const s of porFecha) console.log(`[send-engine] auto-activada: "${s.nombre}" (llegó su fecha de inicio)`);

  const campIds = [...new Set([...porFecha].map(r => r.campaign_id).filter(Boolean))];
  if (campIds.length) {
    const { rows: cs } = await pool.query(
      `UPDATE campaigns SET estado='activa', updated_at=NOW()
        WHERE id = ANY($1::int[]) AND estado='draft'
      RETURNING id, nombre`, [campIds]);
    for (const c of cs) console.log(`[send-engine] campaña "${c.nombre}" pasó a activa (una de sus secuencias arrancó)`);
  }
}

let _runningSince = 0;
// Pausados por «sin email» que YA tienen uno (ficha, columnas, importación, extensión, Claude…): se reanudan solos en secuencias
// activas y se cierra su aviso. Quien ya respondió o salió no vuelve; un email personal que ya rebotó no cuenta.
async function _reanudarConEmail(pool) {
  const { rows } = await pool.query(
    `UPDATE lm_contact_sequences cs SET estado='activo', paused_reason='', next_action_at=COALESCE(cs.next_action_at, NOW())
       FROM lm_contacts k, sequences s
      WHERE k.id = cs.contact_id AND s.id = cs.sequence_id AND s.estado = 'activa' AND cs.estado = 'pausado' AND cs.paused_reason = 'sin_email'
        AND ${require('./campaignConfig').reanudaSola('cs')}
        AND (COALESCE(k.email,'') <> '' OR (BTRIM(COALESCE(k.email_personal,'')) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
             AND NOT EXISTS (SELECT 1 FROM lm_messages b WHERE b.user_id = cs.user_id AND b.contact_id = k.id AND b.estado = 'bounced' AND lower(b.to_email) = lower(BTRIM(k.email_personal)))))
        AND COALESCE(k.disposition,'') NOT IN ('respondio','interesado','mas_adelante','reunion','derivado','no_es_persona','no_interesado','no_califica','no_contactar')
      RETURNING cs.user_id, cs.contact_id, s.nombre AS seq_nombre`);
  for (const r of rows) {
    await pool.query(`UPDATE activities SET estado='hecha' WHERE user_id=$1 AND contact_id=$2 AND estado='pendiente' AND tipo='tarea' AND nota = $3`,
      [r.user_id, r.contact_id, `[${r.seq_nombre}] Contacto sin email — agregar email para reanudar`]);
  }
  if (rows.length) console.log(`[send-engine] ${rows.length} contacto(s) reanudados: ya tienen email`);
  return rows.length;
}

// Pausados porque al mensaje o a la acción les faltaba OTRO dato (una variable, el LinkedIn, un dato marcado «por corregir»):
// en cuanto el dato está, siguen solos (ajuste de la campaña, encendido por defecto). Solo los que llevan la marca pausa_dato.
const _FUERA = ['respondio', 'interesado', 'mas_adelante', 'reunion', 'derivado', 'no_es_persona', 'no_interesado', 'no_califica', 'no_contactar'];
async function _datoCompleto(pool, enr) {
  const li = () => require('./linkedinExt').slugDe(enr.linkedin);
  if (enr.paused_reason === 'linkedin_sin_url') return !!li();
  if (enr.paused_reason === 'dato_falta_linkedin') return !!li() && String(enr.linkedin).trim() !== enr.pausa_dato;
  if (enr.paused_reason === 'dato_falta_email') { const v = String(enr.email || enr.email_personal || '').trim().toLowerCase(); return !!v && v !== enr.pausa_dato; }
  const { rows: steps } = await pool.query(
    `SELECT id, dia, canal, plantilla, asunto, variants, variant_mode, variant_field FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC`, [enr.sequence_id]);
  const step = steps[(enr.paso || 1) - 1];
  if (!step || step.canal !== 'email') return false;
  await _destino(pool, enr);
  if (!enr.email) return false;
  await attachCustom(pool, enr);
  const p = _problemaMensaje(step, enr);
  return !p.faltan.length && !p.mal && !p.vacio;
}
async function _reanudarConDatos(pool) {
  const { rows } = await pool.query(
    `SELECT cs.id AS enr_id, cs.user_id, cs.contact_id, cs.sequence_id, cs.paso, cs.next_action_at, cs.paused_reason, cs.pausa_dato,
            k.nombre, k.apellido, k.email, k.email_personal, k.cargo, k.empresa_nombre, k.ciudad, k.pais, k.linkedin,
            k.seniority, k.departamento, k.buyer_role, k.region, k.contact_priority, k.company_id, k.idioma, k.idiomas,
            k.email_status, k.disposition, k.li_aceptado_at, co.nombre AS company_nombre, s.nombre AS seq_nombre, s.timezone AS seq_timezone
       FROM lm_contact_sequences cs
       JOIN sequences s ON s.id = cs.sequence_id AND s.estado = 'activa'
       JOIN lm_contacts k ON k.id = cs.contact_id
       LEFT JOIN lm_companies co ON co.id = k.company_id
      WHERE cs.estado = 'pausado' AND cs.pausa_dato IS NOT NULL
        AND cs.paused_reason IN ('variables_vacias','linkedin_sin_url','dato_falta_email','dato_falta_linkedin')
        AND NOT (COALESCE(k.disposition,'') = ANY($1::text[]))
        AND ${require('./campaignConfig').reanudaSola('cs')}
      ORDER BY cs.pausa_revisada ASC NULLS FIRST, cs.id LIMIT 100`, [_FUERA]);
  let n = 0;
  for (const enr of rows) {
    try {
      await pool.query('UPDATE lm_contact_sequences SET pausa_revisada=NOW() WHERE id=$1', [enr.enr_id]);
      const motivo = enr.paused_reason;
      if (!(await _datoCompleto(pool, enr))) continue;
      const r = await pool.query(
        `UPDATE lm_contact_sequences SET estado='activo', paused_reason='', pausa_dato=NULL, pausa_revisada=NULL, next_action_at=COALESCE(next_action_at, NOW())
          WHERE id=$1 AND estado='pausado' AND paused_reason=$2`, [enr.enr_id, motivo]);
      if (!r.rowCount) continue;
      n++;
      if (motivo.startsWith('dato_')) await pool.query("UPDATE lm_contacts SET data_issue='' WHERE id=$1 AND user_id=$2 AND data_issue=$3", [enr.contact_id, enr.user_id, motivo.slice(5)]);
      if (motivo === 'variables_vacias') await pool.query(
        `UPDATE activities SET estado='hecha' WHERE user_id=$1 AND contact_id=$2 AND estado='pendiente' AND tipo='tarea'
            AND nota LIKE 'Mensaje sin enviar:%' AND position($3 in nota) > 0`, [enr.user_id, enr.contact_id, '«' + enr.seq_nombre + '»']);
      await pool.query(`INSERT INTO activities (user_id, contact_id, tipo, nota, fecha, estado) VALUES ($1,$2,'nota',$3,NOW(),'hecha')`,
        [enr.user_id, enr.contact_id, '[' + enr.seq_nombre + '] Dato completado: la secuencia se reanudó sola']);
    } catch (e) { console.warn('[send-engine] reanudar-con-datos', enr.enr_id, e.message); }
  }
  if (n) console.log(`[send-engine] ${n} contacto(s) reanudados: ya tienen el dato que faltaba`);
  return n;
}

// Festivos: cada 15 min se recolocan las tandas sin empezar (quien descansa espera y entran los de otras zonas) y en cada pasada
// se aplaza lo que hoy le tocaba a alguien cuya empresa está de fiesta.
let _replanAt = 0;
async function _festivos(pool) {
  if (Date.now() - _replanAt > 15 * 60 * 1000) {
    _replanAt = Date.now();
    const { rows } = await pool.query("SELECT id FROM sequences WHERE estado='activa' AND festivos <> 'no'");
    for (const s of rows) {
      const n = await calendario.replanInicios(pool, s.id);
      if (n) console.log(`[send-engine] festivos: ${n} fecha(s) de arranque recolocadas en la secuencia ${s.id}`);
    }
  }
  const n = await calendario.aplazarFestivos(pool, await calendario.enFiestaHoy(pool));
  if (n) console.log(`[send-engine] festivos: ${n} contacto(s) pasan a su siguiente día de trabajo`);
}

async function tick(pool, apiBase, gmailCallback) {
  // Watchdog anti-cuelgue: si un tick anterior quedó colgado (query al pooler que
  // nunca resuelve), _running quedaba en true PARA SIEMPRE y el motor moría en
  // silencio. A los 5 min se considera muerto y se retoma.
  if (_running && Date.now() - _runningSince < 5 * 60 * 1000) return;
  if (_running) console.warn('[send-engine] tick anterior colgado >5min — watchdog lo libera');
  _running = true; _runningSince = Date.now();
  _lastTickAt = Date.now();
  try {
    await _autoActivate(pool).catch(e => console.warn('[send-engine] auto-activar:', e.message));
    await _reanudarConEmail(pool).catch(e => console.warn('[send-engine] reanudar-con-email:', e.message));
    await _reanudarConDatos(pool).catch(e => console.warn('[send-engine] reanudar-con-datos:', e.message));
    await _festivos(pool).catch(e => console.warn('[send-engine] festivos:', e.message));
    await _liberarPasosManuales(pool).catch(e => console.warn('[send-engine] liberar-manuales:', e.message));
    await horaContacto.acomodar(pool).catch(e => console.warn('[send-engine] hora-contacto:', e.message));
    await _draftPreapproved(pool).catch(e => console.warn('[send-engine] draft-preaprobado:', e.message));
    await _flushScheduled(pool, apiBase).catch(e => console.warn('[send-engine] scheduled:', e.message));
    await _flushApproved(pool, apiBase).catch(e => console.warn('[send-engine] approved:', e.message));
    const { rows: configs } = await pool.query(`SELECT * FROM lm_send_settings WHERE enabled = TRUE`);
    for (const cfg of configs) {
      try {
        const served = [0];
        for (let i = 0; i < 100; i++) {
          cfg._lastSeq = null;
          await _tickWorkspace(pool, cfg, apiBase, gmailCallback, served);
          if (!cfg._lastSeq) break;
          served.push(cfg._lastSeq);
        }
      }
      catch (e) { console.warn(`[send-engine] workspace ${cfg.user_id}:`, e.message); }
    }
  } catch (e) {
    console.warn('[send-engine] tick:', e.message);
  } finally { _running = false; }
  // Latido cada ~10 min: sin esto, un motor que deja de tiquear en silencio (sin
  // crashear, sin activaciones/envíos que loguear) no dejaba rastro hasta que
  // alguien notaba secuencias atascadas — como el caso de "inmail 12-14 sep"
  // (2026-09-12): 164 contactos enrolados y activos, secuencia nunca pasó a
  // 'activa' hasta reiniciar PM2. Con este latido, un hueco >10min en los logs
  // es evidencia directa de que el motor se quedó colgado, no hay que adivinar.
  if (Date.now() - _lastHeartbeatAt > 10 * 60 * 1000) {
    _lastHeartbeatAt = Date.now();
    console.log(`[send-engine] latido — motor activo (${new Date().toISOString()})`);
  }
}

function startSendEngine(pool, { apiBase, gmailCallback }) {
  if (_timer) return;
  _timer = setInterval(() => tick(pool, apiBase, gmailCallback), 60 * 1000);
  _timer.unref?.();
  console.log('[send-engine] started (tick 60s)');
}

// Redacta YA el borrador de un contacto (sin esperar al barrido de 1 min): se usa al corregirle el email para que aparezca enseguida en "Por aprobar".
async function draftNowForContact(pool, contactId) { await _draftPreapprovedBatch(pool, [], contactId); }
module.exports = { _liberarPasosManuales,  sinEmailPrevio, reanudarConDatos: _reanudarConDatos, reanudarConEmail: _reanudarConEmail, _pickMailbox, draftGaps, estimateSendTimes, responsiveSig, pickSignature, emptyVars, draftNowForContact, blankBody, stepHasCopy, idiomaGap, attachCustom, startSendEngine, tick, renderTemplate, buildHtml, SENDABLE_STATUS, pickVariant, stepVariants, advancePastStep, aunNoToca, condMatch: _condMatch, nextEffIdx: _nextEffIdx, isWindowed: _isWindowed, maybeActivateNextInRotation: _maybeActivateNextInRotation, lastTickAt: () => _lastTickAt, programarPaso, fechaDelPaso: _fechaDelPaso };

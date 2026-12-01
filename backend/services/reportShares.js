'use strict';
// Informes compartidos (estilo lemlist): «Compartir» una pestaña de Informes con un enlace público, o publicarla en el portal del cliente.
//  · Acceso: «Restringido» (solo el equipo de Nova y, si se publicó en el portal, las cuentas de ese cliente) o «Cualquiera con el enlace».
//  · «Bloquear el acceso a los filtros»: quien abre el enlace ve exactamente los filtros guardados y no puede cambiarlos.
//  · «Ocultar widgets con prospectos»: no sale ningún dato por prospecto (el servidor lo quita; no solo se esconde en pantalla).
//  · Portal: si el informe se publica para un cliente, TODOS los datos se fuerzan a ese cliente (nunca se mezclan otros).
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const reports = require('./reportsRoutes');
const WM = require('./reportWidgets');   // generado desde app.js: widgets por pestaña y fuentes de datos de cada widget
const U = require('./logoUtil');

const TOKEN_RE = /^rpd_[A-Za-z0-9_-]{20,40}$/;
const SRC = ['dash', ...reports.TABS];
const SYS_NAMES = Object.fromEntries(Object.entries(WM.sys).map(([k, d]) => [k, d.nombre]));
const SYS_ORDER = Object.keys(WM.sys);
const PRESETS = ['hoy', 'semana', '7', '30', '90', 'mes', 'anio', 'mespas', 'aniopas'];
const iso = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const csv = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => String(s).trim()).filter(Boolean).slice(0, 50);

// Rango de fechas a partir de un preset relativo (para que el enlace siga mostrando «Últimos 90 días» de verdad, no fechas congeladas)
function rango(f, tz) {
  const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const now = new Date(), t = ymd(now), [Y, M, D] = t.split('-').map(Number), U = (y, m, d) => new Date(Date.UTC(y, m, d, 12));
  const back = n => ymd(new Date(now.getTime() - n * 864e5)), dow = (U(Y, M - 1, D).getUTCDay() + 6) % 7;
  switch (f.preset) {
    case 'hoy': return [t, t];
    case 'semana': return [ymd(new Date(U(Y, M - 1, D).getTime() - dow * 864e5)), t];
    case '7': return [back(6), t]; case '30': return [back(29), t]; case '90': return [back(89), t];
    case 'mes': return [ymd(U(Y, M - 1, 1)), t]; case 'anio': return [ymd(U(Y, 0, 1)), t];
    case 'mespas': return [ymd(U(Y, M - 2, 1)), ymd(U(Y, M - 1, 0))];
    case 'aniopas': return [ymd(U(Y - 1, 0, 1)), ymd(U(Y - 1, 11, 31))];
    default: return [iso(f.from) ? f.from : back(29), iso(f.to) ? f.to : t];
  }
}
const limpiarFiltros = f => {
  f = f || {};
  return { preset: PRESETS.includes(f.preset) ? f.preset : (iso(f.from) || iso(f.to) ? 'custom' : '90'), from: iso(f.from) ? f.from : '', to: iso(f.to) ? f.to : '',
    camp: parseInt(f.camp) || 0, cli: parseInt(f.cli) || 0, tags: csv(f.tags), reps: csv(f.reps), roles: csv(f.roles).filter(r => ['admin', 'member'].includes(r)), disp: String(f.disp || '').slice(0, 40) };
};

function mount(app, { pool, requireAuth, dashHandler, tzOfUser }) {
  const BASE = process.env.APP_BASE_URL || 'https://app.novacentrax.com';
  pool.query(`CREATE TABLE IF NOT EXISTS report_shares (
    id SERIAL PRIMARY KEY, token TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL, created_by INTEGER, tab TEXT NOT NULL,
    acceso TEXT NOT NULL DEFAULT 'restringido', bloquear_filtros BOOLEAN NOT NULL DEFAULT TRUE, ocultar_prospectos BOOLEAN NOT NULL DEFAULT TRUE,
    filtros JSONB NOT NULL DEFAULT '{}'::jsonb, portal_client_id INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, tab))`)
    .then(() => pool.query(`ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS tabs JSONB NOT NULL DEFAULT '["overview","campaigns","activity","team","calls"]'::jsonb`))   // pestañas que se ven con el enlace (por defecto, todas)
    .catch(e => console.error('[report-shares] schema', e.message));
  pool.query(`CREATE INDEX IF NOT EXISTS report_shares_portal_idx ON report_shares (portal_client_id)`).catch(() => {});

  const nuevoToken = () => 'rpd_' + crypto.randomBytes(18).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const urlDe = t => `${BASE}/informe/${t}`;
  const salida = s => s && ({ id: s.id, token: s.token, url: urlDe(s.token), tab: s.tab, acceso: s.acceso, bloquear_filtros: s.bloquear_filtros, ocultar_prospectos: s.ocultar_prospectos, filtros: s.filtros, portal_client_id: s.portal_client_id, tabs: Array.isArray(s.tabs) ? s.tabs : SYS_ORDER, updated_at: s.updated_at });

  // ¿La pestaña existe? (sistema o vista personalizada del equipo) → nombre y widgets
  async function pestana(uid, tab, me) {
    if (SYS_NAMES[tab]) return { nombre: SYS_NAMES[tab], sys: true, widgets: null };
    const m = /^v(\d+)$/.exec(tab || ''); if (!m) return null;
    const { rows: [v] } = await pool.query(`SELECT id, nombre, widgets, visibilidad, created_by FROM report_views WHERE id=$1 AND user_id=$2`, [+m[1], uid]);
    if (!v || (me != null && v.visibilidad === 'yo' && v.created_by !== me)) return null;
    return { nombre: v.nombre, sys: false, widgets: Array.isArray(v.widgets) ? v.widgets : [] };
  }


  // Pestañas que se ven con el enlace: las marcadas por el dueño (por defecto todas) + siempre la compartida; si esa es una vista personalizada, también va
  async function tabsVisibles(sh) {
    const marc = new Set(Array.isArray(sh.tabs) ? sh.tabs : SYS_ORDER); marc.add(sh.tab);
    const out = [];
    for (const k of SYS_ORDER) if (marc.has(k)) out.push({ key: k, nombre: SYS_NAMES[k], sys: true, widgets: WM.sys[k].widgets });
    if (!SYS_NAMES[sh.tab]) { const p = await pestana(sh.user_id, sh.tab, null); if (p) out.push({ key: sh.tab, nombre: p.nombre, sys: false, widgets: (p.widgets || []).filter(w => WM.srcs[w]) }); }
    return out;
  }
  // Mismo criterio que la pantalla: de cada widget solo se pide su primera fuente, salvo que ya se pida otra de las suyas
  const necesita = widgets => { const need = new Set(); widgets.forEach(id => { const w = WM.srcs[id]; if (w && !w.some(x => need.has(x))) need.add(w[0]); }); return need; };
  async function srcsPermitidas(sh) { const all = new Set(); (await tabsVisibles(sh)).forEach(t => necesita(t.widgets).forEach(x => all.add(x))); return all; }
  // Marca del encabezado: la del CLIENTE al que está atado el informe (nombre + si tiene logo). Sin cliente, se muestra la de Nova.
  async function marcaDe(cid) {
    if (!cid) return null;
    const { rows: [c] } = await pool.query(`SELECT id, nombre FROM outbound_clients WHERE id=$1`, [cid]); if (!c) return null;
    let logo = false, v = 0;
    try { const { rows: [b] } = await pool.query(`SELECT * FROM client_branding WHERE outbound_client_id=$1`, [cid]); if (b) { logo = !!(await U.pickLogoFor(b, 'light')); v = b.updated_at ? new Date(b.updated_at).getTime() : 0; } } catch (_) {}
    return { nombre: c.nombre, logo, v };
  }

  // ── Dueño: ver / crear / cambiar / dejar de compartir ──
  app.get('/api/lm/report-shares', requireAuth, async (req, res) => {
    try {
      const { rows: [s] } = await pool.query(`SELECT * FROM report_shares WHERE user_id=$1 AND tab=$2`, [req.workspaceOwnerId, String(req.query.tab || '')]);
      res.json({ share: salida(s) || null });
    } catch (e) { res.status(500).json({ error: 'No se pudo cargar el enlace' }); }
  });
  app.put('/api/lm/report-shares', requireAuth, async (req, res) => {
    try {
      const uid = req.workspaceOwnerId, me = (req.user && req.user.id) || null, b = req.body || {}, tab = String(b.tab || '');
      const p = await pestana(uid, tab, me); if (!p) return res.status(404).json({ error: 'Esa pestaña del informe no existe' });
      const { rows: [cur] } = await pool.query(`SELECT * FROM report_shares WHERE user_id=$1 AND tab=$2`, [uid, tab]);
      const acceso = b.acceso === 'enlace' ? 'enlace' : b.acceso === 'restringido' ? 'restringido' : (cur ? cur.acceso : 'restringido');
      const bloq = b.bloquear_filtros === undefined ? (cur ? cur.bloquear_filtros : true) : !!b.bloquear_filtros;
      const ocu = b.ocultar_prospectos === undefined ? (cur ? cur.ocultar_prospectos : true) : !!b.ocultar_prospectos;
      const filtros = limpiarFiltros(b.filtros !== undefined ? b.filtros : (cur ? cur.filtros : {}));
      let pc = cur ? cur.portal_client_id : null;
      if (b.portal_client_id !== undefined) {
        pc = parseInt(b.portal_client_id) || null;
        if (pc) { const { rows: [c] } = await pool.query(`SELECT id FROM outbound_clients WHERE id=$1 AND user_id=$2`, [pc, uid]); if (!c) return res.status(400).json({ error: 'Ese cliente no existe' }); }
      }
      if (pc) filtros.cli = pc;   // publicado para un cliente: el informe queda atado a ese cliente
      const tabs = b.tabs !== undefined ? SYS_ORDER.filter(t => Array.isArray(b.tabs) && b.tabs.includes(t)) : (cur && Array.isArray(cur.tabs) ? cur.tabs : SYS_ORDER);
      const { rows: [s] } = cur
        ? await pool.query(`UPDATE report_shares SET acceso=$3, bloquear_filtros=$4, ocultar_prospectos=$5, filtros=$6::jsonb, portal_client_id=$7, tabs=$8::jsonb, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *`, [cur.id, uid, acceso, bloq, ocu, JSON.stringify(filtros), pc, JSON.stringify(tabs)])
        : await pool.query(`INSERT INTO report_shares (token, user_id, created_by, tab, acceso, bloquear_filtros, ocultar_prospectos, filtros, portal_client_id, tabs) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb) RETURNING *`, [nuevoToken(), uid, me, tab, acceso, bloq, ocu, JSON.stringify(filtros), pc, JSON.stringify(tabs)]);
      res.json({ share: salida(s) });
    } catch (e) { console.error('[report-shares] put', e.message); res.status(500).json({ error: 'No se pudo guardar' }); }
  });
  // Genera un enlace nuevo: el anterior deja de funcionar (por si se compartió donde no debía)
  app.post('/api/lm/report-shares/:id/regenerar', requireAuth, async (req, res) => {
    try {
      const { rows: [s] } = await pool.query(`UPDATE report_shares SET token=$3, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *`, [req.params.id, req.workspaceOwnerId, nuevoToken()]);
      if (!s) return res.status(404).json({ error: 'No encontrado' }); res.json({ share: salida(s) });
    } catch (e) { res.status(500).json({ error: 'No se pudo regenerar el enlace' }); }
  });
  app.delete('/api/lm/report-shares/:id', requireAuth, async (req, res) => {
    try {
      const { rowCount } = await pool.query(`DELETE FROM report_shares WHERE id=$1 AND user_id=$2`, [req.params.id, req.workspaceOwnerId]);
      if (!rowCount) return res.status(404).json({ error: 'No encontrado' }); res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: 'No se pudo dejar de compartir' }); }
  });

  // ── Acceso de quien abre el enlace ──
  async function portalDe(req) {
    const aid = req.session && req.session.portal && req.session.portal.aid; if (!aid) return null;
    const { rows: [a] } = await pool.query(`SELECT id, user_id, outbound_client_id, sections FROM client_accounts WHERE id=$1 AND activo`, [aid]);
    return a || null;
  }
  const secInformes = a => !(a && a.sections && a.sections.informes === false);
  async function conAcceso(req, res) {
    const token = String(req.params.token || '');
    if (!TOKEN_RE.test(token)) { res.status(404).json({ error: 'Este informe no existe o ya no está compartido.' }); return null; }
    const { rows: [s] } = await pool.query(`SELECT * FROM report_shares WHERE token=$1`, [token]);
    if (!s) { res.status(404).json({ error: 'Este informe no existe o ya no está compartido.' }); return null; }
    if (s.acceso === 'enlace') return { s, via: 'enlace' };
    if (req.isAuthenticated && req.isAuthenticated() && (req.user.workspace_id || req.user.id) === s.user_id) return { s, via: 'equipo' };
    const a = await portalDe(req);
    if (a && s.portal_client_id && a.user_id === s.user_id && a.outbound_client_id === s.portal_client_id && secInformes(a)) return { s, via: 'portal' };
    res.status(a || (req.isAuthenticated && req.isAuthenticated()) ? 403 : 401).json({ error: 'Este informe es restringido. Inicia sesión con una cuenta que tenga acceso.', restringido: true });
    return null;
  }

  // Filtros efectivos: los guardados; si el dueño dejó los filtros abiertos, quien mira puede cambiarlos
  function filtrosEfectivos(s, q) {
    const f = { ...limpiarFiltros(s.filtros) };
    if (!s.bloquear_filtros && q) {
      if (PRESETS.includes(q.preset)) { f.preset = q.preset; f.from = ''; f.to = ''; }
      else if (iso(q.from) && iso(q.to)) { f.preset = 'custom'; f.from = q.from; f.to = q.to; }
      if (q.campaign !== undefined) f.camp = parseInt(q.campaign) || 0;
      if (q.tags !== undefined) f.tags = csv(q.tags);
      if (q.reps !== undefined) f.reps = csv(q.reps);
      if (q.roles !== undefined) f.roles = csv(q.roles).filter(r => ['admin', 'member'].includes(r));
    }
    if (s.portal_client_id) f.cli = s.portal_client_id;   // candado del portal
    return f;
  }
  const consulta = (f, tz, q) => {
    const [from, to] = rango(f, tz), o = { from, to };
    if (f.camp) o.campaign = String(f.camp); if (f.cli) o.client = String(f.cli);
    if (f.tags.length) o.tags = f.tags.join(','); if (f.reps.length) o.reps = f.reps.join(','); if (f.roles.length) o.roles = f.roles.join(',');
    if (f.disp) o.disp = f.disp;
    if (q && q.workdays === '1') o.workdays = '1';                                     // interruptores de un widget, no son filtros
    if (q && ['email', 'linkedin', 'whatsapp'].includes(q.canal)) o.canal = q.canal;
    return o;
  };
  const dash = (uid, query) => new Promise((resolve, reject) => {
    const fake = { workspaceOwnerId: uid, user: { id: uid }, query };
    const r = { status() { return { json: resolve }; }, json: resolve };
    Promise.resolve(dashHandler(fake, r)).catch(reject);
  });
  const tzDe = async uid => { try { const t = tzOfUser && await tzOfUser(uid); if (t && /^[A-Za-z_\/+\-0-9]+$/.test(t)) return t; } catch (_) {} return 'America/Lima'; };

  const limite = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Demasiadas solicitudes. Espera un momento.' } });

  // ── Público: definición del informe ──
  app.get('/api/public/informe/:token', limite, async (req, res) => {
    try {
      const ac = await conAcceso(req, res); if (!ac) return;
      const { s } = ac, p = await pestana(s.user_id, s.tab, null);
      if (!p) return res.status(404).json({ error: 'Este informe ya no existe.' });
      const tz = await tzDe(s.user_id), f = filtrosEfectivos(s, null), [from, to] = rango(f, tz), tabs = await tabsVisibles(s);
      const out = { nombre: p.nombre, tab: s.tab, sys: p.sys, widgets: p.widgets, tabs: tabs.map(t => ({ key: t.key, nombre: t.nombre, sys: t.sys, widgets: t.sys ? undefined : t.widgets })), marca: await marcaDe(f.cli), bloquear_filtros: s.bloquear_filtros, ocultar_prospectos: s.ocultar_prospectos, filtros: f, rango: { from, to }, via: ac.via, portal: !!s.portal_client_id };
      if (!s.bloquear_filtros) {
        const cw = [`c.user_id=$1`, `c.estado<>'archivada'`], pr = [s.user_id];
        if (s.portal_client_id) { pr.push(s.portal_client_id); cw.push(`c.outbound_client_id=$2`); }
        const { rows: cp } = await pool.query(`SELECT c.id, c.nombre, c.tags FROM campaigns c WHERE ${cw.join(' AND ')} ORDER BY c.nombre`, pr);
        out.opciones = { campanas: cp.map(c => ({ id: c.id, nombre: c.nombre })), tags: [...new Set(cp.flatMap(c => c.tags || []))].sort() };
      }
      res.set('Cache-Control', 'no-store').json(out);
    } catch (e) { console.error('[report-shares] meta', e.message); res.status(500).json({ error: 'No se pudo cargar el informe' }); }
  });
  // ── Público: datos de una fuente (lo que piden los widgets) ──
  app.get('/api/public/informe/:token/data/:src', limite, async (req, res) => {
    try {
      const src = String(req.params.src || ''); if (!SRC.includes(src)) return res.status(404).json({ error: 'Fuente no válida' });
      const ac = await conAcceso(req, res); if (!ac) return;
      const { s } = ac;
      if (!(await srcsPermitidas(s)).has(src)) return res.status(403).json({ error: 'Esa parte del informe no está compartida.' });   // p. ej. «Equipo» desmarcado
      const tz = await tzDe(s.user_id), f = filtrosEfectivos(s, req.query), q = consulta(f, tz, req.query);
      let d;
      if (src === 'dash') { const full = await dash(s.user_id, q); d = { funnel: (full && full.funnel) || null }; }   // del dashboard solo sale el funnel (el resto trae nombres de prospectos)
      else {
        d = await reports.computeReport(s.user_id, src, q, tz);
        if (src === 'activity' && d.capacity && d.capacity.email) delete d.capacity.email.ids;
        if (src === 'calls' && s.ocultar_prospectos) { d.telefonia = []; d.manuales = []; }
      }
      res.set('Cache-Control', 'no-store').json(d);
    } catch (e) { console.error('[report-shares] data', req.params.src, e.message); res.status(500).json({ error: 'No se pudo cargar este informe' }); }
  });

  // ── Público: logo del cliente (encabezado del visor). No lleva datos: basta con conocer el enlace ──
  app.get('/api/public/informe/:token/logo', limite, async (req, res) => {
    try {
      const token = String(req.params.token || ''); if (!TOKEN_RE.test(token)) return res.status(404).end();
      const { rows: [sh] } = await pool.query(`SELECT portal_client_id, filtros FROM report_shares WHERE token=$1`, [token]); if (!sh) return res.status(404).end();
      const cid = sh.portal_client_id || parseInt((sh.filtros || {}).cli) || 0; if (!cid) return res.status(404).end();
      const { rows: [b] } = await pool.query(`SELECT * FROM client_branding WHERE outbound_client_id=$1`, [cid]); if (!b) return res.status(404).end();
      const pick = await U.pickLogoFor(b, 'light'); if (!pick) return res.status(404).end();
      res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', 'public, max-age=300'); res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.send(await U.logoForWhite(pick.file, pick.tone, b.header_bg));
    } catch (e) { res.status(404).end(); }
  });

  // ── Portal: lista de informes publicados para el cliente de la cuenta ──
  app.get('/api/portal/informes', async (req, res) => {
    try {
      const a = await portalDe(req); if (!a) return res.status(401).json({ error: 'Inicia sesión' });
      if (!secInformes(a)) return res.json({ informes: [] });
      const { rows } = await pool.query(`SELECT s.token, s.tab, s.updated_at, v.nombre AS vista FROM report_shares s LEFT JOIN report_views v ON ('v' || v.id) = s.tab AND v.user_id = s.user_id WHERE s.user_id=$1 AND s.portal_client_id=$2 ORDER BY s.updated_at DESC`, [a.user_id, a.outbound_client_id]);
      res.json({ informes: rows.map(r => ({ token: r.token, nombre: SYS_NAMES[r.tab] || r.vista || r.tab, tab: r.tab, actualizado: r.updated_at })) });
    } catch (e) { res.status(500).json({ error: 'No se pudieron cargar los informes' }); }
  });
}
module.exports = { mount, _t: { rango, limpiarFiltros } };

'use strict';
// Módulo Contenido · cola de publicación por horarios (como «Post schedule» de Taplio, pero por cliente y para todas las redes).
//  · Cada cliente (o la cuenta personal, client_id 0) tiene sus horarios: hora + días de la semana en que vale.
//  · «Añadir a la cola» pone la pieza en el siguiente horario libre; «Rellenar huecos» junta lo programado en los primeros
//    horarios libres sin cambiar el orden; «Mezclar» reparte al azar lo programado entre los mismos horarios que ya ocupaba.
//  · Las horas son de la zona del programador (TZ_DEFAULT, Lima): la misma con la que se publica.
const TZ = process.env.TZ_DEFAULT || 'America/Lima';
const DEF = [{ h: '12:00', dias: '1111111' }, { h: '16:00', dias: '1111111' }];   // los de Taplio por defecto
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

async function init(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS content_slots (
    user_id INTEGER NOT NULL, client_id INTEGER NOT NULL DEFAULT 0, horarios JSONB NOT NULL DEFAULT '[]', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, client_id))`);
}

// «Ahora» en la zona del programador: fecha AAAA-MM-DD, hora HH:MM y día de la semana (0 = lunes).
function ahora(at) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at || new Date()).map(x => [x.type, x.value]));
  return { f: `${p.year}-${p.month}-${p.day}`, h: `${p.hour}:${p.minute}` };
}
const masDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = f => (new Date(f + 'T12:00:00Z').getUTCDay() + 6) % 7;
function limpiar(hs) {
  const out = [], vistos = new Set();
  for (const x of Array.isArray(hs) ? hs : []) {
    const h = S(x && x.h, 5), d = S(x && x.dias, 7);
    if (!HHMM.test(h) || vistos.has(h)) continue;
    vistos.add(h); out.push({ h, dias: /^[01]{7}$/.test(d) ? d : '1111111' });
  }
  return out.sort((a, b) => a.h.localeCompare(b.h)).slice(0, 24);
}
async function horarios(pool, uid, cid) {
  const { rows: [r] } = await pool.query('SELECT horarios FROM content_slots WHERE user_id=$1 AND client_id=$2', [uid, cid || 0]);
  return r ? limpiar(r.horarios) : DEF.map(x => ({ ...x }));
}
// Lo que ya ocupa un horario: piezas del mismo cliente programadas (o ya publicadas) a esa fecha y hora.
async function ocupados(pool, uid, cid, desde, excluir) {
  const { rows } = await pool.query(`SELECT id, fecha_plan::text f, COALESCE(NULLIF(hora_plan,''),'09:00') h FROM content_pieces
     WHERE user_id=$1 AND COALESCE(client_id,0)=$2 AND fecha_plan >= $3::date AND estado IN ('programado','publicado') AND id <> ALL($4::int[])`, [uid, cid || 0, desde, excluir || []]);
  return new Set(rows.map(r => r.f.slice(0, 10) + ' ' + r.h.slice(0, 5)));
}
// Los próximos horarios libres (máx. n), a partir de ahora.
async function libres(pool, uid, cid, n, excluir) {
  const hs = await horarios(pool, uid, cid);
  if (!hs.length) return [];
  const now = ahora(), occ = await ocupados(pool, uid, cid, now.f, excluir), out = [];
  for (let i = 0; i < 400 && out.length < n; i++) {
    const f = masDias(now.f, i), dw = diaSemana(f);
    for (const x of hs) {
      if (x.dias[dw] !== '1' || (i === 0 && x.h <= now.h) || occ.has(f + ' ' + x.h)) continue;
      out.push({ f, h: x.h }); if (out.length >= n) break;
    }
  }
  return out;
}
// Piezas programadas a futuro de un cliente, en el orden en que saldrían.
async function programadas(pool, uid, cid) {
  const now = ahora();
  const { rows } = await pool.query(`SELECT id, fecha_plan::text f, COALESCE(NULLIF(hora_plan,''),'09:00') h FROM content_pieces
     WHERE user_id=$1 AND COALESCE(client_id,0)=$2 AND estado='programado' AND fecha_plan IS NOT NULL AND fecha_plan >= $3::date ORDER BY fecha_plan, h, id`, [uid, cid || 0, now.f]);
  return rows.map(r => ({ id: r.id, f: r.f.slice(0, 10), h: r.h.slice(0, 5) })).filter(r => r.f > now.f || r.h > now.h);
}
// ¿Alguna red de la pieza se publica sola para este cliente? Entonces se activa la publicación automática.
async function autoPara(pool, uid, p) {
  const { rows } = await pool.query("SELECT DISTINCT red FROM social_connections WHERE user_id=$1 AND estado='ok' AND (client_id=$2 OR client_id IS NULL)", [uid, p.client_id]).catch(() => ({ rows: [] }));
  return (p.redes || []).some(r => rows.some(c => c.red === r));
}
async function fijar(pool, uid, id, f, h) {
  const { rows: [p] } = await pool.query('SELECT * FROM content_pieces WHERE id=$1 AND user_id=$2', [id, uid]);
  if (!p) return null;
  const auto = await autoPara(pool, uid, p);
  const { rows: [r] } = await pool.query(`UPDATE content_pieces SET fecha_plan=$3::date, hora_plan=$4, estado='programado', auto_publicar=$5, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *`, [id, uid, f, h, auto]);
  return r;
}
// Cuándo le fue mejor a la propia cuenta, con sus resultados anotados o leídos: media de interacciones por franja y por día.
async function rendimiento(pool, uid, cid) {
  const { rows } = await pool.query(`SELECT fecha_plan::text f, COALESCE(NULLIF(hora_plan,''),'09:00') h, resultados FROM content_pieces
     WHERE user_id=$1 AND COALESCE(client_id,0)=$2 AND estado='publicado' AND fecha_plan IS NOT NULL`, [uid, cid || 0]);
  const inter = r => ['likes', 'comentarios', 'guardados', 'compartidos'].reduce((s, k) => s + (Number((r || {})[k]) || 0), 0);
  const con = rows.filter(r => r.resultados && (inter(r.resultados) || Number(r.resultados.alcance)));
  const porHora = {}, porDia = {};
  for (const r of con) {
    const fr = Math.floor(Number(r.h.slice(0, 2)) / 3) * 3, d = diaSemana(r.f.slice(0, 10)), v = inter(r.resultados), a = Number(r.resultados.alcance) || 0;
    for (const [m, k] of [[porHora, fr], [porDia, d]]) { const o = m[k] = m[k] || { n: 0, inter: 0, alcance: 0 }; o.n++; o.inter += v; o.alcance += a; }
  }
  const tabla = m => Object.entries(m).map(([k, o]) => ({ k: Number(k), n: o.n, inter: o.n ? o.inter / o.n : 0, alcance: o.n ? o.alcance / o.n : 0 })).sort((a, b) => a.k - b.k);
  return { posts: con.length, total: rows.length, porHora: tabla(porHora), porDia: tabla(porDia) };
}

function mount(app, { pool, requireAuth }) {
  init(pool).catch(e => console.error('[cola] init', e.message));
  const A = requireAuth, uidOf = req => req.workspaceOwnerId || req.user.id;
  const wrap = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error('[cola]', e.message); res.status(500).json({ error: 'No se pudo completar. Inténtalo otra vez.' }); } };
  const cidOf = v => Math.max(0, parseInt(v) || 0);
  async function clienteOk(req, cid) {
    if (!cid) return true;
    const { rows } = await pool.query('SELECT 1 FROM clients WHERE id=$1 AND user_id=$2', [cid, uidOf(req)]);
    return rows.length > 0;
  }

  app.get('/api/content/slots', A, wrap(async (req, res) => {
    const u = uidOf(req), cid = cidOf(req.query.client_id);
    res.json({ client_id: cid, tz: TZ, horarios: await horarios(pool, u, cid), libres: await libres(pool, u, cid, Math.min(20, parseInt(req.query.n) || 6)), rendimiento: await rendimiento(pool, u, cid) });
  }));
  app.put('/api/content/slots', A, wrap(async (req, res) => {
    const u = uidOf(req), b = req.body || {}, cid = cidOf(b.client_id);
    if (!(await clienteOk(req, cid))) return res.status(400).json({ error: 'Cliente no válido' });
    const hs = limpiar(b.horarios);
    await pool.query(`INSERT INTO content_slots (user_id, client_id, horarios) VALUES ($1,$2,$3::jsonb) ON CONFLICT (user_id, client_id) DO UPDATE SET horarios=$3::jsonb, updated_at=NOW()`, [u, cid, JSON.stringify(hs)]);
    res.json({ client_id: cid, tz: TZ, horarios: hs, libres: await libres(pool, u, cid, 6) });
  }));
  // Pone la pieza en el siguiente horario libre de su cliente.
  app.post('/api/content/pieces/:id/queue', A, wrap(async (req, res) => {
    const u = uidOf(req), id = parseInt(req.params.id);
    const { rows: [p] } = await pool.query('SELECT id, client_id, estado FROM content_pieces WHERE id=$1 AND user_id=$2', [id, u]);
    if (!p) return res.status(404).json({ error: 'Pieza no encontrada' });
    if (p.estado === 'publicado') return res.status(400).json({ error: 'Esta pieza ya se publicó.' });
    const [x] = await libres(pool, u, p.client_id, 1, [id]);
    if (!x) return res.status(400).json({ error: 'No hay horarios libres: añade horarios en Calendario → Acciones → Editar horarios.' });
    res.json(await fijar(pool, u, id, x.f, x.h));
  }));
  // Rellenar huecos: lo programado pasa, en el mismo orden, a los primeros horarios libres.
  app.post('/api/content/queue/fill', A, wrap(async (req, res) => {
    const u = uidOf(req), cid = cidOf((req.body || {}).client_id);
    const ps = await programadas(pool, u, cid);
    if (!ps.length) return res.json({ cambiadas: 0, piezas: [] });
    const huecos = await libres(pool, u, cid, ps.length, ps.map(p => p.id));
    const out = [];
    for (let i = 0; i < ps.length && i < huecos.length; i++) {
      if (ps[i].f === huecos[i].f && ps[i].h === huecos[i].h) continue;
      out.push(await fijar(pool, u, ps[i].id, huecos[i].f, huecos[i].h));
    }
    res.json({ cambiadas: out.length, piezas: out.filter(Boolean) });
  }));
  // Mezclar: cada pieza programada toma, al azar, uno de los horarios que ya ocupaban entre todas.
  app.post('/api/content/queue/shuffle', A, wrap(async (req, res) => {
    const u = uidOf(req), cid = cidOf((req.body || {}).client_id);
    const ps = await programadas(pool, u, cid);
    if (ps.length < 2) return res.json({ cambiadas: 0, piezas: [] });
    const lugares = ps.map(p => ({ f: p.f, h: p.h }));
    for (let i = lugares.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lugares[i], lugares[j]] = [lugares[j], lugares[i]]; }
    const out = [];
    for (let i = 0; i < ps.length; i++) if (ps[i].f !== lugares[i].f || ps[i].h !== lugares[i].h) out.push(await fijar(pool, u, ps[i].id, lugares[i].f, lugares[i].h));
    res.json({ cambiadas: out.length, piezas: out.filter(Boolean) });
  }));
}

module.exports = { mount, libres, horarios, ahora, _t: { limpiar, masDias, diaSemana } };

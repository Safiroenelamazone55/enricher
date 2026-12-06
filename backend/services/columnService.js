'use strict';
// Columnas de la lista de prospectos: título propio, cómo se rellena cada una y las operaciones del menú del título
// (renombrar la variable, duplicar, eliminar). Incluye la revisión del dominio (DKIM · DMARC · SPF · MX): son registros
// públicos de DNS, así que se rellenan sin IA y sin créditos.
const { Resolver } = require('dns').promises;

const CHECKS = { dkim: 'DKIM', dmarc: 'DMARC', spf: 'SPF', mx: 'Correo (MX)' };
const LIBRES = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|aol|protonmail|proton|gmx|msn)\./i;
const SELECTORES = ['google', 'selector1', 'selector2', 'default', 'mail', 'dkim', 'k1', 'k2', 'k3', 's1', 's2', 'zoho', 'zmail', 'mandrill', 'mxvault', 'smtp', 'pm', 'mailjet', 'sig1', 'fm1', 'protonmail', 'hs1', 'hs2', 'em', 'mg', 'krs', 'cm', 'sendinblue', 'brevo1', 'brevo2', '20230601', '20221208', '20210112', '20161025'];

const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const int = v => parseInt(v, 10) || 0;
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const token = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const host = u => { const s = String(u || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[\/?#\s:]/)[0].replace(/\.$/, ''); return /^[a-z0-9._-]+\.[a-z]{2,}$/.test(s) ? s : ''; };
// El dominio que se revisa es el de la empresa (el mismo que sale en el mensaje); si no hay, el del email profesional.
function dominioDe(d) {
  const e = String(d.email || '').split('@')[1] || '';
  return host(d.dominio) || host(d.website) || (e && !LIBRES.test(e) ? host(e) : '');
}

function resolver() { const r = new Resolver({ timeout: 3000, tries: 2 }); try { r.setServers(['1.1.1.1', '8.8.8.8']); } catch (_) {} return r; }
// «No existe ese registro» (ENODATA / ENOTFOUND) es una respuesta; un corte o un fallo del DNS NO lo es y nunca debe contar como «falta».
async function ask(fn) {
  try { return { ok: true, r: await fn() }; }
  catch (e) { if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') return { ok: true, r: [], nx: e.code === 'ENOTFOUND' }; return { ok: false, r: [], code: e.code || e.message }; }
}
const txtDe = async (R, n) => { const x = await ask(() => R.resolveTxt(n)); return { ...x, r: x.r.map(p => p.join('')) }; };
function padre(d) {
  const p = d.split('.'); if (p.length < 3) return '';
  const doble = /^(com|co|org|net|edu|gob|gov)$/.test(p[p.length - 2]) && p[p.length - 1].length === 2;
  const n = doble ? 3 : 2; return p.length > n ? p.slice(-n).join('.') : '';
}
const NO_SE = (dom, detalle) => ({ estado: 'error', dominio: dom, detalle: detalle || 'No se pudo consultar el DNS. Inténtalo otra vez.' });

async function revisar(dom, check, R) {
  R = R || resolver();
  if (!dom) return { estado: 'sin_dominio', dominio: '', detalle: 'Este prospecto no tiene dominio de empresa.' };
  const mx = await ask(() => R.resolveMx(dom));
  if (!mx.ok) return NO_SE(dom);
  if (mx.nx) return { estado: 'sin_dominio', dominio: dom, detalle: 'El dominio ' + dom + ' no existe.' };
  const hosts = mx.r.map(m => String(m.exchange || '').toLowerCase());
  const prov = hosts.some(h => /protection\.outlook\.com$/.test(h)) ? 'microsoft' : hosts.some(h => /(\.google\.com|googlemail\.com)$/.test(h)) ? 'google' : '';
  const de = (estado, detalle) => ({ estado, dominio: dom, detalle });
  if (check === 'mx') return hosts.length ? de('ok', 'Recibe correo en ' + hosts[0]) : de('falta', 'Sin registros MX: no recibe correo.');
  if (check === 'spf') {
    const t = await txtDe(R, dom); if (!t.ok) return NO_SE(dom);
    const spf = t.r.filter(x => /^v=spf1\b/i.test(x));
    if (!spf.length) return de('falta', 'No hay ningún registro SPF en ' + dom);
    return de('ok', spf.length > 1 ? 'Tiene ' + spf.length + ' registros SPF (debería haber uno).' : spf[0].slice(0, 200));
  }
  if (check === 'dmarc') {
    for (const d of [dom, padre(dom)].filter(Boolean)) {
      const t = await txtDe(R, '_dmarc.' + d); if (!t.ok) return NO_SE(dom);
      const x = t.r.find(v => /^v=DMARC1/i.test(v)); if (x) return de('ok', x.slice(0, 200));
    }
    return de('falta', 'No hay registro DMARC en _dmarc.' + dom);
  }
  // DKIM: no se puede listar; solo se pregunta por nombres de firma (selectores) conocidos.
  const prueba = await Promise.all(SELECTORES.map(async s => {
    const n = s + '._domainkey.' + dom, t = await txtDe(R, n);
    if (t.r.some(x => /v=DKIM1|(^|;)\s*p=[A-Za-z0-9+/]/i.test(x))) return { s, hay: true, ok: true };
    const c = await ask(() => R.resolveCname(n));
    return { s, hay: c.r.length > 0, ok: t.ok && c.ok };
  }));
  const hallado = prueba.find(x => x.hay);
  if (hallado) return de('ok', 'Firma encontrada (selector «' + hallado.s + '»).');
  const clave = prueba.filter(x => (prov === 'microsoft' ? /^selector[12]$/ : /^google$/).test(x.s));
  if (prov === 'microsoft') return clave.every(x => x.ok) ? de('falta', 'Usa Microsoft 365 y no publica selector1 ni selector2: DKIM sin activar.') : NO_SE(dom);
  if (prov === 'google') return clave.every(x => x.ok) ? de('probable', 'Usa Google Workspace y no publica la firma «google». Muy probable que falte, pero podría usar otro nombre.') : NO_SE(dom);
  return de('dudoso', 'No aparece con los nombres habituales. Desde fuera no se puede asegurar que falte.');
}

const normSource = b => {
  b = b || {};
  if (b.tipo !== 'dns') return {};
  const check = CHECKS[b.check] ? b.check : 'dmarc';
  return { tipo: 'dns', check, texto: S(b.texto, 60) || 'Falta', dkim_probable: !!b.dkim_probable, auto: !!b.auto, secuencias: [...new Set((Array.isArray(b.secuencias) ? b.secuencias : []).map(int).filter(Boolean))].slice(0, 200) };
};

// Cambia {{viejo}} y «{% if viejo %}» por el nombre nuevo en un texto.
function renombrarEnTexto(t, viejo, nuevo) {
  const v = slug(viejo), tk = token(nuevo);
  return String(t || '')
    .replace(/\{\{(\s*)([^{}|]+?)(\s*(?:\|[^{}]*)?)\}\}/g, (m, a, n, resto) => slug(n) === v ? '{{' + a + tk + resto + '}}' : m)
    .replace(/(\{%-?\s*(?:if|elsif|elseif|unless)\s+)([A-Za-z0-9_À-ÿ]+)/g, (m, a, n) => slug(n) === v ? a + tk : m);
}

function mount(app, { pool, requireAuth, customKeys, refreshDrafts }) {
  const listo = (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS lm_column_meta (user_id INTEGER NOT NULL, col_key TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', source JSONB NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, col_key))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS lm_column_checks (user_id INTEGER NOT NULL, contact_id INTEGER NOT NULL, col_key TEXT NOT NULL, estado TEXT NOT NULL, detalle TEXT NOT NULL DEFAULT '', dominio TEXT NOT NULL DEFAULT '', escrito TEXT NOT NULL DEFAULT '', checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, contact_id, col_key))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS lm_column_backups (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, col_key TEXT NOT NULL, datos JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  })().catch(e => console.error('[columnas] init', e.message));

  const err = (msg, status) => Object.assign(new Error(msg), { status: status || 400 });
  const w = fn => async (req, res) => {
    try { await listo; res.json(await fn(req, req.workspaceOwnerId)); }
    catch (e) { if (!e.status) console.error('[columnas]', e.message); res.status(e.status || 500).json({ error: e.status ? e.message : 'No se pudo completar. Inténtalo otra vez.' }); }
  };

  async function campoDe(uid, nombre) {
    const { rows: [cf] } = await pool.query("SELECT field_key FROM lm_custom_field_labels WHERE user_id=$1 AND entity='contact' AND LOWER(TRIM(label))=LOWER(TRIM($2))", [uid, nombre]);
    return cf && customKeys.includes(cf.field_key) ? cf.field_key : '';
  }
  async function campoLibre(uid) {
    const { rows } = await pool.query("SELECT field_key FROM lm_custom_field_labels WHERE user_id=$1 AND entity='contact' AND label<>''", [uid]);
    const usados = new Set(rows.map(r => r.field_key));
    for (const k of customKeys) {
      if (usados.has(k)) continue;
      const { rows: [r] } = await pool.query(`SELECT 1 FROM lm_contacts WHERE user_id=$1 AND ${k}<>'' LIMIT 1`, [uid]);
      if (!r) return k;
    }
    return '';
  }
  const nombreDe = key => { if (!/^v:./.test(key)) throw err('Esta acción solo vale para tus columnas de contacto.'); return key.slice(2); };

  async function getMeta(uid, key) { const { rows: [r] } = await pool.query('SELECT label, source FROM lm_column_meta WHERE user_id=$1 AND col_key=$2', [uid, key]); return r || { label: '', source: {} }; }
  async function putMeta(uid, key, label, source) {
    if (!label && !(source && source.tipo)) { await pool.query('DELETE FROM lm_column_meta WHERE user_id=$1 AND col_key=$2', [uid, key]); return; }
    await pool.query(`INSERT INTO lm_column_meta (user_id, col_key, label, source) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (user_id, col_key) DO UPDATE SET label=$3, source=$4::jsonb, updated_at=NOW()`, [uid, key, label || '', JSON.stringify(source || {})]);
  }

  async function datos(uid, ids) {
    const { rows } = await pool.query(`SELECT k.*, co.dominio AS co_dominio, co.website AS co_website FROM lm_contacts k LEFT JOIN lm_companies co ON co.id=k.company_id WHERE k.user_id=$1 AND k.id = ANY($2::int[])`, [uid, ids]);
    return rows.map(r => ({ r, dom: dominioDe({ dominio: r.co_dominio, website: r.co_website, email: r.email }) }));
  }

  // Revisa los dominios de unos contactos y escribe el resultado en la columna. Lo que alguien escribió a mano no se pisa.
  async function correr(uid, key, ids) {
    const nombre = nombreDe(key), meta = await getMeta(uid, key), src = meta.source || {};
    if (src.tipo !== 'dns') throw err('Primero guarda la columna como «Revisar el dominio».');
    const filas = await datos(uid, ids), campo = await campoDe(uid, nombre), R = resolver(), porDom = new Map();
    const res = { hechos: 0, falta: 0, ok: 0, probable: 0, dudoso: 0, error: 0, sin_dominio: 0, manual: 0, cambiados: 0 };
    const doms = [...new Set(filas.map(f => f.dom).filter(Boolean))];
    for (let i = 0; i < doms.length; i += 8) await Promise.all(doms.slice(i, i + 8).map(async d => porDom.set(d, await revisar(d, src.check, R))));
    const { rows: prev } = await pool.query('SELECT contact_id, escrito, dominio FROM lm_column_checks WHERE user_id=$1 AND col_key=$2 AND contact_id = ANY($3::int[])', [uid, key, ids]);
    const antes = new Map(prev.map(p => [p.contact_id, p])), cambiados = [];
    for (const f of filas) {
      const x = f.dom ? porDom.get(f.dom) : await revisar('', src.check, R);
      const p0 = antes.get(f.r.id), actual = String((campo ? f.r[campo] : (f.r.raw || {})[nombre]) || '').trim(), mio = (p0 && p0.escrito) || '';
      // Si el dominio cambió, lo que escribimos era del anterior: se quita aunque la revisión nueva no llegue a un resultado.
      const otroDominio = !!p0 && p0.dominio !== f.dom;
      let escrito = mio;
      res.hechos++; res[x.estado]++;
      if (otroDominio || (x.estado !== 'error' && x.estado !== 'sin_dominio')) {
        const quiere = x.estado === 'falta' || (x.estado === 'probable' && src.dkim_probable) ? src.texto : '';
        if (actual && actual !== mio) { res.manual++; escrito = ''; }
        else {
          escrito = quiere;
          if (quiere !== actual) {
            if (campo) await pool.query(`UPDATE lm_contacts SET ${campo}=$1, raw = COALESCE(raw,'{}'::jsonb) - $4::text, updated_at=NOW() WHERE id=$2 AND user_id=$3`, [quiere, f.r.id, uid, nombre]);
            else await pool.query("UPDATE lm_contacts SET raw = COALESCE(raw,'{}'::jsonb) || jsonb_build_object($1::text, $2::text), updated_at=NOW() WHERE id=$3 AND user_id=$4", [nombre, quiere, f.r.id, uid]);
            cambiados.push(f.r.id); res.cambiados++;
          }
        }
      }
      await pool.query(`INSERT INTO lm_column_checks (user_id, contact_id, col_key, estado, detalle, dominio, escrito) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (user_id, contact_id, col_key) DO UPDATE SET estado=$4, detalle=$5, dominio=$6, escrito=$7, checked_at=NOW()`, [uid, f.r.id, key, x.estado, S(x.detalle, 300), x.dominio, escrito]);
    }
    if (cambiados.length && refreshDrafts) await refreshDrafts(uid, cambiados);
    return res;
  }
  // Prospectos ya revisados cuyo dominio ya no es el de la revisión (se corrigió la empresa o el email): se revisan otra vez,
  // para que el mensaje nunca acuse al dominio nuevo con el resultado del viejo. ids = null → todos los del usuario.
  async function alDia(uid, ids) {
    const { rows } = await pool.query(`SELECT c.contact_id, c.col_key, c.dominio FROM lm_column_checks c
        JOIN lm_column_meta m ON m.user_id=c.user_id AND m.col_key=c.col_key AND m.source->>'tipo'='dns'
       WHERE c.user_id=$1 AND ($2::int[] IS NULL OR c.contact_id = ANY($2::int[]))`, [uid, ids]);
    if (!rows.length) return 0;
    const ahora = new Map((await datos(uid, [...new Set(rows.map(r => r.contact_id))])).map(f => [f.r.id, f.dom]));
    const porCol = new Map();
    for (const r of rows) if (ahora.has(r.contact_id) && ahora.get(r.contact_id) !== r.dominio) porCol.set(r.col_key, [...(porCol.get(r.col_key) || []), r.contact_id]);
    let n = 0;
    for (const [key, lista] of porCol) for (let i = 0; i < lista.length; i += 40) n += (await correr(uid, key, lista.slice(i, i + 40))).hechos;
    return n;
  }
  _alDia = async (uid, ids) => { await listo; return alDia(uid, ids); };

  // Contactos de una secuencia que faltan por revisar (o todos).
  async function pendientes(uid, key, seq, todas) {
    const { rows } = await pool.query(`SELECT DISTINCT cs.contact_id AS id FROM lm_contact_sequences cs WHERE cs.user_id=$1 AND cs.sequence_id=$2
      ${todas ? 'AND $3::text IS NOT NULL' : "AND NOT EXISTS (SELECT 1 FROM lm_column_checks c WHERE c.user_id=cs.user_id AND c.contact_id=cs.contact_id AND c.col_key=$3 AND c.estado<>'error')"} ORDER BY 1`, [uid, seq, key]);
    return rows.map(r => r.id);
  }

  app.get('/api/lm/columns', requireAuth, w(async (req, uid) => {
    const { rows: m } = await pool.query('SELECT col_key, label, source FROM lm_column_meta WHERE user_id=$1', [uid]);
    const meta = {}; m.forEach(r => { meta[r.col_key] = { label: r.label, source: r.source }; });
    const checks = {}, seq = int(req.query.sequence_id);
    if (seq) {
      const { rows } = await pool.query(`SELECT c.col_key, c.contact_id, c.estado, c.detalle, c.dominio FROM lm_column_checks c WHERE c.user_id=$1 AND EXISTS (SELECT 1 FROM lm_contact_sequences cs WHERE cs.user_id=$1 AND cs.sequence_id=$2 AND cs.contact_id=c.contact_id)`, [uid, seq]);
      rows.forEach(r => { (checks[r.col_key] = checks[r.col_key] || {})[r.contact_id] = { e: r.estado, d: r.detalle, dom: r.dominio }; });
    }
    return { meta, checks };
  }));
  app.put('/api/lm/columns/meta', requireAuth, w(async (req, uid) => {
    const b = req.body || {}, key = S(b.col_key, 120); if (!key) throw err('Falta la columna.');
    const m = await getMeta(uid, key);
    const label = b.label === undefined ? m.label : S(b.label, 60);
    const source = b.source === undefined ? m.source : normSource(b.source);
    if (source.tipo === 'dns') nombreDe(key);
    await putMeta(uid, key, label, source);
    if (b.source !== undefined && (m.source || {}).check !== source.check) await pool.query('DELETE FROM lm_column_checks WHERE user_id=$1 AND col_key=$2', [uid, key]);
    return { ok: true, label, source };
  }));
  app.post('/api/lm/columns/dns/preview', requireAuth, w(async (req, uid) => {
    const b = req.body || {}; if (!CHECKS[b.check]) throw err('Elige qué revisar.');
    const filas = await datos(uid, (Array.isArray(b.ids) ? b.ids : []).map(int).filter(Boolean).slice(0, 5)), R = resolver(), out = [];
    for (const f of filas) out.push({ contact_id: f.r.id, quien: [f.r.nombre, f.r.apellido].filter(Boolean).join(' ') || f.r.email, ...(await revisar(f.dom, b.check, R)) });
    return { resultados: out };
  }));
  app.post('/api/lm/columns/dns/pending', requireAuth, w(async (req, uid) => {
    const b = req.body || {}; return { ids: await pendientes(uid, S(b.col_key, 120), int(b.sequence_id), !!b.todas) };
  }));
  app.post('/api/lm/columns/dns/run', requireAuth, w(async (req, uid) => {
    const b = req.body || {}, ids = (Array.isArray(b.ids) ? b.ids : []).map(int).filter(Boolean);
    if (ids.length > 40) throw err('Máximo 40 prospectos por tanda.');
    return correr(uid, S(b.col_key, 120), ids);
  }));

  // Cambiar el nombre de la variable de una columna, y si se pide, también en los mensajes.
  app.post('/api/lm/columns/rename', requireAuth, w(async (req, uid) => {
    const b = req.body || {}, key = S(b.col_key, 120), viejo = nombreDe(key), nuevo = S(b.nuevo, 60);
    if (!token(nuevo)) throw err('Escribe el nombre nuevo.');
    if (nuevo === viejo) return { ok: true, col_key: key, mensajes: 0 };
    const campo = await campoDe(uid, viejo), choca = await campoDe(uid, nuevo);
    if (choca && choca !== campo) throw err('Ya tienes una columna llamada «' + nuevo + '».');
    const { rows: [r] } = await pool.query("SELECT 1 FROM lm_contacts WHERE user_id=$1 AND jsonb_exists(raw, $2) AND $2<>$3 LIMIT 1", [uid, nuevo, viejo]);
    if (r) throw err('Ya hay datos guardados con el nombre «' + nuevo + '».');
    if (campo) await pool.query("UPDATE lm_custom_field_labels SET label=$1 WHERE user_id=$2 AND entity='contact' AND field_key=$3", [nuevo, uid, campo]);
    await pool.query("UPDATE lm_contacts SET raw = (raw - $2::text) || jsonb_build_object($3::text, raw->$2), updated_at=NOW() WHERE user_id=$1 AND jsonb_exists(raw, $2)", [uid, viejo, nuevo]);
    let mensajes = 0;
    if (b.actualizar_mensajes && slug(viejo) !== slug(nuevo)) {
      const { rows: pasos } = await pool.query('SELECT id, asunto, plantilla, variants FROM sequence_steps WHERE user_id=$1', [uid]);
      for (const p of pasos) {
        const asunto = renombrarEnTexto(p.asunto, viejo, nuevo), plantilla = renombrarEnTexto(p.plantilla, viejo, nuevo);
        const vs = Array.isArray(p.variants) ? p.variants.map(v => { const o = { ...v }; ['asunto', 'cuerpo', 'plantilla'].forEach(c => { if (typeof o[c] === 'string') o[c] = renombrarEnTexto(o[c], viejo, nuevo); }); return o; }) : p.variants;
        if (asunto === (p.asunto || '') && plantilla === (p.plantilla || '') && JSON.stringify(vs) === JSON.stringify(p.variants)) continue;
        await pool.query('UPDATE sequence_steps SET asunto=$1, plantilla=$2, variants=$3::jsonb WHERE id=$4 AND user_id=$5', [asunto, plantilla, vs == null ? null : JSON.stringify(vs), p.id, uid]); mensajes++;
      }
    }
    const nk = 'v:' + nuevo;
    await pool.query('UPDATE lm_column_meta SET col_key=$1 WHERE user_id=$2 AND col_key=$3', [nk, uid, key]);
    await pool.query('UPDATE lm_column_checks SET col_key=$1 WHERE user_id=$2 AND col_key=$3', [nk, uid, key]);
    return { ok: true, col_key: nk, mensajes };
  }));

  async function valores(uid, nombre) {
    const campo = await campoDe(uid, nombre);
    const expr = campo ? `COALESCE(NULLIF(${campo},''), raw->>$2, '')` : "COALESCE(raw->>$2,'')";
    const { rows } = await pool.query(`SELECT id, ${expr} AS v FROM lm_contacts WHERE user_id=$1 AND ${expr} <> ''`, [uid, nombre]);
    return { campo, rows };
  }
  app.post('/api/lm/columns/duplicate', requireAuth, w(async (req, uid) => {
    const b = req.body || {}, key = S(b.col_key, 120), nombre = nombreDe(key), nuevo = S(b.nuevo, 60);
    if (!token(nuevo)) throw err('Escribe el nombre de la copia.');
    if (await campoDe(uid, nuevo)) throw err('Ya tienes una columna llamada «' + nuevo + '».');
    const { rows } = await valores(uid, nombre), libre = await campoLibre(uid);
    if (libre) {
      await pool.query(`INSERT INTO lm_custom_field_labels (user_id, entity, field_key, label) VALUES ($1,'contact',$2,$3) ON CONFLICT (user_id, entity, field_key) DO UPDATE SET label=$3`, [uid, libre, nuevo]);
      for (const r of rows) await pool.query(`UPDATE lm_contacts SET ${libre}=$1 WHERE id=$2 AND user_id=$3`, [r.v, r.id, uid]);
    } else {
      if (!rows.length) throw err('No quedan campos libres y la columna está vacía: no hay nada que copiar.');
      for (const r of rows) await pool.query("UPDATE lm_contacts SET raw = COALESCE(raw,'{}'::jsonb) || jsonb_build_object($1::text, $2::text) WHERE id=$3 AND user_id=$4", [nuevo, r.v, r.id, uid]);
    }
    const m = await getMeta(uid, key); if ((m.source || {}).tipo) await putMeta(uid, 'v:' + nuevo, '', m.source);
    return { ok: true, col_key: 'v:' + nuevo, copiados: rows.length };
  }));
  // Eliminar la columna y sus datos. Antes se guarda una copia por si hubiera que recuperarlos.
  app.post('/api/lm/columns/delete', requireAuth, w(async (req, uid) => {
    const key = S((req.body || {}).col_key, 120), nombre = nombreDe(key), { campo, rows } = await valores(uid, nombre), m = await getMeta(uid, key);
    await pool.query('INSERT INTO lm_column_backups (user_id, col_key, datos) VALUES ($1,$2,$3::jsonb)', [uid, key, JSON.stringify({ campo, meta: m, valores: rows })]);
    if (campo) {
      await pool.query(`UPDATE lm_contacts SET ${campo}='', updated_at=NOW() WHERE user_id=$1 AND ${campo}<>''`, [uid]);
      await pool.query("UPDATE lm_custom_field_labels SET label='' WHERE user_id=$1 AND entity='contact' AND field_key=$2", [uid, campo]);
    }
    await pool.query("UPDATE lm_contacts SET raw = raw - $2::text, updated_at=NOW() WHERE user_id=$1 AND jsonb_exists(raw, $2)", [uid, nombre]);
    await pool.query('DELETE FROM lm_column_meta WHERE user_id=$1 AND col_key=$2', [uid, key]);
    await pool.query('DELETE FROM lm_column_checks WHERE user_id=$1 AND col_key=$2', [uid, key]);
    if (refreshDrafts && rows.length) await refreshDrafts(uid, rows.map(r => r.id));
    return { ok: true, borrados: rows.length };
  }));

  // Editar una columna de IA ya creada (nombre, instrucción, formato, web).
  app.patch('/api/lm/ai-columns/:id', requireAuth, w(async (req, uid) => {
    const b = req.body || {};
    const { rows: [c] } = await pool.query('SELECT * FROM ai_columns WHERE id=$1 AND user_id=$2', [int(req.params.id), uid]);
    if (!c) throw err('No encontré esa columna.');
    const prompt = b.prompt === undefined ? c.prompt : S(b.prompt, 2000);
    if (c.modo === 'ia' && !prompt) throw err('Escribe la instrucción de la columna.');
    const tipo = ['texto', 'si_no', 'fecha', 'numero', 'url'].includes(b.tipo) ? b.tipo : c.tipo;
    const params = { ...(c.params || {}) }; if (b.web !== undefined) { if (b.web) params._web = 1; else delete params._web; }
    await pool.query('UPDATE ai_columns SET prompt=$1, tipo=$2, params=$3::jsonb WHERE id=$4', [prompt, tipo, JSON.stringify(params), c.id]);
    return { ok: true };
  }));

  // Revisión automática: los prospectos nuevos de las secuencias donde se activó.
  let ocupado = false;
  const tick = async () => {
    if (ocupado) return; ocupado = true;
    try {
      await listo;
      const { rows: us } = await pool.query("SELECT DISTINCT user_id FROM lm_column_meta WHERE source->>'tipo'='dns'");
      for (const u of us) await alDia(u.user_id, null);
      const { rows } = await pool.query("SELECT user_id, col_key, source FROM lm_column_meta WHERE source->>'tipo'='dns' AND source->>'auto'='true'");
      for (const r of rows) for (const seq of (r.source.secuencias || [])) {
        const ids = (await pendientes(r.user_id, r.col_key, seq, false)).slice(0, 40);
        if (ids.length) await correr(r.user_id, r.col_key, ids);
      }
    } catch (e) { console.warn('[columnas] auto', e.message); }
    ocupado = false;
  };
  const t = setInterval(tick, 10 * 60e3); if (t.unref) t.unref();
}

// Disponible una vez montado: lo llama server.js cuando se edita un contacto o su empresa.
let _alDia = null;
const dominiosAlDia = (uid, ids) => (_alDia ? _alDia(uid, ids) : Promise.resolve(0));

module.exports = { mount, revisar, dominioDe, renombrarEnTexto, dominiosAlDia, CHECKS };

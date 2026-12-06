'use strict';
// Contenido · «Mi voz» (cómo escribes), biblioteca de inspiración (posts que funcionan) y patrones de gancho.
// Lo usan la pantalla de Nova (REST) y el servidor MCP, para que Claude escriba con tu voz y con lo que está funcionando ahora.
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const arr = (v, n, m) => (Array.isArray(v) ? v : []).map(x => S(x, m)).filter(Boolean).slice(0, n);

async function init(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS content_voice (user_id INTEGER PRIMARY KEY, data JSONB NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS content_inspiration (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, autor TEXT NOT NULL DEFAULT '', autor_titulo TEXT NOT NULL DEFAULT '', texto TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '', reacciones INTEGER NOT NULL DEFAULT 0, comentarios INTEGER NOT NULL DEFAULT 0, reposts INTEGER NOT NULL DEFAULT 0,
    temas JSONB NOT NULL DEFAULT '[]', idioma TEXT NOT NULL DEFAULT '', hook TEXT NOT NULL DEFAULT '', por_que TEXT NOT NULL DEFAULT '', fuente TEXT NOT NULL DEFAULT 'manual',
    fecha_post DATE, guardado BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS content_inspiration_uq ON content_inspiration (user_id, md5(texto))`);
  await pool.query(`CREATE INDEX IF NOT EXISTS content_inspiration_user_idx ON content_inspiration (user_id, reacciones DESC)`);
}

// ── Mi voz ──
const VOZ = ['nicho', 'audiencia', 'tono', 'evitar', 'idioma', 'llamado_a_la_accion', 'firma', 'objetivo'];
function vozFields(b) {
  b = b && typeof b === 'object' ? b : {};
  const d = {};
  for (const k of VOZ) d[k] = S(b[k], 1500);
  d.pilares = arr(b.pilares, 8, 80);
  d.ejemplos = arr(b.ejemplos, 6, 3000);   // tus mejores posts, para imitar el estilo
  d.temas = arr(b.temas, 12, 60);          // palabras clave de tu nicho para buscar inspiración
  // Perfil en 4 pasos (como «My Profile» de Taplio): sobre ti, tono, pilares con descripción y audiencias con su dolor.
  for (const k of ['cargo', 'empresa', 'industria', 'about', 'contexto', 'largo_frase', 'largo_post', 'emojis', 'estilo']) d[k] = S(b[k], k === 'contexto' ? 2000 : 800);
  const objs = (v, n, a, bb) => (Array.isArray(v) ? v : []).map(x => ({ [a]: S(x && x[a], 80), [bb]: S(x && x[bb], 250) })).filter(x => x[a]).slice(0, n);
  d.pilares_det = objs(b.pilares_det, 8, 'nombre', 'descripcion');
  d.audiencias_det = objs(b.audiencias_det, 8, 'rol', 'dolor');
  if (d.pilares_det.length) d.pilares = d.pilares_det.map(p => p.nombre);
  return d;
}
async function getVoz(pool, uid) { const { rows: [r] } = await pool.query('SELECT data FROM content_voice WHERE user_id=$1', [uid]); return vozFields(r && r.data); }
async function setVoz(pool, uid, patch) {
  const cur = await getVoz(pool, uid), nuevo = vozFields(Object.assign({}, cur, patch || {}));
  await pool.query(`INSERT INTO content_voice (user_id,data) VALUES ($1,$2::jsonb) ON CONFLICT (user_id) DO UPDATE SET data=$2::jsonb, updated_at=NOW()`, [uid, JSON.stringify(nuevo)]);
  return nuevo;
}
// Pasos completos de 4: nicho y audiencia, pilares, tono, ejemplos.
// Pasos completos de 4 (como Taplio): sobre ti, tono de voz, pilares y audiencia.
const vozPasos = v => [!!(v.nicho || v.cargo || v.about), !!(v.tono || v.estilo || v.largo_post), v.pilares.length > 0, !!(v.audiencia || (v.audiencias_det || []).length)];

// ── Inspiración ──
const hookDe = t => { const l = String(t || '').split('\n').map(x => x.trim()).filter(Boolean); return S(l.slice(0, 2).join(' '), 220); };
async function addInsp(pool, uid, b) {
  const texto = S(b.texto, 6000); if (texto.length < 20) throw new Error('El texto del post es muy corto');
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(S(b.fecha_post, 10)) ? S(b.fecha_post, 10) : null, n = v => Math.max(0, Math.min(100000000, parseInt(v) || 0));
  const { rows: [r] } = await pool.query(
    `INSERT INTO content_inspiration (user_id,autor,autor_titulo,texto,url,reacciones,comentarios,reposts,temas,idioma,hook,por_que,fuente,fecha_post)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14)
     ON CONFLICT (user_id, md5(texto)) DO UPDATE SET reacciones=GREATEST(content_inspiration.reacciones,EXCLUDED.reacciones), comentarios=GREATEST(content_inspiration.comentarios,EXCLUDED.comentarios),
       reposts=GREATEST(content_inspiration.reposts,EXCLUDED.reposts), por_que=CASE WHEN EXCLUDED.por_que<>'' THEN EXCLUDED.por_que ELSE content_inspiration.por_que END
     RETURNING *`,
    [uid, S(b.autor, 120), S(b.autor_titulo, 160), texto, S(b.url, 500), n(b.reacciones), n(b.comentarios), n(b.reposts), JSON.stringify(arr(b.temas, 8, 40)), S(b.idioma, 12), hookDe(texto), S(b.por_que, 1000), S(b.fuente, 20) || 'manual', fecha]);
  return r;
}
async function searchInsp(pool, uid, o) {
  o = o || {}; const w = ['user_id=$1'], v = [uid];
  if (o.query) { v.push('%' + S(o.query, 80).toLowerCase() + '%'); w.push(`(LOWER(texto) LIKE $${v.length} OR LOWER(autor) LIKE $${v.length} OR LOWER(temas::text) LIKE $${v.length})`); }
  if (o.tema) { v.push('%' + S(o.tema, 60).toLowerCase() + '%'); w.push(`LOWER(temas::text) LIKE $${v.length}`); }
  if (o.min_reacciones) { v.push(parseInt(o.min_reacciones) || 0); w.push(`reacciones >= $${v.length}`); }
  if (o.solo_guardados) w.push('guardado');
  const orden = o.orden === 'recientes' ? 'created_at DESC' : o.orden === 'comentarios' ? 'comentarios DESC, id DESC' : 'reacciones DESC, id DESC';
  v.push(Math.max(1, Math.min(50, parseInt(o.limit) || 15)));
  const { rows } = await pool.query(`SELECT * FROM content_inspiration WHERE ${w.join(' AND ')} ORDER BY ${orden} LIMIT $${v.length}`, v);
  return rows;
}

// ── Patrones de gancho (la primera línea decide si abren el «ver más»). Redactados para Nova; el ejemplo muestra cómo rellenarlos. ──
const HOOKS = [
  { id: 'contrario', nombre: 'Lo contrario a lo que todos dicen', plantilla: 'Todos dicen «{creencia común}». Hice lo contrario durante {tiempo}: {resultado}.', ejemplo_es: 'Todos dicen «manda más mensajes». Mandé la mitad durante 30 días: 8 reuniones.', ejemplo_en: 'Everyone says "send more messages." I sent half for 30 days: 8 meetings.', cuando: 'Cuando tienes un resultado que contradice la práctica habitual.' },
  { id: 'mito', nombre: 'Mito vs. realidad', plantilla: 'Mito: {creencia}. Realidad: {lo que pasa de verdad}.', ejemplo_es: 'Mito: más volumen = más respuestas. Realidad: más relevancia = más respuestas.', ejemplo_en: 'Myth: more volume = more replies. Reality: more relevance = more replies.', cuando: 'Para corregir una idea errónea muy extendida en tu nicho.' },
  { id: 'numero', nombre: 'Resultado con número y plazo', plantilla: 'De {punto A} a {punto B} en {plazo}, sin {obstáculo habitual}.', ejemplo_es: 'De 0 a 8 reuniones en 30 días, sin comprar una sola base de datos.', ejemplo_en: 'From 0 to 8 meetings in 30 days, without buying a single database.', cuando: 'Casos reales con cifras que puedas demostrar.' },
  { id: 'error', nombre: 'Confesión de un error', plantilla: 'Me equivoqué con {cosa}: {coste}. Esto es lo que haría distinto.', ejemplo_es: 'Me equivoqué con mi primer ICP: 3 meses de mensajes a la gente equivocada. Esto haría distinto.', ejemplo_en: 'I got my first ICP wrong: 3 months messaging the wrong people. Here is what I would change.', cuando: 'Historias de aprendizaje; generan confianza y comentarios.' },
  { id: 'diagnostico', nombre: 'Diagnóstico que apunta a la causa', plantilla: '¿{síntoma}? Casi nunca es {causa obvia}. Es {causa real}.', ejemplo_es: '¿No te responden? Casi nunca es el asunto del email. Es a quién se lo mandas.', ejemplo_en: 'No replies? It is almost never the subject line. It is who you send it to.', cuando: 'Problemas que tu audiencia ya reconoce.' },
  { id: 'deja_de', nombre: 'Deja de hacer X', plantilla: 'Deja de {práctica común} si quieres {resultado deseado}.', ejemplo_es: 'Deja de personalizar la primera línea si todavía no definiste a quién le escribes.', ejemplo_en: 'Stop personalizing the first line if you have not defined who you are writing to.', cuando: 'Opiniones claras con una alternativa concreta.' },
  { id: 'lista', nombre: 'Lista con promesa', plantilla: '{N} cosas que hago antes de {acción importante}:', ejemplo_es: '5 cosas que reviso antes de lanzar una secuencia de LinkedIn:', ejemplo_en: '5 things I check before launching a LinkedIn sequence:', cuando: 'Contenido práctico y guardable (listas, checklists).' },
  { id: 'antes_despues', nombre: 'Antes y después', plantilla: 'Antes: {situación mala con dato}. Después: {situación buena con dato}. Cambié una cosa: {cambio}.', ejemplo_es: 'Antes: 2% de respuesta. Después: 11%. Cambié una cosa: la primera frase.', ejemplo_en: 'Before: 2% reply rate. After: 11%. I changed one thing: the opening line.', cuando: 'Transformaciones con una causa única.' },
  { id: 'historia', nombre: 'Escena en medio de la acción', plantilla: '{Momento concreto, con lugar o frase literal}. {Giro o problema}.', ejemplo_es: 'El CEO me escribió a las 11 pm: «¿por qué estás mirando mis datos de ventas?».', ejemplo_en: 'The CEO texted me at 11 pm: "why are you looking at my sales data?"', cuando: 'Historias personales o de cliente, con tensión desde la primera línea.' },
  { id: 'brecha', nombre: 'Brecha de curiosidad', plantilla: 'Nadie habla de lo que pasa después de {momento conocido}.', ejemplo_es: 'Nadie habla de lo que pasa después de que te aceptan la invitación en LinkedIn.', ejemplo_en: 'Nobody talks about what happens after they accept your LinkedIn invite.', cuando: 'Cuando puedes llenar un hueco que otros ignoran.' },
  { id: 'caso', nombre: 'Caso en tres líneas', plantilla: 'Cliente: {quién}. Problema: {problema}. Resultado: {cifra}. Lo que hicimos:', ejemplo_es: 'Cliente: agencia de 12 personas. Problema: 0 reuniones. Resultado: 8 en 30 días. Lo que hicimos:', ejemplo_en: 'Client: 12-person agency. Problem: 0 meetings. Result: 8 in 30 days. What we did:', cuando: 'Prueba social ordenada, fácil de escanear.' },
  { id: 'opinion', nombre: 'Opinión fuerte con prueba', plantilla: 'Opinión impopular: {postura}. Esto es lo que lo demuestra:', ejemplo_es: 'Opinión impopular: la mayoría de las secuencias fallan en el paso 1, no en el 5. Esto lo demuestra:', ejemplo_en: 'Unpopular opinion: most sequences fail at step 1, not step 5. Here is the proof:', cuando: 'Cuando puedes respaldar la postura con datos o ejemplos.' },
  { id: 'marco', nombre: 'Marco o método con nombre', plantilla: 'El método de {N} pasos que usamos para {resultado}:', ejemplo_es: 'El método de 3 pasos que usamos para definir un ICP en 20 minutos:', ejemplo_en: 'The 3-step method we use to define an ICP in 20 minutes:', cuando: 'Tu proceso propio; posiciona autoridad.' },
  { id: 'pregunta', nombre: 'Pregunta directa a tu audiencia', plantilla: '¿Qué harías si {situación límite}?', ejemplo_es: '¿Qué harías si mañana te prohíben escribir en frío?', ejemplo_en: 'What would you do if cold outreach were banned tomorrow?', cuando: 'Para abrir conversación; mejor con una opinión propia después.' },
];

function mount(app, { pool, requireAuth }) {
  init(pool).catch(e => console.error('[insp] init', e.message));
  const A = requireAuth, uid = req => req.workspaceOwnerId || req.user.id;
  const wrap = fn => async (req, res) => { try { await fn(req, res); } catch (e) { const bad = /corto/.test(e.message); if (!bad) console.error('[insp]', e.message); res.status(bad ? 400 : 500).json({ error: bad ? e.message : 'Error interno' }); } };

  app.get('/api/content/voice', A, wrap(async (req, res) => { const v = await getVoz(pool, uid(req)); res.json({ voz: v, pasos: vozPasos(v) }); }));
  app.put('/api/content/voice', A, wrap(async (req, res) => { const v = await setVoz(pool, uid(req), req.body || {}); res.json({ voz: v, pasos: vozPasos(v) }); }));
  app.get('/api/content/hooks', A, (req, res) => res.json(HOOKS));

  app.get('/api/content/inspiration', A, wrap(async (req, res) => {
    const q = req.query || {}; res.json(await searchInsp(pool, uid(req), { query: q.q, tema: q.tema, min_reacciones: q.min, orden: q.orden, solo_guardados: q.guardados === '1', limit: q.limit || 50 }));
  }));
  app.post('/api/content/inspiration', A, wrap(async (req, res) => res.json(await addInsp(pool, uid(req), Object.assign({}, req.body, { fuente: 'manual' })))));
  app.put('/api/content/inspiration/:id/guardar', A, wrap(async (req, res) => {
    const { rows: [r] } = await pool.query('UPDATE content_inspiration SET guardado=$3 WHERE id=$1 AND user_id=$2 RETURNING *', [req.params.id, uid(req), !!(req.body || {}).guardado]);
    if (!r) return res.status(404).json({ error: 'No encontrado' }); res.json(r);
  }));
  app.delete('/api/content/inspiration/:id', A, wrap(async (req, res) => { await pool.query('DELETE FROM content_inspiration WHERE id=$1 AND user_id=$2', [req.params.id, uid(req)]); res.json({ ok: true }); }));
}

module.exports = { mount, init, getVoz, setVoz, vozPasos, addInsp, searchInsp, HOOKS, hookDe };

'use strict';
// Módulo Contenido · piezas que replican Taplio:
//  · Preferencias por usuario (columnas del tablero de borradores, kit de marca por cliente, perfil ampliado).
//  · Colecciones de inspiración + colección pública para insertar en una web (embed) + import/export.
//  · IA (reescribir, generar posts desde idea/URL/YouTube, respuestas a comentarios, por qué es viral, ideas,
//    láminas de carrusel). Funciona en cuanto haya ANTHROPIC_API_KEY en el servidor; mientras tanto responde con
//    un aviso claro (estado: { activa:false }) y la pantalla lo muestra en vez de fallar.
const crypto = require('crypto');
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const MODEL = process.env.CONTENT_AI_MODEL || 'claude-opus-5-5';
const PREFS = /^(tablero|marca:\d+|perfil|colecciones|embed|carruseles)$/;

async function init(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS content_prefs (user_id INTEGER NOT NULL, clave TEXT NOT NULL, valor JSONB NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, clave))`);
  await pool.query(`ALTER TABLE content_inspiration ADD COLUMN IF NOT EXISTS coleccion TEXT NOT NULL DEFAULT ''`).catch(() => {});
}
async function pref(pool, uid, clave) { const { rows: [r] } = await pool.query('SELECT valor FROM content_prefs WHERE user_id=$1 AND clave=$2', [uid, clave]); return r ? r.valor : null; }
async function setPref(pool, uid, clave, valor) {
  await pool.query(`INSERT INTO content_prefs (user_id, clave, valor) VALUES ($1,$2,$3::jsonb) ON CONFLICT (user_id, clave) DO UPDATE SET valor=$3::jsonb, updated_at=NOW()`, [uid, clave, JSON.stringify(valor)]);
  return valor;
}
// Limpieza de lo que se guarda en cada preferencia (nunca se guarda tal cual lo que llega).
function limpiarPref(clave, v) {
  v = v && typeof v === 'object' ? v : {};
  if (clave === 'tablero') {
    const cols = (Array.isArray(v.columnas) ? v.columnas : []).slice(0, 24).map(c => ({ k: S(c && c.k, 40).replace(/[^\w-]/g, '') || ('c' + crypto.randomBytes(3).toString('hex')), nombre: S(c && c.nombre, 40) || 'Columna', color: /^#[0-9a-f]{6}$/i.test(S(c && c.color, 7)) ? S(c.color, 7) : '#E4E7EC', oculta: !!(c && c.oculta), base: S(c && c.base, 20) }));
    return { columnas: cols, vista: v.vista === 'lista' ? 'lista' : 'tablero' };
  }
  if (clave.startsWith('marca:')) {
    const hex = x => (/^#[0-9a-f]{6}$/i.test(S(x, 7)) ? S(x, 7) : '');
    return { empresa: S(v.empresa, 80), primario: hex(v.primario) || '#00804C', secundario: hex(v.secundario) || '#101828', fondo: hex(v.fondo) || '#FBFBFB', logo_media: parseInt(v.logo_media) || null, foto_media: parseInt(v.foto_media) || null, usar_foto: !!v.usar_foto, nombre: S(v.nombre, 80), titular: S(v.titular, 160) };
  }
  if (clave === 'carruseles') {
    const l = (Array.isArray(v.lista) ? v.lista : []).slice(0, 40);
    if (JSON.stringify(l).length > 400000) throw Object.assign(new Error('Demasiados carruseles guardados: borra alguno.'), { status: 400 });
    return { lista: l };
  }
  if (clave === 'colecciones') return { lista: (Array.isArray(v.lista) ? v.lista : []).map(x => S(x, 40)).filter(Boolean).slice(0, 40) };
  return v;
}

// ── IA ──
const iaActiva = () => !!process.env.ANTHROPIC_API_KEY;
const SIN_IA = 'La IA está lista pero falta la clave: pega ANTHROPIC_API_KEY en el servidor y funcionará al momento.';
async function voz(pool, uid) {
  try { const { rows: [r] } = await pool.query('SELECT data FROM content_voice WHERE user_id=$1', [uid]); return (r && r.data) || {}; } catch (_) { return {}; }
}
function sistema(v, red) {
  const L = [];
  L.push('Eres quien escribe los posts de esta persona. Escribe como ella, no como una IA: frases claras, cero relleno, cero frases hechas de IA (nada de «no es X, es Y», «en el mundo actual», «sin más preámbulos», listas de tres adjetivos).');
  if (v.nicho) L.push('A qué se dedica: ' + v.nicho);
  if (v.cargo || v.empresa) L.push('Cargo y empresa: ' + [v.cargo, v.empresa].filter(Boolean).join(' · '));
  if (v.audiencia) L.push('A quién le escribe: ' + v.audiencia);
  if (Array.isArray(v.audiencias_det) && v.audiencias_det.length) L.push('Audiencias: ' + v.audiencias_det.map(a => a.rol + (a.dolor ? ' (quiere: ' + a.dolor + ')' : '')).join('; '));
  if (Array.isArray(v.pilares_det) && v.pilares_det.length) L.push('Pilares: ' + v.pilares_det.map(p => p.nombre + (p.descripcion ? ': ' + p.descripcion : '')).join('; '));
  else if (Array.isArray(v.pilares) && v.pilares.length) L.push('Pilares: ' + v.pilares.join(', '));
  if (v.tono) L.push('Tono: ' + v.tono);
  if (v.largo_frase) L.push('Largo de frase: ' + v.largo_frase);
  if (v.largo_post) L.push('Largo del post: ' + v.largo_post);
  if (v.emojis) L.push('Emojis: ' + v.emojis);
  if (v.estilo) L.push('Guía de estilo: ' + v.estilo);
  if (v.evitar) L.push('Nunca usar: ' + v.evitar);
  if (v.llamado_a_la_accion) L.push('Cómo suele cerrar: ' + v.llamado_a_la_accion);
  if (Array.isArray(v.ejemplos) && v.ejemplos.length) L.push('Posts suyos para imitar el estilo:\n---\n' + v.ejemplos.slice(0, 3).join('\n---\n'));
  L.push('Idioma: ' + (v.idioma || 'el mismo del texto que te den; si no hay texto, español') + '.');
  if (red) L.push('Red social: ' + red + '. Respeta su límite de caracteres y su forma de leer (LinkedIn: gancho en la primera línea, párrafos de 1–3 líneas; X: 280 letras; Instagram: pie de foto con gancho en las primeras 125 letras).');
  L.push('Devuelve solo lo pedido, sin explicaciones ni comillas alrededor.');
  return L.join('\n');
}
async function claude(system, user, max) {
  const Anthropic = require('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const r = await client.messages.create({ model: MODEL, max_tokens: max || 2000, system, messages: [{ role: 'user', content: user }] });
  if (r.stop_reason === 'refusal') throw new Error('La IA no quiso responder a esto.');
  return (r.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
}
const jsonDe = t => { const m = String(t || '').match(/\{[\s\S]*\}|\[[\s\S]*\]/); if (!m) throw new Error('La IA no devolvió el formato esperado. Inténtalo otra vez.'); return JSON.parse(m[0]); };
// Texto legible de una página web (para «desde una URL»).
async function textoDeUrl(url) {
  if (!/^https?:\/\//i.test(url)) throw new Error('La dirección debe empezar por http:// o https://');
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/);
  if (yt) {
    // YouTube no da la transcripción sin su API: se usan título, autor y descripción del video.
    let titulo = '', autor = '', desc = '';
    try { const o = await (await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url))).json(); titulo = o.title || ''; autor = o.author_name || ''; } catch (_) {}
    try { const h = await (await fetch(url, { headers: { 'Accept-Language': 'es,en' } })).text(); const m = h.match(/<meta name="description" content="([^"]*)"/); desc = m ? m[1] : ''; } catch (_) {}
    if (!titulo && !desc) throw new Error('No pude leer ese video de YouTube.');
    return `Video de YouTube «${titulo}» de ${autor}. Descripción: ${desc}`;
  }
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NovaContent/1.0)', 'Accept-Language': 'es,en' }, redirect: 'follow' });
  if (!r.ok) throw new Error('La página respondió con error ' + r.status);
  const h = (await r.text()).slice(0, 600000);
  const titulo = (h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const cuerpo = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  if (cuerpo.length < 200) throw new Error('La página casi no tiene texto que leer.');
  return ('Título: ' + titulo.trim() + '\n\n' + cuerpo).slice(0, 14000);
}
const MODOS = {
  mejorar: 'Mejora este post: más claro, más concreto y con más fuerza, sin cambiar lo que dice.',
  acortar: 'Acorta este post a cerca de la mitad sin perder la idea principal ni el cierre.',
  gramatica: 'Corrige solo ortografía, gramática y puntuación. No cambies el estilo ni el contenido.',
  emojis: 'Añade algunos emojis donde ayuden a leer (pocos, con medida). No cambies el texto.',
  gancho: 'Reescribe solo la primera línea para que sea un gancho que obligue a abrir «ver más» (máximo 140 letras). Deja el resto igual.',
  cta: 'Añade o mejora el cierre con un llamado a la acción natural (una pregunta concreta o qué hacer). Deja el resto igual.',
  casual: 'Reescribe el post con un tono más cercano y conversacional.',
  formal: 'Reescribe el post con un tono más profesional y formal.',
  ampliar: 'Amplía el post con un ejemplo concreto o un dato, manteniendo el estilo.',
  continuar: 'Continúa escribiendo este post desde donde se quedó, en el mismo estilo, y ciérralo bien.',
};
const INTENCIONES = { valor: 'aporta valor con una idea concreta', felicitar: 'felicita de forma sincera y concreta', acuerdo: 'muestra acuerdo y añade algo propio', desacuerdo: 'muestra desacuerdo con respeto y un argumento', reto: 'plantea un reto o una pregunta que haga pensar', experto: 'aporta una visión experta basada en experiencia', gracias: 'da las gracias de forma natural' };

function mount(app, { pool, requireAuth }) {
  init(pool).catch(e => console.error('[contenido+] init', e.message));
  const A = requireAuth, uidOf = req => req.workspaceOwnerId || req.user.id;
  const wrap = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error('[contenido+]', e.message); res.status(e.status || 500).json({ error: e.status ? e.message : (S(e.message, 200) || 'No se pudo completar.') }); } };
  const err = (m, s) => Object.assign(new Error(m), { status: s || 400 });

  // Preferencias
  app.get('/api/content/prefs/:clave', A, wrap(async (req, res) => {
    const c = S(req.params.clave, 40); if (!PREFS.test(c)) throw err('Preferencia no válida');
    res.json({ clave: c, valor: (await pref(pool, uidOf(req), c)) || null });
  }));
  app.put('/api/content/prefs/:clave', A, wrap(async (req, res) => {
    const c = S(req.params.clave, 40); if (!PREFS.test(c) || c === 'embed') throw err('Preferencia no válida');
    res.json({ clave: c, valor: await setPref(pool, uidOf(req), c, limpiarPref(c, (req.body || {}).valor)) });
  }));

  // Columna de un borrador en el tablero (vive en extra.columna; la etapa no cambia)
  app.put('/api/content/pieces/:id/columna', A, wrap(async (req, res) => {
    const k = S((req.body || {}).columna, 40).replace(/[^\w-]/g, '');
    const { rows: [r] } = await pool.query(`UPDATE content_pieces SET extra = CASE WHEN $3 = '' THEN COALESCE(extra,'{}'::jsonb) - 'columna' ELSE COALESCE(extra,'{}'::jsonb) || jsonb_build_object('columna', $3::text) END, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *`, [req.params.id, uidOf(req), k]);
    if (!r) throw err('Pieza no encontrada', 404); res.json(r);
  }));

  // Colecciones de inspiración
  app.put('/api/content/inspiration/:id/coleccion', A, wrap(async (req, res) => {
    const c = S((req.body || {}).coleccion, 40);
    const { rows: [r] } = await pool.query('UPDATE content_inspiration SET coleccion=$3, guardado = guardado OR $3 <> \'\' WHERE id=$1 AND user_id=$2 RETURNING *', [req.params.id, uidOf(req), c]);
    if (!r) throw err('Post no encontrado', 404); res.json(r);
  }));
  // Embed: una página pública con los posts guardados (o de una colección) para insertar con un iframe.
  app.post('/api/content/embed', A, wrap(async (req, res) => {
    const u = uidOf(req); let e = (await pref(pool, u, 'embed')) || {};
    if (!e.token || (req.body || {}).nuevo) { e = { token: crypto.randomBytes(16).toString('hex') }; await setPref(pool, u, 'embed', e); }
    const API_BASE = process.env.API_BASE_URL || 'https://api.novacentrax.com';
    res.json({ token: e.token, url: `${API_BASE}/api/content/embed/${e.token}` });
  }));
  app.get('/api/content/embed/:token', wrap(async (req, res) => {
    const t = S(req.params.token, 64);
    const { rows: [p] } = await pool.query(`SELECT user_id FROM content_prefs WHERE clave='embed' AND valor->>'token'=$1`, [t]);
    if (!p || !/^[a-f0-9]{32}$/.test(t)) return res.status(404).send('No encontrado');
    const col = S(req.query.c, 40);
    const { rows } = await pool.query(`SELECT autor, autor_titulo, texto, url, reacciones, comentarios FROM content_inspiration WHERE user_id=$1 AND guardado ${col ? 'AND coleccion=$2' : ''} ORDER BY reacciones DESC, id DESC LIMIT 60`, col ? [p.user_id, col] : [p.user_id]);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors *").set('X-Frame-Options', '').type('html').send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Colección</title><style>body{margin:0;padding:16px;background:#F8F9FB;font:14px/1.5 Inter,system-ui,sans-serif;color:#101828}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}.c{background:#fff;border:1px solid #EAECF0;border-radius:12px;padding:16px}.a{font-weight:600}.t{color:#667085;font-size:12px;margin-bottom:8px}.x{white-space:pre-wrap}.m{margin-top:10px;color:#667085;font-size:12px}a{color:#00804C}</style></head><body><div class="g">${rows.map(r => `<div class="c"><div class="a">${esc(r.autor || 'Autor')}</div><div class="t">${esc(r.autor_titulo)}</div><div class="x">${esc(r.texto.slice(0, 900))}${r.texto.length > 900 ? '…' : ''}</div><div class="m">${r.reacciones} reacciones · ${r.comentarios} comentarios${r.url ? ` · <a href="${esc(r.url)}" target="_blank" rel="noopener nofollow">ver</a>` : ''}</div></div>`).join('') || '<p>Aún no hay posts en esta colección.</p>'}</div></body></html>`);
  }));

  // IA
  app.get('/api/content/ia/estado', A, wrap(async (req, res) => res.json({ activa: iaActiva(), modelo: iaActiva() ? MODEL : '' })));
  app.post('/api/content/ia', A, wrap(async (req, res) => {
    if (!iaActiva()) throw err(SIN_IA, 409);
    const b = req.body || {}, u = uidOf(req), v = await voz(pool, u), red = S(b.red, 20), acc = S(b.accion, 20);
    const sys = sistema(v, red);
    if (acc === 'reescribir') {
      const m = MODOS[b.modo]; if (!m) throw err('Acción de IA no válida');
      const texto = S(b.texto, 6000); if (!texto) throw err('Escribe algo primero');
      return res.json({ texto: await claude(sys, m + '\n\nPost:\n' + texto, 2500) });
    }
    if (acc === 'generar') {
      let fuente = S(b.tema, 3000);
      if (b.url) fuente = 'Basado en este contenido:\n' + await textoDeUrl(S(b.url, 800));
      if (!fuente) throw err('Escribe la idea o pega la dirección');
      const vars = (Array.isArray(b.variaciones) && b.variaciones.length ? b.variaciones : ['accionable']).slice(0, 4).map(x => S(x, 30));
      const et = b.etiquetas && typeof b.etiquetas === 'object' ? b.etiquetas : {};
      const extra = ['formato', 'tono', 'angulo', 'estructura'].map(k => (Array.isArray(et[k]) && et[k].length ? k + ': ' + et[k].map(x => S(x, 40)).join(', ') : '')).filter(Boolean).join('\n');
      const out = jsonDe(await claude(sys, `Escribe ${vars.length} posts distintos, uno por cada enfoque: ${vars.join(', ')}.\n${extra ? 'Respeta estas indicaciones:\n' + extra + '\n' : ''}\n${fuente}\n\nDevuelve SOLO JSON: {"posts":[{"enfoque":"…","texto":"…"}]}`, 6000));
      return res.json({ posts: (out.posts || []).slice(0, 4).map(p => ({ enfoque: S(p.enfoque, 40), texto: S(p.texto, 6000) })) });
    }
    if (acc === 'respuesta') {
      const ii = INTENCIONES[b.intencion] || INTENCIONES.valor;
      const txt = await claude(sys, `Escribe un comentario corto (1–3 frases) para este post que ${ii}. Que suene humano y específico al post, sin halagos genéricos.\n\nPost:\n${S(b.post, 5000)}${b.comentario ? '\n\nEstás respondiendo a este comentario:\n' + S(b.comentario, 1500) : ''}`, 600);
      return res.json({ texto: txt });
    }
    if (acc === 'viral') return res.json({ texto: await claude('Analizas por qué un post de redes funciona. Responde en 2 frases claras en español: qué hace el gancho y qué estructura o idea lo vuelve fácil de compartir.', S(b.texto, 6000), 400) });
    if (acc === 'ideas') {
      const out = jsonDe(await claude(sys, `Propón 3 ideas de post concretas para esta persona (una frase cada una, accionables, distintas entre sí${b.tema ? ', sobre: ' + S(b.tema, 300) : ''}). Devuelve SOLO JSON: {"ideas":["…","…","…"]}`, 800));
      return res.json({ ideas: (out.ideas || []).slice(0, 5).map(x => S(x, 400)) });
    }
    if (acc === 'tema') return res.json({ texto: await claude(sys, 'Propón UN tema de post concreto para esta persona, en 1–2 frases.', 200) });
    if (acc === 'carrusel') {
      let fuente = S(b.tema, 3000); if (b.url) fuente = await textoDeUrl(S(b.url, 800));
      if (!fuente) throw err('Escribe el tema o pega la dirección');
      const out = jsonDe(await claude(sys, `Convierte esto en un carrusel de ${Math.min(10, Math.max(3, parseInt(b.laminas) || 6))} láminas. Portada con título fuerte (máx. 8 palabras) y subtítulo; cada lámina con título corto (máx. 6 palabras) y texto (máx. 30 palabras); una lámina final de resumen y otra de cierre con llamado a la acción.\n\n${fuente}\n\nDevuelve SOLO JSON: {"titulo":"…","subtitulo":"…","laminas":[{"titulo":"…","texto":"…"}],"resumen":"…","cierre":"…"}`, 3000));
      return res.json(out);
    }
    throw err('Acción de IA no válida');
  }));
}

module.exports = { mount, pref, setPref, iaActiva, _t: { limpiarPref, sistema, textoDeUrl } };

'use strict';
// Servidor MCP de Nova (Contenido): para que Claude, ChatGPT o Cursor trabajen con tu LinkedIn desde una conversación.
//   · Claude escribe con tu voz y con lo que está funcionando; Nova guarda los borradores, programa y publica (solo con confirmación).
//   · Conexión remota (Streamable HTTP, sin estado) en  <API>/mcp  con inicio de sesión OAuth 2.1 (PKCE + registro dinámico de clientes).
//   · Inicias sesión con tu cuenta de Nova (la misma sesión del navegador) y pulsas «Permitir». No hay claves que copiar.
const crypto = require('crypto');
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const rnd = n => crypto.randomBytes(n).toString('base64url');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const API_BASE = (process.env.API_BASE_URL || 'https://api.novacentrax.com').replace(/\/$/, '');
const TZ = process.env.TZ_DEFAULT || 'America/Lima';
const VERSIONES = ['2025-06-18', '2025-03-26', '2024-11-05'];
const ACCESS_MS = 12 * 3600 * 1000, REFRESH_MS = 60 * 86400 * 1000;

async function init(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS mcp_clients (client_id TEXT PRIMARY KEY, nombre TEXT NOT NULL DEFAULT '', redirect_uris JSONB NOT NULL DEFAULT '[]', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS mcp_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id INTEGER NOT NULL, redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS mcp_tokens (
    id SERIAL PRIMARY KEY, access_hash TEXT NOT NULL UNIQUE, refresh_hash TEXT NOT NULL UNIQUE, client_id TEXT NOT NULL, client_name TEXT NOT NULL DEFAULT '', user_id INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL, refresh_expires_at TIMESTAMPTZ NOT NULL, revoked BOOLEAN NOT NULL DEFAULT FALSE, last_used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS mcp_tokens_user_idx ON mcp_tokens (user_id)`);
}

// ── Herramientas ──
const piezaOut = p => {
  const x = p.extra || {}, pb = (p.publicaciones || {}).linkedin || null;
  return { id: p.id, estado: p.estado, titulo: p.titulo, texto: (p.copy || {}).linkedin || '', primer_comentario: p.primer_comentario || '', encuesta: x.encuesta || null, etiquetas: x.etiquetas || [],
    fecha: p.fecha_plan ? String(p.fecha_plan instanceof Date ? p.fecha_plan.toISOString() : p.fecha_plan).slice(0, 10) : null, hora: p.hora_plan || null, auto_publicar: !!p.auto_publicar,
    publicado: pb ? { ok: !!pb.ok, url: pb.url || '', error: pb.error || '', primer_comentario: pb.comentario || null } : null, resultados: p.resultados || {}, actualizado: p.updated_at };
};
const tituloDe = (t, enc) => S((String(t || '').split('\n').map(l => l.trim()).find(Boolean) || (enc && enc.pregunta) || 'Post de LinkedIn'), 80);
function encuestaOk(e) {
  if (!e) return null;
  const ops = (Array.isArray(e.opciones) ? e.opciones : []).map(o => S(o, 30)).filter(Boolean).slice(0, 4), q = S(e.pregunta, 140);
  if (!q || ops.length < 2) throw new Error('La encuesta necesita una pregunta (máx. 140) y de 2 a 4 opciones (máx. 30 caracteres cada una)');
  return { pregunta: q, opciones: ops, dias: [1, 3, 7, 14].includes(parseInt(e.dias)) ? parseInt(e.dias) : 3 };
}
const fechaOk = f => /^\d{4}-\d{2}-\d{2}$/.test(S(f, 10)) ? S(f, 10) : null, horaOk = h => /^\d{2}:\d{2}$/.test(S(h, 5)) ? S(h, 5) : '';
const obj = (props, req) => ({ type: 'object', properties: props, ...(req ? { required: req } : {}), additionalProperties: false });
const T = { str: d => ({ type: 'string', description: d }), int: d => ({ type: 'integer', description: d }), arr: (d, items) => ({ type: 'array', description: d, items: items || { type: 'string' } }), bool: d => ({ type: 'boolean', description: d }) };
const ENC_SCHEMA = { type: ['object', 'null'], description: 'Encuesta de LinkedIn (no puede ir con archivos). null para quitarla.', properties: { pregunta: T.str('Pregunta, máx. 140 caracteres'), opciones: T.arr('2 a 4 opciones, máx. 30 caracteres cada una'), dias: T.int('Duración en días: 1, 3, 7 o 14') } };

function buildTools(pool, deps) {
  const { publicarPieza, insp } = deps;
  const getP = async (ctx, id) => { const { rows: [p] } = await pool.query(`SELECT * FROM content_pieces WHERE id=$1 AND user_id=$2 AND redes ? 'linkedin'`, [parseInt(id) || 0, ctx.uid]); if (!p) throw new Error('No encontré ese post (id ' + id + ')'); return p; };
  const conns = async ctx => (await pool.query(`SELECT id, cuenta, estado, client_id, expires_at, ultimo_error FROM social_connections WHERE user_id=$1 AND red='linkedin' ORDER BY id`, [ctx.uid])).rows;
  const RO = { readOnlyHint: true }, W = { readOnlyHint: false, destructiveHint: false }, D = { readOnlyHint: false, destructiveHint: true };

  return [
    // ── Tu cuenta y tu voz
    { name: 'get_profile', description: 'Resumen de tu espacio en Nova: cuentas de LinkedIn conectadas, cuántos posts tienes (borradores, programados, publicados), qué tan completa está tu voz y cuántos posts de inspiración hay guardados. Empieza por aquí.', annotations: RO, inputSchema: obj({}),
      run: async ctx => {
        const cs = await conns(ctx), { rows: est } = await pool.query(`SELECT estado, COUNT(*)::int n FROM content_pieces WHERE user_id=$1 AND redes ? 'linkedin' GROUP BY estado`, [ctx.uid]);
        const n = k => (est.find(e => e.estado === k) || {}).n || 0, voz = await insp.getVoz(pool, ctx.uid), pasos = insp.vozPasos(voz);
        const { rows: [i] } = await pool.query('SELECT COUNT(*)::int n FROM content_inspiration WHERE user_id=$1', [ctx.uid]);
        return { persona: ctx.name, linkedin: cs.map(c => ({ cuenta: c.cuenta, estado: c.estado, caduca: c.expires_at, error: c.ultimo_error || undefined })), puede_publicar: cs.some(c => c.estado === 'ok'),
          posts: { borradores: est.filter(e => !['programado', 'publicado'].includes(e.estado)).reduce((a, e) => a + e.n, 0), programados: n('programado'), publicados: n('publicado') },
          voz: { pasos_completos: pasos.filter(Boolean).length + ' de 4', falta: ['nicho y audiencia', 'pilares de contenido', 'tono', 'ejemplos de tus mejores posts'].filter((_, k) => !pasos[k]) }, biblioteca_inspiracion: i.n,
          nota: 'Las métricas de LinkedIn (seguidores, impresiones) no están conectadas todavía; el rendimiento sale de los resultados que se anotan en Nova → Contenido → Analítica.' };
      } },
    { name: 'get_voice', description: 'Tu voz de autor: nicho, audiencia, pilares de contenido, tono, qué evitar, idioma, llamado a la acción, firma y ejemplos de tus mejores posts. Léela SIEMPRE antes de escribir un post para que suene como tú.', annotations: RO, inputSchema: obj({}),
      run: async ctx => { const v = await insp.getVoz(pool, ctx.uid); return { voz: v, pasos_completos: insp.vozPasos(v).filter(Boolean).length + ' de 4' }; } },
    { name: 'update_voice', description: 'Actualiza tu voz (solo los campos que envíes). Úsala cuando la persona te cuente su nicho, audiencia, tono o te pase ejemplos de sus mejores posts.', annotations: W,
      inputSchema: obj({ nicho: T.str('A qué te dedicas / de qué hablas'), audiencia: T.str('A quién le escribes'), objetivo: T.str('Qué quieres lograr con LinkedIn'), tono: T.str('Cómo escribes (directo, cercano, técnico…)'), evitar: T.str('Qué nunca debe aparecer'), idioma: T.str('es, en…'), llamado_a_la_accion: T.str('Cómo sueles cerrar'), firma: T.str('Texto fijo al final'), pilares: T.arr('Pilares de contenido (máx. 8)'), temas: T.arr('Palabras clave de tu nicho para buscar inspiración'), ejemplos: T.arr('Textos completos de tus mejores posts (máx. 6)') }),
      run: async (ctx, a) => { const v = await insp.setVoz(pool, ctx.uid, a); return { ok: true, voz: v, pasos_completos: insp.vozPasos(v).filter(Boolean).length + ' de 4' }; } },
    { name: 'get_post_performance', description: 'Rendimiento de tus posts publicados: los mejores por interacción, tasa de interacción, y qué días y horas te han funcionado. Sale de los resultados anotados en Nova (Contenido → Analítica); si hay pocos, dilo y no inventes conclusiones.', annotations: RO,
      inputSchema: obj({ dias: T.int('Ventana en días (por defecto 90)'), limite: T.int('Cuántos posts devolver (por defecto 10)') }),
      run: async (ctx, a) => {
        const dias = Math.max(1, Math.min(730, parseInt(a.dias) || 90)), lim = Math.max(1, Math.min(30, parseInt(a.limite) || 10));
        const { rows } = await pool.query(`SELECT * FROM content_pieces WHERE user_id=$1 AND redes ? 'linkedin' AND estado='publicado' AND COALESCE(published_at, updated_at) >= NOW() - ($2 || ' days')::interval ORDER BY id DESC LIMIT 300`, [ctx.uid, String(dias)]);
        const eng = r => (r.likes || 0) + (r.comentarios || 0) + (r.guardados || 0) + (r.compartidos || 0);
        const lista = rows.map(p => { const r = p.resultados || {}, e = eng(r), cuando = new Date(p.published_at || p.updated_at); const f = new Intl.DateTimeFormat('es', { timeZone: TZ, weekday: 'long', hour: '2-digit', hour12: false }).formatToParts(cuando);
          return { id: p.id, gancho: insp.hookDe((p.copy || {}).linkedin || p.titulo), publicado: cuando.toISOString().slice(0, 10), dia: (f.find(x => x.type === 'weekday') || {}).value, hora: (f.find(x => x.type === 'hour') || {}).value, alcance: r.alcance || 0, interacciones: e, tasa: r.alcance ? +(e / r.alcance * 100).toFixed(2) : null, tiene_resultados: !!(r.alcance || e) }; });
        const con = lista.filter(x => x.tiene_resultados), por = k => { const m = {}; con.forEach(x => { (m[x[k]] = m[x[k]] || []).push(x.interacciones); }); return Object.entries(m).map(([k2, v]) => ({ [k]: k2, posts: v.length, interacciones_promedio: Math.round(v.reduce((s, y) => s + y, 0) / v.length) })).sort((a2, b) => b.interacciones_promedio - a2.interacciones_promedio); };
        return { ventana_dias: dias, publicados: lista.length, con_resultados: con.length, mejores: con.sort((a2, b) => b.interacciones - a2.interacciones).slice(0, lim), por_dia: por('dia'), por_hora: por('hora'),
          aviso: con.length < 5 ? 'Hay muy pocos posts con resultados anotados: no saques conclusiones firmes.' : undefined };
      } },
    // ── Borradores
    { name: 'list_drafts', description: 'Lista tus posts de LinkedIn. Filtra por estado: borrador, programado o publicado.', annotations: RO, inputSchema: obj({ estado: T.str('borrador | programado | publicado (vacío = todos)'), limite: T.int('Máximo (por defecto 20)') }),
      run: async (ctx, a) => {
        const w = [`user_id=$1`, `redes ? 'linkedin'`], v = [ctx.uid]; if (a.estado === 'programado' || a.estado === 'publicado') { v.push(a.estado); w.push(`estado=$${v.length}`); } else if (a.estado === 'borrador') w.push(`estado NOT IN ('programado','publicado')`);
        v.push(Math.max(1, Math.min(50, parseInt(a.limite) || 20)));
        const { rows } = await pool.query(`SELECT * FROM content_pieces WHERE ${w.join(' AND ')} ORDER BY updated_at DESC LIMIT $${v.length}`, v); return rows.map(p => { const o = piezaOut(p); o.texto = o.texto.slice(0, 400) + (o.texto.length > 400 ? '…' : ''); return o; });
      } },
    { name: 'get_draft', description: 'Un post completo por id (texto, primer comentario, encuesta, fecha, resultados).', annotations: RO, inputSchema: obj({ id: T.int('Id del post') }, ['id']), run: async (ctx, a) => piezaOut(await getP(ctx, a.id)) },
    { name: 'create_draft', description: 'Crea un borrador de LinkedIn en Nova (NO lo publica). Texto de hasta 3000 caracteres; la primera línea es el gancho. Opcional: primer comentario, encuesta, etiquetas y fecha. Después la persona lo revisa en Nova → Contenido → Escribir.', annotations: W,
      inputSchema: obj({ texto: T.str('Texto del post (máx. 3000). Primera línea = gancho'), primer_comentario: T.str('Se publica solo justo después del post (p. ej. el enlace)'), encuesta: ENC_SCHEMA, etiquetas: T.arr('Etiquetas internas'), fecha: T.str('YYYY-MM-DD (solo planificar; para programar usa schedule_post)'), hora: T.str('HH:MM') }, ['texto']),
      run: async (ctx, a) => {
        const texto = S(a.texto, 3000); if (!texto) throw new Error('Falta el texto'); const enc = encuestaOk(a.encuesta), cs = (await conns(ctx)).filter(c => c.estado === 'ok');
        const extra = { ...(enc ? { encuesta: enc } : {}), ...(a.etiquetas && a.etiquetas.length ? { etiquetas: a.etiquetas.map(t => S(t, 30)).filter(Boolean).slice(0, 10) } : {}) };
        const { rows: [p] } = await pool.query(`INSERT INTO content_pieces (user_id,client_id,titulo,estado,formato,redes,copy,primer_comentario,extra,fecha_plan,hora_plan) VALUES ($1,$2,$3,'desarrollo','post','["linkedin"]'::jsonb,$4::jsonb,$5,$6::jsonb,$7,$8) RETURNING *`,
          [ctx.uid, cs[0] ? cs[0].client_id : null, tituloDe(texto, enc), JSON.stringify({ linkedin: texto }), S(a.primer_comentario, 2000), JSON.stringify(extra), fechaOk(a.fecha), horaOk(a.hora)]);
        return { ok: true, borrador: piezaOut(p), siguiente: 'Muéstrale el texto a la persona. Para programarlo usa schedule_post; para publicarlo, publish_post (solo con su confirmación).' };
      } },
    { name: 'update_draft', description: 'Edita un borrador o post programado (solo lo que envíes). No sirve para posts ya publicados.', annotations: W,
      inputSchema: obj({ id: T.int('Id del post'), texto: T.str('Nuevo texto'), primer_comentario: T.str('Nuevo primer comentario ("" para quitarlo)'), encuesta: ENC_SCHEMA, etiquetas: T.arr('Etiquetas') }, ['id']),
      run: async (ctx, a) => {
        const p = await getP(ctx, a.id); if (p.estado === 'publicado') throw new Error('Ese post ya está publicado: no se puede editar.');
        const copy = Object.assign({}, p.copy), extra = Object.assign({}, p.extra); let titulo = p.titulo, prim = p.primer_comentario;
        if (a.texto !== undefined) { copy.linkedin = S(a.texto, 3000); }
        if (a.encuesta !== undefined) { const e = encuestaOk(a.encuesta); if (e) extra.encuesta = e; else delete extra.encuesta; }
        if (a.etiquetas !== undefined) extra.etiquetas = (a.etiquetas || []).map(t => S(t, 30)).filter(Boolean).slice(0, 10);
        if (a.primer_comentario !== undefined) prim = S(a.primer_comentario, 2000);
        if (a.texto !== undefined || a.encuesta !== undefined) titulo = tituloDe(copy.linkedin, extra.encuesta);
        const { rows: [r] } = await pool.query('UPDATE content_pieces SET copy=$3::jsonb, extra=$4::jsonb, titulo=$5, primer_comentario=$6, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *', [p.id, ctx.uid, JSON.stringify(copy), JSON.stringify(extra), titulo, prim]);
        return { ok: true, borrador: piezaOut(r) };
      } },
    { name: 'delete_draft', description: 'Elimina un borrador o post programado (no los publicados). Pide confirmación a la persona antes.', annotations: D, inputSchema: obj({ id: T.int('Id del post') }, ['id']),
      run: async (ctx, a) => { const p = await getP(ctx, a.id); if (p.estado === 'publicado') throw new Error('No se eliminan posts ya publicados.'); await pool.query('DELETE FROM content_pieces WHERE id=$1 AND user_id=$2', [p.id, ctx.uid]); return { ok: true, eliminado: p.id }; } },
    { name: 'list_snippets', description: 'Snippets guardados (textos que se repiten: firma, llamado a la acción…).', annotations: RO, inputSchema: obj({}), run: async ctx => (await pool.query('SELECT id, nombre, texto FROM content_snippets WHERE user_id=$1 ORDER BY LOWER(nombre)', [ctx.uid])).rows },
    { name: 'create_snippet', description: 'Guarda un snippet reutilizable.', annotations: W, inputSchema: obj({ nombre: T.str('Nombre corto'), texto: T.str('Texto') }, ['nombre', 'texto']),
      run: async (ctx, a) => { const n = S(a.nombre, 60), t = S(a.texto, 3000); if (!n || !t) throw new Error('Faltan nombre o texto'); return (await pool.query('INSERT INTO content_snippets (user_id,nombre,texto) VALUES ($1,$2,$3) RETURNING id, nombre, texto', [ctx.uid, n, t])).rows[0]; } },
    // ── Programar y publicar
    { name: 'get_calendar', description: 'Posts con fecha dentro de un rango (programados y planificados).', annotations: RO, inputSchema: obj({ desde: T.str('YYYY-MM-DD (por defecto hoy)'), hasta: T.str('YYYY-MM-DD (por defecto +30 días)') }),
      run: async (ctx, a) => { const d = fechaOk(a.desde) || new Date().toISOString().slice(0, 10), h = fechaOk(a.hasta) || new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
        const { rows } = await pool.query(`SELECT * FROM content_pieces WHERE user_id=$1 AND redes ? 'linkedin' AND fecha_plan BETWEEN $2 AND $3 ORDER BY fecha_plan, hora_plan`, [ctx.uid, d, h]); return { desde: d, hasta: h, zona_horaria: TZ, posts: rows.map(p => { const o = piezaOut(p); o.texto = o.texto.slice(0, 200); return o; }) }; } },
    { name: 'schedule_post', description: 'Programa un borrador para una fecha y hora (hora de Lima). Si hay LinkedIn conectado se publicará solo a esa hora. Confirma antes con la persona la fecha y hora exactas.', annotations: W,
      inputSchema: obj({ id: T.int('Id del post'), fecha: T.str('YYYY-MM-DD'), hora: T.str('HH:MM, hora de Lima') }, ['id', 'fecha', 'hora']),
      run: async (ctx, a) => {
        const p = await getP(ctx, a.id); if (p.estado === 'publicado') throw new Error('Ese post ya está publicado.'); const f = fechaOk(a.fecha), h = horaOk(a.hora); if (!f || !h) throw new Error('Fecha (YYYY-MM-DD) y hora (HH:MM) válidas');
        const hay = (await conns(ctx)).some(c => c.estado === 'ok');
        const { rows: [r] } = await pool.query(`UPDATE content_pieces SET estado='programado', fecha_plan=$3, hora_plan=$4, auto_publicar=$5, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *`, [p.id, ctx.uid, f, h, hay]);
        return { ok: true, post: piezaOut(r), aviso: hay ? 'Se publicará solo a esa hora.' : 'No hay LinkedIn conectado: queda como recordatorio en Nova → Contenido → Publicar (no se publicará solo).' };
      } },
    { name: 'publish_post', description: 'PUBLICA AHORA en LinkedIn (sale de verdad al perfil). Antes de llamarla, muéstrale a la persona el texto final y pregúntale si lo publica; llama con confirmado=true solo después de un «sí» claro en esta conversación.', annotations: D,
      inputSchema: obj({ id: T.int('Id del post'), confirmado: T.bool('true solo si la persona confirmó explícitamente publicar este post ahora') }, ['id', 'confirmado']),
      run: async (ctx, a) => {
        if (a.confirmado !== true) return { publicado: false, mensaje: 'No se publicó. Pregúntale a la persona si quiere publicarlo ahora y vuelve a llamar con confirmado=true.' };
        const p = await getP(ctx, a.id); if (p.estado === 'publicado') throw new Error('Ya estaba publicado.'); if (!(await conns(ctx)).some(c => c.estado === 'ok')) throw new Error('No hay LinkedIn conectado. Conéctalo en Nova → Contenido → Conexiones.');
        const r = await publicarPieza(pool, ctx.uid, p.id, ['linkedin']), li = (r.publicaciones || {}).linkedin || {};
        return li.ok ? { publicado: true, url: li.url, primer_comentario: li.comentario || null } : { publicado: false, error: li.error || 'LinkedIn no aceptó el post' };
      } },
    // ── Inspiración: lo que funciona ahora
    { name: 'search_inspiration', description: 'Busca en tu biblioteca de posts que han funcionado (con sus métricas). Si hay pocos resultados para el tema, busca en la web posts recientes de LinkedIn con mucha interacción sobre ese tema y guárdalos con save_inspiration para que queden en la biblioteca.', annotations: RO,
      inputSchema: obj({ query: T.str('Texto o autor'), tema: T.str('Tema / etiqueta'), min_reacciones: T.int('Reacciones mínimas'), orden: T.str('reacciones | comentarios | recientes'), solo_guardados: T.bool('Solo los marcados como guardados'), limite: T.int('Máximo (15 por defecto)') }),
      run: async (ctx, a) => { const rows = await insp.searchInsp(pool, ctx.uid, { query: a.query, tema: a.tema, min_reacciones: a.min_reacciones, orden: a.orden, solo_guardados: a.solo_guardados, limit: a.limite });
        return { total: rows.length, posts: rows.map(r => ({ id: r.id, autor: r.autor, titulo_autor: r.autor_titulo, gancho: r.hook, texto: r.texto.length > 900 ? r.texto.slice(0, 900) + '…' : r.texto, reacciones: r.reacciones, comentarios: r.comentarios, reposts: r.reposts, temas: r.temas, por_que_funciona: r.por_que || undefined, url: r.url || undefined, fuente: r.fuente })),
          aviso: rows.length < 3 ? 'La biblioteca tiene pocos posts para esto: busca en la web ejemplos recientes con mucha interacción y guárdalos con save_inspiration.' : undefined }; } },
    { name: 'get_inspiration', description: 'Un post de la biblioteca completo, por id (para analizarlo o rehacerlo con tu voz).', annotations: RO, inputSchema: obj({ id: T.int('Id') }, ['id']),
      run: async (ctx, a) => { const { rows: [r] } = await pool.query('SELECT * FROM content_inspiration WHERE id=$1 AND user_id=$2', [parseInt(a.id) || 0, ctx.uid]); if (!r) throw new Error('No encontrado'); return r; } },
    { name: 'save_inspiration', description: 'Guarda en la biblioteca un post ajeno que está funcionando (texto completo, autor, métricas reales visibles y por qué crees que funciona). Úsalo después de buscar en la web. No inventes métricas: si no las ves, déjalas en 0.', annotations: W,
      inputSchema: obj({ texto: T.str('Texto completo del post'), autor: T.str('Nombre del autor'), autor_titulo: T.str('Cargo o descripción'), url: T.str('Enlace al post'), reacciones: T.int('Reacciones visibles'), comentarios: T.int('Comentarios'), reposts: T.int('Reposts'), temas: T.arr('Temas'), por_que: T.str('Por qué funciona (gancho, estructura, formato)'), fecha_post: T.str('YYYY-MM-DD') }, ['texto']),
      run: async (ctx, a) => { const r = await insp.addInsp(pool, ctx.uid, Object.assign({}, a, { fuente: 'mcp' })); return { ok: true, id: r.id, gancho: r.hook }; } },
    { name: 'list_hook_patterns', description: 'Patrones de gancho (primera línea) que suelen funcionar, con plantilla y ejemplo en español e inglés. Úsalos como punto de partida y adáptalos a la voz de la persona; no los copies tal cual.', annotations: RO, inputSchema: obj({}), run: async () => insp.HOOKS },
  ];
}

// ── Guías (prompts) ──
const PROMPTS = [
  { name: 'post_desde_lo_que_funciona', description: 'Escribe un post usando tu voz y lo que está funcionando ahora en tu tema.', arguments: [{ name: 'tema', description: 'Tema o idea del post', required: true }],
    texto: a => `Escribe un post de LinkedIn sobre: ${a.tema || '(pregúntame el tema)'}.\n\nPasos:\n1. Llama a get_voice y escribe con esa voz (tono, idioma, audiencia, qué evitar). Si la voz está incompleta, pregúntame lo que falte y guárdalo con update_voice.\n2. Llama a search_inspiration con el tema. Si hay menos de 3 resultados, busca en la web posts recientes de LinkedIn con mucha interacción sobre ese tema, guarda los mejores con save_inspiration (solo métricas que veas de verdad) y úsalos.\n3. Llama a list_hook_patterns y a get_post_performance. Elige 3 ganchos distintos basados en lo que funciona (menciona de qué post o patrón sale cada uno).\n4. Redacta 3 borradores completos (máx. 3000 caracteres, primera línea = gancho, párrafos cortos, un cierre con pregunta o llamado a la acción). No copies frases de los posts de inspiración.\n5. Muéstramelos y deja que yo elija. Crea el elegido con create_draft (con primer comentario si lleva enlace). NO publiques ni programes sin mi confirmación explícita.` },
  { name: 'generar_ganchos', description: 'Encuentra ganchos que funcionan en tu nicho y redacta un borrador de cada uno.', arguments: [{ name: 'tema', description: 'Tema', required: true }],
    texto: a => `Encuentra 3 ganchos que estén funcionando en LinkedIn sobre «${a.tema || 'mi nicho'}» y entrégame un borrador listo de cada uno. Usa get_voice, search_inspiration (y la web si la biblioteca tiene poco; guarda lo que encuentres con save_inspiration) y list_hook_patterns. Dime qué patrón usa cada gancho. No publiques nada.` },
  { name: 'escribir_post_perfecto', description: 'Convierte una idea, nota o texto largo en un post pulido con tu voz.', arguments: [{ name: 'idea', description: 'Idea o texto base', required: true }],
    texto: a => `Convierte esto en un post de LinkedIn con mi voz (usa get_voice):\n\n${a.idea || '(pégame la idea)'}\n\nDame primero 2 versiones con ganchos distintos, explica en una línea por qué cada gancho funciona, y crea la que elija con create_draft. No publiques sin mi confirmación.` },
  { name: 'interpretar_rendimiento', description: 'Explica cómo te fue y qué hacer después.', arguments: [],
    texto: () => 'Llama a get_post_performance y get_profile y explícame en lenguaje simple: qué posts funcionaron, qué tienen en común (gancho, formato, día y hora), qué evitar y qué publicar a continuación. Si hay pocos datos, dilo claramente y dime qué resultados anotar en Nova para poder analizar mejor.' },
];

const INSTRUCCIONES = 'Nova · Contenido de LinkedIn. Antes de escribir lee la voz con get_voice. Para saber qué funciona ahora usa search_inspiration y, si hay poco, busca en la web y guarda con save_inspiration (nunca inventes métricas). Crea siempre borradores con create_draft; programar (schedule_post) y publicar (publish_post) solo con confirmación explícita de la persona en la conversación. Escribe en el idioma de la voz de la persona.\n\nNova · Outreach. Empieza con outreach_overview. Señales: list_signal_agents → get_signal_targets → investiga cada cuenta en la web → report_signals (guarda también las que NO tuvieron señal; nunca inventes ni afirmes sin fuente). Columnas de IA: list_ai_columns → get_ai_column_pending → set_ai_column_values (si no hay dato, «Sin datos»). Emails: find_emails agrega solo los de confianza ≥ 75 % salvo que la persona pida otro valor; confirma antes de lanzar lotes grandes.';

function mount(app, { pool, express, publicarPieza, insp, requireAuth }) {
  init(pool).catch(e => console.error('[mcp] init', e.message));
  const outreach = require('./signalsMcp');
  if (!PROMPTS.some(p => p.name === 'revisar_senales')) PROMPTS.push(...outreach.PROMPTS);
  const tools = buildTools(pool, { publicarPieza, insp }).concat(outreach.buildTools(pool)), byName = Object.fromEntries(tools.map(t => [t.name, t]));
  const urlenc = express.urlencoded({ extended: false, limit: '64kb' });
  const cors = (req, res, next) => { res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id, Accept', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Expose-Headers': 'WWW-Authenticate' }); if (req.method === 'OPTIONS') return res.sendStatus(204); next(); };
  const RL = require('express-rate-limit');
  const rl = RL({ windowMs: 60000, max: 120, standardHeaders: true, legacyHeaders: false, validate: false });
  // Claude llama desde IPs compartidas por muchísima gente: el tope del /mcp es por conexión (token), no por IP.
  const rlMcp = RL({ windowMs: 60000, max: 300, standardHeaders: true, legacyHeaders: false, validate: false, keyGenerator: req => sha(req.headers.authorization || req.ip || 'anon') });
  const PRM = `${API_BASE}/.well-known/oauth-protected-resource`;

  // Metadatos de autorización (RFC 9728 / RFC 8414)
  app.options(['/mcp', '/oauth/*', '/.well-known/*'], cors);
  app.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], cors, (req, res) => res.json({ resource: API_BASE + '/mcp', authorization_servers: [API_BASE], bearer_methods_supported: ['header'], scopes_supported: ['nova'], resource_name: 'Nova · Contenido' }));
  app.get(['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/mcp'], cors, (req, res) => res.json({
    issuer: API_BASE, authorization_endpoint: API_BASE + '/oauth/authorize', token_endpoint: API_BASE + '/oauth/token', registration_endpoint: API_BASE + '/oauth/register',
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['nova'] }));

  // Registro dinámico de clientes (RFC 7591): cada app (Claude, Cursor…) se registra sola.
  app.post('/oauth/register', cors, rl, async (req, res) => {
    try {
      const b = req.body || {}, uris = (Array.isArray(b.redirect_uris) ? b.redirect_uris : []).map(u => S(u, 500)).filter(u => { try { const x = new URL(u); return !/^(javascript|data|file|vbscript):$/i.test(x.protocol) && (x.protocol !== 'http:' || ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname)); } catch (_) { return false; } }).slice(0, 10);
      if (!uris.length) return res.status(400).json({ error: 'invalid_redirect_uri', error_description: 'Se necesita al menos una redirect_uri https (o http en localhost)' });
      const id = 'nv_' + rnd(18), nombre = S(b.client_name, 80) || 'Aplicación MCP';
      await pool.query('INSERT INTO mcp_clients (client_id,nombre,redirect_uris) VALUES ($1,$2,$3::jsonb)', [id, nombre, JSON.stringify(uris)]);
      res.status(201).json({ client_id: id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: nombre, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
    } catch (e) { console.error('[mcp] register', e.message); res.status(500).json({ error: 'server_error' }); }
  });

  const pagina = (titulo, cuerpo) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)} · Nova</title><style>
    *{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F7F8F6;font:14px/20px Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#14211B;padding:16px}
    .c{width:100%;max-width:420px;background:#fff;border:1px solid #E3E8E5;border-radius:14px;padding:24px;box-shadow:0 8px 30px rgba(20,33,27,.08)}h1{font-size:18px;line-height:24px;margin:0 0 4px}p{margin:8px 0;color:#4B5A52}
    ul{margin:10px 0 14px;padding-left:18px;color:#3C4A43}li{margin:4px 0}.b{display:flex;gap:8px;margin-top:16px}button,a.bt{flex:1;height:38px;border-radius:8px;border:1px solid #D9DEDB;background:#fff;font:inherit;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;color:#14211B}
    .p{background:#00804C;border-color:#00804C;color:#fff}.s{font-size:12px;color:#6B7770}.w{background:#FFF6E5;color:#7A4A00;border-radius:8px;padding:8px 10px;font-size:12px;line-height:16px}</style></head><body><div class="c">${cuerpo}</div></body></html>`;
  const noCache = res => res.set({ 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" });
  async function validarAuth(q) {
    if (q.response_type !== 'code') return { error: 'Falta response_type=code' };
    const { rows: [c] } = await pool.query('SELECT * FROM mcp_clients WHERE client_id=$1', [S(q.client_id, 80)]); if (!c) return { error: 'Aplicación no registrada' };
    if (!(c.redirect_uris || []).includes(q.redirect_uri)) return { error: 'La dirección de retorno no coincide con la registrada' };
    if (q.code_challenge_method !== 'S256' || !S(q.code_challenge, 128)) return { error: 'Falta PKCE (code_challenge S256)', c, redirigir: true };
    return { c };
  }
  const volver = (uri, params) => { const u = new URL(uri); Object.entries(params).forEach(([k, v]) => { if (v) u.searchParams.set(k, v); }); return u.toString(); };

  app.get('/oauth/authorize', async (req, res) => {
    noCache(res);
    try {
      const q = req.query, v = await validarAuth(q);
      if (v.error) return v.redirigir ? res.redirect(volver(q.redirect_uri, { error: 'invalid_request', error_description: v.error, state: q.state })) : res.status(400).send(pagina('Error', `<h1>No se pudo conectar</h1><p>${esc(v.error)}</p>`));
      if (!(req.isAuthenticated && req.isAuthenticated())) {
        return res.send(pagina('Inicia sesión', `<h1>Inicia sesión en Nova</h1><p>Para conectar <b>${esc(v.c.nombre)}</b> primero entra a Nova con tu cuenta.</p><div class="b"><a class="bt p" href="${esc(process.env.APP_BASE_URL || 'https://app.novacentrax.com')}" target="_blank" rel="noopener">Abrir Nova</a><a class="bt" href="${esc(req.originalUrl)}">Ya inicié sesión</a></div><p class="s">Después de iniciar sesión en Nova, vuelve aquí y pulsa «Ya inicié sesión».</p>`));
      }
      if (req.user.workspace_id) return res.send(pagina('Solo propietario', `<h1>Solo la cuenta principal</h1><p>Por ahora solo quien creó el espacio de Nova puede conectar Claude. Pídele que lo haga.</p>`));
      req.session.mcpCsrf = rnd(18);
      req.session.save(() => {
        const hid = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'].map(k => q[k] != null ? `<input type="hidden" name="${k}" value="${esc(q[k])}">` : '').join('');
        let host = ''; try { host = new URL(q.redirect_uri).host; } catch (_) {}
        res.send(pagina('Permitir acceso', `<h1>Conectar ${esc(v.c.nombre)} con Nova</h1><p>Entras como <b>${esc(req.user.name || req.user.email)}</b>. Esta aplicación podrá, en tu nombre:</p>
          <ul><li>Leer tu voz, tus borradores, tu calendario y tu rendimiento de LinkedIn</li><li>Crear y editar borradores, y guardar posts de inspiración</li><li>Programar y publicar <b>solo si tú lo confirmas</b> en la conversación</li></ul>
          <p class="w">No podrá ver tus contactos, campañas, finanzas ni mensajes. Puedes quitar el acceso cuando quieras en Nova → Contenido → Claude.</p>
          <form method="post" action="/oauth/authorize">${hid}<input type="hidden" name="csrf" value="${esc(req.session.mcpCsrf)}"><div class="b"><button name="decision" value="deny" type="submit">Cancelar</button><button class="p" name="decision" value="allow" type="submit">Permitir</button></div></form><p class="s">Volverás a ${esc(host)}</p>`));
      });
    } catch (e) { console.error('[mcp] authorize', e.message); res.status(500).send(pagina('Error', '<h1>Error interno</h1>')); }
  });
  app.post('/oauth/authorize', urlenc, async (req, res) => {
    noCache(res);
    try {
      const q = req.body || {}, v = await validarAuth(q);
      if (v.error) return res.status(400).send(pagina('Error', `<h1>No se pudo conectar</h1><p>${esc(v.error)}</p>`));
      if (!(req.isAuthenticated && req.isAuthenticated()) || req.user.workspace_id) return res.status(401).send(pagina('Sesión', '<h1>Sesión no válida</h1><p>Vuelve a empezar desde tu aplicación.</p>'));
      const ok = req.session.mcpCsrf && q.csrf && req.session.mcpCsrf.length === String(q.csrf).length && crypto.timingSafeEqual(Buffer.from(req.session.mcpCsrf), Buffer.from(String(q.csrf)));
      delete req.session.mcpCsrf; if (!ok) return res.status(400).send(pagina('Error', '<h1>Solicitud no válida</h1><p>Vuelve a empezar desde tu aplicación.</p>'));
      if (q.decision !== 'allow') return res.redirect(volver(q.redirect_uri, { error: 'access_denied', state: q.state }));
      const code = rnd(32);
      await pool.query('DELETE FROM mcp_codes WHERE expires_at < NOW()');
      await pool.query('INSERT INTO mcp_codes (code_hash,client_id,user_id,redirect_uri,challenge,expires_at) VALUES ($1,$2,$3,$4,$5,NOW() + INTERVAL \'10 minutes\')', [sha(code), v.c.client_id, req.user.id, q.redirect_uri, S(q.code_challenge, 128)]);
      res.redirect(volver(q.redirect_uri, { code, state: q.state }));
    } catch (e) { console.error('[mcp] authorize post', e.message); res.status(500).send(pagina('Error', '<h1>Error interno</h1>')); }
  });

  async function emitir(client, userId) {
    const at = rnd(32), rt = rnd(32);
    await pool.query(`INSERT INTO mcp_tokens (access_hash,refresh_hash,client_id,client_name,user_id,expires_at,refresh_expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [sha(at), sha(rt), client.client_id, client.nombre, userId, new Date(Date.now() + ACCESS_MS), new Date(Date.now() + REFRESH_MS)]);
    return { access_token: at, token_type: 'Bearer', expires_in: Math.floor(ACCESS_MS / 1000), refresh_token: rt, scope: 'nova' };
  }
  app.post('/oauth/token', cors, rl, urlenc, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const err = (e, d, s) => res.status(s || 400).json({ error: e, error_description: d });
    try {
      const b = req.body || {}, { rows: [c] } = await pool.query('SELECT * FROM mcp_clients WHERE client_id=$1', [S(b.client_id, 80)]); if (!c) return err('invalid_client', 'Aplicación no registrada', 401);
      if (b.grant_type === 'authorization_code') {
        const { rows: [k] } = await pool.query('DELETE FROM mcp_codes WHERE code_hash=$1 RETURNING *', [sha(b.code || '')]);   // un solo uso
        if (!k || new Date(k.expires_at) < new Date() || k.client_id !== c.client_id) return err('invalid_grant', 'Código inválido o vencido');
        if (b.redirect_uri !== k.redirect_uri) return err('invalid_grant', 'redirect_uri no coincide');
        if (crypto.createHash('sha256').update(String(b.code_verifier || '')).digest('base64url') !== k.challenge) return err('invalid_grant', 'PKCE no coincide');
        return res.json(await emitir(c, k.user_id));
      }
      if (b.grant_type === 'refresh_token') {
        const { rows: [t] } = await pool.query('DELETE FROM mcp_tokens WHERE refresh_hash=$1 AND NOT revoked AND refresh_expires_at > NOW() AND client_id=$2 RETURNING user_id', [sha(b.refresh_token || ''), c.client_id]);
        if (!t) return err('invalid_grant', 'refresh_token inválido o vencido'); return res.json(await emitir(c, t.user_id));
      }
      err('unsupported_grant_type', 'Solo authorization_code y refresh_token');
    } catch (e) { console.error('[mcp] token', e.message); err('server_error', 'Error interno', 500); }
  });

  // ── Endpoint MCP ──
  const noAuth = res => res.status(401).set('WWW-Authenticate', `Bearer resource_metadata="${PRM}"`).json({ error: 'unauthorized', error_description: 'Conecta tu cuenta de Nova para usar este servidor.' });
  async function contexto(req) {
    const m = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i); if (!m) return null;
    const { rows: [t] } = await pool.query(`UPDATE mcp_tokens SET last_used_at=NOW() WHERE access_hash=$1 AND NOT revoked AND expires_at > NOW() RETURNING user_id`, [sha(m[1].trim())]); if (!t) return null;
    const { rows: [u] } = await pool.query('SELECT id, name, email, workspace_id FROM users WHERE id=$1', [t.user_id]); if (!u || u.workspace_id) return null;
    return { userId: u.id, uid: u.id, name: u.name || u.email };
  }
  const ok = (id, result) => ({ jsonrpc: '2.0', id, result }), fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  async function manejar(msg, ctx) {
    const { id, method } = msg, p = msg.params || {};
    if (id === undefined) return null;   // notificación
    switch (method) {
      case 'initialize': return ok(id, { protocolVersion: VERSIONES.includes(p.protocolVersion) ? p.protocolVersion : VERSIONES[0], capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } }, serverInfo: { name: 'nova-contenido', title: 'Nova · Contenido y Outreach', version: '1.1.0' }, instructions: INSTRUCCIONES });
      case 'ping': return ok(id, {});
      case 'tools/list': return ok(id, { tools: tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
      case 'tools/call': {
        const t = byName[p.name]; if (!t) return fail(id, -32602, 'Herramienta desconocida: ' + p.name);
        try { const r = await t.run(ctx, p.arguments || {}); return ok(id, { content: [{ type: 'text', text: JSON.stringify(r, null, 1) }] }); }
        catch (e) { return ok(id, { content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true }); }
      }
      case 'prompts/list': return ok(id, { prompts: PROMPTS.map(({ name, description, arguments: a }) => ({ name, description, arguments: a })) });
      case 'prompts/get': {
        const pr = PROMPTS.find(x => x.name === p.name); if (!pr) return fail(id, -32602, 'Guía desconocida: ' + p.name);
        return ok(id, { description: pr.description, messages: [{ role: 'user', content: { type: 'text', text: pr.texto(p.arguments || {}) } }] });
      }
      case 'resources/list': return ok(id, { resources: [] });
      case 'resources/templates/list': return ok(id, { resourceTemplates: [] });
      default: return fail(id, -32601, 'Método no soportado: ' + method);
    }
  }
  app.post('/mcp', cors, rlMcp, async (req, res) => {
    try {
      const ctx = await contexto(req); if (!ctx) return noAuth(res);
      const b = req.body; if (!b || typeof b !== 'object') return res.status(400).json(fail(null, -32700, 'JSON no válido'));
      const lote = Array.isArray(b), msgs = lote ? b : [b], out = (await Promise.all(msgs.map(m => manejar(m, ctx)))).filter(Boolean);
      if (!out.length) return res.sendStatus(202); res.json(lote ? out : out[0]);
    } catch (e) { console.error('[mcp] rpc', e.message); res.status(500).json(fail(null, -32603, 'Error interno')); }
  });
  app.get('/mcp', cors, (req, res) => res.status(405).set('Allow', 'POST').json({ error: 'Este servidor responde por POST (Streamable HTTP, sin sesión).' }));
  app.delete('/mcp', cors, (req, res) => res.sendStatus(204));

  // ── Para la pantalla de Nova: dirección del servidor y apps con acceso (se pueden revocar) ──
  app.get('/api/content/mcp', requireAuth, async (req, res) => {
    const { rows } = await pool.query(`SELECT id, client_name, created_at, last_used_at, expires_at FROM mcp_tokens WHERE user_id=$1 AND NOT revoked AND refresh_expires_at > NOW() ORDER BY id DESC`, [req.user.id]);
    res.json({ url: API_BASE + '/mcp', apps: rows, herramientas: tools.map(t => ({ nombre: t.name, descripcion: t.description, escritura: !t.annotations.readOnlyHint, modulo: t.modulo || 'contenido' })), guias: PROMPTS.map(p => ({ nombre: p.name, descripcion: p.description, modulo: ['revisar_senales', 'enriquecer_columna', 'buscar_emails'].includes(p.name) ? 'outreach' : 'contenido' })) });
  });
  app.delete('/api/content/mcp/:id', requireAuth, async (req, res) => { await pool.query('UPDATE mcp_tokens SET revoked=TRUE WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]); res.json({ ok: true }); });
}

module.exports = { mount, init, _t: { buildTools, PROMPTS } };

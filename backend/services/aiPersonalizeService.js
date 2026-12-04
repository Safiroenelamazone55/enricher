// ─────────────────────────────────────────────────────────────────────
// AI Personalize Service — el diferenciador premium (Fable 5 + Haiku)
//
// Ruteo por valor (disciplina de costo):
//   · tier 'alto'    → claude-fable-5  (investiga a fondo + copy premium;
//                       effort high, thinking siempre on, refusal fallbacks a Opus)
//   · tier 'volumen' → claude-haiku-4-5 (rápido y barato; SIN effort — Haiku lo rechaza)
//
// Genera un borrador estructurado {asunto, cuerpo, notas} anclado en los datos
// reales del contacto/empresa (y en el ángulo base del paso si existe). Se guarda
// en lm_ai_drafts con status='draft' — Jenny revisa/edita y aprueba; el motor de
// envío solo usa borradores 'approved'. Presupuesto mensual en USD por workspace.
//
// Requiere ANTHROPIC_API_KEY en el entorno. Cola en memoria con concurrencia 1.
// ─────────────────────────────────────────────────────────────────────

const MODEL_HIGH   = 'claude-fable-5';
const MODEL_VOLUME = 'claude-haiku-4-5';

// Precios por 1M tokens (input / output) — para estimar costo y el presupuesto.
const RATES = {
  'claude-fable-5':   { in: 10, out: 50 },
  'claude-opus-4-8':  { in: 5,  out: 25 },
  'claude-haiku-4-5': { in: 1,  out: 5 },
};

const _queue = [];
const _queued = new Set();        // dedupe por `${contactId}:${stepId}`
let _working = false;

function queueSize() { return _queue.length + (_working ? 1 : 0); }

function _key(contactId, stepId) { return `${contactId}:${stepId || 0}`; }

function queuePersonalize(pool, userId, items) {
  // items: [{ contactId, stepId, sequenceId, tier }]
  let added = 0;
  for (const it of items) {
    const k = _key(it.contactId, it.stepId);
    if (_queued.has(k)) continue;
    _queued.add(k);
    _queue.push({ userId, ...it });
    added++;
  }
  if (added && !_working) _drain(pool).catch(e => console.warn('[ai-personalize] drain:', e.message));
  return { queued: added, pending: queueSize() };
}

async function _drain(pool) {
  _working = true;
  try {
    while (_queue.length) {
      const job = _queue.shift();
      try { await _personalizeOne(pool, job); }
      catch (e) { console.warn(`[ai-personalize] contacto ${job.contactId}:`, e.message); }
      finally { _queued.delete(_key(job.contactId, job.stepId)); }
    }
  } finally { _working = false; }
}

// Gasto del mes en curso (para el presupuesto).
async function _spentThisMonth(pool, userId) {
  const { rows: [r] } = await pool.query(
    `SELECT COALESCE(SUM(cost_usd),0)::float AS spent FROM lm_ai_drafts
      WHERE user_id=$1 AND date_trunc('month', created_at) = date_trunc('month', NOW())`,
    [userId]
  );
  return r.spent || 0;
}

async function getSettings(pool, userId) {
  const { rows } = await pool.query(`SELECT * FROM lm_ai_settings WHERE user_id=$1`, [userId]);
  const s = rows[0] || {
    user_id: userId, enabled: true, monthly_budget_usd: 20,
    model_high: MODEL_HIGH, model_volume: MODEL_VOLUME, idioma: 'auto',
  };
  s.spent_month = await _spentThisMonth(pool, userId);
  return s;
}

// Decide el tier de un contacto si no viene explícito (cuenta de alto valor).
function _autoTier(c) {
  const tier = (c.target_tier || '').toLowerCase();
  const prio = (c.contact_priority || '').toLowerCase();
  if (/(tier\s*1|alto|high|a\b|estratég|priorit)/.test(tier + ' ' + prio)) return 'alto';
  return 'volumen';
}

async function _personalizeOne(pool, job) {
  const { userId, contactId, stepId, sequenceId } = job;
  const cfg = await getSettings(pool, userId);
  if (cfg.enabled === false) throw new Error('IA desactivada en configuración');

  // Presupuesto: si ya se pasó, no gastar más.
  if (cfg.spent_month >= Number(cfg.monthly_budget_usd)) {
    await _saveError(pool, userId, contactId, stepId, sequenceId,
      `Presupuesto mensual agotado ($${cfg.monthly_budget_usd})`);
    return;
  }

  const { rows: [c] } = await pool.query(`
    SELECT k.id, k.nombre, k.apellido, k.email, k.cargo, k.seniority, k.departamento,
           k.empresa_nombre, k.ciudad, k.pais, k.linkedin, co.target_tier, k.contact_priority,
           k.buyer_role, co.nombre AS company_nombre, co.industria, co.tamano, co.website,
           co.descripcion, co.tecnologias, co.funding, co.pais AS company_pais
      FROM lm_contacts k
      LEFT JOIN lm_companies co ON co.id = k.company_id
     WHERE k.id=$1 AND k.user_id=$2
  `, [contactId, userId]);
  if (!c) return;

  const tier  = job.tier || _autoTier(c);
  const model = tier === 'alto' ? (cfg.model_high || MODEL_HIGH) : (cfg.model_volume || MODEL_VOLUME);

  // Ángulo base: reutiliza el paso de la secuencia (oferta real de Jenny) si existe.
  let baseAsunto = '', baseCuerpo = '';
  if (stepId) {
    const { rows: [st] } = await pool.query(
      `SELECT titulo, plantilla FROM sequence_steps WHERE id=$1`, [stepId]);
    if (st) { baseAsunto = st.titulo || ''; baseCuerpo = st.plantilla || ''; }
  }

  const result = await _callModel(model, tier, cfg, c, baseAsunto, baseCuerpo);

  const rate = RATES[result.servedModel] || RATES[model] || { in: 1, out: 5 };
  const cost = (result.inputTokens * rate.in + result.outputTokens * rate.out) / 1e6;

  await pool.query(`
    INSERT INTO lm_ai_drafts
      (user_id, contact_id, step_id, sequence_id, tier, model, asunto, cuerpo, research_notes,
       input_tokens, output_tokens, cost_usd, status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft')
  `, [userId, contactId, stepId || null, sequenceId || null, tier, result.servedModel || model,
      result.asunto, result.cuerpo, result.notas,
      result.inputTokens, result.outputTokens, cost]);
  console.log(`[ai-personalize] ${c.nombre} ${c.apellido} · ${tier}/${result.servedModel} · $${cost.toFixed(4)}`);
}

async function _saveError(pool, userId, contactId, stepId, sequenceId, msg) {
  await pool.query(`
    INSERT INTO lm_ai_drafts (user_id, contact_id, step_id, sequence_id, status, error)
    VALUES ($1,$2,$3,$4,'discarded',$5)
  `, [userId, contactId, stepId || null, sequenceId || null, msg.slice(0, 400)]);
}

function _contactFacts(c) {
  const L = [];
  const add = (k, v) => { if (v) L.push(`${k}: ${v}`); };
  add('Nombre', [c.nombre, c.apellido].filter(Boolean).join(' '));
  add('Cargo', c.cargo); add('Seniority', c.seniority); add('Departamento', c.departamento);
  add('Rol de compra', c.buyer_role);
  add('Empresa', c.company_nombre || c.empresa_nombre);
  add('Industria', c.industria); add('Tamaño', c.tamano);
  add('Ubicación', [c.ciudad, c.pais || c.company_pais].filter(Boolean).join(', '));
  add('Web', c.website);
  add('Descripción empresa', c.descripcion);
  add('Tecnologías', c.tecnologias); add('Funding', c.funding);
  return L.join('\n');
}

// Extrae el primer objeto JSON de un texto (tolera fences ```json o texto alrededor).
function _extractJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) return s.slice(a, b + 1);
  return s;
}

function _sumUsage(u) {
  return {
    in: (u?.input_tokens || 0) + (u?.cache_read_input_tokens || 0) + (u?.cache_creation_input_tokens || 0),
    out: u?.output_tokens || 0,
  };
}

async function _callModel(model, tier, cfg, contact, baseAsunto, baseCuerpo) {
  let Anthropic;
  try { Anthropic = require('@anthropic-ai/sdk'); }
  catch { throw new Error('Falta @anthropic-ai/sdk (npm install en backend)'); }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta ANTHROPIC_API_KEY en el entorno');
  const client = new Anthropic();

  const idioma = cfg.idioma && cfg.idioma !== 'auto'
    ? `Escribe SIEMPRE en ${cfg.idioma}.`
    : 'Escribe en el idioma apropiado para el contacto (español para LATAM/España; inglés en otros casos), salvo señal clara de otro idioma.';

  // Solo el tier ALTO investiga en internet (Fable) — el volumen se ancla en los
  // datos importados para mantenerlo barato.
  const useWeb = tier === 'alto';

  const system =
    `Eres un SDR experto en cold outreach B2B. Escribes emails breves, humanos y personalizados que consiguen respuesta. ` +
    `${idioma} Prohibido: relleno, adulación genérica, "espero que estés bien", promesas vagas, más de ~120 palabras en el cuerpo. ` +
    `Ancla la personalización en datos concretos y verificables del contacto/empresa. Un solo CTA claro y de baja fricción. Sin placeholders tipo {{...}}: usa datos reales. ` +
    (useWeb
      ? `Antes de escribir, INVESTIGA en internet (web_search) la empresa y a la persona: noticias recientes, iniciativas, stack, señales de crecimiento — y úsalo como gancho concreto. No inventes datos: si no encuentras algo verificable, usa lo que ya tienes. `
      : ``) +
    `Devuelve ÚNICAMENTE un objeto JSON válido, sin texto ni fences alrededor, con esta forma exacta: ` +
    `{"asunto": "...", "cuerpo": "...", "notas": "..."} — notas = 1-2 frases de en qué te basaste (cita la señal encontrada).`;

  const base = (baseAsunto || baseCuerpo)
    ? `\n\nÁNGULO/OFERTA BASE (personalízala, no la cites literal):\nAsunto base: ${baseAsunto}\nCuerpo base: ${baseCuerpo}`
    : '\n\nNo hay ángulo base: propón uno relevante para el cargo y la industria.';

  const user =
    `Contacto a personalizar:\n${_contactFacts(contact)}${base}\n\nEscribe el email listo para enviar a esta persona.`;

  const isFable = (model === 'claude-fable-5' || model === 'claude-mythos-5');
  const baseReq = { model, max_tokens: 2500, system };
  if (useWeb) baseReq.tools = [{ type: 'web_search_20260209', name: 'web_search', max_uses: 4 }];
  if (isFable) {
    // Fable 5: thinking siempre on (omitir el parámetro), effort en output_config,
    // y refusal fallbacks a Opus 4.8 por defecto (opt-in).
    baseReq.output_config = { effort: 'high' };
    baseReq.betas = ['server-side-fallback-2026-06-01'];
    baseReq.fallbacks = [{ model: 'claude-opus-4-8' }];
  }
  const send = req => isFable ? client.beta.messages.create(req) : client.messages.create(req);

  // Bucle por si el web_search server-side pausa el turno (pause_turn).
  let messages = [{ role: 'user', content: user }];
  let totalIn = 0, totalOut = 0, resp;
  for (let i = 0; i < 6; i++) {
    resp = await send({ ...baseReq, messages });
    const u = _sumUsage(resp.usage); totalIn += u.in; totalOut += u.out;
    if (resp.stop_reason === 'refusal') {
      throw new Error('El modelo rechazó la solicitud (safety): ' + (resp.stop_details?.category || ''));
    }
    if (resp.stop_reason === 'pause_turn') { messages = [...messages, { role: 'assistant', content: resp.content }]; continue; }
    break;
  }

  const texts = (resp.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  let parsed = { asunto: '', cuerpo: '', notas: '' };
  try { parsed = JSON.parse(_extractJson(texts)); } catch { parsed.cuerpo = texts; }

  return {
    asunto: String(parsed.asunto || '').slice(0, 300),
    cuerpo: String(parsed.cuerpo || '').slice(0, 4000),
    notas:  String(parsed.notas || '').slice(0, 600),
    inputTokens:  totalIn,
    outputTokens: totalOut,
    servedModel:  resp.model || model,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Comentario de LinkedIn — generación en el momento (sin cola)
//
// Jenny pega la publicación en la tarea y la IA redacta el comentario con la
// INSTRUCCIÓN del paso (sequence_steps.plantilla, que para accion='comentario'
// deja de ser una plantilla de mensaje y pasa a ser el prompt). Devuelve el
// texto al instante: ella copia, pega en LinkedIn y marca la tarea como hecha.
//
// No usa web_search (la publicación ya viene pegada) y el max_tokens es bajo,
// así que aunque caiga en el modelo "alto" el costo por comentario es mínimo.
// Se registra en lm_ai_drafts con status='comment' para que el presupuesto
// mensual siga siendo honesto, sin ensuciar la bandeja de borradores.
// ─────────────────────────────────────────────────────────────────────
// Arma la instrucción para copiar (no llama a ninguna IA): contacto de Nova o, si aún no está guardado, nombre y titular leídos de LinkedIn.
async function promptComentario(pool, userId, { contactId, sequenceId, clienteId, prompt, post, identidadIncluida, nombre, titular, respuesta, estilo, contexto }) {
  let c = null;
  if (contactId) ({ rows: [c] } = await pool.query(`
    SELECT k.id, k.nombre, k.apellido, k.cargo, k.seniority, k.departamento, k.empresa_nombre, k.ciudad, k.pais, k.linkedin, co.target_tier,
           k.contact_priority, k.buyer_role, k.outbound_client_id, co.nombre AS company_nombre, co.industria, co.tamano, co.website,
           co.descripcion, co.tecnologias, co.funding, co.pais AS company_pais
      FROM lm_contacts k LEFT JOIN lm_companies co ON co.id = k.company_id WHERE k.id=$1 AND k.user_id=$2`, [contactId, userId]));
  const { rows: [yo] } = await pool.query(`SELECT li_cargo, li_empresa, li_que_hace, li_estilo, nombre FROM outbound_clients
     WHERE user_id=$1 AND id = COALESCE($2::int, $3::int, (SELECT outbound_client_id FROM sequences WHERE id=$4))`, [userId, clienteId || null, (c && c.outbound_client_id) || null, sequenceId || null]);
  // La instrucción del paso puede traer variables ({{nombre}}, {% if %}): se rellenan con los datos del contacto.
  if (c && /\{[{%]/.test(prompt || '')) {
    const se = require('./sendEngine');
    prompt = se.renderTemplate(prompt, await se.attachCustom(pool, { ...c, contact_id: c.id, user_id: userId }, userId));
  }
  const autor = c ? _contactFacts(c) : [nombre && 'Nombre: ' + nombre, titular && 'Titular: ' + titular].filter(Boolean).join('\n');
  const previos = await _comentariosPrevios(pool, userId, c && c.id);
  return { texto: instruccionComentario({ yo, prompt, autor, post, identidadIncluida, respuesta, estilo, previos, contexto }), sin_identidad: !identidadIncluida && !(yo && (yo.li_cargo || yo.li_empresa || yo.li_que_hace)) };
}

async function generateComment(pool, userId, { contactId, stepId, sequenceId, prompt, post, identidadIncluida, respuesta, estilo }) {
  const cfg = await getSettings(pool, userId);
  if (cfg.enabled === false) throw new Error('IA desactivada en configuración');
  if (cfg.spent_month >= Number(cfg.monthly_budget_usd)) {
    throw new Error(`Presupuesto mensual agotado ($${cfg.monthly_budget_usd}). Súbelo en Configuración → IA.`);
  }
  const texto = String(post || '').trim();
  if (!texto && !limpiaRespuesta(respuesta)) throw new Error('Pega la publicación de LinkedIn primero');

  const { rows: [c] } = await pool.query(`
    SELECT k.id, k.nombre, k.apellido, k.cargo, k.seniority, k.departamento,
           k.empresa_nombre, k.ciudad, k.pais, k.linkedin, co.target_tier, k.contact_priority,
           k.buyer_role, k.outbound_client_id, co.nombre AS company_nombre, co.industria,
           co.tamano, co.website, co.descripcion, co.tecnologias, co.funding, co.pais AS company_pais
      FROM lm_contacts k
      LEFT JOIN lm_companies co ON co.id = k.company_id
     WHERE k.id=$1 AND k.user_id=$2
  `, [contactId, userId]);
  if (!c) throw new Error('Contacto no encontrado');

  // QUIÉN escribe el comentario: el perfil de LinkedIn del cliente outbound. Cada cliente
  // tiene el suyo, así que la identidad se configura una vez en su ficha y no se repite en
  // cada paso. Se busca por el cliente del contacto y, si no lo tiene, por el de la secuencia.
  const { rows: [yo] } = await pool.query(`
    SELECT li_cargo, li_empresa, li_que_hace, li_estilo, nombre FROM outbound_clients
     WHERE user_id=$1 AND id = COALESCE($2::int, (SELECT outbound_client_id FROM sequences WHERE id=$3))
  `, [userId, c.outbound_client_id || null, sequenceId || null]);

  const tier  = _autoTier(c);
  const model = tier === 'alto' ? (cfg.model_high || MODEL_HIGH) : (cfg.model_volume || MODEL_VOLUME);
  const memoria = { voz: yo && yo.li_estilo, previos: await _comentariosPrevios(pool, userId, c.id) };
  const r = await _callComment(model, cfg, c, identidadIncluida ? null : yo, prompt, texto, identidadIncluida, respuesta, estilo, memoria);

  const rate = RATES[r.servedModel] || RATES[model] || { in: 1, out: 5 };
  const cost = (r.inputTokens * rate.in + r.outputTokens * rate.out) / 1e6;

  const { rows: [row] } = await pool.query(`
    INSERT INTO lm_ai_drafts
      (user_id, contact_id, step_id, sequence_id, tier, model, asunto, cuerpo,
       input_tokens, output_tokens, cost_usd, status)
    VALUES ($1,$2,$3,$4,$5,$6,'Comentario LinkedIn',$7,$8,$9,$10,'comment')
    RETURNING id
  `, [userId, contactId, stepId || null, sequenceId || null, tier, r.servedModel || model,
      r.comentario, r.inputTokens, r.outputTokens, cost]);

  return { id: row.id, comentario: r.comentario, idioma: r.idioma, traduccion_es: r.traduccion, opciones: r.opciones,
           sin_identidad: !(yo && (yo.li_cargo || yo.li_empresa)),
           model: r.servedModel || model, cost_usd: cost,
           spent_month: cfg.spent_month + cost, monthly_budget_usd: Number(cfg.monthly_budget_usd) };
}

const IDIOMA_COMENTARIO =
  'Escribe el comentario en el MISMO idioma de la publicación, siempre. Si el post está en ' +
  'inglés, el comentario va en inglés; si está en catalán, en catalán. No mezcles idiomas ' +
  'ni traduzcas el post.';
// Reglas de la casa (valen para cualquier campaña), compartidas por la IA de Nova y la instrucción para copiar en otra IA.
// La instrucción del paso aporta el CONTEXTO (por qué se comenta), no el tema.
const REGLAS_COMENTARIO =
  `Escribes comentarios en publicaciones de LinkedIn en nombre de un profesional. ${IDIOMA_COMENTARIO} ` +
  `El objetivo es acercarse al autor de forma natural, que te note. NO es demostrar experiencia, ` +
  `ni dar cátedra, ni vender.\n\n` +
  `REGLA PRINCIPAL: el comentario se adapta a LO QUE ES la publicación, nunca al revés. ` +
  `Si es un logro o una buena noticia, felicita por algo concreto de lo que consiguió. ` +
  `Si es una opinión, opina de verdad (puedes estar de acuerdo o no). ` +
  `Si cuenta un problema, un aprendizaje o un dato, reacciona a eso. ` +
  `Si es personal, responde como persona. ` +
  `Nunca metas a la fuerza un tema del sector o del trabajo de quien comenta: si la publicación ` +
  `no va de eso, el comentario tampoco.\n\n` +
  `LONGITUD: UNA sola frase. Dos únicamente si la primera queda coja — nunca más. Apunta a 25 palabras.\n\n` +
  `TONO: como escribe una persona real, no una marca. Directo, natural, sin rodeos ni preámbulos. ` +
  `Nada de estructura de ensayo, de "En mi experiencia..." de relleno, ni de sonar a plantilla.\n\n` +
  `PROHIBIDO: elogios vacíos sin decir de qué ("¡Gran post!", "Totalmente de acuerdo", "Muy interesante"), ` +
  `resumir o repetir lo que ya dijo el autor, vender, mencionar productos, servicios o herramientas, ` +
  `pedir una llamada o un café, hashtags, emojis, y cualquier placeholder tipo {{...}}.`;

// Identidad del perfil desde el que se comenta (ficha del cliente outbound). Sin ella el modelo se inventa un rol, así que se le
// dice explícitamente que no lo haga. Si el prompt ya trae el bloque (lo compone el frontend), no se antepone otra vez.
function _bloqueYo(yo, identidadIncluida) {
  return identidadIncluida ? ''
    : (yo && (yo.li_cargo || yo.li_empresa || yo.li_que_hace))
    ? `QUIÉN SOY (el perfil de LinkedIn desde el que comento):\n` +
      [['Cargo', yo.li_cargo], ['Empresa', yo.li_empresa], ['A qué se dedica', yo.li_que_hace]]
        .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n') +
      `\nEscribes como esa persona. NO digas dentro del comentario quién eres ni a qué te dedicas: ` +
      `mi perfil está a un clic. Y precisamente porque mi perfil ya deja claro a qué se dedica mi ` +
      `empresa, el comentario NO debe sonar a que vengo a colocar mi solución — escribo como quien ` +
      `opina, no como quien vende. No te inventes credenciales, cifras, clientes ni anécdotas mías.`
    : `QUIÉN SOY: no está configurada la identidad del perfil desde el que comento. ` +
      `Escribe sin atribuirte ningún cargo, empresa ni experiencia: reacciona a la publicación ` +
      `como lector, sin inventarte quién eres.`;
}

// Responder debajo del comentario que dejó la persona (en su publicación o en la de otro).
const MODO_RESPUESTA =
  'MODO RESPUESTA (si algo de arriba lo contradice, manda esto): no comento la publicación; RESPONDO debajo del comentario ' +
  'que esta persona dejó en ella. La instrucción anterior orienta el tono y el objetivo, pero esta persona es quien comentó, ' +
  'no necesariamente quien publicó. Responde a lo que ELLA dijo; la publicación es solo contexto. Escribe en el idioma de ' +
  'su comentario. No empieces con su nombre: LinkedIn ya la etiqueta al pulsar «Responder». Si su comentario es corto o ' +
  'ligero, la respuesta también.';
function limpiaRespuesta(r) {
  const comentario = String((r && r.comentario) || '').trim().slice(0, 3000);
  return comentario ? { comentario, autor_post: String(r.autor_post || '').trim().slice(0, 200) } : null;
}
// Enfoque (qué hace el comentario) y tono (cómo suena), elegidos al copiar o generar.
const ENFOQUES = {
  pregunta: 'Que sea (o termine en) una pregunta genuina y concreta sobre algo de lo que dijo, fácil de contestar.',
  aportar: 'Suma algo útil: un ángulo, un matiz o una consecuencia práctica que el texto no dice, sin dar cátedra ni inventar datos.',
  felicitar: 'Felicita por algo concreto de lo que cuenta.',
  acuerdo: 'Coincide con una idea concreta y di en pocas palabras por qué.',
  matizar: 'Discrepa o matiza con respeto una idea concreta, sin sonar a corrección.',
  agradecer: 'Agradece algo concreto de lo que compartió y por qué te sirve.',
};
const TONOS = {
  cercano: 'Cercano y cálido, de tú a tú.',
  carismatico: 'Con chispa y seguridad: una frase con personalidad, que se recuerde, sin exagerar ni adular.',
  directo: 'Directo y sobrio, sin adornos.',
  humor: 'Con un toque de humor ligero y respetuoso; nunca sarcasmo ni bromas sobre la persona.',
};
const LARGOS = { corto: 'Muy corto: una sola frase de 12 palabras como máximo.', desarrollado: 'Dos o tres frases (55 palabras como máximo), sin convertirlo en un ensayo.' };
const EMOJIS = { uno: 'Puedes usar un emoji como mucho, solo si sale natural.' };
function _bloqueEstilo(estilo) {
  const x = estilo || {};
  const lin = [['Enfoque', ENFOQUES[x.enfoque]], ['Tono', TONOS[x.tono]], ['Largo', LARGOS[x.largo]], ['Emojis', EMOJIS[x.emoji]]].filter(([, v]) => v).map(([k, v]) => '· ' + k + ': ' + v);
  return lin.length ? 'ELEGIDO PARA ESTE COMENTARIO (si la instrucción de arriba dice otra cosa, manda esto):\n' + lin.join('\n') + '\n\n' : '';
}
const _numOpciones = estilo => (estilo && Number(estilo.opciones) === 3) ? 3 : 1;
// «Mi voz» del cliente y lo que ya le comenté a esta persona (para no repetirme).
function _bloqueMemoria({ voz, previos }) {
  const v = String(voz || '').trim().slice(0, 1500);
  return (v ? 'MI FORMA DE ESCRIBIR (respétala en este comentario):\n' + v + '\n\n' : '') +
    (previos && previos.length ? 'COMENTARIOS QUE YA LE DEJÉ A ESTA PERSONA (no repitas su arranque, su idea ni su estructura):\n' + previos.map(p => '· ' + p).join('\n') + '\n\n' : '');
}
// Un registro de comentario por contacto y día: lo último que se copió es lo que vale.
async function anotarComentario(pool, userId, contactId, detalle) {
  const { rows: [k] } = await pool.query(`SELECT outbound_client_id FROM lm_contacts WHERE id=$1 AND user_id=$2`, [contactId, userId]);
  if (!k) return null;
  const nota = '💬 Comentario en LinkedIn' + detalle;
  const { rows: [prev] } = await pool.query(`SELECT id FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo='comentario_li' AND fecha::date = CURRENT_DATE ORDER BY id DESC LIMIT 1`, [userId, contactId]);
  if (prev) { await pool.query(`UPDATE activities SET nota=$1, fecha=NOW() WHERE id=$2`, [nota, prev.id]); return { id: prev.id, updated: true }; }
  const { rows: [ins] } = await pool.query(`INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,$3,'comentario_li','linkedin',$4,NOW(),'hecha') RETURNING id`, [userId, contactId, k.outbound_client_id || null, nota]);
  return { id: ins.id };
}
const NOMBRES_ESTILO = { enfoque: { pregunta: 'Pregunta', aportar: 'Aportar', felicitar: 'Felicitar', acuerdo: 'De acuerdo', matizar: 'Matizar', agradecer: 'Agradecer' }, tono: { cercano: 'Cercano', carismatico: 'Carismático', directo: 'Directo', humor: 'Con humor' }, largo: { corto: 'Muy corto', desarrollado: '2–3 frases' } };
// Al copiar la instrucción se da por usada: queda en la ficha sobre qué se comentó y cómo, sin pegar nada de vuelta.
function anotarInstruccion(pool, userId, contactId, { post, respuesta, estilo }) {
  const r = limpiaRespuesta(respuesta), x = estilo || {};
  const corto = t => { const l = String(t || '').replace(/\s+/g, ' ').trim(); return l.length > 160 ? l.slice(0, 157) + '…' : l; };
  const como = [['Enfoque', 'enfoque'], ['Tono', 'tono'], ['Largo', 'largo']].map(([n, k]) => NOMBRES_ESTILO[k][x[k]] && n + ': ' + NOMBRES_ESTILO[k][x[k]]).filter(Boolean);
  return anotarComentario(pool, userId, contactId, ' · ' + [r ? 'respuesta a su comentario «' + corto(r.comentario) + '»' : 'sobre «' + corto(post) + '»', ...como].join(' · '));
}
async function _comentariosPrevios(pool, userId, contactId) {
  if (!contactId) return [];
  const { rows } = await pool.query(`SELECT nota FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo='comentario_li' AND fecha::date < CURRENT_DATE ORDER BY fecha DESC LIMIT 4`, [userId, contactId]);
  return rows.map(r => String(r.nota || '').replace(/^.*?Comentario en LinkedIn(?::| ·)\s*/, '').replace(/\s+/g, ' ').slice(0, 300)).filter(Boolean);
}
// Cuerpo de la petición (instrucción + persona + publicación), igual para la IA de Nova y para copiar en otra.
// Lo que la IA no puede saber por el texto: cuánto tiene y si la persona solo la compartió.
function _bloqueContexto(x, esRespuesta) {
  const l = [], d = Number(x && x.dias);
  if (x && x.dias != null && d > 60) {
    const n = d >= 365 ? Math.floor(d / 365) : Math.floor(d / 30), u = d >= 365 ? (n === 1 ? 'año' : 'años') : 'meses';
    l.push(`· ${esRespuesta ? 'Su comentario' : 'La publicación'} tiene aproximadamente ${n} ${u}. No la trates como una novedad: nada de felicitar por algo de entonces como si acabara de pasar, ni des por hecho que las cifras o la situación siguen igual.`);
  }
  if (x && x.compartida && !esRespuesta) {
    const de = String(x.de || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    l.push(`· La persona a quien comento NO escribió este texto: solo compartió la publicación${de ? ' de ' + de : ' de otro'}. No hables como si fuera su redacción.`);
  }
  return l.length ? `SOBRE LA FECHA Y EL ORIGEN (manda sobre cualquier otra indicación):\n${l.join('\n')}\n\n` : '';
}
function _pedidoComentario({ prompt, autor, post, respuesta, estilo, voz, previos, contexto }) {
  const instr = `INSTRUCCIÓN PARA ESTE COMENTARIO:\n${String(prompt || '').trim() || '(sin instrucción específica: comenta de forma natural y relevante)'}\n\n`;
  const pub = String(post || '').trim().slice(0, 8000), r = limpiaRespuesta(respuesta);
  if (!r) return instr + _bloqueMemoria({ voz, previos }) + _bloqueEstilo(estilo) + _bloqueContexto(contexto, false) + (autor ? `AUTOR DE LA PUBLICACIÓN (a quien le comento):\n${autor}\n\n` : '') + `PUBLICACIÓN:\n"""\n${pub}\n"""\n\n`;
  return instr + `${MODO_RESPUESTA}\n\n` + _bloqueMemoria({ voz, previos }) + _bloqueEstilo(estilo) + _bloqueContexto(contexto, true) + (autor ? `PERSONA A QUIEN RESPONDO:\n${autor}\n\n` : '') +
    `PUBLICACIÓN (solo contexto${r.autor_post ? '; la escribió ' + r.autor_post : ''}):\n"""\n${pub || '(no tengo su texto: no inventes qué dice ni qué muestra)'}\n"""\n\n` +
    `SU COMENTARIO (al que respondo):\n"""\n${r.comentario}\n"""\n\n`;
}

// Instrucción completa para pegar en cualquier IA (ChatGPT, Claude, Gemini…): sin API ni costo.
function instruccionComentario({ yo, prompt, autor, post, identidadIncluida, respuesta, estilo, previos, contexto }) {
  const yoBloque = _bloqueYo(yo, identidadIncluida), propio = /\bSALIDA\b/.test(prompt || '');
  return `${REGLAS_COMENTARIO}\n\n` + (yoBloque ? `${yoBloque}\n\n` : '') + _pedidoComentario({ prompt, autor, post, respuesta, estilo, voz: yo && yo.li_estilo, previos, contexto }) +
    // Si la instrucción del paso ya define su formato de salida, manda el suyo (no se le añade otro que lo contradiga).
    // Si se piden 3 opciones, ese formato sí manda: es el que Nova sabe separar en tarjetas.
    (_numOpciones(estilo) === 3
      ? (propio ? 'FORMATO DE SALIDA (sustituye al de la instrucción de arriba): ' : '') + 'Devuélveme 3 opciones distintas entre sí (cambia el ángulo y el arranque), numeradas «1)», «2)» y «3)», sin comillas ni explicaciones. Si no están en español, debajo de cada una añade una línea que empiece por «ES:» con su traducción.'
      : propio ? 'Responde ahora con el comentario.'
      : 'Devuélveme SOLO el comentario listo para pegar: sin comillas, sin explicaciones y sin varias opciones. ' +
        'Si no está en español, añade debajo una línea «--- no publicar ---» y su traducción al español.');
}

async function _callComment(model, cfg, contact, yo, prompt, post, identidadIncluida, respuesta, estilo, memoria) {
  let Anthropic;
  try { Anthropic = require('@anthropic-ai/sdk'); }
  catch { throw new Error('Falta @anthropic-ai/sdk (npm install en backend)'); }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta ANTHROPIC_API_KEY en el entorno');
  const client = new Anthropic();

  // El idioma del comentario SIEMPRE lo manda la publicación (el ajuste global de idioma no aplica aquí).
  // La traducción al español va aparte, solo para revisarla.
  const tres = _numOpciones(estilo) === 3;
  const system =
    `${REGLAS_COMENTARIO}\n\n` +
    `Devuelve ÚNICAMENTE un objeto JSON válido, sin fences ni texto alrededor, con esta forma exacta:\n` +
    (tres ? `{"idioma": "es", "opciones": [{"comentario": "...", "traduccion_es": ""}]}\n· opciones: exactamente 3, distintas entre sí (cambia el ángulo y el arranque).\n` : `{"comentario": "...", "idioma": "es", "traduccion_es": ""}\n`) +
    `· comentario: el texto listo para pegar, en el idioma de la publicación, sin comillas alrededor.\n` +
    `· idioma: código ISO de dos letras del idioma en el que escribiste el comentario.\n` +
    `· traduccion_es: si ese idioma NO es español, la traducción al español del comentario ` +
    `(solo para que la revise quien lo va a publicar; no se publica). Si es español, cadena vacía.`;

  const yoBloque = _bloqueYo(yo, identidadIncluida);

  const user =
    (yoBloque ? `${yoBloque}\n\n` : '') + _pedidoComentario({ prompt, autor: _contactFacts(contact), post, respuesta, estilo, ...(memoria || {}) }) +
    `${tres ? 'Escribe las 3 opciones listas para pegar.' : 'Escribe el comentario listo para pegar.'} El formato de salida es SIEMPRE el JSON indicado al principio, aunque la instrucción pida otro.`;

  const isFable = (model === 'claude-fable-5' || model === 'claude-mythos-5');
  const req = { model, max_tokens: tres ? 1800 : 1000, system, messages: [{ role: 'user', content: user }] };
  if (isFable) {
    // Fable 5: thinking siempre on (omitir el parámetro), effort en output_config,
    // y refusal fallbacks a Opus 4.8 por defecto (opt-in).
    req.output_config = { effort: 'low' };
    req.betas = ['server-side-fallback-2026-06-01'];
    req.fallbacks = [{ model: 'claude-opus-4-8' }];
  }
  const resp = isFable ? await client.beta.messages.create(req) : await client.messages.create(req);
  if (resp.stop_reason === 'refusal') {
    throw new Error('El modelo rechazó la solicitud (safety): ' + (resp.stop_details?.category || ''));
  }
  const u = _sumUsage(resp.usage);
  const texto = (resp.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();

  // Si el modelo se salta el JSON, el texto plano sigue siendo un comentario usable.
  let p = {};
  try { p = JSON.parse(_extractJson(texto)) || {}; } catch { p = { comentario: texto }; }
  const limpia = s => String(s || '').trim().replace(/^["“”']+|["“”']+$/g, '');
  const lang = String(p.idioma || '').trim().toLowerCase().slice(0, 5);

  // Si la instrucción del paso pide su propio formato (comentario + «Español:») y el modelo la sigue, la traducción no puede quedar dentro de lo que se copia.
  // Solo tiene sentido devolver traducción si el comentario NO está en español.
  const uno = o => {
    const [cuerpo, ...resto] = String((o && o.comentario) || '').trim().split(/\n[ \t>*]*(?:-{3}\s*no publicar\s*-{3}|(?:2\)\s*)?(?:copia en )?español\s*:)/i);
    return { comentario: limpia(cuerpo.replace(/^1\)\s*/, '')).slice(0, 1500), traduccion: lang.startsWith('es') ? '' : (limpia(o && o.traduccion_es) || limpia(resto.join(' '))).slice(0, 1500) };
  };
  const opciones = (Array.isArray(p.opciones) ? p.opciones : [p]).map(uno).filter(o => o.comentario).slice(0, 3);
  const primera = opciones[0] || uno({ comentario: texto });

  return {
    comentario: primera.comentario,
    idioma: lang,
    traduccion: primera.traduccion,
    opciones: opciones.length > 1 ? opciones : [],
    inputTokens: u.in, outputTokens: u.out, servedModel: resp.model || model,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Enriquecimiento de empresa — dado un nombre o URL, busca en internet
// (web_search) e intenta completar industria, tamaño, ubicación, etc.
// Sin cola ni presupuesto: es una consulta puntual y barata (Haiku).
// ─────────────────────────────────────────────────────────────────────
async function enrichCompany(query) {
  const q = String(query || '').trim();
  if (!q) throw new Error('Falta nombre o URL de la empresa');
  let Anthropic;
  try { Anthropic = require('@anthropic-ai/sdk'); }
  catch { throw new Error('Falta @anthropic-ai/sdk (npm install en backend)'); }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta ANTHROPIC_API_KEY en el entorno');
  const client = new Anthropic();

  const system =
    `Investigas empresas en internet (web_search) para llenar una ficha CRM. Te dan un nombre o una URL de empresa. ` +
    `Busca su sitio web oficial y fuentes públicas (LinkedIn, Crunchbase, su propia web) y extrae SOLO datos que encuentres verificables — nunca inventes. ` +
    `Devuelve ÚNICAMENTE un objeto JSON válido, sin texto ni fences alrededor, con esta forma exacta (usa "" en lo que no encuentres, nunca null): ` +
    `{"nombre":"","dominio":"","website":"","industria":"","tamano":"","pais":"","ciudad":"","linkedin":"","descripcion":"","fundada":""} ` +
    `"tamano" = rango de empleados si lo encuentras (ej. "11-50", "201-500"). "dominio" sin protocolo (ej. empresa.com). "descripcion" = una frase de a qué se dedica.`;

  const req = {
    model: MODEL_VOLUME, max_tokens: 1200, system,
    tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }],
    messages: [{ role: 'user', content: `Empresa a investigar: ${q}` }],
  };

  let messages = req.messages, resp;
  for (let i = 0; i < 4; i++) {
    resp = await client.messages.create({ ...req, messages });
    if (resp.stop_reason === 'refusal') throw new Error('El modelo rechazó la búsqueda');
    if (resp.stop_reason === 'pause_turn') { messages = [...messages, { role: 'assistant', content: resp.content }]; continue; }
    break;
  }

  const texto = (resp.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  let p = {};
  try { p = JSON.parse(_extractJson(texto)) || {}; } catch { p = {}; }
  const s = v => String(v || '').trim().slice(0, 300);
  return {
    nombre: s(p.nombre), dominio: s(p.dominio).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, ''),
    website: s(p.website), industria: s(p.industria), tamano: s(p.tamano), pais: s(p.pais), ciudad: s(p.ciudad),
    linkedin: s(p.linkedin), descripcion: s(p.descripcion).slice(0, 500), fundada: s(p.fundada),
  };
}

module.exports = {
  anotarComentario, anotarInstruccion,
  promptComentario, instruccionComentario, limpiaRespuesta,
  queuePersonalize, queueSize, getSettings, generateComment, enrichCompany, RATES };

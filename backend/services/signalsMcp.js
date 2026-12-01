'use strict';
// Herramientas MCP de Outreach (se suman a las de Contenido en el mismo servidor /mcp).
// Claude hace la parte de IA (buscar en la web, redactar, puntuar) y Nova guarda los resultados en las tablas de señales y columnas.
const svc = require('./signalsService');
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const int = (v, d) => { const n = parseInt(v); return Number.isFinite(n) ? n : d; };
const obj = (props, req) => ({ type: 'object', properties: props, ...(req ? { required: req } : {}), additionalProperties: false });
const T = {
  str: d => ({ type: 'string', description: d }), int: d => ({ type: 'integer', description: d }), bool: d => ({ type: 'boolean', description: d }),
  arr: (d, items) => ({ type: 'array', description: d, items: items || { type: 'string' } }),
};
const RO = { readOnlyHint: true }, W = { readOnlyHint: false, destructiveHint: false };

function buildTools(pool) {
  const tools = [
    { name: 'outreach_overview', description: 'Resumen de Outreach en Nova: tus secuencias (con cuántos prospectos y cuántos sin email), tus agentes de señales y las columnas de IA creadas. Empieza por aquí.', annotations: RO, inputSchema: obj({}),
      run: async ctx => {
        const seqs = (await pool.query(`SELECT s.id, s.nombre, s.estado, COUNT(cs.contact_id)::int prospectos, COUNT(*) FILTER (WHERE COALESCE(k.email,'')='')::int sin_email
          FROM sequences s LEFT JOIN lm_contact_sequences cs ON cs.sequence_id=s.id LEFT JOIN lm_contacts k ON k.id=cs.contact_id WHERE s.user_id=$1 AND s.estado<>'archivada' GROUP BY s.id ORDER BY s.id DESC LIMIT 40`, [ctx.uid])).rows;
        const agentes = (await svc.listAgents(pool, ctx.uid)).map(a => ({ id: a.id, nombre: a.nombre, tipo: a.tipo, estado: a.estado, eventos: a.eventos, nuevas: a.nuevos }));
        const cols = (await pool.query(`SELECT id, nombre, modo, scope_type, scope_id FROM ai_columns WHERE user_id=$1 ORDER BY id DESC LIMIT 40`, [ctx.uid])).rows;
        return { secuencias: seqs, agentes_de_senales: agentes, columnas_ia: cols };
      } },
    { name: 'list_sequences', description: 'Lista tus secuencias de Outreach (id, nombre, estado, prospectos).', annotations: RO, inputSchema: obj({}),
      run: async ctx => (await pool.query(`SELECT s.id, s.nombre, s.estado, COUNT(cs.contact_id)::int prospectos FROM sequences s LEFT JOIN lm_contact_sequences cs ON cs.sequence_id=s.id WHERE s.user_id=$1 GROUP BY s.id ORDER BY s.id DESC LIMIT 100`, [ctx.uid])).rows },
    { name: 'list_prospects', description: 'Prospectos de una secuencia con su email y la confianza del email (0-100). Úsala para decidir a quién buscar email o qué columnas completar.', annotations: RO,
      inputSchema: obj({ sequence_id: T.int('Id de la secuencia'), solo_sin_email: T.bool('Solo los que no tienen email'), limite: T.int('Máximo (por defecto 50, tope 200)'), offset: T.int('Para paginar') }, ['sequence_id']),
      run: async (ctx, a) => (await pool.query(`SELECT k.id, TRIM(k.nombre||' '||k.apellido) nombre, k.cargo, COALESCE(co.nombre, k.empresa_nombre) empresa, co.dominio, k.email, k.email_status, k.email_score, k.linkedin
          FROM lm_contact_sequences cs JOIN lm_contacts k ON k.id=cs.contact_id LEFT JOIN lm_companies co ON co.id=k.company_id
          WHERE cs.sequence_id=$1 AND cs.user_id=$2 ${a.solo_sin_email ? "AND COALESCE(k.email,'')=''" : ''} ORDER BY k.id LIMIT ${Math.min(200, int(a.limite, 50))} OFFSET ${Math.max(0, int(a.offset, 0))}`, [int(a.sequence_id, 0), ctx.uid])).rows },
    { name: 'find_emails', description: 'Busca el email de los prospectos que no lo tienen, con el motor propio de Nova (patrones del dominio + verificación SMTP). Solo agrega los emails con confianza igual o mayor a min_confidence (por defecto 75); los demás se guardan como candidatos sin agregarlos. Corre en segundo plano: consulta el avance con email_search_status. Pide confirmación a la persona antes de lanzar lotes grandes.', annotations: W,
      inputSchema: obj({ sequence_id: T.int('Busca en todos los prospectos sin email de esta secuencia'), contact_ids: T.arr('O ids concretos de prospectos', { type: 'integer' }), min_confidence: T.int('Confianza mínima 0-100 (por defecto 75)'), solo_sin_email: T.bool('Solo los que no tienen email (por defecto sí)') }),
      run: async (ctx, a) => svc.findEmails(pool, ctx.uid, { sequence_id: a.sequence_id, ids: a.contact_ids, min_score: a.min_confidence, solo_sin_email: a.solo_sin_email }) },
    { name: 'email_search_status', description: 'Avance de la búsqueda de emails de una secuencia: cuántos se encontraron con la confianza pedida, cuántos quedaron por debajo, cuántos sin resultado y cuántos siguen en cola.', annotations: RO,
      inputSchema: obj({ sequence_id: T.int('Id de la secuencia'), min_confidence: T.int('Confianza mínima (por defecto 75)') }, ['sequence_id']), run: async (ctx, a) => svc.emailStatus(pool, ctx.uid, { sequence_id: a.sequence_id, min_score: a.min_confidence }) },

    { name: 'list_signal_types', description: 'Catálogo de señales que se pueden vigilar (financiación, contrataciones, cambios de empleo, noticias…). Cada una indica su fuente: «ia» = tú la investigas en la web y reportas con report_signals; «webhook» = eventos que envía la persona; «linkedin»/«proveedor» = aún no disponible.', annotations: RO,
      inputSchema: obj({ categoria: T.str('Filtra por categoría (intencion, movimientos, crecimiento, crm, social, eventos, noticias)') }),
      run: async (ctx, a) => ({ categorias: svc.CATS, senales: svc.SIGNALS.filter(s => !a.categoria || s.cat === a.categoria).map(s => ({ tipo: s.id, categoria: s.cat, nombre: s.n, descripcion: s.d, entidad: s.entidad, fuente: s.fuente, pregunta: s.pregunta || undefined, nota: s.nota || undefined })) }) },
    { name: 'list_signal_agents', description: 'Tus agentes de señales con su alcance, tope semanal y cuántas señales nuevas hay sin revisar.', annotations: RO, inputSchema: obj({}), run: async ctx => svc.listAgents(pool, ctx.uid) },
    { name: 'create_signal_agent', description: 'Crea un agente de señales. Para «senales_ia» envía una o más preguntas con la variable {account} (en inglés, ej. «Did {account} raise funding this month?»). Para los demás tipos de fuente «ia» la pregunta ya viene definida (puedes añadir pregunta_extra). alcance.modo: todos | secuencia (secuencia_id) | lista (lista_id) | cliente (cliente_id); filtros: paises, industrias, tamanos, excluir (dominios).', annotations: W,
      inputSchema: obj({ tipo: T.str('Tipo de señal (list_signal_types)'), nombre: T.str('Nombre del agente'), preguntas: T.arr('Solo senales_ia: [{nombre, pregunta}]', obj({ nombre: T.str('Nombre corto de la señal'), pregunta: T.str('Pregunta con {account}') }, ['nombre', 'pregunta'])), pregunta_extra: T.str('Matiz opcional para tipos con pregunta fija'),
        alcance: obj({ modo: T.str('todos | secuencia | lista | cliente'), secuencia_id: T.int('Id'), lista_id: T.int('Id'), cliente_id: T.int('Id'), paises: T.arr('Países'), industrias: T.arr('Industrias'), tamanos: T.arr('Tamaños, ej. 11-50'), excluir: T.arr('Dominios a excluir') }),
        limite_semanal: T.int('Máximo de señales por semana (5-1000, por defecto 50)'), revisar_cada_dias: T.int('Cada cuántos días volver a revisar la misma cuenta (por defecto 30)') }, ['tipo']),
      run: async (ctx, a) => svc.saveAgent(pool, ctx.uid, { tipo: a.tipo, nombre: a.nombre, config: { preguntas: a.preguntas, pregunta_extra: a.pregunta_extra, revisar_cada_dias: a.revisar_cada_dias }, alcance: a.alcance || {}, limite_semanal: a.limite_semanal }) },
    { name: 'get_signal_targets', description: 'Siguiente tanda de cuentas (o personas) que aún no se han revisado para un agente, con la pregunta ya armada para cada una. Para cada objetivo busca en la web (fuentes recientes y fiables) y luego llama a report_signals con TODAS las revisadas, también las que NO tuvieron señal (detectada=false) para no repetirlas.', annotations: RO,
      inputSchema: obj({ agent_id: T.int('Id del agente'), limite: T.int('Cuántas (por defecto 10, tope 50)') }, ['agent_id']),
      run: async (ctx, a) => svc.targets(pool, ctx.uid, await svc.getAgent(pool, ctx.uid, a.agent_id), a.limite) },
    { name: 'report_signals', description: 'Guarda en Nova lo que encontraste. Un elemento por cuenta y señal: {tipo: empresa|contacto, id, senal, detectada, resumen, fuentes:[url], fecha_senal (YYYY-MM-DD), confianza 0-100}. Solo marca detectada=true si lo viste en una fuente real; no inventes ni supongas. El resumen debe ser corto y concreto (qué pasó, cuándo, cifra si la hay).', annotations: W,
      inputSchema: obj({ agent_id: T.int('Id del agente'), resultados: T.arr('Resultados', obj({ tipo: T.str('empresa | contacto'), id: T.int('Id del objetivo'), senal: T.str('Nombre de la señal'), detectada: T.bool('¿Se detectó?'), resumen: T.str('Resumen corto'), fuentes: T.arr('URLs'), fecha_senal: T.str('YYYY-MM-DD'), confianza: T.int('0-100') }, ['id', 'detectada'])) }, ['agent_id', 'resultados']),
      run: async (ctx, a) => svc.report(pool, ctx.uid, a.agent_id, a.resultados) },
    { name: 'list_signal_events', description: 'Señales detectadas (las más recientes primero). Filtra por agente y estado (nuevo | revisado | descartado | en_secuencia).', annotations: RO,
      inputSchema: obj({ agent_id: T.int('Id del agente'), estado: T.str('Estado'), limite: T.int('Máximo (por defecto 30)') }), run: async (ctx, a) => svc.events(pool, ctx.uid, a.agent_id, { estado: a.estado, limite: int(a.limite, 30) }) },

    { name: 'list_ai_column_types', description: 'Catálogo de columnas de IA (sueltas y flujos de varias columnas encadenadas): limpiar nombres, rompehielos, últimas noticias, ¿recibió financiación?, calificador de startups, eliminación de competidores… Las de modo «regla» se calculan solas en Nova; las de modo «ia» las completas tú con set_ai_column_values (las marcadas web=true requieren buscar en internet).', annotations: RO, inputSchema: obj({}),
      run: async () => ({ sueltas: svc.COLS.map(c => ({ catalog_id: c.id, categoria: c.tab, nombre: c.n, descripcion: c.d, entidad: c.ent, modo: c.modo, tipo: c.tipo, web: !!c.web, depende_de: c.deps || [], parametros: (c.params || []).map(p => p.k) })), flujos: svc.FLUJOS.map(f => ({ flujo_id: f.id, nombre: f.n, descripcion: f.d, columnas: f.columnas.map(k => k.id), parametros_obligatorios: f.params.map(p => ({ clave: p.k, descripcion: p.l })), busca_en_la_web: f.web })) }) },
    { name: 'list_ai_columns', description: 'Columnas de IA creadas (de una secuencia o globales) con cuántas celdas están listas.', annotations: RO, inputSchema: obj({ sequence_id: T.int('Id de la secuencia (vacío = globales)') }),
      run: async (ctx, a) => svc.listColumns(pool, ctx.uid, a.sequence_id ? 'sequence' : 'global', a.sequence_id) },
    { name: 'create_ai_column', description: 'Crea columnas de IA en una secuencia: una suelta con catalog_id, un flujo completo con flujo_id (crea todas sus columnas encadenadas; pasa sus parametros), o una personalizada (nombre + prompt + tipo + entidad). Las de modo «regla» se calculan al instante; las de modo «ia» quedan pendientes para que las completes con get_ai_column_pending + set_ai_column_values. En el prompt puedes usar {nombre}, {nombre_pila}, {apellido}, {cargo}, {empresa}, {dominio}, {website}, {industria}, {descripcion}, {pais}, {ciudad}, {linkedin} y {clave} de otra columna previa.', annotations: W,
      inputSchema: obj({ sequence_id: T.int('Id de la secuencia donde vive la columna'), catalog_id: T.str('Id del catálogo (columna suelta)'), flujo_id: T.str('Id de un flujo del catálogo'), web: T.bool('Personalizada: ¿hay que buscar en la web?'), nombre: T.str('Nombre (obligatorio si es personalizada)'), prompt: T.str('Instrucción para cada celda (personalizada)'), tipo: T.str('texto | si_no | fecha | numero | url'), entidad: T.str('contacto | empresa'), parametros: { type: 'object', description: 'Parámetros que pide la columna o el flujo, ej. {"icp":"…"} o {"usp":"…"}', additionalProperties: { type: 'string' } } }),
      run: async (ctx, a) => svc.createColumn(pool, ctx.uid, { catalog_id: a.catalog_id, nombre: a.nombre, prompt: a.prompt, tipo: a.tipo, entidad: a.entidad, params: a.parametros, flujo_id: a.flujo_id, web: a.web, scope_type: a.sequence_id ? 'sequence' : 'global', scope_id: a.sequence_id }) },
    { name: 'get_ai_column_pending', description: 'Celdas que faltan en una columna de IA, con la instrucción ya armada para cada una. Si buscar_en_la_web es true, investiga en internet; si no, resuélvela con los datos de la instrucción. Las celdas cuyas columnas previas aún no tienen valor no aparecen: completa primero las columnas anteriores del flujo. Devuelve los valores con set_ai_column_values. Responde corto y solo con lo que puedas comprobar; si no hay dato, escribe «Sin datos».', annotations: RO,
      inputSchema: obj({ column_id: T.int('Id de la columna'), limite: T.int('Cuántas (por defecto 10, tope 50)') }, ['column_id']), run: async (ctx, a) => svc.pendingCells(pool, ctx.uid, a.column_id, a.limite) },
    { name: 'set_ai_column_values', description: 'Guarda los valores de una columna de IA: [{entity_id, valor, nota?, fuentes?:[url]}]. En columnas si_no responde «Sí» o «No»; en numero, un número.', annotations: W,
      inputSchema: obj({ column_id: T.int('Id de la columna'), valores: T.arr('Valores', obj({ entity_id: T.int('Id del contacto o la empresa'), valor: T.str('Valor'), nota: T.str('Detalle opcional'), fuentes: T.arr('URLs') }, ['entity_id', 'valor'])) }, ['column_id', 'valores']),
      run: async (ctx, a) => svc.setValues(pool, ctx.uid, a.column_id, a.valores) },
  ];
  tools.forEach(t => { t.modulo = 'outreach'; });
  return tools;
}

const PROMPTS = [
  { name: 'revisar_senales', description: 'Revisa un agente de señales: investiga en la web las cuentas pendientes y guarda lo que encuentres.', arguments: [{ name: 'agente', description: 'Nombre o id del agente (vacío = el primero activo)', required: false }],
    texto: a => `Revisa mi agente de señales${a.agente ? ' «' + a.agente + '»' : ''} en Nova. 1) Con list_signal_agents elige el agente. 2) Con get_signal_targets pide una tanda de 10. 3) Para cada objetivo busca en la web fuentes recientes y fiables que respondan a su pregunta. 4) Con report_signals guarda TODAS las revisadas: detectada=true solo si lo viste en una fuente real (con url, fecha y un resumen de una frase), detectada=false si no hay nada. 5) Repite hasta que no queden objetivos o llegues a 30, y termina con un resumen de las señales nuevas. No inventes nada.` },
  { name: 'enriquecer_columna', description: 'Completa una columna de IA de una secuencia (rompehielos, noticias, financiación…).', arguments: [{ name: 'columna', description: 'Nombre o id de la columna', required: true }],
    texto: a => `Completa la columna «${a.columna}» de Nova. 1) Con list_ai_columns encuentra su id. 2) Con get_ai_column_pending pide 10 celdas. 3) Resuelve cada instrucción (busca en la web solo si hace falta, y solo afirma lo que puedas comprobar). 4) Guarda con set_ai_column_values. 5) Repite hasta que no falten celdas. Si no hay dato, escribe «Sin datos».` },
  { name: 'buscar_emails', description: 'Busca los emails que faltan en una secuencia, agregando solo los de alta confianza.', arguments: [{ name: 'secuencia', description: 'Nombre o id de la secuencia', required: true }],
    texto: a => `Busca los emails que faltan en la secuencia «${a.secuencia}» de Nova. 1) Con list_sequences encuentra su id y dime cuántos prospectos no tienen email. 2) Pídeme confirmación y lanza find_emails con min_confidence=75. 3) Consulta email_search_status hasta que la cola termine y dime cuántos se encontraron, cuántos quedaron por debajo del 75 % y cuántos no dieron resultado.` },
];

module.exports = { buildTools, PROMPTS };

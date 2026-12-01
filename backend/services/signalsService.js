'use strict';
// Agentes de señales + Columnas de IA (Outreach) — equivalentes a «Agentes de señales» y «Columnas de IA» de Lemlist.
//  · El servidor NO tiene clave de IA: la inteligencia la pone Claude por MCP (busca en la web y reporta aquí con report_signals / set_ai_column_values).
//    Si algún día hay ANTHROPIC_API_KEY, el mismo flujo puede correr en el servidor sin cambiar tablas ni pantallas.
//  · Las reglas de limpieza (nombre, empresa, cargo, seniority…) se calculan en el servidor al instante, sin IA.
//  · Rutas bajo /api/lm/… (el guardia de permisos las trata como «outreach»). El webhook público de eventos externos vive en /hooks/signals/….
const crypto = require('crypto');
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const int = (v, d) => { const n = parseInt(v); return Number.isFinite(n) ? n : d; };

// ───────────────────────────── Catálogo de señales ─────────────────────────────
// fuente: ia (Claude investiga en la web vía MCP) · webhook (eventos que envías tú) · linkedin (necesita la extensión FLOW) · proveedor (dato de pago externo)
const CATS = [
  { id: 'intencion', n: 'Intención de compra', d: 'Captar prospectos que están evaluando activamente soluciones' },
  { id: 'movimientos', n: 'Movimientos de personas', d: 'Aprovecha los cambios de carrera para contactar en el momento adecuado' },
  { id: 'crecimiento', n: 'Crecimiento de la empresa', d: 'Dirígete a empresas que están en fase de crecimiento' },
  { id: 'crm', n: 'Señal del CRM', d: 'Supervisa las señales que llegan desde tus propios datos' },
  { id: 'social', n: 'Actividad en redes sociales', d: 'Monitorea la actividad en LinkedIn' },
  { id: 'eventos', n: 'Eventos internos', d: 'Conecta tus propios eventos (formularios, producto, lead magnets) con Nova' },
  { id: 'noticias', n: 'Noticias de la empresa', d: 'Eventos empresariales de fuentes públicas' },
];
const sg = (id, cat, n, d, entidad, fuente, pregunta, nota) => ({ id, cat, n, d, entidad, fuente, pregunta: pregunta || '', nota: nota || '' });
const SIGNALS = [
  sg('senales_ia', 'intencion', 'Señales de IA', 'Crea señales personalizadas con tu propia pregunta sobre cada cuenta. Claude busca en la web por ti.', 'empresa', 'ia', ''),
  sg('cambio_tecnologia', 'intencion', 'Cambio de tecnología', 'Alertas cuando las empresas adoptan, abandonan o cambian de tecnologías.', 'empresa', 'ia', 'Did {account} adopt, replace or drop a software vendor or technology in the last 90 days?'),
  sg('visitantes_web', 'intencion', 'Visitantes del sitio web', 'Identifica las empresas que visitan tu sitio web y contacta a las personas adecuadas.', 'empresa', 'webhook', '', 'Envía las visitas con el webhook (o una herramienta como RB2B / Clearbit). Script propio de seguimiento: próximamente.'),
  sg('conexiones_competidores', 'intencion', 'Conexiones de competidores', 'Sabe cuándo los prospectos se conectan con competidores en LinkedIn.', 'empresa', 'linkedin', '', 'Requiere la extensión FLOW leyendo LinkedIn. Próximamente.'),
  sg('intencion_social', 'intencion', 'Intención de compra social', 'Personas con señales de compra por su actividad en LinkedIn.', 'empresa', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),
  sg('bombora', 'intencion', 'Intención de compra (Bombora)', 'Empresas que investigan temas relacionados con tu negocio.', 'empresa', 'proveedor', '', 'Es un dato de pago de Bombora; se conectaría con su API.'),
  sg('github', 'intencion', 'Actividad de GitHub', 'Cuándo alguien interactúa con tus repositorios públicos (estrellas, forks, issues, PRs).', 'empresa', 'proveedor', '', 'Próximamente (API pública de GitHub).'),

  sg('cambio_empleo', 'movimientos', 'Cambio de empleo', 'Detecta cuándo tus contactos clave cambian de empresa: el mejor momento para volver a contactarlos.', 'contacto', 'ia', 'Has {account} changed jobs recently (new employer or new role in the last 90 days)?'),
  sg('nueva_contratacion', 'movimientos', 'Nueva contratación', 'Detecta a los nuevos responsables que se incorporan a tus empresas objetivo en sus primeros 90 días.', 'contacto', 'ia', 'Did {account} join their current company in the last 90 days?'),
  sg('promocion', 'movimientos', 'Promoción', 'Detecta cuándo tus contactos reciben un ascenso: nuevos presupuestos y nuevas prioridades.', 'contacto', 'ia', 'Was {account} recently promoted or given a bigger role?'),
  sg('monitor_busquedas', 'movimientos', 'Monitorización de búsquedas', 'Recibe cada día los prospectos nuevos de una base que coinciden con tus filtros.', 'contacto', 'proveedor', '', 'Necesita una base de prospectos externa. Próximamente.'),
  sg('presentaciones', 'movimientos', 'Presentaciones en caliente', 'Localiza a responsables que tu equipo o tus clientes pueden presentarte.', 'empresa', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),

  sg('contratando', 'crecimiento', 'La empresa está contratando', 'Monitorea las ofertas de empleo de tus empresas objetivo para detectar áreas de crecimiento.', 'empresa', 'ia', 'Is {account} currently hiring? Which departments and roles have open positions?'),
  sg('financiacion', 'crecimiento', 'Recaudación de fondos', 'Alertas cuando las empresas cierran rondas de financiación: nuevo presupuesto, nuevas oportunidades.', 'empresa', 'ia', 'Did {account} raise funding or financing in the last 90 days? How much, from whom?'),
  sg('campana_contratacion', 'crecimiento', 'Campaña de contratación', 'Empresas con campañas de contratación agresivas (varias ofertas en poco tiempo).', 'empresa', 'ia', 'Is {account} running an aggressive hiring campaign (many job openings posted in a short period)?'),
  sg('ofertas_republicadas', 'crecimiento', 'Ofertas de empleo republicadas', 'Empresas que republican la misma oferta: puesto difícil de cubrir.', 'empresa', 'ia', 'Is {account} repeatedly reposting the same job opening?'),
  sg('fusiones', 'crecimiento', 'Fusiones y adquisiciones', 'Sigue las fusiones y adquisiciones: las empresas reevalúan su stack.', 'empresa', 'ia', 'Did {account} acquire, merge with or get acquired by another company?'),
  sg('anuncios', 'crecimiento', 'Empresa que publica anuncios', 'Empresas que anuncian activamente en LinkedIn, Meta, Google, TikTok o Apple.', 'empresa', 'ia', 'Is {account} actively running paid ads on LinkedIn, Meta, Google, TikTok or Apple?'),
  sg('expansion_mercado', 'crecimiento', 'Expansión de mercado', 'Empresas que se expanden a nuevos mercados geográficos.', 'empresa', 'ia', 'Did {account} expand into a new geographic market?'),
  sg('crecimiento_depto', 'crecimiento', 'Crecimiento del departamento', 'Departamentos en expansión (ventas, ingeniería, marketing…).', 'empresa', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),

  sg('similares_ganados', 'crm', 'Similares a cerrado-ganado', 'Empresas parecidas a tus acuerdos cerrados y ganados recientemente.', 'empresa', 'proveedor', '', 'Se calculará con tus Deals ganados. Próximamente.'),

  sg('reacciones_competencia', 'social', 'Reacciones de la competencia', 'Prospectos a los que tus competidores dan me gusta o comentan en LinkedIn.', 'contacto', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),
  sg('influencers', 'social', 'Interacción con influencers', 'Personas que interactúan con el contenido de influencers de tu sector.', 'contacto', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),
  sg('pagina_empresa', 'social', 'Interacción con la página de la empresa', 'Personas que interactúan con las publicaciones de páginas de empresas concretas.', 'contacto', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),
  sg('palabras_clave_li', 'social', 'Palabras clave de LinkedIn', 'Publicaciones que mencionan palabras clave específicas.', 'contacto', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),
  sg('vistas_perfil', 'social', 'Visualizaciones del perfil de LinkedIn', 'Sabe cuándo los prospectos ven tu perfil.', 'empresa', 'linkedin', '', 'Requiere la extensión FLOW. Próximamente.'),

  sg('externa_contacto', 'eventos', 'Señales externas del contacto', 'Eventos a nivel de contacto: formularios, uso de funciones, asistencia a webinars.', 'contacto', 'webhook', ''),
  sg('externa_empresa', 'eventos', 'Señales externas de la empresa', 'Eventos a nivel de empresa: registros, analítica de producto, acciones en tu sitio.', 'empresa', 'webhook', ''),

  sg('lanzamiento_producto', 'noticias', 'Lanzamiento de nuevo producto', 'Empresas que anuncian productos: innovación y presupuesto.', 'empresa', 'ia', 'Did {account} launch a new product or major feature?'),
  sg('premios', 'noticias', 'Premios y reconocimientos', 'Un gran iniciador de conversación y señal de impulso.', 'empresa', 'ia', 'Did {account} win an award or receive public recognition?'),
  sg('nueva_colaboracion', 'noticias', 'Nueva colaboración', 'Expansión de ecosistemas y nuevas oportunidades para proveedores.', 'empresa', 'ia', 'Did {account} announce a new partnership or collaboration?'),
  sg('apertura_oficina', 'noticias', 'Apertura de nueva oficina', 'Expansión geográfica: nuevas oficinas necesitan nuevas herramientas.', 'empresa', 'ia', 'Did {account} open a new office?'),
  sg('cierre_oficina', 'noticias', 'Cierre de oficina', 'Indica reestructuración y cambio de prioridades.', 'empresa', 'ia', 'Did {account} close an office or downsize a location?'),
  sg('reduccion_costes', 'noticias', 'Reducción de costes', 'Las empresas que recortan costes pueden estar abiertas a alternativas más eficientes.', 'empresa', 'ia', 'Is {account} cutting costs, freezing hiring or doing layoffs?'),
  sg('incidentes_seguridad', 'noticias', 'Incidentes de seguridad', 'Tras brechas o interrupciones, las empresas reevalúan proveedores.', 'empresa', 'ia', 'Did {account} suffer a security incident, data breach or major outage?'),
  sg('cuestiones_legales', 'noticias', 'Cuestiones legales', 'Las demandas pueden impulsar necesidades de cumplimiento o cambios de proveedor.', 'empresa', 'ia', 'Is {account} involved in a lawsuit or legal dispute?'),
];
const SIG = Object.fromEntries(SIGNALS.map(s => [s.id, s]));
// Plantillas rápidas para «Señales de IA» (como las de Lemlist)
const PLANTILLAS_IA = [
  { n: 'M&A', q: 'Did {account} acquire or merge with another company?' }, { n: 'Divest', q: 'Did {account} divest from a business line?' },
  { n: 'Funding', q: 'Did {account} raise funding or financing?' }, { n: 'New Product', q: 'Did {account} launch a new product?' },
  { n: 'New Market', q: 'Did {account} expand into a new geographic market?' }, { n: 'Leadership', q: 'Did {account} appoint a new CEO, CTO or CMO?' },
  { n: 'Layoffs', q: 'Did {account} announce layoffs or restructuring?' }, { n: 'Hiring sales', q: 'Is {account} hiring salespeople or business developers?' },
];

// ───────────────────────────── Reglas de limpieza (sin IA) ─────────────────────────────
const PART = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'das', 'do', 'dos', 'van', 'von', 'der', 'den', 'di', 'du', 'le', 'el', 'al']);
const sinEmoji = s => String(s || '').replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '');
const titulo = s => String(s || '').toLowerCase().replace(/(^|[\s\-'’.])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\s(\p{L}+)/gu, (m, w) => PART.has(w.toLowerCase()) ? ' ' + w.toLowerCase() : m);
const COMP1 = /^(maria|maría|ana|jose|josé|juan|luis|carlos|miguel|jean|anne|marie)$/i, COMP2 = /^(jose|josé|maria|maría|luis|carlos|miguel|angel|ángel|antonio|ana|paula|isabel|eugenia|teresa|jesus|jesús|manuel|pablo|pedro|francisco|javier|david|alberto|fernando|laura|carmen|pierre|paul|claire|luc)$/i;
function cleanFirst(v) {
  const s = sinEmoji(v).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/^(dr|dra|mr|mrs|ms|sr|sra|prof|ing|lic)\.?\s+/i, '').split(/[,|•·]/)[0].replace(/\s+/g, ' ').trim();
  const w = s.split(' ').filter(Boolean); if (!w.length) return '';
  return titulo(w.length > 1 && COMP1.test(w[0]) && COMP2.test(w[1]) ? w[0] + ' ' + w[1] : w[0]);
}
function cleanLast(v) {
  let s = sinEmoji(v).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/[,|•·]/)[0].replace(/\b(MD|MBA|PhD|EMM|CPA|PMP|CFA|Esq|JD|MSc|MA|BSc|DDS|RN)\b\.?/g, ' ');
  return titulo(s.replace(/\s+/g, ' ').trim());
}
function cleanCompany(v) {
  let s = sinEmoji(v).split(/\s[|·•\-–—:]\s/)[0].replace(/\([^)]*\)/g, ' ');
  s = s.replace(/[,.\s]+(inc|llc|ltd|limited|corp|corporation|co|gmbh|ag|sas|s\.a\.s|sl|s\.l|s\.l\.u|sa|s\.a|srl|s\.r\.l|bv|b\.v|oy|ab|pty|plc|lda|ltda|sarl|spa|s\.p\.a)\.?\s*$/ig, '');
  return s.replace(/\s+/g, ' ').replace(/[,.\-\s]+$/, '').trim();
}
function cleanTitle(v) {
  let s = sinEmoji(v).replace(/\s+/g, ' ').trim(); if (!s) return '';
  if (s === s.toUpperCase() && /[A-Z]/.test(s)) s = titulo(s).replace(/\b(Ceo|Cto|Cfo|Coo|Cmo|Cro|Cio|Ciso|Vp|Svp|Evp|Hr|It|Ux|Ui|Ai|Seo|Sem|B2b|B2c|Saas|Md|Pr)\b/g, m => m.toUpperCase());
  return s.slice(0, 120);
}
function seniority(t) {
  const x = String(t || '').toLowerCase();
  if (/\b(owner|propietari|fundador|founder|co-?founder|cofundador|ceo|cto|cfo|coo|cmo|cro|chief|presidente|president|socio|partner|managing director|director general)\b/.test(x)) return 'C-level / Fundador';
  if (/\b(vp|vice ?president|vicepresident)/.test(x)) return 'VP';
  if (/\b(director|head of|jefe|responsable de)\b/.test(x)) return 'Director';
  if (/\b(manager|gerente|lead|coordinador|coordinator)\b/.test(x)) return 'Manager';
  return x ? 'Otro' : '';
}
function depto(t) {
  const x = String(t || '').toLowerCase();
  const m = [['Ventas', /sales|ventas|business development|comercial|account executive|revenue/], ['Marketing', /marketing|growth|brand|content|comunicaci/], ['Ingeniería', /engineer|developer|software|cto|ingenier|desarroll|tecnolog|devops|data/], ['Producto', /product|producto|ux|design|diseñ/], ['RR. HH.', /\bhr\b|human resources|talent|recursos humanos|people|recruit/], ['Finanzas', /financ|cfo|account(ing|ant)|contab/], ['Operaciones', /operations|operaci|coo|logist|supply/], ['Dirección', /ceo|founder|fundador|owner|propietari|presiden|managing director|general manager/]];
  const hit = m.find(([, re]) => re.test(x)); return hit ? hit[0] : (x ? 'Otro' : '');
}
function dominioDe(w) { const s = String(w || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[\/?#]/)[0]; return /\./.test(s) ? s : ''; }
function tamanoBucket(t) {
  const n = parseInt(String(t || '').replace(/[.,]/g, '').match(/\d+/)); if (!Number.isFinite(n)) return '';
  return n <= 10 ? 'Micro (1-10)' : n <= 50 ? 'Pequeña (11-50)' : n <= 200 ? 'Mediana (51-200)' : n <= 1000 ? 'Grande (201-1000)' : 'Enterprise (+1000)';
}
const REGLAS = {
  clean_first_name: { ent: 'contacto', f: c => cleanFirst(c.nombre) },
  clean_last_name: { ent: 'contacto', f: c => cleanLast(c.apellido) },
  clean_job_title: { ent: 'contacto', f: c => cleanTitle(c.cargo) },
  clean_company_name: { ent: 'empresa', f: c => cleanCompany(c.nombre) },
  seniority_from_title: { ent: 'contacto', f: c => seniority(c.cargo) },
  department_from_title: { ent: 'contacto', f: c => depto(c.cargo) },
  domain_from_website: { ent: 'empresa', f: c => dominioDe(c.website || c.dominio) },
  company_size_bucket: { ent: 'empresa', f: c => tamanoBucket(c.tamano) },
};

// ───────────────────────────── Catálogo de columnas de IA ─────────────────────────────
const colx = (id, tab, n, d, ent, tipo, modo, extra) => Object.assign({ id, tab, n, d, ent, tipo, modo }, extra || {});
const COLS = [
  colx('clean_first_name', 'limpiar', 'Limpiar nombre', 'Corrige mayúsculas y quita caracteres, títulos y apodos del nombre.', 'contacto', 'texto', 'regla', { regla: 'clean_first_name' }),
  colx('clean_last_name', 'limpiar', 'Limpiar apellido', 'Corrige mayúsculas y quita credenciales (MD, MBA…) del apellido.', 'contacto', 'texto', 'regla', { regla: 'clean_last_name' }),
  colx('clean_company_name', 'limpiar', 'Limpiar nombre de empresa', 'Quita Inc, LLC, S.L., eslóganes y símbolos del nombre de la empresa.', 'empresa', 'texto', 'regla', { regla: 'clean_company_name' }),
  colx('clean_job_title', 'limpiar', 'Limpiar cargo', 'Ordena el cargo: sin emojis ni MAYÚSCULAS sostenidas.', 'contacto', 'texto', 'regla', { regla: 'clean_job_title' }),
  colx('icebreaker_company', 'redaccion', 'Rompehielos desde la descripción de la empresa', 'Escribe una apertura personalizada con la información de la empresa.', 'contacto', 'texto', 'ia',
    { prompt: 'Escribe una frase de apertura de un email en frío (máx. 25 palabras, tono natural, sin halagos vacíos) para {nombre}, {cargo} en {empresa} ({dominio}). Usa algo concreto de lo que hace la empresa. Contexto: {descripcion}' }),
  colx('subject_line', 'redaccion', 'Asunto personalizado', 'Un asunto corto (3–6 palabras) para cada persona.', 'contacto', 'texto', 'ia',
    { prompt: 'Escribe un asunto de email en frío de 3 a 6 palabras, en minúsculas, sin signos de exclamación, para {nombre}, {cargo} en {empresa}.' }),
  colx('latest_news', 'investigar', 'Últimas noticias de la empresa', 'Busca la noticia más reciente sobre la empresa del prospecto.', 'empresa', 'texto', 'ia',
    { prompt: 'Busca en la web la noticia o novedad pública más reciente (últimos 6 meses) sobre {empresa} ({dominio}). Responde en una frase con la fecha. Si no hay nada fiable, responde «Sin novedades».' }),
  colx('recent_funding', 'investigar', '¿Recibió financiación este mes?', 'Detecta si la empresa recibió financiación recientemente.', 'empresa', 'si_no', 'ia',
    { prompt: '¿{empresa} ({dominio}) anunció financiación en los últimos 30 días? Responde «Sí» o «No» y, si es Sí, monto e inversores en la nota.' }),
  colx('hiring_roles', 'investigar', 'Roles que está contratando', 'Resume los puestos abiertos de la empresa.', 'empresa', 'texto', 'ia',
    { prompt: 'Resume en una línea qué roles está contratando ahora {empresa} ({dominio}) según su web de empleo y LinkedIn. Si no hay ofertas, responde «Sin ofertas».' }),
  colx('company_summary', 'investigar', 'Resumen de la empresa', 'Qué hace la empresa, en una frase.', 'empresa', 'texto', 'ia',
    { prompt: 'Describe en una frase (máx. 25 palabras) qué hace {empresa} ({dominio}) y a quién le vende.' }),
  colx('tech_stack', 'extraer', 'Tecnologías que usa', 'Extrae las herramientas y tecnologías que usa la empresa.', 'empresa', 'texto', 'ia',
    { prompt: 'Indica las 3 a 6 tecnologías o herramientas principales que usa {empresa} ({dominio}) (CRM, e-commerce, nube…). Solo las que puedas comprobar.' }),
  colx('extract_value_prop', 'extraer', 'Propuesta de valor', 'Extrae la propuesta de valor de la web de la empresa.', 'empresa', 'texto', 'ia',
    { prompt: 'Extrae la propuesta de valor principal de la web de {empresa} ({dominio}) en una frase.' }),
  colx('seniority_from_title', 'crm', 'Seniority desde el cargo', 'Clasifica el cargo en C-level, VP, Director, Manager u Otro.', 'contacto', 'texto', 'regla', { regla: 'seniority_from_title' }),
  colx('department_from_title', 'crm', 'Departamento desde el cargo', 'Asigna Ventas, Marketing, Ingeniería, Producto, RR. HH., Finanzas…', 'contacto', 'texto', 'regla', { regla: 'department_from_title' }),
  colx('domain_from_website', 'crm', 'Dominio desde la web', 'Saca el dominio limpio de la web de la empresa.', 'empresa', 'texto', 'regla', { regla: 'domain_from_website' }),
  colx('company_size_bucket', 'segmentar', 'Tramo de tamaño', 'Agrupa el tamaño: Micro, Pequeña, Mediana, Grande o Enterprise.', 'empresa', 'texto', 'regla', { regla: 'company_size_bucket' }),
  colx('icp_fit', 'segmentar', 'Encaje con mi ICP', 'Puntúa de 1 a 5 qué tan bien encaja la empresa con tu cliente ideal.', 'empresa', 'numero', 'ia',
    { prompt: 'Puntúa de 1 a 5 cuánto encaja {empresa} ({dominio}, industria {industria}) con este cliente ideal: «{icp}». Responde el número y una razón de máx. 12 palabras.', params: ['icp'] }),
];
const TABS = [['recomendado', 'Recomendado'], ['crm', 'CRM'], ['limpiar', 'Limpiar'], ['redaccion', 'Redacción'], ['extraer', 'Extraer'], ['investigar', 'Investigar'], ['segmentar', 'Segmentar']];
const RECOMENDADAS = ['clean_first_name', 'icebreaker_company', 'latest_news'];
const COL = Object.fromEntries(COLS.map(c => [c.id, c]));
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

// ───────────────────────────── Tablas ─────────────────────────────
async function init(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS signal_agents (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, nombre TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL, entidad TEXT NOT NULL DEFAULT 'empresa',
    config JSONB NOT NULL DEFAULT '{}', alcance JSONB NOT NULL DEFAULT '{}', accion JSONB NOT NULL DEFAULT '{}',
    limite_semanal INTEGER NOT NULL DEFAULT 50, estado TEXT NOT NULL DEFAULT 'activo', secret TEXT NOT NULL DEFAULT '',
    last_run_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS signal_agents_user_idx ON signal_agents (user_id)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS signal_events (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, agent_id INTEGER NOT NULL REFERENCES signal_agents(id) ON DELETE CASCADE,
    entidad TEXT NOT NULL DEFAULT 'empresa', company_id INTEGER, contact_id INTEGER, senal TEXT NOT NULL DEFAULT '', resumen TEXT NOT NULL DEFAULT '',
    fuentes JSONB NOT NULL DEFAULT '[]', confianza INTEGER, fecha_senal DATE, estado TEXT NOT NULL DEFAULT 'nuevo', raw JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS signal_events_agent_idx ON signal_events (agent_id, created_at DESC)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS signal_events_user_idx ON signal_events (user_id, estado)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS signal_checks (
    agent_id INTEGER NOT NULL REFERENCES signal_agents(id) ON DELETE CASCADE, entidad TEXT NOT NULL, ref_id INTEGER NOT NULL, senal TEXT NOT NULL DEFAULT '',
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), detectada BOOLEAN NOT NULL DEFAULT FALSE, PRIMARY KEY (agent_id, entidad, ref_id, senal))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS ai_columns (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, scope_type TEXT NOT NULL DEFAULT 'global', scope_id INTEGER NOT NULL DEFAULT 0, nombre TEXT NOT NULL,
    clave TEXT NOT NULL DEFAULT '', entidad TEXT NOT NULL DEFAULT 'contacto', tipo TEXT NOT NULL DEFAULT 'texto', modo TEXT NOT NULL DEFAULT 'ia',
    regla TEXT NOT NULL DEFAULT '', prompt TEXT NOT NULL DEFAULT '', params JSONB NOT NULL DEFAULT '{}', catalog_id TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS ai_columns_scope_idx ON ai_columns (user_id, scope_type, scope_id)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS ai_column_values (
    column_id INTEGER NOT NULL REFERENCES ai_columns(id) ON DELETE CASCADE, entity_id INTEGER NOT NULL, valor TEXT NOT NULL DEFAULT '',
    nota TEXT NOT NULL DEFAULT '', fuentes JSONB NOT NULL DEFAULT '[]', estado TEXT NOT NULL DEFAULT 'listo', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (column_id, entity_id))`);
}

// ───────────────────────────── Agentes de señales ─────────────────────────────
const arr = (v, n, m) => (Array.isArray(v) ? v : String(v || '').split(/[\n,;]+/)).map(x => S(x, m || 80)).filter(Boolean).slice(0, n || 50);
function normAgente(b, prev) {
  const tipo = SIG[b.tipo] ? b.tipo : (prev && prev.tipo);
  if (!tipo) throw new Error('Elige un tipo de señal');
  const def = SIG[tipo], cfg = b.config || {}, al = b.alcance || {}, ac = b.accion || {};
  let preguntas = (Array.isArray(cfg.preguntas) ? cfg.preguntas : []).map(p => ({ nombre: S(p.nombre, 60), pregunta: S(p.pregunta, 300) })).filter(p => p.nombre && p.pregunta).slice(0, 6);
  if (tipo === 'senales_ia' && !preguntas.length) throw new Error('Añade al menos una señal con su nombre y su pregunta');
  if (def.pregunta && tipo !== 'senales_ia') preguntas = [{ nombre: def.n, pregunta: S(cfg.pregunta_extra, 300) ? def.pregunta + ' ' + S(cfg.pregunta_extra, 300) : def.pregunta }];
  const modo = ['todos', 'secuencia', 'lista', 'cliente'].includes(al.modo) ? al.modo : 'todos';
  return {
    nombre: S(b.nombre, 100) || def.n, tipo, entidad: def.entidad,
    config: { preguntas, nota: S(cfg.nota, 500), revisar_cada_dias: Math.min(180, Math.max(1, int(cfg.revisar_cada_dias, 30))), ...(def.fuente === 'webhook' ? {} : {}) },
    alcance: { modo, secuencia_id: int(al.secuencia_id, 0), lista_id: int(al.lista_id, 0), cliente_id: int(al.cliente_id, 0), paises: arr(al.paises, 40), industrias: arr(al.industrias, 40), tamanos: arr(al.tamanos, 20), excluir: arr(al.excluir, 200, 120) },
    accion: { notificar: ac.notificar !== false, crear_tarea: !!ac.crear_tarea, secuencia_id: int(ac.secuencia_id, 0), columnas: arr(ac.columnas, 10, 40) },
    limite: Math.min(1000, Math.max(5, int(b.limite_semanal, 50))), estado: ['activo', 'pausado'].includes(b.estado) ? b.estado : ((prev && prev.estado) || 'activo'),
  };
}
const rowAg = r => r && ({ id: r.id, nombre: r.nombre, tipo: r.tipo, entidad: r.entidad, config: r.config, alcance: r.alcance, accion: r.accion, limite_semanal: r.limite_semanal, estado: r.estado, fuente: (SIG[r.tipo] || {}).fuente || 'ia', categoria: (SIG[r.tipo] || {}).cat || '', last_run_at: r.last_run_at, created_at: r.created_at, ...(r.n_eventos != null ? { eventos: r.n_eventos, nuevos: r.n_nuevos, semana: r.n_semana } : {}), ...(r.secret && (SIG[r.tipo] || {}).fuente === 'webhook' ? { webhook_secret: r.secret } : {}) });

async function listAgents(pool, uid) {
  const { rows } = await pool.query(`SELECT a.*, (SELECT COUNT(*)::int FROM signal_events e WHERE e.agent_id=a.id) n_eventos,
      (SELECT COUNT(*)::int FROM signal_events e WHERE e.agent_id=a.id AND e.estado='nuevo') n_nuevos,
      (SELECT COUNT(*)::int FROM signal_events e WHERE e.agent_id=a.id AND e.created_at > date_trunc('week', NOW())) n_semana
    FROM signal_agents a WHERE a.user_id=$1 ORDER BY a.id DESC`, [uid]);
  return rows.map(rowAg);
}
async function getAgent(pool, uid, id) { const { rows: [r] } = await pool.query('SELECT * FROM signal_agents WHERE id=$1 AND user_id=$2', [int(id, 0), uid]); if (!r) throw new Error('No encontré ese agente de señales'); return r; }
async function saveAgent(pool, uid, b, id) {
  const prev = id ? await getAgent(pool, uid, id) : null, n = normAgente(b, prev);
  if (prev) {
    const { rows: [r] } = await pool.query(`UPDATE signal_agents SET nombre=$1, tipo=$2, entidad=$3, config=$4::jsonb, alcance=$5::jsonb, accion=$6::jsonb, limite_semanal=$7, estado=$8, updated_at=NOW() WHERE id=$9 AND user_id=$10 RETURNING *`,
      [n.nombre, n.tipo, n.entidad, JSON.stringify(n.config), JSON.stringify(n.alcance), JSON.stringify(n.accion), n.limite, n.estado, prev.id, uid]);
    return rowAg(r);
  }
  const { rows: [r] } = await pool.query(`INSERT INTO signal_agents (user_id,nombre,tipo,entidad,config,alcance,accion,limite_semanal,estado,secret) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10) RETURNING *`,
    [uid, n.nombre, n.tipo, n.entidad, JSON.stringify(n.config), JSON.stringify(n.alcance), JSON.stringify(n.accion), n.limite, n.estado, crypto.randomBytes(16).toString('hex')]);
  return rowAg(r);
}

// Qué revisar ahora: cuentas (o personas) del alcance que aún no se han comprobado en los últimos N días, sin pasar el tope semanal.
async function targets(pool, uid, agent, limite) {
  const al = agent.alcance || {}, cfg = agent.config || {}, lim = Math.min(50, Math.max(1, int(limite, 10)));
  const { rows: [{ n: semana }] } = await pool.query(`SELECT COUNT(*)::int n FROM signal_events WHERE agent_id=$1 AND created_at > date_trunc('week', NOW())`, [agent.id]);
  const restante = Math.max(0, agent.limite_semanal - semana);
  const esC = agent.entidad === 'contacto', args = [uid, agent.id, Math.max(1, int(cfg.revisar_cada_dias, 30))];
  const where = [], add = v => { args.push(v); return '$' + args.length; };
  const co = esC ? 'co' : 'x';
  if (al.modo === 'secuencia' && al.secuencia_id) where.push(esC ? `k.id IN (SELECT contact_id FROM lm_contact_sequences WHERE sequence_id=${add(al.secuencia_id)})` : `x.id IN (SELECT k2.company_id FROM lm_contacts k2 JOIN lm_contact_sequences cs ON cs.contact_id=k2.id WHERE cs.sequence_id=${add(al.secuencia_id)} AND k2.company_id IS NOT NULL)`);
  if (al.modo === 'lista' && al.lista_id) where.push(esC ? `k.id IN (SELECT item_id FROM lm_list_items WHERE list_id=${add(al.lista_id)})` : `x.id IN (SELECT item_id FROM lm_list_items WHERE list_id=${add(al.lista_id)})`);
  if (al.modo === 'cliente' && al.cliente_id) where.push(`${esC ? 'k' : 'x'}.outbound_client_id=${add(al.cliente_id)}`);
  if ((al.paises || []).length) where.push(`${co}.pais ILIKE ANY(${add(al.paises.map(p => '%' + p + '%'))})`);
  if ((al.industrias || []).length) where.push(`${co}.industria ILIKE ANY(${add(al.industrias.map(p => '%' + p + '%'))})`);
  if ((al.tamanos || []).length) where.push(`${co}.tamano = ANY(${add(al.tamanos)})`);
  if ((al.excluir || []).length) where.push(`LOWER(COALESCE(${co}.dominio,'')) <> ALL(${add(al.excluir.map(x => dominioDe(x) || x.toLowerCase()))})`);
  const W = where.length ? ' AND ' + where.join(' AND ') : '';
  const sql = esC
    ? `SELECT k.id, k.nombre, k.apellido, k.cargo, k.linkedin, k.email, k.empresa_nombre, co.nombre AS co_nombre, co.dominio, co.website, co.pais FROM lm_contacts k LEFT JOIN lm_companies co ON co.id=k.company_id
        WHERE k.user_id=$1 ${W} AND NOT EXISTS (SELECT 1 FROM signal_checks c WHERE c.agent_id=$2 AND c.entidad='contacto' AND c.ref_id=k.id AND c.checked_at > NOW() - ($3||' days')::interval) ORDER BY k.id LIMIT ${Math.min(lim, restante)}`
    : `SELECT x.id, x.nombre, x.dominio, x.website, x.industria, x.tamano, x.pais, x.linkedin, x.descripcion FROM lm_companies x
        WHERE x.user_id=$1 ${W} AND NOT EXISTS (SELECT 1 FROM signal_checks c WHERE c.agent_id=$2 AND c.entidad='empresa' AND c.ref_id=x.id AND c.checked_at > NOW() - ($3||' days')::interval) ORDER BY x.id LIMIT ${Math.min(lim, restante)}`;
  if (!restante) return { restante: 0, semana, tope: agent.limite_semanal, objetivos: [], nota: 'Se alcanzó el tope semanal de señales de este agente.' };
  const { rows } = await pool.query(sql, args);
  const preguntas = (cfg.preguntas || []);
  const objetivos = rows.map(r => {
    const cuenta = esC ? `${[r.nombre, r.apellido].filter(Boolean).join(' ')} (${r.cargo || 'cargo desconocido'} at ${r.co_nombre || r.empresa_nombre || 'unknown company'}${r.dominio ? ', ' + r.dominio : ''})` : `${r.nombre}${r.dominio ? ' (' + r.dominio + ')' : ''}`;
    return { tipo: esC ? 'contacto' : 'empresa', id: r.id, nombre: esC ? [r.nombre, r.apellido].filter(Boolean).join(' ') : r.nombre, cuenta, dominio: r.dominio || '', website: r.website || '', linkedin: r.linkedin || '', pais: r.pais || '', ...(esC ? { cargo: r.cargo || '', empresa: r.co_nombre || r.empresa_nombre || '' } : { industria: r.industria || '', tamano: r.tamano || '', descripcion: S(r.descripcion, 300) }),
      senales: preguntas.map(p => ({ senal: p.nombre, pregunta: p.pregunta.replace(/\{account\}/gi, cuenta) })) };
  });
  return { restante, semana, tope: agent.limite_semanal, objetivos };
}

// Claude (o tú a mano) reporta lo que encontró. detectada=false también cuenta como «revisada» para no volver a mirar esa cuenta.
async function report(pool, uid, agentId, resultados) {
  const ag = await getAgent(pool, uid, agentId), list = (Array.isArray(resultados) ? resultados : []).slice(0, 100);
  let guardadas = 0, revisadas = 0, repetidas = 0;
  for (const r of list) {
    const esC = (r.tipo || ag.entidad) === 'contacto', ref = int(r.id, 0), senal = S(r.senal, 80) || ag.nombre; if (!ref) continue;
    const { rows: [dueno] } = await pool.query(esC ? 'SELECT id, company_id FROM lm_contacts WHERE id=$1 AND user_id=$2' : 'SELECT id FROM lm_companies WHERE id=$1 AND user_id=$2', [ref, uid]); if (!dueno) continue;
    await pool.query(`INSERT INTO signal_checks (agent_id, entidad, ref_id, senal, checked_at, detectada) VALUES ($1,$2,$3,$4,NOW(),$5)
      ON CONFLICT (agent_id, entidad, ref_id, senal) DO UPDATE SET checked_at=NOW(), detectada=EXCLUDED.detectada`, [ag.id, esC ? 'contacto' : 'empresa', ref, senal, !!r.detectada]);
    revisadas++;
    if (!r.detectada) continue;
    const resumen = S(r.resumen, 1500), fuentes = (Array.isArray(r.fuentes) ? r.fuentes : []).slice(0, 8).map(f => ({ url: S(f.url || f, 500), titulo: S(f.titulo, 160), fecha: S(f.fecha, 20) })).filter(f => /^https?:\/\//i.test(f.url));
    const { rows: [dup] } = await pool.query(`SELECT id FROM signal_events WHERE agent_id=$1 AND senal=$2 AND ${esC ? 'contact_id' : 'company_id'}=$3 AND created_at > NOW() - interval '30 days' LIMIT 1`, [ag.id, senal, ref]);
    if (dup) { repetidas++; continue; }
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(S(r.fecha_senal, 10)) ? S(r.fecha_senal, 10) : null;
    await pool.query(`INSERT INTO signal_events (user_id, agent_id, entidad, company_id, contact_id, senal, resumen, fuentes, confianza, fecha_senal) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)`,
      [uid, ag.id, esC ? 'contacto' : 'empresa', esC ? dueno.company_id : ref, esC ? ref : null, senal, resumen, JSON.stringify(fuentes), r.confianza == null ? null : Math.min(100, Math.max(0, int(r.confianza, 0))), fecha]);
    guardadas++;
  }
  await pool.query('UPDATE signal_agents SET last_run_at=NOW() WHERE id=$1', [ag.id]);
  return { revisadas, senales_nuevas: guardadas, repetidas };
}
async function events(pool, uid, agentId, { estado, limite, offset } = {}) {
  const args = [uid], W = [];
  if (agentId) { args.push(int(agentId, 0)); W.push(`e.agent_id=$${args.length}`); }
  if (estado) { args.push(S(estado, 20)); W.push(`e.estado=$${args.length}`); }
  const { rows } = await pool.query(`SELECT e.*, a.nombre AS agente, co.nombre AS empresa, co.dominio, co.website, k.nombre AS c_nombre, k.apellido AS c_apellido, k.cargo AS c_cargo
      FROM signal_events e JOIN signal_agents a ON a.id=e.agent_id LEFT JOIN lm_companies co ON co.id=e.company_id LEFT JOIN lm_contacts k ON k.id=e.contact_id
      WHERE e.user_id=$1 ${W.length ? 'AND ' + W.join(' AND ') : ''} ORDER BY e.created_at DESC LIMIT ${Math.min(500, int(limite, 100))} OFFSET ${Math.max(0, int(offset, 0))}`, args);
  return rows.map(e => ({ id: e.id, agent_id: e.agent_id, agente: e.agente, entidad: e.entidad, company_id: e.company_id, contact_id: e.contact_id, empresa: e.empresa || '', dominio: e.dominio || '', contacto: [e.c_nombre, e.c_apellido].filter(Boolean).join(' '), cargo: e.c_cargo || '',
    senal: e.senal, resumen: e.resumen, fuentes: e.fuentes, confianza: e.confianza, fecha_senal: e.fecha_senal, estado: e.estado, creado: e.created_at }));
}

// ───────────────────────────── Columnas de IA ─────────────────────────────
const colOut = c => ({ id: c.id, nombre: c.nombre, clave: c.clave, entidad: c.entidad, tipo: c.tipo, modo: c.modo, regla: c.regla, prompt: c.prompt, params: c.params, catalog_id: c.catalog_id, scope_type: c.scope_type, scope_id: c.scope_id, ...(c.n_listo != null ? { listos: c.n_listo, total: c.n_total } : {}) });
async function entidadesDe(pool, uid, col) {   // ids de contactos o empresas dentro del alcance de la columna
  const esC = col.entidad === 'contacto';
  if (col.scope_type === 'sequence') {
    const { rows } = await pool.query(esC
      ? `SELECT DISTINCT cs.contact_id AS id FROM lm_contact_sequences cs WHERE cs.sequence_id=$1 AND cs.user_id=$2`
      : `SELECT DISTINCT k.company_id AS id FROM lm_contact_sequences cs JOIN lm_contacts k ON k.id=cs.contact_id WHERE cs.sequence_id=$1 AND cs.user_id=$2 AND k.company_id IS NOT NULL`, [col.scope_id, uid]);
    return rows.map(r => r.id);
  }
  const { rows } = await pool.query(`SELECT id FROM ${esC ? 'lm_contacts' : 'lm_companies'} WHERE user_id=$1`, [uid]); return rows.map(r => r.id);
}
async function datosDe(pool, uid, col, ids) {
  if (!ids.length) return [];
  const { rows } = await pool.query(col.entidad === 'contacto'
    ? `SELECT k.id, k.nombre, k.apellido, k.cargo, k.empresa_nombre, co.nombre AS co_nombre, co.dominio, co.website, co.industria, co.tamano, co.descripcion FROM lm_contacts k LEFT JOIN lm_companies co ON co.id=k.company_id WHERE k.user_id=$1 AND k.id = ANY($2::int[])`
    : `SELECT id, nombre, dominio, website, industria, tamano, descripcion, funding, tecnologias FROM lm_companies WHERE user_id=$1 AND id = ANY($2::int[])`, [uid, ids]);
  return rows;
}
async function applyRule(pool, uid, col) {
  const rule = REGLAS[col.regla]; if (!rule) return { aplicadas: 0 };
  const ids = await entidadesDe(pool, uid, col), datos = await datosDe(pool, uid, col, ids); let n = 0;
  for (const d of datos) {
    const v = rule.f(d); if (v == null) continue;
    await pool.query(`INSERT INTO ai_column_values (column_id, entity_id, valor, estado, updated_at) VALUES ($1,$2,$3,'listo',NOW()) ON CONFLICT (column_id, entity_id) DO UPDATE SET valor=EXCLUDED.valor, estado='listo', updated_at=NOW()`, [col.id, d.id, String(v).slice(0, 1000)]); n++;
  }
  return { aplicadas: n };
}
async function createColumn(pool, uid, b) {
  const cat = b.catalog_id ? COL[b.catalog_id] : null; if (b.catalog_id && !cat) throw new Error('Esa columna no existe en el catálogo');
  const scope_type = b.scope_type === 'sequence' ? 'sequence' : 'global', scope_id = scope_type === 'sequence' ? int(b.scope_id, 0) : 0;
  if (scope_type === 'sequence') { const { rows: [s] } = await pool.query('SELECT id FROM sequences WHERE id=$1 AND user_id=$2', [scope_id, uid]); if (!s) throw new Error('No encontré esa secuencia'); }
  const nombre = S(b.nombre, 60) || (cat && cat.n); if (!nombre) throw new Error('Ponle un nombre a la columna');
  const modo = cat ? cat.modo : 'ia', prompt = cat ? (cat.prompt || '') : S(b.prompt, 2000);
  if (modo === 'ia' && !prompt) throw new Error('Escribe la instrucción de la columna');
  const ent = cat ? cat.ent : (b.entidad === 'empresa' ? 'empresa' : 'contacto'), tipo = cat ? cat.tipo : (['texto', 'si_no', 'fecha', 'numero', 'url'].includes(b.tipo) ? b.tipo : 'texto');
  const params = {}; (cat && cat.params || []).forEach(p => { params[p] = S((b.params || {})[p], 500); });
  if (cat && (cat.params || []).some(p => !params[p])) throw new Error('Completa: ' + cat.params.join(', '));
  const dup = await pool.query(`SELECT id FROM ai_columns WHERE user_id=$1 AND scope_type=$2 AND scope_id=$3 AND (catalog_id<>'' AND catalog_id=$4 OR LOWER(nombre)=LOWER($5))`, [uid, scope_type, scope_id, cat ? cat.id : '-', nombre]);
  if (dup.rows[0]) throw new Error('Ya tienes una columna «' + nombre + '» aquí');
  const { rows: [c] } = await pool.query(`INSERT INTO ai_columns (user_id, scope_type, scope_id, nombre, clave, entidad, tipo, modo, regla, prompt, params, catalog_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12) RETURNING *`,
    [uid, scope_type, scope_id, nombre, slug(nombre), ent, tipo, modo, cat && cat.regla || '', prompt, JSON.stringify(params), cat ? cat.id : '']);
  const r = modo === 'regla' ? await applyRule(pool, uid, c) : null;
  return { columna: colOut(c), ...(r || {}) };
}
async function listColumns(pool, uid, scope_type, scope_id) {
  const { rows } = await pool.query(`SELECT c.*, (SELECT COUNT(*)::int FROM ai_column_values v WHERE v.column_id=c.id AND v.estado='listo') n_listo FROM ai_columns c WHERE c.user_id=$1 AND (c.scope_type='global' OR (c.scope_type=$2 AND c.scope_id=$3)) ORDER BY c.id`, [uid, scope_type || 'global', int(scope_id, 0)]);
  const out = [];
  for (const c of rows) { const ids = await entidadesDe(pool, uid, c); out.push(colOut(Object.assign(c, { n_total: ids.length }))); }
  return out;
}
async function getColumn(pool, uid, id) { const { rows: [c] } = await pool.query('SELECT * FROM ai_columns WHERE id=$1 AND user_id=$2', [int(id, 0), uid]); if (!c) throw new Error('No encontré esa columna'); return c; }
const render = (tpl, d, params) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => {
  const map = { nombre: [d.nombre, d.apellido].filter(Boolean).join(' ') || d.nombre, cargo: d.cargo, empresa: d.co_nombre || d.empresa_nombre || d.nombre, dominio: d.dominio || d.website, industria: d.industria, descripcion: d.descripcion, tamano: d.tamano, ...(params || {}) };
  if (k === 'nombre' && d.apellido === undefined) return d.nombre || ''; if (k === 'empresa' && d.co_nombre === undefined && d.empresa_nombre === undefined) return d.nombre || '';
  return map[k] != null && map[k] !== '' ? String(map[k]) : '(sin dato)';
});
async function pendingCells(pool, uid, colId, limite) {
  const col = await getColumn(pool, uid, colId); if (col.modo === 'regla') { await applyRule(pool, uid, col); return { columna: colOut(col), pendientes: [], nota: 'Esta columna se calcula sola, no hay nada pendiente.' }; }
  const ids = await entidadesDe(pool, uid, col);
  const { rows: hechos } = await pool.query(`SELECT entity_id FROM ai_column_values WHERE column_id=$1 AND estado='listo'`, [col.id]); const ya = new Set(hechos.map(h => h.entity_id));
  const falta = ids.filter(i => !ya.has(i)), pendientes = (await datosDe(pool, uid, col, falta.slice(0, Math.min(50, int(limite, 10))))).map(d => ({ entity_id: d.id, entidad: col.entidad, quien: col.entidad === 'contacto' ? [d.nombre, d.apellido].filter(Boolean).join(' ') + (d.cargo ? ' · ' + d.cargo : '') + ' · ' + (d.co_nombre || d.empresa_nombre || '') : d.nombre, dominio: d.dominio || d.website || '', instruccion: render(col.prompt, d, col.params) }));
  return { columna: colOut(col), tipo_respuesta: col.tipo, total: ids.length, faltan: falta.length, pendientes };
}
async function setValues(pool, uid, colId, valores) {
  const col = await getColumn(pool, uid, colId), ids = new Set(await entidadesDe(pool, uid, col)); let n = 0;
  for (const v of (Array.isArray(valores) ? valores : []).slice(0, 200)) {
    const eid = int(v.entity_id, 0); if (!ids.has(eid)) continue;
    let val = S(v.valor, 1000); if (col.tipo === 'si_no') val = /^(s[ií]|yes|true|1)/i.test(val) ? 'Sí' : 'No'; if (col.tipo === 'numero') { const m = val.match(/-?\d+([.,]\d+)?/); val = m ? m[0].replace(',', '.') : ''; }
    const fu = (Array.isArray(v.fuentes) ? v.fuentes : []).map(f => S(f, 500)).filter(f => /^https?:\/\//i.test(f)).slice(0, 5);
    await pool.query(`INSERT INTO ai_column_values (column_id, entity_id, valor, nota, fuentes, estado, updated_at) VALUES ($1,$2,$3,$4,$5::jsonb,'listo',NOW()) ON CONFLICT (column_id, entity_id) DO UPDATE SET valor=EXCLUDED.valor, nota=EXCLUDED.nota, fuentes=EXCLUDED.fuentes, estado='listo', updated_at=NOW()`, [col.id, eid, val, S(v.nota, 400), JSON.stringify(fu)]); n++;
  }
  return { guardados: n };
}
async function valuesFor(pool, uid, scope_type, scope_id) {
  const cols = await listColumns(pool, uid, scope_type, scope_id); if (!cols.length) return { columnas: [], valores: {} };
  const { rows } = await pool.query(`SELECT column_id, entity_id, valor, nota FROM ai_column_values WHERE column_id = ANY($1::int[])`, [cols.map(c => c.id)]);
  const valores = {}; rows.forEach(r => { (valores[r.column_id] = valores[r.column_id] || {})[r.entity_id] = r.nota ? { v: r.valor, n: r.nota } : r.valor; });
  return { columnas: cols, valores };
}

// ───────────────────────────── Buscar emails con confianza mínima ─────────────────────────────
async function findEmails(pool, uid, { sequence_id, ids, min_score, solo_sin_email }) {
  const minScore = Math.min(100, Math.max(0, int(min_score, 75))), solo = solo_sin_email !== false;
  let cids = (Array.isArray(ids) ? ids : []).map(Number).filter(Boolean);
  if (int(sequence_id, 0)) { const { rows } = await pool.query(`SELECT k.id FROM lm_contact_sequences cs JOIN lm_contacts k ON k.id=cs.contact_id WHERE cs.sequence_id=$1 AND cs.user_id=$2 ${solo ? "AND COALESCE(k.email,'')=''" : ''}`, [int(sequence_id, 0), uid]); cids = cids.concat(rows.map(r => r.id)); }
  cids = [...new Set(cids)].slice(0, 5000);
  if (!cids.length) return { total: 0, queued: 0, pending: 0, nota: 'No hay prospectos para buscar (todos ya tienen email).' };
  const { rows: ok } = await pool.query(`SELECT id FROM lm_contacts WHERE user_id=$1 AND id = ANY($2::int[]) ${solo ? "AND COALESCE(email,'')=''" : ''}`, [uid, cids]);
  const { queueVerify } = require('./lmVerifyService'), q = queueVerify(pool, uid, ok.map(r => r.id), { minScore });
  return { total: ok.length, min_confidence: minScore, ...q };
}
async function emailStatus(pool, uid, { sequence_id, min_score }) {
  const minScore = Math.min(100, Math.max(0, int(min_score, 75))), { queueSize } = require('./lmVerifyService');
  const { rows: [r] } = await pool.query(`SELECT COUNT(*)::int total, COUNT(*) FILTER (WHERE COALESCE(k.email,'')<>'')::int con_email,
      COUNT(*) FILTER (WHERE COALESCE(k.email,'')<>'' AND k.email_score >= $3 AND k.fuente='enricher')::int encontrados,
      COUNT(*) FILTER (WHERE COALESCE(k.email,'')='' AND k.raw ? 'email_candidato')::int bajo_umbral,
      COUNT(*) FILTER (WHERE COALESCE(k.email,'')='' AND k.email_status='unknown')::int sin_resultado
    FROM lm_contact_sequences cs JOIN lm_contacts k ON k.id=cs.contact_id WHERE cs.sequence_id=$1 AND cs.user_id=$2`, [int(sequence_id, 0), uid, minScore]);
  return { ...r, en_cola: queueSize(), min_confidence: minScore };
}

// ───────────────────────────── Rutas ─────────────────────────────
function mount(app, { pool, express, requireAuth, notify }) {
  init(pool).catch(e => console.error('[signals] init', e.message));
  const w = fn => async (req, res) => { try { res.json(await fn(req, req.workspaceOwnerId)); } catch (e) { res.status(/No encontr|Elige|Añade|Escribe|Completa|Ponle|Ya tienes|Esa columna/.test(e.message) ? 400 : 500).json({ error: e.message }); } };
  app.get('/api/lm/signals/catalog', requireAuth, (req, res) => res.json({ categorias: CATS, senales: SIGNALS, plantillas_ia: PLANTILLAS_IA }));
  app.get('/api/lm/signals/agents', requireAuth, w((req, uid) => listAgents(pool, uid)));
  app.post('/api/lm/signals/agents', requireAuth, w((req, uid) => saveAgent(pool, uid, req.body || {})));
  app.put('/api/lm/signals/agents/:id', requireAuth, w((req, uid) => saveAgent(pool, uid, req.body || {}, req.params.id)));
  app.delete('/api/lm/signals/agents/:id', requireAuth, w(async (req, uid) => { await pool.query('DELETE FROM signal_agents WHERE id=$1 AND user_id=$2', [int(req.params.id, 0), uid]); return { ok: true }; }));
  app.post('/api/lm/signals/agents/:id/toggle', requireAuth, w(async (req, uid) => { const a = await getAgent(pool, uid, req.params.id); const { rows: [r] } = await pool.query(`UPDATE signal_agents SET estado=$1, updated_at=NOW() WHERE id=$2 RETURNING *`, [a.estado === 'activo' ? 'pausado' : 'activo', a.id]); return rowAg(r); }));
  app.get('/api/lm/signals/agents/:id/targets', requireAuth, w(async (req, uid) => targets(pool, uid, await getAgent(pool, uid, req.params.id), req.query.limite)));
  app.post('/api/lm/signals/agents/:id/report', requireAuth, w((req, uid) => report(pool, uid, req.params.id, (req.body || {}).resultados)));
  app.get('/api/lm/signals/events', requireAuth, w((req, uid) => events(pool, uid, req.query.agent_id, req.query)));
  app.patch('/api/lm/signals/events/:id', requireAuth, w(async (req, uid) => { const e = ['nuevo', 'revisado', 'descartado', 'en_secuencia'].includes((req.body || {}).estado) ? req.body.estado : 'revisado'; await pool.query('UPDATE signal_events SET estado=$1 WHERE id=$2 AND user_id=$3', [e, int(req.params.id, 0), uid]); return { ok: true }; }));
  app.get('/api/lm/signals/stats', requireAuth, w(async (req, uid) => { const { rows: [r] } = await pool.query(`SELECT (SELECT COUNT(*)::int FROM signal_agents WHERE user_id=$1 AND estado='activo') agentes, (SELECT COUNT(*)::int FROM signal_events WHERE user_id=$1 AND estado='nuevo') nuevas`, [uid]); return r; }));

  // Webhook público: eventos externos (formularios, producto, visitas web…). Cada agente de «Señales externas» tiene su dirección secreta.
  const hookJson = express.json({ limit: '64kb' });
  app.post('/hooks/signals/:id/:secret', hookJson, async (req, res) => {
    try {
      const { rows: [a] } = await pool.query(`SELECT * FROM signal_agents WHERE id=$1 AND secret=$2 AND estado='activo'`, [int(req.params.id, 0), S(req.params.secret, 64)]); if (!a) return res.status(404).json({ error: 'Webhook no válido' });
      const b = req.body || {}, uid = a.user_id; let company_id = null, contact_id = null;
      const email = S(b.email, 200).toLowerCase(), dom = dominioDe(b.dominio || b.domain || b.website || (email.includes('@') ? email.split('@')[1] : ''));
      if (email) { const { rows: [k] } = await pool.query('SELECT id, company_id FROM lm_contacts WHERE user_id=$1 AND LOWER(email)=$2 LIMIT 1', [uid, email]); if (k) { contact_id = k.id; company_id = k.company_id; } }
      if (!company_id && dom) { const { rows: [c] } = await pool.query(`SELECT id FROM lm_companies WHERE user_id=$1 AND (LOWER(dominio)=$2 OR LOWER(website) LIKE '%'||$2||'%') LIMIT 1`, [uid, dom]); if (c) company_id = c.id; }
      if (!company_id && !contact_id) return res.status(202).json({ ok: true, guardado: false, motivo: 'No encontré esa empresa ni ese contacto en tu base' });
      const resumen = S(b.resumen || b.descripcion || b.evento || b.event, 1500), senal = S(b.senal || b.evento || b.event, 80) || a.nombre;
      await pool.query(`INSERT INTO signal_events (user_id, agent_id, entidad, company_id, contact_id, senal, resumen, fuentes, raw) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb)`,
        [uid, a.id, contact_id ? 'contacto' : 'empresa', company_id, contact_id, senal, resumen, JSON.stringify(/^https?:\/\//i.test(S(b.url, 500)) ? [{ url: S(b.url, 500), titulo: '', fecha: '' }] : []), JSON.stringify({ origen: 'webhook' })]);
      await pool.query('UPDATE signal_agents SET last_run_at=NOW() WHERE id=$1', [a.id]);
      res.json({ ok: true, guardado: true });
    } catch (e) { res.status(500).json({ error: 'Error interno' }); }
  });

  // Columnas de IA
  app.get('/api/lm/ai-columns/catalog', requireAuth, (req, res) => res.json({ tabs: TABS, recomendadas: RECOMENDADAS, columnas: COLS.map(c => ({ id: c.id, tab: c.tab, nombre: c.n, descripcion: c.d, entidad: c.ent, tipo: c.tipo, modo: c.modo, params: c.params || [] })) }));
  app.get('/api/lm/ai-columns', requireAuth, w((req, uid) => valuesFor(pool, uid, req.query.scope_type, req.query.scope_id)));
  app.post('/api/lm/ai-columns', requireAuth, w((req, uid) => createColumn(pool, uid, req.body || {})));
  app.delete('/api/lm/ai-columns/:id', requireAuth, w(async (req, uid) => { await pool.query('DELETE FROM ai_columns WHERE id=$1 AND user_id=$2', [int(req.params.id, 0), uid]); return { ok: true }; }));
  app.post('/api/lm/ai-columns/:id/apply', requireAuth, w(async (req, uid) => applyRule(pool, uid, await getColumn(pool, uid, req.params.id))));
  app.get('/api/lm/ai-columns/:id/pending', requireAuth, w((req, uid) => pendingCells(pool, uid, req.params.id, req.query.limite)));
  app.post('/api/lm/ai-columns/:id/values', requireAuth, w((req, uid) => setValues(pool, uid, req.params.id, (req.body || {}).valores)));

  // Buscar emails (con confianza mínima)
  app.post('/api/lm/contacts/find-emails', requireAuth, w((req, uid) => findEmails(pool, uid, req.body || {})));
  app.get('/api/lm/contacts/find-emails/status', requireAuth, w((req, uid) => emailStatus(pool, uid, req.query)));
}

module.exports = { mount, init, CATS, SIGNALS, SIG, COLS, COL, REGLAS, PLANTILLAS_IA, listAgents, getAgent, saveAgent, targets, report, events, createColumn, listColumns, pendingCells, setValues, applyRule, findEmails, emailStatus, _t: { cleanFirst, cleanLast, cleanCompany, cleanTitle, seniority, depto, dominioDe, tamanoBucket, render } };

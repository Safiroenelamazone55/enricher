'use strict';
// Catálogo de columnas de IA (sueltas) y flujos de columnas de Outreach. Los prompts son propios de Nova.
//  · modo 'regla': Nova la calcula sola al instante (sin IA). modo 'ia': la completa Claude por MCP (web = debe buscar en internet).
//  · Variables disponibles en los prompts: {nombre} {nombre_pila} {apellido} {cargo} {empresa} {dominio} {website} {industria} {descripcion} {tamano} {pais} {ciudad} {linkedin} {perfil}
//    y {parametros} del flujo; también {clave} de otra columna del mismo flujo (dependencia: la celda espera a que esa columna tenga valor).
const SIN = 'Si no hay un dato fiable, responde exactamente «Sin datos». No inventes ni supongas.';
const col = (id, tab, n, d, ent, tipo, modo, x) => Object.assign({ id, tab, n, d, ent, tipo, modo, web: false, vars: [], ej: [], deps: [] }, x || {});

const SINGLES = [
  // ── Limpiar ──
  col('clean_company_name', 'limpiar', 'Limpiar el nombre de la empresa', 'Quita Inc, LLC, S.L., eslóganes y símbolos del nombre de la empresa.', 'empresa', 'texto', 'regla', { regla: 'clean_company_name', vars: ['empresa'], ej: [['Acme Inc.', 'Acme'], ['Ewala | Cybersecurity', 'Ewala'], ['Booka, S.L.', 'Booka']] }),
  col('clean_first_name', 'limpiar', 'Limpiar el nombre', 'Corrige mayúsculas y quita títulos, credenciales, emojis y apodos del nombre.', 'contacto', 'texto', 'regla', { regla: 'clean_first_name', vars: ['nombre_pila'], ej: [['HARRY HUDSON', 'Harry'], ['Dr. Ana (Anita) ✨', 'Ana'], ['MARÍA JOSÉ', 'María José']] }),
  col('clean_last_name', 'limpiar', 'Limpiar el apellido', 'Corrige mayúsculas y quita credenciales (MD, MBA…) del apellido.', 'contacto', 'texto', 'regla', { regla: 'clean_last_name', vars: ['apellido'], ej: [['PUIGGRÒS, MD', 'Puiggròs'], ['de la Fuente MBA', 'De la Fuente']] }),
  col('clean_job_title', 'limpiar', 'Limpiar el título del puesto', 'Ordena el cargo: sin emojis ni MAYÚSCULAS sostenidas, conservando CEO, CTO, VP…', 'contacto', 'texto', 'regla', { regla: 'clean_job_title', vars: ['cargo'], ej: [['CEO & FOUNDER', 'CEO & Founder'], ['HEAD OF SALES 🚀', 'Head Of Sales']] }),

  // ── Redactar textos publicitarios ──
  col('icebreaker_company', 'redaccion', 'Rompehielos a partir de la descripción de la empresa', 'Una apertura personalizada con lo que hace la empresa.', 'contacto', 'texto', 'ia', {
    vars: ['nombre_pila', 'cargo', 'empresa', 'descripcion'],
    prompt: 'Eres un SDR con experiencia en emails en frío. Escribe UNA frase de apertura (máx. 25 palabras) para {nombre_pila}, {cargo} en {empresa}, apoyada en algo concreto de lo que hace la empresa. Contexto de la empresa: {descripcion}. Reglas: tono natural y cercano, sin halagos vacíos ni exclamaciones, sin mencionar que viste su web, en el idioma del prospecto (por defecto español). Si la descripción está vacía, responde «Sin datos».',
    ej: [['Valerdat · plataforma de datos para retail', 'Vi que en Valerdat ayudáis al retail a decidir con datos de venta; es justo donde más tiempo pierden los equipos.']] }),
  col('icebreaker_news', 'redaccion', 'Rompehielos desde noticias', 'Una apertura basada en la noticia más reciente de la empresa.', 'contacto', 'texto', 'ia', {
    vars: ['nombre_pila', 'empresa', 'latest_news'], deps: ['latest_news'],
    prompt: 'Escribe UNA frase de apertura (máx. 28 palabras) para {nombre_pila} de {empresa} basada SOLO en esta noticia: {latest_news}. Reglas: menciona la noticia de forma natural, sin adular, sin exclamaciones, sin inventar detalles que no estén en la noticia. Si la noticia es «Sin datos» o está vacía, responde «Sin datos».',
    ej: [['Noticia: ronda semilla de 1 M', 'Enhorabuena por la ronda de 1 M: suele ser el momento en que toca ordenar la captación de clientes.']] }),
  col('subject_line', 'redaccion', 'Asunto personalizado', 'Un asunto corto (3–6 palabras) para cada persona.', 'contacto', 'texto', 'ia', {
    vars: ['nombre_pila', 'cargo', 'empresa'],
    prompt: 'Escribe un asunto de email en frío de 3 a 6 palabras, en minúsculas, sin signos de exclamación ni mayúsculas llamativas, para {nombre_pila}, {cargo} en {empresa}. Responde solo con el asunto.',
    ej: [['Ana · COO · Acme', 'idea para el equipo de operaciones']] }),

  // ── CRM ──
  col('company_context', 'crm', 'Contexto de la empresa', 'Un briefing breve de la cuenta para quien prepara la prospección.', 'empresa', 'texto', 'ia', {
    web: true, vars: ['empresa', 'website', 'descripcion'],
    prompt: 'Prepara un briefing de máx. 90 palabras de {empresa} ({website}) para un comercial que va a contactar a varias personas de la cuenta. Incluye: qué hace y a quién vende, tamaño aproximado, modelo de negocio y 2 ángulos de conversación. Usa la web de la empresa y fuentes públicas recientes. ' + SIN,
    ej: [['Acme · acme.com', 'Software de facturación para pymes (≈40 personas). Ángulos: automatizar cobros; expansión a LatAm.']] }),
  col('contact_context', 'crm', 'Contexto del contacto', 'Quién es la persona, qué le importa en su rol y cómo abordarla.', 'contacto', 'texto', 'ia', {
    web: true, vars: ['nombre', 'cargo', 'empresa', 'linkedin'],
    prompt: 'Resume en máx. 70 palabras quién es {nombre}, {cargo} en {empresa} (LinkedIn: {linkedin}): trayectoria relevante, qué prioridades suele tener alguien en ese rol y un tema con el que abrir la conversación. Usa solo información pública que puedas comprobar. ' + SIN,
    ej: [['Ana Ruiz · COO · Acme', 'COO desde 2023, antes en logística. Suele priorizar costes y plazos; abrir con eficiencia operativa.']] }),
  col('seniority_from_title', 'crm', 'Seniority desde el cargo', 'Clasifica el cargo en C-level / Fundador, VP, Director, Manager u Otro.', 'contacto', 'texto', 'regla', { regla: 'seniority_from_title', vars: ['cargo'], ej: [['Co-Founder & CEO', 'C-level / Fundador'], ['Head of Sales', 'Director']] }),
  col('department_from_title', 'crm', 'Departamento desde el cargo', 'Asigna Ventas, Marketing, Ingeniería, Producto, RR. HH., Finanzas, Operaciones o Dirección.', 'contacto', 'texto', 'regla', { regla: 'department_from_title', vars: ['cargo'], ej: [['Head of Growth', 'Marketing'], ['CTO', 'Ingeniería']] }),
  col('domain_from_website', 'crm', 'Dominio desde la web', 'Saca el dominio limpio de la web de la empresa.', 'empresa', 'texto', 'regla', { regla: 'domain_from_website', vars: ['website'], ej: [['https://www.Acme.com/es', 'acme.com']] }),

  // ── Extraer ──
  col('extract_city', 'extraer', 'Extraer la ciudad de la dirección', 'Saca la ciudad de la dirección completa de la empresa.', 'empresa', 'texto', 'regla', { regla: 'extract_city', vars: ['direccion'], ej: [['Calle Mayor 5, 28013 Madrid, España', 'Madrid']] }),
  col('extract_name', 'extraer', 'Extraer el nombre del email', 'Saca el nombre de pila de un email tipo ana.ruiz@empresa.com.', 'contacto', 'texto', 'regla', { regla: 'extract_name', vars: ['email'], ej: [['ana.ruiz@acme.com', 'Ana'], ['jperez@acme.com', '']] }),
  col('tech_stack', 'extraer', 'Tecnologías que usa', 'Extrae las herramientas y tecnologías que usa la empresa.', 'empresa', 'texto', 'ia', {
    web: true, vars: ['empresa', 'website'],
    prompt: 'Indica las 3 a 6 tecnologías o herramientas principales que usa {empresa} ({website}) (CRM, e-commerce, nube, analítica…). Solo las que puedas comprobar en su web, ofertas de empleo o fuentes públicas. Responde como lista separada por comas. ' + SIN }),
  col('extract_value_prop', 'extraer', 'Propuesta de valor', 'Extrae la propuesta de valor de la web de la empresa.', 'empresa', 'texto', 'ia', {
    web: true, vars: ['empresa', 'website'],
    prompt: 'Extrae en una sola frase (máx. 25 palabras) la propuesta de valor principal que {empresa} comunica en su web ({website}). Usa sus propias palabras cuando sea posible. ' + SIN }),

  // ── Investigación ──
  col('latest_news', 'investigar', 'Encontrar las últimas noticias de la empresa', 'Busca las noticias más recientes sobre la empresa del prospecto.', 'empresa', 'texto', 'ia', {
    web: true, vars: ['empresa', 'descripcion'],
    prompt: 'Busca en la web noticias recientes sobre {empresa} ({website}). Contexto: {descripcion}. Considera solo los últimos 4 meses (si no hay, hasta 8). Responde con un máximo de 2 noticias, cada una en una línea con formato «Titular — dato clave (fecha)». ' + SIN,
    ej: [['Acme', 'Acme cierra ronda de 2 M € liderada por X (oct 2026).']] }),
  col('find_customers', 'investigar', 'Encontrar clientes de una empresa', 'Clientes públicos conocidos de la empresa.', 'empresa', 'texto', 'ia', {
    web: true, vars: ['empresa', 'website'],
    prompt: 'Busca los clientes públicos de {empresa} ({website}): logos en su web, casos de éxito o notas de prensa. Responde con hasta 5 nombres de empresas separados por comas, solo los que aparezcan citados como clientes. ' + SIN }),
  col('prospect_challenges', 'investigar', 'Encontrar los desafíos actuales del prospecto', 'Retos probables de la persona según su rol, empresa y momento.', 'contacto', 'texto', 'ia', {
    web: true, vars: ['nombre', 'cargo', 'empresa', 'industria'],
    prompt: 'Para {nombre}, {cargo} en {empresa} (industria: {industria}), identifica hasta 3 desafíos actuales realistas de su rol y de su empresa, apoyándote en noticias, ofertas de empleo o su actividad pública reciente. Una línea por desafío, sin generalidades. ' + SIN }),
  col('recent_funding', 'investigar', '¿Recibió financiación este mes?', 'Detecta si la empresa recibió financiación recientemente.', 'empresa', 'si_no', 'ia', {
    web: true, vars: ['empresa', 'website'],
    prompt: '¿{empresa} ({website}) anunció una ronda de financiación en los últimos 30 días? Responde «Sí» o «No». Si es «Sí», añade en la nota el monto, los inversores y la fuente.' }),
  col('hiring_roles', 'investigar', 'Roles que está contratando', 'Resume los puestos abiertos de la empresa.', 'empresa', 'texto', 'ia', {
    web: true, vars: ['empresa', 'website'],
    prompt: 'Resume en una línea qué roles está contratando ahora {empresa} ({website}) según su página de empleo y LinkedIn (equipos y número aproximado de vacantes). Si no hay ofertas, responde «Sin ofertas».' }),
  col('company_summary', 'investigar', 'Resumen de la empresa', 'Qué hace la empresa, en una frase.', 'empresa', 'texto', 'ia', {
    web: true, vars: ['empresa', 'website'],
    prompt: 'Describe en una frase (máx. 25 palabras) qué hace {empresa} ({website}) y a quién le vende. ' + SIN }),

  // ── Segmento ──
  col('is_saas', 'segmentar', '¿Es una empresa SaaS?', 'Clasifica si la empresa vende software por suscripción.', 'empresa', 'si_no', 'ia', {
    vars: ['empresa', 'descripcion', 'website'],
    prompt: '¿{empresa} es una empresa SaaS, es decir, su ingreso principal es software accesible por internet con suscripción o licencia recurrente? Descripción: {descripcion}. Web: {website}. Responde «Sí» o «No»; si no hay información suficiente, «No» y anótalo.' }),
  col('is_agency', 'segmentar', '¿Es una agencia?', 'Identifica si la empresa es una agencia de servicios.', 'empresa', 'si_no', 'ia', {
    vars: ['empresa', 'descripcion', 'website'],
    prompt: '¿{empresa} es una agencia? Una agencia vende servicios ejecutados para otros negocios (marketing, desarrollo a medida, consultoría, reclutamiento…) y no un producto propio. Descripción: {descripcion}. Web: {website}. Responde «Sí» o «No»; en la nota, el motivo en pocas palabras.' }),
  col('gender', 'segmentar', '¿Hombre o mujer?', 'Solo para el saludo (Sr./Sra.) en idiomas que lo piden.', 'contacto', 'texto', 'ia', {
    vars: ['nombre_pila', 'pais'],
    prompt: 'Según el nombre de pila «{nombre_pila}» (país: {pais}), indica el género habitual para un saludo formal. Responde exactamente «Hombre», «Mujer» o «Desconocido» si el nombre es ambiguo o no lo reconoces. Úsalo solo para el saludo.',
    ej: [['Ana', 'Mujer'], ['Carlos', 'Hombre'], ['Alex', 'Desconocido']] }),
  col('company_size_bucket', 'segmentar', 'Tramo de tamaño', 'Agrupa el tamaño: Micro, Pequeña, Mediana, Grande o Enterprise.', 'empresa', 'texto', 'regla', { regla: 'company_size_bucket', vars: ['tamano'], ej: [['11-50', 'Pequeña (11-50)'], ['51-200 empleados', 'Mediana (51-200)']] }),
  col('icp_fit', 'segmentar', 'Encaje con mi ICP', 'Puntúa de 1 a 5 qué tan bien encaja la empresa con tu cliente ideal.', 'empresa', 'numero', 'ia', {
    web: true, vars: ['empresa', 'website', 'industria'], params: [{ k: 'icp', l: 'Tu cliente ideal (ICP)', ph: 'Software B2B de 10-200 personas en España' }],
    prompt: 'Puntúa de 1 a 5 cuánto encaja {empresa} ({website}, industria {industria}) con este cliente ideal: «{icp}». Responde primero el número y, en la nota, la razón en máx. 12 palabras.' }),
];

// ── Flujos: varias columnas encadenadas (las siguientes usan {clave} de las anteriores) ──
const f = (id, n, d, entrada, params, columnas) => ({ id, n, d, entrada, params, columnas, web: columnas.some(c => c.web) });
const c = (id, n, ent, tipo, modo, x) => Object.assign({ id, n, ent, tipo, modo, web: false, deps: [] }, x || {});
const FLUJOS = [
  f('startup_qualifier', 'Calificador de startups', 'Califica y puntúa a los prospectos según el modelo de negocio, la trayectoria de crecimiento y la antigüedad del decisor, con una recomendación para el siguiente paso.', ['empresa', 'website', 'cargo'], [], [
    c('bizModel', 'Modelo de negocio', 'empresa', 'texto', 'ia', { web: true, prompt: 'Describe en una frase el modelo de negocio de {empresa} ({website}): qué vende, a quién y cómo cobra (suscripción, comisión, servicios…). ' + SIN }),
    c('isAgency', '¿Es una agencia?', 'empresa', 'si_no', 'ia', { deps: ['bizModel'], prompt: 'A partir de este modelo de negocio: «{bizModel}», ¿{empresa} es una agencia o consultora de servicios (no un producto propio)? Responde «Sí» o «No».' }),
    c('growthTrend', 'Tendencia de crecimiento', 'empresa', 'texto', 'ia', { web: true, prompt: 'Evalúa la trayectoria reciente de {empresa} ({website}): financiación, contrataciones, lanzamientos, clientes nuevos o señales de contracción en los últimos 12 meses. Responde «Creciendo», «Estable» o «En contracción» y en la nota las pruebas. ' + SIN }),
    c('leadScore', 'Puntuación del lead', 'contacto', 'numero', 'ia', { deps: ['bizModel', 'isAgency', 'growthTrend'], prompt: 'Puntúa de 0 a 100 este lead: {nombre}, {cargo} en {empresa}. Modelo de negocio: {bizModel}. ¿Agencia?: {isAgency}. Tendencia: {growthTrend}. Da más puntaje a startups de producto en crecimiento donde la persona decide (fundador, C-level, director). Responde solo el número; en la nota, el motivo en una frase.' }),
    c('scoreReason', 'Motivo de la puntuación', 'contacto', 'texto', 'ia', { deps: ['leadScore'], prompt: 'En máx. 25 palabras, explica por qué {nombre} ({cargo}, {empresa}) tiene una puntuación de {leadScore}/100, citando el dato más importante (modelo, crecimiento o cargo).' }),
    c('nextAction', 'Siguiente acción', 'contacto', 'texto', 'ia', { deps: ['leadScore', 'scoreReason'], prompt: 'Con una puntuación de {leadScore}/100 y este motivo: «{scoreReason}», recomienda UNA siguiente acción para {nombre}: «Prioridad alta: contactar ya», «Nutrir con contenido» o «Descartar», y añade una frase con el ángulo de mensaje.' }),
  ]),
  f('competitor_displacement', 'Eliminación de competidores', 'Estrategia de desplazamiento: identifica el proveedor actual, encuentra sus debilidades y crea un email de posicionamiento retador.', ['empresa', 'nombre_pila'], [{ k: 'usp', l: 'Tu propuesta de valor (USP)', ph: 'Automatizamos la conciliación bancaria en 1 día' }], [
    c('competitorTool', 'Herramienta actual', 'empresa', 'texto', 'ia', { web: true, prompt: 'Averigua qué herramienta o proveedor usa hoy {empresa} ({website}) para lo que nosotros resolvemos: «{usp}». Busca en su web, ofertas de empleo, integraciones y reseñas. Responde solo con el nombre; ' + SIN }),
    c('competitorWeakness', 'Debilidad del competidor', 'empresa', 'texto', 'ia', { web: true, deps: ['competitorTool'], prompt: 'Para {competitorTool}, resume las 2 críticas más repetidas en reseñas públicas (G2, Capterra, foros) relevantes para {empresa}. Una línea cada una, sin exagerar. ' + SIN }),
    c('doubtQuestion', 'Pregunta que genera duda', 'contacto', 'texto', 'ia', { deps: ['competitorTool', 'competitorWeakness'], prompt: 'Escribe UNA pregunta corta (máx. 22 palabras) para {nombre_pila} que haga dudar con respeto de seguir con {competitorTool}, apoyada en: {competitorWeakness}. Sin atacar a nadie ni inventar datos.' }),
    c('uspStatement', 'Frase de posicionamiento', 'contacto', 'texto', 'ia', { deps: ['competitorTool'], prompt: 'Reescribe esta propuesta de valor: «{usp}» en UNA frase (máx. 25 palabras) pensada para quien hoy usa {competitorTool}, centrada en el resultado y no en las funciones.' }),
    c('challengeEmail', 'Email retador', 'contacto', 'texto', 'ia', { deps: ['doubtQuestion', 'uspStatement'], prompt: 'Escribe un email en frío de máx. 90 palabras para {nombre_pila} de {empresa}. Estructura: saludo breve, esta pregunta: «{doubtQuestion}», esta propuesta: «{uspStatement}» y una invitación a una charla de 15 minutos. Tono directo y respetuoso, sin exclamaciones, sin mencionar datos que no tengas. Responde solo con el cuerpo del email.' }),
  ]),
  f('data_hygiene', 'Higiene de datos', 'Limpia y normaliza nombres, empresas, cargos y dominios para que el CRM tenga una calidad coherente.', ['nombre_pila', 'empresa', 'cargo', 'website'], [], [
    c('cleanFirstName', 'Nombre limpio', 'contacto', 'texto', 'regla', { regla: 'clean_first_name' }),
    c('cleanCompanyName', 'Empresa limpia', 'empresa', 'texto', 'regla', { regla: 'clean_company_name' }),
    c('cleanJobTitle', 'Cargo limpio', 'contacto', 'texto', 'regla', { regla: 'clean_job_title' }),
    c('gender', 'Género (para el saludo)', 'contacto', 'texto', 'ia', { prompt: 'Según el nombre de pila «{nombre_pila}» (país: {pais}), responde exactamente «Hombre», «Mujer» o «Desconocido» si es ambiguo. Solo para el saludo.' }),
    c('rootDomain', 'Dominio raíz', 'empresa', 'texto', 'regla', { regla: 'domain_from_website' }),
  ]),
  f('advanced_profiler', 'Perfilador avanzado', 'Investigación a fondo de la empresa: resumen de actividad, tecnologías, últimas noticias y competidores.', ['empresa', 'website'], [], [
    c('companySummary', 'Resumen de actividad', 'empresa', 'texto', 'ia', { web: true, prompt: 'Resume en 2 frases qué hace {empresa} ({website}), a quién vende y en qué momento está. ' + SIN }),
    c('techStack', 'Tecnologías', 'empresa', 'texto', 'ia', { web: true, prompt: 'Lista hasta 6 tecnologías o herramientas que usa {empresa} ({website}) que puedas comprobar (web, empleo, integraciones). ' + SIN }),
    c('latestNews', 'Últimas noticias', 'empresa', 'texto', 'ia', { web: true, prompt: 'Máx. 2 noticias de los últimos 6 meses sobre {empresa} ({website}), una por línea: «Titular — dato clave (fecha)». ' + SIN }),
    c('competitorList', 'Competidores', 'empresa', 'texto', 'ia', { web: true, deps: ['companySummary'], prompt: 'Dado que {empresa} hace esto: «{companySummary}», nombra hasta 4 competidores directos reales, separados por comas. ' + SIN }),
  ]),
  f('problem_solver', 'Solucionador de problemas', 'Analiza el perfil del prospecto, identifica sus problemas y genera emails fríos con propuestas de valor relevantes.', ['cargo', 'industria', 'empresa', 'nombre_pila'], [{ k: 'oferta', l: 'Qué vendes (en una frase)', ph: 'Software de facturación para pymes' }], [
    c('personaAnalysis', 'Análisis del perfil', 'contacto', 'texto', 'ia', { prompt: 'Describe en 2 frases el perfil típico de un {cargo} en una empresa de {industria}: responsabilidades, métricas que lo evalúan y cómo decide compras.' }),
    c('painPoints', 'Problemas', 'contacto', 'texto', 'ia', { deps: ['personaAnalysis'], prompt: 'Con este perfil: «{personaAnalysis}», lista 3 problemas concretos que {nombre_pila} podría tener hoy en {empresa}. Una línea cada uno, sin generalidades.' }),
    c('valueBridge', 'Puente de valor', 'contacto', 'texto', 'ia', { deps: ['painPoints'], prompt: 'Conecta el problema más probable de «{painPoints}» con lo que vendemos: «{oferta}». Máx. 30 palabras, con el resultado esperado y sin prometer cifras.' }),
    c('emailSubject', 'Asunto', 'contacto', 'texto', 'ia', { deps: ['valueBridge'], prompt: 'Escribe un asunto de 3 a 6 palabras en minúsculas basado en: «{valueBridge}». Responde solo con el asunto.' }),
    c('emailBody', 'Cuerpo del email', 'contacto', 'texto', 'ia', { deps: ['valueBridge'], prompt: 'Escribe un email en frío de máx. 90 palabras para {nombre_pila} ({cargo}, {empresa}) usando esta idea: «{valueBridge}». Cierra con una pregunta abierta. Tono natural, sin exclamaciones. Responde solo con el cuerpo.' }),
  ]),
  f('hyperpersonalizer', 'Hiperpersonalizador', 'Crea aperturas muy personalizadas a partir de la presencia web y las apariciones públicas de la persona.', ['nombre_pila', 'apellido', 'empresa', 'linkedin'], [], [
    c('webHighlights', 'Presencia pública', 'contacto', 'texto', 'ia', { web: true, prompt: 'Busca apariciones públicas recientes de {nombre} ({cargo} en {empresa}; LinkedIn: {linkedin}): entrevistas, charlas, artículos, podcasts o publicaciones. Resume las 2 más relevantes con fecha. Verifica que sea la misma persona. ' + SIN }),
    c('interestHook', 'Gancho de interés', 'contacto', 'texto', 'ia', { deps: ['webHighlights'], prompt: 'De «{webHighlights}», extrae el tema que más parece interesar a {nombre_pila} en una frase corta. Si es «Sin datos», responde «Sin datos».' }),
    c('introCasual', 'Intro informal', 'contacto', 'texto', 'ia', { deps: ['interestHook'], prompt: 'Escribe una frase de apertura informal (máx. 25 palabras) para {nombre_pila} basada en: {interestHook}. Si es «Sin datos», responde «Sin datos».' }),
    c('introFormal', 'Intro formal', 'contacto', 'texto', 'ia', { deps: ['interestHook'], prompt: 'Escribe una frase de apertura formal (máx. 25 palabras) para {nombre_pila} basada en: {interestHook}. Si es «Sin datos», responde «Sin datos».' }),
  ]),
  f('content_followup', 'Seguimiento de contenido', 'Haz seguimiento tras tu contenido (webinars, eventos) con iniciadores de conversación y notas de conexión en LinkedIn.', ['nombre_pila', 'cargo', 'empresa'], [{ k: 'evento', l: 'Contenido o evento', ph: 'Webinar sobre automatización de ventas' }], [
    c('senioritySummary', 'Resumen de seniority', 'contacto', 'texto', 'ia', { prompt: 'En una frase, qué nivel de decisión tiene un {cargo} en {empresa} y qué le suele importar.' }),
    c('topicRelevance', 'Relevancia del tema', 'contacto', 'texto', 'ia', { deps: ['senioritySummary'], prompt: 'Para alguien así: «{senioritySummary}», explica en una frase por qué le puede interesar «{evento}».' }),
    c('engageQuestion', 'Pregunta para conversar', 'contacto', 'texto', 'ia', { deps: ['topicRelevance'], prompt: 'Escribe UNA pregunta abierta (máx. 22 palabras) para {nombre_pila} sobre «{evento}», apoyada en: {topicRelevance}.' }),
    c('linkedinInvite', 'Nota de conexión', 'contacto', 'texto', 'ia', { deps: ['engageQuestion'], prompt: 'Escribe una nota de conexión de LinkedIn (máx. 280 caracteres) para {nombre_pila} que mencione «{evento}» y use esta pregunta: «{engageQuestion}». Sin venta directa ni exclamaciones.' }),
  ]),
  f('headhunter', 'Cazatalentos', 'Extrae las habilidades del candidato, evalúa su seniority, encuentra ganchos humanos y redacta mensajes de reclutamiento.', ['perfil'], [{ k: 'vacante', l: 'La vacante (rol y empresa)', ph: 'Senior Backend Engineer en Acme' }], [
    c('extractedSkills', 'Habilidades', 'contacto', 'texto', 'ia', { prompt: 'Del siguiente texto de perfil: «{perfil}», extrae hasta 8 habilidades técnicas y de gestión, separadas por comas. Solo las que aparezcan. ' + SIN }),
    c('seniorityLevel', 'Nivel de seniority', 'contacto', 'texto', 'ia', { deps: ['extractedSkills'], prompt: 'Con el perfil «{perfil}» y estas habilidades: {extractedSkills}, clasifica el nivel: «Junior», «Semi-senior», «Senior» o «Lead/Principal». Responde solo el nivel.' }),
    c('humanHook', 'Gancho humano', 'contacto', 'texto', 'ia', { deps: ['extractedSkills'], prompt: 'Del perfil «{perfil}», encuentra un detalle humano o cultural (proyecto, causa, afición, comunidad) para abrir la conversación. Una frase. ' + SIN }),
    c('recruitMsg', 'Mensaje de reclutamiento', 'contacto', 'texto', 'ia', { deps: ['seniorityLevel', 'humanHook'], prompt: 'Escribe un mensaje de reclutamiento de máx. 90 palabras para {nombre_pila} ({seniorityLevel}) sobre esta vacante: «{vacante}». Abre con: «{humanHook}». Tono cercano, sin presión, sin prometer salario.' }),
  ]),
  f('local_agency', 'Propuesta de agencia / local', 'Prospección a negocios locales con auditoría de su sitio web, análisis de reseñas de Google y propuesta de valor primero.', ['empresa', 'ciudad', 'website', 'nombre_pila'], [{ k: 'servicio', l: 'Tu servicio', ph: 'Rediseño web y SEO local' }], [
    c('googleRating', 'Reseñas de Google', 'empresa', 'texto', 'ia', { web: true, prompt: 'Busca la ficha de Google Maps de {empresa} en {ciudad}. Responde «nota media (n.º de reseñas)» y, en la nota, el reproche más repetido. ' + SIN }),
    c('webFlaw', 'Fallo de su web', 'empresa', 'texto', 'ia', { web: true, prompt: 'Revisa la web de {empresa} ({website}) y señala UN fallo concreto y comprobable (sin versión móvil, sin llamada a la acción, lenta, sin reservas online…). ' + SIN }),
    c('problemHook', 'Gancho del problema', 'empresa', 'texto', 'ia', { deps: ['googleRating', 'webFlaw'], prompt: 'Combina «{googleRating}» y «{webFlaw}» en UNA frase amable (máx. 25 palabras) que muestre que conoces su negocio sin criticar.' }),
    c('freeTip', 'Consejo gratuito', 'empresa', 'texto', 'ia', { deps: ['webFlaw'], prompt: 'Da UN consejo gratuito, concreto y aplicable en menos de una hora, para corregir: {webFlaw}. Máx. 30 palabras.' }),
    c('fullEmail', 'Email completo', 'contacto', 'texto', 'ia', { deps: ['problemHook', 'freeTip'], prompt: 'Escribe un email de máx. 100 palabras para {nombre_pila} de {empresa} ({ciudad}): empieza con «{problemHook}», ofrece este consejo gratis: «{freeTip}» y cierra proponiendo ayudar con {servicio}. Tono humano, sin exclamaciones.' }),
  ]),
  f('translator', 'Traductor', 'Localiza el outreach para prospectos internacionales: idioma, formato del nombre y mensaje adaptado culturalmente.', ['ciudad', 'pais', 'nombre_pila'], [{ k: 'mensaje', l: 'Tu mensaje base (una frase)', ph: 'Ayudamos a equipos de ventas a duplicar sus reuniones' }], [
    c('langCode', 'Idioma', 'contacto', 'texto', 'ia', { prompt: 'Según el país «{pais}» y la ciudad «{ciudad}», responde solo el código de idioma de ISO 639-1 más probable para escribirle (es, en, fr, de, pt, it…). Si hay varios idiomas oficiales, elige el predominante en esa ciudad.' }),
    c('localName', 'Nombre local', 'contacto', 'texto', 'ia', { deps: ['langCode'], prompt: 'Escribe el nombre «{nombre_pila}» como se usa en el idioma {langCode} (p. ej. Michael→Miguel solo si es habitual). Si no hay equivalente habitual, repite el nombre. Responde solo el nombre.' }),
    c('valueTrans', 'Propuesta traducida', 'contacto', 'texto', 'ia', { deps: ['langCode'], prompt: 'Traduce al idioma {langCode} este mensaje: «{mensaje}», adaptándolo culturalmente (no literal). Máx. 30 palabras.' }),
    c('emailLocal', 'Email localizado', 'contacto', 'texto', 'ia', { deps: ['langCode', 'localName', 'valueTrans'], prompt: 'Escribe en el idioma {langCode} un email de máx. 80 palabras para {localName} con esta propuesta: «{valueTrans}». Usa el nivel de formalidad habitual en ese país y termina con una pregunta abierta. Responde solo con el cuerpo.' }),
  ]),
];

module.exports = { SINGLES, FLUJOS };

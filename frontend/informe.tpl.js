// Visor público de un informe compartido de Nova (estilo lemlist: /report/rpd_…). Se abre desde el enlace «Compartir» o desde el portal del cliente.
// PLANTILLA: el script _tools_build/build_informe.py inserta aquí los widgets REALES de Informes (copiados de app.js) y genera informe.js.
(function () {
  'use strict';
  const API = /^(localhost|127\.)/.test(location.hostname) ? 'http://localhost:3000/api' : 'https://api.novacentrax.com/api';
  const TOKEN = (location.pathname.split('/').filter(Boolean).pop() || '').replace(/[^A-Za-z0-9_-]/g, '');
  const PORTAL = ((new URLSearchParams(location.search)).get('portal') || '').replace(/[^a-z0-9-]/gi, '').slice(0, 60);
  const $ = id => document.getElementById(id);

  // ── Sustitutos de lo que los widgets esperan encontrar en la app de Nova ──
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const _llI = (d, w) => `<svg width="${w || 15}" height="${w || 15}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const _cmIni = s => (String(s || '?').replace(/@.*/, '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('') || '?').toUpperCase();
  const _TOUCH = { email: ['Email'], linkedin: ['LinkedIn'], call: ['Llamada'], task: ['Tarea'], whatsapp: ['WhatsApp'] };
  const _ACCIONES = {
    email: [['inicial', 'Email inicial'], ['seguimiento', 'Email de seguimiento'], ['valor', 'Email con caso de éxito'], ['cierre', 'Email de cierre']],
    linkedin: [['invite_nota', 'Invitación con nota'], ['invite', 'Invitación sin nota'], ['mensaje', 'Mensaje directo'], ['inmail', 'InMail'], ['follow', 'Seguir el perfil'], ['comentario', 'Comentar una publicación'], ['like', 'Reaccionar a una publicación'], ['visita', 'Visitar el perfil']],
    whatsapp: [['mensaje', 'Mensaje'], ['llamada', 'Llamada por WhatsApp']],
    call: [['llamada', 'Llamada'], ['voicemail', 'Llamada + voicemail']],
  };
  function _accionLabel(canal, a) { const x = (_ACCIONES[canal] || []).find(y => y[0] === a); return x ? x[1] : ''; }
  const _clients = [], _gcli = 0;
  const _inf = { tab: 'overview', data: null, ext: {}, extBusy: {}, met: 'resp', gran: 'D', canal: '', wd: false, tmet: 'intentado', capSel: 'linkedin', tcanal: '', chSort: 'intentados', above: {}, editing: false, cli: 0 };
  let META = null;
  const _infRange = () => {
    const r = (_inf.ext.overview || _inf.ext.campaigns || _inf.ext.activity || _inf.ext.team || _inf.ext.calls || {}).range;
    return r ? [r.from, r.to] : [META.rango.from, META.rango.to];
  };

  // ── Idioma (ES / EN) ──
  // Los widgets se generan en español (copiados de Informes): aquí se traducen en pantalla frase por frase. Fechas y números usan el idioma elegido.
  // Prioridad: ?lang=en|es en el enlace → lo último que eligió quien mira → idioma del navegador.
  const _qLang = new URLSearchParams(location.search).get('lang');
  let LANG = (_qLang === 'en' || _qLang === 'es') ? _qLang : (() => { try { const s = localStorage.getItem('ip_lang'); if (s === 'en' || s === 'es') return s; } catch (_) {} return /^en/i.test(navigator.language || '') ? 'en' : 'es'; })();
  const LOCALE = () => LANG === 'en' ? 'en-US' : 'es-PE';
  const EN = {
    // pestañas y títulos de widgets
    'Campañas': 'Campaigns', 'Actividad': 'Activity', 'Equipo': 'Team', 'Llamadas': 'Calls',
    'Resumen del funnel de prospectos': 'Prospect funnel summary', 'Clasificación de la campaña': 'Campaign ranking', 'Embudo de prospectos a lo largo del tiempo': 'Prospect funnel over time',
    'Tareas': 'Tasks', 'Rendimiento del canal': 'Channel performance', 'Problemas de prospectos': 'Prospect issues', 'Rendimiento de las campañas': 'Campaign performance',
    'Desglose semanal por cohortes': 'Weekly cohort breakdown', 'Rendimiento de pasos entre campañas': 'Step performance across campaigns', 'KPI de outreach': 'Outreach KPIs',
    'Volumen de actividad': 'Activity volume', 'Actividad diaria por canal': 'Daily activity by channel', 'Abandono de prospectos a lo largo del tiempo': 'Prospect churn over time',
    'Capacidad de envío': 'Sending capacity', 'Actividad de email': 'Email activity', 'Actividad de LinkedIn': 'LinkedIn activity', 'Actividad de WhatsApp': 'WhatsApp activity',
    'Actividad de SMS': 'SMS activity', 'Actividad de llamadas': 'Call activity', 'Clasificación del equipo del funnel': 'Funnel team ranking',
    'Rendimiento de la tarea por representante': 'Task performance by representative', 'Rendimiento de llamadas por representante': 'Call performance by representative',
    'Capacidad de envío por comercial': 'Sending capacity by sales rep', 'Tendencias de representantes a lo largo del tiempo': 'Representative trends over time',
    'Desglose de la actividad por representante x canal': 'Activity breakdown by representative × channel', 'Llamadas por día': 'Calls per day', 'Últimas llamadas': 'Latest calls',
    // embudo y clasificación
    'Enrolados': 'Enrolled', 'Contactados': 'Contacted', 'Contactado': 'Contacted', 'Respondieron': 'Replied', 'Respondió': 'Replied', 'Respondido': 'Replied', 'Respondidos': 'Replied',
    'Reunión': 'Meeting', 'Interesado': 'Interested', 'Interesados': 'Interested', 'Interesado %': 'Interested %', 'Porcentaje de respuesta %': 'Response rate %', 'Porcentaje de bounce %': 'Bounce rate %',
    'Mejor rendimiento': 'Top performers', 'Requiere atención': 'Needs attention',
    'Las campañas a las que deberías prestar atención aparecen aquí': 'Campaigns that need your attention will show up here', 'Tus campañas principales aparecerán aquí': 'Your top campaigns will show up here',
    'Diario': 'Daily', 'Semanal': 'Weekly', 'Mensual': 'Monthly',
    // tareas
    'Tareas abiertas': 'Open tasks', 'ahora mismo': 'right now', 'Vencido': 'Overdue', 'Creado': 'Created', 'Hecho': 'Done', 'Ignorado': 'Ignored', 'Creadas': 'Created', 'Hechas': 'Done',
    'Tiempo medio de gestión': 'Average handling time', 'no disponible': 'not available', 'Excedente creado por día': 'Surplus created per day',
    // canales
    'Canal': 'Channel', 'Intentado': 'Attempted', 'Intentado ▾': 'Attempted ▾', 'Intentados': 'Attempted', 'Entregado': 'Delivered', 'Comprometido': 'Engaged', 'Rebotado': 'Bounced', 'Rebotes': 'Bounces',
    'Mensaje de LinkedIn': 'LinkedIn message', 'Invitación de LinkedIn': 'LinkedIn invitation', 'Nota de voz de LinkedIn': 'LinkedIn voice note', 'Visita de LinkedIn': 'LinkedIn visit',
    'No disponible en Nova': 'Not available in Nova', 'Próximamente': 'Coming soon', 'Nova todavía no envía SMS.': 'Nova does not send SMS yet.',
    'No entregado (Bounce)': 'Not delivered (Bounce)', 'No le interesa': 'Not interested', 'Dado de baja': 'Unsubscribed',
    // campañas, cohortes y pasos
    'Cliente': 'Client', 'Campaña': 'Campaign', '% resp.': '% resp.', '% respuesta': '% response', 'Todos los canales': 'All channels', 'Por encima de la media': 'Above average', 'Por debajo de la media': 'Below average',
    'Semana de entrada': 'Entry week', 'Tasas de conversión por semana de entrada': 'Conversion rates by entry week', 'Tipo de paso': 'Step type', 'Intentos': 'Attempts',
    'Email inicial': 'Initial email', 'Email de seguimiento': 'Follow-up email', 'Email con caso de éxito': 'Email with success story', 'Email de cierre': 'Closing email',
    'Invitación con nota': 'Invitation with note', 'Invitación sin nota': 'Invitation without note', 'Mensaje directo': 'Direct message', 'Seguir el perfil': 'Follow the profile',
    'Comentar una publicación': 'Comment on a post', 'Reaccionar a una publicación': 'React to a post', 'Visitar el perfil': 'Visit the profile', 'Mensaje': 'Message',
    'Llamada por WhatsApp': 'WhatsApp call', 'Llamada': 'Call', 'Llamada + voicemail': 'Call + voicemail', 'Tarea': 'Task',
    // actividad y capacidad
    'Prospectos contactados': 'Contacted prospects', 'Acciones realizadas': 'Actions taken', 'Emails enviados': 'Emails sent', 'Invitaciones de LinkedIn': 'LinkedIn invitations',
    'Mensajes de WhatsApp': 'WhatsApp messages', 'Respuestas': 'Replies', '% de aceptación de invitaciones': 'Invitation acceptance rate', 'Abandonos': 'Churned',
    'Aún no hay actividad en este período': 'No activity yet in this period', 'Media enviada/día': 'Average sent/day', 'Media de llamadas/día': 'Average calls/day',
    'Aún no hay ningún remitente conectado en este canal.': 'No sender is connected on this channel yet.', 'Sin límite configurado.': 'No limit configured.',
    'Sin límite diario: la capacidad es el tiempo del comercial.': 'No daily limit: capacity is the sales rep’s time.', 'Ver límites': 'View limits',
    'Solo días laborables': 'Business days only', 'Todos los envíos': 'All sends',
    // equipo y llamadas
    'Representante': 'Representative', 'Usuario': 'User', 'Abierto': 'Open', 'Promedio del equipo': 'Team average', 'Tareas completadas/día': 'Tasks completed/day', 'Tareas creadas/día': 'Tasks created/day',
    'Realizadas': 'Made', 'Conectadas': 'Connected', '% conexión': '% connected', 'Duración media': 'Average duration', 'Media/día': 'Average/day', 'Límite/día': 'Limit/day', 'Uso': 'Usage',
    'Sin responsable': 'No owner', 'Sin asignar': 'Unassigned', 'Llamadas conectadas + llamadas realizadas': 'Connected calls + calls made',
    'Número de contactos contactados por canal por representante': 'Number of prospects contacted per channel per representative',
    'Llamadas realizadas': 'Calls made', 'Desde Nova': 'From Nova', 'Registradas a mano': 'Logged manually', 'Fecha': 'Date', 'Prospecto': 'Prospect', 'Detalle': 'Details', 'Origen': 'Source',
    'A mano': 'Manual', 'sin conexión': 'not connected',
    'Aún no hay llamadas en este período. Las que hagas desde Llamadas (telefonía) o registres a mano aparecerán aquí.': 'There are no calls in this period yet. Calls you make from Calls (telephony) or log manually will appear here.',
    // general
    'No se han encontrado datos, prueba con otros filtros': 'No data found, try other filters', 'Cargando…': 'Loading…', 'No se pudo cargar este informe.': 'This report could not be loaded.',
    'Hoy': 'Today', 'Esta semana': 'This week', 'Este mes': 'This month', 'Este año': 'This year', 'El mes pasado': 'Last month', 'El año pasado': 'Last year',
    'Todas las campañas': 'All campaigns', 'Todas las etiquetas': 'All tags', 'Mejor hora:': 'Best time:',
    // encabezado, pie y pantallas
    'Sin datos de prospectos': 'No prospect data', 'Iniciar sesión en Nova': 'Sign in to Nova', '← Volver al portal': '← Back to portal', 'Ir al portal': 'Go to the portal',
    'Informe compartido desde Nova': 'Report shared from Nova', 'Cargando informe…': 'Loading report…', 'Período': 'Period', 'Etiqueta': 'Tag', 'Pestañas del informe': 'Report tabs', 'Idioma': 'Language',
    'Este informe es privado': 'This report is private', 'Inicia sesión con una cuenta que tenga acceso para verlo.': 'Sign in with an account that has access to view it.',
    'No tienes acceso a este informe': 'You do not have access to this report', 'Tu cuenta no tiene permiso para ver este informe. Pídele acceso a quien te lo compartió.': 'Your account does not have permission to view this report. Ask the person who shared it for access.',
    'Enlace no válido': 'Invalid link', 'Revisa que el enlace esté completo.': 'Check that the link is complete.', 'Este informe no está disponible': 'This report is not available',
    'El enlace no existe o dejó de estar compartido.': 'The link does not exist or is no longer shared.', 'No se pudo abrir el informe': 'The report could not be opened', 'Inténtalo de nuevo en unos minutos.': 'Please try again in a few minutes.',
    // explicaciones (el ⓘ de cada widget)
    'Actividad del período frente al anterior.': 'Activity this period compared with the previous one.',
    'Cada acción cuenta individualmente.': 'Each action is counted individually.',
    'Cada acción hecha ese día (emails enviados, visitas, invitaciones, mensajes y llamadas), incluidas las automáticas. A diferencia del embudo, aquí un prospecto cuenta cada vez que se le toca.': 'Every action done that day (emails sent, visits, invitations, messages and calls), including automated ones. Unlike the funnel, a prospect counts every time they are touched.',
    'Cada campaña frente a la media. La media es la tasa de respuesta promedio de las campañas con prospectos contactados.': 'Each campaign compared with the average. The average is the mean response rate of campaigns with contacted prospects.',
    'Contactado: prospectos distintos a los que se les envió algo ese día (email, LinkedIn, llamada), aunque ya los hubieras contactado antes. Respondió, Interesado y Reunión: el día que llegaron a esa etapa, una sola vez por prospecto.': 'Contacted: distinct prospects who were sent something that day (email, LinkedIn, call), even if you had contacted them before. Replied, Interested and Meeting: the day they reached that stage, once per prospect.',
    'Cuándo se envía (día de la semana y hora).': 'When messages are sent (day of the week and hour).',
    'Cuándo se hacen las acciones de LinkedIn.': 'When LinkedIn actions are performed.',
    'De las personas a las que invitaste en el período, cuántas aceptaron tu conexión (detectado por la extensión o marcado a mano).': 'Of the people you invited in the period, how many accepted your connection (detected by the extension or marked manually).',
    'Desliza hacia la izquierda para ver días anteriores': 'Swipe left to see earlier days',
    'Intentos que no llegaron o que pidieron no seguir.': 'Attempts that did not arrive or where the person asked to stop.',
    'Las campañas del período ordenadas por la métrica elegida.': 'The period’s campaigns ranked by the chosen metric.',
    'Llamadas hechas desde Nova (telefonía).': 'Calls made from Nova (telephony).',
    'Llamadas hechas desde Nova (telefonía) y las registradas a mano.': 'Calls made from Nova (telephony) and those logged manually.',
    'Marcados como «No interesado» en el período': 'Marked as “Not interested” in the period',
    'Pidieron no recibir más (enlace de baja o «No contactar»)': 'Asked not to receive more (unsubscribe link or “Do not contact”)',
    'Promedio diario enviado frente al límite configurado de los remitentes.': 'Daily average sent compared with the senders’ configured limit.',
    'Promedio diario frente al límite de los remitentes de sus clientes.': 'Daily average compared with the limit of the senders of their clients.',
    'Prospectos agrupados por la semana en que entraron a una secuencia y qué % avanzó.': 'Prospects grouped by the week they entered a sequence and what % progressed.',
    'Prospectos alcanzados por canal. Comprometido = abrió o hizo clic (email) / aceptó la invitación (LinkedIn).': 'Prospects reached per channel. Engaged = opened or clicked (email) / accepted the invitation (LinkedIn).',
    'Prospectos cuyo email rebotó': 'Prospects whose email bounced',
    'Prospectos enrolados que llegaron a cada etapa durante el período.': 'Enrolled prospects who reached each stage during the period.',
    'Prospectos que salieron de la secuencia: pausas de secuencia y marcados como no interesado, no califica o no contactar.': 'Prospects who left the sequence: sequence pauses and those marked as not interested, not qualified or do not contact.',
    'Representantes (responsable de cada cliente) ordenados por tasa de respuesta.': 'Representatives (owner of each client) ranked by response rate.',
    'Tareas manuales y seguimientos. «Ignorado» = pasos omitidos. Nova no guarda la hora de cierre, por eso no hay tiempo medio de gestión.': 'Manual tasks and follow-ups. “Ignored” = skipped steps. Nova does not store the closing time, so there is no average handling time.',
    'Todos los tipos de paso, ordenados por tasa de respuesta.': 'All step types, ranked by response rate.',
    'Acciones': 'Actions',
    'Acciones = envíos hechos (cada email, invitación, mensaje o visita cuenta una vez). Intentado = prospectos distintos alcanzados por el canal. Comprometido = abrió o hizo clic (email) / aceptó la invitación (LinkedIn).': 'Actions = sends made (every email, invitation, message or visit counts once). Attempted = distinct prospects reached on the channel. Engaged = opened or clicked (email) / accepted the invitation (LinkedIn).',
    'Envíos y acciones realizadas: cada email, invitación, mensaje o visita cuenta una vez.': 'Sends and actions performed: every email, invitation, message or visit counts once.',
    'Prospectos distintos alcanzados por este canal (un prospecto puede recibir varios envíos).': 'Distinct prospects reached on this channel (one prospect can receive several sends).',
    'Prospectos contactados por canal y representante (y acciones realizadas)': 'Prospects contacted per channel and representative (and actions performed)',
  };
  const PL = (n, one, many) => n + ' ' + (Number(n) === 1 ? one : many);
  const PATS = [   // frases con números o nombres
    [/^([+-]?[\d.,]+)% frente al período anterior$/, (m, a) => a + '% vs. previous period'],
    [/^-- frente al período anterior$/, () => '-- vs. previous period'],
    [/^(\d+) campañas? · media de respuesta ([\d.,]+)%$/, (m, n, a) => PL(n, 'campaign', 'campaigns') + ' · average response rate ' + a + '%'],
    [/^(\d+) de (\d+) personas invitadas( · antes ([\d.,]+)%)?$/, (m, a, b, c, d) => a + ' of ' + b + ' people invited' + (d ? ' · before ' + d + '%' : '')],
    [/^([\d.,]+)% de intentos$/, (m, a) => a + '% of attempts'],
    [/^(\d+) representantes?$/, (m, n) => PL(n, 'representative', 'representatives')],
    [/^Basado en (\d+) acciones \(mensajes, invitaciones y visitas\)$/, (m, n) => 'Based on ' + n + ' actions (messages, invitations and visits)'],
    [/^Basado en (\d+) llamadas$/, (m, n) => 'Based on ' + n + ' calls'],
    [/^Basado en (\d+) mensajes$/, (m, n) => 'Based on ' + n + ' messages'],
    [/^Tipos de paso clasificados por tasa de respuesta en (\d+) campañas · — = no registrado$/, (m, n) => 'Step types ranked by response rate across ' + n + ' campaigns · — = not recorded'],
    [/^Usando el ([\d.,]+)% del límite diario$/, (m, a) => 'Using ' + a + '% of the daily limit'],
    [/^· (\d+) acciones$/, (m, n) => '· ' + n + ' actions'],
    [/^([\d.,]+)% de las de Nova$/, (m, a) => a + '% of Nova’s calls'],
    [/^Últimos (\d+) días$/, (m, n) => 'Last ' + n + ' days'],
    [/^(\d+) acc\.$/, (m, n) => PL(n, 'action', 'actions')],
    [/^Informe de (.+)$/, (m, n) => 'Report for ' + n],
  ];
  // Títulos emergentes de las barras («11-05: Email 3 · …»): se cambian las palabras conocidas
  const _SUBS = ['Contactado', 'Respondió', 'Interesado', 'Reunión', 'Creadas', 'Hechas', 'Abandonos', 'Mensaje de LinkedIn', 'Invitación de LinkedIn', 'Visita de LinkedIn', 'Nota de voz de LinkedIn'].sort((a, b) => b.length - a.length);
  const _SUBS_RE = new RegExp(_SUBS.join('|'), 'g');
  function tt(s) {
    if (LANG !== 'en' || !s) return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2]; if (!core) return s;
    if (Object.prototype.hasOwnProperty.call(EN, core)) return m[1] + EN[core] + m[3];
    for (const [re, fn] of PATS) { const x = re.exec(core); if (x) return m[1] + fn(...x) + m[3]; }
    return s;
  }
  const ttAttr = s => { const r = tt(s); return r !== s ? r : s.replace(_SUBS_RE, w => EN[w] || w); };
  function traducir(root) {
    if (LANG !== 'en' || !root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
    nodes.forEach(x => { const v = tt(x.nodeValue); if (v !== x.nodeValue) x.nodeValue = v; });
    root.querySelectorAll('[title],[aria-label]').forEach(e => ['title', 'aria-label'].forEach(a => { const v = e.getAttribute(a); if (v) { const r = ttAttr(v); if (r !== v) e.setAttribute(a, r); } }));
  }

  /*__INF_SYS__*/
  /*__WIDGETS__*/

  // ── Visor ──
  const PRE = [['hoy', 'Hoy'], ['semana', 'Esta semana'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['mes', 'Este mes'], ['anio', 'Este año'], ['mespas', 'El mes pasado'], ['aniopas', 'El año pasado']];
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fmt = s => { const d = new Date(String(s).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : LANG === 'en' ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : d.getDate() + ' ' + MES[d.getMonth()] + ' ' + d.getFullYear(); };
  const titulo = k => tt(tabObj(k).nombre) + ' · ' + (LANG === 'en' ? 'Report' : 'Informe');
  // Selector de idioma (arriba, junto al logo)
  const langHtml = () => `<div class="ip-lang" role="group" aria-label="Idioma">${['es', 'en'].map(l => `<button type="button" class="${LANG === l ? 'on' : ''}" aria-pressed="${LANG === l}" onclick="IP.lang('${l}')">${l.toUpperCase()}</button>`).join('')}</div>`;
  const F = { preset: '', from: '', to: '', campaign: 0, tags: '' };   // lo que cambia quien mira (solo si el dueño dejó los filtros abiertos)
  let WIDGETS = [], TAB = '';

  async function api(path, qs) {
    const r = await fetch(API + path + (qs ? '?' + qs : ''), { credentials: 'include' });
    let j = null; try { j = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error((j && j.error) || 'No se pudo cargar el informe'); e.status = r.status; e.restringido = !!(j && j.restringido); throw e; }
    return j;
  }
  const qs = () => {
    const p = [];
    if (F.preset) p.push('preset=' + F.preset); else if (F.from && F.to) p.push('from=' + F.from, 'to=' + F.to);
    if (F.campaign) p.push('campaign=' + F.campaign);
    if (F.tags) p.push('tags=' + encodeURIComponent(F.tags));
    if (_inf.wd) p.push('workdays=1'); if (_inf.canal) p.push('canal=' + _inf.canal);
    return p.join('&');
  };

  // Marca del encabezado: la del CLIENTE al que pertenece el informe (logo, o su nombre si no tiene logo). Sin cliente, la de Nova.
  const marca = () => (META && META.marca) || null;
  const logo = () => {
    const m = marca();
    if (!m) return `<a class="ip-logo" href="https://app.novacentrax.com/" aria-label="Nova"><img src="/logo-nova.svg" alt="" height="34"><span class="ip-wm">Nova</span></a>`;
    const nombre = `<span class="ip-wm"${m.logo ? ' style="display:none"' : ''}>${esc(m.nombre)}</span>`;
    return `<span class="ip-logo ip-logo--cli" aria-label="${esc(m.nombre)}">${m.logo ? `<img src="${API}/public/informe/${TOKEN}/logo?v=${m.v}" alt="${esc(m.nombre)}" height="40" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'">` : ''}${nombre}</span>`;
  };
  let BLOQ = false;   // pantalla de error/sin acceso mostrada: las cargas que terminen tarde no deben volver a pintar el informe
  function pantalla(titulo, texto, boton) {
    BLOQ = true;
    document.body.innerHTML = `<div class="ip ip--msg"><header class="ip-top"><span></span><div class="ip-r">${langHtml()}${logo()}</div></header><div class="ip-msg"><h2>${esc(titulo)}</h2><p>${esc(texto)}</p>${boton || ''}</div></div>`;
    traducir(document.body);
  }

  const tabObj = k => (META.tabs || []).find(t => t.key === k) || (META.tabs || [])[0];
  const widgetsDe = k => {
    const t = tabObj(k); let w = t.sys !== false ? ((_INF_SYS[t.key] || [])[2] || []) : (t.widgets || []).filter(x => _RPW[x]);
    if (META.ocultar_prospectos) w = w.filter(x => x !== 'c_list');   // el listado de llamadas trae nombres de prospectos (el servidor tampoco los envía)
    return w;
  };
  function tabsHtml() {
    const ts = META.tabs || []; if (ts.length < 2) return '';
    return `<nav class="ip-tabs" role="tablist" aria-label="Pestañas del informe">${ts.map(t => `<button type="button" role="tab" aria-selected="${t.key === TAB}" class="ip-tab${t.key === TAB ? ' on' : ''}" onclick="IP.tab('${esc(t.key)}')">${_llI(`<path d="${(_INF_SYS[t.key] || [])[1] || 'M18 20V10M12 20V4M6 20v-6'}"/>`, 16)}<span>${esc(t.nombre)}</span></button>`).join('')}</nav>`;
  }
  function filtrosHtml() {
    if (META.bloquear_filtros) return '';
    const o = META.opciones || {}, cur = F.preset || (F.from ? 'custom' : META.filtros.preset), camp = F.campaign || META.filtros.camp || 0;
    return `<select class="ip-sel" onchange="IP.filtro('preset',this.value)" aria-label="Período">${PRE.map(([k, l]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${l}</option>`).join('')}${cur === 'custom' ? `<option value="custom" selected>${esc(fmt(META.rango.from))} → ${esc(fmt(META.rango.to))}</option>` : ''}</select>`
      + ((o.campanas || []).length ? `<select class="ip-sel" onchange="IP.filtro('campaign',this.value)" aria-label="Campaña"><option value="0">Todas las campañas</option>${o.campanas.map(c => `<option value="${c.id}"${camp === c.id ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>` : '')
      + ((o.tags || []).length ? `<select class="ip-sel" onchange="IP.filtro('tags',this.value)" aria-label="Etiqueta"><option value="">Todas las etiquetas</option>${o.tags.map(t => `<option value="${esc(t)}"${F.tags === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : '');
  }
  function cabecera() {
    const dr = _infRange(), t = tabObj(TAB);
    // Con la marca del cliente no se menciona a Nova; con el portal, un botón para volver
    const derecha = PORTAL ? `<a class="ip-btn" href="/portal/${PORTAL}">← Volver al portal</a>` : (marca() ? '' : `<a class="ip-btn" href="https://app.novacentrax.com/">Iniciar sesión en Nova</a>`);
    return `<header class="ip-top"><h1>${esc(t.nombre)}</h1><div class="ip-r">${derecha}${langHtml()}${logo()}</div></header>${tabsHtml()}`
      + `<div class="ip-bar">${filtrosHtml()}<span class="ip-chip">${esc(fmt(dr[0]))} → ${esc(fmt(dr[1]))}</span>${META.ocultar_prospectos ? '<span class="ip-chip ip-chip--m">Sin datos de prospectos</span>' : ''}</div>`;   // filtros y etiquetas en UNA sola fila
  }
  function pintar() {
    if (!META || BLOQ) return;
    let body = $('inf-body');
    if (!body) { document.body.innerHTML = `<div class="ip"><div id="ip-head"></div><main class="ip-card" id="inf-body"></main><footer class="ip-foot">${marca() ? 'Informe de ' + esc(marca().nombre) : 'Informe compartido desde Nova'}</footer></div>`; body = $('inf-body'); }
    const h = $('ip-head'); if (h) h.innerHTML = cabecera();
    body.innerHTML = _infWidgetsHtml({ widgets: WIDGETS });
    _rpScrollEnd();
    traducir(document.body);
  }
  async function cargar(srcs) {
    await Promise.all(srcs.map(async s => {
      _inf.extBusy[s] = true;
      try {
        const d = await api('/public/informe/' + TOKEN + '/data/' + s, qs());
        if (s === 'dash') _inf.data = Object.assign({ kpi: {} }, d); else _inf.ext[s] = d;
      } catch (e) {
        if (e.status === 401 || e.status === 403 && e.restringido) return sinAcceso(e);
        if (s === 'dash') _inf.data = { error: true }; else _inf.ext[s] = { error: true };
      }
      _inf.extBusy[s] = false; pintar();
    }));
  }
  function sinAcceso(e) {
    pantalla(e.status === 401 ? 'Este informe es privado' : 'No tienes acceso a este informe', e.status === 401 ? 'Inicia sesión con una cuenta que tenga acceso para verlo.' : 'Tu cuenta no tiene permiso para ver este informe. Pídele acceso a quien te lo compartió.',
      PORTAL ? `<a class="ip-btn ip-btn--p" href="/portal/${PORTAL}">Ir al portal</a>` : `<a class="ip-btn ip-btn--p" href="https://app.novacentrax.com/">Iniciar sesión en Nova</a>`);
  }
  const necesarias = () => _infNeeds(WIDGETS);
  const cargado = s => s === 'dash' ? !!_inf.data : !!_inf.ext[s];
  const faltan = () => necesarias().filter(s => !cargado(s) && !_inf.extBusy[s]);
  function recargar(soloEstas) { const need = necesarias().filter(s => !soloEstas || soloEstas.includes(s)); need.forEach(s => { if (s === 'dash') _inf.data = null; else delete _inf.ext[s]; }); pintar(); return cargar(need); }

  // Lo que los botones de los widgets llaman (en la app son métodos de LeadManagerModule)
  window.LeadManagerModule = {
    infSet(k, v) {
      if (k === 'canal') { _inf.canal = v; return recargar(['campaigns']); }
      if (k === 'wd') { _inf.wd = v === true || v === 'true'; return recargar(['activity', 'team']); }
      _inf[k] = v; pintar();
    },
    infAbove(id, v) { _inf.above[id] = _inf.above[id] === v ? '' : v; pintar(); },
    openCampaignDrawer() {}, openClientLimits() {}, openContactPage() {}, infWDel() {},
  };
  window.IP = {
    lang(l) {
      if (l === LANG || (l !== 'es' && l !== 'en')) return;
      LANG = l; document.documentElement.lang = l;
      try { localStorage.setItem('ip_lang', l); } catch (_) {}
      try { const u = new URL(location.href); u.searchParams.set('lang', l); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (_) {}
      if (BLOQ || !META) return location.reload();
      document.title = titulo(TAB); pintar();
    },
    filtro(k, v) {
      if (k === 'preset') { F.preset = v === 'custom' ? '' : v; F.from = F.to = ''; }
      else if (k === 'campaign') F.campaign = parseInt(v) || 0; else if (k === 'tags') F.tags = v || '';
      _inf.ext = {}; _inf.data = null; recargar();
    },
    // Cambio de pestaña: solo se piden los datos que aún no se tienen (los filtros son los mismos en todas)
    tab(k) {
      if (!META || BLOQ || k === TAB || !(META.tabs || []).some(t => t.key === k)) return;
      TAB = k; _inf.tab = k; WIDGETS = widgetsDe(k); document.title = titulo(k);
      try { history.replaceState(null, '', location.pathname + location.search + '#' + encodeURIComponent(k)); } catch (_) {}
      pintar(); window.scrollTo(0, 0); cargar(faltan());
    },
  };
  window.addEventListener('hashchange', () => { const h = decodeURIComponent((location.hash || '').slice(1)); if (META && h) window.IP.tab(h); });

  (async function init() {
    document.documentElement.lang = LANG; traducir(document.body);
    if (!TOKEN) return pantalla('Enlace no válido', 'Revisa que el enlace esté completo.');
    try { META = await api('/public/informe/' + TOKEN); }
    catch (e) {
      if (e.status === 401 || e.status === 403) return sinAcceso(e);
      return pantalla(e.status === 404 ? 'Este informe no está disponible' : 'No se pudo abrir el informe', e.status === 404 ? 'El enlace no existe o dejó de estar compartido.' : 'Inténtalo de nuevo en unos minutos.');
    }
    const h = decodeURIComponent((location.hash || '').slice(1));
    TAB = (META.tabs || []).some(t => t.key === h) ? h : META.tab; _inf.tab = TAB;
    WIDGETS = widgetsDe(TAB);
    document.title = titulo(TAB);
    pintar();
    cargar(necesarias());
  })();
})();

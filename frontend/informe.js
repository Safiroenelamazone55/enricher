/* GENERADO por _tools_build/build_informe.py desde app.js (widgets de Informes) + informe.tpl.js. NO editar a mano: edita la plantilla y regenera. */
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

    const _INF_SYS = {
    overview: ['Overview', 'M18 20V10M12 20V4M6 20v-6', ['funnel', 'class', 'ftime', 'vol_ov', 'tasks', 'channels', 'problems']],
    campaigns: ['Campañas', 'M22 2 11 13M22 2l-7 20-4-9-9-4z', ['funnel', 'camp_perf', 'ftime', 'cohorts', 'steps']],
    activity: ['Actividad', 'M22 12h-4l-3 9L9 3l-3 9H2', ['kpi_out', 'volume', 'churn', 'capacity', 'act_email', 'act_li', 'act_wa', 'act_sms', 'act_calls']],
    team: ['Equipo', 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0', ['t_rank', 't_tasks', 't_calls', 't_cap', 't_trends', 't_matrix']],
    calls: ['Llamadas', 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z', ['c_kpi', 'c_day', 'c_list']],
  };

    const _rpN = n => (n == null ? '—' : Number(n).toLocaleString('es-PE'));
  const _rpPct = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
  const _rpEmpty = (m) => `<div class="rd-none">${m || 'No se han encontrado datos, prueba con otros filtros'}</div>`;
  function _rpDelta(cur, prev, inverse) {
    if (!prev) return '<small class="rp-d">-- frente al período anterior</small>';
    const d = Math.round((cur - prev) / prev * 100), good = inverse ? d < 0 : d > 0;
    return `<small class="rp-d${d === 0 ? '' : good ? ' rp-d--up' : ' rp-d--dn'}">${d > 0 ? '+' : ''}${d}% frente al período anterior</small>`;
  }
  const _rpStat = (l, v, sub, tip) => `<div class="rp-stat"${tip ? ` title="${esc(tip)}"` : ''}><span>${l}</span><b>${v}</b>${sub || ''}</div>`;
  const _rpSeg = (key, opts, cur) => `<div class="ll-seg">${opts.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" onclick="LeadManagerModule.infSet('${key}','${k}')">${l}</button>`).join('')}</div>`;
  const _rpGran = () => _rpSeg('gran', [['D', 'Diario'], ['W', 'Semanal'], ['M', 'Mensual']], _inf.gran);
  const _rpChips = (id, cur) => `<div class="rp-chips"><button class="${cur === 'up' ? 'on' : ''}" onclick="LeadManagerModule.infAbove('${id}','up')"><i style="background:#16A34A"></i>Por encima de la media</button><button class="${cur === 'down' ? 'on' : ''}" onclick="LeadManagerModule.infAbove('${id}','down')"><i style="background:#DC2626"></i>Por debajo de la media</button></div>`;
  const _rpCanalChips = (key, cur) => `<div class="rp-chips">${[['', 'Todos los canales'], ['email', 'Email'], ['linkedin', 'LinkedIn'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS']].map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" onclick="LeadManagerModule.infSet('${key}','${k}')">${l}</button>`).join('')}</div>`;
  function _rpBucket(d, gran) { const x = new Date(String(d).slice(0, 10) + 'T12:00:00'); if (gran === 'M') return x.toISOString().slice(0, 7); if (gran === 'W') { const m = new Date(x); m.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return m.toISOString().slice(0, 10); } return x.toISOString().slice(0, 10); }
  // todas las barras del rango elegido (día/semana/mes), con o sin datos
  function _rpKeys(gran) {
    const [f, t] = _infRange(), out = [], seen = new Set(), loc = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    for (let d = new Date(f + 'T12:00:00'), end = new Date(t + 'T12:00:00'), g = 0; d <= end && g < 1500; d.setDate(d.getDate() + 1), g++) { const b = _rpBucket(loc(d), gran); if (!seen.has(b)) { seen.add(b); out.push(b); } }
    return out;
  }
  function _rpScrollEnd() { document.querySelectorAll('.rp-bars').forEach(e => { const first = e.querySelector('.rp-bar[data-has]'), max = e.scrollWidth - e.clientWidth; e.style.scrollBehavior = 'auto'; e.scrollLeft = first ? Math.min(max, Math.max(0, first.offsetLeft - 24)) : max; e.style.scrollBehavior = ''; }); }
  function _rpStack(series, gran) {
    const keys = new Set(), maps = series.map(s => { const m = new Map(); s.rows.forEach(r => { const b = _rpBucket(r.d, gran); m.set(b, (m.get(b) || 0) + r.n); keys.add(b); }); return m; });
    if (!keys.size) return _rpEmpty();
    const ks = [...new Set([..._rpKeys(gran), ...keys])].sort();
    const tot = k => maps.reduce((n, m) => n + (m.get(k) || 0), 0), mx = Math.max(1, ...ks.map(tot));
    return `<div class="rp-bars" title="Desliza hacia la izquierda para ver días anteriores">${ks.map(k => `<div class="rp-bar"${tot(k) ? ' data-has="1"' : ''} title="${k}: ${series.map((s, i) => s.name + ' ' + (maps[i].get(k) || 0)).join(' · ')}"><span class="rp-bar__s" style="height:${Math.max(3, Math.round(tot(k) / mx * 100))}%">${series.map((s, i) => { const v = maps[i].get(k) || 0; return v ? `<i style="flex:${v};background:${s.color}"></i>` : ''; }).join('')}</span><small>${gran === 'M' ? k : k.slice(5)}</small></div>`).join('')}</div><div class="inf-lg">${series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>`;
  }
  function _rpHeat(rows) {
    const g = Array.from({ length: 7 }, () => Array(24).fill(0)); rows.forEach(r => { g[r.dow][r.hr] += r.n; });
    const tot = g.flat().reduce((a, b) => a + b, 0), mx = Math.max(0, ...g.flat()); if (!tot) return _rpEmpty('Aún no hay actividad en este período');
    const hs = Array(24).fill(0); g.forEach(r => r.forEach((n, h) => { hs[h] += n; })); const best = hs.indexOf(Math.max(...hs));
    const DN = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
    return `<div class="rp-heat">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="rp-heat__r"><b>${DN[d]}</b>${g[d].map((n, h) => `<i style="opacity:${n ? (0.18 + 0.82 * n / mx).toFixed(2) : 0.07}" title="${DN[d]} ${h}:00 — ${n}"></i>`).join('')}</div>`).join('')}<div class="rp-heat__x">${[0, 6, 12, 18, 23].map(h => `<span style="left:calc(22px + (100% - 22px) * ${h / 24})">${h}h</span>`).join('')}</div></div><div class="rp-note">Mejor hora: <b>${best}:00</b> · ${tot} acciones</div>`;
  }
  const _RP_KIND = { email: ['Email', '#E07B12'], li_msg: ['Mensaje de LinkedIn', '#0A66C2'], li_invite: ['Invitación de LinkedIn', '#3B82F6'], li_visit: ['Visita de LinkedIn', '#6366F1'], whatsapp: ['WhatsApp', '#1FA855'], call: ['Llamadas', '#F59E0B'] };
  const _rpX = t => _inf.ext[t];
  const _rpFirst = (srcs) => srcs.map(s => s === 'dash' ? (_inf.data && _inf.data.kpi ? _inf.data : null) : _rpX(s)).find(x => x && !x.error);
  const _rpCard = (id, title, tip, body, hd) => `<div class="rd-card rp-card" data-w="${id}"><div class="rd-card__hd"><h3>${title}${tip ? ` <span class="rp-tip" title="${esc(tip)}">ⓘ</span>` : ''}</h3><div class="rp-hd">${hd || ''}${_inf.editing ? `<button class="rp-x" title="Quitar de esta vista" onclick="LeadManagerModule.infWDel('${id}')">✕</button>` : ''}</div></div>${body}</div>`;
  // ── Widgets ──
  const _rpRank = (rows, metric, inverse) => {
    const vals = rows.map(metric), avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    return { avg, rows: rows.map((r, i) => ({ r, v: vals[i], up: inverse ? vals[i] < avg : vals[i] > avg, down: inverse ? vals[i] > avg : vals[i] < avg })) };
  };
  const _rpAbove = (id, arr) => { const f = _inf.above[id]; return f === 'up' ? arr.filter(x => x.up) : f === 'down' ? arr.filter(x => x.down) : arr; };
  const _rpDot = x => `<i class="rp-dot" style="background:${x.up ? '#16A34A' : x.down ? '#DC2626' : '#CBD2CD'}"></i>`;
  const _rpTbl = (head, rows, cls) => `<div class="rp-tw"><table class="rd-t ${cls || ''}"><thead><tr>${head.map(h => `<th${h[1] ? ` class="${h[1]}"` : ''}>${h[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}">${_rpEmpty()}</td></tr>`}</tbody></table></div>`;
  const _rpCampLink = id => `openCampaignDrawer(${id})`;
  const _RPW = {
    funnel: { t: 'Resumen del funnel de prospectos', tip: 'Prospectos enrolados que llegaron a cada etapa durante el período.', srcs: ['dash'], html: d => {
      const fn = d.funnel || {}, FN = [['Enrolados', fn.enrolados || 0], ['Contactados', fn.contactados || 0], ['Respondieron', fn.respondieron || 0], ['Reunión', fn.reuniones || 0]], mx = Math.max(1, ...FN.map(x => x[1]));
      return FN[0][1] || FN[1][1] ? `<div class="inf-fn">${FN.map(([l, v], i) => `<div class="inf-fn__r"><span>${l}</span><div><i style="width:${Math.round(v / mx * 100)}%"></i></div><b>${v}</b><em>${i ? _rpPct(v, FN[i - 1][1]) + '%' : ''}</em></div>`).join('')}</div>` : _rpEmpty();
    } },
    class: { t: 'Clasificación de la campaña', tip: 'Las campañas del período ordenadas por la métrica elegida.', srcs: ['overview'], half: true, html: d => {
      const M = { resp: [c => _rpPct(c.respondidos, c.contactados), c => c.contactados > 0, false], int: [c => _rpPct(c.interesados, c.contactados), c => c.contactados > 0, false], bounce: [c => _rpPct(c.rebotados, c.enviados), c => c.enviados > 0, true] }[_inf.met];
      const rows = (d.campaigns || []).filter(M[1]).map(c => ({ c, v: M[0](c) })).sort((a, b) => M[2] ? a.v - b.v : b.v - a.v);
      const top = rows.slice(0, 3), low = [...rows].reverse().filter(x => !top.includes(x)).slice(0, 3);
      const li = x => `<div class="inf-rk" onclick="LeadManagerModule.${_rpCampLink(x.c.id)}"><span>${esc(x.c.nombre)}<small>${esc(x.c.cliente || '')}</small></span><b>${x.v}%</b></div>`;
      return `<div class="rd-tabs">${[['resp', 'Porcentaje de respuesta %'], ['int', 'Interesado %'], ['bounce', 'Porcentaje de bounce %']].map(([k, l]) => `<button class="${_inf.met === k ? 'on' : ''}" onclick="LeadManagerModule.infSet('met','${k}')">${l}</button>`).join('')}</div>
        <div class="inf-two"><div><h4>${_llI('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17M14 14.66V17M18 2H6v7a6 6 0 0 0 12 0V2z"/>', 15)} Mejor rendimiento</h4>${top.length ? top.map(li).join('') : '<div class="rd-none">Tus campañas principales aparecerán aquí</div>'}</div><div><h4>${_llI('<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>', 15)} Requiere atención</h4>${low.length ? low.map(li).join('') : '<div class="rd-none">Las campañas a las que deberías prestar atención aparecen aquí</div>'}</div></div>`;
    } },
    ftime: { t: 'Embudo de prospectos a lo largo del tiempo', tip: 'Contactado: prospectos distintos a los que se les envió algo ese día (email, LinkedIn, llamada), aunque ya los hubieras contactado antes. Respondió, Interesado y Reunión: el día que llegaron a esa etapa, una sola vez por prospecto.', srcs: ['overview', 'campaigns'], half: true, hd: () => _rpGran(), html: d => {
      const T = d.timeline || {}; return _rpStack([{ name: 'Contactado', color: '#3B82F6', rows: T.contactados || [] }, { name: 'Respondió', color: '#16A34A', rows: T.respondidos || [] }, { name: 'Interesado', color: '#F59E0B', rows: T.interesados || [] }, { name: 'Reunión', color: '#7C3AED', rows: T.reuniones || [] }], _inf.gran);
    } },
    tasks: { t: 'Tareas', tip: 'Tareas manuales y seguimientos. «Ignorado» = pasos omitidos. Nova no guarda la hora de cierre, por eso no hay tiempo medio de gestión.', srcs: ['overview'], hd: () => _rpGran(), html: d => {
      const T = d.tasks || {}, c = T.cur || {}, p = T.prev || {}, days = (d.range || {}).days || 1, sr = T.series || {};
      const chart = (sr.creadas || []).length || (sr.hechas || []).length ? _rpStack([{ name: 'Creadas', color: '#3B82F6', rows: sr.creadas || [] }, { name: 'Hechas', color: '#16A34A', rows: sr.hechas || [] }], _inf.gran) : '';
      return `${chart ? `<div class="rp-tchart">${chart}</div>` : ''}<div class="rp-stats">${_rpStat('Tareas abiertas', _rpN(T.abiertas), '<small class="rp-d">ahora mismo</small>')}${_rpStat('Vencido', _rpN(T.vencidas), '<small class="rp-d">ahora mismo</small>')}${_rpStat('Creado', _rpN(c.creadas), _rpDelta(c.creadas, p.creadas))}${_rpStat('Hecho', _rpN(c.hechas), _rpDelta(c.hechas, p.hechas))}${_rpStat('Ignorado', _rpN(c.ignoradas), _rpDelta(c.ignoradas, p.ignoradas, true))}${_rpStat('Tiempo medio de gestión', '—', '<small class="rp-d">no disponible</small>')}</div><div class="rp-stats rp-stats--1">${_rpStat('Excedente creado por día', (Math.round((c.creadas || 0) / days * 10) / 10).toLocaleString('es-PE'), _rpDelta((c.creadas || 0) / days, (p.creadas || 0) / days))}</div>`;
    } },
    channels: { t: 'Rendimiento del canal', tip: 'Prospectos alcanzados por canal. Comprometido = abrió o hizo clic (email) / aceptó la invitación (LinkedIn).', srcs: ['overview'], html: d => {
      const T = new Map((d.channelTable || []).map(r => [r.k, r]));
      const L = [['email', 'Email', 'mail'], ['li_msg', 'Mensaje de LinkedIn', 'in'], ['li_invite', 'Invitación de LinkedIn', 'in'], ['li_voz', 'Nota de voz de LinkedIn', 'in', 1], ['li_visit', 'Visita de LinkedIn', 'in'], ['sms', 'SMS', 'sms', 1], ['whatsapp', 'WhatsApp', 'wa'], ['call', 'Llamadas', 'tel']];
      const rows = L.map(([k, n, ic, na]) => ({ k, n, ic, na, r: T.get(k) || { intentados: 0, entregados: 0, comprometidos: 0, respondidos: 0, interesados: 0, rebotados: 0 } })).sort((a, b) => a.na - b.na || (b.r[_inf.chSort] || 0) - (a.r[_inf.chSort] || 0));
      const HI = { intentados: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>', entregados: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="m22 6-10 7L2 6"/>', comprometidos: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>', respondidos: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v3"/>', interesados: '<path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88z"/>', rebotados: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>' };
      const th = (k, l) => [`<span class="rp-sort${_inf.chSort === k ? ' on' : ''}" onclick="LeadManagerModule.infSet('chSort','${k}')"><svg class="rp-hi" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${HI[k]}</svg>${l}${_inf.chSort === k ? ' ▾' : ''}</span>`, 'rp-hc'];
      const icon = { mail: '<i class="cq-ic cq-ic--em">✉</i>', in: '<i class="cq-ic cq-ic--li">in</i>', sms: '<i class="cq-ic" style="background:#64748B">sms</i>', wa: '<i class="cq-ic" style="background:#1FA855">w</i>', tel: '<i class="cq-ic" style="background:#F59E0B">☎</i>' };
      return _rpTbl([['<svg class="rp-hi" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>Canal'], th('intentados', 'Intentado'), th('entregados', 'Entregado'), th('comprometidos', 'Comprometido'), th('respondidos', 'Respondido'), th('interesados', 'Interesado'), th('rebotados', 'Rebotado')],
        rows.map(x => `<tr class="${x.na ? 'rp-na' : ''}"><td><div class="cq-act">${icon[x.ic]}<span>${x.n}</span>${x.na ? '<em class="rp-tag">No disponible en Nova</em>' : ''}</div></td>${['intentados', 'entregados', 'comprometidos', 'respondidos', 'interesados', 'rebotados'].map(k => `<td>${x.r[k]}</td>`).join('')}</tr>`), 'rp-lt');
    } },
    problems: { t: 'Problemas de prospectos', tip: 'Intentos que no llegaron o que pidieron no seguir.', srcs: ['overview'], html: d => {
      const P = d.problems || {}, c = P.cur || {}, p = P.prev || {};
      const card = (l, k, tip) => `<div class="rp-stat" title="${tip}"><span>${l}</span><b>${c[k] || 0} <em>${_rpPct(c[k] || 0, c.intentados || 0)}% de intentos</em></b>${_rpDelta(c[k] || 0, p[k] || 0, true)}</div>`;
      return `<div class="rp-stats rp-stats--3">${card('No entregado (Bounce)', 'bounce', 'Prospectos cuyo email rebotó')}${card('No le interesa', 'nointeresa', 'Marcados como «No interesado» en el período')}${card('Dado de baja', 'baja', 'Pidieron no recibir más (enlace de baja o «No contactar»)')}</div>`;
    } },
    camp_perf: { t: 'Rendimiento de las campañas', tip: 'Cada campaña frente a la media. La media es la tasa de respuesta promedio de las campañas con prospectos contactados.', srcs: ['campaigns'], hd: () => _rpChips('camp_perf', _inf.above.camp_perf), html: d => {
      if (_inf.canal === 'sms') return _rpCanalChips('canal', 'sms') + _rpEmpty('Nova todavía no envía SMS.');
      const base = (d.campaigns || []).filter(c => c.enrolados || c.contactados), rk = _rpRank(base.filter(c => c.contactados > 0), c => _rpPct(c.respondidos, c.contactados)), map = new Map(rk.rows.map(x => [x.r.id, x]));
      let rows = base.map(c => ({ c, x: map.get(c.id) || {} })); const f = _inf.above.camp_perf; if (f) rows = rows.filter(r => f === 'up' ? r.x.up : r.x.down);
      return `<div class="rp-sub">${base.length} campaña${base.length === 1 ? '' : 's'} · media de respuesta ${Math.round(rk.avg * 10) / 10}%</div>${_rpCanalChips('canal', _inf.canal)}` + _rpTbl([['Campaña'], ['Cliente'], ['Enrolados', 'ldh-num'], ['Contactados', 'ldh-num'], ['Respondidos', 'ldh-num'], ['% resp.', 'ldh-num'], ['Interesados', 'ldh-num'], ['% bounce', 'ldh-num']],
        rows.map(({ c, x }) => `<tr class="ldh-row" onclick="LeadManagerModule.${_rpCampLink(c.id)}"><td>${_rpDot(x)}<b>${esc(c.nombre)}</b></td><td class="ldh-dim">${esc(c.cliente || '—')}</td><td class="ldh-num">${c.enrolados}</td><td class="ldh-num">${c.contactados}</td><td class="ldh-num">${c.respondidos}</td><td class="ldh-num"><b>${_rpPct(c.respondidos, c.contactados)}%</b></td><td class="ldh-num">${c.interesados}</td><td class="ldh-num">${c.enviados ? _rpPct(c.rebotados, c.enviados) + '%' : '—'}</td></tr>`));
    } },
    cohorts: { t: 'Desglose semanal por cohortes', tip: 'Prospectos agrupados por la semana en que entraron a una secuencia y qué % avanzó.', sub: 'Tasas de conversión por semana de entrada', srcs: ['campaigns'], hd: () => _rpChips('cohorts', _inf.above.cohorts), html: d => {
      const base = (d.cohorts || []), rk = _rpRank(base.filter(c => c.enrolados > 0), c => _rpPct(c.respondidos, c.enrolados)), map = new Map(rk.rows.map(x => [x.r.semana, x]));
      let rows = base.map(c => ({ c, x: map.get(c.semana) || {} })); const f = _inf.above.cohorts; if (f) rows = rows.filter(r => f === 'up' ? r.x.up : r.x.down);
      const cell = (n, tot) => `<td class="ldh-num rp-co" style="--p:${tot ? Math.min(1, n / tot) : 0}"><b>${_rpPct(n, tot)}%</b><small>${n}</small></td>`;
      return '<div class="rp-sub">Tasas de conversión por semana de entrada</div>' + _rpTbl([['Semana de entrada'], ['Enrolados', 'ldh-num'], ['Contactados', 'ldh-num'], ['Respondieron', 'ldh-num'], ['Interesados', 'ldh-num']],
        rows.map(({ c, x }) => `<tr><td>${_rpDot(x)}${new Date(c.semana + 'T12:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</td><td class="ldh-num">${c.enrolados}</td>${cell(c.contactados, c.enrolados)}${cell(c.respondidos, c.enrolados)}${cell(c.interesados, c.enrolados)}</tr>`));
    } },
    steps: { t: 'Rendimiento de pasos entre campañas', tip: 'Todos los tipos de paso, ordenados por tasa de respuesta.', srcs: ['campaigns'], hd: () => _rpChips('steps', _inf.above.steps), html: d => {
      const g = new Map(); (d.steps || []).forEach(s => { const k = s.canal + '|' + (s.accion || ''); const o = g.get(k) || { canal: s.canal, accion: s.accion || '', intentos: 0, respondidos: 0, rebotados: 0 }; o.intentos += s.intentos; o.respondidos += s.respondidos; o.rebotados += s.rebotados; g.set(k, o); });
      const base = [...g.values()].sort((a, b) => _rpPct(b.respondidos, b.intentos) - _rpPct(a.respondidos, a.intentos)), rk = _rpRank(base.filter(s => s.intentos > 0), s => _rpPct(s.respondidos, s.intentos)), map = new Map(rk.rows.map(x => [x.r, x]));
      let rows = base.map(s => ({ s, x: map.get(s) || {} })); const f = _inf.above.steps; if (f) rows = rows.filter(r => f === 'up' ? r.x.up : r.x.down);
      const nm = s => (typeof _accionLabel === 'function' && _accionLabel(s.canal, s.accion)) || ((_TOUCH[s.canal] || [s.canal])[0] + (s.accion ? ' · ' + s.accion : ''));
      return `<div class="rp-sub">Tipos de paso clasificados por tasa de respuesta en ${(_rpX('campaigns') || {}).campaigns ? _rpX('campaigns').campaigns.length : 0} campañas · — = no registrado</div>` + _rpTbl([['Tipo de paso'], ['Canal'], ['Intentos', 'ldh-num'], ['Respondidos', 'ldh-num'], ['% respuesta', 'ldh-num'], ['Rebotes', 'ldh-num']],
        rows.map(({ s, x }) => `<tr><td>${_rpDot(x)}<b>${esc(nm(s))}</b></td><td class="ldh-dim">${esc((_TOUCH[s.canal] || [s.canal])[0])}</td><td class="ldh-num">${s.intentos || '—'}</td><td class="ldh-num">${s.intentos ? s.respondidos : '—'}</td><td class="ldh-num"><b>${s.intentos ? _rpPct(s.respondidos, s.intentos) + '%' : '—'}</b></td><td class="ldh-num">${s.canal === 'email' ? s.rebotados : '—'}</td></tr>`));
    } },
    kpi_out: { t: 'KPI de outreach', tip: 'Actividad del período frente al anterior.', srcs: ['activity'], html: d => {
      const c = (d.kpi || {}).cur || {}, p = (d.kpi || {}).prev || {};
      return `<div class="rp-stats rp-stats--row">${[['Prospectos contactados', 'contactados'], ['Acciones realizadas', 'toques'], ['Emails enviados', 'emails'], ['Invitaciones de LinkedIn', 'invitaciones'], ['Mensajes de WhatsApp', 'whatsapps'], ['Llamadas', 'llamadas'], ['Respuestas', 'respuestas']].map(([l, k]) => _rpStat(l, _rpN(c[k] || 0), _rpDelta(c[k] || 0, p[k] || 0))).join('')}${(() => { const r = c.invitados ? Math.round((c.aceptadas || 0) / c.invitados * 1000) / 10 : 0, rp = p.invitados ? Math.round((p.aceptadas || 0) / p.invitados * 1000) / 10 : 0; return _rpStat('% de aceptación de invitaciones', (c.invitados ? r.toLocaleString('es-PE') + '%' : '—'), `<small class="rp-d">${c.aceptadas || 0} de ${c.invitados || 0} personas invitadas${p.invitados ? ` · antes ${rp.toLocaleString('es-PE')}%` : ''}</small>`, 'De las personas a las que invitaste en el período, cuántas aceptaron tu conexión (detectado por la extensión o marcado a mano).'); })()}</div>`;
    } },
    volume: { t: 'Volumen de actividad', tip: 'Cada acción cuenta individualmente.', sub: 'Each action counted individually', srcs: ['activity'], half: true, hd: () => _rpGran(), html: d => {
      const rows = d.volume || [], ks = Object.keys(_RP_KIND);
      return _rpStack(ks.map(k => ({ name: _RP_KIND[k][0], color: _RP_KIND[k][1], rows: rows.filter(r => r.kind === k) })).filter(s => s.rows.length), _inf.gran);
    } },
    vol_ov: { t: 'Actividad diaria por canal', tip: 'Cada acción hecha ese día (emails enviados, visitas, invitaciones, mensajes y llamadas), incluidas las automáticas. A diferencia del embudo, aquí un prospecto cuenta cada vez que se le toca.', srcs: ['activity'], half: false, hd: () => _rpGran(), html: d => _RPW.volume.html(d) },
    churn: { t: 'Abandono de prospectos a lo largo del tiempo', tip: 'Prospectos que salieron de la secuencia: pausas de secuencia y marcados como no interesado, no califica o no contactar.', srcs: ['activity'], half: true, hd: () => _rpGran(), html: d => _rpStack([{ name: 'Abandonos', color: '#DC2626', rows: d.churn || [] }], _inf.gran) },
    capacity: { t: 'Capacidad de envío', tip: 'Promedio diario enviado frente al límite configurado de los remitentes.', srcs: ['activity'], hd: () => `<label class="rp-tg"><span class="cm-sw"><input type="checkbox"${_inf.wd ? ' checked' : ''} onchange="LeadManagerModule.infSet('wd',this.checked)"><i></i></span>Solo días laborables</label>`, html: d => {
      const C = d.capacity || {}, cid = _inf.cli || _gcli || 0;
      const card = (k, name, ico, o, extra) => { const none = !o || !o.senders && k !== 'calls'; const pct = o && o.limit ? Math.min(100, Math.round(o.avg / o.limit * 100)) : 0;
        return `<div class="rp-cap"><div class="rp-cap__h">${ico}<b>${name}</b>${extra || ''}</div><div class="rp-cap__l"><span>Media ${k === 'calls' ? 'de llamadas' : 'enviada'}/día</span><b>${o && o.limit ? `${o.avg}/${o.limit}` : (o ? o.avg : 0)}</b></div>${o && o.limit ? `<div class="rp-prog"><i style="width:${pct}%;background:${pct > 90 ? '#DC2626' : '#3B82F6'}"></i></div><small>Usando el ${pct}% del límite diario</small>` : `<small>${none ? 'Aún no hay ningún remitente conectado en este canal.' : k === 'calls' ? 'Sin límite diario: la capacidad es el tiempo del comercial.' : 'Sin límite configurado.'}</small>`}</div>`; };
      const lim = o => o && o.senders ? `<a href="javascript:void(0)" class="rp-lk" onclick="LeadManagerModule.openClientLimits(${cid || (_clients[0] || {}).id || 0})">Ver límites</a>` : '';
      return `<div class="rp-caps">${card('email', 'Email', '<i class="cq-ic cq-ic--em">✉</i>', C.email, lim(C.email))}${card('linkedin', 'LinkedIn', '<i class="cq-ic cq-ic--li">in</i>', C.linkedin, lim(C.linkedin))}${card('sms', 'SMS', '<i class="cq-ic" style="background:#64748B">sms</i>', C.sms)}${card('whatsapp', 'WhatsApp', '<i class="cq-ic" style="background:#1FA855">w</i>', C.whatsapp)}${card('calls', 'Llamadas', '<i class="cq-ic" style="background:#F59E0B">☎</i>', C.calls)}</div>`;
    } },
    act_email: { t: 'Actividad de email', tip: 'Cuándo se envía (día de la semana y hora).', srcs: ['activity'], half: true, html: d => { const r = (d.heat || []).filter(x => x.kind === 'email'); return `<div class="rp-sub">Basado en ${r.reduce((n, x) => n + x.n, 0)} mensajes</div>` + _rpHeat(r); } },
    act_li: { t: 'Actividad de LinkedIn', tip: 'Cuándo se hacen las acciones de LinkedIn.', srcs: ['activity'], half: true, html: d => { const r = (d.heat || []).filter(x => /^li_/.test(x.kind)); return `<div class="rp-sub">Basado en ${r.reduce((n, x) => n + x.n, 0)} acciones (mensajes, invitaciones y visitas)</div>` + _rpHeat(r); } },
    act_wa: { t: 'Actividad de WhatsApp', srcs: ['activity'], half: true, html: d => { const r = (d.heat || []).filter(x => x.kind === 'whatsapp'); return `<div class="rp-sub">Basado en ${r.reduce((n, x) => n + x.n, 0)} mensajes</div>` + _rpHeat(r); } },
    act_sms: { t: 'Actividad de SMS', srcs: ['activity'], half: true, html: () => `<div class="rd-none">Nova todavía no envía SMS.<br><span class="cc-soon">Próximamente</span></div>` },
    act_calls: { t: 'Actividad de llamadas', srcs: ['activity'], half: true, html: d => { const r = (d.heat || []).filter(x => x.kind === 'call'); return `<div class="rp-sub">Basado en ${r.reduce((n, x) => n + x.n, 0)} llamadas</div>` + _rpHeat(r); } },
    t_rank: { t: 'Clasificación del equipo del funnel', tip: 'Representantes (responsable de cada cliente) ordenados por tasa de respuesta.', srcs: ['team'], hd: () => _rpChips('t_rank', _inf.above.t_rank), html: d => {
      const kinds = { '': null, email: ['email'], linkedin: ['li_msg', 'li_invite', 'li_visit'], whatsapp: ['whatsapp'], sms: [] }[_inf.tcanal || ''];
      const rows = (d.reps || []).map(r => { const n = kinds === null ? r.intentados : kinds.reduce((a, k) => a + (r.kinds[k] || 0), 0); return { r, n, v: _rpPct(r.respondidos, n) }; }).filter(x => x.n > 0).sort((a, b) => b.v - a.v);
      const avg = rows.length ? rows.reduce((a, x) => a + x.v, 0) / rows.length : 0; rows.forEach(x => { x.up = x.v > avg; x.down = x.v < avg; });
      const f = _inf.above.t_rank, show = f ? rows.filter(x => f === 'up' ? x.up : x.down) : rows;
      return _rpCanalChips('tcanal', _inf.tcanal || '') + _rpTbl([['#'], ['Representante'], ['Intentados', 'ldh-num'], ['Respondidos', 'ldh-num'], ['% respuesta', 'ldh-num'], ['Interesados', 'ldh-num']], show.map((x, i) => `<tr><td>${i + 1}</td><td>${_rpDot(x)}<b>${esc(x.r.nombre)}</b></td><td class="ldh-num">${x.n}</td><td class="ldh-num">${x.r.respondidos}</td><td class="ldh-num"><b>${x.v}%</b></td><td class="ldh-num">${x.r.interesados}</td></tr>`));
    } },
    t_tasks: { t: 'Rendimiento de la tarea por representante', srcs: ['team'], html: d => {
      const reps = d.reps || [], days = ((_rpX('team') || {}).range || {}).days || 1, sum = k => reps.reduce((n, r) => n + (r.tareas[k] || 0), 0), n = Math.max(1, reps.length), f = x => Math.round(x * 10) / 10;
      return `<div class="rp-sub">${reps.length} representante${reps.length === 1 ? '' : 's'}</div>` + _rpTbl([['Usuario'], ['Abierto', 'ldh-num'], ['Vencido', 'ldh-num'], ['Hecho', 'ldh-num'], ['Ignorado', 'ldh-num'], ['Tareas completadas/día', 'ldh-num'], ['Tareas creadas/día', 'ldh-num'], ['Tiempo medio de gestión', 'ldh-num']],
        reps.map((r, i) => `<tr><td><span class="cm-av">${esc(_cmIni(r.nombre))}</span> <b>${esc(r.nombre)}</b></td><td class="ldh-num">${r.tareas.abiertas}</td><td class="ldh-num">${r.tareas.vencidas}</td><td class="ldh-num">${r.tareas.hechas}</td><td class="ldh-num">${r.tareas.ignoradas}</td><td class="ldh-num">${f(r.tareas.hechas / days)}</td><td class="ldh-num">${f(r.tareas.creadas / days)}</td><td class="ldh-num">—</td></tr>`).concat(reps.length ? [`<tr class="rp-avg"><td>Promedio del equipo</td><td class="ldh-num">${f(sum('abiertas') / n)}</td><td class="ldh-num">${f(sum('vencidas') / n)}</td><td class="ldh-num">${f(sum('hechas') / n)}</td><td class="ldh-num">${f(sum('ignoradas') / n)}</td><td class="ldh-num">${f(sum('hechas') / n / days)}</td><td class="ldh-num">${f(sum('creadas') / n / days)}</td><td class="ldh-num">—</td></tr>`] : []));
    } },
    t_calls: { t: 'Rendimiento de llamadas por representante', tip: 'Llamadas hechas desde Nova (telefonía).', sub: 'Llamadas conectadas + llamadas realizadas', srcs: ['team'], html: d => {
      const reps = (d.reps || []).filter(r => r.llamadas.realizadas), dur = s => s ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '—';
      return '<div class="rp-sub">Llamadas conectadas + llamadas realizadas</div>' + _rpTbl([['Representante'], ['Realizadas', 'ldh-num'], ['Conectadas', 'ldh-num'], ['% conexión', 'ldh-num'], ['Duración media', 'ldh-num']], reps.map(r => `<tr><td><b>${esc(r.nombre)}</b></td><td class="ldh-num">${r.llamadas.realizadas}</td><td class="ldh-num">${r.llamadas.conectadas}</td><td class="ldh-num">${_rpPct(r.llamadas.conectadas, r.llamadas.realizadas)}%</td><td class="ldh-num">${dur(r.llamadas.dur)}</td></tr>`));
    } },
    t_cap: { t: 'Capacidad de envío por comercial', tip: 'Promedio diario frente al límite de los remitentes de sus clientes.', srcs: ['team'], hd: () => `<select class="rd-sel" onchange="LeadManagerModule.infSet('capSel',this.value)">${[['linkedin', 'LinkedIn'], ['email', 'Email'], ['all', 'Todos los envíos']].map(([k, l]) => `<option value="${k}"${_inf.capSel === k ? ' selected' : ''}>${l}</option>`).join('')}</select><label class="rp-tg"><span class="cm-sw"><input type="checkbox"${_inf.wd ? ' checked' : ''} onchange="LeadManagerModule.infSet('wd',this.checked)"><i></i></span>Solo días laborables</label>`, html: d => {
      const rows = (d.reps || []).map(r => { const c = r.capacidad, a = _inf.capSel === 'linkedin' ? [c.li_prom, c.li_limite] : _inf.capSel === 'email' ? [c.em_prom, c.em_limite] : [c.li_prom + c.em_prom, c.li_limite + c.em_limite]; return { r, avg: Math.round(a[0] * 10) / 10, lim: a[1] }; });
      return _rpTbl([['Representante'], ['Media/día', 'ldh-num'], ['Límite/día', 'ldh-num'], ['Uso']], rows.map(x => { const p = x.lim ? Math.min(100, Math.round(x.avg / x.lim * 100)) : 0; return `<tr><td><b>${esc(x.r.nombre)}</b></td><td class="ldh-num">${x.avg}</td><td class="ldh-num">${x.lim || '—'}</td><td>${x.lim ? `<div class="rp-prog"><i style="width:${p}%;background:${p > 90 ? '#DC2626' : '#3B82F6'}"></i></div><small>${p}%</small>` : '<small>Sin límite configurado</small>'}</td></tr>`; }));
    } },
    t_trends: { t: 'Tendencias de representantes a lo largo del tiempo', srcs: ['team'], hd: () => `<div class="rp-chips">${[['intentado', 'Intentado'], ['entregado', 'Entregado'], ['comprometido', 'Comprometido'], ['respondido', 'Respondido'], ['interesado', 'Interesado']].map(([k, l]) => `<button class="${_inf.tmet === k ? 'on' : ''}" onclick="LeadManagerModule.infSet('tmet','${k}')">${l}</button>`).join('')}</div>`, html: d => {
      const COL = ['#3B82F6', '#16A34A', '#F59E0B', '#7C3AED', '#DC2626', '#0EA5A4'], reps = (d.reps || []).map(r => r.nombre), tr = d.trends || [], ws = [...new Set(tr.map(x => x.w))].sort();
      const val = x => _inf.tmet === 'entregado' ? Math.max(0, (x.intentado || 0) - (x.rebotado || 0)) : (x[_inf.tmet] || 0);
      if (!ws.length) return _rpEmpty(); const mx = Math.max(1, ...tr.map(val));
      return `<div class="rp-bars rp-bars--g">${ws.map(w => `<div class="rp-bar"><span class="rp-bar__g">${reps.map((r, i) => { const x = tr.find(t => t.w === w && t.rep === r), v = x ? val(x) : 0; return `<i title="${esc(r)}: ${v}" style="height:${Math.max(2, Math.round(v / mx * 100))}%;background:${COL[i % COL.length]}"></i>`; }).join('')}</span><small>${w.slice(5)}</small></div>`).join('')}</div><div class="inf-lg">${reps.map((r, i) => `<span><i style="background:${COL[i % COL.length]}"></i>${esc(r)}</span>`).join('')}</div>`;
    } },
    t_matrix: { t: 'Desglose de la actividad por representante x canal', sub: 'Número de contactos contactados por canal por representante', srcs: ['team'], html: d => {
      const reps = d.reps || [], ks = ['email', 'li_msg', 'li_invite', 'li_visit', 'whatsapp', 'call'], mx = Math.max(1, ...reps.flatMap(r => ks.map(k => r.kinds[k] || 0)));
      return '<div class="rp-sub">Número de contactos contactados por canal por representante</div>' + _rpTbl([['Representante'], ...ks.map(k => [_RP_KIND[k][0], 'ldh-num'])], reps.map(r => `<tr><td><b>${esc(r.nombre)}</b></td>${ks.map(k => { const n = r.kinds[k] || 0; return `<td class="ldh-num rp-co" style="--p:${n / mx}"><b>${n}</b></td>`; }).join('')}</tr>`));
    } },
    c_kpi: { t: 'Llamadas', tip: 'Llamadas hechas desde Nova (telefonía) y las registradas a mano.', srcs: ['calls'], html: d => {
      const r = d.resumen || {}, dur = s => s ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '—';
      return `<div class="rp-stats">${_rpStat('Llamadas realizadas', _rpN(r.realizadas))}${_rpStat('Desde Nova', _rpN(r.desdeNova))}${_rpStat('Registradas a mano', _rpN(r.registradas))}${_rpStat('Conectadas', _rpN(r.conectadas), `<small class="rp-d">${_rpPct(r.conectadas, r.desdeNova)}% de las de Nova</small>`)}${_rpStat('Duración media', dur(r.dur_media))}</div>${r.realizadas ? '' : '<div class="rp-note" style="margin-top:12px">Aún no hay llamadas en este período. Las que hagas desde Llamadas (telefonía) o registres a mano aparecerán aquí.</div>'}`;
    } },
    c_day: { t: 'Llamadas por día', srcs: ['calls'], half: false, hd: () => _rpGran(), html: d => _rpStack([{ name: 'Llamadas', color: '#F59E0B', rows: d.porDia || [] }], _inf.gran) },
    c_list: { t: 'Últimas llamadas', srcs: ['calls'], html: d => {
      const all = [...(d.telefonia || []).map(c => ({ f: c.started_at, who: c.contacto || c.to_number || '—', cid: c.contact_id, rep: c.rep, det: (c.duracion ? Math.floor(c.duracion / 60) + ':' + String(c.duracion % 60).padStart(2, '0') : 'sin conexión') + (c.resultado ? ' · ' + c.resultado : ''), org: 'Nova' })), ...(d.manuales || []).map(c => ({ f: c.fecha, who: c.contacto || '—', cid: c.contact_id, rep: c.rep, det: String(c.nota || '').slice(0, 80), org: 'A mano' }))].sort((a, b) => new Date(b.f) - new Date(a.f)).slice(0, 60);
      return _rpTbl([['Fecha'], ['Prospecto'], ['Representante'], ['Detalle'], ['Origen']], all.map(c => `<tr ${c.cid ? `onclick="LeadManagerModule.openContactPage(${c.cid})" style="cursor:pointer"` : ''}><td>${new Date(c.f).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td><b>${esc(c.who)}</b></td><td class="ldh-dim">${esc(c.rep)}</td><td class="ldh-dim">${esc(c.det)}</td><td>${c.org}</td></tr>`));
    } },
  };
  const _RPW_GROUPS = [['Overview', ['funnel', 'class', 'ftime', 'tasks', 'channels', 'problems']], ['Campañas', ['camp_perf', 'cohorts', 'steps']], ['Actividad', ['kpi_out', 'volume', 'churn', 'capacity', 'act_email', 'act_li', 'act_wa', 'act_sms', 'act_calls']], ['Equipo', ['t_rank', 't_tasks', 't_calls', 't_cap', 't_trends', 't_matrix']], ['Llamadas', ['c_kpi', 'c_day', 'c_list']]];
  // ── Página: pestañas, filtros, cuerpo y gestor de dashboards ──
  let _infDeepDone = false;
  const _INF_ICONS = { chart: 'M18 20V10M12 20V4M6 20v-6', target: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0', users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0', mail: 'M3 5h18v14H3zM3 7l9 6 9-6', flame: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z', star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z' };
  function _infNeeds(widgets) { const need = new Set(); widgets.forEach(id => { const w = _RPW[id]; if (w && !w.srcs.some(s => need.has(s))) need.add(w.srcs[0]); }); return [...need]; }
  function _infWidgetsHtml(view) {
    const out = []; let pair = [];
    const flush = () => { if (pair.length) { out.push(pair.length > 1 ? `<div class="rd-g2">${pair.join('')}</div>` : pair[0]); pair = []; } };
    view.widgets.forEach(id => {
      const w = _RPW[id], d = _rpFirst(w.srcs); let card;
      if (!d) { const err = w.srcs.some(s => s === 'dash' ? (_inf.data || {}).error : (_rpX(s) || {}).error); card = _rpCard(id, w.t, w.tip, err ? '<div class="rd-none">No se pudo cargar este informe.</div>' : '<div class="ll-empty">Cargando…</div>'); }
      else card = _rpCard(id, w.t, w.tip, w.html(d), w.hd ? w.hd() : '');
      if (w.half) { pair.push(card); if (pair.length === 2) flush(); } else { flush(); out.push(card); }
    });
    flush(); return out.join('') || '<div class="rd-none" style="padding:40px">Esta vista aún no tiene widgets. Pulsa «Editar» y luego «Añadir widget».</div>';
  }


  // ── Visor ──
  const PRE = [['hoy', 'Hoy'], ['semana', 'Esta semana'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['mes', 'Este mes'], ['anio', 'Este año'], ['mespas', 'El mes pasado'], ['aniopas', 'El año pasado']];
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fmt = s => { const d = new Date(String(s).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : d.getDate() + ' ' + MES[d.getMonth()] + ' ' + d.getFullYear(); };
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
    document.body.innerHTML = `<div class="ip ip--msg"><header class="ip-top"><span></span><div class="ip-r">${logo()}</div></header><div class="ip-msg"><h2>${esc(titulo)}</h2><p>${esc(texto)}</p>${boton || ''}</div></div>`;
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
    return `<header class="ip-top"><h1>${esc(t.nombre)}</h1><div class="ip-r">${derecha}${logo()}</div></header>${tabsHtml()}`
      + `<div class="ip-bar">${filtrosHtml()}<span class="ip-chip">${esc(fmt(dr[0]))} → ${esc(fmt(dr[1]))}</span>${META.ocultar_prospectos ? '<span class="ip-chip ip-chip--m">Sin datos de prospectos</span>' : ''}</div>`;   // filtros y etiquetas en UNA sola fila
  }
  function pintar() {
    if (!META || BLOQ) return;
    let body = $('inf-body');
    if (!body) { document.body.innerHTML = `<div class="ip"><div id="ip-head"></div><main class="ip-card" id="inf-body"></main><footer class="ip-foot">${marca() ? 'Informe de ' + esc(marca().nombre) : 'Informe compartido desde Nova'}</footer></div>`; body = $('inf-body'); }
    const h = $('ip-head'); if (h) h.innerHTML = cabecera();
    body.innerHTML = _infWidgetsHtml({ widgets: WIDGETS });
    _rpScrollEnd();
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
    filtro(k, v) {
      if (k === 'preset') { F.preset = v === 'custom' ? '' : v; F.from = F.to = ''; }
      else if (k === 'campaign') F.campaign = parseInt(v) || 0; else if (k === 'tags') F.tags = v || '';
      _inf.ext = {}; _inf.data = null; recargar();
    },
    // Cambio de pestaña: solo se piden los datos que aún no se tienen (los filtros son los mismos en todas)
    tab(k) {
      if (!META || BLOQ || k === TAB || !(META.tabs || []).some(t => t.key === k)) return;
      TAB = k; _inf.tab = k; WIDGETS = widgetsDe(k); document.title = tabObj(k).nombre + ' · Informe';
      try { history.replaceState(null, '', location.pathname + location.search + '#' + encodeURIComponent(k)); } catch (_) {}
      pintar(); window.scrollTo(0, 0); cargar(faltan());
    },
  };
  window.addEventListener('hashchange', () => { const h = decodeURIComponent((location.hash || '').slice(1)); if (META && h) window.IP.tab(h); });

  (async function init() {
    if (!TOKEN) return pantalla('Enlace no válido', 'Revisa que el enlace esté completo.');
    try { META = await api('/public/informe/' + TOKEN); }
    catch (e) {
      if (e.status === 401 || e.status === 403) return sinAcceso(e);
      return pantalla(e.status === 404 ? 'Este informe no está disponible' : 'No se pudo abrir el informe', e.status === 404 ? 'El enlace no existe o dejó de estar compartido.' : 'Inténtalo de nuevo en unos minutos.');
    }
    const h = decodeURIComponent((location.hash || '').slice(1));
    TAB = (META.tabs || []).some(t => t.key === h) ? h : META.tab; _inf.tab = TAB;
    WIDGETS = widgetsDe(TAB);
    document.title = tabObj(TAB).nombre + ' · Informe';
    pintar();
    cargar(necesarias());
  })();
})();

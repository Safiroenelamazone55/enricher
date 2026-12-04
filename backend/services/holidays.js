'use strict';
// Festivos NACIONALES por país y AUTONÓMICOS de España. Es la única fuente de la verdad: el motor de envío los usa directamente
// y la app los recibe ya calculados (GET /api/lm/festivos), así la pantalla y el envío nunca pueden decir cosas distintas.
// No incluye festivos locales (municipales).
//
// Reglas: {mes,dia} fecha fija · {mes,dow,n} «n-ésimo día de la semana» · {mes,dow,last} el último ·
// {pascua} días respecto al domingo de Pascua · {mes,lunesHasta} último lunes hasta ese día ·
// obs:'us' (sábado → viernes, domingo → lunes) · sub (si cae en fin de semana pasa al siguiente laborable) · desde (año).

// Domingo de Pascua (calendario gregoriano).
function _pascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1));
}
function _nthWeekday(year, month1, dow, n) {
  const d = new Date(Date.UTC(year, month1 - 1, 1));
  let count = 0;
  while (true) {
    if (d.getUTCDay() === dow) { count++; if (count === n) return d; }
    d.setUTCDate(d.getUTCDate() + 1);
  }
}
function _lastWeekday(year, month1, dow) {
  const d = new Date(Date.UTC(year, month1, 0)); // último día del mes
  while (d.getUTCDay() !== dow) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

const F = (k, l, mes, dia, extra) => Object.assign({ k, l, mes, dia }, extra);
const N = (k, l, mes, dow, n) => ({ k, l, mes, dow, n });
const P = (k, l, pascua) => ({ k, l, pascua });

const CALENDARS = {
  ES: { nombre: 'España', feriados: [
    F('ano_nuevo', 'Año Nuevo', 1, 1), F('reyes', 'Epifanía del Señor (Reyes)', 1, 6), P('viernes_santo', 'Viernes Santo', -2),
    F('trabajo', 'Fiesta del Trabajo', 5, 1), F('asuncion', 'Asunción de la Virgen', 8, 15), F('hispanidad', 'Fiesta Nacional de España', 10, 12),
    F('santos', 'Todos los Santos', 11, 1), F('constitucion', 'Día de la Constitución', 12, 6), F('inmaculada', 'Inmaculada Concepción', 12, 8), F('navidad', 'Navidad', 12, 25),
  ] },
  PE: { nombre: 'Perú', feriados: [
    F('ano_nuevo', 'Año Nuevo', 1, 1), P('jueves_santo', 'Jueves Santo', -3), P('viernes_santo', 'Viernes Santo', -2), F('dia_trabajo', 'Día del Trabajo', 5, 1),
    F('arica', 'Batalla de Arica', 6, 7), F('san_pedro_pablo', 'San Pedro y San Pablo', 6, 29), F('fuerza_aerea', 'Día de la Fuerza Aérea', 7, 23),
    F('fiestas_patrias_1', 'Fiestas Patrias', 7, 28), F('fiestas_patrias_2', 'Fiestas Patrias', 7, 29), F('junin', 'Batalla de Junín', 8, 6),
    F('santa_rosa', 'Santa Rosa de Lima', 8, 30), F('combate_angamos', 'Combate de Angamos', 10, 8), F('todos_santos', 'Todos los Santos', 11, 1),
    F('inmaculada', 'Inmaculada Concepción', 12, 8), F('ayacucho', 'Batalla de Ayacucho', 12, 9), F('navidad', 'Navidad', 12, 25),
  ] },
  US: { nombre: 'Estados Unidos', feriados: [
    F('new_year', "New Year's Day", 1, 1, { obs: 'us' }), N('mlk', 'Martin Luther King Jr. Day', 1, 1, 3), N('presidents', "Presidents' Day", 2, 1, 3),
    { k: 'memorial', l: 'Memorial Day', mes: 5, dow: 1, last: true }, F('juneteenth', 'Juneteenth', 6, 19, { obs: 'us' }), F('independence', 'Independence Day', 7, 4, { obs: 'us' }),
    N('labor', 'Labor Day', 9, 1, 1), N('columbus', 'Columbus Day', 10, 1, 2), F('veterans', 'Veterans Day', 11, 11, { obs: 'us' }), N('thanksgiving', 'Thanksgiving', 11, 4, 4),
    F('christmas', 'Christmas Day', 12, 25, { obs: 'us' }),
  ] },
  MX: { nombre: 'México', feriados: [
    F('ano_nuevo', 'Año Nuevo', 1, 1), N('constitucion', 'Día de la Constitución', 2, 1, 1), N('benito_juarez', 'Natalicio de Benito Juárez', 3, 1, 3),
    F('dia_trabajo', 'Día del Trabajo', 5, 1), F('independencia', 'Día de la Independencia', 9, 16), N('revolucion', 'Día de la Revolución', 11, 1, 3), F('navidad', 'Navidad', 12, 25),
  ] },
  FR: { nombre: 'Francia', feriados: [
    F('an', "Jour de l'an", 1, 1), P('paques', 'Lundi de Pâques', 1), F('travail', 'Fête du Travail', 5, 1), F('victoire', 'Victoire 1945', 5, 8), P('ascension', 'Ascension', 39),
    P('pentecote', 'Lundi de Pentecôte', 50), F('nationale', 'Fête nationale', 7, 14), F('assomption', 'Assomption', 8, 15), F('toussaint', 'Toussaint', 11, 1), F('armistice', 'Armistice', 11, 11), F('noel', 'Noël', 12, 25),
  ] },
  GB: { nombre: 'Reino Unido', feriados: [
    F('new_year', "New Year's Day", 1, 1, { sub: true }), P('good_friday', 'Good Friday', -2), P('easter_monday', 'Easter Monday', 1), N('early_may', 'Early May bank holiday', 5, 1, 1),
    { k: 'spring', l: 'Spring bank holiday', mes: 5, dow: 1, last: true }, { k: 'summer', l: 'Summer bank holiday', mes: 8, dow: 1, last: true },
    F('christmas', 'Christmas Day', 12, 25, { sub: true }), F('boxing', 'Boxing Day', 12, 26, { sub: true }),
  ] },
  CA: { nombre: 'Canadá', feriados: [
    F('new_year', "New Year's Day", 1, 1, { sub: true }), P('good_friday', 'Good Friday', -2), { k: 'victoria', l: 'Victoria Day', mes: 5, lunesHasta: 24 },
    F('canada', 'Canada Day', 7, 1, { sub: true }), N('labour', 'Labour Day', 9, 1, 1), F('reconciliation', 'Truth and Reconciliation Day', 9, 30, { sub: true }),
    N('thanksgiving', 'Thanksgiving', 10, 1, 2), F('remembrance', 'Remembrance Day', 11, 11, { sub: true }), F('christmas', 'Christmas Day', 12, 25, { sub: true }), F('boxing', 'Boxing Day', 12, 26, { sub: true }),
  ] },
  DE: { nombre: 'Alemania', feriados: [
    F('neujahr', 'Neujahr', 1, 1), P('karfreitag', 'Karfreitag', -2), P('ostermontag', 'Ostermontag', 1), F('arbeit', 'Tag der Arbeit', 5, 1), P('himmelfahrt', 'Christi Himmelfahrt', 39),
    P('pfingstmontag', 'Pfingstmontag', 50), F('einheit', 'Tag der Deutschen Einheit', 10, 3), F('weihnacht1', '1. Weihnachtstag', 12, 25), F('weihnacht2', '2. Weihnachtstag', 12, 26),
  ] },
  AT: { nombre: 'Austria', feriados: [
    F('neujahr', 'Neujahr', 1, 1), F('dreikonige', 'Heilige Drei Könige', 1, 6), P('ostermontag', 'Ostermontag', 1), F('staatsfeiertag', 'Staatsfeiertag', 5, 1), P('himmelfahrt', 'Christi Himmelfahrt', 39),
    P('pfingstmontag', 'Pfingstmontag', 50), P('fronleichnam', 'Fronleichnam', 60), F('mariahimmelfahrt', 'Mariä Himmelfahrt', 8, 15), F('nationalfeiertag', 'Nationalfeiertag', 10, 26),
    F('allerheiligen', 'Allerheiligen', 11, 1), F('empfangnis', 'Mariä Empfängnis', 12, 8), F('christtag', 'Christtag', 12, 25), F('stefanitag', 'Stefanitag', 12, 26),
  ] },
  CH: { nombre: 'Suiza', feriados: [
    F('neujahr', 'Neujahr', 1, 1), P('karfreitag', 'Karfreitag', -2), P('ostermontag', 'Ostermontag', 1), P('auffahrt', 'Auffahrt', 39), P('pfingstmontag', 'Pfingstmontag', 50),
    F('bundesfeier', 'Bundesfeier', 8, 1), F('weihnachten', 'Weihnachten', 12, 25), F('stephanstag', 'Stephanstag', 12, 26),
  ] },
  IT: { nombre: 'Italia', feriados: [
    F('capodanno', 'Capodanno', 1, 1), F('epifania', 'Epifania', 1, 6), P('pasquetta', "Lunedì dell'Angelo", 1), F('liberazione', 'Festa della Liberazione', 4, 25), F('lavoro', 'Festa del Lavoro', 5, 1),
    F('repubblica', 'Festa della Repubblica', 6, 2), F('ferragosto', 'Ferragosto', 8, 15), F('francesco', "San Francesco d'Assisi", 10, 4, { desde: 2026 }), F('ognissanti', 'Ognissanti', 11, 1),
    F('immacolata', 'Immacolata Concezione', 12, 8), F('natale', 'Natale', 12, 25), F('stefano', 'Santo Stefano', 12, 26),
  ] },
};

// ── España: festivos de cada comunidad que NO son comunes a todo el país ──
// Fuente: BOE-A-2025-21667 (fiestas laborales 2026) y BOE-A-2026-21254 (2027). Cada otoño hay que añadir el año siguiente.
const ES_CCAA = { AN: 'Andalucía', AR: 'Aragón', AS: 'Asturias', IB: 'Illes Balears', CN: 'Canarias', CB: 'Cantabria', CM: 'Castilla-La Mancha', CL: 'Castilla y León', CT: 'Cataluña', EX: 'Extremadura',
  GA: 'Galicia', MD: 'Comunidad de Madrid', MC: 'Región de Murcia', NC: 'Navarra', PV: 'País Vasco', RI: 'La Rioja', VC: 'Comunitat Valenciana', CE: 'Ceuta', ML: 'Melilla' };
const ES_REGIONAL = {
  2026: ['02-28|Día de Andalucía|AN', '03-02|Día de les Illes Balears (lunes siguiente)|IB', '03-19|San José|GA MC NC PV VC', '03-20|Fiesta del Eid Fitr|ML', '04-02|Jueves Santo|AN AR AS IB CN CB CM CL EX GA MD MC NC PV RI CE ML',
    '04-06|Lunes de Pascua|IB CM CT NC PV RI VC', '04-23|San Jorge / Día de Aragón|AR', '04-23|Fiesta de Castilla y León|CL', '05-02|Fiesta de la Comunidad de Madrid|MD', '05-27|Fiesta del Sacrificio|CE ML', '05-30|Día de Canarias|CN',
    '06-04|Corpus Christi|CM', '06-09|Día de la Región de Murcia|MC', '06-09|Día de La Rioja|RI', '06-24|San Juan|CT GA VC', '07-25|Santiago Apóstol|GA PV', '07-28|Día de las Instituciones de Cantabria|CB', '08-05|Nuestra Señora de África|CE',
    '09-02|Día de Ceuta|CE', '09-08|Día de Asturias|AS', '09-08|Día de Extremadura|EX', '09-11|Fiesta Nacional de Cataluña|CT', '09-15|La Bien Aparecida|CB', '10-09|Día de la Comunitat Valenciana|VC',
    '11-02|Traslado de Todos los Santos|AN AR AS CN CM CL EX MD NC', '12-07|Traslado del Día de la Constitución|AN AR AS CB CL EX MD MC RI ML', '12-26|San Esteban|IB CT'],
  2027: ['03-01|Día de Andalucía (trasladado)|AN', '03-01|Día de les Illes Balears|IB', '03-10|Fiesta del Eid Fitr|ML', '03-19|San José|GA MD MC NC VC', '03-25|Jueves Santo|AN AR AS IB CN CB CM CL EX GA MD MC NC PV RI CE ML',
    '03-29|Lunes de Pascua|IB CT NC PV RI VC', '04-23|San Jorge / Día de Aragón|AR', '04-23|Fiesta de Castilla y León|CL', '05-17|Día de las Letras Gallegas|GA', '05-17|Fiesta del Sacrificio|CE ML', '05-27|Corpus Christi|CM',
    '05-31|Día de Castilla-La Mancha|CM', '06-09|Día de la Región de Murcia|MC', '06-09|Día de La Rioja|RI', '06-24|San Juan|CT', '07-28|Día de las Instituciones de Cantabria|CB', '08-05|Nuestra Señora de África|CE',
    '08-16|Traslado de la Asunción|AN AR AS CN CL MD', '09-08|Día de Asturias|AS', '09-08|Día de Extremadura|EX', '09-11|Fiesta Nacional de Cataluña|CT', '09-15|La Bien Aparecida|CB', '10-07|Aniversario del primer Gobierno Vasco|PV',
    '10-09|Día de la Comunitat Valenciana|VC', '10-11|Sustitución del 15 de agosto|EX'],
};
Object.keys(ES_CCAA).forEach(c => { CALENDARS['ES-' + c] = { nombre: ES_CCAA[c], region: c, feriados: CALENDARS.ES.feriados }; });
function _regionales(codigo, y) {
  return (ES_REGIONAL[y] || []).map(s => s.split('|')).filter(x => x[2].split(' ').includes(codigo)).map(x => ({ k: 'reg_' + x[0], l: x[1], f: y + '-' + x[0] }));
}

// País que corresponde a la zona horaria del prospecto (modo automático).
const ZONAS = {
  'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES', 'America/Lima': 'PE',
  'Europe/Paris': 'FR', 'Europe/London': 'GB', 'Europe/Berlin': 'DE', 'Europe/Busingen': 'DE', 'Europe/Vienna': 'AT', 'Europe/Zurich': 'CH', 'Europe/Rome': 'IT',
};
['New_York', 'Chicago', 'Denver', 'Phoenix', 'Los_Angeles', 'Anchorage', 'Detroit', 'Boise', 'Indiana/Indianapolis', 'Kentucky/Louisville'].forEach(z => { ZONAS['America/' + z] = 'US'; });
ZONAS['Pacific/Honolulu'] = 'US';
['Mexico_City', 'Monterrey', 'Tijuana', 'Cancun', 'Merida', 'Chihuahua', 'Hermosillo', 'Mazatlan', 'Matamoros'].forEach(z => { ZONAS['America/' + z] = 'MX'; });
['Toronto', 'Montreal', 'Vancouver', 'Edmonton', 'Winnipeg', 'Halifax', 'Regina', 'St_Johns'].forEach(z => { ZONAS['America/' + z] = 'CA'; });

const ymd = d => d.toISOString().slice(0, 10);
const _finde = d => d.getUTCDay() === 0 || d.getUTCDay() === 6;
function _regla(h, y) {
  if (h.pascua != null) { const d = _pascua(y); d.setUTCDate(d.getUTCDate() + h.pascua); return d; }
  if (h.lunesHasta) { const d = new Date(Date.UTC(y, h.mes - 1, h.lunesHasta)); while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() - 1); return d; }
  if (h.last) return _lastWeekday(y, h.mes, h.dow);
  if (h.n) return _nthWeekday(y, h.mes, h.dow, h.n);
  return new Date(Date.UTC(y, h.mes - 1, h.dia));
}
// Festivos de UN año de reglas, incluidos los días «trasladados».
function _delAno(pais, y) {
  const out = [], sust = [];
  for (const h of CALENDARS[pais].feriados) {
    if (h.desde && y < h.desde) continue;
    const d = _regla(h, y);
    out.push({ k: h.k, l: h.l, f: ymd(d) });
    if (h.obs === 'us' && _finde(d)) { const o = new Date(d); o.setUTCDate(o.getUTCDate() + (d.getUTCDay() === 6 ? -1 : 1)); out.push({ k: h.k, l: h.l + ' (observado)', f: ymd(o) }); }
    if (h.sub && _finde(d)) sust.push({ h, d });
  }
  const ocupados = new Set(out.map(x => x.f));
  for (const { h, d } of sust) {
    const o = new Date(d);
    do { o.setUTCDate(o.getUTCDate() + 1); } while (_finde(o) || ocupados.has(ymd(o)));
    ocupados.add(ymd(o)); out.push({ k: h.k, l: h.l + ' (trasladado)', f: ymd(o) });
  }
  return out;
}
const _cache = new Map();
// Festivos que caen en el año calendario `y`, ordenados: [{k, l, f:'AAAA-MM-DD'}]
function lista(pais, y) {
  if (!CALENDARS[pais]) return [];
  const key = pais + ':' + y;
  let v = _cache.get(key);
  if (!v) {
    // el observado de un Año Nuevo en sábado cae el 31 de diciembre del año anterior
    v = _delAno(pais, y).concat(_delAno(pais, y + 1)).filter(x => x.f.slice(0, 4) === String(y));
    if (CALENDARS[pais].region) v = v.concat(_regionales(CALENDARS[pais].region, y).filter(r => !v.some(x => x.f === r.f)));
    v.sort((a, b) => a.f.localeCompare(b.f));
    _cache.set(key, v);
  }
  return v;
}
// Nombre del festivo si `date` (medianoche UTC del día local) es festivo en `pais`; null si no.
function holidayOn(pais, date) {
  const f = ymd(date), h = lista(pais, date.getUTCFullYear()).find(x => x.f === f);
  return h ? h.l : null;
}
// 'auto' (según la zona horaria) · 'no' · 'ES,FR' (países elegidos)
function sanFestivos(v) {
  const s = String(v == null ? '' : v).trim();
  if (s === 'no') return 'no';
  const cods = [...new Set(s.split(',').map(x => x.trim().toUpperCase()).filter(x => CALENDARS[x]))];
  return cods.length ? cods.join(',') : 'auto';
}
const sanConteo = v => (v === 'naturales' ? 'naturales' : 'envio');
const paisDeZona = tz => ZONAS[tz] || '';
function listCalendars(desde, hasta) {
  return Object.keys(CALENDARS).map(k => {
    const fechas = [];
    for (let y = desde; y <= hasta; y++) lista(k, y).forEach(h => fechas.push([h.f, h.l]));
    return { k, nombre: CALENDARS[k].nombre, fechas };
  });
}

module.exports = { ES_CCAA, CALENDARS, ZONAS, lista, listCalendars, holidayOn, paisDeZona, sanFestivos, sanConteo };

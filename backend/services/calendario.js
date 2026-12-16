'use strict';
// Calendario de envío: días marcados + festivos + forma de contar las esperas.
// TODO lo que calcule fechas en el servidor pasa por aquí (la app tiene la misma regla en app.js → _cal).
//  · conteo 'envio' (por defecto, como Lemlist): una espera de N días son N días en los que se puede enviar.
//  · conteo 'naturales': N días de calendario y, si cae en un día sin envío, pasa al siguiente.
//  · festivos 'auto' (por defecto): los de la ubicación de la EMPRESA de cada contacto (país y, en España, comunidad);
//    si no se conoce, el país de la zona horaria de la secuencia. 'ES,FR' = países elegidos · 'no' = no se pausa.
const H = require('./holidays');
const U = require('./ubicacion');

const sanDias = v => { const s = String(v || ''); return (/^[01]{7}$/.test(s) && s.includes('1')) ? s : '1111100'; };
const ymd = d => d.toISOString().slice(0, 10);
const dia = f => new Date(f + 'T00:00:00Z');
const mas = (d, n) => { const x = new Date(d.getTime()); x.setUTCDate(x.getUTCDate() + n); return x; };
// «Hoy» en la zona horaria del prospecto, como medianoche UTC de esa fecha.
function hoyEn(tz, at) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at || new Date());
    return dia(f);
  } catch (_) { return dia(ymd(at || new Date())); }
}
// Calendarios de festivos que respeta un contacto (loc = ubicación de su empresa, ver ubicacion.js).
function paisesDe(festivos, tz, loc) {
  const v = H.sanFestivos(festivos);
  if (v === 'no') return [];
  if (v === 'auto') {
    if (loc) return H.CALENDARS[loc] ? [loc] : [];
    const p = H.paisDeZona(tz); return p ? [p] : [];
  }
  const l = v.split(','), base = String(loc || '').split('-')[0];
  return (loc && loc.includes('-') && l.includes(base)) ? l.map(p => (p === base ? loc : p)) : l;
}
// s: { send_days, festivos, conteo_dias, timezone }
function calendario(s, loc) {
  s = s || {};
  const mask = sanDias(s.send_days), tz = s.timezone || '', paises = paisesDe(s.festivos, tz, loc), conteo = H.sanConteo(s.conteo_dias);
  const feriado = d => { for (const p of paises) { const l = H.holidayOn(p, d); if (l) return { pais: p, paisNombre: H.CALENDARS[p].nombre, nombre: l }; } return null; };
  const permitido = d => mask[(d.getUTCDay() + 6) % 7] === '1' && !feriado(d);
  const rodar = d => { let x = new Date(d.getTime()); for (let i = 0; i < 60; i++) { if (permitido(x)) return x; x = mas(x, 1); } return new Date(d.getTime()); };
  // Fecha en la que toca algo que espera `gap` días desde `d`.
  const sumar = (d, gap) => {
    if (!(gap > 0)) return rodar(d);
    if (conteo === 'naturales') return rodar(mas(d, gap));
    let x = new Date(d.getTime()), n = 0;
    for (let i = 0; i < 1500 && n < gap; i++) { x = mas(x, 1); if (permitido(x)) n++; }
    return x;
  };
  // El k-ésimo (desde 0) día de envío a partir de `desde`.
  const nesimo = (desde, k) => { let x = rodar(desde); for (let i = 0; i < k; i++) x = rodar(mas(x, 1)); return x; };
  const feriadoHoy = at => (paises.length ? feriado(hoyEn(tz, at)) : null);
  return { mask, tz, paises, conteo, feriado, permitido, rodar, sumar, nesimo, feriadoHoy };
}
const SEQ = 'SELECT id, estado, send_days, festivos, conteo_dias, timezone, drip_per_day, hora_del_contacto FROM sequences WHERE id=$1';
async function deSecuencia(pool, sequenceId) {
  const { rows: [s] } = await pool.query(SEQ, [sequenceId]);
  return calendario(s);
}
async function ubicacionDe(pool, contactId) {
  if (!contactId) return '';
  const { rows: [r] } = await pool.query(`SELECT ${U.CAMPOS} FROM lm_contacts uk LEFT JOIN lm_companies uco ON uco.id=uk.company_id WHERE uk.id=$1`, [contactId]);
  return U.locDe(r);
}
async function deContacto(pool, sequenceId, contactId) {
  const { rows: [s] } = await pool.query(SEQ, [sequenceId]);
  const zona = s && s.hora_del_contacto && contactId ? await require('./horaContacto').zonaDe(pool, contactId) : '';
  return calendario(zona ? Object.assign({}, s, { timezone: zona }) : s, await ubicacionDe(pool, contactId));
}
// Inscripciones de secuencias activas, cada una con su calendario.
async function _inscritos(pool, extra, params) {
  const { rows } = await pool.query(`SELECT cs.id, cs.user_id, cs.contact_id, cs.sequence_id, cs.paso, cs.next_action_at, s.send_days, s.festivos, s.conteo_dias, s.timezone, ${U.CAMPOS}
      FROM lm_contact_sequences cs JOIN sequences s ON s.id=cs.sequence_id AND s.estado='activa'
      JOIN lm_contacts uk ON uk.id=cs.contact_id LEFT JOIN lm_companies uco ON uco.id=uk.company_id
     WHERE cs.estado='activo' ${extra || ''}`, params || []);
  const memo = new Map();
  return rows.map(r => {
    const loc = U.locDe(r), k = r.sequence_id + '|' + loc;
    if (!memo.has(k)) memo.set(k, calendario(r, loc));
    return Object.assign(r, { loc, cal: memo.get(k) });
  });
}
// Quién está HOY de fiesta (según su empresa).
async function enFiestaHoy(pool) {
  return (await _inscritos(pool, "AND s.festivos <> 'no'")).filter(r => r.cal.feriadoHoy());
}
// A quien le tocaba algo hoy y está de fiesta se le pasa al siguiente día en que trabaja.
async function aplazarFestivos(pool, lista) {
  const ahora = Date.now(), ids = [], cuando = [];
  for (const r of lista) {
    if (r.next_action_at && new Date(r.next_action_at).getTime() > ahora) continue;
    const d = r.cal.rodar(mas(hoyEn(r.cal.tz), 1)); d.setUTCHours(5);
    ids.push(r.id); cuando.push(d.toISOString());
  }
  if (ids.length) await pool.query('UPDATE lm_contact_sequences cs SET next_action_at=t.d::timestamptz FROM unnest($1::int[], $2::text[]) AS t(id, d) WHERE cs.id=t.id', [ids, cuando]);
  return ids.length;
}
// Recoloca las tandas AÚN SIN EMPEZAR: cada día se llena con los siguientes de la cola que ESE día trabajan, respetando cuántos
// entraban por día. Quien está de fiesta espera y entra en el siguiente día; los de otras zonas ocupan su sitio.
// filas: [{ id, f:'AAAA-MM-DD', cal }] ya ordenadas por (f, id). Devuelve solo las que cambian: Map id → fecha.
function recolocar(filas, mask, drip) {
  const cambios = new Map();
  if (!filas.some(r => r.cal.feriado(dia(r.f)))) return cambios;
  const cupo = new Map(); filas.forEach(r => cupo.set(r.f, (cupo.get(r.f) || 0) + 1));
  const cola = filas.slice(), base = calendario({ send_days: mask, festivos: 'no' });
  let d = dia(filas[0].f);
  for (let i = 0; i < 1500 && cola.length; i++, d = mas(d, 1)) {
    const f = ymd(d), propio = cupo.get(f) || 0, atrasados = cola.length && cola[0].f < f;
    if (!propio && (!atrasados || !base.permitido(d))) continue;
    let libres = propio || (drip > 0 ? drip : Infinity);
    for (let j = 0; j < cola.length && libres > 0;) {
      const r = cola[j];
      if (!propio && r.f >= f) break;                 // un día sin tanda propia solo recoge a los desplazados
      if (r.f !== f && !r.cal.permitido(d)) { j++; continue; }
      if (r.f === f && r.cal.feriado(d)) { j++; continue; }
      if (r.f !== f) cambios.set(r.id, f);
      cola.splice(j, 1); libres--;
    }
  }
  return cambios;
}
async function replanInicios(pool, sequenceId) {
  const { rows: [s] } = await pool.query(SEQ, [sequenceId]);
  if (!s || H.sanFestivos(s.festivos) === 'no') return 0;
  const hoy = ymd(hoyEn(s.timezone));
  const cargar = async sql => (await pool.query(sql, [sequenceId, hoy])).rows.map(r => ({ id: r.id, f: r.f, cal: calendario(s, U.locDe(r)) }));
  let n = 0;
  const a = recolocar(await cargar(`SELECT cs.id, cs.start_date::text AS f, ${U.CAMPOS} FROM lm_contact_sequences cs JOIN lm_contacts uk ON uk.id=cs.contact_id LEFT JOIN lm_companies uco ON uco.id=uk.company_id
      WHERE cs.sequence_id=$1 AND cs.estado='activo' AND cs.paso=1 AND cs.paso_date IS NULL AND cs.start_date >= $2::date ORDER BY cs.start_date, cs.id`), s.send_days, s.drip_per_day);
  if (a.size) {
    await pool.query('UPDATE lm_contact_sequences cs SET start_date=t.f::date, next_action_at=t.f::timestamptz FROM unnest($1::int[], $2::text[]) AS t(id, f) WHERE cs.id=t.id', [[...a.keys()], [...a.values()]]);
    n += a.size;
  }
  const b = recolocar(await cargar(`SELECT cs.id, cs.due_date::text AS f, uco.pais AS uco_pais, uco.region AS uco_region, uco.ciudad AS uco_ciudad FROM lm_company_sequences cs LEFT JOIN lm_companies uco ON uco.id=cs.company_id
      WHERE cs.sequence_id=$1 AND cs.estado='pendiente' AND cs.due_date >= $2::date ORDER BY cs.due_date, cs.id`), s.send_days, s.drip_per_day);
  if (b.size) {
    await pool.query('UPDATE lm_company_sequences cs SET due_date=t.f::date FROM unnest($1::int[], $2::text[]) AS t(id, f) WHERE cs.id=t.id', [[...b.keys()], [...b.values()]]);
    n += b.size;
  }
  return n;
}
// Para los avisos de la app: cuántos contactos tiene cada secuencia activa y, por día (hoy + 7), cuántos descansan y dónde.
async function resumen(pool, userId) {
  const todos = await _inscritos(pool, "AND cs.user_id=$1 AND s.festivos <> 'no'", [userId]);
  const totales = {}, g = new Map();
  for (const r of todos) {
    totales[r.sequence_id] = (totales[r.sequence_id] || 0) + 1;
    const hoy = hoyEn(r.cal.tz);
    for (let i = 0; i <= 7; i++) {
      const d = mas(hoy, i);
      if (r.cal.mask[(d.getUTCDay() + 6) % 7] !== '1') continue;
      const f = r.cal.feriado(d); if (!f) continue;
      // Un festivo de todo el país se nombra por el país, no por cada comunidad.
      const base = f.pais.split('-')[0], nac = base !== f.pais ? H.holidayOn(base, d) : null;
      const zona = nac ? H.CALENDARS[base].nombre : f.paisNombre, nombre = nac || f.nombre;
      const k = r.sequence_id + '|' + ymd(d);
      let x = g.get(k); if (!x) g.set(k, x = { sequence_id: r.sequence_id, fecha: ymd(d), hoy: i === 0, contactos: 0, zonas: {}, nombres: {}, reanuda: '' });
      x.contactos++; x.zonas[zona] = (x.zonas[zona] || 0) + 1; x.nombres[nombre] = (x.nombres[nombre] || 0) + 1;
      const vuelve = ymd(r.cal.rodar(mas(d, 1)));
      if (!x.reanuda || vuelve < x.reanuda) x.reanuda = vuelve;
    }
  }
  const orden = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const dias = [...g.values()].map(x => Object.assign(x, { total: totales[x.sequence_id], zonas: orden(x.zonas), nombres: orden(x.nombres) })).sort((a, b) => a.fecha.localeCompare(b.fecha));
  return { totales, dias };
}

module.exports = { calendario, deSecuencia, deContacto, ubicacionDe, enFiestaHoy, aplazarFestivos, recolocar, replanInicios, correrInicios: replanInicios, resumen, paisesDe, hoyEn, sanDias };

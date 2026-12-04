'use strict';
// Calendario de envío de una secuencia: días marcados + festivos + forma de contar las esperas.
// TODO lo que calcule fechas en el servidor pasa por aquí (la app tiene la misma regla en app.js → _seqCal).
//  · conteo 'envio' (por defecto, como Lemlist): una espera de N días son N días en los que se puede enviar.
//  · conteo 'naturales': N días de calendario y, si cae en un día sin envío, pasa al siguiente.
const H = require('./holidays');

const sanDias = v => { const s = String(v || ''); return (/^[01]{7}$/.test(s) && s.includes('1')) ? s : '1111100'; };
const ymd = d => d.toISOString().slice(0, 10);
const mas = (d, n) => { const x = new Date(d.getTime()); x.setUTCDate(x.getUTCDate() + n); return x; };
// «Hoy» en la zona horaria del prospecto, como medianoche UTC de esa fecha.
function hoyEn(tz, at) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at || new Date());
    return new Date(f + 'T00:00:00Z');
  } catch (_) { return new Date(ymd(at || new Date()) + 'T00:00:00Z'); }
}
// Países cuyos festivos respeta la secuencia.
function paisesDe(festivos, tz) {
  const v = H.sanFestivos(festivos);
  if (v === 'no') return [];
  if (v === 'auto') { const p = H.paisDeZona(tz); return p ? [p] : []; }
  return v.split(',');
}
// s: { send_days, festivos, conteo_dias, timezone }
function calendario(s) {
  s = s || {};
  const mask = sanDias(s.send_days), tz = s.timezone || '', paises = paisesDe(s.festivos, tz), conteo = H.sanConteo(s.conteo_dias);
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
async function deSecuencia(pool, sequenceId) {
  const { rows: [s] } = await pool.query('SELECT send_days, festivos, conteo_dias, timezone FROM sequences WHERE id=$1', [sequenceId]);
  return calendario(s);
}
// Fechas de arranque YA repartidas (quien no ha empezado) que caen en festivo: se corren hacia adelante conservando las
// tandas del arranque escalonado. Nunca adelanta a nadie.
async function correrInicios(pool, sequenceId) {
  const { rows: [s] } = await pool.query('SELECT send_days, festivos, conteo_dias, timezone FROM sequences WHERE id=$1', [sequenceId]);
  if (!s) return 0;
  const cal = calendario(s), hoy = ymd(hoyEn(cal.tz));
  const plan = fechas => {
    const m = new Map(); let prev = null;
    for (const f of fechas) {
      let d = new Date(f + 'T00:00:00Z');
      if (prev && d <= prev) d = mas(prev, 1);
      d = cal.rodar(d); prev = d;
      if (ymd(d) !== f) m.set(f, ymd(d));
    }
    return m;
  };
  let n = 0;
  const { rows: a } = await pool.query(`SELECT DISTINCT start_date::text AS f FROM lm_contact_sequences WHERE sequence_id=$1 AND estado='activo' AND paso=1 AND start_date >= $2::date ORDER BY 1`, [sequenceId, hoy]);
  const ma = plan(a.map(x => x.f));
  if (ma.size) {
    const r = await pool.query(`UPDATE lm_contact_sequences cs SET start_date=t.nueva::date, next_action_at=t.nueva::timestamptz
        FROM unnest($2::text[], $3::text[]) AS t(vieja, nueva) WHERE cs.sequence_id=$1 AND cs.estado='activo' AND cs.paso=1 AND cs.start_date = t.vieja::date`, [sequenceId, [...ma.keys()], [...ma.values()]]);
    n += r.rowCount;
  }
  const { rows: b } = await pool.query(`SELECT DISTINCT due_date::text AS f FROM lm_company_sequences WHERE sequence_id=$1 AND estado='pendiente' AND due_date >= $2::date ORDER BY 1`, [sequenceId, hoy]);
  const mb = plan(b.map(x => x.f));
  if (mb.size) {
    const r = await pool.query(`UPDATE lm_company_sequences cs SET due_date=t.nueva::date
        FROM unnest($2::text[], $3::text[]) AS t(vieja, nueva) WHERE cs.sequence_id=$1 AND cs.estado='pendiente' AND cs.due_date = t.vieja::date`, [sequenceId, [...mb.keys()], [...mb.values()]]);
    n += r.rowCount;
  }
  return n;
}

module.exports = { calendario, deSecuencia, correrInicios, paisesDe, hoyEn, sanDias };

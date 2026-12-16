'use strict';
// «Enviar en la hora de cada contacto» (sequences.hora_del_contacto): la ventana horaria, el fin de semana, los días de cadencia y los
// festivos se miran en la zona de CADA persona (país y ciudad del contacto; si faltan, los de su empresa).
// Sin zona conocida no cambia nada: manda la zona de la secuencia.
const { resolveTz } = require('./tzResolve');
const U = require('./ubicacion');
const calendario = require('./calendario');

// Países con varias zonas donde la ciudad afina la hora. En el resto manda el país (un «Santiago» de España no es Chile).
const CIUDAD_AFINA = new Set(['America/New_York', 'America/Toronto', 'America/Mexico_City', 'America/Sao_Paulo', 'Australia/Sydney']);
function zonaDeLugar(pais, ciudad) {
  const p = resolveTz(pais), c = resolveTz(ciudad);
  if (p && c && CIUDAD_AFINA.has(p) && c.split('/')[0] === p.split('/')[0]) return c;
  return p || c;
}
// r: { pais, ciudad (contacto) · uco_pais, uco_ciudad (empresa) }
const zonaDeFila = r => (r ? zonaDeLugar(r.pais, r.ciudad) || zonaDeLugar(r.uco_pais, r.uco_ciudad) : '');
async function zonaDe(pool, contactId) {
  const { rows: [r] } = await pool.query(`SELECT ${U.CAMPOS} FROM lm_contacts uk LEFT JOIN lm_companies uco ON uco.id=uk.company_id WHERE uk.id=$1`, [contactId]);
  return zonaDeFila(r);
}

const DIAS = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
function abierta(zona, cfg, cal, at) {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: zona, hour: 'numeric', hour12: false, weekday: 'short' }).formatToParts(at);
  const hora = parseInt(partes.find(x => x.type === 'hour').value, 10) % 24, wd = DIAS[partes.find(x => x.type === 'weekday').value];
  if (hora < (cfg.window_start ?? 9) || hora >= (cfg.window_end ?? 18)) return false;
  if (wd >= 5 && !cfg.send_weekends) return false;
  return cal.mask[wd] === '1' && !cal.feriadoHoy(at);
}
// Primer cuarto de hora en el que a esa persona se le puede escribir (null si no hay ninguno en tres semanas).
function proximaApertura(zona, cfg, cal, desde) {
  const PASO = 15 * 60000;
  let t = Math.ceil(desde.getTime() / PASO) * PASO;
  for (let i = 0; i < 21 * 96; i++, t += PASO) if (abierta(zona, cfg, cal, new Date(t))) return new Date(t);
  return null;
}
// A quien ya le toca un email pero está fuera de su horario se le aplaza, de una vez, hasta que abra el suyo.
// Así el motor solo elige a quien se le puede escribir ahora y nadie tapa la cola de los demás.
async function acomodar(pool, ahora = new Date()) {
  const { rows } = await pool.query(`
    SELECT cs.id, s.send_days, s.festivos, cfg.window_start, cfg.window_end, cfg.send_weekends, ${U.CAMPOS}
      FROM lm_contact_sequences cs
      JOIN sequences s ON s.id=cs.sequence_id AND s.estado='activa' AND s.hora_del_contacto AND s.send_mode IN ('auto','preaprobado')
      JOIN lm_contacts uk ON uk.id=cs.contact_id
      LEFT JOIN lm_companies uco ON uco.id=uk.company_id
      LEFT JOIN lm_send_settings cfg ON cfg.user_id=cs.user_id
      JOIN LATERAL (SELECT ss.canal FROM sequence_steps ss WHERE ss.sequence_id=cs.sequence_id
                     ORDER BY ss.dia, ss.orden, ss.id OFFSET GREATEST(cs.paso-1,0) LIMIT 1) cur ON cur.canal='email'
     WHERE cs.estado='activo' AND (cs.next_action_at IS NULL OR cs.next_action_at <= $1)`, [ahora.toISOString()]);
  let n = 0;
  for (const r of rows) {
    const zona = zonaDeFila(r);
    if (!zona) continue;
    const cal = calendario.calendario({ send_days: r.send_days, festivos: r.festivos, timezone: zona }, U.locDe(r));
    if (abierta(zona, r, cal, ahora)) continue;
    const t = proximaApertura(zona, r, cal, ahora);
    if (!t) continue;
    await pool.query('UPDATE lm_contact_sequences SET next_action_at=$1 WHERE id=$2', [t.toISOString(), r.id]);
    n++;
  }
  return n;
}

module.exports = { zonaDeLugar, zonaDeFila, zonaDe, abierta, proximaApertura, acomodar };

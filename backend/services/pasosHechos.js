// Qué pasos ejecutó de verdad cada contacto de una secuencia.
// Estar «más adelante» no basta: un contacto puede haber SALTADO pasos (aceptó la conexión y pasó a otra rama,
// no cumplía una condición, no tenía email…). Un paso cuenta como hecho solo si quedó registro de que se ejecutó.
const SQL = `
WITH pasos AS (
  SELECT id, canal, COALESCE(titulo, '') AS titulo, ROW_NUMBER() OVER (ORDER BY dia, orden, id)::int AS n FROM sequence_steps WHERE sequence_id = $1
), ins AS (
  SELECT contact_id, created_at FROM lm_contact_sequences WHERE sequence_id = $1
)
SELECT m.contact_id, m.step_id, m.sent_at AS fecha FROM lm_messages m
 WHERE m.sequence_id = $1 AND m.step_id IS NOT NULL AND m.estado IN ('sent','bounced','replied')
UNION
SELECT l.contact_id, l.step_id, l.done_at AS fecha FROM li_actions l
 WHERE l.sequence_id = $1 AND l.step_id IS NOT NULL AND l.estado = 'done'
UNION
SELECT a.contact_id, p.id, a.fecha FROM ins
  JOIN activities a ON a.contact_id = ins.contact_id AND a.estado = 'hecha' AND a.fecha >= ins.created_at - INTERVAL '2 days'
  JOIN pasos p ON a.nota ~ ('^(\[[^]]*\] )?Paso ' || p.n || '(:| ·|$)')
 WHERE a.nota NOT ILIKE '%omitid%'
   AND (COALESCE(a.canal, '') = p.canal
     OR (p.canal = 'email'    AND a.tipo = 'email_enviado')
     OR (p.canal = 'linkedin' AND a.tipo = 'linkedin_msg')
     OR (p.canal = 'call'     AND a.tipo = 'llamada')
     OR (p.canal = 'whatsapp' AND a.tipo IN ('nota','llamada') AND COALESCE(a.canal, '') IN ('', 'whatsapp_mensaje', 'whatsapp_llamada'))
     OR (p.canal = 'task'     AND a.tipo = 'nota')
     OR (p.titulo <> '' AND strpos(a.nota, 'Paso ' || p.n || ': ' || p.titulo) > 0)
     -- Formato antiguo: todo se guardaba como «email_enviado». Solo vale si no hay otra secuencia de la que pueda venir.
     OR (p.canal = 'linkedin' AND a.tipo = 'email_enviado' AND COALESCE(a.canal, '') = ''
         AND NOT EXISTS (SELECT 1 FROM lm_contact_sequences o WHERE o.contact_id = a.contact_id AND o.sequence_id <> $1)))`;

// Map contact_id → Set(step_id). En `.eventos` van las ejecuciones con su fecha.
async function pasosHechos(pool, sequenceId) {
  const { rows } = await pool.query(SQL, [sequenceId]);
  const m = new Map(); m.eventos = rows;
  for (const r of rows) { if (!m.has(r.contact_id)) m.set(r.contact_id, new Set()); m.get(r.contact_id).add(r.step_id); }
  return m;
}

module.exports = { pasosHechos, SQL };

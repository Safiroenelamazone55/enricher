'use strict';
// Definiciones ÚNICAS de qué significa cada cifra. Las usan el rendimiento de la secuencia, el panel, Informes,
// el portal del cliente, los enlaces compartidos y los correos: si una definición cambia, cambia aquí.
//
//  · RESPUESTA     la persona contestó de verdad (mensaje directo de LinkedIn, email, WhatsApp, llamada) o agendó reunión.
//  · ACEPTACIÓN    aceptó la invitación de LinkedIn (lm_contacts.li_aceptado_at). NO es una respuesta.
//  · INTERACCIÓN   dio like o contestó un comentario, visitó tu perfil, te siguió, hizo clic o aceptó. NO es una respuesta.
//  · INTERRUMPIDO  la secuencia se detuvo por la persona o por un resultado. Una pausa por un dato que falta, o una
//                  pausa tuya, NO es una interrupción: el prospecto está «en espera» y puede seguir.
const { AUTO_LI } = require('./touchSql');

// Una marca deshecha o corregida se guarda como 'respuesta_anulada' / 'reunion_anulada': queda en el historial y no cuenta.
const RESPUESTA = (a = 'a') => `(${a}.tipo='respuesta' OR (${a}.tipo='reunion' AND ${a}.estado='hecha'))`;
const INTERACCION = (a = 'a') => `(${a}.tipo='interaccion' OR (${a}.tipo='nota' AND ${a}.canal='linkedin' AND ${a}.nota ~ '^(Interactuó contigo|Visitó tu perfil|Empezó a seguirte)'))`;
const EV_INTERESADO = (a = 'a') => `(${a}.tipo='disposition_change' AND ${a}.nota ~ '→ (Interesado|Reunión agendada)[[:space:]]*$')`;
// Salida de la secuencia por la persona o por un resultado (las pausas técnicas no son abandono)
const EV_ABANDONO = (a = 'a') => `((${a}.tipo='pausa_secuencia' AND ${a}.nota ~* '(respuesta recibida|se dio de baja)') OR (${a}.tipo='disposition_change' AND ${a}.nota ~ '→ (No interesado|No contactar|No califica)'))`;

// Acción nuestra hacia el prospecto (lo que hace que cuente como «contactado»)
const TOQUE = (a = 'a') => `(${a}.estado='hecha' AND (${a}.tipo IN ('email_enviado','linkedin_msg','linkedin_connect','linkedin_visita','llamada') OR ${a}.tipo LIKE 'linkedin%' OR (${a}.tipo='email' AND ${a}.nota NOT LIKE '[Inbox] Respuesta%' AND ${a}.nota NOT LIKE 'Solicitud de admin%') OR ${AUTO_LI.replace(/\ba\./g, a + '.')} OR (${a}.tipo='nota' AND ${a}.nota ~ '^Paso [0-9]')))`;

// Condición para atribuir un evento a UNA inscripción `i` (contact_id, sequence_id, created_at): ocurrió desde que entró
// en esa secuencia y no entró DESPUÉS en otra antes del evento. Dos altas hechas a la vez (menos de un día) comparten el
// evento: no hay forma de saber cuál lo provocó y es peor perderlo.
const DE_LA_SECUENCIA = (a = 'a', i = 'i') => `(${a}.contact_id=${i}.contact_id AND ${a}.fecha >= date_trunc('day', ${i}.created_at) AND NOT EXISTS (SELECT 1 FROM lm_contact_sequences o WHERE o.contact_id=${i}.contact_id AND o.sequence_id<>${i}.sequence_id AND o.created_at > ${i}.created_at + interval '1 day' AND o.created_at <= ${a}.fecha))`;

// ── De qué paso es una acción «Paso N …» ──
// La posición N solo tiene sentido dentro de la secuencia en la que estaba el contacto CUANDO se hizo la acción: se toma la
// inscripción más reciente anterior a esa fecha (si no queda ninguna, la primera posterior). Antes se usaba la última
// secuencia del contacto y una llamada antigua podía contarse como invitación de LinkedIn.
const _VIG = `cs.created_at < a.fecha + interval '1 day'`;
const PASO = (cols, extra = '') => `SELECT ${cols} FROM lm_contact_sequences cs JOIN sequence_steps st ON st.sequence_id=cs.sequence_id WHERE cs.contact_id=a.contact_id${extra} ORDER BY (${_VIG}) DESC, (CASE WHEN ${_VIG} THEN cs.created_at END) DESC NULLS LAST, cs.created_at, cs.id DESC, st.dia, st.orden, st.id OFFSET (substring(a.nota from '^Paso ([0-9]+)')::int - 1) LIMIT 1`;

// ── Pausas ──
const _INTERRUMPE = /^(reply_received|respondio|reunion_agendada|clic_en_enlace|opt_out|excluida|disposition_.+)$/;
function esInterrumpido(e) {
  const r = String(e.paused_reason || '');
  if (e.estado === 'respondido') return true;
  if (e.estado === 'pausado') return _INTERRUMPE.test(r);
  return e.estado === 'terminado' && !!e.disposition;
}
const _ESPERA = {
  sin_email: 'Falta el email', dato_falta_email: 'Falta el email', email_invalido: 'Email no válido o rebotado', email_rebotado: 'Email no válido o rebotado',
  dato_falta_linkedin: 'Falta el LinkedIn', linkedin_sin_url: 'Falta el LinkedIn', dato_dato_incorrecto: 'Dato por corregir', variables_vacias: 'Faltan datos para el mensaje',
  linkedin_sin_texto: 'Falta el texto del mensaje', linkedin_nota_larga: 'Nota de invitación muy larga', paso_sin_mensaje: 'Falta el texto del mensaje', sin_traduccion: 'Falta la traducción',
  esperando_aceptacion: 'Esperando que acepte la invitación', espera_envio_wa: 'Esperando el envío de WhatsApp', rotacion_empresa: 'En turno (otro contacto de la empresa)', pausada_manual: 'Pausa manual',
};
// Motivo legible si la inscripción está en espera (pausada sin ser interrupción); null si no lo está.
function motivoEspera(e) {
  if (e.estado !== 'pausado' || esInterrumpido(e)) return null;
  return _ESPERA[String(e.paused_reason || '')] || 'En pausa';
}

// ── Lo que se ve en la bandeja de LinkedIn no siempre es una respuesta ──
// Una reacción a tu mensaje o un aviso de que aceptó la conexión aparecen como «último mensaje de la otra persona».
function clasificaMensajeLi(extracto) {
  const t = String(extracto || '').replace(/\s+/g, ' ').trim();
  const cuerpo = t.replace(/^[^:«"]{1,60}:\s+/, '');
  if (/(accepted your (invitation|connection request)|acept[oó] tu (invitaci[oó]n|solicitud)|is now a connection|you are now connected|ahora es(t[aá])? (un |tu )?contacto|ahora est[aá](is|n) conectados|ahora est[aá]n en contacto)/i.test(t)) return 'aceptacion';
  if (/(reacted .{0,12}(to )?(your|a) message|reaccion[oó] .{0,20}(a )?(tu|un) mensaje|ha reaccionado .{0,20}mensaje|liked your message|le gust[oó] tu mensaje)/i.test(t)) return 'interaccion';
  if (/^[\p{Extended_Pictographic}️‍\u{1F3FB}-\u{1F3FF}\s]+$/u.test(cuerpo)) return 'interaccion';   // solo un emoji
  return 'respuesta';
}

module.exports = { PASO, RESPUESTA, INTERACCION, EV_INTERESADO, EV_ABANDONO, TOQUE, DE_LA_SECUENCIA, esInterrumpido, motivoEspera, clasificaMensajeLi };

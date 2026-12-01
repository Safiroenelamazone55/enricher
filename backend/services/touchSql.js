'use strict';
// Definición ÚNICA, en SQL, de las acciones que hace SOLA la extensión de LinkedIn (FLOW): visitas, invitaciones, mensajes, InMail, seguir, reaccionar, comentar.
// Cada una queda en `activities` como nota de LinkedIn que termina en «(automático, extensión)» (ver `nota()` en linkedinExt.js).
// Todo lugar que cuente «contactados», «invitaciones» o «actividad» tiene que incluirla: antes el dashboard, el funnel y el portal del cliente la dejaban fuera
// y los números salían más bajos que los reales (p. ej. 67 contactados en el funnel frente a 112 reales).
const AUTO_LI = `(a.tipo='nota' AND a.canal='linkedin' AND a.nota ~ '\\(automático, extensión\\)[[:space:]]*$')`;
module.exports = { AUTO_LI };

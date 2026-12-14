// Cada contacto guarda «en qué número de paso va». Al añadir, borrar o reordenar pasos ese número
// pasaba a señalar OTRO paso (se saltaban el primer email y recibían el «Re:»). Aquí se mueve a la
// persona junto con su paso: queda en el primero que todavía no había hecho.
function mapaPasos(antes, despues) {
  const movs = [];
  if (antes.join() === despues.join()) return movs;
  // Quien está en el paso 1 no ha hecho nada: empieza por el primero que haya ahora.
  for (let p = 2; p <= antes.length; p++) {
    const pendientes = new Set(antes.slice(p - 1));
    const n = despues.findIndex(id => pendientes.has(id)) + 1 || despues.length + 1;
    if (n !== p) movs.push([p, n]);
  }
  return movs;
}

async function conPasosEstables(pool, seqId, cambiar) {
  const ids = async () => (await pool.query(
    'SELECT id FROM sequence_steps WHERE sequence_id=$1 ORDER BY dia ASC, orden ASC, id ASC', [seqId])).rows.map(r => r.id);
  const antes = await ids();
  const salida = await cambiar();
  const movs = mapaPasos(antes, await ids());
  if (movs.length) {
    // Una sola sentencia: así un movimiento no vuelve a mover al que acaba de llegar.
    const r = await pool.query(
      `UPDATE lm_contact_sequences cs SET paso = m.nuevo
         FROM unnest($2::int[], $3::int[]) AS m(viejo, nuevo)
        WHERE cs.sequence_id = $1 AND cs.paso = m.viejo AND cs.estado <> 'terminado'`,
      [seqId, movs.map(m => m[0]), movs.map(m => m[1])]);
    if (r.rowCount) console.log(`[pasos] secuencia ${seqId}: ${r.rowCount} contacto(s) siguen en su mismo paso tras el cambio`);
  }
  return salida;
}

module.exports = { mapaPasos, conPasosEstables };

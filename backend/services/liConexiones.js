// Contactos sin enlace de perfil (/in/) guardado, p. ej. solo el de Sales Navigator: se reconocen por nombre en la lista de conexiones.
// Solo cuando no hay duda: nombre y apellido, una sola persona con ese nombre en la lista y en los contactos del cliente, y con fecha de conexión.
module.exports = function emparejaPorNombre(lista, contactos, normNombre) {
  const agrupar = (filas, nombreDe) => filas.reduce((m, f) => { const n = normNombre(nombreDe(f)); if (n.includes(' ')) m.set(n, (m.get(n) || []).concat(f)); return m; }, new Map());
  const conexiones = agrupar(lista, c => c && c.nombre);
  const out = new Map();   // id del contacto -> fecha en que se conectaron
  for (const [n, ks] of agrupar(contactos, k => [k.nombre, k.apellido].join(' '))) {
    const cs = conexiones.get(n);
    if (ks.length !== 1 || !cs || cs.length !== 1) continue;
    if (/\/in\//i.test(ks[0].linkedin || '') || !/^\d{4}-\d{2}-\d{2}$/.test(String(cs[0].fecha || ''))) continue;
    out.set(ks[0].id, cs[0].fecha);
  }
  return out;
};

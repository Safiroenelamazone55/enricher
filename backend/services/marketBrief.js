'use strict';
// «Mercado y público» de una secuencia o campaña: a quién se apuntó (mercado, ICP, cargos, criterios por tier de la Cantera),
// qué hay de verdad en la lista (zonas, cargos, sectores, tamaños) y las empresas ya trabajadas, para armar las listas nuevas.
const int = v => parseInt(v, 10) || 0;
const T = v => String(v == null ? '' : v).trim();

// Cuenta valores sin distinguir mayúsculas y deja la forma más usada.
function contar(filas, campo, max) {
  const m = new Map();
  for (const f of filas) {
    const v = T(f[campo]); if (!v || /^(n\/a|-)$/i.test(v)) continue;
    const k = v.toLowerCase(), x = m.get(k) || { v, n: 0 }; x.n++; m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.v.localeCompare(b.v)).slice(0, max || 15);
}

async function armar(pool, uid, { sequenceId, campaignId }) {
  const SEQ = 'SELECT id, nombre, campaign_id, outbound_client_id, mercado, icp, objetivo, notas, target_role_1, target_role_2, starts_on::text AS starts_on FROM sequences WHERE user_id=$1';
  let seqs, camp = null;
  if (sequenceId) seqs = (await pool.query(SEQ + ' AND id=$2', [uid, sequenceId])).rows;
  if (campaignId || (seqs && seqs[0] && seqs[0].campaign_id)) {
    camp = (await pool.query('SELECT id, nombre, outbound_client_id, mercado, icp, objetivo, notas FROM campaigns WHERE user_id=$1 AND id=$2', [uid, campaignId || seqs[0].campaign_id])).rows[0] || null;
  }
  if (!sequenceId) {
    if (!camp) return null;
    seqs = (await pool.query(SEQ + ' AND campaign_id=$2 ORDER BY nombre', [uid, camp.id])).rows;
  }
  if (!seqs || (sequenceId && !seqs.length)) return null;
  const clientId = (camp && camp.outbound_client_id) || (seqs[0] && seqs[0].outbound_client_id) || 0;
  const cliente = clientId ? T(((await pool.query('SELECT nombre FROM outbound_clients WHERE user_id=$1 AND id=$2', [uid, clientId])).rows[0] || {}).nombre) : '';

  const ids = seqs.map(s => s.id);
  const { rows: filas } = ids.length ? await pool.query(
    `SELECT cs.sequence_id, k.id AS contacto, k.cargo, k.idioma, co.id AS empresa, COALESCE(NULLIF(co.nombre,''), k.empresa_nombre) AS empresa_nombre,
            co.website, co.dominio, co.pais, co.region, co.ciudad, co.industria, co.tamano, co.target_tier
       FROM lm_contact_sequences cs
       JOIN lm_contacts k ON k.id=cs.contact_id AND k.user_id=$1
       LEFT JOIN lm_companies co ON co.id=k.company_id
      WHERE cs.sequence_id = ANY($2::int[])`, [uid, ids]) : { rows: [] };

  const unicos = (arr, campo) => { const vistos = new Set(); return arr.filter(f => { const k = f[campo]; if (k == null) return true; if (vistos.has(k)) return false; vistos.add(k); return true; }); };
  const contactos = unicos(filas, 'contacto'), empresas = unicos(contactos.filter(f => f.empresa != null), 'empresa');

  const porSecuencia = seqs.map(s => {
    const suyas = filas.filter(f => f.sequence_id === s.id), emp = unicos(suyas.filter(f => f.empresa != null), 'empresa');
    return { id: s.id, nombre: s.nombre, contactos: unicos(suyas, 'contacto').length, empresas: emp.length, tiers: contar(emp, 'target_tier', 6), inicio: s.starts_on || '' };
  });

  // Criterios con los que se calificaron las empresas (Cantera de esta campaña; si no hay, las del cliente).
  let cantera = [];
  if (clientId) {
    const { rows } = await pool.query(
      `SELECT nombre, campaign_id, tiers, reglas_buyer FROM cantera_batches WHERE user_id=$1 AND outbound_client_id=$2 ORDER BY updated_at DESC`, [uid, clientId])
      .catch(() => ({ rows: [] }));
    const deCampana = camp ? rows.filter(r => r.campaign_id === camp.id) : [];
    const usar = (deCampana.length ? deCampana : rows).find(r => Array.isArray(r.tiers) && r.tiers.some(t => T(t.criterio)));
    if (usar) {
      const presentes = new Set(empresas.map(e => T(e.target_tier).toUpperCase()).filter(Boolean));
      const tiers = usar.tiers.filter(t => T(t.criterio) && (!sequenceId || !presentes.size || presentes.has(T(t.clave).toUpperCase())))
        .map(t => ({ clave: T(t.clave), nombre: T(t.nombre), criterio: T(t.criterio), descarte: T(t.descarte) }));
      cantera = [{ nombre: usar.nombre, tiers, cargos: (Array.isArray(usar.reglas_buyer) ? usar.reglas_buyer : []).filter(r => r && r.campo === 'tamano').map(r => ({ desde: T(r.desde), hasta: T(r.hasta), cargos: T(r.cargos) })) }];
    }
  }

  return {
    tipo: sequenceId ? 'secuencia' : 'campana',
    nombre: sequenceId ? seqs[0].nombre : camp.nombre,
    campana: camp ? camp.nombre : '',
    cliente,
    campos: {
      campana: camp ? { mercado: T(camp.mercado), icp: T(camp.icp), objetivo: T(camp.objetivo), notas: T(camp.notas) } : null,
      secuencias: seqs.map(s => ({ nombre: s.nombre, mercado: T(s.mercado), icp: T(s.icp), objetivo: T(s.objetivo), notas: T(s.notas), cargos: [T(s.target_role_1), T(s.target_role_2)].filter(Boolean).join(' · ') })),
    },
    totales: { contactos: contactos.length, empresas: empresas.length },
    porSecuencia,
    cantera: cantera[0] || null,
    real: {
      paises: contar(empresas, 'pais', 12), regiones: contar(empresas, 'region', 12), ciudades: contar(empresas, 'ciudad', 20),
      cargos: contar(contactos, 'cargo', 15), idiomas: contar(contactos, 'idioma', 8),
      sectores: contar(empresas, 'industria', 12), tamanos: contar(empresas, 'tamano', 10),
    },
    empresas: empresas.map(e => ({ nombre: T(e.empresa_nombre), ciudad: T(e.ciudad), pais: T(e.pais), web: T(e.website) || T(e.dominio), tier: T(e.target_tier) }))
      .sort((a, b) => (a.tier || 'Z').localeCompare(b.tier || 'Z') || a.nombre.localeCompare(b.nombre)),
  };
}

function mount(app, { pool, requireAuth }) {
  // El id va en la ruta a propósito: así la guardia de permisos comprueba que la persona puede ver ese cliente.
  const sirve = cual => async (req, res) => {
    try {
      const d = await armar(pool, req.workspaceOwnerId, { [cual]: int(req.params.id) });
      if (!d) return res.status(404).json({ error: 'No encontrada.' });
      res.json(d);
    } catch (e) { console.error('[market-brief]', e.message); res.status(500).json({ error: 'No se pudo preparar el documento.' }); }
  };
  app.get('/api/lm/sequences/:id/market', requireAuth, sirve('sequenceId'));
  app.get('/api/campaigns/:id/market', requireAuth, sirve('campaignId'));
}

module.exports = { mount, armar, contar };

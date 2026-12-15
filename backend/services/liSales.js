// Conversaciones de Sales Navigator que lee FLOW: la respuesta de la persona, lo que le contestas tú
// y, de quien respondió o aceptó, el teléfono y el correo que LinkedIn muestra.
// Cada hilo llega como { miembro, nombre, ultimo: { mio, texto, fecha, tipo }, suyo: { texto, fecha, tipo } | null }
// («suyo» = su último mensaje cuando el último de la conversación es tuyo).

const { clasificaMensajeLi } = require('./metricas');
const normalizaTelefono = require('./telefono');

// Con estos estados ya decidiste tú: se anota lo que pasó, pero no se cambia el estado
const GESTIONADO = new Set(['respondio', 'interesado', 'mas_adelante', 'reunion', 'derivado', 'no_es_persona', 'no_interesado', 'no_califica', 'no_contactar']);
const DIAS_MAX = 45;          // conversaciones más antiguas no se registran
const PEDIR_MAX = 5;          // fichas de contacto que se piden por lectura (poco a poco)
const PERFIL_DIA = 100;       // freno de seguridad para los perfiles que abre la persona (no cuentan en PEDIR_DIA)
const SIN_REPETIR = 90;       // días: si ya se miró y no había correo o teléfono, no se vuelve a pedir
const PEDIR_DIA = 30;         // tope de fichas de contacto por cuenta en 24 horas
const CORREO_PERSONAL = /@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|zoho|yandex)\.[a-z.]{2,}$/i;
const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const sinTel = k => !String(k.telefono || '').trim() && !String(k.movil || '').trim();
const sinCorreo = k => !String(k.email || '').trim();   // con solo el personal se sigue buscando el de la empresa
// ¿El correo es del dominio de la empresa del contacto? Vale otra terminación (acme.com / acme.es). Sin dominio conocido, cualquiera que no sea personal.
const marca = d => String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].replace(/(\.(com|co|net|org))?\.[a-z]+$/, '').split('.').pop();
const deLaEmpresa = (correo, dominio) => !CORREO_PERSONAL.test(correo) && (!marca(dominio) || marca(correo.split('@')[1]) === marca(dominio));
const perfilDeUrl = url => {
  const m = String(url || '').match(/\/sales\/(?:lead|people)\/([A-Za-z0-9_-]+),([A-Z_]+),([A-Za-z0-9_-]+)/);
  return m ? { id: m[1], tipo: m[2], token: m[3] } : null;
};

module.exports = function liSales({ pool, aplicar, eventoNuevo, contactosDeCuenta, normNombre, evidInvite }) {
  const actividad = (uid, cid, tipo, nota, fecha) => pool.query(
    `INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado)
     VALUES ($1,$2,(SELECT outbound_client_id FROM lm_contacts WHERE id=$2),$3,'linkedin',$4,$5,'hecha')`,
    [uid, cid, tipo, nota, new Date(fecha).toISOString()]);

  // A qué contacto de Nova corresponde cada hilo: por el número de miembro de LinkedIn; si no, por nombre y solo si no hay duda
  async function emparejar(a, hilos) {
    const { rows } = await pool.query(
      `SELECT id, nombre, apellido, li_member_id FROM lm_contacts WHERE user_id=$1 AND ($2::int IS NULL OR outbound_client_id=$2)`,
      [a.user_id, a.outbound_client_id || null]);
    const porMiembro = new Map(), porNombre = new Map();
    for (const r of rows) {
      if (r.li_member_id) porMiembro.set(String(r.li_member_id), r.id);
      const n = normNombre([r.nombre, r.apellido].join(' '));
      if (n.includes(' ')) porNombre.set(n, (porNombre.get(n) || []).concat(r.id));
    }
    const trabajados = new Set((await contactosDeCuenta(a)).map(k => k.id));
    const pares = [];
    for (const h of hilos) {
      let id = porMiembro.get(String(h.miembro));
      if (!id) {
        let ids = porNombre.get(normNombre(h.nombre)) || [];
        if (ids.length > 1) ids = ids.filter(x => trabajados.has(x));
        if (ids.length === 1) id = ids[0];
      }
      if (id) pares.push({ h, id });
    }
    if (!pares.length) return [];
    const { rows: fichas } = await pool.query(
      `SELECT id, disposition, telefono, movil, email, email_personal, li_aceptado_at FROM lm_contacts WHERE id = ANY($1::int[])`, [pares.map(p => p.id)]);
    const porId = new Map(fichas.map(f => [f.id, f]));
    return pares.map(p => ({ h: p.h, k: porId.get(p.id) })).filter(p => p.k);
  }

  // La bandeja clásica solo da el extracto: se registra si había una respuesta suya de LinkedIn esperando
  async function contestadaClasica(a, k, extracto) {
    const { rows: [t] } = await pool.query(`SELECT 1 FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo='revisar_respuesta' AND estado='pendiente' AND nota ILIKE '%linkedin%' LIMIT 1`, [a.user_id, k.id]);
    if (!t) return;
    const mia = extracto.replace(/\s+/g, ' ').replace(/^(tú|tu|you)\s*:\s*/i, '').trim().slice(0, 200);
    if (!(await eventoNuevo(a, 'contestado', 'c:' + k.id, mia, 3650))) return;
    await actividad(a.user_id, k.id, 'linkedin_msg', 'Le respondiste por LinkedIn' + (mia ? ': «' + mia + '»' : ''), Date.now());
    await cerrarRevision(a.user_id, k.id, Date.now());
  }

  async function procesarHilos(a, lista, { pedirFichas = false } = {}) {
    const out = { respuestas: 0, contestadas: 0, pedir: [] };
    const hilos = (Array.isArray(lista) ? lista : []).slice(0, 200).filter(h => h && h.miembro && h.nombre && h.ultimo);
    const reciente = f => Number(f) > Date.now() - DIAS_MAX * 864e5 && Number(f) <= Date.now() + 864e5;
    const pares = hilos.length ? await emparejar(a, hilos) : [];
    for (const { h, k } of pares) {
      const clave = 'li:' + h.miembro;
      const suyo = h.ultimo.mio ? h.suyo : h.ultimo;
      const texto = String((suyo && suyo.texto) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!suyo || !texto || suyo.tipo === 'INVITATION' || !reciente(suyo.fecha)) continue;
      const clase = clasificaMensajeLi(texto);
      if (clase === 'aceptacion' || clase === 'interaccion') continue;
      if (await eventoNuevo(a, 'respuesta', clave, 'f:' + suyo.fecha, 3650)) {
        out.respuestas++;
        const nota = 'Respondió por LinkedIn (Sales Navigator): «' + texto.slice(0, 200) + '»';
        const { rows: [ya] } = await pool.query(`SELECT 1 FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo IN ('respuesta','conversacion') AND position($3 in nota) > 0 LIMIT 1`, [a.user_id, k.id, texto.slice(0, 40)]);
        if (ya) out.respuestas--;
        else if (GESTIONADO.has(k.disposition || '')) {
          // si ya contaba como respondido, el mensaje nuevo es conversación: no suma otra respuesta en los informes
          const { rows: [antes] } = await pool.query(`SELECT 1 FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo IN ('respuesta','reunion') LIMIT 1`, [a.user_id, k.id]);
          await actividad(a.user_id, k.id, antes ? 'conversacion' : 'respuesta', nota, suyo.fecha);
          // vuelve a escribir y la pelota está en tu lado: tiene que salir como pendiente, igual que la primera respuesta
          if (!h.ultimo.mio) await pedirRevision(a.user_id, k.id, nota, suyo.fecha);
        }
        else { await aplicar(a.user_id, k.id, { disposition: 'respondio', canal: 'linkedin', nota, fecha_real: new Date(Number(suyo.fecha)).toISOString() }); k.disposition = 'respondio'; }
      }
      // Tu contestación: queda en la ficha y la tarea «Revisar respuesta» se da por hecha
      if (h.ultimo.mio && Number(h.ultimo.fecha) > Number(suyo.fecha) && await eventoNuevo(a, 'contestado', clave, 'f:' + h.ultimo.fecha, 3650)) {
        out.contestadas++;
        const mia = String(h.ultimo.texto || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        await actividad(a.user_id, k.id, 'linkedin_msg', 'Le respondiste por LinkedIn (Sales Navigator)' + (mia ? ': «' + mia + '»' : ''), h.ultimo.fecha);
        await cerrarRevision(a.user_id, k.id, h.ultimo.fecha);
      }
    }
    if (pedirFichas) out.pedir = await fichasPorPedir(a, pares);
    return out;
  }

  const pedirRevision = (uid, cid, nota, fecha) => pool.query(
    `INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado)
     SELECT $1,$2,(SELECT outbound_client_id FROM lm_contacts WHERE id=$2),'revisar_respuesta','linkedin',$3,$4,'pendiente'
     WHERE NOT EXISTS (SELECT 1 FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo='revisar_respuesta' AND estado='pendiente')`,
    [uid, cid, 'Revisar respuesta del contacto — ' + nota, new Date(Number(fecha)).toISOString()]);

  // Solo las tareas de revisión que vienen de LinkedIn, o anteriores a tu mensaje (una respuesta por email posterior sigue pendiente)
  const cerrarRevision = (uid, cid, fecha) => pool.query(
    `UPDATE activities SET estado='hecha' WHERE user_id=$1 AND contact_id=$2 AND tipo='revisar_respuesta' AND estado='pendiente' AND (nota ILIKE '%linkedin%' OR fecha <= $3)`,
    [uid, cid, new Date(fecha).toISOString()]);

  async function fichasPorPedir(a, pares, max = PEDIR_MAX) {
    const pedir = [];
    const { rows: [hoy] } = await pool.query(`SELECT COUNT(*)::int AS n FROM li_events WHERE account_id=$1 AND tipo='contacto_pedido' AND created_at > NOW() - INTERVAL '24 hours'`, [a.id]);
    const cupo = Math.min(max, PEDIR_DIA - ((hoy && hoy.n) || 0));
    const anotar = async (id, extra) => {
      if (pedir.length < cupo && await eventoNuevo(a, 'contacto_pedido', 'c:' + id, 'ficha', SIN_REPETIR)) pedir.push({ contact_id: id, ...extra });
    };
    // 1) primero quien aceptó hace poco y tiene guardada su dirección de Sales Navigator
    const { rows } = await pool.query(
      `SELECT id, linkedin_sales_nav FROM lm_contacts WHERE user_id=$1 AND ($2::int IS NULL OR outbound_client_id=$2)
          AND li_aceptado_at > NOW() - INTERVAL '30 days' AND linkedin_sales_nav LIKE '%/sales/%'
          AND ((telefono='' AND movil='') OR email='') ORDER BY li_aceptado_at DESC LIMIT 200`,
      [a.user_id, a.outbound_client_id || null]);
    for (const r of rows) {
      const perfil = perfilDeUrl(r.linkedin_sales_nav);
      if (perfil) await anotar(r.id, { perfil });
    }
    // 2) después, quien tiene conversación y respondió o ya es conexión
    for (const { h, k } of pares) {
      const interesa = !h.ultimo.mio || h.suyo || k.li_aceptado_at;
      if (interesa && (sinTel(k) || sinCorreo(k))) await anotar(k.id, { miembro: h.miembro });
    }
    return pedir;
  }

  // Perfil que la persona tiene abierto: si es de 1er grado y se le invitó, consta que aceptó; y sus datos se piden en ese momento.
  // No cuenta en el tope diario de la lectura de fondo; PERFIL_DIA es solo un freno de seguridad.
  async function procesarPerfil(a, p, { pedirFichas = true } = {}) {
    const url = String((p && p.url) || '');
    const sales = perfilDeUrl(url);
    const slug = ((url.match(/\/in\/([^\/?#]+)/) || [])[1] || '').toLowerCase();
    if (!sales && !slug) return { pedir: [] };
    const { rows } = await pool.query(
      `SELECT id, nombre, apellido, linkedin, linkedin_sales_nav, disposition, telefono, movil, email, li_aceptado_at FROM lm_contacts WHERE user_id=$1 AND ($2::int IS NULL OR outbound_client_id=$2)`,
      [a.user_id, a.outbound_client_id || null]);
    let ks = rows.filter(k => sales ? String(k.linkedin_sales_nav || '').includes(sales.id + ',')
      : String(k.linkedin || '').toLowerCase().split(/[?#]/)[0].replace(/\/+$/, '').endsWith('/in/' + slug));
    const n = normNombre(p.nombre);
    if (!ks.length && n.includes(' ')) ks = rows.filter(k => normNombre([k.nombre, k.apellido].join(' ')) === n);
    if (ks.length !== 1) return { pedir: [] };
    const k = ks[0];
    if (/^1(st|\.º|\.er|º)$/i.test(String(p.grado || '')) && !k.li_aceptado_at && !k.disposition) {
      const { rows: [inv] } = await pool.query(`SELECT 1 FROM activities ac WHERE ac.contact_id=$1 AND ac.estado='hecha' AND ${evidInvite} LIMIT 1`, [k.id]);
      if (inv) await aplicar(a.user_id, k.id, { cuenta_id: a.id, disposition: 'aceptado', canal: 'linkedin', nota: 'Detectado al abrir su perfil: ya es contacto de 1er grado' });
    }
    const perfil = sales || perfilDeUrl(k.linkedin_sales_nav);
    if (!pedirFichas || !perfil || !(sinTel(k) || sinCorreo(k))) return { pedir: [] };
    const { rows: [hoy] } = await pool.query(`SELECT COUNT(*)::int AS n FROM li_events WHERE account_id=$1 AND tipo='contacto_perfil' AND created_at > NOW() - INTERVAL '24 hours'`, [a.id]);
    if (((hoy && hoy.n) || 0) >= PERFIL_DIA || !(await eventoNuevo(a, 'contacto_perfil', 'c:' + k.id, 'ficha', 30))) return { pedir: [] };
    return { pedir: [{ contact_id: k.id, perfil }] };
  }

  // Solo rellena lo que está vacío, y solo en fichas que Nova pidió
  async function guardarContactos(a, items) {
    let guardados = 0;
    for (const it of (Array.isArray(items) ? items : []).slice(0, PEDIR_MAX)) {
      const cid = parseInt(it && it.contact_id, 10);
      if (!cid) continue;
      const { rows: [pedida] } = await pool.query(`SELECT 1 FROM li_events WHERE account_id=$1 AND tipo IN ('contacto_pedido','contacto_perfil') AND slug=$2 LIMIT 1`, [a.id, 'c:' + cid]);
      if (!pedida) continue;
      const { rows: [k] } = await pool.query(`SELECT k.id, k.telefono, k.movil, k.email, k.email_personal, k.pais, k.ciudad, c.dominio FROM lm_contacts k LEFT JOIN lm_companies c ON c.id=k.company_id WHERE k.id=$1 AND k.user_id=$2`, [cid, a.user_id]);
      if (!k) continue;
      const tel = [].concat(it.telefonos || []).map(t => String(t || '').trim().slice(0, 40)).find(t => t.replace(/\D/g, '').length >= 6);
      const correos = [].concat(it.emails || []).map(e => String(e || '').trim().toLowerCase()).filter(e => CORREO_VALIDO.test(e));
      const sets = [], vals = [cid, a.user_id], puesto = [];
      const poner = (col, v) => { vals.push(v); sets.push(`${col}=$${vals.length}`); };
      if (tel && sinTel(k)) { const num = normalizaTelefono(tel, k.pais, k.ciudad); poner('telefono', num); puesto.push('teléfono ' + num); }
      // Principal: el de la empresa que contactas. Secundario (email_personal; Nova solo lo usa si el principal falta o rebota):
      // otro correo de trabajo o, si no hay, el personal.
      const hayPrincipal = String(k.email || '').trim().toLowerCase();
      const correoNuevo = !hayPrincipal && correos.find(e => deLaEmpresa(e, k.dominio));
      if (correoNuevo) { poner('email', correoNuevo); sets.push("email_status=''", 'email_score=NULL'); puesto.push('email ' + correoNuevo); }
      const otros = correos.filter(e => e !== correoNuevo && e !== hayPrincipal);
      const segundo = otros.find(e => !CORREO_PERSONAL.test(e)) || otros[0];
      if (segundo && !String(k.email_personal || '').trim()) { poner('email_personal', segundo); puesto.push('email secundario ' + segundo); }
      if (!sets.length) continue;
      await pool.query(`UPDATE lm_contacts SET ${sets.join(', ')}, updated_at=NOW() WHERE id=$1 AND user_id=$2`, vals);
      await actividad(a.user_id, cid, 'nota', 'Datos de contacto tomados de LinkedIn: ' + puesto.join(', '), Date.now());
      if (correoNuevo) { try { require('./lmVerifyService').queueVerify(pool, a.user_id, [cid]); } catch (_) {} }
      guardados++;
    }
    return { guardados };
  }

  const siguienteFicha = async a => ({ pedir: await fichasPorPedir(a, [], 1) });

  return { siguienteFicha, procesarHilos, procesarPerfil, guardarContactos, contestadaClasica };
};

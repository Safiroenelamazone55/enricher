// ¿Quién es en Nova la persona que FLOW tiene delante? Sirve para el perfil público y para Sales Navigator.
// LinkedIn usa dos ids para la misma persona (ACoA… en el perfil, ACwA… en Sales Navigator) que llevan dentro el mismo número de miembro.
const miembroNum = id => {
  const m = String(id || '').match(/^AC[ow]AA[A-Za-z0-9_-]{11,}/); if (!m) return 0;
  const b = Buffer.from(m[0].slice(0, 16).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return b.length >= 8 ? b.readUInt32BE(4) : 0;
};
const slugLimpio = s => { let t = String(s || '').trim(); try { t = decodeURIComponent(t); } catch (_) {} return t.toLowerCase().replace(/[?#].*$/, '').replace(/^.*\/in\//, '').replace(/\/+$/, '').slice(0, 120); };
const salesLimpia = s => { const t = String(s || '').trim().replace(/[?#].*$/, '').slice(0, 400); return /^https:\/\/www\.linkedin\.com\/sales\/lead\/[A-Za-z0-9_-]{20,}/.test(t) ? t : ''; };
const SQL_SLUG = `lower(split_part(split_part(regexp_replace(k.linkedin, '[?#].*$', ''), '/in/', 2), '/', 1))`;
const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palabras = s => sinTildes(s).replace(/[,(|].*$/, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const mismoNombre = (a, b) => {
  const x = palabras(a), y = palabras(b); if (!x.length || !y.length) return false;
  if (x.join(' ') === y.join(' ')) return true;
  return (x.length >= 2 && x.every(t => y.includes(t))) || (y.length >= 2 && y.every(t => x.includes(t)));
};
const empresaPlana = s => sinTildes(s).replace(/[^a-z0-9]+/g, ' ').replace(/\b(s a c|s a s|s a|sac|sas|sa|srl|s r l|eirl|inc|llc|ltd|gmbh|ag|sl|corp)\b/g, ' ').replace(/\s+/g, ' ').trim();
const mismaEmpresa = (a, b) => { const x = empresaPlana(a), y = empresaPlana(b); return x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x)); };

const CAMPOS = 'k.id, k.nombre, k.apellido, k.cargo, k.empresa_nombre, k.email, k.email_status, k.telefono, k.movil, k.estado, k.disposition, k.outbound_client_id, k.linkedin, k.linkedin_sales_nav, k.li_member_id';
const porId = async (db, uid, id) => (await db.query(`SELECT ${CAMPOS} FROM lm_contacts k WHERE k.user_id=$1 AND k.id=$2`, [uid, id])).rows[0] || null;
const porSlug = async (db, uid, slug) => (await db.query(`SELECT ${CAMPOS} FROM lm_contacts k WHERE k.user_id=$1 AND ${SQL_SLUG}=$2 ORDER BY k.id LIMIT 1`, [uid, slug])).rows[0] || null;
// Número de miembro: el ya aprendido o el que va dentro de las URL guardadas (ACwA… de las importaciones de Sales Navigator)
async function porMiembro(db, uid, num) {
  const { rows: [x] } = await db.query(
    `SELECT id FROM (SELECT k.id, k.li_member_id, decode(translate(substring(COALESCE(k.linkedin_sales_nav,'') || ' ' || COALESCE(k.linkedin,'') from 'AC[ow]AA[A-Za-z0-9_-]{11}'), '-_', '+/'), 'base64') AS b
                       FROM lm_contacts k WHERE k.user_id=$1) x
      WHERE x.li_member_id = $2::bigint OR (x.b IS NOT NULL AND get_byte(x.b,4)::bigint*16777216 + get_byte(x.b,5)*65536 + get_byte(x.b,6)*256 + get_byte(x.b,7) = $2::bigint)
      ORDER BY (x.li_member_id = $2::bigint) DESC NULLS LAST, x.id LIMIT 1`, [uid, num]);
  return x ? porId(db, uid, x.id) : null;
}
async function porNombre(db, uid, nombre) {
  const pri = palabras(nombre)[0]; if (!pri || palabras(nombre).length < 2) return [];
  const { rows } = await db.query(
    `SELECT ${CAMPOS} FROM lm_contacts k WHERE k.user_id=$1 AND translate(lower(k.nombre), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc') LIKE $2
      ORDER BY EXISTS (SELECT 1 FROM lm_contact_sequences cs WHERE cs.contact_id=k.id AND cs.estado='activo') DESC, k.id LIMIT 400`, [uid, '%' + pri + '%']);
  return rows.filter(k => mismoNombre((k.nombre || '') + ' ' + (k.apellido || ''), nombre));
}
// Deja apuntado lo que une las dos caras de la persona, sin pisar nada que ya estuviera
async function recordar(db, uid, k, num, sales) {
  if (!num && !sales) return;
  await db.query(`UPDATE lm_contacts SET li_member_id = COALESCE(li_member_id, $3::bigint), linkedin_sales_nav = CASE WHEN COALESCE(linkedin_sales_nav,'')='' AND $4<>'' THEN $4 ELSE linkedin_sales_nav END WHERE user_id=$1 AND id=$2`, [uid, k.id, num || null, sales || '']);
}
// Orden: contacto ya identificado → URL del perfil → número de miembro → (solo Sales Navigator) nombre y empresa.
// Si coincide el nombre pero no la empresa, NO se decide solo: se devuelve como «posibles» para que ella confirme.
async function resolver(db, uid, b = {}) {
  const slug = slugLimpio(b.slug), num = miembroNum(b.miembro), sales = salesLimpia(b.sales_url), cid = parseInt(b.contact_id, 10) || 0;
  if (cid) { const k = await porId(db, uid, cid); if (k) return { k, posibles: [] }; }
  if (slug) { const k = await porSlug(db, uid, slug); if (k) { if (num && !k.li_member_id && mismoNombre(k.nombre + ' ' + (k.apellido || ''), b.nombre)) await recordar(db, uid, k, num, ''); return { k, posibles: [] }; } }
  if (num) { const k = await porMiembro(db, uid, num); if (k) { await recordar(db, uid, k, num, sales); return { k, posibles: [] }; } }
  if (!sales) return { k: null, posibles: [] };
  // un homónimo que ya tiene OTRO número de miembro es otra persona (el mismo habría coincidido arriba)
  const otro = k => { const ids = ((k.linkedin_sales_nav || '') + ' ' + (k.linkedin || '')).match(/AC[ow]AA[A-Za-z0-9_-]{11,}/g) || []; return !!num && (ids.length > 0 || !!k.li_member_id); };
  const cand = (await porNombre(db, uid, b.nombre)).filter(k => !otro(k));
  const fijo = cand.find(k => mismaEmpresa(k.empresa_nombre, b.empresa));
  if (fijo) { await recordar(db, uid, fijo, num, sales); return { k: fijo, posibles: [] }; }
  return { k: null, posibles: cand.slice(0, 3).map(k => ({ id: k.id, nombre: (k.nombre + ' ' + (k.apellido || '')).trim(), empresa: k.empresa_nombre || '', cargo: k.cargo || '' })) };
}
module.exports = { miembroNum, slugLimpio, salesLimpia, mismoNombre, mismaEmpresa, porId, recordar, resolver };

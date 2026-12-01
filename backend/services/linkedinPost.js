'use strict';
// Publicación en LinkedIn por la API oficial (Posts API, versión con fecha): texto, imágenes, documento (PDF/carrusel), encuesta y primer comentario.
// Se usa en lugar del motor genérico porque este necesita el identificador de la publicación (para el primer comentario) y los formatos de encuesta y documento.
// Requiere el permiso w_member_social («Share on LinkedIn»). El token de LinkedIn dura ~60 días y no se renueva solo.
const VER = process.env.LINKEDIN_API_VERSION || '202601';
const API = 'https://api.linkedin.com/rest';
const DURACION = { 1: 'ONE_DAY', 3: 'THREE_DAYS', 7: 'SEVEN_DAYS', 14: 'FOURTEEN_DAYS' };
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

const hdr = (tok, extra) => ({ Authorization: 'Bearer ' + tok, 'LinkedIn-Version': VER, 'X-Restli-Protocol-Version': '2.0.0', ...(extra || {}) });
// El texto de una publicación usa caracteres reservados (paréntesis, corchetes, guion bajo…): sin escaparlos LinkedIn corta el texto. «#» se deja para que los hashtags funcionen.
const escapar = t => String(t == null ? '' : t).replace(/[\\|{}\[\]()<>*_~@]/g, m => '\\' + m);

async function llamar(url, opt) {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(90000) });
  const txt = await r.text(); let d = {}; try { d = txt ? JSON.parse(txt) : {}; } catch (_) {}
  if (!r.ok) {
    const msg = d.message || d.error_description || d.code || txt.slice(0, 160) || ('HTTP ' + r.status);
    throw new Error('LinkedIn: ' + S(msg, 220) + (r.status === 401 ? ' (la conexión caducó: vuelve a conectar la cuenta)' : ''));
  }
  return { d, h: r.headers };
}

async function subir(token, autor, tipo, buf, mime) {
  const ini = await llamar(`${API}/${tipo}s?action=initializeUpload`, { method: 'POST', headers: hdr(token, { 'Content-Type': 'application/json' }), body: JSON.stringify({ initializeUploadRequest: { owner: autor } }) });
  const v = ini.d.value || {}, urn = v.image || v.document, url = v.uploadUrl;
  if (!urn || !url) throw new Error('LinkedIn no devolvió dónde subir el archivo');
  await llamar(url, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': mime || 'application/octet-stream' }, body: buf });
  return urn;
}

// Cuerpo de la publicación (puro: se puede probar sin red).
function cuerpo({ autor, texto, imagenes, documento, encuesta }) {
  const b = { author: autor, commentary: escapar(texto), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false };
  if (encuesta && encuesta.pregunta) {
    b.content = { poll: { question: S(encuesta.pregunta, 140), options: (encuesta.opciones || []).filter(Boolean).slice(0, 4).map(o => ({ text: S(o, 30) })), settings: { duration: DURACION[encuesta.dias] || 'THREE_DAYS' } } };
  } else if (documento) {
    b.content = { media: { title: S(documento.titulo, 100) || 'Documento', id: documento.urn } };
  } else if (imagenes && imagenes.length === 1) {
    b.content = { media: { id: imagenes[0].urn, altText: S(imagenes[0].alt, 300) } };
  } else if (imagenes && imagenes.length > 1) {
    b.content = { multiImage: { images: imagenes.slice(0, 9).map(i => ({ id: i.urn, altText: S(i.alt, 300) })) } };
  }
  return b;
}

// archivos: { imagenes: [{ buf, mime, alt }], documento: { buf, titulo } }
async function publicar({ token, memberId, texto, archivos, encuesta }) {
  const autor = 'urn:li:person:' + memberId, a = archivos || {};
  const imagenes = [];
  if (!encuesta && !a.documento) for (const im of (a.imagenes || []).slice(0, 9)) imagenes.push({ urn: await subir(token, autor, 'image', im.buf, im.mime), alt: im.alt || '' });
  let documento = null;
  if (!encuesta && a.documento) documento = { urn: await subir(token, autor, 'document', a.documento.buf, 'application/pdf'), titulo: a.documento.titulo };
  const r = await llamar(`${API}/posts`, { method: 'POST', headers: hdr(token, { 'Content-Type': 'application/json' }), body: JSON.stringify(cuerpo({ autor, texto, imagenes, documento, encuesta })) });
  const urn = r.h.get('x-restli-id') || r.h.get('x-linkedin-id') || '';
  return { id: urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : '' };
}

async function comentar({ token, memberId, urn, texto }) {
  const autor = 'urn:li:person:' + memberId;
  await llamar(`${API}/socialActions/${encodeURIComponent(urn)}/comments`, { method: 'POST', headers: hdr(token, { 'Content-Type': 'application/json' }), body: JSON.stringify({ actor: autor, object: urn, message: { text: escapar(texto) } }) });
  return true;
}

module.exports = { publicar, comentar, cuerpo, escapar, DURACION };

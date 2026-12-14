// Teléfonos con su prefijo de país: «0034 625…» -> «+34 625 …». Si el número no trae prefijo, se usa el país de la persona,
// y solo cuando el número es válido para ese país; ante la duda se deja como venía.
const { parsePhoneNumberFromString } = require('libphonenumber-js');
const geo = require('./geoService');

const isoDe = nombre => { const c = nombre && geo.findCountry(nombre); return c ? c.iso : ({ Andorra: 'AD' })[nombre]; };

module.exports = function normalizaTelefono(raw, pais, lugar) {
  const texto = String(raw || '').trim();
  const t = texto.replace(/^\(?\s*\+?\s*00\s*/, '+');   // 00 es el «+» marcado desde un teléfono
  const iso = isoDe(geo.normalizeCountry(pais || '')) || isoDe(geo.countryFromPlace(lugar || ''));
  const n = parsePhoneNumberFromString(t, iso);
  return n && n.isValid() ? n.formatInternational() : t;
};

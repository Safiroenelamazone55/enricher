'use strict';
// ¿Dónde está la empresa de un contacto? Manda la EMPRESA (todo su equipo descansa cuando descansa su ubicación); si no tiene
// datos, se usa la del contacto. Devuelve el código de calendario: 'ES-MD' (comunidad), 'ES', 'PE', 'US'… · 'XX' = país sin
// calendario cargado (no se pausa por festivos) · '' = no se sabe (vale el país de la zona horaria de la secuencia).
const n = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

const PAISES = { ES: ['spain', 'espana'], PE: ['peru'], US: ['united states', 'united states of america', 'usa', 'us', 'estados unidos', 'eeuu'], MX: ['mexico'], FR: ['france', 'francia'],
  GB: ['united kingdom', 'uk', 'reino unido', 'great britain', 'england', 'scotland', 'wales'], CA: ['canada'], DE: ['germany', 'alemania', 'deutschland'], AT: ['austria'], CH: ['switzerland', 'suiza', 'schweiz', 'suisse'], IT: ['italy', 'italia'] };
const NADA = ['', 'n a', 'na', 'unknown', 'desconocido', 'null', 'undefined'];

// Palabras que identifican la comunidad (región o ciudad). Se prueba de la más larga a la más corta.
const CCAA = {
  AN: ['andalusia', 'andalucia', 'sevilla', 'seville', 'malaga', 'marbella', 'cordoba', 'granada', 'almeria', 'cadiz', 'jerez', 'huelva', 'jaen', 'mijas', 'salteras', 'dos hermanas', 'estepona', 'fuengirola', 'benalmadena', 'algeciras', 'motril'],
  AR: ['aragon', 'zaragoza', 'saragossa', 'huesca', 'teruel'],
  AS: ['asturias', 'oviedo', 'gijon', 'aviles', 'siero'],
  IB: ['balearic', 'baleares', 'balears', 'mallorca', 'majorca', 'ibiza', 'menorca', 'palma de mallorca', 'palma', 'manacor'],
  CN: ['canary islands', 'canarias', 'las palmas', 'tenerife', 'la laguna', 'arona', 'lanzarote', 'fuerteventura', 'gran canaria', 'adeje', 'telde'],
  CB: ['cantabria', 'santander', 'torrelavega'],
  CM: ['castile la mancha', 'castilla la mancha', 'toledo', 'albacete', 'ciudad real', 'cuenca', 'guadalajara', 'talavera'],
  CL: ['castile and leon', 'castilla y leon', 'castilla leon', 'valladolid', 'salamanca', 'burgos', 'leon', 'segovia', 'avila', 'zamora', 'palencia', 'soria', 'boecillo', 'ponferrada'],
  CT: ['catalonia', 'cataluna', 'catalunya', 'barcelona', 'girona', 'gerona', 'lleida', 'lerida', 'tarragona', 'reus', 'sabadell', 'terrassa', 'tarrasa', 'hospitalet', 'badalona', 'sant cugat', 'vilassar', 'sant just', 'mataro', 'granollers', 'cornella', 'manresa', 'vic', 'figueres', 'sitges', 'castelldefels', 'viladecans', 'rubi', 'mollet', 'igualada'],
  EX: ['extremadura', 'badajoz', 'caceres', 'merida', 'plasencia'],
  GA: ['galicia', 'a coruna', 'la coruna', 'coruna', 'vigo', 'santiago de compostela', 'ourense', 'orense', 'lugo', 'pontevedra', 'ferrol'],
  MD: ['community of madrid', 'comunidad de madrid', 'madrid', 'alcobendas', 'pozuelo', 'boadilla', 'las rozas', 'majadahonda', 'getafe', 'leganes', 'alcorcon', 'mostoles', 'tres cantos', 'san sebastian de los reyes', 'alcala de henares', 'torrejon', 'rivas', 'fuenlabrada', 'coslada', 'villanueva de la canada'],
  MC: ['region de murcia', 'murcia', 'cartagena', 'lorca', 'molina de segura'],
  NC: ['navarre', 'navarra', 'pamplona', 'tudela'],
  PV: ['basque', 'pais vasco', 'euskadi', 'bilbao', 'san sebastian', 'donostia', 'vitoria', 'gasteiz', 'irun', 'bizkaia', 'vizcaya', 'gipuzkoa', 'guipuzcoa', 'alava', 'araba', 'getxo', 'barakaldo', 'zamudio', 'derio'],
  RI: ['la rioja', 'rioja', 'logrono'],
  VC: ['comunidad valenciana', 'comunitat valenciana', 'valenciana', 'valencian', 'valencia', 'elda', 'benicassim', 'aspe', 'riba roja', 'rafelbunyol', 'alicante', 'alacant', 'castellon', 'castello', 'elche', 'elx', 'benidorm', 'torrevieja', 'denia', 'javea', 'altea', 'teulada', 'santa pola', 'orihuela', 'guardamar', 'monovar', 'alzira', 'sax', 'paterna', 'gandia', 'sagunto', 'torrent', 'alcoy', 'villarreal', 'vila real'],
  CE: ['ceuta'], ML: ['melilla'],
};
const CLAVES = Object.entries(CCAA).flatMap(([c, l]) => l.map(t => [t, c])).sort((a, b) => b[0].length - a[0].length);
const comunidad = texto => { const x = ' ' + n(texto) + ' '; if (x.trim() === '') return ''; const h = CLAVES.find(([t]) => x.includes(' ' + t + ' ')); return h ? h[1] : ''; };

function pais(texto) {
  const x = n(texto);
  if (NADA.includes(x)) return '';
  const h = Object.entries(PAISES).find(([, l]) => l.includes(x));
  return h ? h[0] : 'XX';
}
function _de(p, region, ciudad) {
  const c = pais(p);
  if (c && c !== 'ES') return c;
  const r = comunidad(region) || comunidad(ciudad);
  if (r) return 'ES-' + r;
  return c;
}
// r: { pais, region, ciudad (contacto) · uco_pais, uco_region, uco_ciudad (empresa) }
function locDe(r) {
  if (!r) return '';
  const e = _de(r.uco_pais, r.uco_region, r.uco_ciudad), k = _de(r.pais, r.region, r.ciudad);
  if (!e) return k;
  if (e === 'ES' && k.startsWith('ES-')) return k;   // empresa en España sin comunidad: la del contacto es la mejor pista
  return e;
}
const CAMPOS = 'uk.pais, uk.region, uk.ciudad, uco.pais AS uco_pais, uco.region AS uco_region, uco.ciudad AS uco_ciudad';

module.exports = { locDe, comunidad, pais, CAMPOS };

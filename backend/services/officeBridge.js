'use strict';
// Puerta interna para la Oficina de agentes (la app local de Jenny).
// - Solo escucha en 127.0.0.1 del propio servidor: desde internet no existe (se llega por SSH).
// - Exige una clave aleatoria que se escribe en un archivo que solo lee root.
// - Solo deja pasar las rutas de la lista; reutiliza las rutas normales de Nova, con sus mismas reglas.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PORT = 5219;
const TOKEN_FILE = path.join(os.homedir(), '.nova-office-token');
const RUTAS = [
  ['GET', /^\/api\/sequences$/], ['GET', /^\/api\/sequence-steps$/], ['PUT', /^\/api\/sequence-steps\/\d+$/],
  ['POST', /^\/api\/sequences\/\d+\/estado$/],
  ['POST', /^\/api\/lm\/import$/], ['GET', /^\/api\/lm\/import\/job$/], ['POST', /^\/api\/lm\/contacts\/add-to-sequence$/],
  ['POST', /^\/api\/lm\/contacts\/find-emails$/],
  // migrar contactos entre secuencias y mover columnas: leer una secuencia, cambiar el paso de un contacto, quitarlo de la de origen
  ['GET', /^\/api\/lm\/sequences\/\d+\/contacts$/], ['PATCH', /^\/api\/lm\/sequences\/\d+\/contacts\/\d+$/], ['POST', /^\/api\/lm\/sequences\/\d+\/contacts\/bulk-remove$/],
  ['GET', /^\/api\/lm\/ai-columns$/], ['POST', /^\/api\/lm\/ai-columns\/\d+\/scope$/],
  ['GET', /^\/api\/mgmt\/(projects|tasks|fin-movimientos)$/], ['POST', /^\/api\/mgmt\/(tasks|fin-movimientos)$/],
  ['GET', /^\/api\/content\/bootstrap$/], ['POST', /^\/api\/content\/pieces$/],
  ['GET', /^\/api\/lm\/reports\/(overview|campaigns)$/],
  ['GET', /^\/api\/lm\/tasks\/inbox$/], ['POST', /^\/api\/inicios\/\d+\/recordatorio$/],
  ['GET', /^\/api\/inicios$/], ['POST', /^\/api\/inicios$/], ['GET', /^\/api\/inicios\/\d+\/mensaje$/], ['POST', /^\/api\/inicios\/\d+\/enviar-mensaje$/],
];

// Va justo después de passport: marca como dueño del espacio solo lo que entra por esta puerta.
// `req.oficina` es una propiedad de JavaScript que ninguna petición externa puede fijar.
function sesion(app) {
  app.use((req, res, next) => {
    if (req.oficina) { req.user = req.oficina; req.isAuthenticated = () => true; }
    next();
  });
}

// Lee un Excel/CSV con el mismo lector del importador y cuenta cuántos ya existen (no escribe nada).
async function leerTabla(pool, uid, body) {
  const { readTabular } = require('./excelService');
  const rows = readTabular(Buffer.from(String(body.b64 || ''), 'base64'), String(body.nombre || ''));
  const celdas = rows.slice(1).flat().map((v) => String(v == null ? '' : v).trim().toLowerCase());
  const emails = [...new Set(celdas.filter((v) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(v)))].slice(0, 20000);
  const { rows: [n] } = await pool.query('SELECT COUNT(DISTINCT LOWER(email))::int AS n FROM lm_contacts WHERE user_id=$1 AND LOWER(email) = ANY($2::text[])', [uid, emails]);
  return { cabeceras: (rows[0] || []).map((v) => String(v == null ? '' : v)), filas: Math.max(0, rows.length - 1), muestra: rows.slice(1, 3), emails: emails.length, ya_en_nova: n.n };
}

function start(app, { pool, ownerId = 1 }) {
  const token = crypto.randomBytes(32).toString('hex');
  const responder = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const server = http.createServer(async (req, res) => {
    try {
      const dada = Buffer.from(String(req.headers['x-office-token'] || ''));
      if (dada.length !== token.length || !crypto.timingSafeEqual(dada, Buffer.from(token))) return responder(res, 401, { error: 'sin clave' });
      const ruta = req.url.split('?')[0];
      const { rows: [u] } = await pool.query('SELECT * FROM users WHERE id=$1', [ownerId]);
      if (!u) return responder(res, 500, { error: 'sin usuario dueño' });
      if (req.method === 'POST' && ruta === '/oficina/leer-tabla') {
        const trozos = []; let n = 0;
        for await (const c of req) { n += c.length; if (n > 20 * 1024 * 1024) return responder(res, 413, { error: 'Archivo demasiado grande' }); trozos.push(c); }
        return responder(res, 200, await leerTabla(pool, u.id, JSON.parse(Buffer.concat(trozos).toString('utf8'))));
      }
      if (!RUTAS.some(([m, re]) => m === req.method && re.test(ruta))) return responder(res, 403, { error: 'ruta no permitida' });
      req.oficina = u;
      app(req, res);
    } catch (e) { console.error('[oficina]', e.message); if (!res.headersSent) responder(res, 500, { error: e.message }); }
  });
  server.on('error', (e) => console.warn('[oficina] puerta interna no disponible:', e.message));
  server.listen(PORT, '127.0.0.1', () => {
    fs.writeFileSync(TOKEN_FILE, token, { mode: 0o600 });
    fs.chmodSync(TOKEN_FILE, 0o600);
    console.log('[oficina] puerta interna en 127.0.0.1:' + PORT);
  });
  return server;
}

module.exports = { sesion, start };

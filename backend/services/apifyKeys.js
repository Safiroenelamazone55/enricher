// Claves de Apify del dueño del espacio (sin tope fijo: siempre queda un campo libre para añadir otra). Se guardan cifradas y nunca vuelven al navegador.
// Apify no permite varias cuentas gratis por persona: dos claves de la MISMA cuenta comparten el crédito, así que no se admite la segunda.
// El radar local las lee por SSH:  node services/apifyKeys.js --radar
if (require.main === module) require('dotenv').config();
const { encPass, decPass } = require('./mailboxService');

const MAX_ESPACIO = 200;   // solo evita basura; cabe de sobra en SMALLINT
const tabla = (pool) => pool.query(`CREATE TABLE IF NOT EXISTS lm_apify_keys (
  user_id INTEGER NOT NULL, slot SMALLINT NOT NULL, token_enc TEXT NOT NULL, last4 TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, slot))`);

// De qué cuenta de Apify es la clave (id y usuario). Lanza un error si la clave no vale.
async function cuenta(token) {
  const r = await fetch('https://api.apify.com/v2/users/me', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(r.status === 401 ? 'Apify no reconoce esa clave' : 'Apify no respondió (' + r.status + ')');
  const { data } = await r.json();
  return { id: data.id, usuario: data.username };
}

// Cuánto queda este mes según Apify. Lanza un error si la clave no vale.
async function credito(token) {
  const r = await fetch('https://api.apify.com/v2/users/me/limits', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(r.status === 401 ? 'Apify no reconoce esa clave' : 'Apify no respondió (' + r.status + ')');
  const { data } = await r.json();
  const max = data.limits.maxMonthlyUsageUsd, usado = data.current.monthlyUsageUsd;
  return { max, queda: Math.max(0, Math.round((max - usado) * 100) / 100) };
}

function mount(app, { pool, requireAuth }) {
  const lista = tabla(pool).catch((e) => console.error('[apify] tabla', e.message));
  // solo el dueño del espacio: son claves con saldo
  const soloDueno = (req, res, next) => (req.user.id === req.workspaceOwnerId ? next() : res.status(403).json({ error: 'Solo el dueño de la cuenta puede ver las claves' }));
  const slotDe = (req) => { const n = Number(req.params.slot); return Number.isInteger(n) && n >= 1 && n <= MAX_ESPACIO ? n : 0; };

  app.get('/api/lm/apify', requireAuth, soloDueno, async (req, res) => {
    try {
      await lista;
      const { rows } = await pool.query('SELECT slot, token_enc, last4 FROM lm_apify_keys WHERE user_id=$1 ORDER BY slot', [req.workspaceOwnerId]);
      const claves = await Promise.all(rows.map(async (k) => {
        const tok = decPass(k.token_enc), base = { slot: k.slot, puesta: true, last4: k.last4 };
        try { const [c, q] = await Promise.all([cuenta(tok), credito(tok)]); return { ...base, ...q, cuentaId: c.id, usuario: c.usuario }; }
        catch (e) { return { ...base, error: e.message }; }
      }));
      // misma cuenta de Apify en dos espacios: se avisa en el segundo
      const vistas = new Map();
      claves.forEach((k) => { if (!k.cuentaId) return; if (vistas.has(k.cuentaId)) k.repetida_de = vistas.get(k.cuentaId); else vistas.set(k.cuentaId, k.slot); delete k.cuentaId; });
      // siempre queda un espacio libre al final para añadir otra clave
      const libre = (rows.reduce((m, x) => Math.max(m, x.slot), 0) || 0) + 1;
      if (libre <= MAX_ESPACIO) claves.push({ slot: libre, puesta: false });
      res.json({ claves });
    } catch (e) { console.error('[apify] GET', e.message); res.status(500).json({ error: 'No se pudieron leer las claves' }); }
  });

  app.put('/api/lm/apify/:slot', requireAuth, soloDueno, async (req, res) => {
    try {
      await lista;
      const slot = slotDe(req), token = String((req.body || {}).token || '').trim();
      if (!slot) return res.status(400).json({ error: 'Espacio no válido' });
      if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return res.status(400).json({ error: 'Eso no parece una clave de Apify' });
      const otras = await pool.query('SELECT token_enc FROM lm_apify_keys WHERE user_id=$1 AND slot<>$2', [req.workspaceOwnerId, slot]);
      if (otras.rows.some((x) => decPass(x.token_enc) === token)) return res.status(400).json({ error: 'Esa clave ya está en otro espacio' });
      let c, acct; try { [c, acct] = await Promise.all([credito(token), cuenta(token)]); } catch (e) { return res.status(400).json({ error: e.message }); }
      // ¿esa cuenta de Apify ya está conectada con otra clave?
      const guardadas = (await pool.query('SELECT slot, token_enc FROM lm_apify_keys WHERE user_id=$1 AND slot<>$2', [req.workspaceOwnerId, slot])).rows;
      for (const g of guardadas) {
        try { const ya = await cuenta(decPass(g.token_enc)); if (ya.id === acct.id) return res.status(409).json({ error: 'Esa cuenta de Apify (' + acct.usuario + ') ya está conectada en la Clave ' + g.slot + '. No se añadió: dos claves de la misma cuenta comparten el mismo crédito.' }); } catch (_) { /* una clave guardada que ya no vale no impide añadir otra */ }
      }
      await pool.query(`INSERT INTO lm_apify_keys (user_id, slot, token_enc, last4) VALUES ($1,$2,$3,$4)
        ON CONFLICT (user_id, slot) DO UPDATE SET token_enc=$3, last4=$4, updated_at=NOW()`, [req.workspaceOwnerId, slot, encPass(token), token.slice(-4)]);
      res.json({ slot, puesta: true, last4: token.slice(-4), ...c });
    } catch (e) { console.error('[apify] PUT', e.message); res.status(500).json({ error: 'No se pudo guardar' }); }
  });

  app.delete('/api/lm/apify/:slot', requireAuth, soloDueno, async (req, res) => {
    try {
      await lista;
      await pool.query('DELETE FROM lm_apify_keys WHERE user_id=$1 AND slot=$2', [req.workspaceOwnerId, slotDe(req)]);
      res.json({ ok: true });
    } catch (e) { console.error('[apify] DELETE', e.message); res.status(500).json({ error: 'No se pudo quitar' }); }
  });
}

module.exports = { mount, credito };

// Para el radar: claves descifradas del dueño, solo por consola (se llama por SSH).
if (require.main === module && process.argv.includes('--radar')) {
  const { pool } = require('../db');
  (async () => {
    await tabla(pool);
    const { rows } = await pool.query('SELECT slot, token_enc FROM lm_apify_keys WHERE user_id=1 ORDER BY slot');
    console.log('\n' + JSON.stringify(rows.map((k) => ({ slot: k.slot, token: decPass(k.token_enc) }))));
    await pool.end();
  })().catch((e) => { console.error(e.message); process.exit(1); });
}

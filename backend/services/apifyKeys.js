// Claves de Apify del dueño del espacio (hasta 10). Se guardan cifradas y nunca vuelven al navegador.
// El radar local las lee por SSH:  node services/apifyKeys.js --radar
if (require.main === module) require('dotenv').config();
const { encPass, decPass } = require('./mailboxService');

const ESPACIOS = Array.from({ length: 10 }, (_, i) => i + 1);
const tabla = (pool) => pool.query(`CREATE TABLE IF NOT EXISTS lm_apify_keys (
  user_id INTEGER NOT NULL, slot SMALLINT NOT NULL, token_enc TEXT NOT NULL, last4 TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, slot))`);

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
  const slotDe = (req) => { const n = Number(req.params.slot); return ESPACIOS.includes(n) ? n : 0; };

  app.get('/api/lm/apify', requireAuth, soloDueno, async (req, res) => {
    try {
      await lista;
      const { rows } = await pool.query('SELECT slot, token_enc, last4 FROM lm_apify_keys WHERE user_id=$1 ORDER BY slot', [req.workspaceOwnerId]);
      const claves = await Promise.all(ESPACIOS.map(async (slot) => {
        const k = rows.find((x) => x.slot === slot);
        if (!k) return { slot, puesta: false };
        try { return { slot, puesta: true, last4: k.last4, ...(await credito(decPass(k.token_enc))) }; }
        catch (e) { return { slot, puesta: true, last4: k.last4, error: e.message }; }
      }));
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
      let c; try { c = await credito(token); } catch (e) { return res.status(400).json({ error: e.message }); }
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

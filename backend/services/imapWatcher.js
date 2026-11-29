// ─────────────────────────────────────────────────────────────────────
// IMAP Watcher — vigilante de respuestas por buzón real (Mailboxes F2)
//
// Cada 3 min recorre los buzones lm_mailboxes con estado='conectado'
// (los 'solo_envio' no tienen IMAP). Por buzón:
//   1. Abre INBOX y lee SOLO lo nuevo usando un cursor UID persistido
//      (imap_uidvalidity + imap_last_uid). Primera vez: ancla el cursor
//      al final del buzón SIN procesar histórico (no inundar con correo viejo).
//   2. Parsea cada mensaje nuevo (mailparser) y lo clasifica:
//        bounce → remitente mailer-daemon/postmaster o asunto undeliverable
//        ooo    → headers Auto-Submitted/X-Autoreply o asunto out-of-office
//        reply  → lo demás
//   3. Matchea el remitente contra lm_contacts (email o email_personal) del
//      workspace. Solo guarda en lm_inbox_messages lo relevante:
//      contacto conocido (reply/ooo) o rebotes (para marcar inválidos).
//   4. Respuesta REAL de contacto → misma auto-pausa que el watcher de Gmail:
//      lm_contact_sequences='respondido', disposition='respondio',
//      pipeline estado='respondio', activity 'respuesta', y el último
//      lm_messages 'sent' de ese contacto pasa a 'replied'.
//   5. Rebote → intenta extraer el destinatario fallido del cuerpo; si es un
//      contacto: lm_messages='bounced', email_status='invalid', pausa secuencias.
//
// Un fallo en un buzón NO detiene a los demás (try/catch por buzón).
// ─────────────────────────────────────────────────────────────────────

const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { decPass, _friendlyErr, getMailboxAuth } = require('./mailboxService');

let _timer = null;
let _running = false;

const TICK_MS        = 60 * 1000;  // cada minuto: las respuestas llegan a Nova casi al instante
const _FREE_DOMAINS = new Set(['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'live.com', 'msn.com', 'protonmail.com', 'yahoo.es', 'hotmail.es', 'googlemail.com']);
const MAX_PER_TICK   = 50;             // máx mensajes nuevos procesados por buzón por tick
const MAX_SOURCE     = 512 * 1024;     // no descargar cuerpos gigantes (512 KB)
const BODY_MAX_CHARS = 20000;          // texto guardado en DB (suficiente para el Inbox)

// ── Clasificación ────────────────────────────────────────────────────
const BOUNCE_FROM = /mailer-daemon|postmaster|mail delivery|maildelivery/i;
const BOUNCE_SUBJ = /undeliver|delivery (status|failure|has failed)|returned mail|mail delivery failed|failure notice|no se pudo entregar|entrega fallida/i;
const OOO_SUBJ    = /out of office|automatic reply|auto[- ]?reply|autoreply|away from|vacation|fuera de (la )?oficina|respuesta automática|ausen(te|cia)/i;

// "Nombre <a@b.com>, otro@c.com" -> ["a@b.com","otro@c.com"], dedupeado.
// HTML del correo para mostrarlo en el Inbox con su formato original. Se limpia lo peligroso (la pantalla además lo muestra en un marco aislado
// y sin scripts, con las imágenes externas bloqueadas hasta que las pidas) y las imágenes incrustadas (cid:) se convierten en datos para que se vean.
const HTML_MAX = 400000;
function htmlOf(parsed) {
  try {
    let h = String(parsed.html || '');
    if (!h.trim()) return '';
    let budget = 700000;
    for (const a of (Array.isArray(parsed.attachments) ? parsed.attachments : [])) {
      const cid = String(a.cid || a.contentId || '').replace(/[<>]/g, '');
      if (!cid || !a.content || !/^image\//i.test(a.contentType || '')) continue;
      if (a.content.length > 250000 || a.content.length > budget) continue;
      budget -= a.content.length;
      h = h.split('cid:' + cid).join('data:' + a.contentType + ';base64,' + a.content.toString('base64'));
    }
    h = h.replace(/<(script|iframe|object|embed|applet|noscript)\b[\s\S]*?<\/\1\s*>/gi, '')
         .replace(/<(script|iframe|object|embed|applet|link|meta|base|form|input|button)\b[^>]*>/gi, '')
         .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
         .replace(/(href|src|action|xlink:href)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1=$2#$2');
    return h.length > HTML_MAX ? h.slice(0, HTML_MAX) : h;
  } catch (_) { return ''; }
}

function _addrList(campo) {
  if (!campo) return [];
  const arr = Array.isArray(campo) ? campo : [campo];
  const out = [];
  for (const c of arr) {
    for (const v of (c && c.value) || []) if (v && v.address) out.push(String(v.address).toLowerCase());
  }
  return [...new Set(out)];
}
// Igual que _addrList pero como string "a@b.com, otro@c.com" para guardar en DB
// (así se puede responder a todos sin volver a parsear cabeceras).
function _dirs(campo) {
  return _addrList(campo).join(', ').slice(0, 2000);
}

function classify(parsed) {
  const fromAddr = (parsed.from?.value?.[0]?.address || '').toLowerCase();
  const subject  = parsed.subject || '';
  const headers  = parsed.headers;
  if (BOUNCE_FROM.test(fromAddr) || BOUNCE_SUBJ.test(subject)) return 'bounce';
  const autoSub = headers.get('auto-submitted');
  if (autoSub && String(autoSub).toLowerCase() !== 'no') return 'ooo';
  if (headers.has('x-autoreply') || headers.has('x-autorespond')) return 'ooo';
  if (OOO_SUBJ.test(subject)) return 'ooo';
  return 'reply';
}

// Texto plano del mensaje, sin la cola citada del hilo (líneas "> ..." y "On ... wrote:").
const _ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", times: '×', ndash: '–', mdash: '—', hellip: '…', reg: '®', copy: '©' };
const _decEnt = s => String(s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n ? String.fromCodePoint(n) : m; }
  return _ENT[e.toLowerCase()] !== undefined ? _ENT[e.toLowerCase()] : m;
});
// HTML → texto conservando las tablas de datos como filas "| celda | celda |" (el visor del Inbox las dibuja como tabla).
// Solo se convierten las tablas más internas (las que no contienen otra tabla): así las tablas de maquetación no aplastan el correo.
function htmlToTextWithTables(html) {
  let h = String(html).replace(/<(style|head|script)[\s\S]*?<\/\1>/gi, '');
  h = h.replace(/<table(?:(?!<table)[\s\S])*?<\/table>/gi, t => {
    const rows = [], raw = [];
    t.replace(/<tr[\s\S]*?<\/tr>/gi, r => {
      const cells = [];
      r.replace(/<t[hd][\s\S]*?<\/t[hd]>/gi, c => { cells.push(_decEnt(c.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().replace(/\|/g, '/')); return ''; });
      if (cells.some(Boolean)) { rows.push('| ' + cells.join(' | ') + ' |'); raw.push(cells); }
      return '';
    });
    // ¿Tabla de datos o firma/maquetación? Datos = al menos 2 filas y la mayoría de filas con 2+ celdas con texto (ej. Tipo | Detalle).
    const multi = raw.filter(c => c.filter(Boolean).length >= 2).length;
    const isData = raw.length >= 2 && multi >= Math.ceil(raw.length / 2);
    if (!isData) return '\n' + raw.map(c => c.filter(Boolean).join(' ')).join('\n') + '\n';
    return '\n' + rows.join('\n') + '\n';
  });
  h = h.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, '\n').replace(/<[^>]+>/g, '');
  return _decEnt(h).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function cleanBody(parsed) {
  let txt = (parsed.html && /<table/i.test(parsed.html)) ? htmlToTextWithTables(parsed.html) : (parsed.text || '');
  if (!txt && parsed.html) txt = String(parsed.html).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const lines = String(txt).split('\n');
  const out = [];
  for (const ln of lines) {
    if (/^\s*(>|On .{5,80} wrote:|El .{5,80} escribió:)/.test(ln)) break;
    out.push(ln);
  }
  const cleaned = out.join('\n').trim();
  return (cleaned || String(txt).trim()).slice(0, BODY_MAX_CHARS);
}

// Emails candidatos dentro de un rebote (para ubicar al contacto que rebotó).
function bounceRecipients(parsed) {
  const txt = ((parsed.text || '') + ' ' + (parsed.html || '')).slice(0, 30000);
  const set = new Set();
  for (const m of txt.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) {
    const e = m[0].toLowerCase();
    if (!BOUNCE_FROM.test(e)) set.add(e);
  }
  return [...set].slice(0, 10);
}

// ── Efectos en el CRM ────────────────────────────────────────────────

// Dominios del lado de ESTE equipo (buzones conectados y el CC/remitente de cada cliente): un correo desde ahí NO es el prospecto.
const _tdCache = new Map();
async function _teamDomains(pool, userId) {
  const hit = _tdCache.get(userId);
  if (hit && Date.now() - hit.t < 60000) return hit.set;
  const set = new Set();
  const add = e => String(e || '').split(/[,;]/).forEach(x => { const m = x.trim().toLowerCase().match(/@([a-z0-9.-]+\.[a-z]{2,})$/); if (m) set.add(m[1]); });
  try {
    (await pool.query(`SELECT email FROM lm_mailboxes WHERE user_id=$1`, [userId])).rows.forEach(r => add(r.email));
    (await pool.query(`SELECT from_email, cc_email FROM outbound_clients WHERE user_id=$1`, [userId])).rows.forEach(r => { add(r.from_email); add(r.cc_email); });
  } catch (_) {}
  _tdCache.set(userId, { t: Date.now(), set });
  return set;
}
async function _isTeamAddr(pool, userId, addr) {
  const m = String(addr || '').toLowerCase().match(/@([a-z0-9.-]+\.[a-z]{2,})$/);
  return !m || (await _teamDomains(pool, userId)).has(m[1]);
}

// ── Respuesta automática de ausencia: se detecta la fecha de regreso y se aplazan sus próximos pasos hasta que vuelva ──
const _MESES = { enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, junio: 6, jun: 6, julio: 7, jul: 7, agosto: 8, ago: 8, septiembre: 9, setiembre: 9, sep: 9, sept: 9, octubre: 10, oct: 10, noviembre: 11, nov: 11, diciembre: 12, dic: 12,
  january: 1, jan: 1, february: 2, march: 3, april: 4, apr: 4, may: 5, june: 6, july: 7, august: 8, aug: 8, september: 9, october: 10, november: 11, december: 12, dec: 12 };
function parseReturnDate(text, ref, opts) {
  ref = ref || new Date();
  const pastMode = !!(opts && opts.past);   // true: busca fechas YA PASADAS (respuesta automática desactualizada)
  const t = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 2500);
  const lo = pastMode ? new Date(ref.getTime() - 150 * 86400000) : new Date(ref.getTime() - 86400000), hi = pastMode ? new Date(ref.getTime() - 86400000) : new Date(ref.getTime() + 150 * 86400000), found = [];
  const push = (d, mo, y) => {
    if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12)) return;
    let yy = y ? (y < 100 ? 2000 + y : y) : ref.getUTCFullYear();
    let dt = new Date(Date.UTC(yy, mo - 1, d, 12));
    if (!y && !pastMode && dt < lo) dt = new Date(Date.UTC(yy + 1, mo - 1, d, 12));
    if (dt >= lo && dt <= hi) found.push(dt);
  };
  let m;
  const re1 = /(\d{1,2})(?:st|nd|rd|th|o)?\s*(?:de\s+|of\s+)?([a-z]{3,10})\.?(?:\s*(?:de|,)?\s*(\d{4}))?/g;   // 21 de octubre · 21st october
  while ((m = re1.exec(t))) if (_MESES[m[2]]) push(+m[1], _MESES[m[2]], m[3] ? +m[3] : 0);
  const re2 = /([a-z]{3,10})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/g;                                // october 21st
  while ((m = re2.exec(t))) if (_MESES[m[1]]) push(+m[2], _MESES[m[1]], m[3] ? +m[3] : 0);
  const re3 = /\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/g;                                              // 21/10 · 21-10-2026
  while ((m = re3.exec(t))) push(+m[1], +m[2], m[3] ? +m[3] : 0);
  return found.length ? new Date(Math.max(...found.map(d => d.getTime()))) : null;
}
async function _onOoo(pool, mb, contact, parsed, snippet, imapUid) {
  try {
    const txtOoo = (parsed.subject || '') + ' ' + snippet, refOoo = parsed.date || new Date();
    const ret = parseReturnDate(txtOoo, refOoo);
    // Respuesta automática DESACTUALIZADA: solo menciona fechas que ya pasaron (la ausencia terminó o es un aviso viejo): no hay nada que aplazar.
    if (!ret && parseReturnDate(txtOoo, refOoo, { past: true })) {
      await pool.query(`INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,'nota','email',$3,NOW(),'hecha')`,
        [mb.user_id, contact.id, 'Respuesta automática de ausencia con fechas ya pasadas (aviso desactualizado) — no se aplazó nada']);
      return 0;
    }
    if (ret) await pool.query(`UPDATE lm_inbox_messages SET ooo_hasta=$3 WHERE mailbox_id=$1 AND imap_uid=$2`, [mb.id, imapUid, ret.toISOString().slice(0, 10)]);
    // Sus pasos pendientes se aplazan hasta el día siguiente a su regreso (sin fecha reconocible: 7 días). No cambia su disposición ni pausa la secuencia.
    const r = await pool.query(
      `UPDATE lm_contact_sequences SET next_action_at = GREATEST(COALESCE(next_action_at, NOW()), $3::timestamptz)
        WHERE user_id=$1 AND contact_id=$2 AND estado='activo' AND (next_action_at IS NULL OR next_action_at < $3::timestamptz)`,
      [mb.user_id, contact.id, ret ? new Date(ret.getTime() + 36 * 3600e3).toISOString() : new Date(Date.now() + 7 * 86400e3).toISOString()]);
    const f = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    await pool.query(`INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado) VALUES ($1,$2,'nota','email',$3,NOW(),'hecha')`,
      [mb.user_id, contact.id, 'Respuesta automática: fuera de oficina' + (ret ? ' hasta el ' + f(ret) : ' (sin fecha de regreso)') + (r.rowCount ? ' — sus próximos pasos se aplazaron ' + (ret ? 'hasta que vuelva' : '7 días') : '')]);
    return r.rowCount;
  } catch (e) { console.warn('[imap-watcher] ooo:', e.message); return 0; }
}

async function _onReply(pool, mb, contact, parsed, snippet) {
  // Auto-pausa TODAS las secuencias activas del contacto (jamás seguir tras respuesta).
  // paused_reason normalizado a 'reply_received' (mismo código que usa el endpoint de
  // disposición manual, así el histórico queda consistente).
  const paused = await pool.query(
    `UPDATE lm_contact_sequences SET estado='respondido', paused_reason='reply_received', next_action_at=NULL
      WHERE user_id=$1 AND contact_id=$2 AND estado='activo'`,
    [mb.user_id, contact.id]
  );
  // disposition='respondio' solo si estaba vacía (no pisa una decisión humana previa).
  const setDisp = await pool.query(
    `UPDATE lm_contacts SET disposition='respondio', updated_at=NOW()
      WHERE id=$1 AND (disposition='' OR disposition IS NULL)`,
    [contact.id]
  );
  // el cambio automático de estado queda en el historial (con la fecha real de la respuesta), igual que los cambios hechos a mano
  if (setDisp.rowCount) await pool.query(
    `INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, nota, fecha, estado)
     VALUES ($1,$2,$3,'disposition_change','Estado: (sin estado) → Respondió (sin calificar)',$4,'hecha')`,
    [mb.user_id, contact.id, mb.outbound_client_id, parsed.date || new Date()]).catch(() => {});
  // Pipeline automático: solo hacia adelante (nuevo/contactado → respondio).
  await pool.query(
    `UPDATE lm_contacts SET estado='respondio', updated_at=NOW()
      WHERE id=$1 AND estado IN ('nuevo','contactado')`,
    [contact.id]
  );
  // Último mensaje enviado a este contacto → replied (métricas de secuencia).
  await pool.query(
    `UPDATE lm_messages SET estado='replied', replied_at=NOW()
      WHERE id = (SELECT id FROM lm_messages
                   WHERE user_id=$1 AND contact_id=$2 AND estado='sent'
                   ORDER BY sent_at DESC NULLS LAST LIMIT 1)`,
    [mb.user_id, contact.id]
  );
  await pool.query(
    `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
     VALUES ($1,$2,'respuesta','email',$3,NOW(),'hecha')`,
    [mb.user_id, contact.id,
     `Respondió a "${parsed.subject || '(sin asunto)'}"${snippet ? ' — ' + snippet.slice(0, 200) : ''}`]
  );
  // Registrar la pausa como evento (para el timeline).
  if (paused.rowCount > 0) {
    await pool.query(
      `INSERT INTO activities (user_id, contact_id, tipo, nota, fecha, estado)
       VALUES ($1,$2,'pausa_secuencia',$3,NOW(),'hecha')`,
      [mb.user_id, contact.id,
       `Secuencia pausada (${paused.rowCount}) — motivo: respuesta recibida por email. Requiere decisión humana para reanudar.`]
    ).catch(() => {});
  }
  // Tarea de revisión idempotente: si ya hay una pendiente para este contacto, no crear otra.
  const { rows: existing } = await pool.query(
    `SELECT id FROM activities WHERE user_id=$1 AND contact_id=$2 AND tipo='revisar_respuesta' AND estado='pendiente' LIMIT 1`,
    [mb.user_id, contact.id]);
  if (!existing.length) {
    await pool.query(
      `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
       VALUES ($1,$2,'revisar_respuesta','email',$3,NOW(),'pendiente')`,
      [mb.user_id, contact.id,
       `Revisar respuesta: "${(parsed.subject || '(sin asunto)').slice(0, 100)}"${snippet ? ' — ' + snippet.slice(0, 120) : ''}`]
    ).catch(() => {});
  }
  console.log(`[imap-watcher] respuesta de ${contact.email} → auto-pausa (${paused.rowCount} secuencias) + tarea revisión`);
}

async function _onBounce(pool, mb, parsed) {
  const candidates = bounceRecipients(parsed);
  if (!candidates.length) return null;
  const { rows: [contact] } = await pool.query(
    `SELECT id, email FROM lm_contacts WHERE user_id=$1 AND LOWER(email) = ANY($2) LIMIT 1`,
    [mb.user_id, candidates]
  );
  if (!contact) return null;
  await pool.query(
    `UPDATE lm_messages SET estado='bounced'
      WHERE id = (SELECT id FROM lm_messages
                   WHERE user_id=$1 AND contact_id=$2 AND estado='sent'
                   ORDER BY sent_at DESC NULLS LAST LIMIT 1)`,
    [mb.user_id, contact.id]
  );
  await pool.query(`UPDATE lm_contacts SET email_status='invalid', updated_at=NOW() WHERE id=$1`, [contact.id]);
  await pool.query(
    `UPDATE lm_contact_sequences SET estado='pausado', paused_reason='email_invalido', next_action_at=NULL
      WHERE user_id=$1 AND contact_id=$2 AND estado='activo'`,
    [mb.user_id, contact.id]
  );
  await pool.query(
    `INSERT INTO activities (user_id, contact_id, tipo, canal, nota, fecha, estado)
     VALUES ($1,$2,'tarea','email',$3,NOW(),'pendiente')`,
    [mb.user_id, contact.id, `Rebote: el email ${contact.email} no existe — corregir dato para reanudar`]
  );
  console.log(`[imap-watcher] rebote de ${contact.email} → email inválido + pausa`);
  return contact;
}

// ── Un buzón ─────────────────────────────────────────────────────────

async function _checkMailbox(pool, mb) {
  // auth: password (basic) o accessToken (OAuth); el helper elige y refresca si toca.
  const authBlock = await getMailboxAuth(pool, mb);
  const auth = authBlock.accessToken
    ? { user: authBlock.user, accessToken: authBlock.accessToken }
    : { user: authBlock.user, pass: authBlock.pass };
  const client = new ImapFlow({
    host: mb.imap_host, port: mb.imap_port, secure: true,
    auth, logger: false, emitLogs: false,
  });
  // sin este oyente, un cierre inesperado del servidor de correo se imprimía como error sin control («Connection not available»); el fallo ya se recoge abajo
  client.on('error', () => {});
  await client.connect();
  try {
    const box = await client.mailboxOpen('INBOX');
    const uidValidity = Number(box.uidValidity || 0);
    const uidNext     = Number(box.uidNext || 1);

    // Primera vez o carpeta reseteada: anclar cursor al final, sin procesar histórico.
    if (!mb.imap_last_uid || Number(mb.imap_uidvalidity) !== uidValidity) {
      await pool.query(
        `UPDATE lm_mailboxes SET imap_uidvalidity=$1, imap_last_uid=$2, last_checked_at=NOW(), last_error='' WHERE id=$3`,
        [uidValidity, uidNext - 1, mb.id]
      );
      return { anchored: true, procesados: 0 };
    }

    const lastUid = Number(mb.imap_last_uid);
    let maxUid = lastUid;
    let procesados = 0;

    // `${lastUid+1}:*` devuelve al menos el último mensaje aunque su UID sea menor → filtrar.
    for await (const msg of client.fetch(`${lastUid + 1}:*`, { uid: true, source: { maxLength: MAX_SOURCE } }, { uid: true })) {
      if (msg.uid <= lastUid) continue;
      // Tope por pasada: el cursor NO avanza más allá de lo procesado (antes se saltaba el resto y esos correos —posibles respuestas— se perdían para siempre); el resto se lee en la siguiente pasada.
      if (procesados >= MAX_PER_TICK) break;
      if (msg.uid > maxUid) maxUid = msg.uid;
      procesados++;

      try {
        const parsed = await simpleParser(msg.source);
        let tipo = classify(parsed);
        const fromAddr = (parsed.from?.value?.[0]?.address || '').toLowerCase();
        const fromName = parsed.from?.value?.[0]?.name || '';
        if (!fromAddr) continue;
        if (fromAddr === String(mb.email).toLowerCase()) continue; // eco de nosotros mismos

        let contact = null;
        if (tipo === 'bounce') {
          contact = await _onBounce(pool, mb, parsed);
        } else {
          const { rows } = await pool.query(
            `SELECT id, email, nombre, apellido FROM lm_contacts
              WHERE user_id=$1 AND (LOWER(email)=$2 OR LOWER(email_personal)=$2) LIMIT 1`,
            [mb.user_id, fromAddr]
          );
          contact = rows[0] || null;

          // No es el prospecto quien escribe (es otra persona — típicamente alguien del
          // equipo llevando la cuenta, o alguien que Jenny puso en copia, respondiendo
          // dentro del mismo hilo). Igual vale guardarlo para ver la conversación completa.
          // Se marca 'equipo' (no 'reply') para que no dispare la auto-pausa de secuencia
          // ni cambie la disposición — el prospecto no respondió, solo alguien le escribió.
          if (!contact) {
            // 1) Por HILO real (In-Reply-To/References contra el Message-ID de algo que
            //    Nova mandó o recibió antes de/para ese contacto): funciona incluso con un
            //    "Responder" simple que solo vuelve al buzón, sin mencionar al prospecto en
            //    ningún lado del mensaje nuevo — es la forma confiable de saber de qué
            //    conversación se trata.
            const refs = [parsed.inReplyTo, ...(Array.isArray(parsed.references) ? parsed.references : (parsed.references ? [parsed.references] : []))].filter(Boolean);
            if (refs.length) {
              const { rows: trows } = await pool.query(
                `SELECT contact_id FROM lm_messages WHERE user_id=$1 AND smtp_message_id=ANY($2) AND contact_id IS NOT NULL
                 UNION
                 SELECT contact_id FROM lm_inbox_messages WHERE user_id=$1 AND message_id=ANY($2) AND contact_id IS NOT NULL
                 LIMIT 1`,
                [mb.user_id, refs]
              );
              if (trows[0]) {
                const { rows: crows } = await pool.query(
                  `SELECT id, email, nombre, apellido FROM lm_contacts WHERE id=$1`, [trows[0].contact_id]);
                if (crows[0]) {
                  contact = crows[0];
                  // Responde DENTRO del hilo que Nova abrió con este contacto: si quien escribe es de fuera de tu equipo, es la RESPUESTA del
                  // prospecto (desde otra dirección: un alias, un compañero, otro correo suyo), no un mensaje interno. Solo si es de tu lado cuenta como 'equipo'.
                  if (tipo === 'reply' && !(await _isTeamAddr(pool, mb.user_id, fromAddr))) {
                    // la nueva dirección queda guardada para reconocerla directamente la próxima vez
                    await pool.query(`UPDATE lm_contacts SET email_personal=$2 WHERE id=$1 AND COALESCE(email_personal,'')='' AND LOWER(email) <> $2`, [contact.id, fromAddr]).catch(() => {});
                  } else if (tipo !== 'ooo') tipo = 'equipo';
                }
              }
            }
            // 1b) Sin hilo reconocible (correos enviados antes de guardar el Message-ID real): por DOMINIO del remitente + ASUNTO de lo que Nova envió
            //     (60 días). Solo si identifica a un único contacto; así una respuesta de otra dirección de la misma empresa no se pierde.
            if (!contact && tipo === 'reply') {
              const dm = fromAddr.split('@')[1] || '', subj = String(parsed.subject || '').replace(/^\s*((re|fw|fwd|rv|enc|res)\s*:\s*)+/i, '').trim().toLowerCase();
              if (subj && dm && !_FREE_DOMAINS.has(dm) && !(await _isTeamAddr(pool, mb.user_id, fromAddr))) {
                const { rows: srows } = await pool.query(
                  `SELECT DISTINCT m.contact_id FROM lm_messages m JOIN lm_contacts k ON k.id=m.contact_id
                    WHERE m.user_id=$1 AND m.estado IN ('sent','replied') AND m.sent_at > NOW() - interval '60 days'
                      AND lower(btrim(regexp_replace(m.asunto, '^\\s*((re|fw|fwd|rv|enc|res)\\s*:\\s*)+', '', 'i'))) = $2
                      AND split_part(lower(k.email), '@', 2) = $3`, [mb.user_id, subj, dm]);
                if (srows.length === 1) {
                  const { rows: crows } = await pool.query(`SELECT id, email, nombre, apellido FROM lm_contacts WHERE id=$1`, [srows[0].contact_id]);
                  if (crows[0]) {
                    contact = crows[0];
                    await pool.query(`UPDATE lm_contacts SET email_personal=$2 WHERE id=$1 AND COALESCE(email_personal,'')='' AND LOWER(email) <> $2`, [contact.id, fromAddr]).catch(() => {});
                  }
                }
              }
            }
            // 2) Si no hay hilo reconocible (mensaje nuevo, no una respuesta), por
            //    DESTINATARIO (To/Cc) contra los contactos del CRM — cubre a alguien
            //    escribiéndole fresco al prospecto con este buzón en copia.
            if (!contact) {
              const recipients = [..._addrList(parsed.to), ..._addrList(parsed.cc)].filter(a => a !== fromAddr);
              if (recipients.length) {
                const { rows: rrows } = await pool.query(
                  `SELECT id, email, nombre, apellido FROM lm_contacts
                    WHERE user_id=$1 AND (LOWER(email)=ANY($2) OR LOWER(email_personal)=ANY($2)) LIMIT 1`,
                  [mb.user_id, recipients]
                );
                if (rrows[0]) { contact = rrows[0]; tipo = 'equipo'; }
              }
            }
          }
        }

        // Solo guardar lo relevante: contacto del CRM, o rebote (aunque no matchee).
        if (!contact && tipo !== 'bounce') continue;

        const snippet = cleanBody(parsed);
        await pool.query(
          `INSERT INTO lm_inbox_messages
             (user_id, mailbox_id, outbound_client_id, contact_id, imap_uid, message_id,
              in_reply_to, from_email, from_name, asunto, cuerpo, tipo, received_at,
              to_emails, cc_emails, cuerpo_html)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
           ON CONFLICT (mailbox_id, imap_uid) DO NOTHING`,
          [mb.user_id, mb.id, mb.outbound_client_id, contact ? contact.id : null, msg.uid,
           parsed.messageId || '', parsed.inReplyTo || '', fromAddr, fromName,
           (parsed.subject || '').slice(0, 500), snippet, tipo,
           parsed.date || new Date(), _dirs(parsed.to), _dirs(parsed.cc), htmlOf(parsed)]
        );

        if (tipo === 'reply' && contact) await _onReply(pool, mb, contact, parsed, snippet);
        if (tipo === 'ooo' && contact) await _onOoo(pool, mb, contact, parsed, snippet, msg.uid);
        // OOO: se guarda para el Inbox pero NO pausa (el contacto no respondió de verdad).
        // 'equipo' (alguien más escribe sobre/con el contacto en copia — no el prospecto)
        // antes solo quedaba en lm_inbox_messages, invisible en la ficha del contacto y en
        // el portal. Pedido explícito 2026-09-25: "que el sistema... internamente dentro
        // del software reconozca lo que está haciendo" — un correo de un tercero que
        // menciona/copia a un contacto ya guardado debe verse en su actividad, sin tocar
        // su disposición (no es que el prospecto respondió).
        if (tipo === 'equipo' && contact) {
          const toList = _dirs(parsed.to), ccList = _dirs(parsed.cc);
          const nota = `Correo detectado en tu buzón relacionado con este contacto (no es una respuesta suya) — `
            + `de: ${fromName ? fromName + ' ' : ''}<${fromAddr}>` + (toList ? ` · para: ${toList}` : '') + (ccList ? ` · cc: ${ccList}` : '')
            + (parsed.subject ? ` · asunto: "${String(parsed.subject).slice(0, 200)}"` : '');
          await pool.query(
            `INSERT INTO activities (user_id, contact_id, outbound_client_id, tipo, canal, nota, fecha, estado)
             VALUES ($1,$2,$3,'nota','email',$4,NOW(),'hecha')`,
            [mb.user_id, contact.id, mb.outbound_client_id, nota]
          ).catch(() => {});
        }
      } catch (e) {
        console.warn(`[imap-watcher] ${mb.email} uid ${msg.uid}:`, e.message);
      }
    }

    await pool.query(
      `UPDATE lm_mailboxes SET imap_last_uid=$1, last_checked_at=NOW(), last_error='' WHERE id=$2`,
      [maxUid, mb.id]
    );
    return { anchored: false, procesados };
  } finally {
    await client.logout().catch(() => {});
  }
}

// ── Tick global ──────────────────────────────────────────────────────

let _runningSince = 0;
async function tick(pool) {
  // Watchdog anti-cuelgue (ver sendEngine): un IMAP que nunca responde no debe
  // matar el vigilante para siempre. A los 10 min se libera.
  if (_running && Date.now() - _runningSince < 10 * 60 * 1000) return;
  if (_running) console.warn('[imap-watcher] tick anterior colgado >10min — watchdog lo libera');
  _running = true; _runningSince = Date.now();
  try {
    const { rows: boxes } = await pool.query(
      `SELECT * FROM lm_mailboxes WHERE estado='conectado' AND imap_host <> '' AND nv_cli_activo(outbound_client_id) ORDER BY id`
    );
    for (const mb of boxes) {
      try {
        const r = await _checkMailbox(pool, mb);
        if (r.procesados) console.log(`[imap-watcher] ${mb.email}: ${r.procesados} mensajes nuevos`);
      } catch (e) {
        // login caído / servidor no responde: registrar sin marcar el buzón como roto
        // (un blip de red no debe apagar el envío; solo se refleja en last_error).
        // Antes se guardaba e.message crudo, que en imapflow suele ser "Command failed"
        // sin más; el detalle real está en propiedades laterales (responseText). El
        // helper _friendlyErr las lee y traduce a algo accionable ("activa IMAP en Zoho",
        // "el tenant Microsoft bloquea auth básica", etc.).
        const msg = _friendlyErr(e, { host: mb.imap_host, provider: mb.provider });
        console.warn(`[imap-watcher] ${mb.email}:`, msg);
        await pool.query(
          `UPDATE lm_mailboxes SET last_checked_at=NOW(), last_error=$1 WHERE id=$2`,
          [('IMAP: ' + msg).slice(0, 500), mb.id]
        ).catch(() => {});
      }
    }
  } catch (e) {
    console.warn('[imap-watcher] tick:', e.message);
  } finally { _running = false; }
}

function startImapWatcher(pool) {
  if (_timer) return;
  _timer = setInterval(() => tick(pool), TICK_MS);
  _timer.unref?.();
  // Primer chequeo al minuto de arrancar (deja que el boot termine tranquilo).
  setTimeout(() => tick(pool), 60 * 1000).unref?.();
  console.log('[imap-watcher] started (tick 3min)');
}


// Re-lee de IMAP los correos YA guardados (últimos N días) y, si traían tablas HTML, vuelve a guardar el cuerpo con las tablas conservadas.
async function backfillTables(pool, days) {
  const { rows: mbs } = await pool.query('SELECT * FROM lm_mailboxes');
  let fixed = 0, scanned = 0;
  for (const mb of mbs) {
    const { rows } = await pool.query("SELECT id, imap_uid FROM lm_inbox_messages WHERE mailbox_id=$1 AND received_at > NOW() - ($2 || ' days')::interval AND imap_uid > 0 ORDER BY imap_uid", [mb.id, String(days || 90)]);
    if (!rows.length) continue;
    const byUid = new Map(rows.map(r => [Number(r.imap_uid), r.id]));
    let client;
    try {
      const authBlock = await getMailboxAuth(pool, mb);
      const auth = authBlock.accessToken ? { user: authBlock.user, accessToken: authBlock.accessToken } : { user: authBlock.user, pass: authBlock.pass };
      client = new ImapFlow({ host: mb.imap_host, port: mb.imap_port, secure: true, auth, logger: false, emitLogs: false });
      await client.connect();
      await client.mailboxOpen('INBOX');
      for await (const msg of client.fetch([...byUid.keys()].join(','), { uid: true, source: { maxLength: MAX_SOURCE } }, { uid: true })) {
        scanned++;
        const id = byUid.get(Number(msg.uid)); if (!id) continue;
        const parsed = await simpleParser(msg.source);
        if (!parsed.html || !/<table/i.test(parsed.html)) continue;
        await pool.query('UPDATE lm_inbox_messages SET cuerpo=$1 WHERE id=$2', [cleanBody(parsed), id]);
        fixed++;
      }
    } catch (e) { console.log('[backfillTables] buzón ' + mb.id + ': ' + e.message); }
    finally { try { if (client) await client.logout(); } catch (_) {} }
  }
  return { scanned, fixed };
}

// Trae del buzón los correos ORIGINALES (con adjuntos e imágenes a tamaño completo) para reenviarlos. items: [{id, uid, mid}] de UN buzón.
// Devuelve Map(id de lm_inbox_messages → correo ya analizado). Lo que no se encuentre (movido o borrado del buzón) simplemente no aparece.
const FWD_MAX = 30 * 1024 * 1024;
async function fetchOriginals(pool, mailboxId, items) {
  const out = new Map(); if (!items || !items.length) return out;
  const { rows: [mb] } = await pool.query('SELECT * FROM lm_mailboxes WHERE id=$1', [mailboxId]);
  if (!mb || !mb.imap_host) return out;
  const norm = x => String(x || '').replace(/[<>\s]/g, '').toLowerCase();
  let client;
  try {
    const authBlock = await getMailboxAuth(pool, mb);
    const auth = authBlock.accessToken ? { user: authBlock.user, accessToken: authBlock.accessToken } : { user: authBlock.user, pass: authBlock.pass };
    client = new ImapFlow({ host: mb.imap_host, port: mb.imap_port, secure: true, auth, logger: false, emitLogs: false });
    client.on('error', () => {});
    await client.connect();
    await client.mailboxOpen('INBOX', { readOnly: true });
    for (const it of items) {
      try {
        const mid = norm(it.mid), q = { uid: true, envelope: true, source: { maxLength: FWD_MAX } };
        let msg = Number(it.uid) > 0 ? await client.fetchOne(String(Number(it.uid)), q, { uid: true }) : null;
        if (msg && mid && norm(msg.envelope && msg.envelope.messageId) !== mid) msg = null;   // el UID ya no es ese correo (cambió el buzón): se busca por su Message-ID
        if (!msg && mid) {
          const found = await client.search({ header: { 'message-id': String(it.mid).trim() } }, { uid: true });
          if (found && found.length) msg = await client.fetchOne(String(found[0]), q, { uid: true });
        }
        if (msg && msg.source) out.set(it.id, await simpleParser(msg.source, { skipImageLinks: true }));   // deja las imágenes incrustadas como cid: (a tamaño completo) en vez de convertirlas a data:
      } catch (e) { console.log('[fetchOriginals] correo ' + it.id + ': ' + e.message); }
    }
  } catch (e) { console.log('[fetchOriginals] buzón ' + mailboxId + ': ' + e.message); }
  finally { try { if (client) await client.logout(); } catch (_) {} }
  return out;
}

// Vuelve a leer de IMAP los correos YA guardados y les añade su HTML (para ver los anteriores con formato).
async function backfillHtml(pool, days) {
  const { rows: mbs } = await pool.query('SELECT * FROM lm_mailboxes');
  let done = 0, scanned = 0;
  for (const mb of mbs) {
    const { rows } = await pool.query("SELECT id, imap_uid FROM lm_inbox_messages WHERE mailbox_id=$1 AND cuerpo_html IS NULL AND imap_uid > 0 AND received_at > NOW() - ($2 || ' days')::interval ORDER BY imap_uid", [mb.id, String(days || 90)]);
    if (!rows.length) continue;
    const byUid = new Map(rows.map(r => [Number(r.imap_uid), r.id]));
    let client;
    try {
      const authBlock = await getMailboxAuth(pool, mb);
      const auth = authBlock.accessToken ? { user: authBlock.user, accessToken: authBlock.accessToken } : { user: authBlock.user, pass: authBlock.pass };
      client = new ImapFlow({ host: mb.imap_host, port: mb.imap_port, secure: true, auth, logger: false, emitLogs: false });
      await client.connect();
      await client.mailboxOpen('INBOX');
      const seen = new Set();
      for await (const msg of client.fetch([...byUid.keys()].join(','), { uid: true, source: { maxLength: MAX_SOURCE } }, { uid: true })) {
        scanned++;
        const id = byUid.get(Number(msg.uid)); if (!id) continue;
        seen.add(id);
        const parsed = await simpleParser(msg.source);
        await pool.query('UPDATE lm_inbox_messages SET cuerpo_html=$1 WHERE id=$2', [htmlOf(parsed), id]);
        done++;
      }
      // los que ya no están en el buzón se marcan vacíos para no reintentarlos siempre
      for (const id of byUid.values()) if (!seen.has(id)) await pool.query("UPDATE lm_inbox_messages SET cuerpo_html='' WHERE id=$1 AND cuerpo_html IS NULL", [id]);
    } catch (e) { console.log('[backfillHtml] buzón ' + mb.id + ': ' + e.message); }
    finally { try { if (client) await client.logout(); } catch (_) {} }
  }
  return { scanned, done };
}

module.exports = { fetchOriginals, backfillHtml, htmlOf, startImapWatcher, tick, classify, cleanBody, bounceRecipients, backfillTables, onReply: _onReply, onOoo: _onOoo, parseReturnDate, isTeamAddr: _isTeamAddr };

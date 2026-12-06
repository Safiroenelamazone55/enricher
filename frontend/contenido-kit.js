// Contenido · piezas sin pantalla: reglas de cada red, formato de texto, revisión del post, hilos, instrucciones para la IA,
// cola de publicación, carruseles (texto → láminas) y escritura de PDF/ZIP. Funciona en el navegador (window.ContentKit) y en Node (pruebas).
(function (root, fabrica) {
  const kit = fabrica();
  if (typeof module !== 'undefined' && module.exports) module.exports = kit; else root.ContentKit = kit;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // ── Redes ──
  // corte = caracteres visibles antes de «ver más» (aproximado: cada red lo decide según el ancho de la pantalla).
  const REDES = {
    linkedin: { n: 'LinkedIn', corto: 'in', max: 3000, corte: 210, corteMovil: 140, lineas: 3, tags: [0, 5], color: '#0A66C2', url: 'https://www.linkedin.com/feed/?shareActive=true' },
    instagram: { n: 'Instagram', corto: 'IG', max: 2200, corte: 125, corteMovil: 125, lineas: 2, tags: [1, 5], color: '#C13584', url: 'https://www.instagram.com/' },
    facebook: { n: 'Facebook', corto: 'FB', max: 63206, corte: 480, corteMovil: 230, lineas: 5, tags: [0, 3], color: '#1877F2', url: 'https://business.facebook.com/' },
    x: { n: 'X', corto: 'X', max: 280, corte: 280, corteMovil: 280, lineas: 40, tags: [0, 2], color: '#111111', url: 'https://x.com/compose/post' },
    threads: { n: 'Threads', corto: 'Th', max: 500, corte: 500, corteMovil: 500, lineas: 40, tags: [0, 1], color: '#111111', url: 'https://www.threads.net/' },
    tiktok: { n: 'TikTok', corto: 'TT', max: 2200, corte: 100, corteMovil: 80, lineas: 2, tags: [1, 5], color: '#111111', url: 'https://www.tiktok.com/upload' },
    youtube: { n: 'YouTube', corto: 'YT', max: 5000, corte: 100, corteMovil: 100, lineas: 2, tags: [0, 15], color: '#FF0000', url: 'https://studio.youtube.com/' },
    pinterest: { n: 'Pinterest', corto: 'Pin', max: 500, corte: 60, corteMovil: 60, lineas: 2, tags: [0, 5], color: '#E60023', url: 'https://www.pinterest.com/pin-builder/' },
    bluesky: { n: 'Bluesky', corto: 'Bs', max: 300, corte: 300, corteMovil: 300, lineas: 40, tags: [0, 2], color: '#1185FE', url: 'https://bsky.app/' },
    telegram: { n: 'Telegram', corto: 'Tg', max: 4096, corte: 4096, corteMovil: 4096, lineas: 80, tags: [0, 3], color: '#229ED9', url: 'https://web.telegram.org/' },
  };
  const ORDEN = ['linkedin', 'instagram', 'facebook', 'x', 'threads', 'tiktok', 'youtube', 'pinterest', 'bluesky', 'telegram'];

  const RE_URL = /\bhttps?:\/\/[^\s]+|\bwww\.[^\s]+/gi;
  const RE_TAG = /(^|\s)#[\p{L}\p{N}_]+/gu;
  const RE_EMOJI = /\p{Extended_Pictographic}/gu;
  const hashtags = t => (String(t || '').match(RE_TAG) || []).map(s => s.trim());

  // X cuenta cada enlace como 23 y cada emoji (y los caracteres CJK) como 2.
  function largo(red, texto) {
    const t = String(texto || '');
    if (red !== 'x') return t.length;
    let n = 0;
    const sinUrl = t.replace(RE_URL, () => { n += 23; return ''; });
    for (const ch of sinUrl) { const c = ch.codePointAt(0); if (c === 0xFE0F || c === 0x200D) continue; n += (c >= 0x1100 && !(c >= 0x2000 && c <= 0x206F)) ? 2 : 1; }
    return n;
  }

  // Lo que se ve antes de «ver más»
  function corte(red, texto, movil) {
    const r = REDES[red] || REDES.linkedin, lim = movil ? r.corteMovil : r.corte;
    const lineas = String(texto || '').split('\n'); let vis = lineas.slice(0, r.lineas).join('\n'), cortado = lineas.length > r.lineas;
    if (vis.length > lim) { vis = vis.slice(0, lim).replace(/\s+\S*$/, ''); cortado = true; }
    return { vis, cortado, lim };
  }

  // ── Formato (LinkedIn y las demás no tienen negrita: se usan letras Unicode que se ven en negrita o cursiva) ──
  const ALFA = { negrita: [0x1D5D4, 0x1D5EE, 0x1D7EC], cursiva: [0x1D608, 0x1D622, 0] };
  function plano(t) {
    let out = '';
    for (const ch of String(t || '')) {
      const c = ch.codePointAt(0); let r = ch;
      for (const [mayus, minus, num] of Object.values(ALFA)) {
        if (c >= mayus && c < mayus + 26) r = String.fromCharCode(65 + c - mayus);
        else if (c >= minus && c < minus + 26) r = String.fromCharCode(97 + c - minus);
        else if (num && c >= num && c < num + 10) r = String.fromCharCode(48 + c - num);
      }
      out += r;
    }
    return out.normalize('NFC');
  }
  function estilo(texto, cual) {
    const [mayus, minus, num] = ALFA[cual];
    let out = '';
    for (const ch of plano(texto).normalize('NFD')) {
      const c = ch.charCodeAt(0);
      if (ch.length === 1 && c >= 65 && c <= 90) out += String.fromCodePoint(mayus + c - 65);
      else if (ch.length === 1 && c >= 97 && c <= 122) out += String.fromCodePoint(minus + c - 97);
      else if (num && ch.length === 1 && c >= 48 && c <= 57) out += String.fromCodePoint(num + c - 48);
      else out += ch;
    }
    return out;
  }
  const tieneEstilo = (t, cual) => { const [mayus, minus] = ALFA[cual]; for (const ch of String(t || '')) { const c = ch.codePointAt(0); if ((c >= mayus && c < mayus + 26) || (c >= minus && c < minus + 26)) return true; } return false; };
  const alternar = (t, cual) => (tieneEstilo(t, cual) ? plano(t) : estilo(t, cual));
  const RE_MARCA = /^\s*(?:[•→✅▸◦‣-]|\d+[.)])\s+/u;
  function lista(texto, marca) {
    const ls = String(texto || '').split('\n'), llenas = ls.filter(l => l.trim());
    const ya = llenas.length && llenas.every(l => (marca === '1' ? /^\s*\d+[.)]\s+/.test(l) : l.trim().startsWith(marca + ' ')));
    let n = 0;
    return ls.map(l => { if (!l.trim()) return l; const base = l.replace(RE_MARCA, ''); if (ya) return base; return (marca === '1' ? (++n) + '. ' : marca + ' ') + base; }).join('\n');
  }
  // Deja cada frase larga en su propio párrafo: lo que más se lee en el celular
  function airear(texto) {
    return String(texto || '').split(/\n{2,}/).map(p => {
      if (p.length < 220 || /\n/.test(p) || RE_MARCA.test(p)) return p;
      const frases = p.match(/[^.!?…]+(?:[.!?…]+["»”)]?|$)/g) || [p], out = [];
      let acc = '';
      for (const f of frases) { const s = f.trim(); if (!s) continue; if (acc && (acc + ' ' + s).length > 140) { out.push(acc); acc = s; } else acc = acc ? acc + ' ' + s : s; }
      if (acc) out.push(acc);
      return out.join('\n\n');
    }).join('\n\n').replace(/\n{3,}/g, '\n\n');
  }

  // ── Revisión del post: reglas claras, sin IA; cada punto dice qué hacer ──
  function revisar(red, texto, ctx) {
    const r = REDES[red] || REDES.linkedin, t = String(texto || '').trim(), c = ctx || {};
    if (!t) return { puntos: 0, items: [] };
    const items = [], add = (estado, peso, titulo, ayuda) => items.push({ estado, peso, t: titulo, d: estado === 'ok' ? '' : ayuda });
    const lineas = t.split('\n'), primera = lineas.find(l => l.trim()) || '', n = largo(red, t), tags = hashtags(t), enlaces = t.match(RE_URL) || [];
    const parrafos = t.split(/\n{2,}/), frases = plano(t).replace(RE_URL, '').split(/(?<=[.!?…])\s+|\n+/).filter(f => f.trim().split(/\s+/).length > 1);
    const palabras = frases.reduce((s, f) => s + f.trim().split(/\s+/).length, 0), media = frases.length ? palabras / frases.length : 0;
    const cierre = lineas.filter(l => l.trim() && !/^\s*(#[\p{L}\p{N}_]+\s*)+$/u.test(l)).slice(-2).join(' ');
    const pideAlgo = /[?¿]|\b(comenta|escr[ií]beme|d[ée]jame|cu[eé]ntame|comparte|gu[áa]rdalo|s[íi]gueme|agenda|descarga|link|enlace|comment|share|follow|dm me|save this|book|kommentier|schreib)\b/i.test(plano(cierre));

    add(n <= r.max ? 'ok' : 'mal', 3, `Cabe en ${r.n} (${n}/${r.max})`, red === 'x' ? 'Recorta o publícalo como hilo.' : 'Recorta el texto: no se podrá publicar así.');
    const gancho = plano(primera).length;
    if (red !== 'x' && red !== 'threads') add(gancho <= r.corteMovil ? (gancho >= 15 ? 'ok' : 'ojo') : 'ojo', 3, 'Gancho que se ve entero', gancho < 15 ? 'La primera línea dice poco: pon ahí la tensión o la cifra.' : `La primera línea tiene ${gancho} caracteres; en el celular se ven unos ${r.corteMovil}.`);
    if (red === 'linkedin') {
      add(lineas.length > 1 && !(lineas[1] || '').trim() ? 'ok' : 'ojo', 1, 'Aire después del gancho', 'Deja una línea en blanco tras la primera: invita a abrir «ver más».');
      add(parrafos.every(p => p.length <= 320 || p.split('\n').length > 2) ? 'ok' : 'ojo', 2, 'Párrafos cortos', 'Hay un bloque muy largo: parte el texto en trozos de 1 a 3 líneas.');
      add(n >= 500 && n <= 2000 ? 'ok' : 'ojo', 1, 'Longitud que suele funcionar', n < 500 ? 'Es corto: con un ejemplo o un dato suele rendir más.' : 'Es largo: quita lo que no aporte.');
      add(!enlaces.length ? 'ok' : 'ojo', 2, 'Sin enlaces en el texto', 'LinkedIn suele mostrar menos los posts con enlace: ponlo en el primer comentario.');
    }
    if (red !== 'x' && red !== 'threads') add(!media || media <= 20 ? 'ok' : 'ojo', 1, 'Frases fáciles de leer', `Tus frases promedian ${Math.round(media)} palabras; intenta quedarte por debajo de 20.`);
    const [minT, maxT] = r.tags;
    add(tags.length > maxT ? (red === 'instagram' ? 'mal' : 'ojo') : tags.length < minT ? 'ojo' : 'ok', red === 'instagram' ? 2 : 1,
      maxT ? `Hashtags: ${tags.length} (de ${minT} a ${maxT})` : 'Hashtags', tags.length > maxT ? (red === 'instagram' ? 'Instagram limita a 5 hashtags por publicación.' : `Demasiados: deja como mucho ${maxT}.`) : 'Añade al menos uno relacionado con el tema.');
    add(pideAlgo ? 'ok' : 'ojo', 2, 'Cierra con una pregunta o una acción', 'Termina preguntando algo concreto o diciendo qué hacer.');
    const emojis = (t.match(RE_EMOJI) || []).length;
    add(emojis <= Math.max(6, Math.round(n / 150)) ? 'ok' : 'ojo', 1, 'Emojis con medida', `Hay ${emojis}: demasiados parecen publicidad.`);
    const negr = [...t].filter(ch => tieneEstilo(ch, 'negrita') || tieneEstilo(ch, 'cursiva')).length;
    if (negr) add(negr <= Math.max(60, n * 0.12) ? 'ok' : 'ojo', 1, 'Negrita solo para destacar', 'Mucho texto en negrita/cursiva Unicode no se puede buscar y los lectores de pantalla no lo leen.');
    if (red === 'instagram') {
      add(c.imagenes || c.video ? 'ok' : 'mal', 3, 'Lleva imagen o video', 'Instagram no publica solo texto: adjunta al menos una imagen o un video.');
      add(!enlaces.length ? 'ok' : 'ojo', 1, 'Sin enlaces en el pie', 'En Instagram no se puede hacer clic en ellos: escribe «enlace en la bio».');
      if (c.documento) add('mal', 2, 'Sin PDF', 'Instagram no admite PDF: exporta el carrusel como imágenes.');
    }
    if (red === 'tiktok') add(c.video || c.imagenes ? 'ok' : 'mal', 3, 'Lleva video o fotos', 'TikTok necesita un video o un carrusel de fotos.');
    if (red === 'youtube') add(c.video ? 'ok' : 'mal', 3, 'Lleva video', 'YouTube solo publica videos.');
    if (red === 'pinterest') add(c.imagenes || c.video ? 'ok' : 'mal', 3, 'Lleva imagen o video', 'Un pin necesita una imagen o un video.');
    const total = items.reduce((s, i) => s + i.peso, 0), logrado = items.reduce((s, i) => s + (i.estado === 'ok' ? i.peso : i.estado === 'ojo' ? i.peso * 0.35 : 0), 0);
    let puntos = total ? Math.round(logrado / total * 100) : 0;
    if (items.some(i => i.estado === 'mal')) puntos = Math.min(puntos, 49);
    return { puntos, items };
  }

  // ── Hilos (X / Threads) ──
  function partirHilo(texto, max) {
    const lim = max || 280, red = lim === 280 ? 'x' : 'threads', trozos = [];
    const bloques = String(texto || '').trim().split(/\n{2,}/);
    let acc = '';
    const meter = (s, union) => {
      const prueba = acc ? acc + union + s : s;
      if (largo(red, prueba) <= lim - 6) { acc = prueba; return true; }
      return false;
    };
    for (const b of bloques) {
      if (meter(b, '\n\n')) continue;
      if (acc) { trozos.push(acc); acc = ''; }
      if (meter(b, '')) continue;
      for (const f of b.match(/[^.!?…\n]+(?:[.!?…]+|\n|$)\s*/g) || [b]) {
        const s = f.trim(); if (!s) continue;
        if (meter(s, ' ')) continue;
        if (acc) { trozos.push(acc); acc = ''; }
        if (meter(s, '')) continue;
        for (const w of s.split(/\s+/)) if (!meter(w, ' ')) { if (acc) trozos.push(acc); acc = w; }
      }
    }
    if (acc) trozos.push(acc);
    return trozos.length > 1 ? trozos.map((t, i) => `${t}\n${i + 1}/${trozos.length}`) : trozos;
  }

  // ── Instrucciones para pegar en la IA que ella ya usa ──
  const ACCIONES = {
    ganchos: ['Mejorar el gancho', 'Escribe 5 primeras líneas distintas para este post (cifra, opinión contraria, historia, pregunta y promesa concreta). Numéralas; no reescribas el resto.'],
    mejorar: ['Mejorar el post', 'Reescríbelo para que sea más claro y específico, sin añadir datos que no estén. Devuelve solo el post final.'],
    acortar: ['Acortar', 'Recórtalo aproximadamente a la mitad sin perder la idea principal ni el cierre. Devuelve solo el post final.'],
    versiones: ['3 versiones', 'Dame 3 versiones con enfoques distintos (historia, lista práctica y opinión). Separa cada versión con una línea que diga --- .'],
    adaptar: ['Adaptar a otra red', ''],
    carrusel: ['Convertir en carrusel', 'Conviértelo en un carrusel de 6 a 9 láminas. Formato exacto: separa las láminas con una línea que diga solo --- ; en cada lámina la primera línea es el título (máximo 8 palabras) y debajo 1 a 3 líneas cortas (las viñetas empiezan con "- "). La primera lámina es la portada y la última el llamado a la acción. Puedes marcar una o dos palabras clave de un título entre *asteriscos*. No numeres las láminas. Devuelve solo las láminas.'],
    hashtags: ['Proponer hashtags', 'Propón los mejores hashtags para este post (respeta el máximo de la red) y di en una línea por qué.'],
    idea: ['Escribir desde una idea', 'Escribe el post completo a partir de esta idea o notas. Devuelve solo el post final.'],
  };
  function instruccionIA(accion, o) {
    const op = o || {}, r = REDES[op.red] || REDES.linkedin, v = op.voz || {};
    const voz = [v.nicho && 'De qué hablo: ' + v.nicho, v.audiencia && 'A quién escribo: ' + v.audiencia, v.objetivo && 'Qué busco: ' + v.objetivo, v.tono && 'Cómo escribo: ' + v.tono, v.evitar && 'Nunca: ' + v.evitar, v.llamado_a_la_accion && 'Cómo suelo cerrar: ' + v.llamado_a_la_accion, v.idioma && 'Idioma: ' + v.idioma].filter(Boolean);
    const ej = (v.ejemplos || []).filter(x => String(x || '').trim()).slice(0, 2);
    const dest = REDES[op.destino] || null;
    const tarea = accion === 'adaptar' && dest ? `Adapta este post de ${r.n} para ${dest.n}: máximo ${dest.max} caracteres, ${dest.tags[1] ? 'hasta ' + dest.tags[1] + ' hashtags' : 'sin hashtags'}, con el estilo propio de ${dest.n}. Devuelve solo el post final.` : (ACCIONES[accion] || ACCIONES.mejorar)[1];
    const red = dest || r;
    return [
      `Eres quien escribe mis publicaciones de ${red.n}. ${tarea}`,
      '',
      voz.length ? 'MI VOZ\n' + voz.join('\n') : 'Escribe natural, directo y sin frases de relleno.',
      ej.length ? '\nEJEMPLOS DE CÓMO ESCRIBO (imita el estilo, no copies las frases)\n' + ej.map((x, i) => `Ejemplo ${i + 1}:\n"""\n${String(x).trim().slice(0, 1500)}\n"""`).join('\n') : '',
      '',
      `REGLAS: máximo ${red.max} caracteres. No inventes cifras, clientes ni resultados. Sin comillas alrededor de la respuesta. Escribe en el idioma del texto.`,
      '',
      accion === 'idea' ? 'IDEA / NOTAS' : 'POST',
      '"""',
      String(op.texto || '').trim(),
      '"""',
    ].filter(x => x !== null).join('\n').replace(/\n{3,}/g, '\n\n');
  }

  // ── Carrusel: de texto a láminas ──
  function laminas(texto) {
    const t = String(texto || '').replace(/\r/g, '').trim(); if (!t) return [];
    let bloques = t.split(/^\s*(?:---+|___+|\*\*\*+)\s*$/m).map(b => b.trim()).filter(Boolean);
    if (bloques.length < 2) bloques = t.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
    return bloques.slice(0, 20).map((b, i) => {
      const ls = b.split('\n').map(x => x.trim()).filter(Boolean);
      const titulo = (ls.shift() || '').replace(/^(?:#+\s*|(?:l[áa]mina|slide|diapositiva)\s*\d+\s*[:.\-–]\s*)/i, '');
      return { tipo: i === 0 ? 'portada' : (i === bloques.length - 1 && bloques.length > 2 ? 'cierre' : 'contenido'), titulo, cuerpo: ls.join('\n') };
    });
  }

  // ── Cola de publicación: huecos fijos por semana ──
  // slots: [{dia: 1..7 (lunes = 1), hora: 'HH:MM'}] · ocupados: ['YYYY-MM-DD HH:MM'] · desde: Date
  const p2 = n => String(n).padStart(2, '0');
  const fechaIso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  function huecos(slots, ocupados, desde, cuantos, dias) {
    const out = [], ocu = new Set(ocupados || []), base = new Date(desde || Date.now());
    const lim = dias || 84;
    for (let i = 0; i < lim && out.length < (cuantos || 1); i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      const dia = ((d.getDay() + 6) % 7) + 1;
      for (const s of (slots || []).filter(x => x.dia === dia).sort((a, b) => a.hora.localeCompare(b.hora))) {
        const [h, m] = s.hora.split(':').map(Number);
        const cuando = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
        if (cuando.getTime() <= base.getTime() + 5 * 60000) continue;
        const clave = fechaIso(d) + ' ' + s.hora;
        if (ocu.has(clave)) continue;
        out.push({ fecha: fechaIso(d), hora: s.hora });
        if (out.length >= (cuantos || 1)) break;
      }
    }
    return out;
  }

  // ── PDF de imágenes (una por página, para publicar el carrusel como documento en LinkedIn) ──
  function bytes(s) { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; }
  function unir(partes) { const n = partes.reduce((s, p) => s + p.length, 0), u = new Uint8Array(n); let o = 0; for (const p of partes) { u.set(p, o); o += p.length; } return u; }
  function pdf(paginas) {
    const objs = [], N = paginas.length;
    const idPag = i => 3 + i * 3;
    objs[1] = [bytes('<< /Type /Catalog /Pages 2 0 R >>')];
    objs[2] = [bytes(`<< /Type /Pages /Count ${N} /Kids [${paginas.map((_, i) => idPag(i) + ' 0 R').join(' ')}] >>`)];
    paginas.forEach((p, i) => {
      const id = idPag(i), W = Math.round(p.w * 0.75), H = Math.round(p.h * 0.75);
      const dib = `q ${W} 0 0 ${H} 0 0 cm /Im Do Q`;
      objs[id] = [bytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`)];
      objs[id + 1] = [bytes(`<< /Length ${dib.length} >>\nstream\n${dib}\nendstream`)];
      objs[id + 2] = [bytes(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`), p.jpeg, bytes('\nendstream')];
    });
    const partes = [bytes('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')], pos = []; let off = partes[0].length;
    for (let id = 1; id < objs.length; id++) {
      const trozo = unir([bytes(id + ' 0 obj\n'), ...objs[id], bytes('\nendobj\n')]);
      pos[id] = off; off += trozo.length; partes.push(trozo);
    }
    const xref = `xref\n0 ${objs.length}\n0000000000 65535 f \n${pos.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${off}\n%%EOF\n`;
    partes.push(bytes(xref));
    return unir(partes);
  }

  // ── ZIP sin compresión (las imágenes ya vienen comprimidas) ──
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(archivos) {
    const le = (v, n) => { const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (v >>> (8 * i)) & 255; return u; };
    const partes = [], central = []; let off = 0;
    for (const a of archivos) {
      const nom = new TextEncoder().encode(a.name), crc = crc32(a.data);
      const local = unir([le(0x04034b50, 4), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(a.data.length, 4), le(a.data.length, 4), le(nom.length, 2), le(0, 2), nom, a.data]);
      central.push(unir([le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(a.data.length, 4), le(a.data.length, 4), le(nom.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4), nom]));
      partes.push(local); off += local.length;
    }
    const cd = unir(central);
    return unir([...partes, cd, le(0x06054b50, 4), le(0, 2), le(0, 2), le(archivos.length, 2), le(archivos.length, 2), le(cd.length, 4), le(off, 4), le(0, 2)]);
  }

  return { REDES, ORDEN, ACCIONES, hashtags, largo, corte, plano, estilo, alternar, tieneEstilo, lista, airear, revisar, partirHilo, instruccionIA, laminas, huecos, fechaIso, pdf, zip, crc32 };
});

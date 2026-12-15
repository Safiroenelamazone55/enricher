// Content script de LinkedIn: (1) vigila avisos de bloqueo en cualquier página y (2) ejecuta UNA acción que le pide el service worker
// (invitar, visitar, escribir, o leer aceptaciones / bandeja / notificaciones).
// Principios: ante la duda NO actúa y lo informa; ante un aviso de LinkedIn se detiene; nunca reintenta un envío;
// todas las pausas y escrituras tienen tiempos humanos al azar. Textos, selectores y patrones vienen de Nova (se corrigen sin reinstalar).
(() => {
  const vivo = () => { try { return !!chrome.runtime.id; } catch (_) { return false; } };
  if (window.__flowContenido && window.__flowContenido()) return;
  window.__flowContenido = vivo;
  const sleepLocal = ms => new Promise(r => setTimeout(r, ms));
  // En una pestaña oculta (sobre todo con Chrome minimizado) los temporizadores de la PÁGINA se frenan o se congelan: las esperas largas las cuenta el service worker
  // (la respuesta del mensaje no depende de temporizadores de la página). Si el service worker no contesta, se usa el temporizador local.
  const sleep = ms => (document.hidden && ms >= 250)
    ? new Promise(r => { let fin = false; const f = () => { if (!fin) { fin = true; r(); } }; try { chrome.runtime.sendMessage({ cmd: 'dormir', ms }, () => { if (chrome.runtime.lastError) sleepLocal(ms).then(f); else f(); }); } catch (_) { sleepLocal(ms).then(f); } sleepLocal(ms + 6000).then(f); })
    : sleepLocal(ms);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const norm = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const vis = el => !!(el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
  const R = (codigo, error, detalle, extra) => ({ codigo, error: error || '', detalle: detalle || '', ...(extra || {}) });
  let CFG = null;
  // Migas de pan: si la acción se cuelga, el service worker las pide para saber hasta dónde llegó
  const _t0 = Date.now(), traza = [];
  const marca = s => { traza.push(Math.round((Date.now() - _t0) / 1000) + 's ' + s); if (traza.length > 30) traza.shift(); };
  const cargarConfig = () => new Promise(res => { try { chrome.runtime.sendMessage({ cmd: 'config' }, c => res(c || null)); } catch (_) { res(null); } });
  const T = k => (CFG && CFG.textos && CFG.textos[k]) || [];
  const SEL = k => (CFG && CFG.selectores && CFG.selectores[k]) || '';
  const textOf = el => norm((el.getAttribute('aria-label') || '') + ' ' + (el.innerText || ''));
  const hasAny = (el, words) => words.some(w => textOf(el).includes(w));
  const btns = (root = document) => [...root.querySelectorAll('button, a[role="button"], div[role="button"]')].filter(vis);
  const findBtn = (words, root) => btns(root).find(b => hasAny(b, words));

  // Copia simplificada de la página (sin scripts ni estilos) para poder arreglar un selector cuando LinkedIn cambia algo
  function snapshot() {
    try {
      const e = document.documentElement.cloneNode(true);
      e.querySelectorAll('script, style, svg, noscript, link, iframe, img, video, picture').forEach(x => x.remove());
      return e.outerHTML.replace(/\s+/g, ' ').slice(0, 280000);
    } catch (_) { return ''; }
  }

  // ── Avisos de LinkedIn (patrones que llegan de Nova) ──
  function avisoLinkedIn() {
    const u = location.href, d = (CFG && CFG.deteccion) || { urlPatterns: [], bodyPatterns: [] };
    for (const p of d.urlPatterns || []) if (u.includes(p.pattern)) return p.pageType;
    if (/\/authwall|\/uas\/login|\/login\?|\/login$/.test(u)) return 'sesion_cerrada';
    const txt = String(document.body && document.body.innerText || '').slice(0, 40000);
    for (const p of d.bodyPatterns || []) { try { if (new RegExp(p.source, p.flags || 'i').test(txt)) return p.pageType; } catch (_) {} }
    return null;
  }
  const porAviso = av => av === 'sesion_cerrada' ? R('sesion', av, 'La sesión de LinkedIn se cerró', { snapshot: '' }) : R('restringida', av, 'Aviso de LinkedIn: ' + av, { snapshot: snapshot() });

  // Vigilancia pasiva en cada página de LinkedIn (aunque no se esté ejecutando nada)
  (async () => {
    CFG = await cargarConfig();
    let ultimo = '';
    const mirar = () => {
      if (window.__novaEjecutando) return;
      const av = avisoLinkedIn();
      if (av && av !== 'sesion_cerrada' && av !== ultimo) { ultimo = av; try { chrome.runtime.sendMessage({ cmd: 'alerta', tipo: av, url: location.href }); } catch (_) {} }
    };
    setTimeout(mirar, 2500);
    setInterval(mirar, 20000);
  })();

  // ── Escritura «humana» en un campo (compatible con React) ──
  async function escribir(el, texto) {
    el.focus();
    if (document.hidden) {
      if (el.isContentEditable) { document.execCommand('selectAll'); document.execCommand('delete'); document.execCommand('insertText', false, texto); }
      else {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, texto);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: null }));
      }
      return;
    }
    if (el.isContentEditable) {
      document.execCommand('selectAll'); document.execCommand('delete'); await sleep(rnd(150, 400));
      for (const ch of texto) { document.execCommand('insertText', false, ch); await sleep(rnd(25, 90)); if (Math.random() < 0.04) await sleep(rnd(200, 600)); }
      return;
    }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const set = v => {
      if (el.isContentEditable) el.textContent = v; else Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: null }));
    };
    set('');
    let acum = '';
    for (const ch of texto) { acum += ch; set(acum); await sleep(rnd(25, 90)); if (Math.random() < 0.04) await sleep(rnd(200, 600)); }
  }

  // ── Acciones visibles en la tarjeta del perfil ──
  // «Conectar» es un enlace con aria-label «Invite X to connect»; se exige esa forma (o el texto exacto) para NO pulsar enlaces como «500+ connections» o «X is a mutual connection».
  const conectarVisible = root => [...root.querySelectorAll('button, a, [role="button"]')].filter(vis).find(e => {
    const t = norm(e.innerText), al = norm(e.getAttribute('aria-label'));
    return /^invite .* to connect$|^invitar a .* a conectar$|^conectar con /.test(al) || T('connect').includes(t);
  });
  const pendienteVisible = root => [...root.querySelectorAll('button, a, [role="button"]')].filter(vis).find(e => {
    const t = norm(e.innerText), al = norm(e.getAttribute('aria-label'));
    return T('pending').includes(t) || /^pending|^pendiente/.test(al);
  });
  const mensajeVisible = root => [...root.querySelectorAll('button, a, [role="button"]')].filter(vis).find(e => {
    const t = norm(e.innerText), al = norm(e.getAttribute('aria-label'));
    return T('message').includes(t) || /^message |^enviar mensaje|^mensaje a /.test(al);
  });
  const raicesDeep = () => { const out = [document]; const walk = r => r.querySelectorAll('*').forEach(e => { if (e.shadowRoot) { out.push(e.shadowRoot); walk(e.shadowRoot); } }); walk(document); return out; };
  const deepAll = (sel, filtro) => { const out = []; for (const r of raicesDeep()) r.querySelectorAll(sel).forEach(e => { if (vis(e) && (!filtro || filtro(e))) out.push(e); }); return out; };
  const esMas = b => { const t = norm(b.innerText), al = norm(b.getAttribute('aria-label')); return t === 'more' || t === 'más' || t === 'mas' || /^(more|más|mas) actions?$|^más acciones$|^more$/.test(al); };
  async function abrirMenuMas() {
    const main = document.querySelector('main') || document, top = main.querySelector('section') || main;
    const mas = btns(top).find(esMas) || btns(main).find(esMas);
    if (!mas) return null;
    mas.click(); await sleep(rnd(700, 1400));
    return [...document.querySelectorAll('[role="menu"], .artdeco-dropdown__content, .artdeco-dropdown__content-inner')].filter(vis).pop() || null;
  }

  // ── Estado del perfil ──
  function estadoPerfil() {
    const main = document.querySelector('main') || document.body;
    const top = main.querySelector('section') || main;
    const grado = norm(top.innerText).match(/·\s*(1st|1\.º|1\.er|1º|2nd|2\.º|2º|3rd|3\.º|3º)/);
    return { pend: pendienteVisible(top), con: conectarVisible(top), msg: mensajeVisible(top), primerGrado: !!(grado && /^1/.test(grado[1])), hayPerfil: /\/in\//.test(location.pathname) && !!([...main.querySelectorAll('h2')].find(h => (h.innerText || '').trim().length > 1) || main.querySelector('h1')) };
  }

  async function invitar(a, asistido) {
    const p = estadoPerfil();
    if (!p.hayPerfil) return R('omitida', 'perfil_no_encontrado', 'No se encontró el perfil (¿enlace roto?)');
    if (p.primerGrado) return R('omitida', 'ya_conectado');
    if (p.pend) return R('omitida', 'ya_pendiente');
    let con = p.con;
    if (!con) {   // «Conectar» a veces está dentro del menú «Más»
      {
        const menu = await abrirMenuMas();
        const empieza = el => { const t = norm(el.innerText || el.getAttribute('aria-label')); return T('connect').some(w => t === w || t.startsWith(w + ' ')) && !/(disconnect|desconectar|remove|quitar|eliminar)/.test(t); };
        if (menu) con = [...menu.querySelectorAll('[role="menuitem"], li, button, a, div[role="button"]')].filter(vis).find(empieza) || null;
      }
    }
    if (!con) return R('omitida', 'sin_boton_conectar', 'No hay botón Conectar (perfil restringido o solo seguir)', { snapshot: snapshot() });
    con.click();
    const dlgAbierto = () => [...document.querySelectorAll('dialog, [role="dialog"], .artdeco-modal')].filter(vis).pop() || null;
    const enDlg = (root, words) => [...root.querySelectorAll('button, a, [role="button"]')].filter(vis).find(e => hasAny(e, words));
    const exacto = (root, words) => [...root.querySelectorAll('button')].filter(vis).find(e => !e.disabled && words.some(w => norm(e.innerText) === w || norm(e.getAttribute('aria-label')) === w));
    let dlg = null;
    for (let i = 0; i < 14 && !dlg; i++) { await sleep(500); dlg = dlgAbierto(); }
    await sleep(rnd(600, 1300));
    let av = avisoLinkedIn(); if (av) return porAviso(av);
    if (!dlg) { await sleep(1500); if (estadoPerfil().pend) return R('ok'); return R('fallo', 'sin_ventana_invitacion', 'No apareció la ventana de invitación', { snapshot: snapshot() }); }
    if (a.nota) {
      const todos = () => [...document.querySelectorAll('dialog, [role="dialog"], .artdeco-modal')].filter(vis);
      const nota = todos().map(d => enDlg(d, T('addNote'))).find(Boolean);
      if (!nota) return R('fallo', 'sin_boton_nota', 'No apareció «Añadir nota» (¿cuenta gratuita sin notas?)', { snapshot: snapshot() });
      nota.click();
      // el cuadro de la nota tarda en dibujarse (más aún con la pestaña en segundo plano): se espera hasta 15 s
      let ta = null;
      for (let i = 0; i < 30 && !ta; i++) {
        await sleep(500);
        ta = todos().map(d => d.querySelector('[contenteditable="true"], [role="textbox"], textarea')).find(Boolean) || document.querySelector(SEL('notaTextarea')) || null;
      }
      if (!ta) return R('fallo', 'sin_campo_nota', '', { snapshot: snapshot() });
      dlg = ta.closest('dialog, [role="dialog"], .artdeco-modal') || dlgAbierto() || dlg;
      await sleep(rnd(400, 900));
      await escribir(ta, a.nota); await sleep(rnd(600, 1200));
    }
    const enviar = a.nota ? exacto(dlg, T('send')) : (exacto(dlg, T('sendNoNote')) || exacto(dlg, T('send')));
    if (!enviar) return R('fallo', 'sin_boton_enviar', 'No se pudo pulsar «Enviar» (¿la nota pasa del máximo?)', { snapshot: snapshot() });
    if (asistido) return await esperarUsuario(() => !!estadoPerfil().pend, 'Revisa la nota y pulsa «Enviar».');
    enviar.click();
    for (let i = 0; i < 16; i++) {
      await sleep(500);
      av = avisoLinkedIn(); if (av) return porAviso(av);
      if (estadoPerfil().pend || !dlgAbierto()) { await sleep(1200); return R('ok'); }
    }
    return R('fallo', 'no_confirmado', 'No se pudo confirmar el envío; revisa en LinkedIn antes de repetir', { snapshot: snapshot() });
  }

  async function visitar() {
    if (!estadoPerfil().hayPerfil) return R('omitida', 'perfil_no_encontrado');
    const n = Math.round(rnd(2, 5));   // número de desplazamientos distinto cada vez, con alguna vuelta hacia arriba y pausas largas de lectura
    const oculta = document.hidden;     // pestaña en segundo plano: Chrome frena sus temporizadores → desplazamientos instantáneos y pausas cortas (la «lectura» ya la hizo el service worker)
    marca('visitar: ' + n + ' desplazamientos' + (oculta ? ' (pestaña oculta)' : ''));
    for (let i = 0; i < n; i++) { window.scrollBy({ top: (Math.random() < 0.18 ? -1 : 1) * rnd(180, 760), behavior: oculta ? 'auto' : 'smooth' }); marca('desplazamiento ' + (i + 1)); await sleep(oculta ? rnd(250, 700) : rnd(1100, 4200) + (Math.random() < 0.15 ? rnd(2500, 6000) : 0)); }
    marca('visitar: terminado');
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    return R('ok');
  }

  async function mensaje(a, asistido) {
    const p = estadoPerfil();
    if (!p.hayPerfil) return R('omitida', 'perfil_no_encontrado');
    if (!p.primerGrado || !p.msg) return R('omitida', 'no_conectado', 'Solo se escribe a conexiones de primer grado');
    const nombre = norm((document.querySelector('main h1') || {}).innerText);
    p.msg.click(); await sleep(rnd(1400, 2400));
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    const selCaja = SEL('cajaMensaje') || 'div.msg-form__contenteditable[contenteditable="true"], div[role="textbox"][contenteditable="true"]';
    let burbuja = null, box = null;
    for (let i = 0; i < 12 && !box; i++) {
      await sleep(500);
      const bs = deepAll('.msg-overlay-conversation-bubble');
      burbuja = bs.find(b => nombre && norm(b.innerText).includes(nombre)) || null;
      box = burbuja ? burbuja.querySelector(selCaja) : null;
    }
    if (!box) { box = deepAll(selCaja)[0] || null; burbuja = box ? (box.closest('.msg-overlay-conversation-bubble') || box.closest('form') || box.parentElement) : null; }
    if (!box) return R('fallo', 'sin_campo_mensaje', '', { snapshot: snapshot() });
    await escribir(box, a.texto); await sleep(rnd(800, 1600));
    if (asistido) return await esperarUsuario(() => !String(box.innerText || '').trim(), 'Revisa el mensaje y pulsa «Enviar».');
    const ambito = burbuja || document;
    const enviar = ambito.querySelector(SEL('botonEnviarMensaje') || 'button.msg-form__send-button') || [...ambito.querySelectorAll('button')].filter(vis).find(b => /^send$|^enviar$/.test(norm(b.innerText)));
    if (!enviar || enviar.disabled) return R('fallo', 'sin_boton_enviar', '', { snapshot: snapshot() });
    enviar.click();
    for (let i = 0; i < 14; i++) { await sleep(500); if (!String(box.innerText || '').trim()) { await sleep(1000); return R('ok'); } }
    return R('fallo', 'no_confirmado', 'El texto sigue en el cuadro; revisa en LinkedIn', { snapshot: snapshot() });
  }

  // ── Publicaciones: reaccionar y comentar ──
  // Se abre «Actividad» de la persona y se elige su publicación más reciente (no las que solo reaccionó o comentó). Si no hay una (o es más vieja que la ventana
  // del paso), devuelve «omitida · sin_publicacion» y Nova hace el plan B (seguir el perfil).
  const POST_SEL = () => SEL('post') || '[data-urn^="urn:li:activity"], .feed-shared-update-v2, div.occludable-update';
  const edadDias = t => {
    const m = norm(t).match(/(\d+)\s*(s|seg|min|m|h|d|sem|w|meses|mes|mo|a|y|yr|año)\b/);
    if (!m) return null; const n = Number(m[1]), u = m[2];
    return /^(s|seg|min|h)$/.test(u) ? 0 : u === 'm' ? 0 : /^(d)$/.test(u) ? n : /^(sem|w)$/.test(u) ? n * 7 : /^(meses|mes|mo)$/.test(u) ? n * 30 : n * 365;
  };
  // ── Estructura actual de «Actividad» (clases ofuscadas): cada publicación es un elemento de lista con el texto en [data-testid="expandable-text-box"] ──
  const postsLista = () => [...document.querySelectorAll('main [role="listitem"]')].filter(e => e.querySelector('[data-testid="expandable-text-box"]'));
  const cifra = s => {
    const m = String(s || '').trim().match(/^([\d.,]+)\s*([km])?/i); if (!m) return 0;
    if (m[2]) return Math.round(parseFloat(m[1].replace(',', '.')) * (/k/i.test(m[2]) ? 1000 : 1000000)) || 0;
    return Number(m[1].replace(/[.,]/g, '')) || 0;
  };
  const CAJA = '[data-testid="expandable-text-box"]';
  // Un comentario es el bloque con botón «Reply»; cualquier otra caja de texto es la publicación
  const bloqueComentario = (caja, tope) => { for (let e = caja.parentElement; e && e !== tope && e.querySelectorAll(CAJA).length === 1; e = e.parentElement) if ([...e.querySelectorAll('button')].some(b => /^(reply|responder)/i.test(b.getAttribute('aria-label') || (b.innerText || '').trim()))) return e; return null; };
  const ARRIBA = /(reposted this|likes? this|loves this|celebrates this|supports this|finds this|commented\b|replied\b|reacted to|compartió|volvió a publicar|ha publicado de nuevo|recomienda|le gusta|le encanta|comentó|ha comentado|respondió|reaccionó)/i;
  function datosPost(c) {
    const lineas = String(c.innerText || '').split('\n').map(s => s.replace(/\u200b/g, '').trim()).filter(Boolean);
    if (/^(feed post|publicaci[oó]n del feed|publicaci[oó]n en el feed)$/i.test(lineas[0] || '')) lineas.shift();
    // «X reposted this / likes this / commented…» arriba = actividad. Si X comentó en SU PROPIA publicación, sigue siendo suya.
    const cab = ARRIBA.test(lineas[0] || '') ? lineas.shift() : '';
    const propia = /(commented|replied|comentó|ha comentado|respondió)/i.test(cab) && !!lineas[0] && cab.toLowerCase().startsWith(lineas[0].toLowerCase());
    const ajeno = !!cab && !propia, autor = lineas[0] || '';
    const lEdad = lineas.slice(0, 8).find(l => /^\d+\s*[a-zñ]+\.?\s*•/i.test(l)) || '';
    const box = [...c.querySelectorAll(CAJA)].find(b => !bloqueComentario(b, c));
    const texto = String((box && box.innerText) || '').replace(/…\s*(more|más|ver más)\s*$/i, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000);
    const btn = re => [...c.querySelectorAll('button[aria-label]')].find(b => re.test(b.getAttribute('aria-label') || ''));
    const reac = btn(/reaction button|bot[oó]n de reacci|^react|^reaccionar/i), com = btn(/^(comment|comentar)/i);
    return { ajeno, autor: ajeno ? '' : autor, titular: ajeno ? '' : (lineas.slice(1, 4).find(l => !/^•/.test(l) && !l.includes(autor)) || ''), dias: lEdad ? edadDias(lEdad) : null, edad: lEdad.split('•')[0].trim(), texto, ...(ajeno ? {} : compartido(lineas, texto)), reacciones: cifra(reac && reac.innerText), comentarios: cifra(com && com.innerText) };
  }
  // Publicación compartida: debajo de la cabecera de la persona aparece OTRA cabecera con su antigüedad.
  // Si el texto viene después de esa segunda cabecera, la persona no escribió nada: es de quien se compartió.
  function compartido(lineas, texto) {
    const edades = [];
    lineas.forEach((l, i) => { if (/^\d+\s*[a-zñ]+\.?\s*•/i.test(l)) edades.push(i); });
    if (edades.length < 2 || edades[1] > 16) return { compartida: false, de: '', sinTextoPropio: false };
    const primera = String(texto || '').split('\n').map(x => x.trim()).find(Boolean) || '';
    const donde = primera ? lineas.findIndex((l, i) => i > edades[0] && l.slice(0, 40) === primera.slice(0, 40)) : -1;
    const sinTextoPropio = !primera || donde < 0 || donde > edades[1];
    const de = sinTextoPropio ? (lineas.slice(edades[0] + 1, edades[1]).find(l => !/^(\+\s*)?(follow|seguir|following|siguiendo|connect|conectar)$|^•/i.test(l)) || '') : '';
    return { compartida: true, de: de.slice(0, 120), sinTextoPropio };
  }
  const limpiaTexto = b => String(b.innerText || '').replace(/…\s*(more|más|ver más)\s*$/i, '').replace(/\n{3,}/g, '\n\n').trim();
  const slugHref = h => { const m = String(h || '').match(/\/in\/([^\/?#]+)/i); if (!m) return ''; try { return decodeURIComponent(m[1]).toLowerCase(); } catch (_) { return m[1].toLowerCase(); } };
  const sinAdornos = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  // El nombre de la persona en «Actividad»: del título de la pestaña, de una publicación suya o de un enlace a su propio perfil.
  // Al cambiar entre Publicaciones y Comentarios LinkedIn tarda en poner el título, por eso hay varias fuentes.
  function nombreActividad(slug) {
    const t = String(document.title).replace(/^\(\d+\+?\)\s*/, '');
    const deTitulo = (t.match(/^(?:activity|actividad|comments|comentarios|posts|publicaciones)\s*\|\s*([^|]+?)\s*\|/i) || [])[1] || '';
    if (deTitulo) return deTitulo;
    const propia = postsLista().map(datosPost).find(p => !p.ajeno && p.autor);
    if (propia) return propia.autor;
    for (const a of document.querySelectorAll('main a[href*="/in/"]')) {
      if (slugHref(a.getAttribute('href')) !== slug) continue;
      const n = (String(a.innerText || '').split('\n').map(x => x.trim()).filter(Boolean)[0] || '').replace(/\s*•.*$/, '').trim();
      if (n.length > 2 && n.length < 80 && !/^(view|ver|show|mostrar)\b/i.test(n)) return n;
    }
    return '';
  }
  // ¿El bloque es un comentario de esta persona? Por la dirección de su perfil o, si LinkedIn usa su código interno, por el nombre del enlace
  function esSuComentario(bloque, caja, slug, nombre) {
    const enlaces = [...bloque.querySelectorAll('a[href*="/in/"]')].filter(x => !caja.contains(x)).slice(0, 3);
    if (!enlaces.length) return false;
    if (slugHref(enlaces[0].getAttribute('href')) === slug) return true;
    const n = sinAdornos(nombre); if (n.length < 5) return false;
    return enlaces.some(a => sinAdornos((a.innerText || '').split('\n')[0]).startsWith(n) || sinAdornos(a.getAttribute('aria-label')).includes(n));
  }
  // Comentarios que la persona dejó (para responderle debajo). Un comentario es el bloque que tiene botón «Reply»; la otra caja de texto es la publicación.
  function leerComentarios(slug) {
    const limpia = limpiaTexto, nombre = nombreActividad(slug);
    const out = [];
    for (const c of postsLista()) {
      const lineas = String(c.innerText || '').split('\n').map(x => x.trim()).filter(Boolean);
      if (/^(feed post|publicaci[oó]n del feed|publicaci[oó]n en el feed)$/i.test(lineas[0] || '')) lineas.shift();
      if (/(commented|replied|comentó|ha comentado|respondió|reposted|likes? this|compartió|recomienda)/i.test(lineas[0] || '')) lineas.shift();
      const autorPost = (lineas[0] || '').slice(0, 120);
      let post = '';
      for (const caja of c.querySelectorAll(CAJA)) {
        const b = bloqueComentario(caja, c);
        if (!b) { post = post || limpia(caja).slice(0, 6000); continue; }
        if (!esSuComentario(b, caja, slug, nombre)) continue;
        const edad = String(b.innerText || '').split('\n').map(x => x.trim()).find(x => /^\d+\s*(s|m|h|d|w|mo|yr|y|min|seg|sem|meses|mes|años?)\.?(\s*\(.*\))?$/i.test(x)) || '';
        const texto = limpia(caja).slice(0, 3000);
        if (texto.length >= 2 && !out.some(o => o.comentario === texto && o.post === post)) out.push({ comentario: texto, post, autorPost, edad: edad.replace(/\s*\(.*$/, ''), dias: edad ? edadDias(edad) : null });
      }
    }
    return out.slice(0, 30);
  }
  const esActividad = () => /^\/in\/[^/]+\/recent-activity/.test(location.pathname);
  // Lee lo que ya está cargado en pantalla (sin clics): las publicaciones propias de la persona, para elegir cuál comentar
  function leerPublicaciones() {
    const m = location.pathname.match(/^\/in\/([^/?#]+)/);
    if (!m || !esActividad()) return { actividad: false };
    const seleccion = String((window.getSelection && window.getSelection()) || '').trim().slice(0, 6000);
    // Todas sus publicaciones cargadas (también las de solo imagen o video), sin repetir
    const items = [...document.querySelectorAll('main [role="listitem"]')].filter(e => String(e.innerText || '').includes('\n')).filter(e => e.querySelector(CAJA) || e.querySelector('button[aria-label^="Reaction button"], button[aria-label^="Botón de reacci"]'));
    const vistos = new Set(), posts = items.map(datosPost).filter(p => { if (p.ajeno) return false; const k = [p.texto.slice(0, 140), p.edad, p.reacciones, p.comentarios].join('|'); if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, 40);
    const slug = decodeURIComponent(m[1]).toLowerCase();
    return { actividad: true, slug, posts, comentarios: leerComentarios(slug), seleccion: seleccion.length >= 3 ? seleccion : '' };
  }
  // Lleva la página hasta la publicación o el comentario que se pulsó en el panel y lo marca un momento
  let _marcado = null, _marcaT = 0;
  function desmarcar() { if (!_marcado) return; _marcado.el.style.outline = _marcado.outline; _marcado.el.style.outlineOffset = _marcado.offset; _marcado = null; }
  function enfocar(d) {
    const m = location.pathname.match(/^\/in\/([^/?#]+)/);
    if (!m || !esActividad()) return { ok: false, motivo: 'otra_pagina' };
    const slug = decodeURIComponent(m[1]).toLowerCase(), clave = t => sinAdornos(t).slice(0, 110), q = clave(d.texto);
    let el = null;
    if (d.modo === 'com') {
      const nombre = nombreActividad(slug);
      for (const c of postsLista()) {
        for (const caja of c.querySelectorAll(CAJA)) {
          const b = bloqueComentario(caja, c);
          if (b && clave(limpiaTexto(caja)) === q && esSuComentario(b, caja, slug, nombre)) { el = b; break; }
        }
        if (el) break;
      }
    } else {
      const items = [...document.querySelectorAll('main [role="listitem"]')].filter(e => String(e.innerText || '').includes('\n'));
      const datos = items.map(e => ({ e, p: datosPost(e) })).filter(x => !x.p.ajeno);
      const hit = (q && (datos.find(x => clave(x.p.texto) === q && x.p.edad === d.edad) || datos.find(x => clave(x.p.texto) === q)))
        || (!q && datos.find(x => !x.p.texto && x.p.edad === d.edad && x.p.reacciones === d.reacciones));
      el = hit ? hit.e : null;
    }
    if (!el) return { ok: false, motivo: 'no_esta' };
    desmarcar(); clearTimeout(_marcaT);
    _marcado = { el, outline: el.style.outline, offset: el.style.outlineOffset };
    el.style.scrollMarginTop = '72px';   // la barra fija de LinkedIn no tapa el principio
    el.scrollIntoView({ behavior: 'smooth', block: el.getBoundingClientRect().height > window.innerHeight - 160 ? 'start' : 'center' });
    el.style.outline = '3px solid #316BFE'; el.style.outlineOffset = '2px';
    _marcaT = setTimeout(desmarcar, 4500);
    return { ok: true };
  }
  async function buscarPost(a) {
    const maxDias = Number((a.params && a.params.post_dias) || 0);
    for (let i = 0; i < 8; i++) {
      const nuevos = postsLista().filter(vis);
      for (const p of nuevos) {
        const d = datosPost(p);
        if (d.ajeno) continue;
        if (maxDias > 0 && d.dias != null && d.dias > maxDias) return null;
        return p;
      }
      const ps = nuevos.length ? [] : [...document.querySelectorAll(POST_SEL())].filter(vis);
      for (const p of ps) {
        const cab = norm((p.querySelector('.update-components-header, .feed-shared-actor__description--minimal') || {}).innerText || '');
        if (/\b(likes this|loves this|celebrates this|supports this|finds this|commented on|le gusta esto|comentó|comentaron)\b/.test(cab)) continue;   // actividad AJENA, no una publicación suya
        const sub = (p.querySelector('.update-components-actor__sub-description, .feed-shared-actor__sub-description') || {}).innerText || '';
        const dias = edadDias(sub);
        if (maxDias > 0 && dias != null && dias > maxDias) return null;   // el post más reciente ya es demasiado viejo
        return p;
      }
      if (/hasn.t posted|no ha publicado|nothing to see|aún no hay|no recent/i.test(String(document.body.innerText || '').slice(0, 20000)) && i >= 2) return null;
      await sleep(1500);
    }
    return null;
  }
  const textoPost = p => { const t = p.querySelector('[data-testid="expandable-text-box"], .update-components-text,.feed-shared-update-v2__description, .feed-shared-text, .break-words'); return String((t && t.innerText) || p.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 6000); };

  async function reaccionar(a, asistido) {
    if (!/\/in\//.test(location.pathname)) return R('omitida', 'perfil_no_encontrado');
    const p = await buscarPost(a);
    if (!p) return R('omitida', 'sin_publicacion', 'La persona no tiene una publicación reciente para reaccionar');
    p.scrollIntoView({ block: 'center', behavior: 'smooth' }); await sleep(rnd(1800, 3800));
    const trig = p.querySelector(SEL('reaccionBoton') || 'button.react-button__trigger, button[aria-label^="React"], button[aria-label^="Reaccionar"]') || findBtn(T('like'), p);
    if (!trig) return R('fallo', 'sin_boton_reaccion', 'No encontré el botón de reaccionar', { snapshot: snapshot() });
    if (trig.getAttribute('aria-pressed') === 'true') return R('omitida', 'ya_reaccionado', 'Ya había reaccionado a esa publicación');
    const estadoNuevo = () => { const l = trig.getAttribute('aria-label') || ''; return /(reaction button state|estado del bot[oó]n de reacci[oó]n)\s*:/i.test(l) && !/no reaction|sin reacci|ninguna reacci/i.test(l); };
    if (estadoNuevo()) return R('omitida', 'ya_reaccionado', 'Ya había reaccionado a esa publicación');
    const hecho = () => trig.getAttribute('aria-pressed') === 'true' || estadoNuevo() || /unlike|quitar|reacted|has reaccionado/.test(textOf(trig));
    const cual = String(a.texto || '').trim();
    const pal = (CFG && CFG.reacciones && CFG.reacciones[cual]) || null;
    if (asistido) { trig.scrollIntoView({ block: 'center' }); trig.style.outline = '3px solid #316BFE'; return await esperarUsuario(hecho, 'Reacciona a la publicación' + (cual && pal ? ' (' + cual.replace('_', ' ') + ')' : '') + '.'); }
    if (pal && cual !== 'recomendar') {
      trig.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); trig.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); await sleep(rnd(1200, 2000));
      const op = btns(document).find(b => hasAny(b, pal));
      if (op) { op.click(); await sleep(rnd(1200, 2200)); return hecho() ? R('ok') : R('fallo', 'no_confirmado', 'No se pudo confirmar la reacción', { snapshot: snapshot() }); }
    }
    trig.click(); await sleep(rnd(1200, 2200));
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    return hecho() ? R('ok') : R('fallo', 'no_confirmado', 'No se pudo confirmar la reacción', { snapshot: snapshot() });
  }

  async function seguir(a, asistido) {
    const p = estadoPerfil();
    if (!p.hayPerfil) return R('omitida', 'perfil_no_encontrado');
    const top = (document.querySelector('main') || document).querySelector('section') || document;
    if (findBtn(T('following'), top)) return R('omitida', 'ya_siguiendo', 'Ya sigue a esta persona');
    let seg = findBtn(T('follow'), top);
    if (!seg) {   // «Seguir» a veces está dentro del menú «Más»
      const menu = await abrirMenuMas();
      if (menu) seg = [...menu.querySelectorAll('[role="menuitem"], div.artdeco-dropdown__item, li, button, a')].filter(vis).find(x => { const t = norm(x.innerText || x.getAttribute('aria-label')); return T('follow').some(w => t === w || t.startsWith(w + ' ')) && !hasAny(x, T('following')); }) || null;
    }
    if (!seg) return R('omitida', 'sin_boton_seguir', 'No hay botón Seguir (perfil sin modo seguir)', { snapshot: snapshot() });
    if (asistido) { seg.scrollIntoView({ block: 'center' }); seg.style.outline = '3px solid #316BFE'; return await esperarUsuario(() => !!findBtn(T('following'), document), 'Pulsa «Seguir».'); }
    seg.click(); await sleep(rnd(1400, 2600));
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    return findBtn(T('following'), document) || !document.contains(seg) ? R('ok') : R('fallo', 'no_confirmado', 'No se pudo confirmar que se siguió', { snapshot: snapshot() });
  }

  const pedirComentario = (id, post) => new Promise(res => { try { chrome.runtime.sendMessage({ cmd: 'comentario', id, post }, r => res(r || { error: 'sin_respuesta' })); } catch (e) { res({ error: String(e) }); } });
  async function comentar(a, asistido) {
    if (!/\/in\//.test(location.pathname)) return R('omitida', 'perfil_no_encontrado');
    const p = await buscarPost(a);
    if (!p) return R('omitida', 'sin_publicacion', 'La persona no tiene una publicación reciente para comentar');
    p.scrollIntoView({ block: 'center', behavior: 'smooth' }); await sleep(rnd(2200, 4500));   // «lee» la publicación
    const cuerpo = textoPost(p);
    if (cuerpo.length < 20) return R('omitida', 'sin_publicacion', 'La publicación no tiene texto que comentar');
    const g = await pedirComentario(a.id, cuerpo);
    if (g.error || !g.comentario) return R('omitida', /clave|api|presupuesto|desactivada/i.test(String(g.error || '')) ? 'sin_clave_ia' : 'sin_comentario_ia', String(g.error || 'La IA no devolvió un comentario'));
    const btn = p.querySelector(SEL('botonComentar') || 'button.comment-button, button[aria-label^="Comment"], button[aria-label^="Comentar"]') || findBtn(T('comment'), p);
    if (!btn) return R('fallo', 'sin_boton_comentar', '', { snapshot: snapshot() });
    btn.click(); await sleep(rnd(1200, 2400));
    const caja = p.querySelector(SEL('cajaComentario') || '.comments-comment-box__form .ql-editor, div.ql-editor[contenteditable="true"], div[role="textbox"][contenteditable="true"]') || document.querySelector('.comments-comment-box .ql-editor');
    if (!caja) return R('fallo', 'sin_campo_comentario', '', { snapshot: snapshot() });
    await escribir(caja, g.comentario); await sleep(rnd(900, 1800));
    const datos = { comentario: g.comentario };
    if (asistido) { const r = await esperarUsuario(() => !String(caja.innerText || '').trim().replace(/\u200b/g, ''), 'Revisa el comentario y pulsa «Comentar».'); return r.codigo === 'ok' ? { ...r, datos } : r; }
    const form = caja.closest('form, .comments-comment-box') || document;
    const env = form.querySelector(SEL('botonEnviarComentario') || 'button.comments-comment-box__submit-button, button[type="submit"]') || findBtn(T('comment'), form);
    if (!env || env.disabled) return R('fallo', 'sin_boton_enviar', '', { snapshot: snapshot() });
    env.click(); await sleep(rnd(1800, 3200));
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    return !String(caja.innerText || '').trim().replace(/\u200b/g, '') ? { ...R('ok'), datos } : R('fallo', 'no_confirmado', 'El comentario sigue en el cuadro; revisa en LinkedIn', { snapshot: snapshot() });
  }

  // InMail (cuenta Premium / Sales Navigator): desde el perfil, el botón «Mensaje» de alguien que no es conexión abre el redactor de InMail con asunto.
  // Paso 2 (pestaña de Sales Navigator): rellena asunto y mensaje y envía
  async function inmailSales(a, asistido) {
    let asunto = null, cuerpo = null;
    for (let i = 0; i < 30 && !(asunto && cuerpo); i++) {
      await sleep(500);
      asunto = [...document.querySelectorAll('input')].filter(vis).find(e => /subject|asunto/i.test((e.placeholder || '') + (e.getAttribute('aria-label') || '')));
      cuerpo = [...document.querySelectorAll('textarea[name="message"], textarea')].filter(vis).find(e => !e.disabled);
    }
    const pagina = norm(document.body.innerText || '').slice(0, 60000);
    if (/\b(0|no) (of \d+ )?inmail credits|\b0 of \d+ credits|out of inmail credits|sin cr[eé]ditos de inmail/.test(pagina)) return R('omitida', 'sin_inmail', 'LinkedIn no ofrece InMail (sin créditos o la suscripción venció)', { snapshot: snapshot() });
    if (!asunto || !cuerpo) return R('omitida', 'sin_inmail', 'No apareció el redactor de InMail (¿la cuenta no tiene InMail?)', { snapshot: snapshot() });
    await escribir(asunto, String(a.nota || 'Hola').slice(0, 200)); await sleep(rnd(500, 1100));
    await escribir(cuerpo, a.texto); await sleep(rnd(800, 1600));
    if (asistido) return await esperarUsuario(() => !String(cuerpo.value || '').trim(), 'Revisa el InMail y pulsa «Enviar».');
    const enviar = [...document.querySelectorAll('button')].filter(vis).find(b => /^send$|^enviar$/.test(norm(b.innerText)));
    if (!enviar || enviar.disabled) return R('fallo', 'sin_boton_enviar', 'No se pudo pulsar «Enviar» (¿falta el asunto o el texto es largo?)', { snapshot: snapshot() });
    enviar.click();
    for (let i = 0; i < 16; i++) {
      await sleep(500);
      const av = avisoLinkedIn(); if (av) return porAviso(av);
      if (!document.contains(cuerpo) || !String(cuerpo.value || '').trim()) { await sleep(1200); return R('ok'); }
    }
    return R('fallo', 'no_confirmado', 'No se pudo confirmar el envío del InMail; revisa en LinkedIn antes de repetir', { snapshot: snapshot() });
  }
  // Paso 1 (perfil): pulsa «Mensaje» (visible o dentro de «Más»). LinkedIn abre Sales Navigator en otra pestaña y el service worker sigue allí.
  async function inmail(a, asistido) {
    if (/^\/sales\//.test(location.pathname)) return await inmailSales(a, asistido);
    const p = estadoPerfil();
    if (!p.hayPerfil) return R('omitida', 'perfil_no_encontrado');
    if (p.primerGrado) return R('omitida', 'ya_conectado', 'Ya es conexión: no hace falta InMail');
    let msg = p.msg;
    if (!msg) {
      const menu = await abrirMenuMas();
      if (menu) msg = [...menu.querySelectorAll('[role="menuitem"], li, a, button')].filter(vis).find(e => /^message |^mensaje /.test(norm(e.innerText || e.getAttribute('aria-label')))) || null;
    }
    if (!msg) return R('omitida', 'sin_inmail', 'No hay botón de mensaje/InMail (la cuenta no tiene InMail disponible)');
    msg.click(); await sleep(rnd(1200, 2000));
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    return R('abierto');
  }

  // ── Lecturas para detectar aceptaciones, respuestas e interacciones (no escriben nada) ──
  async function desplazar(veces) { for (let i = 0; i < veces; i++) { window.scrollBy({ top: rnd(500, 900), behavior: 'smooth' }); await sleep(rnd(1200, 2400)); } }

  // Conexiones recientes: las personas que aceptaron aparecen arriba. La página dice «N connections»; con 0 no hay nada que leer (y no es un fallo).
  // «Connected on November 26, 2026» / «Conectado el 26 de noviembre de 2026» → '2026-11-26'
  const MESES = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12, enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const iso = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  function fechaConexion(txt) {
    let m = String(txt || '').match(/Connected on ([A-Za-z]+) (\d{1,2}), (\d{4})/i);
    if (m && MESES[m[1].toLowerCase()]) return iso(m[3], MESES[m[1].toLowerCase()], m[2]);
    m = String(txt || '').match(/Conectad[oa]s? el (\d{1,2}) de ([a-záéíóú]+)(?: de)? (\d{4})/i);
    if (m && MESES[m[2].toLowerCase()]) return iso(m[3], MESES[m[2].toLowerCase()], m[1]);
    return null;
  }
  const slugDeHref = h => { const m = String(h || '').match(/\/in\/([^\/?#]+)/i); if (!m) return ''; try { return decodeURIComponent(m[1]).toLowerCase(); } catch (_) { return m[1].toLowerCase(); } };
  // Cada tarjeta de la lista: el slug de la persona y el día en que se conectaron (se sube hasta la tarjeta que contiene a UNA sola persona)
  function parseConexiones(main) {
    const vistos = new Set(), out = [];
    main.querySelectorAll('a[href*="/in/"]').forEach(x => {
      const slug = slugDeHref(x.getAttribute('href')); if (!slug || vistos.has(slug)) return;
      vistos.add(slug);
      let card = x, fecha = null;
      for (let k = 0; k < 8 && card.parentElement; k++) {
        card = card.parentElement;
        const otros = new Set([...card.querySelectorAll('a[href*="/in/"]')].map(y => slugDeHref(y.getAttribute('href'))).filter(Boolean));
        if (otros.size > 1) break;
        fecha = fechaConexion(card.innerText); if (fecha) break;
      }
      // El nombre sale del enlace con texto de esa persona (el de la foto viene vacío)
      const conTexto = [...main.querySelectorAll('a[href*="/in/"]')].find(y => slugDeHref(y.getAttribute('href')) === slug && String(y.innerText || '').trim());
      const nombre = conTexto ? String(conTexto.innerText).trim().split('\n')[0].trim().slice(0, 100) : '';
      out.push({ slug, fecha, nombre });
    });
    return out;
  }
  // Normal: las primeras ~10 conexiones (las que acaban de aceptar), sin bajar de más. Profunda: hasta ~100, solo la primera vez que se vincula la cuenta.
  async function leerConexiones(profundo, desde) {
    await sleep(rnd(1500, 3000));
    const av0 = avisoLinkedIn(); if (av0) return porAviso(av0);
    const main0 = document.querySelector('main') || document.body, oculta = document.hidden;
    const contar = () => new Set([...main0.querySelectorAll('a[href*="/in/"]')].map(y => slugDeHref(y.getAttribute('href'))).filter(Boolean)).size;
    // La lista carga de a pocas: se baja hasta que deja de crecer (máx. ~100 conexiones), porque antes solo se veían las 10 primeras
    let ultimo = -1, igual = 0;
    for (let i = 0; i < (profundo ? 9 : 1) && igual < 2; i++) {
      const n = contar(); igual = n === ultimo ? igual + 1 : 0; ultimo = n;
      if (n >= (profundo || 10)) break;
      if (desde && parseConexiones(main0).some(c => c.fecha && c.fecha < desde)) break;   // ya se llegó a lo leído antes del parón   // en la lectura normal, si ya se ven 10 no se baja nada
      const mas = [...main0.querySelectorAll('button')].find(b => /^(show more results|ver más resultados|mostrar más resultados)$/i.test(String(b.innerText || '').trim()) && vis(b));
      if (mas) mas.click();
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: oculta ? 'auto' : 'smooth' });
      await sleep(oculta ? rnd(900, 1500) : rnd(1500, 2600));
    }
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    const main = document.querySelector('main') || document.body;
    const total = (String(main.innerText || '').match(/(\d[\d.,]*)\s+(connections|conexiones)/i) || [])[1];
    const conexiones = parseConexiones(main).slice(0, profundo ? profundo + 20 : 30);
    if (total && Number(String(total).replace(/\D/g, '')) === 0) return R('ok', '', '', { datos: { slugs: [], conexiones: [] } });
    if (!conexiones.length) return R('fallo', 'sin_datos', 'No se encontraron conexiones en la página', { snapshot: snapshot() });
    return R('ok', '', '', { datos: { slugs: conexiones.map(c => c.slug), conexiones } });
  }

  // Bandeja (clases comprobadas en una cuenta real): nombre, último texto y si tiene mensajes sin leer. «propio» = el último mensaje lo escribí yo (Tú: / You:)
  async function leerBandeja() {
    for (let i = 0; i < 16 && !document.querySelector('li.msg-conversation-listitem'); i++) await sleep(800);   // la lista tarda en pintarse
    await sleep(rnd(1200, 2500));
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    const B = (CFG && CFG.bandeja) || {};
    const nodos = [...document.querySelectorAll(B.item || 'li.msg-conversation-listitem')];
    const vistos = new Set(), conversaciones = [];
    for (const li of nodos) {
      const nombre = String((li.querySelector(B.nombre || '.msg-conversation-card__participant-names, .msg-conversation-listitem__participant-names') || {}).innerText || '').replace(/\s+/g, ' ').trim();
      const extracto = String((li.querySelector(B.extracto || '.msg-conversation-card__message-snippet') || {}).innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!nombre || vistos.has(nombre + extracto)) continue; vistos.add(nombre + extracto);
      const no_leido = /new notification|notificaci[oó]n(es)? nueva|nuevas? notificaci/i.test(li.innerText || '') || !!li.querySelector('[class*="unread"]');
      conversaciones.push({ nombre, extracto, no_leido, propio: /^(tú|tu|you)\s*:/i.test(extracto) });
    }
    if (!nodos.length && /messaging/.test(location.pathname) && !/no (messages|conversations)|sin mensajes/i.test(document.body.innerText || '')) return R('fallo', 'sin_datos', 'No se encontró la lista de conversaciones', { snapshot: snapshot() });
    return R('ok', '', '', { datos: { conversaciones: conversaciones.slice(0, 50) } });
  }

  // Notificaciones: esa página usa nombres de clase ofuscados y cambiantes, así que se lee por TEXTO: cada notificación termina en su antigüedad (1w, 3h, 2d…)
  async function leerNotificaciones() {
    await sleep(rnd(2000, 3500)); await desplazar(1);
    const av = avisoLinkedIn(); if (av) return porAviso(av);
    const main = document.querySelector('main') || document.body;
    const lineas = String(main.innerText || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const esTiempo = x => /^\d+\s?(s|m|h|d|w|mo|y|min|sem|mes|mon|dias?|d[ií]as?|h|hr|hrs)$/i.test(x);
    const items = []; let acum = [];
    for (const l of lineas) { if (esTiempo(l)) { const t = acum.join(' ').replace(/\s+/g, ' ').trim(); if (t.length > 8) items.push({ texto: t.slice(-220) }); acum = []; } else acum.push(l); }
    if (!items.length && !/no (new )?notifications|sin notificaciones/i.test(main.innerText || '')) return R('fallo', 'sin_datos', 'No se encontraron notificaciones', { snapshot: snapshot() });
    return R('ok', '', '', { datos: { items: items.slice(0, 50) } });
  }

  // Modo asistido: el texto queda escrito y la persona pulsa «Enviar». Se detecta que lo hizo (o se agota el tiempo).
  function esperarUsuario(hecho, aviso) {
    return new Promise(res => {
      const b = document.createElement('div');
      b.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:14px;transform:translateX(-50%);background:#0A2540;color:#fff;padding:10px 16px;font:600 14px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.3);display:flex;gap:12px;align-items:center';
      b.innerHTML = '<span>Nova · ' + aviso + '</span><button style="background:#fff;color:#0A2540;border:0;padding:4px 10px;font-weight:600;cursor:pointer">Omitir</button>';
      document.body.appendChild(b);
      let iv = null, to = null;
      const fin = r => { clearInterval(iv); clearTimeout(to); b.remove(); res(r); };
      b.querySelector('button').onclick = () => fin(R('omitida', 'omitida_por_usuario'));
      iv = setInterval(() => { const av = avisoLinkedIn(); if (av) return fin(porAviso(av)); if (hecho()) { clearInterval(iv); setTimeout(() => fin(R('ok')), 1200); } }, 1000);
      to = setTimeout(() => fin(R('omitida', 'sin_accion_usuario', 'No se confirmó en 4 minutos')), 240000);
    });
  }

  // ── Datos del prospecto que se ve en pantalla (para el panel «Prospecto» de FLOW) ──
  // Solo LEE lo que ya está visible en el perfil; no hace clics ni peticiones. LinkedIn no usa <h1>: el nombre es el primer <h2> de la tarjeta superior.
  // LinkedIn y Sales Navigator identifican a la misma persona con ids distintos (ACoA… / ACwA…) que llevan dentro el mismo número de miembro.
  // En el perfil público el id del dueño está en los enlaces de su tarjeta superior («Mensaje», «conexiones»).
  function idDeTarjeta(sec) {
    for (const a of sec.querySelectorAll('a[href]')) {
      let h = a.getAttribute('href') || ''; try { h = decodeURIComponent(h); } catch (_) {}
      const mm = h.match(/(?:connectionOf|profileUrn|recipient)=[^&]*?(ACoA[A-Za-z0-9_-]{30,})/);
      if (mm) return mm[1];
    }
    return '';
  }
  // Sales Navigator (página de un lead): LinkedIn marca los datos con data-anonymize
  function leerPerfilSales(id) {
    const slug = 'sales:' + id;
    const h = document.querySelector('h1[data-anonymize="person-name"]');
    const nombre = h ? (h.innerText || '').trim().replace(/\s+/g, ' ') : '';
    if (!nombre) return { hayPerfil: false, slug, cargando: true };
    const limpio = e => e ? (e.innerText || '').trim().replace(/\s+/g, ' ') : '';
    let sec = h;
    for (let i = 0; i < 8 && sec.parentElement; i++) { sec = sec.parentElement; if (sec.querySelector('[data-anonymize="headline"]')) break; }
    const titular = limpio(sec.querySelector('[data-anonymize="headline"]'));
    let tarjeta = sec;
    for (let i = 0; i < 3 && tarjeta.parentElement && !/connections|contactos|conexiones/i.test(tarjeta.innerText || ''); i++) tarjeta = tarjeta.parentElement;
    const lineas = String(tarjeta.innerText || '').split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const iT = titular ? lineas.indexOf(titular) : -1;
    const ubic = iT >= 0 ? (lineas[iT + 1] || '') : '';
    const grado = lineas.find(l => /^(1st|2nd|3rd|1\.º|2\.º|3\.º|1\.er)$/i.test(l)) || '';
    const puesto = document.querySelector('[data-anonymize="job-title"]');
    let caja = puesto;
    for (let i = 0; i < 4 && caja && !caja.querySelector('[data-anonymize="company-name"]'); i++) caja = caja.parentElement;
    const empresa = caja ? limpio(caja.querySelector('[data-anonymize="company-name"]')) : '';
    const foto = [...tarjeta.querySelectorAll('img[data-anonymize="headshot-photo"]')].find(i => i.width >= 80);
    return { hayPerfil: true, sales: true, slug, salesId: id, salesUrl: 'https://www.linkedin.com' + location.pathname.replace(/^\/sales\/people\//, '/sales/lead/'), nombre, titular, cargo: limpio(puesto), empresa, ubicacion: /connections|contactos|conexiones/i.test(ubic) ? '' : ubic, grado, foto: foto ? foto.src : '' };
  }
  function leerPerfil() {
    const ms = location.pathname.match(/^\/sales\/(?:lead|people)\/([A-Za-z0-9_-]{20,})/);
    if (ms) return leerPerfilSales(ms[1]);
    const m = location.pathname.match(/^\/in\/([^/?#]+)/);
    if (!m) return { hayPerfil: false };
    // En «Actividad» el primer título de la página es «All activity»: el nombre sale de sus publicaciones o del título de la pestaña
    if (esActividad()) {
      const slug = decodeURIComponent(m[1]).toLowerCase().replace(/\/+$/, '');
      const propia = postsLista().map(datosPost).find(p => !p.ajeno && p.autor);
      const nombre = nombreActividad(slug);
      if (!nombre) return { hayPerfil: false, slug, cargando: true };
      return { hayPerfil: true, actividad: location.pathname.split('/')[4] || 'all', slug, nombre, titular: (propia && propia.titular) || '', empresa: '', ubicacion: '', grado: '', foto: '' };
    }
    const main = document.querySelector('main');
    if (!main) return { hayPerfil: false, slug: decodeURIComponent(m[1]).toLowerCase(), cargando: true };
    const h = [...main.querySelectorAll('h1, h2')].find(e => (e.innerText || '').trim().length > 1);
    if (!h) return { hayPerfil: false, slug: decodeURIComponent(m[1]).toLowerCase(), cargando: true };
    const sec = h.closest('section') || main;
    const nombre = (h.innerText || '').trim().replace(/\s+/g, ' ');
    const ruido = /^(not added to|no a[ñn]adid|verify|verifica|·$|\(?(he|she|they|él|ella)\b|1st|2nd|3rd|1\.º|2\.º|3\.º|1\.er|\d+\s*(connections|conexiones|followers|seguidores)|open to|add section|add profile|enhance|message|mensaje|connect|conectar|follow|seguir|more|más|pending|pendiente|resources|recursos|contact info|informaci[oó]n de contacto)/i;
    const lineas = (sec.innerText || '').split('\n').map(s => s.replace(/\s+/g, ' ').trim().replace(/^·\s*/, '')).filter(Boolean);
    const iNom = lineas.indexOf(nombre);
    const ic = lineas.findIndex(l => /^(contact info|informaci[oó]n de contacto)$/i.test(l));
    const cuerpo = lineas.slice(iNom + 1, ic > 0 ? ic : iNom + 8).filter(l => !ruido.test(l));
    // cuerpo = [titular, ubicación] (la ubicación es la última línea antes de «Contact info»)
    const ubicacion = cuerpo.length > 1 ? cuerpo[cuerpo.length - 1] : '';
    const titular = cuerpo.length > 1 ? cuerpo.slice(0, -1).join(' ') : (cuerpo[0] || '');
    let empresa = '';
    if (ic > 0) { const c = lineas[ic + 1]; if (c && !ruido.test(c) && !/connections|conexiones|followers|seguidores/i.test(c)) empresa = c; }
    if (!empresa) { const mm = titular.match(/(?:\bat\b|\ben\b|@)\s+([^|·•\n]+?)(?:\s*[|·•]|$)/i); if (mm) empresa = mm[1].trim(); }
    const foto = [...sec.querySelectorAll('img')].find(i => i.width >= 80 && !/cover|portada/i.test(i.alt || ''));
    const grado = ((sec.innerText || '').match(/·\s*(1st|1\.º|1\.er|1º|2nd|2\.º|2º|3rd|3\.º|3º)/) || [])[1] || '';
    // El id solo vale si el título de la pestaña confirma que la tarjeta ya es la de esta persona (LinkedIn cambia de perfil sin recargar)
    const miembro = String(document.title).includes(nombre) ? idDeTarjeta(sec) : '';
    return { hayPerfil: true, slug: decodeURIComponent(m[1]).toLowerCase().replace(/\/+$/, ''), miembro, nombre, titular, empresa, ubicacion, grado, foto: foto ? foto.src : '' };
  }

  // ── Sales Navigator: conversaciones de su bandeja y datos de contacto (la misma consulta que hace la propia página; solo lee) ──
  const DECO_HILOS = '%28id%2CunreadMessageCount%2CtotalMessageCount%2Cmessages*%28id%2Ctype%2CdeliveredAt%2Cbody%2Cauthor%29%2Cparticipants*~fs_salesProfile%28entityUrn%2CfullName%2Cdegree%2CobjectUrn%29%29';
  async function pedirLi(ruta) {
    const tok = (document.cookie.match(/JSESSIONID="?([^";]+)/) || [])[1];
    if (!tok) return { status: 0, d: null };
    const r = await fetch(ruta, { credentials: 'include', headers: { 'csrf-token': tok, 'x-restli-protocol-version': '2.0.0' } });
    return { status: r.status, d: r.ok ? await r.json().catch(() => null) : null };
  }
  const perfilDeUrn = u => { const m = String(u || '').match(/\(([^,()]+),([^,()]+),([^,()]+)\)/); return m ? { id: m[1], tipo: m[2], token: m[3] } : null; };
  const mensajeDe = (m, miId) => ({ mio: (perfilDeUrn(m.author) || {}).id === miId, texto: String(m.body || '').slice(0, 400), fecha: Number(m.deliveredAt) || 0, tipo: m.type || '' });

  // La bandeja se baja de 20 en 20 hasta llegar a lo ya leído (máx. 10 tandas), como quien la revisa
  async function salesLeer(desde) {
    const guardado = await chrome.storage.local.get({ salesNo: 0, salesSuyo: {} });
    if (Date.now() < guardado.salesNo) return { hilos: null, motivo: 'en_espera' };
    const yo = await pedirLi('/voyager/api/me');
    const slug = String((yo.d && yo.d.miniProfile && yo.d.miniProfile.publicIdentifier) || '').toLowerCase();
    const miembroYo = String((yo.d && yo.d.plainId) || '');
    if (!slug || !miembroYo) return { hilos: null, motivo: 'sin_identidad' };
    const conversaciones = new Map();
    let cursor = Date.now(), completo = false;
    for (let tanda = 0; tanda < 10 && !completo; tanda++) {
      if (tanda) await sleep(rnd(1200, 3000));
      const l = await pedirLi('/sales-api/salesApiMessagingThreads?decoration=' + DECO_HILOS + '&count=20&filter=INBOX&pageStartsAt=' + cursor + '&q=filter');
      if (!l.d) {
        // Sin Sales Navigator (403) o LinkedIn pide calma (429): no se insiste
        if (l.status === 403 || l.status === 429) await chrome.storage.local.set({ salesNo: Date.now() + (l.status === 429 ? 6 : 24) * 3600e3 });
        if (!tanda) return { hilos: null, motivo: 'sales_' + l.status };
        break;   // lo ya leído se envía; la próxima vez se vuelve a bajar
      }
      const pagina = l.d.elements || [], antes = conversaciones.size;
      let masAntiguo = cursor;
      for (const t of pagina) {
        conversaciones.set(t.id, t);
        const f = Number(((t.messages || [])[0] || {}).deliveredAt) || 0;
        if (f && f < masAntiguo) masAntiguo = f;
      }
      completo = pagina.length < 20 || conversaciones.size === antes || masAntiguo <= (desde || 0) || tanda === 9;
      cursor = masAntiguo - 1;
    }
    const hilos = [], perfiles = {}, suyoCache = {};
    let detalles = 0;
    for (const t of conversaciones.values()) {
      const gente = t.participantsResolutionResults || {};
      const otros = Object.values(gente).filter(p => p && String(p.objectUrn || '').split(':').pop() !== miembroYo);
      const yoAqui = Object.values(gente).find(p => p && String(p.objectUrn || '').split(':').pop() === miembroYo);
      const m = (t.messages || [])[0];
      if (otros.length !== 1 || !yoAqui || !m) continue;   // grupos y hilos raros: no se tocan
      const otro = otros[0], miembro = String(otro.objectUrn || '').split(':').pop(), miId = (perfilDeUrn(yoAqui.entityUrn) || {}).id;
      const ultimo = mensajeDe(m, miId);
      if (!miembro || Date.now() - ultimo.fecha > 45 * 864e5) continue;
      let suyo = null;
      // Si el último es tuyo y hubo más mensajes, se mira el hilo (una vez por cambio, pocos por lectura) para saber si te habían escrito
      if (ultimo.mio && (t.totalMessageCount || 0) > 1) {
        const clave = t.id + '|' + ultimo.fecha;
        if (clave in guardado.salesSuyo) suyo = guardado.salesSuyo[clave];
        else if (detalles < 10) {
          detalles++;
          await sleep(rnd(900, 2200));
          const h = await pedirLi('/sales-api/salesApiMessagingThreads/' + encodeURIComponent(t.id) + '?decoration=' + DECO_HILOS + '&count=1&messageCount=10');
          if (!h.d) continue;
          suyo = (h.d.messages || []).map(x => mensajeDe(x, miId)).filter(x => !x.mio && x.texto).sort((a, b) => b.fecha - a.fecha)[0] || null;
        } else continue;   // quedó para la próxima lectura
        suyoCache[clave] = suyo;
      }
      perfiles[miembro] = perfilDeUrn(otro.entityUrn);
      hilos.push({ miembro, nombre: otro.fullName || '', ultimo, suyo });
    }
    await chrome.storage.local.set({ salesSuyo: suyoCache });
    return { hilos, perfiles, slug, completo };
  }

  async function salesFichas(pedir, rapido) {   // rapido: el perfil que tienes delante
    const contactos = [];
    for (const x of (pedir || []).slice(0, 5)) {
      const p = x.perfil;
      if (!p) continue;
      await sleep(rapido ? rnd(300, 900) : rnd(2000, 4500));
      const r = await pedirLi('/sales-api/salesApiProfiles/(profileId:' + encodeURIComponent(p.id) + ',authType:' + encodeURIComponent(p.tipo) + ',authToken:' + encodeURIComponent(p.token) + ')?decoration=%28entityUrn%2CcontactInfo%29');
      if (r.status !== 200) break;   // ante cualquier rechazo se deja de pedir
      const c = r.d && r.d.contactInfo;
      if (!c) continue;
      const telefonos = (c.phoneNumbers || []).map(t => t && t.number).filter(Boolean);
      const emails = [c.primaryEmail, ...(c.emails || []).map(e => e && e.emailAddress)].filter(Boolean);
      if (telefonos.length || emails.length) contactos.push({ contact_id: x.contact_id, telefonos, emails });
    }
    return { contactos };
  }

  // Mientras trabajas en la bandeja de Sales Navigator, se avisa al service worker para que la lea (él limita la frecuencia)
  if (location.hostname === 'www.linkedin.com' && window === window.top) {
    const mirar = () => { if (vivo() && !document.hidden && location.pathname.startsWith('/sales/inbox')) { try { chrome.runtime.sendMessage({ cmd: 'sales_aqui' }, () => void chrome.runtime.lastError); } catch (_) {} } };
    setTimeout(mirar, 8000); setInterval(mirar, 60000);

    // Al abrir un perfil (normal o de Sales Navigator) y quedarse unos segundos, se avisa una vez
    let antes = '', enviado = '', intentos = 0;
    setInterval(() => {
      const ruta = location.pathname;
      if (!vivo() || document.hidden || window.__novaEjecutando || !/^\/(sales\/(lead|people)|in)\/[^/]+/.test(ruta) || ruta === enviado) return;
      if (ruta !== antes) { antes = ruta; intentos = 0; return; }
      let p; try { p = leerPerfil(); } catch (_) { return; }
      if (!p || !p.hayPerfil || (!p.grado && ++intentos < 4)) return;   // el grado puede tardar un poco en pintarse
      enviado = ruta;
      try { chrome.runtime.sendMessage({ cmd: 'perfil_abierto', datos: { url: p.sales ? p.salesUrl : location.origin + ruta, nombre: p.nombre, grado: p.grado } }, () => void chrome.runtime.lastError); } catch (_) {}
    }, 700);
  }

  // ── Envíos hechos a mano: cuando la persona pulsa «Enviar» en una invitación o en un mensaje, se avisa a Nova desde QUÉ perfil (el de este Chrome) y a quién.
  // Solo observa: no envía ni pulsa nada. Nova anota el perfil, cuenta contra el tope semanal de ese perfil y cierra la tarea del paso si la había.
  if (location.hostname === 'www.linkedin.com' && window === window.top) {
    (async () => { try { if (!CFG) CFG = await cargarConfig(); } catch (_) {} })();   // los textos de los botones de LinkedIn vienen de la configuración
    const SIN_NOTA = ['send without a note', 'enviar sin nota', 'sin nota', 'ohne notiz senden', 'enviar sem nota'];
    const ENVIAR = ['send', 'enviar', 'senden', 'send invitation', 'enviar invitación', 'enviar convite'];
    let ultConectar = null;                       // «Invitar a X a conectar»: sirve cuando la invitación sale desde una lista y no desde el perfil
    const yaAvisado = new Map();
    const slugDe2 = h => { const m = /\/in\/([^/?#]+)/.exec(String(h || '')); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; };
    const aviso = (datos) => {
      const clave = datos.tipo + '|' + (datos.url || datos.nombre);
      const t = Date.now(); if (yaAvisado.get(clave) && t - yaAvisado.get(clave) < 8000) return; yaAvisado.set(clave, t);
      try { chrome.runtime.sendMessage({ cmd: 'enviado', datos }, () => void chrome.runtime.lastError); } catch (_) {}
    };
    const conPalabras = (b, palabras) => { const t = norm(b.innerText), al = norm(b.getAttribute('aria-label')); return palabras.some(w => t === w || al === w); };
    document.addEventListener('click', ev => {
      if (!vivo() || window.__novaEjecutando) return;
      const b = ev.target && ev.target.closest ? ev.target.closest('button, a[role="button"]') : null; if (!b) return;
      const al = norm(b.getAttribute('aria-label'));
      const mc = /^(?:invite|invitar a) (.+?) (?:to connect|a conectar)$/.exec(al);
      if (mc) { ultConectar = { nombre: mc[1], t: Date.now() }; return; }
      const dlg = b.closest('[role="dialog"], .artdeco-modal');
      if (dlg && (conPalabras(b, T('send')) || conPalabras(b, T('sendNoNote')) || conPalabras(b, ENVIAR) || conPalabras(b, SIN_NOTA))) {
        const conNota = !(conPalabras(b, T('sendNoNote')) || conPalabras(b, SIN_NOTA)) && !!dlg.querySelector('textarea');
        const textoNota = conNota ? String((dlg.querySelector('textarea') || {}).value || '').trim() : '';   // lo que se escribió, tal cual, antes de enviar
        const slug = (/^\/in\/[^/]+/.test(location.pathname) ? location.pathname.split('/')[2] : '').toLowerCase();
        let nombre = ''; try { const p = leerPerfil(); nombre = (p && p.nombre) || ''; } catch (_) {}
        if (!slug && ultConectar && Date.now() - ultConectar.t < 180000) nombre = ultConectar.nombre;
        setTimeout(() => { if (!document.contains(dlg) || !dlg.offsetParent) aviso({ tipo: 'invite', url: slug ? location.origin + '/in/' + slug + '/' : '', nombre, con_nota: conNota, texto: textoNota }); }, 2500);
        return;
      }
      const form = b.closest('form.msg-form, .msg-form');
      if (form && (b.classList.contains('msg-form__send-button') || conPalabras(b, ['send', 'enviar', 'senden', 'enviar mensagem']))) reportarMensaje(form);
    }, true);
    document.addEventListener('keydown', ev => {
      if (!vivo() || window.__novaEjecutando || ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
      const box = ev.target && ev.target.closest ? ev.target.closest('.msg-form__contenteditable, [contenteditable="true"]') : null; if (!box) return;
      const form = box.closest('form.msg-form, .msg-form'); if (form) reportarMensaje(form);
    }, true);
    function reportarMensaje(form) {
      const caja = form.querySelector('.msg-form__contenteditable, [contenteditable="true"]');
      const textoEnv = caja ? String(caja.innerText || '').replace(/\u00a0/g, ' ').trim() : '';   // el mensaje tal cual se envió (se lee ANTES de que la caja se vacíe)
      const hay = textoEnv.length > 0; if (!hay) return;   // sin texto no hay envío
      const cont = form.closest('.msg-overlay-conversation-bubble, .msg-convo-wrapper, .msg-thread') || document.querySelector('.msg-thread, .msg-convo-wrapper') || document;
      const enlace = [...cont.querySelectorAll('a[href*="/in/"]')].find(a => slugDe2(a.href)) || null;
      const url = enlace ? location.origin + '/in/' + slugDe2(enlace.href) + '/' : (/^\/in\/[^/]+/.test(location.pathname) ? location.origin + '/in/' + location.pathname.split('/')[2] + '/' : '');
      let nombre = ''; const t = cont.querySelector('.msg-overlay-bubble-header__title, .msg-entity-lockup__entity-title, h2.msg-overlay-bubble-header__title, .msg-thread__link-to-profile');
      if (t) nombre = String(t.innerText || '').replace(/\s+/g, ' ').trim(); else if (enlace) nombre = String(enlace.innerText || '').replace(/\s+/g, ' ').trim();
      setTimeout(() => { if (!String(caja.innerText || '').trim()) aviso({ tipo: 'message', url, nombre, texto: textoEnv }); }, 1800);   // la caja queda vacía cuando LinkedIn lo envió
    }
  }

  chrome.runtime.onMessage.addListener((m, _s, send) => {
    if (m && m.cmd === 'sales_leer') { salesLeer(m.desde).then(send).catch(e => send({ hilos: null, motivo: String((e && e.message) || e) })); return true; }
    if (m && m.cmd === 'sales_fichas') { salesFichas(m.pedir, m.rapido).then(send).catch(() => send({ contactos: [] })); return true; }
    if (m && m.cmd === 'diagnostico') {
      (async () => { let bat = null; try { const b = await Promise.race([navigator.getBattery(), sleepLocal(600).then(() => null)]); if (b) bat = { nivel: Math.round(b.level * 100), cargando: b.charging }; } catch (_) {} send({ visibilidad: document.visibilityState, listo: document.readyState, bateria: bat, ejecutando: !!window.__novaEjecutando, traza: traza.slice(-10) }); })();
      return true;
    }
    if (m && m.cmd === 'perfil') { try { send(leerPerfil()); } catch (e) { send({ hayPerfil: false, error: String((e && e.message) || e) }); } return false; }
    if (m && m.cmd === 'enfocar') { try { send(enfocar(m.datos || {})); } catch (e) { send({ ok: false, motivo: String((e && e.message) || e) }); } return false; }
    if (m && m.cmd === 'publicaciones') { try { send(leerPublicaciones()); } catch (e) { send({ actividad: false, error: String((e && e.message) || e) }); } return false; }
    if (!m || m.cmd !== 'ejecutar') return false;
    (async () => {
      window.__novaEjecutando = true; marca('ejecutar ' + (m.accion && m.accion.tipo));
      try {
        if (m.config) CFG = m.config; else if (!CFG) CFG = await cargarConfig();
        const av = avisoLinkedIn(); if (av) return send(porAviso(av));
        const a = m.accion;
        const r = a.tipo === 'invite' ? await invitar(a, m.asistido)
          : a.tipo === 'visit' ? await visitar()
          : a.tipo === 'message' ? await mensaje(a, m.asistido)
          : a.tipo === 'react' ? await reaccionar(a, m.asistido)
          : a.tipo === 'follow' ? await seguir(a, m.asistido)
          : a.tipo === 'comment' ? await comentar(a, m.asistido)
          : a.tipo === 'inmail' ? await inmail(a, m.asistido)
          : a.tipo === 'check_connections' ? await leerConexiones(Number(m.profundo) || 0, m.desde)
          : a.tipo === 'check_inbox' ? await leerBandeja()
          : a.tipo === 'check_notifications' ? await leerNotificaciones()
          : R('omitida', 'tipo_no_soportado', 'Esta versión no ejecuta ' + a.tipo);
        send(r);
      } catch (e) { send(R('fallo', 'excepcion', String((e && e.message) || e).slice(0, 200), { snapshot: snapshot() })); }
      finally { window.__novaEjecutando = false; }
    })();
    return true;
  });
})();

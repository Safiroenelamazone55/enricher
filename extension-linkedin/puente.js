// Puente entre la página de Nova (app.novacentrax.com) y la extensión: así «Conectar cuenta» funciona como iniciar sesión con Google,
// sin copiar ni pegar ningún token. Solo se acepta lo que escribe la propia página (mismo origen); la extensión solo obedece órdenes de vinculación,
// activación y estado, y las de abrir una dirección web en la ventana de trabajo. Nunca ejecuta acciones en LinkedIn a petición de la página.
(() => {
  if (window.__novaLiPuente) return; window.__novaLiPuente = true;
  const ORDENES = new Set(['hello', 'vincular', 'activar', 'estado', 'abrir_linkedin', 'abrir_lado']);
  // Nova sabe así (sin preguntar) que puede pedir la ventana de LinkedIn con FLOW al lado
  try { document.documentElement.dataset.flowAbre = '1'; document.documentElement.dataset.flowLado = '1'; } catch (_) {}
  // La ventana de trabajo se consulta de antemano: al hacer clic no se puede perder tiempo preguntando (Chrome ya no dejaría abrir el panel)
  let ventana = { win: 0, pos: null };
  const consultar = () => { try { chrome.runtime.sendMessage({ cmd: 'li_ventana' }, r => { if (!chrome.runtime.lastError && r && !r.error) ventana = { win: r.win || 0, pos: r.pos || null }; }); } catch (_) {} };
  consultar();
  window.addEventListener('focus', consultar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) consultar(); });
  window.addEventListener('message', ev => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    const d = ev.data;
    if (!d || d.__nova_li !== true || d.dir !== 'to-ext' || !ORDENES.has(d.cmd)) return;
    try {
      const abre = d.cmd === 'abrir_linkedin' || d.cmd === 'abrir_lado';
      const pedido = abre ? { cmd: d.cmd, datos: { ...(d.datos || {}), win: ventana.win, pos: ventana.pos } } : { cmd: 'puente', orden: d.cmd, datos: d.datos || {} };
      chrome.runtime.sendMessage(pedido, resp => {
        if (abre && resp && resp.win) ventana.win = resp.win;
        window.postMessage({ __nova_li: true, dir: 'from-ext', id: d.id, cmd: d.cmd, resp: resp || { error: 'sin_respuesta' } }, location.origin);
      });
    } catch (e) { window.postMessage({ __nova_li: true, dir: 'from-ext', id: d.id, cmd: d.cmd, resp: { error: 'extension_no_disponible' } }, location.origin); }
  });
  // Aviso de que la extensión está instalada (Nova lo detecta sin preguntar)
  window.postMessage({ __nova_li: true, dir: 'from-ext', id: 'ready', cmd: 'ready', resp: { instalada: true } }, location.origin);
})();

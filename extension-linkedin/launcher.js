// Muñeco flotante de FLOW en LinkedIn y Sales Navigator, pegado al borde derecho: un clic abre (o cierra) el panel lateral de Chrome.
// Se puede subir o bajar arrastrándolo. Vive en un Shadow DOM y se construye SOLO con la API del DOM: LinkedIn filtra el HTML insertado como texto.
(function () {
  if (window.top !== window) return;
  const vivo = () => { try { return !!chrome.runtime.id; } catch (_) { return false; } };
  if (window.__flowLanzador && window.__flowLanzador()) return;
  window.__flowLanzador = vivo;
  try {
    const el = (tag, props, kids) => { const n = document.createElement(tag); Object.assign(n, props || {}); (kids || []).forEach(k => n.appendChild(k)); return n; };
    // Restos de una versión anterior (FLOW se recargó con la pestaña abierta): se ocultan y se quita el hueco que dejaban
    document.querySelectorAll('#flow-launcher-host, #flow-lanzador').forEach(x => { x.style.display = 'none'; });
    document.documentElement.style.removeProperty('margin-right');
    const host = document.createElement('div');
    host.id = 'flow-lanzador';
    host.style.cssText = 'all:initial;position:fixed;top:0;right:0;width:0;height:0;z-index:2147483647';
    const sh = host.attachShadow({ mode: 'open' });
    const css = el('style', {
      textContent: `
      .tab{position:fixed;right:0;width:46px;height:46px;border-radius:12px 0 0 12px;background:#fff;box-shadow:-2px 2px 12px rgba(20,30,60,.28);border:1px solid #E3E6EC;border-right:0;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;touch-action:none;transition:width .15s,box-shadow .15s;box-sizing:border-box}
      .tab:hover{width:54px;box-shadow:-3px 3px 16px rgba(20,30,60,.38)}
      .tab img{width:34px;height:34px;border-radius:9px;pointer-events:none;display:block}
      .tab .dot{position:absolute;top:4px;left:5px;width:10px;height:10px;border-radius:50%;background:#12805C;border:2px solid #fff;display:none;box-sizing:content-box}
      .tab.on .dot{display:block}
      .tab .hide{position:absolute;top:-7px;left:-7px;width:18px;height:18px;border-radius:50%;background:#577090;color:#fff;font:700 12px/18px system-ui;text-align:center;display:none;box-shadow:0 1px 4px rgba(0,0,0,.3)}
      .tab:hover .hide{display:block}`,
    });
    const logo = el('img', { src: chrome.runtime.getURL('icons/icon128.png'), alt: 'FLOW' });
    const dot = el('span', { className: 'dot' });
    const hide = el('span', { className: 'hide', textContent: '×', title: 'Ocultar (se vuelve a mostrar desde el panel de FLOW → Avanzado)' });
    const tab = el('div', { className: 'tab', title: 'FLOW · abrir o cerrar (arrastra para subir o bajar)' }, [hide, dot, logo]);
    sh.appendChild(css); sh.appendChild(tab);

    let top = 190, drag = null, arrastrado = false;
    const clamp = v => Math.max(60, Math.min(window.innerHeight - 60, v));
    const place = () => { tab.style.top = clamp(top) + 'px'; };
    place();
    try { chrome.storage.local.get({ lanzadorTop: 190 }, r => { top = Number(r.lanzadorTop) || 190; place(); }); } catch (_) {}

    hide.addEventListener('pointerdown', e => e.stopPropagation());
    hide.addEventListener('click', e => { e.stopPropagation(); try { chrome.storage.local.set({ lanzadorOculto: true }); } catch (_) {} });
    // Un temblor del ratón no cuenta como arrastre (antes bastaban 4 px y el clic «no hacía nada»)
    tab.addEventListener('pointerdown', e => { drag = { y: e.clientY, t: top }; arrastrado = false; try { tab.setPointerCapture(e.pointerId); } catch (_) {} });
    tab.addEventListener('pointermove', e => { if (!drag) return; const d = e.clientY - drag.y; if (Math.abs(d) > 10) arrastrado = true; if (arrastrado) { top = clamp(drag.t + d); place(); } });
    const soltar = () => { if (drag && arrastrado) { try { chrome.storage.local.set({ lanzadorTop: top }); } catch (_) {} } drag = null; };
    tab.addEventListener('pointerup', soltar);
    tab.addEventListener('pointercancel', soltar);
    // El panel se pide dentro del propio clic y sin esperar nada antes: si no, Chrome no deja abrirlo
    tab.addEventListener('click', () => {
      if (arrastrado) { arrastrado = false; return; }
      try { chrome.runtime.sendMessage({ cmd: 'abrirPanel' }, r => { if (chrome.runtime.lastError || !r || !r.ok) console.warn('[FLOW] no pude abrir el panel:', (chrome.runtime.lastError || {}).message || (r && r.error)); }); }
      catch (_) { tab.title = 'FLOW se actualizó: recarga esta página (F5)'; }
    });
    window.addEventListener('resize', place);

    const estado = () => { try { chrome.storage.local.get({ paused: true, token: '', lanzadorOculto: false }, r => { tab.classList.toggle('on', !r.paused && !!r.token); host.style.display = r.lanzadorOculto ? 'none' : ''; }); } catch (_) {} };
    estado(); try { chrome.storage.onChanged.addListener(estado); } catch (_) {}

    // LinkedIn reescribe el DOM: si lo quita, se vuelve a poner. Si esta copia quedó huérfana, se retira sola.
    const montar = () => { if (!vivo()) { clearInterval(reloj); host.remove(); return; } if (!document.documentElement.contains(host)) document.documentElement.appendChild(host); };
    const reloj = setInterval(montar, 2000); montar();
    // Si Chrome no dejó abrir el panel solo (al abrir desde Nova), se señala el botón
    try { chrome.storage.local.get({ invitarPanel: null }, r => {
      if (!r.invitarPanel || Date.now() - r.invitarPanel.t > 30000) return;
      chrome.storage.local.remove('invitarPanel');
      const aviso = el('div', { textContent: 'Pulsa aquí para abrir FLOW →' });
      aviso.style.cssText = 'position:fixed;right:62px;background:#12294A;color:#fff;font:600 13px/18px system-ui;padding:9px 13px;border-radius:9px;box-shadow:0 4px 16px rgba(0,0,0,.28);cursor:pointer;white-space:nowrap';
      aviso.style.top = (clamp(top) + 5) + 'px';
      sh.appendChild(aviso);
      const quitar = () => aviso.remove();
      aviso.addEventListener('click', () => { quitar(); try { chrome.runtime.sendMessage({ cmd: 'abrirPanel' }, () => void chrome.runtime.lastError); } catch (_) {} });
      tab.addEventListener('click', quitar); setTimeout(quitar, 12000);
    }); } catch (_) {}
    console.log('[FLOW] lanzador listo');
  } catch (e) { console.warn('[FLOW] lanzador falló:', e && e.message); }
})();

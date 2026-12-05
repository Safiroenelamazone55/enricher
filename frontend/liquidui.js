/* Ventana «Sintaxis Liquid de plantilla» (mensajes de Lead Manager): lista de ejemplos, bloques editables y vista previa con un prospecto real.
   El código que genera lo lee liquid.js, el mismo que usa el servidor al enviar. */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (p, n) => `<svg width="${n || 15}" height="${n || 15}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = {
    var: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    text: '<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>',
    spin: '<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
    assign: '<path d="M4 9h16"/><path d="M4 15h16"/>',
    now: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    logic: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10"/><path d="M18 11a6 6 0 0 1-6 6H8"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    bug: '<rect x="8" y="7" width="8" height="13" rx="4"/><path d="M9 7a3 3 0 0 1 6 0"/><path d="M3 13h5M16 13h5M4 7l4 3M20 7l-4 3M4 20l4-3M20 20l-4-3"/>',
    chev: '<polyline points="6 9 12 15 18 9"/>',
  };
  const TIPOS = {
    var: ['var', 'Variable'], text: ['text', 'text · texto'], spin: ['spin', 'variations · variaciones'], assign: ['assign', 'set variable · fijar una variable'],
    if: ['logic', 'if · si'], elsif: ['logic', 'else if · si no, si'], else: ['logic', 'else · si no'], unless: ['logic', 'unless · salvo que'], end: ['logic', 'end · fin de la condición'],
  };
  const FILTROS = [
    ['downcase', 'minúsculas'], ['upcase', 'MAYÚSCULAS'], ['capitalize', 'Poner en mayúscula'], ['titlecase', 'Mayúscula en cada palabra'],
    ['default', 'Predeterminado', 'Texto si falta el dato'], ['append', 'Anexar', 'Texto al final (puede ser un espacio)'], ['prepend', 'Anteponer', 'Texto delante'],
    ['replace', 'Reemplazar', 'Buscar', 'Poner'], ['remove', 'Quitar texto', 'Texto a quitar'], ['strip', 'Quitar espacios sobrantes'], ['truncate', 'Recortar', 'Nº de letras'],
    ['split', 'Dividir por', 'Separador (un espacio)'], ['first', 'Quedarse con la primera parte'], ['last', 'Quedarse con la última parte'],
    ['date', 'Fecha', 'Formato, p. ej. %d/%m/%Y'], ['plus_days', 'Sumar días', 'Nº de días'], ['plus_business_days', 'Sumar días laborables', 'Nº de días'],
    ['plus', 'Sumar', 'Número'], ['minus', 'Restar', 'Número'],
  ];
  const OPS = [['has', 'tiene algún valor'], ['none', 'está vacía'], ['==', 'es'], ['!=', 'no es'], ['contains', 'contiene'], ['>', 'es mayor que'], ['<', 'es menor que'], ['>=', 'es mayor o igual que'], ['<=', 'es menor o igual que']];
  const SIN_VALOR = ['has', 'none'];
  const V = (v, f) => ({ t: 'var', v: v || '', f: f || [] });
  const T = s => ({ t: 'text', s: s || '' });
  const F = (k, ...a) => ({ k, a });
  const C = (v, op, val) => ({ v: v || '', op: op || 'has', val: val || '' });
  const IF = (...c) => ({ t: 'if', join: 'and', c });
  const ELSIF = (...c) => ({ t: 'elsif', join: 'and', c });
  const ELSE = () => ({ t: 'else' });
  const A = (n, v, f) => ({ t: 'assign', n, v, lit: '', f: f || [] });
  const DIAS = [['Monday', 'lunes'], ['Tuesday', 'martes'], ['Wednesday', 'miércoles'], ['Thursday', 'jueves'], ['Friday', 'viernes'], ['Saturday', 'sábado'], ['Sunday', 'domingo']];
  const PLANTILLAS = [
    { id: 'columna', n: 'Un párrafo según tu columna', h: 'Un texto distinto según qué columna tiene dato', e: 'Elige la columna de cada «if» y escribe su texto. Sale solo el primero que se cumple, de arriba abajo; si ninguno se cumple, no sale nada.', b: () => [IF(C()), T(), ELSIF(C()), T()] },
    { id: 'nombre', n: 'Nombre y apellidos', h: 'Da formato a tus variables', e: 'Aunque el nombre venga como «MARÍA» o «maría», sale «María».', b: () => [V('first_name', [F('downcase'), F('capitalize'), F('append', ' ')]), V('last_name', [F('downcase'), F('capitalize')])] },
    { id: 'defecto', n: 'Valor predeterminado', h: 'Sin huecos cuando a un prospecto le falte un dato', e: '«Hola María» si hay nombre; el texto que pongas en «Predeterminado» si no lo hay.', b: () => [V('first_name', [F('default', 'there')])] },
    { id: 'hoy', n: 'La fecha de hoy', h: 'La fecha del día en que sale el email', e: 'Se calcula en la zona horaria de la secuencia.', b: () => [V('now', [F('date', '%d/%m/%Y')])] },
    { id: 'saludo', n: 'Buenos días / tardes', h: '«Buenos días» o «Buenas tardes» según la hora', e: 'Usa la hora prevista de envío en la zona horaria de la secuencia.', b: () => [A('ampm', 'now', [F('date', '%P')]), IF(C('ampm', '==', 'am')), T('Buenos días'), ELSE(), T('Buenas tardes')] },
    { id: 'en_dias', n: 'En … días', h: 'Una fecha unos días después del envío', e: '«¿Hablamos el 12/12/2026?». Cambia el número de días.', b: () => [V('now', [F('plus_days', '3'), F('date', '%d/%m/%Y')])] },
    { id: 'en_laborables', n: 'En … días laborables', h: 'Una fecha contando solo de lunes a viernes', e: 'No salta festivos: solo sábados y domingos.', b: () => [V('now', [F('plus_business_days', '3'), F('date', '%d/%m/%Y')])] },
    { id: 'hola', n: 'Hola | Hola | Hola', h: 'Alterna versiones de una frase', e: 'Cada prospecto recibe una de las variaciones, y siempre la misma: la vista previa coincide con lo que se envía.', b: () => [{ t: 'spin', o: ['Hola', 'Buenas', 'Qué tal'] }] },
    { id: 'genero', n: 'Señor / Señora', h: 'Adapta el texto al género del prospecto', e: 'Necesita una columna con el género. Elígela en el «if» y escribe el valor tal como viene en tu lista.', b: () => [IF(C('', '==', 'male')), T('Sr.'), ELSE(), T('Sra.')] },
    { id: 'contiene', n: 'Si el texto contiene…', h: 'Cambia la frase según una palabra', e: 'Pasa primero el nombre de la empresa a minúsculas, así «Group» y «group» cuentan igual.', b: () => [A('empresa_min', 'company', [F('downcase')]), IF(C('empresa_min', 'contains', 'group')), T('su grupo'), ELSE(), T('su empresa')] },
    { id: 'mda', n: 'Fecha en mes/día/año', h: 'Formato usado en Estados Unidos', e: 'Puedes cambiar «now» por una columna tuya que tenga una fecha.', b: () => [V('now', [F('date', '%m/%d/%Y')])] },
    { id: 'dma', n: 'Fecha en día/mes/año', h: 'Formato usado en España y Latinoamérica', e: 'Puedes cambiar «now» por una columna tuya que tenga una fecha.', b: () => [V('now', [F('date', '%d/%m/%Y')])] },
    { id: 'dia', n: 'Traducir el día', h: 'El día de la semana en tu idioma', e: 'La fecha sale en inglés y cada «Reemplazar» la traduce. Cambia las palabras para otro idioma.', b: () => [V('now', [F('date', '%A'), ...DIAS.map(d => F('replace', d[0], d[1]))])] },
  ];
  const BLANCO = { id: '', n: 'Nueva sintaxis', h: 'Crea la tuya desde cero', e: 'Añade bloques y combínalos: variables, textos, variaciones y condiciones.', b: () => [{ t: '' }] };

  // ── Bloques → código ──
  const limpio = s => String(s == null ? '' : s).replace(/[{}]/g, '').replace(/[\r\n]+/g, ' ');
  const comillas = s => { s = limpio(s); return s.includes('"') ? "'" + s.replace(/'/g, '’') + "'" : '"' + s + '"'; };
  const nombreVar = s => String(s || '').trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  const infoFiltro = k => FILTROS.find(f => f[0] === k);
  function codFiltros(f) {
    return (f || []).filter(x => x.k).map(x => {
      const d = infoFiltro(x.k), n = d ? d.length - 2 : 0;
      if (!n) return ' | ' + x.k;
      return ' | ' + x.k + ': ' + Array.from({ length: n }, (_, i) => { const a = (x.a || [])[i] || ''; return /^(plus|minus|plus_days|plus_business_days|truncate)$/.test(x.k) && /^-?\d+(\.\d+)?$/.test(a.trim()) ? a.trim() : comillas(a); }).join(', ');
    }).join('');
  }
  const origen = (v, lit) => v === 'now' ? '"now"' : v === '__texto' ? comillas(lit) : v;
  function codCond(b) {
    return b.c.filter(c => c.v).map(c => {
      if (c.op === 'has') return c.v;
      if (c.op === 'none') return c.v + ' == ""';
      const val = String(c.val).trim();
      return c.v + ' ' + c.op + ' ' + (/^[<>]/.test(c.op) && /^-?\d+(\.\d+)?$/.test(val) ? val : comillas(val));
    }).join(b.join === 'or' ? ' or ' : ' and ');
  }
  function compilar(bloques) {
    let out = ''; const abiertas = [];
    for (const b of bloques) {
      if (b.t === 'var' && b.v) { const f = codFiltros(b.f); out += f ? `{{ ${origen(b.v)}${f} }}` : b.v === 'now' ? '{{ "now" | date: "%d/%m/%Y" }}' : `{{${b.v}}}`; }
      else if (b.t === 'text') out += b.s;
      else if (b.t === 'spin') { const o = b.o.filter(x => x.trim()); if (o.length) out += '{% spin %}' + o.map(x => '{% variation %}' + x).join('') + '{% endspin %}'; }
      else if (b.t === 'assign' && nombreVar(b.n) && b.v) out += `{% assign ${nombreVar(b.n)} = ${origen(b.v, b.lit)}${codFiltros(b.f)} %}`;
      else if (b.t === 'if' || b.t === 'unless') { const c = codCond(b); if (c) { out += `{% ${b.t} ${c} %}`; abiertas.push(b.t); } }
      else if (b.t === 'elsif') { const c = codCond(b); if (c && abiertas.length) out += `{% elsif ${c} %}`; }
      else if (b.t === 'else') { if (abiertas.length) out += '{% else %}'; }
      else if (b.t === 'end') { if (abiertas.length) out += `{% end${abiertas.pop()} %}`; }
    }
    while (abiertas.length) out += `{% end${abiertas.pop()} %}`;
    return out;
  }
  function falta(bloques) {
    let abiertas = 0, algo = false;
    for (let i = 0; i < bloques.length; i++) {
      const b = bloques[i], n = i + 1;
      if (!b.t) continue; algo = true;
      if (b.t === 'var' && !b.v) return `Elige la variable del bloque ${n}.`;
      if (b.t === 'assign' && (!nombreVar(b.n) || !b.v)) return `Completa el nombre y el origen en el bloque ${n}.`;
      if (b.t === 'spin' && b.o.filter(x => x.trim()).length < 2) return `Escribe al menos dos variaciones en el bloque ${n}.`;
      if (['if', 'unless', 'elsif'].includes(b.t)) {
        if (b.c.some(c => !c.v)) return `Elige la variable de la condición (bloque ${n}).`;
        if (b.c.some(c => !SIN_VALOR.includes(c.op) && !String(c.val).trim())) return `Escribe con qué comparar (bloque ${n}).`;
      }
      if (b.t === 'if' || b.t === 'unless') abiertas++;
      if (['elsif', 'else', 'end'].includes(b.t)) { if (!abiertas) return `«${TIPOS[b.t][1].split(' · ')[0]}» necesita un «if» antes (bloque ${n}).`; if (b.t === 'end') abiertas--; }
      if (b.t === 'text' && !b.s) return `Escribe el texto del bloque ${n} o bórralo.`;
    }
    return algo ? '' : 'Añade al menos un bloque.';
  }

  let S = null;
  const $ = id => document.getElementById(id);
  function nombreDe(v) {
    if (!v) return '';
    if (v === 'now') return 'now · fecha de hoy';
    if (v === '__texto') return 'Un texto fijo';
    for (const g of S.o.vars) { const x = g.items.find(i => i.v === v); if (x) return x.label; }
    return v;
  }
  function fijadas(hasta) { return S.b.slice(0, hasta).filter(b => b.t === 'assign' && nombreVar(b.n)).map(b => ({ v: nombreVar(b.n), label: nombreVar(b.n), code: nombreVar(b.n) })); }
  function gruposVars(i, extra) {
    const f = fijadas(i);
    return [...(f.length ? [{ g: 'Fijadas en esta sintaxis', items: f }] : []), ...S.o.vars, { g: 'Contexto', items: [{ v: 'now', label: 'now · fecha de hoy', code: 'now' }, ...(extra || [])] }];
  }

  // ── Desplegable propio (buscador + grupos) ──
  function cerrarDd() { const d = $('lq-dd'); if (d) d.remove(); }
  function desplegable(ancla, grupos, elegir) {
    cerrarDd();
    const d = document.createElement('div'); d.id = 'lq-dd'; d.className = 'lq-dd';
    d.innerHTML = '<input class="form-input" placeholder="Buscar…" autocomplete="off"><div class="lq-dd__l"></div>';
    document.body.appendChild(d);
    const inp = d.querySelector('input'), lista = d.querySelector('.lq-dd__l');
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    let planos = [];
    const pintar = () => {
      const q = norm(inp.value).trim(); planos = [];
      lista.innerHTML = grupos.map(g => {
        const its = g.items.filter(i => !q || norm(i.label + ' ' + (i.code || '') + ' ' + g.g).includes(q));
        if (!its.length) return '';
        return `<div class="lq-dd__g">${esc(g.g)}</div>` + its.map(i => `<button type="button" data-n="${planos.push(i) - 1}">${i.ic ? svg(I[i.ic], 14) : ''}<span>${esc(i.label)}</span>${i.code ? `<code>${esc(i.code)}</code>` : ''}</button>`).join('');
      }).join('') || '<div class="lq-dd__no">Nada coincide con la búsqueda.</div>';
    };
    pintar();
    const r = ancla.getBoundingClientRect(), w = Math.max(280, Math.min(r.width, 420));
    d.style.width = w + 'px';
    d.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    const abajo = window.innerHeight - r.bottom - 14, arriba = r.top - 14;
    if (abajo >= 240 || abajo >= arriba) { d.style.top = (r.bottom + 4) + 'px'; d.style.maxHeight = Math.min(340, abajo) + 'px'; }
    else { d.style.bottom = (window.innerHeight - r.top + 4) + 'px'; d.style.maxHeight = Math.min(340, arriba) + 'px'; }
    const usar = i => { const x = planos[i]; if (!x) return; cerrarDd(); elegir(x.v); };
    inp.oninput = () => { pintar(); lista.scrollTop = 0; };
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); usar(0); } };
    lista.onclick = e => { const b = e.target.closest('button'); if (b) usar(+b.dataset.n); };
    d.addEventListener('click', e => e.stopPropagation());
    setTimeout(() => inp.focus(), 10);
  }

  // ── Dibujo ──
  const boton = (act, texto, vacio, ic, extra) => `<button type="button" class="lq-sel${vacio ? ' is-empty' : ''}" data-act="${act}" ${extra || ''}>${ic ? svg(I[ic], 15) : ''}<span>${texto}</span>${svg(I.chev, 14)}</button>`;
  function htmlFiltros(b) {
    return (b.f || []).map((f, j) => {
      const d = infoFiltro(f.k), n = d ? d.length - 2 : 0;
      return `<div class="lq-row" data-j="${j}">${boton('filtro', d ? esc(d[1]) : 'Elige un filtro', !d, null)}${Array.from({ length: n }, (_, k) => `<input class="form-input" data-in="farg" data-k="${k}" value="${esc((f.a || [])[k] || '')}" placeholder="${esc(d[2 + k])}">`).join('')}<button type="button" class="lq-ico" data-act="fdel" title="Quitar este filtro">${svg(I.x, 14)}</button></div>`;
    }).join('') + `<button type="button" class="lq-link" data-act="fadd">${svg(I.plus, 13)} Añadir un filtro</button>`;
  }
  function htmlCuerpo(b, i) {
    if (!b.t) return '';
    if (b.t === 'var') return htmlFiltros(b);
    if (b.t === 'text') return `<div class="lq-txt"><textarea class="form-input" data-in="texto" rows="${Math.min(6, Math.max(2, b.s.split('\n').length))}" placeholder="Escribe el texto. Puede tener varias líneas.">${esc(b.s)}</textarea></div><button type="button" class="lq-link" data-act="tvar"><b>{ }</b> Insertar una variable en el texto</button>`;
    if (b.t === 'spin') return b.o.map((o, j) => `<div class="lq-row" data-j="${j}"><input class="form-input" data-in="var" value="${esc(o)}" placeholder="Variación ${j + 1}"><button type="button" class="lq-ico" data-act="odel" title="Quitar">${svg(I.x, 14)}</button></div>`).join('') + `<button type="button" class="lq-link" data-act="oadd">${svg(I.plus, 13)} Añadir una variación</button>`;
    if (b.t === 'assign') return `<div class="lq-row"><input class="form-input" data-in="nombre" value="${esc(b.n)}" placeholder="Nombre de la variable nueva"><span class="lq-eq">=</span>${boton('origen', b.v ? esc(nombreDe(b.v)) : 'A partir de…', !b.v)}</div>${b.v === '__texto' ? `<div class="lq-row"><input class="form-input" data-in="lit" value="${esc(b.lit)}" placeholder="Texto"></div>` : ''}${htmlFiltros(b)}`;
    if (['if', 'unless', 'elsif'].includes(b.t)) return b.c.map((c, j) => `${j ? `<div class="lq-join"><button type="button" class="${b.join !== 'or' ? 'on' : ''}" data-act="join" data-v="and">y (and)</button><button type="button" class="${b.join === 'or' ? 'on' : ''}" data-act="join" data-v="or">o (or)</button></div>` : ''}<div class="lq-row lq-row--cond" data-j="${j}">${boton('cvar', c.v ? esc(nombreDe(c.v)) : 'Selecciona una variable', !c.v, 'var')}${boton('cop', esc((OPS.find(o => o[0] === c.op) || OPS[0])[1]), false)}${SIN_VALOR.includes(c.op) ? '' : `<input class="form-input" data-in="cval" value="${esc(c.val)}" placeholder="Valor">`}<button type="button" class="lq-ico" data-act="cdel" title="Quitar esta condición"${b.c.length < 2 ? ' disabled' : ''}>${svg(I.x, 14)}</button></div>`).join('') + `<button type="button" class="lq-link" data-act="cadd">${svg(I.plus, 13)} Añadir una condición</button>`;
    return `<p class="lq-note">${b.t === 'else' ? 'Lo que pongas debajo sale cuando no se cumple ninguna condición de arriba.' : 'Cierra la condición: lo que venga debajo sale siempre. Si no lo añades, Nova cierra al final.'}</p>`;
  }
  function htmlBloque(b, i) {
    const t = TIPOS[b.t];
    const sel = !b.t ? boton('tipo', 'Selecciona una variable o acción para insertar', true)
      : b.t === 'var' ? boton('tipo', `${esc(nombreDe(b.v))}${b.v && b.v !== 'now' ? ` <code>${esc(b.v)}</code>` : ''}`, !b.v, b.v === 'now' ? 'now' : 'var')
      : boton('tipo', esc(t[1]), false, t[0]);
    return `<div class="lq-blk lq-blk--${b.t || 'new'}" data-i="${i}"><div class="lq-blk__h"><span class="lq-grip" title="Arrastra para cambiar el orden">${svg(I.grip, 15)}</span><button type="button" class="lq-ico" data-act="del" title="Borrar el bloque">${svg(I.trash, 14)}</button></div>${sel}${htmlCuerpo(b, i)}</div>`;
  }
  function pintarEd() {
    const el = $('lq-ed'); if (!el) return;
    const y = el.scrollTop;
    el.innerHTML = `<h4>${esc(S.p.h)}</h4><p class="lq-ex">${esc(S.p.e)}</p>${S.b.map(htmlBloque).join('')}<button type="button" class="lq-add" data-act="add">${svg(I.plus, 15)} Añadir</button>`;
    el.scrollTop = y;
    pintarPrev();
  }
  function pintarPrev() {
    const code = compilar(S.b), p = S.o.prospects[S.pi] || S.o.prospects[0];
    const out = $('lq-out'); if (!out) return;
    const r = code ? S.o.render(code, p.data) : '';
    out.innerHTML = !code ? '<i>Aquí verás cómo queda.</i>' : r.trim() ? esc(r).replace(/\u0001([^\u0002]*)\u0002/g, (m, n) => `<span class="step-prev-miss">⚠ falta ${n}</span>`) : '<i>Para este prospecto no sale ningún texto.</i>';
    const nombres = [...new Set(window.NovaLiquid.referencias(code).map(x => x.nombre))].slice(0, 6);
    $('lq-datos').innerHTML = nombres.length ? 'Datos de este prospecto: ' + nombres.map(n => { const v = S.o.value(n, p.data); return `<span><code>${esc(n)}</code> ${v === null ? '<em>sin columna</em>' : v === '' ? '<em>vacía</em>' : esc(v.length > 34 ? v.slice(0, 33) + '…' : v)}</span>`; }).join('') : '';
    $('lq-code').textContent = code || '(todavía vacío)';
    const f = falta(S.b); $('lq-why').textContent = f; $('lq-ok').disabled = !!f;
  }
  function pintarLista() { $('lq-list').innerHTML = PLANTILLAS.map(p => `<button type="button" class="${S.p.id === p.id ? 'on' : ''}" data-tpl="${p.id}">${esc(p.n)}</button>`).join('') + `<button type="button" class="lq-list__new${S.p.id === '' ? ' on' : ''}" data-tpl="">${svg(I.plus, 13)} Crear uno nuevo</button>`; }
  function elegirPlantilla(id) { S.p = PLANTILLAS.find(p => p.id === id) || BLANCO; S.b = S.p.b(); pintarLista(); const ed = $('lq-ed'); if (ed) ed.scrollTop = 0; pintarEd(); }
  function tipoElegido(i, v) {
    const antes = S.b[i];
    let n;
    if (v === '_text') n = T();
    else if (v === '_spin') n = { t: 'spin', o: ['', ''] };
    else if (v === '_assign') n = A('', '');
    else if (v === '_if' || v === '_unless' || v === '_elsif') { n = { t: v.slice(1), join: antes.join || 'and', c: antes.c && antes.c.length ? antes.c : [C()] }; }
    else if (v === '_else') n = ELSE();
    else if (v === '_end') n = { t: 'end' };
    else n = V(v, antes.t === 'var' ? antes.f : []);
    S.b[i] = n; pintarEd();
    const t = $('lq-ed').querySelector(`.lq-blk[data-i="${i}"] textarea, .lq-blk[data-i="${i}"] input`); if (t) t.focus();
  }
  function abrirTipos(btn, i) {
    const acc = (v, label, ic) => ({ v, label, ic });
    desplegable(btn, [
      { g: 'Texto y variaciones', items: [acc('_text', 'text · texto', 'text'), acc('_spin', 'variations · variaciones', 'spin'), acc('_assign', 'set variable · fijar una variable', 'assign')] },
      { g: 'Lógica', items: [acc('_if', 'if · si', 'logic'), acc('_elsif', 'else if · si no, si', 'logic'), acc('_else', 'else · si no', 'logic'), acc('_unless', 'unless · salvo que', 'logic'), acc('_end', 'end · fin de la condición', 'logic')] },
      ...gruposVars(i),
    ], v => tipoElegido(i, v));
  }
  function clic(e) {
    const tpl = e.target.closest('[data-tpl]'); if (tpl) { $('lq-pop').classList.remove('is-fija'); elegirPlantilla(tpl.dataset.tpl); return; }
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const act = btn.dataset.act;
    if (act !== 'bug' && $('lq-pop')) $('lq-pop').classList.remove('is-fija');
    if (act === 'cerrar') return cerrar();
    if (act === 'bug') { $('lq-pop').classList.toggle('is-fija'); return; }
    if (act === 'insertar') { if (falta(S.b)) return; const code = compilar(S.b), ins = S.o.insert; cerrar(); ins(code); return; }
    if (act === 'add') { S.b.push({ t: '' }); pintarEd(); const ed = $('lq-ed'); ed.scrollTop = ed.scrollHeight; const last = ed.querySelector(`.lq-blk[data-i="${S.b.length - 1}"] .lq-sel`); if (last) abrirTipos(last, S.b.length - 1); return; }
    const blk = btn.closest('.lq-blk'); if (!blk) return;
    const i = +blk.dataset.i, b = S.b[i], row = btn.closest('[data-j]'), j = row ? +row.dataset.j : 0;
    if (act === 'tipo') abrirTipos(btn, i);
    else if (act === 'del') { S.b.splice(i, 1); pintarEd(); }
    else if (act === 'fadd') { b.f = b.f || []; b.f.push({ k: '', a: [] }); pintarEd(); const x = $('lq-ed').querySelector(`.lq-blk[data-i="${i}"] .lq-row[data-j="${b.f.length - 1}"] .lq-sel`); if (x) x.click(); }
    else if (act === 'fdel') { b.f.splice(j, 1); pintarEd(); }
    else if (act === 'filtro') desplegable(btn, [{ g: 'Filtros', items: FILTROS.map(f => ({ v: f[0], label: f[1], code: f[0] })) }], v => { b.f[j] = { k: v, a: v === 'date' ? ['%d/%m/%Y'] : /^plus_/.test(v) ? ['3'] : [] }; pintarEd(); const x = $('lq-ed').querySelector(`.lq-blk[data-i="${i}"] .lq-row[data-j="${j}"] input`); if (x) x.focus(); });
    else if (act === 'oadd') { b.o.push(''); pintarEd(); const x = $('lq-ed').querySelectorAll(`.lq-blk[data-i="${i}"] input`); if (x.length) x[x.length - 1].focus(); }
    else if (act === 'odel') { b.o.splice(j, 1); pintarEd(); }
    else if (act === 'origen') desplegable(btn, gruposVars(i, [{ v: '__texto', label: 'Un texto fijo' }]), v => { b.v = v; pintarEd(); });
    else if (act === 'cadd') { b.c.push(C()); pintarEd(); }
    else if (act === 'cdel') { b.c.splice(j, 1); pintarEd(); }
    else if (act === 'join') { b.join = btn.dataset.v; pintarEd(); }
    else if (act === 'cvar') desplegable(btn, gruposVars(i), v => { b.c[j].v = v; pintarEd(); });
    else if (act === 'cop') desplegable(btn, [{ g: 'Operador', items: OPS.map(o => ({ v: o[0], label: o[1], code: SIN_VALOR.includes(o[0]) ? '' : o[0] })) }], v => { b.c[j].op = v; pintarEd(); });
    else if (act === 'tvar') { const ta = blk.querySelector('textarea'), s = ta.selectionStart, f = ta.selectionEnd; desplegable(btn, gruposVars(i).filter(g => g.g !== 'Contexto'), v => { b.s = b.s.slice(0, s) + `{{${v}}}` + b.s.slice(f); pintarEd(); }); }
  }
  function escribe(e) {
    const el = e.target.closest('[data-in]'); if (!el) return;
    const blk = el.closest('.lq-blk'), b = S.b[+blk.dataset.i], row = el.closest('[data-j]'), j = row ? +row.dataset.j : 0, k = el.dataset.in;
    if (k === 'texto') b.s = el.value;
    else if (k === 'var') b.o[j] = el.value;
    else if (k === 'nombre') b.n = el.value;
    else if (k === 'lit') b.lit = el.value;
    else if (k === 'cval') b.c[j].val = el.value;
    else if (k === 'farg') { b.f[j].a = b.f[j].a || []; b.f[j].a[+el.dataset.k] = el.value; }
    pintarPrev();
  }
  // Orden de los bloques: se arrastran desde el asa.
  function arrastre(box) {
    let desde = null;
    box.addEventListener('mousedown', e => { const g = e.target.closest('.lq-grip'); if (g) g.closest('.lq-blk').draggable = true; });
    box.addEventListener('mouseup', () => box.querySelectorAll('.lq-blk').forEach(x => { x.draggable = false; }));
    box.addEventListener('dragstart', e => { const b = e.target.closest && e.target.closest('.lq-blk'); if (!b) return; desde = +b.dataset.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(desde)); b.classList.add('is-drag'); });
    box.addEventListener('dragover', e => { if (desde === null) return; const b = e.target.closest('.lq-blk'); if (!b) return; e.preventDefault(); box.querySelectorAll('.is-over').forEach(x => x.classList.remove('is-over')); b.classList.add('is-over'); });
    box.addEventListener('drop', e => { const b = e.target.closest('.lq-blk'); if (desde === null || !b) return; e.preventDefault(); const a = +b.dataset.i, [m] = S.b.splice(desde, 1); S.b.splice(a, 0, m); desde = null; pintarEd(); });
    box.addEventListener('dragend', () => { desde = null; pintarEd(); });
  }
  function tecla(e) { if (e.key !== 'Escape' || !S) return; e.preventDefault(); e.stopPropagation(); if ($('lq-dd')) cerrarDd(); else cerrar(); }
  function fuera(e) { if ($('lq-dd') && !e.target.closest('#lq-dd')) cerrarDd(); }
  function cerrar() { cerrarDd(); const m = $('lq-modal'); if (m) m.remove(); document.removeEventListener('keydown', tecla, true); document.removeEventListener('mousedown', fuera, true); S = null; }

  /* o = { id, vars: [{g, items:[{v,label,code}]}], prospects: [{label, data}], render(código, data), value(nombre, data), insert(código) } */
  function abrir(o) {
    cerrar();
    S = { o, pi: 0, p: BLANCO, b: [] };
    const m = document.createElement('div'); m.id = 'lq-modal'; m.className = 'lq-back';
    m.innerHTML = `<div class="lq-box" role="dialog" aria-modal="true" aria-labelledby="lq-tit">
      <div class="lq-hd"><div><h3 id="lq-tit">Sintaxis Liquid de plantilla</h3><p>Adapta el contenido a cada prospecto (columna, puesto, sector…) y a las circunstancias (la fecha en que se envía).</p></div><button type="button" class="lq-ico" data-act="cerrar" title="Cerrar">${svg(I.x, 18)}</button></div>
      <div class="lq-main"><nav class="lq-list" id="lq-list"></nav>
        <div class="lq-side"><div class="lq-ed" id="lq-ed"></div>
          <div class="lq-prev"><div class="lq-prev__r"><span>Vista previa de</span><select class="form-input" id="lq-pros">${o.prospects.map((p, i) => `<option value="${i}">${esc(p.label)}</option>`).join('')}</select><div class="lq-out" id="lq-out"></div><div class="lq-bug"><button type="button" class="lq-ico" data-act="bug" title="Ver el código">${svg(I.bug, 16)}</button><div class="lq-pop" id="lq-pop"><small>Código que se insertará</small><pre id="lq-code"></pre></div></div></div><div class="lq-datos" id="lq-datos"></div></div>
        </div></div>
      <div class="lq-ft"><button type="button" class="btn btn--ghost btn--sm" data-act="cerrar">Cancelar</button><span id="lq-why"></span><button type="button" class="btn btn--primary btn--sm" id="lq-ok" data-act="insertar">Insertar esta sintaxis Liquid</button></div>
    </div>`;
    m.addEventListener('click', e => { e.stopPropagation(); if (e.target === m) return; clic(e); });
    m.addEventListener('input', escribe);
    m.querySelector('#lq-pros').addEventListener('change', e => { S.pi = +e.target.value; pintarPrev(); });
    document.body.appendChild(m);
    arrastre(m.querySelector('#lq-ed'));
    document.addEventListener('keydown', tecla, true);
    document.addEventListener('mousedown', fuera, true);
    elegirPlantilla(o.id || '');
  }

  window.LiquidUI = { open: abrir, close: cerrar, compilar, falta, plantillas: () => PLANTILLAS.map(p => ({ id: p.id, nombre: p.n })), bloquesDe: id => (PLANTILLAS.find(p => p.id === id) || BLANCO).b() };
})();

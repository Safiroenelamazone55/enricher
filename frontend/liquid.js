/* Sintaxis Liquid de los mensajes de Nova. ARCHIVO COMPARTIDO: frontend/liquid.js y backend/services/liquid.js deben ser idénticos
   (la vista previa y el email que sale se calculan con la misma regla).
   Admite: {{variable | filtro: "x"}}, {% if %} {% elsif %} {% else %} {% endif %}, {% unless %} {% endunless %},
   {% assign nombre = valor | filtro %} y {% spin %}{% variation %}…{% endspin %}. Una etiqueta sin pareja queda escrita tal cual, para que se vea. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NovaLiquid = factory();
})(this, function () {
  'use strict';
  const RE = /\{%(-?)([\s\S]*?)(-?)%\}|\{\{([^{}]*)\}\}/g;
  const OPENERS = { if: 'endif', unless: 'endunless', spin: 'endspin' };
  const CLOSERS = { endif: ['if', 'unless'], endunless: ['unless', 'if'], endspin: ['spin'] };
  const MIDDLE = { elsif: ['if', 'unless'], elseif: ['if', 'unless'], else: ['if', 'unless'], variation: ['spin'] };

  function tokenize(str) {
    const out = []; let last = 0, m, trimNext = false;
    const texto = s => { if (trimNext) { s = s.replace(/^\s+/, ''); trimNext = false; } if (s) out.push({ k: 'txt', s }); };
    RE.lastIndex = 0;
    while ((m = RE.exec(str))) {
      texto(str.slice(last, m.index)); last = RE.lastIndex;
      if (m[4] !== undefined) {
        const e = m[4].trim();
        if (e) out.push({ k: 'out', e, raw: m[0] }); else out.push({ k: 'txt', s: m[0] });
        trimNext = false; continue;
      }
      if (m[1] && out.length && out[out.length - 1].k === 'txt') out[out.length - 1].s = out[out.length - 1].s.replace(/\s+$/, '');
      const body = m[2].trim(), sp = /^(\w+)\s*([\s\S]*)$/.exec(body);
      out.push({ k: 'tag', name: sp ? sp[1] : '', arg: sp ? sp[2].trim() : '', raw: m[0] });
      trimNext = !!m[3];
    }
    texto(str.slice(last));
    return out;
  }

  // Empareja cada etiqueta que abre con la que cierra; las que se quedan solas se tratan como texto.
  function parse(str) {
    const T = tokenize(String(str == null ? '' : str)), pila = [], problemas = [];
    T.forEach((t, i) => {
      if (t.k !== 'tag') return;
      if (OPENERS[t.name]) { pila.push({ i, name: t.name, mids: [] }); return; }
      if (MIDDLE[t.name]) {
        const f = pila[pila.length - 1];
        if (f && MIDDLE[t.name].includes(f.name)) f.mids.push(i); else problemas.push({ t: 'suelta', tag: t.raw });
        return;
      }
      if (CLOSERS[t.name]) {
        const f = pila[pila.length - 1];
        if (f && CLOSERS[t.name].includes(f.name)) { pila.pop(); T[f.i].fin = i; T[f.i].mids = f.mids; t.usada = true; f.mids.forEach(j => { T[j].usada = true; }); }
        else problemas.push({ t: 'suelta', tag: t.raw });
        return;
      }
      if (t.name === 'assign' && /^[^=]+=[\s\S]+$/.test(t.arg)) return;
      problemas.push({ t: 'desconocida', tag: t.raw });
    });
    pila.forEach(f => problemas.push({ t: 'sin_cerrar', tag: T[f.i].raw, falta: OPENERS[f.name] }));
    function nodos(a, b) {
      const out = [];
      for (let i = a; i < b; i++) {
        const t = T[i];
        if (t.k === 'txt') { out.push(t); continue; }
        if (t.k === 'out') { out.push(t); continue; }
        if (t.name === 'assign') { const m = /^([^=]+?)\s*=\s*([\s\S]+)$/.exec(t.arg); if (m) { out.push({ k: 'assign', n: m[1].trim(), e: m[2].trim() }); continue; } }
        if (OPENERS[t.name] && t.fin !== undefined) {
          const cortes = [i, ...t.mids, t.fin], ramas = [];
          for (let r = 0; r < cortes.length - 1; r++) {
            const h = T[cortes[r]], hijos = nodos(cortes[r] + 1, cortes[r + 1]);
            ramas.push({ tag: h.name, cond: h.name === 'else' ? null : h.arg, body: hijos });
          }
          out.push(t.name === 'spin' ? { k: 'spin', ramas, raw: T.slice(i, t.fin + 1).map(x => x.raw || x.s).join('') } : { k: 'if', neg: t.name === 'unless', ramas });
          i = t.fin; continue;
        }
        out.push({ k: 'txt', s: t.raw });
      }
      return out;
    }
    return { nodos: nodos(0, T.length), problemas };
  }

  // Corta por un separador sin romper lo que va entre comillas.
  function cortar(s, re) {
    const out = []; let ini = 0, q = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === q) q = ''; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      re.lastIndex = i; const m = re.exec(s);
      if (m) { out.push(s.slice(ini, i)); ini = i + m[0].length; i = ini - 1; }
    }
    out.push(s.slice(ini));
    return out;
  }
  const literal = s => { const m = /^(["'])([\s\S]*)\1$/.exec(s); return m ? m[2] : null; };
  const esNumero = s => /^-?\d+(\.\d+)?$/.test(s);
  const VACIOS = ['blank', 'empty', 'nil', 'null'];
  function expresion(e) {
    if (e.indexOf('|') < 0) return { base: e.trim(), filtros: [] };
    const p = cortar(e, /\|/y).map(x => x.trim());
    return { base: p[0], filtros: p.slice(1).filter(Boolean).map(f => { const m = /^([\w]+)\s*(?::\s*([\s\S]*))?$/.exec(f); return m ? { k: m[1], a: m[2] === undefined ? [] : cortar(m[2], /,/y).map(x => x.trim()) } : { k: f, a: [] }; }) };
  }

  // ── Fechas: se calculan en la zona horaria de la secuencia ──
  function enZona(d, tz) {
    try {
      const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz || 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach(x => { p[x.type] = x.value; });
      return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second));
    } catch (e) { return d; }
  }
  const esFecha = v => v && typeof v === 'object' && v.fecha instanceof Date;
  function aFecha(v) {
    if (esFecha(v)) return v.fecha;
    const s = String(v == null ? '' : v).trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(s))) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)));
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    if (/^\d{9,11}$/.test(s)) return new Date(+s * 1000);
    return null;
  }
  const DIAS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MESES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dos = n => String(n).padStart(2, '0');
  function formatear(d, f) {
    return String(f).replace(/%(-?)([a-zA-Z%])/g, (m, sin, c) => {
      const h = d.getUTCHours(), n = x => sin ? String(x) : dos(x);
      switch (c) {
        case 'Y': return String(d.getUTCFullYear());
        case 'y': return dos(d.getUTCFullYear() % 100);
        case 'm': return n(d.getUTCMonth() + 1);
        case 'd': return n(d.getUTCDate());
        case 'e': return String(d.getUTCDate());
        case 'B': return MESES[d.getUTCMonth()];
        case 'b': return MESES[d.getUTCMonth()].slice(0, 3);
        case 'A': return DIAS[d.getUTCDay()];
        case 'a': return DIAS[d.getUTCDay()].slice(0, 3);
        case 'H': return n(h);
        case 'I': return n(h % 12 || 12);
        case 'M': return dos(d.getUTCMinutes());
        case 'S': return dos(d.getUTCSeconds());
        case 'p': return h < 12 ? 'AM' : 'PM';
        case 'P': return h < 12 ? 'am' : 'pm';
        case 's': return String(Math.floor(d.getTime() / 1000));
        case '%': return '%';
        default: return m;
      }
    });
  }
  const numero = v => { const m = String(v == null ? '' : v).replace(/(\d)[.,](?=\d{3}(\D|$))/g, '$1').match(/-?\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(',', '.')) : null; };
  const texto = v => v == null ? '' : esFecha(v) ? formatear(v.fecha, '%Y-%m-%d') : String(v);
  const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
  const FILTROS = {
    downcase: v => texto(v).toLowerCase(),
    upcase: v => texto(v).toUpperCase(),
    capitalize: v => mayus(texto(v).toLowerCase()),
    titlecase: v => texto(v).toLowerCase().replace(/(^|[\s\-(/])(\S)/g, (m, a, b) => a + b.toUpperCase()),
    default: (v, a) => texto(v).trim() === '' ? texto(a[0]) : v,
    append: (v, a) => texto(v) + texto(a[0]),
    prepend: (v, a) => texto(a[0]) + texto(v),
    replace: (v, a) => texto(a[0]) ? texto(v).split(texto(a[0])).join(texto(a[1])) : v,
    remove: (v, a) => texto(a[0]) ? texto(v).split(texto(a[0])).join('') : v,
    strip: v => texto(v).trim(),
    truncate: (v, a) => { const n = parseInt(texto(a[0]), 10) || 50, s = texto(v); return s.length > n ? s.slice(0, Math.max(0, n - 1)).trimEnd() + '…' : s; },
    split: (v, a) => ({ lista: texto(v).split(texto(a[0]) || ' ') }),
    first: v => v && v.lista ? (v.lista[0] || '') : texto(v).charAt(0),
    last: v => v && v.lista ? (v.lista[v.lista.length - 1] || '') : texto(v).slice(-1),
    plus: (v, a) => { const x = numero(texto(v)), y = numero(texto(a[0])); return x === null || y === null ? v : String(x + y); },
    minus: (v, a) => { const x = numero(texto(v)), y = numero(texto(a[0])); return x === null || y === null ? v : String(x - y); },
    date: (v, a) => { const d = aFecha(v); return d ? formatear(d, texto(a[0]) || '%d/%m/%Y') : v; },
    plus_days: (v, a) => { const d = aFecha(v); return d ? { fecha: new Date(d.getTime() + (parseInt(texto(a[0]), 10) || 0) * 864e5) } : v; },
    plus_business_days: (v, a) => {
      const d = aFecha(v); if (!d) return v;
      let n = Math.min(400, Math.max(0, parseInt(texto(a[0]), 10) || 0)), x = new Date(d.getTime());
      while (n > 0) { x = new Date(x.getTime() + 864e5); const g = x.getUTCDay(); if (g !== 0 && g !== 6) n--; }
      return { fecha: x };
    },
  };

  function entorno(env) {
    const locales = Object.create(null);
    const buscar = n => {
      if (n in locales) return locales[n];
      const v = env.valor(n);
      if ((v === null || v === undefined || v === '') && /^(now|today)$/.test(n)) return { fecha: enZona(env.now || new Date(), env.tz) };
      return v === undefined ? null : v;
    };
    const operando = s => {
      const l = literal(s);
      if (l !== null) return l === 'now' || l === 'today' ? { fecha: enZona(env.now || new Date(), env.tz) } : l;
      if (esNumero(s)) return s;
      if (VACIOS.includes(s)) return '';
      if (s === 'true' || s === 'false') return s;
      return buscar(s);
    };
    // El texto entre comillas de un filtro es literal siempre (aunque diga «now»).
    const argumento = s => { const l = literal(s); return l !== null ? l : operando(s); };
    function evaluar(e) {
      const x = expresion(e);
      let v = operando(x.base); const hallada = v !== null;
      let porDefecto = false;
      for (const f of x.filtros) {
        const fn = Object.prototype.hasOwnProperty.call(FILTROS, f.k) ? FILTROS[f.k] : null;
        if (f.k === 'default') porDefecto = true;
        if (fn) v = fn(v, f.a.map(argumento));
      }
      if (v && v.lista) v = v.lista.join(' ');
      return { v, base: x.base, hallada, porDefecto, filtros: x.filtros.length };
    }
    function atomo(c) {
      let m = /^([\s\S]+?)\s*(==|!=|>=|<=|>|<)\s*([\s\S]+)$/.exec(c) || /^([\s\S]+?)\s+(contains)\s+([\s\S]+)$/.exec(c);
      if (!m) return texto(operando(c)) !== '';
      const a = texto(operando(m[1].trim())).trim().toLowerCase(), b = texto(operando(m[3].trim())).trim().toLowerCase(), op = m[2];
      if (op === '==') return a === b;
      if (op === '!=') return a !== b;
      if (op === 'contains') return b !== '' && a.includes(b);
      const x = numero(a), y = numero(b);
      if (x === null || y === null) return false;
      return op === '>' ? x > y : op === '<' ? x < y : op === '>=' ? x >= y : x <= y;
    }
    function cumple(c) {
      // Dentro de {% %} el nombre va sin llaves; si alguien las pone, se entiende igual.
      const s = String(c || '').replace(/\{\{|\}\}/g, '').trim();
      if (!s) return false;
      const entera = /[=<>!"'|]|\scontains\s/.test(s) ? null : env.valor(s);
      if (entera !== null && entera !== undefined) return entera !== '';   // columnas cuyo nombre lleva «and» u «or»
      return cortar(s, /\s+or\s+/y).some(g => cortar(g, /\s+and\s+/y).every(a => atomo(a.trim())));
    }
    return { locales, evaluar, cumple };
  }

  function huella(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* env.valor(nombre) → texto, o null si esa variable no existe. Opcionales: env.falta(original, nombre, existe) para lo que queda vacío,
     env.pone(texto) para cada valor insertado, env.texto(trozo) para el texto fijo, env.now, env.tz y env.semilla (reparte las variaciones). */
  function render(str, env) {
    const E = entorno(env), fijo = env.texto || (s => s);
    function correr(nodos) {
      let out = '';
      for (const n of nodos) {
        if (n.k === 'txt') out += fijo(n.s);
        else if (n.k === 'out') {
          const r = E.evaluar(n.e), s = texto(r.v);
          if (s !== '') out += env.pone ? env.pone(s) : s;
          else if (!r.porDefecto) out += env.falta ? env.falta(n.raw, r.base, r.hallada) : '';
        } else if (n.k === 'assign') E.locales[n.n] = E.evaluar(n.e).v;
        else if (n.k === 'spin') {
          const ops = n.ramas.filter((r, i) => i > 0 || r.body.some(x => x.k !== 'txt' || x.s.trim()));
          if (ops.length) out += correr(ops[huella(String(env.semilla || '') + '|' + n.raw) % ops.length].body).trim();
        } else {
          for (let i = 0; i < n.ramas.length; i++) {
            const r = n.ramas[i];
            const si = r.cond === null ? true : (i === 0 && n.neg) ? !E.cumple(r.cond) : E.cumple(r.cond);
            if (si) { out += correr(r.body); break; }
          }
        }
      }
      return out;
    }
    return correr(parse(str).nodos);
  }

  // Variables que usa un texto: [{ nombre, enCondicion, valor }]. No cuenta las fijadas con {% assign %}, los textos entre comillas ni «now».
  function referencias(str) {
    const out = [], propias = new Set();
    const pon = (s, enCondicion, valor) => {
      s = String(s || '').trim();
      if (!s || literal(s) !== null || esNumero(s) || VACIOS.includes(s) || /^(true|false|now|today)$/.test(s) || propias.has(s)) return;
      out.push({ nombre: s, enCondicion, valor: valor === undefined ? null : valor });
    };
    const deExpr = e => { const x = expresion(e); pon(x.base, false); x.filtros.forEach(f => f.a.forEach(a => pon(a, false))); };
    function andar(nodos) {
      for (const n of nodos) {
        if (n.k === 'out') deExpr(n.e);
        else if (n.k === 'assign') { deExpr(n.e); propias.add(n.n); }
        else if (n.k === 'spin') n.ramas.forEach(r => andar(r.body));
        else if (n.k === 'if') n.ramas.forEach(r => {
          if (r.cond !== null) {
            const s = String(r.cond).replace(/\{\{|\}\}/g, '').trim();
            cortar(s, /\s+(?:or|and)\s+/y).forEach(a => {
              const m = /^([\s\S]+?)\s*(==|!=|>=|<=|>|<)\s*([\s\S]+)$/.exec(a.trim()) || /^([\s\S]+?)\s+(contains)\s+([\s\S]+)$/.exec(a.trim());
              if (!m) { pon(a, true); return; }
              pon(m[1], true, m[2] === '==' ? literal(m[3].trim()) : null);
              pon(m[3], true);
            });
          }
          andar(r.body);
        });
      }
    }
    andar(parse(str).nodos);
    return out;
  }

  // Avisos legibles de lo que está mal escrito en un texto.
  function problemas(str) {
    const P = parse(str), out = P.problemas.map(p => p.t === 'sin_cerrar' ? `A «${p.tag}» le falta su «{% ${p.falta} %}».`
      : p.t === 'suelta' ? `«${p.tag}» no tiene una condición abierta antes.` : `Nova no reconoce «${p.tag}».`);
    const raros = new Set();
    const deExpr = e => expresion(e).filtros.forEach(f => { if (!Object.prototype.hasOwnProperty.call(FILTROS, f.k)) raros.add(f.k); });
    const andar = ns => ns.forEach(n => { if (n.k === 'out' || n.k === 'assign') deExpr(n.e); if (n.ramas) n.ramas.forEach(r => andar(r.body)); });
    andar(P.nodos);
    raros.forEach(f => out.push(`Nova no reconoce el filtro «${f}».`));
    return out;
  }

  return { render, referencias, problemas, parse, expresion, filtros: Object.keys(FILTROS) };
});

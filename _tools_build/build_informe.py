"""Genera el visor público de informes (frontend/informe.js y frontend/informe-widgets.css) a partir del código REAL de Informes.

  · informe.js  = plantilla frontend/informe.tpl.js + el bloque de widgets copiado tal cual de frontend/app.js
  · informe-widgets.css = las reglas de style.css/mobile.css que usan esos widgets

Así el informe compartido se ve y calcula igual que Informes dentro de Nova. Si cambias un widget en app.js (entre los marcadores
`const _INF_SYS = {` y `function _infPaintBody`), vuelve a ejecutar:  python _tools_build/build_informe.py
"""
import re, sys, io
F = 'C:/enricher/frontend/'

def read(p):
    return open(p, encoding='utf8', newline='').read().replace('\r\n', '\n')

# ───────────── JS ─────────────
app = read(F + 'app.js')
# A) definición de las pestañas del sistema (qué widgets lleva cada una)
a0 = app.index('  const _INF_SYS = {')
a1 = app.index('\n  };\n', a0) + len('\n  };\n')
bloque_sys = app[a0:a1]
# B) helpers + widgets, hasta justo antes de pintar en la página interna
b0 = app.index('  const _rpN = n =>')
b1 = app.index('  function _infPaintBody()')
bloque_w = app[b0:b1]
# Idioma: el bloque copiado formatea con 'es-PE' y trae las letras de los días en español; se enlazan al idioma elegido en el visor (LOCALE() / LANG)
assert "'es-PE'" in bloque_w
bloque_w = bloque_w.replace("'es-PE'", 'LOCALE()')
_dn = "const DN = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];"
assert _dn in bloque_w, 'cambió el mapa de días del calendario de calor'
bloque_w = bloque_w.replace(_dn, "const DN = LANG === 'en' ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['D', 'L', 'M', 'X', 'J', 'V', 'S'];")
for bad in ['_renderBody', 'apiFetch', 'showBanner']:
    assert bad not in bloque_w, 'el bloque de widgets usa ' + bad + ': hay que añadir un sustituto en informe.tpl.js'
tpl = read(F + 'informe.tpl.js')
assert '/*__INF_SYS__*/' in tpl and '/*__WIDGETS__*/' in tpl
out = tpl.replace('/*__INF_SYS__*/', bloque_sys).replace('/*__WIDGETS__*/', bloque_w)
header = '/* GENERADO por _tools_build/build_informe.py desde app.js (widgets de Informes) + informe.tpl.js. NO editar a mano: edita la plantilla y regenera. */\n'
open(F + 'informe.js', 'w', encoding='utf8', newline='\n').write(header + out)

# ───────────── CSS ─────────────
KEEP = re.compile(r'\.(rp-|rd-card|rd-t\b|rd-tabs|rd-none|rd-g2|rd-sel|ll-seg|ll-empty|inf-fn|inf-rk|inf-two|inf-lg|ldh-num|ldh-dim|ldh-row|ldh-h|cq-ic|cq-act|cm-av|cm-sw|cc-soon|cc-chip)')

def split_rules(css):
    """Divide un CSS en reglas de primer nivel (respeta llaves anidadas, comentarios y cadenas)."""
    i, n, rules = 0, len(css), []
    while i < n:
        while i < n and css[i] in ' \t\r\n': i += 1
        if i >= n: break
        if css.startswith('/*', i):
            j = css.find('*/', i + 2); i = n if j < 0 else j + 2; continue
        j = i; depth = 0; q = None
        while j < n:
            c = css[j]
            if q:
                if c == '\\': j += 1
                elif c == q: q = None
            elif css.startswith('/*', j):
                k = css.find('*/', j + 2); j = n if k < 0 else k + 1
            elif c in '"\'': q = c
            elif c == '{': depth += 1
            elif c == '}':
                depth -= 1
                if depth == 0: j += 1; break
            elif c == ';' and depth == 0: j += 1; break
            j += 1
        rules.append(css[i:j].strip()); i = j
    return rules

def selector(rule):
    return rule[:rule.index('{')] if '{' in rule else rule

def filtrar(rules):
    out = []
    for r in rules:
        head = selector(r).strip()
        if head.startswith('@media') or head.startswith('@supports'):
            inner = r[r.index('{') + 1: r.rindex('}')]
            keep = [x for x in split_rules(inner) if KEEP.search(selector(x))]
            if keep: out.append(head + ' {\n' + '\n'.join(keep) + '\n}')
        elif head.startswith('@keyframes') or head.startswith('@font-face') or head.startswith('@import'):
            continue
        elif head.startswith(':root'):
            out.append(r)
        elif KEEP.search(head):
            out.append(r)
    return out

css = []
for name in ('style.css', 'mobile.css'):
    css += filtrar(split_rules(read(F + name)))
# @keyframes que usan los widgets (spinners/barras)
kf = [r for r in split_rules(read(F + 'style.css')) if selector(r).strip().startswith('@keyframes')]
open(F + 'informe-widgets.css', 'w', encoding='utf8', newline='\n').write('/* GENERADO por _tools_build/build_informe.py desde style.css/mobile.css (reglas de los widgets de Informes). NO editar a mano. */\n' + '\n'.join(css) + '\n' + '\n'.join(kf) + '\n')
print('informe.js', len(out), 'bytes · informe-widgets.css', sum(len(x) for x in css), 'bytes en', len(css), 'reglas')

# ───────────── Mapa widget → fuentes de datos (para que el SERVIDOR sepa qué datos expone cada pestaña) ─────────────
import json
w0 = bloque_w.index('const _RPW = {'); w1 = bloque_w.index('const _RPW_GROUPS')
rpw = bloque_w[w0:w1]
starts = [(m.group(1), m.start()) for m in re.finditer(r'\n    (\w+): \{ t: ', rpw)]
srcs = {}
for n, (wid, st) in enumerate(starts):
    seg = rpw[st: starts[n + 1][1] if n + 1 < len(starts) else len(rpw)]
    m = re.search(r"srcs: \[([^\]]*)\]", seg)
    assert m, 'widget sin srcs: ' + wid
    srcs[wid] = re.findall(r"'(\w+)'", m.group(1))
sysdef = {}
for m in re.finditer(r"\n    (\w+): \['([^']*)', '[^']*', \[([^\]]*)\]\]", bloque_sys):
    sysdef[m.group(1)] = {'nombre': m.group(2), 'widgets': re.findall(r"'(\w+)'", m.group(3))}
assert set(sysdef) == {'overview', 'campaigns', 'activity', 'team', 'calls'}, sysdef.keys()
for t, d in sysdef.items():
    for w in d['widgets']: assert w in srcs, ('widget de pestaña sin definición', t, w)
mod = '// GENERADO por _tools_build/build_informe.py desde app.js (Informes). NO editar a mano.\n// Qué widgets lleva cada pestaña y de qué fuentes de datos se alimenta cada widget: el servidor lo usa para exponer SOLO lo que una pestaña compartida necesita.\n'
mod += 'module.exports = ' + json.dumps({'sys': sysdef, 'srcs': srcs}, ensure_ascii=False, indent=1) + ';\n'
open('C:/enricher/backend/services/reportWidgets.js', 'w', encoding='utf8', newline='\n').write(mod)
print('reportWidgets.js:', len(srcs), 'widgets,', len(sysdef), 'pestañas')

# Versión de los archivos en informe.html (el HTML no se cachea, los .js/.css sí): un hash del contenido evita servir una copia vieja
import hashlib
def _h(name): return hashlib.md5(open(F + name, 'rb').read()).hexdigest()[:8]
html = read(F + 'informe.html')
for name in ('informe-widgets.css', 'informe.css', 'informe.js'):
    html = re.sub(r'(/' + re.escape(name) + r')\?v=\w+', lambda m, n=name: m.group(1) + '?v=' + _h(n), html)
open(F + 'informe.html', 'w', encoding='utf8', newline='\n').write(html)
print('informe.html versionado:', ', '.join(n + '=' + _h(n) for n in ('informe-widgets.css', 'informe.css', 'informe.js')))

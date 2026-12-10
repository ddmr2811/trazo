// Fallos «de IA» en un documento de Trazo: lo que delata un diseño hecho sin criterio. Sale de unslop-ui (U1–U20)
// y de lo que Dani prohíbe siempre (numeraciones, cursiva serif, pastillas, glifos, cristal, halos, subtítulos grises
// bajo cada cosa, eyebrows y cifras inventadas). Se mide sobre el documento (no sobre el HTML, que lleva posiciones
// absolutas): sirve para comparar antes y después y para la revisión automática tras generar.
import type { Doc, Paint, TNode } from '../shared/ops.ts'
import { resolveVars } from '../src/components.ts'
import { mixOklab } from '../shared/color.ts'
import { sinApertura } from './ortografia.ts'
import { pageToggle, panelOff } from '../src/paint.ts'
import type { RefAllow } from './ref-web.ts'
import type { Calco } from './brujula.ts'

export interface Tell { rule: string; id: string; what: string }

const RULES: Record<string, string> = {
  eyebrow: 'U1 eyebrow: texto pequeño en mayúsculas o espaciado encima de un título',
  numeracion: 'U2 numeración decorativa (01, 02…)',
  subtitulos: 'U3 subtítulo gris bajo cada título',
  estado: 'U6 cadena de datos con «·» o «|»',
  staccato: 'U8 eslogan a golpes («Uno. Dos. Tres.»)',
  insignia: 'U9 insignia sin estado real (Nuevo, Popular, Más elegido…)',
  pastilla: 'Pastilla: botón o etiqueta con los extremos redondos',
  'icono-en-cuadro': 'U11 icono en un cuadrito de color sobre cada tarjeta',
  glifo: 'U11 glifo o emoji de adorno',
  degradado: 'U17 degradado',
  halo: 'U17 halo o resplandor de color',
  cristal: 'Cristal: fondo semitransparente sobre otra cosa',
  'peso-extremo': 'U19 peso 800 o 900',
  familias: 'Más de dos familias tipográficas (sin contar la mono de datos)',
  cifra: 'Cifra que no da el encargo (porcentajes, «+500», años de experiencia…)',
  solape: 'Textos que se pisan',
  tapado: 'Texto tapado por otra capa (una foto o un panel pintado encima)',
  cortado: 'Texto o botón que se sale de su contenedor y queda cortado',
  contraste: 'Texto con poco contraste sobre su fondo (menos de 4,5:1, o 3:1 si es grande)',
  'letra-pequena': 'Letra de menos de 12 px',
  'puntos-pequena': 'Letra de puntos (Doto Trazo) por debajo de 20 px: no se lee',
  hueco: 'Un hueco vacío de casi una pantalla entre dos tramos: parece que la página se acaba',
  desborda: 'Un texto de una línea que no cabe en su caja: se parte y pisa lo de debajo',
  'boton-partido': 'El texto de un botón no cabe en una línea (se parte o se sale)',
  'radio-no-concentrico': 'EST-006: radio de dentro mayor que el de fuera menos el hueco (las esquinas no son concéntricas)',
  'etiquetas-estrechas': 'EST-005: la columna de etiquetas del formulario es más estrecha que su etiqueta más larga',
  'nombre-tilde': 'El nombre de Dani lleva tilde: siempre «Daniel Martin» o «Dani Martin», sin tilde',
  apertura: 'Pregunta o exclamación en español sin su signo de apertura (¿ ¡)',
  comillas: 'Comillas angulares « »: en Trazo, siempre comillas rectas "',
  calco: 'Calco: el acento, la letra y el radio de una misma web de la brújula a la vez',
  'letra-marca': 'Letra de marca o de pago (de un DESIGN.md de la brújula): cámbiala por una libre',
  inspiracion: 'Imagen de una idea «solo inspiración» incrustada: su idea sí, su imagen no',
}
export const RULE_NAMES = RULES

const hasAlpha = (c: string) => /^#[0-9a-f]{8}$/i.test(c) && parseInt(c.slice(7), 16) < 0xe6 && parseInt(c.slice(7), 16) > 0x08
const isGray = (c: string) => {
  const h = c.replace('#', '')
  if (h.length < 6) return false
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  return Math.max(r, g, b) - Math.min(r, g, b) < 24 && r > 90 && r < 200
}
/** El estilo Apple con degradados japoneses (server/estilos/apple.ts) deja degradados en franjas y titulares. Se pide
 * por su nombre: «degradados japoneses» a secas es la carpeta degradados-japoneses (server/carpetas.ts), no este estilo. */
export const APPLE = /\bestilo apple\b|\basagi\b/i
const BADGES = /^(nuevo|nueva|new|popular|pro|beta|ia|ai|top|destacad[oa]|m[aá]s (elegid[oa]|vendid[oa]|popular)|recomendad[oa]|oferta|hot|novedad)$/i
const GLYPH = /^[\s]*[▸▾▹►▶→←↗✦✧✱✳★☆✓✔✗◆◇■□●○•·—–\-]\s|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

/** Fallos del documento (de la página activa). `prompt` sirve para no contar como inventadas las cifras que da el encargo.
 * fondos: el turno recrea el fondo de una carpeta de referencia (server/carpetas.ts): sus degradados a lo ancho valen.
 * allow: en «Mejorar web», lo que ya trae la web de referencia (sus textos, cifras y píldoras son del cliente).
 * brujula: las webs reales que eligió la brújula (server/brujula.ts), sus letras de marca o de pago y las fuentes de
 * las ideas «solo inspiración». */
export type TellOpts = { fondos?: boolean; allow?: RefAllow; brujula?: { calco: Calco[]; pago: string[]; inspiracion: string[] } }
export function tells(doc: Doc, prompt = '', opts: TellOpts = {}): Tell[] {
  const { allow } = opts
  const out: Tell[] = []
  const apple = doc.style === 'apple' || (!doc.style && APPLE.test(prompt))
  const FROM_REF = new Set(['eyebrow', 'numeracion', 'subtitulos', 'estado', 'staccato', 'insignia', 'glifo', 'cifra'])
  const add = (rule: string, n: TNode, what = n.name) => {
    if (allow && FROM_REF.has(rule) && n.type === 'text' && (allow.has(n.text) || (rule === 'cifra' && allow.numbers.has((what.match(/\d+([.,]\d+)?/)?.[0] ?? '').replace(/\./g, '').replace(',', '.'))))) return
    if (allow?.pills && rule === 'pastilla') return
    out.push({ rule, id: n.id, what: what.slice(0, 80) })
  }
  const seen = new Set<string>()
  const all: TNode[] = []
  const walk = (id: string) => {
    const n = doc.nodes[id]
    if (!n || n.hidden || seen.has(id) || panelOff(doc, n)) return
    seen.add(id)
    all.push(n)
    n.children.forEach(walk)
  }
  // Todas las páginas (la activa está en root; las demás, en pages).
  const roots = doc.pages?.length ? doc.pages.flatMap((p) => (p.id === doc.page ? doc.root : p.root)) : doc.root
  roots.forEach(walk)
  // Las reglas de estilo («de IA») miran la web; la hoja de identidad solo pasa por las de geometría.
  const rootOf = (n: TNode): string => (n.parent && doc.nodes[n.parent] ? rootOf(doc.nodes[n.parent]) : n.id)
  const geo = all
  const web = all.filter((n) => rootOf(n) !== IDENTITY)
  const abs = new Map<string, { x: number; y: number }>()
  const pos = (n: TNode): { x: number; y: number } => {
    if (abs.has(n.id)) return abs.get(n.id)!
    const p = n.parent && doc.nodes[n.parent] ? pos(doc.nodes[n.parent]) : { x: 0, y: 0 }
    const r = { x: p.x + n.x, y: p.y + n.y }
    abs.set(n.id, r)
    return r
  }
  const texts = web.filter((n) => n.type === 'text' && n.text.trim())
  // Reglas de texto de cualquier salida (también la hoja de identidad): el nombre sin tilde, ¿ ¡ y comillas rectas.
  for (const t of geo) {
    if (t.type !== 'text' || !t.text.trim()) continue
    if (/\b(Dani|Daniel)\s+Mart[íÍ]n\b/i.test(t.text)) add('nombre-tilde', t, t.text)
    for (const f of sinApertura(t.text)) add('apertura', t, f)
    if (/[«»]/.test(t.text)) add('comillas', t, t.text)
  }
  const fromPrompt = new Set((prompt.match(/\d+([.,]\d+)?/g) ?? []).map((x) => x.replace(',', '.')))

  // Títulos con un texto gris debajo (U3): se cuenta a partir del tercero, que es cuando ya es un reflejo.
  let pairs = 0
  for (const t of texts) {
    const p = pos(t)
    const up = t.text.replace(/[^A-Za-zÁÉÍÓÚÑ]/g, '')
    const caps = up.length >= 3 && up === up.toUpperCase()
    const below = texts.filter((o) => o !== t && Math.abs(pos(o).x - p.x) < 40 && pos(o).y > p.y && pos(o).y - (p.y + t.h) < 48)
    if (t.fontSize <= 14 && t.text.length <= 48 && (caps || t.letterSpacing >= 1) && below.some((o) => o.fontSize >= t.fontSize * 1.6)) add('eyebrow', t, t.text)
    if (/^\s*(0\d\b|\d{2}\s*[/·.—–-]\s|§|\/\/)/.test(t.text)) add('numeracion', t, t.text)
    if (t.fontSize >= 20 && below.some((o) => o.fontSize <= 16 && o.fontSize < t.fontSize * 0.75 && (isGray(o.fill) || o.opacity < 0.8))) if (++pairs > 2) add('subtitulos', t, t.text)
    if ((t.text.match(/\s[·|]\s/g) ?? []).length >= 2) add('estado', t, t.text)
    const sentences = t.text.split(/(?<=\.)\s+/).filter(Boolean)
    if (sentences.length >= 3 && sentences.every((s) => s.split(/\s+/).length <= 3)) add('staccato', t, t.text)
    if (BADGES.test(t.text.trim())) add('insignia', t, t.text)
    if (GLYPH.test(t.text)) add('glifo', t, t.text)
    if (t.fontWeight >= 800) add('peso-extremo', t, t.text)
    // Cifras de reclamo que el encargo no da: «98 %», «+500», «15 años», «4,9 ★», «1.200 pacientes».
    for (const m of t.text.matchAll(/(\+\s?\d[\d.]*|\d[\d.,]*\s?%|\d[\d.,]*\s?(años|pacientes|clientes|opiniones|reseñas|estrellas|proyectos|empresas)|\d[.,]\d\s?(★|\/\s?5))/gi)) {
      const num = (m[0].match(/\d+([.,]\d+)?/)?.[0] ?? '').replace(',', '.')
      if (!fromPrompt.has(num)) add('cifra', t, m[0])
    }
  }
  // La mono de los datos (y la Doto del kit «dm») no cuenta: display, texto y mono es el sistema de Sepal.
  const families = new Set(texts.map((t) => t.fontFamily).filter((f) => f !== 'Geist Mono' && f !== 'Doto Trazo'))
  if (families.size > 2) out.push({ rule: 'familias', id: '', what: [...families].join(', ') })

  // Controles del estilo Glass: el cristal y la forma redonda los pone el kit (fuera de ese estilo no llegan a existir).
  const glassy = (n: TNode): boolean => !!n.web?.glass || (!!n.parent && !!doc.nodes[n.parent]?.web?.glass && doc.nodes[n.parent]!.web!.glass!.c !== 'card')
  for (const n of web) {
    if (n.type === 'text' || n.type === 'path' || glassy(n)) continue
    const hasText = n.children.some((c) => doc.nodes[c]?.type === 'text')
    if (n.h <= 56 && n.w > n.h * 1.6 && n.radius >= n.h / 2 - 1 && hasText) add('pastilla', n)
    const onlyIcon = n.children.length === 1 && doc.nodes[n.children[0]]?.type === 'path'
    if (onlyIcon && n.w <= 72 && n.h <= 72 && n.fill !== 'transparent') add('icono-en-cuadro', n)
    // Con el estilo Apple los degradados (y el grano) van en las franjas a lo ancho (los titulares no pasan por aquí).
    const band = n.type === 'frame' && n.w >= 0.6 * (doc.nodes[rootOf(n)]?.w ?? 1440)
    if (!((apple || opts.fondos) && band) && n.fills?.some((f) => f.type !== 'solid' && f.type !== 'grain' && new Set(stopsOf(f).map((x) => x.c.join())).size > 1)) add('degradado', n)
    if (n.shadow && (!isGray(n.shadow.color) && !/^#0{6}/.test(n.shadow.color) && !/^#(1|2)[0-9a-f]{5}/i.test(n.shadow.color) || n.shadow.blur >= 48)) add('halo', n)
    if (n.type === 'frame' && hasAlpha(n.fill) && n.children.length) add('cristal', n)
  }
  geometry(doc, geo, pos, add)
  if (opts.brujula) anticalco(doc, web, texts, opts.brujula, add)
  return out
}

/** Guía, no plantilla: ni el acento, la letra y el radio de una misma web a la vez, ni sus letras de marca o de pago,
 * ni las imágenes de una idea «solo inspiración». */
function anticalco(doc: Doc, web: TNode[], texts: TNode[], b: NonNullable<TellOpts['brujula']>, add: (rule: string, n: TNode, what?: string) => void) {
  const norm = (f: string) => f.toLowerCase().replace(/[^a-z0-9]/g, '')
  const fams = new Map(texts.map((t) => [norm(t.fontFamily), t]))
  for (const p of b.pago) { const t = fams.get(norm(p)); if (t) add('letra-marca', t, t.fontFamily) }
  // El botón de la acción copiado: un frame bajo con su texto, del color de acción de la marca y con su radio.
  const cerca = (a: string, z: string) => /^#[0-9a-f]{6}/i.test(a) && Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(z.slice(i, i + 2), 16))) < 12
  const botones = web.filter((n) => n.type === 'frame' && n.h >= 28 && n.h <= 72 && n.children.some((c) => doc.nodes[c]?.type === 'text'))
  for (const c of b.calco) {
    const letra = c.letras.map(norm).find((l) => fams.has(l))
    const boton = c.acento && c.radio !== null && letra ? botones.find((n) => cerca(n.fill, c.acento!) && Math.abs(n.radius - c.radio!) <= 1) : undefined
    if (boton) add('calco', boton, `${c.marca}: acento ${c.acento}, letra ${fams.get(letra!)!.fontFamily} y radio ${c.radio}`)
  }
  for (const n of web) if (n.type === 'image' && b.inspiracion.some((f) => f && n.src.includes(f))) add('inspiracion', n, n.src.slice(0, 80))
}

/** Texto de fondo (un ASCII que rellena una forma, un patrón): se sale y se pisa a propósito. */
const deco = (n: TNode) => n.type === 'text' && n.text.length > 300 && n.opacity < 0.9
/** Raíz de la página «Identidad» (server/identidad.ts): es una hoja de marca, no la web. */
export const IDENTITY = 'id-pagina'
type Box = { x: number; y: number; w: number; h: number }
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
const alpha = (c: string) => (c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1)
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
/** Contraste WCAG del texto (con su transparencia) sobre un fondo opaco. */
export function contrast(fg: string, bg: string, opacity = 1) {
  const a = alpha(fg) * opacity
  const f = rgb(fg).map((v, i) => v * a + rgb(bg)[i] * (1 - a))
  const [l1, l2] = [lum(f), lum(rgb(bg))].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}
const solid = (n: TNode): string | null => {
  const c = n.fills?.length ? (n.fills.length === 1 && n.fills[0].type === 'solid' ? n.fills[0].from : null) : n.fill
  return c && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c) && alpha(c) > 0.9 && n.opacity > 0.9 ? c.slice(0, 7) : null
}
const inter = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

type RGBA = [number, number, number, number]
const toRgba = (c: string): RGBA => (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c) ? [...rgb(c), alpha(c)] as RGBA : [0, 0, 0, 0])
const toHex = (c: RGBA) => '#' + c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')
/** Una capa encima de otra (alfa normal). */
const onto = (a: RGBA, b: RGBA): RGBA => {
  const o = a[3] + b[3] * (1 - a[3])
  return o ? [0, 1, 2].map((i) => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / o).concat(o) as RGBA : [0, 0, 0, 0]
}
/** Las paradas de un relleno (from y to si no las tiene). */
export const stopsOf = (p: Paint) => (p.stops?.length ? p.stops.map((x) => ({ c: toRgba(x.color), at: x.at / 100 })) : [{ c: toRgba(p.from), at: 0 }, { c: toRgba(p.to ?? p.from), at: 1 }])
const paintsIn = (f: Paint[] | undefined, m: string) => (f ?? []).filter((p) => !p.mode || p.mode === m)
/** El modo en el que se ve un nodo: el de su frame con themeMode o el que se mide. */
const modeIn = (d: Doc, n: TNode, m: string) => { for (let x: TNode | undefined = n; x; x = x.parent ? d.nodes[x.parent] : undefined) if (x.themeMode && !(x.parent === null && pageToggle(d, x))) return x.themeMode; return m }
/** El color de una capa en un punto de su caja (como lo pinta CSS: premultiplicado). */
function layerAt(p: Paint, x: number, y: number, w: number, h: number): RGBA | null {
  if (p.type === 'grain') return null
  if (p.type === 'solid') return toRgba(p.from)
  let t: number
  if (p.type === 'linear') {
    const a = ((p.angle ?? 180) * Math.PI) / 180, L = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) || 1
    t = ((x - w / 2) * Math.sin(a) - (y - h / 2) * Math.cos(a)) / L + 0.5
  } else {
    const cx = ((p.at?.[0] ?? 50) / 100) * w, cy = ((p.at?.[1] ?? 50) / 100) * h
    const r = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy)) || 1
    const rx = p.size ? (p.size[0] / 100) * w : r, ry = p.size ? (p.size[1] / 100) * h : r
    t = Math.hypot((x - cx) / rx, (y - cy) / ry)
  }
  const st = stopsOf(p)
  if (t <= st[0].at) return st[0].c
  for (let i = 1; i < st.length; i++) {
    if (t > st[i].at) continue
    const [A, B] = [st[i - 1], st[i]], k = (t - A.at) / (B.at - A.at || 1)
    const al = A.c[3] + (B.c[3] - A.c[3]) * k
    return [0, 1, 2].map((j) => (al ? (A.c[j] * A.c[3] + (B.c[j] * B.c[3] - A.c[j] * A.c[3]) * k) / al : 0)).concat(al) as RGBA
  }
  return st[st.length - 1].c
}
/** El color de un nodo en un punto: su color base y encima sus capas del modo. */
function colorAt(n: TNode, m: string, x: number, y: number): RGBA {
  let c = toRgba(n.fill)
  // Etiqueta de estado: su fondo es el color del estado al 18 % (como el color-mix de la exportación).
  if (n.web?.status && /^#[0-9a-f]{6}/i.test(n.web.status)) c = onto([...rgb(n.web.status.slice(0, 7)), 0.18] as RGBA, c)
  for (const p of paintsIn(n.fills, m)) { const l = layerAt(p, x, y, n.w, n.h); if (l) c = onto(l, c) }
  return c
}

/** Lo que se ve en la captura y no en las reglas: textos que se pisan, cosas cortadas, poco contraste y letra mínima. */
function geometry(doc: Doc, all: TNode[], pos: (n: TNode) => { x: number; y: number }, add: (rule: string, n: TNode, what?: string) => void) {
  const box = (n: TNode): Box => ({ ...pos(n), w: n.w, h: n.h })
  const top = (n: TNode): string => (n.parent && doc.nodes[n.parent] ? top(doc.nodes[n.parent]) : n.id)
  const order = new Map(all.map((n, i) => [n.id, i]))
  // La hoja de identidad enseña el símbolo a 29 px a propósito: ahí no cuenta la letra mínima.
  const sheet = (n: TNode) => top(n) === IDENTITY
  const texts = all.filter((n) => n.type === 'text' && n.text.trim() && n.opacity > 0.05)
  // Con variables o fondos por modo, el contraste se mide en cada modo; si no, en el del documento.
  const modes = doc.variables?.length || all.some((n) => n.fills?.some((p) => p.mode)) ? (doc.modes ?? ['light', 'dark']) : [doc.mode ?? (doc.modes ?? ['light'])[0]]
  const modeDocs: [string, Doc][] = modes.map((m) => [m, resolveVars({ ...doc, mode: m })])
  for (const [i, t] of texts.entries()) {
    const b = box(t)
    if (t.fontSize < 12 && !sheet(t)) add('letra-pequena', t, `${t.text.slice(0, 40)} (${t.fontSize} px)`)
    for (const o of texts.slice(i + 1)) {
      // Fuera: el aviso del logo (una o dos letras encima a propósito) y los textos de fondo (ASCII que rellena).
      if (top(o) !== top(t) || [t, o].some((x) => x.text.trim().length <= 2 || deco(x)) || (t.web?.mode && o.web?.mode && t.web.mode !== o.web.mode)) continue
      const ob = box(o)
      if (inter(b, ob) > 0.2 * Math.min(b.w * b.h, ob.w * ob.h)) add('solape', t, `${t.text.slice(0, 30)} / ${o.text.slice(0, 30)}`)
    }
    // Tapado: una foto o un panel opaco pintado después (que no lo contiene) encima de su centro.
    const tc = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    const anc = new Set<string>()
    for (let p = t.parent; p; p = doc.nodes[p]?.parent ?? null) anc.add(p)
    const over = all.find((n) => (order.get(n.id) ?? 0) > (order.get(t.id) ?? 0) && !anc.has(n.id) && top(n) === top(t) && n.type !== 'text' && n.type !== 'path' && (n.type === 'image' || solid(n)) && (() => { const nb = box(n); return tc.x >= nb.x && tc.x <= nb.x + nb.w && tc.y >= nb.y && tc.y <= nb.y + nb.h })())
    if (over && !deco(t)) add('tapado', t, `${t.text.slice(0, 40)} (bajo ${over.name})`)
    // Contraste en cada modo (claro y oscuro): el color real del fondo en 9 puntos del texto, con todas las capas
    // pintadas debajo (degradados, transparencias); si hay una foto debajo, no se juzga.
    for (const [m, dm] of modeDocs) {
      const tm = dm.nodes[t.id]
      if (!tm || (tm.web?.mode && tm.web.mode !== m)) continue
      const tb = box(tm)
      // Toda la caja de la primera o las dos primeras líneas (la línea de letra puede pasar del alto del nodo).
      const lineH = Math.min(Math.max(tb.h, tm.fontSize * tm.lineHeight), tm.fontSize * tm.lineHeight * 2)
      const pts = [0.1, 0.5, 0.9].flatMap((fx) => [0.05, 0.5, 0.95].map((fy) => ({ x: tb.x + tb.w * fx, y: tb.y + lineH * fy })))
      // En una etiqueta de estado, el texto toma el color del estado mezclado con su tinta (como en la exportación).
      const st = tm.parent ? dm.nodes[tm.parent]?.web?.status : undefined
      const stack = all.filter((n) => n !== t && top(n) === top(t) && (order.get(n.id) ?? 0) < (order.get(t.id) ?? 0) && n.type !== 'text' && n.type !== 'path' && !(dm.nodes[n.id]?.web?.mode && dm.nodes[n.id]!.web!.mode !== m))
      let worst = Infinity
      for (const pt of pts) {
        const under = stack.filter((n) => { const nb = box(n); return pt.x >= nb.x && pt.x <= nb.x + nb.w && pt.y >= nb.y && pt.y <= nb.y + nb.h })
        if (under.some((n) => n.type === 'image')) { worst = Infinity; break }
        let bg: RGBA = [1, 1, 1, 1]
        for (const n of under) { const nm = dm.nodes[n.id] ?? n; const nb = box(n); const c = colorAt(nm, modeIn(dm, n, m), pt.x - nb.x, pt.y - nb.y); bg = onto([c[0], c[1], c[2], c[3] * nm.opacity], bg) }
        const hex = toHex(bg)
        const fgs = paintsIn(tm.fills, modeIn(dm, tm, m)).filter((p) => p.type !== 'grain').flatMap((p) => stopsOf(p).map((x) => toHex(onto(x.c, bg)))) 
        const ink = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(tm.fill) ? (st ? mixOklab(st, 0.56, tm.fill.slice(0, 7)) : tm.fill) : null
        for (const fg of fgs.length ? fgs : ink ? [ink] : []) worst = Math.min(worst, contrast(fg, hex, tm.opacity))
      }
      const large = tm.fontSize >= 24 || (tm.fontSize >= 18.5 && tm.fontWeight >= 700)
      if (worst < (large ? 3 : 4.5)) add('contraste', t, `${t.text.slice(0, 40)} (${worst.toFixed(1)}:1${modeDocs.length > 1 ? `, ${m === 'dark' ? 'oscuro' : m === 'light' ? 'claro' : m}` : ''})`)
    }
  }
  // Una foto que asoma por un lado de la página (el cruasán de la panadería): a sangre vale, a medias no.
  for (const n of all) {
    if (n.type !== 'image' || !n.parent) continue
    // En el carril de un carrusel (scrollX), asomar por el lado es a propósito.
    let inLane = false
    for (let p: TNode | undefined = doc.nodes[n.parent]; p; p = p.parent ? doc.nodes[p.parent] : undefined) if (p.web?.scrollX) { inLane = true; break }
    if (inLane) continue
    const f = doc.nodes[top(n)]
    const b = box(n), fb = box(f)
    const left = b.x < fb.x - 4, right = b.x + b.w > fb.x + fb.w + 4
    if (left !== right) add('cortado', n, `${n.name} (se sale de la página)`)
  }
  // EST-006: una caja metida en la esquina de otra con radio: el de dentro no puede pasar de (radio de fuera − hueco).
  for (const n of all) {
    if (n.type !== 'frame' && n.type !== 'rect' && n.type !== 'image') continue
    const p = n.parent ? doc.nodes[n.parent] : undefined
    if (!p || p.type !== 'frame' || p.radius < 6 || n.radius <= 0 || sheet(n)) continue
    const gx = Math.min(n.x, p.w - n.x - n.w), gy = Math.min(n.y, p.h - n.y - n.h)
    // Solo si está en una esquina (cerca de dos bordes) y dentro.
    if (gx < 0 || gy < 0 || gx > p.radius * 1.5 || gy > p.radius * 1.5) continue
    const want = Math.max(0, p.radius - Math.max(gx, gy))
    if (n.radius > want + 2) add('radio-no-concentrico', n, `${n.name} (${n.radius} dentro de ${p.radius} con hueco ${Math.round(Math.max(gx, gy))}: como mucho ${want})`)
  }
  // EST-005: filas de formulario (etiqueta a la izquierda y campo a la derecha): si alguna etiqueta no cabe en una
  // línea en la columna que hay, la columna es más estrecha que la etiqueta más larga.
  const est = (t: TNode) => [...t.text].length * t.fontSize * 0.52 + t.letterSpacing * t.text.length
  for (const f of all.filter((x) => x.type === 'frame' && !sheet(x))) {
    const kids = f.children.map((c) => doc.nodes[c]).filter(Boolean)
    const rows = kids.flatMap((r) => {
      // Una fila: un frame con un texto y, a su derecha, un campo (frame o rect con borde o fondo).
      const parts = r.type === 'frame' ? r.children.map((c) => doc.nodes[c]).filter(Boolean) : []
      const label = parts.find((c) => c.type === 'text' && c.text.length <= 40 && !c.text.includes('\n'))
      // El campo: del alto de un control (36–64 px), a la derecha de la etiqueta.
      const field = parts.find((c) => c !== label && (c.type === 'frame' || c.type === 'rect') && (c.strokeWidth > 0 || c.fill !== 'transparent') && label && c.x >= label.x + label.w - 2 && c.w >= 120 && c.h >= 36 && c.h <= 64)
      return label && field ? [label] : []
    })
    if (rows.length < 2) continue
    const tight = rows.filter((l) => est(l) > l.w + 4 && l.h > l.fontSize * l.lineHeight * 1.4)
    if (tight.length) add('etiquetas-estrechas', tight[0], `${tight[0].text} (cabe en ${Math.round(tight[0].w)} px, necesita ${Math.round(est(tight[0]))})`)
  }
  for (const t of texts) if (t.fontFamily === 'Doto Trazo' && t.fontSize < 20 && !sheet(t)) add('puntos-pequena', t, `${t.text.slice(0, 40)} (${t.fontSize} px)`)
  // Huecos: en cada página (raíz), franjas de más de 300 px de alto sin nada que se vea (texto, imagen, trazado o un
  // panel de otro color que el fondo de la página).
  for (const r of new Set(all.map((n) => top(n)))) {
    const root = doc.nodes[r]
    if (!root || root.type !== 'frame' || r === IDENTITY) continue
    const spans = all.filter((n) => top(n) === r && n.id !== r && (n.type === 'text' || n.type === 'image' || n.type === 'path' || ((n.type === 'frame' || n.type === 'rect') && n.fills?.some((p) => p.type !== 'grain') && n.w < box(root).w * 0.98) || ((n.type === 'frame' || n.type === 'rect') && solid(n) && solid(n) !== solid(root)))).map((n) => { const b = box(n); return [b.y, b.y + b.h] as const }).sort((a, b) => a[0] - b[0])
    let reach = box(root).y
    for (const [a, z] of spans) {
      if (a - reach > 300) { add('hueco', root, `${Math.round(a - reach)} px vacíos a partir de y ${Math.round(reach - box(root).y)}`); break }
      reach = Math.max(reach, z)
    }
  }
  // Un texto de alto fijo de una línea que necesita más ancho que el suyo: en la web se parte y pisa al siguiente.
  for (const t of texts) {
    if (t.sizeH === 'hug' || t.text.includes('\n') || sheet(t) || deco(t) || t.h > t.fontSize * t.lineHeight * 1.5) continue
    const p = t.parent ? doc.nodes[t.parent] : undefined
    if (p && p.type === 'frame' && p.h <= 72 && p.h >= 28) continue // los botones los mira «boton-partido»
    const need = [...t.text].length * t.fontSize * 0.55 + t.letterSpacing * t.text.length
    if (need > t.w * 1.15 && t.fontSize >= 20) add('desborda', t, `${t.text.slice(0, 40)} (necesita ${Math.round(need)} px, tiene ${Math.round(t.w)})`)
  }
  // Un botón (frame bajo con su texto) cuyo texto no cabe en una línea: se parte y el botón se rompe.
  for (const t of texts) {
    const p = t.parent ? doc.nodes[t.parent] : undefined
    if (!p || p.type !== 'frame' || p.h > 72 || p.h < 28 || t.text.includes('\n') || sheet(t)) continue
    const need = [...t.text].length * t.fontSize * 0.55 + t.letterSpacing * t.text.length
    if (need > Math.max(t.w, 1) * 1.12 || need > p.w + 4) add('boton-partido', t, `${t.text.slice(0, 40)} (necesita ${Math.round(need)} px, tiene ${Math.round(Math.min(t.w, p.w))})`)
  }
  // Cortado: texto o botón que se sale más de 4 px de un antecesor que recorta.
  for (const n of all) {
    if (n.type === 'text' && deco(n)) continue
    if (n.type !== 'text' && !(n.type === 'frame' && n.children.some((c) => doc.nodes[c]?.type === 'text'))) continue
    const b = box(n)
    for (let p = n.parent ? doc.nodes[n.parent] : undefined; p; p = p.parent ? doc.nodes[p.parent] : undefined) {
      // Las tarjetas de un carrusel (scrollX) asoman a propósito: se ven al desplazar.
      if (p.web?.scrollX) break
      if (!p.clip && p.parent) continue
      const pb = box(p)
      if (b.x < pb.x - 4 || b.y < pb.y - 4 || b.x + b.w > pb.x + pb.w + 4 || b.y + b.h > pb.y + pb.h + 4) { add('cortado', n, n.type === 'text' ? n.text.slice(0, 40) : n.name); break }
      if (p.clip) break
    }
  }
}

/** Recuento por regla y total. */
export function tellCount(list: Tell[]) {
  const by: Record<string, number> = {}
  for (const t of list) by[t.rule] = (by[t.rule] ?? 0) + 1
  return { total: list.length, by }
}

// Brújula de diseño: un Markdown propio de ideas y preferencias (TRAZO_BRUJULA, formato como server/brujula.ejemplo.md)
// y una carpeta de <marca>/DESIGN.md de webs reales (TRAZO_DESIGN_MD_DIR). Por encargo elige 2 o 3 fuentes afines a su
// tipo, saca sus principios (no sus valores) y deja escrito qué no se puede copiar: el comprobador (server/tells.ts)
// falla si el resultado lleva a la vez el acento, la letra y el radio de una misma web, o una letra de marca o de pago.
// Sin las variables no hace nada: Trazo funciona como siempre.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { ensenaTrabajos } from './molde.ts'
import type { Kind } from './gusto.ts'
import type { Doc, TNode } from '../shared/ops.ts'

interface Idea { ref: string; que: string; guia: string; webs: string; uso: string; fuente: string; seccion: string }
export interface Brujula { prefs: string[]; mapa: Partial<Record<Kind, string[]>>; ideas: Idea[] }
/** Lo que no se puede llevar a la vez de una web real (y sus letras, que pueden ser de marca o de pago). */
export interface Calco { marca: string; acento: string | null; letras: string[]; radio: number | null }
export interface Fuente { nombre: string; tipo: 'web' | 'idea'; uso?: string; toma: string; cambia: string }
export interface Guia { text: string; fuentes: Fuente[]; calco: Calco[]; pago: string[]; inspiracion: string[]; degradados: boolean }
/** Lo que el encargo pone en lugar del acento, la letra y el radio de la fuente. */
export interface Propio { acento: string; letra: string; radio: string }

const plano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const celdas = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

/** Qué tipos de encargo cubre cada etiqueta del mapa («personal/negro+azul», «datos y tablas»…). */
const ETIQUETAS: [RegExp, Kind[]][] = [
  [/personal/, ['personal']],
  [/datos|tabla|dashboard|panel/, ['app']],
  [/escritorio|juego|software/, ['software']],
  [/despacho|servicio/, ['service']],
  [/tienda|local/, ['place', 'product']],
]

export function parseBrujula(md: string): Brujula {
  const prefs: string[] = []
  const mapa: Brujula['mapa'] = {}
  const ideas: Idea[] = []
  let h2 = '', h3 = ''
  let cols: string[] | null = null
  for (const line of md.split('\n')) {
    if (line.startsWith('## ')) { h2 = plano(line); h3 = ''; cols = null; continue }
    if (line.startsWith('### ')) { h3 = line.slice(4).trim(); cols = null; continue }
    if (/^- /.test(line) && h2.includes('preferencias')) prefs.push(line.slice(2).replace(/`[^`]*\/[^`]*`/g, '').replace(/\s+/g, ' ').trim())
    // «- **Por tipo de encargo:** etiqueta → `marca`, `marca`; etiqueta → …»
    const m = line.match(/por tipo de encargo:?\**:?\s*(.*)$/i)
    if (m) for (const tramo of m[1].split(';')) {
      const [etq, marcas] = tramo.split(/→|->/)
      if (!marcas) continue
      const lista = [...marcas.matchAll(/`([^`]+)`/g)].map((x) => x[1].trim())
      for (const [re, kinds] of ETIQUETAS) if (re.test(plano(etq))) for (const k of kinds) mapa[k] = [...(mapa[k] ?? []), ...lista]
    }
    if (line.startsWith('|')) {
      const c = celdas(line)
      if (c.every((x) => /^:?-+:?$/.test(x))) continue
      if (plano(c[0]) === 'ref') { cols = c.map(plano); continue }
      if (!cols) continue
      const get = (name: string) => c[cols!.findIndex((x) => x.startsWith(name))] ?? ''
      ideas.push({ ref: c[0], que: get('que es'), guia: get('hacia donde'), webs: get('webs'), uso: get('uso'), fuente: get('fuente').replace(/`/g, ''), seccion: h3 })
    }
  }
  return { prefs, mapa, ideas }
}

// ── DESIGN.md (con frontmatter YAML o en Markdown suelto) ────────────────────────────────────────────────────────
export interface Design { marca: string; descripcion: string; acento: string | null; letras: string[]; radio: number | null; superficies: string[]; tallas: number[]; tramo: number | null; claves: string[]; evita: string[] }

const HEX = /#[0-9a-f]{6}\b/i
function bullets(md: string, titulo: RegExp): string[] {
  const lines = md.split('\n')
  const i = lines.findIndex((l) => /^#{2,4} /.test(l) && titulo.test(l) || /^\*\*.*\*\*:?\s*$/.test(l.trim()) && titulo.test(l))
  if (i < 0) return []
  const out: string[] = []
  for (const l of lines.slice(i + 1)) {
    if (/^#{1,4} /.test(l) || (out.length && /^\*\*[^*]+\*\*:?\s*$/.test(l.trim()))) break
    if (/^\s*[-*] /.test(l)) out.push(l.replace(/^\s*[-*] /, '').trim())
  }
  return out
}

export function parseDesign(marca: string, md: string): Design {
  const fm = md.startsWith('---') ? `${md.slice(3, md.indexOf('\n---', 3))}\n` : ''
  const block = (name: string) => { const m = fm.match(new RegExp(`^${name}:\\s*\\n((?:(?:[ \\t]+.*)?\\n)*)`, 'm')); return m?.[1] ?? '' }
  const pairs = (b: string) => [...b.matchAll(/^\s{2}([\w-]+):\s*"?([^"\n]*)"?/gm)].map((x) => [x[1], x[2].trim()] as const)
  const colors = new Map(pairs(block('colors')))
  const rounded = new Map(pairs(block('rounded')))
  const px = (v?: string) => (v && /^\d+(\.\d+)?px$/.test(v) ? parseFloat(v) : null)
  let acento = fm ? (colors.get('primary') ?? [...colors].find(([k]) => /accent|brand/.test(k))?.[1] ?? null) : null
  // De cada pila de letras, la primera (las demás son alternativas libres o del sistema).
  const primera = (f: string) => f.split(',')[0].replace(/["'`]/g, '').trim()
  let letras = fm ? [...block('typography').matchAll(/fontFamily:\s*(.+)/g)].map((x) => primera(x[1])) : []
  let radio: number | null = null
  if (fm) {
    // El radio del botón principal (o del primer botón que lo diga).
    const r = block('components').match(/\n\s{2}button[\w-]*:\s*\n(?:\s{4}.*\n)*?\s{4}rounded:\s*"?(?:\{rounded\.([\w-]+)\}|(\d+)px)/)
    radio = r?.[1] ? px(rounded.get(r[1])) : r?.[2] ? Number(r[2]) : null
  } else {
    // Formato suelto: primer hex de «Primary», familias de «Font Families» y primer «Radius» de los botones.
    acento = bullets(md, /primary|brand/i).map((b) => b.match(HEX)?.[0]).find(Boolean) ?? md.match(HEX)?.[0] ?? null
    letras = bullets(md, /font famil/i).map((b) => primera(b.match(/`([^`]+)`/)?.[1] ?? b.match(/:\s*([^,(]+)/)?.[1] ?? '')).filter(Boolean)
    const btn = md.slice(Math.max(0, md.search(/#+ .*button/i)))
    radio = Number(btn.match(/radius:?\**\s*`?(\d+)px/i)?.[1] ?? NaN) || null
  }
  const tallas = [...new Set([...(fm ? block('typography') : md).matchAll(/fontSize:\s*(\d+)px|\|\s*(\d+)px\s*\|/g)].map((x) => Number(x[1] ?? x[2])))].filter((n) => n >= 10).sort((a, b) => a - b)
  letras = [...new Set(letras)]
  const superficies = [...colors].filter(([k]) => /canvas|surface/.test(k) && !/inverse/.test(k)).map(([, v]) => v)
  return {
    marca,
    descripcion: (fm.match(/^description:\s*"?(.*?)"?\s*$/m)?.[1] ?? '').trim(),
    acento: acento?.toLowerCase() ?? null,
    letras,
    radio,
    superficies,
    tallas,
    tramo: px(pairs(block('spacing')).find(([k]) => k === 'section')?.[1]),
    claves: bullets(md, /key characteristics/i),
    evita: bullets(md, /^#{2,4} don'?t/i),
  }
}

// ── Elegir y resumir ──────────────────────────────────────────────────────────────────────────────────────────────
const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
/** Palabras del encargo (y su sinónimo en inglés) para puntuar fuentes: «azul» también busca «blue». */
const SINONIMOS: Record<string, string[]> = { negro: ['oscur', 'dark', 'black'], oscuro: ['oscur', 'dark', 'black'], azul: ['azul', 'blue'], claro: ['light', 'white', 'clar'], blanco: ['light', 'white'], verde: ['green'], rojo: ['red'], naranja: ['orange'], datos: ['data', 'dato', 'tabla', 'kpi', 'dashboard'], tabla: ['table', 'tabla', 'data'], tablas: ['table', 'tabla', 'data'], panel: ['dashboard', 'panel'], denso: ['dense', 'densos'], cifras: ['number', 'kpi', 'cifra'] }
function palabras(text: string) {
  const ws = plano(text).match(/[a-zñ]{4,}/g) ?? []
  return [...new Set(ws.flatMap((w) => [w, ...(SINONIMOS[w] ?? [])]))]
}
const puntos = (ws: string[], text: string) => { const t = plano(text); return ws.filter((w) => t.includes(w)).length }

/** Qué ideas valen para cada tipo de encargo (por las webs y el texto de la idea). */
const AFIN: Record<Kind, RegExp> = {
  personal: /\bdm\b|personal|portfolio/,
  app: /dashboard|tabla|kpi|apps|estado|progreso/,
  software: /\bhu\b|apps|interfaz|cristal/,
  service: /tranquil|servicios|foto/,
  place: /foto|luz|tranquil/,
  product: /foto|3d|profundidad/,
}

/** Principios de una web real en una línea, sin sus valores. */
function principios(d: Design): string {
  const out: string[] = []
  const osc = d.superficies.filter((c) => HEX.test(c) && lum(c) < 0.2)
  if (osc.length >= 2) out.push(`${osc.length} oscuros apilados que se aclaran paso a paso hacia lo que se toca`)
  else if (d.superficies.length) out.push(lum(d.superficies[0]) > 0.6 ? 'lienzo claro con superficies casi iguales' : 'lienzo oscuro con una sola superficie')
  const texto = d.tallas.find((t) => t >= 15 && t <= 18) ?? 16
  const max = d.tallas.at(-1)
  if (max) out.push(`escala de ${d.tallas.length} tallas, el titular ${Math.round(max / texto)}× el texto`)
  if (d.tramo) out.push(`aire entre tramos de unas ${Math.round(d.tramo / texto)} veces el texto`)
  const acentoEscaso = /single|only|sparingly|scarcely|scarce|one accent|never decorative/i.test(`${d.descripcion} ${d.claves.join(' ')}`)
  if (acentoEscaso) out.push('un solo acento, escaso (marca, acción principal y foco)')
  return out.join('; ')
}
/** Una frase de la fuente sin colores, tokens, letras ni el nombre de la marca: el principio, no el valor. */
function limpio(s: string, d: Design) {
  let t = s.replace(/\(?`?\{[\w.-]+\}`?\)?/g, '').replace(/\(?#[0-9a-f]{3,8}\b\)?/gi, '').replace(/`[^`]*`/g, '').replace(/\*\*/g, '')
  for (const w of [d.marca.replace(/\..*/, ''), ...d.letras]) if (w.length > 2) t = t.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), 'la marca')
  return t.replace(/\s+([,.;:)])/g, '$1').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim()
}

/** Letras libres conocidas (las de Trazo, Google Fonts, Fontshare): no cuentan como de marca o de pago. */
const LIBRES = /^(inter|geist|geist mono|hanken grotesk|doto trazo|host grotesk|instrument sans|funnel display|bricolage grotesque|familjen grotesk|schibsted grotesk|literata|newsreader|ibm plex.*|roboto.*|manrope|dm sans|dm mono|space grotesk|space mono|jetbrains mono|source (sans|serif|code).*|noto .*|open sans|lato|montserrat|poppins|work sans|fraunces|playfair display|general sans|satoshi|cabinet grotesk|clash display|switzer|outfit|plus jakarta sans|figtree|onest|unbounded|syne|archivo.*|public sans|karla|rubik|nunito.*|merriweather|lora|eb garamond|inconsolata|fira (sans|code|mono)|ubuntu.*|system-ui|sans-serif|serif|monospace)$/i
/** De pago o de sistema conocidas (además de las propias de cada DESIGN.md). */
const DE_PAGO = ['SF Pro', 'SF Pro Display', 'SF Pro Text', 'SF Mono', 'GT Walsheim', 'TWK Lausanne', 'Circular', 'Söhne', 'Graphik', 'Proxima Nova', 'Helvetica Neue', 'Helvetica', 'Avenir', 'Avenir Next', 'Futura', 'Gotham', 'Akzidenz-Grotesk', 'Neue Haas Grotesk', 'Suisse Intl', 'Aeonik', 'Founders Grotesk']
const esLibre = (f: string) => LIBRES.test(f.trim())

function leer(file: string): string | null { try { return readFileSync(file, 'utf8') } catch { return null } }

/** Carga la brújula de las variables de entorno (o de las rutas dadas). Sin ruta o sin archivo, null. */
export function cargar(rutas: { brujula?: string; designDir?: string } = { brujula: process.env.TRAZO_BRUJULA, designDir: process.env.TRAZO_DESIGN_MD_DIR }) {
  const md = rutas.brujula ? leer(rutas.brujula) : null
  if (!md && !rutas.designDir) return null
  const dir = rutas.designDir && existsSync(rutas.designDir) ? realpathSync(rutas.designDir) : null
  const design = (marca: string): Design | null => {
    if (!dir || !/^[a-z0-9][a-z0-9.-]*$/i.test(marca)) return null
    const f = join(dir, marca, 'DESIGN.md')
    try { if (!realpathSync(f).startsWith(dir + sep)) return null } catch { return null }
    const t = leer(f)
    return t ? parseDesign(marca, t) : null
  }
  // Guías de una idea (un .md junto a la brújula, como MOLDE-TRABAJOS-…md): solo de esa carpeta.
  const bdir = md && rutas.brujula ? realpathSync(dirname(rutas.brujula)) : null
  const guiaMd = (fuente: string): string | null => {
    const f = fuente.replace(/`/g, '').trim()
    if (!bdir || !/\.md$/i.test(f)) return null
    const file = join(bdir, basename(f))
    try { if (!realpathSync(file).startsWith(bdir + sep)) return null } catch { return null }
    return leer(file)
  }
  return { brujula: md ? parseBrujula(md) : { prefs: [], mapa: {}, ideas: [] }, design, guiaMd }
}

/** De una guía de molde en Markdown: el mecanismo, la receta de imágenes y las comprobaciones (sin la historia). */
export function moldeDeGuia(md: string): string {
  const secciones = md.split(/\n(?=## )/)
  const toma = (re: RegExp) => secciones.find((x) => re.test(x.split('\n')[0]))?.trim() ?? ''
  const comprobaciones = toma(/rechazos|comprobaci/i).split('\n').filter((l) => /^- /.test(l)).join('\n')
  // Sin la historia de cada versión («En la v12 falló…»): solo la regla.
  const sinHistoria = (t: string) => t.replace(/\s*\([^)]*`[^`]*\/[^`]*`[^)]*\)/g, '').split('\n').map((l) => l.split(/(?<=\.)\s+/).filter((f) => !/\bv\d{1,2}\b/i.test(f)).join(' ')).join('\n')
  return sinHistoria([toma(/mecanismo/i), toma(/receta|im[aá]genes/i), comprobaciones && `Comprobaciones (se miden tras generar, a 2560, 1440 y 390):\n${comprobaciones}`].filter(Boolean).join('\n\n'))
}

/** Con el diseño hecho: qué quedó en lugar del acento, la letra y el radio de cada web (para el paso «Brújula»). */
export function hecho(doc: Doc, g: Guia): Fuente[] {
  const ns = Object.values(doc.nodes) as TNode[]
  const masUsado = <T>(xs: T[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, z) => z[1] - a[1])[0]?.[0]
  const botones = ns.filter((n) => n.type === 'frame' && n.h >= 28 && n.h <= 72 && n.children.some((c) => doc.nodes[c]?.type === 'text') && (n.fill !== 'transparent' || n.strokeWidth > 0))
  const vivo = (c: string) => /^#[0-9a-f]{6}/i.test(c) && (([r, g2, b]) => Math.max(r, g2, b) - Math.min(r, g2, b) > 60)([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  const acento = masUsado(botones.map((n) => n.fill).filter(vivo)) ?? masUsado(ns.flatMap((n) => [n.fill, n.stroke]).filter(vivo))
  const letra = masUsado(ns.filter((n) => n.type === 'text' && !/mono/i.test(n.fontFamily)).map((n) => n.fontFamily))
  // El radio del botón de la acción (el de color); si no lo hay, el de los demás.
  const radio = masUsado(botones.filter((n) => vivo(n.fill)).map((n) => n.radius)) ?? masUsado(botones.map((n) => n.radius))
  return g.fuentes.map((f) => {
    const c = g.calco.find((x) => x.marca === f.nombre)
    if (!c) return f
    const cambia = [c.acento && `acento ${c.acento} → ${acento ?? 'sin acento de color'}`, c.letras[0] && `letra «${c.letras[0]}» → ${letra ?? '—'}`, c.radio !== null && `radio ${c.radio} → ${radio ?? '—'}`].filter(Boolean).join('; ')
    return { ...f, cambia }
  })
}

const TOPE = 3600
/** La guía para un encargo: 2 webs reales del tipo (las más afines al texto) y 1 idea (2 si no hay webs). */
export function guiar(b: NonNullable<ReturnType<typeof cargar>>, prompt: string, kind: Kind, propio: Propio, opts: { imagenes?: boolean } = {}): Guia | null {
  const ws = palabras(prompt)
  const webs = (b.brujula.mapa[kind] ?? [])
    .map((m, i) => ({ d: b.design(m), i }))
    .filter((x): x is { d: Design; i: number } => !!x.d)
    .map((x) => ({ ...x, s: puntos(ws, `${x.d.descripcion} ${x.d.claves.join(' ')}`) }))
    .sort((a, z) => z.s - a.s || a.i - z.i)
    .slice(0, 2)
    .map((x) => x.d)
  const prefs = b.brujula.prefs.join(' ')
  const ideas = b.brujula.ideas
    .filter((x) => x.guia)
    .map((x, i) => ({ x, i, s: (AFIN[kind].test(plano(`${x.webs} ${x.que} ${x.guia}`)) ? 3 : 0) + puntos(ws, `${x.que} ${x.guia}`) + (prefs.includes(x.ref) ? 2 : 0) }))
    .filter((x) => x.s >= 3)
    .sort((a, z) => z.s - a.s || a.i - z.i)
    .slice(0, webs.length >= 2 ? 1 : 2)
    .map((x) => x.x)
  // Encargo que enseña trabajos, casos o proyectos: entra la idea del molde de trabajos (con su guía), aunque no puntúe.
  const molde = ensenaTrabajos(prompt) ? b.brujula.ideas.find((x) => /molde de trabajos|ense[nñ]ar cada trabajo/i.test(`${x.que} ${x.guia}`)) : undefined
  if (molde && !ideas.includes(molde)) ideas.push(molde)
  if (!webs.length && !ideas.length) return null

  const inspira = (u: string) => /inspiraci/i.test(u)
  const fuentes: Fuente[] = []
  const parts = [`## Brújula de diseño (orienta, no se calca)
Hacia dónde tirar en este encargo, de ${webs.length + ideas.length} fuentes. Toma el principio y nunca el valor: color, letra, contenido y marca son los del encargo (o su kit).
- Nunca a la vez el acento, la letra y el radio de una misma web de abajo. Su letra de marca o de pago, cambiada por una libre (Fontshare, Google Fonts, OFL).
- Ideas «solo inspiración»: la idea hecha a nuestra manera, sin su código ni sus imágenes.
- El riesgo de cada idea es una nota, no un veto: contraste AA, móvil a 390 y prefers-reduced-motion.`]
  if (b.brujula.prefs.length) parts.push(`Preferencias que mandan:\n${b.brujula.prefs.map((p) => `- ${p}`).join('\n')}`)
  for (const d of webs) {
    const p = principios(d)
    const corta = (c: string) => (c.length > 150 ? `${c.slice(0, 150).replace(/\s\S*$/, '')}…` : c)
    const claves = d.claves.map((c) => corta(limpio(c, d))).filter((c) => c.length > 12).slice(0, 3)
    const evita = d.evita.map((c) => corta(limpio(c, d))).filter((c) => c.length > 8).slice(0, 3)
    const pago = d.letras.filter((l) => !esLibre(l))
    parts.push(`### ${d.marca} (sistema de una web real)
${p ? `- Principios: ${p}.\n` : ''}${claves.length ? `- Lo que la define: ${claves.join(' · ')}\n` : ''}${evita.length ? `- Lo que evita: ${evita.join(' · ')}\n` : ''}- No copies a la vez: su acento ${d.acento ?? '—'}, su letra ${d.letras[0] ? `«${d.letras[0]}»` : '—'} y su radio de botón ${d.radio ?? '—'}.${pago.length ? ` Letras de marca o de pago, prohibidas: ${pago.join(', ')}.` : ''}`)
    const cambia = [d.acento && `acento ${d.acento} → ${propio.acento}`, d.letras[0] && `letra «${d.letras[0]}»${pago.includes(d.letras[0]) ? ' (de marca)' : ''} → ${propio.letra}`, d.radio !== null && `radio ${d.radio} → ${propio.radio}`].filter(Boolean).join('; ')
    fuentes.push({ nombre: d.marca, tipo: 'web', toma: p || claves[0] || 'su ritmo', cambia })
  }
  for (const x of ideas) {
    // De una idea «solo inspiración» va solo hacia dónde guía: ni su fuente ni sus imágenes.
    if (x !== molde) parts.push(`### ${x.ref} · ${x.que} (idea, ${inspira(x.uso) ? 'solo inspiración' : 'uso libre'})\n- Hacia dónde guía: ${x.guia}${!inspira(x.uso) && x.fuente ? `\n- Fuente: ${x.fuente}` : ''}`)
    fuentes.push({ nombre: `${x.ref} ${x.que}`, tipo: 'idea', uso: x.uso, toma: x.guia, cambia: inspira(x.uso) ? 'a nuestra manera, sin su código ni sus imágenes' : 'el patrón, con la paleta y la letra del encargo' })
  }
  let text = parts.join('\n\n')
  if (text.length > TOPE) text = `${text.slice(0, TOPE).replace(/\n[^\n]*$/, '')}\n…`
  // El molde va entero (después del tope): es la regla de la lista de trabajos, no una idea más.
  const guiaMolde = molde ? b.guiaMd?.(molde.fuente) : null
  if (molde) text += `\n\n### ${molde.ref} · ${molde.que}: manda en la lista de trabajos (mecanismo, no aspecto)
${guiaMolde ? moldeDeGuia(guiaMolde) : `- ${molde.guia}`}
${opts.imagenes ? '- Cada objeto va como una imagen con "src":"objeto:<el objeto en español, concreto: qué es, material y forma, uno solo>" (Trazo lo genera con la receta del juego y lo iguala con los demás), en la misma caja 2:1 de todos, con la placa del nombre encima. En la versión móvil y en la revisión, el mismo objeto: copia su «objeto:…» tal cual. Nunca una foto de banco ni una captura de la web.' : '- Mientras Trazo no tenga un generador de imágenes, en el sitio de cada objeto va un MARCADOR LISO del mismo tono en todos (un rect sin foto, del color del fondo del juego), con la placa del nombre encima: nunca una foto de banco ni una captura de la web.'} Las capturas, si hacen falta, dentro de cada caso y en un marco propio.`
  return {
    text,
    fuentes,
    calco: webs.map((d) => ({ marca: d.marca, acento: d.acento, letras: d.letras, radio: d.radio })),
    pago: [...new Set([...webs.flatMap((d) => d.letras.filter((l) => !esLibre(l))), ...DE_PAGO])],
    inspiracion: b.brujula.ideas.filter((x) => inspira(x.uso) && x.fuente).map((x) => x.fuente.replace(/^https?:\/\//, '').replace(/\/$/, '')),
    degradados: /degradad/i.test(prefs),
  }
}

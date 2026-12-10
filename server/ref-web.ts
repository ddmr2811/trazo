// Web de referencia (modo «Mejorar web»): un HTML local (dentro de TRAZO_REF_ROOT, comprobado con realpath y solo
// de lectura) o una URL https pública. Un extractor determinista saca su inventario completo, sección por sección
// (textos tal cual, cifras, enlaces, campos, componentes como carrusel, métricas, barras, matriz, pestañas, cita, pasos
// numerados, formulario a dos columnas y pie legal) y sus imágenes propias (embebidas en el HTML o de su carpeta), que
// la IA usa con "src":"ref:<id>". Además, capturas por sección a 1440 y a 390 para que vea cómo es.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path'

/** Carpeta desde la que se pueden leer referencias locales. */
export const REF_ROOT = resolve(process.env.TRAZO_REF_ROOT ?? 'mis-webs')
const CACHE = resolve(process.env.TRAZO_DATA ?? 'data', 'ref-assets')
const SHOTS = resolve(process.env.TRAZO_DATA ?? 'data', 'ref-shots')
const MAX_HTML = 12 * 1024 * 1024
const IMG_EXT: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml' }

export class RefError extends Error {}

/** Ruta local de una referencia: absoluta, que exista y que (resuelta con realpath) quede dentro de REF_ROOT. */
export function safeLocal(p: string, root = REF_ROOT): string {
  if (!isAbsolute(p)) throw new RefError('la referencia tiene que ser una ruta absoluta')
  let real: string, base: string
  try { base = realpathSync(root) } catch { throw new RefError('no existe la carpeta de referencias') }
  try { real = realpathSync(p) } catch { throw new RefError('no existe ese archivo') }
  if (!real.startsWith(base + sep)) throw new RefError(`solo se pueden leer referencias dentro de ${root}`)
  const st = statSync(real)
  if (!st.isFile()) throw new RefError('la referencia no es un archivo')
  if (st.size > MAX_HTML) throw new RefError('la referencia es demasiado grande')
  return real
}

/** Una referencia en el texto del encargo: una ruta dentro de REF_ROOT a un .html o una URL https. */
export function referenceIn(text: string, root = REF_ROOT): string | null {
  const esc = root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const local = text.match(new RegExp(`${esc}/[^\\s"'«»<>]+?\\.(html?|png|jpe?g|webp)\\b`, 'i'))
  if (local) return local[0]
  const url = text.match(/https:\/\/[^\s"'«»<>]+/i)
  return url && !/\.(png|jpe?g|webp|gif)$/i.test(url[0]) ? url[0].replace(/[.,;)]+$/, '') : null
}

// ───────────────────────── HTML ─────────────────────────

export interface El { tag: string; attrs: Record<string, string>; kids: (El | string)[]; parent: El | null }
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const RAW = new Set(['script', 'style', 'textarea', 'title'])
const ENT: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", laquo: '«', raquo: '»', euro: '€', middot: '·', copy: '©', mdash: '—', ndash: '–', hellip: '…', rsaquo: '›', lsaquo: '‹', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', iquest: '¿', iexcl: '¡' }
export const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m))

/** Parser pequeño y tolerante (el HTML de una maqueta): árbol de elementos y textos, sin ejecutar nada. */
export function parseHtml(src: string): El {
  const root: El = { tag: '#root', attrs: {}, kids: [], parent: null }
  let cur = root
  const tok = /<!--[\s\S]*?-->|<![^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g
  let last = 0
  let m: RegExpExecArray | null
  const text = (t: string) => { if (t) cur.kids.push(decode(t)) }
  while ((m = tok.exec(src))) {
    text(src.slice(last, m.index))
    last = tok.lastIndex
    if (m[1]) {
      // Cierre: hasta el abierto que le toca (si no está abierto, se ignora).
      const tag = m[1].toLowerCase()
      for (let e: El | null = cur; e && e !== root; e = e.parent) if (e.tag === tag) { cur = e.parent!; break }
    } else if (m[2]) {
      const tag = m[2].toLowerCase()
      const attrs: Record<string, string> = {}
      for (const a of (m[3] ?? '').matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '')
      const el: El = { tag, attrs, kids: [], parent: cur }
      cur.kids.push(el)
      if (RAW.has(tag)) {
        const end = src.toLowerCase().indexOf(`</${tag}`, last)
        const body = src.slice(last, end < 0 ? src.length : end)
        if (body) el.kids.push(tag === 'textarea' || tag === 'title' ? decode(body) : body)
        last = tok.lastIndex = end < 0 ? src.length : src.indexOf('>', end) + 1
      } else if (!VOID.has(tag) && !m[4]) cur = el
    }
  }
  text(src.slice(last))
  return root
}

const els = (e: El): El[] => e.kids.filter((k): k is El => typeof k !== 'string')
const walk = (e: El, fn: (x: El) => boolean | void) => { for (const k of els(e)) if (fn(k) !== false) walk(k, fn) }
const find = (e: El, ok: (x: El) => boolean): El[] => { const out: El[] = []; walk(e, (x) => { if (ok(x)) out.push(x) }); return out }
const cls = (e: El) => (e.attrs.class ?? '').split(/\s+/).filter(Boolean)
const hidden = (e: El) => 'hidden' in e.attrs || e.attrs['aria-hidden'] === 'true' || e.tag === 'template' || e.tag === 'noscript'
/** Texto visible de un elemento (sin scripts, estilos, svg ni lo oculto), con los espacios juntos. */
export const textOf = (e: El): string => e.kids.map((k) => (typeof k === 'string' ? k : k.tag === 'br' ? ' ' : SKIP.has(k.tag) || hidden(k) ? '' : textOf(k))).join('').replace(/\s+/g, ' ').trim()
const SKIP = new Set(['script', 'style', 'svg', 'template', 'noscript', 'select', 'textarea', 'option'])
const BLOCK = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'blockquote', 'label', 'button', 'a', 'summary', 'figcaption', 'td', 'th', 'dt', 'dd', 'strong', 'b'])

// ───────────────────────── Inventario ─────────────────────────

export interface RefAsset { id: string; mime: string; bytes: number; alt: string; w?: number; h?: number; section: string; mode?: 'light' | 'dark'; file?: string; used: boolean }
export interface RefSection { id: string; landmark: string; title: string; lines: string[]; components: string[] }
export interface Inventory { source: string; title: string; sections: RefSection[]; assets: RefAsset[]; pills: boolean; theme: boolean; texts: string[] }

/** Clases que pinta el CSS con extremos redondos (radio de 99 px o más): las «píldoras» de la referencia. */
function pillClasses(css: string): Set<string> {
  const out = new Set<string>()
  for (const r of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const rad = r[2].match(/border-radius\s*:\s*(\d+)px/)
    if (rad && Number(rad[1]) >= 99) for (const c of r[1].matchAll(/\.([\w-]+)/g)) out.add(c[1])
  }
  return out
}
/** Clases que solo se ven en un tema: [data-theme="dark"] .x { display: none } → x es del claro. */
function modeClasses(css: string): Map<string, 'light' | 'dark'> {
  const out = new Map<string, 'light' | 'dark'>()
  for (const r of css.matchAll(/\[data-theme="?(dark|light)"?\]\s+\.([\w-]+)\s*\{[^}]*display\s*:\s*none/g)) out.set(r[2], r[1] === 'dark' ? 'light' : 'dark')
  return out
}

/** Guarda una imagen propia de la referencia en la caché de Trazo y devuelve su id (estable: su hash). */
function store(buf: Buffer, mime: string): string {
  const id = createHash('sha256').update(buf).digest('hex').slice(0, 16)
  mkdirSync(CACHE, { recursive: true })
  const ext = Object.entries(IMG_EXT).find(([, m]) => m === mime)?.[0] ?? '.bin'
  const f = join(CACHE, id + ext)
  if (!existsSync(f)) writeFileSync(f, buf)
  return id
}
/** Una imagen guardada por su id (para la ruta /api/ref-asset y para pasarla a data: URL). */
export function assetFile(id: string): { file: string; mime: string } | null {
  if (!/^[0-9a-f]{16}$/.test(id) || !existsSync(CACHE)) return null
  const f = readdirSync(CACHE).find((x) => x.startsWith(id + '.'))
  return f ? { file: join(CACHE, f), mime: IMG_EXT[extname(f)] ?? 'application/octet-stream' } : null
}
export function assetDataUrl(id: string): string | null {
  const a = assetFile(id)
  return a ? `data:${a.mime};base64,${readFileSync(a.file).toString('base64')}` : null
}

/** El inventario de una web: secciones con sus textos y componentes, e imágenes propias. `dir`: carpeta del HTML local. */
export function inventory(html: string, source: string, dir: string | null): Inventory {
  const doc = parseHtml(html)
  const css = find(doc, (e) => e.tag === 'style').map((e) => e.kids.join('')).join('\n')
  const pills = pillClasses(css)
  const modes = modeClasses(css)
  const assets: RefAsset[] = []
  const texts = new Set<string>()
  // Secciones: cabecera, cada <section> (sin las de dentro de otra) y pie, en orden.
  const landmarks = find(doc, (e) => !hidden(e) && (e.tag === 'section' || e.tag === 'header' || e.tag === 'footer') && !ancestors(e).some((a) => a.tag === 'section' || a.tag === 'header' || a.tag === 'footer'))
  const sections = landmarks.map((sec, si) => {
    const id = sec.attrs.id || `${sec.tag}-${si + 1}`
    const lines: string[] = []
    const seen = new Set<El>()
    const labels = new Map(find(sec, (e) => e.tag === 'label' && !!e.attrs.for).map((l) => [l.attrs.for, textOf(l)]))
    let pillUsed = false
    const visit = (e: El) => {
      // Lo oculto no cuenta, salvo las imágenes decorativas (aria-hidden): también son del dueño.
      if (hidden(e) && e.tag !== 'img') { if (e.attrs['aria-hidden'] === 'true' && !('hidden' in e.attrs)) for (const img of find(e, (x) => x.tag === 'img')) lines.push(`imagen: ${imgAsset(img, id)}`); return false }
      if (SKIP.has(e.tag) && e.tag !== 'select' && e.tag !== 'textarea') return false
      const hint = cls(e)[0] ? `[${cls(e)[0]}] ` : ''
      if (cls(e).some((c) => pills.has(c))) pillUsed = true
      if (e.tag === 'img') { lines.push(`imagen: ${imgAsset(e, id)}`); return false }
      if (e.tag === 'input' || e.tag === 'select' || e.tag === 'textarea') {
        const type = e.tag === 'input' ? e.attrs.type ?? 'text' : e.tag
        if (type === 'hidden') return false
        const wrap = ancestors(e).find((a) => a.tag === 'label')
        const label = labels.get(e.attrs.id ?? '') ?? e.attrs['aria-label'] ?? (wrap ? textOf(wrap) : '')
        const opts = e.tag === 'select' ? ` opciones: ${find(e, (o) => o.tag === 'option').map((o) => textOf(o) || o.attrs.value).filter(Boolean).join(' | ')}` : ''
        lines.push(`campo ${type}${'required' in e.attrs ? ' obligatorio' : ''}: «${label}»${e.attrs.placeholder ? ` (ejemplo «${e.attrs.placeholder}»)` : ''}${opts}`)
        return false
      }
      // Un trozo de texto: el bloque más cercano que tenga texto propio (un <span> dentro de un <p> va con el <p>).
      const own = e.kids.some((k) => typeof k === 'string' && k.trim())
      if (own && !seen.has(e)) {
        const block = [e, ...ancestors(e)].find((a) => BLOCK.has(a.tag) && !ancestors(sec).includes(a) && a !== sec) ?? e
        if (!seen.has(block)) {
          seen.add(block)
          walk(block, (x) => { seen.add(x) })
          const t = textOf(block)
          if (t) {
            texts.add(t)
            const bh = cls(block)[0] ? `[${cls(block)[0]}] ` : hint
            const href = block.tag === 'a' ? block.attrs.href : undefined
            const kind = /^h[1-6]$/.test(block.tag) ? `título ${block.tag}` : block.tag === 'a' ? `enlace${href ? ` → ${href}` : ''}` : block.tag === 'button' ? 'botón' : block.tag === 'blockquote' ? 'cita' : block.tag === 'li' ? 'elemento' : block.tag === 'label' ? 'etiqueta' : 'texto'
            // Los enlaces de dentro de un párrafo, con su destino.
            const inner = block.tag === 'a' ? [] : find(block, (x) => x.tag === 'a' && !!x.attrs.href).map((a) => `«${textOf(a)}» → ${a.attrs.href}`)
            lines.push(`${kind}: ${bh}${t}${inner.length ? ` (enlaces: ${inner.join(', ')})` : ''}`)
          }
        }
      }
      // Botones sin texto (flechas de un carrusel, tramos de una barra): su nombre accesible.
      if (e.tag === 'button' && !textOf(e) && e.attrs['aria-label']) lines.push(`botón sin texto: «${e.attrs['aria-label']}»`)
      // Barras: un ancho o un flex en porcentaje.
      const bar = (e.attrs.style ?? '').match(/(?:width\s*:\s*([\d.]+)%|flex\s*:\s*([\d.]+))/)
      if (bar) lines.push(`barra: ${bar[1] ? `${bar[1]} %` : `peso ${bar[2]}`}${e.attrs['aria-label'] ? ` («${e.attrs['aria-label']}»)` : ''}`)
      return true
    }
    walk(sec, visit)
    return { id, landmark: sec.tag, title: textOf(find(sec, (e) => /^h[1-3]$/.test(e.tag))[0] ?? sec) .slice(0, 120), lines, components: components(sec, pillUsed) }
  })
  // Imágenes de la carpeta assets/ que la página no usa (pueden ser las buenas): también son del dueño.
  if (dir) {
    const ad = join(dir, 'assets')
    if (existsSync(ad)) for (const f of readdirSync(ad)) {
      const mime = IMG_EXT[extname(f).toLowerCase()]
      if (!mime) continue
      const real = safeLocal(join(ad, f))
      const buf = readFileSync(real)
      const id = store(buf, mime)
      if (!assets.some((a) => a.id === id)) assets.push({ id, mime, bytes: buf.length, alt: basename(f), section: '—', file: `assets/${f}`, used: false })
    }
  }
  return { source, title: textOf(find(doc, (e) => e.tag === 'title')[0] ?? doc).slice(0, 120), sections, assets, pills: pills.size > 0 && sections.some((s) => s.components.some((c) => c.startsWith('píldoras'))), theme: find(doc, (e) => 'data-theme-toggle' in e.attrs).length > 0, texts: [...texts] }

  function imgAsset(e: El, section: string): string {
    const src = e.attrs.src ?? ''
    let buf: Buffer | null = null, mime = '', file: string | undefined
    const data = src.match(/^data:(image\/[\w+.-]+);base64,(.+)$/)
    if (data) { buf = Buffer.from(data[2], 'base64'); mime = data[1] }
    else if (dir && src && !/^[a-z]+:/i.test(src)) {
      try { const real = safeLocal(resolve(dir, src)); buf = readFileSync(real); mime = IMG_EXT[extname(real).toLowerCase()] ?? ''; file = src } catch { buf = null }
    }
    const alt = e.attrs.alt ?? ''
    const mode = cls(e).map((c) => modes.get(c)).find(Boolean)
    if (!buf || !mime) return `«${alt}» (${src.startsWith('https://') ? src : 'no disponible'})`
    const id = store(buf, mime)
    const w = Number(e.attrs.width) || undefined, h = Number(e.attrs.height) || undefined
    if (!assets.some((a) => a.id === id)) assets.push({ id, mime, bytes: buf.length, alt, w, h, section, mode, file, used: true })
    return `ref:${id}${w && h ? ` ${w}×${h}` : ''}${mode ? ` (solo en ${mode === 'dark' ? 'oscuro' : 'claro'})` : ''}${alt ? ` «${alt}»` : ' (decorativa)'}`
  }
}

function ancestors(e: El): El[] { const out: El[] = []; for (let p = e.parent; p; p = p.parent) out.push(p); return out }

/** Componentes reconocibles de una sección (por su estructura, no por cómo se llaman en esta web). */
function components(sec: El, pillUsed: boolean): string[] {
  const out: string[] = []
  const all = find(sec, (e) => !hidden(e) || e.tag === 'img')
  const ids = (e: El) => `${e.attrs.class ?? ''} ${e.attrs.id ?? ''} ${e.attrs['aria-label'] ?? ''}`
  const articles = all.filter((e) => e.tag === 'article')
  const navBtns = all.filter((e) => e.tag === 'button' && /anterior|siguiente|prev|next/i.test(e.attrs['aria-label'] ?? ''))
  if (all.some((e) => (/carousel|slider|swiper/i.test(ids(e)) && els(e).length >= 3) || (/track/i.test(ids(e)) && els(e).filter((k) => k.tag === 'article' || k.tag === 'li').length >= 3)) || navBtns.length >= 2) out.push(`carrusel de ${Math.max(articles.length, 2)} tarjetas${navBtns.length ? ' con botones anterior y siguiente' : ''}`)
  else if (articles.length >= 2) out.push(`${articles.length} tarjetas`)
  // Matriz: columnas hermanas con el mismo número de filas iguales (3 o más).
  const groups = all.filter((e) => els(e).length >= 2 && els(e).every((k) => k.tag === els(e)[0].tag && cls(k)[0] === cls(els(e)[0])[0]))
  const matrix = groups.find((g) => { const rows = els(g).map((col) => find(col, (x) => cls(x).some((c) => /(^|-)(item|row|feature)$/.test(c))).length); return rows[0] >= 3 && rows.every((r) => r === rows[0]) })
  if (matrix) out.push(`matriz comparativa: ${els(matrix).length} columnas × ${find(els(matrix)[0], (x) => cls(x).some((c) => /(^|-)(item|row|feature)$/.test(c))).length} filas`)
  const big = all.filter((e) => /^[+\-]?[\d.,]+\s?(%|M|k|K|€|M\$)?$/.test(textOf(e)) && e.kids.some((k) => typeof k === 'string'))
  if (big.length) out.push(`cifras grandes: ${[...new Set(big.map(textOf))].join(', ')}`)
  if (all.some((e) => /(width\s*:\s*[\d.]+%|flex\s*:\s*[\d.]+)/.test(e.attrs.style ?? ''))) out.push('barras de reparto')
  const tabGroups = all.filter((e) => e.attrs.role === 'tablist' || (e.attrs.role === 'group' && els(e).filter((b) => b.tag === 'button' && ('aria-pressed' in b.attrs || 'aria-selected' in b.attrs)).length >= 2))
  for (const g of tabGroups) out.push(`pestañas: ${els(g).map(textOf).join(' | ')} (activa: ${textOf(els(g).find((b) => b.attrs['aria-pressed'] === 'true' || b.attrs['aria-selected'] === 'true') ?? els(g)[0])})`)
  if (all.some((e) => e.tag === 'blockquote')) out.push('cita')
  const steps = all.filter((e) => /^0?\d{1,2}$/.test(textOf(e)) && e.kids.some((k) => typeof k === 'string'))
  if (steps.length >= 2) out.push(`pasos numerados: ${steps.map(textOf).join(', ')}`)
  for (const f of all.filter((e) => e.tag === 'form')) {
    const fields = find(f, (x) => (x.tag === 'input' || x.tag === 'select' || x.tag === 'textarea') && !hidden(x) && !ancestors(x).some(hidden) && x.attrs.type !== 'hidden')
    const pair = find(f, (x) => els(x).length === 2 && els(x).every((k) => find(k, (y) => y.tag === 'input' || y.tag === 'select').length === 1)).length
    out.push(`formulario de ${fields.length} campos${pair ? `, en 2 columnas (${pair} filas de dos)` : ''}`)
  }
  if (all.some((e) => 'data-theme-toggle' in e.attrs)) out.push('botón de tema claro/oscuro')
  if (pillUsed) out.push('píldoras (botones o etiquetas con los extremos redondos)')
  if (sec.tag === 'footer' && find(sec, (e) => e.tag === 'p').length >= 2) out.push('notas y avisos legales')
  if (all.some((e) => e.tag === 'img') && sec.tag === 'section' && !sec.parent?.kids.slice(0, sec.parent.kids.indexOf(sec)).some((k) => typeof k !== 'string' && k.tag === 'section')) out.push('portada con imagen')
  return out
}

// ───────────────────────── Carga, capturas y texto para la IA ─────────────────────────

const invCache = new Map<string, Inventory>()
/** Lee la referencia (local o URL) y saca su inventario. `fetchHtml` trae el HTML de una URL (con las comprobaciones de red). */
export async function loadReference(ref: string, fetchHtml: (u: string) => Promise<string>): Promise<Inventory> {
  if (/^https:\/\//i.test(ref)) {
    if (invCache.has(ref)) return invCache.get(ref)!
    const inv = inventory(await fetchHtml(ref), ref, null)
    invCache.set(ref, inv)
    return inv
  }
  const real = safeLocal(ref)
  if (!/\.html?$/i.test(real)) {
    // Una maqueta en imagen: no hay textos que leer; va como captura.
    const buf = readFileSync(real)
    const id = store(buf, IMG_EXT[extname(real).toLowerCase()] ?? 'image/png')
    return { source: real, title: basename(real), sections: [], assets: [{ id, mime: IMG_EXT[extname(real).toLowerCase()] ?? 'image/png', bytes: buf.length, alt: 'maqueta', section: '—', used: false }], pills: false, theme: false, texts: [] }
  }
  const key = `${real}:${statSync(real).mtimeMs}`
  if (invCache.has(key)) return invCache.get(key)!
  const inv = inventory(readFileSync(real, 'utf8'), real, dirname(real))
  invCache.set(key, inv)
  return inv
}

/** Capturas de la referencia por sección (a 1440, o a 390 de móvil), en JPEG reducido. Caché por archivo y ancho. */
export async function referenceShots(inv: Inventory, width: 1440 | 390, safe: (u: string) => Promise<unknown>): Promise<{ label: string; url: string }[]> {
  const local = !/^https:\/\//i.test(inv.source)
  if (!local && !/\.html?$|^https/i.test(inv.source)) return []
  if (local && !/\.html?$/i.test(inv.source)) return inv.assets.slice(0, 1).map((a) => ({ label: 'Maqueta', url: assetDataUrl(a.id)! }))
  const key = createHash('sha256').update(`${inv.source}:${local ? statSync(inv.source).mtimeMs : ''}:${width}`).digest('hex').slice(0, 16)
  mkdirSync(SHOTS, { recursive: true })
  const index = join(SHOTS, `${key}.json`)
  if (existsSync(index)) return JSON.parse(readFileSync(index, 'utf8'))
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 1 : 0.6, isMobile: width === 390, hasTouch: width === 390, reducedMotion: 'reduce' })
    // Solo lo de la propia referencia y direcciones públicas (nada de la red interna).
    const dir = local ? realpathSync(dirname(inv.source)) : ''
    await page.route('**/*', async (route) => {
      const u = route.request().url()
      if (u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
      if (u.startsWith('file://')) return decodeURIComponent(u.slice(7)).startsWith(dir + sep) || decodeURIComponent(u.slice(7)) === inv.source ? route.continue() : route.abort()
      try { await safe(u); await route.continue() } catch { await route.abort() }
    })
    await page.goto(local ? `file://${inv.source}` : inv.source, { waitUntil: 'load', timeout: 20000 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(500)
    const n = await page.evaluate(() => [...document.querySelectorAll('header, section, footer')].filter((e) => !e.parentElement?.closest('header, section, footer') && !e.closest('[hidden]')).length)
    const out: { label: string; url: string }[] = []
    for (let i = 0; i < Math.min(n, 12); i++) {
      const handle = await page.evaluateHandle((k) => [...document.querySelectorAll('header, section, footer')].filter((e) => !e.parentElement?.closest('header, section, footer') && !e.closest('[hidden]'))[k], i)
      const box = await handle.asElement()?.boundingBox()
      if (!box || box.height < 20) continue
      const shot = await handle.asElement()!.screenshot({ type: 'jpeg', quality: 62, timeout: 10000 }).catch(() => null)
      if (!shot) continue
      out.push({ label: inv.sections[i]?.id ?? `tramo ${i + 1}`, url: `data:image/jpeg;base64,${shot.toString('base64')}` })
    }
    writeFileSync(index, JSON.stringify(out))
    return out
  } finally {
    await browser.close()
  }
}

/** El inventario como texto para la IA (sección por sección, textos tal cual). */
export function referenceBrief(inv: Inventory): string {
  const secs = inv.sections.map((s, i) => `### ${i + 1}. ${s.landmark === 'section' ? 'Sección' : s.landmark === 'header' ? 'Cabecera' : 'Pie'} «${s.id}»${s.title ? ` — ${s.title}` : ''}\nComponentes: ${s.components.join('; ') || 'texto'}\n${s.lines.map((l) => `- ${l}`).join('\n')}`).join('\n\n')
  const assets = inv.assets.map((a) => `- ref:${a.id} · ${a.mime}${a.w && a.h ? ` · ${a.w}×${a.h}` : ''} · ${a.used ? `en «${a.section}»` : `en la carpeta (${a.file})`}${a.mode ? ` · solo en ${a.mode === 'dark' ? 'oscuro' : 'claro'}` : ''}${a.alt ? ` · «${a.alt}»` : ''}`).join('\n')
  return `## Web de referencia: ${inv.title || inv.source}
Inventario completo, en orden, sacado del HTML (los textos van tal cual; entre corchetes, la clase que tenían, como pista del papel de cada pieza):

${secs}

### Imágenes propias del dueño (úsalas con "src":"ref:<id>" y "rawImage":true; no son fotos de banco)
${assets || '- (ninguna)'}`
}

/** Lo que la referencia ya tiene y por tanto no es «de IA»: sus textos y cifras, y si usa píldoras. */
export function referenceAllow(inv: Inventory) {
  const norm = (s: string) => s.replace(/[«»"“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase()
  const texts = new Set(inv.texts.map(norm))
  const words = new Set(inv.texts.flatMap((t) => t.split(/(?<=[.!?])\s+/)).map(norm))
  const numbers = new Set(inv.texts.join(' ').match(/\d+([.,]\d+)?/g)?.map((n) => n.replace(/\./g, '').replace(',', '.')) ?? [])
  return { has: (t: string) => { const n = norm(t); return texts.has(n) || words.has(n) || [...texts].some((x) => x.includes(n) && n.length >= 2) }, numbers, pills: inv.pills }
}
export type RefAllow = ReturnType<typeof referenceAllow>

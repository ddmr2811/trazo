// Carpetas de Dani como referencias y recursos (tipo Shape FS): el encargo las nombra («fondos de cielos-atmosfera,
// marca del kit dm») o se eligen en el selector, y Trazo las abre antes de diseñar: hoja de contacto numerada (cacheada
// en data/carpetas-cache) y su LEEME. Dos papeles: «referencia» (se recrea su ambiente, nunca se incrusta el archivo)
// y «materia_prima» (el archivo real tal cual). Cerrado por defecto: solo es materia prima lo que el manifiesto
// (carpetas.json) o un LICENCIA.json marcan con licencia libre o propia. Solo lectura y solo dentro de las raíces,
// comprobado con realpath (ni «..» ni enlaces que salgan).
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, sep } from 'node:path'
import { promisify } from 'node:util'
import { Hono } from 'hono'

export type Papel = 'referencia' | 'materia_prima'
interface Entrada { id: string; nombre: string; ruta: string; alias: string[]; licencia: string; materia_prima: string[]; contacto?: string[]; nota?: string }
export interface Manifiesto { raices: string[]; carpetas: Entrada[] }
interface Carpeta extends Entrada { real: string; raiz: string }
export interface Abierta { id: string; nombre: string; papel: Papel; licencia: string; aviso: string; lista: string[]; hoja: string | null; leeme: string; materia: string[] }

const IMG: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }
const TYPES: Record<string, string> = { ...IMG, '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' }
/** Licencias con las que un archivo puede ir tal cual en el diseño. Cualquier otra cosa (o ninguna) es solo referencia. */
const FREE = /^(propio|cc0|mit|ofl|dominio p[uú]blico|public domain)\b/i
const MAX_HOJA = 36

const run = promisify(execFile)

/** La ruta real, solo si queda dentro de base (resuelve enlaces: uno que salga de la raíz no vale). */
function realIn(path: string, base: string): string | null {
  try {
    const r = realpathSync(path)
    return r === base || r.startsWith(base + sep) ? r : null
  } catch { return null }
}

/** Texto sin tildes, comillas ni guiones, para buscar nombres de carpeta en el encargo. */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[«»"'“”‘’_\-/]+/g, ' ').replace(/\s+/g, ' ').trim()
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const html = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)

/** Los apartados de un LEEME que hablan de una subcarpeta (por su nombre). */
function seccion(md: string, name: string): string {
  const secs = md.split(/\n(?=#{1,3} )/)
  const whole = secs.filter((sec) => sec.split('\n')[0].includes(name))
  return (whole.length ? whole : md.split('\n').filter((l) => l.includes(`${name}/`))).join('\n\n')
}

export function carpetas(m: Manifiesto, cacheDir: string) {
  const raices = m.raices.flatMap((r) => { try { return [realpathSync(r)] } catch { return [] } })
  const lista: Carpeta[] = m.carpetas.flatMap((c) => {
    let real: string
    try { real = realpathSync(c.ruta) } catch { return [] }
    const raiz = raices.find((r) => real === r || real.startsWith(r + sep))
    return raiz && statSync(real).isDirectory() ? [{ ...c, real, raiz }] : []
  })
  const byId = (id: string) => lista.find((c) => c.id === id)

  /** Archivos de imagen y letra de la carpeta (rutas relativas con «/»), sin ocultos ni los que empiezan por «_». */
  function archivos(c: Carpeta): string[] {
    const out: string[] = []
    const walk = (dir: string, depth: number) => {
      let names: string[]
      try { names = readdirSync(dir).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })) } catch { return }
      for (const name of names) {
        if (out.length >= 400 || name.startsWith('.') || name.startsWith('_')) continue
        const p = join(dir, name)
        const real = realIn(p, c.real)
        if (!real) continue
        const st = lstatSync(real)
        if (st.isDirectory() && depth < 3) walk(p, depth + 1)
        else if (st.isFile() && TYPES[extname(name).toLowerCase()]) out.push(relative(c.real, p).split(sep).join('/'))
      }
    }
    walk(c.real, 0)
    return out
  }

  /** Ruta real de un archivo de la carpeta, o null si sale de ella, no existe o no es de un tipo que se sirva. */
  function ruta(c: Carpeta, rel: string): string | null {
    if (!rel || rel.includes('\0') || rel.split('/').some((s) => !s || s === '..' || s.startsWith('.'))) return null
    if (!TYPES[extname(rel).toLowerCase()]) return null
    const real = realIn(join(c.real, rel), c.real)
    return real && statSync(real).isFile() ? real : null
  }

  /** ¿Puede ir tal cual? Manda el LICENCIA.json más cercano (por archivo y luego por carpeta) sobre el manifiesto. */
  function permiso(c: Carpeta, rel: string): { materia: boolean; licencia: string } {
    let licencia = c.licencia
    let materia = c.materia_prima.some((p) => rel === p || (p.endsWith('/') && rel.startsWith(p)))
    for (let dir = dirname(rel); ; dir = dirname(dir)) {
      const f = realIn(join(c.real, dir === '.' ? '' : dir, 'LICENCIA.json'), c.real)
      if (f) {
        let j: { licencia?: unknown; materia_prima?: unknown; archivos?: Record<string, { licencia?: unknown; materia_prima?: unknown }> } = {}
        try { j = JSON.parse(readFileSync(f, 'utf8')) } catch { return { materia: false, licencia: 'LICENCIA.json ilegible' } }
        const own = j.archivos?.[dir === '.' ? rel : rel.slice(dir.length + 1)]
        const pick = own && typeof own.materia_prima === 'boolean' ? own : typeof j.materia_prima === 'boolean' ? j : null
        if (pick) {
          materia = pick.materia_prima === true
          licencia = typeof pick.licencia === 'string' ? pick.licencia : typeof j.licencia === 'string' ? j.licencia : 'sin licencia'
          break
        }
      }
      if (dir === '.' || dir === '/' || dir === '') break
    }
    return { materia: materia && FREE.test(licencia.trim()), licencia }
  }

  const materiaDe = (c: Carpeta) => archivos(c).filter((rel) => permiso(c, rel).materia)

  /** El LEEME de la carpeta; si no tiene, su sección del LEEME de la carpeta de arriba o sus líneas del INDICE (sin salir de la raíz). */
  function leeme(c: Carpeta): string {
    const own = ['LEEME.md', 'README.md'].map((f) => realIn(join(c.real, f), c.real)).find(Boolean)
    let text = own ? readFileSync(own, 'utf8') : ''
    const up = dirname(c.real)
    if (!text && (up === c.raiz || up.startsWith(c.raiz + sep))) {
      const name = basename(c.real)
      const parent = realIn(join(up, 'LEEME.md'), c.raiz)
      if (parent) text = seccion(readFileSync(parent, 'utf8'), name)
      const indice = !text && realIn(join(up, 'INDICE.md'), c.raiz)
      if (indice) text = readFileSync(indice, 'utf8').split('\n').filter((l) => l.includes(name)).join('\n')
    }
    return [c.nota, text.trim()].filter(Boolean).join('\n\n').slice(0, 3000)
  }

  const enCurso = new Map<string, Promise<string | null>>()
  // Una hoja a la vez: abrir un navegador pesa y el selector pide todas las miniaturas juntas.
  let cola: Promise<unknown> = Promise.resolve()
  /** Hoja de contacto JPEG (miniaturas numeradas con su nombre), cacheada por contenido de la carpeta. */
  function hoja(c: Carpeta): { lista: string[]; file: Promise<string | null> } {
    const lista = archivos(c).filter((rel) => IMG[extname(rel).toLowerCase()] && (!c.contacto || c.contacto.some((p) => rel.startsWith(p)))).slice(0, MAX_HOJA)
    if (!lista.length) return { lista, file: Promise.resolve(null) }
    const key = createHash('sha1').update(c.id + c.nombre + c.licencia + lista.map((rel) => { const s = statSync(join(c.real, rel)); return `${rel}:${s.size}:${s.mtimeMs}` }).join('|')).digest('hex').slice(0, 12)
    const out = join(cacheDir, `${c.id}-${key}.jpg`)
    if (existsSync(out)) return { lista, file: Promise.resolve(out) }
    if (!enCurso.has(out)) {
      const job = cola.catch(() => {}).then(() => (existsSync(out) ? out : montar(c, lista, out)))
      cola = job
      enCurso.set(out, job.catch((e) => { console.warn(`carpetas: hoja de ${c.id}: ${(e as Error).message}`); return null }).finally(() => enCurso.delete(out)))
    }
    return { lista, file: enCurso.get(out)! }
  }

  async function montar(c: Carpeta, lista: string[], out: string): Promise<string> {
    // La que no se pueda leer (permisos, archivo roto) se queda fuera de la hoja; las demás siguen.
    const thumbs = await Promise.all(lista.map(async (rel) => {
      const src = join(c.real, rel)
      try { await access(src, constants.R_OK) } catch { return null }
      if (rel.toLowerCase().endsWith('.svg')) return `data:image/svg+xml;base64,${(await readFile(src)).toString('base64')}`
      const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', src, '-vf', 'scale=480:360:force_original_aspect_ratio=decrease', '-frames:v', '1', '-q:v', '4', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { encoding: 'buffer', maxBuffer: 8 << 20, timeout: 30_000 })
      return `data:image/jpeg;base64,${(stdout as Buffer).toString('base64')}`
    }).map((x) => x.catch(() => null)))
    const cells = lista.map((rel, i) => !thumbs[i] ? '' : `<figure><div class="img"><img src="${thumbs[i]}"></div><figcaption><b>${i + 1}</b> ${html(rel)}</figcaption></figure>`).join('')
    const page = `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;padding:28px;background:#111215;color:#e8e9ec;font:15px/1.3 ui-monospace,monospace;width:1384px}
      h1{font:600 22px/1.2 system-ui,sans-serif;margin:0 0 18px}h1 small{color:#9a9ea8;font-weight:400;font-size:15px;margin-left:10px}
      main{display:grid;grid-template-columns:repeat(${lista.length > 16 ? 6 : 4},1fr);gap:16px}figure{margin:0}
      .img{height:${lista.length > 16 ? 170 : 250}px;display:flex;align-items:center;justify-content:center;background:repeating-conic-gradient(#2a2c32 0 25%,#3a3c43 0 50%) 0 0/20px 20px}
      img{max-width:100%;max-height:100%}figcaption{margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      b{display:inline-block;min-width:26px;padding:1px 6px;margin-right:6px;background:#e8e9ec;color:#111215;text-align:center}
    </style><h1>${html(c.nombre)} <small>${html(c.id)} · ${lista.length} archivos · ${html(c.licencia)}</small></h1><main>${cells}</main>`
    const { chromium } = await import('playwright')
    const browser = await chromium.launch()
    try {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      await p.setContent(page, { waitUntil: 'load' })
      const jpg = await p.screenshot({ type: 'jpeg', quality: 82, fullPage: true })
      mkdirSync(cacheDir, { recursive: true })
      writeFileSync(out, jpg)
      return out
    } finally { await browser.close() }
  }

  /** Carpetas que nombra el encargo, en el orden en que salen, con el papel que les toca por su licencia. */
  function detectar(prompt: string): { id: string; papel: Papel; comoFondo: boolean }[] {
    const t = ` ${norm(prompt)} `
    const found: { id: string; at: number; comoFondo: boolean }[] = []
    for (const c of lista) {
      const names = [...c.alias, ...(c.id.includes('-') ? [c.id] : [])].map(norm).filter(Boolean)
      let at = -1
      for (const n of names) {
        const mm = new RegExp(`(?<![a-z0-9])${esc(n)}(?![a-z0-9])`).exec(t)
        if (mm && (at < 0 || mm.index < at)) at = mm.index
      }
      if (at >= 0) found.push({ id: c.id, at, comoFondo: /(fondos?|fotos?|imagen(es)?|texturas?) (de|con) (la carpeta )?$/.test(t.slice(Math.max(0, at - 40), at).trimEnd() + ' ') })
    }
    return found.sort((a, b) => a.at - b.at).map(({ id, comoFondo }) => ({ id, comoFondo, papel: materiaDe(byId(id)!).length ? 'materia_prima' : 'referencia' }))
  }

  /** Abre las carpetas pedidas: papel efectivo (materia prima solo con licencia), hoja de contacto, LEEME y aviso para el turno. */
  async function abrir(pedidas: { id: string; papel: Papel; comoFondo?: boolean }[]): Promise<Abierta[]> {
    const seen = new Set<string>()
    const out: Abierta[] = []
    for (const p of pedidas) {
      const c = byId(p.id)
      if (!c || seen.has(c.id)) continue
      seen.add(c.id)
      const materia = materiaDe(c)
      const papel: Papel = p.papel === 'materia_prima' && materia.length ? 'materia_prima' : 'referencia'
      const aviso = papel === 'materia_prima'
        ? `Materia prima (${c.licencia}): uso sus archivos tal cual.`
        : !materia.length
          ? `Solo referencia (${c.licencia}): ${p.comoFondo || p.papel === 'materia_prima' ? 'pides usar sus imágenes, pero sin licencia libre no se incrustan; ' : ''}recreo su ambiente con color, degradado y grano propios.`
          : 'Referencia: tomo su estilo sin usar sus archivos.'
      const h = hoja(c)
      out.push({ id: c.id, nombre: c.nombre, papel, licencia: c.licencia, aviso, lista: h.lista, hoja: await h.file, leeme: leeme(c), materia: papel === 'materia_prima' ? materia : [] })
    }
    return out
  }

  /** «carpeta:<id>/<ruta>» de una imagen: el archivo como data URL, solo si es materia prima. */
  async function resolverSrc(src: string): Promise<{ ok: true; src: string } | { ok: false; error: string }> {
    const m = /^carpeta:([a-z0-9-]+)\/(.+)$/.exec(src)
    const c = m && byId(m[1])
    if (!m || !c) return { ok: false, error: `«${src.slice(0, 80)}» no es una carpeta conocida` }
    const file = ruta(c, m[2])
    if (!file || !IMG[extname(file).toLowerCase()]) return { ok: false, error: `«${m[2]}» no está en ${c.id}` }
    if (!permiso(c, m[2]).materia) return { ok: false, error: `«${c.id}/${m[2]}» es solo referencia (${c.licencia}): no se incrusta` }
    const buf = await readFile(file)
    if (buf.byteLength > 2_900_000) return { ok: false, error: `«${m[2]}» pesa demasiado para incrustarlo` }
    return { ok: true, src: `data:${IMG[extname(file).toLowerCase()]};base64,${buf.toString('base64')}` }
  }

  const api = new Hono()
  api.get('/', (c) => c.json(lista.map((x) => ({ id: x.id, nombre: x.nombre, licencia: x.licencia, materia: materiaDe(x).length > 0, archivos: archivos(x).length, hoja: archivos(x).some((rel) => IMG[extname(rel).toLowerCase()]) ? `/api/carpetas/${x.id}/contacto.jpg` : null }))))
  api.get('/:id/contacto.jpg', async (c) => {
    const x = byId(c.req.param('id'))
    const file = x && (await hoja(x).file)
    if (!file) return c.json({ error: 'Esa carpeta no existe o no tiene imágenes' }, 404)
    return c.body(new Uint8Array(await readFile(file)), 200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=300' })
  })
  api.get('/:id/archivo/*', async (c) => {
    const x = byId(c.req.param('id'))
    if (!x) return c.json({ error: 'Esa carpeta no existe' }, 404)
    let rel: string
    try { rel = c.req.path.split('/archivo/').slice(1).join('/archivo/').split('/').map(decodeURIComponent).join('/') } catch { return c.json({ error: 'Ruta no válida' }, 400) }
    const file = ruta(x, rel)
    if (!file) return c.json({ error: 'Ese archivo no está en la carpeta' }, 404)
    if (!permiso(x, rel).materia) return c.json({ error: `Solo referencia (${x.licencia}): este archivo no se puede usar tal cual` }, 403)
    return c.body(new Uint8Array(await readFile(file)), 200, {
      'content-type': TYPES[extname(file).toLowerCase()],
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=300',
      // Un SVG servido desde este origen no puede ejecutar nada.
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    })
  })

  return { lista, detectar, abrir, resolverSrc, api }
}

/** Partes del mensaje para la IA: las reglas de los dos papeles y, por carpeta, su hoja de contacto, su LEEME y sus archivos. */
export async function carpetaParts(abiertas: Abierta[]): Promise<({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[]> {
  if (!abiertas.length) return []
  const parts: Awaited<ReturnType<typeof carpetaParts>> = [{
    type: 'text',
    text: `Carpetas de Dani para este encargo (las has abierto antes de diseñar). Cada una trae su hoja de contacto numerada, sus notas y su papel, que manda:
- «referencia»: toma su ambiente, paleta (saca los hex de la hoja), grano, luz y composición, y recréalos con lo de Trazo: color base, fills con degradados suaves de varias paradas (linear y radial con su centro) y una capa "grain" encima, y formas propias (siluetas planas casi negras, una luna, un horizonte). Nunca pongas sus archivos como imagen ni copies sus textos o logos. Nada de copiar una imagen concreta: un fondo nuevo con su atmósfera. Si te piden sus imágenes «de fondo», es esto mismo: el fondo recreado. Aquí los degradados y el grano sí valen (es la excepción a la regla de no usarlos), en el fondo a lo ancho de cada pieza o tramo y nunca en botones ni textos. Una marca {"path":"dm"} encima de ese fondo lleva de "stroke" el color del degradado justo detrás del aviso.
- Elige de la hoja 2 o 3 imágenes por su número y di en una nota cuáles tomas y qué (por ejemplo «cielos 3 y 6: púrpura #4B1E5A a coral #E9876B, grano fino»).
- «materia_prima»: usa sus archivos reales tal cual con un nodo type "image" y {"src":"carpeta:<id>/<ruta>"} con el ancho y el alto de su proporción (solo los de su lista; Trazo los incrusta). Del kit «dm»: la marca grande sigue con {"path":"dm"} (el mismo dibujo del kit), y en cada pieza va además al menos un archivo real de la lista, como el símbolo dm-aviso.svg o dm-punto.svg (cuadrados) de avatar o sello. Las letras del kit ya están en Trazo como fontFamily «Hanken Grotesk» y «Doto Trazo».
- El texto sobre cualquier fondo recreado, con contraste de 4,5:1 o más.`,
  }]
  for (const [i, a] of abiertas.entries()) {
    const lines = [`Carpeta ${i + 1}: «${a.id}» (${a.nombre}). Papel: ${a.papel}. Licencia: ${a.licencia}.`]
    if (a.lista.length) lines.push(`Hoja de contacto: ${a.lista.map((rel, k) => `${k + 1} ${rel}`).join(' · ')}`)
    if (a.leeme) lines.push(`Notas de la carpeta:\n${a.leeme}`)
    if (a.materia.length) {
      const img = a.materia.filter((rel) => IMG[extname(rel).toLowerCase()])
      // Del mismo dibujo en varios tamaños, el más grande basta.
      const best = img.filter((rel) => { const m = /^(.*?)-(\d+)\.png$/.exec(rel); return !m || !img.some((o) => o.startsWith(`${m[1]}-`) && Number(/-(\d+)\.png$/.exec(o)?.[1] ?? 0) > Number(m[2])) })
      lines.push(`Archivos que puedes usar tal cual (src "carpeta:${a.id}/<ruta>"): ${best.join(', ')}`)
    }
    parts.push({ type: 'text', text: lines.join('\n') })
    if (a.hoja) parts.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${(await readFile(a.hoja)).toString('base64')}` } })
  }
  return parts
}

const manifiesto = JSON.parse(readFileSync(process.env.TRAZO_CARPETAS ?? new URL('./carpetas.ejemplo.json', import.meta.url), 'utf8')) as Manifiesto
export const CARPETAS = carpetas(manifiesto, new URL('../data/carpetas-cache/', import.meta.url).pathname)

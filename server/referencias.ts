// Referencias: 2 o 3 imágenes por encargo, elegidas por tipo y sector de un catálogo propio (referencias.json junto a
// este archivo, con lo que hay que tomar y evitar de cada una; las imágenes en TRAZO_REFS_DIR). Sin catálogo no hay. En lo personal de
// Dani van siempre las secciones Interfaz y Color del kit «dm» (assets/), que mandan sobre cualquier otra referencia.
// Se reducen a JPEG de 1024 px y se guardan en data/ref-cache para no recodificarlas en cada turno.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import type { Kind } from './gusto.ts'

const REFS_DIR = (process.env.TRAZO_REFS_DIR ?? '').replace(/\/?$/, '/')
const ASSETS = new URL('./assets/', import.meta.url).pathname
const CACHE = new URL('../data/ref-cache/', import.meta.url).pathname

interface Ref { file: string; tipos: Kind[]; sectores: string[]; tono: string; tomar: string; evitar: string }
let catalog: Ref[] = []
try { catalog = JSON.parse(readFileSync(new URL('./referencias.json', import.meta.url), 'utf8')) } catch { /* sin catálogo, sin imágenes */ }

/** Lo que choca con las reglas de siempre (degradados de adorno, cristal, halos) no entra como referencia. */
const CLASHES = /degradado|cristal|resplandor|halo|ne[oó]n|cursiva/i

/** Fotos de ambiente y métodos: son tono, no maqueta; el tono ya lo dan el kit y las reglas. */
const MOOD = /^(cielos-atmosfera|setups-ambiente|metodos|ascii-fondos)\//
/** Los estilos viejos de danimartin (cobalto, cursiva serif) los sustituye el kit «dm»: no entran nunca. */
const OLD = /^estilos-danimartin\//
/** Si el tipo de encargo tiene menos de dos, se completa con esta, que vale para cualquier negocio (foto, botones rectos). */
const FALLBACK = 'alpenglow-hero-reticula.png'

const KIT: Ref[] = [
  { file: `${ASSETS}kit-dm-interfaz.png`, tipos: ['personal'], sectores: [], tono: '', tomar: 'Kit «dm», sección Interfaz: fondos, paneles, botones rectos (blanco relleno y contorno fino), letra y espaciado. Manda en todo.', evitar: '' },
  { file: `${ASSETS}kit-dm-color.png`, tipos: ['personal'], sectores: [], tono: '', tomar: 'Kit «dm», sección Color: el único acento es el Azul DM #1D9BF0 sobre #05060A.', evitar: 'Cualquier otro azul (el cobalto #2456F5 de referencias viejas).' },
]

/** Sectores del catálogo que nombra el encargo. */
function sectors(text: string): string[] {
  const t = text.toLowerCase()
  const map: [RegExp, string][] = [
    [/cl[ií]nica|dent|fisio|m[eé]dic|salud|veterin/, 'clinica'],
    [/panader|obrador|pasteler|cafeter|caf[eé]\b/, 'cafe'],
    [/restaurante|\bbar\b|taberna|carta/, 'restaurante'],
    [/hotel|hostal|casa rural|alojamiento/, 'hotel'],
    [/tienda|e-?commerce|producto/, 'tienda'],
    [/abogad|despacho|asesor|gestor/, 'despacho'],
    [/estudio|agencia|arquitect/, 'estudio'],
    [/saas|software|startup|plataforma/, 'saas'],
    [/\bia\b|inteligencia artificial|agente/, 'ia'],
    [/panel|dashboard|cuadro de mando/, 'dashboard'],
    [/portfolio|danimartin|marca personal/, 'portfolio'],
  ]
  return map.filter(([re]) => re.test(t)).map(([, s]) => s)
}

// Sepal (sepalstudio.com): la referencia principal de lo «premium». Siete identidades por tramos (portada, idea, firma,
// color, letra, imagen, producto, aplicaciones): catálogo sepal.json y capturas en TRAZO_SEPAL_DIR (no van en el repo).
const SEPAL_DIR = (process.env.TRAZO_SEPAL_DIR ?? '').replace(/\/?$/, '/')
interface Tramo { file: string; ident: string; seccion: string; para: string; idea: string; tipos: Kind[]; sectores: string[]; tomar: string; evitar: string }
let sepal: Tramo[] = []
try { sepal = JSON.parse(readFileSync(new URL('./sepal.json', import.meta.url), 'utf8')) } catch { /* sin Sepal, siguen las demás */ }

/** Tres tramos de Sepal para un encargo de negocio: portada e imagen de la identidad que más casa, y la letra o las
 * aplicaciones de otra (Cuervo, si no es ella). En lo personal, solo la portada de Cuervo (el kit «dm» manda). */
export function pickSepal(kind: Kind, text: string): Ref[] {
  if (!sepal.length) return []
  const tramo = (ident: string, sec: string) => sepal.find((t) => t.ident === ident && t.seccion === sec)
  const asRef = (t: Tramo | undefined): Ref[] => t ? [{ file: SEPAL_DIR + t.file, tipos: t.tipos, sectores: t.sectores, tono: '', tomar: `Sepal, identidad «${t.ident}» (para ${t.para.toLowerCase()}; idea: «${t.idea}»). ${t.tomar}`, evitar: t.evitar }] : []
  if (kind === 'personal') return asRef(tramo('cuervo', 'portada'))
  const want = sectors(text)
  const seed = parseInt(createHash('sha1').update(text).digest('hex').slice(0, 8), 16)
  const idents = [...new Set(sepal.map((t) => t.ident))]
    .map((id, i) => { const t = tramo(id, 'portada')!; return { id, score: (t.tipos.includes(kind) ? 2 + (t.tipos[0] === kind ? 1 : 0) : 0) + want.filter((s) => t.sectores.includes(s)).length * 3, tie: (i * 2654435761 + seed) % 1000 } })
    .sort((a, b) => b.score - a.score || a.tie - b.tie)
  const a = idents[0].id
  const b = a === 'cuervo' ? idents[1].id : 'cuervo'
  return [...asRef(tramo(a, 'portada')), ...asRef(tramo(a, 'imagen')), ...asRef(tramo(b, seed % 2 ? 'letra' : 'aplicaciones'))]
}

// Tono e imagen (no maqueta): cielos, ASCII de ruinas y estatuas, degradados japoneses, ambientes y pintura clásica.
// Es lo que a Dani le emociona; las elige el paso de «alma» según el tono de la metáfora. Siguen fuera Clonk, el
// póster deportivo, la cursiva serif y los estilos viejos de danimartin (los sustituye el kit «dm»).
const TONE_DIRS = /^(cielos-atmosfera|setups-ambiente|ascii-fondos|degradados-japoneses)\//
const ART = /pintur|óleo|estatua|clásic|ruina|grabado|museo|mármol|escultur/i
const NEVER = /clonk|deporte|cursiva/i
const toneRefs = () => catalog.filter((r) => (TONE_DIRS.test(r.file) || ART.test(`${r.tomar} ${r.tono}`)) && !NEVER.test(`${r.file} ${r.tomar}`) && !OLD.test(r.file))

/** La lista que ve el paso de «alma» para elegir 0 a 2 por tono. */
export function moodList(): string {
  return toneRefs().map((r) => `- ${r.file}: ${r.tono}. ${r.tomar}`).join('\n')
}

/** Las de tono que eligió el paso de «alma», como referencias (con la nota de que son tono, no maqueta). */
export function moodRefs(files: string[]): Ref[] {
  const all = toneRefs()
  return files.map((f) => all.find((r) => r.file === f)).filter((r): r is Ref => !!r).slice(0, 2)
    .map((r) => ({ ...r, tomar: `Tono e imagen, no maqueta: ${r.tomar}${/^degradados-japoneses\//.test(r.file) ? ' Toma su paleta (sus colores con nombre), no el degradado.' : ''}`, evitar: r.evitar || 'Copiar su composición o su imagen.' }))
}

/** 2 o 3 referencias para el encargo: las del tipo y sector que más casan, variando entre encargos parecidos. */
export function pickRefs(kind: Kind, text: string): Ref[] {
  const first = pickSepal(kind, text)
  const want = sectors(text)
  const seed = parseInt(createHash('sha1').update(text).digest('hex').slice(0, 8), 16)
  const scored = catalog
    .filter((r) => r.tipos.length && r.tipos.includes(kind) && !CLASHES.test(`${r.file} ${r.tomar} ${r.tono}`) && !OLD.test(r.file) && !MOOD.test(r.file))
    .map((r, i) => ({ r, score: want.filter((s) => r.sectores.includes(s)).length * 3 + (r.tipos[0] === kind ? 2 : 0) - r.tipos.length * 0.1, tie: (i * 2654435761 + seed) % 1000 }))
    .sort((a, b) => b.score - a.score || a.tie - b.tie)
  // Una por carpeta, para no pasar tres capturas de la misma serie.
  const out: Ref[] = []
  const dirs = new Set<string>()
  for (const { r, score } of scored) {
    if (score <= 0 && kind !== 'personal') break
    const dir = r.file.includes('/') ? r.file.split('/')[0] : r.file.split('-')[0]
    if (dirs.has(dir)) continue
    dirs.add(dir)
    out.push(r)
    if (out.length === (kind === 'personal' || first.length ? 1 : 2)) break
  }
  const extra = catalog.find((r) => r.file === FALLBACK)
  if (kind !== 'personal' && out.length < (first.length ? 1 : 2) && extra && !out.includes(extra)) out.push(extra)
  // Sepal va por delante de las referencias genéricas; en lo personal, el kit va primero.
  return kind === 'personal' ? [...KIT, ...first, ...out] : [...first, ...out]
}

const run = promisify(execFile)

/** La imagen reducida (JPEG, 1024 px de ancho, como mucho 1400 de alto) como data URL. */
async function dataUrl(file: string): Promise<string | null> {
  const src = file.startsWith('/') ? file : REFS_DIR + file
  if (!existsSync(src)) return null
  const out = `${CACHE}${createHash('sha1').update(src).digest('hex').slice(0, 16)}.jpg`
  if (!existsSync(out)) {
    mkdirSync(CACHE, { recursive: true })
    try {
      await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', "scale='min(1024,iw)':-2,crop=iw:'min(ih,1400)':0:0", '-frames:v', '1', '-q:v', '4', out], { timeout: 20_000 })
    } catch { return null }
  }
  return `data:image/jpeg;base64,${(await readFile(out)).toString('base64')}`
}

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

/** Partes del mensaje con las imágenes y lo que hay que tomar y evitar de cada una (vacío si no hay ninguna). */
export async function refParts(kind: Kind, text: string, extra: Ref[] = []): Promise<Part[]> {
  const refs = [...pickRefs(kind, text), ...extra]
  const imgs = await Promise.all(refs.map((r) => dataUrl(r.file)))
  const parts: Part[] = []
  refs.forEach((r, i) => {
    if (!imgs[i]) return
    parts.push({ type: 'text', text: `Referencia ${parts.length / 2 + 1}. Toma: ${r.tomar}${r.evitar ? ` Evita: ${r.evitar}` : ''}` }, { type: 'image_url', image_url: { url: imgs[i]! } })
  })
  if (!parts.length) return []
  const lead = kind === 'personal'
    ? 'Referencias de Dani para este encargo. El kit «dm» manda: si otra referencia choca con él, gana el kit. De Sepal toma solo el método (marca dibujada y enorme, aire, una sola imagen tratada).'
    : 'Referencias de Dani para este encargo. Las de Sepal son la principal: así se ve «premium». Toma su método (una idea de marca llevada a todo, la misma imagen tratada en todo el diseño, una marca dibujada, display con carácter a escala enorme, mucho aire y un solo acento), no sus logos, imágenes ni textos. Las reglas de «Gusto» mandan sobre ellas.'
  return [{ type: 'text', text: lead }, ...parts]
}

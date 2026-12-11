// Molde de trabajos (fila DG-001 de la Brújula): los rechazos de Dani al enseñar trabajos, como comprobaciones medidas
// sobre la web pintada en un navegador (a 2560, 1440 y 390). La medida la saca server/molde-medir.js dentro de la
// página; aquí van las reglas, puras. Guía: MOLDE-TRABAJOS-2026-12-11.md, apartado 4.
import { readFileSync } from 'node:fs'

export interface ImgMedida { x: number; y: number; w: number; h: number; alt: string; src: string; media: boolean; px: { plano: number; rectas: number; luz: number; croma: number } | null }
export interface ItemMedida { x: number; y: number; w: number; h: number; imgs: ImgMedida[]; cubierto: number; cifra: boolean }
export interface Medida { ancho: number; items: ItemMedida[]; acentos: number[]; anidadas: number }
export interface FalloMolde { rule: string; what: string }

export const REGLAS_MOLDE: Record<string, string> = {
  'molde-captura': 'Captura de una web en la lista de trabajos: cada trabajo se enseña con un objeto propio, la web va dentro del caso',
  'molde-acentos': 'Más de un color de acento: la marca tiene uno solo (nada de un color por proyecto)',
  'molde-tabla': 'Filas iguales de solo texto y cifra: se lee como una tabla de precios, no como una página de trabajos',
  'molde-franja': 'Franja vacía a lo ancho (a 2560): la fila de un trabajo deja media pantalla en blanco',
  'molde-tres': 'Filas de tres tarjetas repetidas en la lista de trabajos',
  'molde-anidadas': 'Tarjetas dentro de tarjetas',
  'molde-juego': 'Las imágenes del juego no parecen de la misma sesión: distinta luz o distinto tono',
}

/** Lo que en el texto de una imagen dice que es una interfaz (una web, una app, una pantalla). */
const INTERFAZ = /\b(web|p[aá]gina|portada|pantalla|captura|screenshot|app|aplicaci[oó]n|interfaz|dashboard|panel|demo|landing|navegador|browser|ui)\b/i

/** Las comprobaciones del molde sobre una medida (una web a un ancho). */
export function comprobarMolde(m: Medida): FalloMolde[] {
  const out: FalloMolde[] = []
  const items = m.items
  const imgs = items.flatMap((it) => it.imgs.filter((i) => i.media))
  // 1. Captura de web en la lista: el texto de la imagen lo dice, o sus píxeles tienen rectas de interfaz sobre fondos
  // lisos (una foto, aunque salga una estantería o lleve trama, tiene grano y casi nada liso).
  const capturas = imgs.filter((i) => (i.px && i.px.rectas >= 0.01 && i.px.plano >= 0.25) || INTERFAZ.test(`${i.alt} ${i.src}`))
  if (capturas.length) out.push({ rule: 'molde-captura', what: `${capturas.length} de ${imgs.length} imágenes de la lista son una interfaz${capturas[0].alt ? ` («${capturas[0].alt.slice(0, 60)}»)` : ''}` })
  // 2. Más de un acento: tonos vivos agrupados (los del mismo tono, a 15° o menos, son el mismo acento en claro y oscuro).
  const grupos: { h: number; n: number }[] = []
  const cuenta = new Map<number, number>()
  for (const h of m.acentos) cuenta.set(h, (cuenta.get(h) ?? 0) + 1)
  for (const [h, n] of [...cuenta].sort((a, z) => z[1] - a[1])) {
    const g = grupos.find((x) => Math.min(Math.abs(x.h - h), 360 - Math.abs(x.h - h)) <= 15)
    if (g) g.n += n
    else grupos.push({ h, n })
  }
  if (grupos.length > 1) out.push({ rule: 'molde-acentos', what: `${grupos.length} acentos de color (tonos ${grupos.map((g) => `${g.h}°`).join(', ')})` })
  // 3. Filas iguales de solo texto y cifra (sin imagen): tabla.
  const tabla = items.filter((it) => !it.imgs.length && it.cifra)
  if (tabla.length >= 3) out.push({ rule: 'molde-tabla', what: `${tabla.length} de ${items.length} trabajos son filas de texto con una cifra grande y sin imagen` })
  // 4. Franja vacía a lo ancho: a 2000 px o más, una fila que deja vacío un tercio o más de su ancho.
  if (m.ancho >= 2000) {
    const vacias = items.filter((it) => it.cubierto < 0.7)
    if (vacias.length) out.push({ rule: 'molde-franja', what: `a ${m.ancho} px, ${vacias.length} de ${items.length} trabajos dejan vacío un ${Math.round((1 - Math.min(...vacias.map((v) => v.cubierto))) * 100)} % de su fila` })
  }
  // 5. Filas de tres (o más) tarjetas iguales en la lista (en escritorio).
  if (m.ancho >= 1000) {
    const filas = new Map<number, number>()
    for (const it of items) { const k = Math.round(it.y / 8); filas.set(k, (filas.get(k) ?? 0) + 1) }
    const max = Math.max(0, ...filas.values())
    if (max >= 3) out.push({ rule: 'molde-tres', what: `una fila con ${max} tarjetas de trabajo` })
  }
  // 6. Tarjetas dentro de tarjetas.
  if (m.anidadas) out.push({ rule: 'molde-anidadas', what: `${m.anidadas} tarjeta${m.anidadas === 1 ? '' : 's'} dentro de otra` })
  // 7. El juego de imágenes: la misma luz y el mismo tono en todas.
  const leidas = imgs.filter((i) => i.px)
  if (leidas.length >= 3) {
    const luz = leidas.map((i) => i.px!.luz), croma = leidas.map((i) => i.px!.croma)
    const dl = Math.max(...luz) - Math.min(...luz), dc = Math.max(...croma) - Math.min(...croma)
    if (dl > 0.12 || dc > 0.04) out.push({ rule: 'molde-juego', what: `luz de ${luz.map((x) => x.toFixed(2)).join(', ')} y color de ${croma.map((x) => x.toFixed(2)).join(', ')}` })
  }
  return out
}

/** El script que mide dentro de la página (texto: va tal cual a page.evaluate). */
export const MEDIR_JS = readFileSync(new URL('./molde-medir.js', import.meta.url), 'utf8')

/** Mide un HTML (o una URL de archivo) a cada ancho en un Chromium sin cabeza. */
export async function medirHtml(fuente: { html: string } | { url: string }, anchos: number[] = [2560, 1440, 390]): Promise<{ ancho: number; medida: Medida; fallos: FalloMolde[] }[]> {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const out = []
    for (const ancho of anchos) {
      const page = await browser.newPage({ viewport: { width: ancho, height: 1000 }, reducedMotion: 'reduce' })
      // Sin red: una web exportada lleva todo dentro; lo de fuera no cuenta para medir.
      await page.route(/^https?:/, (r) => r.abort())
      if ('html' in fuente) await page.setContent(fuente.html, { waitUntil: 'load' })
      else await page.goto(fuente.url, { waitUntil: 'load' })
      const medida = (await page.evaluate(MEDIR_JS)) as Medida
      out.push({ ancho, medida, fallos: comprobarMolde(medida) })
      await page.close()
    }
    return out
  } finally {
    await browser.close()
  }
}

/** ¿El encargo enseña trabajos, casos o proyectos? Entonces manda el molde DG-001. */
export const ensenaTrabajos = (prompt: string) => /\b(trabajos|casos( de [eé]xito)?|proyectos|portfolio|portafolio|porfolio)\b/i.test(prompt.replace(/\b(sin|ni|nada de|no (hay|quiero|pongas)) (mis |los |sus )?(trabajos|casos|proyectos)( de clientes)?/gi, ''))

// Revisión automática tras generar: una captura de cada frame nuevo y la lista de fallos medibles (tells), para que
// Claude corrija en una sola pasada lo que se ve mal (textos que se pisan, cortes, contraste, letra mínima) y lo que
// incumple las reglas de «Gusto». Va en el mismo turno que el diseño, así que se deshace con él.
import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Doc } from '../shared/ops.ts'
import { capture, html } from './headless.ts'
import { medirHtml, REGLAS_MOLDE, type FalloMolde } from './molde.ts'
import { RULE_NAMES, tells, type TellOpts } from './tells.ts'

const run = promisify(execFile)
type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

/** La captura de un frame en trozos de 1024 × 1400 como mucho (una página larga reducida entera no se lee). */
async function tiles(png: Buffer): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'trazo-rev-'))
  try {
    await writeFile(join(dir, 'f.png'), png)
    await run('ffmpeg', ['-v', 'error', '-i', join(dir, 'f.png'), '-vf', "scale='min(1024,iw)':-2,crop=iw:'min(ih,1400)':0:0", '-q:v', '4', join(dir, 't0.jpg')], { timeout: 20_000 })
    // Los demás trozos, si la página es más alta.
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', join(dir, 'f.png')])
    const [w, h] = stdout.trim().split(',').map(Number)
    const scaled = Math.round((h * Math.min(1024, w)) / w)
    for (let i = 1; i * 1400 < scaled && i < 5; i++) {
      await run('ffmpeg', ['-v', 'error', '-i', join(dir, 'f.png'), '-vf', `scale='min(1024,iw)':-2,crop=iw:'min(1400,ih-${i * 1400})':0:${i * 1400}`, '-q:v', '4', join(dir, `t${i}.jpg`)], { timeout: 20_000 })
    }
    const files = (await readdir(dir)).filter((f) => f.endsWith('.jpg')).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)))
    return Promise.all(files.map(async (f) => `data:image/jpeg;base64,${(await readFile(join(dir, f))).toString('base64')}`))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Los frames que se revisan: todos los nuevos de primer nivel del turno (las cuatro tarjetas, no solo tres). */
export const framesToReview = (doc: Doc, frames: string[]) => frames.filter((id) => doc.root.includes(id) && doc.nodes[id]?.type === 'frame')

/** Los rechazos de Dani al enseñar trabajos (server/molde.ts), medidos en la web exportada: el escritorio a 2560 y
 * 1440, la versión móvil a 390. */
export async function moldeFallos(doc: Doc, ids: string[]): Promise<{ id: string; ancho: number; fallo: FalloMolde }[]> {
  const out: { id: string; ancho: number; fallo: FalloMolde }[] = []
  for (const id of ids) {
    const movil = !!doc.nodes[id]?.web?.mobile || (doc.nodes[id]?.w ?? 0) <= 480
    const r = await medirHtml({ html: await html(doc, id) }, movil ? [390] : [2560, 1440])
    for (const x of r) for (const fallo of x.fallos) out.push({ id, ancho: x.ancho, fallo })
  }
  return out
}

/** Crítica de las capturas por un segundo modelo (otro que el que diseña): una lista corta de lo que está mal. */
export type Critico = (imgs: string[], pregunta: string) => Promise<string>
const CRITICA = (prompt: string, molde: boolean) => `Eres el segundo par de ojos de un estudio exigente. Estas son las capturas (de arriba abajo, en trozos) de una web recién diseñada para: «${prompt.slice(0, 400)}». Primero va el escritorio y después la versión móvil (390), si la hay.
Di qué está mal, como lo diría un director de arte que ya ha rechazado once versiones: lista de 3 a 8 puntos, del más grave al menos, cada uno con QUÉ y DÓNDE (sección y escritorio o móvil) y cómo arreglarlo en una frase. Nada de elogios ni de generalidades.
Mira sobre todo: textos que se pisan o se cortan, contraste, jerarquía, aire, que parezca plantilla o hecho por una IA, móvil apretado${molde ? `, y la lista de trabajos: cada trabajo con su objeto (o su marcador liso) en la misma caja, nunca la captura de su web; un solo acento; nada de filas iguales de solo texto y cifra; nada de huecos vacíos a lo ancho; nada de tarjetas dentro de tarjetas ni filas de tres tarjetas; todas las imágenes del juego con la misma luz y el mismo tono` : ''}.
Responde solo la lista, en español.`

/** Partes del mensaje de revisión: capturas de los frames y fallos detectados en ellos. Con `molde`, también los
 * rechazos de la lista de trabajos medidos en la web; con `critico`, la crítica de las capturas por un segundo modelo. */
export async function reviewParts(doc: Doc, frames: string[], prompt: string, opts: TellOpts & { molde?: boolean; critico?: { nombre: string; pedir: Critico } } = {}): Promise<{ parts: Part[]; count: number; molde: number | null; critica: string | null; sinCaptura: string[] }> {
  const ids = framesToReview(doc, frames)
  const inside = (id: string): boolean => ids.includes(id) || (!!doc.nodes[id]?.parent && inside(doc.nodes[id].parent!))
  const found = tells(doc, prompt, opts).filter((t) => !t.id || inside(t.id))
  const parts: Part[] = []
  // Para la crítica: hasta 5 trozos del escritorio y 3 del móvil (un modelo con visión tarda más cuantas más imágenes).
  const todas: string[] = []
  const sinCaptura: string[] = []
  for (const id of ids) {
    try {
      const imgs = await tiles(await capture(doc, id))
      todas.push(...imgs.slice(0, doc.nodes[id]?.web?.mobile || (doc.nodes[id]?.w ?? 0) <= 480 ? 3 : 5))
      parts.push({ type: 'text', text: `Captura del frame «${id}» (de arriba abajo, en ${imgs.length} trozo${imgs.length > 1 ? 's' : ''}):` }, ...imgs.map((url) => ({ type: 'image_url' as const, image_url: { url } })))
    } catch {
      // Sin captura, la revisión sigue con los fallos medidos y dice que esa vista no se ha podido ver.
      sinCaptura.push(id)
      parts.push({ type: 'text', text: `Captura del frame «${id}»: no disponible. Vista sin verificar.` })
    }
  }
  const molde = opts.molde ? await moldeFallos(doc, ids).catch((e) => { console.warn(`molde: sin medir (${(e as Error).message})`); return null }) : null
  const t0 = Date.now()
  const critica = opts.critico && todas.length ? await opts.critico.pedir(todas, CRITICA(prompt, !!opts.molde)).catch((e) => { console.warn(`crítica: ${(e as Error).message}`); return null }) : null
  if (molde) console.info(`molde: ${molde.length} fallos medidos en ${ids.length} frames`)
  if (critica) console.info(`crítica: ${opts.critico!.nombre}, ${todas.length} capturas, ${Math.round((Date.now() - t0) / 1000)} s, ${critica.length} caracteres\n${critica.slice(0, 1500)}`)
  const lineas = [
    ...found.map((t) => `- ${RULE_NAMES[t.rule] ?? t.rule}: «${t.what}»${t.id ? ` (id ${t.id})` : ''}`),
    ...(molde ?? []).map((m) => `- ${REGLAS_MOLDE[m.fallo.rule]}: ${m.fallo.what} (frame ${m.id}, a ${m.ancho} px)`),
  ]
  const vistas = ids.length - sinCaptura.length
  const list = lineas.length ? lineas.join('\n') : vistas ? '- Ninguno medido; mira la captura.' : '- Ninguno medido.'
  // Sin ninguna captura no se pide mirarla: se corrige lo medido y la vista queda sin verificar.
  const mirar = vistas
    ? `Mira ${sinCaptura.length ? 'las capturas que hay' : 'las capturas'} como lo vería Dani y corrige en una sola pasada lo que esté mal:`
    : 'No hay ninguna captura de este diseño: la vista queda sin verificar. No supongas cómo se ve ni digas que lo has mirado; corrige en una sola pasada solo lo que se puede saber sin verla:'
  parts.push({
    type: 'text',
    text: `Revisión del diseño que acabas de hacer para: «${prompt.slice(0, 600)}».

Fallos medidos:
${list}
${critica ? `\nCrítica de las capturas por un segundo modelo (${opts.critico!.nombre}), escritorio y 390 (tenla en cuenta; lo medido manda si chocan):\n${critica.trim().slice(0, 3000)}\n` : ''}${opts.allow ? '\nEs una web que ya existe («Mejorar web»): no quites secciones, textos, cifras ni imágenes de la referencia y no los reescribas; arregla el diseño. Si cambias un texto, con su línea {"op":"cambio",…}.\n' : ''}
${mirar} los fallos de la lista, textos que se pisan o se salen de su caja, botones cortados o fuera de su sitio, poco contraste, letra demasiado pequeña, huecos descompensados, una foto que no pega con el negocio cualquier cosa que incumpla las reglas de «Gusto» y lo que le quite el aire premium de Sepal: la marca pequeña en la portada, letra de plantilla a tamaño medio, cajitas donde iría una lista o un panel, poco aire entre tramos o fotos sin el tratamiento común. Todo texto sobre una foto se tiene que leer a la primera: si no, pásalo al papel o pon encima de la foto un rect plano de tinta con opacidad 0,3–0,5 (nunca un degradado). Usa update, move o delete sobre los ids que hay (create solo si falta algo). No rehagas lo que está bien ni cambies la dirección visual ni la idea de la marca («Marca» en el documento). Primera línea: una nota que diga qué vas a corregir; si no hay nada que corregir, solo esa nota.`,
  })
  return { parts, count: lineas.length, molde: molde ? molde.length : null, critica, sinCaptura }
}

// Revisión automática tras generar: una captura de cada frame nuevo y la lista de fallos medibles (tells), para que
// Claude corrija en una sola pasada lo que se ve mal (textos que se pisan, cortes, contraste, letra mínima) y lo que
// incumple las reglas de «Gusto». Va en el mismo turno que el diseño, así que se deshace con él.
import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Doc } from '../shared/ops.ts'
import { capture } from './headless.ts'
import { RULE_NAMES, tells } from './tells.ts'
import type { RefAllow } from './ref-web.ts'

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

/** Partes del mensaje de revisión: capturas de los frames y fallos detectados en ellos. */
export async function reviewParts(doc: Doc, frames: string[], prompt: string, opts: { fondos?: boolean; allow?: RefAllow } = {}): Promise<{ parts: Part[]; count: number }> {
  const ids = framesToReview(doc, frames)
  const inside = (id: string): boolean => ids.includes(id) || (!!doc.nodes[id]?.parent && inside(doc.nodes[id].parent!))
  const found = tells(doc, prompt, opts).filter((t) => !t.id || inside(t.id))
  const parts: Part[] = []
  for (const id of ids) {
    try {
      const imgs = await tiles(await capture(doc, id))
      parts.push({ type: 'text', text: `Captura del frame «${id}» (de arriba abajo, en ${imgs.length} trozo${imgs.length > 1 ? 's' : ''}):` }, ...imgs.map((url) => ({ type: 'image_url' as const, image_url: { url } })))
    } catch { /* sin captura, la revisión sigue con los fallos medidos */ }
  }
  const list = found.length ? found.map((t) => `- ${RULE_NAMES[t.rule] ?? t.rule}: «${t.what}»${t.id ? ` (id ${t.id})` : ''}`).join('\n') : '- Ninguno medido; mira la captura.'
  parts.push({
    type: 'text',
    text: `Revisión del diseño que acabas de hacer para: «${prompt.slice(0, 600)}».

Fallos medidos:
${list}
${opts.allow ? '\nEs una web que ya existe («Mejorar web»): no quites secciones, textos, cifras ni imágenes de la referencia y no los reescribas; arregla el diseño. Si cambias un texto, con su línea {"op":"cambio",…}.\n' : ''}
Mira las capturas como lo vería Dani y corrige en una sola pasada lo que esté mal: los fallos de la lista, textos que se pisan o se salen de su caja, botones cortados o fuera de su sitio, poco contraste, letra demasiado pequeña, huecos descompensados, una foto que no pega con el negocio cualquier cosa que incumpla las reglas de «Gusto» y lo que le quite el aire premium de Sepal: la marca pequeña en la portada, letra de plantilla a tamaño medio, cajitas donde iría una lista o un panel, poco aire entre tramos o fotos sin el tratamiento común. Todo texto sobre una foto se tiene que leer a la primera: si no, pásalo al papel o pon encima de la foto un rect plano de tinta con opacidad 0,3–0,5 (nunca un degradado). Usa update, move o delete sobre los ids que hay (create solo si falta algo). No rehagas lo que está bien ni cambies la dirección visual ni la idea de la marca («Marca» en el documento). Primera línea: una nota que diga qué vas a corregir; si no hay nada que corregir, solo esa nota.`,
  })
  return { parts, count: found.length }
}

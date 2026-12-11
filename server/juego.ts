// Juego de imágenes del molde de trabajos: un objeto por trabajo, generado con una receta fija de foto de estudio,
// recortado a 2:1 alrededor del objeto e igualado por código (gris, la misma mediana de luz, el mismo grano y un solo
// tono), para que las cinco parezcan de la misma sesión. Se rechaza (y se repite) la que traiga horizonte, texto,
// logos, pantallas o personas. Guía: MOLDE-TRABAJOS, apartado 2.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { ProveedorImg } from './imagenes.ts'

const DIR = resolve(process.env.TRAZO_DATA ?? 'data', 'juego')
export const ANCHO = 1280, ALTO = 640
/** La mediana de luz del juego (0 a 1) y su tono: de casi negro a hueso. */
export const OBJETIVO = 0.085
const TONO: [number[], number[]] = [[0x04, 0x05, 0x07], [0xec, 0xeb, 0xe7]]

/** La receta fija de cada foto (lo único que cambia entre una y otra es el objeto). */
export const receta = (objeto: string) => `Studio photograph in black and white of ${objeto}. A single object (at most one small companion object), placed in the right half of the frame, leaving the lower left area empty. Plain almost-black seamless backdrop: no horizon, no table edge, no floor line. Soft light from the upper left. Fine even film grain. No text, no letters, no labels, no logos, no screens, no people, no hands. Not a still life, not a stock photo, not a textbook object.`

// ───────────────────────── Píxeles (puros) ─────────────────────────

export function mediana(gray: Uint8Array): number {
  const hist = new Uint32Array(256)
  for (const v of gray) hist[v]++
  let acc = 0
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= gray.length / 2) return i / 255 }
  return 1
}

/** Dónde está el objeto (filas de 0 a 1): lo que es claramente más claro que el fondo, sin el 2 % de cada extremo. */
export function cajaObjeto(gray: Uint8Array, w: number, h: number): { y0: number; y1: number } {
  const umbral = Math.min(250, mediana(gray) * 255 + 26)
  const ys: number[] = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (gray[y * w + x] > umbral) ys.push(y)
  if (ys.length < 20) return { y0: 0.25, y1: 0.75 }
  return { y0: ys[Math.floor(ys.length * 0.02)] / h, y1: (ys[Math.floor(ys.length * 0.98)] + 1) / h }
}

/** La ventana 2:1 que enseña el objeto entero: alto (fracción del cuadrado) y fila de arriba. Si el objeto es más alto
 * que media imagen, la ventana crece y se rellena por la izquierda con el fondo. */
export function ventana(c: { y0: number; y1: number }): { alto: number; y: number } {
  const alto = Math.min(1, Math.max(0.5, (c.y1 - c.y0) * 1.25))
  const centro = (c.y0 + c.y1) / 2
  return { alto, y: Math.min(1 - alto, Math.max(0, centro - alto / 2)) }
}

/** ¿Hay horizonte o borde de mesa? Una fila donde el 60 % del ancho cambia de luz respecto a dos filas más abajo, y en
 * el mismo sentido (un objeto tiene bordes en los dos sentidos y no ocupa tanto). */
export function horizonte(gray: Uint8Array, w: number, h: number): boolean {
  for (let y = 0; y < h - 2; y++) {
    let arriba = 0, abajo = 0
    for (let x = 0; x < w; x++) { const d = gray[(y + 2) * w + x] - gray[y * w + x]; if (d > 5) abajo++; else if (d < -5) arriba++ }
    if (abajo >= w * 0.6 || arriba >= w * 0.6) return true
  }
  return false
}

/** Iguala una imagen en gris al juego: la mediana al objetivo (con una curva de gamma), grano parejo con semilla y el
 * tono del juego. Devuelve RGB. */
export function igualar(gray: Uint8Array, semilla: number, opts: { objetivo?: number; grano?: number } = {}): Uint8Array {
  const objetivo = opts.objetivo ?? OBJETIVO, grano = opts.grano ?? 0.018
  const m = Math.min(0.98, Math.max(0.004, mediana(gray)))
  // El objetivo es la luz final, ya con el tono (que no empieza en negro puro).
  const lum = (c: number[]) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255
  const meta = Math.min(0.95, Math.max(0.01, (objetivo - lum(TONO[0])) / (lum(TONO[1]) - lum(TONO[0]))))
  const g = Math.log(meta) / Math.log(m)
  let s = semilla >>> 0
  const azar = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const out = new Uint8Array(gray.length * 3)
  for (let i = 0; i < gray.length; i++) {
    // Grano gaussiano (suma de tres uniformes), proporcional a la luz para no levantar los negros.
    const l = Math.pow(gray[i] / 255, g)
    const n = (azar() + azar() + azar() - 1.5) * grano * (0.4 + l)
    const v = Math.min(1, Math.max(0, l + n))
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(TONO[0][c] + (TONO[1][c] - TONO[0][c]) * v)
  }
  return out
}

// ───────────────────────── ffmpeg ─────────────────────────

export function ffmpeg(args: string[], input: Buffer): Promise<Buffer> {
  return new Promise((ok, ko) => {
    const p = spawn('ffmpeg', ['-v', 'error', ...args])
    const out: Buffer[] = []
    let err = ''
    p.stdout.on('data', (d) => out.push(d))
    p.stderr.on('data', (d) => { err += d })
    p.on('error', ko)
    p.on('close', (c) => (c === 0 ? ok(Buffer.concat(out)) : ko(new Error(`ffmpeg: ${err.slice(0, 200)}`))))
    p.stdin.end(input)
  })
}

/** Recorta a 2:1 alrededor del objeto, pasa a gris, mira si hay horizonte e iguala. JPEG listo para el juego. */
export async function prepararObjeto(img: Buffer, semilla: number): Promise<{ jpeg: Buffer; antes: number; despues: number; horizonte: boolean }> {
  const S = 256
  const peq = new Uint8Array(await ffmpeg(['-i', 'pipe:0', '-vf', `scale=${S}:${S},format=gray`, '-f', 'rawvideo', 'pipe:1'], img))
  const v = ventana(cajaObjeto(peq, S, S))
  const fondo = Math.round(mediana(peq) * 255).toString(16).padStart(2, '0')
  // Ventana 2:1 alrededor del objeto; si es más ancha que la imagen, se rellena por la izquierda con el fondo.
  const a = v.alto.toFixed(4)
  const vf = `format=gray,pad=w='max(iw,2*ih*${a})':h=ih:x='ow-iw':y=0:color=0x${fondo.repeat(3)},crop=w='min(iw,2*ih*${a})':h='min(ih,iw/2)':x='iw-ow':y='min(ih-oh,ih*${v.y.toFixed(4)})',scale=${ANCHO}:${ALTO}`
  const gray = new Uint8Array(await ffmpeg(['-i', 'pipe:0', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], img))
  const antes = mediana(gray)
  const hz = horizonte(gray, ANCHO, ALTO)
  const rgb = igualar(gray, semilla)
  const jpeg = await ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${ANCHO}x${ALTO}`, '-i', 'pipe:0', '-q:v', '4', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'], Buffer.from(rgb))
  const fin = new Uint8Array(await ffmpeg(['-i', 'pipe:0', '-vf', 'format=gray', '-f', 'rawvideo', 'pipe:1'], jpeg))
  return { jpeg, antes, despues: mediana(fin), horizonte: hz }
}

// ───────────────────────── El juego ─────────────────────────

/** Juez con visión: ¿hay texto, logos, pantallas, personas u horizonte? (null = no se pudo mirar). */
export type Juez = (jpeg: Buffer) => Promise<string[] | null>
const PREGUNTA_JUEZ = 'Mira esta foto de producto. Responde SOLO un JSON con true o false en cada clave: {"texto": hay letras o números legibles, "logo": hay un logotipo o una marca, "pantalla": hay una pantalla o una interfaz, "persona": hay personas o manos}.'
export function juezIA(llamar: (body: object) => Promise<Response>, model: string): Juez {
  return async (jpeg) => {
    const res = await llamar({ model, max_tokens: 400, messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` } }, { type: 'text', text: PREGUNTA_JUEZ }] }] })
    if (!res.ok) return null
    const t = ((await res.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? ''
    try { const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)) as Record<string, unknown>; return Object.keys(j).filter((k) => j[k] === true) } catch { return null }
  }
}

export interface Objeto { objeto: string; dataUrl: string; modelo: string; proveedor: string; costeUsd: number; intentos: number; rechazos: string[]; antes: number; despues: number; ms: number }

/** Un objeto del juego: genera con la receta, iguala y rechaza lo que desentone (hasta `intentos` veces). Con caché. */
export async function objetoDelJuego(objeto: string, prov: ProveedorImg, juez: Juez | null, intentos = 3): Promise<Objeto> {
  const clave = createHash('sha256').update(`${prov.id}:${prov.modelo}:${receta(objeto)}:v3`).digest('hex').slice(0, 16)
  const meta = join(DIR, `${clave}.json`)
  if (existsSync(meta)) return JSON.parse(readFileSync(meta, 'utf8'))
  mkdirSync(DIR, { recursive: true })
  const rechazos: string[] = []
  let coste = 0, ms = 0
  for (let i = 1; i <= intentos; i++) {
    const img = await prov.generar(receta(objeto))
    coste += img.costeUsd ?? 0
    ms += img.ms
    const p = await prepararObjeto(img.buf, parseInt(clave.slice(0, 8), 16) + i)
    const fallos = [...(p.horizonte ? ['horizonte (medido)'] : []), ...((juez ? await juez(p.jpeg).catch(() => null) : null) ?? []).map((x) => `${x} (juez)`)]
    if (fallos.length) writeFileSync(join(DIR, `${clave}-rechazo-${i}.jpg`), p.jpeg)
    if (fallos.length && i < intentos) { rechazos.push(`intento ${i}: ${[...new Set(fallos)].join(', ')}`); continue }
    if (fallos.length) rechazos.push(`intento ${i}: ${[...new Set(fallos)].join(', ')} (se queda: sin más intentos)`)
    const r: Objeto = { objeto, dataUrl: `data:image/jpeg;objeto=${encodeURIComponent(objeto)};base64,${p.jpeg.toString('base64')}`, modelo: img.modelo, proveedor: img.proveedor, costeUsd: coste, intentos: i, rechazos, antes: p.antes, despues: p.despues, ms }
    writeFileSync(join(DIR, `${clave}.jpg`), p.jpeg)
    writeFileSync(meta, JSON.stringify(r))
    return r
  }
  throw new Error('sin imagen')
}

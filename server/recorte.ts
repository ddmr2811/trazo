// Objeto protagonista recortado: la imagen generada (el objeto solo, sobre un fondo liso) pierde el fondo aquí mismo,
// sin servicios ni modelos de pago: el color del borde es el fondo; lo que se le parece y está conectado con el borde se
// vuelve transparente, con el canto suavizado. WebP con alfa (ligero: el documento vive en el navegador), recortado al
// objeto, para componerlo en capas con el texto.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { ProveedorImg } from './imagenes.ts'
import { ffmpeg } from './juego.ts'

/** Alfa de cada píxel (0 fondo, 255 objeto). `rgb` empaquetado (3 bytes por píxel). */
export function mascara(rgb: Uint8Array, w: number, h: number, opts: { bajo?: number; alto?: number } = {}): Uint8Array {
  const bajo = opts.bajo ?? 18, alto = opts.alto ?? 44
  // El fondo: la mediana de cada canal en el borde.
  const borde: number[][] = [[], [], []]
  const pon = (i: number) => { for (let c = 0; c < 3; c++) borde[c].push(rgb[i * 3 + c]) }
  for (let x = 0; x < w; x++) { pon(x); pon((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { pon(y * w); pon(y * w + w - 1) }
  const fondo = borde.map((v) => v.sort((a, z) => a - z)[v.length >> 1])
  const dist = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) dist[i] = Math.max(Math.abs(rgb[i * 3] - fondo[0]), Math.abs(rgb[i * 3 + 1] - fondo[1]), Math.abs(rgb[i * 3 + 2] - fondo[2]))
  // Relleno desde el borde por lo que se parece al fondo (lo de dentro del objeto, aunque se parezca, se queda).
  const esFondo = new Uint8Array(w * h)
  const cola = new Int32Array(w * h)
  let ini = 0, fin = 0
  // La sombra del objeto en el fondo (gris, algo más oscura que él y unida a él) también es fondo.
  const lf = 0.2126 * fondo[0] + 0.7152 * fondo[1] + 0.0722 * fondo[2]
  const sombra = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2], l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    if (Math.max(r, g, b) - Math.min(r, g, b) < 16 && l < lf && lf - l < 70) sombra[i] = 1
  }
  const mete = (i: number) => { if (!esFondo[i] && (dist[i] < alto || sombra[i])) { esFondo[i] = 1; cola[fin++] = i } }
  for (let x = 0; x < w; x++) { mete(x); mete((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { mete(y * w); mete(y * w + w - 1) }
  while (ini < fin) {
    const i = cola[ini++], x = i % w, y = (i / w) | 0
    if (x > 0) mete(i - 1)
    if (x < w - 1) mete(i + 1)
    if (y > 0) mete(i - w)
    if (y < h - 1) mete(i + w)
  }
  const alfa = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) alfa[i] = !esFondo[i] ? 255 : dist[i] <= bajo || sombra[i] ? 0 : Math.round(((dist[i] - bajo) / (alto - bajo)) * 255)
  return alfa
}

/** La caja del objeto (lo que tiene alfa), con un margen. */
export function cajaAlfa(alfa: Uint8Array, w: number, h: number, margen = 8): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alfa[y * w + x] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return null
  x0 = Math.max(0, x0 - margen); y0 = Math.max(0, y0 - margen); x1 = Math.min(w - 1, x1 + margen); y1 = Math.min(h - 1, y1 + margen)
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/** De una imagen (JPEG o PNG) al objeto recortado en WebP con alfa. */
export async function quitarFondo(img: Buffer, lado = 1100): Promise<{ webp: Buffer; w: number; h: number; objeto: number }> {
  const dims = (await ffmpeg(['-i', 'pipe:0', '-vf', `scale='min(${lado},iw)':-2,format=rgb24`, '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1'], img))
  // PPM: «P6\n<w> <h>\n255\n» y los píxeles.
  const cab = dims.subarray(0, 40).toString('latin1').match(/^P6\s+(\d+)\s+(\d+)\s+255\s/)!
  const w = Number(cab[1]), h = Number(cab[2])
  const rgb = new Uint8Array(dims.subarray(cab[0].length))
  const alfa = mascara(rgb, w, h)
  const c = cajaAlfa(alfa, w, h) ?? { x: 0, y: 0, w, h }
  const rgba = Buffer.alloc(c.w * c.h * 4)
  let objeto = 0
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const s = (c.y + y) * w + (c.x + x), d = (y * c.w + x) * 4
    rgba[d] = rgb[s * 3]; rgba[d + 1] = rgb[s * 3 + 1]; rgba[d + 2] = rgb[s * 3 + 2]; rgba[d + 3] = alfa[s]
    if (alfa[s] > 128) objeto++
  }
  // A un archivo y no a una tubería: ffmpeg vuelve atrás a escribir los tamaños de los trozos del WebP; por una tubería
  // no puede y, pasados unos 32 KB, el navegador no la abre.
  const tmp = mkdtempSync(join(tmpdir(), 'trazo-recorte-'))
  let webp: Buffer
  try {
    await ffmpeg(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${c.w}x${c.h}`, '-i', 'pipe:0', '-c:v', 'libwebp', '-quality', '82', join(tmp, 'o.webp')], rgba)
    webp = readFileSync(join(tmp, 'o.webp'))
  } finally { rmSync(tmp, { recursive: true, force: true }) }
  return { webp, w: c.w, h: c.h, objeto: objeto / (c.w * c.h) }
}

const DIR = resolve(process.env.TRAZO_DATA ?? 'data', 'protagonistas')
export interface Protagonista { prompt: string; dataUrl: string; w: number; h: number; modelo: string; proveedor: string; ms: number }

/** El objeto protagonista: generado (sobre fondo liso), sin fondo y en caché. La data URL lleva su «protagonista:…». */
export async function protagonista(prompt: string, prov: ProveedorImg): Promise<Protagonista> {
  const clave = createHash('sha256').update(`${prov.id}:${prompt}:v4`).digest('hex').slice(0, 16)
  const meta = join(DIR, `${clave}.json`)
  if (existsSync(meta)) return JSON.parse(readFileSync(meta, 'utf8'))
  mkdirSync(DIR, { recursive: true })
  const img = await prov.generar(`${prompt}. The object alone and whole, centered, on a perfectly plain flat solid light grey (#E6E6E6) seamless background, no shadow on the background, studio light, no text, no logos, no people.`)
  const r = await quitarFondo(img.buf)
  const v: Protagonista = { prompt, dataUrl: `data:image/webp;protagonista=${encodeURIComponent(prompt)};base64,${r.webp.toString('base64')}`, w: r.w, h: r.h, modelo: img.modelo, proveedor: img.proveedor, ms: img.ms }
  writeFileSync(join(DIR, `${clave}.webp`), r.webp)
  writeFileSync(meta, JSON.stringify(v))
  return v
}

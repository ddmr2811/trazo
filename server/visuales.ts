// Visuales a medida («src»:«ia:<descripción>»): una imagen generada con el proveedor de imágenes del .env (fondo editorial
// de una portada, la imagen de una sección, un objeto de marca), recortada a la proporción de su caja. Sin texto ni logos.
// Con caché por descripción y proporción; la data URL lleva su «ia:…» para que la versión móvil y la revisión la repitan.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { ProveedorImg } from './imagenes.ts'
import { ffmpeg } from './juego.ts'

const DIR = resolve(process.env.TRAZO_DATA ?? 'data', 'visuales')

export const pedidoVisual = (desc: string, aspecto: number) => `${desc}. Premium editorial website visual, ${aspecto >= 1.4 ? 'wide landscape' : aspecto <= 0.8 ? 'tall portrait' : 'square'} composition with calm negative space. No text, no letters, no numbers, no logos, no watermark, no user interface, no people unless described.`

/** Ventana centrada con la proporción de la caja (ancho/alto), para el filtro crop de ffmpeg. */
export const recorte = (aspecto: number) => `crop='min(iw,ih*${aspecto.toFixed(4)})':'min(ih,iw/${aspecto.toFixed(4)})',scale='min(1600,iw)':-2`

export interface Visual { desc: string; dataUrl: string; modelo: string; proveedor: string; costeUsd: number; ms: number }

export async function visualIA(desc: string, aspecto: number, prov: ProveedorImg): Promise<Visual> {
  const a = Math.min(4, Math.max(0.25, aspecto || 16 / 9))
  const clave = createHash('sha256').update(`${prov.id}:${desc}:${a.toFixed(2)}:v1`).digest('hex').slice(0, 16)
  const meta = join(DIR, `${clave}.json`)
  if (existsSync(meta)) return JSON.parse(readFileSync(meta, 'utf8'))
  mkdirSync(DIR, { recursive: true })
  const img = await prov.generar(pedidoVisual(desc, a))
  const jpeg = await ffmpeg(['-i', 'pipe:0', '-vf', recorte(a), '-q:v', '3', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'], img.buf)
  const v: Visual = { desc, dataUrl: `data:image/jpeg;ia=${encodeURIComponent(desc)};base64,${jpeg.toString('base64')}`, modelo: img.modelo, proveedor: img.proveedor, costeUsd: img.costeUsd ?? 0, ms: img.ms }
  writeFileSync(join(DIR, `${clave}.jpg`), jpeg)
  writeFileSync(meta, JSON.stringify(v))
  return v
}

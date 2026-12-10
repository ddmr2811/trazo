// Tratamiento común de las fotos de una marca, aplicado de verdad (píxeles), no como filtro de CSS: así el lienzo, el
// PNG, el PDF y el HTML exportado ven lo mismo. Lo hace ffmpeg y se guarda en data/img-cache (sin tope: cada foto
// tratada pesa 100–300 KB y se puede borrar entera cuando se quiera, se rehace sola).
//   trama   16 colores de la propia foto con trama Bayer (como Cuervo); con tinta y papel, a dos tintas y un medio tono.
//   duotono sombras en la tinta y luces en el papel.
//   grano   algo menos de color y grano de película.
//   mono    blanco y negro sobre el papel.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import type { Treat } from '../shared/ops.ts'

const CACHE = new URL('../data/img-cache/', import.meta.url).pathname
mkdirSync(CACHE, { recursive: true })

const hex = (c: string | undefined, fallback: string) => {
  const h = (c && /^#[0-9a-f]{6}/i.test(c) ? c : fallback).slice(1, 7)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const ffhex = (c: number[]) => `0x${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
/** Gris (0–255) a una rampa de la tinta al papel, canal a canal. */
const ramp = (ink: number[], paper: number[]) => ['r', 'g', 'b'].map((ch, i) => `${ch}='${ink[i]}+(${paper[i] - ink[i]})*val/255'`).join(':')

/** Ancho al que se trata: por tramos, para que la caché sirva a frames de tamaño parecido. */
export const bucket = (w: number) => Math.min(1920, Math.max(480, Math.ceil(w / 240) * 240))

function graph(t: Treat, w: number): string {
  const ink = hex(t.ink, '#141414')
  const paper = hex(t.paper, '#f4f3ef')
  switch (t.type) {
    case 'trama':
      // A media resolución y ampliada sin suavizar: la trama se ve de cerca y de lejos se lee como foto.
      if (t.ink || t.paper) {
        const pal = [ink, mix(ink, paper, 1 / 3), mix(ink, paper, 2 / 3), paper].map((c, i) => `color=c=${ffhex(c)}:s=2x2:d=1,format=rgb24[c${i}]`).join(';')
        return `${pal};[c0][c1][c2][c3]hstack=4,scale=16:16:flags=neighbor[pal];[0:v]scale=${w / 2}:-2:flags=area,format=gray,eq=contrast=1.1,format=rgb24[g];[g][pal]paletteuse=dither=bayer:bayer_scale=2,scale=${w}:-2:flags=neighbor`
      }
      return `[0:v]scale=${w / 2}:-2:flags=area,split[a][b];[a]palettegen=max_colors=16:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=2,scale=${w}:-2:flags=neighbor`
    case 'duotono':
      return `[0:v]scale=${w}:-2:flags=area,format=gray,eq=contrast=1.08,format=rgb24,lutrgb=${ramp(ink, paper)}`
    case 'mono':
      return `[0:v]scale=${w}:-2:flags=area,format=gray,eq=contrast=1.12,format=rgb24,lutrgb=${ramp(hex(t.ink, '#111111'), paper)}`
    case 'grano':
      return `[0:v]scale=${w}:-2:flags=area,eq=saturation=0.82:contrast=1.04,noise=alls=16:allf=u`
  }
}

function ffmpeg(input: Buffer, filter: string, png: boolean): Promise<Buffer> {
  // La trama va en PNG (pocos colores, comprime bien y el JPEG ensuciaría el punteado); lo demás, en JPEG.
  const enc = png ? ['-c:v', 'png', '-pix_fmt', 'pal8'] : ['-q:v', '3', '-c:v', 'mjpeg']
  return new Promise((ok, ko) => {
    const p = execFile('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-filter_complex', filter, '-frames:v', '1', ...enc, '-f', 'image2', 'pipe:1'], { encoding: 'buffer', maxBuffer: 40 * 1024 * 1024, timeout: 30_000 }, (e, out, err) => (e ? ko(new Error(String(err).slice(0, 300) || e.message)) : ok(out)))
    p.stdin!.end(input)
  })
}

/** La foto tratada (PNG la trama, JPEG lo demás), de la caché si ya se hizo. `key` identifica la foto de origen (su URL). */
export async function treated(key: string, load: () => Promise<Buffer>, t: Treat, w: number): Promise<{ buf: Buffer; type: string }> {
  const width = bucket(w)
  const png = t.type === 'trama'
  const type = png ? 'image/png' : 'image/jpeg'
  const file = `${CACHE}${createHash('sha1').update(JSON.stringify([key, t.type, t.ink ?? '', t.paper ?? '', width])).digest('hex').slice(0, 20)}.${png ? 'png' : 'jpg'}`
  if (existsSync(file)) return { buf: await readFile(file), type }
  const out = await ffmpeg(await load(), graph(t, width), png)
  await writeFile(file, out)
  return { buf: out, type }
}

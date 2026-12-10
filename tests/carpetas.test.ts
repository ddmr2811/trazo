import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { carpetas, CARPETAS } from '../server/carpetas.ts'

// PNG de 1×1 válido (lo lee ffmpeg para la hoja de contacto).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

let dir: string
let fs: ReturnType<typeof carpetas>
const get = (path: string) => fs.api.request(path)

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'trazo-carpetas-'))
  const raiz = join(dir, 'raiz')
  for (const d of ['marca/svg', 'cielos', 'mixta']) mkdirSync(join(raiz, d), { recursive: true })
  writeFileSync(join(dir, 'secreto.png'), PNG)
  writeFileSync(join(raiz, 'marca/svg/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>')
  writeFileSync(join(raiz, 'cielos/cielo.png'), PNG)
  symlinkSync(join(dir, 'secreto.png'), join(raiz, 'cielos/fuga.png'))
  writeFileSync(join(raiz, 'mixta/libre.png'), PNG)
  writeFileSync(join(raiz, 'mixta/ajena.png'), PNG)
  writeFileSync(join(raiz, 'mixta/nc.png'), PNG)
  writeFileSync(join(raiz, 'mixta/LICENCIA.json'), JSON.stringify({
    licencia: 'sin licencia', materia_prima: false,
    archivos: { 'libre.png': { licencia: 'CC0', materia_prima: true }, 'nc.png': { licencia: 'CC BY-NC 4.0', materia_prima: true } },
  }))
  mkdirSync(join(dir, 'fuera'))
  fs = carpetas({
    raices: [raiz],
    carpetas: [
      { id: 'marca', nombre: 'Marca', ruta: join(raiz, 'marca'), alias: ['kit de marca'], licencia: 'Propio', materia_prima: ['svg/'] },
      { id: 'cielos-atmosfera', nombre: 'Cielos', ruta: join(raiz, 'cielos'), alias: [], licencia: 'Sin licencia', materia_prima: [] },
      { id: 'mixta', nombre: 'Mixta', ruta: join(raiz, 'mixta'), alias: [], licencia: 'Sin licencia', materia_prima: [] },
      { id: 'fuera', nombre: 'Fuera', ruta: join(dir, 'fuera'), alias: [], licencia: 'Propio', materia_prima: ['x/'] },
    ],
  }, join(dir, 'cache'))
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('carpetas: solo lectura dentro de las raíces', () => {
  it('una carpeta del manifiesto fuera de las raíces no existe para Trazo', async () => {
    expect(fs.lista.map((c) => c.id)).not.toContain('fuera')
    expect((await get('/fuera/archivo/x/a.png')).status).toBe(404)
  })

  it('no sirve nada de fuera de la carpeta, ni con «..» codificado ni por un enlace simbólico', async () => {
    for (const p of ['/marca/archivo/..%2F..%2Fsecreto.png', '/marca/archivo/svg/%2E%2E/%2E%2E/%2E%2E/secreto.png', '/cielos-atmosfera/archivo/fuga.png']) {
      const r = await get(p)
      expect(r.status, p).toBeGreaterThanOrEqual(400)
      expect(r.status, p).not.toBe(200)
    }
    expect(await fs.resolverSrc('carpeta:cielos-atmosfera/fuga.png')).toMatchObject({ ok: false })
  })
})

describe('carpetas: licencias, cerrado por defecto', () => {
  it('sin licencia libre, el archivo existe pero responde 403', async () => {
    expect((await get('/cielos-atmosfera/archivo/cielo.png')).status).toBe(403)
    expect((await get('/mixta/archivo/ajena.png')).status).toBe(403)
  })

  it('el material propio se sirve tal cual', async () => {
    const r = await get('/marca/archivo/svg/logo.svg')
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('image/svg+xml')
  })

  it('LICENCIA.json abre un archivo con licencia libre, pero no uno con licencia no libre aunque diga materia_prima', async () => {
    expect((await get('/mixta/archivo/libre.png')).status).toBe(200)
    expect((await get('/mixta/archivo/nc.png')).status).toBe(403)
  })

  it('pedir materia prima de una carpeta sin licencia la deja en referencia, con aviso', async () => {
    const [a] = await fs.abrir([{ id: 'cielos-atmosfera', papel: 'materia_prima' }])
    expect(a.papel).toBe('referencia')
    expect(a.materia).toEqual([])
    expect(await fs.resolverSrc('carpeta:cielos-atmosfera/cielo.png')).toMatchObject({ ok: false })
    expect(await fs.resolverSrc('carpeta:marca/svg/logo.svg')).toMatchObject({ ok: true, src: expect.stringMatching(/^data:image\/svg\+xml;base64,/) })
  })
})

describe('carpetas: el encargo las nombra', () => {
  it('encuentra las carpetas nombradas en lenguaje natural, en orden y con el papel que permite su licencia', () => {
    expect(fs.detectar('Tarjetas 3x4 para anunciar Trazo en X, fondos de cielos atmósfera, con el kit de marca')).toEqual([
      { id: 'cielos-atmosfera', papel: 'referencia', comoFondo: true },
      { id: 'marca', papel: 'materia_prima', comoFondo: false },
    ])
    expect(fs.detectar('una web para un bar de marcas de cerveza')).toEqual([])
  })
})

describe('carpetas: hoja de contacto', () => {
  it('se genera una vez, se reutiliza y se rehace si cambia la carpeta', async () => {
    const [a] = await fs.abrir([{ id: 'mixta', papel: 'referencia' }])
    expect(a.lista).toEqual(['ajena.png', 'libre.png', 'nc.png'])
    expect(a.hoja && existsSync(a.hoja)).toBe(true)
    const t = statSync(a.hoja!).mtimeMs
    const [b] = await fs.abrir([{ id: 'mixta', papel: 'referencia' }])
    expect(b.hoja).toBe(a.hoja)
    expect(statSync(b.hoja!).mtimeMs).toBe(t)
    writeFileSync(join(dir, 'raiz/mixta/otra.png'), PNG)
    const [c] = await fs.abrir([{ id: 'mixta', papel: 'referencia' }])
    expect(c.hoja).not.toBe(a.hoja)
    expect(c.lista).toContain('otra.png')
  }, 60_000)
})

// La política real de un manifiesto propio (TRAZO_CARPETAS=ruta/al/carpetas.json), si lo hay.
describe.skipIf(!process.env.TRAZO_CARPETAS)('carpetas propias (TRAZO_CARPETAS)', () => {
  it('degradados-japoneses y cielos-atmosfera son solo referencia (403); el kit «dm» se sirve', async () => {
    expect((await CARPETAS.api.request('/degradados-japoneses/archivo/01.jpg')).status).toBe(403)
    expect((await CARPETAS.api.request('/cielos-atmosfera/archivo/cielo-purpura-siluetas-azotea.png')).status).toBe(403)
    expect((await CARPETAS.api.request('/kit-dm/archivo/archivos/svg/dm-aviso.svg')).status).toBe(200)
    expect((await CARPETAS.api.request('/kit-dm/archivo/aplicaciones/og-1200x630.png')).status).toBe(403)
  })

  it('el encargo de las tarjetas abre cielos como referencia y el kit como materia prima', () => {
    expect(CARPETAS.detectar('tarjetas 3x4 para anunciar Trazo en X, fondos de cielos-atmosfera, marca del kit dm').map((f) => [f.id, f.papel])).toEqual([
      ['cielos-atmosfera', 'referencia'],
      ['kit-dm', 'materia_prima'],
    ])
  })

  it('la frase natural «usa mis cielos y mi kit dm» abre las dos carpetas', () => {
    expect(CARPETAS.detectar('tarjetas 3x4 para anunciar Trazo en X: usa mis cielos y mi kit dm').map((f) => [f.id, f.papel])).toEqual([
      ['cielos-atmosfera', 'referencia'],
      ['kit-dm', 'materia_prima'],
    ])
  })
})

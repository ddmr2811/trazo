// Bancos de fotos con respuestas con la forma documentada de cada API (aún no hay claves para grabarlas en vivo).
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolvePhotos } from '../server/photos.ts'

const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')
const KEYS = { PEXELS_API_KEY: 'p', UNSPLASH_ACCESS_KEY: 'u', PIXABAY_API_KEY: 'x' }
let calls: string[] = []
let slow = ''

beforeEach(() => {
  calls = []
  slow = ''
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push(url)
    if (slow && url.includes(slow)) {
      // Un banco que no contesta: solo acaba cuando vence su tope de tiempo.
      return new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('tiempo agotado'))))
    }
    const json = (s: string) => new Response(s, { headers: { 'content-type': 'application/json' } })
    if (url.startsWith('https://api.pexels.com/v1/search')) return json(fx('pexels'))
    if (url.startsWith('https://api.unsplash.com/search/photos')) return json(fx('unsplash'))
    if (url.startsWith('https://api.unsplash.com/photos/')) return json('{}')
    if (url.startsWith('https://pixabay.com/api/')) return json(fx('pixabay'))
    if (url.startsWith('https://pixabay.com/get/')) return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg' } })
    if (url.startsWith('https://commons.wikimedia.org/')) return json('{"query":{"pages":{}}}')
    throw new Error(`fetch inesperado: ${url}`)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const k of Object.keys(KEYS)) delete process.env[k]
})

const op = (q: string) => ({ op: 'create', id: 'f', type: 'image', props: { src: `foto:${q}`, w: 720, h: 480 } }) as never
const dental = { sector: ['dental', 'dentist', 'clinic'] }
type Img = { props: { src: string; credit?: { source: string; author: string; license: string; link: string } } }

test('con las tres claves gana Pexels en el empate y la foto guarda su crédito', async () => {
  Object.assign(process.env, KEYS)
  const r = (await resolvePhotos(op('dentist chair one'), { ...dental, used: new Set() })) as unknown as Img
  expect(r.props.src).toContain('images.pexels.com/photos/3845810')
  expect(r.props.credit).toEqual({ source: 'Pexels', author: 'Ana Pérez', license: 'Licencia de Pexels', link: 'https://www.pexels.com/photo/dentist-chair-3845810/', authorLink: 'https://www.pexels.com/@ana-perez' })
  expect(calls.some((u) => u.includes('/download'))).toBe(false)
})

test('si la de Pexels ya la usa otra variante, sale la de Unsplash, con su crédito y el aviso de descarga', async () => {
  Object.assign(process.env, KEYS)
  const used = new Set(['https://images.pexels.com/photos/3845810/pexels-photo-3845810.jpeg?auto=compress&cs=tinysrgb&w=1440'])
  const r = (await resolvePhotos(op('dentist chair two'), { ...dental, used })) as unknown as Img
  expect(r.props.src).toContain('images.unsplash.com/photo-1606811841689')
  expect(r.props.credit).toMatchObject({ source: 'Unsplash', author: 'Marta Ruiz', link: 'https://unsplash.com/photos/aB3dEf?utm_source=trazo&utm_medium=referral' })
  await new Promise((r) => setTimeout(r, 0))
  expect(calls).toContain('https://api.unsplash.com/photos/aB3dEf/download?ixid=abc')
})

test('la de Pixabay se descarga y va incrustada (no se enlaza su URL)', async () => {
  process.env.PIXABAY_API_KEY = 'x'
  const r = (await resolvePhotos(op('dentist chair three'), { ...dental, used: new Set() })) as unknown as Img
  expect(r.props.src).toMatch(/^data:image\/jpeg;base64,/)
  expect(calls).toContain('https://pixabay.com/get/g4f1_960.jpg')
  expect(r.props.credit).toMatchObject({ source: 'Pixabay', author: 'dentalpix', link: 'https://pixabay.com/photos/dentist-dental-clinic-4280421/' })
})

test('sin claves solo se busca en Commons', async () => {
  await resolvePhotos(op('dentist chair four'), { ...dental })
  expect(calls.length).toBeGreaterThan(0)
  expect(calls.every((u) => u.startsWith('https://commons.wikimedia.org/') || u.startsWith('https://picsum.photos'))).toBe(true)
})

test('si Unsplash da 429 se sigue con los demás sin error y se deja en pausa', async () => {
  process.env.UNSPLASH_ACCESS_KEY = 'u'
  slow = ''
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = String(input)
    calls.push(url)
    if (url.startsWith('https://api.unsplash.com/')) return new Response('Rate Limit Exceeded', { status: 429 })
    return new Response('{"query":{"pages":{}}}', { headers: { 'content-type': 'application/json' } })
  })
  const r = (await resolvePhotos(op('dentist chair six'), { ...dental, used: new Set() })) as unknown as Img
  expect(r.props.src).toBeTruthy()
  calls = []
  await resolvePhotos(op('dentist chair seven'), { ...dental, used: new Set() })
  expect(calls.some((u) => u.startsWith('https://api.unsplash.com/'))).toBe(false)
})

test('un banco que no contesta no frena a los demás más de su tope de 3 s', async () => {
  Object.assign(process.env, KEYS)
  slow = 'api.pexels.com'
  const t0 = Date.now()
  const r = (await resolvePhotos(op('dentist chair five'), { ...dental, used: new Set() })) as unknown as Img
  expect(Date.now() - t0).toBeLessThan(4000)
  expect(['Unsplash', 'Pixabay']).toContain(r.props.credit?.source) // Unsplash puede seguir en pausa por la prueba anterior
}, 10000)

// Prueba real con navegador: servidores locales en puertos efímeros y Playwright de verdad. «localhost» hace de web
// pública; 127.0.0.1 es la red interna. Las capturas van a una carpeta temporal.
import { createServer, type Server } from 'node:http'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'

const DATA = mkdtempSync(join(tmpdir(), 'trazo-pd-'))
process.env.TRAZO_DATA = DATA
const { abrirPorDentro } = await import('../server/por-dentro.ts')
const { privateIp } = await import('../server/red.ts')

const pedidas: string[] = []
const abrir = (fn: (url: string, res: import('node:http').ServerResponse) => void) => new Promise<{ s: Server; port: number }>((ok) => {
  const s = createServer((req, res) => { pedidas.push(`${req.headers.host}${req.url}`); fn(req.url!, res) }).listen(0, '127.0.0.1', () => ok({ s, port: (s.address() as { port: number }).port }))
})
const html = (res: import('node:http').ServerResponse) => res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>t</title><h1>Hola</h1>')
let interno: { s: Server; port: number }, publico: { s: Server; port: number }, vetado: { s: Server; port: number }
beforeAll(async () => {
  interno = await abrir((_, res) => html(res))
  vetado = await abrir((u, res) => (u === '/robots.txt' ? res.writeHead(200).end('User-agent: *\nDisallow: /\n') : html(res)))
  publico = await abrir((u, res) => {
    if (u === '/al-interno') return res.writeHead(302, { location: `http://127.0.0.1:${interno.port}/secreto` }).end()
    if (u === '/al-vetado') return res.writeHead(302, { location: `http://localhost:${vetado.port}/` }).end()
    if (u === '/salta') return res.writeHead(302, { location: '/bien' }).end()
    if (u === '/bien') return html(res)
    res.writeHead(404).end()
  })
})
afterAll(() => { for (const x of [interno, publico, vetado]) x.s.close(); rmSync(DATA, { recursive: true, force: true }) })

// La comprobación de red real (privateIp), salvo «localhost», que aquí hace de web pública (y acepta http).
const deps = {
  safe: async (u: string) => { const h = new URL(u).hostname.replace(/^\[|\]$/g, ''); if (h !== 'localhost' && privateIp(h)) throw new Error('host no permitido') },
  robots: async (u: string) => { const r = await fetch(u); return r.ok ? r.text() : null },
  clasificar: null,
  paginas: 0,
}
const capturas = () => (existsSync(join(DATA, 'por-dentro')) ? readdirSync(join(DATA, 'por-dentro'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.jpg')) : [])

test('Una redirección 302 a la red interna se bloquea: no se abre ni se guarda captura', { timeout: 60000 }, async () => {
  await expect(abrirPorDentro(`http://localhost:${publico.port}/al-interno`, deps)).rejects.toThrow()
  expect(pedidas.filter((p) => p.startsWith('127.0.0.1'))).toEqual([])
  expect(capturas()).toEqual([])
})

test('Una redirección a un dominio cuyo robots.txt dice «Disallow: /» no se abre ni se captura', { timeout: 60000 }, async () => {
  await expect(abrirPorDentro(`http://localhost:${publico.port}/al-vetado`, deps)).rejects.toThrow('robots.txt')
  expect(pedidas).not.toContain(`localhost:${vetado.port}/`)
  expect(capturas()).toEqual([])
})

test('Una redirección dentro de la web pública se sigue y se captura la portada', { timeout: 60000 }, async () => {
  const r = await abrirPorDentro(`http://localhost:${publico.port}/salta`, deps)
  expect(r.capturas.map((c) => c.label)).toEqual(['portada'])
  expect(existsSync(r.capturas[0].file)).toBe(true)
})

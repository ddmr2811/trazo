import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, expect, test } from 'vitest'
import { chatear, elegirModelo, leerProveedores, publico } from '../server/proveedores.ts'
import { modeloVigente } from '../src/modelos.ts'

const abiertos: ReturnType<typeof createServer>[] = []
/** Un servidor HTTP local que hace de proveedor (o de proxy): la frontera de red de verdad, sin simular fetch. */
async function servidor(fn: (req: IncomingMessage, res: ServerResponse) => void) {
  const s = createServer(fn)
  abiertos.push(s)
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`
}
afterAll(() => abiertos.forEach((s) => s.closeAllConnections() || s.close()))

const respuesta = (text: string) => JSON.stringify({ choices: [{ message: { content: text } }] })
const mensajes = [{ role: 'user', content: 'Hola' }]

test('Gemini solo entra con clave y modelos; sin modelo pedido va el de Claude', () => {
  expect(leerProveedores({ GEMINI_API_KEY: 'k' }).map((p) => p.id)).toEqual(['claude'])
  const provs = leerProveedores({ TRAZO_MODEL: 'claude-a', TRAZO_MODELS: 'claude-b, claude-a', GEMINI_API_KEY: 'k', GEMINI_MODELS: 'gemini-x' })
  expect(provs.map((p) => [p.id, p.modelos])).toEqual([['claude', ['claude-a', 'claude-b']], ['gemini', ['gemini-x']]])
  expect(elegirModelo(provs)?.model).toBe('claude-a')
  expect(elegirModelo(provs, 'gemini-x')?.prov.id).toBe('gemini')
  expect(elegirModelo(provs, 'otro')).toBeNull()
})

test('chat: cada modelo va a su proveedor y vuelve su texto', async () => {
  const url = await servidor((req, res) => {
    let b = ''
    req.on('data', (c) => (b += c)).on('end', () => res.end(respuesta(`${req.headers.authorization} ${JSON.parse(b).model}`)))
  })
  const provs = leerProveedores({ CLIPROXY_URL: `${url}/`, CLIPROXY_API_KEY: 'kc', TRAZO_MODEL: 'claude-a', GEMINI_API_KEY: 'kg', GEMINI_MODELS: 'gemini-x', GEMINI_URL: url })
  expect((await chatear(provs, { messages: mensajes })).json).toMatchObject({ proveedor: 'claude', text: 'Bearer kc claude-a' })
  expect((await chatear(provs, { model: 'gemini-x', messages: mensajes })).json).toMatchObject({ proveedor: 'gemini', text: 'Bearer kg gemini-x' })
})

test('chat: si el proveedor no responde a tiempo, 504 con un mensaje claro', async () => {
  const url = await servidor(() => {}) // nunca contesta
  const r = await chatear(leerProveedores({ CLIPROXY_URL: url, CLIPROXY_API_KEY: 'k' }), { messages: mensajes }, 200)
  expect(r.status).toBe(504)
  expect(r.json).toHaveProperty('error')
})

test('chat: un error del proveedor sale como 502 con su motivo y sin la clave', async () => {
  const url = await servidor((req, res) => { res.statusCode = 401; res.end(JSON.stringify({ error: { message: `clave no válida: ${req.headers.authorization}` } })) })
  const r = await chatear(leerProveedores({ CLIPROXY_URL: url, CLIPROXY_API_KEY: 'secreta-123' }), { messages: mensajes })
  expect(r.status).toBe(502)
  expect(JSON.stringify(r.json)).toContain('401')
  expect(JSON.stringify(r.json)).not.toContain('secreta-123')
})

test('Gemini sale por su proxy (GEMINI_PROXY) y Claude no', async () => {
  const vistos: string[] = []
  const directo = await servidor((_req, res) => res.end(respuesta('directo')))
  const proxy = await servidor((req, res) => { vistos.push(req.url ?? ''); res.end(respuesta('por el proxy')) })
  const provs = leerProveedores({ CLIPROXY_URL: directo, CLIPROXY_API_KEY: 'k', GEMINI_API_KEY: 'k', GEMINI_MODELS: 'gemini-x', GEMINI_URL: 'http://gemini.invalid/v1', GEMINI_PROXY: proxy })
  expect((await chatear(provs, { model: 'gemini-x', messages: mensajes })).json).toMatchObject({ text: 'por el proxy' })
  expect(vistos).toEqual(['http://gemini.invalid/v1/chat/completions'])
  expect((await chatear(provs, { messages: mensajes })).json).toMatchObject({ text: 'directo' })
})

test('Un modelo guardado que el .env ya no trae no se envía: va el de por defecto y no da 400', () => {
  const provs = leerProveedores({ TRAZO_MODEL: 'claude-a', GEMINI_API_KEY: 'k', GEMINI_MODELS: 'gemini-nuevo' })
  expect(elegirModelo(provs, 'gemini-viejo')).toBeNull() // lo que pasaba: 400
  const m = modeloVigente('gemini-viejo', publico(provs))
  expect(elegirModelo(provs, m)?.model).toBe('claude-a')
  expect(modeloVigente('gemini-nuevo', publico(provs))).toBe('gemini-nuevo')
})

// Proveedor de imágenes generadas, por .env. Sin configurar, Trazo no genera imágenes (pone marcadores lisos).
// - «openai»: cualquier /images/generations con formato OpenAI (b64_json). Por defecto, el mismo proxy de los modelos de
//   texto (CLIPROXY_URL y su clave); TRAZO_IMG_URL y TRAZO_IMG_KEY lo cambian. Modelo: TRAZO_IMG_MODEL.
// - «gemini»: la API nativa de Gemini (generateContent con salida de imagen), con GEMINI_API_KEY, GEMINI_PROXY y
//   TRAZO_IMG_MODEL. Necesita una clave con facturación: la gratuita tiene cuota 0 para imágenes.
// - «antigravity»: la suscripción de Google por el binario oficial de Antigravity (server/antigravity.ts).
// TRAZO_IMG_PROVEEDOR elige uno o varios en orden («antigravity,openai»: si el primero falla, el segundo); openai por
// defecto si hay modelo. La dirección y la clave nunca salen del servidor.
import { ProxyAgent, fetch as proxyFetch } from 'undici'
import { proveedorAntigravity } from './antigravity.ts'

export interface Imagen { buf: Buffer; mime: string; modelo: string; proveedor: string; costeUsd: number | null; ms: number }
export interface ProveedorImg { id: string; modelo: string; generar: (prompt: string, opts?: { signal?: AbortSignal }) => Promise<Imagen> }

export class ErrorImg extends Error {
  status: number
  constructor(msg: string, status: number) { super(msg); this.status = status }
}

/** El proveedor (o la cadena de proveedores, en orden: si uno falla, el siguiente) de TRAZO_IMG_PROVEEDOR. */
export function proveedorImagenes(env: Record<string, string | undefined> = process.env): ProveedorImg | null {
  const tipos = (env.TRAZO_IMG_PROVEEDOR || (env.TRAZO_IMG_MODEL ? 'openai' : '')).split(/[\s,]+/).filter(Boolean)
  const lista = tipos.map((t) => uno(t, env)).filter((p): p is ProveedorImg => !!p)
  if (lista.length <= 1) return lista[0] ?? null
  return {
    id: lista.map((p) => p.id).join('+'),
    modelo: lista.map((p) => p.modelo).join(' / '),
    generar: async (prompt, opts) => {
      let ultimo: unknown
      for (const p of lista) {
        try { return await p.generar(prompt, opts) } catch (e) { ultimo = e; console.warn(`imágenes: ${p.id} falla (${(e as Error).message}); pruebo el siguiente`) }
      }
      throw ultimo
    },
  }
}

function uno(tipo: string, env: Record<string, string | undefined>): ProveedorImg | null {
  if (tipo === 'antigravity') return proveedorAntigravity(env)
  const modelo = env.TRAZO_IMG_MODEL
  if (!modelo) return null
  if (tipo === 'openai') {
    const url = (env.TRAZO_IMG_URL || env.CLIPROXY_URL || '').replace(/\/+$/, '')
    const key = env.TRAZO_IMG_KEY || env.CLIPROXY_API_KEY || ''
    if (!url) return null
    return {
      id: 'openai',
      modelo,
      generar: async (prompt, opts = {}) => {
        const t0 = Date.now()
        const res = await fetch(`${url}/images/generations`, { method: 'POST', signal: opts.signal ?? AbortSignal.timeout(180_000), headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) }, body: JSON.stringify({ model: modelo, prompt, n: 1, size: env.TRAZO_IMG_SIZE || '2048x2048', response_format: 'b64_json' }) })
        const txt = await res.text()
        if (!res.ok) throw new ErrorImg(`imágenes: ${res.status} ${(key ? txt.split(key).join('…') : txt).slice(0, 200)}`, res.status)
        const j = JSON.parse(txt) as { data?: { b64_json?: string }[]; usage?: { cost_in_usd_ticks?: number } }
        const b64 = j.data?.[0]?.b64_json
        if (!b64) throw new ErrorImg('imágenes: respuesta sin imagen', 502)
        const buf = Buffer.from(b64, 'base64')
        // xAI cuenta el coste en «ticks» de 1e-10 USD.
        const ticks = j.usage?.cost_in_usd_ticks
        return { buf, mime: buf[0] === 0x89 ? 'image/png' : 'image/jpeg', modelo, proveedor: 'openai', costeUsd: typeof ticks === 'number' ? ticks / 1e10 : null, ms: Date.now() - t0 }
      },
    }
  }
  if (tipo === 'gemini') {
    const key = env.GEMINI_API_KEY
    if (!key) return null
    const agent = env.GEMINI_PROXY ? new ProxyAgent(env.GEMINI_PROXY) : undefined
    return {
      id: 'gemini',
      modelo,
      generar: async (prompt, opts = {}) => {
        const t0 = Date.now()
        const init = { method: 'POST', signal: opts.signal ?? AbortSignal.timeout(180_000), headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'] } }) }
        const u = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`
        const res = (agent ? await proxyFetch(u, { ...init, dispatcher: agent }) : await fetch(u, init)) as Response
        const txt = await res.text()
        if (!res.ok) throw new ErrorImg(`imágenes: ${res.status} ${txt.split(key).join('…').slice(0, 200)}`, res.status)
        const j = JSON.parse(txt) as { candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[] }
        const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData
        if (!part) throw new ErrorImg('imágenes: respuesta sin imagen', 502)
        return { buf: Buffer.from(part.data, 'base64'), mime: part.mimeType, modelo, proveedor: 'gemini', costeUsd: null, ms: Date.now() - t0 }
      },
    }
  }
  return null
}

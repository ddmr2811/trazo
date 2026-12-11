// Proveedores de IA, todos por .env y con API compatible con OpenAI (/chat/completions). Claude (CLIPROXY_URL, con
// CLIProxyAPI, OpenRouter o un proxy propio) es el de siempre y va por defecto; Gemini entra solo con su clave y sus
// modelos, por la API compatible de Google y, si hace falta, por un proxy HTTP suyo (GEMINI_PROXY).
import { ProxyAgent, fetch as proxyFetch } from 'undici'

export type Proveedor = { id: 'claude' | 'gemini'; nombre: string; url: string; key: string; modelos: string[]; proxy: string | null }

const lista = (s?: string) => (s ?? '').split(/[\s,]+/).filter(Boolean)
const sinBarra = (u: string) => u.replace(/\/+$/, '')

export function leerProveedores(env: Record<string, string | undefined> = process.env): Proveedor[] {
  const out: Proveedor[] = [{
    id: 'claude',
    nombre: 'Claude',
    url: sinBarra(env.CLIPROXY_URL ?? 'http://127.0.0.1:8317/v1'),
    key: env.CLIPROXY_API_KEY ?? '',
    modelos: [...new Set([env.TRAZO_MODEL || 'claude-opus-5-5', ...lista(env.TRAZO_MODELS)])],
    proxy: null,
  }]
  if (env.GEMINI_API_KEY && lista(env.GEMINI_MODELS).length) {
    out.push({ id: 'gemini', nombre: 'Gemini', url: sinBarra(env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta/openai'), key: env.GEMINI_API_KEY, modelos: lista(env.GEMINI_MODELS), proxy: env.GEMINI_PROXY || null })
  }
  return out
}

/** El proveedor de un modelo; sin modelo, el primero de Claude. Un modelo que no está configurado no vale. */
export function elegirModelo(provs: Proveedor[], model?: string | null): { prov: Proveedor; model: string } | null {
  if (!model) return { prov: provs[0], model: provs[0].modelos[0] }
  const prov = provs.find((p) => p.modelos.includes(model))
  return prov ? { prov, model } : null
}

/** Lo que se puede enseñar de la configuración (nunca la clave ni la dirección del proxy). */
export const publico = (provs: Proveedor[]) => provs.map((p) => ({ id: p.id, nombre: p.nombre, modelos: p.modelos, clave: !!p.key, proxy: !!p.proxy }))

export class ErrorIA extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

const agentes = new Map<string, ProxyAgent>()
/** POST /chat/completions al proveedor. El tiempo máximo cuenta hasta que llegan las cabeceras: una respuesta en
 * streaming puede seguir lo que haga falta después. Lanza ErrorIA (504 si se agota el tiempo, 502 si no conecta). */
export async function completar(p: Proveedor, body: object, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<Response> {
  const ctrl = new AbortController()
  const timeoutMs = opts.timeoutMs ?? 60_000
  const timer = setTimeout(() => ctrl.abort(new ErrorIA(`${p.nombre} no responde en ${Math.round(timeoutMs / 1000)} s`, 504)), timeoutMs)
  const parar = () => ctrl.abort(opts.signal?.reason)
  opts.signal?.addEventListener('abort', parar, { once: true })
  const init = { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` }, body: JSON.stringify(body) }
  try {
    if (!p.proxy) return await fetch(`${p.url}/chat/completions`, init)
    if (!agentes.has(p.proxy)) agentes.set(p.proxy, new ProxyAgent(p.proxy))
    return (await proxyFetch(`${p.url}/chat/completions`, { ...init, dispatcher: agentes.get(p.proxy) })) as unknown as Response
  } catch (e) {
    opts.signal?.removeEventListener('abort', parar)
    if (ctrl.signal.reason instanceof ErrorIA) throw ctrl.signal.reason
    if (opts.signal?.aborted) throw e
    throw new ErrorIA(`No se pudo hablar con ${p.nombre}: ${(e as Error).cause instanceof Error ? ((e as Error).cause as Error).message : (e as Error).message}`, 502)
  } finally {
    // La escucha de opts.signal se queda: si quien pidió se va a mitad del streaming, también se corta el cuerpo.
    clearTimeout(timer)
  }
}

/** El mensaje de error de una respuesta que no es 2xx, corto y sin la clave. */
export async function errorDe(p: Proveedor, res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  let msg = ''
  try { const j = JSON.parse(text); msg = String((Array.isArray(j) ? j[0] : j)?.error?.message ?? '') } catch { msg = text }
  return `${p.nombre} respondió ${res.status}${msg ? `: ${(p.key ? msg.split(p.key).join('…') : msg).slice(0, 300)}` : ''}`
}

/** Una respuesta entera, sin streaming (para /api/chat). */
export async function chatear(provs: Proveedor[], req: { model?: string; messages: { role: string; content: string }[] }, timeoutMs?: number) {
  const elegido = elegirModelo(provs, req.model)
  if (!elegido) return { status: 400, json: { error: `Modelo no configurado: ${req.model}` } }
  const { prov, model } = elegido
  if (!prov.key) return { status: 500, json: { error: `Falta la clave de ${prov.nombre} en el .env del servidor` } }
  const t0 = Date.now()
  try {
    const res = await completar(prov, { model, max_tokens: 2000, messages: req.messages }, { timeoutMs })
    if (!res.ok) return { status: 502, json: { error: await errorDe(prov, res), proveedor: prov.id, model } }
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    return { status: 200, json: { proveedor: prov.id, model, text: j.choices?.[0]?.message?.content ?? '', ms: Date.now() - t0 } }
  } catch (e) {
    return { status: e instanceof ErrorIA ? e.status : 502, json: { error: (e as Error).message, proveedor: prov.id, model } }
  }
}

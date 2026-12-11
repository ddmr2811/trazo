// Imágenes con la suscripción de Google por Antigravity: Trazo lanza el binario oficial «antigravity acp» (Agent Client
// Protocol, JSON-RPC por stdio) con una carpeta de sesión PROPIA de Trazo (en la que el dueño inició sesión una vez), le
// pide una imagen y recoge el archivo que deja su subagente de imágenes. Solo se aprueba ese subagente y la lectura de
// archivos: ni comandos ni escrituras. Trazo no lee credenciales: solo las imágenes de la carpeta de la sesión.
// .env: TRAZO_AGY_BIN (el binario), TRAZO_AGY_DIR (la carpeta de la sesión), TRAZO_AGY_APPDATA (subcarpeta de datos,
// por defecto «trazo-acp») y, si hace falta, TRAZO_AGY_PROXY (proxy HTTP local para la salida a internet).
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import type { Imagen, ProveedorImg } from './imagenes.ts'

/** El permiso que se concede: el subagente de imágenes y leer archivos; todo lo demás, no. */
export function permiso(tool: { kind?: string; rawInput?: Record<string, unknown> }, options: { optionId: string; kind: string }[]): string | null {
  const imagen = String(tool.rawInput?.TypeName ?? '') === 'image-generator'
  const ok = imagen || tool.kind === 'read'
  const opt = options.find((o) => (ok ? /^allow/.test(o.kind) : /^reject/.test(o.kind)))
  return opt?.optionId ?? null
}

/** La imagen más reciente que dejó la sesión en su carpeta (solo imágenes, solo de esa sesión). */
export function imagenDeSesion(carpeta: string): string | null {
  let fs: string[]
  try { fs = readdirSync(carpeta) } catch { return null }
  const imgs = fs.filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => ({ f: join(carpeta, f), t: statSync(join(carpeta, f)).mtimeMs })).sort((a, z) => z.t - a.t)
  return imgs[0]?.f ?? null
}

const PEDIDO = (prompt: string) => `Genera exactamente UNA imagen con tu subagente de generación de imágenes a partir de esta descripción. No ejecutes comandos, no conviertas ni copies archivos y no hagas nada más: en cuanto la imagen esté generada, termina con una sola frase.

Descripción: ${prompt}`

let activas = 0
const cola: (() => void)[] = []
const turno = async () => { if (activas >= Number(process.env.TRAZO_AGY_PARALELO || 2)) await new Promise<void>((r) => cola.push(r)); activas++ }
const libre = () => { activas--; cola.shift()?.() }

export function proveedorAntigravity(env: Record<string, string | undefined> = process.env): ProveedorImg | null {
  const bin = env.TRAZO_AGY_BIN, dir = env.TRAZO_AGY_DIR
  if (!bin || !dir) return null
  const appdata = env.TRAZO_AGY_APPDATA || 'trazo-acp'
  const proxy = env.TRAZO_AGY_PROXY
  const modelo = 'Google (Antigravity)'
  return {
    id: 'antigravity',
    modelo,
    generar: async (prompt) => {
      await turno()
      const t0 = Date.now()
      const cwd = mkdtempSync(join(tmpdir(), 'trazo-agy-'))
      const p = spawn(bin, ['acp', '--gemini-dir', dir, '--app-data-dir', appdata], { cwd, env: { ...process.env, ...(proxy && { HTTPS_PROXY: proxy, HTTP_PROXY: proxy }) }, stdio: ['pipe', 'pipe', 'ignore'] })
      try {
        let id = 0, buf = ''
        const pend = new Map<number, { ok: (v: unknown) => void; ko: (e: Error) => void }>()
        const send = (o: object) => p.stdin.write(`${JSON.stringify(o)}\n`)
        const call = (method: string, params: object) => new Promise<any>((ok, ko) => { const i = ++id; pend.set(i, { ok, ko }); send({ jsonrpc: '2.0', id: i, method, params }) })
        const corta = (msg: string) => () => { for (const h of pend.values()) h.ko(new Error(msg)); pend.clear() }
        p.on('exit', corta('antigravity se ha cerrado'))
        p.on('error', (e) => corta(`antigravity no arranca: ${e.message}`)())
        p.stdout.on('data', (d) => {
          buf += d
          for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
            const line = buf.slice(0, i).trim()
            buf = buf.slice(i + 1)
            if (!line) continue
            let m: any
            try { m = JSON.parse(line) } catch { continue }
            if (m.id != null && pend.has(m.id) && (m.result !== undefined || m.error)) { const h = pend.get(m.id)!; pend.delete(m.id); if (m.error) h.ko(new Error(`antigravity: ${m.error.message ?? JSON.stringify(m.error)}`)); else h.ok(m.result); continue }
            if (m.method === 'session/request_permission') send({ jsonrpc: '2.0', id: m.id, result: { outcome: ((o) => (o ? { outcome: 'selected', optionId: o } : { outcome: 'cancelled' }))(permiso(m.params?.toolCall ?? {}, m.params?.options ?? [])) } })
            else if (m.id != null && m.method) send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Trazo no lo permite' } })
          }
        })
        const tope = new Promise<never>((_, ko) => setTimeout(() => ko(new Error('antigravity: más de 4 minutos sin imagen')), 240_000))
        const hecho = (async () => {
          await call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } })
          const s = await call('session/new', { cwd, mcpServers: [] })
          const r = await call('session/prompt', { sessionId: s.sessionId, prompt: [{ type: 'text', text: PEDIDO(prompt) }] })
          return { sessionId: String(s.sessionId), stop: r?.stopReason }
        })()
        const { sessionId } = await Promise.race([hecho, tope])
        // La imagen, en la carpeta de esa sesión (comprobado con realpath: nada fuera de ella).
        const carpeta = join(dir, appdata, 'brain', sessionId.replace(/[^\w-]/g, ''))
        const f = imagenDeSesion(carpeta)
        if (!f || !realpathSync(f).startsWith(realpathSync(carpeta) + sep)) throw new Error('antigravity: la sesión terminó sin imagen')
        const buf2 = readFileSync(f)
        const img: Imagen = { buf: buf2, mime: /\.png$/i.test(f) ? 'image/png' : 'image/jpeg', modelo, proveedor: 'antigravity', costeUsd: 0, ms: Date.now() - t0 }
        return img
      } finally {
        p.kill()
        rmSync(cwd, { recursive: true, force: true })
        libre()
      }
    },
  }
}

// Imágenes con la suscripción de Google por Antigravity: Trazo lanza el binario oficial «antigravity acp» (Agent Client
// Protocol, JSON-RPC por stdio) con una carpeta de sesión PROPIA de Trazo (en la que el dueño inició sesión una vez), le
// pide una imagen y recoge el archivo que deja su subagente de imágenes. Solo se aprueba ese subagente y leer las
// imágenes que deja en la carpeta de la sesión: ni otras lecturas, ni comandos, ni escrituras. Trazo no lee credenciales: solo las imágenes de la carpeta de la sesión.
// .env: TRAZO_AGY_BIN (el binario), TRAZO_AGY_DIR (la carpeta de la sesión), TRAZO_AGY_APPDATA (subcarpeta de datos,
// por defecto «trazo-acp») y, si hace falta, TRAZO_AGY_PROXY (proxy HTTP local para la salida a internet).
// Corre aislado con bubblewrap (argsCaja): solo ve su binario, su carpeta de sesión y una carpeta temporal vacía.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import type { Imagen, ProveedorImg } from './imagenes.ts'

/** ¿Es una imagen de la carpeta de imágenes de la sesión (brain)? Con realpath: ni «..» ni enlaces que salgan de ella. */
export function imagenDeBrain(ruta: unknown, brain: string | null): boolean {
  if (!brain || typeof ruta !== 'string' || !/\.(jpe?g|png|webp)$/i.test(ruta)) return false
  try { return realpathSync(ruta).startsWith(realpathSync(brain) + sep) && /\.(jpe?g|png|webp)$/i.test(realpathSync(ruta)) } catch { return false }
}

/** El permiso que se concede: el subagente de imágenes y leer una imagen que él mismo ha dejado en la carpeta de la
 * sesión (brain); nada más. Leer cualquier otra cosa (la sesión de Google, /proc, el resto de la caja), comandos o
 * escrituras, no: un encargo con texto ajeno (una web de referencia) podría pedírselo. */
export function permiso(tool: { kind?: string; rawInput?: Record<string, unknown>; locations?: { path?: string }[] }, options: { optionId: string; kind: string }[], brain: string | null = null): string | null {
  const imagen = String(tool.rawInput?.TypeName ?? '') === 'image-generator'
  const ruta = tool.rawInput?.Path ?? tool.rawInput?.path ?? tool.rawInput?.AbsolutePath ?? tool.locations?.[0]?.path
  const ok = imagen || (tool.kind === 'read' && imagenDeBrain(ruta, brain))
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

/** Lo único que ve el proceso de Antigravity dentro de su caja (bubblewrap): el sistema en solo lectura, su binario, la
 * carpeta de su sesión y una carpeta temporal vacía de trabajo. Nada más de /home, ni /var, ni /opt, ni /srv: ni el .env
 * de Trazo, ni otras claves, ni la sesión de otros programas. La red se comparte (sale por el proxy local).
 * El entorno, limpio: ni una variable del servidor (sus claves) pasa dentro. */
export function argsCaja(o: { bin: string; dir: string; cwd: string; proxy?: string; etc?: string[] }): string[] {
  const etc = (o.etc ?? ['/etc/resolv.conf', '/etc/hosts', '/etc/nsswitch.conf', '/etc/ssl', '/etc/ca-certificates', '/etc/pki', '/etc/passwd', '/etc/group', '/etc/localtime']).filter((e) => existsSync(e))
  return [
    '--die-with-parent', '--new-session', '--unshare-pid', '--unshare-ipc', '--clearenv',
    '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/sbin', '/sbin',
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/home', '--tmpfs', '/run',
    ...etc.flatMap((e) => ['--ro-bind', e, e]),
    '--ro-bind', dirname(o.bin), dirname(o.bin),
    '--bind', o.dir, o.dir,
    '--bind', o.cwd, o.cwd, '--chdir', o.cwd,
    '--setenv', 'HOME', o.cwd, '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'TMPDIR', o.cwd,
    ...(o.proxy ? ['--setenv', 'HTTPS_PROXY', o.proxy, '--setenv', 'HTTP_PROXY', o.proxy] : []),
    '--',
  ]
}
const BWRAP = ['/usr/bin/bwrap', '/bin/bwrap'].find((b) => existsSync(b)) ?? null

const PEDIDO = (prompt: string) => `Genera exactamente UNA imagen con tu subagente de generación de imágenes a partir de esta descripción. No ejecutes comandos, no conviertas ni copies archivos y no hagas nada más: en cuanto la imagen esté generada, termina con una sola frase.

Descripción: ${prompt}`

let activas = 0
const cola: (() => void)[] = []
const turno = async (max: number) => { while (activas >= max) await new Promise<void>((r) => cola.push(r)); activas++ }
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
      await turno(Math.max(1, Number(env.TRAZO_AGY_PARALELO) || 2))
      const t0 = Date.now()
      const cwd = mkdtempSync(join(tmpdir(), 'trazo-agy-'))
      // Dentro de una caja de bubblewrap (TRAZO_AGY_CAJA=0 la quita, a riesgo de quien lo pida); sin bubblewrap, no arranca.
      const acp = ['acp', '--gemini-dir', dir, '--app-data-dir', appdata]
      const caja = env.TRAZO_AGY_CAJA !== '0'
      if (caja && !BWRAP) { rmSync(cwd, { recursive: true, force: true }); libre(); throw new Error('antigravity: hace falta bubblewrap (bwrap) para aislarlo') }
      const p = caja
        ? spawn(BWRAP!, [...argsCaja({ bin, dir, cwd, proxy }), bin, ...acp], { cwd, env: {}, stdio: ['pipe', 'pipe', 'ignore'] })
        : spawn(bin, acp, { cwd, env: { PATH: '/usr/bin:/bin', HOME: cwd, LANG: 'C.UTF-8', ...(proxy && { HTTPS_PROXY: proxy, HTTP_PROXY: proxy }) }, stdio: ['pipe', 'pipe', 'ignore'] })
      let reloj: ReturnType<typeof setTimeout> | undefined
      try {
        let id = 0, buf = ''
        const pend = new Map<number, { ok: (v: unknown) => void; ko: (e: Error) => void }>()
        const send = (o: object) => { if (p.stdin.writable) p.stdin.write(`${JSON.stringify(o)}\n`) }
        const call = (method: string, params: object) => new Promise<any>((ok, ko) => { const i = ++id; pend.set(i, { ok, ko }); send({ jsonrpc: '2.0', id: i, method, params }) })
        const corta = (msg: string) => () => { for (const h of pend.values()) h.ko(new Error(msg)); pend.clear() }
        p.on('exit', corta('antigravity se ha cerrado'))
        p.on('error', (e) => corta(`antigravity no arranca: ${e.message}`)())
        // Si el proceso muere antes de leer (EPIPE), el error va a esta imagen (y al siguiente proveedor), no al servidor.
        p.stdin.on('error', (e) => corta(`antigravity stdin: ${e.message}`)())
        p.stdout.on('data', (d) => {
          buf += d
          for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
            const line = buf.slice(0, i).trim()
            buf = buf.slice(i + 1)
            if (!line) continue
            let m: any
            try { m = JSON.parse(line) } catch { continue }
            if (m.id != null && pend.has(m.id) && (m.result !== undefined || m.error)) { const h = pend.get(m.id)!; pend.delete(m.id); if (m.error) h.ko(new Error(`antigravity: ${m.error.message ?? JSON.stringify(m.error)}`)); else h.ok(m.result); continue }
            if (m.method === 'session/request_permission') send({ jsonrpc: '2.0', id: m.id, result: { outcome: ((o) => (o ? { outcome: 'selected', optionId: o } : { outcome: 'cancelled' }))(permiso(m.params?.toolCall ?? {}, m.params?.options ?? [], join(dir, appdata, 'brain'))) } })
            else if (m.id != null && m.method) send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Trazo no lo permite' } })
          }
        })
        const tope = new Promise<never>((_, ko) => { reloj = setTimeout(() => ko(new Error('antigravity: más de 4 minutos sin imagen')), 240_000) })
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
        clearTimeout(reloj)
        p.kill()
        rmSync(cwd, { recursive: true, force: true })
        libre()
      }
    },
  }
}

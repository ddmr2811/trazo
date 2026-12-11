// Salir a la red sin tocar la red interna ni pedir rutas sensibles a webs ajenas (BASE.md, apartado 5: su cortafuegos
// lo lee como un ataque). Lo usan el servidor, el navegador sin cabeza y los scripts.
import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import type { BrowserContext, Page } from 'playwright'

const PRIVADAS = new BlockList()
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) PRIVADAS.addSubnet(ip, bits, 'ipv4')
// ::/96 cubre «::», «::1» y las IPv4 compatibles; las IPv4 mapeadas (::ffff:7f00:1) las casa BlockList con las de arriba.
for (const [ip, bits] of [['::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) PRIVADAS.addSubnet(ip, bits, 'ipv6')

/** ¿Es una dirección de la red interna (o no enrutable)? */
export function privateIp(ip: string): boolean {
  const v = isIP(ip)
  return !v || PRIVADAS.check(ip, v === 6 ? 'ipv6' : 'ipv4')
}

/** ¿Es una ruta que no se pide nunca a una web ajena (secretos, repositorios, paneles, copias de seguridad)? */
export function rutaSensible(u: string | URL): boolean {
  let path: string
  try { path = decodeURIComponent(new URL(u).pathname).toLowerCase() } catch { return true }
  return path.split('/').some((s) => /^(\.env|\.git|\.svn|\.hg|\.htaccess|\.htpasswd|\.ds_store|admin|administrator|wp-admin|wp-login\.php|phpmyadmin|backups?|server-status)$|^\.env\.|\.(bak|sql|old|orig|swp|dump|tar|tgz|gz|7z|rar)$/.test(s))
}

/** Una dirección https pública y sin ruta sensible; si no, lanza. */
export async function safeUrl(raw: string): Promise<URL> {
  const u = new URL(raw)
  if (u.protocol !== 'https:') throw new Error('solo https')
  if (rutaSensible(u)) throw new Error('ruta no permitida')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error('host no permitido')
  return u
}

/** Petición GET a una dirección https pública (hasta 4 redirecciones, cada una comprobada con safeUrl). */
export async function fetchPublic(raw: string, onLoop: () => Error, headers?: Record<string, string>): Promise<Response> {
  let url = await safeUrl(raw)
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...(headers && { headers }) })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = await safeUrl(new URL(res.headers.get('location')!, url).toString()); continue }
    return res
  }
  throw onLoop()
}

/** Cada petición del navegador pasa por `safe` y sin rutas sensibles; la navegación de la página principal, además, por
 * `antes` (robots.txt). Playwright no vuelve a pasar por aquí los saltos de una redirección (ni con route.continue() ni
 * entregando el 3xx), así que se piden sin seguirlas: en lo que carga la página, cada salto se comprueba aquí y se
 * entrega lo último; en la página principal se entrega una página vacía y el salto lo da `ir`, que vuelve a entrar aquí.
 * Otros esquemas que data:/blob:/http(s), solo si `otro` los deja. */
export async function soloPublicas(t: BrowserContext | Page, safe: (u: string) => Promise<unknown>, opts: { antes?: (u: string) => Promise<boolean>; otro?: (u: string) => boolean } = {}) {
  const comprueba = async (u: string) => { if (!/^https?:/.test(u) || rutaSensible(u)) throw new Error('ruta no permitida'); await safe(u) }
  const saltos = new Map<string, string>(), motivos = new Map<string, string>()
  await t.route('**/*', async (route) => {
    const req = route.request()
    const u = req.url()
    if (u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
    if (!/^https?:/.test(u)) return opts.otro?.(u) ? route.continue() : route.abort()
    let principal = false
    try { principal = req.isNavigationRequest() && !req.frame().parentFrame() } catch { /* petición sin marco */ }
    try {
      await comprueba(u)
      if (principal && opts.antes && !(await opts.antes(u))) throw new Error('robots.txt no deja abrir esa página')
      let cur = u
      for (let hop = 0; hop < 5; hop++) {
        const res = await route.fetch({ url: cur, maxRedirects: 0 })
        const loc = res.status() >= 300 && res.status() < 400 ? res.headers().location : undefined
        if (!loc) return await route.fulfill({ response: res })
        cur = new URL(loc, cur).href
        if (principal) { saltos.set(u, cur); return await route.fulfill({ status: 200, contentType: 'text/html', body: '' }) }
        await comprueba(cur)
      }
      throw new Error('demasiadas redirecciones')
    } catch (e) {
      if (principal) motivos.set(u, (e as Error).message)
      await route.abort().catch(() => {})
    }
  })
  /** page.goto siguiendo a mano las redirecciones de la página principal (cada salto, comprobado de nuevo). */
  return async function ir(page: Page, url: string, o?: Parameters<Page['goto']>[1]) {
    for (let hop = 0; hop < 5; hop++) {
      saltos.delete(url); motivos.delete(url)
      const r = await page.goto(url, o).catch((e) => { throw motivos.has(url) ? new Error(`${motivos.get(url)}: ${url}`) : e })
      const sig = saltos.get(url)
      if (!sig) return r
      url = sig
    }
    throw new Error('demasiadas redirecciones')
  }
}

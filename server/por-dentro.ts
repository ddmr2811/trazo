// Referencia por dentro: una web real (la que da el usuario o la que elige la Brújula) se abre en un navegador sin
// cabeza, la portada entera y hasta N páginas interiores del mismo dominio (casos, proyectos, identidades), con
// captura a página completa. De lo medido sale un resumen de lo que SE REPITE en todas (el molde) frente a lo que
// cambia, y de dónde y en qué marco enseñan el producto real. Un modelo con visión solo dice, tramo a tramo, si lo que
// se ve es la interfaz de una web o una app y si va dentro de un marco; el resto se mide en la página.
// Respeta robots.txt, con caché en disco y tope de páginas y de tiempo. Guía: MOLDE-TRABAJOS, apartado 3.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { rutaSensible, soloPublicas } from './red.ts'

const DIR = resolve(process.env.TRAZO_DATA ?? 'data', 'por-dentro')
const DIAS = 7

// ───────────────────────── robots.txt ─────────────────────────

/** ¿Deja robots.txt abrir esta ruta? Grupo del agente (si lo nombra) o el de «*»; gana la regla más larga y, a igual
 * largo, Allow. Admite «*» y «$». Sin reglas que casen, sí. */
export function robotsPermite(txt: string, path: string, agente = 'trazo'): boolean {
  const grupos: { agentes: string[]; reglas: { allow: boolean; pat: string }[] }[] = []
  let cur: (typeof grupos)[number] | null = null
  let enAgentes = false
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i)
    if (!m) continue
    const k = m[1].toLowerCase(), v = m[2].trim()
    if (k === 'user-agent') {
      if (!enAgentes || !cur) { cur = { agentes: [], reglas: [] }; grupos.push(cur) }
      cur.agentes.push(v.toLowerCase())
      enAgentes = true
    } else if ((k === 'allow' || k === 'disallow') && cur) {
      enAgentes = false
      if (v) cur.reglas.push({ allow: k === 'allow', pat: v })
    } else enAgentes = false
  }
  const a = agente.toLowerCase()
  const propio = grupos.filter((g) => g.agentes.some((x) => x && x !== '*' && a.includes(x)))
  const reglas = (propio.length ? propio : grupos.filter((g) => g.agentes.includes('*'))).flatMap((g) => g.reglas)
  const casa = (pat: string) => new RegExp(`^${pat.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*').replace(/\\\$$/, '$')}`).test(path)
  let mejor: { allow: boolean; pat: string } | null = null
  for (const r of reglas) if (casa(r.pat) && (!mejor || r.pat.length > mejor.pat.length || (r.pat.length === mejor.pat.length && r.allow))) mejor = r
  return mejor ? mejor.allow : true
}

// ───────────────────────── Lo que se mide en cada página ─────────────────────────

/** Una caja con un enlace a otra página del dominio (una tarjeta de la lista de trabajos). */
export interface Tarjeta { href: string; w: number; h: number; radio: number; grandes: number; logos: number; captura?: boolean }
/** La caja de cabecera de una página interior: la primera imagen grande y la caja que la contiene. */
export interface Cabecera { w: number; h: number; radio: number; medios: number; logos: number }
/** Un tramo de la página (de un titular al siguiente). `captura` y `marco` los dice el modelo con visión. */
export interface Tramo { y0: number; y1: number; titulo: string; captura?: boolean; marco?: string; marcoDom?: string }
export interface Pagina { url: string; titulo: string; alto: number; letra: string; cabecera: Cabecera | null; etiquetas: { texto: string; y: number }[]; tramos: Tramo[]; tarjetas: Tarjeta[] }

/** Las páginas interiores que vale la pena abrir: las de la lista de trabajos (cajas iguales que enlazan a páginas
 * distintas); si no hay lista, los enlaces internos más repetidos. Nunca la propia portada, anclas, archivos, rutas
 * sensibles ni lo que `permite` (robots.txt) no deja. */
export function elegirInteriores(portada: Pagina, n: number, permite: (u: string) => boolean = () => true): string[] {
  const home = new URL(portada.url)
  const valida = (h: string) => { try { const u = new URL(h); return u.origin === home.origin && u.pathname !== home.pathname && !rutaSensible(u) && permite(u.href) && !/\.(pdf|jpe?g|png|webp|svg|gif|zip|css|js|xml|txt|woff2?)$/i.test(u.pathname) } catch { return false } }
  const lista = moldeLista(portada.tarjetas)
  // Con lista de trabajos, solo sus páginas; sin ella, las de las demás cajas con enlace.
  const orden = lista ? lista.tarjetas.map((t) => t.href) : portada.tarjetas.map((t) => t.href)
  const out: string[] = []
  for (const h of orden) { const u = h.split('#')[0]; if (valida(u) && !out.includes(u)) out.push(u) }
  return out.slice(0, n)
}

/** El grupo de tarjetas iguales (mismo tamaño, a 8 px) que enlazan a 3 o más páginas distintas: la lista de trabajos. */
function moldeLista(tarjetas: Tarjeta[]) {
  const grupos = new Map<string, Tarjeta[]>()
  for (const t of tarjetas) if (t.w >= 160 && t.h >= 120) { const k = `${Math.round(t.w / 8)}x${Math.round(t.h / 8)}`; grupos.set(k, [...(grupos.get(k) ?? []), t]) }
  const unicas = (ts: Tarjeta[]) => [...new Map(ts.map((t) => [t.href.split('#')[0], t])).values()]
  const mejor = [...grupos.values()].map(unicas).filter((g) => g.length >= 3).sort((a, z) => z.length - a.length || z[0].w * z[0].h - a[0].w * a[0].h)[0]
  return mejor ? { tarjetas: mejor, w: med(mejor.map((t) => t.w)), h: med(mejor.map((t) => t.h)), radio: med(mejor.map((t) => t.radio)) } : null
}

// ───────────────────────── El resumen ─────────────────────────

const med = (xs: number[]) => { const s = [...xs].sort((a, z) => a - z); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0 }
const pct = (x: number) => Math.round(x * 100)
const PROP: [string, number][] = [['1:1', 1], ['5:4', 1.25], ['4:3', 4 / 3], ['3:2', 1.5], ['16:10', 1.6], ['16:9', 16 / 9], ['2:1', 2], ['3:4', 0.75], ['2:3', 2 / 3], ['9:16', 9 / 16]]
const prop = (w: number, h: number) => { const r = w / h; const p = PROP.reduce((a, z) => (Math.abs(z[1] - r) < Math.abs(a[1] - r) ? z : a)); return Math.abs(p[1] - r) / r < 0.06 ? p[0] : `${r.toFixed(2)}:1` }
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N} ]/gu, '').trim()

export interface Resumen {
  fuente: string
  paginas: number
  /** Las líneas que se enseñan en el paso «Referencia por dentro» y van al prompt. */
  lineas: string[]
  /** Los datos medidos detrás de cada línea. */
  hechos: {
    lista: { n: number; w: number; h: number; radio: number; conImagen: number; conLogo: number } | null
    cabecera: { iguales: number; de: number; w: number; h: number; radio: number; logos: number } | null
    capturasPortada: { lista: { de: number; con: number } | null; tramos: { de: number; con: number } | null } | null
    producto: { paginas: number; de: number; posicion: number; tramo: number; tramos: number; enMarco: number; marco: string | null } | null
    repetidas: string[]
    letras: number
  }
}

/** Lo que se repite en todas (el molde), lo que cambia y dónde enseñan el producto, a partir de lo medido. */
export function resumir(portada: Pagina, interiores: Pagina[]): Resumen {
  const host = new URL(portada.url).host.replace(/^www\./, '')
  const lineas: string[] = []
  const m = interiores.length

  // (a) La lista de la portada: la misma caja para cada trabajo.
  const l = moldeLista(portada.tarjetas)
  const lista = l ? { n: l.tarjetas.length, w: l.w, h: l.h, radio: l.radio, conImagen: l.tarjetas.filter((t) => t.grandes === 1).length, conLogo: l.tarjetas.filter((t) => t.logos >= 1).length } : null
  if (lista) {
    const una = lista.conImagen >= Math.ceil(lista.n * 0.6)
    const logo = lista.conLogo >= Math.ceil(lista.n * 0.6)
    lineas.push(`Molde de la lista (portada): los ${lista.n} trabajos van en la misma caja (${lista.w}×${lista.h}, ${prop(lista.w, lista.h)}${lista.radio ? `, radio ${lista.radio}` : ''})${una ? ` con una sola imagen${logo ? ' y el logotipo encima' : ''}` : logo ? ' con el logotipo' : ''} (${lista.conImagen} de ${lista.n} con una imagen, ${lista.conLogo} de ${lista.n} con logotipo). Entre un trabajo y otro solo cambian la imagen y el nombre.`)
  } else lineas.push('Molde de la lista (portada): no hay una lista de cajas iguales que enlacen a los trabajos.')

  // La cabecera de las páginas interiores: ¿la misma caja en todas?
  const cabs = interiores.map((p) => p.cabecera).filter((c): c is Cabecera => !!c)
  let cabecera: Resumen['hechos']['cabecera'] = null
  if (cabs.length) {
    const w = med(cabs.map((c) => c.w)), h = med(cabs.map((c) => c.h))
    const iguales = cabs.filter((c) => Math.abs(c.w - w) <= w * 0.04 && Math.abs(c.h - h) <= h * 0.04)
    cabecera = { iguales: iguales.length, de: m, w, h, radio: med(iguales.map((c) => c.radio)), logos: iguales.filter((c) => c.logos >= 1).length }
    if (iguales.length >= Math.max(2, Math.ceil(m * 0.6))) lineas.push(`Molde de cada página interior: ${iguales.length} de ${m} abren con la misma caja (${w}×${h}${cabecera.radio ? `, radio ${cabecera.radio}` : ''}) con su imagen${cabecera.logos >= Math.ceil(iguales.length * 0.6) ? ' y su logotipo' : ''}.`)
    else lineas.push(`Las páginas interiores no abren con la misma caja (${iguales.length} de ${m} iguales).`)
  }

  // Lo que se repite como capítulos o etiquetas en casi todas las interiores (en su orden medio).
  const cuenta = new Map<string, { texto: string; n: number; y: number[] }>()
  // Lo que también está en la portada es el marco de toda la web (pie, contacto), no el molde de los trabajos.
  const deLaWeb = new Set(portada.etiquetas.map((e) => norm(e.texto)))
  for (const p of interiores) {
    const vistas = new Set<string>(deLaWeb)
    for (const e of p.etiquetas) {
      const k = norm(e.texto)
      if (!k || vistas.has(k)) continue
      vistas.add(k)
      const c = cuenta.get(k) ?? { texto: e.texto, n: 0, y: [] }
      c.n++; c.y.push(e.y / p.alto)
      cuenta.set(k, c)
    }
  }
  const comunes = m >= 2 ? [...cuenta.values()].filter((c) => c.n >= Math.max(2, Math.ceil(m * 0.7))).sort((a, z) => med(a.y) - med(z.y)).slice(0, 14) : []
  const repetidas = comunes.map((c) => c.texto)
  if (repetidas.length) lineas.push(`Se repite en todas las páginas interiores, en el mismo orden: ${repetidas.join(' · ')}.`)

  // Lo que cambia: la letra de los titulares de cada página, y siempre el contenido.
  const letras = new Set(interiores.map((p) => p.letra).filter(Boolean)).size
  if (m >= 2) lineas.push(`Lo que cambia de una página a otra: las imágenes y los textos de cada trabajo${letras > 1 ? `, y también la letra de los titulares (${letras} distintas en ${m} páginas): cada trabajo lleva su propia marca dentro del marco común` : ''}.`)

  // (b) ¿Hay capturas de web en la portada? Primero en la lista de trabajos; luego en el resto.
  const vistas = (xs: { captura?: boolean }[]) => { const m = xs.filter((t) => t.captura !== undefined); return m.length ? { de: m.length, con: m.filter((t) => t.captura).length } : null }
  const enLista = vistas(l?.tarjetas ?? []), enTramos = vistas(portada.tramos)
  const capturasPortada = enLista || enTramos ? { lista: enLista, tramos: enTramos } : null
  if (!capturasPortada) lineas.push('Capturas de web en la portada: sin comprobar (no hay modelo con visión).')
  else {
    const lst = enLista ? (enLista.con ? `${enLista.con} de ${enLista.de} trabajos de la lista se enseñan con una captura de su web` : `ningún trabajo de la lista se enseña con una captura de su web (${enLista.de} mirados): cada uno va con su imagen de marca`) : ''
    const marcos = [...new Set(portada.tramos.filter((t) => t.captura).map((t) => t.marco ?? 'ninguno'))]
    const resto = enTramos ? (enTramos.con ? `${enTramos.con} de ${enTramos.de} tramos de la portada sí enseñan una web o una app, ${marcos.includes('ninguno') ? `no siempre en un marco (${marcos.join(', ')})` : `siempre dentro de un marco propio (${marcos.join(', ')})`}` : `ninguna captura de web en ninguno de los ${enTramos.de} tramos de la portada`) : ''
    lineas.push(`Capturas en la portada: ${[lst, resto].filter(Boolean).join('; ')}.`)
  }

  // (c) Dónde aparece el producto real (la web o la app) en las interiores, y en qué marco.
  const primeras = interiores.map((p) => ({ p, i: p.tramos.findIndex((t) => t.captura) })).filter((x) => x.i >= 0)
  let producto: Resumen['hechos']['producto'] = null
  if (primeras.length) {
    const marcos = primeras.map(({ p, i }) => p.tramos[i].marco ?? 'ninguno')
    const enMarco = marcos.filter((x) => x !== 'ninguno').length
    const tipos = new Map<string, number>()
    for (const x of marcos) if (x !== 'ninguno') tipos.set(x, (tipos.get(x) ?? 0) + 1)
    const marco = [...tipos].sort((a, z) => z[1] - a[1])[0]?.[0] ?? null
    const dom = primeras.map(({ p, i }) => p.tramos[i].marcoDom).filter(Boolean)[0]
    producto = { paginas: primeras.length, de: m, posicion: med(primeras.map(({ p, i }) => p.tramos[i].y0 / p.alto)), tramo: med(primeras.map(({ i }) => i + 1)), tramos: med(primeras.map(({ p }) => p.tramos.length)), enMarco, marco }
    // La etiqueta común más cercana por encima del producto: el capítulo donde lo enseñan («08 · Producto»).
    const cap = comunes.filter((c) => med(c.y) <= producto!.posicion + 0.02 && producto!.posicion - med(c.y) < 0.08).at(-1)?.texto
    const cuando = producto.posicion >= 0.5 ? 'tarde' : producto.posicion >= 0.25 ? 'a media página' : 'pronto'
    lineas.push(`El producto real (la web o la app) aparece ${cuando}: hacia el ${pct(producto.posicion)} % de la página (tramo ${producto.tramo} de ${producto.tramos}${cap ? `, en el capítulo «${cap}»` : ''}), en ${producto.paginas} de ${m} páginas, ${enMarco === primeras.length ? 'siempre' : `${enMarco} de ${primeras.length} veces`} dentro de un marco propio${marco ? ` (${marco}${dom ? `, ${dom}` : ''})` : ''}, después de la marca.`)
  } else if (interiores.some((p) => p.tramos.some((t) => t.captura !== undefined))) lineas.push('El producto real (una web o una app) no aparece en las páginas interiores.')

  lineas.push('Se toma el mecanismo, no el aspecto: ni su letra, ni su color, ni sus imágenes.')
  return { fuente: host, paginas: m, lineas, hechos: { lista, cabecera, capturasPortada, producto, repetidas, letras } }
}

/** El resumen como texto para la IA. */
export function porDentroBrief(r: Resumen): string {
  return `## Referencia por dentro: ${r.fuente} (portada + ${r.paginas} páginas interiores)
Abierta en un navegador, entera y por dentro. Es la referencia del encargo: copia su MECANISMO (el molde que se repite y cómo y cuándo enseña el producto), nunca su aspecto.
${r.lineas.map((x) => `- ${x}`).join('\n')}`
}

/** Una web real en el texto de una fuente de la Brújula («ejemplo.com/ruta»), sin redes ni repositorios ni rutas locales. */
export function webDeFuente(fuente: string): string | null {
  const f = fuente.replace(/`/g, '').trim()
  const m = f.match(/^(?:https:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/\S*)?$/i)
  if (!m || /(^|\.)(x\.com|twitter\.com|github\.com|youtube\.com|youtu\.be|instagram\.com|linkedin\.com|dribbble\.com|behance\.net)$/i.test(m[1])) return null
  return `https://${m[1]}${m[2] ?? '/'}`
}

/** Una URL que el encargo da como inspiración («como https://…», «inspírate en https://…»), no como web a mejorar. */
export function inspiracionIn(text: string): string | null {
  const m = text.match(/(?:\bcomo\b|\bal estilo de\b|\binsp[ií]r(?:ate|ado|ada|andote)? en\b|\breferencia(?: de diseño)?:?)\s*(https:\/\/[^\s"'«»<>]+)/i)
  return m ? m[1].replace(/[.,;)]+$/, '') : null
}

// ───────────────────────── Abrir la web (navegador sin cabeza) ─────────────────────────

export interface Captura { label: string; file: string }
export interface PorDentro extends Resumen { clave: string; capturas: Captura[]; ms: number }
type Clasificar = (imgs: Buffer[], pregunta: string) => Promise<{ captura: boolean; marco: string }[] | null>

/** Lo que el navegador mide en la página abierta (corre dentro de la página). */
function medir() {
  const H = document.documentElement.scrollHeight
  const vis = (e: Element) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && r.width > 0 && r.height > 0 }
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) } }
  const conFondo = (e: Element) => { const s = getComputedStyle(e); return s.backgroundImage.includes('url(') }
  const MEDIA = 'img,picture,video,canvas,iframe,svg'
  const medios = [...document.querySelectorAll<HTMLElement>(`${MEDIA},div,figure,section,span`)].filter((e) => (e.matches(MEDIA) || conFondo(e)) && !(e.matches('svg') && e.closest('svg') !== e) && vis(e))
  const grandes = medios.filter((e) => { const b = box(e); return b.w >= 200 && b.h >= 120 })
  const radio = (e: Element) => Math.round(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0)
  const pinta = (e: Element) => { const s = getComputedStyle(e); return s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none' }
  const caja = (e: Element) => {
    const b = box(e)
    for (let a = e.parentElement, k = 0; a && k < 5 && a !== document.body; a = a.parentElement, k++) {
      const q = box(a)
      if (q.w > innerWidth * 0.98 && !radio(a)) break
      if ((radio(a) > 0 || pinta(a) || getComputedStyle(a).overflow === 'hidden') && q.w >= b.w - 2 && q.h >= b.h - 2) return a
    }
    return null
  }
  const hex = (c: string) => { const m = c.match(/\d+(\.\d+)?/g); return m && m.length >= 3 ? `#${m.slice(0, 3).map((x) => Math.round(Number(x)).toString(16).padStart(2, '0')).join('')}` : c }
  const marcoDe = (e: Element) => {
    const b = box(e)
    for (let a = e.parentElement, k = 0; a && k < 5 && a !== document.body; a = a.parentElement, k++) {
      const q = box(a)
      if (q.w > innerWidth * 0.98) break
      if (pinta(a) && (q.w - b.w >= 12 || q.h - b.h >= 12)) { const s = getComputedStyle(a); return `fondo ${hex(s.backgroundColor)}, radio ${radio(a)}` }
    }
    return ''
  }
  const logosDe = (c: Element, sin: Element[]) => [...c.querySelectorAll('img,svg')].filter((x) => !sin.includes(x) && !(x.matches('svg') && x.closest('svg') !== x) && vis(x) && (() => { const b = box(x); return b.w >= 24 && b.h >= 16 && b.w <= 700 && b.h <= 360 })()).length
  // Tarjetas: enlaces internos con una caja de verdad.
  const tarjetas = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((a) => vis(a) && a.href.startsWith(location.origin) && !a.closest('nav,header,footer')).map((a) => {
    let el: Element = a
    let b = box(a)
    // El enlace a veces es solo el texto: la caja es el padre que tiene la imagen.
    if (b.w < 160 || b.h < 120) { const p = a.closest('article,li,figure,div'); if (p) { const q = box(p); if (q.w >= 160 && q.h >= 120 && q.h < 1400 && p.querySelectorAll('a[href]').length <= 3) { el = p; b = q } } }
    const dentro = grandes.filter((m) => el.contains(m) && m !== el && (() => { const q = box(m); return q.w * q.h >= b.w * b.h * 0.35 })())
    const r = radio(el) || (dentro[0] ? radio(dentro[0]) : 0)
    return { href: a.href.split('#')[0], ...b, radio: r, grandes: dentro.length, logos: logosDe(el, dentro) }
  }).filter((t) => t.w >= 160 && t.h >= 120)
  // Cabecera: la primera imagen grande arriba y su caja.
  const primera = grandes.find((e) => { const b = box(e); return b.w >= innerWidth * 0.55 && b.y < 1400 })
  let cabecera = null
  if (primera) {
    const c = caja(primera) ?? primera
    const b = box(c)
    const dentro = grandes.filter((m) => c.contains(m) || m === c)
    cabecera = { w: b.w, h: b.h, radio: radio(c), medios: dentro.length, logos: logosDe(c, dentro) }
  }
  // Tramos: de un titular al siguiente (h1/h2; si hay menos de 3, las secciones).
  let cortes = [...document.querySelectorAll('h1,h2')].filter(vis).map((h) => ({ y: box(h).y, t: h.textContent!.replace(/\s+/g, ' ').trim().slice(0, 80) }))
  if (cortes.length < 3) cortes = [...document.querySelectorAll('section')].filter((s) => vis(s) && !s.parentElement?.closest('section')).map((s) => ({ y: box(s).y, t: (s.querySelector('h1,h2,h3')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) }))
  cortes = cortes.sort((a, z) => a.y - z.y).filter((c, i, xs) => i === 0 || c.y - xs[i - 1].y > 240)
  if (!cortes.length || cortes[0].y > 200) cortes.unshift({ y: 0, t: 'inicio' })
  // Tramos de 1800 px como mucho: los largos se parten para que el clasificador lo vea todo.
  const trozos: { y0: number; y1: number; t: string }[] = []
  cortes.forEach((c, i) => {
    const a = Math.max(0, c.y - 48), z = i + 1 < cortes.length ? cortes[i + 1].y - 48 : H
    const n = Math.ceil((z - a) / 1800)
    for (let k = 0; k < n; k++) trozos.push({ y0: Math.round(a + ((z - a) * k) / n), y1: Math.round(a + ((z - a) * (k + 1)) / n), t: k ? '' : c.t })
  })
  const tramos = trozos.map(({ y0, y1, t }) => {
    const dentro = grandes.filter((m) => { const b = box(m); return b.y >= y0 && b.y < y1 })
    return { y0, y1, titulo: t, marcoDom: dentro.map(marcoDe).find(Boolean) ?? '' }
  }).filter((t) => t.y1 - t.y0 >= 120)
  // Etiquetas cortas (1 a 3 palabras) fuera de la navegación: candidatas a capítulos del molde.
  const etiquetas: { texto: string; y: number }[] = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim()
    const p = n.parentElement
    if (!p || !t || t.length > 28 || t.split(' ').length > 3 || /^[\d\s.,:/·-]+$/.test(t) || p.closest('nav,header,footer,script,style,a,button,svg') || !vis(p)) continue
    etiquetas.push({ texto: t, y: box(p).y })
  }
  const h = document.querySelector('h1,h2')
  return { alto: H, titulo: document.title.slice(0, 120), letra: h ? getComputedStyle(h).fontFamily.split(',')[0].replace(/["']/g, '').trim() : '', cabecera, tarjetas, tramos, etiquetas: etiquetas.slice(0, 400) }
}

const PREGUNTA = `Cada imagen es un trozo de la web que estoy estudiando (un tramo de una página o una tarjeta suelta). La propia web NO cuenta: mira solo lo que ese trozo ENSEÑA como imagen o pieza dentro de él. Para CADA imagen, en el mismo orden, di:
- "captura": true si dentro del trozo se enseña la interfaz de OTRA web o de una app funcionando, con sus pantallas y su contenido (una captura de pantalla, una web dentro de un navegador o de un móvil, un panel con datos de una app). false si lo que enseña es una foto, un logotipo, un símbolo, un icono de app en la pantalla de inicio de un móvil, un perfil de una red social, un cartel, papelería, una ilustración, colores, letras o solo texto y botones de la propia web.
- "marco": si esa interfaz va dentro de un marco propio, cuál: "navegador", "móvil", "tableta", "panel" (una caja con margen alrededor) o "ninguno".
Responde SOLO un array JSON: [{"captura":false,"marco":"ninguno"}, …] con un elemento por imagen.`

/** Clasificador con visión por el proveedor de IA de Trazo (API compatible con OpenAI). */
export function clasificadorIA(llamar: (body: object) => Promise<Response>, model: string): Clasificar {
  return async (imgs, pregunta) => {
    if (!imgs.length) return []
    const content = [...imgs.flatMap((b, i) => [{ type: 'text', text: `Imagen ${i + 1}` }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b.toString('base64')}` } }]), { type: 'text', text: pregunta }]
    const res = await llamar({ model, max_tokens: 2000, messages: [{ role: 'user', content }] })
    if (!res.ok) throw new Error(`visión: ${res.status}`)
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const txt = j.choices?.[0]?.message?.content ?? ''
    const arr = JSON.parse(txt.slice(txt.indexOf('['), txt.lastIndexOf(']') + 1)) as { captura?: unknown; marco?: unknown }[]
    return imgs.map((_, i) => ({ captura: arr[i]?.captura === true, marco: typeof arr[i]?.marco === 'string' ? String(arr[i].marco).toLowerCase() : 'ninguno' }))
  }
}

/** Abre la web por dentro: portada + hasta `paginas` interiores, con capturas, robots.txt, caché y tope de tiempo. */
export async function abrirPorDentro(url: string, deps: { safe: (u: string) => Promise<unknown>; robots: (u: string) => Promise<string | null>; clasificar: Clasificar | null; paginas?: number; maxMs?: number; onPaso?: (t: string) => void }): Promise<PorDentro> {
  const t0 = Date.now()
  const paginas = Math.min(deps.paginas ?? 7, 12)
  const maxMs = deps.maxMs ?? 150_000
  const home = new URL(url)
  // `safe` decide qué se puede abrir (en el servidor y el script: solo https públicas); se comprueba antes de nada.
  if (rutaSensible(home)) throw new Error('ruta no permitida')
  await deps.safe(home.href)
  const clave = createHash('sha256').update(`${home.href}:${paginas}`).digest('hex').slice(0, 16)
  const carpeta = join(DIR, clave)
  const indice = join(carpeta, 'resumen.json')
  if (existsSync(indice) && Date.now() - statSync(indice).mtimeMs < DIAS * 864e5) return JSON.parse(readFileSync(indice, 'utf8'))

  // robots.txt de cada dominio por el que pase (la portada puede redirigir a otro). Si no se puede leer, no se abre.
  const robots = new Map<string, string>()
  const permite = async (u: string) => {
    const x = new URL(u)
    if (!robots.has(x.origin)) robots.set(x.origin, (await deps.robots(`${x.origin}/robots.txt`).catch((e) => { throw new Error(`no se pudo leer robots.txt de ${x.host} (${(e as Error).message})`) })) ?? '')
    return robotsPermite(robots.get(x.origin)!, x.pathname + x.search)
  }
  if (!(await permite(home.href))) throw new Error('robots.txt no deja abrir esa página')
  mkdirSync(carpeta, { recursive: true })

  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 0.5, reducedMotion: 'reduce', userAgent: 'Mozilla/5.0 (compatible; Trazo; referencia por dentro)' })
    // Solo direcciones públicas y sin rutas sensibles (cada petición y cada salto de redirección, comprobados); la página
    // principal, además, solo si su robots.txt la deja, antes de pedirla.
    const ir = await soloPublicas(ctx, deps.safe, { antes: permite })
    const page = await ctx.newPage()
    const capturas: Captura[] = []
    const abrir = async (u: string, k: number) => {
      await ir(page, u, { waitUntil: 'load', timeout: 25000 })
      if (rutaSensible(page.url())) throw new Error('ruta no permitida')
      if (!(await permite(page.url()))) throw new Error('robots.txt no deja abrir esa página')
      // Bajar hasta el final para que carguen las imágenes perezosas y salten las animaciones de entrada.
      const alto = await page.evaluate(() => document.documentElement.scrollHeight)
      for (let y = 0; y < Math.min(alto, 40000); y += 700) { await page.evaluate((yy) => scrollTo(0, yy), y); await page.waitForTimeout(70) }
      await page.evaluate(() => scrollTo(0, 0))
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(400)
      const d = await page.evaluate(medir)
      const file = join(carpeta, `${k}.jpg`)
      writeFileSync(file, await page.screenshot({ fullPage: true, type: 'jpeg', quality: 55 }))
      capturas.push({ label: k === 0 ? 'portada' : new URL(u).pathname, file })
      // Cada tramo (y en la portada, cada tarjeta) recortado de la página, para el clasificador.
      const recorta = (x: number, y: number, w: number, h: number) => page.screenshot({ fullPage: true, type: 'jpeg', quality: 50, clip: { x, y, width: w, height: Math.min(h, 2200) } }).catch(() => null)
      const tramos = d.tramos.slice(0, 16)
      const tarjetas: (Tarjeta & { x: number; y: number })[] = k === 0 ? d.tarjetas : []
      if (deps.clasificar) {
        const sueltas = (moldeLista(tarjetas)?.tarjetas ?? []).slice(0, 8) as typeof tarjetas
        const imgs = await Promise.all([...tramos.map((t) => recorta(0, t.y0, 1440, t.y1 - t.y0)), ...sueltas.map((t) => recorta(Math.max(0, t.x), t.y, t.w, t.h))])
        const ok = imgs.map((b, i) => ({ b, i })).filter((x): x is { b: Buffer; i: number } => !!x.b)
        const r = await deps.clasificar(ok.map((x) => x.b), PREGUNTA).catch((e) => { console.warn(`por dentro: ${(e as Error).message}`); return null })
        if (r) ok.forEach(({ i }, j) => {
          if (i < tramos.length) Object.assign(tramos[i], r[j])
          else { const href = sueltas[i - tramos.length].href; for (const x of tarjetas) if (x.href === href) x.captura = r[j].captura }
        })
      }
      const out: Pagina = { url: page.url(), titulo: d.titulo, alto: d.alto, letra: d.letra, cabecera: d.cabecera, etiquetas: d.etiquetas, tramos, tarjetas: tarjetas.map(({ href, w, h, radio, grandes, logos, captura }) => ({ href, w, h, radio, grandes, logos, ...(captura !== undefined && { captura }) })) }
      return out
    }
    deps.onPaso?.(`abro la portada de ${home.host}`)
    const portada = await abrir(home.href, 0)
    // Si la portada redirige a otro dominio (ejemplo.studio → ejemplo.com), manda el robots.txt de ese (ya leído al abrirla).
    const txt = robots.get(new URL(portada.url).origin) ?? 'User-agent: *\nDisallow: /'
    const dentro = elegirInteriores(portada, paginas, (u) => robotsPermite(txt, new URL(u).pathname + new URL(u).search))
    const interiores: Pagina[] = []
    for (const [i, u] of dentro.entries()) {
      if (Date.now() - t0 > maxMs) { console.warn(`por dentro: tope de tiempo tras ${interiores.length} páginas`); break }
      deps.onPaso?.(`abro ${new URL(u).pathname} (${i + 1} de ${dentro.length})`)
      try { interiores.push(await abrir(u, i + 1)) } catch (e) { console.warn(`por dentro: ${u} no se abrió (${(e as Error).message})`) }
    }
    const r: PorDentro = { ...resumir(portada, interiores), clave, capturas, ms: Date.now() - t0 }
    writeFileSync(join(carpeta, 'paginas.json'), JSON.stringify({ portada, interiores }, null, 1))
    writeFileSync(indice, JSON.stringify(r, null, 1))
    return r
  } finally {
    await browser.close()
  }
}

/** Una captura guardada (para la ruta /api/por-dentro/:clave/:n.jpg). */
export function capturaFile(clave: string, n: string): string | null {
  if (!/^[0-9a-f]{16}$/.test(clave) || !/^\d{1,2}$/.test(n)) return null
  const f = join(DIR, clave, `${n}.jpg`)
  return existsSync(f) ? f : null
}

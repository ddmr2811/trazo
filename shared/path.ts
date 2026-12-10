// Trazados SVG: leer un «d» (con todos sus comandos, también relativos y arcos), pasarlo a segmentos de curva
// absolutos para poder editar sus puntos o transformarlo, y volver a escribirlo.

export type Pt = { x: number; y: number }
/** Un subtrazado: punto de partida y curvas cúbicas (las rectas, con los controles sobre la recta). */
export interface Sub {
  start: Pt
  segs: { c1: Pt; c2: Pt; to: Pt; line?: boolean }[]
  closed: boolean
}

function tokens(d: string): (string | number)[] {
  const out: (string | number)[] = []
  const re = /([MLHVCSQTAZmlhvcsqtaz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(d))) out.push(m[1] ?? Number(m[2]))
  return out
}

/** Arco de SVG a curvas cúbicas (algoritmo de la especificación, en trozos de 90° como mucho). */
function arcToCubic(p0: Pt, rx: number, ry: number, phi: number, large: number, sweep: number, p: Pt): { c1: Pt; c2: Pt; to: Pt }[] {
  if (!rx || !ry) return [{ c1: p0, c2: p, to: p }]
  const sin = Math.sin((phi * Math.PI) / 180), cos = Math.cos((phi * Math.PI) / 180)
  const dx = (p0.x - p.x) / 2, dy = (p0.y - p.y) / 2
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy
  rx = Math.abs(rx); ry = Math.abs(ry)
  const l = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l) }
  const sign = large === sweep ? -1 : 1
  const num2 = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
  const co = sign * Math.sqrt(Math.max(0, num2 / (rx * rx * y1 * y1 + ry * ry * x1 * x1)))
  const cx1 = (co * rx * y1) / ry, cy1 = (-co * ry * x1) / rx
  const cx = cos * cx1 - sin * cy1 + (p0.x + p.x) / 2, cy = sin * cx1 + cos * cy1 + (p0.y + p.y) / 2
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    return a
  }
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
  if (!sweep && dt > 0) dt -= 2 * Math.PI
  if (sweep && dt < 0) dt += 2 * Math.PI
  const n = Math.ceil(Math.abs(dt) / (Math.PI / 2))
  const out: { c1: Pt; c2: Pt; to: Pt }[] = []
  const pt = (t: number) => ({ x: cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, y: cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos })
  const der = (t: number) => ({ x: -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, y: -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos })
  for (let i = 0; i < n; i++) {
    const a = t1 + (dt * i) / n, b = t1 + (dt * (i + 1)) / n
    const k = (4 / 3) * Math.tan((b - a) / 4)
    const pa = pt(a), pb = pt(b), da = der(a), db = der(b)
    out.push({ c1: { x: pa.x + k * da.x, y: pa.y + k * da.y }, c2: { x: pb.x - k * db.x, y: pb.y - k * db.y }, to: pb })
  }
  if (out.length) out[out.length - 1].to = p
  return out
}

/** Lee un «d» y lo devuelve como subtrazados de curvas absolutas. */
export function parsePath(d: string): Sub[] {
  const t = tokens(d)
  const subs: Sub[] = []
  let i = 0
  let cmd = ''
  let cur: Pt = { x: 0, y: 0 }
  let start: Pt = { x: 0, y: 0 }
  let lastC: Pt | null = null // último control (para S y T)
  let lastQ: Pt | null = null
  let sub: Sub | null = null
  const n = () => t[i++] as number
  const has = () => typeof t[i] === 'number'
  const ensure = () => {
    if (!sub) { sub = { start: { ...cur }, segs: [], closed: false }; subs.push(sub) }
    return sub
  }
  const line = (to: Pt) => { ensure().segs.push({ c1: { ...cur }, c2: { ...to }, to, line: true }); cur = to }
  while (i < t.length) {
    if (typeof t[i] === 'string') cmd = t[i++] as string
    else if (!cmd) { i++; continue }
    const rel = cmd === cmd.toLowerCase()
    const C = cmd.toUpperCase()
    const P = (x: number, y: number): Pt => (rel ? { x: cur.x + x, y: cur.y + y } : { x, y })
    if (C === 'Z') {
      if (sub) {
        if (Math.hypot(cur.x - start.x, cur.y - start.y) > 1e-9) line({ ...start })
        sub.closed = true
      }
      cur = { ...start }
      sub = null
      lastC = lastQ = null
      if (!has()) continue
    }
    if (!has()) continue
    if (C === 'M') {
      cur = P(n(), n()); start = { ...cur }
      sub = { start: { ...cur }, segs: [], closed: false }
      subs.push(sub)
      cmd = rel ? 'l' : 'L'
      lastC = lastQ = null
    } else if (C === 'L') { line(P(n(), n())); lastC = lastQ = null }
    else if (C === 'H') { const x = n(); line({ x: rel ? cur.x + x : x, y: cur.y }); lastC = lastQ = null }
    else if (C === 'V') { const y = n(); line({ x: cur.x, y: rel ? cur.y + y : y }); lastC = lastQ = null }
    else if (C === 'C') {
      const c1 = P(n(), n()), c2 = P(n(), n()), to = P(n(), n())
      ensure().segs.push({ c1, c2, to }); cur = to; lastC = c2; lastQ = null
    } else if (C === 'S') {
      const c1 = lastC ? { x: 2 * cur.x - lastC.x, y: 2 * cur.y - lastC.y } : { ...cur }
      const c2 = P(n(), n()), to = P(n(), n())
      ensure().segs.push({ c1, c2, to }); cur = to; lastC = c2; lastQ = null
    } else if (C === 'Q' || C === 'T') {
      const q: Pt = C === 'Q' ? P(n(), n()) : lastQ ? { x: 2 * cur.x - lastQ.x, y: 2 * cur.y - lastQ.y } : { ...cur }
      const to = P(n(), n())
      ensure().segs.push({ c1: { x: cur.x + (2 / 3) * (q.x - cur.x), y: cur.y + (2 / 3) * (q.y - cur.y) }, c2: { x: to.x + (2 / 3) * (q.x - to.x), y: to.y + (2 / 3) * (q.y - to.y) }, to })
      cur = to; lastQ = q; lastC = null
    } else if (C === 'A') {
      const rx = n(), ry = n(), phi = n(), large = n(), sweep = n(), to = P(n(), n())
      for (const s of arcToCubic(cur, rx, ry, phi, large, sweep, to)) ensure().segs.push(s)
      cur = to; lastC = lastQ = null
    } else i++
  }
  return subs.filter((s) => s.segs.length || s.closed)
}

const f = (v: number) => String(Math.round(v * 100) / 100)

/** Escribe subtrazados como «d» (rectas como L, curvas como C). */
export function writePath(subs: Sub[]): string {
  return subs.map((s) => {
    const parts = [`M${f(s.start.x)} ${f(s.start.y)}`]
    const segs = s.closed && s.segs.length && s.segs[s.segs.length - 1].line ? s.segs.slice(0, -1) : s.segs
    for (const g of segs) parts.push(g.line ? `L${f(g.to.x)} ${f(g.to.y)}` : `C${f(g.c1.x)} ${f(g.c1.y)} ${f(g.c2.x)} ${f(g.c2.y)} ${f(g.to.x)} ${f(g.to.y)}`)
    if (s.closed) parts.push('Z')
    return parts.join('')
  }).join('')
}

/** Aplica una transformación afín [a b c d e f] (la de SVG) a todos los puntos. */
export function transformSubs(subs: Sub[], m: [number, number, number, number, number, number]): Sub[] {
  const T = (p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] })
  return subs.map((s) => ({ start: T(s.start), closed: s.closed, segs: s.segs.map((g) => ({ c1: T(g.c1), c2: T(g.c2), to: T(g.to), line: g.line })) }))
}

/** Caja de los puntos (con los controles: una cota segura). */
export function boundsOf(subs: Sub[]) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  const add = (p: Pt) => { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y) }
  for (const s of subs) { add(s.start); for (const g of s.segs) { if (!g.line) { add(g.c1); add(g.c2) } add(g.to) } }
  return Number.isFinite(x1) ? { x: x1, y: y1, w: Math.max(1e-6, x2 - x1), h: Math.max(1e-6, y2 - y1) } : { x: 0, y: 0, w: 1, h: 1 }
}

/** Formas de SVG como trazado («d»): rectángulo (con esquinas), círculo, elipse, línea, polilínea y polígono. */
export function shapeToPath(tag: string, a: Record<string, string | number | undefined>): string {
  const g = (k: string) => Number(a[k] ?? 0)
  if (tag === 'path') return String(a.d ?? '')
  if (tag === 'rect') {
    const x = g('x'), y = g('y'), w = g('width'), h = g('height')
    let rx = a.rx !== undefined ? g('rx') : a.ry !== undefined ? g('ry') : 0
    let ry = a.ry !== undefined ? g('ry') : rx
    rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2)
    if (!rx) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
    return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
  }
  if (tag === 'circle' || tag === 'ellipse') {
    const cx = g('cx'), cy = g('cy'), rx = tag === 'circle' ? g('r') : g('rx'), ry = tag === 'circle' ? g('r') : g('ry')
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
  }
  if (tag === 'line') return `M${g('x1')} ${g('y1')}L${g('x2')} ${g('y2')}`
  if (tag === 'polyline' || tag === 'polygon') {
    const p = String(a.points ?? '').trim().split(/[\s,]+/).map(Number)
    let d = ''
    for (let i = 0; i + 1 < p.length; i += 2) d += `${i ? 'L' : 'M'}${p[i]} ${p[i + 1]}`
    return tag === 'polygon' ? d + 'Z' : d
  }
  return ''
}

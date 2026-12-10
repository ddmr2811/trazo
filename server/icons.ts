// Iconos de Lucide (licencia ISC), leídos de los archivos de lucide-react que ya trae el proyecto.
// La IA escribe "icon": "calendar" y aquí se convierte en un trazado; la interfaz los busca por nombre.
import { readdirSync, readFileSync } from 'node:fs'
import type { Op } from '../shared/ops.ts'
import { parsePath, shapeToPath, writePath } from '../shared/path.ts'

const DIR = new URL('../node_modules/lucide-react/dist/esm/icons/', import.meta.url).pathname
let names: string[] | null = null
const cache = new Map<string, { path: string; vb: [number, number] } | null>()

export function iconNames() {
  return (names ??= readdirSync(DIR).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).sort())
}

/** Busca por nombre: primero los que empiezan así, luego los que lo contienen. */
export function searchIcons(q: string, limit = 80) {
  const t = q.toLowerCase().trim().replace(/\s+/g, '-')
  const all = iconNames()
  if (!t) return all.slice(0, limit)
  return [...all.filter((n) => n.startsWith(t)), ...all.filter((n) => !n.startsWith(t) && n.includes(t))].slice(0, limit)
}

export function icon(name: string): { path: string; vb: [number, number] } | null {
  const n = name.toLowerCase().trim().replace(/[^a-z0-9-]/g, '')
  if (cache.has(n)) return cache.get(n)!
  let out: { path: string; vb: [number, number] } | null = null
  try {
    const src = readFileSync(`${DIR}${n}.mjs`, 'utf8')
    const m = src.match(/node:\s*(\[[\s\S]*?\])\s*\n\s*\};/)
    // Es un archivo del propio proyecto (node_modules), no algo que llegue de fuera.
    const node = m ? (Function(`return ${m[1]}`)() as [string, Record<string, string>][]) : []
    // Cada pieza en absoluto antes de juntarlas: un «m» relativo de la segunda contaría desde el final de la primera.
    const d = node.map(([tag, a]) => writePath(parsePath(shapeToPath(tag, a)))).filter(Boolean).join(' ')
    out = d ? { path: d, vb: [24, 24] } : null
  } catch {}
  cache.set(n, out)
  return out
}

/** Un icono que no existe se cambia por el más parecido por nombre (o un círculo). */
const find = (name: string) => icon(name) ?? icon(searchIcons(name.split('-')[0], 1)[0] ?? 'circle') ?? icon('circle')

export function resolveIcon(op: Op): Op {
  if (op.op !== 'create' && op.op !== 'update') return op
  // Iconos dentro de los overrides de una instancia (cada tarjeta con el suyo).
  if (op.props.overrides) {
    const overrides = Object.fromEntries(Object.entries(op.props.overrides).map(([k, o]) => {
      const f = typeof o.icon === 'string' ? find(o.icon) : null
      return [k, f ? { ...o, path: f.path, vb: f.vb } : o]
    }))
    op = { ...op, props: { ...op.props, overrides } }
  }
  if (!op.props.icon) return op
  const found = find(op.props.icon)
  if (!found) return op
  const props = { ...op.props, path: found.path, vb: found.vb }
  if (op.op === 'create') return { ...op, type: 'path', props: { fill: 'transparent', strokeWidth: 2, ...props, w: props.w ?? 24, h: props.h ?? 24 } }
  return { ...op, props }
}

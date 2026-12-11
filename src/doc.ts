// Operaciones puras sobre el documento (inmutables: cada cambio devuelve un documento nuevo).
import type { Doc, NodeType, Op, Props, TNode } from '../shared/ops.ts'
import { COMPONENTS, type NodeSpec } from '../shared/components/index.ts'
import { relayout } from './layout.ts'
import { syncDesign } from './components.ts'

export { relayout }

export type { Doc, TNode, Op, NodeType }

export const emptyDoc = (): Doc => ({ format: 'trazo', version: 2, name: 'Sin título', nodes: {}, root: [] })

const TYPE_NAMES: Record<NodeType, string> = { frame: 'Frame', rect: 'Rectángulo', ellipse: 'Elipse', text: 'Texto', image: 'Imagen', path: 'Trazado' }

export function defaults(type: NodeType, id: string): TNode {
  return {
    id,
    type,
    name: TYPE_NAMES[type],
    parent: null,
    children: [],
    x: 0,
    y: 0,
    w: type === 'frame' ? 400 : type === 'text' ? 240 : 100,
    h: type === 'frame' ? 300 : type === 'text' ? 24 : 100,
    fill: type === 'frame' ? '#ffffff' : type === 'text' ? '#111111' : type === 'image' || type === 'path' ? 'transparent' : '#d9d9d9',
    stroke: type === 'path' ? '#111111' : '#000000',
    strokeWidth: type === 'path' ? 2 : 0,
    radius: 0,
    opacity: 1,
    shadow: null,
    hidden: false,
    clip: true,
    text: type === 'text' ? 'Texto' : '',
    fontSize: 16,
    fontWeight: 400,
    fontFamily: 'Geist',
    align: 'left',
    lineHeight: 1.3,
    letterSpacing: 0,
    src: '',
  }
}

/**
 * Completa cada nodo con los valores por defecto de su tipo (conserva campos desconocidos) y migra el formato:
 * la versión 1 es la 2 sin auto layout, grupos, rotación ni rellenos extra, así que basta con subir el número.
 */
export function normalizeDoc(d: Doc): Doc {
  const nodes: Record<string, TNode> = {}
  for (const [id, n] of Object.entries(d.nodes)) nodes[id] = { ...defaults(n.type, id), ...n, children: n.children ?? [] }
  return { ...d, version: 2, nodes }
}

let counter = 0
export function newId(doc: Doc, base: string) {
  const clean = base.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'nodo'
  let id: string
  do id = `${clean}-${(++counter + Date.now() % 1000).toString(36)}`
  while (doc.nodes[id])
  return id
}

export function isAncestor(doc: Doc, maybeAncestor: string, id: string): boolean {
  let p = doc.nodes[id]?.parent
  while (p) {
    if (p === maybeAncestor) return true
    p = doc.nodes[p]?.parent ?? null
  }
  return false
}

/** Posición absoluta (lienzo) de la esquina del nodo. */
export function absPos(doc: Doc, id: string): { x: number; y: number } {
  let x = 0
  let y = 0
  let n: TNode | undefined = doc.nodes[id]
  while (n) {
    x += n.x
    y += n.y
    n = n.parent ? doc.nodes[n.parent] : undefined
  }
  return { x, y }
}

export function absBounds(doc: Doc, id: string) {
  const n = doc.nodes[id]
  const p = absPos(doc, id)
  return { x: p.x, y: p.y, w: n?.w ?? 0, h: n?.h ?? 0 }
}

const siblingsOf = (doc: Doc, parent: string | null) => (parent ? doc.nodes[parent].children : doc.root)

function setSiblings(doc: Doc, parent: string | null, list: string[]): Doc {
  if (!parent) return { ...doc, root: list }
  return { ...doc, nodes: { ...doc.nodes, [parent]: { ...doc.nodes[parent], children: list } } }
}

export function insertNode(doc: Doc, node: TNode, index?: number): Doc {
  const list = [...siblingsOf(doc, node.parent)]
  list.splice(index ?? list.length, 0, node.id)
  doc = { ...doc, nodes: { ...doc.nodes, [node.id]: node } }
  return setSiblings(doc, node.parent, list)
}

export function updateNode(doc: Doc, id: string, props: Partial<TNode>): Doc {
  const n = doc.nodes[id]
  if (!n) return doc
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...n, ...props } } }
}

export function removeNode(doc: Doc, id: string): Doc {
  const n = doc.nodes[id]
  if (!n) return doc
  const nodes = { ...doc.nodes }
  const drop = (i: string) => {
    nodes[i]?.children.forEach(drop)
    delete nodes[i]
  }
  drop(id)
  doc = { ...doc, nodes }
  if (n.parent && !nodes[n.parent]) return doc
  return setSiblings(doc, n.parent, siblingsOf(doc, n.parent).filter((c) => c !== id))
}

/** Cambia de padre y/o posición en la pila, conservando la posición absoluta si keepAbs. */
export function reparent(doc: Doc, id: string, parent: string | null, index?: number, keepAbs = true): Doc {
  const n = doc.nodes[id]
  if (!n) return doc
  if (parent && (parent === id || isAncestor(doc, id, parent) || doc.nodes[parent]?.type !== 'frame')) return doc
  const abs = absPos(doc, id)
  const pAbs = parent ? absPos(doc, parent) : { x: 0, y: 0 }
  let d = setSiblings(doc, n.parent, siblingsOf(doc, n.parent).filter((c) => c !== id))
  const moved: TNode = keepAbs ? { ...n, parent, x: abs.x - pAbs.x, y: abs.y - pAbs.y } : { ...n, parent }
  d = { ...d, nodes: { ...d.nodes, [id]: moved } }
  const list = [...siblingsOf(d, parent)]
  list.splice(Math.min(index ?? list.length, list.length), 0, id)
  return setSiblings(d, parent, list)
}

export function duplicate(doc: Doc, id: string, offset = 20): { doc: Doc; id: string } {
  const src = doc.nodes[id]
  const copy = (i: string, parent: string | null, d: Doc, top: boolean): { doc: Doc; id: string } => {
    const { variant: _, ...n } = d.nodes[i] // una copia no es otra variante
    const nid = newId(d, n.name)
    let out = insertNode(d, { ...n, id: nid, parent, children: [], x: n.x + (top ? offset : 0), y: n.y + (top ? offset : 0) },
      top ? siblingsOf(d, parent).indexOf(i) + 1 : undefined)
    for (const c of n.children) out = copy(c, nid, out, false).doc
    return { doc: out, id: nid }
  }
  return copy(src.id, src.parent, doc, true)
}

/** Copia profunda de un subárbol a una lista plana (para portapapeles). */
export function extract(doc: Doc, ids: string[]): TNode[] {
  const out: TNode[] = []
  const walk = (i: string) => {
    const n = doc.nodes[i]
    if (!n) return
    out.push(n)
    n.children.forEach(walk)
  }
  ids.forEach(walk)
  return out
}

export function pasteNodes(doc: Doc, nodes: TNode[], parent: string | null, offset: number): { doc: Doc; ids: string[] } {
  const map = new Map<string, string>()
  for (const n of nodes) map.set(n.id, newId(doc, n.name))
  const tops: string[] = []
  for (const { variant: _, ...n } of nodes) {
    const isTop = !n.parent || !map.has(n.parent)
    const nid = map.get(n.id)!
    const p = isTop ? parent : map.get(n.parent!)!
    doc = insertNode(doc, { ...n, id: nid, parent: p, children: [], x: n.x + (isTop ? offset : 0), y: n.y + (isTop ? offset : 0) })
    if (isTop) tops.push(nid)
  }
  return { doc, ids: tops }
}

function pickProps(p: Props): Partial<TNode> {
  const out: Partial<TNode> = {}
  for (const [k, v] of Object.entries(p)) if (v !== undefined) (out as Record<string, unknown>)[k] = v
  return out
}

export class OpError extends Error {}

/** Aplica una operación de la IA (y recoloca el auto layout). Lanza OpError si no se puede aplicar. */
export function applyOp(doc: Doc, op: Op): Doc {
  const out = relayout(syncDesign(doc, applyOpRaw(doc, op)))
  syncedFrom.set(out, doc)
  return out
}

/** Documento ya sincronizado y recolocado → el documento sobre el que se hizo (el store no lo repite si es el actual). */
export const syncedFrom = new WeakMap<Doc, Doc>()

function applyOpRaw(doc: Doc, op: Op): Doc {
  switch (op.op) {
    case 'note':
    case 'cambio':
      return doc
    case 'create': {
      if (doc.nodes[op.id]) throw new OpError(`ya existe un nodo «${op.id}»`)
      const parent = op.parent ?? null
      if (parent && doc.nodes[parent]?.type !== 'frame') throw new OpError(`el padre «${parent}» no es un frame`)
      const node: TNode = { ...defaults(op.type, op.id), ...pickProps(op.props), parent, children: [] }
      if (!op.props.name && op.label) node.name = op.label
      if (op.stack && parent) node.y = stackBottom(doc, parent) + (op.props.y ?? 0)
      return growParent(insertNode(doc, node, op.index), op.id)
    }
    case 'component':
      return applyComponent(doc, op)
    case 'update': {
      const n = doc.nodes[op.id]
      if (!n) throw new OpError(`no existe «${op.id}»`)
      const p = pickProps(op.props)
      // Los overrides de una instancia se suman a los que ya tenía.
      if (p.overrides) p.overrides = { ...(n.overrides ?? {}), ...Object.fromEntries(Object.entries(p.overrides).map(([k, v]) => [k, { ...(n.overrides?.[k] ?? {}), ...v }])) }
      return updateNode(doc, op.id, p)
    }
    case 'page':
      return gotoPage(doc, op.id, op.name)
    case 'brand':
      return { ...doc, brand: { idea: op.idea, image: op.image === undefined ? doc.brand?.image ?? null : op.image, ...((op.simbolos ?? doc.brand?.simbolos) && { simbolos: op.simbolos ?? doc.brand?.simbolos, simbolo: op.simbolo ?? doc.brand?.simbolo ?? 0 }) } }
    case 'var': {
      const vars = [...(doc.variables ?? [])]
      const i = vars.findIndex((v) => v.id === op.id)
      const v = { id: op.id, name: op.name ?? vars[i]?.name ?? op.id, type: op.type, values: { ...(vars[i]?.values ?? {}), ...op.values } }
      if (i >= 0) vars[i] = v
      else vars.push(v)
      return { ...doc, variables: vars, modes: doc.modes ?? ['light', 'dark'] }
    }
    case 'move': {
      const n = doc.nodes[op.id]
      if (!n) throw new OpError(`no existe «${op.id}»`)
      let d = doc
      if (op.parent !== undefined && op.parent !== n.parent) {
        if (op.parent && d.nodes[op.parent]?.type !== 'frame') throw new OpError(`el padre «${op.parent}» no es un frame`)
        d = reparent(d, op.id, op.parent, op.index, true)
      } else if (op.index !== undefined) {
        d = reparent(d, op.id, n.parent, op.index, false)
      }
      const p: Partial<TNode> = {}
      if (op.x !== undefined) p.x = op.x
      if (op.y !== undefined) p.y = op.y
      return updateNode(d, op.id, p)
    }
    case 'delete': {
      if (!doc.nodes[op.id]) throw new OpError(`no existe «${op.id}»`)
      // Si la IA quita un capítulo o un plato, la carta se renumera sin huecos.
      const page = topFrame(doc, op.id)
      let d = removeNode(doc, op.id)
      if (page && page !== op.id) for (const c of Object.values(COMPONENTS)) if (c.after) d = c.after(d, page, rebuildComponent)
      return d
    }
  }
}

/** Nodo más profundo de tipo frame que contiene el punto (para soltar o crear dentro). */
export function frameAt(doc: Doc, x: number, y: number, exclude?: (id: string) => boolean): string | null {
  const search = (ids: string[]): string | null => {
    for (let i = ids.length - 1; i >= 0; i--) {
      const n = doc.nodes[ids[i]]
      if (!n || n.hidden || n.type !== 'frame' || exclude?.(n.id)) continue
      const b = absBounds(doc, n.id)
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return search(n.children) ?? n.id
    }
    return null
  }
  return search(doc.root)
}

/** Frame de nivel superior que contiene al nodo. */
export function topFrame(doc: Doc, id: string): string | null {
  let n: TNode | undefined = doc.nodes[id]
  let last: string | null = null
  while (n) {
    if (n.type === 'frame') last = n.id
    n = n.parent ? doc.nodes[n.parent] : undefined
  }
  return last
}

// ───────────────────────── Variantes ─────────────────────────

/** Frames de nivel superior que son variantes de `of`, en orden. */
export const variantsOf = (doc: Doc, of: string) => doc.root.filter((id) => doc.nodes[id]?.variant?.of === of)

/** Se pueden pedir variantes de un frame que no sea ya una variante (ni esté dentro de una) y que no tenga variantes pendientes. */
export function canVary(doc: Doc, id: string) {
  const n = doc.nodes[id]
  if (n?.type !== 'frame' || variantsOf(doc, id).length) return false
  for (let p: TNode | undefined = n; p; p = p.parent ? doc.nodes[p.parent] : undefined) if (p.variant) return false
  return true
}

/**
 * «Quedarme con esta»: la variante elegida ocupa el sitio del original (padre, orden, posición y nombre)
 * y se borran el original y las demás variantes. Con el original elegido, solo se borran las variantes.
 */
export function keepVariant(doc: Doc, keep: string): Doc {
  const n = doc.nodes[keep]
  if (!n) return doc
  const of = n.variant?.of ?? keep
  let d = doc
  for (const v of variantsOf(doc, of)) if (v !== keep) d = removeNode(d, v)
  const orig = d.nodes[of]
  if (keep !== of && orig) {
    const index = siblingsOf(d, orig.parent).indexOf(of)
    d = removeNode(d, of)
    d = reparent(d, keep, orig.parent, index, false)
    d = updateNode(d, keep, { x: orig.x, y: orig.y, name: orig.name })
  }
  const { variant: _, ...rest } = d.nodes[keep]
  return { ...d, nodes: { ...d.nodes, [keep]: rest } }
}

/** Las variantes se crean en paralelo y llegan al documento en cualquier orden: las deja en orden A, B, C. */
export function sortVariants(doc: Doc, of: string): Doc {
  const vs = variantsOf(doc, of)
  const sorted = [...vs].sort((a, b) => doc.nodes[a].variant!.label.localeCompare(doc.nodes[b].variant!.label))
  let k = 0
  return { ...doc, root: doc.root.map((id) => (vs.includes(id) ? sorted[k++] : id)) }
}

// ───────────────────────── Componentes de los estilos ─────────────────────────

type ComponentOp = Extract<Op, { op: 'component' }>

/** Borde inferior del hijo más bajo de un frame (para apilar debajo). */
function stackBottom(doc: Doc, parent: string) {
  return Math.max(0, ...(doc.nodes[parent]?.children ?? []).map((c) => doc.nodes[c].y + doc.nodes[c].h))
}

/** Si el nodo se sale por abajo de su padre, el padre crece. */
function growParent(doc: Doc, id: string): Doc {
  const n = doc.nodes[id]
  const p = n?.parent ? doc.nodes[n.parent] : undefined
  if (!p || p.type !== 'frame' || n.y + n.h <= p.h) return doc
  return updateNode(doc, p.id, { h: n.y + n.h })
}

/** Inserta los nodos de un componente: los de primer nivel a partir de `index`, en orden. */
function insertSpecs(doc: Doc, specs: NodeSpec[], parent: string, index?: number): Doc {
  let i = index ?? siblingsOf(doc, parent).length
  for (const sp of specs) {
    if (doc.nodes[sp.id]) throw new OpError(`ya existe un nodo «${sp.id}»`)
    const node: TNode = { ...defaults(sp.type, sp.id), ...sp, children: [] }
    doc = sp.parent === parent ? insertNode(doc, node, i++) : insertNode(doc, node)
  }
  return doc
}

/** Rehace un componente en su sitio con sus datos guardados; lo que hay debajo se desplaza si cambia de alto. */
function rebuildComponent(doc: Doc, id: string, start?: number): Doc {
  const n = doc.nodes[id]
  const comp = n?.component ? COMPONENTS[n.component] : undefined
  if (!n || !comp || !n.parent) return doc
  const index = siblingsOf(doc, n.parent).indexOf(id)
  let d = removeNode(doc, id)
  const specs = comp.build({ doc: d, id, parent: d.nodes[n.parent], y: n.y, data: n.data, start })
  d = insertSpecs(d, specs, n.parent, index)
  return shiftBelow(d, n.parent, n.y + n.h, d.nodes[id].h - n.h, new Set([id]))
}

function shiftBelow(doc: Doc, parent: string, from: number, delta: number, skip: Set<string>): Doc {
  if (!delta) return doc
  for (const c of doc.nodes[parent].children) {
    const x = doc.nodes[c]
    if (!skip.has(c) && x.y >= from - 0.5) doc = updateNode(doc, c, { y: x.y + delta })
  }
  return updateNode(doc, parent, { h: Math.max(doc.nodes[parent].h + delta, stackBottom(doc, parent)) })
}

function applyComponent(doc: Doc, op: ComponentOp): Doc {
  const comp = COMPONENTS[op.component]
  if (!comp) throw new OpError(`no hay ningún componente «${op.component}»`)
  if (doc.nodes[op.parent]?.type !== 'frame') throw new OpError(`el padre «${op.parent}» no es un frame`)
  const parsed = comp.schema.safeParse(op.data)
  if (!parsed.success) throw new OpError(`datos de «${op.component}»: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`)
  let d = doc
  let index = op.index
  let y = op.y
  const old = d.nodes[op.id]
  if (old) {
    // Volver a mandar un componente con el mismo id lo sustituye en su sitio.
    if (old.component !== op.component || old.parent !== op.parent) throw new OpError(`ya existe un nodo «${op.id}»`)
    index = siblingsOf(d, op.parent).indexOf(op.id)
    y = old.y
    d = removeNode(d, op.id)
  }
  y ??= stackBottom(d, op.parent)
  const specs = comp.build({ doc: d, id: op.id, parent: d.nodes[op.parent], y, data: parsed.data })
  const before = new Set(siblingsOf(d, op.parent))
  d = insertSpecs(d, specs, op.parent, index)
  const roots = siblingsOf(d, op.parent).filter((c) => !before.has(c))
  const bottom = Math.max(...roots.map((r) => d.nodes[r].y + d.nodes[r].h))
  if (old) d = shiftBelow(d, op.parent, old.y + old.h, bottom - (old.y + old.h), new Set(roots))
  else d = roots.reduce(growParent, d)
  const page = topFrame(d, op.id)
  return comp.after && page ? comp.after(d, page, rebuildComponent) : d
}

// ───────────────────────── Páginas ─────────────────────────

/** Lista de páginas con la activa al día (su root es el del documento). */
export function pagesOf(doc: Doc): { id: string; name: string; root: string[] }[] {
  const cur = doc.page ?? 'pagina-1'
  const pages = doc.pages?.length ? doc.pages : [{ id: cur, name: 'Página 1', root: doc.root }]
  return pages.map((p) => (p.id === cur ? { ...p, root: doc.root } : p))
}

/** Pasa a otra página (y la crea si no existe). */
export function gotoPage(doc: Doc, id: string, name?: string): Doc {
  const pages = pagesOf(doc)
  const cur = doc.page ?? pages[0].id
  let target = pages.find((p) => p.id === id)
  if (!target) {
    target = { id, name: name ?? `Página ${pages.length + 1}`, root: [] }
    pages.push(target)
  } else if (name && name !== target.name) {
    target = { ...target, name }
    pages[pages.indexOf(pages.find((p) => p.id === id)!)] = target
  }
  if (id === cur && !name) return { ...doc, pages, page: cur }
  return { ...doc, pages, page: id, root: target.root }
}

/** Borra una página con todo lo que tiene (si no es la única). */
export function deletePage(doc: Doc, id: string): Doc {
  const pages = pagesOf(doc)
  if (pages.length < 2) return doc
  const p = pages.find((x) => x.id === id)
  if (!p) return doc
  let d = (doc.page ?? pages[0].id) === id ? gotoPage(doc, pages.find((x) => x.id !== id)!.id) : doc
  for (const r of p.root) d = removeNode({ ...d, root: [...d.root, r] }, r)
  return { ...d, root: d.root.filter((r) => !p.root.includes(r)), pages: pagesOf(d).filter((x) => x.id !== id) }
}

/** La versión móvil (390) de un frame de escritorio, si la hay. Con varias webs en el lienzo (variantes, experimento),
 * la suya: la que se llama como él (« · móvil») o, si no, la más cercana a su derecha a su altura; si solo hay una, esa. */
export function movilDe(doc: Doc, id: string): string | undefined {
  const d = doc.nodes[id]
  if (!d || d.web?.mobile) return undefined
  const ms = doc.root.map((r) => doc.nodes[r]).filter((x) => x && x.id !== id && x.type === 'frame' && x.web?.mobile)
  if (ms.length <= 1) return ms[0]?.id
  const porNombre = ms.find((m) => m.name.startsWith(d.name))
  if (porNombre) return porNombre.id
  const derecha = ms.filter((m) => m.x >= d.x + d.w && Math.abs(m.y - d.y) < 200).sort((a, z) => a.x - z.x)[0]
  return (derecha ?? ms[0]).id
}

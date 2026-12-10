// Componentes, instancias, variantes, slots y variables (sistema de diseño), calculados sobre el documento.
// - Un componente principal es un frame con `main: true`. Un conjunto de variantes es un frame con `set: true`
//   cuyos hijos son componentes con `variantProps` ({ Estado: 'Normal' }).
// - Una instancia es un frame con `instanceOf` (id del principal) y `overrides` ({ idDelPrincipal: { text: … } },
//   con '$self' para la propia instancia). Sus hijos se derivan del principal (llevan `ref`) y no se guardan a mano:
//   lo que se edite en ellos (a mano o la IA) se convierte en override.
// - Un frame del principal con `slot: true` deja a cada instancia poner su propio contenido dentro.
// - Variables (color, número, texto, booleano) con un valor por modo (claro/oscuro); `bind` ata una propiedad a una.
import type { Doc, TNode, Variable } from '../shared/ops.ts'
import { pageToggle } from './paint.ts'

/** Propiedades que una instancia puede cambiar respecto a su principal. */
export const OVERRIDABLE = ['text', 'fill', 'fills', 'stroke', 'strokeWidth', 'opacity', 'radius', 'hidden', 'src', 'credit', 'fontSize', 'fontWeight',
  'fontFamily', 'align', 'letterSpacing', 'lineHeight', 'shadow', 'name', 'path', 'vb', 'icon', 'fills'] as const
/** Lo que la instancia (el frame de fuera) copia de su principal, salvo override. */
const SELF = [...OVERRIDABLE.filter((k) => k !== 'name'), 'w', 'h', 'layout', 'sizeW', 'sizeH', 'clip', 'fills', 'bind'] as const

type Ov = Record<string, unknown>
/** Igualdad profunda (sin tener en cuenta el orden de las claves ni las que valen undefined). */
function eq(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a).filter((k) => (a as Ov)[k] !== undefined)
  const kb = Object.keys(b).filter((k) => (b as Ov)[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => eq((a as Ov)[k], (b as Ov)[k]))
}

function hash(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}
/** Id estable de la copia de `ref` dentro de la instancia `inst`. */
export const derivedId = (inst: string, ref: string) => (inst.length + ref.length < 48 ? `${inst}-${ref}` : `${inst.slice(0, 32)}-${hash(ref)}`)

/** Instancia a la que pertenece un nodo derivado (la más cercana hacia arriba). */
function ownerOf(doc: Doc, id: string): TNode | undefined {
  let p = doc.nodes[id]?.parent
  while (p) {
    const n = doc.nodes[p]
    if (!n) return
    if (n.instanceOf) return n
    p = n.parent
  }
}

/** Lo que alguien cambió a mano (o la IA) entre dos estados: en hijos de instancias, pasa a ser override; en propiedades atadas a una variable, la desata. */
function capture(prev: Doc, next: Doc): Doc {
  let nodes = next.nodes
  const touch = (id: string, n: TNode) => {
    if (nodes === next.nodes) nodes = { ...next.nodes }
    nodes[id] = n
  }
  for (const id in next.nodes) {
    const a = prev.nodes[id]
    const b = nodes[id]
    if (!a || a === b) continue
    const changed = OVERRIDABLE.filter((k) => !eq(a[k], b[k]))
    if (!changed.length) continue
    // Cambiar a mano una propiedad atada a una variable la desata.
    if (b.bind && changed.some((k) => b.bind![k])) {
      const bind = { ...b.bind }
      changed.forEach((k) => delete bind[k])
      touch(id, { ...nodes[id], bind })
    }
    const inst = b.ref ? ownerOf({ ...next, nodes }, id) : b.instanceOf ? b : undefined
    if (!inst) continue
    const key = b.ref ?? '$self'
    const ov: Ov = { ...(inst.overrides?.[key] ?? {}) }
    for (const k of changed) ov[k] = nodes[id][k]
    touch(inst.id, { ...nodes[inst.id], overrides: { ...(inst.overrides ?? {}), [key]: ov } })
  }
  // Borrar un hijo de una instancia lo oculta (no se puede quitar lo que viene del principal).
  for (const id in prev.nodes) {
    const a = prev.nodes[id]
    if (!a.ref || nodes[id]) continue
    const inst = ownerOf(prev, id)
    if (!inst || !nodes[inst.id]) continue
    const cur = nodes[inst.id]
    touch(inst.id, { ...cur, overrides: { ...(cur.overrides ?? {}), [a.ref]: { ...(cur.overrides?.[a.ref] ?? {}), hidden: true } } })
  }
  return nodes === next.nodes ? next : { ...next, nodes }
}

/**
 * Geometría que lleva el auto layout (posición dentro de un layout, tamaños «hug» y «fill»): se deja la que ya
 * calculó, para que rehacer una instancia ya calculada no la cambie (y el documento siga siendo el mismo objeto).
 */
function managed(cur: TNode | undefined, parent: TNode | undefined, self?: Partial<TNode>): Partial<TNode> {
  if (!cur) return {}
  const out: Partial<TNode> = {}
  // Lo atado a una variable lo pone resolveVars (según el modo, que puede no ser el del principal).
  for (const k of Object.keys(self?.bind ?? cur.bind ?? {})) (out as Ov)[k] = (cur as unknown as Ov)[k]
  const sw = self?.sizeW ?? cur.sizeW, sh = self?.sizeH ?? cur.sizeH
  if (parent?.layout) Object.assign(out, { x: cur.x, y: cur.y })
  if (sw === 'hug' || sw === 'fill' || (parent?.layout?.align === 'stretch' && parent.layout.dir === 'column')) out.w = cur.w
  if (sh === 'hug' || sh === 'fill' || (parent?.layout?.align === 'stretch' && parent.layout.dir === 'row')) out.h = cur.h
  if (cur.type === 'text' && (sw === 'hug' || sh === 'hug')) Object.assign(out, { w: cur.w, h: cur.h })
  return out
}

/** Rehace los hijos de cada instancia a partir de su principal y sus overrides. Si no cambia nada, devuelve el mismo documento. */
function build(doc: Doc): Doc {
  const insts = Object.values(doc.nodes).filter((n) => n.instanceOf)
  if (!insts.length) return doc
  const nodes = { ...doc.nodes }
  let changed = false
  const put = (n: TNode) => {
    const old = nodes[n.id]
    if (old && eq({ ...old, children: [] }, { ...n, children: [] }) && eq(old.children, n.children)) return old
    nodes[n.id] = n
    changed = true
    return n
  }

  const buildInst = (instId: string, depth: number) => {
    const I = nodes[instId]
    const M = I && nodes[I.instanceOf!]
    if (!M || depth > 6 || M.id === I.id) return
    const ov = I.overrides ?? {}
    // La propia instancia: lo del principal, salvo lo que se cambió en ella.
    const self: Partial<TNode> = {}
    for (const k of SELF) (self as Ov)[k] = M[k]
    // Lo de la propia instancia va en «$self» (o con el id del principal, que también se entiende).
    Object.assign(self, ov[M.id] ?? {}, ov.$self ?? {})
    const keep = new Map<string, string[]>() // contenido propio de los slots
    const collect = (id: string) => {
      const n = nodes[id]
      if (!n) return
      if (n.slot) keep.set(n.ref!, n.children.filter((c) => !nodes[c]?.ref))
      n.children.forEach((c) => nodes[c]?.ref && collect(c))
    }
    I.children.forEach((c) => nodes[c]?.ref && !nodes[c].instanceOf && collect(c))
    const old = new Set<string>()
    const mark = (id: string) => {
      const n = nodes[id]
      if (!n?.ref) return
      old.add(id)
      if (!n.instanceOf) n.children.forEach(mark) // los de una instancia de dentro los lleva ella
    }
    I.children.forEach(mark)
    const made = new Set<string>()
    const copy = (src: TNode, parent: string): string => {
      const id = derivedId(instId, src.id)
      made.add(id)
      const o = ov[src.id] ?? {}
      // Lo atado del principal, salvo lo que la instancia cambia; y lo que la instancia ata ella (override con bind).
      const own = (o as { bind?: Record<string, string> }).bind
      const inherited = src.bind ? Object.fromEntries(Object.entries(src.bind).filter(([k]) => !(k in o) || own?.[k])) : {}
      const bind = src.bind || own ? { ...inherited, ...(own ?? {}) } : undefined
      const kids = src.slot && keep.has(src.id) ? keep.get(src.id)!
        : src.instanceOf ? (nodes[id]?.children ?? []) // una instancia de dentro hace sus hijos ella misma (más abajo)
        : src.children.map((c) => copy(nodes[c], id))
      const n: TNode = {
        ...src, ...o, id, parent, ref: src.id, children: kids,
        main: undefined, set: undefined, variantProps: undefined, overrides: src.instanceOf ? src.overrides : undefined,
        ...(bind && { bind }),
        ...managed(nodes[id], nodes[parent]),
      }
      put(n)
      return id
    }
    const kids = M.children.map((c) => copy(nodes[c], instId))
    // Lo que quedó de antes y ya no sale del principal, fuera.
    for (const id of old) if (!made.has(id)) { delete nodes[id]; changed = true }
    put({ ...nodes[instId], ...self, ...managed(nodes[instId], undefined, self), children: [...kids, ...I.children.filter((c) => nodes[c] && !nodes[c].ref)] })
    // Instancias dentro de la instancia.
    for (const id of made) if (nodes[id]?.instanceOf) buildInst(id, depth + 1)
  }
  for (const I of insts) if (!I.ref) buildInst(I.id, 0)
  return changed ? { ...doc, nodes } : doc
}

/** Pone en cada propiedad atada a una variable su valor en el modo que toca (el del frame o el del documento). */
export function resolveVars(doc: Doc): Doc {
  const vars = doc.variables
  if (!vars?.length) return doc
  const byId = new Map(vars.map((v) => [v.id, v]))
  let nodes = doc.nodes
  const walk = (id: string, mode: string) => {
    const n = nodes[id]
    if (!n) return
    // El themeMode de una página con botón de tema es solo el tema de inicio: dentro manda el modo del documento.
    const m = n.themeMode && !(n.parent === null && pageToggle(doc, n)) ? n.themeMode : mode
    if (n.bind) {
      const patch: Ov = {}
      for (const [k, vid] of Object.entries(n.bind)) {
        const v = byId.get(vid)
        if (!v) continue
        const val = v.values[m] ?? Object.values(v.values)[0]
        if (val !== undefined && !eq((n as unknown as Ov)[k], val)) patch[k] = val
      }
      if (Object.keys(patch).length) {
        if (nodes === doc.nodes) nodes = { ...doc.nodes }
        nodes[id] = { ...n, ...patch }
      }
    }
    n.children.forEach((c) => walk(c, m))
  }
  const mode = doc.mode ?? (doc.modes ?? ['light'])[0]
  doc.root.forEach((r) => walk(r, mode))
  return nodes === doc.nodes ? doc : { ...doc, nodes }
}

/** Todo el sistema de diseño: recoger lo editado (si hay estado anterior), rehacer instancias y resolver variables. */
export function syncDesign(prev: Doc | null, next: Doc): Doc {
  let d = prev ? capture(prev, next) : next
  d = build(d)
  return resolveVars(d)
}

// ───────────────────────── Acciones ─────────────────────────

/** Copia de un principal como instancia nueva (sus hijos los pone la sincronización). */
export function makeInstance(doc: Doc, mainId: string, id: string, parent: string | null, x: number, y: number): TNode {
  const M = doc.nodes[mainId]
  return { ...M, id, parent, x, y, children: [], name: M.name, main: undefined, set: undefined, variantProps: undefined, instanceOf: mainId, overrides: {}, ref: undefined }
}

/** Separar una instancia: deja de seguir a su principal (sus hijos pasan a ser nodos normales). */
export function detach(doc: Doc, id: string): Doc {
  const nodes = { ...doc.nodes }
  const clear = (i: string) => {
    const n = nodes[i]
    nodes[i] = { ...n, ref: undefined, instanceOf: i === id ? undefined : n.instanceOf, overrides: i === id ? undefined : n.overrides }
    n.children.forEach(clear)
  }
  clear(id)
  return { ...doc, nodes }
}

/** Cambiar de variante: otro principal del mismo conjunto. Los overrides se pasan por nombre de capa. */
export function switchVariant(doc: Doc, instId: string, mainId: string): Doc {
  const I = doc.nodes[instId]
  const from = doc.nodes[I.instanceOf!]
  const to = doc.nodes[mainId]
  if (!from || !to) return doc
  const paths = (root: TNode) => {
    const m = new Map<string, string>()
    const walk = (id: string, path: string) => {
      const n = doc.nodes[id]
      m.set(path + n.name, id)
      n.children.forEach((c) => walk(c, path + n.name + '/'))
    }
    root.children.forEach((c) => walk(c, ''))
    return m
  }
  const a = paths(from), b = paths(to)
  const byId = new Map([...a].map(([p, id]) => [id, p]))
  const overrides: Record<string, Ov> = {}
  for (const [ref, o] of Object.entries(I.overrides ?? {})) {
    if (ref === '$self') { overrides.$self = o; continue }
    const target = b.get(byId.get(ref) ?? '')
    if (target) overrides[target] = o
  }
  return { ...doc, nodes: { ...doc.nodes, [instId]: { ...I, instanceOf: mainId, overrides } } }
}

/** Variantes de un conjunto: propiedades y sus valores posibles. */
export function variantOptions(doc: Doc, mainId: string): { set: TNode; props: Record<string, string[]> } | null {
  const M = doc.nodes[mainId]
  const set = M?.parent ? doc.nodes[M.parent] : undefined
  if (!set?.set) return null
  const props: Record<string, string[]> = {}
  for (const c of set.children) for (const [k, v] of Object.entries(doc.nodes[c]?.variantProps ?? {})) (props[k] ??= []).includes(v) || props[k].push(v)
  return { set, props }
}

export type { Variable }

// Valores "de pantalla" que pisan al documento mientras algo se anima.
// El documento guarda siempre el valor final; la animación solo cambia lo que se pinta.
import { useSyncExternalStore } from 'react'
import type { Doc, TNode } from './doc.ts'

export type Override = Partial<TNode> & {
  /** 0–1: progreso del trazo del contorno (elementos nuevos). */
  _draw?: number
  /** 0–1: opacidad del relleno durante el dibujo. */
  _fill?: number
  /** Letras visibles del texto (efecto máquina de escribir). */
  _chars?: number
  /** Escala visual (al borrar). */
  _scale?: number
}

const overrides = new Map<string, Override>()
const byId = new Map<string, Set<() => void>>()
const frameListeners = new Set<() => void>()
let version = 0

export function setOverride(id: string, o: Override | null) {
  if (o) overrides.set(id, o)
  else if (!overrides.delete(id)) return
  byId.get(id)?.forEach((l) => l())
  bump()
}
export function getOverride(id: string) {
  return overrides.get(id)
}
export function clearOverrides() {
  const ids = [...overrides.keys()]
  overrides.clear()
  ids.forEach((id) => byId.get(id)?.forEach((l) => l()))
  bump()
}

/** Avisa a la capa de superposición (cursor, halos, selección) de que hay un fotograma nuevo. */
export function bump() {
  version++
  frameListeners.forEach((l) => l())
}

export function useOverride(id: string): Override | undefined {
  return useSyncExternalStore(
    (l) => {
      let set = byId.get(id)
      if (!set) byId.set(id, (set = new Set()))
      set.add(l)
      return () => set!.delete(l)
    },
    () => overrides.get(id),
  )
}

export function useFrame(): number {
  return useSyncExternalStore(
    (l) => {
      frameListeners.add(l)
      return () => frameListeners.delete(l)
    },
    () => version,
  )
}

/** Nodo tal como se ve ahora mismo (documento + animación). */
export function shown(doc: Doc, id: string): TNode | undefined {
  const n = doc.nodes[id]
  const o = overrides.get(id)
  return n && o ? { ...n, ...o } : n
}

export function shownBounds(doc: Doc, id: string) {
  let x = 0
  let y = 0
  let n = shown(doc, id)
  const w = n?.w ?? 0
  const h = n?.h ?? 0
  while (n) {
    x += n.x
    y += n.y
    n = n.parent ? shown(doc, n.parent) : undefined
  }
  return { x, y, w, h }
}

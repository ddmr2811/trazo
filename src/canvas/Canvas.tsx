import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { Distances } from './Distances.tsx'
import { NodeView } from './NodeView.tsx'
import { Overlay } from './Overlay.tsx'
import { snapEdge, snapMove, snapTargets, guidesFor } from './snap.ts'
import { commit, getState, live, restore, select, setState, useStore, type Rect, type State } from '../store.ts'
import { absBounds, absPos, defaults, frameAt, insertNode, isAncestor, newId, reparent, updateNode, type Doc, type NodeType } from '../doc.ts'
import { scaleNode } from '../edit.ts'
import { finishPen, setWorldSubs, worldSubs } from '../vector.ts'
import type { Sub } from '../../shared/path.ts'
import { shownBounds } from '../overrides.ts'
import { openSelectionMenu } from '../panels/SelectionMenu.tsx'

const MIN_Z = 0.02
const MAX_Z = 64
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export function zoomAt(px: number, py: number, z2: number) {
  stopFly()
  const { camera: c } = getState()
  const z = clamp(z2, MIN_Z, MAX_Z)
  setState({ camera: { z, x: px - ((px - c.x) * z) / c.z, y: py - ((py - c.y) * z) / c.z } })
}

type Camera = State['camera']
// Tamaño del lienzo para el que vale la cámara: al cambiar (paneles, ventana) se conserva el centro.
let fitted: { w: number; h: number } | null = null
/** Quien encuadra a mano (ajustar, diapositivas) avisa del tamaño que ha usado. */
export function fittedTo(w: number, h: number) {
  fitted = { w, h }
}

let fly = 0
export function stopFly() {
  cancelAnimationFrame(fly)
  fly = 0
}
/** Lleva la cámara a otro encuadre con un viaje corto (sin animación si se pide menos movimiento). */
export function flyTo(to: Camera, size: { w: number; h: number }) {
  stopFly()
  fittedTo(size.w, size.h)
  const from = getState().camera
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setState({ camera: to })
  const cx = (c: Camera) => (size.w / 2 - c.x) / c.z
  const cy = (c: Camera) => (size.h / 2 - c.y) / c.z
  const a = { x: cx(from), y: cy(from) }
  const b = { x: cx(to), y: cy(to) }
  const t0 = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / 260)
    const k = 1 - Math.pow(1 - t, 3)
    const z = from.z * Math.pow(to.z / from.z, k)
    const x = a.x + (b.x - a.x) * k
    const y = a.y + (b.y - a.y) * k
    // El panel puede plegarse durante la animación. Mantén el destino en el centro actual.
    const { w, h } = fitted ?? size
    setState({ camera: { z, x: w / 2 - x * z, y: h / 2 - y * z } })
    fly = t < 1 ? requestAnimationFrame(step) : 0
  }
  fly = requestAnimationFrame(step)
}

type Touch = { x: number; y: number }
type Before = Pick<State, 'doc' | 'past' | 'future' | 'selection' | 'pen' | 'editingPath' | 'editingText' | 'tool'>

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

type Gesture =
  | { kind: 'pan'; lx: number; ly: number }
  | { kind: 'move'; before: Doc; sx: number; sy: number; orig: Map<string, { x: number; y: number }>; abs: Map<string, { x: number; y: number }>; box: Rect; targets: Rect[]; started: boolean }
  | { kind: 'resize'; before: Doc; id: string; handle: Handle; sx: number; sy: number; b: Rect; parent: { x: number; y: number }; targets: Rect[] }
  | { kind: 'create'; before: Doc; id: string; type: NodeType; sx: number; sy: number; parent: { x: number; y: number } }
  | { kind: 'marquee'; sx: number; sy: number; base: string[] }
  | { kind: 'rotate'; before: Doc; id: string; cx: number; cy: number; a0: number; r0: number }
  | { kind: 'pen' }
  | { kind: 'pathpt'; before: Doc; id: string; subs: Sub[]; s: number; i: number; part: 'a' | 'c1' | 'c2'; sx: number; sy: number }

export function Canvas() {
  const ref = useRef<HTMLDivElement>(null)
  const camera = useStore((s) => s.camera)
  const root = useStore((s) => s.doc.root)
  const tool = useStore((s) => s.tool)
  const gesture = useRef<Gesture | null>(null)
  const [space, setSpace] = useState(false)
  const [panning, setPanning] = useState(false)
  // Dedos sobre el lienzo, pellizco en curso y estado de antes del gesto (para deshacerlo sin historial).
  const touches = useRef(new Map<number, Touch>())
  const pinch = useRef<{ d0: number; z0: number; wx: number; wy: number } | null>(null)
  const before = useRef<Before | null>(null)
  // Una edición externa (IA, deshacer, abrir otro documento) invalida la copia del gesto.
  const lastChange = useRef<Pick<State, 'doc' | 'past' | 'future'> | null>(null)
  const isCurrent = () => {
    const s = getState(), last = lastChange.current
    return last && last.doc === s.doc && last.past === s.past && last.future === s.future
  }

  /** Cancela el gesto en curso y deja el documento, la selección y el historial como estaban al empezar. */
  const cancelGesture = () => {
    gesture.current = null
    setPanning(false)
    const b = before.current
    before.current = null
    if (b && isCurrent()) restore(b)
    lastChange.current = null
    setState({ guides: [], marquee: null })
  }

  const track = (handle: (e: RPE) => void) => (e: RPE) => {
    if (before.current && !isCurrent()) cancelGesture()
    handle(e)
    if (before.current) {
      const { doc, past, future } = getState()
      lastChange.current = { doc, past, future }
    } else lastChange.current = null
  }

  const startPinch = () => {
    const [a, b] = [...touches.current.values()]
    const r = ref.current!.getBoundingClientRect()
    const c = getState().camera
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top
    pinch.current = { d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: c.z, wx: (mx - c.x) / c.z, wy: (my - c.y) / c.z }
  }

  const toWorld = (cx: number, cy: number) => {
    const r = ref.current!.getBoundingClientRect()
    const { camera: c } = getState()
    return { x: (cx - r.left - c.x) / c.z, y: (cy - r.top - c.y) / c.z, px: cx - r.left, py: cy - r.top }
  }

  useEffect(() => {
    const el = ref.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      stopFly()
      const r = el.getBoundingClientRect()
      const { camera: c } = getState()
      const k = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) {
        const d = clamp(e.deltaY * k, -40, 40)
        zoomAt(e.clientX - r.left, e.clientY - r.top, c.z * Math.exp(-d * 0.012))
      } else {
        const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k
        const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k
        setState({ camera: { ...c, x: c.x - dx, y: c.y - dy } })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect
      if (!w || !h) return
      if (fitted && getState().presenting === null && (Math.abs(w - fitted.w) > 0.5 || Math.abs(h - fitted.h) > 0.5)) {
        const dx = (w - fitted.w) / 2, dy = (h - fitted.h) / 2
        setState((s) => ({ camera: { ...s.camera, x: s.camera.x + dx, y: s.camera.y + dy } }))
      }
      fitted = { w, h }
    })
    ro.observe(el)
    // Escape durante un gesto lo deshace entero (antes de que el atajo general cambie la selección).
    const panic = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (!gesture.current && !pinch.current)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      pinch.current = null
      cancelGesture()
    }
    window.addEventListener('keydown', panic, true)
    // Chromium activa :focus-visible al pulsar Espacio incluso tras un clic.
    // Conservamos el origen del foco hasta que se abandone el botón.
    let clicked: HTMLButtonElement | null = null
    const click = (e: MouseEvent) => {
      // En click ya se sabe si el navegador dio foco al botón. Un clic de teclado tiene detail 0.
      const button = e.target instanceof Element ? e.target.closest('button') : null
      clicked = e.detail > 0 && button === document.activeElement ? button : null
    }
    const blur = (e: FocusEvent) => { if (e.target === clicked) clicked = null }
    window.addEventListener('click', click, true)
    window.addEventListener('focusout', blur, true)
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTyping(e)) {
        if (!(e.target instanceof HTMLButtonElement) || e.target === clicked) e.preventDefault()
        setSpace(true)
      }
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      el.removeEventListener('wheel', onWheel)
      ro.disconnect()
      window.removeEventListener('keydown', panic, true)
      window.removeEventListener('click', click, true)
      window.removeEventListener('focusout', blur, true)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const onPointerDown = (e: RPE) => {
    // Confirma el campo antes de cambiar la selección y desmontar el inspector.
    const field = document.activeElement
    if (field instanceof HTMLInputElement && field.closest('.props')) field.blur()
    if (e.button === 2) return
    stopFly()
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      ref.current!.setPointerCapture(e.pointerId)
      // Segundo dedo: lo que empezó el primero se deshace y pasa a ser zoom y desplazamiento de la vista.
      if (touches.current.size === 2) {
        cancelGesture()
        startPinch()
        return
      }
      if (pinch.current || touches.current.size > 2) return
    }
    const s = getState()
    if (s.editingText) return
    const w = toWorld(e.clientX, e.clientY)
    ref.current!.setPointerCapture(e.pointerId)
    before.current = { doc: s.doc, past: s.past, future: s.future, selection: s.selection, pen: s.pen, editingPath: s.editingPath, editingText: s.editingText, tool: s.tool }

    if (e.button === 1 || space || s.tool === 'hand') {
      gesture.current = { kind: 'pan', lx: e.clientX, ly: e.clientY }
      setPanning(true)
      return
    }
    // Pluma: cada clic pone un punto; arrastrar saca sus tiradores (curva); clic en el primero cierra.
    if (s.tool === 'pen' && !s.aiBusy && !s.embed.readOnly) {
      const pts = s.pen?.pts ?? []
      if (pts.length >= 2 && Math.hypot(w.x - pts[0].x, w.y - pts[0].y) * s.camera.z < 9) return finishPen(true)
      setState({ pen: { pts: [...pts, { x: w.x, y: w.y }], cursor: { x: w.x, y: w.y } }, selection: [] })
      gesture.current = { kind: 'pen' }
      return
    }
    // Editar puntos: arrastrar un punto o un tirador.
    const pt = (e.target as HTMLElement).closest('[data-pathpt]')?.getAttribute('data-pathpt')
    if (pt && s.editingPath && !s.aiBusy && !s.embed.readOnly) {
      const [si, ii, part] = pt.split(':')
      gesture.current = { kind: 'pathpt', before: s.doc, id: s.editingPath, subs: worldSubs(s.doc, s.editingPath), s: Number(si), i: Number(ii), part: part as 'a' | 'c1' | 'c2', sx: w.x, sy: w.y }
      return
    }
    if (s.editingPath) setState({ editingPath: null })
    const handle = (e.target as HTMLElement).closest('[data-handle]')?.getAttribute('data-handle') as Handle | 'rot' | null
    if (handle === 'rot' && s.selection.length === 1 && !s.aiBusy && !s.embed.readOnly) {
      const id = s.selection[0]
      const b = shownBounds(s.doc, id)
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2
      gesture.current = { kind: 'rotate', before: s.doc, id, cx, cy, a0: Math.atan2(w.y - cy, w.x - cx), r0: s.doc.nodes[id].rotation ?? 0 }
      return
    }
    if (handle && handle !== 'rot' && s.selection.length === 1 && !s.aiBusy && !s.embed.readOnly) {
      const id = s.selection[0]
      const n = s.doc.nodes[id]
      gesture.current = { kind: 'resize', before: s.doc, id, handle, sx: w.x, sy: w.y, b: absBounds(s.doc, id),
        parent: n.parent ? absPos(s.doc, n.parent) : { x: 0, y: 0 }, targets: snapTargets(s.doc, [id]) }
      return
    }
    if (s.tool !== 'select' && s.tool !== 'scale') {
      if (s.aiBusy || s.embed.readOnly) return
      const type = s.tool as NodeType
      const parentId = frameAt(s.doc, w.x, w.y)
      const parent = parentId ? absPos(s.doc, parentId) : { x: 0, y: 0 }
      const id = newId(s.doc, defaults(type, 'x').name)
      const base = defaults(type, id)
      const node = { ...base, parent: parentId, x: Math.round(w.x - parent.x), y: Math.round(w.y - parent.y),
        w: type === 'text' ? base.w : 1, h: type === 'text' ? base.h : 1, name: `${base.name} ${Object.keys(s.doc.nodes).length + 1}` }
      if (type === 'frame' && !parentId) node.fill = '#ffffff'
      live(insertNode(s.doc, node))
      select([id])
      if (type === 'text') {
        commit(getState().doc, s.doc)
        setState({ tool: 'select', editingText: id })
        return
      }
      gesture.current = { kind: 'create', before: s.doc, id, type, sx: w.x, sy: w.y, parent }
      return
    }

    const hit = (e.target as HTMLElement).closest('[data-node]')?.getAttribute('data-node')
    if (hit && s.doc.nodes[hit]) {
      let sel = s.selection
      if (e.shiftKey) sel = sel.includes(hit) ? sel.filter((i) => i !== hit) : [...sel, hit]
      else if (!sel.includes(hit)) sel = [hit]
      select(sel)
      if (s.aiBusy || s.embed.readOnly || !sel.includes(hit)) return
      const tops = sel.filter((id) => !sel.some((o) => o !== id && isAncestor(s.doc, o, id)))
      const orig = new Map(tops.map((id) => [id, { x: s.doc.nodes[id].x, y: s.doc.nodes[id].y }]))
      const abs = new Map(tops.map((id) => [id, absPos(s.doc, id)]))
      gesture.current = { kind: 'move', before: s.doc, sx: w.x, sy: w.y, orig, abs, box: unionBounds(s.doc, tops), targets: snapTargets(s.doc, tops), started: false }
      return
    }
    gesture.current = { kind: 'marquee', sx: w.x, sy: w.y, base: e.shiftKey ? s.selection : [] }
    if (!e.shiftKey) select([])
  }

  const onPointerMove = (e: RPE) => {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const p = pinch.current
      if (p) {
        if (touches.current.size < 2) return
        const [a, b] = [...touches.current.values()]
        const r = ref.current!.getBoundingClientRect()
        const z = clamp(p.z0 * Math.hypot(a.x - b.x, a.y - b.y) / p.d0, MIN_Z, MAX_Z)
        const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top
        setState({ camera: { z, x: mx - p.wx * z, y: my - p.wy * z } })
        return
      }
    }
    const g = gesture.current
    const s = getState()
    if (!g && s.pen) {
      const w = toWorld(e.clientX, e.clientY)
      setState({ pen: { ...s.pen, cursor: { x: w.x, y: w.y } } })
      return
    }
    if (!g) {
      const hit = (e.target as HTMLElement).closest('[data-node]')?.getAttribute('data-node') ?? null
      if (hit !== s.hover) setState({ hover: hit })
      return
    }
    const w = toWorld(e.clientX, e.clientY)
    const thr = 6 / s.camera.z
    if (g.kind === 'pan') {
      setState({ camera: { ...s.camera, x: s.camera.x + e.clientX - g.lx, y: s.camera.y + e.clientY - g.ly } })
      g.lx = e.clientX
      g.ly = e.clientY
    } else if (g.kind === 'move') {
      let dx = w.x - g.sx
      let dy = w.y - g.sy
      if (!g.started && Math.hypot(dx, dy) * s.camera.z < 3) return
      g.started = true
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      const sn = e.altKey ? { dx: 0, dy: 0, guides: [] } : snapMove({ ...g.box, x: g.box.x + dx, y: g.box.y + dy }, g.targets, thr)
      dx = Math.round(dx + sn.dx)
      dy = Math.round(dy + sn.dy)
      let d = g.before
      for (const [id, o] of g.orig) {
        const p = d.nodes[d.nodes[id].parent ?? '']
        // Dentro de un auto layout no se arrastra: se cambia de sitio en la fila o la columna.
        if (p?.layout) d = reparent(d, id, p.id, layoutIndex(d, p.id, id, w), false)
        else d = updateNode(d, id, { x: o.x + dx, y: o.y + dy })
      }
      setState({ doc: d, guides: sn.guides, hover: null })
    } else if (g.kind === 'resize') {
      const { b, handle } = g
      let l = b.x, t = b.y, r = b.x + b.w, bt = b.y + b.h
      const dx = w.x - g.sx, dy = w.y - g.sy
      if (handle.includes('w')) l = snapEdge(b.x + dx, 'x', g.targets, thr)
      if (handle.includes('e')) r = snapEdge(b.x + b.w + dx, 'x', g.targets, thr)
      if (handle.includes('n')) t = snapEdge(b.y + dy, 'y', g.targets, thr)
      if (handle.includes('s')) bt = snapEdge(b.y + b.h + dy, 'y', g.targets, thr)
      if (e.shiftKey && handle.length === 2 && b.w && b.h) {
        const ratio = b.w / b.h
        const nw = Math.abs(r - l), nh = Math.abs(bt - t)
        if (nw / ratio > nh) { const hh = nw / ratio; handle.includes('n') ? (t = bt - hh) : (bt = t + hh) }
        else { const ww = nh * ratio; handle.includes('w') ? (l = r - ww) : (r = l + ww) }
      }
      if (s.tool === 'scale' && b.w && b.h) {
        // K: escala proporcional, con todo lo de dentro (textos, bordes, márgenes…).
        const f = Math.max(0.01, Math.max(Math.abs(r - l) / b.w, Math.abs(bt - t) / b.h))
        const nw = b.w * f, nh = b.h * f
        const x = handle.includes('w') ? b.x + b.w - nw : b.x
        const y = handle.includes('n') ? b.y + b.h - nh : b.y
        const d = updateNode(scaleNode(g.before, g.id, f), g.id, { x: Math.round(x - g.parent.x), y: Math.round(y - g.parent.y) })
        setState({ doc: d, guides: [] })
        return
      }
      const box = { x: Math.round(Math.min(l, r)), y: Math.round(Math.min(t, bt)), w: Math.max(1, Math.round(Math.abs(r - l))), h: Math.max(1, Math.round(Math.abs(bt - t))) }
      // Cambiar el tamaño a mano lo deja fijo (deja de ajustarse al contenido o de rellenar).
      const fixed = { ...(handle.match(/[ew]/) && { sizeW: 'fixed' as const }), ...(handle.match(/[ns]/) && { sizeH: 'fixed' as const }) }
      const d = updateNode(g.before, g.id, { x: box.x - g.parent.x, y: box.y - g.parent.y, w: box.w, h: box.h, ...fixed })
      setState({ doc: d, guides: guidesFor(box, g.targets) })
    } else if (g.kind === 'pen' && s.pen) {
      // Arrastrar al poner un punto: tiradores simétricos (curva suave).
      const pts = [...s.pen.pts]
      const p = pts[pts.length - 1]
      if (Math.hypot(w.x - p.x, w.y - p.y) * s.camera.z > 3) pts[pts.length - 1] = { ...p, out: { x: w.x, y: w.y }, in: { x: 2 * p.x - w.x, y: 2 * p.y - w.y } }
      setState({ pen: { pts, cursor: { x: w.x, y: w.y } } })
    } else if (g.kind === 'pathpt') {
      const dx = w.x - g.sx, dy = w.y - g.sy
      const subs: Sub[] = g.subs.map((x) => ({ ...x, start: { ...x.start }, segs: x.segs.map((y) => ({ ...y, c1: { ...y.c1 }, c2: { ...y.c2 }, to: { ...y.to } })) }))
      const sub = subs[g.s]
      const mv = (p: { x: number; y: number }) => { p.x += dx; p.y += dy }
      if (g.part === 'a') {
        // Un punto se lleva sus dos tiradores. El índice -1 es el punto de partida.
        const prev = g.i < 0 ? (sub.closed ? sub.segs[sub.segs.length - 1] : undefined) : sub.segs[g.i]
        const next = sub.segs[g.i + 1] ?? (sub.closed && g.i === sub.segs.length - 1 ? sub.segs[0] : undefined)
        if (g.i < 0) mv(sub.start)
        if (prev) { mv(prev.to); prev.line ? (prev.c2 = { ...prev.to }) : mv(prev.c2) }
        if (g.i === sub.segs.length - 1 && sub.closed) mv(sub.start)
        if (next) { next.line ? (next.c1 = { ...(g.i < 0 ? sub.start : prev!.to) }) : mv(next.c1) }
      } else {
        const seg = sub.segs[g.i]
        mv(seg[g.part])
        seg.line = false
      }
      setState({ doc: setWorldSubs(g.before, g.id, subs) })
    } else if (g.kind === 'rotate') {
      let r = g.r0 + ((Math.atan2(w.y - g.cy, w.x - g.cx) - g.a0) * 180) / Math.PI
      r = e.shiftKey ? Math.round(r / 15) * 15 : Math.round(r)
      r = ((r + 540) % 360) - 180
      setState({ doc: updateNode(g.before, g.id, { rotation: r }) })
    } else if (g.kind === 'create') {
      let x2 = w.x, y2 = w.y
      if (e.shiftKey) {
        const m = Math.max(Math.abs(x2 - g.sx), Math.abs(y2 - g.sy))
        x2 = g.sx + Math.sign(x2 - g.sx || 1) * m
        y2 = g.sy + Math.sign(y2 - g.sy || 1) * m
      }
      const box = { x: Math.round(Math.min(g.sx, x2)), y: Math.round(Math.min(g.sy, y2)), w: Math.max(1, Math.round(Math.abs(x2 - g.sx))), h: Math.max(1, Math.round(Math.abs(y2 - g.sy))) }
      setState({ doc: updateNode(s.doc, g.id, { x: box.x - g.parent.x, y: box.y - g.parent.y, w: box.w, h: box.h }) })
    } else if (g.kind === 'marquee') {
      const m = { x: Math.min(g.sx, w.x), y: Math.min(g.sy, w.y), w: Math.abs(w.x - g.sx), h: Math.abs(w.y - g.sy) }
      const inside = s.doc.root.filter((id) => {
        const n = s.doc.nodes[id]
        if (n.hidden) return false
        const b = absBounds(s.doc, id)
        return b.x < m.x + m.w && b.x + b.w > m.x && b.y < m.y + m.h && b.y + b.h > m.y
      })
      setState({ marquee: m, selection: [...new Set([...g.base, ...inside])] })
    }
  }

  /** Un dedo que se levanta tras un pellizco no hace nada hasta que se levantan todos. */
  const endTouch = (e: RPE) => {
    if (e.pointerType !== 'touch') return false
    touches.current.delete(e.pointerId)
    if (!pinch.current) return false
    if (!touches.current.size) pinch.current = null
    return true
  }

  const onPointerCancel = (e: RPE) => {
    if (endTouch(e)) return
    cancelGesture()
  }

  const onPointerUp = (e: RPE) => {
    if (endTouch(e)) return
    before.current = null
    const g = gesture.current
    gesture.current = null
    setPanning(false)
    if (!g) return
    const s = getState()
    if (g.kind === 'move' && g.started) {
      // Soltar dentro (o fuera) de un frame cambia el padre, como en Figma.
      const w = toWorld(e.clientX, e.clientY)
      let d = s.doc
      for (const id of g.orig.keys()) {
        const n = d.nodes[id]
        if (n.type === 'frame' && !n.parent) continue
        const target = frameAt(d, w.x, w.y, (f) => f === id || isAncestor(d, id, f))
        if (target === n.parent) continue
        const fromLayout = !!d.nodes[n.parent ?? '']?.layout
        d = reparent(d, id, target, target && d.nodes[target].layout ? layoutIndex(d, target, id, w) : undefined)
        if (fromLayout) {
          // Sale de un auto layout: va donde se soltó, no donde estaba en la fila.
          const a = g.abs.get(id)!
          const pa = target ? absPos(d, target) : { x: 0, y: 0 }
          d = updateNode(d, id, { x: Math.round(a.x + w.x - g.sx - pa.x), y: Math.round(a.y + w.y - g.sy - pa.y), sizeW: d.nodes[id].sizeW === 'fill' ? 'fixed' : d.nodes[id].sizeW, sizeH: d.nodes[id].sizeH === 'fill' ? 'fixed' : d.nodes[id].sizeH })
        }
      }
      commit(d, g.before)
    } else if (g.kind === 'rotate' || g.kind === 'pathpt' || g.kind === 'resize') {
      commit(s.doc, g.before)
    } else if (g.kind === 'create') {
      const n = s.doc.nodes[g.id]
      let d = s.doc
      if (n.w < 4 && n.h < 4) {
        const def = defaults(g.type, g.id)
        d = updateNode(d, g.id, { w: def.w, h: def.h })
      }
      commit(d, g.before)
      setState({ tool: 'select' })
    }
    setState({ guides: [], marquee: null })
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    const s = getState()
    // Con el puntero capturado por el lienzo, el doble clic llega al lienzo: se mira qué hay debajo.
    const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
    const hit = under?.closest('[data-node]')?.getAttribute('data-node')
    if (hit && s.doc.nodes[hit]?.type === 'text' && !s.aiBusy && !s.embed.readOnly) setState({ editingText: hit, selection: [hit] })
    if (hit && s.doc.nodes[hit]?.type === 'path' && !s.aiBusy && !s.embed.readOnly) setState({ editingPath: hit, selection: [hit] })
  }

  // Clic derecho sobre una capa: se selecciona (si no lo estaba) y salen sus acciones.
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    if (gesture.current || pinch.current) return
    const s = getState()
    const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
    const hit = under?.closest('[data-node]')?.getAttribute('data-node')
    if (hit && s.doc.nodes[hit] && !s.selection.includes(hit)) select([hit])
    if (getState().selection.length) openSelectionMenu(e.clientX, e.clientY)
  }

  const dot = 24 * camera.z
  const cursor = panning ? 'grabbing' : space || tool === 'hand' ? 'grab' : tool === 'select' || tool === 'scale' ? 'default' : tool === 'text' ? 'text' : 'crosshair'
  return (
    <div
      ref={ref}
      className="canvas"
      style={{
        cursor,
        backgroundSize: `${dot}px ${dot}px`,
        backgroundPosition: `${camera.x}px ${camera.y}px`,
        backgroundImage: camera.z > 0.25 ? undefined : 'none',
      }}
      onPointerDown={track(onPointerDown)}
      onPointerMove={track(onPointerMove)}
      onPointerUp={track(onPointerUp)}
      onPointerCancel={onPointerCancel}
      onPointerLeave={() => !gesture.current && setState({ hover: null })}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      <div className="world" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.z})` }}>
        {root.map((id) => <NodeView key={id} id={id} />)}
      </div>
      <Overlay />
      <Distances canvas={ref} />
    </div>
  )
}

/** Sitio en un auto layout según dónde está el puntero (antes del primer hermano cuyo centro queda detrás). */
function layoutIndex(d: Doc, parent: string, id: string, w: { x: number; y: number }) {
  const p = d.nodes[parent]
  const row = p.layout!.dir === 'row'
  const sib = p.children.filter((c) => c !== id)
  const i = sib.findIndex((c) => {
    const b = absBounds(d, c)
    return row ? w.x < b.x + b.w / 2 : w.y < b.y + b.h / 2
  })
  return i < 0 ? sib.length : i
}

export function unionBounds(doc: Doc, ids: string[]): Rect {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  for (const id of ids) {
    const b = absBounds(doc, id)
    x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h)
  }
  return Number.isFinite(x1) ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : { x: 0, y: 0, w: 0, h: 0 }
}

export function isTyping(e: Event) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

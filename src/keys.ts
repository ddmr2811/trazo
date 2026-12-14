// Atajos de teclado (los de Figma) y portapapeles.
import { EMBEDDED, commit, getState, redo, select, setState, undo, type Tool } from './store.ts'
import { absPos, defaults, duplicate, extract, frameAt, insertNode, newId, pasteNodes, removeNode, reparent, updateNode, type TNode } from './doc.ts'
import { fittedTo, flyTo, isTyping, stopFly, unionBounds, zoomAt } from './canvas/Canvas.tsx'
import { exportPng, openDoc, saveDoc } from './io.ts'
import { embedSave } from './embed.ts'
import { alignSelection, autoLayoutSelection, createComponent, detachSelection, distributeSelection, flipSelection, groupSelection, importSvgText, ungroupSelection } from './commands.ts'
import { finishPen } from './vector.ts'
import { present, slides } from './share.ts'

const TOOLS: Record<string, Tool> = { v: 'select', f: 'frame', a: 'frame', r: 'rect', o: 'ellipse', t: 'text', h: 'hand', k: 'scale', p: 'pen' }
const CLIP_TAG = 'trazo/nodes:'
let clipboard: TNode[] = []

function canvasSize() {
  const el = document.querySelector('.canvas')!.getBoundingClientRect()
  return { w: el.width, h: el.height }
}

/** Mismo centro para encuadrar y para identificar el frame bajo la vista útil. */
function viewArea(canvas: DOMRect) {
  const bar = document.querySelector('.prompt-bar:not([hidden])') ?? document.querySelector('.tools')
  const nav = document.querySelector('.view-nav')?.getBoundingClientRect()
  const barBox = bar?.getBoundingClientRect()
  const available = barBox?.height ? barBox.top - canvas.top : canvas.height
  const pad = Math.max(0, Math.min(64, canvas.width * 0.08, available * 0.12))
  // Reserva también sitio para el título del marco, las cotas y el tirador de giro.
  const top = Math.max(pad, nav?.height ? nav.bottom - canvas.top + 34 : 0)
  return { pad, height: available - pad - top, center: (available - pad + top) / 2 }
}

/** Cámara que encuadra unas capas (o toda la página) en el hueco libre del lienzo. */
export function fitCamera(ids?: string[]) {
  const s = getState()
  const list = ids?.length ? ids : s.doc.root
  const canvas = document.querySelector('.canvas')!.getBoundingClientRect()
  const size = { w: canvas.width, h: canvas.height }
  if (!list.length) return { camera: { x: 80, y: 80, z: 1 }, size }
  const b = unionBounds(s.doc, list)
  const { pad, height, center } = viewArea(canvas)
  const z = Math.min(4, Math.max(0.02, Math.min((size.w - pad * 2) / Math.max(b.w, 1), height / Math.max(b.h, 1))))
  return { camera: { z, x: size.w / 2 - (b.x + b.w / 2) * z, y: center - (b.y + b.h / 2) * z }, size }
}

/** Encuadra unas capas o toda la página; `animate` hace un viaje corto en vez de un salto. */
export function zoomToFit(ids?: string[], animate = false) {
  const { camera, size } = fitCamera(ids)
  if (animate) return flyTo(camera, size)
  stopFly()
  fittedTo(size.w, size.h)
  setState({ camera })
}

/** Frame de nivel superior que se está viendo: el que contiene el centro del lienzo o el más cercano. */
export function currentFrame(list = slides()) {
  if (list.length < 2) return list.length - 1
  const s = getState()
  const el = document.querySelector('.canvas')?.getBoundingClientRect()
  if (!el) return -1
  const c = s.camera
  const x = (el.width / 2 - c.x) / c.z
  const y = (viewArea(el).center - c.y) / c.z
  let best = -1
  let score = Infinity
  list.forEach((id, i) => {
    const n = s.doc.nodes[id]
    const out = Math.hypot(Math.max(n.x - x, 0, x - n.x - n.w), Math.max(n.y - y, 0, y - n.y - n.h))
    const d = (out ? 1e9 + out : 0) + Math.hypot(n.x + n.w / 2 - x, n.y + n.h / 2 - y)
    if (d < score) { score = d; best = i }
  })
  return best
}

/** Anterior (-1) o siguiente (1) frame de la página, en orden de lectura. La selección no cambia. */
export function goFrame(dir: 1 | -1) {
  const list = slides()
  const i = currentFrame(list)
  if (i < 0) return
  const to = Math.max(0, Math.min(list.length - 1, i + dir))
  zoomToFit([list[to]], true)
}

export function zoomBy(f: number) {
  const { w, h } = canvasSize()
  zoomAt(w / 2, h / 2, getState().camera.z * f)
}

export function deleteSelection() {
  const s = getState()
  if (!s.selection.length || s.aiBusy) return
  let d = s.doc
  for (const id of s.selection) d = removeNode(d, id)
  commit(d)
  select([])
}

export function duplicateSelection() {
  const s = getState()
  if (!s.selection.length || s.aiBusy) return
  let d = s.doc
  const ids: string[] = []
  for (const id of s.selection) {
    const r = duplicate(d, id)
    d = r.doc
    ids.push(r.id)
  }
  commit(d)
  select(ids)
}

function nudge(dx: number, dy: number) {
  const s = getState()
  if (!s.selection.length || s.aiBusy) return
  let d = s.doc
  for (const id of s.selection) d = updateNode(d, id, { x: d.nodes[id].x + dx, y: d.nodes[id].y + dy })
  commit(d)
}

function restack(dir: 1 | -1, toEnd: boolean) {
  const s = getState()
  if (s.aiBusy) return
  let d = s.doc
  for (const id of s.selection) {
    const n = d.nodes[id]
    const list = n.parent ? d.nodes[n.parent].children : d.root
    const i = list.indexOf(id)
    const to = toEnd ? (dir > 0 ? list.length : 0) : Math.max(0, i + dir)
    d = reparent(d, id, n.parent, to, false)
  }
  commit(d)
}

/** Centro del lienzo visible en coordenadas del mundo. */
export function viewCenter() {
  const { w, h } = canvasSize()
  const c = getState().camera
  return { x: (w / 2 - c.x) / c.z, y: (h / 2 - c.y) / c.z }
}

export function addImage(src: string, size?: { w: number; h: number }) {
  const s = getState()
  const id = newId(s.doc, 'imagen')
  const p = viewCenter()
  const w = size?.w ?? 320
  const h = size?.h ?? 240
  const parent = frameAt(s.doc, p.x, p.y)
  const pa = parent ? absPos(s.doc, parent) : { x: 0, y: 0 }
  const node: TNode = { ...defaults('image', id), src, w, h, parent, x: Math.round(p.x - w / 2 - pa.x), y: Math.round(p.y - h / 2 - pa.y) }
  commit(insertNode(s.doc, node))
  select([id])
}

function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((res) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight))
      res({ w: Math.round(img.naturalWidth * k), h: Math.round(img.naturalHeight * k) })
    }
    img.onerror = () => res({ w: 320, h: 240 })
    img.src = src
  })
}

export function installKeys() {
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return
    const s = getState()
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
    if (mod && k === 'y') { e.preventDefault(); redo(); return }
    if (mod && e.altKey && e.key === 'Enter') { e.preventDefault(); present(0); return }
    if (mod && k === 'p') { e.preventDefault(); setState({ palette: 'commands' }); return }
    if (mod && k === 'f') { e.preventDefault(); setState({ palette: 'find' }); return }
    if (mod && e.altKey && k === 'k') { e.preventDefault(); createComponent(); return }
    if (mod && e.altKey && k === 'b') { e.preventDefault(); detachSelection(); return }
    if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? ungroupSelection() : groupSelection(e.altKey ? 'frame' : 'group'); return }
    if (mod && k === 'd') { e.preventDefault(); duplicateSelection(); return }
    if (mod && k === 's') { e.preventDefault(); EMBEDDED ? embedSave() : saveDoc(); return }
    if (mod && k === 'o') { e.preventDefault(); if (!EMBEDDED) openDoc(); return }
    if (mod && e.shiftKey && k === 'e') { e.preventDefault(); exportPng(); return }
    if (mod && k === 'a') {
      e.preventDefault()
      const p = s.selection[0] ? s.doc.nodes[s.selection[0]]?.parent : null
      select(p ? s.doc.nodes[p].children : s.doc.root)
      return
    }
    if (mod && (k === '=' || k === '+')) { e.preventDefault(); zoomBy(1.25); return }
    if (mod && k === '-') { e.preventDefault(); zoomBy(0.8); return }
    if (mod && k === '0') { e.preventDefault(); zoomBy(1 / s.camera.z); return }
    if (mod && e.key === ']') { e.preventDefault(); restack(1, e.altKey); return }
    if (mod && e.key === '[') { e.preventDefault(); restack(-1, e.altKey); return }
    if (mod && e.shiftKey && k === 'h') {
      e.preventDefault()
      let d = s.doc
      for (const id of s.selection) d = updateNode(d, id, { hidden: !d.nodes[id].hidden })
      commit(d)
      return
    }
    if (mod) return
    if (e.altKey) {
      const A: Record<string, () => void> = e.shiftKey
        ? { h: () => distributeSelection('x'), v: () => distributeSelection('y') }
        : { a: () => alignSelection('left'), d: () => alignSelection('right'), w: () => alignSelection('top'), s: () => alignSelection('bottom'), h: () => alignSelection('hcenter'), v: () => alignSelection('vcenter') }
      const key = e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : k
      if (A[key]) { e.preventDefault(); A[key](); return }
    }
    if (e.shiftKey && k === 'a') { e.preventDefault(); autoLayoutSelection(); return }
    if (e.shiftKey && k === 'h') { e.preventDefault(); flipSelection('x'); return }
    if (e.shiftKey && k === 'v') { e.preventDefault(); flipSelection('y'); return }
    if (e.shiftKey && e.code === 'Digit1') { zoomToFit(); return }
    if (e.shiftKey && e.code === 'Digit2') { zoomToFit(s.selection); return }
    if (e.shiftKey && e.code === 'Digit0') { zoomBy(1 / s.camera.z); return }
    if (e.code === 'KeyN' && !e.altKey) {
      e.preventDefault()
      const dir = e.shiftKey ? -1 : 1
      if (s.presenting !== null) present(s.presenting + dir)
      else goFrame(dir)
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); return }
    if (s.pen && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); finishPen(false); return }
    if (s.editingPath && (e.key === 'Escape' || e.key === 'Enter')) { setState({ editingPath: null }); return }
    if (e.shiftKey && k === 'i') { e.preventDefault(); setState({ palette: 'icons' }); return }
    if (e.key === 'Escape') {
      // Si se cierra una superficie superpuesta, no cambies además la capa activa.
      if (document.querySelector('.drawer-back, .view-nav .popover')) return
      const p = s.selection.length === 1 ? s.doc.nodes[s.selection[0]]?.parent : null
      setState({ selection: p ? [p] : [], tool: 'select' })
      return
    }
    if (e.key === 'Enter' && s.selection.length === 1) {
      const n = s.doc.nodes[s.selection[0]]
      if (n?.type === 'text') setState({ editingText: n.id })
      else if (n?.type === 'path') setState({ editingPath: n.id })
      else if (n?.children.length) select([...n.children])
      return
    }
    if (e.key.startsWith('Arrow')) {
      if ((e.target as Element).closest?.('[role=tablist], [role=radiogroup]')) return
      e.preventDefault()
      const d = e.shiftKey ? 10 : 1
      nudge(e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0)
      return
    }
    if (TOOLS[k] && !e.altKey) setState({ tool: TOOLS[k] })
  })

  window.addEventListener('copy', (e) => {
    if (isTyping(e)) return
    const s = getState()
    if (!s.selection.length) return
    clipboard = extract(s.doc, s.selection)
    e.clipboardData?.setData('text/plain', CLIP_TAG + JSON.stringify(clipboard))
    e.preventDefault()
  })
  window.addEventListener('cut', (e) => {
    if (isTyping(e)) return
    const s = getState()
    if (!s.selection.length) return
    clipboard = extract(s.doc, s.selection)
    e.clipboardData?.setData('text/plain', CLIP_TAG + JSON.stringify(clipboard))
    e.preventDefault()
    deleteSelection()
  })
  window.addEventListener('paste', async (e) => {
    if (isTyping(e)) return
    const s = getState()
    if (s.aiBusy) return
    const dt = e.clipboardData
    if (!dt) return
    const file = [...dt.files].find((f) => f.type.startsWith('image/'))
    if (file) {
      e.preventDefault()
      if (file.size > 2_000_000) return alert('La imagen pegada pesa demasiado (máx. 2 MB); usa una URL.')
      const url = await new Promise<string>((res) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result))
        r.readAsDataURL(file)
      })
      addImage(url, await imageSize(url))
      return
    }
    const text = dt.getData('text/plain').trim()
    // SVG pegado (de Figma, de un editor o de un archivo): capas editables.
    if (/^(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) {
      e.preventDefault()
      if (!importSvgText(text)) alert('No se ha podido leer ese SVG.')
      return
    }
    if (text.startsWith(CLIP_TAG)) {
      e.preventDefault()
      let nodes: TNode[] = clipboard
      try { nodes = JSON.parse(text.slice(CLIP_TAG.length)) } catch {}
      const sel = s.selection[0] ? s.doc.nodes[s.selection[0]] : undefined
      const parent = sel?.type === 'frame' && !nodes.some((n) => n.id === sel.id) ? sel.id : sel?.parent ?? null
      const r = pasteNodes(s.doc, nodes, parent && s.doc.nodes[parent] ? parent : null, 20)
      commit(r.doc)
      select(r.ids)
      return
    }
    if (/^https:\/\/\S+$/.test(text)) {
      e.preventDefault()
      addImage(text, await imageSize(`/api/img?url=${encodeURIComponent(text)}`))
    }
  })
}

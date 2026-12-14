import { absBounds, type Doc } from '../doc.ts'
import type { State } from '../store.ts'
import { modeOf, panelOff } from '../paint.ts'

export function measuringSelection(s: State) {
  return s.selection.length === 1 && s.tool === 'select' && !s.editingPath &&
    !s.editingText && !s.pen && !s.aiBusy && s.presenting === null ? s.selection[0] : null
}

type Dimension = { x: number; y: number; dx: number; dy: number }

function measurable(doc: Doc, id: string) {
  let n = doc.nodes[id]
  while (n) {
    if (n.hidden || n.rotation || n.flipX || n.flipY) return false
    if (panelOff(doc, n) || (n.web?.mode && n.web.mode !== modeOf(doc, n.id))) return false
    if (!n.parent) return true
    n = doc.nodes[n.parent]
  }
  return false
}

export function distances(doc: Doc, id: string, target: string): Dimension[] {
  if (id === target || !measurable(doc, id) || !measurable(doc, target)) return []
  const a = absBounds(doc, id), b = absBounds(doc, target)
  const right = a.x + a.w, bottom = a.y + a.h
  const endX = b.x + b.w, endY = b.y + b.h
  const cx = a.x + a.w / 2, cy = a.y + a.h / 2
  if (doc.nodes[id].parent === target && doc.nodes[target].type === 'frame') {
    if (a.x < b.x || a.y < b.y || right > endX || bottom > endY) return []
    return [
      { x: b.x, y: cy, dx: a.x - b.x, dy: 0 },
      { x: right, y: cy, dx: endX - right, dy: 0 },
      { x: cx, y: b.y, dx: 0, dy: a.y - b.y },
      { x: cx, y: bottom, dx: 0, dy: endY - bottom },
    ]
  }
  if (doc.nodes[id].parent !== doc.nodes[target].parent) return []
  const x = Math.min(right, endX), y = Math.min(bottom, endY)
  const dx = Math.max(a.x, b.x) - x, dy = Math.max(a.y, b.y) - y
  const lines: Dimension[] = []
  if (dx > 0) lines.push({ x, y: dy > 0 ? (a.y > b.y ? a.y : bottom) : y + dy / 2, dx, dy: 0 })
  if (dy > 0) lines.push({ x: dx > 0 ? (a.x > b.x ? endX : b.x) : x + dx / 2, y, dx: 0, dy })
  return lines
}

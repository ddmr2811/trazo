import { useEffect, useState, type RefObject } from 'react'
import { useStore } from '../store.ts'
import { distances, measuringSelection } from './measure.ts'

export function Distances({ canvas }: { canvas: RefObject<HTMLDivElement | null> }) {
  const id = useStore(measuringSelection)
  return id ? <Measurements key={id} id={id} canvas={canvas} /> : null
}

function Measurements({ id, canvas }: { id: string; canvas: RefObject<HTMLDivElement | null> }) {
  const doc = useStore(s => s.doc)
  const camera = useStore(s => s.camera)
  const [target, setTarget] = useState<string | null>(null)
  const [pinned, setPinned] = useState(false)
  useEffect(() => {
    const el = canvas.current!
    let over: string | null = null
    const leave = () => { over = null; setTarget(null) }
    const reset = () => { leave(); setPinned(false) }
    const move = (e: PointerEvent) => {
      if (e.buttons) return leave()
      over = (e.target as Element).closest('[data-node]')?.getAttribute('data-node') ?? null
      setTarget(e.altKey ? over : null)
    }
    const down = (e: PointerEvent) => e.button === 2 ? leave() : reset()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setTarget(e.type === 'keydown' ? over : null)
    }
    const toggle = () => { leave(); setPinned(value => !value) }
    const controller = new AbortController()
    const options = { signal: controller.signal }
    el.addEventListener('pointermove', move, options)
    el.addEventListener('pointerleave', leave, options)
    el.addEventListener('pointerdown', down, options)
    el.addEventListener('wheel', leave, options)
    window.addEventListener('keydown', key, options)
    window.addEventListener('keyup', key, { ...options, capture: true })
    window.addEventListener('blur', reset, options)
    window.addEventListener('trazo:margins', toggle, options)
    return () => controller.abort()
  }, [canvas])
  const other = pinned ? doc.nodes[id]?.parent : target
  if (!other) return null
  const margins = other === doc.nodes[id]?.parent
  const lines = distances(doc, id, other)
  if (!lines.length) return null
  const { x, y, z } = camera
  const viewport = canvas.current!
  // Centrar la cifra en la parte visible de una cota larga.
  const middle = (start: number, size: number, limit: number) =>
    (Math.max(0, -start) + Math.min(size, limit - start)) / 2
  return <svg className="overlay" width="100%" height="100%" aria-hidden data-margins={pinned || undefined}>
    {lines.map(({ x: left, y: top, dx, dy }, i) => {
      const w = dx * z, h = dy * z
      const label = String(Number((dx + dy).toFixed(2)))
      const width = 10 + 7 * label.length
      const horizontal = dx > 0 || (margins && i < 2)
      const px = x + left * z, py = y + top * z
      const tx = !horizontal ? 0 : w < width + 6
        ? (i === 0 && margins ? -width / 2 - 4 : w + width / 2 + 4)
        : middle(px, w, viewport.clientWidth)
      const ty = horizontal ? 0 : h < 22
        ? (i === 2 ? -21 : h + 21)
        : middle(py, h, viewport.clientHeight)
      return <g key={i} transform={`translate(${px} ${py})`}>
        <path stroke="#ff386b" d={horizontal ? `M0 -3v6M0 0H${w}m0 -3v6` : `M-3 0h6M0 0V${h}m-3 0h6`} />
        <rect x={tx - width / 2} y={ty - 9} width={width} height={18} rx={4} fill="#b50c46" />
        <text x={tx} y={ty + 4} fontSize={11} fontWeight={600} fill="white" textAnchor="middle">{label}</text>
      </g>
    })}
  </svg>
}

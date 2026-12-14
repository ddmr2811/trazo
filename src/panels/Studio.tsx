import { useEffect, useState, type CSSProperties } from 'react'
import { FolderOpen, PanelTopClose, PanelTopOpen, X } from 'lucide-react'
import { isTyping, unionBounds } from '../canvas/Canvas.tsx'
import { defaults, extract, insertNode, newId } from '../doc.ts'
import { openDoc } from '../io.ts'
import { zoomToFit } from '../keys.ts'
import { commit, EMBEDDED, getState, setState, useStore, VIEWER, type State } from '../store.ts'
import './Studio.css'

const formats = [
  ['Web', 1440, 1024], ['Móvil', 390, 844], ['Cartel', 1080, 1620], ['Presentación', 1920, 1080],
] as const

const available = (s: State) => !VIEWER && !EMBEDDED && !s.embed.readOnly && !s.aiBusy && !s.replaying && s.presenting === null

function createFrame(name: string, w: number, h: number) {
  const s = getState()
  if (!available(s)) return
  const { doc } = s
  const page = extract(doc, doc.root)
  const b = unionBounds(doc, page.map(n => n.id))
  const id = newId(doc, name)
  let right = b.x + b.w
  // Las cajas del documento no incluyen el giro de la capa ni el de sus padres.
  if (page.some(n => n.rotation)) {
    const origin = document.querySelector('.world')!.getBoundingClientRect().left
    for (const layer of document.querySelectorAll('.world [data-node]')) {
      right = Math.max(right, (layer.getBoundingClientRect().right - origin) / s.camera.z)
    }
  }
  // En el límite del formato .trazo, continúa en otra fila sin generar un archivo inválido.
  const bounded = (v: number) => Math.min(100000, Math.max(-100000, v))
  let x = doc.root.length ? Math.ceil(right) + 96 : 0
  let y = b.y
  if (x > 100000) {
    x = b.x
    y = Math.ceil(b.y + b.h) + 96
    if (y > 100000) y = b.y - h - 96
  }
  commit(insertNode(doc, { ...defaults('frame', id), name, w, h, x: bounded(x), y: bounded(y) }))
  setState({ selection: [id], tool: 'select' })
  requestAnimationFrame(() => {
    const current = getState()
    if (available(current) && current.selection[0] === id && current.doc.nodes[id]) zoomToFit([id])
  })
}

export function useStudio() {
  const enabled = useStore(available)
  const [solo, setSolo] = useState(false)
  useEffect(() => {
    if (!enabled) { setSolo(false); return }
    const key = (e: KeyboardEvent) => {
      const s = getState()
      if (!available(s) || e.defaultPrevented || e.isComposing || isTyping(e) || s.palette || s.editingText) return
      const shortcut = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === '\\' || e.code === 'Backslash')
      const exit = solo && e.key === 'Escape' && !s.pen && !s.editingPath && !document.querySelector('.view-nav .popover, .sel-menu')
      if (!shortcut && !exit) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) setSolo(!solo)
    }
    const ask = () => setSolo(false)
    const toggle = () => setSolo(value => !value)
    window.addEventListener('keydown', key, true)
    window.addEventListener('trazo:prompt', ask)
    window.addEventListener('trazo:solo', toggle)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('trazo:prompt', ask)
      window.removeEventListener('trazo:solo', toggle)
    }
  }, [enabled, solo])
  const label = solo ? 'Mostrar interfaz' : 'Solo lienzo'
  const Icon = solo ? PanelTopOpen : PanelTopClose
  return {
    solo: enabled && solo,
    controls: enabled && <>
      <button className="studio-toggle" aria-label={label} title={label + (solo ? ' · Esc' : ' · Ctrl+\\')}
        onClick={() => setSolo(!solo)}><Icon size={18} /></button>
      <FramePicker />
    </>,
  }
}

function Thumb({ name, w, h }: { name: string, w: number, h: number }) {
  const deck = name === 'Presentación' ? 6 : 0
  const scale = Math.min(76 / w, (56 - deck) / h)
  const pw = w * scale, ph = h * scale
  const x = (88 - pw) / 2, y = (68 - ph + deck) / 2
  const r = name === 'Móvil' ? pw * 0.2 : 1.5
  const mark = (cx: number, cy: number, dx: number, dy: number) =>
    `M${cx + dx * 1.5} ${cy}h${dx * 4.5}M${cx} ${cy + dy * 1.5}v${dy * 4.5}`
  return (
    <svg className="studio-thumb" viewBox="0 0 88 68" aria-hidden="true">
      {deck > 0 && <>
        <rect className="studio-deck" x={x + pw * 0.16} y={y - 6} width={pw * 0.68} height={ph} rx={r} />
        <rect className="studio-deck near" x={x + pw * 0.08} y={y - 3} width={pw * 0.84} height={ph} rx={r} />
      </>}
      <rect className="studio-paper" x={x} y={y} width={pw} height={ph} rx={r} />
      {name === 'Web' && <>
        <path className="studio-chrome" d={`M${x} ${y + r}a${r} ${r} 0 0 1 ${r} ${-r}h${pw - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}V${y + 6.5}H${x}Z`} />
        {[0, 1, 2].map(i => <circle key={i} className="studio-dot" cx={x + 4 + i * 3.4} cy={y + 3.3} r={1} />)}
      </>}
      {name === 'Móvil' && <>
        <rect className="studio-island" x={x + pw / 2 - 4} y={y + 3} width={8} height={2.6} rx={1.3} />
        <rect className="studio-dot" x={x + pw / 2 - 5} y={y + ph - 3.6} width={10} height={1.4} rx={0.7} />
      </>}
      {name === 'Cartel' && <path className="studio-crop" d={
        mark(x, y, -1, -1) + mark(x + pw, y, 1, -1) + mark(x, y + ph, -1, 1) + mark(x + pw, y + ph, 1, 1)
      } />}
      <g className="studio-select">
        <rect x={x} y={y} width={pw} height={ph} />
        {[[x, y], [x + pw, y], [x, y + ph], [x + pw, y + ph]].map(([cx, cy]) =>
          <rect key={`${cx}-${cy}`} className="studio-handle" x={cx - 1.6} y={cy - 1.6} width={3.2} height={3.2} />)}
      </g>
    </svg>
  )
}

function FramePicker() {
  const empty = useStore((s) => !s.doc.root.length)
  const tool = useStore((s) => s.tool)
  const [dismissed, dismiss] = useState(false)
  const drawing = tool === 'frame'
  if (!drawing && (!empty || dismissed || tool !== 'select')) return null
  return (
    <section className={drawing ? 'studio-picker drawing' : 'studio-picker'} aria-label="Crear marco">
      <div className="studio-head">
        <strong>{drawing ? 'Añadir marco' : 'Crear marco'}</strong>
        {!drawing && <button className="studio-open" onClick={openDoc}><FolderOpen size={15} /> Abrir archivo</button>}
        <button aria-label="Cerrar formatos" onClick={() => {
          if (drawing) setState({ tool: 'select' })
          else dismiss(true)
        }}><X size={16} /></button>
      </div>
      <div className="studio-formats">
        {formats.map(([name, w, h], i) => (
          <button key={name} style={{ '--i': i } as CSSProperties} onClick={() => createFrame(name, w, h)}>
            <Thumb name={name} w={w} h={h} />
            {name}<small>{w} × {h}</small>
          </button>
        ))}
      </div>
      {drawing && <form onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        createFrame('Marco', Number(data.get('w')), Number(data.get('h')))
      }}>
        <input aria-label="Ancho en píxeles" name="w" type="number" required min="1" max="10000" defaultValue="800" />
        <span aria-hidden="true">×</span>
        <input aria-label="Alto en píxeles" name="h" type="number" required min="1" max="10000" defaultValue="600" />
        <button>Crear marco</button>
      </form>}
    </section>
  )
}

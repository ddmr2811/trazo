import { useEffect, useState } from 'react'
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
        {!drawing && <button onClick={openDoc}><FolderOpen size={15} /> Abrir archivo</button>}
        <button aria-label="Cerrar formatos" onClick={() => {
          dismiss(true)
          if (drawing) setState({ tool: 'select' })
        }}><X size={16} /></button>
      </div>
      <div className="studio-formats">
        {formats.map(([name, w, h]) => (
          <button key={name} onClick={() => createFrame(name, w, h)}>
            {!drawing && <span aria-hidden="true"><i style={{ width: Math.min(72, 56 * w / h), aspectRatio: w / h }}>A</i></span>}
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
        ×
        <input aria-label="Alto en píxeles" name="h" type="number" required min="1" max="10000" defaultValue="600" />
        <button>Crear marco</button>
      </form>}
    </section>
  )
}

// Vista del lienzo, arriba a la derecha: frame anterior/siguiente, encuadrar, ajustar todo y zoom.
import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Maximize } from 'lucide-react'
import { getState, useStore } from '../store.ts'
import { slides } from '../share.ts'
import { currentFrame, goFrame, zoomBy, zoomToFit } from '../keys.ts'
import { Popover, keepKeys } from './TopBar.tsx'

export function ViewNav() {
  const doc = useStore((s) => s.doc)
  const camera = useStore((s) => s.camera)
  const hasSel = useStore((s) => s.selection.length > 0)
  const [menu, setMenu] = useState(false)
  const zoomBtn = useRef<HTMLButtonElement>(null)
  const list = useMemo(() => slides(doc), [doc])
  const i = useMemo(() => currentFrame(list), [list, camera])
  const frame = i >= 0 ? doc.nodes[list[i]] : null
  const close = () => setMenu(false)
  const pick = (run: () => void) => () => { run(); close() }

  return (
    <nav className="view-nav" aria-label="Vista" onKeyDown={keepKeys}>
      {list.length > 1 && frame && (
        <div className="view-frames">
          <button className="view-btn" aria-label="Frame anterior" data-tip="Frame anterior" data-kbd="Mayús+N" disabled={i <= 0} onClick={() => goFrame(-1)}><ChevronLeft size={16} /></button>
          <button className="view-frame" data-tip="Encuadrar este frame" aria-label={`Encuadrar ${frame.name}, frame ${i + 1} de ${list.length}`} onClick={() => zoomToFit([frame.id], true)}>
            <span className="view-name">{frame.name}</span><span className="view-count">{i + 1}/{list.length}</span>
          </button>
          <button className="view-btn" aria-label="Frame siguiente" data-tip="Frame siguiente" data-kbd="N" disabled={i >= list.length - 1} onClick={() => goFrame(1)}><ChevronRight size={16} /></button>
        </div>
      )}
      {doc.root.length > 0 && <button className="view-btn" aria-label="Ajustar todo" data-tip="Ajustar todo" data-kbd="Mayús+1" onClick={() => zoomToFit(undefined, true)}><Maximize size={15} /></button>}
      <div className="pop-wrap" onKeyDown={(e) => e.key === 'Escape' && zoomBtn.current?.focus()}>
        <button ref={zoomBtn} className="view-zoom" aria-label={`Zoom ${Math.round(camera.z * 100)} %`} aria-expanded={menu} data-tip="Zoom" onClick={() => setMenu(!menu)}>{Math.round(camera.z * 100)} %</button>
        {menu && (
          <Popover onClose={close} right>
            <button className="menu-item" onClick={pick(() => zoomBy(1.25))}>Acercar<kbd>Ctrl +</kbd></button>
            <button className="menu-item" onClick={pick(() => zoomBy(0.8))}>Alejar<kbd>Ctrl −</kbd></button>
            {doc.root.length > 0 && <button className="menu-item" onClick={pick(() => zoomToFit(undefined, true))}>Ajustar todo<kbd>Mayús 1</kbd></button>}
            {hasSel && <button className="menu-item" onClick={pick(() => zoomToFit(getState().selection, true))}>Ajustar selección<kbd>Mayús 2</kbd></button>}
            <button className="menu-item" onClick={pick(() => zoomBy(1 / getState().camera.z))}>100 %<kbd>Mayús 0</kbd></button>
          </Popover>
        )}
      </div>
    </nav>
  )
}

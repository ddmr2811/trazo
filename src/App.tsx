import { useEffect } from 'react'
import { Canvas } from './canvas/Canvas.tsx'
import { Layers } from './panels/Layers.tsx'
import { Props } from './panels/Props.tsx'
import { TopBar } from './panels/TopBar.tsx'
import { AiPanel } from './panels/AiPanel.tsx'
import { AgentBar, PromptBar } from './panels/AiBars.tsx'
import { Palette } from './panels/Palette.tsx'
import { EMBEDDED, VIEWER, setState, useStore } from './store.ts'
import { present, slides } from './share.ts'
import { zoomToFit } from './keys.ts'

export function App() {
  const tab = useStore((s) => s.rightTab)
  const readOnly = useStore((s) => s.embed.readOnly)
  const presenting = useStore((s) => s.presenting)
  useEffect(() => {
    if (!EMBEDDED && !VIEWER) requestAnimationFrame(() => zoomToFit())
    const fit = () => zoomToFit()
    window.addEventListener('trazo:fit', fit)
    return () => window.removeEventListener('trazo:fit', fit)
  }, [])
  return (
    <div className={`app${presenting !== null ? ' presenting' : ''}${VIEWER ? ' viewer' : ''}`}>
      {presenting !== null && <SlideBar i={presenting} />}
      <TopBar />
      <div className="main">
        <Layers />
        <div className="stage">
          <Canvas />
          <AgentBar />
          {!readOnly && <PromptBar />}
          <Palette />
        </div>
        {!VIEWER && <aside className="panel right">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'design'} className={tab === 'design' ? 'on' : ''} onClick={() => setState({ rightTab: 'design' })}>Diseño</button>
            <button role="tab" aria-selected={tab === 'ai'} className={tab === 'ai' ? 'on' : ''} onClick={() => setState({ rightTab: 'ai' })}>Chat</button>
          </div>
          {tab === 'design' ? <Props /> : <AiPanel />}
        </aside>}
      </div>
    </div>
  )
}

/** Modo diapositivas: flechas para pasar, Esc para salir. */
function SlideBar({ i }: { i: number }) {
  const total = useStore((s) => slides(s.doc).length)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); present(Math.min(total - 1, i + 1)) }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); present(Math.max(0, i - 1)) }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); present(null) }
    }
    const fs = () => !document.fullscreenElement && present(null)
    window.addEventListener('keydown', k, true)
    document.addEventListener('fullscreenchange', fs)
    return () => { window.removeEventListener('keydown', k, true); document.removeEventListener('fullscreenchange', fs) }
  }, [i, total])
  return (
    <div className="slide-bar">
      <button className="bar-btn" disabled={i === 0} onClick={() => present(i - 1)} aria-label="Anterior">Anterior</button>
      <span>{i + 1} / {total}</span>
      <button className="bar-btn" disabled={i >= total - 1} onClick={() => present(i + 1)} aria-label="Siguiente">Siguiente</button>
      <button className="bar-btn" onClick={() => present(null)}>Salir <kbd>Esc</kbd></button>
    </div>
  )
}

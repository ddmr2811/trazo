import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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

const narrow = matchMedia('(max-width: 979px)')

export function App() {
  const [compact, setCompact] = useState(narrow.matches)
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null)
  const [hidden, setHidden] = useState({ left: false, right: false })
  const [prompt, setPrompt] = useState(true)
  const visible = (side: 'left' | 'right') => compact ? drawer === side : !hidden[side]
  function toggle(side: 'left' | 'right') {
    if (compact) setDrawer(drawer === side ? null : side)
    else setHidden({ ...hidden, [side]: !hidden[side] })
  }
  useEffect(() => {
    const resize = () => { setCompact(narrow.matches); setDrawer(null) }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setDrawer(null)
    }
    narrow.addEventListener('change', resize)
    window.addEventListener('keydown', escape)
    return () => {
      narrow.removeEventListener('change', resize)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  const stage = useRef<HTMLDivElement>(null)
  const previousWidth = useRef(0)
  useLayoutEffect(() => {
    const width = stage.current!.clientWidth
    const delta = width - previousWidth.current
    if (previousWidth.current && delta && !VIEWER) {
      setState(s => ({ camera: { ...s.camera, x: s.camera.x + delta / 2 } }))
    }
    previousWidth.current = width
  }, [compact, hidden])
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
    <div data-left={visible('left')} data-right={visible('right')} className={`app${presenting !== null ? ' presenting' : ''}${VIEWER ? ' viewer' : ''}`}>
      {presenting !== null && <SlideBar i={presenting} />}
      <TopBar left={visible('left')} right={visible('right')} toggle={toggle}
        prompt={prompt} togglePrompt={() => setPrompt(!prompt)} />
      <div className="main">
        <Layers />
        {compact && drawer && !VIEWER && presenting === null &&
          <button className="drawer-back" aria-label="Cerrar panel" onClick={() => setDrawer(null)} />}
        <div ref={stage} className="stage">
          <Canvas />
          <AgentBar />
          {!readOnly && <PromptBar expanded={prompt} expand={setPrompt} />}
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

import { useEffect, useRef, useState } from 'react'
import { Canvas } from './canvas/Canvas.tsx'
import { Layers } from './panels/Layers.tsx'
import { Props } from './panels/Props.tsx'
import { TopBar } from './panels/TopBar.tsx'
import { AiPanel } from './panels/AiPanel.tsx'
import { AgentBar, PromptBar } from './panels/AiBars.tsx'
import { Palette } from './panels/Palette.tsx'
import { useStudio } from './panels/Studio.tsx'
import { ViewNav } from './panels/ViewNav.tsx'
import { SelectionMenu } from './panels/SelectionMenu.tsx'
import { EMBEDDED, VIEWER, setState, useStore } from './store.ts'
import { present, slides } from './share.ts'
import { zoomToFit } from './keys.ts'

const narrow = matchMedia('(max-width: 979px)')
// Por debajo de este ancho el inspector empieza plegado: la obra se queda con el sitio y Capas sigue a mano.
const roomy = () => innerWidth >= 1280

export function App() {
  const { solo, controls } = useStudio()
  const [compact, setCompact] = useState(narrow.matches)
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null)
  const [hidden, setHidden] = useState(() => ({ left: false, right: !roomy() }))
  const [prompt, setPrompt] = useState(true)
  const [askTick, setAskTick] = useState(0)
  const visible = (side: 'left' | 'right') => compact ? drawer === side : !hidden[side]
  function toggle(side: 'left' | 'right') {
    if (compact) setDrawer(drawer === side ? null : side)
    else setHidden({ ...hidden, [side]: !hidden[side] })
  }
  useEffect(() => {
    const resize = () => {
      setCompact(narrow.matches)
      setDrawer(null)
      if (!narrow.matches) setHidden({ left: false, right: !roomy() })
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setDrawer(null)
    }
    // Pedir a Claude (paleta, acciones de IA): se despliega la barra de petición y se enfoca.
    const ask = () => {
      setPrompt(true)
      setDrawer(null)
      setAskTick((t) => t + 1)
    }
    narrow.addEventListener('change', resize)
    window.addEventListener('keydown', escape)
    window.addEventListener('trazo:prompt', ask)
    return () => {
      narrow.removeEventListener('change', resize)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('trazo:prompt', ask)
    }
  }, [])
  useEffect(() => {
    if (!askTick) return
    const f = requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.prompt-bar:not([hidden]) textarea')?.focus())
    return () => cancelAnimationFrame(f)
  }, [askTick])
  // Cajones en pantallas estrechas: al abrir, el foco entra en el panel; al cerrar, vuelve a su botón.
  const opened = useRef<'left' | 'right' | null>(null)
  useEffect(() => {
    const was = opened.current
    opened.current = drawer
    if (drawer) {
      document.querySelector<HTMLElement>(`.panel.${drawer} [role=tab][aria-selected=true]`)?.focus()
    } else if (was && compact) {
      const back = document.activeElement
      if (!back || back === document.body || back.closest('.panel')) document.querySelector<HTMLElement>(`.panel-toggle[data-side=${was}]`)?.focus()
    }
  }, [drawer])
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
    <div data-solo={solo} data-left={visible('left')} data-right={visible('right')} className={`app${presenting !== null ? ' presenting' : ''}${VIEWER ? ' viewer' : ''}`}>
      {presenting !== null && <SlideBar i={presenting} />}
      <TopBar left={visible('left')} right={visible('right')} toggle={toggle}
        prompt={prompt} togglePrompt={() => setPrompt(!prompt)} />
      <div className="main">
        <Layers visible={visible('left') && !solo && presenting === null && !VIEWER} />
        {compact && drawer && !VIEWER && presenting === null &&
          <button className="drawer-back" aria-label="Cerrar panel" onClick={() => setDrawer(null)} />}
        <div className="stage">
          <Canvas />
          <AgentBar />
          {!readOnly && <PromptBar expanded={prompt} />}
          <ViewNav />
          {controls}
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
      <SelectionMenu />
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

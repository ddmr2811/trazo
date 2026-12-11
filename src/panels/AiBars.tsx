import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Columns3, LayoutList, Square, Undo2, Wand2, Sparkles } from 'lucide-react'
import { commit, getState, setState, useStore, type Speed } from '../store.ts'
import { canUndoTurn, labelOf, runAI, runExperiment, runVariants, stopAI, stopReplay, undoTurn } from '../agent/runner.ts'
import { canVary, type Doc } from '../doc.ts'
import { FolderChips, FolderPicker } from './Carpetas.tsx'

/** Frame del que se piden variantes: el seleccionado o el frame que contiene la selección. */
function varyTarget(doc: Doc, sel: string[]) {
  let n = sel.length === 1 ? doc.nodes[sel[0]] : undefined
  while (n && n.type !== 'frame') n = n.parent ? doc.nodes[n.parent] : undefined
  return n && canVary(doc, n.id) ? n.id : null
}

export function SpeedControl() {
  const speed = useStore((s) => s.speed)
  const set = (v: Speed) => {
    localStorage.setItem('trazo.speed', v)
    setState({ speed: v })
  }
  return (
    <div className="speed" role="radiogroup" aria-label="Velocidad">
      {([['1', '1×'], ['2', '2×'], ['instant', 'Instantáneo']] as const).map(([v, l]) => (
        <button key={v} role="radio" aria-checked={speed === v} className={speed === v ? 'on' : ''} onClick={() => set(v)}>{l}</button>
      ))}
    </div>
  )
}

/** Barra de la IA, abajo en el centro del lienzo. */
export function PromptBar() {
  const busy = useStore((s) => s.aiBusy)
  const replaying = useStore((s) => !!s.replaying)
  const nsel = useStore((s) => s.selection.length)
  const vary = useStore((s) => varyTarget(s.doc, s.selection))
  const readOnly = useStore((s) => s.embed.readOnly)
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return
      if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  useEffect(() => {
    const el = ref.current!
    el.style.height = 'auto'
    el.style.height = Math.min(160, el.scrollHeight) + 'px'
  }, [text])

  const send = () => {
    if (busy || !text.trim()) return
    runAI(text)
    setText('')
  }

  return (
    <div className="prompt-bar" onPointerDown={(e) => e.stopPropagation()}>
      {!readOnly && <FolderChips />}
      <textarea
        ref={ref}
        rows={1}
        value={text}
        placeholder={nsel ? `Pide un cambio a Claude sobre ${nsel === 1 ? 'la selección' : `las ${nsel} capas seleccionadas`}` : 'Pide un diseño o un cambio a Claude'}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            send()
          }
          if (e.key === 'Escape') ref.current?.blur()
        }}
        aria-label="Petición para Claude"
      />
      {!busy && !readOnly && <FolderPicker />}
      {!busy && !readOnly && <ModePicker />}
      {!busy && !readOnly && <StylePicker />}
      {!busy && !readOnly && (
        <button className="vary" disabled={!vary} onClick={() => { if (vary) { runVariants(vary, text); setText('') } }}
          title={vary ? 'Tres versiones del frame a la vez (lo que escribas se aplica a las tres)' : 'Selecciona un frame para pedir variantes'}>
          <Columns3 size={16} strokeWidth={1.75} /> Variantes
        </button>
      )}
      {!busy && !readOnly && (
        <button className="vary" disabled={!text.trim()} onClick={() => { runExperiment(text); setText('') }}
          title={text.trim() ? 'Cuatro direcciones radicalmente distintas del encargo, cada una con su idea y su objeto protagonista' : 'Escribe el encargo para experimentar'}>
          <Sparkles size={16} strokeWidth={1.75} /> Experimentar
        </button>
      )}
      {busy ? (
        <button className="send stop" title="Detener" aria-label="Detener" onClick={() => (replaying ? stopReplay() : stopAI())}>
          <Square size={14} fill="currentColor" />
        </button>
      ) : (
        <button className="send" title="Enviar  Intro" aria-label="Enviar" disabled={!text.trim()} onClick={send}>
          <ArrowUp size={18} strokeWidth={2.25} />
        </button>
      )}
    </div>
  )
}

const MODOS = [
  { id: 'auto', nombre: 'Auto', ayuda: 'Con una web de referencia, la mejora; sin ella, desde cero' },
  { id: 'desde_cero', nombre: 'Desde cero', ayuda: 'Solo con la idea: Trazo propone las secciones y escribe todo' },
  { id: 'mejorar_web', nombre: 'Mejorar web', ayuda: 'Rediseña una web que ya existe respetando su contenido; cada texto que cambie, para aprobar' },
] as const

/** Modo del encargo (Auto, Desde cero o Mejorar web) y la web de referencia (ruta local dentro de TRAZO_REF_ROOT o URL https). */
function ModePicker() {
  const mode = useStore((s) => s.aiMode)
  const ref = useStore((s) => s.aiRef)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const cur = MODOS.find((m) => m.id === mode) ?? MODOS[0]
  return (
    <div className="style-pick mode-pick" onPointerDown={(e) => e.stopPropagation()}>
      <button className={`vary${mode !== 'auto' || ref ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open} aria-label={`Modo: ${cur.nombre}`} title={cur.ayuda}>
        <Wand2 size={16} strokeWidth={1.75} /> {cur.nombre}{ref ? ` · ${ref.split('/').pop()!.slice(0, 22)}` : ''}
      </button>
      {open && (
        <div className="popover up mode-pop" role="dialog" aria-label="Modo del encargo">
          <div role="radiogroup" aria-label="Modo">
            {MODOS.map((m) => (
              <button key={m.id} role="radio" aria-checked={m.id === mode} className={`menu-item${m.id === mode ? ' on' : ''}`} onClick={() => setState({ aiMode: m.id })}>
                <span>{m.nombre}<small>{m.ayuda}</small></span>
              </button>
            ))}
          </div>
          <label className="mode-ref">Web de referencia
            <input value={ref} spellCheck={false} placeholder="/ruta/a/tu/web.html o https://…" aria-label="Web de referencia"
              onChange={(e) => setState({ aiRef: e.target.value.trim() })} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') setOpen(false) }} />
          </label>
        </div>
      )}
    </div>
  )
}

let estilos: { id: string; nombre: string }[] = []
export const estiloNombre = (id: string) => estilos.find((e) => e.id === id)?.nombre ?? id
const estilosListos = fetch('/api/estilos').then((r) => r.json()).then((x) => (estilos = x)).catch(() => [])

/** Estilo de organización del documento: automático (lo detecta la petición), uno concreto o ninguno. */
function StylePicker() {
  const style = useStore((s) => s.doc.style)
  const [open, setOpen] = useState(false)
  const [, ready] = useState(0)
  useEffect(() => {
    estilosListos.then(() => ready(1))
  }, [])
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const options = [{ id: undefined, nombre: 'Automático' }, ...estilos, { id: 'ninguno', nombre: 'Sin estilo' }]
  const current = options.find((o) => o.id === style) ?? options[0]
  const pick = (id: string | undefined) => {
    setOpen(false)
    const { style: _, ...doc } = getState().doc
    if (id !== style) commit(id ? { ...doc, style: id } : doc)
  }
  return (
    <div className="style-pick" onPointerDown={(e) => e.stopPropagation()}>
      <button className={`vary${style && style !== 'ninguno' ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        title="Estilo de organización: Automático lo elige según la petición">
        <LayoutList size={16} strokeWidth={1.75} /> {current.nombre}
      </button>
      {open && (
        <div className="popover up" role="menu">
          {options.map((o) => (
            <button key={o.id ?? 'auto'} role="menuitemradio" aria-checked={o.id === style} className={`menu-item${o.id === style ? ' on' : ''}`} onClick={() => pick(o.id)}>
              {o.nombre}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Barra del agente, arriba en el centro: qué está haciendo, velocidad, detener y deshacer. */
export function AgentBar() {
  const turn = useStore((s) => s.turns[s.turns.length - 1])
  const busy = useStore((s) => s.aiBusy)
  const replaying = useStore((s) => s.replaying)
  useStore((s) => s.doc) // para recalcular «Deshacer turno»
  const [visible, setVisible] = useState(false)

  // Visible mientras trabaja y unos segundos después de acabar.
  useEffect(() => {
    if (busy) {
      setVisible(true)
      return
    }
    const t = setTimeout(() => setVisible(false), 6000)
    return () => clearTimeout(t)
  }, [busy, turn?.id])

  if (!turn || !visible) return null
  const t = (replaying && getState().turns.find((x) => x.id === replaying.turn)) || turn
  const ops = t.steps.filter((s) => s.op.op !== 'note')
  const runningIdx = replaying ? replaying.step : t.steps.findIndex((s) => s.status === 'running')
  const current = runningIdx >= 0 ? t.steps[runningIdx] : null
  const n = replaying ? t.steps.slice(0, runningIdx + 1).filter((s) => s.op.op !== 'note').length : ops.filter((s) => s.status === 'applied' || s.status === 'skipped').length + (current && current.op.op !== 'note' ? 1 : 0)
  const total = replaying ? t.steps.filter((s) => s.op.op !== 'note' && s.status === 'applied').length : ops.length

  const many = !!t.variantsOf
  let text: string
  if (many && busy && !replaying) text = t.directions ? `Diseñando a la vez: ${t.directions.join(', ')}` : 'Eligiendo 3 direcciones de arte'
  else if (replaying) text = current && !many ? labelOf(current.op) : 'Repitiendo'
  else if (busy && t.steps.length === 0) text = 'Pensando'
  else if (busy) text = current && current.op.op !== 'note' ? labelOf(current.op) : t.note ?? 'Diseñando'
  else if (t.status === 'error') text = t.error ?? 'Error'
  else if (t.status === 'stopped') text = 'Detenido'
  else text = 'Hecho'

  return (
    <div className={`agent-bar${t.status === 'error' && !busy ? ' error' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <span className="who"><span className="mark" />{many ? 'Claude A · B · C' : 'Claude'}</span>
      <span className="what" title={text}>{text}{busy && (!current || many) && <i className="dots" />}</span>
      {busy && !replaying && t.steps.length === 0 && t.thinking && <span className="thinking">{lastLine(t.thinking)}</span>}
      {total > 0 && <span className="count">{busy ? `paso ${Math.max(1, n)} de ${total}` : `${total} ${total === 1 ? "cambio" : "cambios"}`}</span>}
      <SpeedControl />
      {busy ? (
        <button className="bar-btn" onClick={() => (replaying ? stopReplay() : stopAI())}>Detener</button>
      ) : (
        <button className="bar-btn" disabled={!canUndoTurn(t)} onClick={() => undoTurn(t.id)}>
          <Undo2 size={15} /> Deshacer turno
        </button>
      )}
    </div>
  )
}

/** Última frase del razonamiento, para la cinta de la barra. */
function lastLine(s: string) {
  const parts = s.replace(/\s+/g, ' ').trim().split(/(?<=[.!?:])\s/)
  return parts[parts.length - 1] || parts[parts.length - 2] || ''
}

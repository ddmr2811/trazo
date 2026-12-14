import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Layers2, Palette, SlidersHorizontal, Square, Undo2, X } from 'lucide-react'
import { commit, getState, select, setState, useStore, type Speed } from '../store.ts'
import { canUndoTurn, labelOf, runAI, runVariants, stopAI, stopReplay, undoTurn } from '../agent/runner.ts'
import { canVary, type Doc } from '../doc.ts'
import './AiBars.css'
import { FolderChips, FolderPicker } from './Carpetas.tsx'

/** Frame del que se piden variantes: el seleccionado o el frame que contiene la selección. */
function varyTarget(doc: Doc, sel: string[]) {
  let n = sel.length === 1 ? doc.nodes[sel[0]] : undefined
  while (n && n.type !== 'frame') n = n.parent ? doc.nodes[n.parent] : undefined
  return n && canVary(doc, n.id) ? n : null
}

export function AiTarget({ focus }: { focus: () => void }) {
  const selection = useStore(s => s.selection)
  const nodes = useStore(s => s.doc.nodes)
  if (!selection.length) return null
  const names = selection.map(id => nodes[id]?.name || id)
  if (selection.length === 1) {
    for (let id = nodes[selection[0]]?.parent; id; id = nodes[id]?.parent) {
      names.unshift(nodes[id]?.name || id)
    }
  }
  const path = names.join(selection.length === 1 ? ' › ' : ', ')
  return (
    <div className="ai-target">
      <span>{selection.length === 1 ? 'Destino' : `${selection.length} capas`}</span>
      <span className="ai-path" title={path} tabIndex={0} dir="rtl"><bdi>{path}</bdi></span>
      <button className="icon-btn" aria-label="Quitar selección" title="Quitar selección" onClick={() => { select([]); focus() }}>
        <X size={15} />
      </button>
    </div>
  )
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

export function useAiDraft() {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState('')
  const send = async (frame?: string) => {
    if (getState().aiBusy || (!frame && !text.trim())) return
    if (!frame) ref.current?.focus()
    setText('')
    if (frame) await runVariants(frame, text)
    else await runAI(text)
    if (getState().turns.at(-1)?.status === 'error') setText(draft => draft || text)
  }
  return { ref, text, setText, send }
}

/** Barra de la IA, abajo en el centro del lienzo. */
export function PromptBar({ expanded }: { expanded: boolean }) {
  const busy = useStore((s) => s.aiBusy)
  const replaying = useStore((s) => !!s.replaying)
  const nsel = useStore((s) => s.selection.length)
  const vary = useStore((s) => varyTarget(s.doc, s.selection))
  const readOnly = useStore((s) => s.embed.readOnly)
  const { ref, text, setText, send } = useAiDraft()

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.defaultPrevented || e.isComposing || t.matches('input, textarea, select') || t.isContentEditable) return
      if (e.key === '/' || ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        window.dispatchEvent(new Event('trazo:prompt'))
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  useEffect(() => {
    const el = ref.current!
    el.style.height = 'auto'
    el.style.height = Math.min(160, el.scrollHeight) + 'px'
  }, [text, expanded])

  return (
    <div hidden={!expanded} className="prompt-bar" onPointerDown={(e) => e.stopPropagation()}>
      {!readOnly && <FolderChips />}
      <AiTarget focus={() => ref.current?.focus()} />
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
        <button className="vary ai-variants" disabled={!vary} onClick={() => { if (vary) send(vary.id) }}
          title={vary ? `Tres versiones de ${vary.name || vary.id} con la misma petición` : 'Selecciona un frame para pedir variantes'}>
          <Layers2 size={15} aria-hidden="true" />Variantes{vary && <span>{vary.name || vary.id}</span>}
        </button>
      )}
      {busy ? (
        <button className="send stop" title="Detener" aria-label="Detener" onClick={() => (replaying ? stopReplay() : stopAI())}>
          <Square size={14} fill="currentColor" />
        </button>
      ) : (
        <button className="send" title="Enviar  Intro" aria-label="Enviar" disabled={!text.trim()} onClick={() => send()}>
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

function usePicker() {
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!button.current?.parentElement?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    return () => window.removeEventListener('pointerdown', close, true)
  }, [open])
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return
    e.stopPropagation()
    setOpen(false)
    button.current?.focus()
  }
  return { button, open, setOpen, onKeyDown }
}

/** Modo del encargo (Auto, Desde cero o Mejorar web) y la web de referencia (ruta local dentro de TRAZO_REF_ROOT o URL https). */
function ModePicker() {
  const mode = useStore((s) => s.aiMode)
  const ref = useStore((s) => s.aiRef)
  const { button, open, setOpen, onKeyDown } = usePicker()
  const cur = MODOS.find((m) => m.id === mode) ?? MODOS[0]
  return (
    <div className="style-pick mode-pick" onKeyDown={onKeyDown}>
      <button ref={button} className={`vary${mode !== 'auto' || ref ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open} aria-label={`Modo: ${cur.nombre}`} title={cur.ayuda}>
        <SlidersHorizontal size={15} aria-hidden="true" />Modo<span>{cur.nombre}{ref ? ` · ${ref.split('/').pop()!.slice(0, 22)}` : ''}</span>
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
              onChange={(e) => setState({ aiRef: e.target.value.trim() })} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); if (e.key === 'Enter') { setOpen(false); button.current?.focus() } }} />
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
  const { button, open, setOpen, onKeyDown } = usePicker()
  const [, ready] = useState(0)
  useEffect(() => {
    estilosListos.then(() => ready(1))
  }, [])
  const options = [{ id: undefined, nombre: 'Automático' }, ...estilos, { id: 'ninguno', nombre: 'Sin estilo' }]
  const current = options.find((o) => o.id === style) ?? options[0]
  const pick = (id: string | undefined) => {
    setOpen(false)
    button.current?.focus()
    const { style: _, ...doc } = getState().doc
    if (id !== style) commit(id ? { ...doc, style: id } : doc)
  }
  return (
    <div className="style-pick" onKeyDown={onKeyDown}>
      <button ref={button} className={`vary${style && style !== 'ninguno' ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        title="Estilo de organización: Automático lo elige según la petición">
        <Palette size={15} aria-hidden="true" />Estilo<span>{current.nombre}</span>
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
    <div data-working={busy} className={`agent-bar${t.status === 'error' && !busy ? ' error' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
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

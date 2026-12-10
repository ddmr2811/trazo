import { useEffect, useRef, useState } from 'react'
import { Plus, PenLine, Move, Trash2, Play, Undo2, CircleAlert, Rows3, Variable, FileText, MessageSquarePlus, ArrowUp, Lightbulb } from 'lucide-react'
import { getState, setState, switchSession, useStore, type Step, type Turn } from '../store.ts'
import { canUndoTurn, focusNode, labelOf, replayTurn, runAI, undoTurn } from '../agent/runner.ts'
import { SpeedControl, estiloNombre } from './AiBars.tsx'
import { FolderPicker, TurnFolders } from './Carpetas.tsx'

const OP_ICON = { create: Plus, update: PenLine, move: Move, delete: Trash2, component: Rows3, var: Variable, page: FileText, brand: Lightbulb } as const

export function AiPanel() {
  const turns = useStore((s) => s.turns)
  const end = useRef<HTMLDivElement>(null)
  const last = turns[turns.length - 1]
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [last?.steps.length, turns.length])
  return (
    <div className="ai-panel">
      <Sessions />
      <div className="ai-speed"><span>Velocidad</span><SpeedControl /></div>
      <div className="turns">
        {turns.length === 0 && <div className="empty">Los cambios de Claude aparecerán aquí, paso a paso.</div>}
        {turns.map((t, i) => <TurnBlock key={t.id} turn={t} n={i + 1} />)}
        <div ref={end} />
      </div>
      <ChatInput />
    </div>
  )
}

/** Sesiones de chat: cada una es una conversación con su historial (Claude recuerda los últimos turnos de la activa). */
function Sessions() {
  const sessions = useStore((s) => s.sessions)
  const session = useStore((s) => s.session)
  const busy = useStore((s) => s.aiBusy)
  const list = sessions.length ? sessions : [{ id: session, name: 'Sesión 1', turns: [] }]
  return (
    <div className="sessions">
      <select value={session} disabled={busy} aria-label="Sesión" onChange={(e) => switchSession(e.target.value)}>
        {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
      <button className="btn ghost" disabled={busy} title="Nueva conversación con Claude (sin el historial de esta)" onClick={() => switchSession(null)}><MessageSquarePlus size={14} /> Nueva</button>
    </div>
  )
}

/** Escribir a Claude desde el panel (igual que la barra del lienzo). */
function ChatInput() {
  const [text, setText] = useState('')
  const busy = useStore((s) => s.aiBusy)
  const ro = useStore((s) => s.embed.readOnly)
  if (ro) return null
  const send = () => { if (!busy && text.trim()) { runAI(text); setText('') } }
  return (
    <div className="chat-input">
      <textarea rows={2} value={text} placeholder="Escribe a Claude" aria-label="Mensaje para Claude" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
      {!busy && <FolderPicker compact />}
      <button className="send" disabled={busy || !text.trim()} title="Enviar  Intro" aria-label="Enviar" onClick={send}><ArrowUp size={16} strokeWidth={2.25} /></button>
    </div>
  )
}

function TurnBlock({ turn: t, n }: { turn: Turn; n: number }) {
  const busy = useStore((s) => s.aiBusy)
  const replaying = useStore((s) => (s.replaying?.turn === t.id ? s.replaying.step : null))
  useStore((s) => s.doc) // «Deshacer turno» depende del documento actual
  const applied = t.steps.filter((s) => s.op.op !== 'note' && s.status === 'applied').length
  const live = t.status === 'thinking' || t.status === 'streaming'
  return (
    <section className={`turn${live ? ' live' : ''}`}>
      <div className="turn-head">
        <span className="turn-n">Turno {n}</span>
        <span className="turn-meta">{live ? (t.status === 'thinking' ? 'pensando' : 'en curso') : t.status === 'stopped' ? 'detenido' : t.status === 'error' ? 'con error' : `${applied} ${applied === 1 ? "cambio" : "cambios"}`}</span>
        <button className="icon-btn" title="Repetir la secuencia" aria-label="Repetir" disabled={busy || !applied || !t.before} onClick={() => replayTurn(t.id)}><Play size={15} /></button>
        <button className="icon-btn" title="Deshacer el turno entero" aria-label="Deshacer turno" disabled={!canUndoTurn(t)} onClick={() => undoTurn(t.id)}><Undo2 size={15} /></button>
      </div>
      <p className="turn-prompt" title={t.prompt}>{t.variantsOf ? `Variantes A, B y C: ${t.prompt}` : t.prompt}</p>
      {t.estilo && <p className="turn-note">Estilo: {estiloNombre(t.estilo)}</p>}
      {t.carpetas?.length ? <TurnFolders carpetas={t.carpetas} /> : null}
      {t.note && <p className="turn-note">{t.note}</p>}
      {t.directions && <p className="turn-note">{t.directions.map((d, i) => `${'ABC'[i]} · ${d}`).join('   ')}</p>}
      <ol className="steps">
        {t.steps.map((s, i) => s.op.op === 'note' && s.status !== 'skipped' && !s.agent ? null : <StepRow key={i} step={s} active={replaying === i || (replaying === null && s.status === 'running')} />)}
      </ol>
      {t.error && <p className="turn-error"><CircleAlert size={14} /> {t.error}</p>}
    </section>
  )
}

function StepRow({ step, active }: { step: Step; active: boolean }) {
  const op = step.op
  const id = op.op === 'note' ? null : op.id
  const Icon = op.op === 'note' ? CircleAlert : OP_ICON[op.op]
  return (
    <li
      className={`step ${step.status}${active ? ' active' : ''}`}
      title={step.error}
      onMouseEnter={() => id && setState({ highlight: id })}
      onMouseLeave={() => getState().highlight === id && setState({ highlight: null })}
      onClick={() => id && !getState().aiBusy && (setState({ selection: getState().doc.nodes[id] ? [id] : [] }), focusNode(id))}
    >
      {step.agent ? <span className="step-agent">{step.agent}</span> : <Icon size={14} className="step-icon" />}
      <span className="step-label">{labelOf(op)}</span>
    </li>
  )
}

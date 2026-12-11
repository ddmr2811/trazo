import { useEffect, useRef, useState } from 'react'
import { Plus, PenLine, Move, Trash2, Play, Undo2, CircleAlert, Rows3, Variable, FileText, MessageSquarePlus, ArrowUp, Lightbulb, Check, RotateCcw } from 'lucide-react'
import { commit, getState, setState, switchSession, useStore, type Step, type Turn } from '../store.ts'
import { updateNode } from '../doc.ts'
import { canUndoTurn, focusNode, labelOf, replayTurn, runAI, undoTurn } from '../agent/runner.ts'
import { SpeedControl, estiloNombre } from './AiBars.tsx'
import { FolderPicker, TurnFolders } from './Carpetas.tsx'

const OP_ICON = { create: Plus, update: PenLine, move: Move, delete: Trash2, component: Rows3, var: Variable, page: FileText, brand: Lightbulb, cambio: PenLine } as const
const modoNombre = (m?: string) => (m === 'mejorar_web' ? 'Mejorar web' : 'Desde cero')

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
      {t.modo && <p className="turn-note turn-modo">Modo: {modoNombre(t.modo)}{t.referencia ? ` · referencia: ${t.referencia.split('/').pop()}` : ''}</p>}
      {t.estilo && <p className="turn-note">Estilo: {estiloNombre(t.estilo)}</p>}
      {t.carpetas?.length ? <TurnFolders carpetas={t.carpetas} /> : null}
      {t.brujula?.length ? (
        <div className="turn-brujula" aria-label="Brújula de diseño">
          <p className="turn-note">Brújula: {t.brujula.map((f) => f.nombre).join(' · ')}</p>
          <ul>
            {t.brujula.map((f) => (
              <li key={f.nombre}>
                <b>{f.nombre}</b> <span>{f.tipo === 'web' ? 'web real' : f.uso?.includes('inspiraci') ? 'idea, solo inspiración' : 'idea, uso libre'}</span>
                <p>Toma: {f.toma}</p>
                <p>Cambia: {f.cambia}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {t.experimento?.conceptos.length ? (
        <div className="turn-experimento" aria-label="Modo experimento">
          <p className="turn-note">Experimento: 4 conceptos{t.experimento.modelo ? ` de ${t.experimento.modelo}` : ''}{t.experimento.veredictos ? ' · ordenados por el crítico' : ''}</p>
          <ol>
            {(t.experimento.veredictos ? t.experimento.veredictos.map((v) => ({ v, c: t.experimento!.conceptos.find((c) => c.frame === v.frame) })) : t.experimento.conceptos.map((c) => ({ v: undefined, c }))).map(({ v, c }) => c && (
              <li key={c.frame} className={v?.estado === 'descartada' ? 'descartada' : undefined}>
                <b>{c.letra} · {c.nombre}</b>{v ? <span> · sorpresa {v.sorpresa}, oficio {v.oficio}{v.estado === 'descartada' ? ' · descartada' : ''}{v.sinVerificar ? ' · vista sin verificar' : ''}</span> : null}
                <p>{c.idea}</p>
                <p>Objeto: {c.objeto} · letra {c.titular} · rompe: {c.rompe}</p>
                {v?.porque ? <p>Crítico: {v.porque}</p> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {t.juego?.length ? (
        <div className="turn-juego" aria-label="Juego de imágenes">
          <p className="turn-note">{t.juego.some((o) => o.tipo === 'ia' || o.tipo === 'protagonista') ? 'Imágenes generadas' : 'Juego de imágenes'}: {[t.juego.filter((o) => !o.tipo || o.tipo === 'objeto').length && `${t.juego.filter((o) => !o.tipo || o.tipo === 'objeto').length} objetos con la misma luz`, t.juego.filter((o) => o.tipo === 'ia').length && `${t.juego.filter((o) => o.tipo === 'ia').length} visuales a medida`, t.juego.filter((o) => o.tipo === 'protagonista').length && `${t.juego.filter((o) => o.tipo === 'protagonista').length} objetos protagonistas recortados`].filter(Boolean).join(' y ')} · {[...new Set(t.juego.map((o) => o.modelo))].join(', ')}</p>
          <ul>
            {t.juego.map((o) => (
              <li key={o.objeto}>
                {o.url ? <img src={o.url} alt={o.objeto} /> : <span className="jg-vacio" />}
                <p>{o.objeto.length > 90 ? `${o.objeto.slice(0, 90)}…` : o.objeto}<br /><span>{o.error ? `sin imagen: ${o.error}` : o.tipo === 'ia' ? `visual a medida · ${o.modelo}` : o.tipo === 'protagonista' ? `protagonista sin fondo · ${o.modelo}` : `${o.intentos === 1 ? 'a la primera' : `${o.intentos} intentos`}${o.rechazos?.length ? ` (${o.rechazos.join('; ')})` : ''}`}</span></p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {t.note && <p className="turn-note">{t.note}</p>}
      {t.directions && <p className="turn-note">{t.directions.map((d, i) => `${'ABC'[i]} · ${d}`).join('   ')}</p>}
      <ol className="steps">
        {t.steps.map((s, i) => (s.op.op === 'note' && s.status !== 'skipped' && !s.agent) || s.op.op === 'cambio' ? null : <StepRow key={i} step={s} active={replaying === i || (replaying === null && s.status === 'running')} />)}
      </ol>
      <Cambios turn={t} />
      {t.error && <p className="turn-error"><CircleAlert size={14} /> {t.error}</p>}
    </section>
  )
}

/** Modo «Mejorar web»: cada texto que cambia respecto a la web de referencia, para aprobarlo o dejar el original. */
function Cambios({ turn: t }: { turn: Turn }) {
  // Uno por texto (si la revisión vuelve a tocarlo, el último).
  const all = t.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.op.op === 'cambio')
  const list = all.filter(({ s }, k) => !all.slice(k + 1).some((o) => o.s.op.op === 'cambio' && s.op.op === 'cambio' && o.s.op.id === s.op.id))
  if (!list.length) return null
  const decide = (i: number, d: 'ok' | 'original') => {
    const st = t.steps[i]
    if (st.op.op !== 'cambio') return
    const n = getState().doc.nodes[st.op.id]
    // Mantener el original: el texto vuelve a como estaba en la referencia (y al revés si se aprueba después).
    if (n?.type === 'text') {
      const [from, to] = d === 'original' ? [st.op.despues, st.op.antes] : [st.op.antes, st.op.despues]
      if (n.text.includes(from) && from !== to) commit(updateNode(getState().doc, n.id, { text: n.text.replace(from, to) }))
    }
    setState({ turns: getState().turns.map((x) => (x.id === t.id ? { ...x, steps: x.steps.map((y, j) => (j === i ? { ...y, decision: d } : y)) } : x)) })
  }
  return (
    <div className="cambios" aria-label="Cambios propuestos">
      <p className="cambios-title">Cambios propuestos ({list.length}): antes → después, motivo</p>
      <ul>
        {list.map(({ s, i }) => s.op.op === 'cambio' && (
          <li key={i} className={`cambio${s.decision ? ` ${s.decision}` : ''}`} onMouseEnter={() => setState({ highlight: (s.op as { id: string }).id })} onMouseLeave={() => setState({ highlight: null })}>
            <p className="cambio-txt"><s>{s.op.antes}</s> → <b>{s.op.despues}</b></p>
            <p className="cambio-why">{s.op.motivo}</p>
            <div className="cambio-acts">
              <button className={`btn ghost${s.decision === 'ok' ? ' on' : ''}`} aria-pressed={s.decision === 'ok'} onClick={() => decide(i, 'ok')}><Check size={13} /> Aprobar</button>
              <button className={`btn ghost${s.decision === 'original' ? ' on' : ''}`} aria-pressed={s.decision === 'original'} onClick={() => decide(i, 'original')}><RotateCcw size={13} /> Mantener el original</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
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

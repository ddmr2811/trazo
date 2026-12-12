// El agente: pide operaciones al servidor, las aplica al documento una a una y las anima.
// Regla: el documento recibe cada cambio al momento; la animación solo cambia lo que se ve.
import { getState, live, restore, setState, updateTurn, type Rect, type Step, type Turn, type CarpetaAbierta, type FuenteBrujula, type ObjetoJuego, type VeredictoExp } from '../store.ts'
import { absBounds, absPos, applyOp, canVary, keepVariant as keepVariantDoc, newId, reparent, sortVariants, type Doc, type Op, type TNode } from '../doc.ts'
import type { Props } from '../../shared/ops.ts'
import { unionBounds } from '../canvas/Canvas.tsx'
import { COMPONENTS } from '../../shared/components/index.ts'
import { zoomToFit } from '../keys.ts'
import { setOverride, shown, shownBounds, type Override } from '../overrides.ts'
import { clock, easeInOut, finishAll, flyEase, linear, mixColor, reducedMotion, spring, tween, wait } from './anim.ts'
import { vis, type AgentVis, type Halo } from './visual.ts'

const TYPE_TAG: Record<TNode['type'], string> = { frame: 'Frame', rect: 'Rectángulo', ellipse: 'Elipse', text: 'Texto', image: 'Imagen', path: 'Trazado' }
const CREATE_VERB: Record<TNode['type'], string> = { frame: 'dibuja un frame', rect: 'dibuja un rectángulo', ellipse: 'dibuja una elipse', text: 'escribe', image: 'coloca una imagen', path: 'traza' }
const GEO = ['x', 'y', 'w', 'h'] as const
const COLORS = ['fill', 'stroke'] as const
const NUMS = ['radius', 'strokeWidth', 'opacity', 'fontSize', 'lineHeight', 'letterSpacing', 'fontWeight', 'rotation'] as const

/** Un agente: su cursor y su cola. En un turno normal hay uno; en variantes, tres en paralelo. */
interface Agent {
  v: AgentVis
  queue: number[]
  processing: Promise<void> | null
  /** Puede mover la cámara (con varios agentes la encuadra el turno una vez). */
  camera: boolean
  /** Solo en variantes: letra, frame donde trabaja, ids que son suyos y traducción de ids del modelo. */
  letter?: string
  frame?: string
  owned?: Set<string>
  map?: Map<string, string>
  /** Modo experimento: puede crear su frame móvil en la raíz del lienzo (y aquí queda su id). */
  raiz?: boolean
  movil?: string
}

let ctrls: AbortController[] = []
let agents: Agent[] = []
let stopped = false
let turnId = ''
/** En la revisión tras generar, sus notas no sustituyen a la del diseño. */
let reviewing = false
/** El servidor pide la pasada de la versión móvil (lo dice al empezar el diseño). */
let movil = false
/** La última pasada se cortó por largo (el servidor lo avisa): se sigue en otra. */
let cortado = false
/** En este turno ya hay idea de marca: es la nota del turno. */
let ideaNote = false
/** Ids reservados por creaciones en cola (aún no están en el documento). */
let reserved = new Set<string>()

function newAgent(name: string, camera: boolean, extra: Partial<Agent> = {}): Agent {
  const a: Agent = { v: { name, cursor: { x: 0, y: 0, alpha: 0, verb: '' }, boxId: null, boxTag: '', boxAlpha: 0 }, queue: [], processing: null, camera, ...extra }
  vis.agents.push(a.v)
  agents.push(a)
  return a
}
const target = (id: string, on: boolean) => setState((s) => ({ agentTargets: on ? [...s.agentTargets, id] : s.agentTargets.filter((x) => x !== id) }))
const turn = (id = turnId) => getState().turns.find((t) => t.id === id)
const animated = () => getState().speed !== 'instant' && !reducedMotion()
const fast = () => getState().speed === '2'

function setStep(i: number, patch: Partial<Step>) {
  updateTurn(turnId, (t) => ({ ...t, steps: t.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) }))
}

/** 1× o 2×, y si el modelo va por delante de la animación, acelera hasta 2,5× (40 % del tiempo). */
function updateRate() {
  const base = fast() ? 2 : 1
  const q = Math.max(0, ...agents.map((a) => a.queue.length))
  clock.rate = base * Math.min(2.5, 1 + Math.max(0, q - 1) * 0.25)
}

export function labelOf(op: Op) {
  return op.op === 'note' ? op.text : op.op === 'cambio' ? `Cambio propuesto: «${op.antes}» → «${op.despues}»` : op.op === 'brand' ? op.label ?? `Idea: ${op.idea}` : op.label ?? `${op.op} ${op.id}`
}

// ───────────────────────── Turno de IA ─────────────────────────

/** Modelo y sistema de la barra superior: van en todas las peticiones a la IA. */
const aiBody = () => { const s = getState(); return { ...(s.aiModel && { model: s.aiModel }), sistema: s.aiSistema } }

/** Un turno de IA. Con resta, la «pasada de resta»: solo quita sobrediseño (sin modo ni referencia). */
export async function runAI(prompt: string, opts: { resta?: boolean } = {}) {
  const s = getState()
  if (s.aiBusy || s.embed.readOnly || !prompt.trim()) return
  const t = startTurn(prompt.trim())
  const history = s.turns
    .filter((x) => x.status === 'done' && !x.variantsOf)
    .slice(-3)
    .map((x) => ({ prompt: x.prompt, summary: [x.note, ...x.steps.filter((st) => st.status === 'applied').map((st) => labelOf(st.op))].filter(Boolean).join('\n').slice(0, 2000) }))
  const a = newAgent('Claude', true)
  // Las carpetas del selector valen para este encargo: se abren en él y el selector queda limpio.
  if (s.folders.length) setState({ folders: [] })
  // Modo del encargo y web de referencia (van en todas las peticiones del turno: diseño, móvil y revisión).
  const modeBody = { ...(opts.resta ? { mode: 'auto', resta: true } : { mode: s.aiMode, ...(s.aiRef && { reference: s.aiRef }) }), ...aiBody() }
  movil = false
  cortado = false
  const err = await stream(a, { prompt: t.prompt, doc: s.doc, selection: s.selection, history, folders: s.folders, ...modeBody })
  if (err && !stopped) updateTurn(t.id, (x) => ({ ...x, error: err }))
  await drain()
  await keepGoing(a, t, modeBody)
  // Versión móvil (390): si la web es nueva y el servidor la pide (mejorar una web o un encargo que la pida), otra pasada.
  const desk = getState().doc.root.filter((id) => !s.doc.nodes[id] && getState().doc.nodes[id]?.type === 'frame' && getState().doc.nodes[id].w >= 1000)
  if (movil && desk.length && !err && !stopped) {
    updateTurn(t.id, (x) => ({ ...x, thinking: 'Diseño la versión móvil a 390…' }))
    cortado = false
    const merr = await stream(a, { prompt: t.prompt, doc: getState().doc, selection: [], history: [], mobileOf: desk[0], ...modeBody })
    if (merr && !stopped) skipStep(a, { op: 'note', text: 'Versión móvil' }, merr)
    await drain()
    await keepGoing(a, t, { ...modeBody, mobileOf: desk[0] })
  }
  // Revisión automática: si el turno ha creado frames nuevos, se capturan y Claude corrige en una pasada (mismo turno, un solo deshacer).
  const frames = getState().doc.root.filter((id) => !s.doc.nodes[id] && getState().doc.nodes[id]?.type === 'frame')
  if (frames.length && !err && !stopped) {
    reviewing = true
    updateTurn(t.id, (x) => ({ ...x, thinking: 'Reviso el diseño con una captura…' }))
    const folders = (getState().turns.find((x) => x.id === t.id)?.carpetas ?? []).map((c) => ({ id: c.id, role: c.papel }))
    // Todos los frames nuevos (el servidor acepta hasta 24 en una revisión).
    const rerr = await stream(a, { prompt: t.prompt, doc: getState().doc, selection: [], history: [], review: { frames: frames.slice(0, 24) }, folders, ...modeBody })
    if (rerr && !stopped) skipStep(a, { op: 'note', text: 'Revisión' }, rerr)
    await drain()
    reviewing = false
  }
  finishTurn()
}

/** Si la pasada se cortó por largo, hasta dos más que siguen con lo que falte (mismo turno). */
async function keepGoing(a: Agent, t: Turn, extra: object) {
  for (let i = 0; i < 2 && cortado && !stopped; i++) {
    cortado = false
    updateTurn(t.id, (x) => ({ ...x, thinking: 'La respuesta se cortó: sigo con lo que falta…' }))
    const e = await stream(a, { prompt: t.prompt, doc: getState().doc, selection: [], history: [], continuar: true, ...extra })
    if (e && !stopped) skipStep(a, { op: 'note', text: 'Continuación' }, e)
    await drain()
  }
}

function startTurn(prompt: string, extra: Partial<Turn> = {}): Turn {
  const s = getState()
  const t: Turn = { id: Math.random().toString(36).slice(2), prompt, status: 'thinking', before: s.doc, steps: [], ...extra }
  turnId = t.id
  agents = []
  ctrls = []
  reserved = new Set()
  stopped = false
  ideaNote = false
  setState({ aiBusy: true, turns: [...s.turns, t], rightTab: 'ai', editingText: null })
  return t
}

/** Pide operaciones al servidor y las pone en la cola del agente. Devuelve el error si lo hubo. */
async function stream(a: Agent, body: object): Promise<string | null> {
  const ctrl = new AbortController()
  ctrls.push(ctrl)
  let got = 0
  let error: string | null = null
  try {
    const res = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal })
    if (!res.ok || !res.body) {
      const j = await res.json().catch(() => null)
      throw new Error(j?.error ?? `El servidor respondió ${res.status}`)
    }
    await readSSE(res.body, (event, data) => {
      if (stopped) return
      if (event === 'start') {
        // Estilo detectado por la petición: se queda guardado en el documento (y se deshace con el turno).
        const d = data as { estilo?: string | null; modo?: Turn['modo']; referencia?: string; movil?: boolean }
        const estilo = d.estilo ?? undefined
        if (d.movil) movil = true
        updateTurn(turnId, (x) => ({ ...x, status: 'streaming', estilo: estilo ?? x.estilo, ...(d.modo && { modo: d.modo, referencia: d.referencia }) }))
        if (estilo && !getState().doc.style) live({ ...getState().doc, style: estilo })
      }
      else if (event === 'cortado') cortado = true
      else if (event === 'thinking') {
        if (a === agents[0]) updateTurn(turnId, (x) => ({ ...x, thinking: ((x.thinking ?? '') + (data as { text: string }).text).slice(-600) }))
      } else if (event === 'op') {
        got++
        accept(a, data as Op)
      } else if (event === 'invalid') {
        const d = data as { error: string; line: string }
        skipStep(a, { op: 'note', text: d.line.slice(0, 80) }, `Operación no válida: ${d.error}`)
      } else if (event === 'carpeta') {
        const c = data as CarpetaAbierta
        updateTurn(turnId, (x) => ({ ...x, carpetas: [...(x.carpetas ?? []), c] }))
      } else if (event === 'brujula') {
        const fuentes = (data as { fuentes: FuenteBrujula[] }).fuentes
        updateTurn(turnId, (x) => ({ ...x, brujula: fuentes }))
      } else if (event === 'juego') {
        const o = data as ObjetoJuego
        updateTurn(turnId, (x) => ({ ...x, juego: [...(x.juego ?? []).filter((j) => j.objeto !== o.objeto || j.tipo !== o.tipo), o] }))
      } else if (event === 'error') error = (data as { message: string }).message
    })
  } catch (e) {
    if (!stopped) error = (e as Error).message || 'Error de red'
  }
  return error && !got ? error : error && `${error} (tras ${got} operaciones)`
}

function skipStep(a: Agent, op: Op, error: string) {
  updateTurn(turnId, (x) => ({ ...x, steps: [...x.steps, { op, status: 'skipped', error, agent: a.letter }] }))
}

/** En variantes, cada agente solo toca su frame; sus ids llevan su letra delante para no chocar con los de las otras. */
function accept(a: Agent, op: Op) {
  if (!a.frame || op.op === 'note') return enqueue(a, op)
  const owned = a.owned!
  const map = a.map!
  const r = (id: string) => map.get(id) ?? id
  // En el experimento, cada dirección tiene sus variables (claro y oscuro): con su letra delante para no pisar las de las
  // otras, y sus «bind» traducidos.
  if (a.raiz && op.op === 'var') {
    const id = map.get(op.id) ?? (op.id.toLowerCase().startsWith(`${a.letter!.toLowerCase()}-`) ? op.id : `${a.letter!.toLowerCase()}-${op.id}`.slice(0, 48))
    map.set(op.id, id)
    return enqueue(a, { ...op, id })
  }
  const conBind = (o: Op): Op => (a.raiz && (o.op === 'create' || o.op === 'update') && o.props.bind ? ({ ...o, props: { ...o.props, bind: Object.fromEntries(Object.entries(o.props.bind).map(([k, v]) => [k, typeof v === 'string' ? r(v) : v])) } } as Op) : o)
  const not = (id: string) => skipStep(a, op, `«${id}» no es de la variante ${a.letter}`)
  if (op.op === 'create') {
    // En el experimento, la versión móvil de su dirección es un frame suyo en la raíz del lienzo.
    const raiz = !op.parent && !!a.raiz && op.type === 'frame' && (op.props.w ?? 1440) <= 480
    const parent = raiz ? null : op.parent ? r(op.parent) : a.frame!
    if (parent !== null && !owned.has(parent)) return not(op.parent!)
    const prefix = a.letter!.toLowerCase() + '-'
    const base = op.id.toLowerCase().startsWith(prefix) ? op.id : (prefix + op.id).slice(0, 48)
    let id = base
    for (let n = 2; getState().doc.nodes[id] || reserved.has(id); n++) id = `${base.slice(0, 44)}-${n}`
    map.set(op.id, id)
    owned.add(id)
    reserved.add(id)
    if (raiz) a.movil = id
    return enqueue(a, conBind({ ...op, id, parent }))
  }
  const id = r(op.id)
  if (!owned.has(id)) return not(op.id)
  if (id === a.frame) {
    if (op.op !== 'update') return skipStep(a, op, 'El frame de la variante no se mueve ni se borra')
    const { x: _x, y: _y, name: _n, ...props } = op.props
    return enqueue(a, conBind({ ...op, id, props }))
  }
  if (op.op === 'move' && op.parent !== undefined) {
    const p = op.parent ? r(op.parent) : null
    if (!p || !owned.has(p)) return not(op.parent ?? 'lienzo')
    return enqueue(a, { ...op, id, parent: p })
  }
  enqueue(a, conBind({ ...op, id } as Op))
}

async function drain() {
  while (agents.some((a) => a.processing)) await Promise.all(agents.map((a) => a.processing))
}

function enqueue(a: Agent, op: Op) {
  const i = turn()!.steps.length
  updateTurn(turnId, (x) => ({ ...x, steps: [...x.steps, { op, status: 'pending', agent: a.letter }] }))
  a.queue.push(i)
  updateRate()
  if (!a.processing) a.processing = processQueue(a)
}

async function processQueue(a: Agent) {
  while (a.queue.length && !stopped) {
    updateRate()
    const i = a.queue.shift()!
    const op = turn()!.steps[i].op
    setStep(i, { status: 'running' })
    try {
      await perform(op, a)
      if (op.op === 'note' && !a.letter && !reviewing && !ideaNote) updateTurn(turnId, (x) => ({ ...x, note: op.text }))
      // La idea de la marca es la nota del turno (manda sobre las notas que vengan después).
      if (op.op === 'brand' && !a.letter && !reviewing) { ideaNote = true; updateTurn(turnId, (x) => ({ ...x, note: `Idea: ${op.idea}` })) }
      setStep(i, { status: 'applied' })
    } catch (e) {
      setStep(i, { status: 'skipped', error: (e as Error).message })
    }
  }
  a.processing = null
}

function finishTurn() {
  const t = turn()!
  if (t.variantsOf) live(sortVariants(getState().doc, t.variantsOf))
  const s = getState()
  agents.forEach(hideCursor)
  if (t.before && s.doc !== t.before) setState({ past: [...s.past, t.before], future: [] })
  const status: Turn['status'] = stopped ? 'stopped' : t.error ? 'error' : 'done'
  updateTurn(t.id, (x) => ({
    ...x,
    status,
    after: getState().doc,
    steps: x.steps.map((st) => (st.status === 'pending' || st.status === 'running' ? { ...st, status: 'skipped', error: 'Detenido' } : st)),
  }))
  clock.rate = 1
  setState({ aiBusy: false, agentTargets: [] })
  ctrls = []
}

// ───────────────────────── Variantes ─────────────────────────

const VARIANT_LETTERS = ['A', 'B', 'C'] as const

/** Tres versiones de un frame a la vez, una por agente, en una fila a su derecha. */
export async function runVariants(of: string, prompt = '') {
  const s = getState()
  if (s.aiBusy || s.embed.readOnly || !canVary(s.doc, of)) return
  const orig = s.doc.nodes[of]
  const ob = absBounds(s.doc, of)
  const gap = 160
  // Empieza a la derecha de todo lo que comparte altura con el original.
  let x = ob.x + ob.w
  for (const id of s.doc.root) {
    const b = absBounds(s.doc, id)
    if (b.y < ob.y + ob.h && b.y + b.h > ob.y && b.x + b.w > ob.x) x = Math.max(x, b.x + b.w)
  }
  x = Math.ceil((x + gap) / 8) * 8
  let doc = s.doc
  const frames = VARIANT_LETTERS.map((letter, i) => {
    const id = newId(doc, `variante-${letter}`)
    const op: Op = {
      op: 'create', id, type: 'frame', parent: null, label: `Variante ${letter}`,
      props: {
        name: `Variante ${letter} · ${orig.name}`.slice(0, 80), x: x + i * (ob.w + gap), y: ob.y, w: orig.w, h: orig.h,
        fill: orig.fill, radius: orig.radius, stroke: orig.stroke, strokeWidth: orig.strokeWidth, shadow: orig.shadow, clip: true,
        variant: { of, label: letter }, // campo del documento, no de la IA (no está en el esquema de operaciones)
      } as Props,
    }
    doc = applyOp(doc, op)
    return { letter, id, op }
  })

  const t = startTurn(prompt.trim() || 'Tres propuestas distintas', { variantsOf: of })
  const ids = frames.map((f) => f.id)
  if (animated()) await ensureVisible(unionBounds(doc, ids), false, true)
  const list = frames.map((f) => {
    const a = newAgent(`Claude ${f.letter}`, false, { letter: f.letter, frame: f.id, owned: new Set([f.id]), map: new Map() })
    enqueue(a, f.op)
    // Con su frame dibujado, cada cursor espera a su modelo.
    a.processing?.then(() => !a.queue.length && (a.v.cursor.verb = 'piensa'))
    return a
  })
  if (!animated()) Promise.all(list.map((a) => a.processing)).then(() => zoomToFit(ids))
  // Paso previo: qué tipo de web es y tres direcciones de arte que contrasten (~8–10 s, mientras se dibujan los frames).
  const { tipo, direcciones, fotos } = await directions(s.doc, of, prompt.trim())
  if (stopped) return (await drain(), finishTurn())
  updateTurn(t.id, (x) => ({ ...x, directions: direcciones.map((d) => d.nombre), note: tipo || undefined }))
  list.forEach((a, i) => {
    enqueue(a, { op: 'update', id: a.frame!, props: { name: direcciones[i].nombre }, label: `Dirección «${direcciones[i].nombre}»` })
    a.processing?.then(() => !a.queue.length && (a.v.cursor.verb = 'piensa'))
  })
  const ask = (a: Agent, i = list.indexOf(a)) => stream(a, {
    prompt: t.prompt, doc, selection: [of], history: [], ...aiBody(),
    variant: { letter: a.letter, frame: a.frame, of, tipo, direction: direcciones[i], others: direcciones.filter((_, j) => j !== i).map((d) => d.nombre), run: t.id, fotos },
  })
  const errors = await Promise.all(list.map(ask))
  // Si alguna falló sin llegar a empezar (límite del proxy, red), se reintenta una vez, de una en una.
  for (const [i, a] of list.entries()) {
    let err = errors[i]
    if (err && !stopped && !turn()!.steps.some((st) => st.agent === a.letter && st.op.op !== 'note' && st.op.id !== a.frame)) err = await ask(a)
    if (err && !stopped) updateTurn(t.id, (x) => ({ ...x, error: [x.error, `Variante ${a.letter}: ${err}`].filter(Boolean).join(' · ') }))
  }
  await drain()
  finishTurn()
}

// ───────────────────────── Experimento ─────────────────────────

const LETRAS_EXP = ['A', 'B', 'C', 'D'] as const
type ConceptoSrv = { nombre: string; idea: string; objeto: { que: string; prompt: string; capa: string }; tipografia: { titular: string; texto: string; porque: string }; paleta: Record<string, string>; rompe: string; composicion: string }

async function postJSON<T>(url: string, body: object): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const ctrl = new AbortController()
  ctrls.push(ctrl)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal })
    const j = await res.json().catch(() => null)
    return res.ok ? { ok: true, data: j as T } : { ok: false, error: j?.error ?? `El servidor respondió ${res.status}` }
  } catch (e) { return { ok: false, error: (e as Error).message || 'Error de red' } }
}

/** Modo experimento: el mismo encargo en 4 direcciones radicalmente distintas. El director propone 4 conceptos, 4 agentes
 * maquetan a la vez (escritorio y móvil) y el crítico puntúa sorpresa y oficio: lo que no se lee se corrige una vez y,
 * si sigue sin leerse, se descarta. */
export async function runExperiment(prompt: string) {
  const s = getState()
  if (s.aiBusy || s.embed.readOnly || !prompt.trim()) return
  // Cuatro columnas a la derecha de todo: escritorio (1440) y, al lado, su móvil (390).
  let x0 = 0
  for (const id of s.doc.root) { const b = absBounds(s.doc, id); x0 = Math.max(x0, b.x + b.w + 400) }
  x0 = Math.ceil(x0 / 8) * 8
  const COL = 1440 + 160 + 390 + 400
  let doc = s.doc
  const frames = LETRAS_EXP.map((letter, i) => {
    const id = newId(doc, `experimento-${letter.toLowerCase()}`)
    const op: Op = { op: 'create', id, type: 'frame', parent: null, label: `Experimento ${letter}`, props: { name: `Experimento ${letter}`, x: x0 + i * COL, y: 0, w: 1440, h: 900, fill: '#ffffff', clip: true } }
    doc = applyOp(doc, op)
    return { letter, id, op }
  })
  const t = startTurn(prompt.trim(), { experimento: { conceptos: [] } })
  if (animated()) await ensureVisible(unionBounds(doc, frames.map((f) => f.id)), false, true)
  const list = frames.map((f) => {
    const a = newAgent(`Experimento ${f.letter}`, false, { letter: f.letter, frame: f.id, owned: new Set([f.id]), map: new Map(), raiz: true })
    enqueue(a, f.op)
    a.processing?.then(() => !a.queue.length && (a.v.cursor.verb = 'piensa'))
    return a
  })
  updateTurn(t.id, (x) => ({ ...x, thinking: 'El director creativo busca 4 conceptos que no se parezcan…' }))
  const r = await postJSON<{ modelo: string; conceptos: ConceptoSrv[]; descartados: string[]; aviso?: string }>('/api/experimento/conceptos', { prompt: t.prompt })
  if (!r.ok || stopped) {
    if (!r.ok) updateTurn(t.id, (x) => ({ ...x, error: r.error }))
    await drain()
    return finishTurn()
  }
  const cs = r.data.conceptos
  const info = () => list.map((a, i) => ({ letra: a.letter!, frame: a.frame!, movil: a.movil, nombre: cs[i].nombre, idea: cs[i].idea, objeto: cs[i].objeto.que, titular: cs[i].tipografia.titular, rompe: cs[i].rompe }))
  updateTurn(t.id, (x) => ({ ...x, note: `4 conceptos de ${r.data.modelo}${r.data.aviso ? ` · ${r.data.aviso}` : ''}`, experimento: { modelo: r.data.modelo, conceptos: info(), descartados: r.data.descartados } }))
  list.forEach((a, i) => enqueue(a, { op: 'update', id: a.frame!, props: { name: `${a.letter} · ${cs[i].nombre}` }, label: `Concepto «${cs[i].nombre}»` }))
  const exp = (a: Agent) => { const i = list.indexOf(a); return { letter: a.letter, frame: a.frame, concepto: cs[i], otros: cs.filter((_, j) => j !== i).map((c) => c.nombre) } }
  const base = () => ({ prompt: t.prompt, doc: getState().doc, selection: [], history: [], ...aiBody() })
  // Escritorio, las 4 a la vez; luego su versión móvil, las 4 a la vez.
  const errs = await Promise.all(list.map((a) => stream(a, { ...base(), experimento: exp(a) })))
  await drain()
  if (!stopped) await Promise.all(list.map((a, i) => (errs[i] ? null : stream(a, { ...base(), mobileOf: a.frame, experimento: exp(a) }))))
  await drain()
  list.forEach((a, i) => errs[i] && updateTurn(t.id, (x) => ({ ...x, error: [x.error, `Experimento ${a.letter}: ${errs[i]}`].filter(Boolean).join(' · ') })))
  // El crítico: sorpresa y oficio. Lo que no pasa el oficio se corrige una vez y se vuelve a puntuar.
  const critica = (corregidas: Set<string>) => postJSON<{ veredictos: VeredictoExp[] }>('/api/experimento/critica', {
    prompt: t.prompt, doc: getState().doc, direcciones: list.map((a, i) => ({ frame: a.frame, ...(a.movil && { movil: a.movil }), concepto: cs[i], corregida: corregidas.has(a.frame!) })),
  })
  if (stopped) { await drain(); return finishTurn() }
  updateTurn(t.id, (x) => ({ ...x, thinking: 'El crítico puntúa sorpresa y oficio…', experimento: { ...x.experimento!, conceptos: info() } }))
  // Hasta dos rondas de arreglo: lo que no pasa el oficio se corrige una vez; si tras corregirlo sigue sin pasar, se descarta.
  const corregidas = new Set<string>()
  let v = await critica(corregidas)
  for (let ronda = 0; ronda < 2 && v.ok && !stopped; ronda++) {
    const pendientes = list.filter((a) => v.ok && !corregidas.has(a.frame!) && v.data.veredictos.find((x) => x.frame === a.frame)?.estado === 'corregir')
    if (!pendientes.length) break
    updateTurn(t.id, (x) => ({ ...x, thinking: `Corrijo el oficio de ${pendientes.map((a) => a.letter).join(', ')}…` }))
    await Promise.all(pendientes.map((a) => stream(a, { ...base(), prompt: `${t.prompt}\n\nCorrige solo el oficio de esta dirección sin perder su idea ni su objeto: contraste AA en claro y en oscuro, nada que se pise o se corte salvo el objeto con el titular, jerarquía clara.`, review: { frames: [a.frame!, ...(a.movil ? [a.movil] : [])] }, experimento: exp(a) })))
    await drain()
    pendientes.forEach((a) => corregidas.add(a.frame!))
    v = await critica(corregidas)
  }
  if (v.ok) {
    const vs = v.data.veredictos
    updateTurn(t.id, (x) => ({ ...x, experimento: { ...x.experimento!, conceptos: info(), veredictos: vs } }))
    for (const x of vs) {
      const a = list.find((y) => y.frame === x.frame)
      if (a && x.estado === 'descartada') enqueue(a, { op: 'update', id: a.frame!, props: { name: `${a.letter} · descartada (oficio ${x.oficio})` }, label: 'Descartada por oficio' })
    }
  } else updateTurn(t.id, (x) => ({ ...x, error: [x.error, `Crítico: ${v.ok ? '' : v.error}`].filter(Boolean).join(' · ') }))
  await drain()
  finishTurn()
}

interface Direction { nombre: string; paleta: string; tipografia: string; composicion: string; imagen: string; texto: string }

async function directions(doc: Doc, of: string, prompt: string): Promise<{ tipo: string; direcciones: Direction[]; fotos?: { sector: string[]; respaldo: string[] } }> {
  const ctrl = new AbortController()
  ctrls.push(ctrl)
  try {
    const res = await fetch('/api/direcciones', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ doc, of, prompt }), signal: ctrl.signal })
    if (res.ok) return await res.json()
  } catch {}
  return { tipo: '', direcciones: VARIANT_LETTERS.map((l) => ({ nombre: `Variante ${l}`, paleta: '', tipografia: '', composicion: '', imagen: '', texto: '' })) }
}

/** «Quedarme con esta» (o con el original): un solo paso de deshacer. */
export async function keepVariant(id: string) {
  const s = getState()
  if (s.aiBusy || s.embed.readOnly || !s.doc.nodes[id]) return
  const next = keepVariantDoc(s.doc, id)
  if (next === s.doc) return
  setState({ aiBusy: true, selection: [] })
  // La elegida va a su sitio mientras la cámara la sigue.
  if (animated()) await Promise.all([animateDiff(s.doc, next), ensureVisible(absBounds(next, id), !next.nodes[id].parent)])
  restore((st) => ({ doc: next, past: [...st.past, s.doc], future: [], aiBusy: false, selection: [id] }))
}

/** Detener: corta el streaming y la cola. Lo ya aplicado se queda. */
export function stopAI() {
  stopped = true
  ctrls.forEach((c) => c.abort())
  agents.forEach((a) => (a.queue = []))
  finishAll()
}

async function readSSE(body: ReadableStream<Uint8Array>, on: (event: string, data: unknown) => void) {
  const reader = body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i: number
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i)
      buf = buf.slice(i + 2)
      let event = 'message'
      let data = ''
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data += line.slice(5).trim()
      }
      try {
        on(event, data ? JSON.parse(data) : null)
      } catch {}
    }
  }
}

// ───────────────────────── Repetir y deshacer ─────────────────────────

let replayStop = false
export async function replayTurn(id: string) {
  const s = getState()
  const t = turn(id)
  if (s.aiBusy || !t?.before) return
  const current = s.doc
  replayStop = false
  stopped = false
  agents = []
  restore({ aiBusy: true, doc: t.before, selection: [], replaying: { turn: id, step: -1 }, editingText: null })
  clock.rate = fast() ? 2 : 1
  // Un agente por letra (variantes) o uno solo; cada uno repite sus pasos en orden.
  const groups = new Map<string, number[]>()
  t.steps.forEach((st, i) => st.status === 'applied' && groups.set(st.agent ?? '', [...(groups.get(st.agent ?? '') ?? []), i]))
  const multi = groups.size > 1
  try {
    if (multi && animated() && t.after) {
      const frames = t.steps.filter((st) => st.op.op === 'create' && st.op.parent === null && st.agent).map((st) => (st.op as { id: string }).id)
      const ids = frames.filter((f) => t.after!.nodes[f])
      if (ids.length) await ensureVisible(unionBounds(t.after, ids), false, true)
    }
    await Promise.all([...groups].map(async ([letter, idx]) => {
      const a = newAgent(letter ? `Claude ${letter}` : 'Claude', !multi, { letter: letter || undefined })
      for (const i of idx) {
        if (replayStop) break
        setState({ replaying: { turn: id, step: i } })
        try {
          await perform(t.steps[i].op, a)
        } catch {}
      }
    }))
  } finally {
    agents.forEach(hideCursor)
    clock.rate = 1
    restore({ doc: current, aiBusy: false, replaying: null, agentTargets: [] })
  }
}
export function stopReplay() {
  replayStop = true
  finishAll()
}

/** ¿Se puede deshacer el turno entero? Solo si no ha habido cambios después. */
export function canUndoTurn(t: Turn) {
  const s = getState()
  return !s.aiBusy && !!t.before && !!t.after && t.after !== t.before && s.doc === t.after && s.past[s.past.length - 1] === t.before
}

export async function undoTurn(id: string) {
  const t = turn(id)
  if (!t?.before || !canUndoTurn(t)) return
  const s = getState()
  setState({ aiBusy: true, selection: [] })
  if (!reducedMotion() && getState().speed !== 'instant') await animateDiff(s.doc, t.before)
  restore((st) => ({ doc: t.before!, past: st.past.slice(0, -1), future: [t.after!, ...st.future], aiBusy: false }))
}

/** Transición animada entre dos documentos (deshacer un turno): lo nuevo se va, lo cambiado vuelve con su muelle. */
async function animateDiff(from: Doc, to: Doc) {
  const prevRate = clock.rate
  clock.rate = 2
  const removed = Object.keys(from.nodes).filter((id) => !to.nodes[id] && !(from.nodes[id].parent && !to.nodes[from.nodes[id].parent!]))
  await Promise.all(removed.map((id) => tween(220, (p) => setOverride(id, { opacity: from.nodes[id].opacity * (1 - p), _scale: 1 - 0.04 * p }))))
  const changed = Object.keys(to.nodes).filter((id) => from.nodes[id] && from.nodes[id] !== to.nodes[id])
  const added = Object.keys(to.nodes).filter((id) => !from.nodes[id])
  // Si cambió de padre (elegir una variante anidada), sale de donde se veía.
  const start = (id: string) => {
    const n = from.nodes[id]
    if (n.parent === to.nodes[id].parent) return n
    const a = absPos(from, id)
    const p = to.nodes[id].parent ? absPos(to, to.nodes[id].parent!) : { x: 0, y: 0 }
    return { ...n, x: a.x - p.x, y: a.y - p.y }
  }
  for (const id of changed) setOverride(id, pick(start(id), to.nodes[id]))
  for (const id of added) setOverride(id, { opacity: 0 })
  restore({ doc: to })
  removed.forEach((id) => setOverride(id, null))
  await Promise.all([
    ...changed.map((id) => animateProps(id, start(id), to.nodes[id], () => {})),
    ...added.map((id) => tween(220, (p) => setOverride(id, { opacity: to.nodes[id].opacity * p })).then(() => setOverride(id, null))),
  ])
  ;[...changed, ...added].forEach((id) => to.nodes[id] && halo(id, absBounds(to, id)))
  clock.rate = prevRate
}

// ───────────────────────── Ejecutar y animar una operación ─────────────────────────

async function perform(op: Op, a: Agent) {
  if (op.op === 'note' || op.op === 'cambio') return
  const prev = getState().doc
  const next = applyOp(prev, op) // lanza si no se puede aplicar
  // Se aplica sobre el documento del momento: otros agentes pueden haberlo cambiado mientras este animaba.
  // Lo que el auto layout recoloca por esta operación (hermanos, el frame que crece) va con su muelle.
  const reflows: Promise<void>[] = []
  const commit = () => {
    const before = getState().doc
    // Si nadie ha tocado el documento mientras se animaba, vale el que ya se calculó.
    live(before === prev ? next : applyOp(before, op))
    if (animated()) reflows.push(reflow(before, getState().doc, op.id))
  }
  if (op.op === 'page') {
    // Otra página: se cambia y la cámara la encuadra (lo que venga se dibuja ahí).
    commit()
    if (a.camera) requestAnimationFrame(() => getState().doc.root.length && zoomToFit())
    await wait(300)
    return
  }
  if (op.op === 'var' || op.op === 'brand') {
    // Una variable no es un nodo: lo que cambia es lo que está atado a ella (con su transición de color).
    commit()
    await Promise.all(reflows)
    return
  }
  if (!animated()) {
    commit()
    if (next.nodes[op.id]) halo(op.id, absBounds(next, op.id), reducedMotion() ? 'fixed' : 'ring', 400)
    else if (prev.nodes[op.id]) halo(null, absBounds(prev, op.id), 'ghost', 400)
    return
  }
  target(op.id, true)
  try {
    if (op.op === 'create') await animateCreate(a, op.id, next, commit)
    else if (op.op === 'component') await animateComponent(a, op, prev, next, commit)
    else if (op.op === 'delete') await animateDelete(a, op.id, prev, commit)
    else {
      let from = prev
      if (op.op === 'move' && op.parent !== undefined && op.parent !== prev.nodes[op.id].parent) {
        from = reparent(prev, op.id, op.parent, op.index, true)
        live(reparent(getState().doc, op.id, op.parent, op.index, true))
      }
      await animateUpdate(a, op.id, from, next, commit)
    }
  } finally {
    target(op.id, false)
  }
  await Promise.all(reflows)
  await wait(80)
}

/** Muelle para lo que cambió de sitio o de tamaño sin ser el nodo de la operación (auto layout, grupos). */
function reflow(before: Doc, after: Doc, skip: string) {
  const moved = Object.keys(after.nodes).filter((id) => {
    if (id === skip || !before.nodes[id]) return false
    const a = before.nodes[id], b = after.nodes[id]
    return a !== b && (GEO.some((k) => Math.abs(a[k] - b[k]) > 0.5) || COLORS.some((k) => a[k] !== b[k]))
  })
  return Promise.all(moved.map((id) => {
    const b = before.nodes[id]
    const from = { ...after.nodes[id], x: b.x, y: b.y, w: b.w, h: b.h, fill: b.fill, stroke: b.stroke }
    setOverride(id, pick(from, after.nodes[id]))
    return animateProps(id, from, after.nodes[id], () => {})
  })).then(() => {})
}

async function animateCreate(a: Agent, id: string, next: Doc, commit: () => void) {
  const n = next.nodes[id]
  const b = absBounds(next, id)
  if (a.camera) await ensureVisible(b, n.type === 'frame' && !n.parent)
  await fly(a, b.x, b.y, CREATE_VERB[n.type])
  if (!fast()) await wait(100)

  if (n.type === 'text') {
    setOverride(id, { _chars: 0 })
    commit()
    grab(a, id, TYPE_TAG[n.type])
    const len = n.text.length
    await tween(Math.min(900, 22 * len), (p) => setOverride(id, { _chars: len * p }), linear)
  } else {
    setOverride(id, { _draw: 0, _fill: 0 })
    commit()
    grab(a, id, TYPE_TAG[n.type])
    await tween(420, (p) => {
      setOverride(id, { _draw: p, _fill: 0 })
      const pt = n.type === 'path' ? pathPoint(n, b, p) : perimeterPoint(n.type, b, p)
      a.v.cursor.x = pt.x
      a.v.cursor.y = pt.y
    }, easeInOut)
    await tween(180, (p) => setOverride(id, { _draw: 1, _fill: p }), linear)
  }
  setOverride(id, null)
  // Una instancia trae su contenido del principal: entra pieza a pieza, como un componente.
  if (getState().doc.nodes[id]?.children.length) {
    const units = revealUnits([id], getState().doc)
    units.forEach((u) => setOverride(u, { opacity: 0 }))
    await reveal(a, units)
  }
  release(a, id)
}

function revealUnits(roots: string[], doc: Doc): string[] {
  const units: string[] = []
  const walk = (id: string) => {
    for (const c of doc.nodes[id]?.children ?? []) {
      const n = doc.nodes[c]
      if (n.type === 'frame' && n.fill === 'transparent' && !n.dish && n.children.length && !n.fills?.length) walk(c)
      else units.push(c)
    }
  }
  roots.forEach(walk)
  return units
}

/** Lo de dentro de unos nodos recién creados entra de arriba abajo, con el cursor recorriéndolo. */
async function reveal(a: Agent, units: string[]) {
  const gap = Math.max(12, Math.min(60, 1600 / Math.max(1, units.length)))
  const fades: Promise<void>[] = []
  for (const u of units) {
    const d = getState().doc
    if (!d.nodes[u]) continue
    const ub = absBounds(d, u)
    a.v.cursor.x = ub.x + Math.min(ub.w, 32)
    a.v.cursor.y = ub.y + Math.min(ub.h, 24)
    const o = d.nodes[u].opacity
    fades.push(tween(200, (p) => setOverride(u, { opacity: o * p })).then(() => setOverride(u, null)))
    await wait(gap)
  }
  await Promise.all(fades)
}

async function animateUpdate(a: Agent, id: string, from: Doc, next: Doc, commit: () => void) {
  const cur = shown(from, id)!
  const nn = next.nodes[id]
  const b = shownBounds(from, id)
  if (a.camera) await ensureVisible(b, false)
  const moving = cur.x !== nn.x || cur.y !== nn.y
  const resizing = cur.w !== nn.w || cur.h !== nn.h
  const recolor = COLORS.some((k) => cur[k] !== nn[k])
  const verb = moving ? 'mueve' : resizing ? 'redimensiona' : recolor ? 'cambia el color' : cur.text !== nn.text ? 'reescribe el texto' : 'ajusta'
  const anchor = () => {
    const sb = shownBounds(getState().doc, id)
    return !moving && resizing ? { x: sb.x + sb.w, y: sb.y + sb.h } : { x: sb.x + sb.w / 2, y: sb.y + sb.h / 2 }
  }
  const p0 = !moving && resizing ? { x: b.x + b.w, y: b.y + b.h } : { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  await fly(a, p0.x, p0.y, verb)
  if (!fast()) await wait(100)
  setOverride(id, pick(cur, nn))
  commit()
  grab(a, id, TYPE_TAG[nn.type])
  await animateProps(id, cur, nn, () => {
    if (moving || resizing) {
      const p = anchor()
      a.v.cursor.x = p.x
      a.v.cursor.y = p.y
    }
  })
  release(a, id)
}

/**
 * Componente (capítulo de carta, índice…): se traza su contorno y su contenido entra pieza a pieza, de arriba abajo,
 * con el cursor recorriéndolo. Las filas entran enteras (nombre, puntos y precio a la vez).
 */
async function animateComponent(a: Agent, op: Extract<Op, { op: 'component' }>, prev: Doc, next: Doc, commit: () => void) {
  const label = COMPONENTS[op.component]?.label ?? 'Componente'
  const roots = next.nodes[op.parent].children.filter((c) => c === op.id || (!prev.nodes[c] && next.nodes[c].component === op.component))
  const units = revealUnits(roots, next)
  const b = absBounds(next, roots[0])
  if (a.camera) await ensureVisible(b, false)
  await fly(a, b.x, b.y, `compone ${label.toLowerCase()}`)
  roots.forEach((r) => setOverride(r, { _draw: 0, _fill: 0 }))
  units.forEach((u) => setOverride(u, { opacity: 0 }))
  commit()
  grab(a, roots[0], label)
  await tween(420, (p) => {
    roots.forEach((r) => setOverride(r, { _draw: p, _fill: 0 }))
    const pt = perimeterPoint('rect', b, p)
    a.v.cursor.x = pt.x
    a.v.cursor.y = pt.y
  }, easeInOut)
  await tween(180, (p) => roots.forEach((r) => setOverride(r, { _draw: 1, _fill: p })), linear)
  roots.forEach((r) => setOverride(r, null))
  await reveal(a, units)
  release(a, roots[0])
}

/** Valores de partida (los de antes) de todo lo que cambia. */
function pick(cur: TNode, nn: TNode): Override {
  const ov: Record<string, unknown> = {}
  for (const k of [...GEO, ...COLORS, ...NUMS]) if (cur[k] !== nn[k]) ov[k] = cur[k]
  if (cur.text !== nn.text) ov._chars = 0
  return ov as Override
}

async function animateProps(id: string, cur: TNode, nn: TNode, onFrame: () => void) {
  const ov: Override = pick(cur, nn)
  const push = () => {
    setOverride(id, { ...ov })
    onFrame()
  }
  const geo = GEO.filter((k) => cur[k] !== nn[k])
  const colors = COLORS.filter((k) => cur[k] !== nn[k])
  const nums = NUMS.filter((k) => cur[k] !== nn[k])
  const tasks: Promise<void>[] = []
  if (geo.length) tasks.push(spring(geo.map((k) => cur[k]), geo.map((k) => nn[k]), (v) => { geo.forEach((k, i) => (ov[k] = v[i])); push() }))
  if (colors.length) tasks.push(tween(240, (p) => { colors.forEach((k) => (ov[k] = mixColor(cur[k], nn[k], p))); push() }))
  if (nums.length) tasks.push(tween(200, (p) => { nums.forEach((k) => (ov[k] = (cur[k] ?? 0) + ((nn[k] ?? 0) - (cur[k] ?? 0)) * p)); push() }))
  if (cur.text !== nn.text) {
    const len = nn.text.length
    tasks.push(tween(Math.min(900, 22 * len), (p) => { ov._chars = len * p; push() }, linear))
  }
  await Promise.all(tasks)
  setOverride(id, null)
}

async function animateDelete(a: Agent, id: string, prev: Doc, commit: () => void) {
  const n = prev.nodes[id]
  const b = shownBounds(prev, id)
  if (a.camera) await ensureVisible(b, false)
  await fly(a, b.x + b.w / 2, b.y + b.h / 2, 'borra')
  grab(a, id, TYPE_TAG[n.type])
  await tween(220, (p) => setOverride(id, { opacity: n.opacity * (1 - p), _scale: 1 - 0.04 * p }))
  commit()
  setOverride(id, null)
  a.v.boxId = null
  halo(null, b, 'ghost', 300)
}

// ───────────────────────── Cursor, recuadro, halo y cámara ─────────────────────────

/** Punto a lo largo de un trazado (el cursor lo sigue mientras se dibuja). */
const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path')
function pathPoint(n: TNode, b: Rect, p: number) {
  probe.setAttribute('d', n.path ?? '')
  const len = probe.getTotalLength() || 1
  const q = probe.getPointAtLength(len * p)
  const [vw, vh] = n.vb ?? [b.w || 1, b.h || 1]
  return { x: b.x + (q.x * b.w) / vw, y: b.y + (q.y * b.h) / vh }
}

function perimeterPoint(type: TNode['type'], b: Rect, p: number) {
  if (type === 'ellipse') {
    const a = -Math.PI / 2 + p * Math.PI * 2
    return { x: b.x + b.w / 2 + (b.w / 2) * Math.cos(a), y: b.y + b.h / 2 + (b.h / 2) * Math.sin(a) }
  }
  let d = p * 2 * (b.w + b.h)
  if (d <= b.w) return { x: b.x + d, y: b.y }
  d -= b.w
  if (d <= b.h) return { x: b.x + b.w, y: b.y + d }
  d -= b.h
  if (d <= b.w) return { x: b.x + b.w - d, y: b.y + b.h }
  d -= b.w
  return { x: b.x, y: b.y + b.h - d }
}

function viewRect() {
  const el = document.querySelector('.canvas')!.getBoundingClientRect()
  const c = getState().camera
  return { x: -c.x / c.z, y: -c.y / c.z, w: el.width / c.z, h: el.height / c.z, sw: el.width, sh: el.height }
}

async function fly(a: Agent, x: number, y: number, verb: string) {
  const c = a.v.cursor
  c.verb = verb
  if (c.alpha < 1) {
    // Aparece desde la barra de la IA, abajo en el centro.
    const v = viewRect()
    c.x = v.x + v.w / 2
    c.y = v.y + v.h - 90 / getState().camera.z
    tween(200, (p) => (c.alpha = Math.max(c.alpha, p)))
  }
  const sx = c.x, sy = c.y
  const dx = x - sx, dy = y - sy
  const z = getState().camera.z
  const dist = Math.hypot(dx, dy) * z
  if (dist < 1) return
  if (dist < 24) {
    await tween(120, (p) => { c.x = sx + dx * p; c.y = sy + dy * p })
    return
  }
  const ms = Math.min(560, Math.max(240, 220 + dist * 0.35))
  // Arco leve: desplazamiento perpendicular que sube y baja.
  const len = Math.hypot(dx, dy)
  const nx = -dy / len, ny = dx / len
  const bow = Math.min(len * 0.12, 120 / z)
  await tween(ms, (p) => {
    const arc = Math.sin(Math.PI * p) * bow
    c.x = sx + dx * p + nx * arc
    c.y = sy + dy * p + ny * arc
  }, flyEase)
}

function hideCursor(a: Agent) {
  const v = a.v
  v.boxId = null
  const a0 = v.cursor.alpha
  const drop = () => (vis.agents = vis.agents.filter((x) => x !== v))
  if (a0 > 0) tween(300, (p) => (v.cursor.alpha = a0 * (1 - p))).then(drop)
  else drop()
}

function grab(a: Agent, id: string, tag: string) {
  const v = a.v
  v.boxId = id
  v.boxTag = tag
  v.boxAlpha = 0
  tween(140, (p) => v.boxId === id && (v.boxAlpha = p))
}

function release(a: Agent, id: string) {
  const d = getState().doc
  if (d.nodes[id]) halo(id, absBounds(d, id))
  if (a.v.boxId === id) a.v.boxId = null
}

function halo(id: string | null, rect: Rect, kind: Halo['kind'] = 'ring', ms = 600) {
  const h: Halo = { id, rect, p: 0, kind }
  vis.halos.push(h)
  tween(ms, (p) => (h.p = p), linear).then(() => {
    vis.halos = vis.halos.filter((x) => x !== h)
  })
}

/** Si lo que va a tocar el agente no se ve, la cámara se desplaza (y si hace falta, aleja). */
async function ensureVisible(b: Rect, frame: boolean, fit = false) {
  const v = viewRect()
  const m = 48 / getState().camera.z
  const inside = b.x >= v.x + m && b.y >= v.y + m && b.x + b.w <= v.x + v.w - m && b.y + b.h <= v.y + v.h - m - 70 / getState().camera.z
  if (inside && !frame) return
  const c0 = { ...getState().camera }
  let z = c0.z
  const pad = 80
  const availH = v.sh - 160
  if (frame) z = Math.min(1, (v.sw - pad * 2) / b.w, availH / Math.min(b.h, 1600))
  else if (fit) z = Math.min(1, (v.sw - pad * 2) / b.w, availH / b.h)
  else if (b.w * z > v.sw - pad * 2 || b.h * z > availH) z = Math.min((v.sw - pad * 2) / b.w, availH / b.h)
  if (inside && Math.abs(z - c0.z) < 0.01) return
  z = Math.max(0.05, Math.min(4, z))
  const tx = v.sw / 2 - (b.x + b.w / 2) * z
  const ty = frame || b.h * z > availH ? 70 - b.y * z : (v.sh - 70) / 2 - (b.y + b.h / 2) * z
  const lz0 = Math.log(c0.z), lz1 = Math.log(z)
  // Interpolar el punto del mundo en el centro de la vista, no la traslación, para que no "derrape".
  const cx0 = (v.sw / 2 - c0.x) / c0.z, cy0 = (v.sh / 2 - c0.y) / c0.z
  const cx1 = (v.sw / 2 - tx) / z, cy1 = (v.sh / 2 - ty) / z
  await tween(480, (p) => {
    const zz = Math.exp(lz0 + (lz1 - lz0) * p)
    const wx = cx0 + (cx1 - cx0) * p, wy = cy0 + (cy1 - cy0) * p
    setState({ camera: { z: zz, x: v.sw / 2 - wx * zz, y: v.sh / 2 - wy * zz } })
  }, easeInOut)
}

/** Encuadrar un elemento (clic en un paso del historial). */
export async function focusNode(id: string) {
  const d = getState().doc
  if (!d.nodes[id]) return
  await ensureVisible(absBounds(d, id), false)
}

import { useSyncExternalStore } from 'react'
import { emptyDoc, normalizeDoc, relayout, syncedFrom, type Doc, type Op } from './doc.ts'
import { migrateCopies, newCopyId, openCopies, readCopy, saveCopy, type CopyInfo } from './copies.ts'
import { syncDesign } from './components.ts'

export type Tool = 'select' | 'frame' | 'rect' | 'ellipse' | 'text' | 'hand' | 'scale' | 'pen'
export interface PenPt { x: number; y: number; in?: { x: number; y: number }; out?: { x: number; y: number } }
export type Speed = '1' | '2' | 'instant'
export interface Rect { x: number; y: number; w: number; h: number }
export interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number }

export interface Step {
  op: Op
  status: 'pending' | 'running' | 'applied' | 'skipped'
  error?: string
  /** Letra de la variante (A, B, C) en un turno de variantes. */
  agent?: string
  /** Cambio propuesto (modo «Mejorar web»): aprobado o devuelto al texto original. */
  decision?: 'ok' | 'original'
}
export interface Turn {
  id: string
  prompt: string
  status: 'thinking' | 'streaming' | 'done' | 'error' | 'stopped' | 'undone'
  error?: string
  note?: string
  /** Final del razonamiento de Claude mientras piensa (se muestra en la barra). */
  thinking?: string
  /** Documento antes y después (solo en memoria: no se guardan con la conversación). */
  before?: Doc
  after?: Doc
  steps: Step[]
  /** Estilo de organización que aplicó el servidor. */
  estilo?: string
  /** Modo del turno: desde cero (solo la idea) o mejorar una web que ya existe (con su referencia). */
  modo?: 'desde_cero' | 'mejorar_web'
  referencia?: string
  /** Turno de variantes: frame original y nombres de las tres direcciones de arte. */
  variantsOf?: string
  directions?: string[]
  /** Carpetas de Dani que abrió el turno antes de diseñar, con su papel y su nota de licencia. */
  carpetas?: CarpetaAbierta[]
  /** Fuentes de la brújula de diseño que orientaron el turno: qué tomó de cada una y qué cambió. */
  brujula?: FuenteBrujula[]
}

export interface FuenteBrujula { nombre: string; tipo: 'web' | 'idea'; uso?: string; toma: string; cambia: string }

export type Papel = 'referencia' | 'materia_prima'
export interface CarpetaAbierta { id: string; nombre: string; papel: Papel; licencia: string; aviso: string; archivos: number; hoja: string | null }

interface EmbedState {
  titulo: string
  readOnly: boolean
  dirty: boolean
  status: 'idle' | 'saving' | 'saved' | 'error'
  message: string
}

/** Modo incrustado (?incrustado=1): el documento lo manda quien incrusta y no se guarda en local. */
export const EMBEDDED = new URLSearchParams(location.search).get('incrustado') === '1'
/** Visor de solo lectura de un enlace compartido (/v/<id>). */
export const VIEWER = location.pathname.match(/^\/v\/([a-f0-9]{20})$/)?.[1] ?? null

export interface State {
  doc: Doc
  selection: string[]
  hover: string | null
  tool: Tool
  camera: { x: number; y: number; z: number }
  past: Doc[]
  future: Doc[]
  editingText: string | null
  guides: Guide[]
  marquee: Rect | null
  rightTab: 'design' | 'ai'
  turns: Turn[]
  aiBusy: boolean
  speed: Speed
  /** Modo elegido junto al encargo (auto: con referencia, mejorar; sin ella, desde cero) y la referencia (ruta o URL). */
  aiMode: 'auto' | 'desde_cero' | 'mejorar_web'
  aiRef: string
  /** Modelo elegido en la barra (vacío: el de por defecto del servidor) y sistema cerrado (solo lo del documento) o libre. */
  aiModel: string
  aiSistema: 'libre' | 'cerrado'
  highlight: string | null
  /** Nodos que los agentes están tocando ahora. */
  agentTargets: string[]
  /** Turno que se está repitiendo y paso en curso. */
  replaying: { turn: string; step: number } | null
  viewerReady: boolean
  embed: EmbedState
  /** Sesiones de chat: la activa tiene sus turnos en `turns`; las demás los guardan aquí. */
  sessions: { id: string; name: string; turns: Turn[] }[]
  session: string
  /** Modo diapositivas: qué frame de la página se enseña. */
  presenting: number | null
  /** Paleta de comandos (Ctrl+P), buscar capas (Ctrl+F) o iconos. */
  palette: null | 'commands' | 'find' | 'icons'
  /** Pluma: puntos puestos (en coordenadas del lienzo) y dónde está el puntero. */
  pen: { pts: PenPt[]; cursor: { x: number; y: number } | null } | null
  /** Trazado cuyos puntos se están editando. */
  editingPath: string | null
  /** Carpetas elegidas en el selector para el próximo encargo. */
  folders: { id: string; role: Papel }[]
}

// Cada copia tiene su propio borrador y chat en este navegador.
export const copyId = location.pathname.match(/^\/copia\/([a-f0-9]{32})$/)?.[1]
let copyDB: IDBDatabase | undefined
let copying = false

export async function editCopy() {
  if (!VIEWER || EMBEDDED || !state.viewerReady || copying) return
  copying = true
  const id = newCopyId()
  const name = `Copia de ${state.doc.name}`.slice(0, 200)
  try {
    await saveCopy(await openCopies(), id, name, JSON.stringify({ ...state.doc, name })).done
    location.assign(`/copia/${id}`)
  } catch {
    alert('No se pudo guardar la copia en este navegador. Comprueba el espacio disponible.')
  } finally {
    copying = false
  }
}

let state: State = {
  doc: emptyDoc(),
  selection: [],
  hover: null,
  tool: 'select',
  camera: { x: 80, y: 80, z: 0.5 },
  past: [],
  future: [],
  editingText: null,
  guides: [],
  marquee: null,
  rightTab: 'design',
  turns: [],
  aiBusy: false,
  aiMode: 'auto',
  aiRef: '',
  aiModel: localStorage.getItem('trazo.modelo') ?? '',
  aiSistema: localStorage.getItem('trazo.sistema') === 'cerrado' ? 'cerrado' : 'libre',
  speed: (localStorage.getItem('trazo.speed') as Speed) || (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : '1'),
  highlight: null,
  agentTargets: [],
  replaying: null,
  viewerReady: false,
  embed: { titulo: '', readOnly: !!VIEWER, dirty: false, status: 'idle', message: '' },
  palette: null,
  presenting: null,
  sessions: [],
  session: 's1',
  pen: null,
  editingPath: null,
  folders: [],
}

let restoring = false
/** Poner un documento que ya era coherente (deshacer, rehacer, repetir un turno): sin convertir diferencias en overrides. */
export function restore(patch: Partial<State> | ((s: State) => Partial<State>)) {
  restoring = true
  try {
    setState(patch)
  } finally {
    restoring = false
  }
}

const listeners = new Set<() => void>()
export const getState = () => state
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch
  // Cualquier cambio del documento rehace instancias y variables (lo editado en una instancia pasa a override)
  // y recoloca el auto layout. Al restaurar un estado guardado (deshacer, repetir) no se recoge nada.
  // Lo que viene de applyOp sobre este mismo documento ya está sincronizado y recolocado: no se repite.
  if (p.doc && p.doc !== state.doc && (restoring || syncedFrom.get(p.doc) !== state.doc)) p.doc = relayout(syncDesign(restoring ? null : state.doc, p.doc))
  // Al cambiar de página (a mano, deshaciendo o la IA), lo seleccionado de la otra deja de estarlo.
  if (p.doc && p.doc.page !== state.doc.page && !p.selection) p.selection = []
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}
export const subscribeState = (l: () => void) => subscribe(l)
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state))
}

// Las conversaciones con Claude se guardan en el navegador (sin los documentos de antes y después, que pesan).
const light = (t: Turn): Turn => ({ ...t, before: undefined, after: undefined, thinking: undefined, status: t.status === 'thinking' || t.status === 'streaming' ? 'stopped' : t.status })

// Cargar antes de montar el editor para no guardar un documento vacío durante la lectura.
export async function initDraft() {
  if (EMBEDDED || VIEWER) return true
  if (location.pathname.startsWith('/copia/') && !copyId) return false
  await migrateCopies()
  let raw, chat, info
  if (copyId) {
    const db = await openCopies()
    const saved = await readCopy(db, copyId)
    if (!saved?.doc) return false
    copyDB = db
    info = saved.info
    raw = saved.doc
    chat = saved.chat
  } else {
    raw = localStorage.getItem('trazo.doc')
    chat = localStorage.getItem('trazo.chat')
  }
  if (raw) {
    const d = JSON.parse(raw)
    if (d?.format !== 'trazo') throw new Error()
    state.doc = normalizeDoc(d)
  }
  try {
    const c = JSON.parse(chat ?? 'null')
    if (c?.sessions?.length) {
      const cur = c.sessions.find((x: { id: string }) => x.id === c.session) ?? c.sessions[0]
      state = { ...state, sessions: c.sessions, session: cur.id, turns: cur.turns ?? [] }
    }
  } catch {}
  confirmed = queued = { doc: state.doc, turns: state.turns, info }
  subscribe(scheduleSave)
  window.addEventListener('pagehide', saveDraft)
  document.addEventListener('visibilitychange', () => { if (document.hidden) void saveDraft() })
  return true
}

/** Sesiones con la activa al día. */
function withCurrent(s: State) {
  const list = s.sessions.length ? s.sessions : [{ id: s.session, name: 'Sesión 1', turns: [] }]
  return list.map((x) => (x.id === s.session ? { ...x, turns: s.turns } : x))
}
export function switchSession(id: string | null, name?: string) {
  if (state.aiBusy) return
  const list = withCurrent(state)
  const target = id ? list.find((x) => x.id === id) : { id: `s${Date.now().toString(36)}`, name: name ?? `Sesión ${list.length + 1}`, turns: [] }
  if (!target) return
  setState({ sessions: id ? list : [...list, target], session: target.id, turns: target.turns })
}

// Guardado automático en el navegador.
// Solo si el documento ha cambiado (pasar el ratón, la cámara o la selección no lo serializan).
let saveTimer = 0
// Mantener la última revisión confirmada incluso si fallan varias escrituras seguidas.
let confirmed: Pick<State, 'doc' | 'turns'> & { info?: CopyInfo }
let queued: typeof confirmed
let saveFailed = false
let pending = Promise.resolve(true)
function scheduleSave() {
  if (state.replaying || (state.doc === queued.doc && state.turns === queued.turns) || saveTimer) return
  saveTimer = window.setTimeout(saveDraft, 400)
}
export async function saveDraft(): Promise<boolean> {
  clearTimeout(saveTimer)
  saveTimer = 0
  if (state.replaying || (state.doc === queued.doc && state.turns === queued.turns)) return pending
  const { doc, turns, session } = state
  try {
    const raw = doc !== queued.doc ? JSON.stringify(doc) : undefined
    let chat
    if (turns !== queued.turns) {
      const sessions = withCurrent(state).map((x) => ({ ...x, turns: x.turns.slice(-40).map(light) }))
      chat = JSON.stringify({ sessions, session })
    }
    if (copyDB && copyId) {
      const saved = saveCopy(copyDB, copyId, doc.name, raw, chat, queued.info)
      const next = queued = { doc, turns, info: saved.info }
      pending = saved.done.then(() => {
        confirmed = next
        saveFailed = false
        return true
      }, () => {
        if (queued === next) {
          queued = confirmed
          pending = Promise.resolve(true)
        }
        return warnSave()
      })
      return pending
    }
    if (raw !== undefined) {
      localStorage.setItem('trazo.doc', raw)
      queued.doc = doc
    }
    if (chat !== undefined) {
      localStorage.setItem('trazo.chat', chat)
      queued.turns = turns
    }
    saveFailed = false
    return true
  } catch {
    return warnSave()
  }
}

function warnSave() {
  if (!saveFailed) alert('No se pudieron guardar los cambios. Usa Ctrl+S para descargar el documento. Comprueba el espacio disponible y si otra pestaña cambió la copia.')
  saveFailed = true
  return false
}

const HISTORY_MAX = 200

/** Cambio con historial. `before` permite agrupar un gesto entero (arrastre) en un solo paso. */
export function commit(doc: Doc, before: Doc = state.doc) {
  if (state.embed.readOnly) return
  if (doc === before && doc === state.doc) return
  setState({ doc, past: [...state.past.slice(-HISTORY_MAX), before], future: [] })
}
/** Cambio en vivo, sin historial (durante un gesto o durante la IA). */
export function live(doc: Doc) {
  if (state.embed.readOnly) return
  setState({ doc })
}

export function undo() {
  const s = state
  if (!s.past.length || s.aiBusy || s.embed.readOnly) return
  const prev = s.past[s.past.length - 1]
  restore({ doc: prev, past: s.past.slice(0, -1), future: [s.doc, ...s.future], selection: s.selection.filter((id) => prev.nodes[id]) })
}
export function redo() {
  const s = state
  if (!s.future.length || s.aiBusy || s.embed.readOnly) return
  const next = s.future[0]
  restore({ doc: next, future: s.future.slice(1), past: [...s.past, s.doc], selection: s.selection.filter((id) => next.nodes[id]) })
}

export function select(ids: string[]) {
  setState({ selection: ids })
}

export function updateTurn(id: string, fn: (t: Turn) => Turn) {
  setState((s) => ({ turns: s.turns.map((t) => (t.id === id ? fn(t) : t)) }))
}

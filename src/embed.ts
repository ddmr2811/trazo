// Modo incrustado (?incrustado=1): Trazo como editor dentro de otra app (el war room).
// Contrato en el README (Modo incrustado). Quien incrusta es el dueño del documento.
import { docSchema } from '../shared/ops.ts'
import { normalizeDoc, type Doc } from './doc.ts'
import { EMBEDDED, getState, setState, subscribeState, restore } from './store.ts'
import { zoomToFit } from './keys.ts'

export { EMBEDDED }

/** Origen del padre: se fija con el primer mensaje válido; hasta entonces no se manda el documento a nadie. */
let parentOrigin: string | null = null
let allowed: string[] = []
let saved: Doc | null = null
let pendingSave: Doc | null = null
let notifiedDirty = false
let turnsAtSave = 0
let turnsPending = 0

const post = (msg: object, origin = parentOrigin) => origin && window.parent.postMessage(msg, origin)

// Si al cargar las fuentes se recalcula el auto layout de lo guardado, eso no es un cambio sin guardar.
window.addEventListener('trazo:relayout', (e) => {
  const { from, to } = (e as CustomEvent<{ from: Doc; to: Doc }>).detail
  if (from === saved) saved = to
})

export function startEmbed() {
  window.addEventListener('message', onMessage)
  subscribeState(() => {
    const s = getState()
    const dirty = !!saved && s.doc !== saved && !s.replaying
    if (dirty !== s.embed.dirty) setState({ embed: { ...s.embed, dirty } })
    if (dirty && !notifiedDirty) {
      notifiedDirty = true
      post({ tipo: 'trazo:cambiado' })
    }
    if (!dirty) notifiedDirty = false
  })
  fetch('/api/config')
    .then((r) => r.json())
    .then((c: { embedOrigins: string[] }) => {
      allowed = c.embedOrigins
      // «listo» no lleva datos: se puede mandar a cualquiera.
      window.parent.postMessage({ tipo: 'trazo:listo', version: 1 }, '*')
    })
}

function onMessage(e: MessageEvent) {
  if (e.source !== window.parent || !allowed.includes(e.origin)) return
  const m = e.data as { tipo?: string; doc?: unknown; titulo?: string; soloLectura?: boolean; v?: number; error?: string }
  if (!m || typeof m.tipo !== 'string') return
  if (m.tipo === 'trazo:cargar') {
    let doc: Doc
    if (m.doc == null) doc = normalizeDoc({ format: 'trazo', version: 1, name: m.titulo ?? 'Sin título', nodes: {}, root: [] })
    else {
      const r = docSchema.safeParse(m.doc)
      if (!r.success) {
        e.source && (e.source as Window).postMessage({ tipo: 'trazo:error', error: `Documento no válido: ${r.error.issues[0]?.message}` }, e.origin)
        return
      }
      doc = normalizeDoc(m.doc as Doc) // el original, para no perder campos que esta versión no conoce
    }
    parentOrigin = e.origin
    saved = doc
    turnsAtSave = turnsPending = 0
    notifiedDirty = false
    restore({
      doc, past: [], future: [], selection: [], turns: [], editingText: null,
      embed: { titulo: m.titulo ?? doc.name, readOnly: !!m.soloLectura, dirty: false, status: 'idle', message: '' },
    })
    saved = getState().doc // ya con instancias, variables y auto layout calculados

    requestAnimationFrame(() => zoomToFit())
  } else if (e.origin !== parentOrigin) {
    return
  } else if (m.tipo === 'trazo:guardado') {
    if (pendingSave) {
      saved = pendingSave
      turnsAtSave = turnsPending
    }
    pendingSave = null
    const s = getState()
    setState({ embed: { ...s.embed, dirty: s.doc !== saved, status: 'saved', message: m.v != null ? `Guardado como versión ${m.v}` : 'Guardado' } })
  } else if (m.tipo === 'trazo:error') {
    pendingSave = null
    setState({ embed: { ...getState().embed, status: 'error', message: m.error ? `No se guardó: ${m.error}` : 'No se guardó' } })
  }
}

export function embedSave() {
  const s = getState()
  if (!parentOrigin || s.aiBusy || s.embed.readOnly || s.embed.status === 'saving') return
  pendingSave = s.doc
  // «que»: las peticiones a Claude desde el último guardado, o una nota genérica.
  const prompts = s.turns.slice(turnsAtSave).filter((t) => t.status === 'done').map((t) => (t.variantsOf ? `variantes A, B y C (${t.prompt})` : t.prompt))
  turnsPending = s.turns.length
  const que = prompts.length ? `Claude: ${prompts.join(' · ')}`.slice(0, 300) : 'Cambios a mano'
  setState({ embed: { ...s.embed, status: 'saving', message: 'Guardando' } })
  post({ tipo: 'trazo:guardar', doc: s.doc, que })
}

export function embedClose() {
  if (!parentOrigin) return
  post({ tipo: 'trazo:cerrar', haycambios: getState().embed.dirty })
}

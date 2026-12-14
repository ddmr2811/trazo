// Acciones del editor con nombre: las usan los atajos y la paleta de comandos (Ctrl+P).
import { EMBEDDED, commit, getState, redo, select, setState, undo } from './store.ts'
import { addAutoLayout, align, distribute, flip, ungroup, wrap, type AlignMode } from './edit.ts'
import { absBounds, absPos, defaults, insertNode, newId, updateNode } from './doc.ts'
import { importSvg } from './vector.ts'
import { detach, makeInstance, switchVariant, variantOptions } from './components.ts'
import { exportHtml, exportPng, openDoc, saveDoc } from './io.ts'
import { embedSave } from './embed.ts'
import { deleteSelection, duplicateSelection, goFrame, viewCenter, zoomBy, zoomToFit } from './keys.ts'
import { exportPdf, present, shareLink } from './share.ts'
import { exportReactZip, importFile } from './importers.ts'

const editable = () => !getState().aiBusy && !getState().embed.readOnly
const sel = () => getState().selection

export function groupSelection(kind: 'group' | 'frame') {
  if (!editable() || !sel().length) return
  const r = wrap(getState().doc, sel(), kind)
  if (r) { commit(r.doc); select([r.id]) }
}
export function ungroupSelection() {
  if (!editable()) return
  let d = getState().doc
  const ids: string[] = []
  for (const id of sel()) { const r = ungroup(d, id); d = r.doc; ids.push(...r.ids) }
  commit(d)
  select(ids.filter((i) => d.nodes[i]))
}
export function alignSelection(mode: AlignMode) { if (editable() && sel().length) commit(align(getState().doc, sel(), mode)) }
export function distributeSelection(axis: 'x' | 'y') { if (editable()) commit(distribute(getState().doc, sel(), axis)) }
export function flipSelection(axis: 'x' | 'y') { if (editable() && sel().length) commit(flip(getState().doc, sel(), axis)) }
export function autoLayoutSelection() {
  if (!editable() || !sel().length) return
  const r = addAutoLayout(getState().doc, sel())
  if (r) { commit(r.doc); select([r.id]) }
}

export interface Command { label: string; keys?: string; run: () => void }

export function commands(): Command[] {
  const tool = (t: Parameters<typeof setState>[0]) => () => setState(t)
  return [
    { label: 'Mover', keys: 'V', run: tool({ tool: 'select' }) },
    { label: 'Frame · Crear marco', keys: 'F', run: tool({ tool: 'frame' }) },
    { label: 'Rectángulo', keys: 'R', run: tool({ tool: 'rect' }) },
    { label: 'Elipse', keys: 'O', run: tool({ tool: 'ellipse' }) },
    { label: 'Texto', keys: 'T', run: tool({ tool: 'text' }) },
    { label: 'Escala proporcional', keys: 'K', run: tool({ tool: 'scale' }) },
    { label: 'Mano', keys: 'H', run: tool({ tool: 'hand' }) },
    { label: 'Deshacer', keys: 'Ctrl+Z', run: undo },
    { label: 'Rehacer', keys: 'Ctrl+Mayús+Z', run: redo },
    { label: 'Duplicar', keys: 'Ctrl+D', run: duplicateSelection },
    { label: 'Borrar', keys: 'Supr', run: deleteSelection },
    { label: 'Agrupar', keys: 'Ctrl+G', run: () => groupSelection('group') },
    { label: 'Envolver en frame', keys: 'Ctrl+Alt+G', run: () => groupSelection('frame') },
    { label: 'Desagrupar', keys: 'Ctrl+Mayús+G', run: ungroupSelection },
    { label: 'Añadir auto layout', keys: 'Mayús+A', run: autoLayoutSelection },
    { label: 'Voltear en horizontal', keys: 'Mayús+H', run: () => flipSelection('x') },
    { label: 'Voltear en vertical', keys: 'Mayús+V', run: () => flipSelection('y') },
    { label: 'Alinear a la izquierda', keys: 'Alt+A', run: () => alignSelection('left') },
    { label: 'Alinear al centro (horizontal)', keys: 'Alt+H', run: () => alignSelection('hcenter') },
    { label: 'Alinear a la derecha', keys: 'Alt+D', run: () => alignSelection('right') },
    { label: 'Alinear arriba', keys: 'Alt+W', run: () => alignSelection('top') },
    { label: 'Alinear al centro (vertical)', keys: 'Alt+V', run: () => alignSelection('vcenter') },
    { label: 'Alinear abajo', keys: 'Alt+S', run: () => alignSelection('bottom') },
    { label: 'Distribuir en horizontal', keys: 'Alt+Mayús+H', run: () => distributeSelection('x') },
    { label: 'Distribuir en vertical', keys: 'Alt+Mayús+V', run: () => distributeSelection('y') },
    { label: 'Pluma', keys: 'P', run: tool({ tool: 'pen' }) },
    { label: 'Insertar icono', keys: 'Mayús+I', run: () => setState({ palette: 'icons' }) },
    { label: 'Importar SVG…', run: importSvgFile },
    { label: 'Editar puntos del trazado', keys: 'Intro', run: () => { const n = getState().doc.nodes[sel()[0]]; if (n?.type === 'path') setState({ editingPath: n.id }) } },
    { label: 'Crear componente', keys: 'Ctrl+Alt+K', run: createComponent },
    { label: 'Separar instancia', keys: 'Ctrl+Alt+B', run: detachSelection },
    { label: 'Combinar como variantes', run: combineAsVariants },
    { label: 'Buscar capas', keys: 'Ctrl+F', run: () => setState({ palette: 'find' }) },
    ...(!EMBEDDED && editable() && getState().presenting === null ? [
      { label: 'Alternar Solo lienzo', keys: 'Ctrl+\\', run: () => window.dispatchEvent(new Event('trazo:solo')) },
    ] : []),
    { label: 'Ajustar todo', keys: 'Mayús+1', run: () => zoomToFit() },
    { label: 'Ajustar selección', keys: 'Mayús+2', run: () => zoomToFit(sel()) },
    { label: 'Acercar', keys: 'Ctrl++', run: () => zoomBy(1.25) },
    { label: 'Alejar', keys: 'Ctrl+−', run: () => zoomBy(0.8) },
    { label: 'Exportar frame a PNG', keys: 'Ctrl+Mayús+E', run: exportPng },
    { label: 'Exportar frame a HTML/CSS', run: exportHtml },
    { label: 'Exportar página a PDF', run: exportPdf },
    { label: 'Presentar (diapositivas)', keys: 'Ctrl+Alt+Intro', run: () => present(0) },
    { label: 'Compartir: crear enlace de solo lectura', run: async () => { const u = await shareLink(); navigator.clipboard?.writeText(u); prompt('Enlace de solo lectura (copiado):', u) } },
    { label: 'Exportar frame a React + Tailwind', run: exportReactZip },
    { label: 'Importar archivo (SVG, tokens.css, componente)…', run: importFile },
    ...(EMBEDDED ? [{ label: 'Guardar', keys: 'Ctrl+S', run: embedSave }] : [
      { label: 'Guardar', keys: 'Ctrl+S', run: saveDoc },
      { label: 'Abrir', keys: 'Ctrl+O', run: openDoc },
    ]),
    { label: 'Frame siguiente', keys: 'N', run: () => goFrame(1) },
    { label: 'Frame anterior', keys: 'Mayús+N', run: () => goFrame(-1) },
    { label: 'Pedir a Claude', keys: '/', run: () => window.dispatchEvent(new Event('trazo:prompt')) },
  ]
}

// ───────────────────────── Sistema de diseño ─────────────────────────

/** Ctrl+Alt+K: la selección pasa a ser un componente principal (si no es un frame, se envuelve en uno). */
export function createComponent() {
  if (!editable() || !sel().length) return
  const s = getState()
  let d = s.doc
  let id = sel().length === 1 && d.nodes[sel()[0]].type === 'frame' && !d.nodes[sel()[0]].instanceOf ? sel()[0] : null
  if (!id) {
    const r = wrap(d, sel(), 'frame')
    if (!r) return
    d = r.doc
    id = r.id
  }
  commit(updateNode(d, id, { main: true, group: undefined, name: d.nodes[id].name.replace(/^(Frame|Grupo)$/, 'Componente') }))
  select([id])
}

/** Una instancia del principal, a su derecha (o en el centro de la vista si se pide desde la lista). */
export function insertInstance(mainId: string, at?: { x: number; y: number }) {
  if (!editable()) return
  const d = getState().doc
  const M = d.nodes[mainId]
  if (!M) return
  const b = absBounds(d, mainId)
  const id = newId(d, M.name)
  const inst = makeInstance(d, mainId, id, null, Math.round(at?.x ?? b.x + b.w + 48), Math.round(at?.y ?? b.y))
  commit(insertNode(d, inst))
  select([id])
}

/** Ctrl+Alt+B: separar instancia. */
export function detachSelection() {
  if (!editable()) return
  let d = getState().doc
  for (const id of sel()) if (d.nodes[id]?.instanceOf) d = detach(d, id)
  commit(d)
}

export function resetOverrides(id: string) {
  if (editable()) commit(updateNode(getState().doc, id, { overrides: {} }))
}

/** Varios principales seleccionados se juntan en un conjunto de variantes (un frame con sus variantes en fila). */
export function combineAsVariants() {
  if (!editable()) return
  const d0 = getState().doc
  const mains = sel().filter((i) => d0.nodes[i]?.main)
  if (mains.length < 2) return
  const r = wrap(d0, mains, 'frame')
  if (!r) return
  let d = updateNode(r.doc, r.id, { set: true, name: `${d0.nodes[mains[0]].name} · variantes`, layout: { dir: 'row', gap: 24, pad: [24, 24, 24, 24], align: 'start', justify: 'start' }, sizeW: 'hug', sizeH: 'hug', stroke: '#9747ff', strokeWidth: 1, radius: 8 })
  mains.forEach((m, i) => (d = updateNode(d, m, { variantProps: d.nodes[m].variantProps ?? { Variante: d.nodes[m].name || `V${i + 1}` } })))
  commit(d)
  select([r.id])
}

export function setVariant(instId: string, prop: string, value: string) {
  if (!editable()) return
  const d = getState().doc
  const I = d.nodes[instId]
  const opts = I?.instanceOf ? variantOptions(d, I.instanceOf) : null
  if (!opts) return
  const want = { ...(d.nodes[I.instanceOf!].variantProps ?? {}), [prop]: value }
  const target = opts.set.children.find((c) => Object.entries(want).every(([k, v]) => d.nodes[c]?.variantProps?.[k] === v))
    ?? opts.set.children.find((c) => d.nodes[c]?.variantProps?.[prop] === value)
  if (target) commit(switchVariant(d, instId, target))
}

// ───────────────────────── Vectores ─────────────────────────

/** Icono de Lucide como trazado de 32 px: dentro del frame seleccionado o en el centro de la vista. */
export function insertIcon(name: string, path: string) {
  if (!editable()) return
  const d = getState().doc
  const sel0 = d.nodes[sel()[0]]
  const parent = sel0?.type === 'frame' ? sel0.id : null
  const c = viewCenter()
  const pa = parent ? absPos(d, parent) : { x: 0, y: 0 }
  const id = newId(d, name)
  const node = { ...defaults('path', id), name, path, vb: [24, 24] as [number, number], w: 32, h: 32, parent, x: Math.round(parent ? 16 : c.x - 16 - pa.x), y: Math.round(parent ? 16 : c.y - 16 - pa.y) }
  commit(insertNode(d, node))
  select([id])
}

/** SVG (pegado o de un archivo) como capas editables, en el centro de la vista. */
export function importSvgText(text: string) {
  if (!editable()) return false
  const c = viewCenter()
  const r = importSvg(getState().doc, text, { x: c.x - 100, y: c.y - 100 })
  if (!r) return false
  commit(r.doc)
  select([r.id])
  return true
}

function importSvgFile() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.svg,image/svg+xml'
  input.onchange = async () => {
    const f = input.files?.[0]
    if (f && !importSvgText(await f.text())) alert('Ese archivo no es un SVG que se pueda leer.')
  }
  input.click()
}

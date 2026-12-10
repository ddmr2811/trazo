import { memo, useState } from 'react'
import { Eye, EyeOff, Frame, Square, Circle, Type, Image, Group, Rows3, Columns3, Component, Diamond, LayoutGrid, PenTool, Plus, Trash2 } from 'lucide-react'
import { Assets } from './Assets.tsx'
import { commit, getState, select, setState, useStore } from '../store.ts'
import { deletePage, gotoPage, isAncestor, newId, pagesOf, reparent, updateNode, type NodeType } from '../doc.ts'
import { zoomToFit } from '../keys.ts'

export const TYPE_ICON: Record<NodeType, typeof Frame> = { frame: Frame, rect: Square, ellipse: Circle, text: Type, image: Image, path: PenTool }

type Drop = { id: string; where: 'before' | 'after' | 'inside' } | null

export function Layers() {
  const root = useStore((s) => s.doc.root)
  const [drop, setDrop] = useState<Drop>(null)
  const [tab, setTab] = useState<'layers' | 'assets'>('layers')
  return (
    <aside className="panel left">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'layers'} className={tab === 'layers' ? 'on' : ''} onClick={() => setTab('layers')}>Capas</button>
        <button role="tab" aria-selected={tab === 'assets'} className={tab === 'assets' ? 'on' : ''} onClick={() => setTab('assets')}>Recursos</button>
      </div>
      {tab === 'layers' && <Pages />}
      {tab === 'assets' ? <Assets /> : (
        <div className="layers" onDragLeave={(e) => e.currentTarget === e.target && setDrop(null)}>
          {[...root].reverse().map((id) => <Row key={id} id={id} depth={0} drop={drop} setDrop={setDrop} />)}
          {root.length === 0 && <div className="empty">Sin capas</div>}
        </div>
      )}
    </aside>
  )
}

/** Páginas del documento: clic para cambiar, doble clic para renombrar, + para añadir. */
function Pages() {
  const doc = useStore((s) => s.doc)
  const ro = useStore((s) => s.embed.readOnly || s.aiBusy)
  const [editing, setEditing] = useState<string | null>(null)
  const pages = pagesOf(doc)
  const cur = doc.page ?? pages[0].id
  const go = (id: string) => { setState({ doc: gotoPage(getState().doc, id), selection: [] }); requestAnimationFrame(() => zoomToFit()) }
  return (
    <div className="pages">
      <div className="pages-head"><span>Páginas</span>
        <button className="icon-btn" title="Nueva página" aria-label="Nueva página" disabled={ro} onClick={() => {
          const d = getState().doc
          const id = newId(d, 'pagina')
          commit(gotoPage(d, id, `Página ${pagesOf(d).length + 1}`))
          setState({ selection: [], editingPath: null, editingText: null })
        }}><Plus size={14} /></button>
      </div>
      {pages.map((p) => (
        <div key={p.id} className={`page-row${p.id === cur ? ' on' : ''}`} onClick={() => p.id !== cur && go(p.id)} onDoubleClick={() => !ro && setEditing(p.id)}>
          {editing === p.id ? (
            <input autoFocus defaultValue={p.name} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(null) }}
              onBlur={(e) => { setEditing(null); const v = e.target.value.trim(); if (v && v !== p.name) commit({ ...getState().doc, pages: pagesOf(getState().doc).map((x) => (x.id === p.id ? { ...x, name: v } : x)) }) }} />
          ) : <span>{p.name}</span>}
          {pages.length > 1 && !ro && <button className="icon-btn" title="Borrar página" aria-label="Borrar página" onClick={(e) => { e.stopPropagation(); if (confirm(`¿Borrar la página «${p.name}» y todo lo que tiene?`)) commit(deletePage(getState().doc, p.id)) }}><Trash2 size={13} /></button>}
        </div>
      ))}
    </div>
  )
}

const Row = memo(function Row({ id, depth, drop, setDrop }: { id: string; depth: number; drop: Drop; setDrop: (d: Drop) => void }) {
  const n = useStore((s) => s.doc.nodes[id])
  const selected = useStore((s) => s.selection.includes(id))
  const hovered = useStore((s) => s.hover === id || s.highlight === id)
  const agent = useStore((s) => s.agentTargets.includes(id))
  const [renaming, setRenaming] = useState(false)
  if (!n) return null
  // Grupo y auto layout (fila o columna) se distinguen de un frame normal.
  const Icon = n.main ? Component : n.instanceOf ? Diamond : n.set ? LayoutGrid : n.group ? Group : n.layout ? (n.layout.dir === 'row' ? Columns3 : Rows3) : TYPE_ICON[n.type]

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const dragged = e.dataTransfer.getData('text/trazo-layer')
    setDrop(null)
    const s = getState()
    if (!dragged || dragged === id || isAncestor(s.doc, dragged, id) || !drop) return
    let parent: string | null
    let index: number
    if (drop.where === 'inside') {
      parent = id
      index = s.doc.nodes[id].children.length
    } else {
      parent = n.parent
      const list = (parent ? s.doc.nodes[parent].children : s.doc.root).filter((c) => c !== dragged)
      // La lista se pinta al revés: "antes" en pantalla = encima = índice mayor.
      const i = list.indexOf(id)
      index = drop.where === 'before' ? i + 1 : i
    }
    commit(reparent(s.doc, dragged, parent, index))
  }

  const mark = drop?.id === id ? ` drop-${drop.where}` : ''
  return (
    <>
      <div
        className={`layer${selected ? ' on' : ''}${hovered ? ' hover' : ''}${agent ? ' agent' : ''}${n.hidden ? ' hidden' : ''}${mark}`}
        style={{ paddingLeft: 10 + depth * 14 }}
        draggable={!renaming}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/trazo-layer', id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragOver={(e) => {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          const f = (e.clientY - r.top) / r.height
          const where = n.type === 'frame' && f > 0.3 && f < 0.7 ? 'inside' : f < 0.5 ? 'before' : 'after'
          if (drop?.id !== id || drop.where !== where) setDrop({ id, where })
        }}
        onDrop={onDrop}
        onClick={(e) => {
          const s = getState()
          select(e.shiftKey ? (s.selection.includes(id) ? s.selection.filter((i) => i !== id) : [...s.selection, id]) : [id])
        }}
        onDoubleClick={() => setRenaming(true)}
        onMouseEnter={() => setState({ hover: id })}
        onMouseLeave={() => getState().hover === id && setState({ hover: null })}
      >
        <Icon size={15} strokeWidth={1.75} className="layer-icon" />
        {renaming ? (
          <input
            className="rename"
            autoFocus
            defaultValue={n.name}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => {
              setRenaming(false)
              const v = e.currentTarget.value.trim()
              if (v && v !== n.name) commit(updateNode(getState().doc, id, { name: v }))
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                e.currentTarget.value = n.name
                e.currentTarget.blur()
              }
            }}
          />
        ) : (
          <span className="layer-name">{n.name}</span>
        )}
        <button
          className="icon-btn eye"
          title={n.hidden ? 'Mostrar' : 'Ocultar'}
          onClick={(e) => {
            e.stopPropagation()
            commit(updateNode(getState().doc, id, { hidden: !n.hidden }))
          }}
        >
          {n.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
      {[...n.children].reverse().map((c) => <Row key={c} id={c} depth={depth + 1} drop={drop} setDrop={setDrop} />)}
    </>
  )
})

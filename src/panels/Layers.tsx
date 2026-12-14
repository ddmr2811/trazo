import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Eye, EyeOff, Frame, Square, Circle, Type, Image, Group, Rows3, Columns3, Component, Diamond, LayoutGrid, PenTool, Plus, Trash2, ChevronRight, Search } from 'lucide-react'
import { Assets } from './Assets.tsx'
import { openSelectionMenu } from './SelectionMenu.tsx'
import { commit, getState, select, setState, useStore } from '../store.ts'
import { deletePage, extract, gotoPage, isAncestor, newId, pagesOf, reparent, updateNode, type Doc, type NodeType } from '../doc.ts'
import { zoomToFit } from '../keys.ts'

const TYPE_ICON: Record<NodeType, typeof Frame> = { frame: Frame, rect: Square, ellipse: Circle, text: Type, image: Image, path: PenTool }
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const MAX_MATCHES = 300

type Where = 'before' | 'after' | 'inside'
type Drop = { id: string; where: Where } | null
type Item = { id: string; depth: number; kids: boolean; open: boolean; pos: number; size: number; context: boolean }

/** Filas visibles del árbol. Sin búsqueda, cada nivel superior empieza desplegado y lo de dentro plegado
 * (`flipped` guarda lo que el usuario ha cambiado). Con búsqueda, salen las coincidencias con su camino. */
function flatten(doc: Doc, flipped: Set<string>, q: string) {
  const t = plain(q.trim())
  let keep: Set<string> | null = null
  const hits = new Set<string>()
  if (t) {
    keep = new Set()
    for (const n of extract(doc, doc.root)) {
      if (hits.size >= MAX_MATCHES) break
      if (!plain(n.name).includes(t) && !(n.type === 'text' && plain(n.text ?? '').includes(t))) continue
      hits.add(n.id)
      for (let id: string | null = n.id; id && !keep.has(id); id = doc.nodes[id]?.parent ?? null) keep.add(id)
    }
  }
  const out: Item[] = []
  const walk = (ids: string[], depth: number) => {
    const list = [...ids].reverse().filter((id) => doc.nodes[id] && (!keep || keep.has(id)))
    list.forEach((id, k) => {
      const n = doc.nodes[id]
      const kids = keep ? n.children.some((c) => keep.has(c)) : n.children.length > 0
      const open = kids && (keep ? true : (depth === 0) !== flipped.has(id))
      out.push({ id, depth, kids, open, pos: k + 1, size: list.length, context: !!keep && !hits.has(id) })
      if (open) walk(n.children, depth + 1)
    })
  }
  walk(doc.root, 0)
  return { rows: out, hits: hits.size }
}

export function Layers({ visible }: { visible: boolean }) {
  const [tab, setTab] = useState<'layers' | 'assets'>('layers')
  return (
    <aside className="panel left">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'layers'} className={tab === 'layers' ? 'on' : ''} onClick={() => setTab('layers')}>Capas</button>
        <button role="tab" aria-selected={tab === 'assets'} className={tab === 'assets' ? 'on' : ''} onClick={() => setTab('assets')}>Recursos</button>
      </div>
      {tab === 'layers' && <Pages />}
      {tab === 'assets' ? <Assets /> : <Tree visible={visible} />}
    </aside>
  )
}

function Tree({ visible }: { visible: boolean }) {
  const doc = useStore((s) => s.doc)
  const selection = useStore((s) => s.selection)
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set())
  const [q, setQ] = useState('')
  const [drop, setDrop] = useState<Drop>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const wantFocus = useRef(false)
  const { rows, hits } = useMemo(() => flatten(doc, flipped, q), [doc, flipped, q])
  // Los padres preceden a sus hijos. Calculamos el tinte una vez, sin consultar cada fila al mover la cámara.
  const selected = useMemo(() => new Set(selection), [selection])
  const tinted = useMemo(() => {
    const ids = new Set(selected)
    for (const { id } of rows) {
      const parent = doc.nodes[id].parent
      if (parent && ids.has(parent)) ids.add(id)
    }
    return ids
  }, [doc, rows, selected])
  const selKey = selection.join('\n')

  // Lo seleccionado en el lienzo se despliega en el árbol (sus padres se abren) y se trae a la vista.
  useEffect(() => {
    setFlipped((prev) => {
      const d = getState().doc
      let next = prev
      for (const id of selection) {
        for (let p = d.nodes[id]?.parent ?? null; p; p = d.nodes[p]?.parent ?? null) {
          const top = !d.nodes[p].parent
          if (top === next.has(p)) {
            if (next === prev) next = new Set(prev)
            top ? next.delete(p) : next.add(p)
          }
        }
      }
      return next
    })
  }, [selKey])
  const scrolled = useRef('')
  useEffect(() => {
    if (!visible) { scrolled.current = ''; return }
    if (scrolled.current === selKey) return
    const el = selection[0] ? rowEl(list.current, selection[0]) : null
    if (!el && selection.length) return
    scrolled.current = selKey
    el?.scrollIntoView({ block: 'nearest' })
  }, [visible, selKey, rows])
  useEffect(() => {
    if (!wantFocus.current || !focusId) return
    wantFocus.current = false
    rowEl(list.current, focusId)?.focus()
  }, [focusId, rows])

  const toggle = useCallback((id: string) => {
    setFlipped((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }, [])
  const focusRow = (id: string) => {
    if (focusId === id) return rowEl(list.current, id)?.focus()
    wantFocus.current = true
    setFocusId(id)
  }
  const tabbable = rows.some((r) => r.id === focusId) ? focusId : rows.find((r) => selection.includes(r.id))?.id ?? rows[0]?.id

  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement
    const id = t.getAttribute('data-layer')
    if (!id) {
      if (e.key.startsWith('Arrow')) e.stopPropagation()
      return
    }
    const i = rows.findIndex((r) => r.id === id)
    const r = rows[i]
    if (!r) return
    const go = (k: number) => {
      const to = rows[Math.max(0, Math.min(rows.length - 1, k))]
      if (!to) return
      select([to.id])
      focusRow(to.id)
    }
    const parent = doc.nodes[id]?.parent
    if (e.key === 'ArrowDown') go(i + 1)
    else if (e.key === 'ArrowUp') go(i - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(rows.length - 1)
    else if (e.key === 'ArrowRight') {
      if (r.open) go(i + 1)
      else if (r.kids && !q) toggle(id)
    } else if (e.key === 'ArrowLeft') {
      if (r.open && !q) toggle(id)
      else if (parent) { select([parent]); focusRow(parent) }
    } else if ((e.key === 'Enter' || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey) select([id])
    else if (e.key === 'F2' && !getState().embed.readOnly) setRenaming(id)
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      if (!getState().selection.includes(id)) select([id])
      const b = t.getBoundingClientRect()
      openSelectionMenu(b.left + 24, b.bottom)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <>
      <div className="layer-search">
        <Search size={14} aria-hidden />
        <input type="search" value={q} placeholder="Buscar capas" aria-label="Buscar capas" aria-controls="layer-tree" spellCheck={false}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !q) return
            e.stopPropagation()
            if (e.key === 'Escape') { e.preventDefault(); setQ('') }
            if (e.key === 'ArrowDown' && rows[0]) { e.preventDefault(); focusRow(rows[0].id) }
          }} />
        <span className="sr-only" aria-live="polite">{q.trim() ? (hits ? `${hits} ${hits === 1 ? 'capa' : 'capas'}` : 'Nada coincide') : ''}</span>
      </div>
      <div ref={list} id="layer-tree" className="layers" role="tree" aria-label="Capas" aria-multiselectable="true"
        onKeyDown={onKeyDown} onDragLeave={(e) => e.currentTarget === e.target && setDrop(null)}>
        {rows.map((r) => (
          <Row key={r.id} item={r} selected={selected.has(r.id)} inside={tinted.has(r.id)} mark={drop?.id === r.id ? drop.where : null} setDrop={setDrop} toggle={toggle}
            tabbable={r.id === tabbable} renaming={renaming === r.id} setRenaming={setRenaming} onFocus={setFocusId} />
        ))}
        {!rows.length && <div className="empty">{q.trim() ? 'Nada coincide' : 'Sin capas'}</div>}
      </div>
    </>
  )
}

const rowEl = (list: HTMLElement | null, id: string) => list?.querySelector<HTMLElement>(`[data-layer="${CSS.escape(id)}"]`) ?? null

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
        <button className="icon-btn" data-tip="Nueva página" aria-label="Nueva página" disabled={ro} onClick={() => {
          const d = getState().doc
          const id = newId(d, 'pagina')
          commit(gotoPage(d, id, `Página ${pagesOf(d).length + 1}`))
          setState({ selection: [], editingPath: null, editingText: null })
        }}><Plus size={14} /></button>
      </div>
      {pages.map((p) => (
        <div key={p.id} className={`page-row${p.id === cur ? ' on' : ''}`} onClick={() => p.id !== cur && go(p.id)} onDoubleClick={() => !ro && setEditing(p.id)}>
          {editing === p.id ? (
            <input autoFocus maxLength={80} defaultValue={p.name} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(null) }}
              onBlur={(e) => { setEditing(null); const v = e.target.value.trim(); if (v && v !== p.name) commit({ ...getState().doc, pages: pagesOf(getState().doc).map((x) => (x.id === p.id ? { ...x, name: v } : x)) }) }} />
          ) : <span>{p.name}</span>}
          {pages.length > 1 && !ro && <button className="icon-btn" data-tip="Borrar página" aria-label="Borrar página" onClick={(e) => { e.stopPropagation(); if (confirm(`¿Borrar la página «${p.name}» y todo lo que tiene?`)) commit(deletePage(getState().doc, p.id)) }}><Trash2 size={13} /></button>}
        </div>
      ))}
    </div>
  )
}

type RowProps = {
  item: Item
  selected: boolean
  inside: boolean
  mark: Where | null
  setDrop: (d: Drop) => void
  toggle: (id: string) => void
  tabbable: boolean
  renaming: boolean
  setRenaming: (id: string | null) => void
  onFocus: (id: string) => void
}

const Row = memo(function Row({ item, selected, inside, mark, setDrop, toggle, tabbable, renaming, setRenaming, onFocus }: RowProps) {
  const { id, depth } = item
  const n = useStore((s) => s.doc.nodes[id])
  const hovered = useStore((s) => s.hover === id || s.highlight === id)
  const agent = useStore((s) => s.agentTargets.includes(id))
  const readOnly = useStore((s) => s.embed.readOnly)
  if (!n) return null
  // Grupo y auto layout (fila o columna) se distinguen de un frame normal.
  const Icon = n.main ? Component : n.instanceOf ? Diamond : n.set ? LayoutGrid : n.group ? Group : n.layout ? (n.layout.dir === 'row' ? Columns3 : Rows3) : TYPE_ICON[n.type]

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const dragged = e.dataTransfer.getData('text/trazo-layer')
    setDrop(null)
    const s = getState()
    if (!dragged || dragged === id || isAncestor(s.doc, dragged, id) || !mark) return
    let parent: string | null
    let index: number
    if (mark === 'inside') {
      parent = id
      index = s.doc.nodes[id].children.length
    } else {
      parent = n.parent
      const list = (parent ? s.doc.nodes[parent].children : s.doc.root).filter((c) => c !== dragged)
      // La lista se pinta al revés: "antes" en pantalla = encima = índice mayor.
      const i = list.indexOf(id)
      index = mark === 'before' ? i + 1 : i
    }
    commit(reparent(s.doc, dragged, parent, index))
  }

  return (
    <div
      role="treeitem"
      data-layer={id}
      tabIndex={tabbable ? 0 : -1}
      aria-level={depth + 1}
      aria-posinset={item.pos}
      aria-setsize={item.size}
      aria-selected={selected}
      aria-expanded={item.kids ? item.open : undefined}
      aria-label={n.name}
      className={`layer${depth === 0 ? ' top' : ''}${selected ? ' on' : inside ? ' in-sel' : ''}${hovered ? ' hover' : ''}${agent ? ' agent' : ''}${n.hidden ? ' hidden' : ''}${item.context ? ' context' : ''}${mark ? ` drop-${mark}` : ''}`}
      style={{ paddingLeft: 4 + depth * 14 }}
      draggable={!renaming && !readOnly}
      onFocus={(e) => e.target === e.currentTarget && onFocus(id)}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/trazo-layer', id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        e.preventDefault()
        const r = e.currentTarget.getBoundingClientRect()
        const f = (e.clientY - r.top) / r.height
        const where = n.type === 'frame' && f > 0.3 && f < 0.7 ? 'inside' : f < 0.5 ? 'before' : 'after'
        if (mark !== where) setDrop({ id, where })
      }}
      onDrop={onDrop}
      onClick={(e) => {
        const s = getState()
        select(e.shiftKey ? (s.selection.includes(id) ? s.selection.filter((i) => i !== id) : [...s.selection, id]) : [id])
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        if (!getState().selection.includes(id)) select([id])
        openSelectionMenu(e.clientX, e.clientY)
      }}
      onDoubleClick={() => !readOnly && setRenaming(id)}
      onMouseEnter={() => setState({ hover: id })}
      onMouseLeave={() => getState().hover === id && setState({ hover: null })}
    >
      <span className={`twist${item.open ? ' open' : ''}`} aria-hidden onClick={(e) => { if (item.kids) { e.stopPropagation(); toggle(id) } }} onDoubleClick={(e) => e.stopPropagation()}>
        {item.kids && <ChevronRight size={12} strokeWidth={2} />}
      </span>
      <Icon size={14} strokeWidth={1.75} className="layer-icon" aria-hidden />
      {renaming ? (
        <input
          className="rename"
          autoFocus
          aria-label="Nombre de la capa"
          maxLength={80}
          defaultValue={n.name}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            setRenaming(null)
            const v = e.currentTarget.value.trim()
            if (v && v !== n.name) commit(updateNode(getState().doc, id, { name: v }))
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' || e.key === 'Escape') {
              if (e.key === 'Escape') e.currentTarget.value = n.name
              e.currentTarget.blur()
              ;(e.currentTarget.closest('[role=treeitem]') as HTMLElement | null)?.focus()
            }
          }}
        />
      ) : (
        <span className="layer-name">{n.name}</span>
      )}
      {!readOnly && (
        <button
          className="icon-btn eye"
          tabIndex={-1}
          data-tip={n.hidden ? 'Mostrar' : 'Ocultar'}
          data-kbd="Ctrl+Mayús+H"
          aria-label={n.hidden ? `Mostrar ${n.name}` : `Ocultar ${n.name}`}
          onClick={(e) => {
            e.stopPropagation()
            commit(updateNode(getState().doc, id, { hidden: !n.hidden }))
          }}
        >
          {n.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      )}
    </div>
  )
})

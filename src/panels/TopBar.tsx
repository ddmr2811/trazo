import { useEffect, useRef, useState } from 'react'
import { Ellipsis, PanelLeft, PanelRight, MessageSquarePlus, Play, MousePointer2, Frame, Square, Circle, Type, ImagePlus, Hand, PenTool, Shapes, Undo2, Redo2, FolderOpen, Save, Download, X, FileInput, Share2, Presentation, Copy, Cpu, Eraser, Files, Trash2 } from 'lucide-react'
import { EMBEDDED, VIEWER, commit, copyId, editCopy, getState, saveDraft, redo, setState, undo, useStore, type Tool } from '../store.ts'
import { deleteCopy, listCopies, type CopyInfo } from '../copies.ts'
import { exportPdf, present, shareLink } from '../share.ts'
import { embedClose, embedSave } from '../embed.ts'
import { exportHtml, exportPng, openDoc, previewWeb, saveDoc } from '../io.ts'
import { addImage } from '../keys.ts'
import { exportReactZip, importFile, importWebUrl } from '../importers.ts'
import { runAI } from '../agent/runner.ts'
import { modeloVigente, type ProvPublico } from '../modelos.ts'

const TOOLS: { id: Tool; icon: typeof Frame; label: string; key: string }[] = [
  { id: 'select', icon: MousePointer2, label: 'Mover', key: 'V' },
  { id: 'frame', icon: Frame, label: 'Frame', key: 'F' },
  { id: 'rect', icon: Square, label: 'Rectángulo', key: 'R' },
  { id: 'ellipse', icon: Circle, label: 'Elipse', key: 'O' },
  { id: 'text', icon: Type, label: 'Texto', key: 'T' },
  { id: 'pen', icon: PenTool, label: 'Pluma', key: 'P' },
  { id: 'hand', icon: Hand, label: 'Mano', key: 'H' },
]

type BarProps = {
  left: boolean
  right: boolean
  toggle: (side: 'left' | 'right') => void
  prompt: boolean
  togglePrompt: () => void
}

export function TopBar({ left, right, toggle, prompt, togglePrompt }: BarProps) {
  const [more, setMore] = useState(false)
  useEffect(() => {
    if (!more) return
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.file-actions, .more')) setMore(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMore(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', escape)
    }
  }, [more])
  const tool = useStore((s) => s.tool)
  const name = useStore((s) => s.doc.name)
  const canUndo = useStore((s) => s.past.length > 0 && !s.aiBusy)
  const canRedo = useStore((s) => s.future.length > 0 && !s.aiBusy)
  const readOnly = useStore((s) => s.embed.readOnly)
  const viewerReady = useStore((s) => s.viewerReady)
  const [menu, setMenu] = useState<null | 'export' | 'image' | 'import' | 'share' | 'model' | 'copies'>(null)
  const imageBtn = useRef<HTMLButtonElement>(null)

  return (
    <header className="topbar">
      <div className="brand" title="Trazo">
        <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden>
          <rect x="5" y="5" width="22" height="22" fill="none" stroke="var(--accent)" strokeWidth="3" strokeDasharray="66 22" />
          <circle cx="27" cy="5" r="3.5" fill="var(--accent)" />
        </svg>
        <span>Trazo</span>
      </div>
      {!VIEWER && <button className="tool panel-toggle" data-side="left" aria-label="Capas y recursos" title="Capas y recursos" aria-expanded={left} onClick={() => toggle('left')}><PanelLeft size={17} /></button>}
      {!VIEWER && <div className="tools" role="group" aria-label="Herramientas">
        {TOOLS.map((t) => (
          <button key={t.id} className={`tool${tool === t.id ? ' on' : ''}`} title={`${t.label}  ${t.key}`} aria-label={t.label} aria-pressed={tool === t.id} onClick={() => setState({ tool: t.id })}>
            <t.icon size={18} strokeWidth={1.75} />
          </button>
        ))}
        <button className="tool" title="Iconos  Mayús+I" aria-label="Iconos" onClick={() => setState({ palette: 'icons' })}><Shapes size={18} strokeWidth={1.75} /></button>
        <div className="pop-wrap">
          <button ref={imageBtn} className="tool" title="Imagen desde URL (o pega una imagen)" aria-label="Imagen" aria-expanded={menu === 'image'} onClick={() => setMenu(menu === 'image' ? null : 'image')}>
            <ImagePlus size={18} strokeWidth={1.75} />
          </button>
          {menu === 'image' && (
            <Popover onClose={() => setMenu(null)}>
              <ImageUrl onDone={(url) => { addImage(url); setMenu(null) }} onCancel={() => { setMenu(null); imageBtn.current?.focus() }} />
            </Popover>
          )}
        </div>
        {!readOnly && <button className="tool prompt-toggle" aria-label="Petición a IA" title="Petición a IA  /" aria-expanded={prompt} onClick={togglePrompt}><MessageSquarePlus size={18} /></button>}
      </div>}

      {VIEWER || EMBEDDED ? <EmbedTitle /> : <input className="doc-name" value={name} spellCheck={false} aria-label="Nombre del documento"
        onChange={(e) => setState((s) => ({ doc: { ...s.doc, name: e.target.value } }))}
        onBlur={(e) => !e.target.value.trim() && commit({ ...getState().doc, name: 'Sin título' })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />}

      <div className="actions">
        {!VIEWER && !readOnly && <ModelBar open={menu === 'model'} onToggle={() => setMenu(menu === 'model' ? null : 'model')} onClose={() => setMenu(null)} />}
        <button className="tool" title="Presentar (diapositivas)  Ctrl+Alt+Intro" aria-label="Presentar" onClick={() => present(0)}><Presentation size={18} strokeWidth={1.75} /></button>
        <button className="tool" title="Ver en movimiento (la web exportada, con su entrada, sus muelles y sus gestos)" aria-label="Ver en movimiento" onClick={() => previewWeb()}><Play size={18} strokeWidth={1.75} /></button>
        {!VIEWER && !EMBEDDED && (
          <div className="pop-wrap">
            <button className="tool" title="Compartir (enlace de solo lectura)" aria-label="Compartir" onClick={() => setMenu(menu === 'share' ? null : 'share')}><Share2 size={18} strokeWidth={1.75} /></button>
            {menu === 'share' && <Popover onClose={() => setMenu(null)} right><ShareBox /></Popover>}
          </div>
        )}
        {!VIEWER && <>
        <button className="tool" title="Deshacer  Ctrl+Z" aria-label="Deshacer" disabled={!canUndo} onClick={undo}><Undo2 size={18} strokeWidth={1.75} /></button>
        <button className="tool" title="Rehacer  Ctrl+Shift+Z" aria-label="Rehacer" disabled={!canRedo} onClick={redo}><Redo2 size={18} strokeWidth={1.75} /></button>
        <button className="tool more" title="Archivo" aria-label="Archivo" aria-expanded={more} onClick={() => setMore(!more)}><Ellipsis size={18} /></button>
        <div className="file-actions" data-open={more}>
        <span className="sep" />
        {!EMBEDDED && <button className="tool" title="Abrir  Ctrl+O" aria-label="Abrir" onClick={openDoc}><FolderOpen size={18} strokeWidth={1.75} /></button>}
        {!EMBEDDED && <div className="pop-wrap">
          <button className="tool" title="Copias locales" aria-label="Copias locales" aria-expanded={menu === 'copies'} onClick={() => setMenu(menu === 'copies' ? null : 'copies')}><Files size={18} strokeWidth={1.75} /></button>
          {menu === 'copies' && <Popover onClose={() => setMenu(null)} right><Copies /></Popover>}
        </div>}
        {!EMBEDDED && <button className="tool" title="Guardar  Ctrl+S" aria-label="Guardar" onClick={saveDoc}><Save size={18} strokeWidth={1.75} /></button>}
        <div className="pop-wrap">
          <button className="tool" title="Importar" aria-label="Importar" onClick={() => setMenu(menu === 'import' ? null : 'import')}><FileInput size={18} strokeWidth={1.75} /></button>
          {menu === 'import' && (
            <Popover onClose={() => setMenu(null)} right>
              <WebUrl onDone={() => setMenu(null)} />
              <button className="menu-item" onClick={() => { setMenu(null); importFile() }}>Archivo: SVG, tokens.css o componente .tsx</button>
            </Popover>
          )}
        </div>
        <div className="pop-wrap">
          <button className="tool" title="Exportar frame" aria-label="Exportar" onClick={() => setMenu(menu === 'export' ? null : 'export')}><Download size={18} strokeWidth={1.75} /></button>
          {menu === 'export' && (
            <Popover onClose={() => setMenu(null)} right>
              <button className="menu-item" onClick={() => { setMenu(null); exportPng() }}>Frame a PNG<kbd>Ctrl+Shift+E</kbd></button>
              <button className="menu-item" onClick={() => { setMenu(null); exportHtml() }}>Frame a HTML/CSS</button>
              <button className="menu-item" onClick={() => { setMenu(null); exportReactZip() }}>Frame a React + Tailwind (.zip)</button>
              <button className="menu-item" onClick={() => { setMenu(null); exportPdf() }}>Página a PDF (un frame por hoja)</button>
            </Popover>
          )}
        </div>
        {EMBEDDED && <EmbedActions />}
        </div>
        </>}
      </div>
      {!VIEWER && <button className="tool panel-toggle" data-side="right" aria-label="Diseño y chat" title="Diseño y chat" aria-expanded={right} onClick={() => toggle('right')}><PanelRight size={17} /></button>}
      {VIEWER && !EMBEDDED && viewerReady && (
        <button className="btn primary edit-copy" onClick={editCopy} title="Crear una copia editable en este navegador">
          <Copy size={15} aria-hidden />Editar una copia
        </button>
      )}
    </header>
  )
}

const proveedores: Promise<ProvPublico[]> = fetch('/api/health').then((r) => r.json()).then((j) => j.proveedores ?? []).catch(() => [])
// Un modelo guardado que el .env ya no trae vuelve al de por defecto también en lo que se envía (si no, /api/ai da 400).
proveedores.then((provs) => {
  const m = getState().aiModel
  if (!provs.length || modeloVigente(m, provs) === m) return
  localStorage.removeItem('trazo.modelo')
  setState({ aiModel: '' })
})

const SISTEMAS = [
  { id: 'libre', nombre: 'Libre', ayuda: 'Puede proponer colores, letras y piezas nuevas' },
  { id: 'cerrado', nombre: 'Sistema cerrado', ayuda: 'Solo con las variables, letras, colores y radios que ya tiene el documento' },
] as const

/** Modelo de la IA (los que trae el .env del servidor), sistema cerrado o libre y la pasada de resta. */
function ModelBar({ open, onToggle, onClose }: { open: boolean; onToggle: () => void; onClose: () => void }) {
  const model = useStore((s) => s.aiModel)
  const sistema = useStore((s) => s.aiSistema)
  const busy = useStore((s) => s.aiBusy)
  const empty = useStore((s) => !s.doc.root.length)
  const [provs, setProvs] = useState<ProvPublico[]>([])
  useEffect(() => { proveedores.then(setProvs) }, [])
  const todos = provs.flatMap((p) => p.modelos)
  const cur = model || todos[0] || ''
  const elegir = (m: string) => { localStorage.setItem('trazo.modelo', m); setState({ aiModel: m }) }
  const sis = (x: 'libre' | 'cerrado') => { localStorage.setItem('trazo.sistema', x); setState({ aiSistema: x }) }
  return (
    <>
      <div className="pop-wrap">
        <button className={`model-btn${sistema === 'cerrado' ? ' on' : ''}`} onClick={onToggle} aria-haspopup="dialog" aria-expanded={open} aria-label={`Modelo ${cur || 'por defecto'}, ${sistema === 'cerrado' ? 'sistema cerrado' : 'libre'}`} title="Modelo de la IA y sistema de diseño">
          <Cpu size={16} strokeWidth={1.75} /><span className="model-name">{cur || 'IA'}</span><span className="model-sys">{sistema === 'cerrado' ? 'Cerrado' : 'Libre'}</span>
        </button>
        {open && (
          <Popover onClose={onClose} right>
            <div className="model-pop" role="dialog" aria-label="Modelo y sistema">
              {provs.map((p) => (
                <div key={p.id} role="radiogroup" aria-label={p.nombre}>
                  <p className="pop-head">{p.nombre}</p>
                  {p.modelos.map((m) => <button key={m} role="radio" aria-checked={m === cur} className={`menu-item${m === cur ? ' on' : ''}`} onClick={() => elegir(m)}>{m}</button>)}
                </div>
              ))}
              {!provs.length && <p className="pop-head">Sin proveedores: mira el .env del servidor</p>}
              <div role="radiogroup" aria-label="Sistema de diseño">
                <p className="pop-head">Sistema de diseño</p>
                {SISTEMAS.map((x) => (
                  <button key={x.id} role="radio" aria-checked={x.id === sistema} className={`menu-item${x.id === sistema ? ' on' : ''}`} onClick={() => sis(x.id)}>
                    <span>{x.nombre}<small>{x.ayuda}</small></span>
                  </button>
                ))}
              </div>
            </div>
          </Popover>
        )}
      </div>
      <button className="tool" title="Pasada de resta: quita sobrediseño (cristal, sombras, adornos, cajas de más) sin añadir nada" aria-label="Pasada de resta" disabled={busy || empty}
        onClick={() => runAI('Pasada de resta: quita lo que sobra', { resta: true })}><Eraser size={18} strokeWidth={1.75} /></button>
      <span className="sep" />
    </>
  )
}

export function Popover({ children, onClose, right }: { children: React.ReactNode; onClose: () => void; right?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: PointerEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose()
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('pointerdown', h)
    window.addEventListener('keydown', k)
    return () => {
      window.removeEventListener('pointerdown', h)
      window.removeEventListener('keydown', k)
    }
  }, [onClose])
  return <div ref={ref} className={`popover${right ? ' right' : ''}`}>{children}</div>
}

function ImageUrl({ onDone, onCancel }: { onDone: (url: string) => void; onCancel: () => void }) {
  const [v, setV] = useState('')
  const ok = /^https:\/\/\S+$/.test(v.trim())
  return (
    <form className="img-form" onSubmit={(e) => { e.preventDefault(); if (ok) onDone(v.trim()) }}>
      <input autoFocus placeholder="https://…" aria-label="URL de la imagen" value={v} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); onCancel() } }} />
      <button className="btn primary" disabled={!ok}>Insertar</button>
    </form>
  )
}

function Copies() {
  const [rows, setRows] = useState<CopyInfo[]>()
  const [error, setError] = useState(false)
  useEffect(() => { listCopies().then(setRows).catch(() => setError(true)) }, [])
  const open = async (path: string) => {
    if (await saveDraft()) location.assign(path)
  }
  const remove = async (row: CopyInfo) => {
    if (!confirm(`¿Eliminar «${row.name}» y su chat de este navegador? El original compartido se conserva. Esta acción no se puede deshacer.`)) return
    try {
      await deleteCopy(row)
      setRows((list) => list?.filter((item) => item.id !== row.id))
    } catch {
      alert('No se pudo eliminar la copia. Vuelve a abrir la lista por si ha cambiado.')
    }
  }
  return <div className="copies" role="dialog" aria-label="Copias locales">
    {copyId && <button className="menu-item" onClick={() => open('/')}>Volver al borrador principal</button>}
    <p className="pop-head">{error ? 'No se pudieron leer las copias' : !rows ? 'Cargando…' : rows.length ? 'Copias en este navegador' : 'No hay copias en este navegador'}</p>
    {rows?.map((row) => {
      const current = copyId === row.id
      const size = (row.docBytes + row.chatBytes) / 1024
      return <div className="copy-row" key={row.id}>
        <button className="menu-item" title={row.name} aria-current={current} disabled={current} onClick={() => open('/copia/' + row.id)}>
          <span>{row.name || 'Sin título'}</span>
          <small>{current ? 'Abierta · ' : ''}{new Date(row.updated).toLocaleString('es')} · {size < 1024 ? Math.ceil(size) + ' KB' : (size / 1024).toFixed(1) + ' MB'}</small>
        </button>
        {!current && <button className="tool" title="Eliminar copia" aria-label={`Eliminar copia ${row.name}`} onClick={() => remove(row)}><Trash2 size={16} /></button>}
      </div>
    })}
  </div>
}

function ShareBox() {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  return (
    <div className="share-box">
      <span className="form-label">Enlace de solo lectura. Es una copia: lo que cambies después no sale hasta que crees otro.</span>
      {url ? (
        <div className="share-url">
          <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          <button className="btn ghost" title="Copiar" aria-label="Copiar enlace" onClick={() => navigator.clipboard?.writeText(url)}><Copy size={14} /></button>
        </div>
      ) : (
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true); setErr('')
          try { setUrl(await shareLink()) } catch (e) { setErr((e as Error).message) }
          setBusy(false)
        }}>{busy ? 'Creando…' : 'Crear enlace'}</button>
      )}
      {err && <span className="form-error">{err}</span>}
    </div>
  )
}

function WebUrl({ onDone }: { onDone: () => void }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ok = /^https:\/\/\S+$/.test(v.trim())
  return (
    <form className="img-form web-form" onSubmit={async (e) => {
      e.preventDefault()
      if (!ok || busy) return
      setBusy(true); setErr('')
      const r = await importWebUrl(v.trim())
      setBusy(false)
      if (r) setErr(r)
      else onDone()
    }}>
      <span className="form-label">Web por URL, como capas editables</span>
      <input autoFocus placeholder="https://…" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.stopPropagation()} disabled={busy} />
      <button className="btn primary" disabled={!ok || busy}>{busy ? 'Importando…' : 'Importar'}</button>
      {err && <span className="form-error">{err}</span>}
    </form>
  )
}

function EmbedTitle() {
  const e = useStore((s) => s.embed)
  return (
    <div className="embed-title">
      <span className="embed-name">{e.titulo || 'Sin documento'}</span>
      {e.readOnly ? <span className="embed-state">Solo lectura</span>
        : e.status === 'saving' ? <span className="embed-state">Guardando</span>
        : e.status === 'error' && e.dirty ? <span className="embed-state error" title={e.message}>{e.message}</span>
        : e.dirty ? <span className="embed-state">Sin guardar</span>
        : e.status === 'saved' ? <span className="embed-state">{e.message}</span> : null}
    </div>
  )
}

function EmbedActions() {
  const e = useStore((s) => s.embed)
  const busy = useStore((s) => s.aiBusy)
  return (
    <>
      <span className="sep" />
      {!e.readOnly && (
        <button className="btn primary embed-save" disabled={!e.dirty || busy || e.status === 'saving'} onClick={embedSave} title="Guardar  Ctrl+S">Guardar</button>
      )}
      <button className="tool" title="Cerrar" aria-label="Cerrar" onClick={embedClose}><X size={18} strokeWidth={1.75} /></button>
    </>
  )
}

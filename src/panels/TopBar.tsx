import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Ellipsis, PanelLeft, PanelRight, MessageSquarePlus, Play, MousePointer2, Frame, Square, Circle, Type, ImagePlus, Hand, PenTool, Shapes, Undo2, Redo2, FolderOpen, Save, Download, X, FileInput, Share2, Presentation, Copy, Cpu, Eraser, Files, Trash2, Pencil } from 'lucide-react'
import { EMBEDDED, VIEWER, commit, copyId, editCopy, getState, saveDraft, redo, setState, undo, useStore, type Tool } from '../store.ts'
import { deleteCopy, listCopies, type CopyInfo } from '../copies.ts'
import { exportPdf, present, shareLink } from '../share.ts'
import { embedClose, embedSave } from '../embed.ts'
import { exportHtml, exportPng, openDoc, previewWeb, saveDoc } from '../io.ts'
import { addImage } from '../keys.ts'
import { exportReactZip, importFile, importWebUrl } from '../importers.ts'
import { runAI } from '../agent/runner.ts'
import { modeloVigente, type ProvPublico } from '../modelos.ts'
import './Interfaz.css'

type ToolDef = { id: Tool; icon: typeof Frame; label: string; key: string }
// Grupos del dock: mirar y moverse, dibujar formas, contenido.
const TOOL_GROUPS: ToolDef[][] = [
  [
    { id: 'select', icon: MousePointer2, label: 'Mover', key: 'V' },
    { id: 'hand', icon: Hand, label: 'Mano', key: 'H' },
  ],
  [
    { id: 'frame', icon: Frame, label: 'Frame', key: 'F' },
    { id: 'rect', icon: Square, label: 'Rectángulo', key: 'R' },
    { id: 'ellipse', icon: Circle, label: 'Elipse', key: 'O' },
    { id: 'pen', icon: PenTool, label: 'Pluma', key: 'P' },
  ],
  [{ id: 'text', icon: Type, label: 'Texto', key: 'T' }],
]

/** Intro activa el botón sin seleccionar sus hijos. El lienzo gestiona Espacio al arrastrar. */
export const keepKeys = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' && e.target instanceof Element && e.target.closest('button')) e.stopPropagation()
}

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
      if (e.key === 'Escape' && !document.querySelector('.file-actions .popover')) setMore(false)
    }
    const wide = matchMedia('(min-width: 721px)')
    const fold = () => wide.matches && setMore(false)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', escape)
    wide.addEventListener('change', fold)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', escape)
      wide.removeEventListener('change', fold)
    }
  }, [more])
  const tool = useStore((s) => s.tool)
  const canUndo = useStore((s) => s.past.length > 0 && !s.aiBusy)
  const canRedo = useStore((s) => s.future.length > 0 && !s.aiBusy)
  const readOnly = useStore((s) => s.embed.readOnly)
  const viewerReady = useStore((s) => s.viewerReady)
  const [menu, setMenu] = useState<null | 'export' | 'image' | 'import' | 'share' | 'model' | 'copies'>(null)
  const imageBtn = useRef<HTMLButtonElement>(null)
  const pick = (m: NonNullable<typeof menu>) => setMenu(menu === m ? null : m)
  const view = <>
    <button className="tool" data-tip="Presentar" data-kbd="Ctrl+Alt+Intro" aria-keyshortcuts="Control+Alt+Enter Meta+Alt+Enter" data-close aria-label="Presentar" onClick={() => present(0)}><Presentation size={17} strokeWidth={1.75} /><span className="tool-label">Presentar</span></button>
    <button className="tool" data-tip="Ver en movimiento" data-close aria-label="Ver en movimiento" onClick={() => previewWeb()}><Play size={17} strokeWidth={1.75} /><span className="tool-label">Ver en movimiento</span></button>
  </>

  return (
    <header className="topbar" onKeyDown={keepKeys}>
      <div className="brand" title="Trazo">
        <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden>
          <rect x="5" y="5" width="22" height="22" fill="none" stroke="var(--accent)" strokeWidth="3" strokeDasharray="66 22" />
          <circle cx="27" cy="5" r="3.5" fill="var(--accent)" />
        </svg>
        <span>Trazo</span>
      </div>
      {!VIEWER && <button className="tool panel-toggle" data-side="left" aria-label="Capas y recursos" data-tip="Capas y recursos" aria-expanded={left} onClick={() => toggle('left')}><PanelLeft size={17} strokeWidth={1.75} /></button>}
      {!VIEWER && <div className="tools" role="group" aria-label="Herramientas">
        {TOOL_GROUPS.map((group, g) => (
          <div className="dock-group" key={g}>
            {group.map((t) => (
              <button key={t.id} className={`tool${tool === t.id ? ' on' : ''}`} data-tip={t.label} data-kbd={t.key} aria-keyshortcuts={t.key} aria-label={t.label} aria-pressed={tool === t.id} onClick={() => setState({ tool: t.id })}>
                <t.icon size={18} strokeWidth={1.75} />
              </button>
            ))}
            {g === 2 && <>
              <button className="tool" data-tip="Iconos" data-kbd="Mayús+I" aria-keyshortcuts="Shift+I" aria-label="Iconos" onClick={() => setState({ palette: 'icons' })}><Shapes size={18} strokeWidth={1.75} /></button>
              <div className="pop-wrap">
                <button ref={imageBtn} className="tool" data-tip="Imagen desde URL o pegada" data-kbd="Ctrl+V" aria-keyshortcuts="Control+V Meta+V" aria-label="Imagen" aria-expanded={menu === 'image'} onClick={() => pick('image')}>
                  <ImagePlus size={18} strokeWidth={1.75} />
                </button>
                {menu === 'image' && (
                  <Popover onClose={() => setMenu(null)}>
                    <ImageUrl onDone={(url) => { addImage(url); setMenu(null) }} onCancel={() => { setMenu(null); imageBtn.current?.focus() }} />
                  </Popover>
                )}
              </div>
            </>}
          </div>
        ))}
        {!readOnly && <div className="dock-group">
          <button className="tool prompt-toggle" aria-label="Petición a IA" data-tip="Pedir a la IA" data-kbd="/" aria-keyshortcuts="/" aria-expanded={prompt} onClick={togglePrompt}><MessageSquarePlus size={18} strokeWidth={1.75} /></button>
        </div>}
      </div>}

      {VIEWER || EMBEDDED ? <EmbedTitle /> : !more && <DocName />}
      {!VIEWER && (
        <div className="history" role="group" aria-label="Historial">
          <button className="tool" data-tip="Deshacer" data-kbd="Ctrl+Z" aria-keyshortcuts="Control+Z Meta+Z" aria-label="Deshacer" disabled={!canUndo} onClick={undo}><Undo2 size={17} strokeWidth={1.75} /></button>
          <button className="tool" data-tip="Rehacer" data-kbd="Ctrl+Mayús+Z" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" aria-label="Rehacer" disabled={!canRedo} onClick={redo}><Redo2 size={17} strokeWidth={1.75} /></button>
        </div>
      )}

      <div className="actions">
        {!VIEWER && !readOnly && <ModelBar open={menu === 'model'} onToggle={() => pick('model')} onClose={() => setMenu(null)} />}
        {VIEWER && view}
        {!VIEWER && <>
        <button className="tool more" data-tip="Archivo y compartir" aria-label="Archivo" aria-expanded={more} aria-controls="file-actions" onClick={() => setMore(!more)}><Ellipsis size={18} /></button>
        <div className="file-actions" id="file-actions" data-open={more} onClick={(e) => (e.target as Element).closest('[data-close]') && setMore(false)}>
          {more && !EMBEDDED && <label className="sheet-name"><span>Nombre</span><DocName /></label>}
          {!readOnly && <div className="bar-group" role="group" aria-label="IA">
            <Resta />
          </div>}
          <div className="bar-group" role="group" aria-label="Ver">{view}</div>
          <div className="bar-group" role="group" aria-label="Archivo">
            {!EMBEDDED && <button className="tool" data-tip="Abrir" data-kbd="Ctrl+O" aria-keyshortcuts="Control+O Meta+O" data-close aria-label="Abrir" onClick={openDoc}><FolderOpen size={17} strokeWidth={1.75} /><span className="tool-label">Abrir</span></button>}
            {!EMBEDDED && <div className="pop-wrap">
              <button className="tool" data-tip="Copias locales" aria-label="Copias locales" aria-expanded={menu === 'copies'} onClick={() => pick('copies')}><Files size={17} strokeWidth={1.75} /><span className="tool-label">Copias locales</span></button>
              {menu === 'copies' && <Popover onClose={() => setMenu(null)} right><Copies /></Popover>}
            </div>}
            {!EMBEDDED && <button className="tool" data-tip="Guardar archivo" data-kbd="Ctrl+S" aria-keyshortcuts="Control+S Meta+S" data-close aria-label="Guardar" onClick={saveDoc}><Save size={17} strokeWidth={1.75} /><span className="tool-label">Guardar</span></button>}
            <div className="pop-wrap">
              <button className="tool" data-tip="Importar web o archivo" aria-label="Importar" aria-expanded={menu === 'import'} onClick={() => pick('import')}><FileInput size={17} strokeWidth={1.75} /><span className="tool-label">Importar</span></button>
              {menu === 'import' && (
                <Popover onClose={() => setMenu(null)} right>
                  <WebUrl onDone={() => setMenu(null)} />
                  <button className="menu-item" data-close onClick={() => { setMenu(null); importFile() }}>Archivo: SVG, tokens.css o componente .tsx</button>
                </Popover>
              )}
            </div>
          </div>
          <div className="bar-group main-actions" role="group" aria-label="Exportar y compartir">
            <div className="pop-wrap">
              <button className="tool labeled" data-tip="Exportar frame" aria-label="Exportar" aria-expanded={menu === 'export'} onClick={() => pick('export')}><Download size={16} strokeWidth={1.75} /><span className="tool-label">Exportar</span></button>
              {menu === 'export' && (
                <Popover onClose={() => setMenu(null)} right>
                  <button className="menu-item" data-close onClick={() => { setMenu(null); exportPng() }}>Frame a PNG<kbd>Ctrl+Shift+E</kbd></button>
                  <button className="menu-item" data-close onClick={() => { setMenu(null); exportHtml() }}>Frame a HTML/CSS</button>
                  <button className="menu-item" data-close onClick={() => { setMenu(null); exportReactZip() }}>Frame a React + Tailwind (.zip)</button>
                  <button className="menu-item" data-close onClick={() => { setMenu(null); exportPdf() }}>Página a PDF (un frame por hoja)</button>
                </Popover>
              )}
            </div>
            {!EMBEDDED && (
              <div className="pop-wrap">
                <button className="share-btn" data-tip="Enlace de solo lectura" aria-label="Compartir" aria-expanded={menu === 'share'} onClick={() => pick('share')}><Share2 size={15} strokeWidth={2} /><span className="tool-label">Compartir</span></button>
                {menu === 'share' && <Popover onClose={() => setMenu(null)} right><ShareBox /></Popover>}
              </div>
            )}
            {EMBEDDED && <EmbedActions />}
          </div>
        </div>
        </>}
      </div>
      {!VIEWER && <button className="tool panel-toggle" data-side="right" aria-label="Diseño y chat" data-tip="Diseño y chat" aria-expanded={right} onClick={() => toggle('right')}><PanelRight size={17} strokeWidth={1.75} /></button>}
      {VIEWER && !EMBEDDED && viewerReady && (
        <button className="btn primary edit-copy" onClick={editCopy} title="Crear una copia editable en este navegador">
          <Copy size={15} aria-hidden />Editar una copia
        </button>
      )}
      <Tips />
    </header>
  )
}

/** Nombre del documento: parece un título y se edita en su sitio (Intro o Esc para terminar). */
function DocName() {
  const name = useStore((s) => s.doc.name)
  return (
    <span className="doc-title">
      <input className="doc-name" value={name} maxLength={200} spellCheck={false} aria-label="Nombre del documento" size={Math.max(8, Math.min(40, name.length + 1))}
        onChange={(e) => setState((s) => ({ doc: { ...s.doc, name: e.target.value } }))}
        onBlur={(e) => !e.target.value.trim() && commit({ ...getState().doc, name: 'Sin título' })}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()} />
      <Pencil size={12} strokeWidth={2} className="doc-edit" aria-hidden />
    </span>
  )
}

type Tip = { text: string; kbd: string; x: number; top: number; bottom: number }

/** Etiqueta con su atajo para cualquier control con data-tip: tras una pausa con el puntero o al momento con el teclado.
 * Una vez vista, la siguiente sale sin espera mientras se recorre la barra. */
function Tips() {
  const [tip, setTip] = useState<Tip | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let timer = 0
    let shownAt = 0
    let current: HTMLElement | null = null
    const hide = () => {
      clearTimeout(timer)
      if (current) shownAt = performance.now()
      current = null
      setTip(null)
    }
    const show = (el: HTMLElement) => {
      if (el.getAttribute('aria-expanded') === 'true' || !el.isConnected) return
      const r = el.getBoundingClientRect()
      setTip({ text: el.dataset.tip ?? '', kbd: el.dataset.kbd ?? '', x: r.left + r.width / 2, top: r.top, bottom: r.bottom })
    }
    const target = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null)
    const over = (e: PointerEvent) => {
      const el = target(e)
      if (el === current) return
      hide()
      if (!el || e.pointerType === 'touch') return
      current = el
      const warm = performance.now() - shownAt < 700
      timer = window.setTimeout(() => show(el), warm ? 0 : 480)
    }
    const focus = (e: FocusEvent) => {
      const el = target(e)
      if (!el || !el.matches(':focus-visible')) return
      clearTimeout(timer)
      current = el
      show(el)
    }
    const out = (e: PointerEvent | FocusEvent) => {
      if (current && !(e.relatedTarget instanceof Node && current.contains(e.relatedTarget))) hide()
    }
    const key = (e: KeyboardEvent) => e.key !== 'Tab' && e.key !== 'Shift' && hide()
    document.addEventListener('pointerover', over)
    document.addEventListener('pointerout', out)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', out)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('wheel', hide, { capture: true, passive: true })
    window.addEventListener('blur', hide)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointerout', out)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', out)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('wheel', hide, true)
      window.removeEventListener('blur', hide)
    }
  }, [])
  // Debajo del control salvo en la mitad inferior (dock), y siempre dentro de la ventana.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !tip) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const below = tip.bottom + 8 + h < innerHeight && tip.top < innerHeight / 2
    el.style.left = `${Math.round(Math.max(6, Math.min(innerWidth - w - 6, tip.x - w / 2)))}px`
    el.style.top = `${Math.round(below ? tip.bottom + 8 : tip.top - 8 - h)}px`
  }, [tip])
  if (!tip) return null
  return (
    <div ref={ref} className="tip" aria-hidden>
      <span>{tip.text}</span>{tip.kbd && <kbd>{tip.kbd}</kbd>}
    </div>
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

/** Modelo de la IA (los que trae el .env del servidor) y sistema cerrado o libre. */
function ModelBar({ open, onToggle, onClose }: { open: boolean; onToggle: () => void; onClose: () => void }) {
  const model = useStore((s) => s.aiModel)
  const sistema = useStore((s) => s.aiSistema)
  const [provs, setProvs] = useState<ProvPublico[]>([])
  useEffect(() => { proveedores.then(setProvs) }, [])
  const todos = provs.flatMap((p) => p.modelos)
  const cur = model || todos[0] || ''
  const elegir = (m: string) => { localStorage.setItem('trazo.modelo', m); setState({ aiModel: m }) }
  const sis = (x: 'libre' | 'cerrado') => { localStorage.setItem('trazo.sistema', x); setState({ aiSistema: x }) }
  return (
    <>
      <div className="pop-wrap">
        <button className={`model-btn${sistema === 'cerrado' ? ' on' : ''}`} onClick={onToggle} aria-haspopup="dialog" aria-expanded={open} aria-label={`Modelo ${cur || 'por defecto'}, ${sistema === 'cerrado' ? 'sistema cerrado' : 'libre'}`} data-tip="Modelo de la IA y sistema de diseño">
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
    </>
  )
}

/** Pasada de resta: quita sobrediseño sin añadir nada. */
function Resta() {
  const busy = useStore((s) => s.aiBusy)
  const empty = useStore((s) => !s.doc.root.length)
  return (
    <button className="tool" data-tip="Pasada de resta: quita sobrediseño (cristal, sombras, adornos, cajas de más) sin añadir nada" data-close aria-label="Pasada de resta" disabled={busy || empty}
      onClick={() => runAI('Pasada de resta: quita lo que sobra', { resta: true })}><Eraser size={17} strokeWidth={1.75} /><span className="tool-label">Pasada de resta</span></button>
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
        <button className="btn primary embed-save" disabled={!e.dirty || busy || e.status === 'saving'} onClick={embedSave} data-tip="Guardar" data-kbd="Ctrl+S" aria-keyshortcuts="Control+S Meta+S">Guardar</button>
      )}
      <button className="tool" data-tip="Cerrar" data-close aria-label="Cerrar" onClick={embedClose}><X size={18} strokeWidth={1.75} /><span className="tool-label">Cerrar</span></button>
    </>
  )
}

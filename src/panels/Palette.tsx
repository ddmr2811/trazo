// Paleta de comandos (Ctrl+P) y buscar capas (Ctrl+F): un cuadro arriba en el centro, se filtra al escribir.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import './Palette.css'
import { getState, setState, useStore } from '../store.ts'
import { extract } from '../doc.ts'
import { commands, insertIcon } from '../commands.ts'
import { zoomToFit } from '../keys.ts'

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export function Palette() {
  const mode = useStore((s) => s.palette)
  if (!mode) return null
  return <PaletteBox key={mode} mode={mode} />
}

function PaletteBox({ mode }: { mode: 'commands' | 'find' | 'icons' }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const id = useId()
  const title = mode === 'commands' ? 'Paleta de comandos' : mode === 'icons' ? 'Iconos' : 'Buscar capas'
  const doc = useStore((s) => s.doc)
  useEffect(() => ref.current?.focus(), [])
  const close = () => setState({ palette: null })
  const [icons, setIcons] = useState<{ name: string; path: string }[]>([])
  const [loading, setLoading] = useState(mode === 'icons')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (mode !== 'icons') return
    const controller = new AbortController()
    const t = setTimeout(async () => {
      try {
        const response = await fetch(`/api/icons?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) setIcons(data)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 120)
    return () => { clearTimeout(t); controller.abort() }
  }, [q, mode])

  const items = useMemo(() => {
    const t = plain(q.trim())
    if (mode === 'icons') return icons.map((ic) => ({ key: ic.name, label: ic.name, hint: '', icon: ic.path, run: () => insertIcon(ic.name, ic.path) }))
    if (mode === 'commands') {
      return commands().filter((c) => !t || plain(c.label).includes(t)).map((c) => ({ key: c.label, label: c.label, hint: c.keys ?? '', run: c.run }))
    }
    // Un nombre exacto va antes de una mención en el texto de otra capa.
    const exact = [], matches = []
    for (const n of extract(doc, doc.root)) {
      const name = plain(n.name)
      if (t && name === t) exact.push(n)
      else if (!t || name.includes(t) || (n.type === 'text' && plain(n.text).includes(t))) matches.push(n)
    }
    return [...exact, ...matches]
      .slice(0, 50)
      .map((n) => ({
        key: n.id,
        label: n.name,
        hint: n.type === 'text' && plain(n.text).includes(t) && t ? n.text.slice(0, 40) : '',
        run: () => { setState({ selection: [n.id] }); zoomToFit([n.id]) },
      }))
  }, [q, mode, doc, icons])

  const run = (k: number) => {
    const it = items[k]
    if (!it) return
    close()
    if (!getState().aiBusy || mode === 'find') it.run()
  }

  return (
    <div className="palette-back" onPointerDown={close}>
      <div className="palette" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="palette-search">
          <Search size={17} aria-hidden />
          <input ref={ref} value={q} role="combobox" aria-label={title} aria-expanded="true"
            aria-autocomplete="list" aria-controls={id} aria-activedescendant={items[i] ? `${id}-${i}` : undefined}
            placeholder={mode === 'commands' ? 'Escribe un comando' : mode === 'icons' ? 'Busca un icono (en inglés: phone, calendar, map-pin…)' : 'Busca una capa por nombre o texto'}
            onChange={(e) => {
              setQ(e.target.value)
              setI(0)
              list.current?.scrollTo(0, 0)
              if (mode === 'icons') { setIcons([]); setLoading(true); setFailed(false) }
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') close()
              if (e.nativeEvent.isComposing) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const next = Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))
                setI(next)
                list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
              }
              if (e.key === 'Enter') run(i)
            }} />
          <kbd aria-hidden>Esc</kbd>
        </div>
        <ul ref={list} id={id} role="listbox" aria-label={title} aria-busy={loading}>
          {items.map((it, k) => (
            <li key={it.key} id={`${id}-${k}`} role="option" aria-selected={k === i} className={k === i ? 'on' : ''}
              onPointerMove={(e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) setI(k) }} onClick={() => run(k)}>
              {'icon' in it && typeof it.icon === 'string' && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={String(it.icon)} /></svg>}
              <span>{it.label}</span>
              {it.hint && (mode === 'find' ? <small>{it.hint}</small> : <kbd>{it.hint}</kbd>)}
            </li>
          ))}
        </ul>
        {!items.length && <div className="palette-empty" role="status">
          {loading ? 'Buscando iconos…' : failed ? 'No se pudieron cargar los iconos.' :
            mode === 'find' && !q.trim() ? 'Aún no hay capas.' : 'Nada coincide. Prueba otra búsqueda.'}
        </div>}
      </div>
    </div>
  )
}

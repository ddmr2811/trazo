// Paleta de comandos (Ctrl+P) y buscar capas (Ctrl+F): un cuadro arriba en el centro, se filtra al escribir.
import { useEffect, useMemo, useRef, useState } from 'react'
import { getState, setState, useStore } from '../store.ts'
import { commands } from '../commands.ts'
import { zoomToFit } from '../keys.ts'
import { insertIcon } from '../commands.ts'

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
  const doc = useStore((s) => s.doc)
  useEffect(() => ref.current?.focus(), [])
  const close = () => setState({ palette: null })
  const [icons, setIcons] = useState<{ name: string; path: string }[]>([])
  useEffect(() => {
    if (mode !== 'icons') return
    const t = setTimeout(() => fetch(`/api/icons?q=${encodeURIComponent(q)}`).then((r) => r.json()).then(setIcons).catch(() => {}), 120)
    return () => clearTimeout(t)
  }, [q, mode])

  const items = useMemo(() => {
    const t = plain(q.trim())
    if (mode === 'icons') return icons.map((ic) => ({ key: ic.name, label: ic.name, hint: '', icon: ic.path, run: () => insertIcon(ic.name, ic.path) }))
    if (mode === 'commands') {
      return commands().filter((c) => !t || plain(c.label).includes(t)).map((c) => ({ key: c.label, label: c.label, hint: c.keys ?? '', run: c.run }))
    }
    return Object.values(doc.nodes)
      .filter((n) => !t || plain(n.name).includes(t) || (n.type === 'text' && plain(n.text).includes(t)))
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
      <div className="palette" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={mode === 'commands' ? 'Paleta de comandos' : mode === 'icons' ? 'Iconos' : 'Buscar capas'}>
        <input ref={ref} value={q} placeholder={mode === 'commands' ? 'Escribe un comando' : mode === 'icons' ? 'Busca un icono (en inglés: phone, calendar, map-pin…)' : 'Busca una capa por nombre o texto'}
          onChange={(e) => { setQ(e.target.value); setI(0) }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') close()
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
            if (e.key === 'Enter') run(i)
          }} />
        <ul>
          {items.map((it, k) => (
            <li key={it.key} className={k === i ? 'on' : ''} onPointerEnter={() => setI(k)} onClick={() => run(k)}>
              {'icon' in it && typeof it.icon === 'string' && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={String(it.icon)} /></svg>}
              <span>{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
            </li>
          ))}
          {!items.length && <li className="none">Nada coincide</li>}
        </ul>
      </div>
    </div>
  )
}

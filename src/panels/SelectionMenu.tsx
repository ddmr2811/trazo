// Acciones de la selección (clic derecho en el lienzo o en Capas, tecla Menú o Mayús+F10 en Capas).
import { distances, measuringSelection } from '../canvas/measure.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { commit, getState, select, useStore } from '../store.ts'
import { updateNode } from '../doc.ts'
import { deleteSelection, duplicateSelection, zoomToFit } from '../keys.ts'

type Menu = { x: number; y: number; back: HTMLElement | null }
let show: ((m: Menu | null) => void) | null = null

/** Abre el menú en un punto de la pantalla; al cerrarlo, el foco vuelve a donde estaba. */
export function openSelectionMenu(x: number, y: number) {
  show?.({ x, y, back: document.activeElement as HTMLElement | null })
}

/** Pide a Claude sobre lo seleccionado: App despliega la barra de petición y la enfoca. */
export const askClaude = () => window.dispatchEvent(new Event('trazo:prompt'))

export function SelectionMenu() {
  const [menu, setMenu] = useState<Menu | null>(null)
  useEffect(() => {
    show = setMenu
    return () => { show = null }
  }, [])
  if (!menu) return null
  return <MenuBox menu={menu} close={() => setMenu(null)} />
}

function MenuBox({ menu, close }: { menu: Menu; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: menu.x, top: menu.y })
  const doc = useStore((s) => s.doc)
  const sel = useStore((s) => s.selection).filter((id) => doc.nodes[id])
  const locked = useStore((s) => s.embed.readOnly || s.aiBusy)
  const readOnly = useStore((s) => s.embed.readOnly)
  const one = sel.length === 1 ? doc.nodes[sel[0]] : null
  const hidden = sel.length > 0 && sel.every((id) => doc.nodes[id].hidden)
  const measuring = useStore(measuringSelection)
  const margins = measuring && one?.parent && distances(doc, measuring, one.parent).length

  const items: { label: string; keys?: string; run: () => void; danger?: boolean; off?: boolean }[] = [
    { label: 'Encuadrar', keys: 'Mayús 2', run: () => zoomToFit(getState().selection, true) },
    ...(margins ? [{
      label: document.querySelector('.canvas [data-margins]') ? 'Ocultar márgenes al padre' : 'Mostrar márgenes al padre',
      run: () => window.dispatchEvent(new Event('trazo:margins')),
    }] : []),
    ...(one?.parent ? [{ label: 'Seleccionar el padre', keys: 'Esc', run: () => select([one.parent!]) }] : []),
    ...(one?.children.length ? [{ label: 'Seleccionar el contenido', keys: 'Intro', run: () => select([...one.children]) }] : []),
    ...(readOnly ? [] : [
      { label: 'Editar con IA', keys: '/', run: askClaude, off: locked },
      { label: 'Duplicar', keys: 'Ctrl D', run: duplicateSelection, off: locked },
      { label: hidden ? 'Mostrar' : 'Ocultar', keys: 'Ctrl Mayús H', off: locked, run: () => {
        let d = getState().doc
        for (const id of getState().selection) d = updateNode(d, id, { hidden: !hidden })
        commit(d)
      } },
      { label: 'Eliminar', keys: 'Supr', run: deleteSelection, danger: true, off: locked },
    ]),
  ]

  const done = (back = true) => {
    close()
    if (back && menu.back?.isConnected) menu.back.focus()
  }

  // Dentro de la ventana y con el foco en la primera acción.
  useLayoutEffect(() => {
    if (!ref.current) return
    const r = ref.current.getBoundingClientRect()
    setPos({ left: Math.max(8, Math.min(menu.x, innerWidth - r.width - 8)), top: Math.max(8, Math.min(menu.y, innerHeight - r.height - 8)) })
    ref.current.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus()
  }, [menu])
  useEffect(() => {
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && done(false)
    window.addEventListener('pointerdown', out, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', out, true)
      window.removeEventListener('resize', close)
    }
  })
  if (!sel.length) return null

  return (
    <div ref={ref} className="sel-menu" role="menu" aria-label={one ? `Acciones de ${one.name}` : `Acciones de ${sel.length} capas`} style={pos}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation()
        const list = [...ref.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')]
        const i = list.indexOf(document.activeElement as HTMLElement)
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done() }
        else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus() }
        else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus() }
        else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus() }
        else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus() }
      }}>
      {items.map((it) => (
        <button key={it.label} role="menuitem" aria-label={it.label} className={`menu-item${it.danger ? ' danger' : ''}`} disabled={it.off}
          onClick={() => { done(it.run !== askClaude); it.run() }}>
          {it.label}{it.keys && <kbd aria-hidden>{it.keys}</kbd>}
        </button>
      ))}
    </div>
  )
}

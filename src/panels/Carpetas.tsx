import { useEffect, useState } from 'react'
import { Folder, FolderOpen, X } from 'lucide-react'
import { setState, useStore, type CarpetaAbierta, type Papel } from '../store.ts'

interface Carpeta { id: string; nombre: string; licencia: string; materia: boolean; archivos: number; hoja: string | null }

let lista: Carpeta[] = []
let cargando: Promise<Carpeta[]> | null = null
const cargar = () => (cargando ??= fetch('/api/carpetas').then((r) => (r.ok ? r.json() : [])).then((x: Carpeta[]) => (lista = x)).catch(() => []))

const PAPEL: Record<Papel, string> = { referencia: 'Referencia', materia_prima: 'Materia prima' }

function elegir(id: string, role: Papel | null) {
  setState((s) => ({ folders: role ? [...s.folders.filter((f) => f.id !== id), { id, role }] : s.folders.filter((f) => f.id !== id) }))
}

/** Selector de carpetas de Dani: hoja de contacto, licencia y papel (materia prima solo con licencia libre o propia). */
export function FolderPicker({ compact = false }: { compact?: boolean }) {
  const folders = useStore((s) => s.folders)
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState(lista)
  const [big, setBig] = useState<Carpeta | null>(null)
  useEffect(() => {
    if (open && !items.length) cargar().then(setItems)
  }, [open, items.length])
  useEffect(() => {
    if (!open) return
    const close = () => { setOpen(false); setBig(null) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <div className="style-pick folder-pick" onPointerDown={(e) => e.stopPropagation()}>
      <button className={`vary${folders.length ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}
        title="Carpetas de Dani como referencia o materia prima">
        <Folder size={16} strokeWidth={1.75} />{compact ? (folders.length ? ` ${folders.length}` : '') : ` Carpetas${folders.length ? ` · ${folders.length}` : ''}`}
      </button>
      {open && (
        <div className={`popover up folders${compact ? ' right' : ''}`} role="dialog" aria-label="Carpetas">
          {big ? (
            <div className="folder-big">
              <button className="menu-item" onClick={() => setBig(null)}>← {big.nombre} · {big.archivos} archivos</button>
              {big.hoja && <img src={big.hoja} alt={`Hoja de contacto de ${big.nombre}`} />}
            </div>
          ) : (
            <>
              {!items.length && <div className="folder-empty">Cargando carpetas…</div>}
              {items.map((c) => {
                const role = folders.find((f) => f.id === c.id)?.role ?? null
                return (
                  <div key={c.id} className={`folder-row${role ? ' on' : ''}`}>
                    <button className="folder-thumb" title={c.hoja ? 'Ver la hoja de contacto' : 'Sin imágenes'} disabled={!c.hoja} onClick={() => setBig(c)}>{c.hoja ? <img src={c.hoja} alt="" loading="lazy" /> : <Folder size={18} />}</button>
                    <div className="folder-info">
                      <span className="folder-name">{c.nombre}</span>
                      <span className={`folder-badge${c.materia ? ' free' : ''}`} title={c.licencia}>{c.materia ? 'Propio / libre' : 'Solo referencia'}</span>
                    </div>
                    <div className="folder-roles" role="radiogroup" aria-label={`Papel de ${c.nombre}`}>
                      {(['referencia', 'materia_prima'] as const).map((p) => (
                        <button key={p} role="radio" aria-checked={role === p} className={role === p ? 'on' : ''} disabled={p === 'materia_prima' && !c.materia}
                          title={p === 'materia_prima' && !c.materia ? `Sin licencia libre (${c.licencia}): solo se puede usar como referencia` : undefined}
                          onClick={() => elegir(c.id, role === p ? null : p)}>{PAPEL[p]}</button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Las carpetas elegidas, encima de la barra: nombre, papel y quitar. */
export function FolderChips() {
  const folders = useStore((s) => s.folders)
  const [, ready] = useState(0)
  useEffect(() => { if (folders.length && !lista.length) cargar().then(() => ready(1)) }, [folders.length])
  if (!folders.length) return null
  return (
    <div className="folder-chips">
      {folders.map((f) => (
        <span key={f.id} className={`folder-chip ${f.role}`}>
          <FolderOpen size={13} /> {lista.find((c) => c.id === f.id)?.nombre ?? f.id} · {PAPEL[f.role]}
          <button aria-label={`Quitar ${f.id}`} onClick={() => elegir(f.id, null)}><X size={12} /></button>
        </span>
      ))}
    </div>
  )
}

/** Las carpetas que abrió un turno (en el historial de la IA). */
export function TurnFolders({ carpetas }: { carpetas: CarpetaAbierta[] }) {
  return (
    <ul className="turn-folders">
      {carpetas.map((c) => (
        <li key={c.id}>
          {c.hoja ? <img src={c.hoja} alt={`Hoja de contacto de ${c.nombre}`} /> : <FolderOpen size={16} />}
          <div>
            <span className="folder-name">Carpeta abierta: {c.nombre}</span>
            <span className={`folder-badge${c.papel === 'materia_prima' ? ' free' : ''}`}>{PAPEL[c.papel]}</span>
            <p>{c.aviso}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

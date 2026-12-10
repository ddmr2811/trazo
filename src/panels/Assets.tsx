// Pestaña «Recursos» del panel izquierdo: componentes (clic: insertar una instancia en el centro de la vista)
// y variables con su valor en cada modo (claro / oscuro), más el modo activo del documento.
import { Plus, Trash2, Component, Diamond } from 'lucide-react'
import { commit, getState, useStore } from '../store.ts'
import { insertInstance } from '../commands.ts'
import { ColorField } from './Props.tsx'
import type { Variable } from '../../shared/ops.ts'

const MODE_NAME: Record<string, string> = { light: 'Claro', dark: 'Oscuro' }
export const modeName = (m: string) => MODE_NAME[m] ?? m
const TYPE_NAME = { color: 'Color', number: 'Número', string: 'Texto', boolean: 'Sí/no' } as const

function viewCenter() {
  const el = document.querySelector('.canvas')!.getBoundingClientRect()
  const c = getState().camera
  return { x: (el.width / 2 - c.x) / c.z, y: (el.height / 2 - c.y) / c.z }
}

export function Assets() {
  const doc = useStore((s) => s.doc)
  const readOnly = useStore((s) => s.embed.readOnly || s.aiBusy)
  const mains = Object.values(doc.nodes).filter((n) => n.main)
  const vars = doc.variables ?? []
  const modes = doc.modes ?? ['light', 'dark']
  const mode = doc.mode ?? modes[0]

  const setVars = (v: Variable[]) => commit({ ...getState().doc, variables: v, modes })
  const upd = (i: number, p: Partial<Variable>) => setVars(vars.map((v, j) => (j === i ? { ...v, ...p } : v)))
  const add = (type: Variable['type']) => {
    const n = vars.filter((v) => v.type === type).length + 1
    const id = `${type}-${n}-${Date.now() % 10000}`
    const def = type === 'color' ? '#2456f5' : type === 'number' ? 16 : type === 'string' ? 'Texto' : true
    setVars([...vars, { id, name: `${TYPE_NAME[type]} ${n}`, type, values: Object.fromEntries(modes.map((m) => [m, def])) }])
  }

  return (
    <div className="assets">
      <section className="section">
        <div className="section-title">Componentes</div>
        {!mains.length && <p className="hint">Selecciona un frame y pulsa Ctrl+Alt+K para crear uno.</p>}
        {mains.map((m) => (
          <button key={m.id} className="asset" disabled={readOnly} title="Insertar una instancia en el centro de la vista" onClick={() => {
            const c = viewCenter()
            insertInstance(m.id, { x: c.x - m.w / 2, y: c.y - m.h / 2 })
          }}>
            <Component size={14} /> <span>{m.name}</span>{m.variantProps && <i>{Object.values(m.variantProps).join(' · ')}</i>}
          </button>
        ))}
      </section>
      <section className="section">
        <div className="section-title">Variables</div>
        <div className="seg modes" role="radiogroup" aria-label="Modo del documento">
          {modes.map((m) => (
            <button key={m} role="radio" aria-checked={m === mode} className={m === mode ? 'on' : ''} disabled={readOnly} onClick={() => commit({ ...getState().doc, mode: m, modes })}>{modeName(m)}</button>
          ))}
        </div>
        {vars.length > 0 && (
          <div className="vars" style={{ gridTemplateColumns: `1fr repeat(${modes.length}, 1fr) auto` }}>
            <span className="vh">Nombre</span>
            {modes.map((m) => <span key={m} className="vh">{modeName(m)}</span>)}
            <span />
            {vars.map((v, i) => (
              <Row key={v.id} v={v} modes={modes} upd={(p) => upd(i, p)} del={() => setVars(vars.filter((_, j) => j !== i))} />
            ))}
          </div>
        )}
        <div className="add-vars">
          {(Object.keys(TYPE_NAME) as Variable['type'][]).map((t) => (
            <button key={t} className="btn ghost" disabled={readOnly} onClick={() => add(t)}><Plus size={13} /> {TYPE_NAME[t]}</button>
          ))}
        </div>
      </section>
    </div>
  )
}

function Row({ v, modes, upd, del }: { v: Variable; modes: string[]; upd: (p: Partial<Variable>) => void; del: () => void }) {
  const setVal = (m: string, val: string | number | boolean) => upd({ values: { ...v.values, [m]: val } })
  return (
    <>
      <label className="var-name"><Diamond size={11} /><input defaultValue={v.name} key={v.name} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={(e) => e.target.value.trim() && e.target.value !== v.name && upd({ name: e.target.value.trim() })} /></label>
      {modes.map((m) => {
        const val = v.values[m] ?? Object.values(v.values)[0]
        if (v.type === 'color') return <ColorField key={m} value={String(val)} onCommit={(c) => setVal(m, c)} />
        if (v.type === 'boolean') return <label key={m} className="check"><input type="checkbox" checked={!!val} onChange={(e) => setVal(m, e.target.checked)} /></label>
        return <input key={`${m}:${String(val)}`} className="text-in" defaultValue={String(val)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur() }}
          onBlur={(e) => { const x = v.type === 'number' ? Number(e.target.value) : e.target.value; if (x !== val && !(typeof x === 'number' && Number.isNaN(x))) setVal(m, x) }} />
      })}
      <button className="icon-btn" title="Borrar variable" aria-label="Borrar variable" onClick={del}><Trash2 size={13} /></button>
    </>
  )
}

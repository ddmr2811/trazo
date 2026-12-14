import { useEffect, useRef, useState } from 'react'
import { AlignLeft, AlignCenter, AlignRight, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, AlignHorizontalSpaceAround, AlignVerticalSpaceAround, FlipHorizontal2, FlipVertical2, ArrowRight, ArrowDown, Plus, Minus, X, Diamond, Frame, Square, Circle, Type, Image, PenTool, Component, Group, Rows3, Columns3, type LucideIcon } from 'lucide-react'
import { commit, getState, live, setState, useStore } from '../store.ts'
import { absPos, isAncestor, updateNode, type Doc, type TNode } from '../doc.ts'
import { FONTS, type Layout, type Paint, type Treat } from '../../shared/ops.ts'
import { alignSelection, combineAsVariants, createComponent, detachSelection, distributeSelection, flipSelection, insertInstance, resetOverrides, setVariant } from '../commands.ts'
import { variantOptions } from '../components.ts'
import { modeName } from './Assets.tsx'
import { keepKeys } from './TopBar.tsx'

/** Cambia una propiedad en todos los nodos seleccionados. */
function apply(patch: Partial<TNode> | ((n: TNode) => Partial<TNode>), before?: Doc) {
  const s = getState()
  let d = before ?? s.doc
  for (const id of s.selection) {
    const n = d.nodes[id]
    if (n) d = updateNode(d, id, typeof patch === 'function' ? patch(n) : patch)
  }
  return d
}

export function Props() {
  const selection = useStore((s) => s.selection)
  const n = useStore((s) => (s.selection.length ? s.doc.nodes[s.selection[0]] : undefined))
  const docName = useStore((s) => s.doc.name)
  const brand = useStore((s) => s.doc.brand)
  const aiBusy = useStore((s) => s.aiBusy)

  if (!n) {
    return (
      <div className="props" onKeyDown={keepKeys}>
        <Section title="Documento">
          <label className="field wide">
            <span>Nombre</span>
            <TextIn value={docName} maxLength={200} onCommit={(v) => commit({ ...getState().doc, name: v || 'Sin título' })} />
          </label>
        </Section>
        <Section title="Marca" fold="marca" summary={brand?.idea || undefined}>
          <label className="field wide">
            <span>Idea</span>
            <TextIn value={brand?.idea ?? ''} placeholder="La idea de la marca en una frase" onCommit={(v) => commit({ ...getState().doc, brand: { ...getState().doc.brand, idea: v.slice(0, 300) } })} />
          </label>
          <label className="field wide">
            <span>Fotos</span>
            <select value={brand?.image?.type ?? ''} onChange={(e) => {
              const d = getState().doc
              const type = e.target.value as Treat['type'] | ''
              commit({ ...d, brand: { idea: d.brand?.idea ?? '', image: type ? { ...d.brand?.image, type } : null } })
            }}>
              <option value="">Sin tratar</option>
              <option value="trama">Trama</option>
              <option value="duotono">Duotono</option>
              <option value="grano">Grano</option>
              <option value="mono">Blanco y negro</option>
            </select>
          </label>
          {brand?.simbolos && brand.simbolos.length > 1 && (
            <div className="symbols" role="group" aria-label="Símbolo de la marca">
              {brand.simbolos.map((p, i) => (
                <button key={i} className={`symbol-pick${i === (brand.simbolo ?? 0) ? ' on' : ''}`} title={`${p.objeto}${p.visto ? ` (sin contexto: ${p.visto})` : ''}`} aria-pressed={i === (brand.simbolo ?? 0)} onClick={() => pickSymbol(i)}>
                  <svg viewBox="0 0 100 100" width="40" height="40" aria-hidden="true"><path d={p.path} fillRule={p.fillRule} fill="currentColor" /></svg>
                </button>
              ))}
            </div>
          )}
          {brand?.image && brand.image.type !== 'grano' && (
            <div className="grid2">
              {(['ink', 'paper'] as const).map((k) => (
                <label key={k} className="field">
                  <span>{k === 'ink' ? 'Tinta' : 'Papel'}</span>
                  <input type="color" value={(brand.image?.[k] ?? (k === 'ink' ? '#141414' : '#f4f3ef')).slice(0, 7)} onChange={(e) => {
                    const d = getState().doc
                    commit({ ...d, brand: { idea: d.brand?.idea ?? '', image: { ...d.brand!.image!, [k]: e.target.value } } })
                  }} />
                </label>
              ))}
            </div>
          )}
        </Section>
      </div>
    )
  }

  const multi = selection.length > 1
  const set = (p: Partial<TNode>) => !aiBusy && commit(apply(p))
  const parentAbs = n.parent ? absPos(getState().doc, n.parent) : { x: 0, y: 0 }
  const parent = n.parent ? getState().doc.nodes[n.parent] : undefined
  const inLayout = !!parent?.layout
  const L = n.layout
  const stroked = n.strokeWidth > 0
  const Icon = kindIcon(n)
  const rounded = n.type !== 'ellipse' && n.type !== 'text'

  return (
    <div className="props" key={selection.join(',')} onKeyDown={keepKeys}>
      <div className="sel-head">
        <Icon size={14} strokeWidth={1.75} className="sel-icon" aria-hidden />
        {multi ? <span className="sel-name">{selection.length} capas</span>
          : <input className="sel-name" aria-label="Nombre de la capa" maxLength={80} defaultValue={n.name} key={n.name} spellCheck={false} disabled={aiBusy}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = n.name; e.currentTarget.blur() } }}
              onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v && v !== n.name) commit(updateNode(getState().doc, n.id, { name: v })); else e.currentTarget.value = n.name }} />}
        <div className="align-row" role="toolbar" aria-label="Alinear">
          {ALIGN.map((group, g) => (
            <div className="align-group" key={g}>
              {group.map(([m, I, label, kbd]) => (
                <button key={m} className="icon-btn" data-tip={label} data-kbd={kbd} aria-label={label} onClick={() => alignSelection(m)}><I size={15} /></button>
              ))}
            </div>
          ))}
          <div className="align-group">
            <button className="icon-btn" data-tip="Distribuir en horizontal" data-kbd="Alt+Mayús+H" aria-label="Distribuir en horizontal" disabled={selection.length < 3} onClick={() => distributeSelection('x')}><AlignHorizontalSpaceAround size={15} /></button>
            <button className="icon-btn" data-tip="Distribuir en vertical" data-kbd="Alt+Mayús+V" aria-label="Distribuir en vertical" disabled={selection.length < 3} onClick={() => distributeSelection('y')}><AlignVerticalSpaceAround size={15} /></button>
          </div>
        </div>
      </div>
      <section className="section geometry" aria-label="Posición y tamaño">
        <div className="grid2">
          {!multi && <Num label="X" value={n.x + parentAbs.x} onLive={(v, b) => live(apply({ x: v - parentAbs.x }, b))} onCommit={(v, b) => commit(apply({ x: v - parentAbs.x }, b), b)} />}
          {!multi && <Num label="Y" value={n.y + parentAbs.y} onLive={(v, b) => live(apply({ y: v - parentAbs.y }, b))} onCommit={(v, b) => commit(apply({ y: v - parentAbs.y }, b), b)} />}
          <Num label="An" title="Ancho" value={n.w} min={1} onLive={(v, b) => live(apply({ w: v }, b))} onCommit={(v, b) => commit(apply({ w: v }, b), b)} />
          <Num label="Al" title="Alto" value={n.h} min={1} onLive={(v, b) => live(apply({ h: v }, b))} onCommit={(v, b) => commit(apply({ h: v }, b), b)} />
          <Num label="Giro" value={n.rotation ?? 0} min={-360} max={360} suffix="°" onLive={(v, b) => live(apply({ rotation: v }, b))} onCommit={(v, b) => commit(apply({ rotation: v }, b), b)} />
          {rounded && (
            <Num label="Radio" value={n.radius} min={0} onLive={(v, b) => live(apply({ radius: v }, b))} onCommit={(v, b) => commit(apply({ radius: v }, b), b)} />
          )}
          <Num label="Opac." title="Opacidad" value={Math.round(n.opacity * 100)} min={0} max={100} suffix="%"
            onLive={(v, b) => live(apply({ opacity: v / 100 }, b))} onCommit={(v, b) => commit(apply({ opacity: v / 100 }, b), b)} />
          <div className={`seg two${rounded ? '' : ' span'}`} role="group" aria-label="Voltear">
            <button className={n.flipX ? 'on' : ''} aria-pressed={!!n.flipX} aria-label="Voltear en horizontal" data-tip="Voltear en horizontal" data-kbd="Mayús+H" onClick={() => flipSelection('x')}><FlipHorizontal2 size={15} /></button>
            <button className={n.flipY ? 'on' : ''} aria-pressed={!!n.flipY} aria-label="Voltear en vertical" data-tip="Voltear en vertical" data-kbd="Mayús+V" onClick={() => flipSelection('y')}><FlipVertical2 size={15} /></button>
          </div>
        </div>
        {(inLayout || L || n.type === 'text') && (
          <div className="grid2">
            {(['sizeW', 'sizeH'] as const).map((k) => (
              <label key={k} className="field">
                <span>{k === 'sizeW' ? 'Ancho' : 'Alto'}</span>
                <select value={n[k] ?? 'fixed'} onChange={(e) => set({ [k]: e.target.value as TNode['sizeW'] })}>
                  <option value="fixed">Fijo</option>
                  {(L || n.type === 'text') && <option value="hug">Ajustar</option>}
                  {inLayout && <option value="fill">Rellenar</option>}
                </select>
              </label>
            ))}
          </div>
        )}
        {n.type === 'frame' && (
          <label className="check">
            <input type="checkbox" checked={n.clip} onChange={(e) => set({ clip: e.target.checked })} />
            Recortar contenido
          </label>
        )}
      </section>

      {(n.type === 'frame' || multi) && <ComponentSection n={n} multi={multi} />}

      {n.type === 'frame' && !multi && (
        L ? (
          <Section title="Auto layout" fold="layout" summary={`${L.dir === 'row' ? 'Fila' : 'Columna'} · ${L.gap}`}
            action={<SectionAction icon={Minus} label="Quitar auto layout" onClick={() => set({ layout: null, sizeW: 'fixed', sizeH: 'fixed' })} />}>
            <LayoutFields L={L} set={(l) => set({ layout: { ...L, ...l } })} />
          </Section>
        ) : (
          <Section title="Auto layout" action={<SectionAction icon={Plus} label="Añadir auto layout" kbd="Mayús+A"
            onClick={() => set({ layout: { dir: 'column', gap: 16, pad: [16, 16, 16, 16], align: 'start', justify: 'start' } })} />} />
        )
      )}

      {n.type === 'text' && (
        <Section title="Texto" fold="texto" summary={`${n.fontFamily} · ${fmt(n.fontSize)} · ${n.fontWeight}`}>
          <select className="select" aria-label="Fuente" value={n.fontFamily} onChange={(e) => set({ fontFamily: e.target.value as TNode['fontFamily'] })}>
            {FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
          <div className="grid2">
            <Num label="Tamaño" value={n.fontSize} min={4} onLive={(v, b) => live(apply({ fontSize: v }, b))} onCommit={(v, b) => commit(apply({ fontSize: v }, b), b)} />
            <label className="field">
              <span>Peso</span>
              <select value={n.fontWeight} onChange={(e) => set({ fontWeight: Number(e.target.value) })}>
                {[300, 400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </label>
            <Num label="Interl." title="Interlineado" value={n.lineHeight} step={0.05} min={0.6} onLive={(v, b) => live(apply({ lineHeight: v }, b))} onCommit={(v, b) => commit(apply({ lineHeight: v }, b), b)} />
            <Num label="Espac." title="Espaciado entre letras" value={n.letterSpacing} step={0.1} onLive={(v, b) => live(apply({ letterSpacing: v }, b))} onCommit={(v, b) => commit(apply({ letterSpacing: v }, b), b)} />
          </div>
          <div className="seg" role="group" aria-label="Alinear texto">
            {(['left', 'center', 'right'] as const).map((a) => {
              const I = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight
              const label = a === 'left' ? 'Texto a la izquierda' : a === 'center' ? 'Texto centrado' : 'Texto a la derecha'
              return (
                <button key={a} className={n.align === a ? 'on' : ''} aria-pressed={n.align === a} aria-label={label} data-tip={label} onClick={() => set({ align: a })}>
                  <I size={15} />
                </button>
              )
            })}
          </div>
        </Section>
      )}

      <Section title={n.type === 'text' ? 'Color' : 'Relleno'} fold="relleno" summary={<Swatch value={n.fill} more={n.fills?.length} />}
        action={n.type !== 'text' ? <SectionAction icon={Plus} label="Añadir degradado" onClick={() => set({ fills: [...(n.fills ?? []), { type: 'linear', from: '#2456f5', to: '#2456f500', angle: 180 }] })} /> : undefined}>
        <ColorField value={n.fill} onCommit={(v) => set({ fill: v })} />
        <Bind n={n} prop="fill" type="color" />
        {n.type === 'text' && <Bind n={n} prop="text" type="string" />}
        {n.type !== 'text' && !!n.fills?.length && <Fills fills={n.fills} set={(fills) => set({ fills })} />}
      </Section>

      {n.type !== 'text' && (
        stroked ? (
          <Section title="Borde" fold="borde" summary={<Swatch value={n.stroke} extra={`${fmt(n.strokeWidth)} px`} />}
            action={<SectionAction icon={Minus} label="Quitar borde" onClick={() => set({ strokeWidth: 0 })} />}>
            <div className="grid2">
              <ColorField value={n.stroke} onCommit={(v) => set({ stroke: v, strokeWidth: n.strokeWidth || 1 })} />
              <Num label="Grosor" value={n.strokeWidth} min={0} onLive={(v, b) => live(apply({ strokeWidth: v }, b))} onCommit={(v, b) => commit(apply({ strokeWidth: v }, b), b)} />
            </div>
          </Section>
        ) : (
          <Section title="Borde" action={<SectionAction icon={Plus} label="Añadir borde"
            onClick={() => set({ strokeWidth: 1, stroke: !n.stroke || n.stroke === 'transparent' ? '#000000' : n.stroke })} />} />
        )
      )}

      {n.shadow ? (
        <Section title="Sombra" fold="sombra" summary={<Swatch value={n.shadow.color} extra={`${fmt(n.shadow.x)} ${fmt(n.shadow.y)} ${fmt(n.shadow.blur)}`} />}
          action={<SectionAction icon={Minus} label="Quitar sombra" onClick={() => set({ shadow: null })} />}>
          <div className="grid2">
            <Num label="X" value={n.shadow.x} onCommit={(v) => set({ shadow: { ...n.shadow!, x: v } })} />
            <Num label="Y" value={n.shadow.y} onCommit={(v) => set({ shadow: { ...n.shadow!, y: v } })} />
            <Num label="Desen." title="Desenfoque" value={n.shadow.blur} min={0} onCommit={(v) => set({ shadow: { ...n.shadow!, blur: v } })} />
            <ColorField value={n.shadow.color} onCommit={(v) => set({ shadow: { ...n.shadow!, color: v } })} />
          </div>
        </Section>
      ) : (
        <Section title="Sombra" action={<SectionAction icon={Plus} label="Añadir sombra" onClick={() => set({ shadow: { x: 0, y: 8, blur: 24, color: '#00000033' } })} />} />
      )}

      {n.type === 'image' && (
        <Section title="Imagen" fold="imagen" summary={n.credit?.source ?? (n.src.startsWith('data:') ? 'Pegada' : hostOf(n.src))}>
          <TextIn value={n.src.startsWith('data:') ? (n.credit ? `(incrustada, de ${n.credit.source})` : '(imagen pegada)') : n.src} placeholder="https://…" onCommit={(v) => v.startsWith('https://') && set({ src: v, credit: undefined })} />
          {brand?.image && (
            <label className="check"><input type="checkbox" checked={!!n.rawImage} onChange={(e) => set({ rawImage: e.target.checked || undefined })} /> Sin el tratamiento de la marca</label>
          )}
          {n.credit && (
            <p className="credit">
              Foto de <a href={n.credit.authorLink ?? n.credit.link} target="_blank" rel="noreferrer">{n.credit.author}</a> en{' '}
              <a href={n.credit.link} target="_blank" rel="noreferrer">{n.credit.source}</a> · {n.credit.license}
            </p>
          )}
        </Section>
      )}
    </div>
  )
}

const ALIGN = [
  [['left', AlignStartVertical, 'Alinear a la izquierda', 'Alt+A'], ['hcenter', AlignCenterVertical, 'Centrar en horizontal', 'Alt+H'], ['right', AlignEndVertical, 'Alinear a la derecha', 'Alt+D']],
  [['top', AlignStartHorizontal, 'Alinear arriba', 'Alt+W'], ['vcenter', AlignCenterHorizontal, 'Centrar en vertical', 'Alt+V'], ['bottom', AlignEndHorizontal, 'Alinear abajo', 'Alt+S']],
] as const

const TYPE_ICON = { frame: Frame, rect: Square, ellipse: Circle, text: Type, image: Image, path: PenTool }
const kindIcon = (n: TNode) => (n.main ? Component : n.instanceOf ? Diamond : n.group ? Group : n.layout ? (n.layout.dir === 'row' ? Columns3 : Rows3) : TYPE_ICON[n.type])
const hostOf = (src: string) => { try { return new URL(src).hostname } catch { return '' } }

/** Muestra de color con su valor, para el resumen de una sección plegada. */
function Swatch({ value, extra, more }: { value: string; extra?: string; more?: number }) {
  return <>
    <i className="sum-swatch" style={{ background: value }} />
    <span>{value === 'transparent' ? 'Sin color' : value.replace('#', '').toUpperCase()}</span>
    {extra && <span>{extra}</span>}
    {!!more && <span>+{more}</span>}
  </>
}


/** Atar una propiedad a una variable (o desatarla). Solo aparece si hay variables de ese tipo. */
function Bind({ n, prop, type }: { n: TNode; prop: string; type: 'color' | 'number' | 'string' | 'boolean' }) {
  const vars = (useStore((s) => s.doc.variables) ?? []).filter((v) => v.type === type)
  if (!vars.length) return null
  const cur = n.bind?.[prop] ?? ''
  return (
    <label className="bind" title="Variable">
      <Diamond size={12} />
      <select value={cur} onChange={(e) => {
        const bind = { ...(n.bind ?? {}) }
        if (e.target.value) bind[prop] = e.target.value
        else delete bind[prop]
        commit(apply({ bind }))
      }}>
        <option value="">{type === 'string' ? 'Texto sin variable' : 'Sin variable'}</option>
        {vars.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
    </label>
  )
}

/** Componente principal, instancia (variantes, separar, restablecer) o crear uno; modo de variables del frame. */
function ComponentSection({ n, multi }: { n: TNode; multi: boolean }) {
  const doc = useStore((s) => s.doc)
  const mainsSel = useStore((s) => s.selection.filter((i) => s.doc.nodes[i]?.main).length)
  if (multi) return mainsSel >= 2 ? <Section title="Componente"><button className="btn ghost" onClick={combineAsVariants}>Combinar como variantes</button></Section> : null
  const plain = !n.main && !n.instanceOf
  const M = n.instanceOf ? doc.nodes[n.instanceOf] : undefined
  const opts = M ? variantOptions(doc, M.id) : n.main ? variantOptions(doc, n.id) : null
  const inMain = !n.main && !n.instanceOf && Object.values(doc.nodes).some((m) => m.main && isAncestor(doc, m.id, n.id))
  const hasVars = !!doc.variables?.length
  const create = <SectionAction icon={Plus} label="Crear componente" kbd="Ctrl+Alt+K" onClick={createComponent} />
  if (plain && !inMain && !hasVars) return <Section title="Componente" action={create} />
  return (
    <Section title="Componente" fold="componente" action={plain ? create : undefined}
      summary={n.instanceOf ? M?.name ?? 'Sin principal' : n.main ? 'Principal' : undefined}>
      {n.instanceOf ? (
        <>
          <p className="comp-info">Instancia de <b>{M?.name ?? 'un componente que ya no existe'}</b></p>
          {opts && M && Object.entries(opts.props).map(([k, vals]) => (
            <label key={k} className="field wide"><span>{k}</span>
              <select value={M.variantProps?.[k] ?? ''} onChange={(e) => setVariant(n.id, k, e.target.value)}>{vals.map((v) => <option key={v}>{v}</option>)}</select>
            </label>
          ))}
          <div className="grid2">
            <button className="btn ghost" disabled={!M} onClick={() => M && setState({ selection: [M.id] })}>Ir al principal</button>
            <button className="btn ghost" disabled={!Object.keys(n.overrides ?? {}).length} onClick={() => resetOverrides(n.id)}>Restablecer</button>
          </div>
          <button className="btn ghost" onClick={detachSelection}>Separar instancia <kbd>Ctrl+Alt+B</kbd></button>
        </>
      ) : n.main ? (
        <>
          <p className="comp-info"><b>Componente principal</b>{opts ? ' de un conjunto de variantes' : ''}</p>
          {opts && Object.entries(n.variantProps ?? {}).map(([k, v]) => (
            <label key={k} className="field wide"><span>{k}</span>
              <input className="text-in" defaultValue={v} key={v} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur() }}
                onBlur={(e) => e.target.value.trim() && e.target.value !== v && commit(updateNode(getState().doc, n.id, { variantProps: { ...n.variantProps, [k]: e.target.value.trim() } }))} />
            </label>
          ))}
          <button className="btn ghost" onClick={() => insertInstance(n.id)}>Insertar instancia</button>
        </>
      ) : (
        <>
          {inMain && (
            <label className="check"><input type="checkbox" checked={!!n.slot} onChange={(e) => commit(updateNode(getState().doc, n.id, { slot: e.target.checked }))} /> Slot: cada instancia pone aquí su contenido</label>
          )}
        </>
      )}
      {hasVars && (
        <label className="field wide"><span>Modo</span>
          <select value={n.themeMode ?? ''} onChange={(e) => commit(updateNode(getState().doc, n.id, { themeMode: e.target.value || undefined }))}>
            <option value="">Del documento</option>
            {(doc.modes ?? ['light', 'dark']).map((m) => <option key={m} value={m}>{modeName(m)}</option>)}
          </select>
        </label>
      )}
    </Section>
  )
}

function LayoutFields({ L, set }: { L: Layout; set: (l: Partial<Layout>) => void }) {
  const row = L.dir === 'row'
  return (
    <>
      <div className="grid2">
        <div className="seg">
          <button className={row ? 'on' : ''} aria-pressed={row} aria-label="En fila" data-tip="En fila" onClick={() => set({ dir: 'row' })}><ArrowRight size={15} /></button>
          <button className={!row ? 'on' : ''} aria-pressed={!row} aria-label="En columna" data-tip="En columna" onClick={() => set({ dir: 'column' })}><ArrowDown size={15} /></button>
        </div>
        <Num label="Hueco" value={L.gap} min={0} onCommit={(v) => set({ gap: v })} />
        <Num label="Marg. H" value={L.pad[1]} min={0} onCommit={(v) => set({ pad: [L.pad[0], v, L.pad[2], v] })} />
        <Num label="Marg. V" value={L.pad[0]} min={0} onCommit={(v) => set({ pad: [v, L.pad[1], v, L.pad[3]] })} />
        <label className="field">
          <span>Alinear</span>
          <select value={L.align} onChange={(e) => set({ align: e.target.value as Layout['align'] })}>
            <option value="start">{row ? 'Arriba' : 'Izquierda'}</option><option value="center">Centro</option>
            <option value="end">{row ? 'Abajo' : 'Derecha'}</option><option value="stretch">Estirar</option>
          </select>
        </label>
        <label className="field">
          <span>Reparto</span>
          <select value={L.justify} onChange={(e) => set({ justify: e.target.value as Layout['justify'] })}>
            <option value="start">Al principio</option><option value="center">Al centro</option>
            <option value="end">Al final</option><option value="between">Separados</option>
          </select>
        </label>
      </div>
    </>
  )
}

function Fills({ fills, set }: { fills: Paint[]; set: (f: Paint[]) => void }) {
  const upd = (i: number, p: Partial<Paint>) => set(fills.map((f, j) => (j === i ? { ...f, ...p } : f)))
  return (
    <div className="fills">
      {fills.map((f, i) => (
        <div key={i} className="fill-row">
          <select value={f.type} onChange={(e) => upd(i, { type: e.target.value as Paint['type'] })} aria-label="Tipo de relleno">
            <option value="linear">Lineal</option><option value="radial">Radial</option><option value="solid">Sólido</option>
          </select>
          <ColorField value={f.from} onCommit={(v) => upd(i, { from: v })} />
          {f.type !== 'solid' && <ColorField value={f.to ?? f.from} onCommit={(v) => upd(i, { to: v })} />}
          {f.type === 'linear' && <Num label="°" value={f.angle ?? 180} min={-360} max={360} onCommit={(v) => upd(i, { angle: v })} />}
          <button className="icon-btn" data-tip="Quitar degradado" aria-label="Quitar relleno" onClick={() => set(fills.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
    </div>
  )
}

// Secciones plegadas, recordadas en este navegador.
const FOLD_KEY = 'trazo.inspector.plegadas'
function savedSections(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter(key => typeof key === 'string') : []
  } catch { return [] }
}
const folded = new Set(savedSections())

/** Sección del inspector. Con `fold` se pliega desde su cabecera y, plegada, enseña un resumen de sus valores;
 * `action` añade o quita la propiedad (Figma: +/−). Sin hijos queda solo la cabecera. */
function Section({ title, children, fold, summary, action }: { title: string; children?: React.ReactNode; fold?: string; summary?: React.ReactNode; action?: React.ReactNode }) {
  const [open, setOpen] = useState(() => !fold || !folded.has(fold))
  const body = fold ? `sec-${fold}` : undefined
  const toggle = () => {
    if (!fold) return
    open ? folded.add(fold) : folded.delete(fold)
    try { localStorage.setItem(FOLD_KEY, JSON.stringify([...folded])) } catch { /* sin almacenamiento: solo en esta sesión */ }
    setOpen(!open)
  }
  const shown = !!children && open
  return (
    <section className={`section${children ? '' : ' empty'}${fold && !open ? ' folded' : ''}`} aria-label={title}>
      <div className="section-head">
        {fold && children ? (
          <button className="section-toggle" aria-expanded={open} aria-controls={shown ? body : undefined} data-tip={open ? 'Plegar' : 'Desplegar'} onClick={toggle}>
            <span className="section-title">{title}</span>
            {!open && summary && <span className="section-sum">{summary}</span>}
          </button>
        ) : <h3 className="section-title">{title}</h3>}
        {action}
      </div>
      {shown && <div className="section-body" id={body}>{children}</div>}
    </section>
  )
}

function SectionAction({ icon: I, label, kbd, onClick }: { icon: LucideIcon; label: string; kbd?: string; onClick: () => void }) {
  const busy = useStore((s) => s.aiBusy)
  return <button className="icon-btn section-act" aria-label={label} data-tip={label} data-kbd={kbd} disabled={busy} onClick={onClick}><I size={15} /></button>
}

function TextIn({ value, onCommit, placeholder, maxLength }: { value: string; onCommit: (v: string) => void; placeholder?: string; maxLength?: number }) {
  return (
    <input className="text-in" defaultValue={value} key={value} placeholder={placeholder} maxLength={maxLength} spellCheck={false}
      onBlur={(e) => e.currentTarget.value !== value && onCommit(e.currentTarget.value.trim())}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  )
}

/** Campo numérico: escribir, flechas, o arrastrar la etiqueta para ajustar (como en Figma). */
function Num({ label, title, value, onCommit, onLive, min, max, step = 1, suffix }: {
  label: string; title?: string; value: number; min?: number; max?: number; step?: number; suffix?: string
  onCommit: (v: number, before: Doc) => void; onLive?: (v: number, before: Doc) => void
}) {
  const [text, setText] = useState(fmt(value))
  useEffect(() => {
    setText(fmt(value))
  }, [value])
  const scrub = useRef<{ x: number; v: number; before: Doc } | null>(null)
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))
  const done = (v: number) => {
    if (!Number.isFinite(v)) return setText(fmt(value))
    v = clamp(v)
    if (v !== value) onCommit(v, getState().doc)
    else setText(fmt(value))
  }
  return (
    <label className="field">
      <span
        className="scrub"
        title={title ? `${title}: arrastra para ajustar` : undefined}
        onPointerDown={(e) => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          scrub.current = { x: e.clientX, v: value, before: getState().doc }
        }}
        onPointerMove={(e) => {
          const s = scrub.current
          if (!s) return
          const v = clamp(Math.round((s.v + ((e.clientX - s.x) * step) * (e.shiftKey ? 10 : 1)) * 100) / 100)
          setText(fmt(v))
          onLive?.(v, s.before)
        }}
        onPointerUp={(e) => {
          const s = scrub.current
          scrub.current = null
          if (!s) return
          const v = clamp(Math.round((s.v + ((e.clientX - s.x) * step) * (e.shiftKey ? 10 : 1)) * 100) / 100)
          if (v !== s.v) onCommit(v, s.before)
        }}
      >
        {label}
      </span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => done(parseFloat(text.replace(',', '.')))}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const v = clamp((parseFloat(text) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))
            setText(fmt(v))
            onCommit(Math.round(v * 100) / 100, getState().doc)
          }
        }}
      />
      {suffix && <i className="suffix">{suffix}</i>}
    </label>
  )
}
const fmt = (v: number) => String(Math.round(v * 100) / 100)

export function ColorField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const hex6 = toHex6(value)
  return (
    <div className="color-field">
      <label className="swatch" style={{ background: value }}>
        <input type="color" value={hex6} onChange={(e) => onCommit(e.target.value + alphaOf(value))} />
      </label>
      <input className="hex" defaultValue={value.replace('#', '').toUpperCase()} key={value} spellCheck={false}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const v = e.currentTarget.value.trim().replace(/^#/, '')
          if (v.toLowerCase() === 'transparent') return onCommit('transparent')
          if (/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) && '#' + v.toLowerCase() !== value.toLowerCase()) onCommit('#' + v.toLowerCase())
          else e.currentTarget.value = value.replace('#', '').toUpperCase()
        }} />
    </div>
  )
}

function toHex6(c: string) {
  if (c === 'transparent') return '#000000'
  let h = c.replace('#', '')
  if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map((x) => x + x).join('')
  return '#' + h.slice(0, 6).toLowerCase()
}
function alphaOf(c: string) {
  const h = c.replace('#', '')
  if (h.length === 8) return h.slice(6)
  if (h.length === 4) return h[3] + h[3]
  return ''
}

/** Cambia el símbolo de la marca por otra de sus propuestas en todo el documento (cada trazado que era el elegido). */
function pickSymbol(i: number) {
  const d = getState().doc
  const b = d.brand
  if (!b?.simbolos?.[i] || getState().aiBusy) return
  const old = b.simbolos[b.simbolo ?? 0]
  const next = b.simbolos[i]
  const nodes = Object.fromEntries(Object.entries(d.nodes).map(([k, n]) => [k, n.type === 'path' && n.path === old.path ? { ...n, path: next.path, fillRule: next.fillRule } : n]))
  commit({ ...d, nodes, brand: { ...b, simbolo: i } })
}

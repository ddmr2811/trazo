import { useStore } from '../store.ts'
import { shownBounds, useFrame } from '../overrides.ts'
import { canVary, variantsOf, type Doc } from '../doc.ts'
import { keepVariant, runVariants } from '../agent/runner.ts'
import type { Handle } from './Canvas.tsx'
import { vis } from '../agent/visual.ts'
import { worldSubs } from '../vector.ts'

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const CURSORS: Record<Handle, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' }

function screenBox(doc: Doc, id: string, c: { x: number; y: number; z: number }) {
  const b = shownBounds(doc, id)
  return { x: b.x * c.z + c.x, y: b.y * c.z + c.y, w: b.w * c.z, h: b.h * c.z, ww: b.w, wh: b.h }
}

export function Overlay() {
  useFrame()
  const doc = useStore((s) => s.doc)
  const c = useStore((s) => s.camera)
  const selection = useStore((s) => s.selection)
  const hover = useStore((s) => s.hover)
  const highlight = useStore((s) => s.highlight)
  const guides = useStore((s) => s.guides)
  const marquee = useStore((s) => s.marquee)
  const editing = useStore((s) => s.editingText)
  const aiBusy = useStore((s) => s.aiBusy)
  const editingPath = useStore((s) => s.editingPath)
  const readOnly = useStore((s) => s.embed.readOnly)
  const tools = !aiBusy && !readOnly

  const sel = selection.filter((id) => doc.nodes[id] && !doc.nodes[id].hidden)
  const single = sel.length === 1 && !editing && !editingPath ? screenBox(doc, sel[0], c) : null
  const varies = !!single && !aiBusy && !readOnly && canVary(doc, sel[0])
  const frames = doc.root.filter((id) => doc.nodes[id]?.type === 'frame' && !doc.nodes[id].hidden).map((id) => ({ id, b: screenBox(doc, id, c) }))

  return (
    <div className="overlay">
      {frames.map(({ id, b }) => {
        const n = doc.nodes[id]
        // Variante: letra delante y «Quedarme con esta». Original con variantes: «Quedarme con el original».
        const keep = tools && b.w > 200 && (n.variant ? 'Quedarme con esta' : variantsOf(doc, id).length ? 'Quedarme con el original' : null)
        const reserve = keep ? 170 : varies && sel[0] === id ? 92 : 0
        const width = Math.min(b.w - reserve, n.name.length * 7 + (n.variant ? 26 : 0))
        // La etiqueta no se monta sobre otro frame: si no cabe encima del suyo, se omite.
        const clash = b.w - reserve < 28 || frames.some((o) => o.id !== id && o.b.x < b.x + width && o.b.x + o.b.w > b.x && o.b.y < b.y - 2 && o.b.y + o.b.h > b.y - 22)
        return (
          <div key={id}>
            {!clash && <div data-node={id} className={`frame-title${selection.includes(id) ? ' on' : ''}${n.variant ? ' variant' : ''}${n.main || n.set ? ' main' : n.instanceOf ? ' inst' : ''}`}
              style={{ left: b.x, top: b.y - 22, maxWidth: Math.max(40, b.w - reserve) }}>
              {n.variant && <span className="variant-tag">{n.variant.label}</span>}
              {n.name}
            </div>}
            {keep && <OverlayButton x={b.x + b.w} y={b.y - 26} onClick={() => keepVariant(id)}>{keep}</OverlayButton>}
          </div>
        )
      })}

      {hover && !selection.includes(hover) && doc.nodes[hover] && <Box b={screenBox(doc, hover, c)} cls="hover" />}
      {highlight && doc.nodes[highlight] && <Box b={screenBox(doc, highlight, c)} cls="highlight" />}
      {sel.map((id) => <Box key={id} b={screenBox(doc, id, c)} cls="sel" rot={doc.nodes[id].rotation} />)}

      {single && !aiBusy && (
        <>
          <div data-handle="rot" className="handle rot" title="Girar (Mayús: de 15 en 15)" style={{ left: single.x + single.w / 2, top: single.y - 22 }} />
          {HANDLES.map((h) => {
            const x = single.x + (h.includes('w') ? 0 : h.includes('e') ? single.w : single.w / 2)
            const y = single.y + (h.includes('n') ? 0 : h.includes('s') ? single.h : single.h / 2)
            if ((h === 'n' || h === 's') && single.w < 24) return null
            if ((h === 'e' || h === 'w') && single.h < 24) return null
            return <div key={h} data-handle={h} className="handle" style={{ left: x, top: y, cursor: CURSORS[h] }} />
          })}
          <div className="size-tag" style={{ left: single.x + single.w / 2, top: single.y + single.h + 8 }}>
            {Math.round(single.ww)} × {Math.round(single.wh)}
          </div>
          {varies && (
            <OverlayButton x={single.x + single.w} y={single.y - 26} title="Tres versiones de este frame, a la vez" onClick={() => runVariants(sel[0])}>Variantes</OverlayButton>
          )}
        </>
      )}

      {guides.map((g, i) =>
        g.axis === 'x' ? (
          <div key={i} className="guide" style={{ left: g.at * c.z + c.x, top: g.from * c.z + c.y, width: 1, height: (g.to - g.from) * c.z }} />
        ) : (
          <div key={i} className="guide" style={{ top: g.at * c.z + c.y, left: g.from * c.z + c.x, height: 1, width: (g.to - g.from) * c.z }} />
        ),
      )}
      <PenLayer c={c} />
      {editingPath && doc.nodes[editingPath] && <PathPoints doc={doc} id={editingPath} c={c} />}
      <AgentLayer doc={doc} c={c} />
      {marquee && (
        <div className="marquee" style={{ left: marquee.x * c.z + c.x, top: marquee.y * c.z + c.y, width: marquee.w * c.z, height: marquee.h * c.z }} />
      )}
    </div>
  )
}

/** Lo que lleva puesto la pluma, con la línea hasta el puntero. */
function PenLayer({ c }: { c: { x: number; y: number; z: number } }) {
  const pen = useStore((s) => s.pen)
  if (!pen?.pts.length) return null
  const S = (p: { x: number; y: number }) => `${p.x * c.z + c.x} ${p.y * c.z + c.y}`
  const p = pen.pts
  let d = `M${S(p[0])}`
  for (let i = 1; i < p.length; i++) d += `C${S(p[i - 1].out ?? p[i - 1])} ${S(p[i].in ?? p[i])} ${S(p[i])}`
  const last = p[p.length - 1]
  const rubber = pen.cursor ? `M${S(last)}${last.out ? `Q${S(last.out)} ${S(pen.cursor)}` : `L${S(pen.cursor)}`}` : ''
  return (
    <svg className="pen-layer" width="100%" height="100%">
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
      <path d={rubber} fill="none" stroke="var(--accent)" strokeWidth={1} strokeDasharray="4 3" />
      {p.map((q, i) => (
        <g key={i}>
          {q.out && <line x1={q.in!.x * c.z + c.x} y1={q.in!.y * c.z + c.y} x2={q.out.x * c.z + c.x} y2={q.out.y * c.z + c.y} stroke="var(--accent)" strokeWidth={1} />}
          <rect x={q.x * c.z + c.x - 4} y={q.y * c.z + c.y - 4} width={8} height={8} fill={i === 0 ? 'var(--accent)' : '#fff'} stroke="var(--accent)" strokeWidth={1.5} />
        </g>
      ))}
    </svg>
  )
}

/** Puntos y tiradores del trazado que se edita (doble clic en un trazado, Esc para salir). */
function PathPoints({ doc, id, c }: { doc: Doc; id: string; c: { x: number; y: number; z: number } }) {
  const subs = worldSubs(doc, id)
  const X = (p: { x: number; y: number }) => ({ x: p.x * c.z + c.x, y: p.y * c.z + c.y })
  const items: React.ReactNode[] = []
  subs.forEach((sub, si) => {
    const a0 = X(sub.start)
    items.push(<div key={`${si}:s`} data-pathpt={`${si}:-1:a`} className="path-pt" style={{ left: a0.x, top: a0.y }} />)
    sub.segs.forEach((g, i) => {
      const to = X(g.to), c1 = X(g.c1), c2 = X(g.c2)
      const from = X(i ? sub.segs[i - 1].to : sub.start)
      if (!g.line) {
        items.push(<svg key={`${si}:${i}:l`} className="pen-layer"><line x1={from.x} y1={from.y} x2={c1.x} y2={c1.y} stroke="var(--accent)" /><line x1={to.x} y1={to.y} x2={c2.x} y2={c2.y} stroke="var(--accent)" /></svg>)
        items.push(<div key={`${si}:${i}:c1`} data-pathpt={`${si}:${i}:c1`} className="path-ctl" style={{ left: c1.x, top: c1.y }} />)
        items.push(<div key={`${si}:${i}:c2`} data-pathpt={`${si}:${i}:c2`} className="path-ctl" style={{ left: c2.x, top: c2.y }} />)
      }
      if (!(sub.closed && i === sub.segs.length - 1)) items.push(<div key={`${si}:${i}:a`} data-pathpt={`${si}:${i}:a`} className="path-pt" style={{ left: to.x, top: to.y }} />)
    })
  })
  return <>{items}</>
}

function OverlayButton({ x, y, title, onClick, children }: { x: number; y: number; title?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className="overlay-btn" style={{ left: x, top: y }} title={title} onPointerDown={(e) => e.stopPropagation()} onClick={onClick}>
      {children}
    </button>
  )
}

function Box({ b, cls, rot }: { b: { x: number; y: number; w: number; h: number }; cls: string; rot?: number }) {
  return <div className={`box ${cls}`} style={{ left: b.x, top: b.y, width: b.w, height: b.h, transform: rot ? `rotate(${rot}deg)` : undefined }} />
}

/** Cursores de Claude (uno, o uno por variante), sus recuadros y los halos de lo recién cambiado. */
function AgentLayer({ doc, c }: { doc: Doc; c: { x: number; y: number; z: number } }) {
  return (
    <>
      {vis.halos.map((h, i) => {
        const b = h.id && doc.nodes[h.id] ? screenBox(doc, h.id, c) : { x: h.rect.x * c.z + c.x, y: h.rect.y * c.z + c.y, w: h.rect.w * c.z, h: h.rect.h * c.z }
        const grow = h.kind === 'ring' ? 6 * h.p : 0
        const alpha = h.kind === 'ring' ? 0.6 * (1 - h.p) : h.kind === 'ghost' ? 1 - h.p : h.p < 0.75 ? 1 : (1 - h.p) * 4
        return (
          <div key={i} className={`halo ${h.kind}`}
            style={{ left: b.x - grow, top: b.y - grow, width: b.w + grow * 2, height: b.h + grow * 2, opacity: alpha }} />
        )
      })}
      {vis.agents.map((a, i) => {
        const box = a.boxId && doc.nodes[a.boxId] ? screenBox(doc, a.boxId, c) : null
        return box && (
          <div key={i} className="agent-box" style={{ left: box.x, top: box.y, width: box.w, height: box.h, opacity: a.boxAlpha, transform: `scale(${1.02 - 0.02 * a.boxAlpha})` }}>
            <span className="agent-tag">{a.boxTag}</span>
          </div>
        )
      })}
      {vis.agents.map((a, i) => {
        const cur = a.cursor
        return cur.alpha > 0 && (
          <div key={i} className="agent-cursor" style={{ transform: `translate(${cur.x * c.z + c.x}px, ${cur.y * c.z + c.y}px)`, opacity: cur.alpha }}>
            <svg width="22" height="24" viewBox="0 0 22 24" aria-hidden>
              <path d="M2 1.5 L19.5 11 L11.2 12.6 L7.4 21.5 Z" fill="var(--accent)" stroke="#0b0c0e" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
            <div className="agent-label"><b>{a.name}</b>{cur.verb && <span>{cur.verb}</span>}</div>
          </div>
        )
      })}
    </>
  )
}

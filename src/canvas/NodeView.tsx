import { memo, useEffect, useRef, type CSSProperties } from 'react'
import { getState, commit, setState, useStore } from '../store.ts'
import { useOverride } from '../overrides.ts'
import { updateNode, type TNode } from '../doc.ts'
import { dotsCss, modeOf, nodeTransform, paintCss, panelOff } from '../paint.ts'
import { imgUrl } from '../treat.ts'
import { mixOklab, withAlpha } from '../../shared/color.ts'
import { controlBox, glassStyle } from '../glass.ts'

export { dotsCss, nodeTransform, paintCss }

export const FONT_CSS: Record<string, string> = {
  Geist: "'Geist Variable', system-ui, sans-serif",
  Newsreader: "'Newsreader Variable', Georgia, serif",
  'Geist Mono': "'Geist Mono Variable', ui-monospace, monospace",
  'Hanken Grotesk': "'Hanken Grotesk', system-ui, sans-serif",
  'Doto Trazo': "'Doto Trazo', ui-monospace, monospace",
  'Instrument Sans': "'Instrument Sans Variable', system-ui, sans-serif",
  'Host Grotesk': "'Host Grotesk Variable', system-ui, sans-serif",
  'Schibsted Grotesk': "'Schibsted Grotesk Variable', system-ui, sans-serif",
  'Funnel Display': "'Funnel Display Variable', system-ui, sans-serif",
  'Bricolage Grotesque': "'Bricolage Grotesque Variable', system-ui, sans-serif",
  'Familjen Grotesk': "'Familjen Grotesk Variable', system-ui, sans-serif",
  Literata: "'Literata Variable', Georgia, serif",
}

/** Fuentes que sirve Trazo desde public/fonts (variables, 100–900). Doto deja fuera el punto medio (U+00B7) a propósito. */
export { LOCAL_FONTS } from '../paint.ts'
import { LOCAL_FONTS } from '../paint.ts'
export const fontFace = (family: string, src: string) =>
  `@font-face{font-family:'${family}';src:url(${src}) format('woff2-variations');font-weight:100 900;font-display:swap${LOCAL_FONTS[family].range ? `;unicode-range:${LOCAL_FONTS[family].range}` : ''}}`

/** Las imágenes externas pasan por el servidor para ser del mismo origen (exportar PNG). */
export const imgSrc = (src: string) => imgUrl(src)

export function shadowCss(n: TNode) {
  const s = n.shadow
  return s ? `${s.x}px ${s.y}px ${s.blur}px ${s.color}` : undefined
}




/** Letra; con rellenos, el degradado recortado a las letras (background-clip: text), como en la exportación. */
export function textStyle(n: TNode, mode?: string): CSSProperties {
  const grad = n.type === 'text' && n.fills?.some((p) => !p.mode || p.mode === mode)
  return {
    color: n.fill,
    ...(grad && { background: paintCss(n, mode), WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }),
    fontFamily: FONT_CSS[n.fontFamily] ?? FONT_CSS.Geist,
    fontSize: n.fontSize,
    fontWeight: n.fontWeight,
    lineHeight: n.lineHeight,
    letterSpacing: n.letterSpacing,
    textAlign: n.align,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  }
}

export const NodeView = memo(function NodeView({ id }: { id: string }) {
  const base = useStore((s) => s.doc.nodes[id])
  const ov = useOverride(id)
  const editing = useStore((s) => s.editingText === id)
  // Tratamiento de la marca para las fotos (lo aplica el servidor: el lienzo ve lo mismo que la exportación).
  const treat = useStore((s) => s.doc.brand?.image ?? null)
  // Etiqueta de estado (EST-008): el texto toma el color del estado mezclado con su propia tinta.
  const status = useStore((s) => (base?.parent ? s.doc.nodes[base.parent]?.web?.status : undefined))
  // Modo de las variables en el que se ve (claro u oscuro): decide sus capas de fondo y lo que solo sale en un modo.
  const mode = useStore((s) => modeOf(s.doc, id))
  // Panel de pestañas que no es el de la activa: en el lienzo no se ve (en la web, al pulsar su pestaña).
  const off = useStore((s) => !!s.doc.nodes[id]?.web?.panel && panelOff(s.doc, s.doc.nodes[id]))
  if (!base || base.hidden || off || (base.web?.mode && base.web.mode !== mode)) return null
  const n = ov ? { ...base, ...ov } : base
  const drawing = ov?._draw !== undefined && ov._draw < 1
  const fillAlpha = ov?._fill ?? 1
  const radius = n.type === 'ellipse' ? '50%' : n.radius

  const style: CSSProperties = {
    position: 'absolute',
    left: n.x,
    top: n.y,
    width: n.w,
    height: n.h,
    opacity: n.opacity,
    borderRadius: radius,
    boxShadow: fillAlpha < 1 ? undefined : shadowCss(n),
    overflow: n.type === 'frame' && n.clip ? 'hidden' : n.type === 'image' ? 'hidden' : 'visible',
    transform: nodeTransform(n, ov?._scale),
  }
  if (n.type !== 'text' && n.type !== 'path') style.background = fillAlpha < 1 ? 'transparent' : n.pattern === 'dots' ? dotsCss(n.fill, n.h) : paintCss(n, mode)
  // Etiqueta de estado: fondo al 18 % y borde al 32 % de su color, como el color-mix de la exportación.
  // Estilo Glass: vista previa del cristal en CSS (el kit real va en la exportación a React).
  const gl = n.type === 'frame' ? glassStyle(n) : null
  if (gl) Object.assign(style, gl)
  if (n.web?.status && n.type === 'frame') Object.assign(style, { background: withAlpha(n.web.status, 0.18), boxShadow: `inset 0 0 0 1px ${withAlpha(n.web.status, 0.32)}` })

  return (
    <div data-node={id} style={style}>
      {fillAlpha < 1 && n.type !== 'text' && (
        <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', background: n.fill, opacity: fillAlpha }} />
      )}
      {n.type === 'text' && (editing ? <TextEditor node={base} /> : (
        <div style={{ ...textStyle(n, mode), opacity: fillAlpha, ...(status && { color: mixOklab(status, 0.56, n.fill) }) }}>
          {ov?._chars !== undefined ? <>{n.text.slice(0, Math.round(ov._chars))}<span className="caret" /></> : n.text}
        </div>
      ))}
      {n.type === 'path' && <PathSvg n={n} draw={drawing ? ov!._draw! : undefined} fillAlpha={fillAlpha} />}
      {n.type === 'image' && n.src && (
        <img src={imgUrl(n.src, n.rawImage ? null : treat, n.w)} alt="" draggable={false}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: fillAlpha, pointerEvents: 'none' }} />
      )}
      {n.children.map((c) => <NodeView key={c} id={c} />)}
      {n.type === 'frame' && n.web?.glass && <GlassControl n={n} />}
      {n.strokeWidth > 0 && !drawing && n.type !== 'path' && (
        <div style={{ position: 'absolute', inset: 0, border: `${n.strokeWidth}px solid ${n.stroke}`, borderRadius: 'inherit', pointerEvents: 'none', opacity: fillAlpha }} />
      )}
      {drawing && n.type !== 'path' && <DrawTrace node={n} progress={ov!._draw!} />}
    </div>
  )
})

/** Trazado: su «d» estirado a la caja del nodo; el grosor no se deforma. Al crearse, se dibuja a sí mismo. */
export function PathSvg({ n, draw, fillAlpha = 1 }: { n: TNode; draw?: number; fillAlpha?: number }) {
  const [vw, vh] = n.vb ?? [n.w || 1, n.h || 1]
  const stroke = n.strokeWidth > 0 ? n.stroke : draw !== undefined ? 'var(--accent)' : 'none'
  return (
    <svg width={n.w} height={n.h} viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}>
      <path d={n.path ?? ''} fill={n.fill} fillOpacity={fillAlpha} fillRule={n.fillRule ?? 'nonzero'} stroke={stroke} strokeWidth={n.strokeWidth || 1.5}
        strokeLinecap={n.cap ?? 'round'} strokeLinejoin={n.join ?? 'round'} vectorEffect="non-scaling-stroke"
        {...(draw !== undefined && { pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: 1 - draw })} />
    </svg>
  )
}

/** Contorno que se traza (el dibujo de un elemento nuevo). */
function DrawTrace({ node, progress }: { node: TNode; progress: number }) {
  const r = Math.min(node.radius, node.w / 2, node.h / 2)
  return (
    <svg width={node.w} height={node.h} style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}>
      {node.type === 'ellipse' ? (
        <ellipse cx={node.w / 2} cy={node.h / 2} rx={node.w / 2} ry={node.h / 2} pathLength={1}
          fill="none" stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke"
          strokeDasharray="1 1" strokeDashoffset={1 - progress} transform={`rotate(-90 ${node.w / 2} ${node.h / 2})`} />
      ) : (
        <rect x={0} y={0} width={node.w} height={node.h} rx={r} pathLength={1}
          fill="none" stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke"
          strokeDasharray="1 1" strokeDashoffset={1 - progress} />
      )}
    </svg>
  )
}

function TextEditor({ node }: { node: TNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.textContent = node.text
    const focus = () => {
      el.focus()
      const r = document.createRange()
      r.selectNodeContents(el)
      getSelection()?.removeAllRanges()
      getSelection()?.addRange(r)
    }
    focus()
    opened.current = performance.now()
    // El clic que abre el editor termina después y devuelve el foco a la página: se vuelve a poner.
    requestAnimationFrame(() => document.activeElement !== el && focus())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const opened = useRef(0)
  const finish = () => {
    const el = ref.current
    if (!el) return
    // Un desenfoque justo al abrir es el del propio clic, no el usuario saliendo del texto.
    if (performance.now() - opened.current < 100) {
      requestAnimationFrame(() => el.focus())
      return
    }
    const text = el.innerText.replace(/\n$/, '')
    const s = getState()
    const h = Math.max(el.scrollHeight, node.fontSize * node.lineHeight)
    setState({ editingText: null })
    if (text !== node.text || h !== node.h) commit(updateNode(s.doc, node.id, { text, h: Math.round(h) }))
  }
  return (
    <div
      ref={ref}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') ref.current?.blur()
      }}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ ...textStyle(node), outline: 'none', minHeight: node.h, cursor: 'text' }}
    />
  )
}

/** Vista previa del interruptor o la casilla del estilo Glass (el de verdad, con su lente, va en la exportación a React). */
function GlassControl({ n }: { n: TNode }) {
  const b = controlBox(n)
  if (!b) return null
  const t = b.track
  return (
    <>
      <div style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h, borderRadius: t.r, background: t.bg, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.08)' }}>
        {!b.knob && t.bg !== '#FFFFFF' && (
          <svg viewBox="0 0 24 24" width={t.w} height={t.h} style={{ position: 'absolute', inset: 0 }}><path d="M6 12.5l4 4 8-9" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /></svg>
        )}
      </div>
      {b.knob && <div style={{ position: 'absolute', left: b.knob.x, top: b.knob.y, width: b.knob.d, height: b.knob.d, borderRadius: '50%', background: '#fff', boxShadow: '0 2px 6px rgba(0,0,0,0.18)' }} />}
    </>
  )
}

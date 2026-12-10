// La marca «dm» del kit tal cual (simbolo-blanco.svg): las letras, el hueco que respira alrededor del aviso (16 unidades
// de la retícula), el aviso azul #1D9BF0 y su «1». El kit recorta la letra con una máscara; en Trazo el hueco es un
// círculo del color del fondo encima de la «m», así que va sobre un fondo liso (la portada tipográfica del kit).
// La IA lo pide con un path {"path":"dm"} y Trazo lo cambia por estas piezas.
import { readFileSync } from 'node:fs'
import type { Op, Props } from '../shared/ops.ts'

const MARK = JSON.parse(readFileSync(new URL('./dm-marca.json', import.meta.url), 'utf8')) as { vb: [number, number]; letras: string; uno: string; aviso: { cx: number; cy: number; r: number }; hueco: number }

const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 140 }

/** Las piezas de la marca en un frame del ancho pedido (el alto sale de su proporción, 366 × 236). */
export function dmMark(id: string, parent: string | null, props: Props, label = 'Marca dm'): Op[] {
  const w = Math.max(16, props.w ?? (props.h ? (props.h * MARK.vb[0]) / MARK.vb[1] : 120))
  const s = w / MARK.vb[0]
  const h = MARK.vb[1] * s
  const ink = typeof props.fill === 'string' && /^#[0-9a-f]{6}/i.test(props.fill) ? props.fill.slice(0, 7) : '#F2F3F5'
  // El hueco, del color del fondo: el que diga la IA en stroke o, si no, el negro o el blanco del kit.
  const ground = typeof props.stroke === 'string' && /^#[0-9a-f]{6}/i.test(props.stroke) ? props.stroke.slice(0, 7) : light(ink) ? '#05060A' : '#F2F3F5'
  const { cx, cy, r } = MARK.aviso
  const pos = { ...(props.x !== undefined && { x: props.x }), ...(props.y !== undefined && { y: props.y }) }
  const extra = { ...(props.web && { web: props.web }), ...(props.opacity !== undefined && { opacity: props.opacity }) }
  // Con tema claro y oscuro: las letras toman la variable de fill y el hueco la de stroke (el fondo de cada modo).
  const inkBind = props.bind?.fill ? { bind: { fill: props.bind.fill } } : {}
  const groundBind = props.bind?.stroke ? { bind: { fill: props.bind.stroke } } : {}
  return [
    { op: 'create', id, type: 'frame', parent, props: { name: label, ...pos, w, h, fill: 'transparent', clip: false, ...extra }, label },
    { op: 'create', id: `${id}-letras`.slice(0, 48), type: 'path', parent: id, props: { name: 'dm', x: 0, y: 0, w, h, path: MARK.letras, vb: MARK.vb, fill: ink, strokeWidth: 0, ...inkBind }, label: 'Letras dm' },
    { op: 'create', id: `${id}-hueco`.slice(0, 48), type: 'ellipse', parent: id, props: { name: 'Hueco', x: (cx - MARK.hueco) * s, y: (cy - MARK.hueco) * s, w: 2 * MARK.hueco * s, h: 2 * MARK.hueco * s, fill: ground, ...groundBind }, label: 'Hueco del aviso' },
    { op: 'create', id: `${id}-aviso`.slice(0, 48), type: 'ellipse', parent: id, props: { name: 'Aviso', x: (cx - r) * s, y: (cy - r) * s, w: 2 * r * s, h: 2 * r * s, fill: '#1D9BF0' }, label: 'Aviso azul' },
    { op: 'create', id: `${id}-uno`.slice(0, 48), type: 'path', parent: id, props: { name: '1', x: 0, y: 0, w, h, path: MARK.uno, vb: MARK.vb, fill: '#FFFFFF', strokeWidth: 0 }, label: 'El 1' },
  ]
}

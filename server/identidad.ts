// La página «Identidad»: la marca construida antes que la web, en el mismo documento y como página aparte del lienzo.
// Sigue el orden del método de las identidades de Sepal (no su aspecto ni su numeración): portada, idea, símbolo,
// logotipo, icono, color, letra, imagen, voz y aplicaciones. La monta Trazo a partir de la identidad (alma.ts):
// sale entera, sin cajas inventadas y en segundos; la IA solo diseña después la web, que sale de esta página.
import type { Op, Props } from '../shared/ops.ts'
import type { Identity } from './alma.ts'
import type { Kind } from './gusto.ts'
import { GESTURES } from '../shared/motion.ts'
import type { Proposal } from './logos.ts'
import { dmMark } from './dm.ts'

const W = 1440
const COL = 960
const LABEL = 320

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
/** El color de texto que se lee sobre `bg`: el preferido si pasa AA, si no casi negro o casi blanco. */
const readable = (bg: string, prefer: string) => (contrast(bg, prefer) >= 4.5 ? prefer : contrast(bg, '#111111') >= contrast(bg, '#F5F5F5') ? '#111111' : '#F5F5F5')
const hex6 = (c: string) => (/^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7) : '#888888')

/** Operaciones de la identidad: la nota con las metáforas, la marca (idea y tratamiento) y su página. */
export function identityOps(id: Identity, kind: Kind, page: { current: string; empty: boolean; taken: string[] }, judged: { list: Proposal[]; best: number } | null = null): Op[] {
  const m = id.metaforas[id.elegida] ?? id.metaforas[0]
  const otras = id.metaforas.filter((x) => x !== m).map((x) => `«${x.metafora}»${x.generica ? ' (genérica)' : ''}`).join(', ')
  const free = (base: string) => { let k = base; for (let i = 2; page.taken.includes(k); i++) k = `${base}-${i}`; return k }
  const pageId = page.empty ? page.current : free('identidad')
  return [
    { op: 'note', text: `Metáfora: ${m.metafora}. Tono: ${id.tono}.${otras ? ` Descartadas: ${otras}.` : ''}`.slice(0, 400) },
    { op: 'brand', id: 'marca', idea: id.idea, image: id.imagen.tratamiento, ...(judged && judged.list.length > 1 && { simbolos: judged.list, simbolo: judged.best }) },
    { op: 'page', id: pageId, name: 'Identidad' },
    ...identityPage(id, kind, judged),
    { op: 'page', id: free('web'), name: 'Web' },
  ]
}

function identityPage(id: Identity, kind: Kind, judged: { list: Proposal[]; best: number } | null): Op[] {
  const ops: Op[] = []
  const personal = kind === 'personal'
  const bg = hex6(id.colores[0].hex)
  const ink = readable(bg, hex6(id.colores[1]?.hex ?? '#111111'))
  const extra = id.colores.slice(2).map((c) => hex6(c.hex))
  const panel = personal ? '#0E0F13' : extra.find((c) => contrast(c, ink) >= 4.5 && c.toLowerCase() !== bg.toLowerCase()) ?? (lum(bg) > 0.5 ? '#FFFFFF' : '#16171B')
  const display = id.letra.display
  const body = id.letra.texto
  // Para datos pequeños; en lo de Dani, Hanken (la Doto de puntos solo se lee en grande).
  const mono = personal ? 'Hanken Grotesk' : 'Geist Mono'
  const photos = id.imagen.fotos.map((f) => (f.startsWith('foto:') || f.startsWith('obra:') ? f : `foto:${f}`))
  const photo = (i: number) => photos[i % Math.max(1, photos.length)] ?? 'foto:texture paper'
  const ROOT = 'id-pagina'

  const add = (type: 'frame' | 'text' | 'image' | 'path' | 'rect' | 'ellipse', key: string, parent: string | null, props: Props, label: string) => {
    ops.push({ op: 'create', id: key, type, parent, props, label })
    return key
  }
  const text = (key: string, parent: string, t: string, size: number, opts: Partial<Props> = {}) =>
    add('text', key, parent, { text: t, fontSize: size, fontFamily: body, fontWeight: 400, fill: ink, lineHeight: 1.45, w: COL, sizeH: 'hug', ...opts }, t.slice(0, 30))
  const frame = (key: string, parent: string, props: Props, label: string) => add('frame', key, parent, { fill: 'transparent', clip: false, ...props }, label)
  const row = (key: string, parent: string, gap: number, props: Props = {}) => frame(key, parent, { layout: { dir: 'row', gap, pad: [0, 0, 0, 0], align: 'start', justify: 'start' }, sizeW: 'hug', sizeH: 'hug', ...props }, key)
  const col = (key: string, parent: string, gap: number, props: Props = {}) => frame(key, parent, { layout: { dir: 'column', gap, pad: [0, 0, 0, 0], align: 'start', justify: 'start' }, sizeW: 'hug', sizeH: 'hug', ...props }, key)

  /** El símbolo a un tamaño y color: el dibujado por la identidad o, en lo de Dani, «dm» con su aviso. */
  const symbol = (key: string, parent: string, s: number, color: string, props: Props = {}) => {
    if (id.simbolo.path) return add('path', key, parent, { path: id.simbolo.path, vb: [100, 100], fillRule: id.simbolo.fillRule, fill: color, strokeWidth: 0, w: s, h: s, ...props }, `Símbolo ${s}`)
    // La marca del kit tal cual (server/dm.ts); el hueco del aviso, del color de lo que tiene debajo.
    const under = ops.find((o): o is Extract<Op, { op: 'create' }> => o.op === 'create' && o.id === parent)?.props.fill
    ops.push(...dmMark(key, parent, { h: s, fill: color, ...(typeof under === 'string' && under !== 'transparent' && { stroke: under }), ...props }))
    return key
  }
  /** Firma: símbolo y nombre (en fila o en columna). En lo de Dani, el símbolo ya son las letras. */
  const lockup = (key: string, parent: string, s: number, color: string, dir: 'row' | 'column' = 'row', props: Props = {}) => {
    const f = frame(key, parent, { layout: { dir, gap: Math.round(s * 0.25), pad: [0, 0, 0, 0], align: 'center', justify: 'start' }, sizeW: 'hug', sizeH: 'hug', ...props }, `Firma ${s}`)
    symbol(`${key}-s`, f, s, color)
    if (id.simbolo.path) add('text', `${key}-n`, f, { text: id.nombre, fontFamily: display, fontWeight: 600, fontSize: Math.round(s * 0.9), letterSpacing: -Math.round(s * 0.9 * 0.05), lineHeight: 1, fill: color, sizeW: 'hug', sizeH: 'hug', w: 600, h: s }, id.nombre)
    return f
  }
  /** Un tramo como una ficha: la etiqueta a la izquierda (sin números) y el contenido a la derecha. */
  const section = (key: string, label: string, title: string, lead?: string) => {
    const s = frame(`id-${key}`, ROOT, { layout: { dir: 'row', gap: 40, pad: [120, 60, 40, 60], align: 'start', justify: 'start' }, w: W, sizeW: 'fixed', sizeH: 'hug' }, label)
    text(`id-${key}-etq`, s, label, 15, { w: LABEL, fontWeight: 500 })
    const c = col(`id-${key}-c`, s, 28)
    text(`id-${key}-t`, c, title, 56, { fontFamily: display, fontWeight: 600, lineHeight: 1, letterSpacing: -2 })
    if (lead) text(`id-${key}-p`, c, lead, 18, { w: 640 })
    return c
  }

  add('frame', ROOT, null, { name: `Identidad de ${id.nombre}`, x: 0, y: 0, w: W, h: 6000, fill: bg, clip: true, layout: { dir: 'column', gap: 0, pad: [0, 0, 120, 0], align: 'start', justify: 'start' }, sizeH: 'hug' }, 'Página de identidad')

  // Portada: la marca enorme sobre su imagen.
  // Sobre la foto, un velo del más oscuro de los dos y la firma en el más claro.
  const [dark, light] = lum(bg) < lum(ink) ? [bg, ink] : [ink, bg]
  const hero = frame('id-portada', ROOT, { w: W, h: 900, fill: dark, clip: true }, 'Portada')
  // En lo de Dani, la portada tipográfica del kit: la marca sobre el negro, sin foto.
  if (!personal) {
    add('image', 'id-portada-foto', hero, { src: photo(0), x: 0, y: 0, w: W, h: 900 }, 'Imagen de portada')
    add('rect', 'id-portada-velo', hero, { x: 0, y: 0, w: W, h: 900, fill: dark, opacity: 0.4 }, 'Velo')
  }
  const center = frame('id-portada-centro', hero, { x: 0, y: 0, w: W, h: 900, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Centro')
  lockup('id-portada-firma', center, 180, light, 'column')

  // Idea.
  const idea = section('idea', 'Idea', id.idea)
  const notas = row('id-idea-notas', idea, 24)
  for (const [k, [h, t]] of ([['La metáfora', m(id)], ['La cultura', id.cultura], ['El tono', id.tono]] as const).entries()) {
    const n = col(`id-idea-n${k}`, notas, 10, { w: 304, sizeW: 'fixed', stroke: ink, strokeWidth: 0 })
    add('rect', `id-idea-n${k}-r`, n, { w: 304, h: 1, fill: ink }, 'Filete')
    text(`id-idea-n${k}-h`, n, h, 15, { w: 304, fontWeight: 600 })
    text(`id-idea-n${k}-t`, n, t, 15, { w: 304 })
  }

  // Símbolo: grande, en negativo y de 180 a 29 px.
  const sim = section('simbolo', 'Símbolo', cap(id.simbolo.objeto), id.simbolo.regla)
  const sr = row('id-simbolo-r', sim, 16)
  const big = frame('id-simbolo-grande', sr, { w: 560, h: 480, fill: panel, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Símbolo grande')
  symbol('id-simbolo-g', big, 320, readable(panel, ink))
  const neg = frame('id-simbolo-neg', sr, { w: 384, h: 480, fill: ink, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'En negativo')
  symbol('id-simbolo-n', neg, 200, readable(ink, bg))
  const sizes = frame('id-simbolo-tallas', sim, { w: COL, h: 260, fill: panel, layout: { dir: 'row', gap: 48, pad: [40, 40, 40, 40], align: 'end', justify: 'start' } }, 'Tallas')
  for (const s of [180, 120, 60, 29]) symbol(`id-simbolo-${s}`, sizes, s, readable(panel, ink))
  // Las tres propuestas, con lo que vio el juez sin contexto; la elegida, marcada (se cambia en el panel Marca).
  if (judged && judged.list.length > 1) {
    text('id-simbolo-prop-t', sim, 'Tres propuestas: gana la que se reconoce sin leer.', 18, { fontWeight: 600 })
    const pr = row('id-simbolo-prop', sim, 16)
    judged.list.forEach((p, i) => {
      const c = col(`id-simbolo-p${i}`, pr, 10, { w: 309, sizeW: 'fixed' })
      const st = frame(`id-simbolo-p${i}-f`, c, { w: 309, h: 220, fill: i === judged.best ? panel : bg, stroke: ink, strokeWidth: i === judged.best ? 2 : 1, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, p.objeto)
      add('path', `id-simbolo-p${i}-s`, st, { path: p.path, vb: [100, 100], fillRule: p.fillRule, fill: readable(i === judged.best ? panel : bg, ink), strokeWidth: 0, w: 150, h: 150 }, p.objeto)
      text(`id-simbolo-p${i}-n`, c, `${cap(p.objeto)}${i === judged.best ? '. Elegida.' : '.'}`, 15, { w: 309, fontWeight: 600 })
      text(`id-simbolo-p${i}-v`, c, p.visto ? `Sin contexto se ve: ${p.visto} (${p.nota}/10).` : '', 13, { w: 309, fontFamily: mono })
    })
  }

  // Logotipo: la firma y sus versiones.
  const logo = section('logotipo', 'Logotipo', 'Firma y nombre.', `${id.nombre} en ${display}${id.simbolo.path ? ', con el símbolo delante a la altura de la palabra' : ''}.`)
  const lp = frame('id-logo-p', logo, { w: COL, h: 360, fill: panel, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Firma principal')
  lockup('id-logo-firma', lp, 110, readable(panel, ink))
  const lv = row('id-logo-v', logo, 16)
  const v1 = frame('id-logo-v1', lv, { w: 309, h: 240, fill: ink, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'En negativo')
  lockup('id-logo-v1-f', v1, 44, readable(ink, bg))
  const v2 = frame('id-logo-v2', lv, { w: 309, h: 240, fill: bg, stroke: ink, strokeWidth: 1, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Vertical')
  lockup('id-logo-v2-f', v2, 56, ink, 'column')
  const v3 = frame('id-logo-v3', lv, { w: 309, h: 240, fill: ink, clip: true }, 'Sobre imagen')
  add('image', 'id-logo-v3-foto', v3, { src: photo(1), x: 0, y: 0, w: 309, h: 240 }, 'Imagen')
  add('rect', 'id-logo-v3-velo', v3, { x: 0, y: 0, w: 309, h: 240, fill: ink, opacity: 0.3 }, 'Velo')
  const v3c = frame('id-logo-v3-c', v3, { x: 0, y: 0, w: 309, h: 240, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Centro')
  lockup('id-logo-v3-f', v3c, 44, '#FFFFFF')

  // Icono: de la app y en la pantalla de un móvil.
  const ico = section('icono', 'Icono', `«${id.nombre}», en un cuadrado.`, 'Se lee igual a 180 que a 29 px y destaca entre los demás de la pantalla.')
  const ir = row('id-icono-r', ico, 16)
  const ip = frame('id-icono-tallas', ir, { w: 620, h: 420, fill: panel, layout: { dir: 'row', gap: 32, pad: [40, 40, 40, 40], align: 'center', justify: 'center' } }, 'Tallas del icono')
  const appIcon = (key: string, parent: string, s: number) => {
    const f = frame(key, parent, { w: s, h: s, fill: ink, radius: Math.round(s * 0.22), layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, `Icono ${s}`)
    symbol(`${key}-s`, f, Math.round(s * 0.58), readable(ink, bg))
  }
  for (const s of [180, 120, 60, 29]) appIcon(`id-icono-${s}`, ip, s)
  const phone = frame('id-movil', ir, { w: 324, h: 420, fill: panel, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'En el móvil')
  const screen = frame('id-movil-p', phone, { w: 200, h: 380, fill: '#111111', radius: 32, clip: true, layout: { dir: 'column', gap: 14, pad: [48, 18, 18, 18], align: 'start', justify: 'start' } }, 'Móvil')
  for (let r = 0; r < 4; r++) {
    const rr = row(`id-movil-f${r}`, screen, 14)
    for (let c = 0; c < 4; c++) {
      if (r === 1 && c === 1) appIcon('id-movil-icono', rr, 30)
      else add('rect', `id-movil-${r}-${c}`, rr, { w: 30, h: 30, radius: 7, fill: '#3A3A3C' }, 'Otra app')
    }
  }

  // Color: cada color con su nombre, su porqué y dónde sale.
  const colr = section('color', 'Color', 'Lo que significa cada color.', 'El acento solo sale donde dice su uso.')
  const cr = row('id-color-r', colr, 12)
  const cw = Math.floor((COL - 12 * (id.colores.length - 1)) / id.colores.length)
  id.colores.forEach((c, i) => {
    const fill = hex6(c.hex)
    // Negro o blanco puros: en un color medio uno de los dos siempre pasa AA (el casi negro y el casi blanco, no).
    const tc = contrast(fill, '#000000') >= contrast(fill, '#FFFFFF') ? '#000000' : '#FFFFFF'
    const sw = frame(`id-color-${i}`, cr, { w: cw, h: 400, sizeW: 'fixed', sizeH: 'fixed', fill, stroke: ink, strokeWidth: fill.toLowerCase() === bg.toLowerCase() ? 1 : 0, layout: { dir: 'column', gap: 8, pad: [20, 18, 20, 18], align: 'start', justify: 'end' } }, c.nombre)
    text(`id-color-${i}-n`, sw, c.nombre, 20, { w: cw - 36, fontFamily: display, fontWeight: 600, fill: tc, lineHeight: 1.1 })
    text(`id-color-${i}-h`, sw, fill.toUpperCase(), 13, { w: cw - 36, fontFamily: mono, fill: tc })
    text(`id-color-${i}-s`, sw, c.significado, 14, { w: cw - 36, fill: tc, lineHeight: 1.35 })
    text(`id-color-${i}-u`, sw, c.uso, 13, { w: cw - 36, fill: tc, lineHeight: 1.35, fontWeight: 500 })
  })

  // Letra: una frase de la marca a tamaño de titular y las familias.
  const let_ = section('letra', 'Letra', display === body ? `${display} para todo.` : `${display} y ${body}.`, id.letra.porque)
  text('id-letra-muestra', let_, id.voz.frases[0] ?? id.idea, 88, { fontFamily: display, fontWeight: 600, lineHeight: 0.95, letterSpacing: -3 })
  const lr = row('id-letra-r', let_, 16)
  for (const [k, [fam, use]] of ([[display, 'La marca y los titulares'], [body, 'Para leer'], [personal ? 'Doto Trazo' : mono, personal ? 'Cifras y datos en grande' : 'Datos, horarios y etiquetas']] as const).entries()) {
    const dark = k === 2
    const f = col(`id-letra-${k}`, lr, 10, { w: 309, sizeW: 'fixed', fill: dark ? ink : panel, layout: { dir: 'column', gap: 10, pad: [28, 24, 28, 24], align: 'start', justify: 'start' } })
    const tc = dark ? readable(ink, bg) : readable(panel, ink)
    text(`id-letra-${k}-aa`, f, 'Aa', 96, { w: 261, fontFamily: fam, fontWeight: k === 0 ? 600 : 400, lineHeight: 1, fill: tc })
    text(`id-letra-${k}-n`, f, fam, 16, { w: 261, fontWeight: 600, fill: tc })
    text(`id-letra-${k}-u`, f, use, 14, { w: 261, fill: tc })
  }

  // Imagen: lo que se fotografía (o la obra) con su tratamiento.
  const img = section('imagen', 'Imagen', cap(id.imagen.que.split(/[.:]/)[0]) + '.', `${id.imagen.que.split(/[.:]/).slice(1).join('.').trim()} ${id.imagen.porque}`.trim())
  const imr = row('id-imagen-r', img, 16)
  add('image', 'id-imagen-0', imr, { src: photo(0), w: 620, h: 460 }, 'Imagen principal')
  const imc = col('id-imagen-col', imr, 16)
  add('image', 'id-imagen-1', imc, { src: photo(1), w: 324, h: 222 }, 'Imagen')
  add('image', 'id-imagen-2', imc, { src: photo(2), w: 324, h: 222 }, 'Imagen')

  // Voz: así sí y así no.
  const voz = section('voz', 'Voz', cap(id.voz.como.split(/[.:]/)[0]) + '.', id.voz.como.split(/[.:]/).slice(1).join('.').trim() || undefined)
  const vr = row('id-voz-r', voz, 16)
  for (const [k, [h, list]] of ([['Así', id.voz.frases], ['Así no', id.voz.nunca]] as const).entries()) {
    const c = col(`id-voz-${k}`, vr, 16, { w: 472, sizeW: 'fixed' })
    text(`id-voz-${k}-h`, c, h, 15, { w: 472, fontWeight: 600 })
    list.forEach((f, i) => {
      add('rect', `id-voz-${k}-r${i}`, c, { w: 472, h: 1, fill: ink }, 'Filete')
      text(`id-voz-${k}-${i}`, c, k ? f : `«${f}»`, 22, { w: 472, fontFamily: k ? body : display, fontWeight: k ? 400 : 500, lineHeight: 1.25, ...(k ? { opacity: 1 } : {}) })
    })
  }

  // Movimiento: sus tres gestos, cada uno con una pieza que lo hace (se mueve en «Ver en movimiento» y en la web).
  if (id.movimiento.length) {
    const mov = section('movimiento', 'Movimiento', 'Tres gestos, y nada más.', 'Cada uno sale de la idea. Nada se mueve en reposo; con «reducir movimiento», todo quieto.')
    const mr = row('id-mov-r', mov, 16)
    id.movimiento.forEach((g, i) => {
      const c = col(`id-mov-${i}`, mr, 14, { w: 309, sizeW: 'fixed' })
      const stage = frame(`id-mov-${i}-escena`, c, { w: 309, h: 240, fill: g.gesto === 'encender' ? panel : ink, clip: true, layout: { dir: 'column', gap: 0, pad: [24, 24, 24, 24], align: 'center', justify: 'center' } }, `Escena ${g.nombre}`)
      if (g.gesto === 'encender') text(`id-mov-${i}-frase`, stage, id.voz.frases[1] ?? id.idea, 26, { w: 261, fontFamily: display, fontWeight: 600, lineHeight: 1.1, fill: readable(panel, ink), web: { motion: 'encender' } })
      else if (g.gesto === 'aterrizar') symbol(`id-mov-${i}-s`, stage, 120, readable(ink, bg), { web: { motion: 'aterrizar' } })
      else if (g.gesto === 'abrir' || g.gesto === 'subir') add('image', `id-mov-${i}-foto`, stage, { src: photo(i), w: 261, h: 192, web: { motion: g.gesto } }, g.nombre)
      else {
        // Revelar va en la foto; la lupa, en el marco que la recorta.
        const lens = frame(`id-mov-${i}-marco`, stage, { w: 261, h: 192, clip: true, ...(g.gesto === 'lupa' && { web: { motion: 'lupa' } }) }, 'Marco')
        add('image', `id-mov-${i}-foto`, lens, { src: photo(i), x: 0, y: 0, w: 261, h: 192, ...(g.gesto === 'revelar' && { web: { motion: 'revelar' } }) }, g.nombre)
      }
      text(`id-mov-${i}-n`, c, g.nombre, 22, { w: 309, fontFamily: display, fontWeight: 600, lineHeight: 1.1 })
      text(`id-mov-${i}-q`, c, g.que, 15, { w: 309 })
      text(`id-mov-${i}-c`, c, `${cap(GESTURES[g.gesto].cuando)}, en ${g.donde}.`, 13, { w: 309, fontFamily: mono })
    })
  }

  // Aplicaciones: la marca fuera de la pantalla.
  const ap = section('aplicaciones', 'Aplicaciones', 'La marca en la mano.', 'Tarjeta, el objeto del oficio y el perfil de X.')
  const ar = row('id-apl-r', ap, 16)
  const cardCol = col('id-apl-tarjetas', ar, 16)
  // Tarjeta de 85 × 55 mm a escala (×4), el objeto y el perfil caben juntos en la columna de 960.
  const front = frame('id-tarjeta-a', cardCol, { w: 340, h: 220, fill: bg, stroke: ink, strokeWidth: 1, layout: { dir: 'column', gap: 0, pad: [28, 28, 28, 28], align: 'start', justify: 'between' } }, 'Tarjeta, anverso')
  lockup('id-tarjeta-a-f', front, 36, ink)
  text('id-tarjeta-a-t', front, id.aplicaciones.tarjeta, 13, { w: 284, fontFamily: personal ? body : mono })
  const back = frame('id-tarjeta-b', cardCol, { w: 340, h: 220, fill: ink, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Tarjeta, reverso')
  symbol('id-tarjeta-b-s', back, 80, readable(ink, bg))
  objeto(id.aplicaciones.objeto, ar)
  // Perfil de X.
  const px = frame('id-perfil', ar, { w: 288, h: 456, fill: '#FFFFFF', stroke: '#E1E8ED', strokeWidth: 1, clip: true }, 'Perfil de X')
  add('image', 'id-perfil-cab', px, { src: photo(2), x: 0, y: 0, w: 288, h: 110 }, 'Cabecera')
  const av = frame('id-perfil-avatar', px, { x: 16, y: 70, w: 80, h: 80, radius: 40, fill: ink, stroke: '#FFFFFF', strokeWidth: 4, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Avatar')
  symbol('id-perfil-avatar-s', av, 44, readable(ink, bg))
  add('text', 'id-perfil-n', px, { text: personal ? 'Daniel Martin' : id.nombre.replace(/(^|\s)\p{Ll}/gu, (x) => x.toUpperCase()), fontFamily: 'Geist', fontWeight: 700, fontSize: 20, fill: '#0F1419', x: 16, y: 164, w: 256, h: 26 }, 'Nombre')
  add('text', 'id-perfil-u', px, { text: `@${personal ? 'dm' : id.nombre.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')}`, fontFamily: 'Geist', fontSize: 15, fill: '#536471', x: 16, y: 192, w: 256, h: 20 }, 'Usuario')
  add('text', 'id-perfil-bio', px, { text: id.aplicaciones.perfil, fontFamily: 'Geist', fontSize: 15, lineHeight: 1.4, fill: '#0F1419', x: 16, y: 226, w: 256, h: 130 }, 'Bio')

  function objeto(kind: string, parent: string) {
    const k = kind.toLowerCase()
    const label = id.aplicaciones.objetoTexto
    if (/sello/.test(k)) {
      const f = frame('id-objeto', parent, { w: 300, h: 456, fill: panel, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Sello')
      const s = frame('id-objeto-sello', f, { w: 240, h: 240, radius: 120, stroke: ink, strokeWidth: 6, layout: { dir: 'column', gap: 10, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, 'Sello')
      symbol('id-objeto-s', s, 120, ink)
      text('id-objeto-t', s, label, 16, { w: 200, align: 'center', fontFamily: display, fontWeight: 600 })
      return
    }
    // Bolsa, caja, taza, etiqueta o toldo: una pieza plana del color del fondo con la marca y su texto.
    const shape = /caja/.test(k) ? { w: 260, h: 200, r: 4 } : /taza/.test(k) ? { w: 200, h: 240, r: 36 } : /etiqueta/.test(k) ? { w: 250, h: 170, r: 10 } : /toldo/.test(k) ? { w: 260, h: 190, r: 0 } : { w: 220, h: 320, r: 4 }
    const f = frame('id-objeto', parent, { w: 300, h: 456, fill: panel, layout: { dir: 'column', gap: 0, pad: [0, 0, 0, 0], align: 'center', justify: 'center' } }, cap(kind))
    const o = frame('id-objeto-pieza', f, { w: shape.w, h: shape.h, radius: shape.r, fill: bg, stroke: ink, strokeWidth: 1, layout: { dir: 'column', gap: 16, pad: [36, 24, 36, 24], align: 'center', justify: 'center' } }, cap(kind))
    symbol('id-objeto-s', o, Math.round(Math.min(shape.w, shape.h) * 0.4), ink)
    text('id-objeto-t', o, label, 16, { w: shape.w - 48, align: 'center', fontFamily: display, fontWeight: 600 })
  }

  return ops
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const m = (id: Identity) => (id.metaforas[id.elegida] ?? id.metaforas[0]).metafora

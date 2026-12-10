// Medida de texto real (canvas con la misma fuente que pinta el lienzo) para los componentes de los estilos.
import { setMeasure } from '../shared/components/measure.ts'
import { getState, restore } from './store.ts'
import { relayout } from './layout.ts'
import { FONT_CSS } from './canvas/NodeView.tsx'

export function installMeasure() {
  const ctx = document.createElement('canvas').getContext('2d')!
  setMeasure((text, f) => {
    ctx.font = `${f.weight} ${f.size}px ${FONT_CSS[f.family] ?? FONT_CSS.Geist}`
    ctx.letterSpacing = `${f.letterSpacing ?? 0}px`
    return ctx.measureText(text).width
  })
  // Que las fuentes estén cargadas antes de que llegue la primera fila (si no, se mediría con la de reserva).
  for (const spec of ['700 15px "Geist Variable"', '400 13px "Geist Variable"', '700 17px "Geist Variable"', '700 32px "Newsreader Variable"', '400 16px "Hanken Grotesk"', '700 16px "Hanken Grotesk"', '400 16px "Doto Trazo"', '700 16px "Doto Trazo"', '500 16px "Instrument Sans Variable"', '500 16px "Host Grotesk Variable"', '600 16px "Schibsted Grotesk Variable"', '500 16px "Literata Variable"', '600 16px "Funnel Display Variable"', '700 16px "Bricolage Grotesque Variable"', '600 16px "Familjen Grotesk Variable"']) document.fonts.load(spec)
}

/**
 * Cuando terminan de cargar las fuentes, el auto layout se vuelve a calcular con la medida buena (antes se midió con
 * la de reserva). No es un cambio del usuario: no va al historial ni cuenta como «sin guardar».
 */
export function relayoutWhenFontsLoad() {
  const again = () => {
    const s = getState()
    const d = relayout({ ...s.doc })
    if (JSON.stringify(d.nodes) !== JSON.stringify(s.doc.nodes)) {
      window.dispatchEvent(new CustomEvent('trazo:relayout', { detail: { from: s.doc, to: d } }))
      restore({ doc: d })
    }
  }
  document.fonts.ready.then(again)
  document.fonts.addEventListener('loadingdone', again)
}

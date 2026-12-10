// Estado visual de los agentes (cursores, recuadros, halos). Lo pinta la capa de superposición.
import type { Rect } from '../store.ts'

export interface Halo {
  id: string | null
  rect: Rect
  p: number
  kind: 'ring' | 'ghost' | 'fixed'
}

/** Un cursor de Claude. En un turno normal hay uno; en variantes, uno por variante. */
export interface AgentVis {
  name: string
  cursor: { x: number; y: number; alpha: number; verb: string }
  /** Nodo que el agente tiene "agarrado"; el recuadro sigue sus valores animados. */
  boxId: string | null
  boxTag: string
  boxAlpha: number
}

export const vis = {
  agents: [] as AgentVis[],
  halos: [] as Halo[],
}

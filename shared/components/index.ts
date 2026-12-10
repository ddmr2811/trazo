// Componentes de los estilos: la IA manda una operación «component» con datos y aquí se convierte en nodos.
// Para añadir uno: un módulo con su esquema y su build, y una línea en COMPONENTS.
import type { z } from 'zod'
import type { Doc, NodeType, TNode } from '../ops.ts'
import { chapter, index } from './carta.ts'

/** Nodo a crear: lo que no se diga toma el valor por defecto de su tipo. Los padres van antes que los hijos. */
export type NodeSpec = Partial<TNode> & { id: string; type: NodeType; parent: string }

export interface BuildCtx {
  doc: Doc
  id: string
  parent: TNode
  y: number
  data: unknown
  /** Primer número de plato, cuando se rehace un capítulo para renumerar. */
  start?: number
}

export interface Component {
  /** Etiqueta del recuadro del agente mientras lo compone. */
  label: string
  schema: z.ZodType
  /** Nodos del componente. Los de primer nivel (parent = ctx.parent.id) se apilan en orden. */
  build(ctx: BuildCtx): NodeSpec[]
  /** Después de aplicarlo (p. ej. renumerar la carta). `rebuild` rehace un componente en su sitio. */
  after?(doc: Doc, page: string, rebuild: (doc: Doc, id: string, start: number) => Doc): Doc
}

export const COMPONENTS: Record<string, Component> = {
  'carta-capitulo': chapter,
  'carta-indice': index,
}

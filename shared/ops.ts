// Formato de documento y operaciones de la IA. Lo comparten el navegador y el servidor.
import { z } from 'zod'

export const NODE_TYPES = ['frame', 'rect', 'ellipse', 'text', 'image', 'path'] as const
export type NodeType = (typeof NODE_TYPES)[number]

export const FONTS = ['Geist', 'Newsreader', 'Geist Mono', 'Hanken Grotesk', 'Doto Trazo', 'Instrument Sans', 'Host Grotesk', 'Schibsted Grotesk', 'Literata', 'Funnel Display', 'Bricolage Grotesque', 'Familjen Grotesk'] as const
export type Font = (typeof FONTS)[number]

export const colorSchema = z
  .string()
  .regex(/^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|transparent)$/, 'color: usa #rrggbb, #rrggbbaa o transparent')

const num = (min: number, max: number) => z.number().finite().min(min).max(max)

export const shadowSchema = z.object({
  x: num(-200, 200),
  y: num(-200, 200),
  blur: num(0, 400),
  color: colorSchema,
})
export type Shadow = z.infer<typeof shadowSchema>

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,48}$/, 'id: letras, números, - o _')

/** Relleno extra (encima del color base): sólido, degradado lineal o radial, o grano (ruido de película). */
// La IA escribe a menudo solo las paradas (sin «from»: la primera; el grano, blanco) o más de las que caben.
export const paintSchema = z.preprocess((v) => {
  if (!v || typeof v !== 'object') return v
  let p = v as { from?: unknown; type?: unknown; stops?: { color?: unknown }[] }
  // Más de 6 paradas: se quedan 6 repartidas (la primera y la última siempre), en vez de perder el frame entero.
  if (Array.isArray(p.stops) && p.stops.length > 6) { const st = p.stops; p = { ...p, stops: [0, 1, 2, 3, 4, 5].map((i) => st[Math.round((i * (st.length - 1)) / 5)]) } }
  if (p.from !== undefined) return p
  const from = Array.isArray(p.stops) ? p.stops[0]?.color : p.type === 'grain' ? '#FFFFFF' : undefined
  return from === undefined ? p : { ...p, from }
}, z.object({
  type: z.enum(['solid', 'linear', 'radial', 'grain']),
  from: colorSchema,
  to: colorSchema.optional(),
  /** Grados del degradado lineal (0 = de abajo arriba, 90 = de izquierda a derecha, como en CSS). */
  angle: num(-360, 360).optional(),
  /** Paradas del degradado (posición de 0 a 100 %): mandan sobre from y to. */
  stops: z.array(z.object({ color: colorSchema, at: num(0, 100) })).min(2).max(6).optional(),
  /** Degradado radial: centro (x e y en % de la caja) y radios de la elipse (% del ancho y del alto). */
  at: z.tuple([num(-100, 200), num(-100, 200)]).optional(),
  size: z.tuple([num(1, 400), num(1, 400)]).optional(),
  /** Grano: cuánto se ve el ruido (0,02–0,12); su color es from. */
  amount: num(0, 0.3).optional(),
  /** Solo en este modo de las variables (light o dark): fondos distintos en claro y en oscuro. */
  mode: z.string().max(30).optional(),
}))
export type Paint = z.infer<typeof paintSchema>

/** Auto layout de un frame (como flex): dirección, hueco, márgenes interiores y alineación. */
export const layoutSchema = z.object({
  dir: z.enum(['row', 'column']),
  gap: num(0, 2000).default(0),
  /** Arriba, derecha, abajo, izquierda. */
  pad: z.tuple([num(0, 2000), num(0, 2000), num(0, 2000), num(0, 2000)]).default([0, 0, 0, 0]),
  /** En el eje cruzado. */
  align: z.enum(['start', 'center', 'end', 'stretch']).default('start'),
  /** En el eje principal. */
  justify: z.enum(['start', 'center', 'end', 'between']).default('start'),
  /** Fila que pasa a la línea siguiente cuando no cabe (enlaces de un pie en el móvil), con el mismo hueco entre líneas. */
  wrap: z.boolean().optional(),
})
export type Layout = z.infer<typeof layoutSchema>
const sizing = z.enum(['fixed', 'hug', 'fill'])

/** Tratamiento común de las fotos de una marca: trama (16 colores con trama Bayer; con tinta y papel, a dos tintas),
 * duotono (sombras en tinta, luces en papel), grano (película) o mono (blanco y negro sobre papel). */
export const treatSchema = z.object({
  type: z.enum(['trama', 'duotono', 'grano', 'mono']),
  ink: colorSchema.optional(),
  paper: colorSchema.optional(),
})
export type Treat = z.infer<typeof treatSchema>
/** La idea de la marca en una frase y el tratamiento que sale de ella (se aplica a todas las fotos del documento). */
/** Propuestas de símbolo (el trazado ya a mano), con lo que vio el juez sin contexto y su nota. */
export const symbolSchema = z.object({ objeto: z.string().max(120), path: z.string().max(20000), fillRule: z.enum(['nonzero', 'evenodd']), visto: z.string().max(120).optional(), nota: z.number().optional() })
export const brandSchema = z.object({ idea: z.string().max(300), image: treatSchema.nullable().optional(), simbolos: z.array(symbolSchema).max(3).optional(), simbolo: z.number().int().min(0).max(2).optional() })
export type Brand = z.infer<typeof brandSchema>

/** Lo que solo importa en la web exportada: enlace (#id o https), pegajoso, scroll horizontal y color de estado. */
export const webSchema = z.object({
  sticky: z.boolean().optional(),
  link: z.string().max(2000).regex(/^(#[A-Za-z0-9_-]+|https:\/\/)/, 'link: #id o https://').optional(),
  scrollX: z.boolean().optional(),
  status: colorSchema.optional(),
  /** Formulario: este frame es un <form> en la web exportada (con su campo trampa «website» oculto). */
  form: z.boolean().optional(),
  /** Campo real en la web exportada sobre el frame dibujado: texto, email, teléfono, área, casilla, opción o enviar. */
  input: z.object({
    type: z.enum(['text', 'email', 'tel', 'textarea', 'checkbox', 'radio', 'submit', 'select']),
    /** Opciones de un desplegable (la primera, la de «elige»). */
    options: z.array(z.string().max(80)).max(16).optional(),
    name: z.string().max(40).regex(/^[a-z][a-z0-9_-]*$/i).optional(),
    required: z.boolean().optional(),
    autocomplete: z.string().max(40).optional(),
  }).optional(),
  /** Gesto de movimiento de la marca (shared/motion.ts): se ve en la web exportada y en «Ver en movimiento». */
  motion: z.enum(['aterrizar', 'revelar', 'abrir', 'subir', 'encender', 'lupa']).optional(),
  /** Estilo Glass: este nodo es un control de cristal del kit Liquid Glass (al exportar a React, su componente real). */
  glass: z.object({
    c: z.enum(['button', 'tabs', 'card', 'switch', 'checkbox', 'badge', 'input']),
    material: z.enum(['clear', 'tinted']).optional(),
    size: z.enum(['sm', 'md', 'lg']).optional(),
    checked: z.boolean().optional(),
  }).optional(),
  /** Botón de tema: en la web exportada alterna claro y oscuro (y recuerda la elección). */
  theme: z.boolean().optional(),
  /** Solo se ve en este modo (p. ej. la palabra «Claro» del botón de tema, que se lee en oscuro). */
  mode: z.string().max(30).optional(),
  /** Este frame (390 de ancho) es la versión móvil de la web: la exportación lo enseña en pantallas estrechas. */
  mobile: z.boolean().optional(),
  /** Pestaña de un grupo: al pulsarla se ve su panel (web.panel con el mismo grupo e índice). on: la activa al empezar. */
  tab: z.object({ group: z.string().max(30), i: z.number().int().min(0).max(11), on: z.boolean().optional() }).optional(),
  panel: z.object({ group: z.string().max(30), i: z.number().int().min(0).max(11) }).optional(),
  /** Botón que desplaza un carrusel (un frame con scrollX) a un lado. */
  scroll: z.object({ target: z.string().max(48), dir: z.union([z.literal(-1), z.literal(1)]) }).optional(),
})

export const propsSchema = z
  .object({
    name: z.string().max(80),
    x: num(-100000, 100000),
    y: num(-100000, 100000),
    w: num(0, 20000),
    h: num(0, 40000),
    fill: colorSchema,
    stroke: colorSchema,
    strokeWidth: num(0, 64),
    radius: num(0, 5000),
    opacity: num(0, 1),
    shadow: shadowSchema.nullable(),
    hidden: z.boolean(),
    clip: z.boolean(),
    text: z.string().max(4000),
    fontSize: num(4, 480),
    fontWeight: num(100, 900),
    fontFamily: z.enum(FONTS),
    align: z.enum(['left', 'center', 'right']),
    lineHeight: num(0.6, 4),
    letterSpacing: num(-20, 60),
    /** Foto que no lleva el tratamiento de la marca (una captura de interfaz, un retrato que no debe tocarse). */
    rawImage: z.boolean(),
    src: z.string().max(4_000_000).regex(/^(https:\/\/|data:image\/|foto:|obra:|carpeta:|ref:|$)/, 'src: https://, data:image/, foto:, obra:, carpeta: o ref:'),
    layout: layoutSchema.nullable(),
    /** Ancho y alto: fijo, ajustado al contenido (hug) o rellenar el padre con auto layout (fill). */
    sizeW: sizing,
    sizeH: sizing,
    rotation: num(-360, 360),
    flipX: z.boolean(),
    flipY: z.boolean(),
    fills: z.array(paintSchema).max(8),
    /** Trazado (tipo path): «d» de SVG en coordenadas de `vb` (se estira a w × h). */
    path: z.string().max(200_000),
    vb: z.tuple([num(0.000001, 100000), num(0.000001, 100000)]),
    cap: z.enum(['round', 'butt', 'square']),
    join: z.enum(['round', 'miter', 'bevel']),
    fillRule: z.enum(['nonzero', 'evenodd']),
    /** Icono de Lucide por nombre (kebab-case, en inglés): el servidor lo convierte en trazado. */
    icon: z.string().max(60),
    /** Componente principal (frame). */
    main: z.boolean(),
    /** Conjunto de variantes (frame cuyos hijos son componentes con variantProps). */
    set: z.boolean(),
    variantProps: z.record(z.string().max(40), z.string().max(40)),
    /** Instancia de un componente principal; sus hijos los pone Trazo. */
    instanceOf: idSchema,
    /** Cambios de la instancia: { idDelNodoEnElPrincipal: { text, fill, … } }, con "$self" para la propia instancia. */
    overrides: z.record(z.string().max(60), z.record(z.string(), z.unknown())),
    /** Frame de un componente donde cada instancia pone su propio contenido. */
    slot: z.boolean(),
    /** Enlace, pegajoso, scroll horizontal o color de una etiqueta de estado (solo cambia la web exportada y su vista). */
    web: webSchema,
    /** Propiedades atadas a variables: { fill: "color-primario" }. */
    bind: z.record(z.string().max(30), idSchema),
    /** Modo de las variables para este frame y lo de dentro (p. ej. "dark"). */
    themeMode: z.string().max(30),
  })
  .partial()
export type Props = z.infer<typeof propsSchema>

export const variableSchema = z.object({
  id: idSchema,
  name: z.string().max(60),
  type: z.enum(['color', 'number', 'string', 'boolean']),
  values: z.record(z.string().max(30), z.union([z.string().max(400), z.number(), z.boolean()])),
})

const label = z.string().max(120).optional()

export const opSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('note'), text: z.string().max(400) }),
  /** Modo «Mejorar web»: un texto que cambia respecto a la referencia, para que el dueño lo apruebe o lo deje como estaba. */
  z.object({ op: z.literal('cambio'), id: idSchema, antes: z.string().max(600), despues: z.string().max(600), motivo: z.string().max(200), label }),
  z.object({
    op: z.literal('create'),
    id: idSchema,
    type: z.enum(NODE_TYPES),
    parent: idSchema.nullable().optional(),
    index: z.number().int().min(0).optional(),
    props: propsSchema.default({}),
    /** Colocar debajo del hijo más bajo del padre (props.y es el hueco) y hacer crecer el padre. */
    stack: z.boolean().optional(),
    label,
  }),
  z.object({ op: z.literal('update'), id: idSchema, props: propsSchema, label }),
  z.object({
    op: z.literal('move'),
    id: idSchema,
    x: num(-100000, 100000).optional(),
    y: num(-100000, 100000).optional(),
    parent: idSchema.nullable().optional(),
    index: z.number().int().min(0).optional(),
    label,
  }),
  z.object({ op: z.literal('delete'), id: idSchema, label }),
  /** Crea una página (si no existe) y pasa a ella: lo que venga después se dibuja ahí. */
  z.object({ op: z.literal('page'), id: idSchema, name: z.string().max(80).optional(), label }),
  /** Crea o cambia una variable del sistema de diseño. */
  z.object({ op: z.literal('brand'), id: idSchema.default('marca'), idea: z.string().max(300), image: treatSchema.nullable().optional(), simbolos: z.array(symbolSchema).max(3).optional(), simbolo: z.number().int().min(0).max(2).optional(), label }),
  z.object({ op: z.literal('var'), id: idSchema, name: z.string().max(60).optional(), type: z.enum(['color', 'number', 'string', 'boolean']), values: variableSchema.shape.values, label }),
  /** Componente de un estilo (shared/components): la IA manda datos y Trazo calcula la geometría. */
  z.object({
    op: z.literal('component'),
    component: z.string().max(48),
    id: idSchema,
    parent: idSchema,
    index: z.number().int().min(0).optional(),
    /** Sin y: se apila debajo del hijo más bajo del padre. */
    y: num(-100000, 100000).optional(),
    data: z.unknown(),
    label,
  }),
])
export type Op = z.infer<typeof opSchema>

export interface TNode {
  id: string
  type: NodeType
  name: string
  parent: string | null
  children: string[]
  x: number
  y: number
  w: number
  h: number
  fill: string
  stroke: string
  strokeWidth: number
  radius: number
  opacity: number
  shadow: Shadow | null
  hidden: boolean
  clip: boolean
  text: string
  fontSize: number
  fontWeight: number
  fontFamily: Font
  align: 'left' | 'center' | 'right'
  lineHeight: number
  letterSpacing: number
  src: string
  rawImage?: boolean
  /** Solo en frames de variante: de qué frame es variante y su letra (A, B, C). */
  variant?: Variant
  layout?: Layout | null
  sizeW?: 'fixed' | 'hug' | 'fill'
  sizeH?: 'fixed' | 'hug' | 'fill'
  rotation?: number
  flipX?: boolean
  flipY?: boolean
  fills?: Paint[]
  /** Grupo: un frame sin fondo que se ajusta a lo que contiene (Ctrl+G). */
  group?: boolean
  path?: string
  vb?: [number, number]
  cap?: 'round' | 'butt' | 'square'
  join?: 'round' | 'miter' | 'bevel'
  fillRule?: 'nonzero' | 'evenodd'
  icon?: string
  main?: boolean
  set?: boolean
  variantProps?: Record<string, string>
  instanceOf?: string
  overrides?: Record<string, Record<string, unknown>>
  /** En los hijos de una instancia: el nodo del principal del que salen. */
  ref?: string
  slot?: boolean
  bind?: Record<string, string>
  themeMode?: string
  /** Raíz de un componente: cuál y los datos con los que se rehace. */
  component?: string
  data?: unknown
  /** Fila de plato de una carta: el precio y el número como datos, no solo como texto. */
  dish?: DishData
  /** Relleno de puntos en horizontal (los puntos de una fila de plato). */
  pattern?: 'dots'
  /** Cómo se comporta al exportar a HTML. */
  web?: WebHints
  /** De dónde sale la foto (banco, autor, licencia y enlace), para citarla o pagarla. */
  credit?: { source: string; author: string; license: string; link: string; authorLink?: string }
}

export interface DishData {
  n: number
  name: string
  price: number | null
  price2?: number | null
  labels?: [string, string]
  sub?: string
}

export interface WebHints {
  /** Se queda arriba al hacer scroll (position: sticky). */
  sticky?: boolean
  /** Enlace: "#id-del-nodo" o https://… */
  link?: string
  /** Desplazamiento horizontal si el contenido no cabe. */
  scrollX?: boolean
  /** Etiqueta de estado: su color; fondo, texto y borde salen de él con color-mix (EST-008). */
  status?: string
  /** Estilo Glass: control de cristal del kit Liquid Glass. */
  glass?: Glass
  /** Gesto de movimiento de la marca. */
  motion?: Gesture
  /** Formulario y campos reales en la web exportada. */
  form?: boolean
  input?: { type: 'text' | 'email' | 'tel' | 'textarea' | 'checkbox' | 'radio' | 'submit' | 'select'; name?: string; required?: boolean; autocomplete?: string; options?: string[] }
  mobile?: boolean
  tab?: { group: string; i: number; on?: boolean }
  panel?: { group: string; i: number }
  scroll?: { target: string; dir: -1 | 1 }
  /** Botón de tema (claro / oscuro) en la web exportada. */
  theme?: boolean
  /** Solo se ve en este modo. */
  mode?: string
}
export type Gesture = 'aterrizar' | 'revelar' | 'abrir' | 'subir' | 'encender' | 'lupa'
export type Glass = { c: 'button' | 'tabs' | 'card' | 'switch' | 'checkbox' | 'badge' | 'input'; material?: 'clear' | 'tinted'; size?: 'sm' | 'md' | 'lg'; checked?: boolean }

export interface Variant {
  of: string
  label: string
}

/** Versión del formato. La 1 se migra sola al abrirla (src/doc.ts, migrateDoc). */
export const DOC_VERSION = 2

/** Variable del sistema de diseño: un valor por modo (claro, oscuro…). */
export interface Variable {
  id: string
  name: string
  type: 'color' | 'number' | 'string' | 'boolean'
  values: Record<string, string | number | boolean>
}

export interface Doc {
  format: 'trazo'
  version: 1 | 2
  name: string
  style?: string
  brand?: Brand
  variables?: Variable[]
  /** Páginas: la activa (`page`) es la que está en `root`; las demás guardan aquí su lista de nodos de nivel superior. */
  pages?: { id: string; name: string; root: string[] }[]
  page?: string
  /** Modos de las variables (por defecto light y dark) y el activo. */
  modes?: string[]
  mode?: string
  nodes: Record<string, TNode>
  root: string[]
}

const nodeSchema = propsSchema.required({ name: true, x: true, y: true, w: true, h: true }).extend({
  id: idSchema,
  type: z.enum(NODE_TYPES),
  parent: idSchema.nullable(),
  children: z.array(idSchema),
  variant: z.object({ of: idSchema, label: z.string().max(4) }).optional(),
  component: z.string().max(48).optional(),
  data: z.unknown().optional(),
  dish: z
    .object({ n: z.number().int().min(1), name: z.string().max(200), price: z.number().nullable(), price2: z.number().nullable().optional(), labels: z.tuple([z.string(), z.string()]).optional(), sub: z.string().max(300).optional() })
    .optional(),
  pattern: z.literal('dots').optional(),
  web: webSchema.optional(),
  group: z.boolean().optional(),
  ref: z.string().max(60).optional(),
  credit: z.object({ source: z.string().max(60), author: z.string().max(200), license: z.string().max(120), link: z.string().max(2000), authorLink: z.string().max(2000).optional() }).optional(),
})

export const docSchema = z.object({
  format: z.literal('trazo'),
  version: z.union([z.literal(1), z.literal(2)]),
  name: z.string().max(200),
  /** Estilo de organización activo (server/estilos). Sin él, se detecta por la petición; "ninguno" lo apaga. */
  style: z.string().max(48).optional(),
  brand: brandSchema.optional(),
  variables: z.array(variableSchema).max(500).optional(),
  pages: z.array(z.object({ id: idSchema, name: z.string().max(80), root: z.array(idSchema) })).max(100).optional(),
  page: idSchema.optional(),
  modes: z.array(z.string().max(30)).max(8).optional(),
  mode: z.string().max(30).optional(),
  nodes: z.record(z.string(), nodeSchema),
  root: z.array(idSchema),
})

/** Divide un flujo de texto en líneas JSON y valida cada una como operación. */
export class OpLineParser {
  private buf = ''
  private emit: (r: { ok: true; op: Op; line: string } | { ok: false; error: string; line: string }) => void
  constructor(emit: (r: { ok: true; op: Op; line: string } | { ok: false; error: string; line: string }) => void) {
    this.emit = emit
  }
  push(chunk: string) {
    this.buf += chunk
    let i: number
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i)
      this.buf = this.buf.slice(i + 1)
      this.line(line)
    }
  }
  end() {
    if (this.buf.trim()) this.line(this.buf)
    this.buf = ''
  }
  private line(raw: string) {
    const line = raw.trim().replace(/,$/, '')
    if (!line.startsWith('{')) return // vallas de código, texto suelto, líneas vacías
    let json: unknown
    try {
      json = JSON.parse(line)
    } catch {
      this.emit({ ok: false, error: 'JSON inválido', line })
      return
    }
    const r = opSchema.safeParse(json)
    if (r.success) this.emit({ ok: true, op: r.data, line })
    else this.emit({ ok: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), line })
  }
}

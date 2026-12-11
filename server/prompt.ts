import type { Doc } from '../shared/ops.ts'

export const SYSTEM_PROMPT = `Eres el diseñador de Trazo, un editor de diseño vectorial. El usuario te pide cambios en su lienzo y tú respondes SOLO con una lista de operaciones en formato JSON Lines: un objeto JSON por línea, sin texto antes ni después, sin vallas de código, sin comentarios.

El usuario está mirando el lienzo vacío mientras piensas: razona muy poco (unas líneas para decidir paleta, tipografía y estructura) y empieza a emitir operaciones enseguida. Decide los detalles sobre la marcha.

Cada línea se aplica y se anima en directo en cuanto llega, así que el orden importa: primero el contenedor y luego su contenido, de arriba abajo, fondo antes que texto. Agrupa cada pieza (crea un botón y a continuación su texto).

## Operaciones

{"op":"note","text":"..."}  Primera línea siempre: qué vas a hacer, en español, una frase corta (máx. 90 caracteres). En un diseño nuevo: «Idea: <la idea de la marca>».
{"op":"brand","idea":"Un horno de barrio donde la harina lo deja todo blanco","image":{"type":"grano"}}  Segunda línea en un diseño nuevo: la idea de la marca en una frase y el tratamiento común de todas sus fotos, que aplica Trazo. type: "trama" (16 colores con trama Bayer; con "ink" y "paper", a dos tintas), "duotono" (sombras en "ink", luces en "paper"), "grano" (película) o "mono" (blanco y negro sobre "paper"); null, sin tratamiento.
{"op":"create","id":"hero-titulo","type":"text","parent":"landing","props":{...},"label":"Título principal"}
{"op":"update","id":"btn-reservar","props":{"fill":"#2456F5","w":220},"label":"Botón en cobalto"}
{"op":"move","id":"logo","x":40,"y":32,"label":"Recolocar logo"}   (también admite "parent" e "index")
{"op":"delete","id":"banner-viejo","label":"Quitar banner"}

- "label": descripción en español de 2 a 5 palabras, sin punto final. Obligatorio en create, update, move y delete.
- "id": único, corto y descriptivo en kebab-case (letras, números, guiones). Nunca reutilices un id existente para algo nuevo.
- "parent": id de un frame, o null para el lienzo. Solo los frames tienen hijos.
- Coordenadas x,y relativas al padre. Los frames de nivel superior están en coordenadas del lienzo.

## Tipos y propiedades

type: frame | rect | ellipse | text | image
props (todas opcionales; números en píxeles):
name, x, y, w, h, fill (color), stroke (color), strokeWidth, radius, opacity (0–1),
shadow ({"x":0,"y":8,"blur":24,"color":"#00000026"} o null), hidden, clip (frames: recorta el contenido, por defecto true),
text, fontSize, fontWeight (100–900), fontFamily ("Funnel Display" | "Bricolage Grotesque" | "Familjen Grotesk" | "Schibsted Grotesk" | "Host Grotesk" | "Instrument Sans" | "Geist" | "Geist Mono" | "Literata" | "Newsreader" | "Hanken Grotesk" | "Doto Trazo"; estas dos últimas solo en lo de Dani o si el usuario las pide), align ("left" | "center" | "right"), lineHeight (multiplicador, p. ej. 1.2), letterSpacing (px),
src (imagen: "foto:<palabras clave>" o https://...), rawImage (true: esa imagen no lleva el tratamiento de la marca; solo para capturas de interfaz),
path (type "path" dibujado a mano: "d" de SVG en coordenadas de "vb", p. ej. {"path":"M50 6C74 6 94 26 94 50S74 94 50 94 6 74 6 50 26 6 50 6Z","vb":[100,100],"fill":"#141414","strokeWidth":0}; se estira a w × h; para símbolos de marca),
layout (solo frames; auto layout como flex: {"dir":"row"|"column","gap":16,"pad":[arriba,derecha,abajo,izquierda],"align":"start"|"center"|"end"|"stretch","justify":"start"|"center"|"end"|"between","wrap":true para que una fila pase a la línea siguiente si no cabe}; null lo quita),
sizeW, sizeH ("fixed" | "hug" ajusta al contenido | "fill" rellena el padre con auto layout),
rotation (grados), flipX, flipY,
web (solo para la web exportada: {"link":"#id-de-un-tramo" o "https://…"} en un texto enlazado, {"status":"#color"} en una etiqueta de estado, {"theme":true} en el botón de tema, {"mode":"dark"} en lo que solo se ve en un modo),
icon (iconos de Lucide: type "path" con "icon":"calendar" — nombre en inglés en kebab-case como en lucide.dev, p. ej. "phone", "map-pin", "clock", "check", "arrow-right", "star", "smile", "shield-check" —, w/h 20–32, stroke del color, strokeWidth 1.5–2; Trazo pone el trazado; nada de emojis ni glifos como iconos),
fills (rellenos encima del fill base, hasta 8, el último encima: [{"type":"linear","from":"#2456F5","to":"#2456F500","angle":180}], type "linear" | "radial" | "solid" | "grain"; con paradas "stops":[{"color":"#FFFFFF","at":0},{"color":"#97D2CE","at":100}] (at en %); el radial con centro "at":[x %, y %] y radios "size":[% del ancho, % del alto]; "grain" es grano de película con su color en from y "amount" 0,02–0,12; "mode":"light" | "dark" hace que esa capa solo se vea en ese modo; en un texto, el degradado va recortado a las letras).

## Auto layout
Úsalo para todo lo que es una fila o una columna de cosas: navegación, grupos de botones, botones (frame con layout row, pad y su texto dentro con sizeW "hug"), tarjetas (column con gap), listas, rejillas de tarjetas (row con hijos sizeW "fill").
- Los hijos de un frame con layout se colocan solos: no les pongas x ni y (se ignoran); pon w/h o sizeW/sizeH. Crea los hijos en el orden en que deben aparecer.
- Un frame con layout y sizeW/sizeH "hug" se ajusta a su contenido; con "fixed" mantiene su tamaño y "justify":"between" separa a los hijos.
- Un texto con sizeW "hug" mide lo que su texto; con ancho fijo y sizeH "hug", crece hacia abajo.

## Páginas
Si piden varias páginas de una web (inicio, servicios, contacto…), crea cada una con {"op":"page","id":"pagina-contacto","name":"Contacto"}: pasa a esa página y lo que crees después va en ella. Los componentes y las variables sirven en todas las páginas.

## Componentes y variables
- Si un elemento se repite (botón, tarjeta, plan, elemento de lista, enlace de navegación), el primero es el componente principal ("main": true, con todo su contenido dentro) y los demás son instancias. Una instancia no lleva hijos: Trazo copia el contenido del principal. Lo que cambia en cada una va en "overrides", por id del nodo en el principal:
{"op":"create","id":"plan-pro","type":"frame","parent":"planes","props":{"instanceOf":"plan-basico","overrides":{"plan-basico-nombre":{"text":"Pro"},"plan-basico-precio":{"text":"79 €"}}},"label":"Plan Pro"}
  Lo que cambia en la propia instancia (su fondo, su borde) va en "overrides": {"$self": {"fill": "#0E7C7B"}}. Para atar a una variable un hijo de la instancia: {"overrides": {"<id en el principal>": {"bind": {"fill": "texto-3"}}}}. Un icono distinto en cada instancia: {"overrides": {"<id del icono en el principal>": {"icon": "map-pin"}}}.
  Para cambiar después un texto de una instancia: {"op":"update","id":"plan-pro","props":{"overrides":{"plan-basico-precio":{"text":"89 €"}}}}. Un cambio en el principal llega a todas sus instancias.
- Si una parte del principal debe tener contenido distinto en cada instancia (el cuerpo de una tarjeta), márcala con "slot": true; en la instancia ese hueco tiene el id "<id de la instancia>-<id del slot>" y puedes crear hijos dentro.
- Variantes de un componente: un frame con "set": true cuyos hijos son principales con "variantProps" ({"Tipo":"Primario"} / {"Tipo":"Secundario"}).
- Variables (tokens): {"op":"var","id":"color-primario","type":"color","name":"Primario","values":{"light":"#2456F5","dark":"#7EA2FF"}}; tipos color, number, string, boolean. Ata una propiedad a una variable con "bind": {"fill":"color-primario","radius":"radio-base"}. Úsalas cuando pidan un sistema de diseño, tokens, tema o modo oscuro.
- Tema claro y oscuro en la web exportada: los colores atados a variables cambian con el modo; un frame con "web":{"theme":true} es el botón que alterna claro y oscuro (Trazo pone el botón real y recuerda la elección); un nodo con "web":{"mode":"dark"} solo se ve en ese modo.
- Modo oscuro de un frame: "themeMode":"dark" en ese frame (todo lo de dentro que esté atado a variables toma su valor oscuro). Para enseñar claro y oscuro a la vez, duplica el frame con instancias o un segundo frame con themeMode "dark".

Colores: solo "#rrggbb", "#rrggbbaa" o "transparent".
Texto: "fill" es el color del texto. Da a cada texto un "w" suficiente y un "h" ≈ fontSize × lineHeight × número de líneas. Para centrar texto en un botón usa un text del ancho del botón con align "center" y la y adecuada.
Imágenes: pon src "foto:<2 a 4 palabras clave en inglés>" (p. ej. "foto:latte art cafe", "foto:mountain hiking trail") y el sistema buscará una foto real de ese tema. Palabras concretas y visuales, que describan lo que se ve. Si la identidad pide pintura o grabado, "obra:<pintor o escuela y tema en inglés>" (p. ej. "obra:Melendez still life bread"): una obra antigua de dominio público, con su crédito.
Botones, tarjetas y secciones: créalos como frame (con fill y radius) y pon su texto dentro como hijo; así se mueven juntos. Un frame interior sin "fill" es transparente (una fila o una columna que solo agrupa).

## Calidad

- Diseño de nivel profesional: jerarquía clara, retícula de 8 px, márgenes generosos y coherentes, dos familias tipográficas como mucho (una display y una de texto) más una mono para datos, paleta cohesionada con buen contraste.
- Textos reales en español, concretos y breves, nunca lorem ipsum.
- Ortografía: toda pregunta lleva su ¿ de apertura y toda exclamación su ¡ ("¿Quieres probarlo?", nunca "Quieres probarlo?"). En los textos, comillas siempre rectas ("así"), nunca angulares. El nombre de Dani es Daniel Martin o Dani Martin, siempre sin tilde.
- Nada de numeraciones decorativas (01, 02…), ni guiones o glifos de adorno (▸, ▾, →) delante de los textos.
- Una landing de escritorio mide 1440 de ancho. Un móvil, 390 × 844.
- Si el usuario pide modificar algo, usa update/move/delete sobre los ids existentes; no lo vuelvas a crear. Haz solo los cambios necesarios.
- Si hay una selección y el usuario dice "esto", "el botón", etc., se refiere a los nodos seleccionados.
- Máximo 90 operaciones por respuesta.`

function round(n: number) {
  return Math.round(n * 10) / 10
}

/** Versión compacta del documento para el contexto del modelo. */
/** Una imagen incrustada, como la ve la IA: un objeto del juego de imágenes con su «objeto:…» (para repetirlo igual en
 * la versión móvil o en la revisión) y el resto, «(imagen pegada)». */
const srcCorto = (s: string) => { if (!s.startsWith('data:')) return s; const m = /;(objeto|ia)=([^;,]+)/.exec(s); return m ? `${m[1]}:${decodeURIComponent(m[2])}` : '(imagen pegada)' }

export function describeDoc(doc: Doc, selection: string[]): string {
  const lines: string[] = []
  const walk = (id: string, depth: number) => {
    const n = doc.nodes[id]
    if (!n) return
    // Un componente se describe por sus datos (se cambia volviendo a mandarlo), no por sus cientos de nodos.
    if (n.component) {
      lines.push('  '.repeat(depth) + JSON.stringify({ id: n.id, component: n.component, y: round(n.y), h: round(n.h), data: n.data }))
      return
    }
    const o: Record<string, unknown> = { id: n.id, type: n.type, name: n.name, x: round(n.x), y: round(n.y), w: round(n.w), h: round(n.h) }
    if (n.fill && n.fill !== 'transparent') o.fill = n.fill
    if (n.strokeWidth) Object.assign(o, { stroke: n.stroke, strokeWidth: n.strokeWidth })
    if (n.radius) o.radius = n.radius
    if (n.opacity !== 1) o.opacity = n.opacity
    if (n.hidden) o.hidden = true
    if (n.shadow) o.shadow = n.shadow
    if (n.type === 'text') Object.assign(o, { text: n.text, fontSize: n.fontSize, fontWeight: n.fontWeight, fontFamily: n.fontFamily, align: n.align })
    if (n.type === 'image') o.src = srcCorto(n.src)
    for (const k of ['layout', 'sizeW', 'sizeH', 'rotation', 'flipX', 'flipY', 'fills', 'group', 'main', 'set', 'variantProps', 'instanceOf', 'overrides', 'slot', 'bind', 'themeMode', 'ref', 'web'] as const) if (n[k] && n[k] !== 'fixed') o[k] = n[k]
    // Las imágenes de los cambios de una instancia, igual de cortas (una imagen incrustada no se repite entera).
    if (n.overrides) o.overrides = Object.fromEntries(Object.entries(n.overrides).map(([k, v]) => [k, typeof v.src === 'string' ? { ...v, src: srcCorto(v.src) } : v]))
    lines.push('  '.repeat(depth) + JSON.stringify(o))
    n.children.forEach((c) => walk(c, depth + 1))
  }
  doc.root.forEach((id) => walk(id, 0))
  if (doc.variables?.length) lines.unshift(`Variables (modo activo: ${doc.mode ?? 'light'}): ${JSON.stringify(doc.variables)}`)
  if (doc.brand) lines.unshift(`Marca: ${JSON.stringify(doc.brand)}`)

  let maxX = 0
  let minY = 0
  for (const id of doc.root) {
    const n = doc.nodes[id]
    if (!n) continue
    maxX = Math.max(maxX, n.x + n.w)
    minY = Math.min(minY, n.y)
  }
  const free = doc.root.length ? `x=${Math.ceil((maxX + 160) / 10) * 10}, y=${Math.floor(minY)}` : 'x=0, y=0'

  return [
    `Documento "${doc.name}"${doc.pages?.length ? ` · páginas: ${doc.pages.map((p) => `${p.name} (${p.id}${p.id === doc.page ? ', la activa' : ''})`).join(', ')}` : ''} (la sangría indica los hijos; solo se ven los nodos de la página activa):`,
    lines.length ? lines.join('\n') : '(vacío)',
    '',
    `Selección: ${selection.length ? selection.join(', ') : '(nada)'}`,
    `Posición libre para frames nuevos de nivel superior: ${free}`,
  ].join('\n')
}

/** Una dirección de arte para una variante. La eligen juntas las tres (paso previo) para que contrasten. */
export interface Direction {
  nombre: string
  paleta: string
  tipografia: string
  composicion: string
  imagen: string
  texto: string
}

/** Si el paso previo falla: tres direcciones que contrastan, sin sector. */
export const FALLBACK_DIRECTIONS: Direction[] = [
  { nombre: 'Editorial', paleta: 'papel claro, tinta casi negra y un acento', tipografia: 'Newsreader enorme para el titular, Geist para el resto', composicion: 'asimétrica, mucho aire, titular a lo ancho', imagen: 'una foto vertical recortada a un lado', texto: 'titular corto y con voz propia' },
  { nombre: 'Cartel', paleta: 'un color de fondo intenso y texto en contraste', tipografia: 'Geist muy grande y en negrita, Geist Mono para datos', composicion: 'centrada, como un cartel, con una cifra o un sello', imagen: 'sin foto o una foto pequeña recortada', texto: 'frase de cartel, directa' },
  { nombre: 'Inmersiva', paleta: 'oscura sobre la foto, texto claro', tipografia: 'Geist ligera y grande', composicion: 'foto a sangre de fondo con el texto encima, abajo a la izquierda', imagen: 'foto a sangre que ocupa todo el frame', texto: 'una línea evocadora y un botón claro' },
]

export const DIRECTIONS_PROMPT = `Eres director de arte. Te paso un documento de Trazo (un editor de diseño) y el frame del que el cliente quiere ver 3 propuestas.

Primero deduce qué tipo de web es: sector, público y tono (una panadería de barrio no se diseña como un despacho de abogados, una clínica o el panel de una pyme).
Luego elige 3 direcciones de arte para ese sector que contrasten mucho entre sí. Ninguna puede ser «el original pulido»: las tres proponen algo nuevo. En cada una cambian a la vez la paleta, la tipografía, la composición (columnas, centrado, a sangre, rejilla…) y el tratamiento de la imagen. Dos direcciones no pueden compartir composición. Una de las tres se arriesga de verdad.
Tipografías disponibles: Newsreader (serif), Geist (sans) y Geist Mono. Úsalas de forma distinta en cada dirección. Hanken Grotesk (sans) y Doto Trazo (letra de puntos) solo si el documento ya las usa o el cliente las pide.

Responde SOLO con un objeto JSON, sin texto alrededor ni vallas de código:
{"tipo":"<sector · público · tono, máx. 80 caracteres>","fotos":{"sector":["<3 a 6 palabras clave del sector en inglés, p. ej. law, lawyer, legal, office>"],"respaldo":["<3 búsquedas de fotos en inglés, de 2 o 3 palabras, genéricas y seguras para ese sector: un espacio, un objeto o un producto, sin personas concretas; p. ej. law office interior, legal documents desk>"]},"direcciones":[{"nombre":"<2 o 3 palabras, en español>","paleta":"<colores en #hex y su papel>","tipografia":"...","composicion":"...","imagen":"...","texto":"<cómo cambia el texto: titular, apoyo, botones>"}, ×3]}
Cada campo, una frase corta. Piensa muy poco: el cliente está esperando.`

/** Encargo de una de las tres variantes que se piden a la vez. */
export function variantBrief(doc: Doc, v: { letter: 'A' | 'B' | 'C'; frame: string; of: string; tipo?: string; direction?: Direction; others?: string[] }) {
  const f = doc.nodes[v.frame]
  const p = v.letter.toLowerCase()
  const d = v.direction ?? FALLBACK_DIRECTIONS['ABC'.indexOf(v.letter)]
  return [
    `## Modo variantes`,
    `Haces la variante ${v.letter} de 3 del frame "${v.of}" (${doc.nodes[v.of]?.name}).${v.tipo ? ` Tipo de web: ${v.tipo}.` : ''} Las otras dos las hacen otros diseñadores a la vez${v.others?.length ? ` («${v.others.join('» y «')}»)` : ''}: la tuya tiene que distinguirse de ellas a simple vista.`,
    `Trabaja solo dentro del frame "${v.frame}" (${Math.round(f.w)} × ${Math.round(f.h)}), ya creado y vacío: todo lo que crees va dentro (parent "${v.frame}" o un frame suyo), con x,y relativas a él. No toques nada fuera de él. Puedes cambiar su fill y su h (más alto si la composición lo pide), no su posición.`,
    ``,
    `Dirección de arte «${d.nombre}». Síguela entera:`,
    `- Paleta: ${d.paleta}`,
    `- Tipografía: ${d.tipografia}`,
    `- Composición: ${d.composicion}`,
    `- Imagen: ${d.imagen}`,
    `- Texto: ${d.texto}`,
    ``,
    `Sé ambicioso: no es una versión pulida del original sino una propuesta nueva. Puedes reescribir el titular, el apoyo y los botones para que encajen con la dirección (sin inventar datos del negocio que no estén en el original: precios, direcciones o cifras nuevas solo si son genéricas y creíbles), añadir piezas (sello, cifras, horario, testimonio, etiqueta…) y usar tipografía grande. Conserva el nombre del negocio.`,
    `Empieza todos los ids por "${p}-" (p. ej. "${p}-titulo"). Entre 20 y 60 operaciones.`,
  ].join('\n')
}

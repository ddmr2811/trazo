// Capa de gusto: reglas de diseño destiladas en bloques cortos que se añaden al prompt según el encargo, con paletas
// y parejas de letra opcionales de ~/.claude/skills/design-taste-frontend/library. Para lo personal de Dani manda el kit «dm».
// El movimiento entra (tasteskill motion.md, moments.md, effects y scenes, revisado con review-animations): tres capas
// que exporta Trazo (shared/motion.ts). Fuera solo la accesibilidad de código (aria, foco, teclado), que pone el exportador.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

export type Kind = 'place' | 'service' | 'product' | 'software' | 'app' | 'personal'

const LIB = `${homedir()}/.claude/skills/design-taste-frontend/library/`
type Palette = { id: string; name: string; trades: string[]; bg: string; surface: string; ink: string; muted: string; accent: string; accentInk: string; note: string; tags: string[] }
let palettes: Palette[] = []
try { palettes = JSON.parse(readFileSync(`${LIB}palettes.json`, 'utf8')) } catch { /* sin biblioteca: los bloques siguen valiendo */ }

/** Qué tipo de encargo es (decide el bloque, las paletas y la letra). */
export function detectKind(text: string): Kind {
  const t = text.toLowerCase()
  if (/danimartin|dani mart[ií]n|daniel martin|marca «?dm»?|\bmi (web|portfolio|marca)\b/.test(t)) return 'personal'
  if (/\b(panel|dashboard|app\b|aplicaci[oó]n|backoffice|herramienta interna|cuadro de mando)/.test(t)) return 'app'
  if (/panader|obrador|cafeter|caf[eé]\b|restaurante|\bbar\b|taberna|tienda|librer[ií]a|florister|hotel|hostal|casa rural|gimnasio|pasteler|helader|bodega|mercado|carta de/.test(t)) return 'place'
  if (/saas|software|startup|\bia\b|inteligencia artificial|plataforma|api\b|desarrolladores|fintech/.test(t)) return 'software'
  if (/producto|zapatill|bicicleta|silla|marca de|tienda online|e-?commerce/.test(t)) return 'product'
  return 'service'
}

/** Oficio para elegir paletas de la biblioteca (sus etiquetas en inglés). */
function trades(text: string, kind: Kind): string[] {
  const t = text.toLowerCase()
  const map: [RegExp, string[]][] = [
    [/panader|obrador|pasteler/, ['bakery', 'cafe']],
    [/cafeter|caf[eé]\b/, ['cafe', 'bakery']],
    [/restaurante|bar\b|taberna|carta/, ['restaurant', 'cafe']],
    [/cl[ií]nica|dent|fisio|m[eé]dic|salud|veterin/, ['clinic', 'wellness']],
    [/abogad|despacho|asesor|notar|gestor/, ['law', 'agency']],
    [/hotel|hostal|casa rural/, ['hotel']],
    [/estudio|agencia|arquitect|dise[nñ]o/, ['studio', 'agency']],
    [/tienda|librer|florist/, ['retail']],
    [/gimnasio|yoga|pilates/, ['wellness']],
  ]
  for (const [re, tr] of map) if (re.test(t)) return tr
  return kind === 'software' || kind === 'app' ? ['saas', 'devtool'] : kind === 'product' ? ['consumer-product'] : ['agency', 'studio']
}

function palettesFor(text: string, kind: Kind, n = 3) {
  const want = trades(text, kind)
  const scored = palettes
    .map((p) => ({ p, s: want.reduce((a, w, i) => a + (p.trades.includes(w) ? 10 - i : 0), 0) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
  // Variedad: no tres claras iguales; una al menos con otro carácter.
  const out: Palette[] = []
  for (const { p } of scored) {
    if (out.length >= n) break
    if (out.some((o) => o.tags.join() === p.tags.join())) continue
    out.push(p)
  }
  return out.map((p) => `- ${p.name}: fondo ${p.bg}, superficie ${p.surface}, tinta ${p.ink}, secundaria ${p.muted}, acento ${p.accent} (texto sobre él ${p.accentInk}). ${p.note}`).join('\n')
}

// Display con carácter (como las de Sepal) para el nombre y los titulares; una de texto para leer; mono para datos.
const TYPE: Record<Exclude<Kind, 'personal'>, string> = {
  place: '«Bricolage Grotesque» (600–700, blanda y de oficio) o «Funnel Display» (600) para el nombre y los titulares; «Instrument Sans» o «Geist» para leer; «Geist Mono» para horarios y datos.',
  service: '«Familjen Grotesk» (600) o «Funnel Display» (600) para el nombre y los titulares; «Geist» o «Host Grotesk» para leer; «Geist Mono» para datos. Serio y tranquilo.',
  product: '«Bricolage Grotesque» (700, negra y apretada) o «Funnel Display» para el nombre y los titulares; «Instrument Sans» para leer; «Geist Mono» para precios y datos.',
  software: '«Schibsted Grotesk» (600) o «Funnel Display» (600) para el nombre y los titulares; «Geist» para leer; «Geist Mono» para datos y código.',
  app: '«Geist» o «Instrument Sans» para la interfaz (13–15 px); «Funnel Display» solo para la marca; «Geist Mono» para cifras y código.',
}

/** Lo que vale para cualquier encargo (las reglas de diseño; «Calidad», en server/prompt.ts, solo lleva lo que no está aquí). */
const BASE = `## Gusto
Diseñas como un buen estudio, no como una IA.
Si el encargo trae su marca (colores, letra o un kit), manda sobre los valores por defecto de aquí: la paleta de papel y tinta, el veto al violeta, las letras y las paletas sugeridas. Si su letra no está entre las de Trazo, usa la más parecida de la lista (serif por serif). La accesibilidad (contraste AA, 12 px, controles de 44) y el formato de las operaciones mandan siempre.

## Idea primero (como Sepal)
Antes de maquetar, decide la idea de la marca: una frase concreta y visual que junte lo que es el negocio con una imagen («Un cuervo de tinta posado sobre óleos románticos pasados a trama», «Fotos de laboratorio en las que solo lo que hay que proteger aparece cifrado»), no un eslogan ni adjetivos. De la idea salen el símbolo, el tratamiento de todas las fotos, la letra y el único acento. Va en la nota de la primera línea («Idea: …») y, con el tratamiento, en la operación brand de la segunda. Todo lo demás la sirve: si una pieza no sale de la idea, sobra.

## Imagen tratada y marca dibujada (como Sepal)
- Imagen: en brand, un solo tratamiento que salga de la idea; Trazo lo aplica a todas las fotos. «trama» con tinta y papel de la paleta (oficio, cultura, algo hecho a mano), «duotono» con tinta y papel (clínica, despacho, técnica), «grano» (comida y sitios: conserva el color) o «mono» (arquitectura, despacho serio). Fotos grandes: a sangre o en paneles anchos (600 px o más); nada de miniaturas en tarjetas.
- Pide fotos de cosas, de manos y de luz (el pan, la harina, el sillón, la sala vacía), nunca fachadas, escaparates ni rótulos: el nombre de otro negocio no puede aparecer.
- Marca dibujada: un símbolo propio, sencillo y macizo, type "path" con 1 a 4 formas (una gota, un arco, una hogaza, una muela, una letra blanda), relleno de la tinta, sin contorno ni degradado, y el nombre en minúscula con la display, apretado (letterSpacing −0,05 em). En la portada, símbolo y nombre enormes y centrados sobre la foto tratada a sangre (nombre de 140 a 220 px y el símbolo a su altura), con solo la acción principal debajo; en la cabecera, pequeños (nombre de 22 a 28 px). El símbolo vuelve en el cierre.

Nunca, en ningún encargo:
- Eyebrows: texto pequeño en mayúsculas o espaciado encima de un título («TRATAMIENTOS», «NUESTRO EQUIPO»). El título ya dice qué es.
- Numeraciones (01, 02, [01], «Paso 1», «§», «//») ni guiones para separar.
- Pastillas: botones y etiquetas con los extremos redondos. Botones rectos, radio 2–6.
- Glifos de adorno (▸ ▾ → ✦ • ★ ✓) o emojis en títulos, botones y listas.
- Un icono metido en un cuadrito de color encima de cada tarjeta o servicio.
- Cristal (fondos semitransparentes encima de otra cosa), halos, brillos, sombras de color, degradados (tampoco para oscurecer una foto: para eso, un rect plano de tinta con opacidad 0,3–0,5 encima), texto sobre una foto que no sea la portada.
- Un subtítulo o una línea gris debajo de cada título o de cada tarjeta. Si hace falta, va dentro del texto.
- Insignias sin estado real (Nuevo, Popular, Más elegido, Recomendado), cadenas de datos con «·» o «|», eslóganes a golpes («Cerca. Rápido. Tuyo.»).
- Palabras de relleno: experiencia, calidad, soluciones, pasión, innovador, sin complicaciones, de confianza, cuidado al detalle, tu mejor versión.
- Cifras que el encargo no da: años de experiencia, porcentajes, «+500 pacientes», valoraciones, reseñas, citas o nombres de clientes. Sin datos, el hecho concreto (la calle, el horario, lo que se hace) o nada.
- Pesos 800 y 900, más de dos familias (sin contar la mono de los datos), texto de menos de 12 px, contraste por debajo de AA (4,5:1; 3:1 en texto de 24 px o más).

Siempre:
- La portada sola en la primera pantalla (1440 × 900): la marca enorme sobre la foto tratada y la acción principal. Sobre la foto, solo el símbolo, el nombre, una línea corta y el botón; el texto de lectura va después, sobre el papel. Cada tramo después, una idea y su título, de una o dos pantallas de alto; sin huecos medio vacíos.
- Rejilla de Sepal: contenido de 1320 (márgenes de 60 en 1440), bordes izquierdo y derecho iguales en toda la página; retícula de 8 (dentro de un control, 4–12). Mucho aire: de 120 a 160 entre tramos y de 48 a 80 dentro de un tramo.
- Cabeza de tramo como una ficha: el título a la izquierda en una columna de 320 y el contenido a la derecha en 960; o un panel a sangre (blanco, tinta o la foto).
- Letra con escala corta y muy separada: el nombre de la portada de 140 a 220, titulares de tramo de 56 a 72 con lineHeight 0,95 y letterSpacing −0,04 em (−2 a −3 px), texto de 16–18 con interlineado 1,5, datos en mono de 12–13. Ninguna talla intermedia más. La segunda mitad de un titular puede ir en el gris de la paleta (nunca en cursiva), si pasa contraste.
- Si hay identidad, mandan sus colores, su letra y su tratamiento (no hueso ni trama por defecto). Si no: papel y tinta, fondo hueso #F4F3EF (o el papel de la paleta) o tinta #0E0E0E, paneles blancos #FFFFFF o de tinta, filetes de 1 px en #E6E3DC, gris de texto #5B5F59 (pasa AA sobre hueso). Un solo acento, que sale de la idea (sin marca propia, nunca violeta ni lavanda); el color lo ponen las fotos.
- Pocas cajas: nada de rejillas de tarjetas pequeñas ni horarios metidos en cajas. Listas con filetes finos, paneles grandes y fotos anchas. Un tramo de «la marca en uso» vale más que tres tarjetas: la marca en objetos reales hechos con formas (la bolsa de papel, la tarjeta de 85 × 55 a escala, el toldo, la caja, la pantalla del móvil) sobre un panel neutro.
- Un solo par de botones (relleno para la acción principal, contorno fino para la segunda) y un solo estilo de tarjeta; dos cajas de profundidad como mucho; la misma acción principal, con las mismas palabras, en navegación, portada y cierre.
- Titulares que nombran la cosa («Tratamientos y precios», «Dónde estamos»); botones con verbo y objeto («Pedir cita», «Ver la carta»). Pocas palabras: unas 35 por pantalla en servicios y 45 en un sitio.
- Fotos grandes de lo que se vende (el sitio, el producto, el trabajo, la gente trabajando), sin pie, ninguna repetida, recortadas a su caja.
- Dirección: calle y barrio, sin número; teléfono y precios solo si los da el encargo.
- Controles de 44 px de alto como mínimo; enlaces de la navegación en 14–16 px.`

/** Movimiento (motion.md y moments.md): tres capas, cada gesto con su porqué. Lo exporta Trazo (shared/motion.ts). */
const MOVIMIENTO = `## Movimiento (la web se mueve; cada gesto sale de la idea)
- Trazo pone solo la entrada de la portada (sus textos suben por orden y la foto se asienta, una vez) y los muelles de botones, enlaces y tarjetas con enlace. No los dibujes tú.
- Tú pones los gestos de la marca con "web": {"motion": "<gesto>"}: aterrizar (un símbolo u objeto que se posa al aparecer), revelar (una foto grande que se revela como una copia), abrir (una foto o un panel que se abre desde el centro con el scroll), subir (se descubre de abajo arriba con el scroll), encender (una frase grande, sola en su tramo, que se enciende palabra a palabra al leerla) y lupa (en el frame que recorta una foto: se acerca hacia el ratón).
- Un momento grande por web (dos si es larga), en un tramo propio y nunca en una tarjeta; cada gesto, una vez. Si hay identidad, sus tres gestos y donde dice ella.
- Nada de aparecer-y-subir en cada bloque, parallax de textos, halos, brillos, partículas ni bucles. Efectos y escenas de WebGL, solo en software, y aun así mejor una foto.`

/** Detalles de interfaz de Haz (EST-002 a EST-008): el principio, no el aspecto de sus ejemplos. Solo entra si el
 * encargo tiene navegación, pestañas, formularios, etiquetas de estado, enlaces de fuera o tarjetas seleccionables. */
const DETALLES = `## Detalles de interfaz (cada medida sale de otra)
- Radios concéntricos: lo que va dentro de una caja con radio lleva radio = radio de fuera − hueco (24 con hueco 8 → 16); un icono en el lado de un botón, concéntrico con su esquina, y el lado del texto con algo más de padding. Botones rectos de radio 2–6 como siempre: nunca pastillas.
- Navegación: el activo se ve sin forzar la vista con tres cosas a la vez: fondo con más contraste, peso 600 y un indicador de 2–3 px del color de la marca, separado de los bordes (nunca pegado al borde de la pantalla).
- Pestañas (solo en apps y paneles; en webs de sitio o servicio, no): la activa tiene el mismo fondo que su panel y se une a él; las demás, sin caja.
- Formularios por proximidad: la columna de etiquetas mide lo que la etiqueta más larga (que ninguna salte de línea), etiquetas alineadas a la derecha junto al campo, 12 px entre etiqueta y campo y 24–28 entre campos; la ayuda y el error debajo del campo, en su misma columna.
- Enlaces de fuera: en "web": {"link":"https://…"} sobre el texto; Trazo pone la flecha ↗ pegada a la última palabra. Nada de flechas o glifos escritos en el texto.
- Etiquetas de estado: un frame pequeño con su texto (radio 4–6, no pastilla) y "web": {"status":"<un color>"}: Trazo saca el fondo, el borde y el color del texto de ese color (se leen en claro, oscuro y sobre la marca). Solo estados reales.
- Tarjeta seleccionable con su check o insignia en la esquina: el check lleva un borde del color de la superficie (2–4 px) para que la tarjeta lo rodee en vez de taparlo.
- Formulario de verdad en la web exportada: el frame del formulario con "web": {"form": true}; cada caja de campo con "web": {"input": {"type": "text" | "email" | "tel" | "textarea", "name": "…", "required": true, "autocomplete": "…"}} y dentro su texto de ejemplo (será el placeholder); cada opción elegible como una tarjeta con {"input": {"type": "radio", "name": "…", "required": true}}, ajustada a su contenido con padding simétrico, y su check de 18 px en la esquina de arriba a la izquierda (x e y de 10): redondo (ellipse) si es elección única, cuadrado solo en las casillas; la casilla de consentimiento con {"type": "checkbox"}; el botón de enviar con {"type": "submit"}. Trazo pone los controles reales y el campo trampa.`
const NEEDS_DETALLES = /formulario|reserv|cita|contact|registro|alta|login|acceso|ajustes|configuraci|panel|dashboard|app\b|aplicaci|navegaci|pesta[nñ]|estado|pedido|enlace|selecci|plan(es)?\b|precio/i

const BLOCKS: Record<Kind, string> = {
  place: `## Es un sitio al que se va (bar, panadería, tienda, hotel)
- Mandan las fotos: portada con una foto a sangre del sitio o de lo que se vende, y 2 o 3 fotos por pantalla después. Fondos planos, una tinta, filetes finos, un solo estilo de botón.
- Orden: portada, la visita (calle, barrio y horario en la segunda pantalla), la oferta, el sitio, encargos o reservas si los hay, cierre.
- La oferta y el sitio con composiciones distintas (no dos tramos alrededor de una foto); un momento de letra grande: el nombre o la calle a tamaño de titular.
- Nunca en un sitio: tarjetas de ventajas o planes, pestañas, tiras de cifras, mapas inventados, texto sobre fotos fuera de la portada.`,
  service: `## Es un servicio (clínica, despacho, estudio)
- Fotos de la gente trabajando, de las salas y del trabajo; una banda de color de marca como mucho; sin efectos ni degradados.
- La portada dice qué se hace, dónde y un hecho del encargo; la acción principal es la que pide el negocio (pedir cita, consultar).
- Los servicios como una lista clara o filas con foto, no tres tarjetas con icono en cuadrito. Cómo es la primera visita en pasos con verbo, sin numerar. El equipo solo con lo que dé el encargo; sin nombres ni cargos inventados.
- Pruebas solo del encargo: ni reseñas, ni «pacientes satisfechos», ni años.`,
  product: `## Es un producto
- El producto grande y entero, una foto distinta en cada tramo, cada promesa del titular enseñada en una foto; fondos planos y una banda de marca.`,
  software: `## Es software
- Lo que manda es su propia interfaz con contenido real (un marco de app con los datos con los que trabaja), no un panel genérico ni fragmentos sueltos. 60–80 palabras por pantalla. Puede ser oscuro.`,
  app: `## Es una app o un panel, no una web
- Nada de portada ni tramos de marketing: barra lateral o superior, la vista principal con datos reales y densos, controles a mano (selectores en lugar de pestañas cuando se elige algo).
- Interfaz oscura o monocroma de herramienta seria; tablas y listas alineadas; cifras en monoespaciada.`,
  personal: `## Es de Dani: manda el kit de marca «dm» (sobre todo lo anterior)
- Oscura por defecto: fondo negro #05060A, texto blanco #F2F3F5, paneles grafito #0E0F13; lo claro es la excepción (un tramo, no la página).
- Acento: solo el Azul DM #1D9BF0, para el aviso y lo nuevo. Nunca el cobalto #2456F5 ni otros azules.
- Letra: «Hanken Grotesk» para todo lo que se lee (500/600/700), titulares en 600 con letterSpacing −0,04 em; el titular a dos tonos: la segunda mitad en #A6AAB5. «Doto Trazo» (letra de puntos) solo a 20 px o más, para una cifra o un dato grande; por debajo de 20 px, datos y etiquetas en Hanken Grotesk 500 (la Doto pequeña no se lee). Nunca cursiva ni otras familias.
- Botones rectos de radio 2: blanco relleno para la acción principal y contorno fino para la segunda, sin sombra ni brillo.
- Imagen en brand: duotono de #05060A a #A6AAB5 (ya viene con la identidad); la marca ya está dibujada: no inventes otro símbolo.
- Marca: siempre con un path {"path":"dm","w":<ancho>,"fill":"#F2F3F5","stroke":"<color del fondo>"} (Trazo pone el «dm» del kit con su aviso y su «1», sin pisar la «m»); nunca escrita con letras ni el aviso dibujado a mano. El nombre es «Daniel Martin», sin tilde. Nunca las teclas «D M» ni «DaniMartin.dev».
- Portada tipográfica del kit: fondo #05060A, la marca grande (300–420 de ancho) y la frase en Hanken 600 a dos tonos. La web de Dani va sin fotos: todo tipográfico (donde iría una foto de la ciudad, un tramo de texto como «Para despachos y pymes»).
- Voz: como un DM, no como un folleto. Tuteo y frases cortas, primero el dato; pocas preguntas y exclamaciones, y siempre con su ¿ y ¡ de apertura; sin emojis, sin «garantizado» ni «el mejor». Hechos que se pueden usar: Daniel Martin; hace webs, dashboards e IA privada; «Mándame un DM y lo vemos»; «Te respondo en 24 h laborables». Nada más inventado.
- Portada de danimartin.dev: la portada sola en la primera pantalla y debajo cuatro tramos limpios: Trabajos, Precios, Sobre mí y Contacto. Cada tramo dice una cosa.
- Aire sin huecos: cada tramo mide lo que su contenido más 96–120 por arriba y por abajo (nunca una pantalla vacía); desde cualquier punto se ve el arranque del siguiente. La frase grande, en un tramo de unos 560 de alto, no de una pantalla entera.
- El mensaje sin leer como una bandeja de entrada cuidada: panel #0E0F13 de radio 12, filas de 72 con la marca pequeña, el nombre en Hanken 600 #F2F3F5, la hora en Hanken 500 #A6AAB5 a la derecha, el texto en #A6AAB5 y filetes de 1 px #1A1C22; la no leída, con el punto azul (nunca un globo ni un bocadillo de chat). Nada de «·»: separa con espacio o con una línea.
- Botones del kit en una sola línea («Mándame un DM», con ancho de sobra: 200 o más), sin subrayado pegado al texto.
- Contacto, como en su web: el formulario con Tu nombre*, Nombre del negocio*, Email*, Teléfono (opcional), «¿Qué te pasa?»* como tarjetas seleccionables en dos columnas, ajustadas a su línea (16 de padding arriba y abajo: unos 54 de alto), cada una con su check redondo (un ellipse de 18 px: es elección única) en la esquina, en x 10, y 10, y su texto a la derecha desde x 40 (así el borde puede rodear el check) (No me encuentran en Google, Clientes sin respuesta, Demasiados correos y papeles, Mi web se ha quedado atrás, Otra cosa), cada una un frame suyo con su "input" radio (nada de componente con instancias), «Cuéntame un poco más» (opcional, un área), la casilla «He leído y acepto la política de privacidad»* (un frame de 22 px con su "input" checkbox) y el botón «Enviar». Etiquetas en una columna a la izquierda del ancho de la más larga, alineadas a la derecha, 12 px hasta su campo y 24 entre campos; bajo el email, su ayuda («Te respondo aquí en 24 h laborables»). Panel #0E0F13 de radio 14; campos y opciones de radio 2, como los botones (radios concéntricos).
- Cabecera, siempre: la marca a la izquierda, los cuatro enlaces (Trabajos, Precios, Sobre mí, Contacto, cada texto con "web": {"link": "#<id de su tramo>"}, con los tramos con esos ids) y el botón «Mándame un DM» a la derecha. Títulos a dos tonos con ancho para su línea (no los partas en una columna estrecha).
- Estados de un solo color con "web": {"status": …}: en la portada, junto al botón, la etiqueta «1 mensaje nuevo» en #1D9BF0 (lo nuevo); los del formulario («Enviado», «Falta este dato») en #A6AAB5. Ningún otro azul.
- En el pie, GitHub y X (con los enlaces que dé el encargo; si no hay, "#") como textos con "web": {"link": "https://…"}: Trazo les pone la flecha ↗.`,
}

/** Bloque de gusto para un encargo: reglas comunes, las de su tipo, paletas y letra. */
/** Con el estilo Apple, lo que cambia del kit «dm» (el resto del kit manda igual). */
const APPLE_DM = `## Con el estilo Apple, en lo de Dani (manda sobre el kit en esto; el resto del kit sigue)
- Dos temas, claro y oscuro, con las variables y el botón de tema del estilo Apple: el negro del kit pasa a ser "fondo" (#000000 en oscuro, #FFFFFF en claro) y sus grises, "texto", "texto-2" y "texto-3". Ningún color de texto ni de panel suelto que no cambie con el tema, salvo en el halo en azules.
- Azules: el Azul DM #1D9BF0 sigue siendo el del aviso y lo nuevo; el botón principal es #0071E3 con texto blanco y los enlaces van en "enlace" (los dos pasan contraste, el #1D9BF0 con texto blanco no). Ningún otro azul.
- Portada tipográfica, sin fotos: la franja de portada del estilo Apple, la marca «dm» grande centrada con {"path":"dm","w":<ancho>,"fill":"#F5F5F7","stroke":"#000000","bind":{"fill":"texto","stroke":"cielo"}} en lo alto de la portada (el hueco del aviso va del color del cielo) y con "stroke":"fondo" en la cabecera y el pie y la frase en Hanken Grotesk 600 de 80 a 96, centrada.
- La bandeja de entrada, el panel del formulario y las tarjetas de opción, en "superficie" con texto en "texto" y "texto-3" y filetes en "linea"; los campos con "bind":{"fill":"superficie","stroke":"linea"} y su texto de ejemplo en "texto-3".
- Tramos de danimartin.dev con su franja: portada (cielo suave), Trabajos (neutro, con la bandeja), una cifra o lo que hace con IA (halo en azules), Precios (Asagi), Sobre mí (halo en grafito) y Contacto (brillo azul / halo pastel).`

/** Modo «Mejorar web»: la web del cliente manda en el contenido; el diseño es nuevo. */
const REFERENCIA = `## Modo «Mejorar web»: rediseñas una web que ya existe (manda sobre «Gusto» y el kit en contenido)
Tienes el inventario completo de la web del cliente, sección por sección, y una captura de cada una. Es su contenido real: no se reescribe en bloque ni se inventa nada.
- Todas sus secciones, en su orden y con todos sus textos tal cual: títulos, párrafos, cifras, casos, enlaces (con su destino en "web":{"link":…}), campos, notas y avisos legales. No dejes fuera ninguna tarjeta, fila, cifra ni nota. Si algo no cabe, la sección crece.
- Sus componentes, rehechos con Trazo:
  · carrusel: un frame con "web":{"scrollX":true} y clip, con las tarjetas en fila (el carril más ancho que la página: asoma la siguiente) y sus dos botones redondos con "web":{"scroll":{"target":"<id del carrusel>","dir":-1}} y {"dir":1};
  · métricas: la cifra grande y su texto; barras: rects con su ancho en proporción (70 % del carril = 0,7 de su ancho);
  · matriz comparativa: una columna por plan con sus filas a la misma altura en todas las columnas;
  · pestañas que cambian lo que se ve: cada botón con "web":{"tab":{"group":"<grupo>","i":<n>}} (la activa con "on":true, dibujada con fondo; las demás sin él) y cada panel, un frame en el mismo sitio, con "web":{"panel":{"group":"<grupo>","i":<n>}} y sus cifras de ese caso calculadas (Trazo enseña uno cada vez y los cambia al pulsar);
  · cita, pasos numerados y formulario con su distribución (dos columnas si las tiene) y sus campos con "web":{"input":…}; el desplegable con {"type":"select","options":["Elige una opción", …]} y su flecha dibujada; la casilla con {"type":"checkbox"} y el botón con {"type":"submit"};
  · pie con sus notas y sus enlaces.
- Sus imágenes propias con "src":"ref:<id>" (las de la lista; Trazo las pone sin tratar). Si una solo sale en un tema, con "web":{"mode":"light"} o {"mode":"dark"} y las dos en el mismo sitio. Nada de fotos de banco.
- Lo que la web ya tiene (una etiqueta corta encima de un título, la numeración 01/02/03, «Más elegido», sus píldoras, sus «·», sus cifras) es del cliente: se queda aunque «Gusto» lo prohíba en lo inventado.
- Cambios de texto: solo si queda claramente mejor (una errata, algo que no se entiende) y pocos. Cada uno, justo después de crear el texto ya cambiado, en su línea {"op":"cambio","id":"<id del texto>","antes":"<como estaba>","despues":"<como queda>","motivo":"<por qué, en una frase>"}: el dueño lo aprueba o lo deja como estaba.
- Lo nuevo es el diseño: el estilo que pidan (o el de «Gusto»), la composición, el color, la letra y el contraste en los dos temas.`

/** Pasada de la versión móvil: un frame de 390 con el mismo contenido, compuesto para el móvil. */
const MOVIL = (of: string) => `## Versión móvil (390) del frame «${of}» (manda en tamaños y composición)
Crea un frame nuevo de 390 de ancho a la derecha del de escritorio (x = su x + su ancho + 160, la misma y) con "web":{"mobile":true}, "bind" y fills como el de escritorio y el mismo nombre con « · móvil». Todos los ids nuevos con el sufijo "-m" (también los grupos de pestañas y los destinos de los enlaces). No crees variables, páginas ni marca: ya existen.
- El mismo contenido, en el mismo orden, con los mismos textos, cifras, imágenes, franjas (los mismos rellenos) y campos; nada fuera. Solo cambia la composición.
- Una columna con márgenes de 20 (contenido de 350). Nada más ancho que 390, salvo el carril de un carrusel (con "web":{"scrollX":true}).
- Escala: titular de portada de 40 a 48, títulos de tramo de 32 a 36, texto de 16 a 17, secundarios de 14 (nunca menos de 13), cifras grandes de 44 a 56.
- Cabecera de 56, pegajosa: la marca, el botón de tema y la acción principal; los enlaces del menú no caben.
- Tarjetas de un carrusel de 320 de ancho; columnas de una comparativa, una debajo de otra (cada plan con sus filas); pestañas a lo ancho; pasos numerados uno debajo de otro; formulario en una columna con cada etiqueta encima de su campo (campos de 350 × 48) y el botón a lo ancho.
- Cada tramo con su franja a lo ancho (390) y de 64 a 80 de aire arriba y abajo. Botones de 48 de alto.
- Una fila de enlaces o etiquetas que no quepa en 350 (los del pie), con "layout":{"dir":"row","gap":16,"wrap":true} y "sizeH":"hug": pasa a la línea siguiente en vez de cortarse.
- Medidas fijas: cada texto con su "w" (350 o el de su columna) y un "h" que le quepa; nada de "sizeW":"fill" ni "hug" en los textos ni en los frames que los contienen (en una columna estrecha, el texto se queda de una letra de ancho). Mejor x e y a mano que auto layout.`

export function gusto(prompt: string, extra = '', opts: { glass?: boolean; apple?: boolean; ref?: boolean; mobileOf?: string | null; degradados?: boolean } = {}): { kind: Kind; text: string } {
  const all = `${prompt} ${extra}`
  const kind = detectKind(all)
  // Con el estilo Glass, el cristal deja de estar prohibido solo en los controles marcados con web.glass.
  let base = opts.glass ? BASE.replace('- Cristal (fondos semitransparentes encima de otra cosa), halos,', '- Cristal fuera de los controles marcados con web.glass (estilo Glass), halos,') : BASE
  // Con el estilo Apple, los degradados, los halos y el grano van en los fondos de las franjas y en los titulares grandes.
  if (opts.apple) base = base.replace('- Cristal (fondos semitransparentes encima de otra cosa), halos, brillos, sombras de color, degradados (tampoco para oscurecer una foto: para eso, un rect plano de tinta con opacidad 0,3–0,5 encima), texto sobre una foto que no sea la portada.', '- Cristal, brillos sueltos y sombras de color; degradados, halos y grano solo en los fondos de las franjas y en los titulares grandes, como dice el estilo Apple; texto sobre una foto que no sea la portada.')
  // La brújula (server/brujula.ts) con degradados entre sus preferencias: uno que rompe la paleta, en un solo sitio.
  else if (opts.degradados) base = base.replace('degradados (tampoco para oscurecer una foto', 'degradados salvo el de la brújula, en un solo sitio (la portada o una franja a lo ancho, con grano) (tampoco para oscurecer una foto')
  // Con su web de referencia, el kit de Dani se queda en lo de marca (color, letra, la «dm», la voz); el contenido y las
  // secciones (portada, bandeja, formulario, cabecera, pie) los pone su web.
  const CONTENT = /^- (Portada tipográfica|Portada de danimartin|El mensaje sin leer|Botones del kit|Contacto, como en su web|Cabecera, siempre|Estados de un solo color|En el pie, GitHub|Aire sin huecos)/
  const block = opts.ref && kind === 'personal' ? BLOCKS.personal.split('\n').filter((l) => !CONTENT.test(l)).join('\n') : BLOCKS[kind]
  const parts = [base, block]
  if (opts.apple && kind === 'personal') parts.push(opts.ref ? APPLE_DM.split('\n').filter((l) => !/^- (Portada tipográfica|Tramos de danimartin|La bandeja de entrada)/.test(l)).join('\n') + '\n- Con su web de referencia, cada sección con su franja: la portada (su imagen sobre el cielo suave), el carrusel en el neutro, el tracker con el halo en azules, los precios en Asagi, sobre mí con el halo en grafito y el contacto con el brillo azul / halo pastel.' : APPLE_DM)
  // Con su web de referencia, lo de Dani lleva sus imágenes propias (no fotos de banco) y su contenido manda.
  if (opts.ref) parts.push(REFERENCIA, ...(kind === 'personal' ? ['## Su web y el kit\n- Las imágenes propias de su web van (son suyas); fotos de banco, ninguna. Sus botones y sus textos mandan sobre las frases del kit («Empezar», «Enviar mensaje»…). Comillas rectas " en citas y textos, nunca « ».'] : []))
  if (opts.mobileOf) parts.push(MOVIL(opts.mobileOf))
  if ((NEEDS_DETALLES.test(all) || kind === 'app') && !process.env.TRAZO_SIN_DETALLES) parts.push(DETALLES)
  // En una app no hay portada ni momento: solo sus muelles (y los del kit Glass si es ese estilo).
  if (kind !== 'app') parts.push(kind === 'personal' ? `${MOVIMIENTO}\n- Kit «dm»: nada animado en reposo; sí al cargar, con el scroll y al interactuar.` : MOVIMIENTO)
  if (kind !== 'personal') {
    const pal = palettesFor(all, kind)
    if (pal) parts.push(`## Paletas para este encargo (elige una y respétala; puedes ajustar el acento al negocio)\n${pal}`)
    parts.push(`## Letra para este encargo\n${TYPE[kind]}`)
  }
  return { kind, text: parts.join('\n\n') }
}

/** La letra principal del encargo (la que sustituye a la de una web de la brújula). */
export const letraDe = (kind: Kind) => (kind === 'personal' ? 'Hanken Grotesk' : TYPE[kind].match(/«([^»]+)»/)?.[1] ?? 'una libre')

/** Para el paso de direcciones de las variantes: lo esencial del gusto y, si es de Dani, el kit. */
export function directionsTaste(text: string) {
  const kind = detectKind(text)
  return kind === 'personal' ? BLOCKS.personal : 'Sin pastillas, eyebrows, numeraciones, cristal, halos ni degradados de un color a otro; sin cifras inventadas. Fotos reales grandes de lo que se vende.'
}

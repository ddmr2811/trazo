// Alma: la identidad de la marca antes que la web, con el método de Sepal (no su acabado). Una metáfora del mundo real
// que pasa la prueba de «¿serviría para cualquier negocio del sector?», una cultura detrás, un tono emocional con
// nombre y la voz que lo sigue, un símbolo que sale del objeto, color con significado, letra, imagen y aplicaciones.
// La web se diseña después, como consecuencia.
// En lo de Dani no se inventa nada: la identidad es la del kit «dm».
import { z } from 'zod'
import { FONTS, colorSchema, treatSchema } from '../shared/ops.ts'
import type { Kind } from './gusto.ts'
import { moodList } from './referencias.ts'
import { GESTURES } from '../shared/motion.ts'

/** Texto que se recorta en vez de fallar (la IA se pasa a veces de largo). */
const t = (n: number) => z.string().transform((x) => x.slice(0, n))
const color = z.object({ nombre: t(40), hex: colorSchema, significado: t(200), uso: t(200) })
export const identitySchema = z.object({
  metaforas: z.array(z.object({ tipo: t(40), metafora: t(240), generica: z.boolean(), porque: t(240) })).min(1).max(4),
  elegida: z.number().int().min(0).max(3),
  nombre: t(40),
  idea: t(240),
  tono: t(140),
  cultura: t(200),
  voz: z.object({ como: t(240), frases: z.array(t(120)).max(4), nunca: z.array(t(80)).max(4) }),
  /** Tres símbolos distintos (otro objeto, otro dibujo); Trazo elige el que un juez reconoce sin leer. */
  propuestas: z.array(z.object({ objeto: t(120), path: z.string().max(6000), fillRule: z.enum(['nonzero', 'evenodd']).default('nonzero') })).max(3).default([]),
  simbolo: z.object({
    objeto: t(120),
    regla: t(240),
    /** «d» de SVG en una caja de 100 × 100 (vacío en lo de Dani: su símbolo son letras). */
    path: t(6000),
    fillRule: z.enum(['nonzero', 'evenodd']).default('nonzero'),
  }),
  colores: z.array(color).min(2).max(6),
  letra: z.object({ display: z.enum(FONTS), texto: z.enum(FONTS), porque: t(200) }),
  imagen: z.object({ tratamiento: treatSchema.nullable(), que: t(240), fotos: z.array(t(90)).max(4), porque: t(200) }),
  referencias: z.array(t(120)).max(2).default([]),
  aplicaciones: z.object({ tarjeta: t(80), objeto: t(60), objetoTexto: t(80), perfil: t(160) }),
  /** Tres gestos de movimiento con nombre, sacados de la metáfora (de la biblioteca de shared/motion.ts). */
  movimiento: z.array(z.object({ nombre: t(40), gesto: z.enum(['aterrizar', 'revelar', 'abrir', 'subir', 'encender', 'lupa']), que: t(200), donde: t(120) })).max(3).default([]),
})
export type Identity = z.infer<typeof identitySchema>

const SYSTEM = `Eres director de arte de un estudio de identidad. Antes de que exista una web, construyes la identidad de la marca, y la haces con alma, como las identidades que a una persona le dicen algo sin leer nada: a qué se dedica la marca, qué tono lleva y qué rollo tiene.

Lo que da alma (el método; no copies a nadie):
1. Una metáfora del mundo real, no un adjetivo: algo físico que todo el mundo conoce y que se pone en lugar del negocio (un cuadro de llaves para los accesos de una empresa, un análisis de sangre para las métricas). Lo abstracto se vuelve un objeto.
2. Una cultura detrás: un movimiento artístico, una tradición, un oficio, una época (pintura costumbrista, grabado, risografía, carteles de estación, fotografía de laboratorio…). Detrás hay alguien con criterio, no una plantilla.
3. Un símbolo que sale del objeto, macizo y dibujado por una mano: nada de iconos de biblioteca ni formas geométricas.
4. El color significa algo: cada color tiene un porqué y el acento solo aparece cuando pasa algo concreto.
5. Un tono emocional con nombre (melancolía, ternura, calma, picardía, seriedad de informe…) y una voz que lo sigue: los textos cuentan en vez de vender.
6. Una regla del símbolo que se convierte en historia: un detalle que premia a quien mira dos veces (el gancho que siempre está vacío, el sello que nunca sale recto).
7. La marca vive fuera de la pantalla: tarjeta, bolsa, caja, sello, perfil.
8. Contención: una idea, un acento; lo que no sirve a la idea se quita.

Proceso:
- Propón 3 metáforas del mundo real para este negocio: un objeto del oficio, una referencia cultural o artística y un ritual de sus clientes. Pásale a cada una la prueba «¿serviría igual para cualquier negocio del sector?»; si sí, es genérica (generica: true) y se descarta. Elige la más concreta, la que se entiende sin leer y la que da una regla con historia.
- De la elegida sale todo lo demás.

Nunca: adjetivos de folleto (calidad, experiencia, pasión, innovador, de confianza, cercano), eslóganes, cifras inventadas, ni las metáforas de Sepal (un cuervo sobre óleos, relojes de segunda mano, un dragón que guarda un tesoro, fotos de laboratorio cifradas, el análisis de sangre, la sobremesa, el cuadro de llaves) ni numeraciones.

Responde SOLO con un objeto JSON válido, sin texto ni vallas de código (dentro de los textos cita con «», nunca con comillas dobles), con esta forma:
{
 "metaforas": [{"tipo":"objeto del oficio|referencia cultural|ritual de los clientes","metafora":"…","generica":false,"porque":"por qué pasa o no la prueba"}, …3],
 "elegida": 0,
 "nombre": "el nombre de la marca tal como va en el logotipo (en minúscula si le va)",
 "idea": "la idea en una frase concreta y visual que nombra el objeto",
 "tono": "el tono emocional con nombre",
 "cultura": "la cultura o tradición visual de detrás, concreta",
 "voz": {"como":"cómo habla, en una frase","frases":["3 frases suyas, cortas, que cuentan en vez de vender"],"nunca":["2 o 3 cosas que esta marca nunca diría"]},
 "propuestas": [{"objeto":"el objeto que dibuja (en dos o tres palabras)","path":"«d» de SVG en 100 × 100","fillRule":"nonzero|evenodd"}, … 3 símbolos distintos de verdad: objetos o puntos de vista distintos, cada uno reconocible sin leer nada (que un niño diga qué es)],
 "simbolo": {"objeto":"qué objeto dibuja la que prefieres","regla":"la regla con historia","path":"«d» de esa misma propuesta","fillRule":"nonzero|evenodd"},
 "colores": [{"nombre":"nombre propio del color (del mundo de la metáfora)","hex":"#rrggbb","significado":"qué significa","uso":"dónde y cuándo sale"}, … de 3 a 5, el primero el fondo y el segundo la tinta],
 "letra": {"display":"una de: Funnel Display, Bricolage Grotesque, Familjen Grotesk, Schibsted Grotesk, Host Grotesk, Instrument Sans, Literata, Newsreader, Geist","texto":"una de las mismas","porque":"qué tiene que ver con la metáfora"},
 "imagen": {"tratamiento":{"type":"trama|duotono|grano|mono","ink":"#rrggbb","paper":"#rrggbb"} o null,"que":"qué se fotografía o qué obra se usa y cómo","fotos":["3 búsquedas: «foto:<2–4 palabras en inglés de lo que se ve>» o, si la cultura es pintura o grabado, «obra:<pintor o escuela + tema en inglés>» (solo obras antiguas de dominio público)"],"porque":"…"},
 "referencias": ["0 a 2 ficheros de la lista de referencias de tono de Dani que vayan con el tono (tal cual vienen)"],
 "movimiento": [{"nombre":"nombre propio del gesto, del mundo de la metáfora (dos palabras)","gesto":"aterrizar|revelar|abrir|subir|encender|lupa","que":"qué cuenta de la idea","donde":"en qué pieza de la web va (el símbolo de la portada, la foto grande, la frase de la marca…)"}, … 3 distintos: uno al cargar, uno con el scroll (el momento grande) y uno al interactuar],
 "aplicaciones": {"tarjeta":"lo que pone la tarjeta además del nombre (un dato real del encargo, sin inventar)","objeto":"bolsa|caja|sello|taza|etiqueta|toldo: el objeto del oficio donde vive la marca","objetoTexto":"lo que lleva escrito (corto)","perfil":"la bio de su perfil de X, con su voz"}
}

Los símbolos: primero la silueta que todo el mundo reconoce del objeto (una hogaza con su forma de pan, una muela con sus raíces, un cuenco con su pie), y después el detalle de la idea. Si sin contexto puede parecer otra cosa (una boca, un ojo, un monedero), no vale.
El símbolo: sale del objeto de la metáfora (no un icono de biblioteca, una letra genérica ni una forma geométrica) y cuenta su regla (el bocado que falta, el gancho vacío). «d» de SVG relleno y macizo en 100 × 100, con margen de 6; la silueta reconocible a 29 px (Trazo le da después el temblor de la mano). Hecho con curvas (C, Q, S) de 10 a 30 puntos y algo irregular, como recortado a mano en papel; sin rectángulos ni círculos perfectos ni líneas finas. Si lleva un hueco o un detalle interior, va como otro subtrayecto con fillRule «evenodd».
El movimiento: tres gestos que salen de la metáfora, como las identidades con alma («Aterriza», «Lupa», «Carga»), elegidos de esta biblioteca: ${Object.entries(GESTURES).map(([k, v]) => `${k} (${v.cuando}: ${v.que})`).join('; ')}. Nada de adorno: cada gesto cuenta algo de la idea.
El color: el fondo y la tinta salen del mundo de la metáfora (no siempre hueso y negro: un cielo, una pared, una tela, papel de estraza); el acento, uno, con un uso concreto. Contraste AA entre tinta y fondo.`

/** La identidad de Dani, tal como está en su kit «dm» (no se inventa). */
export const DM_IDENTITY: Identity = {
  metaforas: [{ tipo: 'objeto', metafora: 'Un mensaje sin leer', generica: false, porque: 'Son sus iniciales y lo que le dice a todo el mundo: mándame un DM.' }],
  elegida: 0,
  nombre: 'dm',
  idea: 'Un mensaje sin leer: las letras dicen quién soy y el aviso azul dice que hay algo esperando.',
  tono: 'cercanía directa',
  cultura: 'La bandeja de mensajes de X de noche',
  voz: { como: 'Como un DM, no como un folleto: tuteo, frases cortas y primero el dato.', frases: ['Mándame un DM y lo vemos.', 'Te respondo en 24 h laborables.', 'Si no te convence, no seguimos.'], nunca: ['¡Contáctanos para más información!', 'Respuesta rápida garantizada', 'Precios competitivos'] },
  propuestas: [],
  simbolo: { objeto: '«dm» y el aviso', regla: 'El «1», siempre: nunca 2, nunca 99+, nunca vacío.', path: '', fillRule: 'nonzero' },
  colores: [
    { nombre: 'Negro', hex: '#05060A', significado: 'Fondo de todo', uso: 'Fondo' },
    { nombre: 'Blanco', hex: '#F2F3F5', significado: 'Texto y letras del símbolo', uso: 'Texto' },
    { nombre: 'Azul DM', hex: '#1D9BF0', significado: 'Hay algo esperando', uso: 'Solo el aviso y lo que es nuevo' },
    { nombre: 'Grafito', hex: '#0E0F13', significado: 'Tarjetas y paneles', uso: 'Paneles' },
    { nombre: 'Gris', hex: '#A6AAB5', significado: 'Segundo tono de los titulares', uso: 'La segunda mitad de un titular' },
  ],
  letra: { display: 'Hanken Grotesk', texto: 'Hanken Grotesk', porque: 'Hanken para todo lo que se lee; Doto Trazo solo en grande (20 px o más), para un dato o una cifra.' },
  imagen: { tratamiento: { type: 'duotono', ink: '#05060A', paper: '#A6AAB5' }, que: 'Portada tipográfica del kit: la marca y la frase sobre el negro, sin foto. Si hace falta una foto (una ciudad a la hora azul, trabajo real), va en duotono de negro a gris, nunca a sangre en la portada.', fotos: ['foto:old town night blue hour', 'foto:cathedral dusk', 'foto:old town rooftops'], porque: 'La luz sale de la foto; el color vivo lo pone ella.' },
  referencias: [],
  aplicaciones: { tarjeta: 'Webs, dashboards e IA privada.', objeto: 'tarjeta', objetoTexto: 'Mándame un DM', perfil: 'Webs, dashboards e IA privada. Mándame un DM y lo vemos.' },
  // Nada animado en reposo: al cargar, con el scroll y al interactuar (kit «dm»).
  movimiento: [
    { nombre: 'Llega el aviso', gesto: 'aterrizar', que: 'El «dm» y su aviso se posan al cargar, como un mensaje que entra.', donde: 'la marca de la portada' },
    { nombre: 'Se lee el mensaje', gesto: 'encender', que: 'La frase grande se enciende palabra a palabra al bajar, como quien lee un DM.', donde: 'la frase principal' },
    { nombre: 'Se abre el mensaje', gesto: 'abrir', que: 'La tarjeta del mensaje sin leer se abre desde el centro al bajar, como un DM que se abre.', donde: 'la tarjeta del mensaje sin leer' },
  ],
}

/** Pide la identidad a la IA (una llamada, sin streaming). null si no llega o no se entiende: la web sigue sin ella. */
export async function buildIdentity(opts: { url: string; key: string; model: string; effort?: string; prompt: string; kind: Kind; name: string; signal?: AbortSignal }): Promise<Identity | null> {
  if (opts.kind === 'personal') return DM_IDENTITY
  const user = `Encargo: ${opts.prompt}\nNombre del documento: ${opts.name}\n\nReferencias de tono de Dani (ficheros; elige 0 a 2 por su tono, no por su maqueta):\n${moodList()}`
  // Una llamada; si el JSON no se entiende (una comilla sin escapar, una coma), una vez más con el error.
  const messages: { role: string; content: string }[] = [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }]
  for (let round = 0; round < 2; round++) {
    let text = ''
    try {
      const res = await fetch(`${opts.url}/chat/completions`, {
        method: 'POST',
        signal: opts.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.key}` },
        body: JSON.stringify({ model: opts.model, max_tokens: 9000, messages, ...(opts.effort ? { reasoning_effort: opts.effort } : {}) }),
      })
      if (!res.ok) return null
      const j = await res.json()
      text = j?.choices?.[0]?.message?.content ?? ''
      const r = identitySchema.safeParse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)))
      if (r.success) return r.data
      console.warn(`alma: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`)
      messages.push({ role: 'assistant', content: text }, { role: 'user', content: `No cumple el formato (${r.error.issues[0]?.path.join('.')}: ${r.error.issues[0]?.message}). Devuelve el JSON completo y corregido, nada más.` })
    } catch (e) {
      if (opts.signal?.aborted) return null
      console.warn(`alma: ${(e as Error).message}`)
      if (!text) return null
      messages.push({ role: 'assistant', content: text }, { role: 'user', content: `Ese JSON no se puede leer (${(e as Error).message}). Devuélvelo completo y válido: comillas dobles escapadas dentro de los textos (usa «» para citar), nada más.` })
    }
  }
  return null
}

/** Lo que la web tiene que saber de la identidad (va con la petición): la web sale de ella. */
export function identityBrief(id: Identity, kind: Kind): string {
  const m = id.metaforas[id.elegida] ?? id.metaforas[0]
  const sym = id.simbolo.path ? 'Úsalo tal cual, sin redibujarlo: un path con {"path":"simbolo","fill":"<color>","strokeWidth":0} y w = h (Trazo pone su trazado, hecho a mano). Va en la cabecera, grande en la portada y en el cierre; nada de iconos de biblioteca para la marca.' : 'Pídelo con un path {"path":"dm","w":<ancho>,"fill":"#F2F3F5","stroke":"<el color del fondo donde va>"}: Trazo pone el «dm» del kit con su aviso y su «1» sin pisar la letra. Nunca lo escribas con letras ni dibujes el aviso tú.'
  return `## La identidad (ya está hecha en la página «Identidad»; la web sale de ella)
- Metáfora: ${m.metafora}. Idea: ${id.idea}
- Tono: ${id.tono}. Cultura: ${id.cultura}.
- Voz: ${id.voz.como} Frases suyas: ${id.voz.frases.map((f) => `«${f}»`).join(' ')} Nunca: ${id.voz.nunca.join('; ')}.
- Símbolo: ${id.simbolo.objeto}. Regla: ${id.simbolo.regla}. ${sym}
- Nombre en el logotipo: «${id.nombre}», en ${id.letra.display}.
- Color: ${id.colores.map((c) => `${c.nombre} ${c.hex} (${c.significado}; ${c.uso})`).join('; ')}.
- Letra: ${id.letra.display} para la marca y los titulares, ${id.letra.texto} para leer${kind === 'personal' ? ', Doto Trazo solo a 20 px o más (por debajo, Hanken 500)' : ', Geist Mono para datos'}. ${id.letra.porque}
- Imagen: ${id.imagen.que} Búsquedas: ${id.imagen.fotos.join(', ')}. ${id.imagen.tratamiento ? `Tratamiento ${id.imagen.tratamiento.type} (ya en brand).` : 'Sin tratamiento.'}
- Movimiento (sus gestos; pon cada uno con "web": {"motion": "<gesto>"} en su pieza, una vez cada uno): ${id.movimiento.map((g) => `«${g.nombre}» = ${g.gesto} en ${g.donde} (${g.que})`).join('; ') || 'ninguno'}.

Cómo sale la web de la identidad (la web es la identidad puesta a trabajar, no una plantilla del sector):
- Ni un tramo con título genérico («Dónde estamos», «Nuestros productos», «Encargos», «Sobre nosotros», «Contacto»): cada tramo cuenta una parte de la metáfora o del ritual, con su título en la voz de la marca.
- Las imágenes, las de la identidad (sus búsquedas y su obra, que puede repetirse); nada de otra foto de banco suelta al lado.
- Piezas de la identidad dentro de la web: el símbolo enorme en algún sitio más que la cabecera, el objeto del oficio dibujado con formas (la bolsa, el sello, la etiqueta) y los colores con su uso.
- La portada cuenta la metáfora: se ve el objeto (en la foto, la obra o el símbolo grande) y se entiende a qué se dedica sin leer.
- Los tramos no son los genéricos del sector («Nuestros servicios», «Sobre nosotros»): salen de la metáfora y del ritual (p. ej. la tabla de hornadas como el horario de trenes del barrio), con títulos en la voz de la marca.
- Cada color solo donde significa lo que dice su «uso»; el acento, solo ahí. Fondo y tinta, los de la identidad (no hueso por defecto).
- Todos los textos en la voz; ninguna frase que valdría para otro negocio del sector.
- La primera línea, una nota con lo que haces en la web. No mandes «brand» ni «page»: ya están.`
}

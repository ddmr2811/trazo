// Estilo «Apple con degradados japoneses»: web limpia como apple.com (letra grande, mucho aire, sin cajas pesadas,
// azul solo en botones y enlaces) con tema claro y oscuro de verdad (variables con dos modos y botón de tema) y
// franjas con degradados japoneses que rompen el neutro (Asagi, halo en azules, halo en grafito, brillo azul).
// Criterio sacado de la propuesta Apple v3 de danimartin.dev, con los colores de texto que allí pasaron 4,5:1
// medidos píxel a píxel. Todo es CSS propio: degradados y grano de feTurbulence, sin imágenes.
import { APPLE } from '../tells.ts'
import type { Estilo } from './index.ts'

export const apple: Estilo = {
  id: 'apple',
  nombre: 'Apple con degradados japoneses (claro y oscuro)',
  detecta: (p) => APPLE.test(p),
  componentes: [],
  reglas: `## Estilo Apple con degradados japoneses (manda sobre «Gusto» y sobre el kit en tema, fondos, escala y azules)
Una web limpia como apple.com: letra grande, mucho aire, casi sin cajas. El neutro de la página (blanco o negro) lo rompen franjas a todo el ancho con degradados japoneses, una distinta por tramo, hechas solo con rellenos (degradados y grano): nada de imágenes de fondo.

### 1. Tema claro y oscuro de verdad (antes de dibujar nada)
Declara estas variables tal cual y ata a ellas cada color que cambie con el tema ("bind":{"fill":"texto"}); un color suelto solo si es igual en los dos modos (el botón azul y su texto blanco, lo que va sobre un halo oscuro):
{"op":"var","id":"fondo","type":"color","name":"Fondo","values":{"light":"#FFFFFF","dark":"#000000"}}
{"op":"var","id":"fondo-2","type":"color","name":"Fondo alterno","values":{"light":"#F5F5F7","dark":"#101012"}}
{"op":"var","id":"superficie","type":"color","name":"Superficie","values":{"light":"#FFFFFF","dark":"#1C1C1E"}}
{"op":"var","id":"control","type":"color","name":"Control","values":{"light":"#E8E8ED","dark":"#2C2C2E"}}
{"op":"var","id":"texto","type":"color","name":"Texto","values":{"light":"#1D1D1F","dark":"#F5F5F7"}}
{"op":"var","id":"texto-2","type":"color","name":"Texto de lectura","values":{"light":"#3A3A3D","dark":"#C7C7CC"}}
{"op":"var","id":"texto-3","type":"color","name":"Texto secundario","values":{"light":"#5C5C61","dark":"#A1A1A6"}}
{"op":"var","id":"enlace","type":"color","name":"Enlace","values":{"light":"#0059B3","dark":"#2997FF"}}
{"op":"var","id":"linea","type":"color","name":"Filete","values":{"light":"#D2D2D7","dark":"#2C2C2E"}}
{"op":"var","id":"asagi-2","type":"color","name":"Texto sobre Asagi","values":{"light":"#3A4A4C","dark":"#BBBBC0"}}
{"op":"var","id":"asagi-enlace","type":"color","name":"Enlace sobre Asagi","values":{"light":"#004E9C","dark":"#84C2FF"}}
{"op":"var","id":"cielo","type":"color","name":"Cielo de portada","values":{"light":"#E6F2F8","dark":"#000000"}}
{"op":"var","id":"asagi-acento","type":"color","name":"Acento sobre Asagi","values":{"light":"#0B5E8A","dark":"#97D2CE"}}
- El frame de la página con "bind":{"fill":"fondo"}.
- Botón de tema en la cabecera, a la derecha: un frame de 96 × 32, radio 6, "bind":{"fill":"control"}, "web":{"theme":true}, con dentro dos parejas en el mismo sitio, cada una con su icono Y su palabra (no solo el icono): el icono "sun" (x 12) y el texto «Claro» (x 34) con "web":{"mode":"dark"} (en oscuro dice a qué cambias) y el icono "moon" y el texto «Oscuro» con "web":{"mode":"light"}; iconos de 16 con "bind":{"stroke":"texto"} y texto de 14 en 500 con "bind":{"fill":"texto"}.

### 2. Fondos: el neutro y las franjas japonesas (copia los rellenos; cambia solo lo que se diga)
Cada franja es el frame del tramo, a todo el ancho, con su fill base y sus capas en "fills" (de abajo arriba). Una franja distinta por tramo, nunca dos iguales seguidas; entre franjas, tramos en el neutro ("fondo" o "fondo-2") para que el color respire. Dentro de una franja nada de paneles opacos que la tapen: el texto va directo sobre el degradado.
- Portada (cielo suave): fill atado a "fondo"; lo que tenga que ir del color del fondo en lo alto de la portada (el hueco de una marca), atado a "cielo"; fills [{"type":"linear","mode":"light","angle":180,"stops":[{"color":"#E5F1F8","at":0},{"color":"#EBF4FA","at":52},{"color":"#F7FBFE","at":84},{"color":"#FFFFFF","at":100}],"from":"#E5F1F8"},{"type":"radial","mode":"dark","at":[50,100],"size":[76,42],"stops":[{"color":"#0071E31C","at":0},{"color":"#0071E300","at":72}],"from":"#0071E31C"}].
- Asagi (verde agua a azul petróleo; para precios u oferta): fill atado a "fondo"; fills [{"type":"linear","mode":"light","angle":180,"stops":[{"color":"#FFFFFF","at":0},{"color":"#E3EEE4","at":22},{"color":"#C4E3DC","at":55},{"color":"#97D2CE","at":100}],"from":"#FFFFFF"},{"type":"linear","mode":"dark","angle":180,"stops":[{"color":"#0E1A1F","at":0},{"color":"#16323C","at":40},{"color":"#284A5C","at":75},{"color":"#2F5F69","at":100}],"from":"#0E1A1F"},{"type":"radial","mode":"dark","at":[50,0],"size":[90,60],"stops":[{"color":"#97D2CE38","at":0},{"color":"#97D2CE00","at":60}],"from":"#97D2CE38"}]. Sobre Asagi: títulos y cifras en "texto"; lectura y secundarios en "asagi-2" (nunca "texto-3": no pasa en el verde del final); enlaces en "asagi-enlace"; un dato destacado en "asagi-acento". El texto pequeño y los enlaces, en el 70 % de arriba de la franja; en lo que queda, solo letra de 24 o más (allí el verde y el petróleo se aclaran).
- Halo en azules (oscuro en los dos temas; para la cifra o el trabajo estrella): fill "#000000" sin variable; fills [{"type":"radial","at":[50,62],"size":[62,58],"stops":[{"color":"#0B2D66","at":0},{"color":"#0B2D668C","at":48},{"color":"#0B2D6600","at":82}],"from":"#0B2D66"},{"type":"radial","at":[8,52],"size":[24,42],"stops":[{"color":"#5AC8FA73","at":0},{"color":"#5AC8FA00","at":72}],"from":"#5AC8FA73"},{"type":"radial","at":[92,52],"size":[24,42],"stops":[{"color":"#5AC8FA73","at":0},{"color":"#5AC8FA00","at":72}],"from":"#5AC8FA73"},{"type":"grain","from":"#FFFFFF","amount":0.05},{"type":"linear","angle":180,"stops":[{"color":"#0000008C","at":0},{"color":"#00000073","at":35},{"color":"#000000B3","at":70},{"color":"#000000","at":100}],"from":"#0000008C"}]. Textos con colores fijos: títulos #F5F5F7, lectura #C7C7CC, secundarios #A1A1A6, enlaces y una palabra destacada #64D2FF. El texto en la columna central (del 22 al 78 % del ancho): los halos azules de los lados quedan fuera.
- Halo en grafito (para «Sobre mí»; en claro, el gris plano): fill atado a "fondo-2"; fills [{"type":"radial","mode":"dark","at":[62,50],"size":[62,80],"stops":[{"color":"#1B1E26","at":0},{"color":"#1B1E2699","at":50},{"color":"#1B1E2600","at":85}],"from":"#1B1E26"},{"type":"radial","mode":"dark","at":[80,45],"size":[24,42],"stops":[{"color":"#C7C7CC7A","at":0},{"color":"#C7C7CC00","at":70}],"from":"#C7C7CC7A"},{"type":"grain","mode":"dark","from":"#FFFFFF","amount":0.05},{"type":"linear","mode":"dark","angle":180,"stops":[{"color":"#00000040","at":0},{"color":"#000000A6","at":55},{"color":"#000000","at":100}],"from":"#00000040"}]. Textos atados a "texto", "texto-2" y "texto-3", todos en la mitad izquierda (hasta el 58 % del ancho): el núcleo gris del halo va a la derecha, sin texto encima.
- Contacto, brillo azul en oscuro y halo pastel fundido a blanco en claro: fill atado a "fondo-2"; fills [{"type":"linear","mode":"light","angle":180,"stops":[{"color":"#A7B7CB","at":0},{"color":"#D5DEE9","at":30},{"color":"#FFFFFF","at":58}],"from":"#A7B7CB"},{"type":"radial","mode":"light","at":[50,18],"size":[62,40],"stops":[{"color":"#C4D6F0","at":0},{"color":"#C4D6F000","at":80}],"from":"#C4D6F0"},{"type":"radial","mode":"light","at":[50,24],"size":[24,26],"stops":[{"color":"#F7D9CB","at":0},{"color":"#F7D9CB00","at":75}],"from":"#F7D9CB"},{"type":"radial","mode":"light","at":[64,26],"size":[16,22],"stops":[{"color":"#F3C4CF","at":0},{"color":"#F3C4CF00","at":75}],"from":"#F3C4CF"},{"type":"grain","mode":"light","from":"#000000","amount":0.035},{"type":"linear","mode":"light","angle":180,"stops":[{"color":"#FFFFFF4D","at":0},{"color":"#FFFFFFCC","at":30},{"color":"#FFFFFF","at":58}],"from":"#FFFFFF4D"},{"type":"radial","mode":"dark","at":[50,0],"size":[60,45],"stops":[{"color":"#2997FF52","at":0},{"color":"#0B2D6638","at":45},{"color":"#10101200","at":80}],"from":"#2997FF52"}]. Textos atados a "texto", "texto-3" y "enlace"; los campos del formulario con "bind":{"fill":"superficie","stroke":"linea"}.

### 3. Composición a lo Apple (manda sobre la rejilla, la ficha y la escala de «Gusto»)
- Contenido centrado de 980 a 1080 de ancho (márgenes iguales); portada y cabezas de tramo centradas, tramos de lectura alineados a la izquierda en esa misma columna.
- Escala: titular de portada de 80 a 96 en 600, lineHeight 1,05 y letterSpacing −0,03 em; títulos de tramo de 48 a 56 en 600, lineHeight 1,08; lectura de 19 a 21 con lineHeight 1,45 en "texto-2"; secundarios de 14 a 15 en "texto-3"; cifras grandes de 64 a 80 en 600. Nada intermedio.
- Aire: de 120 a 160 entre el borde de la franja y su contenido; cada tramo, una idea.
- Titulares grandes (48 o más) pueden llevar el degradado en las letras: fills [{"type":"linear","mode":"dark","angle":96,"stops":[{"color":"#FFFFFF","at":0},{"color":"#D6EAFF","at":52},{"color":"#5AC8FA","at":100}],"from":"#FFFFFF"},{"type":"linear","mode":"light","angle":96,"stops":[{"color":"#0B2A4A","at":0},{"color":"#1F578A","at":48},{"color":"#2B6294","at":100}],"from":"#0B2A4A"}]; solo uno o dos en la página y nunca sobre Asagi claro.
- Sin cajas pesadas: nada de rejillas de tarjetas con borde ni sombras. Si algo necesita superficie (el formulario, un panel de datos), "superficie" con radio 18, sin borde ni sombra, y como mucho uno por tramo. Listas con filetes de 1 px atados a "linea".
- Una etiqueta de estado ("web":{"status":…}) lleva su texto atado a "texto": Trazo lo tiñe del color del estado y se lee en los dos temas.
- Azul solo en botones y enlaces: botón principal #0071E3 con texto #FFFFFF (14–17 en 500, alto 44, radio 8, nunca pastilla); la acción segunda, un enlace de texto atado a "enlace" (o "asagi-enlace"). Ni un azul más, salvo el aviso de la marca.
- Cabecera de 52, pegajosa ("web":{"sticky":true}), atada a "fondo", con un filete de 1 px atado a "linea" abajo; enlaces de 14 atados a "texto"; a la derecha el botón de tema y la acción principal.
- Grano y halos solo en las franjas; nada de brillos sueltos, sombras de color ni cristal.
- Contraste: 4,5:1 en los dos temas (3:1 a partir de 24 px) en cada punto del degradado que pisa el texto; Trazo lo mide en claro y en oscuro. Si un color no llega, se cambia el texto (más claro o más oscuro), nunca el fondo de la franja.`,
}

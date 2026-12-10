// Estilo «Glass» de Dani: Liquid Glass (claro, refracción y muelles), el del kit de bilalgursen (MIT), no el esmerilado
// oscuro, que queda archivado. Reglas de la guía del kit (docs/layout.md). En el
// lienzo y en el HTML el cristal es una vista previa en CSS; al exportar a React, cada nodo marcado es el componente
// real del kit (se instala tal cual, sin reescribir ni imitar su motor).
import type { Estilo } from './index.ts'

export const glass: Estilo = {
  id: 'glass',
  nombre: 'Glass (Liquid Glass)',
  detecta: (p) => /\b(glass|cristal|iphone|apple|liquid)\b/i.test(p),
  componentes: [],
  reglas: `## Estilo Glass (Liquid Glass, como iOS 26): manda sobre «Gusto» en los controles marcados
El cristal deforma lo que tiene detrás como una lente y se mueve con muelles. En este estilo, y solo en los nodos marcados, el cristal y las formas redondas de los controles son lo que toca; en todo lo demás siguen prohibidos.
- Página clara en blanco hueso (#F5F4F0 o parecido) con letra negra grande y apretada; también vale en oscuro.
- Cristal solo en los controles (botones, pestañas, interruptores, casillas, una insignia, un campo) y en tarjetas pequeñas que tengan color o una imagen detrás. Los paneles, la barra lateral, el inspector y la página son elementos normales, con su fondo y su borde.
- Márcalos con "web": {"glass": {"c": "button" | "tabs" | "card" | "switch" | "checkbox" | "badge" | "input", "material": "clear" | "tinted", "size": "sm" | "md" | "lg", "checked": true}} en el frame del control. Su contenido son sus hijos: el texto del botón; un texto por pestaña (la primera es la activa); el texto de la etiqueta del interruptor o la casilla; la palabra de la insignia; el texto de ejemplo del campo. Trazo lo exporta con el componente real del kit.
- El cristal transparente («clear») necesita algo detrás que deformar (color, foto, texto). Sobre un fondo liso, «tinted» con un fill de color.
- Una sola altura por fila: 40 px (size md) o 48 px (size lg); todo lo de la fila con esa altura. Interruptor de 28 px y casilla de 22 px, centrados en la fila.
- 8 px o más entre dos botones de cristal (por debajo de 6 se funden); acciones que van juntas, en un grupo.
- Iconos para las acciones (con nombre en la etiqueta) y palabras para las opciones y la acción principal. Una insignia lleva una sola palabra corta.
- Texto largo y formularios largos, sobre una tarjeta normal, no sobre cristal.
- Sin text-shadow, halos ni mayúsculas espaciadas; etiquetas en tipo frase y nada de letra de 10 px.`,
}

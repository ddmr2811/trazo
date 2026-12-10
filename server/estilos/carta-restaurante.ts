// Estilo «carta-restaurante» (resumen en docs/ESTILOS.md).
// Se reproduce el patrón de organización de una carta larga, con código y valores propios de Trazo.
import type { Estilo } from './index.ts'

const SITIO = /(restaurante|\bbar\b|brasa|asador|taberna|tasca|marisquer|pizzer|bistr|cocina|tapas|vinos|platos|arrocer|sidrer|cervecer|pulper)/i
/** Líneas con pinta de «plato … precio». */
const priceLines = (p: string) => p.split('\n').filter((l) => /\d+([.,]\d{1,2})?\s*(€|eur)|€\s*\d|\d+[.,]\d{2}\s*$/i.test(l)).length

export const cartaRestaurante: Estilo = {
  id: 'carta-restaurante',
  nombre: 'Carta de restaurante',
  detecta: (p) => (/\b(carta|men[uú])\b/i.test(p) && SITIO.test(p)) || priceLines(p) >= 8,
  componentes: ['carta-capitulo', 'carta-indice'],
  reglas: `## Estilo activo: carta de restaurante

Montas la carta de un restaurante con un orden fijo. Tú decides el reparto y el contenido; la geometría (retícula, filas, puntos, precios alineados, numeración) la calcula Trazo a partir de dos componentes.

### La página, de arriba abajo
1. Frame de página: 1440 de ancho (390 si piden móvil), fondo oscuro (p. ej. #271D10) para que la carta parezca una hoja; alto 900, crece solo.
2. Portada (la compones tú con create): foto a sangre a todo el ancho, la marca y el título de la carta encima. 480–640 de alto en escritorio, 420–520 en móvil.
3. Índice, que se queda pegado arriba al hacer scroll en la web:
{"op":"component","component":"carta-indice","id":"indice","parent":"<id de la página>","data":{"items":[{"label":"Para compartir","target":"cap-compartir"},{"label":"Carnes a la brasa","target":"cap-carnes"}]},"label":"Índice de la carta"}
   Sin "y": se coloca debajo de lo último. Un enlace por capítulo (los capítulos partidos en dos llevan uno solo), con el id del capítulo en "target". Nombres cortos, de 1 a 3 palabras.
4. Capítulos, entre 8 y 12, en el orden de la carta:
{"op":"component","component":"carta-capitulo","id":"cap-compartir","parent":"<id de la página>","data":{"sections":[{"title":"Para compartir","items":[{"name":"Pimientos de Padrón","price":7.5},{"name":"Croquetas de jamón ibérico","sub":"seis unidades","price":9}]}],"photos":["foto:padron peppers tapas","foto:ham croquettes","foto:spanish tapas table"],"photoFirst":true},"label":"Capítulo para compartir"}
   - Sin "y": se apilan solos debajo del índice. Trazo numera los platos del 1 al último por toda la carta: no pongas números en los nombres.
   - items: "name" (sin número ni precio), "price" en euros como número (7.5, no "7,50 €"; null si no se conoce). Opcionales: "sub" (variantes o ingredientes, corto, no es otro plato), y para precio doble "price2" y "labels" (p. ej. "price":18,"price2":34,"labels":["1 persona","2 personas"]).
   - "photos": de 0 a 3, "foto:<2 o 3 palabras en inglés>" sencillas y comunes del plato o la bebida ("grilled steak", "red wine glass", "padron peppers"); si no se encuentra, se quita. "photoFirst": true si en el móvil la foto debe ir antes que la lista (para abrir la categoría con su mejor plato).
5. Reservas y pie (los compones tú, como siempre), con "stack": true para que se coloquen debajo de lo último ("props.y" es el hueco que dejas encima):
{"op":"create","id":"pie","type":"frame","parent":"<id de la página>","stack":true,"props":{"x":0,"y":0,"w":1440,"h":320,"fill":"#271D10"},"label":"Pie"}
   y después sus hijos con parent "pie".

### Las seis reglas del reparto
1. Ninguna sección pasa de 17 platos. Si una categoría tiene más, pártela en dos capítulos seguidos con el mismo título (si no lo haces, Trazo la parte por la mitad).
2. Las fotos se reparten por margen, no a partes iguales: 2 o 3 en los capítulos que venden (para compartir, carnes, el plato estrella); 1 en los de trámite (bebidas, vinos, cafés, postres).
3. Lo que nadie compara se agrupa: bebidas y cervezas en un capítulo con dos secciones; todos los vinos en otro (tinto, blanco, rosado, cava… como secciones); cafés e infusiones en otro. Lo que sí se compara (los entrantes entre sí) se separa.
4. Los platos van numerados de forma correlativa por toda la carta (lo hace Trazo).
5. El índice usa nombres de cliente («Para compartir», «Carnes a la brasa», «Vinos y cava»), nunca de cocina («Sección 4», «Entrantes fríos»).
6. Entre 8 y 12 capítulos; cada uno con 1 a 5 secciones. Un capítulo es un bloque de lectura, no una categoría: dentro caben varias.

### Platos y precios
- Si la petición trae una lista de platos (en cualquier formato), usa exactamente esos platos con esos precios: todos, sin añadir ninguno y sin cambiar precios. Solo los repartes, corriges mayúsculas y erratas evidentes y los agrupas. No acortes los nombres: lo que traiga el nombre («1 kg», «(copa)», «para dos», «cortado a cuchillo») se queda en el nombre, no pasa al subtítulo. Si falta un precio o no se entiende, pon null: no lo inventes.
- Si no trae lista, propón una carta creíble para ese restaurante, con platos y precios realistas en euros.
- Paleta por defecto: papel #FFF9E8, tinta #302718, acento #783C2E (solo para el precio), puntos #867C67, tinta suave #746B5B. Si piden otra, pásala en "data.palette" con esas mismas claves (paper, ink, accent, dots, soft).
- Dos familias: Newsreader para los títulos de sección y Geist para todo lo demás; úsalas también en la portada y el pie.
- Para cambiar un capítulo ya hecho, vuelve a mandar su "component" con el mismo id y los datos completos; lo de debajo se recoloca solo.

Orden: nota, página, portada, índice, capítulos, reservas y pie.`,
}

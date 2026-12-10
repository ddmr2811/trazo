# Estilos de organización

Un estilo es un bloque de reglas de composición para un tipo de encargo (una carta de restaurante, por ejemplo). Se añade al prompt del servidor junto al de sistema **solo cuando está activo**, y trae los **componentes** que la IA puede usar con él. La IA sigue mandando operaciones y decide el reparto y el contenido; los componentes calculan la geometría (retícula, medidas de texto, numeración).

## Cuándo se activa

1. **Selector** de la barra de la IA: *Automático*, un estilo concreto o *Sin estilo*. Se guarda en el documento (`doc.style`) y viaja con él, también en el modo incrustado.
2. **Por el texto**, en Automático: cada estilo tiene un `detecta(prompt)`. "hazme la carta de un restaurante de brasa" o una lista pegada con 8 o más líneas de precio activan `carta-restaurante`. El estilo detectado se queda guardado en el documento.
3. **Con datos**: si la petición trae una lista de platos con precios, en cualquier formato, la IA la reparte según las reglas sin inventar platos ni precios (si falta un precio, `null`).

## Piezas

- `server/estilos/index.ts`: el registro (`ESTILOS`) y `elegirEstilo(doc.style, prompt)`.
- `server/estilos/<estilo>.ts`: `id`, `nombre`, `detecta`, `reglas` (texto para el prompt) y `componentes` que deja usar.
- `shared/components/index.ts`: el registro de componentes (`COMPONENTS`). Cada uno tiene un esquema zod de sus datos, un `build` que devuelve los nodos y, opcionalmente, un `after` (la carta renumera los platos).
- `shared/components/measure.ts`: medida de texto. En el navegador mide con canvas y la fuente real (`src/measure.ts`); en el servidor y en las pruebas, una aproximación.
- `GET /api/estilos` da la lista para el selector; el evento `start` del streaming dice qué estilo se aplicó.

El servidor valida los datos de cada `component` con su esquema y solo acepta los componentes del estilo activo. Las fotos `foto:…` dentro de los datos se resuelven en el servidor; si no aparece ninguna, se quitan en vez de poner una al azar.

## Añadir un estilo

1. Un módulo en `server/estilos/` con sus reglas y una línea en `ESTILOS`.
2. Si necesita componentes, un módulo en `shared/components/` y una línea en `COMPONENTS`.

No hay que tocar el motor (aplicar operaciones, animación, exportar), ni el contrato del modo incrustado.

## `carta-restaurante`

Se reproduce el patrón de organización de una carta larga, con código y valores propios.

- `carta-indice`: fila de anclas de 56 px, pegajosa en la web; en el móvil se desplaza en horizontal, con 44 px de alto por enlace.
- `carta-capitulo`: de 1 a 5 secciones (título en Newsreader y filas de plato) y de 0 a 3 fotos en 4:5.
  - En escritorio: retícula de 1140 en 2 columnas con hueco de 64, la lista a la izquierda y las fotos a la derecha; sin fotos, la lista se reparte en las dos columnas.
  - En el móvil: una columna al 89 %, con "foto primero" por capítulo.
  - Una sección de más de 17 platos se parte en capítulos seguidos con el mismo título.
- Fila de plato: el nombre (con su número) se mide. Si no cabe, pasa a la línea siguiente, y los puntos siguen a la última línea hasta el precio, que va anclado al borde derecho y es lo único en color de acento.
- La numeración es correlativa por toda la carta. Si se cambia un capítulo, los de debajo se recolocan y se renumeran.

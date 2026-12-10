# Formato de documento de Trazo (`.trazo.json`)

JSON plano, versión 2 (los archivos de la versión 1 se abren y se migran solos: la 2 solo añade campos). La fuente de verdad del esquema es [`shared/ops.ts`](../shared/ops.ts) (`docSchema`, con zod); al abrir un archivo se valida con él.

```json
{
  "format": "trazo",
  "version": 2,
  "name": "Web del despacho",
  "root": ["home"],
  "nodes": {
    "home": { "id": "home", "type": "frame", "name": "Inicio", "parent": null, "children": ["titulo"],
              "x": 0, "y": 0, "w": 1440, "h": 900, "fill": "#ffffff", "...": "..." },
    "titulo": { "id": "titulo", "type": "text", "parent": "home", "children": [], "x": 120, "y": 96,
                "w": 640, "h": 62, "text": "Asesoría fiscal sin sorpresas", "fontSize": 48, "...": "..." }
  }
}
```

## Reglas

- `nodes` es un mapa `id → nodo`. Los ids: letras, números, `-` y `_`, hasta 48 caracteres, únicos.
- `root` lista los nodos de nivel superior; cada nodo lista sus hijos en `children`. **El orden es el de pintado**: el primero queda debajo, el último encima.
- `parent` apunta al padre (`null` en nivel superior) y tiene que coincidir con `children` del padre. Solo los `frame` tienen hijos.
- `x`, `y` son relativos al padre, en píxeles. Los nodos de nivel superior están en coordenadas del lienzo.
- Colores: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` o `transparent`.

## Propiedades de un nodo

| Campo | Tipo | Para | Notas |
|---|---|---|---|
| `id`, `type`, `name`, `parent`, `children` | | todos | `type`: `frame`, `rect`, `ellipse`, `text`, `image`, `path` |
| `x`, `y`, `w`, `h` | número | todos | píxeles |
| `fill` | color | todos | en `text` es el color de la letra |
| `stroke`, `strokeWidth` | color, número | todos menos texto | borde interior; `strokeWidth: 0` = sin borde |
| `radius` | número | frame, rect, image | en `ellipse` no se usa |
| `opacity` | 0–1 | todos | |
| `shadow` | `{x, y, blur, color}` o `null` | todos | sombra exterior |
| `hidden` | booleano | todos | |
| `clip` | booleano | frame | recorta el contenido al frame |
| `text`, `fontSize`, `fontWeight`, `fontFamily`, `align`, `lineHeight`, `letterSpacing` | | text | `fontFamily`: `Geist`, `Newsreader`, `Geist Mono`, `Hanken Grotesk`, `Doto Trazo` (estas dos las sirve Trazo y van incrustadas al exportar a HTML); `align`: `left`, `center`, `right`; `lineHeight` es multiplicador |
| `src` | texto | image | `https://…` o `data:image/…`; se pinta con `object-fit: cover` |
| `component`, `data` | texto, objeto (opcional) | raíz de un componente | qué componente lo creó (`carta-capitulo`, `carta-indice`) y los datos con los que se rehace |
| `dish` | `{n, name, price, price2?, labels?, sub?}` (opcional) | fila de plato | el número y el precio como datos (`price` en euros, `null` si falta), no solo como texto; se exportan como `data-n` y `data-price` |
| `pattern` | `"dots"` (opcional) | rect | se pinta como una línea de puntos (el relleno entre plato y precio) |
| `web` | `{sticky?, link?, scrollX?}` (opcional) | todos | al exportar a HTML: se queda pegado arriba, es un enlace (`#id` o `https://…`), se desplaza en horizontal |
| `credit` | `{source, author, license, link, authorLink?}` (opcional) | image | de dónde sale la foto (Pexels, Unsplash, Pixabay o Wikimedia Commons), para citarla o pagar su licencia; se ve en el panel de la capa y va en un comentario "Créditos de fotos" al exportar a HTML |
| `layout` | `{dir, gap, pad, align, justify}` o `null` (opcional) | frame | auto layout como flex: `dir` `row`/`column`, `gap`, `pad` [arriba, derecha, abajo, izquierda], `align` `start`/`center`/`end`/`stretch` (eje cruzado), `justify` `start`/`center`/`end`/`between` (eje principal). Trazo recoloca los hijos y guarda sus x, y, w, h ya calculados |
| `sizeW`, `sizeH` | `fixed` / `hug` / `fill` (opcional) | todos | ajustar al contenido (frames con auto layout y textos) o rellenar el padre (hijos de un auto layout) |
| `rotation` | grados (opcional) | todos | sobre el centro |
| `flipX`, `flipY` | booleanos (opcionales) | todos | volteo |
| `fills` | lista de `{type, from, to?, angle?}` (opcional) | todos menos texto | rellenos encima de `fill`: `solid`, `linear` (con `angle` en grados, como CSS) o `radial`; el último va encima |
| `group` | booleano (opcional) | frame | grupo: sin fondo, se ajusta a lo que contiene |
| `path`, `vb` | "d" de SVG; `[ancho, alto]` | path | el trazado en coordenadas de `vb`, estirado a `w × h`; el grosor del borde no se deforma |
| `cap`, `join`, `fillRule` | `round`/`butt`/`square`; `round`/`miter`/`bevel`; `nonzero`/`evenodd` (opcionales) | path | remates, uniones y regla de relleno |
| `icon` | texto (opcional) | path | nombre del icono de Lucide del que sale (la IA lo pide así y el servidor pone el trazado) |
| `main` | booleano (opcional) | frame | componente principal |
| `set`, `variantProps` | booleano; `{Propiedad: valor}` (opcionales) | frame | conjunto de variantes (frame cuyos hijos son principales con `variantProps`) |
| `instanceOf`, `overrides` | id; `{idEnElPrincipal: {prop: valor}}` (opcionales) | frame | instancia de un principal y lo que cambia en ella (`$self` para la propia instancia). Sus hijos los deriva Trazo: llevan `ref` (el nodo del principal del que salen) y su id es `<instancia>-<ref>` |
| `slot` | booleano (opcional) | frame dentro de un principal | cada instancia pone ahí su propio contenido |
| `bind` | `{prop: idDeVariable}` (opcional) | todos | propiedades atadas a variables |
| `themeMode` | texto (opcional) | frame | modo de las variables para ese frame y lo de dentro (`light`, `dark`…) |
| `variant` | `{of, label}` (opcional) | frame de nivel superior | marca una variante: `of` es el id del frame original y `label` su letra (`A`, `B`, `C`). Se quita al elegirla con "Quedarme con esta". |

Los campos que Trazo no conoce (en el documento o en un nodo) se conservan tal cual al editar y al guardar.

Los nodos guardan siempre todas las propiedades (las que no aplican a su tipo con su valor por defecto), para que cualquier herramienta pueda leerlos sin conocer los valores por defecto.

En el documento, `pages` (opcional) es la lista de páginas `{id, name, root}` y `page` la activa, cuyos nodos de nivel superior están en `root` (las demás los guardan en su `root`). Un documento sin `pages` tiene una sola página.

En el documento, `variables` (opcional) es la lista de variables `{id, name, type: color|number|string|boolean, values: {light: …, dark: …}}`, `modes` los modos (por defecto `light` y `dark`) y `mode` el activo.

En el documento, `style` (opcional) guarda el estilo de organización elegido (`carta-restaurante`, o `ninguno` para no detectar ninguno; sin él, se detecta por la petición). Ver [ESTILOS.md](ESTILOS.md).

## Operaciones de la IA

La IA no reescribe el documento: devuelve operaciones JSON, una por línea (`opSchema` en `shared/ops.ts`):

```json
{"op":"note","text":"Creo la cabecera"}
{"op":"create","id":"cta","type":"frame","parent":"home","props":{"x":120,"y":400,"w":200,"h":48,"fill":"#2456F5","radius":6},"label":"Botón principal"}
{"op":"update","id":"cta","props":{"w":240},"label":"Botón más ancho"}
{"op":"move","id":"cta","x":160,"y":420,"parent":"home","index":0,"label":"Recolocar botón"}
{"op":"delete","id":"cta","label":"Quitar botón"}
```

También `{"op":"page","id":"pagina-contacto","name":"Contacto"}` (crea la página si no existe y pasa a ella) y `{"op":"var","id":"color-primario","type":"color","values":{"light":"#2456F5","dark":"#7EA2FF"}}` (crea o cambia una variable).

Con un estilo activo hay dos más:

```json
{"op":"component","component":"carta-capitulo","id":"cap-1","parent":"pagina","data":{"sections":[{"title":"Para compartir","items":[{"name":"Pimientos de Padrón","price":7.5}]}],"photos":["foto:padron peppers"]},"label":"Capítulo"}
{"op":"create","id":"pie","type":"frame","parent":"pagina","stack":true,"props":{"w":1440,"h":320},"label":"Pie"}
```

`component` crea un componente a partir de datos; sin `y`, se apila debajo del hijo más bajo del padre, y volver a mandarlo con el mismo id lo rehace en su sitio. `stack: true` en `create` hace lo mismo con un nodo normal (`props.y` es el hueco). En los dos casos el padre crece si hace falta.

`props` admite cualquier propiedad de la tabla (todas opcionales). El servidor valida cada línea antes de mandarla al navegador; el navegador comprueba contra el documento (que el id exista, que el padre sea un frame) al aplicarla.

## Variantes

Con un frame seleccionado, "Variantes" primero deduce qué tipo de web es y elige tres direcciones de arte que contrasten (paleta, tipografía, composición e imagen distintas; ninguna es "el original pulido"). Luego pide las tres versiones a la vez, una petición por variante y las coloca en fila a su derecha como frames de nivel superior con `variant`. Cada variante solo puede tocar su propio frame; los ids que invente el modelo llevan delante su letra (`a-titulo`, `b-titulo`…) para no chocar entre sí.

"Quedarme con esta" pone la variante en el sitio del original (mismo padre, orden, `x`, `y` y nombre, pero conserva su id) y borra el original y las demás variantes. "Quedarme con el original" solo borra las variantes. Las dos cosas son un paso de deshacer.

## Exportar

- **PNG**: el frame de la selección (o el primero) a 2×.
- **HTML/CSS**: el frame como página estática con posiciones absolutas, una clase por nodo y las fuentes de Google Fonts. Es un punto de partida fiel al diseño, no una maqueta adaptable. Los nodos con `web.sticky` se quedan arriba al hacer scroll, los `web.link` son enlaces (y su destino lleva `id` y margen para no quedar debajo de lo pegado), y un script corto marca en el índice el capítulo que se está viendo.

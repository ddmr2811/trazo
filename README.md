# Trazo

Editor de diseño sencillo (frames, formas, texto e imágenes) en el que ves a Claude diseñar en el lienzo: su cursor vuela a cada elemento, el contorno se traza y luego se rellena, los cambios entran con muelles y el texto se escribe letra a letra.

Licencia Apache 2.0 (ver [LICENSE](LICENSE)), salvo lo que dice [NOTICE.md](NOTICE.md): las fuentes van con su licencia SIL OFL 1.1 y la marca "dm" no es libre.

## Uso

- Escribe en la barra de abajo ("hazme una landing para una cafetería", "pon el botón en cobalto y más grande") y pulsa Intro. Si hay algo seleccionado, Claude lo toma como "esto".
- Barra del agente (arriba): paso en curso, velocidad 1× / 2× / Instantáneo, Detener y Deshacer turno.
- **Variantes:** selecciona un frame y pulsa "Variantes", en el lienzo o en la barra de la IA, donde lo que escribas se aplica a las tres. Claude deduce qué tipo de web es y elige tres direcciones de arte que contrastan (su nombre sale en la etiqueta). Después, tres cursores ("Claude A/B/C") diseñan a la vez las tres versiones en fila a su derecha. Encima de cada una aparece "Quedarme con esta", que la pone en el sitio del original y quita las demás (se deshace con Ctrl+Z).
- **Estilos:** el botón de estilo de la barra de la IA elige cómo se organiza el encargo. Con *Carta de restaurante* (o con una petición como "hazme la carta de un restaurante de brasa", o pegando una lista de platos con precios), Claude monta la carta por capítulos e índice, y Trazo calcula cada fila: número, nombre, puntos y precio alineado. La exportación a HTML lleva el índice pegajoso y los enlaces a cada capítulo. Ver [docs/ESTILOS.md](docs/ESTILOS.md).
- **Proveedores de IA** (por `.env`): Claude por defecto (`CLIPROXY_URL`, `CLIPROXY_API_KEY`, `TRAZO_MODEL` y, si quieres más, `TRAZO_MODELS`) y Gemini si pones `GEMINI_API_KEY` y `GEMINI_MODELS` (su API compatible con OpenAI; `GEMINI_URL` y un proxy HTTP solo para Gemini, `GEMINI_PROXY`, opcionales). `GET /api/health` dice qué hay configurado (sin claves) y `POST /api/chat` `{model?, messages}` devuelve una respuesta de texto de cualquier modelo; `/api/ai` acepta `model`. En la barra superior se elige el modelo (los del `.env`), el sistema (**Libre** o **Sistema cerrado**: solo las variables, letras, colores y radios que ya tiene el documento) y la **pasada de resta** (goma): quita sobrediseño sin crear nada ni borrar contenido. Si la IA no empieza a responder en `TRAZO_AI_TIMEOUT_MS` (60 s), el error lo dice.
- **Carpetas** (tipo Shape FS): nómbralas en el encargo ("tarjetas 3x4 para X, fondos de cielos-atmosfera, marca del kit dm") o elígelas con el botón "Carpetas" de la barra. Trazo las abre antes de diseñar (hoja de contacto numerada y sus notas, "Carpeta abierta" en el turno) y les da uno de dos papeles: *referencia* (recrea ambiente, paleta y grano con rellenos propios; nunca incrusta el archivo) o *materia prima* (usa el archivo real). Solo es materia prima lo propio o con licencia libre (el manifiesto de `TRAZO_CARPETAS`, como [`server/carpetas.ejemplo.json`](server/carpetas.ejemplo.json), y un `LICENCIA.json` opcional); lo demás responde 403 en `/api/carpetas/:id/archivo/*`. Solo lectura y solo dentro de las raíces del manifiesto.
- **Brújula de diseño** (opcional): `TRAZO_BRUJULA` apunta a un Markdown con tus ideas y preferencias (formato en [`server/brujula.ejemplo.md`](server/brujula.ejemplo.md)) y `TRAZO_DESIGN_MD_DIR` a una carpeta de `<marca>/DESIGN.md` de webs reales (p. ej. awesome-design-md, MIT). En cada encargo elige 2 o 3 fuentes afines a su tipo, toma sus principios (cuántos oscuros apila, cuánto aparece el acento, ritmo de tamaños, densidad, qué evita) y no sus valores, y lo enseña en el turno («Brújula: …», con qué tomó y qué cambió). La revisión falla si el resultado lleva a la vez el acento, la letra y el radio del botón de una misma web, una letra de marca o de pago, o la imagen de una idea «solo inspiración». Sin las variables, todo sigue igual.
- **Molde de trabajos** (con la Brújula): si el encargo enseña trabajos, casos o proyectos, entra la idea del molde (una fila cuya guía en Markdown está junto a la brújula): su mecanismo, su receta de imágenes y sus comprobaciones. Tras generar, la revisión mide en la web exportada (a 2560 y 1440 el escritorio, a 390 el móvil) los rechazos de siempre: capturas de web en la lista, más de un acento, filas iguales de solo texto y cifra, franja vacía a lo ancho, filas de tres tarjetas, tarjetas dentro de tarjetas e imágenes del juego con distinta luz o tono (`server/molde.ts`). Además, un segundo modelo (`TRAZO_CRITICA_MODEL`, o el de otro proveedor del `.env`) critica las capturas de escritorio y 390, y la pasada de arreglo corrige con todo eso. Mientras Trazo no tenga generador de imágenes, cada objeto va como un marcador liso del mismo tono.
- **Juego de imágenes** (opcional): con un proveedor de imágenes en el `.env` (`TRAZO_IMG_MODEL`; por defecto, `/images/generations` con formato OpenAI en el mismo proxy de los modelos de texto, o `TRAZO_IMG_URL` y `TRAZO_IMG_KEY`; `TRAZO_IMG_PROVEEDOR=gemini` para la API de Gemini con una clave con facturación), cada trabajo del molde lleva su objeto (`"src":"objeto:…"`): se genera con una receta fija de foto de estudio, se recorta a 2:1 alrededor del objeto y se iguala por código con los demás (gris, la misma mediana de luz, el mismo grano y un solo tono). Se repite la que traiga horizonte (medido) o texto, logos, pantallas o personas (un juez con visión, `TRAZO_JUEZ_MODEL`). El turno enseña el paso «Juego de imágenes» con el modelo que hizo cada una. Sin proveedor, marcadores lisos.
- **Visuales a medida y Antigravity** (opcional): con proveedor de imágenes, la IA puede pedir `"src":"ia:<descripción>"` para un visual que no está en un banco (el fondo editorial de una portada, una pieza de marca), con versión clara y oscura (`web.mode`); Trazo lo genera, lo recorta a su caja y lo guarda en caché. `TRAZO_IMG_PROVEEDOR` admite una cadena en orden (`antigravity,openai`). `antigravity` usa el binario oficial `antigravity acp` (Agent Client Protocol por stdio) con una carpeta de sesión propia en la que el dueño inicia sesión una vez (`TRAZO_AGY_BIN`, `TRAZO_AGY_DIR`, `TRAZO_AGY_APPDATA`, `TRAZO_AGY_PROXY`): Trazo solo aprueba su subagente de imágenes y recoge la imagen de la carpeta de la sesión; nunca lee credenciales. El modelo de imagen no consta, así que el turno lo llama «Google (Antigravity)».
- **Modo** (botón de la barra): *Auto*, *Desde cero* o *Mejorar web*. En "Mejorar web" Trazo lee una web que ya existe (una URL https pública o un HTML dentro de `TRAZO_REF_ROOT`, por defecto `./mis-webs`, comprobado con realpath), saca su inventario sección por sección (textos, cifras, enlaces, formularios, imágenes propias) y la rediseña sin perder contenido. Cada texto que cambie sale como "cambio" para aprobarlo o dejarlo como estaba.
- **Versión móvil**: al mejorar una web, o si el encargo la pide, Trazo hace una segunda pasada y dibuja la versión de 390 al lado de la de escritorio, con el mismo contenido.
- Pestaña **IA** del panel derecho: historial por turno. Al pasar el ratón por un paso se resalta su elemento; al hacer clic se encuadra; ▶ repite la secuencia sin tocar el documento.
- Atajos de Figma: V, F, R, O, T, H, Ctrl+Z / Ctrl+Shift+Z, Ctrl+D, Supr, Ctrl+C / Ctrl+V, flechas, Ctrl+[ / ], Mayús+1 (ajustar), Ctrl+S (guardar), Ctrl+O (abrir), Ctrl+Mayús+E (PNG), / o Ctrl+K (barra de IA). Espacio + arrastrar o rueda para moverse; Ctrl + rueda o pellizco para zoom.
- Edición: auto layout (Mayús+A, o "Añadir auto layout" en el panel; arrastrar dentro de uno lo reordena), agrupar (Ctrl+G), envolver en frame (Ctrl+Alt+G), desagrupar (Ctrl+Mayús+G), girar con el tirador redondo (Mayús: de 15 en 15), escala proporcional (K), voltear (Mayús+H / Mayús+V), alinear (Alt+A/D/W/S/H/V), distribuir (Alt+Mayús+H/V), degradados y varios rellenos en el panel, paleta de comandos (Ctrl+P) y buscar capas (Ctrl+F).
- Sistema de diseño: crear componente (Ctrl+Alt+K), insertar instancias (panel del componente o pestaña "Recursos"), cambiar textos y colores en cada instancia (se guardan como overrides), combinar varios componentes como variantes, slots, separar instancia (Ctrl+Alt+B), variables de color, número, texto y sí/no con valor en claro y en oscuro (pestaña "Recursos"), atarlas a propiedades en el panel y poner un frame en modo oscuro. Claude crea componentes cuando algo se repite y usa variables cuando se le piden tokens o modo oscuro.
- Vectores: pluma (P: clic pone un punto, arrastrar saca curva, clic en el primero cierra, Intro o Esc termina), editar los puntos de un trazado (doble clic o Intro; Esc para salir), pegar un SVG (o "Importar SVG…" en Ctrl+P) como capas editables y biblioteca de iconos de Lucide (Mayús+I, licencia ISC). Claude pone iconos con su nombre de Lucide.
- Diseño ↔ código: exportar un frame a React + Tailwind v4 (.zip con la página, un archivo por componente con sus textos, imágenes e iconos como props, y `tokens.css` con las variables y el modo oscuro); importar (botón "Importar") una web pública por URL como capas editables (Playwright en el servidor, solo https a direcciones públicas), un `tokens.css` como variables o un componente `.tsx`, que Claude recrea en el lienzo como componente.
- Páginas (panel izquierdo: + para añadir, doble clic para renombrar); Claude también crea páginas cuando se le pide una web de varias. Pestaña "Chat": conversación con Claude por sesiones (cada una con su historial, que Claude tiene en cuenta), escribir desde el panel y empezar una sesión nueva; las conversaciones se guardan en el navegador.
- Compartir y presentar: "Compartir" crea un enlace de solo lectura (`/v/<id>`, una copia servida por Trazo) que se abre en un visor sin edición ni IA; "Presentar" (Ctrl+Alt+Intro) enseña los frames de la página como diapositivas a pantalla completa (flechas para pasar, Esc para salir); "Página a PDF" exporta un frame por hoja.
- Imágenes: botón de imagen (URL https) o pegar una imagen o una URL.
- Con `prefers-reduced-motion` arranca en Instantáneo.

## Cómo funciona

- `server/`: Hono en Node. Sirve `dist/` y hace de proxy con streaming hacia la API de IA configurada. Las claves solo viven en `.env` (fuera de git); el navegador nunca las ve. También resuelve fotos por tema (`foto:<palabras>` → Wikimedia Commons y los bancos con clave) y sirve las imágenes externas desde el mismo origen para poder exportar a PNG.
- La IA nunca devuelve el documento: devuelve **operaciones** JSON, una por línea (`create`, `update`, `move`, `delete`, `note`), validadas con zod en el servidor (`shared/ops.ts`) y aplicadas una a una según llegan.
- El documento recibe cada cambio al momento; una capa aparte (`src/overrides.ts`, `src/agent/`) solo anima lo que se ve. Por eso deshacer, repetir e Instantáneo nunca dejan estados a medias. Un turno entero de la IA es un solo paso de deshacer.
- Formato de archivo `.trazo.json`: [docs/FORMATO.md](docs/FORMATO.md). Exporta un frame a PNG (2×) o a HTML/CSS.

## Sin interfaz: CLI y MCP

Para que Claude Code, T3 u otro agente diseñen sobre un `.trazo.json` sin abrir la app. Pedir a Claude y las capturas usan el servidor de Trazo en marcha (`TRAZO_URL`, por defecto `http://127.0.0.1:8810`), así que la clave de la IA sigue solo en él.

- CLI: `node bin/trazo.ts` sin argumentos explica las órdenes: `nuevo`, `leer`, `aplicar <archivo> <ops.jsonl|->`, `pedir <archivo> "<petición>"`, `captura`, `html`, `react` e `instrucciones` (el formato de las operaciones).
- MCP (stdio): `claude mcp add trazo -- node /ruta/a/trazo/bin/trazo-mcp.ts`. Herramientas: `trazo_instrucciones`, `trazo_nuevo`, `trazo_leer`, `trazo_aplicar`, `trazo_pedir`, `trazo_captura` (devuelve el PNG) y `trazo_exportar` (HTML o React + Tailwind).

## Modo incrustado

`http://127.0.0.1:8810/?incrustado=1` dentro de un `<iframe>`.

- Sin abrir/guardar propios ni almacenamiento local: el documento llega con `trazo:cargar` y vuelve entero con `trazo:guardar` (botón Guardar o Ctrl+S). La IA funciona igual.
- Solo acepta mensajes de los orígenes de `TRAZO_EMBED_ORIGINS` (por defecto, ninguno), que son también los únicos que la cabecera `frame-ancestors` deja incrustar.
- Conserva los campos que no conoce, en el documento y en cada nodo.

## Desarrollo

```sh
cp .env.example .env   # URL y clave de tu API compatible con OpenAI
pnpm install
pnpm build             # tsc + vite build → dist/
pnpm start             # sirve dist/ y la API en :8810
pnpm test              # vitest
pnpm dev               # vite en :8811 con proxy /api → :8810
```

Necesita Node 22.18 o más y `ffmpeg` (hojas de contacto, referencias y tratamiento de fotos).

Fotos: `foto:<palabras>` se busca a la vez en Wikimedia Commons y en los bancos que tengan clave (`PEXELS_API_KEY`, `UNSPLASH_ACCESS_KEY`, `PIXABAY_API_KEY`; sin clave se saltan). Cada banco tiene un tope de 3 s, todo pasa por el mismo filtro de sector y la elección de Claude, y cada foto guarda su crédito. Las de Pixabay se descargan y van incrustadas, porque su API no permite enlazarlas de forma permanente.

Variables de entorno: ver [`.env.example`](.env.example).

## Fuera de la v1

Variantes en oscuro, colaboración, deshacer un paso suelto de la IA, el esqueleto previo de contornos, agrupar operaciones en un solo vuelo, "Seguir a Claude" y comparar antes/después.

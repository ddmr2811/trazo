# DESIGN.md en Trazo · #265

**35 de 134 pasan el lint y 99 fallan.** Ninguno queda sin avisos. Solo **20** declaran `alpha`, producen un resumen de tokens y pasan. El CLI acepta Markdown sin YAML con un aviso. Tampoco exige que la versión declarada sea `alpha`.

| Formato declarado | Archivos | Salida 0 | Con tokens leídos y salida 0 | Errores | Avisos |
|---|---:|---:|---:|---:|---:|
| `alpha` | 74 | 23 | 20 | 434 | 1645 |
| `DESIGN.md Pro` | 50 | 2 | 2 | 624 | 663 |
| Sin YAML | 10 | 10 | 0 | 0 | 10 |
| Total | 134 | 35 | 22 | 1058 | 2318 |

**Brújula, por separado.** `brujula-trazo/BRUJULA.md` devuelve 0 con un aviso sin regla por falta de YAML. Es un índice de ideas, preferencias y marcas para `parseBrujula`. Si se quiere formalizar un sistema de diseño, propongo conservar ese índice y crear un `DESIGN.md` por identidad con `version: alpha`, `name`, colores, tipografía y componentes. No se aplicó. Los 135 originales conservan su SHA-256.

## Hallazgos de las 134 referencias

| Regla del CLI | Errores | Avisos | Causa |
|---|---:|---:|---|
| Sin campo `rule` | 1056 | 30 | Todos los errores son `letterSpacing: 0` sin unidad |
| `broken-ref` | 2 | 974 | Dos usos de `{rounded.none}` sin resolver en Monday. Los avisos son propiedades de componente desconocidas |
| `orphaned-tokens` | 0 | 997 | Tokens sin uso en componentes |
| `contrast-ratio` | 0 | 317 | Contraste por debajo del umbral |
| `section-order` | 0 | 0 | Sin hallazgos |

Los 30 avisos sin regla son 16 de `textTransform`, uno de `textDecoration`, 10 por ausencia de YAML y 3 por YAML ilegible en ElevenLabs, Raycast y Supabase. Estos tres salen con código 0 sin validar los tokens. Se contabilizaron aparte 121 mensajes informativos `token-summary`.

## Tres correcciones verificadas en copias

| Archivo | Antes → después | Errores / avisos |
|---|---|---|
| `arc/DESIGN.md:119` | `letterSpacing: 0` → `letterSpacing: 0px` | 1 / 4 → 0 / 4 |
| `monday/DESIGN.md:128` | En `rounded`, `none: 0` → `none: 0px` | 2 / 61 → 0 / 61 |
| `figma/DESIGN.md:62,166` | `letterSpacing: 0` → `0px` y texto del botón circular sobre blanco de `{colors.inverse-ink}` → `{colors.ink}` | 1 / 10 → 0 / 9 |

## Reproducción

12 dic 2026 · Node 22.23.5 · npm 10.9.9 · [Google design.md](https://github.com/google-labs-code/design.md) `@google/design.md@0.5.0` fijado en el manifiesto y el lockfile. Especificación `alpha` y licencia Apache-2.0 verificadas en `dist/spec.md` y `LICENSE` del paquete. Antes de instalar se revisaron los scripts con `npm view @google/design.md@0.5.0 scripts`. No incluye `preinstall`, `install` ni `postinstall`.

Desde la raíz del repo, con Bash, jq y `REF` apuntando a la carpeta compartida `referencias`. En dev-cx53 ejecutar el lote dentro de `pesado bash`.

```bash
pnpm install --frozen-lockfile --ignore-scripts
export TRAZO_BRUJULA="$REF/brujula-trazo/BRUJULA.md"
export TRAZO_DESIGN_MD_DIR="$REF/awesome-design-md-2026-12-10/repo/design-md"
export npm_config_ignore_scripts=true
out=$(mktemp -d)
npx --offline @google/design.md@0.5.0 lint "$TRAZO_BRUJULA" --format json
for f in "$TRAZO_DESIGN_MD_DIR"/*/DESIGN.md; do
  id=$(basename "$(dirname "$f")")
  npx --offline @google/design.md@0.5.0 lint "$f" --format json > "$out/$id.json"
  echo "$? $id"
done
jq -s '{archivos:length, pasan:map(select(.summary.errors==0))|length,
  errores:map(.summary.errors)|add, avisos:map(.summary.warnings)|add,
  reglas:([.[].findings[]|select(.severity!="info")]|group_by(.rule,.severity)|
    map([.[0].rule // "sin regla",.[0].severity,length]))}' "$out"/*.json
```

## Prueba de la alerta

El [lector](../server/brujula.ts) valida al leer cada referencia. Registra el primer error y el total una vez por archivo hasta que cambia su contenido o se reinicia el lector. Mantiene la lectura y silencia los avisos del lint. Dos lecturas reales de los 134 archivos dieron 99 alertas en la primera y cero nuevas en la segunda, con las mismas marcas que fallaron en el CLI.

```bash
mkdir -p tmp/roto
bueno=tests/fixtures/design-md/marca-a/DESIGN.md
sed '0,/{colors.primary}/s/{colors.primary}/{colors.ausente}/' "$bueno" > tmp/roto/DESIGN.md
for f in tmp/roto/DESIGN.md "$bueno"; do
  npx --offline @google/design.md@0.5.0 lint "$f" --format json |
    jq -c '.summary, (.findings[] | select(.severity=="error"))'
  echo "salida=${PIPESTATUS[0]}"
done
```

Salida real del CLI filtrada con jq, primero el archivo roto y luego el válido con avisos.

```text
{"errors":1,"warnings":3,"infos":1}
{"severity":"error","path":"components.button-primary","message":"Reference {colors.ausente} does not resolve to any defined token.","rule":"broken-ref"}
salida=1
{"errors":0,"warnings":3,"infos":1}
salida=0
```

La [prueba automática](../tests/brujula.test.ts) falló antes del cambio (`expected "warn" to be called 1 times, but got 0 times`). Después, `pesado pnpm exec vitest run tests/brujula.test.ts` dio `9 passed (9)`, `pesado pnpm exec vitest run` dio `63 passed | 4 skipped (67)` y `pesado pnpm exec tsc -p .` terminó con código 0. Sin comprobar los cuatro casos omitidos ni el servicio desplegado.

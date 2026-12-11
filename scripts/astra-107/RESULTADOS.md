# #107 · Prompts de Trazo: variantes en condiciones iguales

Mismo modelo (gpt-6.3-astra por el proxy de texto), mismo esfuerzo (high), mismas entradas sintéticas (scripts/astra-107/comparar.ts), una variable por variante (un commit cada una). Sin imágenes generadas. Al aplicar, Trazo busca las fotos en los bancos gratuitos (igual en todas).

| Caso | Variante | Pasadas | Prompt de sistema (caracteres) | Salida (caracteres) | Operaciones | No válidas o rechazadas | Fallos de reglas (media) | Fallos de legibilidad (media) | Marca del encargo |
|---|---|---|---|---|---|---|---|---|---|
| kit-violeta | A · base (#90) | 5 | 21182,0 | 13721,2 | 56,2 | 1 de 281 | 0,0 | 7,2 | 0 de 5 · serif en 0 |
| kit-violeta | B · sin reglas duplicadas | 5 | 20820,0 | 13019,6 | 52,0 | 1 de 260 | 0,0 | 5,0 | 0 de 5 · serif en 0 |
| kit-violeta | C · B + la marca manda sobre lo de Sepal | 5 | 21134,0 | 13241,4 | 47,8 | 12 de 246 | 0,6 | 3,8 | 5 de 5 · serif en 3 |
| sin-kit | A · base (#90) | 5 | 18347,0 | 12150,4 | 49,2 | 3 de 249 | 0,0 | 5,0 | violeta en 0 de 5 |
| sin-kit | B · sin reglas duplicadas | 5 | 17985,0 | 11086,6 | 43,2 | 13 de 222 | 1,0 | 2,2 | violeta en 0 de 5 |
| sin-kit | C · B + la marca manda sobre lo de Sepal | 5 | 18299,0 | 12602,2 | 52,0 | 8 de 266 | 0,2 | 5,4 | violeta en 0 de 5 |

Fallos por regla en todas las pasadas:
- A · base (#90): contraste 44, cortado 15, tapado 2
- B · sin reglas duplicadas: contraste 31, icono-en-cuadro 5, cortado 5
- C · B + la marca manda sobre lo de Sepal: contraste 35, cortado 7, icono-en-cuadro 4, tapado 4

«Fallos de reglas»: los de server/tells.ts que no son de legibilidad (eyebrows, numeraciones, icono en cuadrito, pastillas…). «Legibilidad»: contraste, letra pequeña, solapes, tapados y cortes. «Marca del encargo»: pasadas que usan los colores de la marca dada y pasadas con titulares en serif (Fraunces, la pedida, no está entre las letras de Trazo: la más cercana es Newsreader).

## Qué se queda y qué no
- Se quedan B y C. C cumple el objetivo: con una marca violeta propia, Astra la usa en 5 de 5 pasadas (A y B: 0 de 5) y la legibilidad del caso mejora (fallos de 7,2 a 3,8 de media); sin marca, nada cambia (violeta en 0 de 5; legibilidad 5,0 frente a 5,4, dentro del ruido entre pasadas, que va de 3 a 10). B quita 362 caracteres del prompt y la legibilidad mejora en los dos casos frente a A (7,2 → 5,0 y 5,0 → 2,2).
- Lo que empeora y no se esconde: con B aparece el «icono en cuadrito» (5 en 10 pasadas; A, 0) y en C sigue (4 en 10). En C suben las líneas no válidas del caso con marca (12 de 246): Astra pide «Fraunces», que no está entre las letras de Trazo (la lista es un contrato y no se toca), y el resto son el fallo de abajo.
- D (con marca propia, la letra que no está en Trazo se cambia por la más parecida) y E (el icono en cuadrito en su propia línea), pensadas para esos dos empeoramientos, NO se han podido medir: el proxy devolvió 429 «model_cooldown / usage_limit_reached» para gpt-6.3-astra (reinicio en unas 4 h 13 min). Sin medida no se quedan: revertidas (los commits siguen en la historia).
- Fallo que ya estaba (también en A), sin arreglar aquí: una instancia con "overrides" sobre "$self" rompe apply («undefined is not iterable»); cuenta como operación rechazada en todas las variantes.

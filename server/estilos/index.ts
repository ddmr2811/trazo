// Estilos de organización: reglas de composición que se añaden al prompt solo cuando el estilo está activo,
// y los componentes (shared/components) que ese estilo deja usar a la IA.
// Para añadir uno: un módulo en esta carpeta y una línea en ESTILOS.
import { cartaRestaurante } from './carta-restaurante.ts'
import { glass } from './glass.ts'
import { apple } from './apple.ts'

export interface Estilo {
  id: string
  nombre: string
  /** ¿La petición pide esto? (para activarlo sin el selector). */
  detecta(prompt: string): boolean
  /** Bloque que se añade al prompt de sistema. */
  reglas: string
  /** Componentes que la IA puede usar con este estilo. */
  componentes: string[]
}

// Apple va antes que Glass: «estilo Apple» con degradados es este; el cristal de iPhone sigue siendo Glass.
export const ESTILOS: Estilo[] = [cartaRestaurante, apple, glass]

/** Valor de `doc.style` para no aplicar ningún estilo ni detectarlo. */
export const NINGUNO = 'ninguno'

/** El estilo elegido en el documento; si no hay, el que detecte la petición. */
export function elegirEstilo(elegido: string | undefined, prompt: string): Estilo | null {
  if (elegido === NINGUNO) return null
  if (elegido) return ESTILOS.find((e) => e.id === elegido) ?? null
  return ESTILOS.find((e) => e.detecta(prompt)) ?? null
}

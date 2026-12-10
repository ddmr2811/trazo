import { expect, test } from 'vitest'
import { sinTilde } from '../shared/nombre.ts'

test('El nombre de Dani va siempre sin tilde, y los demás Martín se quedan como están', () => {
  expect(sinTilde('Responsable del formulario: Daniel Martín · Finalidad')).toBe('Responsable del formulario: Daniel Martin · Finalidad')
  expect(sinTilde('Copyright © 2026 Dani Martín.')).toBe('Copyright © 2026 Dani Martin.')
  expect(sinTilde('Soy Daniel (Dani) Martín, técnico')).toBe('Soy Daniel (Dani) Martin, técnico')
  expect(sinTilde('DANI MARTÍN')).toBe('DANI MARTIN')
  expect(sinTilde('Calle San Martín, 4 · Martín Pérez · Daniela Martín')).toBe('Calle San Martín, 4 · Martín Pérez · Daniela Martín')
  expect(sinTilde('¿Hablamos? ¡Claro! "Dani Martin"')).toBe('¿Hablamos? ¡Claro! "Dani Martin"')
})

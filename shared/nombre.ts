// Regla fija de Dani: «Dani Martin» y «Daniel Martin» siempre sin tilde (también «Daniel (Dani) Martin»). Solo su
// nombre: «San Martín», «Martín Pérez» o cualquier otro Martín se quedan como están.
const NOMBRE = /\b(Dani|Daniel|DANI|DANIEL)((?:\s+\((?:Dani|DANI)\))?\s+)(Martín|MARTÍN)\b/g

export function sinTilde(t: string): string {
  return t.replace(NOMBRE, (_, nombre: string, medio: string, apellido: string) => `${nombre}${medio}${apellido === 'MARTÍN' ? 'MARTIN' : 'Martin'}`)
}

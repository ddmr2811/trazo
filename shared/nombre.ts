// Regla fija de Dani: «Dani Martin» y «Daniel Martin» siempre sin tilde (también «Daniel (Dani) Martin»). Solo su
// nombre: «San Martín», «Martín Pérez» o cualquier otro Martín se quedan como están.
const NOMBRE = /\b(Dani|Daniel)((?:\s+\(Dani\))?\s+)(Mart)([íÍ])(n)\b/gi

export const sinTilde = (t: string) =>
  t.replace(NOMBRE, (_, nombre: string, medio: string, a: string, i: string, z: string) => `${nombre}${medio}${a}${i === 'Í' ? 'I' : 'i'}${z}`)

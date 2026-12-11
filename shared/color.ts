// Mezcla en oklab, como color-mix(in oklab, a p%, b) de CSS: el lienzo enseña lo mismo que la web exportada (EST-008).
const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
function oklab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function hexOf([L, A, B]: [number, number, number]): string {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(v))) * 255).toString(16).padStart(2, '0')).join('')}`
}
/** color-mix(in oklab, a p, b) con dos colores opacos (#rrggbb). */
export function mixOklab(a: string, p: number, b: string): string {
  if (!/^#[0-9a-f]{6}/i.test(a) || !/^#[0-9a-f]{6}/i.test(b)) return a
  const x = oklab(a.slice(0, 7)), y = oklab(b.slice(0, 7))
  return hexOf([0, 1, 2].map((i) => x[i] * p + y[i] * (1 - p)) as [number, number, number])
}
/** Un color con transparencia: color-mix(in oklab, c p, transparent) es el mismo color con alfa p. */
export const withAlpha = (c: string, p: number) => `${c.slice(0, 7)}${Math.round(p * 255).toString(16).padStart(2, '0')}`

const rgb01 = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
const alpha01 = (c: string) => (c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1)
export const luminance = (c: string | number[]) => {
  const [r, g, b] = (typeof c === 'string' ? rgb01(c) : c).map(toLin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** Contraste WCAG del texto (con su transparencia) sobre un fondo opaco. */
export function contrast(fg: string, bg: string, opacity = 1) {
  const a = alpha01(fg) * opacity
  const b = rgb01(bg)
  const f = rgb01(fg).map((v, i) => v * a + b[i] * (1 - a))
  const [l1, l2] = [luminance(f), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

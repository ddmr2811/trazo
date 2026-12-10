// Motor de animación: un solo bucle requestAnimationFrame para tweens y muelles.
import { bump } from '../overrides.ts'

interface Anim {
  step(dt: number): boolean
  resolve(): void
}
const anims = new Set<Anim>()
let running = false
let last = 0
/** Multiplicador global de velocidad (1×, 2× y aceleración por cola). */
export const clock = { rate: 1 }

function loop(now: number) {
  const dt = Math.min(48, now - last) * clock.rate
  last = now
  for (const a of [...anims]) {
    if (a.step(dt)) {
      anims.delete(a)
      a.resolve()
    }
  }
  bump()
  if (anims.size) requestAnimationFrame(loop)
  else running = false
}

function add(a: Omit<Anim, 'resolve'>): Promise<void> {
  return new Promise((resolve) => {
    anims.add({ ...a, resolve })
    if (!running) {
      running = true
      last = performance.now()
      requestAnimationFrame(loop)
    }
  })
}

export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
/** Aproximación de cubic-bezier(0.2, 0.7, 0.2, 1): salida rápida, llegada suave. */
export const flyEase = (t: number) => 1 - Math.pow(1 - t, 3.4)
export const linear = (t: number) => t

let finishing = false
/** Tween de duración fija (en ms a 1×). */
export function tween(ms: number, onUpdate: (p: number) => void, ease = easeOut): Promise<void> {
  if (finishing || ms <= 0) {
    onUpdate(1)
    return Promise.resolve()
  }
  let t = 0
  onUpdate(0)
  return add({
    step(dt) {
      t = Math.min(1, t + dt / ms)
      onUpdate(ease(t))
      return t >= 1 || finishing
    },
  })
}

export const wait = (ms: number) => tween(ms, () => {}, linear)

/** Muelle sobre varios valores a la vez. Rigidez 380 y amortiguación 30: rebote del 2–3 %. */
export function spring(from: number[], to: number[], onUpdate: (v: number[]) => void, stiffness = 380, damping = 30): Promise<void> {
  const x = [...from]
  const v = from.map(() => 0)
  const eps = to.map((t, i) => Math.max(0.01, Math.abs(t - from[i]) * 0.002))
  if (finishing || from.every((f, i) => f === to[i])) {
    onUpdate(to)
    return Promise.resolve()
  }
  onUpdate(x)
  return add({
    step(dt) {
      let rest = true
      for (let left = dt; left > 0; left -= 4) {
        const h = Math.min(4, left) / 1000
        for (let i = 0; i < x.length; i++) {
          v[i] += (-stiffness * (x[i] - to[i]) - damping * v[i]) * h
          x[i] += v[i] * h
        }
      }
      for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - to[i]) > eps[i] || Math.abs(v[i]) > eps[i] * 10) rest = false
      if (rest || finishing) {
        onUpdate(to)
        return true
      }
      onUpdate(x)
      return false
    },
  })
}

/** Termina en seco todas las animaciones en curso (Detener, Instantáneo). */
export function finishAll() {
  finishing = true
  for (const a of [...anims]) {
    a.step(0)
    anims.delete(a)
    a.resolve()
  }
  finishing = false
  bump()
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Colores: interpolación en RGB.
export function parseColor(c: string): [number, number, number, number] {
  if (!c || c === 'transparent') return [0, 0, 0, 0]
  const m = c.match(/^rgba?\(([^)]+)\)$/)
  if (m) {
    const p = m[1].split(',').map((s) => parseFloat(s))
    return [p[0], p[1], p[2], p[3] ?? 1]
  }
  let h = c.replace('#', '')
  if (h.length <= 4) h = h.split('').map((x) => x + x).join('')
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) / 255 : 1]
}
export function mixColor(a: string, b: string, t: number): string {
  let A = parseColor(a)
  let B = parseColor(b)
  if (A[3] === 0) A = [B[0], B[1], B[2], 0]
  if (B[3] === 0) B = [A[0], A[1], A[2], 0]
  const v = A.map((x, i) => x + (B[i] - x) * t)
  return `rgba(${Math.round(v[0])},${Math.round(v[1])},${Math.round(v[2])},${v[3].toFixed(3)})`
}

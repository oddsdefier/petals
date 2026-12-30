import type { State } from './game.ts'

export function traits(seed: number, count: number) {
  // Separate stream so changes here never affect the existing flower or draw.
  let n = seed
  function draw(limit: number) {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0
    return Math.floor((n / 2 ** 32) * limit)
  }
  const indices = Array.from({ length: count }, (_, i) => i)
  const pick = () => indices.splice(draw(indices.length), 1)[0]
  const spin = pick(),
    stubborn = [pick()]
  if (draw(2)) stubborn.push(pick())
  return { spin, stubborn, breeze: pick() }
}
export function distance(state: State, i: number, stubborn: number[]) {
  return state.count - state.gone.length === 1 ? 90 : stubborn.includes(i) ? 84 : 60
}

// Fractional screen coordinates keep the resting places stable on rotation.
// Walk all 16 possible positions in a coprime order. The two rows alternate,
// so neighbouring petals still have space when the flower starts with 16.
export function landing(seed: number, rank: number, aspect: number) {
  const slot = ((seed >>> 4) + rank * 7) % 16
  const sign = slot < 8 ? -1 : 1
  const wide = Math.min(1, Math.max(0, (aspect - 0.68) / 0.55))
  const edge = 0.431 + 0.005 * Math.sin(seed + rank * 5)
  const gap =
    (sign < 0 ? 0.107 : 0.063) * (1 - wide) + (wide * (sign < 0 ? 0.22 : 0.379)) / Math.max(1.36, aspect)
  const x = 0.5 + sign * (gap + ((edge - gap) * ((slot % 8) + 0.136 * Math.sin(seed + 4.5 * rank))) / 7)
  const y = 0.919 + 0.021 * (slot % 2 ? 1 : -1) + 0.013 * Math.sin(seed + rank * 1.74)
  return { x, y }
}
export function ringAngle(seed: number, rank: number, count: number) {
  return 2 * Math.PI * (rank / count + (seed % 97) / 97)
}

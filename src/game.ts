import type { Prize } from './url.ts'
export type Phrase = 'loves me' | 'loves me not'
export type State = {
  seed: number
  count: number
  prize: number
  gone: number[]
  history: Phrase[]
  finished: boolean
  breezeDone?: boolean
  mode: 'sweep'
  // Saves without a rule complete their original last-petal draw.
  rule?: 'bud' | 'pair'
  bud: number[]
  catchFrom?: number
  earlyWin?: true
}
export function pick(prizes: Prize[], random = Math.random) {
  const max = Math.max(...prizes.map((p) => p.w ?? 1))
  const weights = prizes.map((p) => (p.w ?? 1) / max)
  let ticket = random() * weights.reduce((a, b) => a + b, 0)
  for (const [i, w] of weights.entries()) if ((ticket -= w) < 0) return i
  return prizes.length - 1
}

const identity = (p: Prize) => p.t.trim().normalize().replace(/\s+/gu, ' ').toLowerCase()
export function ruleFor(prizes: Prize[]) {
  return new Set(prizes.map(identity)).size > 1 ? 'pair' : 'bud'
}
export function start(prizes: Prize[], random = Math.random): State {
  return {
    mode: 'sweep',
    rule: ruleFor(prizes),
    seed: Math.floor(random() * 2 ** 32),
    count: 9 + Math.floor(random() * 8),
    prize: pick(prizes, random),
    bud: [],
    gone: [],
    history: [],
    finished: false,
  }
}

// Stop the stroke at a decision, even if the storage lock is several events behind.
export function picksLeft(s: State) {
  if (s.finished) return 0
  if (s.rule === 'bud') return 3 - s.bud.length
  return s.count - s.gone.length - (s.rule === 'pair' ? 2 : 0)
}

export function finalists(s: State): [number, number] | undefined {
  if (s.rule !== 'pair' || s.finished || picksLeft(s)) return
  const ids = []
  for (let i = 0; i < s.count; i++) if (!s.gone.includes(i)) ids.push(i)
  // Send the petal nearer the left side there, avoiding a crossover.
  const outer = Math.round(0.6 * s.count)
  const left = (i: number) =>
    Math.sin(
      0.49 +
        (i < outer
          ? (2 * Math.PI * i) / outer
          : Math.PI / outer + (2 * Math.PI * (i - outer)) / (s.count - outer)),
    )
  return left(ids[0]) >= left(ids[1]) ? [ids[0], ids[1]] : [ids[1], ids[0]]
}

// Keep the initial weighted draw on the left. The three petals that opened
// the bud contribute to a second weighted draw, without a new roll on reload.
export function offers(s: State, prizes: Prize[]) {
  const petals = finalists(s)
  if (!petals) return
  const first = identity(prizes[s.prize])
  const other = prizes.map((_, i) => i).filter((i) => identity(prizes[i]) !== first)
  if (!other.length) return
  let n = s.seed
  for (const i of s.bud) n = Math.imul(n ^ (i + 1), 0x9e3779b1)
  n ^= n >>> 16
  const second =
    other[
      pick(
        other.map((i) => prizes[i]),
        () => (n >>> 0) / 2 ** 32,
      )
    ]
  return [
    { petal: petals[0], prize: s.prize },
    { petal: petals[1], prize: second },
  ]
}

function record(s: State, i: number, random: () => number) {
  let phrase: Phrase = random() < 0.5 ? 'loves me' : 'loves me not'
  if (s.history.length >= 3 && s.history.slice(-3).every((p) => p === phrase))
    phrase = phrase === 'loves me' ? 'loves me not' : 'loves me'
  return { ...s, gone: [...s.gone, i], history: [...s.history, phrase] }
}

export function choose(s: State, prizes: Prize[], i: number): State {
  const selected = offers(s, prizes)?.find((option) => option.petal === i)
  if (!selected) return s
  return { ...record(s, i, Math.random), prize: selected.prize, finished: true }
}

export function budStage(picked: number, total: number) {
  return Math.floor((4 * picked) / total)
}

export function pluck(s: State, i: number, random = Math.random, breeze = false): State {
  if (picksLeft(s) <= 0 || !Number.isInteger(i) || i < 0 || i >= s.count || s.gone.includes(i)) return s
  if (breeze && (s.gone.length || s.breezeDone)) return s
  const next = record(s, i, random)
  if (breeze) next.breezeDone = false
  if (s.rule === 'bud') {
    if (!breeze) next.bud = [...s.bud, i]
    next.finished = next.bud.length === 3
  } else {
    next.finished = next.gone.length === s.count
    const milestone = budStage(next.gone.length, s.count)
    if (!next.finished && milestone > s.bud.length) next.bud = [...s.bud, i]
  }
  return next
}

export function arrangement(s: State) {
  const bud = s.bud
  const loose = s.gone.filter((i) => !bud.includes(i))
  // Let the other petals lift into the ring, keeping the selected one
  // in the final flight slot. Only player/breeze plucks belong in history.
  if (s.finished) {
    for (let i = 0; i < s.count; i++) {
      if (!s.gone.includes(i)) {
        if (s.rule === 'pair') loose.splice(loose.length - 1, 0, i)
        else loose.push(i)
      }
    }
  }
  return { bud, loose }
}

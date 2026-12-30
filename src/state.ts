import { budStage, ruleFor, start, type State } from './game.ts'
import type { Link } from './url.ts'
export function restore(raw: string | null, length: number, rule?: State['rule']): State | null {
  if (!raw) return null
  try {
    const s = JSON.parse(raw)
    const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
    if (
      !inRange(s.seed, 0, 2 ** 32 - 1) ||
      !inRange(s.count, 9, 16) ||
      !inRange(s.prize, 0, length - 1) ||
      !Array.isArray(s.gone) ||
      !Array.isArray(s.history) ||
      s.gone.length !== s.history.length ||
      (s.rule !== undefined &&
        (s.mode !== 'sweep' ||
          !['bud', 'pair'].includes(s.rule) ||
          s.earlyWin !== undefined ||
          s.catchFrom !== undefined ||
          (rule !== undefined && rule !== s.rule))) ||
      (s.mode !== undefined && s.mode !== 'catch' && s.mode !== 'sweep') ||
      (s.catchFrom !== undefined && (!s.mode || !inRange(s.catchFrom, 0, s.gone.length))) ||
      new Set(s.gone).size !== s.gone.length ||
      s.gone.some((i: number) => !inRange(i, 0, s.count - 1))
    )
      return null
    const from = s.catchFrom ?? 0
    // The old random streak and the player's first catches are independent.
    for (const history of [s.history.slice(0, from), s.history.slice(from)]) {
      for (const [i, p] of history.entries()) {
        if (p !== 'loves me' && p !== 'loves me not') return null
        if (i >= 3 && history.slice(i - 3, i).every((x: string) => x === p)) return null
      }
    }
    if (s.mode !== 'sweep') {
      // A catch save has already placed some petals on the side stem.
      // Earlier versions used random phrases, which earned no petals.
      s.bud =
        s.mode === 'catch'
          ? s.gone.filter((_: number, i: number) => i >= from && s.history[i] === 'loves me')
          : []
      if (s.bud.length === 3) s.earlyWin = true
      s.mode = 'sweep'
    }
    if (!Array.isArray(s.bud) || s.bud.length > 3) return null
    let previous = -1
    for (const petal of s.bud) {
      const index = s.gone.indexOf(petal)
      if (index <= previous) return null
      previous = index
    }
    if (
      s.earlyWin !== undefined &&
      (s.earlyWin !== true ||
        s.bud.length !== 3 ||
        previous !== s.gone.length - 1 ||
        s.bud.some((i: number) => s.history[s.gone.indexOf(i)] !== 'loves me'))
    )
      return null
    if (s.rule === 'bud') {
      const picks = s.gone.slice(s.breezeDone === false ? 1 : 0)
      if (s.breezeDone === false && !s.gone.length) return null
      if (
        picks.length !== s.bud.length ||
        picks.some((id: number, i: number) => id !== s.bud[i]) ||
        s.finished !== (picks.length === 3)
      )
        return null
    } else if (s.rule === 'pair') {
      if (length < 2 || s.gone.length >= s.count || s.finished !== (s.gone.length === s.count - 1))
        return null
      // The order of these three milestone petals determines the second offer.
      const earned = s.gone.filter((_: number, i: number) => budStage(i + 1, s.count) > budStage(i, s.count))
      if (earned.length !== s.bud.length || earned.some((id: number, i: number) => id !== s.bud[i]))
        return null
    } else if (s.finished !== (s.count === s.gone.length || s.earlyWin === true)) return null
    if (typeof s.breezeDone !== 'boolean') delete s.breezeDone
    return s
  } catch {
    return null
  }
}
const memory = new Map<string, string>()
export function storage(data: Link) {
  const key = 'petals:' + data.id
  const rule = ruleFor(data.prizes)
  function read(persistUpgrade = false) {
    let raw = memory.get(key)
    try {
      raw ??= localStorage.getItem(key) ?? undefined
    } catch {}
    const state = restore(raw ?? null, data.prizes.length, rule)
    if (persistUpgrade && state && raw !== JSON.stringify(state)) save(state)
    return state
  }
  function save(s: State) {
    const raw = JSON.stringify(s)
    try {
      localStorage.setItem(key, raw)
      memory.delete(key)
    } catch {
      memory.set(key, raw)
    }
  }
  function load() {
    const prior = read(true)
    const state = prior ?? start(data.prizes)
    if (!prior) save(state)
    return { state, fresh: !prior }
  }
  // Serialize initial selection and rapid picks across same-origin tabs.
  function exclusive(fn: () => void) {
    if (navigator.locks)
      return navigator.locks.request(key, fn).catch((e) => {
        if (e.name === 'SecurityError') fn()
        else throw e
      })
    fn()
  }
  return { key, read, save, load, exclusive }
}

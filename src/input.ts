import { arc } from './sweep.ts'
import { distance, traits } from './motion.ts'
import type { View } from './scene'
import { picksLeft, type State } from './game.ts'

type Pull = {
  i: number
  x: number
  y: number
  distance: number
  limit: number
  arc?: ReturnType<typeof arc>
  sampledAt: number
  radius: number
  speed: number
}

export function hint(s: State, tap = false) {
  if (s.rule === 'bud') return s.bud.length === 2 ? 'tap one more petal' : 'tap three petals'
  if (s.count - s.gone.length === 1) return tap ? 'tap the last petal' : 'pull the last petal'
  return tap ? 'tap any petal' : 'swipe around the flower'
}

export function controls(
  host: HTMLElement,
  view: View,
  current: () => State,
  take: (i: number, sweeping: boolean) => void,
  stretch: (amount: number) => void = () => {},
) {
  const { stubborn } = traits(current().seed, current().count)
  const pulls = new Map<number, Pull>()
  const sweeps = new Map<number, ReturnType<typeof arc>>()
  let tapped: number | undefined
  let tappedAt = -Infinity
  const name = () => hint(current(), view.tapToPluck)
  const pending = new Set<number>()
  let selected: number | undefined
  host.tabIndex = 0
  host.setAttribute('role', 'button')
  host.setAttribute('aria-label', name())
  host.setAttribute(
    'aria-description',
    (current().rule === 'bud'
      ? 'pick three petals to open your gift.'
      : 'swipe around the flower or pull any petal. tap a petal twice to pluck it.' +
        (current().rule === 'pair' ? ' the last two petals offer a choice of gifts.' : '')) +
      ' choose with the arrows, then press enter or space',
  )
  host.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Enter Space')
  const singleTap = !!view.tapToPluck || current().rule === 'bud'
  const canSweep = () => picksLeft(current()) - pending.size > (current().rule ? 0 : 1)
  function free(i: number) {
    return (
      picksLeft(current()) > pending.size &&
      !pending.has(i) &&
      !current().gone.includes(i) &&
      !Array.from(pulls.values()).some((p) => p.i === i)
    )
  }
  function hover(e?: PointerEvent) {
    const i = e && !current().finished ? view.hit(e.clientX, e.clientY) : undefined
    if (selected !== undefined) host.setAttribute('aria-label', name())
    selected = undefined
    view.hover(e?.clientX, e?.clientY, i ?? undefined)
    host.style.cursor = i == null ? 'auto' : 'grab'
  }
  function target(e: PointerEvent) {
    const { clientX: x, clientY: y } = e
    const direct = view.hit(x, y)
    // null marks the center. Never expand a touch through the crown.
    if (direct !== undefined || e.pointerType !== 'touch') return direct
    const s = current()
    const reach = s.count - s.gone.length <= 3 ? 14 : Math.min(10, Math.max(7, e.width * 0.35))
    for (const radius of [reach / 2, reach]) {
      const votes = new Map<number, number>()
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4
        const i = view.hit(x + radius * Math.cos(a), y + radius * Math.sin(a))
        if (i != null) votes.set(i, (votes.get(i) ?? 0) + 1)
      }
      if (votes.size) return [...votes].sort((a, b) => b[1] - a[1])[0][0]
    }
  }
  function commit(i: number, sweeping = false) {
    pending.add(i)
    tapped = undefined
    take(i, sweeping)
  }
  function end(id: number, pluck = false, speed = 0) {
    if (sweeps.delete(id)) {
      if (host.hasPointerCapture(id)) host.releasePointerCapture(id)
      if (!pulls.size && !sweeps.size) hover()
      return
    }
    const pull = pulls.get(id)
    if (!pull) return
    pulls.delete(id)
    view.release(pull.i, pluck, speed)
    if (host.hasPointerCapture(id)) host.releasePointerCapture(id)
    if (pluck) commit(pull.i)
    if (!pulls.size) {
      stretch(0)
      hover()
    }
  }
  function cancel() {
    tapped = undefined
    for (const id of sweeps.keys()) end(id)
    for (const id of pulls.keys()) end(id)
    hover()
  }
  host.onpointerdown = (e) => {
    if (e.button !== 0 || current().finished || (e.ctrlKey && e.pointerType === 'mouse')) return
    const i = target(e)
    if (i !== tapped || e.timeStamp - tappedAt > 2400) tapped = undefined
    if (i === null || (i !== undefined && !free(i))) return
    const bloom = canSweep() ? view.bloom?.() : undefined
    // A second stroke can start on the empty patch left by the first.
    // Neither the center nor a press out in the sky can start a sweep.
    if (i === undefined) {
      if (!bloom) return
      const radius = Math.hypot(e.clientX - bloom.x, e.clientY - bloom.y) / bloom.radius
      if (radius < 0.28 || radius > 1.17) return
    }
    try {
      host.setPointerCapture(e.pointerId)
    } catch {
      return
    }
    const sweep = bloom && arc(bloom, e.clientX, e.clientY)
    if (i === undefined) {
      sweeps.set(e.pointerId, sweep!)
      return
    }
    pulls.set(e.pointerId, {
      i,
      x: e.clientX,
      y: e.clientY,
      distance: 0,
      limit: distance(current(), i, stubborn),
      arc: sweep,
      sampledAt: e.timeStamp,
      radius: 0,
      speed: 0,
    })
    selected = undefined
    view.hover()
    host.style.cursor = 'grabbing'
    view.hold(i, 0, 0)
  }
  function brush(i: number, x: number, y: number) {
    // Include commits still waiting on another tab's storage lock.
    if (!canSweep() || !free(i)) return
    view.hold(i, x, y)
    view.release(i, true, 0.55, true)
    commit(i, true)
  }
  function drag(e: PointerEvent, up: boolean) {
    const sweep = sweeps.get(e.pointerId)
    if (sweep) {
      if (!up) sweep(e.clientX, e.clientY, brush)
      if (up) end(e.pointerId)
      return
    }
    const t = pulls.get(e.pointerId)
    if (!t) {
      if (!up && !pulls.size && !e.buttons && (e.pointerType === 'mouse' || e.pointerType === 'pen')) hover(e)
      return
    }
    const dx = e.clientX - t.x,
      dy = t.y - e.clientY
    const d = Math.hypot(dx, dy)
    // Recent radial speed ignores an initial pause and discounts a
    // reversal before release.
    const elapsed = e.timeStamp - t.sampledAt
    if (elapsed > 0) {
      const rate = (d - t.radius) / elapsed
      t.speed += (rate - t.speed) * (1 - Math.exp(-elapsed / 36))
      t.sampledAt = e.timeStamp
      t.radius = d
    }
    t.distance = Math.max(t.distance, d)
    t.limit = distance(current(), t.i, stubborn)
    if (!up) stretch(Math.min(1, d / t.limit))
    const scale = t.limit / Math.max(t.limit, d)
    const tap = t.distance < (e.pointerType === 'touch' ? 11 : 7)
    view.hold(t.i, up && tap ? 0 : dx * scale, up && tap ? 0 : dy * scale)
    const repeat = tap && tapped === t.i
    if (up && tap && !singleTap && !repeat) {
      tapped = t.i
      tappedAt = e.timeStamp
      view.wiggle?.(t.i)
    }
    if (!tap) tapped = undefined
    // Commit the first petal before the crossed ones, keeping capture until lift.
    const startSweep = t.arc
    if (!up && startSweep && d >= 38 && d < 94 && pulls.size === 1 && canSweep()) {
      if (
        startSweep(e.clientX, e.clientY, brush, () => {
          pulls.delete(e.pointerId)
          sweeps.set(e.pointerId, startSweep)
          view.release(t.i, true, Math.min(1, Math.max(0, t.speed)), true)
          commit(t.i, true)
          stretch(0)
        })
      )
        return
    }
    // A side petal can be less than one full pull from the phone bezel.
    // Accept an outward drag there before the OS takes over the pointer.
    const outward = d >= 30 && view.outward?.(t.i, dx, dy)
    const edge =
      outward &&
      e.pointerType === 'touch' &&
      ((dx > 24 && e.clientX >= host.clientWidth - 12) || (dx < -24 && e.clientX <= 12))
    const flick =
      up && current().count - current().gone.length > 1 && outward && d >= t.limit * 0.55 && t.speed > 0.62
    if (d >= t.limit || edge || up)
      end(
        e.pointerId,
        d >= t.limit || !!edge || !!flick || (tap && (singleTap || repeat)),
        tap ? 0 : Math.max(0, Math.min(1, t.speed)),
      )
  }
  host.onpointermove = (e) => {
    const samples = e.getCoalescedEvents?.()
    if ((pulls.has(e.pointerId) || sweeps.has(e.pointerId)) && samples?.length) {
      for (const sample of samples) {
        drag(sample, false)
        if (!pulls.has(e.pointerId) && !sweeps.has(e.pointerId)) return
      }
    }
    drag(e, false)
  }
  host.onpointerup = (e) => drag(e, true)
  host.onpointerleave = () => {
    if (!pulls.size && selected === undefined) hover()
  }
  host.onlostpointercapture = host.onpointercancel = (e) => end(e.pointerId)
  host.oncontextmenu = (e) => {
    if (pulls.size) e.preventDefault()
  }
  function label(i: number) {
    const ring = i < Math.round(0.6 * current().count) ? 'outer' : 'inner'
    const position = view.positionLabel?.(i)
    host.setAttribute(
      'aria-label',
      ring + ' petal' + (position ? ', ' + position : '') + ', press enter to pull',
    )
  }
  function choose(step: number) {
    const n = current().count
    const from = selected ?? (step === 1 ? -1 : 0)
    for (let j = 1; j <= n; j++) {
      const i = (from + step * j + n) % n
      if (free(i)) {
        selected = i
        label(i)
        view.hover(undefined, undefined, i)
        return
      }
    }
    hover()
  }
  function keyboard() {
    if (current().finished) return
    if (selected === undefined || !free(selected)) choose(-1)
    if (selected !== undefined) {
      const i = selected
      commit(i)
      if (selected === i) choose(-1)
    }
  }
  host.onfocus = () => {
    if (host.matches(':focus-visible') && !pulls.size) choose(-1)
  }
  host.onblur = cancel
  host.onkeydown = (e) => {
    if (current().finished || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
    if (e.key === 'Escape') {
      cancel()
      return
    }
    if (pulls.size || sweeps.size) return
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      choose(e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 1 : -1)
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!e.repeat) keyboard()
    }
  }
  host.onclick = (e) => {
    if (e.detail === 0 && !(e instanceof PointerEvent && e.pointerType)) keyboard()
  }
  function startSelection(e: KeyboardEvent) {
    if (
      e.target !== document.body ||
      current().finished ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.isComposing
    )
      return
    if (e.key.startsWith('Arrow') && !pulls.size) {
      e.preventDefault()
      host.focus({ preventScroll: true })
      if (selected === undefined) choose(-1)
    }
  }
  document.addEventListener('keydown', startSelection)
  window.addEventListener('blur', cancel)
  window.addEventListener('resize', cancel)
  document.addEventListener('visibilitychange', cancel)
  return {
    removed(indices: number[]) {
      for (const i of indices) pending.delete(i)
      if (selected === undefined) host.setAttribute('aria-label', name())
      for (const [id, t] of pulls) if (indices.includes(t.i)) end(id)
      if (selected !== undefined && indices.includes(selected)) choose(-1)
      else if (selected !== undefined) label(selected)
      if (current().finished) {
        cancel()
        host.setAttribute('aria-disabled', 'true')
        host.tabIndex = -1
      }
    },
    destroy() {
      cancel()
      host.onpointerdown = host.onpointermove = host.onpointerup = host.onpointerleave = null
      host.onlostpointercapture = host.onpointercancel = host.oncontextmenu = null
      host.onfocus = host.onblur = host.onkeydown = host.onclick = null
      host.removeAttribute('role')
      host.removeAttribute('aria-label')
      host.removeAttribute('aria-description')
      host.removeAttribute('aria-keyshortcuts')
      host.tabIndex = -1
      document.removeEventListener('keydown', startSelection)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('resize', cancel)
      document.removeEventListener('visibilitychange', cancel)
    },
  }
}

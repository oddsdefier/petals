import type { View } from './scene'
import type { offers } from './game'
import type { Prize } from './url'

// The two names are also native controls. Touching a name and pulling its
// petal both confirm the same saved offer, without a separate confirmation.
export function choice(
  root: HTMLElement,
  host: HTMLElement,
  view: View,
  options: NonNullable<ReturnType<typeof offers>>,
  prizes: Prize[],
  claim: (petal: number) => void,
  stretch?: (value: number) => void,
) {
  const group = document.createElement('section')
  group.className = 'choice'
  const prompt = document.createElement('h1')
  prompt.textContent = 'pick one to keep'
  prompt.tabIndex = -1
  group.append(prompt)
  let held: { id: number; petal: number; x: number; y: number; moved: boolean } | undefined
  let committed = false
  // A second tap from the sweep mustn't choose while the petals trade places.
  const ready = performance.now() + (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380)
  function highlight(i?: number, keyboard = false) {
    if (committed) return
    for (const [index, option] of options.entries())
      labels[index].classList.toggle('active', option.petal === i)
    if (i === undefined || keyboard) view.hover(undefined, undefined, i)
    else view.hover(host.clientWidth / 2, host.clientHeight / 2, i)
  }
  function confirm(i: number) {
    if (committed) return
    highlight(i)
    committed = true
    claim(i)
  }
  const labels = options.map(({ petal, prize }) => {
    const label = document.createElement('button')
    const name = document.createElement('span')
    name.dir = 'auto'
    name.textContent = prizes[prize].t
    label.append(name)
    label.onpointerenter = () => {
      if (!held) highlight(petal)
    }
    label.onfocus = () => highlight(petal, label.matches(':focus-visible'))
    label.onblur = label.onpointerleave = () => highlight()
    label.onclick = () => {
      if (!held) confirm(petal)
    }
    group.append(label)
    return label
  })
  root.append(group)
  function fit() {
    group.style.removeProperty('font-size')
    const fits = () =>
      labels.every((el) => {
        const text = el.firstElementChild!.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        return (
          box.top >= prompt.getBoundingClientRect().bottom + 5 &&
          text.left >= box.left &&
          text.right <= box.right
        )
      })
    if (fits()) return
    let low = 10,
      high = Math.floor(parseFloat(getComputedStyle(group).fontSize))
    while (low < high) {
      const size = Math.ceil((low + high) / 2)
      group.style.fontSize = size + 'px'
      if (fits()) low = size
      else high = size - 1
    }
    group.style.fontSize = low + 'px'
  }
  const observer = new ResizeObserver(fit)
  observer.observe(group)
  fit()
  document.fonts.ready.then(() => {
    if (group.isConnected) fit()
  })
  if (!document.hidden) prompt.focus({ preventScroll: true })

  function key(e: KeyboardEvent) {
    if (committed || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
    if (e.key === 'Escape') {
      cancel()
      prompt.focus({ preventScroll: true })
    }
    if (
      held ||
      (e.target !== prompt &&
        e.target !== document.body &&
        e.target !== host &&
        !labels.includes(e.target as HTMLButtonElement))
    )
      return
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      labels[e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 0 : 1].focus({ preventScroll: true })
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.repeat) e.preventDefault()
  }
  function hit(e: PointerEvent) {
    const i = view.hit(e.clientX, e.clientY)
    return i != null && options.some((o) => o.petal === i) ? i : undefined
  }
  function down(e: PointerEvent) {
    if (committed || held || e.button !== 0 || !e.isPrimary || performance.now() < ready) return
    const petal = hit(e)
    if (petal === undefined) return
    host.setPointerCapture(e.pointerId)
    held = { id: e.pointerId, petal, x: e.clientX, y: e.clientY, moved: false }
    host.style.cursor = 'grabbing'
    highlight(petal)
    view.hold(petal, 0, 0)
  }
  function move(e: PointerEvent) {
    if (committed) return
    if (!held) {
      if (e.buttons || e.pointerType === 'touch') return
      const i = hit(e)
      host.style.cursor = i === undefined ? '' : 'grab'
      highlight(i)
      return
    }
    if (held.id !== e.pointerId) return
    const x = e.clientX - held.x,
      y = held.y - e.clientY
    const d = Math.hypot(x, y)
    if (d > 11) held.moved = true
    const k = Math.min(1, 82 / Math.max(d, 1))
    view.hold(held.petal, x * k, y * k)
    stretch?.(Math.min(1, d / 48))
  }
  function end(keep: boolean) {
    if (!held) return
    const { id, petal } = held
    held = undefined
    if (host.hasPointerCapture(id)) host.releasePointerCapture(id)
    host.style.cursor = ''
    stretch?.(0)
    view.release(petal, keep, 0.6)
    if (keep) confirm(petal)
    else highlight()
  }
  function cancel() {
    end(false)
  }
  function up(e: PointerEvent) {
    if (held?.id !== e.pointerId) return
    const distance = Math.hypot(e.clientX - held.x, e.clientY - held.y)
    end((!held.moved && distance <= 11) || distance >= 48)
  }
  function interrupted(e: PointerEvent) {
    if (held?.id === e.pointerId) cancel()
  }
  host.onpointerdown = down
  host.onpointermove = move
  host.onpointerup = up
  host.onpointercancel = host.onlostpointercapture = interrupted
  document.addEventListener('keydown', key)
  window.addEventListener('resize', cancel)
  window.addEventListener('blur', cancel)
  document.addEventListener('visibilitychange', cancel)
  function lock(petal: number) {
    cancel()
    committed = true
    group.inert = true
    group.classList.add('locked')
    for (const [index, option] of options.entries()) {
      labels[index].classList.toggle('active', option.petal === petal)
    }
  }
  function destroy() {
    cancel()
    host.onpointerdown = host.onpointermove = host.onpointerup = null
    host.onpointercancel = host.onlostpointercapture = null
    host.style.cursor = ''
    view.hover()
    document.removeEventListener('keydown', key)
    window.removeEventListener('resize', cancel)
    window.removeEventListener('blur', cancel)
    document.removeEventListener('visibilitychange', cancel)
    observer.disconnect()
    group.remove()
  }
  return { lock, destroy }
}

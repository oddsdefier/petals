import { ringAngle, landing } from './motion'
import { MathUtils } from 'three'
import { profile } from './petal'
import { arrangement, finalists, type State } from './game'
import { reduced, type View } from './scene'

export function illustration(state: Pick<State, 'count' | 'seed' | 'gone'>) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  function shape(d: string, fill: string) {
    const el = document.createElementNS(ns, 'path')
    el.setAttribute('d', d)
    el.setAttribute('fill', fill)
    svg.append(el)
    return el
  }
  function bead(x: number, y: number, r: number, fill: string) {
    const dot = document.createElementNS(ns, 'circle')
    dot.setAttribute('cx', String(x))
    dot.setAttribute('cy', String(y))
    dot.setAttribute('r', String(r))
    dot.setAttribute('fill', fill)
    dot.setAttribute('pointer-events', 'none')
    svg.append(dot)
  }
  shape(
    'M-4 0C40 182 -34 347 0 1600H14C-19 355 50 190 4 0M12 281Q-13 221 -62 214L-62 228Q-96 206 -146 230Q-119 251 -107 269L-87 264Q-64 302 12 281M8 350Q54 271 91 299L102 286Q128 288 152 319L116 341L98 335Q74 367 8 350',
    '#7fa077',
  )
  shape('M15 291Q147 218 151 185Q177 159 157 147Q133 154 147 185Q143 215 15 285', '#799764')
  bead(155, 157, 10, '#f3dfd3')
  let seed = state.seed
  const random = () => MathUtils.seededRandom(seed++)
  const origin = 0.17 + random() * 0.48
  const petals = Array.from({ length: state.count }, (_, i) => {
    const { angle, inner, skew, length, width } = profile(random, i, state.count, origin)
    const turn = -MathUtils.radToDeg(angle + 0.08)
    const x = skew * 90
    const p = shape(
      `M0 -12 C-67 -48 -120 -191 ${x - 17} -191 Q${x} -185 ${x + 11} -190 C105 -203 107 -69 0 -12`,
      inner ? '#fd97aa' : '#f77c98',
    )
    p.setAttribute('transform', `rotate(${turn}) scale(${width * 1.15} ${(0.18 + length) * 0.51})`)
    p.setAttribute('stroke', '#ce596f')
    p.setAttribute('stroke-width', '2')
    if (state.gone.includes(i)) p.remove()
    return p
  })
  const disk = shape('M-40 0a40 40 0 1 0 80 0a40 40 0 1 0 -80 0', '#d99d45')
  for (let i = 0; i < 68; i++) {
    const angle = i * 2.4,
      r = 28 + 17 * random()
    bead(r * Math.cos(angle), r * Math.sin(angle), 2 + random() * 2, i % 3 ? '#f2c86e' : '#f3e3b5')
  }
  const dome = shape('M-23 0a23 23 0 1 0 46 0a23 23 0 1 0 -46 0', '#a9b77f')
  for (let i = 0; i < 65; i++) {
    const r = Math.sqrt(i) * 2.6
    bead(r * Math.cos(i * 2.4), r * Math.sin(i * 2.4), 1.7, i % 2 ? '#c5cf96' : '#8b9f6c')
  }
  return { svg, petals, disk, dome }
}

export function fallback(
  host: HTMLElement,
  state: State,
  maker: boolean,
  done: () => void,
  fresh = false,
): View {
  const { svg, petals, disk, dome } = illustration(state)
  host.replaceChildren(svg)
  let layout = arrangement(state)
  let pair = finalists(state)
  const gone = new Set([...layout.bud, ...layout.loose])
  const outer = Math.round(0.6 * state.count)
  function relax() {
    if (pair) {
      pair.forEach((id, side) => {
        const p = petals[id]
        p.getAnimations().forEach((a) => a.cancel())
        p.style.rotate = p.style.translate = ''
        p.setAttribute('transform', 'rotate(' + (side ? 74 : -74) + ')')
      })
      return
    }
    for (const ring of [petals.slice(0, outer), petals.slice(outer)]) {
      ring.forEach((p, j) => {
        if (gone.has(petals.indexOf(p))) return
        const missing = (step: number) =>
          Number(gone.has(petals.indexOf(ring[(j + step + ring.length) % ring.length])))
        p.style.rotate = (missing(-1) - missing(1)) * 4 + 'deg'
      })
    }
  }
  function frame() {
    if (!host.clientHeight || !host.clientWidth) return
    const aspect = host.clientWidth / host.clientHeight
    const vertical = maker && matchMedia('(max-aspect-ratio:.999/1)').matches
    const compact = !maker && host.clientHeight < 480
    const final = gone.size === state.count
    const h = Math.max(vertical ? 1020 : compact ? 755 : 680, 558 / aspect) * (final ? 1.34 : 1)
    const center = final
      ? 0.685
      : pair
        ? aspect < 0.75
          ? 0.548
          : 0.628
        : vertical
          ? 0.302
          : compact
            ? 0.446
            : 0.416
    for (const i of gone) {
      const p = petals[i]
      p.style.pointerEvents = 'none'
      p.style.translate = p.style.rotate = ''
      const slot = layout.bud.indexOf(i)
      if (slot >= 0) {
        const angle = [22, -99, 141][slot]
        p.setAttribute('transform', 'translate(154 157) rotate(' + angle + ') scale(.44 .28)')
        svg.insertBefore(p, svg.firstChild)
        continue
      }
      const rank = layout.loose.indexOf(i)
      const a = ringAngle(state.seed, rank, state.count - layout.bud.length)
      const floor = landing(state.seed, rank, aspect)
      const x = final
        ? Math.min(0.406, 0.596 / aspect) * Math.cos(a) * (1 + 0.33 * Math.sin(a) ** 2)
        : floor.x - 0.5
      const y = final ? 0.324 + 0.24 * Math.sin(a) * (1 + 0.43 * Math.cos(a) ** 2) : floor.y
      const size = Math.min(1, aspect) * h * 0.00034
      p.setAttribute(
        'transform',
        'translate(' +
          x * h * aspect +
          ' ' +
          (y - center) * h +
          ') rotate(' +
          (final ? a * 57 + i * 35 : 75 + 32 * Math.sin(i)) +
          ') scale(' +
          size +
          ') translate(0 93)',
      )
      if (!p.isConnected) svg.append(p)
    }
    svg.setAttribute('viewBox', [(-h * aspect) / 2, -h * center, h * aspect, h].join(' '))
  }
  const observer = new ResizeObserver(frame)
  observer.observe(host)
  frame()
  relax()
  svg.classList.add('sway')
  const pulls = new Map<number, { x: number; y: number; speed: number }>()
  if (fresh && !reduced.matches)
    petals.forEach((p, i) =>
      p.animate(
        [
          { scale: '.62', opacity: 0.25 },
          { scale: '1', opacity: 1 },
        ],
        {
          duration: 1350,
          delay: (i * 1150) / (petals.length - 1),
          easing: 'ease-out',
          fill: 'backwards',
        },
      ),
    )
  let active = true
  function visibility() {
    for (const a of host.getAnimations({ subtree: true })) {
      if (document.hidden) a.pause()
      else if (a.playState === 'paused') a.play()
    }
  }
  document.addEventListener('visibilitychange', visibility)
  return {
    tapToPluck: true,
    progress(next) {
      layout = arrangement(next)
      pair = finalists(next)
      if (pair) frame()
    },
    side(i) {
      return Math.sign(petals[i].getBoundingClientRect().x - host.clientWidth * 0.45)
    },
    hit(x, y) {
      const el = document.elementFromPoint(x, y)
      if (el === disk || el === dome) return null
      const index = petals.indexOf(el as SVGPathElement)
      if (index >= 0 && !gone.has(index)) return index
    },
    hover(x, _y, index) {
      petals.forEach((p, i) => {
        p.classList.toggle('over', index === i)
        p.classList.toggle('chosen', index === i && x === undefined)
      })
    },
    hold(i, x, y) {
      const p = petals[i]
      p.classList.add('held')
      const k = (0.82 * svg.viewBox.baseVal.width) / host.clientWidth
      pulls.set(i, { x: x * k, y: -y * k, speed: 0 })
      if (!reduced.matches) p.style.translate = x * k + 'px ' + -y * k + 'px'
    },
    release(i, pluck, speed) {
      const p = petals[i]
      p.classList.remove('held')
      const pull = pulls.get(i)
      if (pull) pull.speed = speed
      if (!pluck) {
        p.style.translate = ''
        pulls.delete(i)
      }
    },
    remove(i, last) {
      const p = petals[i]
      const lifted: Animation[] = []
      if (last) {
        for (const index of layout.loose) {
          if (gone.has(index) || index === i) continue
          gone.add(index)
          petals[index].style.pointerEvents = 'none'
          lifted.push(
            petals[index].animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: reduced.matches ? 130 : 690,
              fill: 'forwards',
            }),
          )
        }
      }
      gone.add(i)
      p.style.pointerEvents = 'none'
      p.classList.remove('over', 'chosen')
      const { x = 0, y = 0, speed = 0 } = pulls.get(i) ?? {}
      const sign = Math.sign(x) || (i % 2 ? -1 : 1)
      const still = reduced.matches
      const duration = still ? 130 : last ? 1440 : 1020
      const caught = layout.bud.includes(i)
      const path: Keyframe[] = still
        ? [{ opacity: 1 }, { opacity: 0 }]
        : caught
          ? [
              { translate: x + 'px ' + y + 'px', scale: '1' },
              { translate: '155px 157px', scale: '.36', opacity: 0 },
            ]
          : last
            ? [
                { scale: '1' },
                { scale: '1.28', offset: 0.36, fill: '#ffb8c6' },
                { translate: '0 -145px', scale: '.36', opacity: 0 },
              ]
            : [
                { translate: x + 'px ' + y + 'px', scale: '1', opacity: 1 },
                {
                  translate: `${x * (1.7 + speed) + sign * 26}px ${y * (1.7 + speed) - 18}px`,
                  scale: '1.05',
                  opacity: 1,
                  offset: 0.24,
                },
                {
                  translate: `${x * 2 + sign * 62}px 96px`,
                  rotate: sign * 18 + 'deg',
                  opacity: 0.86,
                  offset: 0.59,
                },
                { translate: `${x * 2 + sign * 35}px 352px`, rotate: sign * 84 + 'deg', opacity: 0 },
              ]
      const animation = p.animate(path, { duration, fill: 'forwards' })
      if (!still) {
        svg.animate([{ translate: '0 0' }, { translate: -sign * 3 + 'px 1px' }, { translate: '0 0' }], 380)
        disk.animate([{ scale: '1' }, { scale: '1.07' }, { scale: '1' }], 260)
      }
      relax()
      if (document.hidden) visibility()
      animation.onfinish = () => {
        animation.cancel()
        for (const other of lifted) other.cancel()
        if (!active) return
        frame()
        if (last) done()
      }
    },
    destroy() {
      active = false
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      for (const a of host.getAnimations({ subtree: true })) a.cancel()
    },
  }
}

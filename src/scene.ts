import { traits } from './motion'
import { flight } from './flight'
import { sky } from './sky'
import { instances } from './instances'
import * as T from 'three'
import { flower } from './flower'
import { lighting } from './light'
import { arrangement, finalists, type State, type Phrase } from './game'
import type { Bloom } from './sweep'

export const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export type View = {
  hit: (x: number, y: number) => number | undefined | null
  hover: (x?: number, y?: number, index?: number) => void
  hold: (i: number, x: number, y: number) => void
  release: (i: number, pluck: boolean, speed: number, swept?: boolean) => void
  tapToPluck?: boolean
  progress?: (state: State) => void
  bloom?: () => Bloom
  outward?: (i: number, x: number, y: number) => boolean
  positionLabel?: (i: number) => string
  side?: (i: number) => number
  wiggle?: (i: number) => void
  remove: (index: number, last: boolean, phrase?: Phrase) => void
  destroy: () => void
}
const { sin, cos, exp, PI } = Math
const smooth = (x: number) => T.MathUtils.smoothstep(x, 0, 1)
const vec = () => new T.Vector3()

export function sculpture(
  host: HTMLElement,
  state: State,
  fresh: boolean,
  maker: boolean,
  lost: () => void,
  done: () => void,
): View {
  const canvas = document.createElement('canvas')
  if (!canvas.getContext('webgl2', { alpha: true, antialias: true })) throw new Error('WebGL unavailable')
  host.replaceChildren(canvas)
  const { scene, camera, renderer, resize, fill, dispose } = lighting(canvas)
  const { head, plant, parts, crown, center, bend, bud } = flower(state.seed, state.count)
  scene.add(plant)
  // Update once just before copying the petal matrices into the batch.
  scene.matrixWorldAutoUpdate = false
  const clouds = sky(scene, () => {
    dirty = true
  })
  const { spin } = traits(state.seed, state.count)
  let layout = arrangement(state)
  let pair = finalists(state)
  let fan = pair ? 1 : 0
  let fanAt = pair ? -1 : Infinity
  const budPoint = vec()
  let batch = instances(parts)
  scene.add(batch.mesh)
  let tension = 0,
    final = 0
  const directions = [
    'top',
    'top left',
    'left',
    'bottom left',
    'bottom',
    'bottom right',
    'right',
    'top right',
  ]
  const petals = parts.map((p) => ({
    ...p,
    flight: flight(p, state.seed, spin === p.index),
    wiggleAt: -10,
    waveAt: 2.55 + 1.55 * (1 - ((p.angle + 2 * PI) % (2 * PI)) / (2 * PI)),
    gone: state.finished || state.gone.includes(p.index),
    offset: 0,
    color: p.mesh.material.color.clone(),
    lift: 0,
    opening: 0,
    speed: 0,
    rippleAt: -10,
    spring: new T.Vector2(),
    velocity: new T.Vector2(),
    held: false,
    releasing: false,
    swept: false,
  }))
  const pointer = new T.Vector2(),
    target = new T.Vector2(),
    ray = new T.Raycaster()
  const wind = (t: number) => 0.79 * sin(0.88 * t) + 0.28 * sin(1.53 * t + 1.3) + 0.14 * sin(0.43 * t - 1)
  let hovered: number | undefined,
    keyFocus = false
  let quality = 0,
    remaining = state.finished ? 0 : state.count - state.gone.length
  let zoom = 0,
    tempo = 1
  const windPhase = (state.seed % 1000) * 0.00628
  const impulses: { at: number; x: number; y: number; strength: number }[] = []
  const tug = new T.Vector2(),
    load = new T.Vector2()
  let split = false,
    viewportScale = 1,
    height = 6,
    camY = 0,
    camZ = 10,
    dirty = true
  function frame() {
    dirty = true
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    // A floating browser toolbar can expose the page below the fixed layout.
    // Draw there too, without moving the bloom, prize ring or input targets.
    // Limit the extra buffer when a keyboard or a split window shrinks the page.
    const drawHeight = matchMedia('(pointer: coarse)').matches
      ? T.MathUtils.clamp(screen.height, h, h + 192)
      : h
    canvas.style.height = drawHeight === h ? '' : drawHeight + 'px'
    viewportScale = h / drawHeight
    const aspect = w / h
    const vertical = maker && matchMedia('(max-aspect-ratio: 0.999/1)').matches
    split = maker && !vertical
    height = Math.max(
      vertical ? 10.6 : !maker && h < 480 ? 7.65 : 6.98,
      (maker ? 5.88 : 5.65) / (split ? 0.57 * aspect : aspect),
    )
    camY = -height * (vertical ? 0.198 : 0.084)
    if (!maker && (h < 480 || (aspect > 0.69 && aspect < 1.4))) camY = -0.042 * height
    resize(height, camY, w, drawHeight, Math.min(devicePixelRatio, quality >= 3 ? 1.25 : 2))
    // Keep the original camera frame at the top. The wide creator also
    // reserves the right side for inputs.
    camera.setViewOffset(w, h, split ? w * 0.215 : 0, 0, w, drawHeight)
    camZ = camera.position.z
    for (const p of petals) if (p.gone) p.flight.resize(aspect)
  }
  const observer = new ResizeObserver(frame)
  observer.observe(host)
  frame()
  let time = 0,
    clock = windPhase,
    disposed = false
  let slow = 0,
    samples = 0
  let ending = state.finished,
    endAt = -4,
    revealed = state.finished
  let bloom = layout.bud.length / 3
  let demonstrate = !maker && !state.gone.length
  let mood = 0,
    reactionAt = -10,
    reaction = 0,
    holding = false
  const rings = [petals.filter((p) => !p.inner), petals.filter((p) => p.inner)]
  function detach(p: (typeof petals)[number], at?: number, toRing = false) {
    const slot = layout.bud.indexOf(p.index)
    p.mesh.material.color.copy(p.color)
    p.flight.detach(scene, layout.loose.indexOf(p.index), slot, camera.aspect, at, p.spring, p.swept, toRing)
  }
  function remove(index: number, last: boolean, phrase?: Phrase) {
    const p = petals[index]
    if (ending || !p || p.gone) return
    if (p.releasing) pose(p, 0, p.opening)
    p.gone = true
    remaining--
    const ring = rings[Number(p.inner)]
    const j = ring.indexOf(p)
    for (const k of [-1, 1]) ring[(j + k + ring.length) % ring.length].rippleAt = time + 0.055
    ending = last
    if (last) {
      // The unchosen petal (or the rest of a one-gift flower) rides the
      // same breeze into the ring without registering any more plucks.
      for (const other of petals) {
        if (other.gone) continue
        other.gone = true
        remaining--
        detach(other, document.hidden ? undefined : time, true)
      }
      revealed = document.hidden
      endAt = revealed ? time - 4 : time
    }
    mood = last ? 0 : phrase === 'loves me' ? 1 : -1
    reactionAt = time
    dirty = true
    if (document.hidden) {
      detach(p)
      return
    }
    if (reduced.matches) canvas.animate([{ opacity: 0.78 }, { opacity: 1 }], { duration: 120 })
    detach(p, time)
    const drag = p.releasing ? p.spring.clone() : new T.Vector2()
    const direction =
      drag.length() > 0.09 ? drag.clone().normalize() : new T.Vector2(-sin(p.angle), cos(p.angle))
    impulses.push({
      at: time + (drag.length() > 0.09 ? 0 : 0.105),
      x: -direction.x,
      y: -direction.y,
      strength: (p.swept ? 0.42 : p.inner ? 0.78 : 1) * (1 + 0.35 * p.speed),
    })
  }
  function gap(ring: typeof petals, j: number, dir: number) {
    let k = 1
    while (k < ring.length && ring[(j + dir * k + ring.length) % ring.length].gone) k++
    return k - 1
  }
  const blush = new T.Color('#ffb2be')
  const inverse = new T.Quaternion()
  const travel = vec()
  function pose(p: (typeof petals)[number], dt: number, opening: number) {
    const { mesh, angle } = p
    const still = reduced.matches
    if (!p.held && !p.releasing) {
      // A damped return only after release. Direct manipulation never waits on the spring.
      for (let remaining = dt; remaining > 0; remaining -= 1 / 90) {
        const step = Math.min(remaining, 1 / 90)
        p.velocity.addScaledVector(p.spring, -step * 470).multiplyScalar(exp(-step * 24))
        p.spring.addScaledVector(p.velocity, step)
      }
    }
    const lift = p.held || p.releasing ? 1 : hovered === p.index ? (keyFocus ? 1 : 0.49) : 0
    p.lift += (lift - p.lift) * (1 - exp(-dt * 19))
    mesh.material.color.copy(p.color).lerp(blush, (still ? lift : p.lift) * (keyFocus ? 0.94 : 0.51))
    // A single rolling lift teaches the circular gesture using the petals themselves.
    const wave = demonstrate && !still ? sin(PI * T.MathUtils.clamp((time - p.waveAt) / 0.44, 0, 1)) : 0
    const beat = remaining === 1 && !still ? 0.5 + 0.5 * cos(time * 4.8) : wave
    if (wave > 0) mesh.material.color.lerp(blush, 0.4 * wave)
    const tension = Math.min(1, p.spring.length() * 2.3)
    const rise = still ? 0 : 0.105 * p.lift + 0.09 * tension + 0.09 * beat
    travel.set(p.spring.x, p.spring.y, rise).applyQuaternion(inverse)
    const lag = Math.max(0, time - p.rippleAt)
    const wiggle = time - p.wiggleAt
    const tremble = remaining === 1 ? 0.016 * sin(18 * time) * (0.7 + 0.3 * sin(time * 4)) : 0
    const flutter =
      tremble +
      0.049 * beat +
      0.135 * sin(27 * wiggle) * exp(-7 * wiggle) -
      0.064 * reaction +
      0.038 * sin(lag * 18) * exp(-6 * lag)
    let turn = angle + p.offset
    if (pair) {
      const target = (p.index === pair[0] ? 1.29 : -1.29) - head.rotation.z
      turn += fan * Math.atan2(sin(target - turn), cos(target - turn))
    }
    const lateral = cos(turn) * p.spring.x + sin(turn) * p.spring.y
    mesh.rotation.set(
      still
        ? 0
        : (p.inner ? 0.016 : 0.025) * wind(clock - 0.72 + 0.22 * sin(p.phase)) + rise * 0.32 + flutter,
      still ? 0 : -0.22 * lateral,
      turn + (still ? 0 : 0.064 * sin(wiggle * 25) * exp(-6 * wiggle)),
      'ZXY',
    )
    const spread = (1 - 0.365 * opening) * (1 + 0.045 * beat + 0.028 * p.lift)
    const reach = p.inner ? 1 + 0.29 * fan : 1
    mesh.scale.set(spread * (1 - 0.039 * tension), reach * spread * (1 + 0.065 * tension), 1 - 0.33 * fan)
    // Keep the base behind the crown while the outer part follows the finger.
    // On detachment the same displacement carries the entire petal away.
    const flex = !p.releasing && travel.lengthSq() > 0.000001
    mesh.position.copy(travel).multiplyScalar(flex ? 0.26 : 1)
    mesh.position.z -= 0.14 * opening
    mesh.matrixAutoUpdate = !opening && !flex
    if (!mesh.matrixAutoUpdate) {
      mesh.updateMatrix()
      if (flex) {
        const slope = 0.74 / (p.inner ? 1.02 : 1.46)
        mesh.matrix.elements[4] += travel.x * slope
        mesh.matrix.elements[5] += travel.y * slope
        mesh.matrix.elements[6] += travel.z * slope
      }
      mesh.matrix.elements[6] += 0.45 * opening
    }
  }
  function animate(dt: number) {
    const still = reduced.matches,
      amount = still ? 0 : 1
    time += dt
    if (pair && !ending) fan = still ? 1 : smooth((time - fanAt) / 0.52)
    if (time > 4.6 || remaining !== state.count || keyFocus) demonstrate = false
    load.set(0, 0)
    holding = false
    for (let j = 0; j < petals.length; j++) {
      const p = petals[j]
      if (p.held && !p.gone) {
        load.add(p.spring)
        holding = true
      }
    }
    tug.lerp(load.clampLength(0, 0.5), 1 - exp(-15 * dt))
    tempo +=
      ((ending ? 0.23 : holding ? 0.08 : hovered !== undefined ? 0.52 : 1 - 0.53 * tension) - tempo) *
      (1 - exp(-8 * dt))
    clock += dt * tempo
    pointer.lerp(target, 1 - exp(-5 * dt))
    let rx = 0,
      ry = 0,
      pulse = 0,
      shake = 0
    while (impulses.length && time - impulses[0].at > 1.3) impulses.shift()
    for (let j = 0; j < impulses.length; j++) {
      const impulse = impulses[j]
      const t = Math.max(0, time - impulse.at)
      const kick = sin(11 * t) * exp(-4.6 * t) * impulse.strength
      rx += kick * impulse.x
      ry += kick * impulse.y
      pulse += kick
      shake += sin(37 * t) * exp(-6 * t) * impulse.strength
    }
    const x = amount * Math.tanh(rx),
      y = amount * Math.tanh(ry)
    bend(
      amount * (0.148 * wind(clock) + 0.043 * pointer.x + 0.18 * tug.x) + 0.16 * x,
      amount * (wind(clock - 0.48) + 0.54 * Math.tanh(pulse)),
    )
    head.rotation.set(
      -0.436 +
        amount * (0.032 * wind(clock - 0.41) + 0.043 * pointer.y + 0.1 * tug.y + 0.04 * Math.tanh(pulse)) +
        0.105 * y,
      -0.17 + amount * (0.058 * wind(clock - 0.29) + 0.073 * pointer.x + 0.11 * tug.x) + 0.065 * x,
      0.08 - amount * 0.047 * wind(clock - 0.35) + 0.14 * x,
    )
    crown.rotation.z = 0.115 * Math.tanh(shake) * amount
    crown.rotation.x = 0.064 * Math.tanh(shake) * amount
    crown.rotation.y = -0.06 * x
    reaction = amount * mood * sin(PI * Math.min(1, time - reactionAt))
    plant.position.y = 0.119 * reaction
    head.rotation.x -= 0.089 * reaction
    inverse.copy(head.quaternion).invert()
    if (layout.bud.length) {
      bloom += (layout.bud.length / 3 - bloom) * (still ? 1 : 1 - exp(-dt * 3.6))
      bud.rotation.x = 1.31 * bloom
      bud.localToWorld(budPoint.set(0, 0.265, 0))
    }
    tension += ((remaining <= 3 ? 1 : 0) - tension) * (still || time === dt ? 1 : 1 - exp(-3.8 * dt))
    const endAge = ending ? time - endAt : -10
    final = ending ? (still ? 1 : smooth(endAge / 2.55)) : 0
    zoom = still ? 0 : 0.08 * tension
    camera.position.z = camZ * (1 - zoom + (0.34 + zoom) * final)
    const chooseY = height * (camera.aspect < 0.75 ? 0.048 : 0.128)
    camera.position.y = T.MathUtils.lerp(camY, chooseY, fan) * (1 - final) + height * 1.34 * 0.185 * final
    batch.mesh.castShadow = remaining > 0
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i]
      if (p.gone) {
        p.flight.update(camera, time, endAge, still, budPoint, state.count - layout.bud.length)
        continue
      }
      const { index } = p
      const ring = rings[Number(p.inner)]
      const j = ring.indexOf(p)
      const diff = gap(ring, j, 1) - gap(ring, j, -1)
      const offset = 0.077 * Math.sign(diff) * Math.min(1.55, Math.abs(diff))
      p.offset += (offset - p.offset) * (still || time === dt ? 1 : 1 - exp(-4.2 * dt))
      const opening = fresh && !still ? 1 - smooth((time - (index / (petals.length - 1)) * 1.05) / 1.45) : 0
      p.opening = opening
      pose(p, dt, opening)
    }
    if (ending && !revealed && (still || endAge >= 2.58)) {
      revealed = true
      queueMicrotask(done)
    }
  }
  for (const p of petals) if (p.gone) detach(p)
  if ((fresh || maker) && reduced.matches) canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 })
  function lowerQuality() {
    if (disposed || ending || holding) return
    if (++quality === 1) {
      fill.shadow.mapSize.set(512, 512)
      fill.shadow.radius = 5
      fill.shadow.map?.dispose()
      fill.shadow.map = null
    } else if (quality === 2) {
      batch.dispose()
      for (const p of petals) p.simplify()
      batch = instances(parts, true)
      scene.add(batch.mesh)
    } else if (devicePixelRatio > 1.25) frame()
  }
  function adapt(dt: number) {
    if (quality >= 3 || ending || time < 2.6 || holding) return
    if (dt > 1 / 42) slow++
    if (++samples < 55) return
    if (slow > 25) window.setTimeout(lowerQuality, 0)
    samples = slow = 0
  }
  let raf = 0,
    previous = 0
  function loop(now: number) {
    if (disposed || document.hidden) return
    if (revealed && !dirty && now - previous < 49) {
      raf = requestAnimationFrame(loop)
      return
    }
    const dt = previous ? Math.min((now - previous) / 1000, 0.1) : 0.016
    previous = now
    if (!reduced.matches || dirty) {
      dirty = false
      if (!reduced.matches) adapt(dt)
      animate(dt)
      if (disposed) return
      clouds(
        reduced.matches ? 0 : dt,
        camera.aspect,
        pointer.x,
        pointer.y,
        tension,
        final,
        maker,
        split,
        viewportScale,
        fan,
      )
      scene.updateMatrixWorld()
      batch.sync(keyFocus ? hovered : undefined)
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)
  }
  function visibility() {
    cancelAnimationFrame(raf)
    previous = 0
    if (!document.hidden) raf = requestAnimationFrame(loop)
  }
  function onLost(e: Event) {
    e.preventDefault()
    lost()
  }
  reduced.addEventListener('change', frame)
  document.addEventListener('visibilitychange', visibility)
  canvas.addEventListener('webglcontextlost', onLost)
  visibility()
  function normalized(x: number, y: number) {
    const box = canvas.getBoundingClientRect()
    return new T.Vector2((2 * (x - box.left)) / box.width - 1, 1 - (2 * (y - box.top)) / box.height)
  }
  return {
    progress(next) {
      layout = arrangement(next)
      if (!pair) {
        pair = finalists(next)
        if (pair) fanAt = time
      }
      dirty = true
    },
    bloom() {
      // Freeze screen directions at contact so the recoil can't steal a petal.
      const rect = canvas.getBoundingClientRect()
      const center = head.getWorldPosition(vec()).project(camera)
      const x = rect.left + ((1 + center.x) * rect.width) / 2
      const y = rect.top + ((1 - center.y) * rect.height) / 2
      const point = vec()
      const angles = petals.map(({ mesh }) => {
        point.set(0, 1, 0).applyMatrix4(mesh.matrixWorld).project(camera)
        return Math.atan2((center.y - point.y) * rect.height, (point.x - center.x) * rect.width)
      })
      return { x, y, angles, radius: (1.95 * host.clientHeight) / (height * (1 - zoom)) }
    },
    outward(i, x, y) {
      const angle = petals[i].angle + petals[i].offset + head.rotation.z
      return -sin(angle) * x + cos(angle) * y > 0.56 * Math.hypot(x, y)
    },
    hit(x, y) {
      ray.setFromCamera(normalized(x, y), camera)
      const hit = ray.intersectObjects(
        [...center, ...petals.filter((p) => !p.gone).map((p) => p.mesh)],
        false,
      )[0]
      if (hit && center.some((m) => m === hit.object)) return null
      return hit ? parts.find((p) => p.mesh === hit.object)?.index : undefined
    },
    hover(x, y, index) {
      if (hovered !== index || keyFocus !== (index !== undefined && x === undefined)) dirty = true
      hovered = index
      keyFocus = index !== undefined && x === undefined
      if (x === undefined || y === undefined) target.set(0, 0)
      else target.copy(normalized(x, y)).clampLength(0, 1)
    },
    hold(i, x, y) {
      demonstrate = false
      const p = petals[i]
      p.held = true
      p.velocity.set(0, 0)
      const distance = Math.hypot(x, y)
      const resistance = 1 / (1 + 0.006 * distance)
      p.spring.set(x, y).multiplyScalar((resistance * height) / host.clientHeight)
      dirty = true
    },
    release(i, pluck, speed, swept = false) {
      const p = petals[i]
      p.held = false
      if (reduced.matches && !pluck) p.spring.set(0, 0)
      p.swept = swept
      p.speed = speed
      p.releasing = pluck
      dirty = true
    },
    positionLabel(i) {
      const p = petals[i]
      return directions[(8 + Math.round(((p.angle + p.offset + head.rotation.z) * 4) / PI)) % 8]
    },
    side(i) {
      return Math.sign(-sin(petals[i].angle + petals[i].offset + head.rotation.z))
    },
    wiggle(i) {
      petals[i].wiggleAt = time
      dirty = true
    },
    remove,
    destroy() {
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      reduced.removeEventListener('change', frame)
      document.removeEventListener('visibilitychange', visibility)
      canvas.removeEventListener('webglcontextlost', onLost)
      batch.dispose()
      dispose()
    },
  }
}

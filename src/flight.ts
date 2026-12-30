import * as T from 'three'
import type { Petal } from './petal'
import { landing, ringAngle } from './motion'

const { sin, cos, PI, min } = Math
const ease = (t: number) => T.MathUtils.smoothstep(t, 0, 1)
const projection = 2 * Math.tan((35 * PI) / 360)
const point = new T.Vector3(),
  rest = new T.Vector3(),
  orbit = new T.Vector3()
const rotation = new T.Quaternion(),
  angles = new T.Euler()

export function flight(p: Petal, seed: number, spin: boolean) {
  const { mesh, phase } = p
  mesh.geometry.computeBoundingBox()
  const pivot = mesh.geometry.boundingBox!.getCenter(new T.Vector3())
  const start = new T.Vector3(),
    q = new T.Quaternion(),
    scale = new T.Vector3(),
    impulse = new T.Vector2()
  let at = -10,
    rank = 0,
    slot = -1,
    toRing = false,
    swept = false
  let floor = landing(seed, 0, 1)
  function resize(aspect: number) {
    floor = landing(seed, rank, aspect)
  }
  function detach(
    scene: T.Scene,
    order: number,
    budSlot: number,
    aspect: number,
    time?: number,
    drag?: T.Vector2,
    brush = false,
    direct = false,
  ) {
    toRing = direct
    slot = budSlot
    swept = brush
    rank = order
    resize(aspect)
    mesh.matrixAutoUpdate = true
    mesh.castShadow = false
    if (time === undefined) {
      scene.add(mesh)
      return
    }
    at = time
    scene.attach(mesh)
    scale.copy(mesh.scale)
    q.copy(mesh.quaternion)
    start.copy(pivot).multiply(scale).applyQuaternion(q).add(mesh.position)
    if (drag) impulse.copy(drag)
  }
  function screen(out: T.Vector3, camera: T.PerspectiveCamera, x: number, y: number, z: number) {
    const h = (camera.position.z - z) * projection
    out.set((x - 0.5) * h * camera.aspect, camera.position.y + (0.5 - y) * h, z)
    return min(camera.aspect, 1) * h
  }
  function collect(age: number, still: boolean, bud: T.Vector3) {
    const t = still ? 1 : ease(age / 0.95)
    const arc = sin(PI * t)
    const settle = still ? 0 : Math.max(0, age - 0.74)
    const flutter = sin(14 * settle) * Math.exp(-5 * settle)
    // Keep each petal's narrow root tucked under the little cream center.
    const turn = (slot === 0 ? -0.37 : slot === 1 ? 1.73 : 3.82) + flutter * 0.12
    p.bloom = ease((t - 0.35) / 0.65)
    const size = (0.331 + 0.011 * sin(phase)) * (1 + 0.08 * flutter)
    angles.set(-0.07 + 0.2 * arc, 0.17 + 0.09 * cos(phase), turn, 'ZXY')
    rotation.setFromEuler(angles)
    mesh.scale.copy(scale).lerp(point.set(size, size, size), t)
    mesh.quaternion.copy(q).slerp(rotation, t)
    mesh.rotateZ(0.45 * arc * sin(phase + 4 * t))
    rest.copy(pivot).multiply(mesh.scale).applyQuaternion(rotation).add(bud)
    mesh.position.copy(start).lerp(rest, t)
    mesh.position.x += arc * (0.45 * cos(phase) + impulse.x * 0.55)
    mesh.position.y += arc * (0.34 + 0.34 * impulse.y)
    mesh.position.z += arc * 1.16
    mesh.position.sub(point.copy(pivot).multiply(mesh.scale).applyQuaternion(mesh.quaternion))
  }
  function update(
    camera: T.PerspectiveCamera,
    time: number,
    endAge: number,
    still: boolean,
    bud: T.Vector3,
    count: number,
  ) {
    // Stagger the petals left on the flower so the small bud has a moment
    // to open. They go straight to the ring without first falling to earth.
    const age = Math.max(0, time - at - (toRing ? 0.46 + 0.21 * sin(phase) : 0))
    if (slot >= 0) return collect(age, still, bud)
    const last = rank === count - 1
    const t = still
      ? 1
      : toRing
        ? ease(age / 1.8)
        : ease(age / (last ? 1.38 : (swept ? 1.32 : 2.08) + 0.22 * sin(phase)))
    const roll = sin(PI * t)
    const flutter = age * 4.3 + 0.63 * sin(3.8 * age) + phase
    const lift = toRing
      ? 1
      : still
        ? Number(endAge >= 0)
        : ease((endAge - (last ? 0 : 0.23 + 0.31 * cos(phase))) / (last ? 2.38 : 2.06))
    const drift = still ? 0 : Math.max(0, endAge - 2.6)
    const a = ringAngle(seed, rank, count) + 0.069 * cos(phase) + 0.048 * sin(drift * 0.42 + phase)
    const w = screen(rest, camera, floor.x, floor.y, 0.42 * sin(phase))
    const radius = min(0.406, 0.596 / camera.aspect)
    // Push diagonal parts of the orbit out a little to clear the corners
    // of the longest wrapped prizes without synchronising the drift.
    const ax = cos(a),
      ay = sin(a)
    const orbitX = radius * ax * (1 + 0.33 * ay * ay + 0.024 * sin(phase))
    const orbitY = 0.24 * ay * (1 + 0.43 * ax * ax) + 0.009 * sin(drift * 0.53 + phase)
    const size = screen(orbit, camera, 0.5 + orbitX, 0.324 + orbitY, 0.9 * cos(phase + drift * 0.23))
    const small = w * (0.041 + 0.006 * sin(phase))
    const large = size * (0.044 + 0.008 * sin(phase * 7) + 0.002 * cos(drift * 0.57 + phase))
    if (last) rest.set(start.x * 0.47, camera.position.y + 0.19 * camera.position.z * projection, 1.25)
    rest.lerp(orbit, lift)
    const gust = sin(PI * lift)
    rest.x += gust * 0.064 * w * sin(phase + lift * 4)
    rest.y += gust * (last ? 0.38 : 0.11) * cos(phase)
    const k = T.MathUtils.lerp(last ? 0.71 : small, large, lift)
    // Peel out along the stroke, then clear the next finger-sized patch
    // of flower before the petal begins its slower rocking descent.
    mesh.scale.copy(scale).lerp(point.setScalar(k), swept || toRing ? 1 - (1 - t) ** 3 : t)
    mesh.position.copy(start).lerp(rest, t)
    const snap = sin(PI * ease(age / 0.7)) * (still ? 0 : 1)
    mesh.position.x += 0.31 * roll * sin(flutter) + impulse.x * snap * 0.39
    mesh.position.y += roll * (0.62 + 0.18 * cos(flutter)) + 0.15 * snap + impulse.y * snap * 0.24
    if (swept || toRing) {
      const fan = sin(PI * Math.sqrt(t))
      mesh.position.x += fan * (0.67 * start.x + 0.62 * impulse.x)
      mesh.position.y += fan * (0.43 * start.y + 0.42 * impulse.y)
    }
    mesh.position.z += roll * (swept ? 0.54 : 1.15)
    // Keep the first flutter clear of the phrase while it is visible.
    if (endAge < 0 && !last && age < 1.45 && !still) {
      const h = (camera.position.z - mesh.position.z) * projection
      const half = h * camera.aspect * (0.5 - 0.22)
      const top =
        camera.position.y + h * (0.5 - Math.max(0.095, Math.min(0.175, 0.406 - 0.46 * camera.aspect)))
      const clamp = 1 - ease((age - 1.15) / 0.3)
      if (camera.aspect >= 1.4) {
        const limit = Math.max(0.1, half - 1.12 * mesh.scale.y)
        mesh.position.x += clamp * (T.MathUtils.clamp(mesh.position.x, -limit, limit) - mesh.position.x)
      } else {
        mesh.position.y -= clamp * Math.max(0, mesh.position.y + 1.06 * mesh.scale.y - top)
      }
    }
    angles.set(
      -0.22 + 0.28 * sin(phase) - lift * 0.19,
      0.38 * cos(phase + drift * 0.32) * lift,
      T.MathUtils.lerp(
        1.57 + 0.67 * cos(phase * 3.2) + (sin(phase) < 0 ? PI : 0),
        a + phase + 0.32 * sin(drift * 0.52 + phase),
        lift,
      ),
      'ZXY',
    )
    rotation.setFromEuler(angles)
    mesh.quaternion.copy(q).slerp(rotation, t)
    mesh.rotateX(0.89 * roll * sin(flutter))
    mesh.rotateZ(0.7 * roll * cos(flutter) + (spin ? 2 * PI * t : 0))
    mesh.position.sub(point.copy(pivot).multiply(mesh.scale).applyQuaternion(mesh.quaternion))
  }
  return { detach, update, resize }
}

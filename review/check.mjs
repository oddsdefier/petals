import { petal } from '../src/petal.ts'
import * as T from 'three'
const n = Number(process.argv[2] || 13)
let seed = Number(process.argv[3] || 38)
const r = () => T.MathUtils.seededRandom(seed++)
const a = 0.17 + r() * 0.48
const petals = Array.from({ length: n }, (_, i) => petal(r, i, n, a))
const surfaces = petals.map(({ mesh }) => {
  const map = new Map(),
    g = mesh.geometry.clone().rotateZ(mesh.rotation.z),
    pos = g.attributes.position
  const point = (i) => new T.Vector3().fromBufferAttribute(pos, g.index.getX(i)).multiplyScalar(100)
  const front = (i) => g.attributes.front.getX(g.index.getX(i)) === 1
  for (let i = 0; i < g.index.count; i += 3) {
    if (!front(i) || !front(i + 1) || !front(i + 2)) continue
    const p = point(i),
      q = point(i + 1),
      r = point(i + 2),
      b = new T.Box3().setFromPoints([p, q, r])
    const u = q.clone().sub(p),
      v = r.clone().sub(p),
      d = u.x * v.y - u.y * v.x
    for (let x = Math.ceil(b.min.x); x <= b.max.x; x++)
      for (let y = Math.ceil(b.min.y); y <= b.max.y; y++) {
        if (x * x + y * y < 1400) continue
        const s = ((x - p.x) * v.y - (y - p.y) * v.x) / d,
          t = (u.x * (y - p.y) - u.y * (x - p.x)) / d
        if (s >= 0 && t >= 0 && s + t <= 1) map.set(1000 * x + y, p.z + s * u.z + t * v.z)
      }
  }
  return map
})
for (const [i, s] of surfaces.entries())
  for (let j = 0; j < i; j++) {
    let min = Infinity,
      max = -Infinity,
      bad = 0
    for (const [k, v] of s)
      if (surfaces[j].has(k)) {
        const d = v - surfaces[j].get(k)
        min = Math.min(min, d)
        max = Math.max(max, d)
        if (Math.abs(d) < 2) bad++
      }
    if (min < 2 && max > -2) console.log(n, process.argv[3], i, j, min.toFixed(1), max.toFixed(1), bad)
  }

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import { petal } from './petal.ts'
const { PI, cos, sin, sqrt } = Math
const V = T.Vector3
const matte = (color: number) =>
  new T.MeshStandardMaterial({ color, side: T.DoubleSide, roughness: 0.85 })
function attach<M extends T.Mesh>(parent: T.Group, m: M) {
  m.castShadow = m.receiveShadow = false
  parent.add(m)
  return m
}
function ellipsoid(parent: T.Group, color: number, position: number[], scale: number[]) {
  const mesh = attach(parent, new T.Mesh(new T.SphereGeometry(1, 18, 12), matte(color)))
  mesh.position.fromArray(position)
  mesh.scale.fromArray(scale)
  return mesh
}
// Bake rigid pieces together, retaining vertex tints and their original local transforms.
function combine(group: T.Group, shadows = false) {
  const pieces = group.children.filter(
    (c): c is T.Mesh<T.BufferGeometry, T.MeshStandardMaterial> =>
      c instanceof T.Mesh && !(c instanceof T.InstancedMesh),
  )
  const geometries = pieces.map((m) => {
    m.updateMatrix()
    const g = m.geometry.applyMatrix4(m.matrix)
    const n = g.attributes.position.count
    const colors = g.getAttribute('color') ?? new T.BufferAttribute(new Float32Array(n * 3).fill(1), 3)
    const c = m.material.color
    for (let i = 0; i < n; i++)
      colors.setXYZ(i, c.r * colors.getX(i), c.g * colors.getY(i), c.b * colors.getZ(i))
    g.setAttribute('color', colors)
    return g
  })
  const mat = matte(0xffffff)
  mat.vertexColors = true
  const joined = new T.Mesh(mergeGeometries(geometries), mat)
  for (const m of pieces) {
    group.remove(m)
    m.geometry.dispose()
    m.material.dispose()
  }
  group.add(joined)
  joined.castShadow = shadows
  return joined
}
function heart(head: T.Group, rand: () => number) {
  const crown = new T.Group()
  head.add(crown)
  const core = new T.Group()
  head.add(core)
  ellipsoid(core, 0x96a867, [0, 0, 0.045], [0.46, 0.46, 0.205])
  ellipsoid(core, 0xd7ab4b, [0, 0, 0.165], [0.414, 0.414, 0.18])
  ellipsoid(core, 0xa9b77f, [0, 0, 0.33], [0.238, 0.238, 0.18])
  const batch = (group: T.Group, geo: T.BufferGeometry, color: number, n: number) =>
    attach(group, new T.InstancedMesh(geo, matte(color), n))
  const dots = batch(head, new T.SphereGeometry(1, 6, 4), 0xa9b77f, 126)
  const transform = new T.Object3D()
  for (let i = 0; i < dots.count; i++) {
    const a = i * 2.39996323,
      h = 1 - i / dots.count,
      r = sqrt(1 - h * h)
    transform.position.set(0.239 * cos(a) * r, 0.239 * sin(a) * r, 0.33 + 0.18 * h)
    transform.lookAt(cos(a) * r, sin(a) * r, 0.33 + h)
    transform.scale.set(0.021, 0.021, 0.019 + rand() * 0.018)
    transform.updateMatrix()
    dots.setMatrixAt(i, transform.matrix)
    dots.setColorAt(i, new T.Color().setScalar(0.75 + 0.48 * rand()))
  }
  const curve = new T.CubicBezierCurve3(
    new V(),
    new V(0.005, 0, 0.13),
    new V(0.108, 0, 0.145),
    new V(0.12, 0, 0.31),
  )
  const threads = batch(crown, new T.TubeGeometry(curve, 5, 0.009, 4), 0xf3e3b5, 82)
  const pollen = batch(crown, new T.SphereGeometry(1, 9, 5), 0xe8b95a, 82)
  let idx = 0
  for (const [ring, n] of [21, 27, 34].entries())
    for (let i = 0; i < n; i++) {
      const a = (2 * PI * (i + rand() * 0.44)) / n,
        r = 0.174 + ring * 0.065 + rand() * 0.03
      transform.position.set(cos(a) * r, sin(a) * r, 0.19)
      transform.rotation.set(0, 0, a + rand() * 0.58 - 0.29)
      transform.scale.set(0.7 + 0.58 * rand(), 1, 0.99 + 0.26 * rand() - 0.14 * ring)
      transform.updateMatrix()
      threads.setMatrixAt(idx, transform.matrix)
      transform.position.copy(curve.v3).applyMatrix4(transform.matrix)
      transform.rotation.set(1.45 * rand() - 0.69, 1.3 * rand() - 0.55, a + 1.15 + rand() * 0.84)
      transform.scale.set(0.039 + rand() * 0.02, 0.024, 0.028)
      transform.updateMatrix()
      pollen.setMatrixAt(idx, transform.matrix)
      pollen.setColorAt(idx++, new T.Color(1, 0.61 + 0.46 * rand(), 0.56 + 0.48 * rand()))
    }
  return { crown, center: [combine(core, true)] }
}

function tube(parent: T.Group, path: number[][], base: number, end: number) {
  const curve = new T.CatmullRomCurve3(path.map((p) => new V().fromArray(p)))
  const geo = new T.TubeGeometry(curve, 56, base, 12)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 13) / 56,
      v = new V().fromBufferAttribute(pos, i).lerp(curve.getPointAt(t), t * (1 - end / base))
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  geo.computeVertexNormals()
  attach(parent, new T.Mesh(geo, matte(0x7fa077)))
  return { curve, pos }
}
function blade(
  group: T.Group,
  start: T.Vector3,
  size: number,
  orientation: number[],
  kind: 'leaf' | 'sepal' | 'bud',
) {
  const geo = new T.PlaneGeometry(1, 1, kind === 'leaf' ? 18 : 6, kind === 'leaf' ? 32 : 9),
    pos = geo.attributes.position
  const colors = []
  for (let i = 0; i < pos.count; i++) {
    const u = 2 * pos.getX(i),
      t = pos.getY(i) + 0.5,
      bend = sin(PI * t)
    const side = Math.sign(orientation[2])
    const lobes = 0.285 + 0.041 * cos(5 * PI * t + 0.32 * u - 0.6)
    const half = lobes * bend ** 0.72 * (0.84 + 0.25 * t)
    const fold = Math.sqrt(u * u + 0.012) - 0.11
    let x = u * half - side * (0.095 * t * t + 0.215 * t ** 5)
    let y = t - 0.095 * fold * bend
    let z = 0.15 * bend - 0.15 * t * t + 0.105 * fold * bend + 0.04 * u * t
    if (kind === 'sepal') {
      x = u * 0.2 * bend
      y = t
      z = -0.13 * bend + 0.13 * t
    }
    if (kind === 'bud') {
      x = u * 0.34 * bend ** 0.65
      y = t
      z = 0.34 * bend ** 0.8 + 0.234 * t - 0.7 * x * x
    }
    pos.setXYZ(i, x, y, z)
    const tone = 0.91 + 0.14 * t + 0.32 * Math.exp(-u * u * 490)
    colors.push(tone, tone, tone)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mat = matte(kind === 'leaf' ? 0x779a70 : 0x869d62)
  mat.vertexColors = true
  if (kind === 'leaf')
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec2 leafUV;\n' +
        shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nleafUV=uv;')
      shader.fragmentShader =
        'varying vec2 leafUV;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
       #include <color_fragment>
       float x=abs(leafUV.x*2.-1.);
       float line=abs(fract(6.*(leafUV.y-.135*x-.045*x*x)+.5)-.5);
       float vein=(1.-smoothstep(.012,.022+fwidth(line),line))*(1.-smoothstep(.38,1.,x));
       diffuseColor.rgb*=1.+.16*vein;
    `,
        )
    }
  const m = attach(group, new T.Mesh(geo, mat))
  m.scale.setScalar(size)
  m.position.copy(start)
  m.rotation.fromArray(orientation as [number, number, number])
  return m
}
function foliage(plant: T.Group, head: T.Group) {
  const { curve: stem, pos } = tube(
    plant,
    [
      [0.02, -15, -0.66],
      [-0.16, -4, -0.55],
      [0.14, -2.1, -0.45],
      [0.05, -0.65, -0.34],
      [0, 0, -0.085],
    ],
    0.077,
    0.036,
  )
  ellipsoid(head, 0x829958, [0, 0, -0.066], [0.3, 0.3, 0.164])
  for (let i = 0; i < 6; i++) blade(head, new V(0, 0, -0.16), 0.83, [0, 0, (i * PI) / 3], 'sepal')
  combine(head)
  const left = blade(plant, stem.getPoint(0.42), 1.76, [0.24, 0.23, 1.08], 'leaf')
  const right = blade(plant, stem.getPoint(0.305), 1.52, [0.05, -0.21, -1.15], 'leaf')
  const tip = new V(1.56, -1.88, -0.21)
  const side = new T.Group()
  plant.add(side)
  side.position.copy(stem.getPoint(0.405))
  tube(
    side,
    [side.position, new V(0.49, -2.55, -0.4), new V(1.21, -2.16, -0.29), tip].map((v) =>
      v.clone().sub(side.position).toArray(),
    ),
    0.029,
    0.017,
  )
  const bud = new T.Group()
  side.add(bud)
  bud.position.copy(tip).sub(side.position)
  bud.rotation.z = -0.56
  ellipsoid(bud, 0x849854, [0, 0.078, 0], [0.129, 0.11, 0.13])
  const heart = ellipsoid(bud, 0xf6dfc6, [0, 0.236, 0], [0.162, 0.235, 0.162])
  // The pollen on the crown comes into view as the bud turns open.
  const tipPositions = heart.geometry.attributes.position
  const pollen = []
  for (let i = 0; i < tipPositions.count; i++) {
    const weight = T.MathUtils.smoothstep(tipPositions.getY(i), 0.53, 0.88)
    const bump = weight * sin(2.4 * i)
    tipPositions.setY(i, tipPositions.getY(i) + 0.055 * bump)
    pollen.push(1 + 0.06 * bump, 1 - 0.32 * weight + 0.15 * bump, 1 - 0.8 * weight)
  }
  heart.geometry.setAttribute('color', new T.Float32BufferAttribute(pollen, 3))
  heart.geometry.computeVertexNormals()
  for (let i = 0; i < 5; i++)
    blade(bud, new V(), 0.37 + 0.041 * sin(4 * i), [0, (2 * PI * i) / 5, 0], 'bud')
  combine(bud)
  // Anchor the lower stalk and bend the upper stem, including its attachment points.
  const bend = (y: number) => Math.max(0, 1 + y / 4) ** 2
  const rest = pos.array.slice()
  const weights = Array.from({ length: pos.count }, (_, i) => bend(pos.getY(i)))
  const joints = [left, right, side].map((node) => ({
    node,
    x: node.position.x,
    weight: bend(node.position.y),
  }))
  if (pos instanceof T.BufferAttribute) pos.setUsage(T.DynamicDrawUsage)
  function swayStem(sway: number, flutter: number) {
    for (let i = 0; i < pos.count; i++) pos.setX(i, rest[3 * i] + sway * weights[i])
    pos.needsUpdate = true
    head.position.x = sway
    for (let i = 0; i < joints.length; i++) {
      const { node, x, weight } = joints[i]
      node.position.x = x + weight * sway
    }
    side.rotation.z = -0.31 * sway + 0.018 * flutter
    bud.rotation.z = -0.56 + 0.045 * flutter
    left.rotation.z = 1.08 - 0.19 * sway + 0.025 * flutter
    right.rotation.z = -1.15 - 0.11 * sway - 0.034 * flutter
  }
  return { bend: swayStem, bud }
}
export function flower(seed: number, count: number) {
  const random = () => T.MathUtils.seededRandom(seed++)
  const plant = new T.Group(),
    head = new T.Group()
  head.rotation.set(-0.436, -0.17, 0.08)
  plant.add(head)
  const origin = 0.17 + random() * 0.48
  const parts = Array.from({ length: count }, (_, i) => petal(random, i, count, origin))
  const { bend, bud } = foliage(plant, head)
  for (const p of parts) head.add(p.mesh)
  const { crown, center } = heart(head, random)
  return { plant, head, parts, crown, center, bend, bud }
}

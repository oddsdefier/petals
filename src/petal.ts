import * as T from 'three'
const { PI, sin, cos, abs, sqrt, exp } = Math
const smoothstep = (a: number, b: number, x: number) => T.MathUtils.smoothstep(x, a, b)
type Random = () => number

function silk() {
  const n = 384,
    data = new Uint8Array(n * n * 4)
  // Only a narrow band of texels on either side of a vein has a
  // measurable slope. Compute each centerline once per row.
  const slopes = new Float64Array(n)
  for (let j = 0; j < n; j++) {
    const t = j / n,
      strength = 72 * sin(PI * t)
    slopes.fill(0)
    for (let k = -4; k <= 4; k++) {
      const center = k * (0.15 + 0.1 * t) - 0.013 * sin(t * 8 + k * 5)
      const first = Math.max(0, Math.floor(((1 + center - 0.078) * n) / 2))
      const last = Math.min(n, Math.ceil(((1 + center + 0.078) * n) / 2))
      for (let i = first; i < last; i++) {
        const d = ((2 * i) / n - 1 - center) / 0.013
        slopes[i] += d * exp(-d * d)
      }
    }
    for (let i = 0; i < n; i++) {
      const noise = sin(123 * i + 23 * j) * 2
      const offset = 4 * (i + n * j)
      data[offset] = 128 + slopes[i] * strength + noise
      data[offset + 1] = 128 + noise
      data[offset + 2] = data[offset + 3] = 255
    }
  }
  const map = new T.DataTexture(data, n, n)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}
let texture: T.DataTexture | undefined
export function disposeSilk() {
  texture?.dispose()
  texture = undefined
}
function porcelain(hue: number, light: number) {
  const mat = new T.MeshPhysicalMaterial({
    color: new T.Color('#f6698d').offsetHSL(hue * 0.012, 0, light * 0.048),
    roughness: 0.6,
    metalness: 0,
    clearcoat: 0,
    sheen: 0.32,
    sheenRoughness: 0.8,
    sheenColor: 0xffedd7,
    side: T.DoubleSide,
    normalMap: (texture ??= silk()),
    normalScale: new T.Vector2(0.32, 0.32),
  })
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute float front; varying float porcelainFace;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n porcelainFace=front;')
    s.fragmentShader =
      'varying float porcelainFace;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
    #include <color_fragment>
    vec2 st=vNormalMapUv;

    float root=1.-smoothstep(.12,.30,st.y);
    float edge=max(smoothstep(.82,1.,abs(st.x*2.-1.)),smoothstep(.91,1.,st.y));
    diffuseColor.rgb*=mix(vec3(.88,.63,.72),vec3(1.),porcelainFace);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.064,.135),root);
  `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
    vec3 sun=normalize(mat3(viewMatrix)*vec3(-4.,5.,-4.));
    float through=max(dot(-normal,sun),0.);
    outgoingLight+=vec3(1.,.768,.631)*(.76*through+.15*edge);
    outgoingLight+=vec3(.165,.041,.027)*(1.-smoothstep(.24,.88,outgoingLight.g));
    outgoingLight*=mix(vec3(.64,.5,.38),vec3(1.),smoothstep(.04,.49,st.y));
    // Rose pigment filters the light passing through the thin silk.
    outgoingLight*=mix(vec3(1.,.44,.69),vec3(1.,.76,.9),smoothstep(.48,1.,st.y));
    #include <opaque_fragment>
  `,
        )
  }
  return mat
}

// Two offset skins connected by a half-round lip.
function shell(sample: (u: number, t: number) => T.Vector3, low: boolean) {
  const nx = low ? 10 : 18,
    ny = low ? 14 : 26,
    stride = nx + 1
  const points: T.Vector3[] = [],
    normals: T.Vector3[] = [],
    uv: number[] = [],
    front: number[] = [],
    triangles: number[] = [],
    rim: number[] = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = (2 * i) / nx - 1,
        t = j / ny
      points.push(sample(u, t))
      uv.push(i / nx, t)
      front.push(1)
    }
  const count = points.length
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = i + j * stride
      const du = points[i < nx ? k + 1 : k].clone().sub(points[i ? k - 1 : k])
      const dv = points[j < ny ? k + stride : k].clone().sub(points[j ? k - stride : k])
      const n = du.cross(dv).normalize()
      normals.push(n)
      points.push(points[k].clone().addScaledVector(n, -0.016))
      uv.push(uv[k * 2], uv[k * 2 + 1])
      front.push(0)
      if (i < nx && j < ny) {
        const b = k + count
        triangles.push(
          k,
          k + 1,
          k + stride,
          k + 1,
          k + stride + 1,
          k + stride,
          b,
          b + stride,
          b + 1,
          b + 1,
          b + stride,
          b + stride + 1,
        )
      }
    }
  normals.push(...normals.map((n) => n.clone().negate()))
  for (let i = 0; i < nx; i++) rim.push(i)
  for (let j = 0; j < ny; j++) rim.push(j * stride + nx)
  for (let i = nx; i > 0; i--) rim.push(ny * stride + i)
  for (let j = ny; j > 0; j--) rim.push(j * stride)
  let prev = rim
  const m = rim.length
  for (let layer = 1; layer <= 2; layer++) {
    const a = (PI * layer) / 2
    const ring = rim.map((k, i) => {
      if (layer === 2) return k + count
      const out = points[rim[(i + 1) % m]]
        .clone()
        .sub(points[rim[(i + m - 1) % m]])
        .cross(normals[k])
        .normalize()
      const n = out.multiplyScalar(sin(a)).addScaledVector(normals[k], cos(a))
      normals.push(n)
      uv.push(uv[2 * k], uv[2 * k + 1])
      front.push(1 - layer / 2)
      return (
        points.push(points[k].clone().addScaledVector(normals[k], -0.008).addScaledVector(n, 0.008)) - 1
      )
    })
    prev.forEach((p, i) => {
      const j = (i + 1) % m
      triangles.push(p, ring[i], prev[j], prev[j], ring[i], ring[j])
    })
    prev = ring
  }
  const geo = new T.BufferGeometry().setFromPoints(points)
  geo.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      normals.flatMap((n) => n.toArray()),
      3,
    ),
  )
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('front', new T.Float32BufferAttribute(front, 1))
  geo.setIndex(triangles)
  return geo
}

// Shoulder position, hand, cup depth, cleft depth, curl.
const shapes = [
  [0.63, 0.11, 0.13, 0.05, 0.16],
  [0.67, -0.09, 0.15, 0.024, 0.12],
  [0.61, -0.14, 0.11, 0.065, 0.2],
  [0.68, 0.06, 0.16, 0.052, 0.14],
  [0.65, 0.14, 0.12, 0.034, 0.18],
]
// The smaller flower has rounder, opening lobes. Match the two skins
// and lip of the full-size petal so both can share the same index buffer.
export function budPetal(low: boolean) {
  return shell((u, t) => {
    const arc = sin(PI * t)
    const x = u * (0.012 + 1.08 * arc ** 0.79)
    const y = 0.8 - 0.79 * cos(PI * t) + 0.065 * sin(2 * PI * t) * u * u
    const z = 0.18 * x * x + 0.11 * y - 0.12 * arc + 0.065 * x
    return new T.Vector3(x, y, z)
  }, low)
}
export function profile(random: Random, index: number, count: number, origin: number) {
  const r = () => random() * 2 - 1,
    outer = Math.round(0.6 * count),
    inner = index >= outer
  const step = (2 * PI) / (inner ? count - outer : outer)
  const angle = origin + (inner ? (index - outer) * step + PI / outer : index * step) + step * r() * 0.036
  const [shoulder, skew, cup, notch, roll] = shapes[index % 5]
  const scale = inner ? 0.8 : 1,
    tilt = T.MathUtils.degToRad((inner ? 40 : 20) + r() * 2.2)
  const length = 1.87 * scale * (1 + 0.08 * r()) * cos(tilt)
  const width = Math.min(1.06 * scale, (0.18 + 0.65 * length) * step * 0.64) * (1 + r() * 0.1)
  const twist = (r() * PI) / 30,
    phase = random() * PI * 2,
    wave = 0.026 + 0.022 * random(),
    curl = roll * (1 + 0.37 * r())
  return {
    inner,
    step,
    angle,
    shoulder,
    skew,
    cup,
    notch,
    scale,
    tilt,
    length,
    width,
    twist,
    phase,
    wave,
    curl,
    hue: r(),
    light: r(),
  }
}
export function petal(random: Random, index: number, count: number, origin: number) {
  const {
    inner,
    step,
    angle,
    shoulder,
    skew,
    cup,
    notch,
    scale,
    tilt,
    length,
    width,
    twist,
    phase,
    wave,
    curl,
    hue,
    light,
  } = profile(random, index, count, origin)
  function surface(u: number, t: number) {
    const v = Math.max(0, (t - shoulder) / (1 - shoulder))
    const s = v > 0 ? shoulder + (1 - shoulder) * sin(v * 1.565) : t
    const profile = v > 0 ? cos(v * 1.565) : 0.036 + 0.964 * sin(((PI / 2) * t) / shoulder) ** 1.27
    const x = u * width * profile * (1 + skew * u * 0.4)
    const y =
      0.18 + length * s - 0.85 * notch * exp(-(((x / width - 0.13) / 0.35) ** 2)) * smoothstep(0.72, 1, s)
    const lateral = x + skew * s * s
    const radial = Math.hypot(lateral, y) - 0.18
    const arc = Math.atan2(lateral, y) / step
    const joint = smoothstep(-0.135, 1.02, radial)
    const free = 1 - 0.8 * smoothstep(0.19, 0.5, abs(arc))
    const rim = smoothstep(0.5, 1, abs(u)) * profile * smoothstep(0.18, 0.5, s)
    const z =
      (inner ? 0.123 : 0) +
      radial * Math.tan(tilt) +
      (0.14 * arc - (inner ? 0 : 0.078)) * (1 - smoothstep(0.28, 0.94, radial)) +
      (0.34 * arc + cup * (inner ? 1.22 : 1) * 2.2 * arc * arc + twist * x * free) * joint +
      (inner ? 0.074 : -0.074) * joint +
      0.055 * sin(2 * PI * s) * scale -
      curl * smoothstep(0.73, 1, s) -
      0.033 * exp(-u * u * 40) * sin(PI * t) ** 2 +
      0.55 * wave * rim * sin(7 * t + phase + 2 * u) +
      (0.022 * sin(4 * x + phase) + 0.02 * sin(3.1 * x)) * smoothstep(0.71, 1, s)
    return new T.Vector3(lateral, y, z)
  }
  const mesh = new T.Mesh(shell(surface, false), porcelain(hue, light))
  mesh.rotation.z = angle
  mesh.castShadow = mesh.receiveShadow = true
  return {
    index,
    mesh,
    angle,
    inner,
    phase,
    bloom: 0,
    simplify() {
      mesh.geometry.dispose()
      mesh.geometry = shell(surface, true)
    },
  }
}
export type Petal = ReturnType<typeof petal>

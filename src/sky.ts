import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Tiles store integrated density, direct light and depth from tools/clouds.c.
// Displace a continuous surface with depth and keep the fine wisps in the shader.
function puff(id: number) {
  const g = new T.PlaneGeometry(2, 1, 16, 8)
  g.setAttribute('slot', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1))
  return g
}
const bands = [
  [
    [0.112, 0.064, 0.275],
    [0.904, 0.252, 0.254],
    [0.18, 0.635, 0.246],
  ],
  [
    [0.012, 0.235, 0.427],
    [0.941, 0.097, 0.437],
    [0.948, 0.61, 0.388],
  ],
  [
    [0.046, 0.759, 0.789],
    [0.958, 0.743, 0.681],
  ],
]
const shared = `
uniform vec4 poses[8];
uniform sampler2D volume;
uniform float aspect;
varying vec2 screen;
vec2 atlasUV(int id,vec2 uv){
 return (uv+vec2(id%2,3-id/2))*vec2(.5,.25);
}
`
const skyVertex =
  shared +
  `
attribute float slot;
flat out int cloudId;
uniform vec2 parallax;
uniform float viewportScale;
varying vec2 frontUV;
void main(){
 frontUV=uv;
 cloudId=int(slot);
 vec4 pose=poses[cloudId];
 float depth=textureLod(volume,atlasUV(cloudId,uv),0.).b;
 screen=pose.xy+(position.xy+parallax*depth)*vec2(1.,-aspect)*pose.z;
 gl_Position=vec4(2.*screen.x-1.,1.-2.*screen.y*viewportScale,.9997-.00024*slot-.00017*depth,1.);
}`
const skyFragment =
  shared +
  `
flat in int cloudId;
varying vec2 frontUV;
void main(){
 // Composite the density of any cloud behind this one into the same opaque
 // pixel. Painting every fringe against plain blue would leave hard seams.
 vec3 color=vec3(148.,189.,216.);
 vec2 dx=dFdx(screen)*vec2(.25,-.25/aspect);
 vec2 dy=dFdy(screen)*vec2(.25,-.25/aspect);
 for(int i=0;i<8;i++){
   if(i>cloudId)break;
   vec4 p=poses[i];
   vec2 sampleUV=i==cloudId?frontUV:(screen-p.xy)*vec2(.5,-1./aspect)/p.z+.5;
   if(p.w<.003||any(greaterThan(abs(sampleUV-.5),vec2(.499))))continue;
   vec3 d=textureGrad(volume,atlasUV(i,sampleUV),dx/p.z,dy/p.z).rgb;
   float light=clamp(d.g/max(.01,d.r),0.,1.);
   vec3 cloud=mix(vec3(191.,213.,227.),vec3(244.,241.,234.),light);
   color=mix(color,cloud,d.r*p.w);
 }
 gl_FragColor=vec4(color/255.,1.);
}`
export function sky(scene: T.Scene, invalidate: () => void) {
  const volume = new T.TextureLoader().load(import.meta.env.BASE_URL + 'clouds.png', invalidate)
  const poses = Array.from({ length: 8 }, () => new T.Vector4())
  const parallax = new T.Vector2()
  const uniforms = {
    volume: { value: volume },
    poses: { value: poses },
    aspect: { value: 1 },
    viewportScale: { value: 1 },
    parallax: { value: parallax },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
  })
  material.addEventListener('dispose', () => volume.dispose())
  const layers = bands.map((band, k) => {
    const pieces = band.map((_, j) => puff(3 * k + j))
    const mesh = new T.Mesh(mergeGeometries(pieces), material)
    for (const g of pieces) g.dispose()
    mesh.frustumCulled = false
    mesh.renderOrder = 10 - k
    scene.add(mesh)
    return mesh
  })
  let clock = 0
  return (
    dt: number,
    aspect: number,
    px: number,
    py: number,
    tension: number,
    ending: number,
    maker: boolean,
    split: boolean,
    viewportScale: number,
    choosing: number,
  ) => {
    clock += dt * (1 - 0.69 * tension)
    uniforms.aspect.value = aspect
    uniforms.viewportScale.value = viewportScale
    parallax.set(0.018 * px, 0.011 * py)
    const wide = T.MathUtils.smoothstep(aspect, 0.6, 1.35)
    for (let k = 0; k < 3; k++) {
      const band = bands[k]
      layers[k].visible = ending < 1
      for (let j = 0; j < band.length; j++) {
        const spec = band[j]
        const radius = 0.5 * spec[2] * Math.min(1, 0.96 / aspect)
        const span = 1 + 2 * radius + 0.08
        const x =
          ((spec[0] + radius + 0.04 + clock * (0.002 + 0.0018 * k + 0.00036 * j)) % span) -
          radius -
          0.04 +
          px * 0.004 * (k + 1)
        const y = spec[1] + py * 0.002 * (k + 1) + (k === 2 ? -0.023 * wide : 0)
        const dx = Math.max(0, Math.abs(x - (split ? 0.285 : 0.5)) - radius * 0.94)
        const dy = Math.max(0, Math.abs(y - (maker && !split ? 0.302 : 0.425)) - radius * 0.4 * aspect)
        const r = Math.min(0.387 * aspect, 0.338)
        const clear = T.MathUtils.smoothstep(Math.hypot(dx * aspect, dy), r - 0.037, r + 0.038)
        const heading = y < 0.22 ? T.MathUtils.smoothstep(dx, 0.198 - 0.09 * wide, 0.243 - 0.09 * wide) : 1
        let air = (0.76 + 0.118 * k) * clear * heading
        if (y < 0.5) air *= 1 - choosing
        if (split) {
          const formX = Math.max(0, Math.abs(x - 0.71) - radius * 0.85)
          const formY = Math.max(0, Math.abs(y - 0.46) - radius * aspect * 0.39)
          air *= T.MathUtils.smoothstep(Math.max(formX, formY), 0.15, 0.235)
        } else if (aspect >= 1.4 && y < 0.5)
          air *= T.MathUtils.smoothstep(0.38 - y - radius * aspect * 0.34, 0.023, 0.06)
        poses[3 * k + j].set(x + (x < 0.5 ? -1 : 1) * ending * 1.06, y, radius, air * (1 - ending))
      }
    }
  }
}

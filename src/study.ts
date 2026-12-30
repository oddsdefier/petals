import { flower } from './flower'
import { lighting } from './light'
const params = new URLSearchParams(location.search)
const { plant, head, parts } = flower(Number(params.get('seed') || 38), Number(params.get('count') || 13))
const { scene, renderer, camera, resize } = lighting(document.querySelector('canvas')!)
scene.add(plant)
function draw(view: string) {
  head.rotation.set(-0.436, -0.17, 0.08)
  if (view === 'front') head.rotation.set(0, 0, 0)
  if (view === 'side') head.rotation.set(-0.23, -1.46, 0.04)
  parts.forEach(
    (p) =>
      (p.mesh.visible = view !== 'three' || [1, 5, Math.min(parts.length - 1, 10)].includes(p.index)),
  )
  resize(view === 'close' ? 2.22 : 6.15, view === 'close' ? 0 : -0.56)
  renderer.render(scene, camera)
}
draw(params.get('view') || 'quarter')
Object.assign(window, { draw })

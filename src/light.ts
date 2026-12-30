import { disposeSilk } from './petal'
import * as T from 'three'
export function lighting(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 1, 0.1, 80)
  const sun = new T.DirectionalLight(0xffd7ad, 3.15)
  sun.position.set(-4, 5, -4)
  const fill = new T.DirectionalLight(0xfff5eb, 1.68)
  fill.position.set(4, 5, 6)
  fill.castShadow = true
  Object.assign(fill.shadow.camera, {
    left: -2.45,
    right: 2.45,
    top: 2.45,
    bottom: -2.45,
    near: 5.4,
    far: 12.4,
  })
  fill.shadow.mapSize.set(1024, 1024)
  fill.shadow.radius = 13
  fill.shadow.normalBias = 0.029
  fill.shadow.bias = -0.0014
  scene.add(sun, fill, new T.HemisphereLight(0xfff5eb, 0xe1edd6, 1.55))
  function resize(
    height: number,
    offset: number,
    w = canvas.clientWidth,
    h = canvas.clientHeight,
    ratio = Math.min(2, devicePixelRatio),
  ) {
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.position.set(0, offset, height / (2 * Math.tan((35 * PI) / 360)))
    camera.updateProjectionMatrix()
  }
  function dispose() {
    scene.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose()
        obj.material.dispose()
        if (obj instanceof T.InstancedMesh) obj.dispose()
      }
    })
    fill.shadow.dispose()
    disposeSilk()
    renderer.dispose()
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
  }
  return { scene, renderer, camera, resize, fill, dispose }
}
const PI = Math.PI

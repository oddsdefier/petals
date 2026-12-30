import * as T from 'three'
import { budPetal, type Petal } from './petal'

// One indexed shell, one instance per petal. Two texture rows per instance
// preserve the sculpted vertices and normals used by the CPU picking meshes.
export function instances(parts: Petal[], low = false) {
  const geometry = budPetal(low)
  const n = geometry.attributes.position.count
  const data = new Float32Array(8 * n * parts.length)
  const colors = new T.InstancedBufferAttribute(new Float32Array(3 * parts.length), 3)
  const weight = new T.InstancedBufferAttribute(new Float32Array(parts.length), 1)
  geometry.setAttribute('attached', weight)
  for (const p of parts) {
    const g = p.mesh.geometry
    dataRow(g.attributes.position, p.index * 2)
    dataRow(g.attributes.normal, p.index * 2 + 1)
    p.mesh.visible = false
  }
  function dataRow(attribute: T.BufferAttribute | T.InterleavedBufferAttribute, row: number) {
    for (let i = 0; i < n; i++) {
      const k = 4 * (row * n + i)
      data[k] = attribute.getX(i)
      data[k + 1] = attribute.getY(i)
      data[k + 2] = attribute.getZ(i)
    }
  }
  const atlas = new T.DataTexture(data, n, 2 * parts.length, T.RGBAFormat, T.FloatType)
  atlas.needsUpdate = true
  const template = parts[0].mesh.material
  const material = template.clone()
  material.color.set(0xffffff)
  const mesh = new T.InstancedMesh(geometry, material, parts.length)
  mesh.instanceColor = colors
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  mesh.customDepthMaterial = depth
  for (const m of [depth, material]) {
    m.onBeforeCompile = (s, r) => {
      if (m === material) template.onBeforeCompile(s, r)
      s.uniforms.atlas = { value: atlas }
      s.vertexShader =
        'uniform highp sampler2D atlas; attribute float attached;\n' +
        s.vertexShader
          .replace(
            '#include <begin_vertex>',
            'vec3 transformed=mix(texelFetch(atlas,ivec2(gl_VertexID,2*gl_InstanceID),0).xyz,position,max(0.,-attached));',
          )
          .replace(
            '#include <beginnormal_vertex>',
            'vec3 objectNormal=mix(texelFetch(atlas,ivec2(gl_VertexID,2*gl_InstanceID+1),0).xyz,normal,max(0.,-attached));',
          )
      if (m === material) {
        // Use a narrow printed edge for keyboard focus, including in
        // reduced motion where lift alone would be invisible.
        s.vertexShader =
          'varying float selected;\n' +
          s.vertexShader.replace(
            '#include <project_vertex>',
            'selected=step(1.5,attached);\n#include <project_vertex>',
          )
        s.fragmentShader =
          'varying float selected;\n' +
          s.fragmentShader.replace(
            '#include <opaque_fragment>',
            `float edgeDistance=min(min(st.x,1.-st.x),1.-st.y);
           float ink=1.-smoothstep(.01,.025+1.6*fwidth(edgeDistance),edgeDistance);
           outgoingLight=mix(outgoingLight,vec3(.053,.095,.11),selected*ink);
           #include <opaque_fragment>`,
          )
      }
      if (m === depth)
        s.vertexShader = s.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nif(attached<.5) gl_Position=vec4(2.,2.,2.,1.);',
        )
    }
  }
  function sync(focus?: number) {
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i].mesh
      mesh.setMatrixAt(i, p.matrixWorld)
      mesh.setColorAt(i, p.material.color)
      // Attached petals cast shadows. Negative values open the smaller bloom.
      weight.setX(i, p.castShadow ? (focus === i ? 2 : 1) : -parts[i].bloom)
    }
    mesh.instanceMatrix.needsUpdate = colors.needsUpdate = weight.needsUpdate = true
  }
  function dispose() {
    mesh.removeFromParent()
    mesh.dispose()
    geometry.dispose()
    material.dispose()
    depth.dispose()
    atlas.dispose()
  }
  return { mesh, sync, dispose }
}

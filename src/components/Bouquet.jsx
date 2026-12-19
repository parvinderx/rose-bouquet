import { useMemo } from 'react'
import * as THREE from 'three'
import { buildRoses, buildRoseMesh, buildFoliage, buildFoliageMesh, buildDust } from '../bouquet/particles'
import { roseVertex, foliageVertex, dotFragment, meshFragment, dustVertex, dustFragment } from '../shaders/bouquetShaders'

function geometryFrom(attributes, count, index) {
  const g = new THREE.BufferGeometry()
  for (const [k, arr] of Object.entries(attributes)) g.setAttribute(k, new THREE.BufferAttribute(arr, arr.length / count))
  if (index) g.setIndex(index)
  return g
}

/**
 * The whole bouquet. Default: solid, realistic surfaces (roses, leaves, stems, paper, ribbon as
 * smooth meshes) plus dots for baby's breath and dust. URL ?particles = the original all-dot look.
 */
export default function Bouquet({ uniforms, density = 1, onStats }) {
  const particles = new URLSearchParams(window.location.search).has('particles')
  const parts = useMemo(() => {
    const dotMat = (vertexShader) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: dotFragment, alphaToCoverage: true, transparent: false })
    const solidMat = (vertexShader) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: meshFragment, side: THREE.DoubleSide, defines: { MESH: '' } })
    const dust = buildDust()
    const dustPart = {
      geometry: geometryFrom({ position: dust.position, seed: dust.seed }, dust.seed.length),
      material: new THREE.ShaderMaterial({ uniforms, vertexShader: dustVertex, fragmentShader: dustFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    }

    if (particles) {
      const roses = buildRoses(density)
      const foliage = buildFoliage(density)
      onStats?.({ roses: roses.count, perRose: roses.perRose, foliage: foliage.count, dust: dust.seed.length })
      return {
        points: [
          { geometry: geometryFrom(foliage.attributes, foliage.count), material: dotMat(foliageVertex) },
          { geometry: geometryFrom(roses.attributes, roses.count), material: dotMat(roseVertex) },
        ],
        meshes: [],
        dust: dustPart,
      }
    }

    const roses = buildRoseMesh()
    const foliage = buildFoliageMesh()
    onStats?.({ roses: roses.count, foliage: foliage.mesh.count + foliage.points.count, dust: dust.seed.length })
    return {
      meshes: [
        { geometry: geometryFrom(foliage.mesh.attributes, foliage.mesh.count, foliage.mesh.index), material: solidMat(foliageVertex) },
        { geometry: geometryFrom(roses.attributes, roses.count, roses.index), material: solidMat(roseVertex) },
      ],
      points: [{ geometry: geometryFrom(foliage.points.attributes, foliage.points.count), material: dotMat(foliageVertex) }],
      dust: dustPart,
    }
  }, [uniforms, density, particles])

  return (
    <group>
      {parts.meshes.map((m, i) => <mesh key={`m${i}`} geometry={m.geometry} material={m.material} frustumCulled={false} />)}
      {parts.points.map((m, i) => <points key={`p${i}`} geometry={m.geometry} material={m.material} frustumCulled={false} />)}
      <points geometry={parts.dust.geometry} material={parts.dust.material} frustumCulled={false} renderOrder={5} />
    </group>
  )
}

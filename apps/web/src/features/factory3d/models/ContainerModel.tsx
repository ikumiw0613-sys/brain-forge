import type { ContainerVisualStatus } from '../adapters/factoryRenderAdapter'
import type { SharedMaterialSet } from './sharedMaterials'

function getContainerLedMaterial(status: ContainerVisualStatus, materials: SharedMaterialSet) {
  switch (status) {
    case 'weighing':
    case 'processing':
      return materials.cyanEmissive
    case 'outbound':
    case 'inbound':
      return materials.greenEmissive
    case 'queued':
    case 'sorting':
    case 'mining':
      return materials.amberEmissive
  }
}

/**
 * Precision industrial cargo container 3D model.
 * Uniform outer dimensions and neutral armor plating strictly preserve private ore weight secrecy
 * while adding cast-steel corner bumpers, embossed side ribs, cyan-steel reinforcement plates,
 * pallet skids, lifting lugs, and restrained status LEDs.
 */
export function ContainerModel({
  status,
  materials,
  scale = 1,
}: {
  status: ContainerVisualStatus
  materials: SharedMaterialSet
  scale?: number
}) {
  const led = getContainerLedMaterial(status, materials)
  return (
    <group scale={scale}>
      {/* Industrial steel skid pallet base */}
      <mesh position={[0, 0.04, 0]} material={materials.containerTrim} castShadow receiveShadow>
        <boxGeometry args={[0.62, 0.08, 0.62]} />
      </mesh>
      {/* Main embossed metallic crate hull */}
      <mesh position={[0, 0.3, 0]} material={materials.containerBody} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.44, 0.56]} />
      </mesh>
      {/* Side reinforced cyan-steel armor plates (reference container aesthetic) */}
      <mesh position={[0, 0.3, 0.285]} material={materials.containerAccentPlate}>
        <boxGeometry args={[0.38, 0.26, 0.025]} />
      </mesh>
      <mesh position={[0, 0.3, -0.285]} material={materials.containerAccentPlate}>
        <boxGeometry args={[0.38, 0.26, 0.025]} />
      </mesh>
      <mesh position={[0.285, 0.3, 0]} material={materials.containerAccentPlate}>
        <boxGeometry args={[0.025, 0.26, 0.38]} />
      </mesh>
      <mesh position={[-0.285, 0.3, 0]} material={materials.containerAccentPlate}>
        <boxGeometry args={[0.025, 0.26, 0.38]} />
      </mesh>
      {/* Four cast-steel corner reinforcement posts */}
      {([-0.26, 0.26] as const).map(cx =>
        ([-0.26, 0.26] as const).map(cz => (
          <mesh key={`${cx},${cz}`} position={[cx, 0.3, cz]} material={materials.containerTrim} castShadow>
            <boxGeometry args={[0.09, 0.5, 0.09]} />
          </mesh>
        )),
      )}
      {/* Copper-orange lower structural lock collar */}
      <mesh position={[0, 0.13, 0]} material={materials.orangeFrame}>
        <boxGeometry args={[0.6, 0.045, 0.6]} />
      </mesh>
      {/* Chamfered top lid + protective frame rails + lifting lugs */}
      <mesh position={[0, 0.54, 0]} material={materials.containerTop} castShadow>
        <boxGeometry args={[0.5, 0.06, 0.5]} />
      </mesh>
      <mesh position={[0, 0.58, 0]} material={materials.containerTrim}>
        <boxGeometry args={[0.42, 0.03, 0.06]} />
      </mesh>
      <mesh position={[0, 0.58, 0]} material={materials.containerTrim}>
        <boxGeometry args={[0.06, 0.03, 0.42]} />
      </mesh>
      {/* Side & top status indicator LED strips (paired with position & badge) */}
      <mesh position={[0, 0.45, 0.292]} material={led}>
        <boxGeometry args={[0.24, 0.055, 0.025]} />
      </mesh>
      <mesh position={[0, 0.45, -0.292]} material={led}>
        <boxGeometry args={[0.24, 0.055, 0.025]} />
      </mesh>
      <mesh position={[0, 0.59, 0]} material={led}>
        <boxGeometry args={[0.14, 0.025, 0.14]} />
      </mesh>
    </group>
  )
}

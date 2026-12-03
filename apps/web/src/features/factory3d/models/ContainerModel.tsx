import type { ContainerVisualStatus } from '../adapters/factoryRenderAdapter'
import { PALETTE } from './sharedMaterials'
import type { SharedMaterialSet } from './sharedMaterials'

function getContainerLedMaterial(status: ContainerVisualStatus, materials: SharedMaterialSet) {
  switch (status) {
    case 'weighing':
      return materials.cyanEmissive
    case 'outbound':
    case 'inbound':
      return materials.greenEmissive
    case 'queued':
    case 'sorting':
      return materials.amberEmissive
    case 'processing':
      return materials.cyanEmissive
  }
}

/**
 * Industrial container 3D model. Uniform dimensions and body material ensure
 * private ore weights can never be inferred visually before weigh(i).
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
      {/* Main metallic crate body */}
      <mesh position={[0, 0.28, 0]} material={materials.containerBody} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.44, 0.56]} />
      </mesh>
      {/* Top beveled lid panel */}
      <mesh position={[0, 0.52, 0]} material={materials.containerTop} castShadow>
        <boxGeometry args={[0.48, 0.06, 0.48]} />
      </mesh>
      {/* Base skid pallet */}
      <mesh position={[0, 0.04, 0]} material={materials.containerTrim} castShadow>
        <boxGeometry args={[0.6, 0.08, 0.6]} />
      </mesh>
      {/* Four corner reinforcement posts */}
      {([-0.26, 0.26] as const).map(cx =>
        ([-0.26, 0.26] as const).map(cz => (
          <mesh key={`${cx},${cz}`} position={[cx, 0.28, cz]} material={materials.containerTrim} castShadow>
            <boxGeometry args={[0.08, 0.48, 0.08]} />
          </mesh>
        )),
      )}
      {/* Orange industrial reinforcement band */}
      <mesh position={[0, 0.14, 0]} material={materials.orangeFrame}>
        <boxGeometry args={[0.59, 0.05, 0.59]} />
      </mesh>
      {/* Side status indicator LED strip (non-color-only: paired with position & label) */}
      <mesh position={[0, 0.39, 0.29]} material={led}>
        <boxGeometry args={[0.24, 0.06, 0.03]} />
      </mesh>
      <mesh position={[0, 0.39, -0.29]} material={led}>
        <boxGeometry args={[0.24, 0.06, 0.03]} />
      </mesh>
      {/* Top status beacon dot */}
      <mesh position={[0, 0.56, 0]}>
        <boxGeometry args={[0.14, 0.03, 0.14]} />
        <meshStandardMaterial
          color={status === 'queued' ? PALETTE.amberGlow : status === 'outbound' ? PALETTE.greenGlow : PALETTE.cyanGlow}
          emissive={status === 'queued' ? PALETTE.amberGlow : status === 'outbound' ? PALETTE.greenGlow : PALETTE.cyanGlow}
          emissiveIntensity={0.85}
        />
      </mesh>
    </group>
  )
}

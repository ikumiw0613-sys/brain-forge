import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import type { SharedMaterialSet } from './sharedMaterials'

export function SortingStationModel({
  equipment,
  materials,
  selected,
}: {
  equipment: EquipmentRenderState
  materials: SharedMaterialSet
  selected: boolean
}) {
  const diverterRef = useRef<THREE.Mesh>(null)
  const lampMaterial = equipment.state === 'active' ? materials.cyanEmissive
    : equipment.state === 'error' ? materials.errorEmissive
      : equipment.state === 'complete' ? materials.greenEmissive
        : materials.waitingLamp

  useFrame((state) => {
    if (!diverterRef.current) return
    if (equipment.state === 'active') {
      diverterRef.current.position.x = Math.sin(state.clock.elapsedTime * 5.2) * 0.65
    } else {
      diverterRef.current.position.x = 0
    }
  })

  return (
    <group>
      {/* Main white-grey sorting hall chassis */}
      <mesh position={[0, 1.0, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.2, 1.8, 3.1]} />
      </mesh>
      {/* Intake hopper silo on west side */}
      <mesh position={[-1.35, 2.25, 0.35]} material={materials.shellMid} castShadow>
        <boxGeometry args={[1.35, 1.1, 1.6]} />
      </mesh>
      <mesh position={[-1.35, 2.9, 0.35]} material={materials.metalDark} castShadow>
        <boxGeometry args={[1.1, 0.25, 1.35]} />
      </mesh>
      {/* Orange reinforcement ribs */}
      {([-1.95, 0, 1.95] as const).map(rx => (
        <mesh key={rx} position={[rx, 1.05, 0]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[0.14, 1.95, 3.22]} />
        </mesh>
      ))}
      {/* Automated sorting diverter bridge (animated during sorting.py execution) */}
      <mesh position={[0.45, 2.1, -0.35]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[2.1, 0.22, 0.32]} />
      </mesh>
      <mesh ref={diverterRef} position={[0.45, 2.28, -0.35]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[0.45, 0.32, 0.48]} />
      </mesh>
      {/* North discharge port aligned to sorting-to-warehouse conveyor */}
      <mesh position={[0, 0.82, -1.62]} material={materials.metalDark} castShadow>
        <boxGeometry args={[1.25, 1.05, 0.34]} />
      </mesh>
      <mesh position={[0, 1.36, -1.72]} material={lampMaterial}>
        <boxGeometry args={[0.92, 0.12, 0.08]} />
      </mesh>
      {/* Side pipes & motor housing */}
      <mesh position={[2.2, 0.72, 0.5]} rotation={[0, 0, Math.PI / 2]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.26, 0.26, 0.5, 12]} />
      </mesh>
      {/* Status tower beacon */}
      <mesh position={[1.55, 2.45, 0.95]} material={materials.metalDark} castShadow>
        <cylinderGeometry args={[0.1, 0.12, 1.0, 10]} />
      </mesh>
      <mesh position={[1.55, 3.0, 0.95]} material={lampMaterial}>
        <cylinderGeometry args={[0.16, 0.16, 0.24, 12]} />
      </mesh>
      {selected && (
        <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.cyanEmissive}>
          <ringGeometry args={[2.7, 2.9, 32]} />
        </mesh>
      )}
    </group>
  )
}

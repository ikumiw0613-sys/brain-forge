import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import type { SharedMaterialSet } from './sharedMaterials'

export function ShippingGateModel({
  equipment,
  gateOpenness,
  materials,
  selected,
}: {
  equipment: EquipmentRenderState
  gateOpenness: number
  materials: SharedMaterialSet
  selected: boolean
}) {
  const shutterARef = useRef<THREE.Mesh>(null)
  const shutterBRef = useRef<THREE.Mesh>(null)
  const lampMaterial = gateOpenness > 0 ? materials.greenEmissive
    : equipment.state === 'active' ? materials.cyanEmissive : materials.waitingLamp

  useFrame((_, delta) => {
    const targetY = 1.02 + gateOpenness * 1.05
    const factor = Math.min(1, delta * 10)
    if (shutterARef.current) shutterARef.current.position.y += (targetY - shutterARef.current.position.y) * factor
    if (shutterBRef.current) shutterBRef.current.position.y += (targetY - shutterBRef.current.position.y) * factor
  })

  return (
    <group>
      {/* Main outbound logistics terminal hull */}
      <mesh position={[0.25, 1.85, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.4, 3.4, 5.1]} />
      </mesh>
      {/* Stepped roof ventilation & communications deck */}
      <mesh position={[0.4, 3.78, 0]} material={materials.shellMid} castShadow>
        <boxGeometry args={[3.4, 0.55, 4.1]} />
      </mesh>
      {/* Side reinforcement pillars */}
      {([-2.3, 0, 2.3] as const).map(pz => (
        <mesh key={pz} position={[-1.95, 1.9, pz]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[0.36, 3.55, 0.32]} />
        </mesh>
      ))}
      <mesh position={[-1.95, 3.62, 0]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[0.38, 0.2, 5.2]} />
      </mesh>

      {/* Dual west intake bays aligned with Line A (z=+1.3) and Line B (z=-1.3) conveyors */}
      {([1.3, -1.3] as const).map((bayZ, idx) => (
        <group key={bayZ} position={[-1.95, 0, bayZ]}>
          {/* Dark interior recess */}
          <mesh position={[-0.02, 1.08, 0]} material={materials.metalDark}>
            <boxGeometry args={[0.3, 1.55, 1.55]} />
          </mesh>
          {/* Animated vertical shutter gate */}
          <mesh
            ref={idx === 0 ? shutterARef : shutterBRef}
            position={[-0.12, 1.02, 0]}
            material={materials.metalFrame}
            castShadow
          >
            <boxGeometry args={[0.14, 1.38, 1.42]} />
          </mesh>
          {/* Overhead gate status light bar */}
          <mesh position={[-0.16, 2.02, 0]} material={lampMaterial}>
            <boxGeometry args={[0.1, 0.14, 1.25]} />
          </mesh>
        </group>
      ))}

      {/* Outbound loading dock apron & parked transport truck on east side */}
      <group position={[3.35, 0, 0.4]}>
        {/* Trailer */}
        <mesh position={[0, 1.05, 0]} material={materials.shellLight} castShadow receiveShadow>
          <boxGeometry args={[1.55, 1.35, 2.8]} />
        </mesh>
        <mesh position={[0, 1.15, 0]} material={materials.orangeFrame}>
          <boxGeometry args={[1.6, 0.16, 2.75]} />
        </mesh>
        {/* Cab */}
        <mesh position={[0, 0.85, 1.9]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[1.42, 1.0, 0.95]} />
        </mesh>
        <mesh position={[0, 1.02, 2.38]} material={materials.glassDark}>
          <boxGeometry args={[1.22, 0.42, 0.06]} />
        </mesh>
        {/* Wheels */}
        {([-0.72, 0.72] as const).map(wx =>
          ([-0.9, 0.7, 1.95] as const).map(wz => (
            <mesh key={`${wx},${wz}`} position={[wx, 0.28, wz]} rotation={[0, 0, Math.PI / 2]} material={materials.metalDark}>
              <cylinderGeometry args={[0.28, 0.28, 0.18, 10]} />
            </mesh>
          )),
        )}
      </group>

      {selected && (
        <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.cyanEmissive}>
          <ringGeometry args={[3.7, 3.92, 36]} />
        </mesh>
      )}
    </group>
  )
}

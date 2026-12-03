import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import type { SharedMaterialSet } from './sharedMaterials'

export function AnalysisLabModel({
  equipment,
  materials,
  selected,
}: {
  equipment: EquipmentRenderState
  materials: SharedMaterialSet
  selected: boolean
}) {
  return (
    <group>
      {/* Main modern industrial telemetry lab */}
      <mesh position={[0, 1.2, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.6, 2.2, 3.4]} />
      </mesh>
      {/* Elevated compute core with cooling louvers */}
      <mesh position={[-0.75, 2.65, -0.25]} material={materials.shellMid} castShadow>
        <boxGeometry args={[2.5, 0.9, 2.3]} />
      </mesh>
      {([-1.6, -1.1, -0.6, -0.1, 0.4] as const).map(fx => (
        <mesh key={fx} position={[fx, 2.65, 0.92]} material={materials.metalFrame}>
          <boxGeometry args={[0.14, 0.72, 0.1]} />
        </mesh>
      ))}
      {/* Cyan telemetry strip windows */}
      <mesh position={[0.45, 1.45, 1.72]} material={materials.cyanEmissive}>
        <boxGeometry args={[3.1, 0.44, 0.08]} />
      </mesh>
      <mesh position={[0.45, 1.45, -1.72]} material={materials.cyanEmissive}>
        <boxGeometry args={[2.6, 0.34, 0.08]} />
      </mesh>
      {/* Roof antenna mast */}
      <mesh position={[1.45, 3.0, -0.75]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.08, 0.14, 1.85, 8]} />
      </mesh>
      <mesh position={[1.45, 3.95, -0.75]} material={materials.cyanEmissive}>
        <sphereGeometry args={[0.14, 10, 10]} />
      </mesh>
      {/* Orange structural entrance awning */}
      <mesh position={[-1.45, 1.85, 1.78]} material={materials.orangeFrame}>
        <boxGeometry args={[1.15, 0.14, 0.3]} />
      </mesh>
      {selected && (
        <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.cyanEmissive}>
          <ringGeometry args={[3.0, 3.2, 32]} />
        </mesh>
      )}
      {equipment.state === 'error' && (
        <mesh position={[1.45, 3.5, 0.9]} material={materials.errorEmissive}>
          <boxGeometry args={[0.3, 0.3, 0.3]} />
        </mesh>
      )}
    </group>
  )
}

export function LogisticsLockedModel({
  materials,
  selected,
}: {
  materials: SharedMaterialSet
  selected: boolean
}) {
  return (
    <group>
      {/* Locked low-saturation industrial warehouse hall */}
      <mesh position={[0, 1.1, 0]} material={materials.lockedMetal} castShadow receiveShadow>
        <boxGeometry args={[4.5, 2.0, 3.8]} />
      </mesh>
      <mesh position={[0, 2.55, -0.25]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[2.6, 1.1, 2.2]} />
      </mesh>
      {/* Closed security shutter */}
      <mesh position={[0, 0.9, -1.94]} material={materials.metalDark}>
        <boxGeometry args={[2.1, 1.4, 0.12]} />
      </mesh>
      {/* Front barricade indicating locked / future expansion */}
      <group position={[0, 0.36, 2.15]}>
        <mesh material={materials.orangeFrame} castShadow>
          <boxGeometry args={[3.6, 0.16, 0.12]} />
        </mesh>
        {([-1.4, 0, 1.4] as const).map(bx => (
          <mesh key={bx} position={[bx, -0.1, 0]} material={materials.metalDark} castShadow>
            <boxGeometry args={[0.16, 0.55, 0.16]} />
          </mesh>
        ))}
      </group>
      {selected && (
        <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.amberEmissive}>
          <ringGeometry args={[3.1, 3.3, 32]} />
        </mesh>
      )}
    </group>
  )
}

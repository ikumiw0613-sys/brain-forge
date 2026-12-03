import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import type { SharedMaterialSet } from './sharedMaterials'

/**
 * Primary heavy industrial manufacturing line unit (Line A & Line B).
 * Inspired by the reference image's white/light-grey multi-tier enclosures
 * framed with industrial orange structural ribs, cooling cylinders, and cyan ports.
 */
export function ManufacturingLineModel({
  equipment,
  running,
  justInstalled = false,
  materials,
  selected,
}: {
  equipment: EquipmentRenderState
  running: boolean
  justInstalled?: boolean
  materials: SharedMaterialSet
  selected: boolean
}) {
  const pressHeadRef = useRef<THREE.Group>(null)
  const rotorRef = useRef<THREE.Mesh>(null)
  const isProducing = equipment.installed && equipment.state === 'active' && running
  const progress = Math.max(0, Math.min(1, equipment.progressRatio ?? 0))

  useFrame((state, delta) => {
    if (!equipment.installed) return
    if (pressHeadRef.current) {
      if (isProducing) {
        pressHeadRef.current.position.y = 1.68 + Math.sin(state.clock.elapsedTime * 7.5) * 0.24
      } else {
        pressHeadRef.current.position.y = 1.92
      }
    }
    if (rotorRef.current && isProducing) {
      rotorRef.current.rotation.y += Math.min(delta, 0.1) * 5.0
    }
  })

  if (!equipment.installed) {
    // Uninstalled Line B reservation pad: clear visual distinction before 500 Cr upgrade
    return (
      <group>
        <mesh position={[0, 0.14, 0]} material={materials.lockedMetal} receiveShadow>
          <boxGeometry args={[4.9, 0.08, 3.4]} />
        </mesh>
        {/* Corner construction bollards with orange caps */}
        {([-2.25, 2.25] as const).map(cx =>
          ([-1.5, 1.5] as const).map(cz => (
            <group key={`${cx},${cz}`} position={[cx, 0.48, cz]}>
              <mesh material={materials.metalFrame} castShadow>
                <cylinderGeometry args={[0.1, 0.12, 0.65, 8]} />
              </mesh>
              <mesh position={[0, 0.36, 0]} material={materials.orangeFrame}>
                <cylinderGeometry args={[0.11, 0.11, 0.12, 8]} />
              </mesh>
            </group>
          )),
        )}
        {/* Perimeter outline beams */}
        <mesh position={[0, 0.2, 1.55]} material={materials.orangeFrame}>
          <boxGeometry args={[4.4, 0.06, 0.08]} />
        </mesh>
        <mesh position={[0, 0.2, -1.55]} material={materials.orangeFrame}>
          <boxGeometry args={[4.4, 0.06, 0.08]} />
        </mesh>
        {selected && (
          <mesh position={[0, 0.18, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.cyanEmissive}>
            <ringGeometry args={[3.1, 3.3, 32]} />
          </mesh>
        )}
      </group>
    )
  }

  const lampMaterial = equipment.state === 'active' ? materials.cyanEmissive
    : equipment.state === 'complete' ? materials.greenEmissive
      : equipment.state === 'paused' ? materials.amberEmissive
        : equipment.state === 'error' ? materials.errorEmissive
          : materials.waitingLamp

  return (
    <group>
      {/* Heavy armored lower base chassis */}
      <mesh position={[0, 0.42, 0]} material={materials.metalFrame} castShadow receiveShadow>
        <boxGeometry args={[5.1, 0.6, 3.5]} />
      </mesh>

      {/* Main lower processing bay side walls (front & back), open west/east for conveyor pass-through */}
      <mesh position={[0, 1.48, -1.35]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.85, 1.65, 0.72]} />
      </mesh>
      <mesh position={[0, 1.48, 1.35]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.85, 1.65, 0.72]} />
      </mesh>

      {/* Upper signature tower enclosure (white-grey shell with orange border frames) */}
      <mesh position={[-0.35, 3.22, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[3.5, 1.95, 2.95]} />
      </mesh>
      {/* Recessed dark industrial cylinder bay visible on the front face (reference silhouette) */}
      <mesh position={[-0.35, 2.95, 1.45]} material={materials.metalDark}>
        <boxGeometry args={[2.55, 1.15, 0.14]} />
      </mesh>
      {([-1.2, -0.65, -0.1, 0.45] as const).map(cx => (
        <mesh key={cx} position={[cx, 2.95, 1.44]} material={materials.metalFrame} castShadow>
          <cylinderGeometry args={[0.16, 0.16, 1.05, 10]} />
        </mesh>
      ))}

      {/* Signature industrial orange reinforcement corner rails */}
      {([-2.12, 1.42] as const).map(rx => (
        <group key={rx}>
          <mesh position={[rx, 3.22, 1.5]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.14, 2.02, 0.14]} />
          </mesh>
          <mesh position={[rx, 3.22, -1.5]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.14, 2.02, 0.14]} />
          </mesh>
        </group>
      ))}
      <mesh position={[-0.35, 4.22, 1.5]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[3.68, 0.14, 0.14]} />
      </mesh>
      <mesh position={[-0.35, 4.22, -1.5]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[3.68, 0.14, 0.14]} />
      </mesh>

      {/* Translucent top inspection canopy & exhaust stacks */}
      <mesh position={[-0.35, 4.32, 0]} material={materials.glassDark}>
        <boxGeometry args={[2.8, 0.18, 2.3]} />
      </mesh>
      <mesh position={[1.75, 2.85, -0.85]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.24, 0.28, 2.5, 12]} />
      </mesh>
      <mesh position={[1.75, 4.15, -0.85]} material={materials.metalDark}>
        <cylinderGeometry args={[0.28, 0.24, 0.18, 12]} />
      </mesh>
      {/* Side cooling unit & vertical radiator pipes on east side */}
      <mesh position={[1.85, 2.15, 0.65]} material={materials.shellMid} castShadow>
        <boxGeometry args={[1.15, 1.45, 1.2]} />
      </mesh>
      <mesh ref={rotorRef} position={[1.85, 2.94, 0.65]} material={materials.metalDark} castShadow>
        <boxGeometry args={[0.78, 0.1, 0.16]} />
      </mesh>

      {/* Internal moving press/processing head synced to PROCESSING + running */}
      <group ref={pressHeadRef} position={[0, 1.92, 0]}>
        <mesh material={materials.metalDark} castShadow>
          <boxGeometry args={[1.55, 0.32, 1.45]} />
        </mesh>
        <mesh position={[0, -0.2, 0]} material={isProducing ? materials.cyanEmissive : materials.metalFrame}>
          <boxGeometry args={[1.25, 0.08, 1.05]} />
        </mesh>
      </group>

      {/* West intake & East output luminous industrial ports */}
      <mesh position={[-2.58, 0.92, 0]} material={materials.metalDark} castShadow>
        <boxGeometry args={[0.28, 1.05, 1.35]} />
      </mesh>
      <mesh position={[-2.7, 1.48, 0]} material={materials.cyanEmissive}>
        <boxGeometry args={[0.08, 0.12, 0.98]} />
      </mesh>
      <mesh position={[2.58, 0.92, 0]} material={materials.metalDark} castShadow>
        <boxGeometry args={[0.28, 1.05, 1.35]} />
      </mesh>
      <mesh position={[2.7, 1.48, 0]} material={equipment.state === 'complete' ? materials.greenEmissive : lampMaterial}>
        <boxGeometry args={[0.08, 0.12, 0.98]} />
      </mesh>

      {/* Physical 3D progress gauge bar mounted along the front facade */}
      <mesh position={[0, 0.92, 1.74]} material={materials.metalDark}>
        <boxGeometry args={[3.4, 0.2, 0.08]} />
      </mesh>
      {progress > 0 && (
        <mesh position={[-1.65 + (3.3 * progress) / 2, 0.92, 1.78]} material={lampMaterial}>
          <boxGeometry args={[Math.max(0.08, 3.3 * progress), 0.12, 0.06]} />
        </mesh>
      )}

      {/* Roof status beacon */}
      <mesh position={[1.15, 4.42, 1.05]} material={lampMaterial}>
        <boxGeometry args={[0.42, 0.22, 0.42]} />
      </mesh>

      {(selected || justInstalled) && (
        <mesh position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} material={justInstalled ? materials.greenEmissive : materials.cyanEmissive}>
          <ringGeometry args={[3.2, 3.45, 36]} />
        </mesh>
      )}
    </group>
  )
}

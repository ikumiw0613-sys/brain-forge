import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mapWarehouseSlotLocalPosition } from '../adapters/coordinateMapper'
import type { EquipmentRenderState, WarehouseSlotVisual, WarehouseSlotVisualState } from '../adapters/factoryRenderAdapter'
import { PALETTE } from './sharedMaterials'
import type { SharedMaterialSet } from './sharedMaterials'

const SLOT_COLORS: Readonly<Record<WarehouseSlotVisualState, string>> = {
  // Uniform neutral steel for all unmeasured candidate slots so weights can never be inferred visually
  candidate: '#C5CDD2',
  measuring: PALETTE.cyanGlow,
  'measured-qualifies': PALETTE.greenGlow,
  'measured-below': '#C99754',
  excluded: '#7B848B',
  delivered: '#57E39A',
}

export function WarehouseModel({
  equipment,
  capacity,
  slots,
  materials,
  selected,
}: {
  equipment: EquipmentRenderState
  capacity: number
  slots: readonly WarehouseSlotVisual[]
  materials: SharedMaterialSet
  selected: boolean
}) {
  const instancedRef = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const color = useMemo(() => new THREE.Color(), [])

  const boxScale: [number, number, number] = capacity <= 16
    ? [0.46, 0.38, 0.46]
    : capacity <= 64
      ? [0.44, 0.36, 0.44]
      : [0.28, 0.28, 0.36]

  const measuringSlot = slots.find(slot => slot.state === 'measuring')
  const measuringPos = measuringSlot ? mapWarehouseSlotLocalPosition(measuringSlot.index, capacity) : null

  useEffect(() => {
    const mesh = instancedRef.current
    if (!mesh) return
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      const [lx, ly, lz] = mapWarehouseSlotLocalPosition(slot.index, capacity)
      dummy.position.set(lx, ly, lz)
      dummy.scale.set(boxScale[0], boxScale[1], boxScale[2])
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      color.set(SLOT_COLORS[slot.state])
      mesh.setColorAt(i, color)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [slots, capacity, boxScale, dummy, color])

  const rackHeight = capacity >= 256 ? 3.2 : capacity >= 64 ? 2.45 : 1.75
  const statusLamp = equipment.state === 'active' ? materials.cyanEmissive
    : equipment.state === 'error' ? materials.errorEmissive
      : materials.waitingLamp

  return (
    <group>
      {/* Concrete raised warehouse floor slab */}
      <mesh position={[0, 0.2, 0]} material={materials.shellMid} castShadow receiveShadow>
        <boxGeometry args={[6.6, 0.24, 5.2]} />
      </mesh>

      {/* Open-frame structural corner columns & roof beams so all containers remain clearly visible */}
      {([-3.15, 0, 3.15] as const).map(cx =>
        ([-2.4, 2.4] as const).map(cz => (
          <mesh key={`${cx},${cz}`} position={[cx, rackHeight / 2 + 0.25, cz]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.22, rackHeight, 0.22]} />
          </mesh>
        )),
      )}
      {/* Top longitudinal trusses with orange reinforcement accents */}
      {([-2.4, 2.4] as const).map(cz => (
        <group key={cz} position={[0, rackHeight + 0.26, cz]}>
          <mesh material={materials.shellWhite} castShadow>
            <boxGeometry args={[6.6, 0.28, 0.34]} />
          </mesh>
          <mesh position={[0, 0.16, 0]} material={materials.orangeFrame}>
            <boxGeometry args={[6.5, 0.08, 0.22]} />
          </mesh>
        </group>
      ))}
      {/* Cross beams & overhead picker gantry */}
      {([-3.15, 3.15] as const).map(cx => (
        <mesh key={cx} position={[cx, rackHeight + 0.26, 0]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[0.28, 0.24, 5.0]} />
        </mesh>
      ))}

      {/* Back solid industrial wall panel (north side) for silhouette depth */}
      <mesh position={[0, rackHeight / 2 + 0.2, -2.56]} material={materials.shellLight} castShadow receiveShadow>
        <boxGeometry args={[6.5, rackHeight, 0.16]} />
      </mesh>
      {/* Expansion header signage module when upgraded to 64 or 256 */}
      {capacity >= 64 && (
        <mesh position={[-1.4, rackHeight + 0.52, -2.3]} material={materials.shellWhite} castShadow>
          <boxGeometry args={[2.2, 0.45, 0.55]} />
        </mesh>
      )}
      {capacity >= 256 && (
        <mesh position={[1.4, rackHeight + 0.56, -2.3]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[2.2, 0.52, 0.55]} />
        </mesh>
      )}

      {/* South intake port (from sorting) & East discharge port (to shared scale) */}
      <mesh position={[0, 0.78, 2.58]} material={materials.metalDark} castShadow>
        <boxGeometry args={[1.3, 1.0, 0.28]} />
      </mesh>
      <mesh position={[3.3, 0.78, 0]} material={materials.metalDark} castShadow>
        <boxGeometry args={[0.28, 1.0, 1.3]} />
      </mesh>
      <mesh position={[3.42, 1.32, 0]} material={statusLamp}>
        <boxGeometry args={[0.08, 0.12, 0.96]} />
      </mesh>

      {/* InstancedMesh for exact 1-to-1 warehouse slot containers (16 / 64 / 256) */}
      <instancedMesh
        key={capacity}
        ref={instancedRef}
        args={[undefined, undefined, Math.max(1, slots.length)]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.44} metalness={0.28} />
      </instancedMesh>

      {/* Overhead gantry crane aligns over the currently weighed slot when active */}
      <group position={[measuringPos ? measuringPos[0] : 0, rackHeight + 0.18, 0]}>
        <mesh material={materials.orangeFrame} castShadow>
          <boxGeometry args={[0.3, 0.22, 4.7]} />
        </mesh>
        {measuringPos && (
          <group position={[0, -0.18, measuringPos[2]]}>
            <mesh material={materials.metalDark}>
              <boxGeometry args={[0.42, 0.24, 0.42]} />
            </mesh>
            <mesh position={[0, -(rackHeight - measuringPos[1]) / 2, 0]} material={materials.cyanEmissive}>
              <cylinderGeometry args={[0.04, 0.04, Math.max(0.2, rackHeight - measuringPos[1]), 8]} />
            </mesh>
          </group>
        )}
      </group>

      {selected && (
        <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.cyanEmissive}>
          <ringGeometry args={[4.1, 4.3, 36]} />
        </mesh>
      )}
    </group>
  )
}

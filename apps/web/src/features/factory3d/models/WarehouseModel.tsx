import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { advanceAnimationPhase, lerp } from '../adapters/animationMapper'
import { mapWarehouseSlotLocalPosition } from '../adapters/coordinateMapper'
import type { EquipmentRenderState, WarehouseSlotVisual, WarehouseSlotVisualState } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import {
  CoolingFinTower,
  FlangedPipe,
  GroundContactShadow,
  MaintenanceHatch,
  MotorUnit,
  PortHood,
  StackLight,
  UnitSignPlate,
} from './detailPrimitives'
import { PALETTE } from './sharedMaterials'
import type { SharedMaterialSet } from './sharedMaterials'

const SLOT_COLORS: Readonly<Record<WarehouseSlotVisualState, string>> = {
  // Uniform neutral industrial steel for all unmeasured candidates so private weights can never be inferred
  candidate: '#C5CDD2',
  measuring: PALETTE.cyanGlow,
  'measured-qualifies': PALETTE.greenGlow,
  'measured-below': '#CE964D',
  excluded: '#6D767E',
  delivered: '#53E396',
}

/**
 * Automated High-Bay Parts Warehouse (WH-01).
 * Synchronized visual animations:
 * - Smoothly gliding double-girder overhead crane tracking the exact weighed slot (freezes on pause)
 * - Pulsing optical picker hoist & cyan lock frame over active search target
 * - Emerald beacon frame highlighting the confirmed delivered part slot
 * - East discharge port illumination synced to outbound part dispatch
 */
export function WarehouseModel({
  equipment,
  capacity,
  slots,
  running,
  speed,
  dispatching,
  resetFlag,
  materials,
  selected,
  hovered,
}: {
  equipment: EquipmentRenderState
  capacity: number
  slots: readonly WarehouseSlotVisual[]
  running: boolean
  speed: ConveyorSpeed
  dispatching: boolean
  resetFlag: boolean
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  const instancedRef = useRef<THREE.InstancedMesh>(null)
  const bridgeRef = useRef<THREE.Group>(null)
  const trolleyRef = useRef<THREE.Group>(null)
  const targetRingRef = useRef<THREE.Mesh>(null)
  const phaseRef = useRef(0)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const color = useMemo(() => new THREE.Color(), [])

  const boxScale: readonly [number, number, number] = capacity <= 16
    ? [0.48, 0.38, 0.48]
    : capacity <= 64
      ? [0.45, 0.36, 0.45]
      : [0.29, 0.28, 0.36]

  const measuringSlot = slots.find(slot => slot.state === 'measuring')
  const measuringPos = measuringSlot ? mapWarehouseSlotLocalPosition(measuringSlot.index, capacity) : null
  const deliveredSlot = slots.find(slot => slot.state === 'delivered')
  const deliveredPos = deliveredSlot ? mapWarehouseSlotLocalPosition(deliveredSlot.index, capacity) : null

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

  useEffect(() => {
    if (!resetFlag) return
    phaseRef.current = 0
    if (bridgeRef.current) bridgeRef.current.position.x = 0
    if (trolleyRef.current) trolleyRef.current.position.z = 0
  }, [resetFlag])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    // Strictly freeze crane glide & pulse when simulation is paused
    if (!running) return

    const targetX = measuringPos ? measuringPos[0] : (deliveredPos ? deliveredPos[0] : 0)
    const targetZ = measuringPos ? measuringPos[2] : (deliveredPos ? deliveredPos[2] : 0)
    const glideFactor = Math.min(1, dt * 11 * speed)
    if (bridgeRef.current) {
      bridgeRef.current.position.x = lerp(bridgeRef.current.position.x, targetX, glideFactor)
    }
    if (trolleyRef.current) {
      trolleyRef.current.position.z = lerp(trolleyRef.current.position.z, targetZ, glideFactor)
    }
    if (measuringPos) {
      phaseRef.current = advanceAnimationPhase(phaseRef.current, dt, true, speed)
      if (targetRingRef.current) {
        const s = 1 + Math.sin(phaseRef.current * 9) * 0.08
        targetRingRef.current.scale.set(s, 1, s)
      }
    }
  })

  const rackHeight = capacity >= 256 ? 3.25 : capacity >= 64 ? 2.48 : 1.82
  const statusLamp = equipment.state === 'active' ? materials.cyanEmissive
    : equipment.state === 'error' ? materials.errorEmissive
      : materials.waitingLamp
  const dischargeLamp = dispatching ? materials.greenEmissive : statusLamp

  const shelfRowsZ: readonly number[] = capacity <= 16
    ? [-1.25, 0.85]
    : capacity <= 64
      ? [-1.8, -0.65, 0.5, 1.65]
      : [-1.85, -0.65, 0.55, 1.75]
  const shelfLevelsY: readonly number[] = capacity <= 16
    ? [0.34]
    : capacity <= 64
      ? [0.34, 1.19]
      : [0.26, 0.82, 1.38, 1.94]

  return (
    <group>
      <GroundContactShadow width={7.6} depth={6.3} y={0.025} materials={materials} />

      {/* Heavy beveled concrete warehouse deck slab */}
      <mesh position={[0, 0.16, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[6.82, 0.2, 5.42]} />
      </mesh>
      <mesh position={[0, 0.29, 0]} material={materials.shellMid} castShadow receiveShadow>
        <boxGeometry args={[6.62, 0.1, 5.22]} />
      </mesh>

      {/* Industrial steel rack runner beams beneath warehouse slots */}
      {shelfRowsZ.map(rz =>
        shelfLevelsY.map(ry => (
          <mesh key={`${rz},${ry}`} position={[0, ry, rz]} material={materials.metalFrame} receiveShadow>
            <boxGeometry args={[5.92, 0.06, 0.22]} />
          </mesh>
        )),
      )}

      {/* Heavy structural steel corner & mid H-columns */}
      {([-3.18, -1.06, 1.06, 3.18] as const).map(cx =>
        ([-2.44, 2.44] as const).map(cz => (
          <group key={`${cx},${cz}`} position={[cx, 0, cz]}>
            <mesh position={[0, rackHeight / 2 + 0.26, 0]} material={materials.metalFrame} castShadow>
              <boxGeometry args={[0.22, rackHeight, 0.22]} />
            </mesh>
            <mesh position={[0, 0.36, 0]} material={materials.metalDark}>
              <boxGeometry args={[0.34, 0.12, 0.34]} />
            </mesh>
            <mesh position={[0, rackHeight + 0.12, 0]} material={materials.orangeDark}>
              <boxGeometry args={[0.28, 0.18, 0.28]} />
            </mesh>
          </group>
        )),
      )}

      {/* Longitudinal crane runway girders with anodized copper-orange cap rails */}
      {([-2.44, 2.44] as const).map(cz => (
        <group key={cz} position={[0, rackHeight + 0.32, cz]}>
          <mesh material={materials.shellWhite} castShadow>
            <boxGeometry args={[6.66, 0.3, 0.36]} />
          </mesh>
          <mesh position={[0, 0.18, 0]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[6.62, 0.1, 0.26]} />
          </mesh>
          <mesh position={[0, 0.25, cz > 0 ? -0.06 : 0.06]} material={materials.chromeSteel}>
            <boxGeometry args={[6.4, 0.05, 0.06]} />
          </mesh>
        </group>
      ))}

      {/* End cross-truss beams */}
      {([-3.18, 3.18] as const).map(cx => (
        <mesh key={cx} position={[cx, rackHeight + 0.32, 0]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[0.28, 0.26, 5.05]} />
        </mesh>
      ))}

      {/* Armored rear (north) industrial wall with partial roof canopy & cooling equipment */}
      <mesh position={[0, rackHeight / 2 + 0.24, -2.58]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[6.62, rackHeight, 0.22]} />
      </mesh>
      <mesh position={[0, rackHeight + 0.44, -2.18]} material={materials.shellLight} castShadow>
        <boxGeometry args={[6.66, 0.16, 1.02]} />
      </mesh>
      <mesh position={[-3.28, rackHeight * 0.45 + 0.24, -1.1]} material={materials.shellLight} castShadow receiveShadow>
        <boxGeometry args={[0.2, rackHeight * 0.88, 2.8]} />
      </mesh>
      <MaintenanceHatch position={[-3.4, 0.96, -1.2]} rotationY={-Math.PI / 2} width={0.74} height={0.94} materials={materials} />
      <CoolingFinTower position={[-2.48, rackHeight + 0.52, -2.2]} width={0.92} height={0.95} depth={0.78} materials={materials} />
      <FlangedPipe position={[2.68, rackHeight + 0.52, -2.28]} height={0.95} radius={0.12} withCap materials={materials} />
      <MotorUnit position={[-2.92, 0.34, 1.85]} rotationY={0} scale={0.72} materials={materials} />

      {/* Expansion upgrade mechanical modules for 64 / 256 capacities */}
      {capacity >= 64 && (
        <group position={[-0.75, rackHeight + 0.72, -2.22]}>
          <mesh material={materials.shellWhite} castShadow>
            <boxGeometry args={[2.1, 0.52, 0.72]} />
          </mesh>
          <mesh position={[0, 0, 0.38]} material={materials.coolerFins}>
            <boxGeometry args={[1.65, 0.34, 0.06]} />
          </mesh>
        </group>
      )}
      {capacity >= 256 && (
        <group position={[1.42, rackHeight + 0.76, -2.22]}>
          <mesh material={materials.orangeFrame} castShadow>
            <boxGeometry args={[1.95, 0.58, 0.72]} />
          </mesh>
          <mesh position={[0, 0.34, 0]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[1.55, 0.14, 0.54]} />
          </mesh>
        </group>
      )}

      {/* Stenciled unit plate & status tower beacon on front-east corner */}
      <UnitSignPlate code="WH-01" position={[2.12, rackHeight + 0.32, 2.64]} width={1.06} height={0.34} materials={materials} />
      <StackLight position={[3.18, rackHeight + 0.48, 2.44]} poleHeight={0.55} activeMaterial={statusLamp} materials={materials} />

      {/* Seamless hooded south intake port (from Sorting) & east discharge port (to Scale) */}
      <PortHood
        position={[0, 0.36, 2.58]}
        rotationY={0}
        width={1.36}
        height={1.12}
        depth={0.38}
        lampMaterial={materials.orangeFrame}
        materials={materials}
      />
      <PortHood
        position={[3.32, 0.36, 0]}
        rotationY={Math.PI / 2}
        width={1.36}
        height={1.12}
        depth={0.38}
        lampMaterial={dischargeLamp}
        materials={materials}
      />

      {/* InstancedMesh for exact 1-to-1 embossed industrial warehouse crates (16 / 64 / 256) */}
      <instancedMesh
        key={capacity}
        ref={instancedRef}
        args={[undefined, undefined, Math.max(1, slots.length)]}
        material={materials.warehouseSlotMaterial}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>

      {/* Emerald highlight collar on confirmed delivered slot */}
      {deliveredPos && (
        <mesh position={[deliveredPos[0], deliveredPos[1] + boxScale[1] * 0.55, deliveredPos[2]]} material={materials.greenEmissive}>
          <boxGeometry args={[boxScale[0] + 0.12, 0.06, boxScale[2] + 0.12]} />
        </mesh>
      )}

      {/* Smoothly gliding double-girder overhead picker gantry */}
      <group ref={bridgeRef} position={[0, rackHeight + 0.42, 0]}>
        <mesh position={[-0.14, 0, 0]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[0.14, 0.22, 4.86]} />
        </mesh>
        <mesh position={[0.14, 0, 0]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[0.14, 0.22, 4.86]} />
        </mesh>
        {([-2.38, 2.38] as const).map(ez => (
          <mesh key={ez} position={[0, -0.02, ez]} material={materials.metalDark} castShadow>
            <boxGeometry args={[0.56, 0.24, 0.28]} />
          </mesh>
        ))}
        {/* Smoothly gliding motorized picker trolley carriage */}
        <group ref={trolleyRef} position={[0, -0.14, 0]}>
          <mesh material={materials.metalDark} castShadow>
            <boxGeometry args={[0.54, 0.24, 0.56]} />
          </mesh>
          <mesh position={[0, 0.14, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.chromeSteel}>
            <cylinderGeometry args={[0.09, 0.09, 0.42, 10]} />
          </mesh>
          {measuringPos && (
            <group>
              <mesh position={[0, -(rackHeight - measuringPos[1] + 0.12) / 2, 0]} material={materials.cyanEmissive}>
                <cylinderGeometry args={[0.045, 0.045, Math.max(0.2, rackHeight - measuringPos[1] + 0.12), 8]} />
              </mesh>
              <mesh
                ref={targetRingRef}
                position={[0, -(rackHeight - measuringPos[1]), 0]}
                material={materials.cyanEmissive}
              >
                <boxGeometry args={[boxScale[0] + 0.14, 0.07, boxScale[2] + 0.14]} />
              </mesh>
            </group>
          )}
        </group>
      </group>

      {(selected || hovered) && (
        <mesh
          position={[0, 0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[4.15, selected ? 4.38 : 4.28, 40]} />
        </mesh>
      )}
    </group>
  )
}

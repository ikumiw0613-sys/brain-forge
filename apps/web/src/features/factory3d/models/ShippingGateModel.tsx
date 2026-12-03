import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import type { LineId } from '../../../factory/runtime/factorySimulation'
import { lerp } from '../adapters/animationMapper'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import {
  CoolingFinTower,
  FlangedPipe,
  GroundContactShadow,
  MaintenanceHatch,
  PowerCableRun,
  StackLight,
  UnitSignPlate,
} from './detailPrimitives'
import type { SharedMaterialSet } from './sharedMaterials'

/**
 * Outbound Dispatch & Shipping Terminal (SH-01).
 * Synchronized mechanical animations:
 * - Per-line motorized ribbed shutters (Bay A opens for Line A shipments, Bay B for Line B)
 * - Twin rooftop HVAC exhaust fans spinning smoothly while factory runs (scaled by `speed`, frozen on pause)
 * - Active emerald loading bay beacon when a shipment gate opens
 */
export function ShippingGateModel({
  equipment,
  gateOpenness,
  lastShipmentLineId,
  running,
  speed,
  resetFlag,
  materials,
  selected,
  hovered,
}: {
  equipment: EquipmentRenderState
  gateOpenness: number
  lastShipmentLineId: LineId | null
  running: boolean
  speed: ConveyorSpeed
  resetFlag: boolean
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  const shutterARef = useRef<THREE.Mesh>(null)
  const shutterBRef = useRef<THREE.Mesh>(null)
  const fanARef = useRef<THREE.Group>(null)
  const fanBRef = useRef<THREE.Group>(null)

  const openA = gateOpenness > 0 && (lastShipmentLineId === 'A' || lastShipmentLineId === null) ? gateOpenness : 0
  const openB = gateOpenness > 0 && lastShipmentLineId === 'B' ? gateOpenness : 0

  const lampA = openA > 0 ? materials.greenEmissive : equipment.state === 'active' ? materials.cyanEmissive : materials.waitingLamp
  const lampB = openB > 0 ? materials.greenEmissive : equipment.state === 'active' ? materials.cyanEmissive : materials.waitingLamp
  const stackLamp = gateOpenness > 0 ? materials.greenEmissive
    : equipment.state === 'active' ? materials.cyanEmissive : materials.waitingLamp

  useEffect(() => {
    if (!resetFlag) return
    if (shutterARef.current) shutterARef.current.position.y = 1.06
    if (shutterBRef.current) shutterBRef.current.position.y = 1.06
  }, [resetFlag])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    // Strictly freeze shutters & rooftop fans when paused
    if (!running) return

    const factor = Math.min(1, dt * 10 * speed)
    if (shutterARef.current) {
      shutterARef.current.position.y = lerp(shutterARef.current.position.y, 1.06 + openA * 1.04, factor)
    }
    if (shutterBRef.current) {
      shutterBRef.current.position.y = lerp(shutterBRef.current.position.y, 1.06 + openB * 1.04, factor)
    }
    if (fanARef.current) fanARef.current.rotation.y += dt * 4.4 * speed
    if (fanBRef.current) fanBRef.current.rotation.y -= dt * 4.4 * speed
  })

  return (
    <group>
      <GroundContactShadow width={6.8} depth={6.4} y={0.025} materials={materials} />

      {/* Heavy dark armored terminal foundation plinth */}
      <mesh position={[0.22, 0.24, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[4.76, 0.32, 5.42]} />
      </mesh>
      <mesh position={[0.22, 0.44, 0]} material={materials.metalFrame} castShadow receiveShadow>
        <boxGeometry args={[4.58, 0.14, 5.26]} />
      </mesh>

      {/* Main panelled warm-white terminal hull */}
      <mesh position={[0.26, 2.02, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.38, 3.04, 5.06]} />
      </mesh>

      {/* Architectural mid-belt recessed steel channel & upper fascia */}
      <mesh position={[0.26, 2.52, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[4.48, 0.2, 5.16]} />
      </mesh>
      <mesh position={[0.32, 3.02, 2.56]} material={materials.coolerFins}>
        <boxGeometry args={[3.4, 0.56, 0.08]} />
      </mesh>
      <mesh position={[0.32, 3.02, -2.56]} material={materials.coolerFins}>
        <boxGeometry args={[3.4, 0.56, 0.08]} />
      </mesh>
      <MaintenanceHatch position={[-0.78, 1.38, 2.55]} width={0.84} height={1.06} materials={materials} />
      <UnitSignPlate code="SH-01" position={[1.18, 1.98, 2.56]} width={1.08} height={0.38} materials={materials} />
      <PowerCableRun position={[0.45, 0.3, 2.74]} rotationY={Math.PI / 2} length={3.6} materials={materials} />

      {/* Heavy structural steel corner & bay pilasters */}
      {([-2.38, 0, 2.38] as const).map(pz => (
        <mesh key={`w-${pz}`} position={[-1.94, 2.0, pz]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[0.38, 3.22, 0.34]} />
        </mesh>
      ))}
      {([-2.42, 2.42] as const).map(pz => (
        <mesh key={`e-${pz}`} position={[2.46, 2.0, pz]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[0.32, 3.22, 0.32]} />
        </mesh>
      ))}
      <mesh position={[-1.96, 3.58, 0]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[0.42, 0.22, 5.26]} />
      </mesh>
      <mesh position={[0.26, 3.58, 2.58]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[4.58, 0.18, 0.2]} />
      </mesh>
      <mesh position={[0.26, 3.58, -2.58]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[4.58, 0.18, 0.2]} />
      </mesh>
      <mesh position={[-2.32, 2.46, 0]} material={materials.shellLight} castShadow>
        <boxGeometry args={[0.72, 0.18, 4.96]} />
      </mesh>

      {/* Stepped mechanical roof deck, twin HVAC chiller towers with rotating exhaust fans */}
      <mesh position={[0.34, 3.74, 0]} material={materials.shellMid} castShadow receiveShadow>
        <boxGeometry args={[3.72, 0.38, 4.38]} />
      </mesh>
      <CoolingFinTower position={[-0.45, 3.92, -1.15]} width={1.2} height={0.96} depth={1.15} materials={materials} />
      <group ref={fanARef} position={[-0.45, 4.95, -1.15]}>
        <mesh material={materials.metalDark}>
          <boxGeometry args={[0.68, 0.04, 0.12]} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]} material={materials.metalDark}>
          <boxGeometry args={[0.68, 0.04, 0.12]} />
        </mesh>
      </group>
      <CoolingFinTower position={[-0.45, 3.92, 0.45]} width={1.2} height={0.96} depth={1.15} materials={materials} />
      <group ref={fanBRef} position={[-0.45, 4.95, 0.45]}>
        <mesh material={materials.metalDark}>
          <boxGeometry args={[0.68, 0.04, 0.12]} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]} material={materials.metalDark}>
          <boxGeometry args={[0.68, 0.04, 0.12]} />
        </mesh>
      </group>
      <FlangedPipe position={[1.45, 3.92, -1.42]} height={1.1} radius={0.14} withCap materials={materials} />
      <FlangedPipe position={[1.85, 3.92, -1.42]} height={0.85} radius={0.1} withCap materials={materials} />
      <StackLight position={[-1.94, 3.7, 2.25]} poleHeight={0.58} activeMaterial={stackLamp} materials={materials} />
      <mesh position={[1.45, 4.55, 1.35]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.05, 0.08, 1.35, 8]} />
      </mesh>
      <mesh position={[1.45, 5.26, 1.35]} material={stackLamp}>
        <sphereGeometry args={[0.09, 8, 8]} />
      </mesh>

      {/* Dual armored west intake bays aligned with Line A (z=+1.3) and Line B (z=-1.3) conveyors */}
      {([1.3, -1.3] as const).map((bayZ, idx) => (
        <group key={bayZ} position={[-1.96, 0, bayZ]}>
          <mesh position={[-0.02, 1.12, 0]} material={materials.metalDark}>
            <boxGeometry args={[0.36, 1.62, 1.62]} />
          </mesh>
          <mesh
            ref={idx === 0 ? shutterARef : shutterBRef}
            position={[-0.14, 1.06, 0]}
            material={materials.ribbedShutter}
            castShadow
          >
            <boxGeometry args={[0.14, 1.44, 1.46]} />
          </mesh>
          <mesh position={[-0.22, 0.9, -0.84]} material={materials.orangeDark}>
            <boxGeometry args={[0.14, 1.35, 0.14]} />
          </mesh>
          <mesh position={[-0.22, 0.9, 0.84]} material={materials.orangeDark}>
            <boxGeometry args={[0.14, 1.35, 0.14]} />
          </mesh>
          <mesh position={[-0.2, 2.08, 0]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.24, 0.28, 1.72]} />
          </mesh>
          <mesh position={[-0.33, 2.06, 0]} material={idx === 0 ? lampA : lampB}>
            <boxGeometry args={[0.06, 0.12, 1.34]} />
          </mesh>
        </group>
      ))}

      {/* East loading dock bridge bumper & shipment indicator light */}
      <mesh position={[2.48, 1.12, 0.4]} material={materials.ribbedDark}>
        <boxGeometry args={[0.16, 1.56, 2.2]} />
      </mesh>
      <mesh position={[2.52, 2.02, 0.4]} material={gateOpenness > 0 ? materials.greenEmissive : materials.waitingLamp}>
        <boxGeometry args={[0.08, 0.14, 1.8]} />
      </mesh>
      <mesh position={[2.6, 0.42, 0.4]} material={materials.warningStripe}>
        <boxGeometry args={[0.38, 0.08, 2.4]} />
      </mesh>

      {/* Detailed parked industrial outbound transport truck at east dock */}
      <group position={[3.42, 0, 0.4]}>
        <GroundContactShadow width={2.3} depth={4.8} y={0.02} materials={materials} />
        <mesh position={[0, 0.44, 0.4]} material={materials.metalDark} castShadow>
          <boxGeometry args={[1.38, 0.22, 3.85]} />
        </mesh>
        <mesh position={[0, 1.2, -0.15]} material={materials.shellWhite} castShadow receiveShadow>
          <boxGeometry args={[1.64, 1.36, 2.9]} />
        </mesh>
        <mesh position={[0, 1.24, -0.15]} material={materials.orangeFrame}>
          <boxGeometry args={[1.69, 0.18, 2.86]} />
        </mesh>
        <mesh position={[0, 1.92, -0.15]} material={materials.shellMid} castShadow>
          <boxGeometry args={[1.48, 0.12, 2.68]} />
        </mesh>
        <mesh position={[0, 0.96, 1.88]} material={materials.coolerSlate} castShadow receiveShadow>
          <boxGeometry args={[1.48, 1.06, 1.02]} />
        </mesh>
        <mesh position={[0, 1.54, 1.76]} material={materials.shellLight} castShadow>
          <boxGeometry args={[1.36, 0.18, 0.78]} />
        </mesh>
        <mesh position={[0, 1.12, 2.41]} material={materials.glassDark}>
          <boxGeometry args={[1.28, 0.44, 0.06]} />
        </mesh>
        <mesh position={[0, 0.66, 2.41]} material={materials.ribbedDark}>
          <boxGeometry args={[1.05, 0.34, 0.07]} />
        </mesh>
        {([-0.54, 0.54] as const).map(hx => (
          <mesh
            key={hx}
            position={[hx, 0.62, 2.42]}
            material={gateOpenness > 0 ? materials.greenEmissive : materials.amberEmissive}
          >
            <boxGeometry args={[0.18, 0.1, 0.05]} />
          </mesh>
        ))}
        {([-0.78, 0.78] as const).map(wx =>
          ([-1.05, -0.32, 0.72, 1.98] as const).map(wz => (
            <group key={`${wx},${wz}`} position={[wx, 0.3, wz]} rotation={[0, 0, Math.PI / 2]}>
              <mesh material={materials.cableRubber} castShadow>
                <cylinderGeometry args={[0.3, 0.3, 0.2, 12]} />
              </mesh>
              <mesh material={materials.chromeSteel}>
                <cylinderGeometry args={[0.14, 0.14, 0.22, 8]} />
              </mesh>
            </group>
          )),
        )}
      </group>

      {(selected || hovered) && (
        <mesh
          position={[0, 0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[3.78, selected ? 4.02 : 3.92, 40]} />
        </mesh>
      )}
    </group>
  )
}

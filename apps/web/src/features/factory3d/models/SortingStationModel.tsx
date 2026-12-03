import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { advanceAnimationPhase, lerp } from '../adapters/animationMapper'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import {
  FlangedPipe,
  GroundContactShadow,
  MaintenanceHatch,
  MotorUnit,
  PortHood,
  PowerCableRun,
  StackLight,
  UnitSignPlate,
} from './detailPrimitives'
import type { SharedMaterialSet } from './sharedMaterials'

/**
 * Raw Material Intake & Automated Sorting Station (SR-01).
 * Mechanical animations strictly driven by `equipment.state === 'active'` & `speed`:
 * - Spinning intake feed auger inside the west hopper funnel
 * - Oscillating overhead linear sorting diverter carriage & pusher rod
 * - Opening north discharge flap during sorting dispatch
 * - Rotating east drive motor coupling
 */
export function SortingStationModel({
  equipment,
  speed,
  resetFlag,
  materials,
  selected,
  hovered,
}: {
  equipment: EquipmentRenderState
  speed: ConveyorSpeed
  resetFlag: boolean
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  const diverterRef = useRef<THREE.Group>(null)
  const augerRef = useRef<THREE.Group>(null)
  const motorShaftRef = useRef<THREE.Mesh>(null)
  const dischargeGateRef = useRef<THREE.Mesh>(null)
  const phaseRef = useRef(0)

  const isSorting = equipment.state === 'active'
  const lampMaterial = isSorting ? materials.cyanEmissive
    : equipment.state === 'error' ? materials.errorEmissive
      : equipment.state === 'complete' ? materials.greenEmissive
        : materials.waitingLamp

  useEffect(() => {
    if (!resetFlag) return
    phaseRef.current = 0
    if (diverterRef.current) diverterRef.current.position.x = 0.45
    if (dischargeGateRef.current) dischargeGateRef.current.position.y = 0.88
  }, [resetFlag])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    if (isSorting) {
      phaseRef.current = advanceAnimationPhase(phaseRef.current, dt, true, speed)
      if (diverterRef.current) {
        diverterRef.current.position.x = 0.45 + Math.sin(phaseRef.current * 5.2) * 0.62
      }
      if (augerRef.current) {
        augerRef.current.rotation.y += dt * 4.2 * speed
      }
      if (motorShaftRef.current) {
        motorShaftRef.current.rotation.x += dt * 7.5 * speed
      }
    }
    if (dischargeGateRef.current) {
      const targetY = isSorting ? 1.24 : 0.88
      dischargeGateRef.current.position.y = lerp(dischargeGateRef.current.position.y, targetY, Math.min(1, dt * 8))
    }
  })

  return (
    <group>
      <GroundContactShadow width={5.2} depth={4.2} y={0.025} materials={materials} />

      {/* Stepped dark industrial foundation plinth */}
      <mesh position={[0, 0.22, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[4.52, 0.28, 3.44]} />
      </mesh>
      <mesh position={[0, 0.4, 0]} material={materials.metalFrame} castShadow receiveShadow>
        <boxGeometry args={[4.34, 0.14, 3.28]} />
      </mesh>

      {/* Main panelled sorting hall chassis */}
      <mesh position={[0, 1.24, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.18, 1.62, 3.08]} />
      </mesh>

      {/* Signature copper-orange structural reinforcement arches */}
      {([-1.94, 0, 1.94] as const).map(rx => (
        <group key={rx} position={[rx, 0, 0]}>
          <mesh position={[0, 1.26, 1.56]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.16, 1.72, 0.14]} />
          </mesh>
          <mesh position={[0, 1.26, -1.56]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.16, 1.72, 0.14]} />
          </mesh>
          <mesh position={[0, 2.08, 0]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.16, 0.14, 3.24]} />
          </mesh>
        </group>
      ))}

      {/* Recessed cooling vents, maintenance hatch & unit nameplate on south facade */}
      <mesh position={[-1.0, 1.24, 1.56]} material={materials.coolerFins}>
        <boxGeometry args={[1.38, 0.78, 0.06]} />
      </mesh>
      <MaintenanceHatch position={[1.0, 1.06, 1.56]} width={0.82} height={0.94} materials={materials} />
      <UnitSignPlate code="SR-01" position={[1.0, 1.78, 1.58]} width={0.92} height={0.32} materials={materials} />
      <PowerCableRun position={[0, 0.26, 1.78]} rotationY={Math.PI / 2} length={3.2} materials={materials} />

      {/* West raw-material intake hopper silo with animated internal feed auger */}
      <group position={[-1.32, 2.05, 0.26]}>
        <mesh position={[0, 0.34, 0]} material={materials.shellMid} castShadow receiveShadow>
          <boxGeometry args={[1.44, 0.72, 1.68]} />
        </mesh>
        <mesh position={[0, 0.9, 0]} rotation={[0, Math.PI / 4, 0]} material={materials.coolerSlate} castShadow>
          <cylinderGeometry args={[0.88, 0.56, 0.56, 4]} />
        </mesh>
        <mesh position={[0, 1.2, 0]} material={materials.metalDark} castShadow>
          <boxGeometry args={[1.22, 0.12, 1.22]} />
        </mesh>
        {/* Spinning intake feed auger rotor visible inside hopper mouth */}
        <group ref={augerRef} position={[0, 1.27, 0]}>
          <mesh material={materials.chromeSteel}>
            <cylinderGeometry args={[0.1, 0.1, 0.14, 8]} />
          </mesh>
          <mesh material={isSorting ? materials.orangeFrame : materials.metalFrame}>
            <boxGeometry args={[0.88, 0.06, 0.14]} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]} material={isSorting ? materials.orangeFrame : materials.metalFrame}>
            <boxGeometry args={[0.88, 0.06, 0.14]} />
          </mesh>
        </group>
        {([-0.68, 0.68] as const).map(hx =>
          ([-0.8, 0.8] as const).map(hz => (
            <mesh key={`${hx},${hz}`} position={[hx, 0.36, hz]} material={materials.metalFrame} castShadow>
              <boxGeometry args={[0.12, 0.76, 0.12]} />
            </mesh>
          )),
        )}
      </group>

      {/* Pneumatic transfer pipes linking hopper to diverter zone */}
      <FlangedPipe position={[-0.45, 2.05, 0.82]} height={0.92} radius={0.11} materials={materials} />
      <mesh position={[-0.86, 2.94, 0.82]} rotation={[0, 0, Math.PI / 2]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.1, 0.1, 0.86, 8]} />
      </mesh>
      <FlangedPipe position={[1.55, 2.05, -0.92]} height={0.78} radius={0.11} withCap materials={materials} />

      {/* Automated overhead linear sorting diverter rail & sliding actuator carriage */}
      <group position={[0.45, 2.2, -0.35]}>
        <mesh material={materials.metalFrame} castShadow>
          <boxGeometry args={[2.16, 0.18, 0.34]} />
        </mesh>
        <mesh position={[0, 0.12, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.chromeSteel}>
          <cylinderGeometry args={[0.045, 0.045, 2.06, 8]} />
        </mesh>
        {([-1.05, 1.05] as const).map(ex => (
          <mesh key={ex} position={[ex, 0.12, 0]} material={materials.metalDark} castShadow>
            <boxGeometry args={[0.14, 0.36, 0.42]} />
          </mesh>
        ))}
      </group>
      <group ref={diverterRef} position={[0.45, 2.38, -0.35]}>
        <mesh material={materials.orangeFrame} castShadow>
          <boxGeometry args={[0.48, 0.3, 0.5]} />
        </mesh>
        <mesh position={[0, 0.18, 0]} material={lampMaterial}>
          <boxGeometry args={[0.32, 0.06, 0.24]} />
        </mesh>
      </group>

      {/* Seamless hooded north discharge port + animated discharge flap */}
      <PortHood
        position={[0, 0.38, -1.62]}
        rotationY={Math.PI}
        width={1.34}
        height={1.12}
        depth={0.38}
        lampMaterial={lampMaterial}
        materials={materials}
      />
      <mesh ref={dischargeGateRef} position={[0, 0.88, -1.78]} material={materials.ribbedShutter}>
        <boxGeometry args={[1.06, 0.62, 0.06]} />
      </mesh>

      {/* East-side electric drive motor + spinning shaft + rooftop 3-tier status tower */}
      <MotorUnit position={[2.28, 0.38, 0.35]} rotationY={Math.PI} scale={0.92} materials={materials} />
      <mesh ref={motorShaftRef} position={[2.56, 0.62, 0.35]} material={materials.chromeSteel}>
        <boxGeometry args={[0.05, 0.2, 0.05]} />
      </mesh>
      <StackLight position={[1.65, 2.08, 1.05]} poleHeight={0.68} activeMaterial={lampMaterial} materials={materials} />

      {(selected || hovered) && (
        <mesh
          position={[0, 0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[2.75, selected ? 2.96 : 2.88, 36]} />
        </mesh>
      )}
    </group>
  )
}

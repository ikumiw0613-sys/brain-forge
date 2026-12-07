import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { advanceAnimationPhase } from '../adapters/animationMapper'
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
 * Automated Raw Material Mining Rig (MN-01).
 * Mechanical animations strictly follow authoritative runtime state (`running` && `equipment.state === 'active'`):
 * - Rotating vertical extractor auger & bore bit
 * - Reciprocating drill drive head collar
 * - Rotating drive motor shaft
 * - Status stack light (cyan = mining, amber = full stop, neutral = idle/paused)
 */
export function MinerModel({
  equipment,
  running,
  speed,
  resetFlag,
  materials,
  selected,
  hovered,
}: {
  equipment: EquipmentRenderState
  running: boolean
  speed: ConveyorSpeed
  resetFlag: boolean
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  const drillBitRef = useRef<THREE.Group>(null)
  const driveHeadRef = useRef<THREE.Group>(null)
  const motorShaftRef = useRef<THREE.Mesh>(null)
  const phaseRef = useRef(0)

  const isMining = running && equipment.state === 'active'
  const isFull = equipment.warning !== null
  const lampMaterial = isMining
    ? materials.cyanEmissive
    : isFull
      ? materials.amberEmissive
      : equipment.state === 'error'
        ? materials.errorEmissive
        : materials.waitingLamp

  useEffect(() => {
    if (!resetFlag) return
    phaseRef.current = 0
    if (driveHeadRef.current) driveHeadRef.current.position.y = 2.05
  }, [resetFlag])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    if (!isMining) return
    phaseRef.current = advanceAnimationPhase(phaseRef.current, dt, true, speed)
    if (drillBitRef.current) {
      drillBitRef.current.rotation.y += dt * 6.5 * speed
    }
    if (driveHeadRef.current) {
      driveHeadRef.current.position.y = 2.05 + Math.sin(phaseRef.current * 4.2) * 0.24
    }
    if (motorShaftRef.current) {
      motorShaftRef.current.rotation.x += dt * 7.2 * speed
    }
  })

  return (
    <group>
      <GroundContactShadow width={4.6} depth={4.1} y={0.025} materials={materials} />

      {/* Stepped heavy industrial mining plinth */}
      <mesh position={[0, 0.2, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[3.88, 0.26, 3.36]} />
      </mesh>
      <mesh position={[0, 0.37, 0]} material={materials.metalFrame} castShadow receiveShadow>
        <boxGeometry args={[3.68, 0.14, 3.16]} />
      </mesh>

      {/* Borehole collar pit under the west drill derrick */}
      <mesh position={[-0.78, 0.45, 0]} material={materials.metalDark} receiveShadow>
        <cylinderGeometry args={[0.88, 0.96, 0.12, 16]} />
      </mesh>
      <mesh position={[-0.78, 0.52, 0]} material={materials.orangeDark}>
        <cylinderGeometry args={[0.72, 0.78, 0.06, 16]} />
      </mesh>

      {/* East ore sorting/crusher housing feeding directly into the warehouse conveyor */}
      <mesh position={[0.82, 1.18, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[1.95, 1.54, 2.76]} />
      </mesh>
      <mesh position={[0.82, 1.98, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[2.04, 0.14, 2.86]} />
      </mesh>

      {/* Signature copper-orange structural ribs on crusher bay */}
      {([-0.06, 1.66] as const).map(rx => (
        <group key={rx} position={[rx, 0, 0]}>
          <mesh position={[0, 1.2, 1.4]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.16, 1.62, 0.14]} />
          </mesh>
          <mesh position={[0, 1.2, -1.4]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.16, 1.62, 0.14]} />
          </mesh>
        </group>
      ))}

      {/* Four-post open industrial extractor derrick tower on west side */}
      {([-1.5, -0.06] as const).map(dx =>
        ([-1.15, 1.15] as const).map(dz => (
          <mesh key={`${dx},${dz}`} position={[dx, 1.88, dz]} material={materials.orangeFrame} castShadow>
            <boxGeometry args={[0.18, 2.9, 0.18]} />
          </mesh>
        )),
      )}
      {/* Upper derrick crown frame & gantry crossbeams */}
      <mesh position={[-0.78, 3.3, 0]} material={materials.metalDark} castShadow>
        <boxGeometry args={[1.68, 0.22, 2.52]} />
      </mesh>
      <mesh position={[-0.78, 3.45, 0]} material={materials.orangeDark} castShadow>
        <boxGeometry args={[1.38, 0.12, 2.18]} />
      </mesh>

      {/* Animated reciprocating drill head carriage */}
      <group ref={driveHeadRef} position={[-0.78, 2.05, 0]}>
        <mesh material={materials.coolerSlate} castShadow>
          <boxGeometry args={[1.18, 0.44, 1.18]} />
        </mesh>
        <mesh position={[0, 0.24, 0]} material={materials.orangeFrame}>
          <boxGeometry args={[1.26, 0.1, 1.26]} />
        </mesh>
        <mesh position={[0, 0, 0.62]} material={lampMaterial}>
          <boxGeometry args={[0.56, 0.1, 0.05]} />
        </mesh>
      </group>

      {/* Animated rotating drill stem & spiral auger blades */}
      <group ref={drillBitRef} position={[-0.78, 1.55, 0]}>
        <mesh material={materials.chromeSteel} castShadow>
          <cylinderGeometry args={[0.15, 0.12, 2.35, 10]} />
        </mesh>
        {([-0.75, -0.35, 0.05, 0.45] as const).map((by, idx) => (
          <mesh
            key={by}
            position={[0, by, 0]}
            rotation={[0.22, (idx * Math.PI) / 3, 0]}
            material={isMining ? materials.orangeFrame : materials.metalFrame}
            castShadow
          >
            <boxGeometry args={[0.88, 0.08, 0.22]} />
          </mesh>
        ))}
      </group>

      {/* Ore transfer chute connecting derrick collar to east crusher housing */}
      <mesh position={[0.02, 1.25, 0]} rotation={[0, 0, -0.28]} material={materials.shellMid} castShadow>
        <boxGeometry args={[0.92, 0.46, 0.92]} />
      </mesh>

      {/* South facade nameplate, maintenance hatch, cooler vents & power cable */}
      <UnitSignPlate code="MN-01" position={[0.82, 1.66, 1.41]} width={0.92} height={0.32} materials={materials} />
      <MaintenanceHatch position={[0.82, 0.96, 1.4]} width={0.76} height={0.86} materials={materials} />
      <PowerCableRun position={[0.1, 0.24, 1.72]} rotationY={Math.PI / 2} length={3.0} materials={materials} />

      {/* Auxiliary vent pipes & north drive motor */}
      <FlangedPipe position={[0.35, 2.02, -0.95]} height={0.85} radius={0.11} withCap materials={materials} />
      <MotorUnit position={[0.82, 0.38, -1.62]} rotationY={Math.PI / 2} scale={0.86} materials={materials} />
      <mesh ref={motorShaftRef} position={[0.82, 0.6, -1.9]} material={materials.chromeSteel}>
        <boxGeometry args={[0.05, 0.18, 0.05]} />
      </mesh>

      {/* East hooded discharge port aligned directly with miner-to-warehouse conveyor */}
      <PortHood
        position={[1.88, 0.38, 0]}
        rotationY={Math.PI / 2}
        width={1.34}
        height={1.12}
        depth={0.38}
        lampMaterial={lampMaterial}
        materials={materials}
      />

      {/* Rooftop 3-tier industrial stack light */}
      <StackLight position={[1.45, 2.04, 0.96]} poleHeight={0.68} activeMaterial={lampMaterial} materials={materials} />

      {(selected || hovered) && (
        <mesh
          position={[0, 0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[2.55, selected ? 2.76 : 2.68, 36]} />
        </mesh>
      )}
    </group>
  )
}

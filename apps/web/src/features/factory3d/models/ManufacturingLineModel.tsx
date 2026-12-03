import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { advanceAnimationPhase, lerp } from '../adapters/animationMapper'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import {
  CoolingFinTower,
  FlangedPipe,
  GroundContactShadow,
  HydraulicCylinder,
  MaintenanceHatch,
  MotorUnit,
  PortHood,
  PowerCableRun,
  StackLight,
  UnitSignPlate,
} from './detailPrimitives'
import type { SharedMaterialSet } from './sharedMaterials'

const CYLINDER_OFFSETS = [-0.78, -0.26, 0.26, 0.78] as const

/**
 * Primary heavy industrial manufacturing tower (Line A & Line B).
 * Synchronized mechanical animations (scaled by `speed`, strictly frozen on pause):
 * - 4 staggered reciprocating process cylinders visible through the upper glass chamber
 * - Internal hydraulic press head & glowing forging light bar during PROCESSING
 * - Spinning rooftop cooling exhaust fan & east-side drive motor shaft
 * - Animated west intake & east output port shutters reacting to receipt & dispatch
 */
export function ManufacturingLineModel({
  equipment,
  running,
  speed,
  justInstalled = false,
  resetFlag,
  materials,
  selected,
  hovered,
}: {
  equipment: EquipmentRenderState
  running: boolean
  speed: ConveyorSpeed
  justInstalled?: boolean
  resetFlag: boolean
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  const pressHeadRef = useRef<THREE.Group>(null)
  const rotorRef = useRef<THREE.Group>(null)
  const motorShaftRef = useRef<THREE.Mesh>(null)
  const pistonRefs = useRef<Array<THREE.Group | null>>([])
  const intakeGateRef = useRef<THREE.Mesh>(null)
  const outputGateRef = useRef<THREE.Mesh>(null)
  const phaseRef = useRef(0)

  const isProducing = equipment.installed && equipment.state === 'active' && running
  const isReceiving = equipment.installed && equipment.statusLabel === '部品受取'
  const isShippingOut = equipment.installed && equipment.state === 'complete' && !isReceiving
  const progress = Math.max(0, Math.min(1, equipment.progressRatio ?? 0))
  const unitCode = equipment.id === 'factory-A' ? 'LN-A' : 'LN-B'

  useEffect(() => {
    if (!resetFlag) return
    phaseRef.current = 0
    if (pressHeadRef.current) pressHeadRef.current.position.y = 1.9
    for (const piston of pistonRefs.current) {
      if (piston) piston.position.y = 0.3
    }
    if (intakeGateRef.current) intakeGateRef.current.position.y = 0.9
    if (outputGateRef.current) outputGateRef.current.position.y = 0.9
  }, [resetFlag])

  useFrame((_, delta) => {
    if (!equipment.installed) return
    const dt = Math.min(delta, 0.1)
    // Strictly freeze all animation motion while simulation is paused
    if (!running) return

    if (isProducing) {
      phaseRef.current = advanceAnimationPhase(phaseRef.current, dt, true, speed)
      if (pressHeadRef.current) {
        pressHeadRef.current.position.y = 1.66 + Math.sin(phaseRef.current * 7.5) * 0.22
      }
      // 4 visible upper-chamber pistons reciprocating in staggered mechanical wave
      for (let i = 0; i < CYLINDER_OFFSETS.length; i++) {
        const piston = pistonRefs.current[i]
        if (piston) {
          piston.position.y = 0.3 + Math.sin(phaseRef.current * 6.4 + i * 1.15) * 0.18
        }
      }
      if (rotorRef.current) {
        rotorRef.current.rotation.y += dt * 5.8 * speed
      }
      if (motorShaftRef.current) {
        motorShaftRef.current.rotation.x += dt * 8.2 * speed
      }
    } else if (pressHeadRef.current) {
      pressHeadRef.current.position.y = lerp(pressHeadRef.current.position.y, 1.9, Math.min(1, dt * 6 * speed))
    }

    // Animated intake/output port shutters open on material receipt & dispatch
    const gateBlend = Math.min(1, dt * 10 * speed)
    if (intakeGateRef.current) {
      const targetInY = isReceiving || isProducing ? 1.32 : 0.9
      intakeGateRef.current.position.y = lerp(intakeGateRef.current.position.y, targetInY, gateBlend)
    }
    if (outputGateRef.current) {
      const targetOutY = isShippingOut ? 1.32 : 0.9
      outputGateRef.current.position.y = lerp(outputGateRef.current.position.y, targetOutY, gateBlend)
    }
  })

  if (!equipment.installed) {
    // Uninstalled Line B reservation pad: realistic construction foundation bay
    return (
      <group>
        <GroundContactShadow width={5.8} depth={4.2} y={0.02} materials={materials} />
        <mesh position={[0, 0.14, 0]} material={materials.lockedMetal} receiveShadow>
          <boxGeometry args={[5.05, 0.1, 3.5]} />
        </mesh>
        <mesh position={[0, 0.195, 0]} material={materials.metalDark} receiveShadow>
          <boxGeometry args={[4.45, 0.03, 2.9]} />
        </mesh>
        {([-1.75, 0, 1.75] as const).map(ax =>
          ([-1.05, 1.05] as const).map(az => (
            <mesh key={`${ax},${az}`} position={[ax, 0.22, az]} material={materials.metalFrame} receiveShadow>
              <boxGeometry args={[0.56, 0.04, 0.56]} />
            </mesh>
          )),
        )}
        <mesh position={[0, 0.2, 1.64]} material={materials.warningStripe} receiveShadow>
          <boxGeometry args={[4.85, 0.02, 0.18]} />
        </mesh>
        <mesh position={[0, 0.2, -1.64]} material={materials.warningStripe} receiveShadow>
          <boxGeometry args={[4.85, 0.02, 0.18]} />
        </mesh>
        {([-2.32, 2.32] as const).map(cx =>
          ([-1.56, 1.56] as const).map(cz => (
            <group key={`${cx},${cz}`} position={[cx, 0.5, cz]}>
              <mesh material={materials.metalDark} castShadow>
                <cylinderGeometry args={[0.09, 0.11, 0.68, 8]} />
              </mesh>
              <mesh position={[0, 0.22, 0]} material={materials.orangeFrame}>
                <cylinderGeometry args={[0.098, 0.098, 0.16, 8]} />
              </mesh>
              <mesh position={[0, 0.36, 0]} material={materials.metalFrame}>
                <cylinderGeometry args={[0.1, 0.1, 0.05, 8]} />
              </mesh>
            </group>
          )),
        )}
        <mesh position={[0, 0.56, 1.56]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[4.6, 0.06, 0.06]} />
        </mesh>
        <mesh position={[0, 0.56, -1.56]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[4.6, 0.06, 0.06]} />
        </mesh>
        <UnitSignPlate code="LN-B" position={[0, 0.48, 1.62]} width={0.92} height={0.32} materials={materials} />
        {(selected || hovered) && (
          <mesh
            position={[0, 0.24, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            material={selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
          >
            <ringGeometry args={[3.15, selected ? 3.35 : 3.27, 36]} />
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
      <GroundContactShadow width={6.1} depth={4.5} y={0.025} materials={materials} />

      {/* Heavy stepped armored lower chassis plinth */}
      <mesh position={[0, 0.3, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[5.2, 0.36, 3.62]} />
      </mesh>
      <mesh position={[0, 0.54, 0]} material={materials.metalFrame} castShadow receiveShadow>
        <boxGeometry args={[5.02, 0.22, 3.46]} />
      </mesh>
      {([-2.52, 2.52] as const).map(gx =>
        ([-1.72, 1.72] as const).map(gz => (
          <mesh key={`${gx},${gz}`} position={[gx, 0.38, gz]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.26, 0.44, 0.26]} />
          </mesh>
        )),
      )}

      {/* Lower side armored bay walls (front & back), open west/east for continuous conveyor tunnel */}
      <mesh position={[0, 1.48, -1.34]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.86, 1.68, 0.72]} />
      </mesh>
      <mesh position={[0, 1.48, 1.34]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.86, 1.68, 0.72]} />
      </mesh>
      <mesh position={[0, 0.68, 0]} material={materials.ribbedDark} receiveShadow>
        <boxGeometry args={[4.7, 0.1, 1.98]} />
      </mesh>
      <mesh position={[0, 2.28, 0]} material={materials.metalDark} castShadow>
        <boxGeometry args={[4.96, 0.22, 3.44]} />
      </mesh>
      {([-2.32, -0.82, 0.75, 2.32] as const).map(px => (
        <group key={px}>
          <mesh position={[px, 1.48, 1.72]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.16, 1.72, 0.1]} />
          </mesh>
          <mesh position={[px, 1.48, -1.72]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.16, 1.72, 0.1]} />
          </mesh>
        </group>
      ))}
      <mesh position={[-1.56, 1.54, 1.71]} material={isProducing ? materials.cyanEmissive : materials.glassDark}>
        <boxGeometry args={[1.1, 0.52, 0.05]} />
      </mesh>
      <MaintenanceHatch position={[1.54, 1.36, 1.71]} width={0.86} height={0.96} materials={materials} />
      <UnitSignPlate code={unitCode} position={[-1.56, 2.02, 1.73]} width={0.96} height={0.34} materials={materials} />
      <PowerCableRun position={[0, 0.24, 1.86]} rotationY={Math.PI / 2} length={4.2} materials={materials} />

      {/* === UPPER SIGNATURE TOWER ENCLOSURE === */}
      <group position={[-0.45, 2.38, 0]}>
        <mesh position={[0, 1.05, -1.06]} material={materials.shellWhite} castShadow receiveShadow>
          <boxGeometry args={[3.42, 2.04, 0.84]} />
        </mesh>
        <mesh position={[-1.42, 1.05, 0.15]} material={materials.shellWhite} castShadow receiveShadow>
          <boxGeometry args={[0.58, 2.04, 2.62]} />
        </mesh>
        <mesh position={[1.42, 1.05, 0.15]} material={materials.shellWhite} castShadow receiveShadow>
          <boxGeometry args={[0.58, 2.04, 2.62]} />
        </mesh>
        <mesh position={[0, 0.16, 0.45]} material={materials.metalDark} castShadow>
          <boxGeometry args={[2.32, 0.28, 1.98]} />
        </mesh>
        <mesh position={[0, 1.96, 0.15]} material={materials.shellLight} castShadow>
          <boxGeometry args={[3.48, 0.24, 2.98]} />
        </mesh>
        <mesh position={[0, 1.05, -0.58]} material={materials.ribbedDark}>
          <boxGeometry args={[2.3, 1.62, 0.12]} />
        </mesh>

        {/* Four animated vertical fluted process cylinders visible right through the glass chamber */}
        {CYLINDER_OFFSETS.map((cx, idx) => (
          <group
            key={cx}
            ref={node => { pistonRefs.current[idx] = node }}
            position={[cx, 0.3, 0.32]}
          >
            <mesh position={[0, 0.64, 0]} material={materials.metalFrame} castShadow>
              <cylinderGeometry args={[0.17, 0.17, 1.18, 12]} />
            </mesh>
            {([0.26, 0.64, 1.02] as const).map(ry => (
              <mesh key={ry} position={[0, ry, 0]} material={materials.metalDark}>
                <cylinderGeometry args={[0.2, 0.2, 0.08, 12]} />
              </mesh>
            ))}
            <mesh position={[0, 1.32, 0]} material={isProducing ? materials.cyanEmissive : materials.chromeSteel}>
              <cylinderGeometry args={[0.1, 0.12, 0.22, 10]} />
            </mesh>
          </group>
        ))}

        {/* Horizontal copper-orange manifold busbar & twin hydraulic cylinders */}
        <mesh position={[0, 1.62, 0.68]} rotation={[0, 0, Math.PI / 2]} material={materials.orangeDark} castShadow>
          <cylinderGeometry args={[0.075, 0.075, 2.26, 10]} />
        </mesh>
        <HydraulicCylinder position={[-0.55, 0.56, 0.96]} barrelHeight={0.78} rodHeight={0.44} radius={0.07} materials={materials} />
        <HydraulicCylinder position={[0.55, 0.56, 0.96]} barrelHeight={0.78} rodHeight={0.44} radius={0.07} materials={materials} />

        {/* Subtle recessed cyan process light bar inside the mechanical bay */}
        <mesh position={[0, 1.78, 0.98]} material={isProducing ? materials.cyanEmissive : materials.waitingLamp}>
          <boxGeometry args={[1.9, 0.07, 0.07]} />
        </mesh>

        {/* Translucent protective inspection glass housing on front & roof skylight */}
        <mesh position={[0, 1.06, 1.38]} material={materials.glassChamber}>
          <boxGeometry args={[2.24, 1.56, 0.06]} />
        </mesh>
        <mesh position={[0, 2.12, 0.15]} material={materials.glassChamber}>
          <boxGeometry args={[2.56, 0.12, 2.18]} />
        </mesh>
        <mesh position={[0, 2.2, 0.15]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[2.72, 0.08, 0.14]} />
        </mesh>

        {/* Signature industrial copper-orange L-bracket corner rails & top perimeter halo */}
        {([-1.73, 1.73] as const).map(rx => (
          <group key={rx}>
            <mesh position={[rx, 1.05, 1.48]} material={materials.orangeFrame} castShadow>
              <boxGeometry args={[0.16, 2.14, 0.16]} />
            </mesh>
            <mesh position={[rx, 1.05, -1.48]} material={materials.orangeFrame} castShadow>
              <boxGeometry args={[0.16, 2.14, 0.16]} />
            </mesh>
            <mesh position={[rx, 2.1, 0]} material={materials.orangeFrame} castShadow>
              <boxGeometry args={[0.16, 0.16, 3.1]} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 2.1, 1.48]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[3.62, 0.16, 0.16]} />
        </mesh>
        <mesh position={[0, 2.1, -1.48]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[3.62, 0.16, 0.16]} />
        </mesh>
        <mesh position={[0, 0.16, 1.48]} material={materials.orangeFrame}>
          <boxGeometry args={[3.56, 0.1, 0.12]} />
        </mesh>
      </group>

      {/* === EAST ENGINEERING BAY: COOLING TOWER, EXHAUST STACKS & MOTOR === */}
      <CoolingFinTower position={[1.82, 2.38, 0.64]} width={1.08} height={1.45} depth={1.18} materials={materials} />
      <group ref={rotorRef} position={[1.82, 3.88, 0.64]}>
        <mesh material={materials.metalDark} castShadow>
          <boxGeometry args={[0.78, 0.05, 0.14]} />
        </mesh>
        <mesh material={materials.metalDark} castShadow rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[0.78, 0.05, 0.14]} />
        </mesh>
        <mesh material={materials.chromeSteel}>
          <cylinderGeometry args={[0.1, 0.1, 0.09, 10]} />
        </mesh>
      </group>

      <FlangedPipe position={[1.64, 2.38, -0.92]} height={2.15} radius={0.18} withCap materials={materials} />
      <FlangedPipe position={[2.12, 2.38, -0.92]} height={1.75} radius={0.14} withCap materials={materials} />
      <mesh position={[1.38, 3.45, -0.92]} rotation={[0, 0, Math.PI / 2]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.1, 0.1, 0.65, 8]} />
      </mesh>

      <MotorUnit position={[2.02, 2.38, -0.18]} rotationY={Math.PI} scale={0.82} materials={materials} />
      <mesh ref={motorShaftRef} position={[1.68, 2.6, -0.18]} material={materials.chromeSteel}>
        <boxGeometry args={[0.05, 0.18, 0.05]} />
      </mesh>
      <StackLight position={[0.92, 4.5, 1.08]} poleHeight={0.55} activeMaterial={lampMaterial} materials={materials} />

      {/* === INTERNAL ANIMATED HYDRAULIC PRESS HEAD === */}
      <group ref={pressHeadRef} position={[0, 1.9, 0]}>
        <mesh material={materials.metalDark} castShadow>
          <boxGeometry args={[1.68, 0.3, 1.48]} />
        </mesh>
        <mesh position={[-0.55, 0.42, 0]} material={materials.chromeSteel}>
          <cylinderGeometry args={[0.06, 0.06, 0.72, 8]} />
        </mesh>
        <mesh position={[0.55, 0.42, 0]} material={materials.chromeSteel}>
          <cylinderGeometry args={[0.06, 0.06, 0.72, 8]} />
        </mesh>
        <mesh position={[0, -0.18, 0]} material={isProducing ? materials.cyanEmissive : materials.metalFrame}>
          <boxGeometry args={[1.34, 0.08, 1.06]} />
        </mesh>
      </group>

      {/* === HOODED CONVEYOR INTAKE & OUTPUT PORTS WITH ANIMATED SHUTTERS === */}
      <PortHood
        position={[-2.58, 0.44, 0]}
        rotationY={-Math.PI / 2}
        width={1.36}
        height={1.16}
        depth={0.38}
        lampMaterial={isReceiving ? materials.greenEmissive : materials.cyanEmissive}
        materials={materials}
      />
      <mesh ref={intakeGateRef} position={[-2.68, 0.9, 0]} material={materials.ribbedShutter}>
        <boxGeometry args={[0.06, 0.62, 1.04]} />
      </mesh>
      <PortHood
        position={[2.58, 0.44, 0]}
        rotationY={Math.PI / 2}
        width={1.36}
        height={1.16}
        depth={0.38}
        lampMaterial={isShippingOut ? materials.greenEmissive : lampMaterial}
        materials={materials}
      />
      <mesh ref={outputGateRef} position={[2.68, 0.9, 0]} material={materials.ribbedShutter}>
        <boxGeometry args={[0.06, 0.62, 1.04]} />
      </mesh>

      {/* Physical 3D progress gauge bar mounted in protective bezel along front facade */}
      <mesh position={[0, 0.86, 1.74]} material={materials.metalDark}>
        <boxGeometry args={[3.52, 0.24, 0.1]} />
      </mesh>
      <mesh position={[0, 0.86, 1.77]} material={materials.metalFrame}>
        <boxGeometry args={[3.38, 0.15, 0.06]} />
      </mesh>
      {progress > 0 && (
        <mesh position={[-1.65 + (3.3 * progress) / 2, 0.86, 1.81]} material={lampMaterial}>
          <boxGeometry args={[Math.max(0.08, 3.3 * progress), 0.11, 0.05]} />
        </mesh>
      )}

      {(selected || hovered || justInstalled) && (
        <mesh
          position={[0, 0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={justInstalled ? materials.greenEmissive : selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[3.25, selected || justInstalled ? 3.48 : 3.38, 40]} />
        </mesh>
      )}
    </group>
  )
}

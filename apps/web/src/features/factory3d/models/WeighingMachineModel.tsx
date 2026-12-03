import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { advanceAnimationPhase, lerp } from '../adapters/animationMapper'
import type { ConveyorSpeed } from '../../game/conveyor'
import {
  FlangedPipe,
  GroundContactShadow,
  HydraulicCylinder,
  MaintenanceHatch,
  PortHood,
  StackLight,
  UnitSignPlate,
} from './detailPrimitives'
import type { SharedMaterialSet } from './sharedMaterials'

/**
 * Shared Precision Optical Weighing & Metrology Portal (SC-01).
 * Synchronized mechanical animations:
 * - Animated load-cell weighing platen settling under active crate load
 * - Dual articulated weighing clamp / probe arms engaging during weighing
 * - Vertical optical laser scanner carriage + translucent scan laser plane sweeping crate
 * - Pulsing amber bottleneck ring when FIFO queue > 0
 * All motion scales with simulation `speed` and freezes strictly on pause.
 */
export function WeighingMachineModel({
  scaleActive,
  queueLength,
  running,
  speed,
  resetFlag,
  materials,
  selected,
  hovered,
}: {
  scaleActive: boolean
  queueLength: number
  running: boolean
  speed: ConveyorSpeed
  resetFlag: boolean
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  const scannerBarRef = useRef<THREE.Group>(null)
  const platenRef = useRef<THREE.Group>(null)
  const leftArmRef = useRef<THREE.Group>(null)
  const rightArmRef = useRef<THREE.Group>(null)
  const queueRingRef = useRef<THREE.Mesh>(null)
  const phaseRef = useRef(0)

  const isWeighing = scaleActive && running
  const padMaterial = scaleActive
    ? (running ? materials.cyanEmissive : materials.amberEmissive)
    : materials.ribbedDark
  const queueLamp = queueLength > 0 ? materials.amberEmissive : materials.waitingLamp
  const statusLamp = scaleActive
    ? (running ? materials.cyanEmissive : materials.amberEmissive)
    : materials.waitingLamp

  useEffect(() => {
    if (!resetFlag) return
    phaseRef.current = 0
    if (scannerBarRef.current) scannerBarRef.current.position.y = 2.12
    if (platenRef.current) platenRef.current.position.y = 0.66
    if (leftArmRef.current) leftArmRef.current.position.z = -0.82
    if (rightArmRef.current) rightArmRef.current.position.z = 0.82
  }, [resetFlag])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    // Strictly freeze all moving parts while paused so mid-weigh poses stay intact
    if (!running) return

    const smooth = Math.min(1, dt * 10 * speed)

    if (scaleActive) {
      phaseRef.current = advanceAnimationPhase(phaseRef.current, dt, true, speed)
    }

    // 1. Optical laser scanner carriage sweep
    if (scannerBarRef.current) {
      const targetY = scaleActive ? 1.88 + Math.sin(phaseRef.current * 10.5) * 0.26 : 2.12
      scannerBarRef.current.position.y = lerp(scannerBarRef.current.position.y, targetY, smooth)
    }

    // 2. Load-cell weighing platen vertical compression under load
    if (platenRef.current) {
      const targetPlatenY = scaleActive ? 0.605 : 0.66
      platenRef.current.position.y = lerp(platenRef.current.position.y, targetPlatenY, smooth)
    }

    // 3. Dual articulated weighing probe / stabilizer arms closing on active crate
    const armTargetOffset = scaleActive ? 0.44 : 0.82
    if (leftArmRef.current) {
      leftArmRef.current.position.z = lerp(leftArmRef.current.position.z, -armTargetOffset, smooth)
    }
    if (rightArmRef.current) {
      rightArmRef.current.position.z = lerp(rightArmRef.current.position.z, armTargetOffset, smooth)
    }

    // 4. Subtle pulse on queue bottleneck ring when FIFO backlog exists
    if (queueRingRef.current && queueLength > 0) {
      const pulse = 1 + Math.sin(phaseRef.current * 6.5) * 0.06
      queueRingRef.current.scale.set(pulse, pulse, 1)
    }
  })

  return (
    <group>
      <GroundContactShadow width={4.0} depth={3.4} y={0.025} materials={materials} />

      {/* Heavy industrial shock-isolated base plinth */}
      <mesh position={[0, 0.26, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[3.28, 0.34, 2.66]} />
      </mesh>
      <mesh position={[0, 0.5, 0]} material={materials.shellMid} castShadow receiveShadow>
        <boxGeometry args={[3.04, 0.22, 2.48]} />
      </mesh>
      {([-1.46, 1.46] as const).map(fx =>
        ([-1.16, 1.16] as const).map(fz => (
          <mesh key={`${fx},${fz}`} position={[fx, 0.22, fz]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.3, 0.32, 0.3]} />
          </mesh>
        )),
      )}

      {/* Animated precision load-cell weighing platen */}
      <mesh position={[0, 0.62, 0]} material={materials.metalDark} receiveShadow>
        <boxGeometry args={[1.52, 0.08, 1.52]} />
      </mesh>
      <group ref={platenRef} position={[0, 0.66, 0]}>
        <mesh material={padMaterial} receiveShadow>
          <boxGeometry args={[1.3, 0.07, 1.3]} />
        </mesh>
        {([-0.7, 0.7] as const).map(cx =>
          ([-0.7, 0.7] as const).map(cz => (
            <mesh key={`${cx},${cz}`} position={[cx, 0.01, cz]} material={materials.orangeFrame}>
              <boxGeometry args={[0.14, 0.08, 0.14]} />
            </mesh>
          )),
        )}
      </group>

      {/* Dual articulated mechanical weighing clamp / sensor arms */}
      <group ref={leftArmRef} position={[0, 0.96, -0.82]}>
        <mesh material={materials.metalFrame} castShadow>
          <boxGeometry args={[0.72, 0.14, 0.18]} />
        </mesh>
        <mesh position={[0, 0, 0.11]} material={isWeighing ? materials.cyanEmissive : materials.orangeFrame}>
          <boxGeometry args={[0.52, 0.08, 0.06]} />
        </mesh>
      </group>
      <group ref={rightArmRef} position={[0, 0.96, 0.82]}>
        <mesh material={materials.metalFrame} castShadow>
          <boxGeometry args={[0.72, 0.14, 0.18]} />
        </mesh>
        <mesh position={[0, 0, -0.11]} material={isWeighing ? materials.cyanEmissive : materials.orangeFrame}>
          <boxGeometry args={[0.52, 0.08, 0.06]} />
        </mesh>
      </group>

      {/* Dual sculpted portal gantry uprights (front & rear of scale pad) */}
      {([-1.06, 1.06] as const).map(gz => (
        <group key={gz} position={[0, 0, gz]}>
          {([-0.82, 0.82] as const).map(px => (
            <group key={px} position={[px, 0, 0]}>
              <mesh position={[0, 1.58, 0]} material={materials.shellWhite} castShadow receiveShadow>
                <boxGeometry args={[0.48, 2.22, 0.46]} />
              </mesh>
              <mesh position={[0, 0.7, 0]} material={materials.metalFrame} castShadow>
                <boxGeometry args={[0.54, 0.36, 0.52]} />
              </mesh>
              <mesh position={[Math.sign(px) * 0.25, 1.62, 0]} material={materials.orangeFrame} castShadow>
                <boxGeometry args={[0.09, 2.16, 0.28]} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 1.58, 0]} material={materials.glassChamber}>
            <boxGeometry args={[1.18, 1.56, 0.06]} />
          </mesh>
          <mesh position={[0, 0.78, 0]} material={materials.metalDark}>
            <boxGeometry args={[1.28, 0.14, 0.26]} />
          </mesh>
        </group>
      ))}

      {/* Vertical chrome linear guide rails for scanner carriage */}
      <HydraulicCylinder position={[-0.48, 2.22, 0.74]} barrelHeight={0.48} rodHeight={1.15} radius={0.045} materials={materials} />
      <HydraulicCylinder position={[0.48, 2.22, -0.74]} barrelHeight={0.48} rodHeight={1.15} radius={0.045} materials={materials} />

      {/* Sculpted upper metrology bridge housing */}
      <mesh position={[0, 2.74, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[2.32, 0.52, 2.72]} />
      </mesh>
      <mesh position={[0, 3.01, 1.32]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[2.38, 0.12, 0.14]} />
      </mesh>
      <mesh position={[0, 3.01, -1.32]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[2.38, 0.12, 0.14]} />
      </mesh>
      <mesh position={[-1.12, 3.01, 0]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[0.14, 0.12, 2.58]} />
      </mesh>
      <mesh position={[1.12, 3.01, 0]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[0.14, 0.12, 2.58]} />
      </mesh>
      <mesh position={[0, 3.16, 0]} material={materials.coolerFins} castShadow>
        <boxGeometry args={[1.68, 0.24, 2.12]} />
      </mesh>
      <mesh position={[0, 3.31, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[1.45, 0.09, 1.88]} />
      </mesh>
      <mesh position={[-0.45, 3.4, 0.45]} material={materials.metalDark} castShadow>
        <cylinderGeometry args={[0.16, 0.2, 0.18, 10]} />
      </mesh>
      <FlangedPipe position={[0.56, 3.28, -0.62]} height={0.52} radius={0.08} withCap materials={materials} />

      <MaintenanceHatch position={[0, 1.56, 1.32]} width={0.62} height={0.72} materials={materials} />
      <UnitSignPlate code="SC-01" position={[0, 2.76, 1.38]} width={0.86} height={0.32} materials={materials} />

      {/* Moving optical laser scanner carriage + translucent scan sheet when active */}
      <group ref={scannerBarRef} position={[0, 2.12, 0]}>
        <mesh material={materials.metalDark} castShadow>
          <boxGeometry args={[1.14, 0.2, 1.56]} />
        </mesh>
        <mesh position={[0, 0.08, 0]} material={materials.metalFrame}>
          <boxGeometry args={[0.92, 0.08, 1.38]} />
        </mesh>
        <mesh position={[0, -0.12, 0]} material={isWeighing ? materials.cyanEmissive : materials.waitingLamp}>
          <boxGeometry args={[0.88, 0.05, 1.18]} />
        </mesh>
        {isWeighing && (
          <mesh position={[0, -0.52, 0]} material={materials.glassChamber}>
            <boxGeometry args={[0.04, 0.78, 1.16]} />
          </mesh>
        )}
      </group>

      {/* Seamless hooded intake (west) and output (east) conveyor couplings */}
      <PortHood
        position={[-1.56, 0.44, 0]}
        rotationY={-Math.PI / 2}
        width={1.24}
        height={1.06}
        depth={0.32}
        lampMaterial={statusLamp}
        materials={materials}
      />
      <PortHood
        position={[1.56, 0.44, 0]}
        rotationY={Math.PI / 2}
        width={1.24}
        height={1.06}
        depth={0.32}
        lampMaterial={statusLamp}
        materials={materials}
      />

      {/* Side status telemetry readout bar + tall 3-tier FIFO queue warning stack light */}
      <mesh position={[-1.18, 2.76, 0.86]} material={statusLamp}>
        <boxGeometry args={[0.08, 0.26, 0.56]} />
      </mesh>
      <StackLight position={[-1.44, 0.6, 1.08]} poleHeight={1.25} activeMaterial={queueLamp} materials={materials} />

      {/* Visible amber FIFO backlog indicator ring around intake when queueLength > 0 */}
      {queueLength > 0 && (
        <mesh ref={queueRingRef} position={[-1.55, 0.19, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.amberEmissive}>
          <ringGeometry args={[0.82, 0.96, 24]} />
        </mesh>
      )}

      {(selected || hovered) && (
        <mesh
          position={[0, 0.16, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[2.05, selected ? 2.24 : 2.16, 36]} />
        </mesh>
      )}
    </group>
  )
}

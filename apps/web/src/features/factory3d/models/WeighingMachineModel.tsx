import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import type { SharedMaterialSet } from './sharedMaterials'

export function WeighingMachineModel({
  scaleActive,
  queueLength,
  running,
  materials,
  selected,
}: {
  scaleActive: boolean
  queueLength: number
  running: boolean
  materials: SharedMaterialSet
  selected: boolean
}) {
  const scannerBarRef = useRef<THREE.Group>(null)
  const isWeighing = scaleActive && running
  const padMaterial = scaleActive
    ? (running ? materials.cyanEmissive : materials.amberEmissive)
    : materials.metalDark
  const queueLamp = queueLength > 0 ? materials.amberEmissive : materials.waitingLamp
  const statusLamp = scaleActive
    ? (running ? materials.cyanEmissive : materials.amberEmissive)
    : materials.waitingLamp

  useFrame((state) => {
    if (!scannerBarRef.current) return
    if (isWeighing) {
      scannerBarRef.current.position.y = 1.95 + Math.sin(state.clock.elapsedTime * 11) * 0.22
    } else {
      scannerBarRef.current.position.y = 2.12
    }
  })

  return (
    <group>
      {/* Heavy industrial scale base deck */}
      <mesh position={[0, 0.34, 0]} material={materials.shellMid} castShadow receiveShadow>
        <boxGeometry args={[3.1, 0.46, 2.5]} />
      </mesh>
      {/* Illuminated precision weighing plate */}
      <mesh position={[0, 0.62, 0]} material={padMaterial} receiveShadow>
        <boxGeometry args={[1.35, 0.12, 1.35]} />
      </mesh>
      {/* Portal gantry uprights (front & back of scale pad) */}
      {([-1.05, 1.05] as const).map(gz => (
        <group key={gz} position={[0, 0, gz]}>
          <mesh position={[-0.75, 1.62, 0]} material={materials.shellWhite} castShadow>
            <boxGeometry args={[0.42, 2.35, 0.42]} />
          </mesh>
          <mesh position={[0.75, 1.62, 0]} material={materials.shellWhite} castShadow>
            <boxGeometry args={[0.42, 2.35, 0.42]} />
          </mesh>
          {/* Orange reinforcement vertical accent */}
          <mesh position={[-0.98, 1.62, 0]} material={materials.orangeFrame}>
            <boxGeometry args={[0.08, 2.2, 0.24]} />
          </mesh>
          <mesh position={[0.98, 1.62, 0]} material={materials.orangeFrame}>
            <boxGeometry args={[0.08, 2.2, 0.24]} />
          </mesh>
        </group>
      ))}
      {/* Top gantry bridge housing */}
      <mesh position={[0, 2.75, 0]} material={materials.shellWhite} castShadow>
        <boxGeometry args={[2.15, 0.48, 2.65]} />
      </mesh>
      <mesh position={[0, 3.04, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[1.65, 0.16, 2.15]} />
      </mesh>
      {/* Moving optical weighing scanner head */}
      <group ref={scannerBarRef} position={[0, 2.12, 0]}>
        <mesh material={materials.metalDark} castShadow>
          <boxGeometry args={[1.05, 0.2, 1.4]} />
        </mesh>
        <mesh position={[0, -0.12, 0]} material={isWeighing ? materials.cyanEmissive : materials.waitingLamp}>
          <boxGeometry args={[0.85, 0.05, 1.1]} />
        </mesh>
      </group>
      {/* Status readout & FIFO queue warning beacon on intake (west) side */}
      <mesh position={[-1.12, 2.78, 0.95]} material={statusLamp}>
        <boxGeometry args={[0.1, 0.26, 0.52]} />
      </mesh>
      <mesh position={[-1.4, 1.25, 1.05]} material={materials.metalDark} castShadow>
        <cylinderGeometry args={[0.08, 0.08, 1.4, 8]} />
      </mesh>
      <mesh position={[-1.4, 2.02, 1.05]} material={queueLamp}>
        <sphereGeometry args={[0.16, 12, 12]} />
      </mesh>
      {selected && (
        <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.cyanEmissive}>
          <ringGeometry args={[2.0, 2.18, 32]} />
        </mesh>
      )}
    </group>
  )
}

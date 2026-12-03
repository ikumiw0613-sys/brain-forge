import type * as THREE from 'three'
import type { SharedMaterialSet } from './sharedMaterials'

type Vec3Tuple = readonly [number, number, number]

/**
 * Grounded soft ambient-occlusion contact shadow plane placed beneath equipment bases and skids.
 */
export function GroundContactShadow({
  width,
  depth,
  y = 0.025,
  materials,
}: {
  width: number
  depth: number
  y?: number
  materials: SharedMaterialSet
}) {
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.contactShadow} renderOrder={1}>
      <planeGeometry args={[width, depth]} />
    </mesh>
  )
}

/**
 * Industrial hooded conveyor intake/output vestibule with luminous port status strip and side bumpers.
 * Oriented so the tunnel opening faces +Z; rotate via `rotationY` to face any cardinal direction.
 */
export function PortHood({
  position,
  rotationY = 0,
  width = 1.38,
  height = 1.08,
  depth = 0.42,
  lampMaterial,
  materials,
}: {
  position: Vec3Tuple
  rotationY?: number
  width?: number
  height?: number
  depth?: number
  lampMaterial: THREE.Material
  materials: SharedMaterialSet
}) {
  const halfW = width / 2
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      {/* Dark interior pass-through aperture */}
      <mesh position={[0, height * 0.45, -depth * 0.08]} material={materials.metalDark}>
        <boxGeometry args={[width - 0.2, height - 0.16, depth * 0.7]} />
      </mesh>
      {/* Left & right heavy armored side cheeks */}
      <mesh position={[-halfW + 0.07, height * 0.5, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[0.14, height, depth]} />
      </mesh>
      <mesh position={[halfW - 0.07, height * 0.5, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[0.14, height, depth]} />
      </mesh>
      {/* Upper protective visor hood */}
      <mesh position={[0, height - 0.07, 0.04]} material={materials.shellLight} castShadow>
        <boxGeometry args={[width + 0.08, 0.16, depth + 0.1]} />
      </mesh>
      {/* Glowing port status light bar recessed under visor */}
      <mesh position={[0, height - 0.17, depth * 0.48]} material={lampMaterial}>
        <boxGeometry args={[width - 0.24, 0.09, 0.06]} />
      </mesh>
      {/* Side hazard rubber dock bumpers */}
      <mesh position={[-halfW - 0.02, height * 0.34, depth * 0.36]} material={materials.orangeDark}>
        <boxGeometry args={[0.07, height * 0.52, 0.12]} />
      </mesh>
      <mesh position={[halfW + 0.02, height * 0.34, depth * 0.36]} material={materials.orangeDark}>
        <boxGeometry args={[0.07, height * 0.52, 0.12]} />
      </mesh>
      {/* Lower roller bridge threshold */}
      <mesh position={[0, 0.06, depth * 0.34]} material={materials.chromeSteel} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.045, 0.045, width - 0.22, 8]} />
      </mesh>
    </group>
  )
}

/**
 * Finned cylindrical electric drive motor with end bells, terminal junction box, and steel baseplate.
 */
export function MotorUnit({
  position,
  rotationY = 0,
  scale = 1,
  materials,
}: {
  position: Vec3Tuple
  rotationY?: number
  scale?: number
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]} scale={scale}>
      {/* Steel mounting footplate */}
      <mesh position={[0, 0.04, 0]} material={materials.metalDark} castShadow>
        <boxGeometry args={[0.56, 0.08, 0.42]} />
      </mesh>
      {/* Main cylindrical stator housing */}
      <mesh position={[0, 0.26, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.coolerSlate} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.48, 12]} />
      </mesh>
      {/* Cooling fin rings around motor barrel */}
      {([-0.14, -0.05, 0.05, 0.14] as const).map(fx => (
        <mesh key={fx} position={[fx, 0.26, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.metalDark}>
          <cylinderGeometry args={[0.225, 0.225, 0.03, 12]} />
        </mesh>
      ))}
      {/* Drive shaft & coupling end cap */}
      <mesh position={[0.27, 0.26, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.16, 0.19, 0.1, 10]} />
      </mesh>
      <mesh position={[0.35, 0.26, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.chromeSteel}>
        <cylinderGeometry args={[0.05, 0.05, 0.12, 8]} />
      </mesh>
      {/* Top electrical terminal junction box */}
      <mesh position={[-0.04, 0.48, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[0.22, 0.12, 0.2]} />
      </mesh>
    </group>
  )
}

/**
 * Compact slate-blue louvered cooling fin tower (directly inspired by the reference image's auxiliary cooler towers).
 */
export function CoolingFinTower({
  position,
  width = 0.88,
  height = 1.65,
  depth = 0.88,
  materials,
}: {
  position: Vec3Tuple
  width?: number
  height?: number
  depth?: number
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]}>
      {/* Dark plinth base */}
      <mesh position={[0, 0.12, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[width + 0.08, 0.24, depth + 0.08]} />
      </mesh>
      {/* Louvered radiator core */}
      <mesh position={[0, 0.24 + (height - 0.42) / 2, 0]} material={materials.coolerFins} castShadow receiveShadow>
        <boxGeometry args={[width, height - 0.42, depth]} />
      </mesh>
      {/* Four white-grey corner armor rails */}
      {([-1, 1] as const).map(sx =>
        ([-1, 1] as const).map(sz => (
          <mesh
            key={`${sx},${sz}`}
            position={[sx * (width / 2 - 0.02), height / 2, sz * (depth / 2 - 0.02)]}
            material={materials.shellWhiteSmooth}
            castShadow
          >
            <boxGeometry args={[0.1, height - 0.08, 0.1]} />
          </mesh>
        )),
      )}
      {/* Top exhaust shroud & fan ring */}
      <mesh position={[0, height - 0.09, 0]} material={materials.shellLight} castShadow>
        <boxGeometry args={[width + 0.06, 0.18, depth + 0.06]} />
      </mesh>
      <mesh position={[0, height + 0.03, 0]} material={materials.metalDark}>
        <cylinderGeometry args={[Math.min(width, depth) * 0.34, Math.min(width, depth) * 0.36, 0.08, 12]} />
      </mesh>
    </group>
  )
}

/**
 * Vertical industrial steel pipe with bolted flange collars and optional top exhaust cap.
 */
export function FlangedPipe({
  position,
  height,
  radius = 0.11,
  withCap = false,
  material,
  materials,
}: {
  position: Vec3Tuple
  height: number
  radius?: number
  withCap?: boolean
  material?: THREE.Material
  materials: SharedMaterialSet
}) {
  const pipeMat = material ?? materials.metalFrame
  return (
    <group position={[...position]}>
      <mesh position={[0, height / 2, 0]} material={pipeMat} castShadow>
        <cylinderGeometry args={[radius, radius, height, 10]} />
      </mesh>
      {/* Base & mid flange collars */}
      <mesh position={[0, 0.06, 0]} material={materials.metalDark}>
        <cylinderGeometry args={[radius * 1.45, radius * 1.45, 0.09, 10]} />
      </mesh>
      {height > 1.0 && (
        <mesh position={[0, height * 0.55, 0]} material={materials.metalDark}>
          <cylinderGeometry args={[radius * 1.38, radius * 1.38, 0.07, 10]} />
        </mesh>
      )}
      {withCap && (
        <group position={[0, height, 0]}>
          <mesh position={[0, 0.05, 0]} material={materials.metalDark} castShadow>
            <cylinderGeometry args={[radius * 1.32, radius * 1.15, 0.12, 10]} />
          </mesh>
          <mesh position={[0, 0.13, 0]} material={materials.orangeDark}>
            <cylinderGeometry args={[radius * 1.24, radius * 1.24, 0.04, 10]} />
          </mesh>
        </group>
      )}
    </group>
  )
}

/**
 * Telescoping industrial hydraulic actuator (dark outer barrel + gleaming chrome piston rod).
 */
export function HydraulicCylinder({
  position,
  barrelHeight = 0.65,
  rodHeight = 0.52,
  radius = 0.08,
  materials,
}: {
  position: Vec3Tuple
  barrelHeight?: number
  rodHeight?: number
  radius?: number
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]}>
      {/* Upper pressurized barrel */}
      <mesh position={[0, barrelHeight / 2, 0]} material={materials.metalDark} castShadow>
        <cylinderGeometry args={[radius, radius, barrelHeight, 10]} />
      </mesh>
      {/* Seal collar ring */}
      <mesh position={[0, 0.03, 0]} material={materials.orangeFrame}>
        <cylinderGeometry args={[radius * 1.28, radius * 1.28, 0.07, 10]} />
      </mesh>
      {/* Lower gleaming chrome piston rod */}
      <mesh position={[0, -rodHeight / 2, 0]} material={materials.chromeSteel}>
        <cylinderGeometry args={[radius * 0.54, radius * 0.54, rodHeight, 8]} />
      </mesh>
    </group>
  )
}

/**
 * Recessed bolted maintenance access panel with handle latch.
 */
export function MaintenanceHatch({
  position,
  rotationY = 0,
  width = 0.72,
  height = 0.92,
  materials,
}: {
  position: Vec3Tuple
  rotationY?: number
  width?: number
  height?: number
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      {/* Outer beveled steel surround */}
      <mesh material={materials.metalFrame}>
        <boxGeometry args={[width, height, 0.06]} />
      </mesh>
      {/* Inner door leaf */}
      <mesh position={[0, 0, 0.025]} material={materials.shellLight}>
        <boxGeometry args={[width - 0.1, height - 0.1, 0.03]} />
      </mesh>
      {/* Recessed handle latch */}
      <mesh position={[width * 0.28, 0, 0.05]} material={materials.metalDark}>
        <boxGeometry args={[0.05, 0.18, 0.03]} />
      </mesh>
      {/* Corner hinge pins / bolts */}
      {([-1, 1] as const).map(sx =>
        ([-1, 1] as const).map(sy => (
          <mesh
            key={`${sx},${sy}`}
            position={[sx * (width / 2 - 0.06), sy * (height / 2 - 0.06), 0.045]}
            material={materials.metalDark}
          >
            <boxGeometry args={[0.035, 0.035, 0.025]} />
          </mesh>
        )),
      )}
    </group>
  )
}

/**
 * Industrial 3-tier signal tower stack light mounted on a slender steel mast.
 */
export function StackLight({
  position,
  poleHeight = 0.75,
  activeMaterial,
  materials,
}: {
  position: Vec3Tuple
  poleHeight?: number
  activeMaterial: THREE.Material
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]}>
      {/* Mounting flange & mast */}
      <mesh position={[0, 0.04, 0]} material={materials.metalDark}>
        <cylinderGeometry args={[0.11, 0.13, 0.08, 8]} />
      </mesh>
      <mesh position={[0, poleHeight / 2, 0]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.045, 0.055, poleHeight, 8]} />
      </mesh>
      {/* Tiered optical lenses */}
      <mesh position={[0, poleHeight + 0.09, 0]} material={materials.metalDark}>
        <cylinderGeometry args={[0.11, 0.11, 0.08, 10]} />
      </mesh>
      <mesh position={[0, poleHeight + 0.21, 0]} material={activeMaterial}>
        <cylinderGeometry args={[0.105, 0.105, 0.14, 10]} />
      </mesh>
      <mesh position={[0, poleHeight + 0.34, 0]} material={materials.waitingLamp}>
        <cylinderGeometry args={[0.105, 0.105, 0.11, 10]} />
      </mesh>
      {/* Top cap */}
      <mesh position={[0, poleHeight + 0.42, 0]} material={materials.metalDark}>
        <cylinderGeometry args={[0.115, 0.115, 0.05, 10]} />
      </mesh>
    </group>
  )
}

/**
 * Framed metallic stenciled unit ID plate mounted directly onto equipment armor.
 */
export function UnitSignPlate({
  code,
  position,
  rotationY = 0,
  width = 0.92,
  height = 0.34,
  materials,
}: {
  code: keyof SharedMaterialSet['unitBadges']
  position: Vec3Tuple
  rotationY?: number
  width?: number
  height?: number
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      <mesh material={materials.metalDark}>
        <boxGeometry args={[width + 0.06, height + 0.06, 0.04]} />
      </mesh>
      <mesh position={[0, 0, 0.024]} material={materials.unitBadges[code]}>
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  )
}

/**
 * Heavy insulated power cable conduit run with clamp brackets along an equipment side or ground edge.
 */
export function PowerCableRun({
  position,
  rotationY = 0,
  length,
  materials,
}: {
  position: Vec3Tuple
  rotationY?: number
  length: number
  materials: SharedMaterialSet
}) {
  const clampCount = Math.max(2, Math.floor(length / 0.85))
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      {([-0.065, 0.065] as const).map(offset => (
        <mesh key={offset} position={[offset, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.cableRubber} castShadow>
          <cylinderGeometry args={[0.042, 0.042, length, 7]} />
        </mesh>
      ))}
      {Array.from({ length: clampCount }, (_, idx) => {
        const z = -length / 2 + (idx + 0.5) * (length / clampCount)
        return (
          <mesh key={idx} position={[0, 0, z]} material={materials.metalFrame}>
            <boxGeometry args={[0.22, 0.09, 0.07]} />
          </mesh>
        )
      })}
    </group>
  )
}

import { memo } from 'react'
import {
  CoolingFinTower,
  FlangedPipe,
  GroundContactShadow,
  PowerCableRun,
} from '../models/detailPrimitives'
import type { SharedMaterialSet } from '../models/sharedMaterials'

type Vec3Tuple = readonly [number, number, number]

/**
 * Compact non-interactive industrial switchgear / power distribution cabinet.
 */
function DistributionCabinet({
  position,
  rotationY = 0,
  materials,
}: {
  position: Vec3Tuple
  rotationY?: number
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      <GroundContactShadow width={1.5} depth={1.1} y={0.02} materials={materials} />
      <mesh position={[0, 0.1, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[1.22, 0.2, 0.78]} />
      </mesh>
      <mesh position={[0, 0.76, 0]} material={materials.shellMid} castShadow receiveShadow>
        <boxGeometry args={[1.12, 1.12, 0.68]} />
      </mesh>
      <mesh position={[0, 1.38, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[1.18, 0.12, 0.74]} />
      </mesh>
      {/* Front louvered panel & muted amber warning sticker */}
      <mesh position={[-0.22, 0.82, 0.35]} material={materials.coolerFins}>
        <boxGeometry args={[0.46, 0.56, 0.04]} />
      </mesh>
      <mesh position={[0.28, 0.88, 0.35]} material={materials.metalDark}>
        <boxGeometry args={[0.32, 0.44, 0.04]} />
      </mesh>
      <mesh position={[0.28, 1.16, 0.355]} material={materials.orangeDark}>
        <boxGeometry args={[0.22, 0.08, 0.03]} />
      </mesh>
    </group>
  )
}

/**
 * High-voltage yard floodlight mast placed around industrial perimeter corners.
 */
function YardFloodlight({
  position,
  rotationY = 0,
  materials,
}: {
  position: Vec3Tuple
  rotationY?: number
  materials: SharedMaterialSet
}) {
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.14, 0]} material={materials.metalDark} castShadow>
        <cylinderGeometry args={[0.18, 0.24, 0.28, 8]} />
      </mesh>
      <mesh position={[0, 2.35, 0]} material={materials.metalFrame} castShadow>
        <cylinderGeometry args={[0.07, 0.11, 4.4, 8]} />
      </mesh>
      <mesh position={[0, 4.55, 0.22]} material={materials.metalDark} castShadow>
        <boxGeometry args={[0.78, 0.14, 0.48]} />
      </mesh>
      <mesh position={[0, 4.47, 0.28]} material={materials.shellWhiteSmooth}>
        <boxGeometry args={[0.64, 0.05, 0.28]} />
      </mesh>
    </group>
  )
}

/**
 * Low-profile ground pipe bundle with structural clamp saddles connecting utility hubs.
 */
function GroundPipeRack({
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
  const supportCount = Math.max(2, Math.floor(length / 2.2) + 1)
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      {/* Twin parallel steel process pipes */}
      {([-0.14, 0.14] as const).map(px => (
        <mesh key={px} position={[px, 0.28, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.metalFrame} castShadow>
          <cylinderGeometry args={[0.085, 0.085, length, 8]} />
        </mesh>
      ))}
      {/* Thin orange insulated steam tracer pipe */}
      <mesh position={[0, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.orangeDark}>
        <cylinderGeometry args={[0.045, 0.045, length, 7]} />
      </mesh>
      {/* Saddle brackets */}
      {Array.from({ length: supportCount }, (_, idx) => {
        const z = -length / 2 + 0.25 + (idx * Math.max(0, length - 0.5)) / Math.max(1, supportCount - 1)
        return (
          <mesh key={idx} position={[0, 0.16, z]} material={materials.metalDark} castShadow>
            <boxGeometry args={[0.52, 0.32, 0.12]} />
          </mesh>
        )
      })}
    </group>
  )
}

/**
 * Strictly non-interactive decorative industrial infrastructure:
 * overhead steel power/pipe gantry, rear substation & cooling silos, auxiliary chiller pods,
 * switchgear cabinets, ground pipe runs, and yard floodlights.
 * Styled in muted secondary steel/slate so active interactive facilities always stand out clearly.
 * Contains ZERO fake cargo containers and ZERO independent simulation state.
 */
export const IndustrialProps = memo(function IndustrialProps({
  materials,
}: {
  materials: SharedMaterialSet
}) {
  const gantryPylonsX = [-15.2, -7.8, -0.4, 7.0, 14.4, 20.4] as const
  const gantryZ = -13.0
  const gantrySpan = gantryPylonsX[gantryPylonsX.length - 1] - gantryPylonsX[0]
  const gantryCenterX = (gantryPylonsX[0] + gantryPylonsX[gantryPylonsX.length - 1]) / 2

  return (
    <group name="industrial-infrastructure-props">
      {/* === 1. NORTH OVERHEAD STEEL PIPE & POWER GANTRY (inspired by reference upper-right trestle) === */}
      <group position={[0, 0, gantryZ]}>
        {/* Lattice steel support pylons */}
        {gantryPylonsX.map(px => (
          <group key={px} position={[px, 0, 0]}>
            <GroundContactShadow width={1.4} depth={1.8} y={0.02} materials={materials} />
            <mesh position={[0, 0.14, 0]} material={materials.metalDark} castShadow receiveShadow>
              <boxGeometry args={[0.78, 0.28, 1.38]} />
            </mesh>
            {([-0.48, 0.48] as const).map(pz => (
              <mesh key={pz} position={[0, 1.98, pz]} material={materials.metalFrame} castShadow>
                <boxGeometry args={[0.18, 3.6, 0.18]} />
              </mesh>
            ))}
            {/* Horizontal truss cross-beams */}
            <mesh position={[0, 1.8, 0]} material={materials.metalDark}>
              <boxGeometry args={[0.14, 0.14, 1.05]} />
            </mesh>
            <mesh position={[0, 3.62, 0]} material={materials.metalFrame} castShadow>
              <boxGeometry args={[0.26, 0.22, 1.36]} />
            </mesh>
          </group>
        ))}

        {/* Longitudinal steel truss rails */}
        {([-0.52, 0.52] as const).map(rz => (
          <mesh key={rz} position={[gantryCenterX, 3.68, rz]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[gantrySpan + 0.6, 0.24, 0.14]} />
          </mesh>
        ))}

        {/* Overhead triple industrial process pipes & insulated high-voltage busbar */}
        {([-0.28, 0.02, 0.32] as const).map((pz, idx) => (
          <mesh
            key={pz}
            position={[gantryCenterX, 3.96, pz]}
            rotation={[0, 0, Math.PI / 2]}
            material={idx === 1 ? materials.coolerSlate : materials.metalDark}
            castShadow
          >
            <cylinderGeometry args={[idx === 1 ? 0.14 : 0.1, idx === 1 ? 0.14 : 0.1, gantrySpan + 1.0, 8]} />
          </mesh>
        ))}
        {/* Elevated orange power bus conduit */}
        <mesh position={[gantryCenterX, 3.44, 0]} material={materials.orangeDark}>
          <boxGeometry args={[gantrySpan + 0.4, 0.1, 0.18]} />
        </mesh>
      </group>

      {/* === 2. NORTH-WEST POWER SUBSTATION & TRANSFORMER YARD (safely north of Warehouse) === */}
      <group position={[-13.0, 0, -10.8]}>
        <GroundContactShadow width={6.8} depth={3.4} y={0.02} materials={materials} />
        {/* Substation concrete plinth */}
        <mesh position={[0, 0.12, 0]} material={materials.metalDark} receiveShadow castShadow>
          <boxGeometry args={[6.2, 0.24, 2.7]} />
        </mesh>
        {/* Twin heavy power transformers with radiator fin skirts & ceramic bushings */}
        {([-1.75, 0.15] as const).map(tx => (
          <group key={tx} position={[tx, 0.24, 0]}>
            <mesh position={[0, 0.78, 0]} material={materials.coolerSlate} castShadow receiveShadow>
              <boxGeometry args={[1.45, 1.56, 1.68]} />
            </mesh>
            <mesh position={[0, 0.78, 0.87]} material={materials.coolerFins}>
              <boxGeometry args={[1.18, 1.24, 0.08]} />
            </mesh>
            <mesh position={[0, 1.62, 0]} material={materials.metalDark} castShadow>
              <boxGeometry args={[1.32, 0.14, 1.48]} />
            </mesh>
            {/* Three ceramic high-voltage bushings */}
            {([-0.38, 0, 0.38] as const).map(bx => (
              <group key={bx} position={[bx, 1.94, -0.22]}>
                <mesh material={materials.shellLight} castShadow>
                  <cylinderGeometry args={[0.07, 0.09, 0.56, 8]} />
                </mesh>
                <mesh position={[0, 0.3, 0]} material={materials.chromeSteel}>
                  <cylinderGeometry args={[0.04, 0.04, 0.12, 8]} />
                </mesh>
              </group>
            ))}
          </group>
        ))}
        {/* Auxiliary cooler fin tower beside transformers */}
        <CoolingFinTower position={[2.1, 0.24, 0]} width={1.25} height={1.9} depth={1.45} materials={materials} />
        {/* Vertical power risers connecting transformers up to overhead gantry */}
        <FlangedPipe position={[-1.75, 1.8, -0.95]} height={2.15} radius={0.08} materials={materials} />
        <FlangedPipe position={[0.15, 1.8, -0.95]} height={2.15} radius={0.08} materials={materials} />
      </group>

      {/* === 3. NORTH-EAST COOLANT SILO & CHILLER BANK (safely north of Shipping) === */}
      <group position={[15.0, 0, -10.8]}>
        <GroundContactShadow width={6.8} depth={3.2} y={0.02} materials={materials} />
        <mesh position={[0, 0.12, 0]} material={materials.metalDark} receiveShadow castShadow>
          <boxGeometry args={[6.1, 0.24, 2.5]} />
        </mesh>
        {/* Twin vertical cylindrical industrial coolant storage silos */}
        {([-1.85, 0.05] as const).map(sx => (
          <group key={sx} position={[sx, 0.24, 0]}>
            <mesh position={[0, 1.35, 0]} material={materials.shellMid} castShadow receiveShadow>
              <cylinderGeometry args={[0.78, 0.78, 2.7, 14]} />
            </mesh>
            {/* Steel reinforcement belly bands */}
            {([0.65, 1.4, 2.15] as const).map(by => (
              <mesh key={by} position={[0, by, 0]} material={materials.metalFrame}>
                <cylinderGeometry args={[0.82, 0.82, 0.1, 14]} />
              </mesh>
            ))}
            {/* Dome cap & safety collar */}
            <mesh position={[0, 2.78, 0]} material={materials.metalDark} castShadow>
              <cylinderGeometry args={[0.64, 0.78, 0.22, 14]} />
            </mesh>
            <mesh position={[0, 2.94, 0]} material={materials.orangeDark}>
              <cylinderGeometry args={[0.22, 0.24, 0.18, 10]} />
            </mesh>
          </group>
        ))}
        {/* Auxiliary dual cooler tower cluster */}
        <CoolingFinTower position={[2.0, 0.24, 0]} width={1.32} height={2.1} depth={1.48} materials={materials} />
        <FlangedPipe position={[-0.9, 0.24, -1.0]} height={3.68} radius={0.11} materials={materials} />
      </group>

      {/* === 4. TIGHT PRODUCTION-SPINE AUXILIARY CLUSTERS (boosts density without obstructing routes) === */}
      {/* North of Scale / west of Line B: compact auxiliary chiller & switchgear */}
      <group position={[-3.0, 0, -8.3]}>
        <GroundContactShadow width={3.6} depth={2.2} y={0.02} materials={materials} />
        <mesh position={[0, 0.08, 0]} material={materials.metalDark} receiveShadow>
          <boxGeometry args={[3.2, 0.16, 1.85]} />
        </mesh>
        <CoolingFinTower position={[-0.78, 0.16, 0]} width={1.08} height={1.85} depth={1.08} materials={materials} />
        <DistributionCabinet position={[0.78, 0.16, 0.05]} materials={materials} />
      </group>
      {/* Ground pipe run from north gantry down to Scale auxiliary skid */}
      <GroundPipeRack position={[-3.0, 0, -10.8]} length={3.2} materials={materials} />

      {/* South of Scale / west of Line A intake: low-profile switchgear & valve manifold */}
      <DistributionCabinet position={[-3.2, 0, -0.35]} rotationY={0} materials={materials} />
      <GroundPipeRack position={[-5.1, 0, -0.35]} rotationY={Math.PI / 2} length={2.5} materials={materials} />

      {/* South-west of Warehouse (clear of MN-01 -> WH-01 conveyor): compressed-air utility tanks & power feed cabinet */}
      <group position={[-16.4, 0, 2.2]}>
        <GroundContactShadow width={2.8} depth={5.2} y={0.02} materials={materials} />
        <mesh position={[0, 0.1, 0]} material={materials.metalDark} receiveShadow>
          <boxGeometry args={[2.3, 0.2, 4.6]} />
        </mesh>
        <CoolingFinTower position={[0, 0.2, -1.3]} width={1.25} height={1.95} depth={1.25} materials={materials} />
        <DistributionCabinet position={[0, 0.2, 0.55]} rotationY={Math.PI / 2} materials={materials} />
        <FlangedPipe position={[0.55, 0.2, 1.7]} height={1.45} radius={0.18} withCap materials={materials} />
        <FlangedPipe position={[-0.35, 0.2, 1.7]} height={1.25} radius={0.18} withCap materials={materials} />
      </group>
      <GroundPipeRack position={[-14.7, 0, 2.2]} rotationY={Math.PI / 2} length={1.3} materials={materials} />

      {/* East of Line A/B junction corners: compact junction cabinets & cable conduits */}
      <DistributionCabinet position={[10.8, 0, 0.95]} rotationY={Math.PI} materials={materials} />
      <DistributionCabinet position={[10.8, 0, -9.45]} rotationY={0} materials={materials} />
      <GroundPipeRack position={[10.8, 0, -11.4]} length={2.6} materials={materials} />

      {/* West of Analysis Lab: telemetry transformer & fiber junction box */}
      <group position={[0.75, 0, 7.6]}>
        <CoolingFinTower position={[0, 0, -0.78]} width={0.96} height={1.5} depth={0.96} materials={materials} />
        <DistributionCabinet position={[0, 0, 0.72]} rotationY={-Math.PI / 2} materials={materials} />
      </group>
      <PowerCableRun position={[1.95, 0.12, 7.6]} rotationY={Math.PI / 2} length={1.6} materials={materials} />

      {/* East of Logistics / south-east utility substation pod */}
      <group position={[19.8, 0, 7.0]}>
        <CoolingFinTower position={[0, 0, -0.85]} width={1.08} height={1.75} depth={1.08} materials={materials} />
        <DistributionCabinet position={[0, 0, 0.78]} rotationY={-Math.PI / 2} materials={materials} />
      </group>

      {/* === 5. PERIMETER YARD FLOODLIGHT MASTS === */}
      <YardFloodlight position={[-18.4, 0, -13.6]} rotationY={Math.PI * 0.25} materials={materials} />
      <YardFloodlight position={[21.4, 0, -13.6]} rotationY={-Math.PI * 0.25} materials={materials} />
      <YardFloodlight position={[-18.4, 0, 12.6]} rotationY={Math.PI * 0.75} materials={materials} />
      <YardFloodlight position={[21.4, 0, 12.6]} rotationY={-Math.PI * 0.75} materials={materials} />
      <YardFloodlight position={[1.5, 0, 13.8]} rotationY={Math.PI} materials={materials} />
    </group>
  )
})

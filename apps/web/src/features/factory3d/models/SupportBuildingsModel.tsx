import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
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
 * Algorithm Telemetry & Benchmark Analysis Lab (AN-01).
 * Stepped architectural research building with recessed glass observation windows,
 * internal luminous telemetry bands, elevated slate-blue louvered server core,
 * side chiller pipes, entrance awning, and rooftop dish + comms antenna.
 */
export function AnalysisLabModel({
  equipment,
  materials,
  selected,
  hovered,
}: {
  equipment: EquipmentRenderState
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  const statusLamp = equipment.state === 'error' ? materials.errorEmissive : materials.cyanEmissive

  return (
    <group>
      <GroundContactShadow width={5.7} depth={4.5} y={0.025} materials={materials} />

      {/* Heavy dark armored foundation base */}
      <mesh position={[0, 0.22, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[4.86, 0.28, 3.68]} />
      </mesh>
      <mesh position={[0, 0.4, 0]} material={materials.metalFrame} castShadow receiveShadow>
        <boxGeometry args={[4.68, 0.12, 3.52]} />
      </mesh>

      {/* Main panelled warm-white telemetry hall */}
      <mesh position={[0, 1.44, 0]} material={materials.shellWhite} castShadow receiveShadow>
        <boxGeometry args={[4.56, 2.02, 3.38]} />
      </mesh>
      {/* Corner dark steel structural pilasters */}
      {([-2.26, 2.26] as const).map(cx =>
        ([-1.66, 1.66] as const).map(cz => (
          <mesh key={`${cx},${cz}`} position={[cx, 1.44, cz]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.24, 2.1, 0.24]} />
          </mesh>
        )),
      )}
      {/* Upper structural roofline cornice */}
      <mesh position={[0, 2.48, 0]} material={materials.shellMid} castShadow>
        <boxGeometry args={[4.74, 0.16, 3.56]} />
      </mesh>

      {/* Recessed dark glass observation ribbon with subtle internal cyan telemetry bars (south & north) */}
      {([1.7, -1.7] as const).map(wz => (
        <group key={wz} position={[0.48, 1.56, wz]}>
          {/* Outer steel window frame bezel */}
          <mesh material={materials.metalDark}>
            <boxGeometry args={[2.98, 0.68, 0.12]} />
          </mesh>
          {/* Subtle recessed glowing telemetry console band */}
          <mesh position={[0, -0.06, Math.sign(wz) * 0.03]} material={materials.cyanEmissive}>
            <boxGeometry args={[2.7, 0.14, 0.04]} />
          </mesh>
          {/* Translucent dark architectural glazing over the window */}
          <mesh position={[0, 0, Math.sign(wz) * 0.065]} material={materials.glassDark}>
            <boxGeometry args={[2.82, 0.54, 0.03]} />
          </mesh>
          {/* Vertical aluminum window mullions */}
          {([-0.92, 0, 0.92] as const).map(mx => (
            <mesh key={mx} position={[mx, 0, Math.sign(wz) * 0.075]} material={materials.metalFrame}>
              <boxGeometry args={[0.07, 0.58, 0.05]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Bolted personnel entrance, copper-orange cantilevered awning & unit sign */}
      <MaintenanceHatch position={[-1.48, 1.06, 1.71]} width={0.84} height={1.12} materials={materials} />
      <mesh position={[-1.48, 1.82, 1.86]} material={materials.orangeFrame} castShadow>
        <boxGeometry args={[1.18, 0.14, 0.42]} />
      </mesh>
      <UnitSignPlate code="AN-01" position={[-1.48, 2.18, 1.73]} width={0.94} height={0.34} materials={materials} />

      {/* Elevated slate-blue louvered compute core penthouse on roof */}
      <group position={[-0.78, 2.56, -0.18]}>
        <mesh position={[0, 0.54, 0]} material={materials.shellLight} castShadow receiveShadow>
          <boxGeometry args={[2.56, 1.02, 2.38]} />
        </mesh>
        {/* Dense cooling fin banks on front & side */}
        <mesh position={[0, 0.54, 1.21]} material={materials.coolerFins}>
          <boxGeometry args={[2.12, 0.72, 0.06]} />
        </mesh>
        <mesh position={[-1.3, 0.54, 0]} material={materials.coolerFins}>
          <boxGeometry args={[0.06, 0.72, 1.84]} />
        </mesh>
        {/* Crisp perimeter copper-orange cornice rails framing recessed mechanical roof */}
        <mesh position={[0, 1.07, 1.18]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[2.62, 0.12, 0.14]} />
        </mesh>
        <mesh position={[0, 1.07, -1.18]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[2.62, 0.12, 0.14]} />
        </mesh>
        <mesh position={[-1.24, 1.07, 0]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[0.14, 0.12, 2.28]} />
        </mesh>
        <mesh position={[1.24, 1.07, 0]} material={materials.orangeFrame} castShadow>
          <boxGeometry args={[0.14, 0.12, 2.28]} />
        </mesh>
        <mesh position={[0.25, 1.1, 0.1]} material={materials.metalFrame} castShadow>
          <boxGeometry args={[1.4, 0.1, 1.4]} />
        </mesh>
        <FlangedPipe position={[-0.75, 1.08, -0.62]} height={0.58} radius={0.1} withCap materials={materials} />
      </group>

      {/* Compact rooftop chiller unit & telemetry antenna mast + dish */}
      <CoolingFinTower position={[1.45, 2.56, 0.65]} width={0.92} height={0.86} depth={0.92} materials={materials} />
      <group position={[1.48, 2.56, -0.78]}>
        <mesh position={[0, 0.85, 0]} material={materials.metalFrame} castShadow>
          <cylinderGeometry args={[0.06, 0.12, 1.7, 8]} />
        </mesh>
        {/* Parabolic telemetry dish */}
        <mesh position={[-0.22, 1.2, 0.14]} rotation={[0.45, 0.4, 0]} material={materials.shellWhiteSmooth} castShadow>
          <cylinderGeometry args={[0.38, 0.08, 0.14, 12]} />
        </mesh>
        <mesh position={[0, 1.76, 0]} material={statusLamp}>
          <sphereGeometry args={[0.11, 10, 10]} />
        </mesh>
      </group>

      <PowerCableRun position={[0.4, 0.26, -1.9]} rotationY={Math.PI / 2} length={3.2} materials={materials} />
      <StackLight position={[2.12, 2.56, 1.42]} poleHeight={0.45} activeMaterial={statusLamp} materials={materials} />

      {(selected || hovered) && (
        <mesh
          position={[0, 0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={selected ? materials.cyanEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[3.05, selected ? 3.26 : 3.17, 36]} />
        </mesh>
      )}
    </group>
  )
}

/**
 * Sealed Future Logistics Center (LG-02).
 * Low-saturation, weathered architectural warehouse with closed ribbed security shutters,
 * structural cross-bracing, covered rooftop vents, concrete barriers, and hazard barricade.
 */
export function LogisticsLockedModel({
  materials,
  selected,
  hovered,
}: {
  materials: SharedMaterialSet
  selected: boolean
  hovered: boolean
}) {
  return (
    <group>
      <GroundContactShadow width={5.6} depth={5.1} y={0.025} materials={materials} />

      {/* Heavy concrete plinth */}
      <mesh position={[0, 0.22, 0]} material={materials.metalDark} castShadow receiveShadow>
        <boxGeometry args={[4.76, 0.28, 4.06]} />
      </mesh>
      {/* Main muted low-saturation warehouse hall */}
      <mesh position={[0, 1.38, 0]} material={materials.lockedMetal} castShadow receiveShadow>
        <boxGeometry args={[4.52, 2.1, 3.82]} />
      </mesh>
      {/* Corner pilasters & upper cornice */}
      {([-2.22, 2.22] as const).map(cx =>
        ([-1.88, 1.88] as const).map(cz => (
          <mesh key={`${cx},${cz}`} position={[cx, 1.38, cz]} material={materials.metalFrame} castShadow>
            <boxGeometry args={[0.26, 2.18, 0.26]} />
          </mesh>
        )),
      )}
      <mesh position={[0, 2.46, 0]} material={materials.metalFrame} castShadow>
        <boxGeometry args={[4.66, 0.16, 3.96]} />
      </mesh>
      {/* Stepped upper sealed mechanical penthouse */}
      <mesh position={[0, 3.04, -0.25]} material={materials.metalFrame} castShadow receiveShadow>
        <boxGeometry args={[2.86, 1.06, 2.38]} />
      </mesh>
      <mesh position={[0, 3.04, 0.96]} material={materials.ribbedDark}>
        <boxGeometry args={[2.2, 0.62, 0.08]} />
      </mesh>
      <FlangedPipe position={[1.15, 3.56, -0.9]} height={0.62} radius={0.11} withCap materials={materials} />

      {/* Closed ribbed steel security shutters (north intake & south dock) */}
      <mesh position={[0, 1.04, -1.94]} material={materials.ribbedShutter}>
        <boxGeometry args={[2.16, 1.48, 0.12]} />
      </mesh>
      <mesh position={[0, 1.04, 1.94]} material={materials.ribbedShutter}>
        <boxGeometry args={[2.16, 1.48, 0.12]} />
      </mesh>
      <UnitSignPlate code="LG-02" position={[1.45, 1.96, 1.95]} width={0.94} height={0.34} materials={materials} />

      {/* Front concrete jersey barriers & striped hazard barricade marking locked expansion */}
      <group position={[0, 0.36, 2.24]}>
        <mesh material={materials.warningStripe} castShadow>
          <boxGeometry args={[3.72, 0.2, 0.14]} />
        </mesh>
        {([-1.55, 0, 1.55] as const).map(bx => (
          <group key={bx} position={[bx, -0.06, 0]}>
            <mesh material={materials.metalDark} castShadow>
              <boxGeometry args={[0.2, 0.56, 0.26]} />
            </mesh>
            <mesh position={[0, 0.32, 0]} material={materials.orangeDark}>
              <boxGeometry args={[0.14, 0.08, 0.14]} />
            </mesh>
          </group>
        ))}
      </group>

      {(selected || hovered) && (
        <mesh
          position={[0, 0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={selected ? materials.amberEmissive : materials.shellWhiteSmooth}
        >
          <ringGeometry args={[3.15, selected ? 3.36 : 3.27, 36]} />
        </mesh>
      )}
    </group>
  )
}

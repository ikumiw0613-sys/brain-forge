import { PALETTE } from '../models/sharedMaterials'

export function FactoryLighting() {
  return (
    <>
      <color attach="background" args={[PALETTE.sky]} />
      <fog attach="fog" args={[PALETTE.fog, 54, 118]} />

      {/* Bright daylight ambient & sky-ground hemisphere bounce */}
      <ambientLight intensity={0.42} color="#F2F6F8" />
      <hemisphereLight args={['#F5FAFF', '#8D958B', 0.72]} />

      {/* Primary daytime directional sunlight casting crisp grounded shadows */}
      <directionalLight
        position={[24, 34, 18]}
        intensity={1.65}
        color="#FFF9EE"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={5}
        shadow-camera-far={90}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
      />

      {/* Cool fill light from the opposite quadrant so shaded metal frames stay readable */}
      <directionalLight position={[-18, 16, -16]} intensity={0.42} color="#CBE3F5" />
    </>
  )
}

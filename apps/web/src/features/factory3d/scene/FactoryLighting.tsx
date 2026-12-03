import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { PALETTE } from '../models/sharedMaterials'

export function FactoryLighting() {
  const { gl, scene } = useThree()

  useEffect(() => {
    // Offline procedural IBL environment map so steel frames, anodized orange trim,
    // chrome pistons, and glass bays catch crisp metallic specular reflections with zero network calls.
    const pmrem = new THREE.PMREMGenerator(gl)
    const roomEnv = new RoomEnvironment()
    const renderTarget = pmrem.fromScene(roomEnv, 0.04)
    const prevEnv = scene.environment
    const prevIntensity = scene.environmentIntensity

    scene.environment = renderTarget.texture
    scene.environmentIntensity = 0.36

    return () => {
      scene.environment = prevEnv
      scene.environmentIntensity = prevIntensity
      renderTarget.dispose()
      roomEnv.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])

  return (
    <>
      <color attach="background" args={[PALETTE.sky]} />
      <fog attach="fog" args={[PALETTE.fog, 66, 140]} />

      {/* Restrained sky-to-ground ambient bounce so sunlit concrete & cast shadows maintain crisp contrast */}
      <ambientLight intensity={0.08} color="#EAF1F6" />
      <hemisphereLight args={['#CFE5FA', '#6E695E', 0.44]} />

      {/* Crisp daytime directional sunlight casting dramatic diagonal industrial shadows */}
      <directionalLight
        position={[28, 30, 14]}
        intensity={2.75}
        color="#FFF2DC"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={6}
        shadow-camera-far={96}
        shadow-bias={-0.00028}
        shadow-normalBias={0.03}
        shadow-radius={1.5}
      />

      {/* Cool sky fill light from the rear-left quadrant for blue-slate shadow readability */}
      <directionalLight position={[-20, 16, -16]} intensity={0.32} color="#9BC4E8" />
    </>
  )
}

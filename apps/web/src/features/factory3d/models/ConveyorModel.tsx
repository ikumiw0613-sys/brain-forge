import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { computeBeltAdvance } from '../adapters/animationMapper'
import { CONVEYOR_ROUTES } from '../adapters/coordinateMapper'
import type { ConveyorRoute } from '../adapters/coordinateMapper'
import type { ConveyorRenderState } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import { createConveyorBeltTexture, PALETTE } from './sharedMaterials'
import type { SharedMaterialSet } from './sharedMaterials'

type SegmentData = {
  midX: number
  midY: number
  midZ: number
  length: number
  angleY: number
}

function buildSegments(route: ConveyorRoute): SegmentData[] {
  const segments: SegmentData[] = []
  for (let i = 1; i < route.waypoints.length; i++) {
    const [x1, y1, z1] = route.waypoints[i - 1]
    const [x2, y2, z2] = route.waypoints[i]
    const dx = x2 - x1
    const dz = z2 - z1
    const length = Math.hypot(dx, dz)
    if (length < 0.01) continue
    segments.push({
      midX: (x1 + x2) / 2,
      midY: (y1 + y2) / 2,
      midZ: (z1 + z2) / 2,
      length,
      angleY: Math.atan2(dx, dz),
    })
  }
  return segments
}

function ConveyorRouteMesh({
  route,
  state,
  speed,
  emphasizeRoutes,
  materials,
}: {
  route: ConveyorRoute
  state: ConveyorRenderState
  speed: ConveyorSpeed
  emphasizeRoutes: boolean
  materials: SharedMaterialSet
}) {
  const segments = useMemo(() => buildSegments(route), [route])
  const beltTextures = useMemo(
    () => segments.map(seg => {
      const tex = createConveyorBeltTexture()
      tex.repeat.set(1, Math.max(1, seg.length * 1.1))
      return tex
    }),
    [segments],
  )
  useEffect(() => () => {
    for (const tex of beltTextures) tex.dispose()
  }, [beltTextures])

  const rollerRefs = useRef<Array<THREE.Mesh | null>>([])

  useFrame((_, delta) => {
    const step = computeBeltAdvance(delta, state.active, speed)
    if (step === 0) return
    for (const tex of beltTextures) {
      // Texture moves along positive local Z direction (+forward along conveyor)
      tex.offset.y = (tex.offset.y - step) % 1
    }
    for (const roller of rollerRefs.current) {
      if (roller) roller.rotation.x += step * 4.5
    }
  })

  if (route.kind === 'analysis') {
    // Ground-level armored data conduit connecting Factory to Analysis Lab
    return (
      <group name={`conveyor-${route.id}`}>
        {segments.map((seg, idx) => (
          <group key={idx} position={[seg.midX, seg.midY, seg.midZ]} rotation={[0, seg.angleY, 0]}>
            <mesh material={materials.metalDark} receiveShadow castShadow>
              <boxGeometry args={[route.beltWidth, 0.14, seg.length]} />
            </mesh>
            <mesh position={[0, 0.08, 0]} material={emphasizeRoutes ? materials.cyanEmissive : materials.metalFrame}>
              <boxGeometry args={[0.12, 0.04, seg.length]} />
            </mesh>
          </group>
        ))}
      </group>
    )
  }

  const railMaterial = !state.installed
    ? materials.lockedMetal
    : emphasizeRoutes || state.highlighted
      ? materials.cyanEmissive
      : route.kind === 'sorting'
        ? materials.orangeFrame
        : materials.metalFrame

  const rollerIndices: number[] = []
  let rollerCounter = 0

  return (
    <group name={`conveyor-${route.id}`}>
      {segments.map((seg, segIdx) => {
        const supportCount = Math.max(2, Math.floor(seg.length / 2.2) + 1)
        const rollerCount = Math.max(2, Math.floor(seg.length / 0.85))
        return (
          <group key={segIdx} position={[seg.midX, seg.midY, seg.midZ]} rotation={[0, seg.angleY, 0]}>
            {/* Belt deck structure */}
            <mesh position={[0, -0.09, 0]} material={materials.metalDark} castShadow receiveShadow>
              <boxGeometry args={[route.beltWidth + 0.16, 0.16, seg.length]} />
            </mesh>
            {/* Moving textured belt surface */}
            <mesh position={[0, 0, 0]} receiveShadow>
              <boxGeometry args={[route.beltWidth, 0.04, seg.length]} />
              <meshStandardMaterial
                map={beltTextures[segIdx]}
                color={state.installed ? '#FFFFFF' : '#8A9196'}
                roughness={0.78}
                metalness={0.12}
              />
            </mesh>
            {/* Left & right side guard rails */}
            {([-1, 1] as const).map(side => (
              <group key={side} position={[side * (route.beltWidth / 2 + 0.07), 0.05, 0]}>
                <mesh material={materials.metalFrame} castShadow>
                  <boxGeometry args={[0.1, 0.18, seg.length]} />
                </mesh>
                <mesh position={[0, 0.1, 0]} material={railMaterial}>
                  <boxGeometry args={[0.045, 0.04, seg.length]} />
                </mesh>
              </group>
            ))}
            {/* Support legs grounded to concrete floor */}
            {Array.from({ length: supportCount }, (_, sIdx) => {
              const zOffset = -seg.length / 2 + 0.35 + (sIdx * Math.max(0, seg.length - 0.7)) / Math.max(1, supportCount - 1)
              const legHeight = Math.max(0.2, seg.midY - 0.16)
              return (
                <group key={sIdx} position={[0, -legHeight / 2 - 0.14, zOffset]}>
                  <mesh position={[-route.beltWidth / 2, 0, 0]} material={materials.metalFrame} castShadow>
                    <boxGeometry args={[0.1, legHeight, 0.1]} />
                  </mesh>
                  <mesh position={[route.beltWidth / 2, 0, 0]} material={materials.metalFrame} castShadow>
                    <boxGeometry args={[0.1, legHeight, 0.1]} />
                  </mesh>
                  <mesh position={[0, -legHeight / 2 + 0.05, 0]} material={materials.metalDark}>
                    <boxGeometry args={[route.beltWidth + 0.14, 0.08, 0.14]} />
                  </mesh>
                </group>
              )
            })}
            {/* Rotating rollers beneath belt edges */}
            {Array.from({ length: rollerCount }, (_, rIdx) => {
              const refIndex = rollerCounter++
              rollerIndices.push(refIndex)
              const zPos = -seg.length / 2 + (rIdx + 0.5) * (seg.length / rollerCount)
              return (
                <mesh
                  key={rIdx}
                  ref={node => { rollerRefs.current[refIndex] = node }}
                  position={[0, -0.02, zPos]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.05, 0.05, route.beltWidth - 0.08, 8]} />
                  <meshStandardMaterial color={PALETTE.shellMid} roughness={0.4} metalness={0.7} />
                </mesh>
              )
            })}
          </group>
        )
      })}
      {/* Corner turntable pads at intermediate waypoints */}
      {route.waypoints.slice(1, -1).map(([wx, wy, wz], idx) => (
        <group key={idx} position={[wx, wy, wz]}>
          <mesh position={[0, -0.07, 0]} material={materials.metalDark} castShadow receiveShadow>
            <boxGeometry args={[route.beltWidth + 0.24, 0.18, route.beltWidth + 0.24]} />
          </mesh>
          <mesh position={[0, 0.02, 0]} material={materials.metalFrame} receiveShadow>
            <cylinderGeometry args={[route.beltWidth * 0.48, route.beltWidth * 0.48, 0.04, 16]} />
          </mesh>
          <mesh position={[0, -wy / 2 - 0.06, 0]} material={materials.metalFrame} castShadow>
            <cylinderGeometry args={[0.22, 0.28, Math.max(0.2, wy - 0.14), 10]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export function ConveyorNetworkModel({
  conveyors,
  speed,
  emphasizeRoutes,
  materials,
}: {
  conveyors: readonly ConveyorRenderState[]
  speed: ConveyorSpeed
  emphasizeRoutes: boolean
  materials: SharedMaterialSet
}) {
  const stateById = useMemo(
    () => Object.fromEntries(conveyors.map(item => [item.id, item])) as Record<string, ConveyorRenderState>,
    [conveyors],
  )
  return (
    <group name="conveyor-network">
      {CONVEYOR_ROUTES.map(route => (
        <ConveyorRouteMesh
          key={route.id}
          route={route}
          state={stateById[route.id]}
          speed={speed}
          emphasizeRoutes={emphasizeRoutes}
          materials={materials}
        />
      ))}
    </group>
  )
}

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { computeBeltAdvance } from '../adapters/animationMapper'
import { CONVEYOR_ROUTES } from '../adapters/coordinateMapper'
import type { ConveyorRoute } from '../adapters/coordinateMapper'
import type { ConveyorRenderState } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import { createConveyorBeltTextures } from './sharedMaterials'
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
  const beltTexturePairs = useMemo(
    () => segments.map(seg => {
      const pair = createConveyorBeltTextures()
      const repeatY = Math.max(1, seg.length * 1.15)
      pair.map.repeat.set(1, repeatY)
      pair.bumpMap.repeat.set(1, repeatY)
      return pair
    }),
    [segments],
  )
  useEffect(() => () => {
    for (const pair of beltTexturePairs) {
      pair.map.dispose()
      pair.bumpMap.dispose()
    }
  }, [beltTexturePairs])

  const rollerRefs = useRef<Array<THREE.Mesh | null>>([])
  const turntableRefs = useRef<Array<THREE.Mesh | null>>([])
  const motorShaftRefs = useRef<Array<THREE.Mesh | null>>([])

  useFrame((_, delta) => {
    const step = computeBeltAdvance(delta, state.active, speed)
    if (step === 0) return
    for (const pair of beltTexturePairs) {
      // Advance UV along +Z forward travel direction (v=1 at -Z start -> v=0 at +Z end)
      const nextOffset = (pair.map.offset.y + step) % 1
      pair.map.offset.y = nextOffset
      pair.bumpMap.offset.y = nextOffset
    }
    for (const roller of rollerRefs.current) {
      if (roller) roller.rotation.x += step * 4.8
    }
    for (const disc of turntableRefs.current) {
      if (disc) disc.rotation.y += step * 2.2
    }
    for (const shaft of motorShaftRefs.current) {
      if (shaft) shaft.rotation.x += step * 7.5
    }
  })

  if (route.kind === 'analysis') {
    // Ground-level armored fiber & telemetry cable tray connecting Line A to Analysis Lab
    return (
      <group name={`conveyor-${route.id}`}>
        {segments.map((seg, idx) => {
          const clampCount = Math.max(2, Math.floor(seg.length / 0.9))
          return (
            <group key={idx} position={[seg.midX, seg.midY, seg.midZ]} rotation={[0, seg.angleY, 0]}>
              <mesh position={[0, -0.04, 0]} material={materials.metalDark} receiveShadow castShadow>
                <boxGeometry args={[route.beltWidth + 0.12, 0.14, seg.length + 0.16]} />
              </mesh>
              <mesh position={[-0.1, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.cableRubber}>
                <cylinderGeometry args={[0.045, 0.045, seg.length + 0.12, 8]} />
              </mesh>
              <mesh position={[0.1, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.cableRubber}>
                <cylinderGeometry args={[0.045, 0.045, seg.length + 0.12, 8]} />
              </mesh>
              <mesh position={[0, 0.07, 0]} material={emphasizeRoutes ? materials.cyanEmissive : materials.coolerSlate}>
                <boxGeometry args={[0.07, 0.03, seg.length]} />
              </mesh>
              {Array.from({ length: clampCount }, (_, cIdx) => {
                const cz = -seg.length / 2 + (cIdx + 0.5) * (seg.length / clampCount)
                return (
                  <mesh key={cIdx} position={[0, 0.05, cz]} material={materials.metalFrame}>
                    <boxGeometry args={[route.beltWidth + 0.16, 0.1, 0.09]} />
                  </mesh>
                )
              })}
            </group>
          )
        })}
      </group>
    )
  }

  const railTrimMaterial = !state.installed
    ? materials.lockedMetal
    : emphasizeRoutes || state.highlighted
      ? materials.cyanEmissive
      : route.kind === 'sorting'
        ? materials.orangeFrame
        : state.active
          ? materials.cyanEmissive
          : materials.coolerSlate

  let rollerCounter = 0

  return (
    <group name={`conveyor-${route.id}`}>
      {segments.map((seg, segIdx) => {
        const spanLength = seg.length + 0.16
        const supportCount = Math.max(2, Math.floor(seg.length / 2.0) + 1)
        const rollerCount = Math.max(2, Math.floor(seg.length / 0.72))
        const ribCount = Math.max(2, Math.floor(seg.length / 1.05))
        const legHeight = Math.max(0.2, seg.midY - 0.18)
        const hasDriveMotor = seg.length >= 1.9 && state.installed

        return (
          <group key={segIdx} position={[seg.midX, seg.midY, seg.midZ]} rotation={[0, seg.angleY, 0]}>
            {/* Ground contact shadow directly beneath conveyor span */}
            <mesh
              position={[0, -seg.midY + 0.02, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              material={materials.contactShadow}
              renderOrder={1}
            >
              <planeGeometry args={[route.beltWidth + 0.7, spanLength + 0.25]} />
            </mesh>

            {/* Heavy cast-steel trough chassis */}
            <mesh position={[0, -0.1, 0]} material={materials.metalDark} castShadow receiveShadow>
              <boxGeometry args={[route.beltWidth + 0.2, 0.18, spanLength]} />
            </mesh>
            {/* Lower structural truss spine */}
            <mesh position={[0, -0.22, 0]} material={materials.metalFrame} castShadow>
              <boxGeometry args={[route.beltWidth - 0.12, 0.08, spanLength - 0.1]} />
            </mesh>

            {/* Moving embossed slatted belt deck */}
            <mesh position={[0, 0.01, 0]} receiveShadow>
              <boxGeometry args={[route.beltWidth, 0.045, spanLength]} />
              <meshStandardMaterial
                map={beltTexturePairs[segIdx].map}
                bumpMap={beltTexturePairs[segIdx].bumpMap}
                bumpScale={0.028}
                color={state.installed ? '#FFFFFF' : '#7E868C'}
                roughness={0.68}
                metalness={0.28}
              />
            </mesh>

            {/* Metallic side guard channels with upper guide rail & structural side ribs */}
            {([-1, 1] as const).map(side => (
              <group key={side} position={[side * (route.beltWidth / 2 + 0.085), 0.04, 0]}>
                <mesh material={materials.metalFrame} castShadow>
                  <boxGeometry args={[0.12, 0.22, spanLength]} />
                </mesh>
                <mesh position={[0, 0.12, 0]} material={materials.shellLight} castShadow>
                  <boxGeometry args={[0.09, 0.05, spanLength]} />
                </mesh>
                <mesh position={[side * 0.062, 0.04, 0]} material={railTrimMaterial}>
                  <boxGeometry args={[0.025, 0.05, spanLength - 0.12]} />
                </mesh>
                {Array.from({ length: ribCount }, (_, rIdx) => {
                  const rz = -seg.length / 2 + (rIdx + 0.5) * (seg.length / ribCount)
                  return (
                    <mesh key={rIdx} position={[side * 0.02, -0.02, rz]} material={materials.metalDark}>
                      <boxGeometry args={[0.14, 0.26, 0.07]} />
                    </mesh>
                  )
                })}
              </group>
            ))}

            {/* Visible 3D rotating steel rollers along bed edges & end transitions */}
            {Array.from({ length: rollerCount }, (_, rIdx) => {
              const refIndex = rollerCounter++
              const zPos = -seg.length / 2 + (rIdx + 0.5) * (seg.length / rollerCount)
              return (
                <mesh
                  key={rIdx}
                  ref={node => { rollerRefs.current[refIndex] = node }}
                  position={[0, 0.015, zPos]}
                  rotation={[0, 0, Math.PI / 2]}
                  material={materials.chromeSteel}
                >
                  <cylinderGeometry args={[0.048, 0.048, route.beltWidth + 0.12, 8]} />
                </mesh>
              )
            })}

            {/* Grounded H-frame support stanchions with bolted baseplates */}
            {Array.from({ length: supportCount }, (_, sIdx) => {
              const zOffset = -seg.length / 2 + 0.32 + (sIdx * Math.max(0, seg.length - 0.64)) / Math.max(1, supportCount - 1)
              return (
                <group key={sIdx} position={[0, -legHeight / 2 - 0.18, zOffset]}>
                  <mesh position={[-route.beltWidth / 2 - 0.02, 0, 0]} material={materials.metalFrame} castShadow>
                    <boxGeometry args={[0.11, legHeight, 0.11]} />
                  </mesh>
                  <mesh position={[route.beltWidth / 2 + 0.02, 0, 0]} material={materials.metalFrame} castShadow>
                    <boxGeometry args={[0.11, legHeight, 0.11]} />
                  </mesh>
                  <mesh position={[0, 0.04, 0]} material={materials.metalDark}>
                    <boxGeometry args={[route.beltWidth + 0.08, 0.07, 0.08]} />
                  </mesh>
                  <mesh position={[0, -legHeight / 2 + 0.04, 0]} material={materials.metalDark} receiveShadow>
                    <boxGeometry args={[route.beltWidth + 0.34, 0.08, 0.22]} />
                  </mesh>
                </group>
              )
            })}

            {/* Compact side-mounted drive motor & spinning coupling synchronized to belt motion */}
            {hasDriveMotor && (
              <group position={[route.beltWidth / 2 + 0.26, -0.1, 0]}>
                <mesh material={materials.metalDark} castShadow>
                  <boxGeometry args={[0.26, 0.26, 0.34]} />
                </mesh>
                <mesh position={[0.18, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.coolerSlate} castShadow>
                  <cylinderGeometry args={[0.12, 0.12, 0.32, 10]} />
                </mesh>
                <mesh
                  ref={node => { motorShaftRefs.current[segIdx] = node }}
                  position={[0.36, 0, 0]}
                  material={materials.chromeSteel}
                >
                  <boxGeometry args={[0.04, 0.16, 0.04]} />
                </mesh>
                <mesh position={[0.18, 0.14, 0]} material={state.active ? materials.cyanEmissive : materials.orangeDark}>
                  <boxGeometry args={[0.12, 0.06, 0.12]} />
                </mesh>
              </group>
            )}
          </group>
        )
      })}

      {/* Sleek chamfered cylindrical corner turn housings with rotating turntable disc */}
      {route.waypoints.slice(1, -1).map(([wx, wy, wz], idx) => (
        <group key={idx} position={[wx, wy, wz]}>
          <mesh position={[0, -0.06, 0]} material={materials.metalDark} castShadow receiveShadow>
            <cylinderGeometry args={[route.beltWidth * 0.56, route.beltWidth * 0.58, 0.24, 12]} />
          </mesh>
          <mesh position={[0, 0.07, 0]} material={materials.metalFrame} castShadow>
            <cylinderGeometry args={[route.beltWidth * 0.54, route.beltWidth * 0.56, 0.08, 12]} />
          </mesh>
          <mesh
            ref={node => { turntableRefs.current[idx] = node }}
            position={[0, 0.055, 0]}
            material={materials.ribbedDark}
            receiveShadow
          >
            <cylinderGeometry args={[route.beltWidth * 0.44, route.beltWidth * 0.44, 0.08, 16]} />
          </mesh>
          <mesh position={[0, 0.115, 0]} rotation={[-Math.PI / 2, 0, 0]} material={railTrimMaterial}>
            <ringGeometry args={[route.beltWidth * 0.43, route.beltWidth * 0.5, 16]} />
          </mesh>
          <mesh position={[0, -wy / 2 - 0.06, 0]} material={materials.metalFrame} castShadow>
            <cylinderGeometry args={[0.2, 0.26, Math.max(0.2, wy - 0.16), 12]} />
          </mesh>
          <mesh position={[0, -wy + 0.04, 0]} material={materials.metalDark} receiveShadow>
            <cylinderGeometry args={[0.36, 0.4, 0.08, 12]} />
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

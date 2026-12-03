import { memo, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { EQUIPMENT_PLACEMENTS, FACTORY_GROUND_SIZE } from '../adapters/coordinateMapper'
import {
  createConcreteTextures,
  createDrainGrateTexture,
  createFloorStencilTexture,
  createWarningStripeTexture,
  PALETTE,
} from '../models/sharedMaterials'

type TreeSpec = readonly [x: number, z: number, scale: number, palette: 'gold' | 'amber' | 'green']

const PERIMETER_TREES: readonly TreeSpec[] = [
  // Prominent warm golden-autumn showcase cluster in foreground-right (mirroring reference image)
  [9.6, 12.6, 1.48, 'gold'],
  [12.0, 13.9, 1.24, 'amber'],
  [7.3, 14.3, 1.06, 'gold'],
  [1.6, 14.1, 1.12, 'amber'],
  // Perimeter natural contrast framing
  [-19.8, 11.4, 1.18, 'green'],
  [-21.0, 8.0, 0.96, 'gold'],
  [-19.2, -11.4, 1.25, 'green'],
  [-16.2, -14.8, 0.98, 'amber'],
  [-3.8, -15.2, 1.08, 'green'],
  [11.4, -15.0, 1.18, 'gold'],
  [21.6, -11.6, 1.15, 'green'],
  [22.4, -8.2, 0.98, 'amber'],
  [22.2, 2.6, 1.05, 'green'],
  [21.4, 12.0, 1.28, 'gold'],
]

const GRASS_MOUNDS: readonly (readonly [x: number, z: number, w: number, d: number])[] = [
  [-20.2, 10.2, 7.2, 8.6],
  [-17.2, -14.4, 10.6, 5.2],
  [9.8, 13.8, 12.2, 6.2],
  [21.6, -9.8, 6.8, 9.2],
  [21.4, 11.6, 6.8, 7.2],
  [-3.4, -15.0, 8.2, 4.0],
]

/**
 * Rich multi-layered stylized industrial-park tree (autumn gold & pine green) with contact shadow.
 */
function StylizedTree({
  x,
  z,
  scale,
  palette,
  shadowMat,
}: {
  x: number
  z: number
  scale: number
  palette: TreeSpec[3]
  shadowMat: THREE.Material
}) {
  const leafMain = palette === 'gold' ? PALETTE.foliageGold
    : palette === 'amber' ? PALETTE.foliageAmber : PALETTE.foliageGreen
  const leafLight = palette === 'gold' ? PALETTE.foliageLight
    : palette === 'amber' ? PALETTE.foliageGold : '#5F8753'
  const leafDeep = palette === 'gold' ? '#C48A25'
    : palette === 'amber' ? '#A6681B' : '#395735'

  return (
    <group position={[x, 0, z]} scale={scale}>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} material={shadowMat}>
        <planeGeometry args={[2.3, 2.3]} />
      </mesh>
      {/* Tapered trunk with root flare */}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.13, 0.24, 1.44, 7]} />
        <meshStandardMaterial color={PALETTE.trunk} roughness={0.92} />
      </mesh>
      {/* Layered sculptural foliage crown clusters */}
      <mesh position={[0, 1.98, 0]} castShadow receiveShadow>
        <dodecahedronGeometry args={[0.92, 1]} />
        <meshStandardMaterial color={leafMain} roughness={0.82} />
      </mesh>
      <mesh position={[0.48, 1.66, 0.36]} castShadow receiveShadow>
        <dodecahedronGeometry args={[0.64, 1]} />
        <meshStandardMaterial color={leafLight} roughness={0.78} />
      </mesh>
      <mesh position={[-0.46, 1.72, -0.3]} castShadow receiveShadow>
        <dodecahedronGeometry args={[0.62, 1]} />
        <meshStandardMaterial color={leafDeep} roughness={0.86} />
      </mesh>
      <mesh position={[-0.22, 2.42, 0.22]} castShadow>
        <dodecahedronGeometry args={[0.52, 1]} />
        <meshStandardMaterial color={leafLight} roughness={0.78} />
      </mesh>
      <mesh position={[0.26, 1.54, -0.44]} castShadow>
        <dodecahedronGeometry args={[0.5, 1]} />
        <meshStandardMaterial color={leafMain} roughness={0.84} />
      </mesh>
    </group>
  )
}

export const FactoryGround = memo(function FactoryGround({
  contactShadowMaterial,
}: {
  contactShadowMaterial: THREE.Material
}) {
  const concrete = useMemo(() => createConcreteTextures(), [])
  const warningTexture = useMemo(() => createWarningStripeTexture(), [])
  const drainTexture = useMemo(() => createDrainGrateTexture(), [])
  const expansionATexture = useMemo(() => createFloorStencilTexture('EXPANSION ZONE A', '#D9853B'), [])
  const expansionBTexture = useMemo(() => createFloorStencilTexture('EXPANSION ZONE B', '#6F8FA4'), [])

  useEffect(() => () => {
    concrete.map.dispose()
    concrete.bumpMap.dispose()
    concrete.roughnessMap.dispose()
    warningTexture.dispose()
    drainTexture.dispose()
    expansionATexture.dispose()
    expansionBTexture.dispose()
  }, [concrete, warningTexture, drainTexture, expansionATexture, expansionBTexture])

  const placements = Object.values(EQUIPMENT_PLACEMENTS)

  // Compute perimeter fence post coordinates around concrete yard
  const fencePosts = useMemo(() => {
    const posts: Array<[number, number]> = []
    const halfW = FACTORY_GROUND_SIZE.width / 2 - 1.2
    const halfD = FACTORY_GROUND_SIZE.depth / 2 - 1.2
    for (let x = -halfW; x <= halfW; x += 3.6) {
      posts.push([x, -halfD], [x, halfD])
    }
    for (let z = -halfD + 3.6; z < halfD; z += 3.6) {
      posts.push([-halfW, z], [halfW, z])
    }
    return posts
  }, [])

  // InstancedMesh for perimeter fence posts (single draw call)
  const fencePostsRef = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const mesh = fencePostsRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    for (let i = 0; i < fencePosts.length; i++) {
      const [px, pz] = fencePosts[i]
      dummy.position.set(px + 1.5, 0.72, pz)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [fencePosts])

  // InstancedMesh for walkway safety bollards (single draw call)
  const bollardCoords = useMemo<readonly [number, number][]>(() => [
    [-16.0, 1.9], [-13.5, 1.9], [-8.0, 1.9], [-4.5, 1.9], [-1.0, 1.9], [2.4, 1.9], [8.8, 1.9], [12.2, 1.9], [17.8, 1.9],
    [-16.0, 3.5], [-13.5, 3.5], [-8.0, 3.5], [-4.5, 3.5], [-1.0, 3.5], [2.4, 3.5], [8.8, 3.5], [12.2, 3.5], [17.8, 3.5],
  ], [])
  const bollardsRef = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const mesh = bollardsRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    for (let i = 0; i < bollardCoords.length; i++) {
      const [bx, bz] = bollardCoords[i]
      dummy.position.set(bx, 0.28, bz)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [bollardCoords])

  const halfW = FACTORY_GROUND_SIZE.width / 2 - 1.2
  const halfD = FACTORY_GROUND_SIZE.depth / 2 - 1.2
  const spanX = FACTORY_GROUND_SIZE.width - 2.4
  const spanZ = FACTORY_GROUND_SIZE.depth - 2.4

  return (
    <group name="factory-ground">
      {/* Extended outer terrain industrial plain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.09, 0]} receiveShadow>
        <planeGeometry args={[130, 110]} />
        <meshStandardMaterial color="#B5B4AC" roughness={0.94} />
      </mesh>

      {/* Main modular concrete panel slab yard with bump & roughness detail */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.5, 0, 0]} receiveShadow>
        <planeGeometry args={[FACTORY_GROUND_SIZE.width, FACTORY_GROUND_SIZE.depth]} />
        <meshStandardMaterial
          map={concrete.map}
          bumpMap={concrete.bumpMap}
          bumpScale={0.025}
          roughnessMap={concrete.roughnessMap}
          roughness={0.86}
          metalness={0.05}
        />
      </mesh>

      {/* Recessed dark industrial tarmac apron framing the active production spine */}
      <mesh position={[1.6, 0.012, -4.1]} receiveShadow>
        <boxGeometry args={[34.2, 0.024, 11.4]} />
        <meshStandardMaterial color="#6D7278" roughness={0.86} metalness={0.08} />
      </mesh>
      <mesh position={[1.6, 0.02, -4.1]} receiveShadow>
        <boxGeometry args={[33.6, 0.02, 10.8]} />
        <meshStandardMaterial color="#ABA9A2" roughness={0.88} metalness={0.04} />
      </mesh>
      {/* Darker machinery corridor strips beneath main conveyors & machines */}
      <mesh position={[1.6, 0.026, -4.0]} receiveShadow>
        <boxGeometry args={[30.5, 0.016, 8.6]} />
        <meshStandardMaterial color="#8E9194" roughness={0.84} metalness={0.08} />
      </mesh>

      {/* Support & expansion concrete zone inlay */}
      <mesh position={[1.6, 0.012, 7.1]} receiveShadow>
        <boxGeometry args={[34.2, 0.024, 6.8]} />
        <meshStandardMaterial color="#BDBBB3" roughness={0.88} />
      </mesh>

      {/* Internal maintenance walkway / road between production & support zones */}
      <mesh position={[1.5, 0.022, 2.7]} receiveShadow>
        <boxGeometry args={[38.8, 0.026, 1.56]} />
        <meshStandardMaterial color={PALETTE.groundWalkway} roughness={0.82} />
      </mesh>
      {/* Walkway safety shoulder stripes */}
      <mesh position={[1.5, 0.038, 1.98]} receiveShadow>
        <boxGeometry args={[38.2, 0.01, 0.09]} />
        <meshStandardMaterial color={PALETTE.orangeFrame} roughness={0.55} />
      </mesh>
      <mesh position={[1.5, 0.038, 3.42]} receiveShadow>
        <boxGeometry args={[38.2, 0.01, 0.09]} />
        <meshStandardMaterial color={PALETTE.orangeFrame} roughness={0.55} />
      </mesh>
      {/* Painted pedestrian crosswalk zebra bars at major facility crossings */}
      {([-10.5, 5.5, 15.0] as const).map(cx => (
        <group key={cx} position={[cx, 0.039, 2.7]}>
          {([-0.46, -0.15, 0.15, 0.46] as const).map(cz => (
            <mesh key={cz} position={[0, 0, cz]} receiveShadow>
              <boxGeometry args={[1.45, 0.008, 0.14]} />
              <meshStandardMaterial color="#E6E4DC" roughness={0.75} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Slotted cast-iron drainage trenches along walkway edges & north utility corridor */}
      <mesh position={[1.5, 0.024, 1.72]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[36.5, 0.34]} />
        <meshStandardMaterial map={drainTexture} roughness={0.6} metalness={0.55} />
      </mesh>
      <mesh position={[1.5, 0.024, 3.68]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[36.5, 0.34]} />
        <meshStandardMaterial map={drainTexture} roughness={0.6} metalness={0.55} />
      </mesh>
      <mesh position={[1.5, 0.024, -9.8]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[35.5, 0.32]} />
        <meshStandardMaterial map={drainTexture} roughness={0.6} metalness={0.55} />
      </mesh>

      {/* Low steel walkway safety rail segments (respecting conveyor & cable crossing gaps) */}
      {([-14.8, -6.2, 0.7, 10.5] as const).map(rx => (
        <group key={rx}>
          <mesh position={[rx, 0.46, 1.9]} castShadow>
            <boxGeometry args={[2.5, 0.055, 0.055]} />
            <meshStandardMaterial color={PALETTE.metalFrame} roughness={0.42} metalness={0.62} />
          </mesh>
          <mesh position={[rx, 0.46, 3.5]} castShadow>
            <boxGeometry args={[2.5, 0.055, 0.055]} />
            <meshStandardMaterial color={PALETTE.metalFrame} roughness={0.42} metalness={0.62} />
          </mesh>
        </group>
      ))}

      {/* Instanced walkway safety bollards */}
      <instancedMesh ref={bollardsRef} args={[undefined, undefined, bollardCoords.length]} castShadow>
        <cylinderGeometry args={[0.065, 0.08, 0.52, 8]} />
        <meshStandardMaterial color={PALETTE.orangeFrame} roughness={0.44} metalness={0.32} />
      </instancedMesh>

      {/* Dedicated Future Expansion Zones (reserved clean concrete pads for factory growth) */}
      <mesh position={[-4.2, 0.032, 7.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6.6, 3.2]} />
        <meshStandardMaterial map={expansionATexture} transparent roughness={0.78} />
      </mesh>
      <mesh position={[3.6, 0.032, -11.1]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6.2, 2.3]} />
        <meshStandardMaterial map={expansionBTexture} transparent roughness={0.78} />
      </mesh>

      {/* Beveled equipment foundation plinths + threshold warning stripes */}
      {placements.map(equipment => {
        const [w, d] = equipment.footprint
        const [x, , z] = equipment.position
        return (
          <group key={equipment.id} position={[x, 0, z]}>
            {/* Outer foundation curb */}
            <mesh position={[0, 0.055, 0]} receiveShadow castShadow>
              <boxGeometry args={[w + 0.68, 0.11, d + 0.68]} />
              <meshStandardMaterial color="#676E74" roughness={0.8} metalness={0.14} />
            </mesh>
            {/* Upper concrete pad deck */}
            <mesh position={[0, 0.115, 0]} receiveShadow>
              <boxGeometry args={[w + 0.48, 0.05, d + 0.48]} />
              <meshStandardMaterial color={PALETTE.groundPad} roughness={0.82} metalness={0.08} />
            </mesh>
            {/* Front & rear caution apron strips */}
            <mesh position={[0, 0.145, d / 2 + 0.18]} receiveShadow>
              <boxGeometry args={[w + 0.34, 0.012, 0.17]} />
              <meshStandardMaterial map={warningTexture} roughness={0.62} />
            </mesh>
            <mesh position={[0, 0.145, -(d / 2 + 0.18)]} receiveShadow>
              <boxGeometry args={[w + 0.34, 0.012, 0.17]} />
              <meshStandardMaterial map={warningTexture} roughness={0.62} />
            </mesh>
          </group>
        )
      })}

      {/* Complete perimeter concrete curb + instanced posts + continuous double steel guardrails */}
      {([-halfD, halfD] as const).map(pz => (
        <group key={`h-${pz}`} position={[1.5, 0, pz]}>
          <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
            <boxGeometry args={[spanX, 0.32, 0.28]} />
            <meshStandardMaterial color="#7C8388" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.72, 0]} castShadow>
            <boxGeometry args={[spanX, 0.07, 0.07]} />
            <meshStandardMaterial color={PALETTE.metalFrame} roughness={0.42} metalness={0.62} />
          </mesh>
          <mesh position={[0, 1.08, 0]} castShadow>
            <boxGeometry args={[spanX, 0.07, 0.07]} />
            <meshStandardMaterial color={PALETTE.metalFrame} roughness={0.42} metalness={0.62} />
          </mesh>
        </group>
      ))}
      {([-halfW, halfW] as const).map(px => (
        <group key={`v-${px}`} position={[px + 1.5, 0, 0]}>
          <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
            <boxGeometry args={[0.28, 0.32, spanZ]} />
            <meshStandardMaterial color="#7C8388" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.72, 0]} castShadow>
            <boxGeometry args={[0.07, 0.07, spanZ]} />
            <meshStandardMaterial color={PALETTE.metalFrame} roughness={0.42} metalness={0.62} />
          </mesh>
          <mesh position={[0, 1.08, 0]} castShadow>
            <boxGeometry args={[0.07, 0.07, spanZ]} />
            <meshStandardMaterial color={PALETTE.metalFrame} roughness={0.42} metalness={0.62} />
          </mesh>
        </group>
      ))}
      <instancedMesh ref={fencePostsRef} args={[undefined, undefined, fencePosts.length]} castShadow>
        <boxGeometry args={[0.13, 1.05, 0.13]} />
        <meshStandardMaterial color={PALETTE.metalDark} roughness={0.44} metalness={0.66} />
      </instancedMesh>

      {/* Organic layered grass berms, scrub tufts & stylized golden/green perimeter trees */}
      {GRASS_MOUNDS.map(([gx, gz, gw, gd], idx) => (
        <group key={idx} position={[gx, 0, gz]}>
          <mesh position={[0, 0.015, 0]} scale={[gw * 0.54, 0.05, gd * 0.54]} receiveShadow>
            <cylinderGeometry args={[1, 1.08, 1, 7]} />
            <meshStandardMaterial color={PALETTE.grassDark} roughness={0.96} />
          </mesh>
          <mesh position={[gw * 0.14, 0.045, -gd * 0.08]} scale={[gw * 0.38, 0.06, gd * 0.36]} receiveShadow>
            <cylinderGeometry args={[0.95, 1.05, 1, 7]} />
            <meshStandardMaterial color={PALETTE.grass} roughness={0.93} />
          </mesh>
          <mesh position={[-gw * 0.18, 0.038, gd * 0.12]} scale={[gw * 0.3, 0.05, gd * 0.28]} receiveShadow>
            <cylinderGeometry args={[0.92, 1.04, 1, 6]} />
            <meshStandardMaterial color="#58703E" roughness={0.95} />
          </mesh>
          {/* Low natural shrub/grass clump accents breaking up ground silhouette */}
          <mesh position={[-gw * 0.12, 0.18, -gd * 0.06]} castShadow receiveShadow>
            <dodecahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial color={PALETTE.foliageGreen} roughness={0.9} />
          </mesh>
          <mesh position={[gw * 0.22, 0.14, gd * 0.14]} castShadow receiveShadow>
            <dodecahedronGeometry args={[0.28, 0]} />
            <meshStandardMaterial color={PALETTE.grass} roughness={0.9} />
          </mesh>
        </group>
      ))}
      {PERIMETER_TREES.map(([tx, tz, scale, palette], idx) => (
        <StylizedTree key={idx} x={tx} z={tz} scale={scale} palette={palette} shadowMat={contactShadowMaterial} />
      ))}
    </group>
  )
})

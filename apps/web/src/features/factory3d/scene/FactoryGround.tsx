import { memo, useEffect, useMemo } from 'react'
import { EQUIPMENT_PLACEMENTS, FACTORY_GROUND_SIZE } from '../adapters/coordinateMapper'
import { createConcreteTexture, createWarningStripeTexture, PALETTE } from '../models/sharedMaterials'

type TreeSpec = readonly [x: number, z: number, scale: number, palette: 'gold' | 'amber' | 'green']

const PERIMETER_TREES: readonly TreeSpec[] = [
  // Autumn-gold showcase cluster in the foreground right (inspired by visual reference)
  [9.8, 12.6, 1.35, 'gold'],
  [12.2, 13.8, 1.15, 'amber'],
  [7.6, 14.2, 0.95, 'gold'],
  [1.5, 13.8, 1.05, 'amber'],
  // Left & rear perimeter natural accents
  [-19.5, 11.5, 1.1, 'green'],
  [-20.8, 8.2, 0.9, 'gold'],
  [-18.8, -11.5, 1.2, 'green'],
  [-15.5, -13.2, 0.95, 'amber'],
  [-4.2, -13.6, 1.05, 'green'],
  [11.2, -13.4, 1.15, 'gold'],
  [19.5, -12.0, 1.1, 'green'],
  [21.2, -8.5, 0.95, 'amber'],
  [21.0, 2.5, 1.0, 'green'],
  [20.2, 11.8, 1.2, 'gold'],
]

const GRASS_PATCHES: readonly (readonly [x: number, z: number, w: number, d: number])[] = [
  [-20.0, 10.5, 7.5, 8.5],
  [-16.5, -13.2, 11.0, 6.0],
  [10.2, 13.6, 12.0, 6.5],
  [20.5, -10.0, 7.5, 9.5],
  [20.8, 11.5, 7.0, 7.5],
  [-3.5, -14.2, 8.5, 4.5],
]

function StylizedTree({ x, z, scale, palette }: { x: number; z: number; scale: number; palette: TreeSpec[3] }) {
  const leafColor = palette === 'gold' ? PALETTE.foliageGold
    : palette === 'amber' ? PALETTE.foliageAmber : PALETTE.foliageGreen
  const highlightColor = palette === 'gold' ? PALETTE.foliageLight
    : palette === 'amber' ? PALETTE.foliageGold : '#5E8654'
  return (
    <group position={[x, 0, z]} scale={scale}>
      <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.14, 0.22, 1.4, 7]} />
        <meshStandardMaterial color={PALETTE.trunk} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.85, 0]} castShadow receiveShadow>
        <dodecahedronGeometry args={[0.92, 1]} />
        <meshStandardMaterial color={leafColor} roughness={0.82} />
      </mesh>
      <mesh position={[0.45, 1.55, 0.35]} castShadow>
        <dodecahedronGeometry args={[0.62, 1]} />
        <meshStandardMaterial color={highlightColor} roughness={0.8} />
      </mesh>
      <mesh position={[-0.42, 1.62, -0.28]} castShadow>
        <dodecahedronGeometry args={[0.58, 1]} />
        <meshStandardMaterial color={leafColor} roughness={0.84} />
      </mesh>
    </group>
  )
}

export const FactoryGround = memo(function FactoryGround() {
  const concreteTexture = useMemo(() => createConcreteTexture(), [])
  const warningTexture = useMemo(() => createWarningStripeTexture(), [])
  useEffect(() => () => {
    concreteTexture.dispose()
    warningTexture.dispose()
  }, [concreteTexture, warningTexture])

  const placements = Object.values(EQUIPMENT_PLACEMENTS)
  const fencePosts = useMemo(() => {
    const posts: Array<[number, number]> = []
    const halfW = FACTORY_GROUND_SIZE.width / 2 - 1.2
    const halfD = FACTORY_GROUND_SIZE.depth / 2 - 1.2
    for (let x = -halfW; x <= halfW; x += 4.5) {
      posts.push([x, -halfD], [x, halfD])
    }
    for (let z = -halfD + 4.5; z < halfD; z += 4.5) {
      posts.push([-halfW, z], [halfW, z])
    }
    return posts
  }, [])

  return (
    <group name="factory-ground">
      {/* Extended outer terrain apron */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, 0]} receiveShadow>
        <planeGeometry args={[120, 100]} />
        <meshStandardMaterial color="#AAB0AA" roughness={0.95} />
      </mesh>

      {/* Main concrete concrete slab yard */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.5, 0, 0]} receiveShadow>
        <planeGeometry args={[FACTORY_GROUND_SIZE.width, FACTORY_GROUND_SIZE.depth]} />
        <meshStandardMaterial map={concreteTexture} roughness={0.86} metalness={0.04} />
      </mesh>

      {/* Production zone & support zone subtle pavement inlays */}
      <mesh position={[1.5, 0.012, -3.8]} receiveShadow>
        <boxGeometry args={[35.0, 0.02, 13.6]} />
        <meshStandardMaterial color="#BCC0BD" roughness={0.88} />
      </mesh>
      <mesh position={[1.5, 0.012, 6.8]} receiveShadow>
        <boxGeometry args={[35.0, 0.02, 7.2]} />
        <meshStandardMaterial color="#C0C3C0" roughness={0.88} />
      </mesh>

      {/* Internal factory walkway / road between production and support zones */}
      <mesh position={[1.5, 0.02, 2.7]} receiveShadow>
        <boxGeometry args={[38.5, 0.025, 1.55]} />
        <meshStandardMaterial color={PALETTE.groundWalkway} roughness={0.82} />
      </mesh>
      {/* Walkway safety lines */}
      <mesh position={[1.5, 0.036, 1.98]} receiveShadow>
        <boxGeometry args={[38.0, 0.01, 0.08]} />
        <meshStandardMaterial color={PALETTE.orangeFrame} roughness={0.6} />
      </mesh>
      <mesh position={[1.5, 0.036, 3.42]} receiveShadow>
        <boxGeometry args={[38.0, 0.01, 0.08]} />
        <meshStandardMaterial color={PALETTE.orangeFrame} roughness={0.6} />
      </mesh>

      {/* Equipment foundation pads + caution strips */}
      {placements.map(equipment => {
        const [w, d] = equipment.footprint
        const [x, , z] = equipment.position
        return (
          <group key={equipment.id} position={[x, 0, z]}>
            <mesh position={[0, 0.06, 0]} receiveShadow castShadow>
              <boxGeometry args={[w + 0.5, 0.12, d + 0.5]} />
              <meshStandardMaterial color={PALETTE.groundPad} roughness={0.82} metalness={0.08} />
            </mesh>
            <mesh position={[0, 0.125, d / 2 + 0.16]} receiveShadow>
              <boxGeometry args={[w + 0.3, 0.01, 0.16]} />
              <meshStandardMaterial map={warningTexture} roughness={0.65} />
            </mesh>
          </group>
        )
      })}

      {/* Perimeter concrete curb & fence posts */}
      <mesh position={[1.5, 0.16, -(FACTORY_GROUND_SIZE.depth / 2 - 1.2)]} receiveShadow castShadow>
        <boxGeometry args={[FACTORY_GROUND_SIZE.width - 2.4, 0.32, 0.24]} />
        <meshStandardMaterial color="#8F969A" roughness={0.8} />
      </mesh>
      <mesh position={[1.5, 0.16, FACTORY_GROUND_SIZE.depth / 2 - 1.2]} receiveShadow castShadow>
        <boxGeometry args={[FACTORY_GROUND_SIZE.width - 2.4, 0.32, 0.24]} />
        <meshStandardMaterial color="#8F969A" roughness={0.8} />
      </mesh>
      {fencePosts.map(([px, pz], idx) => (
        <mesh key={idx} position={[px + 1.5, 0.62, pz]} castShadow>
          <boxGeometry args={[0.12, 1.0, 0.12]} />
          <meshStandardMaterial color={PALETTE.metalFrame} roughness={0.5} metalness={0.5} />
        </mesh>
      ))}

      {/* Natural grass patches & stylized golden/green perimeter trees */}
      {GRASS_PATCHES.map(([gx, gz, gw, gd], idx) => (
        <mesh key={idx} position={[gx, 0.015, gz]} receiveShadow>
          <boxGeometry args={[gw, 0.04, gd]} />
          <meshStandardMaterial color={PALETTE.grass} roughness={0.95} />
        </mesh>
      ))}
      {PERIMETER_TREES.map(([tx, tz, scale, palette], idx) => (
        <StylizedTree key={idx} x={tx} z={tz} scale={scale} palette={palette} />
      ))}
    </group>
  )
})

import { useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import {
  FACILITY_CATALOG,
  FIXED_MINES,
  ITEMS,
  ITEM_IDS,
  MAP_HEIGHT,
  MAP_WIDTH,
} from '../engine/config'
import type { BuildableFacilityType, ItemId } from '../engine/config'
import { isCellOccupied } from '../engine/simulation'
import type { Facility, FactoryState, Robot } from '../engine/types'
import { computeDeliveryFloaters } from './deliveryFloaters'
import { FacilityMapInfo, LockedMineMapInfo, RobotMapInfo } from './FactoryMapInfo'

export type PlacementIntent =
  | Readonly<{ mode: 'none' }>
  | Readonly<{ mode: 'build'; type: BuildableFacilityType }>
  | Readonly<{ mode: 'move'; facilityId: string }>

export type MapSelection =
  | Readonly<{ kind: 'robot'; id: string }>
  | Readonly<{ kind: 'facility'; id: string }>
  | null

export type GroupHighlight = Readonly<{
  groupName: string
  facilityIds: readonly string[]
  robotIds: readonly string[]
}> | null

const INITIAL_ORBIT_TARGET: [number, number, number] = [-0.5, 0, 0.5]

const CENTER_X = (MAP_WIDTH - 1) / 2
const CENTER_Z = (MAP_HEIGHT - 1) / 2

function toWorld(gx: number, gy: number): [number, number] {
  return [gx - CENTER_X, gy - CENTER_Z]
}

function toGrid(wx: number, wz: number): { x: number; y: number } | null {
  const x = Math.round(wx + CENTER_X)
  const y = Math.round(wz + CENTER_Z)
  if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return null
  return { x, y }
}

function useMapHover(enabled: boolean) {
  const [hovered, setHovered] = useState(false)
  const clear = () => setHovered(false)
  return {
    visible: hovered && enabled,
    clear,
    handlers: {
      onPointerMove(event: ThreeEvent<PointerEvent>) {
        if (!enabled || event.pointerType === 'touch') return
        event.stopPropagation()
        setHovered(true)
      },
      onPointerOut: clear,
    },
  }
}

function FacilityMesh({
  facility,
  selected,
  highlighted,
  groupName,
  hoverEnabled,
  onSelect,
}: {
  facility: Facility
  selected: boolean
  highlighted: boolean
  groupName: string | null
  hoverEnabled: boolean
  onSelect: () => void
}) {
  const [wx, wz] = toWorld(facility.x, facility.y)
  const spec = FACILITY_CATALOG[facility.type]
  const pulseRef = useRef<THREE.Mesh>(null)
  const hover = useMapHover(hoverEnabled)

  useFrame(({ clock }) => {
    if (pulseRef.current && facility.busy) {
      const s = 1 + Math.sin(clock.elapsedTime * 5) * 0.08
      pulseRef.current.scale.set(s, 1, s)
    }
  })

  return (
    <group
      position={[wx, 0, wz]}
      {...hover.handlers}
      onClick={event => {
        event.stopPropagation()
        onSelect()
      }}
    >
      {/* Base pad */}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <boxGeometry args={[0.92, 0.12, 0.92]} />
        <meshStandardMaterial color={selected ? '#4ce0d2' : '#2c394a'} roughness={0.7} />
      </mesh>

      {/* Distinct 3D silhouette per facility type */}
      {facility.type === 'mine' && (
        <group>
          <mesh position={[-0.12, 0.42, -0.08]} castShadow>
            <dodecahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial color="#555e69" roughness={0.9} />
          </mesh>
          <mesh position={[0.2, 0.34, 0.15]} castShadow>
            <octahedronGeometry args={[0.26, 0]} />
            <meshStandardMaterial color={facility.resource ? ITEMS[facility.resource].color : '#a0b0c0'} metalness={0.35} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.72, 0]} castShadow>
            <coneGeometry args={[0.16, 0.4, 4]} />
            <meshStandardMaterial color="#d49b3c" roughness={0.5} />
          </mesh>
        </group>
      )}

      {facility.type === 'warehouse' && (
        <group>
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[0.78, 0.62, 0.78]} />
            <meshStandardMaterial color={spec.color} roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.78, 0]} castShadow>
            <boxGeometry args={[0.84, 0.12, 0.84]} />
            <meshStandardMaterial color="#80c2de" roughness={0.45} />
          </mesh>
        </group>
      )}

      {facility.type === 'smelter' && (
        <group>
          <mesh ref={pulseRef} position={[0, 0.42, 0]} castShadow>
            <cylinderGeometry args={[0.34, 0.4, 0.65, 8]} />
            <meshStandardMaterial
              color={spec.color}
              emissive={facility.busy ? '#ff6a2b' : '#000000'}
              emissiveIntensity={facility.busy ? 0.55 : 0}
              roughness={0.5}
            />
          </mesh>
          <mesh position={[0.18, 0.88, -0.15]} castShadow>
            <cylinderGeometry args={[0.1, 0.12, 0.52, 8]} />
            <meshStandardMaterial color="#404a56" roughness={0.6} />
          </mesh>
        </group>
      )}

      {facility.type === 'assembler' && (
        <group>
          <mesh ref={pulseRef} position={[0, 0.38, 0]} castShadow>
            <boxGeometry args={[0.82, 0.54, 0.82]} />
            <meshStandardMaterial
              color={spec.color}
              emissive={facility.busy ? '#9b6bff' : '#000000'}
              emissiveIntensity={facility.busy ? 0.45 : 0}
              roughness={0.45}
            />
          </mesh>
          <mesh position={[0, 0.74, 0]} castShadow>
            <torusGeometry args={[0.24, 0.06, 8, 16]} />
            <meshStandardMaterial color="#d4b8ff" metalness={0.5} roughness={0.35} />
          </mesh>
        </group>
      )}

      {facility.type === 'delivery' && (
        <group>
          <mesh position={[0, 0.28, 0]} castShadow>
            <boxGeometry args={[0.84, 0.36, 0.84]} />
            <meshStandardMaterial color={spec.color} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.54, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <boxGeometry args={[0.42, 0.18, 0.42]} />
            <meshStandardMaterial color="#6ff0c8" emissive="#2fb892" emissiveIntensity={0.35} />
          </mesh>
        </group>
      )}

      {(selected || highlighted || groupName) && (
        <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, groupName ? 0.76 : highlighted ? 0.72 : 0.64, 24]} />
          <meshBasicMaterial color={groupName ? '#38e8b0' : highlighted && !selected ? '#ffd166' : '#7ef5ff'} />
        </mesh>
      )}

      {hover.visible && <Html position={[0, 1.25, 0]} center distanceFactor={18} style={{ pointerEvents: 'none' }}>
        <FacilityMapInfo facility={facility} selected={selected} groupName={groupName} />
      </Html>}
    </group>
  )
}

function LockedMineMesh({ name, x, y, unlockRevenue, hoverEnabled }: {
  name: string; x: number; y: number; unlockRevenue: number; hoverEnabled: boolean
}) {
  const [wx, wz] = toWorld(x, y)
  const hover = useMapHover(hoverEnabled)
  return (
    <group position={[wx, 0, wz]} {...hover.handlers}>
      <mesh position={[0, 0.25, 0]}>
        <dodecahedronGeometry args={[0.35, 0]} />
        <meshStandardMaterial color="#2a3038" transparent opacity={0.55} />
      </mesh>
      {hover.visible && <Html position={[0, 0.95, 0]} center distanceFactor={20} style={{ pointerEvents: 'none' }}>
        <LockedMineMapInfo name={name} unlockRevenue={unlockRevenue} />
      </Html>}
    </group>
  )
}

function RobotMesh({
  robot,
  selected,
  highlighted,
  groupName,
  hoverEnabled,
  onSelect,
}: {
  robot: Robot
  selected: boolean
  highlighted: boolean
  groupName: string | null
  hoverEnabled: boolean
  onSelect: () => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const hover = useMapHover(hoverEnabled)
  const [wx, wz] = toWorld(robot.x, robot.y)
  const lastPosition = useRef(new THREE.Vector3(wx, 0, wz))

  useFrame(({ camera, pointer, raycaster }) => {
    const group = groupRef.current
    if (!group) return
    group.position.x = THREE.MathUtils.lerp(group.position.x, wx, 0.45)
    group.position.z = THREE.MathUtils.lerp(group.position.z, wz, 0.45)
    group.rotation.y = -robot.facing + Math.PI / 2
    if (hover.visible && !lastPosition.current.equals(group.position)) {
      group.updateWorldMatrix(true, true)
      raycaster.setFromCamera(pointer, camera)
      if (!raycaster.intersectObject(group, true).length) hover.clear()
    }
    lastPosition.current.copy(group.position)
  })

  const cargoItems: ItemId[] = []
  for (const id of ITEM_IDS) {
    const qty = robot.cargo[id] ?? 0
    for (let i = 0; i < qty; i++) cargoItems.push(id)
  }

  const stateColor = robot.state === 'error'
    ? '#ff5f6d'
    : robot.state === 'working'
      ? '#ffd166'
      : robot.state === 'moving'
        ? '#58e6d9'
        : robot.state === 'waiting'
          ? '#9cb3cc'
          : '#687f96'

  return (
    <group
      ref={groupRef}
      position={[wx, 0, wz]}
      {...hover.handlers}
      onClick={event => {
        event.stopPropagation()
        onSelect()
      }}
    >
      {/* Ground wheeled chassis */}
      <mesh position={[0, 0.16, 0]} castShadow>
        <boxGeometry args={[0.52, 0.22, 0.62]} />
        <meshStandardMaterial color="#e8eff7" roughness={0.35} metalness={0.3} />
      </mesh>
      {/* Side wheels */}
      <mesh position={[-0.29, 0.12, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 0.08, 12]} />
        <meshStandardMaterial color="#202833" roughness={0.8} />
      </mesh>
      <mesh position={[0.29, 0.12, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 0.08, 12]} />
        <meshStandardMaterial color="#202833" roughness={0.8} />
      </mesh>
      {/* Front sensor visor */}
      <mesh position={[0, 0.26, 0.27]}>
        <boxGeometry args={[0.36, 0.1, 0.1]} />
        <meshStandardMaterial color={stateColor} emissive={stateColor} emissiveIntensity={0.85} />
      </mesh>

      {/* Carried cargo cubes stacked visually on the robot bed */}
      {cargoItems.slice(0, 6).map((itemId, idx) => (
        <mesh key={`${itemId}-${idx}`} position={[(idx % 3 - 1) * 0.15, 0.35 + Math.floor(idx / 3) * 0.15, -0.08]} castShadow>
          <boxGeometry args={[0.13, 0.13, 0.13]} />
          <meshStandardMaterial color={ITEMS[itemId].color} roughness={0.4} metalness={0.25} />
        </mesh>
      ))}

      {(selected || highlighted || groupName) && (
        <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.42, groupName ? 0.64 : highlighted ? 0.6 : 0.52, 24]} />
          <meshBasicMaterial color={groupName ? '#38e8b0' : highlighted && !selected ? '#ffd166' : '#7ef5ff'} />
        </mesh>
      )}

      {hover.visible && <Html position={[0, 0.85, 0]} center distanceFactor={18} style={{ pointerEvents: 'none' }}>
        <RobotMapInfo robot={robot} selected={selected} groupName={groupName} />
      </Html>}
    </group>
  )
}

function FactoryGroundPlane({
  state,
  placement,
  onPlaceCell,
  onClearSelection,
}: {
  state: FactoryState
  placement: PlacementIntent
  onPlaceCell: (x: number, y: number) => void
  onClearSelection: () => void
}) {
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null)

  const gridHelper = useMemo(() => {
    const geom = new THREE.BufferGeometry()
    const vertices: number[] = []
    for (let gx = 0; gx <= MAP_WIDTH; gx++) {
      const wx = gx - MAP_WIDTH / 2
      vertices.push(wx, 0.015, -MAP_HEIGHT / 2, wx, 0.015, MAP_HEIGHT / 2)
    }
    for (let gy = 0; gy <= MAP_HEIGHT; gy++) {
      const wz = gy - MAP_HEIGHT / 2
      vertices.push(-MAP_WIDTH / 2, 0.015, wz, MAP_WIDTH / 2, 0.015, wz)
    }
    geom.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    return geom
  }, [])

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (placement.mode === 'none') {
      if (hoverCell) setHoverCell(null)
      return
    }
    const cell = toGrid(event.point.x, event.point.z)
    setHoverCell(cell)
  }

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    const cell = toGrid(event.point.x, event.point.z)
    if (placement.mode !== 'none' && cell) {
      onPlaceCell(cell.x, cell.y)
      return
    }
    onClearSelection()
  }

  const ignoreId = placement.mode === 'move' ? placement.facilityId : undefined
  const hoverValid = hoverCell ? !isCellOccupied(state, hoverCell.x, hoverCell.y, ignoreId) : false

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        onPointerMove={handlePointerMove}
        onPointerOut={() => setHoverCell(null)}
        onClick={handleClick}
      >
        <planeGeometry args={[MAP_WIDTH, MAP_HEIGHT]} />
        <meshStandardMaterial color="#1b2636" roughness={0.92} />
      </mesh>
      <lineSegments geometry={gridHelper}>
        <lineBasicMaterial color="#314761" transparent opacity={0.55} />
      </lineSegments>

      {placement.mode !== 'none' && hoverCell && (
        <mesh position={[toWorld(hoverCell.x, hoverCell.y)[0], 0.05, toWorld(hoverCell.x, hoverCell.y)[1]]}>
          <boxGeometry args={[0.92, 0.08, 0.92]} />
          <meshBasicMaterial color={hoverValid ? '#54f0c8' : '#ff6363'} transparent opacity={0.5} />
        </mesh>
      )}
    </group>
  )
}

export function RobotFactory3D({
  state,
  selection,
  placement,
  highlightedIds = [],
  groupHighlight = null,
  hideNonChapter1Facilities = false,
  onSelect,
  onPlaceCell,
}: {
  state: FactoryState
  selection: MapSelection
  placement: PlacementIntent
  highlightedIds?: readonly string[]
  groupHighlight?: GroupHighlight
  hideNonChapter1Facilities?: boolean
  onSelect: (sel: MapSelection) => void
  onPlaceCell: (x: number, y: number) => void
}) {
  const visibleFacilities = hideNonChapter1Facilities
    ? state.facilities.filter(f => f.id === 'mine_iron' || f.id === 'delivery_1' || f.type === 'smelter')
    : state.facilities
  const lockedMines = hideNonChapter1Facilities
    ? []
    : FIXED_MINES.filter(m => !state.facilities.some(f => f.id === m.id))
  const hoverEnabled = placement.mode === 'none'
  const deliveryDepot = visibleFacilities.find(f => f.type === 'delivery') ?? null
  const deliveryFloaters = computeDeliveryFloaters(state)

  return (
    <div className="rf-3d-stage" aria-label="3D工場マップ">
      <Canvas
        shadows
        camera={{ position: [-0.5, 11.5, 10.5], fov: 40, near: 0.5, far: 120 }}
      >
        <color attach="background" args={['#101926']} />
        <ambientLight intensity={0.72} />
        <directionalLight position={[12, 22, 10]} intensity={1.15} castShadow shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-10, 14, -8]} intensity={0.38} color="#9bc7f0" />

        <FactoryGroundPlane
          state={state}
          placement={placement}
          onPlaceCell={onPlaceCell}
          onClearSelection={() => onSelect(null)}
        />

        {visibleFacilities.map(fac => (
          <FacilityMesh
            key={fac.id}
            facility={fac}
            selected={selection?.kind === 'facility' && selection.id === fac.id}
            highlighted={highlightedIds.includes(fac.id)}
            hoverEnabled={hoverEnabled}
            groupName={groupHighlight && groupHighlight.facilityIds.includes(fac.id) ? groupHighlight.groupName : null}
            onSelect={() => onSelect({ kind: 'facility', id: fac.id })}
          />
        ))}

        {lockedMines.map(m => (
          <LockedMineMesh key={m.id} name={m.name} x={m.x} y={m.y} unlockRevenue={m.unlockRevenue} hoverEnabled={hoverEnabled} />
        ))}

        {state.robots.map(robot => (
          <RobotMesh
            key={robot.id}
            robot={robot}
            selected={selection?.kind === 'robot' && selection.id === robot.id}
            highlighted={highlightedIds.includes(robot.id)}
            hoverEnabled={hoverEnabled}
            groupName={groupHighlight && groupHighlight.robotIds.includes(robot.id) ? groupHighlight.groupName : null}
            onSelect={() => onSelect({ kind: 'robot', id: robot.id })}
          />
        ))}

        {deliveryDepot && deliveryFloaters.map(floater => {
          const [dx, dz] = toWorld(deliveryDepot.x, deliveryDepot.y)
          return (
            <Html
              key={floater.key}
              position={[dx, 1.45 + floater.offsetIndex * 0.42, dz]}
              center
              distanceFactor={16}
              style={{ pointerEvents: 'none' }}
            >
              <div className="rf-delivery-floater">+{floater.revenue.toLocaleString('ja-JP')} Cr</div>
            </Html>
          )
        })}

        <OrbitControls
          target={INITIAL_ORBIT_TARGET}
          enableDamping
          dampingFactor={0.08}
          minDistance={5}
          maxDistance={32}
          maxPolarAngle={Math.PI * 0.44}
          minPolarAngle={Math.PI * 0.14}
          screenSpacePanning
        />
      </Canvas>
      <div className="rf-3d-hint">
        左ドラッグ: 回転 · 右ドラッグ: カメラ移動 · ホイール: ズーム · ホバーで詳細 · クリックで選択
      </div>
    </div>
  )
}

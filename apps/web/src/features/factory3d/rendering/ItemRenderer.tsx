import { useEffect, useRef } from 'react'
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { lerp } from '../adapters/animationMapper'
import type { ContainerRenderItem } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import { ContainerModel } from '../models/ContainerModel'
import type { SharedMaterialSet } from '../models/sharedMaterials'

function AnimatedContainer({
  item,
  running,
  speed,
  showLabels,
  materials,
}: {
  item: ContainerRenderItem
  running: boolean
  speed: ConveyorSpeed
  showLabels: boolean
  materials: SharedMaterialSet
}) {
  const groupRef = useRef<THREE.Group>(null)
  const initialized = useRef(false)
  const target = useRef<[number, number, number]>([item.position[0], item.position[1], item.position[2]])

  useEffect(() => {
    target.current = [item.position[0], item.position[1], item.position[2]]
    if (!initialized.current && groupRef.current) {
      groupRef.current.position.set(item.position[0], item.position[1], item.position[2])
      initialized.current = true
    }
  }, [item.position])

  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    if (!initialized.current) {
      group.position.set(...target.current)
      initialized.current = true
      return
    }
    // Strictly freeze visual interpolation while paused so visuals stay synchronized with logic
    if (!running) return
    const t = Math.min(1, delta * 9 * speed)
    group.position.x = lerp(group.position.x, target.current[0], t)
    group.position.y = lerp(group.position.y, target.current[1], t)
    group.position.z = lerp(group.position.z, target.current[2], t)
  })

  return (
    <group ref={groupRef} rotation={[0, item.headingY, 0]} name={`container-${item.id}`}>
      <ContainerModel status={item.status} materials={materials} />
      {showLabels && (
        <Html position={[0, 0.92, 0]} center distanceFactor={24} zIndexRange={[8, 0]} style={{ pointerEvents: 'none' }}>
          <span className="f3d-item-badge" data-status={item.status}>{item.label}</span>
        </Html>
      )}
    </group>
  )
}

export function ItemRenderer({
  containers,
  running,
  speed,
  showLabels,
  materials,
}: {
  containers: readonly ContainerRenderItem[]
  running: boolean
  speed: ConveyorSpeed
  showLabels: boolean
  materials: SharedMaterialSet
}) {
  return (
    <group name="factory-items">
      {containers.map(item => (
        <AnimatedContainer
          key={item.id}
          item={item}
          running={running}
          speed={speed}
          showLabels={showLabels}
          materials={materials}
        />
      ))}
    </group>
  )
}

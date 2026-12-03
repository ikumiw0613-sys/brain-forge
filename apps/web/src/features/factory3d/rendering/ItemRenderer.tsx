import { useEffect, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { lerp, lerpAngle } from '../adapters/animationMapper'
import { ROUTE_BY_ID, sampleRoutePosition } from '../adapters/coordinateMapper'
import type { RouteId } from '../adapters/coordinateMapper'
import type { ContainerRenderItem } from '../adapters/factoryRenderAdapter'
import type { ConveyorSpeed } from '../../game/conveyor'
import { ContainerModel } from '../models/ContainerModel'
import type { SharedMaterialSet } from '../models/sharedMaterials'
import type { ContainerLivePositionMap } from '../ui/FloatingLabelsOverlay'

function AnimatedContainer({
  item,
  tick,
  running,
  speed,
  materials,
  containerPositionsRef,
}: {
  item: ContainerRenderItem
  tick: number
  running: boolean
  speed: ConveyorSpeed
  materials: SharedMaterialSet
  containerPositionsRef: MutableRefObject<ContainerLivePositionMap>
}) {
  const groupRef = useRef<THREE.Group>(null)
  const initialized = useRef(false)
  const targetPos = useRef<[number, number, number]>([item.position[0], item.position[1], item.position[2]])
  const targetHeading = useRef<number>(item.headingY)
  const routeRef = useRef<RouteId | null>(item.routeId)
  const targetProgress = useRef<number | null>(item.routeProgress)
  const currentProgress = useRef<number>(item.routeProgress ?? 0)
  const lastTick = useRef<number>(tick)

  useEffect(() => {
    const routeChanged = routeRef.current !== item.routeId
    const wasReset = tick < lastTick.current
    lastTick.current = tick
    routeRef.current = item.routeId
    targetProgress.current = item.routeProgress
    targetPos.current = [item.position[0], item.position[1], item.position[2]]
    targetHeading.current = item.headingY

    if (!initialized.current || routeChanged || wasReset) {
      currentProgress.current = item.routeProgress ?? 0
      if (groupRef.current) {
        groupRef.current.position.set(item.position[0], item.position[1], item.position[2])
        groupRef.current.rotation.y = item.headingY
      }
      initialized.current = true
    }
    containerPositionsRef.current.set(item.id, [item.position[0], item.position[1], item.position[2]])
  }, [item.id, item.position, item.headingY, item.routeId, item.routeProgress, tick, containerPositionsRef])

  useEffect(() => {
    const map = containerPositionsRef.current
    const id = item.id
    return () => {
      map.delete(id)
    }
  }, [item.id, containerPositionsRef])

  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    if (!initialized.current) {
      group.position.set(...targetPos.current)
      group.rotation.y = targetHeading.current
      initialized.current = true
      containerPositionsRef.current.set(item.id, [group.position.x, group.position.y, group.position.z])
      return
    }
    // Strictly freeze visual interpolation while paused so visuals stay synchronized with logic
    if (!running) return

    const dt = Math.min(delta, 0.1)
    const blend = Math.min(1, dt * 9.5 * speed)
    const activeRoute = routeRef.current ? ROUTE_BY_ID[routeRef.current] : null

    if (activeRoute && targetProgress.current !== null) {
      // Follow exact conveyor centerline and smoothly rotate around 90° turntable corners
      currentProgress.current = lerp(currentProgress.current, targetProgress.current, blend)
      const sampled = sampleRoutePosition(activeRoute.waypoints, currentProgress.current)
      group.position.set(sampled.position[0], sampled.position[1], sampled.position[2])
      group.rotation.y = lerpAngle(group.rotation.y, sampled.headingY, Math.min(1, dt * 14 * speed))
    } else {
      // Snap on large discontinuities (> 4.5 units) to prevent flying across unrelated bays
      const dist = Math.hypot(
        targetPos.current[0] - group.position.x,
        targetPos.current[2] - group.position.z,
      )
      if (dist > 4.5) {
        group.position.set(...targetPos.current)
        group.rotation.y = targetHeading.current
      } else {
        // Gentle load-cell settle alignment when sitting on active weighing platen
        const settleOffsetY = item.status === 'weighing' ? -0.045 : 0
        group.position.x = lerp(group.position.x, targetPos.current[0], blend)
        group.position.y = lerp(group.position.y, targetPos.current[1] + settleOffsetY, blend)
        group.position.z = lerp(group.position.z, targetPos.current[2], blend)
        group.rotation.y = lerpAngle(group.rotation.y, targetHeading.current, blend)
      }
    }

    containerPositionsRef.current.set(item.id, [group.position.x, group.position.y, group.position.z])
  })

  return (
    <group ref={groupRef} rotation={[0, item.headingY, 0]} name={`container-${item.id}`}>
      <ContainerModel status={item.status} materials={materials} />
    </group>
  )
}

export function ItemRenderer({
  containers,
  tick,
  running,
  speed,
  materials,
  containerPositionsRef,
}: {
  containers: readonly ContainerRenderItem[]
  tick: number
  running: boolean
  speed: ConveyorSpeed
  materials: SharedMaterialSet
  containerPositionsRef: MutableRefObject<ContainerLivePositionMap>
}) {
  return (
    <group name="factory-items">
      {containers.map(item => (
        <AnimatedContainer
          key={item.id}
          item={item}
          tick={tick}
          running={running}
          speed={speed}
          materials={materials}
          containerPositionsRef={containerPositionsRef}
        />
      ))}
    </group>
  )
}

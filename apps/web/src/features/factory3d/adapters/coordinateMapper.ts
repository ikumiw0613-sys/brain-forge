export type Vec3 = readonly [x: number, y: number, z: number]

export type EquipmentId =
  | 'miner'
  | 'sorting'
  | 'warehouse'
  | 'scale'
  | 'factory-A'
  | 'factory-B'
  | 'shipping'
  | 'analysis'
  | 'logistics'

export type RouteId =
  | 'miner-to-warehouse'
  | 'sorting-to-warehouse'
  | 'warehouse-to-scale'
  | 'scale-to-line-A'
  | 'scale-to-line-B'
  | 'line-A-to-shipping'
  | 'line-B-to-shipping'
  | 'factory-to-analysis'
  | 'shipping-to-logistics'

export type EquipmentPlacement = Readonly<{
  id: EquipmentId
  name: string
  category: 'supply' | 'warehouse' | 'scale' | 'manufacturing' | 'shipping' | 'analysis' | 'logistics'
  position: Vec3
  rotationY: number
  footprint: readonly [width: number, depth: number]
  height: number
  route?: string
  connections: readonly EquipmentId[]
}>

export type ConveyorRoute = Readonly<{
  id: RouteId
  from: EquipmentId
  to: EquipmentId
  kind: 'main' | 'sorting' | 'analysis' | 'future'
  waypoints: readonly Vec3[]
  beltY: number
  beltWidth: number
}>

export const FACTORY_GROUND_SIZE = { width: 46, depth: 34 } as const
export const CONVEYOR_BELT_Y = 0.62
export const CONVEYOR_BELT_WIDTH = 0.92

export const EQUIPMENT_PLACEMENTS: Readonly<Record<EquipmentId, EquipmentPlacement>> = {
  miner: {
    id: 'miner',
    name: '採掘機',
    category: 'supply',
    position: [-18.8, 0, -4.0],
    rotationY: 0,
    footprint: [4.0, 3.6],
    height: 3.4,
    connections: ['warehouse'],
  },
  sorting: {
    id: 'sorting',
    name: '仕分け施設',
    category: 'supply',
    position: [-11.5, 0, 5.5],
    rotationY: 0,
    footprint: [4.6, 3.6],
    height: 3.0,
    route: 'map/?view=sorting',
    connections: ['warehouse'],
  },
  warehouse: {
    id: 'warehouse',
    name: '部品倉庫',
    category: 'warehouse',
    position: [-10.5, 0, -4.0],
    rotationY: 0,
    footprint: [6.8, 5.6],
    height: 3.6,
    route: 'map/?view=warehouse',
    connections: ['scale'],
  },
  scale: {
    id: 'scale',
    name: '共有計量機',
    category: 'scale',
    position: [-3.0, 0, -4.0],
    rotationY: 0,
    footprint: [3.4, 2.8],
    height: 3.1,
    route: 'map/?view=warehouse',
    connections: ['factory-A', 'factory-B'],
  },
  'factory-A': {
    id: 'factory-A',
    name: '製造ラインA',
    category: 'manufacturing',
    position: [5.8, 0, -0.5],
    rotationY: 0,
    footprint: [5.4, 3.8],
    height: 4.8,
    route: 'prototypes/manufacturing/',
    connections: ['shipping', 'analysis'],
  },
  'factory-B': {
    id: 'factory-B',
    name: '製造ラインB',
    category: 'manufacturing',
    position: [5.8, 0, -7.2],
    rotationY: 0,
    footprint: [5.4, 3.8],
    height: 4.8,
    route: 'prototypes/manufacturing/',
    connections: ['shipping'],
  },
  shipping: {
    id: 'shipping',
    name: '出荷センター',
    category: 'shipping',
    position: [15.0, 0, -3.8],
    rotationY: 0,
    footprint: [5.0, 5.6],
    height: 4.2,
    connections: ['logistics'],
  },
  analysis: {
    id: 'analysis',
    name: '分析室',
    category: 'analysis',
    position: [5.2, 0, 7.6],
    rotationY: 0,
    footprint: [5.0, 3.8],
    height: 4.0,
    route: 'map/?view=benchmark',
    connections: [],
  },
  logistics: {
    id: 'logistics',
    name: '物流センター',
    category: 'logistics',
    position: [15.0, 0, 7.0],
    rotationY: 0,
    footprint: [5.0, 4.4],
    height: 4.4,
    connections: [],
  },
}

export const CONVEYOR_ROUTES: readonly ConveyorRoute[] = [
  {
    id: 'miner-to-warehouse',
    from: 'miner',
    to: 'warehouse',
    kind: 'main',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: CONVEYOR_BELT_WIDTH,
    waypoints: [
      [-16.8, CONVEYOR_BELT_Y, -4.0],
      [-13.9, CONVEYOR_BELT_Y, -4.0],
    ],
  },
  {
    id: 'sorting-to-warehouse',
    from: 'sorting',
    to: 'warehouse',
    kind: 'sorting',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: CONVEYOR_BELT_WIDTH,
    waypoints: [
      [-11.5, CONVEYOR_BELT_Y, 3.7],
      [-11.5, CONVEYOR_BELT_Y, 0.8],
      [-10.5, CONVEYOR_BELT_Y, 0.8],
      [-10.5, CONVEYOR_BELT_Y, -1.2],
    ],
  },
  {
    id: 'warehouse-to-scale',
    from: 'warehouse',
    to: 'scale',
    kind: 'main',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: CONVEYOR_BELT_WIDTH,
    waypoints: [
      [-7.1, CONVEYOR_BELT_Y, -4.0],
      [-4.7, CONVEYOR_BELT_Y, -4.0],
    ],
  },
  {
    id: 'scale-to-line-A',
    from: 'scale',
    to: 'factory-A',
    kind: 'main',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: CONVEYOR_BELT_WIDTH,
    waypoints: [
      [-1.3, CONVEYOR_BELT_Y, -4.0],
      [0.6, CONVEYOR_BELT_Y, -4.0],
      [0.6, CONVEYOR_BELT_Y, -0.5],
      [3.1, CONVEYOR_BELT_Y, -0.5],
    ],
  },
  {
    id: 'scale-to-line-B',
    from: 'scale',
    to: 'factory-B',
    kind: 'main',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: CONVEYOR_BELT_WIDTH,
    waypoints: [
      [-1.3, CONVEYOR_BELT_Y, -4.0],
      [0.6, CONVEYOR_BELT_Y, -4.0],
      [0.6, CONVEYOR_BELT_Y, -7.2],
      [3.1, CONVEYOR_BELT_Y, -7.2],
    ],
  },
  {
    id: 'line-A-to-shipping',
    from: 'factory-A',
    to: 'shipping',
    kind: 'main',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: CONVEYOR_BELT_WIDTH,
    waypoints: [
      [8.5, CONVEYOR_BELT_Y, -0.5],
      [10.8, CONVEYOR_BELT_Y, -0.5],
      [10.8, CONVEYOR_BELT_Y, -2.5],
      [12.5, CONVEYOR_BELT_Y, -2.5],
    ],
  },
  {
    id: 'line-B-to-shipping',
    from: 'factory-B',
    to: 'shipping',
    kind: 'main',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: CONVEYOR_BELT_WIDTH,
    waypoints: [
      [8.5, CONVEYOR_BELT_Y, -7.2],
      [10.8, CONVEYOR_BELT_Y, -7.2],
      [10.8, CONVEYOR_BELT_Y, -5.1],
      [12.5, CONVEYOR_BELT_Y, -5.1],
    ],
  },
  {
    id: 'factory-to-analysis',
    from: 'factory-A',
    to: 'analysis',
    kind: 'analysis',
    beltY: 0.25,
    beltWidth: 0.45,
    waypoints: [
      [5.5, 0.25, 1.4],
      [5.5, 0.25, 4.0],
      [5.2, 0.25, 5.7],
    ],
  },
  {
    id: 'shipping-to-logistics',
    from: 'shipping',
    to: 'logistics',
    kind: 'future',
    beltY: CONVEYOR_BELT_Y,
    beltWidth: 0.78,
    waypoints: [
      [15.0, CONVEYOR_BELT_Y, -1.0],
      [15.0, CONVEYOR_BELT_Y, 4.8],
    ],
  },
]

export const ROUTE_BY_ID: Readonly<Record<RouteId, ConveyorRoute>> = Object.fromEntries(
  CONVEYOR_ROUTES.map(route => [route.id, route]),
) as Readonly<Record<RouteId, ConveyorRoute>>

export function computeRouteLength(waypoints: readonly Vec3[]): number {
  let total = 0
  for (let i = 1; i < waypoints.length; i++) {
    const [x1, y1, z1] = waypoints[i - 1]
    const [x2, y2, z2] = waypoints[i]
    total += Math.hypot(x2 - x1, y2 - y1, z2 - z1)
  }
  return total
}

export function sampleRoutePosition(waypoints: readonly Vec3[], t: number): { position: Vec3; headingY: number } {
  const clamped = Math.max(0, Math.min(1, t))
  if (waypoints.length === 0) return { position: [0, 0, 0], headingY: 0 }
  if (waypoints.length === 1) return { position: waypoints[0], headingY: 0 }
  if (clamped === 0) {
    const first = waypoints[0]
    const next = waypoints[1]
    return { position: first, headingY: Math.atan2(next[0] - first[0], next[2] - first[2]) }
  }
  if (clamped === 1) {
    const last = waypoints[waypoints.length - 1]
    const prev = waypoints[waypoints.length - 2]
    return { position: last, headingY: Math.atan2(last[0] - prev[0], last[2] - prev[2]) }
  }

  const totalLength = computeRouteLength(waypoints)
  if (totalLength === 0) return { position: waypoints[0], headingY: 0 }

  let targetDistance = clamped * totalLength
  for (let i = 1; i < waypoints.length; i++) {
    const [x1, y1, z1] = waypoints[i - 1]
    const [x2, y2, z2] = waypoints[i]
    const dx = x2 - x1
    const dy = y2 - y1
    const dz = z2 - z1
    const segmentLength = Math.hypot(dx, dy, dz)
    if (segmentLength === 0) continue
    if (targetDistance <= segmentLength || i === waypoints.length - 1) {
      const ratio = Math.max(0, Math.min(1, targetDistance / segmentLength))
      const headingY = Math.atan2(dx, dz)
      return {
        position: [x1 + dx * ratio, y1 + dy * ratio, z1 + dz * ratio],
        headingY,
      }
    }
    targetDistance -= segmentLength
  }

  const last = waypoints[waypoints.length - 1]
  const prev = waypoints[waypoints.length - 2]
  return { position: last, headingY: Math.atan2(last[0] - prev[0], last[2] - prev[2]) }
}

/**
 * Maps a warehouse slot index (0..capacity-1) to a deterministic local 3D shelf position
 * inside the warehouse footprint without ever using or revealing the slot's weight.
 */
export function mapWarehouseSlotLocalPosition(index: number, capacity: number): Vec3 {
  if (capacity <= 16) {
    const cols = 8
    const col = index % cols
    const row = Math.floor(index / cols)
    return [-2.45 + col * 0.7, 0.55, -1.25 + row * 2.1]
  }
  if (capacity <= 64) {
    const cols = 8
    const layers = 2
    const perLayer = 32
    const layer = Math.floor(index / perLayer) % layers
    const inLayer = index % perLayer
    const col = inLayer % cols
    const row = Math.floor(inLayer / cols)
    return [-2.45 + col * 0.7, 0.55 + layer * 0.85, -1.8 + row * 1.15]
  }
  // 256 parts: 4 rack rows x 16 columns x 4 vertical tiers
  const cols = 16
  const rows = 4
  const perLayer = cols * rows
  const layer = Math.floor(index / perLayer)
  const inLayer = index % perLayer
  const col = inLayer % cols
  const row = Math.floor(inLayer / cols)
  return [-2.82 + col * 0.375, 0.42 + layer * 0.56, -1.85 + row * 1.2]
}

export function getScalePadWorldPosition(): Vec3 {
  const [sx, , sz] = EQUIPMENT_PLACEMENTS.scale.position
  return [sx, CONVEYOR_BELT_Y + 0.08, sz]
}

export function getScaleQueueWorldPosition(queueIndex: number): Vec3 {
  const [sx, , sz] = EQUIPMENT_PLACEMENTS.scale.position
  // Queue lines up west of the scale pad along the warehouse-to-scale intake conveyor.
  const spacing = 0.85
  return [sx - 1.35 - queueIndex * spacing, CONVEYOR_BELT_Y, sz]
}

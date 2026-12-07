import { describe, expect, it } from 'vitest'
import {
  computeRouteLength,
  CONVEYOR_ROUTES,
  EQUIPMENT_PLACEMENTS,
  FACTORY_GROUND_SIZE,
  getScalePadWorldPosition,
  getScaleQueueWorldPosition,
  mapWarehouseSlotLocalPosition,
  ROUTE_BY_ID,
  sampleRoutePosition,
} from '../adapters/coordinateMapper'

describe('factory3d coordinateMapper', () => {
  it('places every facility inside the factory ground bounds with valid orientations', () => {
    const placements = Object.values(EQUIPMENT_PLACEMENTS)
    // 9 facilities: miner (BF-MINING-01) + sorting, warehouse, scale, factory-A, factory-B, shipping, analysis, logistics
    expect(placements).toHaveLength(9)
    for (const eq of placements) {
      expect(Math.abs(eq.position[0])).toBeLessThan(FACTORY_GROUND_SIZE.width / 2)
      expect(Math.abs(eq.position[2])).toBeLessThan(FACTORY_GROUND_SIZE.depth / 2)
      expect(eq.position[1]).toBe(0)
      expect(Number.isFinite(eq.rotationY)).toBe(true)
    }
  })

  it('computes accurate route lengths, endpoints, and travel headings along conveyor waypoints', () => {
    for (const route of CONVEYOR_ROUTES) {
      expect(computeRouteLength(route.waypoints)).toBeGreaterThan(0)
      const start = sampleRoutePosition(route.waypoints, 0)
      const end = sampleRoutePosition(route.waypoints, 1)
      expect(start.position).toEqual(route.waypoints[0])
      expect(end.position).toEqual(route.waypoints[route.waypoints.length - 1])
      expect(Number.isFinite(start.headingY)).toBe(true)
    }

    // Main warehouse-to-scale runs strictly east (+X -> headingY = +PI/2)
    const toScale = sampleRoutePosition(ROUTE_BY_ID['warehouse-to-scale'].waypoints, 0.5)
    expect(toScale.headingY).toBeCloseTo(Math.PI / 2, 5)
    expect(toScale.position[0]).toBeGreaterThan(ROUTE_BY_ID['warehouse-to-scale'].waypoints[0][0])
    expect(toScale.position[0]).toBeLessThan(ROUTE_BY_ID['warehouse-to-scale'].waypoints[1][0])

    // Miner-to-warehouse runs strictly east into the warehouse (+X -> headingY = +PI/2)
    const fromMiner = sampleRoutePosition(ROUTE_BY_ID['miner-to-warehouse'].waypoints, 0.5)
    expect(fromMiner.headingY).toBeCloseTo(Math.PI / 2, 5)
    expect(fromMiner.position[0]).toBeGreaterThan(ROUTE_BY_ID['miner-to-warehouse'].waypoints[0][0])
    expect(fromMiner.position[0]).toBeLessThan(ROUTE_BY_ID['miner-to-warehouse'].waypoints[1][0])
  })

  it('maps 16, 64, and 256 warehouse slots to distinct local coordinates inside the warehouse', () => {
    for (const capacity of [16, 64, 256] as const) {
      const seen = new Set<string>()
      for (let i = 0; i < capacity; i++) {
        const [x, y, z] = mapWarehouseSlotLocalPosition(i, capacity)
        expect(Math.abs(x)).toBeLessThan(3.2)
        expect(y).toBeGreaterThan(0)
        expect(Math.abs(z)).toBeLessThan(2.5)
        const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
        expect(seen.has(key)).toBe(false)
        seen.add(key)
      }
      expect(seen.size).toBe(capacity)
    }
  })

  it('aligns FIFO scale queue positions west of the shared scale pad in strict order', () => {
    const pad = getScalePadWorldPosition()
    const q0 = getScaleQueueWorldPosition(0)
    const q1 = getScaleQueueWorldPosition(1)
    expect(q0[0]).toBeLessThan(pad[0])
    expect(q1[0]).toBeLessThan(q0[0])
    expect(q0[2]).toBe(pad[2])
    expect(q1[2]).toBe(pad[2])
  })
})

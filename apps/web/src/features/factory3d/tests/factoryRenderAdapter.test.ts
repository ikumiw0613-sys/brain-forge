import { describe, expect, it } from 'vitest'
import { productionTicks } from '../../../factory/manufacturing/engine'
import {
  createFactorySimulation,
  deliverOrderPart,
  getFactoryMetrics,
  getLineOrder,
  requestWeigh,
  tickFactorySimulation,
} from '../../../factory/runtime/factorySimulation'
import { tickMiningSystem } from '../../../factory/runtime/miningSystem'
import { lowerBound } from '../../../factory/warehouse/engine'
import { computeBeltAdvance, computeShippingGateOpenness } from '../adapters/animationMapper'
import { buildFactory3DSnapshot } from '../adapters/factoryRenderAdapter'

describe('factory3d render adapter', () => {
  it('maps all authoritative facilities, hides private weights, and tracks items 1-to-1 through scale, lines, and shipping', () => {
    let sim = createFactorySimulation({ seed: 42, sizeOrWeights: 16, installedLines: 2, running: true })
    const orderA = getLineOrder(sim, 'A')!
    const orderB = getLineOrder(sim, 'B')!

    // Enqueue Line A (active on scale) and Line B (queued FIFO behind A)
    sim = requestWeigh(sim, 'A', orderA.orderId, 0)!.state
    sim = requestWeigh(sim, 'B', orderB.orderId, 1)!.state

    const snapWeighing = buildFactory3DSnapshot({
      simulation: sim,
      metrics: getFactoryMetrics(sim),
      preparation: { status: 'ready' },
      started: true,
      running: true,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: null,
      lineBJustInstalled: false,
      searchFailed: false,
    })

    // 1. All 9 facilities mapped with exact IDs (including MN-01 miner added in BF-MINING-01)
    expect(snapWeighing.equipments.map(e => e.id)).toEqual([
      'miner', 'sorting', 'warehouse', 'scale', 'factory-A', 'factory-B', 'shipping', 'analysis', 'logistics',
    ])
    expect(snapWeighing.equipmentById['factory-A'].installed).toBe(true)
    expect(snapWeighing.equipmentById['factory-B'].installed).toBe(true)
    expect(snapWeighing.equipmentById.scale.state).toBe('active')

    // 2. Exact warehouse slot count and NO private weight leakage
    expect(snapWeighing.warehouseSlots).toHaveLength(16)
    expect(snapWeighing.warehouseSlots[0].state).toBe('measuring')
    for (const slot of snapWeighing.warehouseSlots) {
      expect(Object.keys(slot).sort()).toEqual(['index', 'state'])
    }

    // 3. Unique 1-to-1 container models for active scale item & FIFO queued item
    expect(snapWeighing.containers.map(c => c.id)).toEqual([
      `scale-${orderA.orderId}-A`,
      `queue-${orderB.orderId}-B`,
    ])
    expect(new Set(snapWeighing.containers.map(c => c.id)).size).toBe(snapWeighing.containers.length)

    // 4. Pause freezes belt advance and marks conveyors inactive
    const snapPaused = buildFactory3DSnapshot({
      simulation: { ...sim, running: false },
      metrics: getFactoryMetrics({ ...sim, running: false }),
      preparation: { status: 'ready' },
      started: true,
      running: false,
      speed: 2,
      warehouseCapacity: 16,
      lastShipment: null,
      lineBJustInstalled: false,
      searchFailed: false,
    })
    expect(snapPaused.conveyors.every(c => !c.active)).toBe(true)
    expect(computeBeltAdvance(0.016, false, 2)).toBe(0)
    expect(computeBeltAdvance(0.016, true, 2)).toBeGreaterThan(computeBeltAdvance(0.016, true, 1))

    // 5. Solve Line A cleanly via authoritative logic -> inbound -> processing -> shipment gate opens
    sim = tickFactorySimulation(sim).state // completes A's weigh(0)
    sim = tickFactorySimulation(sim).state // completes B's weigh(1)
    const answerA = lowerBound(sim.weights, orderA.requiredWeight)
    let lo = 0
    let hi = sim.weights.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      sim = requestWeigh(sim, 'A', orderA.orderId, mid)!.state
      const tick = tickFactorySimulation(sim)
      sim = tick.state
      if (tick.completedWeighing!.measurement.qualifies) hi = mid
      else lo = mid + 1
    }
    expect(lo).toBe(answerA)
    sim = deliverOrderPart(sim, 'A', orderA.orderId, answerA)

    const snapInbound = buildFactory3DSnapshot({
      simulation: sim,
      metrics: getFactoryMetrics(sim),
      preparation: { status: 'ready' },
      started: true,
      running: true,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: sim.lastShipment,
      lineBJustInstalled: false,
      searchFailed: false,
    })
    expect(snapInbound.containers.some(c => c.id === `inbound-${orderA.orderId}-A`)).toBe(true)

    // Advance 1 tick -> processing container replaces inbound container (no stale duplicate)
    sim = tickFactorySimulation(sim).state
    const snapProcessing = buildFactory3DSnapshot({
      simulation: sim,
      metrics: getFactoryMetrics(sim),
      preparation: { status: 'ready' },
      started: true,
      running: true,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: sim.lastShipment,
      lineBJustInstalled: false,
      searchFailed: false,
    })
    expect(snapProcessing.containers.some(c => c.id === `inbound-${orderA.orderId}-A`)).toBe(false)
    expect(snapProcessing.containers.some(c => c.id === `process-${orderA.orderId}-A`)).toBe(true)

    // Finish remaining 19 production ticks -> shipping gate opens and outbound container appears
    for (let i = 1; i < productionTicks; i++) {
      sim = tickFactorySimulation(sim).state
    }
    expect(sim.lastShipment?.orderId).toBe(orderA.orderId)
    const snapShipped = buildFactory3DSnapshot({
      simulation: sim,
      metrics: getFactoryMetrics(sim),
      preparation: { status: 'ready' },
      started: true,
      running: true,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: sim.lastShipment,
      lineBJustInstalled: false,
      searchFailed: false,
    })
    expect(snapShipped.shippingGateOpenness).toBe(1)
    expect(snapShipped.containers.some(c => c.id === `outbound-${orderA.orderId}-A`)).toBe(true)
    expect(computeShippingGateOpenness(5, 4)).toBe(0)

    // 6. Reset clears all transient containers & restores clean idle snapshot
    const resetSim = createFactorySimulation({ seed: 42, sizeOrWeights: 16, installedLines: 1, running: false })
    const snapReset = buildFactory3DSnapshot({
      simulation: null,
      metrics: getFactoryMetrics(resetSim),
      preparation: { status: 'idle' },
      started: false,
      running: false,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: null,
      lineBJustInstalled: false,
      searchFailed: false,
    })
    expect(snapReset.containers).toEqual([])
    expect(snapReset.equipmentById['factory-B'].installed).toBe(false)
    expect(snapReset.equipmentById['factory-B'].state).toBe('uninstalled')
    expect(snapReset.shippingGateOpenness).toBe(0)
  })

  it('produces identical simulation outcomes whether or not the 3D render adapter runs every tick', () => {
    function runDeterministic(withAdapter: boolean) {
      let state = createFactorySimulation({ seed: 42, sizeOrWeights: 16, installedLines: 2, running: true })
      const orderA = getLineOrder(state, 'A')!
      let lo = 0
      let hi = state.weights.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        state = requestWeigh(state, 'A', orderA.orderId, mid)!.state
        const tick = tickFactorySimulation(state)
        state = tick.state
        if (withAdapter) {
          buildFactory3DSnapshot({
            simulation: state,
            metrics: getFactoryMetrics(state),
            preparation: { status: 'ready' },
            started: true,
            running: true,
            speed: 1,
            warehouseCapacity: 16,
            lastShipment: state.lastShipment,
            lineBJustInstalled: false,
            searchFailed: false,
          })
        }
        if (tick.completedWeighing!.measurement.qualifies) hi = mid
        else lo = mid + 1
      }
      state = deliverOrderPart(state, 'A', orderA.orderId, lo)
      for (let i = 0; i < productionTicks; i++) {
        state = tickFactorySimulation(state).state
        if (withAdapter) {
          buildFactory3DSnapshot({
            simulation: state,
            metrics: getFactoryMetrics(state),
            preparation: { status: 'ready' },
            started: true,
            running: true,
            speed: 1,
            warehouseCapacity: 16,
            lastShipment: state.lastShipment,
            lineBJustInstalled: false,
            searchFailed: false,
          })
        }
      }
      return state
    }

    const without3D = runDeterministic(false)
    const with3D = runDeterministic(true)
    expect(with3D.tick).toBe(without3D.tick)
    expect(with3D.completed).toBe(without3D.completed)
    expect(with3D.revenue).toBe(without3D.revenue)
    expect(with3D.scale.totalMeasurements).toBe(without3D.scale.totalMeasurements)
    expect(with3D.scale.totalPower).toBe(without3D.scale.totalPower)
    expect(with3D.lines).toEqual(without3D.lines)
  })

  it('reflects miner MN-01 status, miner-to-warehouse conveyor, and in-transit mined ore containers in the 3D snapshot', () => {
    let sim = createFactorySimulation({
      seed: 42,
      sizeOrWeights: 16,
      installedLines: 1,
      running: true,
      miningEnabled: true,
    })

    // Solve Line A via binary search and advance manufacturing ticks until ORE-0001 spawns on the conveyor
    const orderA = getLineOrder(sim, 'A')!
    let lo = 0
    let hi = sim.weights.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      sim = requestWeigh(sim, 'A', orderA.orderId, mid)!.state
      const tick = tickFactorySimulation(sim)
      sim = tick.state
      if (tick.completedWeighing!.measurement.qualifies) hi = mid
      else lo = mid + 1
    }
    sim = deliverOrderPart(sim, 'A', orderA.orderId, lo)
    for (let t = 0; t < 10 && sim.mining.inTransit.length === 0; t += 1) {
      sim = tickFactorySimulation(sim).state
    }
    expect(sim.mining.inTransit).toHaveLength(1)

    const snapInTransit = buildFactory3DSnapshot({
      simulation: sim,
      metrics: getFactoryMetrics(sim),
      preparation: { status: 'ready' },
      started: true,
      running: true,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: null,
      lineBJustInstalled: false,
      searchFailed: false,
    })

    expect(snapInTransit.equipmentById.miner.unitCode).toBe('MN-01')
    expect(snapInTransit.equipmentById.miner.state).toBe('active')
    expect(snapInTransit.equipmentById.miner.statusLabel).toBe('採掘中')
    const minerBelt = snapInTransit.conveyors.find(c => c.id === 'miner-to-warehouse')!
    expect(minerBelt.installed).toBe(true)
    expect(minerBelt.active).toBe(true)
    expect(minerBelt.highlighted).toBe(true)
    const oreContainer = snapInTransit.containers.find(c => c.id === 'mining-ORE-0001')
    expect(oreContainer).toBeDefined()
    expect(oreContainer?.routeId).toBe('miner-to-warehouse')
    expect(oreContainer?.status).toBe('mining')

    // Fill warehouse to 16/16 -> miner stops with full warning and no conveyor containers remain
    let fullMining = sim.mining
    for (let t = 1; t <= 180; t += 1) {
      fullMining = tickMiningSystem(fullMining, sim.seed, sim.tick + t, true)
    }
    const snapFull = buildFactory3DSnapshot({
      simulation: { ...sim, mining: fullMining },
      metrics: getFactoryMetrics(sim),
      preparation: { status: 'ready' },
      started: true,
      running: true,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: null,
      lineBJustInstalled: false,
      searchFailed: false,
    })
    expect(snapFull.equipmentById.miner.statusLabel).toBe('満杯停止')
    expect(snapFull.equipmentById.miner.warning).toBe('倉庫満杯で停止中')
    expect(snapFull.containers.some(c => c.status === 'mining')).toBe(false)
  })
})

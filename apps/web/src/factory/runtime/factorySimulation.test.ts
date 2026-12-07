import { describe, expect, it } from 'vitest'
import { productionTicks } from '../manufacturing/engine'
import { lowerBound, ticksPerWeigh } from '../warehouse/engine'
import {
  advanceCompletedLines,
  allInstalledLinesCompleted,
  availableLotStock,
  createFactorySimulation,
  deliverOrderPart,
  failLineOrder,
  getFactoryMetrics,
  getLineOrder,
  hasClockWork,
  installLineB,
  lotSizeForCapacity,
  replenishWarehouseLot,
  requestWeigh,
  retryLineOrder,
  skipFailedOrder,
  tickFactorySimulation,
} from './factorySimulation'
import type { FactorySimulationState, LineId } from './factorySimulation'

function weighAndTick(state: FactorySimulationState, lineId: LineId, index: number) {
  const order = getLineOrder(state, lineId)!
  const requested = requestWeigh(state, lineId, order.orderId, index)
  expect(requested).not.toBeNull()
  return tickFactorySimulation(requested!.state)
}

function solveOrderByBinarySearch(initial: FactorySimulationState, lineId: LineId) {
  let state = initial
  const order = getLineOrder(state, lineId)!
  let lo = 0
  let hi = state.weights.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    const tick = weighAndTick(state, lineId, mid)
    state = tick.state
    expect(tick.completedWeighing?.orderId).toBe(order.orderId)
    expect(tick.completedWeighing?.lineId).toBe(lineId)
    if (tick.completedWeighing!.measurement.qualifies) hi = mid
    else lo = mid + 1
  }
  return deliverOrderPart(state, lineId, order.orderId, lo)
}

describe('multi-line factory simulation with shared weighing scale', () => {
  it('starts with 1 line and activates line B with a distinct order after installation', () => {
    const single = createFactorySimulation({ seed: 42, installedLines: 1, running: true })
    expect(single.installedLines).toBe(1)
    expect(single.lines.A.installed).toBe(true)
    expect(single.lines.B.installed).toBe(false)
    expect(single.lines.A.currentOrderId).toBe('ORD-001')
    expect(single.lines.B.currentOrderId).toBeNull()

    const dual = installLineB(single)
    expect(dual.installedLines).toBe(2)
    expect(dual.lines.B.installed).toBe(true)
    expect(dual.lines.A.currentOrderId).toBe('ORD-001')
    expect(dual.lines.B.currentOrderId).toBe('ORD-002')
    expect(dual.lines.A.currentOrderId).not.toBe(dual.lines.B.currentOrderId)
    expect(installLineB(dual)).toBe(dual)
  })

  it('enforces single shared scale, 1-tick completion, strict FIFO order, and zero cross-order contamination', () => {
    const state = createFactorySimulation({ seed: 42, installedLines: 2, running: true })
    const orderA = getLineOrder(state, 'A')!
    const orderB = getLineOrder(state, 'B')!

    const reqA1 = requestWeigh(state, 'A', orderA.orderId, 0)!
    expect(reqA1).not.toBeNull()
    // Same line/order cannot submit a second concurrent weighing request.
    expect(requestWeigh(reqA1.state, 'A', orderA.orderId, 1)).toBeNull()
    // Wrong orderId for lineId is rejected.
    expect(requestWeigh(reqA1.state, 'B', orderA.orderId, 0)).toBeNull()

    const reqB1 = requestWeigh(reqA1.state, 'B', orderB.orderId, 3)!
    expect(reqB1).not.toBeNull()
    expect(reqB1.state.scale.active).toMatchObject({ lineId: 'A', orderId: orderA.orderId, index: 0 })
    expect(reqB1.state.scale.queue).toEqual([{ requestId: reqB1.requestId, lineId: 'B', orderId: orderB.orderId, index: 3 }])

    // Tick 1 completes ONLY A's request (1 tick per weigh) and promotes B to active.
    const t1 = tickFactorySimulation(reqB1.state)
    expect(ticksPerWeigh).toBe(1)
    expect(t1.state.tick).toBe(1)
    expect(t1.completedWeighing).toMatchObject({ requestId: reqA1.requestId, lineId: 'A', orderId: orderA.orderId, index: 0 })
    expect(t1.state.scale.active).toMatchObject({ requestId: reqB1.requestId, lineId: 'B', orderId: orderB.orderId, index: 3 })
    expect(t1.state.scale.queue).toHaveLength(0)
    expect(getLineOrder(t1.state, 'A')!.search.log).toHaveLength(1)
    expect(getLineOrder(t1.state, 'B')!.search.log).toHaveLength(0)

    // Queue A's 2nd request behind B's active request -> FIFO must complete B before A2.
    const reqA2 = requestWeigh(t1.state, 'A', orderA.orderId, 1)!
    const t2 = tickFactorySimulation(reqA2.state)
    expect(t2.state.tick).toBe(2)
    expect(t2.completedWeighing).toMatchObject({ requestId: reqB1.requestId, lineId: 'B', orderId: orderB.orderId, index: 3 })
    expect(getLineOrder(t2.state, 'B')!.search.log).toHaveLength(1)
    expect(getLineOrder(t2.state, 'A')!.search.log).toHaveLength(1)

    const t3 = tickFactorySimulation(t2.state)
    expect(t3.state.tick).toBe(3)
    expect(t3.completedWeighing).toMatchObject({ requestId: reqA2.requestId, lineId: 'A', orderId: orderA.orderId, index: 1 })
    expect(getLineOrder(t3.state, 'A')!.search.log.map(entry => entry.index)).toEqual([0, 1])
    expect(getLineOrder(t3.state, 'B')!.search.log.map(entry => entry.index)).toEqual([3])
  })

  it('advances both lines in parallel on the same tick and ships both without duplicating rewards', () => {
    let state = createFactorySimulation({ seed: 42, installedLines: 2, running: true })
    // Solve both orders completely while keeping both ready to start manufacturing on the same tick.
    const orderA = getLineOrder(state, 'A')!
    const orderB = getLineOrder(state, 'B')!
    const answerA = lowerBound(state.weights, orderA.requiredWeight)
    const answerB = lowerBound(state.weights, orderB.requiredWeight)

    for (const [lineId, answer] of [['A', answerA], ['B', answerB]] as const) {
      let lo = 0
      let hi = state.weights.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        const step = weighAndTick(state, lineId, mid)
        state = step.state
        if (step.completedWeighing!.measurement.qualifies) hi = mid
        else lo = mid + 1
      }
      expect(lo).toBe(answer)
    }

    state = deliverOrderPart(state, 'A', orderA.orderId, answerA)
    state = deliverOrderPart(state, 'B', orderB.orderId, answerB)
    expect(state.lines.A.status).toBe('RECEIVED')
    expect(state.lines.B.status).toBe('RECEIVED')

    // Pause prevents progress; resume continues both lines in lockstep.
    const paused = { ...state, running: false }
    expect(tickFactorySimulation(paused).state).toBe(paused)

    let allShipments: Array<{ orderId: string; lineId: LineId; shipped: number; revenueDelta: number }> = []
    for (let step = 0; step < productionTicks; step++) {
      const tick = tickFactorySimulation(state)
      state = tick.state
      allShipments = [...allShipments, ...tick.shipments]
      expect(state.lines.A.manufacturingProgressTicks).toBe(step + 1)
      expect(state.lines.B.manufacturingProgressTicks).toBe(step + 1)
    }

    expect(state.lines.A.status).toBe('COMPLETED')
    expect(state.lines.B.status).toBe('COMPLETED')
    expect(state.completed).toBe(2)
    expect(state.revenue).toBe(200)
    expect(allShipments).toEqual([
      { tick: state.tick, shipped: 1, orderId: 'ORD-001', lineId: 'A', revenueDelta: 100 },
      { tick: state.tick, shipped: 2, orderId: 'ORD-002', lineId: 'B', revenueDelta: 100 },
    ])
  })

  it('prevents a failed order from permanently occupying a line via retry or skip', () => {
    const state = createFactorySimulation({ seed: 42, installedLines: 2, running: true })
    const orderA = getLineOrder(state, 'A')!
    const orderB = getLineOrder(state, 'B')!

    const reqA = requestWeigh(state, 'A', orderA.orderId, 0)!
    const reqB = requestWeigh(reqA.state, 'B', orderB.orderId, 0)!
    // Failing line A clears A's active scale request and promotes line B immediately.
    const failed = failLineOrder(reqB.state, 'A')
    expect(getLineOrder(failed, 'A')!.status).toBe('FAILED')
    expect(failed.scale.active).toMatchObject({ lineId: 'B', orderId: orderB.orderId })

    // Retrying line A resets its search attempt cleanly.
    const retried = retryLineOrder(failed, 'A')
    expect(getLineOrder(retried, 'A')!.status).toBe('SEARCHING')
    expect(getLineOrder(retried, 'A')!.orderId).toBe(orderA.orderId)

    // Skipping a failed order assigns a brand new order ID so the line is never blocked forever.
    const failedAgain = failLineOrder(retried, 'A')
    const skipped = skipFailedOrder(failedAgain, 'A')
    expect(getLineOrder(skipped, 'A')!.orderId).toBe('ORD-003')
    expect(getLineOrder(skipped, 'A')!.status).toBe('SEARCHING')
    expect(getLineOrder(skipped, 'B')!.orderId).toBe(orderB.orderId)
  })

  it('protects in-flight orders during pending warehouse expansion and swaps stock once all lines complete', () => {
    let state = createFactorySimulation({ seed: 42, installedLines: 2, running: true })
    state = solveOrderByBinarySearch(state, 'A')
    for (let i = 0; i < 10; i++) state = tickFactorySimulation(state, { holdNewOrders: true }).state
    state = solveOrderByBinarySearch(state, 'B')

    // Finish line A while line B is still mid-production; A must wait for expansion without breaking B.
    for (let i = 0; i < 10; i++) state = tickFactorySimulation(state, { holdNewOrders: true }).state
    expect(state.lines.A.status).toBe('COMPLETED')
    expect(state.lines.B.status).toBe('PROCESSING')
    expect(allInstalledLinesCompleted(state)).toBe(false)

    // Finish line B.
    while (state.lines.B.status !== 'COMPLETED') {
      state = tickFactorySimulation(state, { holdNewOrders: true }).state
    }
    expect(allInstalledLinesCompleted(state)).toBe(true)
    expect(state.completed).toBe(2)

    // Apply 64-part sorted replacement safely to both lines.
    const newStock = Array.from({ length: 64 }, (_, index) => (index + 1) * 3)
    const { state: expanded, assignedOrderIds } = advanceCompletedLines(state, newStock)
    expect(assignedOrderIds).toEqual(['ORD-003', 'ORD-004'])
    expect(expanded.weights).toHaveLength(64)
    expect(getLineOrder(expanded, 'A')!.reward).toBe(180)
    expect(getLineOrder(expanded, 'B')!.reward).toBe(180)
    const metrics = getFactoryMetrics(expanded)
    expect(metrics.installedLines).toBe(2)
    expect(metrics.shipped).toBe(2)
  })

  it('tracks warehouse lot depletion (6 -> 0), prevents 2 lines from double-claiming the last part, completes in-flight manufacturing, and refills cleanly via replenishWarehouseLot', () => {
    expect(lotSizeForCapacity(16)).toBe(6)
    expect(lotSizeForCapacity(64)).toBe(8)
    expect(lotSizeForCapacity(256)).toBe(12)

    let state = createFactorySimulation({ seed: 42, sizeOrWeights: 16, installedLines: 2, running: true, enforceLotDepletion: true })
    expect(state.stockLotSize).toBe(6)
    expect(state.stockRemaining).toBe(6)
    expect(availableLotStock(state)).toBe(4) // 6 remaining minus 2 active searching orders (A and B)

    // Consume 4 parts (2 on A, 2 on B) -> 2 remaining, then 1 more on A -> 1 remaining
    for (let round = 0; round < 2; round += 1) {
      state = solveOrderByBinarySearch(state, 'A')
      state = solveOrderByBinarySearch(state, 'B')
      for (let t = 0; t < 20; t += 1) state = tickFactorySimulation(state).state
      state = advanceCompletedLines(state).state
    }
    expect(state.stockRemaining).toBe(2)
    expect(getLineOrder(state, 'A')?.status).toBe('SEARCHING')
    expect(getLineOrder(state, 'B')?.status).toBe('SEARCHING')
    // Both lines hold the final 2 parts -> availableLotStock is 0 so no 3rd phantom order can start
    expect(availableLotStock(state)).toBe(0)

    // Deliver A (stock 2 -> 1) and finish A's manufacturing while B is still searching the last 1 part:
    // A must NOT be assigned a new order because B already holds the last 1 part!
    state = solveOrderByBinarySearch(state, 'A')
    expect(state.stockRemaining).toBe(1)
    for (let t = 0; t < 20; t += 1) state = tickFactorySimulation(state).state
    expect(state.lines.A.status).toBe('COMPLETED')
    expect(state.completed).toBe(5)
    // Advancing completed lines must NOT give A a new order while B still claims the last 1 part!
    const guarded = advanceCompletedLines(state)
    expect(guarded.assignedOrderIds).toEqual([])
    expect(guarded.state.lines.A.status).toBe('COMPLETED')

    // Deliver B (stock 1 -> 0 -> stockDepleted = true), B finishes manufacturing & ships!
    state = solveOrderByBinarySearch(state, 'B')
    expect(state.stockRemaining).toBe(0)
    expect(state.stockDepleted).toBe(true)
    for (let t = 0; t < 20; t += 1) state = tickFactorySimulation(state).state
    expect(state.completed).toBe(6)
    expect(state.lines.B.status).toBe('COMPLETED')
    expect(hasClockWork(state)).toBe('idle')

    // Replenish with freshly sorted 16-part lot -> refills to 6/6, clears depleted, assigns both lines immediately!
    const freshSorted = Array.from({ length: 16 }, (_, index) => 10 + index * 5)
    const refilled = replenishWarehouseLot(state, freshSorted)
    expect(refilled.state.stockRemaining).toBe(6)
    expect(refilled.state.stockDepleted).toBe(false)
    expect(refilled.assignedOrderIds).toHaveLength(2)
    expect(refilled.state.weights).toEqual(freshSorted)
  })

  it('integrates automated mining onto the shared tick clock, stops when full, resumes after order delivery, and never shifts in-flight search weights', () => {
    let state = createFactorySimulation({
      seed: 42,
      sizeOrWeights: 16,
      installedLines: 1,
      running: true,
      enforceLotDepletion: true,
      miningEnabled: true,
    })
    const initialSearchWeights = [...getLineOrder(state, 'A')!.search.weights]
    expect(state.mining.enabled).toBe(true)
    expect(state.mining.capacity).toBe(16)
    expect(state.mining.warehouseItems).toHaveLength(0)

    // Complete the 6-part lot via binary search + 20-tick manufacturing cycles:
    // mining advances automatically on every weigh & production tick while in-flight search weights stay immutable.
    for (let round = 0; round < 6; round += 1) {
      const orderBefore = getLineOrder(state, 'A')!
      expect(orderBefore.search.weights).toEqual(initialSearchWeights)
      state = solveOrderByBinarySearch(state, 'A')
      for (let t = 0; t < 20; t += 1) {
        state = tickFactorySimulation(state).state
      }
      if (round < 5) {
        state = advanceCompletedLines(state).state
      }
    }
    expect(state.stockDepleted).toBe(true)
    expect(state.mining.totalMined).toBeGreaterThan(0)
    expect(state.mining.totalConsumed).toBeGreaterThan(0)
    // Even after orders stop (lot depleted), shared clock continues mining until warehouse is full
    expect(hasClockWork(state)).toBe('production')

    for (let t = 0; t < 200 && state.mining.status !== 'FULL'; t += 1) {
      state = tickFactorySimulation(state).state
    }
    // Let any final in-transit item arrive so all 16 slots are stored
    for (let t = 0; t < 10; t += 1) {
      state = tickFactorySimulation(state).state
    }
    expect(state.mining.warehouseItems).toHaveLength(16)
    expect(state.mining.inTransit).toHaveLength(0)
    expect(state.mining.status).toBe('FULL')
    expect(hasClockWork(state)).toBe('idle')

    // Replenish lot & deliver 1 order -> consumes 1 mined material (16 -> 15) and immediately resumes mining
    state = replenishWarehouseLot(state, initialSearchWeights).state
    state = solveOrderByBinarySearch(state, 'A')
    expect(state.mining.warehouseItems).toHaveLength(15)
    expect(state.mining.status).toBe('MINING')

    // Pause freezes both manufacturing and mining
    const paused = { ...state, running: false }
    expect(hasClockWork(paused)).toBe('idle')
    expect(tickFactorySimulation(paused).state).toBe(paused)

    // Resume manufacturing (20 ticks) -> mines 1 replacement ore to refill 16/16 FULL without exceeding capacity
    for (let t = 0; t < 20; t += 1) {
      state = tickFactorySimulation(state).state
    }
    expect(state.mining.warehouseItems).toHaveLength(16)
    expect(state.mining.status).toBe('FULL')

    // Expanding to 64 parts resizes mining capacity and resumes mining
    const expanded = advanceCompletedLines(state, Array.from({ length: 64 }, (_, i) => (i + 1) * 4)).state
    expect(expanded.mining.capacity).toBe(64)
    expect(expanded.mining.status).toBe('MINING')
  })
})

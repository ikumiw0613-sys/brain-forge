import { describe, expect, it } from 'vitest'
import {
  advanceCompletedLines,
  createFactorySimulation,
  deliverOrderPart,
  getLineOrder,
  hasPendingScaleRequest,
  lineIds,
  requestWeigh,
  tickFactorySimulation,
} from '../runtime/factorySimulation'
import type { LineCount } from '../runtime/factoryProgress'
import type { LineId } from '../runtime/factorySimulation'
import {
  diagnoseContractFailure,
  evaluateContractTick,
  getContractAvailability,
  getContractById,
  measureContractWindow,
  resolveRecordedCodeHash,
} from './productionContracts'
import type { ActiveContractState, ProductionContractId } from './productionContracts'

type SearchStrategy = 'linear' | 'binary' | 'gallop'

const testSeeds = [42, 123, 456, 789, 2026] as const

function simulateContractRun(
  contractId: ProductionContractId,
  options: Readonly<{ seed: number; capacity: 16 | 64 | 256; lines: LineCount; strategy: SearchStrategy }>,
) {
  const spec = getContractById(contractId)
  let state = createFactorySimulation({
    seed: options.seed,
    sizeOrWeights: options.capacity,
    installedLines: options.lines,
    running: true,
  })
  let active: Extract<ActiveContractState, { status: 'active' }> = {
    status: 'active',
    contractId,
    capacity: options.capacity,
    installedLines: options.lines,
    codeHashes: [`rev-${options.strategy}`],
    snapshot: measureContractWindow(state),
  }
  const cursors: Record<LineId, { orderId: string; lo: number; hi: number; step: number; phase: 'expand' | 'search' } | null> = {
    A: null,
    B: null,
  }

  while (state.tick < spec.deadlineTicks) {
    state = advanceCompletedLines(state).state
    for (const lineId of lineIds) {
      const line = state.lines[lineId]
      if (!line.installed || line.status !== 'WAITING') continue
      const order = getLineOrder(state, lineId)
      if (!order || order.status !== 'SEARCHING') continue
      if (hasPendingScaleRequest(state, lineId, order.orderId)) continue

      let cursor = cursors[lineId]
      if (!cursor || cursor.orderId !== order.orderId) {
        cursor = {
          orderId: order.orderId,
          lo: 0,
          hi: order.capacity,
          step: 1,
          phase: options.strategy === 'gallop' ? 'expand' : 'search',
        }
        cursors[lineId] = cursor
      } else {
        const latest = order.search.log.at(-1)
        if (latest) {
          if (options.strategy === 'gallop' && cursor.phase === 'expand') {
            if (latest.qualifies) {
              cursor.hi = latest.index
              cursor.phase = 'search'
            } else {
              cursor.lo = latest.index + 1
              cursor.step = Math.min(cursor.step * 2, order.capacity)
            }
          } else if (latest.qualifies) {
            cursor.hi = latest.index
          } else {
            cursor.lo = latest.index + 1
          }
        }
      }

      if (cursor.lo < cursor.hi) {
        const index = options.strategy === 'linear'
          ? cursor.lo
          : options.strategy === 'binary' || cursor.phase === 'search'
            ? Math.floor((cursor.lo + cursor.hi) / 2)
            : Math.min(cursor.lo + cursor.step - 1, cursor.hi - 1)
        const req = requestWeigh(state, lineId, order.orderId, index)
        if (req) state = req.state
      } else {
        state = deliverOrderPart(state, lineId, order.orderId, cursor.lo)
        cursors[lineId] = null
      }
    }

    state = tickFactorySimulation(state).state
    const evaluated = evaluateContractTick(active, state)
    if (evaluated.outcome === 'completed') {
      return { outcome: 'completed' as const, record: evaluated.record, state }
    }
    if (evaluated.outcome === 'failed') {
      return { outcome: 'failed' as const, failed: evaluated.next, state }
    }
    active = evaluated.next
  }

  throw new Error(`Contract ${contractId} did not terminate by tick ${spec.deadlineTicks}`)
}

describe('productionContracts (5-seed balance, boundaries, and diagnostics)', () => {
  it('verifies C1-C4 balance across 5 seeds so linear search hits a real wall at C3/C4 while multiple efficient strategies succeed', () => {
    for (const seed of testSeeds) {
      // C1: starter 16p / 1L linear search passes cleanly
      expect(simulateContractRun('C1', { seed, capacity: 16, lines: 1, strategy: 'linear' }).outcome).toBe('completed')

      // C2: 1L linear fails; investing in Line B (2L linear) passes across all 5 seeds including seed 123
      const c2OneLine = simulateContractRun('C2', { seed, capacity: 16, lines: 1, strategy: 'linear' })
      expect(c2OneLine.outcome).toBe('failed')
      if (c2OneLine.outcome === 'failed') {
        expect(c2OneLine.failed.diagnosis.kind).toBe('line-capacity')
      }
      expect(simulateContractRun('C2', { seed, capacity: 16, lines: 2, strategy: 'linear' }).outcome).toBe('completed')

      // C3: 64p / 2L linear ALWAYS fails with scale bottleneck; binary & gallop both pass, and 256p existing saves pass with binary
      const c3Linear = simulateContractRun('C3', { seed, capacity: 64, lines: 2, strategy: 'linear' })
      expect(c3Linear.outcome).toBe('failed')
      if (c3Linear.outcome === 'failed') {
        expect(c3Linear.failed.snapshot.scaleUtilizationPct).toBeGreaterThanOrEqual(75)
        expect(c3Linear.failed.diagnosis.kind).toBe('scale-bottleneck')
        expect(c3Linear.failed.diagnosis.recommendedAction).toBe('editor')
      }
      expect(simulateContractRun('C3', { seed, capacity: 64, lines: 2, strategy: 'binary' }).outcome).toBe('completed')
      expect(simulateContractRun('C3', { seed, capacity: 64, lines: 2, strategy: 'gallop' }).outcome).toBe('completed')
      expect(simulateContractRun('C3', { seed, capacity: 256, lines: 2, strategy: 'binary' }).outcome).toBe('completed')

      // C4: 256p / 2L linear ALWAYS fails; binary passes with comfortable margin (~66 ticks)
      const c4Linear = simulateContractRun('C4', { seed, capacity: 256, lines: 2, strategy: 'linear' })
      expect(c4Linear.outcome).toBe('failed')
      const c4Binary = simulateContractRun('C4', { seed, capacity: 256, lines: 2, strategy: 'binary' })
      expect(c4Binary.outcome).toBe('completed')
      if (c4Binary.outcome === 'completed') {
        expect(c4Binary.record.completedTick).toBeLessThanOrEqual(200)
      }
    }

    // Multiple distinct efficient algorithms pass C4 on the live factory seed (42)
    expect(simulateContractRun('C4', { seed: 42, capacity: 256, lines: 2, strategy: 'gallop' }).outcome).toBe('completed')
  })

  it('handles deadline-exact simultaneous shipments, 1-tick overrun, zero deliveries, and mixed code hashes accurately', () => {
    const spec = getContractById('C1')
    const baseState = createFactorySimulation({ seed: 42, sizeOrWeights: 16, installedLines: 2, running: true })
    const active: Extract<ActiveContractState, { status: 'active' }> = {
      status: 'active',
      contractId: 'C1',
      capacity: 16,
      installedLines: 2,
      codeHashes: ['rev-aaa', 'rev-bbb'],
      snapshot: measureContractWindow(baseState),
    }

    // Deadline-exact tick (120) reaching 3 shipments (e.g. simultaneous 2-line shipment reaching 4 >= 3) succeeds
    const exactState = { ...baseState, tick: spec.deadlineTicks, completed: spec.targetShipments + 1, deliveredOrders: 4, deliveredMeasurements: 16 }
    const exactResult = evaluateContractTick(active, exactState)
    expect(exactResult.outcome).toBe('completed')
    if (exactResult.outcome === 'completed') {
      expect(exactResult.record.completedTick).toBe(spec.deadlineTicks)
      expect(exactResult.record.codeHash).toBe('mixed')
      expect(exactResult.record.avgMeasurements).toBe(4)
    }

    // 1 tick past deadline fails even if target reached later
    const lateState = { ...baseState, tick: spec.deadlineTicks + 1, completed: spec.targetShipments }
    expect(evaluateContractTick(active, lateState).outcome).toBe('failed')

    // Zero delivered orders -> avgMeasurements is null (never fakes an average from totalMeasurements)
    const zeroDeliveredState = {
      ...baseState,
      tick: spec.deadlineTicks,
      completed: 0,
      deliveredOrders: 0,
      deliveredMeasurements: 0,
      scale: { ...baseState.scale, totalMeasurements: 12, busyTicks: 12 },
    }
    const zeroSnap = measureContractWindow(zeroDeliveredState)
    expect(zeroSnap.avgMeasurements).toBeNull()
    expect(zeroSnap.totalMeasurements).toBe(12)

    // High waitingRate with low scaleUtilization (< 75%) must NOT blame the shared scale
    const diag = diagnoseContractFailure(spec, 16, 1, {
      shipped: 1,
      elapsedTicks: 120,
      scaleUtilizationPct: 40,
      waitingRatePct: 80,
      avgMeasurements: null,
      totalMeasurements: 12,
      totalPower: 120,
      deliveredOrders: 0,
    })
    expect(diag.kind).not.toBe('scale-bottleneck')
    expect(diag.detail).toContain('完了注文なし')

    expect(resolveRecordedCodeHash(['rev-1'])).toBe('rev-1')
    expect(resolveRecordedCodeHash(['rev-1', 'rev-1'])).toBe('rev-1')
    expect(resolveRecordedCodeHash(['rev-1', 'rev-2'])).toBe('mixed')
  })

  it('enforces sequential unlock and required warehouse capacity', () => {
    const c2 = getContractById('C2')
    const c3 = getContractById('C3')
    expect(getContractAvailability(c2, { capacity: 16, completed: [], preparing: false })).toMatchObject({
      canStart: false,
      reason: 'previous-required',
    })
    const c1Done = [{
      contractId: 'C1' as const, completedTick: 90, shipped: 3, avgMeasurements: 8, totalPower: 240,
      capacity: 16, installedLines: 1 as const, codeHash: 'rev-1', bonus: 300,
    }]
    const c2Done = [...c1Done, {
      contractId: 'C2' as const, completedTick: 130, shipped: 7, avgMeasurements: 8, totalPower: 560,
      capacity: 16, installedLines: 2 as const, codeHash: 'rev-1', bonus: 600,
    }]
    expect(getContractAvailability(c3, { capacity: 16, completed: c2Done, preparing: false })).toMatchObject({
      canStart: false,
      reason: 'capacity-required',
    })
    expect(getContractAvailability(c3, { capacity: 16, pendingCapacity: 64, completed: c2Done, preparing: false })).toMatchObject({
      canStart: true,
      reason: 'pending-expansion',
    })
  })
})

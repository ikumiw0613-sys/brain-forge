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
} from '../../factory/runtime/factorySimulation'
import type { LineId } from '../../factory/runtime/factorySimulation'
import {
  advanceEfficiencyTracker,
  computeComparisonReport,
  emptyEfficiencyTrackerState,
  evaluateEfficiencyGoal,
  isMainCampaignCleared,
  isV01Completed,
  selectCohortSamples,
  summarizeEfficiencySamples,
} from '../../factory/runtime/efficiencyGoals'
import type { SearchReceipt } from '../../factory/runtime/efficiencyGoals'
import { emptyFactoryProgress } from '../../factory/runtime/factoryProgress'
import { deriveSavedStageSummary, factoryGoals } from './factoryGoals'

const testSeeds = [42, 123, 456, 789, 2026] as const

type Strategy = 'linear' | 'binary' | 'gallop'

function collectDeliveries(seed: number, capacity: 64 | 256, strategy: Strategy, maxDeliveries: number): SearchReceipt[] {
  let state = createFactorySimulation({ seed, sizeOrWeights: capacity, installedLines: 2, running: true })
  const cursors: Record<LineId, { orderId: string; lo: number; hi: number; step: number; phase: 'expand' | 'search' } | null> = {
    A: null,
    B: null,
  }
  const receipts: SearchReceipt[] = []
  let guard = 0
  while (receipts.length < maxDeliveries && guard < 20_000) {
    guard += 1
    state = advanceCompletedLines(state).state
    for (const lineId of lineIds) {
      const line = state.lines[lineId]
      if (!line.installed || line.status !== 'WAITING') continue
      const order = getLineOrder(state, lineId)
      if (!order || order.status !== 'SEARCHING') continue
      if (hasPendingScaleRequest(state, lineId, order.orderId)) continue

      let c = cursors[lineId]
      if (!c || c.orderId !== order.orderId) {
        c = { orderId: order.orderId, lo: 0, hi: order.capacity, step: 1, phase: strategy === 'gallop' ? 'expand' : 'search' }
        cursors[lineId] = c
      } else {
        const latest = order.search.log.at(-1)
        if (latest) {
          if (strategy === 'gallop' && c.phase === 'expand') {
            if (latest.qualifies) {
              c.hi = latest.index
              c.phase = 'search'
            } else {
              c.lo = latest.index + 1
              c.step = Math.min(c.step * 2, order.capacity)
            }
          } else if (latest.qualifies) {
            c.hi = latest.index
          } else {
            c.lo = latest.index + 1
          }
        }
      }

      if (c.lo < c.hi) {
        const idx = strategy === 'linear'
          ? c.lo
          : strategy === 'binary' || c.phase === 'search'
            ? Math.floor((c.lo + c.hi) / 2)
            : Math.min(c.lo + c.step - 1, c.hi - 1)
        const req = requestWeigh(state, lineId, order.orderId, idx)
        if (req) state = req.state
      } else {
        const next = deliverOrderPart(state, lineId, order.orderId, c.lo)
        const delivery = next.lines[lineId].lastDelivery
        if (delivery && delivery.orderId === order.orderId) {
          receipts.push({
            orderId: delivery.orderId,
            capacity: delivery.capacity,
            measurements: delivery.cost.count,
            linearMeasurements: delivery.index + 1,
            program: strategy,
          })
        }
        state = next
        cursors[lineId] = null
      }
    }
    state = tickFactorySimulation(state).state
  }
  return receipts
}

describe('factoryGoals efficiency criteria (anti-idling & multi-algorithm fairness)', () => {
  it('blocks linear search across all 5 seeds including lucky low-weighing windows, while allowing binary and galloping search', () => {
    // Explicit regression for lucky consecutive low-weighing linear windows caught in Codex Round 2
    const luckyLinear64: SearchReceipt[] = [
      { orderId: 'ORD-001', capacity: 64, measurements: 9, linearMeasurements: 9, program: 'linear' },
      { orderId: 'ORD-002', capacity: 64, measurements: 18, linearMeasurements: 18, program: 'linear' },
      { orderId: 'ORD-003', capacity: 64, measurements: 6, linearMeasurements: 6, program: 'linear' },
    ]
    expect(evaluateEfficiencyGoal(luckyLinear64, '64')).toBeNull()

    const luckyLinear256: SearchReceipt[] = [
      { orderId: 'ORD-010', capacity: 256, measurements: 10, linearMeasurements: 10, program: 'linear' },
      { orderId: 'ORD-011', capacity: 256, measurements: 4, linearMeasurements: 4, program: 'linear' },
      { orderId: 'ORD-012', capacity: 256, measurements: 13, linearMeasurements: 13, program: 'linear' },
    ]
    expect(evaluateEfficiencyGoal(luckyLinear256, '256')).toBeNull()

    // Also blocks 3 super-light orders even with 50% reduction when linear baseline sum is too small
    const tinyBaseline64: SearchReceipt[] = [
      { orderId: 'ORD-020', capacity: 64, measurements: 2, linearMeasurements: 8, program: 'bin' },
      { orderId: 'ORD-021', capacity: 64, measurements: 2, linearMeasurements: 8, program: 'bin' },
      { orderId: 'ORD-022', capacity: 64, measurements: 2, linearMeasurements: 8, program: 'bin' },
    ]
    expect(evaluateEfficiencyGoal(tinyBaseline64, '64')).toBeNull()

    for (const seed of testSeeds) {
      // Linear search: NEVER qualifies over 40 deliveries on either 64 or 256 parts
      const lin64 = collectDeliveries(seed, 64, 'linear', 40)
      for (let i = 1; i <= lin64.length; i++) {
        expect(evaluateEfficiencyGoal(lin64.slice(Math.max(0, i - 12), i), '64')).toBeNull()
      }
      const lin256 = collectDeliveries(seed, 256, 'linear', 20)
      for (let i = 1; i <= lin256.length; i++) {
        expect(evaluateEfficiencyGoal(lin256.slice(Math.max(0, i - 12), i), '256')).toBeNull()
      }

      // Binary search: qualifies cleanly within <= 8 orders on both 64 and 256 parts
      const bin64 = collectDeliveries(seed, 64, 'binary', 8)
      expect(evaluateEfficiencyGoal(bin64, '64')).not.toBeNull()
      const bin256 = collectDeliveries(seed, 256, 'binary', 8)
      expect(evaluateEfficiencyGoal(bin256, '256')).not.toBeNull()

      // Galloping (exponential + binary) search: also qualifies cleanly on both 64 and 256 parts!
      const gal64 = collectDeliveries(seed, 64, 'gallop', 10)
      expect(evaluateEfficiencyGoal(gal64, '64')).not.toBeNull()
      const gal256 = collectDeliveries(seed, 256, 'gallop', 12)
      expect(evaluateEfficiencyGoal(gal256, '256')).not.toBeNull()
    }
  })

  it('computes accurate same-order linear comparison summary', () => {
    const summary = summarizeEfficiencySamples([
      { orderId: 'ORD-1', capacity: 64, measurements: 6, linearMeasurements: 30, program: 'bin' },
      { orderId: 'ORD-2', capacity: 64, measurements: 6, linearMeasurements: 42, program: 'bin' },
      { orderId: 'ORD-3', capacity: 64, measurements: 6, linearMeasurements: 18, program: 'bin' },
    ])
    expect(summary).toMatchObject({
      capacity: 64,
      orders: 3,
      actualSum: 18,
      linearSum: 90,
      avgMeasurements: 6,
      linearAvgMeasurements: 30,
      reductionPct: 80,
    })
  })

  it('keeps revised-code cohort isolated when old and revised deliveries arrive in the same batch, keeps Step 6 and Step 7 disjoint on 256-part saves, and restores completed v0.1 goals on reload', () => {
    // Same-batch overlap: Line A (revised) + Line B (old) must NOT let old code wipe revised cohort.
    const step1 = advanceEfficiencyTracker(emptyEfficiencyTrackerState, [
      { orderId: 'ORD-001', capacity: 64, measurements: 34, linearMeasurements: 34, program: 'old' },
    ], {})
    const step2 = advanceEfficiencyTracker(step1.next, [
      { orderId: 'ORD-003', capacity: 64, measurements: 6, linearMeasurements: 36, program: 'revised' },
      { orderId: 'ORD-002', capacity: 64, measurements: 28, linearMeasurements: 28, program: 'old' },
    ], {})
    const activeRevisedSummary = summarizeEfficiencySamples(selectCohortSamples(step2.next.cohorts64, 'revised'))
    expect(activeRevisedSummary).toMatchObject({
      program: 'revised',
      orders: 1,
      avgMeasurements: 6,
      linearAvgMeasurements: 36,
    })

    // 256-part save requires strictly disjoint orders for Step 6 (improved64) and Step 7 (improved256)
    const sixOrders256: SearchReceipt[] = [
      { orderId: 'ORD-101', capacity: 256, measurements: 8, linearMeasurements: 120, program: 'bin' },
      { orderId: 'ORD-102', capacity: 256, measurements: 8, linearMeasurements: 110, program: 'bin' },
      { orderId: 'ORD-103', capacity: 256, measurements: 8, linearMeasurements: 90, program: 'bin' },
      { orderId: 'ORD-104', capacity: 256, measurements: 8, linearMeasurements: 80, program: 'bin' },
      { orderId: 'ORD-105', capacity: 256, measurements: 8, linearMeasurements: 70, program: 'bin' },
      { orderId: 'ORD-106', capacity: 256, measurements: 8, linearMeasurements: 60, program: 'bin' },
    ]
    const firstThree = advanceEfficiencyTracker(emptyEfficiencyTrackerState, sixOrders256.slice(0, 3), {})
    expect(firstThree.newlyRecorded.map(item => item.key)).toEqual(['improved64'])
    expect(firstThree.newlyRecorded[0].milestone.capacity).toBe(256)

    // Only 2 more orders -> still NOT enough for Step 7
    const nextTwo = advanceEfficiencyTracker(firstThree.next, sixOrders256.slice(3, 5), {
      improved64: firstThree.newlyRecorded[0].milestone,
    })
    expect(nextTwo.newlyRecorded).toEqual([])

    // 6th disjoint order completes Step 7
    const sixth = advanceEfficiencyTracker(nextTwo.next, sixOrders256.slice(5, 6), {
      improved64: firstThree.newlyRecorded[0].milestone,
    })
    expect(sixth.newlyRecorded.map(item => item.key)).toEqual(['improved256'])
    expect(sixth.newlyRecorded[0].milestone.capacity).toBe(256)

    // On reload (started: false, completed: 0, reviewed: false), persisted milestones restore 7/7 completion!
    const completedMilestones = {
      improved64: firstThree.newlyRecorded[0].milestone,
      improved256: sixth.newlyRecorded[0].milestone,
    }
    expect(isV01Completed(completedMilestones, 2, 256)).toBe(true)
    const reloadContext = {
      started: false,
      completed: 0,
      progress: {
        first: null,
        reviewed: false,
        revised: null,
        sample64: null,
        sample256: null,
        firstContract: { accepted: false, shipped: 0, target: 3, reward: 400 },
        appliedIn64: false,
      },
      paused: false,
      preparing: false,
      sortingError: false,
      capacity: 256,
      lines: 2 as const,
      balance: 5_000,
      scaleUtilization: 0,
      milestones: completedMilestones,
      firstContractDone: false,
      replenishCount: 0,
      sortingUnlocked: false,
      stockRemaining: 12,
      stockLotSize: 12,
      stockDepleted: false,
    }
    expect(factoryGoals.every(goal => goal.achieved(reloadContext))).toBe(true)
    expect(isMainCampaignCleared(completedMilestones)).toBe(true)

    const report = computeComparisonReport({
      capacity: 64,
      orders: 3,
      avgMeasurements: 6,
      linearAvgMeasurements: 34,
      reductionPct: 82.4,
    })
    expect(report).toMatchObject({
      beforeAvgWeighs: 34,
      afterAvgWeighs: 6,
      beforeSearchTicks: 34,
      afterSearchTicks: 6,
      beforeSearchPower: 340,
      afterSearchPower: 60,
      beforeTheoreticalCycleTicks: 54,
      afterTheoreticalCycleTicks: 26,
      theoreticalSpeedup: 2.08,
    })

    expect(deriveSavedStageSummary(emptyFactoryProgress).stageText).toContain('STAGE 1/7')
    expect(deriveSavedStageSummary({ ...emptyFactoryProgress, firstContractDone: true }).stageText).toContain('STAGE 3/7')
    expect(deriveSavedStageSummary({ ...emptyFactoryProgress, replenishCount: 1 }).stageText).toContain('STAGE 4/7')
    expect(deriveSavedStageSummary({
      ...emptyFactoryProgress,
      expansions: [{ capacity: 64, price: 1_000, applied: true }],
    }).stageText).toContain('STAGE 5/7')
    expect(deriveSavedStageSummary({ ...emptyFactoryProgress, sortingUnlocked: true }).stageText).toContain('STAGE 6/7')
    expect(deriveSavedStageSummary({ ...emptyFactoryProgress, milestones: { improved64: firstThree.newlyRecorded[0].milestone } }).cleared).toBe(true)
  })
})
